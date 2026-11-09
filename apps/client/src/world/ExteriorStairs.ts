import Phaser from 'phaser';
import type { Interiors } from '@cziu/shared';
import { PX_PER_M } from '../art/ground';

/** Outdoor stair structures come from the same plans that validate floor changes. */
export class ExteriorStairs {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  constructor(scene: Phaser.Scene, interiors: Interiors) {
    for (const b of interiors.buildings.values()) for (const st of b.plan.stairs) {
      if (!st.exterior) continue;
      const wing=b.wings[st.w], r=b.plan.regions.find(r=>r.id===st.id)!.r;
      const [x0,y0,x1,y1]=wing.bbox(r), S=PX_PER_M;
      const g=scene.add.graphics().setDepth((y1+.2)*S).setName('outside-stair');
      // Three exposed platforms, with alternating flights and open metal handrails.
      for(let f=b.floors-1;f>=0;f--) {
        const rise=f*20, X=x0*S,Y=y0*S-rise,W=(x1-x0)*S,H=(y1-y0)*S;
        g.fillStyle(0x625d55).fillRect(X,Y+H-4,W,10);
        g.fillStyle(0xcac4b7).fillRect(X,Y,W,H);
        g.lineStyle(2,0x8c8578).strokeRect(X,Y,W,H);
        if(st.d[0]) {
          const landAtLeft=st.d[0]>0, land=landAtLeft?X:X+W-30;
          g.fillStyle(0xe0d9c9).fillRect(land+2,Y+3,26,H-6);
          for(let n=0;n<22;n++) {
            const x=landAtLeft?X+33+n*(W-38)/22:X+6+n*(W-38)/22;
            g.lineStyle(2,0x88847d).lineBetween(x,Y+7,x,Y+H-8);
            g.lineStyle(1,0xf0ece1).lineBetween(x+2,Y+7,x+2,Y+H-8);
          }
          for(const y of [Y+4,Y+H-4]) {
            g.lineStyle(3,0x5f6261).lineBetween(X+2,y,X+W-3,y);
            g.lineStyle(2,0xd5dbd8).lineBetween(X+2,y+3,X+W-3,y+3);
          }
          continue;
        }
        const landAtBottom=st.d[1]<0, land=landAtBottom?Y+H-30:Y;
        g.fillStyle(0xe0d9c9).fillRect(X+3,land+2,W-6,26);
        for(let n=0;n<15;n++) {
          const y=landAtBottom?Y+6+n*(H-38)/15:Y+33+n*(H-38)/15;
          g.lineStyle(2,0x88847d).lineBetween(X+7,y,X+W-8,y);
          g.lineStyle(1,0xf0ece1).lineBetween(X+7,y+2,X+W-8,y+2);
        }
        g.lineStyle(3,0x5f6261).lineBetween(X+4,Y+2,X+4,Y+H-3).lineBetween(X+W-4,Y+2,X+W-4,Y+H-3);
        g.lineStyle(2,0xd5dbd8).lineBetween(X+7,Y+2,X+7,Y+H-3).lineBetween(X+W-7,Y+2,X+W-7,Y+H-3);
      }
      const a=b.arrival(st,false);
      const text=scene.add.text(a.x*S,a.y*S+20,'室外楼梯 1–3F', {fontFamily:"'Fusion Pixel 12px Proportional SC', sans-serif",fontSize:'12px',color:'#fff1ca',backgroundColor:'#6c533b',padding:{x:4,y:2}}).setOrigin(.5,0).setDepth(1e6-10).setName('ui');
      this.objects.push(g,text);
    }
  }
  show(visible: boolean) { for(const o of this.objects) (o as Phaser.GameObjects.Graphics | Phaser.GameObjects.Text).setVisible(visible); }
}
