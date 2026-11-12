import type { CloseUpDef } from '@cziu/shared';
import { renderBlocks } from './blocks';
import { type CloseView, type ViewEnv, ease, tween, wait } from './view';

type PaperDef = Extract<CloseUpDef, { kind: 'paper' }>;
/** width / height, and the largest it is ever drawn (px wide) */
const SHAPE: Record<PaperDef['style'], [number, number]> = {
  note: [.8, 360], lined: [.76, 420], notice: [.72, 520], ticket: [2.3, 470], card: [1.62, 500], form: [.71, 520], photo: [1.42, 560],
  letter: [.72, 520], newspaper: [.7, 560], calendar: [.78, 480], kraft: [.74, 480], board: [1.75, 760], wood: [1.6, 680], screen: [1.33, 620],
};

const div = (cls: string, ...kids: (Node | string)[]) => { const e = document.createElement('div'); e.className = cls; e.append(...kids); return e; };

/**
 * A sheet of paper on the close-up stage. A folded one comes up as a little packet and opens fold by fold (the writing
 * was folded inside, so it shows only once the last fold opens); a two-sided one turns over; `seep` makes the back's
 * writing come through slowly, as if someone were writing it now.
 */
export class PaperView implements CloseView {
  readonly el: HTMLElement;
  private readonly rig: HTMLElement;
  private readonly sheet: HTMLElement;
  private readonly front: HTMLElement;
  private readonly back: HTMLElement | null;
  private w = 0;
  private h = 0;
  private flipped = false;
  private moving = false;
  private unfolded = false;

  constructor(private readonly def: PaperDef, private readonly env: ViewEnv) {
    this.el = div(`cu-paperstage cu-ps-${def.style}`);
    this.rig = div('cu-prig');
    this.front = this.side(def.front, 'cu-sfront');
    this.back = def.back ? this.side(def.back, 'cu-sback') : this.side([], 'cu-sback cu-blank');
    this.sheet = div('cu-sheet', this.front, this.back);
    if (def.fold) this.sheet.classList.add(`cu-creased-${def.fold}`);
    if (def.wear) this.sheet.classList.add(`cu-wear-${def.wear}`);
    this.rig.append(div('cu-paper-shadow'), this.sheet);
    this.el.append(this.rig);
    if (def.seep && def.back) this.back.classList.add('cu-seep');
    this.resize();
    this.rig.style.transform = 'translate3d(0, 70vh, 0) rotateX(50deg) rotateZ(9deg) scale(.8)';
  }

  get busy() { return this.moving; }

  private side(blocks: PaperDef['front'], cls: string): HTMLElement {
    const inner = renderBlocks(blocks, div('cu-paper-in'));
    let n = 0;
    for (const c of inner.children) if (!c.classList.contains('cu-space')) (c as HTMLElement).style.setProperty('--i', String(n++));
    return div(`cu-side ${cls}`, inner);
  }

  resize() {
    const [ratio, max] = SHAPE[this.def.style], k = this.def.ratio ?? ratio;
    let w = Math.min(innerWidth * .88, max), h = w / k;
    const room = innerHeight * (innerWidth < 700 ? .66 : .74);
    if (h > room) { h = room; w = h * k; }
    this.w = Math.round(w); this.h = Math.round(h);
    this.el.style.setProperty('--sw', `${this.w}px`);
    this.el.style.setProperty('--sh', `${this.h}px`);
    this.el.style.setProperty('--u', `${(Math.min(this.w, this.h * .8) / 20).toFixed(2)}px`);
  }

  async enter() {
    const fold = this.unfolded ? 0 : this.def.fold ?? 0;
    this.env.sound('pick');
    if (!fold) {
      this.rig.style.transition = 'transform .6s cubic-bezier(.2,.85,.25,1)';
      this.rig.style.transform = 'translate3d(0,0,0) rotateX(8deg)';
      await wait(this.env.reduced ? 100 : 640);
    } else await this.unfold(fold);
    this.unfolded = true;
    if (this.def.seep && this.def.back) { await wait(700); await this.flip(); }
  }

