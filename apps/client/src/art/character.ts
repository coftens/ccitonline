/**
 * Student sprite sheet, Stardew-style: 16×28 px frames with dark outlines, 4 directions × 4 walk frames
 * (idle, left step, idle, right step). NPCs use the one template below with swapped colours; players wear
 * one of the drawn looks in art/avatars.ts. Both go through the same Figure → frames code.
 */
import { hex, type RGB } from './noise';

export const CHAR_W = 16;
export const CHAR_H = 28;
export const DIRS = ['down', 'left', 'right', 'up'] as const;
export type Dir = (typeof DIRS)[number];

export interface Look {
  hair: string;
  shirt: string;
  pants: string;
  accent: string;
  bag: string;
  skin: string;
}

export const DEFAULT_LOOK: Look = {
  hair: '#4b3226', shirt: '#f4f0e6', pants: '#3d4b6e', accent: '#ea6a2a', bag: '#3f7fb5', skin: '#f3c8a2',
};

const HAIRS = ['#2b211c', '#4b3226', '#6b4a2e', '#1f1f24', '#8a5a36', '#3a2a22', '#5a3a2a'];
const SHIRTS = ['#f4f0e6', '#e8504a', '#3f7fb5', '#58a65c', '#f2c14e', '#8e6cc8', '#ef8fb0', '#2f3238', '#5fb3b3', '#e9894a'];
const PANTS = ['#3d4b6e', '#2f3238', '#6b5a4a', '#4a6b8a', '#7b8794', '#2e4a3a'];
const ACCENTS = ['#ea6a2a', '#f2c14e', '#ffffff', '#3f7fb5', '#d9534a', '#58a65c'];
const BAGS = ['#3f7fb5', '#2f3238', '#d9534a', '#58a65c', '#8e6cc8', '#e7a33c'];
const SKINS = ['#f3c8a2', '#eab88e', '#f6d3b3', '#d9a47a'];

/** Appearance from a seed (0 = the default uniform look), so every client draws a player the same way. */
export function lookFromSeed(seed: number): Look {
  if (!seed) return DEFAULT_LOOK;
  let h = seed >>> 0;
  const pick = <T,>(a: T[]) => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    return a[h % a.length];
  };
  return { hair: pick(HAIRS), shirt: pick(SHIRTS), pants: pick(PANTS), accent: pick(ACCENTS), bag: pick(BAGS), skin: pick(SKINS) };
}

/** Work clothes for NPCs: colours override the look; hats replace the top rows of the head. */
export interface Outfit {
  hat?: 'cap' | 'chef' | 'helmet';
  hatColor?: string;
  /** cap badge / helmet stripe */
  badge?: string;
  shirt?: string;
  pants?: string;
  accent?: string;
  /** false: no backpack */
  bag?: boolean;
}

export const OUTFITS: Record<string, Outfit> = {
  guard: { hat: 'cap', hatColor: '#2a3d66', badge: '#e3c35a', shirt: '#34507f', pants: '#24304a', accent: '#e3c35a', bag: false },
  cleaner: { hat: 'cap', hatColor: '#3f6fb5', badge: '#f4e04a', shirt: '#ea7a2c', pants: '#3d4b6e', accent: '#f4e04a', bag: false },
  chef: { hat: 'chef', hatColor: '#fbfbf6', shirt: '#f4f4ee', pants: '#40403e', accent: '#d6d6cc', bag: false },
  courier: { hat: 'helmet', hatColor: '#f2c14e', badge: '#2f3238', shirt: '#f0c43c', pants: '#2f3238', accent: '#2f3238', bag: false },
  warden: { shirt: '#b05a6e', pants: '#4a4040', accent: '#f2e6d0', bag: false },
  teacher: { bag: false },
};

