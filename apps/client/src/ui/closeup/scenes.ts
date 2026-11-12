import * as THREE from 'three';
import type { CloseUpDef } from '@cziu/shared';
import { canvasTexture, roomSkin } from '../fp3d/materials';
import { buildProp } from '../fp3d/props';
import { type CloseView, type ViewEnv, ease, tween, wait } from './view';

type SceneDef = Extract<CloseUpDef, { kind: 'scene' }>;
const div = (cls: string, ...kids: (Node | string)[]) => { const e = document.createElement('div'); e.className = cls; e.append(...kids); return e; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * A moment the player does with their own hands inside a mystery step: sweep a torch along the shelves, turn a radio's
 * dial through the static, find the Plough in a telescope, watch the swans' wake. Nothing here is a lock — putting it
 * down (Esc) carries the story on just the same; doing it shows what the words then say.
 */
abstract class Scene implements CloseView {
  readonly el: HTMLElement;
  protected readonly cv: HTMLCanvasElement;
  protected readonly note: HTMLElement;
  protected w = 0;
  protected h = 0;
  protected done = false;
  protected t0 = performance.now();
  private raf = 0;
  private gone = false;
  protected drag: { x: number; y: number; px: number; py: number } | null = null;

  constructor(protected readonly env: ViewEnv, hint: string) {
    this.cv = document.createElement('canvas');
    this.cv.className = 'cu-scene';
    this.note = div('cu-scene-note', hint);
    this.el = div('cu-scenestage', this.cv, this.note);
    this.cv.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.drag = { x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY }; this.cv.setPointerCapture(e.pointerId); this.pointer(e, 'down'); });
    this.cv.addEventListener('pointermove', (e) => { this.pointer(e, 'move'); if (this.drag) { this.dragged(e.clientX - this.drag.px, e.clientY - this.drag.py); this.drag.px = e.clientX; this.drag.py = e.clientY; } });
    this.cv.addEventListener('pointerup', (e) => { const d = this.drag; this.drag = null; if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) this.clicked(e); });
    this.el.style.opacity = '0';
  }

  get busy() { return false; }

  resize() {
    this.w = Math.round(Math.min(innerWidth * .94, 1100)); this.h = Math.round(Math.min(innerHeight * .7, 640, this.w * .9));
    this.cv.style.width = `${this.w}px`; this.cv.style.height = `${this.h}px`;
    this.sized();
  }
  protected sized() { const pr = Math.min(2, devicePixelRatio || 1); this.cv.width = this.w * pr; this.cv.height = this.h * pr; }

  protected start() { this.resize(); const loop = (now: number) => { if (this.gone) return; this.frame(now); this.raf = requestAnimationFrame(loop); }; this.raf = requestAnimationFrame(loop); }
  protected say(text: string) { this.note.textContent = text; this.note.classList.remove('cu-pop'); void this.note.offsetWidth; this.note.classList.add('cu-pop'); }
  protected finish(text: string) { if (this.done) return; this.done = true; this.say(text); this.env.sound('pick'); }

  protected abstract frame(now: number): void;
  protected pointer(_e: PointerEvent, _kind: 'down' | 'move') { /* scenes that follow the pointer */ }
  protected dragged(_dx: number, _dy: number) { /* scenes that are dragged */ }
  protected clicked(_e: PointerEvent) { /* scenes that are clicked */ }

  async enter() { this.el.style.transition = 'opacity .5s'; this.el.style.opacity = '1'; await wait(this.env.reduced ? 50 : 500); }
  async leave() { this.el.style.transition = 'opacity .35s'; this.el.style.opacity = '0'; await wait(360); }
  next() { /* the stage puts a finished scene down on Space */ }
  prev() {}
  canNext() { return false; }
  canPrev() { return false; }
  status() { return ''; }
  tap() {}
  destroy() { this.gone = true; cancelAnimationFrame(this.raf); this.teardown(); this.el.remove(); }
  protected teardown() {}
}

// =================================================================================================== 404: the torch

/**
 * Library, fifth floor, after lights-out. Shelves 401, 402, 403 and then the wall; the torch goes where you point. Hold
 * its light on the dark slit between 403 and the wall and you lean in: half a shelf, a plate that once said 404, and
 * one hard-backed diary on its bottom board. Take it.
 */
