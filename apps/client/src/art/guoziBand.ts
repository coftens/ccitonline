/** Guozi's five-piece campus band. All performers and equipment face west (screen left). */
import { type RGB, hex } from './noise';
import { drawText, Pix } from './pix';

export type BandRole = 'vocal' | 'guitar' | 'bass' | 'keys' | 'drums';
export interface BandArt { canvas: HTMLCanvasElement; ax: number; ay: number }
const C = {
  outline: hex('#251f2b'), ink: hex('#34313c'), black: hex('#171d28'), edge: hex('#5f6370'), silver: hex('#a6b0ba'), shine: hex('#e9e4d6'),
  skin: hex('#f4c6a0'), skinShade: hex('#c68c77'), hair: hex('#3b2931'), hairLight: hex('#6a4340'),
  gold: hex('#daa65e'), goldDark: hex('#855235'), cream: hex('#f4e4ba'), red: hex('#c4544c'), teal: hex('#4c9992'), purple: hex('#9381b5'),
};

/** Pixel ellipse, including its one-pixel rim. No blurred canvas paths in the sprites. */
function oval(p: Pix, x: number, y: number, rx: number, ry: number, fill: RGB, edge?: RGB) {
  for (let dy = -Math.ceil(ry); dy <= ry; dy++) for (let dx = -Math.ceil(rx); dx <= rx; dx++) {
    if (dx * dx / (rx * rx) + dy * dy / (ry * ry) > 1) continue;
    const rim = edge && (rx < 2 || ry < 2 || dx * dx / ((rx - 1) ** 2) + dy * dy / ((ry - 1) ** 2) > 1);
    p.set(x + dx, y + dy, rim ? edge! : fill);
  }
}
function cable(p: Pix, points: [number, number][], lit = false) {
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [xx, yy] = points[i];
    p.line(x, y + 1, xx, yy + 1, C.edge); p.line(x, y, xx, yy, lit ? C.teal : C.black);
  }
}
function chrome(p: Pix, x: number, y: number, bottom: number) {
  p.rect(x, y, 2, bottom - y, C.ink); p.rect(x, y, 1, bottom - y, C.silver);
  p.line(x, bottom - 2, x - 5, bottom + 1, C.black); p.line(x, bottom - 2, x + 5, bottom + 1, C.black);
  p.set(x - 4, bottom, C.silver); p.set(x + 3, bottom, C.silver);
}
function hand(p: Pix, x: number, y: number) { p.rect(x, y, 4, 3, C.skinShade); p.rect(x, y, 3, 2, C.skin); }

/** Rounded 18px west profile: stepped cheek/jaw, a one-pixel nose and hair around the visible ear. */
function portrait(p: Pix, x: number, y: number, role: BandRole) {
  const rows = [
    '......ooooo.......',
    '....ooHHHHHoo.....',
    '...oHHhhhhHHHo....',
    '...oHhhhhhhhhho...',
    '..oHhhhhhHHhhhho..',
    '..ohhhhhHhhhhhho..',
    '...ohssshhhhhho...',
    '....osssshhHhho...',
    '...osesssshhsho...',
    '...oSsssssSssho...',
    '..ossssssSSshho...',
    '...oSmssssSShho...',
    '....oSsssssSoo....',
    '.....oSSSSoo......',
    '......ossso.......',
  ];
  const hair = role === 'guitar' ? '#2f2c39' : role === 'bass' ? '#393049' : role === 'keys' ? '#785045' : '#4a3032';
  const shine = role === 'guitar' ? '#625a70' : role === 'bass' ? '#65516e' : role === 'keys' ? '#ae7656' : '#805343';
  const skin = role === 'bass' || role === 'keys' ? '#f3c4ac' : '#edbd97';
  const colors: Record<string, RGB> = { o: C.outline, h: hex(hair), H: hex(shine), s: hex(skin), S: hex('#d79a83'), e: C.black, m: hex('#ad6c69') };
  if (role === 'bass') {
    // A low tied ponytail, tapered rather than a square block at the back.
    p.rect(x + 2, y + 8, 5, 8, C.outline); p.rect(x + 3, y + 9, 3, 8, hex(hair));
    p.rect(x + 4, y + 15, 4, 4, C.outline); p.rect(x + 5, y + 15, 2, 5, hex(hair)); p.set(x + 4, y + 11, C.gold);
  }
  rows.forEach((row, dy) => [...row].forEach((letter, dx) => { if (colors[letter]) p.set(x - 10 + dx, y + dy, colors[letter]); }));
  // Eyebrow, cheek highlight and ear fold make the profile read at 1× without an oversized nose.
  p.set(x - 5, y + 7, hex(hair)); p.set(x - 5, y + 10, hex('#f6cdb1')); p.set(x + 2, y + 9, hex('#b8786a'));
  if (role === 'guitar') {
    p.line(x - 6, y + 2, x - 3, y - 1, hex(hair)); p.set(x - 3, y - 2, C.outline);
    p.rect(x, y - 1, 3, 2, hex(hair)); p.set(x + 2, y + 11, C.silver);
  }
  if (role === 'vocal') { p.line(x - 6, y + 4, x - 2, y + 2, hex(shine)); p.set(x - 4, y + 5, hex(hair)); }
  if (role === 'keys') {
    oval(p, x - 1, y + 1, 7, 3, C.purple, C.outline); p.line(x - 6, y + 1, x + 1, y - 1, hex('#baa5cf'));
    p.rect(x - 9, y + 3, 6, 1, C.outline); p.set(x + 1, y + 1, C.cream);
  }
  if (role === 'drums') { p.line(x - 6, y + 4, x + 4, y + 4, C.red); p.set(x - 5, y + 4, hex('#f59677')); p.line(x + 4, y + 4, x + 7, y + 7, C.red); }
}

