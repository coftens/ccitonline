import { CREDIT, GATES, GENDERS, GENDER_NAME, NET, ROLE_NAME, rankOf, type AccountProfile, type Gender, type SelfState } from '@cziu/shared';
import { byId } from '../hud';
import { openPanel, panelBack } from './Panels';
import { btn, flash, h, keepKeys } from './Sheet';
import { RegistrationGuide } from './RegistrationGuide';
import { StudentVerificationForm } from './StudentVerification';
import type { StudentVerificationResult } from '@cziu/shared';
import type { RegistrationGift } from '@cziu/shared';
import { Invitation } from './Invitation';
import { RegistrationWelcome } from './RegistrationWelcome';

export type AccountInfo = AccountProfile;

const API = `${import.meta.env.BASE_URL}campus/api/`;
const KEY = 'cziu.token';

function storedToken(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

/**
 * 登录 (M4): an optional account (账号 + 密码) on the game server. Logged in, the name is reserved, private chat
 * and follows work, and passport stamps follow the account. The session token lives in this browser.
 */
export class Account {
  private readonly guide: RegistrationGuide;
  private readonly invitation: Invitation;
  private readonly welcome: RegistrationWelcome;
  private sessionVersion = 0;
  private submitting = false;
  token: string | null = storedToken();
  me: AccountInfo | null = null;
  following: { id: number; name: string }[] = [];
  /** 第八批: reputation, credit, role … (the server pushes it over the game connection) */
  self: SelfState | null = null;
  /** 第九批 #12: 我的社团 (ui/Stalls.ts) */
  clubBox: () => HTMLElement | null = () => null;
  /** called after logging in / out / loading the account (token may be null) */
  onChange: (a: Account) => void = () => {};
  viewCard: () => void = () => {};
  private editor: { acct: number; el: HTMLDetailsElement; name: HTMLInputElement; gender: HTMLSelectElement } | null = null;
  private studentEditor: { acct: number; el: HTMLDetailsElement; form: StudentVerificationForm } | null = null;

  constructor(appearance: { current: () => number; wear: (look: number) => void }) {
    this.invitation = new Invitation({ account: () => this.me?.id ?? null, api: (method, path) => this.api(method, path) });
    this.welcome = new RegistrationWelcome({ account: () => this.me, api: (method, path) => this.api(method, path), changed: () => this.render() });
    this.guide = new RegistrationGuide({
      account: () => this.me,
      identity: () => ({ student: this.self?.role === 'student', pending: !!this.self?.pending }),
      currentLook: appearance.current,
      register: async (user, pass, name, gender) => {
        const invite = await this.invitation.registrationCode();
        const r = await this.call<{ token: string; account: AccountInfo; welcome: RegistrationGift }>('POST', 'register', { user, pass, name, gender, ...(invite ? { invite } : {}) });
        this.setToken(r.token); this.me = r.account; this.following = []; this.self = null;
        this.invitation.clearPending(); this.welcome.set(r.welcome);
        if (invite && !r.welcome.invited) flash('邀请未生效', '已收到普通报到礼');
        byId<HTMLInputElement>('login-pass').value = '';
        this.render(); this.onChange(this);
        void this.load(false);
        return r.account;
      },
      student: (name, sid, school, manualReview) => this.applyStudent(name, sid, school, manualReview),
      finished: look => { appearance.wear(look); void this.welcome.show(); },
      login: () => this.toggle(true),
      invitation: this.invitation.notice,
    });
    byId('more-login').addEventListener('click', () => this.toggle(true));
    byId('login-close').addEventListener('click', () => this.toggle(false));
    byId('login-go').addEventListener('click', () => void this.submit());
    byId('login-reg').addEventListener('click', () => {
      if (this.submitting) return;
      this.guide.start(byId<HTMLInputElement>('login-user').value.trim(), byId<HTMLInputElement>('login-pass').value);
      byId<HTMLInputElement>('login-pass').value = '';
    });
    byId('login-out').addEventListener('click', () => void this.logout());
    for (const id of ['login-user', 'login-pass']) {
      byId(id).addEventListener('keydown', (e) => {
        e.stopPropagation();
        if ((e as KeyboardEvent).key === 'Enter' && !(e as KeyboardEvent).isComposing) void this.submit();
        if ((e as KeyboardEvent).key === 'Escape' && !panelBack()) this.toggle(false);
      });
    }
    if (this.token) void this.load();
    keepKeys(byId('login'));
    window.addEventListener('storage', event => {
      if (event.key !== KEY || event.newValue === this.token) return;
      this.setToken(event.newValue, false); this.clearAccount();
      if (this.token) void this.load();
      else { this.render(); this.onChange(this); }
    });
  }

  get loggedIn(): boolean {
    return !!this.me;
  }

  toggle(show?: boolean) {
    const p = byId('login');
    p.hidden = show === undefined ? !p.hidden : !show;
    byId('more-panel').hidden = true;
    if (!p.hidden) {
      openPanel(p); this.render();
      if (this.me) { void this.invitation.refresh(); void this.welcome.restore(false); }
    }
  }

  /** A call to the game server's HTTP API with this account's token. */
  async api<T>(method: string, path: string, body?: unknown): Promise<T> {
    return this.call<T>(method, path, body);
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const version = this.sessionVersion;
    const r = await fetch(API + path, {
      method,
      headers: { 'content-type': 'application/json', ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (version !== this.sessionVersion) throw new Error('账号已切换，请重新操作');
    if (!r.ok) throw Object.assign(new Error(j.error ?? `出错了（${r.status}）`), { status: r.status });
    return j;
  }

  private async load(notify = true) {
    const version = this.sessionVersion;
    try {
      const r = await this.call<{ account: AccountInfo; following: { id: number; name: string }[]; self?: SelfState }>('GET', 'me');
      this.me = r.account;
      this.following = r.following;
      this.self = r.self ?? null;
    } catch (e) {
      if (version !== this.sessionVersion) return;
      // only a rejected token logs out; a server that is down keeps it for next time
      if ((e as { status?: number }).status === 401) this.setToken(null);
      this.me = null;
    }
    this.render();
    if (notify || !this.me) this.onChange(this);
    if (this.me) {
      this.invitation.clearPending();
      this.guide.resume();
      void this.welcome.restore(!this.guide.unfinished && !this.guide.isOpen);
    }
  }

  private setToken(t: string | null, persist = true) {
    if (this.token !== t) { this.sessionVersion++; this.invitation.reset(); this.welcome.reset(); }
    this.token = t;
    if (!persist) return;
    try {
      if (t) localStorage.setItem(KEY, t);
      else localStorage.removeItem(KEY);
    } catch { /* private mode */ }
  }

  private async submit() {
    if (this.submitting) return;
    this.submitting = true;
    const go = byId<HTMLButtonElement>('login-go'), register = byId<HTMLButtonElement>('login-reg');
    go.disabled = register.disabled = true;
    const user = byId<HTMLInputElement>('login-user').value.trim();
    const pass = byId<HTMLInputElement>('login-pass').value;
    const status = byId('login-status');
    status.textContent = '登录中……';
    try {
      const r = await this.call<{ token: string; account: AccountInfo }>('POST', 'login', { user, pass });
      this.setToken(r.token);
      this.invitation.clearPending();
      byId<HTMLInputElement>('login-pass').value = '';
      status.textContent = '';
      await this.load();
    } catch (e) {
      status.textContent = (e as Error).message === 'Failed to fetch' ? '连不上服务器' : (e as Error).message;
    } finally {
      this.submitting = false; go.disabled = register.disabled = false;
    }
  }

  async logout() {
    const pending = this.token ? this.call('POST', 'logout').catch(() => undefined) : Promise.resolve();
    this.setToken(null);
    this.clearAccount();
    this.render();
    this.onChange(this);
    await pending;
  }

  private clearAccount() {
    this.me = null;
    this.editor = null;
    this.studentEditor?.form.clear(); this.studentEditor = null;
    this.following = [];
    this.self = null;
    this.guide.resetSession();
  }

  /** Union of these stamps and the account's; returns the merged set (or null when not logged in). */
  async syncStamps(stamps: Record<string, number>): Promise<Record<string, number> | null> {
    if (!this.me) return null;
    try {
      const r = await this.call<{ stamps: Record<string, number> }>('PUT', 'me/stamps', { stamps });
      this.me.stamps = r.stamps;
      return r.stamps;
    } catch {
      return null;
    }
  }

  isFollowing(acct: number): boolean {
    return this.following.some((f) => f.id === acct);
  }

  async follow(acct: number, on: boolean): Promise<boolean> {
    try {
      const r = await this.call<{ following: { id: number; name: string }[] }>('POST', 'me/follow', { acct, on });
      this.following = r.following;
      this.render();
      return true;
    } catch {
      return false;
    }
  }

  render() {
    const me = this.me;
    byId('login-form').hidden = !!me;
    byId('login-me').hidden = !me;
    byId('more-login').textContent = me ? `账号：${me.name}` : '登录 / 注册';
    if (!me) return;
    const who = byId('login-who');
    who.replaceChildren();
    const line = (t: string, cls = '') => {
      const d = document.createElement('div');
      d.textContent = t;
      if (cls) d.className = cls;
      who.append(d);
    };
    line(me.name);
    line(`性别：${GENDER_NAME[me.gender ?? 'undisclosed']}`, 'dim');
    line(`账号 ${me.user} · ${new Date(me.created).toLocaleDateString('zh-CN')} 注册 · 护照 ${Object.keys(me.stamps).length} 枚章`, 'dim');
    line(this.following.length ? `关注：${this.following.map((f) => f.name).join('、')}` : '还没有关注任何人：点一下别的玩家就能关注', 'dim');
    who.append(this.profileEditor(me), btn('查看我的名片', () => this.viewCard()));
    if (this.welcome.unread) who.append(btn('查看欢迎礼包', () => void this.welcome.show(), { cls: 'account-welcome' }));
    who.append(this.invitation.render());
    if (this.guide.unfinished) who.append(h('div.me-stats', null,
      h('div', null, '校园报到还没完成，随时可以继续。'), btn('继续报到', () => this.guide.resume())));
    const s = this.self;
    if (!s) return;
    // 第八批: who I am, reputation and credit, what is still locked
    const r = rankOf(s.rep);
    const box = h('div.me-stats', null,
      h('div', null, h('b', null, ROLE_NAME[s.role]), s.role === 'student' ? h('span.ok', null, ' ✓ 已认证') : s.pending ? h('span.dim', null, ' · 认证审核中') : null),
      h('div', null, `声望 ${s.rep}（${r.name}${r.next ? `，再 ${r.next.at - s.rep} 升「${r.next.name}」` : ''}）· 今天 +${s.repToday}/30`),
      h('div', null, `信用 ${s.credit} / ${CREDIT.max}（${s.credit >= 90 ? '非常靠谱' : s.credit >= 70 ? '靠谱' : s.credit >= CREDIT.start ? '正常' : '偏低'}）· 每天在线满 10 分钟 +1`),
      h('div', null, `校园币 ${s.coins} · 饱腹 ${Math.round(s.hunger)}`),
    );
    const locks = (['rate', 'adopt'] as const).map((g) => {
      const G = GATES[g];
      const miss: string[] = [];
      if (G.role === 'student' && s.role !== 'student') miss.push('本校学生认证');
      if (s.rep < G.rep) miss.push(`声望还差 ${G.rep - s.rep}`);
      if (s.credit < G.credit) miss.push(`信用还差 ${G.credit - s.credit}`);
      return h('div.dim', null, `${G.what}：${miss.length ? miss.join('、') : '已解锁'}`);
    });
    box.append(...locks);
    who.append(box);
    if (s.role !== 'student' && !s.pending) who.append(this.studentForm());
    const club = this.clubBox();
    if (club) who.append(club);
  }

  applyProfile(profile: AccountInfo) {
    if (this.me?.id !== profile.id) return;
    this.me = profile;
    if (this.editor && !this.editor.el.open) {
      this.editor.name.value = profile.name; this.editor.gender.value = profile.gender;
    }
    this.render();
  }

  private profileEditor(me: AccountInfo): HTMLElement {
    if (this.editor?.acct === me.id) return this.editor.el;
    const name = h('input', { id: 'profile-name', maxLength: NET.NAME_MAX * 2, autocomplete: 'nickname', value: me.name });
    const gender = h('select', { id: 'profile-gender' }, ...GENDERS.map(value => h('option', { value }, GENDER_NAME[value])));
    gender.value = me.gender ?? 'undisclosed';
    const status = h('div.dim', { role: 'status', 'aria-live': 'polite' });
    const save = btn('保存个人资料', () => form.requestSubmit());
    save.type = 'button';
    const form = h('form.profile-form', { 'aria-label': '修改个人资料' },
      h('label', null, '昵称', name), h('label', null, '性别', gender),
      h('div.dim', null, `昵称公开显示，1–${NET.NAME_MAX} 个字；性别会显示在个人名片上。登录账号不变。`), status, save);
    const el = h('details.profile-editor', null, h('summary', null, '修改昵称和性别'), form);
    this.editor = { acct: me.id, el, name, gender };
    let saving = false;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (saving || this.me?.id !== me.id) return;
      const nickname = name.value.trim();
      if (!nickname || [...nickname].length > NET.NAME_MAX) { status.textContent = `昵称请填写 1–${NET.NAME_MAX} 个字`; return; }
      saving = true; save.disabled = true; status.textContent = '正在保存……';
      try {
        const result = await this.call<{ account: AccountInfo }>('PUT', 'me/profile', { name: nickname, gender: gender.value as Gender });
        this.applyProfile(result.account);
        name.value = result.account.name; gender.value = result.account.gender;
        status.textContent = '已保存'; flash('个人资料已更新');
      } catch (error) { status.textContent = (error as Error).message; }
      finally { saving = false; save.disabled = false; }
    });
    return el;
  }

  /** Match privately on the server; manual submission requires an explicit choice. */
  private async applyStudent(name: string, sid: string, school: string, manualReview = false): Promise<StudentVerificationResult> {
    const token = this.token, acct = this.me?.id;
    const result = await this.call<StudentVerificationResult & { self?: SelfState }>('POST', 'me/student', { name, sid, school, manualReview });
    if (this.token !== token || this.me?.id !== acct) throw new Error('账号已切换，请重新打开认证页面');
    if (result.status !== 'mismatch') {
      if (result.self) this.self = result.self;
      this.studentEditor?.form.clear(); this.studentEditor = null;
      this.render();
    }
    return result;
  }

  private studentForm(): HTMLElement {
    if (this.studentEditor?.acct === this.me!.id) return this.studentEditor.el;
    const form = new StudentVerificationForm({
      submit: (name, sid, school, manual) => this.applyStudent(name, sid, school, manual),
      complete: result => flash(result.message),
    });
    const el = h('details.student', null, h('summary', null, '认证本校学生'), form.el);
    this.studentEditor = { acct: this.me!.id, el, form };
    return el;
  }
}
