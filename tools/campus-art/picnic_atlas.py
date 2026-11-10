"""Builds the picnic mat atlas (C11/S01) from the Stardew Valley sheets the project owner supplied.

Every piece is cut from an original sheet at its native pixel size; the only edits are listed beside each piece, so the
result can be traced back for Stardew's review. The output is one small PNG the client loads; the source folder stays
local and is never committed.

    python tools/campus-art/picnic_atlas.py [<Stardew valley folder>] [--preview <png>]

Default source: C:/www/online/使用或参考星露谷素材/Stardew valley
Output: apps/client/public/assets/campus/picnic-stardew.png (layout in PIECES below and in art/campusPicnicAtlas.ts)
"""
import colorsys
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'apps', 'client', 'public', 'assets', 'campus', 'picnic-stardew.png')
args = [a for a in sys.argv[1:]]
preview = None
if '--preview' in args:
    i = args.index('--preview'); preview = args[i + 1]; del args[i:i + 2]
SOURCE = args[0] if args else 'C:/www/online/使用或参考星露谷素材/Stardew valley'


def sheet(rel):
    return Image.open(os.path.join(SOURCE, rel)).convert('RGBA')


FESTIVALS = sheet('Festivals..png')                 # festival props
TOWN = sheet('Maps/townInterior..png')              # same bytes as apps/client/public/assets/farming/stardew/townInterior.png
ANIMATIONS = sheet('TileSheets/animations..png')    # 64×64 frames drawn at 4× (one art pixel = 4×4)

MAT_W, MAT_H = 44, 28                               # 2.6 m × 1.6 m at 16 px a metre, plus the hem


def hsv(c):
    return colorsys.rgb_to_hsv(c[0] / 255, c[1] / 255, c[2] / 255)


def recolour(tile, hue, sat_scale=1.0, val_scale=1.0):
    """Shift every coloured pixel to `hue`, keeping its shading order (value and saturation scaled): same weave, other dye."""
    out = tile.copy(); px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if not a: continue
            h, s, v = hsv((r, g, b))
            rr, gg, bb = colorsys.hsv_to_rgb(hue, min(1, s * sat_scale), min(1, v * val_scale))
            px[x, y] = (round(rr * 255), round(gg * 255), round(bb * 255), a)
    return out


def tiled(tile, w, h, ox=0, oy=0):
    out = Image.new('RGBA', (w, h))
    for y in range(-oy, h, tile.height):
        for x in range(-ox, w, tile.width):
            out.alpha_composite(tile, (x, y)) if x >= 0 and y >= 0 else out.paste(tile, (x, y), tile)
    return out


# The festival picnic cloth (Festivals 48,48 64×64): its 1 px tan binding and cream hem give every mat its edge.
CLOTH = FESTIVALS.crop((48, 48, 112, 112))
BINDING = CLOTH.getpixel((32, 0))      # tan outline along the top edge
HEM = CLOTH.getpixel((32, 2))          # cream just inside it
SHADE = CLOTH.getpixel((32, 62))       # the darker hem along the bottom edge


