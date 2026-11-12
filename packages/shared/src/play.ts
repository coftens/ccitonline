/**
 * 第八批 gameplay rules shared by client (what to show / grey out) and server (what to allow): who a player is,
 * reputation and credit, what they unlock, items and shops, errands, relationships between players.
 * The server is the authority; the client only uses these to explain.
 */
import type { CampusMeta } from './world';
import type { SemState, StatKey } from './semester';
import { WONDER_TICKET_REQUIREMENTS, type ExploreProgress } from './progress';
import { FISHING_LOOT, type FishingStats } from './fishing';
import { FARM_ITEMS } from './farming';
import type { FarmOrderState } from './farming';
import { CAMPUS_PICNIC_ITEMS } from './campusPicnicItems';

// ------------------------------------------------------------------------------------------------ identity

/** guest: a 「幽灵」 nobody sees · player: a registered account · student: verified (姓名 + 学号, admin approved) */
export type Role = 'guest' | 'player' | 'student';
export const ROLE_NAME: Record<Role, string> = { guest: '游客', player: '玩家', student: '本校学生' };

// ------------------------------------------------------------------------------------------------ reputation, credit

/** Reputation per source; all but `adopted` (a feedback the admin took up) count toward the daily cap. */
export const REP = { login: 3, stamp: 2, npc: 1, pet: 1, rate: 2, quest: 2, adopted: 10, cap: 30 } as const;
export const CREDIT = { start: 60, max: 100, activeSec: 600, chat: -10, takedown: -5 } as const;

export const RANKS: [number, string][] = [[0, '新生'], [10, '熟面孔'], [60, '校园达人'], [150, '常信名人'], [300, '校园传说']];

export function rankOf(rep: number): { name: string; next: { at: number; name: string } | null } {
  let i = 0;
  while (i + 1 < RANKS.length && rep >= RANKS[i + 1][0]) i++;
  const n = RANKS[i + 1];
  return { name: RANKS[i][1], next: n ? { at: n[0], name: n[1] } : null };
}

export interface Gate {
  what: string;
  role: Role;
  rep: number;
  credit: number;
}

/** What each thing needs (one place: the server checks these, the client greys buttons with the shortfall). */
export const GATES = {
  rate: { what: '食堂评价', role: 'student', rep: 10, credit: 60 },
  adopt: { what: '登记小动物', role: 'student', rep: 60, credit: 70 },
  propose: { what: '提名、评论、传照片', role: 'student', rep: 0, credit: 60 },
  vote: { what: '点赞', role: 'player', rep: 0, credit: 0 },
  report: { what: '举报', role: 'player', rep: 0, credit: 0 },
  pet: { what: '和小动物互动', role: 'player', rep: 0, credit: 0 },
  quest: { what: '跑腿任务', role: 'player', rep: 0, credit: 0 },
  relate: { what: '和玩家互动', role: 'player', rep: 0, credit: 0 },
} as const satisfies Record<string, Gate>;
export type GateId = keyof typeof GATES;

const ROLE_RANK: Record<Role, number> = { guest: 0, player: 1, student: 2 };

/** null when allowed, else what is missing (「需要本校学生认证」「声望还差 12」…). */
export function gateShort(g: GateId, s: { role: Role; rep: number; credit: number } | null): string | null {
  const G: Gate = GATES[g];
  const role = s?.role ?? 'guest';
  if (ROLE_RANK[role] < ROLE_RANK[G.role]) return role === 'guest' ? '登录账号后才能' + G.what : '需要本校学生认证';
  const miss: string[] = [];
  if (s!.rep < G.rep) miss.push(`声望还差 ${G.rep - s!.rep}`);
  if (s!.credit < G.credit) miss.push(`信用还差 ${G.credit - s!.credit}`);
  return miss.length ? miss.join('，') : null;
}

export const ADOPT = { perDays: 7, perAccount: 3, total: 60 } as const;

// ------------------------------------------------------------------------------------------------ hunger, coins

export const HUNGER = { start: 80, max: 100, perSec: 1 / 90, warn: 30, weak: 10 } as const;
export const COINS = { start: 30, login: 5 } as const;

