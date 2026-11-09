import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';

const normalize = (s: string) => s.trim().toLowerCase().replace(/^::ffff:/, '');
// CDN egress addresses verified with requests containing deliberately forged forwarding headers.
// Unknown proxies deliberately produce an unknown region instead of attributing their datacenter to a player.
const trusted = new Set(['127.0.0.1','::1','47.100.217.181','139.162.112.43','172.237.30.107',
  ...(process.env.CANTEEN_TRUSTED_PROXIES ?? '').split(',')].map(normalize).filter(Boolean));
export function reviewIp(req: IncomingMessage, proxies = trusted): string {
  const peer = normalize(req.socket.remoteAddress ?? '');
  if (!isIP(peer)) return '';
  // Only the local reverse proxy may supply forwarding headers to this server.
  if (peer !== '127.0.0.1' && peer !== '::1') return peer;
  const header = req.headers['x-forwarded-for'];
  if (typeof header !== 'string' || header.length > 1024) return '';
  const chain = header.split(',').map(normalize);
  if (!chain.length || chain.length > 16 || chain.some(ip => !isIP(ip))) return '';
  // Nginx appends its real peer. A direct request has exactly this one hop;
  // if an unknown proxy or direct attacker supplies extra headers, fail closed.
  if (chain.length === 1) return chain[0];
  if (!proxies.has(chain[chain.length-1])) return '';
  for (let i=chain.length-1;i>=0;i--) if (!proxies.has(chain[i])) return chain[i];
  return '';
}
