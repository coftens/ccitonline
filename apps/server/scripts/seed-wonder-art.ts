import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {Interiors} from '@cziu/shared';
import {NODES,PRE,findRoom,type Spot} from '../src/wonders-script';
const INITIAL_SEALS=['canteen1:0:米面库','library:0:储藏间@484.6,426.4','admin:3:档案室'],DECOR_START=['d_board'];
const [file,user,mode]=process.argv.slice(2);
if(!file.includes('wonders-stage-20261108')||!user.startsWith('art_'))throw new Error('Isolated test account/database required');
const db=new DatabaseSync(file),account=db.prepare('select id from accounts where user=?').get(user);if(!account)throw new Error('Account missing');
const targets:Record<string,string>={mirror:'n_ch7',cold:'n_cold',archive:'n_404',classroom:'n_chalk',workshop:'n_assemble',gallery:'n_eyes',club:'n_roster',ending:'n_final'};
const index=NODES.findIndex(n=>n.id===(targets[mode]??mode));if(index<0)throw new Error('Unknown node '+mode);
const state={done:[] as string[],items:[] as string[],shown:[...DECOR_START],seals:[...INITIAL_SEALS],open:[] as string[],mood:{dark:.9,view:8,music:'drone'},ch:0,check:null as Spot|null,fp:[] as string[],rules:false,chaser:null};
for(const n of NODES.slice(0,index)){
 state.done.push(n.id);const fx=n.fx;if(!fx)continue;
 state.items=[...new Set([...state.items.filter(i=>!fx.take?.includes(i)),...(fx.give??[])])];
 state.shown=[...new Set([...state.shown.filter(i=>!fx.hide?.includes(i)),...(fx.show??[])])];
 state.seals=[...state.seals.filter(i=>!fx.unseal?.includes(i)),...(fx.seal??[])];state.open=[...new Set([...state.open,...(fx.open??[])])];state.fp=[...new Set([...state.fp,...(fx.fp??[])])];
 if(fx.chapter!==undefined)state.ch=fx.chapter;if(fx.mood)state.mood={...state.mood,...fx.mood};
}
const ints=new Interiors(JSON.parse(readFileSync('apps/client/public/campus/interiors.json','utf8'))),spot=NODES[index].at!;
if(!spot)throw new Error('Node needs at');const b=ints.get(spot.b)!.at(spot.f),fl=b.floor(spot.f),room=spot.room?findRoom(b.plan.rooms,spot.f,spot.room):null;
const item=spot.item?fl.items.filter(i=>i.t===spot.item&&b.regionIdAt(i.x,i.y)===room!.id)[spot.n??0]:null;
const x=item?.x??room?.x??spot.x!,y=item?.y??room?.y??spot.y!;
const p=fl.nearestFree(x,y,.35,4);if(!p)throw new Error('No spawn');state.check={b:spot.b,f:spot.f,...p};
db.prepare("update accounts set role='student' where id=?").run(account.id);
db.prepare('insert or replace into wonder_pre values (?,?)').run(account.id,JSON.stringify(PRE.map(p=>p.id)));
db.prepare('insert or replace into wonder_saves values (?,?,0)').run(account.id,JSON.stringify(state));db.close();
console.log(JSON.stringify({user,mode,node:NODES[index].id,check:state.check,ch:state.ch}));
