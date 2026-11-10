/** Summer newcomer: a real claimed/tutorial harvest supports first supply beside an untouched daily order. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { FARM_EPOCH, FARM_SEASON_DAYS, FARM_DAY_MS, FARM_AREA, FARM_DELIVERY_POINTS, farmCellCenter, farmCalendar, type FarmMsg } from '@cziu/shared';
import { Store } from '../src/store';
import { Game, type Pos } from '../src/game';
import { Farming } from '../src/farming';
const out=resolve('output/first-supply-active-order',randomUUID());mkdirSync(out,{recursive:true});
const store=new Store(join(out,'test.db')),db=store.db,game=new Game(db,JSON.parse(readFileSync(resolve('apps/client/public/campus/campus.json'),'utf8')),join(out,'photos'));
let now=FARM_EPOCH+FARM_SEASON_DAYS*FARM_DAY_MS+60000;
const farm=new Farming(db,game,()=>now),registered=store.register('first_'+randomUUID().slice(0,8),randomUUID(),'夏季首次备菜','');assert(typeof registered!=='string');
const acct=registered.account.id,gate={...FARM_AREA.gate,b:null},counter={...FARM_DELIVERY_POINTS[0],b:null};
const act=(fields:Record<string,unknown>,pos:Pos=counter,owner:number|null=null)=>{now+=800;const r=farm.handle(acct,{t:'farm',rid:randomUUID(),...fields} as FarmMsg,pos,owner);assert(r.changed,r.toast);return r;};
try{
 assert.equal(farmCalendar(now).season,'summer');act({op:'claim'},gate);
 const offer=farm.orders(acct).offers.find(o=>o.tpl==='greens')!;assert(offer);assert((offer.input.crop_tomato??0)>0);act({op:'order-accept',id:offer.id},gate);
 const tutorial=farm.view(acct,acct).plots.find(p=>p.tutorial)!;assert(tutorial);const p={...farmCellCenter(tutorial.c,tutorial.r),b:null};
 act({op:'act',tool:'water',c:tutorial.c,r:tutorial.r,dir:0},p,acct);now+=46000;farm.view(acct,acct);act({op:'act',tool:'harvest',c:tutorial.c,r:tutorial.r,dir:0},p,acct);
 assert.equal(game.count(acct,'crop_cabbage'),6);const active=structuredClone(farm.orders(acct).active),wallet=game.state(acct)!,daily=game.dailyCompleted(acct,now);
 act({op:'first-supply-deliver'});assert.equal(game.count(acct,'crop_cabbage'),2);assert.deepEqual(farm.orders(acct).active,active);
 act({op:'first-supply-mix'});assert.equal(game.count(acct,'crop_cabbage'),0);assert.equal(game.count(acct,'farm_salad'),1);assert.deepEqual(farm.orders(acct).active,active);assert.equal(game.state(acct)!.coins,wallet.coins);assert.equal(game.dailyCompleted(acct,now),daily);assert(farm.orders(acct).firstSupply?.mealMade);
 writeFileSync(join(out,'report.json'),JSON.stringify({passed:true,season:'summer',active,final:{cabbage:game.count(acct,'crop_cabbage'),salad:game.count(acct,'farm_salad'),coins:game.state(acct)!.coins,daily},limit:'Production handlers and natural tutorial growth under controlled time; not browser elapsed time.'},null,2));console.log('PASS: summer active tomato order unchanged; natural tutorial 6 cabbage -> first supply 4 -> tasting 2; quota and coins unchanged');
}finally{db.close();}
