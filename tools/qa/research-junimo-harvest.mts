/** Public mechanism research and an authored asset contact sheet; never reads browser account state. */
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE!);
const out = resolve('output/g08-research'); mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER, headless: true });
try {
 const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
 const url = 'https://stardewvalleywiki.com/Junimo_Hut', response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
 const source = await page.evaluate(() => ({ title: document.title, text: document.querySelector('#mw-content-text')?.textContent ?? document.body.innerText, revision: [...document.querySelectorAll('a')].map(a => a.href).find(h => h.includes('oldid=')) ?? null }));
 writeFileSync(join(out, 'wiki-junimo-hut.json'), JSON.stringify({ url, status: response?.status(), fetched: new Date().toISOString(), ...source }, null, 2));
 const assets = [['hut', 'Buildings/Junimo Hut..png'], ['helper', 'Characters/Junimo..png']].map(([name, relative]) => {
  const path = resolve('C:/www/online/使用或参考星露谷素材/Stardew valley', relative), bytes = readFileSync(path);
  return { name, path, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), sha256: createHash('sha256').update(bytes).digest('hex'), data: `data:image/png;base64,${bytes.toString('base64')}` };
 });
 writeFileSync(join(out, 'asset-manifest.json'), JSON.stringify(assets.map(({ data: _data, ...asset }) => asset), null, 2));
 await page.setContent('<html><body style="margin:0;background:#e8dfc5"><canvas width="1440" height="1000"></canvas></body></html>');
 await page.evaluate(async assets => {
  const canvas = document.querySelector('canvas')!, c = canvas.getContext('2d')!; c.imageSmoothingEnabled = false; c.fillStyle = '#30251b'; c.font = '24px sans-serif';
  for (const [n, a] of assets.entries()) {
   const image = new Image(); image.src = a.data; await image.decode(); const x = 20, y = n ? 440 : 60, scale = n ? 4 : 5;
   c.fillText(`${a.name} · ${a.width} × ${a.height} · source pixels`, x, y - 20); c.drawImage(image, x, y, a.width * scale, a.height * scale);
   if(n) {c.strokeStyle='#9c9071';c.lineWidth=1;for(let k=0;k<=8;k++){c.beginPath();c.moveTo(x+k*16*scale,y);c.lineTo(x+k*16*scale,y+128*scale);c.stroke();c.beginPath();c.moveTo(x,y+k*16*scale);c.lineTo(x+128*scale,y+k*16*scale);c.stroke();}c.font='14px sans-serif';for(let row=0;row<8;row++)for(let col=0;col<8;col++)c.fillText(`${col},${row}`,x+col*64+2,y+row*64+14);}
  }
 }, assets);
 await page.locator('canvas').screenshot({ path: join(out, 'junimo-source-contact.png') });
 console.log(JSON.stringify({ status: response?.status(), title: source.title, revision: source.revision, textLength: source.text.length, assets: assets.map(a => ({ name: a.name, width: a.width, height: a.height })) }));
} finally { await browser.close(); }
