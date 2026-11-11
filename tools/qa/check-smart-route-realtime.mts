import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { decodeMove, encodeSnap, type ClientMsg, type ServerMsg } from '@cziu/shared';
import { NetClient } from '../../apps/client/src/net/NetClient';
import { RouteSelector } from '../../apps/client/src/net/RouteSelector';

type Callback = () => void;
type Scheduled = { at: number; repeat: number; run: Callback };
type Hello = Extract<ClientMsg, { t: 'hello' }>;

/** Controllable browser clock and sockets; this exercises the production classes, without a real network. */
class Clock {
  now = 100;
  next = 1;
  tasks = new Map<number, Scheduled>();
  add(run: Callback, delay = 0, repeat = 0) {
    const id = this.next++;
    this.tasks.set(id, { at: this.now + Math.max(0, delay), repeat, run });
    return id;
  }
  async advance(duration: number) {
    const end = this.now + duration;
    for (;;) {
      let id: number | undefined, at = Infinity;
      for (const [key, task] of this.tasks) if (task.at < at) { id = key; at = task.at; }
      if (id === undefined || at > end) break;
      this.now = at;
      const task = this.tasks.get(id)!;
      if (task.repeat) task.at += task.repeat;
      else this.tasks.delete(id);
      task.run();
      await flush();
    }
    this.now = end;
    await flush();
  }
}

interface Behavior {
  anonymousRtts?: number[];
  gameRtt?: number;
  visibleGuest?: boolean;
  silentProbe?: boolean;
  silentGame?: boolean;
  noOpen?: boolean;
  throwConnect?: boolean;
  noWelcome?: boolean;
  preWelcome?: boolean;
  line?: number;
}

