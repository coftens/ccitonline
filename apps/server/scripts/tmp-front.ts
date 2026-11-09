/** temp: fine map of the front of 501 (0.2 m): open cells, which ones can route to the lectern */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Interiors, WonderBlocker, floorRoute, type InteriorsData } from '@cziu/shared';

const HERE = dirname(fileURLToPath(import.meta.url));
const ints = new Interiors(JSON.parse(readFileSync(join(HERE, '../../client/public/campus/interiors.json'), 'utf8')) as InteriorsData);
const ib = ints.get('jxl_a')!, fl = ib.floor(4);
const bl = new WonderBlocker(fl, ib, new Set());
const lect = { x: 695.8125, y: 176.5625 };
const [x0, x1, y0, y1] = [690, 702, 172, 184];
for (let y = y0; y <= y1; y += 0.4) {
  let row = '';
  for (let x = x0; x <= x1; x += 0.4) {
    if (bl.circleBlocked(x, y, 0.3)) { row += fl.open(x, y) ? '+' : '#'; continue; }
    const p = floorRoute(bl, { x, y }, [lect], 2.4);
    row += p ? '.' : 'X';
  }
  console.log(y.toFixed(1).padStart(6), row);
}
console.log('x from', x0, 'step 0.4; # wall/furniture, + open but too tight for r 0.3, . free and routes to the lectern, X free but stuck');
for (const t of ['seats', 'lectern', 'desk', 'chair', 'platform']) console.log(t, fl.items.filter((i) => i.t === t && Math.abs(i.x - 696) < 8 && Math.abs(i.y - 178) < 8).map((i) => `${i.x.toFixed(1)},${i.y.toFixed(1)}`).join(' '));
for (const p of [{ x: 695.6, y: 179.7 }, { x: 695.4, y: 179.9 }]) console.log(p, 'nearestFree', fl.nearestFree(p.x, p.y, 0.3, 3), 'route', !!floorRoute(bl, p, [lect], 2.4));
