import type { Season } from '@cziu/shared';
import { assetBytes } from '../net/staticAssets';

export const MUSIC_TRACKS = [
  { id: 'spring-morning', name: '春日田园', title: 'Spring Morning', author: 'Spaceyyy' },
  { id: 'morning-brew', name: '清晨咖啡', title: 'Morning Brew', author: 'Spaceyyy' },
  { id: 'apple-cider', name: '秋日收获', title: 'Apple Cider', author: 'Zane Little' },
  { id: 'pumpkin-patch', name: '南瓜小径', title: 'Pumpkin Patch', author: 'Spaceyyy' },
  { id: 'snowy-village', name: '冬日小镇', title: 'Snowy Village', author: 'Spaceyyy' },
  { id: 'cozy-tavern', name: '午后茶歇', title: 'Cozy Tavern', author: 'Spaceyyy' },
  { id: 'hush-hamlet', name: '宁静夜晚', title: 'Hush Hamlet', author: 'Zane Little' },
  { id: 'late-night-study', name: '深夜自习', title: 'Late Night Study', author: 'Spaceyyy' },
] as const;

export type MusicId = typeof MUSIC_TRACKS[number]['id'];
export type MusicChoice = 'auto' | MusicId;
type Mood = { season: Season; dark: number; rain: number };
type Deck = {
  audio: HTMLAudioElement; source: MediaElementAudioSourceNode; gain: GainNode;
  objectUrl: string | null; primed: boolean; priming: Promise<void> | null;
};
const SEASONS: Record<Season, MusicId[]> = {
  spring: ['spring-morning', 'morning-brew', 'cozy-tavern'],
  summer: ['morning-brew', 'spring-morning', 'cozy-tavern'],
  autumn: ['apple-cider', 'pumpkin-patch', 'cozy-tavern'],
  winter: ['snowy-village', 'cozy-tavern', 'morning-brew'],
};
let silence: string | undefined;
function silentAudioUrl(): string {
  if (silence) return silence;
  const bytes = new Uint8Array(844), view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => [...value].forEach((c, i) => { bytes[offset + i] = c.charCodeAt(0); });
  text(0, 'RIFF'); view.setUint32(4, 836, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 8000, true); view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true); view.setUint16(34, 8, true); text(36, 'data'); view.setUint32(40, 800, true); bytes.fill(128, 44);
  return silence = 'data:audio/wav;base64,' + btoa(String.fromCharCode(...bytes));
}

export function musicChoice(value: unknown): MusicChoice {
  return MUSIC_TRACKS.some(t => t.id === value) ? value as MusicId : 'auto';
}

/** Two reusable players download only selected tracks and fade without decoding the whole playlist. */
export class CampusMusic {
  private readonly decks: Deck[];
  private active = -1;
  private track: MusicId | null = null;
  private enabled = false;
  private choice: MusicChoice = 'auto';
  private mood: Mood = { season: 'spring', dark: 0, rain: 0 };
  private group = '';
  private offset = 0;
  private fadeTimer = 0;
  private generation = 0;
  private previous = -1;
  private playRequest: { generation: number; index: number } | null = null;
  private readonly downloads = new Map<MusicId, Promise<ArrayBuffer>>();
  private status: 'paused' | 'loading' | 'playing' | 'error' = 'paused';

  constructor(private readonly ctx: AudioContext, bus: AudioNode, private readonly changed: () => void) {
    this.decks = [0, 1].map(index => {
      const audio = new Audio(); audio.preload = 'none'; audio.setAttribute('playsinline', '');
      const source = ctx.createMediaElementSource(audio), gain = ctx.createGain();
      gain.gain.value = 0; source.connect(gain).connect(bus);
      const deck: Deck = { audio, source, gain, objectUrl: null, primed: false, priming: null };
      audio.addEventListener('playing', () => { if (deck.objectUrl && this.active === index && this.enabled) { this.status = 'playing'; this.changed(); } });
      audio.addEventListener('error', () => { if (deck.objectUrl && this.active === index && this.enabled) { this.status = 'error'; this.changed(); } });
      audio.addEventListener('ended', () => { if (deck.objectUrl && this.enabled && this.active === index && this.choice === 'auto') this.next(); });
      return deck;
    });
  }

  /** Called synchronously in each real gesture: Safari unlocks each media element separately. */
  unlock() {
    for (const deck of this.decks) {
      if (deck.primed || deck.priming || deck.objectUrl) continue;
      deck.audio.src = silentAudioUrl(); deck.audio.loop = false;
      deck.priming = deck.audio.play().then(() => { deck.primed = true; }).catch(() => undefined).finally(() => {
        // Track installation always waits for this promise, so these are still the silent bytes.
        deck.audio.pause(); deck.audio.removeAttribute('src'); deck.audio.load(); deck.priming = null;
      });
    }
    if (this.enabled && this.active >= 0) {
      const deck = this.decks[this.active];
      if (deck.objectUrl && deck.audio.paused) void this.play(this.active);
    }
  }

