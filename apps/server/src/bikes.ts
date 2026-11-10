import { BIKE_RULES, RIDE_POSE, bikePassengerAt, packState, type BikeState,type DeliveryBikeAppearance } from '@cziu/shared';

export interface BikePlayer {
  id: number;
  account: { id: number } | null;
  line: number;
  x: number;
  y: number;
  state: number;
  bike: number;
  passenger: boolean;
  sitAt: number;
}
interface Vehicle { x: number; y: number; rider: number; passenger: number; idleAt: number }
interface Hooks<P extends BikePlayer> {
  players(): Iterable<P>;
  player(id: number): P | undefined;
  eligible(p: P): boolean;
  free(x: number, y: number): { x: number; y: number } | null;
  seat(p: P): void;
  changed(list: BikeState[]): void;
  personalPosition?(owner:number,x:number,y:number,line:number):void;
}

/** Two seats, collision rolls and idle return are decided on the authoritative server. */
export class BikeFleet<P extends BikePlayer> {
  readonly vehicles = new Map<number, Vehicle>();
  private readonly contacts = new Map<string, number>();
  private readonly unboarded = new Map<number, number>();
  private readonly personal=new Map<number,{appearance:DeliveryBikeAppearance;savedAt:number}>();

  constructor(readonly homes: { x: number; y: number }[], private readonly h: Hooks<P>, private readonly random = Math.random) {}

  list(): BikeState[] {
    return [...this.vehicles].map(([i, v]) => [i, v.x, v.y, v.rider, v.passenger,...(this.personal.has(i)?[this.personal.get(i)!.appearance] as const:[])] as BikeState);
  }
  personalBike(i:number){return this.personal.get(i)?.appearance;}
  setPersonal(i:number,x:number,y:number,appearance:DeliveryBikeAppearance){const old=this.personal.get(i),v=this.vehicles.get(i);this.personal.set(i,{appearance,savedAt:old?.savedAt??0});if(!v)this.vehicles.set(i,{x,y,rider:0,passenger:0,idleAt:Date.now()});else if(!v.rider){v.x=x;v.y=y;}this.h.changed(this.list());}
  removePersonal(owner:number){for(const[i,custom]of this.personal)if(custom.appearance.owner===owner&&!this.vehicles.get(i)?.rider){this.vehicles.delete(i);this.personal.delete(i);}this.h.changed(this.list());}
  private savePersonal(i:number,line:number,now:number,force=false){const custom=this.personal.get(i),v=this.vehicles.get(i);if(!custom||!v)return;custom.appearance.line=line;if(force||now-custom.savedAt>=1000){this.h.personalPosition?.(custom.appearance.owner,v.x,v.y,line);custom.savedAt=now;}}

  mount(p: P, i: number, now = Date.now()): boolean {
    const custom=this.personal.get(i),home = this.homes[i]??(custom?this.vehicles.get(i):undefined), v = this.vehicles.get(i);
    if(custom&&(custom.appearance.owner!==p.account?.id||custom.appearance.line!==p.line))return false;
    if (!home || !this.h.eligible(p) || p.bike >= 0 || v?.rider || Math.hypot((v ?? home).x - p.x, (v ?? home).y - p.y) > 4) return false;
    this.vehicles.set(i, { x: p.x, y: p.y, rider: p.id, passenger: 0, idleAt: now });
    p.bike = i; p.passenger = false; p.sitAt = 0;
    p.state = packState(p.state & 3, false, false, RIDE_POSE);
    this.savePersonal(i,p.line,now,true);this.h.changed(this.list());this.h.seat(p);return true;
  }

