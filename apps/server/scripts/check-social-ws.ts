/** Real HTTP/WS social flow against an isolated local server; never accepts the production port. */
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { ACTIONS, EMOTES, RELATIONS, decodeSnap, type ClientMsg } from '@cziu/shared';

const port = Number(process.env.SOCIAL_TEST_PORT ?? 8825);
if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 8787) throw Error('Use an isolated local test port');
const base = `http://127.0.0.1:${port}/campus/api/`;
const tag = String(Date.now()).slice(-5);
const delay = (ms: number) => new Promise(r => setTimeout(r, ms));
async function api(method: string, path: string, token = '', body?: unknown) {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await r.json() as any;
  assert.ok(r.ok, `${path}: ${json.error}`); return json;
}
class Peer {
  ws!: WebSocket; messages: any[] = []; visible = new Set<number>(); id = 0; line = 0;
  constructor(readonly token: string, readonly name: string) {}
  async connect() {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);
    this.ws.on('message', (raw, binary) => {
      if (binary) { const b = raw as Buffer; const snap = decodeSnap(new DataView(b.buffer, b.byteOffset, b.byteLength)); if (snap) this.visible = new Set(snap.list.map(p => p.id)); return; }
      const m = JSON.parse(raw.toString()); this.messages.push(m);
      if (m.t === 'welcome') { this.id = m.me.id; this.line = m.line; }
    });
    await new Promise<void>(r => this.ws.once('open', () => r()));
    this.send({ t: 'hello', name: this.name, token: this.token, x: 558, y: 622, look: 257 });
    await this.wait(m => m.t === 'welcome');
  }
  send(m: ClientMsg) { this.ws.send(JSON.stringify(m)); }
  async wait(test: (m: any) => boolean, from = 0) {
    const start = Date.now();
    while (Date.now() - start < 5000) { const m = this.messages.slice(from).find(test); if (m) return m; await delay(40); }
    throw Error(`message timeout for ${this.name}`);
  }
}
let passed = 0;
const check = (name: string) => { passed++; console.log(`PASS ${name}`); };
const peers: Peer[] = [];
try {
  const ua = await api('POST', 'register', '', { user: `social_a_${tag}`, pass: 'test-password', name: `联机甲${tag}` });
  const ub = await api('POST', 'register', '', { user: `social_b_${tag}`, pass: 'test-password', name: `联机乙${tag}` });
  const a = new Peer(ua.token, ua.account.name), b = new Peer(ub.token, ub.account.name), ghost = new Peer('', `幽灵${tag}`);
  peers.push(a, b, ghost);
  await a.connect(); await b.connect(); await ghost.connect(); await delay(400);
  assert.ok(a.visible.has(b.id)); assert.ok(ghost.visible.has(a.id)); assert.ok(!a.visible.has(ghost.id));
  check('registered peers see each other; a guest is an invisible spectator');
  for (const scope of ['near', 'line', 'dm'] as const) {
    const i = b.messages.length, text = `qa-${scope}-${tag}`;
    a.send({ t: 'chat', text, scope, ...(scope === 'dm' ? { to: b.id } : {}) });
    await b.wait(m => m.t === 'chat' && m.text === text && m.scope === scope, i);
  }
  const i = a.messages.length; ghost.send({ t: 'chat', scope: 'line', text: 'guest-test' }); await delay(200);
  assert.ok(!a.messages.slice(i).some(m => m.t === 'chat' && m.text === 'guest-test'));
  check('near, line and private chat route correctly; guest chat stays private');
  for (let e = 0; e < EMOTES.length; e++) { const n = b.messages.length; a.send({ t: 'emote', e }); await b.wait(m => m.t === 'emote' && m.e === e, n); }
  for (let act = 0; act < ACTIONS.length; act++) { const n = b.messages.length; a.send({ t: 'act', a: act }); await b.wait(m => m.t === 'act' && m.a === act, n); }
  check('every emote and action broadcasts to nearby players');
  const rename = `改名甲${tag}`, n = b.messages.length;
  await api('PUT', 'me/name', ua.token, { name: rename }); await b.wait(m => m.t === 'rename' && m.p.name === rename, n);
  await api('POST', 'me/follow', ua.token, { acct: ub.account.id, on: true });
  assert.equal((await api('GET', 'me', ua.token)).following[0].id, ub.account.id);
  b.ws.close(); await delay(200); const fanAt = a.messages.length; await b.connect();
  await a.wait(m => m.t === 'sys' && m.text.includes('你关注的'), fanAt);
  check('name changes synchronize; follow records and online notifications work');
  for (const r of RELATIONS) {
    const from = b.messages.length;
    a.send({ t: 'relask', to: b.id, kind: r.id }); await b.wait(m => m.t === 'relask' && m.kind === r.id, from);
    b.send({ t: 'relans', from: a.id, kind: r.id, ok: true });
    await a.wait(m => m.t === 'self' && m.s?.rels.some((rel: any) => rel.acct === ub.account.id && rel.kind === r.id), a.messages.length - 1);
    for (const act of r.acts) { await delay(1550); const k = b.messages.length; a.send({ t: 'duo', to: b.id, a: act }); await b.wait(m => m.t === 'duo' && m.a === act, k); }
    a.send({ t: 'relend', acct: ub.account.id }); await delay(150);
    assert.equal((await api('GET', 'me', ua.token)).self.rels.length, 0);
    await delay(4100);
  }
  check('all four relationships require consent, support their actions and can be ended');
  a.send({ t: 'line', n: 2 }); await a.wait(m => m.t === 'welcome' && m.line === 2);
  await delay(200); assert.ok(!a.visible.has(b.id));
  a.send({ t: 'line', n: 1 }); await a.wait(m => m.t === 'welcome' && m.line === 1); await delay(200);
  assert.ok(a.visible.has(b.id));
  check('switching lines isolates and then restores nearby players');
  const duplicate = new Peer(ua.token, rename); peers.push(duplicate);
  const h0 = (await api('GET', 'me', ua.token)).self.hunger;
  await delay(10_000); await duplicate.connect();
  const h1 = (await api('GET', 'me', ua.token)).self.hunger;
  assert.ok(h1 < h0, `${h0} -> ${h1}: opening another window resets hunger`);
  duplicate.ws.close(); await delay(10_000);
  const h2 = (await api('GET', 'me', ua.token)).self.hunger;
  assert.ok(h2 < h1, `${h1} -> ${h2}: remaining window stopped hunger`);
  check('same-account windows preserve hunger on connect and when one disconnects');
  console.log(`${passed} real social flow groups passed`);
} finally { peers.forEach(p => p.ws?.close()); }
