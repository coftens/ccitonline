/**
 * Player looks (形象): 20 characters drawn on the NPC template's 16 × 28 grid (front, back and a left-facing
 * side view each) and animated by the shared Figure code in art/character.ts: walk, wave, sit, ride.
 * A look number packs avatar × colourway × skin tone (lookOf / avatarOf); any other number still lands on
 * one of them, so the random seeds saved before looks existed keep working.
 */
import {
  BIKE_LETTERS, CHAR_H, CHAR_W, RIDE_H, RIDE_W, bikePalette, figureFrames, paintFrames, rideFigureFrames, type Figure,
} from './character';
import { hex, type RGB } from './noise';

export const SKIN_TONES = ['#f6d3b3', '#f1c6a0', '#e2ad86', '#c48c63'];
export const COLORWAYS = 3;

export interface AvatarDesign {
  id: string;
  name: string;
  /** one line for the wardrobe */
  desc: string;
  /** letter → '#rrggbb', or made from another letter: 'w*0.8' darker · 'w+0.3' toward white · 'w~#rrggbb~0.4' mixed */
  pal: Record<string, string>;
  /** the second and third colourways: letters to recolour */
  alts: [Record<string, string>, Record<string, string>];
  front: string[];
  back: string[];
  side: string[];
  fig?: Partial<Omit<Figure, 'front' | 'back' | 'side'>>;
}

// every look: '.' clear · o outline · e eye · m mouth · s/S skin (+shade; the tone is picked separately) · r blush
const SHARED: Record<string, string> = { o: '#2b1d1a', e: '#2a2030', m: '#c4766a', S: 's*0.86', r: 's~#e8786c~0.45' };

// rows 19–27, front / back: trousers and shoes with the toes turned out
const TROUSERS = [
  '...oppppppppo...',
  '...opppPPpppo...',
  '...oppPooPppo...',
  '...opppoopppo...',
  '...oPppooppPo...',
  '...oPppooppPo...',
  '...obbboobbbo...',
  '..oBBBBooBBBBo..',
  '................',
];
// rows 19–27, side
const TROUSERS_SIDE = [
  '....oppppppo....',
  '....oppppppo....',
  '....opppPppo....',
  '....oppoPppo....',
  '....oPpooPpo....',
  '....oPpooPpo....',
  '...obbboobbbo...',
  '...oBBBooBBBo...',
  '................',
];

