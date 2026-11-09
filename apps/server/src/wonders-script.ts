/**
 * 七不思议「第八节课」 的剧本 (docs/七不思议设计.md). Server only: answers and later nodes never reach the client.
 * Spots name a real room and, where possible, a real piece of its furniture (`item`, nth of that kind in the room).
 */
export interface Spot { b: string; f: number; room?: string; item?: string; n?: number; x?: number; y?: number; r?: number; offset?: [number, number] }
export interface Decor { id: string; kind: string; at: Spot; text?: string; solid?: boolean; w?: number; d?: number; say?: string[] }
export interface Mood { dark?: number; view?: number; tint?: string; speed?: number; run?: boolean; music?: string; other?: boolean }
export interface ChaserDef { id: string; kind: 'hunt' | 'statue'; name: string; look: string; at: Spot; speed: number; grace?: number }
export interface Fx {
  give?: string[]; take?: string[]; show?: string[]; hide?: string[]; seal?: string[]; unseal?: string[];
  mood?: Mood; chaser?: ChaserDef | null; tp?: Spot; open?: string[]; close?: string[]; check?: Spot; sting?: string; chapter?: number; ending?: 'seat' | 'true'; big?: string; anim?: { kind: 'write' | 'door'; at: Spot; text?: string }; fp?: string[]; hazards?: boolean; bell?: boolean; quiet?: boolean;
}
export interface WNode {
  id: string; ch: number; title: string; after?: string[]; at?: Spot; verb?: string;
  /** one player down here and the story cannot go on: the whole team back to the last task point */
  critical?: boolean;
  /** plates: this many players may be elsewhere (drawing the chaser off), and with two or more the hold is `holdTeam`;
   * `until`: gone after this chapter */
  spare?: number; holdTeam?: number; until?: number;
  kind: 'look' | 'code' | 'use' | 'plates' | 'seq' | 'loop' | 'craft' | 'reach';
  need?: string[]; answer?: string[]; prompt?: string; wrong?: Fx; wrongText?: string[];
  spots?: Spot[]; hold?: number; order?: number[]; passes?: number; gates?: [Spot, Spot]; center?: Spot; anomalies?: string[];
  text?: string[]; pages?: string[][]; fx?: Fx; hints: [string, string, string]; endIf?: string;
}

export const ITEMS: Record<string, { name: string; desc: string }> = {
  calendar: { name: '残破的校历', desc: '1999 年的校历，11 月 9 日被红笔圈了又圈。' },
  shoe: { name: '遗物·左脚的鞋', desc: '第一个怪谈：脚步。鞋底磨穿了，还是湿的。' },
  page: { name: '遗物·点名册残页', desc: '第二个怪谈：名字。缺席一栏被人涂改过。' },
  tape: { name: '绝缘胶带', desc: '电工胶带，黏性还在。' },
  fusewire: { name: '保险丝', desc: '一小卷铅丝。' },
  fuse: { name: '修好的保险', desc: '胶带缠好的保险，能撑一阵子。' },
  arm_l: { name: '假人的左臂', desc: '石膏，上面有指甲抓痕。' },
  arm_r: { name: '假人的右臂', desc: '断口是新的。' },
  leg_l: { name: '假人的左腿', desc: '比想象中沉。' },
  leg_r: { name: '假人的右腿', desc: '里面好像塞满了东西。' },
  hand: { name: '遗物·烧焦的手', desc: '第三个怪谈：手。五指向内，像在抠门缝。' },
  ticket: { name: '遗物·第四顿的饭票', desc: '第四个怪谈：最后一顿。日期 1999.11.09，没有撕。' },
  cassette: { name: '遗物·录音带', desc: '第五个怪谈：声音。标签上写着「别一个人听」。' },
  battery: { name: '电池', desc: '从装订修复室抽屉翻出来的，还有点电。' },
  radio: { name: '旧收音机', desc: '放得了磁带。' },
  radio_full: { name: '装好磁带的收音机', desc: '只差一个足够安静的地方。' },
  photo: { name: '遗物·毕业照的一角', desc: '第六个怪谈：眼睛。只有一个人没被烧掉，脸却看不清。' },
  roll: { name: '点名册原件', desc: '未被涂改的原件：1999.11.09 第八节，孙既白——到。' },
  shard: { name: '镜子碎片', desc: '第七个。照出来的是你自己。' },
};

const J = 'jxl_a', L = 'library', S = 'sx_a', C = 'canteen1', A = 'admin';
export const CLUB: Spot = { b: J, f: 4, room: '文博楼 502 办公室', item: 'cubicle', n: 0 };

/** 前置「入社考核」: per account, no instance. `myst` steps wait for the semester's small mysteries. */
export interface PreStep { id: string; title: string; at?: Spot; verb?: string; myst?: string[]; code?: string[]; prompt?: string; text: string[]; after?: string[] }
export const PRE: PreStep[] = [
  { id: 'p_notice', title: '图书馆 1 楼西侧装订修复室的办公桌上夹着一张招新启事', at: { b: L, f: 0, room: '装订修复', item: 'cubicle', n: 0 }, verb: '看启事',
    text: ['「怪谈研究社 招新。我们研究校园里的七不思议。」', '「入社考核：先自己解开连廊和 404 号书架的小谜题（手账 → 七不思议）。社团活动室：文博楼 502。」', '落款日期是 1999 年。墨迹还没干。'] },
  { id: 'p_myst', title: '解开小谜题「连廊的第 101 步」和「图书馆的 404 号书架」（手账 J → 七不思议）', myst: ['corridor', 'shelf404'], after: ['p_notice'],
    text: ['两张纸条拼在一起：「想进活动室，去问三个地方要密码：旧报纸、值班本、饭卡。」'] },
  { id: 'p_paper', title: '旧报纸：图书馆 2F 自然科学书库的书架', at: { b: L, f: 1, room: '自然科学书库', item: 'shelf', n: 0 }, verb: '翻旧校报', after: ['p_myst'],
    text: ['1999 年 11 月的校报只剩一版。「实训楼昨夜失火，无人伤亡。」', '这是第 7 版。前面六版被人整整齐齐地裁掉了。（密码第一位：版次）'] },
  { id: 'p_log', title: '值班本：行政楼 1F 值班室的办公桌', at: { b: A, f: 0, room: '值班室', item: 'cubicle', n: 0 }, verb: '翻值班日志', after: ['p_myst'],
    text: ['「11 月 9 日。巡楼 3 次。第 3 次听见实训楼有人拍门，推开没人。第 8 节早就下了。」', '后面的字被划掉了。（密码第二位：巡楼次数）'] },
  { id: 'p_card', title: '饭卡：一食堂 1F 值班室的办公桌', at: { b: C, f: 0, room: '值班室', item: 'cubicle', n: 0 }, verb: '看遗失的饭卡', after: ['p_myst'],
    text: ['抽屉里一张失物饭卡，姓名被刮掉了，余额 5 元。', '阿姨的便条：「这孩子说晚上还来吃第四顿，一直没来领。」（密码第三位：余额）'] },
  { id: 'p_door', title: '文博楼 502 办公室：用三位密码打开研究社的抽屉', at: CLUB, verb: '输入密码', after: ['p_paper', 'p_log', 'p_card'], code: ['735'], prompt: '版次 · 巡楼次数 · 余额',
    text: ['抽屉开了。里面是一张入社表，你的名字已经写在上面。字迹像你自己的。', '入社完成：可以在这里发起「七不思议」了。可以约朋友，但他们也要通过考核。'] },
];

