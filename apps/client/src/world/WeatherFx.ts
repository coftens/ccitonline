import Phaser from 'phaser';
import { weatherFromWmo, type Weather } from '@cziu/shared';

/** Above the world, below labels and name tags (DayNight leaves depth ≥ 9e5 untinted). */
const DEPTH = 8.95e5;
const MAX_DROPS = 260;

function textures(scene: Phaser.Scene) {
  if (scene.textures.exists('wx_drop')) return;
  const mk = (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    draw(cv.getContext('2d')!);
    scene.textures.addCanvas(key, cv);
  };
  // slanted rain streak, 2 px wide steps
  mk('wx_drop', 4, 14, (c) => {
    for (let i = 0; i < 7; i++) {
      c.fillStyle = `rgba(214,232,255,${0.35 + i * 0.07})`;
      c.fillRect(i < 4 ? 2 : 1, i * 2, 1, 2);
      if (i > 2) c.fillRect(i < 4 ? 3 : 2, i * 2, 1, 2);
    }
  });
  mk('wx_flake', 5, 5, (c) => {
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.fillRect(2, 0, 1, 5);
    c.fillRect(0, 2, 5, 1);
    c.fillStyle = 'rgba(255,255,255,1)';
    c.fillRect(1, 1, 3, 3);
  });
  mk('wx_splash', 10, 4, (c) => {
    c.fillStyle = 'rgba(214,232,255,0.7)';
    c.fillRect(2, 0, 6, 1);
    c.fillRect(0, 1, 2, 1);
    c.fillRect(8, 1, 2, 1);
    c.fillRect(1, 2, 1, 1);
    c.fillRect(8, 2, 1, 1);
  });
}

interface Drop {
  img: Phaser.GameObjects.Image;
  sx: number;
  sy: number;
  v: number;
  sway: number;
}

/**
 * Rain, snow, fog and lightning over the camera view. Particles live in screen space (constant size and
 * density at any zoom) and are placed in the world each frame. `?weather=rain|storm|snow|fog|cloudy|clear`
 * overrides the live weather for testing.
 */
export class WeatherFx {
  weather: Weather = { kind: 'clear', intensity: 0, text: '晴' };
  private readonly drops: Drop[] = [];
  private readonly splashes: { img: Phaser.GameObjects.Image; life: number }[] = [];
  private readonly fog: Phaser.GameObjects.Rectangle;
  private readonly flash: Phaser.GameObjects.Rectangle;
  private flashAt = 0;
  private nextFlash = 0;
  private readonly pinned: boolean;
  /** a lightning flash just went off (the thunder follows it) */
  onFlash: () => void = () => {};
  /** under a roof: no drops or fog, lightning only through the windows */
  indoors = false;

  /** dpr: device px per CSS px (particles keep their size on high-density screens) */
  constructor(scene: Phaser.Scene, private readonly dpr = 1) {
    textures(scene);
    for (let i = 0; i < MAX_DROPS; i++) {
      this.drops.push({ img: scene.add.image(0, 0, 'wx_drop').setDepth(DEPTH).setVisible(false), sx: Math.random(), sy: Math.random(), v: 0.8 + Math.random() * 0.4, sway: Math.random() * 6 });
    }
    for (let i = 0; i < 40; i++) this.splashes.push({ img: scene.add.image(0, 0, 'wx_splash').setDepth(DEPTH).setVisible(false), life: 0 });
    this.fog = scene.add.rectangle(0, 0, 8, 8, 0xdfe4e8, 0).setOrigin(0, 0).setDepth(DEPTH + 1).setVisible(false);
    this.flash = scene.add.rectangle(0, 0, 8, 8, 0xffffff, 0).setOrigin(0, 0).setDepth(DEPTH + 2).setVisible(false);
    const pin = new URLSearchParams(location.search).get('weather');
    const codes: Record<string, number> = { rain: 63, storm: 95, snow: 73, fog: 45, cloudy: 3, clear: 0 };
    this.pinned = pin !== null && pin in codes;
    if (this.pinned) this.weather = weatherFromWmo(codes[pin!], 12);
  }

