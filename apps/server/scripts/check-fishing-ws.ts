/** Live main.ts fishing checks. Point only at an isolated local test server (default port 8822). */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import WebSocket from 'ws';
import { FISHING_NODES, encodeMove, type ClientMsg, type SelfState, type ServerMsg } from '@cziu/shared';

const port = Number(process.env.FISHING_TEST_PORT ?? 8822);
if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 8787) throw new Error('Use an isolated local test server port');
const origin = `http://127.0.0.1:${port}`, endpoint = `ws://127.0.0.1:${port}/campus/ws`;
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const shore = { x: 440, y: 462 };

class Probe {
  readonly ws = new WebSocket(endpoint);
  readonly messages: ServerMsg[] = [];
  self: SelfState | null = null;
  constructor(token: string) {
    this.ws.on('open', () => this.send({ t: 'hello', token, ...shore }));
    this.ws.on('message', (data, binary) => {
      if (binary) return;
      const m = JSON.parse(String(data)) as ServerMsg;
      this.messages.push(m);
      if (m.t === 'self') this.self = m.s;
    });
    // Connection failures are reported without including account or token data.
    this.ws.on('error', () => {});
  }
  send(m: ClientMsg) { this.ws.send(JSON.stringify(m)); }
  async wait(predicate: (m: ServerMsg) => boolean, from = 0, timeout = 3000): Promise<ServerMsg> {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const found = this.messages.slice(from).find(predicate);
      if (found) return found;
      await pause(20);
    }
    throw new Error('Timed out waiting for the expected server event');
  }
  async ready() {
    await this.wait(m => m.t === 'welcome');
    await this.wait(m => m.t === 'self' && !!m.s);
  }
  async teleport(x: number, y: number) {
    await pause(330);
    const from = this.messages.length;
    this.send({ t: 'tp', x, y });
    await pause(330);
    assert(!this.messages.slice(from).some(m => m.t === 'fix'), 'Test teleport rejected');
  }
  async cast() {
    await pause(330);
    const from = this.messages.length;
    this.send({ t: 'fishing', op: 'cast' });
    const m = await this.wait(m => m.t === 'fishing' && m.session?.phase === 'waiting', from);
    assert.equal(m.t, 'fishing');
    return from;
  }
  async close() {
    if (this.ws.readyState === WebSocket.CLOSED) return;
    const done = new Promise<void>(resolve => this.ws.once('close', () => resolve()));
    this.ws.close(); await done;
  }
}

const registration = await fetch(`${origin}/campus/api/register`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ user: `fw${randomBytes(5).toString('hex')}`, pass: randomBytes(20).toString('base64url'), name: `渔测${randomBytes(4).toString('hex')}` }),
});
assert.equal(registration.status, 200, 'Temporary test-account registration failed');
const auth = await registration.json() as { token: string };
assert.equal(typeof auth.token, 'string');
const a = new Probe(auth.token), b = new Probe(auth.token);
let checks = 0;
const passed = (name: string) => { console.log(`PASS ${name}`); checks++; };
try {
  await Promise.all([a.ready(), b.ready()]);
  for (const node of FISHING_NODES) {
    await a.teleport(node.x, node.y);
    const from = a.messages.length;
    a.send({ t: 'fishing', op: 'gather', node: node.id });
    await a.wait(m => m.t === 'self' && (m.s?.bag[node.item] ?? 0) >= node.n, from);
  }
  for (const recipe of ['fishing_rod', 'fishing_bait']) {
    const from = a.messages.length;
    a.send({ t: 'sem', op: 'craft', r: recipe });
    await a.wait(m => m.t === 'self' && (m.s?.bag[recipe] ?? 0) > 0, from);
  }
  assert.equal(a.self?.bag.fishing_rod, 1); assert.equal(a.self?.bag.fishing_bait, 8);
  await a.teleport(shore.x, shore.y);
  passed('actual HTTP registration, authenticated WebSockets, gathering and crafting work together');

  const castStart = await a.cast();
  let from = b.messages.length;
  b.send({ t: 'fishing', op: 'cancel' });
  await b.wait(m => m.t === 'toast' && m.text.includes('另一个窗口'), from);
  from = b.messages.length;
  b.send({ t: 'fishing', op: 'fight', reeling: true });
  await b.wait(m => m.t === 'toast' && m.text.includes('另一个窗口'), from);
  await pause(450);
  assert(!a.messages.slice(castStart).some(m => m.t === 'fishing' && m.session === null));
  passed('a second authenticated window cannot cancel or control the owner window’s cast');

  from = a.messages.length;
  a.ws.send(encodeMove(shore.x + 1.2, shore.y, 0));
  await a.wait(m => m.t === 'fishing' && m.reason === 'cancel' && m.session === null, from, 1000);
  passed('actual binary movement cancels the owner’s cast within one server tick');

  await a.teleport(shore.x, shore.y); await a.cast();
  from = a.messages.length;
  a.send({ t: 'tp', x: shore.x, y: shore.y - 2 });
  await a.wait(m => m.t === 'fishing' && m.reason === 'cancel' && m.session === null, from, 1000);
  passed('accepted map teleport immediately cancels fishing even near the same river');

  await a.teleport(shore.x, shore.y); await a.cast();
  await a.close(); await pause(350);
  await b.cast();
  assert.equal(b.self?.bag.fishing_rod, 1);
  passed('disconnect releases ownership so an already connected second window can cast');

  from = b.messages.length;
  b.send({ t: 'auth', token: null });
  await b.wait(m => m.t === 'self' && m.s === null, from);
  await b.wait(m => m.t === 'fishing' && m.reason === 'cancel', from);
  passed('logging out cancels the active cast before clearing authenticated state');

  b.send({ t: 'auth', token: auth.token });
  await b.wait(m => m.t === 'self' && !!m.s, from);
  await b.cast();
  from = b.messages.length;
  b.send({ t: 'fishing', op: 'cancel' });
  await b.wait(m => m.t === 'fishing' && m.reason === 'cancel', from);
  passed('re-authentication and manual cancellation still work after ownership cleanup');
  console.log(`${checks} live WebSocket fishing verification groups passed`);
} finally { await Promise.all([a.close(), b.close()]); }
