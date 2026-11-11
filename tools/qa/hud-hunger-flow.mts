/** Real isolated registration, hunger decay, eating and account lifecycle through the production HUD. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:net';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { HUNGER } from '@cziu/shared';

assert(process.env.PW_CORE, 'PW_CORE required');
const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE);
const dir = mkdtempSync(join(tmpdir(), 'cziu-hunger-')), out = resolve('output/playwright/hud-hunger');
mkdirSync(out, { recursive: true });
const children: ChildProcess[] = [], checks: string[] = [], errors: string[] = [];
let browser: any, page: any, db: DatabaseSync | undefined;
const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const until = async (label: string, test: () => unknown, ms = 20000) => {
  const end = Date.now() + ms;
  while (!await test()) { assert(Date.now() < end, `timeout ${label}`); await pause(60); }
};
const port = () => new Promise<number>((yes, no) => {
  const s = createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => {
    const a = s.address(); assert(a && typeof a !== 'string'); s.close(() => yes(a.port));
  });
});
const serverPort = await port(), vitePort = await port(), origin = `http://127.0.0.1:${vitePort}`;
const api = async (method: string, path: string, body?: unknown, token?: string) => {
  const r = await fetch(`http://127.0.0.1:${serverPort}/campus/api/${path}`, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert(r.ok, `HTTP ${r.status} ${path}`); return r.json() as Promise<any>;
};
try {
  const server = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], {
    cwd: resolve('.'), windowsHide: true, stdio: 'ignore', env: {
      ...process.env, PORT: String(serverPort), BIND_HOST: '127.0.0.1', DB_FILE: join(dir, 'test.db'),
      LOG_DIR: join(dir, 'logs'), PHOTO_DIR: join(dir, 'photos'), BAND_MUSIC_DIR: join(dir, 'music'),
      STUDENT_ROSTER_FILE: join(dir, 'no-roster.json'), ADMIN_TOKEN: randomUUID(),
    },
  }); children.push(server);
  await until('server', async () => { assert.equal(server.exitCode, null); return fetch(`http://127.0.0.1:${serverPort}/campus/api/health`).then(r => r.ok).catch(() => false); });
  const vite = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(vitePort)], {
    cwd: resolve('apps/client'), windowsHide: true, stdio: 'ignore', env: { ...process.env, GAME_PORT: String(serverPort) },
  }); children.push(vite);
  await until('vite', () => fetch(origin).then(r => r.ok).catch(() => false));
  const registered = await api('POST', 'register', { user: `hunger_${randomUUID().slice(0,8)}`, pass: randomUUID(), name: '饱腹验证', gender: 'undisclosed' });
  await api('POST', 'me/welcome/seen', {}, registered.token);
  db = new DatabaseSync(join(dir, 'test.db')); db.exec('pragma busy_timeout=5000');
  // Only starting hunger is a fixture. The gift bread and all eating/reconnection changes are real.
  db.prepare('update accounts set hunger=25 where id=?').run(registered.account.id);
  browser = await chromium.launch({ executablePath: process.env.BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await context.newPage(); page.on('pageerror', (e: Error) => errors.push(e.message));
  await page.goto(origin+'/?noreport=1'); await page.waitForFunction(() => !!(window as any).__cziu);
  assert.equal(await page.locator('.season-hud-hunger').isVisible(), false); checks.push('guest has no fake full hunger');
  await page.evaluate((token: string) => localStorage.setItem('cziu.token', token), registered.token); await page.reload();
  await page.waitForFunction(() => !!(window as any).__cziu?.self()?.acct);
  await until('low hunger', () => page.locator('.season-hud-hunger').getAttribute('aria-valuenow').then((v: string) => v === '25'));
  assert(await page.locator('.season-hud-hunger.low').isVisible());
  const samples: unknown[] = [];
  for (const [width, height] of [[1440,900],[844,390],[390,844],[320,568]]) {
    await page.setViewportSize({ width, height }); await pause(250);
    const state = await page.evaluate(() => {
      const meter = document.querySelector('.season-hud-hunger')!, rect = meter.getBoundingClientRect();
      const map = document.querySelector('#minimap')!.getBoundingClientRect();
      return { value: Number(meter.getAttribute('aria-valuenow')), hunger: Math.round((window as any).__cziu.self().hunger),
        text: meter.textContent, fill: (meter.querySelector('i') as HTMLElement).style.width,
        coins: document.querySelector('.season-hud-coins')!.textContent, actualCoins: (window as any).__cziu.self().coins,
        rect: rect.toJSON(), map: map.toJSON(), overflow: document.documentElement.scrollWidth > innerWidth };
    });
    assert.equal(state.value, state.hunger); assert.equal(state.fill, `${state.value}%`);
    assert.equal(state.coins, `币 ${state.actualCoins}`); assert(!state.overflow);
    assert(state.rect.left >= 0 && state.rect.right <= width && state.rect.bottom <= height && state.rect.right <= state.map.left);
    await page.screenshot({ path: join(out, `${width}-low.png`) }); samples.push({ width, height, ...state });
  }
  checks.push('four viewports separate labelled coins from live hunger, with no map overlap');
  await page.evaluate(() => (window as any).__cziu.send({ t: 'use', item: 'bread' }));
  await until('eat updates HUD', async () => Number(await page.locator('.season-hud-hunger').getAttribute('aria-valuenow')) > 40);
  assert.equal(await page.locator('.season-hud-hunger.low').count(), 0);
  assert.equal(await page.evaluate(() => (window as any).__cziu.self().bag.bread ?? 0), 0);
  checks.push('real server eating consumes registration bread and updates fullness without coin/time change');
  const initial = Number(await page.locator('.season-hud-hunger').getAttribute('aria-valuenow'));
  await page.evaluate("(() => { const original = performance.now.bind(performance); Object.defineProperty(performance, 'now', { configurable: true, value: () => original() + 181000 }); })()");
  await until('interpolation', () => page.locator('.season-hud-hunger').getAttribute('aria-valuenow').then((v: string) => Number(v) <= initial-2));
  await page.evaluate(() => { delete (performance as any).now; });
  checks.push(`controlled browser monotonic time advance uses existing decay ${HUNGER.perSec}/s; not a natural three-minute wait`);
  await page.reload(); await page.waitForFunction(() => !!(window as any).__cziu?.self()?.acct);
  await until('reconnect', () => page.locator('.season-hud-hunger').getAttribute('aria-valuenow').then((v: string) => Number(v) > 40));
  checks.push('reconnect restores server fullness');
  await page.evaluate(() => localStorage.removeItem('cziu.token')); await page.reload(); await page.waitForFunction(() => !!(window as any).__cziu);
  assert.equal(await page.locator('.season-hud-hunger').isVisible(), false); checks.push('logout clears previous account fullness');
  assert.deepEqual(errors, []);
  writeFileSync(join(out,'report.json'), JSON.stringify({ checks, samples, errors, privateFixtureDirectory: dir, limits: ['Isolated server and account; initial fullness=25 and monotonic-clock advance are explicit fixtures.', 'Viewport resizing is not a physical phone test.'] }, null, 2));
  console.log(`${checks.length} hunger HUD groups passed`);
} catch(e) { await page?.screenshot({ path: join(out,'failure.png') }).catch(() => {}); throw e; }
finally {
  await browser?.close();
  for (const child of children) { child.kill(); await new Promise<void>(r => { if(child.exitCode!==null || child.signalCode!==null)r();else child.once('exit',()=>r()); }); }
  db?.close();
}
