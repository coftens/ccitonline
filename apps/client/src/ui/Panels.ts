/** The HUD shares one foreground surface; opening a feature replaces the previous one. */
const SURFACES = '#card, #map, #book, #login, #feedback, #pass-panel, #hud-help, #chat-box, .sheet, .pop, .story-dialogue';
/** Foreground surfaces that are not pages: they get no back step and end the page history like any other surface. */
const NOT_PAGES = '#chat-box, .story-dialogue';
/** A page opened this long after a click inside the previous page (a server round trip) still counts as opened from it. */
const ORIGIN_MS = 3000;

/**
 * Page history: when a click inside the open page opens another one, the first becomes its back step (「‹ 返回」).
 * 返回 or Esc goes back one page; 关闭/× closes the whole chain, and opening something from the toolbar, a shortcut
 * or the scene starts a new chain. Pages are told apart by key (the element id, or the title for #card), so
 * re-rendering a page or switching its tabs is not a step, and opening a page that is already behind you goes
 * back to it (the in-panel 「返回…」 buttons keep working without leaving a loop).
 */
interface Page { key: string; name: string; restore: () => void }
type Snapshot = () => Partial<Page>;

const snapshots = new WeakMap<HTMLElement, Snapshot>();
const backButtons = new WeakMap<HTMLElement, HTMLButtonElement>();
let history: Page[] = [];
let current: { el: HTMLElement; key: string } | null = null;
let origin: { page: Page; at: number } | null = null;
let restoring = false;

const keyOf = (el: HTMLElement) => el.id || el.className;

/** How to bring `el` back as a previous page; called at click time, so it can capture what the page shows then. */
export function trackPage(el: HTMLElement, snapshot: Snapshot) {
  snapshots.set(el, snapshot);
}

function snapshot(el: HTMLElement, key: string): Page {
  const s = snapshots.get(el)?.() ?? {};
  return {
    key: s.key ?? key,
    name: s.name ?? el.querySelector('.card-title')?.textContent?.trim() ?? '',
    restore: s.restore ?? (() => openPanel(el, key)),
  };
}

function visit(el: HTMLElement, key: string) {
  const from = origin && performance.now() - origin.at < ORIGIN_MS ? origin.page : null;
  origin = null;
  if (from && from.key !== key) {
    const behind = history.findIndex((p) => p.key === key);
    if (behind >= 0) history.length = behind;
    else history.push(from);
  } else if (!from && key !== current?.key) history = [];
  current = { el, key };
}

function syncBack() {
  for (const el of document.querySelectorAll<HTMLElement>(SURFACES)) {
    const b = backButtons.get(el);
    if (b) b.hidden = true;
  }
  const prev = history[history.length - 1];
  if (!current || !prev) return;
  let b = backButtons.get(current.el);
  if (!b) {
    b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn panel-back';
    b.textContent = '‹ 返回';
    b.addEventListener('click', (e) => { e.stopPropagation(); panelBack(); });
    backButtons.set(current.el, b);
  }
  const head = current.el.querySelector<HTMLElement>(':scope > .card-head');
  const parent = head ?? current.el;
  if (b.parentElement !== parent) parent.prepend(b);
  b.hidden = false;
  b.title = prev.name ? `返回「${prev.name}」（Esc）` : '返回上一页（Esc）';
  b.setAttribute('aria-label', b.title);
}

/** Back one page; false when the open page has none (callers then close as before). */
export function panelBack(): boolean {
  if (!current) return false;
  if (current.el.hidden || !current.el.isConnected) {
    current = null; history = []; origin = null; syncBack();
    return false;
  }
  const page = history.pop();
  if (!page) return false;
  origin = null;
  restoring = true;
  try { page.restore(); } finally { restoring = false; }
  syncBack();
  return true;
}

export function closePanels(except?: HTMLElement) {
  for (const el of document.querySelectorAll<HTMLElement>(SURFACES)) {
    if (el === except) continue;
    el.hidden = true;
    if (el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }
  if (except?.id !== 'chat-box') document.body.classList.remove('chatting');
  document.getElementById('tb-more')?.setAttribute('aria-expanded', String(except?.id === 'more-panel'));
}

export function openPanel(el: HTMLElement, key = keyOf(el)) {
  const page = !el.matches(NOT_PAGES);
  if (!page) { current = null; history = []; origin = null; } else if (!restoring) visit(el, key);
  else current = { el, key };
  closePanels(el);
  el.hidden = false;
  syncBack();
}

// A click inside the open page remembers it as the origin of whatever that click opens. Menus forward to the
// toolbar with button.click(); those synthetic clicks keep the origin of the real one.
window.addEventListener('click', (e) => {
  if (!e.isTrusted) return;
  const t = e.target as Node | null;
  origin = current && !current.el.hidden && t && current.el.contains(t) && !(t instanceof Element && t.closest('.panel-back'))
    ? { page: snapshot(current.el, current.key), at: performance.now() }
    : null;
}, true);
// Keyboard shortcuts open pages on their own; only Enter/Space are clicks on the focused button.
window.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== ' ') origin = null; }, true);
// However a page closes (关闭, ×, Esc, a finished action), the chain ends with it.
new MutationObserver(() => {
  if (current && (current.el.hidden || !current.el.isConnected)) {
    current = null; history = []; origin = null; syncBack();
  } else if (current && history.length) {
    // A page may replace its whole header after opening (for example a passport refresh).
    const button = backButtons.get(current.el);
    if (!button || !current.el.contains(button)) syncBack();
  }
}).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
