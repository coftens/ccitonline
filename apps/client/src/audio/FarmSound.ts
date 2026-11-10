import type { FarmEffect, FarmView } from '@cziu/shared';

export type FarmToolSound = 'charge' | 'hoe' | 'water' | 'refill' | 'machine' | 'seed' | 'harvest' | 'axe' | 'pickaxe' | 'scythe';
export type FarmSound = FarmToolSound | 'inventory' | 'store' | 'assemble' | 'furnace' | 'metal' | 'pour' | 'cloth' | 'basket' | 'chop' | 'sizzle' | 'plate' | 'clink' | 'paper' | 'miss' | 'flower' | 'eat' | 'cart';
interface Voice {
  tone(delay: number, frequency: number, duration: number, gain: number, wave?: OscillatorType, attack?: number, glide?: number): void;
  noise(delay: number, duration: number, gain: number, filter: BiquadFilterType, frequency: number, q?: number): void;
}

/** Material sounds, rather than one reward jingle for every accepted action. All durations are bounded. */
export function playFarmSound(v: Voice, cue: FarmSound, grade = 0) {
  const g = Math.max(0, Math.min(4, grade));
  switch (cue) {
    case 'charge': v.tone(0, 320 + g * 105, .07, .022, 'triangle'); break;
    case 'hoe':
      v.noise(0, .045, .055, 'bandpass', 2700); // the short swing before the soil impact
      v.tone(.025, 120, .13, .075, 'triangle', .003, 55);
      v.noise(.025, .1, .09, 'lowpass', 1250);
      v.noise(.06, .13 + g * .02, .04, 'bandpass', 2200, .7); break;
    case 'axe':
      v.tone(0, 175, .12, .08, 'triangle', .001, 70);
      v.tone(.018, 310, .07, .028, 'sine', .002, 170);
      v.noise(0, .08, .065, 'bandpass', 1450, 1.3); break;
    case 'pickaxe':
      v.tone(0, 1350 + g * 90, .1, .04, 'triangle', .001, 650);
      v.noise(.02, .13, .04, 'highpass', 2300);
      v.tone(.045, 330, .12, .028, 'sine'); break;
    case 'scythe': v.noise(0, .17, .045, 'bandpass', 2900, .6); v.noise(.08, .1, .025, 'highpass', 3800); break;
    case 'water':
      v.noise(0, .34 + g * .035, .05, 'bandpass', 2200, .5);
      for (let i = 0; i < 3; i++) v.tone(.08 + i * .08, 650 + i * 75, .045, .009, 'sine', .003, 230); break;
    case 'refill':
      v.noise(0, .68, .042, 'bandpass', 1600, .7);
      for (const d of [.06, .22, .38, .54]) v.tone(d, 280 + d * 300, .07, .023, 'sine', .005, 190); break;
    case 'seed': v.noise(0, .075, .035, 'lowpass', 1600); v.tone(.03, 420, .075, .018, 'triangle'); break;
    case 'harvest':
      v.noise(0, .075, .045, 'bandpass', 1800, .6);
      v.tone(.02, 560, .11, .037, 'triangle', .004, 760);
      v.noise(.09, .09, .028, 'lowpass', 1100); break;
    case 'inventory': v.tone(0, 360, .045, .018, 'triangle', .002, 480); v.noise(0, .035, .018, 'lowpass', 1800); break;
    case 'store':
      v.tone(0, 160, .1, .055, 'triangle', .003, 95);
      v.noise(.02, .11, .035, 'lowpass', 1000); v.tone(.09, 410, .045, .015, 'triangle'); break;
    case 'assemble':
      for (let i = 0; i < 2; i++) { v.tone(i * .1, 310 + i * 90, .075, .045, 'triangle'); v.noise(i * .1, .035, .035, 'bandpass', 1600, 1.6); } break;
    case 'machine':
      v.tone(0, 95, .28, .034, 'triangle', .01, 140); v.noise(0, .28, .026, 'lowpass', 850);
      for (let i = 0; i < 3; i++) v.tone(.04 + i * .075, 260 + i * 15, .025, .023, 'triangle'); break;
    case 'furnace':
      v.tone(0, 190, .12, .042, 'triangle', .002, 95);
      v.noise(.05, .42, .05, 'lowpass', 1100); v.noise(.12, .24, .022, 'highpass', 3100); break;
    case 'metal':
      for (let i = 0; i < 2; i++) { v.tone(i * .065, 820 + i * 260, .16, .027, 'sine', .002); v.tone(i * .065, 1920 + i * 310, .09, .008, 'sine', .002); } break;
    case 'pour':
      v.noise(0, .32, .038, 'bandpass', 1300, .7);
      for (let i = 0; i < 4; i++) v.tone(.04 + i * .065, 240 + i * 80, .055, .023, 'sine', .004, 190); break;
    case 'cloth': v.noise(0, .18, .04, 'bandpass', 1600, .5); v.noise(.11, .18, .028, 'lowpass', 2500); break;
    case 'basket': v.noise(0, .1, .036, 'bandpass', 1200, .7); v.tone(.04, 200, .09, .035, 'triangle', .003, 100); break;
    case 'chop': v.tone(0, 190, .07, .055, 'triangle', .002, 95); v.noise(0, .035, .05, 'bandpass', 1900, 1.3); break;
    case 'sizzle':
      v.noise(0, .45, .047, 'highpass', 1800);
      for (const d of [.02, .12, .25, .34]) v.noise(d, .025, .035, 'bandpass', 3200, 2); break;
    case 'plate': v.tone(0, 930, .18, .024, 'sine', .002); v.tone(0, 1530, .1, .009, 'sine', .002); v.noise(.025, .07, .023, 'lowpass', 900); break;
    case 'clink':
      v.tone(0, 1520, .32, .026, 'sine', .002); v.tone(.06, 2020, .25, .017, 'sine', .002); break;
    case 'paper': v.noise(0, .11, .025, 'highpass', 2200); v.noise(.09, .08, .02, 'bandpass', 1600); break;
    case 'miss': v.tone(0, 145, .1, .027, 'triangle', .008, 110); break;
    case 'flower': v.noise(0, .12, .025, 'bandpass', 2100, .6); v.tone(.07, 720, .08, .014, 'sine'); break;
    case 'eat': v.noise(0, .065, .028, 'bandpass', 1700, .8); v.noise(.08, .055, .02, 'lowpass', 1400); break;
    case 'cart': v.tone(0, 135, .13, .04, 'triangle'); v.noise(0, .16, .036, 'bandpass', 850, 1.6); v.tone(.1, 480, .07, .018, 'sine'); break;
  }
}

