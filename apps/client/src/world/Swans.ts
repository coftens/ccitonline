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

  constructor(scene: Phaser.Scene, world: World) {
    const lake = world.meta.labels.find((l) => l.id === 'swan_lake');
    if (!lake) return;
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

  update(cam: Phaser.Cameras.Scene2D.Camera, t: CampusTime) {
    const v = cam.worldView;
    const show = cam.zoom >= 0.5;
    const now = performance.now();
    for (const s of this.swans) {
      s.route.at((t.sec * SPEED + s.phase) % s.route.len, this.p);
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
