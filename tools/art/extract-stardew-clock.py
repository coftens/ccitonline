"""Crop the user-supplied Cursors atlas into the clock's runtime pieces (requires Pillow)."""
from pathlib import Path
import sys
from PIL import Image

source = Path(sys.argv[1])
target = Path(__file__).resolve().parents[2] / 'apps/client/public/assets/farming/stardew'
atlas = Image.open(source).convert('RGBA')
assert atlas.width >= 430 and atlas.height >= 500
face = atlas.crop((333, 431, 405, 488))
# Clear the baked-in season placeholder with the original empty weather recess.
face.paste(atlas.crop((359, 447, 374, 457)), (53, 16))
face.save(target / 'clock-face.png')
atlas.crop((321, 477, 330, 496)).save(target / 'clock-hand.png')
atlas.crop((406, 441, 418, 473)).save(target / 'season-stamps.png')
clear = atlas.crop((341, 421, 353, 429))
cloud = atlas.crop((365, 421, 377, 429))
# The campus has cloudy/fog weather too; remove the rain marks from the source cloud.
cloud.paste(Image.new('RGBA', (12, 3), (128, 199, 255, 255)), (0, 5))
weather = Image.new('RGBA', (12, 40))
for i, piece in enumerate([clear, cloud, atlas.crop((329, 421, 341, 429)),
                           atlas.crop((365, 421, 377, 429)), atlas.crop((401, 421, 413, 429))]):
    weather.paste(piece, (0, i * 8))
weather.save(target / 'weather-stamps.png')
