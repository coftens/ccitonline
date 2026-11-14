import type { CloseBlock, CloseUpCue, CloseUpDef } from './closeup';

/**
 * The 阿信 mysteries' props, up close (docs/剧情人物与时间线-20261110.md §2). Keyed `${mystery}:${step}` like the step
 * whose reveal they belong to; the reveal's own lines stay as they are, the cue only says where the prop is held up.
 * 阿信 writes in blue ballpoint; what the player copies down is in black, in a quicker hand.
 */
const me = (text: string, extra: Partial<Extract<CloseBlock, { k: 'hand' }>> = {}): CloseBlock => ({ k: 'hand', text, ink: 'black', hand: 3, ...extra });
const xin = (text: string, extra: Partial<Extract<CloseBlock, { k: 'hand' }>> = {}): CloseBlock => ({ k: 'hand', text, ...extra });
const date = (text: string): CloseBlock => ({ k: 'date', text });

export const DIARY: CloseUpDef = {
  kind: 'book', id: 'old_diary', title: '阿信的旧日记', size: 'a5', paper: 'ruled',
  cover: { color: '#2e4636', material: 'leather', emboss: '日记', worn: .85 },
  flyleaf: [
    { k: 'space', h: 4 }, xin('阿信', { size: 2.3, align: 'center', tilt: -1 }), xin('2004 届', { align: 'center' }), { k: 'space', h: 1.4 },
    xin('捡到的人，请往后翻。', { align: 'center' }), { k: 'space', h: 3 }, { k: 'sketch', name: 'mic', h: 5 },
  ],
  pages: [
    [date('2001.9.14 晴'), xin('开学第二周。报名了校广播站。', { indent: true }), xin('面试念了一段天气预报，站长说我的声音像“收音机没调好台”，还是收了。', { indent: true }),
      xin('管设备的叫小周，话不多，焊东西很快。他说我念稿的时候，耳机里能听见我咽口水。', { indent: true })],
    [date('2001.11.3 夜'), xin('晚自习下了，和小周从阶梯教室顺着连廊走回去，一边走一边数步子。', { indent: true }),
      xin('我数到 E 幢正好 100。他非说是 101。赌了一瓶汽水。', { indent: true }), { k: 'sketch', name: 'corridor', h: 4.6 },
      xin('熄灯以后又去数了一遍。到文博楼门口，脚下一绊——有块砖是活的。', { indent: true }), xin('小周蹲下看了半天：“这种地方，最适合藏东西。”', { indent: true })],
    [date('2002.3.21 阴'), xin('实训楼后面那只黑猫，学姐说叫煤球，上一届就这么叫。', { indent: true }),
      xin('今天它头一回肯吃我手里的猫粮。吃完就走，还是不让抱。', { indent: true }), { k: 'sketch', name: 'cat', h: 7.5 }],
    [date('2002.10.8 雾'), xin('晓雯每天六点去天鹅湖背单词，拉我去了一次。', { indent: true }),
      xin('雾很大。天鹅从雾里排着队游出来，后面的水纹一道压着一道。', { indent: true }),
      xin('晓雯说像在写字。我盯了半天，只认出一个 0。', { indent: true }), { k: 'stain' }],
    [date('2003.5.17 晴'), xin('大刘从天文社借了望远镜，我们在下沉广场的台阶上躺到两点。', { indent: true }),
      xin('他说阴天也得找得到北斗，拿石子在台阶边上敲了七个小坑。', { indent: true }), { k: 'sketch', name: 'dipper_plain', h: 4.6 },
      xin('被保安叔叔看见，追了我们半个操场。', { indent: true, strike: '半个操场' })],
    [date('2003.12.30 雨'), xin('期末周，图书馆五楼。403 和墙中间夹着半截旧书架，白天被阴影挡着，谁也不往那儿看。', { indent: true }),
      xin('我们在铭牌上写了 404——“找不到”。从此那一格归我们。', { indent: true }), { k: 'sketch', name: 'shelves', h: 5.4 }],
    [date('2004.6.29'), xin('明天是最后一期节目。稿子写了三遍，还是不满意。', { indent: true }),
      xin('小周说：你就念你想念的，别的我来切。', { indent: true }), { k: 'space', h: 1 },
      xin('晓雯问，走了以后还有谁记得我们数过步子。没人答得上来。', { indent: true })],
    [date('2004.6.30'), xin('广播站今天播完了最后一期。我们几个说好，把写给以后的信埋在奠基石后面。', { indent: true }),
      xin('小周拿钉子在饼干盒盖上刻字，刻了一晚上。', { indent: true })],
    [date('2004.7.1'), xin('线索藏了六处。有的塞在砖缝里，有的托给了湖和猫。信不信由你。', { indent: true }),
      xin('钥匙交给煤球。喂它的人换了几茬，黑猫总叫这个名字。它认得心善的人。', { indent: true }),
      xin('铜牌是小周做的，背面那行字是晓雯想的。', { indent: true, ink: 'faded' })],
    [{ k: 'space', h: 9 }, xin('P.S. 汽水还没给。', { align: 'right', tilt: -2 }), { k: 'leaf' }],
  ],
};

const NOTE_404: CloseUpDef = {
  kind: 'paper', id: 'note_404', style: 'note', fold: 2,
  front: [{ k: 'space', h: 2.4 }, xin('图书馆 · 5F · 404', { size: 1.7, align: 'center' }), { k: 'space', h: .8 }, xin('找到这儿的人，接着找。', { align: 'center' }), { k: 'space', h: 2.2 }, xin('——信', { align: 'right', ink: 'faded' }), { k: 'stain' }],
};

