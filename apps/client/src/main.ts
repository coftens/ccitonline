import Phaser from 'phaser';
import '@fontsource/fusion-pixel-12px-proportional-sc';
import './style.css';
import { World } from '@cziu/shared';
import { WorldScene } from './WorldScene';
import { loadCampus } from './net/assets';
import { renderSupport } from './rendering/support';
import { previousPageRestart } from './rendering/pageSession';
import { installBrowserGestureGuards } from './browserGestures';
import { installTouchCancellationGuard } from './touchCancellation';
import { loadFarmAssets } from './art/farmAssets';

installBrowserGestureGuards();

export const PIXEL_FONT = "'Fusion Pixel 12px Proportional SC'";
const COMPAT_KEY = 'cziu.graphics-compat-until';
let renderer = 'starting', renderDetail = '', recovering = false, campusReady = false;
function compatibilityMode(): boolean {
  if (new URLSearchParams(location.search).get('graphics') === 'canvas') return true;
  try { return Number(sessionStorage.getItem(COMPAT_KEY)) > Date.now(); } catch { return false; }
}

/** A fresh page safely disposes partially initialized Phaser and scene listeners. Retry only once. */
function recoverGraphics(requested = false): boolean {
  if (renderer !== 'webgl' || recovering || campusReady && !requested) return false;
  recovering = true;
  const url = new URL(location.href);
  try { sessionStorage.setItem(COMPAT_KEY, String(Date.now() + 30 * 60_000)); }
  catch { url.searchParams.set('graphics', 'canvas'); }
  setTimeout(() => location.replace(url.href), 50);
  return true;
}

function graphicsNotice() {
  if (document.getElementById('graphics-recovery')) return;
  const el = document.createElement('div'); el.id = 'graphics-recovery'; el.className = 'panel';
  el.setAttribute('role', 'status');
  el.style.cssText = 'position:fixed;left:50%;bottom:100px;transform:translateX(-50%);z-index:70;max-width:calc(100vw - 24px);text-align:center';
  const text = document.createElement('div'); text.textContent = '画面暂时中断，正在等待恢复。';
  const button = document.createElement('button'); button.className = 'btn'; button.textContent = '使用兼容模式继续';
  button.onclick = () => recoverGraphics(true);
  el.append(text, button); document.body.append(el);
}

function showFailure() {
  let el = document.getElementById('loading');
  if (!el) { el = document.createElement('div'); el.id = 'loading'; el.style.zIndex = '100'; document.body.append(el); }
  const panel = document.createElement('div'); panel.className = 'panel';
  const message = document.createElement('div'); message.textContent = '校园暂时未能载入，请重新载入后重试。';
  const retry = document.createElement('button'); retry.className = 'btn'; retry.textContent = '重新载入';
  retry.onclick = () => location.reload(); panel.append(message, retry); el.replaceChildren(panel); retry.focus({ preventScroll: true });
}

/** 监控 (M4): uncaught errors go to the server log (a few per page, so a loop cannot flood it). */
function reportErrors() {
  let left = 5, browserLeft = 1;
  const send = (msg: string, src: string, stack: string) => {
    const kind = /u\.c\.b\.r\.o\.w\.s\.e\.r\/|(?:chrome|moz|safari)-extension:\/\//i.test(src + stack) ? 'browser' : /\/assets\/|\/src\/|phaser/i.test(src + stack) || src === 'renderer' || src === 'boot' ? 'game' : 'unknown';
    if ((kind === 'browser' ? browserLeft-- : left--) <= 0 || ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('noreport')) return;
    const body = JSON.stringify({ msg, src, stack, kind, build: new URL(import.meta.url).pathname.split('/').pop(), renderer, detail: renderDetail,
      fps: (window as unknown as { __cziu?: { fps?: () => number } }).__cziu?.fps?.() });
    void fetch(`${import.meta.env.BASE_URL}campus/api/client-error`, { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
  };
  addEventListener('error', (e) => {
    send(String(e.message), `${e.filename}:${e.lineno}:${e.colno}`, String((e.error as Error | undefined)?.stack ?? ''));
    if (/phaser|\/rendering\//i.test(e.filename) && /framebuffer|webgl|glTexture|getImageData|invalid state/i.test(e.message)) {
      if (campusReady) graphicsNotice();
      else if (!recoverGraphics() && !recovering) showFailure();
    }
  });
  addEventListener('unhandledrejection', (e) => {
    const r = e.reason as Error | undefined;
    send(String(r?.message ?? r), 'promise', String(r?.stack ?? ''));
  });
  return send;
}
const reportError = reportErrors();
const restart = previousPageRestart();
if (restart) reportError('Running page restarted without a pagehide event', 'renderer', restart);

async function boot() {
  const detail = document.getElementById('loading-detail');
  const base = import.meta.env.BASE_URL;
  let mapReady = false, farmReady = false, mapProgress = '正在下载校园地图……';
  const showProgress = () => {
    if (detail) detail.textContent = mapReady
      ? farmReady ? '正在准备校园画面……' : '正在载入农田素材……'
      : mapProgress;
  };
  // Independent downloads start together; no scene can bake textures before all atlases are ready.
  const [{ meta, grid }] = await Promise.all([
    loadCampus(base, text => { mapProgress = text; showProgress(); }).then(campus => { mapReady = true; showProgress(); return campus; }),
    loadFarmAssets().then(() => { farmReady = true; showProgress(); }),
    // Phaser bakes text into canvases at creation, so keep the existing bounded font wait.
    Promise.race([
      document.fonts.load(`12px ${PIXEL_FONT}`, '像素常信图书馆0123').catch(() => undefined),
      new Promise(resolve => setTimeout(resolve, 4000)),
    ]),
  ]);
  const world = new World(meta, grid);

  // Render at device resolution and scale the canvas back down with CSS, so pixels and text stay sharp.
  const support = renderSupport(compatibilityMode()), { dpr, canvas, context } = support;
  renderer = context ? 'webgl' : 'canvas';
  renderDetail = `${innerWidth}x${innerHeight}; dpr=${dpr.toFixed(2)}; ${support.reason}`;
  canvas.dataset.renderer = renderer;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    reportError('WebGL context lost; waiting for renderer restoration', 'renderer', '');
    if (campusReady) graphicsNotice();
    else recoverGraphics();
  });
  const game = new Phaser.Game({
    type: context ? Phaser.WEBGL : Phaser.CANVAS,
    canvas,
    parent: 'game',
    backgroundColor: '#22382a',
    pixelArt: true,
    scale: {
      mode: Phaser.Scale.NONE,
      width: Math.round(window.innerWidth * dpr),
      height: Math.round(window.innerHeight * dpr),
      zoom: 1 / dpr,
    },
    input: { activePointers: 3 },
    callbacks: { postBoot: installTouchCancellationGuard },
    // sound is our own WebAudio synth (audio/Sound.ts)
    audio: { noAudio: true },
    scene: [],
  });
  game.events.once('campus-ready', () => {
    campusReady = true;
    game.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, () => document.getElementById('graphics-recovery')?.remove());
  });
  game.scene.add('world', WorldScene, true, { world, dpr });
  window.addEventListener('resize', () => {
    game.scale.resize(Math.round(window.innerWidth * dpr), Math.round(window.innerHeight * dpr));
    game.scale.setZoom(1 / dpr);
  });
}

boot().catch((err) => {
  reportError(String(err?.message ?? err), 'boot', String(err?.stack ?? ''));
  if (!recoverGraphics()) showFailure();
  console.error(err);
});
