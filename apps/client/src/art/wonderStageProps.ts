import {Pix,drawText} from './pix';
import {hex,hash2} from './noise';
const c=hex,ink=c('#171b1c'),wood=c('#69523a'),edge=c('#a38a61'),metal=c('#75857c'),paper=c('#b8ae89');

/** Story props use the campus pixel scale, with a readable silhouette and small material details. */
export function stageProp(kind:string):HTMLCanvasElement|null{
 let p:Pix;
 if(kind==='roster_board'){
  p=new Pix(84,76);p.rect(3,3,78,69,c('#272a25'));p.rect(5,5,74,65,wood);p.rect(5,5,74,2,edge);
  p.rect(10,10,62,51,c('#514b36'));p.rect(13,13,55,46,paper);p.rect(13,13,55,1,c('#ded2a8'));
  p.rect(37,7,12,9,metal);p.rect(40,8,6,2,c('#bac4ac'));p.rect(38,14,10,2,ink);
  drawText(p,'社员名册',40,23,c('#3c3c31'));
  for(let y=32;y<54;y+=6){p.line(18,y,61,y,c('#8b886b'));p.rect(20,y-3,14+(y%3)*2,1,c('#575744'));p.rect(51,y-3,5,1,c('#716f57'));}
  p.line(18,55,61,55,c('#735247'));p.rect(29,53,13,4,c('#504b38'));p.rect(70,30,6,11,c('#252d27'));
  p.rect(18,64,45,4,c('#393d2f'));p.set(9,9,metal);p.set(74,9,metal);p.set(9,65,metal);
 }else if(kind==='class_blackboard'){
  p=new Pix(116,64);p.rect(1,2,114,50,c('#312d24'));p.rect(3,4,110,45,wood);p.rect(6,7,104,38,c('#263d34'));
  p.rect(7,8,102,1,c('#4c6050'));p.rect(6,43,104,2,c('#152b25'));
  for(let i=0;i<75;i++){const x=9+hash2(i,2,11)*98,y=12+hash2(i,5,11)*27;p.rect(x,y,2+i%8,1,c('#354a3e'));}
  drawText(p,'第八节 · 点名',58,20,c('#d1cfaf'));
  for(let i=0;i<7;i++){const x=13+i*14;p.rect(x,34,9,1,c('#819581'));p.rect(x+2,31,4,1,c('#7f9580'));}
  p.rect(2,49,112,5,c('#7d6e4e'));p.rect(3,49,110,1,edge);p.rect(80,47,16,3,c('#3c4540'));p.rect(82,46,12,1,c('#9e9c7d'));
  p.rect(16,48,7,1,c('#d3d5bc'));p.rect(29,48,5,1,c('#bdad90'));p.line(10,54,10,63,ink);p.line(105,54,105,63,ink);
 }else if(kind==='evidence_desk'){
  p=new Pix(92,62);p.rect(7,23,79,18,c('#3b3026'));p.rect(6,19,80,6,wood);p.rect(6,19,80,1,edge);
  p.rect(9,41,4,20,ink);p.rect(79,41,4,20,ink);p.rect(12,43,67,2,c('#514d3c'));
  p.rect(11,27,32,10,c('#5d4936'));p.rect(12,28,30,1,edge);p.rect(24,31,7,2,metal);
  p.rect(49,27,31,10,c('#4a3a2c'));p.rect(61,30,6,2,c('#8d8868'));
  p.rect(15,13,20,9,paper);p.rect(16,14,18,1,c('#e1d4aa'));p.line(25,14,25,21,c('#7c765b'));
  for(let y=16;y<21;y+=2){p.rect(18,y,5,1,c('#756d55'));p.rect(28,y,5,1,c('#756d55'));}
  p.rect(35,15,11,6,c('#9b9473'));p.rect(39,14,11,6,paper);p.rect(41,16,7,1,c('#756d55'));
  // A battered tape recorder, not a modern glowing monitor.
  p.rect(56,9,24,13,c('#303b35'));p.rect(57,10,22,1,metal);p.rect(59,12,12,6,c('#1a2624'));
  p.rect(60,13,3,3,c('#8c9480'));p.rect(67,13,3,3,c('#8c9480'));p.rect(64,14,2,1,c('#6e7969'));
  for(let x=73;x<79;x+=2)p.rect(x,12,1,6,c('#596a5b'));p.rect(59,20,3,1,c('#b34a36'));p.rect(65,20,8,1,metal);
  p.line(59,8,75,8,metal);p.line(58,8,58,10,metal);p.line(75,8,75,10,metal);
  p.rect(9,10,5,9,c('#7c8161'));p.rect(10,9,3,2,c('#b8b994'));p.line(11,9,9,2,c('#353e34'));
 }else if(kind==='empty_place'){
  p=new Pix(56,58);p.rect(7,21,42,9,wood);p.rect(7,21,42,2,edge);p.rect(9,28,39,3,c('#473b2b'));
  p.rect(11,31,3,23,metal);p.rect(43,31,3,23,c('#4b5c55'));p.rect(11,52,6,2,ink);p.rect(40,52,6,2,ink);
  p.rect(17,5,24,9,c('#635038'));p.rect(18,6,22,1,edge);p.rect(18,14,2,18,metal);p.rect(37,14,2,18,metal);
  p.rect(17,33,24,5,c('#453e2c'));p.rect(18,33,22,1,edge);p.rect(18,38,2,14,metal);p.rect(37,38,2,14,metal);
  p.rect(20,23,13,4,c('#a69f7b'));p.rect(22,24,8,1,c('#615a44'));p.line(35,24,40,25,c('#3a3328'));
  p.rect(23,50,5,2,c('#192b2b'));p.rect(32,51,6,2,c('#203334'));
 }else if(kind==='tool_bench'){
  p=new Pix(96,62);p.rect(4,8,88,24,c('#34423c'));p.rect(6,10,84,1,metal);
  for(let y=14;y<30;y+=6)for(let x=9;x<90;x+=6)p.set(x,y,c('#192d2b'));
  for(let i=0;i<6;i++){const x=15+i*12;p.rect(x,13,2,13+i%3,c('#92a08c'));p.rect(x-2,11,6,3,metal);p.set(x,12,ink);}
  p.rect(2,32,92,7,c('#65736b'));p.rect(3,32,90,1,c('#a5af95'));p.rect(5,39,86,16,c('#36483f'));
  for(let x=9;x<86;x+=25){p.rect(x,42,21,10,c('#526153'));p.rect(x+7,45,8,2,ink);}
  p.rect(8,55,4,7,ink);p.rect(83,55,4,7,ink);
  p.rect(13,28,19,5,c('#ad9b79'));p.line(14,28,30,31,c('#4b4331'));p.rect(56,25,17,8,c('#2b3834'));p.rect(60,21,6,5,metal);p.rect(55,25,20,2,c('#98a18d'));
  p.rect(35,30,15,2,c('#8d4931'));p.set(48,29,c('#e6a85f'));
 }else if(kind==='fuse_box'){
  p=new Pix(40,56);p.rect(6,2,29,48,c('#364b46'));p.rect(8,4,25,44,c('#687b6b'));p.rect(8,4,25,1,c('#a4b39a'));
  p.rect(11,8,19,29,c('#26382f'));for(let i=0;i<3;i++){p.rect(14,12+i*8,6,5,c('#a6b497'));p.rect(23,12+i*8,3,5,c('#586e58'));p.set(15,13+i*8,c('#d5d4b6'));}
  p.rect(12,40,16,5,c('#a89d66'));p.line(20,40,16,44,ink);p.line(16,44,22,44,ink);
  p.line(12,50,12,55,ink);p.line(28,50,30,55,c('#7d5b39'));p.rect(2,10,3,35,c('#3d564a'));
 }else if(kind==='torso'){
  p=new Pix(38,54);p.rect(17,41,3,10,metal);p.rect(9,50,20,3,c('#374039'));
  p.rect(15,3,10,10,c('#b7b096'));p.rect(15,3,2,10,c('#777c68'));p.line(19,3,19,12,c('#8b8b73'));
  p.rect(17,13,6,4,c('#929a81'));p.rect(12,17,17,21,c('#b0ac8e'));p.rect(12,17,3,21,c('#7c8772'));p.rect(28,20,3,9,c('#656e5a'));
  p.rect(10,18,3,8,c('#4b5b50'));p.set(11,20,metal);p.set(29,22,metal);p.line(21,18,21,37,c('#787d64'));
  p.rect(18,23,9,7,c('#333e35'));p.rect(19,24,7,1,c('#847a5b'));p.line(15,39,26,39,c('#717c65'));
  p.rect(18,8,2,1,ink);p.rect(23,8,1,1,ink);
 }else if(kind==='fourth_meal'){
  p=new Pix(62,38);p.rect(3,7,56,27,c('#485850'));p.rect(4,8,54,2,c('#abb298'));p.rect(6,12,50,18,c('#718270'));
  p.rect(10,14,18,13,c('#b7b89a'));p.rect(12,15,14,2,c('#e1dbb6'));p.rect(13,19,11,6,c('#60694d'));
  p.rect(33,14,18,13,c('#b7b89a'));for(let i=0;i<25;i++)p.set(35+hash2(i,5,4)*12,17+hash2(i,2,5)*7,c(i%3?'#4c5840':'#867d54'));
  p.rect(15,3,8,6,c('#827b5b'));p.rect(17,4,4,2,c('#c6b98e'));p.line(44,4,54,5,c('#8d9b88'));p.line(44,6,54,7,c('#8d9b88'));
 }else if(kind==='archive_boxes'){
  p=new Pix(78,48);for(let i=0;i<3;i++){const x=3+i*24,y=16-i%2*12;p.rect(x,y,22,27,c('#665740'));p.rect(x,y,22,2,c('#aa9063'));p.rect(x+2,y+2,18,23,c('#806b4c'));p.rect(x+8,y+3,5,22,c('#a08b63'));p.rect(x+4,y+11,14,8,paper);p.rect(x+6,y+13,9,1,c('#6c6046'));p.rect(x+6,y+16,7,1,c('#6c6046'));}p.rect(10,43,59,3,c('#302d25'));
 }else if(kind==='pipe_valves'){
  p=new Pix(88,94);for(const x of [13,68]){p.rect(x,0,5,94,c('#354e4a'));p.rect(x,0,1,94,c('#93a498'));for(const y of [12,69]){p.rect(x-3,y,11,4,c('#73867b'));p.set(x-2,y+1,c('#bac2a8'));}}
  p.rect(16,34,56,5,c('#5e796e'));p.rect(18,34,50,1,c('#9bb19c'));p.rect(40,27,8,19,c('#354b43'));
  for(let yy=-10;yy<=10;yy++)for(let xx=-10;xx<=10;xx++){const d=Math.hypot(xx,yy);if(d>8&&d<10)p.set(44+xx,36+yy,c('#844b38'));}
  p.line(36,36,52,36,c('#a76c4b'));p.line(44,28,44,44,c('#a76c4b'));p.rect(42,34,4,4,metal);
 }else return null;
 p.outline(ink);return p.canvas();
}
