/** Verify the running server uses this campus pack, using disposable guest connections.
 * node --import tsx apps/server/scripts/check-live-entrances.ts [ws-url] [report.json]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import type { InteriorsData } from '@cziu/shared';

const campus = join(dirname(fileURLToPath(import.meta.url)), '../../client/public/campus');
const data = JSON.parse(readFileSync(join(campus, 'interiors.json'), 'utf8')) as InteriorsData;
const url = process.argv[2] ?? 'ws://127.0.0.1:8787/campus/ws';
type LevelReply = { t: 'level'; b: string | null; f: number; x: number; y: number };
const results = [];
for (const [id, plan] of Object.entries(data.buildings)) for (const d of plan.doors) {
  const ws = new WebSocket(url);
  const messages: LevelReply[] = [];
  let deliver: ((m: LevelReply) => void) | undefined;
  ws.on('message', (raw, binary) => {
    if (binary) return;
    const m = JSON.parse(String(raw));
    if (m.t !== 'level') return;
    if (deliver) { const done = deliver; deliver = undefined; done(m); } else messages.push(m);
  });
  const level = () => new Promise<LevelReply>((resolve, reject) => {
    const queued = messages.shift();
    if (queued) return resolve(queued);
    const timeout = setTimeout(() => { deliver = undefined; reject(new Error(`${id} ${d.name}: no server reply`)); }, 3000);
    deliver = m => { clearTimeout(timeout); resolve(m); };
  });
  const send = (m: unknown) => ws.send(JSON.stringify(m));
  // An impossible floor is rejected with the authoritative current level. This
  // confirms acceptance of the previous transition without changing position.
  const query = () => send({ t: 'level', b: id, f: -1, x: 0, y: 0 });
  try {
    await new Promise<void>((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    const reach = d.reach ?? 0;
    send({ t: 'hello', x: d.x + d.nx * (reach + 1.1), y: d.y + d.ny * (reach + 1.1) });
    const initial = await level();
    send({ t: 'level', b: id, f: 0, x: d.ix, y: d.iy });
    query();
    const entry = await level();
    const entered = entry.b === id && entry.f === 0 && Math.hypot(entry.x - d.ix, entry.y - d.iy) < 0.05;
    let exited = false;
    if (entered) {
      send({ t: 'level', b: null, f: 0, x: d.x + d.nx * (reach + 1.8), y: d.y + d.ny * (reach + 1.8) });
      query();
      const exit = await level();
      exited = exit.b === null;
    }
    results.push({ id, label: d.label, name: d.name, entered, exited, ...(entered ? {} : { initial, rejectedTo: entry }) });
  } finally { ws.close(); }
}
const summary = { total: results.length, entered: results.filter(r => r.entered).length, exited: results.filter(r => r.exited).length };
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ url, summary, results }, null, 2));
console.log(JSON.stringify({ ...summary, failures: results.filter(r => !r.entered || !r.exited) }, null, 2));
if (summary.entered !== summary.total || summary.exited !== summary.total) process.exitCode = 1;