/** A farm effect is already server-confirmed. Distinguish placing a machine, feeding it and collecting it. */
export function farmEffectSound(effect: FarmEffect, before: FarmView | null, after: FarmView | null): FarmSound {
  if (effect.repair) return 'assemble';
  if (effect.wood?.op === 'attach' || effect.wood?.op === 'detach') return 'assemble';
  if (effect.wood?.op === 'collect') return 'pour';
  if (effect.treeMove || effect.planterMove) return 'store';
  const at = (f: { c: number; r: number }) => effect.cells.some(([c, r]) => f.c === c && f.r === r);
  const old = before?.facilities?.find(at), next = after?.facilities?.find(at), device = old ?? next;
  if (device) {
    if (!old || !next) return 'assemble';
    if (device.kind === 'heavy_furnace') return effect.tool === 'seed' ? 'furnace' : 'metal';
    if (device.kind === 'soy_processor') return effect.tool === 'seed' ? 'machine' : 'pour';
    if (device.kind === 'compost_bin') return 'basket';
    if (['preserves_jar', 'juicer', 'oil_maker', 'bee_house'].includes(device.kind)) return effect.tool === 'seed' ? 'machine' : 'pour';
    if (['seed_maker', 'dehydrator', 'recycler', 'charcoal_kiln'].includes(device.kind)) return effect.tool === 'seed' ? 'machine' : 'basket';
  }
  if (effect.tool === 'seed' && after?.devices?.some(at)) return 'assemble';
  return effect.tool;
}
