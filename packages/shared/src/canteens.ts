export const CANTEEN_NAMES: Record<string, string> = { canteen1: '第一食堂', canteen2: '第二食堂' };
export interface CanteenShop {
  id: number; place: string; floor: number; name: string; note: string; active: number;
  avg: number; n: number; satisfied: number;
}
export interface CanteenReview { id: number; name: string; stars: number; text: string; at: number; region: string }
export interface CanteenDetail {
  shop: CanteenShop; reviews: CanteenReview[]; total: number; page: number;
  mine: (CanteenReview & { day: string; hidden: number }) | null; canEdit: boolean;
}
export interface CanteenRequest {
  id: number; place: string; floor: number; name: string; note: string; at: number;
  status: 'pending' | 'approved' | 'rejected'; reply: string;
}
