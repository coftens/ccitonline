import {stageProp} from './wonderStageProps';
import { Pix, drawText } from './pix';
import { hex,hash2 } from './noise';
import { buildAvatarSheet,avatarLetters,avatarOf } from './avatars';
import { CHAR_W,CHAR_H } from './character';
import type { MirrorState } from '../ui/mirrorMotion';

const C=hex,ink=C('#171b1d'),steel=C('#617076'),paper=C('#b7ac87'),rust=C('#65412f');
const avatarCache=new Map<number,HTMLCanvasElement>();

/** A wall-sized mirror and stained washstand, with a reflected room and the actual player's appearance. */
export function detailedMirror(look:number,state:MirrorState):HTMLCanvasElement {
  const p=new Pix(96,112);
  p.rect(0,8,96,83,C('#263536'));
  for(let y=8;y<91;y+=14)for(let x=0;x<96;x+=16){p.rect(x+1,y+1,15,13,C('#50635d'));p.rect(x+2,y+2,13,1,C('#64786c'));}
  for(let i=0;i<70;i++){const x=Math.floor(hash2(i,4,9)*96),y=10+Math.floor(hash2(i,5,9)*78);p.rect(x,y,1,2+Math.floor(hash2(i,6,9)*8),C('#344b44'));}
  p.rect(6,11,84,74,ink);p.rect(8,12,80,71,steel);p.rect(10,14,76,67,C('#223034'));
  p.rect(6,11,84,1,C('#899590'));p.rect(9,14,1,67,C('#b3b7a2'));p.rect(86,14,2,68,C('#323f3c'));
  p.rect(20,2,56,6,C('#272e2c'));p.rect(22,3,52,2,C('#cfdbc1'));p.rect(24,5,48,1,C('#707d64'));
  // Reflected doorway and cubicles are part of the mirror instead of a flat blue backing.
  p.rect(13,21,18,49,C('#101a1e'));p.rect(14,22,15,2,C('#48534d'));p.rect(28,23,2,48,C('#3a4842'));
  for(let x=57;x<85;x+=9){p.rect(x,29,8,43,C('#344844'));p.rect(x,29,8,1,C('#61736a'));p.set(x+5,48,C('#a39c7c'));}
  for(let y=65;y<80;y+=4)p.line(11,y,84,y,C('#394b47'));
  if(state.stage==='wrong'){
    p.rect(59,24,7,13,C('#090e10'));p.rect(56,36,13,34,C('#0e1518'));p.rect(54,38,3,31,C('#10181a'));
    p.set(61,30,C('#b39d7c')); // a second person that has no counterpart in the room
  }
  const cv=p.canvas(),g=cv.getContext('2d')!;g.imageSmoothingEnabled=false;
  let avatar=avatarCache.get(look);if(!avatar){avatar=buildAvatarSheet(look);avatarCache.set(look,avatar);}
  g.save();g.beginPath();g.rect(11,15,74,65);g.clip();
  const shift=Math.round(state.shift),x=32+shift,y=27;
  g.drawImage(avatar,(state.frame&3)*CHAR_W,0,CHAR_W,CHAR_H,x,y,32,56);
  // Glass is dim and desaturated: clothes remain recognizable, skin does not glow like a UI portrait.
  const reflection=g.getImageData(x,y,32,53);
  for(let i=0;i<reflection.data.length;i+=4){const r=reflection.data[i],gg=reflection.data[i+1],b=reflection.data[i+2],grey=r*.3+gg*.5+b*.2;reflection.data[i]=r*.38+grey*.30;reflection.data[i+1]=gg*.43+grey*.34;reflection.data[i+2]=b*.4+grey*.33;}
  g.putImageData(reflection,x,y);
  g.fillStyle='rgba(29,62,60,.14)';g.fillRect(11,15,74,65);
  if(state.stage==='wrong'){
    const reveal=Math.min(1,(state.age-4600)/650);
    const rows=avatarLetters(avatarOf(look).avatar).walk[state.frame&3],eyes:{x:number;y:number}[]=[],mouth:{x:number;y:number}[]=[];
    rows.forEach((row,yy)=>[...row].forEach((c,xx)=>{if(c==='e')eyes.push({x:xx,y:yy});if(c==='m')mouth.push({x:xx,y:yy});}));
    g.globalAlpha=reveal;
    for(const eye of eyes){g.fillStyle='#211f21';g.fillRect(x+eye.x*2-1,y+eye.y*2,4,3);g.fillStyle='#bc7160';g.fillRect(x+eye.x*2,y+eye.y*2+1,1,1);}
    const my=mouth.length?Math.min(...mouth.map(p=>p.y)):10;
    g.fillStyle='#251e1c';g.fillRect(x+10,y+my*2,13,2);g.fillStyle='#aa9b82';g.fillRect(x+11,y+my*2,4,1);g.fillRect(x+18,y+my*2,3,1);g.fillStyle='#3c2622';g.fillRect(x+10,y+my*2-1,2,1);g.fillRect(x+21,y+my*2-2,2,2);g.globalAlpha=1;
    g.fillStyle='#708077';for(const [xx,yy,hh] of [[17,50,6],[19,45,10],[21,43,12],[23,45,11],[25,48,8]])g.fillRect(xx,yy,1,hh);g.fillRect(18,54,8,6);g.fillRect(20,60,4,7);
  }
  // Moist silvering, small branching cracks and a wiped patch: visible but not a bright zigzag across the face.
  g.fillStyle='#627a74';for(let i=0;i<85;i++){const x=12+Math.floor(hash2(i,3,7)*72),y=16+Math.floor(hash2(i,5,7)*62);if(x<20||x>77||y<22)g.fillRect(x,y,1,1);}
  g.strokeStyle='#839a8b';g.beginPath();g.moveTo(77,15);g.lineTo(71,28);g.lineTo(75,37);g.lineTo(68,51);g.lineTo(70,67);g.moveTo(75,37);g.lineTo(82,42);g.stroke();g.restore();
  const q=new Pix(96,112);
  q.rect(4,84,88,6,C('#abb2a1'));q.rect(7,90,82,17,C('#596b63'));q.rect(8,90,80,1,C('#d5d9bf'));
  q.rect(20,86,53,9,C('#455e5d'));q.rect(24,86,45,6,C('#c1cbbc'));q.rect(29,87,35,4,C('#829b92'));q.rect(45,89,4,2,C('#334b49'));
  q.rect(47,77,3,11,steel);q.rect(48,76,9,2,C('#a1b3a6'));q.rect(55,78,2,5,C('#6f8d80'));q.set(56,83,C('#c2d7c4'));
  q.rect(10,80,6,8,C('#858c5f'));q.rect(11,78,7,2,C('#343f35'));q.rect(77,87,8,3,paper);
  q.rect(24,99,3,12,steel);q.rect(25,108,16,3,steel);q.rect(40,104,3,7,steel);
  for(let i=0;i<11;i++)q.rect(8+i*7,94,1,3+(i%3)*3,rust);
  g.drawImage(q.canvas(),0,0);return cv;
}

