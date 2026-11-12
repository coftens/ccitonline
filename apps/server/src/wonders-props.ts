/**
 * 《第八节课》的实物特写 (server only, like the script): the papers, books and things the story hands the team, as they
 * look up close. Each cue sits inside the text of the node / step / decoration with the same id (wonders-script.ts):
 * the first `at` lines read, the prop is held up, `skip` lines it shows itself are not typed again, the rest reads on.
 * Every word of the original lines still reaches a client that cannot show the prop.
 */
import type { CloseBlock, CloseUpCue, CloseUpDef } from '@cziu/shared';

type Hand = Extract<CloseBlock, { k: 'hand' }>;
const hand = (text: string, o: Partial<Hand> = {}): CloseBlock => ({ k: 'hand', text, ...o });
const print = (text: string, size?: number, align?: 'left' | 'center' | 'right'): CloseBlock => ({ k: 'print', text, size, align });
const space = (h = 1): CloseBlock => ({ k: 'space', h });

/** 陈望 writes small and upright in blue-black; the club's notices are in brush. */
const wang = (text: string, o: Partial<Hand> = {}) => hand(text, { hand: 2, ink: 'black', ...o });

// ------------------------------------------------------------------------------------------- the roster (社员名册)

const SURNAMES = '王张刘杨黄何高罗郑梁宋唐韩冯邓曹彭曾萧田董袁潘蒋蔡余杜叶程魏苏吕丁任沈姚卢姜崔钟陆汪范金石廖贾夏韦付邹熊白孟秦邱侯江尹薛段雷龙黎史陶贺毛郝顾龚邵万武钱戴严莫孔向常汤康易乔赖文施洪辛柯庄葛鲁骆甘祁符华包霍柏章晏';
const GIVEN = ['雨桐', '子轩', '思远', '佳怡', '浩然', '一鸣', '若溪', '明哲', '欣然', '泽宇', '诗涵', '博文', '静怡', '天佑', '梓萱', '俊杰', '雅琪', '宇航', '婉清', '志强', '晨曦', '嘉禾', '皓轩', '梦琪', '文博', '安然', '子墨', '语嫣', '承泽', '立', '宁', '舟', '楠', '昊', '然', '晴', '磊', '涛', '可', '冬', '佳', '敏', '亮', '颖', '帆', '毅', '岚清', '景行', '知秋', '星河'];
const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };

/** Every year's members, the last of each crossed out along a ruler; 1999 is 陈望 alone. Same every time. */
function rosterYears(): { year: number; rows: { cells: string[]; ruled?: boolean }[] }[] {
  const out: { year: number; rows: { cells: string[]; ruled?: boolean }[] }[] = [{ year: 1999, rows: [{ cells: ['陈望', '1999.11', '创社'], ruled: true }] }];
  for (let y = 2000; y <= 2024; y++) {
    const r = seeded(y * 7919), n = 2 + Math.floor(r() * 4), rows: { cells: string[]; ruled?: boolean }[] = [];
    for (let i = 0; i < n; i++) {
      const name = SURNAMES[Math.floor(r() * SURNAMES.length)] + GIVEN[Math.floor(r() * GIVEN.length)];
      rows.push({ cells: [name, `${y}.${[9, 10, 10, 11, 11, 12][Math.floor(r() * 6)]}`, ''], ruled: i === n - 1 });
    }
    out.push({ year: y, rows });
  }
  return out;
}

/** The register: a page or so per handful of years, then this year's page with the team's names in fresh ink. */
export function roster(names: string[], lastRuled = false): CloseUpDef {
  const pages: CloseBlock[][] = [];
  let page: CloseBlock[] = [], lines = 0;
  for (const y of rosterYears()) {
    if (lines + y.rows.length + 1 > 15 && page.length) { pages.push(page); page = []; lines = 0; }
    page.push(print(`${y.year} 年`, .78), { k: 'rows', cols: page.length ? [] : ['姓名', '入社', '备注'], widths: [3, 2, 1.6], rows: y.rows });
    lines += y.rows.length + 1.4;
  }
  pages.push(page);
  const team = names.length ? names : ['你'];
  pages.push([print('本 届', .9, 'center'), { k: 'rows', cols: ['姓名', '入社', '备注'], widths: [3, 2, 1.6], rows: team.map((n) => ({ cells: [n, '', '补第七'], ink: 'black' as const, fresh: !lastRuled })) }, { k: 'ruler' }]);
  return {
    kind: 'book', id: 'roster', title: '社员名册', size: 'ledger', paper: 'ledger',
    cover: { color: '#5a1f1c', material: 'cloth', label: '怪谈研究社\n社员名册', worn: .9 },
    flyleaf: [space(5), wang('怪谈研究社', { size: 1.8, align: 'center' }), wang('社员名册', { align: 'center' }), space(2), wang('一九九九年十一月 立', { align: 'center', size: .86 })],
    pages, start: pages.length - 1,
    ...(lastRuled ? { ruler: { page: pages.length - 1, row: team.length - 1 } } : {}),
  };
}

