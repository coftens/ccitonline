/** Local anonymous WorldScene checks; no production account or saved browser state. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

assert(process.env.PW_CORE && process.env.BROWSER, 'PW_CORE and BROWSER are required');
const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE);
const out = resolve('output/playwright/story-props', new Date().toISOString().replace(/[:.]/g, '-'));
mkdirSync(out, { recursive: true });
const children: ChildProcess[] = [], errors: string[] = [], checks: string[] = [];
const port = () => new Promise<number>((yes, no) => {
  const s = createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => {
    const value = s.address(); assert(value && typeof value !== 'string'); s.close(() => yes(value.port));
  });
});
const serverPort = await port(), vitePort = await port();
let browser: any;
try {
  const server = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], {
    cwd: resolve('.'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
      PORT: String(serverPort), BIND_HOST: '127.0.0.1', DB_FILE: join(out, 'fixture.db'), LOG_DIR: join(out, 'logs'),
      PHOTO_DIR: join(out, 'photos'), BAND_MUSIC_DIR: join(out, 'music'), STUDENT_ROSTER_FILE: join(out, 'no-roster.json'), ADMIN_TOKEN: randomUUID() },
  }); children.push(server);
  let ready = false; server.stdout!.on('data', data => { if (String(data).includes('[server] ')) ready = true; });
  server.stderr!.on('data', () => {});
  const wait = async (test: () => boolean) => { const deadline = Date.now() + 30000; while (!test()) {
    assert(Date.now() < deadline, 'local process startup timeout'); await new Promise(r => setTimeout(r, 100));
  } };
  await wait(() => ready);
  const vite = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(vitePort)], {
    cwd: resolve('apps/client'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GAME_PORT: String(serverPort), NO_COLOR: '1', FORCE_COLOR: '0' },
  }); children.push(vite); let viteReady = false;
  vite.stdout!.on('data', data => { if (String(data).includes('Local:')) viteReady = true; }); vite.stderr!.on('data', () => {});
  await wait(() => viteReady);
  browser = await chromium.launch({ executablePath: process.env.BROWSER, headless: true, args: ['--enable-unsafe-swiftshader'] });
  let page: any;
  const open = async (width: number) => {
    page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width < 700, isMobile: width < 700 });
    page.on('pageerror', (error: Error) => errors.push(String(error)));
    await page.goto(`http://127.0.0.1:${vitePort}/?time=23:00&weather=clear`);
    await page.waitForFunction(() => !!(window as any).__cziu?.state());
    await page.waitForTimeout(1200);
  };
  const z = (name: string, ...args: unknown[]) => page.evaluate(({ name, args }: any) => (window as any).__cziu[name](...args), { name, args });
  for (const width of [1280, 390, 320]) {
    await open(width);
    assert(await z('closeup', 'old_diary'));
    await page.waitForTimeout(1100);
    const bounds = await page.locator('.closeup').evaluate((el: HTMLElement) => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return { x: r.x, width: r.width, viewport: innerWidth, left: s.left, right: s.right, maxWidth: s.maxWidth, transform: s.transform, inline: el.getAttribute('style') };
    });
    assert(Math.abs(bounds.x) < 1 && Math.abs(bounds.width - width) < 1, JSON.stringify(bounds));
    assert((await z('closeupState')).open && await z('frozen'));
    const start = await z('state');
    await page.keyboard.down('w'); await page.waitForTimeout(400); await page.keyboard.up('w');
    const after = await z('state'); assert(Math.hypot(after.x - start.x, after.y - start.y) < .01, 'book must isolate walk keys');
    await page.getByRole('button', { name: '下一页', exact: true }).click();
    await page.waitForTimeout(950);
    const finalBounds = await page.locator('.closeup').evaluate((el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const shade = el.querySelector('.cu-shade')!.getBoundingClientRect();
      const bar = el.querySelector('.cu-bar')!.getBoundingClientRect();
      return { x: r.x, width: r.width, shadeX: shade.x, shadeW: shade.width, barX: bar.x, barRight: bar.right, scrollLeft: el.scrollLeft };
    });
    assert(Math.abs(finalBounds.x) < 1 && Math.abs(finalBounds.width - width) < 1 && finalBounds.barX >= 0 &&
      Math.abs(finalBounds.shadeX) < 1 && finalBounds.scrollLeft === 0,
      JSON.stringify(finalBounds));
    const controls = await page.locator('.cu-foot .cu-done').boundingBox();
    assert(controls && controls.x >= 0 && controls.x + controls.width <= width && controls.y + controls.height <= 844);
    await page.screenshot({ path: join(out, `diary-${width}.png`) });
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !(window as any).__cziu.closeupState().open);
    checks.push(`${width}px diary turns pages, isolates movement, keeps close control visible and closes with Escape`);
    await page.close();
  }
  await open(390);
  for (const item of ['note_404', 'copper_key', 'time_capsule']) {
    await z('closeup', item); await page.waitForTimeout(1200);
    assert((await z('closeupState')).open);
    if (item === 'copper_key') {
      assert(await page.locator('.closeup canvas').count() > 0, '3D key must create a rendered canvas');
      await page.screenshot({ path: join(out, 'key-3d-390.png') });
    }
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !(window as any).__cziu.closeupState().open);
    checks.push(`${item} renders and closes in the actual mobile WorldScene`);
  }
  await z('closeupChalk', '点名验收'); await page.waitForTimeout(800);
  await page.getByRole('textbox', { name: '点名验收' }).fill('孙既白');
  await page.getByRole('button', { name: '写好了', exact: true }).click();
  await page.waitForFunction(() => (window as any).__chalkTried === '孙既白');
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !(window as any).__cziu.closeupState().open);
  checks.push('chalk preserves Chinese input and submits the complete name');
  await z('torch', true); await z('face', 1, 0); await page.waitForTimeout(1000);
  await page.screenshot({ path: join(out, 'night-torch-390.png') });
  await z('torch', false); checks.push('night torch runs in the WorldScene without browser exceptions');
  for (const file of ['brave', 'wonder-explore', 'wonder-chase', 'wonder-night', 'wonder-other', 'wonder-dread', 'wonder-mystery']) {
    const response = await page.request.get(`http://127.0.0.1:${vitePort}/music/${file}.mp3`);
    assert.equal(response.status(), 200); assert((await response.body()).length > 50000);
  }
  checks.push('all six chapter tracks and the locally supplied brave track are available');
  assert.deepEqual(errors, []);
  writeFileSync(join(out, 'report.json'), JSON.stringify({ passed: true, checks, errors, limits: ['Local anonymous browser and public test hooks; no full playthrough, real phone or Safari test.'] }, null, 2));
  console.log(JSON.stringify({ passed: true, checks, evidence: out }));
} finally {
  if (browser) await browser.close();
  for (const child of children) child.kill();
}
