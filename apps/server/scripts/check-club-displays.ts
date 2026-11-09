/** Club display permissions, persistence, text boundaries and membership lifecycle; isolated database only. */
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { CLUB_RULES, clubBubbleLines, type CampusMeta, type StallMsg } from '@cziu/shared';
import { Store } from '../src/store';
import { Game } from '../src/game';
import { Stalls } from '../src/stalls';

const meta = JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json', import.meta.url), 'utf8')) as CampusMeta;
const store = new Store(':memory:'), db = store.db;
const dataDir = mkdtempSync(join(tmpdir(), 'cziu-club-display-'));
let checks = 0;
const check = (name: string, fn: () => void) => { fn(); checks++; console.log(`PASS ${name}`); };
try {
  new Game(db, meta, dataDir);
  const ids = ['社长', '成员甲', '成员乙', '成员丙', '待审核', '其他社团', '未同步'].map((name, i) => {
    const r = store.register(`display${i}`, randomUUID(), name, '');
    if (typeof r === 'string') throw new Error(r);
    db.prepare("update accounts set role = 'student' where id = ?").run(r.account.id);
    return r.account.id;
  });
  const [owner, a, b, c, pending, outsider, cold] = ids;
  // Existing installations start without the new column or tables.
  db.exec(`create table clubs (id integer primary key, slot text not null, preset text not null default '', name text not null,
    color integer not null default 0, motto text not null default '', intro text not null default '', activity text not null default '',
    recruit integer not null default 1, acct integer not null, status text not null, note text not null default '', reason text not null default '',
    at integer not null, reviewed integer)`);
  db.prepare("insert into clubs (id, slot, name, acct, status, at) values (1, 'club01', '测试社', ?, 'active', ?)").run(owner, Date.now());
  let stalls = new Stalls(db, meta);
  for (const [i, id] of ids.entries()) if (id !== cold) stalls.recordLook(id, 110 + i);
  for (const id of [a, b, c, cold, pending]) db.prepare('insert into club_members (club, acct, status, at) values (1, ?, ?, ?)').run(id, id === pending ? 'pending' : 'member', Date.now());
  stalls.reload();
  const act = (acct: number, m: StallMsg, clean = (s: string) => s) => stalls.act(acct, true, m, 543, 508, clean);
  const edit = (fields: object, acct = owner) => act(acct, { t: 'stall', op: 'edit', ...fields } as StallMsg);
  const fresh = () => { stalls = new Stalls(db, meta); };
  check('migrate existing club without losing its introduction or members', () => {
    assert.equal(stalls.all()[0].name, '测试社'); assert.equal(stalls.all()[0].bubble, '');
    assert.equal(stalls.all()[0].members.length, 4); assert.deepEqual(stalls.all()[0].standins, []);
  });
  check('only president can edit; members and outsiders cannot', () => {
    for (const id of [a, outsider]) assert.match(edit({ bubble: '冒名修改', standins: [a] }, id).err!, /只有社长/);
  });
  check('candidate list contains only president and full members, with missing looks explicit', () => {
    const candidates = stalls.mine(owner).displayCandidates;
    assert.deepEqual(candidates.map(c => c.acct).sort(), [owner, a, b, c, cold].sort());
    assert.equal(candidates.find(c => c.acct === cold)?.look, null);
    assert.deepEqual(stalls.mine(a).displayCandidates, []);
  });
  check('reject nonmembers, pending members and missing appearances', () => {
    for (const id of [outsider, pending, 999999]) assert.match(edit({ standins: [id] }).err!, /正式成员/);
    assert.match(edit({ standins: [cold] }).err!, /登录游戏/);
  });
  check('reject oversized, duplicate, noninteger and malformed stand-in lists', () => {
    for (const standins of [[owner, a, b, c], [a, a], [0], [1.5], ['2'], null, '1']) assert(edit({ standins }).err);
  });
  check('reject overlength and filtered text without partly saving a valid roster', () => {
    assert.match(edit({ bubble: '新'.repeat(25), standins: [a] }).err!, /24/);
    assert.match(edit({ bubble: 123 }).err!, /文字/);
    assert(act(owner, { t: 'stall', op: 'edit', bubble: '屏蔽词', standins: [a] }, s => s.replace('屏蔽', '**')).err);
    assert.deepEqual(stalls.all()[0].standins, []);
  });
  check('24 Unicode codepoints fit two lines; full selection including president saves', () => {
    const bubble = '🎨'.repeat(CLUB_RULES.bubble);
    assert(edit({ bubble, standins: [owner, a, b] }).ok);
    assert.equal([...stalls.all()[0].bubble].length, 24);
    assert.deepEqual(clubBubbleLines(bubble).split('\n').map(s => [...s].length), [12, 12]);
    assert.deepEqual(stalls.all()[0].standins.map(p => p.acct), [owner, a, b]);
    assert.equal(stalls.all()[0].standins[1].look, 111);
    assert.match(edit({ bubble: '' }).err!, /太快/);
  });
  check('reinitialization restores stored choices, text and appearances', () => {
    fresh(); assert.equal([...stalls.all()[0].bubble].length, 24);
    assert.deepEqual(stalls.all()[0].standins.map(p => p.acct), [owner, a, b]);
  });
  check('display edits preserve intro fields, intro edits preserve display fields', () => {
    assert(edit({ intro: '原有社团介绍' }).ok); fresh();
    assert(edit({ bubble: '欢迎\n\t 加入<>\u202e', standins: [a, b, c] }).ok);
    assert.equal(stalls.all()[0].bubble, '欢迎 加入'); assert.equal(stalls.all()[0].intro, '原有社团介绍');
    fresh(); assert(edit({ motto: '原有一句话' }).ok);
    assert.deepEqual(stalls.all()[0].standins.map(p => p.acct), [a, b, c]);
  });
  check('invalid selection does not partially save new text', () => {
    fresh(); assert(edit({ bubble: '不能保存', standins: [outsider] }).err);
    assert.equal(stalls.all()[0].bubble, '欢迎 加入');
  });
  check('appearance refresh republishes selected figure; unchanged appearance does not broadcast', () => {
    assert.equal(stalls.recordLook(a, 4242).list, true); assert.equal(stalls.all()[0].standins[0].look, 4242);
    assert.equal(stalls.recordLook(a, 4242).list, undefined);
    assert.equal(stalls.recordLook(a, NaN).list, undefined);
    assert(stalls.recordLook(cold, 0).accts?.includes(owner));
    assert.equal(stalls.mine(owner).displayCandidates.find(c => c.acct === cold)?.look, 0);
  });
  check('leaving removes figure permanently, including after rejoining', () => {
    assert(act(a, { t: 'stall', op: 'leave', club: 1 }).ok);
    assert(!stalls.all()[0].standins.some(p => p.acct === a));
    db.prepare("insert into club_members (club, acct, status, at) values (1, ?, 'member', ?)").run(a, Date.now());
    fresh(); assert(!stalls.all()[0].standins.some(p => p.acct === a));
  });
  check('kicking removes the selected figure immediately', () => {
    assert(act(owner, { t: 'stall', op: 'kick', acct: b }).ok);
    assert.deepEqual(stalls.all()[0].standins.map(p => p.acct), [c]);
  });
  check('president transfer retains valid figures and gives control only to new president', () => {
    assert(act(owner, { t: 'stall', op: 'transfer', acct: c }).ok);
    assert.deepEqual(stalls.all()[0].standins.map(p => p.acct), [c]);
    assert.match(edit({ bubble: '旧社长' }).err!, /只有社长/);
    assert(edit({ bubble: '', standins: [] }, c).ok);
    assert.equal(stalls.all()[0].bubble, ''); assert.deepEqual(stalls.all()[0].standins, []);
  });
  check('dissolving clears both the public display and stored selections', () => {
    fresh(); assert(edit({ bubble: '准备解散', standins: [c, owner] }, c).ok);
    assert(act(c, { t: 'stall', op: 'dissolve' }).ok); assert.deepEqual(stalls.all(), []);
    assert.equal((db.prepare('select count(*) n from club_standins').get() as { n: number }).n, 0);
  });
  console.log(`Club display checks passed: ${checks}`);
} finally { db.close(); rmdirSync(dataDir); }
