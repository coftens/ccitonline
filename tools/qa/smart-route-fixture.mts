/** Local fault proxy. Every candidate forwards to one owned production server; no credentials are recorded. */
import assert from 'node:assert/strict';
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, sep, extname } from 'node:path';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { BIN_MOVE, BIN_SNAP, decodeMove, decodeSnap } from '@cziu/shared';

export interface RouteTrace {
  at: number;
  connection: number;
  direction: 'client' | 'server' | 'close';
  type: string;
  anonymous?: boolean;
  keys?: string[];
  state?: Record<string, unknown>;
}
export interface RouteFault {
  reject: boolean;
  silent: boolean;
  delayMs: number;
  failPath: RegExp | null;
  releaseHeader: string | null;
  staticDelayMs: number;
  staticDelayPath: RegExp | null;
  staticBodyPauseMs: number;
  staticBodyPausePath: RegExp | null;
}
interface Link {
  id: number;
  client: WebSocket;
  upstream: WebSocket;
  anonymous: boolean | null;
  timers: Set<ReturnType<typeof setTimeout>>;
}
interface Options {
  id: string;
  serverOrigin: string;
  delayMs: number;
  release?: string;
  assetRoot?: string;
  html?: () => string;
}
const bytes = (data: RawData): Buffer => Array.isArray(data) ? Buffer.concat(data) :
  Buffer.isBuffer(data) ? data : Buffer.from(data);
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.bin': 'application/octet-stream',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
};

/** Keeps only disposable account/game state and counters, never raw hello, auth, headers or passwords. */
export class SmartRouteFixture {
  readonly fault: RouteFault;
  readonly traces: RouteTrace[] = [];
  readonly httpHits: { at: number; path: string; status: number; bytes: number; sha256: string;
    firstByteAt: number | null; deliveredAt: number | null; aborted: boolean }[] = [];
  readonly counters = { upgrades: 0, rejected: 0, connections: 0, anonymous: 0, real: 0, binaryMoves: 0,
    binarySnapshots: 0, anonymousSnapshots: 0, discarded: 0, closed4000: 0 };
  readonly links = new Set<Link>();
  private readonly wss = new WebSocketServer({ noServer: true });
  private readonly http = createServer((req, res) => this.handleHttp(req, res));
  private port = 0;
  private readonly httpTimers = new Set<ReturnType<typeof setTimeout>>();

  constructor(readonly options: Options) {
    this.fault = { reject: false, silent: false, delayMs: options.delayMs, failPath: null, releaseHeader: null,
      staticDelayMs: 0, staticDelayPath: null, staticBodyPauseMs: 0, staticBodyPausePath: null };
    this.http.on('upgrade', (req, socket, head) => {
      this.counters.upgrades++;
      if (this.fault.reject || new URL(req.url ?? '/', 'http://localhost').pathname !== '/campus/ws') {
        this.counters.rejected++;
        socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
        return;
      }
      this.wss.handleUpgrade(req, socket, head, client => this.handleWebsocket(client));
    });
  }

  async start() {
    await new Promise<void>((yes, no) => {
      this.http.once('error', no);
      this.http.listen(0, '127.0.0.1', () => { this.http.off('error', no); yes(); });
    });
    const address = this.http.address();
    assert(address && typeof address !== 'string');
    this.port = address.port;
    return this;
  }
  get origin() { return 'http://127.0.0.1:' + this.port; }
  get wsUrl() { return 'ws://127.0.0.1:' + this.port + '/campus/ws'; }
  get assetUrl() { return this.origin + '/releases/' + this.options.release + '/'; }
  get id() { return this.options.id; }
  activeReal() { return [...this.links].filter(link => link.anonymous === false); }

  disconnectAndBlock() {
    this.fault.reject = true;
    for (const link of this.activeReal()) { link.upstream.terminate(); link.client.terminate(); }
  }

  private trace(link: Link, direction: RouteTrace['direction'], type: string,
    state?: Record<string, unknown>, keys?: string[]) {
    if (this.traces.length >= 2000) this.traces.shift();
    this.traces.push({ at: Date.now(), connection: link.id, direction, type,
      ...(link.anonymous === null ? {} : { anonymous: link.anonymous }), ...(state ? { state } : {}),
      ...(keys ? { keys } : {}) });
  }

