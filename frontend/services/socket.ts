import type { ServerEvent } from "@/types";
import { WS_URL } from "./api";

export type SocketStatus = "connecting" | "open" | "closed";

/**
 * WebSocket wrapper with automatic reconnection (exponential backoff + jitter) and a heartbeat.
 * `onOpen(isReconnect)` lets the caller re-sync state that may have been missed while offline.
 */
export class SignalSocket {
  private ws: WebSocket | null = null;
  private retries = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private hasConnected = false;

  constructor(
    private token: string,
    private handlers: {
      onEvent: (e: ServerEvent) => void;
      onStatus: (s: SocketStatus) => void;
      onOpen: (isReconnect: boolean) => void;
      onAuthError: () => void;
    },
  ) {}

  connect() {
    this.stopped = false;
    this.handlers.onStatus("connecting");
    const ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(this.token)}`);
    this.ws = ws;
    ws.onopen = () => {
      this.retries = 0;
      this.handlers.onStatus("open");
      this.handlers.onOpen(this.hasConnected);
      this.hasConnected = true;
      this.heartbeat = setInterval(() => this.send({ type: "ping" }), 25000);
    };
    ws.onmessage = (ev) => {
      try {
        this.handlers.onEvent(JSON.parse(ev.data) as ServerEvent);
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onclose = (ev) => {
      if (this.heartbeat) clearInterval(this.heartbeat);
      this.handlers.onStatus("closed");
      if (ev.code === 4401) return this.handlers.onAuthError();
      if (!this.stopped) {
        const delay = Math.min(15000, 500 * 2 ** this.retries++) + Math.random() * 300;
        this.timer = setTimeout(() => this.connect(), delay);
      }
    };
    ws.onerror = () => ws.close();
  }

  send(payload: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(payload));
  }

  close() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.ws?.close();
  }
}