function person(p: Pix, x: number, foot: number, role: BandRole, frame: number) {
  const bob = role === 'vocal' || role === 'bass' ? [0, 0, 1, 0][frame] : 0;
  const y = foot - 36 + bob;
  const shirt = role === 'vocal' ? C.gold : role === 'guitar' ? C.red : role === 'bass' ? C.teal : role === 'keys' ? C.purple : C.cream;
  const shade = shirt.map(v => v * .68) as RGB;
  oval(p, x, foot, 9, 2, hex('#4b4c53'));
  // Split legs and west-pointing boot toes, with bright soles.
  p.rect(x - 5, foot - 14, 10, 12, C.outline);
  p.rect(x - 4, foot - 13, 4, 10, hex('#45516a')); p.rect(x + 1, foot - 13, 3, 10, hex('#303849'));
  p.set(x - 3, foot - 9, C.silver); p.rect(x - 8, foot - 3, 7, 3, C.black); p.rect(x, foot - 2, 6, 3, C.black);
  p.rect(x - 8, foot - 1, 6, 1, C.cream); p.rect(x, foot, 5, 1, C.silver);
  // Jacket, shoulder seam, white undershirt and a small stitched fruit patch.
  p.rect(x - 6, y + 14, 13, 14, C.outline); p.rect(x - 5, y + 15, 11, 12, shirt);
  p.rect(x + 3, y + 16, 3, 11, shade); p.rect(x - 5, y + 15, 3, 10, C.cream);
  p.line(x - 1, y + 15, x + 2, y + 25, shade); p.rect(x - 5, y + 26, 11, 1, shade);
  p.set(x + 1, y + 17, C.red); p.set(x + 1, y + 16, C.teal); p.set(x - 4, y + 21, C.goldDark);
  portrait(p, x, y - 1, role);
  if (role === 'vocal') { // short amber scarf and a hanging chain
    p.rect(x - 4, y + 14, 4, 2, C.red); p.rect(x - 1, y + 16, 2, 5, C.red);
    p.set(x + 4, y + 25, C.silver); p.line(x + 3, y + 25, x, y + 28, C.silver);
  }
}

