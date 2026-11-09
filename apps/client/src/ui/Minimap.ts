import { IC, type CampusLabel, type InteriorBuilding, type InteriorRoom } from '@cziu/shared';
import { byId } from '../hud';
import { CAT_DOT, LabelBoxes, arrow, pin, shortName, type MapMark } from './mapText';
import { h } from './Sheet';

/** What the minimap shows this frame. Metres throughout. */
export interface MiniState {
  x: number;
  y: number;
  /** facing (unit vector) */
  dir: [number, number];
  /** inside a building: its plan and the floor */
  inside: { ib: InteriorBuilding; f: number } | null;
  /** the navigation route being walked */
  route: [number, number][] | null;
  /** other players drawn near by */
  peers: [number, number][];
  marks: MapMark[];
  /** the caption under the map: where you are */
  place: string;
}

/** half the side of the shown square (m), outdoors / indoors, per zoom step */
const OUT_R = [45, 80, 150];
const IN_R = [12, 22, 40];
const PLAN_PX_PER_M = 4;

/** floor-plan colours per cell kind; rooms are tinted by what they are */
const KIND_COLOR: Record<number, string> = {
  [IC.WALL]: '#4a3a2c', [IC.CORR]: '#eadfc8', [IC.LOBBY]: '#f1e5c8', [IC.ROOM]: '#e0d4bc', [IC.DOOR]: '#c89a62', [IC.EXIT]: '#ea5415',
  [IC.WINDOW]: '#9ccbe0', [IC.HALL]: '#f3e7cc', [IC.LANDING]: '#cdbdea', [IC.UP]: '#b39ddb', [IC.DOWN]: '#9f8ad0', [IC.LIFT]: '#7a9ad8',
  [IC.SOLID]: '#6a5a4a',
};
const ROOM_COLOR: Record<string, string> = {
  classroom: '#cfe0ef', lecture: '#d9d0ef', computer: '#cdeee4', electronics: '#cdeee4', machining: '#d6dccf', office: '#efdfcc',
  meeting: '#efd6cc', reading: '#e4d8f0', stacks: '#ddd0ea', exhibit: '#f0e2d0', kitchen: '#e8dcc0', storage: '#d8d4cc',
  toilet: '#c8ecec', stairs: '#cdbdea', corridor: '#eadfc8', lobby: '#f1e5c8', balcony: '#dce4d4', dorm: '#e6dccb',
};

const rgb = (s: string): [number, number, number] => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

/**
 * 第九批 #6: the minimap at the top right. Outdoors the campus overview around the player (places, the route, errand
 * pins, other players); indoors the floor plan of the storey you are on, room names and all. North is up; click it
 * for the big map, +/− to zoom.
 */
export class Minimap {
  roomName = (_b: string, f: number, room: InteriorRoom) => room.f[Math.min(f, room.f.length - 1)][1];
  private readonly el: HTMLElement;
  private readonly cv: HTMLCanvasElement;
  private readonly cap: HTMLElement;
  private zoom = 1;
  private lastAt = 0;
  private plan: { key: string; cv: HTMLCanvasElement } | null = null;
  private readonly places: CampusLabel[];

  constructor(private readonly overview: HTMLCanvasElement, labels: CampusLabel[], onOpen: () => void, private readonly overviewScale = 2) {
    this.places = labels.filter((l) => l.kind === 'building' || l.kind === 'gate');
    this.cv = h('canvas', { title: '小地图 · 点一下打开大地图（M）' });
    this.cap = h('div.mm-cap');
    const zoomBtn = (label: string, d: number) => {
      const b = h('button.btn', { title: d > 0 ? '看得更远' : '看得更近' }, label);
      b.addEventListener('click', (e) => { e.stopPropagation(); this.zoom = Math.max(0, Math.min(OUT_R.length - 1, this.zoom + d)); this.lastAt = 0; });
      return b;
    };
    this.el = h('div.panel', { id: 'minimap' }, this.cv, h('span.mm-n', null, '北'), h('div.mm-zoom', null, zoomBtn('−', 1), zoomBtn('+', -1)), this.cap);
    this.cv.addEventListener('click', onOpen);
    byId('hud').append(this.el);
  }