// ------------------------------------------------------------------------------------------------ items

export type ItemCat = 'food' | 'pet' | 'tool' | 'mat' | 'errand' | 'clue' | 'keep';
export const ITEM_CAT_NAME: Record<ItemCat, string> = {
  food: '食物', pet: '宠物零食', tool: '工具 · 玩具', mat: '材料', errand: '跑腿物品', clue: '线索', keep: '收藏品',
};

export interface ItemDef {
  id: string;
  name: string;
  cat: ItemCat;
  desc: string;
  /** 获得方式 */
  how: string;
  /** shop price (校园币) */
  price?: number;
  /** eating it fills hunger by this much */
  food?: number;
  /** a treat for cats / dogs, and the affection it gives */
  feeds?: 'cat' | 'dog';
  aff?: number;
  /** a toy for playing with cats / dogs (kept) */
  play?: 'cat' | 'dog';
  /** 第九批: eating / drinking it speeds up this ability's experience for a while */
  buff?: StatKey;
  /** reading it: experience in an ability */
  xp?: [StatKey, number];
  /** a toy you use where you stand: throw it, fly it */
  toy?: 'plane' | 'kite';
}

export const ITEMS: ItemDef[] = [
  ...FARM_ITEMS,
  ...CAMPUS_PICNIC_ITEMS,
  { id: 'fishing_rod', name: '竹制鱼竿', cat: 'tool', desc: '竹竿、棉线与铜线鱼钩做成的耐用鱼竿。断线后鱼竿仍然保留，重新挂饵即可。', how: '随处合成：竹签×3 + 棉线×2 + 电线×1；渔屋旁免费采集材料' },
  { id: 'fishing_bait', name: '蚯蚓鱼饵', cat: 'tool', desc: '每次甩竿消耗一份，逃鱼也会消耗。1 份蚯蚓饵料可合成 8 份鱼饵。', how: '合成：蚯蚓饵料×1 → 鱼饵×8' },
  ...FISHING_LOOT.filter(d => d.kind !== 'material' || d.id === 'bait_feed').map((d): ItemDef => ({ id: d.id, name: d.name, cat: d.kind === 'material' ? 'mat' : 'keep', desc: `${d.desc} 溪畔渔屋收购价 ${d.price} 校园币。`, how: d.id === 'bait_feed' ? '渔屋旁的蚯蚓土堆免费采集 · 钓鱼' : '校园河流钓鱼 · 溪畔渔屋售卖' })),
  // food
  { id: 'baozi', name: '肉包', cat: 'food', desc: '一食堂早餐窗口的招牌，皮薄馅大，冒着热气。', how: '食堂购买 · 跑腿奖励', price: 2, food: 20 },
  { id: 'soymilk', name: '豆浆', cat: 'food', desc: '现磨的，配肉包刚好。', how: '食堂购买', price: 2, food: 10 },
  { id: 'jianbing', name: '煎饼果子', cat: 'food', desc: '加蛋加脆，早八前的续命神器。', how: '食堂购买', price: 5, food: 30 },
  { id: 'chicken_rice', name: '鸡腿饭', cat: 'food', desc: '一整只大鸡腿盖在米饭上，午饭首选。', how: '食堂购买 · 跑腿奖励', price: 12, food: 55 },
  { id: 'malatang', name: '麻辣烫', cat: 'food', desc: '二食堂自选称重，辣度自己挑。', how: '第二食堂购买', price: 10, food: 45 },
  { id: 'lemonade', name: '冰鲜柠檬水', cat: 'food', desc: '尤力克柠檬的清香，冰凉酸甜。', how: '蜜雪冰城购买', price: 4, food: 6, buff: 'fit' },
  { id: 'icecream', name: '新鲜冰淇淋', cat: 'food', desc: '奶香软冰淇淋配脆甜筒。', how: '蜜雪冰城购买', price: 3, food: 8, buff: 'cha' },
  { id: 'latte', name: '生椰拿铁', cat: 'food', desc: '椰乳与浓缩咖啡融合，椰香顺滑。', how: '库迪咖啡购买', price: 9, food: 8, buff: 'int' },
  // Representative products from the brands' official menus; prices are campus coins.
  // Keep the three original item ids above so existing bags and collections survive.
  { id: 'mx_strawberry_shake', name: '草莓摇摇奶昔', cat: 'food', desc: '冰淇淋、茶汤和草莓果酱，喝前摇一摇。', how: '蜜雪冰城购买', price: 6, food: 12, buff: 'cha' },
  { id: 'mx_jasmine_milk', name: '茉莉奶绿', cat: 'food', desc: '清香茉莉茶与奶香相伴，口感轻盈。', how: '蜜雪冰城购买', price: 6, food: 8, buff: 'cra' },
  { id: 'mx_coffee_float', name: '雪王雪顶咖啡', cat: 'food', desc: '咖啡顶上一团软冰淇淋，甜苦交融。', how: '蜜雪冰城购买', price: 7, food: 10, buff: 'int' },
  { id: 'cotti_americano', name: '铂金精品', cat: 'food', desc: '库迪金奖美式系列，清爽的黑咖啡。', how: '库迪咖啡购买', price: 8, food: 4, buff: 'int' },
  { id: 'cotti_classic_latte', name: '经典拿铁', cat: 'food', desc: '浓缩咖啡加入牛奶，奶香与咖啡香平衡。', how: '库迪咖啡购买', price: 9, food: 8, buff: 'int' },
  { id: 'cotti_mocha', name: '摩卡', cat: 'food', desc: '咖啡、牛奶与巧克力风味的组合。', how: '库迪咖啡购买', price: 11, food: 12, buff: 'int' },
  { id: 'cotti_cappuccino', name: '卡布奇诺', cat: 'food', desc: '细密奶泡盖在浓缩咖啡和牛奶上。', how: '库迪咖啡购买', price: 10, food: 8, buff: 'int' },
  { id: 'cotti_orange_americano', name: '橙C美式', cat: 'food', desc: '橙香果味搭配美式咖啡，酸甜清爽。', how: '库迪咖啡购买', price: 10, food: 6, buff: 'int' },
  { id: 'bread', name: '面包', cat: 'food', desc: '超市的切片面包，顶饿。', how: '商铺购买', price: 4, food: 18 },
  { id: 'apple', name: '苹果', cat: 'food', desc: '红彤彤的，一天一个。', how: '商铺购买 · 跑腿奖励', price: 3, food: 12 },
  // pet treats
  { id: 'cat_stick', name: '猫条', cat: 'pet', desc: '猫咪无法拒绝的液体零食，撕开就有猫跑来。', how: '救助站小卖部 · 跑腿奖励', price: 3, feeds: 'cat', aff: 3 },
  { id: 'cat_can', name: '猫罐头', cat: 'pet', desc: '整块肉的主食罐，猫咪的过年饭。', how: '救助站小卖部 · 跑腿奖励', price: 8, feeds: 'cat', aff: 5 },
  { id: 'cat_food', name: '猫粮', cat: 'pet', desc: '一小把干粮，日常投喂。', how: '救助站小卖部', price: 2, feeds: 'cat', aff: 2 },
  { id: 'dog_food', name: '狗粮', cat: 'pet', desc: '一小把狗粮，狗狗吃得很香。', how: '救助站小卖部', price: 2, feeds: 'dog', aff: 2 },
  { id: 'dog_chew', name: '磨牙棒', cat: 'pet', desc: '能啃好久的牛皮棒。', how: '救助站小卖部 · 跑腿奖励', price: 4, feeds: 'dog', aff: 4 },
  // toys (kept)
  { id: 'teaser', name: '逗猫棒', cat: 'tool', desc: '一根带羽毛的小棒，晃一晃猫就扑上来。', how: '救助站小卖部', price: 10, play: 'cat' },
  { id: 'ball', name: '网球', cat: 'tool', desc: '扔出去，狗狗会叼回来。', how: '救助站小卖部', price: 6, play: 'dog' },
  // errands
  { id: 'parcel', name: '快递包裹', cat: 'errand', desc: '贴着取件码的纸箱，挺沉。', how: '跑腿任务' },
  { id: 'book', name: '图书', cat: 'errand', desc: '贴着索书号的书，要按时还。', how: '跑腿任务' },
  { id: 'papers', name: '文件袋', cat: 'errand', desc: '牛皮纸文件袋，里面是要盖章的材料。', how: '跑腿任务' },
  { id: 'lunchbox', name: '打包饭盒', cat: 'errand', desc: '帮人带的饭，趁热送过去。', how: '跑腿任务' },
  { id: 'coffee_cup', name: '外带咖啡', cat: 'errand', desc: '两杯美式，杯套上写着名字。', how: '跑腿任务' },
  { id: 'kibble_bag', name: '一袋猫粮', cat: 'errand', desc: '捐给救助站的大袋猫粮。', how: '跑腿任务' },
  // keepsakes
  { id: 'badge', name: '校徽徽章', cat: 'keep', desc: '常信的校徽，别在书包上。', how: '跑腿任务的额外奖励' },
  { id: 'postcard', name: '校园明信片', cat: 'keep', desc: '印着图文信息中心的明信片。', how: '跑腿任务的额外奖励' },
  { id: 'ginkgo', name: '银杏叶书签', cat: 'keep', desc: '金黄的银杏叶压成的书签。', how: '跑腿任务的额外奖励' },
  { id: 'paw_sticker', name: '爪印贴纸', cat: 'keep', desc: '救助站志愿者送的贴纸。', how: '第一次喂救助站的动物' },
  // 第九批: the supermarkets — snacks, drinks that help you train, stationery
  { id: 'noodles', name: '泡面', cat: 'food', desc: '红烧牛肉味，宿舍夜宵之王。', how: '超市购买', price: 5, food: 35 },
  { id: 'chips', name: '薯片', cat: 'food', desc: '原味大包装，一个人吃不完。', how: '超市购买', price: 4, food: 12 },
  { id: 'spicy_strip', name: '辣条', cat: 'food', desc: '五毛钱的快乐，现在涨到两块了。', how: '超市购买', price: 2, food: 8 },
  { id: 'water', name: '矿泉水', cat: 'food', desc: '跑完圈来一瓶。', how: '超市购买', price: 1, food: 3 },
  { id: 'coffee_can', name: '速溶咖啡', cat: 'food', desc: '冲一杯，接下来 15 分钟学识经验 ×1.5。', how: '超市购买', price: 4, food: 4, buff: 'int' },
  { id: 'energy_drink', name: '功能饮料', cat: 'food', desc: '喝一罐，接下来 15 分钟体能经验 ×1.5。', how: '超市购买', price: 6, food: 6, buff: 'fit' },
  { id: 'chocolate', name: '巧克力', cat: 'food', desc: '分给别人一块，接下来 15 分钟魅力经验 ×1.5。', how: '超市购买', price: 5, food: 10, buff: 'cha' },
  { id: 'notebook', name: '学霸笔记', cat: 'tool', desc: '学长留下的复印笔记。读一遍：学识 +4。', how: '超市购买', price: 6, xp: ['int', 4] },
  // materials (翻找 · 超市)
  { id: 'cardboard', name: '纸板', cat: 'mat', desc: '拆开的快递纸箱，还算结实。', how: '快递柜旁的纸箱堆 · 回收桶' },
  { id: 'tape', name: '胶带', cat: 'mat', desc: '一卷透明胶，什么都能粘。', how: '超市购买 · 柜子', price: 2 },
  { id: 'battery', name: '电池', cat: 'mat', desc: '5 号电池，电量还有一半。', how: '超市购买 · 柜子 · 回收桶', price: 3 },
  { id: 'wire', name: '电线', cat: 'mat', desc: '一截剥了皮的铜导线。', how: '实训楼零件架 · 工作台' },
  { id: 'bottle', name: '塑料瓶', cat: 'mat', desc: '洗干净的空饮料瓶。', how: '分类回收桶' },
  { id: 'newspaper', name: '旧报纸', cat: 'mat', desc: '上个月的校报，折飞机正好。', how: '回收桶 · 书架 · 课桌抽屉' },
  { id: 'screw', name: '螺丝', cat: 'mat', desc: '几颗 M3 螺丝，来自不知道哪台机器。', how: '实训楼零件架 · 车棚' },
  { id: 'cloth', name: '布头', cat: 'mat', desc: '一块软软的碎布。', how: '校园搜寻 · 钓鱼 · 园艺合成台拆旧靴' },
  { id: 'bulb', name: '小灯泡', cat: 'mat', desc: '手电筒用的小灯泡。', how: '超市购买 · 零件架', price: 4 },
  { id: 'magnet', name: '磁铁', cat: 'mat', desc: '从旧喇叭上拆下来的磁铁。', how: '实训楼零件架 · 车棚' },
  { id: 'lens', name: '放大镜片', cat: 'mat', desc: '图书馆旧放大镜上掉下来的镜片。', how: '图书馆书架（少见）' },
  { id: 'string', name: '棉线', cat: 'mat', desc: '一卷白棉线。', how: '超市购买 · 储物柜', price: 2 },
  { id: 'bamboo', name: '竹签', cat: 'mat', desc: '细细的竹签，做风筝骨架。', how: '超市购买 · 储物柜', price: 2 },
  // made things (合成)
  { id: 'paper_plane', name: '纸飞机', cat: 'tool', desc: '用旧报纸折的。站在空地上扔出去看看能飞多远。', how: '合成：旧报纸', toy: 'plane' },
  { id: 'cat_bed', name: '猫窝', cat: 'tool', desc: '纸板和布头做的小窝。送到救助站，猫咪们会很喜欢。', how: '合成：纸板×2 + 布头 + 胶带' },
  { id: 'flashlight', name: '手电筒', cat: 'tool', desc: '自制的手电筒。夜里能照亮脚下，也能照见一些白天看不见的东西。', how: '合成：电池 + 塑料瓶 + 小灯泡 + 胶带（实训楼工作台）' },
  { id: 'kite', name: '风筝', cat: 'tool', desc: '报纸糊的风筝。去田径场放一放。', how: '合成：旧报纸×2 + 竹签 + 棉线', toy: 'kite' },
  { id: 'radio', name: '收音机', cat: 'tool', desc: '自己焊的矿石收音机，沙沙作响。', how: '合成：电线×2 + 电池 + 磁铁 + 螺丝×2（实训楼工作台，手艺 3 级）' },
  { id: 'telescope', name: '望远镜', cat: 'tool', desc: '两个塑料瓶和一块镜片做的望远镜，看星星够用了。', how: '合成：塑料瓶×2 + 放大镜片 + 胶带（实训楼工作台，手艺 3 级）' },
  { id: 'wonders_ticket', name: '七不思议门票', cat: 'tool', desc: '盖有校园印章的齿孔纸票。使用后永久开放七不思议并接取校园调查；暂停、续玩和重玩均不再收费。', how: `第一食堂 3F 学生服务中心柜台：集齐护照、10 个成就、累计 9 个每日委托，再支付 ${WONDER_TICKET_REQUIREMENTS.price} 校园币` },
  // 七不思议 clues
  { id: 'note_404', name: '纸条「404」', cat: 'clue', desc: '从连廊松动的地砖下取出来的：「图书馆 · 5F · 404」。字迹很旧了。', how: '七不思议 · 连廊的第 101 步' },
  { id: 'old_diary', name: '阿信的旧日记', cat: 'clue', desc: '2004 届学长的日记。最后几页写着毕业那天的约定，和六处线索。', how: '七不思议 · 图书馆的 404 号书架' },
  { id: 'note_2004', name: '纸条「2004」', cat: 'clue', desc: '照着天鹅的水纹抄下来的四个数字。阿信他们毕业的那一年。', how: '七不思议 · 天鹅湖的暗号' },
  { id: 'radio_note', name: '电台抄录', cat: 'clue', desc: '2004 年 6 月 30 日，校园广播站最后一期节目里的几句话。', how: '七不思议 · 午夜电台' },
  { id: 'copper_key', name: '铜钥匙', cat: 'clue', desc: '夜里那只戴铜牌的黑猫叼来的钥匙，生了绿锈。', how: '七不思议 · 救助站的第 61 只猫' },
  { id: 'star_chart', name: '星图', cat: 'clue', desc: '照着广场台阶上七个小凹坑画的。连起来是北斗，勺柄指向奠基石。', how: '七不思议 · 下沉广场的星图' },
  { id: 'time_capsule', name: '时间胶囊', cat: 'keep', desc: '2004 届留在奠基石后面的信盒。信的末尾有半页空白，留给打开它的人。', how: '七不思议 · 奠基石下的时间胶囊' },
  { id: 'diploma', name: '毕业证书', cat: 'keep', desc: '「常信奇妙学期」毕业证书。姓名那一栏，是你自己的名字。', how: '学分满 100、解开七不思议，参加毕业典礼' },
  // 校园盲盒 (超市扭蛋机)
  { id: 'g_swan', name: '天鹅玩偶', cat: 'keep', desc: '天鹅湖的天鹅，毛茸茸的。', how: '校园盲盒' },
  { id: 'g_orange_cat', name: '橘猫挂件', cat: 'keep', desc: '一只圆滚滚的橘猫。', how: '校园盲盒' },
  { id: 'g_black_cat', name: '黑猫挂件', cat: 'keep', desc: '眼睛是金色的。学校里的黑猫都叫煤球，这只大概也是。（隐藏款）', how: '校园盲盒' },
  { id: 'g_motto', name: '校训书签', cat: 'keep', desc: '金属书签，刻着校训。', how: '校园盲盒' },
  { id: 'g_magnet', name: '图书馆冰箱贴', cat: 'keep', desc: '图文信息中心的圆顶，做成了冰箱贴。', how: '校园盲盒' },
  { id: 'g_gear', name: '齿轮徽章', cat: 'keep', desc: '实训楼纪念徽章，齿轮会转。', how: '校园盲盒' },
  { id: 'g_ticket', name: '纪念饭票', cat: 'keep', desc: '一食堂老式饭票的复刻版。', how: '校园盲盒' },
  { id: 'g_runner', name: '跑道小人', cat: 'keep', desc: '一个正在冲线的小人摆件。', how: '校园盲盒' },
  { id: 'g_sakura', name: '樱花明信片', cat: 'keep', desc: '樱花园春天的样子。', how: '校园盲盒' },
  { id: 'g_statue', name: '雕像小模型', cat: 'keep', desc: '刘国钧雕像的迷你复刻。', how: '校园盲盒' },
];
export const ITEM_BY_ID: Record<string, ItemDef> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

