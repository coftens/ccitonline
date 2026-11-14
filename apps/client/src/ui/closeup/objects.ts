import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CloseUpDef } from '@cziu/shared';
import { type CloseView, type ViewEnv, ease, tween, wait } from './view';

type ObjectDef = Extract<CloseUpDef, { kind: 'object' }>;
const div = (cls: string, ...kids: (Node | string)[]) => { const e = document.createElement('div'); e.className = cls; e.append(...kids); return e; };

// -------------------------------------------------------------------------------------------- shared renderer

let shared: { gl: THREE.WebGLRenderer; env: THREE.Texture } | null = null;
let failed = false;
function renderer(): { gl: THREE.WebGLRenderer; env: THREE.Texture } | null {
  if (shared || failed) return shared;
  try {
    const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    gl.outputColorSpace = THREE.SRGBColorSpace; gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
    const pm = new THREE.PMREMGenerator(gl), env = pm.fromScene(new RoomEnvironment(), .04).texture;
    pm.dispose();
    shared = { gl, env };
  } catch { failed = true; }
  return shared;
}

// -------------------------------------------------------------------------------------------- textures

const canvas = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')!); return c; };
const tex = (c: HTMLCanvasElement, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
/** a normal map from a greyscale height canvas (dark = cut in) */
function normalFrom(c: HTMLCanvasElement, k = 2.5) {
  const w = c.width, h = c.height, src = c.getContext('2d')!.getImageData(0, 0, w, h).data, out = new ImageData(w, h), H = (x: number, y: number) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * k, dy = (H(x, y + 1) - H(x, y - 1)) * k, l = Math.hypot(dx, dy, 1), o = (y * w + x) * 4;
    out.data[o] = (-dx / l * .5 + .5) * 255; out.data[o + 1] = (dy / l * .5 + .5) * 255; out.data[o + 2] = (1 / l * .5 + .5) * 255; out.data[o + 3] = 255;
  }
  const n = document.createElement('canvas'); n.width = w; n.height = h; n.getContext('2d')!.putImageData(out, 0, 0);
  return tex(n, false);
}
const noise = (g: CanvasRenderingContext2D, w: number, h: number, n: number, col: (r: number) => string, size = 3) => { for (let i = 0; i < n; i++) { const r = Math.random(); g.fillStyle = col(r); g.beginPath(); g.arc(Math.random() * w, Math.random() * h, Math.random() * size + .5, 0, 7); g.fill(); } };
const HAND = "'Long Cang','KaiTi','STKaiti',serif", ENGRAVE = "'Ma Shan Zheng','KaiTi','STKaiti',serif";

/** old copper going green: a colour map with verdigris in the hollows and a roughness map to match */
function patina() {
  const col = canvas(256, 256, (g) => { g.fillStyle = '#9a5a2e'; g.fillRect(0, 0, 256, 256); noise(g, 256, 256, 900, (r) => `rgba(${r < .5 ? '60,140,110' : '200,120,70'},${.12 + r * .25})`, 6); noise(g, 256, 256, 300, () => 'rgba(70,150,120,.5)', 10); });
  const rough = canvas(256, 256, (g) => { g.fillStyle = '#555'; g.fillRect(0, 0, 256, 256); noise(g, 256, 256, 500, (r) => `rgba(255,255,255,${r * .4})`, 8); });
  return { map: tex(col), roughnessMap: tex(rough, false) };
}

// -------------------------------------------------------------------------------------------- models

interface Model { obj: THREE.Object3D; size: number; flip?: boolean; open?: (t: number) => void; spin?: boolean }
const M = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };

