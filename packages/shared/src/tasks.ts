import { GRADUATE, JOB_BY_ID, MYSTERIES, RECIPE_BY_ID } from './semester';
import { ITEM_BY_ID, QUEST_BY_ID, placeName, type SelfState } from './play';
import type { CampusMeta } from './world';
import type { WView } from './protocol';
import { FARM_DELIVERY_POINTS } from './farming';
import { farmIngredientCount } from './farmProgression';
import { farmOrderItemCount } from './farmOrderBox';
import { canteenShiftObjective } from './canteenShifts';

export interface TaskEntry {
  id: string; kind: 'story' | 'main' | 'side' | 'daily' | 'job'; category: string; rank: number;
  title: string; objective: string; detail?: string; place?: string; point?: { x: number; y: number }; paused?: boolean;
}

/** Only accepted, unfinished work belongs in the world tracker; ranking is stable across refreshes. */
export function taskEntries(self: SelfState | null, wonder: WView | null, meta: CampusMeta, job?: string | null): TaskEntry[] {
  if (!self) return [];
  const out: TaskEntry[] = [], s = self.sem;
  if (wonder?.access.unlocked && (wonder.run || wonder.participation === 'investigating' || wonder.participation === 'paused')) {
    const r = wonder.run, pre = wonder.pre;
    out.push({ id: 'wonders', kind: 'story', category: '大型剧情', rank: 0, title: r ? `七不思议 · 第 ${r.ch} 章` : '七不思议 · 校园调查',
      objective: wonder.participation === 'paused' ? '已暂停 · 点击继续调查' : r?.act[0]?.title ?? pre?.steps[0]?.title ?? '入社考核完成，前往文博楼 502 准备剧情',
      detail: r ? `${r.act.length} 个当前目标 · ${r.members.length} 人队伍` : `入社考核 ${pre?.count ?? 0} / ${pre?.total ?? 6}`,
      paused: wonder.participation === 'paused', place: r?.act[0]?.at?.b ?? pre?.steps[0]?.at?.b ?? 'jxl_a' });
  }
  const accepted = s.objectives ?? [];
  if (accepted.includes('semester') && !s.graduated) {
    const solved = MYSTERIES.filter(m => (s.myst[m.id] ?? 0) >= m.steps.length).length;
    out.push({ id: 'semester', kind: 'main', category: '学期主线', rank: 1, title: '常信奇妙学期',
      objective: `学分 ${s.credits} / ${GRADUATE.credits} · 校园谜题 ${solved} / ${MYSTERIES.length}`, detail: '完成毕业条件后到行政楼参加典礼', place: 'admin' });
  }
  if (wonder?.access.unlocked) for (const m of MYSTERIES) {
    const step = s.myst[m.id] ?? 0;
    if (!accepted.includes(`myst:${m.id}`) || step >= m.steps.length) continue;
    const st = m.steps[step];
    out.push({ id: `myst:${m.id}`, kind: 'side', category: '校园支线', rank: 2, title: m.title, objective: st.hint,
      detail: `线索 ${step} / ${m.steps.length}${st.when ? ` · ${st.when[0]}–${st.when[1]}` : ''}`, place: st.where.b,
      point: st.where.b ? undefined : { x: st.where.x, y: st.where.y }, paused: wonder.participation !== 'investigating' });
  }
  if (accepted.includes('donate')) out.push({ id: 'donate', kind: 'side', category: '校园支线', rank: 2, title: '给猫咪一个家',
    objective: self.bag.cat_bed ? '带猫窝到救助站交给志愿者' : '制作一个猫窝：纸板 ×2、布头、胶带', place: 'rescue_station' });
  for (const id of accepted.filter(id => id.startsWith('craft:'))) {
    const r = RECIPE_BY_ID[id.slice(6)]; if (!r) continue;
    out.push({ id, kind: 'side', category: '制作委托', rank: 2, title: `制作${ITEM_BY_ID[r.out]?.name ?? r.out}`,
      objective: Object.entries(r.need).map(([item, n]) => `${ITEM_BY_ID[item]?.name} ${Math.min(self.bag[item] ?? 0, n)}/${n}`).join(' · '),
      detail: r.at === 'bench' ? '收齐后前往实训楼工作台合成' : '收齐后在手账中合成', place: r.at === 'bench' ? 'sx_a' : undefined });
  }
  for (const q of self.quests) {
    if (q.step !== 1 && q.step !== 2) continue;
    const t = QUEST_BY_ID[q.tpl]; if (!t) continue;
    const place = q.step === 1 ? q.from : q.to;
    out.push({ id: `daily:${q.slot}`, kind: 'daily', category: '每日委托', rank: 3, title: t.title,
      objective: `${q.step === 1 ? '前往' : '送到'}${placeName(meta, place)}${q.step === 1 ? `领取${ITEM_BY_ID[t.item]?.name}` : `，交付${ITEM_BY_ID[t.item]?.name}`}`,
      detail: `${q.step} / 2 · ${q.coins} 校园币`, place });
  }
  for(const order of self.farmOrders?.active??[]){
    const point=FARM_DELIVERY_POINTS.find(p=>p.place===order.place);
    out.push({id:`farm-order:${order.id}`,kind:'daily',category:'食堂采购',rank:3,title:order.title,
      objective:Object.entries(order.input).map(([id,n])=>`${id==='farm_honey'?'蜂蜜（任意）':ITEM_BY_ID[id]?.name??id} ${Math.min(farmIngredientCount(self.bag,id)+farmIngredientCount(order.box??{},id),n)}/${n}`).join(' · '),
      detail:`${order.box?`已存 ${farmOrderItemCount(order.box)}/${farmOrderItemCount(order.input)} 份 · `:''}${order.coins} 校园币 · 接单后跨日保留`,place:order.place,point:point?{x:point.x,y:point.y}:undefined});
  }
  const shift=self.canteenShift?.active;
  if(shift)out.push({id:`canteen-shift:${shift.id}`,kind:'daily',category:'食堂班次',rank:3,title:shift.dish.title,
    objective:canteenShiftObjective(shift,self.bag,self.canteenShift!.at),detail:shift.path==='own'?'自产补货 · 开班前取消可退料':'备用供货 · 材料不进背包',place:shift.place});
  if (job && JOB_BY_ID[job]) out.push({ id: `job:${job}`, kind: 'job', category: '勤工俭学', rank: 4, title: JOB_BY_ID[job].name,
    objective: '本班工作进行中 · 完成小游戏后结算', detail: '提前离开本班不计报酬' });
  return out.sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
}
