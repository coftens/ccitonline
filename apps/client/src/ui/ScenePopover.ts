import { h, keepKeys } from './Sheet';
import { farmPopupPlacement, type FarmPopupRect } from './FarmPopupPlacement';
import { PX_PER_M } from '../art/ground';
import { note } from './Card';

export interface ScenePopoverHooks {
  screen(x: number, y: number): { x: number; y: number } | null;
  pos(): { x: number; y: number };
}
type Prop = { ax: number; ay: number; width?: number; height?: number };
type Box = Prop & { root: HTMLElement; acct: number; line: number; x: number; y: number };
const MOVE_CLOSE = .12, DISMISS_TAP_MS = 700;
const HUD_CONTROLS = '#stick,#toolbar,#zoom-btns,#minimap,#map-btn,#nav-banner,#task-tracker,#season-hud,.hud-where,.farm-hud,.farm-top-controls';

/**
 * The small panel beside a prop in the scene. It never freezes the player and goes away on a step, an outside tap,
 * Esc, losing the window, or a change of account or line. The owner fills `root` and says when to drop it.
 */
export class ScenePopover {
  private box: Box | null = null;
  private openedAt = 0;
  private dismissedAt = -Infinity;

  constructor(private readonly hooks: ScenePopoverHooks, private readonly closed: () => void = () => undefined) {
    document.addEventListener('pointerdown', this.outside);
    document.addEventListener('keydown', this.escape, true);
    window.addEventListener('blur', this.blur);
  }

  get isOpen() { return !!this.box; }
  get root() { return this.box?.root ?? null; }

  private readonly outside = (event: PointerEvent) => {
    if (!this.box || this.box.root.contains(event.target as Node) || event.timeStamp <= this.openedAt + 1) return;
    if (event.target instanceof HTMLCanvasElement) this.dismissedAt = performance.now();
    this.close();
  };
  private readonly escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && this.box) { event.preventDefault(); this.close(); } };
  private readonly blur = () => this.close();

  /** The tap that dismissed a popover is spent: it must not also open a room card or walk the player off. */
  takeDismissTap() {
    const spent = performance.now() - this.dismissedAt < DISMISS_TAP_MS;
    this.dismissedAt = -Infinity;
    return spent;
  }

  /** width/height describe the prop's pixels, anchored at its bottom centre. */
  show(tag: string, label: string, acct: number, line: number, at: Prop) {
    this.close();
    const root = h(tag, { 'aria-label': label });
    for (const event of ['pointerdown', 'pointerup', 'click', 'dblclick', 'wheel']) root.addEventListener(event, e => e.stopPropagation());
    keepKeys(root);
    document.body.append(root);
    this.box = { root, acct, line, ...this.hooks.pos(), ax: at.ax, ay: at.ay, width: at.width, height: at.height };
    this.openedAt = performance.now();
    return root;
  }

  close() {
    if (!this.box) return;
    this.box.root.remove();
    this.box = null;
    this.closed();
  }

  /** False once the player has stepped away or the session under the panel has changed. */
  holds(acct: number | null, line: number) {
    const box = this.box, pos = this.hooks.pos();
    return !!box && box.acct === acct && box.line === line && Math.hypot(pos.x - box.x, pos.y - box.y) <= MOVE_CLOSE;
  }

  position() {
    const box = this.box;
    if (!box) return;
    const prop = this.hooks.screen(box.ax, box.ay), next = this.hooks.screen(box.ax + 1, box.ay), me = this.hooks.screen(box.x, box.y);
    if (!prop || !next || !me) return;
    const root = box.root, zoom = Math.abs(next.x - prop.x) / PX_PER_M;
    const controls = [...document.querySelectorAll<HTMLElement>(HUD_CONTROLS)].flatMap(el => {
      if (el.hidden || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') return [];
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 ? [rect] : [];
    });
    const target: FarmPopupRect = {
      left: Math.min(me.x - 12 * zoom, prop.x - (box.width ?? 0) * zoom / 2),
      right: Math.max(me.x + 12 * zoom, prop.x + (box.width ?? 0) * zoom / 2),
      top: Math.min(me.y - 28 * zoom, prop.y - (box.height ?? 0) * zoom),
      bottom: Math.max(me.y, prop.y) + 4,
    };
    // A fixed heading may leave only the body scrolling. Include its clipped content without
    // expanding either box: that would reset scrollTop on the next frame.
    const body = root.querySelector<HTMLElement>('.scene-popover-body');
    const height = root.scrollHeight + root.offsetHeight - root.clientHeight + (body ? Math.max(0, body.scrollHeight - body.clientHeight) : 0);
    const placement = farmPopupPlacement({ x: me.x, y: me.y, bounds: target }, root.offsetWidth, height,
      { left: 12, right: innerWidth - 12, top: 12, bottom: innerHeight - 12 }, controls);
    if (!placement) { this.close(); note('缩小画面后再管理'); return; }
    const scrollTop = root.scrollTop, bodyScrollTop = body?.scrollTop ?? 0;
    root.style.maxHeight = `${placement.maxHeight}px`;
    root.style.left = `${placement.left}px`;
    root.style.top = `${placement.top}px`;
    root.scrollTop = scrollTop;
    if (body) body.scrollTop = bodyScrollTop;
  }

  destroy() {
    this.close();
    document.removeEventListener('pointerdown', this.outside);
    document.removeEventListener('keydown', this.escape, true);
    window.removeEventListener('blur', this.blur);
  }
}
