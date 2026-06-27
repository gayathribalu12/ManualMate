from typing import Dict, Any, List
import json
import uuid

# JavaScript code executed in Playwright page to detect UX/Accessibility issues
JS_AUDIT_SCRIPT = """
() => {
    const issues = [];
    
    // Helper to check if element is visible
    function isVisible(el) {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
            return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }
    
    // Helper to generate a relatively unique CSS selector for an element
    function getCssSelector(el) {
        if (el.id) {
            return '#' + el.id;
        }
        if (el.className) {
            const classes = Array.from(el.classList).filter(c => !c.includes('active') && !c.includes('hover') && c.length > 2);
            if (classes.length > 0) {
                return '.' + classes[0];
            }
        }
        let path = [];
        while (el && el.nodeType === Node.ELEMENT_NODE) {
            let selector = el.nodeName.toLowerCase();
            if (el.id) {
                selector += '#' + el.id;
                path.unshift(selector);
                break;
            } else {
                let sibling = el;
                let sibIndex = 1;
                while (sibling = sibling.previousElementSibling) {
                    if (sibling.nodeName.toLowerCase() === el.nodeName.toLowerCase()) {
                        sibIndex++;
                    }
                }
                if (sibIndex > 1) {
                    selector += `:nth-of-type(${sibIndex})`;
                }
            }
            path.unshift(selector);
            el = el.parentNode;
        }
        return path.join(' > ');
    }

    // 1. Check Touch Target guidelines (WCAG 2.1 - 44x44px target size)
    const touchElements = document.querySelectorAll('button, a, input[type="button"], input[type="submit"], [role="button"]');
    touchElements.forEach(el => {
        if (!isVisible(el)) return;
        const rect = el.getBoundingClientRect();
        const width = Math.round(rect.width);
        const height = Math.round(rect.height);
        
        if (width < 44 || height < 44) {
            const selector = getCssSelector(el);
            let cssProp = 'min-height';
            let oldVal = `${height}px`;
            let newVal = '44px';
            
            if (width < 44 && height >= 44) {
                cssProp = 'min-width';
                oldVal = `${width}px`;
            } else if (width < 44 && height < 44) {
                cssProp = 'min-height';
            }
            
            issues.push({
                severity: 'Major',
                category: 'Touch Target',
                element_selector: selector,
                explanation: `Element size is ${width}x${height}px. Clickable elements should be at least 44x44px to be easily tappable without errors.`,
                css_property: cssProp,
                old_value: oldVal,
                new_value: newVal,
                rect: {
                    x: Math.round(rect.left + window.scrollX),
                    y: Math.round(rect.top + window.scrollY),
                    w: Math.round(rect.width),
                    h: Math.round(rect.height)
                }
            });
        }
    });

    // 2. Check Text Contrast (WCAG AA - 4.5:1 ratio for body text, 3:1 for large text)
    function parseRgb(colorStr) {
        const matches = colorStr.match(/\\d+/g);
        if (!matches || matches.length < 3) return [0, 0, 0];
        return matches.slice(0, 3).map(Number);
    }
    
    function getLuminance(r, g, b) {
        const a = [r, g, b].map(v => {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
    }
    
    function getContrastRatio(rgb1, rgb2) {
        const l1 = getLuminance(...rgb1);
        const l2 = getLuminance(...rgb2);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    
    function rgbToHex(r, g, b) {
        return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    }

    const textElements = document.querySelectorAll('h1, h2, h3, h4, h5, h6, p, span, li, label, td, th');
    textElements.forEach(el => {
        if (!isVisible(el)) return;
        
        const text = el.innerText ? el.innerText.trim() : '';
        if (text.length < 3) return;
        
        const style = window.getComputedStyle(el);
        const colorStr = style.color;
        
        let bgStr = style.backgroundColor;
        let parent = el;
        while ((bgStr === 'rgba(0, 0, 0, 0)' || bgStr === 'transparent') && parent.parentElement) {
            parent = parent.parentElement;
            bgStr = window.getComputedStyle(parent).backgroundColor;
        }
        if (bgStr === 'rgba(0, 0, 0, 0)' || bgStr === 'transparent') {
            bgStr = 'rgb(255, 255, 255)';
        }
        
        const textRgb = parseRgb(colorStr);
        const bgRgb = parseRgb(bgStr);
        const ratio = getContrastRatio(textRgb, bgRgb);
        
        const fontSizePx = parseFloat(style.fontSize);
        const isLargeText = fontSizePx >= 18 || (fontSizePx >= 14 && style.fontWeight === '700' || style.fontWeight === 'bold');
        const minRatio = isLargeText ? 3.0 : 4.5;
        
        if (ratio < minRatio) {
            const selector = getCssSelector(el);
            const rect = el.getBoundingClientRect();
            const bgLuminance = getLuminance(...bgRgb);
            let suggestedColor = '#111111';
            if (bgLuminance < 0.5) {
                suggestedColor = '#ffffff';
            }
            
            issues.push({
                severity: 'Critical',
                category: 'Contrast',
                element_selector: selector,
                explanation: `Text has a contrast ratio of ${ratio.toFixed(2)}:1 (computed text color ${colorStr} on bg ${bgStr}). WCAG guideline requires at least ${minRatio}:1.`,
                css_property: 'color',
                old_value: rgbToHex(...textRgb),
                new_value: suggestedColor,
                rect: {
                    x: Math.round(rect.left + window.scrollX),
                    y: Math.round(rect.top + window.scrollY),
                    w: Math.round(rect.width),
                    h: Math.round(rect.height)
                }
            });
        }
    });

    // 3. Check for tiny typography (< 12px font size)
    const allElements = document.querySelectorAll('*');
    allElements.forEach(el => {
        if (!isVisible(el) || el.children.length > 0) return;
        const text = el.innerText ? el.innerText.trim() : '';
        if (text.length < 2) return;
        
        const style = window.getComputedStyle(el);
        const fontSizePx = parseFloat(style.fontSize);
        if (fontSizePx > 0 && fontSizePx < 12) {
            const selector = getCssSelector(el);
            const rect = el.getBoundingClientRect();
            issues.push({
                severity: 'Minor',
                category: 'Typography',
                element_selector: selector,
                explanation: `Typography font size is ${fontSizePx}px. Readable text should be at least 12px (0.75rem).`,
                css_property: 'font-size',
                old_value: `${fontSizePx}px`,
                new_value: '12px',
                rect: {
                    x: Math.round(rect.left + window.scrollX),
                    y: Math.round(rect.top + window.scrollY),
                    w: Math.round(rect.width),
                    h: Math.round(rect.height)
                }
            });
        }
    });

    // 4. Missing Alt Text on image links
    const images = document.querySelectorAll('img');
    images.forEach(img => {
        if (!isVisible(img)) return;
        const alt = img.getAttribute('alt');
        if (alt === null || alt.trim() === '') {
            const isInsideLink = img.closest('a') !== null;
            const selector = getCssSelector(img);
            const rect = img.getBoundingClientRect();
            issues.push({
                severity: isInsideLink ? 'Major' : 'Minor',
                category: 'Accessibility',
                element_selector: selector,
                explanation: `Image is missing alternative text ('alt' attribute). ${isInsideLink ? 'Since it is inside a link, screen readers will fail to announce the target description.' : ''}`,
                css_property: null,
                old_value: null,
                new_value: null,
                rect: {
                    x: Math.round(rect.left + window.scrollX),
                    y: Math.round(rect.top + window.scrollY),
                    w: Math.round(rect.width),
                    h: Math.round(rect.height)
                }
            });
        }
    });

    return issues;
}
"""

