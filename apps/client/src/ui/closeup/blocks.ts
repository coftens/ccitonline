import type { CloseBlock, CloseInk } from '@cziu/shared';
import { sketch } from './sketches';

const INK: Record<CloseInk, string> = { blue: '#203a7a', black: '#1d1b1a', red: '#a3241c', pencil: '#5c5a57', faded: '#5d5a6e', chalk: '#ece9de', scratch: '#00000014' };
/** 0 ballpoint · 1 brush pen · 2 楷 (someone careful) · 3 a hurried ballpoint */
const HANDS = ["'Long Cang','KaiTi','STKaiti','Kaiti SC',serif", "'Ma Shan Zheng','KaiTi','STKaiti','Kaiti SC',serif", "'KaiTi','STKaiti','Kaiti SC','Long Cang',serif", "'Long Cang','KaiTi','STKaiti',serif"];
export const PRINT = "'Songti SC','SimSun','STSong','Noto Serif SC','Source Han Serif SC',serif";

const el = (tag: string, cls: string, text?: string) => { const e = document.createElement(tag); e.className = cls; if (text !== undefined) e.textContent = text; return e; };
/** a little per-text wobble that stays the same every time the page is drawn */
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967295; };

/** One page's blocks, top to bottom, sized in units of the page width (`--pw`) so every page scales as one sheet. */
export function renderBlocks(blocks: CloseBlock[], into: HTMLElement): HTMLElement {
  for (const b of blocks) into.append(block(b));
  return into;
}

function block(b: CloseBlock): HTMLElement {
  switch (b.k) {
    case 'title': { const e = el('div', 'cu-title', b.text); if (b.size) e.style.fontSize = `calc(var(--u) * ${b.size})`; e.style.fontFamily = PRINT; return e; }
    case 'print': {
      const e = el('div', 'cu-print', b.text); e.style.fontFamily = PRINT;
      if (b.size) e.style.fontSize = `calc(var(--u) * ${b.size})`; if (b.align) e.style.textAlign = b.align; if (b.bold) e.style.fontWeight = '700';
      return e;
    }
    case 'date': { const e = el('div', 'cu-date', b.text); e.style.color = INK[b.ink ?? 'blue']; e.style.fontFamily = HANDS[0]; return e; }
    case 'hand': {
      const e = el('div', 'cu-hand');
      const r = hash(b.text);
      e.style.color = INK[b.ink ?? 'blue']; e.style.fontFamily = HANDS[b.hand ?? 0];
      e.style.transform = `rotate(${(b.tilt ?? (r - .5) * .8).toFixed(2)}deg)`;
      if (b.size) e.style.fontSize = `calc(var(--u) * ${b.size})`;
      if (b.align) e.style.textAlign = b.align;
      if (b.indent) e.style.textIndent = '2em';
      if (b.strike && b.text.includes(b.strike)) {
        const [a, ...rest] = b.text.split(b.strike);
        e.append(a, el('s', 'cu-strike', b.strike), rest.join(b.strike));
      } else e.textContent = b.text;
      if (b.ink === 'chalk') e.classList.add('cu-chalk');
      if (b.ink === 'scratch') e.classList.add('cu-scratch');
      return e;
    }
    case 'rows': {
      const t = el('div', 'cu-rows');
      const widths = b.widths ?? (b.cols.length ? b.cols : b.rows[0]?.cells ?? ['']).map(() => 1), total = widths.reduce((a, c) => a + c, 0);
      const tpl = widths.map((w) => `${(w / total * 100).toFixed(2)}%`).join(' ');
      const head = el('div', 'cu-row cu-row-head'); head.style.gridTemplateColumns = tpl;
      for (const c of b.cols) { const x = el('div', 'cu-cell', c); x.style.fontFamily = PRINT; head.append(x); }
      if (b.cols.length) t.append(head);
      b.rows.forEach((row, i) => {
        const r = el('div', 'cu-row'); r.style.gridTemplateColumns = tpl; r.dataset.row = String(i);
        if (row.fresh) r.classList.add('cu-fresh');
        row.cells.forEach((c, j) => {
          const x = el('div', 'cu-cell', c === '✂' ? '' : c);
          if (c === '✂') x.classList.add('cu-cut');
          x.style.fontFamily = HANDS[(i + j) % 2 ? 0 : 3]; x.style.color = INK[row.ink ?? 'blue'];
          x.style.transform = `rotate(${((hash(c + i) - .5) * 1.2).toFixed(2)}deg)`;
          r.append(x);
        });
        if (row.ghost) { const g = el('div', 'cu-ghost', row.ghost); g.style.fontFamily = HANDS[2]; r.lastElementChild?.prepend(g); }
        if (row.ruled) r.append(ruledLine(hash(row.cells.join('') + i)));
        t.append(r);
      });
      return t;
    }
    case 'sketch': {
      const e = el('figure', 'cu-sketch');
      e.innerHTML = sketch(b.name);
      e.style.color = INK[b.ink ?? 'blue'];
      if (b.h) e.style.height = `calc(var(--u) * ${b.h})`;
      if (b.caption) { const c = el('figcaption', 'cu-caption', b.caption); c.style.fontFamily = HANDS[0]; e.append(c); }
      return e;
    }
    case 'stamp': { const e = el('div', 'cu-stamp', b.text); e.style.transform = `rotate(${b.tilt ?? -8}deg)`; e.style.fontFamily = PRINT; return e; }
    case 'space': { const e = el('div', 'cu-space'); e.style.height = `calc(var(--u) * ${b.h ?? 1})`; return e; }
    case 'tape': return el('div', 'cu-tape');
    case 'stain': return el('div', 'cu-stain');
    case 'ruler': return ruler();
    case 'leaf': { const e = el('div', 'cu-pressed'); e.innerHTML = sketch('ginkgo'); return e; }
  }
}

/** One dead-straight stroke across the row: a ruler held down, ink pooling where the pen started and lifted. */
export function ruledLine(r: number, drawn = true): HTMLElement {
  const wrap = el('div', 'cu-ruled');
  const y = 52 + (r - .5) * 14, x0 = 2 + r * 4, x1 = 96 - r * 3;
  wrap.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="cu-ruled-ink" d="M${x0} ${y} L${x1} ${y - .6}" pathLength="1"/><path class="cu-ruled-dot" d="M${x0} ${y} l.2 0"/><path class="cu-ruled-dot" d="M${x1} ${y - .6} l.1 0"/></svg>`;
  if (!drawn) wrap.classList.add('cu-ruled-pending');
  return wrap;
}

/** A clear plastic ruler lying on the page, 20 cm, its numbers worn at the end people hold it by. */
export function ruler(): HTMLElement {
  const e = el('div', 'cu-ruler');
  let ticks = '';
  for (let i = 0; i <= 200; i++) ticks += `<path d="M${2 + i * 1.98} 0 V${i % 10 === 0 ? 7 : i % 5 === 0 ? 5 : 3}"/>`;
  let nums = '';
  for (let i = 0; i <= 20; i++) nums += `<text x="${2 + i * 19.8}" y="13" opacity="${i < 3 ? .35 : .85}">${i}</text>`;
  e.innerHTML = `<svg viewBox="0 0 400 22" preserveAspectRatio="none"><g stroke="#2b3336" stroke-width=".5">${ticks}</g><g fill="#2b3336" font-size="6" font-family="Arial,sans-serif" text-anchor="middle">${nums}</g></svg>`;
  return e;
}
