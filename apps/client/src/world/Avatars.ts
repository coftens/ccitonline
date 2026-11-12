import Phaser from 'phaser';
import { liftPx } from './elevation';
import { ACTIONS, EMOTES, RIDE_POSE, bikePassengerAt, unpackState, type Peer, type SnapEntry, type FarmWoodAnimation } from '@cziu/shared';
import {
  CHAR_H, CHAR_W, DIRS, RIDE_FRAMES, SHEET_FRAMES, SIT_BACK_FRAME, SIT_FRAME, SIT_LEFT_FRAME, SIT_RIGHT_FRAME, WAVE_FRAMES,
  frameIndex, rideFrame,
} from '../art/character';
import { avatarOf, buildAvatarSheet, lookOf } from '../art/avatars';
import { FARM_POSE_W, FARM_POSE_H, FARM_POSE_STEPS, buildFarmPoseSheet, farmPoseFrame, farmActionDuration, type FarmPose } from '../art/farmPose';
export type { FarmPose } from '../art/farmPose';
import { TWO_SEAT_H, TWO_SEAT_W, twoSeatSheet } from '../art/twoSeatBike';
import { EMOTE_H, EMOTE_W, emoteSheet } from '../art/emotes';
import { PX_PER_M } from '../art/ground';
import { LIE_DEPTH, UPPER_BUNK } from './Seats';
import { SnapshotClock, VisualMotion, sampleMotion } from '../net/motion';
import { fishingPoseSheet } from '../art/fishingPose';

const FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";
const BUBBLE_MS = 6000;
/** Lying in a bunk (art/interior.ts bunk), the front frame cropped to a bed's inner width: on the upper bunk the head
 * (rows to the chin) on the pillow, the quilt from the chin down; in the lower one, seen from the bed's foot, rows
 * LIE_PEEK (hair to the eyes) over the near quilt, under the upper frame. Either way row LIE_HEAD is the spot. */
const LIE_HEAD = 11;
const LIE_PEEK: [number, number] = [3, 9];
const EMOTE_MS = 2600;

/** Texture key for a player look; equivalent legacy seeds share a texture. */
export function characterTexture(scene: Phaser.Scene, look: number): string {
  look = lookOf(avatarOf(look));
  const key = `char_${look}`;
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.addCanvas(key, buildAvatarSheet(look))!;
    for (let i = 0; i < SHEET_FRAMES; i++) tex.add(i, 0, i * CHAR_W, 0, CHAR_W, CHAR_H);
  }
  return key;
}

function farmTexture(scene:Phaser.Scene,baseKey:string):string {
  const look=Number(baseKey.replace('char_','')),key=`farm_pose_${look}`;
  if(!scene.textures.exists(key)){
    const tex=scene.textures.addCanvas(key,buildFarmPoseSheet(look))!;
    for(let i=0;i<4*FARM_POSE_STEPS;i++)tex.add(i,0,i*FARM_POSE_W,0,FARM_POSE_W,FARM_POSE_H);
  }
  return key;
}

/** Texture key for a look riding a shared bike of colour variant `bike` (built once per pair). */
export function rideTexture(scene: Phaser.Scene, look: number, bike: number, passenger = false): string {
  look = lookOf(avatarOf(look));
  const key = `two_seat_${look}_${bike}_${passenger ? 'passenger' : 'driver'}`;
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.addCanvas(key, twoSeatSheet(look, bike, passenger))!;
    for (let i = 0; i < RIDE_FRAMES; i++) tex.add(i, 0, i * TWO_SEAT_W, 0, TWO_SEAT_W, TWO_SEAT_H);
  }
  return key;
}

/** Where the rear rider sits on a two-seat bicycle, in whole pixels from the driver's feet, by direction. */
const REAR_SEAT_PX = [0, 1, 2, 3].map((d) => { const s = bikePassengerAt(0, 0, d); return { x: Math.round(s.x * PX_PER_M), y: Math.round(s.y * PX_PER_M) }; });

/** Metres pedalled per pedal-phase flip. */
export const PEDAL_M = 0.7;