def calculate_priority_metrics(category: str, severity: str, url: str) -> Dict[str, Any]:
    """
    Computes Business Impact, Dev Effort, Confidence, and Priority Score.
    """
    # 1. Dev effort estimates (minutes)
    dev_effort = 15
    if category == "Contrast":
        dev_effort = 5
    elif category == "Touch Target":
        dev_effort = 10
    elif category == "Typography":
        dev_effort = 5
    elif category == "Accessibility":
        dev_effort = 3
        
    # 2. Confidence score
    confidence = 0.90
    if category == "Contrast":
        confidence = 0.98
    elif category == "Touch Target":
        confidence = 0.95
    elif category == "Typography":
        confidence = 0.92
    elif category == "Accessibility":
        confidence = 0.88

    # 3. Business Impact Score (0-100)
    base_impact = 20
    if severity == "Critical":
        base_impact = 80
    elif severity == "Major":
        base_impact = 50
        
    # URL modifier (e.g. checkout has high business risk)
    url_lower = url.lower()
    url_bonus = 0
    if any(k in url_lower for k in ["checkout", "pay", "billing", "cart"]):
        url_bonus = 20
    elif any(k in url_lower for k in ["product", "item", "search"]):
        url_bonus = 10
        
    business_impact = min(100, base_impact + url_bonus)
    
    # 4. Priority Score
    severity_weight = 3 if severity == "Critical" else 2 if severity == "Major" else 1
    priority_score = (business_impact * severity_weight) / dev_effort
    
    return {
        "business_impact_score": business_impact,
        "ux_impact": severity,
        "dev_effort_minutes": dev_effort,
        "confidence_score": confidence,
        "priority_score": priority_score
    }

