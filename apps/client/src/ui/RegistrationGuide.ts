import { GENDERS, GENDER_NAME, NET, isGender, type Gender } from '@cziu/shared';
import { CHAR_H, CHAR_W } from '../art/character';
import { buildAvatarSheet } from '../art/avatars';
import type { AccountInfo } from './Account';
import { AppearancePicker } from './AppearancePicker';
import { openPanel } from './Panels';
import { btn, h } from './Sheet';
import './RegistrationGuide.css';
import { StudentVerificationForm } from './StudentVerification';
import type { StudentVerificationResult } from '@cziu/shared';

const PROGRESS_KEY = 'cziu.registration';
type Step = 1 | 2 | 3;
interface Progress { acct: number; step: 2 | 3; look: number }
interface GuideHost {
  account: () => AccountInfo | null;
  identity: () => { student: boolean; pending: boolean };
  currentLook: () => number;
  register: (user: string, pass: string, name: string, gender: Gender) => Promise<AccountInfo>;
  student: (name: string, sid: string, school: string, manualReview: boolean) => Promise<StudentVerificationResult>;
  finished: (look: number) => void;
  login: () => void;
  invitation?: HTMLElement;
}

/** Registration creates the account once; optional student review and appearance finish the introduction. */
export class RegistrationGuide {
  private step: Step = 1;
  private look = 0;
  private busy = false;
  private activeAcct: number | null = null;
  private verifying = false;
  private readonly name = h('input', { id: 'register-name', maxLength: NET.NAME_MAX * 2, placeholder: `你希望大家怎么称呼你？`, autocomplete: 'nickname' });
  private readonly gender = h('select', { id: 'register-gender' },
    h('option', { value: '', disabled: true }, '请选择'), ...GENDERS.map(value => h('option', { value }, GENDER_NAME[value])));
  private readonly user = h('input', { id: 'register-user', maxLength: 20, autocomplete: 'username', placeholder: '3–20 位字母、数字或下划线' });
  private readonly pass = h('input', { id: 'register-pass', type: 'password', maxLength: 64, autocomplete: 'new-password', placeholder: '至少 6 位，请记住你的密码' });
  private verificationForm: StudentVerificationForm | null = null;
  private readonly body = h('div.sheet-body.onboarding-body');
  private readonly steps = h('ol.onboarding-steps', { 'aria-label': '注册步骤' });
  private readonly status = h('div.onboarding-status', { role: 'status', 'aria-live': 'polite' });
  private readonly actions = h('div.onboarding-actions');
  private readonly subtitle = h('div.onboarding-subtitle');
  private readonly closeButton = btn('返回登录', () => this.close());
  private readonly el = h('div.panel.sheet', { id: 'registration-guide', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'registration-title', hidden: true },
    h('div.book-clip'),
    h('div.card-head', null, h('span.card-title', { id: 'registration-title' }, '校园报到'), h('span.tag', null, '新玩家'), this.closeButton),
    this.subtitle, this.steps, this.body, h('div.onboarding-footer', null, this.status, this.actions));
  private next: () => void = () => {};

