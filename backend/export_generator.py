from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
import os
import zipfile
import tempfile
import json
import csv
import logging
from datetime import datetime
from urllib.parse import urlparse
from PIL import Image, ImageDraw
import cssutils

from backend import database
from backend.journey_builder import JourneyBuilder

router = APIRouter()
logger = logging.getLogger("ExportGenerator")

cssutils.log.setLevel(logging.CRITICAL)

def sanitize_filename(url: str) -> str:
    parsed = urlparse(url)
    path = parsed.path.strip("/")
    if not path:
        return "index"
    return path.replace("/", "_").replace(".", "_")

@router.get("/api/audits/{audit_id}/export")
async def export_audit(audit_id: str):
    audit = database.get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found")
        
    pages = database.get_pages_for_audit(audit_id)
    issues = database.get_all_issues_for_audit(audit_id)
    
    # 1. Compile fixes.css
    css_content = "/* ManualMate Generated CSS Fixes */\n\n"
    page_css_map = {}
    for p in pages:
        p_issues = [i for i in issues if i["page_id"] == p["id"] and i["css_property"]]
        if p_issues:
            page_css_map[p["url"]] = (p["score"], p_issues)
            
    for url, (score, p_issues) in page_css_map.items():
        parsed_url = urlparse(url)
        path = parsed_url.path if parsed_url.path else "/"
        
        css_content += f"/* ═══════════════════════════════════\n"
        css_content += f"   PAGE: {path}\n"
        css_content += f"   Score: {score}/100 | Issues: {len(p_issues)}\n"
        css_content += f"   ═══════════════════════════════════ */\n\n"
        
        for issue in p_issues:
            selector = issue["element_selector"] or f"/* Unknown Selector */"
            prop = issue["css_property"]
            val = issue["new_value"]
            explanation = issue["explanation"]
            
            css_content += f"{selector} {{\n"
            css_content += f"    {prop}: {val};\n"
            css_content += f"    /* Fix: {explanation} */\n"
            css_content += f"}}\n\n"
            
    # Validate generated CSS
    try:
        parser = cssutils.CSSParser(raiseExceptions=True)
        sheet = parser.parseString(css_content)
    except Exception as e:
        logger.error(f"CSS validation failed: {e}")
        raise HTTPException(
            status_code=400,
            detail=f"Export failed: Generated CSS is invalid. Error: {str(e)}"
        )
        
    # 2. Build Markdown Report (fixes-report.md)
    journey = JourneyBuilder.build_journey(audit_id, pages, issues)
    
    critical_count = sum(1 for i in issues if i["severity"] == "Critical")
    major_count = sum(1 for i in issues if i["severity"] == "Major")
    minor_count = sum(1 for i in issues if i["severity"] == "Minor")
    
    md_content = f"""# UX Audit Report
**URL:** [{urlparse(audit['url']).netloc}]({audit['url']})  
**Date:** {datetime.now().strftime('%Y-%m-%d')}  
**Pages Audited:** {len(pages)}  
**Global Score:** {journey['global_score']}/100

## Executive Summary
| Metric | Value |
|--------|-------|
| Critical Issues | {critical_count} |
| Major Issues | {major_count} |
| Minor Issues | {minor_count} |

## Journey Breakdown
"""
    for step in journey["steps"]:
        md_content += f"### Step {step['step_number']}: {step['label']} (Score: {step['avg_score']})\n"
        md_content += f"- {step['critical_issues']} critical issues, {step['issue_count']} total issues\n"
        md_content += f"- Pages included: {len(step['pages'])}\n\n"
        
    md_content += "## Page-by-Page Fixes\n"
    for p in pages:
        parsed_url = urlparse(p["url"])
        path = parsed_url.path if parsed_url.path else "/"
        md_content += f"### {path}\n"
        
        p_issues = [i for i in issues if i["page_id"] == p["id"]]
        if not p_issues:
            md_content += "No UX issues detected on this page!\n\n"
            continue
            
        md_content += "| Element | Issue | Fix |\n"
        md_content += "|---------|-------|-----|\n"
        for i in p_issues:
            selector = f"`{i['element_selector']}`" if i["element_selector"] else "N/A"
            explanation = i["explanation"]
            fix_code = f"`{i['css_property']}: {i['new_value']}`" if i["css_property"] else "HTML change required"
            md_content += f"| {selector} | {explanation} | {fix_code} |\n"
        md_content += "\n"
        
    # 3. Create ZIP export
    temp_dir = tempfile.mkdtemp()
    zip_filename = f"manualmate_audit_{audit_id}.zip"
    zip_path = os.path.join(temp_dir, zip_filename)
    
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    
    try:
        with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zipf:
            # fixes.css
            zipf.writestr("fixes.css", css_content)
            
            # fixes-report.md
            zipf.writestr("fixes-report.md", md_content)
            
            # journey-report.json
            zipf.writestr("journey-report.json", json.dumps(journey, indent=2))
            
            # 4. Generate metrics-summary.csv
            csv_temp = os.path.join(temp_dir, "metrics-summary.csv")
            with open(csv_temp, "w", newline="", encoding="utf-8") as f:
                writer = csv.writer(f)
                writer.writerow(["URL", "Combined Score", "Desktop Score", "Tablet Score", "Mobile Score", "Load Time (ms)", "Status Code", "Broken?"])
                for p in pages:
                    writer.writerow([
                        p["url"],
                        p["score"],
                        p.get("score_desktop", 100),
                        p.get("score_tablet", 100),
                        p.get("score_mobile", 100),
                        p.get("load_time_ms", 0),
                        p.get("status_code", 200),
                        "Yes" if p.get("is_broken") else "No"
                    ])
            zipf.write(csv_temp, "metrics-summary.csv")
            os.remove(csv_temp)
            
            # 5. Generate accessibility-checklist.json
            checklist = []
            for i in issues:
                checklist.append({
                    "id": i["id"],
                    "url": next((p["url"] for p in pages if p["id"] == i["page_id"]), ""),
                    "category": i["category"],
                    "severity": i["severity"],
                    "element": i["element_selector"],
                    "issue_description": i["explanation"],
                    "business_impact": i.get("business_impact_score", 50),
                    "ux_impact": i.get("ux_impact", "Minor"),
                    "est_effort_mins": i.get("dev_effort_minutes", 10),
                    "priority_rank": i.get("priority_rank", 1),
                    "wcag_ready": "Yes" if i["category"] in ["Contrast", "Accessibility"] else "No"
                })
            zipf.writestr("accessibility-checklist.json", json.dumps(checklist, indent=2))
            
            # Write page HTMLs & Crop Images
            html_sections = []
            
            for index, p in enumerate(pages):
                sanitized_name = f"page_{index + 1}_{sanitize_filename(p['url'])}"
                page_filename = f"pages/{sanitized_name}.html"
                
                # Write page source code
                page_detail = database.get_page_details(p["id"])
                dom = page_detail["dom_snapshot"] if page_detail else "<html></html>"
                zipf.writestr(page_filename, dom)
                
                # Process visual crops on Desktop screenshot
                p_issues = [i for i in issues if i["page_id"] == p["id"]]
                page_issues_html = []
                
                for i in p_issues:
                    rect = i.get("rect")
                    crop_rel_path = ""
                    
                    if rect and p.get("screenshot_desktop"):
                        screenshot_rel = p["screenshot_desktop"].lstrip("/")
                        screenshot_abs = os.path.join(backend_dir, screenshot_rel)
                        
                        if os.path.exists(screenshot_abs):
                            try:
                                with Image.open(screenshot_abs) as img:
                                    img_w, img_h = img.size
                                    padding = 30
                                    
                                    x, y, w, h = rect["x"], rect["y"], rect["w"], rect["h"]
                                    left = max(0, x - padding)
                                    upper = max(0, y - padding)
                                    right = min(img_w, x + w + padding)
                                    lower = min(img_h, y + h + padding)
                                    
                                    cropped = img.crop((left, upper, right, lower))
                                    draw = ImageDraw.Draw(cropped)
                                    draw.rectangle(
                                        [x - left, y - upper, x + w - left, y + h - upper],
                                        outline="#ef4444",
                                        width=3
                                    )
                                    
                                    crop_zip_name = f"crops/{p['id']}_{i['id']}.png"
                                    crop_temp = os.path.join(temp_dir, f"{i['id']}.png")
                                    cropped.save(crop_temp, format="PNG")
                                    zipf.write(crop_temp, crop_zip_name)
                                    os.remove(crop_temp)
                                    
                                    crop_rel_path = f"../{crop_zip_name}"
                            except Exception as crop_err:
                                logger.error(f"Failed cropping screenshot for issue {i['id']}: {crop_err}")
                                
                    css_fix_html = ""
                    if i["css_property"]:
                        css_fix_html = f"""
                        <div class="css-fix">
                            <pre><code>{i['element_selector']} {{
    {i['css_property']}: {i['new_value']};
}}</code></pre>
                            <button onclick="navigator.clipboard.writeText(this.previousElementSibling.innerText)">Copy CSS</button>
                        </div>
                        """
                        
                    crop_img_html = ""
                    if crop_rel_path:
                        crop_img_html = f"""
                        <div class="crop-container">
                            <img src="{crop_rel_path}" alt="Issue element crop" />
                        </div>
                        """
                        
                    page_issues_html.append(f"""
                    <div class="issue-card {i['severity'].lower()}">
                        <div class="issue-header">
                            <span class="severity-badge">{i['severity']}</span>
                            <span class="category-badge">{i['category']}</span>
                            <span style="margin-left:auto; font-size:11px; color:#64748b;">Priority Rank: #{i.get('priority_rank', 1)}</span>
                        </div>
                        <p class="explanation">{i['explanation']}</p>
                        <div style="font-size:11px; margin-bottom:10px; color:#475569;">
                            <span>Business Impact: <strong>{i.get('business_impact_score', 50)}/100</strong></span> | 
                            <span>Dev Effort: <strong>{i.get('dev_effort_minutes', 5)} min</strong></span>
                        </div>
                        {crop_img_html}
                        {css_fix_html}
                    </div>
                    """)
                    
                html_sections.append(f"""
                <section class="page-section">
                    <h2>Page: {p['url']}</h2>
                    <div class="page-meta">
                        <span>Score: <strong>{p['score']}/100</strong></span> | 
                        <span>Desktop: <strong>{p.get('score_desktop', 100)}</strong></span> | 
                        <span>Tablet: <strong>{p.get('score_tablet', 100)}</strong></span> | 
                        <span>Mobile: <strong>{p.get('score_mobile', 100)}</strong></span> | 
                        <span>Step: <strong>{p['step_label']}</strong></span> | 
                        <span>HTML Source: <a href="../{page_filename}" target="_blank">View DOM</a></span>
                    </div>
                    <div class="issues-list">
                        {"".join(page_issues_html) if page_issues_html else "<p class='no-issues'>No UX issues detected on this page!</p>"}
                    </div>
                </section>
                """)
                
            instructions_html = f"""<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>ManualMate UX Fix Patch Instructions</title>
    <style>
        body {{
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #0f172a;
            background-color: #f8fafc;
            margin: 0;
            padding: 40px 20px;
        }}
        .container {{
            max-width: 960px;
            margin: 0 auto;
        }}
        h1 {{
            color: #1e293b;
            font-size: 32px;
            margin-bottom: 8px;
            border-bottom: 2px solid #e2e8f0;
            padding-bottom: 12px;
        }}
        .meta-summary {{
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            padding: 20px;
            margin-bottom: 30px;
            box-shadow: 0 1px 3px rgba(0,0,0,0.05);
            display: flex;
            justify-content: space-between;
        }}
        .meta-item {{
            text-align: center;
        }}
        .meta-item span {{
            font-size: 12px;
            color: #64748b;
            text-transform: uppercase;
            display: block;
        }}
        .meta-item strong {{
            font-size: 24px;
            color: #1e293b;
        }}
        .page-section {{
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            padding: 24px;
            margin-bottom: 40px;
            box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);
        }}
        .page-section h2 {{
            margin-top: 0;
            font-size: 20px;
            color: #334155;
            word-break: break-all;
        }}
        .page-meta {{
            font-size: 14px;
            color: #64748b;
            margin-bottom: 20px;
            border-bottom: 1px solid #f1f5f9;
            padding-bottom: 12px;
        }}
        .issue-card {{
            border-left: 4px solid #cbd5e1;
            padding: 16px;
            background: #f8fafc;
            border-radius: 0 8px 8px 0;
            margin-bottom: 20px;
        }}
        .issue-card.critical {{
            border-left-color: #ef4444;
        }}
        .issue-card.major {{
            border-left-color: #f97316;
        }}
        .issue-card.minor {{
            border-left-color: #3b82f6;
        }}
        .issue-header {{
            display: flex;
            gap: 8px;
            margin-bottom: 8px;
        }}
        .severity-badge {{
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            padding: 2px 8px;
            border-radius: 9999px;
            background: #e2e8f0;
        }}
        .critical .severity-badge {{
            background: #fee2e2;
            color: #991b1b;
        }}
        .major .severity-badge {{
            background: #ffedd5;
            color: #9a3412;
        }}
        .minor .severity-badge {{
            background: #dbeafe;
            color: #1e40af;
        }}
        .category-badge {{
            font-size: 10px;
            font-weight: 600;
            background: #e2e8f0;
            padding: 2px 8px;
            border-radius: 4px;
            color: #475569;
        }}
        .explanation {{
            margin: 0 0 12px 0;
            font-size: 14px;
            line-height: 1.5;
        }}
        .crop-container {{
            margin-bottom: 12px;
            max-width: 100%;
            border: 1px solid #cbd5e1;
            border-radius: 4px;
            overflow: hidden;
            display: inline-block;
        }}
        .crop-container img {{
            max-width: 100%;
            height: auto;
            display: block;
        }}
        .css-fix {{
            display: flex;
            align-items: stretch;
            background: #0f172a;
            border-radius: 6px;
            overflow: hidden;
        }}
        .css-fix pre {{
            margin: 0;
            padding: 12px;
            flex-grow: 1;
            overflow-x: auto;
        }}
        .css-fix code {{
            color: #f8fafc;
            font-family: "JetBrains Mono", Consolas, monospace;
            font-size: 13px;
        }}
        .css-fix button {{
            background: #334155;
            border: none;
            color: white;
            padding: 0 16px;
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
            transition: background 0.2s;
        }}
        .css-fix button:hover {{
            background: #475569;
        }}
        .no-issues {{
            color: #16a34a;
            font-weight: 600;
        }}
    </style>
</head>
<body>
    <div class="container">
        <h1>ManualMate Enterprise Patch Instructions</h1>
        <div class="meta-summary">
            <div class="meta-item">
                <span>Domain</span>
                <strong>{urlparse(audit['url']).netloc}</strong>
            </div>
            <div class="meta-item">
                <span>Global Score</span>
                <strong>{journey['global_score']}/100</strong>
            </div>
            <div class="meta-item">
                <span>Audited Pages</span>
                <strong>{len(pages)}</strong>
            </div>
            <div class="meta-item">
                <span>Total Issues</span>
                <strong>{len(issues)}</strong>
            </div>
        </div>
        
        {"".join(html_sections)}
    </div>
</body>
</html>
"""
            zipf.writestr("patch-instructions.html", instructions_html)
            
        return FileResponse(
            path=zip_path,
            filename=zip_filename,
            media_type="application/zip",
            background=None
        )
    except Exception as zip_err:
        logger.exception(f"Error packing audit export ZIP: {zip_err}")
        raise HTTPException(status_code=500, detail=f"Failed to generate export file: {str(zip_err)}")
