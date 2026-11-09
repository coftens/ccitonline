/**
 * 第九批 #12 社团招新展位（二期）: the stalls are structures `club_stall` (k = 展位号) from campus.json, 20 of them in
 * front of 二食堂, first come first served. Rules and numbers: packages/shared/src/clubs.ts.
 *
 *   认领  a 本校学生 at a free stall picks a club from 社团名单 (or a custom one) → pending → the admin approves (active,
 *         the applicant is 社长) or rejects (the stall is free again). One club per 社长; a listed club only once.
 *   入社  a 本校学生 at a claimed stall asks to join → the 社长 accepts or declines; members can leave, the 社长 can remove
 *         them or hand the club over to one of them.
 *   宣传  the 社长 edits the page players see near the stall: one line, the introduction, coming activities, 招新中.
 *
 * A club whose 社长 has not been on campus for CLUB_RULES.idleDays is dissolved and its stall goes free.
 */
import type { DatabaseSync } from 'node:sqlite';
import { CLUB_BY_ID, CLUB_PRESETS, CLUB_RULES, clubBubbleText, type CampusMeta, type ClubMine, type ClubStandin, type StallMsg, type StallState } from '@cziu/shared';

const COLORS = 8;
const LIVE = "status in ('pending', 'active')";

interface Row {
  id: number; slot: string; preset: string; name: string; color: number; motto: string; intro: string; activity: string; recruit: number;
  acct: number; status: string; note: string; reason: string; at: number; reviewed: number | null; bubble: string;
}

/** What an action did: the message for whoever did it, whether the stalls list changed, whose own clubs to push again,
 * and a line for other people it concerns. */
export interface StallResult {
  err?: string;
  ok?: string;
  list?: boolean;
  accts?: number[];
  tell?: [number, string][];
}

const day = (t: number) => new Date(t + 8 * 3600_000).toISOString().slice(0, 10);

export class Stalls {
  readonly spots: Map<string, { x: number; y: number }>;
  private list: StallState[] = [];
  private readonly lastEdit = new Map<number, number>();

  constructor(private readonly db: DatabaseSync, meta: CampusMeta) {
    this.spots = new Map((meta.structures ?? []).filter((s) => s.t === 'club_stall' && s.k).map((s) => [s.k!, { x: s.x, y: s.y }]));
    db.exec(`create table if not exists clubs (id integer primary key, slot text not null, preset text not null default '', name text not null,
      color integer not null default 0, motto text not null default '', intro text not null default '', activity text not null default '',
      recruit integer not null default 1, acct integer not null, status text not null, note text not null default '', reason text not null default '',
      at integer not null, reviewed integer)`);
    db.exec(`create table if not exists club_members (club integer not null, acct integer not null, status text not null, note text not null default '',
      at integer not null, primary key (club, acct))`);
    db.exec('create index if not exists club_members_acct on club_members (acct)');
    const columns = db.prepare('pragma table_info(clubs)').all() as { name: string }[];
    if (!columns.some(c => c.name === 'bubble')) db.exec("alter table clubs add column bubble text not null default ''");
    db.exec(`create table if not exists club_standins (club integer not null, acct integer not null, pos integer not null,
      primary key (club, acct), unique (club, pos))`);
    db.exec('create table if not exists account_looks (acct integer primary key, look integer not null)');
    // 一期 (claimed without review) carries over as running custom clubs
    if (db.prepare("select 1 from sqlite_master where type = 'table' and name = 'club_stalls'").get()) {
      for (const r of db.prepare('select id, acct, name, color, motto, at from club_stalls').all() as { id: string; acct: number; name: string; color: number; motto: string; at: number }[]) {
        if (db.prepare(`select 1 from clubs where (slot = ? or acct = ?) and ${LIVE}`).get(r.id, r.acct)) continue;
        db.prepare("insert into clubs (slot, name, color, motto, acct, status, at, reviewed) values (?, ?, ?, ?, ?, 'active', ?, ?)").run(r.id, r.name, r.color, r.motto, r.acct, r.at, r.at);
      }
      db.exec('drop table club_stalls');
    }
    this.reload();
  }

