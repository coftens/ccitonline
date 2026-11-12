/**
 * Assembles the wiki page: template + game data + prose + a pixel-font subset of exactly the characters used.
 * Fails on a broken reference (an item, page, table or picture the prose names but the game or capture lacks).
 * Usage: node --import tsx tools/wiki/build.mts <out dir>   (run data.mts and capture.mts into the same dir first)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PAGES, PEOPLE } from './pages.mts';

const out = resolve(process.argv[2] ?? 'output/wiki');
const data = JSON.parse(readFileSync(join(out, 'data.json'), 'utf8'));
const icons: string[] = JSON.parse(readFileSync(join(out, 'img/icons.json'), 'utf8'));
const avatars: string[] = JSON.parse(readFileSync(join(out, 'img/avatars.json'), 'utf8'));
const template = readFileSync(resolve('tools/wiki/template.html'), 'utf8');

// broken references
const items = new Set<string>(data.items.map((i: { id: string }) => i.id)), iconSet = new Set(icons), pages = new Set(PAGES.map((p) => p.id));
const tables = new Set([...template.matchAll(/^  (\w+): \(/gm)].map((m) => m[1]));
const errors: string[] = [];
const places = new Set<string>(data.places.map((p: { id: string }) => p.id)), people = new Set(PEOPLE.map((p) => p.id)), shops = new Set(['forge', 'seeds', 'machines', 'kitchen']);
for (const p of [...PAGES, ...PEOPLE.map((x) => ({ ...x, t: x.name, ic: undefined, hero: undefined, box: undefined }))]) {
  if (p.ic && !iconSet.has(p.ic)) errors.push(`${p.id}: icon ${p.ic}`);
  const text = p.body + JSON.stringify(p.box ?? '');
  for (const [, id] of text.matchAll(/\{\{place:([\w-]+)/g)) if (!places.has(id)) errors.push(`${p.id}: place ${id}`);
  for (const [, id] of text.matchAll(/\{\{person:([\w-]+)/g)) if (!people.has(id)) errors.push(`${p.id}: person ${id}`);
  for (const [, id] of text.matchAll(/\{\{shop:(\w+)/g)) if (!shops.has(id)) errors.push(`${p.id}: shop ${id}`);
  if (p.hero && !existsSync(join(out, 'img', p.hero))) errors.push(`${p.id}: hero ${p.hero}`);
  for (const [, id] of p.body.matchAll(/\{\{i:([\w-]+)/g)) if (!items.has(id)) errors.push(`${p.id}: item ${id}`);
  for (const [, id] of p.body.matchAll(/\{\{ic:([\w-]+)/g)) if (!iconSet.has(id)) errors.push(`${p.id}: icon ${id}`);
  for (const [, id] of text.matchAll(/\[\[([\w-]+)/g)) if (!pages.has(id)) errors.push(`${p.id}: link ${id}`);
  for (const [, t] of p.body.matchAll(/\{\{t:(\w+)/g)) if (!tables.has(t)) errors.push(`${p.id}: table ${t}`);
  for (const [, f] of p.body.matchAll(/\{\{img:([^|}]+)/g)) if (!existsSync(join(out, 'img', f))) errors.push(`${p.id}: img ${f}`);
  for (const [, list] of p.body.matchAll(/\{\{gallery:([^}]+)\}\}/g)) for (const x of list.split(';')) { const f = x.split('|')[0].trim(); if (!existsSync(join(out, 'img', f))) errors.push(`${p.id}: img ${f}`); }
}
for (const [, id] of template.matchAll(/(?:chip|icon)\('([\w-]+)'/g)) if (!iconSet.has(id)) errors.push(`template: icon ${id}`);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }

// pixel font: only the characters the page can show
const text = template + JSON.stringify(PAGES) + JSON.stringify(PEOPLE) + JSON.stringify(data) + avatars.join('');
const chars = [...new Set([...text].filter((c) => c.codePointAt(0)! > 32))].join('');
const charFile = join(out, 'font-chars.txt'), fontFile = join(out, 'pixel.woff2');
writeFileSync(charFile, chars);
const source = resolve('node_modules/@fontsource/fusion-pixel-12px-proportional-sc/files/fusion-pixel-12px-proportional-sc-latin-400-normal.woff2');
execFileSync('python', ['-m', 'fontTools.subset', source, `--text-file=${charFile}`, '--flavor=woff2', `--output-file=${fontFile}`, '--layout-features=*', '--no-hinting'], { stdio: 'inherit' });
const font = readFileSync(fontFile).toString('base64');

// function replacements, so a `$` in the data is never read as a replacement pattern
const json = (v: unknown) => () => JSON.stringify(v).replace(/</g, '\\u003c');
const html = template
  .replace('__FONT__', () => font)
  .replace('/*__DATA__*/null', json(data))
  .replace('/*__PAGES__*/null', json(PAGES))
  .replace('/*__PEOPLE__*/null', json(PEOPLE))
  .replace('/*__ICONS__*/null', json(icons))
  .replace('/*__AVATARS__*/null', json(avatars));
writeFileSync(join(out, 'index.html'), html);
console.log(`pages ${PAGES.length}, font ${(font.length / 1024).toFixed(0)} KB (${chars.length} chars), page ${(html.length / 1024).toFixed(0)} KB -> ${join(out, 'index.html')}`);