const NOTE_2004: CloseUpDef = {
  kind: 'paper', id: 'note_2004', style: 'lined',
  front: [me('天鹅湖 · 清晨 · 雾'), { k: 'space', h: .4 }, { k: 'sketch', name: 'swans', h: 6, ink: 'black' }, me('水纹一圈压着一圈，像四个数字：'), me('2 0 0 4', { size: 1.8, align: 'center' })],
};

const RADIO_NOTE: CloseUpDef = {
  kind: 'paper', id: 'radio_note', style: 'lined',
  front: [me('午夜 · 行政楼 4F 学术报告厅'), me('自己焊的收音机，拧到没台的地方', { ink: 'pencil' }), { k: 'space', h: .3 },
    me('“……今天是 2003 2004 年 6 月 30 日，我们这一届的最后一期节目。”', { strike: '2003' }),
    me('“钥匙在煤球那里，信在奠基石后面。”'), me('“挑个晴天的晚上去下沉广场，看北斗。”'), me('后面只剩沙沙声。歌没放出来。', { ink: 'pencil' })],
};

const STAR_CHART: CloseUpDef = {
  kind: 'paper', id: 'star_chart', style: 'lined',
  front: [me('下沉广场 · 晴 · 望远镜'), me('台阶边上七个磨圆的小坑，一颗对一颗：', { size: .92 }), { k: 'sketch', name: 'dipper', h: 7.4, ink: 'black' },
    me('勺柄伸出去 → 东边连廊旁的奠基石'), me('（照着坑画的，不是照着天）', { ink: 'pencil', size: .8 })],
};

const COPPER_KEY: CloseUpDef = { kind: 'object', id: 'copper_key', model: 'copper_key', caption: '生了绿锈的铜钥匙。比看上去沉。' };
const BRASS_TAG: CloseUpDef = { kind: 'object', id: 'brass_tag', model: 'brass_tag', lines: ['煤球', '替我们收着'], caption: '项圈上的小铜牌，翻过来看看' };
const TIN: CloseUpDef = { kind: 'object', id: 'tin_box', model: 'tin_box', lines: ['2004 → 以后'], caption: '铁皮饼干盒，盖子上的字是钉子刻的' };

export const CAPSULE_LETTER: CloseUpDef = {
  kind: 'paper', id: 'time_capsule', style: 'letter',
  front: [{ k: 'print', text: '校园广播站 · 播音稿纸', size: .7, align: 'center' }, xin('2004 年 6 月 30 日', { align: 'right', size: .86 }),
    xin('你好。'), xin('能读到这里，说明你数过连廊的步子，等过天鹅，半夜没睡，还喂过煤球。', { indent: true }),
    xin('这些我们也都做过。做的时候不觉得是什么大事，要走了，才想起把它埋起来。', { indent: true })],
  back: [xin('没什么要嘱咐的。银杏每年都黄，天鹅换了一代又一代。有空，就找个人一起数数步子。', { indent: true }), { k: 'space', h: .6 },
    xin('阿信', { align: 'right' }), xin('小周', { align: 'right', hand: 2, ink: 'black' }), xin('晓雯', { align: 'right', hand: 3, ink: 'red' }), xin('大刘', { align: 'right', hand: 1, ink: 'black' }),
    { k: 'sketch', name: 'paw', h: 2.6, ink: 'black' }],
};

/** done with your own hands before the words say what happened */
const TORCH: CloseUpDef = { kind: 'scene', id: 'shelf404_torch', scene: 'shelf404' };
const DIAL: CloseUpDef = { kind: 'scene', id: 'radio_dial', scene: 'radio' };
const SCOPE: CloseUpDef = { kind: 'scene', id: 'telescope', scene: 'stars' };
const WAKE: CloseUpDef = { kind: 'scene', id: 'swan_wake', scene: 'swans' };

export const MYSTERY_PROPS: Record<string, CloseUpCue | CloseUpCue[]> = {
  'corridor:2': { at: 4, skip: 1, def: NOTE_404 },
  'shelf404:1': [{ at: 0, skip: 0, def: TORCH }, { at: 2, skip: 4, def: DIARY }],
  'swans:0': [{ at: 1, skip: 0, def: WAKE }, { at: 3, skip: 0, def: NOTE_2004 }],
  'radio:0': [{ at: 1, skip: 0, def: DIAL }, { at: 5, skip: 0, def: RADIO_NOTE }],
  'blackcat:0': { at: 1, skip: 1, def: BRASS_TAG },
  'blackcat:1': { at: 2, skip: 0, def: COPPER_KEY },
  'stars:0': [{ at: 2, skip: 0, def: SCOPE }, { at: 4, skip: 0, def: STAR_CHART }],
  'capsule:0': { at: 2, skip: 4, def: TIN, more: [CAPSULE_LETTER] },
};

/** what 翻开 / 看看 in the bag holds up */
export const ITEM_PROPS: Record<string, CloseUpDef> = {
  old_diary: DIARY, note_404: NOTE_404, note_2004: NOTE_2004, radio_note: RADIO_NOTE, star_chart: STAR_CHART, copper_key: COPPER_KEY, time_capsule: CAPSULE_LETTER,
};
