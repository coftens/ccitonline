"""Extract only the runtime sheets used by T1; original collection stays outside Git."""
from pathlib import Path
from hashlib import sha256
import argparse
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument('source', type=Path, help='Owner-supplied Stardew valley directory')
args = parser.parse_args()
target = Path(__file__).resolve().parents[2] / 'apps/client/public/assets/farming/stardew'
for relative, name, size, crop in [
    ('Animals/Pig..png', 'trufflePig.png', (128, 160), (0, 0, 128, 128)),
    ('Buildings/Stable..png', 'truffleShelterParts.png', (64, 96), (0, 0, 64, 96)),
]:
    source = args.source / relative
    with Image.open(source) as image:
        assert image.size == size, f'Unexpected source dimensions: {relative}'
        image.convert('RGBA').crop(crop).save(target / name, optimize=True)
    print(f'{relative}: sha256 {sha256(source.read_bytes()).hexdigest()} -> {name} {crop}')
