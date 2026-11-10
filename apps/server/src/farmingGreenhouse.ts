/** Lossless, transactional relocation from the former outdoor shelter into a separate room. */
import type { DatabaseSync } from 'node:sqlite';
import { FARM_GREENHOUSE,farmGreenhouseCell,farmGreenhouseDeviceCell,farmTreeClearanceCells } from '@cziu/shared';
type Cell={c:number;r:number};
const key=(c:number,r:number)=>`${c},${r}`;
export function relocateGreenhouse(db:DatabaseSync,owner:number){
  const tables=['farm_plots','farm_devices','farm_facilities'] as const;
  const occupied=new Set<string>(),sources=new Map<string,Cell&{plot:boolean;device:boolean}>();
  for(const table of ['farm_pots','farm_tea_bushes','farm_giant_cells','farm_decorations','farm_flooring'])if(db.prepare("select 1 from sqlite_master where type='table' and name=?").get(table))for(const p of db.prepare(`select c,r from ${table} where owner=? and c is not null${table==='farm_pots'?" and location_kind='farm'":""}`).all(owner) as Cell[]){
    if(p.c>=FARM_GREENHOUSE.c&&p.c<FARM_GREENHOUSE.c+FARM_GREENHOUSE.cols&&p.r>=FARM_GREENHOUSE.r&&p.r<FARM_GREENHOUSE.r+FARM_GREENHOUSE.rows)throw Error('旧温室位置仍有茶丛、花盆或巨型作物，原有内容保持原状');
    if(farmGreenhouseDeviceCell(p.c,p.r))occupied.add(key(p.c,p.r));
  }
  if(db.prepare("select 1 from sqlite_master where type='table' and name='farm_trees'").get())for(const tree of db.prepare('select c,r from farm_trees where owner=?').all(owner) as Cell[]){
    if(tree.c>=FARM_GREENHOUSE.c-1&&tree.c<=FARM_GREENHOUSE.c+FARM_GREENHOUSE.cols&&tree.r>=FARM_GREENHOUSE.r-1&&tree.r<=FARM_GREENHOUSE.r+FARM_GREENHOUSE.rows)throw Error('温室建筑位置附近有果树，请先收果并移回树苗');
    for(const [c,r]of farmTreeClearanceCells(tree.c,tree.r))if(farmGreenhouseDeviceCell(c,r))occupied.add(key(c,r));
  }
  for(const table of tables){
    for(const cell of db.prepare(`select c,r from ${table} where owner=?`).all(owner) as Cell[]){
      if(farmGreenhouseDeviceCell(cell.c,cell.r))occupied.add(key(cell.c,cell.r));
      if(cell.c>=FARM_GREENHOUSE.c&&cell.c<FARM_GREENHOUSE.c+FARM_GREENHOUSE.cols&&cell.r>=FARM_GREENHOUSE.r&&cell.r<FARM_GREENHOUSE.r+FARM_GREENHOUSE.rows){
        const id=key(cell.c,cell.r),current=sources.get(id)??{...cell,plot:false,device:false};
        if(table==='farm_plots')current.plot=true;else current.device=true;sources.set(id,current);
      }
    }
  }
  const soil:Cell[]=[],wood:Cell[]=[];
  for(let r=0;r<=9;r++)for(let c=100;c<=111;c++)soil.push({c,r});
  for(let r=-1;r<=10;r++)for(let c=99;c<=112;c++)if(!farmGreenhouseCell(c,r))wood.push({c,r});
  const moves:{from:Cell;to:Cell}[]=[];
  // Occupied crop/soil coordinates retain their 6x6 relative arrangement whenever it is available.
  for(const from of [...sources.values()].sort((a,b)=>Number(a.device&&!a.plot)-Number(b.device&&!b.plot)||a.r-b.r||a.c-b.c)){
    const preferred={c:100+from.c-FARM_GREENHOUSE.c,r:from.r-FARM_GREENHOUSE.r};
    const choices=from.device&&!from.plot?[...wood,...soil]:[preferred,...soil];
    const to=choices.find(p=>!occupied.has(key(p.c,p.r)));if(!to)throw Error('温室内部空间不足，原有田地和设备保持原状');
    occupied.add(key(to.c,to.r));moves.push({from,to});
  }
  for(const {from,to} of moves){
    for(const table of tables)db.prepare(`update ${table} set c=?,r=? where owner=? and c=? and r=?`).run(to.c,to.r,owner,from.c,from.r);
    // Theft receipts follow the crop cycle so visiting after relocation cannot renew its allowance.
    const typed=(db.prepare('pragma table_info(farm_steals)').all() as {name:string}[]).some(c=>c.name==='target_kind');
    db.prepare(`update farm_steals set c=?,r=? where owner=? and c=? and r=?${typed?" and target_kind='plot'":''}`).run(to.c,to.r,owner,from.c,from.r);
  }
  db.prepare('delete from farm_debris where owner=? and c>=? and c<? and r>=? and r<?')
    .run(owner,FARM_GREENHOUSE.c,FARM_GREENHOUSE.c+FARM_GREENHOUSE.cols,FARM_GREENHOUSE.r,FARM_GREENHOUSE.r+FARM_GREENHOUSE.rows);
}
