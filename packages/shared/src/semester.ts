/**
 * 第九批 #7 「常信奇妙学期」: the semester layer's rules (docs/玩法设计-第九批.md) — four abilities, credits and grades,
 * the routine's activities (上课签到, 课堂小测, 自习, 跑圈), 勤工俭学 jobs, scavenging spots and their loot, crafting, the
 * 七不思议 mystery chain, the quiz bank, night. Data and pure functions only: the server enforces them
 * (apps/server/src/semester.ts), the client shows them (ui/Semester.ts).
 */
import { BELLS, DAY, hm, type Period } from './schedule';

// ------------------------------------------------------------------------------------------------ abilities

export type StatKey = 'int' | 'fit' | 'cha' | 'cra';
export const STAT_KEYS: StatKey[] = ['int', 'fit', 'cha', 'cra'];
export const STATS: Record<StatKey, { name: string; how: string; color: string }> = {
  int: { name: '学识', how: '上课签到、课堂小测、在图书馆 / 教室坐下自习、图书馆整理员', color: '#3d7cc4' },
  fit: { name: '体能', how: '在田径场跑圈、顺丰分拣员', color: '#d0623a' },
  cha: { name: '魅力', how: '和校园里的人聊天、和玩家互动、喂小动物、食堂帮厨、放风筝', color: '#d0577f' },
  cra: { name: '手艺', how: '合成东西、实训室助理、顺丰分拣员', color: '#2f9b8f' },
};

/** Level from experience: level n needs 5·n² (1 → 5, 2 → 20, 3 → 45, 5 → 125, 10 → 500). */
export const statLevel = (xp: number) => Math.min(30, Math.floor(Math.sqrt(Math.max(0, xp) / 5)));
export const xpForLevel = (lv: number) => 5 * lv * lv;

// ------------------------------------------------------------------------------------------------ credits, grades

export const GRADES: [number, string][] = [[0, '大一'], [20, '大二'], [50, '大三'], [100, '毕业班']];
export function gradeOf(credits: number): { name: string; next: { at: number; name: string } | null } {
  let i = 0;
  while (i + 1 < GRADES.length && credits >= GRADES[i + 1][0]) i++;
  const n = GRADES[i + 1];
  return { name: GRADES[i][1], next: n ? { at: n[0], name: n[1] } : null };
}
/** 毕业典礼: this many credits and every mystery solved */
export const GRADUATE = { credits: 100, place: 'admin' } as const;

/** Per account per Beijing day. */
export const SEM_CAP = { studyXp: 30, studyCredits: 3, laps: 5, searches: 25, quiz: 8, gacha: 10, crafts: 20, jobs: 2 } as const;
/** seconds seated in a classroom during a bell before the roll call counts; between study ticks */
export const CLASS_SIT_S = 30;
export const STUDY_TICK_S = 60;
/** study ticks per credit (10 seated minutes) */
export const STUDY_PER_CREDIT = 10;
/** buffs from food and drink: experience ×1.5 for that ability */
export const BUFF_MS = 15 * 60_000;
export const BUFF_MUL = 1.5;

/** What the player's semester looks like (part of SelfState). */
export interface SemState {
  /** Explicitly accepted semester, mystery and crafting objectives. */
  objectives?: string[];
  xp: Record<StatKey, number>;
  credits: number;
  today: SemToday;
  /** mystery id → steps done */
  myst: Record<string, number>;
  /** ability → buff until (ms) */
  buffs: Partial<Record<StatKey, number>>;
  title: string | null;
  graduated: boolean;
}

export interface SemToday {
  day: string;
  studyXp: number;
  studyTicks: number;
  studyCredits: number;
  laps: number;
  searches: number;
  quiz: number;
  gacha: number;
  crafts: number;
  /** job id → shifts */
  jobs: Record<string, number>;
  /** bells (index into BELLS) signed in today */
  classes: number[];
  /** bells whose quiz was answered */
  quizzed: number[];
  /** spot ids searched */
  spots: string[];
  caught: number;
  kite: boolean;
  plane: boolean;
}

export const emptyToday = (day: string): SemToday => ({
  day, studyXp: 0, studyTicks: 0, studyCredits: 0, laps: 0, searches: 0, quiz: 0, gacha: 0, crafts: 0, jobs: {}, classes: [], quizzed: [], spots: [],
  caught: 0, kite: false, plane: false,
});