// c/C hat (+shade) · y badge · v visor · d helmet stripe; rows 0–3 of the front / back / side views
const HATS: Record<NonNullable<Outfit['hat']>, [string[], string[], string[]]> = {
  cap: [
    ['....oooooooo....', '...occcyyccco...', '...occcccccco...', '..ovvvvvvvvvvo..'],
    ['....oooooooo....', '...occcccccco...', '...occcCCccco...', '...oCCCCCCCCo...'],
    ['.....oooooo.....', '....occcccccco..', '...occcccccccco.', '.ovvvvCCCCCCCo..'],
  ],
  chef: [
    ['...oooooooooo...', '..occcccccccco..', '..occCccccCcco..', '...oCCCCCCCCo...'],
    ['...oooooooooo...', '..occcccccccco..', '..occCccccCcco..', '...oCCCCCCCCo...'],
    ['....oooooooo....', '...occcccccco...', '..occcCccccCco..', '...oCCCCCCCCo...'],
  ],
  helmet: [
    ['....oooooooo....', '...occcddccco...', '..occcddddccco..', '..oCCCCCCCCCCo..'],
    ['....oooooooo....', '...occcddccco...', '..occcddddccco..', '..oCCCCCCCCCCo..'],
    ['.....oooooo.....', '....occcddcco...', '...occccddccco..', '..oCCCCCCCCCCo..'],
  ],
};

function hatted(rows: string[], view: 0 | 1 | 2, hat?: Outfit['hat']): string[] {
  if (!hat) return rows;
  return [...HATS[hat][view], ...rows.slice(4)];
}

/**
 * A character to animate: the three standing views (16 × 28 letter grids; the side view faces left) and the
 * letters the derived frames need. Every other frame (walk, wave, sit, ride) is made from these.
 */
export interface Figure {
  front: string[];
  back: string[];
  side: string[];
  /** first row that lifts with a stepping leg (hems above it stay put) */
  legTop: number;
  /** columns of the left / right leg, outlines included */
  steps: [[number, number], [number, number]];
  /** waving: the column of the arm on the image's right and the rows [from, to] it hangs over */
  arm: [number, number, number];
  /** raised / reaching arm and the hand at its end */
  sleeve: string;
  hand: string;
  /** painted over the hanging hand of the side view when the rider reaches for the bars */
  torso: string;
  /** sitting lap, knees and pedalling legs: [colour, shade] */
  thigh: [string, string];
  knee: [string, string];
  shin: [string, string];
  shoe: string;
  /** what the rider stamp uses instead of the standing views (held things put away) */
  ride?: { front?: string[]; back?: string[]; side?: string[] };
  /** letters drawn without an outline (thin things: tassels, cords) */
  bare?: string;
}

function templateFigure(hat?: Outfit['hat']): Figure {
  return {
    front: hatted(FRONT, 0, hat), back: hatted(BACK, 1, hat), side: hatted(SIDE, 2, hat),
    legTop: 20, steps: [[3, 7], [8, 12]], arm: [13, 13, 18], sleeve: 'w', hand: 's', torso: 'w',
    thigh: ['p', 'P'], knee: ['p', 'P'], shin: ['p', 'P'], shoe: 'b',
  };
}

/** Extra frames after the 16 walk frames: two waving frames, then sitting (facing us, and from behind). */
export const WAVE_FRAMES = [16, 17];
export const SIT_FRAME = 18;
export const SIT_BACK_FRAME = 19;
export const SIT_LEFT_FRAME = 20;
export const SIT_RIGHT_FRAME = 21;
export const SHEET_FRAMES = 22;

// '.' clear · o outline · h/H hair (+light) · s/S skin (+shade) · e eye · m mouth · w/W shirt (+shade)
// a accent (collar / strap) · p/P trousers (+shade) · b shoes · k/K backpack (+shade)
const FRONT = [
  '................',
  '....oooooooo....',
  '...ohhhHHhhho...',
  '...ohHhhhhhho...',
  '...ohhhhhhhho...',
  '...ohssssssho...',
  '...osssssssso...',
  '...osesssseso...',
  '...osssssssso...',
  '...oSssmmssSo...',
  '....oSSSSSSo....',
  '....oawsswao....',
  '..oowwwaawwwoo..',
  '.owwwwwaawwwwwo.',
  '.owWwwwaawwwWwo.',
  '.owWwwwaawwwWwo.',
  '.oswWwwwwwwWwso.',
  '.osWwwwwwwwwWso.',
  '.oSoWWWWWWWWoSo.',
  '...oppppppppo...',
  '...opppPPpppo...',
  '...oppPooPppo...',
  '...opppoopppo...',
  '...oPppooppPo...',
  '...oPppooppPo...',
  '...obbboobbbo...',
  '..oobbbooobbboo.',
  '................',
];

