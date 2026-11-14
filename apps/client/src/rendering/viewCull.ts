import type Phaser from 'phaser';

/** Plain textured quads whose drawn area is their frame; anything else (graphics, shapes, containers) is always drawn. */
const BOXED = new Set(['Image', 'Sprite', 'Text']);

/**
 * Phaser hands every visible object in the display list to the renderer each frame, on screen or not, and on
 * phones its single-texture mobile pipeline turns each change of texture into a draw call of its own: the campus's
 * ~1 700 lamps, bikes, cars and props cost ~1 600 draw calls a frame although ~70 are in view. This keeps world
 * images, sprites and texts that lie wholly outside the camera (plus `margin` world px) away from the renderer.
 * They stay in the scene, keep their own visibility and still take input; only drawing is skipped.
 */
export function cullToView(scene: Phaser.Scene, margin = 96) {
  scene.cameras.getVisibleChildren = (children, camera) => {
    const v = camera.worldView, x0 = v.x - margin, y0 = v.y - margin, x1 = v.right + margin, y1 = v.bottom + margin;
    return children.filter((child) => child.willRender(camera) && !outside(child as Phaser.GameObjects.Image, x0, y0, x1, y1));
  };
}

function outside(o: Phaser.GameObjects.Image, x0: number, y0: number, x1: number, y1: number): boolean {
  const x = o.x, y = o.y;
  // its anchor is in view (or it is a UI piece fixed to the screen): drawn, nothing to measure
  if (x >= x0 && x <= x1 && y >= y0 && y <= y1 || !BOXED.has(o.type) || o.scrollFactorX !== 1 || o.scrollFactorY !== 1) return false;
  // the frame's full size times the scale (displayWidth's getters cost more than the rest of this test together)
  const f = o.frame, sx = Math.abs(o.scaleX), sy = Math.abs(o.scaleY);
  if (!f) return false;
  const w = f.realWidth * sx, h = f.realHeight * sy, ox = o.originX, oy = o.originY;
  // a flipped or negatively scaled object reaches the other way from its anchor: measure the longer side both ways
  let rx = w * (ox > .5 ? ox : 1 - ox), ry = h * (oy > .5 ? oy : 1 - oy);
  if (o.rotation) rx = ry = Math.hypot(rx, ry);
  return !(rx + ry < Infinity) ? false : x + rx < x0 || x - rx > x1 || y + ry < y0 || y - ry > y1;
}
