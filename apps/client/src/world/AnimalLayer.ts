import Phaser from 'phaser';
import { AnimalSim, EMOTES, type AnimalAt, type AnimalRec, type PetAct } from '@cziu/shared';
import { ANIMAL_FOOT, ANIMAL_FRAMES, ANIMAL_H, ANIMAL_W, animalFrame, buildAnimalSheet } from '../art/animals';
import { EMOTE_H, EMOTE_W, emoteSheet } from '../art/emotes';
import { PX_PER_M } from '../art/ground';
import { hex, pack } from '../art/noise';
import { liftPx } from './elevation';

const S = PX_PER_M;
const FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";
/** the name shows within this many metres of the player */
const NAME_M = 9;

/** What a local reaction holds the animal at (petting, eating, playing …) until `until` (ms). */
interface Hold {
  until: number;
  pose: string;
  dir: number;
  x: number;
  y: number;
  fx: Phaser.GameObjects.Image | null;
  /** fleeing: run to (x, y) first */
  flee: boolean;
}

interface Shown {
  a: AnimalRec;
  img: Phaser.GameObjects.Image;
  tag: Phaser.GameObjects.Text;
  emote: Phaser.GameObjects.Image;
  emoteUntil: number;
  /** drawn position (m): eases to where the sim (plus local reactions) says */
  x: number;
  y: number;
  dir: number;
  pose: string;
  walked: number;
  hold: Hold | null;
  /** local offset (m) from the sim position: a friendly one comes over, an aloof one keeps away */
  ox: number;
  oy: number;
  /** the sim position this frame */
  at: AnimalAt | null;
}

/**
 * 校园小动物 on the map (第八批 #6 / #7). Where each one is comes from the shared AnimalSim (same id + time → same spot
 * on every client); on top of that, only on this screen, a friendly one walks up to the player and an aloof one
 * keeps its distance, and an interaction holds it for a few seconds (purring, eating, chasing a toy).
 */
export class AnimalLayer {
  private readonly recs = new Map<number, AnimalRec>();
  private readonly shown = new Map<number, Shown>();
  private sim: AnimalSim | null = null;
  /** the animals drawn this frame (shadows, picking) */
  private drawn: Shown[] = [];
  /** called when an animal vocalises near the player (meow / woof / purr) */
  onSound: (kind: 'meow' | 'woof' | 'purr') => void = () => {};

  constructor(private readonly scene: Phaser.Scene, private readonly dpr: number) {
    if (!scene.textures.exists('emotes')) {
      const tex = scene.textures.addCanvas('emotes', emoteSheet(EMOTES))!;
      EMOTES.forEach((_, i) => tex.add(i, 0, i * EMOTE_W, 0, EMOTE_W, EMOTE_H));
    }
    this.fxTextures();
  }

  /** The ground the animals walk on (must be the same for every client: static things only). */
  setGround(ok: (x: number, y: number) => boolean) {
    this.sim = new AnimalSim(ok);
  }

  get ready(): boolean {
    return !!this.sim;
  }

  get list(): AnimalRec[] {
    return [...this.recs.values()];
  }

  get(id: number): AnimalRec | undefined {
    return this.recs.get(id);
  }

  set(list: AnimalRec[]) {
    const keep = new Set(list.map((a) => a.id));
    for (const id of [...this.recs.keys()]) if (!keep.has(id)) this.remove(id);
    for (const a of list) this.upsert(a);
  }

  upsert(a: AnimalRec) {
    const old = this.recs.get(a.id);
    this.recs.set(a.id, a);
    const s = this.shown.get(a.id);
    if (s && old && (old.coat !== a.coat || old.collar !== a.collar || old.species !== a.species)) {
      s.img.setTexture(this.texture(a), 0);
    }
    if (s) s.a = a;
  }

  remove(id: number) {
    this.recs.delete(id);
    const s = this.shown.get(id);
    if (!s) return;
    s.img.destroy(); s.tag.destroy(); s.emote.destroy(); s.hold?.fx?.destroy();
    this.shown.delete(id);
  }

