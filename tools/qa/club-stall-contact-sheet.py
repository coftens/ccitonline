"""Build a labeled contact sheet from actual screenshots, without altering their colors or content."""
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw

folder = Path(sys.argv[1] if len(sys.argv) > 1 else 'output/club-stall-night-20261110/final')
report = json.loads((folder / 'report.json').read_text(encoding='utf-8'))
for layout, zoom in [('desktop', 3), ('phone390', 2), ('landscape', 2)]:
    rows = [row for row in report['shots'] if row['layout'] == layout]
    if not rows:
        continue
    sheet = Image.new('RGB', (272 * 6, 315 * ((len(rows) + 5) // 6)), '#f4e1b9')
    draw = ImageDraw.Draw(sheet)
    for index, row in enumerate(rows):
        source = Image.open(folder / f'{layout}-{row["preset"]}-night.png')
        anchor = row['anchor']
        bounds = (round(anchor['x'] - 68 * zoom), round(anchor['y'] - 116 * zoom),
                  round(anchor['x'] + 68 * zoom), round(anchor['y'] + 36 * zoom))
        crop = source.crop(bounds).resize((272, 304), Image.Resampling.NEAREST)
        x, y = (index % 6) * 272, (index // 6) * 315
        sheet.paste(crop, (x, y + 11))
        draw.text((x + 3, y), row['preset'], fill='#000')
    sheet.save(folder / f'{layout}-contact.png')
