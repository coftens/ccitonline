import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const defer = <T = void>() => {
  let resolve!: (value: T | PromiseLike<T>) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
type Deferred = ReturnType<typeof defer<void>>;
type Download = { url: string; pending: ReturnType<typeof defer<ArrayBuffer>> };
const downloads: Download[] = [], timers = new Map<number, () => void>(), revoked: string[] = [];
let gesture = false, delayedPrime = true, nextTimer = 0, nextBlob = 0;
const flush = async () => { for (let n = 0; n < 20; n++) await Promise.resolve(); };
const tap = (action: () => void) => { gesture = true; try { action(); } finally { gesture = false; } };

class FakeAudio {
  static all: FakeAudio[] = [];
  preload = ''; loop = false; paused = true; primed = false; currentTime = 0; duration = 30;
  prime: Deferred | null = null;
  delayedTrack: Deferred | null = null;
  blockOnce = false;
  calls: { src: string; gesture: boolean }[] = [];
  private value = '';
  private events = new Map<string, (() => void)[]>();
  constructor() { FakeAudio.all.push(this); }
  get src() { return this.value; }
  set src(value: string) { this.guardPrime(); this.value = value; }
  private guardPrime() { assert.equal(this.prime, null, 'pending silent playback was interrupted'); }
  setAttribute(_name: string, _value: string) {}
  getAttribute(name: string) { return name === 'src' ? this.value || null : null; }
  removeAttribute(name: string) { if (name === 'src') { this.guardPrime(); this.value = ''; } }
  addEventListener(name: string, run: () => void) { this.events.set(name, [...this.events.get(name) ?? [], run]); }
  emit(name: string) { this.events.get(name)?.forEach(run => run()); }
  pause() { this.guardPrime(); this.paused = true; }
  load() { this.guardPrime(); this.currentTime = 0; }
  play(): Promise<void> {
    this.calls.push({ src: this.value, gesture });
    if (this.value.startsWith('data:audio/wav')) {
      assert(gesture, 'silent prime must start synchronously in a gesture');
      this.paused = false; this.emit('playing');
      if (!delayedPrime) { this.primed = true; return Promise.resolve(); }
      const prime = this.prime = defer();
      return prime.promise;
    }
    if (this.blockOnce || !this.primed && !gesture) {
      this.blockOnce = false; this.paused = true;
      return Promise.reject(Object.assign(new Error('Gesture required'), { name: 'NotAllowedError' }));
    }
    assert(this.value.startsWith('blob:'), 'silent bytes cannot masquerade as a downloaded track');
    this.paused = false; this.emit('playing'); return this.delayedTrack?.promise ?? Promise.resolve();
  }
  finishPrime(success = true) {
    const prime = this.prime; assert(prime); this.prime = null;
    if (success) { this.primed = true; prime.resolve(); }
    else prime.reject(new Error('Prime blocked'));
  }
}
class Gain {
  gain = { value: 0, cancelScheduledValues(_at: number) {}, setValueAtTime(value: number, _at: number) { this.value = value; },
    linearRampToValueAtTime(value: number, _at: number) { this.value = value; } };
  connect(_node: unknown) { return this; }
}
const context = { currentTime: 1, createGain: () => new Gain(), createMediaElementSource: (_audio: unknown) => ({ connect: (_node: unknown) => ({ connect(_bus: unknown) {} }) }) };

Object.assign(globalThis, {
  Audio: FakeAudio,
  window: { setTimeout(run: () => void) { const id = ++nextTimer; timers.set(id, run); return id; } },
  clearTimeout(id: number) { timers.delete(id); },
  __musicRead(url: string) { const pending = defer<ArrayBuffer>(); downloads.push({ url, pending }); return pending.promise; },
});
URL.createObjectURL = () => `blob:music-check-${++nextBlob}`;
URL.revokeObjectURL = url => { revoked.push(url); };

const temporary = await mkdtemp(join(tmpdir(), 'campus-music-unlock-'));
const checks: string[] = [];
try {
  const output = join(temporary, 'music.mjs');
  await build({ entryPoints: [resolve('apps/client/src/audio/CampusMusic.ts')], outfile: output, bundle: true,
    platform: 'node', format: 'esm', target: 'es2022', define: { 'import.meta.env.BASE_URL': '"/"' },
    plugins: [{ name: 'controlled-public-audio', setup(builder) {
      builder.onResolve({ filter: /staticAssets$/ }, () => ({ path: 'audio-download', namespace: 'audio-qa' }));
      builder.onLoad({ filter: /.*/, namespace: 'audio-qa' }, () => ({ contents: 'export const assetBytes = url => globalThis.__musicRead(url);', loader: 'js' }));
    } }] });
  const { CampusMusic } = await import(pathToFileURL(output).href);
  const create = () => {
    const start = FakeAudio.all.length;
    const player = new CampusMusic(context, {}, () => {});
    return { player, decks: FakeAudio.all.slice(start) };
  };
  const finishDownloads = (from: number) => downloads.slice(from).forEach(download => download.pending.resolve(new Uint8Array([1, 2, 3]).buffer));

  const first = create(); let from = downloads.length;
  tap(() => { first.player.unlock(); first.player.setEnabled(true); });
  assert(first.decks.every(deck => deck.prime && deck.calls[0].gesture));
  finishDownloads(from); await flush();
  assert(first.decks[0].src.startsWith('data:audio/wav')); assert.equal(first.player.inspect().playing, false);
  first.player.select('morning-brew');
  first.player.setEnabled(false);
  assert(first.decks.every(deck => deck.prime));
  first.decks.forEach(deck => deck.finishPrime()); finishDownloads(from); await flush();
  assert(first.decks.every(deck => !deck.src)); assert.equal(first.player.inspect().status, 'paused');
  checks.push('both elements prime synchronously; download, switch and disable preserve pending prime');

  const shared = create(); from = downloads.length;
  tap(() => { shared.player.unlock(); shared.player.setEnabled(true); });
  tap(() => shared.player.unlock());
  shared.player.setEnabled(false); shared.player.setEnabled(true);
  assert.equal(downloads.length - from, 1, 'resume must share the unfinished current track download');
  finishDownloads(from); await flush();
  shared.decks.forEach(deck => deck.finishPrime()); await flush();
  assert.equal(shared.player.inspect().playing, true);
  assert.equal(shared.decks[0].calls.filter(call => call.src.startsWith('blob:')).length, 1);
  checks.push('gestures and disable/resume share the current unfinished download');

  const latePrime = create(); from = downloads.length;
  tap(() => { latePrime.player.unlock(); latePrime.player.setEnabled(true); });
  latePrime.player.select('morning-brew'); finishDownloads(from); await flush();
  latePrime.decks[1].finishPrime(); await flush();
  assert.equal(latePrime.player.inspect().playing, true);
  const newSource = latePrime.decks[1].src;
  latePrime.decks[0].finishPrime(); await flush();
  assert.equal(latePrime.decks[1].src, newSource); assert.equal(latePrime.decks[1].paused, false);
  checks.push('late silent prime cannot replace or pause the newer selected deck');

  from = downloads.length; first.player.setEnabled(true); finishDownloads(from); await flush();
  assert.equal(first.player.inspect().track, 'morning-brew'); assert.equal(first.player.inspect().playing, true);
  const source = first.decks[1].src, downloadCount = downloads.length;
  first.player.setEnabled(false); first.player.setEnabled(true); await flush();
  assert.equal(first.decks[1].src, source); assert.equal(downloads.length, downloadCount);
  checks.push('resume keeps the downloaded selected track');

  const blocked = create(); from = downloads.length;
  tap(() => { blocked.player.unlock(); blocked.player.setEnabled(true); });
  blocked.decks.forEach(deck => deck.finishPrime(false)); finishDownloads(from); await flush();
  assert.equal(blocked.player.inspect().status, 'error');
  const blockedSource = blocked.decks[0].src, blockedCount = downloads.length;
  tap(() => blocked.player.unlock());
  assert.equal(blocked.decks[0].calls.at(-1)?.gesture, true);
  await flush();
  assert.equal(blocked.player.inspect().playing, true); assert.equal(blocked.player.inspect().track, 'spring-morning');
  assert.equal(blocked.decks[0].src, blockedSource); assert.equal(downloads.length, blockedCount);
  if (blocked.decks[1].prime) blocked.decks[1].finishPrime(); await flush();
  checks.push('NotAllowedError retries the same downloaded track synchronously in the next gesture');

  delayedPrime = false;
  const race = create(); from = downloads.length;
  tap(() => { race.player.unlock(); race.player.setEnabled(true); }); await flush();
  race.player.select('morning-brew'); race.player.select('cozy-tavern');
  finishDownloads(from); await flush();
  assert.equal(race.player.inspect().track, 'cozy-tavern');
  assert.equal(race.decks[0].calls.filter(call => call.src.startsWith('blob:')).length, 1);
  assert.equal(race.decks[1].calls.filter(call => call.src.startsWith('blob:')).length, 0);
  assert.equal(race.player.inspect().playing, true);
  checks.push('rapid track changes ignore obsolete download completions');

  const cancelled = create(); from = downloads.length;
  tap(() => { cancelled.player.unlock(); cancelled.player.setEnabled(true); }); await flush();
  cancelled.player.setEnabled(false); finishDownloads(from); await flush();
  assert.equal(cancelled.player.inspect().status, 'paused'); assert(cancelled.decks.every(deck => !deck.src));
  checks.push('disabled generation cannot install a late completed track');

  const latePlay = create(); from = downloads.length;
  tap(() => { latePlay.player.unlock(); latePlay.player.setEnabled(true); }); await flush();
  const oldPlay = latePlay.decks[0].delayedTrack = defer(); finishDownloads(from); await flush();
  const obsoleteSource = latePlay.decks[0].src;
  latePlay.player.select('morning-brew');
  from = downloads.length; latePlay.player.select('cozy-tavern');
  latePlay.decks[0].delayedTrack = null; finishDownloads(from); await flush();
  assert.equal(latePlay.player.inspect().track, 'cozy-tavern'); assert.notEqual(latePlay.decks[0].src, obsoleteSource);
  latePlay.player.select('pumpkin-patch');
  assert.equal(latePlay.decks[0].paused, false);
  oldPlay.resolve(); await flush();
  assert.equal(latePlay.decks[0].paused, false, 'an obsolete play promise must not pause a reused deck');
  checks.push('obsolete play completion cannot pause a deck reused for a newer song');

  const crossfade = create(); from = downloads.length;
  tap(() => { crossfade.player.unlock(); crossfade.player.setEnabled(true); }); await flush(); finishDownloads(from); await flush();
  const oldSource = crossfade.decks[0].src;
  from = downloads.length; crossfade.player.select('morning-brew'); finishDownloads(from); await flush();
  assert.equal(crossfade.decks[0].paused, false);
  const staleTimer = [...timers.values()].at(-1); assert(staleTimer);
  crossfade.player.setEnabled(false); crossfade.player.setEnabled(true); await flush();
  staleTimer(); assert.equal(crossfade.decks[0].src, oldSource);
  const currentTimer = [...timers.values()].at(-1); assert(currentTimer); currentTimer();
  assert.equal(crossfade.decks[0].src, ''); assert(revoked.includes(oldSource));
  checks.push('crossfade retains the old deck until the current generation finishes');

  const sound = await readFile(resolve('apps/client/src/audio/Sound.ts'), 'utf8');
  const startMethod = sound.slice(sound.indexOf('  private start()'), sound.indexOf('  private renderMusic()'));
  assert.equal((startMethod.match(/(?:musicPlayer\?\.unlock\(\)|musicPlayer\.unlock\(\))/g) ?? []).length, 2);
  checks.push('Sound routes initial and subsequent gestures to campus music unlock');
  console.log(JSON.stringify({ passed: checks.length, checks,
    limits: 'Production CampusMusic class with controlled downloads, media permission promises and timers; not Safari, a physical phone or audible playback verification.' }, null, 2));
} finally { await rm(temporary, { recursive: true, force: true }); }
