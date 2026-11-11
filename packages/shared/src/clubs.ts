/**
 * 社团（第九批 #12 二期）：二食堂门口的 20 个招新展位，先到先得。
 *
 *   认领：本校学生在空展位前选一个名单里的社团（或自定义），提交申请 → 管理员同意后成为社长，展位换上这个社团的造型。
 *   入社：本校学生在已认领的展位前申请加入 → 社长同意后成为成员。名片上写「XX社 社长 / 成员」。
 *   宣传：社长编辑介绍页（一句话、介绍、近期活动、招新开关）；玩家走近展位就看到宣传条，按 E 看完整介绍。
 *
 * 规则和数字在这里，服务器 apps/server/src/stalls.ts 判定，画法在 apps/client/src/art/clubs.ts。
 */

export interface ClubPreset {
  id: string;
  name: string;
  /** 星级（社团名单.md）→ 展位大小和铭牌 */
  star: 3 | 4 | 5;
  /** 楣板上的简称 */
  sign: string;
}

/** 社团名单.md 里的 34 个社团（顺序同名单）。展位造型按 id 画。 */
export const CLUB_PRESETS: ClubPreset[] = [
  { id: 'korean', name: '韩语社', star: 5, sign: '韩语社' },
  { id: 'reader', name: '读者协会', star: 5, sign: '读者协会' },
  { id: 'electronics', name: '电子协会', star: 5, sign: '电子协会' },
  { id: 'aigc', name: 'AIGC共学共建协会', star: 5, sign: 'AIGC协会' },
  { id: 'aerobics', name: '健美操协会', star: 5, sign: '健美操协会' },
  { id: 'denim', name: '现代牛仔手工艺社', star: 5, sign: '牛仔手工艺社' },
  { id: 'maker', name: '创客协会', star: 5, sign: '创客协会' },
  { id: 'energy', name: '节能志愿者协会', star: 5, sign: '节能志愿者' },
  { id: 'photo', name: '爱影协会', star: 5, sign: '爱影协会' },
  { id: 'dubbing', name: '影言社', star: 5, sign: '影言社' },
  { id: 'craft', name: '指尖造艺社', star: 4, sign: '指尖造艺社' },
  { id: 'robot', name: '机器人协会', star: 4, sign: '机器人协会' },
  { id: 'heritage', name: '非遗文化体验社', star: 4, sign: '非遗体验社' },
  { id: 'vi', name: '虚拟仪器俱乐部', star: 4, sign: '虚拟仪器' },
  { id: 'baking', name: '烘焙社', star: 4, sign: '烘焙社' },
  { id: 'mind', name: '心理健康协会', star: 4, sign: '心理健康' },
  { id: 'dancesport', name: '体育舞蹈社', star: 4, sign: '体育舞蹈社' },
  { id: 'faith', name: '信仰创研社', star: 4, sign: '信仰创研社' },
  { id: 'logic', name: '逻辑数学协会', star: 4, sign: '逻辑数学' },
  { id: 'recite', name: '朗诵协会', star: 4, sign: '朗诵协会' },
  { id: 'referee', name: '体育裁判员协会', star: 3, sign: '裁判员协会' },
  { id: 'literature', name: '勤业文学社', star: 3, sign: '勤业文学社' },
  { id: 'festival', name: '中国传统节日文化社', star: 3, sign: '传统节日社' },
  { id: 'space', name: '理想航天学习团', star: 3, sign: '理想航天' },
  { id: 'chess', name: '棋牌协会', star: 3, sign: '棋牌协会' },
  { id: 'english', name: '基础英语协会', star: 3, sign: '基础英语' },
  { id: 'debate', name: '辩论协会', star: 3, sign: '辩论协会' },
  { id: 'creative', name: '文创协会', star: 3, sign: '文创协会' },
  { id: 'law', name: '校园法苑协会', star: 3, sign: '法苑协会' },
  { id: 'qipao', name: '旗袍社', star: 3, sign: '旗袍社' },
  { id: 'bamboo', name: '竹编社', star: 3, sign: '竹编社' },
  { id: 'oratory', name: '演讲与口才协会', star: 3, sign: '演讲与口才' },
  { id: 'speech', name: '英语演讲协会', star: 3, sign: '英语演讲' },
  { id: 'taekwondo', name: '旋风跆拳道协会', star: 3, sign: '旋风跆拳道' },
];

