import React from "react";
import { Play, Pause, XCircle, CheckCircle, RefreshCw } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export function CrawlProgress({ progress, isConnected, onCancel }) {
  if (!progress) {
    return (
      <div className="glass-panel" style={{ padding: "24px", borderRadius: "12px", textAlign: "center" }}>
        <RefreshCw className="animate-spin" style={{ margin: "0 auto 12px", color: "var(--accent)" }} size={24} />
        <p style={{ color: "var(--text-secondary)", fontSize: "14px", margin: 0 }}>Connecting to audit progress stream...</p>
      </div>
    );
  }

  const { status, pages_crawled = 0, pages_total = 1, current_url = "", recent_pages = [] } = progress;
  
  // Calculate percentage
  const pct = Math.min(100, Math.round((pages_crawled / Math.max(1, pages_total)) * 100));

  return (
    <div className="glass-panel" style={{ padding: "24px", borderRadius: "12px", boxShadow: "var(--shadow-md)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "18px", fontWeight: "700", color: "var(--text-primary)" }}>
            Crawling Website
          </h3>
          <span style={{ fontSize: "12px", color: isConnected ? "var(--score-excellent)" : "var(--score-critical)" }}>
            {isConnected ? "● Live Stream Connected" : "○ Reconnecting..."}
          </span>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          {status === "RUNNING" && onCancel && (
            <button
              onClick={onCancel}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                border: "1px solid var(--score-critical)",
                background: "rgba(239, 68, 68, 0.1)",
                color: "var(--score-critical)",
                padding: "6px 12px",
                borderRadius: "6px",
                fontSize: "12px",
                fontWeight: "600",
                cursor: "pointer"
              }}
            >
              <XCircle size={14} /> Cancel
            </button>
          )}
        </div>
      </div>

      {/* Progress Bar Container */}
      <div style={{ background: "var(--border-subtle)", borderRadius: "var(--radius-full)", height: "12px", overflow: "hidden", marginBottom: "8px", position: "relative" }}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          style={{
            background: "linear-gradient(90deg, var(--accent) 0%, #60a5fa 100%)",
            height: "100%",
            borderRadius: "var(--radius-full)"
          }}
        />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", color: "var(--text-secondary)", marginBottom: "20px" }}>
        <span>{pages_crawled} / {pages_total} Pages Audited</span>
        <span style={{ fontWeight: "700", color: "var(--accent)" }}>{pct}% Complete</span>
      </div>

      {/* Current URL indicator */}
      {status === "RUNNING" && current_url && (
        <div style={{ padding: "12px", background: "var(--surface-secondary)", borderRadius: "8px", border: "1px solid var(--border-subtle)", marginBottom: "20px" }}>
          <span style={{ display: "block", fontSize: "11px", color: "var(--text-secondary)", textTransform: "uppercase", fontWeight: "600" }}>
            Currently Auditing
          </span>
          <p style={{ margin: "4px 0 0", fontSize: "13px", fontFamily: "var(--font-mono)", color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {current_url}
          </p>
        </div>
      )}

      {/* Recent URLs log */}
      {recent_pages.length > 0 && (
        <div>
          <h4 style={{ margin: "0 0 10px", fontSize: "13px", fontWeight: "700", textTransform: "uppercase", color: "var(--text-secondary)" }}>
            Recent Activity Log
          </h4>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <AnimatePresence initial={false}>
              {recent_pages.map((p, idx) => (
                <motion.div
                  key={p.url + idx}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "8px 12px",
                    background: "var(--surface-primary)",
                    borderRadius: "6px",
                    border: "1px solid var(--border-subtle)",
                    fontSize: "12px"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", overflow: "hidden", textOverflow: "ellipsis" }}>
                    <CheckCircle size={14} color="var(--score-excellent)" />
                    <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {new URL(p.url).pathname || "/"}
                    </span>
                    <span style={{ fontSize: "10px", color: "var(--text-muted)", background: "var(--surface-secondary)", padding: "2px 6px", borderRadius: "4px" }}>
                      {p.step_label}
                    </span>
                  </div>
                  <span
                    style={{
                      fontWeight: "700",
                      color:
                        p.score >= 80 ? "var(--score-excellent)" :
                        p.score >= 70 ? "var(--score-good)" :
                        p.score >= 50 ? "var(--score-moderate)" :
                        p.score >= 30 ? "var(--score-poor)" : "var(--score-critical)"
                    }}
                  >
                    {p.score} pts
                  </span>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}
    </div>
  );
}
