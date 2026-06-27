from fastapi import APIRouter, BackgroundTasks, WebSocket, WebSocketDisconnect, HTTPException, Query
from pydantic import BaseModel, HttpUrl
from typing import Optional, Dict, Any, List
import uuid
import logging
import asyncio
import psutil

from backend import database
from backend.crawler.site_crawler import SiteCrawler
from backend.audit_runner import run_page_audit
from backend.journey_builder import JourneyBuilder
from backend.websocket_progress import manager

router = APIRouter()
logger = logging.getLogger("JourneyReportAPI")

# Memory store to manage active crawler instances for pause/resume/stop hooks
active_crawlers: Dict[str, SiteCrawler] = {}

class AuditCreateRequest(BaseModel):
    url: str
    max_pages: Optional[int] = 400
    max_depth: Optional[int] = 5

class AuditStatusResponse(BaseModel):
    audit_id: str
    status: str
    pages_crawled: int
    pages_total: int
    current_url: Optional[str]
    global_score: float

# Background Task Worker
async def run_audit_task(audit_id: str, url: str, max_pages: int, max_depth: int):
    logger.info(f"Starting background audit {audit_id} for URL: {url}")
    database.update_audit_status(audit_id, "RUNNING", pages_crawled=0, pages_total=1)
    
    crawled_pages_data = []
    all_issues_list = []
    db_lock = asyncio.Lock()
    
    # Instantiate crawler
    crawler = SiteCrawler(
        base_url=url,
        audit_id=audit_id,
        max_pages=max_pages,
        max_depth=max_depth,
        workers=5
    )
    active_crawlers[audit_id] = crawler

    # Real-time page process callback
    async def page_callback(progress_data: Dict[str, Any]):
        nonlocal crawled_pages_data, all_issues_list
        
        current_url = progress_data.get("current_url", "")
        recent_pages = progress_data.get("recent_pages", [])
        
        if recent_pages:
            new_page_raw = recent_pages[-1]
            
            page_id = new_page_raw["page_id"]
            page_url = new_page_raw["url"]
            dom = new_page_raw["dom_snapshot"]
            screenshot_path = new_page_raw["screenshot_path"]
            screenshot_desktop = new_page_raw.get("screenshot_desktop")
            screenshot_tablet = new_page_raw.get("screenshot_tablet")
            screenshot_mobile = new_page_raw.get("screenshot_mobile")
            raw_issues = new_page_raw["browser_extracted_issues"]
            
            # Step Label identification
            step_info = JourneyBuilder.identify_step(page_url, dom)
            step_label = step_info["label"]
            step_number = step_info["step_number"]
            
            # Desktop audits scoring
            desk_issues = [i for i in raw_issues if i.get("device_type") == "desktop"]
            desktop_res = run_page_audit(page_id, audit_id, page_url, dom, desk_issues, "desktop")
            
            # Tablet audits scoring
            tab_issues = [i for i in raw_issues if i.get("device_type") == "tablet"]
            tablet_res = run_page_audit(page_id, audit_id, page_url, dom, tab_issues, "tablet")
            
            # Mobile audits scoring
            mob_issues = [i for i in raw_issues if i.get("device_type") == "mobile"]
            mobile_res = run_page_audit(page_id, audit_id, page_url, dom, mob_issues, "mobile")
            
            # Combined Page Score calculation (average of three devices)
            score = round((desktop_res["score"] + tablet_res["score"] + mobile_res["score"]) / 3)
            
            # Merge formatted issues list
            combined_formatted_issues = desktop_res["issues"] + tablet_res["issues"] + mobile_res["issues"]
            
            # Persist immediately to SQLite
            async with db_lock:
                try:
                    database.insert_page(
                        page_id=page_id,
                        audit_id=audit_id,
                        url=page_url,
                        step_label=step_label,
                        step_number=step_number,
                        screenshot_path=screenshot_path,
                        screenshot_desktop=screenshot_desktop,
                        screenshot_tablet=screenshot_tablet,
                        screenshot_mobile=screenshot_mobile,
                        dom_snapshot=dom,
                        score=score,
                        score_desktop=desktop_res["score"],
                        score_tablet=tablet_res["score"],
                        score_mobile=mobile_res["score"],
                        category_breakdown=desktop_res["category_breakdown"] # store desktop breakdown as base
                    )
                    database.insert_issues(combined_formatted_issues)
                except Exception as db_err:
                    logger.error(f"Failed inserting page/issues for {page_url}: {db_err}")
            
            crawled_pages_data.append({
                "id": page_id,
                "url": page_url,
                "score": score,
                "step_label": step_label,
                "step_number": step_number,
                "internal_links": new_page_raw.get("internal_links", [])
            })
            all_issues_list.extend(combined_formatted_issues)
            
        # Update progress in DB & Broadcast
        pages_crawled = progress_data.get("pages_crawled", len(crawled_pages_data))
        pages_total = progress_data.get("pages_total", 1)
        
        # Calculate CPU and Memory telemetry
        cpu = psutil.cpu_percent()
        ram = psutil.virtual_memory().percent
        
        async with db_lock:
            database.update_audit_status(
                audit_id=audit_id,
                status="RUNNING",
                pages_crawled=pages_crawled,
                pages_total=pages_total
            )
            
        new_page_payload = None
        if recent_pages:
            new_page_payload = {
                "id": page_id,
                "url": page_url,
                "score": score,
                "score_desktop": desktop_res["score"],
                "score_tablet": tablet_res["score"],
                "score_mobile": mobile_res["score"],
                "step_label": step_label,
                "step_number": step_number,
                "screenshot_desktop": screenshot_desktop,
                "screenshot_tablet": screenshot_tablet,
                "screenshot_mobile": screenshot_mobile,
                "issues": combined_formatted_issues,
                "internal_links": new_page_raw.get("internal_links", [])
            }

        ws_msg = {
            "audit_id": audit_id,
            "status": "RUNNING",
            "pages_crawled": pages_crawled,
            "pages_total": pages_total,
            "current_url": current_url,
            "cpu_usage": cpu,
            "memory_usage": ram,
            "workers_active": progress_data.get("workers_active", 0),
            "queue_size": progress_data.get("queue_size", 0),
            "new_page": new_page_payload
        }
        await manager.broadcast_to_audit(audit_id, ws_msg)

    crawler.progress_callback = lambda data: asyncio.create_task(page_callback(data))

    try:
        await crawler.run()
        
        # Complete DB updates and scoring
        async with db_lock:
            pages_db = database.get_pages_for_audit(audit_id)
            issues_db = database.get_all_issues_for_audit(audit_id)
            
            journey = JourneyBuilder.build_journey(audit_id, pages_db, issues_db)
            global_score = journey["global_score"]
            
            # Calculate separate viewport averages
            avg_desktop = round(sum(p["score_desktop"] for p in pages_db) / len(pages_db)) if pages_db else 100
            avg_tablet = round(sum(p["score_tablet"] for p in pages_db) / len(pages_db)) if pages_db else 100
            avg_mobile = round(sum(p["score_mobile"] for p in pages_db) / len(pages_db)) if pages_db else 100
            
            # Total estimated developer hours required (Fix time / 60)
            total_dev_minutes = sum(i.get("dev_effort_minutes", 0) for i in issues_db)
            dev_hours_est = max(1, round(total_dev_minutes / 60))
            
            database.update_audit_status(
                audit_id=audit_id,
                status="COMPLETED",
                pages_crawled=len(pages_db),
                pages_total=len(pages_db),
                global_score=global_score,
                desktop_score=avg_desktop,
                tablet_score=avg_tablet,
                mobile_score=avg_mobile,
                total_issues=len(issues_db),
                dev_hours_est=dev_hours_est
            )
            
        final_ws_msg = {
            "audit_id": audit_id,
            "status": "COMPLETED",
            "pages_crawled": len(pages_db),
            "pages_total": len(pages_db),
            "global_score": global_score,
            "current_url": "Audit completed successfully."
        }
        await manager.broadcast_to_audit(audit_id, final_ws_msg)
        logger.info(f"Background audit {audit_id} completed successfully.")
        
    except Exception as e:
        logger.exception(f"Error executing background audit {audit_id}: {e}")
        try:
            database.update_audit_status(audit_id, "FAILED")
            await manager.broadcast_to_audit(audit_id, {
                "audit_id": audit_id,
                "status": "FAILED",
                "current_url": f"Crawl failed: {str(e)}",
                "pages_crawled": len(crawled_pages_data),
                "pages_total": len(crawled_pages_data)
            })
        except Exception:
            pass
    finally:
        active_crawlers.pop(audit_id, None)

