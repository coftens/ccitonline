/**
 * 第八批 HTTP routes under /campus/api (the WebSocket carries what needs the player's position live: petting,
 * errands, shops; this is the rest):
 *
 *   GET  animals · animals/:id · photos/:id · ratings/:place
 *   POST animals (登记, photo as base64) · animals/:id/{proposals,votes,comments,photos,reports} · photos/:id/like
 *   POST ratings/:place · me/student          GET bestiary
 *   admin: play · students · reports · photos · photo/:id · animals · proposals · comments · ratings (accounts: api-admin.ts)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type ApiContext, bearer, limited, readJson, send, str, ipOf } from './api';
import { CANTEENS, type Field } from './game';
import { handleCanteens } from './api-canteens';

const PHOTO_JSON = 1100 * 1024;

const b64 = (v: unknown): Buffer | null => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/^data:image\/[a-z]+;base64,/, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(s)) return null;
  return Buffer.from(s, 'base64');
};

/** false = not one of these routes (the caller goes on). */
export async function handlePlay(req: IncomingMessage, res: ServerResponse, ctx: ApiContext, route: string, m: string, url: URL, admin: boolean): Promise<boolean | void> {
  if ((await handleCanteens(req, res, ctx, route, m, url, admin)) !== false) return;
  const { game, store } = ctx;
  const ip = ipOf(req);
  const id = Number(/\/(\d+)(?:\/[a-z]+)?$/.exec(route)?.[1]);
  const who = () => store.session(bearer(req));

  // ------------------------------------------------------------------------------------------------ admin
  if (admin) {
    const sub = route.slice('admin/'.length);
    const nid = Number(/\/(\d+)$/.exec(sub)?.[1]);
    if (sub === 'play' && m === 'GET') return send(res, 200, game.counts());
    if (sub === 'students' && m === 'GET') return send(res, 200, game.students(url.searchParams.get('status') ?? 'pending'));
    if (/^students\/\d+$/.test(sub) && m === 'PUT') {
      const b = await readJson(req);
      const acct = game.reviewStudent(nid, !!b?.ok, str(b?.note, 60));
      if (acct === null) return send(res, 404, { error: '没有这条申请（或已处理）' });
      ctx.selfChanged(acct, b?.ok ? '本校学生认证通过了！现在可以评价食堂、登记小动物了' : '本校学生认证没有通过，可以重新提交');
      return send(res, 200, { ok: true });
    }
    if (sub === 'reports' && m === 'GET') return send(res, 200, game.reports(url.searchParams.get('status') ?? 'pending'));
    if (/^reports\/\d+$/.test(sub) && m === 'PUT') {
      const b = await readJson(req);
      const r = game.review(nid, !!b?.ok);
      ctx.animalsChanged(r.changed, r.gone);
      // their 图鉴 moved to the one kept
      for (const acct of r.bonded) ctx.selfChanged(acct);
      return send(res, 200, { ok: true, gone: r.gone });
    }
    if (sub === 'photos' && m === 'GET') return send(res, 200, game.photos(url.searchParams.get('status') ?? 'pending'));
    if (/^photo\/\d+$/.test(sub) && m === 'GET') {
      const p = game.photo(nid, 0, true);
      if (!p) return send(res, 404, { error: 'no photo' });
      res.writeHead(200, { 'content-type': p.mime, 'cache-control': 'no-store' });
      res.end(p.data);
      return;
    }
    if (/^photos\/\d+$/.test(sub) && m === 'PUT') {
      const b = await readJson(req);
      const st = ['ok', 'hidden', 'pending'].includes(String(b?.status)) ? (String(b!.status) as 'ok' | 'hidden' | 'pending') : null;
      if (!st) return send(res, 400, { error: 'bad status' });
      ctx.animalsChanged([game.setPhoto(nid, st)]);
      return send(res, 200, { ok: true });
    }
    if (sub === 'animals' && m === 'GET') return send(res, 200, game.adminAnimals());
    if (/^animals\/\d+$/.test(sub) && m === 'PUT') {
      const b = await readJson(req);
      const name = b?.name !== undefined ? ctx.cleanName(b.name) : undefined;
      if (b?.name !== undefined && !name) return send(res, 400, { error: '名字用不了' });
      const r = game.adminAnimal(nid, { hidden: b?.hidden === undefined ? undefined : !!b.hidden, name: name ?? undefined, fine: !!b?.fine });
      if (!r) return send(res, 404, { error: 'no such animal' });
      ctx.animalsChanged(r.rec ? [r.rec] : [], r.gone ? [nid] : []);
      if (b?.fine && r.by) ctx.selfChanged(r.by, '你登记的小动物信息被管理员下架，信用 −5');
      return send(res, 200, { ok: true });
    }
    for (const t of ['proposals', 'comments'] as const) {
      if (sub === t && m === 'GET') return send(res, 200, game.texts(t));
      if (sub.startsWith(`${t}/`) && /\d+$/.test(sub) && m === 'PUT') {
        const b = await readJson(req);
        ctx.animalsChanged([game.hideText(t, nid, !!b?.hidden)]);
        return send(res, 200, { ok: true });
      }
    }
    if (sub === 'ratings' && m === 'GET') return send(res, 200, game.allRatings());
    if (/^ratings\/\d+$/.test(sub) && m === 'PUT') {
      const b = await readJson(req);
      return game.hideRating(nid, !!b?.hidden) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'no such rating' });
    }
    return false;
  }

  // ------------------------------------------------------------------------------------------------ public reads
  if (m === 'GET' && route === 'animals') return send(res, 200, game.animals());
  if (m === 'GET' && /^animals\/\d+$/.test(route)) {
    const d = game.detail(id, who()?.id ?? 0);
    return d ? send(res, 200, d) : send(res, 404, { error: '找不到它' });
  }
  if (m === 'GET' && /^photos\/\d+$/.test(route)) {
    const p = game.photo(id, who()?.id ?? 0);
    if (!p) return send(res, 404, { error: 'no photo' });
    res.writeHead(200, { 'content-type': p.mime, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' });
    res.end(p.data);
    return;
  }
  if (m === 'GET' && /^ratings\/[a-z0-9_]+$/.test(route)) {
    const place = route.slice('ratings/'.length);
    if (!CANTEENS.includes(place)) return send(res, 404, { error: '这里不能评价' });
    return send(res, 200, game.ratings(place, who()?.id));
  }

  // ------------------------------------------------------------------------------------------------ logged in
  const isPlay = /^(animals(\/\d+\/(proposals|votes|comments|photos|reports))?|photos\/\d+\/like|ratings\/[a-z0-9_]+|me\/student|bestiary)$/.test(route);
  if (!isPlay) return false;
  const acct = who();
  if (!acct) return send(res, 401, { error: '登录后才能这么做' });
  if (limited(`play:${acct.id}`, 60, 60_000) || limited(`playip:${ip}`, 120, 60_000)) return send(res, 429, { error: '操作太频繁了，歇一会儿' });
  const name = acct.name;

  if (m === 'GET' && route === 'bestiary') return send(res, 200, game.bestiary(acct.id));

  if (m === 'POST' && route === 'me/student') {
    if (limited(`student:${acct.id}`, 12, 600_000) || limited(`studentip:${ip}`, 60, 600_000)) return send(res, 429, { error: '认证尝试过于频繁，请 10 分钟后再试' });
    const b = await readJson(req);
    const school = str(b?.school, 30);
    if (ctx.cleanText(school) !== school) return send(res, 400, { error: '学院信息中有不合适的文字，请修改后再提交' });
    const result = game.verifyStudent(acct.id, str(b?.name, 80), str(b?.sid, 80), school, b?.manualReview === true);
    if ('error' in result) return send(res, 400, result);
    if (result.status === 'mismatch' && typeof b?.manualReview !== 'boolean') return send(res, 409, { error: `${result.message}请刷新页面，再选择是否提交管理员审核。` });
    if (result.status !== 'mismatch') ctx.selfChanged(acct.id, result.message);
    return send(res, 200, { ...result, ...(result.status !== 'mismatch' ? { self: game.state(acct.id) } : {}) });
  }

  if (m === 'POST' && route.startsWith('ratings/')) return send(res, 409, { error: '食堂评价已升级，请刷新页面后选择具体店铺评价' });

  if (m === 'POST' && route === 'animals') {
    const b = await readJson(req, PHOTO_JSON);
    if (!b) return send(res, 400, { error: '照片太大了，换一张小一点的' });
    const pos = ctx.playerPos(acct.id);
    if (!pos) return send(res, 400, { error: '要在游戏里走到小动物救助站再登记' });
    const r = game.adopt(acct.id, name, {
      species: String(b.species), coat: String(b.coat), collar: String(b.collar), persona: String(b.persona), zone: String(b.zone),
      name: ctx.cleanName(b.name) ?? '', intro: ctx.cleanText(str(b.intro, 80)),
    }, b64(b.photo), pos);
    if (typeof r === 'string') return send(res, 400, { error: r });
    ctx.animalsChanged([r]);
    ctx.selfChanged(acct.id, `登记成功！「${r.name}」出现在${r.zone === 'station' ? '救助站' : '它常去的地方'}了 · 照片审核后公开`);
    ctx.broadcast(`「${name}」在救助站登记了新伙伴「${r.name}」`);
    return send(res, 200, r);
  }

  if (m === 'POST' && route === `animals/${id}/proposals`) {
    const b = await readJson(req);
    const field = String(b?.field) as Field;
    const text = field === 'name' ? ctx.cleanName(b?.text) ?? '' : field === 'persona' ? str(b?.text, 12) : ctx.cleanText(str(b?.text, 80));
    const r = game.propose(acct.id, name, id, field, text);
    if (typeof r === 'string') return send(res, 400, { error: r });
    ctx.animalsChanged([r.rec]);
    return send(res, 200, game.detail(id, acct.id));
  }
  if (m === 'POST' && route === `animals/${id}/votes`) {
    const b = await readJson(req);
    const r = game.vote(acct.id, id, Number(b?.proposal));
    if (typeof r === 'string') return send(res, 400, { error: r });
    ctx.animalsChanged([r]);
    return send(res, 200, game.detail(id, acct.id));
  }
  if (m === 'POST' && route === `animals/${id}/comments`) {
    const b = await readJson(req);
    const err = game.comment(acct.id, name, id, ctx.cleanText(str(b?.text, 60)));
    if (err) return send(res, 400, { error: err });
    return send(res, 200, game.detail(id, acct.id));
  }
  if (m === 'POST' && route === `animals/${id}/photos`) {
    const b = await readJson(req, PHOTO_JSON);
    const buf = b64(b?.photo);
    if (!buf) return send(res, 400, { error: '照片读不出来' });
    const r = game.addPhoto(acct.id, name, id, buf);
    if (typeof r === 'string') return send(res, 400, { error: r });
    return send(res, 200, game.detail(id, acct.id));
  }
  if (m === 'POST' && route === `animals/${id}/reports`) {
    const b = await readJson(req);
    const err = game.report(acct.id, name, id, String(b?.kind), Number(b?.dupOf) || null, ctx.cleanText(str(b?.text, 100)));
    if (err) return send(res, 400, { error: err });
    return send(res, 200, { ok: true });
  }
  if (m === 'POST' && /^photos\/\d+\/like$/.test(route)) {
    const b = await readJson(req);
    const r = game.likePhoto(acct.id, id, b?.on !== false);
    if (typeof r === 'string') return send(res, 400, { error: r });
    ctx.animalsChanged([r]);
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'not found' });
}