export function fishingTexture(scene: Phaser.Scene, look: number): string {
  look=lookOf(avatarOf(look));const key=`fishing_pose_${look}`;
  if(!scene.textures.exists(key)) {
    const texture=scene.textures.addCanvas(key,fishingPoseSheet(look))!;
    for(let i=0;i<8;i++)texture.add(i,0,i*CHAR_W,0,CHAR_W,CHAR_H);
  }
  return key;
}

function emoteTexture(scene: Phaser.Scene): string {
  if (!scene.textures.exists('emotes')) {
    const tex = scene.textures.addCanvas('emotes', emoteSheet(EMOTES))!;
    EMOTES.forEach((_, i) => tex.add(i, 0, i * EMOTE_W, 0, EMOTE_W, EMOTE_H));
  }
  return 'emotes';
}

/**
 * Everything drawn around a character: name tag (constant screen size), chat bubble,
 * emote bubble and one-shot actions (wave, jump, spin). Used for the local player and for remote ones.
 */
export class Avatar {
  readonly tag: Phaser.GameObjects.Text;
  private readonly bubble: Phaser.GameObjects.Text;
  /** wooden-rim speech box with a tail, redrawn when the text changes (local px, scaled with the text) */
  private readonly box: Phaser.GameObjects.Graphics;
  private readonly tail: number;
  private readonly emote: Phaser.GameObjects.Image;
  private bubbleUntil = 0;
  private emoteUntil = 0;
  private act = -1;
  /** the sprite is cropped to the head (lying) */
  private cropped: '' | 'upper' | 'lower' = '';
  /** lying on an upper bunk (else the lower): set by the caller before place() */
  upperBunk = false;
  private actAt = 0;
  private baseKey: string;
  private farmPose:FarmPose|null=null;
  /** the ride sheet while on a bike: place() then takes a rideFrame() index */
  rideKey: string | null = null;
  /** 双人车: the rear rider's seated sheet, drawn as part of this bicycle (see place) */
  rearKey: string | null = null;
  private rear: Phaser.GameObjects.Image | null = null;
  labelLift = 0;
  sportsPose: {key:string;frame:number;lift:number}|null = null;
  fishingPose: {key:string;frame:number}|null = null;

