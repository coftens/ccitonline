import { JOB_SECONDS, type JobDef } from '@cziu/shared';
import { h } from './Sheet';

const FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";
/** box colours of the things on the belt (random: the colour never tells the bin) */
const BOX = ['#c8945a', '#b8844e', '#d0a46a', '#a8763e', '#c89a6a', '#7a9ad8', '#d87a6a', '#6ab87a', '#c8a0d8', '#e0c060'];

interface Thing { text: string; bin: number; y: number; color: string; born: number }

/**
 * 第九批 #7 勤工俭学: one shift of a job is a sorting game (Escapists' prison jobs: short, tactile, a little frantic).
 * Things come down a belt with a label; send the lowest into its bin with 1–4 (or a click / tap). Right +1, a run of
 * five +1 more, wrong −1, one that falls off breaks the run. 40 s, faster towards the end.
 */
export class JobGame {
  private readonly el: HTMLElement;
  private readonly cv: HTMLCanvasElement;
  private readonly info: HTMLElement;
  private things: Thing[] = [];
  private score = 0;
  private combo = 0;
  private best = 0;
  private right = 0;
  private wrong = 0;
  private missed = 0;
  private start = 0;
  private nextAt = 0;
  private raf = 0;
  private flashBin = -1;
  private flashOk = false;
  private flashAt = 0;
  private over = false;
  private last = 0;
  private readonly onKey = (e: KeyboardEvent) => this.key(e);

