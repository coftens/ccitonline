import Phaser from 'phaser';
import { PROP_SOLID, type BikeState, type CampusProp, type World } from '@cziu/shared';
import { PX_PER_M } from '../art/ground';
import { propTextures } from '../art/props';
import { vehicleSize, vehicleSprite, type Heading } from '../art/vehicles';
import { staticTexture } from '../rendering/texture';
import { statics } from '../rendering/staticSet';
import {deliveryTricycleVehicle} from '../art/twoSeatBike';
import type {DeliveryBikeAppearance} from '@cziu/shared';

/** A shared bike: where the map parks it, where it is now, who rides it (0 = nobody). */
export interface Bike {
  delivery?:DeliveryBikeAppearance;
  i: number;
  v: number;
  home: { x: number; y: number };
  x: number;
  y: number;
  rider: number;
  passenger: number;
  img: Phaser.GameObjects.Image;
}

type Rect = [number, number, number, number];

/** Street furniture: one depth-sorted image per prop, plus its collision footprint in the world grid. */
export class PropLayer {
  private visible=true;
  private line=1;
  setVisible(visible:boolean){if(this.visible===visible)return;this.visible=visible;for(const image of this.images)image.setVisible(visible);if(visible)for(const b of this.bikes)b.img.setVisible(!b.rider&&(!b.delivery||b.delivery.line===this.line));}
  readonly images: Phaser.GameObjects.Image[] = [];
  private readonly solids: Rect[] = [];
  /** shared bikes in map order (their index is the id on the wire) */
  readonly bikes: Bike[] = [];
  private readonly bikeSolid = new Map<Bike, Rect>();
  readonly benches: CampusProp[] = [];

  constructor(private readonly scene: Phaser.Scene, private readonly world: World) {
    for (const [key, cv] of Object.entries(propTextures())) staticTexture(scene, key, cv);
    for (const p of world.meta.props ?? []) {
      const key = textureFor(p);
      if (p.t === 'car' && !scene.textures.exists(key)) staticTexture(scene, key, vehicleSprite(p.v ?? 0, heading(p)));
      if (!scene.textures.exists(key)) continue;
      const x = Math.round(p.x * PX_PER_M), y = Math.round(p.y * PX_PER_M);
      const img = scene.add.image(x, y, key).setOrigin(0.5, 1).setDepth(y);
      this.images.push(img);
      // bikes are ridden away; everything else stands where the map puts it
      if (p.t !== 'bike') statics(scene).add(img);
      if (p.t === 'car') {
        // the footprint is the vehicle's top face, its south edge at the sprite's base
        const [l, w] = vehicleSize(p.v ?? 0);
        const [fx, fy] = p.o === 'v' ? [w, l] : [l, w];
        this.solids.push([p.x - fx / 2 + 0.1, p.y - fy + 0.1, p.x + fx / 2 - 0.1, p.y]);
        continue;
      }
      if (p.t === 'bench') this.benches.push(p);
      const solid = PROP_SOLID[p.t];
      if (solid) {
        const [w, h] = (p.t === 'bench' || p.t === 'car') && p.o === 'v' ? [solid.h, solid.w] : [solid.w, solid.h];
        // footprint sits at the base of the sprite
        const r: Rect = [p.x - w / 2, p.y - h, p.x + w / 2, p.y];
        if (p.t === 'bike') {
          const b: Bike = { i: this.bikes.length, v: (p.v ?? 0) % 4, home: { x: p.x, y: p.y }, x: p.x, y: p.y, rider: 0, passenger: 0, img };
          this.bikes.push(b);
          this.bikeSolid.set(b, r);
        } else this.solids.push(r);
      }
    }
    this.blockAll();
  }

  /**
   * Bikes block only while they stand in their rack; one left anywhere else can be walked past. still: leave the
   * bikes out (they move; the animals walk on what stands still).
   */
  blockAll(still = false) {
    for (const [x0, y0, x1, y1] of this.solids) this.world.blockRect(x0, y0, x1, y1);
    if (still) return;
    for (const [b, [x0, y0, x1, y1]] of this.bikeSolid) if (!b.rider && b.x === b.home.x && b.y === b.home.y) this.world.blockRect(x0, y0, x1, y1);
  }