# HTTP REST API Endpoints

@router.get("/api/audits")
async def list_audits():
    """
    Returns list of all past audits.
    """
    return database.get_all_audits()

@router.post("/api/audits")
async def start_audit(request: AuditCreateRequest, background_tasks: BackgroundTasks):
    audit_id = str(uuid.uuid4())
    
    database.create_audit(
        audit_id=audit_id,
        url=request.url,
        max_pages=request.max_pages,
        max_depth=request.max_depth
    )
    
    background_tasks.add_task(
        run_audit_task,
        audit_id=audit_id,
        url=request.url,
        max_pages=request.max_pages,
        max_depth=request.max_depth
    )
    
    return {"audit_id": audit_id, "status": "PENDING"}

@router.get("/api/audits/{audit_id}/status")
async def get_audit_status(audit_id: str):
    audit = database.get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found")
    return audit

@router.post("/api/audits/{audit_id}/pause")
async def pause_audit(audit_id: str):
    crawler = active_crawlers.get(audit_id)
    if not crawler:
        raise HTTPException(status_code=404, detail="Active crawler session not found")
    crawler.paused = True
    return {"message": "Audit paused."}

@router.post("/api/audits/{audit_id}/resume")
async def resume_audit(audit_id: str):
    crawler = active_crawlers.get(audit_id)
    if not crawler:
        raise HTTPException(status_code=404, detail="Active crawler session not found")
    crawler.paused = False
    return {"message": "Audit resumed."}

