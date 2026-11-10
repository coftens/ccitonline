import type { DatabaseSync } from 'node:sqlite';
import { ITEM_BY_ID, farmInputPlan, farmLevel, farmOrderBoxComplete, farmOrderDepositPlan, farmOrderItemCount, farmOrderMerge, farmOrderMissing, farmOrderPickProblem, farmProfessionBonus, type FarmOrder, type FarmOrderItems } from '@cziu/shared';
import type { FarmResult } from './farming';
import type { Game } from './game';

const names = (items: FarmOrderItems) => Object.entries(items).map(([id, n]) => `${id === 'farm_honey' ? '蜂蜜' : ITEM_BY_ID[id]?.name ?? id} ×${n}`).join('、');

/**
 * Items an order holds at the counter. They left the bag and aren't anywhere else, so emptying the box
 * is what makes a refund or a reward single-shot. Callers run inside the farm transaction.
 */
export class FarmOrderBox {
  constructor(private readonly db: DatabaseSync, private readonly game: Game) {
    db.exec(`create table if not exists farm_order_boxes (
      acct integer not null, order_id text not null, item text not null, count integer not null check(count>0),
      primary key(acct,order_id,item)
    )`);
  }

  contents(acct: number, id: string): FarmOrderItems {
    const rows = this.db.prepare('select item,count from farm_order_boxes where acct=? and order_id=?').all(acct, id) as unknown as { item: string; count: number }[];
    return Object.fromEntries(rows.map(r => [r.item, r.count]));
  }

  /** Cargo already left the bag. Caller clears the unique vehicle trip in this same transaction. */
  receiveCargo(acct:number,order:FarmOrder,items:FarmOrderItems):string|null{
    const problem=farmOrderPickProblem(items,order.input,this.contents(acct,order.id),items);if(problem)return problem;
    for(const[item,count]of Object.entries(items))this.db.prepare('insert into farm_order_boxes(acct,order_id,item,count) values(?,?,?,?) on conflict(acct,order_id,item) do update set count=count+excluded.count').run(acct,order.id,item,count);
    return null;
  }

  private bag(acct: number): FarmOrderItems {
    return JSON.parse((this.db.prepare('select bag from accounts where id=?').get(acct) as { bag: string }).bag) as FarmOrderItems;
  }

  private clear(acct: number, id: string) { this.db.prepare('delete from farm_order_boxes where acct=? and order_id=?').run(acct, id); }

  /** Throws if the bag changed under the plan, which rolls the whole request back. */
  private store(acct: number, id: string, items: FarmOrderItems) {
    for (const [item, count] of Object.entries(items)) {
      if (!this.game.take(acct, item, count)) throw Error('Order box ingredients changed');
      this.db.prepare('insert into farm_order_boxes(acct,order_id,item,count) values(?,?,?,?) on conflict(acct,order_id,item) do update set count=count+excluded.count').run(acct, id, item, count);
    }
  }

  /** Everything back to the bag at its own quality. Empty when there was nothing to return. */
  refund(acct: number, id: string): FarmOrderItems {
    const box = this.contents(acct, id);
    for (const [item, count] of Object.entries(box)) this.game.give(acct, item, count);
    this.clear(acct, id);
    return box;
  }

  /** Takes what fits and settles once the box is full. With `picks`, exactly those items or a reason. */
  deposit(acct: number, order: FarmOrder, now: number, picks?: unknown): FarmResult {
    const box = this.contents(acct, order.id), bag = this.bag(acct);
    if (picks !== undefined) { const problem = farmOrderPickProblem(bag, order.input, box, picks); if (problem) return { toast: problem }; }
    const items = picks === undefined ? farmOrderDepositPlan(bag, order.input, box) : picks as FarmOrderItems;
    const stored = farmOrderItemCount(items) > 0, after = farmOrderMerge(box, items);
    if (!stored && !farmOrderBoxComplete(order.input, box)) return { toast: '背包里没有这张单要的食材，已存的还在箱里' };
    if (stored) this.store(acct, order.id, items);
    const missing = farmOrderMissing(order.input, after);
    if (Object.keys(missing).length) return { changed: true, toast: `已存入 ${names(items)}，还差 ${names(missing)}` };
    if (!this.game.claimDailyCompletion(acct, `farm:${order.id}`, order.title, now)) return { changed: stored, toast: '食材已备齐。今天3个每日委托的奖励已领完，明天到采购台结算，存料不会丢' };
    return this.settle(acct, order, now);
  }

  /** The original all-or-nothing delivery: what's in the box counts, and a short bag touches nothing. */
  deliver(acct: number, order: FarmOrder, now: number): FarmResult {
    const plan = farmInputPlan(this.bag(acct), farmOrderMissing(order.input, this.contents(acct, order.id)));
    if (!plan) return { toast: '食材还没有备齐，采购单会继续保留' };
    if (!this.game.claimDailyCompletion(acct, `farm:${order.id}`, order.title, now)) return { toast: '今天3个每日委托的奖励已领完，采购单可留到明天' };
    this.store(acct, order.id, plan.items);
    return this.settle(acct, order, now);
  }

  private settle(acct: number, order: FarmOrder, now: number): FarmResult {
    const plan = farmInputPlan(this.contents(acct, order.id), order.input);
    if (!plan) throw Error('Order box settled while short');
    this.clear(acct, order.id);
    const personal = this.db.prepare('select xp,profession from farm_accounts where acct=?').get(acct) as { xp: number; profession: string | null };
    const professionBonus = farmProfessionBonus(personal.profession as Parameters<typeof farmProfessionBonus>[0], farmLevel(personal.xp), order.coins), total = order.coins + plan.qualityBonus + professionBonus;
    this.game.addCoins(acct, total); this.game.addRep(acct, order.rep, 'quest', order.title); this.game.recordQuestTotal(acct);
    this.db.prepare('update farm_orders set status=?,completed_at=? where acct=? and id=?').run('done', now, acct, order.id);
    return { changed: true, toast: `「${order.title}」已交付，校园币 +${total}${plan.qualityBonus ? `（品质加价${plan.qualityBonus}）` : ''}${professionBonus ? `（专精加价${professionBonus}）` : ''}` };
  }
}