// ------------------------------------------------------------------------------------------- loose papers

const notice = (wet: boolean): CloseUpDef => ({
  kind: 'paper', id: 'notice', style: 'notice', ratio: .74,
  front: [{ k: 'title', text: '招 新', size: 2.2 }, space(.4),
    hand('怪谈研究社招新。本社只研究一件事：校园里那些多出来的东西。', { hand: 1, ink: 'black', indent: true }), space(.3),
    hand('入社考核：自己去数连廊的第 101 步，自己去找 404 号书架。', { hand: 1, ink: 'black', indent: true }), space(.3),
    hand('看得见它们的人，才找得到活动室。文博楼 502。', { hand: 1, ink: 'black', indent: true }), space(1.6),
    hand('怪谈研究社', { hand: 1, ink: 'black', align: 'right' }), hand('一九九九年十一月', { hand: 1, ink: wet ? 'black' : 'faded', align: 'right', size: .9 }), { k: 'tape' }],
  back: [space(2), wang('你看得见。'), space(.4), wang('那就再查三样没被改掉的东西：'), wang('一张旧校报，'), wang('一本值班日志，'), wang('一张没人领的饭卡。'), space(.8),
    wang('每样东西里有一个数。'), wang('三个数合起来，开活动室的抽屉。')],
  seep: true,
});
const NOTICE_FRONT: CloseUpDef = (() => { const n = notice(true) as Extract<CloseUpDef, { kind: 'paper' }>; return { ...n, back: undefined, seep: false }; })();

const NEWSPAPER: CloseUpDef = {
  kind: 'paper', id: 'paper', style: 'newspaper',
  front: [{ k: 'title', text: '校 报' }, { k: 'print', text: '1999 年 11 月 10 日　星期三　　　　　　　　　　　　　第 7 版', size: .7, align: 'center' },
    print('【图书馆】冬季开放时间调整：自本周起，五楼自习室延长至 22:00，请同学们离馆前带好随身物品。'),
    print('【后勤】一食堂二楼风味窗口试营业，新增面点三种。饭菜票照常使用，遗失请到值班室登记。'),
    print('【体育】秋季田径运动会圆满落幕，男子 4×100 米接力打破校纪录。'),
    print('【征稿】校园广播站征集晚间节目稿件，题材不限，来稿请投文博楼信箱。'),
    print('【通知】各实训室下课后须断电锁门，值班人员按时巡楼。'),
    print('【二手】出售九成新自行车一辆，联系 3 号公寓。'),
    print('【失物】图书馆三楼拾到饭菜票一沓，请失主到借还台认领。'),
    print('【本报讯】实训楼昨夜失火，扑救及时，无人伤亡。'),
  ],
  caption: '合订本只剩这一版。左边是被齐着装订线裁掉的痕迹。',
};