  private handleWebsocket(client: WebSocket) {
    const upstream = new WebSocket(this.options.serverOrigin.replace(/^http/, 'ws') + '/campus/ws');
    const link: Link = { id: ++this.counters.connections, client, upstream, anonymous: null, timers: new Set() };
    this.links.add(link);
    const pending: { data: Buffer; binary: boolean }[] = [];
    upstream.on('open', () => {
      for (const frame of pending) upstream.send(frame.data, { binary: frame.binary });
      pending.length = 0;
    });
    client.on('message', (raw, binary) => {
      const data = bytes(raw);
      if (binary) {
        if (link.anonymous === false && data[0] === BIN_MOVE) {
          this.counters.binaryMoves++;
          const move = decodeMove(new DataView(data.buffer, data.byteOffset, data.byteLength));
          this.trace(link, 'client', 'binaryMove', move ?? undefined);
        }
      } else {
        try {
          const message = JSON.parse(data.toString());
          if (message.t === 'hello') {
            link.anonymous = !message.token;
            if (link.anonymous) this.counters.anonymous++; else this.counters.real++;
            this.trace(link, 'client', 'hello', link.anonymous ? undefined :
              { line: message.line ?? null, b: message.b ?? null, f: message.f ?? 0,
                farm: message.farm ?? null, farmSpace: message.farmSpace ?? null },
              Object.keys(message).sort());
          } else if (['inventory', 'farm', 'line', 'level', 'tp', 'latency'].includes(message.t)) {
            this.trace(link, 'client', message.t, {
              ...(message.op ? { op: message.op } : {}), ...(message.rid ? { rid: message.rid } : {}),
              ...(message.n ? { n: message.n } : {}), ...(message.seq !== undefined ? { seq: message.seq } : {}),
            });
          }
        } catch { /* forwarding malformed protocol is not the proxy's job */ }
      }
      if (upstream.readyState === WebSocket.OPEN) upstream.send(data, { binary });
      else if (upstream.readyState === WebSocket.CONNECTING) pending.push({ data, binary });
    });
    upstream.on('message', (raw, binary) => {
      const data = bytes(raw);
      if (this.fault.silent && link.anonymous === false) { this.counters.discarded++; return; }
      const deliver = () => {
        if (client.readyState !== WebSocket.OPEN) return;
        if (this.fault.silent && link.anonymous === false) { this.counters.discarded++; return; }
        if (binary && data[0] === BIN_SNAP) {
          if (link.anonymous === false) this.counters.binarySnapshots++; else this.counters.anonymousSnapshots++;
          const snap = decodeSnap(new DataView(data.buffer, data.byteOffset, data.byteLength));
          this.trace(link, 'server', 'binarySnapshot', { entries: snap?.list.length ?? 0 });
        } else if (!binary) {
          try {
            const m = JSON.parse(data.toString());
            let state: Record<string, unknown> | undefined;
            if (m.t === 'welcome') state = { pid: m.me?.id, acct: m.me?.acct ?? null,
              line: m.line, ghost: m.ghost, x: m.x, y: m.y };
            if (m.t === 'self') state = { acct: m.s?.acct ?? null, coins: m.s?.coins,
              bag: m.s?.bag, inventory: m.s?.inventory };
            if (m.t === 'farm') state = { owner: m.farm?.owner ?? null, mine: m.farm?.mine ?? false,
              space: m.farm?.space ?? m.space ?? 'field', claimed: m.personal?.claimed };
            if (m.t === 'level' || m.t === 'warp') state = { b: m.b, f: m.f, x: m.x, y: m.y };
            if (m.t === 'inventory') state = { rid: m.rid, accepted: m.accepted, revision: m.bag?.revision };
            if (m.t === 'latency') state = { seq: m.seq };
            if (state) this.trace(link, 'server', m.t, state);
          } catch { /* no raw server payload is retained */ }
        }
        client.send(data, { binary });
      };
      if (!this.fault.delayMs) deliver();
      else {
        const timer = setTimeout(() => { link.timers.delete(timer); deliver(); }, this.fault.delayMs);
        link.timers.add(timer);
      }
    });
    const closeOther = (other: WebSocket, code: number, reason: Buffer) => {
      if (code === 4000) this.counters.closed4000++;
      this.trace(link, 'close', String(code));
      for (const timer of link.timers) clearTimeout(timer);
      link.timers.clear();
      if (other.readyState === WebSocket.OPEN) {
        if (code === 1006 || code === 1005 || code === 1015) other.terminate();
        else other.close(code, reason);
      } else if (other.readyState === WebSocket.CONNECTING) other.terminate();
      this.links.delete(link);
    };
    client.on('close', (code, reason) => closeOther(upstream, code, reason));
    upstream.on('close', (code, reason) => closeOther(client, code, reason));
    client.on('error', () => upstream.terminate());
    upstream.on('error', () => client.terminate());
  }

