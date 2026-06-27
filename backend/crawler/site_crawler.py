import asyncio
import os
import uuid
import logging
import urllib.robotparser
import xml.etree.ElementTree as ET
from urllib.parse import urlparse, urljoin
from typing import Dict, Any, List, Set, Callable
import httpx

from playwright.async_api import async_playwright, Browser, BrowserContext, Page
from backend.crawler.url_utils import normalize_url, is_same_domain, get_url_hash
from backend.audit_runner import JS_AUDIT_SCRIPT

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("SiteCrawler")

class SiteCrawler:
    def __init__(
        self,
        base_url: str,
        audit_id: str,
        max_pages: int = 400,
        max_depth: int = 5,
        workers: int = 5,
        timeout_per_page: float = 15.0,
        retry_count: int = 1,
        progress_callback: Callable[[Dict[str, Any]], None] = None
    ):
        self.base_url = normalize_url(base_url)
        self.audit_id = audit_id
        self.max_pages = max_pages
        self.max_depth = max_depth
        self.workers = workers
        self.timeout_per_page = timeout_per_page * 1000  # to ms
        self.retry_count = retry_count
        self.progress_callback = progress_callback
        
        self.visited_hashes: Set[str] = set()
        self.pages_crawled = 0
        self.pages_total = 1
        
        # State Controls for Pause/Stop
        self.paused = False
        self.stopped = False
        
        # Telemetry metrics
        self.failed_count = 0
        self.workers_active = 0
        self.queue = asyncio.Queue()
        
        self.screenshots_dir = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "static",
            "screenshots",
            self.audit_id
        )
        os.makedirs(self.screenshots_dir, exist_ok=True)
        
        # Robots.txt parser
        self.robot_parser = urllib.robotparser.RobotFileParser()
        self.robots_loaded = False

    async def load_robots_and_sitemap(self):
        """
        Attempts to load robots.txt and discover sitemap URLs.
        """
        parsed = urlparse(self.base_url)
        robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
        sitemap_url = f"{parsed.scheme}://{parsed.netloc}/sitemap.xml"
        
        # Parse robots.txt
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                res = await client.get(robots_url)
                if res.status_code == 200:
                    self.robot_parser.parse(res.text.splitlines())
                    self.robots_loaded = True
                    logger.info("robots.txt loaded and parsed successfully.")
        except Exception as e:
            logger.warning(f"Could not load robots.txt: {e}")
            
        # Parse sitemap.xml
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                res = await client.get(sitemap_url)
                if res.status_code == 200:
                    root = ET.fromstring(res.text)
                    # Handle namespaces
                    ns = {"ns": "http://www.sitemaps.org/schemas/sitemap/0.9"}
                    urls = [elem.text for elem in root.findall(".//ns:loc", ns)]
                    
                    added_count = 0
                    for u in urls:
                        norm = normalize_url(u)
                        if is_same_domain(norm, self.base_url):
                            u_hash = get_url_hash(norm)
                            if u_hash not in self.visited_hashes:
                                self.visited_hashes.add(u_hash)
                                await self.queue.put((norm, 0))
                                added_count += 1
                                
                    if added_count > 0:
                        self.pages_total += added_count
                        logger.info(f"Seeded {added_count} URLs from sitemap.xml.")
        except Exception as e:
            logger.warning(f"Could not load/parse sitemap.xml: {e}")

    def is_allowed_by_robots(self, url: str) -> bool:
        if not self.robots_loaded:
            return True
        try:
            return self.robot_parser.can_fetch("*", url)
        except Exception:
            return True

    async def run(self) -> List[Dict[str, Any]]:
        results = []
        
        # Load robots and sitemap
        await self.load_robots_and_sitemap()
        
        # Seed Base URL if queue is empty
        if self.queue.empty():
            await self.queue.put((self.base_url, 0))
            self.visited_hashes.add(get_url_hash(self.base_url))
            
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            semaphore = asyncio.Semaphore(self.workers)
            results_lock = asyncio.Lock()
            
            async def worker():
                nonlocal results
                while not self.stopped:
                    # Check Pause loop
                    while self.paused and not self.stopped:
                        await asyncio.sleep(0.5)
                        
                    async with results_lock:
                        if self.pages_crawled >= self.max_pages:
                            break
                            
                    try:
                        try:
                            url, depth = await asyncio.wait_for(self.queue.get(), timeout=2.0)
                        except asyncio.TimeoutError:
                            if self.workers_active == 0:
                                break
                            continue
                            
                        # Robots check
                        if not self.is_allowed_by_robots(url):
                            logger.info(f"Skipping {url} (disallowed by robots.txt)")
                            self.queue.task_done()
                            continue
                            
                        async with results_lock:
                            self.workers_active += 1
                            
                        # Concurrency process page
                        page_data = None
                        async with semaphore:
                            page_data = await self.process_page_with_retry(browser, url, depth)
                            
                        async with results_lock:
                            self.workers_active -= 1
                            if page_data:
                                results.append(page_data)
                                self.pages_crawled += 1
                                
                                # Send progress updates via callback
                                if self.progress_callback:
                                    self.progress_callback({
                                        "status": "RUNNING",
                                        "pages_crawled": self.pages_crawled,
                                        "pages_total": self.pages_total,
                                        "current_url": url,
                                        "recent_pages": results[-10:],
                                        "workers_active": self.workers_active,
                                        "queue_size": self.queue.qsize()
                                    })
                                    
                            self.queue.task_done()
                            
                            if self.pages_crawled >= self.max_pages:
                                break
                    except Exception as e:
                        logger.error(f"Error in crawler worker: {e}")
                        
            worker_tasks = [asyncio.create_task(worker()) for _ in range(self.workers)]
            await asyncio.gather(*worker_tasks)
            await browser.close()
            
        return results

    async def process_page_with_retry(self, browser: Browser, url: str, depth: int) -> Dict[str, Any]:
        for attempt in range(self.retry_count + 1):
            try:
                return await self.process_page(browser, url, depth)
            except Exception as e:
                logger.warning(f"Attempt {attempt + 1} failed for {url}: {e}")
                if attempt == self.retry_count:
                    # Logging the crawl error inside a valid page structure rather than crashing!
                    logger.error(f"Crawl error on {url} logged to database.")
                    page_id = str(uuid.uuid4())
                    self.failed_count += 1
                    
                    return {
                        "page_id": page_id,
                        "audit_id": self.audit_id,
                        "url": url,
                        "screenshot_path": None,
                        "screenshot_desktop": None,
                        "screenshot_tablet": None,
                        "screenshot_mobile": None,
                        "dom_snapshot": f"<html><body>Crawl Error: {str(e)}</body></html>",
                        "internal_links": [],
                        "depth": depth,
                        "status_code": 500,
                        "load_time_ms": 0,
                        "is_broken": True,
                        "browser_extracted_issues": [{
                            "severity": "Critical",
                            "category": "Crawl Performance",
                            "element_selector": "window",
                            "explanation": f"Page failed to load or timed out. Reason: {str(e)}",
                            "css_property": None,
                            "old_value": None,
                            "new_value": None
                        }]
                    }
                await asyncio.sleep(1.0)

    async def process_page(self, browser: Browser, url: str, depth: int) -> Dict[str, Any]:
        logger.info(f"Auditing page viewports: {url} at depth {depth}")
        
        context: BrowserContext = await browser.new_context(
            viewport={"width": 1280, "height": 800},
            device_scale_factor=1
        )
        page: Page = await context.new_page()
        
        try:
            start_time = asyncio.get_event_loop().time()
            
            # Load page
            response = await page.goto(url, wait_until="networkidle", timeout=self.timeout_per_page)
            load_time_ms = int((asyncio.get_event_loop().time() - start_time) * 1000)
            
            status_code = response.status if response else 200
            
            page_id = str(uuid.uuid4())
            
            # 1. Desktop Viewport Screenshot & Auditing
            desktop_filename = f"{page_id}_desktop.png"
            desktop_path = os.path.join(self.screenshots_dir, desktop_filename)
            await page.screenshot(path=desktop_path, full_page=False)
            desktop_issues = await page.evaluate(JS_AUDIT_SCRIPT)
            
            # 2. Tablet Viewport Screenshot & Auditing
            tablet_filename = f"{page_id}_tablet.png"
            tablet_path = os.path.join(self.screenshots_dir, tablet_filename)
            await page.set_viewport_size({"width": 768, "height": 1024})
            await page.screenshot(path=tablet_path, full_page=False)
            tablet_issues = await page.evaluate(JS_AUDIT_SCRIPT)
            
            # 3. Mobile Viewport Screenshot & Auditing
            mobile_filename = f"{page_id}_mobile.png"
            mobile_path = os.path.join(self.screenshots_dir, mobile_filename)
            await page.set_viewport_size({"width": 375, "height": 667})
            await page.screenshot(path=mobile_path, full_page=False)
            mobile_issues = await page.evaluate(JS_AUDIT_SCRIPT)
            
            # Capture DOM snapshot
            dom_snapshot = await page.content()
            
            # Read internal links (for desktop links queue discovery)
            links = await page.evaluate("""
                () => Array.from(document.querySelectorAll('a[href]')).map(a => a.href)
            """)
            
            # Canonical URL matching check
            canonical = await page.evaluate("""
                () => {
                    const el = document.querySelector('link[rel="canonical"]');
                    return el ? el.href : null;
                }
            """)
            
            # Queue discovery links
            internal_links = []
            for link in links:
                normalized_link = normalize_url(link)
                if not normalized_link:
                    continue
                if is_same_domain(normalized_link, self.base_url):
                    link_hash = get_url_hash(normalized_link)
                    if link_hash not in self.visited_hashes:
                        self.visited_hashes.add(link_hash)
                        internal_links.append(normalized_link)
                        if depth < self.max_depth:
                            await self.queue.put((normalized_link, depth + 1))
                            self.pages_total += 1
                            
            unique_internal_links = list(set(internal_links))
            
            # Compile issues list with device type mapping
            for issue in desktop_issues:
                issue["device_type"] = "desktop"
            for issue in tablet_issues:
                issue["device_type"] = "tablet"
            for issue in mobile_issues:
                issue["device_type"] = "mobile"
                
            combined_issues = desktop_issues + tablet_issues + mobile_issues
            
            await page.close()
            await context.close()
            
            return {
                "page_id": page_id,
                "audit_id": self.audit_id,
                "url": url,
                "screenshot_path": f"/static/screenshots/{self.audit_id}/{desktop_filename}", # default
                "screenshot_desktop": f"/static/screenshots/{self.audit_id}/{desktop_filename}",
                "screenshot_tablet": f"/static/screenshots/{self.audit_id}/{tablet_filename}",
                "screenshot_mobile": f"/static/screenshots/{self.audit_id}/{mobile_filename}",
                "dom_snapshot": dom_snapshot,
                "internal_links": unique_internal_links,
                "depth": depth,
                "status_code": status_code,
                "load_time_ms": load_time_ms,
                "is_broken": status_code >= 400,
                "canonical_url": canonical,
                "browser_extracted_issues": combined_issues
            }
        except Exception as e:
            try:
                await page.close()
            except Exception:
                pass
            try:
                await context.close()
            except Exception:
                pass
            raise e
