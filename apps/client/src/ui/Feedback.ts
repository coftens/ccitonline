import { byId } from '../hud';
import { openPanel, panelBack } from './Panels';
import type { Account } from './Account';

const KINDS: [string, string][] = [['bug', '遇到问题'], ['idea', '功能建议'], ['art', '画得不像'], ['report', '举报'], ['other', '其他']];

/** 反馈入口 (M4): a short form that goes to the server (with the player's position), read in /campus/admin. */
export class Feedback {
  private kind = 'bug';

  constructor(private readonly where: () => { x: number; y: number }, private readonly account: Pick<Account, 'api'>) {
    const kinds = byId('fb-kinds');
    for (const [k, name] of KINDS) {
      const b = document.createElement('button');
      b.className = `btn${k === this.kind ? ' on' : ''}`;
      b.textContent = name;
      b.dataset.k = k;
      b.addEventListener('click', () => {
        this.kind = k;
        kinds.querySelectorAll('.btn').forEach((e) => e.classList.toggle('on', (e as HTMLElement).dataset.k === k));
      });
      kinds.append(b);
    }
    byId('more-feedback').addEventListener('click', () => this.toggle(true));
    byId('fb-close').addEventListener('click', () => this.toggle(false));
    byId('fb-send').addEventListener('click', () => void this.send());
    for (const id of ['fb-text', 'fb-contact']) byId(id).addEventListener('keydown', (e) => {
      e.stopPropagation();
      if ((e as KeyboardEvent).key === 'Escape' && !panelBack()) this.toggle(false);
    });
  }

  /** Open with a kind and some text filled in (举报 from a player card). */
  open(kind: string, text: string) {
    this.kind = kind;
    byId('fb-kinds').querySelectorAll('.btn').forEach((e) => e.classList.toggle('on', (e as HTMLElement).dataset.k === kind));
    this.toggle(true);
    const t = byId<HTMLTextAreaElement>('fb-text');
    t.value = text;
    t.setSelectionRange(text.length, text.length);
  }

  toggle(show?: boolean) {
    const p = byId('feedback');
    p.hidden = show === undefined ? !p.hidden : !show;
    byId('more-panel').hidden = true;
    if (!p.hidden) {
      openPanel(p);
      byId('fb-status').textContent = '';
      byId<HTMLTextAreaElement>('fb-text').focus();
    }
  }

  private async send() {
    const text = byId<HTMLTextAreaElement>('fb-text').value.trim();
    const status = byId('fb-status');
    if (!text) { status.textContent = '写点内容再提交吧'; return; }
    status.textContent = '提交中……';
    const { x, y } = this.where();
    try {
      await this.account.api('POST', 'feedback', {
        kind: this.kind, text, contact: byId<HTMLInputElement>('fb-contact').value.trim(), x, y,
      });
      byId<HTMLTextAreaElement>('fb-text').value = '';
      status.textContent = '收到了，谢谢！';
      setTimeout(() => this.toggle(false), 1200);
    } catch (e) {
      status.textContent = (e as Error).message === 'Failed to fetch' ? '连不上服务器，过会儿再试' : (e as Error).message;
    }
  }
}
