import { readRouteConfig } from './routeConfig';

const IDLE_TIMEOUT_MS = 12000;
const REQUEST_LIMIT_MS = 60000;
const COOLDOWN_MS = 30000;
type Sample = { elapsedMs: number; ttfbMs: number; bytes: number };
type Node = { base: string; unavailableUntil: number; failedAt: number; failures: number; samples: Sample[] };

export interface AssetRouter {
  read<T>(url: string, decode: (bytes: ArrayBuffer) => T | Promise<T>): Promise<T>;
  probeBackups(): Promise<void>;
  diagnostics(): { release: string | null; lastBase: string | null; nodes: {
    base: string; unavailableMs: number; failures: number; samples: Sample[]; scoreMs: number | null;
  }[] };
}

declare global {
  interface Window {
    __CAMPUS_ASSET_ROUTER__?: AssetRouter;
    __CAMPUS_ENTRY__?: { module: string; css: string[] };
    __CAMPUS_STATIC_DIAGNOSTICS__?: () => ReturnType<AssetRouter['diagnostics']>;
  }
}

/** Every cross-node request is an anonymous read of a public, immutable static path. */
function relativePath(input: string, bases: string[]): string | null {
  const url = new URL(input, location.href);
  if (url.username || url.password || url.hash) return null;
  let path = url.origin === location.origin ? url.pathname.slice(1) : '';
  for (const base of bases) {
    const route = new URL(base);
    if (url.origin === route.origin && url.pathname.startsWith(route.pathname)) {
      path = url.pathname.slice(route.pathname.length);
      break;
    }
  }
  if (!/^(assets|campus|music|credits)\//.test(path) || /^campus\/(api|admin|ws)(\/|$)/.test(path)
    || path.split('/').some(part => !part || part === '..' || /%2f|%5c|%2e/i.test(part))) return null;
  return path + url.search;
}

/** Abort missing headers or stalled bodies; flowing large files get a finite overall budget. */
async function download(url: string, fresh = false): Promise<{ bytes: ArrayBuffer; sample: Sample }> {
  const controller = new AbortController(), started = performance.now();
  let idle = 0;
  const touch = () => { clearTimeout(idle); idle = window.setTimeout(() => controller.abort(), IDLE_TIMEOUT_MS); };
  const overall = window.setTimeout(() => controller.abort(), REQUEST_LIMIT_MS);
  touch();
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit', mode: 'cors',
      cache: fresh ? 'no-store' : 'default' });
    const ttfbMs = performance.now() - started;
    if (!response.ok) throw new Error(`资源下载失败（HTTP ${response.status}）`);
    touch();
    let bytes: ArrayBuffer;
    if (response.body) {
      const reader = response.body.getReader(), chunks: Uint8Array[] = [];
      let length = 0;
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          chunks.push(chunk.value); length += chunk.value.byteLength; touch();
        }
      } finally { reader.releaseLock(); }
      const all = new Uint8Array(length); let offset = 0;
      for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.byteLength; }
      bytes = all.buffer;
    } else bytes = await response.arrayBuffer();
    return { bytes, sample: { elapsedMs: performance.now() - started, ttfbMs, bytes: bytes.byteLength } };
  } finally { clearTimeout(idle); clearTimeout(overall); }
}

function score(node: Node): number {
  if (!node.samples.length) return Infinity;
  const times = node.samples.map(s => s.elapsedMs).sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)] + (times.at(-1)! - times[0]) / 2;
}

