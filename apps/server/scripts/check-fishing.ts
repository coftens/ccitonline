/** Full fishing loop and server-side abuse checks on an isolated in-memory database. */
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import {
  World, Interiors, FISHING_ANNOUNCEMENT_IDS, FISHING_HUT, FISHING_NODES, FISHING_LOOT, FISH_SPECIES, ITEM_BY_ID, blockFishingHut, nearFishingWater,
  type CampusMeta, type FishingSession,
} from '@cziu/shared';
import { Store } from '../src/store';
import { Game, type Pos } from '../src/game';
import { Semester } from '../src/semester';
import { Fishing, type FishingResult } from '../src/fishing';

const dir = mkdtempSync(join(tmpdir(), 'cziu-fishing-')), store = new Store(':memory:');
const meta = JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json', import.meta.url), 'utf8')) as CampusMeta;
const world = new World(meta, new Uint8Array(inflateSync(readFileSync(new URL('../../client/public/campus/campus.bin', import.meta.url)))));
blockFishingHut(world);
const ints = new Interiors(JSON.parse(readFileSync(new URL('../../client/public/campus/interiors.json', import.meta.url), 'utf8')));
const game = new Game(store.db, meta, dir), sem = new Semester(store.db, meta, ints, game, () => null);
let now = 1_000_000, random = .01, checks = 0;
const fishing = new Fishing(store.db, game, world, () => now, () => random);
game.fishingOf = id => fishing.state(id); game.semOf = id => sem.state(id);
const registration = store.register('fishingcheck', randomUUID(), '钓鱼测试员', '');
if (typeof registration === 'string') throw new Error(registration);
const id = registration.account.id;
const shore: Pos = { x: 440, y: 462, b: null }, counter: Pos = { x: FISHING_HUT.x, y: FISHING_HUT.y + 2, b: null };
const check = (name: string, run: () => void) => { run(); console.log(`PASS ${name}`); checks++; };
const ready = () => { now += 400; };
const cast = (): FishingSession => {
  ready(); const result = fishing.handle(id, { t: 'fishing', op: 'cast' }, shore);
  assert.equal(result.message?.session?.phase, 'waiting', JSON.stringify(result));
  assert.equal(result.announcement, undefined);
  return result.message!.session!;
};
const hook = (): FishingSession => {
  now += 8000; const bite = fishing.tick(id, shore);
  assert.equal(bite.message?.session?.phase, 'bite');
  const hooked = fishing.handle(id, { t: 'fishing', op: 'reel' }, shore);
  assert.equal(hooked.message?.session?.phase, 'fighting');
  return hooked.message!.session!;
};
const fight = (strategy: 'hold' | 'release' | 'smart'): { result: FishingResult; seconds: number } => {
  let session = hook(), result: FishingResult = {}, pulling = false;
  const started = now;
  for (let i = 0; i < 500; i++) {
    if (strategy === 'smart') {
      if (session.tension > .62 || session.fishPower > .65) pulling = false;
      else if (session.tension < .42) pulling = true;
    } else pulling = strategy === 'hold';
    fishing.handle(id, { t: 'fishing', op: 'fight', reeling: pulling }, shore);
    now += 200;
    result = fishing.tick(id, shore);
    if (result.message?.session === null) return { result, seconds: (now - started) / 1000 };
    assert.equal(result.announcement, undefined, 'An unsettled catch must not be announced');
    if (result.message?.session) session = result.message.session;
  }
  throw new Error('Fight never ended');
};

