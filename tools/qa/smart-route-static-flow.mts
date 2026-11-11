/** Real production release boot and loaders through owned loopback fault proxies. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { SmartRouteFixture } from './smart-route-fixture.mjs';

assert(process.env.PW_CORE, 'PW_CORE is required');
const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE);
const repo = resolve('.'), dist = resolve('apps/client/dist');
const followupOnly = process.argv.includes('--followup');
const out = resolve('output/playwright/smart-route-static', new Date().toISOString().replace(/[:.]/g, '-'));
const release = 'qa-r52', assetRoot = join(out, 'release');
mkdirSync(out, { recursive: true });
cpSync(dist, assetRoot, { recursive: true });
writeFileSync(join(assetRoot, 'route-probe.bin'), randomBytes(256 * 1024));
const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
const checks: { name: string; details: unknown }[] = [], nodes: SmartRouteFixture[] = [];
const pageErrors: { scenario: string; error: string }[] = [];
let server: ChildProcess | undefined, browser: any, context: any, page: any;
let scenario = 'startup', serverOrigin = '', html = '', token = '', acct = 0;
let entry: { module: string; css: string[] };
const pause = (ms: number) => new Promise<void>(yes => setTimeout(yes, ms));
const until = async (label: string, test: () => unknown, timeout = 30000) => {
  const end = Date.now() + timeout;
  while (!await test()) { assert(Date.now() < end, 'timeout: ' + label); await pause(80); }
};
const check = (name: string, details: unknown) => { checks.push({ name, details }); console.log('PASS ' + name); };
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const diagnostics = () => page.evaluate(() => (window as any).__CAMPUS_STATIC_DIAGNOSTICS__?.());
const state = () => page.evaluate(() => {
  const game = (window as any).__cziu;
  return game ? { acct: game.self()?.acct, status: game.net().status, line: game.net().line,
    farm: { owner: game.farming().view?.owner ?? null, mine: game.farming().view?.mine ?? false,
      space: game.farming().view?.space ?? 'field' },
    rendering: game.rendering(), bootEvaluations: (window as any).__staticBootEvaluations } : null;
});
const hitStart = () => nodes.map(node => node.httpHits.length);
const hitsSince = (start: number[]) => nodes.map((node, i) => ({ id: node.id, origin: node.origin,
  hits: node.httpHits.slice(start[i]) }));
const resetFaults = () => {
  for (const [i, node] of nodes.entries()) Object.assign(node.fault, { reject: false, silent: false,
    failPath: null, releaseHeader: null, staticDelayMs: [10, 45, 90][i], staticDelayPath: null,
    staticBodyPauseMs: 0, staticBodyPausePath: null });
};
const closeContext = async () => { await context?.close(); context = undefined; page = undefined; await pause(150); };
const open = async (name: string, graphics = 'canvas', size = { width: 1280, height: 800 }) => {
  scenario = name;
  await closeContext();
  context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
  await context.addInitScript('window.__name=value=>value;');
  await context.addInitScript(({ token }: { token: string }) => {
    localStorage.setItem('cziu.token', token);
    let game: unknown;
    (window as any).__staticBootEvaluations = 0;
    Object.defineProperty(window, '__cziu', { configurable: true, get: () => game, set: value => {
      game = value; (window as any).__staticBootEvaluations++;
    } });
  }, { token });
  page = await context.newPage();
  page.on('pageerror', (error: Error) => pageErrors.push({ scenario: name, error: error.message }));
  await page.goto(nodes[0].origin + '/?noreport=1' + (graphics ? '&graphics=' + graphics : ''), { waitUntil: 'domcontentloaded' });
};
const ready = async () => {
  await page.waitForFunction(() => !!(window as any).__cziu, null, { timeout: 45000 });
  await until('actual account game online', async () => (await state())?.status === 'online');
  assert.equal((await state()).acct, acct);
  assert.equal((await state()).bootEvaluations, 1, 'the complete game entry is evaluated once');
  assert.equal(await page.locator('#loading').count(), 0);
};
const verifyHits = (start: number[]) => {
  const all = hitsSince(start);
  for (const node of all) for (const hit of node.hits) {
    if (/^\/(assets|credits|music)\//.test(hit.path) || /^\/campus\/(?!api\/)/.test(hit.path))
      assert.fail('unversioned static request: ' + hit.path);
    if (!hit.path.startsWith('/releases/')) continue;
    assert(hit.path.startsWith('/releases/' + release + '/'), 'every static request pins the release');
    if (hit.status !== 200) continue;
    const file = join(assetRoot, hit.path.slice(('/releases/' + release + '/').length));
    assert.equal(hit.sha256, hash(readFileSync(file)), 'node serves exact bytes from this build');
  }
  return all;
};
const canvasReadable = () => page.evaluate(() => {
  const canvas = document.querySelector<HTMLCanvasElement>('#game canvas')!;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Expected actual compatibility canvas');
  const bytes = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let nonzero = 0, variation = false;
  for (let i = 0; i < bytes.length; i += 400) {
    if (bytes[i + 3]) nonzero++;
    if (bytes[i] !== bytes[0] || bytes[i + 1] !== bytes[1] || bytes[i + 2] !== bytes[2]) variation = true;
  }
  return { renderer: canvas.dataset.renderer, width: canvas.width, height: canvas.height,
    nonzero, variation, exportBytes: canvas.toDataURL('image/png').length };
});
const verifyCanvas = async () => {
  const result = await canvasReadable();
  assert.equal(result.renderer, 'canvas'); assert(result.nonzero > 100 && result.variation && result.exportBytes > 20000);
  return result;
};
const leaveFarm = async () => {
  if ((await state()).farm.owner) {
    await page.evaluate(() => (window as any).__cziu.send({ t: 'farm', op: 'leave' }));
    await until('return to campus', async () => !(await state()).farm.owner);
  }
};
const enterFarm = async (claim: boolean) => {
  await leaveFarm();
  await page.keyboard.press('Escape');
  await page.evaluate(() => (window as any).__cziu.teleport(231, 212)); await pause(650);
  await page.keyboard.press('e');
  if (claim) {
    await page.getByRole('button', { name: '领取农具与种子', exact: true }).click();
    await page.getByRole('dialog', { name: '新手园艺礼包' }).waitFor();
    await page.getByRole('button', { name: '开始耕种', exact: true }).click();
  }
  await until('authoritative personal farm', async () => (await state()).farm.mine);
  await pause(700);
};
const browserHash = (path: string) => page.evaluate(async (path: string) => {
  const bytes: ArrayBuffer = await (window as any).__CAMPUS_ASSET_ROUTER__.read(path, (value: ArrayBuffer) => value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join('');
}, path);

try {
  const port = await new Promise<number>((yes, no) => { const socket = createServer(); socket.once('error', no);
    socket.listen(0, '127.0.0.1', () => { const address = socket.address(); assert(address && typeof address !== 'string');
      socket.close(() => yes(address.port)); }); });
  serverOrigin = 'http://127.0.0.1:' + port;
  server = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], {
    cwd: repo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), BIND_HOST: '127.0.0.1', WEATHER: 'off', GUESTS_VISIBLE: '0',
      DB_FILE: join(out, 'test.db'), LOG_DIR: join(out, 'logs'), PHOTO_DIR: join(out, 'photos'),
      BAND_MUSIC_DIR: join(out, 'music'), STUDENT_ROSTER_FILE: join(out, 'no-roster.json'), ADMIN_TOKEN: randomUUID() },
  });
  server.stdout!.on('data', () => {}); server.stderr!.on('data', () => {});
  await until('isolated server health', () => fetch(serverOrigin + '/campus/api/health').then(r => r.ok).catch(() => false));
  const registration = await fetch(serverOrigin + '/campus/api/register', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'static_' + randomUUID().slice(0, 8),
      pass: randomUUID(), name: '静态路由隔离验收', gender: 'undisclosed' }) });
  assert(registration.ok); const account = await registration.json() as any; token = account.token; acct = account.account.id;
  assert((await fetch(serverOrigin + '/campus/api/me/welcome/seen', { method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: '{}' })).ok);
  for (const [id, delayMs] of [['cn-a', 15], ['jp', 70], ['cdn', 140]] as const)
    nodes.push(await new SmartRouteFixture({ id, delayMs, serverOrigin, release, assetRoot, html: () => html }).start());
  resetFaults();
  const routes = { release, assets: nodes.map(node => node.assetUrl),
    realtime: nodes.map(node => ({ id: node.id, url: node.wsUrl })), probePath: 'route-probe.bin' };
  writeFileSync(join(out, 'local-routes.json'), JSON.stringify(routes));
  const python = process.env.PYTHON ?? 'C:/Python314/python.exe';
  const prepare = 'import sys,json\nfrom pathlib import Path\nsys.path.insert(0,str(Path.cwd()/"tools"/"deploy"))\nfrom package_route_release import bootstrap\nroot=Path(sys.argv[1])\nhtml,entry=bootstrap((root/"index.html").read_text(encoding="utf-8"),(root/"route-boot.js").read_text(encoding="utf-8"),json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")))\nPath(sys.argv[3]).write_text(html,encoding="utf-8")\nprint(json.dumps(entry))';
  entry = JSON.parse(execFileSync(python, ['-c', prepare, assetRoot, join(out, 'local-routes.json'), join(out, 'bootstrap.html')], { cwd: repo, encoding: 'utf8' }));
  html = readFileSync(join(out, 'bootstrap.html'), 'utf8');
  assert(!/rel="(?:stylesheet|modulepreload)"/.test(html) && !/<script[^>]+src=/.test(html));
  browser = await chromium.launch({ executablePath: process.env.BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: ['--enable-unsafe-swiftshader'] });

  // Failure is injected at actual HTTP response points; entry execution and loaders remain unchanged.
  let start: number[], actual: ReturnType<typeof hitsSince>;
  if (!followupOnly) {
    start = hitStart(); nodes[0].fault.failPath = /\/assets\/index-[A-Za-z0-9_-]+\.js$/;
    await open('entry-503'); await ready(); await pause(300);
    actual = verifyHits(start);
    assert(actual[0].hits.some(hit => hit.path.endsWith(entry.module) && hit.status === 503));
    assert(actual.slice(1).some(node => node.hits.some(hit => hit.path.endsWith(entry.module) && hit.status === 200 && hit.deliveredAt)));
    await page.screenshot({ path: join(out, '01-entry-503-recovered.png') });
    check('entry HTTP503 recovers the complete pinned module, styles and fonts with one evaluation',
      { routes: actual, diagnostics: await diagnostics(), canvas: await verifyCanvas() });

    resetFaults(); start = hitStart(); nodes[0].fault.failPath = /\.woff2$/;
    await open('font-503'); await ready();
    actual = verifyHits(start);
    assert(actual[0].hits.some(hit => hit.path.endsWith('.woff2') && hit.status === 503));
    assert(actual.slice(1).some(node => node.hits.some(hit => hit.path.endsWith('.woff2') && hit.status === 200)));
    assert(!actual.some(node => node.hits.some(hit => hit.path.endsWith('.woff'))));
    const font = await page.evaluate(() => document.fonts.check('12px "Fusion Pixel 12px Proportional SC"', '像素常信图书馆0123'));
    assert(font);
    check('real WOFF2 failures recover before boot and the pixel font loads', { font, routes: actual, diagnostics: await diagnostics() });

    resetFaults(); start = hitStart(); nodes[0].fault.staticBodyPauseMs = 14000;
    nodes[0].fault.staticBodyPausePath = /\/assets\/index-[A-Za-z0-9_-]+\.js$/;
    await open('entry-body-stall'); await ready();
    await until('stalled transfer is actually cancelled', () => nodes[0].httpHits.slice(start[0]).some(hit => hit.path.endsWith(entry.module) && hit.aborted));
    actual = verifyHits(start);
    const stalled = actual[0].hits.find(hit => hit.path.endsWith(entry.module))!;
    const recovered = actual.slice(1).flatMap(node => node.hits).find(hit => hit.path.endsWith(entry.module) && hit.status === 200)!;
    assert(stalled.firstByteAt && !stalled.deliveredAt && stalled.aborted);
    const idleMs = recovered.at - stalled.firstByteAt;
    assert(idleMs >= 11900 && idleMs < 15500, 'the real 12-second body-idle timeout precedes backup read');
    check('a partially delivered module stalls for real 12 seconds then recovers on a backup',
      { idleMs, stalled, recovered, diagnostics: await diagnostics() });

    resetFaults(); start = hitStart();
    nodes[0].fault.failPath = /(?:\/campus\/campus\.(?:json|bin)|\/assets\/farming\/stardew\/[^/]+\.png)$/;
    await open('real-map-and-atlas-503'); await ready(); await enterFarm(true);
    actual = verifyHits(start);
    assert(actual[0].hits.some(hit => /\/campus\/campus\.(json|bin)$/.test(hit.path) && hit.status === 503));
    assert(actual[0].hits.some(hit => /\/stardew\/[^/]+\.png$/.test(hit.path) && hit.status === 503));
    for (const file of ['campus/campus.json', 'campus/campus.bin', 'assets/farming/stardew/tools.png', 'assets/farming/stardew/handCartParts.png'])
      assert(actual.slice(1).some(node => node.hits.some(hit => hit.path.endsWith('/' + file) && hit.status === 200)), 'real backup loader: ' + file);
    for (const file of ['campus/campus.bin', 'assets/farming/stardew/handCartParts.png'])
      assert.equal(await browserHash('/' + file), hash(readFileSync(join(assetRoot, file))), 'browser receives exact release content');
    const farm = await page.evaluate(() => (window as any).__cziu.farmLifecycle());
    assert(farm.farmImages > 0 && farm.farmTextureKeys.length > 0);
    await page.screenshot({ path: join(out, '02-map-atlas-private-farm-recovered.png') });
    check('actual campus and farm loaders recover pinned map/atlas bytes and render a readable private farm canvas',
      { routes: verifyHits(start), diagnostics: await diagnostics(), farm, canvas: await verifyCanvas() });

    resetFaults(); start = hitStart();
    await open('streamed-baked-and-renderer-recovery', ''); await ready(); await leaveFarm();
    await until('backup probes finish two actual 256KiB transfers', async () =>
      (await diagnostics()).nodes.slice(1).every((node: any) => node.samples.length === 2 && node.samples.every((sample: any) => sample.bytes === 256 * 1024)));
    nodes[0].fault.failPath = /\/campus\/baked-buildings\//;
    assert(await page.evaluate(() => (window as any).__cziu.goto('jxl_a')));
    await page.evaluate(() => { (window as any).__cziu.zoom(1); (window as any).__cziu.time('12:00', 0); });
    await until('actual baked building backup manifest and tile', () => {
      const all = hitsSince(start);
      return all[0].hits.some(hit => /\/baked-buildings\/jxl_a\/.*\.json$/.test(hit.path) && hit.status === 503)
        && all.slice(1).some(node => node.hits.some(hit => /\/baked-buildings\/jxl_a\/.*\.png$/.test(hit.path) && hit.status === 200));
    });
    await pause(600); actual = verifyHits(start);
    await page.screenshot({ path: join(out, '03-streamed-building-recovered.png') });
    check('real viewport-driven baked building manifest and tiles recover through the measured backup',
      { routes: actual, diagnostics: await diagnostics(), state: await state() });
    await enterFarm(false); const beforeLoss = await state();
    const lost = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#game canvas')!;
      const gl = canvas.getContext('webgl'), extension = gl?.getExtension('WEBGL_lose_context');
      if (!extension || canvas.dataset.renderer !== 'webgl') throw Error('actual WebGL loss extension unavailable');
      extension.loseContext(); return { renderer: canvas.dataset.renderer, realContextLoss: true };
    });
    await page.getByRole('button', { name: '使用兼容模式继续', exact: true }).waitFor();
    nodes[0].fault.failPath = /\/releases\/qa-r52\/assets\/.*\.(?:js|css|woff2)$/;
    const compatibilityNavigation = page.waitForEvent('domcontentloaded');
    await page.getByRole('button', { name: '使用兼容模式继续', exact: true }).click();
    await compatibilityNavigation;
    await ready(); await until('private farm survives real compatibility reload', async () => (await state()).farm.mine);
    const afterLoss = await state(); assert.equal(afterLoss.acct, beforeLoss.acct); assert.equal(afterLoss.farm.owner, beforeLoss.farm.owner);
    assert.equal(afterLoss.farm.space, beforeLoss.farm.space); assert.equal(afterLoss.line, beforeLoss.line);
    await page.screenshot({ path: join(out, '04-webgl-loss-canvas-recovered.png') });
    check('actual WebGL context loss and compatibility button reload through backup assets and restore private farm',
      { lost, before: beforeLoss, after: afterLoss, diagnostics: await diagnostics(), canvas: await verifyCanvas(), routes: verifyHits(start) });
  }

  resetFaults(); start = hitStart(); for (const node of nodes) node.fault.failPath = /\/assets\/index-[A-Za-z0-9_-]+\.js$/;
  await open('all-entry-fail-retry', 'canvas', { width: 320, height: 568 });
  await page.getByRole('button', { name: '重新载入', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => !!(window as any).__cziu), false);
  const geometry = await page.evaluate(() => {
    const panel = document.querySelector('#loading .panel')!.getBoundingClientRect();
    const button = document.querySelector('#loading button')!.getBoundingClientRect();
    return { left: panel.left, right: panel.right, viewport: innerWidth, buttonWidth: button.width, buttonHeight: button.height,
      shield: !!document.elementFromPoint(innerWidth / 2, innerHeight - 20)?.closest('#loading') };
  });
  assert(geometry.left >= 0 && geometry.right <= geometry.viewport && geometry.shield, 'pre-CSS failure screen fits and shields the page');
  assert(geometry.buttonWidth >= 88 && geometry.buttonHeight >= 44, 'retry is touchable before external CSS has loaded');
  await page.screenshot({ path: join(out, '05-all-entry-failed-320.png') });
  for (const node of nodes) node.fault.failPath = null;
  const retryNavigation = page.waitForEvent('domcontentloaded');
  await page.getByRole('button', { name: '重新载入', exact: true }).click(); await retryNavigation; await ready();
  await page.screenshot({ path: join(out, '06-entry-retry-recovered-320.png') });
  check('all entry routes fail into a visible 320px failure screen and the real retry button recovers',
    { geometry, diagnostics: await diagnostics(), routes: verifyHits(start), canvas: await verifyCanvas() });

  resetFaults(); start = hitStart(); nodes[0].fault.failPath = /\/assets\/index-[A-Za-z0-9_-]+\.css$/;
  await open('css-503'); await ready(); actual = verifyHits(start);
  assert(actual[0].hits.some(hit => hit.path.endsWith(entry.css[0]) && hit.status === 503));
  assert(actual.slice(1).some(node => node.hits.some(hit => hit.path.endsWith(entry.css[0]) && hit.status === 200)));
  check('actual entry stylesheet HTTP503 recovers through a fixed release backup before game evaluation',
    { routes: actual, diagnostics: await diagnostics(), canvas: await verifyCanvas() });

  resetFaults(); for (const node of nodes.slice(1)) node.fault.failPath = /\/route-probe\.bin$/;
  await open('cooled-probe-backups'); await ready();
  await until('both backups enter actual probe failure cooldown', async () =>
    (await diagnostics()).nodes.slice(1).every((node: any) => node.failures > 0 && node.unavailableMs > 0 && node.samples.length === 0));
  const cooledBefore = await diagnostics();
  start = hitStart(); for (const node of nodes.slice(1)) node.fault.failPath = null;
  nodes[0].fault.failPath = /\/campus\/campus\.bin$/;
  const resumedHash = await browserHash('/campus/campus.bin?qa=cooled-backup');
  assert.equal(resumedHash, hash(readFileSync(join(assetRoot, 'campus/campus.bin'))));
  actual = verifyHits(start);
  assert(actual[0].hits.some(hit => /\/campus\/campus\.bin$/.test(hit.path) && hit.status === 503));
  assert(actual.slice(1).some(node => node.hits.some(hit => /\/campus\/campus\.bin$/.test(hit.path) && hit.status === 200)));
  check('cooled backups whose probes failed still recover a real resource after the healthy domestic node fails',
    { cooledBefore, after: await diagnostics(), routes: actual, browserSha256: resumedHash });

  const refusedPaths = ['/campus/api/me', '/campus/admin/index.html', '/campus/ws', '/assets/%2e%2e/campus.bin',
    '/assets/part%2fname.png', 'http://127.0.0.1:9/assets/image.png'];
  const refusals = await page.evaluate(async (paths: string[]) => {
    const requests: string[] = [], original = window.fetch;
    window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href).pathname);
      return original(input, init);
    }) as typeof window.fetch;
    try {
      const results = [];
      for (const path of paths) {
        let rejected = false;
        try { await (window as any).__CAMPUS_ASSET_ROUTER__.read(path, (bytes: ArrayBuffer) => bytes); }
        catch { rejected = true; }
        results.push({ path, rejected });
      }
      return { results, requests };
    } finally { window.fetch = original; }
  }, refusedPaths);
  assert(refusals.results.every((result: any) => result.rejected));
  assert.deepEqual(refusals.requests, [], 'invalid public paths are rejected before fetch');
  check('API, admin, WebSocket, encoded traversal and unknown origin paths reject before any network request', refusals);

  assert.deepEqual(pageErrors, []);
  writeFileSync(join(out, 'report.json'), JSON.stringify({ passed: true, followupOnly, sourceCommit, release, entry, checks, pageErrors,
    limits: ['Production build and formal Python bootstrap; real Chrome with independent disposable account and server.',
      'Three loopback fault proxies serve identical immutable build bytes; this does not measure real carrier networks.',
      'Registration/welcome and location test hooks are setup; farm claim, retry and compatibility actions use real UI.',
      'Body-idle fault sends real headers and 64 bytes, then pauses for 14 seconds; production timeout is not mocked.',
      'SHA-256 verifies fixture responses and selected browser reads; real map, atlas and baked loaders also run.',
      'WebGL context loss is real browser extension loss on local Chrome; this is not physical-mobile GPU validation.',
      'No existing DB, browser profile, production credential, production deployment or player data is opened.'] }, null, 2) + '\n');
  console.log(JSON.stringify({ passed: true, checks: checks.length, out, sourceCommit }));
} catch (error) {
  const current = page ? await state().catch(() => null) : null;
  const route = page ? await diagnostics().catch(() => null) : null;
  if (page) await page.screenshot({ path: join(out, 'failure.png') }).catch(() => {});
  writeFileSync(join(out, 'failure.json'), JSON.stringify({ passed: false, scenario, sourceCommit,
    error: String(error), pageErrors, checks, current, route, routes: nodes.map(node => ({ id: node.id, hits: node.httpHits })) }, null, 2) + '\n');
  throw error;
} finally {
  await browser?.close(); for (const node of nodes) await node.close();
  server?.kill(); if (server) await new Promise<void>(yes => {
    if (server!.exitCode !== null || server!.signalCode !== null) yes(); else server!.once('exit', () => yes());
  });
}
