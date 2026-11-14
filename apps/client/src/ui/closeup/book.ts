import type { CloseBlock, CloseUpDef } from '@cziu/shared';
import { PRINT, renderBlocks, ruledLine, ruler } from './blocks';
import { type CloseView, type ViewEnv, ease, tween, wait } from './view';

type BookDef = Extract<CloseUpDef, { kind: 'book' }>;
const RATIO = { a5: .7, a4: .71, pocket: .64, ledger: .76 } as const;
/** depth between two leaves of the stack (px): enough to keep them apart, too little to see */
const Z = .45;
/** how far the boards stand out past the pages (px) */
const COVER_OVER = 7;

interface Leaf { el: HTMLElement; front: HTMLElement; back: HTMLElement; cover: boolean }
interface Strip { el: HTMLElement; front: HTMLElement; back: HTMLElement }

const div = (cls: string, ...kids: (Node | string)[]) => { const e = document.createElement('div'); e.className = cls; e.append(...kids); return e; };

/**
 * A bound book on the close-up stage: picked up closed, the cover swings open onto the endpaper and the 扉页, pages
 * turn one leaf at a time and bend as they go (the outer edge leads, the spine follows), and closing lays the whole
 * read stack back over in one movement. Wide screens see a spread; a phone held upright reads one page at a time and
 * the book slides under the view to the other page.
 *
 * Leaf 0 is the cover (outside / endpaper). Leaf j ≥ 1 holds content faces 2(j-1) (recto) and 2(j-1)+1 (verso).
 * With `turned` = k leaves over, the spread is leaf k-1's back on the left and leaf k's front (or the back board) on the
 * right.
 */
export class BookView implements CloseView {
  readonly el: HTMLElement;
  private readonly rig: HTMLElement;
  private readonly body: HTMLElement;
  private readonly castL: HTMLElement;
  private readonly castR: HTMLElement;
  private readonly edgeL: HTMLElement;
  private readonly edgeR: HTMLElement;
  private readonly leaves: Leaf[] = [];
  /** content faces in reading order: the page number printed on each (0 = none) */
  private readonly folio: number[] = [];
  /** content faces with nothing on them (the back of the 扉页, the padding at the end) */
  private readonly blank: boolean[] = [];
  private turned = 0;
  private side: 'L' | 'R' = 'R';
  private single = false;
  private pw = 0;
  private ph = 0;
  private moving = false;
  private queue: (() => Promise<void>)[] = [];
  private pages = 0;

  constructor(private readonly def: BookDef, private readonly env: ViewEnv) {
    this.el = div(`cu-bookstage cu-size-${def.size ?? 'a5'}`);
    this.rig = div('cu-rig');
    this.body = div('cu-book');
    this.castL = div('cu-cast cu-cast-l');
    this.castR = div('cu-cast cu-cast-r');
    this.edgeL = div('cu-edge cu-edge-l');
    this.edgeR = div('cu-edge cu-edge-r');
    this.rig.append(div('cu-book-shadow'), this.body);
    this.el.append(this.rig);
    this.build();
    this.resize();
    this.place(false, true);
  }

  get busy() { return this.moving || this.queue.length > 0; }
  private get L() { return this.leaves.length; }
  private ms(full: number) { return this.env.reduced ? Math.min(200, full) : full; }

  // ------------------------------------------------------------------------------------------- building the book

  private face(cls: string, content?: HTMLElement): HTMLElement {
    const f = div(`cu-face ${cls}`);
    if (content) f.append(content);
    return f;
  }

  private page(blocks: CloseBlock[] | null, n: number, verso: boolean): HTMLElement {
    const inner = div('cu-page-in');
    if (blocks) renderBlocks(blocks, inner);
    const f = this.face(`cu-page cu-paper-${this.def.paper ?? 'ruled'} ${verso ? 'cu-verso' : 'cu-recto'}`, inner);
    if (n) { const fo = div('cu-folio', String(n)); fo.style.fontFamily = PRINT; f.append(fo); }
    f.append(div('cu-gutter'));
    return f;
  }