export const AVATARS: AvatarDesign[] = [
  {
    id: 'fresher', name: '新生报到', desc: '白T、牛仔裤、双肩包，九月第一天的样子',
    pal: {
      h: '#2a2426', H: '#4e4654', w: '#f4f1ea', W: 'w*0.86', a: '#ea6a2a', k: '#2f4a7a', K: 'k*0.72',
      p: '#4d6d9c', P: 'p*0.76', b: '#f4f4f0', B: '#b9b5ad',
    },
    alts: [{ w: '#cfd8df', a: '#2f4a7a', k: '#b8423a' }, { w: '#f2c14e', a: '#ffffff', k: '#3d6e4a' }],
    front: [
      '................',
      '....oooooooo....',
      '...ohhHHhhhho...',
      '...ohHhhhhhho...',
      '...ohhhhhhhho...',
      '...ohhhhhhhho...',
      '...ohsshhssho...',
      '...osesssseso...',
      '...osesssseso...',
      '...oSssmmssSo...',
      '....oSSSSSSo....',
      '....okwsswko....',
      '..oowkwwwwkwoo..',
      '.owwwkwwwwkwwwo.',
      '.owWwkwaawkwWwo.',
      '.owWwKwaawKwWwo.',
      '.oswWwwwwwwWwso.',
      '.osWwwwwwwwwWso.',
      '.oSoWWWWWWWWoSo.',
      ...TROUSERS,
    ],
    back: [
      '................',
      '....oooooooo....',
      '...ohhHHhhhho...',
      '...ohHhhhhhho...',
      '...ohhhhhhhho...',
      '...ohhhHhhhho...',
      '...ohhhhhhhho...',
      '...ohhhhhhhho...',
      '...ohhhhhhhho...',
      '...oShhhhhhSo...',
      '....oSSSSSSo....',
      '....owsssswo....',
      '..oowokkkkowoo..',
      '.owwokkkkkkowwo.',
      '.owWokkkkkkowWo.',
      '.owWokKKKKkowWo.',
      '.oswokKkkKkowso.',
      '.osWokKKKKkoWso.',
      '.oSoWooooooWoSo.',
      ...TROUSERS,
    ],
    side: [
      '................',
      '.....oooooo.....',
      '....ohhhHHho....',
      '...ohhhHhhhho...',
      '...ohhhhhhhho...',
      '...ohhhhhhhho...',
      '..ohssshhhhho...',
      '..osesshhhhho...',
      '..osesssshhho...',
      '...osmsssssho...',
      '....oSSSSSSo....',
      '.....osswko.....',
      '....owwwwwokkko.',
      '...owwwwwwokkKo.',
      '...owwwsswokkKo.',
      '...owwwsswokkKo.',
      '...owwWsswokkKo.',
      '...owwWSSwoKKKo.',
      '....oWWWWWooooo.',
      ...TROUSERS_SIDE,
    ],
  },
  {
    id: 'recruit', name: '军训', desc: '迷彩服、迷彩帽，马尾从帽子后面翘出来',
    pal: {
      w: '#7b8a4e', W: 'w*0.8', v: '#46512c', u: '#a9ab6e', a: '#5b6538', c: '#c84a3c',
      h: '#2a2224', H: '#4a3f46', y: '#3b3324', Y: '#d8c06a', b: '#2f2a28', B: '#4a4440',
    },
    alts: [
      { w: '#a8936a', v: '#6e5a3c', u: '#cdbb8e', a: '#87734f' },
      { w: '#5f7a8c', v: '#34485a', u: '#93aab6', a: '#4b6272' },
    ],
    front: [
      '....oooooooo....',
      '...owwvvwwuwo...',
      '...owvvwwuuwo...',
      '...owwwwwwwwo...',
      '..oaaaaaaaaaao..',
      '...ohhhhhhhho...',
      '...ohsshhssho...',
      '...osesssseso...',
      '...osesssseso...',
      '...oSrsmmsrSo...',
      '....oSSSSSSo....',
      '....oawsswao....',
      '..oowvwaawuwoo..',
      '.owwwvwaawuuwwo.',
      '.owWwwwaawwwWwo.',
      '.owvvwwaawwvWwo.',
      '.oswWuwwwvwWwso.',
      '.osWwuwwwvvwWso.',
      '.oSoyyyYYyyyoSo.',
      '...owwvwwwuwo...',
      '...ovvwWWwuuo...',
      '...owwWooWwwo...',
      '...ouwwoowvwo...',
      '...oWuwoowvWo...',
      '...oWwwoowwWo...',
      '...obbboobbbo...',
      '..oBBBBooBBBBo..',
      '................',
    ],
    back: [
      '....oooooooo....',
      '...owwvvwwuwo...',
      '...owuwwvvwwo...',
      '...owwwwwwwwo...',
      '...oaaaaaaaao...',
      '...ohhhcchhho...',
      '...ohhoHhohho...',
      '...ohhoHhohho...',
      '...ohhohhohho...',
      '...oShohhohSo...',
      '....oSohhoSo....',
      '....owohhowo....',
      '..oowwwoowwwoo..',
      '.owwwvwwwwuuwwo.',
      '.owWwvvwwwwuWwo.',
      '.owWwwwwvwwwWwo.',
      '.oswWuwwvvwWwso.',
      '.osWwuuwwwwwWso.',
      '.oSoyyyyyyyyoSo.',
      '...owwvwwwuwo...',
      '...ovvwWWwuuo...',
      '...owwWooWwwo...',
      '...ouwwoowvwo...',
      '...oWuwoowvWo...',
      '...oWwwoowwWo...',
      '...obbboobbbo...',
      '..oBBBBooBBBBo..',
      '................',
    ],
    side: [
      '.....oooooo.....',
      '....owwvwuwo....',
      '...owvwwwuwwo...',
      '...owwwwwwwwo...',
      '.oaaaawwwwwwo...',
      '...ohhhhhhhhoo..',
      '..ohssshhhhhcco.',
      '..osesshhhhhohho',
      '..osesssshhhoHho',
      '...osmsssshhoho.',
      '....oSSSSSSo.o..',
      '.....osswao.....',
      '....owwvwwwao...',
      '...owvvwwuwwo...',
      '...owwwsswuwo...',
      '...owuwsswwwo...',
      '...owwWsswvWo...',
      '...owwWSSwvWo...',
      '....oyyyyyyo....',
      '....owwvwwuo....',
      '....ovwwwuuo....',
      '....owwwWwwo....',
      '....owwoWwvo....',
      '....oWuooWwo....',
      '....oWwooWwo....',
      '...obbboobbbo...',
      '...oBBBooBBBo...',
      '................',
    ],
    fig: { thigh: ['w', 'W'], knee: ['w', 'W'], shin: ['w', 'W'] },
  },
];

