import {FARM_FIRST_SUPPLY,farmIngredientCount,type FarmFirstSupplyState} from '@cziu/shared';
import {itemImg} from '../art/items';
import {h,btn} from './Sheet';

export function farmFirstSupplyPanel(state:FarmFirstSupplyState,bag:Record<string,number>,busy:boolean,actions:{talk?():void;deliver():void;mix():void;garden():void;orders?():void;eat():void;close():void}){
 const count=farmIngredientCount(bag,'crop_cabbage'),title=state.mealMade?'第一次备菜完成':state.delivered?'留两份，拌个试吃餐':'备菜架缺4份白菜';
 const close=btn('×',actions.close);close.classList.add('canteen-close');close.setAttribute('aria-label','关闭');
 const heading=h('div.canteen-heading',null,itemImg(state.mealMade?FARM_FIRST_SUPPLY.meal:'crop_cabbage',true,2),h('div.canteen-title',null,h('b.longer',null,title),h('small',null,'一次体验 · 不占每日委托')),close);
 const body=h('div.canteen-stock',null,h('p.canteen-caption',null,!state.claimed?'去实践园领农具。入口样田浇水后45秒成熟，一株收6份。':!state.delivered?'把4份白菜放上架，余下2份留给自己。':!state.mealMade?'用2份白菜拌1份清爽拌菜。这次的番茄和调味由食堂提供。':(bag[FARM_FIRST_SUPPLY.meal]??0)>0?'拌菜已做好，可留在背包，也可以现在尝一口。':'试吃餐已用完。下次可以到丰收加工坊制作料理。'));
 const choice=(label:string,run:()=>void,disabled=false)=>{const b=btn('',run);b.append(h('b',null,label));b.classList.add('canteen-choice');b.disabled=busy||disabled;return b;};
 const main=!state.claimed?choice('去实践园领农具',actions.garden):!state.delivered?choice(count>=4?'补上4份白菜':`还差${4-count}份，去样田看看`,count>=4?actions.deliver:actions.garden):!state.mealMade?choice(count>=2?'用2份白菜拌试吃餐':`还差${2-count}份白菜`,actions.mix,count<2):choice('尝一口清爽拌菜',actions.eat,(bag[FARM_FIRST_SUPPLY.meal]??0)<1);main.classList.add('primary');
 return[heading,body,h('div.canteen-choices',null,main,...(actions.talk?[choice('聊聊备菜',actions.talk)]:[]),...(actions.orders?[choice('日常采购',actions.orders)]:[]))];
}
