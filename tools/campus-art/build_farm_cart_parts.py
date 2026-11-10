"""Extract only the original Stardew pixels used by the campus harvest handcart.

The resulting handCartParts.png is a small runtime atlas, not a copy of the source
collection. The cart is a campus composition, not an original complete vehicle.
"""
from pathlib import Path
import argparse
from PIL import Image, ImageDraw

parser = argparse.ArgumentParser()
parser.add_argument("--source", type=Path, default=Path("C:/www/online/使用或参考星露谷素材/Stardew valley"))
parser.add_argument("--output", type=Path, default=Path("apps/client/public/assets/farming/stardew/handCartParts.png"))
args = parser.parse_args()
cursor = Image.open(args.source / "LooseSprites/Cursors..png").convert("RGBA")
minecart = Image.open(args.source / "Minigames/MineCart..png").convert("RGBA")
atlas = Image.new("RGBA", (96, 64))
atlas.alpha_composite(minecart.crop((24, 144, 54, 164)), (0, 0))
atlas.alpha_composite(cursor.crop((526, 218, 556, 240)), (32, 0))
wheel = cursor.crop((211, 1428, 235, 1452))
mask = Image.new("L", wheel.size)
ImageDraw.Draw(mask).polygon([(9,1),(16,1),(20,3),(23,7),(23,17),(20,21),(16,23),(8,23),(4,21),(1,17),(0,8),(3,4)], fill=255)
for y in range(wheel.height):
    for x in range(wheel.width):
        r, g, b, a = wheel.getpixel((x, y))
        # Remove the original merchant body and grey ground behind the spokes.
        if not mask.getpixel((x, y)) or (b > r and g >= r) or (b > 2*g and r > 2*g):
            wheel.putpixel((x, y), (r, g, b, 0))
atlas.alpha_composite(wheel, (0, 24))
atlas.alpha_composite(cursor.crop((530, 218, 550, 221)), (28, 24))
atlas.alpha_composite(cursor.crop((160, 1385, 196, 1401)), (28, 32))
args.output.parent.mkdir(parents=True, exist_ok=True)
atlas.save(args.output)
print(f"Wrote {args.output}: original minecart body, basket, merchant wheel, basket rim and cloth; 96x64")
