export type FarmPopupRect={left:number;top:number;right:number;bottom:number};
export type FarmPopupAnchor={x:number;y:number;bounds?:FarmPopupRect};

/** Keep the world target exposed; use scrolling only when no full-height side fits. */
export function farmPopupPlacement(anchor:FarmPopupAnchor,width:number,height:number,safe:FarmPopupRect,controls:FarmPopupRect[]=[]){
  if(![anchor.x,anchor.y,width,height,...Object.values(safe)].every(Number.isFinite)||width<=0||height<=0||safe.right-safe.left<width)return null;
  const target=anchor.bounds??{left:anchor.x-16,right:anchor.x+16,top:anchor.y-56,bottom:anchor.y+8};
  if(!Object.values(target).every(Number.isFinite)||target.right<target.left||target.bottom<target.top)return null;
  const gap=8,clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(n,b));
  const centered=clamp(anchor.x-width/2,safe.left,safe.right-width);
  let regions=[
    {side:'above',left:centered,top:safe.top,bottom:Math.min(safe.bottom,target.top-gap)},
    {side:'right',left:Math.max(safe.left,target.right+gap),top:safe.top,bottom:safe.bottom},
    {side:'left',left:Math.min(safe.right-width,target.left-gap-width),top:safe.top,bottom:safe.bottom},
    {side:'below',left:centered,top:Math.max(safe.top,target.bottom+gap),bottom:safe.bottom},
  ].filter(r=>r.left>=safe.left&&r.left+width<=safe.right);
  for(const control of controls)regions=regions.flatMap(r=>r.left+width<=control.left-gap||r.left>=control.right+gap||r.bottom<=control.top-gap||r.top>=control.bottom+gap?[r]:[
    {...r,bottom:Math.min(r.bottom,control.top-gap)},
    {...r,top:Math.max(r.top,control.bottom+gap)},
  ]);
  regions=regions.filter(r=>r.bottom-r.top>=Math.min(96,height));
  const region=regions.find(r=>r.bottom-r.top>=height)??regions.sort((a,b)=>(b.bottom-b.top)-(a.bottom-a.top))[0];
  if(!region)return null;
  const maxHeight=Math.floor(region.bottom-region.top),visibleHeight=Math.min(height,maxHeight);
  const top=region.side==='above'?region.bottom-visibleHeight:region.side==='below'?region.top:clamp((target.top+target.bottom-visibleHeight)/2,region.top,region.bottom-visibleHeight);
  return {left:Math.round(region.left),top:Math.round(top),maxHeight,side:region.side};
}