class ShelfScene extends Scene {
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(48, 1.6, .05, 40);
  private readonly torch = new THREE.SpotLight(0xfff0d6, 46, 16, .34, .5, 2);
  private readonly aim = new THREE.Vector2(0, 0);
  private readonly ray = new THREE.Raycaster();
  private readonly backWall: THREE.Mesh;
  private readonly diary: THREE.Mesh;
  private lit = 0;
  private stage: 'search' | 'lean' | 'reach' | 'taken' = 'search';
  private camFrom = new THREE.Vector3(0, 1.5, 4.4);
  private look = new THREE.Vector3(.5, 1.05, 0);
  private last = performance.now();

  static GAP: [number, number] = [2.72, 3.06];

  constructor(env: ViewEnv) {
    super(env, '移动手电筒（拖动或移鼠标），照照这几排书架');
    this.gl = new THREE.WebGLRenderer({ canvas: this.cv, antialias: true });
    this.gl.outputColorSpace = THREE.SRGBColorSpace; this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    const skin = roomSkin('archive');
    const s = this.scene;
    s.background = new THREE.Color(0x020202); s.fog = new THREE.FogExp2(0x050403, .055);
    // the emergency light at the far end of the floor: just enough to make out shapes
    s.add(new THREE.HemisphereLight(0x2a3a44, 0x0a0806, .28));
    // floor, back wall, the side wall on the right
    // UVs in texture copies (the shared surfaces are laid out in metres)
    const uv = (g: THREE.PlaneGeometry, su: number, sv: number) => { const a = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * su, a.getY(i) * sv); return g; };
    const wall = (w: number) => uv(new THREE.PlaneGeometry(w, 3.2), w / skin.wallUV[0], skin.wallUV[1] ? 3.2 / skin.wallUV[1] : 1);
    const floor = new THREE.Mesh(uv(new THREE.PlaneGeometry(12, 10), 12 / skin.floorUV, 10 / skin.floorUV), skin.floor); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    this.backWall = new THREE.Mesh(wall(12), skin.wall); this.backWall.position.set(0, 1.6, -.62); this.backWall.receiveShadow = true;
    const side = new THREE.Mesh(wall(6), skin.wall); side.rotation.y = -Math.PI / 2; side.position.set(ShelfScene.GAP[1], 1.6, 1.4); side.receiveShadow = true;
    // the alcove behind the slit: deeper than the shelves, and what is kept in it
    const alcoveBack = new THREE.Mesh(wall(.4), skin.wall); alcoveBack.position.set((ShelfScene.GAP[0] + ShelfScene.GAP[1]) / 2, 1.6, -1.5);
    const alcoveSide = new THREE.Mesh(wall(.9), skin.wall); alcoveSide.rotation.y = Math.PI / 2; alcoveSide.position.set(ShelfScene.GAP[0], 1.6, -1.06);
    s.add(floor, this.backWall, side, alcoveBack, alcoveSide);
    const plate = (text: string, faded = false) => new THREE.Mesh(new THREE.PlaneGeometry(.22, .1), new THREE.MeshStandardMaterial({ roughness: .5, metalness: .3, map: canvasTexture(176, 80, (g) => {
      g.fillStyle = faded ? '#7a7466' : '#c9c2a8'; g.fillRect(0, 0, 176, 80); g.fillStyle = faded ? 'rgba(40,30,20,.55)' : '#1d1b1a'; g.font = `bold 52px ${faded ? "'Long Cang',serif" : 'Arial,sans-serif'}`; g.textAlign = 'center'; g.fillText(text, 88, 60);
      if (faded) for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(122,116,102,.85)'; g.fillRect(Math.random() * 176, Math.random() * 80, Math.random() * 30, Math.random() * 10); }
    }) }));
    [['401', -2.05], ['402', -.05], ['403', 1.8]].forEach(([n, x], i) => {
      const b = buildProp('shelf_front', 11 + i)!; b.obj.position.set(x as number, 0, -.6); s.add(b.obj);
      const p = plate(n as string); p.position.set(x as number, 2.32, -.17); s.add(p);
    });
    const half = buildProp('shelf_front', 99)!; half.obj.scale.set(.18, .55, 1); half.obj.position.set((ShelfScene.GAP[0] + ShelfScene.GAP[1]) / 2, 0, -1.5); s.add(half.obj);
    const p404 = plate('404', true); p404.scale.setScalar(.8); p404.position.set((ShelfScene.GAP[0] + ShelfScene.GAP[1]) / 2, 1.28, -1.28); s.add(p404);
    this.diary = new THREE.Mesh(new THREE.BoxGeometry(.03, .24, .17), new THREE.MeshStandardMaterial({ color: 0x2e4636, roughness: .55 }));
    this.diary.position.set((ShelfScene.GAP[0] + ShelfScene.GAP[1]) / 2, .23, -1.3); this.diary.castShadow = true; s.add(this.diary);
    this.torch.map = canvasTexture(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, '#fff'); gr.addColorStop(.3, '#f4ecdc'); gr.addColorStop(.38, '#a8a294'); gr.addColorStop(.45, '#e8e0d0'); gr.addColorStop(.8, '#3a3630'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
    this.torch.castShadow = true; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.bias = -.0004;
    s.add(this.torch, this.torch.target);
    this.start();
  }

