"""
Finishes the stills make_platforms.py rendered. For each object, in platforms/out/<name>/, it writes (all transparent):
  <name>-<size>.png            the object, for light pages                        2048, 1024, 512
  <name>-dark-<size>.png       the object for dark pages: lit edges, clearer glass
  <name>-hover-<size>.png      the object turned a little, for hover
  <name>-shadow-<size>.png     its long cast shadow, as a layer of its own
  <name>-contact-<size>.png    a short, soft shadow straight under it, as a layer of its own
  <name>-small-<size>.png      a simpler version without the tiny details, for small sizes   256, 128, 64
  … and a .webp beside every .png of 1024 px and under
  check.png                    one sheet of all of the above
and, in platforms/out/, set-white.png and set-black.png: the whole set at 420, 130 and 64 px.

Run:  python3 blender/finish_platforms.py   (npm run platforms does both)
"""
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter, ImageOps

OUT = Path(__file__).resolve().parent.parent / "platforms" / "out"
SIZES = (2048, 1024, 512)
SMALL = (256, 128, 64)
WHITE, BLACK = (255, 255, 255), (14, 15, 18)
GLOW = {"wide": 0.022, "strong": 0.28}   # how far the light of lit parts spreads (share of the picture), and how strongly it shows
NAMES = [path.name for path in sorted(OUT.iterdir()) if (path / "object.png").exists()]


def fade(wide, band=0.1):
    """White in the middle, running to black over the outer `band` of the square: a shadow never ends in a cut edge."""
    ramp = Image.linear_gradient("L").resize((wide, wide))                      # black at the top … white at the bottom
    near = ImageChops.darker(ramp, ImageOps.flip(ramp))                         # distance from top and bottom
    both = ImageChops.darker(near, near.rotate(90))                             # … and from the sides
    return both.point(lambda value: min(255, int(value / (255 * band) * 255)))


def clean(alpha, floor=10):
    """Takes off the faint even veil the ground picks up everywhere, so only the shadow itself is left."""
    return alpha.point(lambda value: max(0, value - floor) * 255 // (255 - floor))


def aglow(thing, source):
    """The object with the soft light of its lit parts laid over it, and a little past its edges: low and diffused, not a flare."""
    if not source.exists():
        return thing
    lit = Image.open(source).convert("RGBA").resize(thing.size)
    dark = Image.new("RGBA", lit.size, (0, 0, 0, 255))
    dark.alpha_composite(lit)
    soft = dark.convert("RGB").filter(ImageFilter.GaussianBlur(thing.width * GLOW["wide"]))
    red, green, blue = soft.split()
    amount = ImageChops.lighter(ImageChops.lighter(red, green), blue).point(lambda value: min(255, int(value * GLOW["strong"])))
    if amount.getextrema()[1] < 8:
        return thing
    # Outside the object: a faint halo in the glow's own colour. On the object: the glow added to what is there, so colours stay colours.
    halo = soft.point(lambda value: min(255, value * 4)).convert("RGBA")
    halo.putalpha(amount)
    warmed = ImageChops.screen(thing.convert("RGB"), soft.point(lambda value: int(value * GLOW["strong"] * 0.4))).convert("RGBA")
    warmed.putalpha(thing.getchannel("A"))
    halo.alpha_composite(warmed)
    return halo


def layers(name):
    """Every finished picture of one object, at the size it was rendered."""
    folder = OUT / name
    seen = lambda file: Image.open(folder / file).convert("RGBA")
    made = {
        "": aglow(seen("object.png"), folder / "lit.png"),
        "-dark": aglow(seen("dark.png"), folder / "lit.png"),
        "-hover": aglow(seen("hover.png"), folder / "hover-lit.png"),
        "-small": aglow(seen("small.png"), folder / "small-lit.png"),
    }
    for kind in ("shadow", "contact"):
        shadow = seen(f"{kind}.png")
        shadow.putalpha(ImageChops.multiply(clean(shadow.getchannel("A")), fade(shadow.width)))
        made[f"-{kind}"] = shadow
    return made


def on(ground, size, *pictures):
    sheet = Image.new("RGBA", (size, size), ground + (255,))
    for picture in pictures:
        sheet.alpha_composite(picture.resize((size, size), Image.LANCZOS))
    return sheet.convert("RGB")


def save(picture, size, target):
    sized = picture.resize((size, size), Image.LANCZOS)
    sized.save(target.parent / (target.name + ".png"))
    if size <= 1024:
        sized.save(target.parent / (target.name + ".webp"), quality=90, method=6)


everything = {}
for name in NAMES:
    made = everything[name] = layers(name)
    folder = OUT / name
    if made[""].width >= SIZES[0]:
        for kind, picture in made.items():
            for size in SMALL if kind == "-small" else SIZES:
                save(picture, size, folder / f"{name}{kind}-{size}")
    big = 640
    sheet = Image.new("RGB", (big * 5, big), (128, 128, 128))
    outline = Image.new("RGB", (big, big), WHITE)
    outline.paste((0, 0, 0), mask=made[""].resize((big, big), Image.LANCZOS).getchannel("A"))
    small = Image.new("RGB", (big, big), WHITE)
    small.paste(BLACK, (0, big // 2, big, big))
    for column, size in enumerate((256, 130, 64, 32)):
        for row, ground in enumerate((WHITE, BLACK)):
            small.paste(on(ground, size, made["-small"]), (20 + (0, 270, 410, 490)[column], 20 + row * big // 2))
    for column, picture in enumerate((on(WHITE, big, made["-contact"], made[""]), on(WHITE, big, made["-shadow"], made["-hover"]), on(BLACK, big, made["-dark"]), small, outline)):
        sheet.paste(picture, (column * big, 0))
    sheet.save(folder / "check.png")
    alpha = made[""].getchannel("A")
    box = alpha.point(lambda value: 255 if value > 128 else 0).getbbox()
    wide = alpha.width
    print(f"finished {name}: takes {round((box[2] - box[0]) / wide * 100)}% × {round((box[3] - box[1]) / wide * 100)}% of the square, clear margin {round(min(box[0], box[1], wide - box[2], wide - box[3]) / wide * 100)}%")

# The whole set together: on white (with the contact shadow) and on near-black (the dark version), at 420 and 130 px, and the small version at 64.
cell, columns = 420, 5
rows = -(-len(NAMES) // columns)
for ground, label in ((WHITE, "white"), (BLACK, "black")):
    sheet = Image.new("RGB", (cell * columns, (cell + 170) * rows), ground)
    for index, name in enumerate(NAMES):
        made = everything[name]
        x, y = (index % columns) * cell, (index // columns) * (cell + 170)
        main = (made["-contact"], made[""]) if ground == WHITE else (made["-dark"],)
        sheet.paste(on(ground, cell, *main), (x, y))
        sheet.paste(on(ground, 130, *main), (x + 90, y + cell + 10))
        sheet.paste(on(ground, 64, made["-small"]), (x + 250, y + cell + 43))
    sheet.save(OUT / f"set-{label}.png")
print("wrote the set sheets")
