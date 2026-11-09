import { AVATARS, COLORWAYS, SKIN_TONES, avatarOf, buildAvatarSheet, lookOf, type AvatarChoice } from '../art/avatars';
import { CHAR_H, CHAR_W } from '../art/character';
import { btn, h } from './Sheet';

/** Shared draft picker for registration and the fitting room. Changes apply only when the caller confirms. */
export class AppearancePicker {
  readonly el = h('div.appearance-picker');
  private choice: AvatarChoice;

  constructor(look: number, private readonly changed: (look: number) => void = () => {}) {
    this.choice = avatarOf(look);
    if (!document.getElementById('appearance-picker-style')) document.head.append(h('style', { id: 'appearance-picker-style' }, `
      .appearance-picker { display:flex; flex-direction:column; gap:12px; min-width:0; }
      .appearance-top { display:flex; align-items:center; gap:18px; padding:10px 14px; background:#f3e1b9; border:1px solid #c8a36b; }
      .appearance-preview { width:64px; height:112px; flex:none; image-rendering:pixelated; }
      .appearance-title { font-size:20px; line-height:28px; color:var(--wood-dk); }
      .appearance-desc { margin:4px 0; line-height:20px; }
      .appearance-options { display:flex; flex-wrap:wrap; gap:10px 18px; }
      .appearance-option { display:flex; align-items:center; flex-wrap:wrap; gap:6px; }
      .appearance-picker button[aria-pressed=true] { background:#ffd98a; outline:2px solid var(--accent); outline-offset:-4px; }
      .appearance-tone { width:32px; height:32px; padding:4px; }
      .appearance-tone span { display:block; width:18px; height:18px; margin:auto; border:1px solid var(--wood-dk); }
      .appearance-grid { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:8px; }
      .appearance-card { display:flex; flex-direction:column; align-items:center; gap:6px; padding:8px 3px; min-width:0; line-height:18px; }
      .appearance-card canvas { width:32px; height:56px; image-rendering:pixelated; }
      @media(max-width:540px) { .appearance-grid { grid-template-columns:repeat(4,minmax(0,1fr)); gap:6px; } .appearance-top { gap:12px; } .appearance-title { font-size:18px; } }
    `));
    this.render();
  }

  get look() { return lookOf(this.choice); }

  private portrait(look: number) {
    const canvas = h('canvas', { width: CHAR_W, height: CHAR_H, 'aria-hidden': 'true' });
    canvas.getContext('2d')!.drawImage(buildAvatarSheet(look), 0, 0, CHAR_W, CHAR_H, 0, 0, CHAR_W, CHAR_H);
    return canvas;
  }

  private select(change: Partial<AvatarChoice>) {
    const focus = this.el.contains(document.activeElement) ? document.activeElement?.getAttribute('aria-label') : null;
    Object.assign(this.choice, change);
    this.render();
    if (focus) [...this.el.querySelectorAll<HTMLButtonElement>('button')].find(b => b.getAttribute('aria-label') === focus)?.focus({ preventScroll: true });
    this.changed(this.look);
  }

  private render() {
    const design = AVATARS[this.choice.avatar], preview = this.portrait(this.look);
    preview.className = 'appearance-preview';
    const colors = h('div.appearance-option', { role: 'group', 'aria-label': '角色配色' }, h('span', null, '配色'));
    for (let i = 0; i < COLORWAYS; i++) {
      const label = ['原色', '配色二', '配色三'][i];
      const b = btn(label, () => this.select({ colorway: i }));
      b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', String(i === this.choice.colorway));
      colors.append(b);
    }
    const skins = h('div.appearance-option', { role: 'group', 'aria-label': '角色肤色' }, h('span', null, '肤色'));
    SKIN_TONES.forEach((tone, skin) => {
      const b = btn('', () => this.select({ skin }), { cls: 'appearance-tone' });
      b.setAttribute('aria-label', `肤色 ${skin + 1}`);
      b.setAttribute('aria-pressed', String(skin === this.choice.skin));
      b.append(h('span', { style: `background:${tone}` }));
      skins.append(b);
    });
    const grid = h('div.appearance-grid', { role: 'group', 'aria-label': `${AVATARS.length} 款玩家形象` });
    AVATARS.forEach((d, avatar) => {
      const b = btn('', () => this.select({ avatar }), { cls: 'appearance-card', title: d.desc });
      b.setAttribute('aria-label', d.name);
      b.setAttribute('aria-pressed', String(avatar === this.choice.avatar));
      b.append(this.portrait(lookOf({ ...this.choice, avatar })), h('span', null, d.name));
      grid.append(b);
    });
    this.el.replaceChildren(h('div.appearance-top', null, preview,
      h('div', { 'aria-live': 'polite' }, h('div.appearance-title', null, design.name), h('p.appearance-desc', null, design.desc))),
    h('div.appearance-options', null, colors, skins), grid);
  }
}