  draw(st: MiniState, now = performance.now()) {
    if (now - this.lastAt < 60) return;
    this.lastAt = now;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const css = this.cv.clientWidth || 176;
    const W = Math.round(css * dpr);
    if (this.cv.width !== W) { this.cv.width = W; this.cv.height = W; }
    const ctx = this.cv.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const R = st.inside ? IN_R[this.zoom] : OUT_R[this.zoom];
    const k = W / (2 * R);
    const sx = (x: number) => (x - st.x + R) * k, sy = (y: number) => (y - st.y + R) * k;
    if (st.inside) this.drawPlan(ctx, st, R, W);
    else {
      ctx.fillStyle = '#22382a';
      ctx.fillRect(0, 0, W, W);
      ctx.imageSmoothingEnabled = true;
      const s = this.overviewScale;
      ctx.drawImage(this.overview, (st.x - R) * s, (st.y - R) * s, 2 * R * s, 2 * R * s, 0, 0, W, W);
      // places: a dot each; the names of the big ones when zoomed in (no two on top of each other)
      const boxes = new LabelBoxes();
      ctx.font = `${Math.round(10 * dpr)}px 'Fusion Pixel 12px Proportional SC', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      for (const l of this.places) {
        const x = sx(l.x), y = sy(l.y);
        if (x < -40 || y < -10 || x > W + 40 || y > W + 10) continue;
        ctx.fillStyle = '#2b1d1a';
        ctx.fillRect(Math.round(x - 2 * dpr), Math.round(y - 2 * dpr), Math.round(4 * dpr), Math.round(4 * dpr));
        ctx.fillStyle = CAT_DOT[l.category] ?? '#ffffff';
        ctx.fillRect(Math.round(x - dpr), Math.round(y - dpr), Math.round(2 * dpr), Math.round(2 * dpr));
        if (this.zoom > 1) continue;
        const name = shortName(l.name), tw = ctx.measureText(name).width, th = 11 * dpr;
        const bx0 = x - tw / 2, by0 = y - 3 * dpr - th;
        if (!boxes.fits(bx0, by0, bx0 + tw, by0 + th)) continue;
        boxes.add(bx0, by0, bx0 + tw, by0 + th);
        ctx.lineWidth = 3 * dpr;
        ctx.strokeStyle = 'rgba(255, 243, 216, 0.9)';
        ctx.strokeText(name, x, y - 3 * dpr);
        ctx.fillStyle = '#3e2512';
        ctx.fillText(name, x, y - 3 * dpr);
      }
    }
    // the route: a dotted golden line
    if (st.route && st.route.length > 1) {
      ctx.setLineDash([3 * dpr, 3 * dpr]);
      ctx.lineCap = 'round';
      for (const [w, c] of [[4, '#3e2512'], [2, '#ffd84a']] as const) {
        ctx.lineWidth = w * dpr;
        ctx.strokeStyle = c;
        ctx.beginPath();
        st.route.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    for (const [x, y] of st.peers) {
      const px = sx(x), py = sy(y);
      if (px < 0 || py < 0 || px > W || py > W) continue;
      ctx.fillStyle = '#2b1d1a';
      ctx.fillRect(Math.round(px - 2 * dpr), Math.round(py - 2 * dpr), Math.round(4 * dpr), Math.round(4 * dpr));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(px - dpr), Math.round(py - dpr), Math.round(2 * dpr), Math.round(2 * dpr));
    }
    // pins: inside the view where they are, else on the rim in their direction
    const m = 8 * dpr;
    for (const p of st.marks) {
      let px = sx(p.x), py = sy(p.y);
      if (px < m || py < m || px > W - m || py > W - m) {
        const dx = px - W / 2, dy = py - W / 2, t = (W / 2 - m) / Math.max(Math.abs(dx), Math.abs(dy));
        px = W / 2 + dx * t;
        py = W / 2 + dy * t;
      }
      pin(ctx, px, py, p.color, p.letter, Math.round(5 * dpr));
    }
    arrow(ctx, W / 2, W / 2, st.dir[0], st.dir[1], 5 * dpr, '#ea5415', '#fff3d8');
    this.cap.textContent = st.place;
  }

  /** The storey's plan around the player: rooms tinted by kind, their names when zoomed in. */
  private drawPlan(ctx: CanvasRenderingContext2D, st: MiniState, R: number, W: number) {
    const f = st.inside!.f, ib = st.inside!.ib.at(f);
    const key = `${ib.id}:${f}`;
    if (this.plan?.key !== key) this.plan = { key, cv: planCanvas(ib, f) };
    const k = W / (2 * R), p = ib.plan;
    ctx.fillStyle = '#2b2a26';
    ctx.fillRect(0, 0, W, W);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.plan.cv, (st.x - R - p.x0) * PLAN_PX_PER_M, (st.y - R - p.y0) * PLAN_PX_PER_M, 2 * R * PLAN_PX_PER_M, 2 * R * PLAN_PX_PER_M, 0, 0, W, W);
    if (this.zoom > 1) return;
    const dpr = W / (this.cv.clientWidth || 176);
    const boxes = new LabelBoxes();
    ctx.font = `${Math.round(9 * dpr)}px 'Fusion Pixel 12px Proportional SC', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const r of p.rooms) {
      const [type] = r.f[Math.min(f, r.f.length - 1)];
      const name = this.roomName(ib.id, f, r);
      if (type === 'corridor' || type === 'stairs') continue;
      const x = (r.x - st.x + R) * k, y = (r.y - st.y + R) * k;
      if (x < 0 || y < 0 || x > W || y > W) continue;
      const tw = ctx.measureText(name).width, th = 10 * dpr;
      if (!boxes.fits(x - tw / 2, y - th / 2, x + tw / 2, y + th / 2)) continue;
      boxes.add(x - tw / 2, y - th / 2, x + tw / 2, y + th / 2);
      ctx.fillStyle = '#5a4030';
      ctx.fillText(name, x, y);
    }
  }
}

