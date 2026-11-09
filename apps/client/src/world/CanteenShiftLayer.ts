import Phaser from 'phaser';
import { CANTEEN_SHIFT_RULES, CANTEEN_SIDES, canteenStation, canteenWindowName, type CanteenShiftPlace, type CanteenShiftView, type CanteenSideId, type CanteenStationKind } from '@cziu/shared';
import { canteenArrowArt, canteenBoardArt, canteenCarryArt, canteenCrateArt, canteenCuttingArt, canteenFlagArt, CANTEEN_FONT } from '../art/canteenShift';
import { CHAR_H } from '../art/character';
import { PX_PER_M as S } from '../art/ground';
import { removeStaticTexture, staticTexture } from '../rendering/texture';

export interface CanteenPick { kind: CanteenStationKind; index: number }
export interface CanteenLayerView {
  place: CanteenShiftPlace | null;
  shift: CanteenShiftView | null;
  /** Server time, for the unpack bar. */
  at: number;
  pos: { x: number; y: number };
  facing: string;
  /** 0..1 while this player is chopping. */
  chop: number | null;
  ticket: string | null;
}
type Fixture = { x: number; y: number; w: number; d: number };
const KEYS = { board: 'canteen_shift_board', crate: 'canteen_shift_crate', cut: 'canteen_shift_cut', cut2: 'canteen_shift_cut2', flag0: 'canteen_shift_flag0', flag1: 'canteen_shift_flag1', arrow: 'canteen_shift_arrow' } as const;
const sideKey = (side: CanteenSideId) => `canteen_shift_side_${side}`;
/** Screen pixels the name plate takes above a head, where the ticket stacks on top of it. */
const HEAD_TOP = CHAR_H + 3, NAME_PLATE = 22;

/** The board is always there; every other prop appears only while this player's own shift needs it. */
export class CanteenShiftLayer {
  private readonly board: Phaser.GameObjects.Image;
  private readonly crate: Phaser.GameObjects.Image;
  private readonly cut: Phaser.GameObjects.Image;
  private readonly flags: Phaser.GameObjects.Image[];
  private readonly arrows: Phaser.GameObjects.Image[];
  private readonly plate: Phaser.GameObjects.Image;
  private readonly fx: Phaser.GameObjects.Graphics;
  private readonly ticket: Phaser.GameObjects.Text;
  private place: CanteenShiftPlace | null = null;
  private alive = true;

  constructor(private readonly scene: Phaser.Scene, private readonly fixtures: (place: CanteenShiftPlace) => Fixture[]) {
    this.textures();
    const prop = (key: string) => scene.add.image(0, 0, key).setOrigin(.5, 1).setName('in').setVisible(false);
    this.board = prop(KEYS.board); this.crate = prop(KEYS.crate); this.cut = prop(KEYS.cut);
    this.flags = [prop(KEYS.flag0), prop(KEYS.flag1)];
    this.arrows = [0, 1].map(() => scene.add.image(0, 0, KEYS.arrow).setOrigin(.5, 1).setDepth(1e6 - 42).setName('ui').setVisible(false));
    this.plate = scene.add.image(0, 0, sideKey('rice')).setOrigin(.5, 1).setName('in').setVisible(false);
    this.fx = scene.add.graphics().setDepth(1e6 - 43).setName('ui');
    this.ticket = scene.add.text(0, 0, '', { fontFamily: CANTEEN_FONT, fontSize: '12px', color: '#4a2f18', backgroundColor: '#f2dcae', padding: { x: 5, y: 3 } }).setOrigin(.5, 1).setDepth(1e6 - 41).setName('ui').setVisible(false);
    scene.events.once('shutdown', () => this.destroy());
    void document.fonts.load(`12px ${CANTEEN_FONT}`, '缺货一号二窗').catch(() => undefined).then(() => {
      if (!this.alive) return;
      for (const [image, key, art] of [[this.board, KEYS.board, canteenBoardArt()], [this.flags[0], KEYS.flag0, canteenFlagArt(canteenWindowName(0))], [this.flags[1], KEYS.flag1, canteenFlagArt(canteenWindowName(1))]] as const) {
        image.setTexture('__WHITE'); removeStaticTexture(scene, key); staticTexture(scene, key, art); image.setTexture(key);
      }
    });
  }

  private textures() {
    const put = (key: string, art: HTMLCanvasElement) => { if (!this.scene.textures.exists(key)) staticTexture(this.scene, key, art); };
    put(KEYS.board, canteenBoardArt()); put(KEYS.crate, canteenCrateArt()); put(KEYS.cut, canteenCuttingArt()); put(KEYS.cut2, canteenCuttingArt(1));
    put(KEYS.flag0, canteenFlagArt(canteenWindowName(0))); put(KEYS.flag1, canteenFlagArt(canteenWindowName(1))); put(KEYS.arrow, canteenArrowArt());
    for (const side of CANTEEN_SIDES) put(sideKey(side.id), canteenCarryArt(side.id));
  }

  /** In front of the fixture it sits on, so a player standing before the counter still draws over it. */
  private depth(place: CanteenShiftPlace, x: number, y: number) {
    const it = this.fixtures(place).find(i => Math.abs(i.x - x) <= i.w / 2 + .01 && Math.abs(i.y - y) <= i.d / 2 + .01);
    return (it ? it.y + it.d / 2 : y) * S + 1;
  }

  private moveTo(place: CanteenShiftPlace) {
    const set = (image: Phaser.GameObjects.Image, kind: CanteenStationKind, index = 0) => {
      const s = canteenStation(place, kind, index);
      image.setPosition(Math.round(s.ax * S), Math.round(s.ay * S)).setDepth(this.depth(place, s.ax, s.ay));
    };
    set(this.board, 'board'); set(this.crate, 'prep'); set(this.cut, 'bench'); set(this.flags[0], 'window', 0); set(this.flags[1], 'window', 1);
  }

