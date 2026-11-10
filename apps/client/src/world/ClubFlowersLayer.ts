import Phaser from 'phaser';
import { CLUB_FLOWER_RULES as RULES, clubFlowerSpot, type ClubFlowerEffect, type ClubFlowerState } from '@cziu/shared';
import { campusClubFlowerStandArt,campusPicnicArtReady, campusPicnicFlowerArt, campusPicnicFlowerSpots, campusPicnicPieceArt, campusPicnicVaseBack, campusPicnicVaseFront, loadCampusPicnicArt } from '../art/campusPicnic';
import { PX_PER_M as S } from '../art/ground';
import { removeStaticTexture, staticTexture } from '../rendering/texture';

type Point = { x: number; y: number };
type Vase = { stand:Phaser.GameObjects.Image;back: Phaser.GameObjects.Image; front: Phaser.GameObjects.Image; flowers: Phaser.GameObjects.Image[]; key: string; bump: number };
const FLIGHT_MS = 420, BUMP_MS = 220;

/**
 * 社团鲜花: the vase at the front right corner of each club booth's table, with the latest flowers students gave it
 * (the picnic mat's Stardew vase and the givers' real flower icons). Nothing here collides.
 */
export class ClubFlowersLayer {
  private readonly vases = new Map<string, Vase>();
  private readonly textures = new Set<string>();
  private readonly flying = new Set<Phaser.GameObjects.Image>();
  private state: ClubFlowerState | null = null;
  private alive = true;

  constructor(private readonly scene: Phaser.Scene, private readonly spots: ReadonlyMap<string, Point>) {
    void loadCampusPicnicArt().catch(() => undefined);
    scene.events.once('shutdown', () => this.destroy());
  }

  /** The state, and the server clock's offset from ours (a flower's day is counted on the server's clock). */
  receive(state: ClubFlowerState) { this.state = state; this.offset = state.at - Date.now(); }
  private offset = 0;

  update(visible: boolean, tint: number, now = performance.now()) {
    if (!this.alive) return;
    const stalls = visible && campusPicnicArtReady() ? this.state?.stalls ?? {} : {};
    const fresh = (at: number) => at > Date.now() + this.offset - RULES.lifeMs;
    for (const [id, v] of this.vases) if (!stalls[id]?.flowers.some(f => fresh(f.at))) { this.drop(v); this.vases.delete(id); }
    for (const [id, s] of Object.entries(stalls)) {
      const spot = this.spots.get(id), flowers = s.flowers.filter(f => fresh(f.at)).map(f => f.item).reverse();
      if (!spot || !flowers.length) continue;
      const v = this.vases.get(id) ?? this.create(id), key = flowers.join('|'), at = clubFlowerSpot(spot);
      if (key !== v.key) {
        for (const f of v.flowers) f.destroy();
        v.flowers = flowers.map(item => this.scene.add.image(0, 0, this.texture(`club_flower_item_${item}`, () => campusPicnicFlowerArt(item) ?? campusPicnicPieceArt('sparkle0'))).setOrigin(0));
        v.key = key;
      }
      const x = Math.round(at.x * S) - 8, y = Math.round(at.y * S), lift = -Math.round(this.bumpOf(v.bump, now) * 3), spotsOf = campusPicnicFlowerSpots(flowers.length);
      v.stand.setPosition(x-3,y-30).setDepth(y-.01).setTint(tint).setVisible(true);
      v.back.setPosition(x, y - 31 + lift).setDepth(y).setTint(tint).setVisible(true);
      v.front.setPosition(x, y - 31 + lift).setDepth(y + .02).setTint(tint).setVisible(true);
      v.flowers.forEach((f, i) => {
        const sway = Math.round(Math.sin(now / 900 + i * 2.1 + at.x) * .9);
        f.setPosition(x + spotsOf[i].x + sway, y - 31 + spotsOf[i].y + lift).setDepth(y + (spotsOf[i].back ? .005 : .01)).setTint(tint).setVisible(true);
      });
    }
  }

  /** A gift: the flower arcs from the giver's hand into the vase, which bobs as it lands. */
  effect(e: ClubFlowerEffect, from: Point | null) {
    const spot = this.spots.get(e.stall);
    if (!spot || !this.alive) return;
    const at = clubFlowerSpot(spot), to = { x: at.x * S, y: at.y * S - 33 }, start = from ? { x: from.x * S, y: from.y * S - 14 } : { x: to.x, y: to.y - 24 };
    const icon = this.scene.add.image(start.x, start.y, this.texture(`club_flower_item_${e.item}`, () => campusPicnicFlowerArt(e.item) ?? campusPicnicPieceArt('sparkle0')));
    this.flying.add(icon);
    this.scene.tweens.addCounter({
      from: 0, to: 1, duration: FLIGHT_MS,
      onUpdate: tw => { const t = tw.getValue() ?? 0; icon.setPosition(Math.round(start.x + (to.x - start.x) * t), Math.round(start.y + (to.y - start.y) * t - 14 * 4 * t * (1 - t))).setDepth(Math.max(start.y, to.y) + 40).setScale(1 - .2 * t); },
      onComplete: () => { this.flying.delete(icon); icon.destroy(); const v = this.vases.get(e.stall); if (v) v.bump = performance.now(); },
    });
  }

  private bumpOf(at: number, now: number) { const t = (now - at) / BUMP_MS; return t >= 0 && t < 1 ? Math.sin(t * Math.PI) * .14 : 0; }

  private create(id: string): Vase {
    const v: Vase = {
      stand:this.scene.add.image(0,0,this.texture('club_flower_stand',campusClubFlowerStandArt)).setOrigin(0),
      back: this.scene.add.image(0, 0, this.texture('club_flower_vase_back', campusPicnicVaseBack)).setOrigin(0),
      front: this.scene.add.image(0, 0, this.texture('club_flower_vase_front', campusPicnicVaseFront)).setOrigin(0),
      flowers: [], key: '', bump: -1e9,
    };
    this.vases.set(id, v);
    return v;
  }
  private drop(v: Vase) { for (const o of [v.stand, v.back, v.front, ...v.flowers]) o.destroy(); }
  private texture(key: string, draw: () => HTMLCanvasElement) {
    if (!this.textures.has(key)) { staticTexture(this.scene, key, draw()); this.textures.add(key); }
    return key;
  }

  inspect() {
    return { flying: this.flying.size, vases: [...this.vases].map(([id, v]) => ({ id, flowers: v.flowers.length, visible: v.back.visible,x:v.back.x,y:v.back.y,standX:v.stand.x,standY:v.stand.y, key: v.key, tint: v.back.tintTopLeft })) };
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    for (const icon of this.flying) icon.destroy();
    for (const v of this.vases.values()) this.drop(v);
    this.vases.clear();
    for (const key of this.textures) removeStaticTexture(this.scene, key);
    this.textures.clear();
  }
}