const DUTY_LOG: CloseUpDef = {
  kind: 'book', id: 'log', title: '值班日志', size: 'ledger', paper: 'ledger',
  cover: { color: '#24364f', material: 'board', label: '值班日志\n1999 下', worn: .7 },
  pages: [
    [hand('11 月 7 日 夜班', { ink: 'black' }), hand('巡楼 3 次。实训楼 B 区一楼窗没关，已关。', { ink: 'black', indent: true }), hand('无异常。', { ink: 'black', indent: true }), space(1),
      hand('11 月 8 日 夜班', { ink: 'black' }), hand('巡楼 3 次。图书馆五楼有学生逗留，已劝离。', { ink: 'black', indent: true }), hand('无异常。', { ink: 'black', indent: true })],
    [hand('11 月 9 日 夜班', { ink: 'black' }), hand('巡楼 3 次。', { ink: 'black', indent: true }), space(.4),
      hand('第 2 次，C205 车间门虚掩，照例带上，插好。', { ink: 'black', indent: true }),
      hand('第 3 次，听见实训楼里有人拍门。推开楼门，没看见人。第八节早就下了。', { ink: 'black', indent: true }), space(.4),
      hand('拍门的声音在二楼，我没上去。我没有', { ink: 'black', indent: true, strike: '拍门的声音在二楼，我没上去。我没有' }),
      hand('第二天早上才知道车间里', { ink: 'black', indent: true, strike: '第二天早上才知道车间里' })],
  ],
  start: 1,
};

const MEAL_CARD: CloseUpDef = {
  kind: 'paper', id: 'card', style: 'ticket', ratio: 1.62,
  front: [print('一食堂 就餐卡', 1, 'center'), space(.3), { k: 'rows', cols: [], widths: [1, 2.4], rows: [{ cells: ['姓名', '██████'], ink: 'black' }, { cells: ['余额', '5 元'], ink: 'black' }] }, { k: 'stamp', text: '1999 秋', tilt: -6 }],
  wear: 'damp',
};
const CARD_NOTE: CloseUpDef = {
  kind: 'paper', id: 'card_note', style: 'note', fold: 1,
  front: [space(1), hand('这孩子说晚上还来吃第四顿，叫我给他留着。', { hand: 2, ink: 'black' }), space(.4), hand('卡落在窗口，一直没来领。', { hand: 2, ink: 'black' }), { k: 'stain' }],
};

const membership = (name: string): CloseUpDef => ({
  kind: 'paper', id: 'form', style: 'form',
  front: [{ k: 'title', text: '怪谈研究社 入社表' }, space(.3),
    { k: 'rows', cols: [], widths: [1.2, 3], rows: [{ cells: ['姓　名', name], ink: 'black', fresh: true }, { cells: ['入社原因', '看得见。'], ink: 'black' }, { cells: ['介 绍 人', ''] }, { cells: ['日　期', ''] }] },
    space(1.4), print('本人自愿加入怪谈研究社，遵守社团守则。', .8), space(.8), print('签名：', .8), hand(name, { ink: 'black', hand: 3, align: 'center', size: 1.4 })],
  caption: '姓名那一栏是你的字迹。',
});

const RULES: CloseUpDef = {
  kind: 'paper', id: 'rules', style: 'form', ratio: .7, wear: 'crumpled',
  front: [{ k: 'title', text: '研究社夜间活动守则' }, space(.2),
    print('一、铃响的时候，站住别动，直到铃声停。', .82), hand('真的', { ink: 'blue', align: 'right', size: .8, tilt: -4 }),
    print('二、路边熄着火的黑色轿车、大巴，不要靠近。它要是发动了，马上走开。', .82), hand('真的', { ink: 'black', hand: 2, align: 'right', size: .8 }),
    print('三、图书馆里不要跑。', .82), hand('真的', { ink: 'red', hand: 3, align: 'right', size: .8, tilt: 3 }),
    print('四、路灯闪的时候，就是它在附近。', .82), hand('真的', { ink: 'pencil', align: 'right', size: .8 }),
    print('五、老师点名，要答到。有的东西，你一直看着它，它就不动。', .82), hand('真的', { ink: 'blue', hand: 1, align: 'right', size: .8, tilt: -2 }),
    print('六、别吃第四顿。', .82), hand('真的', { ink: 'black', hand: 3, align: 'right', size: .8 }),
    print('七、别坐那个空位。', .82), hand('真的 真的 真的 真的', { ink: 'blue', hand: 3, align: 'right', size: .9, tilt: -1 }), hand('真的　真的　真的', { ink: 'black', hand: 1, align: 'right', size: 1.15, tilt: 2 }), hand('真　的', { ink: 'red', hand: 1, align: 'right', size: 1.5, tilt: -3 })],
};