  private build() {
    const d = this.def, c = d.cover;
    const tone = (e: HTMLElement) => { e.style.setProperty('--cover', c.color); e.style.setProperty('--worn', String(c.worn ?? .5)); return e; };
    const cover = tone(this.face(`cu-cover cu-mat-${c.material}`,
      div('cu-cover-in', c.emboss ? div('cu-emboss', c.emboss) : '', c.label ? div('cu-label', c.label) : '')));
    const endpaper = () => tone(this.face('cu-endpaper'));
    // content faces: the 扉页 and its blank back, then the pages, padded to whole leaves
    const content: HTMLElement[] = [];
    if (d.flyleaf) { content.push(this.page(d.flyleaf, 0, false), this.page(null, 0, true)); this.folio.push(0, 0); this.blank.push(false, true); }
    d.pages.forEach((p, i) => { content.push(this.page(p, i + 1, content.length % 2 === 1)); this.folio.push(i + 1); this.blank.push(false); });
    this.pages = d.pages.length;
    if (content.length % 2) { content.push(this.page(null, 0, true)); this.folio.push(0); this.blank.push(true); }
    this.leaves.push(this.leaf(cover, endpaper(), true));
    for (let i = 0; i < content.length; i += 2) this.leaves.push(this.leaf(content[i], content[i + 1], false));
    const board = tone(div('cu-board', endpaper()));
    this.body.append(board, this.edgeR, this.edgeL, this.castR, this.castL, ...this.leaves.map((l) => l.el));
    this.stack();
  }

  private leaf(front: HTMLElement, back: HTMLElement, cover: boolean): Leaf {
    front.classList.add('cu-front'); back.classList.add('cu-back');
    return { el: div(`cu-leaf${cover ? ' cu-leaf-cover' : ''}`, front, back), front, back, cover };
  }

  /** z order: unturned leaves stack down from the top on the right, turned ones up from the bottom on the left */
  private stack() {
    this.leaves.forEach((l, i) => {
      const t = i < this.turned;
      l.el.style.transition = 'none';
      l.el.style.transform = `translateZ(${(t ? i + 1 : this.L - i) * Z}px) rotateY(${t ? -180 : 0}deg)`;
      l.el.classList.toggle('cu-turned', t);
    });
    this.edgeL.style.setProperty('--n', String(Math.min(8, Math.max(0, this.turned - 1))));
    this.edgeR.style.setProperty('--n', String(Math.min(8, Math.max(0, this.L - this.turned))));
    this.edgeL.hidden = this.turned <= 1;
  }

  // ------------------------------------------------------------------------------------------- layout and camera

  resize() {
    const ratio = RATIO[this.def.size ?? 'a5'], vw = innerWidth, vh = innerHeight;
    this.single = !(vw >= 700 && vw / vh > 1.02);
    let ph: number, pw: number;
    if (this.single) { pw = Math.min(vw * .86, vh * .7 * ratio, 460); ph = pw / ratio; }
    else { ph = Math.min(vh * .78, 640); pw = ph * ratio; if (pw * 2 > vw * .9) { pw = vw * .45; ph = pw / ratio; } }
    this.pw = Math.round(pw); this.ph = Math.round(ph);
    const s = this.el.style;
    s.setProperty('--pw', `${this.pw}px`); s.setProperty('--ph', `${this.ph}px`);
    s.setProperty('--u', `${(this.pw / (this.single ? 19 : 22)).toFixed(2)}px`);
    s.setProperty('--co', `${COVER_OVER}px`);
    if (!this.single) this.side = 'R';
    this.place(false);
  }

  /** the rig slides the book under the view: closed → the cover centred, open → the spread or the page being read */
  private place(animate = true, offstage = false) {
    const pw = this.pw;
    const x = this.turned === 0 ? -pw / 2 : this.single ? (this.side === 'R' ? -pw / 2 : pw / 2) : 0;
    this.rig.style.transition = animate ? 'transform .55s cubic-bezier(.3,.7,.2,1)' : 'none';
    this.rig.style.transform = offstage
      ? `translate3d(${x}px, 70vh, 0) rotateX(42deg) rotateZ(-7deg) scale(.86)`
      : `translate3d(${x}px, 0, 0) rotateX(${this.single ? 4 : 9}deg)`;
  }

  // ------------------------------------------------------------------------------------------- turning a leaf

  /** The leaf cut into nested vertical strips, each a slice of both faces, so the page can bend while it turns. */
  private strips(leaf: Leaf, n: number): { root: HTMLElement; strips: Strip[] } {
    const lw = leaf.el.offsetWidth || this.pw, lh = leaf.el.offsetHeight || this.ph, w = lw / n;
    const root = div(`cu-turner${leaf.cover ? ' cu-turner-cover' : ''}`);
    const strips: Strip[] = [];
    let parent = root;
    for (let k = 0; k < n; k++) {
      const s = div('cu-strip');
      s.style.width = `${w + (k < n - 1 ? .7 : 0)}px`; s.style.height = `${lh}px`; s.style.left = k ? `${w}px` : '0';
      const slice = (face: HTMLElement, offset: number, back: boolean) => {
        const c = face.cloneNode(true) as HTMLElement;
        c.style.cssText += `;inset:auto;left:${-offset}px;top:0;width:${lw}px;height:${lh}px;transform:none`;
        return div(`cu-slice${back ? ' cu-slice-back' : ''}`, c);
      };
      const front = slice(leaf.front, k * w, false), back = slice(leaf.back, lw - (k + 1) * w, true);
      s.append(front, back);
      parent.append(s);
      strips.push({ el: s, front, back });
      parent = s;
    }
    return { root, strips };
  }

