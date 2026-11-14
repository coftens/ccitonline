/** Phone-sized production build: WebGL draw calls per frame stay within budget (Phaser's mobile pipeline makes every
 * texture change its own draw call, so off-screen objects reaching the renderer show up here first).
 * Needs `npm run build` first and PW_CORE (playwright-core). Local only: temporary server and database on 127.0.0.1.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve, basename, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { preview } from 'vite';

assert(process.env.PW_CORE, 'PW_CORE is required');
const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE);
/** draw calls per frame allowed (r57 drew ~1 600–1 950 a frame on a phone; culled it is ~55–145) */
const BUDGET = Number(process.env.DRAW_BUDGET ?? 300);
const out = resolve('output/playwright/mobile-render-budget'); mkdirSync(out, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'cziu-render-'));
const port = await new Promise<number>((yes, no) => { const s = createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const a = s.address(); assert(a && typeof a !== 'string'); s.close(() => yes(a.port)); }); });
const server = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], { cwd: resolve('.'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), BIND_HOST: '127.0.0.1', DB_FILE: join(temp, 'test.db'), LOG_DIR: join(temp, 'logs'), PHOTO_DIR: join(temp, 'photos'), BAND_MUSIC_DIR: join(temp, 'music'), STUDENT_ROSTER_FILE: join(temp, 'no-roster.json'), ADMIN_TOKEN: randomUUID() } });
let app: Awaited<ReturnType<typeof preview>> | undefined, browser: any;
try {
  await new Promise<void>((yes, no) => { const t = setTimeout(() => no(Error('server startup timed out')), 15000); server.stdout!.on('data', d => { if (String(d).includes('[server] ')) { clearTimeout(t); yes(); } }); server.once('exit', () => { clearTimeout(t); no(Error('test server exited during startup')); }); server.stderr!.on('data', () => {}); });
  app = await preview({ root: resolve('apps/client'), configFile: resolve('apps/client/vite.config.ts'), logLevel: 'error', preview: { host: '127.0.0.1', port: 0, proxy: { '/campus/api': `http://127.0.0.1:${port}`, '/campus/ws': { target: `ws://127.0.0.1:${port}`, ws: true } } } });
  const address = app.httpServer.address(); assert(address && typeof address !== 'string');
  browser = await chromium.launch({ executablePath: process.env.BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: process.env.HEADED !== '1' });
  // an Android phone: Phaser picks its single-texture mobile pipeline for it, as on a real one
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; 23078RKD5C) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36' });
  const page = await context.newPage(), errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));
  await page.addInitScript({ content: `(() => {
    const c = { frames: 0, draws: 0 }; window.__drawCount = c;
    for (const P of [WebGLRenderingContext.prototype]) for (const n of ['drawElements', 'drawArrays']) { const o = P[n]; P[n] = function (...a) { c.draws++; return o.apply(this, a); }; }
    const f = () => { c.frames++; requestAnimationFrame(f); }; requestAnimationFrame(f);
  })();` });
  await page.goto(`http://127.0.0.1:${address.port}/?noreport=1`);
  await page.waitForFunction(() => !!(window as any).__cziu?.state, null, { timeout: 90000 });
  await page.waitForTimeout(4000);
  const renderer = await page.evaluate(() => document.querySelector('canvas')?.dataset.renderer);
  assert.equal(renderer, 'webgl');
  const scenes: [string, string, number, [number, number]][] = [
    ['day, standing', '12:00', 3, [0, 0]], ['day, walking', '12:00', 3, [1, 0]],
    ['night, walking', '21:30', 3, [0, 1]], ['widest zoom, walking', '12:00', 1, [-1, 0]],
  ];
  const results: { scene: string; drawsPerFrame: number; frames: number }[] = [];
  for (const [name, time, zoom, [dx, dy]] of scenes) {
    await page.evaluate(([t, z, dx, dy]: [string, number, number, number]) => { const c = (window as any).__cziu; c.time(t, 0.0001); c.zoom(z); c.input(dx, dy); }, [time, zoom, dx, dy]);
    await page.waitForTimeout(1500);
    const a = await page.evaluate(() => ({ ...(window as any).__drawCount }));
    await page.waitForTimeout(3000);
    const b = await page.evaluate(() => ({ ...(window as any).__drawCount }));
    const frames = b.frames - a.frames, drawsPerFrame = Math.round((b.draws - a.draws) / Math.max(1, frames));
    results.push({ scene: name, drawsPerFrame, frames });
    await page.screenshot({ path: join(out, `${name.replace(/[ ,]+/g, '-')}.png`) });
  }
  await page.evaluate(() => (window as any).__cziu.input(0, 0));
  writeFileSync(join(out, 'report.json'), JSON.stringify({ budget: BUDGET, renderer, results, limits: ['Local production build, Chromium phone emulation (412x915, DPR 2.625, Android UA); counts WebGL draw calls, not real-device frame rate.'] }, null, 2));
  console.log(JSON.stringify({ out, budget: BUDGET, results }));
  assert.deepEqual(errors, []);
  for (const r of results) assert(r.frames > 0 && r.drawsPerFrame <= BUDGET, `${r.scene}: ${r.drawsPerFrame} draw calls a frame (budget ${BUDGET})`);
} finally {
  await browser?.close(); await app?.close(); server.kill();
  await new Promise<void>(yes => { if (server.exitCode !== null || server.signalCode !== null) yes(); else server.once('exit', () => yes()); });
  const target = resolve(temp); assert(target.startsWith(resolve(tmpdir()) + sep) && basename(target).startsWith('cziu-render-'));
  rmSync(target, { recursive: true, maxRetries: 20, retryDelay: 100 });
}
