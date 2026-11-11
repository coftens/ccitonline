/**
 * 音效和音乐：音效通过 WebAudio 合成，校园背景音乐使用已授权的本地曲库。
 *   footsteps by surface · bike whirr and bell · birds by day, crickets on summer / autumn nights · rain and thunder ·
 *   the class bell at every 节次 start / end on weekdays · seasonal campus playlists · UI blips.
 * Volumes (music / effects / ambience) and mute are kept in this browser. Audio starts on the first tap or key.
 */
import { BELLS, CLASS_BY_KEY, type FishingSession, type Season, type BandState } from '@cziu/shared';
import { byId } from '../hud';
import { openPanel } from '../ui/Panels';
import { CampusMusic, MUSIC_TRACKS, musicChoice, type MusicChoice } from './CampusMusic';
import { BandMusic } from './BandMusic';
import { playFarmSound, type FarmSound, type FarmToolSound } from './FarmSound';

const KEY = 'cziu.sound';
type Bus = 'music' | 'sfx' | 'amb';
interface Prefs { music: number; sfx: number; amb: number; mute: boolean; track: MusicChoice }

const C = (k: string) => CLASS_BY_KEY[k]?.id ?? -1;
const SOFT = new Set([C('grass'), C('path'), C('pitch'), C('court_green')]);
const WOOD = new Set([C('bridge')]);
const RUBBER = new Set([C('track'), C('court')]);

export type Sfx = 'card' | 'stamp' | 'coin' | 'splash' | 'bikebell' | 'plop' | 'photo' | 'meow' | 'woof' | 'purr';
export type FishingSfx = 'cast' | 'water' | 'bite' | 'hook' | 'snap' | 'escape' | 'catch' | 'rare' | 'treasure' | 'gather' | 'craft' | 'sell';

