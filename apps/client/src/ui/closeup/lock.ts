import { type CloseView, type ViewEnv, wait } from './view';

export type LockKind = 'drawer' | 'door' | 'padlock' | 'case';
export interface LockSpec { kind: LockKind; digits: number; prompt: string; /** the wheels as they were left last time */ last?: string }

const div = (cls: string, ...kids: (Node | string)[]) => { const e = document.createElement('div'); e.className = cls; e.append(...kids); return e; };
const LABEL: Record<LockKind, string> = { drawer: '拉抽屉', door: '压门把', padlock: '拽锁梁', case: '拉柜门' };

/**
 * A combination lock with number wheels: drag a wheel or roll it with the mouse wheel / ↑↓ / typed digits, ← → picks
 * the wheel, Enter or the handle tries it. The lock never knows the answer: the server does, and the story says what
 * happened; a wrong try only rattles the handle.
 */
export class LockView implements CloseView {
  readonly el: HTMLElement;
  readonly typing = false;
  private readonly rig: HTMLElement;
  private readonly wheels: { el: HTMLElement; strip: HTMLElement; v: number }[] = [];
  private readonly handle: HTMLElement;
  private sel = 0;
  private moving = false;
  private drag: { i: number; y: number; v: number } | null = null;

  constructor(spec: LockSpec, private readonly env: ViewEnv, private readonly submit: (code: string) => void) {
    this.rig = div(`cu-lock cu-lock-${spec.kind}`);
    const row = div('cu-wheels');
    for (let i = 0; i < spec.digits; i++) {
      const strip = div('cu-strip-digits', ...Array.from({ length: 30 }, (_, k) => div('cu-digit', String(k % 10))));
      const w = div('cu-wheel', strip, div('cu-wheel-shade'));
      w.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.select(i); this.drag = { i, y: e.clientY, v: this.wheels[i].v }; w.setPointerCapture(e.pointerId); });
      w.addEventListener('pointermove', (e) => { if (!this.drag || this.drag.i !== i) return; const step = Math.round((this.drag.y - e.clientY) / 26); this.set(i, this.drag.v + step); });
      w.addEventListener('pointerup', () => { this.drag = null; });
      w.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); this.select(i); this.set(i, this.wheels[i].v + (e.deltaY > 0 ? 1 : -1)); }, { passive: false });
      row.append(w);
      this.wheels.push({ el: w, strip, v: 0 });
    }
    this.handle = div('cu-handle');
    const pull = document.createElement('button');
    pull.type = 'button'; pull.className = 'cu-btn cu-pull'; pull.textContent = LABEL[spec.kind];
    pull.addEventListener('click', (e) => { e.stopPropagation(); void this.tryIt(); });
    this.rig.append(div('cu-lock-plate', div('cu-screw cu-s1'), div('cu-screw cu-s2'), div('cu-screw cu-s3'), div('cu-screw cu-s4'), row, this.handle), div('cu-lock-prompt', spec.prompt), pull);
    this.el = div('cu-lockstage', this.rig);
    (spec.last ?? '').split('').forEach((d, i) => { if (this.wheels[i] && /\d/.test(d)) this.set(i, Number(d), true); });
    this.select(0);
    this.rig.style.transform = 'translate3d(0, 60vh, 0) rotateX(40deg)';
  }

  get busy() { return this.moving; }
  get code() { return this.wheels.map((w) => ((w.v % 10) + 10) % 10).join(''); }

  private select(i: number) {
    this.sel = (i + this.wheels.length) % this.wheels.length;
    this.wheels.forEach((w, k) => w.el.classList.toggle('cu-sel', k === this.sel));
  }

  private set(i: number, v: number, quiet = false) {
    const w = this.wheels[i];
    if (!w || w.v === v) return;
    const was = ((w.v % 10) + 10) % 10;
    w.v = v;
    const d = ((v % 10) + 10) % 10;
    // round the back of the wheel from 9 to 0 without spinning the strip all the way back
    w.strip.style.transition = Math.abs(d - was) > 1 ? 'none' : '';
    w.strip.style.transform = `translateY(calc(var(--dh) * ${-(d + 10) + 1}))`;
    if (!quiet) this.env.sound('click');
  }

  /** keys the stage hands over first: true if used */
  key(e: KeyboardEvent): boolean {
    if (/^\d$/.test(e.key)) { this.set(this.sel, Number(e.key)); this.select(this.sel + 1); return true; }
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { this.set(this.sel, this.wheels[this.sel].v - 1); return true; }
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { this.set(this.sel, this.wheels[this.sel].v + 1); return true; }
    if (e.key === 'Enter' || e.code === 'Space') { void this.tryIt(); return true; }
    return false;
  }

  private async tryIt() {
    if (this.moving) return;
    this.moving = true;
    this.env.sound('click');
    this.handle.classList.add('cu-tug');
    this.env.sound('creak');
    await wait(520);
    this.handle.classList.remove('cu-tug');
    this.moving = false;
    this.submit(this.code);
  }

  async enter() {
    await wait(20);
    this.env.sound('pick');
    this.rig.style.transition = 'transform .55s cubic-bezier(.2,.85,.25,1)';
    this.rig.style.transform = 'translate3d(0,0,0) rotateX(6deg)';
    await wait(560);
  }
  async leave() {
    this.rig.style.transition = 'transform .4s cubic-bezier(.5,0,.75,0), opacity .35s';
    this.rig.style.transform = 'translate3d(0, 60vh, 0) rotateX(40deg)';
    this.rig.style.opacity = '0';
    await wait(420);
  }
  next() { this.select(this.sel + 1); }
  prev() { this.select(this.sel - 1); }
  canNext() { return false; }
  canPrev() { return false; }
  status() { return ''; }
  tap() { /* the wheels and the handle take their own taps */ }
  resize() { /* sized in CSS */ }
  destroy() { this.el.remove(); }
}

