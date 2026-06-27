import React, { useState, useEffect, useRef } from "react";
import { Play, Pause, Square, Sparkles, Activity, FileDown, ShieldAlert, CheckCircle, Monitor, Tablet, Smartphone, Terminal, Eye, Command, Search, History, Trash2, ArrowRight } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

import { useWebSocket } from "../hooks/useWebSocket";
import { useAuditData } from "../hooks/useAuditData";
import { JourneyTimeline } from "./JourneyTimeline";
import { SiteGraph } from "./SiteGraph";
import { PageDetailPanel } from "./PageDetailPanel";
import { ExportModal } from "./ExportModal";
import { UXRadarChart } from "./UXRadarChart";
import { VisualRegression } from "./VisualRegression";

export default function AuditDashboard() {
  // Navigation: "landing" | "cockpit"
  const [viewState, setViewState] = useState("landing");
  const [targetUrl, setTargetUrl] = useState("https://quotes.toscrape.com/");
  const [unlimitedMode, setUnlimitedMode] = useState(true);
  const [maxPages, setMaxPages] = useState(40);
  const [maxDepth, setMaxDepth] = useState(3);
  
  // Audits state logs
  const [currentAuditId, setCurrentAuditId] = useState(null);
  const [pastAudits, setPastAudits] = useState([]);
  
  // Progressive Cockpit Data binding (Real-time feeds)
  const [pagesList, setPagesList] = useState([]);
  const [issuesList, setIssuesList] = useState([]);
  const [graphData, setGraphData] = useState({ nodes: [], edges: [] });
  const [terminalLogs, setTerminalLogs] = useState([]);
  const [runningScore, setRunningScore] = useState(100);
  const [telemetry, setTelemetry] = useState({ cpu: 0, ram: 0, workers: 0, queue: 0 });
  const [activePageId, setActivePageId] = useState(null);
  const [selectedPageDetails, setSelectedPageDetails] = useState(null);
  const [currentCrawlUrl, setCurrentCrawlUrl] = useState("");
  const [currentCrawlScreenshot, setCurrentCrawlScreenshot] = useState(null);

  // Spotlight Command Palette
  const [showPalette, setShowPalette] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");

  const { fetchPageDetails, fetchJourney, fetchGraph } = useAuditData();
  const [showExportModal, setShowExportModal] = useState(false);
  const [compareA, setCompareA] = useState("");
  const [compareB, setCompareB] = useState("");
  const [comparisonResults, setComparisonResults] = useState(null);
  const [showRegressionModal, setShowRegressionModal] = useState(false);

  // Connect to live WebSocket progress stream
  const { progress, connectWS, disconnectWS } = useWebSocket(currentAuditId);

  useEffect(() => {
    loadPastAudits();
    
    // Command Palette hotkey listener (Ctrl + K)
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setShowPalette(prev => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const loadPastAudits = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/audits");
      const data = await res.json();
      setPastAudits(data);
    } catch (e) {
      console.error("Failed to load audits:", e);
    }
  };

  // Launch New Audit
  const handleLaunch = async (e) => {
    if (e) e.preventDefault();
    if (!targetUrl) return;

    // Reset progressive feeds
    setPagesList([]);
    setIssuesList([]);
    setGraphData({ nodes: [], edges: [] });
    setTerminalLogs([`[System] Initializing audit session...`, `[System] Fetching robots.txt & parsing sitemap.xml...`]);
    setRunningScore(100);
    setCurrentCrawlScreenshot(null);
    
    try {
      const res = await fetch("http://localhost:8000/api/audits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: targetUrl,
          max_pages: unlimitedMode ? 5000 : maxPages,
          max_depth: unlimitedMode ? 10 : maxDepth
        })
      });
      const data = await res.json();
      
      setCurrentAuditId(data.audit_id);
      setViewState("cockpit");
      connectWS(data.audit_id);
    } catch (err) {
      console.error("Launch error:", err);
    }
  };

  // Listen and incrementally ingest WebSocket progress events
  useEffect(() => {
    if (!progress) return;

    // Ingest telemetries
    setTelemetry({
      cpu: progress.cpu_usage || 0,
      ram: progress.memory_usage || 0,
      workers: progress.workers_active || 0,
      queue: progress.queue_size || 0
    });

    if (progress.current_url) {
      setCurrentCrawlUrl(progress.current_url);
    }

    // Ingest new page packet dynamically
    if (progress.new_page) {
      const page = progress.new_page;
      
      // Update sitemap lists
      setPagesList(prev => {
        if (prev.some(p => p.id === page.id)) return prev;
        const updated = [...prev, page];
        // Calculate rolling global average
        const avg = Math.round(updated.reduce((acc, curr) => acc + curr.score, 0) / updated.length);
        setRunningScore(avg);
        return updated;
      });

      // Update terminal log
      setTerminalLogs(prev => [
        ...prev,
        `✓ [200 OK] ${page.url} (${page.step_label}) - Score: ${page.score}/100 - Issues: ${page.issues.length}`
      ]);

      // Update current virtual browser viewport screenshot
      if (page.screenshot_desktop) {
        setCurrentCrawlScreenshot(page.screenshot_desktop);
      }

      // Update graph nodes and edges lists
      setGraphData(prev => {
        const nodes = [...prev.nodes];
        if (!nodes.some(n => n.id === page.id)) {
          nodes.push({
            id: page.id,
            url: page.url,
            step_label: page.step_label,
            step_number: page.step_number,
            score: page.score,
            issues_count: page.issues.length,
            critical_count: page.issues.filter(i => i.severity === "Critical").length
          });
        }

        // Add sitemap link edges
        const edges = [...prev.edges];
        if (page.internal_links) {
          page.internal_links.forEach(link => {
            const matchedNode = nodes.find(n => n.url === link);
            if (matchedNode) {
              const edgeExists = edges.some(e => 
                (e.source === page.id && e.target === matchedNode.id) ||
                (e.source === matchedNode.id && e.target === page.id)
              );
              if (!edgeExists) {
                edges.push({ source: page.id, target: matchedNode.id });
              }
            }
          });
        }
        return { nodes, edges };
      });
    }

    // Handle completed session transition
    if (progress.status === "COMPLETED") {
      setTerminalLogs(prev => [...prev, `[System] Audit Completed successfully!`]);
      disconnectWS();
      loadStaticReport(progress.audit_id || currentAuditId);
    } else if (progress.status === "FAILED") {
      setTerminalLogs(prev => [...prev, `[Error] Crawler crashed or timed out.`]);
      disconnectWS();
    }
  }, [progress]);

  // Load completed static report
  const loadStaticReport = async (auditId) => {
    setCurrentAuditId(auditId);
    setViewState("cockpit");
    
    // Fetch final scores, pages, and graph layout
    const graph = await fetchGraph(auditId);
    if (graph) setGraphData(graph);
    
    const journey = await fetchJourney(auditId);
    if (journey && journey.steps) {
      setRunningScore(journey.global_score);
      const pages = [];
      journey.steps.forEach(s => pages.push(...s.pages));
      setPagesList(pages);
      
      // Auto-inspect first page
      if (pages.length > 0) {
        handleInspectPage(pages[0].id);
      }
    }
    loadPastAudits();
  };

  const handleInspectPage = async (pageId) => {
    setActivePageId(pageId);
    const detail = await fetchPageDetails(currentAuditId, pageId);
    setSelectedPageDetails(detail);
  };

  // Active Crawl Control Handlers
  const handlePause = async () => {
    await fetch(`http://localhost:8000/api/audits/${currentAuditId}/pause`, { method: "POST" });
  };
  const handleResume = async () => {
    await fetch(`http://localhost:8000/api/audits/${currentAuditId}/resume`, { method: "POST" });
  };
  const handleStop = async () => {
    await fetch(`http://localhost:8000/api/audits/${currentAuditId}/stop`, { method: "POST" });
  };

  const handleDeleteAudit = async (id, e) => {
    e.stopPropagation();
    if (window.confirm("Are you sure you want to delete this report?")) {
      await fetch(`http://localhost:8000/api/audits/${id}`, { method: "DELETE" });
      loadPastAudits();
    }
  };

  // Compare Audits delta trigger
  const handleCompareAudits = async () => {
    if (!compareA || !compareB) return;
    try {
      const res = await fetch(`http://localhost:8000/api/audits/compare?a=${compareA}&b=${compareB}`);
      const data = await res.json();
      setComparisonResults(data);
      setShowRegressionModal(true);
    } catch (e) {
      console.error("Comparison failed:", e);
    }
  };

  // Filter command palette options
  const filteredPages = pagesList.filter(p => p.url.toLowerCase().includes(paletteQuery.toLowerCase()));

  return (
    <div style={{ minHeight: "100vh", position: "relative", overflowX: "hidden", display: "flex", flexDirection: "column" }}>
      
      {/* Auroras background glow */}
      <div style={{
        position: "absolute",
        top: "-15%",
        left: "10%",
        width: "600px",
        height: "600px",
        borderRadius: "50%",
        background: "radial-gradient(circle, var(--accent-glow) 0%, transparent 80%)",
        pointerEvents: "none",
        zIndex: -1
      }} />

      {/* OS Command Bar Header */}
      <header style={{
        padding: "12px 32px",
        borderBottom: "1px solid var(--border-subtle)",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        background: "rgba(3, 7, 18, 0.8)",
        backdropFilter: "blur(20px)",
        position: "sticky",
        top: 0,
        zIndex: 1000
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }} onClick={() => setViewState("landing")}>
          <div style={{
            background: "var(--accent-gradient)",
            padding: "8px",
            borderRadius: "10px",
            display: "flex",
            alignItems: "center",
            boxShadow: "0 0 15px var(--accent-glow)"
          }}>
            <Sparkles size={18} color="white" />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: "16px", fontWeight: "900", letterSpacing: "-0.5px" }}>ManualMate</h1>
            <span style={{ fontSize: "9px", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.5px" }}>Cinematic Command Center</span>
          </div>
        </div>

        {/* Ctrl+K Search bar hook */}
        {viewState === "cockpit" && (
          <div
            onClick={() => setShowPalette(true)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              background: "var(--surface-primary)",
              border: "1px solid var(--border-subtle)",
              padding: "6px 14px",
              borderRadius: "8px",
              cursor: "pointer",
              fontSize: "12px",
              color: "var(--text-secondary)",
              minWidth: "220px"
            }}
          >
            <Search size={14} />
            <span>Search pages...</span>
            <span style={{ marginLeft: "auto", fontSize: "10px", background: "var(--surface-elevated)", padding: "2px 4px", borderRadius: "4px" }}>Ctrl K</span>
          </div>
        )}

        <div style={{ display: "flex", gap: "12px" }}>
          {viewState === "cockpit" && (
            <>
              <button
                onClick={() => setViewState("landing")}
                className="glass-panel"
                style={{ background: "transparent", color: "white", padding: "6px 12px", borderRadius: "6px", border: "1px solid var(--border-subtle)", cursor: "pointer", fontSize: "12px" }}
              >
                Exit Workspace
              </button>
              <button
                onClick={() => setShowExportModal(true)}
                style={{ background: "var(--accent-gradient)", color: "white", padding: "6px 12px", borderRadius: "6px", border: "none", cursor: "pointer", fontWeight: "700", display: "flex", alignItems: "center", gap: "6px", fontSize: "12px" }}
              >
                <FileDown size={14} /> Export
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Container */}
      <div style={{ flexGrow: 1, display: "flex", flexDirection: "column" }}>
        
        {/* VIEW 1: LANDING HOMEPAGE */}
        {viewState === "landing" && (
          <div style={{ maxWidth: "1200px", margin: "40px auto", width: "100%", display: "flex", flexDirection: "column", gap: "32px", padding: "0 24px" }}>
            
            {/* Onboarding text */}
            <div style={{ textAlign: "center", padding: "30px 0" }}>
              <motion.h1
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ fontSize: "40px", fontWeight: "900", margin: "0 0 12px", background: "linear-gradient(to right, #ffffff, #9ca3af)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}
              >
                Futuristic UX Command Center
              </motion.h1>
              <p style={{ color: "var(--text-secondary)", fontSize: "15px", maxWidth: "550px", margin: "0 auto" }}>
                Start a scan to watch sitemaps crawl, radar grids morph, and layout nodes connect on the Site Graph in real time.
              </p>
            </div>

            {/* Launch controls panel */}
            <div className="glass-panel" style={{ padding: "28px", borderRadius: "14px" }}>
              <h3 style={{ margin: "0 0 16px", fontSize: "16px", fontWeight: "800" }}>Configure UX Target Scan</h3>
              <form onSubmit={handleLaunch} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div style={{ display: "flex", gap: "12px" }}>
                  <input
                    type="url"
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                    placeholder="https://example.com"
                    required
                    style={{ flexGrow: 1, background: "var(--surface-secondary)", border: "1px solid var(--border-subtle)", padding: "12px 16px", borderRadius: "8px", color: "white", fontSize: "14px" }}
                  />
                  <button
                    type="submit"
                    style={{ background: "var(--accent-gradient)", border: "none", color: "white", padding: "0 24px", borderRadius: "8px", fontSize: "14px", fontWeight: "800", cursor: "pointer", display: "flex", alignItems: "center", gap: "6px" }}
                  >
                    <Play size={14} fill="white" /> Launch Audit
                  </button>
                </div>
                
                <div style={{ display: "flex", gap: "24px", alignItems: "center", fontSize: "13px" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={unlimitedMode}
                      onChange={(e) => setUnlimitedMode(e.target.checked)}
                    />
                    Unlimited Discovery mode (Full site crawl)
                  </label>
                  
                  {!unlimitedMode && (
                    <div style={{ display: "flex", gap: "12px" }}>
                      <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        Max Pages:
                        <input
                          type="number"
                          value={maxPages}
                          onChange={(e) => setMaxPages(Number(e.target.value))}
                          style={{ width: "60px", background: "var(--surface-secondary)", border: "1px solid var(--border-subtle)", padding: "3px 6px", borderRadius: "4px", color: "white" }}
                        />
                      </label>
                      <label style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        Max Depth:
                        <input
                          type="number"
                          value={maxDepth}
                          onChange={(e) => setMaxDepth(Number(e.target.value))}
                          style={{ width: "50px", background: "var(--surface-secondary)", border: "1px solid var(--border-subtle)", padding: "3px 6px", borderRadius: "4px", color: "white" }}
                        />
                      </label>
                    </div>
                  )}
                </div>
              </form>
            </div>

            {/* Registry table */}
            {pastAudits.length > 0 && (
              <div className="glass-panel" style={{ padding: "28px", borderRadius: "14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <History size={16} color="var(--accent)" />
                    <h3 style={{ margin: 0, fontSize: "16px", fontWeight: "800" }}>Completed Scans Registry</h3>
                  </div>
                  
                  {compareA && compareB && (
                    <button
                      onClick={handleCompareAudits}
                      style={{ background: "var(--accent-gradient)", border: "none", color: "white", padding: "6px 12px", borderRadius: "6px", fontSize: "12px", fontWeight: "700", cursor: "pointer" }}
                    >
                      Compare Audits
                    </button>
                  )}
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px", textAlign: "left" }}>
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--border-subtle)", color: "var(--text-muted)" }}>
                        <th style={{ padding: "10px 6px" }}>A</th>
                        <th style={{ padding: "10px 6px" }}>B</th>
                        <th style={{ padding: "10px 6px" }}>Domain</th>
                        <th style={{ padding: "10px 6px" }}>Status</th>
                        <th style={{ padding: "10px 6px" }}>Score</th>
                        <th style={{ padding: "10px 6px" }}>Pages</th>
                        <th style={{ padding: "10px 6px" }}>Issues</th>
                        <th style={{ padding: "10px 6px" }}>Dev Time</th>
                        <th style={{ padding: "10px 6px", textRight: "right" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pastAudits.map((a) => (
                        <tr
                          key={a.id}
                          onClick={() => loadStaticReport(a.id)}
                          style={{ borderBottom: "1px solid var(--border-subtle)", cursor: "pointer" }}
                        >
                          <td style={{ padding: "10px 6px" }} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="radio"
                              name="compare_a"
                              checked={compareA === a.id}
                              onChange={() => setCompareA(a.id)}
                            />
                          </td>
                          <td style={{ padding: "10px 6px" }} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="radio"
                              name="compare_b"
                              checked={compareB === a.id}
                              onChange={() => setCompareB(a.id)}
                            />
                          </td>
                          <td style={{ padding: "10px 6px", fontWeight: "700" }}>{new URL(a.url).hostname}</td>
                          <td style={{ padding: "10px 6px" }}>
                            <span style={{ fontSize: "10px", fontWeight: "700", color: a.status === "COMPLETED" ? "var(--score-excellent)" : "var(--score-moderate)" }}>
                              {a.status}
                            </span>
                          </td>
                          <td style={{ padding: "10px 6px", fontWeight: "800" }}>{a.status === "COMPLETED" ? `${a.global_score}` : "--"}</td>
                          <td style={{ padding: "10px 6px" }}>{a.pages_crawled}</td>
                          <td style={{ padding: "10px 6px" }}>{a.total_issues}</td>
                          <td style={{ padding: "10px 6px" }}>{a.dev_hours_est}h</td>
                          <td style={{ padding: "10px 6px", textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={(e) => handleDeleteAudit(a.id, e)}
                              style={{ background: "transparent", border: "none", color: "var(--score-critical)", cursor: "pointer" }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* VIEW 2: UNIFIED CINEMATIC COMMAND COCKPIT */}
        {viewState === "cockpit" && (
          <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 60px)", overflow: "hidden" }}>
            
            {/* Top Workspace Grid (Graph | Timeline | Executive) */}
            <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr", flexGrow: 1, overflow: "hidden", borderBottom: "1px solid var(--border-subtle)" }}>
              
              {/* Left Panel: Dynamic Canvas Site Graph */}
              <div style={{ borderRight: "1px solid var(--border-subtle)", display: "flex", flexDirection: "column", overflow: "hidden", position: "relative" }}>
                <div style={{ padding: "12px 20px", borderBottom: "1px solid var(--border-subtle)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <h4 style={{ margin: 0, fontSize: "11px", fontWeight: "800", textTransform: "uppercase", color: "var(--text-secondary)" }}>
                    Live Site Graph
                  </h4>
                  {progress && progress.status === "RUNNING" && (
                    <span style={{ fontSize: "10px", color: "var(--score-poor)", animation: "pulse 1.5s infinite" }}>
                      ● Crawling & Auditing...
                    </span>
                  )}
                </div>
                
                <div style={{ flexGrow: 1, background: "var(--surface-secondary)", position: "relative" }}>
                  <SiteGraph graphData={graphData} activePageId={activePageId} onPageSelect={handleInspectPage} />
                </div>
              </div>

              {/* Center Panel: Stepper Journey Timeline */}
              <div style={{ borderRight: "1px solid var(--border-subtle)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
                <div style={{ padding: "12px 20px", borderBottom: "1px solid var(--border-subtle)" }}>
                  <h4 style={{ margin: 0, fontSize: "11px", fontWeight: "800", textTransform: "uppercase", color: "var(--text-secondary)" }}>
                    Stepper Journey Path
                  </h4>
                </div>
                
                <div style={{ flexGrow: 1, padding: "20px", overflowY: "auto" }}>
                  {pagesList.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                      {/* Live Score Counter with expanding animated circles */}
                      <div style={{ display: "flex", alignItems: "center", gap: "16px", padding: "16px", background: "var(--surface-primary)", borderRadius: "8px", border: "1px solid var(--border-subtle)" }}>
                        <div style={{ position: "relative", width: "56px", height: "56px" }}>
                          <svg width="56" height="56" viewBox="0 0 36 36" style={{ transform: "rotate(-90deg)" }}>
                            <circle cx="18" cy="18" r="16" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="2.5" />
                            <circle cx="18" cy="18" r="16" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeDasharray={`${runningScore}, 100`} />
                          </svg>
                          <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "13px", fontWeight: "900" }}>
                            {runningScore}
                          </div>
                        </div>
                        <div>
                          <span style={{ fontSize: "10px", color: "var(--text-muted)", textTransform: "uppercase", display: "block" }}>Rolling Score</span>
                          <strong style={{ fontSize: "13px" }}>Watcher Score Growth</strong>
                        </div>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                        {pagesList.map((p, idx) => (
                          <div
                            key={p.id || idx}
                            onClick={() => handleInspectPage(p.id)}
                            style={{
                              padding: "10px 14px",
                              background: activePageId === p.id ? "rgba(139, 92, 246, 0.08)" : "var(--surface-primary)",
                              border: `1px solid ${activePageId === p.id ? "var(--accent)" : "var(--border-subtle)"}`,
                              borderRadius: "8px",
                              cursor: "pointer",
                              fontSize: "12.5px",
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center"
                            }}
                          >
                            <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingRight: "10px" }}>
                              <span style={{ fontSize: "9px", background: "var(--surface-elevated)", padding: "2px 6px", borderRadius: "4px", color: "var(--text-secondary)", marginRight: "8px" }}>
                                {p.step_label || "Page"}
                              </span>
                              <strong style={{ fontFamily: "var(--font-mono)" }}>{new URL(p.url).pathname || "/"}</strong>
                            </div>
                            <strong style={{ color: p.score >= 80 ? "var(--score-excellent)" : "var(--score-poor)" }}>{p.score}</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div style={{ textAlign: "center", padding: "40px 10px", color: "var(--text-muted)" }}>
                      <span className="animate-spin" style={{ display: "block", fontSize: "20px", marginBottom: "8px" }}>↻</span>
                      Waiting for crawled pages...
                    </div>
                  )}
                </div>
              </div>

              {/* Right Panel: Executive Dashboard & Inspections sidebar */}
              <div style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
                {selectedPageDetails ? (
                  <PageDetailPanel pageDetail={selectedPageDetails} />
                ) : (
                  <div style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "20px", height: "100%", overflowY: "auto" }}>
                    <div style={{ padding: "12px 0", borderBottom: "1px solid var(--border-subtle)" }}>
                      <h4 style={{ margin: 0, fontSize: "11px", fontWeight: "800", textTransform: "uppercase", color: "var(--text-secondary)" }}>
                        Executive Summary
                      </h4>
                    </div>
                    
                    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                      <UXRadarChart />
                      
                      <div className="glass-panel" style={{ padding: "16px", borderRadius: "8px", fontSize: "12.5px" }}>
                        <h5 style={{ margin: "0 0 10px", fontSize: "11px", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                          Audit Control Desk
                        </h5>
                        <div style={{ display: "flex", gap: "8px", width: "100%" }}>
                          {progress && progress.status === "RUNNING" && (
                            <>
                              <button onClick={handlePause} style={{ flexGrow: 1, padding: "8px", borderRadius: "6px", background: "var(--surface-secondary)", border: "1px solid var(--border-subtle)", color: "white", cursor: "pointer" }}>
                                Pause Crawl
                              </button>
                              <button onClick={handleStop} style={{ flexGrow: 1, padding: "8px", borderRadius: "6px", background: "var(--score-critical)", border: "none", color: "white", cursor: "pointer", fontWeight: "700" }}>
                                Stop Crawl
                              </button>
                            </>
                          )}
                          {progress && progress.paused && (
                            <button onClick={handleResume} style={{ flexGrow: 1, padding: "8px", borderRadius: "6px", background: "var(--score-excellent)", border: "none", color: "white", cursor: "pointer", fontWeight: "700" }}>
                              Resume Crawl
                            </button>
                          )}
                          {(!progress || progress.status === "COMPLETED") && (
                            <div style={{ color: "var(--score-excellent)", fontWeight: "600", fontSize: "12px", textAlign: "center", width: "100%" }}>
                              ✓ Session Finalized
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

            </div>

            {/* Bottom HUD Dashboard (Terminal logs + Playwright Browser Preview + Telemetry) */}
            <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr 1fr", height: "200px", minHeight: "200px", overflow: "hidden", background: "rgba(3, 7, 18, 0.95)" }}>
              
              {/* Log Console Terminal */}
              <div style={{ borderRight: "1px solid var(--border-subtle)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
                <div style={{ padding: "8px 16px", borderBottom: "1px solid var(--border-subtle)", display: "flex", alignItems: "center", gap: "6px", background: "var(--surface-secondary)" }}>
                  <Terminal size={12} color="var(--accent)" />
                  <span style={{ fontSize: "10px", fontWeight: "800", textTransform: "uppercase", color: "var(--text-secondary)" }}>Live Activity Console</span>
                </div>
                <div style={{ flexGrow: 1, padding: "12px", overflowY: "auto", fontFamily: "var(--font-mono)", fontSize: "11.5px", color: "#38bdf8", display: "flex", flexDirection: "column", gap: "4px" }}>
                  {terminalLogs.map((log, idx) => (
                    <div key={idx}>{log}</div>
                  ))}
                  {/* Keep scroll focus on last items */}
                  <div ref={(el) => { if (el) el.scrollIntoView({ behavior: "smooth" }); }} />
                </div>
              </div>

              {/* Playwright Virtual Browser screenshot log */}
              <div style={{ borderRight: "1px solid var(--border-subtle)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
                <div style={{ padding: "8px 16px", borderBottom: "1px solid var(--border-subtle)", display: "flex", alignItems: "center", gap: "6px", background: "var(--surface-secondary)" }}>
                  <Eye size={12} color="var(--accent)" />
                  <span style={{ fontSize: "10px", fontWeight: "800", textTransform: "uppercase", color: "var(--text-secondary)" }}>Virtual Browser Window</span>
                </div>
                <div style={{ flexGrow: 1, padding: "12px", display: "flex", alignItems: "center", justifyContent: "center", background: "#020617" }}>
                  {currentCrawlScreenshot ? (
                    <img
                      src={`http://localhost:8000${currentCrawlScreenshot}`}
                      alt="Virtual viewport render"
                      style={{ maxHeight: "140px", maxWidth: "100%", objectFit: "contain", borderRadius: "4px", border: "1px solid var(--border-subtle)" }}
                    />
                  ) : (
                    <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>Waiting for browser renders...</span>
                  )}
                </div>
              </div>

              {/* Concurrency System Telemetries */}
              <div style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
                <div style={{ padding: "8px 16px", borderBottom: "1px solid var(--border-subtle)", background: "var(--surface-secondary)" }}>
                  <span style={{ fontSize: "10px", fontWeight: "800", textTransform: "uppercase", color: "var(--text-secondary)" }}>Concurrency Telemetry</span>
                </div>
                <div style={{ flexGrow: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", padding: "12px" }}>
                  <div style={{ background: "var(--surface-primary)", padding: "8px 12px", borderRadius: "6px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <span style={{ fontSize: "9px", color: "var(--text-muted)", textTransform: "uppercase" }}>CPU Load</span>
                    <strong style={{ fontSize: "16px" }}>{telemetry.cpu}%</strong>
                  </div>
                  <div style={{ background: "var(--surface-primary)", padding: "8px 12px", borderRadius: "6px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <span style={{ fontSize: "9px", color: "var(--text-muted)", textTransform: "uppercase" }}>RAM (Memory)</span>
                    <strong style={{ fontSize: "16px" }}>{telemetry.ram}%</strong>
                  </div>
                  <div style={{ background: "var(--surface-primary)", padding: "8px 12px", borderRadius: "6px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <span style={{ fontSize: "9px", color: "var(--text-muted)", textTransform: "uppercase" }}>Concurrency</span>
                    <strong style={{ fontSize: "16px" }}>{telemetry.workers} workers</strong>
                  </div>
                  <div style={{ background: "var(--surface-primary)", padding: "8px 12px", borderRadius: "6px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <span style={{ fontSize: "9px", color: "var(--text-muted)", textTransform: "uppercase" }}>Queue Size</span>
                    <strong style={{ fontSize: "16px" }}>{telemetry.queue} URLs</strong>
                  </div>
                </div>
              </div>

            </div>

          </div>
        )}

      </div>

      {/* Spotlight Command Palette (Ctrl + K) Modal */}
      <AnimatePresence>
        {showPalette && (
          <div
            onClick={() => setShowPalette(false)}
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: "rgba(9, 13, 22, 0.7)",
              backdropFilter: "blur(10px)",
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "center",
              zIndex: 1500,
              paddingTop: "15vh"
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-panel"
              style={{
                width: "600px",
                borderRadius: "12px",
                overflow: "hidden"
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "16px", borderBottom: "1px solid var(--border-subtle)" }}>
                <Command size={18} color="var(--accent)" />
                <input
                  type="text"
                  autoFocus
                  value={paletteQuery}
                  onChange={(e) => setPaletteQuery(e.target.value)}
                  placeholder="Type a URL path to inspect..."
                  style={{
                    flexGrow: 1,
                    background: "transparent",
                    border: "none",
                    color: "white",
                    fontSize: "14px",
                    outline: "none"
                  }}
                />
              </div>
              <div style={{ maxHeight: "250px", overflowY: "auto", padding: "8px" }}>
                {filteredPages.map(p => (
                  <div
                    key={p.id}
                    onClick={() => {
                      handleInspectPage(p.id);
                      setShowPalette(false);
                    }}
                    style={{
                      padding: "10px 14px",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontSize: "13px",
                      display: "flex",
                      justifyContent: "space-between"
                    }}
                  >
                    <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-primary)" }}>{p.url}</span>
                    <span style={{ color: p.score >= 80 ? "var(--score-excellent)" : "var(--score-poor)" }}>{p.score} pts</span>
                  </div>
                ))}
                {filteredPages.length === 0 && (
                  <div style={{ textAlign: "center", padding: "20px", color: "var(--text-muted)", fontSize: "13px" }}>
                    No matching pages discovered.
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Export modal */}
      <AnimatePresence>
        {showExportModal && (
          <ExportModal auditId={currentAuditId} onClose={() => setShowExportModal(false)} />
        )}
      </AnimatePresence>

      {/* Visual Regression slider modal */}
      <AnimatePresence>
        {showRegressionModal && comparisonResults && (
          <VisualRegression
            comparisonData={comparisonResults}
            auditAInfo={pastAudits.find(a => a.id === compareA)}
            auditBInfo={pastAudits.find(a => a.id === compareB)}
            onClose={() => setShowRegressionModal(false)}
          />
        )}
      </AnimatePresence>

    </div>
  );
}
