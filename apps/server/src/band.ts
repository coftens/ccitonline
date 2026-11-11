import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, unlinkSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { BAND_RULES, BAND_DEFAULT_SCHEDULE, bandDaytime, bandElapsed, type BandMine, type BandMode, type BandState, type BandFeedback } from '@cziu/shared';
import { sanitizePlayerText } from './playerText';

const exec = promisify(execFile);
interface Settings { captain: number | null; mode: BandMode; enabled: number; current: string | null; started: number; offset: number; playing: number; revision: number; start_minute: number; end_minute: number }
interface TrackRow { id: string; title: string; duration: number; bytes: number; pos: number }
export class BandError extends Error { constructor(message: string, readonly status = 400) { super(message); } }

export class Band {
  private uploadBusy = false;
  onChange: () => void = () => {};
  constructor(readonly db: DatabaseSync, readonly directory: string, private readonly clock = Date.now, private readonly random = Math.random) {
    mkdirSync(directory, { recursive: true });
    db.exec(`create table if not exists band_settings (id integer primary key check(id=1), captain integer, mode text not null default 'order', enabled integer not null default 1,
      current text, started real not null default 0, offset real not null default 0, playing integer not null default 0, revision integer not null default 0);
      insert or ignore into band_settings(id) values(1);
      create table if not exists band_applications (acct integer not null, kind text not null, status text not null, note text not null, reason text not null default '', at integer not null, primary key(acct,kind));
      create table if not exists band_members (acct integer primary key, at integer not null);
      create table if not exists band_tracks (id text primary key, title text not null, duration real not null, bytes integer not null, pos integer not null);`);
    db.exec(`create table if not exists band_votes (track text not null, acct integer not null, value integer not null check(value in (-1,1)), primary key(track,acct));
      create table if not exists band_comments (id integer primary key, track text not null, acct integer not null, text text not null, at integer not null, hidden integer not null default 0);
      create index if not exists band_comments_track on band_comments(track,at);`);
    const columns = db.prepare('pragma table_info(band_settings)').all() as { name: string }[];
    if (!columns.some(c => c.name === 'start_minute')) db.exec(`alter table band_settings add column start_minute integer not null default ${BAND_DEFAULT_SCHEDULE.startMinute}`);
    if (!columns.some(c => c.name === 'end_minute')) db.exec(`alter table band_settings add column end_minute integer not null default ${BAND_DEFAULT_SCHEDULE.endMinute}`);
    this.tick();
  }
  private settings() { return this.db.prepare('select * from band_settings where id=1').get() as unknown as Settings; }
  private rows() { return this.db.prepare('select * from band_tracks order by pos,id').all() as unknown as TrackRow[]; }
  private name(acct: number) { return (this.db.prepare('select name from accounts where id=?').get(acct) as { name: string } | undefined)?.name; }
  label(acct: number): string[] { return this.settings().captain === acct ? ['果子乐队 队长'] : this.db.prepare('select 1 from band_members where acct=?').get(acct) ? ['果子乐队 队员'] : []; }
  private student(acct: number) { return (this.db.prepare('select role from accounts where id=?').get(acct) as { role: string } | undefined)?.role === 'student'; }
  private changed() { this.db.exec('update band_settings set revision=revision+1 where id=1'); this.onChange(); }
  private transaction(run: () => void) { this.db.exec('begin immediate'); try { run(); this.db.exec('commit'); } catch (error) { this.db.exec('rollback'); throw error; } }
  private text(input: unknown, max: number) { return sanitizePlayerText(input, max); }
  private captain(acct: number) { if (this.settings().captain !== acct) throw new BandError('只有通过审核的队长可以管理乐队', 403); }
  private schedule(s: Settings) { return { startMinute: s.start_minute, endMinute: s.end_minute }; }
  private position(s: Settings, now = this.clock()) { return Math.max(0, s.offset + (s.playing ? bandElapsed(s.started, now, this.schedule(s)) : 0)); }
  private setPlayback(current: string | null, offset: number, playing: boolean, started = this.clock()) {
    this.db.prepare('update band_settings set current=?,offset=?,playing=?,started=? where id=1').run(current, offset, playing ? 1 : 0, started);
  }
  private next(rows: TrackRow[], id: string | null, mode: BandMode, manual = false): TrackRow | undefined {
    if (!rows.length) return;
    const i = rows.findIndex(t => t.id === id);
    if (mode === 'repeat' && !manual && i >= 0) return rows[i];
    if (mode === 'shuffle' && rows.length > 1) { const others = rows.filter(t => t.id !== id); return others[Math.min(others.length - 1, Math.floor(this.random() * others.length))]; }
    return rows[(i + 1) % rows.length];
  }
  /** Server advances the playlist even when no listener is connected, pausing outside the saved schedule. */
  tick() {
    const s = this.settings(), now = this.clock(), rows = this.rows();
    let changed = false;
    if (s.captain && !this.name(s.captain)) { this.db.exec('update band_settings set captain=null,enabled=0 where id=1'); s.captain = null; s.enabled = 0; changed = true; }
    const allowed = !!s.enabled && bandDaytime(now, this.schedule(s)) && rows.length > 0;
    let pos = this.position(s, now), current = rows.find(t => t.id === s.current) ?? rows[0];
    if (current) {
      // Catch up after delays/restarts. Sequential/repeat cycles have bounded arithmetic.
      if (pos >= current!.duration) {
        if (s.mode === 'repeat') pos %= current!.duration;
        else {
          const cycle = rows.reduce((sum, t) => sum + t.duration, 0);
          if (s.mode === 'order' && pos > cycle) pos %= cycle;
          let steps = 0;
          while (pos >= current!.duration && steps++ < 2000) { pos -= current!.duration; current = this.next(rows, current!.id, s.mode)!; }
          if (steps >= 2000) pos = 0;
        }
        changed = true;
      }
    }
    if (allowed !== !!s.playing || (current?.id ?? null) !== s.current) changed = true;
    if (changed) this.setPlayback(current?.id ?? null, current ? pos : 0, allowed, now);
    if (changed) this.changed();
  }
  state(): BandState {
    const s = this.settings(), now = this.clock(), owner = s.captain ? this.name(s.captain) : undefined;
    return { now, revision: s.revision, captain: owner ? { acct: s.captain!, name: owner } : null,
      members: this.db.prepare('select a.id acct,a.name from band_members m join accounts a on a.id=m.acct order by m.at').all() as unknown as BandState['members'],
      tracks: this.rows().map(t => ({ id: t.id, title: t.title, duration: t.duration, bytes: t.bytes, url: `/campus/api/band/audio/${t.id}.mp3` })),
      mode: s.mode, enabled: !!s.enabled, schedule: this.schedule(s), daytime: bandDaytime(now, this.schedule(s)), playing: !!s.playing && bandDaytime(now, this.schedule(s)),
      current: s.current, startedAt: s.started, offset: s.offset };
  }
  mine(acct: number): BandMine {
    const role = this.settings().captain === acct ? 'captain' : this.db.prepare('select 1 from band_members where acct=?').get(acct) ? 'member' : 'none';
    return { role, student: this.student(acct), application: role === 'none' ? this.db.prepare("select kind,status,note,reason from band_applications where acct=? and status in ('pending','rejected') order by at desc limit 1").get(acct) as BandMine['application'] ?? null : null,
      requests: role === 'captain' ? this.db.prepare("select r.acct,a.name,r.note,r.at from band_applications r join accounts a on a.id=r.acct where r.kind='member' and r.status='pending' order by r.at").all() as unknown as BandMine['requests'] : [] };
  }
  action(acct: number, b: Record<string, unknown>, clean: (s: string) => string, admin = false) {
    this.tick(); const s = this.settings(), op = b.op;
    if (op === 'applyCaptain' || op === 'join') {
      if (!this.student(acct)) throw new BandError('请先在账号中通过本校学生认证', 403);
      if (s.captain === acct || this.db.prepare('select 1 from band_members where acct=?').get(acct)) throw new BandError('你已经在乐队中');
      if (op === 'applyCaptain' ? !!s.captain : !s.captain) throw new BandError(op === 'applyCaptain' ? '乐队已有队长' : '请等待队长审核通过后再申请加入');
      const note = this.text(b.note, BAND_RULES.noteMax); if (!note || clean(note) !== note) throw new BandError('请填写有效的申请说明');
      const kind = op === 'applyCaptain' ? 'captain' : 'member';
      this.db.prepare("insert into band_applications(acct,kind,status,note,reason,at) values(?,?,'pending',?,'',?) on conflict(acct,kind) do update set status='pending',note=excluded.note,reason='',at=excluded.at").run(acct, kind, note, this.clock());
    } else if (op === 'cancel') this.db.prepare("delete from band_applications where acct=? and status='pending'").run(acct);
    else if (op === 'leave') { if (s.captain === acct) throw new BandError('队长请先转让队长身份'); this.db.prepare('delete from band_members where acct=?').run(acct); }
    else {
      if (!admin) this.captain(acct);
      if (op === 'review') {
        if (!Number.isSafeInteger(b.acct) || typeof b.ok !== 'boolean') throw new BandError('申请参数无效');
        if (!this.db.prepare("select 1 from band_applications where acct=? and kind='member' and status='pending'").get(b.acct as number)) throw new BandError('该申请已处理');
        if (b.ok && !this.student(b.acct as number)) throw new BandError('申请人尚未通过学生认证');
        const reason = this.text(b.reason, 100);
        if (!admin && clean(reason) !== reason) throw new BandError('审核说明中有不合适的文字，请修改后再提交');
        this.transaction(() => {
          this.db.prepare("update band_applications set status=?,reason=? where acct=? and kind='member'").run(b.ok ? 'approved' : 'rejected', reason, b.acct as number);
          if (b.ok) this.db.prepare('insert or ignore into band_members values(?,?)').run(b.acct as number, this.clock());
        });
      } else if (op === 'kick' || op === 'transfer') {
        if (!Number.isSafeInteger(b.acct) || !this.db.prepare('select 1 from band_members where acct=?').get(b.acct as number)) throw new BandError('请选择正式成员');
        this.transaction(() => {
          this.db.prepare('delete from band_members where acct=?').run(b.acct as number);
          if (op === 'transfer') { this.db.prepare('update band_settings set captain=? where id=1').run(b.acct as number); this.db.prepare('insert or ignore into band_members values(?,?)').run(acct, this.clock()); }
        });
      } else if (op === 'schedule') {
        if (!admin) throw new BandError('只有管理员可以设置演出时间段', 403);
        const start = b.startMinute, end = b.endMinute;
        if (typeof start !== 'number' || typeof end !== 'number' || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= 1440 || end < 0 || end >= 1440 || start === end) throw new BandError('请设置有效且不相同的开始、结束时间');
        const now = this.clock(), position = this.position(s, now), schedule = { startMinute: start, endMinute: end };
        this.transaction(() => {
          this.db.prepare('update band_settings set start_minute=?,end_minute=? where id=1').run(start, end);
          this.setPlayback(s.current, position, !!s.enabled && !!s.current && bandDaytime(now, schedule), now);
        });
      } else if (op === 'mode') {
        if (!['order', 'repeat', 'shuffle'].includes(String(b.mode))) throw new BandError('播放模式无效');
        this.db.prepare('update band_settings set mode=? where id=1').run(String(b.mode));
      } else if (op === 'play' || op === 'pause') {
        this.setPlayback(s.current, this.position(s), op === 'play' && bandDaytime(this.clock(), this.schedule(s)) && !!s.current);
        this.db.prepare('update band_settings set enabled=? where id=1').run(op === 'play' ? 1 : 0);
      } else if (op === 'select' || op === 'next') {
        const track = op === 'select' ? this.rows().find(t => t.id === b.id) : this.next(this.rows(), s.current, s.mode, true);
        if (!track) throw new BandError('请先上传曲目');
        this.setPlayback(track.id, 0, bandDaytime(this.clock(), this.schedule(s))); this.db.exec('update band_settings set enabled=1 where id=1');
      } else if (op === 'reorder') {
        const rows = this.rows(), ids = b.ids;
        if (!Array.isArray(ids) || ids.length !== rows.length || new Set(ids).size !== rows.length || ids.some(id => !rows.some(t => t.id === id))) throw new BandError('歌单已变化，请刷新后再排序');
        this.transaction(() => { ids.forEach((id, i) => this.db.prepare('update band_tracks set pos=? where id=?').run(i, id)); });
      } else if (op === 'delete') {
        const track = this.rows().find(t => t.id === b.id); if (!track) throw new BandError('曲目不存在');
        this.transaction(() => {
          this.db.prepare('delete from band_tracks where id=?').run(track.id);
          this.db.prepare('delete from band_votes where track=?').run(track.id);
          this.db.prepare('delete from band_comments where track=?').run(track.id);
        });
        if (s.current === track.id) this.setPlayback(this.rows()[0]?.id ?? null, 0, !!s.enabled && bandDaytime(this.clock(), this.schedule(s)) && this.rows().length > 0);
        try { unlinkSync(join(this.directory, track.id + '.mp3')); } catch { /* missing file is already unavailable */ }
      } else throw new BandError('未知操作');
    }
    this.changed(); this.tick();
  }
  adminList() {
    return { state: this.state(), applications: this.db.prepare(`select r.*,a.name,a.user,a.role,
      (select real_name from students where acct=a.id and status='ok' order by id desc limit 1) realName
      from band_applications r join accounts a on a.id=r.acct where kind='captain' order by at desc`).all() };
  }
  reviewCaptain(acct: number, ok: boolean, reason: string) {
    if (!this.db.prepare("select 1 from band_applications where acct=? and kind='captain' and status='pending'").get(acct)) throw new BandError('申请不存在或已处理');
    if (ok && (this.settings().captain || !this.student(acct))) throw new BandError('已有队长或申请人未通过学生认证');
    this.transaction(() => {
      this.db.prepare("update band_applications set status=?,reason=? where acct=? and kind='captain'").run(ok ? 'approved' : 'rejected', this.text(reason, 100), acct);
      if (ok) { this.db.prepare('update band_settings set captain=? where id=1').run(acct); this.db.prepare("update band_applications set status='rejected',reason='队长已由其他申请人担任' where kind='captain' and status='pending'").run(); }
    });
    this.changed(); this.tick();
  }
  revoke() { const s = this.settings(); this.setPlayback(s.current, this.position(s), false); this.db.exec('update band_settings set captain=null,enabled=0 where id=1'); this.changed(); }
  feedback(id: string, acct = 0, admin = false): BandFeedback {
    if (!this.rows().some(t => t.id === id)) throw new BandError('曲目不存在', 404);
    const votes = this.db.prepare('select value,count(*) n from band_votes v join accounts a on a.id=v.acct where track=? group by value').all(id) as { value: number; n: number }[];
    const comments = this.db.prepare(`select c.id,a.name,c.text,c.at,c.hidden from band_comments c join accounts a on a.id=c.acct where c.track=? ${admin ? '' : 'and c.hidden=0'} order by c.id desc limit 50`).all(id) as unknown as BandFeedback['comments'];
    return { track: id, likes: votes.find(v => v.value === 1)?.n ?? 0, dislikes: votes.find(v => v.value === -1)?.n ?? 0,
      vote: (this.db.prepare('select value from band_votes where track=? and acct=?').get(id, acct) as { value: number } | undefined)?.value ?? 0,
      comments: comments.map(c => ({ ...c, hidden: !!c.hidden })) };
  }
  react(id: string, acct: number, body: Record<string, unknown>, clean: (s: string) => string) {
    this.feedback(id, acct);
    if (body.op === 'vote') {
      if (body.value !== -1 && body.value !== 0 && body.value !== 1) throw new BandError('请选择点赞或踩');
      if (body.value === 0) this.db.prepare('delete from band_votes where track=? and acct=?').run(id, acct);
      else this.db.prepare('insert into band_votes values(?,?,?) on conflict(track,acct) do update set value=excluded.value').run(id, acct, body.value);
    } else if (body.op === 'comment') {
      const text = this.text(body.text, 201);
      if (!text || [...text].length > 200 || clean(text) !== text) throw new BandError('评价请填写 1–200 字，不要包含不合适的内容');
      this.db.prepare('insert into band_comments(track,acct,text,at) values(?,?,?,?)').run(id, acct, text, this.clock());
    } else throw new BandError('评价操作无效');
    this.changed(); return this.feedback(id, acct);
  }
  hideComment(id: number, hidden: boolean) {
    if (!this.db.prepare('update band_comments set hidden=? where id=?').run(hidden ? 1 : 0, id).changes) throw new BandError('评价不存在', 404);
    this.changed();
  }
  audio(id: string) { const track = this.rows().find(t => t.id === id); return track && existsSync(join(this.directory, id + '.mp3')) ? { file: join(this.directory, id + '.mp3'), bytes: track.bytes } : null; }
  /** Read-only ffprobe validates actual MP3 audio; extensions and browser-provided durations are not trusted. */
  async upload(acct: number, title: string, buffer: Buffer, admin = false, clean?: (s: string) => string) {
    if (!admin) this.captain(acct);
    const displayTitle = this.text(title, 50).trim() || '未命名曲目';
    if (clean && clean(displayTitle) !== displayTitle) throw new BandError('曲目名称中有不合适的文字');
    if (this.uploadBusy) throw new BandError('已有曲目正在处理，请稍后重试', 409);
    if (this.rows().length >= BAND_RULES.maxTracks) throw new BandError(`歌单最多 ${BAND_RULES.maxTracks} 首`);
    if (!buffer.length || buffer.length > BAND_RULES.maxBytes) throw new BandError('MP3 大小应在 20 MB 以内');
    this.uploadBusy = true; const id = randomUUID(), temp = join(this.directory, id + '.upload');
    try {
      writeFileSync(temp, buffer, { mode: 0o600, flag: 'wx' });
      const result = await exec(process.env.FFPROBE ?? 'ffprobe', ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-show_entries', 'format=format_name,duration:stream=codec_name,codec_type', '-of', 'json', temp], { timeout: 15000, maxBuffer: 100_000, windowsHide: true });
      const metadata = JSON.parse(result.stdout), duration = Number(metadata.format?.duration);
      if (metadata.format?.format_name !== 'mp3' || !metadata.streams?.some((s: { codec_name: string; codec_type: string }) => s.codec_name === 'mp3' && s.codec_type === 'audio') || !Number.isFinite(duration) || duration < 1 || duration > BAND_RULES.maxDuration) throw new BandError('请上传有效的 MP3 音频，时长为 1 秒至 12 分钟');
      if (!admin) this.captain(acct); // permission may change while ffprobe is running
      renameSync(temp, join(this.directory, id + '.mp3'));
      const pos = (this.db.prepare('select coalesce(max(pos),-1)+1 pos from band_tracks').get() as { pos: number }).pos;
      try { this.db.prepare('insert into band_tracks values(?,?,?,?,?)').run(id, displayTitle, duration, buffer.length, pos); }
      catch (error) { unlinkSync(join(this.directory, id + '.mp3')); throw error; }
      if (!this.settings().current) this.setPlayback(id, 0, false);
      this.changed(); this.tick();
    } catch (error) {
      if (error instanceof BandError) throw error;
      throw new BandError('无法读取这份 MP3，请检查文件后重试');
    } finally { if (existsSync(temp)) unlinkSync(temp); this.uploadBusy = false; }
  }
}
