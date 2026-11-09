import Phaser from 'phaser';
import { CLASS_BY_KEY, type CampusLabel, type CampusTime, type World } from '@cziu/shared';
import { PX_PER_M } from '../art/ground';

const TRACK = CLASS_BY_KEY.track?.id ?? 11;
const WATER = CLASS_BY_KEY.water?.id ?? 9;

function store<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ }
}

export const fmtTime = (ms: number) => {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
};

/**
 * 田径场跑一圈计时 (策划案 §4.1): stepping onto the track starts the clock; the angle swept round the field's
 * centre is summed while on the track, and a full turn (plus at least 300 m of running) is a lap. Leaving the
 * track for more than a few seconds drops the attempt.
 */
export class LapTimer {
  private readonly cx: number;
  private readonly cy: number;
  private run: { t0: number; a: number; swept: number; dist: number; lx: number; ly: number; offAt: number } | null = null;
  best: number = store<number>('cziu.lap', 0);

  constructor(private readonly world: World) {
    // the stadium: the biggest running-track ring
    const ring = [...(world.meta.trackLines ?? [])].sort((a, b) => b.length - a.length)[0] ?? [[0, 0]];
    this.cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    this.cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  }

  /** Returns a line to show when something happened (start / lap / dropped). */
  update(x: number, y: number, now: number): { text: string; sub?: string; ms?: number } | null {
    const on = this.world.classAt(x, y) === TRACK;
    const a = Math.atan2(y - this.cy, x - this.cx);
    const r = this.run;
    if (!r) {
      if (!on) return null;
      this.run = { t0: now, a, swept: 0, dist: 0, lx: x, ly: y, offAt: 0 };
      return { text: '跑圈计时开始', sub: this.best ? `沿跑道跑一圈 · 最好成绩 ${fmtTime(this.best)}` : '沿跑道跑一整圈，自动计时' };
    }
    if (!on) {
      if (!r.offAt) r.offAt = now;
      else if (now - r.offAt > 4000) {
        this.run = null;
        return r.dist > 40 ? { text: '离开跑道，这一圈不算了' } : null;
      }
      return null;
    }
    r.offAt = 0;
    let d = a - r.a;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    r.swept += d;
    r.a = a;
    r.dist += Math.hypot(x - r.lx, y - r.ly);
    r.lx = x; r.ly = y;
    if (Math.abs(r.swept) >= 2 * Math.PI && r.dist > 300) {
      const t = now - r.t0;
      const pb = !this.best || t < this.best;
      if (pb) { this.best = t; save('cziu.lap', t); }
      this.run = { t0: now, a, swept: 0, dist: 0, lx: x, ly: y, offAt: 0 };
      return { text: `一圈 ${fmtTime(t)}${pb ? ' · 新纪录！' : ''}`, sub: `${Math.round(r.dist)} m · 最好成绩 ${fmtTime(this.best)}`, ms: t };
    }
    return null;
  }

  /** "0:42.1" while a lap is being run. */
  live(now: number): string | null {
    return this.run && this.run.dist > 5 ? fmtTime(now - this.run.t0) : null;
  }
}

/**
 * 打水漂 at the water's edge: a pebble flies out the way the player faces and bounces on the surface, each
 * hop shorter, leaving rings, until it runs out of speed (or reaches the other bank).
 */
export function skipStone(scene: Phaser.Scene, world: World, x: number, y: number, dx: number, dy: number, done: (n: number, best: number) => void) {
  let hops = 1;
  const r = Math.random();
  hops = r < 0.12 ? 0 : 1 + Math.floor(Math.pow(Math.random(), 0.8) * 9);
  const stone = scene.add.rectangle(x * PX_PER_M, y * PX_PER_M - 14, 3, 3, 0x6e6a64).setStrokeStyle(1, 0x2b2420).setDepth(1e6 - 30);
  let px = x, py = y, step = 4.5, n = 0;
  const ring = (rx: number, ry: number) => {
    const e = scene.add.ellipse(rx * PX_PER_M, ry * PX_PER_M, 4, 2).setStrokeStyle(1, 0xeaf6ff, 0.9).setDepth(ry * PX_PER_M - 2);
    scene.tweens.add({ targets: e, scaleX: 6, scaleY: 6, alpha: 0, duration: 1100, onComplete: () => e.destroy() });
  };
  const next = () => {
    const nx = px + dx * step, ny = py + dy * step;
    const wet = world.classAt(nx, ny) === WATER;
    const last = n >= hops || !wet;
    scene.tweens.add({
      targets: stone, x: nx * PX_PER_M, duration: 120 + step * 40,
      onUpdate: (tw) => {
        const k = tw.progress;
        stone.y = (py + (ny - py) * k) * PX_PER_M - Math.sin(k * Math.PI) * step * 3 - (n === 0 ? 14 * (1 - k) : 0);
      },
      onComplete: () => {
        px = nx; py = ny;
        if (wet) ring(nx, ny);
        if (last || !wet) {
          // the final plop
          if (wet) scene.time.delayedCall(80, () => ring(nx, ny));
          stone.destroy();
          const counted = wet ? n : Math.max(0, n - 1);
          const best = Math.max(counted, store<number>('cziu.skip', 0));
          save('cziu.skip', best);
          done(counted, best);
          return;
        }
        n++;
        step *= 0.78;
        next();
      },
    });
  };
  next();
}

