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
  calendar: { name: '残破的校历', desc: '1999 年的校历。11 月 9 日被红笔圈了又圈，纸都圈破了。' },
  shoe: { name: '遗物·左脚的鞋', desc: '第一个怪谈：脚步。左脚的布鞋，鞋底磨穿了，摸上去是湿的，有一股烟味。' },
  page: { name: '遗物·点名册残页', desc: '第二个怪谈：名字。「缺席」两个字的墨色，比别处新。' },
  tape: { name: '绝缘胶带', desc: '电工胶带，黏性还在。' },
  fusewire: { name: '保险丝', desc: '一小卷铅丝。' },
  fuse: { name: '修好的保险', desc: '胶带缠好的保险。撑不了太久，够用一晚。' },
  arm_l: { name: '假人的左臂', desc: '石膏的。上面有指甲抓过的道子。' },
  arm_r: { name: '假人的右臂', desc: '断口是新的。' },
  leg_l: { name: '假人的左腿', desc: '比看上去沉。' },
  leg_r: { name: '假人的右腿', desc: '里面塞着东西，一摇就沙沙响。' },
  hand: { name: '遗物·烧焦的手', desc: '第三个怪谈：手。五指向内蜷着，像还抠在门缝里。' },
  ticket: { name: '遗物·第四顿的饭票', desc: '第四个怪谈：最后一顿。夜宵票，1999.11.09，副券没有撕。背面写着「给既白占的座」。' },
  cassette: { name: '遗物·录音带', desc: '第五个怪谈：声音。标签上是另一个人的字：「再也不敢一个人听」。' },
  battery: { name: '电池', desc: '从装订修复室抽屉翻出来的，还有点电。' },
  radio: { name: '旧收音机', desc: '带磁带仓，还能转。' },
  radio_full: { name: '装好磁带的收音机', desc: '只差一个足够安静的地方。' },
  photo: { name: '遗物·合影的一角', desc: '第六个怪谈：眼睛。五个人的合影烧掉了大半，剩下的那个人，脸看不清。' },
  roll: { name: '点名册原件', desc: '没被涂改过的那一本：1999.11.09 第八节，应到 5 实到 5。孙既白——到。' },
  shard: { name: '镜子碎片', desc: '第七个怪谈：空位。镜子里照出来的，是坐下去之后的你。' },
};

const J = 'jxl_a', L = 'library', S = 'sx_a', C = 'canteen1', A = 'admin';
export const CLUB: Spot = { b: J, f: 4, room: '文博楼 502 办公室', item: 'cubicle', n: 0 };