const CALENDAR: CloseUpDef = {
  kind: 'paper', id: 'calendar', style: 'calendar',
  front: [{ k: 'title', text: '1999 年 校历', size: 1.2 }, print('十一月 · 第十至十四教学周', .8, 'center'), { k: 'sketch', name: 'november', h: 12, ink: 'black' }, print('11 日 期中教学检查　　26 日 校运会补赛', .66, 'center')],
  wear: 'crumpled',
};
const CAL_NOTE: CloseUpDef = { kind: 'paper', id: 'cal_note', style: 'note', front: [space(2), wang('门锁的密码，就是我们谁也不再提的那一天。')] };

const BOARD: CloseUpDef = {
  kind: 'paper', id: 'board', style: 'board',
  front: [hand('第八节，点名。', { ink: 'chalk', hand: 1 }), hand('名册：应到五人，实到四人。', { ink: 'chalk', hand: 1 }), space(.3),
    hand('五个人各留了一句话。照这本名册，只有一句是假的。', { ink: 'chalk', hand: 1, size: .86 }), hand('名册上，谁被记了缺席？', { ink: 'chalk', hand: 1, size: .86 }), space(.3),
    hand('李岚 A310　赵衡 A510　孙既白 B214', { ink: 'chalk', hand: 1, size: .8 }), hand('吴澄 C306　陈望 E410', { ink: 'chalk', hand: 1, size: .8 })],
};

/** 问话记录: one form per classroom; the answer in the asked student's own words */
const record = (id: string, who: string, said: string, extra: Partial<Extract<CloseUpDef, { kind: 'paper' }>> = {}, ink: Hand['ink'] = 'blue'): CloseUpDef => ({
  kind: 'paper', id, style: 'form', ratio: 1.15,
  front: [{ k: 'title', text: '问 话 记 录', size: 1.1 }, { k: 'rows', cols: [], widths: [1.2, 3], rows: [{ cells: ['时间', '1999.11.10 上午'], ink: 'black' }, { cells: ['被问话人', who], ink: 'black' }] }, space(.6), print('问：昨晚第八节，谁到了？', .82), hand(`答：${said}`, { ink, size: 1.15 })],
  ...extra,
});

const ROLL_PAGE: CloseUpDef = {
  kind: 'paper', id: 'page', style: 'form', ratio: .78, wear: 'crumpled',
  front: [print('1999.11.09　第八节　实训补课　C205', .78, 'center'), { k: 'rows', cols: ['姓名', '出勤'], widths: [2, 1.4], rows: [
    { cells: ['李岚', '到'] }, { cells: ['赵衡', '到'] }, { cells: ['孙既白', '缺席'], ink: 'black', ghost: '到' }, { cells: ['吴澄', '到'] }, { cells: ['陈望', '到'] }] },
    space(.6), print('应到 5　实到 4', .82, 'right')],
  caption: '「缺席」两个字的墨色比别处新。底下还压着一个字。',
};

const REPAIR: CloseUpDef = {
  kind: 'paper', id: 'repair', style: 'form', ratio: .8,
  front: [{ k: 'title', text: '实训设备维修单', size: 1.1 }, print('设备：实训假人 一具　　状态：四肢拆下待修', .78),
    { k: 'rows', cols: ['部件', '放在'], widths: [1, 2.6], rows: [{ cells: ['左臂', 'B202 工作台'], ink: 'black' }, { cells: ['右臂', 'A601 机房'], ink: 'black' }, { cells: ['左腿', 'C405 工具架'], ink: 'black' }, { cells: ['右腿', 'C505 料架'], ink: 'black' }] },
    space(.6), print('备注：', .78), hand('修好之前，别让它一个人待着。', { ink: 'red', hand: 3, tilt: -3 })],
};

const PANEL_NOTE: CloseUpDef = { kind: 'paper', id: 'panel_note', style: 'note', wear: 'damp', front: [space(1), hand('胶带在 B210 通信实训室的工作台。', { ink: 'black', hand: 2 }), space(.4), hand('保险丝在 B502 电子工艺实训室的工作台。', { ink: 'black', hand: 2 }), { k: 'tape' }] };
const SAFETY: CloseUpDef = {
  kind: 'paper', id: 'safety', style: 'form',
  front: [{ k: 'title', text: '安全检查记录', size: 1.1 }, print('地点：实训楼 C205　　日期：1999.11.10', .78), space(.4),
    hand('车间门的插销是从外面插上的。', { ink: 'black', indent: true }), hand('巡楼的说，门当时虚掩着，他只是照例带上。', { ink: 'black', indent: true }), space(1), { k: 'stamp', text: '已存档' }],
};

