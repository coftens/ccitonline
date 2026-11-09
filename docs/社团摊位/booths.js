/**
 * 社团展位（招新展位）像素原型 —— 34 个社团各一套。
 *
 * 这是设计稿的"可运行版本"：preview.html 用它把每个展位画出来核对。它和游戏里 apps/client/src/art/pix.ts 用同一套
 * 约定（16 px/米 地面、12 px/米 高度、Stardew 式 1 px 深色外描边、Fusion Pixel 12px 字体），移植到
 * art/clubs.ts 时只需把 Pix / hex / hash2 / textPixels 换成 pix.ts、noise.ts 里的同名函数。
 *
 * 每个展位分三层（移植时各是一个 StructurePart）：
 *   floor  地面层：地垫、舞池、红毯、地贴。depth = s.y − 2.5（低于主体），人站上去总是盖在它上面
 *   main   主体：桁架 / 背板 / 楣板 / 展台 / 两侧立件。depth = s.y（展位前沿）
 *   front  前景立件：站在地垫上的高物件（裁判椅、话筒架、踢靶…）。depth = 各自的 y
 * 画布坐标：展位前沿（世界 y = s.y）在第 G 行，地面往北 1 m = 往上 16 px，高度 1 m = 12 px。
 */
(function (global) {
  'use strict';

  // ───────────────────────── 像素工具（与 pix.ts / noise.ts 同义） ─────────────────────────
  const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
  const sh = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  function hash2(x, y, seed = 0) {
    let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  const OUTLINE = hex('#2b1d1a');
  const FONT = "12px 'Fusion Pixel 12px Proportional SC', sans-serif";

  class Pix {
    constructor(w, h) { this.w = w; this.h = h; this.d = new Uint8ClampedArray(w * h * 4); }
    set(x, y, c, k = 1) {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      const i = (y * this.w + x) * 4;
      this.d[i] = c[0] * k; this.d[i + 1] = c[1] * k; this.d[i + 2] = c[2] * k; this.d[i + 3] = 255;
    }
    rect(x0, y0, w, h, c, k = 1) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, c, k); }
    line(x0, y0, x1, y1, c, k = 1) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let i = 0; i <= n; i++) this.set(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c, k);
    }
    disc(cx, cy, r, c, k = 1) { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) this.set(cx + x, cy + y, c, k); }
    ring(cx, cy, r, c) { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const q = x * x + y * y; if (q <= r * r + r * 0.6 && q > (r - 1) * (r - 1) + (r - 1) * 0.6) this.set(cx + x, cy + y, c); } }
    ellipse(cx, cy, rx, ry, c, k = 1) { for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if ((x * x) / (rx * rx + 0.5) + (y * y) / (ry * ry + 0.5) <= 1) this.set(cx + x, cy + y, c, k); }
    filled(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.d[(y * this.w + x) * 4 + 3] > 0; }
    outline(c = OUTLINE) {
      const add = [];
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
        if (this.filled(x, y)) continue;
        if (this.filled(x - 1, y) || this.filled(x + 1, y) || this.filled(x, y - 1) || this.filled(x, y + 1)) add.push([x, y]);
      }
      for (const [x, y] of add) this.set(x, y, c);
    }
    toCanvas() {
      const cv = document.createElement('canvas');
      cv.width = this.w; cv.height = this.h;
      cv.getContext('2d').putImageData(new ImageData(this.d, this.w, this.h), 0, 0);
      return cv;
    }
  }

  const textCache = new Map();
  function textPixels(text) {
    if (textCache.has(text)) return textCache.get(text);
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d');
    ctx.font = FONT;
    const w = Math.ceil(ctx.measureText(text).width) + 2, h = 14;
    cv.width = w; cv.height = h;
    ctx.font = FONT; ctx.textBaseline = 'top'; ctx.fillStyle = '#000';
    ctx.fillText(text, 1, 1);
    const d = ctx.getImageData(0, 0, w, h).data;
    const on = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) on[i] = d[i * 4 + 3] > 200 ? 1 : 0;
    const r = { w, h, on };
    textCache.set(text, r);
    return r;
  }
  function drawText(p, text, cx, cy, c, shadow) {
    const t = textPixels(text);
    const x0 = Math.round(cx - t.w / 2), y0 = Math.round(cy - t.h / 2);
    if (shadow) for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (t.on[y * t.w + x]) p.set(x0 + x + 1, y0 + y + 1, shadow);
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (t.on[y * t.w + x]) p.set(x0 + x, y0 + y, c);
  }

  /** 小图标：字符网格 + 调色板（'.' 透明）。 */
  function icon(p, x, y, rows, pal) {
    rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.' && pal[ch]) p.set(x + i, y + j, pal[ch]); }));
  }

  // ───────────────────────── 展位骨架 ─────────────────────────
  const S = 16, Z = 12;
  /** 星级 → 展位宽（px）、背板高（px）。五星 4.4 m，四星 3.8 m，三星 3.2 m。 */
  const TIER = { 5: { W: 70, PH: 36 }, 4: { W: 60, PH: 34 }, 3: { W: 52, PH: 32 } };
  const CW = 136, G = 116, CH = 146;
  const C = {
    steel: hex('#c9ced4'), steelDk: hex('#8d949c'), steelHi: hex('#eef1f4'),
    white: hex('#fbfaf3'), paper: hex('#f4ecd8'), ink: hex('#2b2320'), black: hex('#26292c'),
    wood: hex('#b07a48'), woodDk: hex('#7a4f2c'), woodHi: hex('#d29a62'), gold: hex('#e8b33a'), goldDk: hex('#a8781a'),
    grey: hex('#7a7e84'), greyDk: hex('#4a4e54'), glass: hex('#cfe8f0'), red: hex('#d8352a'),
  };

  function kit(club, t) {
    const T = TIER[club.star];
    const k = {
      club, t, pal: Object.fromEntries(Object.entries(club.pal).map(([n, v]) => [n, hex(v)])),
      main: new Pix(CW, CH), floor: new Pix(CW, CH), front: new Pix(CW, CH),
      W: T.W, PH: T.PH, cx: CW / 2, x0: CW / 2 - T.W / 2, x1: CW / 2 + T.W / 2, G,
      gy: (m) => Math.round(G + m * S), z: (m) => Math.round(m * Z),
    };
    k.Bb = k.gy(-2.0);               // 背板底边（世界 y = 前沿往北 2 m）
    k.PT = k.Bb - k.PH;              // 背板顶边
    return k;
  }

  /** 银色铝合金桁架龙门架：两根立柱 + 顶梁，三角格构。返回立柱内侧 x。 */
  function truss(k, o = {}) {
    const p = k.main, c = o.c ?? C.steel, dk = o.dk ?? C.steelDk, top = k.PT - 6;
    const posts = [k.x0, k.x1 - 4];
    for (const x of posts) {
      p.rect(x, top, 4, k.Bb - top, c);
      p.rect(x, top, 1, k.Bb - top, sh(c, 1.1));
      for (let y = top; y < k.Bb; y++) p.set(x + ((y >> 1) % 2 ? 1 : 2), y, dk);
      p.rect(x - 1, k.Bb - 2, 6, 2, dk);                 // 底座
    }
    p.rect(k.x0, top, k.W, 5, c);
    p.rect(k.x0, top, k.W, 1, sh(c, 1.12));
    for (let x = k.x0 + 1; x < k.x1 - 1; x++) p.set(x, top + 1 + ((x >> 1) % 2 ? 1 : 2), dk);
    p.rect(k.x0, top + 4, k.W, 1, dk);
    return { L: k.x0 + 4, R: k.x1 - 4, top };
  }

  /** 背板（KT 板喷绘）：在两立柱之间，fill(x, y, u, v) 返回颜色（u、v ∈ [0,1)）。 */
  function panel(k, fill, o = {}) {
    const L = o.L ?? k.x0 + 4, R = o.R ?? k.x1 - 4, top = o.top ?? k.PT, bot = o.bot ?? k.Bb;
    for (let y = top; y < bot; y++) for (let x = L; x < R; x++) {
      const c = fill(x, y, (x - L) / (R - L), (y - top) / (bot - top));
      if (c) k.main.set(x, y, c);
    }
    k.main.rect(L, bot - 1, R - L, 1, OUTLINE, 1);
    return { L, R, top, bot };
  }

  /** 楣板：社团名。默认坐在桁架顶梁上；宽度随字数，最多比展位每边多出 9 px。 */
  function header(k, o = {}) {
    const p = k.main, name = k.club.sign;
    const tw = textPixels(name).w;
    const w = Math.max(k.W - 8, tw + 10), h = o.h ?? 15;
    const bot = o.bot ?? k.PT - 6, x = Math.round(k.cx - w / 2), y = bot - h;
    const bg = o.bg ?? k.pal.a, fg = o.fg ?? C.white;
    if (o.draw) o.draw(x, y, w, h);
    else {
      p.rect(x, y, w, h, bg);
      p.rect(x, y, w, 2, o.band ?? sh(bg, 1.25));
      p.rect(x, y + h - 1, w, 1, sh(bg, 0.7));
    }
    drawText(p, name, k.cx + (o.dx ?? 0), y + h / 2 + 1, fg, o.shadow === false ? undefined : (o.shadowC ?? sh(bg, 0.55)));
    return { x, y, w, h };
  }

  /** 星级铭牌：金 / 银 / 铜底，n 颗星。 */
  function stars(k, x, y) {
    const n = k.club.star, base = n === 5 ? C.gold : n === 4 ? hex('#c8ccd2') : hex('#c8875a');
    const w = n * 4 + 3, p = k.main;
    p.rect(x, y, w, 7, sh(base, 0.6));
    p.rect(x + 1, y + 1, w - 2, 5, base);
    for (let i = 0; i < n; i++) {
      const sx = x + 3 + i * 4, sy = y + 3;
      p.set(sx, sy - 1, C.white); p.set(sx - 1, sy, C.white); p.set(sx, sy, C.white); p.set(sx + 1, sy, C.white); p.set(sx, sy + 1, C.white);
    }
    return w;
  }

  /** 展台：套着贴身台布（直边、不带荷叶边，和小吃摊区分），前面印一条社团色带。 */
  function table(k, o) {
    const p = o.p ?? k.main, w = o.w, x = Math.round(o.cx - w / 2), fy = k.gy(o.y ?? -0.7);
    const h = o.h ?? 10, d = o.d ?? 7, cloth = o.cloth ?? k.pal.a;
    p.rect(x, fy - h - d, w, d, o.top ?? sh(cloth, 1.18));
    p.rect(x, fy - h - d, w, 1, sh(o.top ?? cloth, 1.3));
    p.rect(x, fy - h, w, h, cloth);
    p.rect(x, fy - h, w, 1, sh(cloth, 0.8));
    p.rect(x, fy - h, 1, h, sh(cloth, 0.85)); p.rect(x + w - 1, fy - h, 1, h, sh(cloth, 0.85));
    if (o.band) p.rect(x + 2, fy - h + 4, w - 4, 3, o.band);
    if (o.logo) icon(p, Math.round(o.cx - o.logo[0].length / 2), fy - h + 1, o.logo, o.logoPal);
    return { x, w, top: fy - h - d, front: fy - h, fy };
  }

  /** 易拉宝：底座 + 竖幅，画面 = 两色 + 图标。 */
  function rollup(k, x, ym, c1, c2, ico, icoPal, o = {}) {
    const p = o.p ?? k.main, g = k.gy(ym), h = o.h ?? 28, w = o.w ?? 11;
    p.rect(x - 1, g - 2, w + 2, 2, C.greyDk);
    p.rect(x, g - 2 - h, w, h, c1);
    p.rect(x, g - 2 - h, w, 2, C.steel);
    p.rect(x, g - 2 - Math.round(h * 0.35), w, Math.round(h * 0.35), c2);
    p.rect(x, g - 2 - Math.round(h * 0.35), w, 1, sh(c2, 1.2));
    if (ico) icon(p, x + Math.round((w - ico[0].length) / 2), g - 2 - h + 4, ico, icoPal);
    for (let y = g - 2 - h + 4 + (ico ? ico.length + 2 : 0); y < g - 2 - Math.round(h * 0.35) - 2; y += 2) p.rect(x + 2, y, w - 4 - (y % 3), 1, sh(c1, 0.75));
  }

  /** 刀旗（羽毛旗）：细杆 + 顶端圆弧的竖长旗面，靠杆一侧一条副色。 */
  function flag(k, x, ym, c1, c2, o = {}) {
    const p = o.p ?? k.main, g = k.gy(ym), H = o.h ?? 46, fw = o.fw ?? 7, side = o.side ?? 1, sway = o.sway ?? 0;
    p.rect(x, g - H, 1, H, C.steelDk);
    p.rect(x - 2, g - 1, 5, 1, C.greyDk);
    const top = g - H + 1, bot = g - Math.round(H * 0.38);
    for (let y = top; y < bot; y++) {
      const v = (y - top) / (bot - top);
      let fwy = fw;
      if (v < 0.12) fwy = Math.round(fw * (0.45 + 0.55 * Math.sqrt(v / 0.12)));
      if (v > 0.8) fwy = Math.max(2, Math.round(fw * (1 - (v - 0.8) * 3)));
      const off = sway && v > 0.2 ? Math.round(Math.sin(v * 3 + sway) * 0.6) : 0;
      for (let i = 1; i <= fwy; i++) p.set(x + side * (i + off), y, i <= 2 ? c2 : c1, i === fwy ? 0.85 : 1);
    }
    if (o.ico) icon(p, side > 0 ? x + 3 : x - 3 - o.ico[0].length + 1, top + 5, o.ico, o.icoPal);
  }

  /** 世界点 (dx 米, y 米) → 画布像素。 */
  const at = (k, dx, ym) => [Math.round(k.cx + dx * S), k.gy(ym)];

  /** 小人剪影（预览用，量比例；游戏里由真人物 / NPC 站这里）。 */
  function scaleFigure(p, x, g, c) {
    const col = hex(c ?? '#5a6a8a');
    p.rect(x - 4, g - 28, 8, 9, hex('#f0c8a0'));
    p.rect(x - 5, g - 30, 10, 4, hex('#4a3428'));
    p.rect(x - 5, g - 19, 10, 11, col);
    p.rect(x - 4, g - 8, 3, 8, hex('#3a3e44')); p.rect(x + 1, g - 8, 3, 8, hex('#3a3e44'));
  }

  // ───────────────────────── 常用小件 ─────────────────────────
  const ICONS = {
    star: ['..a..', '.aaa.', 'aaaaa', '.aaa.', '.a.a.'],
    heart: ['.a.a.', 'aaaaa', 'aaaaa', '.aaa.', '..a..'],
    bolt: ['..aa', '.aa.', 'aaaa', '.aa.', 'aa..'],
    leaf: ['..aa', '.aaa', 'aaa.', 'aa..', 'a...'],
    book: ['aa.bb', 'aa.bb', 'aa.bb', 'cc.cc'],
    note: ['..aa', '..ab', '..a.', 'aaa.', 'aa..'],
    mic: ['.aa.', 'abba', 'abba', '.aa.', '..c.', '.ccc'],
  };

  // ───────────────────────── 34 个社团 ─────────────────────────
  const P = {};

  // 1 韩语社 —— 韩文字母拼字墙 + 人生四格自拍亭
  P.korean = (k) => {
    const { main: p, pal } = k;
    const tr = truss(k);
    const jamo = [
      ['aaaa', '...a', '...a', '...a'], ['a...', 'a...', 'a...', 'aaaa'], ['.aa.', 'a..a', 'a..a', '.aa.'], ['.aa.', 'aaaa', '.aa.', 'a..a'],
      ['a...', 'aa..', 'a...', 'a...'], ['..a.', '..a.', '..a.', 'aaaa'], ['aaaa', 'a..a', 'a..a', 'aaaa'], ['a..a', 'aaaa', 'a..a', 'aaaa'],
    ];
    const tiles = [pal.a, pal.b, pal.c, hex('#f7d35a')];
    const pn = panel(k, (x, y) => hash2(x >> 2, y >> 2, 3) < 0.08 ? sh(pal.d, 1) : pal.d);
    let n = 0;
    for (let row = 0; row < 3; row++) for (let col = 0; col * 9 + 4 < pn.R - pn.L - 18; col++, n++) {
      if (row === 1 && col >= 2 && col <= 3) continue;            // 中间留给大图标
      const tx = pn.L + 3 + col * 9, ty = pn.top + 3 + row * 11;
      p.rect(tx, ty, 8, 8, tiles[n % 4]);
      p.rect(tx, ty + 7, 8, 1, sh(tiles[n % 4], 0.75));
      icon(p, tx + 2, ty + 2, jamo[(n * 5) % 8], { a: C.white });
    }
    // 中间：对话气泡 + 「가」
    const bx = pn.L + 20, by = pn.top + 12;
    p.rect(bx, by, 16, 10, C.white); p.rect(bx + 3, by + 10, 3, 2, C.white);
    icon(p, bx + 3, by + 2, ['aaaa.', '...a.', '...a.', '..a..', '.a...', 'a....'], { a: pal.a });       // ㄱ
    icon(p, bx + 9, by + 1, ['.a..', '.a..', '.aa.', '.a..', '.a..', '.a..', '.a..'], { a: pal.a });         // ㅏ
    stars(k, k.cx - 11, k.Bb + 1);
    header(k, { bg: pal.a, band: pal.b });
    // 展台：薄荷台布，单词卡、应援棒、小音箱
    const tb = table(k, { cx: k.cx - 7, w: 40, cloth: pal.b, top: C.white, band: C.white });
    p.rect(tb.x + 4, tb.top + 2, 6, 3, pal.a); p.rect(tb.x + 5, tb.top + 1, 6, 3, C.white);
    p.rect(tb.x + 16, tb.top - 6, 1, 8, C.steel); p.disc(tb.x + 16, tb.top - 7, 2, pal.c);
    p.rect(tb.x + 28, tb.top - 3, 7, 6, C.black); p.disc(tb.x + 31, tb.top, 1, C.steelDk);
    // 右侧：人生四格自拍亭（粉色小屋 + 黑帘 + 顶上灯泡）
    const [qx, qy] = at(k, 1.15, -0.25);
    const bw = 20, bh = 38;
    p.rect(qx - bw / 2, qy - bh - 7, bw, 7, sh(pal.a, 1.15));
    p.rect(qx - bw / 2, qy - bh, bw, bh, pal.a);
    p.rect(qx - bw / 2, qy - bh, bw, 6, C.white);
    for (let i = 0; i < 5; i++) p.set(qx - bw / 2 + 2 + i * 4, qy - bh + 2, (i + k.t) % 2 ? hex('#ffe08a') : pal.c);
    p.rect(qx - 7, qy - bh + 8, 14, bh - 9, C.black);
    p.rect(qx - 7, qy - bh + 8, 6, bh - 9, hex('#3a3e44'));
    for (let y = qy - bh + 8; y < qy - 1; y += 3) p.set(qx - 5, y, hex('#55595f'));
    p.rect(qx + 2, qy - bh + 10, 4, 12, C.white);               // 贴在帘边的一条四格照
    for (let i = 0; i < 4; i++) p.rect(qx + 3, qy - bh + 11 + i * 3, 2, 2, [pal.a, pal.b, pal.c, hex('#f7d35a')][i]);
    flag(k, k.x0 - 3, -0.2, pal.a, pal.b, { side: -1, h: 50, sway: k.t });
    // 地面：粉色圆地毯
    const [rx, ry] = at(k, 1.15, 0.7);
    k.floor.ellipse(rx, ry, 14, 8, sh(pal.a, 1.05)); k.floor.ellipse(rx, ry, 11, 6, sh(pal.a, 1.2));
    k.main.outline();
  };

  // 2 读者协会 —— 书墙拱门 + 摊开的大书做楣板 + 漂流书车
  P.reader = (k) => {
    const { main: p, pal } = k;
    const L = k.x0, R = k.x1, top = k.PT - 2, bot = k.Bb;
    const spine = [pal.c, pal.a, hex('#3a6aa8'), hex('#e0a030'), hex('#7a4a8a'), C.paper, hex('#4a8a5a')];
    p.rect(L, top, R - L, bot - top, pal.b);
    const archL = k.cx - 9, archR = k.cx + 9, archTop = top + 12;
    for (let sy = top + 3; sy < bot - 2; sy += 9) {
      p.rect(L + 2, sy + 7, R - L - 4, 2, sh(pal.b, 0.75));
      for (let x = L + 3; x < R - 3;) {
        const bw = 2 + Math.floor(hash2(x, sy, 4) * 2), bh = 5 + Math.floor(hash2(x, sy, 6) * 3);
        if (!(x + bw > archL && x < archR && sy + 7 > archTop)) {
          p.rect(x, sy + 7 - bh, bw, bh, spine[Math.floor(hash2(x, sy, 2) * spine.length)]);
          p.set(x, sy + 7 - bh, sh(spine[Math.floor(hash2(x, sy, 2) * spine.length)], 1.3));
        }
        x += bw + (hash2(x, sy, 9) < 0.15 ? 2 : 0);
      }
    }
    // 拱门：门洞里是深绿阅读角
    for (let y = archTop; y < bot; y++) for (let x = archL; x < archR; x++) {
      const dy = y - (archTop + 9), dx = x - k.cx + 0.5;
      if (y < archTop + 9 && dx * dx + dy * dy > 81) continue;
      p.set(x, y, y < archTop + 3 ? sh(pal.a, 0.8) : pal.a);
    }
    p.rect(archL + 3, bot - 8, 12, 2, pal.b);                       // 拱门里的矮凳
    p.disc(k.cx, archTop + 6, 2, hex('#ffe9a8'));                    // 吊灯
    p.rect(L, top, 2, bot - top, sh(pal.b, 0.7)); p.rect(R - 2, top, 2, bot - top, sh(pal.b, 0.7));
    // 楣板：摊开的书，书页上写社团名
    const name = k.club.sign, tw = textPixels(name).w, bw = Math.max(k.W + 6, tw + 18);
    const bx = Math.round(k.cx - bw / 2), by = top - 17;
    for (let x = 0; x < bw; x++) {
      const u = Math.abs(x - bw / 2) / (bw / 2), lift = Math.round(3 * Math.sin(u * Math.PI));
      p.rect(bx + x, by + 3 - lift, 1, 15 + lift, x === Math.round(bw / 2) ? sh(C.paper, 0.7) : C.paper);
      p.set(bx + x, by + 18 - Math.round(u * 2), pal.c);
      p.set(bx + x, by + 19 - Math.round(u * 2), pal.c);
    }
    drawText(p, name, k.cx, by + 10, pal.a);
    stars(k, R - 25, bot - 9);
    // 前：登记小桌、豆袋 + 摊开的书、漂流书车
    const tb = table(k, { cx: k.cx, w: 22, y: -0.5, cloth: pal.a, top: C.paper });
    p.rect(tb.x + 3, tb.top + 2, 7, 4, C.white); p.rect(tb.x + 13, tb.top - 3, 2, 6, pal.c);
    const [cx2, cy2] = at(k, -1.55, -0.25);
    p.rect(cx2 - 9, cy2 - 16, 18, 13, pal.b); p.rect(cx2 - 9, cy2 - 16, 18, 2, sh(pal.b, 1.2));
    for (let x = cx2 - 8; x < cx2 + 8; x += 2) p.rect(x, cy2 - 22 + Math.floor(hash2(x, 1, 1) * 3), 2, 7 - Math.floor(hash2(x, 1, 1) * 3), spine[(x >> 1) % spine.length]);
    p.rect(cx2 - 9, cy2 - 9, 18, 1, sh(pal.b, 0.7));
    p.disc(cx2 - 6, cy2 - 2, 2, C.black); p.disc(cx2 + 6, cy2 - 2, 2, C.black);
    const [ex, ey] = at(k, 1.55, -0.25);
    p.ellipse(ex, ey - 6, 9, 6, pal.c); p.ellipse(ex - 1, ey - 8, 6, 3, sh(pal.c, 1.2));
    p.rect(ex - 4, ey - 12, 4, 3, C.white); p.rect(ex, ey - 12, 4, 3, sh(C.white, 0.9));
    k.floor.ellipse(k.cx, k.gy(0.75), 22, 9, sh(pal.b, 1.1)); k.floor.ellipse(k.cx, k.gy(0.75), 18, 7, sh(pal.a, 1.25));
    k.main.outline();
  };

  // 3 电子协会 —— PCB 电路板背板 + LED 点阵楣板 + 义务维修台
  P.electronics = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: hex('#3a3e44'), dk: hex('#22262b') });
    const pn = panel(k, (x, y) => (hash2(x, y, 7) < 0.05 ? sh(pal.a, 1.12) : pal.a));
    // 铜走线 + 过孔
    for (let i = 0; i < 9; i++) {
      const y = pn.top + 3 + Math.floor(hash2(i, 1, 3) * (k.PH - 6)), x0 = pn.L + Math.floor(hash2(i, 2, 3) * 20), x1 = x0 + 12 + Math.floor(hash2(i, 3, 3) * 30);
      p.rect(x0, y, Math.min(x1, pn.R - 2) - x0, 1, pal.c);
      const xv = Math.min(x1, pn.R - 3), y2 = Math.min(pn.bot - 3, y + 4 + Math.floor(hash2(i, 4, 3) * 8));
      p.rect(xv, y, 1, y2 - y, pal.c); p.disc(xv, y2, 1, pal.c); p.set(xv, y2, pal.b);
    }
    // 芯片
    for (const [cx, cy, w] of [[pn.L + 10, pn.top + 9, 12], [pn.L + 36, pn.top + 18, 8], [pn.R - 12, pn.top + 8, 6]]) {
      p.rect(cx - w / 2, cy - 4, w, 8, C.black); p.set(cx - w / 2 + 1, cy - 3, C.grey);
      for (let x = cx - w / 2 + 1; x < cx + w / 2; x += 2) { p.set(x, cy - 5, C.steel); p.set(x, cy + 4, C.steel); }
    }
    for (let i = 0; i < 5; i++) {
      const on = (i + k.t) % 3 !== 0;
      p.set(pn.L + 6 + i * 11, pn.bot - 4, on ? [hex('#ff4a3a'), hex('#3aff6a'), hex('#ffd23a')][i % 3] : C.black);
    }
    stars(k, pn.L + 2, pn.bot - 9);
    // LED 点阵楣板：黑底琥珀字
    header(k, { bg: C.black, fg: hex('#ffb03a'), shadowC: hex('#6a3a10'), band: hex('#3a3e44'),
      draw: (x, y, w, h) => { p.rect(x, y, w, h, C.black); for (let yy = y + 1; yy < y + h; yy += 2) for (let xx = x + 1; xx < x + w; xx += 2) p.set(xx, yy, hex('#3a2a1a')); } });
    // 维修台：灰台面，示波器（绿波滚动）、烙铁架、万用表
    const tb = table(k, { cx: k.cx + 4, w: 46, cloth: hex('#5a6068'), top: hex('#9aa0a6'), band: pal.c });
    const ox = tb.x + 3, oy = tb.top - 10;
    p.rect(ox, oy, 16, 12, hex('#c8ccd2')); p.rect(ox + 1, oy + 1, 10, 8, hex('#10241a'));
    for (let x = 0; x < 10; x++) p.set(ox + 1 + x, oy + 5 + Math.round(2.5 * Math.sin((x + k.t * 2) * 0.9)), hex('#5aff8a'));
    p.set(ox + 13, oy + 3, C.red); p.set(ox + 13, oy + 6, C.greyDk);
    p.rect(tb.x + 22, tb.top - 4, 8, 5, C.greyDk); p.rect(tb.x + 26, tb.top - 9, 1, 6, C.steel); p.set(tb.x + 26, tb.top - 10, hex('#ff8a3a'));
    p.rect(tb.x + 34, tb.top - 6, 6, 8, hex('#f2c040')); p.rect(tb.x + 35, tb.top - 5, 4, 2, hex('#cfe8c0'));
    // 左：A 字小黑板（扳手 + 手机 = 义务维修）
    const [ax, ay] = at(k, -1.75, 0);
    p.line(ax - 6, ay, ax - 3, ay - 20, C.woodDk); p.line(ax + 6, ay, ax + 3, ay - 20, C.woodDk);
    p.rect(ax - 6, ay - 20, 12, 15, C.woodDk); p.rect(ax - 5, ay - 19, 10, 13, hex('#2f3a34'));
    icon(p, ax - 4, ay - 17, ['aa..bbb.', 'aaa.b.b.', '.aaab.b.', '..aabbb.', '...a....', '....a...'], { a: C.steel, b: hex('#9fe0ff') });
    flag(k, k.x1 + 3, -0.2, pal.a, pal.c, { h: 48, sway: k.t });
    k.main.outline();
  };

  // 4 AIGC 共学共建协会 —— "正在生成"的大屏 + 提示词便签墙 + 触摸屏
  P.aigc = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: hex('#3a3e58'), dk: hex('#24263a') });
    const pn = panel(k, () => pal.d);
    // 大屏：上半部分已生成（像素山水 + 太阳），下半部分还是噪点，中间一条扫描线随帧下移
    const sx0 = pn.L + 4, sx1 = pn.R - 4, sy0 = pn.top + 3, sy1 = pn.bot - 8;
    const scan = sy0 + 4 + ((k.t * 5) % (sy1 - sy0 - 6));
    for (let y = sy0; y < sy1; y++) for (let x = sx0; x < sx1; x++) {
      let c;
      if (y < scan) {
        const v = (y - sy0) / (sy1 - sy0), u = (x - sx0) / (sx1 - sx0);
        const hill = 0.62 + 0.12 * Math.sin(u * 7) + 0.05 * Math.sin(u * 19);
        c = v > hill ? mix(hex('#3a8a6a'), hex('#1f5a4a'), (v - hill) * 3) : mix(hex('#ff9ac8'), hex('#6a7aff'), v * 1.4);
        if ((x - sx0 - 30) ** 2 + (y - sy0 - 7) ** 2 < 14) c = hex('#ffe08a');
      } else c = [pal.a, pal.b, pal.c, pal.d][Math.floor(hash2(x, y, k.t) * 4)];
      p.set(x, y, c, y >= scan ? 0.75 : 1);
    }
    p.rect(sx0, scan, sx1 - sx0, 1, C.white);
    p.rect(sx0, sy1 + 2, sx1 - sx0, 3, hex('#2a2d4a'));
    p.rect(sx0, sy1 + 2, Math.round((sx1 - sx0) * (0.3 + 0.17 * k.t)), 3, pal.b);
    p.rect(pn.L, pn.top, pn.R - pn.L, 1, pal.a); p.rect(pn.L, pn.bot - 2, pn.R - pn.L, 1, pal.b);   // 霓虹描边
    stars(k, k.cx - 11, k.PT - 5);
    // 楣板：紫→青渐变
    header(k, { draw: (x, y, w, h) => { for (let xx = 0; xx < w; xx++) p.rect(x + xx, y, 1, h, mix(pal.a, pal.b, xx / w)); p.rect(x, y, w, 1, C.white, 0.9); } , shadowC: hex('#2a1a6a') });
    // 展台：两台打开的笔记本
    const tb = table(k, { cx: k.cx, w: 40, cloth: pal.d, top: hex('#3a3e58'), band: pal.b });
    for (const lx of [tb.x + 5, tb.x + 23]) {
      p.rect(lx, tb.top - 7, 12, 8, hex('#c8ccd2')); p.rect(lx + 1, tb.top - 6, 10, 6, mix(pal.a, pal.b, lx % 2 ? 0.2 : 0.7));
      p.rect(lx + 2, tb.top - 4, 5, 1, C.white, 0.9); p.rect(lx - 1, tb.top + 1, 14, 2, hex('#9aa0a6'));
    }
    // 左：提示词便签墙
    const [bx, by] = at(k, -1.7, -0.2);
    p.rect(bx - 1, by - 30, 1, 30, C.steelDk); p.rect(bx + 13, by - 30, 1, 30, C.steelDk);
    p.rect(bx, by - 30, 13, 20, C.white);
    const notes = [hex('#ffe08a'), hex('#9fe0ff'), hex('#ffb0d8'), hex('#c8ffb0')];
    for (let i = 0; i < 9; i++) p.rect(bx + 1 + (i % 3) * 4, by - 29 + Math.floor(i / 3) * 6, 3, 4, notes[(i * 3) % 4]);
    // 右：竖屏触摸一体机，「生成」按钮闪
    const [qx, qy] = at(k, 1.75, -0.2);
    p.rect(qx - 2, qy - 4, 5, 4, C.greyDk);
    p.rect(qx - 6, qy - 32, 13, 28, hex('#2a2d4a')); p.rect(qx - 5, qy - 31, 11, 20, mix(pal.a, pal.d, 0.4));
    p.rect(qx - 4, qy - 29, 9, 1, C.white); p.rect(qx - 4, qy - 27, 6, 1, C.white, 0.7);
    p.rect(qx - 3, qy - 15, 7, 3, k.t % 2 ? pal.b : pal.c);
    k.main.outline();
  };

  // 5 健美操协会 —— 撞色斜条背板 + 花球 + 表演地垫 + 音箱
  P.aerobics = (k) => {
    const { main: p, pal } = k;
    const tr = truss(k);
    const pn = panel(k, (x, y) => [pal.a, pal.b, pal.c][Math.floor(((x + y * 0.8) / 7)) % 3]);
    // 白色跳跃人形
    icon(p, k.cx - 6, pn.top + 6, [
      '.....aa.....', '.....aa.....', 'a...aaaa...a', '.aaaaaaaaaa.', '....aaaa....', '....aaaa....',
      '...aa..aa...', '..aa....aa..', '.aa......aa.', 'a..........a'], { a: C.white });
    stars(k, pn.L + 2, pn.bot - 9);
    header(k, { bg: pal.b, band: pal.c });
    // 顶梁两角挂花球（随帧轻晃）
    for (const [x, c] of [[tr.L + 3, pal.c], [tr.R - 4, pal.a]]) {
      const y = tr.top + 8 + (k.t % 2);
      p.rect(x, tr.top + 5, 1, 3 + (k.t % 2), C.white);
      p.disc(x, y + 3, 3, c); for (let i = 0; i < 6; i++) p.set(x - 3 + Math.floor(hash2(i, x, 1) * 7), y + Math.floor(hash2(x, i, 2) * 7), sh(c, 1.3));
    }
    // 左后：小展台（水壶、花球）
    const tb = table(k, { cx: k.cx - 18, w: 22, y: -1.2, cloth: pal.a, top: C.white });
    p.disc(tb.x + 6, tb.top - 1, 3, pal.c); p.disc(tb.x + 10, tb.top - 1, 3, pal.b);
    p.rect(tb.x + 15, tb.top - 6, 3, 7, hex('#4aa3df'));
    // 右后：落地音箱（锥盆随节拍）
    const [sx, sy] = at(k, 1.25, -1.0);
    p.rect(sx - 7, sy - 26, 14, 26, C.black); p.rect(sx - 7, sy - 26, 14, 1, C.grey);
    p.disc(sx, sy - 19, 3, C.greyDk); p.disc(sx, sy - 19, k.t % 2 ? 2 : 1, C.grey);
    p.disc(sx, sy - 8, 5, C.greyDk); p.disc(sx, sy - 8, k.t % 2 ? 3 : 2, C.grey); p.set(sx, sy - 8, C.black);
    if (k.t % 2) { p.set(sx + 9, sy - 22, pal.c); p.set(sx + 10, sy - 24, pal.c); p.set(sx + 11, sy - 21, pal.c); }
    flag(k, k.x0 - 3, -0.2, pal.b, pal.c, { side: -1, h: 50, sway: k.t });
    // 地面：表演地垫（蓝灰 EVA，黄色边线 + 站位点）
    const f = k.floor, x0 = k.cx - 30, y0 = k.gy(-0.1), w = 60, h = 26;
    f.rect(x0, y0, w, h, hex('#4a6a8a')); f.rect(x0, y0, w, 1, hex('#6a8aaa'));
    f.rect(x0 + 2, y0 + 2, w - 4, 1, pal.c); f.rect(x0 + 2, y0 + h - 3, w - 4, 1, pal.c);
    f.rect(x0 + 2, y0 + 2, 1, h - 4, pal.c); f.rect(x0 + w - 3, y0 + 2, 1, h - 4, pal.c);
    for (const dx of [-16, 0, 16]) f.disc(k.cx + dx, y0 + 13, 1, pal.c);
    f.rect(x0, y0 + h, w, 1, hex('#2a3a4a'));
    k.main.outline();
  };

  // 6 现代牛仔手工艺社 —— 牛仔布背板（后袋 + 铆钉 + 橙线）、皮标楣板、人台 + 缝纫机
  P.denim = (k) => {
    const { main: p, pal } = k;
    // 木立柱代替铝桁架：工作室感
    const top = k.PT - 6;
    for (const x of [k.x0, k.x1 - 4]) { p.rect(x, top, 4, k.Bb - top, C.woodDk); p.rect(x, top, 1, k.Bb - top, C.wood); }
    p.rect(k.x0, top, k.W, 4, C.woodDk); p.rect(k.x0, top, k.W, 1, C.wood);
    const pn = panel(k, (x, y) => ((x + y) % 3 === 0 ? sh(pal.a, 1.2) : (x - y) % 4 === 0 ? sh(pal.a, 0.88) : pal.a));
    for (let x = pn.L + 2; x < pn.R - 2; x += 3) { p.set(x, pn.top + 2, pal.c); p.set(x, pn.bot - 3, pal.c); }
    for (let y = pn.top + 2; y < pn.bot - 2; y += 3) { p.set(pn.L + 2, y, pal.c); p.set(pn.R - 3, y, pal.c); }
    // 后袋：五边形 + 双弧线
    const px0 = k.cx - 11, py0 = pn.top + 6, pw = 22, ph = 22;
    for (let y = 0; y < ph; y++) {
      const inset = y > ph - 7 ? (y - (ph - 7)) * 1.5 : 0;
      for (let x = Math.round(inset); x < pw - Math.round(inset); x++) p.set(px0 + x, py0 + y, (x + y) % 3 === 0 ? sh(pal.b, 1.1) : pal.b);
      p.set(px0 + Math.round(inset) + 1, py0 + y, pal.c); p.set(px0 + pw - Math.round(inset) - 2, py0 + y, pal.c);
    }
    for (let x = 0; x < pw; x += 2) { p.set(px0 + x, py0 + 1, pal.c); p.set(px0 + x, py0 + 9 + Math.round(3 * Math.sin((x / pw) * Math.PI)), pal.c); p.set(px0 + x, py0 + 12 + Math.round(3 * Math.sin((x / pw) * Math.PI)), pal.c); }
    for (const [x, y] of [[pn.L + 3, pn.top + 3], [pn.R - 4, pn.top + 3], [px0 + 1, py0 + 1], [px0 + pw - 2, py0 + 1]]) { p.rect(x - 1, y - 1, 3, 3, pal.e); p.set(x, y, C.white); }
    stars(k, pn.R - 26, pn.bot - 10);
    // 皮标楣板
    header(k, { fg: hex('#f4e0c0'), shadowC: hex('#4a2a12'), draw: (x, y, w, h) => {
      p.rect(x, y, w, h, pal.d); p.rect(x, y, w, 1, sh(pal.d, 1.25));
      for (let xx = x + 2; xx < x + w - 2; xx += 2) { p.set(xx, y + 2, sh(pal.d, 1.45)); p.set(xx, y + h - 3, sh(pal.d, 1.45)); }
      p.rect(x, y + h - 1, w, 1, sh(pal.d, 0.6)); } });
    // 缝纫工作台
    const tb = table(k, { cx: k.cx + 6, w: 38, cloth: C.woodDk, top: C.wood });
    const mx = tb.x + 6, my = tb.top + 1;
    p.rect(mx, my - 10, 14, 3, C.white); p.rect(mx + 11, my - 10, 3, 10, C.white); p.rect(mx, my - 2, 16, 3, C.white);
    p.rect(mx + 1, my - 7, 2, 5, C.white); p.set(mx + 2, my - 3, C.grey); p.rect(mx + 4, my - 9, 5, 1, pal.c);
    for (const [x, c] of [[tb.x + 25, pal.c], [tb.x + 28, C.red], [tb.x + 31, pal.b]]) { p.rect(x, tb.top - 4, 2, 5, c); p.set(x, tb.top - 5, C.woodHi); }
    // 左：人台穿牛仔夹克
    const [dx, dy] = at(k, -1.65, -0.35);
    p.rect(dx, dy - 4, 1, 4, C.woodDk); p.rect(dx - 4, dy - 1, 9, 1, C.woodDk);
    p.rect(dx - 6, dy - 30, 13, 18, pal.a); p.rect(dx - 5, dy - 30, 11, 1, sh(pal.a, 1.3));
    p.rect(dx - 3, dy - 30, 7, 3, hex('#e8dcc8'));
    p.rect(dx, dy - 27, 1, 15, pal.c); p.rect(dx - 5, dy - 24, 3, 2, pal.b); p.rect(dx + 3, dy - 24, 3, 2, pal.b);
    p.rect(dx - 4, dy - 12, 9, 8, hex('#e8dcc8')); p.rect(dx - 1, dy - 32, 3, 2, C.woodDk);
    flag(k, k.x1 + 3, -0.2, pal.a, pal.c, { h: 48, sway: k.t });
    k.main.outline();
  };

  // 7 创客协会 —— 洞洞板工具墙 + 警示条楣板 + 3D 打印机 + 工具车
  P.maker = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: hex('#4a4e54'), dk: hex('#2a2e34') });
    const pn = panel(k, (x, y) => ((x % 4 === 1 && y % 4 === 1) ? sh(pal.c, 0.6) : pal.c));
    const tool = pal.d;
    icon(p, pn.L + 4, pn.top + 4, ['.aa.', 'a..a', 'a..a', '.aa.', '.aa.', '.aa.', '.aa.', '.aa.', '.aa.', 'aaaa'], { a: tool });                // 扳手
    icon(p, pn.L + 11, pn.top + 4, ['.a.', '.a.', '.a.', '.a.', 'bbb', 'bbb', 'bbb', 'bbb'], { a: C.steel, b: C.red });                        // 螺丝刀
    icon(p, pn.L + 17, pn.top + 4, ['a...a', 'a...a', '.a.a.', '..a..', '.a.a.', 'b...b', 'b...b', 'b...b'], { a: C.steel, b: hex('#3a8ad8') });    // 钳子
    for (let x = 0; x < 18; x++) p.rect(pn.L + 26 + x, pn.top + 5, 1, x % 3 === 0 ? 4 : 3, C.steel);                                           // 锯条
    p.rect(pn.L + 26, pn.top + 3, 18, 3, C.wood);
    p.rect(pn.L + 4, pn.top + 18, 30, 2, hex('#f2c040')); for (let x = 0; x < 30; x += 3) p.set(pn.L + 4 + x, pn.top + 18, C.black);          // 尺子
    icon(p, pn.R - 16, pn.top + 15, [
      '..aaaaaa..', '.a......a.', 'a..b..b..a', 'a........a', 'a..bbbb..a', '.a......a.', '..aaaaaa..'], { a: C.white, b: C.white });          // 齿轮笑脸 = 社徽
    stars(k, pn.L + 3, pn.bot - 9);
    header(k, { fg: C.black, shadow: false, draw: (x, y, w, h) => {
      for (let xx = 0; xx < w; xx++) for (let yy = 0; yy < h; yy++) p.set(x + xx, y + yy, ((xx + yy) >> 2) % 2 ? C.black : pal.a);
      p.rect(x + 4, y + 2, w - 8, h - 4, pal.a); } });
    // 展台：3D 打印机（龙门 + 打印中的花瓶，喷头随帧移动）、激光切割小木屋
    const tb = table(k, { cx: k.cx - 2, w: 44, cloth: pal.d, top: C.woodHi, band: pal.a });
    const px = tb.x + 4, py = tb.top + 1;
    p.rect(px, py - 20, 2, 20, C.black); p.rect(px + 16, py - 20, 2, 20, C.black); p.rect(px, py - 20, 18, 2, C.black); p.rect(px, py - 2, 18, 2, C.black);
    p.rect(px + 5, py - 7, 8, 5, hex('#ff8a3a')); p.rect(px + 6, py - 9, 6, 2, hex('#ff8a3a')); p.rect(px + 5, py - 7, 8, 1, hex('#ffb07a'));
    const nx = px + 5 + (k.t * 2) % 8;
    p.rect(px + 2, py - 13, 14, 1, C.steelDk); p.rect(nx, py - 13, 3, 3, C.steel); p.set(nx + 1, py - 10, C.red);
    icon(p, tb.x + 26, tb.top - 9, ['...a...', '..aaa..', '.aaaaa.', 'aaaaaaa', '.bbbbb.', '.b.b.b.', '.bbbbb.', '.bbbbb.', '.bbbbb.', '.bbbbb.'], { a: C.woodDk, b: C.woodHi });
    // 右：木箱垛 + 小无人机
    const [cx, cy] = at(k, 1.75, -0.3);
    for (const [ox, oy, w] of [[-8, 0, 16], [-6, -10, 12]]) {
      p.rect(cx + ox, cy + oy - 10, w, 10, C.wood); p.rect(cx + ox, cy + oy - 10, w, 1, C.woodHi);
      p.line(cx + ox, cy + oy - 10, cx + ox + w - 1, cy + oy - 1, C.woodDk);
    }
    const dyy = cy - 26 - (k.t % 2);
    p.rect(cx - 6, dyy, 12, 2, C.black); p.rect(cx - 2, dyy - 1, 4, 3, pal.a);
    for (const ox of [-7, 6]) p.rect(cx + ox - 2, dyy - 2, 5, 1, k.t % 2 ? C.steel : C.steelDk);
    // 左：红色工具车
    const [gx, gy] = at(k, -1.75, -0.3);
    p.rect(gx - 7, gy - 22, 14, 20, C.red); for (let y = gy - 20; y < gy - 4; y += 5) { p.rect(gx - 6, y, 12, 1, sh(C.red, 0.7)); p.rect(gx - 2, y + 2, 4, 1, C.steel); }
    p.disc(gx - 5, gy - 1, 1, C.black); p.disc(gx + 5, gy - 1, 1, C.black);
    k.main.outline();
  };

  // 8 节能志愿者协会 —— 太阳能板顶棚 + 小风机（叶片转动）+ 旧电池回收箱
  P.energy = (k) => {
    const { main: p, pal } = k;
    const tr = truss(k);
    const pn = panel(k, (x, y, u, v) => mix(pal.b, pal.a, v * 1.1));
    // 灯泡里一片叶子 = 社徽
    const bx = k.cx - 8, by = pn.top + 4;
    p.disc(k.cx, by + 9, 8, hex('#fff6c8'));
    p.rect(k.cx - 3, by + 17, 7, 4, C.steel); p.rect(k.cx - 3, by + 18, 7, 1, C.steelDk);
    icon(p, k.cx - 4, by + 5, ['.....aa', '...aaaa', '..aaaa.', '.aaaa..', '.aa....', 'a......'], { a: pal.a });
    for (const [dx, dy] of [[-12, 4], [12, 4], [-11, 13], [11, 13], [0, -2]]) p.rect(k.cx + dx - (dx ? 0 : 0), by + dy + 2, dx ? 3 : 1, dx ? 1 : 3, pal.c);
    stars(k, pn.R - 26, pn.bot - 9);
    // 顶上一排倾斜太阳能板（楣板挂在板前沿下）
    const sTop = tr.top - 10;
    for (let x = k.x0 - 4; x < k.x1 + 4; x++) for (let y = 0; y < 9; y++) {
      const c = (x - k.x0) % 9 === 0 || y % 3 === 0 ? hex('#5a6a8a') : pal.e;
      p.set(x, sTop + y + Math.round((x - k.x0) * 0.04), c, (x + y) % 11 === 0 ? 1.4 : 1);
    }
    p.rect(k.x0 - 4, sTop + 9, k.W + 8, 2, C.steel);
    header(k, { bg: pal.a, band: pal.c, bot: sTop - 1, h: 14 });
    // 展台：节能灯换领
    const tb = table(k, { cx: k.cx + 4, w: 36, cloth: pal.a, top: C.white, band: C.white });
    for (let i = 0; i < 4; i++) { p.disc(tb.x + 5 + i * 8, tb.top - 2, 2, hex('#fff6c8')); p.rect(tb.x + 4 + i * 8, tb.top + 1, 3, 2, C.steel); }
    // 左：旧电池回收箱
    const [rx, ry] = at(k, -1.85, -0.2);
    p.rect(rx - 7, ry - 20, 14, 20, pal.a); p.rect(rx - 7, ry - 20, 14, 2, sh(pal.a, 1.25)); p.rect(rx - 4, ry - 17, 8, 1, C.black);
    icon(p, rx - 2, ry - 13, ['.a.', 'bbb', 'bcb', 'bbb', 'bcb', 'bbb'], { a: C.steel, b: C.white, c: pal.a });
    // 右：小风机（三叶片按帧转 30°）
    const [wx, wy] = at(k, 2.55, -0.45);
    p.rect(wx, wy - 46, 2, 46, C.white); p.rect(wx + 1, wy - 46, 1, 46, C.steel); p.rect(wx - 3, wy - 1, 8, 1, C.steelDk);
    const hx = wx + 1, hy = wy - 47;
    for (let b = 0; b < 3; b++) {
      const a = (b * 2 * Math.PI) / 3 + k.t * (Math.PI / 6);
      for (let r = 2; r < 13; r++) { p.set(hx + Math.cos(a) * r, hy + Math.sin(a) * r, C.white); if (r < 9) p.set(hx + Math.cos(a + 0.12) * r, hy + Math.sin(a + 0.12) * r, C.steel); }
    }
    p.disc(hx, hy, 1, C.steelDk);
    k.main.outline();
  };

  // 9 爱影协会（摄影）—— 影像展墙 + 胶片楣板 + 三脚架相机 + 柔光箱 + 地面拍照点
  P.photo = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: hex('#3a3e44'), dk: hex('#22262b') });
    const pn = panel(k, () => pal.d);
    // 五张装框照片：湖、图书馆、晚霞、樱花、星空
    const shots = [
      (u, v) => (v > 0.6 ? hex('#3a7ab8') : v > 0.45 ? hex('#3a6a4a') : hex('#9fd0f0')),
      (u, v) => (v > 0.35 && u > 0.2 && u < 0.8 ? (v > 0.8 ? hex('#7a7e84') : hex('#e8e2d4')) : hex('#a8d8f0')),
      (u, v) => (v > 0.7 ? hex('#2a2a3a') : mix(hex('#ff9a5a'), hex('#8a4aa8'), v * 1.3)),
      (u, v) => (hash2(Math.round(u * 9), Math.round(v * 7), 4) < 0.45 ? hex('#ffc0d8') : v > 0.7 ? hex('#5a3a2a') : hex('#cfe8f8')),
      (u, v) => (hash2(Math.round(u * 20), Math.round(v * 15), 9) < 0.08 ? hex('#ffffff') : hex('#1a2350')),
    ];
    const frames = [[0, 3, 15, 12], [17, 3, 13, 16], [32, 3, 15, 10], [3, 18, 12, 10], [32, 16, 15, 12]];
    frames.forEach(([ox, oy, w, h], i) => {
      const x = pn.L + 1 + ox, y = pn.top + oy;
      if (x + w > pn.R) return;
      p.rect(x - 1, y - 1, w + 2, h + 2, C.white);
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) p.set(x + xx, y + yy, shots[i](xx / w, yy / h));
    });
    for (const x of [pn.L + 8, pn.L + 24, pn.L + 40]) p.set(x, pn.top + 1, hex('#ffe9a8'));
    stars(k, pn.L + 17, pn.bot - 9);
    // 胶片楣板：上下两排齿孔
    header(k, { bg: C.black, draw: (x, y, w, h) => {
      p.rect(x, y, w, h, C.black);
      for (let xx = x + 2; xx < x + w - 1; xx += 4) { p.rect(xx, y + 1, 2, 2, hex('#e8e2d4')); p.rect(xx, y + h - 3, 2, 2, hex('#e8e2d4')); } }, shadowC: C.black, h: 17 });
    // 展台：镜头一排
    const tb = table(k, { cx: k.cx - 6, w: 26, y: -0.75, cloth: pal.d, top: hex('#4a4e54') });
    for (let i = 0; i < 3; i++) { p.rect(tb.x + 3 + i * 8, tb.top - 5 - i, 5, 6 + i, C.black); p.rect(tb.x + 3 + i * 8, tb.top - 5 - i, 5, 1, C.grey); p.set(tb.x + 5 + i * 8, tb.top - 3 - i, pal.a); }
    // 右：三脚架 + 单反（对着地面拍照点）
    const [cx, cy] = at(k, 1.35, -0.3);
    p.line(cx, cy - 18, cx - 6, cy, C.greyDk); p.line(cx, cy - 18, cx + 6, cy, C.greyDk); p.line(cx, cy - 18, cx, cy, C.greyDk);
    p.rect(cx - 6, cy - 26, 12, 8, C.black); p.rect(cx - 6, cy - 26, 12, 1, C.grey); p.rect(cx - 3, cy - 28, 5, 2, C.black);
    p.disc(cx, cy - 22, 3, C.greyDk); p.disc(cx, cy - 22, 1, hex('#6a9ad8')); p.set(cx + 4, cy - 27, pal.a);
    if (k.t === 2) p.disc(cx + 4, cy - 29, 2, C.white);
    // 左：柔光箱
    const [lx, ly] = at(k, -2.0, -0.3);
    p.rect(lx, ly - 22, 1, 22, C.greyDk); p.rect(lx - 3, ly - 1, 7, 1, C.greyDk);
    p.rect(lx - 7, ly - 36, 15, 14, C.white); p.rect(lx - 7, ly - 36, 15, 1, C.steel); p.rect(lx - 6, ly - 35, 13, 12, hex('#fffbe8'));
    // 地面：白色十字拍照点 + 一圈胶片色地贴
    const f = k.floor, [fx, fy] = [k.cx + 16, k.gy(0.85)];
    f.ellipse(fx, fy, 12, 6, pal.d); f.ellipse(fx, fy, 10, 5, sh(pal.d, 1.35));
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { f.rect(fx + sx * 6 - (sx > 0 ? 2 : 0), fy + sy * 3, 3, 1, C.white); f.rect(fx + sx * 6, fy + sy * 3 - (sy > 0 ? 1 : 0), 1, 2, C.white); }
    f.set(fx, fy, pal.a);
    k.main.outline();
  };

  // 10 影言社（影视配音 / 影评）—— 小影院：红丝绒幕布 + 带字幕的银幕 + 灯泡跑马灯楣板 + 配音话筒
  P.dubbing = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: hex('#3a2a2a'), dk: hex('#1a1414') });
    const pn = panel(k, () => C.black);
    // 银幕：一帧剧照 + 白色字幕条
    const sx0 = pn.L + 9, sx1 = pn.R - 9, sy0 = pn.top + 3, sy1 = pn.bot - 4;
    for (let y = sy0; y < sy1; y++) for (let x = sx0; x < sx1; x++) {
      const u = (x - sx0) / (sx1 - sx0), v = (y - sy0) / (sy1 - sy0);
      p.set(x, y, mix(hex('#f0b070'), hex('#6a4a8a'), v * 0.9));
    }
    for (const [ox, h] of [[0.3, 13], [0.62, 11]]) {
      const x = Math.round(sx0 + ox * (sx1 - sx0)), base = sy1 - 7;
      p.rect(x - 2, base - h, 5, h, hex('#2a1a2a')); p.disc(x, base - h - 2, 2, hex('#2a1a2a'));
    }
    p.rect(sx0 + 6, sy1 - 4, sx1 - sx0 - 12, 1, C.white); p.rect(sx0 + 10, sy1 - 2, sx1 - sx0 - 20, 1, C.white);
    // 两侧红丝绒幕布 + 金色绑带
    for (const [x0, dir] of [[pn.L, 1], [pn.R - 9, -1]]) for (let x = 0; x < 9; x++) for (let y = pn.top; y < pn.bot; y++) {
      const fold = (x + (dir > 0 ? 0 : 1)) % 3 === 0;
      p.set(x0 + x, y, fold ? sh(pal.a, 0.75) : pal.a);
    }
    p.rect(pn.L, pn.top + 18, 9, 2, pal.b); p.rect(pn.R - 9, pn.top + 18, 9, 2, pal.b);
    p.rect(pn.L, pn.top, pn.R - pn.L, 3, pal.a); for (let x = pn.L; x < pn.R; x += 3) p.set(x + 1, pn.top + 3, pal.b);
    // 跑马灯楣板：一圈灯泡交替亮
    header(k, { fg: pal.a, shadowC: hex('#6a4a10'), h: 17, draw: (x, y, w, h) => {
      p.rect(x, y, w, h, pal.b); p.rect(x + 2, y + 2, w - 4, h - 4, hex('#fff2c8'));
      let i = 0;
      for (let xx = x + 1; xx < x + w; xx += 3, i++) { const on = (i + k.t) % 2 === 0; p.set(xx, y, on ? C.white : hex('#c89030')); p.set(xx, y + h - 1, on ? hex('#c89030') : C.white); } } });
    stars(k, pn.R - 26, pn.top + 4);
    // 展台：配音台（话筒 + 防喷罩 + 耳机）
    const tb = table(k, { cx: k.cx + 2, w: 32, cloth: pal.a, top: hex('#3a2a2a'), band: pal.b });
    const mx = tb.x + 10, my = tb.top;
    p.rect(mx, my - 12, 1, 12, C.steel); p.rect(mx - 3, my - 1, 7, 1, C.greyDk);
    p.rect(mx - 2, my - 19, 5, 8, C.steel); for (let y = my - 18; y < my - 12; y += 2) p.rect(mx - 1, y, 3, 1, C.steelDk);
    p.disc(mx + 6, my - 15, 3, C.black); p.disc(mx + 6, my - 15, 2, hex('#55595f'));
    p.rect(tb.x + 20, my - 4, 7, 2, C.black); p.rect(tb.x + 20, my - 6, 1, 3, C.black); p.rect(tb.x + 26, my - 6, 1, 3, C.black);
    // 左：胶片盘立架；右前：场记板斜靠
    const [rx, ry] = at(k, -1.7, -0.3);
    p.rect(rx, ry - 16, 1, 16, C.greyDk); p.rect(rx - 3, ry - 1, 7, 1, C.greyDk);
    p.disc(rx, ry - 22, 8, C.steel); p.disc(rx, ry - 22, 2, C.black);
    for (let a = 0; a < 6; a++) p.disc(rx + Math.round(Math.cos(a + k.t * 0.5) * 5), ry - 22 + Math.round(Math.sin(a + k.t * 0.5) * 5), 1, C.black);
    const [cx, cy] = at(k, 1.7, -0.2);
    p.rect(cx - 6, cy - 11, 13, 10, C.black); for (let x = 0; x < 13; x++) p.set(cx - 6 + x, cy - 13 + ((x >> 1) % 2), (x >> 1) % 2 ? C.white : C.black);
    p.rect(cx - 6, cy - 14, 13, 1, C.black); p.rect(cx - 5, cy - 8, 11, 1, C.white, 0.6); p.rect(cx - 5, cy - 5, 7, 1, C.white, 0.6);
    // 地面：一截红地毯
    const f = k.floor; f.rect(k.cx - 9, k.gy(-0.1), 18, 22, pal.a); f.rect(k.cx - 9, k.gy(-0.1), 1, 22, pal.b); f.rect(k.cx + 8, k.gy(-0.1), 1, 22, pal.b);
    k.main.outline();
  };

  // 11 指尖造艺社 —— 白色阶梯展架摆满小手作 + 超大黏土猫 + 串珠盘
  P.craft = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: C.white, dk: hex('#d8d4e8') });
    const pn = panel(k, (x, y) => ((x >> 3) + (y >> 3)) % 2 ? pal.d : sh(pal.d, 0.96));
    const minis = [pal.a, pal.b, pal.c, hex('#ffe08a'), hex('#9ad0ff'), hex('#f07a8a')];
    for (let s = 0; s < 3; s++) {
      const y = pn.top + 9 + s * 10;
      p.rect(pn.L + 2, y, pn.R - pn.L - 4, 2, C.white); p.rect(pn.L + 2, y + 2, pn.R - pn.L - 4, 1, hex('#c8c0d8'));
      for (let x = pn.L + 4; x < pn.R - 5; x += 5) {
        const c = minis[Math.floor(hash2(x, s, 2) * minis.length)], kind = Math.floor(hash2(x, s, 5) * 3);
        if (kind === 0) { p.disc(x + 1, y - 3, 2, c); p.set(x, y - 5, sh(c, 0.7)); p.set(x + 2, y - 5, sh(c, 0.7)); }        // 小猫头
        else if (kind === 1) { p.rect(x, y - 3, 3, 3, c); p.rect(x - 1, y - 5, 5, 2, sh(c, 0.8)); }                           // 小蘑菇
        else for (let i = 0; i < 3; i++) p.set(x + i, y - 2 - (i % 2), minis[(i + s) % minis.length]);                       // 串珠
      }
    }
    // 指纹漩涡社徽
    p.ring(pn.R - 8, pn.top + 6, 4, pal.a); p.ring(pn.R - 8, pn.top + 6, 2, pal.a);
    stars(k, pn.L + 3, pn.top + 1);
    header(k, { bg: pal.a, band: pal.b, draw: (x, y, w, h) => { p.rect(x + 1, y, w - 2, h, pal.a); p.rect(x, y + 1, w, h - 2, pal.a); p.rect(x + 1, y + 1, w - 2, 2, pal.b); } });
    // 展台：串珠盘（彩色点阵）、黏土工具
    const tb = table(k, { cx: k.cx - 6, w: 36, cloth: pal.b, top: C.white, band: pal.a });
    p.rect(tb.x + 3, tb.top + 1, 14, 5, C.white);
    for (let i = 0; i < 12; i++) p.set(tb.x + 4 + (i % 6) * 2, tb.top + 2 + Math.floor(i / 6) * 2, minis[i % minis.length]);
    p.disc(tb.x + 24, tb.top - 1, 3, pal.c); p.set(tb.x + 23, tb.top - 2, C.black); p.set(tb.x + 26, tb.top - 2, C.black);
    p.rect(tb.x + 30, tb.top - 2, 1, 4, C.wood);
    // 右：一只 1.6 m 高的超大黏土猫（圆滚滚，招手按帧上下）
    const [gx, gy] = at(k, 1.35, -0.3);
    p.ellipse(gx, gy - 9, 9, 8, pal.b); p.ellipse(gx, gy - 9, 6, 5, sh(pal.b, 1.12));
    p.disc(gx, gy - 23, 8, pal.b);
    icon(p, gx - 8, gy - 34, ['aa.........aa', 'aaa.......aaa', 'abaa.....aaba'], { a: pal.b, b: pal.a });
    p.set(gx - 3, gy - 24, C.black); p.set(gx + 3, gy - 24, C.black); p.rect(gx - 1, gy - 21, 3, 1, pal.a);
    p.set(gx - 5, gy - 21, hex('#ffb0c0')); p.set(gx + 5, gy - 21, hex('#ffb0c0'));
    const pawY = gy - 28 - (k.t % 2) * 2;
    p.rect(gx + 8, pawY, 3, 8, pal.b); p.disc(gx + 9, pawY, 2, pal.b);
    k.main.outline();
  };

  // 12 机器人协会 —— 蓝图背板 + 钢板楣板 + 桌上橙色机械臂 + 地面对抗赛场（小车按帧跑）
  P.robot = (k) => {
    const { main: p, pal } = k;
    truss(k);
    const pn = panel(k, (x, y) => (x % 6 === 0 || y % 6 === 0 ? sh(pal.b, 1.25) : pal.b));
    // 机器人线稿
    const bx = k.cx - 8, by = pn.top + 5;
    icon(p, bx, by, [
      '.......a........', '......aaa.......', '....aaaaaaaa....', '....a..a..aa....', '....a......a....', '....aaaaaaaa....',
      '.aaaaaaaaaaaaaa.', 'a..a........a..a', 'a..a..aaaa..a..a', '...a........a...', '...aaaaaaaaaa...', '....a......a....', '....a......a....', '...aa......aa...'], { a: C.white });
    stars(k, pn.L + 2, pn.top + 2);
    header(k, { bg: pal.d, fg: C.black, shadowC: C.steelHi, draw: (x, y, w, h) => {
      p.rect(x, y, w, h, C.steel); p.rect(x, y, w, 1, C.steelHi); p.rect(x, y + h - 1, w, 1, C.steelDk);
      for (const xx of [x + 2, x + w - 3]) { p.set(xx, y + 3, C.steelDk); p.set(xx, y + h - 4, C.steelDk); } } });
    // 展台 + 机械臂（三节，按帧摆动）
    const tb = table(k, { cx: k.cx - 4, w: 44, y: -0.9, cloth: pal.b, top: C.steel, band: pal.a });
    const ax = tb.x + 30, ay = tb.top + 1;
    p.rect(ax - 4, ay - 3, 9, 3, C.greyDk);
    const ang = [-1.25, -1.05, -1.4, -1.2][k.t % 4];
    const j1 = [ax + Math.cos(ang) * 14, ay - 3 + Math.sin(ang) * 14];
    const ang2 = ang + 1.3 + (k.t % 2) * 0.3;
    const j2 = [j1[0] + Math.cos(ang2) * 11, j1[1] + Math.sin(ang2) * 11];
    for (let i = -1; i <= 1; i++) { p.line(ax + i, ay - 3, j1[0] + i, j1[1], pal.a); p.line(j1[0], j1[1] + i, j2[0], j2[1] + i, pal.a); }
    p.disc(j1[0], j1[1], 2, C.greyDk); p.disc(ax, ay - 3, 2, C.greyDk);
    p.rect(j2[0] - 1, j2[1], 3, 3, C.black); p.set(j2[0] - 2, j2[1] + 3, C.black); p.set(j2[0] + 2, j2[1] + 3, C.black);
    p.rect(tb.x + 5, tb.top - 5, 10, 6, pal.b); p.rect(tb.x + 6, tb.top - 4, 8, 3, hex('#9fe0ff'));         // 遥控器
    // 地面：对抗赛场（黑黄围边 + 场地中线，小车按帧左右跑，前景层是矮围挡）
    const f = k.floor, x0 = k.cx - 28, y0 = k.gy(-0.25), w = 56, h = 24;
    f.rect(x0, y0, w, h, hex('#5a6068'));
    for (let x = x0 + 4; x < x0 + w - 4; x += 2) f.set(x, y0 + h / 2, C.white, 0.85);
    f.disc(x0 + 8, y0 + 12, 3, pal.b); f.disc(x0 + w - 9, y0 + 12, 3, C.red);
    const fr = k.front;
    for (let x = x0; x < x0 + w; x++) { fr.set(x, y0 + h, ((x - x0) >> 2) % 2 ? C.black : hex('#f2c040')); fr.set(x, y0 + h + 1, ((x - x0) >> 2) % 2 ? C.black : hex('#f2c040')); }
    for (const x of [x0, x0 + w - 1]) fr.rect(x, y0, 1, h + 2, hex('#f2c040'));
    const rx = x0 + 16 + [0, 8, 16, 8][k.t % 4];
    fr.rect(rx - 4, y0 + 8, 9, 5, pal.a); fr.rect(rx - 3, y0 + 6, 7, 2, sh(pal.a, 1.2)); fr.rect(rx - 4, y0 + 13, 2, 2, C.black); fr.rect(rx + 3, y0 + 13, 2, 2, C.black);
    fr.rect(rx - 1, y0 + 4, 3, 2, C.greyDk); fr.set(rx, y0 + 3, k.t % 2 ? C.red : hex('#3aff6a'));
    fr.rect(x0 + w - 18, y0 + 9, 4, 4, hex('#3a8ad8'));
    k.main.outline(); k.front.outline();
  };

  // 13 非遗文化体验社 —— 小戏台：青瓦檐口 + 匾额 + 皮影戏幕（皮影按帧动）+ 剪纸展板
  P.heritage = (k) => {
    const { main: p, pal } = k;
    const top = k.PT - 4;
    for (const x of [k.x0 + 1, k.x1 - 4]) { p.rect(x, top, 3, k.Bb - top, pal.a); p.rect(x, top, 1, k.Bb - top, sh(pal.a, 1.25)); }
    // 雀替（柱顶两侧的木雕托）
    for (const [x, d] of [[k.x0 + 4, 1], [k.x1 - 5, -1]]) for (let i = 0; i < 5; i++) p.rect(d > 0 ? x : x - (4 - i), top + 2 + i, 5 - i, 1, pal.d);
    // 皮影幕：暖黄纸幕
    const pn = panel(k, (x, y, u, v) => mix(hex('#fff2c8'), hex('#f0c870'), Math.abs(u - 0.5) * 1.2 + v * 0.3), { L: k.x0 + 6, R: k.x1 - 6, top: top + 4 });
    // 两个皮影人：轮廓 + 关节，按帧抬手 / 前后
    const puppet = (x, y, face, frame, c) => {
      p.rect(x - 2, y, 5, 10, c); p.rect(x - 3, y + 2, 7, 4, sh(c, 1.15));
      p.disc(x, y - 3, 2, c); p.rect(x - 1 + face * 2, y - 6, 3, 2, c);
      p.line(x + face * 2, y + 2, x + face * (5 + frame), y - 2 - frame * 2, c); p.line(x - face * 2, y + 3, x - face * 4, y + 7, c);
      p.line(x - 1, y + 10, x - 2 - frame, y + 15, c); p.line(x + 1, y + 10, x + 2, y + 15, c);
      p.line(x + face * (5 + frame), y - 2 - frame * 2, x + face * (5 + frame), y - 12, hex('#6a4a2a'));
    };
    puppet(pn.L + 18 + (k.t % 2), pn.top + 10, 1, k.t % 2, pal.d);
    puppet(pn.R - 18 - ((k.t + 1) % 2), pn.top + 10, -1, (k.t + 1) % 2, hex('#7a2a20'));
    p.rect(pn.L, pn.bot - 4, pn.R - pn.L, 4, pal.d);
    stars(k, pn.L + 2, pn.top + 1);
    // 青瓦檐口（两端起翘）
    const ey = top - 5;
    for (let x = k.x0 - 6; x < k.x1 + 6; x++) {
      const e = Math.min(x - (k.x0 - 6), k.x1 + 5 - x), lift = e < 5 ? 5 - e : 0;
      p.rect(x, ey - lift, 1, 5, (x % 3 === 0) ? hex('#4a5058') : hex('#6a7078'));
      p.set(x, ey + 4 - lift, hex('#3a3e44'));
    }
    for (let x = k.x0 - 6; x < k.x1 + 6; x++) p.set(x, ey - 6 + (Math.min(x - (k.x0 - 6), k.x1 + 5 - x) < 5 ? -(5 - Math.min(x - (k.x0 - 6), k.x1 + 5 - x)) : 0), hex('#3a3e44'));
    // 匾额：黑底金字，挂在檐下
    header(k, { fg: pal.e, shadowC: hex('#000000'), bot: top + 13, draw: (x, y, w, h) => { p.rect(x, y, w, h, pal.c); p.rect(x + 1, y + 1, w - 2, h - 2, hex('#1a1414')); p.rect(x + 1, y + 1, w - 2, 1, pal.e); } });
    // 展台：红布，剪纸窗花 + 泥人
    const tb = table(k, { cx: k.cx, w: 34, y: -0.6, cloth: pal.a, top: pal.b });
    for (const x of [tb.x + 5, tb.x + 13]) { p.rect(x - 3, tb.top - 6, 7, 7, C.white); p.disc(x, tb.top - 3, 2, pal.a); p.set(x, tb.top - 3, C.white); }
    p.disc(tb.x + 24, tb.top - 2, 2, hex('#e8c08a')); p.rect(tb.x + 22, tb.top, 5, 2, pal.a); p.rect(tb.x + 28, tb.top - 2, 3, 3, hex('#3a8a6a'));
    // 右前：剪纸展板（红色团花）
    const [bx, by] = at(k, 1.8, -0.2);
    p.line(bx - 5, by, bx - 3, by - 20, C.woodDk); p.line(bx + 5, by, bx + 3, by - 20, C.woodDk);
    p.rect(bx - 6, by - 26, 12, 14, pal.b);
    p.disc(bx, by - 19, 4, pal.a); p.disc(bx, by - 19, 2, pal.b); for (let a = 0; a < 8; a++) p.set(bx + Math.round(Math.cos(a * 0.785) * 5), by - 19 + Math.round(Math.sin(a * 0.785) * 5), pal.a);
    k.main.outline();
  };

  // 14 虚拟仪器俱乐部 —— 巨型"仪器前面板"背板（旋钮、波形图、指针表、指示灯）+ 采集卡演示台 + 落地指针表
  P.vi = (k) => {
    const { main: p, pal } = k;
    truss(k);
    const pn = panel(k, (x, y) => (hash2(x, y, 2) < 0.04 ? sh(pal.a, 0.95) : pal.a));
    // 波形图
    const wx = pn.L + 3, wy = pn.top + 3, ww = 28, wh = 16;
    p.rect(wx - 1, wy - 1, ww + 2, wh + 2, pal.b); p.rect(wx, wy, ww, wh, C.black);
    for (let x = 0; x < ww; x += 4) for (let y = 0; y < wh; y += 4) p.set(wx + x, wy + y, hex('#2a3a2a'));
    for (let x = 0; x < ww; x++) {
      p.set(wx + x, wy + 5 + Math.round(3 * Math.sin((x + k.t * 3) * 0.45)), pal.c);
      p.set(wx + x, wy + 12 + (((x + k.t * 3) >> 3) % 2 ? -2 : 1), pal.d);
    }
    // 旋钮 ×3、拨动开关、指示灯
    for (let i = 0; i < 3; i++) { const x = pn.L + 7 + i * 9, y = pn.bot - 9; p.disc(x, y, 3, C.greyDk); p.disc(x, y, 2, C.steel); p.set(x + [0, 1, -1][(i + k.t) % 3], y - 2, C.black); }
    const gx = pn.R - 11, gy = pn.top + 11;
    p.disc(gx, gy, 7, C.white); p.ring(gx, gy, 7, pal.b);
    const na = -2.4 + (k.t % 4) * 0.35;
    p.line(gx, gy, gx + Math.cos(na) * 5, gy + Math.sin(na) * 5, C.red); p.set(gx, gy, C.black);
    for (let i = 0; i < 4; i++) p.set(pn.R - 16 + i * 3, pn.bot - 5, (i + k.t) % 4 === 0 ? pal.c : hex('#2a5a2a'));
    stars(k, pn.R - 23, pn.bot - 9 - 1);
    header(k, { bg: pal.b, band: pal.d });
    // 展台：笔记本（跑着同一张前面板）+ 采集盒 + 面包板 + 温度探头，电线连起来
    const tb = table(k, { cx: k.cx - 4, w: 42, cloth: pal.b, top: C.steel, band: pal.d });
    p.rect(tb.x + 3, tb.top - 7, 12, 8, C.greyDk); p.rect(tb.x + 4, tb.top - 6, 10, 6, pal.a); p.rect(tb.x + 5, tb.top - 5, 5, 3, C.black); p.set(tb.x + 11, tb.top - 4, C.red);
    p.rect(tb.x + 19, tb.top - 4, 8, 5, hex('#e8eaec')); p.rect(tb.x + 19, tb.top - 4, 8, 1, pal.b);
    p.rect(tb.x + 30, tb.top - 1, 9, 3, C.white); for (let i = 0; i < 4; i++) p.set(tb.x + 31 + i * 2, tb.top, pal.d);
    p.line(tb.x + 15, tb.top - 1, tb.x + 19, tb.top - 2, C.black); p.line(tb.x + 27, tb.top - 2, tb.x + 30, tb.top, C.red);
    p.rect(tb.x + 37, tb.top - 6, 1, 6, C.steel); p.set(tb.x + 37, tb.top - 7, C.red);
    // 右：落地大指针表
    const [mx, my] = at(k, 1.75, -0.3);
    p.rect(mx, my - 18, 2, 18, C.greyDk); p.rect(mx - 3, my - 1, 8, 1, C.greyDk);
    p.disc(mx + 1, my - 26, 8, pal.b); p.disc(mx + 1, my - 26, 6, C.white);
    for (let a = 0; a < 5; a++) p.set(mx + 1 + Math.round(Math.cos(-2.6 + a * 0.55) * 5), my - 26 + Math.round(Math.sin(-2.6 + a * 0.55) * 5), C.black);
    const na2 = -2.2 + [0, 0.6, 1.0, 0.4][k.t % 4];
    p.line(mx + 1, my - 26, mx + 1 + Math.cos(na2) * 5, my - 26 + Math.sin(na2) * 5, C.red);
    k.main.outline();
  };

  // 15 烘焙社 —— 烘焙工作室墙（地铁砖 + 工具搁板 + 厨师帽社徽）+ 玻璃罩里的三层作品蛋糕 + 嵌入式烤箱 + 裱花转台
  //    注意：没有顶棚、没有朝外的售卖台、没有价目表 —— 这是"作品展 + 体验课"，不是卖吃的。
  P.baking = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: C.white, dk: hex('#e0d8cc') });
    const pn = panel(k, (x, y) => ((y % 5 === 4) || ((x + ((y / 5) | 0) % 2 * 4) % 8 === 0) ? sh(pal.c, 0.9) : pal.c));
    // 厨师帽社徽
    const hx = k.cx, hy = pn.top + 3;
    p.disc(hx - 5, hy + 5, 4, C.white); p.disc(hx, hy + 3, 5, C.white); p.disc(hx + 5, hy + 5, 4, C.white);
    p.rect(hx - 6, hy + 7, 13, 6, C.white); p.rect(hx - 6, hy + 11, 13, 1, sh(C.white, 0.85));
    // 两条搁板：打蛋器、擀面杖、模具
    for (const [y, items] of [[pn.top + 20, 0], [pn.top + 29, 1]]) {
      p.rect(pn.L + 2, y, pn.R - pn.L - 4, 2, C.wood); p.rect(pn.L + 2, y + 2, pn.R - pn.L - 4, 1, C.woodDk);
      if (!items) {
        p.rect(pn.L + 5, y - 2, 12, 2, C.woodHi); p.rect(pn.L + 3, y - 1, 2, 1, C.woodDk); p.rect(pn.L + 17, y - 1, 2, 1, C.woodDk);
        p.ellipse(pn.R - 10, y - 4, 2, 3, C.steel); p.rect(pn.R - 10, y - 1, 1, 1, C.steelDk);
      } else for (let i = 0; i < 4; i++) { const x = pn.L + 6 + i * 11; p.rect(x, y - 3, 7, 3, [pal.a, C.steel, pal.d, C.steel][i]); p.rect(x + 1, y - 4, 5, 1, sh([pal.a, C.steel, pal.d, C.steel][i], 1.2)); }
    }
    stars(k, pn.L + 3, pn.top + 2);
    header(k, { bg: pal.e, fg: pal.b, shadowC: sh(pal.e, 0.7), draw: (x, y, w, h) => {
      p.rect(x, y, w, h, C.white); p.rect(x, y + h - 2, w, 2, pal.a);
      for (let xx = x; xx < x + w; xx += 3) p.disc(xx + 1, y + h - 1, 1, pal.a); } });
    // 左：裱花转台小圆桌
    const [lx, ly] = at(k, -1.55, -0.5);
    p.rect(lx - 1, ly - 10, 3, 10, C.white); p.rect(lx - 5, ly - 1, 11, 1, C.steelDk);
    p.ellipse(lx, ly - 11, 9, 3, C.white); p.ellipse(lx, ly - 13, 5, 2, C.steel);
    p.rect(lx - 4, ly - 18, 8, 4, pal.c); p.rect(lx - 4, ly - 18, 8, 1, C.white);
    for (let i = 0; i < 4; i++) p.set(lx - 3 + i * 2 + (k.t % 2), ly - 19, pal.a);
    p.line(lx + 5, ly - 24, lx + 9, ly - 18, C.white); p.line(lx + 6, ly - 24, lx + 10, ly - 19, C.white); p.set(lx + 4, ly - 25, pal.a);
    // 中：白色展台柱 + 玻璃罩 + 三层作品蛋糕
    const [cx, cy] = at(k, 0, -0.45);
    p.rect(cx - 7, cy - 14, 14, 14, C.white); p.rect(cx - 7, cy - 14, 1, 14, sh(C.white, 0.9)); p.rect(cx - 8, cy - 15, 16, 2, sh(C.white, 0.92));
    const cb = cy - 15;
    p.rect(cx - 6, cb - 5, 12, 5, pal.a); p.rect(cx - 6, cb - 5, 12, 1, C.white);
    p.rect(cx - 4, cb - 9, 8, 4, pal.c); p.rect(cx - 4, cb - 9, 8, 1, C.white);
    p.rect(cx - 2, cb - 12, 4, 3, pal.e); p.set(cx, cb - 13, pal.d);
    for (let y = cb - 17; y < cb; y++) { const r = y < cb - 13 ? Math.round(Math.sqrt(Math.max(0, 16 - (y - cb + 13) ** 2)) + 4) : 8; p.set(cx - r, y, C.glass); p.set(cx + r, y, C.glass); }
    p.ellipse(cx, cb - 17, 4, 1, C.glass); p.set(cx - 3, cb - 14, C.white); p.set(cx - 4, cb - 12, C.white);
    // 右：嵌入式烤箱（窗口暖光闪）
    const [ox, oy] = at(k, 1.5, -0.5);
    p.rect(ox - 9, oy - 28, 18, 28, C.steel); p.rect(ox - 9, oy - 28, 18, 1, C.steelHi);
    p.rect(ox - 8, oy - 26, 16, 3, C.greyDk); for (let i = 0; i < 3; i++) p.set(ox - 5 + i * 4, oy - 25, i === 1 ? pal.a : C.steel);
    p.rect(ox - 7, oy - 20, 14, 10, C.black); p.rect(ox - 6, oy - 19, 12, 8, k.t % 2 ? hex('#ffa04a') : hex('#ff8a3a'));
    p.rect(ox - 4, oy - 14, 8, 2, pal.d); p.rect(ox - 7, oy - 21, 14, 1, C.steelHi);
    p.rect(ox - 8, oy - 8, 16, 7, sh(C.steel, 0.9));
    k.main.outline();
  };

  // 16 心理健康协会 —— 心情便利贴墙（围成一颗心）+ 树洞信箱 + 沙盘小桌 + 笑脸地毯
  P.mind = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: C.white, dk: hex('#d8e4ec') });
    const pn = panel(k, (x, y, u, v) => mix(pal.a, pal.b, v));
    const notes = [hex('#fff3a8'), hex('#ffd0e0'), hex('#d8f0ff'), hex('#e0ffd0'), pal.c];
    // 便利贴围成心形
    for (let j = 0; j < 7; j++) for (let i = 0; i < 9; i++) {
      const u = (i - 4) / 4.2, v = (j - 2.5) / 3.4;
      const heart = (u * u + v * v - 0.6) ** 3 - u * u * (-v) ** 3 * 1.2 < 0;
      if (!heart) continue;
      const x = k.cx - 20 + i * 5, y = pn.top + 3 + j * 4;
      p.rect(x, y, 4, 3, j > 4 && i === 4 ? pal.d : notes[(i * 3 + j) % notes.length]); p.set(x, y, sh(notes[(i * 3 + j) % notes.length], 0.9));
    }
    stars(k, pn.L + 2, pn.bot - 9);
    header(k, { bg: pal.d, band: hex('#ffd0e0'), draw: (x, y, w, h) => { p.rect(x + 2, y, w - 4, h, pal.d); p.rect(x, y + 2, w, h - 4, pal.d); p.rect(x + 2, y + 1, w - 4, 1, sh(pal.d, 1.2)); } });
    // 中：沙盘小桌（木框 + 沙 + 小房子、小树、小人）
    const tb = table(k, { cx: k.cx + 2, w: 30, cloth: C.woodDk, top: C.wood });
    p.rect(tb.x + 2, tb.top + 1, tb.w - 4, 5, hex('#f0dca8'));
    p.rect(tb.x + 5, tb.top - 1, 3, 3, C.red); p.set(tb.x + 6, tb.top - 2, C.red);
    p.disc(tb.x + 14, tb.top + 1, 1, hex('#4caf50')); p.rect(tb.x + 14, tb.top + 2, 1, 2, C.woodDk);
    p.rect(tb.x + 20, tb.top + 1, 1, 3, hex('#3a6ad8')); p.set(tb.x + 20, tb.top, hex('#f0c8a0'));
    p.ellipse(tb.x + 24, tb.top + 4, 2, 1, hex('#7ac0e0'));
    // 左：树洞信箱（树干 + 洞 + 小树冠，洞口飘出一颗小心）
    const [tx, ty] = at(k, -1.55, -0.35);
    p.rect(tx - 6, ty - 26, 12, 26, hex('#8a5a3a')); for (let y = ty - 24; y < ty; y += 4) p.set(tx - 4 + (y % 3), y, hex('#6a4028'));
    p.rect(tx - 8, ty - 2, 16, 2, hex('#8a5a3a'));
    p.ellipse(tx, ty - 14, 3, 4, hex('#2a1a12'));
    p.disc(tx - 5, ty - 30, 6, hex('#7ac87a')); p.disc(tx + 5, ty - 31, 6, hex('#6ab86a')); p.disc(tx, ty - 35, 6, hex('#8ad88a'));
    icon(p, tx + 4, ty - 21 - (k.t % 3), ['a.a', 'aaa', '.a.'], { a: hex('#f07a8a') });
    // 右：两只豆袋
    const [bx, by] = at(k, 1.45, -0.4);
    p.ellipse(bx - 4, by - 4, 6, 4, pal.c); p.ellipse(bx - 4, by - 6, 4, 2, sh(pal.c, 1.12));
    p.ellipse(bx + 6, by - 3, 5, 3, pal.b); p.ellipse(bx + 6, by - 5, 3, 2, sh(pal.b, 1.1));
    // 地面：笑脸圆地毯
    const f = k.floor, fy = k.gy(0.7);
    f.ellipse(k.cx, fy, 16, 8, hex('#fff3a8')); f.ellipse(k.cx, fy, 14, 7, hex('#fff8c8'));
    f.set(k.cx - 4, fy - 2, C.ink); f.set(k.cx + 4, fy - 2, C.ink);
    for (let x = -4; x <= 4; x++) f.set(k.cx + x, fy + 2 + (Math.abs(x) < 3 ? 1 : 0), C.ink);
    k.main.outline();
  };

  // 17 体育舞蹈社 —— 酒红丝绒 + 金色舞者剪影 + 镜面球 + 留声机 + 人字拼木地板舞池
  P.dancesport = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: pal.b, dk: sh(pal.b, 0.6) });
    const pn = panel(k, (x) => (x % 4 === 0 ? sh(pal.a, 0.75) : pal.a));
    for (let x = pn.L; x < pn.R; x++) { p.set(x, pn.bot - 3, pal.b); if (x % 2) p.set(x, pn.bot - 2, pal.b); }
    // 双人舞剪影（华尔兹）
    icon(p, k.cx - 9, pn.top + 13, [
      '.....aa....bb.....', '.....aa....bb.....', '......a..bbbb.....', '...aaaaaabbb.b....', '..a...aa..bbb..b..',
      '.......a...bbb....', '.......a..bbbbb...', '......aa.bbbbbbb..', '......a.a.bbbbbbb.', '.....a...a.bbbbbbb', '.....a...a...b.b..', '....aa...aa..b.b..'],
      { a: pal.b, b: pal.b });
    stars(k, pn.R - 23, pn.bot - 12);
    header(k, { bg: C.black, fg: pal.b, shadowC: hex('#000000'), band: pal.b });
    // 镜面球（挂在顶梁中间，闪光按帧换位置）
    const mx = k.cx - 18, my = k.PT + 2;
    p.rect(mx, k.PT - 1, 1, 4, C.steelDk);
    p.disc(mx, my + 2, 4, C.steel);
    for (let y = -4; y <= 4; y += 2) for (let x = -4; x <= 4; x += 2) if (x * x + y * y <= 16) p.set(mx + x, my + 2 + y, C.steelDk);
    const glint = [[-2, 0], [2, 2], [0, -2], [-1, 3]][k.t % 4]; p.set(mx + glint[0], my + 2 + glint[1], C.white);
    if (k.t % 2) { p.set(pn.L + 6, pn.top + 10, C.white); p.set(pn.R - 12, pn.top + 20, C.white); } else { p.set(pn.L + 12, pn.top + 24, C.white); p.set(pn.R - 7, pn.top + 6, C.white); }
    // 左：圆茶几 + 黄铜留声机
    const [gx, gy] = at(k, -1.6, -0.45);
    p.rect(gx - 1, gy - 8, 2, 8, C.woodDk); p.ellipse(gx, gy - 9, 7, 2, C.wood);
    p.rect(gx - 5, gy - 15, 10, 5, C.woodDk); p.rect(gx - 4, gy - 16, 8, 1, C.black);
    p.line(gx + 2, gy - 15, gx + 4, gy - 22, pal.b);
    for (let i = 0; i < 6; i++) p.line(gx + 4 + i, gy - 22 - i, gx + 4 + i, gy - 22 + i * 0.6, i === 5 ? sh(pal.b, 1.2) : pal.b);
    if (k.t % 2) icon(p, gx + 11, gy - 30, ICONS.note, { a: pal.b, b: pal.b });
    // 地面：人字拼木地板舞池，金色包边
    const f = k.floor, x0 = k.cx - 30, y0 = k.gy(-0.15), w = 60, h = 26;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const band = ((x >> 2) + (y >> 2)) % 2, c = band ? C.woodHi : C.wood;
      f.set(x0 + x, y0 + y, c, ((band ? x : y) % 4 === 0) ? 0.85 : 1);
    }
    f.rect(x0, y0, w, 1, pal.b); f.rect(x0, y0 + h - 1, w, 1, pal.b); f.rect(x0, y0, 1, h, pal.b); f.rect(x0 + w - 1, y0, 1, h, pal.b);
    k.main.outline();
  };

  // 18 信仰创研社 —— 红色学习 + 文创研发："信仰之光"灯塔背板 + 立体灯塔模型（灯按帧扫光）+ 红色读本 / 文创展台
  P.faith = (k) => {
    const { main: p, pal } = k;
    truss(k);
    const pn = panel(k, (x, y, u, v) => mix(pal.a, sh(pal.a, 0.8), v));
    // 背板：金色光芒 + 星
    const ox = k.cx + 6, oy = pn.top + 8;
    for (let a = 0; a < 12; a++) { const ang = Math.PI + a * (Math.PI / 11); for (let r = 6; r < 26; r += 1) if (r % 3) p.set(ox + Math.cos(ang) * r, oy - Math.sin(ang) * r * -1 * -1 + 0, pal.b, 0.9 - r * 0.012); }
    icon(p, pn.L + 4, pn.top + 3, ICONS.star, { a: pal.b }); icon(p, pn.L + 12, pn.top + 9, ['.a.', 'aaa', '.a.'], { a: pal.b }); icon(p, pn.R - 8, pn.top + 3, ['.a.', 'aaa', '.a.'], { a: pal.b });
    // 背板上的书页（翻开的书）
    p.rect(k.cx - 14, pn.bot - 11, 13, 8, pal.c); p.rect(k.cx - 1, pn.bot - 11, 13, 8, sh(pal.c, 0.95)); p.rect(k.cx - 1, pn.bot - 11, 1, 8, sh(pal.c, 0.7));
    for (let y = pn.bot - 9; y < pn.bot - 4; y += 2) { p.rect(k.cx - 12, y, 9, 1, sh(pal.c, 0.8)); p.rect(k.cx + 1, y, 9, 1, sh(pal.c, 0.8)); }
    stars(k, pn.R - 23, pn.bot - 9);
    header(k, { bg: pal.a, fg: pal.b, shadowC: hex('#6a1a12'), band: pal.b });
    // 展台：红色读本、星形徽章、笔记本
    const tb = table(k, { cx: k.cx - 6, w: 38, cloth: pal.a, top: pal.c, band: pal.b });
    for (let i = 0; i < 3; i++) { p.rect(tb.x + 3 + i * 5, tb.top - 7 + i, 4, 8 - i, pal.a); p.rect(tb.x + 3 + i * 5, tb.top - 7 + i, 4, 1, pal.b); }
    for (let i = 0; i < 3; i++) icon(p, tb.x + 20 + i * 5, tb.top - 1, ['.a.', 'aaa', '.a.'], { a: pal.b });
    p.rect(tb.x + 33, tb.top - 2, 4, 4, pal.d);
    // 右：灯塔模型（红白相间，顶灯按帧扫光）
    const [lx, ly] = at(k, 2.05, -0.3);
    for (let y = 0; y < 34; y++) { const r = 5 - Math.floor(y / 12); p.rect(lx - r, ly - 1 - y, r * 2 + 1, 1, Math.floor(y / 6) % 2 ? C.white : pal.a); }
    p.rect(lx - 4, ly - 40, 9, 6, C.black); p.rect(lx - 3, ly - 39, 7, 4, hex('#fff2a8'));
    p.rect(lx - 4, ly - 42, 9, 2, pal.a); p.set(lx, ly - 43, pal.b);
    const beam = k.t % 2 ? -1 : 1;
    for (let i = 5; i < 16; i++) { p.set(lx + beam * i, ly - 38 - Math.floor(i / 5), hex('#fff2a8'), 0.95); p.set(lx + beam * i, ly - 37 + Math.floor(i / 6), hex('#fff2a8'), 0.95); }
    p.rect(lx - 7, ly - 1, 15, 1, C.greyDk);
    k.main.outline();
  };

  // 19 逻辑数学协会 —— 黑板背板（公式 + 几何）+ 桌上大魔方 + 汉诺塔 + 数独画架
  P.logic = (k) => {
    const { main: p, pal } = k;
    const top = k.PT - 4;
    for (const x of [k.x0, k.x1 - 4]) { p.rect(x, top, 4, k.Bb - top, C.wood); p.rect(x, top, 1, k.Bb - top, C.woodHi); }
    const pn = panel(k, (x, y) => (hash2(x, y, 3) < 0.06 ? sh(pal.a, 1.15) : pal.a));
    p.rect(pn.L, pn.bot - 3, pn.R - pn.L, 2, C.wood);
    const chalk = hex('#eef0e8');
    // 圆 + 三角 + 公式划痕
    p.ring(pn.L + 10, pn.top + 9, 6, chalk); p.line(pn.L + 4, pn.top + 9, pn.L + 16, pn.top + 9, chalk); p.set(pn.L + 10, pn.top + 9, pal.c);
    p.line(pn.L + 6, pn.top + 27, pn.L + 18, pn.top + 27, chalk); p.line(pn.L + 6, pn.top + 27, pn.L + 6, pn.top + 19, chalk); p.line(pn.L + 6, pn.top + 19, pn.L + 18, pn.top + 27, chalk);
    icon(p, pn.L + 22, pn.top + 4, ['aaaaa', '.a.a.', '.a.a.', '.a.a.'], { a: chalk });   // π
    for (let r = 0; r < 4; r++) for (let x = 0; x < 14 + (r * 5) % 9; x++) if (hash2(x, r, 6) < 0.75) p.set(pn.L + 29 + x, pn.top + 5 + r * 5 + (x % 3 === 0 ? -1 : 0), chalk);
    p.rect(pn.L + 22, pn.top + 24, 10, 1, chalk); p.rect(pn.L + 26, pn.top + 22, 1, 5, chalk);  // +
    stars(k, pn.R - 23, pn.bot - 12);
    header(k, { bg: pal.b, fg: pal.a, shadowC: sh(pal.b, 0.7), band: pal.c });
    // 展台：大魔方 + 汉诺塔
    const tb = table(k, { cx: k.cx - 4, w: 40, cloth: pal.a, top: C.woodHi, band: pal.c });
    const cx = tb.x + 4, cy = tb.top - 10, cc = [hex('#e8352a'), hex('#f2c040'), hex('#3a8ad8'), hex('#3aa85a'), C.white, hex('#ff8a2a')];
    p.rect(cx, cy, 13, 3, C.black); p.rect(cx, cy + 3, 13, 9, C.black);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { p.rect(cx + 1 + i * 4, cy + 4 + j * 3, 3, 2, cc[(i + j * 2 + k.t) % 6]); p.rect(cx + 1 + i * 4, cy, 3, 2, cc[(i + 5) % 6], 1.1); }
    const hy = tb.top + 1;
    p.rect(tb.x + 20, hy - 1, 18, 2, C.woodDk);
    for (const x of [tb.x + 23, tb.x + 29, tb.x + 35]) p.rect(x, hy - 10, 1, 10, C.woodDk);
    const rings = [[7, pal.c], [5, hex('#3a8ad8')], [3, hex('#e8352a')]];
    rings.forEach(([w, c], i) => { const peg = i === 2 && k.t % 2 ? tb.x + 29 : tb.x + 23, y = i === 2 && k.t % 2 ? hy - 3 : hy - 3 - i * 2; p.rect(peg - (w >> 1), y, w, 2, c); });
    // 右：数独画架
    const [ex, ey] = at(k, 1.75, -0.25);
    p.line(ex - 6, ey, ex - 2, ey - 26, C.woodDk); p.line(ex + 6, ey, ex + 2, ey - 26, C.woodDk); p.line(ex, ey - 26, ex, ey - 2, C.woodDk);
    p.rect(ex - 7, ey - 25, 15, 15, C.white);
    for (let i = 0; i <= 9; i++) { p.rect(ex - 7 + Math.round(i * 1.6), ey - 25, 1, 15, i % 3 === 0 ? C.ink : hex('#c8ccd2')); p.rect(ex - 7, ey - 25 + Math.round(i * 1.6), 15, 1, i % 3 === 0 ? C.ink : hex('#c8ccd2')); }
    for (let i = 0; i < 9; i++) if (hash2(i, 2, 7) < 0.55) p.set(ex - 6 + (i % 3) * 5 + 1, ey - 24 + Math.floor(i / 3) * 5 + 1, pal.c);
    k.main.outline();
  };

  // 20 朗诵协会 —— 月夜诗卷背板（挂轴式楣板）+ 圆形小舞台 + 复古话筒 + 谱架
  P.recite = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: hex('#4a4e6a'), dk: hex('#2a2e4a') });
    const pn = panel(k, (x, y, u, v) => (hash2(x, y, 5) < 0.02 ? hex('#fff8d8') : mix(pal.a, sh(pal.a, 0.7), v)));
    p.disc(pn.R - 13, pn.top + 11, 7, pal.b); p.disc(pn.R - 15, pn.top + 9, 2, sh(pal.b, 0.92)); p.set(pn.R - 10, pn.top + 13, sh(pal.b, 0.92));
    // 竖排诗行（墨点竖线，像手卷）
    p.rect(pn.L + 3, pn.top + 3, 24, pn.bot - pn.top - 7, hex('#f4ecc8'));
    for (let i = 0; i < 5; i++) for (let y = 0; y < 22 - (i % 2) * 6; y += 2) p.rect(pn.L + 23 - i * 4, pn.top + 6 + y, 2, 1, C.ink, 0.9);
    p.rect(pn.L + 5, pn.bot - 9, 3, 3, C.red);
    stars(k, pn.R - 23, pn.bot - 9);
    // 挂轴楣板：两端木轴头
    header(k, { bg: pal.b, fg: pal.a, shadowC: sh(pal.b, 0.75), draw: (x, y, w, h) => {
      p.rect(x, y, w, h, pal.b); p.rect(x, y + 1, w, 1, sh(pal.b, 0.85));
      p.rect(x - 4, y - 1, 4, h + 2, pal.d); p.rect(x + w, y - 1, 4, h + 2, pal.d); p.rect(x - 4, y - 1, 4, 1, sh(pal.d, 1.3)); p.rect(x + w, y - 1, 4, 1, sh(pal.d, 1.3)); } });
    // 地面：低圆舞台（木 + 一圈灯），舞台在前景层，中间复古话筒
    const fr = k.front, [sx, sy] = [k.cx, k.gy(0.35)];
    fr.ellipse(sx, sy, 20, 8, C.wood); fr.ellipse(sx, sy - 1, 20, 7, C.woodHi); fr.rect(sx - 20, sy, 41, 3, C.woodDk);
    for (let i = 0; i < 7; i++) fr.set(sx - 18 + i * 6, sy + 1, (i + k.t) % 2 ? hex('#fff2a8') : hex('#c89030'));
    fr.rect(sx, sy - 24, 1, 22, C.steel); fr.rect(sx - 4, sy - 2, 9, 1, C.steelDk);
    fr.ellipse(sx, sy - 27, 2, 4, C.steel); for (let y = -30; y < -24; y += 2) fr.rect(sx - 1, sy + y, 3, 1, C.steelDk);
    fr.rect(sx - 3, sy - 28, 1, 3, C.steelDk); fr.rect(sx + 3, sy - 28, 1, 3, C.steelDk);
    if (k.t % 2) { fr.set(sx + 6, sy - 30, pal.b); fr.set(sx + 8, sy - 32, pal.b); }
    // 左：谱架；右：诗集小桌
    const [mx, my] = at(k, -1.6, -0.6);
    p.rect(mx, my - 18, 1, 18, C.black); p.line(mx - 4, my, mx, my - 6, C.black); p.line(mx + 4, my, mx, my - 6, C.black);
    p.rect(mx - 6, my - 24, 13, 7, C.black); p.rect(mx - 5, my - 23, 11, 5, C.white); for (let y = my - 22; y < my - 18; y += 2) p.rect(mx - 4, y, 9, 1, hex('#8a8e96'));
    const tb = table(k, { cx: k.cx + 30 - 2, w: 18, y: -0.9, cloth: pal.a, top: pal.b });
    p.rect(tb.x + 3, tb.top - 3, 5, 4, pal.c); p.rect(tb.x + 9, tb.top - 2, 5, 3, C.red);
    k.main.outline(); k.front.outline();
  };

  // 21 体育裁判员协会 —— 裁判服黑白竖条背板 + 红黄牌 + 翻牌记分牌 + 高脚裁判椅（前景）
  P.referee = (k) => {
    const { main: p, pal } = k;
    truss(k);
    const pn = panel(k, (x) => (((x - k.x0) >> 2) % 2 ? C.white : pal.a));
    // 胸前口哨 + 红黄牌
    p.rect(k.cx - 11, pn.top + 6, 22, 16, pal.d);
    p.rect(k.cx - 8, pn.top + 9, 7, 10, pal.c); p.rect(k.cx + 1, pn.top + 8, 7, 10, pal.b);
    p.rect(k.cx - 8, pn.top + 9, 7, 1, sh(pal.c, 1.2)); p.rect(k.cx + 1, pn.top + 8, 7, 1, sh(pal.b, 1.2));
    stars(k, pn.L + 2, pn.bot - 9);
    header(k, { bg: pal.a, fg: C.white, band: pal.b });
    // 展台：翻牌记分牌（3:2，翻牌按帧）+ 口哨
    const tb = table(k, { cx: k.cx + 6, w: 36, y: -0.9, cloth: pal.a, top: C.white, band: pal.b });
    const bx = tb.x + 4, by = tb.top - 14;
    p.rect(bx, by, 22, 14, C.greyDk); p.rect(bx + 1, by + 1, 9, 12, C.black); p.rect(bx + 12, by + 1, 9, 12, C.black);
    icon(p, bx + 3, by + 3, ['aaa', '..a', 'aaa', '..a', 'aaa'], { a: C.white });
    icon(p, bx + 14, by + 3, k.t % 2 ? ['aaa', '..a', 'aaa', 'a..', 'aaa'] : ['aaa', '..a', '.aa', '..a', 'aaa'], { a: C.white });
    p.rect(bx + 1, by + 7, 20, 1, C.greyDk);
    p.rect(tb.x + 29, tb.top - 2, 4, 3, C.steel); p.rect(tb.x + 27, tb.top - 1, 2, 1, C.steel); p.line(tb.x + 33, tb.top - 1, tb.x + 34, tb.top + 3, C.red);
    // 左：高脚裁判椅（前景层，约 2.2 m，梯子 + 座位 + 遮阳伞）
    const fr = k.front, [cx, cy] = at(k, -2.05, 0.2);
    for (const dx of [-6, 5]) { fr.line(cx + dx, cy, cx + dx * 0.6, cy - 26, C.white); fr.line(cx + dx + 1, cy, cx + dx * 0.6 + 1, cy - 26, C.steel); }
    for (let y = cy - 4; y > cy - 26; y -= 5) fr.rect(cx - 5, y, 11, 1, C.white);
    fr.rect(cx - 6, cy - 28, 13, 3, pal.e); fr.rect(cx - 6, cy - 36, 2, 9, pal.e); fr.rect(cx + 5, cy - 36, 2, 9, pal.e); fr.rect(cx - 6, cy - 36, 13, 2, pal.e);
    fr.rect(cx, cy - 46, 1, 10, C.steelDk);
    for (let x = -9; x <= 9; x++) fr.rect(cx + x, cy - 48 + Math.round(Math.abs(x) * 0.3), 1, 2, ((x + 9) >> 2) % 2 ? C.white : pal.b);
    // 右：一根中线旗（巡边旗）插在小底座上
    const [lx, ly] = at(k, 1.8, -0.2);
    p.rect(lx, ly - 24, 1, 24, C.black); p.rect(lx - 2, ly - 1, 5, 1, C.greyDk);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) p.set(lx + 1 + x, ly - 24 + y, ((x >> 2) + (y >> 2)) % 2 ? pal.b : pal.c);
    k.main.outline(); k.front.outline();
  };

  // 22 勤业文学社 —— 方格稿纸背板（红格 + 墨迹 + 印章）+ 打字机 + 投稿箱 + 插在墨水瓶里的大钢笔
  P.literature = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: C.wood, dk: C.woodDk });
    const pn = panel(k, (x, y) => (((x - k.x0) % 6 === 0 || (y - k.PT) % 6 === 0) ? hex('#e8a8a0') : pal.a));
    for (let i = 0; i < 40; i++) {
      const cx = pn.L + 2 + (i % 7) * 6 + 2, cy = pn.top + 2 + Math.floor(i / 7) * 6 + 1;
      if (cy > pn.bot - 5 || hash2(i, 1, 4) < 0.25) continue;
      icon(p, cx - 1, cy, [['a.a', '.a.', 'aaa'], ['aaa', '.a.', 'a.a'], ['.a.', 'aaa', '.aa'], ['aa.', '.aa', 'a.a']][i % 4], { a: pal.b });
    }
    p.rect(pn.R - 10, pn.bot - 10, 7, 7, pal.d); p.rect(pn.R - 9, pn.bot - 9, 5, 5, sh(pal.d, 1.2)); p.rect(pn.R - 8, pn.bot - 8, 3, 3, pal.d);
    stars(k, pn.L + 2, pn.bot - 9);
    header(k, { bg: pal.a, fg: pal.b, shadowC: hex('#c8b898'), band: pal.d });
    // 展台：打字机 + 社刊一摞
    const tb = table(k, { cx: k.cx - 2, w: 34, cloth: pal.c, top: pal.a });
    const tx = tb.x + 3, ty = tb.top + 1;
    p.rect(tx, ty - 6, 14, 6, C.black); p.rect(tx + 1, ty - 10, 12, 4, C.black); p.rect(tx + 3, ty - 13, 8, 4, C.white);
    for (let i = 0; i < 6; i++) p.set(tx + 1 + i * 2, ty - 3, C.steel);
    p.rect(tx - 1, ty - 10, 16, 1, C.steelDk);
    for (let i = 0; i < 4; i++) p.rect(tb.x + 21, tb.top - 1 - i * 2, 9, 2, [pal.d, C.white, pal.c, C.white][i]);
    // 右：木投稿箱
    const [bx, by] = at(k, 1.15, -0.3);
    p.rect(bx - 7, by - 14, 14, 14, C.woodDk); p.rect(bx - 7, by - 14, 14, 2, C.wood); p.rect(bx - 4, by - 13, 8, 1, C.black);
    p.rect(bx - 4, by - 9, 8, 5, pal.a); p.rect(bx - 3, by - 8, 6, 1, pal.d); p.rect(bx - 3, by - 6, 4, 1, pal.d);
    if (k.t % 2) { p.rect(bx - 2, by - 17, 4, 4, C.white); p.rect(bx - 1, by - 16, 2, 1, pal.d); }
    // 左：大钢笔插在墨水瓶里（1.8 m 地标件）
    const [qx, qy] = at(k, -1.65, -0.3);
    p.rect(qx - 6, qy - 9, 13, 9, hex('#2a3a6a')); p.rect(qx - 4, qy - 12, 9, 3, hex('#2a3a6a')); p.rect(qx - 5, qy - 7, 11, 3, pal.a);
    p.rect(qx - 5, qy - 9, 2, 6, hex('#5a6aa8'));
    for (let i = 0; i < 26; i++) { const x = qx + Math.round(i * 0.15), y = qy - 12 - i; p.rect(x - 1, y, 3, 1, i < 3 ? C.gold : i > 20 ? C.gold : C.black); }
    p.set(qx + 4, qy - 34, C.gold);
    k.main.outline();
  };

  // 23 中国传统节日文化社 —— 顶梁挂一串红灯笼 + 节日转盘背板 + 前面一条灯谜绳
  P.festival = (k) => {
    const { main: p, pal } = k;
    const tr = truss(k);
    const pn = panel(k, (x, y) => (hash2(x >> 1, y >> 1, 8) < 0.06 ? sh(pal.c, 0.95) : pal.c));
    // 节日转盘：八格，每格一个节日色块 + 小图标，中心金扣，指针按帧转
    const cx = k.cx, cy = pn.top + 18, R = 11;
    const seg = [hex('#e8352a'), hex('#f2c040'), hex('#8ac86a'), hex('#3a8a6a'), hex('#e86aa8'), hex('#f4e0a0'), hex('#e8a03a'), hex('#c8ccd2')];
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const d = x * x + y * y; if (d > R * R) continue;
      const a = (Math.atan2(y, x) + Math.PI * 2) % (Math.PI * 2), s = Math.floor(a / (Math.PI / 4));
      p.set(cx + x, cy + y, d > (R - 1) ** 2 ? pal.b : seg[s], ((a / (Math.PI / 4)) % 1) < 0.08 ? 0.75 : 1);
    }
    p.disc(cx, cy, 3, pal.b); p.set(cx, cy, pal.a);
    const pa = -Math.PI / 2 + k.t * (Math.PI / 4);
    p.line(cx, cy, cx + Math.cos(pa) * 8, cy + Math.sin(pa) * 8, C.ink);
    stars(k, k.cx - 9, k.Bb + 1);
    header(k, { bg: pal.a, fg: pal.b, shadowC: hex('#6a1a12'), band: pal.b });
    // 顶梁挂四盏红灯笼（金穗按帧摆，夜里发光）
    for (let i = 0; i < 4; i++) {
      const lx = [tr.L + 5, tr.L + 13, tr.R - 13, tr.R - 5][i], ly = tr.top + 9;
      p.rect(lx, tr.top + 5, 1, 2, C.ink);
      p.ellipse(lx, ly + 3, 4, 4, pal.a); p.rect(lx - 4, ly + 1, 9, 1, sh(pal.a, 1.2)); p.rect(lx - 2, ly - 1, 5, 1, pal.b); p.rect(lx - 2, ly + 7, 5, 1, pal.b);
      p.rect(lx + ((k.t + i) % 2 ? 1 : 0), ly + 8, 1, 4, pal.b);
    }
    // 展台：红布，香囊 + 粽子 + 月饼模
    const tb = table(k, { cx: k.cx, w: 38, y: -0.8, cloth: pal.a, top: pal.c, band: pal.b });
    p.disc(tb.x + 6, tb.top - 1, 2, hex('#e86aa8')); p.rect(tb.x + 6, tb.top - 5, 1, 3, pal.b);
    icon(p, tb.x + 13, tb.top - 4, ['..a..', '.aaa.', 'abaaa', 'aaaaa'], { a: hex('#3a8a6a'), b: hex('#8ac86a') });
    p.disc(tb.x + 25, tb.top - 1, 3, C.woodHi); p.ring(tb.x + 25, tb.top - 1, 2, C.woodDk);
    p.rect(tb.x + 31, tb.top - 4, 4, 5, pal.b);
    // 前景：两根短杆 + 灯谜绳（一串彩色纸条随帧轻摆）
    const fr = k.front, y0 = k.gy(0.4), xa = k.cx - 30, xb = k.cx + 30;
    for (const x of [xa, xb]) { fr.rect(x, y0 - 22, 2, 22, C.woodDk); fr.rect(x - 1, y0 - 1, 4, 1, C.woodDk); fr.disc(x, y0 - 23, 1, pal.a); }
    const strips = [hex('#ff6a5a'), hex('#ffd23f'), hex('#8ad8ff'), hex('#a8e88a'), hex('#ffb0e0')];
    for (let x = xa + 2; x < xb; x++) fr.set(x, y0 - 21 + Math.round(Math.sin(((x - xa) / (xb - xa)) * Math.PI) * 3), C.ink);
    for (let i = 0; i < 9; i++) {
      const x = xa + 6 + i * 6, y = y0 - 21 + Math.round(Math.sin(((x - xa) / (xb - xa)) * Math.PI) * 3) + 1, sw = ((i + k.t) % 2);
      fr.rect(x + sw, y, 3, 7, strips[i % strips.length]); fr.set(x + 1 + sw, y + 2, sh(strips[i % strips.length], 0.7));
    }
    k.main.outline(); k.front.outline();
  };

  // 24 理想航天学习团 —— 星空背板（地球弧 + 带环行星 + 轨道卫星）+ 2.8 m 火箭立在红色发射塔里 + 卫星 / 头盔模型
  P.space = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: hex('#4a5070'), dk: hex('#2a3050') });
    const pn = panel(k, (x, y) => (hash2(x, y, 11) < 0.04 ? C.white : hash2(x, y, 12) < 0.02 ? pal.c : pal.a));
    // 地球弧
    for (let x = pn.L; x < pn.R; x++) { const h = Math.round(7 - ((x - k.cx) / 14) ** 2); for (let y = 0; y < h; y++) p.set(x, pn.bot - 1 - y, y === h - 1 ? hex('#9fd8ff') : (hash2(x >> 1, y, 3) < 0.4 ? hex('#3aa85a') : hex('#2a6ad8'))); }
    // 带环行星 + 轨道卫星
    p.disc(pn.L + 9, pn.top + 9, 4, hex('#e8a05a')); p.line(pn.L + 2, pn.top + 11, pn.L + 16, pn.top + 7, hex('#f4e0a0'));
    for (let a = 0; a < 40; a += 2) { const ang = (a / 40) * Math.PI * 2; p.set(k.cx + Math.cos(ang) * 16, pn.top + 13 + Math.sin(ang) * 6, sh(C.white, 0.7)); }
    const sa = k.t * (Math.PI / 2) + 0.4; const [sx, sy] = [k.cx + Math.cos(sa) * 16, pn.top + 13 + Math.sin(sa) * 6];
    p.rect(sx - 1, sy - 1, 3, 3, pal.d); p.rect(sx - 4, sy, 3, 1, hex('#3a6ad8')); p.rect(sx + 2, sy, 3, 1, hex('#3a6ad8'));
    stars(k, pn.R - 19, pn.top + 2);
    header(k, { bg: pal.a, band: pal.b });
    // 展台：卫星模型（金箔 + 太阳翼）+ 航天头盔
    const tb = table(k, { cx: k.cx - 6, w: 34, cloth: pal.a, top: C.white, band: pal.b });
    p.rect(tb.x + 6, tb.top - 6, 5, 5, pal.d); p.rect(tb.x + 1, tb.top - 4, 5, 2, hex('#3a6ad8')); p.rect(tb.x + 11, tb.top - 4, 5, 2, hex('#3a6ad8'));
    p.disc(tb.x + 24, tb.top - 4, 5, C.white); p.ellipse(tb.x + 24, tb.top - 4, 3, 2, pal.d); p.rect(tb.x + 20, tb.top, 9, 1, C.steel);
    // 右：发射塔 + 火箭（尾焰按帧闪）
    const [rx, ry] = at(k, 1.45, -0.3);
    for (const dx of [-8, 7]) { p.rect(rx + dx, ry - 46, 2, 46, pal.b); for (let y = ry - 44; y < ry; y += 5) p.line(rx + dx, y, rx + dx + (dx < 0 ? 2 : -0), y + 4, sh(pal.b, 0.7)); }
    for (let y = ry - 44; y < ry; y += 10) p.rect(rx - 8, y, 4, 1, pal.b);
    p.rect(rx - 3, ry - 38, 7, 32, C.white); p.rect(rx - 3, ry - 38, 2, 32, sh(C.white, 0.88));
    for (let i = 0; i < 4; i++) p.rect(rx - 2 + Math.floor(i / 2), ry - 44 + i * 2, 5 - Math.floor(i / 2) * 2, 2, pal.b);
    p.rect(rx - 3, ry - 26, 7, 2, pal.b); p.disc(rx, ry - 31, 1, hex('#3a6ad8'));
    p.rect(rx - 6, ry - 11, 3, 6, pal.b); p.rect(rx + 4, ry - 11, 3, 6, pal.b);
    if (k.t % 2) { p.rect(rx - 2, ry - 5, 5, 3, hex('#ffd23f')); p.set(rx, ry - 2, hex('#ff8a3a')); } else p.rect(rx - 1, ry - 5, 3, 2, hex('#ff8a3a'));
    p.rect(rx - 10, ry - 1, 21, 1, C.greyDk);
    // 地面：发射坪（灰方块 + 黄黑斜纹边）
    const f = k.floor, x0 = k.cx + 8, y0 = k.gy(-0.1), w = 30, h = 18;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const edge = x < 2 || y < 2 || x >= w - 2 || y >= h - 2;
      f.set(x0 + x, y0 + y, edge ? (((x + y) >> 1) % 2 ? C.black : hex('#f2c040')) : hex('#8a8e96'));
    }
    k.main.outline();
  };

  // 25 棋牌协会 —— 绿呢背板（四花色 + 围棋角）+ 地面巨型象棋棋盘（棋子是可以踩的地贴）+ 围棋展台
  P.chess = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: C.wood, dk: C.woodDk });
    const pn = panel(k, (x, y) => (hash2(x, y, 4) < 0.08 ? sh(pal.c, 1.08) : pal.c));
    const suit = [['.a.', 'aaa', 'a.a'], ['a.a', 'aaa', '.a.'], ['.a.', 'aaa', '.a.'], ['.a.', 'aaa', 'aaa']];
    suit.forEach((g, i) => { const x = pn.L + 4 + i * 10, y = pn.top + 4; p.rect(x - 2, y - 2, 8, 11, C.white); icon(p, x, y + 1, g, { a: i % 2 ? pal.b : C.black }); });
    // 围棋棋盘一角
    const gx = pn.R - 18, gy = pn.top + 15;
    p.rect(gx, gy, 16, 16, C.woodHi);
    for (let i = 0; i < 5; i++) { p.rect(gx + 2 + i * 3, gy + 2, 1, 13, C.woodDk); p.rect(gx + 2, gy + 2 + i * 3, 13, 1, C.woodDk); }
    for (const [i, j, c] of [[1, 1, C.black], [2, 1, C.white], [2, 2, C.black], [3, 2, C.white], [1, 3, C.white]]) p.disc(gx + 2 + i * 3, gy + 2 + j * 3, 1, c);
    stars(k, pn.L + 2, pn.bot - 9);
    header(k, { bg: pal.a, fg: hex('#fbeed8'), shadowC: C.woodDk, band: pal.b });
    // 展台：扑克牌扇、骰子
    const tb = table(k, { cx: k.cx - 8, w: 30, cloth: pal.c, top: pal.a });
    for (let i = 0; i < 4; i++) { p.rect(tb.x + 4 + i * 2, tb.top - 6 + Math.abs(i - 1.5), 4, 6, C.white); p.set(tb.x + 5 + i * 2, tb.top - 5 + Math.abs(i - 1.5), i % 2 ? pal.b : C.black); }
    p.rect(tb.x + 18, tb.top - 3, 4, 4, C.white); p.set(tb.x + 19, tb.top - 2, pal.b); p.set(tb.x + 20, tb.top - 1, C.black);
    rollup(k, k.x1 - 16, -0.4, pal.c, pal.a, ['.a.', 'aaa', 'a.a'], { a: C.white });
    // 地面：象棋棋盘（米色底、黑线、中间楚河一格空），棋子圆片红黑各几枚
    const f = k.floor, x0 = k.cx - 28, y0 = k.gy(0.05), cols = 8, rows = 5, cs = 7;
    f.rect(x0 - 3, y0 - 2, cols * cs + 7, rows * cs + 5, pal.a);
    f.rect(x0 - 2, y0 - 1, cols * cs + 5, rows * cs + 3, hex('#f0dca8'));
    for (let i = 0; i <= cols; i++) { f.rect(x0 + i * cs, y0, 1, 2 * cs, C.ink); f.rect(x0 + i * cs, y0 + 3 * cs, 1, 2 * cs + 1, C.ink); }
    for (let j = 0; j <= rows; j++) if (j !== 2.5) f.rect(x0, y0 + j * cs, cols * cs + 1, 1, C.ink);
    f.rect(x0, y0 + 2 * cs, 1, cs, C.ink); f.rect(x0 + cols * cs, y0 + 2 * cs, 1, cs, C.ink);
    const pieces = [[0, 0, 1], [4, 0, 1], [7, 0, 1], [2, 1, 1], [1, 5, 0], [4, 5, 0], [6, 4, 0], [3, 3, 0]];
    for (const [i, j, red] of pieces) { const px = x0 + i * cs, py = y0 + j * cs; f.disc(px, py, 3, hex('#f4e0b0')); f.ring(px, py, 3, red ? pal.b : C.black); f.set(px, py, red ? pal.b : C.black); }
    k.main.outline();
  };

  // 26 基础英语协会 —— English Corner：黑板写 Hello!、字母积木垛、地球仪、"Hi!" 气泡立牌
  P.english = (k) => {
    const { main: p, pal } = k;
    truss(k);
    const pn = panel(k, (x, y) => (y - k.PT < 3 ? pal.a : hash2(x, y, 9) < 0.05 ? sh(hex('#2f4a3f'), 1.15) : hex('#2f4a3f')));
    drawText(p, 'Hello!', k.cx - 4, pn.top + 13, hex('#eef0e8'));
    p.line(pn.L + 6, pn.top + 22, pn.R - 14, pn.top + 22, pal.c);
    for (let i = 0; i < 3; i++) p.rect(pn.L + 6, pn.top + 25 + i * 2, 18 - i * 4, 1, hex('#c8d0c8'));
    stars(k, pn.R - 19, pn.bot - 9);
    header(k, { bg: pal.a, band: pal.b });
    // 展台：地球仪 + 单词卡
    const tb = table(k, { cx: k.cx + 4, w: 30, cloth: pal.a, top: C.white, band: pal.b });
    p.rect(tb.x + 7, tb.top - 1, 1, 2, C.gold); p.rect(tb.x + 5, tb.top + 1, 5, 1, C.goldDk);
    p.disc(tb.x + 7, tb.top - 6, 5, hex('#3a8ad8')); p.ring(tb.x + 7, tb.top - 6, 6, C.gold);
    for (const [dx, dy] of [[-2, -2], [-1, -2], [1, 0], [2, 1], [0, 1], [-3, 1]]) p.set(tb.x + 7 + dx + (k.t % 2), tb.top - 6 + dy, hex('#5ab85a'));
    for (let i = 0; i < 3; i++) { p.rect(tb.x + 16 + i * 4, tb.top - 4 + i, 5, 4, C.white); p.rect(tb.x + 17 + i * 4, tb.top - 3 + i, 3, 1, [pal.b, pal.a, pal.c][i]); }
    // 左：字母积木垛 A B C
    const [bx, by] = at(k, -1.55, -0.3);
    const block = (x, y, c, letter) => { p.rect(x, y - 10, 11, 10, c); p.rect(x, y - 13, 11, 3, sh(c, 1.25)); drawText(p, letter, x + 6, y - 4, C.white, sh(c, 0.6)); };
    block(bx - 11, by, pal.b, 'A'); block(bx, by, pal.c, 'B'); block(bx - 6, by - 10, hex('#3aa85a'), 'C');
    // 右：气泡立牌 "Hi!"
    const [sx, sy] = at(k, 1.6, -0.2);
    p.rect(sx, sy - 18, 1, 18, C.steelDk); p.rect(sx - 3, sy - 1, 7, 1, C.greyDk);
    p.ellipse(sx, sy - 25, 9, 6, C.white); p.rect(sx - 4, sy - 20, 3, 3, C.white);
    drawText(p, 'Hi!', sx, sy - 24, pal.b);
    k.main.outline();
  };

  // 27 辩论协会 —— 正反两色分屏 + 中间 VS + 两张对峙辩论台（正 / 反）+ 中间计时牌
  P.debate = (k) => {
    const { main: p, pal } = k;
    truss(k);
    const pn = panel(k, (x, y, u) => (u + (y - k.PT) * 0.004 < 0.5 ? pal.a : pal.b));
    p.line(k.cx + 3, pn.top, k.cx - 3, pn.bot - 1, C.white);
    p.disc(k.cx, pn.top + 14, 8, pal.c);
    drawText(p, 'VS', k.cx, pn.top + 14, C.white, sh(pal.c, 0.55));
    stars(k, pn.L + 2, pn.top + 2);
    header(k, { bg: C.black, fg: pal.c, shadowC: C.black, band: pal.c });
    // 中间：计时牌（数码管 3:00 → 2:59 …）
    const [tx, ty] = at(k, 0, -1.05);
    p.rect(tx, ty - 8, 1, 8, C.greyDk); p.rect(tx - 9, ty - 17, 19, 10, C.black); p.rect(tx - 8, ty - 16, 17, 8, hex('#2a0e0e'));
    const digits = [['aaa', '..a', '.aa', '..a', 'aaa'], ['aaa', 'a.a', 'a.a', 'a.a', 'aaa'], ['aaa', 'a..', 'aaa', '..a', 'aaa'], ['aaa', 'a.a', 'aaa', '..a', 'aaa']];
    const sec = [[0, 1, 1], [3, 2, 3], [3, 2, 2], [3, 2, 1]][k.t % 4];
    const digitRows = (v) => v === 0 ? digits[0] : v === 1 ? digits[1] : v === 2 ? digits[2] : digits[3];
    icon(p, tx - 7, ty - 15, k.t % 4 === 0 ? digits[0] : ['aaa', '..a', 'aaa', 'a..', 'aaa'], { a: hex('#ff4a3a') });
    p.set(tx - 3, ty - 14, hex('#ff4a3a')); p.set(tx - 3, ty - 12, hex('#ff4a3a'));
    icon(p, tx - 1, ty - 15, k.t % 4 === 0 ? digits[1] : ['aaa', 'a..', 'aaa', '..a', 'aaa'], { a: hex('#ff4a3a') });
    icon(p, tx + 3, ty - 15, k.t % 4 === 0 ? digits[1] : digitRows(sec[2] === 3 ? 3 : sec[2]), { a: hex('#ff4a3a') });
    // 左右两张辩论台：斜着相对，前脸写「正」「反」，台上话筒
    const desk = (dx, c, ch, face) => {
      const [x, y] = at(k, dx, -0.35);
      p.rect(x - 11, y - 18, 22, 4, sh(c, 1.25)); p.rect(x - 11, y - 14, 22, 14, c);
      p.rect(x - 11, y - 14, 22, 1, sh(c, 0.75)); p.rect(x + face * 10, y - 14, 1, 14, sh(c, 0.7));
      drawText(p, ch, x, y - 7, C.white, sh(c, 0.5));
      p.line(x - face * 4, y - 18, x - face * 1, y - 24, C.black); p.rect(x - face * 1 - 1, y - 26, 2, 3, C.black);
    };
    desk(-1.15, pal.a, '正', 1); desk(1.15, pal.b, '反', -1);
    // 地面：两张台子中间一条金边地毯
    const f = k.floor; f.rect(k.cx - 8, k.gy(-0.3), 16, 26, pal.c); f.rect(k.cx - 7, k.gy(-0.3), 14, 26, hex('#3a2a4a')); f.rect(k.cx - 1, k.gy(-0.3), 2, 26, sh(pal.c, 0.8));
    k.main.outline();
  };

  // 28 文创协会 —— 帆布袋 + 徽章板的商品墙 + 旋转明信片架（按帧转）+ 盖章台（对接护照集章）
  P.creative = (k) => {
    const { main: p, pal } = k;
    truss(k);
    const pn = panel(k, (x, y) => (hash2(x >> 1, y >> 1, 2) < 0.05 ? sh(pal.d, 0.95) : pal.d));
    // 三只帆布袋（印不同小图案）
    [[pal.a, ICONS.heart], [pal.c, ICONS.star], [pal.b, ICONS.leaf]].forEach(([c, ic], i) => {
      const x = pn.L + 3 + i * 11, y = pn.top + 5;
      p.ring(x + 4, y, 3, C.woodDk); p.rect(x, y + 1, 9, 12, hex('#f0e6d0')); p.rect(x, y + 1, 9, 1, sh(hex('#f0e6d0'), 0.85));
      icon(p, x + 2, y + 5, ic, { a: c });
    });
    // 徽章板：圆点阵
    const bx = pn.R - 15, by = pn.top + 4;
    p.rect(bx, by, 13, 20, hex('#3a3e44'));
    for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) p.disc(bx + 3 + i * 4, by + 3 + j * 5, 1, [pal.a, pal.b, pal.c, C.white][(i + j) % 4]);
    stars(k, pn.L + 3, pn.bot - 9);
    header(k, { bg: pal.a, band: pal.b });
    // 展台：牛皮纸台布，本子 + 贴纸
    const tb = table(k, { cx: k.cx - 2, w: 30, cloth: pal.d, top: C.white, band: pal.a });
    for (let i = 0; i < 3; i++) { p.rect(tb.x + 3 + i * 6, tb.top - 2 - i, 5, 3 + i, [pal.a, pal.b, pal.c][i]); p.rect(tb.x + 3 + i * 6, tb.top - 2 - i, 1, 3 + i, C.white); }
    p.rect(tb.x + 22, tb.top - 1, 5, 4, C.white); p.disc(tb.x + 24, tb.top + 1, 1, pal.b);
    // 左：旋转明信片架（四层，每帧换一面颜色）
    const [rx, ry] = at(k, -1.65, -0.35);
    p.rect(rx, ry - 40, 1, 40, C.steelDk); p.rect(rx - 4, ry - 1, 9, 1, C.greyDk);
    const cards = [hex('#ffd0a8'), hex('#a8d8ff'), hex('#c8f0b0'), hex('#ffc0d8'), hex('#fff0a8')];
    for (let r = 0; r < 4; r++) for (let i = -1; i <= 1; i++) {
      const w = i === 0 ? 5 : 3, x = rx + i * 5 - (i === 0 ? 2 : i < 0 ? 1 : 0), y = ry - 38 + r * 8;
      p.rect(x, y, w, 6, cards[(r + i + k.t + 5) % 5], i === 0 ? 1 : 0.85); p.rect(x, y + 4, w, 1, C.white, 0.9);
    }
    // 右：盖章台（大红章 + 印泥，按帧抬起 / 落下）
    const [sx, sy] = at(k, 1.6, -0.4);
    p.rect(sx - 6, sy - 12, 12, 12, pal.d); p.rect(sx - 6, sy - 12, 12, 1, sh(pal.d, 1.2));
    p.rect(sx - 5, sy - 14, 10, 2, C.white); p.disc(sx + 3, sy - 15, 1, C.red);
    const up = k.t % 2 ? 4 : 0;
    p.rect(sx - 4, sy - 19 - up, 5, 4, C.red); p.rect(sx - 3, sy - 24 - up, 3, 5, C.woodDk); p.disc(sx - 2, sy - 25 - up, 2, C.woodDk);
    if (!up) p.rect(sx - 4, sy - 14, 5, 1, C.red);
    k.main.outline();
  };

  // 29 校园法苑协会 —— 深蓝背板 + 金色天平 + 木质审判台（法槌按帧敲）+ 法典书架
  P.law = (k) => {
    const { main: p, pal } = k;
    const top = k.PT - 4;
    for (const x of [k.x0, k.x1 - 4]) { p.rect(x, top, 4, k.Bb - top, pal.c); p.rect(x, top, 1, k.Bb - top, sh(pal.c, 1.3)); }
    const pn = panel(k, (x, y) => (hash2(x, y, 3) < 0.04 ? sh(pal.a, 1.1) : pal.a));
    // 天平
    const cx = k.cx, cy = pn.top + 5;
    p.rect(cx, cy, 1, 22, pal.b); p.rect(cx - 5, cy + 22, 11, 2, pal.b); p.disc(cx, cy, 1, pal.b);
    const tilt = k.t % 2 ? 1 : 0;
    p.line(cx - 13, cy + 3 + tilt, cx + 13, cy + 3 - tilt, pal.b);
    for (const [dx, d] of [[-12, tilt], [12, -tilt]]) {
      p.line(cx + dx, cy + 3 + d, cx + dx - 4, cy + 12 + d, pal.b); p.line(cx + dx, cy + 3 + d, cx + dx + 4, cy + 12 + d, pal.b);
      p.rect(cx + dx - 5, cy + 12 + d, 11, 2, pal.b); p.rect(cx + dx - 4, cy + 14 + d, 9, 1, sh(pal.b, 0.7));
    }
    stars(k, pn.L + 2, pn.bot - 9);
    header(k, { bg: pal.a, fg: pal.b, shadowC: C.black, band: pal.b, draw: (x, y, w, h) => { p.rect(x, y, w, h, pal.a); p.rect(x, y, w, 2, pal.b); p.rect(x, y + h - 2, w, 2, pal.b); } });
    // 审判台：高木台，前脸嵌金色徽，台上法槌 + 音块
    const [jx, jy] = at(k, -0.2, -0.65);
    p.rect(jx - 22, jy - 20, 44, 4, sh(pal.c, 1.3)); p.rect(jx - 22, jy - 16, 44, 16, pal.c);
    for (const x of [jx - 18, jx + 10]) p.rect(x, jy - 13, 8, 10, sh(pal.c, 0.8));
    p.disc(jx, jy - 8, 4, pal.b); p.disc(jx, jy - 8, 2, pal.a);
    p.rect(jx + 10, jy - 22, 6, 2, C.woodDk);
    const g = k.t % 2;
    p.rect(jx + 9 - g, jy - 28 + g * 3, 8, 3, C.woodDk); p.line(jx + 13, jy - 26 + g * 3, jx + 19, jy - 31 + g * 4, C.woodDk);
    p.rect(jx - 16, jy - 23, 9, 3, C.white); p.rect(jx - 15, jy - 22, 7, 1, pal.a);
    // 右：小书架（法典）
    const [bx, by] = at(k, 1.75, -0.3);
    p.rect(bx - 7, by - 26, 14, 26, C.woodDk);
    for (let s = 0; s < 3; s++) for (let i = 0; i < 4; i++) p.rect(bx - 6 + i * 3, by - 24 + s * 8, 3, 7, [hex('#8a2a2a'), hex('#2a3a6a'), hex('#6a4a2a'), hex('#2a5a3a')][(i + s) % 4], 0.95 + 0.05 * (i % 2));
    for (let s = 0; s < 3; s++) p.rect(bx - 7, by - 17 + s * 8, 14, 1, C.woodDk);
    k.main.outline();
  };

  // 30 旗袍社 —— 四扇屏风背板（梅花）+ 木匾 + 两尊人台旗袍 + 油纸伞 + 红色 T 台地毯
  P.qipao = (k) => {
    const { main: p, pal } = k;
    const top = k.PT - 2, L = k.x0, R = k.x1, n = 4, pw = Math.floor((R - L) / n);
    for (let i = 0; i < n; i++) {
      const x0 = L + i * pw, dy = i % 2 ? 1 : 0;
      p.rect(x0, top + dy, pw, k.Bb - top - dy, pal.e);
      p.rect(x0 + 2, top + dy + 2, pw - 4, k.Bb - top - dy - 6, hex('#f6efe0'));
      p.rect(x0 + 2, k.Bb - 4, pw - 4, 2, sh(pal.e, 1.2));
    }
    // 屏风上的梅枝 + 花
    for (let x = L + 3; x < R - 6; x++) { const y = top + 26 - Math.round((x - L) * 0.35) + Math.round(Math.sin(x * 0.4) * 2); p.set(x, y, C.ink); if (x % 7 === 0) p.line(x, y, x + 3, y - 5, C.ink); }
    for (let i = 0; i < 12; i++) { const x = L + 6 + Math.floor(hash2(i, 1, 3) * (R - L - 12)), y = top + 6 + Math.floor(hash2(i, 2, 3) * 22); p.disc(x, y, 1, pal.b); p.set(x, y, hex('#fff0f4')); }
    stars(k, R - 25, k.Bb - 12);
    header(k, { fg: pal.d, shadowC: C.black, bot: top - 1, draw: (x, y, w, h) => { p.rect(x, y, w, h, pal.e); p.rect(x + 1, y + 1, w - 2, h - 2, hex('#3a1a12')); p.rect(x + 1, y + 1, w - 2, 1, pal.d); } });
    // 两尊人台：红色金纹 + 青色
    const mannequin = (dx, c, pat) => {
      const [x, y] = at(k, dx, -0.6);
      p.rect(x, y - 3, 1, 3, C.woodDk); p.rect(x - 3, y - 1, 7, 1, C.woodDk);
      p.rect(x - 1, y - 33, 3, 2, hex('#e8dcc8')); p.rect(x - 2, y - 31, 5, 2, c);
      p.rect(x - 4, y - 29, 9, 10, c); p.rect(x - 3, y - 19, 7, 15, c); p.rect(x - 2, y - 6, 5, 2, c);
      p.line(x - 1, y - 30, x + 3, y - 26, pal.d);
      for (let j = 0; j < 6; j++) p.set(x - 2 + (j % 3) * 2, y - 26 + j * 3, pat);
      p.rect(x + 3, y - 19, 1, 12, sh(c, 0.7));
    };
    mannequin(-1.3, pal.a, pal.d); mannequin(1.3, pal.c, hex('#f6efe0'));
    // 中间：油纸伞（斜撑开，伞骨辐射）
    const [ux, uy] = at(k, 2.1, -0.1);
    p.line(ux + 2, uy, ux - 2, uy - 22, C.woodDk);
    for (let x = -11; x <= 11; x++) { const h = Math.round(Math.sqrt(Math.max(0, 121 - x * x)) * 0.45); p.rect(ux - 2 + x, uy - 26 - h + Math.round(x * 0.15), 1, h + 2, Math.abs(x) % 4 === 0 ? pal.d : pal.a); }
    p.disc(ux - 2, uy - 29, 2, pal.b);
    // 地面：红色 T 台地毯（金边），从屏风伸出来
    const f = k.floor; f.rect(k.cx - 10, k.gy(-0.6), 20, 36, pal.d); f.rect(k.cx - 9, k.gy(-0.6), 18, 36, pal.a); f.rect(k.cx - 9, k.gy(-0.6) + 35, 18, 1, pal.d);
    for (let y = k.gy(-0.6) + 3; y < k.gy(-0.6) + 34; y += 6) { f.set(k.cx - 7, y, pal.d); f.set(k.cx + 6, y, pal.d); }
    k.main.outline();
  };

  // 31 竹编社 —— 全竹搭建：竹竿框 + 篾席编织背板 + 竹简楣板 + 挂竹灯 / 竹篮 + 编织小凳
  P.bamboo = (k) => {
    const { main: p, pal } = k;
    const top = k.PT - 6;
    const pole = (x, y0, y1) => { p.rect(x, y0, 3, y1 - y0, pal.a); p.rect(x, y0, 1, y1 - y0, sh(pal.a, 1.2)); for (let y = y0 + 4; y < y1; y += 8) p.rect(x - 1, y, 5, 1, pal.b); };
    pole(k.x0, top, k.Bb); pole(k.x1 - 3, top, k.Bb);
    for (let x = k.x0 - 3; x < k.x1 + 3; x++) { p.set(x, top, sh(pal.a, 1.2)); p.set(x, top + 1, pal.a); p.set(x, top + 2, pal.a); if ((x - k.x0) % 10 === 0) p.rect(x, top - 1, 1, 4, pal.b); }
    // 篾席：经纬交错
    panel(k, (x, y) => { const a = ((x >> 2) + (y >> 2)) % 2; return a ? ((y % 4 === 0) ? sh(pal.c, 0.8) : pal.c) : ((x % 4 === 0) ? sh(pal.c, 0.72) : sh(pal.c, 0.9)); }, { L: k.x0 + 3, R: k.x1 - 3, top: top + 3 });
    stars(k, k.x1 - 26, k.Bb - 10);
    // 竹简楣板：竖条拼排，名字烫在上面
    header(k, { fg: hex('#3a2208'), shadowC: hex('#f4e4b8'), bot: top - 1, h: 16, draw: (x, y, w, h) => {
      for (let xx = 0; xx < w; xx++) p.rect(x + xx, y, 1, h, xx % 4 === 3 ? sh(pal.c, 0.7) : mix(pal.c, pal.a, 0.25));
      p.rect(x, y + 2, w, 1, pal.d); p.rect(x, y + h - 3, w, 1, pal.d); } });
    // 顶梁挂两盏竹灯笼 + 一只竹篮
    for (const [x, kind] of [[k.x0 + 12, 0], [k.cx, 1], [k.x1 - 12, 0]]) {
      p.rect(x, top + 3, 1, 4 + (k.t % 2), pal.d);
      if (kind === 0) { p.ellipse(x, top + 12 + (k.t % 2), 3, 4, pal.c); for (let y = -3; y <= 3; y += 2) p.rect(x - 2, top + 12 + y + (k.t % 2), 5, 1, pal.d); }
      else { p.rect(x - 4, top + 10, 9, 5, pal.c); p.rect(x - 4, top + 10, 9, 1, pal.d); p.line(x - 4, top + 10, x, top + 6, pal.d); p.line(x + 4, top + 10, x, top + 6, pal.d); }
    }
    // 竹桌：篾条台面
    const tb = table(k, { cx: k.cx + 4, w: 30, cloth: pal.a, top: pal.c });
    for (let x = tb.x; x < tb.x + tb.w; x += 3) p.rect(x, tb.front, 1, 10, pal.b);
    p.ellipse(tb.x + 8, tb.top - 2, 5, 3, pal.c); p.ellipse(tb.x + 8, tb.top - 3, 4, 1, sh(pal.c, 0.7));
    p.rect(tb.x + 17, tb.top - 6, 7, 7, pal.c); for (let y = tb.top - 5; y < tb.top + 1; y += 2) p.rect(tb.x + 17, y, 7, 1, pal.d);
    // 左前：编织小凳 + 编了一半的篮子 + 一捆竹篾
    const [sx, sy] = at(k, -1.55, -0.2);
    p.rect(sx - 5, sy - 6, 10, 2, pal.a); p.rect(sx - 4, sy - 4, 1, 4, pal.b); p.rect(sx + 3, sy - 4, 1, 4, pal.b);
    p.ellipse(sx - 1, sy - 10, 5, 3, pal.c); for (let i = -4; i <= 4; i += 2) p.line(sx - 1 + i, sy - 12, sx - 1 + i * 1.6, sy - 19, pal.c);
    for (let i = 0; i < 5; i++) p.line(sx + 7 + i, sy, sx + 10 + i, sy - 20, i % 2 ? pal.a : sh(pal.a, 1.2));
    k.main.outline();
  };

  // 32 演讲与口才协会 —— 大对话气泡背板（话筒 + 声波）+ 方形"口才擂台"（四角小旗）+ 手持话筒架 + 圆形倒计时钟
  P.oratory = (k) => {
    const { main: p, pal } = k;
    truss(k);
    const pn = panel(k, (x, y) => (hash2(x >> 1, y >> 1, 5) < 0.05 ? sh(pal.a, 1.08) : pal.a));
    p.ellipse(k.cx - 2, pn.top + 13, 20, 10, C.white); p.rect(k.cx - 16, pn.top + 21, 5, 5, C.white); p.set(k.cx - 17, pn.top + 26, C.white);
    icon(p, k.cx - 12, pn.top + 8, ICONS.mic, { a: pal.b, b: hex('#5a6aa8'), c: pal.b });
    for (let i = 0; i < 3; i++) for (let a = -2; a <= 2; a++) p.set(k.cx - 4 + i * 4 + Math.abs(a), pn.top + 11 + a, pal.a);
    for (let i = 0; i < 3; i++) p.rect(k.cx + 10, pn.top + 9 + i * 3, 8 - i * 2, 1, pal.b);
    stars(k, pn.R - 23, pn.bot - 9);
    header(k, { bg: pal.b, band: pal.a });
    // 右：圆形倒计时钟（立在三脚架上，指针按帧走）
    const [cx, cy] = at(k, 1.75, -0.6);
    p.line(cx, cy - 16, cx - 4, cy, C.greyDk); p.line(cx, cy - 16, cx + 4, cy, C.greyDk);
    p.disc(cx, cy - 22, 7, pal.e); p.disc(cx, cy - 22, 5, C.white);
    for (let i = 0; i < 12; i++) p.set(cx + Math.round(Math.cos(i * 0.5236) * 5), cy - 22 + Math.round(Math.sin(i * 0.5236) * 5), C.ink);
    const a = -Math.PI / 2 + k.t * (Math.PI / 2); p.line(cx, cy - 22, cx + Math.cos(a) * 4, cy - 22 + Math.sin(a) * 4, pal.e);
    // 前景：口才擂台（0.3 m 高方台，四角小旗）+ 中间话筒架
    const fr = k.front, x0 = k.cx - 24, y0 = k.gy(0.55), w = 44, d = 20;
    fr.rect(x0, y0 - d, w, d, pal.d); fr.rect(x0 + 2, y0 - d + 2, w - 4, d - 4, sh(pal.d, 1.12));
    for (let x = x0; x < x0 + w; x++) fr.set(x, y0 - d, pal.a);
    fr.rect(x0, y0, w, 4, pal.b); for (let x = x0 + 2; x < x0 + w; x += 6) fr.rect(x, y0 + 1, 3, 1, pal.a);
    for (const [x, y] of [[x0, y0 - d], [x0 + w - 1, y0 - d], [x0, y0], [x0 + w - 1, y0]]) {
      fr.rect(x, y - 12, 1, 12, C.steel); fr.rect(x + (x > k.cx ? -5 : 1), y - 12, 4, 3, (x + y) % 2 ? pal.a : pal.e);
    }
    const mx = k.cx - 2, my = y0 - 8;
    fr.rect(mx, my - 18, 1, 18, C.black); fr.line(mx - 3, my, mx, my - 4, C.black); fr.line(mx + 3, my, mx, my - 4, C.black);
    fr.line(mx, my - 18, mx + 3, my - 21, C.black); fr.rect(mx + 3, my - 24, 2, 4, C.greyDk);
    k.main.outline(); k.front.outline();
  };

  // 33 英语演讲协会 —— 黑色舞台背板 + 两道追光 + "Speak!" + 地面红色圆毯 + 木质演讲台（鹅颈话筒）
  P.speech = (k) => {
    const { main: p, pal } = k;
    truss(k, { c: hex('#3a3e44'), dk: hex('#22262b') });
    const pn = panel(k, (x, y, u, v) => {
      const beam1 = Math.abs(u - (0.2 + v * 0.3)) < 0.06 + v * 0.06, beam2 = Math.abs(u - (0.8 - v * 0.3)) < 0.06 + v * 0.06;
      return beam1 || beam2 ? mix(pal.b, hex('#fff6d8'), 0.18) : pal.b;
    });
    drawText(p, 'Speak!', k.cx, pn.top + 14, pal.c, pal.a);
    p.rect(k.cx - 16, pn.top + 22, 32, 1, pal.a);
    stars(k, pn.L + 2, pn.bot - 9);
    header(k, { bg: pal.a, band: pal.c });
    // 前景：演讲台（立在红圆毯中心偏后）
    const fr = k.front, [lx, ly] = [k.cx, k.gy(0.35)];
    fr.rect(lx - 8, ly - 22, 16, 4, C.woodHi); fr.rect(lx - 7, ly - 18, 14, 18, C.wood); fr.rect(lx - 7, ly - 18, 14, 1, C.woodDk);
    fr.rect(lx - 3, ly - 14, 7, 7, pal.a); fr.rect(lx - 2, ly - 13, 5, 5, C.white); fr.set(lx, ly - 11, pal.a);
    fr.line(lx + 4, ly - 22, lx + 2, ly - 29, C.black); fr.rect(lx + 1, ly - 31, 3, 2, C.black);
    // 左：落地追光灯（按帧闪一下）
    const [sx, sy] = at(k, -1.65, -0.4);
    p.line(sx, sy - 14, sx - 4, sy, C.black); p.line(sx, sy - 14, sx + 4, sy, C.black);
    p.rect(sx - 4, sy - 22, 9, 7, C.black); p.rect(sx + 4, sy - 21, 2, 5, k.t % 2 ? hex('#fff6d8') : hex('#c8b890'));
    // 右：小展台，演讲稿 + 奖杯
    const tb = table(k, { cx: k.cx + 28, w: 16, y: -0.9, cloth: pal.b, top: pal.a });
    p.rect(tb.x + 2, tb.top - 2, 5, 3, C.white);
    p.rect(tb.x + 10, tb.top - 2, 4, 3, C.gold); p.rect(tb.x + 9, tb.top - 7, 6, 4, C.gold); p.rect(tb.x + 11, tb.top - 3, 2, 1, C.goldDk);
    // 地面：红色圆毯
    const f = k.floor; f.ellipse(k.cx, k.gy(0.4), 22, 11, sh(pal.a, 0.8)); f.ellipse(k.cx, k.gy(0.4), 21, 10, pal.a);
    k.main.outline(); k.front.outline();
  };

  // 34 旋风跆拳道协会 —— 旋风社徽背板 + 彩色腰带架 + 红蓝拼接地垫 + 立式踢靶（按帧被踢晃）+ 击破木板
  P.taekwondo = (k) => {
    const { main: p, pal } = k;
    truss(k);
    const pn = panel(k, () => C.white);
    // 旋风：红蓝双涡旋
    const cx = k.cx - 8, cy = pn.top + 13;
    // 三臂旋风线（不用红蓝实心太极圆，避免像国旗图案）
    for (let arm = 0; arm < 3; arm++) for (let i = 0; i < 60; i++) {
      const r = 1.5 + i * 0.15, a = arm * 2.094 + i * 0.11 + k.t * 0.5, c = [pal.a, pal.b, pal.c][arm];
      p.set(cx + Math.cos(a) * r, cy + Math.sin(a) * r, c); p.set(cx + Math.cos(a) * r + 1, cy + Math.sin(a) * r, c);
    }
    p.disc(cx, cy, 1, pal.c);
    // 腰带架：白黄绿蓝红黑
    const belts = [C.white, hex('#f2d03a'), hex('#3aa85a'), pal.b, pal.a, C.black];
    const bx = pn.R - 18;
    p.rect(bx, pn.top + 3, 16, 1, C.woodDk);
    belts.forEach((c, i) => { p.rect(bx + 1 + i * 2 + (i > 2 ? 1 : 0), pn.top + 4, 2, 18 - (i % 2) * 3, c); p.set(bx + 1 + i * 2 + (i > 2 ? 1 : 0), pn.top + 4, sh(c, 0.75)); });
    stars(k, pn.L + 2, pn.bot - 9);
    header(k, { bg: pal.c, fg: C.white, band: pal.a, shadowC: C.black });
    // 后排：小展台（护具：头盔 + 护胸）
    const tb = table(k, { cx: k.cx, w: 30, y: -1.25, cloth: pal.b, top: C.white, band: pal.a });
    p.disc(tb.x + 7, tb.top - 3, 3, pal.a); p.rect(tb.x + 5, tb.top - 1, 5, 2, pal.a);
    p.rect(tb.x + 15, tb.top - 6, 8, 7, pal.b); p.rect(tb.x + 15, tb.top - 6, 8, 1, sh(pal.b, 1.3));
    // 地面：红蓝拼接 EVA 地垫（拼图齿边）
    const f = k.floor, x0 = k.cx - 30, y0 = k.gy(-0.75), ts = 12;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) {
      const c = (i + j) % 2 ? pal.a : pal.b;
      f.rect(x0 + i * ts, y0 + j * ts, ts, ts, c);
      f.rect(x0 + i * ts, y0 + j * ts, ts, 1, sh(c, 1.15));
      if (i) f.rect(x0 + i * ts - 1, y0 + j * ts + 4, 2, 3, c);
    }
    f.rect(x0, y0 + 3 * ts, 5 * ts, 2, sh(pal.b, 0.6));
    // 前景：立式踢靶（黑底座 + 红色靶身，按帧向后晃）
    const fr = k.front, [tx, ty] = [k.cx + 16, k.gy(0.35)];
    fr.ellipse(tx, ty - 2, 7, 3, C.black);
    const lean = [0, 2, 1, 0][k.t % 4];
    for (let y = 0; y < 26; y++) { const x = tx + Math.round(lean * y / 26); fr.rect(x - 4, ty - 4 - y, 9, 1, y > 22 ? sh(pal.a, 1.2) : pal.a); fr.set(x - 4, ty - 4 - y, sh(pal.a, 1.15)); }
    fr.rect(tx - 4 + lean, ty - 20, 9, 1, C.black); fr.rect(tx - 4 + lean, ty - 12, 9, 1, C.black);
    // 前景：击破木板一摞，最上面一块断成两截
    const [wx, wy] = [k.cx - 18, k.gy(0.3)];
    for (let i = 0; i < 3; i++) { fr.rect(wx - 6, wy - 3 - i * 3, 12, 3, C.woodHi); fr.rect(wx - 6, wy - 1 - i * 3, 12, 1, C.woodDk); }
    fr.rect(wx - 7, wy - 14, 6, 3, C.woodHi); fr.rect(wx + 2, wy - 13, 6, 3, C.woodHi); fr.set(wx - 1, wy - 13, C.woodDk); fr.set(wx + 2, wy - 12, C.woodDk);
    k.main.outline(); k.front.outline();
  };

  // 0 通用 / 虚位以待 —— 光秃秃的桁架 + 灰白背板 + "虚位以待" 楣板 + 一张空桌；玩家起的名不在 34 个社团里时用这套（换成玩家选的颜色）
  P.generic = (k) => {
    const { main: p, pal } = k;
    truss(k);
    const claimed = k.club.sign !== '虚位以待';
    const pn = panel(k, (x, y, u, v) => (claimed ? mix(C.white, pal.a, 0.15 + v * 0.2) : (((x + y) >> 2) % 2 ? hex('#e4e4e0') : hex('#dcdcd8'))));
    if (claimed) {
      p.disc(k.cx, pn.top + 14, 9, pal.a); p.disc(k.cx, pn.top + 14, 7, C.white);
      icon(p, k.cx - 5, pn.top + 9, ['....a.....', '...aaa....', '..a.a.a...', '....a.....', '..aaaaa...', '.a.aaa.a..', '...a.a....', '..a...a...'], { a: pal.a });
    } else { p.rect(k.cx - 10, pn.top + 10, 20, 12, hex('#c8c8c4')); drawText(p, '?', k.cx, pn.top + 16, C.white); }
    header(k, { bg: claimed ? pal.a : hex('#9aa0a6'), fg: C.white });
    table(k, { cx: k.cx, w: 40, cloth: claimed ? pal.a : hex('#b8bcc0'), top: C.white, band: claimed ? C.white : null });
    if (claimed) rollup(k, k.x1 - 15, -0.3, pal.a, C.white, ICONS.star, { a: C.white });
    k.main.outline();
  };

  // ───────────────────────── 社团数据（顺序 = 社团名单.md） ─────────────────────────
  // pal：a 主色 / b 副色 / c 点缀 / d 深色 / e 第五色；sign = 楣板默认字（玩家认领后可改，改成别的名字仍保留这套造型）
  const CLUBS = [
    { id: 'korean', name: '韩语社', star: 5, sign: '韩语社', pal: { a: '#f08cb0', b: '#7fd3c4', c: '#b98ae8', d: '#fff4ee' } },
    { id: 'reader', name: '读者协会', star: 5, sign: '读者协会', pal: { a: '#2f5d50', b: '#c89a64', c: '#a8433a' } },
    { id: 'electronics', name: '电子协会', star: 5, sign: '电子协会', pal: { a: '#1f7a4a', b: '#134d30', c: '#d89a3c' } },
    { id: 'aigc', name: 'AIGC共学共建协会', star: 5, sign: 'AIGC协会', pal: { a: '#6a4cff', b: '#29d3e6', c: '#ff6fd8', d: '#1a1d3a' } },
    { id: 'aerobics', name: '健美操协会', star: 5, sign: '健美操协会', pal: { a: '#ff7a2f', b: '#ff3d7f', c: '#ffd23f' } },
    { id: 'denim', name: '现代牛仔手工艺社', star: 5, sign: '牛仔手工艺社', pal: { a: '#2b4a7a', b: '#6f8fb8', c: '#e08a2a', d: '#8a5a32', e: '#c9a44a' } },
    { id: 'maker', name: '创客协会', star: 5, sign: '创客协会', pal: { a: '#f2b632', b: '#3ac4e0', c: '#d8b88a', d: '#3a3f45' } },
    { id: 'energy', name: '节能志愿者协会', star: 5, sign: '节能志愿者', pal: { a: '#4caf50', b: '#7ac4f0', c: '#ffd23f', e: '#23324f' } },
    { id: 'photo', name: '爱影协会', star: 5, sign: '爱影协会', pal: { a: '#d8453a', b: '#c9ced4', d: '#2a2c32' } },
    { id: 'dubbing', name: '影言社', star: 5, sign: '影言社', pal: { a: '#9a1f2b', b: '#e0b04a' } },
    { id: 'craft', name: '指尖造艺社', star: 4, sign: '指尖造艺社', pal: { a: '#b89ae0', b: '#ffb58a', c: '#9fe0c0', d: '#fff6ee' } },
    { id: 'robot', name: '机器人协会', star: 4, sign: '机器人协会', pal: { a: '#ff8a2a', b: '#2f5fb0' } },
    { id: 'heritage', name: '非遗文化体验社', star: 4, sign: '非遗体验社', pal: { a: '#b8322a', b: '#f3e6c8', c: '#7a4a2a', d: '#3a2420', e: '#e8b33a' } },
    { id: 'vi', name: '虚拟仪器俱乐部', star: 4, sign: '虚拟仪器', pal: { a: '#c8ccd2', b: '#2a4a7a', c: '#3adf6a', d: '#f2c040' } },
    { id: 'baking', name: '烘焙社', star: 4, sign: '烘焙社', pal: { a: '#f07a8a', b: '#6b3e26', c: '#bfe8dc', d: '#c84a3a', e: '#e8c07a' } },
    { id: 'mind', name: '心理健康协会', star: 4, sign: '心理健康', pal: { a: '#bfe2f6', b: '#d8f2e4', c: '#ffc8a8', d: '#6aa8d8' } },
    { id: 'dancesport', name: '体育舞蹈社', star: 4, sign: '体育舞蹈社', pal: { a: '#7a1a34', b: '#e0b04a' } },
    { id: 'faith', name: '信仰创研社', star: 4, sign: '信仰创研社', pal: { a: '#c8322a', b: '#f2c040', c: '#f6ead0', d: '#2a3550' } },
    { id: 'logic', name: '逻辑数学协会', star: 4, sign: '逻辑数学', pal: { a: '#2f4f3f', b: '#eef0e8', c: '#f2c040' } },
    { id: 'recite', name: '朗诵协会', star: 4, sign: '朗诵协会', pal: { a: '#2a3a6a', b: '#f4ecc8', c: '#8a5aa8', d: '#6a3e22' } },
    { id: 'referee', name: '体育裁判员协会', star: 3, sign: '裁判员协会', pal: { a: '#26292c', b: '#d8352a', c: '#f2c040', d: '#3a8a4a', e: '#2a6ad8' } },
    { id: 'literature', name: '勤业文学社', star: 3, sign: '勤业文学社', pal: { a: '#f6efe0', b: '#2b2b33', c: '#8a6a4a', d: '#c8322a' } },
    { id: 'festival', name: '中国传统节日文化社', star: 3, sign: '传统节日社', pal: { a: '#d8322a', b: '#f2c040', c: '#fbeed8' } },
    { id: 'space', name: '理想航天学习团', star: 3, sign: '理想航天', pal: { a: '#1a2350', b: '#d8352a', c: '#ffd23f', d: '#e8b33a' } },
    { id: 'chess', name: '棋牌协会', star: 3, sign: '棋牌协会', pal: { a: '#8a5a32', b: '#c8322a', c: '#2f7a4a' } },
    { id: 'english', name: '基础英语协会', star: 3, sign: '基础英语', pal: { a: '#2a3a7a', b: '#d83a3a', c: '#f2c040' } },
    { id: 'debate', name: '辩论协会', star: 3, sign: '辩论协会', pal: { a: '#2a4a9a', b: '#b8322a', c: '#e0b04a' } },
    { id: 'creative', name: '文创协会', star: 3, sign: '文创协会', pal: { a: '#2f9b8f', b: '#ef6a5a', c: '#e0a020', d: '#d8b88a' } },
    { id: 'law', name: '校园法苑协会', star: 3, sign: '法苑协会', pal: { a: '#22305a', b: '#e0b04a', c: '#6a3e22' } },
    { id: 'qipao', name: '旗袍社', star: 3, sign: '旗袍社', pal: { a: '#b8222a', b: '#f08aa8', c: '#3a8a7a', d: '#e0b04a', e: '#5a2a1a' } },
    { id: 'bamboo', name: '竹编社', star: 3, sign: '竹编社', pal: { a: '#9ab04a', b: '#5a6a22', c: '#e0c07a', d: '#8a6a3a' } },
    { id: 'oratory', name: '演讲与口才协会', star: 3, sign: '演讲与口才', pal: { a: '#e8742a', b: '#2a3a6a', d: '#8a5a32', e: '#d8352a' } },
    { id: 'speech', name: '英语演讲协会', star: 3, sign: '英语演讲', pal: { a: '#d8352a', b: '#24262b', c: '#fbfaf3' } },
    { id: 'taekwondo', name: '旋风跆拳道协会', star: 3, sign: '旋风跆拳道', pal: { a: '#d8322a', b: '#2a5ad8', c: '#26292c' } },
  ];
  const GENERIC = { id: 'generic', name: '（空摊位）', star: 3, sign: '虚位以待', pal: { a: '#9aa0a6' } };

  /** 画一个展位，返回三层 Pix。 */
  function paint(club, t = 0) {
    const k = kit(club, t);
    (P[club.id] ?? P.generic)(k);
    return { floor: k.floor, main: k.main, front: k.front, W: k.W, G };
  }

  global.Booths = { CLUBS, GENERIC, paint, scaleFigure, CW, CH, G, hex, Pix };
})(window);