/** Shops: the place you buy at (a label id; near the building or inside it), what it sells, the button's word. */
export const SHOPS: Record<string, { name: string; place: string[]; items: string[]; verb?: string; counter?: boolean }> = {
  canteen1: { name: '第一食堂窗口', place: ['canteen1'], items: ['baozi', 'soymilk', 'jianbing', 'chicken_rice'], verb: '打饭' },
  canteen2: { name: '第二食堂窗口', place: ['canteen2'], items: ['baozi', 'soymilk', 'malatang', 'chicken_rice'], verb: '打饭' },
  mixue: { name: '蜜雪冰城', place: ['mixue'], items: ['lemonade', 'icecream', 'mx_strawberry_shake', 'mx_jasmine_milk', 'mx_coffee_float'], verb: '点单', counter: true },
  cotti: { name: '库迪咖啡', place: ['cotti'], items: ['cotti_americano', 'cotti_classic_latte', 'latte', 'cotti_mocha', 'cotti_cappuccino', 'cotti_orange_americano'], verb: '点单', counter: true },
  // 第九批: the two supermarkets at 11 号公寓
  mart: {
    name: '宿舍区超市', place: ['mart_n', 'mart_s'],
    items: ['noodles', 'bread', 'chips', 'spicy_strip', 'water', 'apple', 'coffee_can', 'energy_drink', 'chocolate', 'notebook', 'battery', 'tape', 'bulb', 'string', 'bamboo', 'cat_food', 'dog_food', 'campus_picnic_mat'],
  },
  shop: { name: '商铺', place: ['aux_west', 'chuangye', 'south_shops'], items: ['bread', 'apple', 'soymilk', 'cat_food', 'dog_food'] },
  rescue: { name: '救助站小卖部', place: ['rescue_station'], items: ['cat_stick', 'cat_can', 'cat_food', 'dog_food', 'dog_chew', 'teaser', 'ball'] },
};