  reload() {
    // dissolve the clubs of 社长 who stopped coming (and drop applications of deleted accounts)
    const cut = day(Date.now() - CLUB_RULES.idleDays * 86400_000);
    const idle = this.db.prepare(`select id from clubs where ${LIVE} and (acct not in (select id from accounts)
      or acct in (select id from accounts where active_day <> '' and active_day < ?))`).all(cut) as { id: number }[];
    for (const c of idle) this.close(c.id, `社长 ${CLUB_RULES.idleDays} 天没上线，自动解散`);
    // Prune the saved choice as well as the public list: rejoining must not restore an old stand-in.
    this.db.exec(`delete from club_standins where not exists (
      select 1 from clubs c join accounts a on a.id = club_standins.acct
      where c.id = club_standins.club and c.status = 'active' and (c.acct = club_standins.acct or exists (
        select 1 from club_members m where m.club = c.id and m.acct = club_standins.acct and m.status = 'member')))`);
    const rows = this.db.prepare(`select c.*, a.name as owner from clubs c join accounts a on a.id = c.acct where c.${LIVE} order by c.slot`).all() as unknown as (Row & { owner: string })[];
    const names = this.db.prepare("select a.name from club_members m join accounts a on a.id = m.acct where m.club = ? and m.status = 'member' order by m.at");
    this.list = rows.filter((r) => this.spots.has(r.slot)).map((r) => ({
      id: r.slot, club: r.id, preset: r.preset, name: r.name, color: r.color, motto: r.motto, intro: r.intro, activity: r.activity,
      bubble: r.status === 'active' ? r.bubble : '',
      standins: r.status === 'active' ? this.db.prepare(`select s.acct, a.name, l.look from club_standins s
        join accounts a on a.id = s.acct join account_looks l on l.acct = s.acct where s.club = ? order by s.pos`).all(r.id) as unknown as ClubStandin[] : [],
      recruit: !!r.recruit, status: r.status as StallState['status'], acct: r.acct, owner: r.owner,
      members: r.status === 'active' ? (names.all(r.id) as { name: string }[]).map((x) => x.name) : [], since: day(r.reviewed ?? r.at),
    }));
    return this.list;
  }

  all() { return this.list; }

  /** Save the authenticated player's current appearance, including when no one is using it yet. */
  recordLook(acct: number, look: number): StallResult {
    if (!Number.isInteger(look) || look < 0 || look >= 1e6) return {};
    const old = this.db.prepare('select look from account_looks where acct = ?').get(acct) as { look: number } | undefined;
    if (old?.look === look) return {};
    this.db.prepare('insert into account_looks (acct, look) values (?, ?) on conflict(acct) do update set look = excluded.look').run(acct, look);
    const shown = !!this.db.prepare('select 1 from club_standins where acct = ?').get(acct);
    if (shown) this.reload();
    const owners = this.db.prepare(`select c.acct from clubs c where c.status = 'active' and (c.acct = ? or exists (
      select 1 from club_members m where m.club = c.id and m.acct = ? and m.status = 'member'))`).all(acct, acct) as { acct: number }[];
    return { list: shown, accts: owners.map(r => r.acct) };
  }

  private candidates(club: number, owner: number): ClubMine['displayCandidates'] {
    return this.db.prepare(`select a.id as acct, a.name, l.look from accounts a left join account_looks l on l.acct = a.id
      where a.id = ? or a.id in (select acct from club_members where club = ? and status = 'member')
      order by (a.id = ?) desc, a.id`).all(owner, club, owner) as unknown as ClubMine['displayCandidates'];
  }

  private row(id: number) { return this.db.prepare('select * from clubs where id = ?').get(id) as unknown as Row | undefined; }
  /** the club this account runs or applied for */
  private led(acct: number) { return this.db.prepare(`select * from clubs where acct = ? and ${LIVE}`).get(acct) as unknown as Row | undefined; }
  private live(slot: string) { return this.db.prepare(`select * from clubs where slot = ? and ${LIVE}`).get(slot) as unknown as Row | undefined; }
  private memberAccts(club: number) { return (this.db.prepare('select acct from club_members where club = ?').all(club) as { acct: number }[]).map((r) => r.acct); }

