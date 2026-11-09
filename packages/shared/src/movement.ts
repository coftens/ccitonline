/** Anything that answers "does a circle here hit something": the outdoor World, or one floor of a building. */
export interface Blocker {
  circleBlocked(x: number, y: number, r: number): boolean;
}

export const PLAYER_RADIUS = 0.3; // metres, foot circle
export const WALK_SPEED = 3.2; // m/s
export const RUN_SPEED = 6.0; // m/s
/** a shared bike: about twice walking pace (策划案 §4.1); Shift pedals harder */
export const RIDE_SPEED = 6.4; // m/s
export const RIDE_SPRINT = 8.0; // m/s
const MAX_SUBSTEP = 0.2; // metres; keeps fast movement from skipping thin walls (0.5 m cells)
const SLIDE_PROBE = 0.4; // look past one 0.25 m indoor wall cell
const SLIDE_ANGLES = [15, -15, 30, -30, 45, -45, 60, -60, 75, -75, 90, -90].map((a) => {
  const rad = a * Math.PI / 180;
  return [Math.cos(rad), Math.sin(rad)] as const;
});

/** Check the whole short sweep, including corners between the endpoints. */
function clearSweep(world: Blocker, x: number, y: number, dx: number, dy: number, r: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.05));
  for (let i = 1; i <= n; i++) if (world.circleBlocked(x + dx * i / n, y + dy * i / n, r)) return false;
  return true;
}

/** A short, slow deflection around pixel steps; never choose a route through a wall. */
function slideStep(world: Blocker, x: number, y: number, dx: number, dy: number, r: number, ax: number, ay: number) {
  const length = Math.hypot(dx, dy);
  if (!length) return { x: ax, y: ay };
  const ux = dx / length, uy = dy / length;
  let best = { x: ax, y: ay }, score = ax * ux + ay * uy;
  for (const [c, s] of SLIDE_ANGLES) {
    const vx = ux * c - uy * s, vy = ux * s + uy * c;
    const speed = Math.max(0.25, c), sx = vx * length * speed, sy = vy * length * speed;
    const progress = length * Math.max(0.01, c * speed);
    if (progress <= score + 1e-8) continue;
    if (!clearSweep(world, x, y, vx * SLIDE_PROBE, vy * SLIDE_PROBE, r)) continue;
    // A sideways nudge is only useful around a small step. A head-on flat wall
    // must not make the player drift sideways forever, nor escape a closed corner.
    if (c < 0.01 && world.circleBlocked(x + vx * SLIDE_PROBE + ux * 0.2, y + vy * SLIDE_PROBE + uy * 0.2, r)) continue;
    if (!clearSweep(world, x, y, sx, sy, r)) continue;
    best = { x: sx, y: sy }; score = progress;
  }
  return best;
}

/**
 * Move a circle by (dx, dy) metres against the world's blocked cells, sliding along walls.
 * Shared by client prediction and server validation. Indoor wallSlide also handles
 * rasterized diagonal walls: a blocked step can gently deflect along nearby free floor.
 */
export function moveWithCollision(
  world: Blocker,
  x: number,
  y: number,
  dx: number,
  dy: number,
  r = PLAYER_RADIUS,
  wallSlide = false,
): { x: number; y: number; hitX: boolean; hitY: boolean } {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / MAX_SUBSTEP));
  const sx = dx / steps;
  const sy = dy / steps;
  let hitX = false;
  let hitY = false;
  for (let i = 0; i < steps; i++) {
    if (wallSlide && clearSweep(world, x, y, sx, sy, r)) {
      x += sx; y += sy;
      continue;
    }
    const ox = x, oy = y;
    if (sx !== 0) {
      if (wallSlide ? clearSweep(world, x, y, sx, 0, r) : !world.circleBlocked(x + sx, y, r)) x += sx;
      else hitX = true;
    }
    if (sy !== 0) {
      if (wallSlide ? clearSweep(world, x, y, 0, sy, r) : !world.circleBlocked(x, y + sy, r)) y += sy;
      else hitY = true;
    }
    if (wallSlide) {
      const slide = slideStep(world, ox, oy, sx, sy, r, x - ox, y - oy);
      x = ox + slide.x; y = oy + slide.y;
    }
  }
  return { x, y, hitX, hitY };
}
