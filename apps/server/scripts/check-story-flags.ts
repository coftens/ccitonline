/** Campus story flags and the everyday conversations they select, on an in-memory database (no server, no browser). */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { CLUB_PRESETS, FARM_WORKS, ITEMS, MYSTERIES, QUESTS, STORY_FLAGS, storyLine, storyPageText, type FarmPersonal, type SelfState, type StoryFlag } from '@cziu/shared';
import { StoryFlags } from '../src/storyFlags';
import { canteenDeskStory, farmShopStory, firstSupplyStory, greenhouseStory, rescueStationStory, storyContext, type StoryBeat } from '../../client/src/ui/CampusStories';
import { clubGardenConversation, clubGardenThanks } from '../../client/src/ui/ClubGardenLines';

let passed = 0;
function check(name: string, test: () => void) { test(); console.log(`PASS ${name}`); passed++; }
const db = new DatabaseSync(':memory:'), flags = new StoryFlags(db);
const shop = (kind: string) => FARM_WORKS.find(s => s.kind === kind)!;
const solvedAll = (ids: string[]) => Object.fromEntries(ids.map(id => [id, MYSTERIES.find(m => m.id === id)!.steps.length]));
function self(story: StoryFlag[], more: { myst?: Record<string, number>; first?: { claimed: boolean; delivered: boolean; mealMade: boolean } } = {}): SelfState {
  return { story, sem: { myst: more.myst ?? {} }, farmOrders: more.first ? { firstSupply: more.first } : undefined } as unknown as SelfState;
}
const personal = (p: Partial<FarmPersonal> = {}) => ({ claimed: true, hoe: 0, water: 0, waterLeft: 0, harvests: 0, ...p }) as FarmPersonal;
/** Reads a conversation to its end the way the client does: the marks are stored, then the next beat is chosen. */
function read(have: Set<StoryFlag>, beat: StoryBeat) { for (const id of beat.mark ?? []) have.add(id); return beat; }
const text = (beat: StoryBeat) => beat.lines.map(l => l.text).join('');

check('flags: unknown ids and repeats change nothing; the list is per account', () => {
  assert.equal(flags.mark(1, 'met_forge'), true);
  assert.equal(flags.mark(1, 'met_forge'), false);
  assert.equal(flags.mark(1, 'coins_please'), false);
  assert.equal(flags.mark(1, { id: 'met_seeds' }), false);
  assert.deepEqual(flags.of(1), ['met_forge']);
  assert.deepEqual(flags.of(2), []);
  for (const id of STORY_FLAGS) flags.mark(2, id);
  assert.equal(flags.of(2).length, STORY_FLAGS.length);
});

check('every line names its speaker and fits a page', () => {
  const everything: StoryBeat[] = [];
  const all = new Set<StoryFlag>(STORY_FLAGS);
  for (const s of FARM_WORKS) for (const have of [new Set<StoryFlag>(), all]) for (let hoe = 0; hoe <= 4; hoe++) {
    everything.push(farmShopStory(s, storyContext(self([...have], { myst: solvedAll(['radio', 'capsule']) }), personal({ hoe, greenhouseOwned: true }))));
  }
  for (const first of [{ claimed: true, delivered: false, mealMade: false }, { claimed: true, delivered: true, mealMade: false }, { claimed: true, delivered: true, mealMade: true }]) everything.push(firstSupplyStory(first));
  for (const place of ['canteen1', 'canteen2']) for (const have of [new Set<StoryFlag>(), all]) everything.push(canteenDeskStory(place, storyContext(self([...have]))));
  for (const phase of ['site', 'clearing', 'frame', 'fixtures', 'complete'] as const) everything.push(greenhouseStory({ phase, deliveryDone: true }));
  everything.push(greenhouseStory(undefined), rescueStationStory(storyContext(self([]))), rescueStationStory(storyContext(self([...all], { myst: solvedAll(['blackcat']) }))));
  const lines = [...everything.flatMap(b => b.lines), ...CLUB_PRESETS.flatMap(c => [...clubGardenConversation(c.id, false), ...clubGardenConversation(c.id, true), ...clubGardenThanks(c.id)]), ...clubGardenConversation('', false)];
  for (const l of lines) { assert(l.speaker.trim() && l.text.trim(), JSON.stringify(l)); assert([...l.text].length <= 48, `${[...l.text].length}: ${l.text}`); }
  for (const b of everything) for (const id of b.mark ?? []) assert(STORY_FLAGS.includes(id), id);
});

