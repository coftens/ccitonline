import { BELLS, WEEKDAY_NAMES, fmtHM, periodAt, regimeFor, type CampusTime } from '@cziu/shared';
import { byId } from '../hud';

/**
 * 作息条: the clock, today's period and a 24-hour strip of the regime, like Prison Architect's regime bar.
 * Click it for the full day's schedule.
 */
export class RegimeBar {
  private readonly el = byId('regime');
  private readonly now = byId('regime-now');
  private readonly strip = byId('regime-strip');
  private readonly mark = byId('regime-mark');
  private readonly list = byId('regime-list');
  private weekend: boolean | null = null;
  private lastMin = -1;

  constructor() {
    this.el.hidden = false;
    this.el.addEventListener('click', () => (this.list.hidden = !this.list.hidden));
  }

  private lastExtra = '';

  update(t: CampusTime, extra = '') {
    const min = Math.floor(t.sec / 60);
    if (min === this.lastMin && extra === this.lastExtra) return;
    this.lastMin = min;
    this.lastExtra = extra;
    if (t.weekend !== this.weekend) this.build(t);
    const p = periodAt(t);
    const bell = BELLS.findIndex(([a, b]) => t.sec >= a && t.sec < b);
    const what = !t.weekend && p.key === 'class' ? (bell >= 0 ? `第${bell + 1}节` : '课间') : p.name;
    this.now.innerHTML = `<span class="dim">${WEEKDAY_NAMES[t.weekday]}</span> <b>${fmtHM(t.sec)}</b> <span class="period" style="--c:${p.color}">${what}</span>${extra}`;
    this.now.title = p.hint;
    this.mark.style.left = `${(t.sec / 864).toFixed(2)}%`;
    // the small-hours night is listed as the evening's lights-out row
    const r = regimeFor(t);
    const cur = p.from === 0 ? r[r.length - 1].from : p.from;
    for (const row of this.list.children) row.classList.toggle('cur', (row as HTMLElement).dataset.from === String(cur));
  }

  private build(t: CampusTime) {
    this.weekend = t.weekend;
    const r = regimeFor(t);
    this.strip.replaceChildren(...r.map((p) => {
      const d = document.createElement('div');
      d.style.width = `${((p.to - p.from) / 864).toFixed(3)}%`;
      d.style.background = p.color;
      d.title = `${fmtHM(p.from)}–${fmtHM(p.to)} ${p.name}`;
      return d;
    }));
    this.strip.append(this.mark);
    this.list.replaceChildren(...r.filter((p) => p.from > 0 || p.key !== 'night').map((p) => {
      const row = document.createElement('div');
      row.className = 'row';
      row.dataset.from = String(p.from);
      row.innerHTML = `<span class="sw" style="background:${p.color}"></span><b>${fmtHM(p.from)}–${fmtHM(p.to === 86400 ? 0 : p.to)}</b> ${p.name}<span class="dim">　${p.hint}</span>`;
      return row;
    }));
  }
}
