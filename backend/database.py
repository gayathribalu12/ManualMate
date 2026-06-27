import sqlite3
import json
import os
from typing import Dict, Any, List

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "manualmate.db")

def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Audits table (extended)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS audits (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        max_pages INTEGER NOT NULL,
        max_depth INTEGER NOT NULL,
        status TEXT NOT NULL,
        pages_crawled INTEGER DEFAULT 0,
        pages_total INTEGER DEFAULT 0,
        global_score REAL DEFAULT 0.0,
        desktop_score REAL DEFAULT 0.0,
        tablet_score REAL DEFAULT 0.0,
        mobile_score REAL DEFAULT 0.0,
        total_issues INTEGER DEFAULT 0,
        dev_hours_est INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
    """)
    
    # Pages table (extended)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS pages (
        id TEXT PRIMARY KEY,
        audit_id TEXT NOT NULL,
        url TEXT NOT NULL,
        step_label TEXT,
        step_number INTEGER,
        screenshot_path TEXT, -- original fallback
        screenshot_desktop TEXT,
        screenshot_tablet TEXT,
        screenshot_mobile TEXT,
        dom_snapshot TEXT,
        score INTEGER DEFAULT 100,
        score_desktop INTEGER DEFAULT 100,
        score_tablet INTEGER DEFAULT 100,
        score_mobile INTEGER DEFAULT 100,
        category_breakdown TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (audit_id) REFERENCES audits (id) ON DELETE CASCADE
    )
    """)
    
    # Issues table (extended)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS issues (
        id TEXT PRIMARY KEY,
        page_id TEXT NOT NULL,
        audit_id TEXT NOT NULL,
        severity TEXT NOT NULL,
        category TEXT NOT NULL,
        element_selector TEXT,
        explanation TEXT,
        css_property TEXT,
        old_value TEXT,
        new_value TEXT,
        rect_json TEXT,
        device_type TEXT DEFAULT 'desktop',
        business_impact_score INTEGER DEFAULT 0,
        ux_impact TEXT DEFAULT 'Minor',
        dev_effort_minutes INTEGER DEFAULT 0,
        confidence_score REAL DEFAULT 0.0,
        priority_rank INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (page_id) REFERENCES pages (id) ON DELETE CASCADE,
        FOREIGN KEY (audit_id) REFERENCES audits (id) ON DELETE CASCADE
    )
    """)
    
    conn.commit()
    conn.close()

# Database Helper Functions

def create_audit(audit_id: str, url: str, max_pages: int, max_depth: int) -> Dict[str, Any]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO audits (id, url, max_pages, max_depth, status) VALUES (?, ?, ?, ?, ?)",
        (audit_id, url, max_pages, max_depth, "PENDING")
    )
    conn.commit()
    conn.close()
    return {"id": audit_id, "url": url, "max_pages": max_pages, "max_depth": max_depth, "status": "PENDING"}

def update_audit_status(
    audit_id: str,
    status: str,
    pages_crawled: int = None,
    pages_total: int = None,
    global_score: float = None,
    desktop_score: float = None,
    tablet_score: float = None,
    mobile_score: float = None,
    total_issues: int = None,
    dev_hours_est: int = None
):
    conn = get_db_connection()
    cursor = conn.cursor()
    
    fields = []
    values = []
    
    if status is not None:
        fields.append("status = ?")
        values.append(status)
    if pages_crawled is not None:
        fields.append("pages_crawled = ?")
        values.append(pages_crawled)
    if pages_total is not None:
        fields.append("pages_total = ?")
        values.append(pages_total)
    if global_score is not None:
        fields.append("global_score = ?")
        values.append(global_score)
    if desktop_score is not None:
        fields.append("desktop_score = ?")
        values.append(desktop_score)
    if tablet_score is not None:
        fields.append("tablet_score = ?")
        values.append(tablet_score)
    if mobile_score is not None:
        fields.append("mobile_score = ?")
        values.append(mobile_score)
    if total_issues is not None:
        fields.append("total_issues = ?")
        values.append(total_issues)
    if dev_hours_est is not None:
        fields.append("dev_hours_est = ?")
        values.append(dev_hours_est)
        
    values.append(audit_id)
    
    query = f"UPDATE audits SET {', '.join(fields)} WHERE id = ?"
    cursor.execute(query, tuple(values))
    conn.commit()
    conn.close()

def get_audit(audit_id: str) -> Dict[str, Any]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM audits WHERE id = ?", (audit_id,))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None

def get_all_audits() -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM audits ORDER BY created_at DESC")
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def delete_audit(audit_id: str):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM audits WHERE id = ?", (audit_id,))
    conn.commit()
    conn.close()

def insert_page(
    page_id: str,
    audit_id: str,
    url: str,
    step_label: str,
    step_number: int,
    screenshot_path: str,
    screenshot_desktop: str,
    screenshot_tablet: str,
    screenshot_mobile: str,
    dom_snapshot: str,
    score: int,
    score_desktop: int,
    score_tablet: int,
    score_mobile: int,
    category_breakdown: Dict[str, int]
):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        """INSERT INTO pages (
            id, audit_id, url, step_label, step_number, screenshot_path, 
            screenshot_desktop, screenshot_tablet, screenshot_mobile, 
            dom_snapshot, score, score_desktop, score_tablet, score_mobile, category_breakdown
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            page_id, audit_id, url, step_label, step_number, screenshot_path,
            screenshot_desktop, screenshot_tablet, screenshot_mobile,
            dom_snapshot, score, score_desktop, score_tablet, score_mobile, json.dumps(category_breakdown)
        )
    )
    conn.commit()
    conn.close()