const MEMO: CloseUpDef = {
  kind: 'paper', id: 'memo', style: 'lined', wear: 'damp',
  front: [hand('那孩子那天三顿的票根我都收着：早饭的在面点间，午饭的在备餐间，晚饭的在充值处。', { hand: 2, ink: 'black', indent: true }),
    hand('他说第四顿要吃顿好的，把前三顿加起来那么多。冷库的锁，我就拨成了这个数。', { hand: 2, ink: 'black', indent: true }), space(.6),
    hand('锁是三位的。不够，前面添零。', { hand: 2, ink: 'black', size: .86 }), { k: 'stain' }],
  caption: '茶缸在纸上压出了一圈印子。',
};
const stub = (id: string, meal: string, items: string): CloseUpDef => ({
  kind: 'paper', id, style: 'ticket', front: [print('一食堂 · 饭菜票根', .9), print(`1999.11.09　${meal}`, .8), space(.3), hand(items, { ink: 'black', hand: 2, size: 1.1 })],
});
const NIGHT_TICKET: CloseUpDef = {
  kind: 'paper', id: 'ticket', style: 'ticket',
  front: [print('一食堂 · 夜宵票', 1), print('1999.11.09　21:30 后', .8), space(.3), print('副券（就餐时撕下）', .7), { k: 'stamp', text: '已售', tilt: 6 }],
  back: [space(.6), hand('给既白占的座。', { ink: 'blue', size: 1.2 }), hand('——望', { ink: 'blue', align: 'right' })],
  caption: '副券没有撕。翻过来看看。',
};
const LEDGER: CloseUpDef = {
  kind: 'book', id: 'ledger', title: '账本', size: 'ledger', paper: 'ledger', cover: { color: '#3d3a2c', material: 'board', label: '值班账', worn: 1 },
  pages: [
    [hand('11 月 10 日　夜宵一份　热着', { hand: 2, ink: 'black' }), hand('11 月 11 日　夜宵一份　热着', { hand: 2, ink: 'black' }), hand('11 月 12 日　夜宵一份　热着', { hand: 2, ink: 'black' }), hand('……', { hand: 2, ink: 'black' })],
    [hand('第四顿我每晚都热着。', { hand: 2, ink: 'black', indent: true }), hand('这么多年了，没人来吃。', { hand: 2, ink: 'black', indent: true })],
  ],
  start: 1,
};

const CATALOG: CloseUpDef = {
  kind: 'paper', id: 'catalog', style: 'card',
  front: [print('校史补遗', 1.2), print('自印本　1 册', .8), print('捐赠：怪谈研究社', .8), print('架位：404', .9)],
  back: [print('备注：', .8), hand('借阅记录见 2 楼借还服务台。', { ink: 'black', hand: 2 })],
};
const REPAIR_LOG: CloseUpDef = {
  kind: 'paper', id: 'repair_log', style: 'form',
  front: [{ k: 'title', text: '图书修复记录', size: 1.1 }, { k: 'rows', cols: ['日期', '内容', '经手'], widths: [1.3, 3, 1.2], rows: [
    { cells: ['11.02', '期刊合订 12 册', '吴'], ink: 'black' }, { cells: ['11.10', '校报 第 1–6 版 奉命裁去', '✂'], ink: 'black' }, { cells: ['11.15', '古籍补页 3 册', '吴'], ink: 'black' }] }],
  caption: '经手人签字的那一格，被整齐地剪掉了。',
};
const MISSING: CloseUpDef = {
  kind: 'paper', id: 'missing', style: 'notice', wear: 'damp',
  front: [{ k: 'title', text: '寻 人 启 事', size: 1.8 }, { k: 'sketch', name: 'id_photo', h: 6 }, space(.4),
    wang('孙既白，1999 年 11 月 9 日晚走失。', { indent: true }), wang('知情者请联系怪谈研究社。', { indent: true }), space(.8), wang('（这张贴上去的时候，旁边那张已经黄了）', { size: .8, ink: 'faded' })],
};
const pagesOf = (lines: string[]): CloseUpDef[] => lines.map((l, i) => {
  const m = /^纸页｜「(.*)」页脚有一行铅笔字：「(.*)」$/.exec(l);
  return { kind: 'paper', id: `pages${i}`, style: 'lined', front: m ? [print('《校史补遗》', .7), space(.4), wang(m[1], { indent: true }), space(3), hand(m[2], { ink: 'pencil', size: .86, align: 'right' })] : [wang(l)] } as CloseUpDef;
});

