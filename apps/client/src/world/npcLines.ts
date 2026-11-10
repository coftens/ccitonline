import { BELLS, JOB_NAMES, type CampusTime, type NpcDef, type NpcState } from '@cziu/shared';

const pick = <T,>(a: T[], k: number): T => a[Math.abs(k) % a.length];

/**
 * What an NPC says when you talk to them: by job, what they are doing now and the time of day. One remark about their
 * own business, in their own way of talking; nobody explains the controls. They are the campus's everyday people, not
 * anyone from the stories.
 */
export function npcLine(d: NpcDef, s: NpcState, t: CampusTime): string {
  const k = d.seed + Math.floor(t.sec / 600);
  const w = s.what;
  const h = t.sec / 3600;
  switch (d.job) {
    case 'guard':
      if (w.includes('交班')) return '我这班到点了，登记本交给下一个。有事跟他说也一样。';
      if (h > 21) return '快熄灯了。回去走大路，湖边那段灯暗。';
      return pick(['找哪栋楼？报个名字，我给你指。', '外卖别堆在门口，放柜子里。丢了我可说不清。', '电动车进了门慢点骑，拐角看不见人。', '这门我站了几年。谁是头一回来的，走两步我就看得出。'], k);
    case 'patrol':
      return pick(['这么晚还在外面？去哪儿我不问，早点回。', '湖边那段黑，绕大路走。', '还差半圈。巡完回门卫室，喝口热的。', '熄灯以后楼里别进。照到了，我也只能照章办。'], k);
    case 'cleaner':
      if (w.includes('休息')) return '歇一会儿。这条路从头扫到尾，要一个钟头。';
      return pick(['脚抬一下——好了。这块刚拖过，滑。', '瓶子别跟剩饭扔一个桶。分一下，我少翻一回。', '叶子扫完一遍，回头又是一地。树不讲道理。'], k);
    case 'chef':
      if (w.includes('备菜')) return pick(['后厨正切菜呢，别往里探头。', '菜都是早上到的。来晚了，只能看盆底。'], k);
      if (w.includes('打饭')) return pick(['吃什么？后面排着队呢，想好了再说。', '饭不够就说，添饭不要钱。', '勺子我可没抖，是你盘子小。'], k);
      return '歇口气。站了一中午，腿都是直的。';
    case 'warden':
      if (w.includes('查寝')) return '查寝了。人在就行，灯自己关。';
      return pick(['十点四十五锁门。晚了敲窗，我听得见，就是脸色不好看。', '吹风机别用大的那种，上回整层跳闸。', '钥匙别老托室友带。丢了，两个人一起着急。'], k);
    case 'courier':
      if (w.includes('分拣')) return '等我把这筐分完。分错一件，就有人多跑一栋楼。';
      if (w.includes('送件')) return '别拦我，这一车都有人等着。要取件去驿站。';
      return pick(['取件码多少？报后四位就行。', '大件在门口靠墙那排，自己认名字。', '纸箱不要了就留下，别拆在路上。'], k);
    case 'teacher':
      if (w.includes('上班')) return '早。第一节有我的课，先走了。';
      if (w.includes('下班')) return '下班了。有事明天上课前来找我。';
      if (w.includes('上课')) return '快打铃了，有话下课说。';
      return pick(['有问题趁早问，别攒到考前一晚。', '名我不常点。可谁没来，我看得出。', '办公室门开着就是有人，直接进来。'], k);
  }
  // students
  const late = BELLS.some(([b]) => t.sec > b - 300 && t.sec < b + 120);
  if (w.includes('上课') && s.moving) return late ? '要迟到了！回头再聊！' : '下一节在另一栋楼，我得走快点。';
  if (w.includes('上课')) return pick(['嘘，老师往这边看了。', '这节的笔记借我抄一下，我请你喝水。'], k);
  if (w.includes('排队')) return pick(['这队怎么一点不动……', '前面那位，想好吃什么了吗？', '排到我的时候，千万别只剩素的。'], k);
  if (w.includes('吃')) return pick(['别跟我说话，我在抢最后一块排骨。', '今天换了个窗口，赌赢了。', '吃完想回去睡，下午偏偏有课。'], k);
  if (w.includes('跑')) return pick(['还有两圈。别等我。', '呼……停下来就不想再跑了。', '说好陪我跑的人，今天又没来。'], k);
  if (w.includes('打球')) return pick(['三缺一，你来不来？', '刚才那个三分你没看见？算了，没进。', '输的人买水。我先去买了。'], k);
  if (w.includes('午休') || w.includes('睡')) return pick(['困。再说一句我就站着睡了。', '下午还有课，让我眯十分钟。'], k);
  if (w.includes('晒太阳')) return '别挡光。这个位置我找了一个星期。';
  if (w.includes('发呆')) return '没想什么。真的，什么都没想。';
  if (w.includes('散步')) return pick(['走一圈消消食，回去还得写作业。', '这条路晚上走的人少，舒服。', '你也出来躲室友的外放？'], k);
  if (w.includes('晚自习') || w.includes('写作业') || w.includes('看书')) return pick(['还有三章没看。别问哪三章。', '位子是早上占的，书是晚上才翻开的。', '作业明天交，我今天才知道有作业。'], k);
  if (w.includes('出校')) return '出去吃顿好的。回来给室友带一份。';
  if (w.includes('打游戏')) return '等会儿，这把打完。';
  if (w.includes('追剧')) return '别剧透。我才看到第三集。';
  if (w.includes('宿舍')) return pick(['回去躺着。今天的课把人上空了。', '室友说带了吃的，我回去看看是不是真的。'], k);
  return pick([`我学${d.tag.split(' · ')[0]}的。你呢？`, '你也不认识路？我以为就我一个。', '有空一起自习。我说的是真自习。'], k);
}

/** Fun status bars on the NPC card: hunger, sleepiness, mood, homework (0–5). */
export function npcNeeds(d: NpcDef, s: NpcState, t: CampusTime): [string, number][] {
  const h = t.sec / 3600;
  const sinceMeal = Math.min(h - 7.5 < 0 ? h + 5 : h >= 18 ? h - 17.5 : h >= 12.2 ? h - 12.2 : h - 7.5, 6);
  const hunger = s.what.includes('吃') && !s.moving ? 0 : Math.min(5, Math.round(sinceMeal + (d.seed % 2)));
  const sleepy = Math.min(5, Math.round(h < 7 ? 5 : h > 22 ? 4 : h > 13 && h < 14.5 ? 3 : 1 + (d.seed % 3) * 0.5));
  const mood = Math.min(5, Math.max(1, 3 + (s.what.match(/跑|打球|散步|吃|下班|出校/) ? 2 : 0) - (s.what.includes('排队') ? 1 : 0) - (hunger > 3 ? 1 : 0)));
  const rows: [string, number][] = [['饿', hunger], ['困', sleepy], ['心情', mood]];
  if (d.job === 'student') rows.push(['作业', Math.min(5, (d.seed >> 3) % 4 + (t.weekday >= 3 ? 1 : 0) + (d.bookish ? 0 : 1))]);
  return rows;
}

export const jobName = (d: NpcDef) => JOB_NAMES[d.job];
