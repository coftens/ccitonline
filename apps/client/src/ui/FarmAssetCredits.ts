import type { Card } from './Card';
import { btn, h, Sheet } from './Sheet';
import './FarmAssetCredits.css';
import { assetDomImage } from '../net/staticAssets';

const STATEMENTS = [
  '本项目为非官方校园同人项目，不是ConcernedApe官方作品，也不代表其认可或背书。',
  '《星露谷物语》及其图像、名称、概念等内容的权利归ConcernedApe所有，本项目不主张相关权利。',
  '若本项目引发问题，我们将尊重并执行ConcernedApe团队提出的移除要求。',
];
const LETTERS = [
  { label: '团队回函', file: 'stardew-permission-reply.png' },
  { label: '项目方确认', file: 'stardew-permission-acceptance.png' },
] as const;
const imageUrl = (index: number) => `${import.meta.env.BASE_URL}credits/${LETTERS[index].file}`;

class FarmAssetCredits {
  readonly sheet: Sheet;
  private imageIndex: number | null = null;
  private original = false;
  private returnFocus: HTMLElement | null = null;
  private pressed: HTMLButtonElement | null = null;

  constructor() {
    this.sheet = new Sheet('farm-asset-credits', '素材使用说明', [], (_tab, body) => this.render(body));
    this.sheet.el.setAttribute('role', 'dialog');
    this.sheet.el.setAttribute('aria-label', '素材使用说明');
    this.sheet.el.tabIndex = -1;
    const close = this.sheet.el.querySelector<HTMLButtonElement>('.close')!;
    close.addEventListener('click', () => this.close());
    // Keep focused reading controls from starting chat, sitting down or moving the player.
    for (const type of ['keydown', 'keyup', 'keypress'] as const) this.sheet.el.addEventListener(type, e => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopImmediatePropagation();
        if (type === 'keydown' && !e.repeat) this.imageIndex === null ? this.close() : this.back();
        return;
      }
      const target = e.target as HTMLElement;
      if ((e.key === 'Enter' || e.key === ' ') && target instanceof HTMLButtonElement) {
        e.preventDefault();
        if (type === 'keydown' && !e.repeat) this.pressed = target;
        if (type === 'keyup') { const pressed = this.pressed; this.pressed = null; if (pressed === target) target.click(); }
      }
      if (type === 'keydown' && e.key === 'Tab') {
        const controls = [...this.sheet.el.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="0"]')];
        const first = controls[0], last = controls.at(-1);
        if (e.shiftKey && (target === first || target === this.sheet.el)) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && target === last) { e.preventDefault(); first?.focus(); }
      }
    }, true);
    this.sheet.el.addEventListener('focusout', () => { this.pressed = null; });
    this.sheet.el.addEventListener('pointerdown', e => { e.stopPropagation(); if (!(e.target as HTMLElement).closest('button')) this.sheet.el.focus({ preventScroll: true }); });
  }

  show(card: Card) {
    this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    card.hide();
    this.imageIndex = null;
    this.sheet.open();
    this.sheet.body.scrollTop = 0;
    this.sheet.el.querySelector<HTMLButtonElement>('.close')!.focus({ preventScroll: true });
  }

  private close() {
    this.sheet.close();
    if (this.returnFocus?.isConnected && this.returnFocus.getClientRects().length) this.returnFocus.focus({ preventScroll: true });
  }

  private back() {
    const index = this.imageIndex;
    this.imageIndex = null;
    this.render(this.sheet.body);
    this.sheet.body.querySelector<HTMLButtonElement>(`[data-letter="${index}"]`)?.focus({ preventScroll: true });
  }

  private render(body: HTMLElement) {
    const index = this.imageIndex;
    this.sheet.el.classList.toggle('viewing-letter', index !== null);
    this.sheet.setTitle(index === null ? '素材使用说明' : LETTERS[index].label);
    if (index !== null) {
      const image = h('img', { alt: `${LETTERS[index].label}邮件正文截图，邮箱已遮蔽`, draggable: false });
      assetDomImage(image, imageUrl(index));
      const stage = h('div.farm-credits-image-stage', { tabindex: 0, 'aria-label': '邮件原图，可滚动查看' }, image);
      const zoom = btn('原始大小', () => { this.original = !this.original; updateZoom(); });
      const updateZoom = () => {
        stage.classList.toggle('original', this.original);
        zoom.textContent = this.original ? '适合宽度' : '原始大小';
        zoom.setAttribute('aria-pressed', String(this.original));
        stage.scrollLeft = stage.scrollTop = 0;
      };
      const back = btn('返回说明', () => this.back());
      body.replaceChildren(h('div.farm-credits-image-tools', null, back, zoom), stage,
        h('p.farm-credits-caption', null, '邮件正文截图；邮箱已遮蔽'));
      updateZoom();
      back.focus({ preventScroll: true });
      return;
    }
    const letters = LETTERS.map((letter, i) => {
      const open = btn('', () => { this.imageIndex = i; this.original = false; this.render(body); }, { cls: 'farm-credits-letter' });
      open.dataset.letter = String(i);
      open.setAttribute('aria-label', `放大查看${letter.label}`);
      const image = h('img', { alt: `${letter.label}邮件正文截图`, loading: 'lazy', draggable: false });
      assetDomImage(image, imageUrl(i));
      open.append(h('span.farm-credits-letter-head', null, h('span', null, letter.label), h('span', { 'aria-hidden': true }, '查看原图 ›')), image);
      return open;
    });
    body.replaceChildren(h('p.farm-credits-date', null, '素材使用回函 · 2026年11月10日'),
      h('ol.farm-credits-statements', null, ...STATEMENTS.map(text => h('li', null, text))),
      h('div.farm-credits-letters', null, ...letters), h('p.farm-credits-caption', null, '邮件正文截图；邮箱已遮蔽'));
  }
}

let credits: FarmAssetCredits | null = null;

/** Opened explicitly from the farm entrance sign; no gameplay state is changed. */
export function showFarmAssetCredits(card: Card): void {
  credits ??= new FarmAssetCredits();
  credits.show(card);
}
