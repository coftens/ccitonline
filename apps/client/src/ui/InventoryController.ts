import {inventoryContainerKey,isInventoryTool,type InventoryContainer,type InventoryContainerState,type InventoryMessage,type InventoryMsg,type InventoryState,type SelfState} from '@cziu/shared';
import {note} from './Card';

interface Hooks {self():SelfState|null;online():boolean;context():string;send(m:InventoryMsg):void;apply(bag:InventoryState,containers:InventoryContainerState[]):void;sound?(chest:boolean):void}
/** Request-bound authority cache. Neither drag ghosts nor sorting mutate a local inventory. */
export class InventoryController {
 private readonly containers=new Map<string,InventoryContainerState>();private readonly requests=new Map<string,{acct:number;context:string;at:number;write:boolean;keys:string[]}>();private acct:number|null=null;private context='';
 constructor(private readonly hooks:Hooks){}
 get busy(){return [...this.requests.values()].some(r=>r.write&&performance.now()-r.at<7000);}
 get online(){return this.hooks.online();}
 state(container:InventoryContainer):InventoryState|undefined{this.update();return container.kind==='bag'?this.hooks.self()?.inventory:this.containers.get(inventoryContainerKey(container));}
 snapshot(container:InventoryContainer){return container.kind==='chest'?this.containers.get(inventoryContainerKey(container)):undefined;}
 update(){const acct=this.hooks.self()?.acct??null,context=this.hooks.context();if(acct!==this.acct||context!==this.context||!this.hooks.online()){this.requests.clear();this.containers.clear();this.acct=acct;this.context=context;}for(const[rid,r]of this.requests)if(performance.now()-r.at>7000){this.requests.delete(rid);for(const key of r.keys)this.containers.delete(key);}}
 request(message:Omit<Extract<InventoryMsg,{op:'state'}>,'rid'>|Omit<Extract<InventoryMsg,{op:'swap'}>,'rid'>|Omit<Extract<InventoryMsg,{op:'transfer'}>,'rid'>|Omit<Extract<InventoryMsg,{op:'sort'}>,'rid'>|Omit<Extract<InventoryMsg,{op:'chest-style'}>,'rid'>){
  this.update();const self=this.hooks.self();if(!self||!this.hooks.online()||message.op!=='state'&&this.busy)return false;
  const addressed=message.op==='state'?message.containers??[]:message.op==='swap'||message.op==='transfer'?[message.source.container,message.target.container]:[message.container],keys=addressed.filter(c=>c.kind==='chest').map(inventoryContainerKey);
  const rid=crypto.randomUUID();this.requests.set(rid,{acct:self.acct,context:this.context,at:performance.now(),write:message.op!=='state',keys});this.hooks.send({...message,rid} as InventoryMsg);return true;
 }
 receive(m:InventoryMessage){this.update();const r=this.requests.get(m.rid),self=this.hooks.self();if(!r||!self||r.acct!==self.acct||r.context!==this.hooks.context()||!this.hooks.online())return;this.requests.delete(m.rid);const returned=new Set(m.containers.map(c=>inventoryContainerKey(c.container)));for(const key of r.keys)if(!returned.has(key))this.containers.delete(key);for(const c of m.containers){const key=inventoryContainerKey(c.container);if(c.revision>=(this.containers.get(key)?.revision??-1))this.containers.set(key,c);}
  if(m.bag&&m.bag.revision>=(self.inventory?.revision??-1))this.hooks.apply(m.bag,m.containers);else this.hooks.apply(self.inventory??{revision:0,slots:[]},m.containers);
  if(m.accepted&&r.write)this.hooks.sound?.(r.keys.length>0);
  if(!m.accepted&&m.reason)note(m.reason);window.dispatchEvent(new Event('inventory-confirmed'));
 }
 clear(){this.requests.clear();this.containers.clear();}
}
export const inventoryTotals=(state:InventoryState)=>{const bag:Record<string,number>={};for(const s of state.slots)if(s&&s.count>0&&!isInventoryTool(s.item))bag[s.item]=(bag[s.item]??0)+s.count;return bag;};