function stringPlayer(role: 'guitar' | 'bass', frame: number): BandArt {
  const p = new Pix(64, 64), x = 44, f = 59, bass = role === 'bass';
  cable(p, [[39, 53], [41, 57], [48, 61]]);
  person(p, x, f, role, frame);
  p.line(x + 1, f - 21, x - 12, f - 8, C.outline); p.line(x + 2, f - 21, x - 11, f - 8, C.goldDark);
  // Curved solid-body, pickguard, bridge, two pickups, control knobs.
  const gx = 34, gy = 47;
  oval(p, gx, gy + 2, 7, 8, bass ? hex('#dba455') : hex('#d96842'), C.outline);
  oval(p, gx - 3, gy - 5, 4, 5, bass ? C.gold : hex('#e7ad60'), C.outline);
  p.rect(gx - 3, gy - 5, 5, 9, C.cream); p.rect(gx + 2, gy + 1, 3, 3, C.silver);
  p.rect(gx - 3, gy, 2, 3, C.black); p.rect(gx, gy + 2, 2, 3, C.black); p.set(gx + 3, gy + 6, C.cream); p.set(gx + 5, gy + 4, C.goldDark);
  const nx = bass ? 6 : 10, ny = bass ? 34 : 35;
  p.line(nx, ny + 2, gx - 3, gy, C.outline); p.line(nx, ny, gx - 3, gy - 2, C.goldDark);
  p.line(nx, ny + 1, gx - 3, gy - 1, C.cream);
  for (let k = 0; k < 5; k++) p.set(nx + 5 + k * 3, ny + 2 + k, C.silver);
  p.rect(nx - 4, ny - 1, 6, 4, C.gold); p.set(nx - 3, ny - 2, C.silver); p.set(nx, ny - 2, C.silver); p.set(nx - 2, ny + 3, C.silver);
  p.line(x - 4, f - 20, 23, 40, C.outline); p.line(x - 4, f - 19, 23, 41, bass ? C.teal : C.red); hand(p, 21, 39);
  const beat = frame % 2;
  p.line(x + 1, f - 19, gx + beat, gy, C.outline); p.line(x, f - 19, gx + beat, gy - 1, bass ? C.teal : C.red); hand(p, gx - 1 + beat, gy - 1);
  return { canvas: p.canvas(), ax: x, ay: f };
}

function singer(frame: number): BandArt {
  const p = new Pix(64, 64), x = 44, f = 59;
  cable(p, [[20, 58], [18, 61], [24, 63], [32, 62]]);
  person(p, x, f, 'vocal', frame);
  chrome(p, 20, 38, 58); p.line(20, 38, 35, 34, C.silver);
  p.line(31, 34, 36, 34, C.black); p.rect(30, 32, 6, 3, C.edge); p.rect(30, 32, 5, 1, C.silver);
  p.line(x - 4, 40, 33, 37, C.outline); p.line(x - 4, 39, 33, 36, C.gold); hand(p, 32, 35);
  const handY = frame === 1 || frame === 2 ? 37 : 42;
  p.line(x + 3, 39, x - 6, handY + 4, C.goldDark); hand(p, x - 9, handY + 2);
  // In-ear monitor lead behind the neck.
  p.line(x + 2, 31, x + 5, 42, C.ink); p.set(x + 2, 31, C.silver);
  return { canvas: p.canvas(), ax: x, ay: f };
}

function keyboard(frame: number): BandArt {
  const p = new Pix(68, 66), x = 48, f = 58;
  cable(p, [[27, 45], [27, 60], [36, 63], [59, 61]]);
  // Playing edge is east/right, next to the player's hands; controls and black-key roots are west/left.
  p.line(30, 42, 40, 61, C.black); p.line(40, 42, 29, 61, C.black); p.set(31, 57, C.silver); p.set(37, 57, C.silver);
  p.rect(25, 25, 18, 29, C.outline); p.rect(26, 26, 16, 27, C.ink); p.rect(31, 27, 10, 24, C.cream);
  for (let y = 30; y < 51; y += 3) {
    p.rect(31, y, 10, 1, C.edge);
    if (y % 9 !== 3) p.rect(30, y - 1, 6, 2, C.black);
  }
  p.rect(27, 28, 3, 5, C.teal); p.set(28, 29, C.cream); p.set(27, 36, C.red); p.set(28, 39, C.gold);
  p.rect(41, 27, 1, 25, C.silver); // front lip beneath the white-key tips
  person(p, x, f, 'keys', frame);
  // Close stance with bent elbows; only fingertips move, not the whole arm length.
  const beat = frame % 2;
  p.line(x - 4, 37, x - 5, 41, C.outline); p.line(x - 3, 37, x - 4, 41, C.purple);
  p.line(x - 4, 41, 39, 40 + beat, C.skinShade); hand(p, 37, 39 + beat);
  p.line(x + 1, 40, x - 1, 46, C.outline); p.line(x, 40, x - 2, 45, C.purple);
  p.line(x - 2, 45, 39, 45 - beat, C.skinShade); hand(p, 37, 44 - beat);
  return { canvas: p.canvas(), ax: x, ay: f };
}

