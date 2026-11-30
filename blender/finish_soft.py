"""
Finishes the soft set's renders (blender/make_soft.py): lays each object on its pale page, over a soft shadow of its own colour.

Run:  python3 blender/finish_soft.py   (npm run soft does it after the renders)
"""
from pathlib import Path

from PIL import Image, ImageFilter

OUT = Path(__file__).resolve().parent.parent / "platforms" / "soft"
PAGE = (240, 241, 246)
SHADOW = {"down": 0.075, "small": 0.8, "blur": 0.04, "strong": 0.55}   # as shares of the picture's size


def finished(path, colour):
    art = Image.open(path).convert("RGBA")
    size = art.width
    # The shadow: the object's own outline, made smaller, dropped and blurred, in its colour.
    small = round(size * SHADOW["small"])
    outline = art.getchannel("A").resize((small, small), Image.LANCZOS)
    shade = Image.new("L", art.size, 0)
    shade.paste(outline, ((size - small) // 2, (size - small) // 2 + round(size * SHADOW["down"])))
    shade = shade.filter(ImageFilter.GaussianBlur(size * SHADOW["blur"])).point(lambda v: round(v * SHADOW["strong"]))
    page = Image.new("RGBA", art.size, PAGE + (255,))
    page.paste(Image.new("RGBA", art.size, colour + (255,)), (0, 0), shade)
    page.alpha_composite(art)
    page = page.convert("RGB")
    page.save(path.with_name(path.stem + "-page.png"))
    return page


COLOURS = {
    "websitehub": "#2b9bff", "surveyhub": "#a08a5b", "translationhub": "#5b6cff", "correspondencehub": "#0b4a8f", "aderp": "#c8372f",
    "committeehub": "#3a2fd0", "onehub": "#ce3a30", "servicehub": "#d9605c", "onebot": "#c239f0", "knowledge": "#149c7c",
    "askbar": "#c239f0", "empty": "#7a86a6", "home": "#33457a",
}
pages = []
for name, colour in COLOURS.items():
    if (OUT / f"{name}.png").exists():
        pages.append(finished(OUT / f"{name}.png", tuple(int(colour[i:i + 2], 16) for i in (1, 3, 5))))
# One sheet of them all, five across.
cell, across = 400, 5
sheet = Image.new("RGB", (cell * across, cell * -(-len(pages) // across)), PAGE)
for index, page in enumerate(pages):
    sheet.paste(page.resize((cell, cell), Image.LANCZOS), (cell * (index % across), cell * (index // across)))
sheet.save(OUT / "sheet.png")