/** Shops reachable from a label (its card shows 「买东西」). */
export const shopsAt = (label: string) => Object.entries(SHOPS).filter(([, s]) => s.place.includes(label)).map(([id]) => id);
/** A storefront where E opens the menu directly. */
export const counterShopAt = (label: string) => shopsAt(label).find((id) => SHOPS[id].counter) ?? null;

// ------------------------------------------------------------------------------------------------ errands

export interface QuestTpl {
  id: string;
  /** who asks */
  who: string;
  title: string;
  /** what they say when asking (one line, shown with the errand) */
  ask: string;
  item: string;
  from: string[];
  to: string[];
  /** coins, then possible extra item rewards */
  coins: [number, number];
  gifts: string[];
}

const DORMS = ['dorm_1', 'dorm_2', 'dorm_3', 'dorm_4', 'dorm_5', 'dorm_6', 'dorm_8', 'dorm_9', 'dorm_10', 'dorm_11', 'dorm_12'];
const TEACH = ['jxl_a', 'jxl_b', 'jxl_c', 'jxl_d', 'jxl_e', 'wenbo', 'sx_a', 'sx_b', 'sx_c', 'gyhlw'];

export const QUESTS: QuestTpl[] = [
  { id: 'parcel', who: '室友', title: '帮取快递', ask: '我下午满课，等下课驿站就关门了。帮我拿一下，求你了。', item: 'parcel', from: ['sf_express'], to: DORMS, coins: [8, 12], gifts: ['cat_stick', 'apple', 'badge'] },
  { id: 'book', who: '同学', title: '帮忙还书', ask: '书今天到期，我在实训楼走不开。替我跑一趟图书馆吧。', item: 'book', from: DORMS, to: ['library'], coins: [6, 10], gifts: ['cat_stick', 'postcard'] },
  { id: 'papers', who: '辅导员', title: '送材料', ask: '这份材料下节课前要送到。我这边还有会，麻烦你跑一趟。', item: 'papers', from: ['admin'], to: TEACH, coins: [10, 15], gifts: ['cat_can', 'badge'] },
  { id: 'lunch', who: '学长', title: '帮带饭', ask: '实验做到一半，离不了人。帮我带份饭，什么都行，别是粥。', item: 'lunchbox', from: ['canteen1', 'canteen2'], to: [...TEACH, 'library'], coins: [8, 12], gifts: ['baozi', 'dog_chew'] },
  { id: 'coffee', who: '老师', title: '送咖啡', ask: '改了一上午作业。再没有咖啡，我看谁的字都像在画符。', item: 'coffee_cup', from: ['canteen1'], to: ['admin', 'library', 'jxl_c'], coins: [9, 13], gifts: ['ginkgo', 'cat_stick'] },
  { id: 'kibble', who: '救助站志愿者', title: '给救助站送猫粮', ask: '站里的猫粮见底了，店里说到了一袋。我得守着刚来的那只，走不开。', item: 'kibble_bag', from: ['aux_west', 'chuangye', 'south_shops'], to: ['rescue_station'], coins: [6, 9], gifts: ['cat_can', 'paw_sticker'] },
];
export const QUEST_BY_ID: Record<string, QuestTpl> = Object.fromEntries(QUESTS.map((q) => [q.id, q]));
export const QUESTS_PER_DAY = 3;

