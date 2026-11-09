/**
 * 管理后台 routes under /campus/api/admin/ (the batch-8 review queues are in api-play.ts):
 *
 *   GET  overview · places · online · accounts · accounts/:id · chat/days · chat · errors/days · errors · log
 *   POST online/:pid/{kick,msg} · accounts/:id/{ban,mute,rename,password,kick,msg,give}
 *   PUT  accounts/:id (rep / credit / coins ± and role)
 *
 * Every admin write is recorded in admin_log by api.ts (method, route, body, status).
 */
import { closeSync, existsSync, openSync, readSync, readdirSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { type ApiContext, counters, readJson, send, str } from './api';
import { FOREVER } from './store';
import { ITEM_BY_ID } from '@cziu/shared';

/** The last `max` bytes of a log file, whole lines only. */
function tail(file: string, max = 4 * 1024 * 1024): string[] {
  if (!existsSync(file)) return [];
  const size = statSync(file).size;
  const from = Math.max(0, size - max);
  const buf = Buffer.alloc(size - from);
  const fd = openSync(file, 'r');
  try { readSync(fd, buf, 0, buf.length, from); } finally { closeSync(fd); }
  const lines = buf.toString('utf8').split('\n').filter(Boolean);
  if (from > 0) lines.shift();
  return lines;
}

/** Log days on disk for a prefix (chat-20261104.log → 20261104), newest first. */
function days(dir: string, prefix: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).map((f) => new RegExp(`^${prefix}-(\\d{8})\\.log$`).exec(f)?.[1]).filter((d): d is string => !!d).sort().reverse();
}

const utcDay = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');
const dayParam = (url: URL) => (/^\d{8}$/.test(url.searchParams.get('day') ?? '') ? url.searchParams.get('day')! : utcDay());

/** minutes → until (ms): 0 = lift, < 0 = forever */
const untilOf = (minutes: number) => (minutes === 0 ? 0 : minutes < 0 ? FOREVER : Date.now() + minutes * 60_000);

