/** 宣传片时间线：每一段 = 前置留白 + 一句配音 + 收尾留白；段内镜头按权重分时长。
 * 换音色或改稿后，段长跟着配音时长自动变化（cues.json 由 prep.mjs 从所选音色复制）。 */
import cues from './cues.json';

export const FPS = 60;
/** cue：从这句配音的第几条字幕开始切到本镜头；at：从配音开始后第几秒切入。都没有就按 weight 平分。 */
export type Clip = {src: string; from: number; tag?: string; weight?: number; cue?: number; at?: number};
export type Section = {id: string; vo: keyof typeof cues; lead: number; tail: number; clips: Clip[]};

export const SECTIONS: Section[] = [
  // 片头：校园蓝图 → 像素彩图，镜头推向图书馆（MapOpening 绘制，不用镜头）
  {id: 'open', vo: 'L1', lead: 0.8, tail: 1.6, clips: []},
  {id: 'title', vo: 'L2', lead: 0.3, tail: 1.3, clips: [{src: 'est-library', from: 0.6}]},
  {id: 'places', vo: 'L3', lead: 0.3, tail: 1.1, clips: [
    {src: 'swan-lake', from: 1.2, tag: '天鹅湖'},
    {src: 'sakura', from: 1.0, tag: '樱花园', cue: 1},
    {src: 'canteen-lunch', from: 1.0, tag: '第一食堂 · 天润楼', at: 3.2},
    {src: 'est-sunken', from: 1.0, tag: '下沉式音乐广场', cue: 2},
    {src: 'gate-morning', from: 2.0, tag: '南大门', cue: 3},
  ]},
  {id: 'together', vo: 'L4', lead: 0.6, tail: 1.2, clips: [
    {src: 'group-meet', from: 2.6, tag: '和同学一起上线'},
    {src: 'bike-duo', from: 2.4, tag: '双人单车', cue: 1},
    {src: 'picnic', from: 4.2, tag: '野餐垫 · 合照', cue: 2},
  ]},
  {id: 'pets', vo: 'L5', lead: 0.4, tail: 0.9, clips: [
    {src: 'cat-pet', from: 1.3, tag: '撸猫'},
    {src: 'fishing', from: 1.2, tag: '溪畔钓鱼', cue: 2},
  ]},
  {id: 'farm', vo: 'L6', lead: 0.4, tail: 1.2, clips: [
    {src: 'farm-wide', from: 0.4, tag: '校园实践园'},
    {src: 'farm-harvest', from: 1.0, cue: 1},
  ]},
  {id: 'weather', vo: 'L7', lead: 0.4, tail: 0.9, clips: [
    {src: 'timelapse-dusk', from: 1.5, tag: '昼夜'},
    {src: 'snow-plaza', from: 0.5, tag: '四季', cue: 1},
    {src: 'rain-lake', from: 0.5, tag: '实时天气', cue: 2},
  ]},
  {id: 'night', vo: 'L8', lead: 1.1, tail: 0.8, clips: [{src: 'teach-night', from: 0.4}]},
  // 结尾：前 5.6 秒是大家挥手，之后叠片尾卡
  {id: 'finale', vo: 'L9', lead: 0.7, tail: 3.2, clips: [{src: 'finale-wave', from: 0.5}]},
];

export type Placed = Section & {start: number; dur: number; voAt: number; shots: (Clip & {start: number; dur: number})[]};

export function layout(): Placed[] {
  let t = 0;
  return SECTIONS.map((s) => {
    const dur = s.lead + cues[s.vo].dur + s.tail, start = t;
    t += dur;
    const voAt = start + s.lead, lines = cues[s.vo].cues;
    // 先定每个镜头的切入点：锚在字幕/秒数上的照锚点，其余按权重平分剩下的区间
    const anchor = (c: Clip) => c.cue !== undefined ? voAt + lines[c.cue].start - 0.1 : c.at !== undefined ? voAt + c.at : null;
    const starts: (number | null)[] = s.clips.map((c, i) => (i === 0 ? start : anchor(c)));
    for (let i = 1; i < s.clips.length; i++) if (starts[i] === null) {
      let j = i; while (j < s.clips.length && starts[j] === null) j++;
      const a = starts[i - 1]!, b = j < s.clips.length ? starts[j]! : start + dur;
      const w = s.clips.slice(i - 1, j).map((c) => c.weight ?? 1), sum = w.reduce((x, y) => x + y, 0);
      let acc = a; for (let k = i; k < j; k++) { acc += ((b - a) * w[k - i]) / sum; starts[k] = acc; }
    }
    const shots = s.clips.map((c, i) => ({...c, start: starts[i]!, dur: (i + 1 < s.clips.length ? starts[i + 1]! : start + dur) - starts[i]!}));
    return {...s, start, dur, voAt, shots};
  });
}

export const PLACED = layout();
export const TOTAL = PLACED[PLACED.length - 1].start + PLACED[PLACED.length - 1].dur;
export const END_CARD_AFTER = 5.6;
