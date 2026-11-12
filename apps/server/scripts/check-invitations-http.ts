/** Production HTTP registration and two real game sockets on an isolated server/database. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import WebSocket from 'ws';
import { COINS, INVITATION_COIN_BONUS, INVITER_REWARD, REGISTRATION_GIFT, INVITED_REGISTRATION_BONUS, type InvitationState, type RegistrationGift, type ServerMsg } from '@cziu/shared';
import { Store } from '../src/store';

const out = resolve('output/invitations/http', randomUUID()); mkdirSync(out, { recursive: true });
const file = join(out, 'test.db'), store = new Store(file), db = store.db;
db.exec('pragma busy_timeout=5000');
const pause = (ms: number) => new Promise<void>(yes => setTimeout(yes, ms));
const port = await new Promise<number>((yes, no) => {
  const listener = createServer(); listener.once('error', no); listener.listen(0, '127.0.0.1', () => {
    const address = listener.address(); assert(address && typeof address !== 'string'); listener.close(() => yes(address.port));
  });
});
let ready = false;
const child = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], { cwd: resolve('.'), windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), BIND_HOST: '127.0.0.1', DB_FILE: file,
    LOG_DIR: join(out, 'logs'), PHOTO_DIR: join(out, 'photos'), BAND_MUSIC_DIR: join(out, 'music'),
    STUDENT_ROSTER_FILE: join(out, 'absent-roster.json'), ADMIN_TOKEN: randomUUID() } });
child.stdout.on('data', data => { if (String(data).includes('[server] ')) ready = true; });
child.stderr.on('data', () => {});
const until = async (label: string, predicate: () => boolean) => {
  const end = Date.now() + 15000;
  while (!predicate() && Date.now() < end && child.exitCode === null) await pause(25);
  assert(predicate(), label);
};
const sockets: WebSocket[] = [], checks: string[] = [];
const api = async <T>(method: string, route: string, token?: string, body?: unknown) => {
  const response = await fetch(`http://127.0.0.1:${port}/campus/api/${route}`, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json().catch(() => ({})) as T };
};
type Registration = { token: string; account: { id: number; name: string }; welcome: RegistrationGift };
let serial = 0;
const credentials = () => { const index = ++serial; return { user: `http_inv_${index}`, pass: randomUUID(), name: `邀请联机${index}` }; };
const register = async (creds: ReturnType<typeof credentials>, invite?: string) => {
  const result = await api<Registration>('POST', 'register', undefined, { ...creds, invite });
  assert.equal(result.status, 200); return result.body;
};
const connect = async (registration: Registration) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/campus/ws`), events: ServerMsg[] = []; sockets.push(ws);
  ws.on('message', (data, binary) => { if (!binary) events.push(JSON.parse(String(data)) as ServerMsg); });
  await new Promise<void>((yes, no) => { ws.once('open', yes); ws.once('error', no); });
  ws.send(JSON.stringify({ t: 'hello', token: registration.token, line: 1 }));
  await until('authenticated game socket', () => events.some(m => m.t === 'self' && m.s?.acct === registration.account.id));
  return { ws, events };
};
const close = async (ws: WebSocket) => {
  if (ws.readyState === WebSocket.CLOSED) return;
  await new Promise<void>(yes => { ws.once('close', yes); ws.close(); });
};
const sum = (...parts: Readonly<Record<string, number>>[]) => {
  const result: Record<string, number> = {};
  for (const part of parts) for (const [id, n] of Object.entries(part)) result[id] = (result[id] ?? 0) + n;
  return result;
};
const bag = (acct: number) => JSON.parse(String(db.prepare('select bag from accounts where id=?').get(acct)!.bag));
const coins = (acct: number) => Number(db.prepare('select coins from accounts where id=?').get(acct)!.coins);
const pass = (label: string) => { checks.push(label); console.log(`PASS ${label}`); };
try {
  await until('isolated server ready', () => ready);
  for (const [method, route] of [['GET', 'me/invitation'], ['POST', 'me/invitation'], ['GET', 'me/welcome'], ['POST', 'me/welcome/seen']]) {
    assert.equal((await api(method, route)).status, 401);
  }
  assert.deepEqual((await api('GET', 'invitation?code=forged')).body, { valid: false });
  pass('private endpoints require authentication; invalid public preview reveals no account');

  const hostCreds = credentials(), host = await register(hostCreds);
  assert.deepEqual(host.welcome, { items: REGISTRATION_GIFT, coins: 0, invited: false, seen: false });
  assert.deepEqual(bag(host.account.id), REGISTRATION_GIFT);
  assert.equal(coins(host.account.id), COINS.start);
  const blocked = await api<InvitationState>('POST', 'me/invitation', host.token, { playedSeconds: 999999 });
  assert.equal(blocked.status, 403); assert.equal(blocked.body.eligible, false); assert.equal(blocked.body.code, null);
  pass('ordinary HTTP registration grants basic gift; client cannot forge played time');

  const first = await connect(host), second = await connect(host);
  const started = Date.now(), before = (await api<InvitationState>('GET', 'me/invitation', host.token)).body.playedSeconds;
  await pause(1100); await close(first.ws); await pause(800);
  const after = (await api<InvitationState>('GET', 'me/invitation', host.token)).body.playedSeconds;
  const measuredMs = Date.now() - started;
  assert(after - before >= 1.8 && after - before <= measuredMs / 1000 + .15);
  await close(second.ws); await pause(150);
  const offline = (await api<InvitationState>('GET', 'me/invitation', host.token)).body.playedSeconds;
  await pause(450); assert.equal((await api<InvitationState>('GET', 'me/invitation', host.token)).body.playedSeconds, offline);
  const resumed = await connect(host); await pause(350); await close(resumed.ws); await pause(100);
  assert((await api<InvitationState>('GET', 'me/invitation', host.token)).body.playedSeconds >= offline + .3);
  pass('two real sockets count one interval; first close keeps time; final close and reconnect respect offline time');

  // Only the ten-minute eligibility is a database fixture; rewards below use unmodified production routes.
  db.prepare('update accounts set lifetime_online_sec=601 where id=?').run(host.account.id);
  const invitation = await api<InvitationState>('POST', 'me/invitation', host.token);
  assert.equal(invitation.status, 200); assert(invitation.body.code); const code = invitation.body.code;
  assert.equal(invitation.body.rewardCoins, INVITATION_COIN_BONUS);
  assert.equal((await api<InvitationState>('POST', 'me/invitation', host.token)).body.code, code);
  assert.deepEqual((await api('GET', `invitation?code=${code}`)).body, { valid: true, inviterName: host.account.name });
  pass('qualified generation reuses one random code; preview returns only name and validity');

  const liveA = await connect(host), liveB = await connect(host), markA = liveA.events.length, markB = liveB.events.length;
  const inviterCoinsBefore = coins(host.account.id);
  const newcomerCreds = credentials(), newcomer = await register(newcomerCreds, code);
  assert.deepEqual(newcomer.welcome.items, sum(REGISTRATION_GIFT, INVITED_REGISTRATION_BONUS));
  assert.equal(newcomer.welcome.invited, true); assert.equal(newcomer.welcome.inviterName, host.account.name);
  assert.equal(newcomer.welcome.coins, INVITATION_COIN_BONUS);
  assert.equal(coins(newcomer.account.id), COINS.start + INVITATION_COIN_BONUS);
  assert.equal(coins(host.account.id), inviterCoinsBefore + INVITATION_COIN_BONUS);
  for (const [events, start] of [[liveA.events, markA], [liveB.events, markB]] as const) {
    await until('both inviter windows receive exact awarded inventory and campus coins', () => events.slice(start).some(m => m.t === 'self'
      && m.s?.bag.farm_bread === 1 && m.s.bag.farm_fiber === 4 && m.s.coins === inviterCoinsBefore + INVITATION_COIN_BONUS));
  }
  assert.deepEqual(bag(host.account.id), sum(REGISTRATION_GIFT, INVITER_REWARD));
  pass('invited registration credits 200 campus coins to both parties and pushes the inviter rewards to both live windows');

  const receipt = await api<{ welcome: RegistrationGift }>('GET', 'me/welcome', newcomer.token);
  assert.deepEqual(receipt.body.welcome, newcomer.welcome);
  const unchanged = bag(newcomer.account.id), unchangedCoins = [coins(newcomer.account.id), coins(host.account.id)];
  await api('POST', 'me/welcome/seen', newcomer.token); await api('POST', 'me/welcome/seen', newcomer.token);
  assert.equal((await api<{ welcome: RegistrationGift }>('GET', 'me/welcome', newcomer.token)).body.welcome.seen, true);
  assert.equal((await api('POST', 'register', undefined, { ...newcomerCreds, invite: code })).status, 400);
  const login = await api<{ token: string }>('POST', 'login', undefined, { ...newcomerCreds, invite: code });
  assert.equal(login.status, 200); assert.deepEqual(bag(newcomer.account.id), unchanged);
  assert.equal((await api<InvitationState>('GET', 'me/invitation', host.token)).body.invitedCount, 1);
  assert.deepEqual([coins(newcomer.account.id), coins(host.account.id)], unchangedCoins);
  pass('welcome is durable and read-only; seen, duplicate registration and login do not grant again');

  await close(liveA.ws); await close(liveB.ws);
  const beforePair = coins(host.account.id);
  const pair = await Promise.all([register(credentials(), code), register(credentials(), code)]);
  assert.notEqual(pair[0].account.id, pair[1].account.id);
  assert.deepEqual(bag(host.account.id), sum(REGISTRATION_GIFT, INVITER_REWARD, INVITER_REWARD, INVITER_REWARD));
  assert.equal((await api<InvitationState>('GET', 'me/invitation', host.token)).body.invitedCount, 3);
  assert.equal(coins(host.account.id), beforePair + 2 * INVITATION_COIN_BONUS);
  for (const member of pair) {
    assert.equal(member.welcome.coins, INVITATION_COIN_BONUS);
    assert.equal(coins(member.account.id), COINS.start + INVITATION_COIN_BONUS);
  }
  const reconnect = await connect(host);
  assert(reconnect.events.some(m => m.t === 'self' && m.s?.bag.farm_bread === 3 && m.s.coins === beforePair + 2 * INVITATION_COIN_BONUS)); await close(reconnect.ws);
  pass('concurrent different newcomers each bind once; offline inviter receives the durable total on reconnect');

  const coinsBeforeInvalid = coins(host.account.id);
  const malformed = await register(credentials(), 'invalid'); assert.equal(malformed.welcome.invited, false);
  assert.equal(malformed.welcome.coins, 0); assert.equal(coins(malformed.account.id), COINS.start);
  db.prepare('update accounts set banned_until=? where id=?').run(Date.now() + 300000, host.account.id);
  assert.deepEqual((await api('GET', `invitation?code=${code}`)).body, { valid: false });
  assert.equal((await api('GET', 'me/invitation', host.token)).status, 401);
  const banned = await register(credentials(), code); assert.deepEqual(banned.welcome.items, REGISTRATION_GIFT);
  assert.equal(banned.welcome.coins, 0); assert.equal(coins(banned.account.id), COINS.start);
  db.prepare('update accounts set banned_until=0 where id=?').run(host.account.id);
  assert.equal(coins(host.account.id), coinsBeforeInvalid);
  pass('malformed or banned invitations preserve ordinary registration and give no inviter reward');

  const failureSnapshot = () => ({ accounts: store.count('accounts'), sessions: store.count('sessions'), bag: bag(host.account.id), coins: coins(host.account.id),
    referrals: Number(db.prepare('select count(*) n from invitation_referrals').get()!.n),
    gifts: Number(db.prepare('select count(*) n from registration_gifts').get()!.n) });
  const beforeFailure = failureSnapshot();
  db.exec("create trigger fail_http_gift before insert on registration_gifts begin select raise(abort,'fixture award failure'); end");
  const failure = await api('POST', 'register', undefined, { ...credentials(), invite: code }); assert.equal(failure.status, 500);
  db.exec('drop trigger fail_http_gift');
  assert.deepEqual(failureSnapshot(), beforeFailure);
  pass('HTTP late award failure rolls back account, session, referral, receipts and both coin awards');

  db.exec(`create trigger ignore_http_newcomer_coins before update of coins on accounts when new.id <> ${host.account.id}
    begin select raise(ignore); end`);
  const coinFailure = await api('POST', 'register', undefined, { ...credentials(), invite: code }); assert.equal(coinFailure.status, 500);
  db.exec('drop trigger ignore_http_newcomer_coins');
  assert.deepEqual(failureSnapshot(), beforeFailure);
  pass('HTTP incomplete newcomer coin credit also rolls back the already-granted inviter reward');

  writeFileSync(join(out, 'report.json'), JSON.stringify({ passed: true, checks, twoSocketMeasuredMs: measuredMs,
    limits: ['Production HTTP and real WebSockets on a disposable server; no browser UI or physical phone.',
      'The host eligibility was set to 601 seconds after a short real online-time measurement. No natural ten-minute claim.',
      'A SQLite trigger deliberately aborts one gift to verify rollback. No rewards or prices were mocked.'] }, null, 2));
  console.log(`${checks.length} HTTP/socket invitation checks passed; report ${join(out, 'report.json')}`);
} finally {
  for (const socket of sockets) await close(socket);
  child.kill(); await new Promise<void>(yes => { if (child.exitCode !== null || child.signalCode !== null) yes(); else child.once('exit', () => yes()); });
  db.close();
}
