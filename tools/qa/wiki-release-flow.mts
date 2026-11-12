/** Real static Wiki navigation; no game login, player data, mocked resources or gameplay requests. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

assert(process.env.PW_CORE && process.env.BROWSER, 'PW_CORE and BROWSER are required');
const entry = process.env.WIKI_ENTRY ?? 'http://127.0.0.1:18764/wiki/';
assert(new URL(entry).pathname === '/wiki/', 'Use the canonical /wiki/ URL');
const output = resolve('output/playwright/wiki-release', new Date().toISOString().replace(/[:.]/g, '-'));
mkdirSync(output, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE);
const browser = await chromium.launch({ executablePath: process.env.BROWSER, headless: true });
const checks: string[] = [], pageErrors: string[] = [];
const screenshots: { width: number; images: { src: string; complete: boolean; naturalWidth: number; naturalHeight: number }[] }[] = [];
let routes = 0, imageResources = 0;
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', (e: Error) => pageErrors.push(e.message));
  const response = await page.goto(entry);
  assert.equal(response?.status(), 200);
  await page.locator('#page h1').first().waitFor();
  assert.equal(await page.evaluate(() => document.compatMode), 'CSS1Compat');
  assert.equal(await page.evaluate(() => document.characterSet), 'UTF-8');
  assert.equal(await page.evaluate(() => innerWidth), 390);
  assert.equal(await page.locator('#spoiler').isVisible(), false);
  checks.push('HTML5 / UTF-8 / true mobile viewport / ordinary page has no spoiler overlay');

  await page.locator('#q').fill('番茄');
  await page.locator('#results a[href="#item-crop_tomato"]').first().waitFor();
  await page.locator('#q').fill('');
  const safe = page.url();
  await page.locator('#q').press('Enter');
  assert.equal(page.url(), safe);
  checks.push('Empty search does not open a previous result');
  await page.locator('#q').fill('番茄');
  await page.locator('#results a[href="#item-crop_tomato"]').first().click();
  await page.waitForFunction(() => location.hash === '#item-crop_tomato');
  assert.match(await page.locator('#page h1').first().innerText(), /番茄/);
  assert.equal(await page.locator('#spoiler').isVisible(), false);
  checks.push('Search opens the real item route');

  const spoilerRoutes: string[] = await page.evaluate('PAGES.filter(p=>p.spoiler).map(p=>p.id)');
  assert(spoilerRoutes.length >= 2);
  await page.evaluate((h: string) => { location.hash = h; }, spoilerRoutes[0]);
  await page.locator('#spoiler').waitFor({ state: 'visible' });
  await page.locator('#page .gate').waitFor();
  assert.equal(await page.locator('#page h2').count(), 0);
  await page.locator('#sp-back').click();
  await page.waitForFunction(() => location.hash === '#item-crop_tomato');
  assert.equal(await page.locator('#spoiler').isVisible(), false);
  checks.push('Direct spoiler route gates content; cancel returns to the safe item');
  await page.evaluate((h: string) => { location.hash = h; }, spoilerRoutes[0]);
  await page.locator('#spoiler').waitFor({ state: 'visible' });
  await page.locator('#sp-go').click();
  await page.locator('#page .gate').waitFor({ state: 'detached' });
  assert((await page.locator('#page h2').count()) > 0);
  await page.evaluate((h: string) => { location.hash = h; }, spoilerRoutes[1]);
  await page.locator('#spoiler').waitFor({ state: 'visible' });
  await page.locator('#sp-all').check();
  await page.locator('#sp-go').click();
  await page.reload();
  await page.locator('#page h1').first().waitFor();
  assert.equal(await page.locator('#spoiler').isVisible(), false);
  assert.equal(await page.locator('#page .gate').count(), 0);
  checks.push('Confirm, per-page reminder, session opt-out and direct-route reload');

  const traversal = await page.evaluate(`(async () => {
    const queue = [...new Set(['home', ...PAGES.map(p=>p.id), ...D.items.map(i=>'item-'+i.id),
      ...D.places.map(p=>'place-'+p.id), ...PEOPLE.map(p=>'person-'+p.id),
      ...D.animals.residents.map(p=>'pet-'+p.id), ...['forge','seeds','machines','kitchen'].map(k=>'shop-'+k)])];
    const queued = new Set(queue), images = new Set(['img/icons.png','img/avatars.png']), failures = [];
    for (let n=0;n<queue.length;n++) {
      const h = queue[n];
      if(location.hash.slice(1)!==h) {
        await new Promise(yes=>{window.addEventListener('hashchange',()=>yes(),{once:true});location.hash=h;});
      }
      await new Promise(requestAnimationFrame);
      const article=document.querySelector('#page'), heading=article.querySelector('h1');
      if(!heading || heading.textContent.includes('没有这一页') || article.textContent.includes('{{')) failures.push({h,reason:'broken route or marker'});
      if(document.documentElement.scrollWidth>innerWidth+1) failures.push({h,reason:'horizontal overflow',width:document.documentElement.scrollWidth});
      if(!document.querySelector('#spoiler').hidden) failures.push({h,reason:'unexpected spoiler reminder'});
      for(const img of article.querySelectorAll('img[src]')) images.add(img.getAttribute('src'));
      for(const a of document.querySelectorAll('a[href^="#"]')) {
        const link=a.getAttribute('href').slice(1); if(link&&!queued.has(link)){queued.add(link);queue.push(link);}
      }
    }
    return {routes:queue.length,images:[...images],failures};
  })()`);
  routes = traversal.routes;
  assert.deepEqual(traversal.failures, []);
  checks.push(`All ${routes} registered and linked routes render at 390 px`);
  for (const path of traversal.images) {
    const url = new URL(path, entry);
    assert.equal(url.origin, new URL(entry).origin);
    assert(url.pathname.startsWith('/wiki/img/'));
    const response = await context.request.get(url.href);
    assert.equal(response.status(), 200, path);
    const bytes = await response.body(), type = response.headers()['content-type'] ?? '';
    assert.match(type, path.endsWith('.png') ? /^image\/png/ : /^image\/jpeg/, path);
    assert(bytes.length > 8, path);
    imageResources++;
  }
  checks.push(`All ${imageResources} referenced image resources return image MIME and data`);

  const openRoute = async (hash: string) => {
    await page.evaluate(async (h: string) => {
      if (location.hash.slice(1) !== h) {
        await new Promise<void>((done) => {
          window.addEventListener('hashchange', () => done(), { once: true });
          location.hash = h;
        });
      }
      await new Promise(requestAnimationFrame);
    }, hash);
    await page.locator('#page h1').first().waitFor();
  };
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 844 });
    for (const h of ['home', 'item-crop_tomato', 'item-farm_sprinkler', 'items', 'recipes-all', 'shop-seeds']) {
      await openRoute(h);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${width} ${h}`);
    }
    await openRoute('home');
    const images = await page.evaluate(async () => {
      await document.fonts.ready;
      const images = [...document.querySelectorAll<HTMLImageElement>('#page img')];
      await Promise.all(images.map((img) => img.decode()));
      return images.map((img) => ({ src: img.currentSrc, complete: img.complete,
        naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight }));
    });
    assert(images.length > 0 && images.every((img: typeof images[number]) => img.complete && img.naturalWidth > 0 && img.naturalHeight > 0));
    screenshots.push({ width, images });
    await page.screenshot({ path: join(output, `home-${width}.png`), fullPage: false });
  }
  checks.push('Six representative pages at 320 / 390 / 1280 px; screenshots saved after image decoding');
  const missing = await context.request.get(new URL('img/__wiki_missing__.png', entry).href);
  assert.equal(missing.status(), 404);
  checks.push('Missing Wiki image returns 404');
  assert.deepEqual(pageErrors, []);
} finally {
  await browser.close();
  writeFileSync(join(output, 'result.json'), JSON.stringify({ entry, checks, routes, imageResources, screenshots, pageErrors }, null, 2) + '\n');
}
console.log(JSON.stringify({ entry, checks: checks.length, routes, imageResources, pageErrors: pageErrors.length, output }));
