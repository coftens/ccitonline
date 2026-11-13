import type { CloseUpDef } from '@cziu/shared';
import { closePanels } from '../Panels';
import { BookView } from './book';
import { ChalkView, LockView, type LockSpec } from './lock';
import { OBJECT_MODELS, ObjectView, objectsAvailable } from './objects';
import { sceneView } from './scenes';
import { PaperView } from './paper';
import { paperSound } from './sound';
import type { CloseView, ViewEnv } from './view';
import '@fontsource/long-cang/400.css';
import '@fontsource/ma-shan-zheng/400.css';
import './closeup.css';

export interface CloseUpHost {
  /** the effects volume, 0 … 1 */
  volume(): number;
  /** a prop has taken the foreground: stop walking, drop held keys */
  onOpen?(): void;
}
type Extra = (def: Extract<CloseUpDef, { kind: 'object' }>, env: ViewEnv) => CloseView | null;

const div = (cls: string, ...kids: (Node | string)[]) => { const e = document.createElement('div'); e.className = cls; e.append(...kids); return e; };
const button = (cls: string, label: string, title: string) => { const b = document.createElement('button'); b.className = cls; b.type = 'button'; b.textContent = label; b.title = title; b.setAttribute('aria-label', title); return b; };

/**
 * 实物特写: the stage a story prop is held up on — the world dims, the prop comes up into the light, and the player
 * pages, unfolds or turns it over; putting it down hands the story back. Like the story dialogue it owns every key and
 * tap while open (none reach the walk, the farm or a chase), Esc puts the prop down, and another panel opening over it
 * puts it down without running what was waiting for it.
 */
export class CloseUp {
  private readonly root: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly counter: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly prevBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly doneBtn: HTMLButtonElement;
  private view: CloseView | null = null;
  private onClose: (() => void) | undefined;
  private leaving = false;
  private frame = 0;
  private press: { id: number; x: number; y: number; t: number } | null = null;
  private readonly held = new Set<string>();
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  /** models the object close-ups add (they load three.js only when one is shown) */
  extra: Extra = (def, env) => ObjectView.create(def, env);

  constructor(private readonly host: CloseUpHost) {
    this.stage = div('cu-stage');
    this.counter = div('cu-counter');
    this.hint = div('cu-hint');
    this.prevBtn = button('cu-btn cu-prev', '‹', '上一页');
    this.nextBtn = button('cu-btn cu-next', '›', '下一页');
    this.doneBtn = button('cu-btn cu-done', '放下', '放下（Esc）');
    this.root = div('closeup', div('cu-shade'), this.stage, div('cu-bar', this.prevBtn, this.counter, this.nextBtn), div('cu-foot', this.hint, this.doneBtn));
    this.root.hidden = true;
    this.root.tabIndex = -1;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.prevBtn.addEventListener('click', (e) => { e.stopPropagation(); this.view?.prev(); this.sync(); });
    this.nextBtn.addEventListener('click', (e) => { e.stopPropagation(); this.view?.next(); this.sync(); });
    this.doneBtn.addEventListener('click', (e) => { e.stopPropagation(); void this.close(); });
    this.root.addEventListener('pointerdown', this.down);
    this.root.addEventListener('pointerup', this.up);
    this.root.addEventListener('pointercancel', () => { this.press = null; });
    for (const name of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove']) this.root.addEventListener(name, this.swallow, { passive: false });
    window.addEventListener('keydown', this.key, true);
    window.addEventListener('keyup', this.keyUp, true);
    window.addEventListener('resize', this.resize);
    // ink that bit into the paper, chalk that skipped over the board
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    defs.setAttribute('aria-hidden', 'true');
    defs.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    defs.innerHTML = `<filter id="cu-rough"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="2.2"/></filter>`
      + `<filter id="cu-chalk"><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" result="d"/><feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.2 1.7" result="a"/><feComposite in="d" in2="a" operator="in"/></filter>`;
    this.root.append(defs);
    document.body.append(this.root);
  }

  get open(): boolean { return !this.root.hidden; }

  /** models an object close-up can draw; without one the story reads its lines instead */
  readonly models = new Set<string>(OBJECT_MODELS);
  supports(def: CloseUpDef): boolean { return def.kind === 'scene' ? def.scene !== 'swans' && (def.scene !== 'shelf404' || objectsAvailable()) : def.kind !== 'object' || this.models.has(def.model) && objectsAvailable(); }

  /** Hold `def` up; `done` runs once it is put down by the player (not when something else takes over). */
  private get env(): ViewEnv { return { sound: (k) => paperSound(k, this.host.volume()), reduced: this.reduced.matches }; }

  show(def: CloseUpDef, done?: () => void) {
    const env = this.env;
    const view = def.kind === 'book' ? new BookView(def, env) : def.kind === 'paper' ? new PaperView(def, env) : def.kind === 'scene' ? sceneView(def, env, this.host.volume) : this.extra(def, env);
    if (!view) { done?.(); return; }
    const touch = matchMedia('(pointer: coarse)').matches;
    const hint = def.kind !== 'book' && def.caption ? def.caption : def.kind === 'book' ? (touch ? '点左右两边翻页' : '← → 翻页 · Esc 合上') : def.kind === 'paper' && def.back ? (touch ? '点一下翻面' : '空格翻面 · Esc 放下') : touch ? '' : 'Esc 放下';
    this.present(view, def.kind, hint, def.kind === 'book' ? '合上' : '放下', done);
  }

  /** A combination lock; `submit` gets the wheels once the handle is pulled (Esc walks away without trying). */
  lock(spec: LockSpec, submit: (code: string) => void) {
    const view = new LockView(spec, this.env, (code) => { this.onClose = () => submit(code); void this.close(); });
    this.present(view, 'lock', matchMedia('(pointer: coarse)').matches ? '上下拨动数字轮' : '拨动数字轮（滚轮 / ↑↓ / 直接按数字）· Enter 试试', '走开', undefined);
  }

  /** A name written in chalk under the question. */
  chalk(prompt: string, submit: (text: string) => void) {
    const view = new ChalkView(prompt, this.env, (text) => { this.onClose = () => submit(text); void this.close(); });
    this.present(view, 'chalk', 'Enter 写好 · Esc 放下粉笔', '放下', undefined);
  }

  private present(view: CloseView, kind: string, hint: string, doneLabel: string, done: (() => void) | undefined) {
    this.teardown();
    this.view = view;
    this.onClose = done;
    this.leaving = false;
    this.held.clear();
    closePanels(this.root);
    this.root.hidden = false;
    this.root.dataset.kind = kind;
    this.stage.append(view.el);
    this.host.onOpen?.();
    this.root.focus({ preventScroll: true });
    this.hint.textContent = hint;
    this.doneBtn.textContent = doneLabel;
    this.root.classList.remove('cu-out');
    void view.enter().then(() => this.sync());
    this.frame = requestAnimationFrame(this.tick);
  }

  /** Put it down (animated), then hand back to whatever was waiting. */
  async close() {
    const v = this.view;
    if (!v || this.leaving) return;
    this.leaving = true;
    this.root.classList.add('cu-out');
    await v.leave();
    if (this.view !== v) return;
    const done = this.onClose;
    this.teardown();
    done?.();
  }

  /** Gone at once, nothing run: the connection dropped, the player left, another panel took over. */
  cancel() { this.teardown(); }

  destroy() {
    this.teardown();
    window.removeEventListener('keydown', this.key, true);
    window.removeEventListener('keyup', this.keyUp, true);
    window.removeEventListener('resize', this.resize);
    this.root.remove();
  }

  private teardown() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.view?.destroy();
    this.view = null;
    this.onClose = undefined;
    this.leaving = false;
    this.press = null;
    this.root.hidden = true;
    this.root.classList.remove('cu-out');
  }

