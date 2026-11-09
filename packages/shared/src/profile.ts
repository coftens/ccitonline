export const GENDERS = ['male', 'female', 'undisclosed'] as const;
export type Gender = typeof GENDERS[number];
export const GENDER_NAME: Record<Gender, string> = { male: '男', female: '女', undisclosed: '不愿透露' };
export const isGender = (value: unknown): value is Gender => GENDERS.some(gender => gender === value);

/** Owner-only account information, also used when a profile changes on another device. */
export interface AccountProfile {
  id: number;
  user: string;
  name: string;
  gender: Gender;
  title: string;
  created: number;
  stamps: Record<string, number>;
}
