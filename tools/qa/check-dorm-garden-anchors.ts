/** Exact catalogue/resolver audit; mutating copies models map drift, never production furniture. */
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { Interiors, type InteriorsData } from '../../packages/shared/src/interior';
import { isStudentDorm as studentDorm } from '../../packages/shared/src/dormRooms';
import { resolveDormGardenAnchor, listDormGardenAnchors, dormGardenActorProblem, type GardenDormAnchorRef } from '../../packages/shared/src/dormGardenAnchors';
import catalog from '../../packages/shared/src/dormGardenAnchorCatalog.json';
const data = JSON.parse(readFileSync('apps/client/public/campus/interiors.json', 'utf8')) as InteriorsData, interiors = new Interiors(data);
const checks: string[] = [], check = (name: string, test: () => void) => { test(); checks.push(name); };
let anchors = 0, rooms = 0, unavailable = 0;
for (const [b, building] of interiors.buildings) for (let f = 0; f < building.floors; f++) for (const room of building.at(f).plan.rooms) {
  if (!studentDorm(b, f, room)) continue; rooms++;
  const listed = catalog.find(row => row.b === b && row.f === f && row.room === room.id); assert(listed);
  const actual = listDormGardenAnchors(interiors, { b, f, room: room.id });
  if (!listed.enabled) { assert.equal(actual.length, 0); unavailable++; continue; }
  assert.equal(actual.length, 2, `${b}/${f}/${room.id}`);
  assert.equal(actual[0].desk.y, actual[1].desk.y); assert(actual[0].x < actual[1].x);
  for (const a of actual) {
    assert.equal(dormGardenActorProblem(interiors, a.ref, { b, f, ...a.interactionPoint }), null);
    assert(dormGardenActorProblem(interiors, a.ref, { b, f: f + 1, ...a.interactionPoint }));
    assert(dormGardenActorProblem(interiors, a.ref, { b: null, f, ...a.interactionPoint }));
    assert.equal(a.renderScale, .3125); assert.equal(a.surfaceLift, 8); assert.equal(a.plantLift, 15); anchors++;
  }
}
assert.equal(rooms, 2334); assert.equal(anchors, (rooms - unavailable) * 2); assert.equal(unavailable, 181); assert.equal(catalog.length, rooms);
const ref: GardenDormAnchorRef = { b: 'dorm_1', f: 0, room: 2, anchor: 'desk-a' };
check('exact example resolves to the west end desk with a fixed 10px pot footprint', () => {
  const a = resolveDormGardenAnchor(interiors, ref)!; assert.equal(a.desk.x, 842.32); assert.equal(a.desk.y, 626.2); assert.equal(a.y, 626.8); assert.equal(a.deskKey, 'room-end-west-desk');
});
check('runtime returns isolated copies rather than writable catalog state', () => { const a = resolveDormGardenAnchor(interiors, ref)!; a.desk.x = 0; a.ref.room = 999; a.interactionPoint.x = 0; assert.equal(resolveDormGardenAnchor(interiors, ref)!.desk.x, 842.32); });
check('array reordering never changes persistent desk identity', () => { const copy = new Interiors(data), fl = copy.floor(ref.b, ref.f)!; const before = resolveDormGardenAnchor(copy, ref); fl.items.reverse(); assert.deepEqual(resolveDormGardenAnchor(copy, ref), before); });
check('missing desk returns unavailable even when another desk is nearby', () => { const copy = new Interiors(data), fl = copy.floor(ref.b, ref.f)!; const index = fl.items.findIndex(i => i.t === 'dorm_desk' && i.x === 842.32 && i.y === 626.2); assert(index >= 0); fl.items.splice(index, 1); assert.equal(resolveDormGardenAnchor(copy, ref), null); });
check('moved, resized or cosmetically replaced authored desk is not silently rebound', () => {
  for (const field of ['x', 'w', 'v'] as const) { const copy = new Interiors(data), desk = copy.floor(ref.b, ref.f)!.items.find(i => i.t === 'dorm_desk' && i.x === 842.32 && i.y === 626.2)!; desk[field] += field === 'v' ? 1 : .1; assert.equal(resolveDormGardenAnchor(copy, ref), null); }
});
check('ambiguous duplicate desk fails closed', () => { const copy = new Interiors(data), fl = copy.floor(ref.b, ref.f)!, desk = fl.items.find(i => i.t === 'dorm_desk' && i.x === 842.32 && i.y === 626.2)!; fl.items.push({ ...desk }); assert.equal(resolveDormGardenAnchor(copy, ref), null); });
check('invalid refs service rooms and unlisted anchors never resolve', () => {
  for (const fields of [{ b: 'dorm_7' }, { f: -1 }, { f: 999 }, { f: .5 }, { room: 999 }, { anchor: 'desk-c' }, { b: '__proto__' }]) assert.equal(resolveDormGardenAnchor(interiors, { ...ref, ...fields } as GardenDormAnchorRef), null);
});
check('room mismatch and blocked actor cannot use a pot through walls', () => { const a = resolveDormGardenAnchor(interiors, ref)!; assert(dormGardenActorProblem(interiors, ref, { b: ref.b, f: 0, ...a.desk })); assert(dormGardenActorProblem(interiors, ref, { b: ref.b, f: 0, x: a.interactionPoint.x + 4, y: a.interactionPoint.y })); });
mkdirSync('output/dorm-garden-anchors', { recursive: true }); writeFileSync('output/dorm-garden-anchors/resolver-report.json', JSON.stringify({ passed: true, rooms, anchors, unavailable, checks, limitations: ['Exact geometry and simulated map drift; no account binding/migration or production pot inventory.'] }, null, 2));
console.log(`${rooms} rooms / ${anchors} enabled exact anchors / ${unavailable} unavailable rooms and ${checks.length} resolver boundary groups passed`);
