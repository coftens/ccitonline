import { BAND_RULES, bandDaytime, bandElapsed, bandVolume, type BandState } from '@cziu/shared';

const PRELOAD_RADIUS = 100, RELEASE_RADIUS = 125;
/** One streamed MP3 follows the shared clock, including listeners who join halfway through a song. */
export class BandMusic {
  private readonly audio = new Audio();
  private readonly gain: GainNode;
  private state: BandState | null = null;
  private received = 0;
  private current = '';
  private target = 0;
  private ready = false;
  private align = true;
  private applied = -1;
  private request = 0;
  private generation = 0;
  private retryAt = 0;
  private progressAt = 0;
  private lastTime = 0;
  private reloadAt = 0;
  private reloads = 0;
  private awayAt = 0;
  private status = 'idle';
  private playError = '';
  private syncAt = 0;
  private clockBusy = false;
  private clockOffset: number | null = null;
  private readonly clocks: { offset: number; rtt: number }[] = [];
  private primed = false;
  private priming = false;
  private seeks = 0;
  private seekAt = -Infinity;
  constructor(private readonly ctx: AudioContext, bus: AudioNode) {
    this.audio.preload = 'auto'; this.audio.setAttribute('playsinline', '');
    this.gain = ctx.createGain(); this.gain.gain.value = 0;
    ctx.createMediaElementSource(this.audio).connect(this.gain).connect(bus);
    this.audio.addEventListener('loadedmetadata', () => { this.progressAt = performance.now(); this.synchronize(); });
    this.audio.addEventListener('progress', () => { this.progressAt = performance.now(); });
    this.audio.addEventListener('timeupdate', () => {
      if (Math.abs(this.audio.currentTime - this.lastTime) > .02) this.progressAt = performance.now();
      this.lastTime = this.audio.currentTime;
    });
    for (const event of ['playing', 'canplay', 'seeked']) this.audio.addEventListener(event, () => {
      this.ready = !this.audio.paused && !this.audio.seeking && this.audio.readyState >= 3;
      if (this.ready) { this.status = 'playing'; this.playError = ''; this.progressAt = performance.now(); }
    });
    this.audio.addEventListener('seeking', () => { this.ready = false; });
    this.audio.addEventListener('waiting', () => { this.ready = false; this.status = 'buffering'; });
    this.audio.addEventListener('stalled', () => {
      // Download inactivity is not playback starvation while enough audio remains buffered.
      if (this.audio.readyState < 3) { this.ready = false; this.status = 'buffering'; }
    });
    this.audio.addEventListener('ended', () => { this.ready = false; this.status = 'waiting'; });
    this.audio.addEventListener('error', () => { this.ready = false; this.status = 'error'; this.playError = `media-${this.audio.error?.code ?? 0}`; });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.audio.pause(); this.ready = false; this.align = true; }
    });
  }
  /** Called in a real gesture, even far from the stage, to unlock this media element on Safari too. */
  unlock() {
    if (this.current) { this.retryAt = 0; this.playError = ''; if (this.target) this.play(); return; }
    if (this.primed || this.priming) return;
    this.priming = true;
    const bytes = new Uint8Array(844), view = new DataView(bytes.buffer);
    const text = (offset: number, value: string) => [...value].forEach((c, i) => { bytes[offset + i] = c.charCodeAt(0); });
    text(0,'RIFF'); view.setUint32(4,836,true); text(8,'WAVEfmt '); view.setUint32(16,16,true);
    view.setUint16(20,1,true); view.setUint16(22,1,true); view.setUint32(24,8000,true); view.setUint32(28,8000,true);
    view.setUint16(32,1,true); view.setUint16(34,8,true); text(36,'data'); view.setUint32(40,800,true); bytes.fill(128,44);
    this.audio.src = 'data:audio/wav;base64,' + btoa(String.fromCharCode(...bytes));
    void this.audio.play().then(() => { this.primed = true; if (!this.current) this.audio.pause(); }).catch(() => undefined).finally(() => { this.priming = false; });
  }
  receive(state: BandState, received = performance.now()) {
    if (this.state && (state.revision < this.state.revision || state.now < this.state.now)) return;
    if (!this.state || state.current !== this.state.current || state.startedAt !== this.state.startedAt || state.offset !== this.state.offset || state.playing !== this.state.playing) this.align = true;
    this.state = state; this.received = received;
  }
  private now() { return this.clockOffset === null ? (this.state?.now ?? Date.now()) + performance.now() - this.received : performance.now() + this.clockOffset; }
  private expected() {
    const s = this.state, track = s?.tracks.find(t => t.id === s.current);
    return s && track ? Math.min(track.duration - .05, Math.max(0, s.offset + (s.playing ? bandElapsed(s.startedAt, this.now(), s.schedule) : 0))) : 0;
  }
  /** Measure round-trip time; delayed WS state alone must not drag the playback clock backwards. */
  private async syncClock() {
    if (this.clockBusy || performance.now() < this.syncAt) return;
    this.syncAt = performance.now() + 15000; this.clockBusy = true;
    const controller = new AbortController(), timer = window.setTimeout(() => controller.abort(), 4000), start = performance.now();
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}campus/api/band`, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return;
      const state = await response.json() as BandState, end = performance.now();
      if (!Number.isFinite(state.now)) return;
      this.clocks.push({ offset: state.now - (start + end) / 2, rtt: end - start });
      if (this.clocks.length > 5) this.clocks.shift();
      this.clockOffset = this.clocks.reduce((a, b) => a.rtt < b.rtt ? a : b).offset;
      this.receive(state, end);
    } catch { /* periodic WS state remains usable if a clock request fails */ }
    finally { clearTimeout(timer); this.clockBusy = false; }
  }
  private buffered(time: number) {
    for (let i = 0; i < this.audio.buffered.length; i++) if (time >= this.audio.buffered.start(i) && time + .3 <= this.audio.buffered.end(i)) return true;
    return false;
  }
  private synchronize() {
    if (!this.current || !this.audio.readyState || this.audio.seeking) return;
    const target = this.expected(), drift = target - this.audio.currentTime;
    // Never move a pending seek while the network is still fetching its range.
    if (this.align || this.ready && Math.abs(drift) > .8 && (this.buffered(target) || performance.now() - this.seekAt > 8000)) {
      if (Math.abs(drift) > .12) {
        try { this.audio.currentTime = target; this.seekAt = performance.now(); this.seeks++; this.ready = false; } catch { return; }
      }
      this.align = false; this.audio.playbackRate = 1;
    } else if (this.ready) this.audio.playbackRate = Math.abs(drift) > .12 ? drift > 0 ? 1.03 : .97 : 1;
  }
  private play() {
    if (this.request || performance.now() < this.retryAt || !this.current || !this.target || this.ctx.state !== 'running' || document.hidden || this.playError === 'NotAllowedError') return;
    const request = ++this.generation; this.request = request; this.retryAt = performance.now() + 1000;
    void this.audio.play().then(() => {
      if (this.request !== request) return;
      this.primed = true; this.playError = ''; if (!this.target || document.hidden) this.audio.pause();
    }).catch((error: Error) => {
      if (this.request !== request) return;
      this.ready = false; this.playError = error.name; this.status = error.name === 'NotAllowedError' ? 'blocked' : 'buffering';
    }).finally(() => { if (this.request === request) this.request = 0; });
  }
  private level(value: number) {
    if (Math.abs(value - this.applied) < .003) return;
    this.applied = value; this.gain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.gain.gain.setTargetAtTime(value, this.ctx.currentTime, .2);
  }
  private load(id: string, url: string) {
    this.request = 0; this.generation++; this.audio.pause(); this.ready = false; this.align = true;
    this.current = id; this.level(0); this.audio.playbackRate = 1; this.status = 'loading'; this.playError = '';
    this.progressAt = performance.now(); this.lastTime = 0; this.retryAt = 0;
    this.audio.src = url; this.audio.load();
  }
  private release() {
    if (!this.current) return;
    this.request = 0; this.generation++; this.audio.pause(); this.ready = false; this.current = ''; this.align = true;
    this.audio.removeAttribute('src'); this.audio.load(); this.status = 'idle'; this.playError = '';
  }
  update(x: number, y: number, audible: boolean, volume: number): number {
    const s = this.state, track = s?.tracks.find(t => t.id === s.current), now = performance.now();
    const live = !!s && now - this.received < 30_000 && s.playing && bandDaytime(this.now(), s.schedule);
    const distance = Math.hypot(x - BAND_RULES.x, y - BAND_RULES.y), previous = this.target;
    this.target = live && track && audible && !document.hidden ? bandVolume(distance) * volume : 0;
    const near = live && !!track && audible && volume > 0 && !document.hidden && distance < PRELOAD_RADIUS;
    if (near) { this.awayAt = 0; void this.syncClock(); } else if (!this.awayAt) this.awayAt = now;
    if (near && track && this.current !== track.id) { this.reloads = 0; this.load(track.id, track.url); }
    if (!this.target) {
      this.level(0); if (this.current) this.audio.pause(); this.ready = false;
      if (previous) this.align = true;
      if (!live || !audible || distance >= RELEASE_RADIUS || this.awayAt && now - this.awayAt > 15000) this.release();
      else if (near) { this.synchronize(); this.status = 'prepared'; }
      return 0;
    }
    if (!previous) this.align = true;
    this.synchronize(); if (this.audio.paused) this.play();
    // Cap recovery attempts so a genuinely slow download is not constantly aborted.
    if (!this.ready && this.playError !== 'NotAllowedError' && now - this.progressAt > 12000 && now > this.reloadAt && this.reloads < 2 && track) {
      this.reloads++; this.reloadAt = now + 30000; this.load(track.id, track.url);
    }
    const heard = this.ready && !this.audio.paused && !this.audio.seeking && this.ctx.state === 'running' && Math.abs(this.expected() - this.audio.currentTime) < 1.5;
    this.level(heard ? this.target * .6 : 0);
    return heard ? bandVolume(distance) : 0;
  }
  inspect() { return { track: this.current, target: this.target, gain: this.gain.gain.value,
    playing: this.ready && !this.audio.paused && !this.audio.seeking && this.ctx.state === 'running', time: this.audio.currentTime,
    expected: this.expected(), drift: this.current ? this.audio.currentTime - this.expected() : 0, status: this.status,
    error: this.playError, seeking: this.audio.seeking, readyState: this.audio.readyState, seeks: this.seeks, reloads: this.reloads, clockRtt: this.clocks.length ? Math.min(...this.clocks.map(c=>c.rtt)) : null }; }
}