const BACK = [
  '................',
  '....oooooooo....',
  '...ohhhHHhhho...',
  '...ohHhhhhhho...',
  '...ohhhhhhhho...',
  '...ohhhHhhhho...',
  '...ohhhhhhhho...',
  '...ohhhhhhhho...',
  '...ohHhhhhhho...',
  '...oShhhhhhSo...',
  '....oSSSSSSo....',
  '....owsssswo....',
  '..oowaKkkKawoo..',
  '.owwwaKkkkKawwo.',
  '.owWwakkkkkawWo.',
  '.owWwKkkkkkKwWo.',
  '.oswWKkkkkkKWso.',
  '.osWwKKKKKKKWso.',
  '.oSoWWWWWWWWoSo.',
  '...oppppppppo...',
  '...opppPPpppo...',
  '...oppPooPppo...',
  '...opppoopppo...',
  '...oPppooppPo...',
  '...oPppooppPo...',
  '...obbboobbbo...',
  '..oobbbooobbboo.',
  '................',
];

const SIDE = [
  '................',
  '.....oooooo.....',
  '....ohhhHHho....',
  '...ohhhHhhhho...',
  '...ohhhhhhhho...',
  '...osshhhhhho...',
  '..osssshhhhho...',
  '..oesssshhhho...',
  '..osssssshhho...',
  '...osmsssssho...',
  '....oSSSSSSo....',
  '.....osswao.....',
  '....owwwwwakko..',
  '...owwwwwwakKo..',
  '...owwwsswwkKo..',
  '...owwwsswwkKo..',
  '...owwWsswWkKo..',
  '...owwWSSwWKKo..',
  '....oWWWWWWoo...',
  '....oppppppo....',
  '....oppppppo....',
  '....opppPppo....',
  '....oppoPppo....',
  '....oPpooPpo....',
  '....oPpooPpo....',
  '...obbboobbbo...',
  '...oooo..oooo...',
  '................',
];

function palette(look: Look, outfit: Outfit = {}): Record<string, RGB | null> {
  const dk = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
  const hair = hex(look.hair), skin = hex(look.skin);
  const shirt = hex(outfit.shirt ?? look.shirt), pants = hex(outfit.pants ?? look.pants);
  // no backpack: the bag pixels become shirt
  const bag = outfit.bag === false ? shirt : hex(look.bag);
  const hat = hex(outfit.hatColor ?? '#ffffff');
  return {
    c: hat, C: dk(hat, 0.82), y: hex(outfit.badge ?? '#e3c35a'), v: dk(hat, 0.6), d: hex(outfit.badge ?? '#2f3238'),
    '.': null, o: hex('#2b1d1a'),
    h: hair, H: [Math.min(255, hair[0] * 1.45 + 12), Math.min(255, hair[1] * 1.45 + 10), Math.min(255, hair[2] * 1.4 + 8)],
    s: skin, S: dk(skin, 0.86), e: hex('#2a2030'), m: hex('#c4766a'),
    w: shirt, W: dk(shirt, 0.84), a: hex(outfit.accent ?? look.accent), p: pants, P: dk(pants, 0.75), b: hex('#4a3428'),
    k: bag, K: dk(bag, outfit.bag === false ? 0.84 : 0.75),
  };
}

const BLANK = '................';

/** Shift the pixels of one leg (columns c0..c1, rows top..26) up by one row: the "step" pose. */
function step(rows: string[], top: number, [c0, c1]: [number, number]): string[] {
  const g = rows.map((r) => r.padEnd(CHAR_W, '.').slice(0, CHAR_W).split(''));
  for (let y = top; y <= 26; y++) for (let x = c0; x <= c1; x++) g[y][x] = g[y + 1]?.[x] ?? '.';
  for (let x = c0; x <= c1; x++) g[27][x] = '.';
  return g.map((r) => r.join(''));
}

function bob(rows: string[]): string[] {
  // whole body one pixel lower (squash on the contact frame)
  return [BLANK, ...rows.slice(0, rows.length - 1)];
}

const mirror = (rows: string[]) => rows.map((r) => r.padEnd(CHAR_W, '.').slice(0, CHAR_W).split('').reverse().join(''));

function frames(fig: Figure, dir: Dir): string[][] {
  const base = dir === 'down' ? fig.front : dir === 'up' ? fig.back : fig.side;
  const b = dir === 'right' ? mirror(base) : base;
  return [b, bob(step(b, fig.legTop, fig.steps[0])), b, bob(step(b, fig.legTop, fig.steps[1]))];
}

