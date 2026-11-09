import assert from 'node:assert/strict';
import {farmPopupPlacement,type FarmPopupAnchor,type FarmPopupRect} from '../apps/client/src/ui/FarmPopupPlacement';

const checks:{name:string;passed:boolean}[]=[];
function check(name:string,run:()=>void){run();checks.push({name,passed:true});}
function verify(anchor:FarmPopupAnchor,width:number,height:number,safe:FarmPopupRect){
  const p=farmPopupPlacement(anchor,width,height,safe);assert.ok(p,'must retain an accessible management panel');
  const b={left:p.left,top:p.top,right:p.left+width,bottom:p.top+Math.min(height,p.maxHeight)},t=anchor.bounds!;
  assert.ok(b.left>=safe.left&&b.right<=safe.right&&b.top>=safe.top&&b.bottom<=safe.bottom,'viewport and hotbar remain clear');
  assert.ok(b.bottom<=t.top-7||b.top>=t.bottom+7||b.right<=t.left-7||b.left>=t.right+7,'entire canopy and product remain clear');
  return p;
}
for(const [width,height]of [[1440,900],[390,844],[320,740]])for(const scale of [1,2,3]){
  check(`${width}px viewport with ${scale}x mature tree`,()=>{
    const x=width/2,y=height/2+80;
    verify({x,y,bounds:{left:x-24*scale,right:x+26*scale,top:y-96*scale,bottom:y+8*scale}},280,314,{left:8,right:width-8,top:64,bottom:height-80});
  });
}
check('desktop chooses the side for a tall tree without shortening controls',()=>{
  const p=verify({x:720,y:600,bounds:{left:660,right:780,top:200,bottom:608}},280,314,{left:8,right:1432,top:64,bottom:820});
  assert.ok(p.side==='right'||p.side==='left');assert.ok(p.maxHeight>=314);
});
check('narrow screen scrolls in a clear region when neither full height fits',()=>{
  const p=verify({x:160,y:440,bounds:{left:112,right:208,top:240,bottom:448}},280,314,{left:8,right:312,top:64,bottom:660});
  assert.ok(p.maxHeight<314&&p.maxHeight>=96);
});
check('target at the top can use space below',()=>{
  const p=verify({x:160,y:200,bounds:{left:100,right:220,top:-60,bottom:208}},280,190,{left:8,right:312,top:64,bottom:660});assert.equal(p.side,'below');
});
check('target at the left edge does not push a popup offscreen',()=>{
  verify({x:20,y:400,bounds:{left:-30,right:70,top:220,bottom:408}},280,314,{left:8,right:1432,top:64,bottom:820});
});
check('impossible zoom gives no overlapping fallback',()=>{
  assert.equal(farmPopupPlacement({x:160,y:650,bounds:{left:0,right:320,top:0,bottom:740}},280,314,{left:8,right:312,top:64,bottom:660}),null);
});
check('invalid geometry does not generate CSS NaN',()=>{
  assert.equal(farmPopupPlacement({x:NaN,y:100},280,300,{left:8,right:312,top:64,bottom:660}),null);
});
check('mobile joystick remains operable beside a large tree',()=>{
  const stick={left:24,right:152,top:464,bottom:592},target={left:56,right:152,top:236,bottom:396};
  const p=farmPopupPlacement({x:104,y:392,bounds:target},278,189,{left:8,right:312,top:64,bottom:674},[stick]);assert.ok(p);assert.ok(p.top+Math.min(189,p.maxHeight)<=target.top-7);assert.ok(p.maxHeight>=96);
});
console.log(JSON.stringify({passed:true,count:checks.length,checks},null,2));
