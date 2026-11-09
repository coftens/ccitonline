/** Guozi's stage schedule and public playback state. Clock is authoritative Beijing time. */
export const BAND_RULES = { name: '果子乐队', x: 658, y: 330, fullRadius: 12, radius: 60,
  maxTracks: 20, maxBytes: 20 * 1024 * 1024, maxDuration: 12 * 60, noteMax: 200 } as const;
export interface BandSchedule { startMinute: number; endMinute: number }
export const BAND_DEFAULT_SCHEDULE: Readonly<BandSchedule> = { startMinute: 8 * 60, endMinute: 18 * 60 };
export type BandMode = 'order' | 'repeat' | 'shuffle';
export interface BandTrack { id: string; title: string; duration: number; bytes: number; url: string }
export interface BandState {
  now: number; revision: number; captain: { acct: number; name: string } | null;
  members: { acct: number; name: string }[]; tracks: BandTrack[]; mode: BandMode; enabled: boolean;
  schedule: BandSchedule; daytime: boolean; playing: boolean; current: string | null; startedAt: number; offset: number;
}
export interface BandMine {
  role: 'captain' | 'member' | 'none'; student: boolean;
  application: { kind: 'captain' | 'member'; status: 'pending' | 'rejected'; note: string; reason: string } | null;
  requests: { acct: number; name: string; note: string; at: number }[];
}
export interface BandFeedback {
  track: string; likes: number; dislikes: number; vote: number;
  comments: { id: number; name: string; text: string; at: number; hidden: boolean }[];
}
export function bandScheduleLabel(schedule: BandSchedule = BAND_DEFAULT_SCHEDULE): string {
  const time = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  return `${time(schedule.startMinute)}–${schedule.endMinute < schedule.startMinute ? '次日 ' : ''}${time(schedule.endMinute)}`;
}
export function bandDaytime(now: number, schedule: BandSchedule = BAND_DEFAULT_SCHEDULE): boolean {
  const local = new Date(now + 8 * 3600_000), minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (schedule.startMinute === schedule.endMinute) return false;
  return schedule.startMinute < schedule.endMinute ? minute >= schedule.startMinute && minute < schedule.endMinute
    : minute >= schedule.startMinute || minute < schedule.endMinute;
}
/** Seconds on the performance clock; overnight time never consumes songs, including across a restart. */
export function bandElapsed(start: number, end: number, schedule: BandSchedule = BAND_DEFAULT_SCHEDULE): number {
  const duration = (schedule.endMinute - schedule.startMinute + 1440) % 1440 * 60_000;
  const accumulated = (time: number) => {
    const local = time + 8 * 3600_000 - schedule.startMinute * 60_000, day = Math.floor(local / 86400_000), within = local - day * 86400_000;
    return day * duration + Math.min(duration, within);
  };
  return Math.max(0, (accumulated(end) - accumulated(start)) / 1000);
}
export function bandVolume(distance: number): number {
  if (!Number.isFinite(distance) || distance >= BAND_RULES.radius) return 0;
  if (distance <= BAND_RULES.fullRadius) return 1;
  const t = (distance - BAND_RULES.fullRadius) / (BAND_RULES.radius - BAND_RULES.fullRadius);
  return (1 - t) ** 2;
}
