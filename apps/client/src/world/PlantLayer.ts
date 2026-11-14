import Phaser from 'phaser';
import { campusTree, campusTreeId, FORESTRY_RULES, farmWorksClearing, farmProcurementClearing, inFarmArea, type CampusTree, type Season, type World } from '@cziu/shared';
import { PX_PER_M } from '../art/ground';
import { PLANTS, PLANT_BY_ID, type Fall } from '../art/plants';
import { hashInt } from '../art/noise';
import { staticTexture } from '../rendering/texture';
import type { Caster } from './ShadowLayer';
import type { Shedder } from './Leaves';
import { assetJson } from '../net/assets';

export interface Plant {
  t: string;
  x: number;
  y: number;
}

const STORE_KEY = 'cziu.plants.v1';
/** sway frames are re-picked this often (s): pixel sway needs no more */
const SWAY_STEP = 0.08;
const TREE_BUCKET_M = 8;
const TREE_HIT_MS = 520;
/** plants are indexed by where they stand in cells this size (m), so the view only visits its own neighbourhood */
const CELL_M = 16;
const cellKey = (cx: number, cy: number) => (cx + 4096) * 8192 + cy + 4096;

/**
 * A sprite's sway frames side by side: frame A is the tree as painted, frames A ± k lean k px at the top of the
 * crown, the lean fading to nothing at the crown's bottom (`from` px up from the sprite's foot); the trunk stays put.
 */
function swayStrip(cv: HTMLCanvasElement, A: number, from: number): HTMLCanvasElement {
  const W = cv.width, H = cv.height, n = 2 * A + 1, FW = W + 2 * A;
  const src = new Uint32Array(cv.getContext('2d')!.getImageData(0, 0, W, H).data.buffer);
  const out = document.createElement('canvas');
  out.width = FW * n;
  out.height = H;
  const g = out.getContext('2d')!;
  const img = g.createImageData(FW * n, H);
  const dst = new Uint32Array(img.data.buffer);
  const top = Math.max(1, H - from);
  for (let f = 0; f < n; f++) {
    const k = f - A;
    for (let y = 0; y < H; y++) {
      const w = y < top ? ((top - y) / top) ** 1.2 : 0;
      const row = y * FW * n + f * FW + A + Math.round(k * w);
      for (let x = 0; x < W; x++) {
        const c = src[y * W + x];
        if (c) dst[row + x] = c;
      }
    }
  }
  g.putImageData(img, 0, 0);
  return out;
}

/**
 * Hand-planted trees and shrubs. Shipped plantings come from public/campus/plants.json; edits made with the
 * F2 editor live in localStorage until exported. Each plant blocks a small box at its base. Trees sway in the wind
 * (第七批 #5): gust bands sweep across the campus, each crown leans with them a pixel or two, more in rain and storms.
 */