  board(p: P, i: number, now = Date.now()): boolean {
    if(this.personal.has(i))return false;
    const v = this.vehicles.get(i), driver = v && this.h.player(v.rider);
    if (!v || !driver || v.passenger || p.bike >= 0 || !this.h.eligible(p) || !this.h.eligible(driver) || driver.line !== p.line || driver.account?.id === p.account?.id || Math.hypot(driver.x - p.x, driver.y - p.y) > BIKE_RULES.boardRadius) return false;
    v.passenger = p.id; p.bike = i; p.passenger = true; p.sitAt = 0;
    this.follow(p, driver); this.h.seat(p); this.h.changed(this.list());
    this.unboarded.delete(p.id); void now; return true;
  }

  drop(p: P, x = p.x, y = p.y, now = Date.now()) {
    const i = p.bike, v = this.vehicles.get(i);
    if (i < 0) return;
    if (v?.passenger === p.id) {
      v.passenger = 0; this.leaveSeat(p, now);
    } else if (v?.rider === p.id) {
      const passenger = this.h.player(v.passenger);
      if (passenger) this.leaveSeat(passenger, now);
      v.passenger = 0;
      const at = Number.isFinite(x) && Number.isFinite(y) && Math.hypot(x - p.x, y - p.y) < 3 ? this.h.free(x, y) : null;
      Object.assign(v, at ?? { x: p.x, y: p.y }, { rider: 0, idleAt: now });
      this.savePersonal(i,p.line,now,true);
      this.leaveSeat(p, now);
    } else { this.leaveSeat(p, now); }
    this.h.changed(this.list());
  }

  private leaveSeat(p: P, now: number) {
    p.bike = -1; p.passenger = false; p.state = packState(p.state & 3, false, false);
    Object.assign(p, this.h.free(p.x + .8, p.y) ?? this.h.free(p.x, p.y) ?? { x: p.x, y: p.y });
    this.unboarded.set(p.id, now + 2000); this.h.seat(p);
  }

  private follow(p: P, driver: P) {
    Object.assign(p, bikePassengerAt(driver.x, driver.y, driver.state));
    p.state = driver.state;
  }

  moved(p: P, from: { x: number; y: number }, now = Date.now()) {
    const v = this.vehicles.get(p.bike);
    if (!v || v.rider !== p.id) return;
    v.x = p.x; v.y = p.y;
    if(this.personal.has(p.bike)){this.savePersonal(p.bike,p.line,now);return;}
    if (v.passenger) {
      const rider = this.h.player(v.passenger);
      if (rider) this.follow(rider, p);
      return;
    }
    const dx = p.x - from.x, dy = p.y - from.y, length = dx * dx + dy * dy;
    if (length < .0004 || !this.h.eligible(p)) return;
    for (const q of this.h.players()) {
      if (q === p || !this.h.eligible(q) || q.bike >= 0 || q.line !== p.line || q.account?.id === p.account?.id) continue;
      const key = `${p.id}:${q.id}`, distance = Math.hypot(q.x - p.x, q.y - p.y);
      if (distance > 2.2) this.contacts.delete(key);
      if (distance >= Math.hypot(q.x - from.x, q.y - from.y)) continue;
      if ((this.unboarded.get(q.id) ?? 0) > now || this.contacts.has(key)) continue;
      const t = Math.min(1, Math.max(0, ((q.x - from.x) * dx + (q.y - from.y) * dy) / length));
      if (Math.hypot(q.x - from.x - dx * t, q.y - from.y - dy * t) > BIKE_RULES.collisionRadius) continue;
      this.contacts.set(key, now);
      if (this.random() < BIKE_RULES.collisionChance && this.board(q, p.bike, now)) break;
    }
  }

  tick(now = Date.now()): boolean {
    let changed = false;
    for (const [i, v] of this.vehicles) {
      if (!this.personal.has(i)&&!v.rider && !v.passenger && now - v.idleAt > BIKE_RULES.idleMs) { this.vehicles.delete(i); changed = true; }
    }
    for (const key of this.contacts.keys()) if (key.split(':').some(id => !this.h.player(Number(id)))) this.contacts.delete(key);
    for (const [id, until] of this.unboarded) if (now > until) this.unboarded.delete(id);
    if (changed) this.h.changed(this.list());
    return changed;
  }
}
