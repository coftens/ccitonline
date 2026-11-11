import { readFileSync } from 'node:fs';
import { withTextBoundaries } from './playerText';

// Only known invisible joiners are ignored. Whitespace, punctuation and line separators remain.
const INVISIBLE_JOINERS = /[\u00ad\u034f\u200b-\u200d\u2060\ufeff]/gu;
const normalize = (text: string) => withTextBoundaries(text).replace(INVISIBLE_JOINERS, '').normalize('NFKC').toLowerCase();
interface TrieNode { next: Map<string, TrieNode>; terminal: boolean }
const node = (): TrieNode => ({ next: new Map(), terminal: false });
interface Unit { char: string; first: number; last: number; offset: number }

/** Literal word/phrase filter. ICU word boundaries prevent hits inside ordinary Chinese/Latin words. */
export class WordFilter {
  private readonly root = node();
  private readonly graphemes = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });
  private readonly words = new Intl.Segmenter('zh-CN', { granularity: 'word' });
  readonly size: number;

  constructor(path: string) {
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      throw new Error(`[filter] Cannot read word list: ${path}; refusing to start without moderation`);
    }
    const entries = new Set(text
      .split(/\r?\n/)
      .map(w => w.trim())
      .filter(w => w && !w.startsWith('#'))
      .map(normalize));
    entries.delete('');
    if (!entries.size) throw new Error('[filter] Word list is empty; refusing to start without moderation');
    this.size = entries.size;
    for (const word of entries) {
      let at = this.root;
      for (const char of word) {
        let child = at.next.get(char);
        if (!child) { child = node(); at.next.set(char, child); }
        at = child;
      }
      at.terminal = true;
    }
  }

  private inspect(text: string) {
    const chars = [...text], units: Unit[] = [];
    let first = 0, offset = 0, normalized = '';
    // Map NFKC expansions back to whole original graphemes, including hidden characters within hits.
    for (const { segment } of this.graphemes.segment(text)) {
      const last = first + [...segment].length;
      for (const char of normalize(segment)) {
        units.push({ char, first, last, offset });
        normalized += char; offset += char.length;
      }
      first = last;
    }
    const starts = new Set<number>(), ends = new Set<number>();
    for (const part of this.words.segment(normalized)) if (part.isWordLike) {
      starts.add(part.index); ends.add(part.index + part.segment.length);
    }
    const hit = new Uint8Array(chars.length);
    let found = false;
    for (let at = 0; at < units.length; at++) {
      if (!starts.has(units[at].offset)) continue;
      let branch = this.root;
      for (let end = at; end < units.length; end++) {
        const child = branch.next.get(units[end].char);
        if (!child) break;
        branch = child;
        if (branch.terminal && ends.has(units[end].offset + units[end].char.length)) {
          hit.fill(1, units[at].first, units[end].last);
          found = true;
        }
      }
    }
    return { chars, hit, found };
  }

  has(text: string): boolean { return this.inspect(text).found; }

  clean(text: string): string {
    const { chars, hit } = this.inspect(text);
    return chars.map((c, i) => (hit[i] ? '*' : c)).join('');
  }
}
