import { FARM_HOE_GRADES, type FarmWork } from '@cziu/shared';
import { Card, para, row } from './Card';

export type FarmToolCue = 'charge' | 'hoe' | 'water' | 'machine';

/** Walk-in display card (used when no service handler is attached) and the sandbox tool bench, which never charges. */
export class FarmWorksUI {
  onService?: (shop: FarmWork) => boolean;
  constructor(private readonly card:Card,private readonly sound:(cue:FarmToolCue,grade?:number)=>void){}

  open(shop:FarmWork){
    if (this.onService?.(shop)) return;
    const intro=para(shop.service);
    const state=para('种子、工具升级、设备装配与加工服务已开放。','dim');
    const pages:Node[][]=[[row('店主',`${shop.owner.name} · ${shop.owner.role}`),para(`“${shop.owner.greeting}”`),intro,...shop.details.map((d,i)=>row(`设施 ${i+1}`,d)),state]];
    if(shop.kind==='forge') pages.push([para('升级方向'),...FARM_HOE_GRADES.map(g=>row(g.name,`${g.w} × ${g.h} · ${g.w*g.h} 格`)),para('升级用金属部件与校园币，在工坊柜台办理；试用台不扣费，可以先比较范围。','dim')]);
    if(shop.kind==='seeds') pages.push([para('种植样本'),row('快收菜','小白菜 · 番茄'),row('谷物与豆类','小麦 · 玉米 · 黄豆'),row('慢种与展示','土豆 · 草莓 · 向日葵'),para('连续土地由你安排；种子铺不会出售一块块锁住的田。','dim')]);
    if(shop.kind==='machines') pages.push([para('从手作到机械'),row('灌溉','储水箱 → 小喷头 → 扩大覆盖'),row('小农机','更换耕地、播种、喷水、收获附件'),row('驾驶方式','沿自己安排的田垄行驶，转弯与掉头由自己操作'),para('可装配电动农机、喷灌器、豆制机与堆肥箱。','dim')]);
    if(shop.kind==='kitchen') pages.push([para('收获之后'),row('小麦','磨粉 → 面包 → 早餐供货'),row('黄豆','豆浆与豆渣 → 豆腐菜饭 / 豆渣饼'),row('草莓与番茄','果酱、烩菜与茶歇'),row('食堂订单','可在供货箱交付自产食材'),para('种菜、加工与食堂供货已打通；豆渣还可做饼或回田堆肥。','dim')]);
    this.card.show({title:shop.name,tag:shop.alias,pages,actions:shop.kind==='forge'?[{label:'农具试用台',keep:true,run:()=>this.demo(shop)}]:
      [{label:'设备演示',keep:true,run:()=>{this.sound(shop.kind==='machines'?'machine':shop.kind==='seeds'?'water':'hoe');this.card.show({title:shop.name,tag:'设备展示',pages:[pages[1] ?? pages[0]],actions:[{label:'返回',keep:true,run:()=>this.open(shop)}]});}}]});
  }