/** One storey as an image, 1 px per 0.25 m cell. */
function planCanvas(ib: InteriorBuilding, f: number): HTMLCanvasElement {
  const { kind, reg, W, H } = ib.cells, fl = ib.floor(f);
  // a level's plan: the ground floor it leaves uncovered is a lower part's roof
  const below = ib.base?.cells.kind;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const cache = new Map<string, [number, number, number]>();
  const col = (s: string) => cache.get(s) ?? cache.set(s, rgb(s)).get(s)!;
  for (let i = 0; i < W * H; i++) {
    const kd = kind[i];
    if (kd === IC.OUT && !(below && below[i] !== IC.OUT)) continue;
    let c = kd === IC.OUT ? '#4f6f9c' : KIND_COLOR[kd] ?? '#d8ccb4';
    if (kd === IC.ROOM) {
      const r = ib.roomById.get(reg[i]);
      const t = r?.f[Math.min(f, r.f.length - 1)]?.[0];
      if (t && ROOM_COLOR[t]) c = ROOM_COLOR[t];
    }
    // flights that lead nowhere from this storey read as wall-ish
    if ((kd === IC.UP && !fl.leads(reg[i], true)) || (kd === IC.DOWN && !fl.leads(reg[i], false))) c = '#8a7a6a';
    if (kd === IC.EXIT && f > 0) c = KIND_COLOR[IC.WALL];
    const [r, g, b] = col(c);
    img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}
