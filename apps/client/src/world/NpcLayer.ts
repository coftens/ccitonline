import Phaser from 'phaser';
import { liftPx } from './elevation';
import {
  Crowd, EMOTES, RouteBook, makePopulation, type CampusTime, type NpcData, type NpcDef, type NpcState, type World,
} from '@cziu/shared';
import { CHAR_H, CHAR_W, DIRS, OUTFITS, SHEET_FRAMES, SIT_FRAME, buildCharacterSheet, frameIndex, lookFromSeed } from '../art/character';
import { EMOTE_H, EMOTE_W, emoteSheet } from '../art/emotes';
import { PX_PER_M } from '../art/ground';
import { assetJson } from '../net/assets';

/** Distinct student / teacher looks (textures are shared between people with the same look). */
const STUDENT_LOOKS = 72;
const TEACHER_LOOKS = 12;
const MARGIN_PX = 64;

interface Body {
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  icon: Phaser.GameObjects.Image;
  who: number;
}

/** A thought-bubble icon for what someone is doing (EMOTES index), or −1. */
function iconFor(what: string, moving: boolean): number {
  const i = (name: (typeof EMOTES)[number]) => EMOTES.indexOf(name);
  if (/午睡|午休|睡/.test(what)) return i('sleep');
  if (/吃|排队/.test(what)) return moving ? i('heart') : i('question');
  if (/跑|打球/.test(what)) return i('happy');
  if (/散步|发呆|晒太阳/.test(what)) return i('note');
  if (/上课|晚自习/.test(what) && moving) return i('exclaim');
  if (/写作业/.test(what)) return i('idea');
  return -1;
}

/**
 * The NPC crowd: plans come from @cziu/shared (deterministic, the same on every client); this draws the
 * people inside the camera view from a small pool of sprites.
 */
export class NpcLayer {
  crowd: Crowd | null = null;
  private readonly bodies = new Map<number, Body>();
  private readonly pool: Body[] = [];
  private readonly states: NpcState[] = [];
  private mark = new Uint32Array(0);
  private frameNo = 0;
  /** someone being talked to turns to the player for a while: id → [dir, until (performance ms)] */
  private readonly turned = new Map<number, [number, number]>();

  constructor(private readonly scene: Phaser.Scene, private readonly world: World) {
    if (!scene.textures.exists('emotes')) {
      const tex = scene.textures.addCanvas('emotes', emoteSheet(EMOTES))!;
      EMOTES.forEach((_, i) => tex.add(i, 0, i * EMOTE_W, 0, EMOTE_W, EMOTE_H));
    }
  }

  async load(url: string) {
    const data = await assetJson<NpcData>(url);
    const book = new RouteBook(data);
    const people = makePopulation(book);
    this.crowd = new Crowd(book, people, (x, y) => !this.world.circleBlocked(x, y, 0.35));
    this.mark = new Uint32Array(people.length);
    for (let i = 0; i < people.length; i++) this.states.push({ x: 0, y: 0, dir: 0, moving: false, run: false, vis: false, pose: 0, what: '', node: 0 });
  }

  get people(): NpcDef[] {
    return this.crowd?.people ?? [];
  }

  private texture(d: NpcDef): string {
    let key: string, look: number, outfit = {};
    if (d.job === 'student') {
      const k = d.look % STUDENT_LOOKS;
      key = `npc_s${k}`; look = 1 + k * 7919;
    } else if (d.job === 'teacher') {
      const k = d.look % TEACHER_LOOKS;
      key = `npc_t${k}`; look = 5 + k * 104729; outfit = OUTFITS.teacher;
    } else {
      const job = d.job === 'patrol' ? 'guard' : d.job;
      key = `npc_${job}`; look = 3 + job.length * 31; outfit = OUTFITS[job] ?? {};
    }
    if (!this.scene.textures.exists(key)) {
      const tex = this.scene.textures.addCanvas(key, buildCharacterSheet(lookFromSeed(look), outfit))!;
      for (let i = 0; i < SHEET_FRAMES; i++) tex.add(i, 0, i * CHAR_W, 0, CHAR_W, CHAR_H);
    }
    return key;
  }

