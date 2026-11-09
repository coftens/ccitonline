/** The old campus greenhouse is restored in the field, without a purchase or level gate. */
export const FARM_RESTORATION_RULES={wood:40,stone:30,hits:2,reach:5,hitCooldownMs:520} as const;
export const FARM_RESTORATION_NODES={
  vine_west:{name:'西侧藤蔓',tool:'scythe',x:298,y:207.5},
  wood_west:{name:'西侧废木',tool:'axe',x:301,y:207.5},
  wood_east:{name:'东侧废木',tool:'axe',x:305,y:207.5},
  vine_east:{name:'东侧藤蔓',tool:'scythe',x:308,y:207.5},
} as const;
export type FarmRestorationNode=keyof typeof FARM_RESTORATION_NODES;
export type FarmRestorationTarget=FarmRestorationNode|'bench';
export const FARM_RESTORATION_BENCH={x:303,y:208.5} as const;
export const farmRestorationPoint=(target:FarmRestorationTarget)=>target==='bench'?FARM_RESTORATION_BENCH:FARM_RESTORATION_NODES[target];
/** Reserve the complete visual footprint, including the northward roof projection and southern debris. */
export const farmRestorationCell=(c:number,r:number)=>Number.isInteger(c)&&Number.isInteger(r)&&c>=84&&c<=90&&r>=38&&r<=48;
export interface FarmRestorationState {
  reserved:boolean;
  phase:'site'|'clearing'|'frame'|'fixtures'|'complete';
  hits:Record<FarmRestorationNode,number>;
  wood:number;stone:number;
  deliveryDone:boolean;
  obstructionCount:number;
}
export type FarmRestorationMsg=
  | {t:'farm';op:'greenhouse-clear';target:FarmRestorationNode;tool:'axe'|'scythe';rid:string}
  | {t:'farm';op:'greenhouse-contribute';material?:'wood'|'stone';rid:string}
  | {t:'farm';op:'greenhouse-prepare'|'greenhouse-restore';rid:string};
export interface FarmRestorationEffect {
  target:FarmRestorationTarget;
  op:'prepare'|'clear'|'contribute'|'install';
  completed?:boolean;
}
