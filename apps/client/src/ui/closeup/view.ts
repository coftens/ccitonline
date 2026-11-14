import type { PaperSound } from './sound';

/** One prop on the close-up stage. The stage owns input, the controls and the shade; a view only animates itself. */
export interface CloseView {
  readonly el: HTMLElement;
  /** brought up from below / picked up */
  enter(): Promise<void>;
  /** put down: resolves once it is off the stage */
  leave(): Promise<void>;
  next(): void;
  prev(): void;
  canNext(): boolean;
  canPrev(): boolean;
  /** what the page counter says, '' for none */
  status(): string;
  /** a tap on the stage, x relative to the stage's centre (-1 … 1) */
  tap(x: number, y: number): void;
  resize(): void;
  destroy(): void;
  /** while true the stage ignores input (a page in the air) */
  readonly busy: boolean;
  /** a text field has the keys */
  readonly typing?: boolean;
  /** keys this view uses itself (wheels, digits); true when used */
  key?(e: KeyboardEvent): boolean;
}

export interface ViewEnv { sound(kind: PaperSound): void; reduced: boolean }

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
export const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** Run `step(t)` over `ms` with requestAnimationFrame, t from 0 to 1. */
export function tween(ms: number, step: (t: number) => void): Promise<void> {
  return new Promise((done) => {
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = ms <= 0 ? 1 : Math.min(1, (now - t0) / ms);
      step(t);
      if (t < 1) requestAnimationFrame(tick); else done();
    };
    requestAnimationFrame(tick);
  });
}