  /** Sheet texture for a look (built once). */
  private texture(a: Pick<AnimalRec, 'species' | 'coat' | 'collar'>): string {
    const key = `animal_${a.species}_${a.coat}_${a.collar}`;
    if (!this.scene.textures.exists(key)) {
      const tex = this.scene.textures.addCanvas(key, buildAnimalSheet(a.species, a.coat, a.collar))!;
      for (let i = 0; i < ANIMAL_FRAMES; i++) tex.add(i, 0, i * ANIMAL_W, 0, ANIMAL_W, ANIMAL_H);
    }
    return key;
  }

  private make(a: AnimalRec): Shown {
    const px = (n: number) => `${n * this.dpr}px`;
    const img = this.scene.add.image(0, 0, this.texture(a), 0).setOrigin(0.5, ANIMAL_FOOT / ANIMAL_H).setName('animal');
    const tag = this.scene.add.text(0, 0, a.name, {
      fontFamily: FONT, fontSize: px(12), color: '#fff0c8', stroke: '#2a1708', strokeThickness: 3 * this.dpr,
    }).setOrigin(0.5, 1).setDepth(1e6 - 12).setVisible(false);
    const emote = this.scene.add.image(0, 0, 'emotes', 0).setOrigin(0.5, 1).setDepth(1e6 - 8).setVisible(false);
    const s: Shown = { a, img, tag, emote, emoteUntil: 0, x: a.x, y: a.y, dir: 0, pose: 'sit', walked: 0, hold: null, ox: 0, oy: 0, at: null };
    this.shown.set(a.id, s);
    return s;
  }

  /**
   * tSec: campus time (s); rain: it is raining outdoors; me: the player (metres), null when indoors (animals are
   * out of sight then); zoom for the name tags.
   */
  update(cam: Phaser.Cameras.Scene2D.Camera, tSec: number, rain: boolean, me: { x: number; y: number } | null, dt: number, zoom: number, now: number) {
    this.drawn = [];
    const v = cam.worldView;
    const off = !this.sim || !me || v.width > 2600;
    const x0 = v.x / S - 12, y0 = v.y / S - 12, x1 = v.right / S + 12, y1 = v.bottom / S + 12;
    for (const a of this.recs.values()) {
      let s = this.shown.get(a.id);
      // cheap reject: the whole range is out of view
      if (off || a.x + 40 < x0 || a.x - 40 > x1 || a.y + 40 < y0 || a.y - 40 > y1) {
        if (s?.img.visible) { s.img.setVisible(false); s.tag.setVisible(false); s.emote.setVisible(false); }
        continue;
      }
      const at = this.sim!.at(a, tSec, rain);
      if (at.x < x0 || at.x > x1 || at.y < y0 || at.y > y1) {
        if (s?.img.visible) { s.img.setVisible(false); s.tag.setVisible(false); s.emote.setVisible(false); }
        if (s) { s.x = at.x; s.y = at.y; s.at = at; }
        continue;
      }
      if (!s) { s = this.make(a); s.x = at.x; s.y = at.y; }
      s.at = at;
      this.step(s, at, me!, dt, now, tSec);
      this.place(s, zoom, now, me!, tSec);
      this.drawn.push(s);
    }
  }