  select(choice: MusicChoice) {
    this.choice = choice; this.group = ''; this.offset = 0;
    if (this.active >= 0 && !this.decks[this.active].priming) this.decks[this.active].audio.loop = choice !== 'auto';
    this.sync();
  }

  update(mood: Mood) { this.mood = mood; this.sync(); }

  setEnabled(enabled: boolean) {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) {
      this.generation++; clearTimeout(this.fadeTimer);
      this.decks.forEach(d => { if (!d.priming) d.audio.pause(); });
      this.status = 'paused'; this.changed();
    } else {
      const generation = this.generation;
      this.sync();
      if (generation === this.generation && this.active >= 0) void this.play(this.active);
    }
  }

  next(): MusicChoice {
    if (this.choice === 'auto') { this.offset++; this.sync(); }
    else {
      const i = MUSIC_TRACKS.findIndex(t => t.id === this.choice);
      this.select(MUSIC_TRACKS[(i + 1) % MUSIC_TRACKS.length].id);
    }
    return this.choice;
  }

  inspect() {
    const d = this.decks[this.active];
    return { choice: this.choice, track: this.track, status: this.status, playing: !!d?.objectUrl && !d.audio.paused,
      currentTime: d?.audio.currentTime ?? 0, duration: d && Number.isFinite(d.audio.duration) ? d.audio.duration : 0 };
  }

  private pool(): [string, MusicId[]] {
    if (this.choice !== 'auto') return [this.choice, [this.choice]];
    if (this.mood.dark > .55) return ['night', ['hush-hamlet', 'late-night-study']];
    if (this.mood.rain > .1) return ['rain', ['cozy-tavern', 'hush-hamlet']];
    return [this.mood.season, SEASONS[this.mood.season]];
  }

  private sync() {
    const [group, pool] = this.pool();
    if (group !== this.group) { this.group = group; this.offset = 0; }
    const track = pool[this.offset % pool.length];
    if (track === this.track) return;
    if (!this.enabled) return;
    this.switchTo(track);
  }

  private switchTo(track: MusicId) {
    clearTimeout(this.fadeTimer);
    const old = this.active, next = old === 0 ? 1 : 0, deck = this.decks[next];
    if (!deck.priming) { deck.audio.pause(); deck.audio.removeAttribute('src'); deck.audio.load(); }
    if (deck.objectUrl) URL.revokeObjectURL(deck.objectUrl);
    deck.objectUrl = null;
    this.active = next; this.previous = old; this.track = track; this.generation++;
    deck.gain.gain.cancelScheduledValues(this.ctx.currentTime); deck.gain.gain.value = 0;
    this.status = 'loading'; this.changed();
    void this.play(next);
  }

  private async play(index: number) {
    const deck = this.decks[index], generation = this.generation;
    if (this.playRequest?.generation === generation && this.playRequest.index === index) return;
    const request = { generation, index }; this.playRequest = request;
    try {
      if (!deck.objectUrl) {
        const track = this.track!;
        let download = this.downloads.get(track);
        if (!download) {
          download = assetBytes(`${import.meta.env.BASE_URL}music/${track}.mp3`).finally(() => { this.downloads.delete(track); });
          this.downloads.set(track, download);
        }
        const bytes = await download;
        if (generation !== this.generation || !this.enabled) return;
        while (deck.priming) await deck.priming;
        if (generation !== this.generation || !this.enabled) return;
        deck.objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
        deck.audio.src = deck.objectUrl;
      }
      deck.audio.loop = this.choice !== 'auto';
      const source = deck.objectUrl;
      await deck.audio.play();
      if (generation !== this.generation || !this.enabled) {
        if (deck.objectUrl === source && (this.active !== index || !this.enabled)) deck.audio.pause();
        return;
      }
      deck.primed = true;
      const t = this.ctx.currentTime;
      deck.gain.gain.cancelScheduledValues(t); deck.gain.gain.setValueAtTime(deck.gain.gain.value, t);
      deck.gain.gain.linearRampToValueAtTime(1, t + .7);
      const old = this.previous;
      if (old >= 0) {
        const previous = this.decks[old];
        if (previous.priming) { this.previous = -1; return; }
        previous.gain.gain.cancelScheduledValues(t); previous.gain.gain.setValueAtTime(previous.gain.gain.value, t);
        previous.gain.gain.linearRampToValueAtTime(0, t + .7);
        this.fadeTimer = window.setTimeout(() => {
          if (generation !== this.generation || this.active !== index) return;
          previous.audio.pause(); previous.audio.removeAttribute('src'); previous.audio.load();
          if (previous.objectUrl) URL.revokeObjectURL(previous.objectUrl);
          previous.objectUrl = null;
          if (this.previous === old) this.previous = -1;
        }, 800);
      }
    } catch {
      if (generation !== this.generation || !this.enabled) return;
      this.status = 'error'; this.changed();
    } finally { if (this.playRequest === request) this.playRequest = null; }
  }
}