/** A name to answer with: chalk on the board, typed (any input method) into the line under the question. */
export class ChalkView implements CloseView {
  readonly el: HTMLElement;
  readonly typing = true;
  private readonly rig: HTMLElement;
  private readonly input: HTMLInputElement;

  constructor(prompt: string, private readonly env: ViewEnv, private readonly submit: (text: string) => void) {
    this.input = document.createElement('input');
    this.input.className = 'cu-chalk-in';
    this.input.maxLength = 24;
    this.input.autocomplete = 'off';
    this.input.setAttribute('aria-label', prompt);
    this.input.addEventListener('input', () => this.env.sound('pen'));
    const done = document.createElement('button');
    done.type = 'button'; done.className = 'cu-btn cu-pull'; done.textContent = '写好了';
    done.addEventListener('click', (e) => { e.stopPropagation(); this.send(); });
    this.rig = div('cu-boardrig', div('cu-board-face', div('cu-chalk-q', prompt), div('cu-chalk-line', this.input)), done);
    this.el = div('cu-lockstage', this.rig);
    this.rig.style.transform = 'translate3d(0, 60vh, 0)';
  }
  get busy() { return false; }
  send() { const t = this.input.value.trim(); if (t) this.submit(t); }
  async enter() {
    await wait(20);
    this.rig.style.transition = 'transform .5s cubic-bezier(.2,.85,.25,1)';
    this.rig.style.transform = 'translate3d(0,0,0)';
    await wait(520);
    this.input.focus({ preventScroll: true });
  }
  async leave() { this.rig.style.transition = 'transform .35s ease-in, opacity .3s'; this.rig.style.transform = 'translate3d(0, 50vh, 0)'; this.rig.style.opacity = '0'; await wait(380); }
  next() {} prev() {}
  canNext() { return false; } canPrev() { return false; }
  status() { return ''; }
  tap() { this.input.focus({ preventScroll: true }); }
  resize() {}
  destroy() { this.el.remove(); }
}

/** what the prompt says about the lock: three parts or 三位 → three wheels */
export function lockDigits(prompt: string): number | null {
  const parts = prompt.split(/[·・]/).length;
  if (parts >= 2) return parts;
  const m = /([二三四五六])位/.exec(prompt);
  return m ? '二三四五六'.indexOf(m[1]) + 2 : null;
}
