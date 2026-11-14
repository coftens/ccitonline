import Phaser from 'phaser';

/** index cell (world px) */
const CELL = 256;
/** how far around the view (world px) still counts as near: a frame's camera move and the cull margin fit inside */
const NEAR = 192;
const cellKey = (cx: number, cy: number) => (cx + 4096) * 8192 + cy + 4096;

type Item = Phaser.GameObjects.Image;

/**
 * Images that never move: structure sprites, street furniture, lamp glows (~2 600 on campus). Phaser walks, sorts and
 * culls its whole display list every frame, which on a slow phone cost more than drawing; these sit in the list only
 * while the camera is near, indexed by area. Their visibility, alpha, tint and texture stay theirs to set; one that
 * comes back gets `onEnter` (the time of day's tint it missed while away). Destroyed images are dropped.
 */
export class StaticSet {
  private readonly cells = new Map<number, Set<Item>>();
  private readonly cellsOf = new Map<Item, number[]>();
  private readonly near = new Set<Item>();
  private range = '';
  onEnter: (item: Item) => void = () => {};

  add(item: Item) {
    if (this.cellsOf.has(item) || !item.active) return;
    const w = item.displayWidth, h = item.displayHeight;
    // a flipped image reaches the other way from its origin: take the longer side both ways
    const rx = w * Math.max(item.originX, 1 - item.originX), ry = h * Math.max(item.originY, 1 - item.originY);
    if (!Number.isFinite(rx + ry + item.x + item.y)) return;
    const keys: number[] = [];
    for (let cy = Math.floor((item.y - ry) / CELL); cy <= Math.floor((item.y + ry) / CELL); cy++) {
      for (let cx = Math.floor((item.x - rx) / CELL); cx <= Math.floor((item.x + rx) / CELL); cx++) {
        const key = cellKey(cx, cy);
        let set = this.cells.get(key);
        if (!set) this.cells.set(key, set = new Set());
        set.add(item);
        keys.push(key);
      }
    }
    this.cellsOf.set(item, keys);
    item.once(Phaser.GameObjects.Events.DESTROY, () => this.forget(item));
    item.removeFromDisplayList();
    // the next update decides whether it is near
    this.range = '';
  }

  /** Every frame: bring the images near the camera into the display list and let the rest go. */
  update(cam: Phaser.Cameras.Scene2D.Camera) {
    const v = cam.worldView;
    const cx0 = Math.floor((v.x - NEAR) / CELL), cx1 = Math.floor((v.right + NEAR) / CELL);
    const cy0 = Math.floor((v.y - NEAR) / CELL), cy1 = Math.floor((v.bottom + NEAR) / CELL);
    const range = `${cx0},${cy0},${cx1},${cy1}`;
    if (range === this.range) return;
    this.range = range;
    const want = new Set<Item>();
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const set = this.cells.get(cellKey(cx, cy));
      if (set) for (const item of set) want.add(item);
    }
    for (const item of this.near) if (!want.has(item)) { item.removeFromDisplayList(); this.near.delete(item); }
    for (const item of want) if (!this.near.has(item)) { item.addToDisplayList(); this.near.add(item); this.onEnter(item); }
  }

  get size() { return { all: this.cellsOf.size, near: this.near.size }; }

  private forget(item: Item) {
    for (const key of this.cellsOf.get(item) ?? []) this.cells.get(key)?.delete(item);
    this.cellsOf.delete(item);
    this.near.delete(item);
  }
}

const sets = new WeakMap<Phaser.Scene, StaticSet>();

/** The scene's set of images that never move (WorldScene updates it each frame). */
export function statics(scene: Phaser.Scene): StaticSet {
  let set = sets.get(scene);
  if (!set) sets.set(scene, set = new StaticSet());
  return set;
}