  private body(i: number): Body {
    let b = this.bodies.get(i);
    if (b) return b;
    b = this.pool.pop() ?? {
      img: this.scene.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 1),
      shadow: this.scene.add.ellipse(0, 0, 13, 5, 0x1a1410, 0.3),
      icon: this.scene.add.image(0, 0, 'emotes', 0).setOrigin(0.5, 1).setDepth(1e6 - 20),
      who: -1,
    };
    if (b.who !== i) {
      b.img.setTexture(this.texture(this.people[i]), 0);
      b.who = i;
    }
    b.img.setVisible(true);
    b.shadow.setVisible(true);
    this.bodies.set(i, b);
    return b;
  }

  private release(i: number) {
    const b = this.bodies.get(i);
    if (!b) return;
    b.img.setVisible(false);
    b.shadow.setVisible(false);
    b.icon.setVisible(false);
    this.bodies.delete(i);
    this.pool.push(b);
  }

  update(cam: Phaser.Cameras.Scene2D.Camera, t: CampusTime) {
    const crowd = this.crowd;
    if (!crowd) return;
    const v = cam.worldView;
    const x0 = (v.x - MARGIN_PX) / PX_PER_M, x1 = (v.right + MARGIN_PX) / PX_PER_M;
    const y0 = (v.y - MARGIN_PX) / PX_PER_M, y1 = (v.bottom + MARGIN_PX + CHAR_H) / PX_PER_M;
    const frame = ++this.frameNo;
    const real = performance.now();
    // the overview zoom shows a map, not people
    const show = cam.zoom >= 0.5;
    for (let i = 0; i < this.states.length; i++) {
      // people not drawn last frame are looked up every fourth frame, in turns: one walking into view from the
      // margin is a few centimetres late, and a phone stops placing the whole campus's crowd 60 times a second
      if ((i & 3) !== (frame & 3) && !this.bodies.has(i)) continue;
      const s = crowd.sample(i, t, this.states[i]);
      if (!show || !s.vis || s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1) continue;
      this.mark[i] = frame;
      const b = this.body(i);
      const px = Math.round(s.x * PX_PER_M), py = Math.round(s.y * PX_PER_M), lift = liftPx(s.x, s.y);
      const turn = this.turned.get(i);
      const dir = turn && turn[1] > real && !s.moving ? turn[0] : s.dir;
      const f = s.pose === 1 ? SIT_FRAME : frameIndex(DIRS[dir], s.moving ? Math.floor(real / (s.run ? 130 : 300) + i) : 0);
      b.img.setPosition(px, py - lift).setDepth(py).setFrame(f);
      b.shadow.setPosition(px, py - lift - 1).setDepth(py - 0.5);
      // a thought bubble now and then, staggered per person
      const icon = (real / 1000 + i * 3.7) % 26 < 3.2 ? iconFor(s.what, s.moving) : -1;
      if (icon >= 0) b.icon.setFrame(icon).setPosition(px, py - lift - CHAR_H - (s.pose === 1 ? -3 : 2)).setVisible(true);
      else if (b.icon.visible) b.icon.setVisible(false);
    }
    for (const i of [...this.bodies.keys()]) if (this.mark[i] !== frame) this.release(i);
  }

  /** Every drawn NPC's position (metres). */
  eachDrawn(fn: (x: number, y: number) => void) {
    for (const i of this.bodies.keys()) fn(this.states[i].x, this.states[i].y);
  }

  /** The visible NPC nearest to (x, y) metres within r, with its current state. */
  nearest(x: number, y: number, r: number): { def: NpcDef; state: NpcState } | null {
    let best = -1, bd = r;
    for (const i of this.bodies.keys()) {
      const s = this.states[i];
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = i; }
    }
    return best < 0 ? null : { def: this.people[best], state: this.states[best] };
  }

  /** The drawn NPC whose sprite covers world px (X, Y) (the front-most one). */
  pick(X: number, Y: number): { def: NpcDef; state: NpcState } | null {
    let best = -1, depth = -Infinity;
    for (const [i, b] of this.bodies) {
      const img = b.img;
      if (Math.abs(X - img.x) > CHAR_W / 2 || Y > img.y || Y < img.y - CHAR_H) continue;
      if (img.depth > depth) { depth = img.depth; best = i; }
    }
    return best < 0 ? null : { def: this.people[best], state: this.states[best] };
  }

  /** How many people are outdoors right now (whole campus) and in view. */
  counts(): { outdoors: number; inView: number } {
    let outdoors = 0;
    for (const s of this.states) if (s.vis) outdoors++;
    return { outdoors, inView: this.bodies.size };
  }

  /** Turn someone to face (x, y) for a few seconds (only the drawing; the plan is untouched). */
  face(def: NpcDef, x: number, y: number) {
    const s = this.states[def.id];
    const dx = x - s.x, dy = y - s.y;
    this.turned.set(def.id, [Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0, performance.now() + 8000]);
  }
}
