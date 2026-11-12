import { INVITATION_COIN_BONUS, ITEM_BY_ID, type InvitationPreview, type InvitationState } from '@cziu/shared';
import { itemImg } from '../art/items';
import { btn, h } from './Sheet';
import './Invitation.css';

const PENDING_KEY = 'cziu.invite';
const API = `${import.meta.env.BASE_URL}campus/api/`;
interface Host { account(): number | null; api<T>(method: string, path: string): Promise<T> }

/** A referral only survives until a successful new registration or existing-account login. */
export class Invitation {
  readonly entry = h('section.account-invitation', { 'aria-label': '邀请同学' });
  readonly notice = h('div.registration-invitation', { hidden: true, role: 'status' });
  private pending: string | null = null;
  private preview: InvitationPreview | null = null;
  private previewRequest: Promise<void> | null = null;
  private state: InvitationState | null = null;
  private revision = 0;
  private loading = false;
  private generating = false;
  private message = '';
  private fallbackLink = '';
  private poll = 0;

  constructor(private readonly host: Host) {
    try {
      const url = new URL(location.href), supplied = url.searchParams.get('invite');
      this.pending = supplied;
      if (supplied === null) { try { this.pending = sessionStorage.getItem(PENDING_KEY); } catch { /* URL invitations still work. */ } }
      if (this.pending && !/^[A-Za-z0-9_-]{1,128}$/.test(this.pending)) this.pending = null;
      try {
        if (this.pending) sessionStorage.setItem(PENDING_KEY, this.pending);
        else sessionStorage.removeItem(PENDING_KEY);
      } catch { /* Keep the current URL invitation in memory. */ }
      if (supplied !== null) { url.searchParams.delete('invite'); history.replaceState(history.state, '', url); }
    } catch { /* The URL still works when storage is unavailable. */ }
    if (this.pending) void this.check().catch(() => undefined);
  }

  private check(): Promise<void> {
    if (!this.pending || this.preview) return Promise.resolve();
    if (this.previewRequest) return this.previewRequest;
    const code = this.pending;
    this.notice.hidden = false; this.notice.textContent = '正在确认同学的邀请……';
    const request = (async () => {
      const response = await fetch(`${API}invitation?code=${encodeURIComponent(code)}`);
      if (!response.ok) throw new Error('暂时无法确认邀请，请稍后再试');
      const preview = await response.json() as InvitationPreview;
      if (this.pending !== code) return;
      this.preview = preview;
      this.notice.textContent = preview.valid ? `${preview.inviterName ?? '同学'} 邀请你来校园 · 注册后双方各加赠 ${INVITATION_COIN_BONUS} 校园币和邀请物资` : '邀请已失效，将按普通注册报到';
    })().catch(error => { if (this.pending === code) this.notice.textContent = '邀请暂未确认，创建账号时会重试'; throw error; });
    this.previewRequest = request;
    void request.finally(() => { if (this.previewRequest === request) this.previewRequest = null; }).catch(() => undefined);
    return request;
  }

  async registrationCode(): Promise<string | undefined> {
    return this.pending ?? undefined;
  }

  clearPending() {
    this.pending = null; this.preview = null; this.notice.hidden = true;
    try { sessionStorage.removeItem(PENDING_KEY); } catch { /* Private mode. */ }
  }

  reset() { this.revision++; this.loading = false; this.generating = false; this.state = null; this.message = ''; this.fallbackLink = ''; window.clearTimeout(this.poll); this.render(); }

  async refresh() {
    const account = this.host.account(), revision = this.revision;
    if (!account || this.loading) return;
    this.loading = true; this.render();
    try {
      const state = await this.host.api<InvitationState>('GET', 'me/invitation');
      if (revision !== this.revision || account !== this.host.account()) return;
      this.state = state; this.message = '';
    } catch (error) { if (revision === this.revision) this.message = (error as Error).message; }
    finally {
      if (revision === this.revision) {
        this.loading = false; this.render(); window.clearTimeout(this.poll);
        if (!this.state?.eligible) this.poll = window.setTimeout(() => { if (this.entry.isConnected && !document.getElementById('login')?.hidden) void this.refresh(); }, 15000);
      }
    }
  }

  render(): HTMLElement {
    const state = this.state;
    const head = h('div.invitation-head', null, h('b', null, '邀请同学'), state ? h('span.dim', null, `已邀请 ${state.invitedCount} 人`) : null);
    if (!state) {
      this.entry.replaceChildren(head, h('span.dim', null, this.loading ? '正在读取游玩记录……' : this.message || '打开账号页后查看邀请资格'), this.message ? btn('重试', () => void this.refresh()) : '');
      return this.entry;
    }
    const played = Math.floor(state.playedSeconds), required = state.requiredSeconds;
    const progress = h('progress', { max: required + 1, value: Math.min(required + 1, played), 'aria-label': '邀请资格游玩进度' });
    const rewardCoins = state.rewardCoins ?? 0;
    const status = h('div.invitation-status', { role: 'status', 'aria-live': 'polite' }, this.message || (state.eligible ? `同学通过链接注册，你们各获邀请物资${rewardCoins ? `，另加赠 ${rewardCoins} 校园币` : ''}。` : `已游玩 ${Math.floor(played / 60)}分${played % 60}秒 · 超过 ${Math.floor(required / 60)} 分钟可邀请`));
    const rewards = h('div.invitation-rewards', null, ...Object.entries(state.reward).map(([id, count]) => h('span', null, itemImg(id, true, 1), `${ITEM_BY_ID[id]?.name ?? id} ×${count}`)),
      rewardCoins ? h('span.invitation-coins', null, `校园币 +${rewardCoins}`) : null);
    const action = btn(this.generating ? '准备中……' : state.code ? '复制邀请链接' : '生成邀请链接', () => void this.generate(), { disabled: !state.eligible || this.generating });
    this.entry.replaceChildren(head, status, ...(state.eligible ? [] : [progress]), rewards, action);
    if (this.fallbackLink) this.entry.append(h('input.invitation-link', { value: this.fallbackLink, readOnly: true, 'aria-label': '邀请链接' }));
    return this.entry;
  }

  private async generate() {
    if (this.generating || !this.state?.eligible) return;
    const revision = this.revision, account = this.host.account();
    this.generating = true; this.message = ''; this.fallbackLink = ''; this.render();
    try {
      const state = this.state.code ? this.state : await this.host.api<InvitationState>('POST', 'me/invitation');
      if (revision !== this.revision || account !== this.host.account()) return;
      this.state = state;
      if (!state.code) throw new Error('邀请链接还未生成，请重试');
      const url = new URL(import.meta.env.BASE_URL, location.origin); url.search = ''; url.hash = ''; url.searchParams.set('invite', state.code);
      try {
        await navigator.clipboard.writeText(url.href);
        if (revision !== this.revision || account !== this.host.account()) return;
        this.message = '邀请链接已复制';
      }
      catch {
        if (revision !== this.revision || account !== this.host.account()) return;
        this.message = '长按或选中链接复制'; this.fallbackLink = url.href;
      }
    } catch (error) { if (revision === this.revision) this.message = (error as Error).message; }
    finally {
      if (revision === this.revision) {
        this.generating = false; this.render();
        const field = this.entry.querySelector<HTMLInputElement>('.invitation-link');
        if (field) { field.focus(); field.select(); }
      }
    }
  }
}