  constructor(
    scene: Phaser.Scene,
    readonly img: Phaser.GameObjects.Image,
    private readonly dpr: number,
    color = '#fff4d6',
  ) {
    this.baseKey = img.texture.key;
    const px = (n: number) => `${n * dpr}px`;
    this.tag = scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: px(12), color, align: 'center', stroke: '#2a1708', strokeThickness: 3 * dpr,
    }).setOrigin(0.5, 1).setDepth(1e6 - 10);
    this.bubble = scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: px(12), color: '#3e2512', padding: { x: 7 * dpr, y: 4 * dpr },
      wordWrap: { width: 160 * dpr, useAdvancedWrap: true }, align: 'left',
    }).setOrigin(0.5, 1).setDepth(1e6 - 9).setVisible(false);
    this.box = scene.add.graphics().setDepth(1e6 - 9.5).setVisible(false);
    this.tail = 5 * dpr;
    this.emote = scene.add.image(0, 0, emoteTexture(scene), 0).setOrigin(0.5, 1).setDepth(1e6 - 8).setVisible(false);
  }

  /** Replace a look while preserving a walking, action or riding frame. */
  setLook(key: string, rideKey: string | null = this.rideKey) {
    this.baseKey = key;
    this.rideKey = rideKey;
    this.img.setTexture(rideKey ?? key, this.farmPose?0:this.img.frame.name);
  }

  setName(name: string) {
    this.tag.setText(name);
    // a whole-pixel half width, so the centred tag lands on the same pixel grid as the sprite (no shimmer)
    this.tag.setOrigin(Math.round(this.tag.width / 2) / Math.max(1, this.tag.width), 1);
  }

  say(text: string, now: number) {
    this.bubble.setText(text).setVisible(true);
    const w = this.bubble.width, h = this.bubble.height, t = this.tail, d = this.dpr;
    const g = this.box.clear().setVisible(true);
    g.fillStyle(0x6b3f1e, 1).fillRect(-w / 2 - 2 * d, -h - t - 2 * d, w + 4 * d, h + 4 * d);
    g.fillTriangle(-t - 2 * d, -t, t + 2 * d, -t, 0, 2 * d);
    g.fillStyle(0xfff6dc, 1).fillRect(-w / 2, -h - t, w, h);
    g.fillTriangle(-t, -t - 1, t, -t - 1, 0, -d);
    g.fillStyle(0xe9d3a6, 1).fillRect(-w / 2, -t - 2 * d, w, 2 * d);
    this.bubbleUntil = now + BUBBLE_MS + text.length * 80;
  }

  showEmote(e: number, now: number) {
    this.emote.setFrame(e).setVisible(true);
    this.emoteUntil = now + EMOTE_MS;
  }

  doAction(a: number, now: number) {
    this.act = a;
    this.actAt = now;
  }

  /** The farming controller supplies one timeline for body, hands and held tool. */
  setFarmPose(pose:FarmPose|null){this.farmPose=pose?{...pose}:null;if(pose)this.act=-1;}

  /** True while a one-shot action is playing (the caller should not override the frame then). */
  get acting(): boolean {
    return this.act >= 0;
  }

  /**
   * Position everything for this frame. (x, y) = feet in world px; frame = walk frame to show unless an
   * action overrides it; zoom keeps the text at a constant screen size.
   */
  place(x: number, y: number, dir: number, frame: number, zoom: number, now: number, depth = y) {
    let dy = 0;
    let f = frame;
    const farming=this.farmPose&&!this.rideKey?this.farmPose:null;
    const key = this.sportsPose?.key ?? this.rideKey ?? (farming?farmTexture(this.img.scene,this.baseKey):this.fishingPose?.key ?? this.baseKey);
    if (this.img.texture.key !== key) this.img.setTexture(key, f);
    if (this.rideKey) this.act = -1;
    else if (this.act >= 0) {
      const t = now - this.actAt;
      const name = ACTIONS[this.act];
      if (name === 'wave' && t < 1600) f = WAVE_FRAMES[Math.floor(t / 200) % 2];
      else if (name === 'jump' && t < 900) dy = -Math.abs(Math.sin((t / 450) * Math.PI)) * 12;
      else if (name === 'spin' && t < 800) f = frameIndex(DIRS[[0, 2, 3, 1][Math.floor(t / 100) % 4]], 0);
      else if (name === 'sit' || name === 'sitb') f = dir === 1 ? SIT_LEFT_FRAME : dir === 2 ? SIT_RIGHT_FRAME : name === 'sitb' ? SIT_BACK_FRAME : SIT_FRAME;
      else if (name === 'lie') f = frameIndex('down', 0);
      else this.act = -1;
    }
    if(farming){f=farmPoseFrame(farming);dy=0;}
    if(this.sportsPose){f=this.sportsPose.frame;dy-=this.sportsPose.lift;}
    else if(this.fishingPose&&!this.rideKey&&!farming)f=this.fishingPose.frame;
    void dir;
    // lying in bed: only the head shows on the pillow, its chin at (x, y)
    const lying = this.lying;
    const crop = lying ? (this.upperBunk ? 'upper' : 'lower') : '';
    if (crop !== this.cropped) {
      this.cropped = crop;
      if (crop === 'upper') this.img.setCrop(2, 0, CHAR_W - 4, LIE_HEAD);
      else if (crop === 'lower') this.img.setCrop(2, LIE_PEEK[0], CHAR_W - 4, LIE_PEEK[1] - LIE_PEEK[0]);
      else this.img.setCrop();
    }
    // everything snaps to the sprite's whole-pixel position: a tag at fractional coordinates rounds differently
    // from the sprite each frame while the camera eases, and wobbles a pixel (用户 11-03: 文字会抖动)
    const rx = Math.round(x), ry = Math.round(y + dy);
    this.img.setPosition(rx, ry + (lying ? CHAR_H - LIE_HEAD : 0)).setDepth(depth).setFrame(f);
    // The rear rider is part of the bicycle's sprite: the same whole pixels, terrain lift, frame and depth as the
    // bike, so on every screen the two move as one body and cannot drift or shake apart.
    if (this.rideKey && this.rearKey) {
      this.rear ??= this.img.scene.add.image(0, 0, this.rearKey, f).setOrigin(0.5, 1);
      if (this.rear.texture.key !== this.rearKey) this.rear.setTexture(this.rearKey, f);
      const seat = REAR_SEAT_PX[dir & 3];
      this.rear.setPosition(rx + seat.x, ry + seat.y).setDepth(depth + (dir === 0 ? -0.01 : 0.01)).setFrame(f).setVisible(this.img.visible);
    } else this.rear?.setVisible(false);
    const s = 1 / zoom;
    let top = ry - (this.rideKey ? this.img.height - 1 : lying ? (this.upperBunk ? LIE_HEAD : LIE_HEAD - LIE_PEEK[0]) + 3 : CHAR_H + 3) - this.labelLift / zoom;
    if (now < this.emoteUntil) {
      this.emote.setPosition(rx, top).setVisible(true);
      top -= EMOTE_H + 2;
    } else if (this.emote.visible) this.emote.setVisible(false);
    this.tag.setPosition(rx, top).setScale(s);
    top = Math.round((top - this.tag.displayHeight - 3 * s) * zoom) / zoom;
    if (now < this.bubbleUntil) {
      this.box.setPosition(rx, top).setScale(s);
      this.bubble.setPosition(rx, top - this.tail * s).setScale(s);
    } else if (this.bubble.visible) {
      this.bubble.setVisible(false);
      this.box.setVisible(false);
    }
  }

  /** A sitting pose ends when the player moves. */
  stopPose() {
    if (this.sitting) this.act = -1;
  }

  get sitting(): boolean {
    return this.act >= 0 && (ACTIONS[this.act] === 'sit' || ACTIONS[this.act] === 'sitb' || ACTIONS[this.act] === 'lie');
  }

  get lying(): boolean {
    return this.act >= 0 && ACTIONS[this.act] === 'lie' && !this.rideKey;
  }

  /** The drawn bicycle and its rear rider, for checks: whole-pixel positions, depth and visibility. */
  inspectRide() {
    const img = this.img, rear = this.rear;
    return { visible: img.visible, x: img.x, y: img.y, depth: img.depth, rideKey: this.rideKey,
      rear: rear ? { visible: rear.visible, x: rear.x, y: rear.y, depth: rear.depth, key: rear.texture.key, frame: rear.frame.name } : null };
  }

  setVisible(v: boolean) {
    this.img.setVisible(v);
    this.rear?.setVisible(v && !!this.rideKey && !!this.rearKey);
    this.tag.setVisible(v);
    if (!v) {
      this.bubble.setVisible(false);
      this.box.setVisible(false);
      this.emote.setVisible(false);
      this.bubbleUntil = 0;
    }
  }

  destroy() {
    this.img.destroy();
    this.rear?.destroy();
    this.tag.destroy();
    this.bubble.destroy();
    this.box.destroy();
    this.emote.destroy();
  }
}

