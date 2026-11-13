import Phaser from 'phaser';
import { CLASS_BY_KEY, mulberry32, Route, type CampusTime, type World } from '@cziu/shared';
import { PX_PER_M } from '../art/ground';
import { hex } from '../art/noise';

const COUNT = 4;
const SPEED = 0.28; // m/s, a lazy paddle

// facing left · o outline · w white · W shade · b beak · e eye
const SWAN = [
  '...ooo..........',
  '..owwwo.........',
  'obbwewo.........',
  '.oo.owo.........',
  '....owo.........',
  '....owwo........',
  '.....owo.....o..',
  '....owwwoooooWo.',
  '...owwwwwwwwwWWo',
  '...owwwwwwwWwwWo',
  '...oWwwwwwWWwwo.',
  '....oWWWWWWWWo..',
  '.....oooooooo...',
];
const PAL: Record<string, [number, number, number] | null> = {
  '.': null, o: hex('#3a3a46'), w: hex('#fbfbf6'), W: hex('#d3dbe2'), b: hex('#f08a2a'), e: hex('#1a1a1a'),
};

function swanTextures(scene: Phaser.Scene) {
  if (scene.textures.exists('swan')) return;
  const w = 16, h = SWAN.length;
  const cv = document.createElement('canvas');
  cv.width = w * 2; cv.height = h;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(w * 2, h);
  SWAN.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const c = PAL[row[x]];
      if (!c) continue;
      for (const X of [x, 2 * w - 1 - x]) { // frame 0 faces left, frame 1 (mirrored) right
        const i = (y * w * 2 + X) * 4;
        img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
      }
    }
  });
  ctx.putImageData(img, 0, 0);
  const tex = scene.textures.addCanvas('swan', cv)!;
  tex.add(0, 0, 0, 0, w, h);
  tex.add(1, 0, w, 0, w, h);
  // a V-shaped wake, two frames
  const wv = document.createElement('canvas');
  wv.width = 40; wv.height = 6;
  const wc = wv.getContext('2d')!;
  wc.fillStyle = 'rgba(214,236,250,0.75)';
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 9; i++) {
      wc.fillRect(k * 20 + 10 + i, 2 - Math.floor(i / 4) + (i % 2) * 0 + k, 1, 1);
      wc.fillRect(k * 20 + 10 + i, 3 + Math.floor(i / 4) - k, 1, 1);
    }
  }
  const wt = scene.textures.addCanvas('swan_wake', wv)!;
  wt.add(0, 0, 0, 0, 20, 6);
  wt.add(1, 0, 20, 0, 20, 6);
}

/**
 * The swans of 天鹅湖: each paddles a fixed back-and-forth course between points of open water, at a pace
 * set by the campus clock, so everyone sees them in the same place.
 */
export class Swans {
  private readonly swans: { route: Route; phase: number; img: Phaser.GameObjects.Image; wake: Phaser.GameObjects.Image }[] = [];
  private readonly p = { x: 0, y: 0, dx: 0, dy: 0 };
  /** 天鹅湖的暗号: the swans in a line across a stretch of open water, their wakes writing on it (see spell) */
  private writing: { t0: number; x0: number; x1: number; y: number; g: Phaser.GameObjects.Graphics; text: string; done?: () => void } | null = null;
  private isWater: (x: number, y: number) => boolean = () => false;

