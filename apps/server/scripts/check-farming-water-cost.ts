/** Real farming handlers and disposable SQLite state; no production players or data. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { FARM_AREA, FARM_CHARGE_MS, FARM_EPOCH, farmCellCenter, farmEnchantedFootprint, farmFootprint, type CampusMeta, type FarmEnchantment, type FarmMsg } from '@cziu/shared';
import { Store } from '../src/store';
import { Game, type Pos } from '../src/game';
import { Farming } from '../src/farming';

const dir = mkdtempSync(join(tmpdir(), 'cziu-water-count-'));
const out = resolve('output/farm-water-count-20261112');
const meta = JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json', import.meta.url), 'utf8')) as CampusMeta;
const store = new Store(join(dir, 'test.db'));
const game = new Game(store.db, meta, join(dir, 'photos'));
let now = FARM_EPOCH + 3_600_000, seq = 0;
const farm = new Farming(store.db, game, () => now);
const cases: string[] = [];
const gate: Pos = { ...FARM_AREA.gate, b: null };
const near = (c: number, r: number): Pos => ({ ...farmCellCenter(c, r), y: farmCellCenter(c, r).y + 1.3, b: null });
const request = (op: string, fields: Record<string, unknown> = {}): FarmMsg => ({ t: 'farm', op, rid: `water_${++seq}`, ...fields } as FarmMsg);
const call = (a: number, op: string, fields: Record<string, unknown> = {}, pos = gate, owner: number | null = a) => farm.handle(a, request(op, fields), pos, owner);
const waterLeft = (a: number) => farm.personal(a).waterLeft;
const hydration = (a: number) => ({
  ground: store.db.prepare('select c,r,watered_at,moist_until,retained_water from farm_plots where owner=? order by r,c').all(a),
  pots: store.db.prepare('select id,c,r,watered_at,moist_until,retained_water from farm_pots where owner=? order by r,c').all(a),
});
const account = (grade: number, left = 40) => {
  const result = store.register(`water_${++seq}`, randomUUID(), `浇水${seq}`, '');
  assert.notEqual(typeof result, 'string');
  if (typeof result === 'string') throw Error(result);
  const a = result.account.id;
  assert(call(a, 'claim', {}, gate, null).changed);
  for (const table of ['farm_debris', 'farm_plots']) store.db.prepare(`delete from ${table} where owner=?`).run(a);
  // Explicit metal-grade/water fixture; the actual watering uses ordinary owner handlers.
  store.db.prepare('update farm_accounts set water=?,water_left=? where acct=?').run(grade, left, a);
  return a;
};
const hoe = (a: number, c: number, r: number) => {
  now += 1000;
  const result = call(a, 'act', { tool: 'hoe', c, r, dir: 0 }, near(c, r));
  assert(result.changed, result.toast);
};
const fill = (a: number, c: number, r: number, grade: number, facing = 0) => {
  const cells = farmFootprint(c, r, facing, grade);
  for (const [x, y] of cells) hoe(a, x, y);
  return cells;
};
const water = (a: number, c: number, r: number, grade: number, facing = 0, pot?: { id: string; plantId: string | null }) => {
  now += 1000;
  const fields = { tool: 'water', c, r, dir: facing, toolRevision: farm.mastery.tools(a).water.revision };
  assert.deepEqual(call(a, 'start', fields, near(c, r)), {});
  now += grade * FARM_CHARGE_MS + 1;
  const msg = request(pot ? 'pot-act' : 'act', { ...fields, ...(pot ? { id: pot.id, plantId: pot.plantId } : {}) }), pos = near(c, r);
  return { result: farm.handle(a, msg, pos, a), msg, pos };
};
const equip = (a: number, effect: FarmEnchantment | null) => {
  const result = call(a, 'tool-enchant', { tool: 'water', effect, expectedGrade: 4, expectedRevision: farm.mastery.tools(a).water.revision }, { x: 355, y: 122, b: null }, null);
  assert(result.changed, result.toast);
};
const enchantmentStock = (a: number) => {
  // Existing mastery regression uses the same explicit legacy-XP eligibility fixture.
  store.db.prepare('update farm_accounts set xp=25000 where acct=?').run(a);
  store.db.prepare('delete from farm_mastery where owner=?').run(a);
  game.give(a, 'farm_refined_quartz', 6);
  game.give(a, 'farm_gold_bar', 3);
  game.addCoins(a, 100);
};
const check = (name: string, run: () => void) => {
  run();
  cases.push(name);
  console.log(`PASS ${name}`);
};

try {
  check('copper charge waters three living crops and spends three water in the stored and client-facing state', () => {
    const a = account(1), cells = fill(a, 20, 20, 1);
    assert.equal(cells.length, 3);
    game.give(a, 'seed_cabbage', 3);
    for (const [c, r] of cells) {
      now += 1000;
      const planted = call(a, 'act', { tool: 'seed', crop: 'cabbage', item: 'seed_cabbage', c, r, dir: 0 }, near(c, r));
      assert(planted.changed, planted.toast);
    }
    const before = waterLeft(a), { result } = water(a, 20, 20, 1);
    assert.equal(result.effect?.cells.length, 3);
    assert.equal(before - waterLeft(a), 3);
    const view = farm.view(a, a);
    assert.equal(view.tools.waterLeft, before - 3);
    assert(view.plots.every(p => (p.moistUntil ?? 0) > now));
  });

  check('all five ordinary charge ranges spend one water for each successful cell in all four directions', () => {
    for (const [grade, count] of [1, 3, 5, 9, 18].entries()) {
      for (const facing of [0, 1, 2, 3]) {
        const a = account(grade), cells = fill(a, 40, 20, grade, facing);
        assert.equal(cells.length, count);
        const before = waterLeft(a), { result, msg, pos } = water(a, 40, 20, grade, facing);
        assert.equal(result.effect?.cells.length, count, `${grade}/${facing}`);
        assert.equal(new Set(result.effect!.cells.map(cell => cell.join(','))).size, count);
        assert.equal(before - waterLeft(a), count, `${grade}/${facing}`);
        assert.equal(farm.view(a, a).tools.waterLeft, before - count);
        now += 1000;
        assert(!farm.handle(a, msg, pos, a).changed);
        assert.equal(waterLeft(a), before - count);
        assert(!water(a, 40, 20, grade, facing).result.changed);
        assert.equal(waterLeft(a), before - count);
      }
    }
  });

  check('two water cannot partly water three dry cells; exact three water succeeds without going negative', () => {
    const a = account(1, 2);
    fill(a, 20, 20, 1);
    const before = hydration(a), rejected = water(a, 20, 20, 1).result;
    assert(!rejected.changed);
    assert.match(rejected.toast!, /本次需要3份水/);
    assert.equal(rejected.effect, undefined);
    assert.equal(waterLeft(a), 2);
    assert.deepEqual(hydration(a), before);
    store.db.prepare('update farm_accounts set water_left=3 where acct=?').run(a);
    assert.equal(water(a, 20, 20, 1).result.effect?.cells.length, 3);
    assert.equal(waterLeft(a), 0);
    assert.equal(farm.view(a, a).tools.waterLeft, 0);
  });

  check('empty positions in an eighteen-cell preview spend nothing; three actual plots spend three', () => {
    const a = account(4, 3);
    for (const [c, r] of [[40, 20], [39, 20], [41, 25]]) hoe(a, c, r);
    const result = water(a, 40, 20, 4).result;
    assert.equal(result.effect?.cells.length, 3);
    assert.equal(waterLeft(a), 0);
    assert.equal(farm.view(a, a).plots.length, 3);
  });

  check('mixed pots and soil charge only eight dry surfaces, preserve wet soil and never charge covered ground twice', () => {
    const a = account(3, 40);
    fill(a, 20, 20, 3);
    game.give(a, 'farm_garden_pot');
    const placed = call(a, 'pot-place', { c: 20, r: 20 }, near(20, 20));
    assert(placed.changed, placed.toast);
    const pot = farm.view(a, a).pots![0];
    assert.equal(water(a, 19, 20, 0).result.effect?.cells.length, 1);
    const wetBefore = store.db.prepare('select moist_until from farm_plots where owner=? and c=19 and r=20').get(a);
    store.db.prepare('update farm_accounts set water_left=7 where acct=?').run(a);
    const before = hydration(a), rejected = water(a, 20, 20, 3, 0, pot).result;
    assert(!rejected.changed);
    assert.match(rejected.toast!, /本次需要8份水/);
    assert.equal(waterLeft(a), 7);
    assert.deepEqual(hydration(a), before);
    store.db.prepare('update farm_accounts set water_left=8 where acct=?').run(a);
    const result = water(a, 20, 20, 3, 0, pot).result;
    assert.equal(result.effect?.cells.length, 8);
    assert.equal(new Set(result.effect!.cells.map(cell => cell.join(','))).size, 8);
    assert.equal(waterLeft(a), 0);
    assert.equal(farm.view(a, a).tools.waterLeft, 0);
    assert.deepEqual(store.db.prepare('select moist_until from farm_plots where owner=? and c=19 and r=20').get(a), wetBefore);
    assert.equal(store.db.prepare('select moist_until from farm_plots where owner=? and c=20 and r=20').get(a)!.moist_until, 0);
    assert((store.db.prepare('select moist_until from farm_pots where owner=?').get(a)!.moist_until as number) > now);
    assert(!water(a, 20, 20, 3, 0, pot).result.changed);
    assert.equal(waterLeft(a), 0);
  });

  check('a living water-free fiber plant inside a three-cell charge is skipped and only two dry plots spend water', () => {
    const a = account(1, 2);
    fill(a, 20, 20, 1);
    game.give(a, 'seed_fiber');
    now += 1000;
    const planted = call(a, 'act', { tool: 'seed', crop: 'fiber', item: 'seed_fiber', c: 20, r: 20, dir: 0 }, near(20, 20));
    assert(planted.changed, planted.toast);
    const result = water(a, 20, 20, 1).result;
    assert.equal(result.effect?.cells.length, 2);
    assert(!result.effect!.cells.some(([c, r]) => c === 20 && r === 20));
    assert.equal(waterLeft(a), 0);
    assert.equal(store.db.prepare('select moist_until from farm_plots where owner=? and c=20 and r=20').get(a)!.moist_until, 0);
  });

  check('reaching still spends three for an ordinary charge and retains its documented six-water fifth-grade exception', () => {
    const a = account(4, 10);
    enchantmentStock(a);
    equip(a, 'reaching');
    fill(a, 20, 20, 1);
    assert.equal(water(a, 20, 20, 1).result.effect?.cells.length, 3);
    assert.equal(waterLeft(a), 7);
    const cells = farmEnchantedFootprint(40, 20, 0, 5, 'reaching');
    assert.equal(cells.length, 25);
    for (const [c, r] of cells) hoe(a, c, r);
    assert.equal(water(a, 40, 20, 5).result.effect?.cells.length, 25);
    assert.equal(waterLeft(a), 1);
  });

  check('bottomless still waters eighteen cells with zero stored water and removing it preserves that zero', () => {
    const a = account(4, 0);
    enchantmentStock(a);
    equip(a, 'bottomless');
    fill(a, 40, 20, 4);
    assert.equal(water(a, 40, 20, 4).result.effect?.cells.length, 18);
    assert.equal(waterLeft(a), 0);
    equip(a, null);
    assert.equal(waterLeft(a), 0);
    assert.equal(farm.view(a, a).tools.waterLeft, 0);
  });

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'water-cost-report.json'), JSON.stringify({ passed: true, groups: cases.length, cases,
    limits: ['Real farming handlers and SQLite with explicit metal-grade/water fixtures and a controlled server clock.',
      'No browser input, physical-device or production verification claim.'] }, null, 2) + '\n');
  console.log(`${cases.length} water accounting groups passed`);
} finally {
  store.db.close();
  const target = resolve(dir);
  assert(target.startsWith(resolve(tmpdir()) + sep) && basename(target).startsWith('cziu-water-count-'));
  rmSync(target, { recursive: true, maxRetries: 20, retryDelay: 100 });
}
