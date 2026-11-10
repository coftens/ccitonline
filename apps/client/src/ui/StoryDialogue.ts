import { closePanels } from './Panels';
import { h } from './Sheet';
import './StoryDialogue.css';

export type StoryLine = { speaker: string; text: string };

let dialogueId = 0;
const TYPEWRITER_MS = 16;

/** Explicit story conversations; ordinary farming actions stay in the scene. */
export class StoryDialogue {
  private readonly root: HTMLElement;
  private readonly speaker: HTMLElement;
  private readonly text: HTMLElement;
  private readonly announcement: HTMLElement;
  private readonly heldKeys = new Set<string>();
  private lines: StoryLine[] = [];
  private lineIndex = 0;
  private characters: string[] = [];
  private visibleCharacters = 0;
  private lineStarted = 0;
  private frame = 0;
  private destroyed = false;
  private previousFocus: HTMLElement | null = null;
  private press: { id: number; x: number; y: number; moved: boolean } | null = null;
  private tapReady = false;
  private onComplete: (()=>void)|undefined;

  constructor(private readonly onOpen?: () => void) {
    const id = ++dialogueId;
    this.speaker = h('div.story-dialogue-speaker', { id: `story-speaker-${id}` });
    this.text = h('p.story-dialogue-text', { 'aria-hidden': 'true' });
    this.announcement = h('p.story-dialogue-announcement', { 'aria-live': 'polite', 'aria-atomic': 'true' });
    this.root = h('div.story-dialogue', {
      hidden: true, tabIndex: -1, role: 'dialog', 'aria-modal': 'true',
      'aria-labelledby': this.speaker.id, 'aria-describedby': `story-hint-${id}`,
    }, h('div.story-dialogue-shade'), h('div.story-dialogue-content', null,
      this.speaker,
      h('div.story-dialogue-rule', { 'aria-hidden': 'true' }),
      h('div.story-dialogue-copy', null, this.text, this.announcement),
      h('div.story-dialogue-footer', null,
        h('span.story-dialogue-hint', { id: `story-hint-${id}` },
          h('span.story-dialogue-key-hint', null, '空格 / '), '点击继续'),
        h('span.story-dialogue-next', { 'aria-hidden': 'true' }))),
    );
    this.root.addEventListener('pointerdown', this.pointerDown);
    this.root.addEventListener('pointermove', this.pointerMove);
    this.root.addEventListener('pointerup', this.pointerUp);
    this.root.addEventListener('pointercancel', this.pointerCancel);
    this.root.addEventListener('click', this.click);
    for (const name of ['mousedown', 'mouseup', 'dblclick', 'contextmenu', 'wheel']) {
      this.root.addEventListener(name, this.blockPointer, { passive: false });
    }
    window.addEventListener('keydown', this.keyDown, true);
    // Release events must reach the game so keys held before opening cannot stick.
    window.addEventListener('keyup', this.keyUp, true);
    window.addEventListener('blur', this.clearHeldKeys);
    document.body.append(this.root);
  }

  get open(): boolean { return !this.destroyed && !this.root.hidden && this.root.isConnected; }

  show(lines: StoryLine[], onComplete?:()=>void): void {
    if (this.destroyed) return;
    if (!lines.length) { this.close(); return; }
    const wasOpen = this.open;
    this.stopFrame();
    this.onComplete=onComplete;
    this.lines = lines.map(line => ({ ...line }));
    this.lineIndex = 0;
    this.press = null;
    this.tapReady = false;
    this.heldKeys.clear();
    if (!wasOpen) this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closePanels(this.root);
    this.root.hidden = false;
    this.onOpen?.();
    this.root.focus({ preventScroll: true });
    this.beginLine();
    this.frame = requestAnimationFrame(this.tick);
  }

