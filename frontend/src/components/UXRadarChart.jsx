import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";

export function UXRadarChart({ scores = {} }) {
  // Default fallback values
  const data = [
    { label: "Accessibility", value: scores.accessibility || 85 },
    { label: "Navigation", value: scores.navigation || 78 },
    { label: "Readability", value: scores.readability || 90 },
    { label: "Consistency", value: scores.consistency || 80 },
    { label: "Hierarchy", value: scores.hierarchy || 75 },
    { label: "Forms", value: scores.forms || 70 },
    { label: "Performance", value: scores.performance || 88 },
    { label: "Mobile Exp", value: scores.mobile || 82 }
  ];

  const totalAxes = data.length;
  const radius = 100;
  const cx = 140;
  const cy = 140;
  const [animatedProgress, setAnimatedProgress] = useState(0);

  useEffect(() => {
    // Animate radar values expanding from center
    const timer = setTimeout(() => setAnimatedProgress(1), 100);
    return () => clearTimeout(timer);
  }, []);

  const getCoordinates = (index, value) => {
    const angle = (Math.PI * 2 / totalAxes) * index - Math.PI / 2;
    const distance = (value / 100) * radius * animatedProgress;
    return {
      x: cx + distance * Math.cos(angle),
      y: cy + distance * Math.sin(angle)
    };
  };

  // Build grid lines
  const levels = [0.25, 0.5, 0.75, 1.0];
  const gridPolygons = levels.map((level, lIdx) => {
    const points = Array.from({ length: totalAxes }).map((_, idx) => {
      const angle = (Math.PI * 2 / totalAxes) * idx - Math.PI / 2;
      const d = level * radius;
      return `${cx + d * Math.cos(angle)},${cy + d * Math.sin(angle)}`;
    });
    return points.join(" ");
  });

  // Calculate user data path coordinates
  const dataPoints = data.map((d, idx) => getCoordinates(idx, d.value));
  const dataPathString = dataPoints.map(p => `${p.x},${p.y}`).join(" ");

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%" }}>
      <svg width="280" height="280" style={{ display: "block", overflow: "visible" }}>
        
        {/* Concentric grid rings */}
        {gridPolygons.map((points, idx) => (
          <polygon
            key={idx}
            points={points}
            fill="none"
            stroke="rgba(255, 255, 255, 0.08)"
            strokeWidth="1"
          />
        ))}

        {/* Axis lines and labels */}
        {Array.from({ length: totalAxes }).map((_, idx) => {
          const outerPt = getCoordinates(idx, 100);
          const textPt = getCoordinates(idx, 120);
          
          return (
            <g key={idx}>
              <line
                x1={cx}
                y1={cy}
                x2={outerPt.x}
                y2={outerPt.y}
                stroke="rgba(255, 255, 255, 0.08)"
                strokeWidth="1"
              />
              <text
                x={textPt.x}
                y={textPt.y}
                textAnchor="middle"
                dominantBaseline="middle"
                style={{
                  fontSize: "10px",
                  fontWeight: "600",
                  fill: "var(--text-secondary)",
                  fontFamily: "var(--font-display)"
                }}
              >
                {data[idx].label}
              </text>
            </g>
          );
        })}

        {/* Data Polygon */}
        {dataPathString && (
          <motion.polygon
            points={dataPathString}
            fill="rgba(139, 92, 246, 0.25)"
            stroke="var(--accent)"
            strokeWidth="2.5"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5 }}
          />
        )}

        {/* Highlight node dots */}
        {dataPoints.map((p, idx) => (
          <circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r="4"
            fill="var(--text-primary)"
            stroke="var(--accent)"
            strokeWidth="1.5"
            style={{ transition: "all 0.5s ease-out" }}
          />
        ))}
      </svg>
    </div>
  );
}
