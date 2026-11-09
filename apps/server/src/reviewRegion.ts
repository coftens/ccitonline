import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';
import { IPv4, IPv6, loadVectorIndexFromFile, newWithVectorIndex, type Searcher } from 'ip2region.js';

const searchers = new Map<number, Searcher>();
/** Local lookup, deliberately omitting city, ISP and the original address from the saved review. */
export async function reviewRegion(ip: string): Promise<string> {
  ip = ip.replace(/^::ffff:/i, '');
  const version = isIP(ip);
  if (!version || ip === '::1' || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) || /^(f[cd]|fe[89ab])/i.test(ip)) return '地区未知';
  try {
    let searcher = searchers.get(version);
    if (!searcher) {
      const path = fileURLToPath(new URL(`./geo-data/ip2region_v${version}.xdb`, import.meta.url));
      searcher = newWithVectorIndex(version === 4 ? IPv4 : IPv6, path, loadVectorIndexFromFile(path));
      searchers.set(version, searcher);
    }
    // The package's declaration says string, but its implementation returns a Promise.
    const [country, province] = (await searcher.search(ip)).split('|');
    if (!country || country === '0' || country.includes('内网')) return '地区未知';
    return country === '中国' && province && province !== '0' ? province : country;
  } catch { return '地区未知'; }
}