/** One of today's errands for an account. step 0 offered · 1 taken (go to from) · 2 picked up (go to to) · 3 done */
export interface Quest {
  slot: number;
  tpl: string;
  from: string;
  to: string;
  step: 0 | 1 | 2 | 3;
  coins: number;
  gift: string | null;
  rewards?: Record<string, number>;
}

/** metres from a place you count as being there (or inside its building) */
export const PLACE_NEAR = 8;

/**
 * How far (m) (x, y) is from a place: a building's footprint (0 inside), else the label point minus a few metres
 * (a landmark is a spot, not a box). Unknown places are infinitely far.
 */
export function placeDist(meta: CampusMeta, id: string, x: number, y: number): number {
  const b = meta.buildings.find((q) => q.id === id) ?? meta.buildings.find((q) => q.doors?.some((d) => d.label === id));
  if (b) {
    let inside = false, best = Infinity;
    for (const r of b.rings) {
      const p = r.pts;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [ax, ay] = p[j], [bx, by] = p[i];
        if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
        const dx = bx - ax, dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
      }
    }
    return inside ? 0 : best;
  }
  const l = meta.labels.find((q) => q.id === id);
  return l ? Math.max(0, Math.hypot(l.x - x, l.y - y) - 6) : Infinity;
}

export const placeName = (meta: CampusMeta, id: string) => meta.labels.find((l) => l.id === id)?.name ?? id;