/** 前置「入社考核」: per account, no instance. `myst` steps wait for the semester's small mysteries. */
export interface PreStep { id: string; title: string; at?: Spot; verb?: string; myst?: string[]; code?: string[]; prompt?: string; text: string[]; after?: string[] }
export const PRE: PreStep[] = [
  { id: 'p_notice', title: '图书馆 1 楼西侧装订修复室的办公桌上夹着一张招新启事', at: { b: L, f: 0, room: '装订修复', item: 'cubicle', n: 0 }, verb: '看启事',
    text: ['启事｜「怪谈研究社招新。本社只研究一件事：校园里那些多出来的东西。」', '启事｜「入社考核：自己去数连廊的第 101 步，自己去找 404 号书架（手账 → 七不思议）。」', '启事｜「看得见它们的人，才找得到活动室。文博楼 502。」', '落款的日期是 1999 年。你用手指蹭了一下，墨还没干。'] },
  { id: 'p_myst', title: '解开小谜题「连廊的第 101 步」和「图书馆的 404 号书架」（手账 J → 七不思议）', myst: ['corridor', 'shelf404'], after: ['p_notice'],
    text: ['多出来的一步，不存在的书架，你都找到了。启事的背面慢慢洇出几行字，像刚有人写上去。', '启事背面｜「你看得见。那就再查三样没被改掉的东西：一张旧校报，一本值班日志，一张没人领的饭卡。」', '启事背面｜「每样东西里有一个数。三个数合起来，开活动室的抽屉。」'] },
  { id: 'p_paper', title: '旧报纸：图书馆 2F 自然科学书库的书架', at: { b: L, f: 1, room: '自然科学书库', item: 'shelf', n: 0 }, verb: '翻旧校报', after: ['p_myst'],
    text: ['1999 年 11 月的校报合订本。10 日那一期，只剩最后一版。', '旧校报｜「本报讯：实训楼昨夜失火，扑救及时，无人伤亡。」', '这条消息排在第 7 版的角落。前面六版，被人齐着装订线裁掉了。'] },
  { id: 'p_log', title: '值班本：行政楼 1F 值班室的办公桌', at: { b: A, f: 0, room: '值班室', item: 'cubicle', n: 0 }, verb: '翻值班日志', after: ['p_myst'],
    text: ['值班日志｜「11 月 9 日，夜班。巡楼 3 次。」', '值班日志｜「第 3 次，听见实训楼里有人拍门。推开楼门，没看见人。第八节早就下了。」', '后面还有两行，被人用力划掉了。'] },
  { id: 'p_card', title: '饭卡：一食堂 1F 值班室的办公桌', at: { b: C, f: 0, room: '值班室', item: 'cubicle', n: 0 }, verb: '看遗失的饭卡', after: ['p_myst'],
    text: ['抽屉里有一张没人领的饭卡。姓名那一栏被刮掉了，余额 5 元。', '便条｜「这孩子说晚上还来吃第四顿，叫我给他留着。卡落在窗口，一直没来领。」', '便条夹在饭卡后面，纸已经脆了。'] },
  { id: 'p_door', title: '文博楼 502 办公室：用三位密码打开研究社的抽屉', at: CLUB, verb: '输入密码', after: ['p_paper', 'p_log', 'p_card'], code: ['735'], prompt: '版次 · 巡楼次数 · 余额',
    text: ['抽屉开了。里面只有一张入社表，表头印着「怪谈研究社」。', '姓名那一栏已经填好了，是你的名字。字迹像你自己的。你不记得自己写过。', '（入社完成：可以在这里发起「第八节课」了。可以约朋友，但他们也要各自通过考核。）'] },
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
  { id: 'd_board', kind: 'redtext', text: '点名', at: room(J, 4, '阶梯教室 501', 'lectern'), say: ['黑板｜「第八节，点名。名册上记着：应到五人，实到四人。」', '黑板｜「五个人各留了一句话。照这本名册，只有一句是假的。名册上，谁被记了缺席？」', '粉笔字下面列着五间教室：李岚 A310、赵衡 A510、孙既白 B214、吴澄 C306、陈望 E410。'] },
  { id: 't1', kind: 'note', at: room(J, 2, 'A310', 'lectern'), say: ['A310 的讲台上压着一张问话记录。', '李岚｜「赵衡到了。」'] },
  { id: 't2', kind: 'note', at: room(J, 4, 'A510', 'lectern'), say: ['A510 的讲台上压着一张问话记录。字写得很工整。', '赵衡｜「孙既白没到。」'] },
  { id: 't3', kind: 'note', at: room(J, 1, 'B214', 'lectern'), say: ['B214 讲台上的这一张，和别的不一样。上面的字不是笔写的，是指甲划出来的。', '孙既白｜「赵衡在撒谎。」'] },
  { id: 't4', kind: 'note', at: room(J, 2, 'C306'), say: ['C306 教室中央的地上有一张问话记录。', '吴澄｜「我和李岚都到了。」'] },
  { id: 't5', kind: 'note', at: room(J, 3, 'E410'), say: ['E410 教室中央的地上有一张问话记录。被人揉过，又展平了。', '陈望｜「李岚到了，我也到了。」'] },
  // ---- 三
  { id: 'd_repair', kind: 'note', at: room(S, 1, 'C205 普通车床实训区'), say: ['地上有一张维修单。', '维修单｜「实训假人一具，四肢拆下待修。左臂：B202 工作台。右臂：A601 机房。左腿：C405 工具架。右腿：C505 料架。」', '维修单｜备注栏是另一种笔迹：「修好之前，别让它一个人待着。」'] },
  { id: 'd_mann_blood', kind: 'blood_pool', at: room(S, 1, 'C205 普通车床实训区') },
  { id: 'd_fire', kind: 'burn', at: room(S, 1, 'C205 普通车床实训区') },
    // ---- 四
  { id: 'd_menu', kind: 'note', at: room(C, 0, '值班室', 'cubicle'), say: ['值班室的桌上有一张留言，压在茶缸下面。', '留言｜「那孩子那天三顿的票根我都收着：早饭的在面点间，午饭的在备餐间，晚饭的在充值处。」', '留言｜「他说第四顿要吃顿好的，把前三顿加起来那么多。冷库的锁，我就拨成了这个数。」', '留言｜最底下补了一行：「锁是三位的。不够，前面添零。」'] },
  { id: 'm1', kind: 'note', at: room(C, 0, '面点间'), say: ['面点间的案板下压着一张票根。', '票根｜早饭：肉包 2 元，豆浆 2 元。'] },
  { id: 'm2', kind: 'note', at: room(C, 0, '备餐间@654.1,535'), say: ['备餐间的台面上贴着一张票根。', '票根｜午饭：鸡腿饭 12 元。'] },
  { id: 'm3', kind: 'note', at: room(C, 0, 'IC 卡充值处'), say: ['充值处的窗台上有一张票根，边角卷了。', '票根｜晚饭：麻辣烫 10 元。'] },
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
  { id: 'p1', kind: 'portrait', at: room(L, 3, '校史馆 · 序厅'), say: ['序厅的画像，没有名牌。它的眼睛斜向窗边——窗台上刻着一个 0。', '你换了个位置。它的目光越过你，落在通往荣誉室的门上。'] },
  { id: 'p2', kind: 'portrait', at: room(L, 3, '校史馆 · 发展历程'), say: ['发展历程厅的画像。它一直低头看着地面，地砖上有一个暗红色的 3。', '画框下面压着一张卡片。', '卡片｜「顺着它们看的方向走一遍：序厅，荣誉室，这里。最后添上出事的那个月，只要个位。」'] },
  { id: 'p3', kind: 'portrait', at: room(L, 3, '校史馆 · 荣誉室'), say: ['荣誉室的画像。你走到哪儿，它看到哪儿。镜框背面用铅笔写着一个 1。', '只有你背过身去的时候，它才看向别处：发展历程厅。'] },
  { id: 'd_files', kind: 'blood_trail', at: room(A, 3, '档案室') },
  // ---- 七
  { id: 'd_mirror', kind: 'mirror', at: room(J, 0, '女卫生间@783.1,413.6') },
  { id: 'o1', kind: 'candle', at: room(J, 4, '阶梯教室 501', 'lectern') },
  { id: 'o2', kind: 'blood_pool', at: room(J, 4, '阶梯教室 501') },
  { id: 'o3', kind: 'redtext', text: '下课', at: room(J, 4, '阶梯教室 501') },
  { id: 'o4', kind: 'figure', at: room(J, 4, '阶梯教室 501', 'seats', 3), say: ['第七个位子上坐着一个人。只穿着一只鞋，搁在桌上的那只手是焦黑的。', '他没有回头。他在等点名。'] },
];
const seat = (n: number): Spot => room(J, 4, '阶梯教室 501', 'seats', n, 2.2);

