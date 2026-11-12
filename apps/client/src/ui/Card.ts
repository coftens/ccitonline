import { byId } from '../hud';
import { openPanel, trackPage } from './Panels';

export interface CardAction {
  label: string;
  run: () => void;
  /** keep the card open after the action (e.g. it re-renders the card itself) */
  keep?: boolean;
}

export interface CardSpec {
  title: string;
  tag: string;
  /** one or more pages; each page is a list of nodes (rows, paragraphs …) */
  pages: Node[][];
  actions?: CardAction[];
  /** how to show this card again as a previous page with fresh content; without it the same pages are shown */
  reopen?: () => void;
}

/** A key / value row as in the original building card. */
export function row(k: string, v: string | Node): HTMLElement {
  const r = document.createElement('div');
  r.className = 'row';
  const kk = document.createElement('span');
  kk.className = 'k';
  kk.textContent = k;
  const vv = document.createElement('span');
  vv.append(v);
  r.append(kk, vv);
  return r;
}

export function para(text: string, cls = 'para'): HTMLElement {
  const p = document.createElement('div');
  p.className = cls;
  p.textContent = text;
  return p;
}

/**
 * The selection card (策划案 §3.2: click a player / NPC / building, or press E near something): a title, a
 * category tag, pages to flip through (‹ ›, or E: next page, closing after the last) and action buttons.
 */
export class Card {
  private readonly el = byId('card');
  private spec: CardSpec | null = null;
  private page = 0;
  onShow: () => void = () => {};

  constructor() {
    trackPage(this.el, () => {
      const spec = this.spec, page = this.page, cls = this.el.className;
      return {
        key: cardKey(spec), name: spec?.title,
        restore: () => { this.el.className = cls; if (spec?.reopen) spec.reopen(); else if (spec) this.show(spec, page); },
      };
    });
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const b = t.closest('button');
      if (!b) return this.hide();
      if (b.id === 'card-prev') return this.flip(-1);
      if (b.id === 'card-next') return this.flip(1);
      const a = this.spec?.actions?.[Number(b.dataset.i)];
      if (!a) return;
      if (!a.keep) this.hide();
      a.run();
    });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  get title(): string | null {
    return this.open ? this.spec?.title ?? null : null;
  }

  show(spec: CardSpec, page = 0) {
    this.spec = spec;
    this.page = Math.min(page, spec.pages.length - 1);
    byId('card-title').textContent = spec.title;
    byId('card-cat').textContent = spec.tag;
    byId('card-cat').hidden = !spec.tag;
    const acts = byId('card-actions');
    acts.replaceChildren(...(spec.actions ?? []).map((a, i) => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.dataset.i = String(i);
      b.textContent = a.label;
      return b;
    }));
    acts.hidden = !spec.actions?.length;
    this.render();
    openPanel(this.el, cardKey(spec));
    this.onShow();
  }

  hide() {
    this.el.hidden = true;
  }

  /** E while open: the next page, or close after the last one. */
  advance() {
    if (this.spec && this.page < this.spec.pages.length - 1) this.flip(1);
    else this.hide();
  }

  private flip(d: number) {
    if (!this.spec) return;
    const n = this.spec.pages.length;
    this.page = (this.page + d + n) % n;
    this.render();
  }

  private render() {
    if (!this.spec) return;
    const n = this.spec.pages.length;
    byId('card-body').replaceChildren(...(this.spec.pages[this.page] ?? []));
    byId('card-pager').hidden = n < 2;
    byId('card-page').textContent = `${this.page + 1} / ${n}`;
  }
}

/** Cards are one element; each title is its own page in the back history (a re-render keeps its title). */
const cardKey = (spec: CardSpec | null) => `card:${spec?.title ?? ''}`;

let noteTimer = 0;

/** A short wooden toast at the top of the screen (bike, vending machine, lap times …). */
export function note(text: string, sub = '', ms = 2600) {
  const t = byId('note');
  t.replaceChildren();
  const a = document.createElement('b');
  a.textContent = text;
  t.append(a);
  if (sub) t.append(para(sub, 'dim'));
  t.hidden = false;
  clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => (t.hidden = true), ms);
}
