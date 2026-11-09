import type { DatabaseSync } from 'node:sqlite';
import { CANTEEN_NAMES, type CanteenDetail, type CanteenShop } from '@cziu/shared';

const today = (ms = Date.now()) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
const key = (s: string) => s.normalize('NFKC').toLocaleLowerCase().replace(/\s+/gu, '');
type ShopInput = { place: unknown; floor: unknown; name: unknown; note?: unknown };

/** Real shops are added by administrators or approved suggestions; never seed invented businesses. */
export class Canteens {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`
      create table if not exists canteen_shops (
        id integer primary key, place text not null check(place in ('canteen1','canteen2')),
        floor integer not null check(floor in (1,2)), name text not null, name_key text not null,
        note text not null default '', active integer not null default 1, at integer not null,
        unique(place,floor,name_key));
      create table if not exists canteen_reviews (
        id integer primary key, shop integer not null references canteen_shops(id), acct integer not null,
        name text not null, stars integer not null check(stars between 1 and 5), text text not null default '',
        region text not null, at integer not null, day text not null, hidden integer not null default 0,
        unique(shop,acct));
      create index if not exists canteen_reviews_shop on canteen_reviews(shop,hidden,at);
      create table if not exists canteen_requests (
        id integer primary key, acct integer not null, by_name text not null, place text not null,
        floor integer not null check(floor in (1,2)), name text not null, name_key text not null,
        note text not null default '', at integer not null, status text not null default 'pending',
        reply text not null default '', reviewed integer);
      create unique index if not exists canteen_pending_shop on canteen_requests(place,floor,name_key) where status='pending';
    `);
  }

  private input(v: ShopInput) {
    const place = String(v.place ?? ''), floor = v.floor;
    const name = typeof v.name === 'string' ? v.name.normalize('NFKC').trim() : '';
    const note = typeof v.note === 'string' ? v.note.trim() : '';
    if (!Object.hasOwn(CANTEEN_NAMES, place)) return '请选择第一食堂或第二食堂';
    if (floor !== 1 && floor !== 2) return '售餐店铺只允许在 1 楼或 2 楼';
    if ([...name].length < 2 || [...name].length > 24 || /[\p{Cc}\p{Cf}]/u.test(name)) return '店铺名称请填写 2–24 个字';
    if ([...note].length > 100 || /[\p{Cc}\p{Cf}]/u.test(note)) return '位置说明请控制在 100 字以内';
    return { place, floor, name, nameKey: key(name), note };
  }

  list(includeInactive = false): CanteenShop[] {
    return this.db.prepare(`select s.id,s.place,s.floor,s.name,s.note,s.active,
      coalesce(round(avg(r.stars),1),0) avg,count(r.id) n,
      coalesce(round(100.0*sum(case when r.stars>=4 then 1 else 0 end)/count(r.id)),0) satisfied
      from canteen_shops s left join canteen_reviews r on r.shop=s.id and r.hidden=0
      ${includeInactive ? '' : 'where s.active=1'} group by s.id order by s.place,s.floor,s.id`).all() as unknown as CanteenShop[];
  }

  shop(id: number, inactive = false) { return this.list(inactive).find(s => s.id === id); }

  detail(id: number, acct: number, page = 1): CanteenDetail | null {
    const shop = this.shop(id);
    if (!shop) return null;
    page = Math.min(Math.max(1, Math.ceil(shop.n / 10)), Math.max(1, Math.floor(page) || 1));
    const reviews = this.db.prepare(`select r.id,coalesce(a.name,r.name) name,r.stars,r.text,r.at,r.region
      from canteen_reviews r left join accounts a on a.id=r.acct
      where r.shop=? and r.hidden=0 order by r.at desc,r.id desc limit 10 offset ?`).all(id, (page - 1) * 10) as unknown as CanteenDetail['reviews'];
    const mine = acct ? this.db.prepare('select id,name,stars,text,at,region,day,hidden from canteen_reviews where shop=? and acct=?').get(id, acct) as unknown as CanteenDetail['mine'] : null;
    return { shop, reviews, mine: mine ?? null, total: shop.n, page, canEdit: !mine || (!mine.hidden && mine.day !== today()) };
  }

  rate(acct: number, name: string, shop: number, stars: unknown, text: string, region: string): string | null {
    if (!this.shop(shop)) return '这家店铺暂未开放评价';
    if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 1 || stars > 5) return '请选择 1–5 星';
    if ([...text].length > 200) return '评价请控制在 200 字以内';
    const mine = this.db.prepare('select day,hidden from canteen_reviews where shop=? and acct=?').get(shop, acct);
    if (mine?.hidden) return '这条评价已被管理员隐藏，暂时不能修改';
    if (mine?.day === today()) return '今天已经评价过这家店，明天可以更新';
    this.db.prepare(`insert into canteen_reviews(shop,acct,name,stars,text,region,at,day) values(?,?,?,?,?,?,?,?)
      on conflict(shop,acct) do update set name=excluded.name,stars=excluded.stars,text=excluded.text,region=excluded.region,at=excluded.at,day=excluded.day`)
      .run(shop, acct, name, stars, text, region || '地区未知', Date.now(), today());
    return null;
  }

  request(acct: number, byName: string, v: ShopInput): string | number {
    const s = this.input(v); if (typeof s === 'string') return s;
    if (this.db.prepare('select 1 from canteen_shops where place=? and floor=? and name_key=?').get(s.place,s.floor,s.nameKey)) return '这家店已经收录，请在店铺列表中查看；下架店铺可联系管理员';
    if (this.db.prepare("select 1 from canteen_requests where place=? and floor=? and name_key=? and status='pending'").get(s.place,s.floor,s.nameKey)) return '这家店已有待审核的补充申请，无需重复提交';
    if (Number(this.db.prepare('select count(*) n from canteen_requests where acct=? and at>?').get(acct,Date.now()-86400_000)?.n) >= 3) return '24 小时内最多补充 3 家店铺，请等待审核';
    return Number(this.db.prepare('insert into canteen_requests(acct,by_name,place,floor,name,name_key,note,at) values(?,?,?,?,?,?,?,?)')
      .run(acct,byName,s.place,s.floor,s.name,s.nameKey,s.note,Date.now()).lastInsertRowid);
  }

  requests(acct?: number) {
    return acct === undefined ? this.db.prepare('select * from canteen_requests order by (status=\'pending\') desc,id desc limit 300').all()
      : this.db.prepare('select id,place,floor,name,note,at,status,reply from canteen_requests where acct=? order by id desc limit 30').all(acct);
  }

  saveShop(v: ShopInput, id?: number, active = true): string | number {
    const s = this.input(v); if (typeof s === 'string') return s;
    if (id !== undefined && !this.shop(id,true)) return '店铺不存在';
    const duplicate = this.db.prepare('select id from canteen_shops where place=? and floor=? and name_key=?').get(s.place,s.floor,s.nameKey);
    if (duplicate && duplicate.id !== id) return '同一食堂同一楼层已有这家店铺';
    if (id !== undefined) {
      this.db.prepare('update canteen_shops set place=?,floor=?,name=?,name_key=?,note=?,active=? where id=?').run(s.place,s.floor,s.name,s.nameKey,s.note,active?1:0,id);
      return id;
    }
    return Number(this.db.prepare('insert into canteen_shops(place,floor,name,name_key,note,active,at) values(?,?,?,?,?,?,?)').run(s.place,s.floor,s.name,s.nameKey,s.note,active?1:0,Date.now()).lastInsertRowid);
  }

  reviewRequest(id: number, ok: boolean, reply: string, edits: ShopInput): string | number {
    const r = this.db.prepare('select * from canteen_requests where id=?').get(id);
    if (!r || r.status !== 'pending') return '申请不存在或已处理';
    this.db.exec('begin immediate');
    try {
      if (ok) {
        const s = this.saveShop(edits);
        if (typeof s === 'string') { this.db.exec('rollback'); return s; }
      }
      this.db.prepare('update canteen_requests set status=?,reply=?,reviewed=? where id=?').run(ok?'approved':'rejected',reply,Date.now(),id);
      this.db.exec('commit'); return Number(r.acct);
    } catch (e) { this.db.exec('rollback'); throw e; }
  }

  allReviews() {
    return this.db.prepare(`select r.*,coalesce(a.name,r.name) name,s.name shop_name,s.place,s.floor
      from canteen_reviews r join canteen_shops s on s.id=r.shop left join accounts a on a.id=r.acct
      order by r.at desc limit 500`).all();
  }

  hideReview(id: number, hidden: boolean) {
    return this.db.prepare('update canteen_reviews set hidden=? where id=?').run(hidden?1:0,id).changes > 0;
  }
}