// ------------------------------------------------------------------------------------------------ time

/** sec of day in a window 'HH:MM'–'HH:MM' (wrapping past midnight when to < from) */
export function inWindow(sec: number, w: [string, string]): boolean {
  const a = hm(w[0]), b = hm(w[1]);
  const s = ((sec % DAY) + DAY) % DAY;
  return a <= b ? s >= a && s < b : s >= a || s < b;
}
/** 熄灯后：night adventures, patrols in the buildings */
export const NIGHT: [string, string] = ['22:30', '05:30'];
export const isNight = (sec: number) => inWindow(sec, NIGHT);
/** the bell ringing now (index into BELLS), weekdays only */
export function bellAt(sec: number, weekend: boolean): number {
  if (weekend) return -1;
  return BELLS.findIndex(([a, b]) => sec >= a && sec < b);
}
/** buildings where 上课 counts, and the room kinds that are classrooms */
export const CLASS_BUILDINGS = ['jxl_a', 'sx_a'];
export const CLASS_ROOMS = new Set(['classroom', 'lecture', 'computer', 'electronics', 'machining']);
/** buildings where sitting at a desk is 自习 */
export const STUDY_BUILDINGS = ['library', 'jxl_a', 'sx_a'];
/** buildings the 保安 patrol after lights-out */
export const PATROLLED = ['jxl_a', 'library', 'admin', 'sx_a'];

// ------------------------------------------------------------------------------------------------ jobs (勤工俭学)

export interface JobDef {
  id: string;
  name: string;
  /** where you sign on (label ids; near the place or inside its building) */
  place: string[];
  /** only in these periods of the day */
  when?: Period['key'][];
  need?: [StatKey, number];
  /** abilities the shift trains */
  stats: StatKey[];
  desc: string;
  /** the four bins of the sorting game, and the things that come down the belt (one list per bin) */
  bins: string[];
  things: string[][];
}

export const JOBS: JobDef[] = [
  {
    id: 'sf', name: '顺丰分拣员', place: ['sf_express'], stats: ['fit', 'cra'],
    desc: '包裹从传送带上下来，看面单上的楼号，扔进对应的格口。错一件扣一分，连对有加成。',
    bins: ['1–3 号楼', '4–6 号楼', '8–10 号楼', '11–12 号楼'],
    things: [['1号公寓', '2号公寓', '3号公寓'], ['4号公寓', '5号公寓', '6号公寓'], ['8号公寓', '9号公寓', '10号公寓'], ['11号公寓', '12号公寓', '青教公寓']],
  },
  {
    id: 'lib', name: '图书馆整理员', place: ['library'], need: ['int', 1], stats: ['int'],
    desc: '还回来的书按索书号的大类上架：B 哲学宗教、I 文学、K 历史地理、TP 计算机。',
    bins: ['B 哲学', 'I 文学', 'K 历史', 'TP 计算机'],
    things: [['《论语》', '《理想国》', '《苏菲的世界》'], ['《红楼梦》', '《活着》', '《围城》'], ['《史记》', '《人类简史》', '《万历十五年》'], ['《算法导论》', '《代码大全》', '《深入理解计算机系统》']],
  },
  {
    id: 'kitchen', name: '食堂帮厨', place: ['canteen1', 'canteen2'], when: ['breakfast', 'lunch', 'dinner'], stats: ['cha'],
    desc: '窗口前排着长队，照着小票把饭菜递出去。饭点才招人。',
    bins: ['主食', '汤 · 饮', '荤菜', '素菜'],
    things: [['米饭', '肉包', '煎饼'], ['豆浆', '紫菜汤', '绿豆汤'], ['鸡腿', '红烧肉', '糖醋排骨'], ['青菜', '土豆丝', '番茄炒蛋']],
  },
  {
    id: 'lab', name: '实训室助理', place: ['sx_a'], need: ['cra', 1], stats: ['cra', 'int'],
    desc: '帮老师把散在桌上的元件分类收回零件盒。',
    bins: ['电阻', '电容', '芯片', '紧固件'],
    things: [['10kΩ 电阻', '220Ω 电阻', '1kΩ 电阻'], ['电解电容', '瓷片电容', '钽电容'], ['单片机', '运放', '555 定时器'], ['M3 螺丝', '螺母', '垫片']],
  },
];
export const JOB_BY_ID: Record<string, JobDef> = Object.fromEntries(JOBS.map((j) => [j.id, j]));
/** one shift of the sorting game */
export const JOB_SECONDS = 40;
/** the most points a real shift can make in `sec` seconds (one thing per 0.6 s, with combo bonuses) */
export const jobMaxScore = (sec: number) => Math.floor(Math.min(sec, JOB_SECONDS + 2) * 2.2) + 4;
/** pay and experience for a score */
export const jobPay = (score: number) => ({ coins: Math.min(24, 3 + Math.floor(Math.max(0, score) / 3)), xp: 2 + Math.floor(Math.max(0, score) / 8) });