export const CLUB_BY_ID: Record<string, ClubPreset> = Object.fromEntries(CLUB_PRESETS.map((c) => [c.id, c]));

/** every letter the booths paint (headers + 虚位以待 / 审核中 + the lettering on the backdrops): the font subsets to load */
export const CLUB_TEXT = CLUB_PRESETS.map((c) => c.sign).join('') + '虚位以待审核中?Hello!Hi!VSSpeak!ABC正反';

export const CLUB_RULES = {
  /** 走到展位跟前（米）才能申请认领 / 入社 */
  near: 6,
  /** 宣传条：离展位前沿这么近（米）就弹出 */
  promo: 5,
  /** 一个人最多同时在几个社团里（含申请中） */
  maxJoin: 5,
  /** 社长这么多天没上线，社团自动解散、展位空出来 */
  idleDays: 30,
  /** 社长改介绍的间隔（毫秒） */
  editMs: 10_000,
  name: [2, 10] as const,
  motto: 30,
  intro: 600,
  activity: 120,
  /** 展位气泡两行，每行最多 12 字；替身不参与碰撞或在线人数。 */
  bubble: 24,
  bubbleLine: 12,
  standins: 3,
  /** 认领理由 / 入社留言 */
  note: 60,
};

/** 单行输入统一空白；展示时由客户端按固定宽度分成两行。 */
export const clubBubbleText = (s: string) => s.replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f<>\u200e-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/gu, ' ').trim();
export const clubBubbleLines = (s: string) => {
  const chars = [...s];
  return Array.from({ length: Math.ceil(chars.length / CLUB_RULES.bubbleLine) }, (_, i) => chars.slice(i * CLUB_RULES.bubbleLine, (i + 1) * CLUB_RULES.bubbleLine).join('')).join('\n');
};

export interface ClubStandin { acct: number; name: string; look: number }

/** One stall as everyone sees it (only stalls that are applied for or claimed are in the list). */
export interface StallState {
  /** 展位号 club01…club20 */
  id: string;
  /** 社团编号（数据库） */
  club: number;
  /** 名单里的社团 id；'' = 自定义 */
  preset: string;
  name: string;
  /** 自定义社团的颜色（CLUB_COLORS 的下标） */
  color: number;
  motto: string;
  intro: string;
  activity: string;
  bubble: string;
  /** 社长选择的本社团形象替身，按站位排序。 */
  standins: ClubStandin[];
  /** 招新中 */
  recruit: boolean;
  /** pending = 认领申请等管理员审核 */
  status: 'pending' | 'active';
  /** 社长（或申请人）的账号和名字 */
  acct: number;
  owner: string;
  /** 成员名字（不含社长），最早加入的在前 */
  members: string[];
  /** 成立日期 YYYY-MM-DD */
  since: string;
}

/** The logged-in player's own clubs (pushed after every change that touches them). */
export interface ClubMine {
  /** 我当社长（或申请认领）的社团；rejected = 最近一次申请被拒（note 是管理员给的原因） */
  lead: { club: number; slot: string; name: string; status: 'pending' | 'active' | 'rejected'; note: string } | null;
  /** 我加入 / 申请加入的社团 */
  joined: { club: number; slot: string; name: string; status: 'pending' | 'member' }[];
  /** 社长看：等审核的入社申请 */
  requests: { acct: number; name: string; note: string; at: number }[];
  /** 社长看：成员（可移出 / 转让社长） */
  members: { acct: number; name: string; at: number; student: boolean }[];
  /** 社长及正式成员；null 表示此账号还未同步过游戏形象。 */
  displayCandidates: (Omit<ClubStandin, 'look'> & { look: number | null })[];
}

/** 社团展位的操作（服务器逐条检查：身份、距离、状态）。 */
export type StallMsg =
  | { t: 'stall'; op: 'apply'; id: string; preset: string; name?: string; color?: number; note?: string }
  | { t: 'stall'; op: 'cancel' | 'dissolve' }
  | { t: 'stall'; op: 'edit'; name?: string; color?: number; motto?: string; intro?: string; activity?: string; recruit?: boolean; bubble?: string; standins?: number[] }
  | { t: 'stall'; op: 'join'; id: string; note?: string }
  | { t: 'stall'; op: 'leave'; club: number }
  | { t: 'stall'; op: 'review'; acct: number; ok: boolean }
  | { t: 'stall'; op: 'kick' | 'transfer'; acct: number };
