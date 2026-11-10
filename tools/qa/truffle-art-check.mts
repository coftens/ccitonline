import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
const required = (key: string) => { const value = process.env[key]; if (!value) throw Error(`${key} required`); return value; };
const { chromium } = createRequire(import.meta.url)(required('PW_CORE'));
const out = resolve(process.env.OUT ?? 'output/truffle-art'); mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: required('BROWSER'), headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1240, height: 920 }, deviceScaleFactor: 1 });
  const errors: string[] = []; page.on('pageerror', (error: Error) => errors.push(error.message));
  await page.goto(required('ART_URL')); await page.waitForFunction(() => (window as unknown as { truffleArt?: { ready: boolean } }).truffleArt?.ready);
  const result = await page.evaluate(() => (window as unknown as { truffleArt: { passed: boolean; checks: unknown[]; limitations: string[] } }).truffleArt);
  assert(result.passed); assert.deepEqual(errors, []);
  await page.locator('#sheet').screenshot({ path: join(out, 'contact.png') });
  await page.locator('#live').screenshot({ path: join(out, 'animation.png') });
  writeFileSync(join(out, 'result.json'), JSON.stringify({ ...result, errors }, null, 2));
  console.log(`${result.checks.length} T1 production art checks passed`);
} finally { await browser.close(); }