  /** Move the drawn animal towards where it should be, with the local reactions. */
  private step(s: Shown, at: AnimalAt, me: { x: number; y: number }, dt: number, now: number, tSec: number) {
    const persona = s.a.move.p;
    const resting = at.pose !== 'walk' && at.pose !== 'sleep' && at.pose !== 'curl';
    let tx = at.x, ty = at.y, pose: string = at.pose, dir = at.dir;
    const h = s.hold;
    if (h && now < h.until) {
      tx = h.x; ty = h.y;
      const d = Math.hypot(tx - s.x, ty - s.y);
      pose = h.flee && d > 0.15 ? 'walk' : h.pose;
      dir = h.flee && d > 0.15 ? dirOf(tx - s.x, ty - s.y) : h.dir;
    } else {
      if (h) { h.fx?.destroy(); s.hold = null; }
      // friendly: comes over and sits by the player; aloof: keeps 3 m away
      const dx = me.x - at.x, dy = me.y - at.y, d = Math.hypot(dx, dy);
      let wx = 0, wy = 0;
      if (resting && persona === 'friendly' && d < 4.5 && d > 0.01) { const k = Math.max(0, d - 1.1) / d; wx = dx * Math.min(k, 2.4 / d); wy = dy * Math.min(k, 2.4 / d); }
      if (resting && persona === 'aloof' && d < 2.6 && d > 0.01) { wx = (-dx / d) * (3 - d); wy = (-dy / d) * (3 - d); }
      const ease = Math.min(1, dt * 1.5);
      s.ox += (wx - s.ox) * ease;
      s.oy += (wy - s.oy) * ease;
      tx += s.ox; ty += s.oy;
      if ((wx || wy) && Math.hypot(tx - s.x, ty - s.y) < 0.2) { pose = persona === 'friendly' ? (tSec % 20 < 10 ? 'sit' : 'happy') : 'sit'; dir = dirOf(me.x - s.x, me.y - s.y); }
    }
    // ease towards the target: at walking pace normally, faster to catch up after a jump
    const dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy);
    if (d > 25) { s.x = tx; s.y = ty; }
    else if (d > 0.02) {
      const sp = (s.hold?.flee ? 3.2 : Math.max(1.2, d * 1.6)) * dt;
      const k = Math.min(1, sp / d);
      s.x += dx * k; s.y += dy * k;
      s.walked += Math.min(d, sp);
      if (d > 0.25 && pose !== 'walk') { pose = 'walk'; dir = dirOf(dx, dy); }
    }
    if (pose === 'walk' && at.pose === 'walk' && d <= 0.25) s.walked = at.walked;
    s.pose = pose;
    s.dir = dir;
  }

  private place(s: Shown, zoom: number, now: number, me: { x: number; y: number }, tSec: number) {
    const X = Math.round(s.x * S), Y = Math.round(s.y * S - liftPx(s.x, s.y));
    const f = animalFrame(s.pose, s.dir, s.walked, tSec, s.a.species);
    s.img.setVisible(true).setPosition(X, Y).setDepth(s.y * S).setFrame(f);
    const near = Math.hypot(me.x - s.x, me.y - s.y) < NAME_M || !!s.hold;
    let top = Y - ANIMAL_H + 2;
    if (now < s.emoteUntil) { s.emote.setVisible(true).setPosition(X, top); top -= EMOTE_H + 1; }
    else if (s.emote.visible) s.emote.setVisible(false);
    if (s.tag.text !== s.a.name) s.tag.setText(s.a.name);
    s.tag.setVisible(near).setPosition(X, top).setScale(1 / zoom);
    if (s.hold?.fx) s.hold.fx.setPosition(X + (s.hold.dir === 2 ? 9 : s.hold.dir === 1 ? -9 : 0), Y + (s.hold.dir === 0 ? 3 : 0)).setDepth(s.y * S + 0.2);
  }

  /** The animal drawn nearest (x, y) metres, within r. */
  nearest(x: number, y: number, r: number): { a: AnimalRec; x: number; y: number } | null {
    let best: Shown | null = null, bd = r;
    for (const s of this.drawn) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = s; }
    }
    return best ? { a: best.a, x: best.x, y: best.y } : null;
  }

  /** The animal under world px (X, Y). */
  pick(X: number, Y: number): AnimalRec | null {
    for (const s of [...this.drawn].sort((p, q) => q.y - p.y)) {
      const b = s.img.getBounds();
      if (b.contains(X, Y)) return s.a;
    }
    return null;
  }

  /** Each animal drawn (metres) and how big it is, for shadows. */
  eachDrawn(fn: (x: number, y: number, dog: boolean) => void) {
    for (const s of this.drawn) fn(s.x, s.y, s.a.species === 'dog');
  }

  /** Where an animal is drawn now (tests / the server check), or null when off screen. */
  where(id: number): { x: number; y: number; pose: string } | null {
    const s = this.shown.get(id);
    return s && s.img.visible ? { x: s.x, y: s.y, pose: s.pose } : null;
  }

  /** Where the sim puts every animal at tSec (tests: two clients must agree). */
  simAt(tSec: number, rain = false): { id: number; x: number; y: number; pose: string }[] {
    if (!this.sim) return [];
    return [...this.recs.values()].map((a) => { const p = this.sim!.at(a, tSec, rain); return { id: a.id, x: +p.x.toFixed(3), y: +p.y.toFixed(3), pose: p.pose }; });
  }

  nodes(id: number, tSec: number): [number, number][] {
    const a = this.recs.get(id);
    return a && this.sim ? this.sim.nodes(a, tSec) : [];
  }

  /**
   * Somebody did something to animal `id` (the server said so): it reacts here for a few seconds. (px, py) = the
   * player who did it (metres); ok false = it would not have it (an aloof one walks off).
   */
  react(id: number, act: PetAct, ok: boolean, px: number, py: number, mine: boolean) {
    const s = this.shown.get(id);
    if (!s) return;
    const now = performance.now();
    s.hold?.fx?.destroy();
    const face = dirOf(px - s.x, py - s.y);
    const cat = s.a.species === 'cat';
    if (!ok) {
      if (act === 'pet' && s.a.move.p === 'aloof') {
        // off it goes, 3 m straight away from the player
        const d = Math.hypot(s.x - px, s.y - py) || 1;
        s.hold = { until: now + 4500, pose: 'sit', dir: dirOf(s.x - px, s.y - py), x: s.x + ((s.x - px) / d) * 3, y: s.y + ((s.y - py) / d) * 3, fx: null, flee: true };
      } else s.hold = { until: now + 2500, pose: 'sit', dir: face, x: s.x, y: s.y, fx: null, flee: false };
      this.emote(s, 2, now);            // question mark
      if (mine) this.onSound(cat ? 'meow' : 'woof');
      return;
    }
    const fx = act === 'feed' ? this.scene.add.image(0, 0, 'fx_bowl').setOrigin(0.5, 1).setName('animal')
      : act === 'play' ? this.scene.add.image(0, 0, cat ? 'fx_teaser' : 'fx_ball').setOrigin(0.5, 1).setName('animal') : null;
    const pose = act === 'feed' ? 'eat' : act === 'play' ? (cat ? 'stretch' : 'groom') : act === 'photo' ? 'sit' : cat ? 'happy' : 'groom';
    const dir = act === 'feed' || act === 'play' ? (face === 2 ? 2 : 1) : face;
    s.hold = { until: now + (act === 'feed' ? 6000 : 4000), pose, dir, x: s.x, y: s.y, fx, flee: false };
    this.emote(s, act === 'play' ? 4 : act === 'photo' ? 7 : 0, now);
    if (mine) this.onSound(act === 'pet' && cat ? 'purr' : cat ? 'meow' : 'woof');
  }

  private emote(s: Shown, e: number, now: number) {
    s.emote.setFrame(e);
    s.emoteUntil = now + 2600;
  }

  /** Little props for the reactions: a bowl, a ball, a feather teaser. */
  private fxTextures() {
    const mk = (key: string, w: number, h: number, rows: string[], pal: Record<string, string>) => {
      if (this.scene.textures.exists(key)) return;
      const img = new ImageData(w, h);
      const buf = new Uint32Array(img.data.buffer);
      rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) buf[y * w + x] = pack(...hex(pal[ch])); }));
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      cv.getContext('2d')!.putImageData(img, 0, 0);
      this.scene.textures.addCanvas(key, cv);
    };
    mk('fx_bowl', 10, 5, ['.oooooooo.', 'oBbbbbbbBo', 'oRRRRRRRRo', '.oRRRRRRo.', '..oooooo..'], { o: '#2b1d1a', B: '#a86a3a', b: '#c8884a', R: '#e05a5a' });
    mk('fx_ball', 6, 6, ['.oooo.', 'oYYWYo', 'oYWYYo', 'oWYYYo', 'oYYYWo', '.oooo.'], { o: '#2b1d1a', Y: '#d8e84a', W: '#f6f8e8' });
    mk('fx_teaser', 8, 9, ['.....PP.', '....PPPb', '.....Pb.', '....w...', '...w....', '..w.....', '.w......', 'w.......', 'w.......'], { P: '#e85a8a', b: '#5ab0e0', w: '#9a6a3a' });
  }
}

const dirOf = (dx: number, dy: number) => (Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0);
