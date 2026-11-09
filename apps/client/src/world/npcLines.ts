import { BELLS, JOB_NAMES, type CampusTime, type NpcDef, type NpcState } from '@cziu/shared';

const pick = <T,>(a: T[], k: number): T => a[Math.abs(k) % a.length];

/** What an NPC says when you talk to them: by job, what they are doing and the time of day. */
export function npcLine(d: NpcDef, s: NpcState, t: CampusTime): string {
  const k = d.seed + Math.floor(t.sec / 600);
  const w = s.what;
  const h = t.sec / 3600;
  switch (d.job) {
    case 'guard':
      return h > 21 ? '同学，快熄灯了，早点回宿舍。' : pick(['进出校门请刷卡。', '外卖放南门外卖柜就行。', '电动车在校内慢点骑！', '找不到楼？按 M 看地图。'], k);
    case 'patrol':
      return pick(['这么晚还在外面？早点回去休息。', '晚上湖边黑，走大路。', '我巡完这圈就去门卫室。'], k);
    case 'cleaner':
      return pick(['小心脚下，地刚扫过。', '垃圾记得分类扔哦。', '秋天落叶多，一上午扫不完。'], k);
    case 'chef':
      return pick(['今天有红烧肉，快来！', '糖醋排骨还剩最后几份。', '米饭免费加，吃饱为止。', '二楼窗口今天有麻辣香锅。'], k);
    case 'warden':
      return pick(['十点四十五锁门，别回来晚了。', '大功率电器不能用哦。', '快递到了记得去驿站拿。'], k);
    case 'courier':
      return pick(['取件码报一下～', '双十一的件堆成山了。', '大件在门口，自己搬一下哈。'], k);
    case 'teacher':
      if (w.includes('上班')) return '早！今天第一节就有课。';
      if (w.includes('下班')) return '下班咯，作业别忘了交。';
      return pick(['下节课别迟到。', '有问题来办公室找我。', '期末复习资料放群里了。'], k);
  }
  // students
  const late = BELLS.some(([b]) => t.sec > b - 300 && t.sec < b + 120);
  if (w.includes('上课') && s.moving) return late ? '要迟到了要迟到了！' : '下一节在别的楼，得赶紧走。';
  if (w.includes('排队')) return pick(['这队也太长了吧……', '前面的同学能快点吗，饿死了。', '听说今天有鸡腿！'], k);
  if (w.includes('吃')) return pick(['饿死了，干饭干饭！', '今天去哪个窗口好呢？', '食堂的糖醋里脊yyds。'], k);
  if (w.includes('跑')) return pick(['再跑两圈！', '今天目标五公里。', '呼……呼……等我跑完这圈。'], k);
  if (w.includes('打球')) return pick(['来不来斗牛？', '三分！……没进。', '就差一个人，你来吗？'], k);
  if (w.includes('午休') || w.includes('睡')) return pick(['困死了，回去睡一会儿。', '下午还有课，得补个觉。'], k);
  if (w.includes('散步') || w.includes('发呆') || w.includes('晒太阳')) return pick(['天鹅湖的天鹅今天出来了吗？', '这里风景真不错。', '晚风好舒服。', '有人一起拍照吗？'], k);
  if (w.includes('晚自习') || w.includes('图书')) return pick(['图书馆的位置又被占完了。', '还有三章没复习……', '作业明天就要交了！'], k);
  if (w.includes('出校')) return '周末出去吃顿好的！';
  if (w.includes('宿舍')) return pick(['回宿舍开黑咯。', '今天好累，回去躺着。'], k);
  return pick([`我是${d.tag.split(' · ')[0]}专业的。`, '你也是新生吗？', '有空一起去自习呀。'], k);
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
