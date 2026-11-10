/**
 * Server storage (策划案 §6: SQLite to start with): notices for the bulletin board, intro-text overrides,
 * feedback, accounts + sessions, follows. One file, apps/server/data/cziu.db (node:sqlite, Node ≥ 22.13).
 */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { isGender, type AccountProfile, type Gender } from '@cziu/shared';

export interface Notice {
  id: number;
  title: string;
  body: string;
  /** shown date, e.g. 2026-11-03 */
  date: string;
  pinned: number;
  hidden: number;
  created: number;
}

export interface Feedback {
  id: number;
  at: number;
  kind: string;
  text: string;
  contact: string;
  x: number | null;
  y: number | null;
  ip: string;
  ua: string;
  status: string;
}

export type Account = AccountProfile;

const SESSION_MS = 30 * 86400_000;

export class Store {
  readonly db: DatabaseSync;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      pragma journal_mode = wal;
      create table if not exists notices (id integer primary key, title text not null, body text not null, date text not null,
        pinned integer not null default 0, hidden integer not null default 0, created integer not null);
      create table if not exists intros (id text primary key, pages text not null, updated integer not null);
      create table if not exists feedback (id integer primary key, at integer not null, kind text not null, text text not null,
        contact text not null default '', x real, y real, ip text not null default '', ua text not null default '', status text not null default 'new');
      create table if not exists accounts (id integer primary key, user text not null unique collate nocase, salt blob not null, hash blob not null,
        name text not null unique collate nocase, title text not null, created integer not null, stamps text not null default '{}');
      create table if not exists sessions (token text primary key, acct integer not null, created integer not null, expires integer not null);
      create table if not exists follows (acct integer not null, target integer not null, at integer not null, primary key (acct, target));
      create table if not exists admin_log (id integer primary key, at integer not null, ip text not null, method text not null, route text not null,
        body text not null default '', status integer not null);
    `);
    // 后台: 封禁 / 禁言 (until = ms; 0 = none)
    const cols = new Set((this.db.prepare('pragma table_info(accounts)').all() as { name: string }[]).map((c) => c.name));
    if (!cols.has('gender')) this.db.exec("alter table accounts add column gender text not null default 'undisclosed'");
    for (const [c, def] of [['banned_until', 'integer not null default 0'], ['ban_reason', "text not null default ''"],
      ['muted_until', 'integer not null default 0'], ['mute_reason', "text not null default ''"]]) {
      if (!cols.has(c)) this.db.exec(`alter table accounts add column ${c} ${def}`);
    }
    this.db.prepare('delete from sessions where expires < ?').run(Date.now());
    if (this.count('notices') === 0) {
      // a first notice so the board is not empty on a fresh install
      this.addNotice({ title: '欢迎来到像素常信', body: '这里是校园公告栏，学校和社团的活动通知会贴在这里。管理员在后台（/campus/admin）可以随时修改。', date: today(), pinned: 1 });
    }
  }

  count(table: 'notices' | 'feedback' | 'accounts' | 'sessions' | 'follows'): number {
    return Number((this.db.prepare(`select count(*) n from ${table}`).get() as { n: number }).n);
  }

  // ------------------------------------------------------------------------------------------ notices
  notices(all = false): Notice[] {
    return this.db.prepare(`select * from notices ${all ? '' : 'where hidden = 0'} order by pinned desc, date desc, id desc limit 50`).all() as unknown as Notice[];
  }

  addNotice(n: { title: string; body: string; date?: string; pinned?: number; hidden?: number }): number {
    const r = this.db.prepare('insert into notices (title, body, date, pinned, hidden, created) values (?, ?, ?, ?, ?, ?)')
      .run(n.title, n.body, n.date || today(), n.pinned ? 1 : 0, n.hidden ? 1 : 0, Date.now());
    return Number(r.lastInsertRowid);
  }

  updateNotice(id: number, n: Partial<Pick<Notice, 'title' | 'body' | 'date' | 'pinned' | 'hidden'>>): boolean {
    const cur = this.db.prepare('select * from notices where id = ?').get(id) as unknown as Notice | undefined;
    if (!cur) return false;
    const v = { ...cur, ...n };
    this.db.prepare('update notices set title = ?, body = ?, date = ?, pinned = ?, hidden = ? where id = ?')
      .run(v.title, v.body, v.date, v.pinned ? 1 : 0, v.hidden ? 1 : 0, id);
    return true;
  }

  deleteNotice(id: number): boolean {
    return Number(this.db.prepare('delete from notices where id = ?').run(id).changes) > 0;
  }

  // ------------------------------------------------------------------------------------------ intros
  intros(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const r of this.db.prepare('select id, pages from intros').all() as { id: string; pages: string }[]) out[r.id] = JSON.parse(r.pages);
    return out;
  }

  setIntro(id: string, pages: string[] | null) {
    if (!pages) this.db.prepare('delete from intros where id = ?').run(id);
    else this.db.prepare('insert into intros (id, pages, updated) values (?, ?, ?) on conflict(id) do update set pages = excluded.pages, updated = excluded.updated')
      .run(id, JSON.stringify(pages), Date.now());
  }

  // ------------------------------------------------------------------------------------------ feedback
  addFeedback(f: Omit<Feedback, 'id' | 'status'>, acct: number | null = null): number {
    const r = this.db.prepare('insert into feedback (at, kind, text, contact, x, y, ip, ua, acct) values (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(f.at, f.kind, f.text, f.contact, f.x, f.y, f.ip, f.ua, acct);
    return Number(r.lastInsertRowid);
  }

  feedback(limit = 200): Feedback[] {
    return this.db.prepare(`select f.*, a.name acct_name, a.user acct_user from feedback f left join accounts a on a.id = f.acct
      order by f.id desc limit ?`).all(limit) as unknown as Feedback[];
  }

  newFeedback(): number {
    return (this.db.prepare("select count(*) n from feedback where status = 'new'").get() as { n: number }).n;
  }

  setFeedbackStatus(id: number, status: string): boolean {
    return Number(this.db.prepare('update feedback set status = ? where id = ?').run(status, id).changes) > 0;
  }

  // ------------------------------------------------------------------------------------------ accounts
  row(id: number): Account | null {
    const r = this.db.prepare('select id, user, name, gender, title, created, stamps from accounts where id = ?').get(id) as
      | (Omit<Account, 'stamps'> & { stamps: string }) | undefined;
    return r ? { ...r, stamps: JSON.parse(r.stamps) } : null;
  }

  nameTaken(name: string, except?: number): boolean {
    const r = this.db.prepare('select id from accounts where name = ?').get(name) as { id: number } | undefined;
    return !!r && r.id !== except;
  }

  register(user: string, pass: string, name: string, title: string, gender: Gender = 'undisclosed', initialize?: (account: Account) => void): { token: string; account: Account } | string {
    if (!isGender(gender)) return '请选择有效的性别';
    if (!/^[A-Za-z0-9_]{3,20}$/.test(user)) return '账号只能用 3–20 位字母、数字或下划线';
    if (pass.length < 6 || pass.length > 64) return '密码至少 6 位';
    if (this.db.prepare('select 1 from accounts where user = ?').get(user)) return '这个账号已经有人注册了';
    if (this.nameTaken(name)) return '这个名字已经被注册账号占用，换一个吧';
    const salt = randomBytes(16);
    const hash = scryptSync(pass, salt, 32);
    this.db.exec('savepoint registration_account');
    try {
      const r = this.db.prepare('insert into accounts (user, salt, hash, name, gender, title, created) values (?, ?, ?, ?, ?, ?, ?)')
        .run(user, salt, hash, name, gender, title, Date.now());
      const id = Number(r.lastInsertRowid), account = this.row(id)!, token = this.newSession(id);
      initialize?.(account);
      this.db.exec('release registration_account');
      return { token, account };
    } catch (error) {
      this.db.exec('rollback to registration_account; release registration_account');
      throw error;
    }
  }

  /** null = wrong user / password; a string = the account is banned (why, until when). */
  login(user: string, pass: string): { token: string; account: Account } | string | null {
    const r = this.db.prepare('select id, salt, hash from accounts where user = ?').get(user) as { id: number; salt: Uint8Array; hash: Uint8Array } | undefined;
    // hash even when the account does not exist, so timing does not tell which accounts are there
    const hash = scryptSync(pass, r ? Buffer.from(r.salt) : Buffer.alloc(16), 32);
    if (!r || !timingSafeEqual(hash, Buffer.from(r.hash))) return null;
    const ban = this.banned(r.id);
    if (ban) return ban;
    return { token: this.newSession(r.id), account: this.row(r.id)! };
  }

  private newSession(acct: number): string {
    const token = randomBytes(24).toString('base64url');
    const now = Date.now();
    this.db.prepare('insert into sessions (token, acct, created, expires) values (?, ?, ?, ?)').run(token, acct, now, now + SESSION_MS);
    return token;
  }

  session(token: unknown): Account | null {
    if (typeof token !== 'string' || token.length > 64) return null;
    const r = this.db.prepare('select s.acct, s.expires, a.banned_until from sessions s join accounts a on a.id = s.acct where s.token = ?')
      .get(token) as { acct: number; expires: number; banned_until: number } | undefined;
    if (!r || r.expires < Date.now() || r.banned_until > Date.now()) return null;
    return this.row(r.acct);
  }

  logout(token: string) {
    this.db.prepare('delete from sessions where token = ?').run(token);
  }

  setName(id: number, name: string): boolean {
    if (this.nameTaken(name, id)) return false;
    this.db.prepare('update accounts set name = ? where id = ?').run(name, id);
    return true;
  }

  setProfile(id: number, name: string, gender: Gender): Account | null {
    if (!isGender(gender) || this.nameTaken(name, id)) return null;
    try {
      const result = this.db.prepare('update accounts set name = ?, gender = ? where id = ?').run(name, gender, id);
      return result.changes ? this.row(id) : null;
    } catch (error) {
      if ((error as { errcode?: number }).errcode === 2067) return null;
      throw error;
    }
  }

  /** Merge stamps (the earliest time wins) and return the union, and how many of them are new. */
  mergeStamps(id: number, stamps: Record<string, number>, known?: Set<string>): { stamps: Record<string, number>; fresh: number } {
    const a = this.row(id);
    if (!a) return { stamps: {}, fresh: 0 };
    let fresh = 0;
    const out = { ...a.stamps };
    for (const [k, v] of Object.entries(stamps)) {
      if (typeof v !== 'number' || !/^[a-z0-9_]{1,40}$/.test(k) || (known && !known.has(k))) continue;
      if (!out[k]) fresh++;
      out[k] = out[k] ? Math.min(out[k], v) : v;
    }
    this.db.prepare('update accounts set stamps = ? where id = ?').run(JSON.stringify(out), id);
    return { stamps: out, fresh };
  }

  // ------------------------------------------------------------------------------------------- 后台: moderation

  /** The ban message, or null when not banned. */
  banned(acct: number): string | null {
    const r = this.db.prepare('select banned_until, ban_reason from accounts where id = ?').get(acct) as { banned_until: number; ban_reason: string } | undefined;
    if (!r || r.banned_until <= Date.now()) return null;
    return `账号已被封禁${untilText(r.banned_until)}${r.ban_reason ? `（${r.ban_reason}）` : ''}`;
  }

  /** The mute message, or null when not muted. */
  muted(acct: number): string | null {
    const r = this.db.prepare('select muted_until, mute_reason from accounts where id = ?').get(acct) as { muted_until: number; mute_reason: string } | undefined;
    if (!r || r.muted_until <= Date.now()) return null;
    return `你被禁言了${untilText(r.muted_until)}${r.mute_reason ? `（${r.mute_reason}）` : ''}`;
  }

  /** Ban (until > now; its sessions end) or lift it (until = 0). */
  setBan(acct: number, until: number, reason: string): boolean {
    const ok = Number(this.db.prepare('update accounts set banned_until = ?, ban_reason = ? where id = ?').run(until, until ? reason : '', acct).changes) > 0;
    if (ok && until) this.db.prepare('delete from sessions where acct = ?').run(acct);
    return ok;
  }

  setMute(acct: number, until: number, reason: string): boolean {
    return Number(this.db.prepare('update accounts set muted_until = ?, mute_reason = ? where id = ?').run(until, until ? reason : '', acct).changes) > 0;
  }

  /** A new random password (shown once to the admin); every session of the account ends. */
  resetPassword(acct: number): string | null {
    if (!this.row(acct)) return null;
    const pass = randomBytes(9).toString('base64url').replace(/[-_]/g, 'x').slice(0, 10);
    const salt = randomBytes(16);
    this.db.prepare('update accounts set salt = ?, hash = ? where id = ?').run(salt, scryptSync(pass, salt, 32), acct);
    this.db.prepare('delete from sessions where acct = ?').run(acct);
    return pass;
  }

  sessions(acct: number): { n: number; last: number | null } {
    return this.db.prepare('select count(*) n, max(created) last from sessions where acct = ? and expires > ?').get(acct, Date.now()) as { n: number; last: number | null };
  }

  logAdmin(e: { ip: string; method: string; route: string; body: string; status: number }) {
    this.db.prepare('insert into admin_log (at, ip, method, route, body, status) values (?, ?, ?, ?, ?, ?)').run(Date.now(), e.ip, e.method, e.route, e.body, e.status);
  }

  adminLog(q: string, limit = 300): unknown[] {
    const like = `%${q}%`;
    return this.db.prepare('select * from admin_log where route like ? or body like ? order by id desc limit ?').all(like, like, limit);
  }

  follow(acct: number, target: number, on: boolean) {
    if (on) this.db.prepare('insert or ignore into follows (acct, target, at) values (?, ?, ?)').run(acct, target, Date.now());
    else this.db.prepare('delete from follows where acct = ? and target = ?').run(acct, target);
  }

  following(acct: number): { id: number; name: string }[] {
    return this.db.prepare('select a.id, a.name from follows f join accounts a on a.id = f.target where f.acct = ? order by f.at desc')
      .all(acct) as { id: number; name: string }[];
  }

  followers(target: number): number[] {
    return (this.db.prepare('select acct from follows where target = ?').all(target) as { acct: number }[]).map((r) => r.acct);
  }
}

const FOREVER = Date.UTC(2100, 0, 1);
/** 永久, or 「到 11-04 18:30」 (Beijing time) */
function untilText(ms: number): string {
  if (ms >= FOREVER) return '（永久）';
  const d = new Date(ms + 8 * 3600_000).toISOString();
  return `，到 ${d.slice(5, 10)} ${d.slice(11, 16)}`;
}
export { FOREVER };

function today(): string {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
}
