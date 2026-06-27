import { useState, useEffect, useRef } from "react";

export function useWebSocket(auditId) {
  const [crawlProgress, setCrawlProgress] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const wsRef = useRef(null);

  const connectWS = (id) => {
    if (!id) return;
    if (wsRef.current) {
      wsRef.current.close();
    }
    
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = "localhost:8000"; // standard FastAPI port
    const wsUrl = `${protocol}//${host}/api/audits/${id}/ws`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
      console.log("WebSocket connected to audit progress: ", id);
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        setCrawlProgress(data);
      } catch (err) {
        console.error("Failed parsing WebSocket data", err);
      }
    };

    ws.onclose = () => {
      setIsConnected(false);
      console.log("WebSocket connection closed");
    };

    ws.onerror = (error) => {
      console.error("WebSocket error: ", error);
      ws.close();
    };
  };

  const disconnectWS = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  };

  // Connect automatically if auditId is passed directly on mount
  useEffect(() => {
    if (auditId) {
      connectWS(auditId);
    }
    return () => {
      disconnectWS();
    };
  }, [auditId]);

  return {
    progress: crawlProgress,
    isConnected,
    connectWS,
    disconnectWS
  };
}
