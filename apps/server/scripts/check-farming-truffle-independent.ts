/** Independent T1 audit. Real SQLite/handlers; raw supplies, levels, clock and selected legacy obstructions are fixtures. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { FARM_AREA, FARM_EPOCH, FARM_XP_LEVELS, FARM_WOOD_TREES, FARM_TRUFFLE_RULES, farmCellCenter, farmTruffleDoor,
  farmSceneBlocker, farmSceneRoute, farmFacilityCells, farmWoodPlacementProblem, farmTreeMovePlacementProblem, farmPlanterMovePlacementProblem,
  farmTruffleShelterPlacementProblem, type CampusMeta, type FarmMsg, type FarmTrufflePoint, type FarmTreeMoveIntent, type FarmPlanterMoveIntent } from '@cziu/shared';
import { Store } from '../src/store';
import { Game, type Pos } from '../src/game';
import { Farming } from '../src/farming';

const out = resolve('output/truffle-audit'); mkdirSync(out, { recursive: true });
const run = mkdtempSync(join(out, 'run-')), file = join(run, 'test.db');
const meta = JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json', import.meta.url), 'utf8')) as CampusMeta;
let now = FARM_EPOCH + 3_600_000, store = new Store(file), game = new Game(store.db, meta, join(run, 'photos')), farm = new Farming(store.db, game, () => now), seq = 0;
const results: { name: string; passed: boolean; error?: string }[] = [];
const gate: Pos = { ...FARM_AREA.gate, b: null }, door = (c = 20, r = 20): Pos => ({ ...farmTruffleDoor(c, r), b: null });
const near = (c: number, r: number): Pos => ({ ...farmCellCenter(c, r), y: farmCellCenter(c, r).y + 1.3, b: null });
const request = (op: string, fields: Record<string, unknown> = {}): FarmMsg => ({ t: 'farm', op, rid: `audit_${++seq}_${randomUUID()}`, ...fields } as FarmMsg);
const send = (owner: number, message: FarmMsg, pos = gate, viewing: number | null = owner, controller = `audit:${owner}`, occupants = [pos]) => farm.handle(owner, message, pos, viewing, 'field', { controller, occupants });
const call = (owner: number, op: string, fields: Record<string, unknown> = {}, pos = gate, viewing: number | null = owner) => send(owner, request(op, fields), pos, viewing);
const state = (a: number) => farm.truffle.state(a), bag = (a: number) => JSON.parse((store.db.prepare('select bag from accounts where id=?').get(a) as { bag: string }).bag);
function account() {
  now = FARM_EPOCH + 3_600_000; const result = store.register(`t1audit_${++seq}`, randomUUID(), `独审${seq}`, ''); if (typeof result === 'string') throw Error(result);
  const a = result.account.id; assert(call(a, 'claim', {}, gate, null).changed);
  store.db.prepare('delete from farm_plots where owner=?').run(a); store.db.prepare('delete from farm_debris where owner=?').run(a);
  store.db.prepare('update farm_accounts set xp=? where acct=?').run(FARM_XP_LEVELS[10], a); return a;
}
function shelter(a: number) { game.give(a, 'farm_truffle_shelter'); const result = call(a, 'facility-place', { kind: 'truffle_shelter', c: 20, r: 20 }, door()); assert(result.changed, result.toast); return farm.truffle.shelter(a)!; }
function oak(a: number, c = 25, r = 23) { game.give(a, FARM_WOOD_TREES.oak.seed); assert(call(a, 'wood-plant', { kind: 'oak', c, r }, near(c, r)).changed); now += 8 * 3_600_000; farm.advance(a, now, true); return farm.view(a, a).woodTrees!.find(t => t.c === c && t.r === r)!; }
function start(a: number) { const f = farm.truffle.shelter(a)!; return call(a, 'truffle-start', { id: f.id, c: f.c, r: f.r, expectedRevision: state(a).revision }, door()); }
function setup() { const a = account(); oak(a); shelter(a); game.give(a, 'farm_truffle_feed', 3); assert(start(a).changed); farm.truffleTick(a, true, `audit:${a}`, now); return a; }
function tick(a: number, ms = 500, active = true, controller = `audit:${a}`) { now += ms; return farm.truffleTick(a, active, controller, now); }
function ready(a: number) {
  for (let n = 0; n < 300 && state(a).outing?.pig.phase !== 'ready'; n++) {
    const before = state(a).outing!.pig; tick(a); const after = state(a).outing!.pig;
    assert(farmSceneBlocker(farm.view(a, a)).segmentFree(before, after));
    // Independent 4m shelter rectangle, sampled along every accepted pig segment.
    for (let i = 0; i <= 10; i++) { const x = before.x + (after.x - before.x) * i / 10, y = before.y + (after.y - before.y) * i / 10; assert(!(x > 167.72 && x < 172.28 && y > 149.72 && y < 154.28), 'pig clips the 2x2 shelter'); }
  }
  assert.equal(state(a).outing!.pig.phase, 'ready'); return state(a).outing!.points[state(a).outing!.index];
}
const pointFields = (a: number, p: FarmTrufflePoint) => ({ outingId: state(a).outing!.id, index: p.index, pointRevision: p.revision, c: p.c, r: p.r, dir: 3 });
function beginDig(a: number, p: FarmTrufflePoint) { const fields = pointFields(a, p); assert(call(a, 'truffle-dig-start', fields, near(p.c, p.r)).changed); now += FARM_TRUFFLE_RULES.digMs; return request('truffle-dig', fields); }
function check(name: string, test: () => void) { try { test(); results.push({ name, passed: true }); console.log(`PASS ${name}`); } catch (error) { const message = error instanceof Error ? error.message : String(error); results.push({ name, passed: false, error: message }); console.log(`FAIL ${name}: ${message}`); } }

check('all four footprint cells reject a newly placed shelter over a pre-existing empty pot without spending', () => {
  for (const [c, r] of [[20, 20], [21, 20], [20, 21], [21, 21]]) {
    const a = account(); game.give(a, 'farm_garden_pot'); assert(call(a, 'pot-place', { c, r }, near(c, r)).changed); game.give(a, 'farm_truffle_shelter'); const before = bag(a);
    assert(!call(a, 'facility-place', { kind: 'truffle_shelter', c: 20, r: 20 }, door()).changed); assert.deepEqual(bag(a), before); assert.equal(farm.truffle.shelter(a), undefined);
  }
});
check('occupants on each of the four cells and a blocked southern doorway reject shelter placement', () => {
  const a = account(); game.give(a, 'farm_truffle_shelter'); const view = farm.view(a, a);
  for (const [c, r] of [[20, 20], [21, 20], [20, 21], [21, 21]]) {
    const visitor = { ...farmCellCenter(c, r), b: null }; assert(farmTruffleShelterPlacementProblem(view, 20, 20, [door(), visitor]));
    assert(!send(a, request('facility-place', { kind: 'truffle_shelter', c: 20, r: 20 }), door(), a, `audit:${a}`, [door(), visitor]).changed);
  }
  // A connected legacy fence crosses the exact doorway. Two separate pots still leave a real navigable slit.
  for (const c of [20, 21]) store.db.prepare("insert into farm_decorations(owner,id,kind,c,r,axis,open,revision) values(?,?,'fence_wood',?,22,'h',0,1)").run(a, randomUUID(), c);
  assert(!call(a, 'facility-place', { kind: 'truffle_shelter', c: 20, r: 20 }, { ...door(), x: door().x - 3 }).changed); assert.equal(game.count(a, 'farm_truffle_shelter'), 1);
});
check('G05 mature whole-tree moves cannot overwrite any secondary shelter cell and preserve the source intent', () => {
  const a = account(), tree = oak(a); shelter(a);
  assert(call(a, 'tree-move-begin', { kind: 'wood', id: tree.id, expectedRevision: tree.revision }, near(tree.c, tree.r)).changed);
  const intent = farm.personal(a, true, `audit:${a}`).treeMove as FarmTreeMoveIntent, before = structuredClone(farm.view(a, a).woodTrees![0]);
  for (const [c, r] of farmFacilityCells({ kind: 'truffle_shelter', c: 20, r: 20 })) {
    assert(farmTreeMovePlacementProblem(farm.view(a, a), intent, c, r)); assert(!call(a, 'tree-move-commit', { intentId: intent.id, c, r }, door()).changed);
    assert.equal(farm.personal(a, true, `audit:${a}`).treeMove?.id, intent.id); const treeNow = farm.view(a, a).woodTrees![0]; assert.equal(treeNow.c, before.c); assert.equal(treeNow.r, before.r); assert.equal(treeNow.id, before.id);
  }
});
check('C03 living pots and ground tea both reject all four shelter cells without losing source plants', () => {
  for (const kind of ['pot', 'tea'] as const) {
    const a = account(); shelter(a); game.give(a, kind === 'pot' ? 'farm_garden_pot' : 'farm_tea_sapling'); assert(call(a, kind === 'pot' ? 'pot-place' : 'tea-plant', { c: 28, r: 27 }, near(28, 27)).changed);
    const source = kind === 'pot' ? farm.view(a, a).pots![0] : farm.view(a, a).tea![0];
    if (kind === 'pot') { game.give(a, 'seed_potato'); assert(call(a, 'pot-seed', { id: source.id, crop: 'potato' }, near(28, 27)).changed); }
    const current = kind === 'pot' ? farm.view(a, a).pots![0] : farm.view(a, a).tea![0];
    assert(call(a, 'planter-move-begin', { kind, id: current.id, expectedRevision: current.revision }, near(28, 27)).changed); const intent = farm.personal(a, true, `audit:${a}`).planterMove as FarmPlanterMoveIntent;
    for (const [c, r] of farmFacilityCells({ kind: 'truffle_shelter', c: 20, r: 20 })) {
      assert(farmPlanterMovePlacementProblem(farm.view(a, a), intent, c, r)); assert(!call(a, 'planter-move-commit', { intentId: intent.id, c, r }, door()).changed);
      assert.equal(farm.personal(a, true, `audit:${a}`).planterMove?.id, intent.id);
    }
    const kept = kind === 'pot' ? farm.view(a, a).pots![0] : farm.view(a, a).tea![0]; assert.equal(kept.c, 28); assert.equal(kept.r, 27); if (kind === 'pot') assert.equal(farm.view(a, a).pots![0].crop?.crop, 'potato');
  }
});
check('mature-tree topology and sapling clearance see the entire 2x2 shelter rather than only its anchor', () => {
  const a = account(); shelter(a); const view = farm.view(a, a);
  assert(farmWoodPlacementProblem(view, 22, 21), 'new sapling adjacent to the far edge must be blocked');
  assert(farmWoodPlacementProblem(view, 21, 21, { moving: true, mature: true }));
  assert.equal(farmWoodPlacementProblem(view, 23, 21), null, 'space beyond the complete shelter remains usable');
  assert(farmSceneRoute(view, door(), { x: door().x + 5, y: door().y }), 'shelter does not trap the southern approach');
});
check('online integration does not credit state reads, a >2s gap, inactive ticks or a different controller', () => {
  const a = setup(); while (state(a).outing!.pig.phase === 'walking') tick(a); const before = state(a).outing!.points[0].sniffMs;
  tick(a, 1200); assert.equal(state(a).outing!.points[0].sniffMs, before + 1200);
  tick(a, 2001); const paused = state(a).outing!.points[0].sniffMs; assert.equal(paused, before + 1200);
  farm.truffleTick(a, false, `audit:${a}`, now); now += 30 * 86_400_000; farm.view(a, a); assert.equal(state(a).outing!.points[0].sniffMs, paused);
  farm.truffleTick(a, true, `fresh:${a}`, now); assert.equal(state(a).outing!.points[0].sniffMs, paused); tick(a, 500, true, `fresh:${a}`); assert.equal(state(a).outing!.points[0].sniffMs, paused + 500);
});
check('a backward clock observation cannot cause the same interval to be credited twice', () => {
  const a = setup(); while (state(a).outing!.pig.phase === 'walking') tick(a); tick(a, 1000); const before = state(a).outing!.points[0].sniffMs, watermark = now;
  now = watermark - 100; farm.truffleTick(a, true, `audit:${a}`, now); now = watermark + 100; farm.truffleTick(a, true, `audit:${a}`, now);
  assert.equal(state(a).outing!.points[0].sniffMs, before + 100, 'clock rollback must retain the previous high watermark');
});
check('repeated topology relocation preserves found quality and makes each previous dig identity stale', () => {
  const a = setup(), original = ready(a), outing = state(a).outing!.id, item = original.item, initialBag = bag(a);
  for (let n = 0; n < 4; n++) {
    const p = state(a).outing!.points[0], stale = pointFields(a, p); const oldRevision = p.revision;
    assert(call(a, 'truffle-dig-start', stale, near(p.c, p.r)).changed);
    now += 700; assert(call(a, 'act', { tool: 'hoe', c: p.c, r: p.r, dir: 3 }, near(p.c, p.r)).changed); tick(a);
    const next = state(a).outing!.points[0]; assert(next.revision > oldRevision); assert.equal(next.item, item); assert.equal(state(a).outing!.id, outing);
    assert(!call(a, 'truffle-dig', stale, near(p.c, p.r)).changed); ready(a); assert.deepEqual(bag(a), initialBag);
  }
});
check('visitors receive only current physical route and no item, quality, quota or future point identities', () => {
  const visitor = account(), a = setup(); game.relate(a, visitor, 'friend'); const p = ready(a), view = farm.view(visitor, a), appearance = farm.truffle.appearance(a)!;
  assert.equal(view.tools.truffle, undefined); assert.deepEqual(Object.keys(appearance).sort(), ['active', 'pig']); assert.deepEqual(Object.keys(appearance.pig).sort(), ['phase', 'route', 'routeRemainingMs', 'target', 'x', 'y']);
  const json = JSON.stringify(appearance); for (const secret of ['quality', 'outingId', 'sniffMs', 'usedToday', 'nextStartAt', String(p.item)]) assert(!json.includes(secret), secret);
  assert(!call(visitor, 'truffle-dig-start', pointFields(a, p), near(p.c, p.r), a).changed); assert.equal(game.count(visitor, p.item!), 0);
});
check('duplicate finish IDs and a new controller cannot grant a second truffle or steal a dig token', () => {
  const a = setup(), p = ready(a), m = beginDig(a, p), before = farm.personal(a).xp!;
  assert(!send(a, request('truffle-dig', pointFields(a, p)), near(p.c, p.r), a, 'other-controller').changed); assert(send(a, m, near(p.c, p.r)).changed);
  assert(!send(a, m, near(p.c, p.r)).changed); assert(!call(a, 'truffle-dig', { ...pointFields(a, p), outingId: state(a).outing!.id }, near(p.c, p.r)).changed);
  assert.equal(game.count(a, p.item!), 1); assert.equal(farm.personal(a).xp, before + 7);
});
check('failure after truffle persistence but before the outer farm revision preserves an identical request retry', () => {
  const a = setup(), p = ready(a), m = beginDig(a, p);
  // Settle ecology first so the failure is guaranteed to hit the post-dig revision update, not preliminary advance.
  farm.advance(a, now, true); const before = bag(a), xp = farm.personal(a).xp!;
  store.db.exec(`create trigger audit_outer_revision before update of revision on farm_accounts when new.acct=${a} begin select raise(abort,'audit outer transaction failure'); end`);
  const warn = console.warn; console.warn = () => undefined;
  try { assert(!send(a, m, near(p.c, p.r)).changed); } finally { console.warn = warn; store.db.exec('drop trigger audit_outer_revision'); }
  assert.deepEqual(bag(a), before); assert.equal(farm.personal(a).xp, xp); assert.equal(state(a).outing!.index, 0);
  const retry = send(a, m, near(p.c, p.r)); assert(retry.changed, `identical retry must remain authorized after rollback: ${retry.toast}`); assert.equal(game.count(a, p.item!), 1);
});
check('the third pickup returns along collision-safe paths and recovery retains both quota and cooldown', () => {
  const a = setup(); for (let n = 0; n < 3; n++) { const p = ready(a); assert(send(a, beginDig(a, p), near(p.c, p.r)).changed); }
  assert.equal(state(a).outing!.index, 3); assert.equal(state(a).outing!.pig.target, null); const due = state(a).nextStartAt;
  for (let n = 0; n < 300 && state(a).outing; n++) { const before = state(a).outing!.pig; tick(a); const after = state(a).outing?.pig ?? farm.truffle.appearance(a)!.pig; assert(farmSceneBlocker(farm.view(a, a)).segmentFree(before, after)); }
  assert.equal(state(a).outing, null); const f = farm.truffle.shelter(a)!; assert(call(a, 'truffle-shelter-pick', { id: f.id, c: f.c, r: f.r, expectedRevision: state(a).revision }, door()).changed);
  assert(call(a, 'facility-place', { kind: 'truffle_shelter', c: 20, r: 20 }, door()).changed); assert.equal(state(a).nextStartAt, due); assert.equal(state(a).usedToday, 1); assert(!start(a).changed);
});

writeFileSync(join(run, 'report.json'), JSON.stringify({ passed: results.every(r => r.passed), cases: results, limits: ['Independent SQLite tests and injected authoritative clock/presence; not real browser/phone/network timing.', 'No final truffles or oil are granted. Raw seedlings, supplies, levels and selected occupancy fixtures are explicit.'] }, null, 2));
store.db.close(); console.log(`${results.filter(r => r.passed).length}/${results.length} independent T1 groups passed; report ${join(run, 'report.json')}`);
if (results.some(r => !r.passed)) process.exitCode = 1;
