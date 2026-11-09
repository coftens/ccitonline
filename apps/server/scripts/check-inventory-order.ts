import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CampusMeta } from '@cziu/shared';
import { Store } from '../src/store';
import { Game } from '../src/game';

const dir=mkdtempSync(join(tmpdir(),'cziu-inventory-order-')),file=join(dir,'test.db'),photos=join(dir,'photos');
const meta=JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json',import.meta.url),'utf8')) as CampusMeta;
let store=new Store(file),game=new Game(store.db,meta,photos),groups=0;
const check=(name:string,run:()=>void)=>{run();groups++;console.log(`PASS ${name}`);};
const asset=(id:number)=>store.db.prepare('select bag,found,coins,hunger,rep,quest_total from accounts where id=?').get(id);
try{
  const first=store.register('order_db_a',randomUUID(),'排列甲',''),second=store.register('order_db_b',randomUUID(),'排列乙','');
  if(typeof first==='string'||typeof second==='string')throw Error('Test registration failed');
  const a=first.account.id,b=second.account.id;
  game.give(a,'seed_cabbage',4);game.give(a,'farm_bread',2);
  check('new schema defaults to an empty account-specific order',()=>{assert.deepEqual(game.inventoryOrder(a),[]);assert.deepEqual(game.state(a)!.inventoryOrder,[]);});
  const order=['farm_tool_hoe',null,'seed_cabbage',null,'farm_tool_water','farm_bread',null,'farm_tool_harvest','seed_tomato'];
  check('empty slots are retained and repeated items become null without moving later slots or changing inventory',()=>{
    const before=asset(a),submitted=['farm_tool_hoe',null,'seed_cabbage','farm_tool_hoe','farm_tool_water','farm_bread','seed_cabbage','farm_tool_harvest','seed_tomato'];
    assert.equal(game.setInventoryOrder(a,submitted),null);assert.deepEqual(game.inventoryOrder(a),order);assert.deepEqual(asset(a),before);assert.deepEqual(game.inventoryOrder(b),[]);
  });
  check('empty stock retains its slot and replenishment returns to the same saved location',()=>{
    game.take(a,'seed_cabbage',4);assert.equal(game.count(a,'seed_cabbage'),0);assert.deepEqual(game.inventoryOrder(a),order);
    game.give(a,'seed_cabbage',3);assert.deepEqual(game.state(a)!.inventoryOrder,order);assert.equal(game.count(a,'seed_cabbage'),3);
  });
  check('malformed arrays, unknown identifiers, prototype keys and oversized lists are rejected atomically',()=>{
    const before=asset(a);for(const input of [null,{},'seed_cabbage',[1],['__proto__'],['constructor'],['seed_cabbage',{}],['not_an_item'],Array(257).fill(null)]){
      assert(game.setInventoryOrder(a,input));assert.deepEqual(game.inventoryOrder(a),order);assert.deepEqual(asset(a),before);
    }
    assert(game.setInventoryOrder(999999,order));assert.equal(game.setInventoryOrder(a,Array(256).fill('seed_cabbage')),null);assert.deepEqual(game.inventoryOrder(a),['seed_cabbage',...Array(255).fill(null)]);assert.deepEqual(asset(a),before);
    assert.equal(game.setInventoryOrder(a,[null,null]),null);assert.deepEqual(game.inventoryOrder(a),[null,null]);assert.deepEqual(asset(a),before);
    assert.equal(game.setInventoryOrder(a,order),null);
  });
  check('order survives a real database reopening and clearing the layout still leaves assets untouched',()=>{
    const before=asset(a);store.db.close();store=new Store(file);game=new Game(store.db,meta,photos);assert.deepEqual(game.state(a)!.inventoryOrder,order);assert.deepEqual(asset(a),before);
    assert.equal(game.setInventoryOrder(a,[]),null);assert.deepEqual(game.inventoryOrder(a),[]);assert.deepEqual(asset(a),before);
  });
  console.log(`${groups} inventory ordering DB groups passed`);
}finally{store.db.close();for(const n of ['test.db','test.db-shm','test.db-wal']){const p=join(dir,n);if(existsSync(p))unlinkSync(p);}if(existsSync(photos))rmdirSync(photos);rmdirSync(dir);}
