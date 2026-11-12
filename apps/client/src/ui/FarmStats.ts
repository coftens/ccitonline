import {FARM_STATS_RULES,ITEM_BY_ID,type FarmStatsMsg,type FarmStatsState,type FarmSpaceStats,type FarmStockRow,type FarmStockLocation,type SelfState} from '@cziu/shared';
import {itemImg} from '../art/items';
import {Card} from './Card';
import {panelBack} from './Panels';
import {btn,h} from './Sheet';
import './FarmManagement.css';
import './FarmStats.css';

interface StatsHooks {self():SelfState|null;card:Card;login():void;online():boolean;send(message:FarmStatsMsg):void;back():void}
const storedLocations=['bag','chests','hoppers','enrichers','deviceSamples','decorations','treeReady','machineReady','harvesterOutput','millInput','millOutput'] as const;
const locationNames:Record<FarmStockLocation,string>={bag:'背包',chests:'储物箱',hoppers:'料斗',enrichers:'施肥器',deviceSamples:'设备样本',decorations:'园内布置',treeReady:'树上待采',machineReady:'机器待领',harvesterOutput:'小站收成',millInput:'磨坊待料',millOutput:'磨坊成品',processingInput:'本批已投入',plannedOutput:'预计产物'};
const itemName=(id:string)=>ITEM_BY_ID[id]?.name??id;
const sumStored=(row:FarmStockRow)=>storedLocations.reduce((n,key)=>n+(row[key]??0),0);
const time=(at:number)=>new Date(at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const number=(n:number,label:string)=>`${n} ${label}`;

/** A personal, read-only snapshot. This panel never issues inventory or production commands. */
export class FarmStatsUI {
  private account:number|null;
  private state:FarmStatsState|null=null;
  private pending:{rid:string;sentAt:number}|null=null;
  private nextRequest=0;
  private lastRequest=-Infinity;
  private nextRender=0;
  private root:HTMLElement|null=null;
  private render:(()=>void)|null=null;
  private issue='';
  private offset=0;
  private disposed=false;
  constructor(private readonly hooks:StatsHooks){this.account=hooks.self()?.acct??null;document.addEventListener('keydown',this.escape,true);}
  private readonly escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&this.opened){if(panelBack()){event.preventDefault();event.stopImmediatePropagation();return;}this.close();}};
  private get opened(){return !!this.root?.isConnected&&this.hooks.card.open;}
  open():boolean{
    if(this.disposed)return false;
    const acct=this.hooks.self()?.acct??null;if(acct===null){this.hooks.login();return true;}
    if(acct!==this.account){this.reset();this.account=acct;}
    this.close();this.issue='';this.build();this.nextRequest=0;this.request();return true;
  }
  receive(message:FarmStatsState){
    if(this.disposed||message.scope!=='own'||message.acct!==this.hooks.self()?.acct||message.acct!==this.account||message.rid!==this.pending?.rid)return;
    this.pending=null;
    if(message.available){
      if(this.state&&message.at<this.state.at){this.issue='收到较早记录，正在重新核对。';this.nextRequest=performance.now()+1000;this.render?.();return;}
      this.state=message;this.offset=message.at-Date.now();this.issue='';this.nextRequest=performance.now()+Math.min(FARM_STATS_RULES.refreshMs,message.nextChangeAt?Math.max(500,message.nextChangeAt-message.at):FARM_STATS_RULES.refreshMs);
    }else{
      this.issue=message.reason??'暂时无法读取农事记录。';
      if(message.retryAfterMs!==undefined)this.nextRequest=performance.now()+Math.max(500,message.retryAfterMs);
      else {this.state=null;this.nextRequest=performance.now()+FARM_STATS_RULES.refreshMs;}
    }
    this.render?.();
  }
  markDirty(){if(this.opened)this.nextRequest=Math.min(this.nextRequest||Infinity,performance.now()+550);}
  update(){
    if(this.disposed)return;const acct=this.hooks.self()?.acct??null;
    if(acct!==this.account){this.reset();this.account=acct;}
    if(!this.root)return;if(!this.opened){this.close();return;}
    if(!this.hooks.online()){this.pending=null;if(this.issue!=='连接中断，记录暂未更新。'){this.issue='连接中断，记录暂未更新。';this.render?.();}return;}
    if(document.hidden)return;
    const now=performance.now();
    if(this.pending&&now-this.pending.sentAt>=5000){this.pending=null;this.issue='尚未收到农事记录，正在重试。';this.nextRequest=now;}
    if(!this.pending&&now>=this.nextRequest)this.request();
    if(now>=this.nextRender){this.nextRender=now+1000;this.render?.();}
  }
  reset(){this.close();this.state=null;this.pending=null;this.issue='';this.offset=0;this.nextRequest=0;this.lastRequest=-Infinity;}
  private close(){const own=!!this.root?.isConnected;this.root?.remove();this.root=null;this.render=null;this.pending=null;this.nextRequest=0;if(own)this.hooks.card.hide();document.getElementById('card')?.classList.remove('farm-stats-card');}
  private request(){
    if(!this.opened||document.hidden||this.pending)return;
    if(!this.hooks.online()){this.issue='连接中断，记录暂未更新。';this.render?.();return;}
    const now=performance.now(),remaining=FARM_STATS_RULES.minRequestMs-(now-this.lastRequest);if(remaining>0){this.nextRequest=now+remaining;return;}
    const rid=crypto.randomUUID();this.pending={rid,sentAt:now};this.lastRequest=now;this.nextRequest=now+FARM_STATS_RULES.refreshMs;this.hooks.send({t:'farmStats',op:'state',rid});this.render?.();
  }
  private build(){
    const root=h('div.farm-stats-panel'),scope=h('p.farm-stats-scope',null,'我的农田与温室 · 仅查看本账号记录'),notice=h('p.farm-stats-notice',{role:'status','aria-live':'polite','aria-atomic':'true'}),updated=h('span.farm-stats-updated');
    const refresh=btn('刷新',()=>{this.nextRequest=0;this.request();});refresh.classList.add('farm-stats-refresh');
    const back=btn('返回管理',()=>{this.close();this.hooks.back();});back.classList.add('farm-stats-back');
    const banner=h('div.farm-stats-meta',null,updated,back,refresh),summary=h('div.farm-stats-summary',{'aria-label':'当前农事摘要'});
    const metrics=[['成熟作物','株'],['需要浇水','株'],['机器待领','台']].map(([label,unit])=>{const value=h('b',null,'—'),node=h('div',null,h('span',null,label),h('div',null,value,h('small',null,unit)));summary.append(node);return value;});
    const extras=h('p.farm-stats-extra'),content=h('div.farm-stats-content');root.append(scope,banner,notice,summary,extras,content);
    const field=this.spacePanel('露天农田'),greenhouse=this.spacePanel('温室');
    const places=h('div.farm-stats-spaces',null,field.root,greenhouse.root),mill=h('details.farm-stats-section'),millSummary=h('summary',null,h('span',null,'丰收磨坊'),h('small')),millBody=h('div.farm-stats-lines');mill.append(millSummary,millBody);
    const stockSection=h('section.farm-stats-stock'),stockTitle=h('h3',null,'物品在哪里'),search=h('input',{type:'search',placeholder:'查找物品','aria-label':'查找农事物品',autocomplete:'off'}),stockHint=h('p.farm-stats-copy',null,'背包外物品需到现场取回'),stockList=h('div.farm-stats-items'),stockEmpty=h('p.farm-stats-copy');
    const stockRows=new Map<string,{root:HTMLDetailsElement;summary:HTMLElement;counts:HTMLElement;body:HTMLElement;row:FarmStockRow}>();
    const processing=h('details.farm-stats-section'),processingSummary=h('summary',null,h('span',null,'正在加工的物料'),h('small')),processingBody=h('div.farm-stats-processing'),processingHint=h('p.farm-stats-copy',null,'原料已投入 · 产物未入库');processing.append(processingSummary,processingHint,processingBody);
    const dorm=h('section.farm-stats-section'),dormBody=h('div.farm-stats-lines');dorm.append(h('h3',null,'宿舍私人盆栽'),dormBody);
    const harvesters=h('section.farm-stats-section'),harvesterBody=h('div.farm-stats-lines');harvesters.append(h('h3',null,'连续收获小站'),harvesterBody);
    stockSection.append(stockTitle,search,stockHint,stockList,stockEmpty);content.append(places,dorm,harvesters,mill,stockSection,processing);
    let spacesShape='',millShape='',stockShape='',processingShape='';
    const filter=()=>{const query=search.value.trim().toLocaleLowerCase();let shown=0;for(const [id,row]of stockRows){const visible=!query||itemName(id).toLocaleLowerCase().includes(query)||id.toLowerCase().includes(query);row.root.hidden=!visible;if(visible)shown++;}stockEmpty.hidden=shown>0;stockEmpty.textContent=query?'未找到物品':'暂无物品';};
    search.addEventListener('input',filter);
    const render=()=>{
      const state=this.state,available=!!state?.available;
      notice.hidden=!this.issue&&!this.pending;notice.textContent=this.issue||(!state?'正在读取农事…':this.pending?'更新中 · 当前为上次记录':'');notice.classList.toggle('warn',!!this.issue);
      updated.textContent=state?`更新于 ${time(state.at)}`:'尚未取得记录';refresh.disabled=!!this.pending||!this.hooks.online();
      summary.hidden=extras.hidden=content.hidden=!available;
      if(!state)return;
      const spaces=[state.spaces.field,state.spaces.greenhouse].filter((s):s is FarmSpaceStats=>!!s),ready=spaces.reduce((n,s)=>n+s.plots.ready+s.pots.ready,0),dry=spaces.reduce((n,s)=>n+s.plots.dryGrowing+s.pots.dryGrowing,0),machines=spaces.reduce((n,s)=>n+s.machines.ready,0);
      [ready,dry,machines].forEach((n,i)=>{metrics[i].textContent=String(n);metrics[i].parentElement!.parentElement!.classList.toggle('attention',n>0);});
      const fruit=spaces.reduce((n,s)=>n+s.trees.readyTrees,0),fruitUnits=spaces.reduce((n,s)=>n+s.trees.fruitUnits,0),tea=spaces.reduce((n,s)=>n+s.tea.readyBushes,0),leaves=spaces.reduce((n,s)=>n+s.tea.leafUnits,0),bees=spaces.reduce((n,s)=>n+s.bees.ready,0),withered=spaces.reduce((n,s)=>n+s.plots.withered+s.pots.withered,0);
      const giants=spaces.reduce((n,s)=>n+(s.giants?.total??0),0);
      const woodReady=spaces.reduce((n,s)=>n+(s.woodland?.readyPrune??0),0),woodBlocked=spaces.reduce((n,s)=>n+(s.woodland?.blocked??0),0),tappersReady=spaces.reduce((n,s)=>n+(s.woodland?.tappersReady??0),0),resourcesReady=spaces.reduce((n,s)=>n+(s.resources?.ready??0),0);
      const reminders=[giants?`${giants} 颗巨型作物待开采`:'',fruit?`果树 ${fruit} 棵可采，共 ${fruitUnits} 果`:'',tea?`茶丛 ${tea} 株可采，共 ${leaves} 叶`:'',bees?`${bees} 箱蜂蜜待收`:'',resourcesReady?`园艺资源 ${resourcesReady} 台待领`:'',tappersReady?`育林采集器 ${tappersReady} 台待领`:'',woodReady?`育林树 ${woodReady} 棵可修枝`:'',woodBlocked?`${woodBlocked} 棵育林幼树受阻`:'',withered?`${withered} 株枯萎待清理`:''].filter(Boolean);extras.textContent=reminders.join(' · ');extras.hidden=!extras.textContent;
      const shape=JSON.stringify([state.spaces,state.greenhouseOwned]);if(shape!==spacesShape){spacesShape=shape;field.render(state.spaces.field);greenhouse.render(state.greenhouseOwned?state.spaces.greenhouse:null);}
      const m=state.mill,mshape=JSON.stringify(m);if(mshape!==millShape){millShape=mshape;const small=millSummary.querySelector('small')!;small.textContent=!m?'暂无记录':m.state==='working'?'有一批加工中':m.state==='awaitingOutputSpace'?'待腾出成品仓':m.outputUsedSlots?`${m.outputUsedSlots} 格成品待领`:'空闲';millBody.replaceChildren();
        if(m){this.line(millBody,'待加工仓',`${m.inputUsedSlots} / ${m.inputSlots} 格 · ${m.inputUnits} 份原料`);this.line(millBody,'成品仓',`${m.outputUsedSlots} / ${m.outputSlots} 格 · ${m.outputUnits} 份成品`);if(m.state!=='idle')this.line(millBody,'本批',`${m.batchInputUnits} 份已投入 → 预计 ${m.batchOutputUnits} 份`);millBody.append(h('p.farm-stats-copy',null,m.state==='awaitingOutputSpace'?'成品仓已满 · 需领取成品':'不自动续批'));}
        else millBody.append(h('p.farm-stats-copy',null,'尚未取得磨坊记录。'));
      }
      const d=state.dorm;dorm.hidden=!d?.pots;dormBody.replaceChildren();if(d?.pots){this.line(dormBody,'桌沿盆栽',`${d.pots} 盆 · 空盆 ${d.empty} / 生长 ${d.growing} / 成熟 ${d.ready}`);this.line(dormBody,'照料',`干盆 ${d.dryGrowing} / 枯株 ${d.withered} · 茶叶 ${d.leafUnits} 片`);if(d.unavailable)this.line(dormBody,'待恢复',`${d.unavailable} 盆桌位暂不可用，可到本人实践园入口搬回`);for(const source of d.readySources)this.line(dormBody,'宿舍待采',`${itemName(source.item)}${source.count?` × ${source.count}`:''}`);}
      const hs=state.harvesters;harvesters.hidden=!hs?.stations;harvesterBody.replaceChildren();if(hs?.stations){this.line(harvesterBody,'小站',`${hs.stations} 座 · 开启 ${hs.enabled} 座`);this.line(harvesterBody,'剩余电量',`${hs.energy} 次采收`);this.line(harvesterBody,'站内收成',`${hs.outputSlots} 格 · ${hs.outputUnits} 份`);}
      const next=state.nextChangeAt;scope.textContent=`我的露天农田${state.greenhouseOwned?'与温室':''}${d?.pots?' · 宿舍盆栽':''}${next&&next>Date.now()+this.offset?` · 下次变化约 ${time(next)}`:''}`;
      const stored=state.stock.filter(row=>sumStored(row)>0),newStockShape=JSON.stringify(stored);if(stockShape!==newStockShape){stockShape=newStockShape;const incoming=new Set(stored.map(r=>r.item));for(const[id,row]of stockRows)if(!incoming.has(id)){row.root.remove();stockRows.delete(id);}
        for(const row of stored){let entry=stockRows.get(row.item);if(!entry){const counts=h('span.farm-stats-item-counts'),label=h('span.farm-stats-item-name',null,itemName(row.item)),heading=h('summary',null,itemImg(row.item,true,2),label,counts),body=h('div.farm-stats-locations'),node=h('details.farm-stats-item',{'data-item':row.item},heading,body);entry={root:node,summary:heading,counts,body,row};stockRows.set(row.item,entry);stockList.append(node);}entry.row=row;const elsewhere=sumStored(row)-row.bag;entry.counts.textContent=[row.bag?`背包 ${row.bag}`:'',elsewhere?`另存 ${elsewhere}`:''].filter(Boolean).join(' · ');entry.body.replaceChildren(...storedLocations.filter(key=>row[key]>0).map(key=>h('div',null,h('span',null,locationNames[key]),h('b',null,`${row[key]} 份`))));}
        filter();
      }
      const inProcess=state.stock.filter(row=>row.processingInput||row.plannedOutput),newProcessingShape=JSON.stringify(inProcess);if(processingShape!==newProcessingShape){processingShape=newProcessingShape;processing.hidden=!inProcess.length;processingSummary.querySelector('small')!.textContent=`${inProcess.length} 种物料`;processingBody.replaceChildren(...inProcess.map(row=>h('div.farm-stats-process-item',null,itemImg(row.item,true,2),h('div',null,h('strong',null,itemName(row.item)),h('p',null,[row.processingInput?`已投入 ${row.processingInput} 份`:'',row.plannedOutput?`预计产出 ${row.plannedOutput} 份`:''].filter(Boolean).join(' · '))))));}
    };
    this.root=root;this.render=render;
    for(const type of ['pointerdown','pointerup','click','dblclick'])root.addEventListener(type,event=>event.stopPropagation());
    for(const type of ['keydown','keyup','keypress'])root.addEventListener(type,event=>{if((event as KeyboardEvent).key!=='Escape')event.stopPropagation();});
    const card=document.getElementById('card');card?.classList.remove('farm-card','farm-mill-card');card?.classList.add('farm-stats-card');
    this.hooks.card.show({title:'我的农事概览',tag:'只读记录',pages:[[root]],actions:[{label:'×',run:()=>this.close()}]});document.querySelector('#card-actions button')?.setAttribute('aria-label','关闭农事概览');render();const body=document.getElementById('card-body');if(body)body.scrollTop=0;
  }
  private line(root:HTMLElement,label:string,value:string){root.append(h('div.farm-stats-line',null,h('span',null,label),h('strong',null,value)));}
  private spacePanel(title:string){
    const root=h('details.farm-stats-section'),small=h('small'),summary=h('summary',null,h('span',null,title),small),body=h('div.farm-stats-lines');root.append(summary,body);
    return {root,render:(s:FarmSpaceStats|null)=>{
      body.replaceChildren();root.classList.toggle('unavailable',!s);
      if(!s){small.textContent=title==='温室'?'尚未修复':'暂无记录';body.append(h('p.farm-stats-copy',null,title==='温室'?'温室尚未修复':'尚未开启农耕'));return;}
      const ready=s.plots.ready+s.pots.ready,dry=s.plots.dryGrowing+s.pots.dryGrowing;small.textContent=[ready?`${ready} 株可收`:'',dry?`${dry} 株缺水`:'',s.machines.ready?`${s.machines.ready} 台待领`:'',s.woodland?.tappersReady?`育林 ${s.woodland.tappersReady} 桶待领`:'',s.woodland?.readyPrune?`${s.woodland.readyPrune} 棵可修枝`:'',s.woodland?.blocked?`${s.woodland.blocked} 棵育林受阻`:''].filter(Boolean).join(' · ')||'暂无急事';
      this.line(body,'地种作物',`${number(s.plots.growing,'生长')} · ${number(s.plots.ready,'成熟')} · ${number(s.plots.withered,'枯萎')}`);
      this.line(body,'空耕地',`${s.plots.sowableEmpty} 格可播${s.plots.empty>s.plots.sowableEmpty?` · ${s.plots.empty-s.plots.sowableEmpty} 格被物件占用`:''}`);
      if(s.giants?.total)this.line(body,'巨型作物',`${s.giants.total} 颗 · 占 ${s.giants.occupiedCells} 格 · 已确定 ${s.giants.yieldUnits} 份，尚未入库`);
      if(s.pots.total)this.line(body,'花盆',`${s.pots.total} 盆 · 空 ${s.pots.empty} / 生长 ${s.pots.growing} / 成熟 ${s.pots.ready} / 枯萎 ${s.pots.withered} / 茶 ${s.pots.teaHosts}`);
      if(s.trees.total){this.line(body,'果树',`${s.trees.total} 棵 · ${s.trees.readyTrees} 棵可采，共 ${s.trees.fruitUnits} 果`);if(s.trees.blocked)this.line(body,'幼树受阻',`${s.trees.blocked} 棵，检查周围八格`);}
      if(s.woodland?.total){const w=s.woodland;this.line(body,'育林树',`${w.total} 棵 · 生长 ${w.growing} / 成熟 ${w.mature} / 已施育林肥 ${w.fertilized}`);if(w.blocked)this.line(body,'育林受阻',`${w.blocked} 棵，清开幼树周围八格`);this.line(body,'成熟修枝',`${w.readyPrune} 棵可采材 · 挂桶期间不可修枝`);if(w.tappers)this.line(body,'育林采集器',`${w.tappers} 台 · ${w.tappersReady} 台待领`);}
      if(s.tea.total)this.line(body,'茶丛',`地种 ${s.tea.ground} / 盆栽 ${s.tea.potted} · ${s.tea.readyBushes} 株可采，共 ${s.tea.leafUnits} 叶`);
      if(s.woodland?.mossUnits||s.woodland?.seedUnits||s.woodland?.specialYieldUnits){const w=s.woodland;this.line(body,'树上待采',`苔藓 ${w.mossUnits} 份 · 种子 ${w.seedUnits} 颗 · 菇蕨 ${w.specialYieldUnits} 份`);}
      if(s.woodland?.total)this.line(body,'自然散种',s.woodland.naturalSeedingEnabled?`已开启 · ${s.woodland.nextSeedingAt?new Date(s.woodland.nextSeedingAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'等待下一轮'}`:'关闭');
      if(s.machines.total)this.line(body,'加工机',`${s.machines.idle} 台空闲 · ${s.machines.working} 台加工 · ${s.machines.ready} 台待领`);
      if(s.resources?.total){const r=s.resources;this.line(body,'园艺资源设备',`${r.total} 台 · ${r.empty} 台待放样本 / ${r.waiting} 台等天气 / ${r.working} 台运作 / ${r.ready} 台待领`);if(r.samples)this.line(body,'机内样本',`${r.samples} 份石英，可随晶种机回收；未计入背包`);}
      if(s.decorations){const d=s.decorations;if(d.total||d.flooring||d.hats)this.line(body,'园内布置',`${d.fences} 根栅栏 · ${d.gates} 扇门（${d.openGates} 开） · ${d.lamps} 盏灯 · ${d.flooring} 格路面 · ${d.hats} 顶装扮帽`);}
      if(s.bees.total)this.line(body,'蜂箱',`${s.bees.ready} 箱待收 · ${s.bees.working} 箱酿蜜${s.bees.winter?` · ${s.bees.winter} 箱冬停`:''}${s.bees.indoors?` · ${s.bees.indoors} 箱室内停产`:''}`);
      if(s.storage.chests)this.line(body,'储物箱',`${s.storage.chests} 个 · ${s.storage.usedSlots} / ${s.storage.totalSlots} 格已用`);
      if(s.hoppers.total){this.line(body,'料斗',`${s.hoppers.total} 台 · ${s.hoppers.usedSlots} / ${s.hoppers.totalSlots} 格已用`);const status=[s.hoppers.waitingOutput?`${s.hoppers.waitingOutput} 台等成品领取`:'',s.hoppers.noMachine?`${s.hoppers.noMachine} 台未接机器`:'',s.hoppers.needsInput?`${s.hoppers.needsInput} 台缺足量原料`:'',s.hoppers.readyToFeed?`${s.hoppers.readyToFeed} 台有料待触发`:''].filter(Boolean);if(status.length)body.append(h('p.farm-stats-copy',null,status.join(' · ')));}
      if(s.devices.sprinklers||s.devices.scarecrows)this.line(body,'田间设备',`${s.devices.sprinklers} 台喷灌 · ${s.devices.scarecrows} 个稻草人`);
      if(s.protection&&(s.devices.scarecrows||s.protection.protectedCrops||s.protection.unprotectedCrops)){
        const p=s.protection;this.line(body,'守田造型',`普通 ${p.normal} / 收藏 ${p.rare} / 豪华 ${p.deluxe}`);
        this.line(body,'作物防护',s.space==='greenhouse'?'室内仅展示':`已保护 ${p.protectedCrops} 株 · 未覆盖 ${p.unprotectedCrops} 株，不含花盆`);
        this.line(body,'本次摆放记录',`合计吓走 ${p.scaredCount} 次 · 收回清零`);
      }
      if(s.devices.enrichers)this.line(body,'施肥器',`${s.devices.enrichers} 台 · 余肥 ${s.devices.enricherUnits} 份${s.devices.emptyEnrichers?` · ${s.devices.emptyEnrichers} 台空仓`:''}`);
    }};
  }
  inspect(){return {open:this.opened,acct:this.state?.acct??null,pending:!!this.pending,at:this.state?.at??null,available:this.state?.available??false,stockRows:this.state?.stock.length??0};}
  destroy(){if(this.disposed)return;this.reset();this.disposed=true;document.removeEventListener('keydown',this.escape,true);}
}