  demo(shop:FarmWork){
    const root=document.createElement('div');root.className='farm-tool-demo';root.addEventListener('click',e=>e.stopPropagation());
    for(const type of ['keydown','keyup'])root.addEventListener(type,e=>{if((e as KeyboardEvent).key!=='Escape')e.stopPropagation();});
    const label=document.createElement('label');label.textContent='试用工具 ';label.className='farm-tool-label';
    const select=document.createElement('select');select.setAttribute('aria-label','试用工具等级');
    FARM_HOE_GRADES.forEach((g,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=`${g.name} · 最多 ${g.w*g.h} 格`;select.append(o);});
    label.append(select);
    const canvas=document.createElement('canvas');canvas.width=336;canvas.height=260;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','试用田：按住蓄力，松开翻土');
    const status=para('按住蓄力，松开落锄。这里是试用田，不消耗物品。');status.setAttribute('aria-live','polite');
    const controls=document.createElement('div');controls.className='farm-tool-controls';
    const hold=document.createElement('button');hold.className='btn';hold.type='button';hold.textContent='按住蓄力 · 松开落锄';
    const one=document.createElement('button');one.className='btn';one.type='button';one.textContent='演示最大范围';
    const reset=document.createElement('button');reset.className='btn';reset.type='button';reset.textContent='整平试用田';
    controls.append(hold,one,reset);root.append(label,canvas,status,controls);
    let down=false,start=0,grade=0,frame=0,impactAt=-9999,chargeSaid=-1;
    const cancel=()=>{down=false;hold.setAttribute('aria-pressed','false');};
    const visibility=()=>{if(document.hidden)cancel();};
    const cleanup=()=>{cancel();cancelAnimationFrame(frame);window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',visibility);};
    window.addEventListener('blur',cancel);document.addEventListener('visibilitychange',visibility);
    let filled=new Set<string>(),resultCells:{x:number;y:number}[]=[];
    const c=canvas.getContext('2d')!;c.imageSmoothingEnabled=false;
    const cells=(g:number)=>{const {w,h}=FARM_HOE_GRADES[g];return Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>({x:4-Math.floor(w/2)+x,y:6-y}))).flat();};
    const finish=(g=grade)=>{
      if(!down && g<0)return;down=false;grade=g;hold.setAttribute('aria-pressed','false');impactAt=performance.now();resultCells=cells(g);this.sound('hoe',g);
      status.textContent=`${FARM_HOE_GRADES[Number(select.value)].name}：本次翻开 ${resultCells.length} 格。短按仍可只翻一格。`;
    };
    const begin=()=>{if(down)return;down=true;start=performance.now();grade=0;chargeSaid=-1;hold.setAttribute('aria-pressed','true');};
    const end=()=>{if(down)finish();hold.setAttribute('aria-pressed','false');};
    hold.addEventListener('pointerdown',e=>{e.preventDefault();hold.setPointerCapture(e.pointerId);begin();});
    hold.addEventListener('pointerup',e=>{e.preventDefault();end();});
    hold.addEventListener('pointercancel',()=>{down=false;hold.setAttribute('aria-pressed','false');status.textContent='已取消蓄力。';});
    hold.addEventListener('lostpointercapture',cancel);
    hold.addEventListener('keydown',e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();e.stopPropagation();begin();}});
    hold.addEventListener('keyup',e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();e.stopPropagation();end();}});
    hold.addEventListener('blur',()=>{down=false;hold.setAttribute('aria-pressed','false');});
    one.addEventListener('click',()=>finish(Number(select.value)));
    reset.addEventListener('click',()=>{filled=new Set();resultCells=[];impactAt=-9999;status.textContent='试用田已整平。';});
    select.addEventListener('change',()=>{down=false;grade=0;filled=new Set();resultCells=[];status.textContent='已换工具。按住可逐档扩大范围，也可直接演示最大范围。';});
    const draw=(now:number)=>{
      if(!root.isConnected || root.closest<HTMLElement>('#card')?.hidden){cleanup();return;}
      if(down){grade=Math.min(Number(select.value),Math.floor((now-start)/380));if(grade!==chargeSaid){chargeSaid=grade;this.sound('charge',grade);status.textContent=`蓄力 ${cells(grade).length} 格 · 松开执行`;}}
      c.fillStyle='#40382b';c.fillRect(0,0,336,260);
      c.fillStyle='#9fa66b';c.fillRect(6,6,324,245);
      const preview=new Set(down?cells(grade).map(q=>`${q.x},${q.y}`):[]);
      for(let y=0;y<7;y++)for(let x=0;x<9;x++){
        const key=`${x},${y}`,index=resultCells.findIndex(q=>q.x===x&&q.y===y);
        if(index>=0&&now-impactAt>index*14)filled.add(key);
        const px=16+x*34,py=12+y*29;
        c.fillStyle=filled.has(key)?'#81552f':'#b19c69';c.fillRect(px,py,31,26);
        if(filled.has(key)){c.fillStyle='#af7a47';c.fillRect(px+2,py+5,27,2);c.fillRect(px+2,py+17,27,2);c.fillStyle='#563d28';c.fillRect(px+5,py+11,21,2);}
        if(preview.has(key)){c.strokeStyle='#fff0b1';c.lineWidth=2;c.strokeRect(px+1,py+1,29,24);}
        if(index>=0&&now-impactAt-index*14>=0&&now-impactAt-index*14<230){const age=(now-impactAt-index*14)/230;c.fillStyle='#dab47c';for(let k=0;k<3;k++)c.fillRect(px+4+k*10,py-4-Math.sin(age*Math.PI)*9,3,3);}
      }
      const swing=now-impactAt<180?Math.sin((now-impactAt)/180*Math.PI)*7:0;
      c.fillStyle='#4c3726';c.fillRect(164,225+Math.round(swing),5,22);c.fillStyle='#cad2c5';c.fillRect(153,221+(down?-4:Math.round(swing)),23,5);
      canvas.dataset.tilled=String(filled.size);canvas.dataset.grade=String(grade);
      frame=requestAnimationFrame(draw);
    };
    this.card.show({title:'农具试用台',tag:'试用 · 不扣费',pages:[[root]],actions:[{label:'返回工坊',keep:true,run:()=>{cleanup();this.open(shop);}}]});
    frame=requestAnimationFrame(draw);
  }
}
