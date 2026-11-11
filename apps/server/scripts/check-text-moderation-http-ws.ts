/** Real local main.ts, HTTP writes and authenticated game sockets; all identities and grants are isolated fixtures. */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import {
  CLUB_RULES, FARM_AREA, Interiors, RouteBook, encodeMove, makePopulation, packState,
  type InventoryContainer, type InventoryMessage, type InteriorsData, type NpcData, type ServerMsg,
} from '@cziu/shared';
import { Store } from '../src/store';

const root = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const dir = mkdtempSync(join(tmpdir(), 'cziu-text-moderation-'));
const evidence = resolve(root, 'output/text-moderation/http-ws', randomUUID());
const store = new Store(join(dir, 'test.db')), db = store.db;
db.exec('pragma busy_timeout=5000');
const admin = randomUUID(), cases: string[] = [], clients: Client[] = [];
const pause = (ms: number) => new Promise<void>(yes => setTimeout(yes, ms));
const port = await new Promise<number>((yes, no) => {
  const listener = createServer(); listener.once('error', no);
  listener.listen(0, '127.0.0.1', () => {
    const address = listener.address(); assert(address && typeof address !== 'string');
    listener.close(() => yes(address.port));
  });
});
let ready = false, serial = 0;
const child = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], {
  cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(port), BIND_HOST: '127.0.0.1', DB_FILE: join(dir, 'test.db'),
    LOG_DIR: join(dir, 'logs'), PHOTO_DIR: join(dir, 'photos'), BAND_MUSIC_DIR: join(dir, 'music'),
    STUDENT_ROSTER_FILE: join(dir, 'absent-roster.json'), ADMIN_TOKEN: admin, WEATHER: 'off' },
});
child.stdout.on('data', data => { if (String(data).includes('[server] ')) ready = true; });
child.stderr.on('data', () => {}); // Never persist raw process output or credentials.
const until = async (label: string, predicate: () => boolean, timeout = 12000) => {
  const end = Date.now() + timeout;
  while (!predicate() && Date.now() < end && child.exitCode === null) await pause(20);
  assert(predicate(), label);
};
type ErrorBody = { error?: string };
type Registration = { token: string; account: { id: number; user: string; name: string; gender: string }; welcome?: unknown };
type ApiReply<T> = { status: number; body: T };
const api = async <T = ErrorBody>(method: string, route: string, token?: string, body?: unknown): Promise<ApiReply<T>> => {
  const response = await fetch(`http://127.0.0.1:${port}/campus/api/${route}`, {
    method, signal: AbortSignal.timeout(12000),
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() as T };
};
const ok = <T>(reply: ApiReply<T>, label: string) => { assert.equal(reply.status, 200, label); return reply.body; };
const rejected = (reply: ApiReply<ErrorBody>, pattern: RegExp, label: string) => {
  assert.equal(reply.status, 400, label); assert.match(reply.body.error ?? '', pattern, label);
};
const count = (table: string) => Number(db.prepare(`select count(*) n from ${table}`).get()!.n);
const ownCount = (table: string, acct: number) => Number(db.prepare(`select count(*) n from ${table} where acct=?`).get(acct)!.n);
const assets = (acct: number) => db.prepare('select coins,bag,inventory_stacks,inventory_order,inventory_revision from accounts where id=?').get(acct);
const fixture = (name: string, student = true, user = `textqa_${++serial}`, pass = randomUUID()) => {
  const result = store.register(user, pass, name, ''); assert(typeof result !== 'string', 'fixture registration failed');
  if (student) db.prepare("update accounts set role='student',rep=100,credit=80 where id=?").run(result.account.id);
  return { token: result.token, account: { id: result.account.id, user, name, gender: 'undisclosed' }, pass };
};
const pass = (label: string) => { cases.push(label); console.log('PASS ' + label); };
const rid = () => `textqa_${++serial}`;
const campus = resolve(root, 'apps/client/public/campus');
const interiors = new Interiors(JSON.parse(readFileSync(join(campus, 'interiors.json'), 'utf8')) as InteriorsData);
const npc = makePopulation(new RouteBook(JSON.parse(readFileSync(join(campus, 'npc.json'), 'utf8')) as NpcData))[0];
assert(npc, 'NPC fixture requires the actual population data');

class Client {
  ws!: WebSocket; events: ServerMsg[] = []; id = 0; x = 0; y = 0;
  constructor(readonly registration?: Registration) {}
  async open(position: Record<string, unknown> = {}) {
    clients.push(this); this.ws = new WebSocket(`ws://127.0.0.1:${port}/campus/ws`);
    this.ws.on('message', (data, binary) => {
      if (binary) return;
      const message = JSON.parse(String(data)) as ServerMsg; this.events.push(message);
      if (message.t === 'welcome') this.id = message.me.id;
      if (message.t === 'welcome' || message.t === 'fix' || message.t === 'warp' || message.t === 'level') {
        this.x = message.x; this.y = message.y;
      }
    });
    await new Promise<void>((yes, no) => { this.ws.once('open', yes); this.ws.once('error', no); });
    this.send({ t: 'hello', token: this.registration?.token, line: 1, ...position });
    await this.wait(message => message.t === 'welcome');
    if (this.registration) await this.wait(message => message.t === 'self' && message.s?.acct === this.registration!.account.id);
    return this;
  }
  send(message: unknown) { this.ws.send(JSON.stringify(message)); }
  async wait(predicate: (message: ServerMsg) => boolean, from = 0): Promise<ServerMsg> {
    await until('expected WS response: ' + this.events.slice(from).map(message => message.t).slice(-8).join(','),
      () => this.events.slice(from).some(predicate));
    return this.events.slice(from).find(predicate)!;
  }
  async toast(message: unknown) {
    const from = this.events.length; this.send(message);
    const response = await this.wait(m => m.t === 'toast' || m.t === 'sys', from);
    assert(response.t === 'toast' || response.t === 'sys'); return response.text;
  }
  async inventory(fields: Record<string, unknown>): Promise<InventoryMessage> {
    const from = this.events.length, request = { t: 'inventory', rid: rid(), ...fields }; this.send(request);
    return await this.wait(m => m.t === 'inventory' && m.rid === request.rid, from) as InventoryMessage;
  }
  async farm(op: string, fields: Record<string, unknown> = {}) {
    await pause(550); const from = this.events.length; this.send({ t: 'farm', op, rid: rid(), ...fields });
    return this.wait(m => m.t === 'farm', from);
  }
  async walk(x: number, y: number) {
    const from = this.events.length;
    for (let step = 0; step < 120 && Math.hypot(x - this.x, y - this.y) > .02; step++) {
      const dx = x - this.x, dy = y - this.y, distance = Math.hypot(dx, dy), length = Math.min(.25, distance);
      this.x += dx / distance * length; this.y += dy / distance * length;
      this.ws.send(encodeMove(this.x, this.y, packState(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 2 : 1 : dy >= 0 ? 0 : 3, true, false)));
      await pause(85);
    }
    assert(Math.hypot(x - this.x, y - this.y) < .05, 'binary walk did not reach chest');
    assert(!this.events.slice(from).some(m => m.t === 'fix'), 'binary walk collided');
  }
  async close() {
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) return;
    await new Promise<void>(yes => {
      const timeout = setTimeout(() => { this.ws.terminate(); yes(); }, 2000);
      this.ws.once('close', () => { clearTimeout(timeout); yes(); }); this.ws.close();
    });
  }
}

