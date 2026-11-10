import type {FarmFirstSupplyState,FarmRestorationState,FarmWork} from '@cziu/shared';
import type {StoryLine} from './StoryDialogue';

export const farmShopStory=(shop:FarmWork):StoryLine[]=>[{speaker:shop.owner.name,text:shop.owner.greeting}];
export const firstSupplyStory=(state:FarmFirstSupplyState):StoryLine[]=>state.mealMade?[
  {speaker:'食堂阿姨',text:'这份菜从你的地里来到锅里，今天你也算掌过勺啦。'},
]:state.delivered?[
  {speaker:'食堂阿姨',text:'白菜收到了。别全忙着交货，给自己也留一份。'},
  {speaker:'食堂阿姨',text:'拿两份白菜来拌个试吃餐吧，番茄和调味我这里有。'},
]:[
  {speaker:'食堂阿姨',text:'今天备菜时发现少了一筐白菜，窗口马上就要开了。'},
  {speaker:'食堂阿姨',text:'你那边要是有新收的，带四份过来就好。剩下的留着，忙完我们拌个小菜。'},
];
export const greenhouseStory=(state:FarmRestorationState|undefined):StoryLine[]=>state?.phase==='complete'?[
  {speaker:'旧温室记录',text:'漏风的玻璃补好了，水槽也重新通水。这个空了很久的小屋，又能长出东西了。'},
]:[
  {speaker:'旧温室记录',text:'门边留着一块褪色的育苗牌。这里曾经摆满了学生照料的小苗，后来窗框松了，藤蔓慢慢爬了进来。'},
  {speaker:'后勤留言',text:'骨架还能用。清出杂物，补好木架和石基；食堂收到第一批自产菜后，我们会把剩下的配件送来。'},
];