  private turn(i: number, forward: boolean, ms: number): Promise<void> {
    const leaf = this.leaves[i];
    if (!leaf) return Promise.resolve();
    const n = leaf.cover ? 1 : ms < 260 || this.env.reduced ? 3 : 10;
    const { root, strips } = this.strips(leaf, n);
    this.body.append(root);
    leaf.el.style.visibility = 'hidden';
    const a0 = forward ? 0 : -180, a1 = forward ? -180 : 0, soft = !leaf.cover;
    return tween(ms, (t) => {
      // the free edge leads and the spine follows; both end flat, so the page never dips through its neighbours
      const lead = soft ? 1 - Math.pow(1 - t, 2.3) : ease(t), lag = soft ? (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2) : ease(t);
      const spine = a0 + (a1 - a0) * lag, edge = a0 + (a1 - a0) * lead;
      let prev = 0;
      strips.forEach((s, k) => {
        const abs = n === 1 ? spine : spine + (edge - spine) * ((k + .5) / n);
        s.el.style.transform = `rotateY(${(abs - prev).toFixed(2)}deg)`;
        prev = abs;
        const c = Math.cos(abs * Math.PI / 180), side = Math.sin(-abs * Math.PI / 180);
        s.front.style.setProperty('--shade', ((1 - c) * .3).toFixed(3));
        s.back.style.setProperty('--shade', ((1 + c) * .3).toFixed(3));
        s.front.style.setProperty('--gloss', (side * .16).toFixed(3));
        s.back.style.setProperty('--gloss', (side * .1).toFixed(3));
      });
      root.style.transform = `translateZ(${(this.L + 3) * Z + Math.sin(t * Math.PI) * (soft ? 10 : 3)}px)`;
      const lift = Math.sin(t * Math.PI) * .55;
      this.castR.style.opacity = edge > -90 ? lift.toFixed(3) : '0';
      this.castL.style.opacity = edge <= -90 ? lift.toFixed(3) : '0';
    }).then(() => {
      root.remove();
      leaf.el.style.visibility = '';
      this.castL.style.opacity = this.castR.style.opacity = '0';
    });
  }

  // ------------------------------------------------------------------------------------------- reading

  private run(job: () => Promise<void>): Promise<void> {
    return new Promise((done) => {
      this.queue.push(async () => { await job(); done(); });
      if (!this.moving) void this.drain();
    });
  }

  private async drain() {
    this.moving = true;
    while (this.queue.length) await this.queue.shift()!();
    this.moving = false;
  }

  /** turn forward until `to` leaves are over; quick turns are a riffle */
  private async forward(to: number, ms: number) {
    while (this.turned < to) {
      this.env.sound(ms < 260 ? 'riffle' : 'turn');
      const going = this.turn(this.turned, true, ms);
      if (this.single) setTimeout(() => { this.side = 'L'; this.place(); }, ms * .45);
      await going;
      this.turned++;
      this.stack();
    }
  }

  async enter() {
    await wait(30);
    this.env.sound('pick');
    this.rig.style.transition = 'transform .62s cubic-bezier(.2,.85,.25,1)';
    const x = -this.pw / 2;
    this.rig.style.transform = `translate3d(${x}px, 0, 0) rotateX(${this.single ? 4 : 9}deg)`;
    await wait(this.env.reduced ? 120 : 780);
    await this.run(async () => {
      // the cover is board: it swings in one piece while the book slides over to the spread
      this.env.sound('open');
      const going = this.turn(0, true, this.ms(780));
      this.turned = 1; this.side = 'R'; this.place();
      await going;
      this.stack();
      const start = this.def.start;
      if (start !== undefined) {
        await wait(220);
        await this.forward(this.leafOfPage(start), this.ms(170));
        if (this.single) { this.side = this.isRecto(start) ? 'R' : 'L'; this.place(); await wait(420); }
      }
      if (this.def.ruler) await this.drawRuler(this.def.ruler.page, this.def.ruler.row);
    });
  }

  /** how many leaves must be over for content page `p` (0-based) to show */
  private leafOfPage(p: number): number {
    const f = this.folio.indexOf(p + 1);
    if (f < 0) return 1;
    return 1 + Math.floor(f / 2) + (f % 2);
  }

  private isRecto(p: number) { return this.folio.indexOf(p + 1) % 2 === 0; }