type ForestTool=NonNullable<FarmWoodAnimation['tool']>|'hoe';
interface Remote {
  peer: Peer;
  avatar: Avatar;
  shadow: Phaser.GameObjects.Ellipse;
  samples: { at: number; x: number; y: number; state: number }[];
  seenAt: number;
  walked: number;
  lx: number;
  ly: number;
  pedal: number;
  state: number;
  /** shown this frame (a rear rider is shown even though the driver's bicycle draws the body) */
  drawn: boolean;
  visual: VisualMotion;
  forest?:{durationScale?:number;at:number;dir:number;grade:number;x:number;y:number;tool:ForestTool;allowMovement:boolean};
}

/** Other players on this line: roster from JSON messages, positions from 10 Hz snapshots, drawn interpolated. */
export class RemotePlayers {
  private readonly all = new Map<number, Remote>();
  private clock = new SnapshotClock();
  private updatedAt = 0;
  /** colour variant of the bike a player rides (from the server's bike list) */
  bikeOf: (id: number) => number = () => 0;
  driverOf: (id: number) => number = () => 0;
  /** the look of whoever sits behind this driver (null: nobody), so the driver's bicycle can draw them */
  rearLook: (driverId: number) => number | null = () => null;
  localDriver: (id: number) => { x: number; y: number; state: number } | null = () => null;
  /** true where a remote player stands on the floor I am on (drawn with the indoor lighting) */
  indoors: (x: number, y: number) => boolean = () => false;
  /** px a player lying at (x, y) is lifted by: the bunk spot there (lower / upper) on my floor */
  lieLift: (x: number, y: number) => number = () => 0;
  /** Farm vehicles draw the seated driver; retain their name and speech above it. */
  farmDriver: (peer: Peer) => boolean = () => false;

