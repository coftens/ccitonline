const {DatabaseSync}=require('node:sqlite');
const {resolve}=require('node:path');
const {writeFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const folder=resolve(__dirname,'../../output/g05-fruit-live-20261109'),db=new DatabaseSync(folder+'/preview.db');
db.exec('pragma busy_timeout=5000');
const accounts=db.prepare("select id,user,bag,coins from accounts where user like 'fruitmoveqa_%'").all();
assert.equal(accounts.length,1);const a=accounts[0];assert(/^fruitmoveqa_\d+$/.test(a.user));
const mode=process.argv[2]??'inspect';
if(mode==='inspect'){
 for(const name of ['farm_trees','farm_accounts'])console.log(db.prepare("select sql from sqlite_master where name=?").get(name));
 console.log({account:a,trees:db.prepare('select * from farm_trees where owner=?').all(a.id)});
}else if(mode==='prepare'){
 db.prepare('update accounts set coins=1000 where id=?').run(a.id);
 db.prepare('update farm_accounts set xp=1000,greenhouse_owned=1,greenhouse_version=1,revision=revision+1 where acct=?').run(a.id);
 db.prepare('delete from farm_debris where owner=? and c between 60 and 70 and r between 44 and 49').run(a.id);
 writeFileSync(folder+'/qualification-fixture.json',JSON.stringify({account:{id:a.id,user:a.user},coins:1000,xp:1000,greenhouse:true,cleared:{c:[60,70],r:[44,49]},beforeBag:JSON.parse(a.bag),note:'Qualification and money fixture only; sapling acquisition, planting and all moves use real UI.'},null,2));
 console.log({account:a.id,qualificationPrepared:true});
}else if(mode==='age'){
 const trees=db.prepare('select * from farm_trees where owner=?').all(a.id);assert.equal(trees.length,1);assert.equal(trees[0].kind,'apple');
 db.prepare('update farm_trees set growth_ms=21600000,mature_at=?,last_at=?,fruit_count=3,fruit_progress_ms=0 where owner=? and id=?').run(Date.now()-60*86400000,Date.now(),a.id,trees[0].id);
 writeFileSync(folder+'/age-fixture.json',JSON.stringify({account:a.id,before:trees,after:db.prepare('select * from farm_trees where owner=?').all(a.id),note:'Actually UI-planted apple aged60days and prepared3fruit; no natural waiting, no inventory fruit grant.'},null,2));
 console.log({account:a.id,agedTrees:1,fruit:3});
}else if(mode==='snapshot'){
 const result={account:{id:a.id,user:a.user,coins:a.coins,bag:JSON.parse(a.bag)},trees:db.prepare('select * from farm_trees where owner=?').all(a.id),pendingIntents:db.prepare('select owner,id,expires_at from farm_tree_move_intents').all()};
 writeFileSync(folder+'/'+(process.argv[3]??'snapshot')+'.json',JSON.stringify(result,null,2));console.log(result);
}else throw Error('unknown fixture mode');
db.close();
