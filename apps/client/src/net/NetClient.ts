import { NET, decodeSnap, encodeMove, type ClientMsg, type Peer, type ServerMsg, type SnapEntry } from '@cziu/shared';
import { LatencyMonitor, type LatencyStats } from './Latency';

export type NetStatus = 'connecting' | 'online' | 'offline';

interface Handlers {
  welcome(m: Extract<ServerMsg, { t: 'welcome' }>): void;
  message(m: ServerMsg): void;
  snapshot(serverT: number, list: SnapEntry[]): void;
  status(s: NetStatus): void;
}

/**
 * WebSocket link to apps/server. Reconnects with backoff; while offline the game simply stays single-player.
 * Position goes out at most TICK_HZ times a second, only when it changed (plus a 1 s keep-alive).
 */
export class NetClient {
  me: Peer | null = null;
  line = 0;
  lines: number[] = [];
  status: NetStatus = 'offline';
  private ws: WebSocket | null = null;
  private retry = 0;
  private lastSent = 0;
  private lastKey = '';
  private closed = false;
  private latency = new LatencyMonitor();

  constructor(
    private readonly hello: () => Extract<ClientMsg, { t: 'hello' }>,
    private readonly on: Handlers,
  ) {}

  /** Server URL: same origin by default; ?server=ws://host:port overrides (tests / LAN play). */
  private url(): string {
    const custom = new URLSearchParams(location.search).get('server');
    if (custom) return custom.replace(/\/$/, '') + NET.PATH;
    const configured = document.querySelector<HTMLMetaElement>('meta[name="campus-realtime"]')?.content;
    if (configured) return configured;
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${NET.PATH}`;
  }

  connect() {
    if (new URLSearchParams(location.search).get('offline') === '1') return;
    this.setStatus('connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url());
    } catch {
      return this.later();
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.latency = new LatencyMonitor();
    let received = performance.now();
    const deadline = setTimeout(() => ws.close(), 12000);
    const watchdog = setInterval(() => {
      if (performance.now() - received > 12000) ws.close();
    }, 4000);
    const probe = () => {
      if (this.ws !== ws || !this.online || document.hidden) return;
      const seq = this.latency.probe(performance.now());
      if (seq !== null) ws.send(JSON.stringify({ t: 'latency', seq }));
    };
    const measurements = setInterval(probe, 500);
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.lastKey = '';
      ws.send(JSON.stringify(this.hello()));
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      received = performance.now();
      if (ev.data instanceof ArrayBuffer) {
        const s = decodeSnap(new DataView(ev.data));
        if (s) this.on.snapshot(s.t, s.list);
        return;
      }
      let m: ServerMsg;
      try {
        m = JSON.parse(ev.data as string);
      } catch {
        return;
      }
      if (m.t === 'welcome') {
        clearTimeout(deadline);
        this.retry = 0;
        this.me = m.me;
        this.line = m.line;
        this.lines = m.lines;
        this.setStatus('online');
        this.on.welcome(m);
        probe();
        return;
      }
      if (m.t === 'latency') {
        this.latency.reply(m.seq, performance.now(), m.loopLagMs, m.tickMs, m.driverAgeMs, m.driverMoving);
        return;
      }
      if (m.t === 'lines') {
        this.line = m.line;
        this.lines = m.lines;
      }
      if (m.t === 'rename' && this.me && m.p.id === this.me.id) this.me = m.p;
      this.on.message(m);
    };
    ws.onclose = (ev) => {
      clearTimeout(deadline); clearInterval(watchdog); clearInterval(measurements);
      if (this.ws !== ws) return;
      this.ws = null;
      this.me = null;
      // 4000 = the admin sent this player away: stay offline until the page is reloaded
      if (ev.code === 4000) this.closed = true;
      this.setStatus('offline');
      if (!this.closed) this.later();
    };
    ws.onerror = () => { if (this.ws === ws) ws.close(); };
  }

  frame(delta: number) {
    if (document.hidden) { this.latency = new LatencyMonitor(); return; }
    if (document.hasFocus()) this.latency.frame(performance.now(), delta);
    else this.latency.unfocused(performance.now());
  }

  diagnostics(): LatencyStats | null {
    return this.online && !document.hidden ? this.latency.stats(performance.now()) : null;
  }

  private later() {
    const wait = Math.min(15000, 1000 * 2 ** this.retry++) * (0.75 + Math.random() * 0.5);
    setTimeout(() => this.connect(), wait);
  }

  private setStatus(s: NetStatus) {
    if (s === this.status) return;
    this.status = s;
    this.on.status(s);
  }

  get online(): boolean {
    return this.status === 'online' && this.ws?.readyState === WebSocket.OPEN;
  }

  send(m: ClientMsg) {
    if (this.online) this.ws!.send(JSON.stringify(m));
  }

  /** Call every frame; throttles itself to TICK_HZ and skips unchanged positions. */
  sendMove(x: number, y: number, state: number, now: number) {
    if (!this.online || now - this.lastSent < 1000 / NET.TICK_HZ) return;
    const key = `${x.toFixed(2)},${y.toFixed(2)},${state}`;
    if (key === this.lastKey && now - this.lastSent < 1000) return;
    this.lastKey = key;
    this.lastSent = now;
    this.ws!.send(encodeMove(x, y, state));
  }
}
