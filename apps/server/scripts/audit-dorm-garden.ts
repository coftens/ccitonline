/** Independent migration/protocol/time/location audit. All accounts, supplies and positions are isolated fixtures. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join, basename, sep } from 'node:path';
import { FARM_AREA, FARM_EPOCH, FARM_DAY_MS, FARM_GREENHOUSE_B, FARM_XP_LEVELS, Interiors, farmCellCenter, farmCellSpace, listDormGardenAnchors, type CampusMeta, type InteriorsData, type GardenMsg, type GardenPotLocation, type FarmMsg } from '@cziu/shared';
import { Store } from '../src/store';
import { Game, type Pos } from '../src/game';
import { Farming } from '../src/farming';
import { migrateGardenPotLocations } from '../src/gardenMigration';
import { potLocation } from '../src/gardenLocations';
import type { AnyPotRow } from '../src/farmingPots';
import type { GardenActor } from '../src/garden';

const dir = mkdtempSync(join(tmpdir(), 'cziu-garden-independent-')), out = resolve('output/dorm-garden-independent');
const meta = JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json', import.meta.url), 'utf8')) as CampusMeta;
const interiorData = JSON.parse(readFileSync(new URL('../../client/public/campus/interiors.json', import.meta.url), 'utf8')) as InteriorsData;
const interiors = new Interiors(interiorData), room = { b: 'dorm_12', f: 0, room: 2 }, anchor = listDormGardenAnchors(interiors, room)[0];
let now = FARM_EPOCH + 26 * FARM_DAY_MS + 3600000, sequence = 0;
const store = new Store(join(dir, 'audit.db')), db = store.db, game = new Game(db, meta, join(dir, 'photos')), farm = new Farming(db, game, () => now);
farm.garden.setInteriors(interiors);
const results: { name: string; passed: boolean; error?: string }[] = [];
const test = (name: string, body: () => void) => { try { body(); results.push({ name, passed: true }); console.log(`PASS ${name}`); } catch (e) { results.push({ name, passed: false, error: String(e) }); console.log(`FAIL ${name}: ${String(e)}`); } };
const field = (c = 20, r = 20): GardenPotLocation => ({ kind: 'farm', space: 'field', c, r });
const dorm = (): GardenPotLocation => ({ kind: 'dorm', ...room, anchor: 'desk-a' });
const pos = (location: GardenPotLocation): Pos => location.kind === 'dorm' ? { ...anchor.interactionPoint, b: location.b, f: location.f } : { ...farmCellCenter(location.c, location.r), y: farmCellCenter(location.c, location.r).y + 1.3, b: location.space === 'greenhouse' ? FARM_GREENHOUSE_B : null };
const actor = (owner: number, location: GardenPotLocation): GardenActor => ({ owner, controller: `audit:${owner}`, playerId: owner, pos: pos(location), farmOwner: location.kind === 'farm' ? owner : null, farmSpace: location.kind === 'farm' ? location.space : 'field', mounted: false });
const g = (owner: number, location: GardenPotLocation, op: string, fields: Record<string, unknown> = {}) => farm.garden.handle(actor(owner, location), { t: 'garden', op, rid: `audit_${++sequence}`, ...fields } as GardenMsg);
const f = (owner: number, op: string, fields: Record<string, unknown> = {}, location = field()) => farm.handle(owner, { t: 'farm', op, rid: `farm_${++sequence}`, ...fields } as FarmMsg, op === 'claim' ? { ...FARM_AREA.gate, b: null } : pos(location), op === 'claim' ? null : owner, location.kind === 'farm' ? location.space : 'field', { controller: `audit:${owner}` });
const pot = (owner: number, id: string) => db.prepare('select * from farm_pots where owner=? and id=?').get(owner, id) as unknown as AnyPotRow;
const bag = (owner: number) => JSON.parse((db.prepare('select bag from accounts where id=?').get(owner) as { bag: string }).bag);
const fields = (owner: number, id: string) => { const p = pot(owner, id); return { id, location: potLocation(p), expectedRevision: p.revision, plantId: p.plant_id }; };
const start = (owner: number, id: string) => { const p = pot(owner, id), r = g(owner, potLocation(p), 'move-begin', fields(owner, id)); assert(r.ok, r.toast); return r.state!.intent!; };
const move = (owner: number, id: string, location: GardenPotLocation) => { const intent = start(owner, id), result = g(owner, location, 'move-commit', { intentId: intent.id, target: location }); assert(result.ok, result.toast); return pot(owner, id); };
const setup = () => {
 const account = store.register(`garden_audit_${++sequence}`, randomUUID(), `审计${sequence}`, ''); if (typeof account === 'string') throw Error(account); const owner = account.account.id;
 assert(f(owner, 'claim').changed); for (const table of ['farm_plots', 'farm_debris']) db.prepare(`delete from ${table} where owner=?`).run(owner);
 db.prepare('update farm_accounts set xp=?,greenhouse_owned=1,greenhouse_version=1 where acct=?').run(FARM_XP_LEVELS[10], owner);
 assert(g(owner, dorm(), 'bind', { ...room, expectedRevision: 0 }).ok); game.give(owner, 'farm_garden_pot'); assert(f(owner, 'pot-place', { c: 20, r: 20 }).changed);
 return { owner, id: (db.prepare('select id from farm_pots where owner=?').get(owner) as { id: string }).id };
};
const tea = (owner: number, id: string) => db.prepare('select * from farm_tea_bushes where owner=? and pot_id=?').get(owner, id) as { id: string; revision: number; leaf_count: number; last_yield_day: number; last_at: number };
const addTea = (owner: number, id: string) => { game.give(owner, 'farm_tea_sapling'); const r = g(owner, dorm(), 'tea-plant', { ...fields(owner, id), item: 'farm_tea_sapling' }); assert(r.ok, r.toast); };

function legacy() {
 const d = new DatabaseSync(':memory:'); d.exec(`pragma foreign_keys=on;
 create table farm_pots(owner integer not null,id text primary key,c integer not null,r integer not null,plant_id text,crop text,cycle text not null default '',planted_at integer not null default 0,watered_at integer not null default 0,ready_at integer not null default 0,growth_ms real not null default 0,growth_target_ms real not null default 0,growth_at integer not null default 0,moist_until integer not null default 0,withered_at integer not null default 0,harvest_count integer not null default 0,stolen integer not null default 0,fertilizer text,sim_at integer not null,retained_water integer not null default 0,seed_source text,revision integer not null default 0,unique(owner,c,r));
 create table farm_tea_bushes(owner integer,id text primary key,pot_id text,c integer,r integer);
 insert into farm_pots(owner,id,c,r,sim_at) values(1,'original',20,20,123);`); return d;
}
try {
 for (const action of ['CASCADE', 'SET NULL', 'NO ACTION']) test(`migration preserves incoming FK ${action} rows or rolls back intact`, () => {
  const d = legacy(); try { d.exec(`create table external_pot_receipt(id text primary key,pot text references farm_pots(id) on delete ${action});insert into external_pot_receipt values('receipt','original');`);
   const before = d.prepare('select * from external_pot_receipt').all(), original = d.prepare('select * from farm_pots').get(); let rejected = false;
   try { migrateGardenPotLocations(d); } catch { rejected = true; }
   assert.deepEqual(d.prepare('select * from external_pot_receipt').all(), before, 'migration altered dependent receipts');
   assert.equal(d.prepare('select id from farm_pots').get()!.id, 'original'); assert.deepEqual(d.prepare('pragma foreign_key_check').all(), []);
   if (rejected) { assert.deepEqual(d.prepare('select * from farm_pots').get(), original); assert(!d.prepare("select 1 from sqlite_master where name='garden_schema'").get()); }
  } finally { d.close(); }
 });
 test('unknown garden operation cannot harvest valid private tea', () => {
  const { owner, id } = setup(); move(owner, id, dorm()); addTea(owner, id);
  db.prepare('update farm_tea_bushes set mature_at=?,planted_at=?,last_at=?,last_yield_day=26,leaf_count=2 where pot_id=?').run(now - 1, now - 7 * 3600000, now, id);
  const t = tea(owner, id), inventory = bag(owner), response = g(owner, dorm(), 'unknown-from-network', { ...fields(owner, id), teaId: t.id, expectedTeaRevision: t.revision });
  assert.equal(response.ok, false); assert.deepEqual(bag(owner), inventory); assert.deepEqual(tea(owner, id), t);
 });
 test('mature tea display does not regress to seedling after a server-clock rollback', () => {
  const { owner, id } = setup(); move(owner, id, dorm()); addTea(owner, id); const plantedAt = now;
  now += 7 * 3600000; const mature = g(owner, dorm(), 'state').state!.pots[0].contents.tea!; assert.equal(mature.stage, 4); const stored = tea(owner, id);
  now = plantedAt + 3600000; const rolled = g(owner, dorm(), 'state').state!.pots[0].contents.tea!;
  assert.equal(rolled.stage, 4); assert.notEqual(rolled.status, 'growing'); assert.equal(tea(owner, id).last_at, stored.last_at); assert.equal(rolled.leafCount, mature.leafCount);
  now = plantedAt + 7 * 3600000;
 });
 test('source outdoor season boundary settles before entering a dorm and a withered crop stays withered', () => {
  now = FARM_EPOCH + 7 * FARM_DAY_MS - 60000; const { owner, id } = setup(); game.give(owner, 'seed_cauliflower');
  assert(f(owner, 'pot-seed', { id, item: 'seed_cauliflower', crop: 'cauliflower' }).changed);
  const intent = start(owner, id), plantId = pot(owner, id).plant_id; now += 90000;
  const moved = g(owner, dorm(), 'move-commit', { intentId: intent.id, target: dorm() }); assert(moved.ok, moved.toast);
  assert.equal(pot(owner, id).withered_at, FARM_EPOCH + 7 * FARM_DAY_MS); assert.equal(pot(owner, id).plant_id, plantId);
  assert(!g(owner, dorm(), 'pot-water', fields(owner, id)).ok); assert(pot(owner, id).withered_at);
 });
 test('maturing across a winter yield boundary cannot backfill an outdoor winter leaf after moving indoors', () => {
  now = FARM_EPOCH + 26 * FARM_DAY_MS - 60000; const { owner, id } = setup(); game.give(owner, 'farm_tea_sapling'); assert(f(owner, 'tea-plant', { potId: id }).changed);
  db.prepare('update farm_tea_bushes set planted_at=?,mature_at=?,last_at=?,last_yield_day=25,leaf_count=0 where pot_id=?').run(now - 7 * 3600000, now - 3600000, now, id);
  const intent = start(owner, id); now += 90000; const moved = g(owner, dorm(), 'move-commit', { intentId: intent.id, target: dorm() }); assert(moved.ok, moved.toast);
  assert.equal(tea(owner, id).leaf_count, 0); assert.equal(tea(owner, id).last_yield_day, 26);
  now += 1000; assert.equal(g(owner, dorm(), 'state').state!.pots[0].contents.tea!.leafCount, 0);
  now = FARM_EPOCH + 27 * FARM_DAY_MS + 1000; assert.equal(g(owner, dorm(), 'state').state!.pots[0].contents.tea!.leafCount, 1);
 });
 test('rejected outdoor destination retains the same live pot and permits a fresh valid destination', () => {
  now = FARM_EPOCH + 3600000; const { owner, id } = setup(); move(owner, id, dorm()); game.give(owner, 'seed_cactus'); assert(g(owner, dorm(), 'pot-seed', { ...fields(owner, id), item: 'seed_cactus', crop: 'cactus' }).ok);
  const intent = start(owner, id), inventory = bag(owner), source = pot(owner, id); now += 60000;
  const rejected = g(owner, field(), 'move-commit', { intentId: intent.id, target: field() }); assert(!rejected.ok); assert.equal(rejected.state!.intent!.id, intent.id); assert.equal(pot(owner, id).dorm_anchor, 'desk-a'); assert.equal(pot(owner, id).plant_id, source.plant_id); assert.deepEqual(bag(owner), inventory);
  const target: GardenPotLocation = { kind: 'farm', space: 'greenhouse', c: 100, r: 3 }; const accepted = g(owner, target, 'move-commit', { intentId: intent.id, target }); assert(accepted.ok, accepted.toast); assert.equal(pot(owner, id).farm_space, 'greenhouse');
 });
 test('live assets on a missing desk continue indoor dry-time rules and ordinary access remains closed', () => {
  const { owner, id } = setup(); move(owner, id, dorm()); game.give(owner, 'seed_strawberry'); assert(g(owner, dorm(), 'pot-seed', { ...fields(owner, id), item: 'seed_strawberry', crop: 'strawberry' }).ok);
  const changed = new Interiors(structuredClone(interiorData)), floor = changed.floor(room.b, room.f)!, index = floor.items.findIndex(i => i.t === 'dorm_desk' && i.x === anchor.desk.x && i.y === anchor.desk.y); floor.items.splice(index, 1); farm.garden.setInteriors(changed);
  try { const source = pot(owner, id); now += 2 * FARM_DAY_MS; const state = g(owner, dorm(), 'state').state!; assert.equal(state.pots[0].access, 'anchor-unavailable'); assert.equal(pot(owner, id).growth_ms, 0); assert.equal(pot(owner, id).withered_at, 0); assert.equal(pot(owner, id).plant_id, source.plant_id); assert(!g(owner, dorm(), 'pot-water', fields(owner, id)).ok); }
  finally { farm.garden.setInteriors(interiors); }
 });
 mkdirSync(out, { recursive: true }); const phase = process.env.AUDIT_PHASE ?? 'current'; writeFileSync(join(out, `${phase}.json`), JSON.stringify({ passed: results.every(r => r.passed), results, limitations: ['Real isolated SQLite and production services; fixtures supply accounts, raw materials, positions and clock. No WS/browser or physical-phone claim.'] }, null, 2));
 if (results.some(r => !r.passed)) process.exitCode = 1;
} finally { store.db.close(); const target = resolve(dir); assert(target.startsWith(resolve(tmpdir()) + sep) && basename(target).startsWith('cziu-garden-independent-')); rmSync(target, { recursive: true, maxRetries: 20, retryDelay: 100 }); }