  canNext() { return this.turned >= 1 && this.turned < this.L; }
  canPrev() { return this.single ? (this.side === 'R' ? this.turned >= 1 : this.turned >= 2) : this.turned >= 2; }

  /** a phone reading one page at a time: is the page in view an empty one? */
  private blankHere(): boolean {
    const k = this.turned, f = this.side === 'L' ? (k >= 2 ? 2 * (k - 2) + 1 : -1) : (k < this.L ? 2 * (k - 1) : -1);
    return this.single && f >= 0 && !!this.blank[f];
  }

  next() {
    if (this.busy || !this.canNext()) return;
    if (this.single && this.side === 'L') { this.side = 'R'; this.place(); return; }
    void this.run(async () => {
      await this.forward(this.turned + 1, this.ms(660));
      // nothing to read on an empty back: carry straight on to the facing page
      if (this.blankHere() && this.turned < this.L) { this.side = 'R'; this.place(); }
    });
  }

  prev() {
    if (this.busy || !this.canPrev()) return;
    if (this.single && this.side === 'R') { this.side = 'L'; this.place(); if (!this.blankHere() || this.turned < 2) return; }
    void this.run(async () => {
      this.env.sound('turn');
      this.turned--;
      this.stack();
      const ms = this.ms(660);
      if (this.single) setTimeout(() => { this.side = 'R'; this.place(); }, ms * .45);
      await this.turn(this.turned, false, ms);
      this.stack();
    });
  }

  tap(x: number) { if (x > .02) this.next(); else if (x < -.02) this.prev(); }

  status(): string {
    const k = this.turned;
    if (k === 0) return '';
    const leftFace = k >= 2 ? 2 * (k - 2) + 1 : -1, rightFace = k < this.L ? 2 * (k - 1) : -1;
    const faces = this.single ? [this.side === 'L' ? leftFace : rightFace] : [leftFace, rightFace];
    const nums = faces.map((f) => (f >= 0 ? this.folio[f] : 0)).filter(Boolean);
    if (nums.length) return `${nums.join('–')} / ${this.pages}`;
    return this.def.flyleaf && faces.includes(0) ? '扉页' : '';
  }

  // ------------------------------------------------------------------------------------------- the ruler

  /** A ruler laid along a row, one stroke drawn against it, the ruler lifted off again. */
  private async drawRuler(page: number, row: number) {
    const f = this.folio.indexOf(page + 1);
    if (f < 0) return;
    const leaf = this.leaves[1 + Math.floor(f / 2)], host = f % 2 ? leaf?.back : leaf?.front;
    const all = host?.querySelectorAll<HTMLElement>(`.cu-row[data-row="${row}"]`), r = all?.[all.length - 1];
    if (!host || !r) return;
    await wait(this.env.reduced ? 100 : 600);
    const line = ruledLine(.4, false);
    r.append(line);
    const rl = ruler();
    rl.classList.add('cu-ruler-live');
    rl.style.top = `${(r.offsetTop + r.offsetHeight * .56) / host.offsetHeight * 100}%`;
    host.append(rl);
    await wait(40);
    rl.classList.add('cu-ruler-down');
    this.env.sound('set');
    await wait(this.env.reduced ? 200 : 950);
    line.classList.add('cu-ruled-draw');
    this.env.sound('pen');
    await wait(this.env.reduced ? 300 : 850);
    rl.classList.add('cu-ruler-up');
    this.env.sound('pick');
    await wait(700);
  }

  // ------------------------------------------------------------------------------------------- putting it down

  async leave() {
    this.queue = [];
    while (this.moving) await new Promise((r) => setTimeout(r, 40));
    if (this.turned > 0) {
      // the read pages go back over together, the cover last: a book being shut, not paged back through
      this.env.sound('close');
      const n = this.turned;
      this.leaves.forEach((l, i) => {
        if (i >= n) return;
        l.el.style.transition = `transform ${this.env.reduced ? .2 : .52}s cubic-bezier(.45,.05,.3,1) ${(n - 1 - i) * 16}ms`;
        l.el.style.transform = `translateZ(${(this.L - i) * Z}px) rotateY(0deg)`;
      });
      this.turned = 0; this.side = 'R';
      this.edgeL.hidden = true;
      this.place();
      await wait(this.env.reduced ? 220 : 640 + n * 16);
    }
    this.rig.style.transition = 'transform .45s cubic-bezier(.5,0,.75,0), opacity .4s .05s';
    this.rig.style.transform = `translate3d(${-this.pw / 2}px, 75vh, 0) rotateX(38deg) rotateZ(5deg) scale(.88)`;
    this.rig.style.opacity = '0';
    this.env.sound('set');
    await wait(470);
  }

  destroy() { this.queue = []; this.el.remove(); }
}
