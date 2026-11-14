/** Paper and board sounds, synthesised from noise (no files): a page turning, a fold opening, a cover landing, a pen. */
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio(): { ctx: AudioContext; noise: AudioBuffer } | null {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      let b = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = .97 * b + .03 * w; d[i] = w * .6 + b * 2.4; }
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return { ctx, noise: noise! };
  } catch { return null; }
}

function burst(a: { ctx: AudioContext; noise: AudioBuffer }, out: AudioNode, at: number, dur: number, f0: number, f1: number, q: number, vol: number, attack = .02) {
  const src = a.ctx.createBufferSource(), bp = a.ctx.createBiquadFilter(), g = a.ctx.createGain();
  src.buffer = a.noise; src.playbackRate.value = .9 + Math.random() * .2;
  bp.type = 'bandpass'; bp.Q.value = q; bp.frequency.setValueAtTime(f0, at); bp.frequency.exponentialRampToValueAtTime(f1, at + dur);
  g.gain.setValueAtTime(.0001, at); g.gain.linearRampToValueAtTime(vol, at + attack); g.gain.exponentialRampToValueAtTime(.0001, at + dur);
  src.connect(bp).connect(g).connect(out); src.start(at, Math.random() * 1.5, dur + .05);
}

function thump(a: { ctx: AudioContext }, out: AudioNode, at: number, f: number, vol: number, dur = .16) {
  const o = a.ctx.createOscillator(), g = a.ctx.createGain();
  o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(f * .55, at + dur);
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(.0001, at + dur);
  o.connect(g).connect(out); o.start(at); o.stop(at + dur + .02);
}

export type PaperSound = 'turn' | 'riffle' | 'open' | 'close' | 'unfold' | 'flip' | 'pen' | 'pick' | 'set' | 'click' | 'creak';

export function paperSound(kind: PaperSound, volume: number) {
  if (volume <= 0) return;
  const a = audio();
  if (!a) return;
  const out = a.ctx.createGain(); out.gain.value = volume * .9; out.connect(a.ctx.destination);
  const t = a.ctx.currentTime + .01;
  switch (kind) {
    case 'turn': burst(a, out, t, .1, 900, 2600, 1.2, .18); burst(a, out, t + .08, .26, 2600, 1200, .9, .32, .04); burst(a, out, t + .3, .08, 500, 300, 1, .12); break;
    case 'riffle': for (let i = 0; i < 3; i++) burst(a, out, t + i * .05, .07, 1800, 3600, 1.4, .16); break;
    case 'open': burst(a, out, t, .35, 300, 900, .8, .18, .08); thump(a, out, t + .32, 120, .22); burst(a, out, t + .32, .12, 400, 200, 1, .2); break;
    case 'close': burst(a, out, t, .14, 1400, 600, 1, .2); thump(a, out, t + .12, 95, .4, .2); burst(a, out, t + .12, .1, 300, 160, 1, .3); break;
    case 'unfold': burst(a, out, t, .16, 1800, 3400, 1.6, .2); burst(a, out, t + .18, .2, 3200, 1500, 1.1, .24); burst(a, out, t + .42, .1, 2400, 1800, 2, .12); break;
    case 'flip': burst(a, out, t, .2, 1500, 3000, 1.1, .2); break;
    case 'pen': for (let i = 0; i < 9; i++) burst(a, out, t + i * .045, .05, 3800 + Math.random() * 900, 4200, 4, .05 + Math.random() * .03, .005); break;
    case 'pick': burst(a, out, t, .12, 800, 1800, 1, .12); thump(a, out, t, 220, .06, .08); break;
    case 'set': thump(a, out, t, 160, .16, .12); burst(a, out, t, .08, 600, 300, 1, .14); break;
    case 'click': thump(a, out, t, 1800, .08, .03); burst(a, out, t, .03, 4000, 3000, 3, .1, .002); break;
    case 'creak': { const o = a.ctx.createOscillator(), g = a.ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(90, t); o.frequency.linearRampToValueAtTime(180, t + .5); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.05, t + .1); g.gain.exponentialRampToValueAtTime(.0001, t + .6); o.connect(g).connect(out); o.start(t); o.stop(t + .65); break; }
  }
  setTimeout(() => out.disconnect(), 1500);
}
