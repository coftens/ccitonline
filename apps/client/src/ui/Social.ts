import { ACTION_NAMES, EMOTES, EMOTE_NAMES, type ChatScope } from '@cziu/shared';
import { emoteSheet, EMOTE_H, EMOTE_W } from '../art/emotes';
import type { NetStatus } from '../net/NetClient';
import { byId } from '../hud';
import { openPanel } from './Panels';

interface SocialHandlers {
  chat(text: string, scope: ChatScope, to?: number): void;
  emote(e: number): void;
  action(a: number): void;
  line(n: number): void;
  rename(name: string): void;
}

const LOG_KEEP = 40;
const FADE_MS = 15000;

/** Chat log + input, the bottom toolbar and its emote / action / line pop-ups (DOM, Stardew panels). */
export class Social {
  private scope: ChatScope = 'near';
  /** the player a private chat goes to (scope 'dm') */
  private dm: { id: number; name: string } | null = null;
  private readonly log = byId('chat-log');
  private readonly box = byId('chat-box');
  private readonly input = byId<HTMLInputElement>('chat-input');
  private readonly lineBtn = byId('tb-line');

  constructor(private readonly on: SocialHandlers) {
    byId('toolbar').hidden = false;
    byId('tb-chat').addEventListener('click', () => this.openChat());
    byId('chat-send').addEventListener('click', () => this.submit());
    // near → line → (the private chat partner, if any) → near
    byId('chat-scope').addEventListener('click', () => this.setScope(this.scope === 'near' ? 'line' : this.scope === 'line' && this.dm ? 'dm' : 'near'));
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.isComposing) this.submit();
      else if (e.key === 'Escape') this.closeChat();
    });
    // emote grid with the pixel icons as button faces
    const sheet = emoteSheet(EMOTES);
    const ep = byId('emote-panel');
    EMOTES.forEach((_, i) => {
      const c = document.createElement('canvas');
      c.width = EMOTE_W; c.height = EMOTE_H;
      c.getContext('2d')!.drawImage(sheet, i * EMOTE_W, 0, EMOTE_W, EMOTE_H, 0, 0, EMOTE_W, EMOTE_H);
      const b = document.createElement('button');
      b.className = 'btn';
      b.title = EMOTE_NAMES[i];
      b.style.backgroundImage = `url(${c.toDataURL()})`;
      b.addEventListener('click', () => { this.on.emote(i); this.closePops(); });
      ep.append(b);
    });
    const ap = byId('act-panel');
    ACTION_NAMES.forEach((name, i) => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = name;
      b.addEventListener('click', () => { this.on.action(i); this.closePops(); });
      ap.append(b);
    });
    byId('tb-emote').addEventListener('click', () => this.togglePop('emote-panel'));
    byId('tb-act').addEventListener('click', () => this.togglePop('act-panel'));
    this.lineBtn.addEventListener('click', () => this.togglePop('line-panel'));
    byId('tb-more').addEventListener('click', () => this.togglePop('more-panel'));
    const nameInput = byId<HTMLInputElement>('name-input');
    nameInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') byId('name-save').click();
    });
    byId('name-save').addEventListener('click', () => {
      const v = nameInput.value.trim();
      if (v) this.on.rename(v);
    });
    setInterval(() => this.fade(), 1000);
  }

  /** True while a text field has focus: game keys must not react. */
  get typing(): boolean {
    const a = document.activeElement;
    return a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || a instanceof HTMLSelectElement;
  }

  openChat(dm?: { id: number; name: string }) {
    if (dm) {
      this.dm = dm;
      this.setScope('dm');
    }
    this.closePops();
    openPanel(this.box);
    document.body.classList.add('chatting');
    this.input.focus();
  }

  closeChat() {
    this.box.hidden = true;
    document.body.classList.remove('chatting');
    this.input.blur();
  }

  get chatOpen(): boolean {
    return !this.box.hidden;
  }

  private submit() {
    const text = this.input.value.trim();
    if (text) this.on.chat(text, this.scope, this.scope === 'dm' ? this.dm?.id : undefined);
    this.input.value = '';
    this.closeChat();
  }

  private setScope(s: ChatScope) {
    this.scope = s;
    byId('chat-scope').textContent = s === 'near' ? '附近' : s === 'line' ? '本线' : `私聊 ${this.dm?.name ?? ''}`;
    this.input.focus();
  }

  private togglePop(id: string) {
    const el = byId(id);
    const show = el.hidden;
    this.closePops();
    if (show) openPanel(el);
  }

  closePops() {
    for (const id of ['emote-panel', 'act-panel', 'line-panel', 'pass-panel', 'more-panel', 'sound-panel']) byId(id).hidden = true;
    byId('tb-more').setAttribute('aria-expanded', 'false');
  }

  /** Append a line to the chat log (scope null = system notice). */
  add(name: string | null, text: string, scope: ChatScope | null, toName?: string) {
    const row = document.createElement('div');
    row.className = `msg ${scope ?? 'sys'}`;
    row.dataset.at = String(Date.now());
    if (scope) {
      const sc = document.createElement('span');
      sc.className = 'scope';
      sc.textContent = scope === 'near' ? '[附近] ' : scope === 'line' ? '[本线] ' : '[私聊] ';
      const who = document.createElement('span');
      who.className = 'who';
      who.textContent = scope === 'dm' && toName ? `${name} → ${toName}：` : `${name}：`;
      row.append(sc, who, document.createTextNode(text));
    } else row.textContent = text;
    this.log.append(row);
    while (this.log.children.length > LOG_KEEP) this.log.firstElementChild!.remove();
  }

  private fade() {
    const now = Date.now();
    const rows = [...this.log.children] as HTMLElement[];
    rows.forEach((r, i) => {
      // only the last 6 stay up when the chat is closed, and only for a while
      const old = rows.length - i > 6 || now - Number(r.dataset.at) > FADE_MS;
      r.classList.toggle('old', old);
    });
  }

  setStatus(s: NetStatus, line: number, lines: number[], me?: string, space?:string) {
    const total = lines.reduce((a, b) => a + b, 0);
    this.lineBtn.textContent = s === 'online' ? space??`${line}线 · ${lines[line - 1] ?? 0}人` : s === 'connecting' ? '连接中…' : '离线';
    this.lineBtn.classList.toggle('online', s === 'online');
    this.lineBtn.classList.toggle('offline', s !== 'online');
    const list = byId('line-list');
    list.replaceChildren();
    if (s !== 'online') {
      list.textContent = '没连上服务器，现在是单机模式（会自动重连）';
    } else if(space) {
      list.textContent='当前在个人菜园。离开菜园后可以切换校园线路。';
    } else {
      lines.forEach((n, i) => {
        const row = document.createElement('div');
        row.className = `row${i + 1 === line ? ' cur' : ''}`;
        const label = document.createElement('span');
        label.textContent = `${i + 1} 线　${n} 人${i + 1 === line ? '（当前）' : ''}`;
        row.append(label);
        if (i + 1 !== line) {
          const b = document.createElement('button');
          b.className = 'btn';
          b.textContent = '进入';
          b.addEventListener('click', () => { this.on.line(i + 1); this.closePops(); });
          row.append(b);
        }
        list.append(row);
      });
    }
    byId('line-me').textContent = s === 'online' ? `全服在线 ${total} 人` : '';
    const nameInput = byId<HTMLInputElement>('name-input');
    if (me && document.activeElement !== nameInput) nameInput.value = me;
  }
}
