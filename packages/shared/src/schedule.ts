/**
 * Campus clock: Beijing time, the daily regime (作息表) shown on the top bar and followed by the NPCs, and
 * the sun's elevation over Changzhou for day / night lighting.
 */

export const HOUR = 3600;
export const DAY = 86400;
/** "08:30" → seconds of day */
export const hm = (s: string): number => {
  const [h, m] = s.split(':').map(Number);
  return h * HOUR + m * 60;
};
export const fmtHM = (sec: number): string => {
  const m = Math.floor(((sec % DAY) + DAY) % DAY / 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export interface Period {
  from: number;
  to: number;
  key: 'night' | 'wake' | 'breakfast' | 'class' | 'lunch' | 'nap' | 'dinner' | 'study' | 'free';
  name: string;
  /** what the campus looks like then (regime bar tooltip) */
  hint: string;
  color: string;
}

const P = (from: string, to: string, key: Period['key'], name: string, hint: string, color: string): Period =>
  ({ from: hm(from), to: hm(to), key, name, hint, color });

/** Weekday regime. Weekends keep meals and lights-out but have no classes. */
export const REGIME: Period[] = [
  P('00:00', '06:30', 'night', '熄灯', '宿舍区安静，只有保安巡逻', '#3a4466'),
  P('06:30', '07:00', 'wake', '起床', '宿舍楼陆续亮灯', '#8ea3c9'),
  P('07:00', '08:00', 'breakfast', '早饭', '食堂门口排队，赶早八', '#f0b84a'),
  P('08:00', '11:40', 'class', '上课', '教学楼和实训楼里在上课，课间人流', '#5b8fd6'),
  P('11:40', '12:30', 'lunch', '午饭', '下课人潮涌向食堂', '#f0b84a'),
  P('12:30', '13:30', 'nap', '午休', '大多回宿舍午睡', '#9b87c9'),
  P('13:30', '17:00', 'class', '上课', '下午课，图书馆也坐满了人', '#5b8fd6'),
  P('17:00', '18:30', 'dinner', '晚饭', '饭点，田径场和球场上人多起来', '#ef9a4a'),
  P('18:30', '20:30', 'study', '晚自习', '教室和图书馆灯火通明', '#58a65c'),
  P('20:30', '22:30', 'free', '自由', '夜跑、散步、取快递', '#e48aa6'),
  P('22:30', '24:00', 'night', '熄灯', '宿舍熄灯，校园安静下来', '#3a4466'),
];

export const WEEKEND_REGIME: Period[] = REGIME.map((p) =>
  p.key === 'class' ? { ...p, key: 'free', name: '自由', hint: '周末没课，图书馆、球场和校门口人多', color: '#e48aa6' } : p,
);

/** Class bells (节次): start, end. */
export const BELLS: [number, number][] = [
  ['08:00', '08:45'], ['08:55', '09:40'], ['10:00', '10:45'], ['10:55', '11:40'],
  ['13:30', '14:15'], ['14:25', '15:10'], ['15:20', '16:05'], ['16:15', '17:00'],
].map(([a, b]) => [hm(a), hm(b)]);

export const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export interface CampusTime {
  /** days since 1970-01-01 in Beijing time */
  day: number;
  /** seconds since Beijing midnight */
  sec: number;
  /** 0 = Monday … 6 = Sunday */
  weekday: number;
  weekend: boolean;
}

export function campusTime(ms: number): CampusTime {
  const bj = ms + 8 * 3600 * 1000;
  const day = Math.floor(bj / 86400000);
  const sec = (bj - day * 86400000) / 1000;
  const weekday = (day + 3) % 7; // 1970-01-01 was a Thursday
  return { day, sec, weekday, weekend: weekday >= 5 };
}

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

/** Meteorological seasons on the Beijing calendar: Mar–May spring, Jun–Aug summer, Sep–Nov autumn, Dec–Feb winter. */
export function seasonOf(t: CampusTime): Season {
  const m = new Date(t.day * 86400000).getUTCMonth();
  return m >= 2 && m <= 4 ? 'spring' : m >= 5 && m <= 7 ? 'summer' : m >= 8 && m <= 10 ? 'autumn' : 'winter';
}

export function regimeFor(t: CampusTime): Period[] {
  return t.weekend ? WEEKEND_REGIME : REGIME;
}

export function periodAt(t: CampusTime): Period {
  const r = regimeFor(t);
  return r.find((p) => t.sec >= p.from && t.sec < p.to) ?? r[0];
}

/** Sun elevation in degrees (NOAA approximation; good to a fraction of a degree). */
export function sunElevation(ms: number, latDeg: number, lonDeg: number): number {
  const rad = Math.PI / 180;
  const jd = ms / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.0000004 * n) * rad;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = ((gmst * 15 + lonDeg) * rad - ra);
  const lat = latDeg * rad;
  return Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)) / rad;
}

/** The sun's elevation and azimuth (degrees; azimuth clockwise from north: 90 = east, 180 = south) at ms over (lat, lon). */
export function sunPosition(ms: number, latDeg: number, lonDeg: number): { elev: number; az: number } {
  const rad = Math.PI / 180;
  const n = ms / 86400000 + 2440587.5 - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.0000004 * n) * rad;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = (gmst * 15 + lonDeg) * rad - ra;
  const lat = latDeg * rad;
  const elev = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)) / rad;
  // from south, positive to the west → from north, clockwise
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) / rad + 180;
  return { elev, az: ((az % 360) + 360) % 360 };
}
