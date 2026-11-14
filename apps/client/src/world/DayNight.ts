import Phaser from 'phaser';
import { hm, sunPosition, type World } from '@cziu/shared';
import { PX_PER_M } from '../art/ground';
import { NIGHT_TINT, type PaintMode } from '../art/buildings';
import { TERRAIN_DEPTH } from '../art/terrain';
import { statics } from '../rendering/staticSet';

/** Tint by sun elevation (degrees): noon white, golden hour, dusk violet, then flat night from −6°. */
const KEYS: [number, [number, number, number]][] = [
  [-6, NIGHT_TINT],
  [-2.5, [126, 120, 182]],
  [0, [196, 150, 168]],
  [3, [246, 198, 160]],
  [7, [255, 232, 204]],
  [13, [255, 255, 255]],
];
/** At or below this elevation buildings switch to their baked night sprites (lit windows). */
const NIGHT_ELEV = -6;
/** Objects at or above this depth are overlay / UI (labels, tags, bubbles, lights) and are never tinted. */
const UI_DEPTH = 9e5;
const LIGHTS_OUT = hm('22:30');
const LIGHTS_ON = hm('06:20');

function tintAt(elev: number): [number, number, number] {
  if (elev <= KEYS[0][0]) return KEYS[0][1];
  for (let i = 1; i < KEYS.length; i++) {
    const [e1, c1] = KEYS[i];
    if (elev <= e1) {
      const [e0, c0] = KEYS[i - 1];
      const t = (elev - e0) / (e1 - e0);
      return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
    }
  }
  return KEYS[KEYS.length - 1][1];
}

/** A light as a few flat, hard-edged elliptical bands (pixel-art light rather than an airbrush). */
function glowTexture(scene: Phaser.Scene, key: string, w: number, h: number, rgb: string, bands: [number, number][]) {
  if (scene.textures.exists(key)) return;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  for (const [r, a] of bands) {
    // bands are drawn outside-in; each covers the previous with its own alpha
    ctx.globalCompositeOperation = 'copy';
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const [R, G, B] = rgb.split(',').map(Number);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / (w / 2), dy = (y + 0.5 - h / 2) / (h / 2);
      if (dx * dx + dy * dy > r * r) continue;
      const i = (y * w + x) * 4;
      d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = Math.round(a * 255);
    }
    ctx.putImageData(img, 0, 0);
  }
  scene.textures.addCanvas(key, cv);
}

/**
 * Day and night from the sun over Changzhou. Every world image gets a multiply tint (buildings switch to
 * sprites with the night tint baked in and their windows lit, so the windows stay bright); once it is dark,
 * the street lamps glow. Labels, name tags and bubbles sit above UI_DEPTH and stay untinted.
 */
export class DayNight {
  /** A private greenhouse has no campus streetlights and keeps its own interior lighting. */
  privateInterior=false;
  private readonly lights: Phaser.GameObjects.Image[] = [];
  private readonly lat: number;
  private readonly lon: number;
  /** 0 = full day … 1 = full night */
  dark = 0;
  elevation = 90;
  /** the sun's azimuth, degrees clockwise from north */
  azimuth = 180;
  tint = 0xffffff;
  mode: PaintMode = 'day';
  /** weather darkening (rain, overcast), applied by day only: night sprites have a fixed baked tint */
  shade: [number, number, number] = [1, 1, 1];

  constructor(private readonly scene: Phaser.Scene, world: World) {
    const [W, S, E, N] = world.meta.projection.bbox;
    this.lon = (W + E) / 2;
    this.lat = (S + N) / 2;
    glowTexture(scene, 'glow_head', 20, 20, '255,226,150', [[1, 0.18], [0.6, 0.45], [0.3, 0.9]]);
    glowTexture(scene, 'glow_pool', 120, 64, '255,184,96', [[1, 0.08], [0.72, 0.15], [0.42, 0.24]]);
    for (const p of world.meta.props ?? []) {
      if (p.t !== 'lamp') continue;
      const x = Math.round(p.x * PX_PER_M), y = Math.round(p.y * PX_PER_M);
      // light pool on the ground, then the two lamp heads (sprite: 25 × 60 px, heads 7 px either side, 58 px up).
      // Both are depth-sorted with the world like the lamp itself, so a building in front hides them
      // (用户 11-03: 路灯穿模 — they used to sit above everything and shone through roofs)
      this.lights.push(scene.add.image(x, y - 4, 'glow_pool').setDepth(TERRAIN_DEPTH + 5));
      this.lights.push(scene.add.image(x - 7, y - 58, 'glow_head').setDepth(y + 0.5));
      this.lights.push(scene.add.image(x + 7, y - 58, 'glow_head').setDepth(y + 0.5));
    }
    for (const l of this.lights) statics(scene).add(l.setName('light').setBlendMode(Phaser.BlendModes.ADD).setVisible(false));
  }

  /** ms = campus clock (epoch ms); sec = seconds of the Beijing day. */
  update(ms: number, sec: number) {
    const sun = sunPosition(ms, this.lat, this.lon);
    this.elevation = sun.elev;
    this.azimuth = sun.az;
    this.dark = Math.max(0, Math.min(1, (1 - this.elevation) / 7));
    this.mode = this.elevation > NIGHT_ELEV ? 'day' : sec >= LIGHTS_OUT || sec < LIGHTS_ON ? 'late' : 'eve';
    const day = this.mode === 'day' ? 1 - this.dark : 0;
    const [r, g, b] = tintAt(this.elevation).map((c, i) => c * (1 - (1 - this.shade[i]) * day));
    const tint = (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
    const changed = tint !== this.tint;
    this.tint = tint;
    if (tint !== 0xffffff || changed) this.apply();
    // lamps come on at dusk
    const lit = !this.privateInterior&&this.dark > 0.3;
    const a = Math.min(1, (this.dark - 0.3) / 0.4);
    for (const l of this.lights) {
      if (l.visible !== lit) l.setVisible(lit);
      if (lit && l.alpha !== a) l.setAlpha(a);
    }
  }

  /** Tint every world image (cheap: a compare per object; only changed ones are touched). */
  private apply() {
    for (const o of this.scene.children.list) if (o.type === 'Image') this.tintOne(o as Phaser.GameObjects.Image);
  }

  /** The time of day's tint on one world image (also for images coming back into the display list). */
  tintOne(img: Phaser.GameObjects.Image) {
    if (img.depth >= UI_DEPTH || img.name === 'light') return;
    const tint = this.tint;
    // read without getData, which would give every plain image a data manager of its own
    const lift = Number(img.data?.get('nightLift') ?? 0) * this.dark;
    let want = tint;
    if (img.name === 'in') {
      // indoors the lights are on: three quarters of the way back to white
      const soft = (c: number) => Math.round(c + (255 - c) * 0.75);
      want = (soft(tint >> 16) << 16) | (soft((tint >> 8) & 255) << 8) | soft(tint & 255);
    } else if (img.name.startsWith('bld:') && img.name !== 'bld:day') want = 0xffffff;
    else if (lift > 0) {
      const lit = [tint >> 16, (tint >> 8) & 255, tint & 255].map(c => Math.round(c + (255 - c) * Math.min(1, lift)));
      want = (lit[0] << 16) | (lit[1] << 8) | lit[2];
    }
    if (img.tintTopLeft !== want) img.setTint(want);
  }
}
