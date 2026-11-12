/** One shared definition for passport completion and the archive's sixteen achievements. */
export const PASSPORT_STAMPS = [
  'south_gate', 'north_gate', 'admin', 'library', 'liu_statue', 'swan_lake', 'sakura', 'plaza_center', 'sunken_plaza',
  'art_corridor', 'xiaoyoulin', 'foundation_stone', 'br_lanling', 'br_jinling', 'br_piling', 'br_yanling',
  'stadium', 'gym', 'canteen1', 'canteen2',
] as const;
export const ARCHIVE_CATEGORIES = ['teach', 'lab', 'library', 'admin', 'dining', 'dorm', 'shop', 'service', 'sport', 'landscape', 'gate', 'bridge'];
export type ExploreStat = 'walkM' | 'rideM' | 'rides' | 'benchSits' | 'laps' | 'lapBest' | 'skipBest' | 'skips' | 'photos' | 'chats' | 'notices' | 'night' | 'rain' | 'snow' | 'visits' | 'teleports';
export interface ExploreProgress { v: Partial<Record<ExploreStat, number>>; seen: Record<string, number>; met: Record<string, string> }
export interface Achievement { id: string; mark: string; name: string; done: boolean; how: string }
export const EMPTY_EXPLORATION = (): ExploreProgress => ({ v: {}, seen: {}, met: {} });
export function achievements(p: ExploreProgress, stamps: number, total: number, places: string[]): Achievement[] {
  const v = (k: ExploreStat) => p.v[k] ?? 0;
  const list: [string, string, string, boolean, string][] = [
    ['arrival', '初', '初来乍到', true, '第一次走进像素常信'],
    ['walk', '步', '万步达人', v('walkM') >= 10000, `累计走 10 km（${(v('walkM') / 1000).toFixed(1)} km）`],
    ['ride', '骑', '骑行侠', v('rides') >= 5, `骑 5 次共享单车（${v('rides')} 次）`],
    ['sit', '坐', '歇歇脚', v('benchSits') >= 1, '在长椅上坐一会儿'],
    ['lap', '跑', '夜跑达人', v('laps') >= 1, `沿田径场跑完一圈（${v('laps')} 圈）`],
    ['fast_lap', '速', '田径场飞人', v('lapBest') > 0 && v('lapBest') < 70000, '一圈跑进 1 分 10 秒'],
    ['skip', '漂', '打水漂高手', v('skipBest') >= 6, `一次打出 6 个水漂（最好 ${v('skipBest')} 个）`],
    ['social', '聊', '社交达人', Object.keys(p.met).length >= 20, `和 20 个人说过话（${Object.keys(p.met).length} 个）`],
    ['night', '夜', '夜猫子', v('night') >= 1, '熄灯以后还在校园里转'],
    ['rain', '雨', '雨中漫步', v('rain') >= 1, '下雨天出门逛逛'],
    ['photo', '拍', '摄影师', v('photos') >= 1, '在地标前拍一张照片'],
    ['notice', '告', '消息灵通', v('notices') >= 1, '看一次公告栏'],
    ['chat', '话', '话痨', v('chats') >= 50, `发 50 条消息（${v('chats')} 条）`],
    ['stamps10', '章', '打卡新手', stamps >= 10, `护照集齐 10 枚章（${stamps}/${total}）`],
    ['stamps_all', '全', '常信通', total > 0 && stamps >= total, '护照全部集齐'],
    ['map', '图', '活地图', places.length > 0 && places.every(id => !!p.seen[id]), '去过档案里的每一个地方'],
  ];
  return list.map(([id, mark, name, done, how]) => ({ id, mark, name, done, how }));
}
export interface WonderAccess {
  unlocked: boolean; ticketOwned: boolean;
  stamps: number; stampTotal: number; achievements: number; achievementNeed: number;
  errands: number; errandNeed: number; coins: number; price: number;
}
export const WONDER_TICKET = 'wonders_ticket';
export const WONDER_TICKET_REQUIREMENTS = { achievements: 10, errands: 9, price: 10000 } as const;