let clock = new Clock();
let behaviors = new Map<string, Behavior>();
let allSockets: FakeSocket[] = [];
let hidden = false;
let config: unknown = null;
let meta: string | null = null;
let listeners = new Map<string, Set<Callback>>();

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  readyState = FakeSocket.CONNECTING;
  binaryType = 'blob';
  onopen: ((event?: unknown) => void) | null = null;
  onmessage: ((event: { data: string | ArrayBuffer }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;
  sent: Array<string | ArrayBuffer> = [];
  anonymous: boolean | null = null;
  replies = 0;
  closeCalls = 0;
  throwSend = false;
  behavior: Behavior;
  constructor(readonly url: string) {
    this.behavior = behaviors.get(url) ?? {};
    if (this.behavior.throwConnect) throw new Error('synthetic connect failure');
    allSockets.push(this);
    if (!this.behavior.noOpen) clock.add(() => {
      if (this.readyState !== FakeSocket.CONNECTING) return;
      this.readyState = FakeSocket.OPEN;
      this.onopen?.();
    }, 1);
  }
  send(data: string | ArrayBuffer) {
    if (this.throwSend || this.readyState !== FakeSocket.OPEN) throw new Error('synthetic send failure');
    this.sent.push(data);
    if (typeof data !== 'string') return;
    const message = JSON.parse(data);
    if (message.t === 'hello') {
      this.anonymous = message.token === undefined;
      if (this.behavior.noWelcome) return;
      clock.add(() => {
        if (this.behavior.preWelcome && !this.anonymous) this.message({ t: 'sys', text: 'before welcome' });
        this.message(welcome(this.behavior.line ?? 1, this.anonymous ? !this.behavior.visibleGuest : false));
      });
    } else if (message.t === 'latency') {
      if (this.anonymous ? this.behavior.silentProbe : this.behavior.silentGame) return;
      const values = this.behavior.anonymousRtts ?? [20, 20, 20];
      const delay = this.anonymous ? values[this.replies++ % values.length] : this.behavior.gameRtt ?? 10;
      clock.add(() => this.message({ t: 'latency', seq: message.seq, loopLagMs: 0, tickMs: 1 }), delay);
    }
  }
  close() {
    this.closeCalls++;
    this.readyState = FakeSocket.CLOSING;
    // Deliberately never deliver close. Recovery must not depend on its handshake finishing.
  }
  message(value: ServerMsg | ArrayBuffer | Record<string, unknown>) {
    this.onmessage?.({ data: value instanceof ArrayBuffer ? value : JSON.stringify(value) });
  }
  error() { this.onerror?.(); }
  remoteClose(code: number) { this.readyState = FakeSocket.CLOSED; this.onclose?.({ code }); }
  json() { return this.sent.filter((data): data is string => typeof data === 'string').map(data => JSON.parse(data)); }
}

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
const routes = [
  { id: 'domestic', url: 'ws://127.0.0.1:19501/campus/ws' },
  { id: 'japan', url: 'ws://127.0.0.1:19502/campus/ws' },
  { id: 'cdn', url: 'ws://127.0.0.1:19503/campus/ws' },
];
const configValue = { release: 'r52', assets: ['http://127.0.0.1:19501/releases/r52/'], realtime: routes, probePath: 'route-probe.bin' };
const welcome = (line: number, ghost = false): Extract<ServerMsg, { t: 'welcome' }> => ({
  t: 'welcome', me: { id: 1, name: 'fixture', title: '', look: 1 }, line, lines: [0, 0, 0], x: 20, y: 30, roster: [], ghost,
});

const descriptors = new Map<string, PropertyDescriptor | undefined>();
for (const key of ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'performance', 'WebSocket', 'document', 'location', 'window']) {
  descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
}
const originalRandom = Math.random;
function reset(enabled = true, search = '') {
  clock = new Clock(); behaviors = new Map(); allSockets = []; hidden = false; config = enabled ? configValue : null; meta = null; listeners = new Map();
  const values: Record<string, unknown> = {
    setTimeout: (run: Callback, delay = 0) => clock.add(run, delay),
    setInterval: (run: Callback, delay = 0) => clock.add(run, delay, delay),
    clearTimeout: (id: number) => clock.tasks.delete(id),
    clearInterval: (id: number) => clock.tasks.delete(id),
    performance: { now: () => clock.now }, WebSocket: FakeSocket,
    document: {
      get hidden() { return hidden; },
      hasFocus: () => true,
      querySelector: () => meta ? { content: meta } : null,
      addEventListener: (name: string, run: Callback) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name)!.add(run); },
      removeEventListener: (name: string, run: Callback) => listeners.get(name)?.delete(run),
    },
    location: { search, protocol: 'http:', host: '127.0.0.1:19500', hostname: '127.0.0.1', origin: 'http://127.0.0.1:19500', href: 'http://127.0.0.1:19500/' + search },
    window: { get __CAMPUS_ROUTES__() { return config; } },
  };
  for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  Math.random = () => 0.5;
  behaviors.set(routes[0].url, { anonymousRtts: [15, 15, 15] });
  behaviors.set(routes[1].url, { anonymousRtts: [35, 35, 35] });
  behaviors.set(routes[2].url, { anonymousRtts: [80, 80, 80] });
}

function client(initial: Partial<Hello> = {}, onStatus?: (status: string) => void) {
  const state = { hello: { t: 'hello', token: 'fixture-account-a', x: 20, y: 30, ...initial } as Hello, calls: 0 };
  const messages: ServerMsg[] = [], statuses: string[] = [], welcomes: ServerMsg[] = [], snapshots: unknown[] = [];
  const net = new NetClient(() => { state.calls++; return { ...state.hello }; }, {
    welcome: message => welcomes.push(message), message: message => messages.push(message), snapshot: (t, list) => snapshots.push({ t, list }),
    status: status => { statuses.push(status); onStatus?.(status); },
  });
  return { net, state, messages, statuses, welcomes, snapshots };
}
const games = () => allSockets.filter(socket => socket.anonymous === false);
const activeGame = () => games().at(-1)!;
const finish = (net: NetClient) => {
  net.disconnect();
  assert.equal([...listeners.values()].reduce((size, set) => size + set.size, 0), 0, 'no orphan visibility listener');
  assert(allSockets.every(socket => socket.onopen === null && socket.onclose === null && socket.onmessage === null && socket.onerror === null), 'all socket callbacks detached');
};