  constructor(private readonly scene: Phaser.Scene, world: World) {
    const lake = world.meta.labels.find((l) => l.id === 'swan_lake');
    if (!lake) return;
    this.isWater = (x, y) => world.classAt(x, y) === CLASS_BY_KEY.water.id;
    swanTextures(scene);
    const water = CLASS_BY_KEY.water.id;
    // open water: at least 2 m from any shore
    const open = (x: number, y: number) => {
      for (const [dx, dy] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [1.4, 1.4], [-1.4, 1.4], [1.4, -1.4], [-1.4, -1.4]])
        if (world.classAt(x + dx, y + dy) !== water) return false;
      return true;
    };
    const pts: [number, number][] = [];
    for (let y = lake.y - 70; y <= lake.y + 70; y += 3) for (let x = lake.x - 90; x <= lake.x + 90; x += 3) if (open(x, y)) pts.push([x, y]);
    if (pts.length < 4) return;
    const clear = (a: [number, number], b: [number, number]) => {
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2);
      for (let i = 1; i < n; i++) if (!open(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false;
      return true;
    };
    for (let s = 0; s < COUNT; s++) {
      const r = mulberry32(777 + s * 31);
      // swans keep near the label (the main pond), each starting somewhere else
      const near = pts.filter((p) => Math.hypot(p[0] - lake.x, p[1] - lake.y) < 45);
      const start = (near.length ? near : pts)[Math.floor(r() * (near.length || pts.length))];
      const path: [number, number][] = [start];
      for (let k = 0; k < 7; k++) {
        const cur = path[path.length - 1];
        for (let tries = 0; tries < 40; tries++) {
          const c = pts[Math.floor(r() * pts.length)];
          const d = Math.hypot(c[0] - cur[0], c[1] - cur[1]);
          if (d > 5 && d < 22 && clear(cur, c)) { path.push(c); break; }
        }
      }
      // there and back again: a closed course with no shore crossing
      const loop = [...path, ...path.slice(0, -1).reverse()];
      const route = new Route(new Float32Array(loop.flat()));
      if (route.len < 4) continue;
      const img = scene.add.image(0, 0, 'swan', 0).setOrigin(0.5, 1);
      const wake = scene.add.image(0, 0, 'swan_wake', 0).setOrigin(0.5, 0.5);
      this.swans.push({ route, phase: r() * route.len, img, wake });
    }
  }

  /**
   * The swans' wake spells `text` on the lake near (x, y): they come by in a row across open water, and the lines their
   * wakes leave, crossing, read for a moment as figures; then it all smooths out. `done` once the water is still again.
   */
  /** the swans are writing on the water (the story waits; the player watches) */
  get busy(): boolean { return !!this.writing; }

  spell(text: string, near: { x: number; y: number }, done?: () => void): boolean {
    if (!this.swans.length) { done?.(); return false; }
    const W = text.length * 3.4 + 2, H = 6;
    const clear = (cx: number, cy: number) => { for (let y = cy - H / 2; y <= cy + H / 2; y += 1) for (let x = cx - W / 2; x <= cx + W / 2; x += 1) if (!this.isWater(x, y)) return false; return true; };
    let best: { x: number; y: number } | null = null, bd = Infinity;
    for (let y = near.y - 26; y <= near.y + 26; y += 1) for (let x = near.x - 34; x <= near.x + 34; x += 1) {
      const d = Math.hypot(x - near.x, y - near.y); if (d < 5 || d >= bd || !clear(x, y)) continue;
      best = { x, y }; bd = d;
    }
    if (!best) { done?.(); return false; }
    this.writing?.g.destroy();
    const g = this.scene.add.graphics().setDepth(best.y * PX_PER_M - 400);
    this.writing = { t0: performance.now(), x0: best.x - W / 2 - 6, x1: best.x + W / 2 + 6, y: best.y, g, text, done };
    return true;
  }

