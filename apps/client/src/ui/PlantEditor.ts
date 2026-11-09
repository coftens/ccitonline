import Phaser from 'phaser';
import { PLANTS } from '../art/plants';
import { PX_PER_M } from '../art/ground';
import type { PlantLayer } from '../world/PlantLayer';
import { byId } from '../hud';

/**
 * F2 planting editor (desktop): pick a tree/shrub, left-click to plant, right-click (or Shift+click) to remove.
 * Edits auto-save to this browser; 导出 downloads plants.json to drop into apps/client/public/campus/.
 */
export class PlantEditor {
  private on = false;
  private kind = PLANTS[0].id;
  private readonly ghost: Phaser.GameObjects.Image;
  private readonly panel = byId('editor');

  constructor(
    scene: Phaser.Scene,
    private readonly layer: PlantLayer,
    private readonly onChange: () => void,
  ) {
    this.ghost = scene.add.image(0, 0, `plant_${this.kind}`, layer.restFrame(this.kind)).setOrigin(0.5, 1).setAlpha(0.6).setDepth(1e6 - 2).setVisible(false);
    const list = byId('editor-kinds');
    for (const k of PLANTS) {
      const b = document.createElement('button');
      b.className = 'btn kind';
      b.dataset.kind = k.id;
      const thumb = k.paint(layer.season);
      thumb.className = 'thumb';
      b.append(thumb, document.createTextNode(k.name));
      b.addEventListener('click', () => this.pick(k.id));
      list.append(b);
    }
    this.pick(this.kind);
    byId('editor-export').addEventListener('click', () => this.export());
    byId('editor-import').addEventListener('change', (e) => this.import(e));
    byId('editor-reset').addEventListener('click', () => {
      this.layer.clearLocal();
      location.reload();
    });
    scene.input.mouse?.disableContextMenu();
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.on) return;
      const w = p.positionToCamera(scene.cameras.main) as Phaser.Math.Vector2;
      this.ghost.setPosition(Math.round(w.x), Math.round(w.y));
    });
    scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.on) return;
      const w = p.positionToCamera(scene.cameras.main) as Phaser.Math.Vector2;
      const x = Math.round((w.x / PX_PER_M) * 4) / 4, y = Math.round((w.y / PX_PER_M) * 4) / 4;
      if (p.rightButtonDown() || (p.event as MouseEvent).shiftKey) this.layer.removeNear(x, y);
      else this.layer.add({ t: this.kind, x, y });
      this.count();
      this.onChange();
    });
  }

  get active() {
    return this.on;
  }

  toggle() {
    this.on = !this.on;
    this.panel.hidden = !this.on;
    this.ghost.setVisible(this.on);
    this.count();
  }

  private pick(id: string) {
    this.kind = id;
    this.ghost.setTexture(`plant_${id}`, this.layer.restFrame(id));
    this.panel.querySelectorAll<HTMLButtonElement>('.kind').forEach((b) => b.classList.toggle('on', b.dataset.kind === id));
  }

  private count() {
    byId('editor-count').textContent = `已种 ${this.layer.all.length} 株`;
  }

  private export() {
    const blob = new Blob([JSON.stringify({ version: 1, plants: this.layer.all }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'plants.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  private async import(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const data = JSON.parse(await f.text());
    this.layer.set(data.plants ?? data);
    this.count();
    this.onChange();
  }
}