// The first two designs above are hand-drawn anchors. The remaining looks use the same 16×28 pixel
// language with deliberately different silhouettes, hair shapes and clothing blocks. Keeping the small
// transforms here makes it possible to tune all 18 variants without duplicating hundreds of grid rows.
type GeneratedSpec = {
  id: string; name: string; desc: string; w: string; a: string; p: string; k: string;
  hair: 'short' | 'long' | 'afro' | 'bun' | 'ponytail' | 'beanie';
  body: 'coat' | 'dress' | 'robe' | 'shorts' | 'wide' | 'overalls' | 'stripe';
  hat?: 'cap' | 'chef' | 'beanie';
};

const row = (left: number, right: number, fill: string, shade = fill) => {
  const g = Array(CHAR_W).fill('.');
  g[left] = 'o'; g[right] = 'o';
  for (let x = left + 1; x < right; x++) g[x] = x === left + 2 || x === right - 2 ? shade : fill;
  return g.join('');
};

function styleRows(source: string[], view: 'front' | 'back' | 'side', s: GeneratedSpec): string[] {
  const g = source.map((r) => r.padEnd(CHAR_W, '.').slice(0, CHAR_W).split(''));
  const put = (y: number, x: number, c: string) => { if (y >= 0 && y < CHAR_H && x >= 0 && x < CHAR_W) g[y][x] = c; };
  const set = (y: number, text: string) => { for (let x = 0; x < CHAR_W; x++) put(y, x, text[x] ?? '.'); };
  const isSide = view === 'side';

  // Hair/head silhouettes.
  if (s.hair === 'afro') {
    set(0, row(isSide ? 4 : 3, isSide ? 11 : 12, 'h', 'H'));
    set(1, row(isSide ? 3 : 2, isSide ? 12 : 13, 'h', 'H'));
    set(2, row(2, 13, 'h', 'H'));
    for (let y = 3; y <= 5; y++) { put(y, 2, 'h'); put(y, 13, 'h'); }
  } else if (s.hair === 'beanie') {
    set(0, isSide ? '....owwwwwwo.....' : '...owwwwwwwwwo...');
    set(1, isSide ? '...owWWWWwo.....' : '..owWWWWWWWWo...');
    set(2, isSide ? '..ohhhHHhho.....' : '..ohhhHHhhhho...');
  } else if (s.hair === 'bun') {
    set(0, row(5, 10, 'h', 'H'));
    set(1, row(4, 11, 'h', 'H'));
  } else {
    // Short, long, and ponytail retain the face but change the hair edge.
    if (s.hair === 'long') {
      for (let y = 4; y <= 12; y++) { put(y, isSide ? 2 : 2, 'h'); put(y, 13, y % 3 === 0 ? 'H' : 'h'); }
      if (view === 'back') for (let y = 9; y <= 14; y++) for (let x = 4; x <= 11; x++) put(y, x, x === 5 || x === 10 ? 'H' : 'h');
      if (isSide) for (let y = 6; y <= 13; y++) for (let x = 10; x <= 12; x++) put(y, x, x === 11 ? 'H' : 'h');
    }
    if (s.hair === 'ponytail') {
      for (let y = 2; y <= 8; y++) put(y, isSide ? 13 : 13, y < 4 ? 'H' : 'h');
      put(1, 13, 'h');
    }
  }
  if (s.hat === 'cap') {
    set(0, row(5, 11, 'w', 'W'));
    set(1, row(4, 12, 'w', 'W'));
    set(2, row(isSide ? 1 : 2, 13, 'w', 'W'));
  } else if (s.hat === 'chef') {
    set(0, row(3, 12, 'w', 'W'));
    set(1, row(2, 13, 'w', 'W'));
    set(2, row(3, 12, 'w', 'W'));
    set(3, row(4, 11, 'w', 'W'));
  } else if (s.hat === 'beanie') {
    set(0, isSide ? '....owwwwwwo....' : '...owwwwwwwwo...');
    set(1, isSide ? '...owWWWWWwo....' : '..owWWWWWWWWo...');
    set(2, isSide ? '...owWWWWWwo....' : '..owWWWWWWWWo...');
  }

  // Clothing silhouettes. The lower hem is where the strongest difference reads at game scale.
  const front = !isSide;
  if (s.body === 'dress') {
    set(18, front ? row(2, 13, 'w', 'W') : row(3, 12, 'w', 'W'));
    set(19, front ? row(1, 14, 'w', 'W') : row(2, 13, 'w', 'W'));
    set(20, front ? row(1, 14, 'w', 'W') : row(2, 13, 'w', 'W'));
    set(21, front ? row(2, 13, 'w', 'W') : row(3, 12, 'w', 'W'));
    set(22, front ? row(3, 12, 'w', 'W') : row(3, 12, 'w', 'W'));
    set(23, front ? row(3, 12, 'w', 'W') : row(4, 11, 'w', 'W'));
    set(24, front ? '...obbbbbbbo...' : '....obbbbbo....');
    set(25, front ? '..oBBBBooBBBBo..' : '...oBBBooBBBo...');
    set(26, '................');
  } else if (s.body === 'robe') {
    for (let y = 18; y <= 23; y++) set(y, front ? row(2, 13, 'w', 'W') : row(3, 12, 'w', 'W'));
    set(24, front ? row(3, 12, 'w', 'W') : row(4, 11, 'w', 'W'));
    set(25, front ? '...obbbbbbbo...' : '....obbbbbo....');
    set(26, front ? '..oBBBBooBBBBo..' : '...oBBBooBBBo...');
  } else if (s.body === 'wide') {
    set(18, front ? row(1, 14, 'w', 'W') : row(2, 13, 'w', 'W'));
    set(19, front ? row(1, 14, 'p', 'P') : row(2, 13, 'p', 'P'));
    set(20, front ? row(1, 14, 'p', 'P') : row(2, 13, 'p', 'P'));
    set(21, front ? row(2, 13, 'p', 'P') : row(3, 12, 'p', 'P'));
  } else if (s.body === 'shorts') {
    set(19, front ? row(2, 13, 'p', 'P') : row(3, 12, 'p', 'P'));
    set(20, front ? row(2, 13, 'p', 'P') : row(3, 12, 'p', 'P'));
    set(21, front ? '...oppp..pppo...' : '....opp..ppo....');
    set(22, front ? '...oSSS..SSSo...' : '....oSS..SSo....');
    set(23, front ? '...oSSS..SSSo...' : '....oSS..SSo....');
    set(24, front ? '...oSSS..SSSo...' : '....oSS..SSo....');
  } else if (s.body === 'overalls') {
    for (let y = 12; y <= 18; y++) { put(y, front ? 5 : 5, 'a'); put(y, front ? 10 : 10, 'a'); }
    set(19, front ? row(3, 12, 'p', 'P') : row(4, 11, 'p', 'P'));
    set(20, front ? row(3, 12, 'p', 'P') : row(4, 11, 'p', 'P'));
  } else if (s.body === 'stripe') {
    set(14, front ? row(3, 12, 'w', 'W') : row(4, 11, 'w', 'W'));
    set(15, front ? row(3, 12, 'a', 'a') : row(4, 11, 'a', 'a'));
    set(16, front ? row(3, 12, 'w', 'W') : row(4, 11, 'w', 'W'));
  } else { // coat
    for (let y = 18; y <= 21; y++) set(y, front ? row(3, 12, 'w', 'W') : row(4, 11, 'w', 'W'));
    set(22, front ? row(3, 12, 'p', 'P') : row(4, 11, 'p', 'P'));
  }
  if (s.id === 'coder' || s.id === 'bookworm') {
    if (isSide) { put(7, 3, 'k'); put(7, 4, 'a'); put(7, 5, 'k'); }
    else if (view === 'front') for (const x of [4, 5, 6, 9, 10, 11]) put(7, x, x === 5 || x === 10 ? 'a' : 'k');
  }
  if (s.id === 'photographer' && view === 'front') {
    for (let y = 11; y <= 15; y++) { put(y, 6, 'k'); put(y, 9, 'k'); }
    for (let y = 15; y <= 17; y++) for (let x = 5; x <= 10; x++) put(y, x, 'k');
    put(16, 7, 'a'); put(16, 8, 'a');
  }
  if (s.id === 'maker') {
    if (view === 'front') for (let x = 4; x <= 11; x++) put(5, x, 'a');
    if (isSide) for (let x = 3; x <= 6; x++) put(5, x, 'a');
    for (let x = 4; x <= 11; x++) put(18, x, 'k');
    put(19, 5, 'a'); put(19, 9, 'a');
  }
  if (s.id === 'labcoat' || s.id === 'chef') {
    if (view === 'front') {
      for (let y = 12; y <= 21; y++) { put(y, 7, 'a'); put(y, 8, 'W'); }
      for (let y = 16; y <= 18; y++) for (let x = 4; x <= 6; x++) put(y, x, 'W');
    }
  }
  if (s.id === 'volunteer' && view === 'front') {
    for (let y = 12; y <= 18; y++) { put(y, 6, 'a'); put(y, 9, 'a'); }
    put(14, 4, 'k'); put(14, 5, 'k');
  }
  if (s.id === 'hanfu' || s.id === 'theater' || s.id === 'goth') {
    for (let x = isSide ? 5 : 4; x <= (isSide ? 10 : 11); x++) put(17, x, 'a');
    if (view === 'front') for (let y = 11; y <= 16; y++) put(y, 5 + ((y - 11) >> 1), 'a');
  }
  if (s.id === 'artist' || s.id === 'gardener') {
    if (view === 'front') for (let y = 14; y <= 19; y++) for (let x = 5; x <= 10; x++) put(y, x, y % 3 === 0 && x % 2 ? 'a' : 'p');
  }
  if (s.id === 'band' && view === 'front') {
    for (let y = 12; y <= 18; y++) put(y, 3 + y - 12, 'k');
    put(14, 10, 'a'); put(15, 10, 'a');
  }
  return g.map((r) => r.join(''));
}

