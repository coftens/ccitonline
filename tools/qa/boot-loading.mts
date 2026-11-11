/** Cold production-build startup measurement, plus opt-in controlled farm-atlas failures. */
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
const phase = process.env.BOOT_QA_PHASE ?? 'current', faults = process.env.BOOT_QA_FAULTS === '1';
const out = resolve('output/playwright/boot-loading', phase); mkdirSync(out, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'cziu-boot-'));
const port = await new Promise<number>((yes, no) => { const s = createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const a = s.address(); assert(a && typeof a !== 'string'); s.close(() => yes(a.port)); }); });
const server = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], { cwd: resolve('.'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), BIND_HOST: '127.0.0.1', DB_FILE: join(temp, 'test.db'), LOG_DIR: join(temp, 'logs'), PHOTO_DIR: join(temp, 'photos'), BAND_MUSIC_DIR: join(temp, 'music'), STUDENT_ROSTER_FILE: join(temp, 'no-roster.json'), ADMIN_TOKEN: randomUUID() } });
let app: Awaited<ReturnType<typeof preview>> | undefined, browser: any;
try {
  await new Promise<void>((yes, no) => { const t = setTimeout(() => no(Error('server startup timed out')), 15000); server.stdout!.on('data', d => { if (String(d).includes('[server] ')) { clearTimeout(t); yes(); } }); server.once('exit', () => { clearTimeout(t); no(Error('test server exited during startup')); }); server.stderr!.on('data', () => {}); });
  app = await preview({ root: resolve('apps/client'), configFile: resolve('apps/client/vite.config.ts'), logLevel: 'error', preview: { host: '127.0.0.1', port: 0, proxy: { '/campus/api': `http://127.0.0.1:${port}`, '/campus/ws': { target: `ws://127.0.0.1:${port}`, ws: true } } } });
  const address = app.httpServer.address(); assert(address && typeof address !== 'string');
  browser = await chromium.launch({ executablePath: process.env.BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const results: unknown[] = [];
  for (const profile of faults ? ['atlas-retry', 'atlas-timeout', 'atlas-failure'] : ['desktop', 'simulated-mobile']) {
    const mobile = profile === 'simulated-mobile';
    const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }, hasTouch: mobile, isMobile: mobile });
    const page = await context.newPage(), errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    await page.addInitScript({ content: "let bootHook; Object.defineProperty(window, '__cziu', {configurable:true,get(){return bootHook},set(v){bootHook=v;window.__bootReadyAt=performance.now()}});" });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    if (mobile) {
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 80, downloadThroughput: 1_250_000, uploadThroughput: 500_000, connectionType: 'cellular4g' });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    }
    let attempts = 0;
    if (faults) await page.route('**/assets/farming/stardew/handCartParts.png*', async (route: any) => {
      attempts++;
      if (profile === 'atlas-failure' || profile === 'atlas-retry' && attempts === 1) return route.abort();
      if (profile === 'atlas-timeout' && attempts === 1) return;
      await route.continue();
    });
    await page.goto(`http://127.0.0.1:${address.port}/?noreport=1`, { waitUntil: 'domcontentloaded' });
    if (profile === 'atlas-failure') {
      await page.getByRole('button', { name: '重新载入', exact: true }).waitFor({ timeout: 35000 });
      assert.equal(await page.evaluate(() => !!(window as any).__cziu), false);
      assert.equal(attempts, 2); assert.deepEqual(errors, []);
      await page.screenshot({ path: join(out, 'atlas-failure.png') });
      await page.setViewportSize({ width: 320, height: 568 });
      const shape = await page.evaluate(() => {
        const panel = document.querySelector('#loading .panel')!.getBoundingClientRect();
        const retry = document.querySelector('#loading button')!.getBoundingClientRect();
        return { left: panel.left, right: panel.right, width: innerWidth, button: retry.height,
          shield: !!document.elementFromPoint(innerWidth / 2, innerHeight - 20)?.closest('#loading') };
      });
      assert(shape.left >= 0 && shape.right <= shape.width && shape.button >= 44 && shape.shield);
      await page.screenshot({ path: join(out, 'atlas-failure-320.png') });
      await page.unroute('**/assets/farming/stardew/handCartParts.png*');
      await page.getByRole('button', { name: '重新载入', exact: true }).click();
      await page.waitForFunction(() => !!(window as any).__cziu, null, { timeout: 30000 });
      assert.equal(await page.locator('#loading').count(), 0); assert.deepEqual(errors, []);
      results.push({ profile, attempts, failureUi: true, retryRecovered: true, shape });
    } else {
      await page.waitForFunction(() => !!(window as any).__cziu, null, { timeout: 60000 });
      await page.waitForTimeout(300);
      const metrics = await page.evaluate(() => {
        const resources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map(r => ({ path: new URL(r.name).pathname, start: Math.round(r.startTime), end: Math.round(r.responseEnd), encoded: r.encodedBodySize, decoded: r.decodedBodySize }));
        return { readyMs: Math.round((window as any).__bootReadyAt), resources, renderer: document.querySelector('canvas')?.dataset.renderer };
      });
      assert.deepEqual(errors, []);
      if (faults) assert.equal(attempts, 2);
      results.push({ profile, ...metrics, attempts });
    }
    await page.screenshot({ path: join(out, `${profile}${profile === 'atlas-failure' ? '-recovered' : ''}.png`) });
    await context.close();
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify({ results, limits: ['Local production build through Vite preview, not the deployed server or real carrier network.', 'Simulated mobile is 390px, 10Mbps, 80ms latency and 4x CPU slowdown; single observations are not population benchmarks.', 'Atlas failure cases intercept one request deliberately; normal profiles use real resources and game server.'] }, null, 2));
  console.log(JSON.stringify({ out, results: results.map((r: any) => ({ profile: r.profile, readyMs: r.readyMs, attempts: r.attempts, failureUi: r.failureUi })) }));
} finally {
  await browser?.close(); await app?.close(); server.kill();
  await new Promise<void>(yes => { if (server.exitCode !== null || server.signalCode !== null) yes(); else server.once('exit', () => yes()); });
  const target = resolve(temp); assert(target.startsWith(resolve(tmpdir()) + sep) && basename(target).startsWith('cziu-boot-'));
  rmSync(target, { recursive: true, maxRetries: 20, retryDelay: 100 });
}
