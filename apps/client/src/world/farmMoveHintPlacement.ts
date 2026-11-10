import type Phaser from 'phaser';

type Metrics={until:number;size:string;hud:HTMLElement|null;clock:DOMRect|null;canvas:DOMRect};
const metrics=new WeakMap<Phaser.Scene,Metrics>();

/** Only used by active move hints. Cache DOM layout; keep all preview sprites at their real world anchors. */
export function avoidMoveHintClock(scene:Phaser.Scene,label:Phaser.GameObjects.Text){
  const hud=document.getElementById('season-hud'),now=performance.now(),size=`${innerWidth}:${innerHeight}:${scene.scale.width}:${scene.scale.height}`;
  let current=metrics.get(scene);
  if(!current||current.until<=now||current.size!==size||current.hud!==hud){
    current={until:now+200,size,hud,clock:hud&&hud.getClientRects().length&&getComputedStyle(hud).visibility!=='hidden'?hud.getBoundingClientRect():null,canvas:scene.game.canvas.getBoundingClientRect()};
    metrics.set(scene,current);
  }
  const {clock,canvas}=current;if(!clock||!canvas.width||!canvas.height)return;
  const camera=scene.cameras.main,v=camera.worldView,z=camera.zoom,sx=canvas.width/scene.scale.width,sy=canvas.height/scene.scale.height,b=label.getBounds();
  const left=canvas.left+(b.left-v.left)*z*sx,right=canvas.left+(b.right-v.left)*z*sx,top=canvas.top+(b.top-v.top)*z*sy,bottom=canvas.top+(b.bottom-v.top)*z*sy;
  if(left>=clock.right||right<=clock.left||top>=clock.bottom||bottom<=clock.top)return;
  const half=label.displayWidth/2,margin=8/z,x=label.x+(clock.right+8-left)/(z*sx);
  if(x+half<=v.right-margin)label.x=x;
  else label.y=Math.min(v.bottom-margin,v.top+(clock.bottom+8-canvas.top)/(z*sy)+label.displayHeight);
}
