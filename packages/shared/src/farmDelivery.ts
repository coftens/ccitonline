import type {FarmOrderItems} from './farmOrderBox';
export const FARM_DELIVERY_RULES={home:{x:242,y:216},unlockHarvests:10,capacity:32,perCrate:8,reach:4,bikeBase:1000000} as const;
export const farmDeliveryBikeId=(owner:number)=>FARM_DELIVERY_RULES.bikeBase+owner;
export interface DeliveryBikeAppearance {kind:'delivery';owner:number;crates:number;count:number;line:number}
export interface FarmDeliveryCargo {tripId:string;orderId:string;title:string;place:string;items:FarmOrderItems}
export interface FarmDeliveryState {owner:number;unlocked:boolean;harvests:number;revision:number;bikeId:number;x:number;y:number;line:number;cargo:FarmDeliveryCargo|null}
export type FarmDeliveryMsg={t:'farmDelivery';op:'state';rid:string}|{t:'farmDelivery';op:'load';rid:string;revision:number;orderId:string;items:FarmOrderItems}|{t:'farmDelivery';op:'unload'|'return'|'recall';rid:string;revision:number};
export interface FarmDeliveryMessage {t:'farmDelivery';rid:string;accepted:boolean;reason?:string;state:FarmDeliveryState|null;effect?:'load'|'unload'|'return'|'recall'}