check('陈师傅: first meeting, then one remark per upgraded hoe, each said once', () => {
  const have = new Set<StoryFlag>();
  const at = (hoe: number) => read(have, farmShopStory(shop('forge'), storyContext(self([...have]), personal({ hoe }))));
  assert.match(text(at(0)), /起茧/);
  assert.doesNotMatch(text(at(0)), /起茧/);
  assert.match(text(at(2)), /钢口/);
  assert.doesNotMatch(text(at(2)), /钢口/);
  assert.match(text(at(4)), /磨成什么样/);
});

check('林师姐: the seedling group only comes up after the plaque was read, the last line after the restored one', () => {
  const have = new Set<StoryFlag>();
  const talk = (p: Partial<FarmPersonal> = {}) => read(have, farmShopStory(shop('seeds'), storyContext(self([...have]), personal(p))));
  talk();
  assert.doesNotMatch(text(talk()), /最后一任组长/);
  read(have, greenhouseStory({ phase: 'clearing', deliveryDone: false }));
  assert.match(text(talk()), /最后一任组长/);
  assert.match(text(talk({ greenhouseOwned: true })), /翻过来看看背面/);
  assert(!have.has('lin_restored'));
  read(have, greenhouseStory({ phase: 'complete', deliveryDone: true }));
  assert.match(text(talk({ greenhouseOwned: true })), /算你的了，组长/);
  assert.match(text(talk({ greenhouseOwned: true })), /今天种什么，组长/);
});

check('周技师: the broadcast and the capsule need the mysteries solved, in that order', () => {
  const have = new Set<StoryFlag>();
  const talk = (ids: string[]) => read(have, farmShopStory(shop('machines'), storyContext(self([...have], { myst: solvedAll(ids) }), personal())));
  talk([]);
  assert.doesNotMatch(text(talk([])), /2004/);
  assert.doesNotMatch(text(talk(['capsule'])), /铁盒/);
  assert.match(text(talk(['radio', 'capsule'])), /最后一期节目/);
  assert.match(text(talk(['radio', 'capsule'])), /签名/);
  assert.doesNotMatch(text(talk(['radio', 'capsule'])), /2004|签名/);
});

check('许阿姨 and 方阿姨: the rolling pin goes there and back through the player', () => {
  const have = new Set<StoryFlag>(), done = { claimed: true, delivered: true, mealMade: true };
  const xu = () => read(have, farmShopStory(shop('kitchen'), storyContext(self([...have], { first: done }), personal())));
  const fang = () => read(have, canteenDeskStory('canteen1', storyContext(self([...have], { first: done }))));
  assert.match(text(fang()), /姓方/);
  assert.doesNotMatch(text(fang()), /擀面杖/);
  xu();
  assert.match(text(xu()), /老方/);
  assert.doesNotMatch(text(xu()), /枣木/);
  assert.match(text(fang()), /擀面杖/);
  assert.match(text(xu()), /枣木/);
  assert.match(text(fang()), /不拿了/);
});