@router.post("/api/audits/{audit_id}/stop")
async def stop_audit(audit_id: str):
    crawler = active_crawlers.get(audit_id)
    if not crawler:
        # If crawler is not in memory but status is running, update DB status directly
        audit = database.get_audit(audit_id)
        if audit and audit["status"] == "RUNNING":
            database.update_audit_status(audit_id, "COMPLETED")
            return {"message": "Audit status updated in DB."}
        raise HTTPException(status_code=404, detail="Active crawler session not found")
    crawler.stopped = True
    return {"message": "Audit stop sequence triggered."}

@router.delete("/api/audits/{audit_id}")
async def delete_audit(audit_id: str):
    database.delete_audit(audit_id)
    return {"message": "Audit deleted successfully."}

@router.get("/api/audits/compare")
async def compare_audits(a: str = Query(...), b: str = Query(...)):
    """
    Compares two completed audits and calculates difference analytics.
    """
    audit_a = database.get_audit(a)
    audit_b = database.get_audit(b)
    if not audit_a or not audit_b:
        raise HTTPException(status_code=404, detail="One or both audits not found")
        
    pages_a = database.get_pages_for_audit(a)
    pages_b = database.get_pages_for_audit(b)
    
    issues_a = database.get_all_issues_for_audit(a)
    issues_b = database.get_all_issues_for_audit(b)
    
    # URL to scores lookup mapping
    scores_a = {p["url"]: p for p in pages_a}
    scores_b = {p["url"]: p for p in pages_b}
    
    improved_pages = []
    regressed_pages = []
    score_shifts = []
    
    for url, p_b in scores_b.items():
        if url in scores_a:
            p_a = scores_a[url]
            diff = p_b["score"] - p_a["score"]
            score_shifts.append({"url": url, "score_a": p_a["score"], "score_b": p_b["score"], "diff": diff})
            if diff > 0:
                improved_pages.append({"url": url, "score_a": p_a["score"], "score_b": p_b["score"], "diff": diff})
            elif diff < 0:
                regressed_pages.append({"url": url, "score_a": p_a["score"], "score_b": p_b["score"], "diff": diff})
                
    # Issues deduplication matching (using selector and category hash keys)
    def get_issue_key(i):
        return f"{i['category']}_{i['element_selector']}_{i['css_property']}"
        
    keys_a = {get_issue_key(i) for i in issues_a if i["element_selector"]}
    keys_b = {get_issue_key(i) for i in issues_b if i["element_selector"]}
    
    new_issues = [i for i in issues_b if get_issue_key(i) not in keys_a]
    resolved_issues = [i for i in issues_a if get_issue_key(i) not in keys_b]
    
    return {
        "score_diff": round(audit_b["global_score"] - audit_a["global_score"], 2),
        "total_issues_diff": audit_b["total_issues"] - audit_a["total_issues"],
        "dev_hours_diff": audit_b["dev_hours_est"] - audit_a["dev_hours_est"],
        "improved_count": len(improved_pages),
        "regressed_count": len(regressed_pages),
        "new_issues_count": len(new_issues),
        "resolved_issues_count": len(resolved_issues),
        "improved_pages": improved_pages,
        "regressed_pages": regressed_pages,
        "new_issues": new_issues[:20],  # cap list details
        "resolved_issues": resolved_issues[:20]
    }