  private sync() {
    const v = this.view;
    if (!v) return;
    this.counter.textContent = v.status();
    this.prevBtn.disabled = v.busy || !v.canPrev();
    this.nextBtn.disabled = v.busy || !v.canNext();
    this.prevBtn.hidden = this.nextBtn.hidden = !v.canPrev() && !v.canNext() && !this.counter.textContent;
  }

  private tick = () => {
    // another surface replaced this one (Panels.closePanels hides the root): put the prop away without its callback
    if (this.root.hidden) { this.teardown(); return; }
    this.sync();
    this.frame = requestAnimationFrame(this.tick);
  };

  private resize = () => { this.view?.resize(); };

  private key = (e: KeyboardEvent) => {
    if (!this.open) return;
    e.stopImmediatePropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const v0 = this.view;
    // a field being written in keeps its keys (and the input method) — only Esc and Enter mean anything to the stage
    if (v0?.typing) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') { e.preventDefault(); void this.close(); }
      else if (e.key === 'Enter') { e.preventDefault(); (v0 as ChalkView).send(); }
      return;
    }
    e.preventDefault();
    if (e.key === 'Escape') { void this.close(); return; }
    if (!this.leaving && v0?.key?.(e)) { this.sync(); return; }
    if (e.repeat && !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const v = this.view;
    if (!v || this.leaving) return;
    if (e.key === 'Escape') { void this.close(); return; }
    if (this.held.has(e.code) && e.repeat) return;
    this.held.add(e.code);
    if (['ArrowRight', 'd', 'D', 'PageDown'].includes(e.key)) v.next();
    else if (['ArrowLeft', 'a', 'A', 'PageUp'].includes(e.key)) v.prev();
    else if (e.code === 'Space' || e.key === 'Enter') {
      // read on; at the end, the same key puts it down and the story carries on
      if (v.busy) return;
      if (v.canNext()) v.next(); else void this.close();
    }
    this.sync();
  };

  private keyUp = (e: KeyboardEvent) => { this.held.delete(e.code); };

  private swallow = (e: Event) => {
    if ((e.target as HTMLElement).closest?.('.cu-btn, input')) { e.stopPropagation(); return; }
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();
  };

  private down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('.cu-btn, input, .cu-wheel')) return;
    e.stopPropagation();
    if (!e.isPrimary) return;
    this.press = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
  };

  private up = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('.cu-btn')) return;
    e.stopPropagation();
    const p = this.press;
    this.press = null;
    const v = this.view;
    if (!p || p.id !== e.pointerId || !v || this.leaving) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { if (dx < 0) v.next(); else v.prev(); }
    else if (Math.hypot(dx, dy) < 12) {
      const r = this.stage.getBoundingClientRect();
      v.tap((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1);
    }
    this.sync();
  };
}
