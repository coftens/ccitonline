export type DelayCause = 'network' | 'server' | 'driver' | 'device' | 'unknown';
export interface LatencyStats {
  rttMs: number | null;
  jitterMs: number;
  loopLagMs: number | null;
  tickMs: number | null;
  driverAgeMs: number;
  driverMoving: boolean;
  fps: number | null;
  framePauseMs: number;
  cause: DelayCause | null;
}

/** Application round trips reach the actual game server, unlike CDN-level WebSocket pong. */
export class LatencyMonitor {
  private pending = new Map<number, number>();
  private next = 0;
  private replies: { at: number; rtt: number; lag: number; tick: number; driverAge: number; moving: boolean }[] = [];
  private frames = 0;
  private frameAt = 0;
  private pause = 0;
  private fps: number | null = null;
  private framePause = 0;
  private slowFrames = 0;

  probe(now: number): number | null {
    for (const [seq, sent] of this.pending) if (now - sent > 10000) this.pending.delete(seq);
    if (now < this.next) return null;
    this.next = now + 2000;
    const seq = Math.floor(now * 1000);
    this.pending.set(seq, now); return seq;
  }

  reply(seq: number, now: number, lag: number, tick: number, driverAge = 0, moving = false): boolean {
    const sent = this.pending.get(seq);
    if (sent === undefined || ![now, lag, tick, driverAge].every(Number.isFinite)) return false;
    this.pending.delete(seq);
    this.replies.push({ at: now, rtt: Math.max(0, now - sent), lag: Math.max(0, lag), tick: Math.max(0, tick), driverAge: Math.max(0, driverAge), moving });
    if (this.replies.length > 5) this.replies.shift();
    return true;
  }

  frame(now: number, delta: number) {
    if (!this.frameAt) this.frameAt = now;
    this.frames++; this.pause = Math.max(this.pause, delta);
    const elapsed = now - this.frameAt;
    if (elapsed < 1000) return;
    this.fps = Math.round(this.frames * 1000 / elapsed); this.framePause = this.pause;
    this.slowFrames = this.fps < 25 || this.pause > 400 ? this.slowFrames + 1 : 0;
    this.frames = 0; this.pause = 0; this.frameAt = now;
  }

  unfocused(now: number) {
    this.frames = 0; this.pause = 0; this.frameAt = now; this.fps = null; this.slowFrames = 0; this.framePause = 0;
  }

  stats(now: number): LatencyStats {
    const recent = this.replies.filter(r => now - r.at < 8000).slice(-3), last = recent.at(-1);
    const rtts = recent.map(r => r.rtt).sort((a, b) => a - b);
    const rtt = rtts.length ? rtts[Math.floor(rtts.length / 2)] : null;
    const jitter = rtts.length ? rtts.at(-1)! - rtts[0] : 0;
    let cause: DelayCause | null = null;
    const ready = recent.length === 3;
    if (this.slowFrames >= 3) cause = 'device';
    else if (ready && recent.filter(r => r.lag >= 80 || r.tick >= 40).length >= 2) cause = 'server';
    else if (ready && recent.filter(r => r.moving && r.driverAge > 700).length >= 2) {
      cause = recent.every(r => r.lag < 50 && r.tick < 20) ? 'driver' : 'unknown';
    }
    else if (ready && (recent.every(r => r.rtt > 500) || jitter > 350)) {
      cause = recent.every(r => r.lag < 50 && r.tick < 20) ? 'network' : 'unknown';
    } else if (this.replies.length && (!last || now - last.at > 5000)) cause = 'unknown';
    return { rttMs: rtt === null ? null : Math.round(rtt), jitterMs: Math.round(jitter), loopLagMs: last?.lag ?? null,
      tickMs: last?.tick ?? null, driverAgeMs: last?.driverAge ?? 0, driverMoving: last?.moving ?? false,
      fps: this.fps, framePauseMs: this.framePause, cause };
  }
}
