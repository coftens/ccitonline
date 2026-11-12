/**
 * Pen sketches on story paper: drawn as SVG with a little hand jitter so two strokes never sit exactly on top of each
 * other. `currentColor` is the ink, so the same drawing can be ballpoint, pencil or chalk.
 */
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

/** A hand-drawn polyline: each segment wobbles a little, drawn twice like a pen going over it. */
function rough(points: [number, number][], seed: number, wobble = 1.1, twice = true): string {
  const r = rng(seed);
  const pass = () => points.map(([x, y], i) => `${i ? 'L' : 'M'}${(x + (r() - .5) * wobble).toFixed(1)} ${(y + (r() - .5) * wobble).toFixed(1)}`).join('');
  return `<path d="${pass()}"/>` + (twice ? `<path d="${pass()}" opacity=".55"/>` : '');
}
function ring(cx: number, cy: number, rad: number, seed: number, steps = 18, over = 0): [number, number][] {
  const r = rng(seed), out: [number, number][] = [], start = r() * 6.28;
  for (let i = 0; i <= steps + over; i++) { const a = start + i / steps * Math.PI * 2, k = 1 + (r() - .5) * .09; out.push([cx + Math.cos(a) * rad * k, cy + Math.sin(a) * rad * k * .86]); }
  return out;
}
const svg = (w: number, h: number, body: string, extra = '') => `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;
const star = (x: number, y: number, s: number) => `<path d="M${x} ${y - s}L${x + s * .3} ${y - s * .3}L${x + s} ${y}L${x + s * .3} ${y + s * .3}L${x} ${y + s}L${x - s * .3} ${y + s * .3}L${x - s} ${y}L${x - s * .3} ${y - s * .3}Z" fill="currentColor" stroke-width=".6"/>`;
const text = (x: number, y: number, t: string, size = 11, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="currentColor" stroke="none" font-family="'Long Cang','KaiTi','STKaiti',serif" ${extra}>${t}</text>`;

