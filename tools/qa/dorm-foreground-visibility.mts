/** Inspect real scene occluders without overlaying pots or changing inventory. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import catalog from '../../packages/shared/src/dormGardenAnchorCatalog.json';
const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE!);
const out = resolve('output/dorm-foreground-visibility'); mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER, headless: true });
const reports: unknown[] = [], errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e: Error) => errors.push(e.message));
  await page.goto(process.env.GAME_BASE ?? 'http://127.0.0.1:5245/campus/'); await page.waitForFunction(() => (window as any).__cziu); await page.waitForTimeout(1200);
  for (const b of ['dorm_4', 'dorm_8']) {
    const row = catalog.find(row => row.b === b && row.f === 0 && row.room === 2)!;
    await page.evaluate(() => (window as any).__cziu.exit()); await page.waitForTimeout(650);
    await page.evaluate(b => (window as any).__cziu.enter(b), b); await page.waitForTimeout(650);
    await page.evaluate(center => (window as any).__cziu.hop(center.x, center.y), row.roomCenter); await page.waitForTimeout(700);
    assert.deepEqual(await page.evaluate(() => (window as any).__cziu.level()), { b, f: 0 });
    await page.evaluate(() => (window as any).__cziu.settle()); await page.waitForTimeout(500);
    for (const night of [false, true]) {
      await page.evaluate(night => (window as any).__cziu.time(night ? '21:30' : '11:30', .001), night); await page.waitForTimeout(500); await page.evaluate(() => (window as any).__cziu.settle()); await page.waitForTimeout(300);
      const report = await page.evaluate(row => ({ b: row.b, level: (window as any).__cziu.level(), anchors: row.anchors.map(a => ({anchor:a.anchor,under:(window as any).__cziu.under(a.x*16,a.y*16-8)})) }), row);
      if (process.env.QA_PHASE === 'after') for (const a of report.anchors) assert(a.under.filter((o:any)=>o.name.startsWith('bld:')).every((o:any)=>o.alpha===0), `${b}/${a.anchor}: exterior still covers desk`);
      reports.push({ ...report,night }); await page.screenshot({ path: join(out, `${b}-${process.env.QA_PHASE ?? 'before'}-${night?'night':'day'}.png`) });
      for(const width of [390,320]) {await page.setViewportSize({width,height:844});await page.waitForTimeout(250);await page.screenshot({path:join(out,`${b}-${process.env.QA_PHASE ?? 'before'}-${night?'night':'day'}-${width}.png`)});}
      await page.setViewportSize({width:1440,height:900});
    }
    if (process.env.QA_PHASE === 'after') {
      // Every formerly unavailable address: real scene pieces must clear the desk in all seven floors.
      const rows = catalog.filter(r=>r.b===b&&r.anchors[0].y>r.roomCenter.y);
      let f=0;
      for (const r of rows) {
        while(f<r.f) {await page.evaluate(()=> (window as any).__cziu.stairs('up'));await page.waitForTimeout(100);await page.evaluate(()=> (window as any).__cziu.climbWalk(true));await page.waitForTimeout(300);f++;}
        assert.deepEqual(await page.evaluate(()=>(window as any).__cziu.level()),{b,f:r.f});
        await page.evaluate(center=>(window as any).__cziu.hop(center.x,center.y),r.roomCenter);await page.waitForTimeout(60);await page.evaluate(()=>(window as any).__cziu.settle());await page.waitForTimeout(180);
        const blockers=await page.evaluate(r=>r.anchors.flatMap(a=>[0,8,18].flatMap(lift=>(window as any).__cziu.under(a.x*16,a.y*16-lift).filter((o:any)=>o.name.startsWith('bld:')&&o.alpha>.03))),r);
        assert.deepEqual(blockers,[],`${b}/${r.f}/${r.room}`);
      }
      assert.deepEqual(await page.evaluate(()=>(window as any).__cziu.level()),{b,f:6});reports.push({b,formerlyUnavailable:rows.length,allSevenFloorsClear:true});
      while(f>0) {await page.evaluate(()=>(window as any).__cziu.stairs('down'));await page.waitForTimeout(100);await page.evaluate(()=>(window as any).__cziu.climbWalk(false));await page.waitForTimeout(300);f--;}
      await page.evaluate(()=>(window as any).__cziu.exit());await page.waitForTimeout(650);assert.equal(await page.evaluate(()=>(window as any).__cziu.level()),null);
      await page.evaluate(center=>(window as any).__cziu.look(center.x,center.y+7),row.roomCenter);await page.waitForTimeout(500);await page.evaluate(()=>(window as any).__cziu.settle());await page.waitForTimeout(400);
      const restored=await page.evaluate(row=>row.anchors.flatMap(a=>(window as any).__cziu.under(a.x*16,a.y*16-8).filter((o:any)=>o.tex?.startsWith('b_b22_')||o.tex?.startsWith('b_south_shops_')||o.tex?.startsWith('b_fence68_')||o.tex?.startsWith('b_fence78_'))),row);
      assert(restored.length&&restored.every((o:any)=>o.alpha===1),`${b}: exterior restoration`);reports.push({b,restored});await page.screenshot({path:join(out,`${b}-exterior-restored.png`)});
      await page.evaluate(()=>(window as any).__cziu.look(null));
    }
  }
  if(process.env.QA_PHASE==='after') {await page.evaluate(()=>{const h=(window as any).__cziu;h.time('11:30',.001);h.teleport(558,622);});await page.waitForTimeout(600);await page.evaluate(()=>(window as any).__cziu.settle());await page.waitForTimeout(300);const start=await page.evaluate(()=>(window as any).__cziu.state());await page.evaluate(()=>(window as any).__cziu.input(0,1));await page.waitForTimeout(600);await page.evaluate(()=>(window as any).__cziu.input(0,0));const finish=await page.evaluate(()=>(window as any).__cziu.state());assert(Math.hypot(finish.x-start.x,finish.y-start.y)>1);reports.push({gateMovement:{start,finish}});await page.screenshot({path:join(out,'south-gate-road-restored.png')});}
  assert.deepEqual(errors,[]);writeFileSync(join(out, `report-${process.env.QA_PHASE ?? 'before'}.json`), JSON.stringify({reports,errors,limitations:['Real scene renderer and debug positioning; no private pot inventory or physical phone.']},null,2)); console.log(`${reports.length} scene checks completed with ${errors.length} page errors`);
} finally { await browser.close(); }
