/**
 * The first-person rooms of 《第八节课》 (the cold store, the hidden 404 room, the washroom mirror) as real 3D scenes:
 * walls, floor and ceiling built from the room's actual plan (doorways found where the floor goes on past the wall),
 * procedural tile / concrete / plaster / board surfaces with relief, the story's props as models, and light that
 * behaves like light — the torch is a spotlight with a beam pattern, inverse-square falloff and shadows, its shaft
 * visible in the cold air with dust turning in it; candles and a dying fluorescent tube light their own corners. The
 * mirror really reflects, and the one in it is you — until it isn't.
 */
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { roomFrame, type InteriorFloor } from '@cziu/shared';
import type { VisualDecor, WonderTheme } from '../world/wonderSceneLayout';
import type { MirrorState } from './mirrorMotion';
import { canvasTexture, roomSkin } from './fp3d/materials';
import { ON_WALL, buildProp, sinkUnit, type Built } from './fp3d/props';

const EYE = 1.56;
export interface FpChaser { x: number; y: number; key: string; image: () => HTMLCanvasElement }
export interface FpFrame {
  fl: InteriorFloor; me: { x: number; y: number }; now: number; theme: WonderTheme; other: boolean;
  decor: VisualDecor[]; chasers: FpChaser[];
  /** the mirror's state and the pose the one in it keeps (it lags, then stops following) */
  mirror: { state: MirrorState; pose: { x: number; y: number; yaw: number } } | null;
  /** a picture for a decoration with no model */
  paint: (kind: string, text?: string) => HTMLCanvasElement;
}

/** world metres (x, y on the map) → three.js (x, height, z) */
const V = (x: number, y: number, h = 0) => new THREE.Vector3(x, h, y);
/** rotation about the vertical that turns a model's +Z toward map direction `face` */
const faceRot = (face: number) => Math.atan2(Math.cos(face), Math.sin(face));

