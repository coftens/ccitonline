import { isRoomNumber, isStudentDorm, type DormRoomMessage, type DormRoomNumber, type DormRoomRef, type DormRoomRequest, type InteriorRoom } from '@cziu/shared';
import { Sheet, btn, h } from './Sheet';
import '../dormRooms.css';

type RoomHere = DormRoomRef & { building: string };
interface Options {
  current(): RoomHere | null; student(): boolean; loggedIn(): boolean; online(): boolean;
  send(message: DormRoomRequest): void; verify(): void;
}
const key = (r: Pick<DormRoomRef, 'b' | 'f'>) => `${r.b}:${r.f}`;
const same = (a: DormRoomRef | null, b: DormRoomRef | null) => !!a && !!b && key(a) === key(b) && a.room === b.room;

/** Player-written labels are a separate layer: authored room IDs/geometry never change. */
export class DormRoomsUI {
  private readonly floors = new Map<string, Map<number, DormRoomNumber>>();
  private readonly ready = new Set<string>();
  private readonly sheet: Sheet;
  private readonly action: HTMLButtonElement;
  private editing: RoomHere | null = null;
  private draft = '';
  private revision = 0;
  private conflict = false;
  private pending: { id: string; timer: number; room: DormRoomRef } | null = null;
  private error = '';
  private saved = false;
  private availability = '';
  private input: HTMLInputElement | null = null;
  private saveButton: HTMLButtonElement | null = null;
  private preview: HTMLElement | null = null;
  private validation: HTMLElement | null = null;
  constructor(private readonly options: Options) {
    this.sheet = new Sheet('dorm-number-panel', '宿舍房号', [], (_tab, body) => this.render(body));
    this.sheet.el.setAttribute('role', 'dialog'); this.sheet.el.setAttribute('aria-modal', 'true'); this.sheet.el.setAttribute('aria-label', '宿舍房号');
    const prompt = document.getElementById('prompt')!;
    const group = h('div', { id: 'interaction-prompt' }); prompt.before(group); group.append(prompt);
    this.action = btn('填写房号', () => this.open()); this.action.id = 'dorm-room-action'; this.action.hidden = true; group.append(this.action);
    this.sheet.el.addEventListener('keydown', event => {
      if (event.key === 'Tab') {
        const fields = [...this.sheet.el.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')].filter(e => !e.hidden && e.offsetParent !== null);
        const first = fields[0], last = fields[fields.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }, true);
  }
  number(ref: DormRoomRef) { return this.floors.get(key(ref))?.get(ref.room); }
  label(b: string, f: number, room: InteriorRoom): string {
    return isStudentDorm(b, f, room) ? this.number({ b, f, room: room.id })?.number ?? '待编号' : room.f[Math.min(f, room.f.length - 1)][1];
  }
  receive(message: DormRoomMessage) {
    if (message.t === 'dorm-rooms') {
      const before = this.editing && this.number(this.editing)?.revision;
      const first = !this.ready.has(key(message));
      this.floors.set(key(message), new Map(message.rooms.map(r => [r.room, r]))); this.ready.add(key(message));
      if (this.editing && key(this.editing) === key(message)) {
        const latest = this.number(this.editing)?.revision ?? 0;
        if (latest !== this.revision && !this.pending) { this.conflict = true; this.saved = false; }
        if (!this.pending && (first || latest !== (before ?? 0))) void this.sheet.refresh();
      }
      return;
    }
    if (!this.pending || message.request !== this.pending.id) return;
    const applies = same(this.pending.room, this.editing);
    clearTimeout(this.pending.timer); this.pending = null;
    if (!applies) { void this.sheet.refresh(); return; }
    this.error = message.error ?? ''; this.saved = message.ok;
    const latest = this.editing && this.number(this.editing);
    if (message.ok) { this.revision = latest?.revision ?? this.revision; this.draft = latest?.number ?? this.draft; this.conflict = false; }
    else if ((latest?.revision ?? 0) !== this.revision) this.conflict = true;
    void this.sheet.refresh();
  }
  disconnected() {
    this.ready.clear();
    if (this.pending) { clearTimeout(this.pending.timer); this.pending = null; this.error = '连接中断，恢复后请核对房号再保存'; }
    void this.sheet.refresh();
  }
  update(showAction: boolean, mainOpensRoom: boolean) {
    const room = this.options.current(), record = room && this.number(room);
    this.action.parentElement!.hidden = !showAction;
    this.action.hidden = !room || !showAction || mainOpensRoom;
    this.action.textContent = record ? `房号 ${record.number} · 修改` : '填写房号';
    const availability = `${this.options.student()}:${this.options.loggedIn()}:${this.options.online()}:${same(room, this.editing)}`;
    if (availability !== this.availability) { this.availability = availability; void this.sheet.refresh(); }
  }
  open() {
    const room = this.options.current(); if (!room) return;
    this.editing = { ...room }; const current = this.number(room);
    this.draft = current?.number ?? ''; this.revision = current?.revision ?? 0;
    this.error = ''; this.conflict = false; this.saved = false;
    this.sheet.setTag(`${room.building} · ${room.f + 1}F`); this.sheet.open();
    requestAnimationFrame(() => { (this.input ?? this.sheet.el.querySelector<HTMLButtonElement>('.close'))?.focus(); this.input?.select(); });
  }
  private unavailable(): string {
    if (!same(this.options.current(), this.editing)) return '你已离开这间宿舍，请进入房间后再填写。';
    if (!this.options.online()) return '连接恢复后即可填写房号。';
    if (this.editing && !this.ready.has(key(this.editing))) return '正在同步这层宿舍的房号……';
    return '';
  }
  private render(body: HTMLElement) {
    const focused = this.input === document.activeElement, selection = this.input?.selectionStart ?? 0;
    body.replaceChildren(); this.input = null; this.saveButton = null; this.preview = null; this.validation = null;
    const room = this.editing; if (!room) return;
    const record = this.number(room), student = this.options.student(), unavailable = this.unavailable();
    const status = this.saved ? '房号已保存' : record ? '已编号 · 可共同更正' : '待编号 · 等你补全';
    const plate = h('div.dorm-number-plate', null, h('span.dorm-number-kicker', null, `${room.building} / ${room.f + 1}F`),
      h('div.dorm-number-digits', { 'aria-label': record ? `当前房号 ${record.number}` : '当前尚未编号' }, ...(record?.number ?? '———').split('').map(c => h('span', null, c))),
      h('span.dorm-number-caption', null, '学生宿舍'));
    body.append(h('div.dorm-number-status', { className: `dorm-number-status${this.saved ? ' is-saved' : ''}`, role: 'status' }, status), plate);
    if (record) body.append(h('p.dorm-number-credit', null, `${record.editor} 最近填写 · ${new Date(record.at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}（北京时间）`));
    if (!student) {
      body.append(h('p.dorm-number-help', null, '房号由校园认证同学共同填写。通过认证后，你也可以补全或更正这间宿舍的编号。'),
        btn(this.options.loggedIn() ? '前往校园认证' : '登录并完成校园认证', () => { this.sheet.close(); this.options.verify(); }, { cls: 'dorm-number-primary' }));
      return;
    }
    const input = this.input = h('input', { id: 'dorm-number-input', type: 'text', inputMode: 'numeric', maxLength: 3, pattern: '[0-9]{3}', autoComplete: 'off', spellcheck: false, value: this.draft, placeholder: '例如 305', 'aria-describedby': 'dorm-number-help dorm-number-validation' });
    this.preview = h('span.dorm-number-preview', null, '— — —');
    this.validation = h('p.dorm-number-validation', { id: 'dorm-number-validation', role: 'status', 'aria-live': 'polite' });
    this.saveButton = h('button.btn.dorm-number-primary', { type: 'submit' }, this.pending ? '正在保存…' : record ? '保存修改' : '挂上房号');
    const form = h('form.dorm-number-form', null, h('label', { htmlFor: input.id }, record ? '更正房号' : '填写真实房号'),
      h('div.dorm-number-input-row', null, input, this.preview),
      h('p.dorm-number-help', { id: 'dorm-number-help' }, '填写 3 位数字，请按实际门牌编号。其他校园认证同学也可更正。'), this.validation);
    if (this.conflict) form.append(h('div.dorm-number-conflict', { role: 'alert' },
      h('p', null, `房号已被其他同学改为 ${record?.number ?? '待编号'}。你填写的内容已保留，请先核对。`),
      btn('已核对，继续修改', () => { this.revision = record?.revision ?? 0; this.conflict = false; this.error = ''; void this.sheet.refresh(); })));
    if (this.error) form.append(h('p.dorm-number-error', { role: 'alert' }, this.error));
    if (unavailable) form.append(h('p.dorm-number-help', { role: 'status' }, unavailable));
    form.append(h('div.dorm-number-actions', null, btn(this.saved ? '完成' : '暂不修改', () => this.sheet.close(), { cls: 'dorm-number-dismiss' }), this.saveButton));
    // Only the save button submits; cancel/conflict acknowledgement must never write a room number.
    form.querySelectorAll<HTMLButtonElement>('button:not([type])').forEach(button => { button.type = 'button'; });
    form.addEventListener('submit', e => { e.preventDefault(); this.save(); });
    input.addEventListener('input', () => { this.draft = input.value; this.saved = false; this.validate(); });
    body.append(form); this.validate();
    if (focused && !input.disabled) requestAnimationFrame(() => { if (this.sheet.isOpen) { input.focus(); input.setSelectionRange(selection, selection); } });
  }
  private validate() {
    const valid = isRoomNumber(this.draft), changed = this.draft !== (this.editing && this.number(this.editing)?.number);
    if (this.preview) this.preview.textContent = valid ? this.draft.split('').join(' ') : '— — —';
    if (this.validation) {
      this.validation.textContent = this.draft && !valid ? '请输入恰好 3 位数字（0–9）。' : valid && !changed ? '这就是当前房号。' : ' ';
      this.validation.classList.toggle('is-invalid', !!this.draft && !valid);
    }
    const status = this.sheet.body.querySelector('.dorm-number-status');
    if (status) { status.textContent = this.saved ? '房号已保存' : this.editing && this.number(this.editing) ? '已编号 · 可共同更正' : '待编号 · 等你补全'; status.classList.toggle('is-saved', this.saved); }
    const dismiss = this.sheet.body.querySelector('.dorm-number-dismiss');
    if (dismiss) dismiss.textContent = this.saved ? '完成' : '暂不修改';
    this.input?.setAttribute('aria-invalid', String(!!this.draft && !valid));
    if (this.input) this.input.disabled = !!this.pending || !!this.unavailable();
    if (this.saveButton) this.saveButton.disabled = !valid || !changed || !!this.pending || this.conflict || !!this.unavailable();
  }
  private save() {
    if (!this.editing || !this.options.student() || this.unavailable() || this.pending || this.conflict || !isRoomNumber(this.draft)) return;
    if (this.number(this.editing)?.number === this.draft) return;
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
    this.pending = { id, room: { ...this.editing }, timer: window.setTimeout(() => {
      this.pending = null; this.error = '保存结果尚未确认，请等待连接恢复后核对房号。'; void this.sheet.refresh();
    }, 12000) };
    this.error = ''; this.options.send({ t: 'dorm-number', request: id, ...this.editing, number: this.draft, revision: this.revision });
    void this.sheet.refresh();
  }
}
