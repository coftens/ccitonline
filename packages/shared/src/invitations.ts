/** Registration rewards and invitation eligibility; only the server awards items. */
export const INVITATION_REQUIRED_SECONDS = 600;
export const REGISTRATION_GIFT: Readonly<Record<string, number>> = { bread: 1, water: 2, farm_wood: 4, farm_fiber: 2 };
export const INVITED_REGISTRATION_BONUS: Readonly<Record<string, number>> = { farm_bread: 1, farm_wood: 2 };
export const INVITER_REWARD: Readonly<Record<string, number>> = { farm_bread: 1, farm_fiber: 2 };

export interface InvitationState {
  eligible: boolean;
  playedSeconds: number;
  /** Eligibility requires strictly more than this many lifetime online seconds. */
  requiredSeconds: number;
  code: string | null;
  invitedCount: number;
  /** Reward for the inviter per successful new registration, not a cumulative total. */
  reward: Record<string, number>;
}

export interface RegistrationGift {
  items: Record<string, number>;
  invited: boolean;
  inviterName?: string;
  seen: boolean;
}

export interface InvitationPreview { valid: boolean; inviterName?: string }
export interface RegistrationInvite { invite?: string }
