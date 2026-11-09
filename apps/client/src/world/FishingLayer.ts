import Phaser from 'phaser';
import { CLASS_BY_KEY, FISHING_HUT, FISHING_NODES, type FishingSession, type World } from '@cziu/shared';
import { fishingHutArt, fishingNodeArt } from '../art/fishing';
import { PX_PER_M as S } from '../art/ground';
import { pixelSegment, tackleShape, type TacklePoint } from './fishingTackle';

const FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";

/** The permanent riverside hut, free material stations, and the local player's animated fishing tackle. */
export class FishingLayer {
  private readonly objects: Phaser.GameObjects.Image[] = [];
  private readonly labels: { text: Phaser.GameObjects.Text; x: number; y: number; hut: boolean; node?: string; name?: string }[] = [];
  private readonly line: Phaser.GameObjects.Graphics;
  private readonly ripples: Phaser.GameObjects.Graphics;
  private visible = true;
  private painted = '';
  private castId = '';
  private floatView = '';
  private floatAt = { x: 0, y: 0 };

  constructor(private readonly scene: Phaser.Scene, private readonly world: World) {
    this.paintHut();
    for (const node of FISHING_NODES) {
      const key = `fishing_node_${node.id}`;
      if (!scene.textures.exists(key)) scene.textures.addCanvas(key, fishingNodeArt(node.id));
      this.objects.push(scene.add.image(node.x * S, node.y * S, key).setOrigin(.5, 27 / 30).setDepth(node.y * S));
      const text = scene.add.text(node.x * S, node.y * S - 31, node.name, {
        fontFamily: FONT, fontSize: '12px', color: '#e5eed0', stroke: '#2b3323', strokeThickness: 3, align: 'center', lineSpacing: 3,
      }).setOrigin(.5, 1).setDepth(1e6 - 10).setVisible(false).setData('fishing-node', node.id);
      this.labels.push({ text, x: node.x * S, y: node.y * S, hut: false, node: node.id, name: node.name });
    }
    const text = scene.add.text(FISHING_HUT.x * S, FISHING_HUT.y * S - 100, FISHING_HUT.name, {
      fontFamily: FONT, fontSize: '12px', color: '#e9f5ce', stroke: '#29493f', strokeThickness: 4,
    }).setOrigin(.5, 1).setDepth(1e6 - 10);
    this.labels.push({ text, x: FISHING_HUT.x * S, y: FISHING_HUT.y * S, hut: true });
    this.ripples = scene.add.graphics().setDepth(-420);
    this.line = scene.add.graphics();
    // Load precisely the CJK lettering the new assets require, then repaint the sign once.
    void document.fonts.load(`12px ${FONT}`, FISHING_HUT.name + FISHING_NODES.map(n => n.name).join('')).catch(() => undefined).then(() => this.paintHut());
  }

  private paintHut() {
    const { floor, hut, ax, ay } = fishingHutArt();
    if (!this.painted) {
      this.scene.textures.addCanvas('fishing_hut_floor', floor);
      this.scene.textures.addCanvas('fishing_hut_body', hut);
      this.objects.push(this.scene.add.image(FISHING_HUT.x * S - ax, FISHING_HUT.y * S - ay, 'fishing_hut_floor').setOrigin(0).setDepth(-410));
      this.objects.push(this.scene.add.image(FISHING_HUT.x * S - ax, FISHING_HUT.y * S - ay, 'fishing_hut_body').setOrigin(0).setDepth(FISHING_HUT.y * S));
      this.painted = 'yes';
    } else {
      const tex = this.scene.textures.get('fishing_hut_body') as Phaser.Textures.CanvasTexture;
      tex.context.clearRect(0, 0, tex.width, tex.height); tex.context.drawImage(hut, 0, 0); tex.refresh();
    }
  }

  setVisible(visible: boolean) {
    if (this.visible === visible) return;
    this.visible = visible;
    for (const object of this.objects) object.setVisible(visible);
    if (!visible) { for (const { text } of this.labels) text.setVisible(false); this.line.clear(); this.ripples.clear(); }
  }

