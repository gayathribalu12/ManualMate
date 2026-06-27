from typing import Dict, Any, List
from urllib.parse import urlparse
from bs4 import BeautifulSoup

class JourneyBuilder:
    """
    Groups crawled pages into logical UX journey steps based on
    URL path patterns and DOM-level heuristics.
    """
    
    STEP_MAPPING = {
        "Homepage": {
            "step_number": 1,
            "patterns": ["/", "/home", "/index", "/index.html", "/welcome"]
        },
        "Product Discovery": {
            "step_number": 2,
            "patterns": ["/category", "/search", "/shop", "/catalog", "/collections", "/products"]
        },
        "Product Detail": {
            "step_number": 3,
            "patterns": ["/product/", "/item/", "/p/", "/pd/", "/goods/"]
        },
        "Cart": {
            "step_number": 4,
            "patterns": ["/cart", "/shopping-cart", "/bag"]
        },
        "Checkout": {
            "step_number": 5,
            "patterns": ["/checkout", "/pay", "/billing", "/shipping", "/payment"]
        },
        "Order Confirmation": {
            "step_number": 6,
            "patterns": ["/success", "/thankyou", "/order-received", "/confirmation", "/thanks"]
        },
        "Information Hub": {
            "step_number": 7,
            "patterns": ["/about", "/contact", "/privacy", "/terms", "/help", "/faq", "/support"]
        }
    }

    @classmethod
    def identify_step(cls, url: str, dom_snapshot: str) -> Dict[str, Any]:
        """
        Determines the label and step number of a page using URL and DOM heuristics.
        """
        parsed = urlparse(url)
        path = parsed.path.lower()
        
        # Parse DOM to look for indicators
        soup = BeautifulSoup(dom_snapshot, "html.parser")
        
        # Rule 1: Order Confirmation (Step 6)
        if "thank" in path or "success" in path or "confirm" in path:
            return {"label": "Order Confirmation", "step_number": 6}
        if soup.find(lambda tag: tag.name in ["h1", "h2", "h3"] and any(w in tag.text.lower() for w in ["thank you", "order confirmation", "order confirmed", "order received"])):
            return {"label": "Order Confirmation", "step_number": 6}

        # Rule 2: Checkout (Step 5)
        if "checkout" in path or "pay" in path or "billing" in path or "shipping" in path:
            return {"label": "Checkout", "step_number": 5}
        # Look for credit card input, billing forms or payment buttons
        if soup.find("input", attrs={"name": lambda name: name and any(k in name.lower() for k in ["cardnumber", "ccnum", "cvv", "expiry", "billing"])}):
            return {"label": "Checkout", "step_number": 5}
        if soup.find(attrs={"id": lambda id_attr: id_attr and any(k in id_attr.lower() for k in ["payment", "stripe", "paypal"])}):
            return {"label": "Checkout", "step_number": 5}

        # Rule 3: Cart (Step 4)
        if "cart" in path or "bag" in path:
            return {"label": "Cart", "step_number": 4}
        if soup.find(lambda tag: tag.name in ["a", "button"] and any(w in tag.text.lower() for w in ["view cart", "shopping cart", "my cart", "your cart"])):
            return {"label": "Cart", "step_number": 4}

        # Rule 4: Product Detail (Step 3)
        # Check if URL matches product path pattern
        if any(p in path for p in ["/product/", "/item/", "/p/", "/pd/", "/goods/"]) or (path.startswith("/product") and path != "/products"):
            return {"label": "Product Detail", "step_number": 3}
        # Check for Add to Cart button or product schema
        if soup.find(lambda tag: tag.name in ["button", "input"] and any(w in tag.text.lower() or w in str(tag.get("value", "")).lower() for w in ["add to cart", "add to bag", "buy now"])):
            return {"label": "Product Detail", "step_number": 3}
        if soup.find(attrs={"itemtype": lambda val: val and "Product" in val}):
            return {"label": "Product Detail", "step_number": 3}

        # Rule 5: Product Discovery / Search (Step 2)
        if any(p in path for p in ["/category", "/search", "/shop", "/catalog", "/collections", "/products"]):
            return {"label": "Product Discovery", "step_number": 2}
        if soup.find(attrs={"class": lambda c: c and any(k in str(c).lower() for k in ["product-grid", "product-list", "search-results"])}):
            return {"label": "Product Discovery", "step_number": 2}

        # Rule 6: Homepage (Step 1)
        if path == "/" or path == "" or any(path == p for p in ["/home", "/index", "/index.html", "/welcome"]):
            return {"label": "Homepage", "step_number": 1}

        # Rule 7: Information Hub (Step 7)
        if any(p in path for p in ["/about", "/contact", "/privacy", "/terms", "/help", "/faq", "/support"]):
            return {"label": "Information Hub", "step_number": 7}

        # Fallback heuristic using path depth or default to Homepage
        # Let's map it based on URL matches
        for label, config in cls.STEP_MAPPING.items():
            for pattern in config["patterns"]:
                if pattern in path:
                    return {"label": label, "step_number": config["step_number"]}

        # If nothing matches, place in General Exploration step
        return {"label": "Homepage", "step_number": 1}

    @classmethod
    def build_journey(cls, audit_id: str, pages: List[Dict[str, Any]], issues: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Aggregates page data into steps and returns the full journey report.
        """
        # Create map of page_id -> issues list
        page_issues = {}
        for issue in issues:
            pid = issue["page_id"]
            if pid not in page_issues:
                page_issues[pid] = []
            page_issues[pid].append(issue)
            
        steps_dict = {}
        
        total_issues = len(issues)
        total_pages = len(pages)
        
        sum_scores = 0.0
        
        for page in pages:
            pid = page["id"]
            url = page["url"]
            score = page["score"]
            label = page["step_label"] or "Homepage"
            step_num = page["step_number"] or 1
            
            sum_scores += score
            
            p_issues = page_issues.get(pid, [])
            issue_count = len(p_issues)
            critical_issues = sum(1 for i in p_issues if i["severity"] == "Critical")
            
            if step_num not in steps_dict:
                steps_dict[step_num] = {
                    "step_number": step_num,
                    "label": label,
                    "pages": [],
                    "scores_sum": 0.0,
                    "issue_count": 0,
                    "critical_issues": 0
                }
                
            steps_dict[step_num]["pages"].append(pid)
            steps_dict[step_num]["scores_sum"] += score
            steps_dict[step_num]["issue_count"] += issue_count
            steps_dict[step_num]["critical_issues"] += critical_issues
            
        # Format steps array and sort by step_number
        steps_list = []
        for step_num in sorted(steps_dict.keys()):
            s = steps_dict[step_num]
            num_pages = len(s["pages"])
            avg_score = round(s["scores_sum"] / num_pages) if num_pages > 0 else 100
            
            steps_list.append({
                "step_number": s["step_number"],
                "label": s["label"],
                "pages": s["pages"],
                "avg_score": avg_score,
                "issue_count": s["issue_count"],
                "critical_issues": s["critical_issues"]
            })
            
        global_score = round(sum_scores / total_pages) if total_pages > 0 else 100
        
        return {
            "audit_id": audit_id,
            "global_score": global_score,
            "total_pages": total_pages,
            "total_issues": total_issues,
            "steps": steps_list
        }