  /** The parked bike nearest to (x, y) metres within r. */
  nearestBike(x: number, y: number, r: number): Bike | null {
    let best: Bike | null = null, bd = r;
    for (const b of this.bikes) {
      if (b.rider||b.delivery) continue;
      // the bike's middle, not its base: it is 1.6 m long, end-on
      const d = Math.hypot(b.x - x, b.y - 0.5 - y);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  nearestBench(x: number, y: number, r: number): CampusProp | null {
    let best: CampusProp | null = null, bd = r;
    for (const p of this.benches) {
      const [w, h] = p.o === 'v' ? [0.6, 1.8] : [1.8, 0.6];
      // distance to the bench's footprint
      const dx = Math.max(0, Math.abs(x - p.x) - w / 2), dy = Math.max(0, Math.abs(y - (p.y - h / 2)) - h / 2);
      const d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /** Move a bike / hide it under its rider. Returns true when its collision changed (the caller re-blocks). */
  setBike(b: Bike, x: number, y: number, rider: number, passenger = 0): boolean {
    const before = !b.rider && b.x === b.home.x && b.y === b.home.y;
    b.x = x; b.y = y; b.rider = rider; b.passenger = passenger;
    const px = Math.round(x * PX_PER_M), py = Math.round(y * PX_PER_M);
    b.img.setPosition(px, py).setDepth(py).setVisible(this.visible&&!rider&&(!b.delivery||b.delivery.line===this.line));
    return before !== (!rider && x === b.home.x && y === b.home.y);
  }

  /** Apply the server's list of bikes away from their racks; every bike not in it is back home. */
  syncBikes(list: BikeState[],line=1): boolean {
    this.line=line;
    const away = new Map(list.map((e) => [e[0], e]));
    for(let i=this.bikes.length-1;i>=0;i--){const b=this.bikes[i];if(b.delivery&&!away.has(b.i)){b.img.destroy();const at=this.images.indexOf(b.img);if(at>=0)this.images.splice(at,1);this.bikes.splice(i,1);}}
    for(const e of list)if(e[5]?.kind==='delivery'){
      const appearance=e[5],variant=100+appearance.crates,key=`delivery_tricycle_parked_${appearance.crates}`;if(!this.scene.textures.exists(key))staticTexture(this.scene,key,deliveryTricycleVehicle(appearance.crates,1));
      let b=this.bikes.find(v=>v.i===e[0]);if(!b){const img=this.scene.add.image(e[1]*PX_PER_M,e[2]*PX_PER_M,key).setOrigin(.5,1);b={i:e[0],v:variant,home:{x:e[1],y:e[2]},x:e[1],y:e[2],rider:e[3],passenger:0,img,delivery:appearance};this.bikes.push(b);this.images.push(img);}else{b.delivery=appearance;b.v=variant;b.img.setTexture(key);}
    }
    let changed = false;
    for (const b of this.bikes) {
      const e = away.get(b.i);
      changed = (e ? this.setBike(b, e[1], e[2], e[3], e[4] ?? 0) : this.setBike(b, b.home.x, b.home.y, 0)) || changed;
    }
    return changed;
  }
}

function textureFor(p: CampusProp): string {
  if (p.t === 'bench') return p.o === 'v' ? 'prop_bench_v' : 'prop_bench_h';
  if (p.t === 'bike') return `prop_bike_${(p.v ?? 0) % 4}`;
  if (p.t === 'signpost') return `prop_signpost_${(p.v ?? 0) % 3}`;
  if (p.t === 'car') return `veh_${p.v ?? 0}_${heading(p)}`;
  return `prop_${p.t}`;
}

/** Which way a parked vehicle points: o 'h' → east (s = 1) / west (s = −1), o 'v' → south (nose to the camera) / north. */
function heading(p: CampusProp): Heading {
  if (p.o === 'v') return p.s === -1 ? 'n' : 's';
  return p.s === -1 ? 'w' : 'e';
}
