/** Real story completion messages and home transitions on an in-memory database. */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { Interiors, packState, WONDER_TICKET_REQUIREMENTS } from '@cziu/shared';
import { Wonders, type WPlayer } from '../src/wonders';
import { CLUB, PRE, NODES, DECOR, DRESS } from '../src/wonders-script';
import { PRE_PROPS, NODE_PROPS, DECOR_PROPS } from '../src/wonders-props';

for (const [props, rows] of [[PRE_PROPS, PRE], [NODE_PROPS, NODES]] as const)
  for (const id of Object.keys(props)) assert(rows.some(row => row.id === id), `Unknown prop ${id}`);
for (const id of Object.keys(DECOR_PROPS))
  assert(DECOR.some(row => row.id === id) || JSON.stringify(DRESS).includes(JSON.stringify(id)), `Unknown decor prop ${id}`);
console.log('PASS every story prop belongs to a real prerequisite, node or decoration');

const ints = new Interiors(JSON.parse(readFileSync(new URL('../../client/public/campus/interiors.json', import.meta.url), 'utf8')));
for (const ending of ['true', 'seat'] as const) {
  const db = new DatabaseSync(':memory:'), messages: any[] = [], rewards: string[] = [];
  const player: WPlayer = { id: 1, account: { id: 1 }, name: '剧情验收员', x: 0, y: 0, line: 1,
    level: { b: 'jxl_a', f: 4 }, state: packState(0, false, false), movedAt: Date.now() };
  const w = new Wonders(db, ints, {
    access: () => ({ unlocked: true, ticketOwned: false, stamps: 20, stampTotal: 20, achievements: 10,
      achievementNeed: 10, errands: 9, errandNeed: 9, coins: 10000, price: WONDER_TICKET_REQUIREMENTS.price }),
    claimTicket: () => null, useTicket: () => null, changed: () => {}, toast: () => {},
    send: (_, message) => messages.push({ kind: 'message', message }),
    place: (p, line, level, x, y) => { messages.push({ kind: 'home' }); Object.assign(p, { line, level, x, y }); },
    byAcct: () => player, nearby: () => [player], mystDone: () => true, reward: (_, e) => rewards.push(e), isStudent: () => true,
  });
  assert.deepEqual(w.problems, []);
  const club = w['spot'](CLUB); Object.assign(player, { x: club.x, y: club.y });
  db.prepare('insert into wonder_pre values (?, ?)').run(1, JSON.stringify(PRE.map(p => p.id)));
  w.handle(player, { op: 'begin' }); w.handle(player, { op: 'lobby' }); w.handle(player, { op: 'start', mode: 'new' });
  const run = [...w['runs'].values()][0]; assert(run);
  messages.length = 0;
  w['finish'](run, ending);
  const reveal = messages.findIndex(row => row.message?.reveal);
  assert(reveal >= 0 && reveal < messages.findIndex(row => row.kind === 'home'));
  const message = messages[reveal].message;
  assert.equal(message.end, true, 'client must keep the ending while the server returns the player home');
  assert(message.prop?.def && message.reveal.some((text: string) => text.includes(ending === 'true' ? '结局二' : '结局一')));
  assert.equal(player.line, 1); assert.equal(w['runs'].size, 0); assert.deepEqual(rewards, [ending]);
  const last = messages.filter(row => row.message?.v).at(-1)?.message.v;
  assert(last && !last.run);
  assert.equal(db.prepare('select count(*) as n from wonder_ends').get()?.n, 1);
  db.close();
  console.log(`PASS ${ending} ending carries its prop and persistence marker before home transition; reward recorded once`);
}