export interface AmbientState {
  /** campus seconds since midnight */
  sec: number;
  weekend: boolean;
  season: Season;
  /** 0 day … 1 full night */
  dark: number;
  rain: number;
  /** m/s while riding, else 0 */
  ride: number;
}

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private bus!: Record<Bus, GainNode>;
  private noise!: AudioBuffer;
  private prefs: Prefs = { music: 45, sfx: 70, amb: 60, mute: false, track: 'auto' };
  private rain: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private whirr: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private nextBird = 0;
  private nextCricket = 0;
  private lastSec = -1;
  private musicPlayer: CampusMusic | null = null;
  private bandMusic: BandMusic | null = null;
  private bandState: BandState | null = null;
  private bandReceived = 0;
  private bandStatus = '';
  private bandHeard = 0;
  private campusGain?: GainNode;
  private bandPosition = { x: 0, y: 0, outdoors: false };

  receiveBand(state: BandState) { this.bandState = state; this.bandReceived = performance.now(); this.bandMusic?.receive(state, this.bandReceived); }
  updateBand(x: number, y: number, outdoors: boolean) {
    this.bandPosition = { x, y, outdoors };
    const heard = this.bandMusic?.update(x, y, outdoors && !this.story && !this.prefs.mute, this.prefs.music > 0 ? 1 : 0) ?? 0;
    const status = this.bandMusic?.inspect().status ?? '';
    if (Math.abs(heard - this.bandHeard) > .005 || status !== this.bandStatus) {
      this.bandStatus = status;
      this.bandHeard = heard;
      this.campusGain?.gain.setTargetAtTime(1 - Math.min(1, heard * 5), this.ctx!.currentTime, .3);
      this.renderMusic();
    }
  }
  bandAudioState() { return { ...this.bandMusic?.inspect(), backgroundGain: this.campusGain?.gain.value ?? 1 }; }
  private story = false;
  private fishingAt = 0;
  private fishingWarningAt = 0;
  private fishingMode = '';

  volume(bus: Bus): number { return this.prefs.mute ? 0 : (this.prefs[bus] / 100) ** 2; }

  sports(kind:'kick'|'bounce'|'rim'|'net'|'score'|'whistle'|'pass'|'steal'|'jump',distance:number) {
    if(!this.ctx||distance>=45)return;
    const g=Math.max(.001,(1-distance/45)**2),t=this.ctx.currentTime;
    if(kind==='score'||kind==='net'){this.hiss('sfx',t,.22,.08*g,'highpass',1500);for(let i=0;i<3;i++)this.tone('sfx',t+i*.08,[523,659,784][i],.18,.08*g,'triangle');}
    else if(kind==='whistle')this.tone('sfx',t,2100,.17,.035*g,'sine');
    else if(kind==='rim')this.tone('sfx',t,440,.18,.1*g,'triangle',.003,250);
    else if(kind==='bounce')this.tone('sfx',t,160,.11,.16*g,'sine',.003,65);
    else{this.hiss('sfx',t,.05,.08*g,'lowpass',650);this.tone('sfx',t,120,.08,.1*g,'sine',.003,55);}
  }

  setStory(on: boolean) {
    if (this.story === on) return;
    this.story = on;
    this.apply(false);
  }

  constructor() {
    try {
      const p = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (p && typeof p === 'object') this.prefs = { ...this.prefs, ...p };
    } catch { /* defaults */ }
    this.prefs.track = musicChoice(this.prefs.track);
    const unlock = () => this.start();
    addEventListener('pointerdown', unlock, { capture: true });
    addEventListener('keydown', unlock, { capture: true });
    // the toolbar button and panel
    byId('tb-sound').addEventListener('click', () => this.togglePanel());
    for (const b of ['music', 'sfx', 'amb'] as Bus[]) {
      const el = byId<HTMLInputElement>(`vol-${b}`);
      el.value = String(this.prefs[b]);
      el.addEventListener('input', () => { this.prefs[b] = Number(el.value); this.apply(); });
    }
    byId('sound-mute').addEventListener('click', () => { this.prefs.mute = !this.prefs.mute; this.apply(); });
    const tracks = byId<HTMLSelectElement>('music-track');
    for (const track of MUSIC_TRACKS) {
      const option = document.createElement('option'); option.value = track.id;
      option.textContent = `${track.name} · ${track.title}`; tracks.append(option);
    }
    tracks.value = this.prefs.track;
    tracks.addEventListener('change', () => {
      this.prefs.track = musicChoice(tracks.value); this.musicPlayer?.select(this.prefs.track); this.apply();
    });
    byId('music-next').addEventListener('click', () => {
      if (!this.musicPlayer) this.start();
      if (this.musicPlayer) this.prefs.track = this.musicPlayer.next();
      tracks.value = this.prefs.track; this.apply();
    });
    this.apply(false);
  }

  togglePanel(show?: boolean) {
    const p = byId('sound-panel');
    p.hidden = show === undefined ? !p.hidden : !show;
    if (!p.hidden) openPanel(p);
    byId('more-panel').hidden = true;
  }

  private apply(save = true) {
    byId('sound-mute').textContent = this.prefs.mute ? '取消静音' : '静音';
    byId('tb-sound').textContent = this.prefs.mute ? '静音' : '声音';
    if (save) try { localStorage.setItem(KEY, JSON.stringify(this.prefs)); } catch { /* private mode */ }
    this.renderMusic();
    if (!this.ctx) return;
    if(this.prefs.mute||this.prefs.sfx<=0)this.clearFarmSounds();
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.prefs.mute ? 0 : 1, t, 0.05);
    this.bus.music.gain.setTargetAtTime(this.story ? 0 : (this.prefs.music / 100) ** 2 * 0.5, t, 0.05);
    this.bus.sfx.gain.setTargetAtTime((this.prefs.sfx / 100) ** 2, t, 0.05);
    this.bus.amb.gain.setTargetAtTime(this.story ? 0 : (this.prefs.amb / 100) ** 2 * 0.8, t, 0.05);
    this.musicPlayer?.setEnabled(!this.story && !this.prefs.mute && this.prefs.music > 0);
  }

  private start() {
    if (this.ctx) { if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined); this.musicPlayer?.unlock(); this.bandMusic?.unlock(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    // a gentle limiter so stacked sounds never clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.bus = { music: ctx.createGain(), sfx: ctx.createGain(), amb: ctx.createGain() };
    for (const b of Object.values(this.bus)) b.connect(this.master);
    this.campusGain = ctx.createGain(); this.campusGain.connect(this.bus.music);
    this.musicPlayer = new CampusMusic(ctx, this.campusGain, () => this.renderMusic());
    this.musicPlayer.unlock();
    this.bandMusic = new BandMusic(ctx, this.bus.music);
    if (this.bandState) this.bandMusic.receive(this.bandState, this.bandReceived);
    this.bandMusic.unlock();
    this.musicPlayer.select(this.prefs.track);
    // 2 s of white noise shared by every noisy sound
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.apply(false);
    // browsers suspend audio in background tabs; resume when visible again
    this.updateBand(this.bandPosition.x, this.bandPosition.y, this.bandPosition.outdoors);
    document.addEventListener('visibilitychange', () => { if(document.hidden)this.clearFarmSounds();else void ctx.resume().catch(()=>undefined); });
  }

  private renderMusic() {
    const state = this.musicPlayer?.inspect(), track = MUSIC_TRACKS.find(t => t.id === state?.track);
    const band = this.bandMusic?.inspect();
    const status = this.story ? '剧情中暂停校园音乐' : this.prefs.mute || !this.prefs.music ? '背景音乐已暂停' : this.bandHeard > .01 ? '正在收听果子乐队 · 背景音乐已自动降低' :
      band?.target && band.error === 'NotAllowedError' ? '点一下画面，开始收听果子乐队' :
      band?.target && !band.playing ? '正在接入果子乐队的全服进度…' :
      state?.status === 'error' ? '曲目载入失败，可点击下一首重试' : track ? `${track.title} · ${track.author}` : '点击或按键后开始播放';
    byId('music-now').textContent = status;
  }

  // ------------------------------------------------------------------------------------------ building blocks

  /** A burst of filtered noise. */
  private hiss(bus: Bus | AudioNode, at: number, dur: number, gain: number, type: BiquadFilterType, freq: number, q = 1) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(g).connect(typeof bus==='string'?this.bus[bus]:bus);
    src.start(at, Math.random() * Math.max(0, this.noise.duration - dur - 0.05), dur + 0.05);
  }

  /** One oscillator note with an attack / exponential decay envelope. */
  private tone(bus: Bus | AudioNode, at: number, freq: number, dur: number, gain: number, type: OscillatorType = 'sine', attack = 0.005, glide?: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, at + dur * 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(typeof bus === 'string' ? this.bus[bus] : bus);
    o.start(at);
    o.stop(at + dur + 0.05);
    return g;
  }

  // ------------------------------------------------------------------------------------------ effects

  private farmAt = new Map<FarmSound, number>();
  private farmWindow: number[] = [];
  private farmGroups = new Set<GainNode>();
  private farmHistory: {cue:FarmSound;at:number;played:boolean;reason:string;distance:number;voices:number}[] = [];

  farmAudioState() { return {context:this.ctx?.state??'locked',mute:this.prefs.mute,volume:this.volume('sfx'),activeGroups:this.farmGroups.size,recent:this.farmHistory.map(e=>({...e}))}; }

  /** Disconnect the whole cue, including not-yet-started segments; unmute must not revive its tail. */
  private clearFarmSounds(){for(const group of this.farmGroups)group.disconnect();this.farmGroups.clear();}

  /** One bounded cue per confirmed action, with a short overlap cap for continuous harvesting and nearby players. */
  farm(cue: FarmSound, grade = 0, distance = 0) {
    const now = performance.now(), ctx = this.ctx;
    let reason = !ctx || ctx.state !== 'running' ? 'locked' : document.hidden ? 'hidden' : !this.volume('sfx') ? 'muted' : distance >= 12 ? 'distant' : '';
    this.farmWindow = this.farmWindow.filter(at => now-at < 250);
    if (!reason && (now-(this.farmAt.get(cue)??-Infinity) < 65 || this.farmWindow.length >= 8)) reason = 'overlap';
    let voices = 0;
    if (!reason && ctx) {
      const t = ctx.currentTime, gain = Math.max(0, 1-Math.max(0,distance)/12)**2;
      this.farmAt.set(cue, now); this.farmWindow.push(now);
      const group=ctx.createGain();group.connect(this.bus.sfx);this.farmGroups.add(group);let finish=0;
      playFarmSound({tone:(d,f,len,g,w,a,end)=>{voices++;finish=Math.max(finish,d+len+.05);this.tone(group,t+d,f,len,g*gain,w,a,end);},noise:(d,len,g,filter,f,q)=>{voices++;finish=Math.max(finish,d+len+.05);this.hiss(group,t+d,len,g*gain,filter,f,q);}}, cue, grade);
      setTimeout(()=>{group.disconnect();this.farmGroups.delete(group);},Math.ceil(finish*1000)+30);
    }
    if (import.meta.env.DEV) { this.farmHistory.push({cue,at:Math.round(now),played:!reason,reason,distance,voices}); if(this.farmHistory.length>64)this.farmHistory.shift(); }
  }

  farmTools(event: FarmToolSound, grade = 0) { this.farm(event,grade); }

  /** A footfall on ground class `cls` (running: louder, brighter). */
  step(cls: number, run: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const k = run ? 1.25 : 1;
    if (SOFT.has(cls)) this.hiss('sfx', t, 0.07, 0.05 * k, 'lowpass', 900 + Math.random() * 300);
    else if (WOOD.has(cls)) {
      this.tone('sfx', t, 140 + Math.random() * 20, 0.08, 0.09 * k, 'triangle');
      this.hiss('sfx', t, 0.04, 0.03 * k, 'bandpass', 1200, 2);
    } else if (RUBBER.has(cls)) this.hiss('sfx', t, 0.05, 0.05 * k, 'bandpass', 600, 1.2);
    else this.hiss('sfx', t, 0.045, 0.06 * k, 'bandpass', 1800 + Math.random() * 700, 1.4);
  }

  play(s: Sfx) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    switch (s) {
      case 'card': this.tone('sfx', t, 880, 0.08, 0.05, 'square'); this.tone('sfx', t + 0.05, 1320, 0.1, 0.04, 'square'); break;
      case 'stamp': this.tone('sfx', t, 120, 0.18, 0.25, 'sine', 0.002, 60); this.hiss('sfx', t, 0.08, 0.1, 'lowpass', 1500); break;
      case 'coin': [0, 0.07].forEach((d, i) => this.tone('sfx', t + d, i ? 1568 : 1175, 0.25, 0.06, 'square')); this.hiss('sfx', t + 0.35, 0.12, 0.08, 'lowpass', 700); break;
      case 'splash': this.hiss('sfx', t, 0.18, 0.08, 'bandpass', 2200, 0.8); this.tone('sfx', t, 700, 0.12, 0.03, 'sine', 0.002, 300); break;
      case 'plop': this.tone('sfx', t, 420, 0.2, 0.08, 'sine', 0.002, 120); this.hiss('sfx', t, 0.25, 0.05, 'lowpass', 900); break;
      case 'photo': this.hiss('sfx', t, 0.05, 0.15, 'highpass', 3000); this.hiss('sfx', t + 0.09, 0.06, 0.12, 'highpass', 2500); break;
      // 第八批: the campus animals
      case 'meow': {
        // a rising then falling "mi-aow" with a little nasal buzz
        const g = this.tone('sfx', t, 620, 0.42, 0.05, 'sawtooth', 0.03, 520);
        void g;
        this.tone('sfx', t, 900, 0.18, 0.035, 'triangle', 0.02, 1250);
        this.tone('sfx', t + 0.16, 1180, 0.28, 0.03, 'triangle', 0.01, 640);
        break;
      }
      case 'woof':
        for (const d of [0, 0.22]) {
          this.tone('sfx', t + d, 210, 0.14, 0.12, 'square', 0.005, 130);
          this.hiss('sfx', t + d, 0.09, 0.06, 'bandpass', 700, 1.5);
        }
        break;
      case 'purr':
        // low rumble pulses, ~25 a second, for a second and a half
        for (let k = 0; k < 36; k++) this.tone('sfx', t + k * 0.042, 46 + (k % 2) * 4, 0.05, 0.05 * (1 - k / 40), 'sawtooth', 0.004);
        break;
      case 'bikebell':
        for (const d of [0, 0.16]) {
          this.tone('sfx', t + d, 2093, 0.5, 0.06, 'sine', 0.002);
          this.tone('sfx', t + d, 2960, 0.35, 0.03, 'sine', 0.002);
        }
        break;
    }
  }

  /** Short fishing cues use the effects bus and respect the existing volume and mute controls. */
  fishing(event: FishingSfx) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    switch (event) {
      case 'cast':
        this.hiss('sfx', t, .23, .12, 'bandpass', 2400, .6);
        this.tone('sfx', t, 300, .16, .04, 'triangle', .008, 950);
        break;
      case 'water':
        this.play('plop');
        for (let i = 0; i < 3; i++) this.tone('sfx', t + .04 + i * .065, 650 + i * 170, .08, .025, 'sine', .003, 260);
        break;
      case 'bite':
        this.play('splash');
        for (const d of [0, .14, .28]) this.tone('sfx', t + d, 1480, .09, .075, 'sine', .003, 1180);
        break;
      case 'hook':
        this.hiss('sfx', t, .12, .1, 'highpass', 1800);
        this.tone('sfx', t, 220, .18, .07, 'triangle', .003, 680);
        break;
      case 'snap':
        this.hiss('sfx', t, .065, .18, 'highpass', 3500);
        this.tone('sfx', t, 820, .32, .09, 'triangle', .002, 100);
        break;
      case 'escape':
        this.play('splash');
        [64, 60, 55].forEach((n, i) => this.tone('sfx', t + i * .13, midi(n), .22, .045, 'triangle'));
        break;
      case 'catch':
        this.play('splash');
        [72, 76, 79, 84].forEach((n, i) => this.tone('sfx', t + .08 + i * .09, midi(n), .24, .05, 'triangle'));
        break;
      case 'rare':
      case 'treasure':
        this.play('splash');
        (event === 'rare' ? [72, 76, 79, 84, 88, 91] : [67, 74, 79, 83, 86]).forEach((n, i) => {
          this.tone('sfx', t + i * .1, midi(n), .65, .055, 'sine');
          this.tone('sfx', t + i * .1, midi(n) * 2, .3, .012, 'sine');
        });
        break;
      case 'gather':
        this.hiss('sfx', t, .16, .08, 'bandpass', 1100, .8);
        this.tone('sfx', t + .07, 560, .12, .045, 'triangle', .002, 780);
        break;
      case 'craft':
        for (let i = 0; i < 3; i++) { this.tone('sfx', t + i * .11, 180 + i * 60, .08, .09, 'triangle'); this.hiss('sfx', t + i * .11, .035, .05, 'bandpass', 1600, 2); }
        this.tone('sfx', t + .35, 1046, .35, .055, 'sine');
        break;
      case 'sell': this.play('coin'); break;
    }
  }

  /** Schedule only a short slice at a time: releasing the reel, leaving or muting stops it immediately. */
  updateFishing(session: FishingSession | null) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    if (!session || session.phase !== 'fighting' || this.prefs.mute || document.hidden) {
      this.fishingMode = ''; this.fishingAt = t; this.fishingWarningAt = t; return;
    }
    const tension = Math.max(0, Math.min(1, session.tension));
    const mode = session.reeling ? 'reel' : 'release';
    if (mode !== this.fishingMode) { this.fishingMode = mode; this.fishingAt = t; }
    if (t >= this.fishingAt) {
      if (session.reeling) {
        // Pawls clicking against the spool, with a brighter whirr as the line loads up.
        for (let i = 0; i < 3; i++) {
          this.hiss('sfx', t + i * .035, .018, .025 + tension * .018, 'bandpass', 1700 + tension * 1700, 3);
          this.tone('sfx', t + i * .035, 310 + i * 18 + tension * 180, .025, .016, 'triangle');
        }
        this.hiss('sfx', t, .1, .025 + tension * .025, 'bandpass', 700 + tension * 1100, .8);
      } else if (session.fishPower > .5) {
        // The drag lets line out while the fish runs; its pitch follows the fish's pull.
        this.hiss('sfx', t, .11, .025 + session.fishPower * .025, 'bandpass', 850 + tension * 1400, 2);
        this.tone('sfx', t, 180 + tension * 200, .09, .017, 'sawtooth', .015);
      }
      this.fishingAt = t + .115;
    }
    if (tension > .76 && t >= this.fishingWarningAt) {
      this.tone('sfx', t, 1200 + tension * 500, .07, .045, 'sine');
      this.fishingWarningAt = t + (tension > .9 ? .22 : .5);
    }
  }

  thunder() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.6 + Math.random() * 1.6;
    this.hiss('amb', t, 2.6, 0.35, 'lowpass', 180, 0.7);
    this.hiss('amb', t + 0.1, 1.2, 0.18, 'lowpass', 420, 0.7);
  }

  /** 上课铃: a four-note chime, twice. */
  private bell(at: number) {
    const notes = [76, 72, 74, 67, 67, 74, 76, 72];
    notes.forEach((n, i) => {
      const t = at + i * 0.42 + (i >= 4 ? 0.3 : 0);
      this.tone('amb', t, midi(n), 1.4, 0.07, 'sine', 0.004);
      this.tone('amb', t, midi(n) * 2.01, 0.6, 0.015, 'sine', 0.004);
    });
  }

  private bird(at: number, busy: number) {
    // a little phrase of 2–6 chirps: quick upward / downward sweeps with a warble
    const base = 2600 + Math.random() * 2200;
    const n = 2 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const t = at + i * (0.09 + Math.random() * 0.08);
      const f = base * (0.9 + Math.random() * 0.25);
      this.tone('amb', t, f, 0.07 + Math.random() * 0.05, 0.018 * busy, 'sine', 0.004, f * (Math.random() < 0.5 ? 1.35 : 0.75));
    }
  }

  private crickets(at: number) {
    const f = 4300 + Math.random() * 500;
    for (let k = 0; k < 3; k++) for (let i = 0; i < 4; i++) this.tone('amb', at + k * 0.32 + i * 0.035, f, 0.03, 0.01, 'sine', 0.003);
  }

  // ------------------------------------------------------------------------------------------ per frame

  update(s: AmbientState) {
    const ctx = this.ctx;
    this.musicPlayer?.update(s);
    if (this.story) { this.lastSec = s.sec; return; }
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    // rain bed
    if (s.rain > 0.05 && !this.rain) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 500;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5200;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(hp).connect(lp).connect(gain).connect(this.bus.amb);
      src.start();
      this.rain = { src, gain };
    }
    if (this.rain) {
      this.rain.gain.gain.setTargetAtTime(s.rain * 0.12, t, 0.8);
      if (s.rain <= 0.05 && this.rain.gain.gain.value < 0.002) { this.rain.src.stop(); this.rain = null; }
    }
    // bike whirr
    if (s.ride > 0 && !this.whirr) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 3;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.bus.sfx);
      src.start();
      this.whirr = { src, gain, filter };
    }
    if (this.whirr) {
      this.whirr.gain.gain.setTargetAtTime(Math.min(1, s.ride / 8) * 0.025, t, 0.15);
      this.whirr.filter.frequency.setTargetAtTime(500 + s.ride * 90, t, 0.2);
      if (s.ride === 0 && this.whirr.gain.gain.value < 0.001) { this.whirr.src.stop(); this.whirr = null; }
    }
    // birds while it is light and dry (busiest in the morning), crickets on warm nights
    const dry = 1 - Math.min(1, s.rain * 1.5);
    if (t > this.nextBird) {
      const morning = s.sec > 5 * 3600 && s.sec < 9.5 * 3600 ? 1.6 : 1;
      const busy = (1 - s.dark) * dry * (s.season === 'winter' ? 0.5 : 1) * morning;
      if (busy > 0.2) this.bird(t + 0.05, Math.min(1.3, busy));
      this.nextBird = t + (2.5 + Math.random() * 6) / Math.max(0.4, busy);
    }
    if (t > this.nextCricket) {
      if (s.dark > 0.6 && dry > 0.5 && (s.season === 'summer' || s.season === 'autumn')) this.crickets(t + 0.05);
      this.nextCricket = t + 1.2 + Math.random() * 2.5;
    }
    // class bells when the clock crosses a 节次 start or end (weekdays)
    if (this.lastSec >= 0 && !s.weekend && s.sec > this.lastSec && s.sec - this.lastSec < 5) {
      for (const [a, b] of BELLS) if ((this.lastSec < a && s.sec >= a) || (this.lastSec < b && s.sec >= b)) this.bell(t + 0.05);
    }
    this.lastSec = s.sec;
  }

}
