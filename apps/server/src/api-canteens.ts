import type { IncomingMessage, ServerResponse } from 'node:http';
import { bearer, ipOf, limited, readJson, send, str, type ApiContext } from './api';
import { reviewRegion } from './reviewRegion';
import { reviewIp } from './reviewIp';

export async function handleCanteens(req: IncomingMessage, res: ServerResponse, ctx: ApiContext, route: string, method: string, url: URL, admin: boolean): Promise<boolean | void> {
  const { game, store } = ctx, c = game.canteens;
  const match = /^(?:admin\/)?canteen\/(shops|requests|reviews)(?:\/(\d+))?$/.exec(route);
  if (!match) return false;
  const kind = match[1], id = Number(match[2] || 0);
  const acct = store.session(bearer(req));
  if (admin) {
    if (method === 'GET') return send(res,200,kind==='shops'?c.list(true):kind==='requests'?c.requests():c.allReviews());
    const b = await readJson(req); if (!b) return send(res,400,{error:'请检查提交内容'});
    const fields = { place:b.place, floor:b.floor, name:ctx.cleanText(str(b.name,25)), note:ctx.cleanText(str(b.note,101)) };
    if (kind === 'shops' && (method === 'POST' && !id || method === 'PUT' && id)) {
      const result = c.saveShop(fields,id || undefined,b.active !== false);
      return typeof result === 'string' ? send(res,400,{error:result}) : send(res,200,{id:result});
    }
    if (kind === 'requests' && method === 'PUT' && id && typeof b.ok === 'boolean') {
      const result = c.reviewRequest(id,b.ok,str(b.reply,100),fields);
      if (typeof result === 'string') return send(res,400,{error:result});
      ctx.selfChanged(result,b.ok?'你补充的食堂店铺已通过审核':'店铺补充申请已处理，可在“我的补充”查看结果');
      return send(res,200,{ok:true});
    }
    if (kind === 'reviews' && method === 'PUT' && id && typeof b.hidden === 'boolean') return c.hideReview(id,b.hidden) ? send(res,200,{ok:true}) : send(res,404,{error:'评价不存在'});
    return send(res,400,{error:'请求内容不正确'});
  }
  if (route.startsWith('admin/')) return false;
  if (kind === 'shops' && method === 'GET') {
    if (!id) return send(res,200,c.list());
    const result = c.detail(id,acct?.id ?? 0,Number(url.searchParams.get('page') ?? 1));
    return result ? send(res,200,result) : send(res,404,{error:'这家店铺暂未开放'});
  }
  if (!acct) return send(res,401,{error:'登录后才能操作'});
  if (kind === 'requests' && method === 'GET' && !id) return send(res,200,c.requests(acct.id));
  if (method !== 'POST') return send(res,404,{error:'未找到这个入口'});
  if (limited(`canteen:${acct.id}`,20,60_000) || limited(`canteenip:${ipOf(req)}`,60,60_000)) return send(res,429,{error:'操作太频繁，请稍后再试'});
  const gate = game.gate(acct.id,'rate'); if (gate) return send(res,400,{error:gate});
  const b = await readJson(req); if (!b) return send(res,400,{error:'请检查提交内容'});
  if (kind === 'requests' && !id) {
    const result = c.request(acct.id,acct.name,{place:b.place,floor:b.floor,name:ctx.cleanText(str(b.name,25)),note:ctx.cleanText(str(b.note,101))});
    return typeof result === 'string' ? send(res,400,{error:result}) : send(res,200,{id:result});
  }
  if (kind === 'shops' && id) {
    const shop = c.shop(id); if (!shop) return send(res,404,{error:'这家店铺暂未开放'});
    const pos = ctx.playerPos(acct.id);
    if (!pos || (pos.b ? pos.b !== shop.place || (pos.f ?? 0) > 1 : !game.at(pos,shop.place))) return send(res,400,{error:'到这座食堂的门口或一、二楼再评价吧'});
    const error = c.rate(acct.id,acct.name,id,b.stars,ctx.cleanText(str(b.text,201)),await reviewRegion(reviewIp(req)));
    if (error) return send(res,400,{error});
    const rep = game.once(acct.id,`rate:${shop.place}`) ? game.addRep(acct.id,2,'rate',shop.place) : 0;
    ctx.selfChanged(acct.id,`评价已保存${rep ? ` · 声望 +${rep}` : ''}`);
    return send(res,200,c.detail(id,acct.id));
  }
  return send(res,404,{error:'未找到这个入口'});
}
