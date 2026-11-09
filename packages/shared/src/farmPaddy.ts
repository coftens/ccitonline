/** Campus adaptation: a shallow ecological channel outside the original 94×50 planting boundary. */
export const FARM_PADDY_RULES={range:3,growthMultiplier:.75} as const;
export const FARM_ECO_CHANNEL={name:'实践园生态水沟',x:140,y:210.5,width:68,height:1,sourceCells:{c:6,r:50,cols:34,rows:1}} as const;
/** Only a mapped field channel counts. Buckets, greenhouse troughs and other facilities never do. */
export function farmRiceIrrigated(c:number,r:number):boolean{
  if(!Number.isInteger(c)||!Number.isInteger(r)||c<0||c>=94||r<0||r>=50)return false;
  const source=FARM_ECO_CHANNEL.sourceCells,dx=Math.max(source.c-c,0,c-(source.c+source.cols-1)),dy=Math.max(source.r-r,0,r-(source.r+source.rows-1));
  return Math.max(dx,dy)<=FARM_PADDY_RULES.range;
}
export const farmPaddyGrowthMultiplier=(crop:string,c:number,r:number)=>(crop==='rice'||crop==='taro')&&farmRiceIrrigated(c,r)?crop==='taro'?.7:FARM_PADDY_RULES.growthMultiplier:1;
