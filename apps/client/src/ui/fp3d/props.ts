import * as THREE from 'three';
import { canvasTexture } from './materials';

/**
 * The first-person rooms' furniture and evidence as 3D objects, built from primitives. Every builder returns a group in
 * its own frame: origin on the floor at the prop's spot, +Z facing into the room (for things on a wall: the wall is
 * behind it at -Z), metres. `anim` is called each frame for things that move (a hanging bag, a candle flame).
 */
export interface Built { obj: THREE.Object3D; anim?: (t: number) => void; light?: THREE.PointLight }
type Builder = (ctx: { rnd: () => number; wallBack: number }) => Built;

const std = (color: number, rough = .8, metal = 0, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
const cyl = (r: number, h: number, m: THREE.Material, seg = 16) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m); o.castShadow = o.receiveShadow = true; return o; };
const group = (...kids: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...kids); return g; };
const rngOf = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// -------------------------------------------------------------------------------------------- painted textures

const FONT = "'Long Cang','KaiTi','STKaiti',serif";
/** a 寻人启事 like the ones in the story, a little older each time */
function missingPoster(age: number, seed: number) {
  const r = rngOf(seed);
  return canvasTexture(256, 360, (g) => {
    const paper = [238 - age * 40, 232 - age * 52, 214 - age * 80];
    g.fillStyle = `rgb(${paper})`; g.fillRect(0, 0, 256, 360);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,90,40,${r() * .06})`; g.beginPath(); g.arc(r() * 256, r() * 360, r() * 40, 0, 7); g.fill(); }
    g.fillStyle = '#1d1b1a'; g.font = `bold 44px ${"'Songti SC','SimSun',serif"}`; g.textAlign = 'center'; g.fillText('寻 人 启 事', 128, 58);
    g.fillStyle = '#9fb4c8'; g.fillRect(83, 80, 90, 120);
    g.fillStyle = '#3b3430'; g.beginPath(); g.ellipse(128, 128, 22, 27, 0, 0, 7); g.fill();
    g.fillStyle = '#e8e4da'; g.beginPath(); g.moveTo(92, 200); g.quadraticCurveTo(128, 150, 164, 200); g.fill();
    g.fillStyle = `rgba(0,0,0,${.1 + age * .2})`; g.fillRect(83, 80, 90, 120);
    g.fillStyle = '#1d1b1a'; g.font = `26px ${FONT}`; g.textAlign = 'left';
    ['孙既白，1999 年', '11 月 9 日晚走失。', '知情者请联系', '怪谈研究社。'].forEach((l, i) => g.fillText(l, 28, 238 + i * 30));
    if (r() < .4) { g.fillStyle = 'rgba(0,0,0,.65)'; g.beginPath(); g.moveTo(256, 300 + r() * 40); g.lineTo(256, 360); g.lineTo(210 + r() * 30, 360); g.fill(); }
  });
}
function decal(w: number, h: number, paint: (g: CanvasRenderingContext2D, r: () => number) => void, seed: number) {
  const r = rngOf(seed);
  return canvasTexture(w, h, (g) => paint(g, r));
}
const bloodPool = (seed: number) => decal(256, 256, (g, r) => {
  for (let i = 0; i < 14; i++) { const x = 128 + (r() - .5) * 90, y = 128 + (r() - .5) * 90, rad = 20 + r() * 50; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(70,4,4,.95)'); gr.addColorStop(.7, 'rgba(90,8,6,.9)'); gr.addColorStop(1, 'rgba(90,8,6,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); }
}, seed);
const dragTrail = (seed: number) => decal(128, 512, (g, r) => {
  for (let y = 0; y < 512; y += 3) { const w = 30 + Math.sin(y / 40) * 10 + r() * 6; g.fillStyle = `rgba(80,6,6,${.25 + r() * .35 * (1 - y / 600)})`; g.fillRect(64 - w / 2 + Math.sin(y / 70) * 8, y, w, 3); }
}, seed);
const footprints = (seed: number) => decal(128, 512, (g, r) => {
  for (let i = 0; i < 6; i++) { const left = i % 2 === 0, x = left ? 44 : 84, y = 460 - i * 80; g.fillStyle = `rgba(20,30,34,${.55 - i * .06})`; g.beginPath(); g.ellipse(x, y, 13, 26, (r() - .5) * .2, 0, 7); g.fill(); g.beginPath(); g.ellipse(x, y + 34, 10, 12, 0, 0, 7); g.fill(); }
}, seed);
const handprints = (seed: number) => decal(256, 256, (g, r) => {
  for (let i = 0; i < 5; i++) {
    const x = 50 + r() * 160, y = 50 + r() * 160, a = (r() - .5) * 1.2;
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = 'rgba(70,8,6,.78)';
    g.beginPath(); g.ellipse(0, 0, 18, 22, 0, 0, 7); g.fill();
    for (let f = 0; f < 5; f++) { g.beginPath(); g.ellipse(-16 + f * 8, -30 - (f === 2 ? 6 : 0), 4, 12, 0, 0, 7); g.fill(); }
    for (let k = 0; k < 4; k++) { g.fillRect(-14 + k * 9, 18, 3, 20 + r() * 40); }
    g.restore();
  }
}, seed);
const grate = () => decal(128, 128, (g) => {
  g.fillStyle = '#2b2d2c'; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
  g.strokeStyle = '#6a6d6b'; g.lineWidth = 6; g.beginPath(); g.arc(64, 64, 55, 0, 7); g.stroke();
  g.lineWidth = 4; for (let x = 20; x < 110; x += 12) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x, 108); g.stroke(); }
  g.fillStyle = 'rgba(120,70,30,.35)'; g.beginPath(); g.arc(64, 64, 40, 0, 7); g.fill();
}, 1);
const frostLine = () => decal(512, 64, (g, r) => {
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(230,240,245,${r() * .5})`; g.fillRect(r() * 512, 32 + (r() - .5) * 50 * r(), 1 + r() * 3, 1 + r() * 2); }
}, 2);
const shards = (seed: number) => decal(256, 256, (g, r) => {
  for (let i = 0; i < 26; i++) { const x = r() * 256, y = r() * 256, s = 4 + r() * 18; g.fillStyle = `rgba(200,220,225,${.35 + r() * .4})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y + r() * s); g.lineTo(x + r() * s, y + s); g.fill(); }
}, seed);
const redText = (text: string) => canvasTexture(512, 256, (g) => {
  g.fillStyle = 'rgba(150,10,8,.92)'; g.font = `bold 190px ${"'Ma Shan Zheng','KaiTi',serif"}`; g.textAlign = 'center'; g.fillText(text, 256, 190);
  for (let i = 0; i < 9; i++) { const x = 90 + i * 40 + Math.random() * 10; g.fillRect(x, 170, 4, 40 + Math.random() * 60); }
});

/** a flat thing lying on the floor (or flat on a wall): a lit, slightly glossy textured quad */
function flat(tex: THREE.Texture, w: number, d: number, rough = .3, wall = false): Built {
  const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: rough, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
  if (wall) p.position.set(0, 1.3, .01); else { p.rotation.x = -Math.PI / 2; p.position.y = .006; }
  p.receiveShadow = true;
  return { obj: group(p) };
}

// -------------------------------------------------------------------------------------------- builders

/** cling film gone cloudy: pale, glossy, crumpled (a noisy normal map), a little see-through */
let crinkle: THREE.Texture | null = null;
const plastic = () => new THREE.MeshPhysicalMaterial({ color: 0xe2e8e6, roughness: .26, clearcoat: 1, clearcoatRoughness: .2, transparent: true, opacity: .9, normalMap: crinkle ??= crinkleMap(), normalScale: new THREE.Vector2(.9, .9), sheen: .4, sheenColor: new THREE.Color(0xdfeeee) });
function crinkleMap() {
  const t = canvasTexture(128, 128, (g) => {
    g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 260; i++) { const x = Math.random() * 128, y = Math.random() * 128, a = Math.random() * Math.PI, l = 6 + Math.random() * 26; g.strokeStyle = `rgba(${Math.random() < .5 ? 90 : 170},${Math.random() < .5 ? 100 : 160},255,.55)`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  });
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 4);
  return t;
}
const tapeMat = std(0xa89a62, .55);
const steel = std(0x8a9094, .38, .85);

/** a body-sized bundle wrapped in plastic, bound with tape, hanging from a hook; it turns slowly on the chain */
const hangingWrap: Builder = ({ rnd }) => {
  const pivot = new THREE.Group(); pivot.position.y = 2.7;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.22, 1.15, 8, 16), plastic());
  body.position.y = -1.15; body.scale.set(1, 1, .82); body.castShadow = body.receiveShadow = true;
  // the shape under the plastic: a shoulder, the head
  const head = new THREE.Mesh(new THREE.SphereGeometry(.15, 16, 12), plastic()); head.position.y = -.46; head.castShadow = true;
  for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(.225, .018, 6, 24), tapeMat); t.rotation.x = Math.PI / 2; t.position.y = -.75 - i * .32; t.scale.set(1, .82, 1); pivot.add(t); }
  const hook = new THREE.Mesh(new THREE.TorusGeometry(.06, .012, 6, 16, Math.PI * 1.4), steel); hook.position.y = -.28;
  const chain = cyl(.01, .28, steel); chain.position.y = -.12;
  const tag = box(.07, .1, .003, std(0xe8dcc0, .9), .17, -1.0, .19); tag.rotation.z = .3;
  pivot.add(body, head, hook, chain, tag);
  const phase = rnd() * 6;
  return { obj: group(pivot), anim: (t) => { pivot.rotation.y = Math.sin(t / 3100 + phase) * .35; pivot.rotation.z = Math.sin(t / 2300 + phase) * .02; } };
};

/** a meat hook on its chain; on one of them a frozen joint, frost on the fat */
const hook: Builder = ({ rnd }) => {
  const g = new THREE.Group();
  const chain = cyl(.01, .55, steel); chain.position.y = 2.42;
  const h = new THREE.Mesh(new THREE.TorusGeometry(.07, .014, 6, 18, Math.PI * 1.35), steel); h.position.y = 2.08; h.rotation.z = .5;
  g.add(chain, h);
  if (rnd() < .7) {
    const geo = new THREE.IcosahedronGeometry(.2, 3), pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) { const k = 1 + (Math.sin(pos.getX(i) * 13) * .12 + Math.cos(pos.getY(i) * 9) * .1); pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 1.7, pos.getZ(i) * k * .9); }
    geo.computeVertexNormals();
    const meat = new THREE.Mesh(geo, std(0x5a1f1c, .55, 0, { emissive: 0x100202 })); meat.position.y = 1.62; meat.castShadow = true;
    g.add(meat);
  }
  const phase = rnd() * 6;
  return { obj: g, anim: (t) => { g.rotation.y = Math.sin(t / 4100 + phase) * .2; } };
};

/** the evaporator high on the wall: fins, two fans behind a grille, frost and icicles */
const frostUnit: Builder = () => {
  const frost = std(0xdfe8ec, .7), g = new THREE.Group();
  g.add(box(1.7, .62, .5, std(0xb7bec2, .45, .4), 0, 2.45, .25));
  for (let i = 0; i < 18; i++) g.add(box(1.6, .012, .04, frost, 0, 2.18 + i * .033, .5));
  for (const x of [-.45, .45]) { const fan = new THREE.Mesh(new THREE.CircleGeometry(.22, 24), std(0x1d2124, .6)); fan.position.set(x, 2.45, .505); g.add(fan); }
  for (let i = 0; i < 16; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(.012 + Math.random() * .012, .06 + Math.random() * .16, 6), new THREE.MeshPhysicalMaterial({ color: 0xe9f4f8, roughness: .1, transmission: .4, thickness: .05 })); c.rotation.x = Math.PI; c.position.set(-.8 + i * .1 + Math.random() * .03, 2.08 - c.geometry.parameters.height / 2, .45); g.add(c); }
  return { obj: g };
};

/** pipes along the wall, painted once, frost on them, a valve wheel at each joint */
const pipeValves: Builder = () => {
  const g = new THREE.Group(), paint = std(0x5b6e66, .6, .3), red = std(0x8c2a20, .5, .4);
  for (const [y, r] of [[.7, .05], [1.05, .035], [2.4, .06]] as const) { const p = cyl(r, 2.4, paint); p.rotation.z = Math.PI / 2; p.position.set(0, y, .12); g.add(p); }
  const drop = cyl(.04, 1.4, paint); drop.position.set(.9, 1.7, .12); g.add(drop);
  for (const [x, y] of [[-.6, .7], [.4, 1.05], [.9, 1.5]] as const) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(.1, .012, 6, 20), red); w.position.set(x, y, .22); g.add(w);
    for (let k = 0; k < 3; k++) { const s = box(.2, .01, .01, red, x, y, .22); s.rotation.z = k * Math.PI / 3; g.add(s); }
  }
  return { obj: g };
};

/** a rail under the ceiling that the hooks run on */
const ceilingRail: Builder = () => ({ obj: group(box(5.5, .08, .06, steel, 0, 2.9, 0), ...[-2.4, -.8, .8, 2.4].map((x) => box(.03, .3, .03, steel, x, 3.05, 0))) });

/** a black body bag on the floor, zipped, the shape inside it */
const bodyBag: Builder = () => {
  const bag = new THREE.Mesh(new THREE.CapsuleGeometry(.24, 1.35, 6, 16), std(0x111315, .42, 0, { emissive: 0x020202 }));
  bag.rotation.z = Math.PI / 2; bag.scale.set(1, 1, .45); bag.position.y = .1; bag.castShadow = bag.receiveShadow = true;
  const zip = box(1.5, .006, .012, std(0x8c8c80, .4, .8), 0, .21, 0);
  const tag = box(.08, .004, .12, std(0xe8dcc0, .9), .8, .02, .25);
  return { obj: group(bag, zip, tag) };
};

/** a fluorescent fitting on the ceiling; the tube buzzes and drops out now and then */
const serviceLight: Builder = ({ rnd }) => {
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xe8fff8, emissive: 0xcff7ee, emissiveIntensity: 2 });
  const housing = box(1.25, .06, .16, std(0xcfd2cc, .6, .2), 0, 2.74, 0); housing.castShadow = false;
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, 1.15, 10), tubeMat); tube.rotation.z = Math.PI / 2; tube.position.y = 2.69;
  const light = new THREE.PointLight(0xc8f2ea, 4, 7, 2); light.position.y = 2.6; light.castShadow = false;
  const phase = rnd() * 1000;
  return { obj: group(housing, tube, light), light, anim: (t) => { const k = (t + phase) % 5200; const off = k < 70 || (k > 140 && k < 190) || (k > 2400 && k < 2430); light.intensity = off ? .15 : 4 + Math.sin(t / 37) * .15; tubeMat.emissiveIntensity = off ? .1 : 2; } };
};

/** a candle stub on a saucer, the flame breathing, real warm light that trembles with it */
const candle: Builder = ({ rnd }) => {
  const wax = std(0xe8dfc8, .7, 0, { emissive: 0x2a1a08 });
  const stub = cyl(.03, .12, wax, 14); stub.position.y = .82;
  const saucer = cyl(.07, .01, std(0x9a958a, .5), 18); saucer.position.y = .76;
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffc46a, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
  const flame = new THREE.Mesh(new THREE.SphereGeometry(.014, 10, 8), flameMat); flame.scale.set(1, 2.4, 1); flame.position.y = .91;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffb35a, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.set(.32, .32, 1); glow.position.y = .92;
  const light = new THREE.PointLight(0xffa04a, 2.2, 6, 2); light.position.y = 1.0; light.castShadow = true; light.shadow.mapSize.set(256, 256); light.shadow.bias = -.002;
  const table = box(.5, .74, .4, std(0x3a2a1c, .7), 0, .37, 0);
  const phase = rnd() * 9;
  return { obj: group(table, saucer, stub, flame, glow, light), light, anim: (t) => { const f = .85 + Math.sin(t / 90 + phase) * .07 + Math.sin(t / 37 + phase * 2) * .05 + (Math.sin(t / 1300) > .97 ? -.3 : 0); light.intensity = 2.2 * f; flame.scale.set(1, 2.2 + f * .6, 1); flame.position.x = Math.sin(t / 210 + phase) * .003; glow.material.opacity = .4 * f; } };
};
let glowCache: THREE.Texture | null = null;
function glowTex() { return glowCache ??= canvasTexture(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }); }

/** a wall of missing-person posters, one pasted over another for years */
const missingBoard: Builder = ({ rnd }) => {
  const g = new THREE.Group();
  for (let i = 0; i < 22; i++) {
    const age = rnd(), w = .32 + rnd() * .06, tex = missingPoster(age, 100 + i);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 1.4), new THREE.MeshStandardMaterial({ map: tex, roughness: .85, side: THREE.DoubleSide }));
    p.position.set(-.9 + (i % 6) * .36 + (rnd() - .5) * .1, .75 + Math.floor(i / 6) * .45 + (rnd() - .5) * .12, .012 + i * .0015);
    p.rotation.z = (rnd() - .5) * .14; p.receiveShadow = true;
    g.add(p);
  }
  return { obj: g };
};

/** a single poster on the wall */
const poster: Builder = ({ rnd }) => {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(.42, .59), new THREE.MeshStandardMaterial({ map: missingPoster(rnd() * .7, Math.floor(rnd() * 1000)), roughness: .85 }));
  p.position.set(0, 1.45, .012); p.rotation.z = (rnd() - .5) * .1; p.receiveShadow = true;
  return { obj: group(p) };
};

/** a bookcase against the wall, old bindings in dull colours, one shelf half fallen over */
const shelf: Builder = ({ rnd }) => {
  const wood = std(0x4a3524, .75), g = new THREE.Group();
  g.add(box(1.8, 2.2, .04, wood, 0, 1.1, .02), box(.04, 2.2, .38, wood, -.88, 1.1, .2), box(.04, 2.2, .38, wood, .88, 1.1, .2));
  const cols = [0x5a2e24, 0x2e4038, 0x3c3a52, 0x6b5a3a, 0x3a2a20, 0x5c5c50, 0x24323a, 0x704030];
  const books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std(0xffffff, .8), 170), m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  let n = 0;
  for (let s = 0; s < 5; s++) {
    const y = .08 + s * .43; g.add(box(1.72, .03, .36, wood, 0, y, .2));
    let x = -.84;
    while (x < .82 && n < 170) {
      const w = .025 + rnd() * .035, h = .2 + rnd() * .14, lean = s === 3 && x > .3 ? .5 : rnd() < .05 ? .15 : 0;
      if (rnd() < .06) { x += .08; continue; }
      q.setFromEuler(new THREE.Euler(0, 0, -lean));
      m.compose(new THREE.Vector3(x + w / 2 + (lean ? h * .25 : 0), y + .015 + h / 2 - (lean ? h * .08 : 0), .2), q, new THREE.Vector3(w, h, .26 + rnd() * .06));
      books.setMatrixAt(n, m); books.setColorAt(n, c.setHex(cols[Math.floor(rnd() * cols.length)]).multiplyScalar(.6 + rnd() * .5));
      n++; x += w + .002;
    }
  }
  books.count = n; books.castShadow = books.receiveShadow = true;
  g.add(books, box(1.8, .04, .38, wood, 0, 2.2, .2));
  return { obj: g };
};

/** the desk with the evidence: papers, a folder, an old cassette recorder */
const evidenceDesk: Builder = ({ rnd }) => {
  const wood = std(0x5a4430, .65), g = new THREE.Group();
  g.add(box(1.2, .04, .6, wood, 0, .74, 0));
  for (const [x, z] of [[-.55, -.25], [.55, -.25], [-.55, .25], [.55, .25]] as const) g.add(box(.04, .72, .04, wood, x, .36, z));
  for (let i = 0; i < 6; i++) { const p = box(.21, .002, .29, std(0xe8e0c8, .9), -.3 + rnd() * .4, .763 + i * .002, (rnd() - .5) * .25); p.rotation.y = (rnd() - .5) * .6; g.add(p); }
  g.add(box(.24, .015, .32, std(0x8a6a3a, .8), .35, .77, .05));
  const rec = group(box(.26, .07, .15, std(0x2a2a2c, .5, .2)), box(.1, .02, .06, std(0x111111, .3), -.05, .045, 0), ...[0, 1, 2, 3].map((k) => box(.025, .015, .02, std(0x9a9a92, .4, .5), .05 + k * .03, .04, .05)));
  rec.position.set(.35, .8, -.15); rec.rotation.y = -.3; g.add(rec);
  return { obj: g };
};

/** archive boxes stacked in the corner */
const archiveBoxes: Builder = ({ rnd }) => {
  const kraft = std(0x9a7a50, .9), g = new THREE.Group();
  for (let i = 0; i < 5; i++) { const b = box(.45, .3, .35, kraft, (i % 2) * .3 - .15 + (rnd() - .5) * .05, .15 + Math.floor(i / 2) * .3, (rnd() - .5) * .08); b.rotation.y = (rnd() - .5) * .3; g.add(b); }
  return { obj: g };
};

/** a doll sitting against the wall, its face turned a little too far */
const doll: Builder = () => {
  const skin = std(0xe8d8c8, .5), dress = std(0x6a2a30, .8);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.07, 16, 12), skin); head.position.y = .3; head.castShadow = true;
  const eyes = [-.025, .025].map((x) => { const e = new THREE.Mesh(new THREE.SphereGeometry(.009, 8, 6), std(0x050505, .2)); e.position.set(x, .31, .062); return e; });
  const headG = group(head, ...eyes); headG.rotation.y = .9;
  const body = new THREE.Mesh(new THREE.ConeGeometry(.09, .22, 16), dress); body.position.y = .13; body.castShadow = true;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(.075, 16, 12, 0, Math.PI * 2, 0, Math.PI * .55), std(0x1a1210, .8)); hair.position.y = .31;
  return { obj: group(body, headG, hair) };
};

/** a toilet stall, the door shut, the indicator on 有人; a gap under the door shows nothing at all */
const cubicle: Builder = ({ wallBack }) => {
  const panel = std(0x8f9a8c, .5, .1), g = new THREE.Group(), d = Math.max(.4, wallBack);
  g.add(box(.04, 2.0, d, panel, -.45, 1.12, -d / 2), box(.04, 2.0, d, panel, .45, 1.12, -d / 2), box(.86, 1.85, .03, std(0x7f8a7c, .5, .1), 0, 1.07, 0));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(.1, .04), new THREE.MeshStandardMaterial({ map: canvasTexture(100, 40, (c) => { c.fillStyle = '#8a1a14'; c.fillRect(0, 0, 100, 40); c.fillStyle = '#ffd8c8'; c.font = "bold 26px 'Songti SC','SimSun',serif"; c.textAlign = 'center'; c.fillText('有人', 50, 30); }), emissive: 0x300000 }));
  sign.position.set(.3, 1.1, .02);
  const handle = box(.02, .1, .03, steel, .34, 1.0, .03);
  return { obj: group(g, sign, handle) };
};

/** the basins under the mirror (the mirror itself is the room's job: it reflects) */
const sinks: Builder = () => {
  const ceramic = std(0xe6e9e4, .2, 0), g = new THREE.Group();
  g.add(box(1.7, .1, .55, std(0x6a6e66, .4), 0, .85, .27));
  for (const x of [-.42, .42]) {
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(.2, .14, .14, 24, 1, true), ceramic); basin.position.set(x, .84, .3); basin.material.side = THREE.DoubleSide; g.add(basin);
    const tap = cyl(.012, .14, steel); tap.position.set(x, .97, .08); g.add(tap);
    const spout = cyl(.01, .1, steel); spout.rotation.x = Math.PI / 2; spout.position.set(x, 1.03, .13); g.add(spout);
  }
  return { obj: g };
};

const BUILDERS: Record<string, Builder> = {
  hanging_wrap: hangingWrap, hook, frost_unit: frostUnit, pipe_valves: pipeValves, ceiling_rail: ceilingRail, bodybag: bodyBag,
  service_light: serviceLight, candle, missing_board: missingBoard, poster, shelf_front: shelf, evidence_desk: evidenceDesk,
  archive_boxes: archiveBoxes, doll, closed_cubicle: cubicle,
  blood_pool: ({ rnd }) => flat(bloodPool(Math.floor(rnd() * 99)), 1.5, 1.5, .12),
  blood_trail: ({ rnd }) => flat(dragTrail(Math.floor(rnd() * 99)), .5, 2.2, .2),
  wet_steps: ({ rnd }) => flat(footprints(Math.floor(rnd() * 99)), .5, 2, .08),
  handprints: ({ rnd }) => flat(handprints(Math.floor(rnd() * 99)), .9, .9, .35),
  floor_drain: () => flat(grate(), .34, .34, .3),
  cold_threshold: () => flat(frostLine(), 2.4, .3, .5),
  glass: ({ rnd }) => flat(shards(Math.floor(rnd() * 99)), .9, .9, .05),
};

/** the 3D object for a story decoration kind, or null (it is drawn as a lit picture standing in the room instead) */
export function buildProp(kind: string, seed: number, text?: string, wallBack = 0): Built | null {
  if (kind === 'redtext' && text) return flat(redText(text), 1.4, .7, .25);
  const b = BUILDERS[kind];
  return b ? b({ rnd: rngOf(seed), wallBack }) : null;
}
export const sinkUnit = () => sinks({ rnd: rngOf(7), wallBack: 0 });
/** wall-mounted kinds: pushed back until they touch the wall */
export const ON_WALL = new Set(['frost_unit', 'pipe_valves', 'missing_board', 'poster', 'shelf_front', 'mirror']);