  update(now: number, session: FishingSession | null, nodes: Record<string, number> | null = null) {
    this.line.clear(); this.ripples.clear();
    if (!this.visible) return;
    const cam = this.scene.cameras.main, zoom = Math.max(.125, cam.zoom), view = cam.worldView;
    for (const label of this.labels) {
      if (label.node) {
        const seconds = Math.max(0, Math.ceil(((nodes?.[label.node] ?? 0) - now) / 1000));
        const status = nodes === null ? '登录后领取' : seconds ? `恢复中 ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '可领取';
        const text = `${label.name}\n${status}`;
        if (label.text.text !== text) label.text.setText(text).setColor(nodes === null ? '#d2d8c5' : seconds ? '#f2cf8d' : '#d8f0ae');
      }
      const near = Math.abs(cam.midPoint.x - label.x) < 24 * S && Math.abs(cam.midPoint.y - label.y) < 18 * S;
      label.text.setVisible(zoom >= (label.hut ? .4 : 1) && (label.hut || near) && view.contains(label.x, label.y));
      label.text.setScale(1 / zoom);
    }
    if (!session) { this.castId = ''; return; }
    const fighting = session.phase === 'fighting', biting = session.phase === 'bite';
    const seconds = now / 1000;
    const {hand,rod,tip,side,ux,uy,cast,load}=tackleShape(session,now,S);
    const floatView=`${cam.width}:${cam.height}:${zoom}`;
    if(this.castId!==session.id||this.floatView!==floatView){
      this.castId=session.id;
      this.floatView=floatView;
      this.floatAt={x:session.waterX*S,y:session.waterY*S};
      // Cast a little beyond the shoreline sample so rod and line do not fold into a narrow loop.
      // This is only the visible float; the server still owns the original fishing session and rewards.
      for(let distance=.25;distance<=2.5;distance+=.25){
        const x=session.waterX+ux*distance,y=session.waterY+uy*distance;
        if(this.world.classAt(x,y)!==CLASS_BY_KEY.water.id)break;
        if(Math.abs(x-session.x)*S>cam.width/zoom/2-18/zoom || Math.abs(y-session.y)*S>cam.height/zoom/2-36/zoom)break;
        this.floatAt={x:x*S,y:y*S};
      }
    }
    const sway = fighting ? Math.sin(seconds * (3 + session.fishPower * 3)) * session.fishPower * 3 : Math.sin(seconds * 1.8) * .6;
    // Keep the float on actual water: progress is line recovered, not permission to drag the fish onto land.
    let waterX = this.floatAt.x + sway;
    let waterY = this.floatAt.y + (biting ? Math.sin(seconds * 14) * 1.8 : Math.sin(seconds * 2) * .5);
    if (this.world.classAt(waterX / S, waterY / S) !== CLASS_BY_KEY.water.id) {
      waterX = this.floatAt.x; waterY = this.floatAt.y;
    }
    const bx = hand.x + (waterX - hand.x) * cast, by = hand.y + (waterY - hand.y) * cast - Math.sin(cast * Math.PI) * 24;
    this.line.setDepth(session.y * S + 2);
    const stroke=(points:TacklePoint[],color:number,alpha=1,width=1,offset=0)=>{
      this.line.fillStyle(color,alpha);
      for(let i=1;i<points.length;i++)pixelSegment(points[i-1],points[i],(x,y)=>this.line.fillRect(x+offset,y,width,1));
    };
    const slack = fighting && session.reeling ? .8 : 5;
    const thread=Array.from({length:25},(_,i)=>{
      const t=i/24;return{x:tip.x+(bx-tip.x)*t,y:tip.y+(by-2-tip.y)*t+Math.sin(t*Math.PI)*slack};
    });
    stroke(thread,load>.78?0xf0c1a0:0xd4e1d8,.7);
    // A warm bamboo shaft tapering to a single-pixel tip, with small binding bands.
    stroke(rod.slice(0,12),0x705238,1,2);
    stroke(rod.slice(0,12),0xc29b5b);
    stroke(rod.slice(11),0xcab57b);
    for(const at of [5,11,16]){
      const p=rod[at];this.line.fillStyle(0x665849).fillRect(Math.round(p.x),Math.round(p.y),1,1);
      this.line.fillStyle(0xe3d2a0).fillRect(Math.round(p.x)+side,Math.round(p.y),1,1);
    }
    const gripEnd={x:hand.x-side*2,y:hand.y+5};
    stroke([gripEnd,rod[3]],0x433d31,1,3,-1);
    stroke([gripEnd,rod[3]],0x947348);
    this.line.fillStyle(0xc5a16c).fillRect(Math.round(hand.x),Math.round(hand.y)+2,1,2);
    // A compact round reel tucked below the grip, with a rotating two-pixel crank.
    const rx=Math.round(hand.x-side*3),ry=Math.round(hand.y+3);
    this.line.fillStyle(0x2b4140).fillRect(rx-1,ry-2,3,5).fillRect(rx-2,ry-1,5,3);
    this.line.fillStyle(0x829b8b).fillRect(rx-1,ry-1,3,3);
    this.line.fillStyle(0xd7ddbe).fillRect(rx,ry,1,1);
    const turn=fighting&&session.reeling?Math.floor(seconds*10)%4:0;
    const cranks=[[2,0],[0,2],[-2,0],[0,-2]];
    this.line.fillStyle(0xb9bca0).fillRect(rx+cranks[turn][0],ry+cranks[turn][1],2,1);
    if (cast < 1) return;
    const fx=Math.round(bx),fy=Math.round(by)+(biting?2:0);
    this.line.fillStyle(0x28474e,.75).fillRect(fx-2,fy+1,5,2);
    this.line.fillStyle(0x394a3f).fillRect(fx-1,fy-4,3,6);
    this.line.fillStyle(0xf7e6b6).fillRect(fx,fy-5,1,6).fillRect(fx-1,fy-1,3,2);
    this.line.fillStyle(biting?0xf0ba57:0xd75d43).fillRect(fx,fy-5,1,2).fillRect(fx-1,fy-3,3,2);
    const wave = (seconds * (fighting ? 2.7 : 1)) % 1;
    this.ripples.lineStyle(1, 0xc3dcd3, (1 - wave) * .38).strokeEllipse(fx, fy + 2, 7 + wave * 15, 3 + wave * 6);
    if (biting || fighting && session.fishPower > .55) {
      for (let i = 0; i < 5; i++) {
        const a = i * 1.7 + seconds * 2, r = 6 + Math.sin(seconds * 8 + i) * 5;
        this.ripples.fillStyle(0xe8f8dc, .85).fillRect(Math.round(bx + Math.cos(a) * r), Math.round(by + Math.sin(a) * r * .4 - Math.abs(Math.sin(seconds * 8 + i)) * 5), 2, 2);
      }
    }
    if (biting) {
      this.line.fillStyle(0xffe5a0).fillRect(Math.round(bx) - 1, Math.round(by) - 24, 3, 10).fillRect(Math.round(bx) - 1, Math.round(by) - 11, 3, 3);
    }
  }
}