/** an old bit key: ring bow, shank, wards; copper with green in it */
function copperKey(scale = 1, steel = false): THREE.Group {
  const mat = steel ? M({ color: 0xa8aeb2, metalness: .9, roughness: .32 }) : M({ ...patina(), metalness: .85, roughness: .55 });
  const g = new THREE.Group();
  const bow = mesh(new THREE.TorusGeometry(.32, .07, 16, 40), mat); bow.position.x = -.85;
  const collar = mesh(new THREE.CylinderGeometry(.09, .09, .14, 20), mat); collar.rotation.z = Math.PI / 2; collar.position.x = -.48;
  const shank = mesh(new THREE.CylinderGeometry(.055, .055, 1.2, 20), mat); shank.rotation.z = Math.PI / 2; shank.position.x = .15;
  const bit = new THREE.Group();
  for (const [x, h] of [[.48, .26], [.6, .18], [.68, .3]] as const) { const b = mesh(new THREE.BoxGeometry(.09, h, .05), mat); b.position.set(x, -h / 2 - .02, 0); bit.add(b); }
  g.add(bow, collar, shank, bit);
  g.scale.setScalar(scale);
  return g;
}

/** the cat's brass tag: a disc on a ring, 煤球 on the front, 替我们收着 cut small on the back */
function brassTag(lines: string[]): Model {
  const face = (text: string, size: number) => {
    const h = canvas(256, 256, (g) => { g.fillStyle = '#bbb'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#222'; g.font = `${size}px ${ENGRAVE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; if (text.length > 3) { g.fillText(text.slice(0, 3), 128, 108); g.fillText(text.slice(3), 128, 160); } else g.fillText(text, 128, 132); noise(g, 256, 256, 300, (r) => `rgba(${r < .5 ? 0 : 255},${r < .5 ? 0 : 255},${r < .5 ? 0 : 255},.08)`, 2); });
    const c = canvas(256, 256, (g) => { g.fillStyle = '#c9a24c'; g.fillRect(0, 0, 256, 256); g.globalCompositeOperation = 'multiply'; g.drawImage(h, 0, 0); g.globalCompositeOperation = 'source-over'; noise(g, 256, 256, 200, () => 'rgba(90,70,30,.12)', 8); });
    return M({ map: tex(c), normalMap: normalFrom(h, 3), metalness: .95, roughness: .3 });
  };
  const edge = M({ color: 0xc9a24c, metalness: .95, roughness: .28 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(.6, .6, .06, 48), [edge, face(lines[0] ?? '煤球', 120), face(lines[1] ?? '', 64)]);
  disc.rotation.x = Math.PI / 2; disc.castShadow = true;
  const ring = mesh(new THREE.TorusGeometry(.14, .025, 10, 24), edge); ring.position.y = .72;
  const g = new THREE.Group(); g.add(disc, ring);
  return { obj: g, size: 1.5, flip: true };
}

/** the biscuit tin: faded paint, rust at the seams, 2004 → 以后 scratched into the lid with a nail; it opens */
function tinBox(lines: string[]): Model {
  const paint = canvas(512, 512, (g) => {
    g.fillStyle = '#1f4a5a'; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = '#d8b25a'; g.lineWidth = 10; g.strokeRect(26, 26, 460, 460);
    for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(216,178,90,${.5 - i * .06})`; g.beginPath(); g.arc(256, 256, 170 - i * 22, 0, 7); g.fill(); g.fillStyle = '#1f4a5a'; g.beginPath(); g.arc(256, 256, 160 - i * 22, 0, 7); g.fill(); }
    noise(g, 512, 512, 1600, (r) => `rgba(${r < .6 ? '120,60,30' : '230,220,200'},${r * .35})`, 10);
    const scr = lines[0] ?? '2004 → 以后';
    g.strokeStyle = 'rgba(235,228,210,.9)'; g.lineWidth = 2.5; g.font = `76px ${HAND}`; g.textAlign = 'center'; g.strokeText(scr, 256, 286);
  });
  const height = canvas(512, 512, (g) => { g.fillStyle = '#aaa'; g.fillRect(0, 0, 512, 512); g.strokeStyle = '#333'; g.lineWidth = 4; g.font = `76px ${HAND}`; g.textAlign = 'center'; g.strokeText(lines[0] ?? '2004 → 以后', 256, 286); });
  const tin = M({ color: 0x9aa3a6, metalness: .85, roughness: .45 }), side = M({ map: tex(canvas(256, 64, (g) => { g.fillStyle = '#1f4a5a'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#d8b25a'; g.fillRect(0, 26, 256, 8); noise(g, 256, 64, 300, () => 'rgba(120,60,30,.4)', 5); })), metalness: .6, roughness: .5 });
  const top = M({ map: tex(paint), normalMap: normalFrom(height, 2), metalness: .6, roughness: .45 });
  const W = 1.5, D = 1.1, Hb = .55, Hl = .16;
  const base = new THREE.Mesh(new THREE.BoxGeometry(W, Hb, D), [side, side, tin, tin, side, side]); base.position.y = Hb / 2; base.castShadow = base.receiveShadow = true;
  const inside = mesh(new THREE.BoxGeometry(W - .06, .02, D - .06), M({ color: 0x5a5a52, metalness: .7, roughness: .5 })); inside.position.y = .06;
  const letter = mesh(new THREE.BoxGeometry(.9, .04, .6), M({ color: 0xefe6cf, roughness: .9 })); letter.position.set(-.05, .12, .05); letter.rotation.y = .12;
  const lid = new THREE.Group();
  const lidBox = new THREE.Mesh(new THREE.BoxGeometry(W + .04, Hl, D + .04), [side, side, top, tin, side, side]); lidBox.castShadow = true; lidBox.position.set(0, Hl / 2, D / 2 + .02);
  lid.add(lidBox); lid.position.set(0, Hb - .04, -D / 2 - .02);
  const g = new THREE.Group(); g.add(base, inside, letter, lid); g.position.y = -.35;
  return { obj: g, size: 2.2, spin: false, open: (t) => { lid.rotation.x = -t * 1.9; lid.position.y = Hb - .04 + t * .05; } };
}

/** the left cloth shoe: black cotton upper, a white sole worn through, wet, smelling of smoke */
function shoe(): Model {
  const sole = new THREE.Shape(); sole.moveTo(-.9, 0); sole.bezierCurveTo(-.95, .32, -.3, .36, .2, .3); sole.bezierCurveTo(.7, .26, .95, .2, .9, 0); sole.bezierCurveTo(.95, -.22, .6, -.28, .2, -.26); sole.bezierCurveTo(-.3, -.3, -.95, -.32, -.9, 0);
  const soleGeo = new THREE.ExtrudeGeometry(sole, { depth: .12, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 3 });
  soleGeo.rotateX(-Math.PI / 2);
  const soleMat = M({ map: tex(canvas(256, 256, (g) => { g.fillStyle = '#d8d2c4'; g.fillRect(0, 0, 256, 256); noise(g, 256, 256, 500, () => 'rgba(40,36,30,.25)', 6); g.fillStyle = 'rgba(30,26,20,.85)'; g.beginPath(); g.ellipse(70, 128, 26, 34, 0, 0, 7); g.fill(); })), roughness: .85 });
  const s = mesh(soleGeo, soleMat);
  const upper = mesh(new THREE.SphereGeometry(.5, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), M({ color: 0x15161a, roughness: .55, map: tex(canvas(128, 128, (g) => { g.fillStyle = '#2a2a2e'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 128; i += 3) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, i, 128, 1); } noise(g, 128, 128, 200, () => 'rgba(10,8,6,.5)', 6); })) }));
  upper.scale.set(1.75, .6, .62); upper.position.set(.1, .14, 0);
  const opening = mesh(new THREE.TorusGeometry(.28, .03, 8, 24), M({ color: 0x0a0a0c, roughness: .6 })); opening.rotation.x = Math.PI / 2; opening.position.set(-.35, .38, 0); opening.scale.set(1.5, 1, 1);
  const g = new THREE.Group(); g.add(s, upper, opening); g.rotation.y = .5;
  return { obj: g, size: 2.1 };
}

/** a hand, burnt black, fingers curled in as if still dug into a door's edge */
function burntHand(): Model {
  const char = M({ color: 0x1a1412, roughness: .95, emissive: 0x2a0800, emissiveIntensity: .25, map: tex(canvas(128, 128, (g) => { g.fillStyle = '#2a201c'; g.fillRect(0, 0, 128, 128); noise(g, 128, 128, 400, (r) => r < .2 ? 'rgba(160,60,20,.5)' : 'rgba(0,0,0,.5)', 3); })) });
  const g = new THREE.Group();
  const palm = mesh(new THREE.CapsuleGeometry(.32, .3, 6, 12), char); palm.scale.set(1, 1, .45); palm.rotation.z = Math.PI / 2;
  g.add(palm);
  for (let f = 0; f < 4; f++) {
    let parent: THREE.Object3D = g; const z = -.27 + f * .18, lens = [.26, .2, .16];
    let x = .5;
    lens.forEach((L, k) => {
      const seg = new THREE.Group(); seg.position.set(k ? lens[k - 1] : x, 0, k ? 0 : z); seg.rotation.z = -(.6 + k * .35);
      const bone = mesh(new THREE.CapsuleGeometry(.065 - k * .008, L, 4, 8), char); bone.rotation.z = Math.PI / 2; bone.position.x = L / 2;
      seg.add(bone); parent.add(seg); parent = seg; x = 0;
    });
  }
  const thumb = mesh(new THREE.CapsuleGeometry(.07, .3, 4, 8), char); thumb.position.set(.15, -.1, .32); thumb.rotation.set(.6, 0, -.9); g.add(thumb);
  g.rotation.set(.3, .4, .2);
  return { obj: g, size: 2 };
}

/** the cassette he recorded his lessons on; the label in someone else's hand */
function cassette(lines: string[]): Model {
  const label = canvas(512, 320, (g) => {
    g.fillStyle = '#efe8d6'; g.fillRect(0, 0, 512, 320);
    g.fillStyle = '#b3261e'; g.fillRect(0, 0, 512, 34);
    g.strokeStyle = 'rgba(60,90,150,.4)'; for (let y = 70; y < 300; y += 34) { g.beginPath(); g.moveTo(20, y); g.lineTo(492, y); g.stroke(); }
    g.fillStyle = '#1d1b1a'; g.font = `30px ${HAND}`;
    (lines.length ? lines : ['']).forEach((l, i) => { const words = [...l]; let row = '', y = 64 + i * 70; for (const ch of words) { if (g.measureText(row + ch).width > 460) { g.fillText(row, 26, y); row = ''; y += 34; } row += ch; } g.fillText(row, 26, y); });
    g.clearRect(150, 160, 212, 70);
  });
  const shell = M({ color: 0x2b2b2e, roughness: .35, metalness: .1 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2, 1.26, .18), [shell, shell, shell, shell, M({ map: tex(label), roughness: .8, transparent: true }), shell]); body.castShadow = true;
  const win = mesh(new THREE.BoxGeometry(.85, .3, .19), M({ color: 0x0c0c0e, roughness: .1, metalness: .2, transparent: true, opacity: .55 })); win.position.y = -.06;
  const reels: THREE.Mesh[] = [];
  for (const x of [-.42, .42]) { const r = mesh(new THREE.CylinderGeometry(.14, .14, .16, 6), M({ color: 0xe8e4da, roughness: .4 })); r.rotation.x = Math.PI / 2; r.position.set(x, -.06, 0); reels.push(r); }
  const tape = mesh(new THREE.CylinderGeometry(.24, .24, .1, 32), M({ color: 0x2a1a10, roughness: .5 })); tape.rotation.x = Math.PI / 2; tape.position.set(-.42, -.06, 0);
  const g = new THREE.Group(); g.add(body, win, tape, ...reels);
  return { obj: g, size: 2.4, flip: false };
}

/** a shard of the mirror: sharp, very bright, and something red at the bottom of it */
function shard(): Model {
  const s = new THREE.Shape(); s.moveTo(0, .9); s.lineTo(.42, .1); s.lineTo(.3, -.7); s.lineTo(-.18, -.82); s.lineTo(-.4, .05); s.lineTo(0, .9);
  const geo = new THREE.ExtrudeGeometry(s, { depth: .04, bevelEnabled: true, bevelSize: .01, bevelThickness: .01, bevelSegments: 1 });
  const glass = mesh(geo, new THREE.MeshPhysicalMaterial({ color: 0xdfe8e6, metalness: 1, roughness: .04, envMapIntensity: 1.4 }));
  const ghost = mesh(new THREE.CircleGeometry(.12, 20), M({ color: 0x5a0a08, emissive: 0x3a0000, emissiveIntensity: .8, transparent: true, opacity: .55 })); ghost.position.set(.02, -.45, .055);
  const g = new THREE.Group(); g.add(glass, ghost);
  return { obj: g, size: 1.9 };
}

/** the archive key on a wooden tag marked 4F */
function archiveKey(): Model {
  const g = new THREE.Group(), k = copperKey(.8, true); k.position.x = .2; g.add(k);
  const tag = new THREE.Mesh(new THREE.BoxGeometry(.5, .3, .05), M({ map: tex(canvas(200, 120, (c) => { c.fillStyle = '#8a6a44'; c.fillRect(0, 0, 200, 120); for (let y = 0; y < 120; y += 4) { c.fillStyle = 'rgba(60,40,20,.2)'; c.fillRect(0, y, 200, 1); } c.fillStyle = '#1d1b1a'; c.font = `bold 64px ${"'Songti SC','SimSun',serif"}`; c.textAlign = 'center'; c.fillText('4F', 100, 84); })), roughness: .8 }));
  tag.position.set(-1.05, -.25, 0); tag.rotation.z = .25; tag.castShadow = true;
  const ring = mesh(new THREE.TorusGeometry(.12, .015, 8, 20), M({ color: 0x9aa0a4, metalness: .9, roughness: .3 })); ring.position.set(-.82, -.05, 0);
  g.add(tag, ring);
  return { obj: g, size: 2.4 };
}

const MODELS: Record<string, (lines: string[]) => Model> = {
  copper_key: () => ({ obj: copperKey(), size: 2.3 }), brass_tag: brassTag, tin_box: tinBox, shoe, burnt_hand: burntHand, cassette, mirror_shard: shard, archive_key: archiveKey,
};
export const OBJECT_MODELS = Object.keys(MODELS);
/** WebGL works here (else the story reads the object's lines instead) */
export const objectsAvailable = () => !!renderer();

// -------------------------------------------------------------------------------------------- the view

/**
 * An object held up to the light: it comes up turning, then hangs there turning slowly; drag to turn it yourself.
 * A tag turns over to show its back; the tin opens. Lit by a warm key light and a cool rim, reflecting a soft room.
 */
export class ObjectView implements CloseView {
  readonly el: HTMLElement;
  private readonly cv: HTMLCanvasElement;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, .1, 50);
  private readonly holder = new THREE.Group();
  private readonly model: Model;
  private frame = 0;
  private rotY = 0;
  private rotX = .25;
  private spinning = true;
  private flipped = false;
  private opened = 0;
  private moving = false;
  private drag: { x: number; y: number; ry: number; rx: number } | null = null;
  private rise = 0;
  private gone = false;

  static create(def: ObjectDef, env: ViewEnv): ObjectView | null { return MODELS[def.model] && renderer() ? new ObjectView(def, env) : null; }

  private constructor(def: ObjectDef, private readonly env: ViewEnv) {
    this.cv = document.createElement('canvas');
    this.cv.className = 'cu-object';
    this.el = div('cu-objectstage');
    this.el.append(this.cv);
    this.model = MODELS[def.model](def.lines ?? []);
    const s = 1.6 / this.model.size;
    this.holder.add(this.model.obj); this.holder.scale.setScalar(s);
    const { env: room } = renderer()!;
    this.scene.environment = room;
    const key = new THREE.DirectionalLight(0xffe6c4, 2.6); key.position.set(2, 3, 2.5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 1.4); rim.position.set(-2.5, 1, -2);
    const fill = new THREE.HemisphereLight(0x8a8478, 0x1a1410, .5);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48), new THREE.ShadowMaterial({ opacity: .35 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -.95; ground.receiveShadow = true;
    this.scene.add(key, rim, fill, ground, this.holder);
    this.camera.position.set(0, .35, 4.6); this.camera.lookAt(0, 0, 0);
    this.cv.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.drag = { x: e.clientX, y: e.clientY, ry: this.rotY, rx: this.rotX }; this.spinning = false; this.cv.setPointerCapture(e.pointerId); });
    this.cv.addEventListener('pointermove', (e) => { if (!this.drag) return; this.rotY = this.drag.ry + (e.clientX - this.drag.x) * .012; this.rotX = Math.max(-1.2, Math.min(1.2, this.drag.rx + (e.clientY - this.drag.y) * .01)); });
    this.cv.addEventListener('pointerup', () => { this.drag = null; });
    this.resize();
    this.loop();
  }

  get busy() { return this.moving; }

  resize() {
    const size = Math.round(Math.min(innerWidth * .9, innerHeight * .66, 620));
    const pr = Math.min(2, devicePixelRatio || 1);
    this.cv.width = size * pr; this.cv.height = size * pr; this.cv.style.width = this.cv.style.height = `${size}px`;
    this.camera.aspect = 1; this.camera.updateProjectionMatrix();
  }

  private loop = () => {
    if (this.gone) return;
    const r = renderer();
    if (!r) return;
    const t = performance.now();
    if (this.spinning && this.model.spin !== false && !this.moving) this.rotY += .006;
    this.holder.rotation.set(this.rotX * .6, this.rotY + (this.flipped ? Math.PI : 0), 0);
    this.holder.position.y = (1 - this.rise) * -2.6 + Math.sin(t / 1400) * .03;
    // the shared renderer draws into this view's canvas
    r.gl.setPixelRatio(1); r.gl.setSize(this.cv.width, this.cv.height, false);
    r.gl.render(this.scene, this.camera);
    const g = this.cv.getContext('2d');
    if (g) { g.clearRect(0, 0, this.cv.width, this.cv.height); g.drawImage(r.gl.domElement, 0, 0); }
    this.frame = requestAnimationFrame(this.loop);
  };

  async enter() {
    this.env.sound('pick');
    await tween(this.env.reduced ? 100 : 700, (t) => { this.rise = ease(t); this.rotY = (1 - ease(t)) * -2.2; });
  }

  async leave() {
    this.env.sound('set');
    await tween(this.env.reduced ? 100 : 420, (t) => { this.rise = 1 - ease(t); });
    await wait(20);
  }

  canNext() { return !!this.model.flip && !this.flipped || !!this.model.open && this.opened < 1; }
  canPrev() { return !!this.model.flip && this.flipped || !!this.model.open && this.opened > 0; }

  next() {
    if (this.moving) return;
    if (this.model.flip && !this.flipped) { this.flip(); return; }
    if (this.model.open && this.opened < 1) void this.setOpen(1);
  }
  prev() {
    if (this.moving) return;
    if (this.model.flip && this.flipped) { this.flip(); return; }
    if (this.model.open && this.opened > 0) void this.setOpen(0);
  }

  private flip() {
    this.spinning = false; this.env.sound('flip');
    const from = this.rotY, base = Math.round(from / (Math.PI * 2)) * Math.PI * 2;
    this.moving = true;
    void tween(600, (t) => { this.rotY = from + (base - from) * ease(t); }).then(() => { this.flipped = !this.flipped; this.rotY = base; this.moving = false; });
  }

  private async setOpen(to: number) {
    this.moving = true; this.spinning = false;
    const from = this.opened, ry = this.rotY;
    this.env.sound(to ? 'creak' : 'set');
    await tween(900, (t) => { this.opened = from + (to - from) * ease(t); this.model.open!(this.opened); this.rotY = ry * (1 - ease(t)); });
    this.moving = false;
  }

  tap() { if (this.canNext()) this.next(); else if (this.canPrev()) this.prev(); }
  status() { return this.model.flip ? (this.flipped ? '背面' : '正面') : this.model.open ? (this.opened > .5 ? '打开' : '') : ''; }

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []; for (const x of mats) { for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose(); x.dispose(); } });
    this.el.remove();
  }
}
