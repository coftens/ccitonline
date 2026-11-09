import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Interiors, isStudentDorm, type DormRoomRequest } from '@cziu/shared';
import { DormRooms, DormRoomError } from '../src/dormRooms';

const db = new DatabaseSync(':memory:');
db.exec("create table accounts(id integer primary key,name text,role text); insert into accounts values(1,'同学甲','student'),(2,'同学乙','student'),(3,'游客账号','guest')");
const interiors = new Interiors(JSON.parse(readFileSync(new URL('../../client/public/campus/interiors.json', import.meta.url), 'utf8')));
let now = 1794000000000, passed = 0;
const service = new DormRooms(db, interiors, () => now);
const floor = interiors.get('dorm_11')!.at(0), room = floor.plan.rooms.find(r => isStudentDorm('dorm_11', 0, r))!;
const at = floor.floor(0).nearestFree(room.x, room.y, .3)!;
const pos = { b: 'dorm_11', f: 0, ...at }, body: DormRoomRequest = { t: 'dorm-number', request: 'test', b: 'dorm_11', f: 0, room: room.id, number: '305', revision: 0 };
const check = (name: string, fn: () => void) => { fn(); passed++; console.log('PASS '+name); };
try {
  check('all 2334 numeric student rooms start unnumbered; service rooms stay excluded', () => {
    let n = 0;
    for (const [b, p] of interiors.buildings) for (let f=0;f<p.floors;f++) for (const r of p.at(f).plan.rooms) if (isStudentDorm(b,f,r)) n++;
    assert.equal(n,2334);assert.deepEqual(service.list('dorm_11',0),[]);
    const named=floor.plan.rooms.find(r=>r.f[0][1]==='值班室宿舍')!;assert(named);assert(!isStudentDorm('dorm_11',0,named));
  });
  check('guest and unverified accounts cannot write',()=>{
    for(const acct of [null,3,999])assert.throws(()=>service.save(acct,pos,body),DormRoomError);
  });
  check('only exactly three ASCII digits accepted',()=>{
    for(const number of ['', '12', '1234','1a3','１２３',' 123','12\n','<1>'])assert.throws(()=>service.save(1,pos,{...body,number}),DormRoomError);
  });
  check('server verifies building, floor, room and current position',()=>{
    for(const changed of [{b:null},{b:'dorm_10'},{f:1},{x:0,y:0},{x:NaN}])assert.throws(()=>service.save(1,{...pos,...changed},body),DormRoomError);
    for(const changed of [{room:9999},{f:-1},{f:99},{f:.5},{b:'library'},{revision:-1}])assert.throws(()=>service.save(1,pos,{...body,...changed}),DormRoomError);
    const named=floor.plan.rooms.find(r=>r.f[0][1]==='值班室宿舍')!;assert.throws(()=>service.save(1,{...pos,x:named.x,y:named.y},{...body,room:named.id}),DormRoomError);
  });
  check('verified player creates a number; another can correct it',()=>{
    const first=service.save(1,pos,body);assert.equal(first.number,'305');assert.equal(first.editor,'同学甲');assert.equal(first.revision,1);
    assert.throws(()=>service.save(2,pos,{...body,number:'306'}),DormRoomError);
    const next=service.save(2,pos,{...body,number:'306',revision:1});assert.equal(next.revision,2);assert.equal(next.editor,'同学乙');
    assert.equal(service.save(2,pos,{...body,number:'306',revision:2}).revision,2);
  });
  check('leading zeroes survive persistence; edits never change geometry or authored names',()=>{
    const name=room.f[0][1];service.save(1,pos,{...body,number:'007',revision:2});
    const reloaded=new DormRooms(db,interiors,()=>now);assert.equal(reloaded.list('dorm_11',0)[0].number,'007');assert.equal(room.f[0][1],name);
    assert.equal(db.prepare('select count(*) n from dorm_room_number_history').get()?.n,3);
  });
  check('same room IDs on another floor stay independent',()=>{
    assert.deepEqual(service.list('dorm_11',1),[]);assert.deepEqual(service.list('dorm_10',0),[]);
  });
  check('revoked certification and rate limits are enforced',()=>{
    db.prepare("update accounts set role='guest' where id=2").run();assert.throws(()=>service.save(2,pos,{...body,number:'308',revision:3}),DormRoomError);
    let revision=3;for(let i=0;i<10;i++){service.save(1,pos,{...body,number:String(400+i),revision});revision++;}
    assert.throws(()=>service.save(1,pos,{...body,number:'500',revision}),DormRoomError);
    now+=61000;assert.equal(service.save(1,pos,{...body,number:'000',revision}).number,'000');
  });
  console.log(`${passed} dorm numbering groups passed`);
} finally { db.close(); }