  set(w: Weather | undefined) {
    if (w && !this.pinned) this.weather = w;
  }

  /** How much the sky darkens the scene (multiplies DayNight's tint). */
  get shade(): [number, number, number] {
    const { kind, intensity: k } = this.weather;
    if (kind === 'rain' || kind === 'storm') return [1 - 0.24 * k, 1 - 0.2 * k, 1 - 0.12 * k];
    if (kind === 'cloudy') return [1 - 0.1 * k, 1 - 0.09 * k, 1 - 0.05 * k];
    if (kind === 'fog') return [0.94, 0.95, 0.97];
    if (kind === 'snow') return [0.95, 0.96, 1];
    return [1, 1, 1];
  }

  update(cam: Phaser.Cameras.Scene2D.Camera, dt: number, now: number) {
    const { kind, intensity } = this.weather;
    const v = cam.worldView, z = cam.zoom;
    const W = cam.width, H = cam.height;
    const rain = kind === 'rain' || kind === 'storm', snow = kind === 'snow';
    const n = this.indoors ? 0 : rain || snow ? Math.round(MAX_DROPS * Math.min(1, 0.25 + intensity * 0.75) * Math.min(1, (W * H) / (1280 * 800) + 0.2)) : 0;
    this.drops.forEach((d, i) => {
      if (i >= n) {
        if (d.img.visible) d.img.setVisible(false);
        return;
      }
      if (rain) {
        // screen px per second, slanted
        d.sy += (dt * 1100 * d.v) / H;
        d.sx -= (dt * 160 * d.v) / W;
      } else {
        d.sy += (dt * 70 * d.v) / H;
        d.sx += (Math.sin(now / 900 + d.sway) * dt * 30) / W;
      }
      if (d.sy > 1) {
        d.sy -= 1 + Math.random() * 0.1;
        d.sx = Math.random() * 1.1;
        // a drop lands: splash on the ground where it would have hit
        if (rain && Math.random() < 0.35) {
          const s = this.splashes.find((x) => x.life <= 0);
          if (s) {
            s.life = 0.25;
            s.img.setPosition(v.x + (Math.random() * W) / z, v.y + (Math.random() * H) / z).setScale(this.dpr / z).setVisible(true);
          }
        }
      }
      if (d.sx < -0.05) d.sx += 1.1;
      if (d.sx > 1.05) d.sx -= 1.1;
      d.img.setTexture(rain ? 'wx_drop' : 'wx_flake').setPosition(v.x + (d.sx * W) / z, v.y + (d.sy * H) / z)
        .setScale(((rain ? 1 : 0.7 + d.v * 0.5) * this.dpr) / z).setVisible(true);
    });
    for (const s of this.splashes) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.img.setAlpha(Math.max(0, s.life / 0.25));
      if (s.life <= 0) s.img.setVisible(false);
    }
    // fog: a pale veil; lightning: a white flash now and then
    const fogA = this.indoors ? 0 : kind === 'fog' ? 0.32 * intensity + 0.1 : rain ? 0.06 * intensity : 0;
    this.fog.setVisible(fogA > 0);
    if (fogA > 0) this.fog.setPosition(v.x - 8, v.y - 8).setSize(v.width + 16, v.height + 16).setFillStyle(0xdfe4e8, fogA);
    if (kind === 'storm' && now > this.nextFlash) {
      this.flashAt = now;
      this.nextFlash = now + 7000 + Math.random() * 14000;
      this.onFlash();
    }
    const fa = kind === 'storm' ? Math.max(0, 0.55 - (now - this.flashAt) / 260) * (this.indoors ? 0.35 : 1) : 0;
    this.flash.setVisible(fa > 0);
    if (fa > 0) this.flash.setPosition(v.x - 8, v.y - 8).setSize(v.width + 16, v.height + 16).setFillStyle(0xffffff, fa);
  }
}
