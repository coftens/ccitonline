"""Extract only G08's runtime sheets from the user-supplied original collection."""
from pathlib import Path
from hashlib import sha256
import argparse
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument('source', type=Path)
args = parser.parse_args()
target = Path(__file__).resolve().parents[2] / 'apps/client/public/assets/farming/stardew'
for relative, name, size, crop in [
    ('Buildings/Junimo Hut..png', 'harvesterHut.png', (256, 64), (0, 0, 224, 64)),
    ('Characters/Junimo..png', 'harvesterHelper.png', (128, 128), (0, 0, 128, 96)),
]:
    source = args.source / relative
    with Image.open(source) as image:
        assert image.size == size, f'Unexpected source dimensions: {relative}'
        image.convert('RGBA').crop(crop).save(target / name, optimize=True)
    print(f'{relative}: sha256 {sha256(source.read_bytes()).hexdigest()} -> {name} {crop}')
