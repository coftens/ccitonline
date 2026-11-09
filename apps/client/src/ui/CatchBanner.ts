import type { ServerMsg } from '@cziu/shared';
import { itemImg } from '../art/items';
import { h } from './Sheet';

type Announcement = Extract<ServerMsg, { t: 'fishAnnouncement' }>;

/** Server announcements have their own queue, independent of local fishing and toasts. */
export class CatchBanner {
  private readonly el = h('aside.catch-banner', { hidden: true, role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  private readonly queue: Announcement[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() { document.body.append(this.el); }

  receive(message: Announcement) {
    this.queue.push(message);
    if (this.el.hidden && this.timer === undefined) this.next();
  }

  private next() {
    const message = this.queue.shift();
    if (!message) { this.timer = undefined; return; }
    const size = typeof message.size === 'number' && Number.isFinite(message.size) ? `${message.size.toFixed(1)} cm` : '';
    this.el.replaceChildren(
      h('div.catch-banner-seal', { 'aria-hidden': 'true' }, h('span', null, '全服'), h('b', null, '捷报')),
      h('div.catch-banner-icon', { 'aria-hidden': 'true' }, itemImg(message.item, true, 3)),
      h('div.catch-banner-copy', null,
        h('div.catch-banner-kicker', null, '珍稀渔获 · 名动全服'),
        h('div.catch-banner-message', null, '恭喜 ', h('strong.catch-banner-player', null, message.player), ' 钓获 ', h('strong.catch-banner-fish', null, message.fish), '！'),
        h('div.catch-banner-detail', null, size ? `${size} · ` : '', '鸿运当头，满载而归')),
      h('span.catch-banner-star', { 'aria-hidden': 'true' }, '✦'),
      h('i.catch-banner-time', { 'aria-hidden': 'true' }),
    );
    this.el.classList.remove('leaving');
    this.el.hidden = false;
    this.timer = setTimeout(() => {
      this.el.classList.add('leaving');
      this.timer = setTimeout(() => {
        this.el.hidden = true;
        this.el.replaceChildren();
        this.timer = setTimeout(() => this.next(), 180);
      }, 280);
    }, 8000);
  }

  destroy() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.queue.length = 0;
    this.el.remove();
  }
}
