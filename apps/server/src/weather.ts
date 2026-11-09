import { weatherFromWmo, type Weather } from '@cziu/shared';

/** Campus centre (常州信息职业技术大学). */
const LAT = 31.68, LON = 119.95;
const URL = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=weather_code,temperature_2m,cloud_cover&timezone=Asia%2FShanghai`;
const EVERY_MS = 30 * 60 * 1000;

/**
 * Live weather from Open-Meteo (no key), refreshed every 30 min. WEATHER=off disables it; WEATHER=rain (or any
 * kind) pins a value for testing. On failure the last value stays (initially clear).
 */
export class WeatherFeed {
  current: Weather = { kind: 'clear', intensity: 0, text: '晴' };
  /** when the last fetch succeeded (ms; 0 = never) */
  at = 0;

  constructor(private readonly onChange: (w: Weather) => void) {
    const pin = process.env.WEATHER;
    if (pin === 'off') return;
    if (pin) {
      const kinds = { rain: 63, storm: 95, snow: 73, fog: 45, cloudy: 3, clear: 0 } as Record<string, number>;
      this.current = weatherFromWmo(kinds[pin] ?? 0, 12);
      return;
    }
    void this.refresh();
    setInterval(() => void this.refresh(), EVERY_MS).unref();
  }

  private async refresh() {
    try {
      const res = await fetch(URL, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as { current?: { weather_code?: number; temperature_2m?: number; cloud_cover?: number } };
      const c = j.current;
      if (!c || typeof c.weather_code !== 'number') throw new Error('no current weather');
      const w = weatherFromWmo(c.weather_code, c.temperature_2m === undefined ? undefined : Math.round(c.temperature_2m), c.cloud_cover);
      const changed = w.kind !== this.current.kind || w.intensity !== this.current.intensity || w.temp !== this.current.temp;
      this.current = w;
      this.at = Date.now();
      console.log(`[weather] ${w.text}${w.temp !== undefined ? ` ${w.temp}°C` : ''} (WMO ${c.weather_code})`);
      if (changed) this.onChange(w);
    } catch (e) {
      console.warn(`[weather] fetch failed: ${(e as Error).message}`);
    }
  }
}