export const SKETCHES: Record<string, () => string> = {
  /** 北斗: seven stars, the handle carried on across the page to a little stone */
  dipper: () => {
    const s: [number, number][] = [[28, 62], [52, 70], [58, 46], [36, 38], [76, 34], [98, 26], [122, 30]];
    return svg(220, 100, rough([s[0], s[1], s[2], s[3], s[0]], 3, .8, false) + rough([s[2], s[4], s[5], s[6]], 4, .8, false)
      + s.map(([x, y]) => star(x, y, 4)).join('')
      + `<path d="M126 31 L196 54" stroke-dasharray="4 5"/>` + rough([[188, 72], [208, 72], [210, 58], [186, 58], [188, 72]], 5) + text(178, 90, '奠基石', 11));
  },
  /** the same seven stars, nothing yet beyond the handle */
  dipper_plain: () => {
    const s: [number, number][] = [[48, 62], [72, 70], [78, 46], [56, 38], [96, 34], [118, 26], [142, 30]];
    return svg(200, 90, rough([s[0], s[1], s[2], s[3], s[0]], 13, .8, false) + rough([s[2], s[4], s[5], s[6]], 14, .8, false) + s.map(([x, y]) => star(x, y, 4)).join('') + text(54, 86, '台阶边上 · 七个坑', 10));
  },
  /** counting the corridor: tally marks, “100” ringed, an arrow */
  corridor: () => {
    let marks = '';
    for (let g = 0; g < 4; g++) for (let i = 0; i < 5; i++) marks += i < 4 ? rough([[14 + g * 30 + i * 5, 16], [13 + g * 30 + i * 5, 38]], 10 + g * 5 + i, .9, false) : rough([[10 + g * 30, 34], [36 + g * 30, 19]], 30 + g, .9, false);
    return svg(220, 72, marks + text(132, 34, '……', 14) + rough(ring(190, 28, 17, 7, 18, 3), 8, .6, false) + text(178, 33, '100', 12) + rough([[16, 54], [196, 54]], 9, .8, false) + `<path d="M188 49 L197 54 L188 59"/>` + text(64, 70, '阶梯教室 → E 幢', 10));
  },
  /** 煤球: a black cat sitting, tail round its feet, the little tag on its collar */
  cat: () => svg(120, 124, `<path d="M42 104 C30 92 30 66 44 54 C40 44 40 34 42 26 L52 36 C58 33 66 33 72 36 L82 26 C84 36 84 44 80 54 C94 66 94 92 82 104 Z" fill="currentColor" fill-opacity=".82"/>`
    + `<path d="M82 104 C96 106 104 98 98 90" stroke-width="2.4"/><circle cx="54" cy="48" r="2.4" fill="#e9dcb6" stroke="none"/><circle cx="70" cy="48" r="2.4" fill="#e9dcb6" stroke="none"/>`
    + `<path d="M50 62 Q62 68 74 62" stroke="#a87a28" stroke-width="2.2"/><circle cx="62" cy="68" r="3.6" fill="#c99a3d" stroke="#8a6420" stroke-width=".8"/>` + text(22, 120, '煤球（不让抱）', 10)),
  /** a ginkgo leaf, pressed */
  ginkgo: () => svg(90, 90, `<path d="M45 84 C44 70 44 60 45 52" stroke-width="1.8"/><path d="M45 52 C26 52 10 38 12 18 C24 10 36 20 44 30 C46 22 52 12 60 10 C74 14 80 36 70 46 C62 52 52 52 45 52 Z" fill="currentColor" fill-opacity=".12"/>`
    + Array.from({ length: 9 }, (_, i) => `<path d="M45 52 L${16 + i * 7} ${22 - Math.sin(i / 8 * Math.PI) * 8}" stroke-width=".6" opacity=".6"/>`).join('')),
  /** the broadcast desk: a microphone on a stand and “ON AIR” */
  mic: () => svg(124, 86, rough([[52, 14], [68, 14], [70, 42], [50, 42], [52, 14]], 21) + rough([[60, 42], [60, 66]], 22) + rough([[42, 70], [78, 70]], 23)
    + rough([[54, 22], [66, 22]], 24, .6, false) + rough([[54, 30], [66, 30]], 25, .6, false) + rough([[86, 12], [120, 12], [120, 30], [86, 30], [86, 12]], 26, .8, false) + text(89, 26, 'ON AIR', 9)),
  /** the shelf in the gap beside 403, “404” written on it */
  shelves: () => svg(200, 110, rough([[20, 10], [20, 100], [80, 100], [80, 10], [20, 10]], 31) + rough([[20, 40], [80, 40]], 32) + rough([[20, 70], [80, 70]], 33)
    + rough([[100, 34], [100, 100], [124, 100], [124, 34]], 34) + rough([[100, 64], [124, 64]], 35) + rough([[150, 4], [150, 106]], 36, .6) + `<path d="M150 8 L176 8 M150 30 L176 30 M150 52 L176 52 M150 74 L176 74 M150 96 L176 96" stroke-width=".7" opacity=".6"/>`
    + text(34, 30, '403', 11) + text(102, 56, '404', 11) + text(156, 22, '墙', 10)),
  /** 2 0 0 4 in rings of water */
  swans: () => {
    let rings = '';
    [[40, 46], [86, 46], [132, 46], [178, 46]].forEach(([x, y], i) => { rings += rough(ring(x, y, 19, 40 + i, 20), 50 + i, .7, false) + rough(ring(x, y, 10, 60 + i, 14), 70 + i, .6, false); });
    return svg(220, 96, rings + text(32, 54, '2', 22) + text(78, 54, '0', 22) + text(124, 54, '0', 22) + text(170, 54, '4', 22) + text(64, 90, '（是我看错了吗？）', 11));
  },
  /** a cat's paw print in ink */
  paw: () => svg(60, 60, `<ellipse cx="30" cy="38" rx="11" ry="9" fill="currentColor"/><ellipse cx="16" cy="24" rx="4.5" ry="6" fill="currentColor"/><ellipse cx="26" cy="17" rx="4.5" ry="6" fill="currentColor"/><ellipse cx="36" cy="17" rx="4.5" ry="6" fill="currentColor"/><ellipse cx="45" cy="24" rx="4.5" ry="6" fill="currentColor"/>`, 'stroke="none"'),
  /** the key, traced round */
  key: () => svg(160, 60, rough(ring(30, 30, 16, 81, 20), 82) + rough(ring(30, 30, 6, 83, 12), 84, .6, false) + rough([[46, 26], [140, 26], [140, 34], [46, 34]], 85)
    + rough([[118, 34], [118, 46], [126, 46], [126, 34]], 86, .7, false) + rough([[100, 34], [100, 42], [108, 42], [108, 34]], 87, .7, false)),
  /** 1999 年 11 月 (the 1st was a Monday): the 9th ringed in red over and over until the paper gave */
  november: () => {
    let cells = '';
    '一二三四五六日'.split('').forEach((d, i) => { cells += `<text x="${14 + i * 28}" y="14" font-size="10" fill="currentColor" stroke="none" font-family="serif" opacity=".7">${d}</text>`; });
    for (let n = 1; n <= 30; n++) {
      const c = (n - 1) % 7, row = Math.floor((n - 1) / 7);
      cells += `<text x="${(n < 10 ? 14 : 11) + c * 28}" y="${36 + row * 22}" font-size="12" fill="currentColor" stroke="none" font-family="serif" ${c > 4 ? 'opacity=".6"' : ''}>${n}</text>`;
    }
    let red = '';
    for (let k = 0; k < 7; k++) red += rough(ring(46, 54, 12 + k * .6, 90 + k, 16, 2), 100 + k, 1.6, false);
    return svg(200, 140, cells + `<g stroke="#b3261e" stroke-width="1.5" opacity=".9">${red}</g><path d="M40 50 L44 58 L50 49 L47 60" stroke="#6b5a40" stroke-width=".8" opacity=".7"/>`, 'stroke-width="1"');
  },
};

export function sketch(name: string): string { return (SKETCHES[name] ?? (() => ''))(); }
