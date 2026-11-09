/**
 * 第九批 #8: everything with a seat can be sat on — benches and sofas (facing us), desk / table / workbench chairs
 * (from behind, facing the desk), auditorium rows. Spots are where the sitter's feet go, in metres; `lift` raises
 * the sprite onto the seat (px). A dorm bunk is lain on (`lie`): the lower bunk at its south end, where the bed's
 * end face shows it, the upper at the north end on top (art/interior.ts bunk).
 */
import type { InteriorFloor, Item } from '@cziu/shared';

export interface Seat {
  x: number;
  y: number;
  /** seen from behind (a desk chair): the sitting-from-behind pose */
  back: boolean;
  lift: number;
  /** what it is (prompt): 长椅、课桌 … */
  what: string;
  /** the furniture kind (课堂、自习 use it) */
  t: string;
  /** lying down (a bunk), not sitting */
  lie?: boolean;
  /** Explicit compass direction for side-facing chairs. */
  facing?: 'left' | 'right';
}

/** Lying in a bunk, the head is drawn over the furniture south of it: depth bump (px) per px of lift. */
export const LIE_DEPTH = 5;
/** px an upper bunk lifts its sleeper (the lower: 5) */
export const UPPER_BUNK = 14;

const WHAT: Record<string, string> = {
  dining_sofa_s: '卡座沙发', dining_sofa_n: '卡座沙发',
  bench: '长椅', sofa: '沙发', sofa_l: '沙发', seats: '座位', desk2: '课桌', table4: '餐桌', pc: '电脑前', workbench: '工作台前',
  office_desk: '办公桌前', read_desk: '阅览桌', meeting: '会议桌', round: '小圆桌', stool: '小凳子', bunk: '床',
  office_desk_e: '办公椅', pc_e: '电脑椅', stool_e: '办公凳',
};

/** px of the furniture sprite (16 px/m) → metres along it from its west edge, +1 px of the canvas margin */
const m = (px: number) => (px + 1) / 16;

export function seatsOf(it: Item): Seat[] {
  const what = WHAT[it.t];
  if (!what) return [];
  const x0 = it.x - it.w / 2, front = it.y + it.d / 2, W = Math.round(it.w * 16);
  const out: Seat[] = [];
  const on = (x: number, y: number, back: boolean, lift: number) => out.push({ x, y, back, lift, what, t: it.t });
  switch (it.t) {
    case 'office_desk_e': case 'pc_e':
      out.push({x:it.x-it.w/2-.45,y:it.y+.08,back:false,lift:0,what,t:it.t,facing:'right'});break;
    case 'stool_e':
      out.push({x:it.x,y:it.y+.08,back:false,lift:3,what,t:it.t,facing:'right'});break;
    case 'dining_sofa_s': for (const dx of [-.75,0,.75]) on(it.x+dx,it.y+.2,false,4); break;
    case 'dining_sofa_n': for (const dx of [-.75,0,.75]) on(it.x+dx,it.y-.2,true,4); break;
    case 'bench': for (const dx of [-0.4, 0.4]) on(it.x + dx, it.y + 0.12, false, 3); break;
    case 'stool': on(it.x, it.y + 0.08, false, 3); break;
    case 'sofa': for (const dx of [-0.45, 0.45]) on(it.x + dx, it.y + 0.2, false, 4); break;
    case 'sofa_l': for (const dx of [-0.6, 0, 0.6]) on(it.x + dx, it.y + 0.2, false, 4); break;
    case 'seats': for (let k = 0; k + 6 <= W; k += 7) on(x0 + m(k + 3), it.y + 0.12, false, 2); break;
    case 'desk2': case 'table4': for (const f of [0.25, 0.75]) on(x0 + m(Math.round(W * f) - 1), front + 0.4, true, 0); break;
    case 'pc': case 'workbench': case 'office_desk': on(it.x, front + 0.4, true, 0); break;
    case 'read_desk': for (let k = 4; k + 6 < W; k += 8) on(x0 + m(k + 3), front + 0.4, true, 0); break;
    case 'meeting': for (let k = 4; k + 6 < W; k += 9) on(x0 + m(k + 3), front + 0.4, true, 0); break;
    case 'round': on(x0 + m(2), front + 0.35, true, 0); break;
    case 'bunk':
      out.push({ x: it.x, y: front - 0.05, back: false, lift: 5, what: '下铺', t: it.t, lie: true });
      out.push({ x: it.x, y: it.y - it.d / 2 + 0.45, back: false, lift: UPPER_BUNK, what: '上铺', t: it.t, lie: true });
      break;
  }
  return out;
}

/** The free seat nearest to (x, y) within r m on this floor (not one somebody's feet are already on). */
export function seatNear(fl: InteriorFloor, x: number, y: number, r = 1.2, taken: { x: number; y: number }[] = []): Seat | null {
  let best: Seat | null = null, bd = r;
  for (const it of fl.items) {
    if (Math.abs(it.x - x) > it.w / 2 + r + 0.5 || Math.abs(it.y - y) > it.d / 2 + r + 0.5) continue;
    for (const s of seatsOf(it)) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d >= bd || taken.some((q) => Math.hypot(q.x - s.x, q.y - s.y) < 0.3)) continue;
      if(s.facing){
        let clear=true;
        for(let k=0,n=Math.max(1,Math.ceil(d/.1));k<=n;k++)if(!fl.open(x+(s.x-x)*k/n,y+(s.y-y)*k/n)){clear=false;break;}
        if(!clear)continue;
      }
      bd = d;
      best = s;
    }
  }
  return best;
}

/** Beside a bunk (within r of its outline, the nearest): its two spots — Space lies in the lower one, E climbs to the
 * upper. By the bed, not the spots: its middle is ~1.2 m from both. */
export function bunkNear(fl: InteriorFloor, x: number, y: number, r = 0.9): { lower: Seat; upper: Seat } | null {
  let best: Item | null = null, bd = r;
  for (const it of fl.items) {
    if (it.t !== 'bunk') continue;
    const d = Math.hypot(Math.max(0, Math.abs(x - it.x) - it.w / 2), Math.max(0, Math.abs(y - it.y) - it.d / 2));
    if (d < bd) { bd = d; best = it; }
  }
  if (!best) return null;
  const [lower, upper] = seatsOf(best);
  return { lower, upper };
}