  close(): void {
    const restoreFocus = document.activeElement === this.root;
    this.root.hidden = true;
    this.stopFrame();
    this.lines = [];
    this.onComplete=undefined;
    this.characters = [];
    this.press = null;
    this.tapReady = false;
    this.heldKeys.clear();
    this.text.textContent = '';
    this.speaker.textContent = '';
    this.announcement.textContent = '';
    delete this.root.dataset.typing;
    if (restoreFocus && this.previousFocus?.isConnected && !this.previousFocus.closest('[hidden]')) {
      this.previousFocus.focus({ preventScroll: true });
    }
    this.previousFocus = null;
  }

  destroy(): void {
    this.close();
    this.destroyed = true;
    window.removeEventListener('keydown', this.keyDown, true);
    window.removeEventListener('keyup', this.keyUp, true);
    window.removeEventListener('blur', this.clearHeldKeys);
    this.root.remove();
  }

  private beginLine(): void {
    const line = this.lines[this.lineIndex];
    this.speaker.textContent = line.speaker;
    this.characters = Array.from(line.text);
    this.visibleCharacters = 0;
    this.lineStarted = performance.now();
    this.text.textContent = '';
    this.announcement.textContent = `${line.speaker}：${line.text}`;
    this.root.dataset.typing = String(this.characters.length > 0);
  }

  private reveal(count: number): void {
    this.visibleCharacters = Math.min(count, this.characters.length);
    this.text.textContent = this.characters.slice(0, this.visibleCharacters).join('');
    this.root.dataset.typing = String(this.visibleCharacters < this.characters.length);
  }

  private advance(): void {
    if (!this.open) return;
    if (this.visibleCharacters < this.characters.length) { this.reveal(this.characters.length); return; }
    this.lineIndex += 1;
    if (this.lineIndex >= this.lines.length) {const done=this.onComplete;this.close();done?.();}
    else this.beginLine();
  }

  private tick = (now: number): void => {
    this.frame = 0;
    // Other foreground panels hide this root through Panels.closePanels().
    if (!this.open) { this.close(); return; }
    if (this.visibleCharacters < this.characters.length) {
      const count = Math.floor((now - this.lineStarted) / TYPEWRITER_MS);
      if (count > this.visibleCharacters) this.reveal(count);
    }
    this.frame = requestAnimationFrame(this.tick);
  };

  private stopFrame(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private keyDown = (event: KeyboardEvent): void => {
    if (!this.open) return;
    event.stopImmediatePropagation();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    if (event.key === 'Escape') { this.close(); return; }
    if (event.code !== 'Space' && event.key !== 'Enter') return;
    if (event.repeat || this.heldKeys.has(event.code)) return;
    this.heldKeys.add(event.code);
    this.advance();
  };

  private keyUp = (event: KeyboardEvent): void => { this.heldKeys.delete(event.code); };
  private clearHeldKeys = (): void => { this.heldKeys.clear(); };

  private blockPointer = (event: Event): void => {
    event.stopPropagation();
    event.preventDefault();
  };

  private pointerDown = (event: PointerEvent): void => {
    this.blockPointer(event);
    this.tapReady = false;
    if (!event.isPrimary || event.button !== 0) return;
    this.press = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    this.root.setPointerCapture(event.pointerId);
  };

  private pointerMove = (event: PointerEvent): void => {
    event.stopPropagation();
    if (this.press?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) > 10) this.press.moved = true;
  };

  private pointerUp = (event: PointerEvent): void => {
    this.blockPointer(event);
    if (this.press?.id !== event.pointerId) return;
    this.tapReady = !this.press.moved && Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) <= 10;
    this.press = null;
  };

  private pointerCancel = (event: PointerEvent): void => {
    this.blockPointer(event);
    if (this.press?.id === event.pointerId) this.press = null;
    this.tapReady = false;
  };

  private click = (event: MouseEvent): void => {
    this.blockPointer(event);
    const advance = this.tapReady || event.detail === 0;
    this.tapReady = false;
    if (advance) this.advance();
  };
}
