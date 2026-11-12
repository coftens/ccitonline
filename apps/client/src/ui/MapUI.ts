import type { CampusLabel, World } from '@cziu/shared';
import { byId } from '../hud';
import { openPanel, panelBack } from './Panels';
import { CAT_DOT, CAT_NAME, LabelBoxes, arrow, pin, shortName, type MapMark } from './mapText';
import { h } from './Sheet';

const KINDS = new Set(['building', 'gate', 'landmark']);
/** css px per metre at most (the overview is 2 px/m: 3 = magnified 1.5×) */
const MAX_SCALE = 3.5;
/** the categories you can switch on and off, in this order */
const FILTERS = ['teach', 'lab', 'library', 'admin', 'dorm', 'dining', 'shop', 'service', 'sport', 'landscape', 'gate'];
const PRIORITY: Record<string, number> = { gate: 0, building: 1, landmark: 2 };

/** What the map needs from the game besides the world. */
export interface MapSource {
  canOpen?: () => boolean;
  player: () => { x: number; y: number };
  facing: () => [number, number];
  marks: () => MapMark[];
  route: () => [number, number][] | null;
  intro: (id: string) => string | undefined;
}

/**
 * 第九批 #5: the campus map (M). The 2 px/m overview in a wooden frame: drag to pan, wheel / +− / pinch to zoom; place
 * names placed so none covers another (the bigger places first); a side panel with search, category switches, the
 * picked place (intro, distance) and 传送 / 导航; pins for the route, errands and leads; north up, a scale bar.
 */
