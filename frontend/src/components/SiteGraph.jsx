import React, { useRef, useEffect, useState } from "react";
import { ZoomIn, ZoomOut, Maximize2, Search } from "lucide-react";

export function SiteGraph({ graphData, activePageId, onPageSelect }) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  
  // Transform settings (Pan & Zoom)
  const [transform, setTransform] = useState({ x: 0, y: 0, k: 1.0 });
  const [hoveredNode, setHoveredNode] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");

  const transformRef = useRef(transform);
  transformRef.current = transform;

  const simulationRef = useRef({
    nodes: [],
    edges: [],
    draggedNode: null,
    isPanning: false,
    panStart: { x: 0, y: 0 }
  });

  const getScoreColor = (score) => {
    if (score >= 80) return "#22c55e"; // Excellent
    if (score >= 70) return "#84cc16"; // Good
    if (score >= 50) return "#eab308"; // Moderate
    if (score >= 30) return "#f97316"; // Poor
    return "#ef4444"; // Critical
  };

  // Sync props data with simulation internal state
  useEffect(() => {
    if (!graphData || !graphData.nodes) return;

    const sim = simulationRef.current;
    
    // Maintain existing node positions if they already exist
    const nodeMap = new Map(sim.nodes.map(n => [n.id, n]));
    
    const newNodes = graphData.nodes.map(n => {
      const existing = nodeMap.get(n.id);
      
      // Calculate radius based on issues count
      const radius = Math.max(10, Math.min(30, 8 + n.issues_count * 1.5));
      
      return {
        id: n.id,
        url: n.url,
        step_label: n.step_label,
        step_number: n.step_number,
        score: n.score,
        issues_count: n.issues_count,
        critical_count: n.critical_count,
        radius: radius,
        x: existing ? existing.x : Math.random() * 400 + 100,
        y: existing ? existing.y : Math.random() * 400 + 100,
        vx: existing ? existing.vx : 0,
        vy: existing ? existing.vy : 0
      };
    });

    const newEdges = graphData.edges.map(e => ({
      source: e.source,
      target: e.target
    })).filter(e => {
      const hasSource = newNodes.some(n => n.id === e.source);
      const hasTarget = newNodes.some(n => n.id === e.target);
      return hasSource && hasTarget;
    });

    sim.nodes = newNodes;
    sim.edges = newEdges;

    // Reset view to center nodes
    if (newNodes.length > 0 && canvasRef.current) {
      const canvas = canvasRef.current;
      const midX = canvas.width / 2;
      const midY = canvas.height / 2;
      
      let sumX = 0, sumY = 0;
      newNodes.forEach(n => {
        sumX += n.x;
        sumY += n.y;
      });
      const avgX = sumX / newNodes.length;
      const avgY = sumY / newNodes.length;
      
      setTransform({
        x: midX - avgX,
        y: midY - avgY,
        k: 1.0
      });
    }

  }, [graphData]);

  // Main Simulation & Rendering Loop
  useEffect(() => {
    let animId;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    const runSimulationStep = () => {
      const sim = simulationRef.current;
      const nodes = sim.nodes;
      const edges = sim.edges;
      
      if (nodes.length === 0) return;

      const width = canvas.width;
      const height = canvas.height;
      const center = { x: width / 2, y: height / 2 };

      // Physics Constants
      const kRepulsion = 400;
      const kGravity = 0.03;
      const kLink = 0.05;
      const restLength = 120;
      const friction = 0.85;

      // 1. Gravity / Center pull force
      nodes.forEach(n => {
        n.vx += (center.x - n.x) * kGravity;
        n.vy += (center.y - n.y) * kGravity;
      });

      // 2. Node Repulsion (Coulomb's Law)
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const n1 = nodes[i];
          const n2 = nodes[j];
          const dx = n2.x - n1.x;
          const dy = n2.y - n1.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          
          // Repulsion force
          const f = (kRepulsion * (n1.radius + n2.radius)) / (dist * dist);
          const fx = (dx / dist) * f;
          const fy = (dy / dist) * f;
          
          n1.vx -= fx;
          n1.vy -= fy;
          n2.vx += fx;
          n2.vy += fy;
        }
      }

      // 3. Link Attraction (Hooke's Law)
      const nodeMap = new Map(nodes.map(n => [n.id, n]));
      edges.forEach(e => {
        const sourceNode = nodeMap.get(e.source);
        const targetNode = nodeMap.get(e.target);
        if (!sourceNode || !targetNode) return;

        const dx = targetNode.x - sourceNode.x;
        const dy = targetNode.y - sourceNode.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        
        // Attraction force
        const f = kLink * (dist - restLength);
        const fx = (dx / dist) * f;
        const fy = (dy / dist) * f;
        
        sourceNode.vx += fx;
        sourceNode.vy += fy;
        targetNode.vx -= fx;
        targetNode.vy -= fy;
      });

      // 4. Update Positions
      nodes.forEach(n => {
        if (n === sim.draggedNode) return; // Skip updating dragged node
        n.x += n.vx;
        n.y += n.vy;
        n.vx *= friction;
        n.vy *= friction;
      });
    };

    const drawGraph = () => {
      const sim = simulationRef.current;
      const nodes = sim.nodes;
      const edges = sim.edges;
      const t = transformRef.current;

      // Clear Canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      
      // Apply Zoom & Pan
      ctx.translate(t.x, t.y);
      ctx.scale(t.k, t.k);

      // Draw Grid Background
      ctx.strokeStyle = "rgba(100, 116, 139, 0.05)";
      ctx.lineWidth = 1;
      const gridSize = 40;
      
      // Calculate viewport bounds to render grid efficiently
      const startX = -t.x / t.k - 200;
      const endX = startX + canvas.width / t.k + 400;
      const startY = -t.y / t.k - 200;
      const endY = startY + canvas.height / t.k + 400;
      
      for (let x = Math.floor(startX / gridSize) * gridSize; x < endX; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, startY);
        ctx.lineTo(x, endY);
        ctx.stroke();
      }
      for (let y = Math.floor(startY / gridSize) * gridSize; y < endY; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(startX, y);
        ctx.lineTo(endX, y);
        ctx.stroke();
      }

      // Draw Edges (Links)
      const nodeMap = new Map(nodes.map(n => [n.id, n]));
      edges.forEach(e => {
        const source = nodeMap.get(e.source);
        const target = nodeMap.get(e.target);
        if (!source || !target) return;

        ctx.beginPath();
        ctx.moveTo(source.x, source.y);
        ctx.lineTo(target.x, target.y);
        ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
        ctx.lineWidth = 2;
        ctx.stroke();

        // Draw animated direction dot
        const time = Date.now() * 0.002;
        const ratio = (time % 1.0);
        const dotX = source.x + (target.x - source.x) * ratio;
        const dotY = source.y + (target.y - source.y) * ratio;
        
        ctx.beginPath();
        ctx.arc(dotX, dotY, 3, 0, 2 * Math.PI);
        ctx.fillStyle = "rgba(37, 99, 235, 0.7)";
        ctx.fill();
      });

      // Draw Nodes
      nodes.forEach(n => {
        const isSelected = activePageId === n.id;
        const isSearchResult = searchTerm && n.url.toLowerCase().includes(searchTerm.toLowerCase());
        
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius, 0, 2 * Math.PI);
        ctx.fillStyle = getScoreColor(n.score);
        ctx.fill();

        // Highlight ring if active or matches search
        if (isSelected || isSearchResult) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius + 6, 0, 2 * Math.PI);
          ctx.strokeStyle = isSelected ? "var(--accent)" : "var(--score-moderate)";
          ctx.lineWidth = 3;
          ctx.stroke();
        }

        // Draw text label - level of detail (cull labels when zoomed way out)
        if (t.k > 0.5) {
          ctx.font = "bold 11px sans-serif";
          ctx.fillStyle = "var(--text-primary)";
          ctx.textAlign = "center";
          
          let cleanLabel = n.url;
          try {
            const urlPath = new URL(n.url).pathname;
            cleanLabel = urlPath === "/" ? "Home" : urlPath;
          } catch(e) {}
          
          // Truncate long paths
          if (cleanLabel.length > 15) {
            cleanLabel = cleanLabel.substring(0, 12) + "...";
          }
          
          ctx.fillText(cleanLabel, n.x, n.y + n.radius + 16);
        }
      });

      ctx.restore();
    };

    const render = () => {
      runSimulationStep();
      drawGraph();
      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animId);
    };
  }, [activePageId, searchTerm]);

  // Adjust canvas size to fit container
  useEffect(() => {
    const handleResize = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        canvas.width = container.clientWidth;
        canvas.height = container.clientHeight || 450;
      }
    };
    
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Convert client cursor coordinate to canvas coordinate system
  const getCanvasCoords = (clientX, clientY) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    
    const t = transform;
    return {
      x: (x - t.x) / t.k,
      y: (y - t.y) / t.k
    };
  };

  // Mouse Handlers
  const handleMouseDown = (e) => {
    const sim = simulationRef.current;
    const coords = getCanvasCoords(e.clientX, e.clientY);
    
    // Find node clicked
    const clickedNode = sim.nodes.find(n => {
      const dx = n.x - coords.x;
      const dy = n.y - coords.y;
      return Math.sqrt(dx * dx + dy * dy) <= n.radius + 5;
    });

    if (clickedNode) {
      sim.draggedNode = clickedNode;
      onPageSelect(clickedNode.id);
    } else {
      sim.isPanning = true;
      sim.panStart = { x: e.clientX - transform.x, y: e.clientY - transform.y };
    }
  };

  const handleMouseMove = (e) => {
    const sim = simulationRef.current;
    
    if (sim.draggedNode) {
      const coords = getCanvasCoords(e.clientX, e.clientY);
      sim.draggedNode.x = coords.x;
      sim.draggedNode.y = coords.y;
    } else if (sim.isPanning) {
      setTransform(prev => ({
        ...prev,
        x: e.clientX - sim.panStart.x,
        y: e.clientY - sim.panStart.y
      }));
    } else {
      // Hover detection
      const coords = getCanvasCoords(e.clientX, e.clientY);
      const hoverNode = sim.nodes.find(n => {
        const dx = n.x - coords.x;
        const dy = n.y - coords.y;
        return Math.sqrt(dx * dx + dy * dy) <= n.radius + 5;
      });

      if (hoverNode !== hoveredNode) {
        setHoveredNode(hoverNode || null);
      }
    }
  };

  const handleMouseUp = () => {
    const sim = simulationRef.current;
    sim.draggedNode = null;
    sim.isPanning = false;
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const scaleFactor = 1.05;
    const zoomDirection = e.deltaY < 0 ? 1 : -1;
    
    const factor = zoomDirection > 0 ? scaleFactor : 1 / scaleFactor;
    const newK = Math.max(0.2, Math.min(4.0, transform.k * factor));
    
    // Zoom around cursor position
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    const dx = mouseX - transform.x;
    const dy = mouseY - transform.y;
    
    setTransform({
      x: mouseX - dx * (newK / transform.k),
      y: mouseY - dy * (newK / transform.k),
      k: newK
    });
  };

  const adjustZoom = (zoomIn) => {
    const factor = zoomIn ? 1.2 : 0.8;
    const newK = Math.max(0.2, Math.min(4.0, transform.k * factor));
    const canvas = canvasRef.current;
    
    const midX = canvas.width / 2;
    const midY = canvas.height / 2;
    
    const dx = midX - transform.x;
    const dy = midY - transform.y;

    setTransform({
      x: midX - dx * (newK / transform.k),
      y: midY - dy * (newK / transform.k),
      k: newK
    });
  };

  const resetView = () => {
    const sim = simulationRef.current;
    if (sim.nodes.length === 0) return;
    const canvas = canvasRef.current;
    const midX = canvas.width / 2;
    const midY = canvas.height / 2;

    let sumX = 0, sumY = 0;
    sim.nodes.forEach(n => {
      sumX += n.x;
      sumY += n.y;
    });
    const avgX = sumX / sim.nodes.length;
    const avgY = sumY / sim.nodes.length;

    setTransform({
      x: midX - avgX,
      y: midY - avgY,
      k: 1.0
    });
  };

  return (
    <div className="glass-panel" ref={containerRef} style={{ width: "100%", height: "450px", position: "relative", borderRadius: "12px", overflow: "hidden" }}>
      
      {/* Control Overlay */}
      <div style={{ position: "absolute", bottom: "16px", left: "16px", display: "flex", gap: "8px", zIndex: 10 }}>
        <button onClick={() => adjustZoom(true)} title="Zoom In" style={{ background: "var(--surface-primary)", border: "1px solid var(--border-subtle)", borderRadius: "6px", width: "32px", height: "32px", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--text-primary)" }}>
          <ZoomIn size={16} />
        </button>
        <button onClick={() => adjustZoom(false)} title="Zoom Out" style={{ background: "var(--surface-primary)", border: "1px solid var(--border-subtle)", borderRadius: "6px", width: "32px", height: "32px", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--text-primary)" }}>
          <ZoomOut size={16} />
        </button>
        <button onClick={resetView} title="Reset View" style={{ background: "var(--surface-primary)", border: "1px solid var(--border-subtle)", borderRadius: "6px", width: "32px", height: "32px", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--text-primary)" }}>
          <Maximize2 size={16} />
        </button>
      </div>

      {/* Search Overlay */}
      <div style={{ position: "absolute", top: "16px", left: "16px", display: "flex", alignItems: "center", zIndex: 10 }}>
        <div style={{ display: "flex", alignItems: "center", background: "var(--surface-primary)", border: "1px solid var(--border-subtle)", borderRadius: "6px", padding: "4px 8px" }}>
          <Search size={14} color="var(--text-secondary)" style={{ marginRight: "6px" }} />
          <input
            type="text"
            placeholder="Search page URL..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ border: "none", outline: "none", background: "transparent", fontSize: "12px", color: "var(--text-primary)", width: "130px" }}
          />
        </div>
      </div>

      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        style={{ display: "block", cursor: simulationRef.current.isPanning ? "grabbing" : "grab" }}
      />

      {/* Hover Tooltip Overlay */}
      {hoveredNode && (
        <div
          style={{
            position: "absolute",
            top: "16px",
            right: "16px",
            background: "var(--surface-primary)",
            border: "1px solid var(--border-subtle)",
            boxShadow: "var(--shadow-lg)",
            borderRadius: "8px",
            padding: "12px",
            maxWidth: "280px",
            zIndex: 10,
            fontSize: "12px",
            pointerEvents: "none"
          }}
        >
          <div style={{ fontWeight: "700", color: "var(--text-primary)", wordBreak: "break-all", marginBottom: "4px" }}>
            {hoveredNode.url}
          </div>
          <div style={{ color: "var(--text-secondary)", marginBottom: "8px" }}>
            Step: <span style={{ fontWeight: "600", color: "var(--text-primary)" }}>{hoveredNode.step_label}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--border-subtle)", paddingTop: "8px" }}>
            <div>
              Score: <span style={{ fontWeight: "700", color: getScoreColor(hoveredNode.score) }}>{hoveredNode.score}</span>
            </div>
            <div>
              Fixes: <span style={{ fontWeight: "700", color: "var(--score-critical)" }}>{hoveredNode.issues_count}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
