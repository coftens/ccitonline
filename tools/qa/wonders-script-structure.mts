/**
 * Compares two versions of the 七不思议 script and prints every non-narrative difference: ids, order, places, kinds,
 * answers, needs, effects, chasers, timings. Narrative fields (text, titles, hints, prompts, descriptions, readable
 * `say` lines, page wording) are left out, so an empty report means a rewrite changed wording only.
 * Usage: node --import tsx tools/qa/wonders-script-structure.mts <old script.ts> [new script.ts]
 */
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const [oldPath, newPath = 'apps/server/src/wonders-script.ts'] = process.argv.slice(2);
if (!oldPath) throw new Error('usage: wonders-script-structure.mts <old script.ts> [new script.ts]');
const load = (path: string) => import(pathToFileURL(resolve(path)).href);
const NARRATIVE = new Set(['text', 'wrongText', 'title', 'hints', 'prompt', 'desc', 'name', 'verb']);
type Json = unknown;
function shape(value: Json, key = ''): Json {
  if (Array.isArray(value)) return value.map(v => shape(v, key));
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(value as Record<string, Json>)) {
    // a decor label painted in the scene (`text` beside `kind`) is part of the stage, a node's `text` is story
    if (k === 'text' && typeof v === 'string') { out[k] = v; continue; }
    if (k === 'say') { out[k] = Array.isArray(v) && Array.isArray(v[0]) ? (v as [string, string[]][]).map(([kind]) => kind) : true; continue; }
    if (k === 'pages') { out[k] = (v as string[][]).length; continue; }
    if (k === 'name' && (key === 'chaser' || key === 'wrong')) { out[k] = v; continue; }
    if (NARRATIVE.has(k)) continue;
    out[k] = shape(v, k);
  }
  return out;
}
const a = await load(oldPath), b = await load(newPath);
const diffs: string[] = [];
function compare(path: string, x: Json, y: Json) {
  if (JSON.stringify(x) === JSON.stringify(y)) return;
  if (Array.isArray(x) && Array.isArray(y) && x.length === y.length) return x.forEach((v, i) => compare(`${path}[${(v as { id?: string })?.id ?? i}]`, v, y[i]));
  if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !Array.isArray(y)) {
    for (const k of new Set([...Object.keys(x as object), ...Object.keys(y as object)])) compare(`${path}.${k}`, (x as Record<string, Json>)[k], (y as Record<string, Json>)[k]);
    return;
  }
  diffs.push(`${path}: ${JSON.stringify(x)} -> ${JSON.stringify(y)}`);
}
for (const name of ['ITEMS', 'CLUB', 'PRE', 'DECOR', 'NODES', 'CARS', 'DRESS'] as const) compare(name, shape(a[name]), shape(b[name]));
// the last answer is hard-coded in the engine; the script's copy must agree with it
const final = (b.NODES as { id: string; answer?: string[] }[]).find(n => n.id === 'n_final');
if (final?.answer?.[0] !== '孙既白') diffs.push('n_final answer no longer matches the engine');
console.log(diffs.length ? diffs.join('\n') : 'structure identical (wording only)');
process.exitCode = diffs.length ? 1 : 0;
