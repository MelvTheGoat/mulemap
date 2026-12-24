"""Join the pictures from "npm run record" into docs/images/mulemap.gif.

Run: uv run --with pillow python tools/make_gif.py
"""

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parents[1]
PICTURES = ROOT / "web/test-results/recording"

captions = json.loads((PICTURES / "captions.json").read_text())
frames = []
for i, c in enumerate(captions):
    picture = Image.open(PICTURES / f"{i:02d}.png").convert("RGB")
    frame = Image.new("RGB", (picture.width, picture.height + 56), "#073d35")
    frame.paste(picture, (0, 0))
    ImageDraw.Draw(frame).text((frame.width / 2, picture.height + 28), c["caption"], font=ImageFont.load_default(20), fill="white", anchor="mm")
    frames.append(frame.quantize(64, dither=Image.Dither.NONE))
out = ROOT / "docs/images/mulemap.gif"
out.parent.mkdir(exist_ok=True)
frames[0].save(out, save_all=True, append_images=frames[1:], duration=[c["seconds"] * 1000 for c in captions], loop=0, optimize=False)
print(f"{out.relative_to(ROOT)}: {sum(c['seconds'] for c in captions)} seconds, {out.stat().st_size / 1024:.0f} KB")
