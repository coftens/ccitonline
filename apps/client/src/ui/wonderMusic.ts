/**
 * 《第八节课》's music: quiet, curious tracks while you explore (a different one as the chapters go on), and real horror
 * only when it is called for — something hunting you, a first-person room, the other world — and only for players who
 * want it (恐怖音乐 on / off, kept in this browser). Tracks cross-fade. Files: public/music/wonder-*.mp3 (CC0, see
 * public/music/CREDITS.txt).
 *
 * 「我害怕」: a song of the player's own to drown it all out, from public/music/brave.mp3 (not shipped; whoever runs the
 * game puts a file they may use there). Pressing again stops it.
 */
const BASE = `${import.meta.env.BASE_URL}music/`;
const HORROR_KEY = 'cziu.wonder.horror';
/** the calm track by chapter (序 … 七) */
const CALM = ['wonder-explore', 'wonder-explore', 'wonder-mystery', 'wonder-explore', 'wonder-night', 'wonder-mystery', 'wonder-night', 'wonder-night'];
const HORROR = { chase: 'wonder-chase', room: 'wonder-other', other: 'wonder-dread' } as const;
const FADE_S = 1.6;
/** under the dialogue's typewriter and the stings */
const LEVEL = 0.55;

export interface MusicMood {
  ch: number;
  /** something hunting the player is close, or the story says it is a chase */
  chase: boolean;
  /** inside a first-person room (the cold store, 404, the mirror) */
  room: boolean;
  /** the other world (里世界) */
  other: boolean;
}

const read = (k: string, d: boolean) => { try { const v = localStorage.getItem(k); return v === null ? d : v === '1'; } catch { return d; } };
const write = (k: string, v: boolean) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* private mode */ } };

export class WonderMusic {
  private readonly tracks = new Map<string, { el: HTMLAudioElement; gain: number }>();
  private want: string | null = null;
  private last = performance.now();
  horror = read(HORROR_KEY, true);
  private brave: HTMLAudioElement | null = null;
  braveOn = false;
  onChange: () => void = () => {};

  setHorror(on: boolean) { this.horror = on; write(HORROR_KEY, on); this.onChange(); }

  /** which track fits now (null: none) */
  pick(m: MusicMood | null): string | null {
    if (!m) return null;
    if (this.horror) {
      if (m.chase) return HORROR.chase;
      if (m.other) return HORROR.other;
      if (m.room) return HORROR.room;
    }
    return CALM[Math.max(0, Math.min(CALM.length - 1, m.ch))];
  }

  /** every frame: fade toward the track that fits; `volume` is the player's music volume (0..1) */
  update(m: MusicMood | null, volume: number) {
    const now = performance.now(), dt = Math.min(.25, (now - this.last) / 1000); this.last = now;
    this.want = this.braveOn ? null : this.pick(m);
    if (this.want && !this.tracks.has(this.want)) {
      const el = new Audio(`${BASE}${this.want}.mp3`); el.loop = true; el.preload = 'auto'; el.volume = 0;
      this.tracks.set(this.want, { el, gain: 0 });
    }
    for (const [id, t] of this.tracks) {
      const target = id === this.want ? 1 : 0;
      t.gain += Math.sign(target - t.gain) * Math.min(Math.abs(target - t.gain), dt / FADE_S);
      t.el.volume = Math.max(0, Math.min(1, t.gain * LEVEL * volume));
      if (t.gain > 0 && t.el.paused) void t.el.play().catch(() => undefined);
      if (t.gain <= 0 && !t.el.paused) t.el.pause();
    }
    if (this.brave) this.brave.volume = Math.max(0, Math.min(1, volume * .9));
  }

  /** 「我害怕」: play the brave song (true) or stop it (false); resolves to whether it is playing */
  async scared(on: boolean): Promise<'playing' | 'stopped' | 'missing'> {
    if (!on) { this.brave?.pause(); if (this.brave) this.brave.currentTime = 0; this.braveOn = false; this.onChange(); return 'stopped'; }
    this.brave ??= new Audio(`${BASE}brave.mp3`);
    this.brave.onended = () => { this.braveOn = false; this.onChange(); };
    try { await this.brave.play(); this.braveOn = true; this.onChange(); return 'playing'; }
    catch { this.braveOn = false; this.onChange(); return 'missing'; }
  }

  stop() {
    for (const t of this.tracks.values()) { t.el.pause(); t.gain = 0; }
    this.want = null;
    void this.scared(false);
  }

  inspect() { return { want: this.want, horror: this.horror, brave: this.braveOn, playing: [...this.tracks].filter(([, t]) => !t.el.paused).map(([id, t]) => `${id}:${t.gain.toFixed(2)}`) }; }
}
