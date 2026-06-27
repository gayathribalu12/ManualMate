import sys
import os
import asyncio
import json

# Add parent directory to path to enable local package import
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.crawler.url_utils import normalize_url, is_same_domain
from backend.audit_runner import run_page_audit
from backend.journey_builder import JourneyBuilder
from backend import database

def test_url_normalization():
    print("Testing URL normalization...")
    assert normalize_url("https://example.com/path/") == "https://example.com/path"
    assert normalize_url("http://example.com:80/path?query=1#frag") == "http://example.com/path"
    assert normalize_url("example.com") == "https://example.com/"
    assert is_same_domain("https://sub.example.com/path", "https://example.com") == True
    assert is_same_domain("https://other.com", "https://example.com") == False
    print("[OK] URL normalization tests passed!")

def test_scoring_and_audit():
    print("Testing scoring and audit runner...")
    page_id = "test-page-id"
    audit_id = "test-audit-id"
    url = "https://example.com/product/123"
    dom = "<html><body><button style='width:30px;height:30px;'>Click</button></body></html>"
    
    # Mock some browser extracted issues
    browser_issues = [
        {
            "severity": "Major",
            "category": "Touch Target",
            "element_selector": "button",
            "explanation": "Element size is 30x30px. Touch targets should be 44x44px.",
            "css_property": "min-height",
            "old_value": "30px",
            "new_value": "44px",
            "rect": {"x": 10, "y": 10, "w": 30, "h": 30}
        },
        {
            "severity": "Critical",
            "category": "Contrast",
            "element_selector": "p",
            "explanation": "Low contrast ratio.",
            "css_property": "color",
            "old_value": "#888888",
            "new_value": "#111111",
            "rect": {"x": 10, "y": 50, "w": 100, "h": 20}
        }
    ]
    
    result = run_page_audit(page_id, audit_id, url, dom, browser_issues)
    
    # Assert score calculation: 100 - 5 (Major) - 15 (Critical) = 80
    print(f"Computed Score: {result['score']}")
    assert result["score"] == 80
    assert len(result["issues"]) == 2
    assert len(result["fixes"]) == 2
    assert result["category_breakdown"]["Touch Target"] == 1
    assert result["category_breakdown"]["Contrast"] == 1
    print("[OK] Scoring and audit runner tests passed!")

def test_journey_builder():
    print("Testing Journey Builder heuristics...")
    
    # Mock pages list
    pages = [
        {"id": "p1", "url": "https://example.com/", "step_label": "Homepage", "step_number": 1, "score": 90},
        {"id": "p2", "url": "https://example.com/search?q=test", "step_label": "Product Discovery", "step_number": 2, "score": 85},
        {"id": "p3", "url": "https://example.com/product/widget", "step_label": "Product Detail", "step_number": 3, "score": 80},
        {"id": "p4", "url": "https://example.com/cart", "step_label": "Cart", "step_number": 4, "score": 95},
        {"id": "p5", "url": "https://example.com/checkout", "step_label": "Checkout", "step_number": 5, "score": 70},
        {"id": "p6", "url": "https://example.com/success", "step_label": "Order Confirmation", "step_number": 6, "score": 100}
    ]
    
    # Mock issues
    issues = [
        {"page_id": "p1", "severity": "Minor"},
        {"page_id": "p2", "severity": "Major"},
        {"page_id": "p3", "severity": "Critical"},
        {"page_id": "p5", "severity": "Critical"},
        {"page_id": "p5", "severity": "Major"}
    ]
    
    journey = JourneyBuilder.build_journey("test-audit-id", pages, issues)
    
    # Verify global score: average of 90, 85, 80, 95, 70, 100 = 520 / 6 = 86.6 -> 87
    print(f"Global Score: {journey['global_score']}")
    assert journey["global_score"] == 87
    assert journey["total_pages"] == 6
    assert journey["total_issues"] == 5
    assert len(journey["steps"]) == 6
    print("[OK] Journey builder tests passed!")

def test_database():
    print("Testing database connection and insertions...")
    database.init_db()
    
    audit_id = "test-db-audit-id"
    database.create_audit(audit_id, "https://test.com", 100, 3)
    
    audit = database.get_audit(audit_id)
    assert audit is not None
    assert audit["url"] == "https://test.com"
    assert audit["status"] == "PENDING"
    
    database.update_audit_status(audit_id, "RUNNING", pages_crawled=5, pages_total=20)
    audit = database.get_audit(audit_id)
    assert audit["status"] == "RUNNING"
    assert audit["pages_crawled"] == 5
    assert audit["pages_total"] == 20
    
    print("[OK] Database tests passed!")

if __name__ == "__main__":
    print("=== STARTING BACKEND SANITY CHECKS ===")
    test_url_normalization()
    test_scoring_and_audit()
    test_journey_builder()
    test_database()
    print("=== ALL BACKEND SANITY CHECKS PASSED ===")