try {
  check('catalogue has 12 fish including exactly 3 rare fish; every catch is a priced inventory item', () => {
    assert.equal(FISH_SPECIES.length, 12); assert.equal(FISH_SPECIES.filter(f => f.rarity === 'rare').length, 3);
    assert.deepEqual([...FISHING_ANNOUNCEMENT_IDS].sort(), [...FISH_SPECIES].sort((a, b) => a.weight - b.weight).slice(0, 2).map(f => f.id).sort());
    assert.equal(new Set(FISHING_LOOT.map(d => d.id)).size, FISHING_LOOT.length);
    for (const d of FISHING_LOOT) { assert(d.price > 0); assert(ITEM_BY_ID[d.id]); }
    assert(nearFishingWater(world, shore.x, shore.y));
    assert.equal(nearFishingWater(world, FISHING_HUT.x, FISHING_HUT.y - 2), null);
    assert.equal(nearFishingWater(world, NaN, 0), null);
  });
  check('remote casting, bridge casting, indoor casting and casting without a rod cannot consume bait', () => {
    for (const pos of [counter, { ...shore, b: 'library' }, { x: 0, y: 0, b: null }]) {
      ready(); assert(!fishing.handle(id, { t: 'fishing', op: 'cast' }, pos).changed);
    }
    ready(); assert.match(fishing.handle(id, { t: 'fishing', op: 'cast' }, shore).toast!, /鱼竿/);
    const bridge = world.meta.labels.find(l => l.id === 'bridge_mid');
    if (bridge) assert.equal(nearFishingWater(world, bridge.x, bridge.y), null);
    assert.equal(game.count(id, 'fishing_bait'), 0);
  });
  check('free gathering is position-validated, rate-limited and persists the next collection time', () => {
    for (const node of FISHING_NODES) {
      ready(); assert.match(fishing.handle(id, { t: 'fishing', op: 'gather', node: node.id }, shore).toast!, /走近/);
      ready(); assert.match(fishing.handle(id, { t: 'fishing', op: 'gather', node: node.id }, { x: NaN, y: node.y, b: null }).toast!, /走近/);
      ready(); assert(fishing.handle(id, { t: 'fishing', op: 'gather', node: node.id }, { ...node, b: null }).changed);
      assert.equal(game.count(id, node.item), node.n);
      ready(); assert.match(fishing.handle(id, { t: 'fishing', op: 'gather', node: node.id }, { ...node, b: null }).toast!, /恢复/);
      assert(fishing.state(id).nodes[node.id] > now);
    }
  });
  check('rod and 8 bait can be crafted from free materials at level 0', () => {
    const pos = { ...shore, f: 0, sat: 0 };
    assert(sem.handle(id, { t: 'sem', op: 'craft', r: 'fishing_rod' }, pos).changed);
    assert(sem.handle(id, { t: 'sem', op: 'craft', r: 'fishing_bait' }, pos).changed);
    assert.equal(game.count(id, 'fishing_rod'), 1); assert.equal(game.count(id, 'fishing_bait'), 8);
    for (const material of ['bamboo', 'string', 'wire']) assert.equal(game.count(id, material), 0);
  });
  check('cast consumes exactly one bait; repeated cast and early hook cannot give an item', () => {
    const initial = game.count(id, 'fishing_bait'), s = cast();
    assert.equal(s.biteAt, 0); assert.equal(s.expiresAt, 0);
    assert.equal(game.count(id, 'fishing_bait'), initial - 1);
    assert(!fishing.handle(id, { t: 'fishing', op: 'cast' }, shore).changed);
    assert.equal(game.count(id, 'fishing_bait'), initial - 1);
    assert.match(fishing.handle(id, { t: 'fishing', op: 'reel' }, shore).toast!, /还没/);
    assert.equal(fishing.state(id).caught, 0); assert.equal(fishing.cancel(id).announcement, undefined);
  });
  check('moving and changing floors cancel a cast; late hooks escape; rod survives', () => {
    cast(); assert.equal(fishing.tick(id, { ...shore, x: shore.x + 2 }).message?.reason, 'cancel');
    cast(); assert.equal(fishing.tick(id, { ...shore, b: 'library' }).message?.reason, 'cancel');
    cast(); now += 8000; fishing.tick(id, shore); now += 4000;
    assert.equal(fishing.handle(id, { t: 'fishing', op: 'reel' }, shore).message?.reason, 'escape');
    assert.equal(game.count(id, 'fishing_rod'), 1);
  });
  game.give(id, 'fishing_bait', 100);
  check('hold/release settles the previous input first and rejects stale controls', () => {
    cast(); const first = hook(); now += 100;
    const held = fishing.handle(id, { t: 'fishing', op: 'fight', reeling: true, id: first.id, seq: 1 }, shore).message!.session!;
    assert(held.progress < first.progress && held.tension < first.tension, 'elapsed release time must not count as reeling');
    assert.equal(held.reeling, true); assert.equal(held.inputSeq, 1); assert.equal(held.sampleAt, now);
    now += 100;
    const released = fishing.handle(id, { t: 'fishing', op: 'fight', reeling: false, id: first.id, seq: 2 }, shore).message!.session!;
    assert(released.progress > held.progress && released.tension > held.tension, 'elapsed hold time must not count as release');
    assert.equal(released.inputSeq, 2); assert.equal(released.reeling, false);
    assert(!fishing.handle(id, { t: 'fishing', op: 'fight', reeling: true, id: first.id, seq: 1 }, shore).message);
    assert(!fishing.handle(id, { t: 'fishing', op: 'fight', reeling: true, id: 'old-session', seq: 3 }, shore).message);
    assert(!fishing.handle(id, { t: 'fishing', op: 'fight', reeling: true, id: first.id, seq: NaN }, shore).message);
    now += 100; const after = fishing.tick(id, shore).message!.session!;
    assert(after.progress < released.progress && after.tension < released.tension);
    fishing.cancel(id);
  });
  check('holding the reel continuously breaks the line before landing; no reward', () => {
    cast(); const outcome = fight('hold');
    assert.equal(outcome.result.message?.reason, 'snap'); assert.equal(fishing.state(id).caught, 0);
    assert.equal(outcome.result.announcement, undefined);
    console.log(`  continuous reel snapped after ${outcome.seconds}s`);
  });
  check('never reeling loses the catch from slack line; no reward', () => {
    cast(); const outcome = fight('release');
    assert.equal(outcome.result.message?.reason, 'escape'); assert.equal(fishing.state(id).caught, 0);
    assert.equal(outcome.result.announcement, undefined);
  });
  check('the two announcement fish never broadcast on cancellation, a snapped line or escape', () => {
    const total = FISHING_LOOT.reduce((sum, d) => sum + d.weight, 0);
    for (const item of FISHING_ANNOUNCEMENT_IDS) {
      const index = FISHING_LOOT.findIndex(d => d.id === item), loot = FISHING_LOOT[index];
      random = (FISHING_LOOT.slice(0, index).reduce((sum, d) => sum + d.weight, 0) + loot.weight / 2) / total;
      const before = game.count(id, item);
      cast(); assert.equal(fishing.cancel(id).announcement, undefined);
      for (const strategy of ['hold', 'release'] as const) {
        cast(); const outcome = fight(strategy);
        assert.equal(outcome.result.announcement, undefined);
        assert.equal(outcome.result.message?.result, undefined);
      }
      assert.equal(game.count(id, item), before);
    }
  });
  check('balanced reeling lands every fish, junk, treasure and material; rewards settle only once', () => {
    const total = FISHING_LOOT.reduce((sum, d) => sum + d.weight, 0);
    let accumulated = 0;
    for (const loot of FISHING_LOOT) {
      random = (accumulated + loot.weight / 2) / total; accumulated += loot.weight;
      const before = game.count(id, loot.id), count = fishing.state(id).caught;
      cast(); const outcome = fight('smart'), caught = outcome.result.message?.result;
      assert.equal(caught?.item, loot.id, JSON.stringify(outcome));
      assert.equal(caught?.coins, loot.price); assert.equal(game.count(id, loot.id), before + 1);
      assert.equal(fishing.state(id).caught, count + 1);
      const replay = fishing.tick(id, shore);
      assert.equal(replay.message, undefined); assert.equal(replay.announcement, undefined);
      assert.equal(game.count(id, loot.id), before + 1);
      assert.equal(fishing.state(id).record[loot.id].count, 1);
      if (['fish_star_arowana', 'fish_jade_king'].includes(loot.id)) assert.deepEqual(outcome.result.announcement, { item: loot.id, size: caught?.size });
      else assert.equal(outcome.result.announcement, undefined);
      if (caught?.size) {
        const fish = FISH_SPECIES.find(f => f.id === loot.id)!;
        assert(caught.size >= fish.minSize && caught.size <= fish.maxSize);
        assert.equal(caught.rare, fish.rarity === 'rare');
      }
      console.log(`  ${loot.name} landed in ${outcome.seconds}s`);
    }
    assert.equal(fishing.state(id).caught, FISHING_LOOT.length);
  });
  check('invalid quantities, remote sales and selling the rod never change inventory or coins', () => {
    const before = game.state(id)!;
    for (const n of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      ready(); assert(!fishing.handle(id, { t: 'fishing', op: 'sell', item: 'fish_crucian', n }, counter).changed);
    }
    ready(); assert(!fishing.handle(id, { t: 'fishing', op: 'sell' }, { ...shore, x: shore.x + 20 }).changed);
    ready(); assert(!fishing.handle(id, { t: 'fishing', op: 'sell', item: 'fishing_rod' }, counter).changed);
    ready(); assert(!fishing.handle(id, { t: 'fishing', op: 'sell', item: 'fish_crucian', n: 99 }, counter).changed);
    assert.deepEqual(game.state(id)!.bag, before.bag); assert.equal(game.state(id)!.coins, before.coins);
  });
  check('bulk sale prices exactly, preserves materials, rejects replay; individual materials remain sellable', () => {
    const before = game.state(id)!, expected = FISHING_LOOT.filter(d => d.kind !== 'material').reduce((sum, d) => sum + d.price * (before.bag[d.id] ?? 0), 0);
    ready(); assert(fishing.handle(id, { t: 'fishing', op: 'sell' }, counter).changed);
    assert.equal(game.state(id)!.coins, before.coins + expected);
    for (const d of FISHING_LOOT.filter(d => d.kind === 'material')) assert.equal(game.count(id, d.id), before.bag[d.id]);
    ready(); assert(!fishing.handle(id, { t: 'fishing', op: 'sell' }, counter).changed);
    assert.equal(game.state(id)!.coins, before.coins + expected);
    ready(); assert(fishing.handle(id, { t: 'fishing', op: 'sell', item: 'wire', n: 1 }, counter).changed);
    assert.equal(game.count(id, 'wire'), 0); assert.equal(game.count(id, 'fishing_rod'), 1);
  });
  check('stats, fish sizes, sale income and gathering cooldowns survive reloading', () => {
    const restored = new Fishing(store.db, game, world, () => now);
    assert.deepEqual(restored.state(id), fishing.state(id));
    assert.deepEqual(game.state(id)!.fishing, fishing.state(id));
    const node = FISHING_NODES[0]; now += node.cooldownMs;
    ready(); assert(restored.handle(id, { t: 'fishing', op: 'gather', node: node.id }, { ...node, b: null }).changed);
  });
  console.log(`${checks} fishing verification groups passed`);
} finally { store.db.close(); rmdirSync(dir); }
