/** Strict-TLS production smoke: isolated anonymous browser, no account/DB/API writes or teleport. */
// LIVE_ROUTE_BASELINE_ONLY=1 omits fault injection; do not combine it with LIVE_START_ROUTE=domestic.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { BIN_MOVE, BIN_SNAP } from '@cziu/shared';

const PUBLIC_ORIGINS = new Set(['https://47.100.217.181', 'https://jp.czcit.online:9443', 'https://czcit.online']);
const DOMESTIC = 'https://47.100.217.181', RELEASE = process.env.LIVE_ROUTE_RELEASE ?? 'r52';
const baselineOnly = process.env.LIVE_ROUTE_BASELINE_ONLY === '1';
assert(/^r[1-9][0-9]{0,7}$/.test(RELEASE), 'LIVE_ROUTE_RELEASE must be a simple release version');
const out = resolve('output/playwright/smart-route-live', new Date().toISOString().replace(/[:.]/g, '-'));
mkdirSync(out, { recursive: true });
type Link = {
  url: string; role: 'probe' | 'game' | null; anonymousHello: boolean | null;
  welcomes: number; ghostWelcome: boolean | null; latencySent: number; latencyForwarded: number;
  lastReplyAt: number; binaryMove: number; movingFrames: number; binarySnapshot: number;
  droppedDown: number; droppedSnapshot: number; suppressedMutation: number;
  delayedProbeReplies: number; silent: boolean; armSilence: boolean; pending: Set<number>;
};
type Observation = {
  name: string; pageErrors: number; blockedClientErrors: number; blockedApiWrites: number;
  blockedStatic: number; blockedUnknown: number; relayErrors: number; authenticatedFrame: boolean;
  staticResponses: { origin: string; path: string; status: number }[]; links: Link[];
};
const observations: Observation[] = [], checks: { name: string; passed: boolean; details: unknown }[] = [];
let browser: any, context: any, page: any, stage = 'validation';
let disposed = false, proxyEnabled = false, publicEntry = '', domesticStart = false, contextGeneration = 0;
const delayedRelays = new Set<ReturnType<typeof setTimeout>>();
const probeDelayInjection = () => domesticStart ? {
  japanMs: 600, cdnMs: 1000, scope: 'Real probe latency replies only; game/welcome/binary messages are not delayed.',
} : null;
const pause = (ms: number) => new Promise<void>(yes => setTimeout(yes, ms));
const until = async (label: string, test: () => unknown, timeout = 45000) => {
  const deadline = Date.now() + timeout;
  while (!await test()) { assert(Date.now() < deadline, 'timeout: ' + label); await pause(100); }
};
const safeLinks = (links: Link[]) => links.map(({ pending: _pending, armSilence: _arm, silent: _silent, ...link }) => link);
const faultInjectionPerformed = () => observations.some(item => item.blockedStatic > 0
  || item.links.some(link => link.droppedDown > 0 || link.delayedProbeReplies > 0));
