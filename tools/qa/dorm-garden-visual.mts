/** Read-only guest placement overlay on the real room renderer. No private pot or inventory is created. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import catalog from '../../packages/shared/src/dormGardenAnchorCatalog.json';
const env = (key: string) => { const value = process.env[key]; if (!value) throw Error(`${key} required`); return value; };
const { chromium } = createRequire(import.meta.url)(env('PW_CORE')), out = resolve('output/dorm-garden-anchors'); mkdirSync(out, { recursive: true });
const artBase = process.env.ART_BASE ?? 'http://127.0.0.1:5245', gameBase = process.env.GAME_BASE ?? 'http://127.0.0.1:5208/campus/';
const browser = await chromium.launch({ executablePath: env('BROWSER'), headless: true });
const checks: unknown[] = [], errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1240, height: 1050 }, deviceScaleFactor: 1 }); page.on('pageerror', (e: Error) => errors.push(e.message));
  const artPage = resolve('tools/qa/dorm-garden-art.html').replace(/\\/g, '/');
  await page.goto(`${artBase}/@fs/${artPage}`); await page.waitForFunction(() => (window as any).dormGardenArt?.ready);
  checks.push(await page.evaluate(() => (window as any).dormGardenArt)); await page.locator('#sheet').screenshot({ path: join(out, 'art-contact.png') });
  const spriteSet = await page.evaluate(async () => {
    const { dormGardenPotArt, DORM_GARDEN_ART: meta } = await import('/src/art/dormGardenArt.ts');
    return { meta, images: [dormGardenPotArt({ wet: true, lean: 'right', plant: { kind: 'crop', crop: 'strawberry', stage: 4 } }).toDataURL(), dormGardenPotArt({ wet: true, lean: 'left', plant: { kind: 'tea', stage: 4, hasLeaves: true } }).toDataURL()] };
  });
  await page.goto(gameBase); await page.waitForFunction(() => (window as any).__cziu); await page.waitForTimeout(1500);
  const selection = [...new Set(catalog.map(row => row.b))].map(b => catalog.find(row => row.b === b && row.f === 0)!);
  // Narrow rooms need distinct front operating points; include their exact real room rendering as well.
  selection.push(catalog.find(row => row.b === 'dorm_4' && row.f === 0 && row.room === 30)!, catalog.find(row => row.b === 'dorm_6' && row.f === 1 && row.room === 16)!);
  const selected = process.env.DORM_SAMPLE ? selection.filter(row => `${row.b}:${row.f}:${row.room}` === process.env.DORM_SAMPLE) : selection;
  assert(selected.length, 'DORM_SAMPLE must match an authored representative room');
  for (const row of selected) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => (window as any).__cziu.exit()); await page.waitForTimeout(650);
    await page.evaluate(b => { const h = (window as any).__cziu; h.time('11:30', .001); h.enter(b); }, row.b); await page.waitForTimeout(650);
    await page.evaluate(center => (window as any).__cziu.hop(center.x, center.y), row.roomCenter); await page.waitForTimeout(400);
    if (row.f) { await page.evaluate(() => (window as any).__cziu.stairs('up')); await page.waitForTimeout(400); await page.evaluate(() => (window as any).__cziu.climbWalk(true)); await page.waitForTimeout(400); await page.evaluate(center => (window as any).__cziu.hop(center.x, center.y), row.roomCenter); await page.waitForTimeout(300); }
    assert.deepEqual(await page.evaluate(() => (window as any).__cziu.level()), { b: row.b, f: row.f });
    await page.evaluate(async ({ spriteSet, row }) => {
      const meta = spriteSet.meta, images = await Promise.all(spriteSet.images.map(src => new Promise<HTMLImageElement>((yes, no) => { const im = new Image(); im.onload = () => yes(im); im.onerror = no; im.src = src; })));
      document.getElementById('dorm-garden-preview')?.remove(); const overlay = document.createElement('canvas'); overlay.id = 'dorm-garden-preview'; Object.assign(overlay.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '2', imageRendering: 'pixelated' }); document.body.append(overlay);
      (window as any).drawDormGardenPreview = (night: boolean) => { overlay.width = innerWidth; overlay.height = innerHeight; const c = overlay.getContext('2d')!, zoom = (window as any).__cziu.state().zoom; c.imageSmoothingEnabled = false;
        for (const [i, a] of row.anchors.entries()) { const p = (window as any).__cziu.resourceScreen(a.x, a.y), art = document.createElement('canvas'); art.width = meta.width; art.height = meta.height; art.getContext('2d')!.drawImage(images[i], 0, 0);
          if (night) { const pc = art.getContext('2d')!; pc.save(); pc.globalCompositeOperation = 'source-atop'; pc.fillStyle = '#24334e55'; pc.fillRect(0, 0, art.width, art.height); pc.restore(); }
          c.drawImage(art, Math.round(p.x - meta.footX * zoom), Math.round(p.y - (a.surfaceLift + meta.footY) * zoom), art.width * zoom, art.height * zoom);
        }
      };
    }, { spriteSet, row });
    for (const night of [false, true]) {
      await page.setViewportSize({ width: 1440, height: 900 }); await page.evaluate(night => (window as any).__cziu.time(night ? '21:30' : '11:30', .001), night); await page.waitForTimeout(250); await page.evaluate(night => (window as any).drawDormGardenPreview(night), night);
      const name = `${row.b}-f${row.f}-r${row.room}-${night ? 'night' : 'day'}`; await page.screenshot({ path: join(out, `${name}.png`) }); checks.push({ room: name, anchorEnabled: row.enabled, overlay: true, actualPrivatePot: false });
    }
    if (['dorm_1', 'dorm_12'].includes(row.b)) for (const width of [390, 320]) { await page.setViewportSize({ width, height: 844 }); await page.waitForTimeout(200); await page.evaluate(() => (window as any).drawDormGardenPreview(true)); await page.screenshot({ path: join(out, `${row.b}-${width}.png`) }); }
    await page.evaluate(() => document.getElementById('dorm-garden-preview')?.remove());
  }
  const reportName = process.env.DORM_SAMPLE ? `visual-${process.env.DORM_SAMPLE.replace(/:/g, '-')}-report.json` : 'visual-report.json';
  assert.deepEqual(errors, []); writeFileSync(join(out, reportName), JSON.stringify({ passed: true, checks, errors, limitations: ['Real existing guest room renderer, helper-positioned representative rooms; production pot art overlay only, no binding/authorization/inventory.', 'Night overlay tint is declared compositing; full private scene depth and actual lighting integration remain client work.'] }, null, 2)); console.log(`${selected.length} representative rooms captured day/night with no page errors`);
} finally { await browser.close(); }