  private drawWriting(now: number) {
    const w = this.writing!, t = (now - w.t0) / 1000, g = w.g;
    g.clear();
    const n = w.text.length, gap = 3.4, cw = 2.3, ch = 3.6, left = (w.x0 + w.x1) / 2 - ((n - 1) * gap) / 2 - cw / 2, top = w.y - ch / 2;
    // the figures come up behind the swans as they pass, hold, then the water smooths them away
    for (let i = 0; i < n; i++) {
      const strokes = DIGITS[w.text[i]] ?? [];
      // the swans (3.2 m/s, starting 6 m short of the stretch) reach this figure, and it comes up in their wake
      const x = left + i * gap, reach = (x + cw / 2 - w.x0) / 3.2, passed = (t - reach) / 1.4;
      const grow = Math.max(0, Math.min(1, passed)), fade = Math.max(0, Math.min(1, (11.2 - t) / 1.8));
      if (grow <= 0 || fade <= 0) continue;
      for (const pts of strokes) {
        const seg = pts.map(([u, v]) => [(x + u * cw) * PX_PER_M, (top + v * ch) * PX_PER_M] as [number, number]);
        let len = 0; for (let k = 1; k < seg.length; k++) len += Math.hypot(seg[k][0] - seg[k - 1][0], seg[k][1] - seg[k - 1][1]);
        let left2 = len * grow;
        // a ripple line is two thin crests a little apart, with small rings where they cross
        for (const [off, a, wd] of [[-1.5, .55, 1.2], [1.5, .38, 1], [0, .18, 3]] as const) {
          g.lineStyle(wd, 0xe6f4fa, a * fade);
          g.beginPath(); g.moveTo(seg[0][0], seg[0][1] + off);
          let rem = left2;
          for (let k = 1; k < seg.length && rem > 0; k++) {
            const L = Math.hypot(seg[k][0] - seg[k - 1][0], seg[k][1] - seg[k - 1][1]), f = Math.min(1, rem / L);
            const wob = Math.sin(now / 420 + k + i) * .8;
            g.lineTo(seg[k - 1][0] + (seg[k][0] - seg[k - 1][0]) * f + wob, seg[k - 1][1] + (seg[k][1] - seg[k - 1][1]) * f + off);
            rem -= L;
          }
          g.strokePath();
        }
        left2 = 0;
      }
      // the rings the wake leaves where it turned
      const ringA = .35 * fade * Math.max(0, 1 - passed / 3);
      if (ringA > 0) { g.lineStyle(1, 0xe6f4fa, ringA); g.strokeEllipse((x + cw / 2) * PX_PER_M, w.y * PX_PER_M, (1 + passed) * PX_PER_M * 1.6, (1 + passed) * PX_PER_M * .7); }
    }
    if (t > 11.6) { g.destroy(); const d = w.done; this.writing = null; d?.(); }
  }

  update(cam: Phaser.Cameras.Scene2D.Camera, t: CampusTime) {
    const v = cam.worldView;
    const show = cam.zoom >= 0.5;
    const now = performance.now();
    const w = this.writing;
    if (w) this.drawWriting(now);
    for (const [k, s] of this.swans.entries()) {
      if (w && this.writing) {
        // in a row across the stretch of water, left to right, one behind the other
        const tt = (now - w.t0) / 1000, along = w.x0 + tt * 3.2 - k * 2.6;
        this.p.x = Math.max(w.x0 - 40, Math.min(w.x1 + 40, along)); this.p.y = w.y + 3.4 + Math.sin(k * 1.7) * .3; this.p.dx = 1; this.p.dy = 0;
      } else s.route.at((t.sec * SPEED + s.phase) % s.route.len, this.p);
      const x = Math.round(this.p.x * PX_PER_M), y = Math.round(this.p.y * PX_PER_M);
      const vis = show && x > v.x - 40 && x < v.right + 40 && y > v.y - 40 && y < v.bottom + 40;
      s.img.setVisible(vis);
      s.wake.setVisible(vis);
      if (!vis) continue;
      const right = this.p.dx > 0;
      const bob = Math.sin(now / 700 + s.phase) > 0.3 ? 1 : 0;
      s.img.setFrame(right ? 1 : 0).setPosition(x, y + 3 + bob).setDepth(y);
      // wake trails behind the swan
      s.wake.setFrame(Math.floor(now / 400) % 2).setFlipX(!right).setPosition(x + (right ? -10 : 10), y + 1).setDepth(y - 1);
    }
  }
}

/** the figures as strokes in a 1 × 1 box (top-left origin), for the wake to write */
const DIGITS: Record<string, [number, number][][]> = {
  '2': [[[0, .2], [.18, .03], [.55, 0], [.9, .14], [.95, .38], [.7, .6], [0, 1], [1, 1]]],
  '0': [Array.from({ length: 19 }, (_, i) => { const a = (i / 18) * Math.PI * 2 - Math.PI / 2; return [.5 + Math.cos(a) * .48, .5 + Math.sin(a) * .5] as [number, number]; })],
  '4': [[[.72, 1], [.72, 0], [0, .68], [1, .68]]],
  '1': [[[.3, .15], [.55, 0], [.55, 1]]],
};
