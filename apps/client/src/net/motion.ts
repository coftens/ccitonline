import { bikePassengerAt } from '@cziu/shared';

export interface MotionSample { at: number; x: number; y: number; state: number }

/** Limit a late packet's correction to a plausible frame step; large teleports remain immediate. */
export class VisualMotion {
  private point: { x: number; y: number } | null = null;
  private at = 0;
  reset() { this.point = null; }
  follow(sample: MotionSample, now: number, pixelsPerMetre: number): MotionSample {
    const dt = Math.max(0, Math.min(100, now - this.at)) / 1000;
    const dx = sample.x - (this.point?.x ?? sample.x), dy = sample.y - (this.point?.y ?? sample.y);
    const distance = Math.hypot(dx, dy), maximum = 12 * pixelsPerMetre * dt;
    const scale = !this.point || distance > 12 * pixelsPerMetre || distance <= maximum ? 1 : maximum / distance;
    this.point = { x: (this.point?.x ?? sample.x) + dx * scale, y: (this.point?.y ?? sample.y) + dy * scale };
    this.at = now; return { ...sample, ...this.point };
  }
}

/** Ease the rear-seat offset when the bicycle turns, rather than moving the camera two metres at once. */
export class RearSeatMotion {
  private offset: { x: number; y: number } | null = null;
  private at = 0;

  reset() { this.offset = null; }

  follow(driver: { x: number; y: number; state: number }, now: number) {
    const target = bikePassengerAt(0, 0, driver.state);
    if (!this.offset) this.offset = target;
    else {
      const blend = 1 - Math.exp(-Math.min(100, Math.max(0, now - this.at)) / 200);
      this.offset.x += (target.x - this.offset.x) * blend;
      this.offset.y += (target.y - this.offset.y) * blend;
    }
    this.at = now;
    return { x: driver.x + this.offset.x, y: driver.y + this.offset.y, state: driver.state };
  }
}

/** Keep server tick spacing when the network delivers several snapshots in one burst. */
export class SnapshotClock {
  private raw: number | null = null;
  private tick = 0;
  private offset = Infinity;
  private jitter = 0;
  delay = 150;
  shift = 0;
  private renderedAt = -Infinity;

  /** Increasing the jitter buffer may pause briefly, but must not rewind the scene. */
  renderAt(now: number): number {
    this.renderedAt = Math.max(this.renderedAt, now - this.delay);
    return this.renderedAt;
  }

  push(raw: number, received: number): number | null {
    this.shift = 0;
    if (this.raw === null) this.tick = raw;
    else {
      const step = (raw - this.raw) | 0; // unwrap the protocol's uint32 millisecond clock
      if (step <= 0) return null;
      this.tick += step;
    }
    this.raw = raw;
    const transit = received - this.tick;
    const previousOffset = this.offset;
    this.offset = Math.min(this.offset, transit);
    if (Number.isFinite(previousOffset)) this.shift = this.offset - previousOffset;
    this.jitter = this.jitter * .9 + Math.max(0, transit - this.offset) * .1;
    this.delay = Math.min(400, Math.max(150, 150 + this.jitter * 2));
    return this.tick + this.offset;
  }
}

/** Interpolate ticks and bridge a short missing tick, then stop predicting. */
export function sampleMotion(samples: readonly MotionSample[], at: number): MotionSample {
  const latest = samples[samples.length - 1];
  if (samples.length === 1 || at <= samples[0].at) return samples[0];
  if (at >= latest.at) {
    const previous = samples[samples.length - 2], dt = latest.at - previous.at;
    const ahead = Math.min(150, at - latest.at);
    if (!(latest.state & 4) || dt <= 0) return latest;
    const vx = (latest.x - previous.x) / dt, vy = (latest.y - previous.y) / dt;
    // Teleports and corrupt samples must never become runaway predictions.
    if (Math.hypot(vx, vy) > .3) return latest;
    return { ...latest, x: latest.x + vx * ahead, y: latest.y + vy * ahead };
  }
  for (let i = samples.length - 1; i > 0; i--) {
    const a = samples[i - 1], b = samples[i];
    if (a.at > at) continue;
    const t = Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at)));
    return { at, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, state: t < .5 ? a.state : b.state };
  }
  return latest;
}
