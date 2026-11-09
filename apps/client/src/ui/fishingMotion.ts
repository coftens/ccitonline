import { advanceFishingFight, type FishingSession } from '@cziu/shared';

/** Display only: immediate hold/release feedback, bounded prediction, authoritative catch/escape. */
export class FishingMotion {
  private state: FishingSession | null = null;
  private received = 0;
  private updated = 0;
  private pendingAt = 0;
  private pendingSeq = 0;
  private intended = false;
  private correction = { progress: 0, tension: 0, at: 0 };

  receive(session: FishingSession | null, now: number) {
    if (!session || session.id !== this.state?.id || session.phase !== 'fighting' || this.state.phase !== 'fighting') {
      this.state = session ? { ...session } : null; this.received = this.updated = now;
      this.pendingSeq = 0; this.intended = session?.reeling ?? false;
      this.correction = { progress: 0, tension: 0, at: now }; return;
    }
    const before = this.sample(now)!;
    this.received = now;
    if (session.inputSeq !== undefined && session.inputSeq < this.pendingSeq && now - this.pendingAt < 750) return;
    this.state = { ...session, reeling: this.pendingSeq ? this.intended : session.reeling };
    this.updated = now;
    if ((session.inputSeq ?? 0) >= this.pendingSeq) this.pendingSeq = 0;
    this.correction = { progress: before.progress - session.progress, tension: before.tension - session.tension, at: now };
  }

  setReeling(on: boolean, seq: number, now: number) {
    const view = this.sample(now);
    if (!view || view.phase !== 'fighting') return;
    this.state = { ...view, reeling: on }; this.updated = now;
    this.pendingAt = now; this.pendingSeq = seq; this.intended = on;
    this.correction = { progress: 0, tension: 0, at: now };
  }

  sample(now: number): FishingSession | null {
    const s = this.state;
    if (!s || s.phase !== 'fighting') return s;
    const end = Math.min(now, this.received + 500, this.pendingSeq ? this.pendingAt + 750 : Infinity);
    if (end > this.updated && s.sampleAt !== undefined && Number.isFinite(s.difficulty) && s.difficulty! > 0) {
      this.state = advanceFishingFight(s, s.sampleAt, s.sampleAt + end - this.updated, s.difficulty!);
      this.updated = end;
    }
    const corrected = { ...this.state! }, fade = Math.max(0, 1 - (now - this.correction.at) / 100);
    // Pending network state must never turn a visual estimate into a reward or game-over.
    corrected.progress = Math.max(.001, Math.min(.99, corrected.progress + this.correction.progress * fade));
    corrected.tension = Math.max(.02, Math.min(.99, corrected.tension + this.correction.tension * fade));
    return corrected;
  }
}
