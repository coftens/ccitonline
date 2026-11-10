/** Shared walk-in farm service buildings. Farming owns seed, tool and processing transactions. */
import { CLASS_BY_KEY, type World } from './world';

export type FarmWorksKind = 'forge' | 'seeds' | 'machines' | 'kitchen';
export interface FarmWork {
  id: string; kind: FarmWorksKind; name: string; alias: string;
  x: number; y: number; width: number; depth: number; color: string;
  service: string; details: string[];
  owner: {name:string; role:string; greeting:string};
}
export const FARM_WORKS: FarmWork[] = [
  { id: 'farm_forge', kind: 'forge', name: '农具工坊', alias: '铁匠铺', x: 355, y: 128, width: 18, depth: 12, color: '#a85d42',
    owner:{name:'陈师傅',role:'农具匠人',greeting:'锄头别挑贵的，挑顺手的。落进土里那一下，你自己就知道。'},
    service: '锄头、水壶与采收工具升级', details: ['砖砌锻炉与烟囱', '铁砧、砂轮与淬水桶', '分级农具挂板', '金属件抽屉与维修工作台'] },
  { id: 'farm_seeds', kind: 'seeds', name: '种子与育苗铺', alias: '种子铺', x: 403, y: 128, width: 16, depth: 12, color: '#658448',
    owner:{name:'林师姐',role:'育苗店员',greeting:'番茄在左手第二格，花种在窗台那排。标签是我写的，字丑别笑。'},
    service: '种子、育苗与留种展示', details: ['种子袋分格柜', '采光育苗台与花盆', '称量台、纸袋与播种样本', '水壶和种植记录板'] },
  { id: 'farm_machines', kind: 'machines', name: '农机灌溉店', alias: '农机店', x: 451, y: 128, width: 20, depth: 12, color: '#4a7c88',
    owner:{name:'周技师',role:'农机与灌溉技师',greeting:'地量清楚了再挑喷头，不花冤枉钱。车放在这儿又不会跑。'},
    service: '小型农机、作业附件与喷灌设备', details: ['电动农机展示位', '轮胎、工具与附件架', '软管卷盘和储水箱', '喷头与管路样件'] },
  { id: 'farm_kitchen', kind: 'kitchen', name: '丰收加工坊', alias: '加工铺', x: 499, y: 128, width: 18, depth: 12, color: '#bc8555',
    owner:{name:'许阿姨',role:'料理与加工店主',greeting:'菜收下来别堆着。能磨的磨，能腌的腌，放坏了我看着都心疼。'},
    service: '磨粉、烘焙、果酱与食堂供货', details: ['磨粉机、粮袋与量勺', '小烤箱与面包架', '果酱罐、洗手池与料理桌', '空筐、满筐和供货记录板'] },
];
export const FARM_WORK_BY_ID: Record<string, FarmWork> = Object.fromEntries(FARM_WORKS.map(s => [s.id, s]));
export type FarmBox = [number, number, number, number];
// North of the existing road/sidewalk: no service building takes up the player's farm.
export const FARM_WORK_PATHS: FarmBox[] = [[342, 128, 535, 131]];
export const farmWorkBounds = (s: FarmWork): FarmBox => [s.x - s.width / 2, s.y - s.depth, s.x + s.width / 2, s.y];
const contains = (b: FarmBox, x: number, y: number, pad = 0) => x >= b[0] - pad && x <= b[2] + pad && y >= b[1] - pad && y <= b[3] + pad;

/** Reserve only the services and their access paths; retain all other planting records. */
export function farmWorksClearing(x: number, y: number): boolean {
  // Keep the trees between shops; clear only each footprint, eaves and its own frontage.
  return FARM_WORKS.some(s => contains([s.x-s.width/2-2, s.y-s.depth-4, s.x+s.width/2+2, s.y+3], x, y));
}

/** Walls and display furniture leave a wide central route from each south doorway. */
export function farmWorkSolids(s: FarmWork): FarmBox[] {
  const [l,t,r,b] = farmWorkBounds(s);
  // Device bases in the original pixel-art canvas; shadows and overhanging pipes are not solid.
  const bases: Record<FarmWorksKind, FarmBox[]> = {
    forge:[[41,145,101,174],[43,211,91,224],[229,148,291,174],[236,200,290,222]],
    seeds:[[41,119,95,140],[41,154,95,175],[41,189,95,210],[200,118,256,142],[201,158,259,183],[199,202,244,214]],
    machines:[[40,148,126,233],[265,164,319,194],[261,206,324,224]],
    kitchen:[[41,132,106,176],[41,199,103,225],[229,118,292,142],[229,169,292,191],[229,207,292,230]],
  };
  const ax=s.width*8+24,ay=s.depth*16+64;
  return [
    [l,t,r,t+.5], [l,t,l+.5,b], [r-.5,t,r,b],
    [l,b-.4,s.x-1.8,b+.1], [s.x+1.8,b-.4,r,b+.1],
    [l+.6,t+.5,r-.6,t+4.2],
    [l+.6,t+4.2,l+3.9,b-1], [r-3.9,t+4.2,r-.6,b-1],
    ...bases[s.kind].map(([x0,y0,x1,y1]):FarmBox=>[s.x+(x0-ax)/16,s.y+(y0-ay)/16,s.x+(x1-ax)/16,s.y+(y1-ay)/16]),
  ];
}
export function farmWorkAt(x: number, y: number): FarmWork | undefined {
  return FARM_WORKS.find(s => contains(farmWorkBounds(s), x, y, .6));
}
export function nearFarmWork(x: number, y: number): FarmWork | undefined {
  return FARM_WORKS.find(s => Math.hypot(x-s.x,y-(s.y+.8))<2.7 ||
    (Math.abs(x-s.x)<2.2 && y>s.y-s.depth+3.5 && y<s.y-1));
}

/** Idempotent: both client and server apply this after loading/reloading the base map. */
export function installFarmWorks(world: World) {
  const tile = CLASS_BY_KEY.tile.id, grass = CLASS_BY_KEY.grass.id;
  for (const box of [...FARM_WORK_PATHS, ...FARM_WORKS.map(farmWorkBounds)]) {
    for (let gy=Math.floor(box[1]/world.cell); gy<Math.ceil(box[3]/world.cell); gy++) {
      for (let gx=Math.floor(box[0]/world.cell); gx<Math.ceil(box[2]/world.cell); gx++) {
        if (gx<0 || gy<0 || gx>=world.cols || gy>=world.rows) continue;
        const index=gy*world.cols+gx;
        if (world.grid[index]===grass) world.grid[index]=tile;
      }
    }
  }
  for (const s of FARM_WORKS) {
    const label={ id:s.id,name:s.name,category:'shop',kind:'building',x:s.x,y:s.y,snapped:false,aliases:[s.alias],contains:s.details };
    const existing=world.meta.labels.find(l=>l.id===s.id);
    if(existing) Object.assign(existing,label); else world.meta.labels.push(label);
    for (const b of farmWorkSolids(s)) world.blockRect(...b);
  }
}

export const FARM_HOE_GRADES = [
  { name:'普通锄头', w:1, h:1 }, { name:'铜制锄头', w:1, h:3 }, { name:'钢制锄头', w:1, h:5 },
  { name:'金制锄头', w:3, h:3 }, { name:'铱制锄头', w:3, h:6 },
] as const;