// ------------------------------------------------------------------------------------------------ scavenging (搜寻)

type Loot = [string, number][];
/** outdoor structures you can search (by structure type) */
export const SPOT_STRUCT: Record<string, { name: string; verb: string; loot: Loot }> = {
  parcel_locker: { name: '快递柜旁的纸箱堆', verb: '翻纸箱', loot: [['cardboard', 5], ['tape', 3], ['string', 2], ['newspaper', 2]] },
  sort_bins: { name: '分类回收桶', verb: '翻回收桶', loot: [['bottle', 5], ['newspaper', 4], ['cardboard', 3], ['battery', 1], ['cloth', 1]] },
  bike_shed: { name: '车棚角落', verb: '看看车棚角落', loot: [['screw', 4], ['wire', 3], ['string', 2], ['magnet', 1]] },
};
/** indoor furniture you can search (by item type) */
export const SPOT_ITEM: Record<string, { name: string; verb: string; loot: Loot }> = {
  cabinet: { name: '柜子', verb: '翻柜子', loot: [['tape', 3], ['battery', 2], ['newspaper', 3], ['bulb', 1], ['cloth', 1]] },
  lockers: { name: '储物柜', verb: '翻储物柜', loot: [['cloth', 3], ['string', 2], ['battery', 1], ['bamboo', 1]] },
  shelf: { name: '书架', verb: '翻书架', loot: [['newspaper', 5], ['lens', 1], ['string', 1]] },
  rack: { name: '零件架', verb: '翻零件架', loot: [['screw', 4], ['wire', 4], ['magnet', 2], ['bulb', 2]] },
  workbench: { name: '工作台抽屉', verb: '翻工作台抽屉', loot: [['wire', 3], ['screw', 3], ['magnet', 1], ['tape', 2], ['bulb', 1]] },
  desk2: { name: '课桌抽屉', verb: '翻课桌抽屉', loot: [['newspaper', 3], ['string', 1], ['bamboo', 1], ['tape', 1]] },
};
/** how near (m) you must be to search */
export const SPOT_NEAR = 1.6;
/** a spot's id: outdoor 's:<structure index>', indoor 'i:<building>:<floor>:<item index>' */
export const spotId = (b: string | null, f: number, i: number) => (b ? `i:${b}:${f}:${i}` : `s:${i}`);

// ------------------------------------------------------------------------------------------------ crafting (合成)

export interface Recipe {
  id: string;
  /** item made */
  out: string;
  /** Output count (default 1). */
  n?: number;
  need: Record<string, number>;
  /** 手艺 level */
  lv: number;
  /** 'any' anywhere; 'bench' at a workbench in 实训楼 */
  at: 'any' | 'bench';
}
export const RECIPES: Recipe[] = [
  { id: 'fishing_rod', out: 'fishing_rod', need: { bamboo: 3, string: 2, wire: 1 }, lv: 0, at: 'any' },
  { id: 'fishing_bait', out: 'fishing_bait', n: 8, need: { bait_feed: 1 }, lv: 0, at: 'any' },
  { id: 'paper_plane', out: 'paper_plane', need: { newspaper: 1 }, lv: 0, at: 'any' },
  { id: 'cat_bed', out: 'cat_bed', need: { cardboard: 2, cloth: 1, tape: 1 }, lv: 1, at: 'any' },
  { id: 'flashlight', out: 'flashlight', need: { battery: 1, bottle: 1, bulb: 1, tape: 1 }, lv: 1, at: 'bench' },
  { id: 'kite', out: 'kite', need: { newspaper: 2, bamboo: 1, string: 1 }, lv: 2, at: 'any' },
  { id: 'radio', out: 'radio', need: { wire: 2, battery: 1, magnet: 1, screw: 2 }, lv: 3, at: 'bench' },
  { id: 'telescope', out: 'telescope', need: { bottle: 2, lens: 1, tape: 1 }, lv: 3, at: 'bench' },
];
export const RECIPE_BY_ID: Record<string, Recipe> = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
/** how near (m) a workbench must be */
export const BENCH_NEAR = 2.5;

