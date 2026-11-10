/**
 * Campus story progress: which conversations an account has already had. Flags only choose which lines a person says
 * next (first meeting, follow-up, return visit); reading never grants or unlocks anything.
 */
export const STORY_FLAGS = [
  // the four farm service owners
  'met_forge', 'met_seeds', 'met_machines', 'met_kitchen',
  // 陈师傅: one remark per hoe grade once it has been upgraded, and what he thinks of the shop next door
  'chen_hoe1', 'chen_hoe2', 'chen_hoe3', 'chen_hoe4', 'chen_zhou',
  // 林师姐 and the old greenhouse's seedling group
  'plaque', 'lin_plaque', 'greenhouse_done', 'lin_restored',
  // 周技师 and the 2004 broadcast station
  'zhou_radio', 'zhou_capsule',
  // 许阿姨, 方阿姨 (一食堂), 小谭 (二食堂), and a rolling pin left behind
  'xu_fang', 'met_fang', 'fang_xu', 'xu_pin', 'met_tan',
  // the rescue station's volunteer and the black cat nobody registered
  'met_rescue', 'rescue_coal', 'rescue_key',
] as const;
export type StoryFlag = typeof STORY_FLAGS[number];
const KNOWN: ReadonlySet<string> = new Set(STORY_FLAGS);
export const isStoryFlag = (id: unknown): id is StoryFlag => typeof id === 'string' && KNOWN.has(id);
export type StoryMsg = { t: 'story'; op: 'mark'; id: StoryFlag };
