const {readFileSync,writeFileSync}=require('node:fs');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');
const folder=resolve(__dirname,'../../output/g05-fruit-live-20261109');
const read=name=>JSON.parse(readFileSync(folder+'/'+name+'.json','utf8'));
const before=read('before-moves'),inside=read('after-outbound-attempt'),after=read('after-roundtrip'),final=read('after-cancel-and-account');
const checks=[],check=(name,test)=>{assert(test,name);checks.push({name,passed:true});};
const baseline=before.trees[0];
for(const [label,data,c,r,revision]of [['greenhouse',inside,98,8,2],['field return',after,68,47,3],['cancel and account switch',final,68,47,3]]){
 check(label+': exactly one original tree',data.trees.length===1&&data.trees[0].id===baseline.id);
 const tree=data.trees[0];check(label+': expected position and revision',tree.c===c&&tree.r===r&&tree.revision===revision);
 check(label+': exact mature timestamp growth and three fruits',tree.mature_at===baseline.mature_at&&tree.growth_ms===baseline.growth_ms&&tree.fruit_count===3&&tree.fruit_progress_ms===0);
 check(label+': exact inventory and money conservation',JSON.stringify(data.account.bag)===JSON.stringify(before.account.bag)&&data.account.coins===before.account.coins);
}
check('account reload cleared all pending server move intents',final.pendingIntents.length===0);
writeFileSync(folder+'/conservation-check.json',JSON.stringify({passed:true,checks},null,2));console.log({passed:true,count:checks.length});