@router.get("/api/audits/{audit_id}/journey")
async def get_audit_journey(audit_id: str):
    audit = database.get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found")
        
    pages = database.get_pages_for_audit(audit_id)
    issues = database.get_all_issues_for_audit(audit_id)
    
    journey = JourneyBuilder.build_journey(audit_id, pages, issues)
    return journey

@router.get("/api/audits/{audit_id}/pages")
async def get_audit_pages(
    audit_id: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1),
    search: Optional[str] = None
):
    audit = database.get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found")
        
    pages = database.get_pages_for_audit(audit_id)
    
    if search:
        search = search.lower()
        pages = [p for p in pages if search in p["url"].lower() or (p["step_label"] and search in p["step_label"].lower())]
        
    start_idx = (page - 1) * page_size
    end_idx = start_idx + page_size
    paginated = pages[start_idx:end_idx]
    
    return {
        "pages": paginated,
        "total_pages": len(pages),
        "current_page": page,
        "page_size": page_size
    }

@router.get("/api/audits/{audit_id}/pages/{page_id}")
async def get_audit_page_detail(audit_id: str, page_id: str):
    detail = database.get_page_details(page_id)
    if not detail or detail["audit_id"] != audit_id:
        raise HTTPException(status_code=404, detail="Page details not found")
    return detail

@router.get("/api/audits/{audit_id}/graph")
async def get_audit_graph(audit_id: str):
    audit = database.get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found")
        
    pages = database.get_pages_for_audit(audit_id)
    
    nodes = []
    url_to_id = {}
    
    for p in pages:
        url_to_id[p["url"]] = p["id"]
        
        page_detail = database.get_page_details(p["id"])
        issues_count = len(page_detail["issues"]) if page_detail else 0
        critical_count = sum(1 for i in page_detail["issues"] if i["severity"] == "Critical") if page_detail else 0
        
        nodes.append({
            "id": p["id"],
            "url": p["url"],
            "step_label": p["step_label"],
            "step_number": p["step_number"],
            "score": p["score"],
            "issues_count": issues_count,
            "critical_count": critical_count
        })
        
    edges = []
    for p in pages:
        page_detail = database.get_page_details(p["id"])
        if not page_detail or not page_detail.get("dom_snapshot"):
            continue
            
        from bs4 import BeautifulSoup
        soup = BeautifulSoup(page_detail["dom_snapshot"], "html.parser")
        links = [a.get("href") for a in soup.find_all("a", href=True)]
        
        from backend.crawler.url_utils import normalize_url
        seen_edges = set()
        for link in links:
            try:
                normalized = normalize_url(link)
                if normalized in url_to_id:
                    target_id = url_to_id[normalized]
                    if target_id == p["id"]:
                        continue
                    edge_key = (p["id"], target_id)
                    if edge_key not in seen_edges:
                        seen_edges.add(edge_key)
                        edges.append({
                            "source": p["id"],
                            "target": target_id
                        })
            except Exception:
                pass
                
    return {
        "nodes": nodes,
        "edges": edges
    }

# WebSocket Endpoint for progress streaming

@router.websocket("/api/audits/{audit_id}/ws")
async def websocket_progress_endpoint(websocket: WebSocket, audit_id: str):
    await manager.connect(audit_id, websocket)
    try:
        audit = database.get_audit(audit_id)
        if audit:
            await websocket.send_json({
                "audit_id": audit_id,
                "status": audit["status"],
                "pages_crawled": audit["pages_crawled"],
                "pages_total": audit["pages_total"],
                "global_score": audit["global_score"],
                "current_url": "Connecting..."
            })
            
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(audit_id, websocket)
    except Exception as e:
        logger.error(f"WebSocket error for audit {audit_id}: {e}")
        manager.disconnect(audit_id, websocket)