def insert_issues(issues_list: List[Dict[str, Any]]):
    """
    Batch inserts a list of issues.
    """
    if not issues_list:
        return
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.executemany(
        """INSERT INTO issues (
            id, page_id, audit_id, severity, category, element_selector, 
            explanation, css_property, old_value, new_value, rect_json,
            device_type, business_impact_score, ux_impact, dev_effort_minutes, confidence_score, priority_rank
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        [
            (
                issue["id"],
                issue["page_id"],
                issue["audit_id"],
                issue["severity"],
                issue["category"],
                issue["element_selector"],
                issue["explanation"],
                issue["css_property"],
                issue["old_value"],
                issue["new_value"],
                issue.get("rect_json"),
                issue.get("device_type", "desktop"),
                issue.get("business_impact_score", 0),
                issue.get("ux_impact", "Minor"),
                issue.get("dev_effort_minutes", 0),
                issue.get("confidence_score", 0.0),
                issue.get("priority_rank", 0)
            )
            for issue in issues_list
        ]
    )
    conn.commit()
    conn.close()

def get_pages_for_audit(audit_id: str) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM pages WHERE audit_id = ? ORDER BY step_number ASC, url ASC", (audit_id,))
    rows = cursor.fetchall()
    conn.close()
    
    pages = []
    for r in rows:
        d = dict(r)
        d["category_breakdown"] = json.loads(d["category_breakdown"]) if d["category_breakdown"] else {}
        pages.append(d)
    return pages

def get_page_details(page_id: str) -> Dict[str, Any]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM pages WHERE id = ?", (page_id,))
    page_row = cursor.fetchone()
    if not page_row:
        conn.close()
        return None
        
    page = dict(page_row)
    page["category_breakdown"] = json.loads(page["category_breakdown"]) if page["category_breakdown"] else {}
    
    cursor.execute("SELECT * FROM issues WHERE page_id = ?", (page_id,))
    issues_rows = cursor.fetchall()
    conn.close()
    
    page["issues"] = []
    for i in issues_rows:
        item = dict(i)
        # Parse rect if present
        item["rect"] = json.loads(item["rect_json"]) if item["rect_json"] else None
        page["issues"].append(item)
        
    # Build fixes list from issues that have css_property
    page["fixes"] = [
        {
            "id": i["id"],
            "element_selector": i["element_selector"],
            "css_property": i["css_property"],
            "old_value": i["old_value"],
            "new_value": i["new_value"],
            "explanation": i["explanation"]
        }
        for i in page["issues"] if i["css_property"]
    ]
    return page

def get_all_issues_for_audit(audit_id: str) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM issues WHERE audit_id = ?", (audit_id,))
    rows = cursor.fetchall()
    conn.close()
    
    issues = []
    for r in rows:
        item = dict(r)
        item["rect"] = json.loads(item["rect_json"]) if item["rect_json"] else None
        issues.append(item)
    return issues
