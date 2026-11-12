/**
 * Game data for the wiki, read straight from @cziu/shared and the campus map so the wiki never drifts from the
 * rules. Recipes from every station are normalised into one list, and each item gets its sources and uses from
 * them. Story answers stay out: mysteries keep only their public rumour, the 七不思议 nothing but entry rules.
 * Usage: node --import tsx tools/wiki/data.mts <out.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as S from '@cziu/shared';
import { clubGardenConversation } from '../../apps/client/src/ui/ClubGardenLines';
import * as W from '../../apps/server/src/wonders-script';

const s = S as unknown as Record<string, any>;
const out = process.argv[2] ?? 'output/wiki/data.json';
type Stack = [string, number];
interface Recipe { kind: string; station: string; name: string; in: Stack[]; any?: boolean; out: Stack[]; min?: number; lv?: number; coins?: number; note?: string }

const facility = (k: string) => s.FARM_FACILITIES[k]?.name ?? ({ seed_maker: '种子机', preserves_jar: '腌制罐', dehydrator: '干燥机', oil_maker: '榨油机', juicer: '榨汁机', soy_processor: '豆制机', compost_bin: '堆肥箱' } as Record<string, string>)[k] ?? k;
const vals = (x: any): any[] => Array.isArray(x) ? x : Object.values(x ?? {});
const stacks = (o: Record<string, number> | undefined): Stack[] => Object.entries(o ?? {}).map(([id, n]) => [id, Number(n)]);
const recipes: Recipe[] = [];
const add = (r: Recipe) => { if (r.out.length && r.out.every(([id]) => id)) recipes.push(r); };

for (const r of vals(s.RECIPES)) add({ kind: '校园合成', station: r.at === 'bench' ? 'A栋实训楼工作台' : '随身合成', name: s.ITEM_BY_ID[r.out]?.name ?? r.out, in: stacks(r.need), out: [[r.out, r.n ?? 1]], lv: r.lv, note: r.lv ? `手艺 ${r.lv} 级` : undefined });
for (const r of vals(s.FARM_RECIPES)) add({ kind: '料理', station: '丰收加工坊', name: r.name, in: stacks(r.input), out: [[r.output, r.count]], lv: r.level });
for (const r of [...vals(s.FARM_MUSHROOM_COOKING), ...vals(s.FARM_TRUFFLE_COOKING), ...vals(s.FARM_SPECIAL_WOOD_COOKING)]) add({ kind: '料理', station: '丰收加工坊', name: r.name, in: stacks(r.input), out: [[r.output, r.count]], lv: r.level });
for (const r of vals(s.FARM_CRAFTING)) add({ kind: '农耕制作', station: '农机灌溉店 · 制作', name: r.name, in: stacks(r.input), out: [[r.output, r.count]], lv: r.level });
for (const r of vals(s.FARM_TRUFFLE_FEED_RECIPES)) add({ kind: '农耕制作', station: '农机灌溉店 · 制作', name: r.name, in: stacks(r.input), out: [[r.output, r.count]], lv: 6 });
for (const r of vals(s.FARM_SPECIAL_WOOD_RECIPES)) add({ kind: '农耕制作', station: r.shop === 'kitchen' ? '丰收加工坊' : r.shop === 'seeds' ? '种子与育苗铺' : '农机灌溉店 · 制作', name: r.name, in: stacks(r.input), out: [[r.output, r.count]], lv: r.level });
for (const r of vals(s.FARM_DECORATION_RECIPES)) add({ kind: '装饰', station: '农机灌溉店 · 装饰', name: r.name, in: stacks(r.input), out: [[r.output, r.count]], lv: r.level });
for (const [, r] of Object.entries<any>(s.FARM_FLOORING)) add({ kind: '装饰', station: '农机灌溉店 · 装饰', name: r.name, in: stacks(r.input), out: [[r.item, r.count]], lv: r.level });
for (const r of vals(s.FARM_HATS)) add({ kind: '装饰', station: '农机灌溉店 · 装饰', name: r.name, in: stacks(r.input), out: [[r.item, r.count]], lv: r.level });
for (const r of vals(s.FARM_SMELTING)) add({ kind: '冶炼', station: '农具工坊 · 熔炉', name: r.name, in: stacks(r.input), out: [[r.output, r.count]] });
for (const r of vals(s.FARM_FURNACE_RECIPES)) add({ kind: '冶炼', station: '重型熔炉', name: r.name, in: [[r.input, r.inputCount]], out: [[r.output, 1]], min: r.minutes });
for (const r of vals(s.FARM_RESOURCE_RECIPES)) add({ kind: '农耕制作', station: '农机灌溉店', name: r.name, in: stacks(r.input), out: [[r.output, r.count]], lv: r.level, coins: r.coins });
for (const r of [s.FARM_QUARTZ_REFINING, s.FARM_MUSHROOM_GARDEN_RECIPE]) if (r?.output) add({ kind: '农耕制作', station: r.shop === 'machines' ? '农机灌溉店 · 制作' : '农具工坊', name: r.name, in: stacks(r.input), out: [[r.output, r.count]], lv: r.level, coins: r.coins });
for (const r of vals(s.FARM_BYPRODUCT_RECIPES)) add({ kind: '加工', station: facility(r.kind), name: r.name, in: stacks(r.input), out: stacks(r.outputs), min: r.minutes });
for (const [input, r] of Object.entries<any>(s.FARM_MILL_RECIPES)) add({ kind: '加工', station: '磨坊', name: r.name, in: [[input, 1]], out: [[r.output, r.ratio]] });
const machines = [s.FARM_MACHINE_RECIPES, s.FARM_MUSHROOM_MACHINE_RECIPES, s.FARM_SPECIAL_WOOD_MACHINE_RECIPES, s.FARM_TRUFFLE_MACHINE_RECIPES, s.FARM_TEA_PROCESSING_RECIPES].flatMap(vals);
for (const r of machines) add({ kind: '加工', station: facility(r.machine), name: r.label, in: [[r.inputs[0], r.inputCount]], any: r.inputs.length > 1, out: [[r.output, r.outputCount]], min: r.minutes });
for (const [k, f] of Object.entries<any>(s.FARM_FACILITIES)) add({ kind: '设施', station: '农机灌溉店 · 设施', name: f.name, in: stacks(f.materials), out: [[f.item, 1]], lv: f.level, coins: f.coins || undefined, note: k });
for (const [, d] of Object.entries<any>(s.FARM_DEVICES)) add({ kind: '设施', station: '农机灌溉店', name: d.name, in: stacks(d.materials), out: [[d.item, 1]], lv: d.level, coins: d.coins, note: d.range });
for (const t of vals(s.FARM_SEED_TRADES)) add({ kind: '换种', station: '种子与育苗铺', name: t.name, in: stacks(t.input), out: [[t.output, t.count]], lv: t.level, coins: t.coins || undefined });
for (const g of vals(s.FARM_SEED_GROUPS)) if (g.inputs) add({ kind: '换种', station: '种子与育苗铺', name: g.name, in: stacks(g.inputs), out: [[g.item, 1]], lv: g.level });

// sources that are not recipes
// clue items spoil the 阿信 mysteries: kept, but flagged so the page asks before showing them
const items: any[] = s.ITEMS.map((it: any) => ({ ...it, ...(it.cat === 'clue' ? { spoiler: true } : {}) }));
const byId = new Map<string, any>(items.map((it) => [it.id, it]));
const src = (id: string, text: string) => { const it = byId.get(id); if (it && !(it.src ??= []).includes(text)) it.src.push(text); };
const use = (id: string, text: string) => { const it = byId.get(id); if (it && !(it.use ??= []).includes(text)) it.use.push(text); };
recipes.forEach((r, i) => {
  for (const [id] of r.out) src(id, `r${i}`);
  for (const [id] of r.in) use(id, `r${i}`);
});
for (const [k, shop] of Object.entries<any>(s.SHOPS)) for (const id of shop.items) src(id, `shop:${k}`);
for (const [k, spot] of Object.entries<any>({ ...s.SPOT_STRUCT, ...s.SPOT_ITEM })) for (const [id] of spot.loot) src(id, `spot:${k}`);
for (const f of vals(s.FISHING_LOOT)) src(f.id, 'fishing');
for (const id of s.GACHA.pool) src(id, 'gacha');
for (const p of vals(s.FARM_PLANTS)) { src(p.item, `grow:${p.id}`); use(p.seed, `grow:${p.id}`); }
for (const [k, t] of Object.entries<any>(s.FARM_FRUIT_TREES)) { src(t.fruit, `tree:${k}`); use(t.sapling, `tree:${k}`); }
for (const q of vals(s.QUESTS)) use(q.item, `quest:${q.id}`);
for (const o of vals(s.FARM_ORDER_TEMPLATES)) for (const id of Object.keys(o.input)) use(id, `order:${o.id}`);

const labels: any[] = JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'), 'utf8')).labels;
const intros: Record<string, string[]> = JSON.parse(readFileSync(resolve('apps/client/public/campus/intros.json'), 'utf8'));
const places = labels.filter((l) => l.name && l.category).map((l) => ({ id: l.id, name: l.name, cat: l.category, x: Math.round(l.x), y: Math.round(l.y), aliases: l.aliases ?? [], contains: l.contains ?? [], intro: intros[l.id] ?? [] }));

// a step's place in words: the building and floor, or the nearest named place outdoors
const labelName = (id: string) => ({ jxl_a: '教学楼', sx_a: '实训楼' } as Record<string, string>)[id] ?? labels.find((l) => l.id === id)?.name ?? id;
function whereName(w: any): string {
  if (!w) return '';
  if (w.b) return `${labelName(w.b)} ${w.f + 1}F`;
  const near = labels.filter((l) => l.name && l.x != null).map((l) => [l, Math.hypot(l.x - w.x, l.y - w.y)] as const).sort((a, b) => a[1] - b[1])[0];
  return near ? `${near[0].name}${near[1] > 14 ? '附近' : ''}` : '';
}

const data = {
  generated: new Date().toISOString().slice(0, 10),
  itemCats: s.ITEM_CAT_NAME,
  items,
  recipes,
  plants: s.FARM_PLANTS.map((p: any) => ({ id: p.id, name: p.name, seed: p.seed, item: p.item, minutes: p.minutes, price: p.price, regrow: p.regrowMinutes ?? p.regrow, yield: p.yield, seasons: p.seasons, xp: p.xp, level: p.level, type: p.produceType, use: p.use, trellis: !!p.trellis, wild: p.foodSupply === false || /^forage_/.test(p.item), giant: s.FARM_GIANT_KINDS.includes(p.id) })),
  fruitTrees: Object.entries<any>(s.FARM_FRUIT_TREES).map(([id, t]) => ({ id, ...t })),
  woodTrees: Object.entries<any>(s.FARM_WOOD_TREES).map(([id, t]) => ({ id, name: t.name, seed: t.seed, price: t.price, level: t.level, output: t.output, minutes: t.minutes, growthMs: t.growthMs })),
  fish: s.FISHING_LOOT,
  fishing: { rod: s.FISHING_ROD, bait: s.FISHING_BAIT, hut: s.FISHING_HUT, nodes: s.FISHING_NODES },
  shops: s.SHOPS,
  spots: { outdoor: s.SPOT_STRUCT, indoor: s.SPOT_ITEM },
  gacha: s.GACHA,
  quests: s.QUESTS.map((q: any) => ({ id: q.id, who: q.who, title: q.title, ask: q.ask, item: q.item, coins: q.coins, gifts: q.gifts })),
  jobs: s.JOBS.map((j: any) => ({ id: j.id, name: j.name, place: j.place, stats: j.stats, desc: j.desc })),
  campus: { hunger: s.HUNGER, coins: s.COINS, rep: s.REP, credit: s.CREDIT, ranks: s.RANKS, gates: s.GATES, adopt: s.ADOPT, stats: s.STATS, grades: s.GRADES, graduate: s.GRADUATE, cap: s.SEM_CAP, roles: s.ROLE_NAME, relations: s.RELATIONS, duo: s.DUO_ACTS, titles: s.TITLES, emotes: s.EMOTE_NAMES, actions: s.ACTION_NAMES, ticket: s.WONDER_TICKET_REQUIREMENTS, regime: s.REGIME, weekend: s.WEEKEND_REGIME, bells: s.BELLS, jobNames: s.JOB_NAMES, quizCount: s.QUIZ.length, buff: { ms: s.BUFF_MS, mul: s.BUFF_MUL } },
  achievements: S.achievements(S.EMPTY_EXPLORATION(), 0, 20, ['x']).map((a) => ({ mark: a.mark, name: a.name, how: a.how.replace(/（[^）]*）$/, '') })),
  passport: s.PASSPORT_STAMPS,
  places,
  archiveCats: s.ARCHIVE_CATEGORIES,
  mysteries: s.MYSTERIES.map((m: any) => ({ id: m.id, no: m.no, title: m.title, rumor: m.rumor, steps: m.steps.length })),
  animals: { residents: s.RESIDENTS, coats: s.COATS, personas: s.PERSONAS, zones: s.ZONES, station: s.STATION },
  clubs: s.CLUB_PRESETS.map((c: any) => ({ ...c, talk: clubGardenConversation(c.id, false).map((l) => l.text) })),
  clubRules: s.CLUB_RULES,
  farm: {
    area: s.FARM_AREA, works: s.FARM_WORKS, levels: s.FARM_XP_LEVELS, seasons: s.FARM_SEASON_NAMES, seasonDays: s.FARM_SEASON_DAYS, qualities: s.FARM_QUALITY_NAMES, qualityBonus: s.FARM_QUALITY_BONUS,
    professions: s.FARM_PROFESSIONS, upgrades: s.FARM_UPGRADES, hoes: s.FARM_HOE_GRADES, gradeNames: s.FARM_TOOL_GRADE_NAMES, scythes: s.FARM_SCYTHE_GRADES, scytheUpgrades: s.FARM_SCYTHE_UPGRADES,
    devices: s.FARM_DEVICES, facilities: s.FARM_FACILITIES, fertilizers: s.FARM_FERTILIZERS, scarecrows: s.FARM_SCARECROWS, decorations: s.FARM_DECORATIONS,
    seedGroups: s.FARM_SEED_GROUPS, greenhouse: s.FARM_GREENHOUSE, orders: s.FARM_ORDER_TEMPLATES, delivery: s.FARM_DELIVERY_POINTS, firstSupply: s.FARM_FIRST_SUPPLY,
    enchantments: s.FARM_ENCHANTMENTS, enchantCost: s.FARM_ENCHANTMENT_COST, blessings: s.FARM_BLESSINGS, giants: s.FARM_GIANT_KINDS, debris: s.FARM_DEBRIS, tractor: s.FARM_TRACTOR,
    starterItems: s.FARM_STARTER_ITEMS, starterTools: s.FARM_STARTER_TOOLS, materialShop: s.FARM_MATERIAL_SHOP, materialSources: s.FARM_MATERIAL_SOURCES, shareStations: s.FARM_SHARE_STATIONS, cookMethods: s.FARM_COOK_METHODS, tappers: s.FARM_TAPPERS,
  },
  sports: s.SPORTS_COURTS.map((c: any) => ({ id: c.id, sport: c.sport, name: c.name, match: c.match })),
  rules: { band: s.BAND_RULES, sports: s.SPORTS_RULES, bike: s.BIKE_RULES, picnic: s.CAMPUS_PICNIC_RULES, clubFlowers: s.CLUB_FLOWER_RULES, shifts: s.CANTEEN_SHIFT_RULES, invitation: { seconds: s.INVITATION_REQUIRED_SECONDS, coinBonus: s.INVITATION_COIN_BONUS, gift: s.REGISTRATION_GIFT, bonus: s.INVITED_REGISTRATION_BONUS, inviter: s.INVITER_REWARD } },
  canteens: s.CANTEEN_NAMES,
  spoilers: {
    mysteries: s.MYSTERIES.map((m: any) => ({ id: m.id, no: m.no, title: m.title, rumor: m.rumor, reward: m.reward, steps: m.steps.map((st: any) => ({
      hint: st.hint, where: whereName(st.where), when: st.when, need: Object.entries(st.need?.items ?? {}), clear: !!st.need?.clear, take: st.take ?? [], give: st.give ?? [], reveal: st.reveal ?? [] })) })),
    wonders: {
      items: W.ITEMS,
      pre: W.PRE.map((p) => ({ id: p.id, title: p.title, verb: p.verb, code: p.code, prompt: p.prompt, myst: p.myst, text: p.text })),
      nodes: W.NODES.map((n) => ({ id: n.id, ch: n.ch, title: n.title, verb: n.verb, kind: n.kind, need: n.need, answer: n.answer, prompt: n.prompt, hints: n.hints, text: n.text, pages: n.pages, give: n.fx?.give, endIf: n.endIf, wrongText: n.wrongText })),
    },
  },
};
writeFileSync(out, JSON.stringify(data));
console.log(`items ${items.length}, recipes ${recipes.length}, plants ${data.plants.length}, places ${places.length} -> ${out}`);
