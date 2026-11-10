/** Public cart motion is cosmetic. Inventory and harvest receipts still belong to normal farming. */
export interface FarmCartMotion {x:number;y:number;dir:number;pushing:boolean;moving:boolean}
export type FarmCartPeerMsg={t:'farmCartPeer';motion:FarmCartMotion|null};
export interface FarmCartPeerView extends FarmCartMotion {actor:number;baskets:number;crop:string|null;unload:number}
export interface FarmCartPeerMessage {t:'farmCartPeer';owner:number;at:number;cart:FarmCartPeerView|null}
