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
type Deck = { audio: HTMLAudioElement; source: MediaElementAudioSourceNode; gain: GainNode; objectUrl: string | null };
const SEASONS: Record<Season, MusicId[]> = {
  spring: ['spring-morning', 'morning-brew', 'cozy-tavern'],
  summer: ['morning-brew', 'spring-morning', 'cozy-tavern'],
  autumn: ['apple-cider', 'pumpkin-patch', 'cozy-tavern'],
  winter: ['snowy-village', 'cozy-tavern', 'morning-brew'],
};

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
  private status: 'paused' | 'loading' | 'playing' | 'error' = 'paused';

  constructor(private readonly ctx: AudioContext, bus: AudioNode, private readonly changed: () => void) {
    this.decks = [0, 1].map(index => {
      const audio = new Audio(); audio.preload = 'none';
      const source = ctx.createMediaElementSource(audio), gain = ctx.createGain();
      gain.gain.value = 0; source.connect(gain).connect(bus);
      audio.addEventListener('playing', () => { if (this.active === index && this.enabled) { this.status = 'playing'; this.changed(); } });
      audio.addEventListener('error', () => { if (this.active === index) { this.status = 'error'; this.changed(); } });
      audio.addEventListener('ended', () => { if (this.active === index && this.choice === 'auto') this.next(); });
      return { audio, source, gain, objectUrl: null };
    });
  }

  select(choice: MusicChoice) {
    this.choice = choice; this.group = ''; this.offset = 0;
    if (this.active >= 0) this.decks[this.active].audio.loop = choice !== 'auto';
    this.sync();
  }

  update(mood: Mood) { this.mood = mood; this.sync(); }

  setEnabled(enabled: boolean) {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) {
      this.generation++; clearTimeout(this.fadeTimer);
      this.decks.forEach(d => d.audio.pause());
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
    return { choice: this.choice, track: this.track, status: this.status, playing: !!d && !d.audio.paused,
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
    deck.audio.pause();
    deck.audio.removeAttribute('src'); deck.audio.load();
    if (deck.objectUrl) URL.revokeObjectURL(deck.objectUrl);
    deck.objectUrl = null;
    this.active = next; this.track = track; this.generation++;
    deck.gain.gain.cancelScheduledValues(this.ctx.currentTime); deck.gain.gain.value = 0;
    deck.audio.loop = this.choice !== 'auto';
    this.status = 'loading'; this.changed();
    void this.play(next, old);
  }

  private async play(index: number, old = -1) {
    const deck = this.decks[index], generation = this.generation;
    try {
      if (!deck.audio.getAttribute('src')) {
        const bytes = await assetBytes(`${import.meta.env.BASE_URL}music/${this.track}.mp3`);
        if (generation !== this.generation || !this.enabled) return;
        // A simultaneous resume may already have installed the same selected track.
        if (!deck.objectUrl) deck.objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
        deck.audio.src = deck.objectUrl;
      }
      await deck.audio.play();
      if (generation !== this.generation || !this.enabled) { if (this.active !== index || !this.enabled) deck.audio.pause(); return; }
      const t = this.ctx.currentTime;
      deck.gain.gain.cancelScheduledValues(t); deck.gain.gain.setValueAtTime(deck.gain.gain.value, t);
      deck.gain.gain.linearRampToValueAtTime(1, t + .7);
      if (old >= 0) {
        const previous = this.decks[old];
        previous.gain.gain.cancelScheduledValues(t); previous.gain.gain.setValueAtTime(previous.gain.gain.value, t);
        previous.gain.gain.linearRampToValueAtTime(0, t + .7);
        this.fadeTimer = window.setTimeout(() => {
          if (this.active === old) return;
          previous.audio.pause(); previous.audio.removeAttribute('src'); previous.audio.load();
          if (previous.objectUrl) URL.revokeObjectURL(previous.objectUrl);
          previous.objectUrl = null;
        }, 800);
      }
    } catch {
      if (generation !== this.generation || !this.enabled) return;
      this.status = 'error'; this.changed();
    }
  }
}
