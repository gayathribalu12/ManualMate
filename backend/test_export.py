import sys
import os
import zipfile
import json
import asyncio

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend import database
from backend.export_generator import export_audit

async def test_zip_generation():
    print("Setting up mock database entries for export test...")
    db_file = database.DB_PATH
    if os.path.exists(db_file):
        try:
            os.remove(db_file)
        except Exception:
            pass
    database.init_db()
    
    audit_id = "test-export-audit-id"
    # Insert mock audit
    database.create_audit(audit_id, "https://example.com", 100, 3)
    database.update_audit_status(
        audit_id=audit_id,
        status="COMPLETED",
        pages_crawled=2,
        pages_total=2,
        global_score=90.0,
        desktop_score=92.0,
        tablet_score=89.0,
        mobile_score=89.0,
        total_issues=2,
        dev_hours_est=1
    )
    
    # Insert mock pages with viewports
    database.insert_page(
        page_id="p1",
        audit_id=audit_id,
        url="https://example.com/",
        step_label="Homepage",
        step_number=1,
        screenshot_path="/static/screenshots/test-export-audit-id/p1_desktop.png",
        screenshot_desktop="/static/screenshots/test-export-audit-id/p1_desktop.png",
        screenshot_tablet="/static/screenshots/test-export-audit-id/p1_tablet.png",
        screenshot_mobile="/static/screenshots/test-export-audit-id/p1_mobile.png",
        dom_snapshot="<html><body><button class='submit'>Click</button></body></html>",
        score=95,
        score_desktop=95,
        score_tablet=95,
        score_mobile=95,
        category_breakdown={"Touch Target": 1}
    )
    database.insert_page(
        page_id="p2",
        audit_id=audit_id,
        url="https://example.com/checkout",
        step_label="Checkout",
        step_number=5,
        screenshot_path="/static/screenshots/test-export-audit-id/p2_desktop.png",
        screenshot_desktop="/static/screenshots/test-export-audit-id/p2_desktop.png",
        screenshot_tablet="/static/screenshots/test-export-audit-id/p2_tablet.png",
        screenshot_mobile="/static/screenshots/test-export-audit-id/p2_mobile.png",
        dom_snapshot="<html><body><h1 class='title'>Checkout</h1></body></html>",
        score=85,
        score_desktop=85,
        score_tablet=85,
        score_mobile=85,
        category_breakdown={"Contrast": 1}
    )
    
    # Insert mock issues
    issues = [
        {
            "id": "i1",
            "page_id": "p1",
            "audit_id": audit_id,
            "severity": "Major",
            "category": "Touch Target",
            "element_selector": "button.submit",
            "explanation": "Button touch target is less than 44px.",
            "css_property": "min-height",
            "old_value": "32px",
            "new_value": "44px",
            "rect_json": json.dumps({"x": 100, "y": 150, "w": 80, "h": 32}),
            "device_type": "desktop",
            "business_impact_score": 70,
            "ux_impact": "Major",
            "dev_effort_minutes": 10,
            "confidence_score": 0.95,
            "priority_rank": 1
        },
        {
            "id": "i2",
            "page_id": "p2",
            "audit_id": audit_id,
            "severity": "Critical",
            "category": "Contrast",
            "element_selector": "h1.title",
            "explanation": "Text contrast ratio is insufficient.",
            "css_property": "color",
            "old_value": "#cccccc",
            "new_value": "#111111",
            "rect_json": json.dumps({"x": 50, "y": 80, "w": 200, "h": 40}),
            "device_type": "desktop",
            "business_impact_score": 100,
            "ux_impact": "Critical",
            "dev_effort_minutes": 5,
            "confidence_score": 0.98,
            "priority_rank": 1
        }
    ]
    database.insert_issues(issues)
    print("Database populated successfully.")
    
    # Create empty mock screenshots
    screenshots_dir = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "static",
        "screenshots",
        audit_id
    )
    os.makedirs(screenshots_dir, exist_ok=True)
    
    from PIL import Image
    im = Image.new("RGB", (300, 300), "white")
    im.save(os.path.join(screenshots_dir, "p1_desktop.png"))
    im.save(os.path.join(screenshots_dir, "p2_desktop.png"))
    print("Mock screenshots created.")

    print("Generating export ZIP...")
    response = await export_audit(audit_id)
    
    assert response.media_type == "application/zip"
    zip_file_path = response.path
    print(f"Export ZIP created at: {zip_file_path}")
    
    assert os.path.exists(zip_file_path)
    with zipfile.ZipFile(zip_file_path, "r") as z:
        namelist = z.namelist()
        print(f"ZIP Files: {namelist}")
        
        assert "fixes.css" in namelist
        assert "fixes-report.md" in namelist
        assert "journey-report.json" in namelist
        assert "patch-instructions.html" in namelist
        assert "metrics-summary.csv" in namelist
        assert "accessibility-checklist.json" in namelist
        assert "crops/p1_i1.png" in namelist
        assert "crops/p2_i2.png" in namelist
        assert "pages/page_1_index.html" in namelist
        assert "pages/page_2_checkout.html" in namelist
        
    os.remove(zip_file_path)
    print("[OK] ZIP export validation tests passed!")

if __name__ == "__main__":
    asyncio.run(test_zip_generation())
