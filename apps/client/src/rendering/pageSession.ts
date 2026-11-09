const KEY = 'cziu.running-page';
interface PageSession { at: number; x: number; y: number; renderer: string; ended: boolean }

function read(): PageSession | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as PageSession | null;
    return value && Number.isFinite(value.at) && Number.isFinite(value.x) && Number.isFinite(value.y) ? value : null;
  } catch { return null; }
}

const previous = read();

/** A process termination may never dispatch an error or pagehide. This is evidence, not a crash verdict. */
export function previousPageRestart(): string | null {
  if (!previous || previous.ended || Date.now() - previous.at > 120_000) return null;
  return `previous renderer=${previous.renderer}; last active ${Math.max(0, Math.round((Date.now() - previous.at) / 1000))}s ago`;
}

export function resumePosition(): { x: number; y: number } | null {
  return previous && Date.now() - previous.at < 10 * 60_000 ? { x: previous.x, y: previous.y } : null;
}

export function savePosition(x: number, y: number, renderer: string) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), x, y, renderer, ended: false } satisfies PageSession)); } catch { /* storage can be unavailable */ }
}

addEventListener('pagehide', () => {
  const current = read();
  if (current) try { sessionStorage.setItem(KEY, JSON.stringify({ ...current, ended: true })); } catch { /* storage can be unavailable */ }
});
