import type Phaser from 'phaser';

/** Phaser 3.90 cancels pointers correctly, but unconditionally prevents the native cancel event. */
export function installTouchCancellationGuard(game:Phaser.Game):void{
  const touch=game.input.touch;
  if(!touch?.target)return;
  const original=touch.onTouchCancel as (event:TouchEvent)=>void;
  touch.target.removeEventListener('touchcancel',original as EventListener);
  const cancel=(event:TouchEvent)=>{
    if(event.cancelable){original(event);return;}
    const capture=touch.capture;
    touch.capture=false;
    try{original(event);}finally{touch.capture=capture;}
  };
  // Keep the manager's reference current so stopListeners/destroy removes this exact listener.
  touch.onTouchCancel=cancel;
  touch.target.addEventListener('touchcancel',cancel as EventListener,{passive:!touch.capture});
}