  /** Name-card lines: 「韩语社 社长」「棋牌协会 成员」. */
  card(acct: number): { clubs?: string[] } {
    const out: string[] = [];
    const lead = this.db.prepare("select name from clubs where acct = ? and status = 'active'").get(acct) as { name: string } | undefined;
    if (lead) out.push(`${lead.name} 社长`);
    for (const r of this.db.prepare("select c.name from club_members m join clubs c on c.id = m.club where m.acct = ? and m.status = 'member' and c.status = 'active' order by m.at").all(acct) as { name: string }[]) out.push(`${r.name} 成员`);
    return out.length ? { clubs: out } : {};
  }

  /** The player's own clubs (and, for a 社长, the requests and members). */
  mine(acct: number): ClubMine {
    let lead: ClubMine['lead'] = null, requests: ClubMine['requests'] = [], members: ClubMine['members'] = [];
    const l = this.led(acct);
    if (l) {
      lead = { club: l.id, slot: l.slot, name: l.name, status: l.status as 'pending' | 'active', note: l.note };
      if (l.status === 'active') {
        requests = this.db.prepare(`select m.acct, a.name, m.note, m.at from club_members m join accounts a on a.id = m.acct
          where m.club = ? and m.status = 'pending' order by m.at`).all(l.id) as unknown as ClubMine['requests'];
        members = (this.db.prepare(`select m.acct, a.name, m.at, a.role from club_members m join accounts a on a.id = m.acct
          where m.club = ? and m.status = 'member' order by m.at`).all(l.id) as { acct: number; name: string; at: number; role: string }[])
          .map((r) => ({ acct: r.acct, name: r.name, at: r.at, student: r.role === 'student' }));
      }
    } else {
      // the answer to a rejected application stays visible for a week
      const r = this.db.prepare("select * from clubs where acct = ? and status = 'rejected' and reviewed > ? order by id desc limit 1").get(acct, Date.now() - 7 * 86400_000) as unknown as Row | undefined;
      if (r) lead = { club: r.id, slot: r.slot, name: r.name, status: 'rejected', note: r.note };
    }
    const joined = (this.db.prepare(`select c.id as club, c.slot, c.name, m.status from club_members m join clubs c on c.id = m.club
      where m.acct = ? and c.status = 'active' order by m.at`).all(acct) as unknown as ClubMine['joined']);
    return { lead, joined, requests, members, displayCandidates: l?.status === 'active' ? this.candidates(l.id, acct) : [] };
  }