const minimalState = () => page.evaluate(() => {
  const app = (window as any).__cziu, route = app?.netRoutes?.();
  const assets = (window as any).__CAMPUS_STATIC_DIAGNOSTICS__?.(), delay = app?.netDiagnostics?.();
  const net = app?.net?.(), now = performance.now();
  return {
    ready: !!app && !document.getElementById('loading'),
    net: net ? { status: net.status, line: net.line, latency: delay ? {
      rttMs: delay.rttMs, jitterMs: delay.jitterMs, loopLagMs: delay.loopLagMs, tickMs: delay.tickMs,
    } : null } : null,
    renderer: document.querySelector<HTMLCanvasElement>('#game canvas')?.dataset.renderer ?? null,
    realtime: route ? { currentId: route.currentId, probing: route.probing,
      candidates: route.candidates.map((candidate: any) => ({ id: candidate.id, sampleCount: candidate.sampleCount,
        rttMs: candidate.rttMs, jitterMs: candidate.jitterMs,
        unavailableMs: Math.max(0, candidate.cooldownUntil - now), lastFailure: candidate.lastFailure })) } : null,
    static: assets ? { release: assets.release, lastBase: assets.lastBase, nodes: assets.nodes.map((node: any) => ({
      base: node.base, failures: node.failures, unavailableMs: node.unavailableMs,
      sampleCount: node.samples.length, scoreMs: node.scoreMs })) } : null,
  };
});
const screenshot = async (name: string, state: unknown) => {
  // A diagnostic-only crop avoids persisting nearby players' names or production chat/roster.
  await page.evaluate(({ state, release }: any) => {
    let element = document.getElementById('live-smoke-evidence');
    if (!element) { element = document.createElement('pre'); element.id = 'live-smoke-evidence'; document.body.append(element); }
    element.style.cssText = 'position:fixed;top:12px;left:12px;z-index:2147483647;background:#fff3d7;color:#3e2512;border:2px solid #6f4320;padding:12px;max-width:400px;white-space:pre-wrap;font:14px monospace;pointer-events:none';
    element.textContent = '匿名线上冒烟（实际只读诊断）\n' + JSON.stringify({ release, ready: state.ready,
      status: state.net?.status, line: state.net?.line, route: state.realtime?.currentId,
      staticBase: state.static?.lastBase, renderer: state.renderer }, null, 2);
  }, { state, release: RELEASE });
  await page.locator('#live-smoke-evidence').screenshot({ path: join(out, name + '.png') });
};
const check = (name: string, details: unknown) => {
  checks.push({ name, passed: true, details }); console.log('PASS ' + name);
};
const realGameLink = (observation: Observation, url: string) => observation.links.findLast(link =>
  link.url === url && link.role === 'game' && link.welcomes > 0);
