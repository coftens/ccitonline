/** Thin wrapper over the DOM HUD in index.html. */
import { openPanel } from './ui/Panels';
import { SeasonHud } from './ui/SeasonHud';
import type { CampusTime, Weather } from '@cziu/shared';

export class Hud {
  private readonly place = byId('hud-place');
  private readonly coord = byId('hud-coord');
  private readonly fps = byId('hud-fps');
  private readonly help = byId('hud-help');
  private calendar: SeasonHud | null = null;

  constructor(attribution: string) {
    const attrib = byId('hud-attrib');
    attrib.textContent = attribution;
    // 备案号 (docs/上线备案材料清单.md): set VITE_ICP / VITE_GA_BEIAN at build time once they are issued
    const icp = import.meta.env.VITE_ICP as string | undefined, ga = import.meta.env.VITE_GA_BEIAN as string | undefined;
    for (const [text, href] of [[icp, 'https://beian.miit.gov.cn/'], [ga, `https://beian.mps.gov.cn/#/query/webSearch?code=${(ga ?? '').replace(/\D/g, '')}`]] as const) {
      if (!text) continue;
      const a = document.createElement('a');
      a.textContent = text;
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener';
      a.className = 'beian';
      attrib.append(' · ', a);
    }
    byId('hud').hidden = false;
    byId('loading').remove();
  }

  setCalendar(serverNow: number, campus: CampusTime, coins: number | null, weather: Weather['kind'], farming: boolean, hunger: number | null = null) { this.calendar?.update(serverNow, campus, coins, weather, farming, hunger); }

  setPlace(text: string) {
    if (this.place.textContent !== text) this.place.textContent = text;
  }

  setCoord(text: string) {
    this.coord.textContent = text;
  }

  setFps(fps: number) {
    this.fps.textContent = `${fps.toFixed(0)} fps`;
  }

  /** Move the original nodes after feature initialization so their handlers keep working. */
  organize() {
    const status = document.querySelector('.hud-where')!;
    status.append(byId('regime'));
    const left = document.createElement('div'); left.id = 'hud-left';
    byId('hud').append(left);
    const debug = document.createElement('details');
    debug.className = 'hud-details';
    const summary = document.createElement('summary'); summary.textContent = '位置与性能';
    debug.append(summary, this.coord, this.fps); this.help.append(debug);
    this.help.hidden = true;
    const helpHead = document.createElement('div'); helpHead.className = 'card-head';
    const helpTitle = document.createElement('span'); helpTitle.className = 'card-title'; helpTitle.textContent = '操作说明';
    const helpClose = document.createElement('button'); helpClose.className = 'btn close'; helpClose.textContent = '关闭';
    helpClose.addEventListener('click', () => { this.help.hidden = true; });
    helpHead.append(helpTitle, helpClose); this.help.prepend(helpHead);
    const menu = byId('more-panel');
    const header = document.createElement('div'); header.className = 'card-head';
    const title = document.createElement('span'); title.className = 'card-title'; title.textContent = '校园菜单';
    const close = document.createElement('button'); close.className = 'btn close'; close.textContent = '关闭';
    close.addEventListener('click', () => { menu.hidden = true; byId('tb-more').setAttribute('aria-expanded', 'false'); });
    header.append(title, close); menu.prepend(header);
    this.calendar = new SeasonHud(byId('hud'), menu);
    menu.append(status, byId('task-tracker'));
    for (const [name, ids] of [
      ['探索与收藏', ['tb-book', 'tb-pass']],
      ['互动与联机', ['tb-emote', 'tb-act', 'tb-line']],
      ['账号与设置', ['more-login', 'tb-sound', 'more-feedback', 'more-help']],
    ] as const) {
      const group = document.createElement('section');
      const label = document.createElement('h4'); label.textContent = name;
      const buttons = document.createElement('div'); buttons.className = 'hud-menu-grid';
      buttons.append(...ids.map((id) => byId(id)));
      group.append(label, buttons); menu.append(group);
    }
    byId('toolbar').append(...['tb-journal', 'tb-bag', 'tb-tasks', 'tb-chat', 'tb-more'].map((id) => byId(id)));
    byId('tb-more').textContent = '校园菜单';
    byId('tb-more').setAttribute('aria-controls', 'more-panel');
    byId('tb-more').setAttribute('aria-expanded', 'false');
    const minimap = byId('minimap');
    const mapHead = document.createElement('div'); mapHead.className = 'hud-map-head';
    const fold = document.createElement('button'); fold.className = 'btn'; fold.textContent = '收起';
    fold.title = '展开或收起小地图'; fold.setAttribute('aria-expanded', 'true');
    fold.addEventListener('click', () => {
      const collapsed = minimap.classList.toggle('collapsed');
      fold.textContent = collapsed ? '展开' : '收起'; fold.setAttribute('aria-expanded', String(!collapsed));
    });
    mapHead.append(byId('map-btn'), fold); minimap.prepend(mapHead);
    if (matchMedia('(max-width: 600px)').matches) fold.click();
  }

  toggleHelp() {
    if (this.help.hidden) openPanel(this.help); else this.help.hidden = true;
  }
}

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
}