// ------------------------------------------------------------------------------------------------ relationships

export type RelKind = 'friend' | 'lover' | 'buddy' | 'roommate';
export const RELATIONS: { id: RelKind; name: string; acts: DuoAct[] }[] = [
  { id: 'friend', name: '朋友', acts: ['highfive'] },
  { id: 'lover', name: '恋人', acts: ['heart', 'hug'] },
  { id: 'buddy', name: '饭搭子', acts: ['cheers'] },
  { id: 'roommate', name: '室友', acts: ['highfive'] },
];
export const REL_NAME: Record<string, string> = Object.fromEntries(RELATIONS.map((r) => [r.id, r.name]));

export type DuoAct = 'highfive' | 'heart' | 'hug' | 'cheers';
/** Face-to-face actions: name, the emote bubble both get (index into EMOTES), how near (m). */
export const DUO_ACTS: Record<DuoAct, { name: string; emote: number; near: number }> = {
  highfive: { name: '击掌', emote: 8, near: 5 },
  heart: { name: '比心', emote: 0, near: 5 },
  hug: { name: '拥抱', emote: 4, near: 3 },
  cheers: { name: '干杯', emote: 7, near: 5 },
};
export const REL_ASK_S = 60;
export const REL_MAX = 50;

// ------------------------------------------------------------------------------------------------ the player's own state