def run_page_audit(
    page_id: str,
    audit_id: str,
    url: str,
    dom_snapshot: str,
    browser_extracted_issues: List[Dict[str, Any]],
    device_type: str = "desktop"
) -> Dict[str, Any]:
    """
    Processes the raw issues extracted from the browser, formats them,
    and calculates the UX page score and category breakdown.
    """
    formatted_issues = []
    category_breakdown = {}
    
    score = 100
    temp_issues = []
    
    for raw_issue in browser_extracted_issues:
        category = raw_issue["category"]
        severity = raw_issue["severity"]
        
        # Deduct score based on severity
        if severity == "Critical":
            score -= 15
        elif severity == "Major":
            score -= 5
        elif severity == "Minor":
            score -= 2
            
        category_breakdown[category] = category_breakdown.get(category, 0) + 1
        temp_issues.append(raw_issue)
        
    score = max(0, score)
    
    # Calculate Business prioritization and rank them
    prioritized_list = []
    for raw in temp_issues:
        metrics = calculate_priority_metrics(raw["category"], raw["severity"], url)
        prioritized_list.append((raw, metrics))
        
    # Sort by priority_score descending
    prioritized_list.sort(key=lambda x: x[1]["priority_score"], reverse=True)
    
    # Assign Ranks and format
    for index, (raw_issue, metrics) in enumerate(prioritized_list):
        issue_id = str(uuid.uuid4())
        rect_data = json.dumps(raw_issue.get("rect")) if raw_issue.get("rect") else None
        
        formatted_issues.append({
            "id": issue_id,
            "page_id": page_id,
            "audit_id": audit_id,
            "severity": raw_issue["severity"],
            "category": raw_issue["category"],
            "element_selector": raw_issue["element_selector"],
            "explanation": raw_issue["explanation"],
            "css_property": raw_issue.get("css_property"),
            "old_value": raw_issue.get("old_value"),
            "new_value": raw_issue.get("new_value"),
            "rect_json": rect_data,
            "device_type": device_type,
            "business_impact_score": metrics["business_impact_score"],
            "ux_impact": metrics["ux_impact"],
            "dev_effort_minutes": metrics["dev_effort_minutes"],
            "confidence_score": metrics["confidence_score"],
            "priority_rank": index + 1
        })
        
    # Build fixes list from css issues
    fixes = [
        {
            "id": i["id"],
            "element_selector": i["element_selector"],
            "css_property": i["css_property"],
            "old_value": i["old_value"],
            "new_value": i["new_value"],
            "explanation": i["explanation"]
        }
        for i in formatted_issues if i["css_property"]
    ]
    
    return {
        "page_id": page_id,
        "audit_id": audit_id,
        "url": url,
        "score": score,
        "issues": formatted_issues,
        "fixes": fixes,
        "category_breakdown": category_breakdown
    }