const room = (b: string, f: number, r: string, item?: string, n = 0, rr = 2): Spot => ({ b, f, room: r, item, n, r: rr });

export const DECOR: Decor[] = [
  // ---- 序
    // ---- 一：连廊异常（每次循环最多显示一种）
  { id: 'a_hands', kind: 'handprints', at: { b: J, f: 0, x: 726, y: 340 } },
  { id: 'a_figure', kind: 'figure', at: { b: J, f: 0, x: 722, y: 346 } },
  { id: 'a_blood', kind: 'blood_trail', at: { b: J, f: 0, x: 725, y: 332 } },
  { id: 'a_chair', kind: 'chair', at: { b: J, f: 0, x: 727, y: 349 } },
  { id: 'a_text', kind: 'redtext', text: '第101步', at: { b: J, f: 0, x: 724, y: 338 } },
  { id: 'a_shoes', kind: 'shoes', at: { b: J, f: 0, x: 723, y: 354 } },
  // ---- 二
  { id: 'd_board', kind: 'redtext', text: '点名', at: room(J, 4, '阶梯教室 501', 'lectern'), say: ['黑板：第八节 点名。五个人，当晚有一个没来；五份口供，只有一份是假的。', '口供留在他们五个人的教室里（讲台上或地上）：李岚 A310、赵衡 A510、孙既白 B214、吴澄 C306、陈望 E410。'] },
  { id: 't1', kind: 'note', at: room(J, 2, 'A310', 'lectern'), say: ['A310 讲台，李岚的口供：「赵衡到了。」'] },
  { id: 't2', kind: 'note', at: room(J, 4, 'A510', 'lectern'), say: ['A510 讲台，赵衡的口供：「孙既白没到。」'] },
  { id: 't3', kind: 'note', at: room(J, 1, 'B214', 'lectern'), say: ['B214 讲台，孙既白的口供：「赵衡在撒谎。」', '纸的背面全是指甲划的道。'] },
  { id: 't4', kind: 'note', at: room(J, 2, 'C306'), say: ['C306 教室中央的地上，吴澄的口供：「我和李岚都到了。」'] },
  { id: 't5', kind: 'note', at: room(J, 3, 'E410'), say: ['E410 教室中央的地上，陈望的口供：「没来的不是李岚，也不是我。」'] },
  // ---- 三
  { id: 'd_repair', kind: 'note', at: room(S, 1, 'C205 普通车床实训区'), say: ['假人维修单：左臂送 B 区 B202 工作台；右臂在 A 区 A601 机房；左腿在 C 区钳工 C405；右腿在 3D 打印 C505。', '「修好之前别让它一个人待着。」'] },
  { id: 'd_mann_blood', kind: 'blood_pool', at: room(S, 1, 'C205 普通车床实训区') },
  { id: 'd_fire', kind: 'burn', at: room(S, 1, 'C205 普通车床实训区') },
    // ---- 四
  { id: 'd_menu', kind: 'note', at: room(C, 0, '值班室', 'cubicle'), say: ['值班室桌上的留言：「那孩子一天三顿的饭票我都收着：早餐票夹在面点间，午餐票在备餐间，晚餐票在 IC 卡充值处。第四顿 = 前三顿加起来。冷库的锁也是。」（三位数）'] },
  { id: 'm1', kind: 'note', at: room(C, 0, '面点间'), say: ['面点间，早餐票：肉包 2 元 + 豆浆 2 元。'] },
  { id: 'm2', kind: 'note', at: room(C, 0, '备餐间@654.1,535'), say: ['备餐间，午餐票：鸡腿饭 12 元。'] },
  { id: 'm3', kind: 'note', at: room(C, 0, 'IC 卡充值处'), say: ['IC 卡充值处，晚餐票：麻辣烫 10 元。'] },
  { id: 'd_cleaver', kind: 'cleaver', at: room(C, 0, '炉灶间') },
  { id: 'd_k1', kind: 'blood_pool', at: room(C, 0, '炉灶间') },
  { id: 'd_k2', kind: 'blood_trail', at: room(C, 0, '洗消间') },
  { id: 'd_hook1', kind: 'hook', at: { ...room(C, 0, '米面库'), offset: [-1, -0.5] } },
  { id: 'd_hook2', kind: 'hook', at: { ...room(C, 0, '米面库'), offset: [1, -0.5] } },
  { id: 'd_bag', kind: 'bodybag', at: { ...room(C, 0, '米面库'), offset: [0.5, 1] } },
  { id: 'd_cold', kind: 'blood_pool', at: { ...room(C, 0, '米面库'), offset: [0, 0.3] } },
  // ---- 五
  { id: 's_a', kind: 'label', text: '甲', at: room(L, 0, '藏书库', 'shelf', 0) }, { id: 's_b', kind: 'label', text: '乙', at: room(L, 0, '藏书库', 'shelf', 1) },
  { id: 's_c', kind: 'label', text: '丙', at: room(L, 0, '藏书库', 'shelf', 2) }, { id: 's_d', kind: 'label', text: '丁', at: room(L, 0, '藏书库', 'shelf', 3) },
  { id: 'd_404', kind: 'redtext', text: '404', at: room(L, 0, '储藏间@484.6,426.4') },
  // ---- 六
  { id: 'p1', kind: 'portrait', at: room(L, 3, '校史馆 · 序厅'), say: ['第一任校长的像。眼睛转向窗边——窗台上刻着 0。'] },
  { id: 'p2', kind: 'portrait', at: room(L, 3, '校史馆 · 发展历程'), say: ['第二任校长的像。他看着地面，地砖上用血写着 3。'] },
  { id: 'p3', kind: 'portrait', at: room(L, 3, '校史馆 · 荣誉室'), say: ['第三任校长的像。你走到哪他看到哪；镜框背面写着 1。', '排序：第一任、第三任、第二任、再加上发生的那个月（只要个位）。'] },
  { id: 'd_files', kind: 'blood_trail', at: room(A, 3, '档案室') },
  // ---- 七
  { id: 'd_mirror', kind: 'mirror', at: room(J, 0, '女卫生间@783.1,413.6') },
  { id: 'o1', kind: 'candle', at: room(J, 4, '阶梯教室 501', 'lectern') },
  { id: 'o2', kind: 'blood_pool', at: room(J, 4, '阶梯教室 501') },
  { id: 'o3', kind: 'redtext', text: '下课', at: room(J, 4, '阶梯教室 501') },
  { id: 'o4', kind: 'figure', at: room(J, 4, '阶梯教室 501', 'seats', 3), say: ['第七个位子上坐着一个人。校服，湿的鞋，一只手是焦黑的。', '他没有回头。他在等点名。'] },
];