const checks: string[] = [];
async function check(name: string, run: () => Promise<void>) {
  await run(); checks.push(name); console.log(`PASS ${name}`);
}

try {
  await check('three anonymous application samples per route; jitter participates; healthy connection stays put', async () => {
    reset(); behaviors.set(routes[0].url, { anonymousRtts: [10, 180, 20] }); behaviors.set(routes[1].url, { anonymousRtts: [50, 52, 51] });
    const { net, state } = client(); net.connect(); net.connect();
    assert.equal(allSockets.length, 3); assert.equal(state.calls, 0);
    await clock.advance(5000);
    assert.equal(net.routeDiagnostics().currentId, 'japan'); assert.equal(net.online, true); assert.equal(state.calls, 1);
    for (const socket of allSockets.filter(socket => socket.anonymous)) {
      assert.deepEqual(socket.json()[0], { t: 'hello' });
      assert.equal(socket.json().filter(message => message.t === 'latency').length, 3);
      assert.equal(socket.closeCalls, 1); assert.equal(socket.onmessage, null);
    }
    assert(net.routeDiagnostics().candidates.every(candidate => candidate.sampleCount === 3));
    const diagnostic = net.routeDiagnostics(); diagnostic.candidates[0].sampleCount = 0;
    assert.equal(net.routeDiagnostics().candidates[0].sampleCount, 3);
    await clock.advance(30000); assert.equal(games().length, 1); assert.equal(allSockets.length, 4); finish(net);
  });

  await check('network error abandons stalled close, restores latest hello/public line, ignores all old callbacks', async () => {
    reset(); const { net, state, welcomes, messages } = client(); net.connect(); await clock.advance(2281);
    const old = allSockets.at(-1)!, staleOpen = old.onopen!;
    await clock.advance(2719); assert.equal(net.routeDiagnostics().currentId, 'domestic');
    const stale = { open: staleOpen, message: old.onmessage!, close: old.onclose!, error: old.onerror! };
    old.message({ t: 'lines', line: 2, lines: [0, 0, 0] });
    state.hello = { t: 'hello', token: 'fixture-account-b', name: 'latest', look: 7, x: 91, y: 92, b: 'dorm', f: 2 };
    net.send({ t: 'chat', text: 'sent once' }); const before = old.sent.length; old.error();
    assert.equal(net.routeDiagnostics().currentId, null); assert.equal(net.online, false); assert.equal(old.closeCalls, 1);
    assert.equal(old.onclose, null); assert.equal(old.onmessage, null); net.send({ t: 'chat', text: 'must drop' });
    await clock.advance(400); const next = activeGame();
    assert.equal(net.routeDiagnostics().currentId, 'japan'); assert.equal(next.url, routes[1].url);
    assert.deepEqual(next.json()[0], { ...state.hello, line: 2 }); assert.equal(state.calls, 2);
    const count = welcomes.length, messageCount = messages.length;
    stale.open(); stale.error(); stale.close({ code: 4000 }); stale.message({ data: JSON.stringify(welcome(99)) });
    assert.equal(net.online, true); assert.equal(net.line, 1); assert.equal(welcomes.length, count); assert.equal(messages.length, messageCount);
    assert.equal(old.sent.length, before); assert.equal(next.json().filter(message => message.t === 'chat').length, 0);
    net.sendMove(95, 96, 4, clock.now); net.sendMove(95, 96, 4, clock.now + 1);
    const moves = next.sent.filter((value): value is ArrayBuffer => value instanceof ArrayBuffer);
    assert.equal(moves.length, 1); assert.deepEqual(decodeMove(new DataView(moves[0])), { x: 95, y: 96, state: 4 }); finish(net);
  });

  await check('binary snapshots and unmatched application messages cannot hide 12 second response silence', async () => {
    reset(); const { net, snapshots } = client(); net.connect(); await clock.advance(5000);
    const old = activeGame(); old.behavior.silentGame = true;
    await clock.advance(2000);
    const last = old.json().filter(message => message.t === 'latency').at(-1).seq;
    old.message({ t: 'latency', seq: last, loopLagMs: 0, tickMs: 1 });
    const start = clock.now;
    for (let i = 0; i < 11; i++) {
      await clock.advance(1000); old.message(encodeSnap(i, [])); old.message({ t: 'latency', seq: 999999999, loopLagMs: 0, tickMs: 1 });
    }
    await clock.advance(999); assert.equal(net.online, true); assert.equal(snapshots.length, 11);
    await clock.advance(1); assert.equal(clock.now - start, 12000); assert.equal(old.closeCalls, 1); assert.equal(net.online, false);
    await clock.advance(400); assert.equal(net.routeDiagnostics().currentId, 'japan'); assert.equal(net.online, true); finish(net);
  });

  await check('duplicate open and replaced heartbeat timer callbacks cannot disturb a healthy link', async () => {
    reset(); const fixture = client(); fixture.net.connect(); await clock.advance(2281);
    const socket = allSockets.at(-1)!, open = socket.onopen!;
    const welcomeDeadline = [...clock.tasks.values()].find(task => !task.repeat && task.at > clock.now + 10000)!.run;
    await clock.advance(20); open(); welcomeDeadline(); assert.equal(fixture.state.calls, 1); assert.equal(fixture.net.online, true);
    const staleHeartbeat = [...clock.tasks.values()].find(task => !task.repeat && task.at > clock.now + 10000)!.run;
    await clock.advance(2500); staleHeartbeat(); assert.equal(fixture.net.online, true); finish(fixture.net);
  });

  await check('administrator 4000 closes permanently and cancels all reconnect paths', async () => {
    reset(); const { net, state } = client(); net.connect(); await clock.advance(5000); activeGame().remoteClose(4000);
    net.connect(); await clock.advance(180000); assert.equal(allSockets.length, 4); assert.equal(state.calls, 1); assert.equal(net.online, false);
    finish(net); assert.equal(clock.tasks.size, 0);
  });

  await check('stale retry/deadline timers cannot reconnect or erase a newer retry', async () => {
    reset(false); const { net } = client(); net.connect(); await clock.advance(100);
    const old = activeGame(), deadline = [...clock.tasks.values()].find(task => task.at > clock.now + 10000)!.run;
    old.error(); const retry = [...clock.tasks.values()].find(task => !task.repeat && task.at <= clock.now + 1000)!.run;
    net.connect(); await clock.advance(100); activeGame().error();
    const count = allSockets.length; retry(); deadline();
    await clock.advance(2100); assert.equal(allSockets.length, count + 1); assert.equal(net.online, true);
    net.disconnect(); net.connect(); await clock.advance(20000); assert.equal(allSockets.length, count + 1); finish(net);
  });

  await check('hidden page suspends heartbeat and resume starts a fresh 12 second window', async () => {
    reset(); const { net } = client(); net.connect(); await clock.advance(5000); const old = activeGame(); old.behavior.silentGame = true;
    hidden = true; for (const run of listeners.get('visibilitychange')!) run(); await clock.advance(20000); assert.equal(net.online, true);
    hidden = false; for (const run of listeners.get('visibilitychange')!) run();
    await clock.advance(11999); assert.equal(net.online, true); await clock.advance(1); assert.equal(net.online, false);
    await clock.advance(400); assert.equal(net.routeDiagnostics().currentId, 'japan'); finish(net);
  });

  await check('private farm is restored through latest farm/floor fields; private line is never injected', async () => {
    reset(); const { net, state } = client(); net.connect(); await clock.advance(5000); const old = activeGame();
    old.message(welcome(2)); old.message(welcome(2000042));
    state.hello = { t: 'hello', token: 'fixture-account-a', x: 62, y: 63, farm: 42, farmSpace: 'greenhouse', b: 'farm-greenhouse', f: 0 };
    old.error(); await clock.advance(400); assert.deepEqual(activeGame().json()[0], state.hello); finish(net);
  });

  await check('explicit hello.line wins and self/account messages before welcome are retained', async () => {
    reset(); behaviors.get(routes[0].url)!.preWelcome = true;
    const { net, state, messages } = client({ line: 3 }); net.connect(); await clock.advance(5000);
    assert.equal(messages[0].t, 'sys'); activeGame().message(welcome(2)); state.hello.line = 3; activeGame().error();
    await clock.advance(400); assert.equal(activeGame().json()[0].line, 3); finish(net);
  });

  await check('offline query creates no probe or game socket; custom server overrides route config; meta/origin fallback survives', async () => {
    reset(true, '?offline=1'); let fixture = client(); fixture.net.connect(); await clock.advance(5000); assert.equal(allSockets.length, 0); finish(fixture.net);
    reset(true, '?server=ws%3A%2F%2F127.0.0.1%3A19999%2F'); fixture = client(); fixture.net.connect(); await clock.advance(100);
    assert.equal(allSockets.length, 1); assert.equal(allSockets[0].url, 'ws://127.0.0.1:19999/campus/ws'); assert.equal(fixture.net.routeDiagnostics().currentId, 'custom'); finish(fixture.net);
    reset(false); meta = 'ws://127.0.0.1:19888/campus/ws'; fixture = client(); fixture.net.connect(); await clock.advance(100);
    assert.equal(allSockets[0].url, meta); finish(fixture.net);
    reset(false); fixture = client(); fixture.net.connect(); await clock.advance(100); assert.equal(allSockets[0].url, 'ws://127.0.0.1:19500/campus/ws'); finish(fixture.net);
  });

  await check('probe cancellation and timeout close every socket without consuming real hello', async () => {
    reset(); for (const route of routes) behaviors.set(route.url, { noOpen: true });
    let fixture = client(); fixture.net.connect(); assert.equal(allSockets.length, 3); fixture.net.disconnect();
    await clock.advance(50000); assert.equal(allSockets.length, 3); assert.equal(fixture.state.calls, 0); finish(fixture.net); assert.equal(clock.tasks.size, 0);
    reset(); for (const route of routes) behaviors.set(route.url, { silentProbe: true }); fixture = client(); fixture.net.connect();
    await clock.advance(12000); assert.equal(fixture.net.online, false); assert.equal(fixture.state.calls, 0); assert.equal(allSockets.length, 3);
    assert(fixture.net.routeDiagnostics().candidates.every(candidate => candidate.lastFailure === 'probe-timeout' && candidate.cooldownUntil > clock.now));
    fixture.net.disconnect(); await clock.advance(100); finish(fixture.net); assert.equal(clock.tasks.size, 0);
  });

  await check('candidate failures are cooled down, constructor failure uses spare, unhealthy welcome deadline recovers', async () => {
    reset(); const { net } = client(); net.connect(); await clock.advance(5000);
    behaviors.get(routes[1].url)!.throwConnect = true; activeGame().error(); await clock.advance(700);
    assert.equal(net.routeDiagnostics().currentId, 'cdn'); assert.equal(net.online, true);
    const diagnostic = net.routeDiagnostics(); assert(diagnostic.candidates[0].cooldownUntil > clock.now); assert(diagnostic.candidates[1].cooldownUntil > clock.now);
    finish(net);
    reset(false); const origin = 'ws://127.0.0.1:19500/campus/ws'; behaviors.set(origin, { noWelcome: true });
    const direct = client(); direct.net.connect(); await clock.advance(12000); assert.equal(direct.net.online, false); assert.equal(allSockets[0].closeCalls, 1);
    behaviors.set(origin, {}); await clock.advance(1100); assert.equal(direct.net.online, true); finish(direct.net);
  });

  await check('all failed routes stay cooled down and an available route is anonymously remeasured before reconnect', async () => {
    reset(); for (const route of routes) behaviors.set(route.url, { silentProbe: true });
    const { net, state } = client(); net.connect(); await clock.advance(12000); assert.equal(allSockets.length, 3);
    await clock.advance(29999); assert.equal(allSockets.length, 3); assert.equal(state.calls, 0);
    behaviors.set(routes[1].url, { anonymousRtts: [30, 30, 30] });
    await clock.advance(1); assert.equal(allSockets.length, 6); await clock.advance(12002);
    assert.equal(net.online, true); assert.equal(net.routeDiagnostics().currentId, 'japan'); assert.equal(state.calls, 1);
    assert(net.routeDiagnostics().candidates.filter(candidate => candidate.id !== 'japan').every(candidate => candidate.cooldownUntil > clock.now));
    const old = activeGame(); old.remoteClose(1006); assert.equal(net.online, false); assert.equal(old.onclose, null); finish(net);
  });

  await check('visible visitor is rejected and selector can be cancelled/reused without old results contaminating it', async () => {
    reset(); behaviors.get(routes[0].url)!.visibleGuest = true;
    const selector = new RouteSelector(routes); const selected = selector.select(); await clock.advance(5000);
    assert.equal((await selected)?.id, 'japan'); assert.equal(selector.diagnostics()[0].lastFailure, 'probe-visible');
    assert.equal(allSockets[0].json().filter(message => message.t === 'latency').length, 0); selector.cancel();
    reset(); for (const route of routes) behaviors.set(route.url, { noOpen: true }); const reused = new RouteSelector(routes);
    const first = reused.select(); const stale = allSockets[0].onmessage!; reused.cancel();
    for (const route of routes) behaviors.set(route.url, {}); const second = reused.select();
    stale({ data: JSON.stringify({ t: 'welcome', ghost: true }) }); await clock.advance(5000);
    assert.equal(await first, null); assert((await second)?.id); assert(reused.diagnostics().every(candidate => candidate.sampleCount === 3)); reused.cancel();
  });

  await check('invalid welcome cannot establish the link or cancel the welcome timeout', async () => {
    reset(false); behaviors.set('ws://127.0.0.1:19500/campus/ws', { noWelcome: true });
    const { net } = client(); net.connect(); await clock.advance(100);
    allSockets[0].message({ t: 'welcome' }); allSockets[0].message({ ...welcome(1), x: null });
    assert.equal(net.online, false); assert.equal(net.me, null); await clock.advance(11900);
    assert.equal(net.status, 'offline'); assert.equal(allSockets[0].closeCalls, 1); finish(net);
  });

  await check('send exception abandons without retrying the write and status teardown prevents opening a socket', async () => {
    reset(); const fixture = client(); fixture.net.connect(); await clock.advance(5000); const old = activeGame(); old.throwSend = true;
    fixture.net.send({ t: 'chat', text: 'failed once' }); assert.equal(fixture.net.online, false); await clock.advance(400);
    assert.equal(fixture.net.online, true); assert.equal(activeGame().json().filter(message => message.t === 'chat').length, 0); finish(fixture.net);
    reset(); let net: NetClient; const closing = client({}, status => { if (status === 'connecting') net.disconnect(); }); net = closing.net;
    net.connect(); await clock.advance(20000); assert.equal(allSockets.length, 0); finish(net);
  });

  const out = resolve('output/smart-route-realtime-20261111'); mkdirSync(out, { recursive: true });
  writeFileSync(resolve(out, 'report.json'), JSON.stringify({ passed: true, groups: checks.length, checks,
    limits: ['Controllable browser clock and synthetic sockets use the actual NetClient and RouteSelector classes.',
      'This is not a production/network/browser/physical device validation; isolated real-service proxy validation is separate.',
      'Only fixture account marker values were used; no real credentials or response bodies were saved.'] }, null, 2));
  console.log(`${checks.length} realtime route groups passed`);
} finally {
  Math.random = originalRandom;
  for (const [key, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete (globalThis as Record<string, unknown>)[key];
  }
}