export const NODES: WNode[] = [
  // ------------------------------------------------------------------- 序
  { id: 'n_roster', ch: 0, title: '活动室（文博楼 502）靠门的第一张办公桌上摊着社员名册', at: room(J, 4, '文博楼 502 办公室', 'cubicle', 0), verb: '翻名册', kind: 'look',
    text: ['一本硬皮的社员名册。最后一页是你们的名字，墨迹很新。每个名字后面都跟着三个小字：补第七。', '往前翻。每一届的最后一个名字，都被人用尺子比着划掉了。', '最前面一页是 1999 年那一届。被划掉的名字：陈望。', '门「咔嗒」一声，从外面锁上了。'], fx: { sting: 'hit', anim: { kind: 'door', at: room(J, 4, '文博楼 502 办公室') }, big: '门锁上了' },
    hints: ['靠门那张桌子。', '文博楼 502 办公室。', '第一张办公桌。'] },
  { id: 'n_rules', ch: 0, after: ['n_roster'], title: '第二张办公桌的抽屉没关严，里面有社团守则', at: room(J, 4, '文博楼 502 办公室', 'cubicle', 1), verb: '读守则', kind: 'look',
    text: ['《研究社夜间活动守则》。纸被翻得起了毛，每一条后面都有不同的笔迹写着「真的」。',
      '守则｜一、铃响的时候，站住别动，直到铃声停。', '守则｜二、路边熄着火的黑色轿车、大巴，不要靠近。它要是发动了，马上走开。', '守则｜三、图书馆里不要跑。', '守则｜四、路灯闪的时候，就是它在附近。', '守则｜五、老师点名，要答到。有的东西，你一直看着它，它就不动。', '守则｜六、别吃第四顿。', '守则｜七、别坐那个空位。', '最后一条后面的「真的」写了很多遍，一遍比一遍用力。'],
    fx: { big: '记住这些规则', bell: true, hazards: true },
    hints: ['第二张办公桌。', '同一个房间。', '文博楼 502 第二张办公桌。'] },
  { id: 'n_calendar', ch: 0, after: ['n_rules'], title: '柜子（活动室最里面的文件柜）里也许有东西能说明「那一天」', at: room(J, 4, '文博楼 502 办公室', 'cabinet', 0), verb: '翻文件柜', kind: 'look',
    text: ['文件柜里只有一本 1999 年的校历。有一天被红笔圈了又圈，纸都圈破了。', '便条｜「门锁的密码，就是我们谁也不再提的那一天。」'], fx: { give: ['calendar'] },
    hints: ['文件柜。', '校历上的日子。', '文博楼 502 的文件柜。'] },
  { id: 'n_date', ch: 0, after: ['n_calendar'], title: '回到活动室的门：门锁要四位数', at: room(J, 4, '文博楼 502 办公室', 'cubicle', 0, 4), verb: '输入门锁', kind: 'code', answer: ['1109'], prompt: '四位数（月 月 日 日）',
    wrong: { sting: 'hit' }, wrongText: ['锁没开。走廊里有脚步声，在门外停了一下，又走远了。'],
    text: ['锁开了。走廊的广播「嗞」地响了一声。', '广播｜「第八节课，现在开始。」', '整栋楼的灯同时灭了。再回过神，你们站在一楼的连廊里。'],
    fx: { mood: { dark: 0.9, view: 8, music: 'drone', speed: 1 }, sting: 'bell', big: '第八节课 现在开始', chapter: 1, check: { b: J, f: 0, x: 727, y: 340 }, tp: { b: J, f: 0, x: 727, y: 340 } },
    hints: ['校历上圈的日子：残破的校历在物品里。', '十一月九日。', '答案：1109'] },
  // ------------------------------------------------------------------- 一
  { id: 'n_loop', ch: 1, title: '连廊走不到头。看仔细：有不对劲就往北（回头），没有就往南。连对 3 次', kind: 'loop', passes: 3, center: { b: J, f: 0, x: 727, y: 340 },
    gates: [{ b: J, f: 0, x: 719, y: 363, r: 3 }, { b: J, f: 0, x: 728, y: 317, r: 3 }], anomalies: ['a_hands', 'a_figure', 'a_blood', 'a_chair', 'a_text', 'a_shoes'],
    text: ['这一次，连廊到头了。', '尽头的地上摆着一只布鞋，左脚的。摸上去是湿的，有一股烟味。', '白天数，这条连廊是 100 步。多出来的那一步是他的：他每天晚上从这里走去上课，一直没有走到。', '第一个不思议：脚步。'],
    fx: { give: ['shoe'], open: [J], chapter: 2, check: room(J, 4, '阶梯教室 501'), sting: 'hit' },
    hints: ['连廊的规则：看到不对劲，就回头。', '先走几趟记住连廊本来的样子：墙上、地上本来什么也没有。', '有任何血迹 / 手印 / 人影 / 椅子 / 红字 / 鞋：往北走到文博楼门口。什么都没有：往南走到 D 座西门。'] },
  // ------------------------------------------------------------------- 二
  { id: 'n_chalk', ch: 2, title: '脚印通向楼上：阶梯教室 501（5 楼，教学楼最北头）的讲台', at: room(J, 4, '阶梯教室 501', 'lectern', 0, 3), verb: '走近讲台', kind: 'look',
    text: ['教室里没有人。讲台上的粉笔自己立了起来。', '黑板上开始出现字。一笔一笔，写得很慢。'],
    fx: { anim: { kind: 'write', at: room(J, 4, '阶梯教室 501', 'lectern'), text: '第八节 点名' }, show: ['t1', 't2', 't3', 't4', 't5'], sting: 'bell' },
    hints: ['教学楼最北头的阶梯教室，5 楼。', '走到讲台前。', '阶梯教室 501 讲台。'] },
  { id: 'n_roll', ch: 2, after: ['n_chalk'], title: '看完五间教室的问话记录，回到阶梯教室 501 的讲台：名册上谁被记了缺席？', at: room(J, 4, '阶梯教室 501', 'lectern'), verb: '回答', kind: 'code', answer: ['孙既白'], prompt: '名册上被记为缺席的人',
    wrong: { chaser: { id: 'teacher', kind: 'hunt', name: '点名的老师', look: 'teacher', at: room(J, 4, '阶梯教室 501', 'lectern'), speed: 3.6 }, sting: 'scream', mood: { dark: 0.95, view: 6, music: 'chase' } }, wrongText: ['讲台后面慢慢站起来一个人影。', '点名的老师｜「不对。重新点。」'],
    text: ['粉笔自己写下三个字：孙既白。', '照这本名册，五句话里说假话的，是孙既白自己。', '可是「缺席」两个字的墨色比别处新。它盖在另一个字上面。', '点名的老师｜「现在，答到。」'], fx: { chaser: null, mood: { dark: 0.9, view: 8, music: 'drone' }, anim: { kind: 'write', at: room(J, 4, '阶梯教室 501', 'lectern'), text: '孙既白' } },
    hints: ['问话记录分散在五间教室里（黑板上写了教室号），都去看一遍。', '赵衡和孙既白的话互相矛盾，假话一定在这两人之中，其余三人说的都是真的。', '答案：孙既白'] },
  { id: 'n_here', ch: 2, after: ['n_roll'], title: '站到前排的座位旁别动，一起站够 10 秒：答到', kind: 'plates', spots: [seat(0), seat(1)], hold: 10,
    text: ['「……到。」', '你们的声音被另一个声音盖了过去。那一声，是从后排传来的。', '讲台的抽屉自己滑开了。里面是一页从点名册上撕下来的纸。', '第二个不思议：名字。'],
    fx: { give: ['page'], open: [S], chapter: 3, check: { b: S, f: 0, x: 349.4, y: 380.1 }, mood: { dark: 0.92, view: 7, music: 'drone' }, show: ['d_repair', 'd_mann_blood', 'd_fire'], sting: 'hit' },
    hints: ['守则第五条：老师点名要答到。站在座位旁边别动。', '人数不够时只算在场的活跃玩家。', '站在标记的座位旁 10 秒；中途离开要重新数。'] },
  // ------------------------------------------------------------------- 三
  { id: 'n_panel', ch: 3, title: '实训楼没电。从东门进，先找 A 区 2 楼设备间的配电箱', at: room(S, 1, '设备间@430.8,294.5'), verb: '打开配电箱', kind: 'look',
    text: ['配电箱的盖子开着。保险烧断了，黑痕顺着线槽一路烧到走廊。', '那天晚上的火，就是从这里起来的。', '字条｜箱门内侧贴着：「胶带在 B210 通信实训室的工作台。保险丝在 B502 电子工艺实训室的工作台。」'],
    hints: ['A 区 2 楼。', '设备间。', '实训楼 A 区 2 楼设备间中央。'] },
  { id: 'n_tape', ch: 3, after: ['n_panel'], title: '去 B 区 2 楼 B210 通信实训室，翻工作台找胶带', at: room(S, 1, 'B210 通信实训室', 'workbench'), verb: '翻工作台', kind: 'look', text: ['工作台的抽屉里有一卷电工胶带，黏性还在。'], fx: { give: ['tape'] },
    hints: ['配电箱字条写了。', 'B 区 2 楼。', 'B210 的工作台。'] },
  { id: 'n_wire', ch: 3, after: ['n_panel'], title: '去 B 区 5 楼 B502 电子工艺实训室，翻工作台找保险丝', at: room(S, 4, 'B502 电子工艺实训室', 'workbench'), verb: '翻工作台', kind: 'look', text: ['一小卷保险丝。楼上有什么东西被拖着走，停了一下，又接着拖。'], fx: { give: ['fusewire'] },
    hints: ['字条说在 B502。', '实训楼 B 区 5F。', 'B502 电子工艺实训室的工作台。'] },
  { id: 'n_fuse', ch: 3, after: ['n_tape', 'n_wire'], title: '把胶带和保险丝合成修好的保险（K 任务手账 → 七不思议详情）', kind: 'craft', need: ['tape', 'fusewire'], text: ['保险丝缠好了。能撑一晚。'], fx: { take: ['tape', 'fusewire'], give: ['fuse'] },
    hints: ['按 K 打开任务面板，点「合成」。', '同上。', '同上。'] },
  { id: 'n_power', ch: 3, after: ['n_fuse'], title: '装上保险：实训楼 A 区 2F 设备间', at: room(S, 1, '设备间@430.8,294.5'), verb: '装保险', kind: 'use', need: ['fuse'],
    text: ['灯闪了几下，只亮了一半。', 'C205 车床实训区的门自己开了。里面立着一具实训用的假人，没有四肢。', '你们只眨了一下眼。它的头，转向了门口。'],
    fx: { take: ['fuse'], anim: { kind: 'door', at: room(S, 1, 'C205 普通车床实训区') }, big: '别把眼睛从它身上移开', mood: { dark: 0.8, view: 11, music: 'drone' }, chaser: { id: 'dummy', kind: 'statue', name: '假人', look: 'dummy', at: room(S, 1, 'C205 普通车床实训区'), speed: 5.2 }, sting: 'hit' },
    hints: ['配电箱在 A 区 2F 设备间。', '站到配电箱前按 E。', '实训楼 A 区设备间（2F），靠近地上的字条。'] },
  ...([['arm_l', 1, 'B202 电路实验室', 'workbench', '左臂：B202 电路实验室的工作台'], ['arm_r', 5, 'A601 计算机机房', 'pc', '右臂：A601 机房的电脑桌'], ['leg_l', 3, 'C405 钳工实训区', 'rack', '左腿：C405 钳工实训区的工具架'], ['leg_r', 4, 'C505 3D 打印实训室', 'rack', '右腿：C505 3D 打印实训室的料架']] as [string, number, string, string, string][]).map(([it, f, r, kind, t]): WNode => ({
    id: `n_${it}`, ch: 3, after: ['n_power'], title: `找回${t}（维修单在 C205 车床实训区地上）`, at: room(S, f, r, kind, 0, 2.2), verb: '拿起来', kind: 'look', text: ['拿到了。石膏是凉的，比看上去沉。'], fx: { give: [it] },
    hints: ['维修单在 C205（2F）。', '守则第五条：盯着假人它就不动；多人时一人盯、一人拿。', t],
  })),
  { id: 'n_assemble', ch: 3, after: ['n_arm_l', 'n_arm_r', 'n_leg_l', 'n_leg_r'], title: '把四肢带回 C205 的车床旁', at: room(S, 1, 'C205 普通车床实训区', 'lathe', 0, 2.6), verb: '装回去', kind: 'use', need: ['arm_l', 'arm_r', 'leg_l', 'leg_r'],
    text: ['最后一个关节「咔」地合上。假人不动了。', '它的胸腔是空的。里面搁着一只烧焦的手，五指向内蜷着，像还抠在门缝里。', '回头看车间的门。门板内侧，全是指甲划出来的道子。', '这扇门，那天晚上是从外面插上的。第三个不思议：手。'],
    fx: { take: ['arm_l', 'arm_r', 'leg_l', 'leg_r'], give: ['hand'], chaser: null, open: [C], chapter: 4, check: { b: C, f: 0, x: 603, y: 547 }, mood: { dark: 0.9, view: 7, tint: '#3a0808', music: 'drone' }, show: ['d_menu', 'm1', 'm2', 'm3', 'd_cleaver', 'd_k1', 'd_k2'], sting: 'hit' },
    hints: ['把四肢都找齐。', 'C205 是实训楼 C 区 2F。', '站到车床旁按 E。'] },
  // ------------------------------------------------------------------- 四
  { id: 'n_kitchen', ch: 4, title: '一食堂。后厨还是热的。炉灶间的铁架上坐着一口大锅', at: room(C, 0, '炉灶间', 'rack'), verb: '掀开锅盖', kind: 'look',
    text: ['锅是热的。里面只有小半锅清水，快烧干了。', '有人每天晚上把它烧开，等一个说好要来吃饭的人。', '身后传来刀尖拖过地砖的声音。', '厨子｜「开饭了。第四顿。」'],
    fx: { check: room(C, 0, '洗消间'), chaser: { id: 'chef', kind: 'hunt', name: '厨子', look: 'chef', at: room(C, 0, '备餐间@654.1,571'), speed: 3.6, grace: 4 }, mood: { dark: 0.92, view: 6.5, tint: '#3a0808', music: 'chase' }, sting: 'scream' },
    hints: ['炉灶间在一楼东侧。', '从西门进，穿过大厅往东。', '一食堂 1F 炉灶间的铁架。'] },
  { id: 'n_valves', ch: 4, after: ['n_kitchen'], title: '卷帘门被锁：同时压住炉灶间铁架旁和洗消间水槽旁的踏板 6 秒（一人时压住一处即可）', kind: 'plates', spots: [room(C, 0, '炉灶间', 'rack', 0, 2), room(C, 0, '洗消间', 'sink', 0, 2)], hold: 6,
    text: ['某处传来卷帘门升起的声音。', '米面库最里面的那面墙，原来是一扇门。'], fx: { unseal: [`${C}:0:米面库`], fp: [`${C}:0:米面库`], anim: { kind: 'door', at: room(C, 0, '米面库') }, big: '冷库开了', show: ['d_hook1', 'd_hook2', 'd_bag', 'd_cold'], sting: 'hit' },
    hints: ['一人引开厨子、一人压机关最稳。', '站着别动 6 秒。', '炉灶间铁架旁 + 洗消间水槽旁。'] },
  { id: 'n_cold', ch: 4, after: ['n_valves'], title: '隐藏冷库（一楼东侧米面库）门上有三位数的锁，线索在值班室桌上', at: room(C, 0, '米面库'), verb: '输入', kind: 'code', answer: ['026', '26'], prompt: '三位数',
    wrong: { sting: 'scream' }, wrongText: ['刀砍在门框上，离你的手只有一寸。'],
    text: ['冷库的灯是坏的。铁钩上挂着冻肉，地上的冰碴子是暗红色的。', '角落里有一只长长的袋子，拉链开着。里面是空的，只有一张夜宵票：1999.11.09，副券没有撕。', '夜宵票｜背面有一行圆珠笔字：「给既白占的座。——望」', '厨子站住了。刀尖垂到了地上。', '厨子｜「那孩子说要回来吃的。」', '第四个不思议：最后一顿。'],
    fx: { give: ['ticket'], chaser: null, open: [L], chapter: 5, check: { b: L, f: 0, x: 552, y: 446 }, mood: { dark: 0.9, view: 8, tint: '', music: 'drone' }, show: ['s_a', 's_b', 's_c', 's_d'], sting: 'hit' },
    hints: ['一楼值班室的留言写了三张票根在哪。', '早 4 + 午 12 + 晚 10。', '答案：026'] },
  // ------------------------------------------------------------------- 五
  { id: 'n_catalog', ch: 5, title: '图书馆（别跑）。1 楼西侧编目室的办公桌上有一张目录卡', at: room(L, 0, '编目室', 'cubicle'), verb: '看目录卡', kind: 'look',
    text: ['目录卡｜「《校史补遗》，自印本，1 册。捐赠：怪谈研究社。架位：404。」', '这栋楼的架位只编到 399。', '目录卡｜备注：「借阅记录见 2 楼借还服务台。」'], hints: ['1 楼西侧。', '编目室。', '编目室办公桌。'] },
  { id: 'n_pages', ch: 5, after: ['n_catalog'], title: '2 楼东头借还服务台有一本撕开的《校史补遗》，三页线索按队伍人数分配；单人拿到全部三页', at: room(L, 1, '借还服务台', undefined, 0, 3.4), verb: '拿线索页', kind: 'look',
    pages: [['纸页｜「那晚我先走了，去食堂给他占座。」页脚有一行铅笔字：「乙，放在最后。」'], ['纸页｜「他们来问话，我只说了我自己到了。」页脚有一行铅笔字：「丙，紧跟在甲后面。」'], ['纸页｜「所以我办了这个社。总得有人记得第八节。」页脚有一行铅笔字：「丁，不是第一个。」']],
    text: ['借阅记录只有一行：还书处，1 楼藏书库。', '藏书库有四个书架，贴着甲、乙、丙、丁。书要按顺序抽出来。'], hints: ['每个人手里的那一页不同。把页脚的字告诉队友（Enter 聊天）。', '先固定「乙最后」。', '顺序：甲 丙 丁 乙'] },
  { id: 'n_shelves', ch: 5, after: ['n_pages'], title: '1 楼西侧藏书库：按顺序抽出甲乙丙丁四个书架上的书', kind: 'seq', spots: [room(L, 0, '藏书库', 'shelf', 0, 1.8), room(L, 0, '藏书库', 'shelf', 2, 1.8), room(L, 0, '藏书库', 'shelf', 3, 1.8), room(L, 0, '藏书库', 'shelf', 1, 1.8)],
    wrong: { sting: 'scream', mood: { dark: 0.97, view: 4, music: 'drone' } }, wrongText: ['所有的灯一起灭了。书架之间有翻书的声音，越翻越快。', '（顺序错了，从头再来。）'],
    text: ['藏书库隔壁，储藏间的那面墙无声地挪开了。门牌上写着：404。'], fx: { unseal: [`${L}:0:储藏间@484.6,426.4`], fp: [`${L}:0:储藏间@484.6,426.4`], anim: { kind: 'door', at: room(L, 0, '储藏间@484.6,426.4') }, big: '404', show: ['d_404'], mood: { dark: 0.9, view: 8, music: 'drone' }, sting: 'hit' },
    hints: ['顺序错了会重置。', '三页纸拼起来只有一种排法。', '甲 → 丙 → 丁 → 乙。'] },
  { id: 'n_404', ch: 5, after: ['n_shelves'], title: '走进隐藏的 404 房间', at: room(L, 0, '储藏间@484.6,426.4'), verb: '捡起来', kind: 'look', text: ['墙上贴满了寻人启事，一张压着一张。每一张上都是同一个名字：孙既白。', '地上放着一盘录音带。标签上的字，和《校史补遗》是同一个人的。', '标签｜「他录课用的那盘带子。那晚录音键一直没松。我听过一遍，再也不敢一个人听。」', '第五个不思议：声音。'], fx: { give: ['cassette'] },
    hints: ['在 1F 西侧。', '藏书库隔壁。', '404（原储藏间）房间中央。'] },
  { id: 'n_batt', ch: 5, after: ['n_404'], title: '磁带要放出来。1 楼西侧装订修复室的办公桌抽屉里应该有旧收音机和电池', at: { b: L, f: 0, room: '装订修复', item: 'cubicle', n: 0, r: 2 }, verb: '翻抽屉', kind: 'look', text: ['抽屉里有一台带磁带仓的旧收音机，没装电池。电池在旁边的格子里，还有电。'], fx: { give: ['radio', 'battery'] },
    hints: ['装订修复室。', '1 楼西侧。', '办公桌抽屉。'] },
  { id: 'n_rad', ch: 5, after: ['n_batt'], title: '合成：收音机 + 电池 + 录音带（录音带不会消失）', kind: 'craft', need: ['radio', 'battery'], text: ['磁带卡进去了。它需要一个足够安静的地方。'], fx: { take: ['radio', 'battery'], give: ['radio_full'] },
    hints: ['K 面板点合成。', '同上。', '同上。'] },
  { id: 'n_play', ch: 5, after: ['n_rad'], title: '6 楼报告厅最安静。到房间中央播放录音带', at: room(L, 5, '报告厅'), verb: '播放', kind: 'use', need: ['radio_full'],
    text: ['磁带转了很久，只有机器的嗡嗡声。然后是脚步声，有人走到了门边。', '录音｜「……门推不开。外面有人吗？」', '录音｜「老师，我没走。点名的时候我答了到的，你记了的。」', '录音｜「陈望还在食堂等我。谁跟他说一声，我晚点到。」', '拍门声。一下比一下慢。然后带子空转了很久。', '快到头的地方，换了一个人的声音，很轻。', '录音｜「我只查到这儿：原件没被烧掉。校史馆的展柜里，锁着我们五个人的合影。」', '录音｜「展柜我没能打开。那三张像，一直看着我。」', '校史馆在 4 楼。'],
    fx: { chapter: 6, check: { b: L, f: 3, room: '校史馆 · 序厅' }, show: ['p1', 'p2', 'p3'], mood: { dark: 0.92, view: 7, music: 'drone' }, sting: 'bell' },
    hints: ['报告厅在 6F。', '电梯 / 楼梯上去。', '6F 报告厅。'] },
  // ------------------------------------------------------------------- 六
  { id: 'n_eyes', ch: 6, title: '校史馆（4 楼）序厅、发展历程、荣誉室各有一张画像，看遍。发展历程厅的展柜要四位数', at: room(L, 3, '校史馆 · 发展历程'), verb: '输入', kind: 'code', answer: ['0131'], prompt: '序厅 · 荣誉室 · 发展历程 · 那个月的个位',
    wrong: { sting: 'scream', chaser: { id: 'eyes', kind: 'statue', name: '画像的影子', look: 'eyes', at: room(L, 3, '校史馆 · 荣誉室'), speed: 4.8 } }, wrongText: ['三张脸同时转向你。'],
    text: ['展柜弹开了。里面是一张烧掉大半的合影，五个人只剩下一个。', '剩下的那个人站在最边上。他的脸是花的，像被人用手指反复抹过。第六个不思议：眼睛。', '照片背面有两行钢笔字。这个笔迹，之前没有出现过。', '照片背面｜「档案室的钥匙，我放在行政楼 2 楼那间办公室的抽屉里。原件在 4 楼档案室，第一排架子。」', '照片背面｜「我自己不敢去拿。」'],
    fx: { give: ['photo'], chaser: null, fp: [`${J}:0:女卫生间@783.1,413.6`], show: ['d_files', 'd_mirror'], open: [A], check: { b: A, f: 0, x: 381, y: 215 }, sting: 'hit' },
    hints: ['三张像各带着一个数字，目光指着下一张。', '序厅 0 → 荣誉室 1 → 发展历程 3，再加 11 月的个位 1。', '答案：0131'] },
  { id: 'n_key', ch: 6, until: 6, after: ['n_eyes'], title: '（可选）行政楼 2 楼校长办公室的办公桌：档案室的钥匙', at: room(A, 1, '校长办公室', 'cubicle', 0, 2.2), verb: '拉开抽屉', kind: 'look',
    text: ['抽屉最里面塞着一把钥匙和一个没贴邮票的信封。像是有人趁屋里没人的时候放进来的。', '信｜「名册是我改的。那晚是我带的课，我先走了。我怕。」', '信｜「原件我没敢烧。对不起。」', '信没有署名。楼上有一扇门，自己开了。'], fx: { unseal: [`${A}:3:档案室`], anim: { kind: 'door', at: room(A, 3, '档案室') } },
    hints: ['行政楼 2 楼。', '校长办公室。', '办公桌。'] },
  { id: 'n_roll2', ch: 6, until: 6, after: ['n_key'], title: '（可选，但很重要）行政楼 4F 档案室：第一排档案架', at: room(A, 3, '档案室', 'shelf', 0, 2.2), verb: '翻找', kind: 'look',
    text: ['一本发黄的点名册。这一本，没有被动过。', '点名册｜「1999.11.09 第八节。应到 5，实到 5。孙既白：到。」', '五个人都到了。再想一遍那五句话：这一回，说假话的只剩赵衡一个。', '被改掉的不只是一个字，是他来过这件事。', '带上它。第八节课上，该有人照着这一本点名。'], fx: { give: ['roll'] },
    hints: ['照片背面写了地点。', '行政楼 4 楼。', '档案室第一排档案架。不拿也能继续，但结局不同。'] },
  { id: 'n_ch7', ch: 6, after: ['n_eyes'], title: '只差第七个了。教学楼 E 座 1 楼东端女卫生间（靠东门）的镜子', at: room(J, 0, '女卫生间@783.1,413.6', undefined, 0, 2.6), verb: '照镜子', kind: 'look',
    text: ['六样东西都在你们手里了。名册上的「补第七」，说的就是现在。', '镜子里的人没有跟着动。', '镜子里的那个人坐在一张课桌后面，先笑了。那是坐进第七个位子以后的样子。', '世界翻了过来。'],
    fx: { give: ['shard'], chapter: 7, big: '不要回头', tp: { b: J, f: 0, x: 728, y: 317 }, check: { b: J, f: 0, x: 728, y: 317 }, mood: { dark: 0.97, view: 6.5, tint: '#5a0000', other: true, music: 'chase', speed: 1.05 },
      chaser: { id: 'seventh', kind: 'hunt', name: '第七个', look: 'seventh', at: { b: J, f: 0, x: 728, y: 286 }, speed: 3.8, grace: 8 }, sting: 'scream' },
    hints: ['E 座 1 楼，沿东西走廊走到东端。', '东端男卫生间旁的女卫生间，靠 E 座东门。', '走进女卫生间正中，正对镜子按 E。'] },
  // ------------------------------------------------------------------- 七
  // 里世界: the doors out are gone (mood.other). Someone caught watches a teammate and wakes at the next task point; all
  // caught is a fail back to the last one. The last chaser comes up the north stairs, about 30 m from the front row.
  { id: 'n_flee', ch: 7, title: '里世界的连廊。往南跑，一直跑到 E 座西门，别停', kind: 'reach', at: { b: J, f: 0, x: 709, y: 390, r: 3 },
    text: ['门在身后合上了。再睁眼，是阶梯教室 501。', '黑板上的字还没擦：第八节，点名。', '北边的楼梯间里，有人一级一级地往上走。左脚落地的声音，比右脚轻。', '他是来拿回那六样东西的。那是他的。'], fx: { tp: { ...room(J, 4, '阶梯教室 501'), offset: [-1.4, 1.3] }, check: { ...room(J, 4, '阶梯教室 501'), offset: [-1.4, 1.3] }, chaser: { id: 'seventh2', kind: 'hunt', name: '第七个', look: 'seventh', at: { b: J, f: 4, x: 707, y: 175 }, speed: 3.6, grace: 6 }, show: ['o1', 'o2', 'o3'], anim: { kind: 'write', at: room(J, 4, '阶梯教室 501', 'lectern'), text: '点名' }, big: '第八节课' },
    hints: ['按住 Shift 跑。被抓的人会倒下，看着队友跑完；全倒才重来。', '沿连廊一直向南。', 'E 座西门（连廊南头）。'] },
  { id: 'n_hold', ch: 7, spare: 1, after: ['n_flee'], title: '里世界的第八节课：站在前排座位旁待满时间（离开要重数）。它从北边楼梯上来了，两人以上就留一个人去引开它', kind: 'plates', spots: [seat(0), seat(1), seat(2)], hold: 12, holdTeam: 20,
    text: ['脚步声在门口停了一下，然后走了进来。', '他没有看任何人。他走到第七个位子，坐下，把手放在桌上。', '黑板上开始写字。', '黑板｜「现在，交上来。」'],
    fx: { chaser: null, show: ['o4'], anim: { kind: 'write', at: room(J, 4, '阶梯教室 501', 'lectern'), text: '交上来' }, big: '交上来', sting: 'bell', mood: { dark: 0.95, view: 7, tint: '#3a0000', other: true, music: 'drone' } },
    hints: ['要守住座位的人数是全队减一（一个人也行），剩下的人去把它引开：一个人只要 12 秒，它上楼前就够了。', '它追最近的人，你跑得比它快。被抓的人倒下观战，下个任务点醒来；守座位的人别动。', '讲台正前方的前排座位，站到旁边别动。引它的人沿走廊兜圈。'] },
  { id: 'n_final', ch: 7, after: ['n_hold'], title: '讲台前：把所有遗物放上去。第七个位子，要有人坐——或者，要有人答到', at: room(J, 4, '阶梯教室 501', 'lectern', 0, 2.4), verb: '回答', kind: 'code', answer: ['孙既白'], endIf: 'roll', prompt: '点名的人在等。点谁的名字？（写下一个名字；写「我」，就是自己坐下去）',
    text: ['……'], hints: ['守则第七条：别坐那个空位。那么，该点谁的名字？', '没带点名册原件也能答，但只会是结局一；之后队长在活动室「继续」，能从照镜子之前重来。', '有原件时填「孙既白」。'] },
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
  { ch: 0, b: J, f: 4, room: '文博楼 502 办公室', kinds: ['papers', 'cobweb', 'bag'], say: [['note', ['桌上摊着一本日记，不知道是哪一届社长的。', '日记｜「这个月第三次有人问我活动室在哪。可我们社，从来没贴过招新。」']]] },
  { ch: 1, b: J, f: 4, room: '文博楼 506 会议室', kinds: ['desk_over', 'crack', 'papers'] },
  { ch: 2, b: J, f: 4, room: '阶梯教室 501', kinds: ['chalk_body', 'papers', 'bag', 'doll'], say: [['note', ['课桌｜刻着一行字：「课表只排到第七节。」', '课桌｜下面是另一个人刻的：「可我们都来上了。」']]] },
  { ch: 2, b: J, f: 2, room: 'A310', kinds: ['desk_over', 'glass', 'wet_steps'] },
  { ch: 2, b: J, f: 4, room: 'A510', kinds: ['lockers_open', 'papers', 'blood_trail'] },
  { ch: 2, b: J, f: 1, room: 'B214', kinds: ['crack', 'handprints', 'bag'], say: [['note', ['地上有一封没写完的检讨书。', '检讨书｜「老师，我真的到了。你明明在本子上打了勾的。」']]] },
  { ch: 2, b: J, f: 2, room: 'C306', kinds: ['papers', 'glass', 'chair'] },
  { ch: 2, b: J, f: 3, room: 'E410', kinds: ['chalk_body', 'desk_over', 'cobweb'] },
  { ch: 3, b: S, f: 1, room: 'C205 普通车床实训区', kinds: ['torso', 'burnt_door', 'glass', 'blood_trail'], say: [['note', ['安全记录｜「车间门的插销是从外面插上的。」', '安全记录｜「巡楼的说，门当时虚掩着，他只是照例带上。」']]] },
  { ch: 3, b: S, f: 1, room: '设备间@430.8,294.5', kinds: ['fuse_box', 'burn'] },
  { ch: 3, b: S, f: 1, room: 'B210 通信实训室', kinds: ['papers', 'torso', 'crack'] },
  { ch: 3, b: S, f: 4, room: 'B502 电子工艺实训室', kinds: ['burn', 'glass', 'gurney'] },
  { ch: 3, b: S, f: 1, room: 'B202 电路实验室', kinds: ['handprints', 'lockers_open'] },
  { ch: 3, b: S, f: 5, room: 'A601 计算机机房', kinds: ['desk_over', 'papers', 'cobweb'], say: [['note', ['有一台电脑的屏幕自己亮着，光标一闪一闪。', '屏幕｜登录名：SUN JIBAI。下线时间那一栏，是空的。']]] },
  { ch: 3, b: S, f: 3, room: 'C405 钳工实训区', kinds: ['torso', 'blood_pool'] },
  { ch: 3, b: S, f: 4, room: 'C505 3D 打印实训室', kinds: ['doll', 'glass'], say: [['doll', ['打印机床上有一排打印到一半的手。']]] },
  { ch: 4, b: C, f: 0, room: '炉灶间', kinds: ['pot', 'knife_rack', 'blood_trail'] },
  { ch: 4, b: C, f: 0, room: '面点间', kinds: ['tray_rot', 'cleaver'] },
  { ch: 4, b: C, f: 0, room: '洗消间', kinds: ['tray_rot', 'blood_pool', 'wet_steps'] },
  { ch: 4, b: C, f: 0, room: '备餐间@654.1,535', kinds: ['tray_rot', 'pot', 'tray_rot'] },
  { ch: 4, b: C, f: 0, room: 'IC 卡充值处', kinds: ['papers', 'crack'] },
  { ch: 4, b: C, f: 0, room: '值班室', kinds: ['bag', 'cobweb'], say: [['note', ['一本记到最后一页的账本。', '账本｜「第四顿我每晚都热着。这么多年了，没人来吃。」']]] },
  { ch: 5, b: L, f: 0, room: '藏书库', kinds: ['books_fallen', 'books_fallen', 'papers', 'cobweb'] },
  { ch: 5, b: L, f: 0, room: '编目室', kinds: ['papers', 'lockers_open'] },
  { ch: 5, b: L, f: 0, room: '装订修复', kinds: ['books_fallen', 'knife_rack'], say: [['note', ['修复记录｜「1999 年 11 月 10 日校报，第 1–6 版，奉命裁去。」', '经手人签字的那一格，被整齐地剪掉了。']]] },
  { ch: 5, b: L, f: 0, room: '储藏间@484.6,426.4', kinds: ['poster', 'poster', 'poster', 'candle', 'doll'], say: [['poster', ['寻人启事｜「孙既白，1999 年 11 月 9 日晚走失。知情者请联系怪谈研究社。」', '一张比一张旧。贴的人，这么多年没有换过。']]] },
  { ch: 5, b: L, f: 1, room: '借还服务台', kinds: ['books_fallen', 'papers'] },
  { ch: 5, b: L, f: 5, room: '报告厅', kinds: ['chair', 'cobweb', 'chalk_body'] },
  { ch: 6, b: L, f: 3, room: '校史馆 · 序厅', kinds: ['glass', 'burnt_door'] },
  { ch: 6, b: L, f: 3, room: '校史馆 · 发展历程', kinds: ['papers', 'glass'], say: [['note', ['展板｜「1999 年，全年安全零事故。」', '「零」字被人用指甲划穿了。']]] },
  { ch: 6, b: L, f: 3, room: '校史馆 · 荣誉室', kinds: ['crack', 'candle'] },
  { ch: 6, b: A, f: 1, room: '校长办公室', kinds: ['desk_over', 'papers', 'glass'] },
  { ch: 6, b: A, f: 3, room: '档案室', kinds: ['papers', 'papers', 'blood_trail', 'cobweb'], say: [['note', ['档案袋｜封面：「实训楼火情，结案。附件：点名册一本。」', '封条是完整的。这么多年，没有人拆开过。']]] },
  { ch: 6, b: J, f: 0, room: '女卫生间@783.1,413.6', kinds: ['wet_steps', 'glass', 'handprints'] },
  { ch: 7, b: J, f: 4, room: '阶梯教室 501', kinds: ['gurney', 'candle', 'candle', 'candle', 'poster', 'blood_pool', 'handprints'], say: [['note', ['地上有一本摊开的签到本，每一页都是 11 月 9 日。', '签到本｜每一年的这一页，都有一个不同的笔迹替他写了「到」。第一个笔迹，是陈望的。']]] },
];