function drumkit(frame: number): BandArt {
  const p = new Pix(86, 80), x = 60, f = 64;
  oval(p, 44, 67, 29, 5, C.ink); oval(p, 44, 65, 27, 4, hex('#4a3d44'));
  // Drum throne behind the kit.
  chrome(p, 63, 51, 65); oval(p, 62, 51, 7, 3, C.black, C.edge);
  person(p, x, f - 2, 'drums', frame);
  // Floor tom shells and heads, snare, bass drum with west-facing cream resonant head.
  for (const [xx, yy, w] of [[43, 44, 8], [51, 54, 8], [32, 49, 6]]) {
    p.rect(xx - w, yy, w * 2, 9, C.outline); p.rect(xx - w + 1, yy + 1, w * 2 - 2, 7, C.red);
    p.rect(xx + w - 3, yy + 2, 2, 5, C.goldDark); oval(p, xx, yy, w, 3, C.shine, C.silver);
    p.line(xx - w + 2, yy + 5, xx - w + 1, yy + 14, C.silver); p.line(xx + w - 2, yy + 5, xx + w, yy + 13, C.edge);
    p.set(xx - w + 1, yy + 3, C.shine); p.set(xx + w - 1, yy + 3, C.shine);
  }
  p.rect(27, 52, 18, 13, C.red); p.rect(29, 52, 15, 2, C.shine); p.rect(42, 53, 2, 11, C.goldDark);
  oval(p, 27, 58, 6, 9, C.cream, C.outline); oval(p, 27, 58, 4, 7, hex('#d7c8af'), C.silver);
  p.set(25, 62, C.black); p.line(25, 66, 21, 69, C.silver); p.line(36, 65, 41, 69, C.silver);
  // Fruit emblem on the kick head, brass ride/crash/hi-hat and felt caps.
  oval(p, 27, 57, 2, 2, C.red); p.set(27, 54, C.teal);
  for (const [xx, yy, radius] of [[23, 34, 11], [47, 31, 11], [19, 50, 7]]) {
    chrome(p, xx, yy, yy + 24); oval(p, xx, yy, radius, 3, C.gold, C.goldDark);
    p.line(xx - radius + 3, yy - 1, xx + radius - 4, yy - 1, C.cream); p.rect(xx, yy - 3, 2, 3, C.black);
  }
  // The two sticks alternate on the snare and hi-hat; elbows stay west of the body.
  hand(p, 49, 41); hand(p, 52, 46);
  p.line(51, 41, frame % 2 ? 41 : 33, frame % 2 ? 29 : 43, C.cream);
  p.line(53, 46, frame % 2 ? 35 : 42, frame % 2 ? 48 : 32, C.cream);
  return { canvas: p.canvas(), ax: x, ay: f };
}

export function bandMember(role: BandRole, frame = 0): BandArt {
  if (role === 'guitar' || role === 'bass') return stringPlayer(role, frame);
  if (role === 'drums') return drumkit(frame);
  return role === 'keys' ? keyboard(frame) : singer(frame);
}

export function bandSpeaker(kind: 'pa' | 'amp' | 'monitor'): BandArt {
  const p = new Pix(32, 50);
  const w = kind === 'pa' ? 17 : kind === 'amp' ? 21 : 18, h = kind === 'pa' ? 33 : kind === 'amp' ? 23 : 12;
  const x = 6, y = 45 - h;
  p.rect(x, y, w, h, C.outline); p.rect(x + 1, y + 1, w - 2, h - 2, C.ink);
  p.rect(x + w - 5, y + 2, 4, h - 4, C.black); p.rect(x + 2, y + 2, w - 8, h - 4, hex('#45434c'));
  for (let yy = y + 4; yy < y + h - 2; yy += 3) for (let xx = x + 3; xx < x + w - 6; xx += 2) p.set(xx, yy, C.edge);
  oval(p, x + 7, y + h - 9, 5, 6, C.black, C.edge); oval(p, x + 7, y + h - 9, 2, 2, C.ink);
  if (kind === 'pa') { oval(p, x + 7, y + 8, 4, 3, C.black, C.edge); p.rect(x + w - 4, y + 6, 2, 6, C.edge); }
  if (kind === 'amp') { p.rect(x + 2, y + 2, w - 7, 3, C.goldDark); for (let n = 0; n < 4; n++) p.set(x + 4 + n * 3, y + 3, C.cream); }
  p.set(x + 2, y + 1, C.silver); p.set(x + 2, y + h - 2, C.silver); p.set(x + w - 2, y + h - 2, C.silver);
  p.rect(x + 3, y + h, 4, 2, C.black); p.rect(x + w - 6, y + h, 4, 2, C.black);
  p.set(x + w - 3, y + 3, C.red);
  return { canvas: p.canvas(), ax: 16, ay: 47 };
}

