import { readFileSync } from 'node:fs';

/** Case-insensitive word filter: every hit is replaced by '*' of the same length. */
export class WordFilter {
  private readonly words: string[];

  constructor(path: string) {
    let text = '';
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      console.warn(`[filter] ${path} missing — chat is unfiltered`);
    }
    this.words = text
      .split(/\r?\n/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w && !w.startsWith('#'))
      .sort((a, b) => b.length - a.length);
  }

  clean(s: string): string {
    // ignore spacing/punctuation tricks like "傻 逼" when matching, but keep the original text
    const chars = [...s];
    const keep = chars.map((c, i) => ({ c: c.toLowerCase(), i })).filter(({ c }) => !/[\s.,，。!！?？_\-*~·]/.test(c));
    const hit = new Uint8Array(chars.length);
    for (const word of this.words) {
      const w = [...word];
      for (let at = 0; at + w.length <= keep.length; at++) {
        let ok = true;
        for (let k = 0; k < w.length && ok; k++) ok = keep[at + k].c === w[k];
        if (ok) for (let k = 0; k < w.length; k++) hit[keep[at + k].i] = 1;
      }
    }
    return chars.map((c, i) => (hit[i] ? '*' : c)).join('');
  }
}