export class MapUI {
  private readonly root = byId('map');
  private readonly cv = byId('map-canvas') as HTMLCanvasElement;
  private readonly view: HTMLElement;
  private readonly info: HTMLElement;
  private readonly list: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly tip: HTMLElement;
  private readonly cats: HTMLElement;
  private scale = 1;
  private cx = 0;
  private cy = 0;
  private fit = 1;
  private target: { x: number; y: number; name: string; l: CampusLabel | null } | null = null;
  private hover: CampusLabel | null = null;
  private readonly off = new Set<string>();
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean; pinch?: { d: number; scale: number } } | null = null;
  readonly labels: CampusLabel[];
  private src: MapSource | null = null;
  private readonly W: number;
  private readonly H: number;
  private marksKey = '';
  private refreshedAt = 0;

  constructor(
    private readonly world: World,
    private readonly overview: HTMLCanvasElement,
    private readonly actions: { teleport: (x: number, y: number) => void; navigate: (x: number, y: number, name: string) => void },
  ) {
    this.W = world.widthM;
    this.H = world.heightM;
    this.labels = world.meta.labels.filter((l) => KINDS.has(l.kind))
      .sort((a, b) => (PRIORITY[a.kind] ?? 3) - (PRIORITY[b.kind] ?? 3) || this.size(b) - this.size(a));
    // the frame: head (title, search, close), the map, the side panel
    const frame = this.root.querySelector('.map-frame') as HTMLElement;
    this.search = h('input', { id: 'map-search', placeholder: '搜地点：图书馆、超市、3号公寓……', autocomplete: 'off', maxLength: 20 });
    this.tip = h('div', { id: 'map-tip', hidden: true });
    const zbtn = (t: string, title: string, run: () => void) => { const b = h('button.btn', { title }, t); b.addEventListener('click', (e) => { e.stopPropagation(); run(); }); return b; };
    this.view = h('div.map-view', null, this.cv,
      h('div.map-zoom', null, zbtn('+', '放大', () => this.zoomAt(1.5)), zbtn('−', '缩小', () => this.zoomAt(1 / 1.5)), zbtn('我', '回到我在的位置', () => this.centreOn(this.player(), Math.max(this.scale, 2)))),
      this.tip);
    this.cats = h('div.map-cats');
    this.info = h('div.map-info');
    this.list = h('div.map-list');
    const close = h('button.btn', { title: '关闭（M / Esc）' }, '关闭 ', h('b', null, 'M'));
    close.addEventListener('click', () => this.close());
    const tp = h('button.btn', null, '传送'), nav = h('button.btn', null, '导航');
    tp.addEventListener('click', () => this.go('tp'));
    nav.addEventListener('click', () => this.go('nav'));
    frame.replaceChildren(
      h('div.map-head', null, h('span.map-title', null, '常州信息职业技术大学 · 校园地图'), this.search, close),
      h('div.map-body', null, this.view,
        h('div.map-side', null, this.cats, this.info, h('div.map-actions', null, tp, nav), this.list,
          h('div.map-legend.dim', null, legend('#ea5415', '▲', '你'), legend('#ea5415', '', '导航终点'), legend('#2f8fd8', '取', '跑腿取件'), legend('#3aa05a', '送', '跑腿送达'), legend('#8a4fd0', '?', '线索'), legend('#d6578c', '友', '关系玩家')))),
    );
    this.renderCats();
    this.renderInfo();
    // pan / zoom / pick
    this.cv.addEventListener('pointerdown', (e) => this.down(e));
    this.cv.addEventListener('pointermove', (e) => this.move(e));
    this.cv.addEventListener('pointerup', (e) => this.up(e));
    this.cv.addEventListener('pointercancel', (e) => { this.pointers.delete(e.pointerId); this.drag = null; });
    this.cv.addEventListener('pointerleave', () => { this.hover = null; this.tip.hidden = true; this.draw(); });
    this.cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e); }, { passive: false });
    this.search.addEventListener('input', () => this.renderList());
    this.search.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' && !panelBack()) { this.search.blur(); this.close(); }
      if (e.key === 'Enter') { const first = this.matches()[0]; if (first) this.pick(first, true); }
    });
    byId('map-btn').addEventListener('click', () => this.toggle());
    window.addEventListener('resize', () => this.isOpen && this.layout());
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen || document.activeElement === this.search) return;
      const step = 60 / this.scale;
      if (e.key === 'ArrowLeft' || e.key === 'a') this.pan(-step, 0);
      else if (e.key === 'ArrowRight' || e.key === 'd') this.pan(step, 0);
      else if (e.key === 'ArrowUp' || e.key === 'w') this.pan(0, -step);
      else if (e.key === 'ArrowDown' || e.key === 's') this.pan(0, step);
      else if (e.key === '+' || e.key === '=') this.zoomAt(1.5);
      else if (e.key === '-' || e.key === '_') this.zoomAt(1 / 1.5);
    });
  }

  /** The game's side: where the player is, pins, the route, intros. */
  bind(src: MapSource) {
    this.src = src;
  }

  get isOpen() {
    return !this.root.hidden;
  }

  toggle(player?: { x: number; y: number }) {
    if (this.isOpen) this.close();
    else this.open(player);
  }

  open(_player?: { x: number; y: number }) {
    if (this.src?.canOpen?.() === false) return;
    openPanel(this.root);
    this.layout(true);
    this.renderList();
  }

  close() {
    this.root.hidden = true;
    this.tip.hidden = true;
  }

  setPlayer(_x: number, _y: number) {
    if (!this.isOpen) return;
    const now = performance.now();
    if (now - this.refreshedAt < 100) return;
    this.refreshedAt = now;
    const key = (this.src?.marks() ?? []).map(m => `${m.text}@${m.x.toFixed(1)},${m.y.toFixed(1)}`).join('\n');
    if (key !== this.marksKey) { this.marksKey = key; this.renderList(); }
    this.draw();
  }

  private player() {
    return this.src?.player() ?? { x: this.W / 2, y: this.H / 2 };
  }

  /** footprint size of a place (bigger names win the space) */
  private size(l: CampusLabel): number {
    const b = this.world.meta.buildings.find((q) => q.id === l.id);
    if (!b) return 0;
    let a = 0;
    for (const r of b.rings) for (let i = 0, j = r.pts.length - 1; i < r.pts.length; j = i++) a += (r.pts[j][0] - r.pts[i][0]) * (r.pts[j][1] + r.pts[i][1]);
    return Math.abs(a / 2);
  }

  // ---------------------------------------------------------------------------------------------- view

  private layout(first = false) {
    const r = this.view.getBoundingClientRect();
    const vw = Math.max(200, r.width), vh = Math.max(200, r.height);
    this.fit = Math.min(vw / this.W, vh / this.H);
    if (first) {
      // open on the whole campus, or zoomed on the player when the whole is too small to read
      const p = this.player();
      this.scale = this.fit < 0.9 ? 1.2 : this.fit;
      this.cx = this.scale === this.fit ? this.W / 2 : p.x;
      this.cy = this.scale === this.fit ? this.H / 2 : p.y;
    }
    this.clamp();
    this.draw();
  }

  private clamp() {
    const r = this.view.getBoundingClientRect();
    this.scale = Math.max(this.fit, Math.min(MAX_SCALE, this.scale));
    const hw = r.width / 2 / this.scale, hh = r.height / 2 / this.scale;
    this.cx = hw * 2 >= this.W ? this.W / 2 : Math.max(hw, Math.min(this.W - hw, this.cx));
    this.cy = hh * 2 >= this.H ? this.H / 2 : Math.max(hh, Math.min(this.H - hh, this.cy));
  }

  private toScreen(x: number, y: number): [number, number] {
    const r = this.view.getBoundingClientRect();
    return [(x - this.cx) * this.scale + r.width / 2, (y - this.cy) * this.scale + r.height / 2];
  }

  private toWorld(px: number, py: number): [number, number] {
    const r = this.view.getBoundingClientRect();
    return [(px - r.width / 2) / this.scale + this.cx, (py - r.height / 2) / this.scale + this.cy];
  }

  private pan(dx: number, dy: number) {
    this.cx += dx;
    this.cy += dy;
    this.clamp();
    this.draw();
  }

  /** zoom by k about a pointer (or the view's centre) */
  private zoomAt(k: number, e?: { clientX: number; clientY: number }) {
    const r = this.cv.getBoundingClientRect();
    const px = e ? e.clientX - r.left : r.width / 2, py = e ? e.clientY - r.top : r.height / 2;
    const [wx, wy] = this.toWorld(px, py);
    this.scale = Math.max(this.fit, Math.min(MAX_SCALE, this.scale * k));
    this.cx = wx - (px - r.width / 2) / this.scale;
    this.cy = wy - (py - r.height / 2) / this.scale;
    this.clamp();
    this.draw();
  }

  private centreOn(p: { x: number; y: number }, scale = this.scale) {
    this.scale = scale;
    this.cx = p.x;
    this.cy = p.y;
    this.clamp();
    this.draw();
  }

  private draw() {
    if (!this.isOpen) return;
    const r = this.view.getBoundingClientRect();
    const vw = Math.round(r.width), vh = Math.round(r.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (this.cv.width !== vw * dpr || this.cv.height !== vh * dpr) {
      this.cv.width = vw * dpr;
      this.cv.height = vh * dpr;
      this.cv.style.width = `${vw}px`;
      this.cv.style.height = `${vh}px`;
    }
    const ctx = this.cv.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#22382a';
    ctx.fillRect(0, 0, this.cv.width, this.cv.height);
    const k = this.scale / (this.overview.width / this.W);
    ctx.imageSmoothingEnabled = k < 1;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (vw / 2 - this.cx * this.scale), dpr * (vh / 2 - this.cy * this.scale));
    ctx.drawImage(this.overview, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the route being walked
    const route = this.src?.route();
    if (route && route.length > 1) {
      ctx.setLineDash([4, 4]);
      for (const [w, c] of [[5, '#3e2512'], [3, '#ffd84a']] as const) {
        ctx.lineWidth = w;
        ctx.strokeStyle = c;
        ctx.beginPath();
        route.forEach(([x, y], i) => { const [sx, sy] = this.toScreen(x, y); if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); });
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    // places: dots, then names where there is room (the picked / hovered one always)
    const boxes = new LabelBoxes();
    ctx.font = `12px 'Fusion Pixel 12px Proportional SC', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const shown = this.labels.filter((l) => !this.off.has(this.filterOf(l)));
    const named = (l: CampusLabel, strong: boolean) => {
      const [x, y] = this.toScreen(l.x, l.y);
      const name = strong ? l.name : shortName(l.name), tw = ctx.measureText(name).width;
      const box: [number, number, number, number] = [x - tw / 2 - 2, y - 20, x + tw / 2 + 2, y - 4];
      if (!strong && !boxes.fits(...box)) return;
      boxes.add(...box);
      if (strong) {
        ctx.fillStyle = 'rgba(255, 243, 216, 0.95)';
        ctx.fillRect(box[0] - 2, box[1] - 1, box[2] - box[0] + 4, box[3] - box[1] + 3);
        ctx.strokeStyle = '#5a2a0c';
        ctx.lineWidth = 2;
        ctx.strokeRect(box[0] - 2, box[1] - 1, box[2] - box[0] + 4, box[3] - box[1] + 3);
      } else {
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#fff3d8';
        ctx.strokeText(name, x, y - 4);
      }
      ctx.fillStyle = '#3e2512';
      ctx.fillText(name, x, y - 4);
    };
    for (const l of shown) {
      const [x, y] = this.toScreen(l.x, l.y);
      if (x < -60 || y < -20 || x > vw + 60 || y > vh + 20) continue;
      ctx.fillStyle = '#2b1d1a';
      ctx.fillRect(Math.round(x) - 3, Math.round(y) - 3, 6, 6);
      ctx.fillStyle = CAT_DOT[l.category] ?? '#ffffff';
      ctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
    }
    const strong = [this.target?.l, this.hover].filter((l): l is CampusLabel => !!l);
    for (const l of strong) { const [x, y] = this.toScreen(l.x, l.y); boxes.add(x - 40, y - 20, x + 40, y - 4); }
    for (const l of shown) {
      if (strong.includes(l)) continue;
      // landmarks only once the map is zoomed in enough to have room for them
      if (l.kind === 'landmark' && this.scale < 1.6) continue;
      const [x, y] = this.toScreen(l.x, l.y);
      if (x < -60 || y < -20 || x > vw + 60 || y > vh + 20) continue;
      named(l, false);
    }
    // pins: errands, leads, the nav target
    for (const m of this.src?.marks() ?? []) {
      const [x, y] = this.toScreen(m.x, m.y);
      pin(ctx, x, y - 10, m.color, m.letter, 7);
    }
    if (this.target) {
      const [x, y] = this.toScreen(this.target.x, this.target.y);
      ctx.strokeStyle = '#ea5415';
      ctx.lineWidth = 2;
      ctx.strokeRect(Math.round(x) - 8, Math.round(y) - 8, 16, 16);
    }
    for (const l of strong) named(l, true);
    // the player
    const p = this.player(), [px, py] = this.toScreen(p.x, p.y), f = this.src?.facing() ?? [0, 1];
    arrow(ctx, px, py, f[0], f[1], 7, '#ea5415', '#fff3d8');
    // north and the scale bar
    ctx.font = `12px 'Fusion Pixel 12px Proportional SC', sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(43, 29, 26, 0.75)';
    ctx.fillRect(10, 10, 26, 34);
    ctx.fillStyle = '#fff3d8';
    ctx.fillText('▲', 23, 26);
    ctx.fillText('北', 23, 42);
    const metres = [20, 50, 100, 200, 500].find((m) => m * this.scale >= 60) ?? 500, bw = metres * this.scale;
    ctx.fillStyle = 'rgba(43, 29, 26, 0.75)';
    ctx.fillRect(10, vh - 30, bw + 16, 22);
    ctx.fillStyle = '#fff3d8';
    ctx.fillRect(18, vh - 14, bw, 3);
    ctx.fillRect(18, vh - 18, 2, 7);
    ctx.fillRect(18 + bw - 2, vh - 18, 2, 7);
    ctx.textAlign = 'left';
    ctx.fillText(`${metres} 米`, 24, vh - 16);
  }

  /** the switch a place belongs to (a few categories share one) */
  private filterOf(l: CampusLabel): string {
    if (l.kind === 'gate') return 'gate';
    if (l.category === 'bridge' || l.category === 'utility') return 'landscape';
    return l.category;
  }

  // ---------------------------------------------------------------------------------------------- input

  private labelAt(px: number, py: number): CampusLabel | null {
    let best: CampusLabel | null = null, bd = 14;
    for (const l of this.labels) {
      if (this.off.has(this.filterOf(l))) continue;
      const [x, y] = this.toScreen(l.x, l.y);
      const d = Math.min(Math.hypot(x - px, y - py), Math.hypot(x - px, y - 12 - py));
      if (d < bd) { bd = d; best = l; }
    }
    return best;
  }

  private down(e: PointerEvent) {
    this.cv.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.drag = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, cx: this.cx, cy: this.cy, moved: true, pinch: { d: Math.hypot(a.x - b.x, a.y - b.y), scale: this.scale } };
    } else this.drag = { x: e.clientX, y: e.clientY, cx: this.cx, cy: this.cy, moved: false };
  }

  private move(e: PointerEvent) {
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = this.drag;
    if (d?.pinch && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.scale = d.pinch.scale * Math.hypot(a.x - b.x, a.y - b.y) / d.pinch.d;
      this.clamp();
      this.draw();
      return;
    }
    if (d && this.pointers.size === 1) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.hypot(dx, dy) > 5) d.moved = true;
      if (d.moved) {
        this.cx = d.cx - dx / this.scale;
        this.cy = d.cy - dy / this.scale;
        this.clamp();
        this.cv.style.cursor = 'grabbing';
        this.draw();
        return;
      }
    }
    // hover: the name and the first line of its intro
    const r = this.cv.getBoundingClientRect();
    const l = this.labelAt(e.clientX - r.left, e.clientY - r.top);
    this.cv.style.cursor = l ? 'pointer' : 'grab';
    if (l !== this.hover) {
      this.hover = l;
      this.draw();
    }
    if (l) {
      this.tip.hidden = false;
      this.tip.textContent = `${l.name} · ${CAT_NAME[l.category] ?? ''}`;
      this.tip.style.left = `${e.clientX - r.left + 14}px`;
      this.tip.style.top = `${e.clientY - r.top + 10}px`;
    } else this.tip.hidden = true;
  }

  private up(e: PointerEvent) {
    const d = this.drag;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size > 0) return;
    this.drag = null;
    this.cv.style.cursor = 'grab';
    if (!d || d.moved) return;
    const r = this.cv.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    const l = this.labelAt(px, py);
    if (l) return this.pick(l, false);
    const [x, y] = this.toWorld(px, py);
    this.target = { x, y, name: '地图上的这个点', l: null };
    this.renderInfo();
    this.draw();
  }

  /** where a place's 传送 / 导航 lands: in front of a building's south facade, by a hut's door */
  private spotOf(l: CampusLabel) {
    const b = this.world.meta.buildings.some((q) => q.id === l.id);
    return { x: l.x, y: l.y + (l.kind === 'building' ? (b ? 12 : 3) : 0) };
  }

  private pick(l: CampusLabel, centre: boolean) {
    const s = this.spotOf(l);
    this.target = { ...s, name: l.name, l };
    if (centre) this.centreOn(l, Math.max(this.scale, 2));
    this.renderInfo();
    this.draw();
  }

  private go(kind: 'tp' | 'nav') {
    if (!this.target) {
      this.info.replaceChildren(h('div.dim', null, '先在地图上点一个地方（或搜一下）'));
      return;
    }
    const t = this.target;
    if (kind === 'tp') this.actions.teleport(t.x, t.y);
    else this.actions.navigate(t.x, t.y, t.name);
    this.close();
  }

  // ---------------------------------------------------------------------------------------------- side panel

  private renderCats() {
    const count: Record<string, number> = {};
    for (const l of this.labels) count[this.filterOf(l)] = (count[this.filterOf(l)] ?? 0) + 1;
    this.cats.replaceChildren(...FILTERS.filter((c) => count[c]).map((c) => {
      const b = h('button.chip', { title: `显示 / 隐藏${CAT_NAME[c]}` }, h('i', { style: `background:${CAT_DOT[c]}` }), `${CAT_NAME[c]} ${count[c]}`);
      b.classList.toggle('off', this.off.has(c));
      b.addEventListener('click', () => {
        if (this.off.has(c)) this.off.delete(c);
        else this.off.add(c);
        this.renderCats();
        this.draw();
      });
      return b;
    }));
  }

  private renderInfo() {
    const t = this.target;
    if (!t) {
      this.info.replaceChildren(h('div.dim', null, '点地图上的地点，或在上面搜索。拖动平移，滚轮缩放。'));
      return;
    }
    const p = this.player(), d = Math.round(Math.hypot(t.x - p.x, t.y - p.y));
    const intro = t.l ? this.src?.intro(t.l.id) : undefined;
    this.info.replaceChildren(...[
      h('div.map-info-name', null, t.name, t.l ? h('span.tag', null, CAT_NAME[t.l.category] ?? t.l.category) : null),
      h('div.dim', null, `离你约 ${d < 1000 ? `${d} 米` : `${(d / 1000).toFixed(1)} 公里`} · 步行 ${Math.max(1, Math.round(d / 80))} 分钟`),
      intro ? h('div.map-info-intro', null, intro) : null,
    ].filter((n): n is HTMLDivElement => !!n));
  }

  private matches(): CampusLabel[] {
    const q = this.search.value.trim().toLowerCase();
    if (!q) return [];
    return this.labels.filter((l) => l.name.toLowerCase().includes(q) || l.id.includes(q) || l.aliases?.some((a) => a.toLowerCase().includes(q))).slice(0, 8);
  }

  private renderList() {
    const q = this.search.value.trim();
    const marks = this.src?.marks() ?? [];
    if (q) {
      const found = this.matches();
      this.list.replaceChildren(...(found.length ? found.map((l) => {
        const b = h('button.map-hit', null, h('i', { style: `background:${CAT_DOT[l.category] ?? '#fff'}` }), l.name);
        b.addEventListener('click', () => this.pick(l, true));
        return b;
      }) : [h('div.dim', null, '没有找到这个地方')]));
      return;
    }
    // no search: what is pinned on the map
    this.list.replaceChildren(...marks.map((m) => {
      const b = h('button.map-hit', null, h('i', { style: `background:${m.color}` }), m.text);
      b.addEventListener('click', () => { this.target = { x: m.x, y: m.y, name: m.text, l: null }; this.centreOn(m, Math.max(this.scale, 2)); this.renderInfo(); });
      return b;
    }));
  }
}

function legend(color: string, letter: string, text: string) {
  return h('span.map-key', null, h('i', { style: `background:${color}` }, letter), text);
}
