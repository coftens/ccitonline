type Point = [number, number];
export interface TrailDot { x: number; y: number; distance: number }

/** Track only the locally reached part of a route; consumed dots never return on backtracking. */
export class NavigationTrail {
  readonly dots: TrailDot[] = [];
  readonly distances = [0];
  progress = 0;
  consumed = 0;
  private last: Point;

  constructor(readonly points: Point[]) {
    this.last = points[0];
    for (let i = 1; i < points.length; i++) {
      this.distances.push(this.distances[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    }
    for (let distance = 0; distance < this.distances.at(-1)!; distance += 1.2) {
      const [x, y] = this.at(distance); this.dots.push({ x, y, distance });
    }
  }

  advance(x: number, y: number): boolean {
    const moved = Math.hypot(x - this.last[0], y - this.last[1]);
    this.last = [x, y];
    const limit = this.progress + Math.max(12, moved + 3);
    let nearest = 2.5, reached = this.progress;
    for (let i = 1; i < this.points.length; i++) {
      const start = this.distances[i - 1], end = this.distances[i];
      if (end < this.progress || start > limit || end === start) continue;
      const [ax, ay] = this.points[i - 1], [bx, by] = this.points[i];
      const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (end - start) ** 2));
      const distance = start + (end - start) * t;
      if (distance < this.progress || distance > limit) continue;
      const away = Math.hypot(x - (ax + (bx - ax) * t), y - (ay + (by - ay) * t));
      if (away < nearest) { nearest = away; reached = distance; }
    }
    this.progress = reached;
    const before = this.consumed;
    while (this.consumed < this.dots.length && this.dots[this.consumed].distance <= reached) this.consumed++;
    return before !== this.consumed;
  }

  remaining(): Point[] {
    return [this.at(this.progress), ...this.points.filter((_, i) => this.distances[i] > this.progress)];
  }

  private at(distance: number): Point {
    for (let i = 1; i < this.points.length; i++) {
      if (this.distances[i] < distance) continue;
      const [ax, ay] = this.points[i - 1], [bx, by] = this.points[i];
      const length = this.distances[i] - this.distances[i - 1];
      const t = length ? (distance - this.distances[i - 1]) / length : 1;
      return [ax + (bx - ax) * t, ay + (by - ay) * t];
    }
    return this.points[this.points.length - 1];
  }
}
