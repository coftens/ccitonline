/** DOM virtual joystick for touch screens. `vector` is in [-1, 1]², magnitude ≤ 1. */
export class Joystick {
  readonly vector = { x: 0, y: 0 };
  private pointerId: number | null = null;
  private readonly radius: number;

  constructor(
    private readonly base: HTMLElement,
    private readonly knob: HTMLElement,
  ) {
    this.radius = base.clientWidth / 2 || 64;
    base.addEventListener('pointerdown', (e) => this.start(e));
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', (e) => this.end(e));
    window.addEventListener('pointercancel', (e) => this.end(e));
  }

  get magnitude(): number {
    return Math.hypot(this.vector.x, this.vector.y);
  }

  private start(e: PointerEvent) {
    if (this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    try {
      this.base.setPointerCapture(e.pointerId);
    } catch {
      // capture is a nicety (keeps the drag when the finger leaves the base); window listeners cover it anyway
    }
    this.move(e);
  }

  private move(e: PointerEvent) {
    if (e.pointerId !== this.pointerId) return;
    const r = this.base.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    const max = this.radius * 0.75;
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    this.vector.x = dx / max;
    this.vector.y = dy / max;
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  private end(e: PointerEvent) {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.vector.x = 0;
    this.vector.y = 0;
    this.knob.style.transform = '';
  }
}
