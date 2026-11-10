import { h } from './Sheet';

/** Keep the scene panel's close control visible while only its contents scroll. */
export function setCanteenPanelContent(root: HTMLElement, parts: Node[]) {
  const scroll = root.querySelector<HTMLElement>('.scene-popover-body')?.scrollTop ?? 0;
  const [heading, ...content] = parts;
  const body = h('div.scene-popover-body', null, ...content);
  root.replaceChildren(heading, body);
  body.scrollTop = scroll;
}