def framed(fill):
    """A mat: `fill` inside a binding with rounded corners, the near (bottom) hem a shade darker, fringe on the short ends."""
    W, H = MAT_W, MAT_H
    out = Image.new('RGBA', (W, H)); px = out.load()
    x0, y0, x1, y1 = 1, 1, W - 2, H - 3              # the cloth; a column of fringe each side and a shadow row below
    body = fill.crop((0, 0, x1 - x0 + 1, y1 - y0 + 1))
    out.alpha_composite(body, (x0, y0))
    corner = {(0, 0), (1, 0), (0, 1)}               # cut from each corner so the cloth reads soft, as the festival cloth does
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            dx, dy = min(x - x0, x1 - x), min(y - y0, y1 - y)
            if (dx, dy) in corner: px[x, y] = (0, 0, 0, 0); continue
            edge = dx == 0 or dy == 0 or (dx, dy) in {(1, 1)}
            if edge: px[x, y] = SHADE if y == y1 or (dy == 0 and y > H // 2) else BINDING
            elif dx == 1 or dy == 1: px[x, y] = HEM if y < y1 - 1 else SHADE
    # Shadow on the lawn: one row under the cloth, a little dark, as Stardew sets things down on grass.
    for x in range(x0 + 1, x1): px[x, y1 + 1] = (24, 40, 12, 70)
    # Tassels on the short ends: a pair every four pixels, hem colour with a binding-coloured knot.
    for y in range(y0 + 3, y1 - 2, 4):
        for yy in (y, y + 1):
            px[0, yy] = HEM; px[x1 + 1, yy] = HEM
        px[0, y + 2] = (0, 0, 0, 0); px[x1 + 1, y + 2] = (0, 0, 0, 0)
    return out


PLAID = TOWN.crop((208, 96, 224, 112))              # green plaid floor tile
CONFETTI = CLOTH.crop((4, 4, 60, 40))               # the festival cloth's own pastel pattern, inside its hem
MATS = [
    framed(tiled(recolour(PLAID, 0.995, 2.4, .97), 48, 32, 3, 2)),  # red gingham: the plaid re-dyed red
    framed(tiled(recolour(PLAID, 0.6, 2.2, .97), 48, 32, 3, 2)),    # blue gingham: the same plaid re-dyed blue (its own green is lost on a lawn)
    framed(CONFETTI),                                            # cream festival cloth
]

# The Egg Festival basket (Festivals 32,16 16×16) with its eggs taken out. Its four wicker browns stay; the egg pixels
# above the rim (rows 6–9) become the dark inside, and those spilling over the front (rows 10–12) are rewoven in the
# two weave browns of the rows around them. The soft drop shadow (semi-transparent) is kept.
BASKET = FESTIVALS.crop((32, 16, 48, 32))
WEAVE = [BASKET.getpixel((2, 12)), BASKET.getpixel((3, 12))]      # the alternating browns of the front weave


def wicker(c):
    h, s, v = hsv(c[:3])
    return c[3] < 255 or (0.03 <= h <= 0.12 and s >= 0.6)


def basket_parts():
    back = BASKET.copy(); px = back.load()
    inside = (74, 38, 18, 255)
    for y in range(back.height):
        for x in range(back.width):
            c = px[x, y]
            if not c[3] or wicker(c): continue
            px[x, y] = inside if y <= 9 else WEAVE[(x + y) % 2]
    # The front: the body from the rim down and the handle above it, drawn over whatever is heaped in the basket, so
    # the food sits inside the weave and under the handle. The back keeps only the dark inside for the food to stand in.
    front = Image.new('RGBA', back.size); fpx = front.load()
    for y in range(back.height):
        for x in range(back.width):
            c = px[x, y]
            if c[3] and (y >= 9 or c != inside): fpx[x, y] = c
    return back, front


BASKET_BACK, BASKET_FRONT = basket_parts()

# The blue glazed planter (townInterior 256,192 16×16) as a vase: its sapling and soil (the browns) become dark water in
# the mouth, the stick above the rim is dropped. The front (the glaze around the mouth and the body) covers the stems.
POT = TOWN.crop((256, 192, 272, 208))


def vase_parts():
    back = POT.copy(); px = back.load()
    water = (29, 46, 124, 255)                      # the pot's own darkest blue
    for y in range(back.height):
        for x in range(back.width):
            c = px[x, y]
            if not c[3] or c[3] < 255: continue
            h, s, v = hsv(c[:3])
            if 0.05 <= h <= 0.15: px[x, y] = (0, 0, 0, 0) if y < 2 else water
    front = Image.new('RGBA', back.size); fpx = front.load()
    for y in range(back.height):
        for x in range(back.width):
            c = px[x, y]
            if c[3] and (y >= 8 or c != water): fpx[x, y] = c
    return back, front


VASE_BACK, VASE_FRONT = vase_parts()


def frames(row, cols):
    """Animation frames (64×64 at 4×) brought back to one art pixel per pixel: 16×16 each."""
    return [ANIMATIONS.crop((c * 64, row * 64, c * 64 + 64, row * 64 + 64)).resize((16, 16), Image.NEAREST) for c in cols]


DUST = frames(5, range(0, 5))       # the white puff, smallest to largest
SPARKLE = frames(1, range(4, 8))    # the white glint

# Layout: one row of mats, one row of small pieces. Kept in step with art/campusPicnicAtlas.ts.
PIECES = {}
atlas = Image.new('RGBA', (16 * 13, MAT_H + 16))
for i, m in enumerate(MATS):
    atlas.alpha_composite(m, (i * MAT_W, 0)); PIECES[f'mat{i}'] = (i * MAT_W, 0, MAT_W, MAT_H)
x = 0
for name, img in [('basketBack', BASKET_BACK), ('basketFront', BASKET_FRONT), ('vaseBack', VASE_BACK), ('vaseFront', VASE_FRONT), *[(f'dust{i}', f) for i, f in enumerate(DUST)], *[(f'sparkle{i}', f) for i, f in enumerate(SPARKLE)]]:
    atlas.alpha_composite(img, (x, MAT_H)); PIECES[name] = (x, MAT_H, 16, 16); x += 16
assert x <= atlas.width, 'second row too long'
os.makedirs(os.path.dirname(OUT), exist_ok=True)
atlas.save(OUT)
print(OUT, atlas.size)
for k, v in PIECES.items(): print(f'  {k}: {v}')

if preview:
    grass = (104, 160, 72, 255)
    board = Image.new('RGBA', (MAT_W * 3 + 40, MAT_H + 40), grass)
    salad = sheet('Maps/springobjects..png').crop((64, 128, 80, 144))   # Salad and Poppy, only to judge the preview
    poppy = sheet('Maps/springobjects..png').crop((376 % 24 * 16, 376 // 24 * 16, 376 % 24 * 16 + 16, 376 // 24 * 16 + 16))
    for i, m in enumerate(MATS):
        board.alpha_composite(m, (8 + i * (MAT_W + 8), 6))
        bx, by = 8 + i * (MAT_W + 8) + 6, 14
        board.alpha_composite(BASKET_BACK, (bx, by))
        if i != 1: board.alpha_composite(salad, (bx, by - 3))
        board.alpha_composite(BASKET_FRONT, (bx, by))
        vx, vy = bx + 20, by - 2
        board.alpha_composite(VASE_BACK, (vx, vy))
        for k, (fx, fy) in enumerate([(-4, -6), (4, -5), (0, -8)][:i + 1]):
            board.alpha_composite(poppy, (vx + fx, vy + fy))
        board.alpha_composite(VASE_FRONT, (vx, vy))
    for i, f in enumerate(DUST + SPARKLE): board.alpha_composite(f, (4 + i * 16, MAT_H + 16))
    board.resize((board.width * 6, board.height * 6), Image.NEAREST).save(preview)
    print('preview', preview)
