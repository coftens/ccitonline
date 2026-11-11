/** Upgrade a database made by the actual r48 server, using synthetic users only. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';

const legacy = resolve(process.argv[2] ?? 'C:/www/online/output/wonders-stage-20261108/release-workspace');
const root = resolve('.'), out = resolve('output/r48-migration', randomUUID());
const runtime = join(out, 'legacy-runtime'), dbFile = join(out, 'synthetic.db');
const checks: string[] = [], secrets: string[] = [], children: ChildProcess[] = [];
mkdirSync(out, { recursive: true });
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const day = (ms = Date.now()) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
const check = (name: string, test: () => void) => { test(); checks.push(name); console.log(`PASS ${name}`); };
const mkdirCopy = (source: string, target: string) => { mkdirSync(dirname(target), { recursive: true }); copyFileSync(source, target); };
const oldMain = join(legacy, 'apps/server/src/main.ts'), oldShared = join(legacy, 'packages/shared/src/index.ts');
assert(existsSync(oldMain) && existsSync(oldShared), 'Pass the extracted r48 source workspace');
// Bundle legacy @cziu/shared explicitly. Resolving it through the current workspace would invalidate this rehearsal.
const bundle = join(runtime, 'apps/server/src/main.mjs');
await build({ entryPoints: [oldMain], outfile: bundle, bundle: true, format: 'esm', platform: 'node', target: 'node22', packages: 'external', logLevel: 'silent', metafile: true,
  plugins: [{ name: 'exact-legacy-shared', setup(builder) { builder.onResolve({ filter: /^@cziu\/shared$/ }, () => ({ path: oldShared })); } }],
}).then(result => {
  const inputs = Object.keys(result.metafile!.inputs).map(p => resolve(p));
  assert(inputs.some(p => p === oldShared));
  assert(inputs.every(p => p.startsWith(legacy + '/') || p.startsWith(legacy + '\\')), 'Legacy bundle included current source');
  writeFileSync(join(out, 'legacy-source-manifest.json'), JSON.stringify(inputs.map(path => ({ path: path.slice(legacy.length + 1), sha256: sha(path) })), null, 2));
});
for (const relative of ['apps/server/src/admin.html', 'apps/server/data/badwords.txt', ...['campus.json', 'campus.bin', 'interiors.json', 'npc.json', 'plants.json'].map(name => `apps/client/public/campus/${name}`)]) {
  mkdirCopy(join(legacy, relative), join(runtime, relative));
}
const port = await new Promise<number>((yes, no) => { const server = createServer(); server.once('error', no); server.listen(0, '127.0.0.1', () => { const a = server.address(); assert(a && typeof a !== 'string'); server.close(() => yes(a.port)); }); });
let processNow: ChildProcess | null = null;
const stop = async () => { const child = processNow; if (!child) return; processNow = null; child.kill(); await new Promise<void>(yes => { if (child.exitCode !== null || child.signalCode !== null) yes(); else child.once('exit', () => yes()); }); };
const start = async (entry: string, label: string) => {
  assert.equal(processNow, null);
  const admin = randomUUID(); secrets.push(admin);
  const child = spawn(process.execPath, entry.endsWith('.mjs') ? [entry] : ['--import', 'tsx', entry], {
    cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), BIND_HOST: '127.0.0.1', DB_FILE: dbFile,
      ADMIN_TOKEN: admin, LOG_DIR: join(out, `${label}-logs`), PHOTO_DIR: join(out, 'photos'), BAND_MUSIC_DIR: join(out, 'music'), STUDENT_ROSTER_FILE: join(out, 'no-student-roster.json') },
  });
  processNow = child; children.push(child); let log = '';
  await new Promise<void>((yes, no) => {
    const timer = setTimeout(() => no(Error(`${label} server startup timed out`)), 20000);
    const inspect = (data: Buffer) => { log += data.toString(); if (log.includes('[server] ')) { clearTimeout(timer); yes(); } };
    child.stdout!.on('data', inspect); child.stderr!.on('data', data => { log += data.toString(); });
    child.once('exit', code => { clearTimeout(timer); if (!log.includes('[server] ')) no(Error(`${label} server startup failed (${code}): ${log}`)); });
  });
};
const api = async (method: string, path: string, body?: unknown, token?: string) => {
  const response = await fetch(`http://127.0.0.1:${port}/campus/api/${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const value = await response.json() as any;
  return { status: response.status, value };
};
const open = () => { const db = new DatabaseSync(dbFile); db.exec('pragma busy_timeout=5000'); return db; };
const table = (db: DatabaseSync, name: string) => db.prepare(`select * from ${name} order by rowid`).all();
const accounts = (db: DatabaseSync) => db.prepare('select id,user,name,gender,title,created,stamps,role,rep,credit,coins,hunger,bag,found,quest_day,quests,quest_total,sem,fishing,active_sec from accounts order by id').all();
const preserved = ['follows', 'relations', 'clubs', 'club_members', 'club_standins', 'account_looks', 'wonder_pre', 'wonder_saves', 'wonder_ends', 'wonder_enrollment', 'wonder_tickets'];
const newEmpty = ['farm_accounts', 'farm_plots', 'farm_orders', 'registration_gifts', 'invitation_referrals', 'story_flags'];
const rows: { id: number; user: string; name: string; token: string; pass: string }[] = [];
const oldStates = new Map<number, any>();
let baseline: { accounts: any[]; tables: Record<string, unknown>; sessions: unknown };
try {
  await start(bundle, 'r48');
  for (let i = 0; i < 3; i++) {
    const user = `r48_${i}_${randomUUID().slice(0, 5)}`, name = `迁移虚构${i}`, pass = randomUUID(); secrets.push(pass);
    const response = await api('POST', 'register', { user, name, pass, gender: 'undisclosed' });
    assert.equal(response.status, 200); const { token, account } = response.value; secrets.push(token);
    rows.push({ id: account.id, user, name, pass, token });
    const me = await api('GET', 'me', undefined, token); assert.equal(me.status, 200); oldStates.set(account.id, me.value.self);
  }
  await stop();
  {
    const db = open();
    assert.equal(db.prepare("select 1 from sqlite_master where name='farm_accounts'").get(), undefined);
    assert(!db.prepare('pragma table_info(accounts)').all().some(c => c.name === 'inventory_stacks'));
    const now = Date.now(), today = day();
    for (const [i, row] of rows.entries()) {
      const current = db.prepare('select quests,sem from accounts where id=?').get(row.id)!;
      const quests = JSON.parse(String(current.quests)); quests[0].step = 3; quests[1].step = 2; quests[2].step = 1;
      const sem = JSON.parse(String(current.sem) || JSON.stringify(oldStates.get(row.id).sem)); sem.xp = { int: 22, fit: 17, cha: 9, cra: 14 }; sem.credits = 18; sem.myst = { corridor: 1, shelf404: 2 }; sem.title = '虚构纪念';
      const bag = { bread: 2004 + i, water: 5, parcel: 1, legacy_unknown_material: 7 };
      db.prepare('update accounts set coins=?,bag=?,role=?,rep=?,credit=?,login_day=?,active_day=?,active_sec=?,quest_day=?,quests=?,sem=?,stamps=?,quest_total=?,created=? where id=?')
        .run(123 + i, JSON.stringify(bag), i === 0 ? 'student' : 'player', 44 + i, 77, today, today, [700.125, 600, 599.75][i], today, JSON.stringify(quests), JSON.stringify(sem), JSON.stringify({ south_gate: now }), 9, 1, row.id);
    }
    db.prepare('insert into follows(acct,target,at) values(?,?,?)').run(rows[0].id, rows[1].id, now);
    db.prepare('insert into relations(a,b,kind,at) values(?,?,?,?)').run(rows[0].id, rows[1].id, 'friend', now);
    const campus = JSON.parse(readFileSync(join(legacy, 'apps/client/public/campus/campus.json'), 'utf8'));
    const slot = campus.structures.find((s: any) => s.t === 'club_stall' && s.k).k;
    db.prepare("insert into clubs(id,slot,name,acct,status,at,reviewed) values(1,?,?,?,'active',?,?)").run(slot, '虚构迁移社团', rows[0].id, now, now);
    db.prepare("insert into club_members(club,acct,status,at) values(1,?,'member',?)").run(rows[1].id, now);
    db.prepare('insert into club_standins(club,acct,pos) values(1,?,0)').run(rows[1].id);
    db.prepare('insert into account_looks(acct,look) values(?,0)').run(rows[1].id);
    db.prepare('insert into wonder_pre(acct,json) values(?,?)').run(rows[0].id, JSON.stringify(['p_notice', 'p_myst']));
    const save = { done: ['n_start'], items: ['page'], shown: ['d_board'], seals: [], open: [], mood: {}, ch: 1, check: null, fp: [], rules: false, chaser: null };
    db.prepare('insert into wonder_saves(owner,json,at) values(?,?,?)').run(rows[0].id, JSON.stringify(save), now);
    db.prepare("insert into wonder_ends(acct,ending,at) values(?,'seat',?)").run(rows[1].id, now);
    db.prepare("insert or replace into wonder_enrollment(acct,status) values(?,'accepted')").run(rows[0].id);
    db.prepare("insert or replace into wonder_enrollment(acct,status) values(?,'accepted')").run(rows[1].id);
    db.prepare('insert into wonder_tickets(acct,issued,used) values(?,?,?)').run(rows[0].id, now, now);
    baseline = { accounts: accounts(db), tables: Object.fromEntries(preserved.map(name => [name, table(db, name)])), sessions: db.prepare('select count(*) n from sessions').get() };
    db.close();
  }
  check('actual r48 HTTP registrations created a pre-farming database; only synthetic balances and progress were added', () => assert.equal(baseline.accounts.length, 3));
  await start(resolve('apps/server/src/main.ts'), 'upgrade');
  {
    const db = open();
    check('first current-server startup preserves every sampled old account field, balance, inventory and task', () => assert.deepEqual(accounts(db), baseline.accounts));
    check('club membership, relationships, appearances and mystery saves/enrollment/tickets survive unchanged', () => { for (const name of preserved) assert.deepEqual(table(db, name), baseline.tables[name], name); });
    check('startup does not claim farms, grant welcome gifts, mark stories or bind invitations for old users', () => { for (const name of newEmpty) assert.equal(Number(db.prepare(`select count(*) n from ${name}`).get()!.n), 0, name); });
    check('recorded active_sec is migrated once as a precise lower bound, not account age', () => assert.deepEqual(db.prepare('select lifetime_online_sec from accounts order by id').all().map(r => r.lifetime_online_sec), [700.125, 600, 599.75]));
    check('already completed old errands reserve shared daily quota without rewriting old reward promises', () => { for (const row of rows) assert.equal(Number(db.prepare('select count(*) n from daily_completions where acct=? and day=?').get(row.id, day())!.n), 1); });
    db.close();
  }
  for (const [i, row] of rows.entries()) {
    const me = await api('GET', 'me', undefined, row.token); assert.equal(me.status, 200);
    const expected = JSON.parse(baseline.accounts[i].bag), totals: Record<string, number> = {};
    for (const stack of me.value.self.inventory.slots) if (stack) { assert(stack.count <= 999); assert(!stack.item.startsWith('farm_tool_')); totals[stack.item] = (totals[stack.item] ?? 0) + stack.count; }
    assert.deepEqual(totals, expected); assert.deepEqual(me.value.self.quests, JSON.parse(baseline.accounts[i].quests));
    assert.equal(me.value.self.coins, baseline.accounts[i].coins); assert.equal(me.value.self.inventory.slots.length >= 64, true);
    assert.equal((await api('GET', 'me/welcome', undefined, row.token)).value.welcome, null);
    const invitation = await api('POST', 'me/invitation', {}, row.token); assert.equal(invitation.status, i === 0 ? 200 : 403); assert.equal(invitation.value.playedSeconds, [700.125, 600, 599.75][i]);
    const login = await api('POST', 'login', { user: row.user, pass: row.pass }); assert.equal(login.status, 200); secrets.push(login.value.token);
  }
  check('old sessions/passwords work; lazy bag conversion preserves >999 and unknown items without granting farm tools', () => {});
  check('old welcome remains absent; strict >600 invitation boundary survives migration with no offline accrual', () => {});
  await stop();
  let migrated: any;
  {
    const db = open();
    migrated = { accounts: accounts(db), inventory: db.prepare('select inventory_order,inventory_stacks,inventory_revision,inventory_version,lifetime_online_sec from accounts order by id').all(), codes: table(db, 'invitation_codes'), daily: table(db, 'daily_completions') };
    check('lazy inventory preserves all old non-inventory fields and exact totals', () => assert.deepEqual(migrated.accounts, baseline.accounts));
    db.close();
  }
  await start(resolve('apps/server/src/main.ts'), 'restart');
  {
    const db = open();
    check('second full startup is idempotent for old data, stack IDs, invitation time/code and daily quota', () => {
      assert.deepEqual(accounts(db), migrated.accounts);
      assert.deepEqual(db.prepare('select inventory_order,inventory_stacks,inventory_revision,inventory_version,lifetime_online_sec from accounts order by id').all(), migrated.inventory);
      assert.deepEqual(table(db, 'invitation_codes'), migrated.codes); assert.deepEqual(table(db, 'daily_completions'), migrated.daily);
      for (const name of preserved) assert.deepEqual(table(db, name), baseline.tables[name]);
      for (const name of newEmpty) assert.equal(Number(db.prepare(`select count(*) n from ${name}`).get()!.n), 0, name);
    });
    check('synthetic upgraded database passes SQLite quick_check', () => assert.equal(db.prepare('pragma quick_check').get()!.quick_check, 'ok'));
    db.close();
  }
  await stop();
  const report = { passed: true, checks, legacy: { mainSha256: sha(oldMain), sharedEntrySha256: sha(oldShared), sourceManifest: 'legacy-source-manifest.json' }, database: dbFile,
    limits: ['Only synthetic users and progress; no production database, roster, env file or credentials were read.', 'Old server main/shared are bundled from the specified r48 source; all legacy registrations and current reads use real HTTP.', 'Balances, large/unknown bag quantities, club membership and mystery progress are explicit offline fixtures, not genuine users.', 'No concurrent production writers or original real-world data anomalies were exercised; deployment requires its own consistent database backup.', 'r48 has no farming orders; zero new farm orders and existing errands were checked, not a fabricated legacy farm-order schema.'] };
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`${checks.length} r48 migration groups passed; ${join(out, 'report.json')}`);
} catch (error) {
  let message = error instanceof Error ? error.stack ?? error.message : String(error);
  for (const secret of secrets) message = message.replaceAll(secret, '[redacted]');
  console.error(message); process.exitCode = 1;
} finally { await stop(); for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill(); }
