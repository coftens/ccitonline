/** Production loader with controlled Image callbacks and clock; no network/CDN is claimed. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.resolve(__dirname, '../src/art/farmAssets.ts'), 'utf8');
const compiled = ts.transpileModule(source.replaceAll('import.meta.env.BASE_URL', "'/campus-test/'"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
function harness() {
  let now = 0, nextId = 0;
  const timers = new Map(), requests = [], api = {};
  class Image {
    constructor() { this.onload = null; this.onerror = null; this.detached = false; }
    set src(url) { this.url = url; this.name = /\/([^/]+)\.png/.exec(url)[1]; requests.push(this); }
    removeAttribute(name) { assert.equal(name, 'src'); this.detached = true; }
    success() { this.onload?.(); }
    fail() { this.onerror?.(); }
  }
  const setTimeout = (fn, delay) => { const id = ++nextId; timers.set(id, { fn, at: now + delay }); return id; };
  const clearTimeout = id => timers.delete(id);
  vm.runInNewContext(compiled, { exports: api, Image, setTimeout, clearTimeout, Date: { now: () => now } });
  const advance = async ms => {
    const target = now + ms;
    while (true) {
      const next = [...timers].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      now = next[1].at; timers.delete(next[0]); next[1].fn(); await flush();
    }
    now = target; await flush();
  };
  const latest = name => requests.filter(r => r.name === name).at(-1);
  const succeedExcept = (...names) => { for (const image of requests.slice()) if (!names.includes(image.name)) image.success(); };
  return { api, timers, requests, advance, latest, succeedExcept };
}

const checks = [];
async function check(name, test) { await test(); checks.push(name); console.log('PASS ' + name); }
(async () => {
  await check('parallel callers share one complete batch; completed calls do not refetch', async () => {
    const h = harness(), first = h.api.loadFarmAssets(), second = h.api.loadFarmAssets();
    assert.equal(first, second); assert.equal(h.requests.length, h.api.FARM_ATLASES.length);
    for (const name of h.api.FARM_ATLASES) assert.equal(h.requests.filter(r => r.name === name).length, 1);
    h.succeedExcept(); await first; assert.equal(h.timers.size, 0);
    await h.api.loadFarmAssets(); assert.equal(h.requests.length, h.api.FARM_ATLASES.length);
    for (const name of h.api.FARM_ATLASES) assert.equal(h.api.farmAtlas(name), h.latest(name));
  });
  await check('first error retries only that image with a fresh URL and caches success', async () => {
    const h = harness(), ready = h.api.loadFarmAssets(), old = h.latest('tools');
    h.succeedExcept('tools'); old.fail(); await flush();
    const retry = h.latest('tools'); assert.notEqual(retry, old); assert(retry.url.startsWith(old.url + '?retry='));
    assert(old.detached); assert.equal(old.onload, null); assert.equal(old.onerror, null);
    retry.success(); await ready; assert.equal(h.requests.length, h.api.FARM_ATLASES.length + 1);
    assert.equal(h.api.farmAtlas('tools'), retry); assert.equal(h.timers.size, 0);
  });
  await check('second error rejects the whole batch; another call preserves successes and ongoing requests', async () => {
    const h = harness(), ready = h.api.loadFarmAssets(), failed = assert.rejects(ready, /tools/);
    h.succeedExcept('tools', 'crops'); const crop = h.latest('crops');
    h.latest('tools').fail(); await flush(); h.latest('tools').fail(); await failed;
    assert.equal(h.api.farmAtlas('tools'), null); assert.equal(h.requests.filter(r => r.name === 'tools').length, 2);
    const next = h.api.loadFarmAssets(); assert.equal(h.api.loadFarmAssets(), next);
    assert.equal(h.requests.filter(r => r.name === 'crops').length, 1);
    assert.equal(h.requests.filter(r => r.name === 'entrance').length, 1);
    crop.success(); h.latest('tools').success(); await next;
    assert.equal(h.timers.size, 0); assert.equal(h.api.farmAtlas('crops'), crop);
  });
  await check('12-second timeout retries once, then stops at 24 seconds and cleans every timer', async () => {
    const h = harness(), ready = h.api.loadFarmAssets(), failed = assert.rejects(ready, /超时.*tools/);
    h.succeedExcept('tools'); await h.advance(11999);
    assert.equal(h.requests.filter(r => r.name === 'tools').length, 1);
    await h.advance(1); assert.equal(h.requests.filter(r => r.name === 'tools').length, 2);
    await h.advance(12000); await failed;
    assert.equal(h.requests.filter(r => r.name === 'tools').length, 2); assert.equal(h.timers.size, 0);
    assert.equal(h.api.farmAtlas('tools'), null);
    assert(h.requests.filter(r => r.name === 'tools').every(r => r.detached && r.onload === null && r.onerror === null));
  });
  await check('late callbacks from a timed-out request cannot replace a fresh successful image', async () => {
    const h = harness(), ready = h.api.loadFarmAssets(), old = h.latest('tools'), lateLoad = old.onload, lateError = old.onerror;
    h.succeedExcept('tools'); await h.advance(12000);
    const retry = h.latest('tools'); retry.success(); await ready;
    lateLoad(); lateError(); await flush();
    assert.equal(h.api.farmAtlas('tools'), retry); assert.equal(h.timers.size, 0);
    assert.equal(h.requests.filter(r => r.name === 'tools').length, 2);
  });
  await check('late callbacks after permanent failure cannot fill missing assets or break explicit recovery', async () => {
    const h = harness(), ready = h.api.loadFarmAssets(), failed = assert.rejects(ready, /tools/);
    h.succeedExcept('tools'); h.latest('tools').fail(); await flush();
    const abandoned = h.latest('tools'), lateLoad = abandoned.onload;
    abandoned.fail(); await failed; lateLoad(); await flush(); assert.equal(h.api.farmAtlas('tools'), null);
    const retryBatch = h.api.loadFarmAssets(), current = h.latest('tools'); current.success(); await retryBatch;
    lateLoad(); await flush(); assert.equal(h.api.farmAtlas('tools'), current); assert.equal(h.timers.size, 0);
  });
  const out = path.resolve('output/farm-asset-loading'); fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ passed: true, checks,
    limits: ['Production TypeScript is transpiled with only BASE_URL replaced; Image and timers are deterministic fixtures.',
      'This proves retry/cache/callback behavior, not browser transport, actual download duration or a complete game boot.'] }, null, 2));
  console.log(`${checks.length} farm asset loading checks passed`);
})().catch(error => { console.error(error); process.exitCode = 1; });