/** True when there is open water within reach in front of the player. */
export function waterAhead(world: World, x: number, y: number, dx: number, dy: number): boolean {
  for (let d = 0.8; d <= 3; d += 0.4) if (world.classAt(x + dx * d, y + dy * d) === WATER) return true;
  return false;
}

/** 二食堂「今日推荐」: a dish of the day, the same for everyone (by date). */
const DISHES = [
  '红烧大排饭（加一勺卤汁）', '番茄炒蛋盖浇饭', '麻辣香锅（微辣起步）', '常州银丝面', '酸菜鱼套餐', '黄焖鸡米饭', '鸡腿饭 + 例汤',
  '牛肉拉面（多放香菜）', '糖醋里脊', '回锅肉', '小馄饨 + 蟹壳黄', '水煎包', '咖喱鸡排饭', '烤冷面', '扬州炒饭', '宫保鸡丁',
  '鱼香肉丝', '土豆牛腩', '砂锅米线', '煎饼果子（加两个蛋）',
];
const SIDES = ['今天限量，去晚了就没了', '师傅说今天的手特别稳', '据说是期末周续命套餐', '配一杯库迪刚刚好', '吃完记得去天鹅湖消消食'];
export function todayDish(t: CampusTime): string {
  const day = t.day;
  return `${DISHES[(day * 7) % DISHES.length]} · ${SIDES[(day * 3) % SIDES.length]}`;
}

/** 路牌: the nearest named place in each compass direction, with distances. */
export function signpostLines(labels: CampusLabel[], x: number, y: number): string[] {
  const dirs: [string, string, number][] = [['↑', '北', -Math.PI / 2], ['→', '东', 0], ['↓', '南', Math.PI / 2], ['←', '西', Math.PI]];
  const out: string[] = [];
  for (const [arrow, name, a] of dirs) {
    let best: CampusLabel | null = null, bd = Infinity;
    for (const l of labels) {
      if (l.kind !== 'building' && l.kind !== 'landmark' && l.kind !== 'gate') continue;
      const d = Math.hypot(l.x - x, l.y - y);
      if (d < 25 || d > 400) continue;
      let da = Math.atan2(l.y - y, l.x - x) - a;
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      if (Math.abs(da) > Math.PI / 4) continue;
      // prefer what lies straight ahead
      const s = d * (1 + Math.abs(da));
      if (s < bd) { bd = s; best = l; }
    }
    if (best) out.push(`${arrow} 往${name}：${best.name} ${Math.round(Math.hypot(best.x - x, best.y - y) / 10) * 10} m`);
  }
  return out;
}

/** Save what the camera sees as a PNG (樱花园「拍照」, and any landmark card). */
export function takePhoto(scene: Phaser.Scene, label: string) {
  scene.game.renderer.snapshot((img) => {
    if (!(img instanceof HTMLImageElement)) return;
    const a = document.createElement('a');
    const d = new Date();
    const p2 = (n: number) => String(n).padStart(2, '0');
    a.href = img.src;
    a.download = `像素常信-${label}-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.png`;
    a.click();
  });
  const flash = document.createElement('div');
  flash.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0.85;z-index:20;pointer-events:none;transition:opacity 0.5s';
  document.body.append(flash);
  requestAnimationFrame(() => { flash.style.opacity = '0'; });
  setTimeout(() => flash.remove(), 600);
}

/** 自动售货机: what came out of the slot. */
const DRINKS = ['冰红茶', '矿泉水', '可乐', '绿茶', '橙汁', '咖啡', '苏打水', '酸奶', '能量饮料', '乌龙茶'];
export function vend(): string {
  const r = Math.random();
  if (r < 0.06) return '咔哒……饮料卡住了，拍了两下才掉下来';
  if (r < 0.1) return '多掉出来一瓶！今天运气不错';
  return `咕咚——买了一瓶${DRINKS[Math.floor(Math.random() * DRINKS.length)]}`;
}