export function bandMarquee(): BandArt {
  const p = new Pix(94, 36);
  p.rect(12, 20, 3, 14, C.black); p.rect(78, 20, 3, 14, C.black); p.rect(9, 33, 9, 2, C.edge); p.rect(75, 33, 9, 2, C.edge);
  p.rect(1, 1, 92, 25, C.outline); p.rect(2, 2, 90, 23, C.goldDark); p.rect(3, 3, 88, 21, C.cream); p.rect(4, 4, 86, 19, hex('#283a3a'));
  p.rect(5, 5, 84, 1, C.teal); p.rect(5, 22, 84, 1, C.teal);
  // Little orange with a leaf makes the band's sign recognizable without extra text.
  oval(p, 14, 14, 6, 6, hex('#e79c45'), C.goldDark); p.set(12, 11, C.cream); p.line(14, 8, 17, 6, C.teal); p.line(16, 7, 20, 8, C.teal);
  drawText(p, '果子乐队', 55, 14, C.cream, C.black);
  for (const x of [3, 90]) for (const y of [3, 23]) p.set(x, y, C.silver);
  return { canvas: p.canvas(), ax: 47, ay: 35 };
}

export function bandLight(): BandArt {
  const p = new Pix(28, 26);
  p.rect(10, 17, 11, 5, C.black); p.rect(11, 18, 9, 2, C.edge); p.line(15, 18, 17, 12, C.silver);
  p.rect(8, 7, 12, 9, C.outline); p.rect(10, 8, 9, 6, C.edge); p.rect(19, 9, 3, 6, C.black);
  oval(p, 8, 11, 4, 6, C.gold, C.outline); oval(p, 7, 10, 2, 4, C.cream); p.set(17, 8, C.silver);
  return { canvas: p.canvas(), ax: 15, ay: 23 };
}

export function bandLightPool(): BandArt {
  const p = new Pix(100, 60);
  // Low alpha is applied by the scene; dithered perimeter stays consistent with pixel art.
  for (let y = 0; y < 60; y++) for (let x = 0; x < 100; x++) {
    const d = ((x - 45) / 45) ** 2 + ((y - 30) / 27) ** 2;
    if (d > 1 || d > .8 && (x + y) % 2) continue;
    p.set(x, y, d < .4 ? C.cream : C.gold);
  }
  return { canvas: p.canvas(), ax: 100, ay: 30 };
}

export function bandFloor(): BandArt {
  const p = new Pix(150, 220);
  // Rubber cable runs stay on the back/right of the performing area.
  cable(p, [[82, 54], [78, 63], [62, 66], [57, 73], [102, 73], [121, 62], [121, 43]]);
  cable(p, [[24, 113], [30, 120], [94, 122], [127, 145]]);
  cable(p, [[77, 168], [74, 178], [59, 183], [96, 190], [127, 174], [127, 145]]);
  cable(p, [[129, 190], [133, 196], [136, 190], [136, 145], [127, 145]]);
  for (const [x, y] of [[104, 72], [121, 58], [94, 122], [96, 190]]) { p.rect(x - 2, y, 5, 2, C.goldDark); p.rect(x - 1, y, 3, 1, C.cream); }
  // Two labelled pedalboards with jack plugs and three coloured switches.
  for (const y of [70, 180]) {
    p.rect(50, y, 15, 7, C.black); p.rect(51, y + 1, 13, 5, C.edge);
    for (const [x, c] of [[52, C.red], [56, C.teal], [60, C.gold]] as [number, RGB][]) { p.rect(x, y + 2, 3, 3, c); p.set(x + 1, y + 2, C.cream); }
  }
  return { canvas: p.canvas(), ax: 150, ay: 110 };
}
