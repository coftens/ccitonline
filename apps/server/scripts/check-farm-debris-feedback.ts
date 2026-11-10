/** Exact confirmed debris drops; uses normal claim and naturally generated debris on an isolated save. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { FARM_AREA, FARM_DEBRIS, farmCellCenter, type FarmMsg, type FarmEffect } from '@cziu/shared';
import { Store } from '../src/store';
import { Game } from '../src/game';
import { Farming } from '../src/farming';
const out = resolve('output/farm-debris-feedback', randomUUID());
mkdirSync(out, { recursive: true });
const store = new Store(join(out, 'test.db')), db = store.db, meta = JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'), 'utf8')), game = new Game(db, meta, join(out, 'photos'));
let now = Date.now(), seq = 0;
const farm = new Farming(db, game, () => now), reg = store.register('debris_' + randomUUID().slice(0, 8), randomUUID(), '掉落验证', '');
assert(typeof reg !== 'string');
const acct = reg.account.id;
const act = (m: Record<string, unknown>, c: number, r: number) => { now += 1000; return farm.handle(acct, { t: 'farm', rid: 'debris_' + (++seq), ...m } as FarmMsg, { ...farmCellCenter(c, r), y: farmCellCenter(c, r).y + 1.5, b: null }, acct); };
try {
    assert(farm.handle(acct, { t: 'farm', op: 'claim', rid: 'claim' }, { ...FARM_AREA.gate, b: null }, null).changed);
    for (const kind of ['branch', 'stone'] as const) {
        const d = farm.view(acct, acct).debris!.find(d => d.kind === kind);
        assert(d);
        const def = FARM_DEBRIS[kind], before = Object.fromEntries(Object.keys(def.drops).map(item => [item, game.count(acct, item)]));
        const expectedDrops: NonNullable<FarmEffect['drops']> = Object.entries(def.drops).map(([item, count]) => ({ c: d.c, r: d.r, item, count }));
        for (let i = 1; i <= def.hp; i++) {
            const result = act({ op: 'act', tool: def.tool, c: d.c, r: d.r, dir: 3 }, d.c, d.r);
            assert(result.changed, result.toast);
            if (i < def.hp) {
                assert.equal(result.effect?.drops?.length ?? 0, 0);
                for (const item of Object.keys(def.drops))
                    assert.equal(game.count(acct, item), before[item]);
            }
            else {
                assert.deepEqual(result.effect?.drops, expectedDrops);
                for (const [item, count] of Object.entries(def.drops))
                    assert.equal(game.count(acct, item), before[item] + count);
            }
        }
        const countAfter = Object.fromEntries(Object.keys(def.drops).map(item => [item, game.count(acct, item)])), repeat = act({ op: 'act', tool: def.tool, c: d.c, r: d.r, dir: 3 }, d.c, d.r);
        assert(!repeat.changed);
        assert.equal(repeat.effect?.drops?.length ?? 0, 0);
        for (const item of Object.keys(def.drops))
            assert.equal(game.count(acct, item), countAfter[item]);
    }
    console.log('PASS: natural branch/stone emit exact drops only on confirmed break; no early/repeated grants');
}
finally {
    db.close();
}
