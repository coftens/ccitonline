import { readRouteConfig } from './routeConfig';
import { assetRouter, assetText, assetBytes } from './staticAssets';

/** Fetch complete code, CSS and font bytes before evaluating the single client entry. */
async function boot() {
  const routes = readRouteConfig(), entry = window.__CAMPUS_ENTRY__;
  if (!routes?.assets.length || !entry || !/^assets\/[A-Za-z0-9_-]+\.js$/.test(entry.module)
    || !Array.isArray(entry.css) || !entry.css.length
    || entry.css.some(path => !/^assets\/[A-Za-z0-9_-]+\.css$/.test(path))) throw new Error('Invalid release entry');
  const router = assetRouter();
  window.__CAMPUS_STATIC_DIAGNOSTICS__ = () => router.diagnostics();
  void router.probeBackups();
  const detail = document.getElementById('loading-detail');
  if (detail) detail.textContent = '正在载入校园……';
  const objectUrls: string[] = [];
  try {
    const [moduleBytes, styles] = await Promise.all([
      assetBytes('/' + entry.module),
      Promise.all(entry.css.map(async path => {
        let css = await assetText('/' + path);
        // ES2022 browsers support WOFF2. Do not download an unused full WOFF fallback too.
        css = css.replace(/(url\([^)]*\.woff2[^)]*\)\s*format\([^)]+\)),\s*url\([^)]*\.woff[^)]*\)\s*format\([^)]+\)/g, '$1');
        const urls = [...new Set(Array.from(css.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/g), match => match[2]))];
        const replacements = await Promise.all(urls.map(async (url): Promise<[string, string]> => {
          if (/^(data:|blob:|#)/.test(url)) return [url, url];
          const original = new URL(url, new URL('/' + path, location.href)).href;
          const bytes = await assetBytes(original), objectUrl = URL.createObjectURL(new Blob([bytes]));
          objectUrls.push(objectUrl); return [url, objectUrl];
        }));
        const lookup = new Map(replacements);
        return css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (_, _quote: string, url: string) => `url("${lookup.get(url) ?? url}")`);
      })),
    ]);
    for (const css of styles) { const style = document.createElement('style'); style.textContent = css; document.head.append(style); }
    const moduleUrl = URL.createObjectURL(new Blob([moduleBytes], { type: 'text/javascript' }));
    try { await import(/* @vite-ignore */ moduleUrl); }
    finally { URL.revokeObjectURL(moduleUrl); }
    // CSS keeps its font/image URLs for the page lifetime.
  } catch (error) { objectUrls.forEach(url => URL.revokeObjectURL(url)); throw error; }
}

void boot().catch(() => {
  const detail = document.getElementById('loading-detail'), loading = document.getElementById('loading');
  if (detail) detail.textContent = '校园暂时未能载入，请检查网络后重试。';
  if (loading && !loading.querySelector('button')) {
    const retry = document.createElement('button'); retry.className = 'btn'; retry.textContent = '重新载入';
    retry.onclick = () => location.reload(); loading.querySelector('.panel')?.append(retry);
  }
});
