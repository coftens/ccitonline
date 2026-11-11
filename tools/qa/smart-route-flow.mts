/**
 * Two stateful local failure flows over the real game server: domestic binary WS -> Japan.
 * Account creation / location setup use public QA hooks. Claim and stack split use real UI.
 * No live endpoint, existing DB, browser profile or production credential is opened.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer as createNetServer } from 'node:net';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import { SmartRouteFixture } from './smart-route-fixture.mjs';

assert(process.env.PW_CORE, 'PW_CORE is required');
const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE);
const repoRoot = resolve('.'), out = resolve('output/playwright/smart-route', new Date().toISOString().replace(/[:.]/g, '-'));
mkdirSync(out, { recursive: true });
const checks: { name: string; details: unknown }[] = [], errors: string[] = [];
const children: ChildProcess[] = [], nodes: SmartRouteFixture[] = [];
const adminToken = randomUUID();
let serverOrigin = '', browser: any, page: any, context: any, vite: ViteDevServer | undefined, db: DatabaseSync | undefined;
let acct = 0, token = '', stage = 'initializing';
const pause = (ms: number) => new Promise<void>(yes => setTimeout(yes, ms));
const until = async (label: string, test: () => unknown, timeout = 25000) => {
  const end = Date.now() + timeout;
  while (!await test()) { assert(Date.now() < end, 'timeout: ' + label); await pause(75); }
};
const freePort = () => new Promise<number>((yes, no) => {
  const socket = createNetServer(); socket.once('error', no); socket.listen(0, '127.0.0.1', () => {
    const address = socket.address(); assert(address && typeof address !== 'string');
    socket.close(() => yes(address.port));
  });
});
const inventory = () => {
  const row = db!.prepare('select bag,inventory_stacks,inventory_revision from accounts where id=?').get(acct)!;
  return { bag: JSON.parse(String(row.bag)), slots: JSON.parse(String(row.inventory_stacks)),
    revision: Number(row.inventory_revision) };
};
const online = async () => {
  const response = await fetch(serverOrigin + '/campus/api/admin/online', { headers: { authorization: 'Bearer ' + adminToken } });
  assert(response.ok, 'local admin read failed');
  const rows: any[] = await response.json();
  return rows.filter(row => row.acct === acct).map(({ id, acct, line, x, y, place }) => ({ id, acct, line, x, y, place }));
};
const sceneState = () => page.evaluate(() => {
  const game = (window as any).__cziu, net = game.net(), farm = game.farming(), self = game.self();
  return { pos: game.state(), status: net.status, line: net.line, pid: net.me?.id ?? null,
    acct: self?.acct ?? null, level: game.level(),
    farm: { owner: farm.view?.owner ?? null, mine: farm.view?.mine ?? false,
      space: farm.view?.space ?? 'field', claimed: farm.personal?.claimed ?? false },
    inventory: self?.inventory, bag: self?.bag,
    route: (window as any).__routeScene?.net.routeDiagnostics() };
});
const selected = () => page.evaluate(() => (window as any).__routeScene?.net.routeDiagnostics().currentId);
const check = (name: string, details: unknown = {}) => { checks.push({ name, details }); console.log('PASS ' + name); };
const serverStateOn = (node: SmartRouteFixture, type: string, pid?: number) => {
  const links = node.traces.filter(t => t.direction === 'server' && t.type === 'welcome' &&
    t.state?.acct === acct && (pid === undefined || t.state?.pid === pid));
  const connection = links.at(-1)?.connection;
  return node.traces.findLast(t => t.direction === 'server' && t.type === type && t.connection === connection)?.state;
};
const compareInventory = async (expected: ReturnType<typeof inventory>) => {
  await until('client receives the authoritative inventory', async () => {
    const state = await sceneState();
    return state.inventory?.revision === expected.revision;
  });
  const state = await sceneState();
  assert.deepEqual(inventory(), expected);
  assert.deepEqual(state.inventory, { revision: expected.revision, slots: expected.slots });
  assert.deepEqual(state.bag, expected.bag);
  assert.equal(state.acct, acct);
};
const inject = async (clientContext: any) => {
  const config = { release: 'qa-r52', assets: [], probePath: 'route-probe.bin',
    realtime: nodes.map(node => ({ id: node.id, url: node.wsUrl })) };
  await clientContext.addInitScript(({ config, token }: any) => {
    (window as any).__CAMPUS_ROUTES__ = config;
    localStorage.setItem('cziu.token', token);
  }, { config, token });
};
const openPage = async () => {
  context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await inject(context);
  page = await context.newPage();
  page.on('pageerror', (error: Error) => errors.push(error.message));
  await page.goto(vite!.resolvedUrls!.local[0] + '?noreport=1');
  await page.waitForFunction(() => !!(window as any).__cziu?.self()?.acct);
  await until('real game online', async () => (await sceneState()).status === 'online');
  assert(!new URL(page.url()).searchParams.has('server'), 'the route configuration must select the actual candidate');
};

try {
  stage = 'isolated server startup';
  const port = await freePort(), vitePort = await freePort(); serverOrigin = 'http://127.0.0.1:' + port;
  const server = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], {
    cwd: repoRoot, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), BIND_HOST: '127.0.0.1', WEATHER: 'off', GUESTS_VISIBLE: '0',
      DB_FILE: join(out, 'test.db'), LOG_DIR: join(out, 'logs'), PHOTO_DIR: join(out, 'photos'),
      BAND_MUSIC_DIR: join(out, 'music'), STUDENT_ROSTER_FILE: join(out, 'no-roster.json'), ADMIN_TOKEN: adminToken },
  });
  children.push(server); server.stdout!.on('data', () => {}); server.stderr!.on('data', () => {});
  await until('owned server health', () => fetch(serverOrigin + '/campus/api/health').then(r => r.ok).catch(() => false));
  db = new DatabaseSync(join(out, 'test.db')); db.exec('pragma busy_timeout=5000');
  const registration = await fetch(serverOrigin + '/campus/api/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ user: 'route_' + randomUUID().slice(0, 8), pass: randomUUID(), name: '路由隔离验收', gender: 'undisclosed' }),
  });
  assert(registration.ok, 'isolated account registration');
  const account = await registration.json() as any; token = account.token; acct = account.account.id;
  assert(token && acct);
  assert((await fetch(serverOrigin + '/campus/api/me/welcome/seen', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: '{}',
  })).ok);
  for (const [id, delayMs] of [['cn-a', 15], ['cn-b', 180], ['jp', 70]] as const)
    nodes.push(await new SmartRouteFixture({ id, serverOrigin, delayMs }).start());
  process.env.GAME_PORT = String(port);
  const clientRoot = join(repoRoot, 'apps/client');
  vite = await createViteServer({
    root: clientRoot, configFile: join(clientRoot, 'vite.config.ts'), logLevel: 'error',
    server: { host: '127.0.0.1', port: vitePort, strictPort: true },
    plugins: [{ name: 'smart-route-qa-scene', enforce: 'pre', transform(code, id) {
      if (id.endsWith('/WorldScene.ts')) return code.replace('private exposeTestHook() {',
        'private exposeTestHook() { (window as any).__routeScene=this;');
    } }],
  });
  await vite.listen();
  browser = await chromium.launch({ executablePath: process.env.BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

  stage = 'domestic selected and private inventory preparation';
  await openPage(); assert.equal(await selected(), 'cn-a');
  await until('actual domestic binary position frames', () => nodes[0].counters.binaryMoves >= 5 && nodes[0].counters.binarySnapshots >= 5);
  for (const node of nodes) {
    const hellos = node.traces.filter(t => t.type === 'hello' && t.anonymous);
    assert(hellos.length > 0, 'each healthy candidate had a real anonymous connection');
    for (const hello of hellos) assert.deepEqual(hello.keys, ['t']);
    assert(node.traces.some(t => t.type === 'welcome' && t.anonymous && t.state?.ghost === true && t.state.acct === null));
  }
  assert.equal(nodes[0].counters.real, 1); assert.equal(nodes[1].counters.real, 0); assert.equal(nodes[2].counters.real, 0);
  check('three anonymous candidates; account hello and binary move/snapshot use cn-a only',
    nodes.map(node => ({ id: node.id, counters: { ...node.counters } })));

  await page.evaluate(() => (window as any).__cziu.teleport(231, 212)); await pause(650);
  const moveBefore = await sceneState();
  await page.evaluate(() => (window as any).__cziu.input(1, 0, true)); await pause(450);
  await page.evaluate(() => (window as any).__cziu.input(0, 0)); await pause(350);
  const moveAfter = await sceneState(), movingFrame = nodes[0].traces.findLast(trace => trace.type === 'binaryMove' &&
    trace.anonymous === false && (Number(trace.state?.state) & 4) !== 0), backendPosition = (await online())[0];
  assert(movingFrame && moveAfter.pos.x > moveBefore.pos.x + .5, 'real movement is encoded as binary through cn-a');
  assert(Math.abs(backendPosition.x - moveAfter.pos.x) < 1 && Math.abs(backendPosition.y - moveAfter.pos.y) < 1);
  check('domestic binary movement reaches the shared authoritative backend', { movingFrame, backendPosition });
  await page.keyboard.press('e'); await page.getByRole('button', { name: '领取农具与种子', exact: true }).click();
  await page.getByRole('dialog', { name: '新手园艺礼包' }).waitFor();
  await page.getByRole('button', { name: '开始耕种', exact: true }).click();
  await until('real private farm arrival', async () => (await sceneState()).farm.mine);
  const beforeSplit = inventory(), seedIndex = beforeSplit.slots.findIndex((stack: any) => stack?.item === 'seed_cabbage');
  assert(seedIndex >= 0 && beforeSplit.slots[seedIndex].count >= 2);
  const targetIndex = beforeSplit.slots.findIndex((stack: any, index: number) => !stack && index >= 8);
  assert(targetIndex >= 0);
  await page.keyboard.press('b'); await page.locator('#bag').waitFor({ state: 'visible' });
  const source = page.locator('#bag [data-inventory-index="' + seedIndex + '"]'),
    target = page.locator('#bag [data-inventory-index="' + targetIndex + '"]');
  await source.scrollIntoViewIfNeeded(); const a = await source.boundingBox(), b = await target.boundingBox(); assert(a && b);
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.keyboard.down('Shift');
  await page.mouse.down(); await pause(200); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 7 });
  await page.mouse.up(); await page.keyboard.up('Shift');
  await until('real inventory split accepted', () => inventory().revision > beforeSplit.revision);
  const stableInventory = inventory(), seeds = stableInventory.slots.filter((stack: any) => stack?.item === 'seed_cabbage');
  assert.equal(seeds.length, 2); assert.notEqual(seeds[0].stackId, seeds[1].stackId);
  assert.equal(seeds[0].count + seeds[1].count, beforeSplit.bag.seed_cabbage);
  await page.keyboard.press('Escape');
  await compareInventory(stableInventory);
  check('claim and half-stack split persist real inventory identities', { seeds, revision: stableInventory.revision });

  stage = 'abrupt domestic failure restores indoor account and public line';
  await page.evaluate(() => (window as any).__cziu.send({ t: 'farm', op: 'leave' }));
  await until('leave private farm', async () => !(await sceneState()).farm.owner);
  await page.evaluate(() => (window as any).__cziu.send({ t: 'line', n: 2 }));
  await until('real public line 2', async () => (await sceneState()).line === 2);
  await pause(400);
  const entered = await page.evaluate(() => (window as any).__cziu.enter('library'));
  assert.equal(entered?.b, 'library', 'real door entry preparation');
  await until('library floor is active', async () => (await sceneState()).level?.b === 'library');
  await pause(500);
  const beforeAbrupt = await sceneState(), authoritativeBefore = await online(), faultAt = Date.now();
  assert.equal(authoritativeBefore.length, 1); assert.equal(authoritativeBefore[0].line, 2);
  nodes[0].disconnectAndBlock();
  await until('cn-a abrupt disconnect -> jp', async () => await selected() === 'jp' && (await sceneState()).status === 'online', 20000);
  await until('new server player id after reconnect', async () => (await sceneState()).pid !== beforeAbrupt.pid);
  const afterAbrupt = await sceneState(), serverLevel = serverStateOn(nodes[2], 'level', afterAbrupt.pid);
  assert.equal(afterAbrupt.acct, acct); assert.equal(afterAbrupt.line, 2); assert.deepEqual(afterAbrupt.level, beforeAbrupt.level);
  assert.equal(serverLevel?.b, 'library'); assert.equal(serverLevel?.f, beforeAbrupt.level.f);
  assert.equal(serverStateOn(nodes[2], 'welcome', afterAbrupt.pid)?.acct, acct);
  assert.equal(serverStateOn(nodes[2], 'welcome', afterAbrupt.pid)?.line, 2);
  await compareInventory(stableInventory);
  assert.equal((await online()).length, 1);
  await page.screenshot({ path: join(out, '01-indoor-japan-recovered.png') });
  check('abrupt domestic failure -> Japan preserves account, line 2, real library floor and inventory',
    { elapsedMs: Date.now() - faultAt, before: beforeAbrupt, after: afterAbrupt, serverLevel });

  // The second scenario starts a fresh browser context on the same owned account and server.
  await context.close(); page = undefined;
  await until('previous account connection closes', async () => (await online()).length === 0);
  nodes[1].fault.delayMs = 15;
  stage = 'silent domestic failure restores private farm';
  await openPage(); assert.equal(await selected(), 'cn-b');
  await until('second domestic binary connection', () => nodes[1].counters.binaryMoves > 3);
  await page.keyboard.press('Escape'); await page.evaluate(() => (window as any).__cziu.teleport(231, 212));
  await pause(650); await page.keyboard.press('e');
  await until('second real private farm arrival', async () => (await sceneState()).farm.mine);
  await compareInventory(stableInventory);
  const previousReply = nodes[1].traces.findLast(trace => trace.type === 'latency' && trace.direction === 'server' && trace.anonymous === false);
  await until('fresh authoritative application reply before silence', () => {
    const reply = nodes[1].traces.findLast(trace => trace.type === 'latency' && trace.direction === 'server' && trace.anonymous === false);
    return !!reply && reply.at > (previousReply?.at ?? 0);
  }, 6000);
  const beforeSilence = await sceneState(), lastReplyAt = nodes[1].traces.findLast(trace =>
    trace.type === 'latency' && trace.direction === 'server' && trace.anonymous === false)!.at, silenceAt = Date.now();
  nodes[1].fault.silent = true;
  await until('real application timeout -> jp', async () => await selected() === 'jp' && (await sceneState()).status === 'online', 24000);
  await until('new private farm pid after timeout', async () => (await sceneState()).pid !== beforeSilence.pid);
  await until('server confirmed private farm restored', async () => (await sceneState()).farm.mine);
  const silenceElapsed = Date.now() - silenceAt, afterSilence = await sceneState();
  const sinceLastReplyMs = Date.now() - lastReplyAt;
  assert(silenceElapsed >= 11000 && sinceLastReplyMs >= 12000, 'production timeout must actually elapse since the last application reply');
  assert.equal(afterSilence.acct, acct); assert.equal(afterSilence.farm.owner, acct);
  assert.equal(afterSilence.farm.space, beforeSilence.farm.space); assert.equal(afterSilence.line, beforeSilence.line);
  assert.equal(serverStateOn(nodes[2], 'farm', afterSilence.pid)?.owner, acct);
  assert.equal(serverStateOn(nodes[2], 'farm', afterSilence.pid)?.mine, true);
  await compareInventory(stableInventory);
  await until('silent connection has been retired on the actual backend', async () => (await online()).length === 1);
  assert(nodes[1].counters.discarded > 0);
  await page.screenshot({ path: join(out, '02-private-farm-japan-recovered.png') });
  check('real 12-second silence timeout -> Japan preserves private farm, account and both stable stacks',
    { elapsedMs: silenceElapsed, sinceLastReplyMs, discarded: nodes[1].counters.discarded, before: beforeSilence, after: afterSilence,
      serverFarm: serverStateOn(nodes[2], 'farm', afterSilence.pid) });

  stage = 'administrator 4000 does not reconnect';
  const kick = await fetch(serverOrigin + '/campus/api/admin/online/' + afterSilence.pid + '/kick', {
    method: 'POST', headers: { authorization: 'Bearer ' + adminToken, 'content-type': 'application/json' },
    body: JSON.stringify({ reason: 'local route QA' }),
  });
  assert(kick.ok); await until('admin offline', async () => (await sceneState()).status === 'offline');
  const countsAfterKick = nodes.map(node => node.counters.upgrades), realAfterKick = nodes.map(node => node.counters.real);
  // 35 seconds spans the production maximum 15-second retry plus anonymous samples.
  for (let i = 0; i < 7; i++) { await pause(5000); assert.equal((await sceneState()).status, 'offline'); }
  assert.deepEqual(nodes.map(node => node.counters.upgrades), countsAfterKick);
  assert.deepEqual(nodes.map(node => node.counters.real), realAfterKick);
  assert.equal((await online()).length, 0); assert(nodes[2].counters.closed4000 >= 1);
  await compareInventory(stableInventory);
  check('actual admin close code 4000 stays offline for 35 seconds without probes or account reconnect', { countsAfterKick, realAfterKick });
  assert.deepEqual(errors, []);
  const report = { passed: true, stage, checks, errors, routes: nodes.map(node => ({
    id: node.id, counters: node.counters, traces: node.traces, httpHits: node.httpHits,
  })), limits: [
    'Local proxy delay/failure fixtures share one actual server and a new isolated SQLite DB.',
    'Anonymous candidate probes use actual production hello/welcome/latency messages.',
    'Registration and welcome receipt are HTTP setup; farm claim and stack splitting are real Chromium UI.',
    'Public test hooks prepare campus/door positions; no DB inventory or farm mutation fixture is used.',
    'The 12-second production timeout and 35-second admin window run at actual wall-clock speed.',
    'This phase verifies realtime only. Static release/font/CSS/module recovery is a separate build phase.',
    'No physical mobile device, mainland geography, production latency or production data is tested.',
  ] };
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ passed: true, checks: checks.length, out }));
} catch (error) {
  const state = page ? await sceneState().catch(() => null) : null;
  if (page) await page.screenshot({ path: join(out, 'failure.png') }).catch(() => {});
  writeFileSync(join(out, 'failure.json'), JSON.stringify({ passed: false, stage, error: String(error), errors, state,
    checks, routes: nodes.map(node => ({ id: node.id, counters: node.counters, traces: node.traces })) }, null, 2) + '\n');
  throw error;
} finally {
  await browser?.close(); await vite?.close();
  for (const node of nodes) await node.close();
  db?.close();
  for (const child of children) {
    child.kill();
    await new Promise<void>(yes => { if (child.exitCode !== null || child.signalCode !== null) yes(); else child.once('exit', () => yes()); });
  }
}
