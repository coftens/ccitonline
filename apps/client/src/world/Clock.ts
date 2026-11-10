import { campusTime, hm, type CampusTime } from '@cziu/shared';

/**
 * The campus runs on Beijing time. For testing and screenshots, ?time=20:30 shifts the clock to that time
 * today and ?speed=60 makes it run faster; __cziu.time('20:30') does the same at runtime.
 */
export class Clock {
  private offset = 0;
  /** server time − this machine's time (ms), from the welcome */
  private skew = 0;
  private speed = 1;
  private readonly start = Date.now();

  constructor() {
    const q = new URLSearchParams(location.search);
    const t = q.get('time');
    if (t && /^\d{1,2}:\d{2}$/.test(t)) this.set(t);
    const s = Number(q.get('speed'));
    if (s > 0) this.speed = s;
  }

  /** The server's clock (the welcome's `now`): campus time is shared by everyone. */
  sync(serverNow: number) {
    this.skew = serverNow - Date.now();
  }

  /** Real synchronized time, unaffected by the visual test clock. */
  serverMs(): number { return Date.now() + this.skew; }

  ms(): number {
    const real = Date.now() + this.skew;
    return this.start + (real - this.start) * this.speed + this.offset;
  }

  now(): CampusTime {
    return campusTime(this.ms());
  }

  /** Back to real campus time. */
  live() {
    this.offset = 0;
    this.speed = 1;
  }

  /** Jump to HH:MM of the current (Beijing) day. */
  set(hhmm: string, speed?: number) {
    this.offset = 0;
    const cur = campusTime(this.ms()).sec;
    this.offset = (hm(hhmm) - cur) * 1000;
    if (speed) this.speed = speed;
  }
}