  protected sized() { const pr = Math.min(1.5, devicePixelRatio || 1); this.gl.setPixelRatio(pr); this.gl.setSize(this.w, this.h, false); this.camera.aspect = this.w / this.h; this.camera.updateProjectionMatrix(); }

  protected pointer(e: PointerEvent) {
    if (e.pointerType === 'touch' && !this.drag) return;
    const r = this.cv.getBoundingClientRect();
    this.aim.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1));
  }

  key(e: KeyboardEvent) {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') this.aim.x = clamp(this.aim.x - .08, -1, 1);
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') this.aim.x = clamp(this.aim.x + .08, -1, 1);
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') this.aim.y = clamp(this.aim.y + .08, -1, 1);
    else if (k === 'ArrowDown' || k === 's' || k === 'S') this.aim.y = clamp(this.aim.y - .08, -1, 1);
    else if ((e.code === 'Space' || k === 'Enter') && this.stage === 'reach') { void this.take(); }
    else return !(e.code === 'Space' || k === 'Enter') || !this.done;
    return true;
  }

  protected clicked(e: PointerEvent) {
    if (this.stage !== 'reach') return;
    const r = this.cv.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1)), this.camera);
    void this.take();
  }

  private async lean() {
    this.stage = 'lean';
    this.say('那道缝比看上去深……');
    this.env.sound('creak');
    const from = this.camFrom.clone(), look0 = this.look.clone(), mid = (ShelfScene.GAP[0] + ShelfScene.GAP[1]) / 2;
    await tween(this.env.reduced ? 200 : 1800, (t) => { const k = ease(t); this.camFrom.lerpVectors(from, new THREE.Vector3(mid - .05, 1.15, .55), k); this.look.lerpVectors(look0, new THREE.Vector3(mid, .45, -1.4), k); this.aim.set(0, -.15 * k); });
    this.stage = 'reach';
    this.say('半截旧书架，铭牌上的漆快掉光了：404。最底层有一本硬皮日记。点一下，拿出来');
  }

  private async take() {
    if (this.stage !== 'reach') return;
    this.stage = 'taken';
    const p0 = this.diary.position.clone(), to = this.camFrom.clone().add(new THREE.Vector3(0, -.25, -.45));
    await tween(this.env.reduced ? 150 : 900, (t) => { const k = ease(t); this.diary.position.lerpVectors(p0, to, k); this.diary.rotation.set(0, k * 1.4, k * .3); });
    this.finish('拿到了。封面是墨绿色的人造革，很旧。（空格 / 放下）');
  }

  protected frame(now: number) {
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now;
    const cam = this.camera;
    cam.position.copy(this.camFrom); cam.lookAt(this.look);
    cam.updateMatrixWorld();
    // the torch: from just below the eyes, to where the pointer is, with a little hand shake
    const shake = this.env.reduced ? 0 : Math.sin(now / 310) * .006 + Math.sin(now / 133) * .003;
    this.ray.setFromCamera(new THREE.Vector2(this.aim.x + shake, this.aim.y + shake * .7), cam);
    const hit = this.ray.intersectObjects(this.scene.children, true)[0];
    const target = hit ? hit.point : this.ray.ray.at(6, new THREE.Vector3());
    this.torch.position.copy(cam.position).add(new THREE.Vector3(.12, -.18, 0));
    this.torch.target.position.lerp(target, .35);
    if (this.stage === 'search') {
      const p = this.torch.target.position, inGap = p.x > ShelfScene.GAP[0] - .02 && p.x < ShelfScene.GAP[1] - .01 && p.y > .1 && p.y < 2.4 && p.z < -.4;
      this.lit = inGap ? this.lit + dt : Math.max(0, this.lit - dt * 2);
      if (this.lit > .25 && this.lit - dt <= .25) this.say('403 和墙之间，有一道窄缝。白天它被阴影吃掉了。');
      if (this.lit > 1.1) void this.lean();
    }
    this.gl.render(this.scene, cam);
  }

  protected teardown() {
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []; for (const x of mats) if (!x.userData.shared) x.dispose(); });
    this.gl.dispose();
  }
}