/** Recognizable environmental anchors; these remain purely visual and do not add blockers. */
export function sceneProp(kind:string,text?:string):HTMLCanvasElement|null {
  const staged=stageProp(kind);if(staged)return staged;
  let p:Pix;
  if(kind==='ceiling_rail'){
    p=new Pix(116,20);p.rect(1,1,114,5,steel);p.rect(2,1,112,1,C('#a9b8ad'));p.rect(1,5,114,2,ink);
    for(const x of [15,38,76,99]){p.rect(x,6,2,9,steel);p.rect(x-2,14,4,2,C('#a4b1a5'));p.rect(x-3,11,1,4,steel);}return p.canvas();
  }else if(kind==='missing_board'||kind==='roster_board'){
    p=new Pix(120,94);p.rect(1,1,118,92,C('#302a22'));p.rect(4,4,112,86,C('#514a39'));p.rect(4,4,112,2,C('#8c7960'));
    for(let i=0;i<10;i++){
      const x=7+(i%4)*27+(i%2)*2,y=9+Math.floor(i/4)*27;
      const faded=i%3===0?C('#8b876e'):paper;p.rect(x,y,25,30,faded);p.rect(x,y,25,1,C('#d2c5a2'));p.set(x+24,y+29,C('#514a39'));
      p.rect(x+3,y+3,19,2,C('#6b4034'));p.rect(x+9,y+8,8,10,C('#4a453b'));p.rect(x+10,y+8,6,3,ink);p.rect(x+11,y+11,4,5,C('#948c70'));p.set(x+11,y+12,C('#3a4137'));p.set(x+14,y+12,C('#3a4137'));p.rect(x+12,y+15,2,1,C('#706d55'));
      p.rect(x+7,y+17,12,3,ink);p.rect(x+4,y+22,17,1,C('#69634e'));p.rect(x+3,y+25,18,1,C('#69634e'));p.set(x+12,y,C('#b3beb2'));
      if(i%3===1)p.line(x+6,y+9,x+20,y+18,C('#694637'));
    }
    drawText(p,kind==='missing_board'?'孙既白':'第八节',77,83,C('#d0c09b'));
  }else if(kind==='frost_unit'){
    p=new Pix(78,52);p.rect(2,3,74,46,C('#4b6060'));p.rect(4,5,70,40,C('#8ca29b'));p.rect(4,5,70,2,C('#d6e3ce'));
    for(const cx of [23,55]){p.rect(cx-13,11,26,26,C('#394c4b'));for(let y=-11;y<=11;y++)for(let x=-11;x<=11;x++){const r=Math.hypot(x,y);if(r<11&&r>8)p.set(cx+x,24+y,C('#b9cbbf'));if(r<8&&(Math.abs(x)<2||Math.abs(y)<2))p.set(cx+x,24+y,C('#7f9d94'));}p.rect(cx-2,22,4,4,steel);}
    for(let x=5;x<74;x+=5)p.rect(x,44,2,3+(x%4),C('#c8dbcc'));
  }else if(kind==='hanging_wrap'){
    p=new Pix(46,110);p.rect(22,0,2,15,steel);p.line(23,14,28,19,C('#a6b6a9'));p.line(28,19,24,25,steel);
    for(let y=25;y<102;y++){
      const w=y<40?6+Math.sin((y-25)/15*Math.PI)*3:y<65?11+(y-40)*.05:Math.max(4,12-(y-65)/5),mid=23+Math.sin(y/19)*1.4;
      for(let x=Math.ceil(mid-w);x<mid+w;x++){
        const fold=Math.sin(x*.85+y*.17),light=x<mid?.12:0,n=hash2(x,y,19)*.06;
        p.set(x,y,C(fold>.9?'#687367':fold<-.75?'#293c37':'#495c50'),.85+light+n);
      }
    }
    for(const y of [39,61,87]){p.line(13,y,33,y-3,C('#8d9276'));p.line(14,y+1,32,y-2,C('#5f6e58'));p.rect(22,y-2,4,4,C('#a4a184'));}
    p.line(24,28,23,96,C('#192c28'));p.line(25,29,24,94,C('#667461'));
    for(let y=35;y<94;y+=3)p.set(24,y,C('#92a18a'));
    p.rect(27,51,10,13,paper);p.rect(28,52,8,1,C('#ddd1aa'));p.rect(29,55,6,1,ink);p.rect(29,58,4,1,ink);p.rect(31,62,1,4,C('#747154'));
    for(let y=80;y<100;y++)if(hash2(y,1,14)>.3)p.rect(20,y,2+(y%3),1,C('#443c2e'));
    p.rect(19,102,9,4,C('#24352f'));
  }else if(kind==='lecture_clock'){
    p=new Pix(36,42);p.rect(3,3,30,30,C('#292925'));p.rect(5,5,26,26,C('#abac91'));p.rect(7,7,22,22,C('#cfccb0'));
    for(const [x,y] of [[18,8],[18,27],[8,18],[27,18]])p.rect(x,y,2,2,ink);
    p.line(18,18,12,12,ink);p.line(18,18,18,25,ink);p.rect(17,17,3,3,C('#653b2c'));drawText(p,'23:47',18,35,paper);
  }else if(kind==='service_light'){
    p=new Pix(68,25);p.rect(1,3,66,18,ink);p.rect(4,6,60,10,C('#687565'));p.rect(6,8,56,4,C('#b8c7a1'));p.rect(7,8,19,1,C('#e4e5c2'));p.rect(44,8,11,4,C('#3b4b41'));
  }else if(kind==='evidence_desk'){
    p=new Pix(78,50);p.rect(3,13,72,23,C('#544532'));p.rect(3,13,72,2,C('#9a8160'));p.rect(7,36,4,14,ink);p.rect(65,36,4,14,ink);
    for(let i=0;i<4;i++){p.rect(10+i*13,18+(i%2)*3,16,12,paper);for(let y=20;y<28;y+=3)p.rect(12+i*13,y+(i%2)*3,11,1,C('#6c6651'));}
    p.rect(51,5,17,12,ink);p.rect(54,7,11,8,C('#485951'));p.set(62,12,C('#a8382d'));p.rect(54,16,5,3,steel);
  }else if(kind==='severed_cable'){
    p=new Pix(82,36);for(let k=0;k<3;k++){for(let x=0;x<70;x++)p.set(x,12+k*3+Math.sin(x/12)*7,C(k===1?'#624733':'#202a2a'));}p.rect(68,17,8,7,ink);p.set(77,20,C('#9a6544'));
  }else if(kind==='closed_cubicle'){
    p=new Pix(50,84);p.rect(2,3,46,78,C('#374d49'));p.rect(5,6,40,68,C('#6d8275'));p.rect(5,6,40,2,C('#a8b5a0'));p.rect(42,8,2,65,ink);
    p.rect(7,69,34,5,ink);p.rect(36,39,5,2,steel);p.set(38,36,C('#8a3d30'));p.rect(8,23,1,22,C('#435e51'));p.rect(12,25,1,25,C('#435e51'));p.rect(17,27,1,15,C('#435e51'));
    p.rect(6,77,38,5,ink);p.rect(16,76,5,3,C('#68665a'));p.rect(30,76,5,3,C('#68665a'));
  }else if(kind==='shelf_front'){
    p=new Pix(68,90);p.rect(2,2,64,86,C('#332f28'));for(let row=0;row<4;row++){const y=7+row*20;for(let i=0;i<9;i++){const h=11+Math.floor(hash2(i,row,8)*7);p.rect(7+i*6,y+17-h,4,h,C(['#5a6557','#79604c','#786c52','#424e49'][i%4]));}p.rect(4,y+18,60,3,C('#81735a'));}p.rect(4,2,2,86,C('#9b8664'));
  }else if(kind==='floor_drain'){
    p=new Pix(40,28);p.rect(8,6,24,16,C('#526460'));p.rect(9,7,22,1,C('#93a49a'));for(let x=11;x<30;x+=4)p.rect(x,9,2,10,ink);
  }else if(kind==='cold_threshold'){
    p=new Pix(84,30);p.rect(2,3,80,24,C('#394d4a'));for(let x=4;x<80;x+=8)p.rect(x,5,5,20,C('#7e8d7e'));p.rect(3,24,78,2,C('#a8c4b3'));
  }else if(kind==='empty_place'){
    p=new Pix(64,58);p.rect(7,22,50,4,C('#89785a'));p.rect(10,25,3,28,steel);p.rect(51,25,3,28,steel);p.rect(17,3,30,12,C('#554837'));p.rect(19,4,26,2,C('#a28a63'));p.rect(20,15,2,12,steel);p.rect(43,15,2,12,steel);drawText(p,'七',32,36,C('#b6aa8b'));p.rect(23,48,8,3,ink);p.rect(36,49,8,3,ink);
  }else if(kind==='doll'){
    p=new Pix(42,72);
    p.rect(17,3,12,17,C('#292d27'));p.rect(18,5,10,13,C('#a7a286'));p.rect(18,5,3,13,C('#777c68'));
    p.rect(15,2,15,5,C('#30342d'));p.rect(15,6,3,14,C('#343930'));p.rect(27,7,3,18,C('#202b25'));
    p.rect(19,11,3,2,ink);p.rect(24,10,2,2,ink);p.line(20,16,25,16,C('#4c4940'));p.set(22,17,C('#595847'));
    for(let y=21;y<54;y++){const w=5+(y-21)*.16;p.rect(22-w,y,w*2,1,C(y%7===0?'#525a4c':'#343d34'));}
    p.line(16,23,11,47,C('#6d7562'));p.line(28,23,32,47,C('#5c6655'));p.rect(10,47,4,7,C('#9d9d81'));p.rect(30,47,4,5,C('#8a9176'));
    p.rect(16,54,5,10,C('#777e67'));p.rect(24,53,4,12,C('#626f5e'));p.rect(13,64,9,4,C('#252d28'));p.rect(23,65,8,4,C('#202923'));
    p.line(22,23,22,48,C('#73785e'));for(let y=26;y<48;y+=5)p.set(23,y,C('#a0a080'));
  }else if(kind==='poster'){
    p=new Pix(44,60);p.rect(4,3,35,52,C('#76745b'));p.rect(3,2,35,51,C('#b1ac84'));p.rect(3,2,35,1,C('#d3c79e'));
    p.rect(6,7,28,3,C('#643a2c'));p.rect(13,14,15,18,C('#4d5142'));p.rect(16,15,10,6,ink);p.rect(18,21,6,8,C('#8d8b6c'));p.rect(14,29,15,4,ink);
    p.line(12,18,29,27,C('#413b2e'));for(let y=37;y<48;y+=4)p.rect(7,y,24-(y%3)*2,1,C('#67634b'));
    p.rect(28,47,8,3,C('#684332'));p.set(21,3,C('#c0c5b3'));p.rect(3,47,2,6,C('#6b6650'));p.rect(35,2,3,7,C('#c9bf95'));p.set(37,52,C('#302d26'));
  }else return null;
  if(text)drawText(p,text,p.w/2,12,paper);
  p.outline(C('#172224'));return p.canvas();
}

export function portraitWatching(base:HTMLCanvasElement,dx:number,wrong:boolean,down=false){
  const cv=document.createElement('canvas');cv.width=base.width;cv.height=base.height;const g=cv.getContext('2d')!;g.drawImage(base,0,0);
  g.fillStyle='#bdb9a1';g.fillRect(13,14,4,2);g.fillRect(19,14,4,2);g.fillStyle=wrong?'#9a4a38':'#171a19';
  const shift=Math.max(-1,Math.min(1,Math.round(dx)));g.fillRect(14+shift,down?15:14,2,down?1:2);g.fillRect(20+shift,down?15:14,2,down?1:2);return cv;
}