const seat = (n: number): Spot => room(J, 4, '阶梯教室 501', 'seats', n, 2.2);

export const NODES: WNode[] = [
  // ------------------------------------------------------------------- 序
  { id: 'n_roster', ch: 0, title: '活动室（文博楼 502）靠门的第一张办公桌上摊着社员名册', at: room(J, 4, '文博楼 502 办公室', 'cubicle', 0), verb: '翻名册', kind: 'look',
    text: ['社员名册。翻到最后一页，是你们的名字。字迹很新，每个名字后面都有两个小字：补第七。', '再往前翻：每一届都是七个人，每一届都少一个，少的那个名字被人用尺子划掉了。第一届，1999 年。', '门，咔嗒一声，从外面锁上了。'], fx: { sting: 'hit', anim: { kind: 'door', at: room(J, 4, '文博楼 502 办公室') }, big: '门锁上了' },
    hints: ['靠门那张桌子。', '文博楼 502 办公室。', '第一张办公桌。'] },
  { id: 'n_rules', ch: 0, after: ['n_roster'], title: '第二张办公桌的抽屉没关严，里面有社团守则', at: room(J, 4, '文博楼 502 办公室', 'cubicle', 1), verb: '读守则', kind: 'look',
    text: ['《研究社夜间活动守则》。纸被翻烂了，每一条后面都有不同人的笔迹写着「真的」。',
      '一、铃响的时候，站住别动，直到铃声停。', '二、路边熄着火的黑色轿车、大巴，不要靠近。它要是发动了，马上走开。', '三、图书馆里不要跑。', '四、路灯闪的时候，就是它在附近。', '五、老师点名要答到。别盯着看的东西，它才会动。', '六、别吃第四顿。别一个人听录音。', '七、别坐那个空位。'],
    fx: { big: '记住这些规则', bell: true, hazards: true },
    hints: ['第二张办公桌。', '同一个房间。', '文博楼 502 第二张办公桌。'] },
  { id: 'n_calendar', ch: 0, after: ['n_rules'], title: '柜子（活动室最里面的文件柜）里也许有东西能说明「那一天」', at: room(J, 4, '文博楼 502 办公室', 'cabinet', 0), verb: '翻文件柜', kind: 'look',
    text: ['一本 1999 年的校历，有一天被红笔圈了又圈，纸都圈破了。', '旁边贴着便条：「门锁密码，就是我们再也不提的那天。」'], fx: { give: ['calendar'] },
    hints: ['文件柜。', '校历上的日子。', '文博楼 502 的文件柜。'] },
  { id: 'n_date', ch: 0, after: ['n_calendar'], title: '回到活动室的门：门锁要四位数', at: room(J, 4, '文博楼 502 办公室', 'cubicle', 0, 4), verb: '输入门锁', kind: 'code', answer: ['1109'], prompt: '四位数（月 月 日 日）',
    wrong: { sting: 'hit' }, wrongText: ['锁没开。门外有人轻轻笑了一声。'],
    text: ['锁开了。走廊的广播响起电流声：「第八节课，现在开始。」', '全校的灯同时灭了。你们再回过神，已经站在一楼连廊里。'],
    fx: { mood: { dark: 0.9, view: 8, music: 'drone', speed: 1 }, sting: 'bell', big: '第八节课 现在开始', chapter: 1, check: { b: J, f: 0, x: 727, y: 340 }, tp: { b: J, f: 0, x: 727, y: 340 } },
    hints: ['校历上圈的日子：残破的校历在物品里。', '十一月九日。', '答案：1109'] },
  // ------------------------------------------------------------------- 一
  { id: 'n_loop', ch: 1, title: '连廊走不到头。看仔细：有不对劲就往北（回头），没有就往南。连对 3 次', kind: 'loop', passes: 3, center: { b: J, f: 0, x: 727, y: 340 },
    gates: [{ b: J, f: 0, x: 719, y: 363, r: 3 }, { b: J, f: 0, x: 728, y: 317, r: 3 }], anomalies: ['a_hands', 'a_figure', 'a_blood', 'a_chair', 'a_text', 'a_shoes'],
    text: ['这一次，连廊到头了。地上摆着一只左脚的鞋，湿的。', '第一个不思议：脚步。'],
    fx: { give: ['shoe'], open: [J], chapter: 2, check: room(J, 4, '阶梯教室 501'), sting: 'hit' },
    hints: ['连廊的规则：看到不对劲，就回头。', '先走几趟记住连廊本来的样子：墙上、地上本来什么也没有。', '有任何血迹 / 手印 / 人影 / 椅子 / 红字 / 鞋：往北走到文博楼门口。什么都没有：往南走到 D 座西门。'] },
  // ------------------------------------------------------------------- 二
  { id: 'n_chalk', ch: 2, title: '脚印通向楼上：阶梯教室 501（5 楼，教学楼最北头）的讲台', at: room(J, 4, '阶梯教室 501', 'lectern', 0, 3), verb: '走近讲台', kind: 'look',
    text: ['教室没有人。粉笔自己立了起来。', '黑板上开始出现字。一笔一笔，写得很慢。'],
    fx: { anim: { kind: 'write', at: room(J, 4, '阶梯教室 501', 'lectern'), text: '第八节 点名' }, show: ['t1', 't2', 't3', 't4', 't5'], sting: 'bell' },
    hints: ['教学楼最北头的阶梯教室，5 楼。', '走到讲台前。', '阶梯教室 501 讲台。'] },
  { id: 'n_roll', ch: 2, after: ['n_chalk'], title: '收齐五份口供后回到阶梯教室 501 的讲台：谁没来？', at: room(J, 4, '阶梯教室 501', 'lectern'), verb: '回答', kind: 'code', answer: ['孙既白'], prompt: '缺席者的姓名',
    wrong: { chaser: { id: 'teacher', kind: 'hunt', name: '点名的老师', look: 'teacher', at: room(J, 4, '阶梯教室 501', 'lectern'), speed: 3.6 }, sting: 'scream', mood: { dark: 0.95, view: 6, music: 'chase' } }, wrongText: ['讲台后面站起来一个人。「答错了。」'],
    text: ['粉笔自己写下三个字：孙既白。可是这份名册被人改过：墨迹盖在另一行字上。', '老师又抬起头：「现在，答到。」'], fx: { chaser: null, mood: { dark: 0.9, view: 8, music: 'drone' }, anim: { kind: 'write', at: room(J, 4, '阶梯教室 501', 'lectern'), text: '孙既白' } },
    hints: ['口供分散在五间教室的讲台上（黑板写了教室号），都去看一遍。', '赵衡和孙既白的话互相矛盾，假话一定在这两人之中，其余三人说的都是真的。', '答案：孙既白'] },
  { id: 'n_here', ch: 2, after: ['n_roll'], title: '坐到前排的座位旁，一起站够 10 秒：答到', kind: 'plates', spots: [seat(0), seat(1)], hold: 10,
    text: ['「……到。」你们的声音被另一个声音盖过去了。', '讲台的抽屉滑开：点名册残页。第二个不思议：名字。'],
    fx: { give: ['page'], open: [S], chapter: 3, check: { b: S, f: 0, x: 349.4, y: 380.1 }, mood: { dark: 0.92, view: 7, music: 'drone' }, show: ['d_repair', 'd_mann_blood', 'd_fire'], sting: 'hit' },
    hints: ['守则第五条：老师点名要答到。站在座位旁边别动。', '人数不够时只算在场的活跃玩家。', '站在标记的座位旁 10 秒；中途离开要重新数。'] },
  // ------------------------------------------------------------------- 三
  { id: 'n_panel', ch: 3, title: '实训楼没电。从东门进，先找 A 区 2 楼设备间的配电箱', at: room(S, 1, '设备间@430.8,294.5'), verb: '打开配电箱', kind: 'look',
    text: ['配电箱盖子开着，保险烧断了，黑痕一路烧到走廊。', '箱门内侧贴着字条：胶带在 B210 通信实训室的工作台，保险丝在 B502 电子工艺实训室的工作台。'],
    hints: ['A 区 2 楼。', '设备间。', '实训楼 A 区 2 楼设备间中央。'] },
  { id: 'n_tape', ch: 3, after: ['n_panel'], title: '去 B 区 2 楼 B210 通信实训室，翻工作台找胶带', at: room(S, 1, 'B210 通信实训室', 'workbench'), verb: '翻工作台', kind: 'look', text: ['B 区电工台抽屉里有卷胶带。'], fx: { give: ['tape'] },
    hints: ['配电箱字条写了。', 'B 区 2 楼。', 'B210 的工作台。'] },
  { id: 'n_wire', ch: 3, after: ['n_panel'], title: '去 B 区 5 楼 B502 电子工艺实训室，翻工作台找保险丝', at: room(S, 4, 'B502 电子工艺实训室', 'workbench'), verb: '翻工作台', kind: 'look', text: ['铅丝一小卷。楼上有东西拖过的声音。'], fx: { give: ['fusewire'] },
    hints: ['字条说在 B502。', '实训楼 B 区 5F。', 'B502 电工工艺实训室的工作台。'] },
  { id: 'n_fuse', ch: 3, after: ['n_tape', 'n_wire'], title: '把胶带和保险丝合成修好的保险（K 任务手账 → 七不思议详情）', kind: 'craft', need: ['tape', 'fusewire'], text: ['缠好了。'], fx: { take: ['tape', 'fusewire'], give: ['fuse'] },
    hints: ['按 K 打开任务面板，点「合成」。', '同上。', '同上。'] },
  { id: 'n_power', ch: 3, after: ['n_fuse'], title: '装上保险：实训楼 A 区 2F 设备间', at: room(S, 1, '设备间@430.8,294.5'), verb: '装保险', kind: 'use', need: ['fuse'],
    text: ['灯闪了几下，亮了一半。', 'C205 车床实训区的门开了。里面站着一个假人，少了四肢。你们一眨眼，它转过了头。'],
    fx: { take: ['fuse'], anim: { kind: 'door', at: room(S, 1, 'C205 普通车床实训区') }, big: '别把眼睛从它身上移开', mood: { dark: 0.8, view: 11, music: 'drone' }, chaser: { id: 'dummy', kind: 'statue', name: '假人', look: 'dummy', at: room(S, 1, 'C205 普通车床实训区'), speed: 5.2 }, sting: 'hit' },
    hints: ['配电箱在 A 区 2F 设备间。', '站到配电箱前按 E。', '实训楼 A 区设备间（2F），靠近地上的字条。'] },
  ...([['arm_l', 1, 'B202 电路实验室', 'workbench', '左臂：B202 电路实验室的工作台'], ['arm_r', 5, 'A601 计算机机房', 'pc', '右臂：A601 机房的电脑桌'], ['leg_l', 3, 'C405 钳工实训区', 'rack', '左腿：C405 钳工实训区的工具架'], ['leg_r', 4, 'C505 3D 打印实训室', 'rack', '右腿：C505 3D 打印实训室的料架']] as [string, number, string, string, string][]).map(([it, f, r, kind, t]): WNode => ({
    id: `n_${it}`, ch: 3, after: ['n_power'], title: `找回${t}（维修单在 C205 车床实训区地上）`, at: room(S, f, r, kind, 0, 2.2), verb: '拿起来', kind: 'look', text: ['拿到了。别回头太久，也别不回头。'], fx: { give: [it] },
    hints: ['维修单在 C205（2F）。', '守则第五条：盯着假人它就不动；多人时一人盯、一人拿。', t],
  })),
  { id: 'n_assemble', ch: 3, after: ['n_arm_l', 'n_arm_r', 'n_leg_l', 'n_leg_r'], title: '把四肢带回 C205 的车床旁', at: room(S, 1, 'C205 普通车床实训区', 'lathe', 0, 2.6), verb: '装回去', kind: 'use', need: ['arm_l', 'arm_r', 'leg_l', 'leg_r'],
    text: ['最后一个关节咔地合上。假人不动了。', '它胸腔是空的，里面有一只烧焦的手，五指向内，像在抠门缝。', '门上全是指甲印：这扇门，当年是从外面锁的。第三个不思议：手。'],
    fx: { take: ['arm_l', 'arm_r', 'leg_l', 'leg_r'], give: ['hand'], chaser: null, open: [C], chapter: 4, check: { b: C, f: 0, x: 603, y: 547 }, mood: { dark: 0.9, view: 7, tint: '#3a0808', music: 'drone' }, show: ['d_menu', 'm1', 'm2', 'm3', 'd_cleaver', 'd_k1', 'd_k2'], sting: 'hit' },
    hints: ['把四肢都找齐。', 'C205 是实训楼 C 区 2F。', '站到车床旁按 E。'] },
  // ------------------------------------------------------------------- 四
  { id: 'n_kitchen', ch: 4, title: '一食堂。后厨还是热的。炉灶间的铁架上坐着一口大锅', at: room(C, 0, '炉灶间', 'rack'), verb: '掀开锅盖', kind: 'look',
    text: ['锅里煮着的东西，你们不想再看第二眼。', '身后有菜刀拖过地砖的声音。「开饭了。第四顿。」'],
    fx: { check: room(C, 0, '洗消间'), chaser: { id: 'chef', kind: 'hunt', name: '厨子', look: 'chef', at: room(C, 0, '备餐间@654.1,571'), speed: 3.6, grace: 4 }, mood: { dark: 0.92, view: 6.5, tint: '#3a0808', music: 'chase' }, sting: 'scream' },
    hints: ['炉灶间在一楼东侧。', '从西门进，穿过大厅往东。', '一食堂 1F 炉灶间的铁架。'] },
  { id: 'n_valves', ch: 4, after: ['n_kitchen'], title: '卷帘门被锁：同时压住炉灶间铁架旁和洗消间水槽旁的踏板 6 秒（一人时只要铁架旁）', kind: 'plates', spots: [room(C, 0, '炉灶间', 'rack', 0, 2), room(C, 0, '洗消间', 'sink', 0, 2)], hold: 6,
    text: ['某处传来卷帘门升起的声音。米面库那面墙后面，原来有一扇门。'], fx: { unseal: [`${C}:0:米面库`], fp: [`${C}:0:米面库`], anim: { kind: 'door', at: room(C, 0, '米面库') }, big: '冷库开了', show: ['d_hook1', 'd_hook2', 'd_bag', 'd_cold'], sting: 'hit' },
    hints: ['一人引开厨子、一人压机关最稳。', '站着别动 6 秒。', '炉灶间铁架旁 + 洗消间水槽旁。'] },
  { id: 'n_cold', ch: 4, after: ['n_valves'], title: '隐藏冷库（一楼东侧米面库）门上有三位数的锁，线索在值班室桌上', at: room(C, 0, '米面库'), verb: '输入', kind: 'code', answer: ['026', '26'], prompt: '三位数',
    wrong: { sting: 'scream' }, wrongText: ['刀砍在门框上，离你的手只有一寸。'],
    text: ['冷库里挂着什么，地上全是干掉的血。', '角落的袋子里只有一张饭票：1999.11.09，第四顿，没有撕。', '厨子站住了，把刀放下：「那孩子说要回来吃的。」第四个不思议：最后一顿。'],
    fx: { give: ['ticket'], chaser: null, open: [L], chapter: 5, check: { b: L, f: 0, x: 552, y: 446 }, mood: { dark: 0.9, view: 8, tint: '', music: 'drone' }, show: ['s_a', 's_b', 's_c', 's_d'], sting: 'hit' },
    hints: ['一楼值班室的留言写了三张饭票在哪。', '早 4 + 午 12 + 晚 10。', '答案：026'] },
  // ------------------------------------------------------------------- 五
  { id: 'n_catalog', ch: 5, title: '图书馆（别跑）。1 楼西侧编目室的办公桌上有一张目录卡', at: room(L, 0, '编目室', 'cubicle'), verb: '看目录卡', kind: 'look',
    text: ['目录卡：《校史补遗》，架位 404。可这栋楼的架位只编到 399。', '备注：「借阅记录在 2 楼借还服务台。」'], hints: ['1 楼西侧。', '编目室。', '编目室办公桌。'] },
  { id: 'n_pages', ch: 5, after: ['n_catalog'], title: '2 楼东头借还服务台有一本撕开的《校史补遗》，三页线索按队伍人数分配；单人拿到全部三页', at: room(L, 1, '借还服务台', undefined, 0, 3.4), verb: '拿线索页', kind: 'look',
    pages: [['你这一页写着：「乙，放在最后。」'], ['你这一页写着：「丙，紧跟在甲后面。」'], ['你这一页写着：「丁，不是第一个。」']],
    text: ['借阅记录写着：还书处是 1 楼藏书库（西侧）。那里有四个书架，贴着甲乙丙丁。按正确的顺序把书抽出来。'], hints: ['每个人的那一页不同。把它们说出来（Enter 聊天）。', '先固定「乙最后」。', '顺序：甲 丙 丁 乙'] },
  { id: 'n_shelves', ch: 5, after: ['n_pages'], title: '1 楼西侧藏书库：按顺序抽出甲乙丙丁四个书架上的书', kind: 'seq', spots: [room(L, 0, '藏书库', 'shelf', 0, 1.8), room(L, 0, '藏书库', 'shelf', 2, 1.8), room(L, 0, '藏书库', 'shelf', 3, 1.8), room(L, 0, '藏书库', 'shelf', 1, 1.8)],
    wrong: { sting: 'scream', mood: { dark: 0.97, view: 4, music: 'drone' } }, wrongText: ['所有的灯一起灭了。书架之间有东西在翻书。顺序重来。'],
    text: ['储藏间那面墙无声地挪开了。门牌写着 404。'], fx: { unseal: [`${L}:0:储藏间@484.6,426.4`], fp: [`${L}:0:储藏间@484.6,426.4`], anim: { kind: 'door', at: room(L, 0, '储藏间@484.6,426.4') }, big: '404', show: ['d_404'], mood: { dark: 0.9, view: 8, music: 'drone' }, sting: 'hit' },
    hints: ['顺序错了会重置。', '三页纸拼起来只有一种排法。', '甲 → 丙 → 丁 → 乙。'] },
  { id: 'n_404', ch: 5, after: ['n_shelves'], title: '走进隐藏的 404 房间', at: room(L, 0, '储藏间@484.6,426.4'), verb: '捡起来', kind: 'look', text: ['满墙都是同一个名字。地上放着一盘录音带，写着「别一个人听」。第五个不思议：声音。'], fx: { give: ['cassette'] },
    hints: ['在 1F 西侧。', '藏书库隔壁。', '404（原储藏间）房间中央。'] },
  { id: 'n_batt', ch: 5, after: ['n_404'], title: '磁带要放出来。1 楼西侧装订修复室的办公桌抽屉里应该有旧收音机和电池', at: { b: L, f: 0, room: '装订修复', item: 'cubicle', n: 0, r: 2 }, verb: '翻抽屉', kind: 'look', text: ['收音机是坏的，只缺电池——电池也在。'], fx: { give: ['radio', 'battery'] },
    hints: ['装订修复室。', '1 楼西侧。', '办公桌抽屉。'] },
  { id: 'n_rad', ch: 5, after: ['n_batt'], title: '合成：收音机 + 电池 + 录音带（录音带不会消失）', kind: 'craft', need: ['radio', 'battery'], text: ['磁带转起来了，只等一个安静的地方。'], fx: { take: ['radio', 'battery'], give: ['radio_full'] },
    hints: ['K 面板点合成。', '同上。', '同上。'] },
  { id: 'n_play', ch: 5, after: ['n_rad'], title: '6 楼报告厅最安静。到房间中央播放（守则：别一个人听）', at: room(L, 5, '报告厅'), verb: '播放', kind: 'use', need: ['radio_full'],
    text: ['「……门锁了。有人吗？我点过名了，老师，我到了。」', '「他们会说我没来。名册在校史馆那三张脸后面的档案里——」', '拍门声。然后什么也没有了。校史馆在 4 楼。'],
    fx: { chapter: 6, check: { b: L, f: 3, room: '校史馆 · 序厅' }, show: ['p1', 'p2', 'p3'], mood: { dark: 0.92, view: 7, music: 'drone' }, sting: 'bell' },
    hints: ['报告厅在 6F。', '电梯 / 楼梯上去。', '6F 报告厅。'] },
  // ------------------------------------------------------------------- 六
  { id: 'n_eyes', ch: 6, title: '校史馆（4 楼）序厅、发展历程、荣誉室各有一张校长像，看遍。发展历程厅的展柜要四位数', at: room(L, 3, '校史馆 · 发展历程'), verb: '输入', kind: 'code', answer: ['0131'], prompt: '第一任 · 第三任 · 第二任 · 月份个位',
    wrong: { sting: 'scream', chaser: { id: 'eyes', kind: 'statue', name: '校长的影子', look: 'eyes', at: room(L, 3, '校史馆 · 荣誉室'), speed: 4.8 } }, wrongText: ['三张脸同时转向你。'],
    text: ['展柜弹开：一张烧掉大半的毕业照。只有一个人留下了，脸却模糊。第六个不思议：眼睛。', '照片背面：「档案室钥匙在行政楼 2 楼校长办公室桌上。原件在 4 楼档案室第一排档案架。」'],
    fx: { give: ['photo'], chaser: null, fp: [`${J}:0:女卫生间@783.1,413.6`], show: ['d_files', 'd_mirror'], open: [A], check: { b: A, f: 0, x: 381, y: 215 }, sting: 'hit' },
    hints: ['三张像各写着一个数字。', '0、3、1 按「一、三、二」排是 0 1 3，再加 11 月的个位 1。', '答案：0131'] },
  { id: 'n_key', ch: 6, until: 6, after: ['n_eyes'], title: '（可选）行政楼 2 楼校长办公室的办公桌：档案室的钥匙', at: room(A, 1, '校长办公室', 'cubicle', 0, 2.2), verb: '拉开抽屉', kind: 'look',
    text: ['抽屉里有钥匙，压着一封没寄出的信：「名册我改了。对不起。」', '楼上某扇门开了。'], fx: { unseal: [`${A}:3:档案室`], anim: { kind: 'door', at: room(A, 3, '档案室') } },
    hints: ['行政楼 2 楼。', '校长办公室。', '办公桌。'] },
  { id: 'n_roll2', ch: 6, until: 6, after: ['n_key'], title: '（可选，但很重要）行政楼 4F 档案室：第一排档案架', at: room(A, 3, '档案室', 'shelf', 0, 2.2), verb: '翻找', kind: 'look',
    text: ['发黄的原件。「1999.11.09 第八节 孙既白：到。」旁边是一道红线，和一个签名。', '真相：他来了，被反锁，有人改了点名册。这才是能结束这一切的东西。'], fx: { give: ['roll'] },
    hints: ['照片背面写了地点。', '行政楼 4 楼。', '档案室第一排档案架。不拿也能继续，但结局不同。'] },
  { id: 'n_ch7', ch: 6, after: ['n_eyes'], title: '只差第七个了。教学楼 E 座 1 楼东端女卫生间（靠东门）的镜子', at: room(J, 0, '女卫生间@783.1,413.6', undefined, 0, 2.6), verb: '照镜子', kind: 'look',
    text: ['镜子里的你们没有动。', '镜子里有人先笑了。', '世界翻了过来。'],
    fx: { give: ['shard'], chapter: 7, big: '不要回头', tp: { b: J, f: 0, x: 728, y: 317 }, check: { b: J, f: 0, x: 728, y: 317 }, mood: { dark: 0.97, view: 6.5, tint: '#5a0000', other: true, music: 'chase', speed: 1.05 },
      chaser: { id: 'seventh', kind: 'hunt', name: '第七个', look: 'seventh', at: { b: J, f: 0, x: 728, y: 286 }, speed: 3.8, grace: 8 }, sting: 'scream' },
    hints: ['E 座 1 楼，沿东西走廊走到东端。', '东端男卫生间旁的女卫生间，靠 E 座东门。', '走进女卫生间正中，正对镜子按 E。'] },
  // ------------------------------------------------------------------- 七
  // 里世界: the doors out are gone (mood.other). Someone caught watches a teammate and wakes at the next task point; all
  // caught is a fail back to the last one. The last chaser comes up the north stairs, about 30 m from the front row.
  { id: 'n_flee', ch: 7, title: '里世界的连廊。往南跑，一直跑到 E 座西门，别停', kind: 'reach', at: { b: J, f: 0, x: 709, y: 390, r: 3 },
    text: ['门在你们身后关上了。你们不知怎么，站在了阶梯教室 501 里。', '北边的楼梯间里，有人一级一级地往上走。'], fx: { tp: { ...room(J, 4, '阶梯教室 501'), offset: [-1.4, 1.3] }, check: { ...room(J, 4, '阶梯教室 501'), offset: [-1.4, 1.3] }, chaser: { id: 'seventh2', kind: 'hunt', name: '第七个', look: 'seventh', at: { b: J, f: 4, x: 707, y: 175 }, speed: 3.6, grace: 6 }, show: ['o1', 'o2', 'o3'], anim: { kind: 'write', at: room(J, 4, '阶梯教室 501', 'lectern'), text: '点名' }, big: '第八节课' },
    hints: ['按住 Shift 跑。被抓的人会倒下，看着队友跑完；全倒才重来。', '沿连廊一直向南。', 'E 座西门（连廊南头）。'] },
  { id: 'n_hold', ch: 7, spare: 1, after: ['n_flee'], title: '里世界的第八节课：在前排座位上待满时间（离开要重数）。它从北边楼梯上来了，两人以上就留一个人去引开它', kind: 'plates', spots: [seat(0), seat(1), seat(2)], hold: 12, holdTeam: 20,
    text: ['黑板上开始写字：「现在，交上来。」', '脚步声停了。它坐进了第七个位子。'],
    fx: { chaser: null, show: ['o4'], anim: { kind: 'write', at: room(J, 4, '阶梯教室 501', 'lectern'), text: '交上来' }, big: '交上来', sting: 'bell', mood: { dark: 0.95, view: 7, tint: '#3a0000', other: true, music: 'drone' } },
    hints: ['要坐的人数是全队减一（一个人也行），剩下的人去把它引开：一个人只要 12 秒，它上楼前就够了。', '它追最近的人，你跑得比它快。被抓的人倒下观战，下个任务点醒来；坐着的人别动。', '讲台正前方的前排座位，站上去别动。引它的人沿走廊兜圈。'] },
  { id: 'n_final', ch: 7, after: ['n_hold'], title: '讲台前：把所有遗物放上去。第七个位子，要有人坐——或者，要有人答到', at: room(J, 4, '阶梯教室 501', 'lectern', 0, 2.4), verb: '回答', kind: 'code', answer: ['孙既白'], endIf: 'roll', prompt: '点到谁的名字？（填他的名字：结局由你们是否带着原件决定；填「我」：坐下）',
    text: ['……'], hints: ['规则七说别坐那个空位。', '没带点名册原件也能答，但只会是结局一；之后队长在活动室「继续」，能从照镜子之前重来。', '有原件时填「孙既白」。'] },
];

