import { HUNGER, farmCalendar, fmtHM, WEEKDAY_NAMES, WEATHER_TEXT, type CampusTime, type Weather } from '@cziu/shared';
import './SeasonHud.css';
import { assetBackground } from '../net/staticAssets';

/** Original pixel clock, weather/season stamps and money board; no change to campus time or farming rules. */
export class SeasonHud {
  readonly root = document.createElement('aside');
  private readonly icon = document.createElement('span');
  private readonly weather = document.createElement('span');
  private readonly hand = document.createElement('span');
  private readonly date = document.createElement('span');
  private readonly clock = document.createElement('time');
  private readonly coins = document.createElement('span');
  private readonly hunger = document.createElement('span');
  private readonly hungerFill = document.createElement('i');
  private readonly hungerValue = document.createElement('span');
  private readonly detail = document.createElement('div');
  private signature = '';

  constructor(hud: HTMLElement, menu: HTMLElement) {
    this.root.id = 'season-hud';
    const art = (element: HTMLElement, name: string) => assetBackground(element, `${import.meta.env.BASE_URL}assets/farming/stardew/${name}.png`);
    art(this.root, 'clock-face');
    this.root.setAttribute('aria-label', '校园时钟与农事历');
    this.icon.className = 'season-hud-icon';
    art(this.icon, 'season-stamps');
    this.icon.setAttribute('aria-hidden', 'true');
    this.weather.className = 'season-hud-weather';
    art(this.weather, 'weather-stamps');
    this.weather.setAttribute('aria-hidden', 'true');
    this.hand.className = 'season-hud-hand';
    art(this.hand, 'clock-hand');
    this.hand.setAttribute('aria-hidden', 'true');
    this.date.className = 'season-hud-date';
    this.clock.className = 'season-hud-clock';
    this.coins.className = 'season-hud-coins';
    this.hunger.className = 'season-hud-hunger';
    this.hunger.setAttribute('role', 'meter');
    this.hunger.setAttribute('aria-label', '饱腹度');
    this.hunger.setAttribute('aria-valuemin', '0');
    this.hunger.setAttribute('aria-valuemax', String(HUNGER.max));
    this.hungerValue.className = 'season-hud-hunger-value';
    this.hunger.append(this.hungerFill, this.hungerValue);
    this.root.append(this.hand, this.date, this.weather, this.icon, this.clock, this.coins, this.hunger);
    this.detail.className = 'hud-almanac-detail';
    hud.append(this.root);
    menu.append(this.detail);
  }

  update(serverNow: number, campus: CampusTime, coins: number | null, weather: Weather['kind'], farming: boolean, hunger: number | null = null) {
    const cal = farmCalendar(serverNow), clock = fmtHM(campus.sec);
    const sky = farming ? cal.weather === 'sun' ? 'clear' : cal.weather : weather;
    const fullness = hunger === null ? null : Math.round(Math.max(0, Math.min(HUNGER.max, hunger)));
    const signature = `${cal.dayIndex}:${clock}:${coins}:${sky}:${fullness}`;
    if (signature === this.signature) return;
    this.signature = signature;
    this.root.dataset.season = cal.season;
    this.root.dataset.weather = sky;
    this.date.textContent = `${WEEKDAY_NAMES[campus.weekday]} ${cal.day}日`;
    const hour = Math.floor(campus.sec / 3600), minute = Math.floor(campus.sec / 60) % 60;
    this.clock.textContent = `${hour < 12 ? '上午' : '下午'}${hour % 12 || 12}:${String(minute).padStart(2, '0')}`;
    this.clock.dateTime = clock;
    this.coins.textContent = coins === null ? '币 —' : `币 ${coins}`;
    this.hunger.hidden = fullness === null;
    if (fullness === null) this.hunger.removeAttribute('aria-valuenow');
    else this.hunger.setAttribute('aria-valuenow', String(fullness));
    this.hunger.classList.toggle('low', fullness !== null && fullness < HUNGER.warn);
    this.hungerFill.style.width = `${fullness ?? 0}%`;
    this.hungerValue.textContent = `饱腹 ${fullness ?? '—'}`;
    this.hunger.title = `饱腹度 ${fullness ?? '—'} / ${HUNGER.max}`;
    this.coins.classList.toggle('long', String(coins ?? '').length > 10);
    // Campus continues overnight: one full 24-hour cycle sweeps the visible half dial from 06:00.
    this.hand.style.transform = `rotate(${180 + ((campus.sec + 18 * 3600) % 86400) / 86400 * 180}deg)`;
    this.root.title = `农事历 · 第${cal.year}年 ${cal.seasonName}季第${cal.day}日 / ${cal.daysPerSeason}日\n校园时间 ${clock} · ${WEATHER_TEXT[sky]} · 校园币 ${coins ?? '游客'}`;
    this.root.setAttribute('aria-label', `农事历，${cal.seasonName}季第${cal.day}日，校园时间${clock}，${WEATHER_TEXT[sky]}，校园币${coins ?? '游客'}${fullness === null ? '' : `，饱腹度${fullness}`}`);
    this.detail.textContent = `农事历 · 第${cal.year}年 ${cal.seasonName}季 ${cal.day}/${cal.daysPerSeason}日`;
  }
}
