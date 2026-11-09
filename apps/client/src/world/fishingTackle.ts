import type { FishingSession } from '@cziu/shared';

export interface TacklePoint { x: number; y: number }
const point = (x: number, y: number): TacklePoint => ({ x, y });

/** A continuous bamboo curve, viewed from above. Kept clear of the head when casting north. */
export function tackleShape(session: FishingSession, now: number, scale: number) {
  const dx = session.waterX - session.x, dy = session.waterY - session.y;
  const length = Math.max(.01, Math.hypot(dx, dy)), ux = dx / length, uy = dy / length;
  const side = Math.abs(ux) < .35 ? 1 : Math.sign(ux);
  const hand = point(session.x * scale + side * 6, session.y * scale - (uy < -.5 ? 15 : 12));
  const fighting = session.phase === 'fighting';
  const load = fighting ? Math.max(0, Math.min(1, session.tension)) : session.phase === 'bite' ? .32 : .08;
  const cast = Math.max(0, Math.min(1, (now - session.castAt) / 420));
  const flick = Math.sin(Math.PI * cast) * 5;
  const reachX = ux * 23 + (Math.abs(ux) < .35 ? side * 13 : 0);
  const reachY = uy * 10 - 24;
  // Most flex occurs in the thin upper third, instead of at a single sharp elbow.
  const rod: TacklePoint[] = [];
  for (let i=0;i<=20;i++) {
    const t=i/20, bend=t*t*t;
    rod.push(point(hand.x + reachX*t + ux*load*6*bend - side*flick*t,
      hand.y + reachY*t + load*12*bend - flick*t));
  }
  return { hand, rod, tip: rod[rod.length-1], side, ux, uy, cast, load };
}

/** Integer Bresenham pixels, never a thick antialiased stroke that changes with camera zoom. */
export function pixelSegment(a: TacklePoint, b: TacklePoint, put: (x: number, y: number) => void) {
  let x=Math.round(a.x), y=Math.round(a.y);
  const tx=Math.round(b.x),ty=Math.round(b.y),dx=Math.abs(tx-x),dy=-Math.abs(ty-y);
  const sx=x<tx?1:-1,sy=y<ty?1:-1;let error=dx+dy;
  for(;;){put(x,y);if(x===tx&&y===ty)break;const e=error*2;if(e>=dy){error+=dy;x+=sx;}if(e<=dx){error+=dx;y+=sy;}}
}
