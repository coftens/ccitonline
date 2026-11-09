import { readFileSync } from 'node:fs';
import type { StudentMismatchReason } from '@cziu/shared';

export const normalizeStudentName = (name: string) => name.normalize('NFKC').replace(/\s+/gu, '');
export const normalizeStudentId = (sid: string) => sid.normalize('NFKC').replace(/\s+/gu, '').toUpperCase();
// The supplied school export includes one rare glyph encoded in Unicode's private-use area.
export const validStudentName = (name: string) => /^[\p{L}\p{M}\p{Co}·・.'-]{2,20}$/u.test(name);
export const validStudentId = (sid: string) => /^[A-Z0-9]{6,20}$/.test(sid);

/** Private server-only reference data. Never return its rows through an API. */
export class StudentRoster {
  private readonly names = new Map<string, Set<string>>();
  constructor(entries: { name: string; sid: string }[] = []) {
    for (const entry of entries) {
      if (typeof entry?.name !== 'string' || typeof entry.sid !== 'string') throw new Error('Invalid student roster row');
      const name = normalizeStudentName(entry.name), sid = normalizeStudentId(entry.sid);
      if (!validStudentName(name) || !validStudentId(sid)) throw new Error('Invalid student roster identity format');
      const names = this.names.get(sid) ?? new Set<string>();
      names.add(name); this.names.set(sid, names);
    }
  }
  get size() { return this.names.size; }
  match(name: string, sid: string): 'matched' | StudentMismatchReason {
    if (!this.size) return 'unavailable';
    const names = this.names.get(normalizeStudentId(sid));
    if (!names) return 'not_found';
    if (names.size !== 1) return 'ambiguous';
    return names.has(normalizeStudentName(name)) ? 'matched' : 'name_mismatch';
  }
}

export function loadStudentRoster(file: string): StudentRoster {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    if (data?.version !== 1 || !Array.isArray(data.students) || data.students.length > 200_000) throw new Error('Invalid roster schema');
    const roster = new StudentRoster(data.students);
    console.log(`[students] private roster loaded: ${roster.size} student IDs`);
    return roster;
  } catch {
    // Preserve manual review if a roster is missing or malformed; never auto-approve on failure.
    console.warn('[students] roster unavailable; manual review remains available');
    return new StudentRoster();
  }
}
