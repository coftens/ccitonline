/** Component checks against an isolated Vite client; no account or server is required.
 * PW_CORE points to playwright-core; CHROME_PATH and STORY_QA_BACKGROUND are optional.
 * Run with the client on STORY_QA_BASE (default http://127.0.0.1:5286).
 * STORY_QA_PRODUCTION=1 adds actual long pages and shop conversations (run with node --import tsx).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PW_CORE || 'playwright-core');

const base = process.env.STORY_QA_BASE || 'http://127.0.0.1:5286';
const out = path.resolve(process.env.STORY_QA_PRODUCTION ? `output/playwright/story-reading-20261110/${process.env.STORY_QA_PHASE || 'current'}` : 'output/story-dialogue-20261110');
const checks = [];
const errors = [];
const productionLayouts = [];
const fontCss = path.resolve(__dirname, '../../../node_modules/@fontsource/fusion-pixel-12px-proportional-sc/index.css').replaceAll('\\', '/');
fs.mkdirSync(out, { recursive: true });
const first = { speaker: '园艺社学姐', text: '这片菜园交给你照顾啦。先挑一小片喜欢的地方，翻松泥土，再把种子埋进去。等第一茬菜成熟，我们一起送去食堂。' };
const second = { speaker: '你', text: '好！先从这把小锄头开始。🌱' };
const third = { speaker: '园艺社学姐', text: '累了就去校园转一转，菜园一直在这里。' };
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Story dialogue component QA</title></head><body>
<div id="scene" style="position:fixed;inset:0;background:#708d44"></div>
<button id="behind" style="position:fixed;left:15px;top:20px;opacity:0">场景交互检测</button><div id="card" hidden>其他面板</div>
<script type="module">
import '/src/style.css';
import '/@fs/${fontCss}';
import { StoryDialogue } from '/src/ui/StoryDialogue.ts';
import { openPanel } from '/src/ui/Panels.ts';
window.events = { keydown: [], keyup: [], pointer: 0, open: 0 };
window.dialogue = new StoryDialogue(() => { window.events.open += 1; });
document.addEventListener('keydown', e => window.events.keydown.push(e.code));
document.addEventListener('keyup', e => window.events.keyup.push(e.code));
document.addEventListener('pointerdown', () => window.events.pointer += 1);
document.addEventListener('click', () => window.events.pointer += 1);
window.otherPanel = () => openPanel(document.getElementById('card'));
window.ready = true;
</script></body></html>`;

(async () => {
  let production = [];
  if (process.env.STORY_QA_PRODUCTION) {
    const source = p => import(pathToFileURL(path.resolve(__dirname, '../../..', p)).href);
    const [{ PRE, NODES, DECOR }, { farmShopStory, storyContext }, { FARM_WORKS }, { storyLine }] = await Promise.all([
      source('apps/server/src/wonders-script.ts'), source('apps/client/src/ui/CampusStories.ts'),
      source('packages/shared/src/farmWorks.ts'), source('packages/shared/src/story.ts'),
    ]);
    const pages = [
      ...PRE.flatMap(n => n.text.map(text => ({ id: n.id, line: storyLine('第八节课', text) }))),
      ...NODES.flatMap(n => [...(n.text || []), ...(n.wrongText || []), ...(n.pages || []).flat()].map(text => ({ id: n.id, line: storyLine('第八节课', text) }))),
      ...DECOR.flatMap(n => (n.say || []).map(text => ({ id: n.id, line: storyLine('第八节课', text) }))),
    ].sort((a, b) => b.line.text.length - a.line.text.length);
    production = [...pages.slice(0, 3),
      ...FARM_WORKS.map(shop => ({ id: shop.id, line: farmShopStory(shop, storyContext(null)).lines[0] }))];
  }
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  });
  let page;
  try {
    for (const layout of [
      { name: 'desktop', width: 1280, height: 800, touch: false },
      { name: 'landscape', width: 844, height: 390, touch: true },
      { name: 'phone390', width: 390, height: 844, touch: true },
      { name: 'phone320', width: 320, height: 568, touch: true },
    ]) {
      const context = await browser.newContext({ viewport: { width: layout.width, height: layout.height }, hasTouch: layout.touch, isMobile: layout.touch });
      page = await context.newPage();
      page.on('pageerror', e => errors.push(String(e)));
      await page.route('**/story-dialogue-qa', route => route.fulfill({ contentType: 'text/html', body: html }));
      if (process.env.STORY_QA_BACKGROUND) await page.route('**/story-background.png', route => route.fulfill({ contentType: 'image/png', body: fs.readFileSync(process.env.STORY_QA_BACKGROUND) }));
      await page.goto(base + '/story-dialogue-qa');
      await page.waitForFunction(() => window.ready, null, { timeout: 10000 });
      await page.evaluate(async bg => {
        await document.fonts.ready;
        if (bg) Object.assign(document.getElementById('scene').style, { backgroundImage: 'url(/story-background.png)', backgroundPosition: 'center', backgroundSize: 'cover', imageRendering: 'pixelated' });
      }, Boolean(process.env.STORY_QA_BACKGROUND));
      for (const sample of production) {
        await page.evaluate(line => window.dialogue.show([line, { speaker: '下一句', text: '读完这一页。' }]), sample.line);
        await page.keyboard.press('Space');
        const geometry = await page.locator('.story-dialogue-content').evaluate(el => {
          const b = el.getBoundingClientRect(), copy = el.querySelector('.story-dialogue-copy'), text = el.querySelector('.story-dialogue-text');
          const tail = document.createRange(); tail.selectNodeContents(text); tail.setStart(text.firstChild, Math.max(0, text.textContent.length - 1));
          return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: innerHeight, width: innerWidth,
            scrollHeight: copy.scrollHeight, clientHeight: copy.clientHeight, scrollTop: copy.scrollTop, textWidth: text.scrollWidth, copyWidth: copy.clientWidth, tailBottom: tail.getBoundingClientRect().bottom, copyBottom: copy.getBoundingClientRect().bottom };
        });
        assert.equal(await page.locator('.story-dialogue-text').textContent(), sample.line.text);
        assert(geometry.top >= 0 && geometry.bottom <= geometry.height && geometry.left >= 0 && geometry.right <= geometry.width, `${layout.name}/${sample.id}: dialogue outside viewport`);
        assert(geometry.textWidth <= geometry.copyWidth, `${layout.name}/${sample.id}: text clipped horizontally`);
        if (!process.env.STORY_QA_MEASURE) assert(geometry.tailBottom <= geometry.copyBottom + 1, `${layout.name}/${sample.id}: production text needs scrolling ${JSON.stringify(geometry)}`);
        assert.equal(geometry.scrollTop, 0);
        productionLayouts.push({ layout: layout.name, id: sample.id, characters: sample.line.text.length, ...geometry });
        if (sample.id === production[0].id || sample.id === 'farm_seeds') await page.screenshot({ path: path.join(out, `${layout.name}-${sample.id}.png`) });
        await page.keyboard.press('Space');
        assert.equal(await page.locator('.story-dialogue-speaker').textContent(), '下一句');
        assert.equal(await page.locator('.story-dialogue-copy').evaluate(el => el.scrollTop), 0);
        await page.keyboard.press('Escape');
      }
      if (production.length) checks.push(`${layout.name}: ${production.length} production pages ${process.env.STORY_QA_MEASURE ? 'measured (vertical clipping assertion disabled)' : 'fit without hidden final lines'}; next page starts at the top`);
      await page.evaluate(lines => window.dialogue.show(lines), [first, second, third]);
      await page.waitForFunction(() => document.querySelector('.story-dialogue-text').textContent.length > 1);
      const partial = await page.locator('.story-dialogue-text').textContent();
      assert(partial.length < first.text.length, 'line must type rather than appear all at once');
      await page.keyboard.down('Space');
      assert.equal(await page.locator('.story-dialogue-text').textContent(), first.text);
      await page.keyboard.down('Space');
      assert.equal(await page.locator('.story-dialogue-speaker').textContent(), first.speaker);
      await page.keyboard.up('Space');
      const bounds = await page.locator('.story-dialogue-content').evaluate(el => {
        const b = el.getBoundingClientRect(), t = el.querySelector('.story-dialogue-text');
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: innerWidth, height: innerHeight, textWidth: t.scrollWidth, copyWidth: t.clientWidth, overflows: document.documentElement.scrollWidth > innerWidth };
      });
      assert(bounds.left >= 0 && bounds.right <= bounds.width && bounds.top >= 0 && bounds.bottom <= bounds.height);
      assert(bounds.top > bounds.height * 0.35, 'dialogue must preserve a visible scene');
      assert(bounds.textWidth <= bounds.copyWidth && !bounds.overflows);
      await page.screenshot({ path: path.join(out, layout.name + '.png') });
      await page.keyboard.press('Space');
      assert.equal(await page.locator('.story-dialogue-speaker').textContent(), second.speaker);
      await page.keyboard.down('Enter');
      assert.equal(await page.locator('.story-dialogue-text').textContent(), second.text);
      await page.keyboard.down('Enter');
      assert.equal(await page.locator('.story-dialogue-speaker').textContent(), second.speaker);
      await page.keyboard.up('Enter');
      await page.keyboard.press('e');
      await page.keyboard.press('ArrowRight');
      const captured = await page.evaluate(() => window.events);
      assert.deepEqual(captured.keydown, []);
      assert(captured.keyup.includes('KeyE') && captured.keyup.includes('Space') && captured.keyup.includes('ArrowRight'));
      const tap = async () => layout.touch ? page.touchscreen.tap(25, 30) : page.mouse.click(25, 30);
      await tap();
      assert.equal(await page.locator('.story-dialogue-speaker').textContent(), third.speaker);
      await tap();
      assert.equal(await page.locator('.story-dialogue-text').textContent(), third.text);
      await tap();
      assert.equal(await page.evaluate(() => window.dialogue.open), false);
      assert.equal(await page.evaluate(() => window.events.pointer), 0);
      checks.push(`${layout.name}: fits viewport, keeps scene visible, typewriter, Space/Enter repeat guard, click/touch progression, keydown blocked and keyup delivered`);
      await page.evaluate(lines => window.dialogue.show(lines), [first, second]);
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => window.dialogue.open), false);
      await page.evaluate(lines => window.dialogue.show(lines), [first, second]);
      await page.evaluate(() => window.otherPanel());
      await page.waitForFunction(() => !document.querySelector('.story-dialogue-text').textContent);
      assert.equal(await page.evaluate(() => window.dialogue.open), false);
      await page.keyboard.press('e');
      assert(await page.evaluate(() => window.events.keydown.includes('KeyE')));
      await page.evaluate(lines => window.dialogue.show(lines), [first, second]);
      assert.equal(await page.locator('#card').isVisible(), false);
      await page.mouse.move(100, 120);
      await page.mouse.down();
      await page.mouse.move(200, 180);
      await page.mouse.up();
      assert.equal(await page.locator('.story-dialogue-speaker').textContent(), first.speaker);
      await page.evaluate(() => {
        const root = document.querySelector('.story-dialogue');
        root.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 }));
        root.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      });
      assert.equal(await page.locator('.story-dialogue-speaker').textContent(), first.speaker);
      await page.evaluate(line => window.dialogue.show([line]), second);
      assert.equal(await page.locator('.story-dialogue-speaker').textContent(), second.speaker);
      await page.evaluate(() => window.dialogue.show([]));
      assert.equal(await page.evaluate(() => window.dialogue.open), false);
      await page.evaluate(lines => window.dialogue.show(lines), [first]);
      await page.evaluate(() => window.dialogue.destroy());
      assert.equal(await page.locator('.story-dialogue').count(), 0);
      await page.keyboard.press('Space');
      assert(await page.evaluate(() => window.events.keydown.includes('Space')));
      checks.push(`${layout.name}: Escape, foreign panel cleanup, reciprocal panel hiding, drag/cancel rejection, replacement and empty show, destroy cleanup`);
      await context.close();
    }
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ measurementOnly: !!process.env.STORY_QA_MEASURE, checks, productionLayouts, errors, limits: ['Isolated StoryDialogue DOM component loaded by Vite; no game integration, live server, or physical phone is claimed.', 'Production samples cover the three longest PRE/NODES/DECOR pages (including the classroom list) and one first-meeting page per shop; they do not cover every story branch.', 'Optional background is a previous campus screenshot, not a live gameplay run.'] }, null, 2));
    console.log(checks.map(s => 'PASS ' + s).join('\n'));
  } catch (error) {
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(out, 'failed.png') });
    throw error;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
