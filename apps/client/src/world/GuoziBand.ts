import Phaser from 'phaser';
import type { CampusStructure } from '@cziu/shared';
import { bandFloor, bandLight, bandLightPool, bandMarquee, bandMember, bandSpeaker, type BandArt, type BandRole } from '../art/guoziBand';
import { PX_PER_M as S } from '../art/ground';
import { EMOTE_W, emoteSheet } from '../art/emotes';
import { zpx } from '../art/terrain';
import { removeStaticTexture, staticTexture } from '../rendering/texture';

/** A small west-facing performance on the existing east stage, with independently depth-sorted musicians. */
export class GuoziBand {
  private readonly objects: Phaser.GameObjects.Image[] = [];
  private readonly members: { image: Phaser.GameObjects.Image; keys: string[]; phase: number }[] = [];
  private readonly keys: string[] = [];
  private readonly lights: Phaser.GameObjects.Image[] = [];
  private readonly stage?: CampusStructure;
  private marquee?: Phaser.GameObjects.Image;
  private musicNote?: Phaser.GameObjects.Image;
  private musicNoteY = 0;
  private frame = -1;

  constructor(private readonly scene: Phaser.Scene, structures: CampusStructure[]) {
    this.stage = structures.find(s => s.t === 'sunken_plaza');
    const s = this.stage;
    if (!s) return;
    this.add('floor', bandFloor(), 0, 0, -435);
    for (const [n, dy] of [-4.3, 4.4].entries()) {
      this.lights.push(this.add(`light-pool-${n}`, bandLightPool(), -1.2, dy, -434).setAlpha(0));
      this.add(`light-${n}`, bandLight(), -1.2, dy);
    }
    this.marquee = this.add('marquee', bandMarquee(), -4, -6.2);
    for (const [key, type, dx, dy] of [
      ['north-pa', 'pa', -3.1, -7], ['south-pa', 'pa', -3.1, 7],
      ['guitar-amp', 'amp', -1.8, -4.2], ['bass-amp', 'amp', -1.4, 2],
      ['north-monitor', 'monitor', -7.7, -1.8], ['south-monitor', 'monitor', -7.7, 2.4],
    ] as const) this.add(key, bandSpeaker(type), dx, dy);
    const cast: [BandRole, number, number][] = [['guitar', -4.5, -3.6], ['drums', -2, -.4], ['vocal', -7.1, 0], ['bass', -4.8, 3.5], ['keys', -2, 4.8]];
    for (const [phase, [role, dx, dy]] of cast.entries()) {
      const frames = Array.from({ length: 4 }, (_, n) => {
        const key = `guozi_${role}_${n}`; this.keys.push(key); staticTexture(scene, key, bandMember(role, n).canvas); return key;
      });
      const art = bandMember(role, 0);
      const image = this.place(frames[0], art, dx, dy);
      art.canvas.width = art.canvas.height = 1;
      this.members.push({ image, keys: frames, phase });
    }
    // The existing pixel speech bubble, anchored above the singer, marks a live performance.
    this.musicNote = this.add('music-note', { canvas: emoteSheet(['note']), ax: EMOTE_W / 2, ay: 64 }, -7.1, 0, 1e6 - 14).setVisible(false);
    this.musicNoteY = this.musicNote.y;
    void document.fonts.load("12px 'Fusion Pixel 12px Proportional SC'", '果子乐队').catch(() => undefined).then(() => {
      if (!this.marquee?.scene) return;
      const art = bandMarquee(); this.marquee.destroy(); removeStaticTexture(scene, 'guozi_marquee');
      this.marquee = this.add('marquee', art, -4, -6.2);
    });
    scene.events.once('shutdown', () => { for (const key of this.keys) removeStaticTexture(scene, key); });
  }

  private add(name: string, art: BandArt, dx: number, dy: number, depth?: number) {
    const key = `guozi_${name}`;
    if (!this.keys.includes(key)) this.keys.push(key);
    staticTexture(this.scene, key, art.canvas);
    return this.place(key, art, dx, dy, depth);
  }

  private place(key: string, art: BandArt, dx: number, dy: number, depth?: number) {
    const s = this.stage!, x = (s.x + dx) * S, y = (s.y + dy) * S;
    const lift = zpx(-(s.h ?? 2.4) + .9);
    const image = this.scene.add.image(Math.round(x - art.ax), Math.round(y - lift - art.ay), key).setOrigin(0).setDepth(depth ?? y).setName('light');
    this.objects.push(image); return image;
  }

  update(now: number, outdoors: boolean, dark: number, performing = false) {
    if (!this.stage) return;
    const v = this.scene.cameras.main.worldView, s = this.stage;
    const visible = outdoors && v.right >= (s.x - 11) * S && v.x <= (s.x + 1) * S && v.bottom >= (s.y - 11) * S && v.y <= (s.y + 9) * S;
    const shade = Math.round(255 - dark * 22), tint = shade << 16 | shade << 8 | 255;
    for (const image of this.objects) if (image.scene) { image.setVisible(visible); image.setTint(tint); }
    for (const light of this.lights) light.setAlpha(Math.max(0, dark - .25) * .16);
    this.musicNote?.setVisible(visible && performing).clearTint().setY(this.musicNoteY - (performing ? [0, 1, 2, 1][Math.floor(now / 350) % 4] : 0));
    const frame = performing ? Math.floor(now / 260) % 4 : 0;
    if (visible && frame !== this.frame) { this.frame = frame; for (const m of this.members) m.image.setTexture(m.keys[(frame + m.phase) % 4]); }
  }
}