const PORTRAIT_CARD: CloseUpDef = { kind: 'paper', id: 'portrait_card', style: 'card', front: [space(.3), wang('顺着它们看的方向走一遍：序厅，荣誉室，这里。'), wang('最后添上出事的那个月，只要个位。')] };
const PHOTO: CloseUpDef = {
  kind: 'paper', id: 'photo', style: 'photo',
  front: [{ k: 'sketch', name: 'group_photo', h: 13 }],
  back: [space(.6), hand('档案室的钥匙，我放在行政楼 2 楼那间办公室的抽屉里。', { ink: 'black', hand: 0 }), hand('原件在 4 楼档案室，第一排架子。', { ink: 'black', hand: 0 }), space(.6), hand('我自己不敢去拿。', { ink: 'black', hand: 0, size: .9 })],
  caption: '照片背面有字。',
};
const LETTER: CloseUpDef = {
  kind: 'paper', id: 'letter', style: 'letter', fold: 2,
  front: [space(1), hand('名册是我改的。', { ink: 'black', hand: 3, tilt: 1.5 }), hand('那晚是我带的课，我先走了。我怕。', { ink: 'black', hand: 3, tilt: -1 }), space(.6), hand('原件我没敢烧。', { ink: 'black', hand: 3, tilt: 2 }), hand('对不起。', { ink: 'black', hand: 3, tilt: -2 }), space(3)],
  caption: '没有署名。',
};
const FILE_BAG: CloseUpDef = {
  kind: 'paper', id: 'file', style: 'kraft',
  front: [space(1), print('实训楼火情　结案', 1.2, 'center'), space(.6), print('附件：点名册一本', .9, 'center'), space(2), { k: 'stamp', text: '封', tilt: 0 }, print('封条完整', .66, 'right')],
};
const roll = (): CloseUpDef => ({
  kind: 'book', id: 'roll', title: '点名册', size: 'ledger', paper: 'ledger', cover: { color: '#8a7448', material: 'kraft', label: '点名册\n实训补课 1999 秋', worn: .8 },
  pages: [
    ['11.02', '11.04'].flatMap((d): CloseBlock[] => [print(`1999.${d}　第八节　C205`, .78), { k: 'rows', cols: [], widths: [2, 1.2], rows: ['李岚', '赵衡', '孙既白', '吴澄', '陈望'].map((n) => ({ cells: [n, '到'] })) }, space(.6)]),
    [print('1999.11.09　第八节　C205', .78), { k: 'rows', cols: ['姓名', '出勤'], widths: [2, 1.2], rows: ['李岚', '赵衡', '孙既白', '吴澄', '陈望'].map((n) => ({ cells: [n, '到'] })) }, space(.6), print('应到 5　实到 5', .82, 'right')],
  ],
  start: 1,
});
const SIGN_IN: CloseUpDef = {
  kind: 'book', id: 'signin', title: '签到本', size: 'a5', paper: 'ruled', cover: { color: '#6b6250', material: 'kraft', label: '签到本', worn: 1 },
  pages: Array.from({ length: 6 }, (_, i): CloseBlock[] => [print('11 月 9 日　第八节', .8), space(.4),
    { k: 'rows', cols: [], widths: [2, 1], rows: [{ cells: ['孙既白', '到'], ink: (['blue', 'black', 'red', 'pencil', 'blue', 'black'] as const)[i] }] },
    ...(i === 0 ? [space(4), hand('——这是第一个替他写的。', { ink: 'faded', size: .8, align: 'right' })] : [])]),
};