  /** The packet, opened one fold at a time; the sheet itself takes over once it lies flat. */
  private async unfold(fold: 1 | 2) {
    const W = this.w, H = this.h;
    this.moving = true;
    this.sheet.style.visibility = 'hidden';
    const blank = () => div('cu-side cu-sback cu-blank cu-plain');
    const slice = (src: HTMLElement, x: number, y: number) => {
      const c = src.cloneNode(true) as HTMLElement;
      c.classList.remove('cu-seep');
      c.style.cssText += `;inset:auto;left:${-x}px;top:${-y}px;width:${W}px;height:${H}px;transform:none;backface-visibility:visible`;
      return c;
    };
    const box = (cls: string, x: number, y: number, w: number, h: number, ...kids: Node[]) => {
      const e = div(cls, ...kids);
      Object.assign(e.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
      return e;
    };
    const fold1 = div('cu-foldrig');
    const leftHalf = box('cu-panel', 0, 0, W / 2, H, slice(this.front, 0, 0));
    const flap = box('cu-flap cu-flap-v', W / 2, 0, W / 2, H,
      box('cu-flapface', 0, 0, W / 2, H, slice(this.front, W / 2, 0)),
      box('cu-flapface cu-flapback', 0, 0, W / 2, H, this.back && this.def.back ? slice(this.back, 0, 0) : blank()));
    fold1.append(leftHalf, flap);
    this.rig.append(fold1);
    flap.style.transform = 'rotateY(-179.4deg)';
    let packet: HTMLElement | null = null;
    if (fold === 2) {
      // folded once more, bottom up: until that opens only the outside (plain paper) shows
      fold1.style.visibility = 'hidden';
      packet = div('cu-foldrig');
      const top = box('cu-panel', 0, 0, W / 2, H / 2, blank());
      const bottom = box('cu-flap cu-flap-h', 0, H / 2, W / 2, H / 2, box('cu-flapface', 0, 0, W / 2, H / 2, blank()), box('cu-flapface cu-flapback-h', 0, 0, W / 2, H / 2, blank()));
      bottom.style.transform = 'rotateX(179.4deg)';
      packet.append(top, bottom);
      this.rig.append(packet);
    }
    // bring the packet up into the light
    const x0 = W / 4, y0 = fold === 2 ? H / 4 : 0;
    this.rig.style.transition = 'transform .6s cubic-bezier(.2,.85,.25,1)';
    this.rig.style.transform = `translate3d(${x0}px, ${y0}px, 0) rotateX(8deg)`;
    await wait(this.env.reduced ? 100 : 700);
    const ms = this.env.reduced ? 180 : 620;
    if (packet) {
      this.env.sound('unfold');
      const bottom = packet.querySelector<HTMLElement>('.cu-flap-h')!;
      await tween(ms, (t) => {
        const e = ease(t);
        bottom.style.transform = `rotateX(${179.4 * (1 - e)}deg) translateZ(${Math.sin(t * Math.PI) * 4}px)`;
        this.rig.style.transition = 'none';
        this.rig.style.transform = `translate3d(${x0}px, ${y0 * (1 - e)}px, 0) rotateX(8deg)`;
      });
      packet.remove();
      fold1.style.visibility = '';
      await wait(160);
    }
    this.env.sound('unfold');
    await tween(ms + 80, (t) => {
      const e = ease(t);
      flap.style.transform = `rotateY(${-179.4 * (1 - e)}deg) translateZ(${Math.sin(t * Math.PI) * 5}px)`;
      flap.style.setProperty('--shade', (Math.sin(t * Math.PI) * .25).toFixed(3));
      this.rig.style.transition = 'none';
      this.rig.style.transform = `translate3d(${x0 * (1 - e)}px, 0, 0) rotateX(8deg)`;
    });
    fold1.remove();
    this.sheet.style.visibility = '';
    this.moving = false;
  }

  private async flip() {
    if (this.moving) return;
    this.moving = true;
    this.flipped = !this.flipped;
    this.env.sound('flip');
    this.sheet.style.transform = `rotateY(${this.flipped ? 180 : 0}deg)`;
    if (this.flipped && this.def.seep) this.back?.classList.add('cu-seeping');
    await wait(this.env.reduced ? 150 : 700);
    this.moving = false;
  }

  canNext() { return !!this.def.back && !this.flipped; }
  canPrev() { return !!this.def.back && this.flipped; }
  next() { if (this.canNext()) void this.flip(); }
  prev() { if (this.canPrev()) void this.flip(); }
  tap() { if (this.def.back) void this.flip(); }
  status() { return this.def.back ? (this.flipped ? '背面' : '正面') : ''; }

  async leave() {
    while (this.moving) await wait(40);
    this.env.sound('set');
    this.rig.style.transition = 'transform .42s cubic-bezier(.5,0,.75,0), opacity .38s .05s';
    this.rig.style.transform = 'translate3d(0, 72vh, 0) rotateX(46deg) rotateZ(-6deg) scale(.86)';
    this.rig.style.opacity = '0';
    await wait(440);
  }

  destroy() { this.el.remove(); }
}
