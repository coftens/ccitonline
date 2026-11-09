/** Original pixel scenery for the campus practice garden's four walk-in service shops. */
export type FarmWorksKind = 'forge' | 'seeds' | 'machines' | 'kitchen';
export interface FarmWorksInteriorPart { canvas: HTMLCanvasElement; depthY: number }
export interface FarmWorksStaff {
  /** Four transparent 48x64 frames. The local frame anchor is (24,64), at the feet. */
  frames: HTMLCanvasElement[];
  /** Feet in the full building canvas, not the frame's upper-left corner. */
  x: number; y: number; depthY: number;
}

const S = 16;
const FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";
type Palette = { roof: string; light: string; dark: string; wall: string; trim: string; floor: string; floorLight: string; accent: string };
const PALETTES: Record<FarmWorksKind, Palette> = {
  forge: { roof: '#8f5340', light: '#be8061', dark: '#603d33', wall: '#bd8c69', trim: '#e1bb89', floor: '#8b8580', floorLight: '#b3a89a', accent: '#e4a254' },
  seeds: { roof: '#4e7957', light: '#86a16e', dark: '#345646', wall: '#d3ba89', trim: '#f1dbad', floor: '#b09162', floorLight: '#d7bb85', accent: '#a8bd69' },
  machines: { roof: '#58727a', light: '#91aaad', dark: '#394f59', wall: '#bec3b1', trim: '#eee5c5', floor: '#89928a', floorLight: '#b6b8a2', accent: '#d5ad58' },
  kitchen: { roof: '#ad6150', light: '#d49673', dark: '#754837', wall: '#e0c99d', trim: '#f5e4bc', floor: '#baac8b', floorLight: '#e3d2ac', accent: '#d39a50' },
};

function canvas(w: number, h: number) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!; c.imageSmoothingEnabled = false;
  return { cv, c };
}

