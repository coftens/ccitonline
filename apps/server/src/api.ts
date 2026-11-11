/**
 * HTTP side of the game server, under /campus/api (and the admin page at /campus/admin):
 *
 *   GET  health · metrics (Prometheus text) · notices · intros
 *   POST feedback · client-error · register · login · logout
 *   GET  me · following      PUT me/stamps      POST me/follow
 *   admin (Authorization: Bearer <ADMIN_TOKEN>): notices CRUD, intros, feedback, stats, broadcast;
 *   overview, players, accounts, chat log … in api-admin.ts; the batch-8 queues in api-play.ts; 社团 in api-clubs.ts
 */
import { appendFileSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import type { Account, Store } from './store';
import { NET, isGender } from '@cziu/shared';
import type { AnimalRec } from '@cziu/shared';
import type { Game, Pos } from './game';
import { handlePlay } from './api-play';
import { handleAdmin } from './api-admin';
import { handleClubs } from './api-clubs';
import type { StallResult, Stalls } from './stalls';
import type { Band } from './band';
import { handleBand } from './api-band';
import { withTextBoundaries } from './playerText';

/** A player in the game right now, for the admin page. */
export interface OnlinePlayer {
  id: number;
  name: string;
  acct: number | null;
  user: string | null;
  role: string;
  line: number;
  x: number;
  y: number;
  /** nearest place / building + floor */
  place: string;
  ip: string;
  since: number;
  bike: boolean;
}

export interface ApiContext {
  band?: Band;
  store: Store;
  adminToken: string;
  logDir: string;
  adminPage: string;
  /** live numbers for /health and /metrics */
  stats(): { online: number; lines: number[]; tickAvgMs: number; tickMaxMs: number; snapshotKBs: number; weather: string; weatherAt: number };
  /** a system line to every player */
  broadcast(text: string): void;
  /** an account changed its name / logged in elsewhere: refresh the live player */
  renamed(acct: Account): void;
  /** account ids of players online right now → their line */
  onlineAccounts(): Map<number, number>;
  cleanName(s: unknown): string | null;
  randomTitle(): string;
  // 第八批
  game: Game;
  /** bad words masked with * */
  cleanText(s: string): string;
  /** where an account's live player is (null = not in the game) */
  playerPos(acct: number): Pos | null;
  /** an account's numbers changed: push them to its live player (and its name card to the others) */
  selfChanged(acct: number, toast?: string): void;
  /** animal records changed / went away: tell everyone */
  animalsChanged(changed: (AnimalRec | null)[], gone?: number[]): void;
  /** label ids (valid passport stamps) */
  labelIds: Set<string>;
  // 第九批 #12 社团展位
  stalls: Stalls;
  /** push what an admin decision changed (stalls, own clubs, name cards, a line to the applicant) */
  clubsChanged(r: StallResult): void;
  // 后台
  online(): OnlinePlayer[];
  /** disconnect (no auto-reconnect) by player id or account; how many sockets were closed */
  kick(t: { pid?: number; acct?: number }, reason: string): number;
  /** a 【管理员】 line to one player / account; how many got it */
  tell(t: { pid?: number; acct?: number }, text: string): number;
}

export const counters = { http: 0, feedback: 0, clientErrors: 0, logins: 0, registers: 0 };
const started = Date.now();

/** Fixed-window limiter per key (ip + route). */
const hits = new Map<string, { n: number; reset: number }>();
export function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return false;
  }
  return ++h.n > max;
}

export function send(res: ServerResponse, code: number, body: unknown, type = 'application/json; charset=utf-8') {
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(data);
}

/** the parsed body of each request (the admin log reads it after the answer went out) */
const bodies = new WeakMap<IncomingMessage, Record<string, unknown>>();

export async function readJson(req: IncomingMessage, max = 16 * 1024): Promise<Record<string, unknown> | null> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > max) return null;
    chunks.push(c as Buffer);
  }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    bodies.set(req, v);
    return v;
  } catch {
    return null;
  }
}