function generatedAvatar(s: GeneratedSpec): AvatarDesign {
  const base = AVATARS[0];
  const hairColors: Record<string, string> = { artist: '#8b4f2e', bookworm: '#694132', theater: '#582b40', dancer: '#643623', band: '#332238', gardener: '#6b4a2e' };
  const pal: Record<string, string> = {
    h: hairColors[s.id] ?? '#2a2426', H: 'h+0.2', w: s.w, W: 'w*0.84', a: s.a, k: s.k, K: 'k*0.72',
    p: s.p, P: 'p*0.76', b: '#f4f4f0', B: '#b9b5ad',
  };
  return {
    id: s.id, name: s.name, desc: s.desc, pal,
    alts: [{ w: s.a, a: s.w }, { w: '#f4f1ea', p: s.k }],
    front: styleRows(base.front, 'front', s), back: styleRows(base.back, 'back', s), side: styleRows(base.side, 'side', s),
    fig: {
      legTop: s.body === 'dress' || s.body === 'robe' ? 24 : 20,
      thigh: s.body === 'dress' || s.body === 'robe' ? ['w', 'W'] : ['p', 'P'],
      knee: ['p', 'P'], shin: s.body === 'shorts' ? ['s', 'S'] : ['p', 'P'], shoe: 'b',
    },
  };
}