/** 校园盲盒 at the supermarkets: one keepsake out of these */
export const GACHA = { price: 8, shops: ['mart_n', 'mart_s'], pool: ['g_swan', 'g_orange_cat', 'g_black_cat', 'g_motto', 'g_magnet', 'g_gear', 'g_ticket', 'g_runner', 'g_sakura', 'g_statue'] } as const;

// ------------------------------------------------------------------------------------------------ 七不思议

export interface MystWhere {
  /** inside this building (interior id) on this floor; else outdoors */
  b?: string;
  f?: number;
  x: number;
  y: number;
  /** within r metres */
  r: number;
}

export interface MystStep {
  /** the journal's hint for this step */
  hint: string;
  where: MystWhere;
  /** time window (Beijing time) */
  when?: [string, string];
  need?: { items?: Record<string, number>; bonds?: number; clear?: boolean };
  /** reach: getting there does it · look: press E at the glint */
  act: 'reach' | 'look';
  take?: string[];
  give?: string[];
  reveal: string[];
}

export interface Mystery {
  id: string;
  no: number;
  title: string;
  /** the rumour (journal, notice board) */
  rumor: string;
  steps: MystStep[];
  reward: { credits: number; rep: number; xp: Partial<Record<StatKey, number>>; title?: string };
}

