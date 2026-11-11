export interface CampusRouteConfig {
  release: string;
  assets: string[];
  realtime: { id: string; url: string }[];
  probePath: string;
}

declare global {
  interface Window { __CAMPUS_ROUTES__?: unknown }
}

const PUBLIC_ORIGINS = new Set(['https://47.100.217.181', 'https://jp.czcit.online:9443', 'https://czcit.online']);
const local = (host: string) => ['localhost', '127.0.0.1', '[::1]'].includes(host);

/** Only deployment-owned destinations receive the game session. Local fixtures remain local. */
export function readRouteConfig(): CampusRouteConfig | null {
  const value = window.__CAMPUS_ROUTES__ as Partial<CampusRouteConfig> | undefined;
  if (!value || typeof value !== 'object' || typeof value.release !== 'string'
    || !/^[A-Za-z0-9_-]{1,64}$/.test(value.release) || value.probePath !== 'route-probe.bin'
    || !Array.isArray(value.assets) || value.assets.length > 3
    || !Array.isArray(value.realtime) || !value.realtime.length || value.realtime.length > 3) return null;
  const isLocal = local(location.hostname);
  const allowed = (url: URL) => !url.username && !url.password && !url.search && !url.hash
    && (PUBLIC_ORIGINS.has(url.origin.replace(/^wss:/, 'https:'))
      || isLocal && local(url.hostname) && ['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol));
  try {
    const assets = value.assets.map(item => {
      if (typeof item !== 'string') throw new Error('Invalid asset route');
      const url = new URL(item);
      if (!allowed(url) || !['http:', 'https:'].includes(url.protocol)
        || url.pathname !== `/releases/${value.release}/`) throw new Error('Invalid asset route');
      return url.href;
    });
    const realtime = value.realtime.map(item => {
      if (!item || !/^[A-Za-z0-9_-]{1,24}$/.test(item.id) || typeof item.url !== 'string') throw new Error('Invalid realtime route');
      const url = new URL(item.url);
      if (!allowed(url) || !['ws:', 'wss:'].includes(url.protocol) || url.pathname !== '/campus/ws') throw new Error('Invalid realtime route');
      return { id: item.id, url: url.href };
    });
    if (new Set(assets).size !== assets.length || new Set(realtime.map(r => r.id)).size !== realtime.length
      || new Set(realtime.map(r => r.url)).size !== realtime.length) return null;
    return { release: value.release, probePath: value.probePath, assets, realtime };
  } catch { return null; }
}
