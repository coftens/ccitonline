"""Extract only the farm entrance pieces from the user's supplied sheets; no source collection is copied."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path('C:/www/online/使用或参考星露谷素材/Stardew valley')
OUT = ROOT / 'apps/client/public/assets/farming/stardew/entrance.png'
atlas = Image.new('RGBA', (112, 164))
logo = Image.open(SOURCE / 'LooseSprites/logo..png').convert('RGBA')
# The supplied logo is 400x220. Bake a area-filtered 100x55 game-world plaque once;
# the runtime uses whole output pixels, never a fractional image transform.
post = Image.open(SOURCE / 'Buildings/Well..png').convert('RGBA').crop((0, 24, 4, 52))
atlas.alpha_composite(post, (21, 53)); atlas.alpha_composite(post, (88, 53))
atlas.alpha_composite(logo.resize((100, 55), Image.Resampling.BOX), (6, 1))
well = Image.open(SOURCE / 'Buildings/Well..png').convert('RGBA')
atlas.alpha_composite(well.crop((0, 0, 48, 80)), (0, 84))
OUT.parent.mkdir(parents=True, exist_ok=True)
atlas.save(OUT)
print(f'Wrote {OUT.relative_to(ROOT)}: sign 0,0,112,82; well 0,84,48,80')