const SHOE: CloseUpDef = { kind: 'object', id: 'shoe', model: 'shoe', caption: '左脚的布鞋，鞋底磨穿了。摸上去是湿的，有一股烟味。' };
const HAND: CloseUpDef = { kind: 'object', id: 'hand', model: 'burnt_hand', caption: '五指向内蜷着，像还抠在门缝里。' };
const CASSETTE: CloseUpDef = { kind: 'object', id: 'cassette', model: 'cassette', lines: ['他录课用的那盘带子。那晚录音键一直没松。', '我听过一遍，再也不敢一个人听。'], caption: '标签上的字，和《校史补遗》是同一个人的。' };
const SHARD: CloseUpDef = { kind: 'object', id: 'shard', model: 'mirror_shard', caption: '镜子里照出来的，是坐下去之后的你。' };
const KEY: CloseUpDef = { kind: 'object', id: 'archive_key', model: 'archive_key', caption: '档案室的钥匙，挂着一块写着「4F」的木牌。' };

/** run nodes (wonders-script NODES), by id; a function gets who is in the team */
export const NODE_PROPS: Record<string, CloseUpCue | ((names: string[]) => CloseUpCue)> = {
  n_roster: (names) => ({ at: 1, skip: 1, def: roster(names) }),
  n_rules: { at: 1, skip: 7, def: RULES },
  n_calendar: { at: 1, skip: 1, def: CALENDAR, more: [CAL_NOTE] },
  n_loop: { at: 2, skip: 0, def: SHOE },
  n_here: { at: 3, skip: 0, def: ROLL_PAGE },
  n_panel: { at: 2, skip: 1, def: PANEL_NOTE },
  n_assemble: { at: 2, skip: 0, def: HAND },
  n_cold: { at: 2, skip: 1, def: NIGHT_TICKET },
  n_catalog: { at: 0, skip: 1, def: CATALOG },
  n_404: { at: 2, skip: 1, def: CASSETTE },
  n_eyes: { at: 3, skip: 2, def: PHOTO },
  n_key: { at: 1, skip: 2, def: LETTER, more: [KEY] },
  n_roll2: { at: 1, skip: 1, def: roll() },
};

/** the pages dealt out in chapter five: each player's own, then the chapter's text */
export const pageCue = (pages: string[]): CloseUpCue => { const [first, ...more] = pagesOf(pages); return { at: 0, skip: pages.length, def: first, more }; };

/** 入社考核 steps (PRE), by id; a function gets the player's own name */
export const PRE_PROPS: Record<string, CloseUpCue | ((name: string) => CloseUpCue)> = {
  p_notice: { at: 0, skip: 3, def: NOTICE_FRONT },
  p_myst: { at: 1, skip: 2, def: notice(false) },
  p_paper: { at: 1, skip: 1, def: NEWSPAPER },
  p_log: { at: 0, skip: 2, def: DUTY_LOG },
  p_card: { at: 0, skip: 2, def: MEAL_CARD, more: [CARD_NOTE] },
  p_door: (name) => ({ at: 1, skip: 1, def: membership(name) }),
};