/** 规则怪谈「路边熄火的车」: roadside, between the buildings the story walks through. v = VEHICLES index (black sedan / bus) */
export const CARS: { id: string; look: 'car' | 'bus'; x: number; y: number }[] = [
  { id: 'c1', look: 'car', x: 549.5, y: 490 }, { id: 'c2', look: 'bus', x: 564, y: 510 }, { id: 'c3', look: 'car', x: 672, y: 470 },
  { id: 'c4', look: 'bus', x: 684, y: 520 }, { id: 'c5', look: 'car', x: 462, y: 450 }, { id: 'c6', look: 'car', x: 450, y: 250 },
];

/** Rooms by what they are called on that floor (ids change whenever the plans are rebuilt). `名称@x,y`: the one nearest there. */
export function findRoom(rooms: { id: number; x: number; y: number; area: number; f: [string, string][] }[], f: number, spec: string) {
  const [name, pt] = spec.split('@');
  const all = rooms.filter((r) => r.f[Math.min(f, r.f.length - 1)][1] === name);
  if (!pt) return all[0];
  const [x, y] = pt.split(',').map(Number);
  return all.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
}

/**
 * Dressing: what lies around a room from a chapter on. Laid out around the room's middle, on open floor. `say` makes it
 * something you can read: the story so far, in the words of those who came before.
 */