/** Integer-aligned drawing keeps wood grain, fittings and outlines sharp at the game's native scale. */
class Paint {
  constructor(public c: CanvasRenderingContext2D, private parts?: FarmWorksInteriorPart[], private cw = 0, private ch = 0) {}
  /** Every wall section and object has a ground contact, rather than sorting the entire room at its door. */
  layer(depthY: number) {
    if (!this.parts) return;
    const layer = canvas(this.cw, this.ch);
    this.parts.push({ canvas: layer.cv, depthY }); this.c = layer.c;
  }
  box(x: number, y: number, w: number, h: number, color: string) {
    this.c.fillStyle = color; this.c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  line(x0: number, y0: number, x1: number, y1: number, color: string, width = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let k = 0; k <= n; k++) this.box(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, width, width, color);
  }
  poly(points: number[][], color: string) {
    const c = this.c; c.fillStyle = color; c.beginPath();
    points.forEach(([x, y], i) => i ? c.lineTo(Math.round(x), Math.round(y)) : c.moveTo(Math.round(x), Math.round(y)));
    c.closePath(); c.fill();
  }
  frame(x: number, y: number, w: number, h: number, fill: string, edge = '#493e32', thick = 2) {
    this.box(x, y, w, h, edge); this.box(x + thick, y + thick, w - thick * 2, h - thick * 2, fill);
  }
  text(text: string, x: number, y: number, size = 12, color = '#473b2b', align: CanvasTextAlign = 'center') {
    const c = this.c; c.font = `${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle';
    c.fillStyle = color; c.fillText(text, Math.round(x), Math.round(y));
  }
  bolts(x: number, y: number, w: number, h: number) {
    for (const xx of [x + 3, x + w - 5]) for (const yy of [y + 3, y + h - 5]) {
      this.box(xx, yy, 2, 2, '#d5d6c1'); this.box(xx + 1, yy + 1, 1, 1, '#5a665e');
    }
  }
  oval(x: number, y: number, w: number, h: number, color: string) {
    for (let yy = 0; yy < h; yy++) {
      const half = w * .5 * Math.sqrt(Math.max(0, 1 - ((yy + .5 - h * .5) / (h * .5)) ** 2));
      this.box(x + w * .5 - half, y + yy, Math.max(1, half * 2), 1, color);
    }
  }
  shade(x: number, y: number, w: number, h: number) { this.oval(x, y, w, h, 'rgba(40,33,26,.23)'); }
  speckle(x: number, y: number, w: number, h: number, color: string, seed = 1, count = 35) {
    let n = seed;
    for (let i = 0; i < count; i++) {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0; const xx = x + n % Math.max(1,Math.floor(w));
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0; const yy = y + n % Math.max(1,Math.floor(h));
      this.box(xx, yy, i % 5 === 0 ? 2 : 1, 1, color);
    }
  }
}

function crate(p: Paint, x: number, y: number, w = 30, h = 22, produce?: string) {
  p.shade(x - 3, y + h - 4, w + 9, 10);
  p.frame(x, y, w, h, '#9d7147', '#5c4733');
  for (let yy = y + 6; yy < y + h - 2; yy += 6) p.box(x + 2, yy, w - 4, 2, '#c09561');
  p.box(x + 4, y + 2, 3, h - 4, '#d0a66a'); p.box(x + w - 7, y + 2, 3, h - 4, '#b98a52');
  p.line(x + 8,y + 4,x + w - 9,y + h - 4,'#71523b'); p.line(x + 8,y + 5,x + w - 9,y + h - 3,'#dfb57b');
  p.bolts(x,y,w,h);p.speckle(x + 7,y + 3,w - 14,h - 6,'#bd935b',19,12);
  if (produce) for (let i = 0; i < 4; i++) {
    const xx = x + 4 + i * ((w - 12) / 4);
    p.box(xx, y - 4 + i % 2, 6, 7, produce); p.box(xx + 2, y - 6 + i % 2, 2, 3, '#537f45');
    p.box(xx + 1, y - 3 + i % 2, 2, 2, '#e9bf7b');
  }
}

function pot(p: Paint, x: number, y: number, color = '#83a85c', tall = false) {
  p.shade(x - 4,y + 11,25,9);
  p.poly([[x, y], [x + 16, y], [x + 13, y + 16], [x + 3, y + 16]], '#a55f42');
  p.box(x - 1, y - 2, 18, 5, '#d19a63'); p.box(x + 3, y + 4, 2, 8, '#d18b5d');
  p.box(x + 4, y - 4, 9, 4, '#4f4030');
  p.box(x + 5,y + 8,7,1,'#884b38');p.box(x + 10,y + 2,2,10,'#855035');
  p.box(x + 7, y - (tall ? 23 : 13), 2, tall ? 22 : 12, '#4d7444');
  p.poly([[x + 8, y - 8], [x - 1, y - 13], [x + 1, y - 19], [x + 8, y - 14]], color);
  p.poly([[x + 8, y - 10], [x + 17, y - 18], [x + 18, y - 11], [x + 9, y - 5]], color);
  if (tall) p.poly([[x + 8, y - 21], [x + 2, y - 28], [x + 10, y - 34], [x + 14, y - 26]], '#a5bf73');
}

function shelf(p: Paint, x: number, y: number, w: number, rows = 2, metal = false) {
  p.shade(x - 2,y + rows * 22 + 2,w + 8,12);
  p.frame(x, y, w, rows * 22 + 8, metal ? '#657b75' : '#70523b');
  for (let r = 0; r < rows; r++) {
    const yy = y + 8 + r * 22;
    p.box(x + 3, yy + 15, w - 6, 3, metal ? '#c2caba' : '#d3aa70');
    p.box(x + 3, yy + 18, w - 6, 2, metal ? '#49605c' : '#463d2f');
  }
  p.box(x + 2, y + 2, 3, rows * 22 + 4, metal ? '#9cae9f' : '#b08656');
  p.box(x + w - 6,y + 2,3,rows * 22 + 4,metal?'#3b5555':'#513d30');
  for(let yy=y+4;yy<y+rows*22+4;yy+=8)p.box(x+2,yy,2,1,metal?'#d6d9bd':'#deb47c');
}

function bench(p: Paint, x: number, y: number, w: number, h = 30, metal = false) {
  p.shade(x - 3,y + h,w + 10,11);
  p.box(x + 3, y + 8, 5, h, '#4a493c'); p.box(x + w - 9, y + 8, 5, h, '#4a493c');
  p.frame(x, y, w, 20, metal ? '#a6b4ae' : '#c19b69');
  p.box(x + 2, y + 2, w - 4, 3, metal ? '#d7dcca' : '#eed09a');
  p.box(x + 7, y + 22, w - 14, 9, metal ? '#5c716b' : '#7c5a3d');
  p.box(x + 10, y + 24, w - 20, 2, metal ? '#9fae9e' : '#b08b58');
  p.poly([[x+1,y+2],[x+w-2,y+2],[x+w-7,y+10],[x+5,y+10]],metal?'#c0cbc0':'#d7b181');
  p.box(x+4,y+12,w-8,2,metal?'#879d98':'#93603b');p.box(x+8,y+17,6,2,metal?'#d4dbca':'#d3ad6c');
  for(let xx=x+8;xx<x+w-7;xx+=20)p.line(xx,y+4,xx+6,y+7,metal?'#7a9690':'#aa7f51');
  p.bolts(x,y,w,20);
}

function jar(p: Paint, x: number, y: number, filling = '#b85b45') {
  p.frame(x, y, 10, 13, '#a3b6a0', '#4a5c53', 1);
  p.box(x + 2, y + 4, 6, 8, filling); p.box(x - 1, y - 2, 12, 4, '#d5bd7d');
  p.box(x + 2, y + 2, 2, 5, '#e6e8ca'); p.box(x + 2, y + 8, 6, 3, '#eee0ac');
}

function tool(p: Paint, x: number, y: number, kind: 'hoe' | 'spade' | 'rake' | 'hammer', lean = 0) {
  p.line(x, y, x + lean, y + 28, '#4e382b', 3); p.line(x, y + 1, x + lean, y + 27, '#c0985b');
  if (kind === 'hoe') { p.frame(x - 7, y - 5, 17, 7, '#9daaa6', '#3e4c4d', 1); p.box(x - 7, y + 1, 8, 5, '#697b7c'); }
  if (kind === 'spade') { p.poly([[x - 6, y - 5], [x + 7, y - 5], [x + 7, y + 5], [x, y + 10], [x - 6, y + 5]], '#a3b3af'); p.box(x, y - 3, 2, 11, '#d2d6bc'); }
  if (kind === 'rake') { p.box(x - 10, y - 3, 22, 4, '#859697'); for (let i = -10; i < 12; i += 4) p.box(x + i, y, 2, 7, '#a7b5ad'); }
  if (kind === 'hammer') { p.frame(x - 8, y - 4, 19, 11, '#8d9c98', '#3d4746', 1); p.box(x - 5, y - 2, 11, 2, '#c4cec0'); }
}

/** Four original shopkeepers; these are separate silhouettes and gestures, not costume recolours. */
function staffFrames(kind: FarmWorksKind): HTMLCanvasElement[] {
  const frames: HTMLCanvasElement[]=[];
  for(let frame=0;frame<4;frame++){
    const {cv,c}=canvas(48,64),p=new Paint(c),lift=[0,-1,-2,-1][frame];
    p.oval(12,60,25,4,'rgba(40,35,28,.22)');
    if(kind==='forge'){
      // 陈师傅: broad weathered face, short grey hair, raised goggles and a patched leather apron.
      p.box(16,54,8,7,'#5b665d');p.box(26,54,7,7,'#4d574e');
      p.box(14,60,11,3,'#3d3930');p.box(25,60,11,3,'#3d3930');
      p.box(16,60,7,1,'#8b876a');p.box(27,60,6,1,'#777c63');
      p.poly([[16,39],[30,39],[35,44],[34,54],[13,54],[12,44]],'#783c2c');
      p.box(16,41,15,13,'#a45c3f');p.box(13,43,5,8,'#b9704d');p.box(31,43,5,8,'#9a4e35');
      p.box(12,48,6,3,'#ddad79');p.box(31,48,6,3,'#d09c6c');
      p.box(13,50,4,4,'#bf835a');p.box(32,50,4,4,'#bc8259');
      p.poly([[19,40],[28,40],[31,56],[29,59],[17,59],[16,56]],'#65412c');
      p.box(19,42,9,14,'#95613a');p.box(18,44,2,11,'#b17a48');
      p.box(20,50,8,5,'#5c3f2c');p.box(21,50,6,1,'#b98b52');p.box(21,52,1,2,'#d5b270');
      p.box(17,56,13,1,'#b2824c');p.box(29,46,2,4,'#492f26');p.box(14,48,2,2,'#4f4230');
      p.box(20,37,8,5,'#bb825c');p.box(21,38,6,3,'#ddb080');
      p.poly([[17,27],[30,27],[33,31],[31,38],[28,41],[20,40],[16,36]],'#bc875f');
      p.box(18,28,13,9,'#e2b37e');p.box(20,37,9,3,'#d2a171');
      p.box(15,31,3,5,'#cf9769');p.box(31,31,3,5,'#bc825b');
      p.poly([[16,27],[17,24],[21,22],[29,23],[32,26],[32,31],[29,29],[27,26],[21,27],[18,31],[16,32]],'#788780');
      p.box(19,24,9,2,'#bdc6b0');p.box(16,27,3,5,'#a9b29e');p.box(30,27,2,5,'#a1ad9c');
      p.box(19,32,4,1,'#725b40');p.box(27,32,3,1,'#725b40');
      p.box(20,33,2,2,'#3c3c31');p.box(28,33,2,2,'#3c3c31');
      p.box(24,34,2,3,'#c99064');p.box(21,37,8,1,'#7d8069');p.box(23,38,4,1,'#b3b29a');
      p.box(15,28,18,2,'#6f5033');p.frame(17,27,7,5,'#9cbbb0','#b99357',1);p.frame(25,27,7,5,'#94b2a7','#b99357',1);p.box(24,28,1,2,'#ceb477');
      // He checks a hammer head against the small tongs, rather than pounding continuously.
      p.box(10,44+lift,3,12,'#65452c');p.box(11,45+lift,1,10,'#c29559');
      p.frame(6,41+lift,13,6,'#95a79f','#44534b',1);p.box(8,42+lift,8,1,'#d6d9bb');
      p.box(10,49+lift,5,4,'#d9a675');
      p.line(34,49,38,40-lift,'#83988b');p.line(35,50,40,42-lift,'#b5c1a8');
      p.line(38,40-lift,36,37-lift,'#83988b');p.line(40,42-lift,42,39-lift,'#b5c1a8');
      p.box(33,49,4,4,'#c58c5f');
    }else if(kind==='seeds'){
      // 林师姐: a narrow face, side part and long braided hair, folded sleeves and seed packet.
      p.box(19,54,6,7,'#685e43');p.box(26,54,6,7,'#5c6046');
      p.box(17,60,9,3,'#534b34');p.box(26,60,9,3,'#4b4833');p.box(18,60,5,1,'#b39d6a');
      p.poly([[18,40],[29,40],[33,45],[32,55],[15,55],[14,45]],'#cbbf94');
      p.box(17,42,13,12,'#f0e2bc');p.box(13,44,5,7,'#e6d9b5');p.box(30,44,5,8,'#dfd1a7');
      p.box(14,49,4,3,'#bdc39a');p.box(31,50,4,3,'#b0bc91');
      p.poly([[21,41],[28,41],[31,58],[17,58],[19,47]],'#6b8354');
      p.box(21,42,6,13,'#a2b67c');p.box(19,46,2,10,'#88a367');
      p.frame(22,49,6,5,'#76945b','#587348',1);p.box(20,57,10,1,'#c2c28a');
      p.box(22,37,5,5,'#c48f66');
      p.poly([[18,28],[28,26],[32,30],[31,37],[27,41],[21,39],[18,36]],'#d5a675');
      p.box(20,29,10,9,'#edc395');p.box(25,37,3,2,'#d5a878');
      p.poly([[17,34],[16,29],[18,25],[22,23],[29,24],[33,28],[33,38],[30,36],[29,28],[24,28],[20,32]],'#544130');
      p.line(19,27,24,25,'#92704a',2);p.line(25,25,29,27,'#a27d51');
      p.box(20,33,2,2,'#4b4230');p.box(27,33,2,2,'#4b4230');p.box(24,34,1,2,'#c39667');
      p.box(24,38,3,1,'#a66f58');p.box(19,36,2,1,'#e3a48a');
      // Braid follows the right shoulder, with alternating highlights and a green tie.
      for(let n=0;n<5;n++){p.oval(31+n%2,35+n*3,5,5,'#594330');p.box(32+n%2,36+n*3,2,1,'#a17a4c');}
      p.box(32,49,4,2,'#b8c994');p.box(33,51,2,3,'#6d583a');
      p.box(12,48+lift,5,4,'#dfb589');p.frame(7,42+lift,12,12,'#d9bd83','#856a42',1);p.box(9,44+lift,8,2,'#f1dda8');
      p.box(11,48+lift,4,4,'#79a151');p.box(12,46+lift,2,3,'#a8bd6d');p.box(9,52+lift,7,1,'#a48a57');
      p.box(34,49,4,4,'#ddb58a');p.oval(34,51,4,4,'#5e7460');p.oval(39,51,4,4,'#5e7460');
      p.line(36,51,40,45,'#d0cdb1');p.line(40,51,36,45,'#91a294');
      // Her straw hat rests beside her feet; it is not a recoloured version of the technician's cap.
      p.oval(2,57,14,5,'#ba985f');p.oval(5,53,9,7,'#e5c88b');p.box(5,57,9,1,'#7c9a5d');
    }else if(kind==='machines'){
      // 周技师: angled cap, tailored indigo work suit, orange piping, tool belt and light gloves.
      p.box(17,53,8,8,'#344d5c');p.box(26,53,7,8,'#293f50');
      p.box(15,60,11,3,'#303b3d');p.box(26,60,10,3,'#303b3d');p.box(17,60,7,1,'#84958c');p.box(28,60,5,1,'#718779');
      p.poly([[17,40],[30,40],[35,45],[33,57],[14,57],[12,46]],'#293e4e');
      p.box(17,42,14,14,'#4b6c7b');p.box(14,44,5,10,'#3e5e70');p.box(31,44,5,10,'#355364');
      p.box(17,41,13,2,'#d18c4c');p.box(16,43,2,7,'#dbad65');p.box(31,43,2,7,'#b7753e');
      p.box(23,42,2,14,'#91a9aa');p.box(19,46,3,4,'#6b8c96');p.box(27,46,3,4,'#6b8c96');
      p.box(19,46,3,1,'#b9bd9a');p.box(27,46,3,1,'#b9bd9a');
      p.box(15,54,19,3,'#4a4638');p.frame(26,53,10,7,'#a18655','#514831',1);p.box(28,54,2,4,'#d4bd7e');
      p.box(20,37,8,5,'#b78663');
      p.poly([[18,29],[31,29],[32,34],[29,40],[21,40],[17,35]],'#d1a17a');p.box(19,30,11,7,'#e3b98f');
      p.box(16,31,3,5,'#c5956f');p.box(29,37,2,2,'#aa7d5c');p.box(20,38,7,2,'#b69777');
      p.box(20,33,2,2,'#35413c');p.box(28,33,2,2,'#35413c');p.box(25,35,1,2,'#bc8c64');p.box(23,38,4,1,'#8c6e54');
      p.poly([[17,28],[18,24],[23,22],[29,23],[33,27],[33,30],[17,30]],'#929e97');
      p.box(19,25,11,2,'#d2d5bd');p.box(28,27,9,3,'#687e7d');p.box(29,28,9,1,'#b4c2ad');p.box(23,24,3,2,'#bd854c');
      p.box(12,51,6,4,'#c9c9ad');p.box(13,50,4,2,'#e5dfc0');p.box(16,52,3,2,'#a6b19e');
      p.box(33,49+lift,5,5,'#c9c9ad');p.box(34,48+lift,3,2,'#e2ddbd');
      // A forked steel wrench turns by one pixel around a held fastener.
      const wx=38+(frame===2?1:0),wy=42+lift;
      p.line(wx,wy,wx-5,wy+11,'#7a9998',3);p.line(wx,wy,wx-5,wy+11,'#c2cfc1');
      p.box(wx-3,wy-3,7,5,'#829e9c');p.box(wx-1,wy-4,3,4,'#d6ddc3');p.box(wx,wy-4,1,3,'#4c6562');
      p.box(18,51,4,3,'#a6b8a7');p.box(19,50,2,2,'#dfddbc');
    }else{
      // 许阿姨: round face, tied orange kerchief, blue rolled sleeves and a cream apron.
      p.box(18,54,7,7,'#576c6d');p.box(26,54,6,7,'#435c63');
      p.box(16,60,10,3,'#3b4540');p.box(26,60,10,3,'#3b4540');p.box(18,60,6,1,'#84958a');
      p.poly([[17,40],[30,40],[35,45],[34,56],[14,56],[12,45]],'#3e6271');
      p.box(16,42,15,12,'#6b8e99');p.box(12,44,6,8,'#5e8392');p.box(31,44,6,8,'#4d7484');
      p.box(12,49,6,3,'#a9bfc0');p.box(31,49,6,3,'#a9bfc0');
      p.poly([[20,41],[28,41],[32,58],[16,58],[18,48]],'#bca77e');
      p.box(20,42,8,14,'#eee2bb');p.box(18,48,3,8,'#ddcfa6');p.box(28,48,2,8,'#d4c39b');
      p.frame(21,49,7,5,'#e5d7ad','#bca87c',1);p.box(17,57,14,1,'#f1e3be');
      p.box(28,50,4,8,'#d7ddc5');p.box(29,51,1,6,'#8faaa7');p.box(31,52,1,4,'#b4c5b5');
      p.box(21,38,7,4,'#bb8b64');
      p.oval(16,27,18,15,'#c9966d');p.oval(18,28,14,12,'#e7b88a');
      p.box(15,31,3,5,'#ca956b');p.box(32,31,3,5,'#c28d66');
      p.box(19,33,3,1,'#544736');p.box(27,33,3,1,'#544736');p.box(20,34,1,1,'#3d4033');p.box(28,34,1,1,'#3d4033');
      p.box(24,34,2,3,'#cd976c');p.box(22,38,6,1,'#9c6b51');p.box(20,37,2,1,'#db9b7c');p.box(29,37,2,1,'#db9b7c');
      p.poly([[16,29],[17,25],[21,23],[29,23],[33,27],[33,31],[29,28],[19,28],[17,31]],'#b9633b');
      p.box(19,25,10,2,'#eda76b');p.box(22,24,4,1,'#f2c087');p.box(17,28,15,2,'#de8c52');
      p.poly([[32,27],[37,26],[37,30],[34,31],[37,35],[33,34]],'#d7884d');p.box(34,28,2,2,'#f0b474');
      // Wood spoon on one side, recipe notebook with a slightly turning page on the other.
      p.box(11,48+lift,5,4,'#ddb087');p.line(12,50+lift,10,39+lift,'#ab7946',2);p.oval(7,35+lift,7,8,'#c7995e');p.oval(9,37+lift,3,4,'#e3bb7c');
      p.box(33,49,5,4,'#d5a77d');p.frame(31,43,11,13,'#8d6d43','#564a33',1);
      p.box(33,44,7,10,'#ede0b7');p.box(35,45,1,8,'#c5b18b');
      p.box(36,46,3,1,'#a0a77e');p.box(36,49,3,1,'#a0a77e');
      if(frame===1||frame===2){p.poly([[36,44],[40,43],[41,51],[36,53]],'#f4e9c7');p.line(37,45,39,45,'#baad87');}
    }
    frames.push(cv);
  }
  return frames;
}

function lantern(p: Paint, x: number, y: number) {
  p.box(x + 4, y - 4, 2, 5, '#574b35'); p.frame(x, y, 10, 17, '#d6ae5c');
  p.box(x + 3, y + 3, 4, 9, '#ffdf8f'); p.box(x + 2, y + 14, 6, 2, '#715b38');
}

function roomShell(p: Paint, kind: FarmWorksKind, w: number, d: number, colors: Palette) {
  const x = 24, y = 64, right = x + w, front = y + d, mid = x + w / 2;
  p.layer(y + 2);
  p.frame(x, y - 48, w, 52, colors.wall, '#4d493b', 2);
  if (kind === 'forge') {
    for (let yy = y - 43,row=0; yy < y; yy += 8,row++) {
      for (let xx = x + 4 + row%2*9; xx < right - 3; xx += 19) {
        const bw=Math.min(17,right-3-xx);p.box(xx,yy,bw,6,row%3===0?'#b6805c':'#c39571');
        p.box(xx+1,yy+1,Math.max(1,bw-2),1,'#dfb18a');p.box(xx+2,yy+4,Math.max(1,bw-4),1,'#9f6e50');
      }
    }
  } else {
    for (let yy = y - 42; yy < y; yy += 8) {
      p.box(x + 3, yy, w - 6, 1, '#a69b7d');p.box(x + 3, yy+1,w-6,1,colors.trim);
      p.speckle(x+4,yy+2,w-8,5,'#b7a27c',yy,16);
    }
    p.box(x + 3, y - 15, w - 6, 4, colors.trim);
  }
  p.box(x+3,y-46,w-6,4,'#e3c79b');p.box(x+3,y-42,w-6,2,'#826e51');
  p.box(x+4,y-3,w-8,7,kind==='forge'?'#847f6e':'#8a7658');p.box(x+4,y,w-8,1,'#c1b08a');
  // Electrical conduit and timber brackets tie the empty wall spaces together.
  p.line(x+12,y-29,right-13,y-29,'#69756a',2);p.line(right-15,y-29,right-15,y-4,'#69756a',2);
  p.frame(right-23,y-18,13,15,'#9aa895','#5e6e5d',1);p.box(right-20,y-14,3,3,'#d9be71');
  for(const xx of [x+7,mid-4,right-14]){p.box(xx,y-44,7,41,'#7a6145');p.box(xx+1,y-43,2,39,'#cba876');p.bolts(xx,y-42,7,36);}
  // Each side is sliced at its own ground depth so players never vanish behind the whole room.
  for(let yy=y;yy<front;yy+=16){
    const height=Math.min(16,front-yy);p.layer(yy+height);
    p.poly([[x,yy-39],[x+8,yy-36],[x+8,yy+height],[x,yy+height]],'#8a7453');
    p.box(x+1,yy-38,3,height+37,colors.trim);p.box(x+6,yy-34,2,height+33,'#5d503d');
    p.poly([[right-8,yy-36],[right,yy-39],[right,yy+height],[right-8,yy+height]],'#88714f');
    p.box(right-7,yy-34,2,height+33,'#b4986c');p.box(right-2,yy-37,2,height+36,'#514a39');
    p.box(x+8,yy,3,height,'rgba(54,49,39,.19)');p.box(right-11,yy,3,height,'rgba(54,49,39,.19)');
  }
  // Front windows have inset ledges, visible bottles/tools and shutters; the doorway stays truly open.
  const doorW = 48, faceW = (w - doorW) / 2;
  for (const xx of [x, mid + doorW / 2]) {
    p.layer(front+1);
    p.frame(xx, front - 44, faceW, 46, colors.wall, '#514335', 2);
    for(let yy=front-41;yy<front-6;yy+=7){p.box(xx+2,yy,faceW-4,1,'#a78a65');p.box(xx+2,yy+1,faceW-4,1,colors.trim);}
    p.box(xx+2,front-8,faceW-4,9,'#7a6d53');
    for(let bx=xx+4;bx<xx+faceW-2;bx+=16){p.box(bx,front-6,Math.min(14,xx+faceW-2-bx),4,'#aaa084');p.box(bx+1,front-5,Math.max(1,Math.min(11,xx+faceW-3-bx)),1,'#d0ba94');}
    const wx=xx+15,ww=Math.max(22,faceW-32);
    p.frame(wx-3,front-36,ww+6,25,'#6f543a','#453d30',2);
    p.frame(wx,front-34,ww,19,'#436563','#e0c796',2);
    p.box(wx+3,front-31,ww-6,13,kind==='kitchen'?'#ae9568':'#6f8b7a');
    for(let ox=wx+5;ox<wx+ww-5;ox+=12){p.box(ox,front-23,7,5,kind==='seeds'?'#a7b86d':kind==='forge'?'#9caeaa':'#d1ae6f');p.box(ox+2,front-26,3,4,kind==='seeds'?'#628d4d':'#d7c48e');}
    p.box(wx+3,front-31,ww-6,2,'#bfd4bc');p.box(wx+Math.floor(ww/2),front-33,2,18,'#e9d2a2');
    p.poly([[wx+5,front-30],[wx+13,front-30],[wx+5,front-22]],'#d2e2c6');
    p.box(wx-5,front-13,ww+10,4,'#dfc294');p.box(wx-3,front-9,ww+6,2,'#7d6649');
    // Exposed fasteners and hinges are intentionally 1–2px accents, not flat panels.
    for(const hx of [xx+5,xx+faceW-8])for(const hy of [front-34,front-18]){p.box(hx,hy,3,6,'#5f6b60');p.box(hx+1,hy+1,1,1,'#c4c8a6');}
  }
  p.layer(front+3);
  for (const xx of [mid - doorW / 2 - 4, mid + doorW / 2]) {
    p.box(xx-1, front - 54, 7, 56, '#594833'); p.box(xx + 1, front - 52, 2, 51, colors.trim);
    p.box(xx,front-4,5,7,'#b4a381');p.box(xx+1,front-2,3,2,'#ded0a4');
    p.line(xx+1,front-44,xx+4,front-39,'#9f815a');p.box(xx+3,front-20,2,6,'#605840');
  }
  p.box(mid-28,front-55,56,5,'#d9bb87');p.box(mid-28,front-50,56,2,'#8f714b');
  p.box(mid - 24, front - 1, 48, 2, '#cdb88c');
  lantern(p, mid-39, front-38); lantern(p, mid+30, front-38);
}

function forgeInterior(p: Paint, w: number, d: number) {
  const left = 38, right = w + 24, front = d + 64, mid = 24 + w / 2;
  p.layer(118);
  // Refractory brick furnace with a dark cavity, bright coals and a vent hood.
  p.shade(left-6,105,72,18);
  p.frame(left, 56, 57, 62, '#a16649', '#543d32');
  for (let y = 59; y < 115; y += 9) {
    p.box(left + 2, y + 7, 53, 1, '#654937');
    for (let x = left + 5 + (y % 2) * 7; x < left + 54; x += 17) p.box(x, y, 1, 7, '#77513b');
  }
  p.frame(left + 10, 71, 37, 32, '#40342b', '#d19a62', 3);
  p.box(left + 15, 88, 27, 9, '#ce6037'); p.box(left + 20, 80, 7, 17, '#f0ad4c');
  p.box(left + 30, 84, 7, 13, '#ffe4a0'); p.box(left + 16, 96, 25, 2, '#ffc86c');
  p.poly([[left+10,74],[left+18,65],[left+39,65],[left+47,74]],'#cc9162');
  p.poly([[left+16,75],[left+22,70],[left+35,70],[left+41,75]],'#302e25');
  p.box(left+17,99,26,3,'#542e28');
  for(let i=0;i<7;i++){p.box(left+16+i*4,96+(i%2),3,2,i%2?'#f3bd68':'#b24e2d');}
  p.box(left+4,110,49,5,'#69685b');p.box(left+6,109,45,2,'#c0b69a');
  p.poly([[left - 1, 55], [left + 11, 44], [left + 45, 44], [left + 58, 55]], '#64716b');
  p.box(left + 14, 28, 29, 17, '#7d8980'); p.box(left + 18, 29, 3, 15, '#a6afa0');
  p.box(left+22,30,1,12,'#5f6d63');p.bolts(left+14,28,29,17);
  p.line(left+58,63,left+65,63,'#7d8975',4);p.line(left+64,63,left+64,96,'#7d8975',4);
  p.frame(left+60,88,10,12,'#b9ac79','#5c6655',1);p.box(left+63,91,4,2,'#e2d59d');
  // Back peg board carries upgraded hoes, a hammer and carefully labelled metal ingots.
  p.layer(68);
  p.frame(109, 26, Math.max(62, w - 134), 36, '#8f7050');
  for(let yy=29;yy<61;yy+=5)for(let xx=112;xx<w-28;xx+=6)p.box(xx,yy,1,1,'#4f4937');
  for (let x = 117; x < w - 21; x += 23) tool(p, x, 35, x % 2 ? 'hoe' : 'hammer');
  p.layer(102);
  shelf(p, right - 74, 47, 56, 2, true);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) {
    const x = right - 64 + i * 14, y = 58 + r * 22;
    p.poly([[x, y + 7], [x + 2, y + 2], [x + 11, y + 2], [x + 13, y + 7]], r ? '#b7bfc0' : '#c68d53');
    p.box(x, y + 7, 13, 4, r ? '#71858c' : '#8f603b');
  }
  // Anvil and stump are in the left bay, away from the main approach.
  p.layer(174);p.shade(39,159,61,16);
  p.frame(44, 145, 43, 25, '#8a694b'); p.box(47, 149, 4, 18, '#ba935f');
  p.oval(46,142,39,13,'#bb986b');p.oval(53,146,25,6,'#92714d');p.line(58,153,58,166,'#544933');
  p.poly([[41, 133], [86, 133], [94, 138], [82, 143], [72, 143], [74, 151], [53, 151], [55, 143], [43, 141]], '#5c7076');
  p.box(44, 132, 42, 3, '#b7c4bd'); p.box(58, 144, 11, 3, '#8a9b98');
  p.poly([[44,135],[78,135],[87,138],[76,140],[47,139]],'#92a5a3');
  p.box(51,134,4,2,'#526668');p.line(63,136,75,136,'#e4e4c9');tool(p,91,155,'hammer',3);
  // Grinding wheel, pedal and catch tray.
  p.layer(front-34);p.shade(42,front-43,54,13);
  p.box(49,front-62,5,27,'#435c55');p.box(80,front-62,5,27,'#435c55');
  p.line(51,front-37,81,front-58,'#718372',2);
  p.oval(47,front-78,37,34,'#485851');p.oval(50,front-77,33,30,'#a7b5a6');p.oval(55,front-73,25,24,'#d1cdb0');
  p.oval(62,front-66,10,10,'#718681');p.oval(65,front-63,4,4,'#e3ddbd');
  p.line(68,front-60,85,front-58,'#6b7663',2);p.box(82,front-60,4,8,'#aa8355');
  p.frame(42,front-43,48,7,'#8a9b89','#445d50',1);p.box(57,front-31,18,4,'#506256');
  p.layer(172);
  bench(p, right - 83, 137, 62, 28, true); tool(p, right - 63, 128, 'hammer', 8);
  p.frame(right - 72, 147, 17, 12, '#66847c'); p.box(right - 66, 150, 4, 2, '#d9d7b3');
  p.box(right-42,134,13,10,'#536d67');p.box(right-44,130,17,4,'#bac9ba');p.line(right-37,142,right-37,153,'#d0cfaa',2);p.box(right-43,151,15,2,'#a8b8a6');
  p.layer(front-36);
  p.frame(right - 76, front - 71, 54, 32, '#5a766b');
  for (let y = front - 66; y < front - 41; y += 9) { p.box(right - 73, y, 48, 1, '#a7b59c'); p.box(right - 53, y + 2, 8, 2, '#d5c791'); }
  p.box(right-73,front-71,47,2,'#b8c2aa');p.bolts(right-76,front-71,54,32);
  p.frame(right-70,front-82,17,10,'#baae75','#665b3e',1);p.box(right-46,front-81,17,9,'#8fa198');
  p.layer(112);
  bench(p, mid - 29, 88, 67, 18);
  p.frame(mid - 22, 79, 19, 13, '#e7d7a7'); p.box(mid - 19, 82, 12, 2, '#9b8060');
  p.box(mid+8,81,13,5,'#a3aaa1');p.box(mid+11,79,7,2,'#d9d6b8');
}

function seedInterior(p: Paint, w: number, d: number) {
  const right = w + 24, front = d + 64, mid = 24 + w / 2;
  p.layer(83);
  shelf(p, 39, 32, w - 30, 2);
  const colors = ['#a3b96b', '#c87350', '#d6b467', '#9e879d', '#bfa06f'];
  for (let row = 0; row < 2; row++) for (let x = 47, i = 0; x < right - 20; x += 23, i++) {
    p.frame(x, 39 + row * 22, 15, 14, '#e5cf94', '#7b694a', 1);
    p.box(x + 3, 43 + row * 22, 9, 6, colors[(i + row) % colors.length]);
    p.box(x + 6, 40 + row * 22, 2, 3, '#4f7048'); p.box(x + 3, 51 + row * 22, 8, 1, '#886b45');
  }
  // Slanted nursery trays, each with different stages of seedlings.
  for (let row = 0; row < 3; row++) {
    const y = 111 + row * 35;p.layer(y+29);p.shade(36,y+19,63,12); p.frame(41, y, 52, 24, '#77674a');
    p.poly([[42,y+1],[90,y+1],[86,y-6],[46,y-6]],'#b29262');p.box(44,y+21,46,3,'#c3a46d');
    for (let k = 0; k < 4; k++) {
      const x = 46 + k * 11; p.box(x, y + 9, 8, 9, '#453c2c');
      p.box(x + 3, y + 3, 2, 10, '#6d964f'); p.box(x, y + 4, 4, 3, '#9cbe68'); p.box(x + 4, y + 1, 4, 4, '#83ac57');
      if(row>0){p.oval(x-1,y-4,6,8,'#759d4c');p.oval(x+4,y-7,7,9,'#a4bf68');p.box(x+4,y-5,1,9,'#d2d38b');}
      if(row===2){p.box(x+1,y-9,5,5,k%2?'#d1ae6a':'#b88992');p.box(x+2,y-8,2,2,'#f0d4a0');}
    }
    p.box(45, y + 18, 44, 2, '#ad8d5b');
  }
  // Bulk seed bins with scoop, rolled paper bags and a watering can.
  p.layer(142);
  crate(p, right - 80, 108, 54, 27); p.box(right - 74, 108, 42, 9, '#cfb46b');
  for (let x = right - 71; x < right - 33; x += 7) p.box(x, 111 + x % 3, 2, 2, '#eee0a1');
  p.line(right - 58, 112, right - 39, 102, '#c3c5a0', 2); p.box(right - 63, 110, 9, 5, '#eee1b4');
  p.layer(183);
  p.frame(right - 77, 150, 42, 29, '#d1bd8c', '#876a45');
  p.box(right - 73, 147, 34, 6, '#e2d3a4'); p.box(right - 65, 156, 17, 11, '#7b9b5f');
  p.line(right-73,150,right-68,172,'#b6a077');p.line(right-40,152,right-43,176,'#9f8862');
  p.frame(right-38,148,15,26,'#d8c391','#876e49',1);p.box(right-36,148,11,3,'#e8d7ac');p.box(right-33,157,5,8,'#a3ad63');
  p.layer(front-45);
  p.frame(right - 78, front - 66, 22, 19, '#6a9b96'); p.box(right - 75, front - 70, 16, 5, '#a0bab0');
  p.line(right - 57, front - 60, right - 41, front - 67, '#80aaa0', 4); p.box(right - 43, front - 70, 6, 8, '#b9ccb4');
  p.frame(right-83,front-65,8,12,'#6a9b96','#b9cab2',2);p.box(right-73,front-62,2,10,'#d0d7b7');
  p.layer(front-7);pot(p, 43, front - 32, '#7ea352', true); pot(p, right - 47, front - 28, '#7ea352', true);
  p.layer(126);
  bench(p, mid - 33, 100, 72, 18);
  // Brass scale and a small ledger on the counter.
  p.box(mid - 21, 88, 4, 15, '#aa914d'); p.line(mid - 33, 89, mid - 5, 89, '#bcaa68', 2);
  p.poly([[mid - 35, 94], [mid - 22, 94], [mid - 26, 98], [mid - 31, 98]], '#d3bd7d');
  p.poly([[mid - 16, 94], [mid - 3, 94], [mid - 7, 98], [mid - 12, 98]], '#d3bd7d');
  p.frame(mid + 14, 91, 17, 12, '#e8d9ad', '#96784c', 1);
}

function machineInterior(p: Paint, w: number, d: number) {
  const right = w + 24, front = d + 64, mid = 24 + w / 2;
  p.layer(64);
  p.frame(40, 26, w - 32, 36, '#758d89');
  for (let y = 29; y < 59; y += 5) p.box(43, y, w - 38, 1, '#c0cbb7');
  p.frame(49, 37, 53, 20, '#d5d5ac'); p.text('部件', 75, 47, 12, '#42665c');
  for (let i = 0; i < 4; i++) {
    const x = 116 + i * 28;
    p.box(x, 38, 18, 4, '#b1c4b9'); p.box(x + 4, 42, 4, 14, '#627a78'); p.box(x - 2, 52, 24, 4, '#d2c083');
  }
  // Electric garden tractor: compact forward bonnet, driver's seat, steering and visible four wheels.
  const tx = 42, ty = front - 116;
  p.layer(ty+93);p.shade(tx-7,ty+72,100,24);
  p.box(tx + 5, ty + 8, 14, 25, '#303f3c'); p.box(tx + 64, ty + 8, 14, 25, '#303f3c');
  p.box(tx + 1, ty + 60, 18, 30, '#303f3c'); p.box(tx + 65, ty + 60, 18, 30, '#303f3c');
  for (const x of [tx + 3, tx + 67]) for (let y = ty + 65; y < ty + 87; y += 7) p.box(x, y, 12, 2, '#728075');
  p.frame(tx + 17, ty + 4, 48, 77, '#698b70', '#3c5446');
  p.box(tx + 21, ty + 8, 40, 4, '#b2c095'); p.box(tx + 22, ty + 15, 38, 22, '#8ca17b');
  for (let x = tx + 26; x < tx + 57; x += 5) p.box(x, ty + 20, 2, 10, '#50685b');
  p.frame(tx + 26, ty + 46, 29, 22, '#514936'); p.box(tx + 27, ty + 44, 27, 7, '#8e7850');
  p.frame(tx + 32, ty + 35, 18, 11, '#334b48', '#bac7a6', 2);
  p.box(tx + 19, ty + 71, 44, 5, '#c4ad6d'); p.box(tx + 20, ty + 9, 6, 6, '#f1d895'); p.box(tx + 55, ty + 9, 6, 6, '#f1d895');
  // Fender bevels, sloped bonnet, wheel hubs and chassis make it read as a vehicle, not a green box.
  p.poly([[tx+18,ty+6],[tx+24,ty-3],[tx+58,ty-3],[tx+64,ty+6]],'#b5c391');
  p.box(tx+24,ty-1,34,2,'#d6d5a4');p.box(tx+30,ty+5,21,2,'#8d9d6c');
  p.box(tx+13,ty+10,6,25,'#9aaf82');p.box(tx+64,ty+10,6,25,'#69886b');
  for(const xx of [tx+7,tx+69]){p.oval(xx,ty+17,9,12,'#80978a');p.oval(xx+2,ty+20,5,6,'#c7c9a4');p.oval(xx-3,ty+69,13,15,'#879d8b');p.oval(xx,ty+73,7,7,'#d1c7a0');}
  p.frame(tx+25,ty+46,31,21,'#544938','#262e29',3);p.box(tx+29,ty+49,23,2,'#ad9162');
  p.oval(tx+30,ty+29,22,15,'#283d38');p.oval(tx+33,ty+31,16,10,'#859986');p.oval(tx+36,ty+33,10,6,'#3d5447');
  p.line(tx+41,ty+36,tx+41,ty+49,'#637c65',3);p.box(tx+23,ty+70,35,4,'#617456');
  p.box(tx+66,ty+43,3,18,'#4b6250');p.box(tx+64,ty+42,7,4,'#cfab67');
  p.box(tx+20,ty+82,43,5,'#455c4b');p.box(tx+34,ty+86,15,6,'#b2af87');
  p.line(tx+6,ty+56,tx+15,ty+51,'#b2b494',2);p.line(tx+67,ty+51,tx+79,ty+56,'#b2b494',2);
  p.bolts(tx+20,ty+14,41,22);
  // A tyre stand and a wall-mounted hose reel with fittings.
  p.layer(112);
  p.frame(43, 78, 67, 30, '#716a4b');
  for (let i = 0; i < 3; i++) { const x = 49 + i * 19;p.oval(x,68,17,29,'#313d35');p.oval(x+3,71,11,23,'#667568');p.oval(x+5,75,7,15,'#b8b28b');p.oval(x+7,79,3,8,'#546b5b'); for(let yy=72;yy<95;yy+=6)p.box(x,yy,3,2,'#89917a');}
  p.layer(133);
  p.frame(right - 78, 80, 53, 44, '#8a9c7a');
  for (let inset = 0; inset < 13; inset += 3) p.oval(right - 72 + inset, 85 + inset, 40 - 2 * inset, 31 - 2 * inset, inset%2?'#a9b192':'#3f6e61');
  p.oval(right-57,97,11,8,'#bdbe91');p.box(right-79,91,4,25,'#5a6b53');
  p.line(right - 35, 113, right - 27, 130, '#456d5c', 3); p.box(right - 30, 128, 9, 5, '#c9bd83');
  // Pressurised water tank with a readable level strip and three sprinkler heads.
  p.layer(194);p.shade(right-82,180,62,16);
  p.frame(right - 76, 145, 47, 42, '#8caaa4', '#4c6965', 2);
  p.oval(right-76,137,47,17,'#657f73');p.oval(right-73,138,41,12,'#c3d0b6');p.oval(right-60,140,16,5,'#8ca697');
  p.oval(right-76,179,47,13,'#56776c');p.box(right-73,157,41,2,'#b1c1aa');p.box(right-73,174,41,2,'#b1c1aa');
  p.box(right - 70, 153, 5, 26, '#5e8d91');p.box(right - 68, 165, 2, 12, '#a6d0c3');
  p.oval(right-49,151,13,13,'#d5d3af');p.oval(right-47,153,9,9,'#5c7364');p.line(right-43,158,right-40,154,'#e0ce99');
  p.line(right-29,176,right-20,176,'#a7b6a1',3);p.box(right-23,170,3,10,'#656f52');p.box(right-27,169,11,2,'#c9985a');
  p.layer(front-35);
  bench(p, right - 83, front - 63, 62, 20, true);
  for (let i = 0; i < 3; i++) { const x = right - 73 + i * 18; p.box(x + 3, front - 71, 3, 12, '#7c9390'); p.box(x - 1, front - 72, 12, 4, '#c7ccb0'); p.box(x + 1, front - 59, 8, 3, '#507a6e'); }
  p.layer(115);bench(p, mid - 31, 89, 64, 18, true);
  p.frame(mid + 5, 78, 22, 14, '#d0c194'); p.box(mid + 8, 82, 15, 1, '#6b7564'); p.box(mid + 8, 86, 9, 1, '#6b7564');
}

function kitchenInterior(p: Paint, w: number, d: number) {
  const right = w + 24, front = d + 64, mid = 24 + w / 2;
  p.layer(81);
  shelf(p, 40, 27, w - 32, 2);
  for (let x = 49, i = 0; x < right - 20; x += 22, i++) jar(p, x, 37, i % 2 ? '#bc7044' : '#9c5360');
  for (let x = 49; x < right - 20; x += 24) {
    p.box(x, 63, 16, 9, '#d2a45d'); p.box(x + 2, 61, 12, 3, '#edca83');
    p.line(x + 3, 63, x + 6, 67, '#9d713f'); p.line(x + 9, 63, x + 12, 67, '#9d713f');
  }
  // Floor-standing flour mill with hopper, turning wheel and paper flour sack.
  p.layer(176);p.shade(37,157,74,18);
  p.frame(42, 114, 49, 48, '#c0bfa3', '#626757');
  p.poly([[46, 92], [86, 92], [78, 113], [54, 113]], '#9eaca0');
  p.box(45, 91, 42, 4, '#d8d6b7'); p.box(55, 111, 22, 6, '#5e786d');
  p.frame(49, 122, 31, 24, '#8c9b8a', '#d9d7b7', 3); p.box(62, 129, 6, 9, '#5e7567');
  p.box(87, 137, 9, 3, '#5d6958'); p.frame(84, 149, 21, 24, '#e4d1a0', '#9a815c'); p.box(88, 158, 13, 5, '#a5ab72');
  p.oval(49,119,32,30,'#5e6e5d');p.oval(52,120,26,26,'#c5c5a3');p.oval(56,124,18,18,'#929e83');p.oval(61,129,8,8,'#5e7561');
  p.line(65,133,78,142,'#c7c7a0',2);p.box(76,140,4,9,'#a17c4d');p.box(46,153,34,3,'#7d917a');
  p.line(51,95,57,108,'#d8dac0');p.line(80,96,75,108,'#526d64');p.speckle(55,95,22,8,'#e1c785',3,20);
  p.line(87,152,90,169,'#b6a47a');p.line(101,152,99,169,'#bea77d');
  // Small oven: warm interior and two bread rolls, below a riveted extractor.
  p.layer(front-32);p.shade(35,front-43,75,15);
  p.frame(42, front - 73, 60, 37, '#74938c', '#425f58');
  p.frame(48, front - 67, 47, 22, '#554a35', '#c4c9aa');
  p.box(52, front - 55, 38, 6, '#aa7141'); p.box(55, front - 59, 13, 6, '#edc27b'); p.box(73, front - 59, 13, 6, '#edc27b');
  p.box(49, front - 42, 44, 2, '#d6caa0');
  p.poly([[42, front - 91], [50, front - 104], [92, front - 104], [101, front - 91]], '#a5b3a5');
  p.box(43, front - 91, 57, 4, '#d2d5b8');
  p.box(48,front-72,47,4,'#d4d4b6');for(let i=0;i<4;i++){p.oval(49+i*12,front-70,6,6,'#3d5b53');p.box(51+i*12,front-69,1,3,'#d3c394');}
  p.box(48,front-47,48,3,'#344e46');p.box(53,front-46,38,2,'#ced3b3');
  for(let xx=49;xx<96;xx+=7)p.box(xx,front-36,3,2,'#a8bca5');
  p.box(62,front-118,19,15,'#92a694');p.box(62,front-118,3,15,'#ccd3b5');
  // Stainless sink, faucet and hanging towel in the right bay.
  p.layer(142);
  bench(p, right - 82, 108, 61, 25, true); p.frame(right - 73, 111, 31, 14, '#617f78', '#c5cfbd');
  p.line(right - 48, 109, right - 48, 101, '#c5d1bf', 3); p.line(right - 48, 101, right - 58, 101, '#c5d1bf', 3);
  p.box(right - 32, 117, 7, 19, '#d6bc7c'); p.box(right - 30, 120, 2, 14, '#eee1b8');
  p.oval(right-65,114,17,8,'#87aaa1');p.box(right-59,117,5,2,'#4d7167');p.box(right-31,104,8,7,'#c4b26d');p.box(right-29,100,4,4,'#7b9877');
  p.layer(189);
  bench(p, right - 82, 158, 61, 24); jar(p, right - 69, 146); jar(p, right - 51, 146, '#9d5368');
  p.frame(right - 32, 151, 10, 10, '#d7cca1');
  p.oval(right-80,150,21,8,'#c8c6a0');p.box(right-72,147,8,3,'#d2a05e');p.box(right-68,148,5,1,'#f0cd8a');
  p.layer(front-28);
  crate(p, right - 82, front - 56, 31, 22, '#bc7751'); crate(p, right - 48, front - 56, 28, 22, '#80a157');
  p.layer(127);
  bench(p, mid - 32, 101, 68, 18);
  p.frame(mid - 20, 92, 20, 10, '#d2c99c'); p.box(mid - 16, 89, 12, 5, '#e5b46f');
  p.frame(mid + 8, 88, 16, 16, '#d7d5b3'); p.box(mid + 12, 90, 8, 5, '#708c77');
}

function paintRoof(p: Paint, kind: FarmWorksKind, w: number, d: number, name: string, colors: Palette) {
  const left=15,right=w+33,mid=24+w/2,top=20,bottom=d+20,ridge=78;
  const mainRight=kind==='seeds'?right-61:right;
  const outer=[[left+11,top],[mainRight-11,top],[mainRight,ridge-4],[mainRight+3,bottom],[left-3,bottom],[left,ridge-4]];
  p.poly(outer.map(([x,y])=>[x+4,y+7]),'rgba(37,35,28,.3)');p.poly(outer,'#3e3b2e');
  // True roof planes, with a bright long south pitch, darker north pitch and shaded hip ends.
  const north=[[left+13,top+3],[mainRight-13,top+3],[mainRight-21,ridge],[left+21,ridge]];
  const south=[[left+21,ridge+2],[mainRight-21,ridge+2],[mainRight-2,bottom-4],[left+2,bottom-4]];
  p.poly(north,colors.dark);p.poly(south,colors.roof);
  p.poly([[left+2,ridge-4],[left+13,top+3],[left+21,ridge],[left+2,bottom-4]],kind==='seeds'?'#759268':'#ad7655');
  p.poly([[mainRight-13,top+3],[mainRight-2,ridge-4],[mainRight-2,bottom-4],[mainRight-21,ridge]],colors.dark);
  const texture=(points:number[][], y0:number,y1:number, lit:boolean)=>{
    const c=p.c;c.save();c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.clip();
    if(kind==='machines'){
      for(let x=left+5;x<mainRight;x+=13){p.line(x,y0,x+7,y1,lit?'#9aafb0':'#6a858b',2);p.line(x+3,y0,x+10,y1,colors.dark,2);p.line(x+5,y0,x+12,y1,lit?'#6e8991':'#455f67');}
      for(let yy=y0+5;yy<y1;yy+=27)for(let x=left+12;x<mainRight-5;x+=26)p.box(x,yy,2,2,'#b8c5b4');
    }else{
      for(let yy=y0+1,row=0;yy<y1;yy+=10,row++){
        for(let xx=left-9+(row%2)*10;xx<mainRight+8;xx+=20){
          p.box(xx,yy,19,8,lit?colors.roof:colors.dark);
          p.line(xx+1,yy,xx+17,yy,lit?colors.light:colors.roof);
          p.line(xx,yy+7,xx+18,yy+7,lit?colors.dark:'#3d4136');
          p.box(xx+1,yy+2,1,5,lit?colors.light:colors.roof);
          p.box(xx+17,yy+2,1,5,colors.dark);
          if((xx+yy)%7===0)p.line(xx+8,yy+3,xx+12,yy+4,lit?'#d9ad7f':'#907453');
        }
      }
      p.speckle(left+6,y0,mainRight-left-12,y1-y0,lit?'rgba(234,203,150,.18)':'rgba(35,42,33,.16)',23,95);
    }
    c.restore();
  };
  texture(north,top+3,ridge,false);texture(south,ridge+2,bottom-4,true);
  p.line(left+12,top+1,mainRight-12,top+1,colors.light,2);
  p.line(left+21,ridge,mainRight-21,ridge,colors.dark,6);p.line(left+20,ridge-1,mainRight-20,ridge-1,'#d1ba8b',2);
  for(let x=left+22;x<mainRight-20;x+=13){p.box(x,ridge+1,11,2,colors.light);p.box(x+11,ridge,1,5,colors.dark);}
  p.line(left+1,ridge-4,left-2,bottom-3,'#e0c69a',2);
  p.line(mainRight-1,ridge-4,mainRight+2,bottom-3,'#64715b',3);
  // Deep eaves, visible rafter tails and copper gutter/downspout.
  p.box(left-4,bottom-3,mainRight-left+8,6,'#4d4936');p.box(left-3,bottom-3,mainRight-left+6,2,colors.light);
  for(let x=left+5;x<mainRight-4;x+=17){p.box(x,bottom+2,4,5,'#816848');p.box(x,bottom+2,3,1,'#c5a36e');}
  p.line(mainRight+3,top+18,mainRight+7,bottom+9,'#5c766b',3);p.box(mainRight+3,bottom+9,10,3,'#94a28a');
  if(kind==='forge'){
    // Prominent stepped chimney, with a brick side plane and metal flashing around its base.
    const cx=left+36,cy=22;
    p.poly([[cx-6,cy+44],[cx+37,cy+44],[cx+44,cy+55],[cx-10,cy+55]],'#6d7264');
    p.poly([[cx+27,cy],[cx+38,cy+7],[cx+38,cy+47],[cx+27,cy+42]],'#6f4a38');
    p.frame(cx,cy,28,44,'#a86849','#583e30',1);
    for(let yy=cy+4,row=0;yy<cy+43;yy+=7,row++){p.box(cx+1,yy+5,26,1,'#6e4b36');for(let xx=cx+3+(row%2)*6;xx<cx+27;xx+=13){p.box(xx,yy,1,5,'#6d4937');p.box(xx+1,yy,9,1,'#d49b6a');}}
    p.poly([[cx-4,cy-4],[cx+27,cy-4],[cx+39,cy+3],[cx+8,cy+3]],'#d0ab78');
    p.box(cx-4,cy-2,33,6,'#b98a5d');p.box(cx+2,cy-1,22,3,'#3a352b');p.line(cx+29,cy,cx+38,cy+5,'#856346',3);
    // A small vent dormer breaks the broad roof and hints at a working forge below.
    p.poly([[mid-26,132],[mid,107],[mid+27,132],[mid+27,157],[mid-26,157]],'#a77b53');
    p.frame(mid-15,129,30,23,'#41584e','#dcc18b',3);
    for(let yy=134;yy<150;yy+=4)p.box(mid-11,yy,22,1,'#a4b8a1');
    p.line(mid-31,132,mid,103,'#3e4938',5);p.line(mid,103,mid+32,132,'#3e4938',5);
    p.line(mid-31,129,mid,100,'#c4a373',2);p.line(mid,100,mid+32,129,'#c4a373',2);
  }else if(kind==='seeds'){
    // A full right-hand lean-to greenhouse, with visible plants behind the glass.
    const gx=mainRight-4,gy=54,gr=right+3,gb=bottom+4;
    p.poly([[gx,gy],[gr-8,gy+8],[gr+4,gb],[gx,gb]],'#4c7665');
    p.poly([[gx+3,gy+4],[gr-11,gy+12],[gr,gb-3],[gx+3,gb-3]],'#86b6a1');
    for(let yy=gy+21;yy<gb-10;yy+=33)for(let xx=gx+9;xx<gr-8;xx+=18){p.oval(xx-3,yy+6,13,8,'#5e8d58');p.box(xx+2,yy,2,11,'#8ba967');p.oval(xx-1,yy-3,10,7,'#adc77d');}
    p.poly([[gx+5,gy+6],[gx+20,gy+8],[gr-5,gb-5],[gr-21,gb-5]],'rgba(213,238,212,.35)');
    for(let yy=gy+4;yy<gb;yy+=27){p.line(gx+1,yy,gr,yy+6,'#d1d6b1',3);p.line(gx+1,yy+3,gr,yy+9,'#698675');}
    for(let xx=gx;xx<gr;xx+=18)p.line(xx,gy,xx+8,gb,'#d4d8b5',3);
    p.line(gx,gy,gr-6,gy+8,'#e9dfb6',3);p.line(gr-6,gy+8,gr+4,gb,'#d4d8b5',3);p.box(gx,gb,gr-gx+6,5,'#486951');
    // Louvred roof vent above the main nursery.
    p.poly([[left+39,112],[left+68,94],[left+97,112],[left+97,133],[left+39,133]],'#a7bf91');
    p.frame(left+48,112,40,16,'#4f775a','#e1d4a3',2);for(let yy=116;yy<126;yy+=3)p.box(left+52,yy,32,1,'#a8c3a0');
    p.line(left+35,113,left+68,90,'#365c46',4);p.line(left+68,90,left+102,113,'#365c46',4);
  }else if(kind==='machines'){
    // Raised clerestory and open-bay canopy give the machinery shop a workshop silhouette.
    const hx=mid-57,hy=94;
    p.poly([[hx-5,hy+17],[hx+9,hy],[hx+111,hy],[hx+124,hy+17]],'#486571');
    p.box(hx,hy+16,118,27,'#b7c1b1');p.frame(hx+7,hy+21,104,17,'#48676d','#d3d6b7',2);
    for(let xx=hx+24;xx<hx+109;xx+=22)p.box(xx,hy+23,2,13,'#c8d1b4');
    p.line(hx-7,hy+16,hx+125,hy+16,'#c2c9b1',3);p.line(hx+9,hy,hx+111,hy,'#afbfad',2);
    p.poly([[mid-65,bottom-10],[mid+65,bottom-10],[mid+76,bottom+10],[mid-76,bottom+10]],'#6c8b8e');
    for(let xx=mid-62;xx<mid+65;xx+=13)p.line(xx,bottom-8,xx+3,bottom+8,'#bed0ba',2);
    p.box(mid-76,bottom+9,152,4,'#3e585c');
    // Open shutter housing: no closed roller door drawn over the usable entrance.
    p.box(mid-45,bottom+13,90,7,'#4a625c');for(let xx=mid-43;xx<mid+42;xx+=7)p.box(xx,bottom+14,5,2,'#9fb0a0');
  }else{
    // Kitchen exhaust stack, pipe elbows and a small dormer preparation window.
    const vx=right-59,vy=28;
    p.poly([[vx,vy+20],[vx+23,vy+20],[vx+32,vy+33],[vx-8,vy+33]],'#a8b8a8');
    p.frame(vx+3,vy,19,25,'#9baea3','#596f61',2);p.box(vx+6,vy+2,3,20,'#d3d9bd');
    p.frame(vx-4,vy-4,33,8,'#b9c6b0','#5c7363',1);p.box(vx+1,vy-2,23,2,'#dce1c1');
    p.line(vx+22,vy+20,vx+39,vy+27,'#617b6b',5);p.line(vx+38,vy+27,vx+38,vy+49,'#617b6b',5);
    p.poly([[left+34,127],[left+68,101],[left+103,127],[left+103,154],[left+34,154]],'#dec89e');
    p.frame(left+44,125,49,23,'#6d9d94','#80664a',3);p.box(left+67,128,3,17,'#e5d3aa');
    p.poly([[left+48,129],[left+61,129],[left+48,141]],'#c3ded0');
    p.line(left+29,128,left+68,96,'#80513c',5);p.line(left+68,96,left+108,128,'#80513c',5);
    p.line(left+28,125,left+68,93,'#e1b182',2);p.line(left+68,93,left+109,125,'#e1b182',2);
  }
  // A gabled entrance porch with timber diagonals gives every shop a recognisable front, not a flat giant tile.
  if(kind!=='machines'){
    const gy=bottom-7;
    p.poly([[mid-43,gy],[mid,gy-30],[mid+43,gy],[mid+43,gy+9],[mid-43,gy+9]],colors.trim);
    p.poly([[mid-40,gy],[mid,gy-27],[mid,gy+6]],'#b29264');
    p.line(mid-48,gy,mid,gy-34,colors.dark,5);p.line(mid,gy-34,mid+48,gy,colors.dark,5);
    p.line(mid-48,gy-3,mid,gy-37,colors.light,2);p.line(mid,gy-37,mid+48,gy-3,colors.light,2);
    p.line(mid,gy-24,mid,gy+3,'#7b6040',3);p.line(mid-33,gy+2,mid,gy-19,'#947249',2);p.line(mid,gy-19,mid+33,gy+2,'#947249',2);
    if(kind==='forge'){p.line(mid-10,gy-9,mid+9,gy+5,'#636e61',3);p.line(mid+9,gy-9,mid-9,gy+5,'#636e61',3);}
    if(kind==='seeds'){p.oval(mid-6,gy-14,13,9,'#729b59');p.line(mid,gy-7,mid,gy+3,'#557b43',2);}
    if(kind==='kitchen'){p.oval(mid-13,gy-12,26,13,'#b7894e');p.line(mid-7,gy-10,mid-3,gy-4,'#ecd1a0');p.line(mid+3,gy-10,mid+7,gy-4,'#ecd1a0');}
  }
  const signW=Math.min(w-72,Math.max(100,name.length*16+19)),sy=bottom+2;
  p.box(mid-signW/2+3,sy+4,signW,24,'rgba(44,38,27,.25)');
  p.frame(mid-signW/2,sy,signW,24,'#dbc18d','#4a4231',2);p.box(mid-signW/2+3,sy+3,signW-6,1,'#f0ddb0');
  p.box(mid-signW/2+3,sy+20,signW-6,1,'#a98957');p.text(name,mid,sy+12,16,kind==='seeds'?'#3d654b':'#57422e');
  for(const xx of [mid-signW/2+5,mid+signW/2-7])p.box(xx,sy+11,2,2,'#887447');
}

/** The anchor is the front doorway's centre, on the floor; callers may fade only the roof. */
export function farmWorksArt(kind: FarmWorksKind, widthM: number, depthM: number, name: string): {
  floor: HTMLCanvasElement; body: HTMLCanvasElement; roof: HTMLCanvasElement; ax: number; ay: number;
  interiorParts: FarmWorksInteriorPart[];
  staff: FarmWorksStaff;
} {
  const w = Math.round(widthM * S), d = Math.round(depthM * S), cw = w + 48, ch = d + 100;
  const floor = canvas(cw, ch), body = canvas(cw, ch), roof = canvas(cw, ch);
  const interiorParts: FarmWorksInteriorPart[] = [];
  const f = new Paint(floor.c), p = new Paint(body.c,interiorParts,cw,ch), r = new Paint(roof.c), colors = PALETTES[kind];
  const x = 24, y = 64, front = y + d, mid = x + w / 2;
  // Neat but lived-in thresholds, small brick apron and a floor pattern visible when the roof lifts.
  f.box(x - 7, front - 2, w + 14, 19, '#746649'); f.box(x - 5, front, w + 10, 15, '#b5a081');
  for (let yy = front + 1; yy < front + 15; yy += 7) for (let xx = x - 4 + (yy % 2) * 7; xx < x + w + 3; xx += 17) {
    f.box(xx, yy, Math.min(15, x + w + 3 - xx), 5, '#c9b494');
  }
  f.frame(x, y, w, d, colors.floor, '#69614b', 2);
  if (kind === 'seeds') {
    for (let yy = y + 3, n = 0; yy < front - 2; yy += 11, n++) {
      f.box(x + 2, yy, w - 4, 1, colors.floorLight); f.box(x + 2, yy + 9, w - 4, 1, '#896b47');
      for (let xx = x + 8 + n % 3 * 19; xx < x + w - 3; xx += 58) f.box(xx, yy, 1, 9, '#94794d');
    }
  } else {
    for (let yy = y + 3, row = 0; yy < front - 2; yy += 16, row++) for (let xx = x + 3, col = 0; xx < x + w - 2; xx += 16, col++) {
      const light=(row*7+col*3)%11===0;
      f.box(xx, yy, Math.min(15,x + w - 2 - xx), Math.min(15,front - 2 - yy), light?colors.floorLight:colors.floor);
      f.box(xx + 1, yy + 1, Math.min(12,x+w-4-xx), 1, kind==='kitchen'?'#d7c7a6':'#a6aaa0');
      f.box(xx+2,yy+14,Math.min(11,x+w-5-xx),1,kind==='kitchen'?'#a29577':'#727d73');
      if((row+col)%7===0)f.line(xx+5,yy+7,xx+9,yy+9,kind==='kitchen'?'#c2b18b':'#7d867b');
    }
  }
  // Fine wear, darker work mats and a restrained central runner enrich the floor without obstructing it.
  f.speckle(x+13,y+12,w-26,d-24,kind==='seeds'?'#a58a5b':'rgba(59,60,42,.14)',31,Math.round(w*d/180));
  if(kind==='forge'){
    f.oval(33,90,71,105,'rgba(52,46,34,.22)');f.speckle(41,115,56,71,'#625d4c',43,55);
    for(let i=0;i<6;i++){f.box(43+i*7,174+(i%3)*4,4,2,'#abb4a4');}
  }
  if(kind==='machines'){
    f.box(36,125,94,106,'#677b67');
    for(let yy=129;yy<228;yy+=7)f.box(39,yy,87,1,'#71856b');
    f.box(38,126,3,103,'#c6b671');f.box(125,126,3,103,'#c6b671');
    for(let yy=129;yy<228;yy+=15){f.line(39,yy,46,yy+6,'#59694e',3);f.line(118,yy,125,yy+6,'#59694e',3);}
  }
  if(kind==='kitchen'){
    for(const xx of [40,w-62]){f.box(xx,139,55,18,'#9eae87');for(let yy=141;yy<155;yy+=3)f.box(xx+2,yy,51,1,'#6c8162');}
  }
  f.box(mid - 22, front - 10, 44, 8, kind === 'machines' ? '#5a7267' : '#8a7955');
  for (let yy = front - 9; yy < front - 2; yy += 3) f.box(mid - 20, yy, 40, 1, '#baa57a');
  f.box(mid - 27, front + 15, 54, 5, '#89724d'); f.box(mid - 24, front + 20, 48, 3, '#c7b086');
  roomShell(p, kind, w, d, colors);
  if (kind === 'forge') forgeInterior(p,w,d);
  else if (kind === 'seeds') seedInterior(p,w,d);
  else if (kind === 'machines') machineInterior(p,w,d);
  else kitchenInterior(p,w,d);
  // Tiny front details survive the roof fade and give the shops a shared campus identity.
  p.layer(front+18);
  if(kind==='seeds'){pot(p,x+10,front+1,'#83a45e',true);pot(p,x+w-27,front+1,'#a3b76e');}
  else if(kind==='forge'){p.frame(x+9,front-4,17,18,'#6b806e');p.box(x+12,front-2,11,3,'#b9c4a8');tool(p,x+17,front-23,'hoe',1);}
  else if(kind==='machines'){p.oval(x+7,front-5,24,26,'#35473a');p.oval(x+12,front,14,16,'#789174');p.oval(x+15,front+4,8,8,'#c6bf90');}
  else {pot(p,x+9,front+1,'#95b471');crate(p,x+w-35,front-4,25,17,'#c18b55');}
  paintRoof(r,kind,w,d,name,colors);
  interiorParts.sort((a,b)=>a.depthY-b.depthY);
  const staffAt: Record<FarmWorksKind,[number,number]>={forge:[mid+8,101],seeds:[mid+5,113],machines:[mid,102],kitchen:[mid+2,114]};
  const [staffX,staffY]=staffAt[kind];
  const staff: FarmWorksStaff={frames:staffFrames(kind),x:staffX,y:staffY,depthY:staffY};
  let staffDrawn=false;
  for(const part of interiorParts){
    if(!staffDrawn && part.depthY>staff.depthY){body.c.drawImage(staff.frames[0],staff.x-24,staff.y-64);staffDrawn=true;}
    body.c.drawImage(part.canvas,0,0);
  }
  if(!staffDrawn)body.c.drawImage(staff.frames[0],staff.x-24,staff.y-64);
  return { floor: floor.cv, body: body.cv, roof: roof.cv, ax: mid, ay: front, interiorParts, staff };
}

export function farmWorksAccent(kind: FarmWorksKind): number {
  return Number.parseInt(PALETTES[kind].accent.slice(1),16);
}
