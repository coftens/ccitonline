/** Online-only continuous harvest. Database and runtime checkpoints belong to the surrounding Farming transaction. */
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { FARM_HARVESTER_RULES as R, FARM_HARVESTER_ITEM, FARM_PLANT_BY_ID, FARM_TOOL_REACH, PLAYER_RADIUS, farmCalendar, farmCellCenter, farmHarvesterDoor, farmHarvesterCovers, farmHarvesterStore, farmSceneBlocker, farmSceneRoute, type FarmView, type FarmStack, type FarmHarvesterMsg, type FarmHarvesterEffect, type FarmHarvesterTarget, type FarmHarvesterState, type FarmHarvesterAppearance, type FarmHarvesterHelper, type FarmHarvesterPhase } from '@cziu/shared';
import type { Game, Pos } from './game';
import type { FarmResult } from './farming';
import type { PlotRow } from './farmingSimulation';
import type { FarmingTea } from './farmingTea';
import { farmPlotHarvestPlan } from './farmingHarvest';

interface StationRow { owner: number; id: string; c: number; r: number; revision: number; enabled: number; flowers: number; energy: number; slots: string; raisin_days: number; raisin_day: number; observed_day: number; last_at: number; collected_at: number; sequence: number }
interface Worker extends FarmHarvesterHelper { targetIdentity: FarmHarvesterTarget | null; remainingHarvestMs: number; routeSignature: string }
interface Runtime { lastAt: number; active: boolean; phase: FarmHarvesterPhase; workers: Worker[] }
type Drop = { item: string; count: number };
type Candidate = { target: FarmHarvesterTarget; point: { x: number; y: number }; drops: Drop[]; plot?: PlotRow; teaId?: string; bonus: boolean; matureAt: number };
const identity = (t: FarmHarvesterTarget) => t.kind === 'plot' ? `plot:${t.c}:${t.r}:${t.cycle}` : `tea:${t.id}:${t.revision}`;
const pathLength = (route: [number, number][]) => route.reduce((n, p, i) => i ? n + Math.hypot(p[0] - route[i - 1][0], p[1] - route[i - 1][1]) : n, 0);
const worker = (index: number, c: number, r: number): Worker => ({ index, ...farmHarvesterDoor(c, r), phase: 'idle', route: [], routeRemainingMs: 0, target: null, targetIdentity: null, remainingHarvestMs: R.harvestMs, routeSignature: '' });

