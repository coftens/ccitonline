/**
 * 实物特写: what a story prop looks like when the player picks it up — a book to page through, a slip of paper to
 * unfold, an object to turn over. The story that owns the prop owns its words: the 阿信 mysteries keep theirs here in
 * the shared package (they already are), 《第八节课》 keeps its on the server and sends a prop only when it is reached.
 */
export type CloseInk = 'blue' | 'black' | 'red' | 'pencil' | 'faded' | 'chalk' | 'scratch';

/** One thing written, printed or stuck on a page. Pages are laid out top to bottom. */
export type CloseBlock =
  /** printed heading (a form's title, a newspaper's masthead) */
  | { k: 'title'; text: string; size?: number }
  /** printed text */
  | { k: 'print'; text: string; size?: number; align?: 'left' | 'center' | 'right'; bold?: boolean }
  /** handwriting; `strike` crosses out that part of the text, `tilt` in degrees */
  | { k: 'hand'; text: string; ink?: CloseInk; size?: number; tilt?: number; strike?: string; align?: 'left' | 'center' | 'right'; indent?: boolean; hand?: number }
  /** a date line at the top of a diary entry */
  | { k: 'date'; text: string; ink?: CloseInk }
  /** a ruled register (no `cols`: a continuation without a header). `ruled`: crossed out with one dead-straight line along a ruler;
   *  `fresh`: ink still wet; `ghost`: an older word still showing under the last cell */
  | { k: 'rows'; cols: string[]; widths?: number[]; rows: { cells: string[]; ink?: CloseInk; ruled?: boolean; fresh?: boolean; ghost?: string }[] }
  /** a drawing the client knows how to draw (see the client's sketches) */
  | { k: 'sketch'; name: string; caption?: string; ink?: CloseInk; h?: number }
  /** a rubber stamp */
  | { k: 'stamp'; text: string; tilt?: number }
  | { k: 'space'; h?: number }
  /** things on the paper rather than written on it */
  | { k: 'tape' } | { k: 'leaf' } | { k: 'stain' } | { k: 'ruler' };

export type CloseCover = { color: string; material: 'leather' | 'cloth' | 'board' | 'kraft'; label?: string; emboss?: string; worn?: number };
export type ClosePaperStyle = 'note' | 'lined' | 'notice' | 'ticket' | 'card' | 'form' | 'photo' | 'letter' | 'newspaper' | 'calendar' | 'kraft' | 'board' | 'wood' | 'screen';

export type CloseUpDef =
  /** a bound book: cover, endpaper, 扉页 (flyleaf), then pages two to a spread */
  | { kind: 'book'; id: string; title: string; cover: CloseCover; flyleaf?: CloseBlock[]; pages: CloseBlock[][]; size?: 'a5' | 'a4' | 'pocket' | 'ledger'; paper?: 'ruled' | 'plain' | 'ledger';
      /** open straight to this page (0-based, the flyleaf is not counted) */
      start?: number;
      /** draw a ruler across this row of `rows` on this page, and a line along it */
      ruler?: { page: number; row: number } }
  /** a sheet: folded `fold` times, written on one or both sides; `seep`: the back's writing appears while you look */
  | { kind: 'paper'; id: string; style: ClosePaperStyle; fold?: 0 | 1 | 2; front: CloseBlock[]; back?: CloseBlock[]; seep?: boolean; ratio?: number; caption?: string; wear?: 'crumpled' | 'burnt' | 'damp' }
  /** an object the client models; `lines` are what is engraved / written on it */
  | { kind: 'object'; id: string; model: string; lines?: string[]; caption?: string }
  /** a moment to play with your own hands: sweep a torch, turn a dial, find stars, watch the water */
  | { kind: 'scene'; id: string; scene: 'shelf404' | 'radio' | 'stars' | 'swans'; caption?: string };

/**
 * A prop inside a run of story lines: show the first `at` lines, then the prop, then the rest. The `skip` lines after
 * `at` are what the prop itself shows (a diary's entries), so they are not typed out again; without the prop (an old
 * client) every line still reads.
 */
export interface CloseUpCue { at: number; skip: number; def: CloseUpDef; /** held up one after another (a tin, then the letter inside it) */ more?: CloseUpDef[] }

/** One run of story lines with props held up at several points: each segment's lines, then its props. */
export function cueSegments<T>(pages: T[], cues: CloseUpCue | CloseUpCue[] | null | undefined): { lines: T[]; defs: CloseUpDef[] }[] {
  const list = (Array.isArray(cues) ? cues : cues ? [cues] : []).slice().sort((a, b) => a.at - b.at);
  const out: { lines: T[]; defs: CloseUpDef[] }[] = [];
  let from = 0;
  for (const c of list) {
    const at = Math.max(from, Math.min(pages.length, c.at));
    out.push({ lines: pages.slice(from, at), defs: [c.def, ...(c.more ?? [])] });
    from = Math.min(pages.length, at + Math.max(0, c.skip));
  }
  out.push({ lines: pages.slice(from), defs: [] });
  return out;
}

/** Split story pages around a cue: [before, after]. */
export function splitAtCue<T>(pages: T[], cue: CloseUpCue | null | undefined): [T[], T[]] {
  if (!cue) return [pages, []];
  const at = Math.max(0, Math.min(pages.length, cue.at));
  return [pages.slice(0, at), pages.slice(Math.min(pages.length, at + Math.max(0, cue.skip)))];
}
