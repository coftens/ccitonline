import type { StudentVerificationResult } from '@cziu/shared';
import { h } from './Sheet';
import './StudentVerification.css';

export class StudentVerificationForm {
  readonly el: HTMLFormElement;
  private readonly name: HTMLInputElement;
  private readonly sid: HTMLInputElement;
  private readonly school: HTMLInputElement;
  private readonly status = h('div.student-verification-status', { role: 'status', 'aria-live': 'polite' });
  private readonly manual = h('button.btn', { type: 'button' }, '提交管理员审核');
  private readonly cancel = h('button.btn', { type: 'button' }, '暂不提交');
  private readonly choices = h('div.student-verification-choices', { hidden: true },
    h('p.dim', null, '可以修改上方资料后重新核验；确认填写无误，也可以交给管理员审核。'),
    h('div.student-verification-actions', null, this.manual, this.cancel));
  private readonly verify = h('button.btn.student-verification-primary', { type: 'submit' }, '核验姓名和学号');
  private busy = false;
  private mismatched = false;

  constructor(private readonly host: {
    submit: (name: string, sid: string, school: string, manualReview: boolean) => Promise<StudentVerificationResult>;
    complete: (result: StudentVerificationResult) => void;
    busy?: (busy: boolean) => void;
  }, prefix = 'student') {
    this.name = h('input', { id: `${prefix}-real-name`, maxLength: 20, autocomplete: 'name', placeholder: '请输入真实姓名', required: true });
    this.sid = h('input', { id: `${prefix}-student-id`, maxLength: 20, autocomplete: 'off', placeholder: '请输入学号', required: true });
    this.school = h('input', { id: `${prefix}-school`, maxLength: 30, autocomplete: 'off', placeholder: '选填' });
    const field = (label: string, input: HTMLInputElement) => h('label.student-verification-field', { htmlFor: input.id }, h('span', null, label), input);
    this.el = h('form.student-verification', { 'aria-label': '本校学生认证资料' },
      field('真实姓名', this.name), field('学号', this.sid), field('学院（选填）', this.school),
      h('p.dim', null, '姓名和学号与学校名单一致即可认证成功。资料仅用于身份核验，不会显示在公开名片上。'),
      this.status, this.choices, this.verify);
    this.el.addEventListener('submit', event => { event.preventDefault(); void this.submit(false); });
    this.manual.addEventListener('click', () => { if (this.mismatched) void this.submit(true); });
    this.cancel.addEventListener('click', () => {
      this.mismatched = false; this.choices.hidden = true;
      this.status.textContent = '未提交审核，可以修改资料后重新核验。';
    });
    this.el.addEventListener('input', () => {
      this.mismatched = false; this.choices.hidden = true; this.status.textContent = '';
    });
  }

  async submit(manualReview = false) {
    if (this.busy || !this.el.reportValidity()) return;
    this.busy = true; this.host.busy?.(true); this.el.setAttribute('aria-busy', 'true');
    this.setDisabled(true); this.status.classList.remove('error');
    this.status.textContent = manualReview ? '正在提交审核……' : '正在核验姓名和学号……';
    try {
      const result = await this.host.submit(this.name.value.trim(), this.sid.value.trim(), this.school.value.trim(), manualReview);
      this.status.textContent = result.message;
      this.mismatched = result.status === 'mismatch'; this.choices.hidden = !this.mismatched;
      if (this.mismatched) this.verify.textContent = '重新核验';
      else this.host.complete(result);
    } catch (error) {
      this.status.textContent = (error as Error).message === 'Failed to fetch' ? '连不上服务器，请稍后重试。' : (error as Error).message;
      this.status.classList.add('error');
    } finally {
      this.busy = false; this.setDisabled(false); this.el.removeAttribute('aria-busy'); this.host.busy?.(false);
    }
  }

  private setDisabled(disabled: boolean) {
    this.el.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button').forEach(el => { el.disabled = disabled; });
  }
  clear() { this.name.value = ''; this.sid.value = ''; this.school.value = ''; this.mismatched = false; this.choices.hidden = true; }
}
