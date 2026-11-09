/** Real purchase/consume rules against an isolated database; never touches player accounts. */
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUFF_MS, BUFF_MUL, ITEMS, ITEM_BY_ID, Interiors, SHOPS, counterShopAt, shopsAt, type CampusMeta } from '@cziu/shared';
import { Store } from '../src/store';
import { Game } from '../src/game';
import { Semester } from '../src/semester';

const campus = join(dirname(fileURLToPath(import.meta.url)), '../../client/public/campus');
const meta = JSON.parse(readFileSync(join(campus, 'campus.json'), 'utf8')) as CampusMeta;
const temp = mkdtempSync(join(tmpdir(), 'cziu-drink-shops-'));
const store = new Store(':memory:');
try {
  const game = new Game(store.db, meta, temp);
  let now = Date.now();
  const interiors = new Interiors(JSON.parse(readFileSync(join(campus, 'interiors.json'), 'utf8')));
  const semester = new Semester(store.db, meta, interiors, game, () => null, () => now);
  game.semOf = acct => semester.state(acct);
  const result = store.register('drink_test', 'test-drink-purchase', '饮品测试员', '测试');
  assert.notEqual(typeof result, 'string');
  if (typeof result === 'string') throw Error(result);
  const id = result.account.id;
  game.addCoins(id, 1000);
  assert.equal(new Set(ITEMS.map(i => i.id)).size, ITEMS.length, 'item ids must stay unique');
  for (const legacy of ['lemonade', 'icecream', 'latte']) assert(ITEM_BY_ID[legacy], 'existing inventory id must survive');
  let bought = 0;
  for (const shop of ['mixue', 'cotti']) {
    const counter = meta.labels.find(l => l.id === shop)!;
    assert(counter && !counter.snapped);
    assert.deepEqual(shopsAt(counter.id), [shop]);
    assert.equal(counterShopAt(counter.id), shop);
    const pos = { x: counter.x, y: counter.y + 1, b: null };
    for (const item of SHOPS[shop].items) {
      const def = ITEM_BY_ID[item];
      assert(def?.price && def.food && def.buff, 'every menu entry must be priced, consumable and have an ability buff');
      const coins = game.state(id)!.coins;
      assert.equal(game.buy(id, shop, item, 2, pos), null);
      assert.equal(game.state(id)!.coins, coins - def.price * 2);
      assert.equal(game.count(id, item), 2);
      assert(game.found(id, item), 'purchase unlocks the collection');
      store.db.prepare('update accounts set hunger = 20 where id = ?').run(id);
      game.use(id, item);
      semester.buff(id, def.buff);
      assert.equal(game.count(id, item), 1);
      assert.equal(game.hunger(id), 20 + def.food);
      assert.equal(semester.state(id).buffs[def.buff], now + BUFF_MS);
      bought++;
    }
    const item = SHOPS[shop].items[0], coins = game.state(id)!.coins, quantity = game.count(id, item);
    assert(game.buy(id, shop, item, 1, { x: 558, y: 622, b: null }), 'remote purchase must be rejected');
    assert(game.buy(id, shop, 'papers', 1, pos), 'off-menu item must be rejected');
    const otherItem = SHOPS[shop === 'mixue' ? 'cotti' : 'mixue'].items[0];
    assert(game.buy(id, shop, otherItem, 1, pos), 'other brand menu must not leak into this shop');
    assert.equal(game.state(id)!.coins, coins);
    assert.equal(game.count(id, item), quantity);
    store.db.prepare('update accounts set coins = 0 where id = ?').run(id);
    assert(game.buy(id, shop, item, 1, pos), 'insufficient funds must be rejected');
    assert.equal(game.count(id, item), quantity);
    game.addCoins(id, 1000);
  }
  assert(!shopsAt('canteen1').some(id => ['tea', 'mixue', 'cotti'].includes(id)), 'drinks belong at their storefronts');
  const firstExpiry = semester.state(id).buffs.int!;
  now += 60000;
  semester.buff(id, 'int');
  assert.equal(semester.state(id).buffs.int, now + BUFF_MS, 'another coffee refreshes the timer');
  assert.equal(semester.state(id).buffs.int! - firstExpiry, 60000, 'duration must not stack');
  const xp = semester.state(id).xp.int;
  semester.addXp(id, 'int', 2);
  assert.equal(semester.state(id).xp.int - xp, 2 * BUFF_MUL, 'active buff boosts experience');
  now += BUFF_MS + 1;
  semester.addXp(id, 'int', 2);
  assert.equal(semester.state(id).xp.int - xp, 2 * BUFF_MUL + 2, 'expired buff stops boosting experience');
  console.log(`PASS: ${bought} menu items purchased, charged, added to bag/collection and consumed; remote, off-menu and insufficient-funds purchases rejected.`);
  console.log('PASS: ability buffs, 15-minute expiry, experience multiplier and refresh without stacking.');
} finally {
  store.db.close();
  rmdirSync(temp);
}