export class FarmingHarvester {
 snapshot: (owner: number, now: number) => FarmView = () => { throw Error('Harvester snapshot not connected'); };
 harvestPlot: (plot: PlotRow, now: number, drops: Drop[]) => void = () => { throw Error('Harvester crop lifecycle not connected'); };
 private readonly runtimes = new Map<string, Runtime>();
 constructor(private readonly db: DatabaseSync, private readonly game: Game, private readonly tea: FarmingTea) {
  db.exec(`create table if not exists farm_harvester_stations(owner integer not null,id text primary key,revision integer not null default 1,enabled integer not null default 0 check(enabled in (0,1)),flowers integer not null default 0 check(flowers in (0,1)),energy integer not null default 0 check(energy between 0 and 288),slots text not null default '[]',raisin_days integer not null default 0 check(raisin_days between 0 and 7),raisin_day integer not null default -1,observed_day integer not null default -1,last_at integer not null,collected_at integer not null default 0,sequence integer not null default 0);`);
 }
 initialize(owner: number, id: string, now: number) { this.db.prepare('insert into farm_harvester_stations(owner,id,slots,last_at) values(?,?,?,?)').run(owner, id, JSON.stringify(Array(R.slots).fill(null)), now); }
 rows(owner: number): StationRow[] { return this.db.prepare("select h.*,f.c,f.r from farm_harvester_stations h join farm_facilities f on f.id=h.id and f.owner=h.owner and f.kind='harvester_hut' where h.owner=? order by h.id").all(owner) as unknown as StationRow[]; }
 count(owner: number) { return this.rows(owner).length; }
 private slots(row: StationRow): (FarmStack | null)[] { const parsed = JSON.parse(row.slots); if (!Array.isArray(parsed) || parsed.length !== R.slots || !farmHarvesterStore(parsed, [])) throw Error('Invalid harvester output store'); return parsed; }
 private save(row: StationRow) { this.db.prepare('update farm_harvester_stations set revision=?,enabled=?,flowers=?,energy=?,slots=?,raisin_days=?,raisin_day=?,observed_day=?,last_at=?,collected_at=?,sequence=? where owner=? and id=?').run(row.revision, row.enabled, row.flowers, row.energy, row.slots, row.raisin_days, row.raisin_day, row.observed_day, row.last_at, row.collected_at, row.sequence, row.owner, row.id); }
 private runtime(row: StationRow, now: number): Runtime { let r = this.runtimes.get(row.id); if (!r) { r = { lastAt: now, active: false, phase: row.enabled ? row.energy ? 'idle' : 'no-energy' : 'off', workers: Array.from({ length: R.helpers }, (_, i) => worker(i, row.c, row.r)) }; this.runtimes.set(row.id, r); } return r; }
 checkpoint() { return structuredClone([...this.runtimes]); }
 restore(checkpoint: ReturnType<FarmingHarvester['checkpoint']>) { this.runtimes.clear(); for (const [id, runtime] of checkpoint) this.runtimes.set(id, runtime); }
 stop(owner: number) { for (const row of this.rows(owner)) this.runtimes.delete(row.id); }
 private activeDay(row: StationRow, now: number) { return Math.max(row.observed_day, farmCalendar(Math.max(now, row.last_at)).dayIndex); }
 private bonusAvailable(row: StationRow, now: number) { return row.raisin_days > 0 || row.raisin_day === this.activeDay(row, now); }
 private appearance(row: StationRow, now: number): FarmHarvesterAppearance {
  const runtime = this.runtimes.get(row.id), helpers = runtime?.workers ?? Array.from({ length: R.helpers }, (_, i) => worker(i, row.c, row.r));
  return { id: row.id, c: row.c, r: row.r, phase: !row.enabled ? 'off' : runtime?.phase === 'blocked' ? 'blocked' : !row.energy ? 'no-energy' : runtime?.phase ?? 'idle', hasOutput: this.slots(row).some(Boolean), flowers: !!row.flowers, raisinActive: row.raisin_day === this.activeDay(row, now), helpers: helpers.map(({ targetIdentity: _id, remainingHarvestMs: _ms, routeSignature: _signature, ...publicWorker }) => publicWorker) };
 }
 appearances(owner: number, now: number): FarmHarvesterAppearance[] { return this.rows(owner).map(row => this.appearance(row, now)); }
 state(owner: number, now: number): FarmHarvesterState {
  const xp = (this.db.prepare('select xp from farm_accounts where acct=?').get(owner) as { xp: number } | undefined)?.xp ?? 0;
  return { at: now, xp, requiredXp: R.xp, qualified: xp >= R.xp, stations: this.rows(owner).map(row => ({ ...this.appearance(row, now), revision: row.revision, enabled: !!row.enabled, energy: row.energy, slots: this.slots(row), raisinDaysLeft: row.raisin_days, active: !!this.runtimes.get(row.id)?.active })) };
 }
 handle(owner: number, m: FarmHarvesterMsg, pos: Pos, now: number): FarmResult {
  const row = this.rows(owner).find(r => r.id === m.id && r.c === m.c && r.r === m.r); if (!row || row.revision !== m.expectedRevision) return { toast: '小站状态已变化，请重新点击' };
  const door = farmHarvesterDoor(row.c, row.r), view = this.snapshot(owner, now), block = farmSceneBlocker(view);
  if (pos.b || Math.hypot(pos.x - door.x, pos.y - door.y) > FARM_TOOL_REACH || block.circleBlocked(pos.x, pos.y, PLAYER_RADIUS) || !block.cropInteractionFree(pos, door)) return { toast: '走近收获小站的南侧门口再操作' };
  row.last_at = Math.max(row.last_at, now); row.observed_day = this.activeDay(row, now);
  if (m.op === 'harvester-configure') {
   if (typeof m.enabled !== 'boolean' || typeof m.flowers !== 'boolean') return { toast: '请选择开关和摘花设置' }; row.enabled = Number(m.enabled); row.flowers = Number(m.flowers); if (!row.enabled) this.runtimes.delete(row.id);
  } else if (m.op === 'harvester-charge') {
   if (row.energy > R.energyMax - R.charge) return { toast: '还放不下整组电量，蓄电池已保留' }; if (!this.game.take(owner, 'farm_battery_pack')) return { toast: '背包里没有蓄电池组' }; row.energy += R.charge;
  } else if (m.op === 'harvester-raisins') {
   if (this.bonusAvailable(row, now)) return { toast: '这份葡萄干还在使用，请用完后再放' }; if (!this.game.take(owner, 'farm_raisins')) return { toast: '背包里没有葡萄干' }; row.raisin_days = R.raisinDays; row.raisin_day = -1;
  } else if (m.op === 'harvester-take') {
   const slots = this.slots(row), item = slots[m.slot];
   if (!Number.isSafeInteger(m.slot) || m.slot < 0 || m.slot >= R.slots || !item || item.item !== m.item || item.count !== m.expectedCount || !Number.isSafeInteger(m.quantity) || m.quantity < 1 || m.quantity > item.count) return { toast: '收成数量已变化，请重新选择' };
   this.game.give(owner, item.item, m.quantity); item.count -= m.quantity; if (!item.count) slots[m.slot] = null; row.slots = JSON.stringify(slots);
  } else if (m.op === 'harvester-pick') {
   if (row.enabled || row.energy || this.slots(row).some(Boolean) || this.bonusAvailable(row, now)) return { toast: '先关机并用完电量、葡萄干，取空收成筐，再收回小站' };
   this.db.prepare('delete from farm_harvester_stations where owner=? and id=?').run(owner, row.id); this.db.prepare('delete from farm_facilities where owner=? and id=?').run(owner, row.id); this.game.give(owner, FARM_HARVESTER_ITEM); this.runtimes.delete(row.id); return { changed: true, ownerChanged: owner, toast: '空小站已收回背包' };
  } else return { toast: '收获小站操作无效' };
  row.revision++; this.save(row); return { changed: true, ownerChanged: owner };
 }
 private candidates(row: StationRow, now: number): Candidate[] {
  const xp = (this.db.prepare('select xp from farm_accounts where acct=?').get(row.owner) as { xp: number }).xp, bonus = this.bonusAvailable(row, now);
  const plots = this.db.prepare('select * from farm_plots where owner=? and crop is not null and withered_at=0 and tutorial=0 and growth_target_ms>0 and (growth_ms>=growth_target_ms or ready_at>0 and ready_at<=?)').all(row.owner, now) as unknown as PlotRow[];
  const found: Candidate[] = [];
  for (const p of plots) {
   const crop = FARM_PLANT_BY_ID[p.crop!]; if (!crop || crop.wild || !crop.seasons.includes(farmCalendar(now).season) || !farmHarvesterCovers(row, p.c, p.r) || crop.produceType === 'flower' && !row.flowers) continue;
   const plan = farmPlotHarvestPlan(p, xp), doubled = bonus && createHash('sha256').update(`harvester-v1:${p.owner}:${p.c}:${p.r}:${p.cycle}`).digest().readUInt32BE(0) / 0x100000000 < R.raisinChance;
   const drops = plan.drops.map((d, i) => ({ item: d.item, count: d.count * (doubled && i < plan.primaryDropCount ? 2 : 1) }));
   found.push({ target: { kind: 'plot', c: p.c, r: p.r, cycle: p.cycle }, point: farmCellCenter(p.c, p.r), drops, plot: p, bonus, matureAt: p.ready_at });
  }
  for (const tea of this.tea.rows(row.owner)) {
   if (tea.pot_id || tea.c === null || tea.r === null || !farmHarvesterCovers(row, tea.c, tea.r)) continue;
   const state = this.tea.contents(tea, now); if (!state.leafCount) continue;
   found.push({ target: { kind: 'tea', id: tea.id, c: tea.c, r: tea.r, revision: tea.revision }, point: farmCellCenter(tea.c, tea.r), drops: [{ item: 'farm_tea_leaf', count: state.leafCount }], teaId: tea.id, bonus: false, matureAt: tea.mature_at });
  }
  return found;
 }
 private routeView(owner: number, now: number) { const view = this.snapshot(owner, now); return { ...view, plots: [], tea: [] }; }
 /** No prior elapsed time is ever earned by a state request, reconnect or restart. */
 tick(owner: number, online: boolean, now: number): { changed: boolean; effects: FarmHarvesterEffect[] } {
  if (!online) { this.stop(owner); return { changed: false, effects: [] }; }
  const effects: FarmHarvesterEffect[] = [], reserved = new Set<string>(); let changed = false;
  for(const row of this.rows(owner))for(const w of this.runtimes.get(row.id)?.workers??[])if(w.targetIdentity)reserved.add(identity(w.targetIdentity));
  for (const row of this.rows(owner)) {
   const runtime = this.runtime(row, now), effective = Math.max(now, row.last_at), elapsed = Math.max(0, Math.min(1000, now - runtime.lastAt)); runtime.lastAt = Math.max(now, runtime.lastAt); runtime.active = true;
   const day = this.activeDay(row, effective); if (day !== row.observed_day) { row.observed_day = day; this.save(row); }
   if (!row.enabled) { runtime.phase = 'off'; runtime.workers = Array.from({ length: R.helpers }, (_, i) => worker(i, row.c, row.r)); continue; }
   const view = this.routeView(owner, effective), block = farmSceneBlocker(view), door = farmHarvesterDoor(row.c, row.r);
   if (block.circleBlocked(door.x, door.y, PLAYER_RADIUS)) {
    // A closed entrance invalidates outgoing work too. Never publish the now-obstructed old path.
    for (const w of runtime.workers) { if (w.targetIdentity) reserved.delete(identity(w.targetIdentity)); this.returnWorker(w, row, view, block); }
    runtime.phase = 'blocked'; continue;
   }
   let candidates = row.energy ? this.candidates(row, effective) : []; let full = false, blocked = false;
   for (const w of runtime.workers) {
    if (w.targetIdentity) reserved.add(identity(w.targetIdentity));
    if (w.phase === 'returning' || w.phase === 'idle' && !this.atPoint(w, door)) {
     w.phase = 'returning';
     if (!w.route.length && !this.atPoint(w, door) && !this.routeWorker(w, door, view, block)) { blocked = true; continue; }
     if (!this.advanceWorker(w, elapsed, block)) { if (!this.routeWorker(w, door, view, block)) blocked = true; continue; }
     // An empty path can also mean "no path". Only physical arrival may hide/reset a helper.
     if (this.atPoint(w, door)) Object.assign(w, worker(w.index, row.c, row.r));
     continue;
    }
    let candidate = row.energy && w.targetIdentity ? candidates.find(c => identity(c.target) === identity(w.targetIdentity!)) : undefined;
    if (w.targetIdentity && (!candidate || !farmHarvesterStore(this.slots(row), candidate.drops))) {
     if (candidate) full = true; reserved.delete(identity(w.targetIdentity));
     if (!this.returnWorker(w, row, view, block)) blocked = true;
     continue;
    }
    if (!candidate || !w.targetIdentity) {
     const choices: { candidate: Candidate; route: [number, number][]; length: number }[] = []; let unreachable = false;
     for (const c of row.energy ? candidates : []) { if (reserved.has(identity(c.target))) continue; if (!farmHarvesterStore(this.slots(row), c.drops)) { full = true; continue; } const route = farmSceneRoute(view, w, c.point); if (!route) { unreachable = true; continue; } choices.push({ candidate: c, route, length: pathLength(route) }); }
     choices.sort((a, b) => a.length - b.length || a.candidate.matureAt - b.candidate.matureAt || a.candidate.target.r - b.candidate.target.r || a.candidate.target.c - b.candidate.target.c);
     const selected = choices[0]; if (!selected) { blocked ||= unreachable; continue; }
     candidate = selected.candidate; w.targetIdentity = candidate.target; w.target = { kind: candidate.target.kind, c: candidate.target.c, r: candidate.target.r }; this.setRoute(w, selected.route.slice(1), block.signature); w.phase = 'walking'; w.remainingHarvestMs = R.harvestMs; reserved.add(identity(candidate.target));
    }
    if (!w.route.length && !this.atPoint(w, candidate.point) && !this.routeWorker(w, candidate.point, view, block)) { blocked = true; continue; }
    if (!this.advanceWorker(w, elapsed, block)) { if (!this.routeWorker(w, candidate.point, view, block)) blocked = true; continue; }
    if (w.route.length) continue;
    if(w.phase==='walking'){w.phase='harvesting';continue;}
    w.remainingHarvestMs -= elapsed;
    if (w.remainingHarvestMs > 0 || effective - row.collected_at < R.collectIntervalMs || !row.energy) continue;
    // Reload the complete plan at commit time: another station, owner or friend may have won the race.
    const live = this.candidates(row, effective).find(c => identity(c.target) === identity(w.targetIdentity!));
    const next = live && farmHarvesterStore(this.slots(row), live.drops);
    if (!live || !next || !farmSceneRoute(this.routeView(owner, effective), door, live.point)) { reserved.delete(identity(w.targetIdentity!)); if (live && !next) full = true; if (!this.returnWorker(w, row, view, block)) blocked = true; continue; }
    if (live.plot) this.harvestPlot(live.plot, effective, live.drops);
    else { const t = this.tea.row(owner, live.teaId!)!; const result = this.tea.harvestInto(t, effective, () => {}); if (!result.changed) continue; }
    row.slots = JSON.stringify(next); row.energy--; row.sequence++; row.revision++; row.last_at = effective; row.collected_at = effective;
    if (live.plot && live.bonus && row.raisin_day !== day) { if (!row.raisin_days) throw Error('Harvester bonus day changed'); row.raisin_days--; row.raisin_day = day; } this.save(row);
    effects.push({ id: `${row.id}:${row.sequence}`, stationId: row.id, helper: w.index, owner, c: live.target.c, r: live.target.r, kind: live.target.kind, at: effective, drops: live.drops }); changed = true;
    candidates = candidates.filter(c => identity(c.target) !== identity(live.target)); if (!this.returnWorker(w, row, view, block)) blocked = true;
   }
   runtime.phase = blocked ? 'blocked' : !row.energy ? 'no-energy' : runtime.workers.some(w => w.phase !== 'idle') ? 'working' : full ? 'full' : 'idle';
  }
  return { changed, effects };
 }
 private atPoint(w: Worker, point: { x: number; y: number }) { return Math.hypot(w.x - point.x, w.y - point.y) < .0001; }
 private setRoute(w: Worker, route: [number, number][], signature: string) {
  w.route = route; w.routeSignature = signature;
  w.routeRemainingMs = pathLength([[w.x, w.y], ...route]) / R.walkSpeed * 1000;
 }
 private routeWorker(w: Worker, point: { x: number; y: number }, view: FarmView, block: ReturnType<typeof farmSceneBlocker>) {
  const route = farmSceneRoute(view, w, point); this.setRoute(w, route?.slice(1) ?? [], block.signature); return !!route;
 }
 private returnWorker(w: Worker, row: StationRow, view: FarmView, block: ReturnType<typeof farmSceneBlocker>) {
  w.targetIdentity = null; w.target = null; w.phase = 'returning';
  const door = farmHarvesterDoor(row.c, row.r);
  if (this.atPoint(w, door)) { Object.assign(w, worker(w.index, row.c, row.r)); return true; }
  return this.routeWorker(w, door, view, block);
 }
 private advanceWorker(w: Worker, elapsed: number, block: ReturnType<typeof farmSceneBlocker>): boolean {
  if (block.circleBlocked(w.x, w.y, PLAYER_RADIUS) || w.routeSignature !== block.signature && w.route.some((p, i) => !block.segmentFree(i ? { x: w.route[i - 1][0], y: w.route[i - 1][1] } : w, { x: p[0], y: p[1] }))) { this.setRoute(w, [], block.signature); return false; }
  let distance = elapsed / 1000 * R.walkSpeed;
  while (distance > 0 && w.route.length) { const [x, y] = w.route[0], length = Math.hypot(x - w.x, y - w.y); if (!block.segmentFree(w, { x, y })) { this.setRoute(w, [], block.signature); return false; } if (length <= distance) { w.x = x; w.y = y; w.route.shift(); distance -= length; } else { w.x += (x - w.x) / length * distance; w.y += (y - w.y) / length * distance; distance = 0; } }
  this.setRoute(w, w.route, block.signature); return true;
 }
}