  constructor(private readonly job: JobDef, private readonly done: (score: number | null) => void) {
    this.cv = h('canvas', { width: 420, height: 300 });
    this.info = h('div.job-info', null, '准备……');
    const bins = h('div.job-bins', null, ...job.bins.map((b, i) => {
      const el = h('button.btn', null, h('b', null, String(i + 1)), ` ${b}`);
      el.addEventListener('click', (e) => { e.stopPropagation(); this.sort(i); });
      return el;
    }));
    const quit = h('button.btn', { title: '提前下班（这一班不算钱）' }, '下班 Esc');
    quit.addEventListener('click', () => this.finish(true));
    this.el = h('div.panel', { id: 'job-game' },
      h('div.card-head', null, h('span.card-title', null, job.name), h('span.tag', null, '勤工俭学'), quit),
      h('div.dim', null, job.desc),
      this.cv, bins, this.info);
    document.body.append(this.el);
    window.addEventListener('keydown', this.onKey, true);
    this.start = performance.now() + 1500;
    this.nextAt = this.start;
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private key(e: KeyboardEvent) {
    if (e.key >= '1' && e.key <= '4') this.sort(Number(e.key) - 1);
    else if (e.key === 'Escape') this.finish(true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  private sort(bin: number) {
    if (this.over || performance.now() < this.start) return;
    const t = this.lowest();
    if (!t) return;
    this.things = this.things.filter((q) => q !== t);
    this.flashBin = bin;
    this.flashAt = performance.now();
    this.flashOk = t.bin === bin;
    if (t.bin === bin) {
      this.right++;
      this.combo++;
      this.best = Math.max(this.best, this.combo);
      this.score += 1 + (this.combo % 5 === 0 ? 1 : 0);
    } else {
      this.wrong++;
      this.combo = 0;
      this.score = Math.max(0, this.score - 1);
    }
  }

  private lowest(): Thing | null {
    return this.things.reduce<Thing | null>((a, b) => (!a || b.y > a.y ? b : a), null);
  }

  private frame(now: number) {
    if (this.over) return;
    const t = (now - this.start) / 1000;
    const left = JOB_SECONDS - Math.max(0, t);
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    if (t >= 0) {
      // faster as the shift goes on: a new thing every 1.15 s → 0.62 s, falling in 3.4 s → 2.1 s
      const k = Math.min(1, t / JOB_SECONDS);
      const fall = 3.4 - 1.3 * k;
      if (now >= this.nextAt && left > 1.5) {
        const bin = Math.floor(Math.random() * 4), list = this.job.things[bin];
        this.things.push({ text: list[Math.floor(Math.random() * list.length)], bin, y: -30, color: BOX[Math.floor(Math.random() * BOX.length)], born: now });
        this.nextAt = now + (1150 - 530 * k) * (0.8 + Math.random() * 0.4);
      }
      for (const q of this.things) q.y += (230 / fall) * dt;
      const fell = this.things.filter((q) => q.y > 232);
      if (fell.length) { this.missed += fell.length; this.combo = 0; this.things = this.things.filter((q) => q.y <= 232); }
    }
    this.draw(t, left);
    if (left <= 0) return this.finish(false);
    this.raf = requestAnimationFrame((x) => this.frame(x));
  }

  private draw(t: number, left: number) {
    const ctx = this.cv.getContext('2d')!;
    const W = this.cv.width, H = this.cv.height;
    ctx.fillStyle = '#3a3430';
    ctx.fillRect(0, 0, W, H);
    // the belt: rollers every 12 px, moving
    ctx.fillStyle = '#5a524a';
    ctx.fillRect(130, 0, 160, 240);
    ctx.fillStyle = '#4a433c';
    for (let y = ((t * 40) % 12) - 12; y < 240; y += 12) ctx.fillRect(130, y, 160, 2);
    ctx.fillStyle = '#2b1d1a';
    ctx.fillRect(126, 0, 4, 240);
    ctx.fillRect(290, 0, 4, 240);
    // the bins along the bottom
    const bw = W / 4;
    for (let i = 0; i < 4; i++) {
      const lit = i === this.flashBin && performance.now() - this.flashAt < 220;
      ctx.fillStyle = lit ? (this.flashOk ? '#5ab85a' : '#d8433a') : '#6a5a4a';
      ctx.fillRect(i * bw + 6, 250, bw - 12, 44);
      ctx.fillStyle = '#2b1d1a';
      ctx.fillRect(i * bw + 6, 250, bw - 12, 3);
      ctx.fillStyle = '#fff3d8';
      ctx.font = `12px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${i + 1} · ${this.job.bins[i]}`, i * bw + bw / 2, 274);
    }
    // the things: the lowest is the one to sort (outlined)
    const low = this.lowest();
    ctx.font = `12px ${FONT}`;
    for (const q of this.things) {
      const w = Math.max(96, ctx.measureText(q.text).width + 20);
      const x = 210 - w / 2;
      ctx.fillStyle = '#2b1d1a';
      ctx.fillRect(x - 2, q.y - 2, w + 4, 34);
      ctx.fillStyle = q.color;
      ctx.fillRect(x, q.y, w, 30);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(x, q.y, w, 4);
      ctx.fillStyle = '#fbf8ee';
      ctx.fillRect(x + 6, q.y + 8, w - 12, 16);
      ctx.fillStyle = '#2b1d1a';
      ctx.fillText(q.text, 210, q.y + 16);
      if (q === low) {
        ctx.strokeStyle = '#ffd84a';
        ctx.lineWidth = 2;
        ctx.strokeRect(x - 4, q.y - 4, w + 8, 38);
      }
    }
    // the clock and the score
    ctx.fillStyle = '#2b1d1a';
    ctx.fillRect(10, 10, 104, 10);
    ctx.fillStyle = left < 8 ? '#d8433a' : '#ffd84a';
    ctx.fillRect(12, 12, Math.max(0, 100 * Math.min(1, left / JOB_SECONDS)), 6);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff3d8';
    ctx.fillText(t < 0 ? `${Math.ceil(-t)} 秒后开始` : `${Math.ceil(Math.max(0, left))} 秒`, 12, 34);
    ctx.fillText(`得分 ${this.score}`, 12, 54);
    if (this.combo >= 3) { ctx.fillStyle = '#ffd84a'; ctx.fillText(`连对 ×${this.combo}`, 12, 74); }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c8b8a0';
    ctx.fillText(`对 ${this.right}`, W - 12, 34);
    ctx.fillText(`错 ${this.wrong}`, W - 12, 54);
    ctx.fillText(`掉了 ${this.missed}`, W - 12, 74);
    this.info.textContent = t < 0 ? '按 1–4（或点下面的格口）把最下面那件放进对应的格口' : '';
  }

  private finish(quit: boolean) {
    if (this.over) return;
    this.over = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKey, true);
    this.el.remove();
    this.done(quit ? null : this.score);
  }
}
