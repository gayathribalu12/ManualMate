import React, { useState } from "react";
import { Download, FileText, Code, CheckCircle, HelpCircle, X } from "lucide-react";
import { motion } from "framer-motion";

export function ExportModal({ auditId, onClose }) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(null);

  const handleDownload = async () => {
    setDownloading(true);
    setError(null);
    try {
      // Trigger browser file download direct from endpoint
      window.location.href = `http://localhost:8000/api/audits/${auditId}/export`;
      // Close modal shortly after triggering
      setTimeout(() => {
        setDownloading(false);
        onClose();
      }, 1000);
    } catch (err) {
      setError("Failed to download export bundle.");
      setDownloading(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(15, 23, 42, 0.6)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        style={{
          background: "var(--surface-primary)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "16px",
          width: "480px",
          maxWidth: "90%",
          padding: "24px",
          boxShadow: "var(--shadow-lg)",
          position: "relative"
        }}
      >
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
            padding: "4px"
          }}
        >
          <X size={18} />
        </button>

        <h3 style={{ margin: "0 0 8px", fontSize: "20px", fontWeight: "800", color: "var(--text-primary)" }}>
          Export Developer Bundle
        </h3>
        <p style={{ margin: "0 0 20px", fontSize: "13px", color: "var(--text-secondary)", lineHeight: "1.4" }}>
          Generate a production-ready package containing stylesheet patches, audit logs, and cropping previews.
        </p>

        {/* What's inside section */}
        <div style={{ background: "var(--surface-secondary)", border: "1px solid var(--border-subtle)", borderRadius: "8px", padding: "16px", marginBottom: "20px" }}>
          <h4 style={{ margin: "0 0 12px", fontSize: "12px", fontWeight: "700", textTransform: "uppercase", color: "var(--text-secondary)", letterSpacing: "0.5px" }}>
            Included in audit_export.zip:
          </h4>
          <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "13px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Code size={16} color="var(--accent)" />
              <div>
                <strong style={{ color: "var(--text-primary)" }}>fixes.css</strong>
                <span style={{ display: "block", fontSize: "11px", color: "var(--text-secondary)" }}>Syntactically validated stylesheet patches for immediate override.</span>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <FileText size={16} color="var(--score-excellent)" />
              <div>
                <strong style={{ color: "var(--text-primary)" }}>fixes-report.md</strong>
                <span style={{ display: "block", fontSize: "11px", color: "var(--text-secondary)" }}>Executive summary markdown with tabular breakdown of scores.</span>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <CheckCircle size={16} color="var(--score-moderate)" />
              <div>
                <strong style={{ color: "var(--text-primary)" }}>patch-instructions.html</strong>
                <span style={{ display: "block", fontSize: "11px", color: "var(--text-secondary)" }}>Interactive offline HTML showing Pillow crops and Copy buttons.</span>
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div style={{ color: "var(--score-critical)", fontSize: "12px", marginBottom: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
            <AlertCircle size={14} /> {error}
          </div>
        )}

        {/* Buttons */}
        <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end" }}>
          <button
            onClick={onClose}
            style={{
              padding: "10px 16px",
              borderRadius: "8px",
              border: "1px solid var(--border-subtle)",
              background: "var(--surface-primary)",
              color: "var(--text-primary)",
              fontSize: "13px",
              fontWeight: "600",
              cursor: "pointer"
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleDownload}
            disabled={downloading}
            style={{
              padding: "10px 20px",
              borderRadius: "8px",
              border: "none",
              background: "var(--accent)",
              color: "white",
              fontSize: "13px",
              fontWeight: "600",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              cursor: "pointer",
              opacity: downloading ? 0.7 : 1
            }}
          >
            <Download size={16} /> {downloading ? "Preparing ZIP..." : "Download ZIP"}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
