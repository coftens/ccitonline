import { BAND_RULES, bandScheduleLabel, type BandMine, type BandMode, type BandState, type BandFeedback } from '@cziu/shared';
import type { Account } from './Account';
import { Sheet, btn, flash, h } from './Sheet';

const MODE: Record<BandMode, string> = { order: '顺序播放', repeat: '单曲循环', shuffle: '随机播放' };
const duration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
export class BandUI {
  state: BandState | null = null;
  private mine: BandMine | null = null;
  private feedback: BandFeedback | null = null;
  private readonly drafts = new Map<string, string>();
  private busy = false;
  private loading = false;
  private readonly sheet: Sheet;
  private readonly status = h('div.band-status', { 'aria-live': 'polite' });
  private refreshAt = 0;
  constructor(private readonly account: Account, private readonly navigate: (x: number, y: number, name: string) => void) {
    this.sheet = new Sheet('band-panel', '果子乐队', ['演出', '乐评', '加入乐队', '歌单管理', '队员管理'], (tab, body) => this.render(tab, body));
    this.sheet.el.setAttribute('aria-label', '果子乐队'); this.sheet.el.querySelector('.card-head')!.after(this.status);
    document.getElementById('more-panel')?.append(h('section', null, h('h4', null, '音乐广场'), h('div.hud-menu-grid', null, btn('果子乐队', () => this.open()))));
  }
  receive(state: BandState) {
    const previous = this.state; this.state = state;
    const title = state.tracks.find(t => t.id === state.current)?.title;
    this.status.textContent = state.playing && title ? `正在演奏：${title} · ${MODE[state.mode]}` : !state.daytime ? `演出休息中 · 每天 ${bandScheduleLabel(state.schedule)} 演出（北京时间）` : !state.tracks.length ? '歌单等待队长上传' : '演出已暂停';
    if (this.sheet.isOpen && previous?.revision !== state.revision && !this.busy && !this.editing()) void this.load();
  }
  identityChanged() { this.mine = null; this.feedback = null; this.drafts.clear(); if (this.sheet.isOpen) void this.load(); }
  update() {
    if (this.sheet.isOpen && performance.now() > this.refreshAt && !this.busy && !this.editing()) { this.refreshAt = performance.now() + 10000; void this.load(); }
  }
  private editing() { return this.sheet.el.contains(document.activeElement) && document.activeElement?.matches('input, textarea, select'); }
  open() { this.sheet.open('演出'); void this.load(); }
  private async load() {
    if (this.loading) return; this.loading = true;
    try {
      const token = this.account.token;
      const [state, mine] = await Promise.all([this.account.api<BandState>('GET', 'band'), token ? this.account.api<BandMine>('GET', 'band/me') : null]);
      if (token !== this.account.token) return;
      const draftTrack = this.feedback && this.drafts.get(this.feedback.track) && state.tracks.some(t => t.id === this.feedback!.track) ? this.feedback.track : null;
      const feedback = draftTrack || state.current;
      const loaded = feedback ? await this.account.api<BandFeedback>('GET', `band/tracks/${feedback}/feedback`) : null;
      if (token !== this.account.token) return;
      this.feedback = loaded;
      this.state = state; this.mine = mine; this.receive(state); await this.sheet.refresh();
    } catch (error) { flash('乐队信息暂时无法载入', (error as Error).message); }
    finally { this.loading = false; }
  }
  private async act(body: Record<string, unknown>) {
    if (this.busy) return; this.busy = true;
    try {
      const result = await this.account.api<{ state: BandState; mine: BandMine }>('POST', 'band/action', body);
      this.mine = result.mine; this.receive(result.state); flash('乐队设置已更新');
    } catch (error) { flash((error as Error).message); }
    finally { this.busy = false; await this.load(); }
  }
  private async react(track: string, body: Record<string, unknown>) {
    if (this.busy) return; this.busy = true;
    try { this.feedback = await this.account.api<BandFeedback>('POST', `band/tracks/${track}/feedback`, body); if (body.op === 'comment') { this.drafts.delete(track); flash('评价已发表'); } }
    catch (error) { flash((error as Error).message); }
    finally { this.busy = false; void this.sheet.refresh(); }
  }
  private render(tab: string, body: HTMLElement) {
    body.replaceChildren(); const s = this.state, me = this.mine;
    if (!s) { body.append(h('p', null, '正在读取乐队信息……')); return; }
    if (tab === '演出') {
      body.append(h('div.band-intro', null, h('b', null, '下沉式音乐广场 · 果子乐队'), h('p', null, `每天 ${bandScheduleLabel(s.schedule)}（北京时间）。12 米内正常音量，12–60 米随距离渐弱，离开范围恢复校园背景音乐。`),
        h('p.dim', null, '首次进入请点击画面开启声音。演出音量随“声音 → 音乐”调整；进入室内或剧情时暂停收听。'),
        btn('前往音乐广场', () => { this.sheet.close(); this.navigate(BAND_RULES.x - 11, BAND_RULES.y, BAND_RULES.name); })));
      body.append(h('p', null, `队长：${s.captain?.name ?? '等待审核认领'}`), h('p', null, `队员：${s.members.map(m => m.name).join('、') || '暂无'}`));
      if (!s.tracks.length) body.append(h('p.dim', null, '暂无曲目，队长或管理员可上传 MP3。'));
      for (const [i, track] of s.tracks.entries()) body.append(h('div.band-track', null, h('span', null, `${s.current === track.id ? '♫ ' : `${i + 1}. `}${track.title}`), h('span.dim', null, duration(track.duration))));
      return;
    }
    if (tab === '乐评') {
      const f = this.feedback, track = s.tracks.find(t => t.id === f?.track);
      if (!f || !track) { body.append(h('p', null, '还没有正在播放的曲目。')); return; }
      body.append(h('h4', null, `正在评价：${track.title}`), h('p.dim', null, '每个账号对一首歌保留一票，可改选或取消。'));
      if (s.current && s.current !== track.id) body.append(h('p.dim', null, '歌曲已切换，你正在撰写的评价仍属于上方这首。'),
        btn('改为评价当前音乐', () => { this.feedback = null; void this.load(); }));
      const vote = (value: number) => { if (!this.account.token) { this.sheet.close(); this.account.toggle(true); } else void this.react(track.id, { op: 'vote', value: f.vote === value ? 0 : value }); };
      body.append(h('div.band-controls', null, btn(`${f.vote === 1 ? '已赞' : '赞'} · ${f.likes}`, () => vote(1)), btn(`${f.vote === -1 ? '已踩' : '踩'} · ${f.dislikes}`, () => vote(-1))));
      if (this.account.token) {
        const text = h('textarea', { maxLength: 200, rows: 3, value: this.drafts.get(track.id) ?? '', 'aria-label': '音乐评价', placeholder: '分享你的听感，最多 200 字' });
        text.addEventListener('input', () => this.drafts.set(track.id, text.value));
        body.append(text, btn('发表评价', () => void this.react(track.id, { op: 'comment', text: text.value })));
      } else body.append(h('p.dim', null, '登录后可以点赞、踩和评价。'));
      if (!f.comments.length) body.append(h('p.dim', null, '还没有评价。'));
      for (const c of f.comments) body.append(h('div.band-request', null, h('b', null, c.name), h('span.dim', null, ` · ${new Date(c.at).toLocaleString('zh-CN')}`), h('p', null, c.text)));
      return;
    }
    if (!this.account.token) { body.append(h('p', null, '登录后可申请加入果子乐队。'), btn('登录账号', () => { this.sheet.close(); this.account.toggle(true); })); return; }
    if (!me) { body.append(h('p', null, '正在读取你的乐队身份……')); return; }
    if (tab === '加入乐队') {
      if (me.role !== 'none') { body.append(h('p', null, `你是果子乐队的${me.role === 'captain' ? '队长' : '正式队员'}。`)); if (me.role === 'member') body.append(btn('退出乐队', () => { if (confirm('确定退出果子乐队？')) void this.act({ op: 'leave' }); })); return; }
      if (me.application) body.append(h('p', null, `${me.application.kind === 'captain' ? '队长' : '成员'}申请：${me.application.status === 'pending' ? '等待审核' : '未通过'}`), h('p.dim', null, me.application.reason));
      if (me.application?.status === 'pending') { body.append(btn('撤回申请', () => void this.act({ op: 'cancel' }))); return; }
      if (!me.student) { body.append(h('p', null, '和社团申请一样，请先在账号中完成本校学生认证。'), btn('打开账号', () => { this.sheet.close(); this.account.toggle(true); })); return; }
      const note = h('textarea', { rows: 4, maxLength: BAND_RULES.noteMax, placeholder: s.captain ? '介绍你的乐器、演出经历或加入理由' : '说明你与真实果子乐队的关系，以及队长身份的核实方式', 'aria-label': '申请说明' });
      body.append(h('p', null, s.captain ? '入队申请由队长审核。' : '队长申请由管理员核实身份后审核。'), note,
        btn(s.captain ? '提交入队申请' : '申请成为队长', () => void this.act({ op: s.captain ? 'join' : 'applyCaptain', note: note.value })));
      return;
    }
    if (me.role !== 'captain') { body.append(h('p', null, '这页由通过审核的队长管理。')); return; }
    if (tab === '队员管理') {
      body.append(h('h4', null, '待审核申请'));
      if (!me.requests.length) body.append(h('p.dim', null, '暂无入队申请。'));
      for (const r of me.requests) body.append(h('div.band-request', null, h('b', null, r.name), h('p', null, r.note),
        btn('同意', () => void this.act({ op: 'review', acct: r.acct, ok: true })), btn('驳回', () => void this.act({ op: 'review', acct: r.acct, ok: false }))));
      body.append(h('h4', null, '正式队员'));
      for (const r of s.members) body.append(h('div.band-track', null, h('span', null, r.name), btn('移出', () => { if (confirm(`移出队员「${r.name}」？`)) void this.act({ op: 'kick', acct: r.acct }); }),
        btn('转让队长', () => { if (confirm(`将队长身份转让给「${r.name}」？`)) void this.act({ op: 'transfer', acct: r.acct }); })));
      return;
    }
    const mode = h('select', { 'aria-label': '播放模式' }, ...Object.entries(MODE).map(([value, name]) => h('option', { value, selected: s.mode === value }, name)));
    mode.addEventListener('change', () => void this.act({ op: 'mode', mode: mode.value }));
    body.append(h('div.band-controls', null, mode, btn(s.enabled ? '暂停演出' : '开启演出', () => void this.act({ op: s.enabled ? 'pause' : 'play' })), btn('下一首', () => void this.act({ op: 'next' }))));
    const title = h('input', { maxLength: 50, placeholder: '曲目名称（可留空使用文件名）', 'aria-label': '曲目名称' });
    const file = h('input', { type: 'file', accept: '.mp3,audio/mpeg', 'aria-label': '选择 MP3' });
    const progress = h('p.dim', { 'aria-live': 'polite' });
    const upload = btn('上传 MP3', () => {
      const track = file.files?.[0];
      if (!track || !/\.mp3$/i.test(track.name)) { progress.textContent = '请选择 MP3 文件'; return; }
      if (track.size > BAND_RULES.maxBytes) { progress.textContent = '单曲不能超过 20 MB'; return; }
      this.busy = true; upload.disabled = true; progress.textContent = '正在上传并检查音频，请保持页面开启……';
      const xhr = new XMLHttpRequest(); xhr.open('POST', `${import.meta.env.BASE_URL}campus/api/band/tracks`); xhr.timeout = 120000;
      xhr.setRequestHeader('Authorization', `Bearer ${this.account.token}`); xhr.setRequestHeader('Content-Type', 'audio/mpeg');
      xhr.setRequestHeader('X-Track-Title', encodeURIComponent(title.value.trim() || track.name.replace(/\.mp3$/i, '')));
      xhr.upload.onprogress = event => { if (event.lengthComputable) progress.textContent = `上传 ${Math.round(event.loaded / event.total * 100)}% · 完成后检查格式`; };
      const done = (message: string) => { this.busy = false; upload.disabled = false; progress.textContent = message; };
      xhr.onload = () => { let result; try { result = JSON.parse(xhr.responseText); } catch { done('上传未成功，请稍后重试'); return; }
        if (xhr.status !== 200) { done(result.error ?? '上传失败'); return; } this.mine = result.mine; this.receive(result.state); done('上传完成'); flash('曲目已加入歌单'); void this.sheet.refresh(); };
      xhr.onerror = xhr.ontimeout = () => done('上传中断，请检查网络后重试'); xhr.send(track);
    });
    body.append(h('div.band-upload', null, h('p', null, `${s.tracks.length}/${BAND_RULES.maxTracks} 首 · 仅 MP3 · 单曲 ≤20 MB、≤12 分钟`), title, file, upload, progress));
    for (const [i, track] of s.tracks.entries()) {
      const move = (direction: number) => { const ids = s.tracks.map(t => t.id); [ids[i], ids[i + direction]] = [ids[i + direction], ids[i]]; void this.act({ op: 'reorder', ids }); };
      body.append(h('div.band-track', null, h('span', null, `${s.current === track.id ? '♫ ' : `${i + 1}. `}${track.title} · ${duration(track.duration)}`),
        btn('播放', () => void this.act({ op: 'select', id: track.id })), btn('↑', () => move(-1), { disabled: i === 0, title: '上移' }), btn('↓', () => move(1), { disabled: i === s.tracks.length - 1, title: '下移' }),
        btn('删除', () => { if (confirm(`从歌单删除「${track.title}」？`)) void this.act({ op: 'delete', id: track.id }); })));
    }
  }
}
