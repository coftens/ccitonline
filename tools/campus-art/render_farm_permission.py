"""Render the two relevant mail excerpts; keep the source PDF local and mask email addresses."""
import argparse
import hashlib
import json
from pathlib import Path

import fitz
from PIL import Image, ImageDraw

parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
parser.add_argument("--out", type=Path, default=Path("apps/client/public/credits"))
parser.add_argument("--record", type=Path, default=Path("output/pdf/stardew-permission/render.json"))
args = parser.parse_args()
doc = fitz.open(args.source)
assert len(doc) == 2, "Expected the supplied two-page mail thread"
assert "It's fine to use Stardew Valley assets" in doc[0].get_text()
assert "I confirm that we agree to all three conditions" in doc[1].get_text()
args.out.mkdir(parents=True, exist_ok=True)
records = []
for index, name, box in [
    (0, "stardew-permission-reply.png", (0, 588, 1684.08, 794)),
    (1, "stardew-permission-acceptance.png", (0, 63, 1684.08, 241)),
]:
    page, clip, scale = doc[index], fitz.Rect(box), 2
    pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), clip=clip, alpha=False)
    image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    draw, masked = ImageDraw.Draw(image), 0
    for x0, y0, x1, y1, word, *_ in page.get_text("words"):
        if "@" not in word:
            continue
        rect = fitz.Rect(x0, y0, x1, y1) & clip
        if rect.is_empty:
            continue
        draw.rectangle(((rect.x0 - clip.x0) * scale - 1, (rect.y0 - clip.y0) * scale - 1,
                        (rect.x1 - clip.x0) * scale + 1, (rect.y1 - clip.y0) * scale + 1), fill="#d6d2ca")
        masked += 1
    target = args.out / name
    image.save(target, optimize=True)
    records.append({"file": target.as_posix(), "page": index + 1, "clip": box,
                    "size": list(image.size), "maskedEmailBoxes": masked,
                    "sha256": hashlib.sha256(target.read_bytes()).hexdigest()})
args.record.parent.mkdir(parents=True, exist_ok=True)
args.record.write_text(json.dumps({"sourceSha256": hashlib.sha256(args.source.read_bytes()).hexdigest(),
                                  "method": "PDF raster crop, email boxes masked; no text reflow or replacement",
                                  "images": records}, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({"images": records}, ensure_ascii=False))