/** Facing the viewer with the arm on the image's right raised (two heights, for a waving loop). */
function wave(fig: Figure, high: boolean): string[] {
  const g = fig.front.map((r) => r.padEnd(CHAR_W, '.').split(''));
  const [col, r0, r1] = fig.arm;
  // take the hanging arm off the torso side, then draw it up beside the head
  for (let y = r0 - 1; y <= r1; y++) for (let x = col + 1; x < CHAR_W; x++) g[y][x] = '.';
  for (let y = r0; y <= r1; y++) g[y][col] = 'o';
  const top = high ? 4 : 6;
  for (let y = top; y < r0; y++) {
    g[y][col] = y < top + 2 ? fig.hand : fig.sleeve;
    if (g[y][col - 1] === '.') g[y][col - 1] = 'o';
    g[y][col + 1] = 'o';
  }
  g[top - 1][col] = 'o';
  return g.map((r) => r.join(''));
}

/** Sitting: body lowered 6 px, legs folded forward. */
function sit(fig: Figure): string[] {
  const [t] = fig.thigh, [k, K] = fig.knee, b = fig.shoe.repeat(3);
  return [
    ...Array(6).fill(BLANK), ...fig.front.slice(0, 19),
    `...o${t.repeat(8)}o...`,
    `..o${K}${k.repeat(8)}${K}o..`,
    `..o${b}o..o${b}o..`,
  ];
}

/** Sitting seen from behind (at a desk, facing the board): body lowered 6 px, the seat under it, legs out of sight. */
function sitBack(fig: Figure): string[] {
  const [t, T] = fig.thigh;
  return [
    ...Array(6).fill(BLANK), ...fig.back.slice(0, 19),
    `...o${t.repeat(8)}o...`,
    `...o${T.repeat(8)}o...`,
    '....oooooooo....',
  ];
}

/** A figure's sheet as letter frames: 4×4 walk (down 0–3, left 4–7, right 8–11, up 12–15), wave ×2, sit, sit from behind. */
export function figureFrames(fig: Figure): string[][] {
  const side=sitSide(fig);
  return [...DIRS.flatMap((d) => frames(fig, d)), wave(fig, true), wave(fig, false), sit(fig), sitBack(fig),side,side.map(row=>[...row].reverse().join(''))];
}

/** Side sitting: preserve the look, lower the torso, fold knees west toward the desk. */
function sitSide(fig: Figure): string[] {
  const rows=Array.from({length:CHAR_H},()=>Array(CHAR_W).fill('.'));
  for(let y=0;y<19;y++)for(let x=0;x<CHAR_W;x++)rows[y+4][x]=fig.side[y][x]??'.';
  const put=(x:number,y:number,c:string)=>{if(x>=0&&x<CHAR_W&&y>=0&&y<CHAR_H)rows[y][x]=c;};
  for(let x=2;x<=10;x++){put(x,22,'o');put(x,23,fig.thigh[0]);put(x,24,fig.thigh[1]);}
  for(let y=24;y<27;y++){put(2,y,'o');put(3,y,fig.shin[0]);put(4,y,fig.shin[1]);put(5,y,'o');}
  for(let x=1;x<6;x++)put(x,27,fig.shoe);
  for(let x=3;x<=7;x++){put(x,19,fig.sleeve);put(x,20,fig.hand);}
  return rows.map(row=>row.join(''));
}

/** Letter frames of w × h side by side on one canvas. */
export function paintFrames(list: string[][], w: number, h: number, pal: Record<string, RGB | null>): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w * list.length;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(cv.width, cv.height);
  list.forEach((rows, k) => rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const c = pal[row[x] ?? '.'];
      if (!c) continue;
      const i = (y * cv.width + k * w + x) * 4;
      img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
    }
  }));
  ctx.putImageData(img, 0, 0);
  return cv;
}

export function buildCharacterSheet(look: Look = DEFAULT_LOOK, outfit: Outfit = {}): HTMLCanvasElement {
  return paintFrames(figureFrames(templateFigure(outfit.hat)), CHAR_W, CHAR_H, palette(look, outfit));
}

export const frameIndex = (dir: Dir, f: number) => DIRS.indexOf(dir) * 4 + (f & 3);

// ------------------------------------------------------------------------------------------------ riding

