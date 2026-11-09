/** Keep browser page zoom separate from the game's camera/map gestures. */
export function installBrowserGestureGuards() {
  const options = { capture: true, passive: false };
  const cancel = (event: Event) => { if (event.cancelable) event.preventDefault(); };
  // Safari's native pinch uses gesture events even with a fixed viewport.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, cancel, options);
  document.addEventListener('dblclick', event => {
    if (!(event.target instanceof Element) || !event.target.closest('input, textarea, select, [contenteditable]')) cancel(event);
  }, { passive: false });

  let start: { x: number; y: number } | null = null;
  let last: { at: number; x: number; y: number; target: EventTarget | null } | null = null;
  document.addEventListener('touchstart', event => {
    const touch = event.touches[0];
    start = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    if (event.touches.length > 1) last = null;
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', event => {
    if (event.touches.length > 1) { cancel(event); start = null; last = null; return; }
    const touch = event.touches[0];
    if (start && touch && Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 12) start = null;
  }, { passive: false });
  document.addEventListener('touchend', event => {
    const touch = event.changedTouches[0], target = event.target;
    if (!start || event.touches.length || !touch) { start = null; last = null; return; }
    start = null;
    // Native controls keep their ordinary click/focus/selection; touch-action handles their double taps.
    if (target instanceof Element && target.closest('button, a, input, textarea, select, label, [contenteditable]')) { last = null; return; }
    const now = performance.now();
    if (last && last.target === target && now - last.at < 350 && Math.hypot(touch.clientX - last.x, touch.clientY - last.y) < 32) cancel(event);
    last = { at: now, x: touch.clientX, y: touch.clientY, target };
  }, { passive: false });
  document.addEventListener('touchcancel', () => { start = null; last = null; }, { capture: true, passive: true });
}
