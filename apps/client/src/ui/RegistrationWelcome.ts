import { ITEM_BY_ID, type RegistrationGift } from '@cziu/shared';
import { itemImg } from '../art/items';
import { h, btn, flash } from './Sheet';
import { openPanel } from './Panels';
import './RegistrationWelcome.css';

const SEEN_KEY = 'cziu.welcome.seen';
interface Host { account(): { id: number; name: string } | null; api<T>(method: string, path: string): Promise<T>; changed(): void }

/** This is a receipt for rewards already granted by the registration transaction. */
export class RegistrationWelcome {
  private gift: RegistrationGift | null = null;
  private revision = 0;
  private request = 0;
  private displayRequest = 0;
  private opening = false;
  private root: HTMLElement | null = null;
  private animation = 0;

  constructor(private readonly host: Host) {
    window.addEventListener('storage', event => {
      if (event.key !== SEEN_KEY || !event.newValue) return;
      try { if (JSON.parse(event.newValue).acct === this.host.account()?.id) void this.restore(false); } catch { /* Ignore malformed unrelated storage. */ }
    });
    window.addEventListener('focus', () => { if (this.root) void this.restore(false); });
  }

  get unread() { return !!this.gift && !this.gift.seen; }
  set(gift: RegistrationGift | null) { this.gift = gift; if (!this.unread) this.close(); this.host.changed(); }
  reset() { this.revision++; this.request++; this.opening = false; this.gift = null; this.close(); }

  async restore(show = false) {
    const revision = this.revision, request = ++this.request, displayRequest = this.displayRequest, account = this.host.account()?.id;
    if (!account) return;
    try {
      const result = await this.host.api<{ welcome: RegistrationGift | null }>('GET', 'me/welcome');
      if (revision !== this.revision || request !== this.request || account !== this.host.account()?.id) return;
      this.set(result.welcome);
      const occupied = document.querySelector('.sheet:not([hidden]), .story-dialogue:not([hidden]), #card:not([hidden]), #login:not([hidden]), #map:not([hidden]), #book:not([hidden])');
      if (show && displayRequest === this.displayRequest && this.unread && !occupied) this.display();
    } catch {
      if (show && revision === this.revision && displayRequest === this.displayRequest) flash('暂时读不到欢迎礼包', '物品到账记录会保留，稍后可在账号页查看');
    }
  }

  async show() {
    if (this.opening || !this.host.account()) return;
    if (this.unread) { this.display(); return; }
    this.opening = true;
    const revision = this.revision;
    await this.restore(true);
    if (revision === this.revision) this.opening = false;
  }

  private display() {
    const account = this.host.account(), gift = this.gift;
    if (!account || !gift || gift.seen) return;
    this.close();
    const revision = this.revision;
    const title = h('h2', { id: 'registration-welcome-title' }, '欢迎来到像素常信');
    const coins = gift.coins ?? 0;
    const status = h('div.welcome-status', { role: 'status', 'aria-live': 'polite' }, coins ? '物品已放入背包，校园币已计入余额' : '这些物品已经放入背包');
    const close = btn('稍后看', () => this.close());
    const proceed = btn('收好，出发', () => void acknowledge());
    let saving = false;
    const acknowledge = async () => {
      if (saving || revision !== this.revision || this.host.account()?.id !== account.id) return;
      saving = true; proceed.disabled = true;
      try {
        await this.host.api('POST', 'me/welcome/seen');
        if (revision !== this.revision || this.host.account()?.id !== account.id) return;
        this.request++;
        this.gift = { ...gift, seen: true }; this.close(); this.host.changed();
        try { localStorage.setItem(SEEN_KEY, JSON.stringify({ acct: account.id, at: Date.now() })); } catch { /* Server remains authoritative. */ }
      } catch (error) { if (revision === this.revision) { status.textContent = (error as Error).message; proceed.disabled = false; saving = false; } }
    };
    const items = h('div.welcome-items', null, ...Object.entries(gift.items).map(([id, count], index) => h('div.welcome-item', { style: `--gift-index:${index}` },
      h('div.welcome-slot', null, itemImg(id, true, 2), h('b', null, `×${count}`)), h('span', null, ITEM_BY_ID[id]?.name ?? id))));
    const root = h('section.panel.sheet.registration-welcome', { id: 'registration-welcome', role: 'dialog', 'aria-labelledby': 'registration-welcome-title', 'data-items': Object.keys(gift.items).length, tabIndex: -1 },
      h('div.welcome-head', null, h('span', null, '校园报到 · 欢迎礼包'), close),
      h('div.welcome-body', null, h('div.welcome-parcel', { 'aria-hidden': 'true' }, itemImg('parcel', true, 4)), title,
        h('p.welcome-name', null, `${account.name}，报到成功`),
        gift.invited ? h('p.welcome-inviter', null, `${gift.inviterName ?? '同学'} 邀请你来逛校园，多一份见面礼。`) : h('p.welcome-inviter', null, '带上这份小礼，慢慢认识你的校园。'),
        coins ? h('p.welcome-coins', null, `邀请加礼 · 校园币 +${coins}`) : null, items),
      h('div.welcome-footer', null, status, proceed));
    root.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); this.close(); } });
    for (const type of ['keyup', 'keypress', 'pointerdown', 'pointerup', 'click', 'wheel']) root.addEventListener(type, e => e.stopPropagation());
    document.body.append(root); this.root = root; openPanel(root); root.focus({ preventScroll: true });
    this.animation = window.setTimeout(() => { if (this.root === root) root.classList.add('opened'); }, 350);
  }

  close() { this.displayRequest++; window.clearTimeout(this.animation); this.root?.remove(); this.root = null; }
}
