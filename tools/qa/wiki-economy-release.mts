/** Wiki economy smoke: static resources only, isolated browser, strict TLS, no game requests. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

assert(process.env.PW_CORE && process.env.BROWSER, 'PW_CORE and BROWSER are required');
const entry = new URL(process.env.WIKI_ENTRY ?? 'http://127.0.0.1:18765/wiki/');
assert(['http:', 'https:'].includes(entry.protocol), 'Use HTTP or HTTPS');
assert.equal(entry.pathname, '/wiki/', 'Use the canonical /wiki/ URL');
assert(!entry.username && !entry.password && !entry.search && !entry.hash, 'Use a public URL without credentials or parameters');
const output = resolve('output/playwright/wiki-economy-release', new Date().toISOString().replace(/[:.]/g, '-'));
mkdirSync(output, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE);
const checks: { width: number; route: string; title: string; amountText: string; scrollWidth: number; spoilerConfirmed: boolean; screenshot: string }[] = [];
const pageErrors: string[] = [], blockedRequests: { method: string; path: string }[] = [];
const failedResources: { path: string; status: number }[] = [];
const specs = [
  { route: 'start', title: '新手指南', amount: /(?<!\d)200(?!\d)\s*校园币/ },
  { route: 'life', title: '校园生活', amount: /(?<!\d)200(?!\d)\s*校园币/ },
  { route: 'wonders', title: '七不思议', amount: /(?<!\d)10000(?!\d)\s*校园币/ },
  { route: 'wonders-guide', title: '七不思议攻略', amount: /(?<!\d)10000(?!\d)\s*校园币/ },
  { route: 'item-wonders_ticket', title: '七不思议门票', amount: /(?<!\d)10000(?!\d)\s*校园币/ },
];
let browser: any, passed = false, failure: string | null = null;
try {
  browser = await chromium.launch({ executablePath: process.env.BROWSER, headless: true });
  for (const width of [320, 390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: width === 1280 ? 800 : 844 },
      isMobile: width < 768, hasTouch: width < 768, ignoreHTTPSErrors: false, serviceWorkers: 'block' });
    try {
      await context.route('**/*', async (route: any) => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin === entry.origin && url.pathname.startsWith('/wiki/') && ['GET', 'HEAD'].includes(request.method()))
          return route.continue();
        blockedRequests.push({ method: request.method(), path: url.pathname });
        return route.abort('blockedbyclient');
      });
      await context.routeWebSocket('**/*', async (socket: any) => {
        blockedRequests.push({ method: 'WEBSOCKET', path: new URL(socket.url()).pathname });
        await socket.close({ code: 1008, reason: 'Wiki static-only verification' });
      });
      const page = await context.newPage();
      page.on('pageerror', (error: Error) => pageErrors.push(error.message));
      page.on('response', (response: any) => {
        if (response.status() >= 400) failedResources.push({ path: new URL(response.url()).pathname, status: response.status() });
      });
      const initial = new URL(entry); initial.hash = specs[0].route;
      const response = await page.goto(initial.href);
      assert.equal(response?.status(), 200);
      assert.equal(await page.evaluate(() => innerWidth), width);
      assert.equal(await page.evaluate(() => document.characterSet), 'UTF-8');
      for (const spec of specs) {
        await page.evaluate(async (hash: string) => {
          if (location.hash.slice(1) !== hash) {
            await new Promise<void>((done) => {
              window.addEventListener('hashchange', () => done(), { once: true });
              location.hash = hash;
            });
          }
          await new Promise(requestAnimationFrame);
        }, spec.route);
        await page.locator('#page h1').first().waitFor();
        let spoilerConfirmed = false;
        if (await page.locator('#spoiler').isVisible()) {
          assert.equal(spec.route, 'wonders-guide', 'Only the guide should require spoiler confirmation');
          await page.locator('#page .gate').waitFor();
          assert.equal(await page.locator('#page').getByText(spec.amount).count(), 0, 'The gate must hide the amount and guide');
          if (width === 390) await page.screenshot({ path: join(output, 'wonders-guide-gate-390.png') });
          await page.locator('#sp-go').click();
          await page.locator('#page .gate').waitFor({ state: 'detached' });
          spoilerConfirmed = true;
        }
        if (spec.route === 'wonders-guide') assert(spoilerConfirmed, 'Fresh sessions must confirm the spoiler guide');
        const title = await page.locator('#page h1').first().innerText();
        assert(title.includes(spec.title), `${width} ${spec.route}: title`);
        const text = await page.locator('#page').innerText();
        assert.match(text, spec.amount, `${width} ${spec.route}: amount`);
        assert.doesNotMatch(text, /\{\{|\[\[/, 'Rendered content must not contain unresolved Wiki markers');
        if (spec.route === 'start') {
          assert.match(text, /新同学额外得到[\s\S]{0,120}(?<!\d)200(?!\d)\s*校园币/);
          assert.match(text, /邀请人得到[\s\S]{0,120}(?<!\d)200(?!\d)\s*校园币/);
          assert.match(text, /起步有\s*30\s*校园币/);
          assert.match(text, /第一次登录再给\s*5\s*币/);
        } else if (spec.route === 'life') {
          assert.match(text, /邀请人和新同学各额外获得\s*200\s*校园币/);
        }
        const amount = page.locator('#page p, #page li, #page dd').filter({ hasText: spec.amount }).first();
        await amount.waitFor();
        await amount.scrollIntoViewIfNeeded();
        await page.evaluate(async () => {
          await document.fonts.ready;
          const visibleImages = [...document.querySelectorAll<HTMLImageElement>('#page img')].filter((img) => {
            const rect = img.getBoundingClientRect(); return rect.bottom > 0 && rect.top < innerHeight;
          });
          await Promise.all(visibleImages.map((img) => img.decode()));
        });
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        assert(scrollWidth <= width + 1, `${width} ${spec.route}: horizontal overflow (${scrollWidth})`);
        const screenshot = `${spec.route}-${width}.png`;
        await page.screenshot({ path: join(output, screenshot), fullPage: false });
        checks.push({ width, route: spec.route, title, amountText: await amount.innerText(), scrollWidth, spoilerConfirmed, screenshot });
      }
    } finally { await context.close(); }
  }
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(failedResources, []);
  assert(blockedRequests.every((request) => request.method === 'GET' && request.path === '/favicon.ico'), 'Unexpected non-Wiki request');
  assert.equal(checks.length, 15);
  passed = true;
} catch (error) {
  failure = error instanceof Error ? error.message : String(error);
  throw error;
} finally {
  try { await browser?.close(); } finally {
    writeFileSync(join(output, 'result.json'), JSON.stringify({ entry: entry.href, passed, failure, checks,
      pageErrors, failedResources, blockedRequests, gameRequestsAllowed: false, output }, null, 2) + '\n');
  }
}
console.log(JSON.stringify({ entry: entry.href, passed, checks: checks.length, pageErrors: pageErrors.length, output }));