/** things lying about with words on them (DECOR ids, and DRESS notes by their first line) */
export const DECOR_PROPS: Record<string, CloseUpCue> = {
  d_board: { at: 0, skip: 3, def: BOARD },
  t1: { at: 1, skip: 1, def: record('t1', '李岚', '赵衡到了。') },
  t2: { at: 1, skip: 1, def: record('t2', '赵衡', '孙既白没到。') },
  t3: { at: 1, skip: 1, def: record('t3', '孙既白', '赵衡在撒谎。', {}, 'scratch') },
  t4: { at: 1, skip: 1, def: record('t4', '吴澄', '我和李岚都到了。') },
  t5: { at: 1, skip: 1, def: record('t5', '陈望', '李岚到了，我也到了。', { wear: 'crumpled' }) },
  d_repair: { at: 1, skip: 2, def: REPAIR },
  d_menu: { at: 1, skip: 3, def: MEMO },
  m1: { at: 1, skip: 1, def: stub('m1', '早饭', '肉包 2 角　豆浆 2 角') },
  m2: { at: 1, skip: 1, def: stub('m2', '午饭', '鸡腿饭 12 角') },
  m3: { at: 1, skip: 1, def: stub('m3', '晚饭', '麻辣烫 10 角') },
  p2: { at: 2, skip: 1, def: PORTRAIT_CARD },
  '安全记录｜「车间门的插销是从外面插上的。」': { at: 0, skip: 2, def: SAFETY },
  '一本记到最后一页的账本。': { at: 1, skip: 1, def: LEDGER },
  '修复记录｜「1999 年 11 月 10 日校报，第 1–6 版，奉命裁去。」': { at: 0, skip: 2, def: REPAIR_LOG },
  '寻人启事｜「孙既白，1999 年 11 月 9 日晚走失。知情者请联系怪谈研究社。」': { at: 0, skip: 1, def: MISSING },
  '档案袋｜封面：「实训楼火情，结案。附件：点名册一本。」': { at: 0, skip: 1, def: FILE_BAG },
  '地上有一本摊开的签到本，每一页都是 11 月 9 日。': { at: 1, skip: 0, def: SIGN_IN },
  '桌上摊着一本日记，不知道是哪一届社长的。': { at: 1, skip: 1, def: { kind: 'book', id: 'president', title: '社长日记', size: 'pocket', paper: 'ruled', cover: { color: '#2b2f3a', material: 'cloth', worn: .6 }, pages: [[hand('这个月第三次有人问我活动室在哪。', { indent: true }), hand('可我们社，从来没贴过招新。', { indent: true }), space(3), hand('——是谁贴的？', { ink: 'pencil', size: .86 })]] } },
  '课桌｜刻着一行字：「课表只排到第七节。」': { at: 0, skip: 2, def: { kind: 'paper', id: 'desk', style: 'wood', front: [space(1.2), hand('课表只排到第七节。', { ink: 'scratch', hand: 2, size: 1.3, tilt: -2 }), space(1.4), hand('可我们都来上了。', { ink: 'scratch', hand: 3, size: 1.2, tilt: 3, align: 'right' })], caption: '上面那行刻得工整，下面那行是另一个人刻的。' } },
  '有一台电脑的屏幕自己亮着，光标一闪一闪。': { at: 1, skip: 1, def: { kind: 'paper', id: 'screen', style: 'screen', front: [print('实训楼 A601 机房　上机登记', .9), space(.6), print('登录名：SUN JIBAI', 1.1), print('上线时间：1999-11-09 19:52', 1.1), print('下线时间：', 1.1)] } },
  '展板｜「1999 年，全年安全零事故。」': { at: 0, skip: 2, def: { kind: 'paper', id: 'exhibit', style: 'notice', ratio: 1.3, front: [{ k: 'title', text: '安全工作回顾', size: 1.4 }, space(.4), print('坚持安全第一，预防为主。实训场所定人定岗，下课断电锁门，值班人员按时巡楼。', .82), space(.8), hand('1999 年，全年安全零事故。', { hand: 2, ink: 'black', size: 1.4, strike: '零', align: 'center' })], caption: '「零」字被人用指甲划穿了。' } },
  '地上有一封没写完的检讨书。': { at: 1, skip: 1, def: { kind: 'paper', id: 'self_review', style: 'lined', wear: 'crumpled', front: [{ k: 'title', text: '检 讨 书', size: 1.2 }, hand('老师：', { ink: 'blue' }), hand('我真的到了。你明明在本子上打了勾的。', { ink: 'blue', indent: true }), hand('我', { ink: 'blue', indent: true })] } },
};

/** team items the K panel can hold up again */
export const ITEM_PROPS_W: Record<string, CloseUpDef> = { calendar: CALENDAR, page: ROLL_PAGE, ticket: NIGHT_TICKET, photo: PHOTO, roll: roll(), shoe: SHOE, hand: HAND, cassette: CASSETTE, shard: SHARD };

/** 结局一: the names, the next day — one more line drawn along the ruler, and a new notice with the ink still wet */
export const seatEndingCue = (pages: string[], names: string[]): CloseUpCue | undefined => {
  const at = pages.findIndex((p) => p.startsWith('第二天，活动室的名册上'));
  return at < 0 ? undefined : { at: at + 1, skip: 0, def: roster(names, true), more: [NOTICE_FRONT] };
};
export const trueEndingCue = (pages: string[]): CloseUpCue | undefined => {
  const at = pages.findIndex((p) => p.startsWith('粉笔在名册上打了一个勾'));
  return at < 0 ? undefined : { at: at + 1, skip: 0, def: roll() };
};