check('方阿姨: the first supply follows the real state and never claims a hot dish', () => {
  const need = firstSupplyStory({ claimed: true, delivered: false, mealMade: false }), mix = firstSupplyStory({ claimed: true, delivered: true, mealMade: false }), end = firstSupplyStory({ claimed: true, delivered: true, mealMade: true });
  assert.match(text(need), /四份/); assert.match(text(mix), /两份/); assert.match(text(mix), /凉/);
  for (const b of [need, mix, end]) { assert.doesNotMatch(text(b), /锅|掌勺|老鼠/); assert(b.lines.every(l => l.speaker === '方阿姨')); }
  assert.match(text(canteenDeskStory('canteen1', storyContext(self([], { first: { claimed: true, delivered: false, mealMade: false } })))), /备菜架/);
});

check('温室: the logistics note matches the real rule and the plaque changes once restored', () => {
  const before = greenhouseStory({ phase: 'frame', deliveryDone: false }), after = greenhouseStory({ phase: 'complete', deliveryDone: true });
  assert.match(text(before), /供过一回就算/);
  assert.doesNotMatch(text(before), /第一批|金币|等级/);
  assert.deepEqual(before.mark, ['plaque']);
  assert.match(text(greenhouseStory({ phase: 'fixtures', deliveryDone: true })), /配件到了/);
  assert.doesNotMatch(text(greenhouseStory({ phase: 'fixtures', deliveryDone: false })), /配件到了/);
  assert.match(text(after), /今年人少/);
  assert.deepEqual(after.mark, ['greenhouse_done']);
});

check('救助站: the unregistered black cat is only discussed after the player has met it', () => {
  const have = new Set<StoryFlag>();
  const talk = (step: number) => read(have, rescueStationStory(storyContext(self([...have], { myst: { blackcat: step } }))));
  talk(0);
  assert.doesNotMatch(text(talk(0)), /煤球/);
  assert.match(text(talk(1)), /61 号/);
  assert.doesNotMatch(text(talk(1)), /叼着/);
  assert.match(text(talk(2)), /叼着/);
});

check('社团: all 34 listed clubs speak for themselves; an unlisted one gets the plain vase', () => {
  const firsts = new Set(CLUB_PRESETS.map(c => clubGardenConversation(c.id, false)[0].text));
  assert.equal(firsts.size, CLUB_PRESETS.length);
  assert.equal(new Set(CLUB_PRESETS.map(c => clubGardenThanks(c.id)[0].text)).size, CLUB_PRESETS.length);
  assert(!firsts.has(clubGardenConversation('', false)[0].text));
  assert.equal(clubGardenConversation('photo', true).length, 1);
  assert.equal(clubGardenConversation('photo', false).length, 2);
});

check('跑腿: every errand has a one-line reason from the person asking', () => {
  for (const q of QUESTS) assert(q.ask.length >= 12 && [...q.ask].length <= 40, q.id);
});

check('小调查: one timeline (2004 届), every page short, speakers split from narration', () => {
  assert.deepEqual(storyLine('连廊', '纸条｜「图书馆」'), { speaker: '纸条', text: '「图书馆」' });
  assert.deepEqual(storyLine('连廊', '你决定数一数。'), { speaker: '连廊', text: '你决定数一数。' });
  assert.equal(storyPageText('纸条｜「图书馆」'), '纸条：「图书馆」');
  const pages = MYSTERIES.flatMap(m => [m.rumor, ...m.steps.flatMap(s => [s.hint, ...s.reveal])]);
  const all = [...pages, ...ITEMS.filter(i => i.cat === 'clue' || i.id === 'time_capsule').map(i => i.desc)].join(' / ');
  assert.doesNotMatch(all, /2004 ?级/);
  assert.match(all, /2004 届/);
  for (const m of MYSTERIES) for (const s of m.steps) for (const page of s.reveal) assert([...storyLine(m.title, page).text].length <= 56, page);
  const spoken = MYSTERIES.flatMap(m => m.steps.flatMap(s => s.reveal)).filter(p => p.includes('｜')).map(p => storyLine('', p).speaker);
  assert.deepEqual([...new Set(spoken)].sort(), ['信', '广播', '旧日记', '管理员', '纸条', '铅笔字', '铜牌'].sort());
});

console.log(`${passed} story checks passed`);