  /** A player's request (the server checked they are logged in; x, y = where they stand, NaN indoors). */
  act(acct: number, student: boolean, m: StallMsg, x: number, y: number, clean: (s: string) => string): StallResult {
    const now = Date.now();
    const text = (v: unknown, max: number) => (typeof v === 'string' ? [...v.replace(/[\u0000-\u0009\u000b-\u001f<>]/g, '').trim()].slice(0, max).join('') : '');
    const near = (slot: string) => {
      const s = this.spots.get(slot);
      return !!s && Math.hypot(s.x - x, s.y - y) <= CLUB_RULES.near;
    };
    const slow = () => now - (this.lastEdit.get(acct) ?? 0) < CLUB_RULES.editMs;
    const lead = this.led(acct);

    switch (m.op) {
      case 'apply': {
        if (!student) return { err: '认领社团要先通过本校学生认证（更多 → 账号里提交）' };
        if (typeof m.id !== 'string' || !this.spots.has(m.id)) return { err: '没有这个展位' };
        if (!near(m.id)) return { err: '走到展位跟前才能申请认领' };
        if (slow()) return { err: '操作太快了，歇一会儿' };
        if (lead) return { err: lead.status === 'pending' ? `你已经在申请「${lead.name}」了，等管理员审核` : `你已经是「${lead.name}」的社长了，一人只能认领一个展位` };
        const cur = this.live(m.id);
        if (cur) return { err: cur.status === 'pending' ? '这个展位已经有人在申请了，换一个吧' : `这个展位已经是「${cur.name}」的了` };
        const pre = m.preset ? CLUB_BY_ID[m.preset] : undefined;
        if (m.preset && !pre) return { err: '社团名单里没有这个社团' };
        let name = pre?.name ?? '';
        if (pre) {
          const had = this.db.prepare(`select slot from clubs where preset = ? and ${LIVE}`).get(pre.id) as { slot: string } | undefined;
          if (had) return { err: `「${pre.name}」已经有展位了（${had.slot.replace('club', '')} 号），一个社团只能占一个` };
        } else {
          name = text(m.name, CLUB_RULES.name[1]);
          if ([...name].length < CLUB_RULES.name[0]) return { err: `社团名称要 ${CLUB_RULES.name[0]}–${CLUB_RULES.name[1]} 个字` };
          if (clean(name) !== name) return { err: '社团名称里有不合适的字' };
          if (CLUB_PRESETS.some((c) => c.name === name || c.sign === name)) return { err: '名单里有这个社团，直接在上面选它' };
          if (this.db.prepare(`select 1 from clubs where name = ? and ${LIVE}`).get(name)) return { err: '已经有社团叫这个名字了' };
        }
        const note = text(m.note, CLUB_RULES.note);
        if (note && clean(note) !== note) return { err: '申请说明里有不合适的字' };
        const color = Math.max(0, Math.min(COLORS - 1, Math.floor(Number(m.color)) || 0));
        this.db.prepare("insert into clubs (slot, preset, name, color, acct, status, reason, at) values (?, ?, ?, ?, ?, 'pending', ?, ?)")
          .run(m.id, pre?.id ?? '', name, color, acct, note, now);
        this.lastEdit.set(acct, now);
        this.reload();
        return { ok: `「${name}」的认领申请交上去了`, list: true, accts: [acct] };
      }
      case 'cancel': {
        if (lead?.status !== 'pending') return { err: '你没有在等审核的认领申请' };
        this.db.prepare('delete from clubs where id = ?').run(lead.id);
        this.reload();
        return { ok: '认领申请撤回了', list: true, accts: [acct] };
      }
      case 'edit': {
        if (lead?.status !== 'active') return { err: '只有社长能改社团介绍' };
        if (slow()) return { err: '改得太快了，歇一会儿' };
        let name = lead.name;
        if (!lead.preset && m.name !== undefined) {
          name = text(m.name, CLUB_RULES.name[1]);
          if ([...name].length < CLUB_RULES.name[0]) return { err: `社团名称要 ${CLUB_RULES.name[0]}–${CLUB_RULES.name[1]} 个字` };
          if (clean(name) !== name) return { err: '社团名称里有不合适的字' };
          if (CLUB_PRESETS.some((c) => c.name === name || c.sign === name)) return { err: '名单里有这个社团的名字，换一个' };
          if (this.db.prepare(`select 1 from clubs where name = ? and id <> ? and ${LIVE}`).get(name, lead.id)) return { err: '已经有社团叫这个名字了' };
        }
        const motto = m.motto === undefined ? lead.motto : text(m.motto, CLUB_RULES.motto);
        const intro = m.intro === undefined ? lead.intro : text(m.intro, CLUB_RULES.intro);
        const activity = m.activity === undefined ? lead.activity : text(m.activity, CLUB_RULES.activity);
        if (m.bubble !== undefined && typeof m.bubble !== 'string') return { err: '招新气泡需要填写文字' };
        const bubble = m.bubble === undefined ? lead.bubble : clubBubbleText(m.bubble);
        if ([...bubble].length > CLUB_RULES.bubble) return { err: `招新气泡最多 ${CLUB_RULES.bubble} 字（两行）` };
        for (const [what, v] of [['一句话', motto], ['介绍', intro], ['近期活动', activity], ['招新气泡', bubble]] as const) if (v && clean(v) !== v) return { err: `${what}里有不合适的字` };
        if (m.standins !== undefined) {
          if (!Array.isArray(m.standins) || m.standins.length > CLUB_RULES.standins || m.standins.some(a => !Number.isSafeInteger(a) || a <= 0)) return { err: `形象替身最多选择 ${CLUB_RULES.standins} 名本社团成员` };
          if (new Set(m.standins).size !== m.standins.length) return { err: '同一位成员只能设置一个形象替身' };
          const candidates = new Map(this.candidates(lead.id, acct).map(c => [c.acct, c]));
          for (const a of m.standins) {
            const c = candidates.get(a);
            if (!c) return { err: '形象替身只能选择社长或本社团正式成员，请刷新成员列表' };
            if (c.look === null) return { err: `「${c.name}」还未同步游戏形象，请 TA 登录游戏后再选择` };
          }
        }
        const color = m.color === undefined ? lead.color : Math.max(0, Math.min(COLORS - 1, Math.floor(Number(m.color)) || 0));
        const recruit = m.recruit === undefined ? lead.recruit : m.recruit ? 1 : 0;
        this.db.exec('begin');
        try {
          this.db.prepare('update clubs set name = ?, color = ?, motto = ?, intro = ?, activity = ?, recruit = ?, bubble = ? where id = ?').run(name, color, motto, intro, activity, recruit, bubble, lead.id);
          if (m.standins !== undefined) {
            this.db.prepare('delete from club_standins where club = ?').run(lead.id);
            const insert = this.db.prepare('insert into club_standins (club, acct, pos) values (?, ?, ?)');
            m.standins.forEach((a, i) => insert.run(lead.id, a, i));
          }
          this.db.exec('commit');
        } catch (e) { this.db.exec('rollback'); throw e; }
        this.lastEdit.set(acct, now);
        this.reload();
        // the name is on the members' cards
        return { ok: '社团展位设置保存了', list: true, accts: name !== lead.name ? [acct, ...this.memberAccts(lead.id)] : [acct] };
      }
      case 'dissolve': {
        if (lead?.status !== 'active') return { err: '只有社长能解散社团' };
        const members = this.memberAccts(lead.id);
        this.close(lead.id, '社长解散了社团');
        this.reload();
        return { ok: `「${lead.name}」解散了，展位空了出来`, list: true, accts: [acct, ...members], tell: members.map((a) => [a, `「${lead.name}」解散了`]) };
      }
      case 'join': {
        if (!student) return { err: '加入社团要先通过本校学生认证（更多 → 账号里提交）' };
        const c = typeof m.id === 'string' ? this.live(m.id) : undefined;
        if (!c || c.status !== 'active') return { err: '这个展位还没有社团' };
        if (!near(m.id)) return { err: '走到展位跟前才能申请加入' };
        if (c.acct === acct) return { err: '你就是社长呀' };
        if (!c.recruit) return { err: `「${c.name}」现在没有招新` };
        const had = this.db.prepare('select status from club_members where club = ? and acct = ?').get(c.id, acct) as { status: string } | undefined;
        if (had) return { err: had.status === 'member' ? `你已经是「${c.name}」的成员了` : '已经申请过了，等社长审核' };
        if (slow()) return { err: '操作太快了，歇一会儿' };
        const n = (this.db.prepare(`select count(*) n from club_members m join clubs c on c.id = m.club where m.acct = ? and c.status = 'active'`).get(acct) as { n: number }).n;
        if (n >= CLUB_RULES.maxJoin) return { err: `最多同时加入 ${CLUB_RULES.maxJoin} 个社团（含申请中的）` };
        const note = text(m.note, CLUB_RULES.note);
        if (note && clean(note) !== note) return { err: '留言里有不合适的字' };
        this.db.prepare("insert into club_members (club, acct, status, note, at) values (?, ?, 'pending', ?, ?)").run(c.id, acct, note, now);
        this.lastEdit.set(acct, now);
        return { ok: `申请加入「${c.name}」，等社长审核`, accts: [acct, c.acct], tell: [[c.acct, `有人申请加入「${c.name}」，在展位或「账号」里审核`]] };
      }
      case 'leave': {
        const c = this.row(Math.floor(Number(m.club)));
        const had = c && this.db.prepare('select status from club_members where club = ? and acct = ?').get(c.id, acct) as { status: string } | undefined;
        if (!c || !had) return { err: '你不在这个社团里' };
        this.db.prepare('delete from club_members where club = ? and acct = ?').run(c.id, acct);
        this.reload();
        return { ok: had.status === 'member' ? `退出了「${c.name}」` : '入社申请撤回了', list: had.status === 'member', accts: [acct, c.acct] };
      }
      case 'review': case 'kick': case 'transfer': {
        if (lead?.status !== 'active') return { err: '只有社长能管理成员' };
        const who = Math.floor(Number(m.acct));
        const had = this.db.prepare('select m.status, a.name, a.role from club_members m join accounts a on a.id = m.acct where m.club = ? and m.acct = ?').get(lead.id, who) as { status: string; name: string; role: string } | undefined;
        if (!had) return { err: 'TA 不在社团里' };
        if (m.op === 'review') {
          if (had.status !== 'pending') return { err: 'TA 已经是成员了' };
          if (m.ok) this.db.prepare("update club_members set status = 'member', at = ? where club = ? and acct = ?").run(now, lead.id, who);
          else this.db.prepare('delete from club_members where club = ? and acct = ?').run(lead.id, who);
          this.reload();
          return { ok: m.ok ? `「${had.name}」加入了` : '拒绝了这条申请', list: !!m.ok, accts: [acct, who], tell: [[who, m.ok ? `你加入了「${lead.name}」` : `「${lead.name}」没有通过你的入社申请`]] };
        }
        if (had.status !== 'member') return { err: 'TA 还不是成员' };
        if (m.op === 'kick') {
          this.db.prepare('delete from club_members where club = ? and acct = ?').run(lead.id, who);
          this.reload();
          return { ok: `把「${had.name}」移出了社团`, list: true, accts: [acct, who], tell: [[who, `你被移出了「${lead.name}」`]] };
        }
        if (had.role !== 'student') return { err: '社长要是认证的本校学生' };
        if (this.led(who)) return { err: 'TA 已经在当（或申请）别的社团的社长了' };
        this.db.prepare('delete from club_members where club = ? and acct = ?').run(lead.id, who);
        this.db.prepare('update clubs set acct = ? where id = ?').run(who, lead.id);
        this.db.prepare("insert into club_members (club, acct, status, at) values (?, ?, 'member', ?)").run(lead.id, acct, now);
        this.reload();
        return { ok: `社长交给了「${had.name}」，你还是成员`, list: true, accts: [acct, who, ...this.memberAccts(lead.id)], tell: [[who, `你成了「${lead.name}」的社长`]] };
      }
    }
    return { err: '不认识的操作' };
  }

