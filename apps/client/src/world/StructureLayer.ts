import Phaser from 'phaser';
import type { CampusStructure, StallState, World } from '@cziu/shared';
import { STRUCT_FONT, paintStructure, structureText } from '../art/structures';
import type { StallStructure } from '../art/clubs';
import { addElevZones } from './elevation';
import { removeStaticTexture, staticTexture } from '../rendering/texture';
import { statics } from '../rendering/staticSet';

type Box = [number, number, number, number];

/** Landmark objects (gates, booths, statues, sports gear) + canopy columns: sprites and collision. */
export class StructureLayer {
  private visible=true;
  setVisible(visible:boolean){if(this.visible===visible)return;this.visible=visible;for(const row of this.shown.values())for(const image of row.images)image.setVisible(visible);}
  private readonly solids: Box[] = [];
  private readonly shown = new Map<number, { keys: string[]; images: Phaser.GameObjects.Image[] }>();
  /** anchor (metres) and sprite top (world px) per structure, for placing name labels above them */
  private readonly tops: { x: number; y: number; top: number }[] = [];
  /** parts that fade while they hide the player */
  private readonly faders = new Set<Phaser.GameObjects.Image>();
  /** animated structures (社团展位): their images, how to paint frame t, the texture keys per frame painted so far */
  private readonly anims = new Map<number, { images: Phaser.GameObjects.Image[]; frames: (t: number) => HTMLCanvasElement[]; keys: string[][] }>();
  private frame = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: World,
  ) {
    const list = world.meta.structures ?? [];
    list.forEach((s, i) => this.show(s, i, true));
    for (const b of world.meta.buildings) for (const [x, y] of b.canopy?.cols ?? []) this.solids.push([x - 0.35, y - 0.3, x + 0.35, y + 0.3]);
    this.blockAll();
    // names on walls / plaques need the pixel font's CJK subsets: repaint those once they are loaded
    const text = structureText(list);
    if (text) {
      void document.fonts.load(STRUCT_FONT, text).catch(() => undefined).then(() => {
        list.forEach((s, i) => (s.text || s.t === 'club_stall') && this.show(s, i, false));
      });
    }
    scene.time.addEvent({ delay: 400, loop: true, callback: () => this.tick() });
  }

  /** Top (world px) of the tallest structure whose anchor is within r metres of (x, y), if any. */
  topNear(x: number, y: number, r = 5): number | null {
    let best: number | null = null;
    for (const t of this.tops) {
      if (Math.hypot(t.x - x, t.y - y) <= r && (best === null || t.top < best)) best = t.top;
    }
    return best;
  }

  /** 第九批 #12: the club stalls follow who has applied for / claimed them (the club's own booth, header, colour). */
  setStalls(list: StallState[]) {
    const by = new Map(list.map((q) => [q.id, q]));
    const all = this.world.meta.structures ?? [];
    all.forEach((s, i) => {
      if (s.t !== 'club_stall') return;
      const q = by.get(s.k!), on = q?.status === 'active';
      // a club from the list shows its short sign; a custom one its name in its colour
      const next = { text: on && !q.preset ? q.name : undefined, v: q?.color ?? 0, club: on ? q.preset || undefined : undefined, pending: q?.status === 'pending' };
      const st = s as StallStructure;
      if (st.text === next.text && (st.v ?? 0) === next.v && st.club === next.club && !!st.pending === next.pending) return;
      Object.assign(st, next);
      void document.fonts.load(STRUCT_FONT, next.text ?? '虚位以待').catch(() => undefined).then(() => this.show(s, i, false));
    });
  }

  /** Next frame of the animated structures on screen (their other frames are painted the first time they are needed). */
  private tick() {
    this.frame = (this.frame + 1) % 4;
    const view = this.scene.cameras.main.worldView;
    for (const [i, a] of this.anims) {
      const im = a.images[0];
      if (!im || im.x > view.right + 64 || im.x + im.width < view.x - 64 || im.y > view.bottom + 64 || im.y + im.height < view.y - 64) continue;
      if (!a.keys[this.frame]) {
        a.keys[this.frame] = a.frames(this.frame).map((cv, n) => {
          const key = `st_${i}_${n}_f${this.frame}`;
          staticTexture(this.scene, key, cv);
          return key;
        });
      }
      a.images.forEach((m, n) => m.setTexture(a.keys[this.frame][n]));
    }
  }

  /** Sprites of the structures anchored within r metres of (x, y) (art review). */
  spritesNear(x: number, y: number, r = 6) {
    const list = this.world.meta.structures ?? [];
    const out: { t: string; x: number; y: number; depth: number; alpha: number; visible: boolean; w: number; h: number; tex: string }[] = [];
    for (const [i, e] of this.shown) {
      const s = list[i];
      if (!s || Math.hypot(s.x - x, s.y - y) > r) continue;
      for (const im of e.images) out.push({ t: s.t, x: im.x, y: im.y, depth: im.depth, alpha: im.alpha, visible: im.visible, w: im.width, h: im.height, tex: im.texture.key });
    }
    return out;
  }

  /** Fades the marked parts that lie in front of the player (player position in world px). */
  fade(px: number, py: number) {
    for (const im of this.faders) {
      const hides = py < im.depth && px > im.x && px < im.x + im.width && py > im.y && py - 40 < im.y + im.height;
      const target = hides ? 0.3 : 1;
      if (Math.abs(im.alpha - target) > 0.01) im.setAlpha(im.alpha + (target - im.alpha) * 0.2);
    }
  }

  blockAll() {
    for (const [x0, y0, x1, y1] of this.solids) this.world.blockRect(x0, y0, x1, y1);
  }

  private show(s: CampusStructure, i: number, first: boolean) {
    const art = paintStructure(s);
    if (!art) return;
    const old = this.shown.get(i);
    old?.images.forEach((im) => {
      this.faders.delete(im);
      im.destroy();
    });
    old?.keys.forEach((k) => removeStaticTexture(this.scene, k));
    for (const ks of this.anims.get(i)?.keys.slice(1) ?? []) ks?.forEach((k) => removeStaticTexture(this.scene, k));
    this.anims.delete(i);
    const keys: string[] = [], images: Phaser.GameObjects.Image[] = [];
    art.parts.forEach((p, n) => {
      const key = `st_${i}_${n}`;
      staticTexture(this.scene, key, p.canvas);
      keys.push(key);
      const im = this.scene.add.image(p.x, p.y, key).setOrigin(0, 0).setDepth(p.depth).setVisible(this.visible);
      if (p.nightLift !== undefined) im.setData('nightLift', p.nightLift);
      statics(this.scene).add(im);
      images.push(im);
      if (p.fade) this.faders.add(im);
    });
    this.shown.set(i, { keys, images });
    if (art.frames) this.anims.set(i, { images, frames: art.frames, keys: [keys] });
    if (first) {
      this.solids.push(...art.solids);
      if (art.elev) addElevZones(art.elev);
      this.tops.push({ x: s.x, y: s.y, top: Math.min(...art.parts.map((p) => p.y)) });
    }
  }
}
