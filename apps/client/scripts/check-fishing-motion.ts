import assert from 'node:assert/strict';
import type { FishingSession } from '@cziu/shared';
import { FishingMotion } from '../src/ui/fishingMotion';

const session: FishingSession = { id:'local-test',phase:'fighting',castAt:0,biteAt:0,expiresAt:0,x:440,y:462,waterX:440,waterY:464,
  progress:.3,tension:.5,fishPower:.18,reeling:false,fightingAt:10_000,fightEndsAt:60_000,sampleAt:10_000,inputSeq:0,difficulty:.85 };
let passed=0;
const test=(name:string,fn:()=>void)=>{fn();passed++;console.log('PASS '+name);};
test('button press and release change displayed direction before a network reply',()=>{
  const m=new FishingMotion();m.receive(session,0);m.setReeling(true,1,0);const held=m.sample(30)!;
  assert(held.progress>session.progress&&held.tension>session.tension);assert.equal(session.progress,.3);
  m.setReeling(false,2,30);const released=m.sample(60)!;assert(released.progress<held.progress&&released.tension<held.tension);
});
test('late hold acknowledgements cannot undo a more recent release',()=>{
  const m=new FishingMotion();m.receive(session,0);m.setReeling(true,1,0);m.sample(120);m.setReeling(false,2,120);
  m.receive({...session,reeling:true,inputSeq:1,sampleAt:10_100},150);const a=m.sample(150)!,b=m.sample(180)!;
  assert.equal(b.reeling,false);assert(b.progress<a.progress&&b.tension<a.tension);
  m.receive({...session,reeling:false,inputSeq:2,sampleAt:10_200},220);assert.equal(m.sample(240)!.reeling,false);
});
test('prediction stops after a bounded outage and never displays a confirmed catch or snap',()=>{
  const m=new FishingMotion();m.receive({...session,progress:.98,tension:.98},0);m.setReeling(true,1,0);
  assert(m.sample(400)!.progress<1);assert(m.sample(400)!.tension<1);
  const at=m.sample(1000)!;assert.deepEqual(m.sample(5000),at);
});
test('authoritative completion and a new cast clear prior prediction and inputs',()=>{
  const m=new FishingMotion();m.receive(session,0);m.setReeling(true,1,0);m.receive(null,80);assert.equal(m.sample(90),null);
  m.receive({...session,id:'next',phase:'waiting'},100);assert.equal(m.sample(1000)!.reeling,false);assert.equal(m.sample(1000)!.progress,.3);
});
test('legacy messages remain readable without invented progress',()=>{
  const m=new FishingMotion();m.receive({...session,sampleAt:undefined,difficulty:undefined,inputSeq:undefined},0);m.setReeling(true,1,0);
  assert.equal(m.sample(400)!.progress,.3);assert.equal(m.sample(400)!.reeling,true);
});
console.log(`${passed} fishing display groups passed`);