  constructor(private readonly scene: Phaser.Scene, private readonly dpr: number) {}

  get count(): number {
    return this.all.size;
  }

  reset(roster: Peer[]) {
    this.clock = new SnapshotClock();
    for (const r of this.all.values()) this.kill(r);
    this.all.clear();
    for (const p of roster) this.add(p);
  }

  add(p: Peer) {
    if (this.all.has(p.id)) return this.rename(p);
    const img = this.scene.add.image(0, 0, characterTexture(this.scene, p.look), 0).setOrigin(0.5, 1).setVisible(false);
    const avatar = new Avatar(this.scene, img, this.dpr, '#d8f0ff');
    avatar.setName(p.name);
    avatar.setVisible(false);
    const shadow = this.scene.add.ellipse(0, 0, 13, 5, 0x1a1410, 0.32).setVisible(false);
    this.all.set(p.id, { peer: p, avatar, shadow, samples: [], seenAt: 0, walked: 0, lx: 0, ly: 0, pedal: 0, state: 0, drawn: false, visual: new VisualMotion() });
  }

  rename(p: Peer) {
    const r = this.all.get(p.id);
    if (!r) return;
    if(r.peer.acct!==p.acct)this.cancelForestAct(p.id);
    if (r.peer.look !== p.look) {
      r.avatar.setLook(characterTexture(this.scene, p.look), r.avatar.rideKey ? rideTexture(this.scene, p.look, this.bikeOf(p.id), !!this.driverOf(p.id)) : null);
    }
    r.peer = p;
    r.avatar.setName(p.name);
  }

  remove(id: number) {
    const r = this.all.get(id);
    if (!r) return;
    this.kill(r);
    this.all.delete(id);
  }

  private kill(r: Remote) {
    r.avatar.destroy();
    r.shadow.destroy();
  }

  snapshot(list: SnapEntry[], now: number, serverTime = now >>> 0) {
    const at = this.clock.push(serverTime, now);
    if (at === null) return;
    if (this.clock.shift) for (const remote of this.all.values()) {
      for (const sample of remote.samples) sample.at += this.clock.shift;
    }
    for (const e of list) {
      const r = this.all.get(e.id);
      if (!r) continue;
      const x = e.x * PX_PER_M, y = e.y * PX_PER_M, last = r.samples[r.samples.length - 1];
      if (last && Math.hypot(x - last.x, y - last.y) > 12 * PX_PER_M) r.samples.length = 0;
      r.samples.push({ at, x, y, state: e.state });
      if (r.samples.length > 24) r.samples.shift();
      r.seenAt = now;
    }
  }

  chat(id: number, text: string, now: number) {
    this.all.get(id)?.avatar.say(text, now);
  }

  emote(id: number, e: number, now: number) {
    this.all.get(id)?.avatar.showEmote(e, now);
  }

  act(id: number, a: number, now: number) {
    this.cancelForestAct(id);
    this.all.get(id)?.avatar.doAction(a, now);
  }