const GENERATED: GeneratedSpec[] = [
  { id: 'labcoat', name: '实验室', desc: '白大褂、红领夹，口袋里总有记号笔', w: '#e8e8df', a: '#e4574f', p: '#52617a', k: '#7b8794', hair: 'short', body: 'coat' },
  { id: 'varsity', name: '校队', desc: '运动夹克、号码条和亮色球鞋', w: '#365f9e', a: '#f2c14e', p: '#2f3238', k: '#e4574f', hair: 'ponytail', body: 'stripe', hat: 'cap' },
  { id: 'hoodie', name: '连帽衫', desc: '宽松卫衣，耳机线藏在衣领里', w: '#6d5a9a', a: '#d9b8ff', p: '#302c48', k: '#3d3b55', hair: 'long', body: 'wide' },
  { id: 'raincoat', name: '雨天', desc: '黄色雨衣和透明帽檐，雨天也去上课', w: '#e9b83f', a: '#5d8ea8', p: '#4a5260', k: '#315b65', hair: 'short', body: 'robe', hat: 'cap' },
  { id: 'chef', name: '食堂大厨', desc: '高帽、围裙和一双防滑工作鞋', w: '#f2f0e8', a: '#d9534a', p: '#45454b', k: '#c07a35', hair: 'bun', body: 'coat', hat: 'chef' },
  { id: 'band', name: '乐队', desc: '舞台夹克、贝斯拨片和侧分长发', w: '#3b3b49', a: '#e16c9a', p: '#22242d', k: '#a94b5e', hair: 'long', body: 'stripe' },
  { id: 'artist', name: '画室', desc: '沾着颜料的围裙和卷起的袖口', w: '#c66d4a', a: '#55a6a1', p: '#6b5a4a', k: '#d9a33f', hair: 'afro', body: 'wide' },
  { id: 'coder', name: '程序员', desc: '深色连帽衫、方框眼镜和咖啡杯', w: '#303843', a: '#65c2c4', p: '#222a34', k: '#4b6272', hair: 'short', body: 'wide', hat: 'beanie' },
  { id: 'volunteer', name: '志愿者', desc: '橙色马甲和蓝色臂章，随时帮你指路', w: '#ea6a2a', a: '#f4f1ea', p: '#355d82', k: '#e7a33c', hair: 'ponytail', body: 'coat' },
  { id: 'biker', name: '机车社', desc: '短夹克、护腕和厚底靴，骑车很快', w: '#4a4d56', a: '#c84a3c', p: '#292a30', k: '#3b3b43', hair: 'short', body: 'shorts', hat: 'cap' },
  { id: 'hanfu', name: '汉服', desc: '交领长衫、飘带和宽袖，适合社团祭典', w: '#b86f8a', a: '#e9c46a', p: '#5a4762', k: '#d59b5c', hair: 'bun', body: 'robe' },
  { id: 'goth', name: '暗黑系', desc: '黑紫斗篷、银色饰品和蓬松短发', w: '#343044', a: '#a77bd6', p: '#24212d', k: '#413653', hair: 'afro', body: 'dress' },
  { id: 'gardener', name: '园艺社', desc: '草帽、背带裤和装满种子的帆布包', w: '#6a9b59', a: '#e3b14a', p: '#6b4d35', k: '#9d6b3d', hair: 'short', body: 'overalls', hat: 'cap' },
  { id: 'dancer', name: '舞蹈社', desc: '亮色运动套装、发带和轻便舞鞋', w: '#e8799b', a: '#67b7c7', p: '#5d4b88', k: '#e3a338', hair: 'ponytail', body: 'shorts' },
  { id: 'photographer', name: '摄影师', desc: '马甲、相机带和一只旧帆布包', w: '#6e7882', a: '#d7a54b', p: '#38434d', k: '#9e6442', hair: 'long', body: 'coat' },
  { id: 'maker', name: '科创社', desc: '护目镜、工具腰包和银灰色工装', w: '#607887', a: '#f0c43c', p: '#4b515a', k: '#b16b3c', hair: 'short', body: 'overalls' },
  { id: 'bookworm', name: '图书馆', desc: '针织背心、圆框眼镜和安静的配色', w: '#b36b4b', a: '#f2c14e', p: '#5d506d', k: '#6f5a45', hair: 'bun', body: 'stripe' },
  { id: 'theater', name: '戏剧社', desc: '披风领、舞台妆和一枚夸张胸针', w: '#8a3048', a: '#e8c66d', p: '#342943', k: '#6a3d55', hair: 'long', body: 'dress' },
];

