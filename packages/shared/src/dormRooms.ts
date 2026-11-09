import type { InteriorRoom } from './interior';

export interface DormRoomRef { b: string; f: number; room: number }
export interface DormRoomNumber { room: number; number: string; revision: number; editor: string; at: number }
export type DormRoomRequest = DormRoomRef & { t: 'dorm-number'; request: string; number: string; revision: number };
export type DormRoomMessage =
  | { t: 'dorm-rooms'; b: string; f: number; rooms: DormRoomNumber[] }
  | { t: 'dorm-number-result'; request: string; ok: boolean; error?: string };

export const isRoomNumber = (value: unknown): value is string => typeof value === 'string' && /^[0-9]{3}$/.test(value);
/** Authored numeric dorm names identify student rooms; named service rooms are never editable. */
export function isStudentDorm(b: string, f: number, room: InteriorRoom): boolean {
  const [type, name] = room.f[Math.min(f, room.f.length - 1)] ?? [];
  return /^dorm_(?:[1-6]|[89]|1[0-2])$/.test(b) && type === 'dorm' && /^[0-9]+$/.test(name ?? '');
}