export class FirstPerson {
  on = false;
  yaw = 0;
  private readonly cv: HTMLCanvasElement;
  private readonly grain: HTMLCanvasElement;
  private gl: THREE.WebGLRenderer | null = null;
  private failed = false;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(66, 1, .05, 60);
  private readonly hemi = new THREE.HemisphereLight(0x33424c, 0x0d0a08, .3);
  private readonly torch = new THREE.SpotLight(0xfff0d6, 30, 17, .44, .5, 2);
  private readonly beam: THREE.Mesh;
  private readonly dust: THREE.Points;
  private room: THREE.Group | null = null;
  private roomKey = '';
  private anims: ((t: number) => void)[] = [];
  private body: THREE.Group | null = null;
  private head: THREE.Object3D | null = null;
  private faces: { calm: THREE.Texture; wrong: THREE.Texture } | null = null;
  private faceMat: THREE.MeshStandardMaterial | null = null;
  private bodyTorch: THREE.MeshStandardMaterial | null = null;
  private readonly chaserSprites = new Map<string, THREE.Mesh>();
  private readonly aim = new THREE.Vector3(1, 0, 0);
  private lastPos: { x: number; y: number } | null = null;
  private stride = 0;
  private pointer: number | null = null;
  private pointerX = 0;
  private horizontalFov = 1.3;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(parent: HTMLElement) {
    this.cv = document.createElement('canvas'); this.cv.id = 'w-fp'; this.cv.hidden = true;
    this.cv.style.imageRendering = 'auto';
    this.grain = document.createElement('canvas'); this.grain.id = 'w-fp-grain'; this.grain.hidden = true; this.grain.width = 160; this.grain.height = 100;
    parent.append(this.cv, this.grain);
    this.cv.addEventListener('pointerdown', (e) => { if (!this.on || this.pointer !== null) return; this.pointer = e.pointerId; this.pointerX = e.clientX; this.cv.setPointerCapture(e.pointerId); });
    this.cv.addEventListener('pointermove', (e) => { if (e.pointerId !== this.pointer || !this.on) return; this.yaw += (e.clientX - this.pointerX) * .006; this.pointerX = e.clientX; });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) this.cv.addEventListener(type, (e) => { if ((e as PointerEvent).pointerId === this.pointer) this.pointer = null; });
    // the torch: a beam pattern (bright core, a ring, a soft spill) and shadows from everything it touches
    this.torch.map = canvasTexture(256, 256, (g) => {
      const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      gr.addColorStop(0, '#fff'); gr.addColorStop(.18, '#fffaf0'); gr.addColorStop(.3, '#c8c2b4'); gr.addColorStop(.36, '#efe8da'); gr.addColorStop(.42, '#8a8478'); gr.addColorStop(.75, '#4a4640'); gr.addColorStop(1, '#000');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    });
    this.torch.castShadow = true; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.bias = -.0004; this.torch.shadow.normalBias = .02; this.torch.shadow.camera.near = .1;
    this.scene.add(this.hemi, this.torch, this.torch.target, this.camera);
    // the shaft of light in the air
    const len = 7, cone = new THREE.ConeGeometry(Math.tan(.44) * len, len, 32, 1, true);
    cone.translate(0, -len / 2, 0); cone.rotateX(-Math.PI / 2);
    this.beam = new THREE.Mesh(cone, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { len: { value: len }, strength: { value: .07 }, tint: { value: new THREE.Color(0xfff0d6) } },
      vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vec4 w = modelViewMatrix * vec4(position,1.); vV = normalize(-w.xyz); vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * w; }',
      fragmentShader: 'uniform float len; uniform float strength; uniform vec3 tint; varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ float d = clamp(-vP.z / len, 0., 1.); float rim = pow(abs(dot(vN, vV)), 1.6); float a = strength * pow(1. - d, 2.2) * rim; gl_FragColor = vec4(tint * a, a); }',
    }));
    this.beam.frustumCulled = false;
    this.camera.add(this.beam);
    // dust turning in the air: faint everywhere, bright where the beam catches it
    const n = 700, pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - .5) * 10; pos[i * 3 + 1] = Math.random() * 2.8; pos[i * 3 + 2] = (Math.random() - .5) * 10; seed[i] = Math.random(); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); dg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.dust = new THREE.Points(dg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { t: { value: 0 }, origin: { value: new THREE.Vector3() }, dir: { value: new THREE.Vector3(1, 0, 0) }, cosA: { value: Math.cos(.44) }, centre: { value: new THREE.Vector3() } },
      vertexShader: 'uniform float t; uniform vec3 centre; attribute float seed; varying vec3 vW; void main(){ vec3 p = position; p.x += sin(t*.0002 + seed*40.)*.4; p.y = mod(p.y + t*.00004*(seed-.3) + 3., 2.8); p.z += cos(t*.00017 + seed*30.)*.4; p.xz += centre.xz; vW = p; vec4 mv = modelViewMatrix * vec4(p,1.); gl_PointSize = (1.2 + seed*1.6) * 160. / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 origin; uniform vec3 dir; uniform float cosA; varying vec3 vW; void main(){ vec3 d = vW - origin; float L = max(length(d), .001); float c = dot(d / L, dir); float inBeam = smoothstep(cosA, cosA + .04, c) * clamp(1. - L / 8., 0., 1.); float r = length(gl_PointCoord - .5); if (r > .5) discard; float a = (inBeam * .55 + .02) * (1. - r * 2.); gl_FragColor = vec4(vec3(1., .95, .85) * a, a); }',
    }));
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  set(on: boolean, yaw?: number) {
    if (on && !this.gl && !this.failed) {
      try {
        this.gl = new THREE.WebGLRenderer({ canvas: this.cv, antialias: true, powerPreference: 'high-performance' });
        this.gl.outputColorSpace = THREE.SRGBColorSpace; this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.toneMappingExposure = 1.1;
        this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
      } catch { this.failed = true; }
    }
    const next = on && !!this.gl;
    if (next === this.on) { if (next && yaw !== undefined) this.yaw = yaw; return; }
    this.on = next;
    this.cv.hidden = this.grain.hidden = !this.on;
    if (this.on && yaw !== undefined) this.yaw = yaw;
    if (!this.on && this.pointer !== null) { if (this.cv.hasPointerCapture(this.pointer)) this.cv.releasePointerCapture(this.pointer); this.pointer = null; }
    this.lastPos = null; this.stride = 0;
    if (!this.on) { this.roomKey = ''; this.clear(); }
  }

  steer(ix: number, iy: number, dt: number): [number, number] { this.yaw += ix * dt * 2.1; return [Math.cos(this.yaw) * -iy, Math.sin(this.yaw) * -iy]; }

  /** a straight, unblocked line from the player to the point, inside the view */
  sees(me: { x: number; y: number }, point: { x: number; y: number }, fl: InteriorFloor) {
    const dx = point.x - me.x, dy = point.y - me.y, d = Math.hypot(dx, dy);
    let angle = Math.atan2(dy, dx) - this.yaw; angle = Math.atan2(Math.sin(angle), Math.cos(angle));
    if (d < .35 || d > 10 || Math.abs(angle) > this.horizontalFov * .7) return false;
    for (let t = .1; t < d - .15; t += .1) if (!fl.open(me.x + dx * t / d, me.y + dy * t / d)) return false;
    return true;
  }

  // ------------------------------------------------------------------------------------------- the room

  private clear() {
    if (this.room) {
      this.scene.remove(this.room);
      this.room.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const x of mats) if (!x.userData.shared) { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); }
        if ((o as Reflector).isMesh && (o as Reflector).getRenderTarget) (o as Reflector).dispose();
      });
    }
    for (const s of this.chaserSprites.values()) { this.scene.remove(s); s.geometry.dispose(); (s.material as THREE.MeshStandardMaterial).map?.dispose(); (s.material as THREE.Material).dispose(); }
    this.chaserSprites.clear();
    this.room = null; this.anims = []; this.body = null; this.head = null; this.faceMat = null; this.bodyTorch = null;
  }

  /** a double-sided quad through four world points, UVs in texture copies */
  private quad(p: THREE.Vector3[], uv: [number, number][], mat: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap((v) => [v.x, v.y, v.z]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true;
    return m;
  }

  private build(f: FpFrame) {
    this.clear();
    const fl = f.fl, id = fl.b.regionIdAt(f.me.x, f.me.y), rg = fl.b.plan.regions.find((r) => r.id === id);
    const skin = roomSkin(f.theme), H = skin.height, root = new THREE.Group();
    for (const m of [skin.wall, skin.floor, skin.ceiling]) { m.side = THREE.DoubleSide; m.userData.shared = true; }
    this.scene.fog = new THREE.FogExp2(f.other ? 0x1a0404 : skin.fogColor, skin.fog);
    this.scene.background = new THREE.Color(f.other ? 0x0a0101 : 0x010101);
    this.hemi.intensity = skin.ambient * 6; this.hemi.color.set(f.other ? 0x5a1a14 : 0x33424c);
    this.torch.color.set(f.other ? 0xffb8a0 : 0xfff0d6);
    if (rg) {
      const F = roomFrame(fl.b, rg), o = F.at(0, 0), pu = F.at(1, 0), pv = F.at(0, 1);
      const U = [pu[0] - o[0], pu[1] - o[1]], Q = [pv[0] - o[0], pv[1] - o[1]];
      const corners = [F.at(0, 0), F.at(F.W, 0), F.at(F.W, F.D), F.at(0, F.D)], fu = skin.floorUV, cu = skin.ceilUV;
      root.add(this.quad(corners.map(([x, y]) => V(x, y, 0)), [[0, 0], [F.W / fu, 0], [F.W / fu, F.D / fu], [0, F.D / fu]], skin.floor));
      root.add(this.quad(corners.map(([x, y]) => V(x, y, H)), [[0, 0], [F.W / cu, 0], [F.W / cu, F.D / cu], [0, F.D / cu]], skin.ceiling));
      // walls, with doorways where the floor carries on outside
      const edges: [number, number, number, number, number[]][] = [[0, 0, F.W, 0, [-Q[0], -Q[1]]], [F.W, 0, F.W, F.D, U], [F.W, F.D, 0, F.D, Q], [0, F.D, 0, 0, [-U[0], -U[1]]]];
      const [wu, wv] = skin.wallUV, vy = (y: number) => (wv ? y / wv : y / H);
      let run = 0;
      for (const [p0, q0, p1, q1, out] of edges) {
        const len = Math.hypot(p1 - p0, q1 - q0), step = .1, n = Math.max(1, Math.round(len / step)), door: boolean[] = [];
        for (let i = 0; i < n; i++) {
          const t = (i + .5) / n, [x, y] = F.at(p0 + (p1 - p0) * t, q0 + (q1 - q0) * t);
          door.push(fl.open(x + out[0] * .35, y + out[1] * .35) && fl.open(x - out[0] * .2, y - out[1] * .2));
        }
        // a gap narrower than a door is just a wall
        for (let i = 0; i < n;) { let j = i; while (j < n && door[j] === door[i]) j++; if (door[i] && (j - i) * step < .55) for (let k = i; k < j; k++) door[k] = false; i = j; }
        for (let i = 0; i < n;) {
          let j = i; while (j < n && door[j] === door[i]) j++;
          const a = F.at(p0 + (p1 - p0) * i / n, q0 + (q1 - q0) * i / n), b = F.at(p0 + (p1 - p0) * j / n, q0 + (q1 - q0) * j / n), s0 = run + i * step, s1 = run + j * step, y0 = door[i] ? 2.1 : 0;
          root.add(this.quad([V(a[0], a[1], y0), V(b[0], b[1], y0), V(b[0], b[1], H), V(a[0], a[1], H)], [[s0 / wu, vy(y0)], [s1 / wu, vy(y0)], [s1 / wu, vy(H)], [s0 / wu, vy(H)]], skin.wall));
          // the dark beyond a doorway: a little floor and nothing else
          if (door[i]) root.add(this.quad([V(a[0], a[1]), V(b[0], b[1]), V(b[0] + out[0] * 2.5, b[1] + out[1] * 2.5), V(a[0] + out[0] * 2.5, a[1] + out[1] * 2.5)], [[0, 0], [1, 0], [1, 1], [0, 1]], skin.floor));
          i = j;
        }
        run += len;
      }
    }
    // the story's things
    let seed = 1;
    for (const d of f.decor) {
      if (d.at.b !== fl.b.id || d.at.f !== fl.f || fl.b.regionIdAt(d.at.x, d.at.y) !== id) continue;
      seed++;
      const face = d.face ?? this.faceOf(fl, d.at.x, d.at.y), back = this.wallBack(fl, d.at.x, d.at.y, face);
      if (d.kind === 'mirror') { this.mirror(root, d, face, back); continue; }
      const built: Built | null = buildProp(d.kind, seed * 977 + d.id.length * 31, d.text, back);
      const obj = built ? built.obj : this.picture(f.paint(d.kind, d.text), d.kind);
      if (built?.anim) this.anims.push(built.anim);
      const push = built && ON_WALL.has(d.kind) ? back : 0;
      obj.position.copy(V(d.at.x - Math.cos(face) * push, d.at.y - Math.sin(face) * push));
      obj.rotation.y = faceRot(face);
      root.add(obj);
    }
    this.room = root;
    this.scene.add(root);
  }

  /** which way a free-standing prop faces: toward the middle of its room */
  private faceOf(fl: InteriorFloor, x: number, y: number) {
    const r = fl.b.roomAt(x, y);
    return r ? Math.atan2(r.y - y, r.x - x) : 0;
  }

  /** how far behind a wall-mounted prop the wall is */
  private wallBack(fl: InteriorFloor, x: number, y: number, face: number) {
    for (let d = .05; d < 1.2; d += .03) if (!fl.open(x - Math.cos(face) * d, y - Math.sin(face) * d)) return Math.max(0, d - .05);
    return .3;
  }

  /** a decoration with no model: its picture standing in the room, lit like everything else */
  private picture(cv: HTMLCanvasElement, kind: string) {
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
    const h = kind === 'figure' ? 1.75 : .9, w = h * cv.width / cv.height;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, alphaTest: .5, side: THREE.DoubleSide, roughness: .9 }));
    m.position.y = h / 2; m.castShadow = true;
    const g = new THREE.Group(); g.add(m); g.userData.billboard = true;
    return g;
  }

  // ------------------------------------------------------------------------------------------- the mirror

  private mirror(root: THREE.Group, d: VisualDecor, face: number, back: number) {
    const w = 1.3, h = .95, g = new THREE.Group(), dpr = Math.min(1.5, devicePixelRatio || 1);
    const glass = new Reflector(new THREE.PlaneGeometry(w, h), { textureWidth: Math.round(720 * dpr), textureHeight: Math.round(526 * dpr), color: 0x8e9a97, clipBias: .003 });
    glass.camera.layers.enable(1);
    glass.position.set(0, 1.55, .006);
    const frameM = new THREE.MeshStandardMaterial({ color: 0x8a8f8c, roughness: .35, metalness: .8 });
    const bar = (bw: number, bh: number, x: number, y: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, .025), frameM); b.position.set(x, y, .01); b.castShadow = true; return b; };
    // grime at the edges of the glass, and somebody's hand smeared down it
    const dirt = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: .9, map: canvasTexture(256, 188, (c) => {
      const gr = c.createRadialGradient(128, 94, 40, 128, 94, 150); gr.addColorStop(0, 'rgba(60,54,40,0)'); gr.addColorStop(1, 'rgba(60,54,40,.75)'); c.fillStyle = gr; c.fillRect(0, 0, 256, 188);
      c.fillStyle = 'rgba(90,20,14,.5)'; c.save(); c.translate(170, 70); c.rotate(.3); c.beginPath(); c.ellipse(0, 0, 13, 17, 0, 0, 7); c.fill(); for (let k = 0; k < 4; k++) c.fillRect(-12 + k * 7, 12, 3, 40 + k * 9); c.restore();
      for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(255,255,255,${Math.random() * .05})`; c.fillRect(Math.random() * 256, Math.random() * 188, 1, Math.random() * 30); }
    }) }));
    dirt.position.set(0, 1.55, .009);
    g.add(glass, dirt, bar(w + .06, .03, 0, 1.55 + h / 2 + .015), bar(w + .06, .03, 0, 1.55 - h / 2 - .015), bar(.03, h, -w / 2 - .015, 1.55), bar(.03, h, w / 2 + .015, 1.55), sinkUnit().obj);
    g.position.copy(V(d.at.x - Math.cos(face) * back, d.at.y - Math.sin(face) * back));
    g.rotation.y = faceRot(face);
    root.add(g);
    this.body = this.figure();
    root.add(this.body);
  }

  /** you, as the mirror sees you: only the mirror's camera draws this (layer 1) */
  private figure() {
    const g = new THREE.Group();
    const cloth = new THREE.MeshStandardMaterial({ color: 0x232a36, roughness: .85 }), skin = new THREE.MeshStandardMaterial({ color: 0xc9a88c, roughness: .6 }), legs = new THREE.MeshStandardMaterial({ color: 0x34383e, roughness: .9 });
    const add = (o: THREE.Mesh, x: number, y: number, z = 0) => { o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
    add(new THREE.Mesh(new THREE.CapsuleGeometry(.2, .45, 6, 16), cloth), 0, 1.15).scale.set(1, 1, .62);
    add(new THREE.Mesh(new THREE.CapsuleGeometry(.065, .55, 4, 10), cloth), -.25, 1.12).rotation.z = .08;
    add(new THREE.Mesh(new THREE.CapsuleGeometry(.065, .45, 4, 10), cloth), .24, 1.2, .14).rotation.x = -1.1;
    add(new THREE.Mesh(new THREE.CapsuleGeometry(.08, .7, 4, 10), legs), -.1, .45);
    add(new THREE.Mesh(new THREE.CapsuleGeometry(.08, .7, 4, 10), legs), .1, .45);
    add(new THREE.Mesh(new THREE.CylinderGeometry(.055, .06, .1, 12), skin), 0, 1.5);
    const head = new THREE.Group(); head.position.set(0, 1.66, 0);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(.12, 20, 16), skin); skull.scale.set(.92, 1.08, .95); skull.castShadow = true;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(.125, 20, 16, 0, Math.PI * 2, 0, Math.PI * .55), new THREE.MeshStandardMaterial({ color: 0x151110, roughness: .8 })); hair.position.set(0, .03, -.01);
    this.faces = { calm: this.face(false), wrong: this.face(true) };
    this.faceMat = new THREE.MeshStandardMaterial({ map: this.faces.calm, transparent: true, roughness: .6 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(.17, .17), this.faceMat); face.position.set(0, -.01, .118);
    head.add(skull, hair, face); g.add(head); this.head = head;
    // the torch in its hand: a bright lens you see in the glass
    this.bodyTorch = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d0, emissiveIntensity: 6 });
    const lens = new THREE.Mesh(new THREE.CircleGeometry(.025, 16), this.bodyTorch); lens.position.set(.26, 1.32, .44); g.add(lens);
    g.traverse((o) => o.layers.set(1));
    return g;
  }

  private face(wrong: boolean) {
    return canvasTexture(128, 128, (c) => {
      c.fillStyle = '#0c0a0a';
      for (const x of [42, 86]) { c.beginPath(); c.ellipse(x, 56, wrong ? 7 : 6, wrong ? 9 : 5, 0, 0, 7); c.fill(); }
      c.strokeStyle = '#3a1a16'; c.lineWidth = 3;
      if (wrong) { c.fillStyle = '#1a0606'; c.beginPath(); c.moveTo(26, 82); c.quadraticCurveTo(64, 128, 110, 76); c.quadraticCurveTo(64, 102, 26, 82); c.fill(); c.fillStyle = '#d8d0c0'; for (let i = 0; i < 9; i++) c.fillRect(36 + i * 7, 86 + Math.sin(i / 8 * Math.PI) * 9, 4, 5); }
      else { c.beginPath(); c.moveTo(50, 92); c.lineTo(78, 92); c.stroke(); }
    });
  }

  // ------------------------------------------------------------------------------------------- each frame

  draw(f: FpFrame) {
    const gl = this.gl;
    if (!gl || !this.on) return;
    const id = f.fl.b.regionIdAt(f.me.x, f.me.y);
    const key = `${f.fl.b.id}:${f.fl.f}:${id}:${f.theme}:${f.other}:${f.decor.map((d) => d.id).join(',')}`;
    if (key !== this.roomKey) { this.roomKey = key; this.build(f); }
    const W = innerWidth, Hh = innerHeight, pr = Math.min(matchMedia('(pointer: coarse)').matches ? 1 : 1.5, devicePixelRatio || 1);
    if (gl.getPixelRatio() !== pr) gl.setPixelRatio(pr);
    const size = gl.getSize(new THREE.Vector2());
    if (size.x !== W || size.y !== Hh) gl.setSize(W, Hh, false);
    const aspect = W / Math.max(1, Hh);
    // at least ~74° across, even on a phone held upright
    const hfov = 74 * Math.PI / 180, vfov = Math.min(92, Math.max(56, 2 * Math.atan(Math.tan(hfov / 2) / aspect) * 180 / Math.PI));
    if (this.camera.aspect !== aspect || this.camera.fov !== vfov) { this.camera.aspect = aspect; this.camera.fov = vfov; this.camera.updateProjectionMatrix(); }
    this.horizontalFov = 2 * Math.atan(Math.tan(vfov * Math.PI / 360) * aspect);
    // walking: the head bobs a little
    const dist = this.lastPos ? Math.hypot(f.me.x - this.lastPos.x, f.me.y - this.lastPos.y) : 0;
    this.lastPos = { ...f.me }; this.stride += Math.min(.2, dist);
    const bob = this.reduced.matches ? 0 : Math.sin(this.stride * 7) * .025 * Math.min(1, dist * 30);
    const cam = this.camera, dir = new THREE.Vector3(Math.cos(this.yaw), 0, Math.sin(this.yaw));
    cam.position.set(f.me.x, EYE + bob, f.me.y);
    cam.lookAt(cam.position.clone().add(dir));
    cam.updateMatrixWorld();
    // the torch follows the eyes a beat late, from the right hand, pointed a little down
    this.aim.lerp(dir, .18).normalize();
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    this.torch.position.copy(cam.position).addScaledVector(right, .16).add(new THREE.Vector3(0, -.2, 0));
    this.torch.target.position.copy(this.torch.position).addScaledVector(this.aim, 6).add(new THREE.Vector3(0, -.35, 0));
    const torchDir = this.torch.target.position.clone().sub(this.torch.position).normalize();
    // the shaft runs from the hand along the beam (the cone lives in camera space)
    const inv = cam.matrixWorld.clone().invert();
    this.beam.position.copy(this.torch.position.clone().applyMatrix4(inv));
    this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), torchDir.clone().transformDirection(inv));
    const dm = this.dust.material as THREE.ShaderMaterial;
    dm.uniforms.t.value = f.now; dm.uniforms.origin.value.copy(this.torch.position); dm.uniforms.dir.value.copy(torchDir); dm.uniforms.centre.value.set(f.me.x, 0, f.me.y);
    for (const a of this.anims) a(f.now);
    // pictures turn to face you
    this.room?.traverse((o) => { if (o.userData.billboard) { const p = o.getWorldPosition(new THREE.Vector3()); o.rotation.y = Math.atan2(cam.position.x - p.x, cam.position.z - p.z); } });
    // the things that hunt, as lit cut-outs
    const live = new Set<string>();
    for (const c of f.chasers) {
      live.add(c.key);
      let s = this.chaserSprites.get(c.key);
      if (!s) {
        const cv = c.image(), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
        s = new THREE.Mesh(new THREE.PlaneGeometry(1.85 * cv.width / cv.height, 1.85), new THREE.MeshStandardMaterial({ map: tex, alphaTest: .5, side: THREE.DoubleSide, roughness: .9 }));
        s.castShadow = true; this.scene.add(s); this.chaserSprites.set(c.key, s);
      }
      s.visible = true; s.position.set(c.x, .925, c.y); s.rotation.y = Math.atan2(cam.position.x - c.x, cam.position.z - c.y);
    }
    for (const [k, s] of this.chaserSprites) if (!live.has(k)) s.visible = false;
    // the one in the mirror: where it was (it lags, then stays), how it looks at you
    if (this.body && f.mirror) {
      const p = f.mirror.pose, st = f.mirror.state;
      this.body.position.set(p.x, 0, p.y);
      this.body.rotation.y = Math.atan2(Math.cos(p.yaw), Math.sin(p.yaw));
      if (this.faceMat && this.faces) { const t = st.stage === 'wrong' ? this.faces.wrong : this.faces.calm; if (this.faceMat.map !== t) { this.faceMat.map = t; this.faceMat.needsUpdate = true; } }
      // when it stops being you it lowers the torch and tilts its head
      if (this.bodyTorch) this.bodyTorch.emissiveIntensity = st.stage === 'wrong' ? 0 : 6;
      if (this.head) this.head.rotation.z = st.stage === 'wrong' ? .24 : st.stage === 'frozen' ? .05 : 0;
    }
    gl.render(this.scene, cam);
    this.grainFrame(f.now);
  }

  /** film grain, drawn small and stretched over the scene */
  private grainFrame(now: number) {
    if (this.reduced.matches) return;
    const g = this.grain.getContext('2d')!, img = g.createImageData(160, 100), d = img.data;
    let s = (Math.floor(now / 60) * 2654435761) >>> 0;
    for (let i = 0; i < d.length; i += 4) { s = (s * 1664525 + 1013904223) >>> 0; const v = s >>> 24; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 16; }
    g.putImageData(img, 0, 0);
  }
}