const open = async (entry: URL, name: string, blockDomestic = false) => {
  const generation = ++contextGeneration;
  for (const timer of delayedRelays) clearTimeout(timer);
  delayedRelays.clear();
  disposed = true; await context?.close(); disposed = false;
  context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1,
    ignoreHTTPSErrors: false, serviceWorkers: 'block' });
  const observation: Observation = { name, pageErrors: 0, blockedClientErrors: 0, blockedApiWrites: 0,
    blockedStatic: 0, blockedUnknown: 0, relayErrors: 0, authenticatedFrame: false, staticResponses: [], links: [] };
  observations.push(observation);
  await context.route('**/*', async (route: any) => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname === '/campus/api/client-error') { observation.blockedClientErrors++; return route.abort('blockedbyclient'); }
    if (url.pathname.startsWith('/campus/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      observation.blockedApiWrites++; return route.abort('blockedbyclient');
    }
    if (url.protocol === 'https:' && !PUBLIC_ORIGINS.has(url.origin) || /\/campus\/(admin|api\/me)(\/|$)/.test(url.pathname)) {
      observation.blockedUnknown++; return route.abort('blockedbyclient');
    }
    if (blockDomestic && url.origin === DOMESTIC && url.pathname.startsWith('/releases/' + RELEASE + '/')) {
      observation.blockedStatic++; return route.abort('failed');
    }
    return route.continue();
  });
  page = await context.newPage();
  page.on('pageerror', () => observation.pageErrors++);
  page.on('response', (response: any) => {
    const url = new URL(response.url());
    if (PUBLIC_ORIGINS.has(url.origin) && url.pathname.startsWith('/releases/'))
      observation.staticResponses.push({ origin: url.origin, path: url.pathname, status: response.status() });
  });
  // PW 1.62.1: connectToServer uses the real browser connection. Setting onMessage on each side
  // disables automatic forwarding, so both directions explicitly forward the original string/Buffer.
  await page.routeWebSocket((url: URL) => url.protocol === 'wss:' && url.pathname === '/campus/ws'
    && PUBLIC_ORIGINS.has(url.origin.replace(/^wss:/, 'https:')), (socket: any) => {
    const server = socket.connectToServer();
    const link: Link = { url: socket.url(), role: null, anonymousHello: null, welcomes: 0, ghostWelcome: null,
      latencySent: 0, latencyForwarded: 0, lastReplyAt: 0, binaryMove: 0, movingFrames: 0, binarySnapshot: 0,
      droppedDown: 0, droppedSnapshot: 0, suppressedMutation: 0, delayedProbeReplies: 0,
      silent: false, armSilence: false, pending: new Set() };
    observation.links.push(link);
    const relay = (target: any, message: string | Buffer) => {
      if (disposed || generation !== contextGeneration) return false;
      try { target.send(message); return true; } catch { observation.relayErrors++; return false; }
    };
    socket.onMessage((message: string | Buffer) => {
      if (Buffer.isBuffer(message)) {
        if (message.byteLength < 6 || message[0] !== BIN_MOVE) { link.suppressedMutation++; return; }
        link.binaryMove++; if (message[5] & 4) link.movingFrames++;
      } else {
        let value: any; try { value = JSON.parse(message); } catch { link.suppressedMutation++; return; }
        if (value.t === 'hello') {
          link.anonymousHello = !value.token;
          link.role = Object.keys(value).length === 1 ? 'probe' : 'game';
          if (value.token || value.farm !== undefined) { observation.authenticatedFrame = true; return; }
        } else if (value.t === 'latency' && Number.isSafeInteger(value.seq)) {
          link.latencySent++; link.pending.add(value.seq);
          if (link.pending.size > 64) link.pending.delete(link.pending.values().next().value!);
        } else if (value.t !== 'look') {
          // Prevent even automatic page teleport/inventory/game mutations from reaching production.
          link.suppressedMutation++; return;
        }
      }
      relay(server, message);
    });
    server.onMessage((message: string | Buffer) => {
      if (link.silent) { link.droppedDown++; if (Buffer.isBuffer(message) && message[0] === BIN_SNAP) link.droppedSnapshot++; return; }
      let validReply = false;
      if (Buffer.isBuffer(message)) {
        if (message.byteLength >= 7 && message[0] === BIN_SNAP) link.binarySnapshot++;
      } else {
        let value: any; try { value = JSON.parse(message); } catch { /* original unknown text is still forwarded */ }
        if (value?.t === 'welcome') {
          if (value.me?.acct != null) { observation.authenticatedFrame = true; return; }
          link.welcomes++; link.ghostWelcome = value.ghost === true;
        }
        if (value?.t === 'latency' && Number.isSafeInteger(value.seq) && link.pending.has(value.seq)
          && [value.loopLagMs, value.tickMs, value.driverAgeMs ?? 0].every(Number.isFinite)) {
          link.pending.delete(value.seq); validReply = true;
        }
      }
      const forward = () => {
        if (!relay(socket, message) || !validReply) return;
        link.latencyForwarded++; link.lastReplyAt = Date.now();
        if (link.armSilence && link.role === 'game') { link.armSilence = false; link.silent = true; }
      };
      const delayMs = domesticStart && validReply && link.role === 'probe'
        ? link.url === 'wss://jp.czcit.online:9443/campus/ws' ? 600
          : link.url === 'wss://czcit.online/campus/ws' ? 1000 : 0 : 0;
      if (delayMs) {
        link.delayedProbeReplies++;
        const timer = setTimeout(() => { delayedRelays.delete(timer); forward(); }, delayMs);
        delayedRelays.add(timer);
      } else forward();
    });
    // Leave close/error forwarding to PW defaults: no synthetic server-close is injected.
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable'); await cdp.send('Network.clearBrowserCache');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.goto(entry.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await until('live anonymous game ready and online', async () => {
    assert(!observation.authenticatedFrame, 'unexpected authenticated protocol frame');
    const current = await minimalState(); return current.ready && current.net?.status === 'online';
  }, 60000);
  const config = await page.evaluate(() => {
    const value = (window as any).__CAMPUS_ROUTES__, entry = (window as any).__CAMPUS_ENTRY__;
    return { release: value?.release, assets: value?.assets, realtime: value?.realtime, entry };
  });
  assert.equal(config.release, RELEASE, 'entry must expose the requested release configuration');
  assert(Array.isArray(config.realtime) && config.realtime.every((candidate: any) => {
    const url = new URL(candidate.url); return url.protocol === 'wss:' && url.pathname === '/campus/ws'
      && PUBLIC_ORIGINS.has(url.origin.replace(/^wss:/, 'https:')) && !url.search && !url.username && !url.password;
  }));
  assert((await minimalState()).realtime, 'production netRoutes diagnostic must be installed');
  assert(observation.links.some(link => link.role === 'game' && link.anonymousHello && link.welcomes && link.ghostWelcome));
  return { observation, config };
};
const inputFrames = async (link: Link) => {
  const moves = link.binaryMove, snapshots = link.binarySnapshot;
  await page.keyboard.down('ArrowRight'); await pause(300); await page.keyboard.up('ArrowRight');
  await until('live binary move and snapshot frames continue', () => link.binaryMove > moves && link.binarySnapshot > snapshots);
};
// Opt in with LIVE_MENU_BACK=1; inspect only visibility, focus and control geometry, never player text.
const menuBackSmoke = async () => {
  const shown = (selector: string) => page.locator(selector).first().isVisible();
  const back = (panel: string) => page.locator(`${panel} .panel-back`).first();
  const backShown = async (panel: string) => await back(panel).count() > 0 && await back(panel).isVisible();
  const closed = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(
    '#card, #map, #book, #login, #feedback, #pass-panel, #more-panel, #hud-help, #chat-box, .sheet, .pop, .story-dialogue',
  )].every(element => element.hidden));
  const menu = async () => {
    await page.locator('#tb-more').click({ timeout: 5000 });
    await until('anonymous campus menu opens', () => shown('#more-panel'), 5000);
    assert(!await backShown('#more-panel'), 'toolbar menu must start with no visible back step');
  };
  const child = async (button: string, panel: string) => {
    await page.locator(`#more-panel ${button}`).click({ timeout: 5000 });
    await until('anonymous menu child opens with a back step', async () =>
      await shown(panel) && !await shown('#more-panel') && await backShown(panel), 5000);
  };
  const returned = async (panel: string) => {
    await until('anonymous child returns to campus menu', async () =>
      await shown('#more-panel') && !await shown(panel), 5000);
    assert(!await backShown('#more-panel'), 'returned root menu must have no visible back step');
  };
  const closeMenu = async () => {
    await page.keyboard.press('Escape');
    await until('second Escape closes anonymous menu', closed, 5000);
  };
  const inspectHead = async (panel: string) => {
    const layout = await page.locator(panel).evaluate((element: HTMLElement) => ({
      viewport: { width: innerWidth, height: innerHeight },
      controls: [':scope > .card-head .panel-back', ':scope > .card-head .card-title', ':scope > .card-head .close'].map(selector => {
        const control = element.querySelector<HTMLElement>(selector);
        if (!control) return null;
        const rect = control.getBoundingClientRect(), hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
          width: rect.width, height: rect.height, centerHit: hit === control || !!hit && control.contains(hit) };
      }),
    }));
    const [returnBox, titleBox, closeBox] = layout.controls;
    assert(returnBox && titleBox && closeBox, 'menu child must have return, title and close controls');
    for (const box of [returnBox, titleBox, closeBox]) assert(box.left >= 0 && box.right <= layout.viewport.width + 1
      && box.top >= 0 && box.bottom <= layout.viewport.height + 1, 'menu header must remain inside the viewport');
    assert(returnBox.centerHit && closeBox.centerHit, 'return and close centers must be reachable');
    assert(returnBox.width >= 44 && returnBox.height >= 44, 'return target must be at least 44 by 44 CSS pixels');
    const separate = (a: typeof returnBox, b: typeof returnBox) => a.right <= b.left + 1 || b.right <= a.left + 1
      || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
    assert(separate(returnBox, titleBox) && separate(titleBox, closeBox) && separate(returnBox, closeBox),
      'return, title and close controls must not overlap');
    return layout;
  };
  try {
    stage = 'anonymous sound Escape return';
    await menu(); await child('#tb-sound', '#sound-panel');
    await page.keyboard.press('Escape'); await returned('#sound-panel'); await closeMenu();
    check('anonymous menu sound Escape returns to menu, then closes it', { viewport: { width: 1280, height: 800 } });

    stage = 'anonymous passport return button';
    await menu(); await child('#tb-pass', '#pass-panel');
    await back('#pass-panel').click({ timeout: 5000 }); await returned('#pass-panel'); await closeMenu();
    check('anonymous passport return button survives rendering and reopens menu', { viewport: { width: 1280, height: 800 } });

    stage = 'anonymous focused feedback Escape return';
    await menu(); await child('#more-feedback', '#feedback');
    await page.locator('#fb-text').focus({ timeout: 5000 });
    assert(await page.locator('#fb-text').evaluate((element: HTMLElement) => document.activeElement === element),
      'feedback textarea must be focused before Escape');
    await page.keyboard.press('Escape'); await returned('#feedback'); await closeMenu();
    check('anonymous focused feedback Escape returns to menu, then closes it', { focusedSelector: '#fb-text', textEntered: false });

    for (const viewport of [{ width: 320, height: 740 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      for (const [button, panel] of [['#tb-pass', '#pass-panel'], ['#more-feedback', '#feedback']] as const) {
        stage = `anonymous ${viewport.width}px ${panel} header and return`;
        await menu(); await child(button, panel);
        const layout = await inspectHead(panel);
        await back(panel).click({ timeout: 5000 }); await returned(panel); await closeMenu();
        check(`anonymous ${viewport.width}px ${panel} return target and header fit`, layout);
      }
    }
  } finally {
    await page.setViewportSize({ width: 1280, height: 800 });
  }
};

try {
  assert(process.env.PW_CORE && process.env.LIVE_ROUTE_ENTRY, 'PW_CORE and LIVE_ROUTE_ENTRY are required');
  assert(process.env.LIVE_ROUTE_BASELINE_ONLY === undefined || ['0', '1'].includes(process.env.LIVE_ROUTE_BASELINE_ONLY),
    'LIVE_ROUTE_BASELINE_ONLY must be absent, 0 or 1');
  assert(process.env.LIVE_START_ROUTE === undefined || process.env.LIVE_START_ROUTE === 'domestic',
    'LIVE_START_ROUTE must be absent or domestic');
  assert(!baselineOnly || process.env.LIVE_START_ROUTE !== 'domestic',
    'LIVE_ROUTE_BASELINE_ONLY=1 cannot use LIVE_START_ROUTE=domestic because it injects probe delays');
  domesticStart = process.env.LIVE_START_ROUTE === 'domestic';
  const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE);
  const entry = new URL(process.env.LIVE_ROUTE_ENTRY!);
  assert(entry.protocol === 'https:' && PUBLIC_ORIGINS.has(entry.origin) && !entry.username && !entry.password
    && !entry.hash && !/[?&](token|key|auth|password)=/i.test(entry.search), 'use a public HTTPS entry with no credentials');
  assert(['/', '/index.html', '/campus/', '/campus/index.html', `/releases/${RELEASE}/`, `/releases/${RELEASE}/index.html`].includes(entry.pathname));
  publicEntry = entry.origin + entry.pathname; entry.searchParams.set('noreport', '1');
  let proxy: { server: string } | undefined;
  if (process.env.LIVE_ROUTE_PROXY) {
    const url = new URL(process.env.LIVE_ROUTE_PROXY);
    assert(['http:', 'socks5:'].includes(url.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
      && !url.username && !url.password && !url.search && !url.hash, 'use a credential-free loopback proxy');
    proxy = { server: url.href.replace(/\/$/, '') }; proxyEnabled = true;
  }
  browser = await chromium.launch({ executablePath: process.env.BROWSER ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, proxy, args: ['--enable-unsafe-swiftshader'] });
  stage = 'live baseline'; console.log('Checking strict-TLS anonymous release entry');
  const { observation, config } = await open(entry, 'baseline');
  const before = await minimalState(), selected = config.realtime.find((candidate: any) => candidate.id === before.realtime.currentId);
  assert(selected); const first = realGameLink(observation, selected.url)!; assert(first);
  if (domesticStart) {
    assert.equal(selected.id, 'domestic', 'production selector must choose the real domestic game route');
    for (const id of ['japan', 'cdn']) {
      const spare = before.realtime.candidates.find((candidate: any) => candidate.id === id);
      assert(spare && spare.sampleCount >= 3 && Number.isFinite(spare.rttMs) && spare.unavailableMs === 0,
        'both live backup routes must have three actual probe samples');
    }
  }
  await inputFrames(first);
  check(`live ${RELEASE} entry reaches anonymous online game and real binary frames`, {
    state: await minimalState(), selectedId: selected.id, domesticStartingFlowObserved: selected.url.startsWith('wss://47.100.217.181/'),
    probeDelayInjection: probeDelayInjection(), proxyEnabled, links: safeLinks(observation.links) });
  if (process.env.LIVE_MENU_BACK === '1') {
    stage = 'anonymous menu back flow'; console.log('Checking optional anonymous menu return controls');
    await menuBackSmoke();
  }
  await screenshot('01-live-baseline', await minimalState());

  const backup = before.realtime.candidates.find((candidate: any) => candidate.id !== selected.id
    && candidate.sampleCount >= 3 && candidate.rttMs !== null && candidate.unavailableMs === 0);
  if (!baselineOnly && backup) {
    stage = 'real downstream silence'; console.log('Waiting for real 12-second application silence timeout');
    first.armSilence = true;
    await until('fresh valid forwarded latency starts silence', () => first.silent, 7000);
    const startedAt = first.lastReplyAt;
    await until('production switches to another live candidate', async () => {
      const current = await minimalState(); return current.net?.status === 'online'
        && current.realtime?.currentId && current.realtime.currentId !== selected.id;
    }, 35000);
    const elapsedMs = Date.now() - startedAt, after = await minimalState();
    assert(elapsedMs >= 11900 && first.droppedDown > 0 && first.droppedSnapshot > 0, 'real application timeout must elapse');
    const next = config.realtime.find((candidate: any) => candidate.id === after.realtime.currentId);
    assert(next); const recovered = realGameLink(observation, next.url)!; assert(recovered);
    if (domesticStart) assert.equal(next.id, 'japan', 'the healthy real Japan spare must take over domestic silence');
    await inputFrames(recovered);
    check('real downlink silence changes live route after the production timeout and restores binary flow',
      { elapsedMs, from: selected.id, to: next.id, probeDelayInjection: probeDelayInjection(),
        state: await minimalState(), links: safeLinks(observation.links) });
    await screenshot('02-live-silence-recovered', await minimalState());
  } else checks.push({ name: 'real downlink silence failover', passed: false,
    details: { skipped: true, reason: baselineOnly ? 'Baseline-only mode: downstream silence injection was not run.'
      : 'Only one healthy live realtime candidate was reachable from this browser.', state: before } });

  if (baselineOnly) checks.push({ name: 'cold strict-TLS browser starts the same release from live backup module/CSS/font assets',
    passed: false, details: { skipped: true, reason: 'Baseline-only mode: domestic static request blocking was not run.' } });
  else {
    stage = 'cold backup static startup'; console.log('Checking new-context startup with domestic release requests blocked');
    const cold = await open(entry, 'domestic-static-blocked', true), coldState = await minimalState();
    assert(cold.observation.blockedStatic > 0);
    assert(coldState.static?.release === RELEASE && coldState.static.lastBase && !coldState.static.lastBase.startsWith(DOMESTIC + '/'));
    assert(cold.observation.staticResponses.every(response => response.path.startsWith('/releases/' + RELEASE + '/')));
    const success = cold.observation.staticResponses.filter(response => response.status === 200 && response.origin !== DOMESTIC);
    assert(success.some(response => response.path.endsWith('/' + cold.config.entry.module)));
    assert(cold.config.entry.css.every((path: string) => success.some(response => response.path.endsWith('/' + path))));
    assert(success.some(response => response.path.endsWith('.woff2')));
    check('cold strict-TLS browser starts the same release from live backup module/CSS/font assets', {
      state: coldState, blockedDomesticRequests: cold.observation.blockedStatic,
      entry: cold.config.entry, backupStaticResponses: success.map(({ origin, path }) => ({ origin, path })) });
    await screenshot('03-live-static-backup', coldState);
  }
  assert(observations.every(item => !item.authenticatedFrame && item.pageErrors === 0 && item.relayErrors === 0));
  assert(!baselineOnly || !faultInjectionPerformed(), 'baseline-only mode must never inject faults');
  const report = { passed: true, publicEntry, release: RELEASE, strictTls: true, proxyEnabled, baselineOnly,
    faultInjectionPerformed: faultInjectionPerformed(),
    startRoute: domesticStart ? 'domestic' : 'automatic', probeDelayInjection: probeDelayInjection(), checks,
    observations: observations.map(({ links, ...item }) => ({ ...item, links: safeLinks(links) })),
    limits: ['Live public HTTPS/WSS endpoints in a new browser; no persistent profile, account or account token.',
      'Only anonymous hello, latency, appearance and normal binary movement reach realtime servers; other mutations including tp are suppressed.',
      'Server messages are forwarded unchanged but never persisted; output contains only counts and public route diagnostics.',
      ...(baselineOnly ? ['Baseline-only mode omits downstream silence and domestic static blocking; no fault injection is performed.'] : [
        'Silence drops only the selected real game connection after forwarding a fresh matching valid latency reply; closes are not simulated.',
        'Domestic-start mode adds 600ms to real Japan probe replies and 1000ms to real CDN probe replies; this is controlled fault injection, not natural carrier timing.']),
      'Screenshot crops contain only a QA overlay of actual minimal diagnostics, avoiding player names/chat/roster.',
      'No physical device, mainland carrier baseline, account persistence, inventory action or production API write is tested.',
      'If domestic TLS is unreachable without a supplied local proxy, only actually reachable Japan/CDN routes are covered.'] };
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ passed: true, baselineOnly, faultInjectionPerformed: report.faultInjectionPerformed,
    checks: checks.filter(item => item.passed).length,
    skipped: checks.filter(item => !item.passed).length, out }));
} catch (error) {
  const current = page ? await minimalState().catch(() => null) : null;
  if (page && current) await screenshot('failure-diagnostics', current).catch(() => {});
  writeFileSync(join(out, 'failure.json'), JSON.stringify({ passed: false, stage, publicEntry, strictTls: true, proxyEnabled, baselineOnly,
    faultInjectionPerformed: faultInjectionPerformed(),
    startRoute: domesticStart ? 'domestic' : 'automatic', probeDelayInjection: probeDelayInjection(),
    errorClass: error instanceof Error ? error.name : 'Error', checks, current,
    observations: observations.map(({ links, ...item }) => ({ ...item, links: safeLinks(links) })) }, null, 2) + '\n');
  console.log(JSON.stringify({ passed: false, stage, errorClass: error instanceof Error ? error.name : 'Error', out }));
  process.exitCode = 1;
} finally {
  disposed = true;
  for (const timer of delayedRelays) clearTimeout(timer);
  delayedRelays.clear();
  await browser?.close();
}