export const DRESS: { ch: number; b: string; f: number; room: string; kinds: string[]; say?: [string, string[]][] }[] = [
  {ch:0,b:J,f:4,room:'文博楼 502 办公室',kinds:['roster_board','evidence_desk','lecture_clock']},
  {ch:2,b:J,f:4,room:'阶梯教室 501',kinds:['lecture_clock','empty_place','service_light']},
  {ch:3,b:S,f:1,room:'C205 普通车床实训区',kinds:['severed_cable','service_light','evidence_desk']},
  {ch:4,b:C,f:0,room:'米面库',kinds:['frost_unit','hanging_wrap','hanging_wrap','cold_threshold','floor_drain','service_light']},
  {ch:5,b:L,f:0,room:'储藏间@484.6,426.4',kinds:['missing_board','shelf_front','evidence_desk','shelf_front']},
  {ch:6,b:J,f:0,room:'女卫生间@783.1,413.6',kinds:['closed_cubicle','floor_drain','service_light']},
  {ch:7,b:J,f:4,room:'阶梯教室 501',kinds:['roster_board','severed_cable']},
  { ch: 0, b: J, f: 4, room: '文博楼 502 办公室', kinds: ['papers', 'cobweb', 'bag'], say: [['note', ['2019 届社长日记：「这个月第三次有人问我活动室在哪。我们社根本没有贴过招新。」']]] },
  { ch: 1, b: J, f: 4, room: '文博楼 506 会议室', kinds: ['desk_over', 'crack', 'papers'] },
  { ch: 2, b: J, f: 4, room: '阶梯教室 501', kinds: ['chalk_body', 'papers', 'bag', 'doll'], say: [['note', ['课桌上刻着：「第八节根本不在课表上。」下面一行是另一个人的字：「可我们都来上了。」']]] },
  { ch: 2, b: J, f: 2, room: 'A310', kinds: ['desk_over', 'glass', 'wet_steps'] },
  { ch: 2, b: J, f: 4, room: 'A510', kinds: ['lockers_open', 'papers', 'blood_trail'] },
  { ch: 2, b: J, f: 1, room: 'B214', kinds: ['crack', 'handprints', 'bag'], say: [['note', ['一封没写完的检讨：「老师，我真的到了。你为什么要在本子上画圈？」']]] },
  { ch: 2, b: J, f: 2, room: 'C306', kinds: ['papers', 'glass', 'chair'] },
  { ch: 2, b: J, f: 3, room: 'E410', kinds: ['chalk_body', 'desk_over', 'cobweb'] },
  { ch: 3, b: S, f: 1, room: 'C205 普通车床实训区', kinds: ['torso', 'burnt_door', 'glass', 'blood_trail'], say: [['note', ['安全员记录：「车间门的插销是从外面插上的。这不是我们的规定。」']]] },
  { ch: 3, b: S, f: 1, room: '设备间@430.8,294.5', kinds: ['fuse_box', 'burn'] },
  { ch: 3, b: S, f: 1, room: 'B210 通信实训室', kinds: ['papers', 'torso', 'crack'] },
  { ch: 3, b: S, f: 4, room: 'B502 电子工艺实训室', kinds: ['burn', 'glass', 'gurney'] },
  { ch: 3, b: S, f: 1, room: 'B202 电路实验室', kinds: ['handprints', 'lockers_open'] },
  { ch: 3, b: S, f: 5, room: 'A601 计算机机房', kinds: ['desk_over', 'papers', 'cobweb'], say: [['note', ['屏幕自己亮着，光标一闪一闪：SUN JIBAI 已登录 9,862 天。']]] },
  { ch: 3, b: S, f: 3, room: 'C405 钳工实训区', kinds: ['torso', 'blood_pool'] },
  { ch: 3, b: S, f: 4, room: 'C505 3D 打印实训室', kinds: ['doll', 'glass'], say: [['doll', ['打印机床上有一排打印到一半的手。']]] },
  { ch: 4, b: C, f: 0, room: '炉灶间', kinds: ['pot', 'knife_rack', 'blood_trail'] },
  { ch: 4, b: C, f: 0, room: '面点间', kinds: ['tray_rot', 'cleaver'] },
  { ch: 4, b: C, f: 0, room: '洗消间', kinds: ['tray_rot', 'blood_pool', 'wet_steps'] },
  { ch: 4, b: C, f: 0, room: '备餐间@654.1,535', kinds: ['tray_rot', 'pot', 'tray_rot'] },
  { ch: 4, b: C, f: 0, room: 'IC 卡充值处', kinds: ['papers', 'crack'] },
  { ch: 4, b: C, f: 0, room: '值班室', kinds: ['bag', 'cobweb'], say: [['note', ['阿姨的账本：「第四顿我每晚都热着。二十多年了。没人来。」']]] },
  { ch: 5, b: L, f: 0, room: '藏书库', kinds: ['books_fallen', 'books_fallen', 'papers', 'cobweb'] },
  { ch: 5, b: L, f: 0, room: '编目室', kinds: ['papers', 'lockers_open'] },
  { ch: 5, b: L, f: 0, room: '装订修复', kinds: ['books_fallen', 'knife_rack'], say: [['note', ['修复记录：「校报第 1–6 版，奉命裁去。经手人签字处被剪掉了。」']]] },
  { ch: 5, b: L, f: 0, room: '储藏间@484.6,426.4', kinds: ['poster', 'poster', 'poster', 'candle', 'doll'], say: [['poster', ['寻人启事。一张比一张旧，脸是同一张。']]] },
  { ch: 5, b: L, f: 1, room: '借还服务台', kinds: ['books_fallen', 'papers'] },
  { ch: 5, b: L, f: 5, room: '报告厅', kinds: ['chair', 'cobweb', 'chalk_body'] },
  { ch: 6, b: L, f: 3, room: '校史馆 · 序厅', kinds: ['glass', 'burnt_door'] },
  { ch: 6, b: L, f: 3, room: '校史馆 · 发展历程', kinds: ['papers', 'glass'], say: [['note', ['展板：「1999 年，学校安全生产零事故。」有人用指甲把「零」划穿了。']]] },
  { ch: 6, b: L, f: 3, room: '校史馆 · 荣誉室', kinds: ['crack', 'candle'] },
  { ch: 6, b: A, f: 1, room: '校长办公室', kinds: ['desk_over', 'papers', 'glass'] },
  { ch: 6, b: A, f: 3, room: '档案室', kinds: ['papers', 'papers', 'blood_trail', 'cobweb'] },
  { ch: 6, b: J, f: 0, room: '女卫生间@783.1,413.6', kinds: ['wet_steps', 'glass', 'handprints'] },
  { ch: 7, b: J, f: 4, room: '阶梯教室 501', kinds: ['gurney', 'candle', 'candle', 'candle', 'poster', 'blood_pool', 'handprints'] },
];
