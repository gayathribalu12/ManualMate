import React, { useState, useRef } from "react";
import { ExternalLink, Copy, AlertCircle, Eye, EyeOff, CheckCircle, Monitor, Tablet, Smartphone, Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export function PageDetailPanel({ pageDetail }) {
  const [deviceMode, setDeviceMode] = useState("desktop"); // desktop | tablet | mobile
  const [showHotspots, setShowHotspots] = useState(true);
  const [zoomScale, setZoomScale] = useState(100); // 100 | 150 | 200
  const [sortBy, setSortBy] = useState("severity");
  const [copiedId, setCopiedId] = useState(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [imgDims, setImgDims] = useState({ w: 1280, h: 800 });
  const [activeTab, setActiveTab] = useState("issues"); // issues | dom | css_diff
  
  const imgRef = useRef(null);

  if (!pageDetail) {
    return (
      <div className="glass-panel" style={{ padding: "40px 24px", borderRadius: "12px", textAlign: "center", height: "100%", display: "flex", flexDirection: "column", justifyContext: "center" }}>
        <p style={{ color: "var(--text-secondary)", margin: 0, fontSize: "15px" }}>
          Select a page in the site graph or stepper timeline to view detailed viewports audits, visual diffs, and developer overrides.
        </p>
      </div>
    );
  }

  const {
    url,
    score,
    score_desktop = 100,
    score_tablet = 100,
    score_mobile = 100,
    screenshot_desktop,
    screenshot_tablet,
    screenshot_mobile,
    issues = [],
    fixes = []
  } = pageDetail;

  const activeScreenshot = deviceMode === "desktop" ? screenshot_desktop 
    : deviceMode === "tablet" ? screenshot_tablet 
    : screenshot_mobile;

  const activeScore = deviceMode === "desktop" ? score_desktop 
    : deviceMode === "tablet" ? score_tablet 
    : score_mobile;

  // Filter issues based on active device
  const deviceIssues = issues.filter(i => i.device_type === deviceMode);

  const handleImageLoad = (e) => {
    // Set actual baseline coordinates based on device viewport size
    setImgDims({
      w: deviceMode === "desktop" ? 1280 : deviceMode === "tablet" ? 768 : 375,
      h: deviceMode === "desktop" ? 800 : deviceMode === "tablet" ? 1024 : 667
    });
  };

  const getScoreColor = (s) => {
    if (s >= 80) return "var(--score-excellent)";
    if (s >= 70) return "var(--score-good)";
    if (s >= 50) return "var(--score-moderate)";
    if (s >= 30) return "var(--score-poor)";
    return "var(--score-critical)";
  };

  const copyToClipboard = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const sortedIssues = [...deviceIssues].sort((a, b) => {
    if (sortBy === "severity") {
      const priority = { Critical: 3, Major: 2, Minor: 1 };
      return (priority[b.severity] || 0) - (priority[a.severity] || 0);
    }
    return a.category.localeCompare(b.category);
  });

  return (
    <div className="glass-panel" style={{ padding: "24px", borderRadius: "12px", height: "100%", display: "flex", flexDirection: "column", gap: "20px", maxHeight: "85vh", overflowY: "auto" }}>
      
      {/* 1. Header with URL & Device selection */}
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              fontSize: "15px",
              fontWeight: "700",
              color: "var(--accent)",
              textDecoration: "none",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              wordBreak: "break-all",
              paddingRight: "12px"
            }}
          >
            {new URL(url).pathname || "/"} <ExternalLink size={14} />
          </a>
          
          <div style={{ display: "flex", alignItems: "center", gap: "8px", background: "var(--surface-primary)", padding: "4px", borderRadius: "8px" }}>
            <button
              onClick={() => setDeviceMode("desktop")}
              style={{
                background: deviceMode === "desktop" ? "var(--accent)" : "transparent",
                border: "none",
                borderRadius: "6px",
                color: "white",
                padding: "6px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "4px"
              }}
              title={`Desktop: ${score_desktop}/100`}
            >
              <Monitor size={14} />
              <span style={{ fontSize: "10px", fontWeight: "700" }}>{score_desktop}</span>
            </button>
            <button
              onClick={() => setDeviceMode("tablet")}
              style={{
                background: deviceMode === "tablet" ? "var(--accent)" : "transparent",
                border: "none",
                borderRadius: "6px",
                color: "white",
                padding: "6px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "4px"
              }}
              title={`Tablet: ${score_tablet}/100`}
            >
              <Tablet size={14} />
              <span style={{ fontSize: "10px", fontWeight: "700" }}>{score_tablet}</span>
            </button>
            <button
              onClick={() => setDeviceMode("mobile")}
              style={{
                background: deviceMode === "mobile" ? "var(--accent)" : "transparent",
                border: "none",
                borderRadius: "6px",
                color: "white",
                padding: "6px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "4px"
              }}
              title={`Mobile: ${score_mobile}/100`}
            >
              <Smartphone size={14} />
              <span style={{ fontSize: "10px", fontWeight: "700" }}>{score_mobile}</span>
            </button>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "12px", color: "var(--text-secondary)" }}>
          <span>{deviceIssues.length} Viewport Issues Found</span>
          <span style={{ color: getScoreColor(activeScore), fontWeight: "700" }}>
            Avg Score: {activeScore}/100
          </span>
        </div>
      </div>

      {/* 2. Visual Regression Heatmap Screenshot with Zoom controls */}
      {activeScreenshot && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <button
                onClick={() => setZoomScale(z => Math.max(100, z - 50))}
                style={{ background: "transparent", border: "none", color: "var(--text-secondary)", cursor: "pointer" }}
                disabled={zoomScale === 100}
              >
                <ZoomOut size={14} />
              </button>
              <span style={{ fontSize: "11px", fontWeight: "700", color: "var(--text-secondary)" }}>{zoomScale}%</span>
              <button
                onClick={() => setZoomScale(z => Math.min(200, z + 50))}
                style={{ background: "transparent", border: "none", color: "var(--text-secondary)", cursor: "pointer" }}
                disabled={zoomScale === 200}
              >
                <ZoomIn size={14} />
              </button>
            </div>
            
            <button
              onClick={() => setShowHotspots(!showHotspots)}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-secondary)",
                fontSize: "11px",
                display: "flex",
                alignItems: "center",
                gap: "4px",
                cursor: "pointer"
              }}
            >
              {showHotspots ? (
                <>
                  <EyeOff size={13} /> Hide Heatmap
                </>
              ) : (
                <>
                  <Eye size={13} /> Show Heatmap
                </>
              )}
            </button>
          </div>

          <div
            style={{
              position: "relative",
              border: "1px solid var(--border-subtle)",
              borderRadius: "8px",
              overflow: "auto",
              maxHeight: "300px",
              background: "var(--surface-secondary)"
            }}
          >
            <div style={{ width: `${zoomScale}%`, position: "relative" }}>
              <img
                ref={imgRef}
                src={`http://localhost:8000${activeScreenshot}`}
                alt="Viewport screenshot"
                onLoad={handleImageLoad}
                style={{ width: "100%", height: "auto", display: "block" }}
              />
              
              {/* Heatmap Pulsing Rings */}
              {showHotspots && deviceIssues.map((issue) => {
                if (!issue.rect) return null;
                const { x, y, w, h } = issue.rect;
                
                const pctLeft = (x / imgDims.w) * 100;
                const pctTop = (y / imgDims.h) * 100;
                const pctWidth = (w / imgDims.w) * 100;
                const pctHeight = (h / imgDims.h) * 100;

                const color = issue.severity === "Critical" ? "var(--score-critical)" :
                              issue.severity === "Major" ? "var(--score-poor)" : "var(--score-moderate)";

                return (
                  <div
                    key={issue.id}
                    title={`${issue.severity} priority #${issue.priority_rank}: ${issue.explanation}`}
                    style={{
                      position: "absolute",
                      left: `${pctLeft}%`,
                      top: `${pctTop}%`,
                      width: `${pctWidth}%`,
                      height: `${pctHeight}%`,
                      border: `2px solid ${color}`,
                      background: "rgba(239, 68, 68, 0.05)",
                      boxShadow: `0 0 10px ${color}`,
                      pointerEvents: "none"
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tabs Switcher for Code Inspector / CSS Diff */}
      <div style={{ display: "flex", borderBottom: "1px solid var(--border-subtle)", gap: "12px", paddingBottom: "4px" }}>
        <button
          onClick={() => setActiveTab("issues")}
          style={{
            background: "transparent",
            border: "none",
            color: activeTab === "issues" ? "var(--accent)" : "var(--text-secondary)",
            fontSize: "12px",
            fontWeight: "700",
            cursor: "pointer",
            borderBottom: activeTab === "issues" ? "2px solid var(--accent)" : "none",
            paddingBottom: "4px"
          }}
        >
          Issues List
        </button>
        <button
          onClick={() => setActiveTab("css_diff")}
          style={{
            background: "transparent",
            border: "none",
            color: activeTab === "css_diff" ? "var(--accent)" : "var(--text-secondary)",
            fontSize: "12px",
            fontWeight: "700",
            cursor: "pointer",
            borderBottom: activeTab === "css_diff" ? "2px solid var(--accent)" : "none",
            paddingBottom: "4px"
          }}
        >
          CSS Diff Patch
        </button>
      </div>

      {/* Tab Contents */}
      <div style={{ flexGrow: 1, display: "flex", flexDirection: "column" }}>
        {activeTab === "issues" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {sortedIssues.map((issue) => (
              <div
                key={issue.id}
                style={{
                  padding: "16px",
                  background: "var(--surface-primary)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "8px",
                  position: "relative"
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                    <span
                      style={{
                        fontSize: "9px",
                        fontWeight: "800",
                        padding: "2px 6px",
                        borderRadius: "4px",
                        background: issue.severity === "Critical" ? "rgba(239,68,68,0.15)" : "rgba(249,115,22,0.15)",
                        color: issue.severity === "Critical" ? "var(--score-critical)" : "var(--score-poor)"
                      }}
                    >
                      {issue.severity}
                    </span>
                    <span style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: "600" }}>
                      {issue.category}
                    </span>
                  </div>
                  <span style={{ fontSize: "11px", fontWeight: "700", color: "var(--accent)" }}>
                    Priority: #{issue.priority_rank}
                  </span>
                </div>
                <p style={{ margin: "0 0 10px 0", fontSize: "12px", lineHeight: "1.4" }}>{issue.explanation}</p>
                
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", color: "var(--text-muted)", borderTop: "1px solid var(--border-subtle)", paddingTop: "8px" }}>
                  <span>Business Impact: <strong>{issue.business_impact_score}/100</strong></span>
                  <span>Est Fix Time: <strong>{issue.dev_effort_minutes} min</strong></span>
                  <span>Confidence: <strong>{(issue.confidence_score * 100).toFixed(0)}%</strong></span>
                </div>
              </div>
            ))}
            
            {deviceIssues.length === 0 && (
              <div style={{ textAlign: "center", color: "var(--score-excellent)", fontSize: "13px", padding: "20px" }}>
                No accessibility or target issues found in this viewport!
              </div>
            )}
          </div>
        )}

        {activeTab === "css_diff" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            {fixes.map((f) => (
              <div key={f.id} style={{ background: "var(--surface-primary)", border: "1px solid var(--border-subtle)", borderRadius: "8px", overflow: "hidden" }}>
                <div style={{ padding: "8px 12px", borderBottom: "1px solid var(--border-subtle)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "11px", fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                    Selector: {f.element_selector}
                  </span>
                  <button
                    onClick={() => copyToClipboard(`${f.element_selector} {\n    ${f.css_property}: ${f.new_value};\n}`, f.id)}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: copiedId === f.id ? "var(--score-excellent)" : "var(--accent)",
                      fontSize: "11px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "4px"
                    }}
                  >
                    <Copy size={11} /> {copiedId === f.id ? "Copied" : "Copy CSS"}
                  </button>
                </div>
                
                <div style={{ display: "flex", flexDirection: "column", fontSize: "11px", fontFamily: "var(--font-mono)", padding: "12px" }}>
                  <div style={{ color: "var(--score-critical)", textDecoration: "line-through", marginBottom: "4px" }}>
                    - {f.css_property}: {f.old_value || "unset"};
                  </div>
                  <div style={{ color: "var(--score-excellent)" }}>
                    + {f.css_property}: {f.new_value};
                  </div>
                </div>
              </div>
            ))}
            
            {fixes.length === 0 && (
              <div style={{ textAlign: "center", color: "var(--text-secondary)", fontSize: "12px", padding: "20px" }}>
                No CSS overrides generated for this page view.
              </div>
            )}
          </div>
        )}
      </div>

    </div>
  );
}