export class PlantLayer {
  private hidden=false;
  setHidden(hidden:boolean){if(this.hidden===hidden)return;this.hidden=hidden;if(hidden){this.clearTreeHits();this.showOnly([]);}this.swayT=0;}
  private farmActive = false;
  setFarmActive(active:boolean) { if(this.farmActive===active)return;this.farmActive=active;if(active)this.clearTreeHits();this.reblock(); }
  private plants: Plant[] = [];
  private images: Phaser.GameObjects.Image[] = [];
  /** per image: its sway frame now (−1 = doesn't sway) */
  private frames: number[] = [];
  private readonly swayA = new Map<string, number>();
  private readonly falls = new Map<string, Fall>();
  private readonly shippedTreeIds = new Set<string>();
  private readonly treeById = new Map<string, {tree:CampusTree;index:number}>();
  private readonly treeByIndex = new Map<number, CampusTree>();
  private readonly treeBuckets = new Map<string, CampusTree[]>();
  private readonly treeHits = new Map<string, number>();
  private swayT = 0;
  /**
   * The plants on screen now, by index. Only these are in the scene's display list: Phaser sorts and filters the
   * whole list every frame, and the other ~11 000 plants made that the biggest part of a phone's frame.
   */
  private shown: number[] = [];
  private grid: Map<number, number[]> | null = null;
  /** the widest half-width and tallest height of any plant image (px), so a cell query can't miss a crown */
  private reach = { w: 0, h: 0 };
  private seen = new Uint32Array(0);
  private pass = 0;
  /** a plant came back on screen (the day/night tint it missed while away is applied here) */
  onShow: (image: Phaser.GameObjects.Image) => void = () => {};

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: World,
    private readonly reblock: () => void,
    readonly season: Season,
  ) {
    for (const k of PLANTS) {
      const cv = k.paint(season);
      const key = `plant_${k.id}`;
      if (k.swayFrom !== undefined) {
        const A = Math.max(1, Math.min(3, Math.round((cv.height - k.swayFrom) / 36)));
        const strip = swayStrip(cv, A, k.swayFrom);
        const tex = staticTexture(scene, key, strip);
        const FW = cv.width + 2 * A;
        for (let f = 0; f <= 2 * A; f++) tex.add(f, 0, f * FW, 0, FW, cv.height);
        this.swayA.set(k.id, A);
        cv.width = cv.height = 1;
      } else staticTexture(scene, key, cv);
      for (let v = 1; v < (k.variants ?? 1); v++) staticTexture(scene, `${key}_${v}`, k.paint(season, v));
      const fall = k.fall?.(season);
      if (fall) this.falls.set(k.id, fall);
    }
  }

  /** The frame of a kind's texture that shows it standing still (trees have a strip of sway frames). */
  restFrame(id: string): number | undefined {
    return this.swayA.get(id);
  }

  /** How many of each kind are planted, keyed by trees vs the rest (校园档案 → 校园数据). */
  counts(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const p of this.plants) {
      const k = PLANT_BY_ID[p.t]?.tree ? `tree:${p.t}` : `low:${p.t}`;
      out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  }

  async load(url: string) {
    let local: Plant[] | null = null;
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) local = JSON.parse(raw);
    } catch {
      local = null;
    }
    let shipped:Plant[]=[];
    try {
      shipped = (await assetJson<{ plants?: Plant[] }>(url)).plants ?? [];
    } catch {
      // no shipped plantings yet
    }
    // Local editor plantings remain visible, but only shipped tree identities are harvestable.
    this.shippedTreeIds.clear();
    for(const p of shipped){const tree=campusTree(p);if(tree)this.shippedTreeIds.add(tree.id);}
    this.set(local??shipped,false);
  }

  get all(): Plant[] {
    return this.plants;
  }

  set(plants: Plant[], save = true) {
    this.clearTreeHits();
    this.plants = plants.filter((p) => PLANT_BY_ID[p.t] && !farmWorksClearing(p.x,p.y) && !farmProcurementClearing(p.x,p.y));
    this.images.forEach((i) => i.destroy());
    this.images = this.plants.map((p) => this.image(p));
    this.frames = this.plants.map((p) => this.swayA.get(p.t) ?? -1);
    this.shown = []; this.grid = null; this.swayT = 0;
    this.indexTrees();
    this.reblock();
    if (save) this.save();
  }

  add(p: Plant) {
    if (farmWorksClearing(p.x,p.y)||farmProcurementClearing(p.x,p.y)) return;
    this.plants.push(p);
    this.images.push(this.image(p));
    this.frames.push(this.swayA.get(p.t) ?? -1);
    this.grid = null; this.swayT = 0;
    this.indexTrees();
    this.block(p);
    this.save();
  }

  /** Remove the plant nearest to (x, y) within r metres. */
  removeNear(x: number, y: number, r = 1.5): Plant | null {
    let k = -1, bd = r;
    this.plants.forEach((p, i) => {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) { bd = d; k = i; }
    });
    if (k < 0) return null;
    const [p] = this.plants.splice(k, 1);
    this.images.splice(k, 1)[0].destroy();
    this.frames.splice(k, 1);
    this.shown = this.shown.filter((i) => i !== k).map((i) => i > k ? i - 1 : i); this.grid = null;
    this.treeHits.delete(campusTreeId(p));this.indexTrees();
    this.reblock();
    this.save();
    return p;
  }

  private indexTrees(){
    this.treeById.clear();this.treeByIndex.clear();this.treeBuckets.clear();
    this.plants.forEach((plant,index)=>{
      const tree=campusTree(plant);if(!tree||!this.shippedTreeIds.has(tree.id))return;
      this.treeById.set(tree.id,{tree,index});this.treeByIndex.set(index,tree);
      const key=`${Math.floor(tree.x/TREE_BUCKET_M)},${Math.floor(tree.y/TREE_BUCKET_M)}`;
      const bucket=this.treeBuckets.get(key)??[];bucket.push(tree);this.treeBuckets.set(key,bucket);
    });
  }

  private treesAround(x:number,y:number,radius:number):CampusTree[]{
    const found:CampusTree[]=[];
    for(let by=Math.floor((y-radius)/TREE_BUCKET_M);by<=Math.floor((y+radius)/TREE_BUCKET_M);by++)for(let bx=Math.floor((x-radius)/TREE_BUCKET_M);bx<=Math.floor((x+radius)/TREE_BUCKET_M);bx++)found.push(...(this.treeBuckets.get(`${bx},${by}`)??[]));
    return found;
  }

  nearestTree(x:number,y:number,radius:number=FORESTRY_RULES.reach):CampusTree|null{
    if(this.hidden||this.farmActive||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(radius)||radius<=0)return null;
    let best:CampusTree|null=null,distance=radius;
    for(const tree of this.treesAround(x,y,radius)){const d=Math.hypot(tree.x-x,tree.y-y);if(d<distance){best=tree;distance=d;}}
    return best;
  }

  /** A forgiving trunk/lower-crown target; the wide upper crown never steals ground or NPC clicks. */
  pickTree(worldPxX:number,worldPxY:number):CampusTree|null{
    if(this.hidden||this.farmActive||!Number.isFinite(worldPxX)||!Number.isFinite(worldPxY))return null;
    let best:CampusTree|null=null,bestScore=Infinity;
    for(const tree of this.treesAround(worldPxX/PX_PER_M,worldPxY/PX_PER_M,4)){
      const image=this.images[this.treeById.get(tree.id)!.index];if(!image?.visible)continue;
      const dx=worldPxX-image.x,dy=worldPxY-image.y,halfWidth=Math.min(24,Math.max(12,image.width*.22));
      if(Math.abs(dx)>halfWidth||dy>9||dy< -Math.min(48,image.height*.55))continue;
      const score=Math.abs(dx)+Math.abs(dy+12)*.35;
      if(score<bestScore){best=tree;bestScore=score;}
    }
    return best;
  }

  /** Tree imagery and collision survive every hit; only its pre-baked sway frames react. */
  hitTree(id:string):void{
    if(this.hidden||this.farmActive||!this.treeById.has(id))return;
    this.treeHits.set(id,performance.now());this.swayT=0;
  }

  clearTreeHits():void{this.treeHits.clear();this.swayT=0;}
  harvestableTree(id:string):CampusTree|null{return this.treeById.get(id)?.tree??null;}
  /** Briefly expose a chopping peer behind this crown, using the same fade as the local player. */
  fadeWorkingTree(id:string,px:number,py:number){
    const entry=this.treeById.get(id),img=entry&&this.images[entry.index];
    if(img?.visible&&img.y>py&&img.y-img.height*.9<py&&Math.abs(img.x-px)<img.width/2)img.setAlpha(.55);
  }

  /** Read-only diagnostics for non-destructive harvesting and the cached hit animation. */
  inspectTree(id:string){
    const entry=this.treeById.get(id);if(!entry)return null;
    const image=this.images[entry.index],tree=entry.tree,solid=PLANT_BY_ID[tree.t].solid,hitAt=this.treeHits.get(id);
    return {id:tree.id,type:tree.t,texture:image.texture.key,frame:image.frame.name,
      root:{x:tree.x,y:tree.y},image:{x:image.x,y:image.y,visible:image.visible,alpha:image.alpha},
      collision:{x0:tree.x-solid.w/2,y0:tree.y-solid.h,x1:tree.x+solid.w/2,y1:tree.y},
      hitActive:hitAt!==undefined&&performance.now()-hitAt<TREE_HIT_MS,
      treeCount:this.treeById.size,plantCount:this.plants.length};
  }

  /** Re-apply plant collision (after the world's blocked map was rebuilt). */
  blockAll() {
    for (const p of this.plants) this.block(p);
  }

  /** Fade trees that stand in front of the player (off-screen ones are put right when they come back). */
  fade(px: number, py: number) {
    for (const i of this.shown) {
      const img = this.images[i];
      if (img.height < 40) continue;                                   // low plants never hide anyone
      const behind = img.y > py && img.y - img.height * 0.9 < py && Math.abs(img.x - px) < img.width / 2;
      const a = behind ? 0.55 : 1;
      if (img.alpha !== a) img.setAlpha(a);
    }
  }

  /** Show only the plants around the view, and lean their crowns with the wind (0 calm … ~1.2 storm). */
  sway(dt: number, now: number, cam: Phaser.Cameras.Scene2D.Camera, wind: number) {
    if(this.hidden)return;
    this.swayT -= dt;
    if (this.swayT > 0) return;
    this.swayT = SWAY_STEP;
    const v = cam.worldView, m = 64, t = now / 1000;
    const far = v.width > 2600;
    for(const [id,at]of this.treeHits)if(now-at>=TREE_HIT_MS)this.treeHits.delete(id);
    // off-screen plants aren't drawn at all (11 000 of them since the lawns were filled)
    const on: number[] = [];
    if (!far) {
      this.cells();
      const { w, h } = this.reach;
      this.within((v.x - m - w) / PX_PER_M, (v.y - m) / PX_PER_M, (v.right + m + w) / PX_PER_M, (v.bottom + m + h) / PX_PER_M, (i) => {
        const img = this.images[i];
        if (!(this.farmActive && inFarmArea(this.plants[i].x,this.plants[i].y,2)) && img.x + img.width / 2 > v.x - m && img.x - img.width / 2 < v.right + m && img.y > v.y - m && img.y - img.height < v.bottom + m) on.push(i);
      });
    }
    this.showOnly(on);
    for (const i of on) {
      const img = this.images[i];
      const cur = this.frames[i];
      if (cur < 0) continue;
      const p = this.plants[i], A = this.swayA.get(p.t)!;
      // gust bands ~60 m apart sweeping east-north-east every ~7 s, a steady flutter on top, each tree a bit off
      const band = 0.5 + 0.5 * Math.sin(((p.x * 0.94 - p.y * 0.34) / 60 - t / 7) * Math.PI * 2);
      const gust = band ** 3;
      const s = wind * ((0.3 + 0.7 * gust) * Math.sin(t * 2.2 + p.x * 0.21 + p.y * 0.17) * 0.7 + gust * 0.55);
      const hit=this.treeHits.size?this.treeHits.get(this.treeByIndex.get(i)?.id??''):undefined;
      const age=hit===undefined?TREE_HIT_MS:Math.max(0,now-hit),kick=age<TREE_HIT_MS?Math.cos(age/48)*(1-age/TREE_HIT_MS)*(A+1.6):0;
      const f = Math.max(0, Math.min(2 * A, A + Math.round(s * A+kick)));
      if (f !== cur) {
        this.frames[i] = f;
        img.setFrame(f);
      }
    }
  }

  /** Everything planted in a rectangle (metres) that casts a shadow. */
  casters(x0: number, y0: number, x1: number, y1: number, add: (c: Caster) => void) {
    this.within(x0, y0, x1, y1, (i) => {
      const p = this.plants[i];
      if(this.farmActive && inFarmArea(p.x,p.y,2))return;
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) return;
      const c = PLANT_BY_ID[p.t].cast;
      if (c) add({ x: p.x, y: p.y, ...c });
    });
  }

  /** The trees in a rectangle (metres) that shed leaves / petals this season. */
  shedders(x0: number, y0: number, x1: number, y1: number): Shedder[] {
    const out: Shedder[] = [];
    if (!this.falls.size) return out;
    this.within(x0, y0, x1, y1, (i) => {
      const p = this.plants[i];
      if(this.farmActive && inFarmArea(p.x,p.y,2))return;
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) return;
      const f = this.falls.get(p.t), c = PLANT_BY_ID[p.t].cast;
      if (f && c) out.push({ x: p.x, y: p.y, rx: c.rx, cb: c.cb, ch: c.ch, cols: f.cols, rate: f.rate, petals: f.petals });
    });
    return out;
  }

  /** Put exactly these plants (indices) on screen: the rest leave the display list. */
  private showOnly(on: number[]) {
    const pass = ++this.pass;
    if (this.seen.length < this.images.length) this.seen = new Uint32Array(this.images.length + 256);
    for (const i of on) this.seen[i] = pass;
    for (const i of this.shown) if (this.seen[i] !== pass) this.images[i].setVisible(false).removeFromDisplayList();
    for (const i of on) {
      const img = this.images[i];
      if (img.visible && img.displayList) continue;
      img.setVisible(true).addToDisplayList();
      this.onShow(img);
    }
    this.shown = on;
  }

  /** Index plants by cell (rebuilt after the plantings change). */
  private cells(): Map<number, number[]> {
    if (this.grid) return this.grid;
    const grid = new Map<number, number[]>();
    let w = 0, h = 0;
    this.plants.forEach((p, i) => {
      const key = cellKey(Math.floor(p.x / CELL_M), Math.floor(p.y / CELL_M));
      const list = grid.get(key);
      if (list) list.push(i); else grid.set(key, [i]);
      const img = this.images[i];
      w = Math.max(w, img.width / 2); h = Math.max(h, img.height);
    });
    this.reach = { w, h };
    return this.grid = grid;
  }

  /** Visit every plant whose cell overlaps the rectangle (metres); callers check the exact bounds. */
  private within(x0: number, y0: number, x1: number, y1: number, visit: (index: number) => void) {
    const grid = this.cells();
    for (let cy = Math.floor(y0 / CELL_M); cy <= Math.floor(y1 / CELL_M); cy++) {
      for (let cx = Math.floor(x0 / CELL_M); cx <= Math.floor(x1 / CELL_M); cx++) {
        const list = grid.get(cellKey(cx, cy));
        if (list) for (const i of list) visit(i);
      }
    }
  }

  private block(p: Plant) {
    if(this.farmActive && inFarmArea(p.x,p.y,2))return;
    const s = PLANT_BY_ID[p.t].solid;
    this.world.blockRect(p.x - s.w / 2, p.y - s.h, p.x + s.w / 2, p.y);
  }

  private image(p: Plant): Phaser.GameObjects.Image {
    const y = Math.round(p.y * PX_PER_M);
    const A = this.swayA.get(p.t);
    const variants = PLANT_BY_ID[p.t].variants ?? 1;
    const v = (p.t === 'tulips' ? hashInt(Math.floor(p.x / 12), Math.floor(p.y / 9), 81) : hashInt(Math.round(p.x * 16), y, 81)) % variants;
    // kept out of the display list until it comes on screen (showOnly)
    return new Phaser.GameObjects.Image(this.scene, Math.round(p.x * PX_PER_M), y, `plant_${p.t}${v ? `_${v}` : ''}`, A).setOrigin(0.5, 1).setDepth(y).setVisible(false);
  }

  private save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(this.plants));
    } catch {
      // storage unavailable (private mode): edits last for this session only
    }
  }

  clearLocal() {
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      // nothing to clear
    }
  }
}