// =================================================================================================== the radio

/**
 * The radio you soldered yourself: a coil, a crystal, a dial. Turn it through the static (drag, ←→, the wheel); the
 * hiss thins near one place on the dial, and if you stay there a voice comes up out of it.
 */
class RadioScene extends Scene {
  private freq = 640;
  private readonly target = 1188;
  private hold = 0;
  private last = performance.now();
  private audio: { ctx: AudioContext; hiss: GainNode; voice: GainNode; carrier: OscillatorNode; src: AudioBufferSourceNode; lfo: OscillatorNode } | null = null;

  constructor(env: ViewEnv, private readonly volume: () => number) {
    super(env, '拧调谐旋钮（拖动 / ← → / 滚轮），在没有台的地方慢慢找');
    this.cv.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); this.turn(e.deltaY > 0 ? 3 : -3); }, { passive: false });
    this.start();
    this.sound();
  }

  private sound() {
    try {
      const ctx = new AudioContext(), out = ctx.createGain(); out.gain.value = this.volume() * .7; out.connect(ctx.destination);
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = .4;
      const hiss = ctx.createGain(); hiss.gain.value = .25;
      src.connect(bp).connect(hiss).connect(out); src.start();
      // something like a voice under it: a band of sound swelling at speech rate
      const carrier = ctx.createOscillator(); carrier.type = 'sawtooth'; carrier.frequency.value = 140;
      const vf = ctx.createBiquadFilter(); vf.type = 'bandpass'; vf.frequency.value = 900; vf.Q.value = 3;
      const voice = ctx.createGain(); voice.gain.value = 0;
      const am = ctx.createGain(); am.gain.value = .5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 4.2; const lfoGain = ctx.createGain(); lfoGain.gain.value = .5; lfo.connect(lfoGain).connect(am.gain);
      carrier.connect(vf).connect(am).connect(voice).connect(out); carrier.start(); lfo.start();
      this.audio = { ctx, hiss, voice, carrier, src, lfo };
    } catch { this.audio = null; }
  }

  private turn(df: number) { if (this.audio?.ctx.state === 'suspended') void this.audio.ctx.resume(); if (this.done) return; const f = clamp(this.freq + df, 530, 1600); if (Math.floor(f / 10) !== Math.floor(this.freq / 10)) this.env.sound('click'); this.freq = f; }
  protected dragged(dx: number) { this.turn(dx * .6); }
  key(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { this.turn(-4); return true; }
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { this.turn(4); return true; }
    return !(e.code === 'Space' || e.key === 'Enter') || !this.done;
  }

  protected frame(now: number) {
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now;
    const off = Math.abs(this.freq - this.target), near = clamp(1 - off / 60, 0, 1), locked = off < 5;
    this.hold = locked ? this.hold + dt : Math.max(0, this.hold - dt);
    if (this.done) this.freq += (this.target - this.freq) * .1;
    if (!this.done && this.hold > 1.3) this.finish('……这里是常信校园广播站……（空格 / 放下，听下去）');
    else if (!this.done && near > .6 && Math.random() < .01) this.say('沙沙声里，好像有人在说话……');
    const a = this.audio;
    if (a) {
      const t = a.ctx.currentTime, clear = this.done ? 1 : near * near;
      a.hiss.gain.setTargetAtTime(.28 * (1 - clear * .85) + .02, t, .08);
      a.voice.gain.setTargetAtTime(clear * .18, t, .1);
      a.carrier.frequency.setTargetAtTime(110 + Math.sin(now / 900) * 30 + Math.sin(now / 230) * 12, t, .05);
    }
    this.paint(now, near);
  }

  private paint(now: number, near: number) {
    const g = this.cv.getContext('2d')!, pr = this.cv.width / this.w, W = this.w, H = this.h;
    g.setTransform(pr, 0, 0, pr, 0, 0);
    g.clearRect(0, 0, W, H);
    const bw = Math.min(W * .86, H * 1.5), bh = bw * .58, x0 = (W - bw) / 2, y0 = (H - bh) / 2;
    // the case: plywood, varnish worn at the corners
    const wood = g.createLinearGradient(x0, y0, x0, y0 + bh); wood.addColorStop(0, '#8a5a32'); wood.addColorStop(1, '#5a3a20');
    g.fillStyle = wood; g.beginPath(); g.roundRect(x0, y0, bw, bh, 14); g.fill();
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(40,20,8,${.05 + (i % 3) * .03})`; g.beginPath(); g.moveTo(x0, y0 + i * bh / 40 + Math.sin(i) * 3); g.bezierCurveTo(x0 + bw * .3, y0 + i * bh / 40 + 6, x0 + bw * .7, y0 + i * bh / 40 - 6, x0 + bw, y0 + i * bh / 40); g.stroke(); }
    g.fillStyle = '#1e1a16'; g.beginPath(); g.roundRect(x0 + bw * .06, y0 + bh * .1, bw * .88, bh * .8, 10); g.fill();
    // the dial window
    const dx = x0 + bw * .1, dy = y0 + bh * .16, dw = bw * .56, dh = bh * .26;
    const glass = g.createLinearGradient(dx, dy, dx, dy + dh); glass.addColorStop(0, '#e8dcb8'); glass.addColorStop(1, '#c8b88e');
    g.fillStyle = glass; g.fillRect(dx, dy, dw, dh);
    g.fillStyle = '#2a2018'; g.font = `${Math.round(dh * .2)}px Arial,sans-serif`; g.textAlign = 'center';
    for (let f = 550; f <= 1600; f += 50) { const x = dx + (f - 530) / 1070 * dw; g.fillRect(x, dy + dh * .62, 1, f % 100 === 0 ? dh * .2 : dh * .1); if (f % 200 === 0 || f === 550) g.fillText(String(f), x, dy + dh * .5); }
    g.fillText('kHz', dx + dw - 18, dy + dh * .95);
    const nx = dx + (this.freq - 530) / 1070 * dw;
    g.fillStyle = '#b3261e'; g.fillRect(nx - 1, dy + 3, 2.5, dh - 6);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(dx, dy, dw, dh * .3);
    // the signal lamp: a little bulb that warms as the hiss thins
    const lx = dx + dw * .5, ly = dy + dh + bh * .12, lamp = g.createRadialGradient(lx, ly, 0, lx, ly, 22);
    const k = this.done ? 1 : near; lamp.addColorStop(0, `rgba(255,${180 + k * 60},${90 + k * 60},${.25 + k * .75})`); lamp.addColorStop(1, 'rgba(255,160,60,0)');
    g.fillStyle = lamp; g.beginPath(); g.arc(lx, ly, 22, 0, 7); g.fill(); g.fillStyle = '#3a2a1a'; g.beginPath(); g.arc(lx, ly, 6, 0, 7); g.fill();
    // the coil and the crystal, soldered on a board
    const cx = dx + 6, cy = dy + dh + bh * .07;
    g.strokeStyle = '#b8742e'; g.lineWidth = 2;
    for (let i = 0; i < 18; i++) { g.beginPath(); g.ellipse(cx + 12 + i * 5, cy + 18, 4, 14, 0, 0, 7); g.stroke(); }
    g.fillStyle = '#9aa0a4'; g.fillRect(cx + 110, cy + 10, 26, 16); g.fillStyle = '#c9c2a8'; g.font = `${Math.round(dh * .16)}px 'Long Cang',serif`; g.textAlign = 'left'; g.fillText('自己焊的', cx, cy + bh * .3);
    // the knob: its grip turns with the frequency
    const kx = x0 + bw * .8, ky = y0 + bh * .5, kr = bh * .24, ang = (this.freq - 530) / 1070 * Math.PI * 3;
    const knob = g.createRadialGradient(kx - kr * .3, ky - kr * .3, kr * .1, kx, ky, kr); knob.addColorStop(0, '#5a5048'); knob.addColorStop(1, '#16120e');
    g.fillStyle = knob; g.beginPath(); g.arc(kx, ky, kr, 0, 7); g.fill();
    for (let i = 0; i < 28; i++) { const a = ang + i / 28 * Math.PI * 2; g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(kx + Math.cos(a) * kr * .86, ky + Math.sin(a) * kr * .86); g.lineTo(kx + Math.cos(a) * kr, ky + Math.sin(a) * kr); g.stroke(); }
    g.fillStyle = '#e8dcb8'; g.beginPath(); g.arc(kx + Math.cos(ang) * kr * .62, ky + Math.sin(ang) * kr * .62, kr * .08, 0, 7); g.fill();
    // a little shake of the needle in the static
    void now;
  }

  protected teardown() { try { this.audio?.src.stop(); this.audio?.carrier.stop(); this.audio?.lfo.stop(); void this.audio?.ctx.close(); } catch { /* already closed */ } }
}

// =================================================================================================== the telescope

/** A night sky through a home-made telescope: drag (or ←→↑↓) to look about; hold the seven stars in the middle. */
class StarsScene extends Scene {
  private view = { x: 0, y: 0 };
  private readonly stars: { x: number; y: number; m: number; p: number }[] = [];
  private readonly dipper: [number, number][] = [[0, 0], [24, 8], [30, -16], [8, -24], [48, -28], [70, -36], [94, -32]];
  private readonly at = { x: 160, y: -70 };
  private hold = 0;
  private drawn = 0;
  private last = performance.now();
  private idle = 0;

  constructor(env: ViewEnv) {
    super(env, '拖动望远镜（或 ← → ↑ ↓），在天上找七颗星连成的勺子');
    let s = 4242;
    const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < 700; i++) this.stars.push({ x: (r() - .5) * 900, y: (r() - .5) * 500, m: Math.pow(r(), 3), p: r() * 6 });
    this.start();
  }

  private move(dx: number, dy: number) { if (this.done) return; this.view.x = clamp(this.view.x + dx, -420, 420); this.view.y = clamp(this.view.y + dy, -230, 230); this.idle = 0; }
  protected dragged(dx: number, dy: number) { this.move(-dx * .4, -dy * .4); }
  key(e: KeyboardEvent) {
    const k = e.key, s = 6;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') this.move(-s, 0); else if (k === 'ArrowRight' || k === 'd' || k === 'D') this.move(s, 0);
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') this.move(0, -s); else if (k === 'ArrowDown' || k === 's' || k === 'S') this.move(0, s);
    else return !(e.code === 'Space' || k === 'Enter') || !this.done;
    return true;
  }

  protected frame(now: number) {
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now; this.idle += dt;
    const cx = this.at.x + 47, cy = this.at.y - 18, off = Math.hypot(cx - this.view.x, cy - this.view.y);
    this.hold = off < 40 ? this.hold + dt : Math.max(0, this.hold - dt);
    if (!this.done && this.hold > .9) { this.done = true; this.say('找到了。七颗星，一把勺子。'); }
    if (this.done) { this.view.x += (cx - this.view.x) * .05; this.view.y += (cy - this.view.y) * .05; this.drawn = Math.min(1.6, this.drawn + dt * .45); if (this.drawn > 1.4 && this.note.textContent !== '勺柄延长出去，越过广场，指向地上的一点……（空格 / 放下）') this.say('勺柄延长出去，越过广场，指向地上的一点……（空格 / 放下）'); }
    const g = this.cv.getContext('2d')!, pr = this.cv.width / this.w, W = this.w, H = this.h;
    g.setTransform(pr, 0, 0, pr, 0, 0);
    g.clearRect(0, 0, W, H);
    const R = Math.min(W, H) * .46, ox = W / 2, oy = H / 2, zoom = R / 110;
    g.save(); g.beginPath(); g.arc(ox, oy, R, 0, 7); g.clip();
    const sky = g.createRadialGradient(ox, oy, 0, ox, oy, R); sky.addColorStop(0, '#0b1426'); sky.addColorStop(1, '#03060c'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // a hand-held telescope never sits still
    const jx = this.env.reduced ? 0 : Math.sin(now / 700) * 1.2 + Math.sin(now / 230) * .4, jy = this.env.reduced ? 0 : Math.cos(now / 610) * 1 + Math.sin(now / 190) * .4;
    const P = (x: number, y: number): [number, number] => [ox + (x - this.view.x + jx) * zoom, oy + (y - this.view.y + jy) * zoom];
    const star = (x: number, y: number, m: number, tw: number) => {
      const [sx, sy] = P(x, y); if (Math.hypot(sx - ox, sy - oy) > R + 10) return;
      const b = (.35 + m * .65) * (.8 + .2 * Math.sin(now / 300 + tw)), rad = .6 + m * 2.6;
      const gl = g.createRadialGradient(sx, sy, 0, sx, sy, rad * 4); gl.addColorStop(0, `rgba(255,250,235,${b})`); gl.addColorStop(.25, `rgba(200,215,255,${b * .35})`); gl.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gl; g.beginPath(); g.arc(sx, sy, rad * 4, 0, 7); g.fill();
    };
    for (const s of this.stars) star(s.x, s.y, s.m * .7, s.p);
    for (const [x, y] of this.dipper) star(this.at.x + x, this.at.y + y, 1, x);
    if (this.drawn > 0) {
      const pts = this.dipper.map(([x, y]) => P(this.at.x + x, this.at.y + y)), order = [0, 1, 2, 3, 0, 2, 4, 5, 6], n = Math.min(order.length - 1, this.drawn * (order.length - 1));
      g.strokeStyle = 'rgba(232,212,150,.75)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(...pts[order[0]]);
      for (let i = 1; i <= Math.floor(n); i++) g.lineTo(...pts[order[i]]);
      const f = n - Math.floor(n), a = pts[order[Math.floor(n)]], b = pts[order[Math.min(order.length - 1, Math.floor(n) + 1)]];
      if (f > 0) g.lineTo(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
      g.stroke();
      if (this.drawn > 1) {
        // the handle carried on, out of the sky and down toward the ground
        const [hx, hy] = pts[6], [px, py] = pts[5], L = (this.drawn - 1) / .6 * R * 1.4, d = Math.hypot(hx - px, hy - py);
        g.setLineDash([6, 7]); g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + (hx - px) / d * L, hy + (hy - py) / d * L + L * .4); g.stroke(); g.setLineDash([]);
      }
    }
    // the eyepiece: crosshair, fringes, the black ring
    g.strokeStyle = 'rgba(200,210,220,.12)'; g.lineWidth = 1; g.beginPath(); g.moveTo(ox - R, oy); g.lineTo(ox + R, oy); g.moveTo(ox, oy - R); g.lineTo(ox, oy + R); g.stroke();
    const rim = g.createRadialGradient(ox, oy, R * .7, ox, oy, R); rim.addColorStop(0, 'rgba(0,0,0,0)'); rim.addColorStop(.92, 'rgba(40,10,60,.35)'); rim.addColorStop(1, 'rgba(0,0,0,.95)'); g.fillStyle = rim; g.fillRect(0, 0, W, H);
    g.restore();
    g.strokeStyle = '#1a1a1c'; g.lineWidth = 10; g.beginPath(); g.arc(ox, oy, R + 4, 0, 7); g.stroke();
    // after a while of looking in the wrong place, a faint nudge at the edge
    if (!this.done && this.idle > 10) {
      const a = Math.atan2(cy - this.view.y, cx - this.view.x), ex = ox + Math.cos(a) * (R - 18), ey = oy + Math.sin(a) * (R - 18);
      g.fillStyle = `rgba(232,212,150,${.25 + .15 * Math.sin(now / 300)})`; g.beginPath(); g.arc(ex, ey, 5, 0, 7); g.fill();
    }
  }
}

// =================================================================================================== the swans

/** The lake at dawn from the railing: mist, four swans in a line, their wakes spreading and crossing — and for a moment the water looks like it says something. */
class SwansScene extends Scene {
  private readonly rings: { x: number; y: number; t: number }[] = [];
  private lastRing = 0;

  constructor(env: ViewEnv) {
    super(env, '清晨的天鹅湖。雾很大，几只天鹅排成一排游了过来……');
    this.start();
  }

  key(e: KeyboardEvent) { return !(e.code === 'Space' || e.key === 'Enter') || !this.done; }
  protected clicked() { /* nothing to do but watch */ }

  protected frame(now: number) {
    const t = (now - this.t0) / 1000, g = this.cv.getContext('2d')!, pr = this.cv.width / this.w, W = this.w, H = this.h;
    g.setTransform(pr, 0, 0, pr, 0, 0);
    // water
    const water = g.createLinearGradient(0, 0, 0, H); water.addColorStop(0, '#2a3e44'); water.addColorStop(1, '#13232a'); g.fillStyle = water; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 30; i++) { const y = (i * 37 + t * 6) % H, a = .03 + (i % 4) * .01; g.strokeStyle = `rgba(200,220,220,${a})`; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= W; x += 20) g.lineTo(x, y + Math.sin(x / 60 + t + i) * 2); g.stroke(); }
    // the swans glide left to right, one behind the other
    const swans = [0, 1, 2, 3].map((i) => ({ x: -80 + t * 34 - i * 70 + W * .1, y: H * .55 + Math.sin(i * 1.7) * 6 }));
    if (now - this.lastRing > 380) { this.lastRing = now; for (const s of swans) if (s.x > -20 && s.x < W + 20) this.rings.push({ x: s.x - 8, y: s.y, t }); }
    // the wake: rings that widen and fade
    for (const r of this.rings) { const age = t - r.t, rad = 6 + age * 26, a = Math.max(0, .5 - age * .1); if (a <= 0) continue; g.strokeStyle = `rgba(230,240,240,${a})`; g.lineWidth = 1.2; g.beginPath(); g.ellipse(r.x, r.y, rad, rad * .42, 0, 0, 7); g.stroke(); }
    while (this.rings.length && t - this.rings[0].t > 6) this.rings.shift();
    // for a moment, where the wakes cross, the lines read as four figures
    const show = clamp((t - 4.2) / 1.2, 0, 1) * clamp((8.6 - t) / 1.2, 0, 1);
    if (show > 0) {
      g.save(); g.globalAlpha = show * .55; g.strokeStyle = '#e8f2f2'; g.lineWidth = 2.2; g.font = `${Math.round(H * .26)}px 'Long Cang','KaiTi',serif`; g.textAlign = 'center';
      ['2', '0', '0', '4'].forEach((d, i) => { const x = W * .5 + (i - 1.5) * W * .14, y = H * .62 + Math.sin(i + t) * 3; g.save(); g.translate(x, y); g.scale(1, .5); g.strokeText(d, 0, 0); g.restore(); });
      g.restore();
    }
    if (t > 7 && !this.done) this.finish('……像四个数字：2 0 0 4。也许只是你想看见它。（空格 / 放下）');
    for (const s of swans) {
      if (s.x < -40 || s.x > W + 40) continue;
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(s.x + 4, s.y + 5, 26, 9, 0, 0, 7); g.fill();
      g.fillStyle = '#f2f0ea'; g.beginPath(); g.ellipse(s.x, s.y, 26, 11, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse(s.x - 6, s.y - 3, 14, 7, -.2, 0, 7); g.fill();
      g.strokeStyle = '#f2f0ea'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(s.x + 18, s.y - 2); g.quadraticCurveTo(s.x + 30, s.y - 6, s.x + 30, s.y - 22); g.stroke();
      g.fillStyle = '#d86a2a'; g.beginPath(); g.moveTo(s.x + 31, s.y - 24); g.lineTo(s.x + 40, s.y - 22); g.lineTo(s.x + 31, s.y - 19); g.fill();
    }
    // mist drifting over everything
    for (let i = 0; i < 6; i++) { const x = ((i * 220 + t * (8 + i * 3)) % (W + 400)) - 200, y = H * (.2 + i * .13), m = g.createRadialGradient(x, y, 0, x, y, 260); m.addColorStop(0, 'rgba(210,220,220,.22)'); m.addColorStop(1, 'rgba(210,220,220,0)'); g.fillStyle = m; g.fillRect(0, 0, W, H); }
    g.fillStyle = 'rgba(220,228,228,.12)'; g.fillRect(0, 0, W, H);
  }
}

/** the scene view for a scene prop (null: it cannot be shown here, the story reads its words instead) */
export function sceneView(def: SceneDef, env: ViewEnv, volume: () => number): CloseView | null {
  try {
    if (def.scene === 'shelf404') return new ShelfScene(env);
    if (def.scene === 'radio') return new RadioScene(env, volume);
    if (def.scene === 'stars') return new StarsScene(env);
    return new SwansScene(env);
  } catch { return null; }
}