const limitations = [
  'Local production main.ts HTTP/WS only; no production deployment, browser or physical phone verification.',
  'Student roles, balances and farm clearing are synthetic fixtures in a temporary SQLite database.',
  'Student verification uses an absent roster and fictional identities; no real student roster is read.',
  'Only the summary is retained; database, sessions, uploaded fixtures and raw logs are removed.',
];
try {
  await until('isolated main.ts did not become ready', () => ready, 18000);

  const inviter = fixture('邀请验证');
  db.prepare('update accounts set lifetime_online_sec=601 where id=?').run(inviter.account.id);
  const invitation = ok(await api<{ code: string }>('POST', 'me/invitation', inviter.token), 'create fixture invitation');
  assert(invitation.code, 'fixture invitation is not eligible');
  const registrationBefore = { accounts: count('accounts'), sessions: count('sessions'), gifts: count('registration_gifts'),
    referrals: count('invitation_referrals'), inviter: assets(inviter.account.id) };
  rejected(await api('POST', 'register', undefined, { user: 'blocked_name_qa', pass: randomUUID(), name: '傻逼', invite: invitation.code }),
    /名字用不了/, 'bad registration nickname');
  rejected(await api('POST', 'register', undefined, { user: 'fuck', pass: randomUUID(), name: '普通昵称', invite: invitation.code }),
    /账号中有不合适/, 'bad registration account with a safe nickname');
  assert.deepEqual({ accounts: count('accounts'), sessions: count('sessions'), gifts: count('registration_gifts'),
    referrals: count('invitation_referrals'), inviter: assets(inviter.account.id) }, registrationBefore);
  const normal = ok(await api<Registration>('POST', 'register', undefined, {
    user: 'assignment', pass: randomUUID(), name: '普通同学', gender: 'undisclosed',
  }), 'ordinary English account must register');
  assert.equal(normal.account.user, 'assignment');
  const latin = ok(await api<Registration>('POST', 'register', undefined, {
    user: 'Scunthorpe', pass: randomUUID(), name: '英文同学', gender: 'undisclosed',
  }), 'English substring must register');
  assert.equal(latin.account.user, 'Scunthorpe');
  const legacy = fixture('旧账号', false, 'fuck');
  const login = ok(await api<Registration>('POST', 'login', undefined, { user: legacy.account.user, pass: legacy.pass }), 'legacy account login');
  assert.equal(login.account.user, 'fuck');
  pass('Registration rejects each unsafe field before accounts, sessions, gifts and inviter rewards; safe substrings and legacy login work');

  const profileBefore = db.prepare('select name,gender from accounts where id=?').get(normal.account.id);
  for (const name of ['傻逼', 'ＦＵＣＫ', 'f\u200du\u200bc\u2060k']) {
    rejected(await api('PUT', 'me/name', normal.token, { name }), /名字用不了/, 'HTTP rename rejects unsafe name');
    rejected(await api('PUT', 'me/profile', normal.token, { name, gender: 'female' }), /敏感|不合适/, 'profile rejects unsafe name');
    assert.deepEqual(db.prepare('select name,gender from accounts where id=?').get(normal.account.id), profileBefore);
  }
  ok(await api('PUT', 'me/name', normal.token, { name: '装傻逼真' }), 'ordinary Chinese substring rename');
  const sender = await new Client(normal).open({ x: 543, y: 509.5 });
  const receiver = await new Client(latin).open({ x: 543, y: 509.5 });
  assert.equal((await sender.toast({ t: 'name', name: '傻逼' })).includes('名字用不了'), true);
  assert.equal(db.prepare('select name from accounts where id=?').get(normal.account.id)!.name, '装傻逼真');
  const guest = await new Client().open({ name: '傻逼', x: 543, y: 509.5 });
  const guestWelcome = guest.events.find(m => m.t === 'welcome'); assert(guestWelcome?.t === 'welcome');
  assert.notEqual(guestWelcome.me.name, '傻逼'); await guest.close();
  pass('HTTP profile and WS naming reject unsafe text without changing profiles; ordinary Chinese words and guest fallback stay safe');

  for (const scope of ['near', 'line', 'dm'] as const) {
    const from = receiver.events.length, ownFrom = sender.events.length;
    sender.send({ t: 'chat', scope, text: '傻逼，ＦＵＣＫ!', ...(scope === 'dm' ? { to: receiver.id } : {}) });
    const message = await receiver.wait(m => m.t === 'chat' && m.id === sender.id && m.scope === scope, from);
    assert(message.t === 'chat'); assert.equal(message.text, '**，****!');
    const echo = await sender.wait(m => m.t === 'chat' && m.id === sender.id && m.scope === scope, ownFrom);
    assert(echo.t === 'chat'); assert.equal(echo.text, '**，****!');
  }
  const safeChat = [
    '妈妈的书，装傻逼真，去死海看看', '体操你会吗，护士讲解肺炎知识',
    'class assignment shitake Scunthorpe', '傻。逼', '傻\r\n逼', '傻\u2028逼',
  ];
  for (const text of safeChat) {
    await pause(1550); const from = receiver.events.length;
    sender.send({ t: 'chat', scope: 'near', text });
    const message = await receiver.wait(m => m.t === 'chat' && m.id === sender.id, from);
    assert(message.t === 'chat'); assert.equal(message.text, text.replace(/\r\n?/g, '\n').replace(/[\n\t\u2028\u2029]/gu, ' '));
  }
  const chatLogs = readdirSync(join(dir, 'logs')).filter(name => name.startsWith('chat-'))
    .map(name => readFileSync(join(dir, 'logs', name), 'utf8')).join('\n');
  assert(!chatLogs.includes('傻逼，ＦＵＣＫ!'), 'raw unsafe chat was persisted');
  assert(chatLogs.includes('**，****!'), 'masked chat is missing from logs');
  assert(chatLogs.includes('妈妈的书，装傻逼真，去死海看看'), 'safe Chinese chat did not reach logs');
  pass('Near, line and DM chat mask both recipients and logs; punctuation, CRLF, Unicode separators and safe substrings survive actual WS inputs');

  const feedbackBefore = count('feedback');
  rejected(await api('POST', 'feedback', normal.token, { kind: 'idea', text: '傻逼', contact: '普通联系' }), /反馈内容中有不合适/, 'feedback text');
  rejected(await api('POST', 'feedback', normal.token, { kind: 'idea', text: '普通建议', contact: 'FUCK' }), /联系方式中有不合适/, 'feedback contact');
  assert.equal(count('feedback'), feedbackBefore);
  ok(await api('POST', 'feedback', normal.token, { kind: 'idea', text: '傻', contact: '逼' }), 'separate feedback fields');
  ok(await api('POST', 'feedback', normal.token, { kind: 'idea', text: '傻\r\n逼，学习Java编程，妈妈的书', contact: 'brave student' }), 'ordinary feedback');
  assert.equal(count('feedback'), feedbackBefore + 2);
  const feedback = db.prepare('select text,contact from feedback order by id desc limit 2').all();
  assert.equal(feedback[0].text, '傻\n逼，学习Java编程，妈妈的书'); assert.equal(feedback[1].text, '傻'); assert.equal(feedback[1].contact, '逼');
  pass('Feedback rejects unsafe text/contact without inserts; separate fields and safe multiline suggestions are not joined');

  const student = fixture('身份验证', false);
  rejected(await api('POST', 'me/student', student.token, { name: 'Fuck', sid: 'TESTQA123', school: '傻逼', manualReview: true }),
    /学院信息中有不合适/, 'student school description');
  assert.equal(ownCount('students', student.account.id), 0);
  assert.equal(db.prepare('select role from accounts where id=?').get(student.account.id)!.role, 'player');
  ok(await api('POST', 'me/student', student.token, { name: 'Fuck', sid: 'TESTQA123', school: '护理课学院', manualReview: true }), 'fictional manual student request');
  const identity = db.prepare('select real_name,sid,school,status from students where acct=?').get(student.account.id)!;
  assert.equal(identity.real_name, 'Fuck'); assert.equal(identity.sid, 'TESTQA123'); assert.equal(identity.school, '护理课学院'); assert.equal(identity.status, 'pending');
  assert.equal(db.prepare('select role from accounts where id=?').get(student.account.id)!.role, 'player');
  pass('Student school text is rejected before application writes; fictional legal identity fields remain exact and no roster or automatic role grant is used');

  const captain = fixture('乐队队长'), member = fixture('乐队队员');
  rejected(await api('POST', 'band/action', captain.token, { op: 'applyCaptain', note: '傻逼' }), /有效的申请说明|不合适/, 'captain note');
  assert.equal(ownCount('band_applications', captain.account.id), 0);
  ok(await api('POST', 'band/action', captain.token, { op: 'applyCaptain', note: '傻\r\n逼，学习Java编程' }), 'safe captain note');
  assert.equal(db.prepare('select note from band_applications where acct=?').get(captain.account.id)!.note, '傻\n逼，学习Java编程');
  ok(await api('PUT', 'admin/band', admin, { acct: captain.account.id, ok: true, reason: '' }), 'approve fixture captain');
  rejected(await api('POST', 'band/action', member.token, { op: 'join', note: 'ＦＵＣＫ' }), /有效的申请说明|不合适/, 'member note');
  assert.equal(ownCount('band_applications', member.account.id), 0);
  ok(await api('POST', 'band/action', member.token, { op: 'join', note: '装傻逼真，鼓点稳定' }), 'safe member note');
  rejected(await api('POST', 'band/action', captain.token, { op: 'review', acct: member.account.id, ok: true, reason: '傻逼' }),
    /审核说明中有不合适/, 'captain review reason');
  assert.equal(db.prepare('select status,reason from band_applications where acct=?').get(member.account.id)!.status, 'pending');
  assert.equal(ownCount('band_members', member.account.id), 0);
  ok(await api('POST', 'band/action', captain.token, { op: 'review', acct: member.account.id, ok: true, reason: '傻。逼，欢迎加入' }), 'safe review reason');
  assert.equal(db.prepare('select reason from band_applications where acct=?').get(member.account.id)!.reason, '傻。逼，欢迎加入');
  pass('Captain/member application notes and player review reasons reject unsafe text before applications or membership mutate; safe sentence boundaries persist');

  const mp3 = join(dir, 'fixture.mp3');
  execFileSync(process.env.FFMPEG ?? 'ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:a', 'libmp3lame', mp3], { windowsHide: true });
  const upload = async (title: string) => {
    const response = await fetch(`http://127.0.0.1:${port}/campus/api/band/tracks`, {
      method: 'POST', signal: AbortSignal.timeout(18000), headers: { authorization: `Bearer ${captain.token}`,
        'content-type': 'audio/mpeg', 'x-track-title': encodeURIComponent(title) }, body: new Uint8Array(readFileSync(mp3)),
    });
    return { status: response.status, body: await response.json() as ErrorBody };
  };
  const filesBefore = readdirSync(join(dir, 'music'));
  rejected(await upload('ＦＵＣＫ'), /曲目名称中有不合适/, 'unsafe upload title');
  assert.equal(count('band_tracks'), 0); assert.deepEqual(readdirSync(join(dir, 'music')), filesBefore);
  ok(await upload('傻\r\n逼，学习Java'), 'safe MP3 upload title');
  const track = db.prepare('select id,title from band_tracks').get()!;
  assert.equal(track.title, '傻\n逼，学习Java'); assert.equal(readdirSync(join(dir, 'music')).filter(name => name.endsWith('.upload')).length, 0);
  const commentRoute = `band/tracks/${String(track.id)}/feedback`;
  rejected(await api('POST', commentRoute, normal.token, { op: 'comment', text: '傻逼' }), /不合适/, 'band comment');
  assert.equal(count('band_comments'), 0);
  for (const text of ['傻<逼', '傻\u0000逼', '傻。逼', '傻\r\n逼', '妈妈的书，装傻逼真，assignment shitake Scunthorpe']) {
    ok(await api('POST', commentRoute, normal.token, { op: 'comment', text }), 'safe actual band comment');
  }
  assert.equal(count('band_comments'), 5);
  const bandText = db.prepare('select text from band_comments order by id').all().map(row => row.text);
  assert.deepEqual(bandText, ['傻 逼', '傻 逼', '傻。逼', '傻\n逼', '妈妈的书，装傻逼真，assignment shitake Scunthorpe']);
  pass('MP3 titles reject before file processing; song comments reject before inserts and preserve angle/control/line boundaries and ordinary substrings');

  const adopter = fixture('动物志愿者');
  const adoptionSocket = await new Client(adopter).open({ x: 599.3, y: 448 });
  assert(Math.hypot(adoptionSocket.x - 599.3, adoptionSocket.y - 448) < .5, 'rescue station precondition');
  const animalFields = { species: 'cat', coat: 'orange', collar: 'none', persona: 'friendly', zone: 'station',
    photo: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==' };
  const animalBefore = { animals: count('animals'), photos: count('photos'), proposals: count('proposals'), votes: count('votes') };
  rejected(await api('POST', 'animals', adopter.token, { ...animalFields, name: '傻逼', intro: '普通简介' }), /名字用不了|敏感/, 'animal registered name');
  assert.deepEqual({ animals: count('animals'), photos: count('photos'), proposals: count('proposals'), votes: count('votes') }, animalBefore);
  const animal = ok(await api<{ id: number; name: string; intro: string }>('POST', 'animals', adopter.token,
    { ...animalFields, name: '验证橘猫', intro: '傻逼。妈妈的书' }), 'animal masked intro');
  assert.equal(animal.intro, '**。妈妈的书');
  assert.equal(db.prepare('select intro from animals where id=?').get(animal.id)!.intro, '**。妈妈的书');
  const proposalBefore = { proposals: count('proposals'), votes: count('votes') };
  rejected(await api('POST', `animals/${animal.id}/proposals`, adopter.token, { field: 'name', text: 'ＦＵＣＫ' }), /名字用不了|敏感/, 'animal proposed name');
  assert.deepEqual({ proposals: count('proposals'), votes: count('votes') }, proposalBefore);
  ok(await api('POST', `animals/${animal.id}/proposals`, adopter.token, { field: 'name', text: '装傻逼真' }), 'safe animal proposed name');
  ok(await api('POST', `animals/${animal.id}/proposals`, adopter.token, { field: 'intro', text: 'ＦＵＣＫ! 傻。逼' }), 'masked intro proposal');
  assert.equal(db.prepare("select text from proposals where animal=? and field='intro' order by id desc limit 1").get(animal.id)!.text, '****! 傻。逼');
  for (const [text, expected] of [['傻逼，FUCK!', '**，****!'], ['妈妈的书，装傻逼真', '妈妈的书，装傻逼真'], ['傻\r\n逼', '傻\n逼']]) {
    ok(await api('POST', `animals/${animal.id}/comments`, adopter.token, { text }), 'animal comment');
    assert.equal(db.prepare('select text from comments where animal=? order by id desc limit 1').get(animal.id)!.text, expected);
  }
  ok(await api('POST', `animals/${animal.id}/reports`, adopter.token, { kind: 'other', text: 'FUCK! 请核查' }), 'masked animal report');
  assert.equal(db.prepare('select text from reports where animal=?').get(animal.id)!.text, '****! 请核查');
  const animalDetail = ok(await api<{ a: { intro: string }; comments: { text: string }[] }>('GET', `animals/${animal.id}`), 'public animal detail');
  assert.equal(animalDetail.a.intro, '****! 傻。逼'); assert(animalDetail.comments.some(row => row.text === '**，****!'));
  pass('Animal names reject before animal/photo/proposal/vote writes; intro, comments and reports mask stored and public text while normal boundaries stay intact');

  const reviewer = fixture('食堂评价'), secondReviewer = fixture('普通评价');
  const canteen = interiors.get('canteen1')!, floor = canteen.floor(1), door = canteen.plan.doors[0];
  const indoor = floor.nearestFree(door.ix, door.iy, .3, 40); assert(indoor, 'canteen floor fixture');
  const reviewSocket = await new Client(reviewer).open({ b: 'canteen1', f: 1, ...indoor });
  const reviewLevel = reviewSocket.events.find(m => m.t === 'level'); assert(reviewLevel?.t === 'level');
  assert.equal(reviewLevel.b, 'canteen1'); assert.equal(reviewLevel.f, 1);
  await new Client(secondReviewer).open({ b: 'canteen1', f: 1, ...indoor });
  const shop = ok(await api<{ id: number }>('POST', 'admin/canteen/shops', admin, { place: 'canteen1', floor: 1, name: '验证饭堂', note: '一楼窗口' }), 'create isolated shop');
  const request = ok(await api<{ id: number }>('POST', 'canteen/requests', reviewer.token,
    { place: 'canteen1', floor: 1, name: '傻逼饭堂', note: 'FUCK!' }), 'masked canteen suggestion');
  const suggestion = db.prepare('select name,note from canteen_requests where id=?').get(request.id)!;
  assert.equal(suggestion.name, '**饭堂'); assert.equal(suggestion.note, '****!');
  const requests = ok(await api<{ id: number; name: string; note: string }[]>('GET', 'canteen/requests', reviewer.token), 'own shop suggestions');
  assert.equal(requests.find(row => row.id === request.id)!.name, '**饭堂'); assert.equal(requests.find(row => row.id === request.id)!.note, '****!');
  ok(await api('POST', 'canteen/requests', reviewer.token, { place: 'canteen1', floor: 1, name: '妈妈的备菜摊', note: '装傻逼真，傻。逼' }), 'safe canteen suggestion');
  ok(await api('POST', `canteen/shops/${shop.id}`, reviewer.token, { stars: 4, text: '傻逼，FUCK!' }), 'masked canteen review');
  ok(await api('POST', `canteen/shops/${shop.id}`, secondReviewer.token, { stars: 5, text: '妈妈的书，装傻逼真，assignment' }), 'safe canteen review');
  const reviews = ok(await api<{ reviews: { text: string }[] }>('GET', `canteen/shops/${shop.id}`), 'public shop reviews').reviews;
  assert(reviews.some(row => row.text === '**，****!')); assert(reviews.some(row => row.text === '妈妈的书，装傻逼真，assignment'));
  assert.equal(db.prepare('select text from canteen_reviews where acct=?').get(reviewer.account.id)!.text, '**，****!');
  pass('Canteen suggestions and reviews mask both durable values and actual responses; legitimate indoor positions, roles and ordinary text satisfy preconditions');

  const clubOwner = fixture('社团社长'), clubMember = fixture('社团成员');
  const clubSocket = await new Client(clubOwner).open({ x: 543, y: 509.5 });
  assert(Math.hypot(clubSocket.x - 543, clubSocket.y - 508) < CLUB_RULES.near, 'club proximity precondition');
  const clubBefore = count('clubs');
  assert.match(await clubSocket.toast({ t: 'stall', op: 'apply', id: 'club01', name: '傻逼社', note: '普通说明' }), /社团名称里有不合适/);
  assert.match(await clubSocket.toast({ t: 'stall', op: 'apply', id: 'club01', name: '普通验证社', note: '傻逼' }), /申请说明里有不合适/);
  assert.equal(count('clubs'), clubBefore);
  assert.match(await clubSocket.toast({ t: 'stall', op: 'apply', id: 'club01', name: '普通验证社', note: '傻\r\n逼，护理课' }), /申请交上去了/);
  const club = db.prepare('select id from clubs where acct=?').get(clubOwner.account.id)!;
  ok(await api('PUT', `admin/clubs/${String(club.id)}`, admin, { ok: true, note: '' }), 'approve isolated club');
  await pause(CLUB_RULES.editMs + 50);
  const clubSnapshot = () => ({ row: db.prepare('select name,color,motto,intro,activity,bubble,recruit from clubs where id=?').get(club.id),
    standins: db.prepare('select acct,pos from club_standins where club=? order by pos').all(club.id) });
  const beforeEdits = clubSnapshot();
  for (const field of ['name', 'motto', 'intro', 'activity', 'bubble']) {
    assert.match(await clubSocket.toast({ t: 'stall', op: 'edit', color: 3, standins: [clubOwner.account.id], [field]: '傻逼' }), /不合适/);
    assert.deepEqual(clubSnapshot(), beforeEdits, 'invalid club field partially saved another valid field');
  }
  for (const hidden of ['\u00ad', '\u034f', '\u200b', '\u200c', '\u200d', '\u2060', '\ufeff']) {
    assert.match(await clubSocket.toast({ t: 'stall', op: 'edit', bubble: `傻${hidden}逼`, color: 3 }), /不合适/);
    assert.deepEqual(clubSnapshot(), beforeEdits, 'hidden joiner bubble partially saved');
  }
  assert.match(await clubSocket.toast({ t: 'stall', op: 'edit', bubble: '欢'.repeat(30) }), /24/, 'overlength bubble must remain a length rejection');
  assert.deepEqual(clubSnapshot(), beforeEdits);
  for (const [text, expected] of [['傻<逼', '傻 逼'], ['傻\u0000逼', '傻 逼'], ['傻。逼', '傻。逼']]) {
    assert.match(await clubSocket.toast({ t: 'stall', op: 'edit', bubble: text, motto: '妈妈的书', intro: '傻\r\n逼', activity: '学习Java编程' }), /保存了/);
    const row = clubSnapshot().row!; assert.equal(row.bubble, expected); assert.equal(row.intro, '傻\n逼');
    if (text !== '傻。逼') await pause(CLUB_RULES.editMs + 50);
  }
  const memberSocket = await new Client(clubMember).open({ x: 543, y: 509.5 });
  assert.match(await memberSocket.toast({ t: 'stall', op: 'join', id: 'club01', note: '傻逼' }), /留言里有不合适/);
  assert.equal(ownCount('club_members', clubMember.account.id), 0);
  assert.match(await memberSocket.toast({ t: 'stall', op: 'join', id: 'club01', note: '装傻逼真，傻\r\n逼' }), /申请加入/);
  assert.equal(db.prepare('select note from club_members where acct=?').get(clubMember.account.id)!.note, '装傻逼真，傻\n逼');
  pass('Club names, application notes, all editable fields and joining notes reject without partial saves; three real bubble separator edits and multiline text pass after genuine cooldowns');

  const farmer = fixture('储物验证');
  const farmSocket = await new Client(farmer).open({ ...FARM_AREA.gate });
  await farmSocket.farm('claim'); assert(db.prepare('select 1 from farm_accounts where acct=?').get(farmer.account.id), 'real farm claim failed');
  const bag = JSON.parse(String(db.prepare('select bag from accounts where id=?').get(farmer.account.id)!.bag)); bag.farm_chest = 1;
  db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(bag), farmer.account.id);
  await farmSocket.inventory({ op: 'state' });
  for (const table of ['farm_debris', 'farm_plots']) db.prepare(`delete from ${table} where owner=?`).run(farmer.account.id);
  await farmSocket.farm('enter'); await farmSocket.wait(m => m.t === 'warp' && m.y === FARM_AREA.arrival.y);
  await farmSocket.walk(231, 206.5); await farmSocket.farm('facility-place', { kind: 'chest', c: 51, r: 47 });
  const chestRow = db.prepare("select id from farm_facilities where owner=? and kind='chest'").get(farmer.account.id); assert(chestRow, 'real chest placement failed');
  const container: InventoryContainer = { kind: 'chest', id: String(chestRow.id), c: 51, r: 47, space: 'field' };
  const state = await farmSocket.inventory({ op: 'state', containers: [container] }); assert(state.accepted, state.reason); assert.equal(state.containers.length, 1);
  const chestSnapshot = () => ({ row: db.prepare('select name,chest_color,storage_revision,slots from farm_facilities where owner=? and id=?').get(farmer.account.id, chestRow.id),
    assets: assets(farmer.account.id), farmRevision: db.prepare('select revision from farm_accounts where acct=?').get(farmer.account.id) });
  const beforeStyle = chestSnapshot(), badStyleRid = rid();
  const deniedStyle = await farmSocket.inventory({ op: 'chest-style', rid: badStyleRid, container, revision: state.containers[0].revision, color: 'teal', name: '傻逼' });
  assert.equal(deniedStyle.accepted, false); assert.match(deniedStyle.reason ?? '', /不合适|敏感/);
  assert.deepEqual(chestSnapshot(), beforeStyle); assert(!db.prepare('select 1 from inventory_receipts where owner=? and rid=?').get(farmer.account.id, badStyleRid));
  const styled = await farmSocket.inventory({ op: 'chest-style', rid: badStyleRid, container, revision: state.containers[0].revision, color: 'teal', name: '妈妈的菜箱' });
  assert(styled.accepted, styled.reason); assert.equal(styled.containers[0].name, '妈妈的菜箱'); assert.equal(styled.containers[0].color, 'teal');
  const resetStyle = await farmSocket.inventory({ op: 'chest-style', container, revision: styled.containers[0].revision, color: 'natural', name: '' });
  assert(resetStyle.accepted, resetStyle.reason); assert.equal(resetStyle.containers[0].name, '');
  const beforeLegacy = chestSnapshot(), badFarmRid = rid();
  for (let attempt = 0; attempt < 2; attempt++) {
    await pause(550);
    assert.match(await farmSocket.toast({ t: 'farm', op: 'chest-rename', rid: badFarmRid, c: 51, r: 47, name: '傻逼' }), /不合适|敏感/);
    assert.deepEqual(chestSnapshot(), beforeLegacy);
    assert(!db.prepare('select 1 from farm_requests where acct=? and rid=?').get(farmer.account.id, badFarmRid));
  }
  await pause(550); assert.match(await farmSocket.toast({ t: 'farm', op: 'chest-rename', rid: badFarmRid, c: 51, r: 47, name: '装傻逼真' }), /箱名已保存/);
  assert.equal(chestSnapshot().row!.name, '装傻逼真'); assert(db.prepare('select 1 from farm_requests where acct=? and rid=?').get(farmer.account.id, badFarmRid));
  await pause(550); assert.match(await farmSocket.toast({ t: 'farm', op: 'chest-rename', rid: rid(), c: 51, r: 47, name: '' }), /恢复默认/);
  assert.equal(chestSnapshot().row!.name, '');
  pass('Real claimed farm, binary walking and placed chest exercise both rename paths: unsafe names preserve colors, slots, balance and revisions with no receipt; safe/empty names and reused rejected IDs work');

  sender.send({ t: 'explore', progress: { met: { [npc.id]: '傻逼', 99999999: 'FUCK' }, seen: {}, v: {} } });
  await until('authoritative NPC exploration did not persist', () => {
    const progress = JSON.parse(String(db.prepare('select exploration from accounts where id=?').get(normal.account.id)!.exploration));
    return Object.hasOwn(progress.met ?? {}, String(npc.id));
  });
  const exploration = JSON.parse(String(db.prepare('select exploration from accounts where id=?').get(normal.account.id)!.exploration));
  assert.equal(exploration.met[String(npc.id)], `${npc.name} · ${npc.tag}`); assert(!Object.hasOwn(exploration.met, '99999999'));
  pass('Exploration replaces a malicious client NPC label with the actual server population name and ignores unknown IDs');

  mkdirSync(evidence, { recursive: true });
  writeFileSync(join(evidence, 'report.json'), JSON.stringify({ passed: true, groups: cases.length, cases,
    runtime: { node: process.versions.node, icu: process.versions.icu, unicode: process.versions.unicode, platform: process.platform },
    limitations }, null, 2) + '\n', 'utf8');
  console.log(`${cases.length} real HTTP/WS moderation groups passed`);
  console.log('Summary: ' + join(evidence, 'report.json'));
} catch (error) {
  mkdirSync(evidence, { recursive: true });
  writeFileSync(join(evidence, 'failure.json'), JSON.stringify({ passed: false, cases, error: String(error), serverExit: child.exitCode, limitations }, null, 2) + '\n', 'utf8');
  throw error;
} finally {
  for (const client of clients) await client.close();
  child.kill(); await new Promise<void>(yes => { if (child.exitCode !== null || child.signalCode !== null) yes(); else child.once('exit', () => yes()); });
  db.close();
  const target = resolve(dir); assert(target.startsWith(resolve(tmpdir()) + sep) && basename(target).startsWith('cziu-text-moderation-'));
  rmSync(target, { recursive: true, maxRetries: 20, retryDelay: 100 });
}