  /** Only authoritative nearby gathering messages may start a remote work pose. */
  forestAct(id:number,dir:number,grade:number,now:number,tool:ForestTool='axe',allowMovement=false,durationScale=1):boolean {
    if(tool!=='axe'&&tool!=='scythe'&&tool!=='harvest'&&tool!=='hoe')return false;
    const r=this.all.get(id);
    if(!r?.drawn||!Number.isFinite(now)||!Number.isInteger(dir)||dir<0||dir>3||!Number.isInteger(grade)||grade<0||grade>4||unpackState(r.state).pose||unpackState(r.state).moving&&!allowMovement||this.farmDriver(r.peer)||this.indoors(r.lx/PX_PER_M,r.ly/PX_PER_M))return false;
    r.forest={durationScale,at:now,dir,grade,x:r.lx,y:r.ly,tool,allowMovement};
    r.avatar.setFarmPose({tool,grade,dir,progress:0,charging:false});
    return true;
  }
  cancelForestAct(id:number){
    const r=this.all.get(id);if(!r?.forest)return;
    r.forest=undefined;r.avatar.setFarmPose(null);
  }
  clearForestActs(){for(const r of this.all.values())this.cancelForestAct(r.peer.id);}
  forestActs(){return [...this.all.values()].filter(r=>r.forest).map(r=>({id:r.peer.id,tool:r.forest!.tool,allowMovement:r.forest!.allowMovement,dir:r.forest!.dir,grade:r.forest!.grade,at:r.forest!.at,texture:r.avatar.img.texture.key,frame:r.avatar.img.frame.name}));}

  /** Drawn bicycles and riders by player id, for checks. */
  inspectRides(): Record<number, ReturnType<Avatar['inspectRide']> & { state: number; updatedAt: number }> {
    const out: Record<number, ReturnType<Avatar['inspectRide']> & { state: number; updatedAt: number }> = {};
    for (const r of this.all.values()) if (r.drawn) out[r.peer.id] = { ...r.avatar.inspectRide(), state: r.state, updatedAt: this.updatedAt };
    return out;
  }

  /** The remote player whose sprite covers world px (X, Y). */
  pick(X: number, Y: number): Peer | null {
    let best: Remote | null = null;
    for (const r of this.all.values()) {
      const img = r.avatar.img;
      if (!r.drawn || Math.abs(X - img.x) > img.width / 2 || Y > img.y || Y < img.y - img.height) continue;
      if (!best || img.depth > best.avatar.img.depth) best = r;
    }
    return best?.peer ?? null;
  }

  /** Every drawn remote player's position (world px). */
  setSportsPose(id:number,pose:Avatar['sportsPose']) { const avatar=this.all.get(id)?.avatar;if(avatar)avatar.sportsPose=pose; }

  /** Every drawn remote player's position (world px). */
  eachDrawn(fn: (X: number, Y: number) => void) {
    for (const r of this.all.values()) if (r.drawn) fn(r.lx, r.ly);
  }

  /** Where a remote player is drawn (world px), if visible. */
  where(id: number): { x: number; y: number } | null {
    const r = this.all.get(id);
    return r && r.drawn ? { x: r.lx, y: r.ly } : null;
  }

  motion(id: number): { x: number; y: number; state: number } | null {
    const r = this.all.get(id);
    return r?.drawn ? { x: r.lx / PX_PER_M, y: r.ly / PX_PER_M, state: r.state } : null;
  }

  /** The roster entry of a player on the line (name card bits). */
  peer(id: number): Peer | undefined {
    return this.all.get(id)?.peer;
  }

  name(id: number): string | undefined {
    return this.all.get(id)?.peer.name;
  }

  /** A drawn remote player's avatar, for a short pose the scene times itself (the picnic mat's bend). */
  avatarOf(id: number): Avatar | null {
    const r = this.all.get(id);
    return r?.drawn ? r.avatar : null;
  }

  /** The drawn player on this line signed in as `acct`, if any. */
  idOfAccount(acct: number): number | null {
    for (const r of this.all.values()) if (r.peer.acct === acct && r.drawn) return r.peer.id;
    return null;
  }

