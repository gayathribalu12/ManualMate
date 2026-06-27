from typing import List, Dict, Any
from fastapi import WebSocket

class WebSocketConnectionManager:
    def __init__(self):
        # We store connections mapped to the audit_id they are watching
        self.active_connections: Dict[str, List[WebSocket]] = {}

    async def connect(self, audit_id: str, websocket: WebSocket):
        await websocket.accept()
        if audit_id not in self.active_connections:
            self.active_connections[audit_id] = []
        self.active_connections[audit_id].append(websocket)

    def disconnect(self, audit_id: str, websocket: WebSocket):
        if audit_id in self.active_connections:
            self.active_connections[audit_id].remove(websocket)
            if not self.active_connections[audit_id]:
                del self.active_connections[audit_id]

    async def broadcast_to_audit(self, audit_id: str, message: Dict[str, Any]):
        """
        Sends status message to all active WebSocket clients listening to this audit.
        """
        if audit_id in self.active_connections:
            for connection in self.active_connections[audit_id]:
                try:
                    await connection.send_json(message)
                except Exception:
                    # Connection might be closed, clean up inside loop or ignore
                    pass

manager = WebSocketConnectionManager()