AVATARS.push(...GENERATED.map(generatedAvatar));

export interface AvatarChoice {
  avatar: number;
  colorway: number;
  skin: number;
}

const VARIANTS = COLORWAYS * SKIN_TONES.length;

/** The look number for a choice: always > 0 and ≥ the variant count, so it never reads as "no look". */
export function lookOf(c: AvatarChoice): number {
  return c.avatar + AVATARS.length * (c.colorway + COLORWAYS * c.skin + VARIANTS);
}

export function avatarOf(look: number): AvatarChoice {
  const n = (look >>> 0);
  const v = Math.floor(n / AVATARS.length) % VARIANTS;
  return { avatar: n % AVATARS.length, colorway: v % COLORWAYS, skin: Math.floor(v / COLORWAYS) };
}

function colour(pal: Record<string, string>, k: string, depth = 0): RGB {
  const v = pal[k];
  if (!v || depth > 6) throw new Error(`avatar palette: no colour for '${k}'`);
  if (v[0] === '#') return hex(v);
  const mix = /^(.)~(#[0-9a-f]{6})~([\d.]+)$/i.exec(v);
  if (mix) {
    const a = colour(pal, mix[1], depth + 1), b = hex(mix[2]), t = Number(mix[3]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  const op = /^(.)([*+])([\d.]+)$/.exec(v);
  if (!op) throw new Error(`avatar palette: bad colour '${v}'`);
  const a = colour(pal, op[1], depth + 1), t = Number(op[3]);
  return op[2] === '*' ? [a[0] * t, a[1] * t, a[2] * t] : [a[0] + (255 - a[0]) * t, a[1] + (255 - a[1]) * t, a[2] + (255 - a[2]) * t];
}

export function avatarPalette(look: number): Record<string, RGB | null> {
  const c = avatarOf(look), d = AVATARS[c.avatar];
  const src: Record<string, string> = { ...SHARED, ...d.pal, ...(c.colorway ? d.alts[c.colorway - 1] : {}), s: SKIN_TONES[c.skin] };
  const out: Record<string, RGB | null> = { '.': null };
  for (const k of Object.keys(src)) out[k] = colour(src, k);
  return out;
}

function figureOf(d: AvatarDesign): Figure {
  return {
    legTop: 20, steps: [[3, 7], [8, 12]], arm: [13, 13, 18], sleeve: 'w', hand: 's', torso: 'w',
    thigh: ['p', 'P'], knee: ['p', 'P'], shin: ['p', 'P'], shoe: 'b',
    ...d.fig, front: d.front, back: d.back, side: d.side,
  };
}

/** A clear pixel beside a drawn one becomes outline, so derived frames stay closed (the bottom row stays open, as on NPCs). */
function closeOutline(rows: string[], bare: string): string[] {
  const open = (c: string | undefined) => !c || c === '.' || c === 'o' || bare.includes(c);
  return rows.map((row, y) => row.split('').map((c, x) => {
    if (c !== '.' || y >= CHAR_H - 1) return c;
    return [rows[y - 1]?.[x], rows[y + 1]?.[x], row[x - 1], row[x + 1]].some((n) => !open(n)) ? 'o' : c;
  }).join(''));
}

const built = new Map<number, { walk: string[][]; ride: string[][] }>();

/** Letter frames of one avatar: the 20-frame walk sheet and the 8 riding frames. */
export function avatarLetters(i: number): { walk: string[][]; ride: string[][] } {
  let b = built.get(i);
  if (!b) {
    const fig = figureOf(AVATARS[i]);
    b = { walk: figureFrames(fig).map((f) => closeOutline(f, fig.bare ?? '')), ride: rideFigureFrames(fig) };
    built.set(i, b);
  }
  return b;
}

export function buildAvatarSheet(look: number): HTMLCanvasElement {
  return paintFrames(avatarLetters(avatarOf(look).avatar).walk, CHAR_W, CHAR_H, avatarPalette(look));
}

export function buildAvatarRideSheet(look: number, bike: number): HTMLCanvasElement {
  return paintFrames(avatarLetters(avatarOf(look).avatar).ride, RIDE_W, RIDE_H, { ...avatarPalette(look), ...bikePalette(bike) });
}

/** Drawing mistakes: wrong grid sizes, letters without a colour, bike letters (they would be recoloured on a bike). */
export function checkAvatars(): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  AVATARS.forEach((d) => {
    if (ids.has(d.id)) errs.push(`${d.id}: duplicate id`);
    ids.add(d.id);
    const known = new Set(['.', 's', ...Object.keys(SHARED), ...Object.keys(d.pal)]);
    const fig = figureOf(d);
    const used = [fig.sleeve, fig.hand, fig.torso, ...fig.thigh, ...fig.knee, ...fig.shin, fig.shoe];
    for (const c of used) if (!known.has(c)) errs.push(`${d.id}: frame letter '${c}' has no colour`);
    for (const alt of d.alts) for (const k of Object.keys(alt)) if (!(k in d.pal)) errs.push(`${d.id}: colourway recolours unknown '${k}'`);
    const views: [string, string[]][] = [['front', d.front], ['back', d.back], ['side', d.side]];
    if (fig.ride) for (const [k, v] of Object.entries(fig.ride)) if (v) views.push([`ride.${k}`, v]);
    for (const [name, g] of views) {
      if (g.length !== CHAR_H) errs.push(`${d.id}.${name}: ${g.length} rows`);
      g.forEach((r, y) => {
        if (r.length !== CHAR_W) errs.push(`${d.id}.${name}[${y}]: ${r.length} columns`);
        for (const c of r) {
          if (BIKE_LETTERS.includes(c)) errs.push(`${d.id}.${name}[${y}]: bike letter '${c}'`);
          else if (!known.has(c)) errs.push(`${d.id}.${name}[${y}]: '${c}' has no colour`);
        }
      });
    }
  });
  return errs;
}
