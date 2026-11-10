/** One real new-player route. No inventory/world fixtures: read-only planning, real keys/canvas, production WS. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { World, Navigator, campusTree, farmSceneRoute, farmCellCenter, farmWorksClearing, farmProcurementClearing, installFarmWorks, installFarmProcurement, installFarmSharing, type FarmView } from '@cziu/shared';
import { PLANT_BY_ID } from '../../apps/client/src/art/plants';
assert(process.env.PW_CORE && process.env.BROWSER, 'PW_CORE and BROWSER are required');
const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE), out = resolve('output/playwright/farm-starter-material-route', new Date().toISOString().replace(/[:.]/g, '-'));
mkdirSync(out, { recursive: true });
const children: ChildProcess[] = [], sent: any[] = [], received: any[] = [], steps: any[] = [], errors: string[] = [], feedback: any[] = [];
let browser: any, page: any, db: DatabaseSync | undefined, acct = 0, started = 0, serverLog = '', distanceWalked = 0, lastPos: {
    x: number;
    y: number;
} | null = null;
const pause = (ms: number) => new Promise<void>(yes => setTimeout(yes, ms));
const until = async (label: string, test: () => unknown, timeout = 18000) => { const end = Date.now() + timeout; while (!await test()) {
    assert(Date.now() < end, 'timeout ' + label);
    await pause(30);
} };
const freePort = () => new Promise<number>((yes, no) => { const s = createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const a = s.address(); assert(a && typeof a !== 'string'); s.close(() => yes(a.port)); }); });
const bag = () => JSON.parse(String(db!.prepare('select bag from accounts where id=?').get(acct)!.bag));
const reportProgress = (kind: string, extra: unknown = {}) => { const entry = { kind, at: new Date().toISOString(), elapsedMs: started ? Date.now() - started : 0, bag: acct && db ? bag() : null, ...extra as object }; steps.push(entry); writeFileSync(join(out, 'progress.json'), JSON.stringify({ out, started: started ? new Date(started).toISOString() : null, elapsedMs: started ? Date.now() - started : 0, steps }, null, 2)); console.log(JSON.stringify(entry)); };
const pos = async () => { const p = await page.evaluate(() => (window as any).__cziu.state()); if (lastPos) {
    const d = Math.hypot(p.x - lastPos.x, p.y - lastPos.y);
    if (d < 8)
        distanceWalked += d;
} lastPos = p; return p; };
const held = new Set<string>();
const keys = async (wanted: string[]) => { for (const k of held)
    if (!wanted.includes(k)) {
        await page.keyboard.up(k);
        held.delete(k);
    } for (const k of wanted)
    if (!held.has(k)) {
        await page.keyboard.down(k);
        held.add(k);
    } };
const walk = async (points: [
    number,
    number
][], allowExit = false) => {
    // Use the game's ordinary click-to-walk, so route following is not approximated by eight keyboard directions.
    const selected = page.locator('.farm-hotbar-slot[aria-pressed="true"]');
    if (await selected.count())
        await selected.click();
    try {
        await keys(['Shift']);
        const [x, y] = points.at(-1)!, end = Date.now() + 120000;
        for (;;) {
            const view = await page.evaluate(() => (window as any).__cziu.farming().view) as FarmView | null;
            if (allowExit && !view) return;
            assert(view, 'farm scene remains active while walking');
            const p = await pos();
            if (Math.hypot(x - p.x, y - p.y) < .7) break;
            assert(Date.now() < end, 'walk duration');
            // Re-plan from the observed position: skipping a corner with a loose tolerance cuts into debris.
            const route = farmSceneRoute(view, p, { x, y });
            assert(route, 'farm destination remains walkable');
            let budget = 5, target = { x: p.x, y: p.y };
            for (let i = 1; i < route.length; i++) {
                const [tx, ty] = route[i], dx = tx - target.x, dy = ty - target.y, d = Math.hypot(dx, dy);
                if (d <= budget) { target = { x: tx, y: ty }; budget -= d; }
                else { target = { x: target.x + dx / d * budget, y: target.y + dy / d * budget }; break; }
            }
            const screen = await page.evaluate(({ x, y }: any) => (window as any).__cziu.resourceScreen(x, y), target);
            await tap(screen);
            await until(`canvas walking to ${target.x},${target.y}`, async () => { const q = await pos(); return Math.hypot(q.x - target.x, q.y - target.y) < .7 || allowExit && !await page.evaluate(() => (window as any).__cziu.farming().view); }, 10000);
        }
    }
    finally {
        await keys([]);
    }
    await pause(100);
};
const length = (route: [
    number,
    number
][]) => route.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - route[i][0], p[1] - route[i][1]), 0);
const walkCampus = async (points: [
    number,
    number
][]) => {
    // Campus ground taps can open nearby building cards. Follow the open pedestrian route with ordinary keys.
    try {
        for (const [x, y] of points.slice(1)) {
            const end = Date.now() + 20000;
            for (;;) {
                const p = await pos(), dx = x - p.x, dy = y - p.y;
                if (Math.hypot(dx, dy) < .75)
                    break;
                assert(Date.now() < end, `campus walking to ${x},${y}`);
                const move = ['Shift'];
                if (Math.abs(dx) > .3)
                    move.push(dx > 0 ? 'd' : 'a');
                if (Math.abs(dy) > .3)
                    move.push(dy > 0 ? 's' : 'w');
                await keys(move);
                await pause(35);
            }
            await keys([]);
        }
    }
    finally {
        await keys([]);
    }
    await pause(120);
};
const tap = async (p: {
    x: number;
    y: number;
}) => { await page.mouse.move(p.x, p.y); await page.mouse.down(); await pause(90); await page.mouse.up(); };
try {
    const port = await freePort(), vitePort = await freePort();
    const server = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], { cwd: resolve('.'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), BIND_HOST: '127.0.0.1', DB_FILE: join(out, 'test.db'), LOG_DIR: join(out, 'logs'), PHOTO_DIR: join(out, 'photos'), BAND_MUSIC_DIR: join(out, 'music'), STUDENT_ROSTER_FILE: join(out, 'absent-roster.json'), ADMIN_TOKEN: randomUUID() } });
    children.push(server);
    server.stdout!.on('data', d => serverLog += String(d));
    server.stderr!.on('data', d => serverLog += String(d));
    await until('server', () => serverLog.includes('[server] '));
    const vite = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(vitePort)], { cwd: resolve('apps/client'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GAME_PORT: String(port) } });
    children.push(vite);
    let viteLog = '';
    vite.stdout!.on('data', d => viteLog += String(d));
    vite.stderr!.on('data', d => viteLog += String(d));
    await until('vite', () => viteLog.includes('Local:'));
    browser = await chromium.launch({ executablePath: process.env.BROWSER, headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const response = await context.request.post(`http://127.0.0.1:${vitePort}/campus/api/register`, { data: { user: 'materials_' + randomUUID().slice(0, 8), pass: randomUUID(), name: '新手采材实测', gender: 'undisclosed' } });
    assert(response.ok());
    const { token } = await response.json();
    await context.addInitScript((token: string) => localStorage.setItem('cziu.token', token), token);
    page = await context.newPage();
    page.on('pageerror', (e: Error) => errors.push(String(e)));
    page.on('websocket', (ws: any) => { ws.on('framesent', ({ payload }: any) => { if (typeof payload !== 'string')
        return; try {
        const m = JSON.parse(payload);
        if (['farm', 'forestry', 'tp'].includes(m.t))
            sent.push({ ...m, at: Date.now() });
    }
    catch { } }); ws.on('framereceived', ({ payload }: any) => { if (typeof payload !== 'string')
        return; try {
        const m = JSON.parse(payload);
        if (m.t === 'forestry' && (m.effect || !m.accepted))
            received.push({ ...m, at: Date.now() });
        if (m.t === 'farm' && m.effect)
            received.push({ t: m.t, effect: m.effect, at: Date.now() });
    }
    catch { } }); });
    await page.goto(`http://127.0.0.1:${vitePort}/campus/`);
    await page.waitForFunction(() => (window as any).__cziu?.self()?.acct);
    acct = await page.evaluate(() => (window as any).__cziu.self().acct);
    db = new DatabaseSync(join(out, 'test.db'), { readOnly: true });
    // The sole pre-measurement relocation allowed: arrive at the farming entrance, then real claim UI.
    await page.evaluate(() => (window as any).__cziu.teleport(231, 212));
    await pause(600);
    await page.keyboard.press('e');
    await page.getByRole('button', { name: '领取农具与种子', exact: true }).click();
    await page.getByRole('dialog', { name: '新手园艺礼包' }).waitFor();
    const initial = bag();
    assert(!initial.farm_wood && !initial.farm_stone);
    started = Date.now();
    lastPos = null;
    reportProgress('start-at-entrance', { account: acct, position: await pos() });
    await page.getByRole('button', { name: '开始耕种', exact: true }).click();
    await page.waitForFunction(() => (window as any).__cziu.farming().view?.mine);
    await pause(350);
    await page.screenshot({ path: join(out, '00-start.png') });
    while ((bag().farm_wood ?? 0) < 39 || (bag().farm_stone ?? 0) < 30) {
        const view = await page.evaluate(() => (window as any).__cziu.farming().view) as FarmView, at = await pos(), stock = bag();
        const candidates = (view.debris ?? []).filter(d => d.kind === 'branch' && (stock.farm_wood ?? 0) < 39 || d.kind === 'stone' && (stock.farm_stone ?? 0) < 30).sort((a, b) => { const x = farmCellCenter(a.c, a.r), y = farmCellCenter(b.c, b.r); return Math.hypot(x.x - at.x, x.y - at.y) - Math.hypot(y.x - at.x, y.y - at.y); }).slice(0, 8);
        let best: {
            debris: typeof candidates[number];
            route: [
                number,
                number
            ][];
            length: number;
        } | null = null;
        for (const debris of candidates) {
            const c = farmCellCenter(debris.c, debris.r);
            for (const [dx, dy] of [[0, 1.6], [-1.6, 0], [1.6, 0], [0, -1.6]]) {
                const route = farmSceneRoute(view, at, { x: c.x + dx, y: c.y + dy });
                if (route) {
                    const len = length(route);
                    if (!best || len < best.length)
                        best = { debris, route, length: len };
                }
            }
        }
        assert(best, 'no accessible starter debris');
        await walk(best.route);
        const d = best.debris, tool = d.kind === 'branch' ? 'axe' : 'pickaxe', slot = page.locator(`.farm-hotbar-slot[data-item="farm_tool_${tool}"]`);
        if (await slot.getAttribute('aria-pressed') !== 'true')
            await slot.click();
        let hits = 0;
        while (true) {
            const current = await page.evaluate(([c, r]: number[]) => (window as any).__cziu.farming().view.debris.find((d: any) => d.c === c && d.r === r), [d.c, d.r]);
            if (!current)
                break;
            const before = received.length, screen = await page.evaluate(([c, r]: number[]) => (window as any).__cziu.farmScreen(c, r), [d.c, d.r]);
            await tap(screen);
            hits++;
            await until('debris confirmed', () => received.slice(before).some(m => m.t === 'farm' && m.effect.tool === tool));
            const probe = await page.evaluate(() => ({ pose: (window as any).__cziu.farmFeedback(), render: (window as any).__cziu.farming().render }));
            if (steps.filter(s => s.kind === 'debris').length < 2) {
                feedback.push({ kind: 'debris', at: Date.now(), tool, probe });
                if (received.slice(before).some(m => m.effect?.drops?.length)) {
                    await pause(210);
                    const impact = await page.evaluate(() => (window as any).__cziu.farming().render);
                    assert(impact.flying > 0, 'confirmed broken debris must show material pickup');
                    feedback.push({ kind: 'debris-drops', at: Date.now(), tool, render: impact });
                    await page.screenshot({ path: join(out, `01-${tool}-drops.png`) });
                }
            }
            await pause(610);
            assert(hits <= 5, 'unexpected basic-tool action count');
        }
        reportProgress('debris', { cell: [d.c, d.r], debris: d.kind, hits, position: await pos() });
    }
    const fieldEnd = Date.now(), view = await page.evaluate(() => (window as any).__cziu.farming().view), at = await pos(), exit = farmSceneRoute(view, at, { x: 231, y: 211.5 });
    assert(exit);
    await walk(exit, true);
    if (await page.evaluate(() => (window as any).__cziu.farming().view))
        await page.keyboard.press('e');
    await page.waitForFunction(() => !(window as any).__cziu.farming().view);
    reportProgress('field-complete', { fieldElapsedMs: fieldEnd - started, position: await pos() });
    // Read shipped map/plant collision only to choose a real walkable tree route. No generated rewards or local map edits.
    const plants = JSON.parse(readFileSync(resolve('apps/client/public/campus/plants.json'), 'utf8')).plants, meta = JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'), 'utf8')), world = new World(meta, new Uint8Array(inflateSync(readFileSync(resolve('apps/client/public/campus/campus.bin')))));
    for (const p of plants) {
        const d = PLANT_BY_ID[p.t];
        if (d && !farmWorksClearing(p.x, p.y) && !farmProcurementClearing(p.x, p.y))
            world.blockRect(p.x - d.solid.w / 2, p.y - d.solid.h, p.x + d.solid.w / 2, p.y);
    }
    installFarmWorks(world);
    installFarmProcurement(world);
    installFarmSharing(world);
    const nav = new Navigator(world), from = await pos();
    const trees = plants.map(campusTree).filter(Boolean).sort((a: any, b: any) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y)).slice(0, 24);
    let treeChoice: any = null;
    for (const tree of trees)
        for (const [dx, dy] of [[0, 1.8], [-1.8, 0], [1.8, 0], [0, -1.8]]) {
            const target = { x: tree.x + dx, y: tree.y + dy };
            if (world.circleBlocked(target.x, target.y, .4))
                continue;
            const route = nav.route(from.x, from.y, target.x, target.y);
            if (route) {
                const end = route.at(-1)!;
                if (Math.hypot(end[0] - tree.x, end[1] - tree.y) > 2.5)
                    continue;
                const len = length(route);
                if (!treeChoice || len < treeChoice.length)
                    treeChoice = { tree, route, length: len };
            }
        }
    assert(treeChoice, 'no campus tree route');
    reportProgress('campus-tree-route', { tree: treeChoice.tree, route: treeChoice.route });
    await walkCampus(treeChoice.route);
    const tree = treeChoice.tree, beforeTree = await page.evaluate((id: string) => (window as any).__cziu.forestryTree(id), tree.id);
    assert(beforeTree);
    await pause(250);
    const screen = await page.evaluate(({ x, y }: any) => (window as any).__cziu.forestryScreen(x, y), tree);
    await tap(screen);
    const seen = new Set<string>(), captures = new Set<string>(), untilTree = Date.now() + 15000;
    while (Date.now() < untilTree) {
        const f = await page.evaluate((id: string) => ({ forestry: (window as any).__cziu.forestry(), tree: (window as any).__cziu.forestryTree(id), hotbar: document.querySelector('.farm-hud')?.getBoundingClientRect().height ?? 0 }), tree.id);
        if (f.forestry.render.axeVisible)
            seen.add('axe');
        if (f.tree?.hitActive)
            seen.add('tree-rebound');
        for (const drop of f.forestry.render.drops)
            seen.add(drop.phase);
        if (f.forestry.render.pickupVisible)
            seen.add('pickup-notice');
        feedback.push({ kind: 'tree', at: Date.now(), ...f });
        const capture = f.forestry.render.drops[0]?.phase ?? (f.tree?.hitActive ? 'tree-rebound' : null);
        if (capture && !captures.has(capture)) {
            captures.add(capture);
            await page.screenshot({ path: join(out, `03-${capture}.png`) });
        }
        if ((bag().farm_wood ?? 0) >= 40 && seen.has('pickup-notice') && !f.forestry.render.drops.length)
            break;
        await pause(35);
    }
    assert((bag().farm_wood ?? 0) >= 40 && (bag().farm_stone ?? 0) >= 30, 'resource target');
    const ended = Date.now(), final = bag();
    assert(seen.has('axe') && seen.has('tree-rebound') && seen.has('fall') && seen.has('land') && seen.has('pickup') && seen.has('pickup-notice'), 'complete tree animation phases');
    assert(feedback.filter(f => f.kind === 'tree').every(f => f.hotbar === 0));
    const afterTree = await page.evaluate((id: string) => (window as any).__cziu.forestryTree(id), tree.id);
    assert.deepEqual(afterTree.collision, beforeTree.collision);
    assert.equal(afterTree.treeCount, beforeTree.treeCount);
    assert(!sent.some(m => m.t === 'tp' && m.at > started));
    assert.deepEqual(errors, []);
    await page.screenshot({ path: join(out, '04-materials-complete.png') });
    reportProgress('complete', { ended: new Date(ended).toISOString(), elapsedMs: ended - started, distanceWalked, phases: [...seen] });
    writeFileSync(join(out, 'report.json'), JSON.stringify({ passed: true, start: new Date(started).toISOString(), end: new Date(ended).toISOString(), elapsedMs: ended - started, fieldElapsedMs: fieldEnd - started, distanceWalked, initial, final, actions: { farm: sent.filter(m => m.t === 'farm' && m.op === 'act').length, publicChops: sent.filter(m => m.t === 'forestry' && m.op === 'chop').length }, steps, feedback, requests: sent.filter(m => m.t !== 'tp' || m.at > started), replies: received, limitations: ['Single fresh account; read-only route planning; canvas walking in field, direction keys on campus and real tool clicks; no inventory or map fixtures.', 'Timer starts at entrance after normal tool claim and includes entering the field, UI, polling and captures; not a blind first-time player usability time.', 'One desktop browser, no full appearance matrix or physical phone test.'] }, null, 2));
    console.log(JSON.stringify({ passed: true, out, seconds: (ended - started) / 1000, wood: final.farm_wood, stone: final.farm_stone }));
}
catch (error) {
    const state = page ? await page.evaluate(() => ({ position: (window as any).__cziu?.state(), farming: (window as any).__cziu?.farming(), forestry: (window as any).__cziu?.forestry() })).catch(() => null) : null;
    reportProgress('failure', { error: String(error), position: state?.position });
    if (page)
        await page.screenshot({ path: join(out, 'failure.png') }).catch(() => { });
    writeFileSync(join(out, 'failure.json'), JSON.stringify({ error: String(error), state, errors, steps, requests: sent, replies: received, feedback, server: serverLog.slice(-1200) }, null, 2));
    throw error;
}
finally {
    if (browser)
        await browser.close();
    for (const child of children) {
        child.kill();
        await new Promise<void>(yes => { if (child.exitCode !== null || child.signalCode !== null)
            yes();
        else
            child.once('exit', () => yes()); });
    }
    db?.close();
}