function createRouter(): AssetRouter {
  const config = readRouteConfig(), bases = config?.assets ?? [];
  const nodes: Node[] = bases.map(base => ({ base, unavailableUntil: 0, failedAt: 0, failures: 0, samples: [] }));
  let lastBase: string | null = null, probing: Promise<void> | null = null;
  const ordered = () => {
    const [domestic, ...backups] = nodes;
    backups.sort((a, b) => score(a) - score(b));
    return domestic ? [domestic, ...backups] : [];
  };
  const fail = (node: Node) => {
    node.failedAt = performance.now(); node.unavailableUntil = node.failedAt + COOLDOWN_MS; node.failures++;
  };
  return {
    async read<T>(input: string, decode: (bytes: ArrayBuffer) => T | Promise<T>): Promise<T> {
      const path = relativePath(input, bases);
      if (!path) throw new Error('资源路径不在公开静态目录中');
      const order = ordered(), available = order.filter(node => performance.now() >= node.unavailableUntil);
      const cooling = order.filter(node => performance.now() < node.unavailableUntil);
      // Local development and isolated realtime fixtures have no static route configuration.
      // Cooldown changes the order, not the final escape route if every available node fails.
      const candidates: (Node | null)[] = order.length ? [...available, ...cooling] : [null, null];
      let failure: unknown;
      for (const [attempt, node] of candidates.entries()) {
        const started = performance.now();
        try {
          const url = node ? new URL(path, node.base).href : new URL(input, location.href).href;
          const result = await download(url, !node && attempt > 0);
          const value = await decode(result.bytes);
          if (node) {
            lastBase = node.base;
            if (started >= node.failedAt) node.unavailableUntil = 0;
          }
          return value;
        } catch (error) { failure = error; if (node) fail(node); }
      }
      throw failure ?? new Error('校园资源暂时无法下载');
    },
    probeBackups() {
      return probing ??= Promise.all(nodes.slice(1).map(async node => {
        for (let n = 0; n < 2; n++) {
          try {
            const { sample } = await download(new URL(config!.probePath, node.base).href, true);
            if (sample.bytes !== 256 * 1024) throw new Error('Invalid route probe');
            node.samples.push(sample);
          } catch { fail(node); break; }
        }
      })).then(() => undefined);
    },
    diagnostics: () => ({ release: config?.release ?? null, lastBase,
      nodes: ordered().map(node => ({ base: node.base, failures: node.failures,
        unavailableMs: Math.max(0, node.unavailableUntil - performance.now()),
        samples: node.samples.map(sample => ({ ...sample })), scoreMs: Number.isFinite(score(node)) ? score(node) : null })) }),
  };
}

export function assetRouter(): AssetRouter {
  return window.__CAMPUS_ASSET_ROUTER__ ??= createRouter();
}

export const staticRouteDiagnostics = () => assetRouter().diagnostics();
export const assetBytes = (url: string) => assetRouter().read(url, bytes => bytes);
export const assetText = (url: string) => assetRouter().read(url, bytes => new TextDecoder().decode(bytes));
export const staticJson = <T>(url: string) => assetRouter().read(url, bytes => JSON.parse(new TextDecoder().decode(bytes)) as T);

/** Decoded CORS bytes become a local image, so every canvas remains readable after failover. */
export function assetImage(url: string): Promise<HTMLImageElement> {
  return assetRouter().read(url, bytes => new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image(), objectUrl = URL.createObjectURL(new Blob([bytes]));
    let done = false;
    const finish = (error?: Error) => {
      if (done) return; done = true;
      clearTimeout(timer); image.onload = image.onerror = null; URL.revokeObjectURL(objectUrl);
      if (error) { image.removeAttribute('src'); reject(error); } else resolve(image);
    };
    const timer = setTimeout(() => finish(new Error('图片解码超时')), IDLE_TIMEOUT_MS);
    image.crossOrigin = 'anonymous';
    image.onload = () => image.naturalWidth ? finish() : finish(new Error('图片内容不完整'));
    image.onerror = () => finish(new Error('图片加载失败'));
    image.src = objectUrl;
  }));
}

const backgrounds = new Map<string, Promise<string>>();
/** Small HUD sheets live for the page lifetime; no dependency on a failed host remains in CSS. */
export function assetBackground(element: HTMLElement, url: string): void {
  let task = backgrounds.get(url);
  if (!task) {
    task = assetImage(url).then(image => {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      canvas.getContext('2d')!.drawImage(image, 0, 0);
      return canvas.toDataURL();
    }).catch(error => { backgrounds.delete(url); throw error; });
    backgrounds.set(url, task);
  }
  void task.then(value => { element.style.backgroundImage = `url("${value}")`; }).catch(() => undefined);
}

const domImages = new Map<string, Promise<string>>();
/** Public reference thumbnails retain their dimensions and normal image UI after a node fails. */
export function assetDomImage(element: HTMLImageElement, url: string): void {
  let task = domImages.get(url);
  if (!task) {
    task = assetBytes(url).then(bytes => URL.createObjectURL(new Blob([bytes], { type: 'image/png' })))
      .catch(error => { domImages.delete(url); throw error; });
    domImages.set(url, task);
  }
  void task.then(value => { element.src = value; }).catch(() => undefined);
}
