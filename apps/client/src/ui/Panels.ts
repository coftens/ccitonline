/** The HUD shares one foreground surface; opening a feature replaces the previous one. */
const SURFACES = '#card, #map, #book, #login, #feedback, #pass-panel, #hud-help, #chat-box, .sheet, .pop, .story-dialogue';

export function closePanels(except?: HTMLElement) {
  for (const el of document.querySelectorAll<HTMLElement>(SURFACES)) {
    if (el === except) continue;
    el.hidden = true;
    if (el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }
  if (except?.id !== 'chat-box') document.body.classList.remove('chatting');
  document.getElementById('tb-more')?.setAttribute('aria-expanded', String(except?.id === 'more-panel'));
}

export function openPanel(el: HTMLElement) {
  closePanels(el);
  el.hidden = false;
}
