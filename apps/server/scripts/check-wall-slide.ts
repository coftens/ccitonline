/** Run with: node --import tsx apps/server/scripts/check-wall-slide.ts */
import assert from 'node:assert/strict';
import { moveWithCollision, PLAYER_RADIUS, WALK_SPEED, type Blocker } from '@cziu/shared';

// Same circle-vs-cell geometry as the 0.25 m interior grid, with reproducible
// oblique walls independent of furniture/map regeneration.
function grid(solid: (x: number, y: number) => boolean): Blocker {
  const cell = 0.25;
  return { circleBlocked(x, y, r) {
    for (let j = Math.floor((y - r) / cell); j <= Math.floor((y + r) / cell); j++) {
      for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) {
        if (!solid((i + 0.5) * cell, (j + 0.5) * cell)) continue;
        const px = Math.max(i * cell, Math.min(x, (i + 1) * cell));
        const py = Math.max(j * cell, Math.min(y, (j + 1) * cell));
        if ((px - x) ** 2 + (py - y) ** 2 < r * r) return true;
      }
    }
    return false;
  } };
}

function walk(world: Blocker, start: { x: number; y: number }, input: [number, number], seconds: number, fps = 60, slide = true) {
  let p = start;
  let server = start;
  const step = WALK_SPEED / fps;
  for (let i = 0; i < seconds * fps; i++) {
    const next = moveWithCollision(world, p.x, p.y, input[0] * step, input[1] * step, PLAYER_RADIUS, slide);
    assert(!world.circleBlocked(next.x, next.y, PLAYER_RADIUS), 'movement must stay outside walls');
    assert(Math.hypot(next.x - p.x, next.y - p.y) <= step + 1e-8, 'sliding must not add speed or teleport');
    p = next;
    // The wire sends positions in batches, not individual render-frame inputs.
    if (slide && (i + 1) % Math.max(1, Math.round(fps / 10)) === 0) {
      const replay = moveWithCollision(world, server.x, server.y, p.x - server.x, p.y - server.y, PLAYER_RADIUS, true);
      assert(Math.hypot(replay.x - p.x, replay.y - p.y) <= 0.35, 'server collision replay must accept the sliding path');
      server = p;
    }
  }
  return p;
}

const empty: Blocker = { circleBlocked: () => false };
for (const fps of [10, 30, 60, 120]) {
  const p = walk(empty, { x: 0, y: 0 }, [0.6, 0.8], 1, fps);
  assert(Math.abs(p.x - 1.92) < 1e-8 && Math.abs(p.y - 2.56) < 1e-8, 'open-floor speed must be unchanged');
}

const results: { angle: number; turn: number; fps: number; old: number; current: number }[] = [];
for (const angle of [15, 30, 45]) for (const turn of [0, 90, 180, 270]) {
  const a = angle * Math.PI / 180, t = turn * Math.PI / 180;
  const ux = Math.cos(t), uy = Math.sin(t), nx = -Math.sin(t + a), ny = Math.cos(t + a);
  const world = grid((x, y) => nx * x + ny * y < 0);
  const start = { x: nx * 0.8, y: ny * 0.8 };
  const old = walk(world, start, [ux, uy], 3, 60, false);
  for (const fps of [10, 30, 60, 120]) {
    const p = walk(world, start, [ux, uy], 3, fps);
    const advance = (p.x - start.x) * ux + (p.y - start.y) * uy;
    const stopped = (old.x - start.x) * ux + (old.y - start.y) * uy;
    results.push({ angle, turn, fps, old: +stopped.toFixed(2), current: +advance.toFixed(2) });
    assert(advance > stopped + 1, `pixel wall ${angle}°, turn ${turn}°, ${fps} FPS still catches the player (${advance.toFixed(2)} vs ${stopped.toFixed(2)})`);
  }
}

const wall = grid((x) => x >= 0);
const headOn = walk(wall, { x: -1, y: 0 }, [1, 0], 4);
assert(headOn.x <= -PLAYER_RADIUS && Math.abs(headOn.y) < 0.02, 'a flat wall must not cause sideways drift');
const corner = grid((x, y) => x >= 0 || y >= 0);
const trapped = walk(corner, { x: -1, y: -1 }, [Math.SQRT1_2, Math.SQRT1_2], 4);
assert(trapped.x <= -PLAYER_RADIUS && trapped.y <= -PLAYER_RADIUS, 'a closed corner must stay solid');
const thin = grid((x) => x >= 0 && x < 0.25);
assert(walk(thin, { x: -1, y: 0 }, [1, 0], 3, 10).x < 0, 'a fast step must not cross a thin wall');
assert.deepEqual(moveWithCollision(wall, -0.3, 0, 0, 0, PLAYER_RADIUS, true), { x: -0.3, y: 0, hitX: false, hitY: false });

console.log(`PASS: ${results.length} raster wall cases; all advance at least 1 m beyond the old stopping point.`);
console.log('PASS: 10/30/60/120 FPS, server packet replay, speed, solid corners, thin walls and stationary input.');