export const str = (v: unknown, max: number) => (typeof v === 'string' ? [...withTextBoundaries(v)].slice(0, max).join('').trim() : '');
export const bearer = (req: IncomingMessage) => /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1] ?? '';
const pub = (a: Account) => ({ id: a.id, user: a.user, name: a.name, gender: a.gender, title: a.title, created: a.created, stamps: a.stamps });

export function isAdmin(req: IncomingMessage, token: string): boolean {
  const t = Buffer.from(bearer(req));
  const k = Buffer.from(token);
  return t.length === k.length && timingSafeEqual(t, k);
}

export function ipOf(req: IncomingMessage): string {
  return String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
}

export async function handleHttp(req: IncomingMessage, res: ServerResponse, ctx: ApiContext): Promise<void> {
  counters.http++;
  const url = new URL(req.url ?? '/', 'http://x');
  const path = url.pathname;
  const ip = ipOf(req);
  const m = req.method ?? 'GET';
  const { store } = ctx;

  if (path === '/campus/admin' || path === '/campus/admin/') return send(res, 200, ctx.adminPage, 'text/html; charset=utf-8');
  if (!path.startsWith('/campus/api/')) return send(res, 404, { error: 'not found' });
  const route = path.slice('/campus/api/'.length);
  if ((await handleBand(req, res, ctx, route, m)) !== false) return;

  // ---------------------------------------------------------------------------------- public
  if (m === 'GET' && route === 'health') {
    const s = ctx.stats();
    return send(res, 200, {
      ok: true, uptimeS: Math.round((Date.now() - started) / 1000), online: s.online, lines: s.lines,
      tick: { avgMs: +s.tickAvgMs.toFixed(2), maxMs: +s.tickMaxMs.toFixed(1) }, snapshotKBs: +s.snapshotKBs.toFixed(1),
      rssMB: Math.round(process.memoryUsage().rss / 1048576), weather: s.weather, weatherAgeS: s.weatherAt ? Math.round((Date.now() - s.weatherAt) / 1000) : null,
    });
  }
  if (m === 'GET' && route === 'metrics') {
    const s = ctx.stats();
    const mem = process.memoryUsage();
    const lines = [
      '# HELP cziu_online Players connected.', '# TYPE cziu_online gauge', `cziu_online ${s.online}`,
      ...s.lines.map((n, i) => `cziu_line_players{line="${i + 1}"} ${n}`),
      '# TYPE cziu_tick_ms gauge', `cziu_tick_ms{stat="avg"} ${s.tickAvgMs.toFixed(3)}`, `cziu_tick_ms{stat="max"} ${s.tickMaxMs.toFixed(3)}`,
      '# TYPE cziu_snapshot_kbs gauge', `cziu_snapshot_kbs ${s.snapshotKBs.toFixed(2)}`,
      '# TYPE cziu_rss_bytes gauge', `cziu_rss_bytes ${mem.rss}`, `cziu_heap_used_bytes ${mem.heapUsed}`,
      '# TYPE cziu_uptime_seconds counter', `cziu_uptime_seconds ${Math.round((Date.now() - started) / 1000)}`,
      '# TYPE cziu_http_requests_total counter', `cziu_http_requests_total ${counters.http}`,
      `cziu_feedback_total ${counters.feedback}`, `cziu_client_errors_total ${counters.clientErrors}`,
      `cziu_logins_total ${counters.logins}`, `cziu_registers_total ${counters.registers}`,
      `cziu_accounts ${store.count('accounts')}`,
    ];
    return send(res, 200, lines.join('\n') + '\n', 'text/plain; version=0.0.4');
  }
  if (m === 'GET' && route === 'invitation') return send(res, 200, ctx.game.invitations.preview(url.searchParams.get('code')));
  if (m === 'GET' && route === 'notices') return send(res, 200, store.notices().map(({ id, title, body, date }) => ({ id, title, body, date })));
  if (m === 'GET' && route === 'intros') return send(res, 200, store.intros());

  if (m === 'POST' && route === 'feedback') {
    if (limited(`fb:${ip}`, 5, 10 * 60_000)) return send(res, 429, { error: '提交太频繁了，过几分钟再试' });
    const b = await readJson(req);
    const text = str(b?.text, 500);
    if (!b || !text) return send(res, 400, { error: '写点内容再提交吧' });
    const contact = str(b.contact, 60);
    if (ctx.cleanText(text) !== text) return send(res, 400, { error: '反馈内容中有不合适的文字，请修改后再提交' });
    if (ctx.cleanText(contact) !== contact) return send(res, 400, { error: '联系方式中有不合适的文字，请修改后再提交' });
    const kind = ['bug', 'idea', 'art', 'report', 'other'].includes(String(b.kind)) ? String(b.kind) : 'other';
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const who = store.session(bearer(req));
    const id = store.addFeedback({ at: Date.now(), kind, text, contact, x: num(b.x), y: num(b.y), ip, ua: str(req.headers['user-agent'], 200) }, who?.id ?? null);
    counters.feedback++;
    return send(res, 200, { ok: true, id });
  }
  if (m === 'POST' && route === 'client-error') {
    if (limited(`err:${ip}`, 20, 10 * 60_000)) return send(res, 429, { error: 'too many' });
    const b = await readJson(req, 8 * 1024);
    if (!b) return send(res, 400, { error: 'bad body' });
    counters.clientErrors++;
    const d = new Date();
    const line = { at: d.toISOString(), ip, msg: str(b.msg, 300), src: str(b.src, 200), stack: str(b.stack, 1500), ua: str(req.headers['user-agent'], 200), fps: b.fps,
      build: str(b.build, 100), renderer: str(b.renderer, 20), detail: str(b.detail, 160), kind: typeof b.kind === 'string' && ['game', 'browser', 'unknown'].includes(b.kind) ? b.kind : 'unknown' };
    appendFileSync(join(ctx.logDir, `client-errors-${d.toISOString().slice(0, 10).replace(/-/g, '')}.log`), JSON.stringify(line) + '\n');
    return send(res, 200, { ok: true });
  }

  // ---------------------------------------------------------------------------------- accounts
  if (m === 'POST' && (route === 'register' || route === 'login')) {
    if (limited(`auth:${ip}`, 12, 10 * 60_000)) return send(res, 429, { error: '尝试太多次了，10 分钟后再来' });
    const b = await readJson(req);
    const user = str(b?.user, 20), pass = typeof b?.pass === 'string' ? b.pass : '';
    if (route === 'register') {
      if (ctx.cleanText(user) !== user) return send(res, 400, { error: '账号中有不合适的文字，请换一个' });
      const name = b?.name === undefined ? ctx.cleanName(user) : ctx.cleanName(b.name);
      if (!name) return send(res, 400, { error: '这个名字用不了，换一个吧' });
      const gender = b?.gender ?? 'undisclosed';
      if (!isGender(gender)) return send(res, 400, { error: '请选择有效的性别' });
      const r = ctx.game.invitations.register(store, user, pass, name, ctx.randomTitle(), gender, b?.invite);
      if (typeof r === 'string') return send(res, 400, { error: r });
      counters.registers++;
      if (r.inviterId !== null) ctx.selfChanged(r.inviterId, '邀请同学报到，谢礼已放入背包');
      return send(res, 200, { token: r.token, account: pub(r.account), welcome: r.welcome });
    }
    const r = store.login(user, pass);
    if (!r) return send(res, 401, { error: '账号或密码不对' });
    if (typeof r === 'string') return send(res, 403, { error: r });
    counters.logins++;
    return send(res, 200, { token: r.token, account: pub(r.account) });
  }
  if (route === 'logout' && m === 'POST') {
    store.logout(bearer(req));
    return send(res, 200, { ok: true });
  }
  if (route.startsWith('me')) {
    const acct = store.session(bearer(req));
    if (!acct) return send(res, 401, { error: '没有登录' });
    if (route === 'me/invitation' && (m === 'GET' || m === 'POST')) {
      const state = m === 'POST' ? ctx.game.invitations.generate(acct.id) : ctx.game.invitations.state(acct.id);
      return send(res, m === 'POST' && !state.eligible ? 403 : 200, state);
    }
    if (route === 'me/welcome' && m === 'GET') return send(res, 200, { welcome: ctx.game.invitations.welcome(acct.id) });
    if (route === 'me/welcome/seen' && m === 'POST') { ctx.game.invitations.seen(acct.id); return send(res, 200, { ok: true }); }
    if (m === 'GET' && route === 'me') return send(res, 200, { account: pub(acct), following: store.following(acct.id), self: ctx.game.state(acct.id) });
    if (m === 'PUT' && route === 'me/stamps') {
      const b = await readJson(req);
      const stamps = b?.stamps && typeof b.stamps === 'object' ? (b.stamps as Record<string, number>) : {};
      const r = store.mergeStamps(acct.id, stamps, ctx.labelIds);
      if (r.fresh) {
        const g = ctx.game.addRep(acct.id, 2 * r.fresh, 'stamp', `${r.fresh} 枚章`);
        ctx.selfChanged(acct.id, g ? `声望 +${g} · 盖章` : undefined);
      }
      return send(res, 200, { stamps: r.stamps });
    }
    if (m === 'POST' && route === 'me/follow') {
      const b = await readJson(req);
      const target = Number(b?.acct);
      if (!Number.isInteger(target) || target === acct.id) return send(res, 400, { error: '不能关注这个人' });
      store.follow(acct.id, target, b?.on !== false);
      return send(res, 200, { following: store.following(acct.id) });
    }
    if (m === 'PUT' && route === 'me/name') {
      const b = await readJson(req);
      const name = ctx.cleanName(b?.name);
      if (!name || !store.setName(acct.id, name)) return send(res, 400, { error: '这个名字用不了或已被占用' });
      ctx.renamed({ ...acct, name });
      return send(res, 200, { ok: true, name });
    }
    if (m === 'PUT' && route === 'me/profile') {
      const b = await readJson(req);
      if (typeof b?.name !== 'string' || !b.name.trim() || [...b.name.trim()].length > NET.NAME_MAX || /[\u0000-\u001f<>]/.test(b.name)) {
        return send(res, 400, { error: '昵称请填写 1–8 个字，不要包含换行或尖括号' });
      }
      const name = ctx.cleanName(b?.name);
      if (!name) return send(res, 400, { error: '昵称请填写 1–8 个字，不要包含敏感词或特殊符号' });
      if (!isGender(b?.gender)) return send(res, 400, { error: '请选择有效的性别' });
      const account = store.setProfile(acct.id, name, b.gender);
      if (!account) return send(res, 400, { error: '这个昵称已被占用，请换一个' });
      ctx.renamed(account);
      return send(res, 200, { account: pub(account) });
    }
    // 第八批: me/student (本校学生认证)
    if ((await handlePlay(req, res, ctx, route, m, url, false)) !== false) return;
    return send(res, 404, { error: 'not found' });
  }

  // ---------------------------------------------------------------------------------- 第八批 (animals, ratings …)
  if (!route.startsWith('admin/') && (await handlePlay(req, res, ctx, route, m, url, false)) !== false) return;

  // ---------------------------------------------------------------------------------- admin
  if (route.startsWith('admin/')) {
    if (limited(`admin:${ip}`, 300, 60_000)) return send(res, 429, { error: 'too many' });
    if (!isAdmin(req, ctx.adminToken)) return send(res, 401, { error: '管理口令不对' });
    const sub = route.slice('admin/'.length);
    // 操作记录: every write, with what was sent (bodies are small JSON; long text is cut)
    if (m !== 'GET') {
      res.once('finish', () => {
        const b = bodies.get(req);
        store.logAdmin({ ip, method: m, route: sub, body: b ? JSON.stringify(b).slice(0, 400) : '', status: res.statusCode });
      });
    }
    const id = Number(/\/(\d+)$/.exec(sub)?.[1]);
    if (sub === 'stats' && m === 'GET') {
      return send(res, 200, {
        ...ctx.stats(), accounts: store.count('accounts'), feedback: store.count('feedback'), notices: store.count('notices'),
        counters, uptimeS: Math.round((Date.now() - started) / 1000),
      });
    }
    if (sub === 'notices' && m === 'GET') return send(res, 200, store.notices(true));
    if (sub === 'notices' && m === 'POST') {
      const b = await readJson(req);
      const title = str(b?.title, 60), body = str(b?.body, 2000);
      if (!title || !body) return send(res, 400, { error: '标题和内容都要填' });
      return send(res, 200, { id: store.addNotice({ title, body, date: str(b?.date, 20), pinned: b?.pinned ? 1 : 0, hidden: b?.hidden ? 1 : 0 }) });
    }
    if (/^notices\/\d+$/.test(sub) && m === 'PUT') {
      const b = await readJson(req);
      if (!b) return send(res, 400, { error: 'bad body' });
      const patch: Record<string, unknown> = {};
      if (b.title !== undefined) patch.title = str(b.title, 60);
      if (b.body !== undefined) patch.body = str(b.body, 2000);
      if (b.date !== undefined) patch.date = str(b.date, 20);
      if (b.pinned !== undefined) patch.pinned = b.pinned ? 1 : 0;
      if (b.hidden !== undefined) patch.hidden = b.hidden ? 1 : 0;
      return store.updateNotice(id, patch) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'no such notice' });
    }
    if (/^notices\/\d+$/.test(sub) && m === 'DELETE') return store.deleteNotice(id) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'no such notice' });
    if (sub === 'feedback' && m === 'GET') return send(res, 200, store.feedback(Number(url.searchParams.get('limit')) || 200));
    if (/^feedback\/\d+$/.test(sub) && m === 'PUT') {
      const b = await readJson(req);
      const status = ['new', 'seen', 'done', 'spam', 'adopted'].includes(String(b?.status)) ? String(b!.status) : null;
      if (!status) return send(res, 400, { error: 'bad status' });
      // 采纳: +10 reputation for whoever sent it (if they were logged in), once
      if (status === 'adopted') {
        const who = ctx.game.adoptFeedback(id);
        if (who) ctx.selfChanged(who, '你的反馈被采纳了 · 声望 +10');
      }
      return store.setFeedbackStatus(id, status) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'no such feedback' });
    }
    if (/^intros\/[a-z0-9_]{1,40}$/.test(sub) && (m === 'PUT' || m === 'DELETE')) {
      const key = sub.slice('intros/'.length);
      if (m === 'DELETE') { store.setIntro(key, null); return send(res, 200, { ok: true }); }
      const b = await readJson(req);
      const pages = Array.isArray(b?.pages) ? (b!.pages as unknown[]).map((p) => str(p, 600)).filter(Boolean).slice(0, 6) : [];
      if (!pages.length) return send(res, 400, { error: '至少写一页' });
      store.setIntro(key, pages);
      return send(res, 200, { ok: true });
    }
    if ((await handleBand(req, res, ctx, sub, m, true)) !== false) return;
    if ((await handleClubs(req, res, ctx, sub, m, url)) !== false) return;
    if ((await handleAdmin(req, res, ctx, sub, m, url)) !== false) return;
    if ((await handlePlay(req, res, ctx, route, m, url, true)) !== false) return;
    if (sub === 'broadcast' && m === 'POST') {
      const b = await readJson(req);
      const text = str(b?.text, 120);
      if (!text) return send(res, 400, { error: '写点内容' });
      ctx.broadcast(`【公告】${text}`);
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'not found' });
  }
  return send(res, 404, { error: 'not found' });
}

export function loadAdminPage(file: string): string {
  return readFileSync(file, 'utf8');
}