const N_END = { b: 'jxl_a', f: 0, x: 699.0, y: 197.0, r: 3 };
export const MYSTERIES: Mystery[] = [
  {
    id: 'corridor', no: 1, title: '连廊的第 101 步',
    rumor: '教学楼西侧那条贯穿南北的连廊，从阶梯教室走到 E 幢正好 100 步。可总有人说，熄灯以后再数，会多出一步。',
    steps: [
      { hint: '去教学楼连廊的北头（阶梯教室门口）', where: N_END, act: 'reach',
        reveal: ['连廊北头，阶梯教室门口。墙脚有一行很淡的铅笔字。', '铅笔字｜「从这里到 E 幢，100 步。不信自己数。——信」', '有人数过，还特地写了下来。你决定也数一遍。'] },
      { hint: '沿着连廊一直走到南头（E 幢）', where: { b: 'jxl_a', f: 0, x: 705.3, y: 400.0, r: 3 }, act: 'reach',
        reveal: ['……98、99、100。E 幢到了，一步不多。', '白天人挤着人，步子总被打断。写字的人，大概是在没人的时候数的。', '等熄灯以后，再数一次。'] },
      { hint: '熄灯后（22:30 以后），在连廊中段、文博楼门口找找第 101 步', where: { b: 'jxl_a', f: 0, x: 729.7, y: 309.6, r: 2.5 }, when: NIGHT, act: 'look',
        give: ['note_404'],
        reveal: ['熄灯后的连廊只剩应急灯的绿光。你从北头重新数，这回没有人打断。', '数到文博楼门口，脚尖被什么绊了一下，多垫出一小步。', '多出来的那一步就在这儿：有一块地砖比别的高出一点。白天谁也不会留意。', '砖缝里塞着一张折好的纸条。', '纸条｜「图书馆 · 5F · 404。找到这儿的人，接着找。」', '（获得：纸条「404」）'] },
    ],
    reward: { credits: 5, rep: 5, xp: { int: 5 } },
  },
  {
    id: 'shelf404', no: 2, title: '图书馆的 404 号书架',
    rumor: '图文信息中心五楼的书架从 401 排到 403。可总有人说，熄灯以后见过第 404 号。',
    steps: [
      { hint: '去图文信息中心 5 楼的自习室看看书架', where: { b: 'library', f: 4, x: 586.8, y: 415.9, r: 5 }, act: 'reach',
        reveal: ['五楼自习室。书架侧面的铭牌：401、402、403。再往里就是墙。', '管理员｜「404？那不就是“找不到”嘛。每年都有人来问，我都这么答。」', '每年都有人来问。这个传闻，比你想的传得久。'] },
      { hint: '熄灯后带上手电筒（合成：电池 + 塑料瓶 + 小灯泡 + 胶带），再去 5 楼的书架旁', where: { b: 'library', f: 4, x: 586.8, y: 415.9, r: 5 }, when: NIGHT, act: 'look',
        need: { items: { flashlight: 1 } }, give: ['old_diary'],
        reveal: ['手电筒的光扫过 403 号书架。它和墙之间，有一道白天被阴影吃掉的窄缝。', '缝里立着半截旧书架，铭牌上的漆快掉光了：404。最底层只有一本硬皮日记。', '旧日记｜扉页：「阿信，2004 届。捡到的人，请往后翻。」', '旧日记｜「广播站今天播完了最后一期。我们几个说好，把写给以后的信埋在奠基石后面。」', '旧日记｜「线索藏了六处。有的塞在砖缝里，有的托给了湖和猫。信不信由你。」', '旧日记｜「钥匙交给煤球。喂它的人换了几茬，黑猫总叫这个名字。它认得心善的人。」', '（获得：阿信的旧日记）'] },
    ],
    reward: { credits: 5, rep: 5, xp: { int: 8 } },
  },
  {
    id: 'swans', no: 3, title: '天鹅湖的暗号',
    rumor: '清早去天鹅湖喂天鹅的人说，天鹅游过的水纹，有时会排成一串数字。',
    steps: [
      { hint: '清晨（05:30–08:00）带一块面包去天鹅湖喂天鹅', where: { x: 635, y: 471, r: 12 }, when: ['05:30', '08:00'], act: 'look',
        need: { items: { bread: 1 } }, take: ['bread'], give: ['note_2004'],
        reveal: ['清晨的天鹅湖起了一层薄雾。你把面包掰碎撒下去，几只天鹅排成一排游了过来。', '它们身后的水纹一道压着一道散开。你歪着头看了很久——像四个数字：2 0 0 4。', '也许只是你想看见它。你还是把它抄了下来。', '（获得：纸条「2004」）'] },
    ],
    reward: { credits: 4, rep: 4, xp: { cha: 5 } },
  },
  {
    id: 'radio', no: 4, title: '午夜电台',
    rumor: '深夜在行政楼顶层，用收音机能收到一个早就停播的节目——校园广播站，2004 年。',
    steps: [
      { hint: '做一台收音机（实训楼工作台，手艺 3 级），23:00–01:30 带去行政楼 4 楼的学术报告厅', where: { b: 'admin', f: 3, x: 417.7, y: 193.8, r: 7 }, when: ['23:00', '01:30'], act: 'look',
        need: { items: { radio: 1 } }, give: ['radio_note'],
        reveal: ['行政楼顶层，学术报告厅空无一人。你打开自己做的收音机，慢慢拧过一段没有台的频率——', '广播｜「……这里是常信校园广播站。今天是 2004 年 6 月 30 日，我们这一届的最后一期节目。」', '广播｜「小周，别切，让我念完。——如果以后有人听到：钥匙在煤球那里，信在奠基石后面。」', '广播｜「找不到路，就挑个晴天的晚上去下沉广场，看北斗。好了，放歌。」', '歌没有传过来，只剩沙沙的底噪。你把听到的几句记了下来。', '（获得：电台抄录）'] },
    ],
    reward: { credits: 5, rep: 5, xp: { cra: 5 } },
  },
  {
    id: 'blackcat', no: 5, title: '救助站的第 61 只猫',
    rumor: '救助站的登记本记到第 60 号。可值夜的志愿者说，门口常蹲着一只没登记的黑猫，大家顺口叫它 61 号。',
    steps: [
      { hint: '在救助站小卖部买一份猫罐头，晚上 20:30 以后带到救助站门口', where: { x: 599.3, y: 448.0, r: 6 }, when: ['20:30', '02:00'], act: 'look',
        need: { items: { cat_can: 1 } }, take: ['cat_can'],
        reveal: ['救助站的灯已经关了。门口蹲着一只黑猫，不躲人，也不靠近。项圈上挂着一块磨得发亮的小铜牌。', '铜牌｜正面：「煤球」。背面刻着一行更小的字：「替我们收着」。', '你打开猫罐头放在它面前。它吃完，舔了舔爪子，看了你一眼，转身朝北边的林子走去。', '它走几步就停一下。是在等你。'] },
      { hint: '跟着煤球去北边的林内小憩点', where: { x: 650, y: 204, r: 7 }, when: ['20:30', '02:00'], act: 'reach', give: ['copper_key'],
        reveal: ['林内小憩点。黑猫跳上长椅，用爪子拨开椅背后面一块松了的木板。', '它叼出一样东西，放在你手心：一把生了绿锈的铜钥匙。', '你抬起头，长椅上已经空了。', '（获得：铜钥匙）'] },
    ],
    reward: { credits: 5, rep: 6, xp: { cha: 8 } },
  },
  {
    id: 'stars', no: 6, title: '下沉广场的星图',
    rumor: '有人说，下沉式音乐广场的台阶上能认出北斗。晴朗的夜里带望远镜去，勺柄会指给你一个地方。',
    steps: [
      { hint: '做一架望远镜（实训楼工作台，手艺 3 级），晴朗的夜里（19:30–04:00）去下沉式音乐广场', where: { x: 578, y: 333, r: 9 }, when: ['19:30', '04:00'], act: 'look',
        need: { items: { telescope: 1 }, clear: true }, give: ['star_chart'],
        reveal: ['你在下沉广场的台阶上架好自制望远镜。今晚没有云。', '台阶边缘有七个磨圆了的小凹坑，像是有人一颗一颗敲出来的。连起来，是一把勺子。', '你把望远镜对准天上真正的那一把。勺柄延长出去，越过广场——落在东边连廊旁的奠基石上。', '你照着凹坑的位置，把它画了下来。', '（获得：星图）'] },
    ],
    reward: { credits: 5, rep: 5, xp: { int: 5 } },
  },
  {
    id: 'capsule', no: 7, title: '奠基石下的时间胶囊',
    rumor: '传说 2004 届的学长学姐离校前埋了一个信盒。找到它的线索，散在校园的六个地方。',
    steps: [
      { hint: '集齐阿信的旧日记、纸条「2004」、电台抄录、星图，带着铜钥匙去奠基石', where: { x: 689, y: 305, r: 5 }, act: 'look',
        need: { items: { old_diary: 1, note_2004: 1, radio_note: 1, star_chart: 1, copper_key: 1 } }, take: ['copper_key'], give: ['time_capsule'],
        reveal: ['奠基石背面有一块颜色略新的石板，锁孔里长满青苔。铜钥匙插进去，「咔哒」一声。', '石板后面是一个铁皮饼干盒。盒盖上用钉子刻着：「2004 → 以后」。', '信｜「你好。能读到这里，说明你数过连廊的步子，等过天鹅，半夜没睡，还喂过煤球。」', '信｜「这些我们也都做过。做的时候不觉得是什么大事，要走了，才想起把它埋起来。」', '信｜「没什么要嘱咐的。银杏每年都黄，天鹅换了一代又一代。有空，就找个人一起数数步子。」', '信的最后是一排签名，一个猫爪印。再往下，留着半页空白。', '（获得：时间胶囊 · 称号「常信守护者」）'] },
    ],
    reward: { credits: 10, rep: 10, xp: { int: 5, cha: 5 }, title: '常信守护者' },
  },
];
export const MYST_BY_ID: Record<string, Mystery> = Object.fromEntries(MYSTERIES.map((m) => [m.id, m]));
/** how near (m) a reach / look counts (on top of the step's own r, for the walk between two position updates) */
export const MYST_SLACK = 1.5;

