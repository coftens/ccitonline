/** Small original pixel motifs, shared by planted beds and flat ground decoration. */
import type { Season } from '@cziu/shared';
import { hex, type RGB } from './noise';

export type PixelPen = (x: number, y: number, color: RGB) => void;
export type Bloom = 'tulip' | 'daisy' | 'violet' | 'mum' | 'rose' | 'cabbage';
type FlowerColors = { rim: RGB; shade: RGB; petal: RGB; light: RGB; heart: RGB };
export const GARDEN_LEAF = [hex('#274e2e'), hex('#3d7039'), hex('#649547'), hex('#9bbb60')];
const COLORS: FlowerColors[] = [
  { rim: hex('#8e394f'), shade: hex('#bf5274'), petal: hex('#ed8fa8'), light: hex('#ffd1cd'), heart: hex('#f8d582') },
  { rim: hex('#9a6631'), shade: hex('#cd9338'), petal: hex('#f2c556'), light: hex('#ffe69a'), heart: hex('#a86e31') },
  { rim: hex('#8b8171'), shade: hex('#c7bbaa'), petal: hex('#f4eedc'), light: hex('#fffbea'), heart: hex('#e8b946') },
  { rim: hex('#593f76'), shade: hex('#865baf'), petal: hex('#ba90d4'), light: hex('#e2c4e8'), heart: hex('#f7d77e') },
  { rim: hex('#852f38'), shade: hex('#b94a4c'), petal: hex('#e87568'), light: hex('#ffb194'), heart: hex('#f6c273') },
  { rim: hex('#93603e'), shade: hex('#bf7a43'), petal: hex('#e9a55c'), light: hex('#ffcf8a'), heart: hex('#8d552f') },
];
const GLYPHS: Record<Bloom, string[]> = {
  tulip: ['h...p', 'hpppp', '.pss.', '..s..', '..l..', 'd.l.d', '.dld.', '..l..', '.lll.'],
  daisy: ['..ppp..', '.p.h.p.', 'phcccsp', '.pscsp.', '..psp..', '...l...', '..dl.d.', '...ld..', '..lll..'],
  violet: ['..hp...', '.hpcp..', '..pss..', '...l...', '.d.l.d.', '..dld..', '..lll..'],
  mum: ['..hhh..', '.hpphp.', 'hppcpss', 'ppcssss', '.psssp.', '..lll..', '.d.l.d.', '..dld..', '..lll..'],
  rose: ['..hhp..', '.hpchp.', '.pcssp.', '..pss..', '...l...', '.d.l...', '..dl.d.', '...ld..', '..lll..'],
  cabbage: ['..ddd..', '.dlhld.', 'dlhppld', 'dlpspld', '.dllld.', '..lll..'],
};

export function bloomColor(season: Season, variant: number): number {
  const colors = season === 'spring' ? [0, 2, 3] : season === 'summer' ? [3, 2, 0] : season === 'autumn' ? [1, 5, 4] : [3, 2];
  return colors[Math.abs(variant) % colors.length];
}

/** Anchor is the soil under the stem; the flower grows upward, with a dark underside and a lit upper petal. */
export function flower(pen: PixelPen, x: number, y: number, kind: Bloom, color: number, bud = false) {
  const glyph = bud ? ['..h..', '..p..', '..s..', '..l..', '.dld.', '..l..'] : GLYPHS[kind];
  const colors = COLORS[color % COLORS.length], width = glyph[0].length;
  const ink: Record<string, RGB> = { p: colors.petal, h: colors.light, s: colors.shade, c: colors.heart, l: GARDEN_LEAF[1], d: GARDEN_LEAF[2] };
  const left = Math.round(x) - Math.floor(width / 2), top = Math.round(y) - glyph.length + 1;
  pen(Math.round(x) - 1, Math.round(y) + 1, GARDEN_LEAF[0]); pen(Math.round(x) + 1, Math.round(y) + 1, GARDEN_LEAF[0]);
  for (let row = 0; row < glyph.length; row++) for (let col = 0; col < width; col++) {
    const value = glyph[row][col]; if (!ink[value]) continue;
    if (value !== 'l' && value !== 'd' && (col === width - 1 || glyph[row][col + 1] === '.')) pen(left + col + 1, top + row, colors.rim);
    pen(left + col, top + row, ink[value]);
  }
}

export function sprig(pen: PixelPen, x: number, y: number, seed: number, dry = false) {
  const dark = dry ? hex('#6e7043') : GARDEN_LEAF[0], mid = dry ? hex('#999154') : GARDEN_LEAF[1], tip = dry ? hex('#cbb678') : GARDEN_LEAF[2];
  for (let i = -2; i <= 2; i++) {
    const height = 2 + ((Math.abs(seed) + i + 6) % 4), lean = Math.sign(i);
    for (let t = 0; t < height; t++) pen(x + i + (t > 2 ? lean : 0), y - t, t === height - 1 ? tip : t ? mid : dark);
  }
}

export function fallenLeaf(pen: PixelPen, x: number, y: number, variant: number) {
  const colors = [hex('#c29542'), hex('#b86c39'), hex('#d7ab59'), hex('#9f7444')];
  const color = colors[Math.abs(variant) % colors.length];
  pen(x - 1, y, color); pen(x, y - 1, color); pen(x, y, color); pen(x + 1, y, color);
  pen(x, y + 1, hex('#8a6d42')); pen(x + 1, y + 1, hex('#ecd08d'));
}