export interface Relation {
  acct: number;
  name: string;
  kind: RelKind;
  since: number;
  /** peer id on the server right now (0 = offline) and their line */
  id: number;
  line: number;
}

/** What a logged-in player sees of themselves (server → client after every change). */
export interface SelfState {
  farmOrders?:FarmOrderState;
  canteenShift?:import('./canteenShifts').CanteenShiftState;
  farmCook?:import('./farmCooking').FarmCookState;
  fishing?: FishingStats;
  acct: number;
  role: Role;
  /** a student application waiting for the admin */
  pending: boolean;
  rep: number;
  repToday: number;
  credit: number;
  coins: number;
  hunger: number;
  /** item id → count */
  bag: Record<string, number>;
  /** User-selected display order; zero-stock entries retain their positions for later restocks. */
  inventoryOrder?: (string|null)[];
  /** Exact independent bag stacks; bag remains the compatible aggregate quantity view. */
  inventory?: import('./inventory').InventoryState;
  /** item id → first time it was in the bag (物品图鉴) */
  found: Record<string, number>;
  quests: Quest[];
  questTotal: number;
  exploration: ExploreProgress;
  /** animal id → affection */
  bonds: Record<number, number>;
  rels: Relation[];
  /** animals this account registered, the last time (ms) */
  adopted: { n: number; last: number };
  /** 第九批: abilities, credits, today's counters, mysteries */
  sem: SemState;
  /** Conversations already had (shared/story.ts): picks follow-up lines only. */
  story?: import('./story').StoryFlag[];
}