/** false = not one of these routes. */
export async function handleAdmin(req: IncomingMessage, res: ServerResponse, ctx: ApiContext, sub: string, m: string, url: URL): Promise<boolean | void> {
  const { store, game } = ctx;
  const nid = Number(/\/(\d+)(?:\/[a-z]+)?$/.exec(sub)?.[1]);
  const action = /\/([a-z]+)$/.exec(sub)?.[1] ?? '';

  // ------------------------------------------------------------------------------------------- 概览
  if (sub === 'overview' && m === 'GET') {
    const online = ctx.online();
    return send(res, 200, {
      ...game.overview(), feedbackNew: store.newFeedback(),
      online: { players: online.length, accounts: online.filter((p) => p.acct).length, guests: online.filter((p) => !p.acct).length },
      server: ctx.stats(), counters, uptimeS: Math.round(process.uptime()),
      chatToday: tail(join(ctx.logDir, `chat-${utcDay()}.log`)).length,
      errorsToday: tail(join(ctx.logDir, `client-errors-${utcDay()}.log`)).length,
    });
  }

  if (sub === 'places' && m === 'GET') return send(res, 200, game.places());

  // ------------------------------------------------------------------------------------------- 在线玩家
  if (sub === 'online' && m === 'GET') return send(res, 200, ctx.online());
  if (/^online\/\d+\/(kick|msg)$/.test(sub) && m === 'POST') {
    const b = await readJson(req);
    if (action === 'msg') {
      const text = str(b?.text, 120);
      if (!text) return send(res, 400, { error: '写点内容' });
      return ctx.tell({ pid: nid }, text) ? send(res, 200, { ok: true }) : send(res, 404, { error: '这个玩家已经不在线了' });
    }
    return ctx.kick({ pid: nid }, str(b?.reason, 60)) ? send(res, 200, { ok: true }) : send(res, 404, { error: '这个玩家已经不在线了' });
  }

  // ------------------------------------------------------------------------------------------- 账号
  if (sub === 'accounts' && m === 'GET') {
    const sp = url.searchParams;
    const r = game.accounts(str(sp.get('q'), 40), { filter: sp.get('filter') ?? '', sort: sp.get('sort') ?? '', offset: Number(sp.get('offset')) || 0 });
    const on = ctx.onlineAccounts();
    return send(res, 200, { ...r, rows: r.rows.map((a) => ({ ...(a as object), line: on.get((a as { id: number }).id) ?? 0 })) });
  }
  if (/^accounts\/\d+$/.test(sub) && m === 'GET') {
    const a = game.adminAccount(nid);
    if (!a) return send(res, 404, { error: '没有这个账号' });
    return send(res, 200, { ...a, sessions: store.sessions(nid), online: ctx.online().filter((p) => p.acct === nid) });
  }
  if (/^accounts\/\d+$/.test(sub) && m === 'PUT') {
    const b = await readJson(req);
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);
    const reason = str(b?.reason, 60);
    const ch = { rep: num(b?.rep), credit: num(b?.credit), coins: num(b?.coins) };
    if (!game.adjust(nid, { ...ch, role: typeof b?.role === 'string' ? b.role : undefined, reason })) return send(res, 404, { error: '没有这个账号' });
    const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`);
    const parts = [ch.rep ? `声望 ${sign(ch.rep)}` : '', ch.credit ? `信用 ${sign(ch.credit)}` : '', ch.coins ? `校园币 ${sign(ch.coins)}` : ''].filter(Boolean);
    ctx.selfChanged(nid, parts.length ? `管理员调整：${parts.join(' · ')}${reason ? `（${reason}）` : ''}` : undefined);
    return send(res, 200, { ok: true });
  }
  if (/^accounts\/\d+\/[a-z]+$/.test(sub) && m === 'POST') {
    const b = await readJson(req);
    const reason = str(b?.reason, 60);
    const minutes = typeof b?.minutes === 'number' && Number.isFinite(b.minutes) ? Math.round(b.minutes) : 0;
    switch (action) {
      case 'ban': {
        if (!store.setBan(nid, untilOf(minutes), reason)) return send(res, 404, { error: '没有这个账号' });
        if (minutes !== 0) ctx.kick({ acct: nid }, `账号被封禁${reason ? `（${reason}）` : ''}`);
        return send(res, 200, { ok: true });
      }
      case 'mute': {
        if (!store.setMute(nid, untilOf(minutes), reason)) return send(res, 404, { error: '没有这个账号' });
        ctx.tell({ acct: nid }, minutes === 0 ? '你的禁言已解除' : store.muted(nid) ?? '你被禁言了');
        return send(res, 200, { ok: true });
      }
      case 'rename': {
        const name = ctx.cleanName(b?.name);
        if (!name) return send(res, 400, { error: '这个名字用不了' });
        if (!store.setName(nid, name)) return send(res, 400, { error: '这个名字已经被别的账号占用了' });
        const acct = store.row(nid);
        if (acct) ctx.renamed(acct);
        ctx.tell({ acct: nid }, `你的名字被管理员改成了「${name}」${reason ? `（${reason}）` : ''}`);
        return send(res, 200, { ok: true });
      }
      case 'password': {
        const pass = store.resetPassword(nid);
        if (!pass) return send(res, 404, { error: '没有这个账号' });
        // only in this response, never in the admin log (api.ts logs the request, not the answer)
        return send(res, 200, { ok: true, password: pass });
      }
      case 'kick':
        return send(res, 200, { ok: true, n: ctx.kick({ acct: nid }, reason) });
      case 'msg': {
        const text = str(b?.text, 120);
        if (!text) return send(res, 400, { error: '写点内容' });
        return ctx.tell({ acct: nid }, text) ? send(res, 200, { ok: true }) : send(res, 404, { error: '他现在不在线' });
      }
      case 'give': {
        // 第九批: hand out an item (活动奖励、补偿)
        const item = typeof b?.item === 'string' ? b.item : '';
        const n = typeof b?.n === 'number' && Number.isFinite(b.n) ? Math.max(1, Math.min(99, Math.round(b.n))) : 1;
        if (!ITEM_BY_ID[item]) return send(res, 400, { error: '没有这个物品' });
        if (!store.row(nid)) return send(res, 404, { error: '没有这个账号' });
        game.give(nid, item, n);
        ctx.selfChanged(nid, `管理员发放：${ITEM_BY_ID[item].name} ×${n}${reason ? `（${reason}）` : ''}`);
        return send(res, 200, { ok: true });
      }
    }
    return false;
  }

  // ------------------------------------------------------------------------------------------- 聊天记录 / 客户端错误
  if (sub === 'chat/days' && m === 'GET') return send(res, 200, days(ctx.logDir, 'chat'));
  if (sub === 'chat' && m === 'GET') {
    const q = (url.searchParams.get('q') ?? '').trim();
    const acct = Number(url.searchParams.get('acct')) || 0;
    const scope = url.searchParams.get('scope') ?? '';
    const rows = [];
    // at ip lineN scope playerId name text [acct]
    for (const l of tail(join(ctx.logDir, `chat-${dayParam(url)}.log`)).reverse()) {
      const [at, ip, line, sc, pid, name, text, ac] = l.split('\t');
      if (scope && sc !== scope) continue;
      if (acct && Number(ac) !== acct) continue;
      if (q && !`${name}\t${text}\t${ip}`.includes(q)) continue;
      rows.push({ at, ip, line: Number(line?.slice(4)) || 0, scope: sc, pid: Number(pid), name, text, acct: Number(ac) || null });
      if (rows.length >= 500) break;
    }
    return send(res, 200, rows);
  }
  if (sub === 'errors/days' && m === 'GET') return send(res, 200, days(ctx.logDir, 'client-errors'));
  if (sub === 'errors' && m === 'GET') {
    // grouped by message + source: how often, the last one in full
    const groups = new Map<string, { msg: string; src: string; n: number; first: string; last: string; stack: string; ua: string; build: string; renderer: string; detail: string; kind: string; ips: Set<string> }>();
    for (const l of tail(join(ctx.logDir, `client-errors-${dayParam(url)}.log`))) {
      let e: { at: string; ip: string; msg: string; src: string; stack: string; ua: string; build?: string; renderer?: string; detail?: string; kind?: string };
      try { e = JSON.parse(l); } catch { continue; }
      const build = e.build || /\/assets\/(index-[\w-]+\.js)/.exec(e.src + e.stack)?.[1] || '';
      const kind = /u\.c\.b\.r\.o\.w\.s\.e\.r\/|(?:chrome|moz|safari)-extension:\/\//i.test(e.src + e.stack) ? 'browser' : e.kind && e.kind !== 'unknown' ? e.kind : /\/assets\//.test(e.src + e.stack) ? 'game' : 'unknown';
      const k = `${e.msg}\n${e.src}\n${build}\n${e.renderer ?? ''}`;
      const g = groups.get(k) ?? groups.set(k, { msg: e.msg, src: e.src, n: 0, first: e.at, last: e.at, stack: '', ua: '', build, renderer: e.renderer ?? '', detail: e.detail ?? '', kind, ips: new Set() }).get(k)!;
      g.n++; g.last = e.at; g.stack = e.stack; g.ua = e.ua; g.ips.add(e.ip);
    }
    return send(res, 200, [...groups.values()].sort((a, b) => b.n - a.n).map(({ ips, ...g }) => ({ ...g, players: ips.size })));
  }

  // ------------------------------------------------------------------------------------------- 操作记录
  if (sub === 'log' && m === 'GET') return send(res, 200, store.adminLog(str(url.searchParams.get('q'), 40)));
  return false;
}
