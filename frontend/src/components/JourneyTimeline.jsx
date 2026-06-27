import React from "react";
import { motion } from "framer-motion";
import { HelpCircle, Check, AlertTriangle, XOctagon } from "lucide-react";

export function JourneyTimeline({ steps, activeStep, onStepClick }) {
  if (!steps || steps.length === 0) {
    return null;
  }

  const getScoreColor = (score) => {
    if (score >= 80) return "var(--score-excellent)";
    if (score >= 70) return "var(--score-good)";
    if (score >= 50) return "var(--score-moderate)";
    if (score >= 30) return "var(--score-poor)";
    return "var(--score-critical)";
  };

  const getStepIcon = (score) => {
    if (score >= 80) return <Check size={14} color="#fff" />;
    if (score >= 50) return <AlertTriangle size={14} color="#fff" />;
    return <XOctagon size={14} color="#fff" />;
  };

  // Stepper container animation
  const containerVariants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: 0.1
      }
    }
  };

  const stepVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 100 } }
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      style={{
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "16px",
        overflowX: "auto",
        padding: "16px 8px 24px",
        margin: "0 0 24px 0",
        width: "100%",
        scrollbarWidth: "none", // Hide standard scrollbar
        msOverflowStyle: "none"
      }}
      className="timeline-scroll-container"
    >
      {steps.map((step, idx) => {
        const isActive = activeStep === step.step_number;
        const color = getScoreColor(step.avg_score);
        
        return (
          <React.Fragment key={step.step_number}>
            {/* Step Node */}
            <motion.div
              variants={stepVariants}
              whileHover={{ scale: 1.05 }}
              onClick={() => onStepClick(step.step_number)}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                cursor: "pointer",
                position: "relative",
                minWidth: "120px",
                flex: "1 0 auto",
                padding: "12px",
                borderRadius: "12px",
                background: isActive ? "var(--surface-primary)" : "transparent",
                border: isActive ? `2px solid var(--accent)` : "2px solid transparent",
                boxShadow: isActive ? "var(--shadow-md)" : "none",
                transition: "border-color 0.2s, background-color 0.2s"
              }}
            >
              {/* Score Badge Dot */}
              <div
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "50%",
                  backgroundColor: color,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: `0 0 10px ${color}80`,
                  marginBottom: "8px",
                  position: "relative"
                }}
              >
                {getStepIcon(step.avg_score)}
                
                {/* Active Indicator Glow Ring */}
                {isActive && (
                  <motion.div
                    layoutId="pulse-glow"
                    transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
                    animate={{ scale: [1, 1.3, 1], opacity: [0.6, 0, 0.6] }}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "36px",
                      height: "36px",
                      borderRadius: "50%",
                      border: `2px solid ${color}`,
                      pointerEvents: "none"
                    }}
                  />
                )}
              </div>

              {/* Label */}
              <span
                style={{
                  fontSize: "13px",
                  fontWeight: isActive ? "700" : "600",
                  color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
                  textAlign: "center",
                  marginBottom: "4px"
                }}
              >
                {step.label}
              </span>

              {/* Stats pills */}
              <div style={{ display: "flex", gap: "4px", marginTop: "2px" }}>
                <span
                  style={{
                    fontSize: "10px",
                    fontWeight: "700",
                    background: "var(--border-subtle)",
                    color: "var(--text-primary)",
                    padding: "1px 6px",
                    borderRadius: "4px"
                  }}
                >
                  Score: {step.avg_score}
                </span>
                {step.issue_count > 0 && (
                  <span
                    style={{
                      fontSize: "10px",
                      fontWeight: "700",
                      background: "rgba(239, 68, 68, 0.1)",
                      color: "var(--score-critical)",
                      padding: "1px 6px",
                      borderRadius: "4px"
                    }}
                  >
                    {step.issue_count} {step.issue_count === 1 ? "Fix" : "Fixes"}
                  </span>
                )}
              </div>
            </motion.div>

            {/* Visual connector line between steps */}
            {idx < steps.length - 1 && (
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ delay: 0.2 }}
                style={{
                  height: "2px",
                  background: "var(--border-subtle)",
                  flexGrow: 1,
                  minWidth: "30px",
                  transformOrigin: "left"
                }}
              />
            )}
          </React.Fragment>
        );
      })}
    </motion.div>
  );
}
