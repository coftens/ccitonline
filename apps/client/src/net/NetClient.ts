import { NET, decodeSnap, encodeMove, type ClientMsg, type Peer, type ServerMsg, type SnapEntry } from '@cziu/shared';
import { LatencyMonitor, type LatencyStats } from './Latency';
import { RouteSelector, type RealtimeRoute, type RouteCandidateDiagnostics } from './RouteSelector';
import { readRouteConfig } from './routeConfig';

export type NetStatus = 'connecting' | 'online' | 'offline';

interface Handlers {
  welcome(m: Extract<ServerMsg, { t: 'welcome' }>): void;
  message(m: ServerMsg): void;
  snapshot(serverT: number, list: SnapEntry[]): void;
  status(s: NetStatus): void;
}

interface Connection {
  ws: WebSocket;
  route: RealtimeRoute;
  generation: number;
  cleanup(): void;
}

export interface RouteDiagnostics {
  currentId: string | null;
  probing: boolean;
  candidates: RouteCandidateDiagnostics[];
}

const RESPONSE_TIMEOUT_MS = 12000;

/**
 * One active game link. Anonymous route probes never receive the account's hello or token.
 * Failures restore current session state; inventory writes are neither queued nor replayed.
 */
export class NetClient {
  me: Peer | null = null;
  line = 0;
  lines: number[] = [];
  status: NetStatus = 'offline';
  private ws: WebSocket | null = null;
  private connection: Connection | null = null;
  private generation = 0;
  private retry = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSent = 0;
  private lastKey = '';
  private publicLine = 0;
  private closed = false;
  private selecting = false;
  private configured = false;
  private selector: RouteSelector | null = null;
  private directRoute: RealtimeRoute | null = null;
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
    if (this.closed || this.ws || this.selecting || new URLSearchParams(location.search).get('offline') === '1') return;
    this.clearRetry();
    const generation = ++this.generation;
    this.selecting = true;
    this.setStatus('connecting');
    if (!this.currentAttempt(generation)) return;
    if (!this.configured) {
      this.configured = true;
      const custom = new URLSearchParams(location.search).get('server');
      const config = custom ? null : readRouteConfig();
      if (config?.realtime.length) this.selector = new RouteSelector(config.realtime);
      else this.directRoute = { id: custom ? 'custom' : 'origin', url: this.url() };
    }
    if (!this.selector) {
      this.selecting = false;
      this.open(this.directRoute!, generation);
      return;
    }
    void this.selector.select().then(route => {
      if (!this.currentAttempt(generation)) return;
      this.selecting = false;
      if (route) this.open(route, generation);
      else { this.setStatus('offline'); this.later(generation); }
    }, () => {
      if (!this.currentAttempt(generation)) return;
      this.selecting = false;
      this.setStatus('offline');
      this.later(generation);
    });
  }

  private open(route: RealtimeRoute, generation: number) {
    if (!this.currentAttempt(generation) || this.ws) return;
    let ws: WebSocket;
    try { ws = new WebSocket(route.url); }
    catch {
      this.selector?.fail(route, 'connect-error');
      this.setStatus('offline');
      this.later(generation);
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.latency = new LatencyMonitor();
    let deadline: ReturnType<typeof setTimeout> | null = null;
    let watchdog: ReturnType<typeof setTimeout> | null = null;
    let measurements: ReturnType<typeof setInterval> | null = null;
    const connection: Connection = {
      ws, route, generation,
      cleanup: () => {
        if (deadline !== null) clearTimeout(deadline);
        if (watchdog !== null) clearTimeout(watchdog);
        if (measurements !== null) clearInterval(measurements);
        deadline = watchdog = measurements = null;
        document.removeEventListener('visibilitychange', visibility);
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      },
    };
    this.connection = connection;
    const responseDeadline = () => {
      if (watchdog !== null) clearTimeout(watchdog);
      const timer = setTimeout(() => {
        if (watchdog !== timer || !this.currentConnection(connection) || document.hidden) return;
        this.abandon(connection, 'response-timeout');
      }, RESPONSE_TIMEOUT_MS);
      watchdog = timer;
    };
    const probe = () => {
      if (!this.currentConnection(connection) || !this.online || document.hidden) return;
      const now = performance.now(), seq = this.latency.probe(now);
      if (seq === null) return;
      if (watchdog === null) responseDeadline();
      this.write(connection, JSON.stringify({ t: 'latency', seq }));
    };
    const visibility = () => {
      if (!this.currentConnection(connection)) return;
      if (watchdog !== null) clearTimeout(watchdog);
      watchdog = null;
      if (document.hidden) return;
      this.latency = new LatencyMonitor();
      probe();
    };
    document.addEventListener('visibilitychange', visibility);
    const welcomeTimer = setTimeout(() => {
      if (deadline === welcomeTimer) this.abandon(connection, 'welcome-timeout');
    }, RESPONSE_TIMEOUT_MS);
    deadline = welcomeTimer;
    measurements = setInterval(probe, 500);
    ws.onopen = () => {
      if (!this.currentConnection(connection) || ws.onopen === null) return;
      ws.onopen = null;
      this.lastKey = '';
      this.lastSent = 0;
      const hello = this.hello();
      // Farm/private lines are restored by the server; only retain a confirmed public line.
      const message = hello.line === undefined && hello.farm === undefined && this.publicLine
        ? { ...hello, line: this.publicLine } : hello;
      this.write(connection, JSON.stringify(message));
    };
    ws.onmessage = ev => {
      if (!this.currentConnection(connection)) return;
      if (ev.data instanceof ArrayBuffer) {
        const snapshot = decodeSnap(new DataView(ev.data));
        if (snapshot) this.on.snapshot(snapshot.t, snapshot.list);
        return;
      }
      let message: ServerMsg;
      try { message = JSON.parse(ev.data as string); } catch { return; }
      if (!message || typeof message !== 'object') return;
      if (message.t === 'welcome') {
        if (!message.me || !Number.isSafeInteger(message.me.id) || !Number.isSafeInteger(message.line)
          || message.line < 1 || !Array.isArray(message.lines) || !message.lines.every(Number.isFinite)
          || !Number.isFinite(message.x) || !Number.isFinite(message.y) || !Array.isArray(message.roster)) return;
        if (deadline !== null) clearTimeout(deadline);
        deadline = null;
        this.retry = 0;
        this.selector?.confirm(route);
        this.me = message.me;
        this.line = message.line;
        this.lines = message.lines;
        this.rememberPublicLine();
        this.setStatus('online');
        if (!this.currentConnection(connection)) return;
        this.on.welcome(message);
        probe();
        return;
      }
      if (message.t === 'latency') {
        const now = performance.now();
        if (this.latency.reply(message.seq, now, message.loopLagMs, message.tickMs, message.driverAgeMs, message.driverMoving)) {
          if (!document.hidden) responseDeadline();
        }
        return;
      }
      if (message.t === 'lines') {
        this.line = message.line;
        this.lines = message.lines;
        this.rememberPublicLine();
      }
      if (message.t === 'rename' && this.me && message.p.id === this.me.id) this.me = message.p;
      // Account/self messages may legitimately arrive before welcome.
      this.on.message(message);
    };
    ws.onclose = ev => this.abandon(connection, 'network-close', ev.code === 4000);
    ws.onerror = () => this.abandon(connection, 'network-error');
  }

  private currentAttempt(generation: number): boolean {
    return !this.closed && generation === this.generation;
  }

  private currentConnection(connection: Connection): boolean {
    return this.currentAttempt(connection.generation) && this.connection === connection && this.ws === connection.ws;
  }

  /** Detach immediately: a broken WebSocket may never finish its close handshake. */
  private abandon(connection: Connection, reason: string, kicked = false) {
    if (!this.currentConnection(connection)) return;
    this.connection = null;
    this.ws = null;
    const generation = ++this.generation;
    connection.cleanup();
    this.me = null;
    if (kicked) { this.closed = true; this.clearRetry(); this.selector?.cancel(); }
    else this.selector?.fail(connection.route, reason);
    this.closeSocket(connection.ws);
    this.setStatus('offline');
    if (!this.closed) this.later(generation);
  }

  private closeSocket(ws: WebSocket) {
    try { if (ws.readyState < WebSocket.CLOSING) ws.close(); } catch { /* no longer an active link */ }
  }

  private rememberPublicLine() {
    if (Number.isSafeInteger(this.line) && this.line > 0 && this.line <= this.lines.length) this.publicLine = this.line;
  }

  /** Permanent teardown, also used by tests and by an owner disposing the scene. */
  disconnect() {
    this.closed = true;
    this.generation++;
    this.selecting = false;
    this.clearRetry();
    this.selector?.cancel();
    const connection = this.connection;
    this.connection = null;
    this.ws = null;
    if (connection) { connection.cleanup(); this.closeSocket(connection.ws); }
    this.me = null;
    this.setStatus('offline');
  }

  frame(delta: number) {
    if (document.hidden) return;
    if (document.hasFocus()) this.latency.frame(performance.now(), delta);
    else this.latency.unfocused(performance.now());
  }

  diagnostics(): LatencyStats | null {
    return this.online && !document.hidden ? this.latency.stats(performance.now()) : null;
  }

  routeDiagnostics(): RouteDiagnostics {
    return {
      currentId: this.connection?.route.id ?? null,
      probing: this.selector?.probing ?? false,
      candidates: this.selector?.diagnostics() ?? [],
    };
  }

  private clearRetry() {
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private later(generation: number) {
    if (!this.currentAttempt(generation) || this.ws || this.selecting || this.retryTimer !== null) return;
    const cooldown = this.selector?.retryAfter();
    const backoff = Math.min(15000, 1000 * 2 ** Math.min(4, this.retry++)) * (0.75 + Math.random() * 0.5);
    const wait = cooldown === 0 ? 250 : Math.max(cooldown ?? 0, backoff);
    const timer = setTimeout(() => {
      if (this.retryTimer !== timer || !this.currentAttempt(generation)) return;
      this.retryTimer = null;
      this.connect();
    }, wait);
    this.retryTimer = timer;
  }

  private setStatus(status: NetStatus) {
    if (status === this.status) return;
    this.status = status;
    this.on.status(status);
  }

  get online(): boolean {
    return this.status === 'online' && this.ws?.readyState === WebSocket.OPEN;
  }

  private write(connection: Connection, data: string | ArrayBuffer) {
    if (!this.currentConnection(connection) || connection.ws.readyState !== WebSocket.OPEN) return;
    try { connection.ws.send(data); } catch { this.abandon(connection, 'send-error'); }
  }

  send(message: ClientMsg) {
    if (this.online && this.connection) this.write(this.connection, JSON.stringify(message));
  }

  /** Call every frame; throttles itself to TICK_HZ and skips unchanged positions. */
  sendMove(x: number, y: number, state: number, now: number) {
    if (!this.online || !this.connection || now - this.lastSent < 1000 / NET.TICK_HZ) return;
    const key = `${x.toFixed(2)},${y.toFixed(2)},${state}`;
    if (key === this.lastKey && now - this.lastSent < 1000) return;
    this.lastKey = key;
    this.lastSent = now;
    this.write(this.connection, encodeMove(x, y, state));
  }
}
