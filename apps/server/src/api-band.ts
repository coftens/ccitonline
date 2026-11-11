import { createReadStream } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BAND_RULES } from '@cziu/shared';
import { BandError, type Band } from './band';
import { bearer, limited, readJson, send, str, type ApiContext } from './api';
import { sanitizePlayerText } from './playerText';
const uploads = new WeakSet<Band>();
async function upload(req: IncomingMessage, ctx: ApiContext, band: Band, acct: number, admin = false) {
  if (!admin && band.mine(acct).role !== 'captain') throw new BandError('只有队长可以上传曲目', 403);
  if (uploads.has(band)) throw new BandError('已有曲目正在上传，请稍后重试', 409);
  if (limited(`band-upload:${admin ? 'admin' : acct}`, 6, 60_000)) throw new BandError('上传太频繁，请稍后再试', 429);
  uploads.add(band);
  try {
    if (!['audio/mpeg', 'audio/mp3', 'application/octet-stream'].includes(String(req.headers['content-type']).split(';')[0])) throw new BandError('只支持 MP3 文件');
    if (Number(req.headers['content-length'] ?? 0) > BAND_RULES.maxBytes) throw new BandError('单曲不能超过 20 MB', 413);
    let title: string; try { title = decodeURIComponent(String(req.headers['x-track-title'] ?? '')); } catch { throw new BandError('曲目名称无效'); }
    const displayTitle = sanitizePlayerText(title, 50).trim() || '未命名曲目';
    if (ctx.cleanText(displayTitle) !== displayTitle) throw new BandError('曲目名称中有不合适的文字');
    const chunks: Buffer[] = []; let bytes = 0;
    for await (const data of req) { bytes += (data as Buffer).length; if (bytes > BAND_RULES.maxBytes) throw new BandError('单曲不能超过 20 MB', 413); chunks.push(data as Buffer); }
    await band.upload(acct, displayTitle, Buffer.concat(chunks), admin, ctx.cleanText);
  } finally { uploads.delete(band); }
}

export async function handleBand(req: IncomingMessage, res: ServerResponse, ctx: ApiContext, route: string, method: string, admin = false): Promise<boolean | void> {
  const band = ctx.band;
  if (!band || !(route === 'band' || route.startsWith('band/'))) return false;
  try {
    band.tick();
    const feedback = /^band\/tracks\/([a-f0-9-]{36})\/feedback$/.exec(route);
    if (feedback && method === 'GET') return send(res, 200, band.feedback(feedback[1], admin ? 0 : ctx.store.session(bearer(req))?.id ?? 0, admin));
    if (admin) {
      if (route === 'band' && method === 'GET') return send(res, 200, band.adminList());
      if (route === 'band/tracks' && method === 'POST') { await upload(req, ctx, band, 0, true); return send(res, 200, { ok: true }); }
      const body = await readJson(req);
      const comment = /^band\/comments\/(\d+)$/.exec(route);
      if (comment && method === 'PUT' && typeof body?.hidden === 'boolean') band.hideComment(Number(comment[1]), body.hidden);
      else if (route === 'band/action' && method === 'POST' && body && ['schedule','mode','play','pause','select','next','reorder','delete'].includes(String(body.op))) band.action(0, body, ctx.cleanText, true);
      else if (route === 'band' && method === 'PUT' && body && Number.isSafeInteger(body.acct) && typeof body.ok === 'boolean') band.reviewCaptain(body.acct as number, body.ok, str(body.reason, 100));
      else if (route === 'band' && method === 'DELETE') band.revoke();
      else throw new BandError('审核参数无效');
      return send(res, 200, { ok: true });
    }
    const match = /^band\/audio\/([a-f0-9-]{36})\.mp3$/.exec(route);
    if (match && (method === 'GET' || method === 'HEAD')) {
      const file = band.audio(match[1]); if (!file) return send(res, 404, { error: '曲目不存在' });
      const range = req.headers.range; let start = 0, end = file.bytes - 1;
      if (range) {
        const r = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!r || !r[1] && !r[2]) { res.writeHead(416, { 'content-range': `bytes */${file.bytes}` }).end(); return; }
        if (!r[1]) start = Math.max(0, file.bytes - Number(r[2]));
        else { start = Number(r[1]); if (r[2]) end = Math.min(end, Number(r[2])); }
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= file.bytes) { res.writeHead(416, { 'content-range': `bytes */${file.bytes}` }).end(); return; }
      }
      res.writeHead(range ? 206 : 200, { 'content-type': 'audio/mpeg', 'content-length': end - start + 1, 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=86400',
        'x-content-type-options': 'nosniff', ...(range ? { 'content-range': `bytes ${start}-${end}/${file.bytes}` } : {}) });
      if (method === 'HEAD') { res.end(); return; }
      const stream = createReadStream(file.file, { start, end }); stream.on('error', () => res.destroy()); res.on('close', () => stream.destroy()); stream.pipe(res); return;
    }
    if (route === 'band' && method === 'GET') return send(res, 200, band.state());
    const account = ctx.store.session(bearer(req)); if (!account) throw new BandError('请先登录', 401);
    if (route === 'band/me' && method === 'GET') return send(res, 200, band.mine(account.id));
    if (method !== 'POST') return false;
    if (limited(`band:${account.id}`, 40, 60_000)) throw new BandError('操作太频繁，请稍后再试', 429);
    if (feedback) {
      const body = await readJson(req); if (!body) throw new BandError('评价内容无效');
      if (body.op === 'comment' && limited(`band-comment:${account.id}`, 6, 10 * 60_000)) throw new BandError('评价太频繁，请稍后再试', 429);
      return send(res, 200, band.react(feedback[1], account.id, body, ctx.cleanText));
    }
    if (route === 'band/tracks') {
      await upload(req, ctx, band, account.id);
    } else if (route === 'band/action') {
      const body = await readJson(req); if (!body) throw new BandError('请求内容无效');
      band.action(account.id, body, ctx.cleanText);
    } else return false;
    return send(res, 200, { state: band.state(), mine: band.mine(account.id) });
  } catch (error) {
    if (error instanceof BandError) { if (!req.readableEnded) req.resume(); return send(res, error.status, { error: error.message }); }
    throw error;
  }
}