// ------------------------------------------------------------------------------------------------ 课堂小测

/** [question, options, the right one] — about the campus and the game, and a bit of general knowledge */
export const QUIZ: [string, string[], number][] = [
  ['上午第一节课几点开始？', ['07:30', '08:00', '08:30', '09:00'], 1],
  ['宿舍几点熄灯？', ['21:30', '22:00', '22:30', '23:30'], 2],
  ['校园里取快递去哪儿？', ['菜鸟驿站', '顺丰快递', '京东快递', '邮政'], 1],
  ['两家超市在哪栋公寓旁边？', ['3 号公寓', '6 号公寓', '9 号公寓', '11 号公寓'], 3],
  ['教学楼西侧贯穿南北的是什么？', ['连廊', '围墙', '小河', '车道'], 0],
  ['救助站小卖部卖的猫条，可以喂给谁？', ['天鹅', '猫咪', '狗狗', '保安'], 1],
  ['图书馆整理员需要先练哪项能力？', ['体能', '魅力', '学识', '手艺'], 2],
  ['二进制数 1010 等于十进制的几？', ['8', '10', '12', '5'], 1],
  ['1 GB 等于多少 MB？', ['100', '512', '1000', '1024'], 3],
  ['HTTP 协议默认使用哪个端口？', ['21', '80', '443', '8080'], 1],
  ['HTTPS 协议默认使用哪个端口？', ['22', '80', '443', '3306'], 2],
  ['CPU 的中文名是？', ['中央处理器', '图形处理器', '内存', '硬盘'], 0],
  ['HTML 是什么的缩写？', ['超文本标记语言', '层叠样式表', '编程语言', '数据库'], 0],
  ['Python 里列表用哪种括号？', ['()', '[]', '{}', '<>'], 1],
  ['TCP/IP 模型中，IP 协议在哪一层？', ['应用层', '传输层', '网络层', '链路层'], 2],
  ['十六进制 FF 等于十进制的几？', ['15', '16', '255', '256'], 2],
  ['欧姆定律：电压等于？', ['电流 × 电阻', '电流 ÷ 电阻', '电阻 ÷ 电流', '电流 + 电阻'], 0],
  ['常州属于哪个省？', ['浙江', '江苏', '安徽', '山东'], 1],
  ['「三人行，必有我师焉」出自哪本书？', ['《孟子》', '《论语》', '《大学》', '《中庸》'], 1],
  ['水的沸点（一个标准大气压）是多少摄氏度？', ['90', '100', '110', '120'], 1],
  ['一年中白天最长的节气是？', ['春分', '夏至', '秋分', '冬至'], 1],
  ['光在真空中的速度大约是每秒多少公里？', ['3 万', '30 万', '300 万', '3000'], 1],
  ['SQL 里查询数据用哪个关键字？', ['INSERT', 'UPDATE', 'SELECT', 'DELETE'], 2],
  ['一个字节（Byte）有几位（bit）？', ['4', '8', '16', '32'], 1],
  ['「温故而知新」的下一句是？', ['可以为师矣', '学而时习之', '不亦乐乎', '敏而好学'], 0],
  ['跑一圈标准田径场是多少米？', ['200', '300', '400', '500'], 2],
  ['在本校园里，按哪个键打开地图？', ['M', 'B', 'J', 'P'], 0],
  ['电阻的单位是？', ['伏特', '安培', '欧姆', '瓦特'], 2],
];
/** the question for a bell (the same one for everybody that bell) */
export const quizFor = (day: number, bell: number) => (day * 7 + bell * 13) % QUIZ.length;

// ------------------------------------------------------------------------------------------------ helpers

/** what to do now (the 手账's first line), by period */
export const PERIOD_TIP: Record<Period['key'], string> = {
  night: '熄灯了。保安在楼里巡逻，七不思议大多在这时候出现……小心别被手电照到',
  wake: '起床了。清晨去天鹅湖，说不定能看到什么',
  breakfast: '早饭时间：食堂帮厨在招人，也记得吃饱',
  class: '上课时间：去教学楼 / 实训楼的教室找个座位坐下，签到拿学分',
  lunch: '午饭时间：食堂帮厨在招人',
  nap: '午休：去图书馆自习、去顺丰打工，或者四处翻翻找点材料',
  dinner: '晚饭时间：食堂帮厨在招人，田径场跑圈的人多起来了',
  study: '晚自习：坐在图书馆或教室里自习，学识翻倍（喝杯咖啡更快）',
  free: '自由时间：打工、跑圈、合成、跑腿，准备今晚的冒险',
};
