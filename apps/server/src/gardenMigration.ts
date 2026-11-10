import type { DatabaseSync } from 'node:sqlite';
import { farmCellSpace } from '@cziu/shared';

const preserved = ['owner','id','c','r','plant_id','crop','cycle','planted_at','watered_at','ready_at','growth_ms','growth_target_ms','growth_at','moist_until','withered_at','harvest_count','stolen','fertilizer','sim_at','retained_water','seed_source','revision'] as const;
const create = `create table farm_pots_v2(
 owner integer not null,id text primary key,location_kind text not null default 'farm',farm_space text default 'field',c integer,r integer,
 dorm_b text,dorm_f integer,dorm_room integer,dorm_anchor text,
 plant_id text,crop text,cycle text not null default '',planted_at integer not null default 0,watered_at integer not null default 0,
 ready_at integer not null default 0,growth_ms real not null default 0,growth_target_ms real not null default 0,growth_at integer not null default 0,
 moist_until integer not null default 0,withered_at integer not null default 0,harvest_count integer not null default 0,stolen integer not null default 0,
 fertilizer text,sim_at integer not null,retained_water integer not null default 0,seed_source text,revision integer not null default 0,
 check((location_kind='farm' and farm_space is not null and farm_space in ('field','greenhouse') and typeof(c)='integer' and typeof(r)='integer' and dorm_b is null and dorm_f is null and dorm_room is null and dorm_anchor is null)
 or (location_kind='dorm' and farm_space is null and c is null and r is null and typeof(dorm_b)='text' and length(dorm_b)>0 and typeof(dorm_f)='integer' and dorm_f>=0 and typeof(dorm_room)='integer' and dorm_room>=0 and dorm_anchor is not null and dorm_anchor in ('desk-a','desk-b')))
)`;
const constraints = `
create unique index if not exists garden_pot_farm_address on farm_pots(owner,farm_space,c,r) where location_kind='farm';
create unique index if not exists garden_pot_dorm_address on farm_pots(owner,dorm_b,dorm_f,dorm_room,dorm_anchor) where location_kind='dorm';
create trigger if not exists garden_pot_binding_insert before insert on farm_pots when new.location_kind='dorm' begin
 select case when not exists(select 1 from garden_dorm_bindings where owner=new.owner and b=new.dorm_b and f=new.dorm_f and room=new.dorm_room) then raise(abort,'Garden pot binding mismatch') end;end;
create trigger if not exists garden_pot_binding_update before update of location_kind,owner,dorm_b,dorm_f,dorm_room,dorm_anchor on farm_pots when new.location_kind='dorm' begin
 select case when not exists(select 1 from garden_dorm_bindings where owner=new.owner and b=new.dorm_b and f=new.dorm_f and room=new.dorm_room) then raise(abort,'Garden pot binding mismatch') end;end;
create trigger if not exists garden_binding_update before update of owner,b,f,room on garden_dorm_bindings when exists(select 1 from farm_pots where owner=old.owner and location_kind='dorm') begin select raise(abort,'Move dorm pots before changing binding');end;
create trigger if not exists garden_binding_delete before delete on garden_dorm_bindings when exists(select 1 from farm_pots where owner=old.owner and location_kind='dorm') begin select raise(abort,'Move dorm pots before deleting binding');end;
create trigger if not exists garden_tea_host_insert before insert on farm_tea_bushes when new.pot_id is not null begin
 select case when not exists(select 1 from farm_pots where owner=new.owner and id=new.pot_id) then raise(abort,'Tea host missing') end;end;
create trigger if not exists garden_tea_host_update before update of owner,pot_id on farm_tea_bushes when new.pot_id is not null begin
 select case when not exists(select 1 from farm_pots where owner=new.owner and id=new.pot_id) then raise(abort,'Tea host missing') end;end;
create trigger if not exists garden_pot_host_delete before delete on farm_pots when exists(select 1 from farm_tea_bushes where pot_id=old.id) begin select raise(abort,'Remove tea before removing its pot');end;
create trigger if not exists garden_pot_host_update before update of owner,id on farm_pots when exists(select 1 from farm_tea_bushes where pot_id=old.id) and (new.owner<>old.owner or new.id<>old.id) begin select raise(abort,'Tea host identity is immutable');end;
`;
/** One transaction; no simulation, inventory operation, guessed address, or orphan cleanup occurs here. */
export function migrateGardenPotLocations(db: DatabaseSync): void {
 const columns = (db.prepare('pragma table_info(farm_pots)').all() as { name: string }[]).map(c => c.name);
 db.exec('savepoint garden_pot_migration');
 try {
  db.exec(`create table if not exists garden_dorm_bindings(owner integer primary key,b text not null,f integer not null,room integer not null,revision integer not null default 1);
   create table if not exists garden_schema(name text primary key,version integer not null);`);
  if (!columns.includes('location_kind')) {
   if (columns.some(c => !(preserved as readonly string[]).includes(c)) || preserved.some(c => !columns.includes(c))) throw Error('Unknown legacy pot columns; migration stopped without data loss');
   const tables=db.prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%'").all() as {name:string}[];
   for(const table of tables){const quoted=table.name.replaceAll('"','""'),keys=db.prepare(`pragma foreign_key_list("${quoted}")`).all() as {table:string}[];
    if(keys.some(key=>key.table.toLowerCase()==='farm_pots'))throw Error('External pot foreign key requires an explicit migration; original tables preserved');
   }
   const rows = db.prepare('select * from farm_pots order by id').all() as Record<string, any>[];
   const dependents = db.prepare("select type,name,sql from sqlite_master where sql is not null and ((tbl_name='farm_pots' and type='index') or (type='trigger' and (tbl_name='farm_pots' or instr(lower(sql),'farm_pots')>0)))").all() as { type: string; name: string; sql: string }[];
   const keys = new Set<string>(), ids = new Set<string>();
   for (const row of rows) {
    const space = farmCellSpace(row.c,row.r), key = `${row.owner}:${space}:${row.c}:${row.r}`;
    if (typeof row.id!=='string' || !row.id || !Number.isSafeInteger(row.owner) || row.owner<=0 || !Number.isInteger(row.c) || !Number.isInteger(row.r) || !space || keys.has(key) || ids.has(row.id)) throw Error('Invalid or duplicate legacy pot location; migration stopped');
    keys.add(key); ids.add(row.id);
   }
   if (db.prepare('select 1 from farm_tea_bushes t left join farm_pots p on p.id=t.pot_id and p.owner=t.owner where t.pot_id is not null and p.id is null limit 1').get()) throw Error('Orphan legacy tea; migration stopped without deleting it');
   db.exec(create);
   const insert = db.prepare(`insert into farm_pots_v2(${preserved.join(',')},location_kind,farm_space) values(${preserved.map(()=>'?').join(',')},'farm',?)`);
   for (const row of rows) insert.run(...preserved.map(c=>row[c]),farmCellSpace(row.c,row.r)!);
   const copied = db.prepare(`select ${preserved.join(',')} from farm_pots_v2 order by id`).all() as Record<string,unknown>[];
   if (rows.length !== copied.length || rows.some((row,i)=>preserved.some(c=>row[c]!==copied[i][c]))) throw Error('Pot migration changed original contents');
   for (const dependency of dependents) if(dependency.type==='trigger') db.exec(`drop trigger "${dependency.name.replaceAll('"','""')}"`);
   db.exec('drop table farm_pots; alter table farm_pots_v2 rename to farm_pots');
   for (const dependency of dependents) db.exec(dependency.sql);
  }
  db.exec(constraints);
  db.prepare("insert into garden_schema(name,version) values('pot-locations',1) on conflict(name) do update set version=excluded.version").run();
  db.exec('release garden_pot_migration');
 } catch (error) { db.exec('rollback to garden_pot_migration; release garden_pot_migration'); throw error; }
}
