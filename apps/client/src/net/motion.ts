import { RIDE_POSE, unpackState } from '@cziu/shared';

export interface MotionSample { at: number; x: number; y: number; state: number }

const sideways = (dir: number) => dir === 1 || dir === 2;

/**
 * A ridden bicycle turns where it turned instead of cutting the corner. Between two ticks whose headings cross
 * (one along x, the other along y), go along the old heading to the corner, turn there, then go along the new
 * one; a straight line would slide the bike and its rear rider sideways while the sprite still faced the old way.
 */
function rideCorner(a: MotionSample, b: MotionSample, t: number, at: number): MotionSample | null {
  const sa = unpackState(a.state), sb = unpackState(b.state);
  if (sa.pose !== RIDE_POSE || sb.pose !== RIDE_POSE || sideways(sa.dir) === sideways(sb.dir)) return null;
  const corner = sideways(sa.dir) ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
  const first = Math.hypot(corner.x - a.x, corner.y - a.y), second = Math.hypot(b.x - corner.x, b.y - corner.y);
  if (first + second < 1e-6) return null;
  const d = t * (first + second);
  if (d <= first) { const k = first ? d / first : 0; return { at, x: a.x + (corner.x - a.x) * k, y: a.y + (corner.y - a.y) * k, state: a.state }; }
  const k = second ? (d - first) / second : 1;
  return { at, x: corner.x + (b.x - corner.x) * k, y: corner.y + (b.y - corner.y) * k, state: b.state };
}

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

/** Keep server tick spacing when the network delivers several snapshots in one burst. */
export class SnapshotClock {
  private raw: number | null = null;
  private tick = 0;
  private offset = Infinity;
  private jitter = 0;
  delay = 150;
  shift = 0;
  private renderedAt = -Infinity;
  private calledAt = -Infinity;

  /**
   * The scene time to draw. It never rewinds, and when the jitter buffer grows or shrinks it runs between 0.75x and
   * 1.25x real time until it is back on schedule: jumping straight there made remote players (and a bicycle seen
   * from its rear seat) stop dead or lurch forward. A gap of half a second or more, e.g. a hidden tab, is joined at once.
   */
  renderAt(now: number): number {
    const target = now - this.delay, elapsed = Math.max(0, now - this.calledAt);
    this.calledAt = now;
    if (!Number.isFinite(this.renderedAt) || Math.abs(target - this.renderedAt) > 500) this.renderedAt = Math.max(this.renderedAt, target);
    else this.renderedAt += Math.min(elapsed * 1.25, Math.max(elapsed * .75, target - this.renderedAt));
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
    // just after a bicycle turned the last step is a corner, not a heading to keep going along
    if (unpackState(latest.state).pose === RIDE_POSE && (latest.state & 3) !== (previous.state & 3)) return latest;
    const vx = (latest.x - previous.x) / dt, vy = (latest.y - previous.y) / dt;
    // Teleports and corrupt samples must never become runaway predictions.
    if (Math.hypot(vx, vy) > .3) return latest;
    return { ...latest, x: latest.x + vx * ahead, y: latest.y + vy * ahead };
  }
  for (let i = samples.length - 1; i > 0; i--) {
    const a = samples[i - 1], b = samples[i];
    if (a.at > at) continue;
    const t = Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at)));
    return rideCorner(a, b, t, at) ?? { at, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, state: t < .5 ? a.state : b.state };
  }
  return latest;
}
