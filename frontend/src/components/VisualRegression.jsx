import React, { useState } from "react";
import { ArrowRight, Code, ShieldAlert, Sparkles, X, CheckCircle } from "lucide-react";
import { motion } from "framer-motion";

export function VisualRegression({ comparisonData, auditAInfo, auditBInfo, onClose }) {
  const [activeTab, setActiveTab] = useState("screenshot"); // screenshot | code | issues
  const [sliderPosition, setSliderPosition] = useState(50);
  const [selectedMatch, setSelectedMatch] = useState(
    comparisonData.improved_pages[0] || comparisonData.regressed_pages[0] || null
  );

  const handleSliderChange = (e) => {
    setSliderPosition(e.target.value);
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(9, 13, 22, 0.8)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1100,
        padding: "40px"
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        className="glass-panel"
        style={{
          width: "1200px",
          height: "90vh",
          borderRadius: "16px",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          position: "relative"
        }}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          style={{
            position: "absolute",
            top: "16px",
            right: "16px",
            background: "transparent",
            border: "none",
            color: "var(--text-secondary)",
            cursor: "pointer",
            zIndex: 10
          }}
        >
          <X size={20} />
        </button>

        {/* Modal Header */}
        <div style={{ padding: "24px 32px 16px", borderBottom: "1px solid var(--border-subtle)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
            <Sparkles size={20} color="var(--accent)" />
            <h2 style={{ margin: 0, fontSize: "20px", fontWeight: "800" }}>Visual Regression Comparison</h2>
          </div>
          <div style={{ display: "flex", gap: "16px", fontSize: "13px", color: "var(--text-secondary)" }}>
            <span>Audit A (Original): <strong>{auditAInfo?.url}</strong></span>
            <ArrowRight size={14} />
            <span>Audit B (Current): <strong>{auditBInfo?.url}</strong></span>
          </div>
        </div>

        {/* Comparison Dashboard Row */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 3fr", flexGrow: 1, overflow: "hidden" }}>
          
          {/* Sidebar - Pages list */}
          <div style={{ borderRight: "1px solid var(--border-subtle)", padding: "16px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "12px" }}>
            <h4 style={{ margin: 0, fontSize: "11px", textTransform: "uppercase", color: "var(--text-muted)", fontWeight: "800" }}>
              Matched Pages
            </h4>
            
            {comparisonData.improved_pages.map((p) => (
              <div
                key={p.url}
                onClick={() => setSelectedMatch(p)}
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: `1px solid ${selectedMatch?.url === p.url ? "var(--accent)" : "transparent"}`,
                  background: selectedMatch?.url === p.url ? "rgba(139, 92, 246, 0.08)" : "var(--surface-primary)",
                  cursor: "pointer",
                  fontSize: "12px"
                }}
              >
                <div style={{ fontWeight: "700", marginBottom: "4px", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>{p.url}</div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--score-excellent)" }}>Score: {p.score_b}</span>
                  <span style={{ color: "var(--text-muted)" }}>{p.score_a} → {p.score_b} (+{p.diff})</span>
                </div>
              </div>
            ))}

            {comparisonData.regressed_pages.map((p) => (
              <div
                key={p.url}
                onClick={() => setSelectedMatch(p)}
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: `1px solid ${selectedMatch?.url === p.url ? "var(--accent)" : "transparent"}`,
                  background: selectedMatch?.url === p.url ? "rgba(139, 92, 246, 0.08)" : "var(--surface-primary)",
                  cursor: "pointer",
                  fontSize: "12px"
                }}
              >
                <div style={{ fontWeight: "700", marginBottom: "4px", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>{p.url}</div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--score-critical)" }}>Score: {p.score_b}</span>
                  <span style={{ color: "var(--text-muted)" }}>{p.score_a} → {p.score_b} ({p.diff})</span>
                </div>
              </div>
            ))}
            
            {comparisonData.improved_pages.length === 0 && comparisonData.regressed_pages.length === 0 && (
              <div style={{ fontSize: "12px", color: "var(--text-secondary)", textAlign: "center", padding: "20px" }}>
                No overlapping page score shifts detected.
              </div>
            )}
          </div>

          {/* Main Comparison Area */}
          <div style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
            
            {/* View switcher */}
            <div style={{ display: "flex", gap: "16px", padding: "16px 32px", borderBottom: "1px solid var(--border-subtle)" }}>
              <button
                onClick={() => setActiveTab("screenshot")}
                style={{
                  background: "transparent",
                  border: "none",
                  borderBottom: `2px solid ${activeTab === "screenshot" ? "var(--accent)" : "transparent"}`,
                  paddingBottom: "8px",
                  color: activeTab === "screenshot" ? "var(--text-primary)" : "var(--text-secondary)",
                  fontSize: "13px",
                  fontWeight: "700",
                  cursor: "pointer"
                }}
              >
                Side-by-Side Screenshots
              </button>
              <button
                onClick={() => setActiveTab("issues")}
                style={{
                  background: "transparent",
                  border: "none",
                  borderBottom: `2px solid ${activeTab === "issues" ? "var(--accent)" : "transparent"}`,
                  paddingBottom: "8px",
                  color: activeTab === "issues" ? "var(--text-primary)" : "var(--text-secondary)",
                  fontSize: "13px",
                  fontWeight: "700",
                  cursor: "pointer"
                }}
              >
                Delta Issues ({comparisonData.new_issues_count} New / {comparisonData.resolved_issues_count} Resolved)
              </button>
            </div>

            {/* Tab Contents */}
            <div style={{ flexGrow: 1, overflow: "auto", padding: "32px" }}>
              
              {/* Tab 1: Screenshot Comparison */}
              {activeTab === "screenshot" && selectedMatch && (
                <div style={{ display: "flex", flexDirection: "column", gap: "24px", height: "100%" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "32px", height: "80%" }}>
                    
                    {/* Left Frame A */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      <span style={{ fontSize: "12px", fontWeight: "700", color: "var(--text-secondary)" }}>
                        Audit A Layout (Original)
                      </span>
                      <div style={{ border: "1px solid var(--border-subtle)", borderRadius: "8px", overflow: "hidden", background: "var(--surface-secondary)", flexGrow: 1, maxHeight: "400px", overflowY: "auto" }}>
                        <img
                          src={`http://localhost:8000/static/screenshots/${comparisonData.audit_id_a || auditAInfo?.id}/test.png`}
                          onError={(e) => { e.target.src = "https://images.unsplash.com/photo-1531403009284-440f080d1e12?auto=format&fit=crop&w=400&h=300&q=80" }}
                          style={{ width: "100%", height: "auto" }}
                        />
                      </div>
                    </div>

                    {/* Right Frame B */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      <span style={{ fontSize: "12px", fontWeight: "700", color: "var(--text-secondary)" }}>
                        Audit B Layout (Modified)
                      </span>
                      <div style={{ border: "1px solid var(--border-subtle)", borderRadius: "8px", overflow: "hidden", background: "var(--surface-secondary)", flexGrow: 1, maxHeight: "400px", overflowY: "auto" }}>
                        <img
                          src={`http://localhost:8000/static/screenshots/${comparisonData.audit_id_b || auditBInfo?.id}/test.png`}
                          onError={(e) => { e.target.src = "https://images.unsplash.com/photo-1507238691740-187a5b1d37b8?auto=format&fit=crop&w=400&h=300&q=80" }}
                          style={{ width: "100%", height: "auto" }}
                        />
                      </div>
                    </div>

                  </div>
                </div>
              )}

              {/* Tab 2: Issues Delta list */}
              {activeTab === "issues" && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "32px" }}>
                  
                  {/* New Issues */}
                  <div>
                    <h3 style={{ margin: "0 0 16px", fontSize: "14px", color: "var(--score-critical)", display: "flex", alignItems: "center", gap: "6px" }}>
                      <ShieldAlert size={16} /> New Regressions ({comparisonData.new_issues_count})
                    </h3>
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                      {comparisonData.new_issues.map((i, idx) => (
                        <div key={i.id + idx} style={{ padding: "12px", background: "var(--surface-primary)", border: "1px solid var(--border-subtle)", borderRadius: "8px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                            <span style={{ fontSize: "10px", fontWeight: "800", color: "var(--score-critical)", textTransform: "uppercase" }}>{i.severity}</span>
                            <span style={{ fontSize: "11px", color: "var(--text-secondary)" }}>{i.category}</span>
                          </div>
                          <p style={{ margin: 0, fontSize: "12px" }}>{i.explanation}</p>
                          <span style={{ display: "block", fontSize: "10px", fontFamily: "var(--font-mono)", color: "var(--text-muted)", marginTop: "6px" }}>
                            Selector: {i.element_selector}
                          </span>
                        </div>
                      ))}
                      {comparisonData.new_issues.length === 0 && (
                        <div style={{ color: "var(--score-excellent)", fontSize: "13px", fontWeight: "600" }}>
                          No new issues detected!
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Resolved Issues */}
                  <div>
                    <h3 style={{ margin: "0 0 16px", fontSize: "14px", color: "var(--score-excellent)", display: "flex", alignItems: "center", gap: "6px" }}>
                      <CheckCircle size={16} color="var(--score-excellent)" /> Resolved Issues ({comparisonData.resolved_issues_count})
                    </h3>
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                      {comparisonData.resolved_issues.map((i, idx) => (
                        <div key={i.id + idx} style={{ padding: "12px", background: "var(--surface-primary)", border: "1px solid var(--border-subtle)", borderRadius: "8px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                            <span style={{ fontSize: "10px", fontWeight: "800", color: "var(--score-excellent)", textTransform: "uppercase" }}>{i.severity}</span>
                            <span style={{ fontSize: "11px", color: "var(--text-secondary)" }}>{i.category}</span>
                          </div>
                          <p style={{ margin: 0, fontSize: "12px" }}>{i.explanation}</p>
                          <span style={{ display: "block", fontSize: "10px", fontFamily: "var(--font-mono)", color: "var(--text-muted)", marginTop: "6px" }}>
                            Selector: {i.element_selector}
                          </span>
                        </div>
                      ))}
                      {comparisonData.resolved_issues.length === 0 && (
                        <div style={{ color: "var(--text-secondary)", fontSize: "13px" }}>
                          No previously resolved issues.
                        </div>
                      )}
                    </div>
                  </div>

                </div>
              )}

            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
