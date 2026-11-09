/** Pre-render the largest buildings so phones only decode visible tiles, without full-building pixel buffers. */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { resolve } from 'node:path';
import { paintBuildingData, type PaintMode } from '../../apps/client/src/art/buildings.ts';
import type { CampusBuilding } from '../../packages/shared/src/index.ts';
import type { LayerData } from '../../apps/client/src/art/buildings.ts';

class Pixels {
  data: Uint8ClampedArray;
  constructor(readonly width: number, readonly height: number) { this.data = new Uint8ClampedArray(width * height * 4); }
}
Object.assign(globalThis, { ImageData: Pixels });
const root = resolve('apps/client/public/campus/baked-buildings');
const meta = JSON.parse(readFileSync('apps/client/public/campus/campus.json', 'utf8'));
const crc = (bytes: Uint8Array) => {
  let value = 0xffffffff;
  for (const byte of bytes) { value ^= byte; for (let n = 0; n < 8; n++) value = value & 1 ? 0xedb88320 ^ value >>> 1 : value >>> 1; }
  return (value ^ 0xffffffff) >>> 0;
};
function chunk(name: string, data: Buffer) {
  const type = Buffer.from(name), size = Buffer.alloc(4), check = Buffer.alloc(4);
  size.writeUInt32BE(data.length); check.writeUInt32BE(crc(Buffer.concat([type, data])));
  return Buffer.concat([size, type, data, check]);
}
function png(img: ImageData): Buffer {
  const header = Buffer.alloc(13); header.writeUInt32BE(img.width); header.writeUInt32BE(img.height, 4); header[8] = 8; header[9] = 6;
  const stride = img.width * 4, rows = Buffer.alloc((stride + 1) * img.height);
  for (let y = 0; y < img.height; y++) rows.set(img.data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function smallTiles(layer: LayerData): LayerData[] {
  const result: LayerData[] = [];
  for (let y = 0; y < layer.img.height; y += 512) for (let x = 0; x < layer.img.width; x += 512) {
    const w = Math.min(512, layer.img.width - x), h = Math.min(512, layer.img.height - y);
    const pieces = layer.pieces.flatMap(p => {
      const x0 = Math.max(x, p.x), y0 = Math.max(y, p.y), x1 = Math.min(x + w, p.x + p.w), y1 = Math.min(y + h, p.y + p.h);
      return x1 > x0 && y1 > y0 ? [{ x: x0 - x, y: y0 - y, w: x1 - x0, h: y1 - y0, depth: p.depth }] : [];
    });
    if (!pieces.length) continue;
    const img = new ImageData(w, h);
    for (let row = 0; row < h; row++) img.data.set(layer.img.data.subarray(((y + row) * layer.img.width + x) * 4, ((y + row) * layer.img.width + x + w) * 4), row * w * 4);
    result.push({ img, ox: layer.ox + x, oy: layer.oy + y, pieces });
  }
  return result;
}
for (const id of ['jxl_a', 'sx_a']) {
  const building = meta.buildings.find((b: CampusBuilding) => b.id === id);
  if (!building) throw new Error('Missing building ' + id);
  const folder = resolve(root, id); mkdirSync(folder, { recursive: true });
  for (const mode of ['day', 'eve', 'late'] as PaintMode[]) {
    const d = paintBuildingData(building, mode);
    const occlusion = Buffer.concat([Buffer.from(d.mask), Buffer.from(d.heights.buffer), Buffer.from(d.lows.buffer)]);
    const { layers, mask, heights, lows, ...info } = d;
    const tiles = layers.flatMap(smallTiles).map((layer, n) => {
      const file = `${mode}-${n}.png`; writeFileSync(resolve(folder, file), png(layer.img));
      return { file, width: layer.img.width, height: layer.img.height, ox: layer.ox, oy: layer.oy, pieces: layer.pieces };
    });
    writeFileSync(resolve(folder, mode + '.json'), JSON.stringify({ ...info, building, occlusion: deflateSync(occlusion).toString('base64'), layers: tiles }));
    console.log(`${id} ${mode}: ${tiles.length} tiles, ${(layers.reduce((n,l)=>n+l.img.data.byteLength,0)/1e6).toFixed(1)} MB decoded in full`);
  }
}