  update(now: number, zoom: number) {
    this.updatedAt = now;
    const at = this.clock.renderAt(now);
    for (const r of [...this.all.values()].sort((a,b) => Number(!!this.driverOf(a.peer.id)) - Number(!!this.driverOf(b.peer.id)))) {
      const visible = r.samples.length > 0 && now - r.seenAt < 1500;
      if (!visible) {
        this.cancelForestAct(r.peer.id);
        r.visual.reset(); r.drawn = false;
        r.avatar.setVisible(false); r.shadow.setVisible(false);
        continue;
      }
      const driverId = this.driverOf(r.peer.id), driver = this.all.get(driverId);
      let carried = false;
      const sample = r.visual.follow(sampleMotion(r.samples, at), now, PX_PER_M);
      const lead = this.localDriver(driverId) ?? (driver && now - driver.seenAt < 1500 ? { x: driver.lx / PX_PER_M, y: driver.ly / PX_PER_M, state: driver.state } : null);
      if (lead) {
        // on the rear seat of the bicycle as it is drawn this frame, turns included: easing it made the rider slide off
        const seat = bikePassengerAt(lead.x, lead.y, lead.state);
        sample.x = seat.x * PX_PER_M; sample.y = seat.y * PX_PER_M; sample.state = lead.state;
        // the driver's bicycle draws this rider; this avatar keeps only the name tag, bubble and emote
        carried = true;
      }
      const { x, y } = sample; r.state = sample.state;
      const st = unpackState(sample.state);
      const moved = Math.hypot(x - r.lx, y - r.ly);
      r.lx = x; r.ly = y;
      r.walked = st.moving ? r.walked + moved / PX_PER_M : 0;
      const riding = st.pose === RIDE_POSE;
      const forest=r.forest;
      if(forest&&(now-forest.at>=farmActionDuration(forest.tool,forest.durationScale)||now<forest.at||riding||st.moving&&!forest.allowMovement||st.pose!==0||!forest.allowMovement&&Math.hypot(x-forest.x,y-forest.y)>.5*PX_PER_M||this.farmDriver(r.peer)||this.indoors(x/PX_PER_M,y/PX_PER_M)))this.cancelForestAct(r.peer.id);
      if(r.forest)r.avatar.setFarmPose({tool:r.forest.tool,grade:r.forest.grade,dir:r.forest.dir,progress:(now-r.forest.at)/farmActionDuration(r.forest.tool,r.forest.durationScale),charging:false});
      r.avatar.rideKey = riding ? rideTexture(this.scene, r.peer.look, this.bikeOf(r.peer.id), !!driverId) : null;
      const rearLook = riding && !driverId ? this.rearLook(r.peer.id) : null;
      r.avatar.rearKey = rearLook === null ? null : rideTexture(this.scene, rearLook, this.bikeOf(r.peer.id), true);
      r.avatar.labelLift = driverId ? 16 : 0;
      if (st.moving) r.avatar.stopPose();
      if (st.pose && !riding && !r.avatar.sitting && !st.moving&&!r.forest) r.avatar.doAction(st.pose - 1, now);
      if (riding && st.moving) r.pedal += moved / PX_PER_M;
      const frame = riding ? rideFrame(st.dir, Math.floor(r.pedal / PEDAL_M))
        : frameIndex(DIRS[st.dir], r.walked > 0 ? Math.floor(r.walked / (st.running ? 0.55 : 0.42)) + 1 : 0);
      if (!r.drawn) { r.drawn = true; r.avatar.setVisible(true); r.shadow.setVisible(true); }
      const inside = this.indoors(x / PX_PER_M, y / PX_PER_M);
      const lift = inside ? 0 : liftPx(x / PX_PER_M, y / PX_PER_M);
      r.avatar.img.setName(inside ? 'in' : '');
      // in a bunk: lifted onto the lower / upper mattress like the local sleeper (Seats.ts), no shadow on the floor
      const lie = r.avatar.lying ? this.lieLift(x / PX_PER_M, y / PX_PER_M) : 0;
      r.avatar.upperBunk = lie >= UPPER_BUNK;
      r.avatar.place(x, y - lift - lie, st.dir, frame, zoom, now, y + lie * LIE_DEPTH);
      r.avatar.tag.setVisible(zoom >= 1); // the overview would be a wall of names
      const farmDriver = this.farmDriver(r.peer);
      r.avatar.img.setVisible(!farmDriver && !carried);
      r.shadow.setVisible(!r.avatar.lying && !farmDriver && !carried);
      r.shadow.setPosition(Math.round(x), Math.round(y - lift) - 1).setDepth(y - 0.5).setScale(riding && (st.dir === 1 || st.dir === 2) ? 2 : 1, 1);
    }
  }
}
