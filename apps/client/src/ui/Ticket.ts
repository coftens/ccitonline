import { h } from './Sheet';

/** A code-drawn paper ticket using the same pixel art and parchment as the inventory. */
export function ticketPreview(): HTMLElement {
  return h('div.w-ticket', { 'aria-label': '七不思议门票：金色纸票、校园印章与齿孔票根' },
    h('div.w-ticket-main', null, h('span.w-ticket-kicker', null, '像素常信 · 校园特别活动'),
      h('b', null, '七不思议'), h('span', null, '门 票'),
      h('small', null, '首次使用 · 永久开放')),
    h('div.w-ticket-stub', null, h('span', null, '常信'), h('b', null, '07'), h('small', null, '入场凭证')));
}