  private handleHttp(req: IncomingMessage, res: ServerResponse) {
    const path = new URL(req.url ?? '/', this.origin).pathname;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', 'X-CZIU-Release');
    res.setHeader('X-CZIU-Release', this.fault.releaseHeader ?? this.options.release ?? 'local');
    res.setHeader('Cache-Control', 'no-store');
    const send = (status: number, body: Buffer | string, mime = 'application/octet-stream') => {
      const data = Buffer.isBuffer(body) ? body : Buffer.from(body);
      const hit = { at: Date.now(), path, status, bytes: data.byteLength,
        sha256: createHash('sha256').update(data).digest('hex'), firstByteAt: null as number | null,
        deliveredAt: null as number | null, aborted: false };
      this.httpHits.push(hit);
      res.once('close', () => { if (!res.writableFinished) hit.aborted = true; });
      const deliver = () => {
        if (res.destroyed) return;
        res.writeHead(status, { 'Content-Type': mime }); hit.firstByteAt = Date.now();
        if (this.fault.staticBodyPauseMs && this.fault.staticBodyPausePath?.test(path) && data.byteLength > 64) {
          res.write(data.subarray(0, 64));
          const timer = setTimeout(() => {
            this.httpTimers.delete(timer);
            if (!res.destroyed) { hit.deliveredAt = Date.now(); res.end(data.subarray(64)); }
          }, this.fault.staticBodyPauseMs);
          this.httpTimers.add(timer);
        } else { hit.deliveredAt = Date.now(); res.end(data); }
      };
      if (this.fault.staticDelayMs && (!this.fault.staticDelayPath || this.fault.staticDelayPath.test(path))) {
        const timer = setTimeout(() => { this.httpTimers.delete(timer); deliver(); }, this.fault.staticDelayMs);
        this.httpTimers.add(timer);
      } else deliver();
    };
    if (this.fault.failPath?.test(path)) return send(503, 'owned route fixture fault', 'text/plain');
    if (path.startsWith('/campus/api/')) {
      const upstream = request(this.options.serverOrigin + req.url, { method: req.method, headers: req.headers },
        reply => { res.writeHead(reply.statusCode ?? 502, { ...reply.headers, 'Access-Control-Allow-Origin': '*' }); reply.pipe(res); });
      upstream.on('error', () => { if (!res.headersSent) send(502, 'isolated backend unavailable', 'text/plain'); else res.end(); });
      req.pipe(upstream);
      return;
    }
    if (this.options.html && ['/', '/index.html', '/campus/', '/campus/index.html'].includes(path))
      return send(200, this.options.html(), MIME['.html']);
    if (!this.options.assetRoot) return send(404, 'no static fixture', 'text/plain');
    const prefix = '/releases/' + this.options.release + '/';
    let relative = path.startsWith(prefix) ? path.slice(prefix.length) : path.slice(1);
    if (!relative) relative = 'index.html';
    const root = resolve(this.options.assetRoot), file = resolve(root, decodeURIComponent(relative));
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile())
      return send(404, 'owned release file missing', 'text/plain');
    return send(200, readFileSync(file), MIME[extname(file)] ?? 'application/octet-stream');
  }

  async close() {
    for (const link of this.links) {
      for (const timer of link.timers) clearTimeout(timer);
      link.upstream.terminate(); link.client.terminate();
    }
    this.links.clear();
    for (const timer of this.httpTimers) clearTimeout(timer);
    this.httpTimers.clear();
    this.http.closeAllConnections();
    await new Promise<void>(yes => this.wss.close(() => yes()));
    await new Promise<void>(yes => this.http.close(() => yes()));
  }
}