  /** Dissolve: the club stays in the records (closed), its members go. */
  private close(id: number, note: string) {
    this.db.prepare("update clubs set status = 'closed', note = ?, reviewed = ? where id = ?").run(note, Date.now(), id);
    this.db.prepare('delete from club_members where club = ?').run(id);
    this.db.prepare('delete from club_standins where club = ?').run(id);
  }

  // ---------------------------------------------------------------------------------------------- 后台

  /** applications / clubs for the admin page (applicant's verified name and number to check against the club) */
  adminList(status: string) {
    return this.db.prepare(`select c.id, c.slot, c.preset, c.name, c.motto, c.intro, c.activity, c.recruit, c.status, c.note, c.reason, c.at, c.reviewed,
      c.acct, a.user, a.name as owner, a.role, s.real_name, s.sid, s.school,
      (select count(*) from club_members m where m.club = c.id and m.status = 'member') as members,
      (select count(*) from club_members m where m.club = c.id and m.status = 'pending') as requests
      from clubs c join accounts a on a.id = c.acct
      left join students s on s.id = (select max(id) from students where acct = c.acct and status = 'ok')
      where c.status = ? order by c.id desc limit 300`).all(status);
  }

  adminMembers(id: number) {
    return this.db.prepare(`select m.acct, a.user, a.name, a.role, m.status, m.note, m.at from club_members m join accounts a on a.id = m.acct
      where m.club = ? order by m.status desc, m.at`).all(id);
  }

  /** approve / reject an application: whose clubs changed and what to tell them, or null when it was not pending */
  adminReview(id: number, ok: boolean, note: string): StallResult | null {
    const c = this.row(id);
    if (!c || c.status !== 'pending') return null;
    this.db.prepare('update clubs set status = ?, note = ?, reviewed = ? where id = ?').run(ok ? 'active' : 'rejected', note, Date.now(), id);
    this.reload();
    return { list: true, accts: [c.acct], tell: [[c.acct, ok ? `「${c.name}」认领成功，你是社长了！去展位上写社团介绍吧` : `「${c.name}」的认领申请没有通过${note ? `：${note}` : ''}`]] };
  }

  adminClose(id: number, note: string): StallResult | null {
    const c = this.row(id);
    if (!c || (c.status !== 'active' && c.status !== 'pending')) return null;
    const members = this.memberAccts(id);
    this.close(id, note || '管理员解散');
    this.reload();
    return { list: true, accts: [c.acct, ...members], tell: [c.acct, ...members].map((a) => [a, `「${c.name}」被管理员解散了${note ? `：${note}` : ''}`]) };
  }
}
