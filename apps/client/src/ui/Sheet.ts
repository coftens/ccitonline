/** Small DOM helpers and the clipboard sheet (like 校园档案) the 第八批 panels are built on. */
import { openPanel, panelBack, trackPage } from './Panels';

type Kids = (Node | string | null | undefined | false)[];

type TagOf<S extends string> = S extends `${infer T}.${string}` ? T : S;
type ElOf<S extends string> = TagOf<S> extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[TagOf<S>] : HTMLElement;

/** h('div.row.on', { title: … }, child, 'text', …) */
export function h<S extends string>(sel: S, attrs?: Record<string, unknown> | null, ...kids: Kids): ElOf<S> {
  const [tag, ...cls] = sel.split('.');
  const el = document.createElement(tag) as ElOf<S>;
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') for (const [ev, fn] of Object.entries(v as Record<string, EventListener>)) el.addEventListener(ev, fn);
    else if (k === 'style') el.setAttribute('style', String(v));
    else if (k in el && typeof (el as unknown as Record<string, unknown>)[k] !== 'function') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export const btn = (label: string, run: () => void, opts: { disabled?: string | null | boolean; cls?: string; title?: string } = {}) => {
  const b = h('button.btn', { title: typeof opts.disabled === 'string' ? opts.disabled : opts.title }, label);
  if (opts.cls) b.classList.add(...opts.cls.split(' '));
  if (opts.disabled) { b.disabled = true; b.classList.add('off'); }
  b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
  return b;
};

/** Keys typed into a field must not move the player / trigger shortcuts. */
export function keepKeys(root: HTMLElement) {
  for (const ev of ['keydown', 'keyup', 'keypress']) {
    root.addEventListener(ev, (e) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') e.stopPropagation();
    });
  }
}

/**
 * A clipboard panel with paper tabs, opened over the game (背包, 小动物档案, 登记表). The body is rendered by
 * `render(tab, body)` every time it opens or the tab changes (or refresh() is called).
 */
export class Sheet {
  readonly el: HTMLElement;
  private readonly tabsEl: HTMLElement;
  readonly body: HTMLElement;
  private readonly tagEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  tab: string;

  constructor(id: string, title: string, private tabs: string[], private readonly render: (tab: string, body: HTMLElement) => void | Promise<void>) {
    this.tab = tabs[0] ?? '';
    this.titleEl = h('span.card-title', null, title);
    this.tagEl = h('span.tag', { hidden: true });
    this.tabsEl = h('div.sheet-tabs');
    this.body = h('div.sheet-body');
    this.el = h('div.panel.sheet', { id, hidden: true },
      h('div.book-clip'),
      h('div.card-head', null, this.titleEl, this.tagEl, btn('关闭', () => this.close(), { cls: 'close' })),
      this.tabsEl, this.body);
    keepKeys(this.el);
    this.el.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key !== 'Escape') return;
      e.stopPropagation();
      if (!panelBack()) this.close();
    });
    trackPage(this.el, () => ({ name: this.titleEl.textContent ?? '', restore: () => this.open() }));
    document.body.append(this.el);
    this.setTabs(tabs);
  }

  setTabs(tabs: string[]) {
    this.tabs = tabs;
    if (!tabs.includes(this.tab)) this.tab = tabs[0] ?? '';
    this.tabsEl.replaceChildren(...tabs.map((t) => btn(t, () => { this.tab = t; void this.refresh(); }, { cls: `tab${t === this.tab ? ' on' : ''}` })));
    this.tabsEl.hidden = tabs.length < 2;
  }

  setTitle(t: string) {
    this.titleEl.textContent = t;
  }

  setTag(t: string | null) {
    this.tagEl.hidden = !t;
    this.tagEl.textContent = t ?? '';
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  open(tab?: string) {
    if (tab && this.tabs.includes(tab)) this.tab = tab;
    openPanel(this.el);
    void this.refresh();
  }

  close() {
    this.el.hidden = true;
  }

  toggle(tab?: string) {
    if (this.isOpen && (!tab || tab === this.tab)) this.close();
    else this.open(tab);
  }

  async refresh() {
    if (this.el.hidden) return;
    this.tabsEl.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.textContent === this.tab));
    const keep = this.body.scrollTop;
    await this.render(this.tab, this.body);
    this.body.scrollTop = keep;
  }
}

/** Little flying notes at the top right (「声望 +2 · 盖章」). */
export function flash(text: string, sub?: string) {
  let box = document.getElementById('flash');
  if (!box) { box = h('div', { id: 'flash' }); document.body.append(box); }
  const el = h('div.panel.flash-item', null, h('b', null, text), sub ? h('div.dim', null, sub) : null);
  box.append(el);
  while (box.children.length > 4) box.firstElementChild!.remove();
  setTimeout(() => el.classList.add('out'), 3200);
  setTimeout(() => el.remove(), 3800);
}

/** A JPEG of the picked image file, at most `max` px on its long side (for uploads). */
export async function shrinkPhoto(file: File, max = 800, quality = 0.82): Promise<{ data: string; url: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('读不出这张图')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k));
    cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
    const data = cv.toDataURL('image/jpeg', quality);
    return { data, url: data };
  } finally {
    URL.revokeObjectURL(url);
  }
}
