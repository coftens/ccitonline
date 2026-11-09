import { AppearancePicker } from './AppearancePicker';
import { byId } from '../hud';
import { btn, h, Sheet } from './Sheet';

/** A draft stays in the fitting room until the player chooses to wear it. */
export class Wardrobe {
  private readonly panel: Sheet;

  constructor(private readonly current: () => number, private readonly wear: (look: number) => void) {
    this.panel = new Sheet('wardrobe', '我的形象', [], (_tab, body) => this.render(body));
    const button = btn('形象', () => this.open());
    button.id = 'tb-look';
    button.title = '选择玩家形象、配色与肤色';
    button.setAttribute('aria-controls', 'wardrobe');
    byId('tb-line').after(button);
    if (!document.getElementById('wardrobe-style')) {
      const style = h('style', { id: 'wardrobe-style' });
      style.textContent = `
        #wardrobe { width: min(840px, calc(100vw - 24px)); height: min(780px, calc(100dvh - 48px)); }
        #wardrobe .sheet-body { display: flex; flex-direction: column; gap: 12px; min-height:0; }
        .wardrobe-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
      `;
      document.head.append(style);
    }
  }

  open() {
    this.panel.open();
  }

  private render(body: HTMLElement) {
    const picker = new AppearancePicker(this.current());
    body.replaceChildren(
      picker.el,
      h('div.wardrobe-footer', null, h('span.dim', null, '联机时大家也能看到你的新形象。'), btn('穿上这套', () => { this.wear(picker.look); this.panel.close(); })),
    );
  }
}