/** Rider-on-a-shared-bike frames: 32 × 34 px, down / left / right / up × two pedal phases (origin: bottom centre). */
export const RIDE_W = 32;
export const RIDE_H = 34;
export const RIDE_FRAMES = 8;
export const BIKE_COLORS = ['#d9534a', '#3d7cc4', '#3a3f48', '#e7b93c'];
export const rideFrame = (dir: number, phase: number) => (dir & 3) * 2 + (phase & 1);

/** Bike letters on top of a rider palette (a figure must not use them): T tyre · R rim / spokes · F frame (+f shade)
 *  · Q saddle / grips · G grey metal (basket, bars) · L rear reflector · Z front lamp */
export const BIKE_LETTERS = 'TRFfQGLZ';
export function bikePalette(bike: number): Record<string, RGB> {
  const f = hex(BIKE_COLORS[bike % BIKE_COLORS.length]);
  return {
    T: hex('#2a2a2e'), R: hex('#a9b1ba'), F: f, f: [f[0] * 0.72, f[1] * 0.72, f[2] * 0.72], Q: hex('#3a2a22'),
    G: hex('#7d838c'), L: hex('#e0473a'), Z: hex('#fff2b0'),
  };
}

function rideRows(fig: Figure, dir: Dir, phase: number): string[] {
  const g: string[][] = Array.from({ length: RIDE_H }, () => Array<string>(RIDE_W).fill('.'));
  const put = (x: number, y: number, c: string) => {
    x = Math.round(x); y = Math.round(y);
    if (x >= 0 && y >= 0 && x < RIDE_W && y < RIDE_H) g[y][x] = c;
  };
  const line = (x0: number, y0: number, x1: number, y1: number, c: string, w = 1) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      for (let k = 0; k < w; k++) put(x + (steep ? k : 0), y + (steep ? 0 : k), c);
    }
  };
  const stamp = (rows: string[], ox: number, oy: number, r0: number, r1: number, shift?: (r: number) => number) => {
    for (let r = r0; r <= r1; r++) for (let x = 0; x < rows[r].length; x++) {
      const c = rows[r][x];
      if (c !== '.') put(ox + x + (shift ? shift(r) : 0), oy + r, c);
    }
  };
  const wheel = (cx: number, cy: number, rx: number, ry: number) => {
    for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
      const q = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (q > 0.8 && q <= 1.05) put(x, y, 'T');
      else if (q > 0.62 && q <= 0.8 && rx > 2) put(x, y, 'R');
    }
  };
  const [thigh, Thigh] = fig.thigh, [shin, Shin] = fig.shin;
  if (dir === 'left' || dir === 'right') {
    // drawn facing left, mirrored for right; legs: hip → knee → pedal, the far one a phase apart
    const A = [[17, 18], [13, 23], [12, 29]], B = [[17, 18], [12, 21], [17, 25]];
    const [near, far] = phase === 0 ? [A, B] : [B, A];
    const leg = (pts: number[][], t: string, s: string) => {
      line(pts[0][0], pts[0][1], pts[1][0], pts[1][1], t, 2);
      line(pts[1][0], pts[1][1], pts[2][0], pts[2][1] - 1, s, 2);
      for (let k = -1; k <= 1; k++) { put(pts[2][0] + k, pts[2][1], fig.shoe); put(pts[2][0] + k - 1, pts[2][1] + 1, fig.shoe); }
    };
    leg(far, Thigh, Shin);
    // wheels, rear fender, step-through frame, chain guard, saddle, bars, front basket and lamp
    wheel(6, 27, 5.6, 5.6); wheel(25, 27, 5.6, 5.6);
    put(6, 27, 'G'); put(25, 27, 'G');
    for (let a = -165; a <= -20; a += 6) put(25 + Math.cos((a * Math.PI) / 180) * 6.6, 27 + Math.sin((a * Math.PI) / 180) * 6.6, 'F');
    line(9, 19, 15, 27, 'F', 2);      // down tube
    line(15, 27, 18, 19, 'F', 1);     // seat tube
    line(15, 27, 25, 27, 'f', 1);     // chain stay
    line(15, 26, 22, 26, 'f', 1);     // chain guard
    line(18, 20, 25, 27, 'f', 1);     // seat stay
    line(9, 18, 6, 27, 'G', 1);       // fork
    line(9, 18, 9, 15, 'G', 1);       // stem
    line(8, 15, 12, 15, 'G', 1); put(12, 15, 'Q'); put(13, 15, 'Q');
    for (let x = 16; x <= 21; x++) put(x, 18, 'Q');
    for (let y = 14; y <= 19; y++) for (let x = 2; x <= 8; x++) {
      put(x, y, y === 14 || y === 19 || x === 2 || x === 8 ? 'G' : (x + y) % 2 ? 'G' : '.');
    }
    put(1, 16, 'Z'); put(1, 17, 'Z');
    put(31, 22, 'L');
    // the rider: head and body from the side view, sitting on the saddle, leaning to the bars
    const body = (fig.ride?.side ?? fig.side).map((r) => r.padEnd(CHAR_W, '.').split(''));
    for (let r = 12; r <= 18; r++) for (let x = 4; x <= 11; x++) if ('sS'.includes(body[r][x])) body[r][x] = fig.torso;
    stamp(body.map((r) => r.join('')), 10, -1, 1, 18, (r) => (r <= 10 ? -1 : 0));
    line(16, 12, 12, 15, fig.sleeve, 2);     // arm to the grip
    put(11, 15, fig.hand); put(12, 15, fig.hand);
    leg(near, thigh, shin);
  } else {
    const front = dir === 'down';
    const pl = phase === 0 ? 26 : 29, pr = phase === 0 ? 29 : 26;   // pedal rows of the left / right foot
    const legs = () => {
      for (const [x0, py] of [[11, pl], [18, pr]] as const) {
        for (let y = 19; y < py; y++) for (let k = 0; k < 3; k++) put(x0 + k, y, y < 22 ? thigh : k > 0 ? shin : Shin);
        for (let k = -1; k < 4; k++) put(x0 + k, py, fig.shoe);
        for (let k = 0; k < 3; k++) put(x0 + k, py + 1, fig.shoe);
      }
    };
    if (!front) {
      // from behind: the rider hides the bars, the rear wheel and its fender + reflector stick out below
      legs();
      wheel(15.5, 27, 1.6, 5.6);
      for (let y = 20; y <= 24; y++) for (let x = 14; x <= 17; x++) put(x, y, y === 20 ? 'f' : 'F');
      put(15, 22, 'L'); put(16, 22, 'L');
      for (const x of [6, 7, 24, 25]) put(x, 15, 'Q');
      line(8, 15, 23, 15, 'G', 1);
      stamp(fig.ride?.back ?? fig.back, 8, 0, 1, 18);
    } else {
      stamp(fig.ride?.front ?? fig.front, 8, 0, 1, 18);
      legs();
      wheel(15.5, 27, 1.6, 5.6);
      // basket, bars and grips in front of the rider's lap, lamp on the basket
      for (let y = 19; y <= 23; y++) for (let x = 11; x <= 20; x++) {
        put(x, y, y === 19 || y === 23 || x === 11 || x === 20 ? 'G' : (x + y) % 2 ? 'G' : 'f');
      }
      put(15, 21, 'Z'); put(16, 21, 'Z');
      line(8, 17, 23, 17, 'G', 1);
      for (const x of [6, 7, 24, 25]) put(x, 17, 'Q');
      put(8, 16, fig.hand); put(23, 16, fig.hand);
    }
  }
  // outline pass: everything but the tyres (drawn with their own dark rubber) and the figure's bare letters
  const skip = new Set(['.', 'o', 'T', 'R', ...(fig.bare ?? '')]);
  const out = g.map((r) => [...r]);
  for (let y = 0; y < RIDE_H; y++) for (let x = 0; x < RIDE_W; x++) {
    if (g[y][x] !== '.') continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !skip.has(g[y + dy]?.[x + dx] ?? '.'))) out[y][x] = 'o';
  }
  const rows = out.map((r) => r.join(''));
  return dir === 'right' ? rows.map((r) => r.split('').reverse().join('')) : rows;
}

/** A figure on a bike as letter frames, in rideFrame() order. */
export function rideFigureFrames(fig: Figure): string[][] {
  return DIRS.flatMap((d) => [0, 1].map((ph) => rideRows(fig, d, ph)));
}

/** The ride sheet for a look on a bike of the given colour variant. */
export function buildRideSheet(look: Look = DEFAULT_LOOK, bike = 0, outfit: Outfit = {}): HTMLCanvasElement {
  return paintFrames(rideFigureFrames(templateFigure(outfit.hat)), RIDE_W, RIDE_H, { ...palette(look, outfit), ...bikePalette(bike) });
}
