/** Invitation rules and atomic registration against the production SQLite modules. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { COINS, FARM_AREA, FARM_STARTER_ITEMS, INVITATION_COIN_BONUS, INVITED_REGISTRATION_BONUS, INVITER_REWARD, ITEM_BY_ID, REGISTRATION_GIFT, INVENTORY_RULES, type CampusMeta } from '@cziu/shared';
import { Store } from '../src/store';
import { Game } from '../src/game';
import { Farming } from '../src/farming';
import { inventoryTotals } from '../src/inventoryData';

const out = resolve('output/invitations/module', randomUUID());
mkdirSync(out, { recursive: true });
const meta = JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'), 'utf8')) as CampusMeta;
const realNow = Date.now;
let now = Date.UTC(2026, 10, 10, 12), serial = 0;
Date.now = () => now;
const store = new Store(join(out, 'test.db')), db = store.db;
let game = new Game(db, meta, join(out, 'photos'));
const checks: string[] = [];
const check = (name: string, fn: () => void) => { fn(); checks.push(name); console.log(`PASS ${name}`); };
const account = () => {
  const suffix = ++serial;
  const result = store.register(`inv_${suffix}`, randomUUID(), `邀请验证${suffix}`, '');
  assert.notEqual(typeof result, 'string');
  if (typeof result === 'string') throw Error(result);
  return result;
};
const register = (code?: unknown) => {
  const suffix = ++serial;
  const result = game.invitations.register(store, `inv_${suffix}`, randomUUID(), `邀请验证${suffix}`, '', 'undisclosed', code);
  if (typeof result === 'string') throw Error(result);
  return result;
};
const bag = (id: number) => JSON.parse(String(db.prepare('select bag from accounts where id=?').get(id)!.bag));
const coins = (id: number) => Number(db.prepare('select coins from accounts where id=?').get(id)!.coins);
const sum = (...parts: Readonly<Record<string, number>>[]) => {
  const result: Record<string, number> = {};
  for (const part of parts) for (const [id, n] of Object.entries(part)) result[id] = (result[id] ?? 0) + n;
  return result;
};
const totals = (id: number) => ({ ...inventoryTotals(game.inventory.state(id).slots) });

try {
  check('reward catalog contains existing items with modest positive quantities', () => {
    assert.equal(INVITATION_COIN_BONUS, 200);
    for (const bundle of [REGISTRATION_GIFT, INVITED_REGISTRATION_BONUS, INVITER_REWARD]) {
      for (const [id, n] of Object.entries(bundle)) { assert(ITEM_BY_ID[id]); assert(Number.isSafeInteger(n) && n > 0); }
    }
  });
  const timed = account().account.id;
  check('599 and exactly 600 seconds reject; 600.001 seconds succeeds', () => {
    game.online(timed); now += 599000;
    assert.equal(game.invitations.generate(timed).eligible, false);
    now += 1000;
    assert.equal(game.invitations.generate(timed).playedSeconds, 600);
    assert.equal(game.invitations.generate(timed).code, null);
    now += 1;
    const state = game.invitations.generate(timed);
    assert.equal(state.playedSeconds, 600.001); assert.equal(state.eligible, true);
    assert.match(state.code!, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(game.invitations.generate(timed).code, state.code);
  });
  check('account-wide cursor does not multiply repeated windows or reset on second online', () => {
    const before = game.playedSeconds(timed);
    game.online(timed); now += 8000;
    game.active(timed); game.active(timed); game.online(timed);
    assert.equal(game.playedSeconds(timed), before + 8);
  });
  check('disconnect settles once; offline reads add nothing; reconnect resumes', () => {
    now += 4000; game.offline(timed); const before = game.playedSeconds(timed);
    now += 3600000; assert.equal(game.playedSeconds(timed), before);
    game.online(timed); now += 2000; assert.equal(game.playedSeconds(timed), before + 2);
    game.offline(timed);
  });
  check('lifetime progress survives a date boundary without daily-counter loss', () => {
    const before = game.playedSeconds(timed);
    now += 86400000; game.online(timed); now += 1500; game.active(timed); game.offline(timed);
    assert.equal(game.playedSeconds(timed), before + 1.5);
    assert.equal(Number(db.prepare('select active_sec from accounts where id=?').get(timed)!.active_sec), 1.5);
  });
  check('failing code insert preserves settled seconds and the next interval', () => {
    const id = account().account.id; game.online(id); now += 601000;
    db.exec("create trigger fail_invite before insert on invitation_codes begin select raise(abort,'test code failure'); end");
    assert.throws(() => game.invitations.generate(id), /test code failure/);
    assert.equal(Number(db.prepare('select lifetime_online_sec from accounts where id=?').get(id)!.lifetime_online_sec), 601);
    db.exec('drop trigger fail_invite'); now += 2500;
    assert.equal(game.invitations.generate(id).playedSeconds, 603.5);
    game.offline(id);
  });
  const inviteCode = game.invitations.state(timed).code!;
  let normalId = 0;
  check('ordinary registration receives exact basic gift, no farm ownership or extra coins', () => {
    const result = register(); normalId = result.account.id;
    assert.deepEqual(result.welcome, { items: REGISTRATION_GIFT, coins: 0, invited: false, seen: false });
    assert.deepEqual(bag(normalId), REGISTRATION_GIFT); assert.deepEqual(totals(normalId), REGISTRATION_GIFT);
    assert.equal(Number(db.prepare('select coins from accounts where id=?').get(normalId)!.coins), COINS.start);
    assert(!game.inventory.state(normalId).slots.some(s => s?.item.startsWith('farm_tool_')));
    assert.equal(result.inviterId, null);
  });
  let invitedId = 0;
  check('one invited registration grants both exact rewards and a single durable binding', () => {
    const before = bag(timed), coinsBefore = coins(timed), result = register(inviteCode); invitedId = result.account.id;
    assert.equal(result.inviterId, timed); assert.equal(result.welcome.invited, true);
    assert.deepEqual(result.welcome.items, sum(REGISTRATION_GIFT, INVITED_REGISTRATION_BONUS));
    assert.deepEqual(bag(invitedId), result.welcome.items); assert.deepEqual(totals(invitedId), bag(invitedId));
    assert.deepEqual(bag(timed), sum(before, INVITER_REWARD)); assert.equal(game.invitations.state(timed).invitedCount, 1);
    assert.equal(result.welcome.coins, INVITATION_COIN_BONUS);
    assert.equal(coins(invitedId), COINS.start + INVITATION_COIN_BONUS);
    assert.equal(coins(timed), coinsBefore + INVITATION_COIN_BONUS);
    assert.equal(game.invitations.state(timed).rewardCoins, INVITATION_COIN_BONUS);
    assert(!('coins' in bag(invitedId)) && !('coins' in bag(timed)));
  });
  check('welcome reads, repeated seen and existing-account register/login never repeat a reward', () => {
    const before = bag(invitedId), inviterBefore = bag(timed), balances = [coins(invitedId), coins(timed)];
    game.invitations.welcome(invitedId); game.invitations.seen(invitedId); game.invitations.seen(invitedId);
    assert.equal(game.invitations.welcome(invitedId)?.seen, true);
    const row = db.prepare('select user,name from accounts where id=?').get(invitedId)!;
    const duplicate = game.invitations.register(store, String(row.user), randomUUID(), String(row.name), '', 'undisclosed', inviteCode);
    assert.equal(typeof duplicate, 'string'); assert.equal(store.login(String(row.user), 'wrong-password'), null);
    assert.deepEqual(bag(invitedId), before); assert.deepEqual(bag(timed), inviterBefore);
    assert.equal(game.invitations.state(timed).invitedCount, 1);
    assert.deepEqual([coins(invitedId), coins(timed)], balances);
  });
  check('malformed, nonexistent or banned invitation falls back to ordinary registration', () => {
    const inviterBefore = coins(timed), countBefore = game.invitations.state(timed).invitedCount;
    for (const code of [null, {}, 'broken', 'x'.repeat(32)]) {
      assert.equal(game.invitations.preview(code).valid, false);
      const result = register(code);
      assert.equal(result.welcome.invited, false); assert.equal(result.welcome.coins, 0);
      assert.equal(coins(result.account.id), COINS.start);
    }
    db.prepare('update accounts set banned_until=? where id=?').run(now + 10000, timed);
    assert.equal(game.invitations.preview(inviteCode).valid, false);
    const banned = register(inviteCode);
    assert.equal(banned.welcome.invited, false); assert.equal(banned.welcome.coins, 0);
    assert.equal(coins(banned.account.id), COINS.start);
    assert.equal(game.invitations.generate(timed).eligible, false);
    db.prepare('update accounts set banned_until=0 where id=?').run(timed);
    assert.equal(game.invitations.preview(inviteCode).valid, true);
    assert.equal(coins(timed), inviterBefore); assert.equal(game.invitations.state(timed).invitedCount, countBefore);
  });
  check('late award failure rolls back new account, session, both balances, inventories, discovery and binding', () => {
    const snapshot = () => ({ accounts: store.count('accounts'), sessions: store.count('sessions'),
      inviter: db.prepare('select coins,bag,found,inventory_stacks,inventory_revision from accounts where id=?').get(timed),
      referrals: Number(db.prepare('select count(*) n from invitation_referrals').get()!.n),
      gifts: Number(db.prepare('select count(*) n from registration_gifts').get()!.n) });
    const before = snapshot();
    db.exec("create trigger fail_gift before insert on registration_gifts begin select raise(abort,'test gift failure'); end");
    assert.throws(() => register(inviteCode), /test gift failure/);
    assert.deepEqual(snapshot(), before); db.exec('drop trigger fail_gift');
  });
  check('incomplete newcomer coin credit rolls back the prior inviter award and entire registration', () => {
    const snapshot = () => ({ accounts: store.count('accounts'), sessions: store.count('sessions'),
      inviter: db.prepare('select coins,bag,found,inventory_stacks,inventory_revision from accounts where id=?').get(timed),
      referrals: Number(db.prepare('select count(*) n from invitation_referrals').get()!.n),
      gifts: Number(db.prepare('select count(*) n from registration_gifts').get()!.n) });
    const before = snapshot();
    db.exec(`create trigger ignore_newcomer_coins before update of coins on accounts when new.id <> ${timed}
      begin select raise(ignore); end`);
    assert.throws(() => register(inviteCode), /Registration coins were not fully granted/);
    assert.deepEqual(snapshot(), before); db.exec('drop trigger ignore_newcomer_coins');
  });
  check('a completely occupied inventory expands while preserving each existing exact stack', () => {
    const full = account().account.id; game.active(full, 601);
    const code = game.invitations.generate(full).code!;
    const items = Object.keys(ITEM_BY_ID).filter(id => !['farm_bread', 'farm_fiber'].includes(id) && !id.startsWith('farm_tool_')).slice(0, 24);
    assert.equal(items.length, 24);
    const slots = items.map(item => ({ stackId: randomUUID(), item, count: INVENTORY_RULES.stackMax }));
    db.prepare('update accounts set bag=?,inventory_stacks=?,inventory_order=?,inventory_version=1 where id=?')
      .run(JSON.stringify(Object.fromEntries(items.map(id => [id, INVENTORY_RULES.stackMax]))), JSON.stringify(slots), JSON.stringify(items), full);
    const before = bag(full), coinsBefore = coins(full), newcomer = register(code);
    const after = game.inventory.state(full);
    assert.deepEqual(after.slots.slice(0, 24), slots); assert(after.slots.length > 24);
    assert.deepEqual(bag(full), sum(before, INVITER_REWARD)); assert.deepEqual(totals(full), bag(full));
    assert.equal(coins(full), coinsBefore + INVITATION_COIN_BONUS);
    assert.equal(coins(newcomer.account.id), COINS.start + INVITATION_COIN_BONUS);
  });
  check('inviter need not be online, and two different newcomers each receive one binding', () => {
    const before = bag(timed), coinsBefore = coins(timed), count = game.invitations.state(timed).invitedCount;
    const first = register(inviteCode), second = register(inviteCode);
    assert.deepEqual(bag(timed), sum(before, INVITER_REWARD, INVITER_REWARD));
    assert.equal(game.invitations.state(timed).invitedCount, count + 2);
    assert.equal(coins(timed), coinsBefore + 2 * INVITATION_COIN_BONUS);
    for (const result of [first, second]) assert.equal(coins(result.account.id), COINS.start + INVITATION_COIN_BONUS);
  });
  check('legacy invited and ordinary receipts migrate coins as zero once without retroactive awards', () => {
    const legacy = new Store(join(out, 'legacy-gifts.db'));
    legacy.db.exec(`alter table accounts add column coins integer not null default 123;
      alter table accounts add column bag text not null default '{}';
      create table registration_gifts (acct integer primary key, items text not null, invited integer not null,
        inviter_name text, seen integer not null default 0, created integer not null);`);
    const oldAccounts = [false, true].map((invited, index) => {
      const result = legacy.register(`gift_legacy_${index}`, randomUUID(), `旧礼包${index}`, '');
      assert(typeof result !== 'string');
      const items = invited ? sum(REGISTRATION_GIFT, INVITED_REGISTRATION_BONUS) : { ...REGISTRATION_GIFT };
      legacy.db.prepare('update accounts set bag=? where id=?').run(JSON.stringify(items), result.account.id);
      legacy.db.prepare('insert into registration_gifts(acct,items,invited,inviter_name,created) values(?,?,?,?,?)')
        .run(result.account.id, JSON.stringify(items), invited ? 1 : 0, invited ? '旧邀请人' : null, 1);
      return { id: result.account.id, items, invited };
    });
    for (let restart = 0; restart < 2; restart++) {
      const migrated = new Game(legacy.db, meta, join(out, 'legacy-gift-photos'));
      for (const old of oldAccounts) {
        assert.deepEqual(migrated.invitations.welcome(old.id), { items: old.items, coins: 0, invited: old.invited,
          ...(old.invited ? { inviterName: '旧邀请人' } : {}), seen: false });
        assert.equal(Number(legacy.db.prepare('select coins from accounts where id=?').get(old.id)!.coins), 123);
        assert.deepEqual({ ...inventoryTotals(migrated.inventory.state(old.id).slots) }, old.items);
      }
      assert.equal(legacy.db.prepare('pragma table_info(registration_gifts)').all().filter(row => row.name === 'coins').length, 1);
    }
    legacy.db.close();
  });
  check('legacy migration takes only recorded daily seconds once; restart counts no downtime', () => {
    const legacy = new Store(join(out, 'legacy.db'));
    const result = legacy.register('legacy_user', randomUUID(), '旧档验证', ''); assert(typeof result !== 'string');
    legacy.db.exec('alter table accounts add column active_sec real not null default 0');
    legacy.db.prepare('update accounts set active_sec=700.125,created=1 where id=?').run(result.account.id);
    let migrated = new Game(legacy.db, meta, join(out, 'legacy-photos'));
    assert.equal(migrated.playedSeconds(result.account.id), 700.125);
    legacy.db.prepare('update accounts set active_sec=9999 where id=?').run(result.account.id);
    now += 86400000; migrated = new Game(legacy.db, meta, join(out, 'legacy-photos'));
    assert.equal(migrated.playedSeconds(result.account.id), 700.125);
    assert.equal(migrated.invitations.welcome(result.account.id), null);
    legacy.db.close();
  });
  check('first farming claim adds its own supplies without replacing or repeating the registration gift', () => {
    const newcomer = register(), id = newcomer.account.id, before = bag(id), receipt = game.invitations.welcome(id);
    const farm = new Farming(db, game), pos = { ...FARM_AREA.gate, b: null };
    assert(farm.handle(id, { t: 'farm', op: 'claim', rid: randomUUID() }, pos, null).changed);
    const combined = sum(before, FARM_STARTER_ITEMS);
    assert.deepEqual(bag(id), combined); assert.deepEqual(game.invitations.welcome(id), receipt);
    assert(!farm.handle(id, { t: 'farm', op: 'claim', rid: randomUUID() }, pos, null).changed);
    game.invitations.seen(id);
    assert.deepEqual(bag(id), combined);
  });
  check('reopened database preserves code, gift read state, binding and both inventories', () => {
    const before = { timed: bag(timed), newcomer: bag(invitedId), coins: [coins(timed), coins(invitedId)],
      state: game.invitations.state(timed), gift: game.invitations.welcome(invitedId) };
    const reopened = new Store(join(out, 'test.db'));
    game = new Game(reopened.db, meta, join(out, 'photos'));
    assert.deepEqual(game.invitations.state(timed), before.state); assert.deepEqual(game.invitations.welcome(invitedId), before.gift);
    assert.deepEqual({ ...inventoryTotals(game.inventory.state(timed).slots) }, before.timed);
    assert.deepEqual({ ...inventoryTotals(game.inventory.state(invitedId).slots) }, before.newcomer);
    assert.deepEqual([timed, invitedId].map(id => Number(reopened.db.prepare('select coins from accounts where id=?').get(id)!.coins)), before.coins);
    reopened.db.close();
  });
  writeFileSync(join(out, 'report.json'), JSON.stringify({ passed: true, checks,
    limits: ['Production modules and SQLite with controlled server clock, not ten minutes of natural online play.', 'The full-inventory case is an explicit data fixture. HTTP authorization and live sockets are tested separately.', 'No browser UI, physical device or long-term economic balance is claimed.'] }, null, 2));
  console.log(`${checks.length} invitation module checks passed; report ${join(out, 'report.json')}`);
} finally { Date.now = realNow; db.close(); }