  constructor(private readonly host: GuideHost) {
    this.closeButton.classList.add('close');
    this.el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
      if (e.key === 'Enter' && !e.isComposing && e.target instanceof HTMLInputElement) { e.preventDefault(); this.next(); }
    });
    for (const type of ['keyup', 'keypress']) this.el.addEventListener(type, e => e.stopPropagation());
    document.body.append(this.el);
  }

  start(user: string, pass: string) {
    if (this.busy) return;
    if (this.resume()) return;
    this.step = 1; this.activeAcct = null; this.verifying = false;
    this.user.value = user; this.pass.value = pass;
    this.gender.value = '';
    try { this.name.value = localStorage.getItem('cziu.name') ?? ''; } catch { this.name.value = ''; }
    this.look = this.host.currentLook();
    this.show();
  }

  /** Only accounts with an unfinished guide in this browser resume; existing accounts go straight to campus. */
  resume(): boolean {
    const account = this.host.account();
    if (!account) return false;
    if (this.activeAcct === account.id) {
      if (!this.el.hidden) return false;
      openPanel(this.el);
      return true;
    }
    const progress = this.progress();
    if (!progress) return false;
    this.activeAcct = account.id; this.step = progress.step; this.look = progress.look;
    this.show();
    return true;
  }

  get unfinished() { return this.progress() !== null; }
  get isOpen() { return !this.el.hidden; }

  private progress(): Progress | null {
    const account = this.host.account();
    if (!account) return null;
    try {
      const progress = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? 'null') as Progress;
      if (!progress || progress.acct !== account.id || ![2, 3].includes(progress.step) || !Number.isInteger(progress.look) || progress.look < 0 || progress.look >= 1e6) return null;
      return progress;
    } catch { return null; }
  }

  resetSession() {
    this.el.hidden = true; this.activeAcct = null;
    this.pass.value = ''; this.clearStudentFields();
  }

  private close() {
    if (this.busy) return;
    this.el.hidden = true;
    if (this.step === 1) { this.pass.value = ''; this.host.login(); }
    else { this.activeAcct = null; this.clearStudentFields(); }
  }

  private saveProgress() {
    const account = this.host.account();
    if (!account || this.step === 1) return;
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify({ acct: account.id, step: this.step, look: this.look } satisfies Progress)); } catch { /* Storage may be unavailable. */ }
  }

  private advance(step: 2 | 3) {
    this.step = step; this.saveProgress(); this.show();
  }

  private show() {
    this.status.textContent = '';
    this.status.classList.remove('error');
    this.subtitle.textContent = this.step === 1 ? '用三个小步骤，准备好你的校园生活。' : `${this.host.account()?.name ?? ''}，欢迎来到像素常信。`;
    this.closeButton.textContent = this.step === 1 ? '返回登录' : '稍后继续';
    this.steps.replaceChildren(...['设置名字', '学生认证', '选择形象'].map((label, i) => {
      let mark = i + 1 < this.step ? '✓' : String(i + 1);
      if (i === 1 && this.step === 3 && !this.host.identity().student) {
        label = this.host.identity().pending ? '认证审核中' : '已跳过认证';
        mark = this.host.identity().pending ? '…' : '—';
      }
      const li = h('li', { className: i + 1 === this.step ? 'current' : i + 1 < this.step ? 'complete' : '', ...(i + 1 === this.step ? { 'aria-current': 'step' } : {}) },
        h('span', null, mark), label);
      return li;
    }));
    this.body.replaceChildren(); this.actions.replaceChildren(); this.body.scrollTop = 0;
    if (this.step === 1) this.registrationPage();
    else if (this.step === 2) this.studentPage();
    else this.appearancePage();
    openPanel(this.el);
    requestAnimationFrame(() => {
      if (this.step === 1) this.name.focus({ preventScroll: true });
      else this.body.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    });
  }

  private field(label: string, input: HTMLInputElement | HTMLSelectElement, hint?: string) {
    input.setAttribute('aria-label', label);
    if (hint) input.setAttribute('aria-describedby', `${input.id}-hint`);
    return h('label.onboarding-field', null, h('span', null, label), input, hint ? h('small.dim', { id: `${input.id}-hint` }, hint) : null);
  }

  private heading(title: string, detail: string) {
    return h('div.onboarding-heading', null, h('h2', { tabIndex: -1 }, title), h('p', null, detail));
  }

  private registrationPage() {
    const canvas = h('canvas', { width: CHAR_W, height: CHAR_H, 'aria-hidden': 'true' });
    canvas.getContext('2d')!.drawImage(buildAvatarSheet(this.look), 0, 0, CHAR_W, CHAR_H, 0, 0, CHAR_W, CHAR_H);
    const previewName = h('b', null, this.name.value.trim() || '你的校园名字');
    this.name.oninput = () => { previewName.textContent = this.name.value.trim() || '你的校园名字'; };
    const form = h('form.onboarding-form', { noValidate: true, 'aria-label': '创建校园账号' },
      this.field('校园名字', this.name, `公开显示，1–${NET.NAME_MAX} 个字；之后也可以修改。`),
      this.field('性别', this.gender, '显示在个人名片上，之后可以自行修改。'),
      this.field('登录账号', this.user, '用于下次登录，不会替代你的校园名字。'), this.field('设置密码', this.pass));
    form.addEventListener('submit', e => { e.preventDefault(); this.next(); });
    if (this.host.invitation) this.body.append(this.host.invitation);
    this.body.append(this.heading('先给自己起个名字', '名字会出现在人物头顶、聊天和社团名片里。'),
      h('div.onboarding-register-grid', null, form,
        h('aside.onboarding-passport', { 'aria-label': '校园通行卡预览' }, h('span', null, '像素常信'), h('div.onboarding-passport-rule'), canvas, previewName,
          h('span.dim', null, '校园通行卡'), h('small.dim', null, '下一步可选择是否认证学生'))));
    this.next = () => void this.perform('创建账号中……', async () => {
      const name = this.name.value.trim(), user = this.user.value.trim(), pass = this.pass.value;
      if (!name || [...name].length > NET.NAME_MAX || /[\u0000-\u001f<>]/.test(name)) { this.name.focus(); throw new Error(`校园名字请填写 1–${NET.NAME_MAX} 个字，不要包含换行或尖括号`); }
      if (!isGender(this.gender.value)) { this.gender.focus(); throw new Error('请选择性别，也可以选择不愿透露'); }
      if (!/^[A-Za-z0-9_]{3,20}$/.test(user)) { this.user.focus(); throw new Error('登录账号请填写 3–20 位字母、数字或下划线'); }
      if (pass.length < 6 || pass.length > 64) { this.pass.focus(); throw new Error('密码请填写 6–64 位'); }
      const account = await this.host.register(user, pass, name, this.gender.value);
      this.pass.value = ''; this.activeAcct = account.id;
      try { localStorage.setItem('cziu.name', account.name); } catch { /* Private mode. */ }
      this.advance(2);
    });
    this.status.textContent = '创建后即可登录，学生认证可稍后补办。';
    this.actions.append(btn('创建账号并继续', this.next, { cls: 'onboarding-primary' }));
  }

  private studentPage() {
    const identity = this.host.identity();
    this.body.append(this.heading('要认证为本校学生吗？', '姓名和学号匹配名单即可直接认证，也可以先进入校园。'));
    if (identity.student || identity.pending) {
      this.body.append(h('div.onboarding-note', null, h('b', null, identity.student ? '已认证为本校学生' : '认证资料已提交'),
        h('p', null, identity.student ? '你的学生身份已经生效，可以继续选择形象。' : '正在等待管理员审核，审核通过后会开放学生专属功能。')));
      this.next = () => this.advance(3);
      this.actions.append(btn('继续选择形象', this.next, { cls: 'onboarding-primary' }));
      return;
    }
    this.body.append(h('div.onboarding-benefits', null,
      h('span', null, '申请加入社团'), h('span', null, '评价校园食堂'), h('span', null, '参与学生专属活动')));
    if (!this.verifying) {
      const yes = btn('', () => { this.verifying = true; this.show(); }, { cls: 'onboarding-verify-choice' });
      yes.append(h('b', null, '我是本校学生'), h('span.dim', null, '填写姓名和学号，申请学生认证'), h('span', { 'aria-hidden': true }, '→'));
      this.body.append(yes, h('p.onboarding-hint', null, '暂时不认证也能自由逛校园、聊天和体验开放玩法；以后可在「校园菜单 → 账号」补办。'));
      this.next = () => { this.verifying = true; this.show(); };
    } else {
      this.verificationForm ??= new StudentVerificationForm({
        submit: (name, sid, school, manual) => this.host.student(name, sid, school, manual),
        complete: () => { this.clearStudentFields(); this.advance(3); },
        busy: busy => {
          this.busy = busy; this.closeButton.disabled = busy;
          this.actions.querySelectorAll<HTMLButtonElement>('button').forEach(button => { button.disabled = busy; });
        },
      }, 'register');
      this.verificationForm.el.classList.add('onboarding-student-form');
      this.body.append(this.verificationForm.el);
      this.next = () => void this.verificationForm?.submit();
    }
    this.actions.prepend(btn('暂时跳过', () => { this.clearStudentFields(); this.advance(3); }));
    this.status.textContent = '可跳过 · 以后随时补办';
  }

  private appearancePage() {
    this.body.append(this.heading('选一个喜欢的模样', '角色、配色和肤色都可以自由选择，之后还能在「形象」里换装。'));
    const picker = new AppearancePicker(this.look, look => { this.look = look; this.saveProgress(); });
    this.body.append(picker.el);
    this.next = () => {
      try { localStorage.removeItem(PROGRESS_KEY); } catch { /* Private mode. */ }
      this.el.hidden = true; this.activeAcct = null; this.clearStudentFields();
      this.host.finished(picker.look);
    };
    this.actions.append(btn('上一步', () => this.advance(2)), btn('完成并进入校园', this.next, { cls: 'onboarding-primary' }));
    const identity = this.host.identity();
    this.status.textContent = identity.student ? '本校学生 · 已认证' : identity.pending ? '学生认证审核中 · 不影响进入校园' : '校园玩家 · 学生认证可稍后补办';
  }

  private clearStudentFields() { this.verificationForm?.clear(); this.verificationForm = null; }

  private async perform(message: string, action: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true; this.status.textContent = message; this.status.classList.remove('error');
    this.el.setAttribute('aria-busy', 'true');
    this.el.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.disabled = true);
    try { await action(); }
    catch (e) {
      this.status.textContent = (e as Error).message === 'Failed to fetch' ? '连不上服务器，请稍后重试。' : (e as Error).message;
      this.status.classList.add('error');
    } finally {
      this.busy = false; this.el.removeAttribute('aria-busy');
      this.el.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.disabled = false);
    }
  }
}
