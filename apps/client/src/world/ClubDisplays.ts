import Phaser from 'phaser';
import { clubBubbleLines, type CampusStructure, type StallState } from '@cziu/shared';
import { CHAR_H } from '../art/character';
import { PX_PER_M } from '../art/ground';
import { characterTexture } from './Avatars';

const FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";
const WIDTH = 164, HEIGHT = 46, DEPTH = 1e6 - 30;
type Display = {
  signature: string; x: number; y: number;
  people: { image: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Ellipse; label: Phaser.GameObjects.Text; hover: boolean }[];
  bubble?: Phaser.GameObjects.Container;
};

/** Public exhibition figures, separate from live players and collision. */
export class ClubDisplays {
  private readonly displays = new Map<string, Display>();
  private readonly spots: Map<string, CampusStructure>;

  constructor(private readonly scene: Phaser.Scene, structures: CampusStructure[]) {
    this.spots = new Map(structures.filter(s => s.t === 'club_stall' && s.k).map(s => [s.k!, s]));
    scene.events.once('shutdown', () => { for (const d of this.displays.values()) this.remove(d); this.displays.clear(); });
  }

  setList(list: StallState[]) {
    const active = new Set(list.filter(c => c.status === 'active').map(c => c.id));
    for (const [id, d] of this.displays) if (!active.has(id)) { this.remove(d); this.displays.delete(id); }
    for (const c of list) {
      const s = this.spots.get(c.id);
      if (c.status !== 'active' || !s) continue;
      const signature = JSON.stringify([c.bubble, c.standins]);
      const old = this.displays.get(c.id);
      if (old?.signature === signature) continue;
      if (old) this.remove(old);
      const x = Math.round(s.x * PX_PER_M), y = Math.round(s.y * PX_PER_M);
      const d: Display = { signature, x, y, people: [] };
      for (const [i, p] of (c.standins ?? []).entries()) {
        const px = x + (i - ((c.standins?.length ?? 1) - 1) / 2) * 24, py = y + 23;
        const shadow = this.scene.add.ellipse(px, py - 1, 13, 5, 0x332719, 0.24).setDepth(py - 0.1).setVisible(false);
        const image = this.scene.add.image(px, py, characterTexture(this.scene, p.look), 0)
          .setOrigin(0.5, 1).setDepth(py).setName(`club-standin:${c.id}:${p.acct}`).setVisible(false);
        const label = this.scene.add.text(px, py - CHAR_H - 3, `${p.name} · 招新替身`, {
          fontFamily: FONT, fontSize: '12px', color: '#fff4d6', stroke: '#352317', strokeThickness: 3,
        }).setOrigin(0.5, 1).setDepth(DEPTH + 2).setVisible(false);
        const person = { image, shadow, label, hover: false };
        image.setInteractive().on('pointerover', () => { person.hover = true; }).on('pointerout', () => { person.hover = false; });
        d.people.push(person);
      }
      if (c.bubble) {
        const g = this.scene.add.graphics();
        g.fillStyle(0x332315, 0.2).fillRect(-WIDTH / 2 + 2, -HEIGHT + 3, WIDTH, HEIGHT);
        g.fillStyle(0x684325).fillRect(-WIDTH / 2, -HEIGHT, WIDTH, HEIGHT).fillRect(-4, 0, 8, 7);
        g.fillStyle(0xd9b780).fillRect(-WIDTH / 2 + 2, -HEIGHT + 2, WIDTH - 4, HEIGHT - 4);
        g.fillStyle(0xfff4d6).fillRect(-WIDTH / 2 + 4, -HEIGHT + 4, WIDTH - 8, HEIGHT - 8).fillRect(-2, -2, 4, 7);
        const label = this.scene.add.text(0, -HEIGHT / 2, clubBubbleLines(c.bubble), {
          fontFamily: FONT, fontSize: '12px', color: '#3e2512', align: 'center', lineSpacing: 4,
          resolution: Math.max(1, Math.ceil(window.devicePixelRatio)),
        }).setOrigin(0.5);
        const fit = () => { if (label.scene) { label.updateText(); label.setScale(Math.min(1, (WIDTH - 16) / label.width, (HEIGHT - 10) / label.height)); } };
        fit();
        void document.fonts.load(`12px ${FONT}`, c.bubble).catch(() => undefined).then(fit);
        d.bubble = this.scene.add.container(x, y - 99, [g, label]).setDepth(DEPTH).setName(`club-bubble:${c.id}`).setVisible(false);
      }
      this.displays.set(c.id, d);
    }
  }

  update(pos: { x: number; y: number } | null) {
    const camera = this.scene.cameras.main, zoom = camera.zoom;
    const visibleBoxes: { x: number; y: number }[] = [];
    // Give the closest booth priority when zooming out or when booths stand close together.
    const ordered = [...this.displays.values()].sort((a, b) => pos ? Math.hypot(a.x / PX_PER_M - pos.x, a.y / PX_PER_M - pos.y) - Math.hypot(b.x / PX_PER_M - pos.x, b.y / PX_PER_M - pos.y) : 0);
    for (const d of ordered) {
      const visible = !!pos && camera.worldView.contains(d.x, d.y);
      for (const p of d.people) {
        p.image.setVisible(visible); p.shadow.setVisible(visible);
        p.label.setScale(1 / zoom).setVisible(visible && p.hover);
        if (!visible) p.hover = false;
      }
      if (!d.bubble) continue;
      const x = d.bubble.x * zoom, y = d.bubble.y * zoom;
      const show = visible && Math.hypot(d.x / PX_PER_M - pos!.x, d.y / PX_PER_M - pos!.y) < 18
        && !visibleBoxes.some(b => Math.abs(b.x - x) < WIDTH + 8 && Math.abs(b.y - y) < HEIGHT + 12);
      d.bubble.setScale(1 / zoom).setVisible(show);
      if (show) visibleBoxes.push({ x, y });
    }
  }

  private remove(d: Display) {
    d.bubble?.destroy();
    for (const p of d.people) { p.image.destroy(); p.shadow.destroy(); p.label.destroy(); }
  }
}
