/** The picnic mat's catalogue entry, kept free of imports so play.ts can list it without an import cycle. */
import type {ItemDef} from './play';

export const CAMPUS_PICNIC_MAT='campus_picnic_mat',CAMPUS_PICNIC_MAT_PRICE=8;
export const CAMPUS_PICNIC_ITEMS:ItemDef[]=[
  {id:CAMPUS_PICNIC_MAT,name:'丰收野餐垫',cat:'keep',price:CAMPUS_PICNIC_MAT_PRICE,
    desc:'在校园草坪上铺开，摆一篮自种食物和一小瓶自种的花，路过的同学每人可以领一份。两小时后自动收起，没领完的食物和花回到背包。',how:'宿舍区超市购买'},
];