  update(v: CanteenLayerView, now: number) {
    if (!this.alive) return;
    if (v.place !== this.place) { this.place = v.place; if (v.place) this.moveTo(v.place); }
    const here = v.place, shift = here && v.shift?.place === here ? v.shift : null;
    const working = shift?.phase === 'working', unpacking = shift?.phase === 'unpacking', waiting = unpacking && v.at < shift!.readyAt;
    const serving = working && shift!.step === 'serve';
    const prepNext = !!shift && (shift.phase === 'open' || waiting);
    const benchNext = !!shift && !prepNext && !serving;

    this.board.setVisible(!!here);
    this.crate.setVisible(!!shift && !working);
    this.cut.setVisible(!!shift && !prepNext).setTexture(v.chop !== null && Math.floor(now / 140) % 2 ? KEYS.cut2 : KEYS.cut);
    for (const flag of this.flags) flag.setVisible(serving);

    const bounce = Math.round(Math.sin(now / 170) * 2);
    const [a0, a1] = this.arrows;
    // An arrow is for finding the prop: once within reach the prompt says what to do, and an arrow would sit on the player.
    const point = (arrow: Phaser.GameObjects.Image, target: Phaser.GameObjects.Image, kind: CanteenStationKind, index = 0) => {
      const s = canteenStation(here!, kind, index);
      if (Math.hypot(v.pos.x - s.x, v.pos.y - s.y) <= CANTEEN_SHIFT_RULES.reach) return;
      arrow.setPosition(target.x, Math.round(target.y - target.height - 3 + bounce)).setVisible(true);
    };
    a0.setVisible(false); a1.setVisible(false);
    if (serving) { point(a0, this.flags[0], 'window', 0); point(a1, this.flags[1], 'window', 1); }
    else if (prepNext && !waiting) point(a0, this.crate, 'prep');
    else if (benchNext && v.chop === null) point(a0, this.cut, 'bench');

    const fx = this.fx.clear();
    if (waiting) {
      const left = Math.max(0, shift!.readyAt - v.at);
      this.bar(fx, this.crate.x, this.crate.y + 8, 1 - left / CANTEEN_SHIFT_RULES.unpackMs, 0xd8a24a);
    }
    if (v.chop !== null) {
      this.bar(fx, this.cut.x, this.cut.y + 8, v.chop, 0x8fb35a);
      for (let i = 0; i < 3; i++) {
        const t = ((now / 300) + i / 3) % 1, x = this.cut.x + (i - 1) * (4 + t * 8), y = this.cut.y - 16 - Math.sin(t * Math.PI) * 10;
        fx.fillStyle(i === 1 ? 0xd88a3c : 0x8fb35a, 1).fillRect(Math.round(x), Math.round(y), 2, 2);
      }
    }

    const zoom = Math.max(1, this.scene.cameras.main.zoom), x = Math.round(v.pos.x * S), y = Math.round(v.pos.y * S);
    const carrying = serving && !!shift!.ticket;
    this.plate.setVisible(carrying);
    if (carrying) this.plate.setTexture(sideKey(shift!.ticket!.side)).setPosition(x, y - 8).setDepth(y + (v.facing === 'up' ? -1 : 1));
    this.ticket.setVisible(!!v.ticket && !!here);
    if (v.ticket && here) {
      // A phone's HUD reaches the player's head, so there the ticket hangs under the feet.
      const under = innerWidth < 760, at = under ? y + 5 : y - HEAD_TOP - NAME_PLATE / zoom;
      if (this.ticket.text !== v.ticket) this.ticket.setText(v.ticket);
      this.ticket.setOrigin(.5, under ? 0 : 1).setScale(1 / zoom).setPosition(x, at);
      const w = this.ticket.displayWidth + 4 / zoom, h = this.ticket.displayHeight + 4 / zoom;
      fx.fillStyle(0x5e4633, 1).fillRect(x - w / 2, under ? at - 2 / zoom : at - h + 2 / zoom, w, h);
    }
  }

  private bar(fx: Phaser.GameObjects.Graphics, x: number, y: number, value: number, color: number) {
    const w = 30, h = 6, left = Math.round(x - w / 2), top = Math.round(y - h);
    fx.fillStyle(0x3f2a1a, 1).fillRect(left, top, w, h);
    fx.fillStyle(0xeee1b9, 1).fillRect(left + 1, top + 1, w - 2, h - 2);
    fx.fillStyle(color, 1).fillRect(left + 1, top + 1, Math.round((w - 2) * Math.max(0, Math.min(1, value))), h - 2);
  }

  /** The visible prop under a world-pixel click. */
  pick(X: number, Y: number): CanteenPick | null {
    const on = (image: Phaser.GameObjects.Image) => image.visible && image.getBounds().contains(X, Y);
    if (on(this.flags[0])) return { kind: 'window', index: 0 };
    if (on(this.flags[1])) return { kind: 'window', index: 1 };
    if (on(this.cut)) return { kind: 'bench', index: 0 };
    if (on(this.crate)) return { kind: 'prep', index: 0 };
    if (on(this.board)) return { kind: 'board', index: 0 };
    return null;
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    for (const object of [this.board, this.crate, this.cut, ...this.flags, ...this.arrows, this.plate, this.fx, this.ticket]) object.destroy();
    for (const key of [...Object.values(KEYS), ...CANTEEN_SIDES.map(s => sideKey(s.id))]) removeStaticTexture(this.scene, key);
  }
}
