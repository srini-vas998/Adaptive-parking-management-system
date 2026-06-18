const WS_BASE = `ws://${window.location.hostname}:8000/ws`;

export class ParkingWebSocket {
  constructor(lotId, onMessage, onStatusChange) {
    this.lotId = lotId;
    this.onMessage = onMessage;
    this.onStatusChange = onStatusChange;
    this.ws = null;
    this.reconnectTimer = null;
    this.shouldReconnect = true;
    this.pingInterval = null;
  }

  connect() {
    if (this.ws?.readyState === WebSocket.OPEN) return;
    try {
      this.ws = new WebSocket(`${WS_BASE}/${this.lotId}`);

      this.ws.onopen = () => {
        this.onStatusChange?.('connected');
        this.startPing();
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type !== 'pong') this.onMessage?.(data);
        } catch (_) {}
      };

      this.ws.onclose = () => {
        this.stopPing();
        this.onStatusChange?.('disconnected');
        if (this.shouldReconnect) {
          this.reconnectTimer = setTimeout(() => this.connect(), 3000);
        }
      };

      this.ws.onerror = () => {
        this.onStatusChange?.('error');
        this.ws.close();
      };
    } catch (_) {
      this.onStatusChange?.('error');
    }
  }

  startPing() {
    this.pingInterval = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send('ping');
      }
    }, 25000);
  }

  stopPing() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  disconnect() {
    this.shouldReconnect = false;
    this.stopPing();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.ws?.close();
  }
}
