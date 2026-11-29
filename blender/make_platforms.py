"""
The platform objects: thirteen small devices, one per platform or portal piece, made as real things simplified: an anodised
case, a sheet of dark glass lit with flowing colour, frosted glass, matte metal.

The look, the same for all of them:
  - one camera: 20° above and 25° to the side. The objects are posed; the camera never moves;
  - every object takes the same share of its square, inside an 8% clear margin;
  - one studio: a hard key light from the top left, a little light from the room, a light from behind for the edges, and two
    tinted lamps that show only in reflections and through glass;
  - no letters, numbers, flags, emblems, people or faces.

It makes two things.

1. Stills (the default), into platforms/out/<name>/, which is not kept in the repository: the object alone, a version for dark
   pages, one turned a little for hover, its long shadow and a short contact shadow as layers of their own, a simpler small
   version, and a picture of only its own light. blender/finish_platforms.py then makes the sizes, the glow and the check sheets.

2. Models for the live page (--models), into public/platforms/<name>/: the shapes with one shared layout (<name>.glb), the
   light that falls on them, baked (light.jpg), and the shadow on the ground (shadow.png); and public/platforms/models.json.
   src/platforms/main.ts draws them.

It is built with the shapes of the Icons set (blender/make_icons.py).

Run:  npm run platforms                    every still of every object (about two hours)
      npm run platforms -- --test          small and quick
      npm run platforms -- --just aderp    one object
      npm run platforms:models             the models and their baked light (about 45 minutes); also takes --just and --test
"""
import colorsys
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "platforms" / "out"        # the stills: not kept in the repository
MODELS = ROOT / "public" / "platforms"   # the models and baked light for the live page
TEST = "--test" in sys.argv
SIMPLE = False   # set while the small, simpler version of an object is being built: its tiny details are left out
JUST = sys.argv[sys.argv.index("--just") + 1] if "--just" in sys.argv else None

# The shapes and material helpers of the Icons set, without running it.
kit = {"__file__": str(ROOT / "blender" / "make_icons.py"), "__name__": "kit"}
exec(compile((ROOT / "blender" / "make_icons.py").read_text().rsplit("\nmain()", 1)[0], "make_icons.py", "exec"), kit)
Icon, plain, glass, grain, shader_of, linear, graded = (kit[name] for name in ("Icon", "plain", "glass", "grain", "shader_of", "linear", "graded"))
rounded, box, disc, arc, dashes, stroke = (kit[name] for name in ("rounded", "box", "disc", "arc", "dashes", "stroke"))

LOOK = {
    "picture": 512 if TEST else 2048,
    "samples": 32 if TEST else 160,
    "lens": 90.0,
    "from": (0.397, -0.852, 0.342),   # where the camera stands, seen from the object: 25° to its right and 20° above. The same for every object
    "away": 9.6,
    "fills": 0.84,                # the most of the square an object may take, either way: 8% is left clear on each side
    "weight": 0.71,               # … and what every object takes on average (the root of its width times its height), so they weigh alike
    "sun": 2.8,                   # the main light, from the top left, `soft` degrees wide
    "soft": 5.0,
    "room": 0.2,                 # even light from everywhere, so nothing in shade goes dark
    "fill": 70.0,                # a soft lamp low on the right
    "rim": 520.0,                 # one from behind, for the top edges
    "clay": 0.8,                  # how light the white clay is
    "grey": 0.6,                 # … the light grey clay
    "frost": 0.6,
    "bevel": 0.03,
    "tab": 0.03,                  # how rounded the corners of a card's tab are
    "bezel": 0.02,                # the case left clear round every screen, as a share of the icon's width (the square it is framed in): the same on every icon
    "margin": 0.066,              # … which, for the object being built, is this much of it (m). Worked out per object by `measured`
    "few": 16 if TEST else 48,    # samples for the layers that are only shadow or only the object's own light
    "edge": 2.4,                  # how much stronger the light from behind is in the version for dark pages
    "hover": 10.0,                # how far (degrees) the hover version is turned
}
kit["LOOK"].update({"bevel": LOOK["bevel"], "at": (0.0, 0.0, 0.0)})


def run(colour):
    """The platform's colour drawn out into a run of three: a lighter, cooler one, itself, and a deeper one. Surfaces grade along it."""
    red, green, blue = (int(colour.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4))
    hue, light, strong = colorsys.rgb_to_hls(red, green, blue)

    def turned(by, lightness, strength):
        return linear("#" + "".join(f"{round(v * 255):02x}" for v in colorsys.hls_to_rgb((hue + by) % 1.0, lightness, strength)))

    return turned(-0.045, min(0.7, light + 0.12), min(1.0, strong + 0.1)), linear(colour), turned(0.05, max(0.2, light - 0.2), min(1.0, strong + 0.05)), turned(0.11, 0.68, 1.0)


def materials(colour):
    """The one kit every object is made from: satin white, the platform's colour as a graded satin, frosted glass, matte metal."""
    pale, tone, deep, far = run(colour)
    wash = lambda white, part: tuple(white * (1 - part) + v * part for v in tone[:3]) + (1.0,)   # a white or grey with a little of the colour in it

    def satin(name, base, rough=0.36, coat=0.35):
        made = plain(name, base, rough=rough, coat=coat)
        shader_of(made).inputs["Coat Roughness"].default_value = 0.25
        return made

    def grade(name, first, second):
        made = graded(name, first, second, rough=0.32, coat=0.45)
        shader_of(made).inputs["Coat Roughness"].default_value = 0.2
        return made

    def lit(name, shade, strength):
        """Something on a screen: it shows only by its own light, so the studio's light does not wash it out."""
        made = plain(name, shade, rough=0.5, glow=strength)
        shader_of(made).inputs["Base Color"].default_value = (0.01, 0.01, 0.012, 1.0)
        return made

    def field(name, colours, strength):
        """A screen showing no page, only colour: the run of `colours` flowing corner to corner, bent softly, by its own light."""
        made = lit(name, colours[0], strength)
        tree = made.node_tree
        where = tree.nodes.new("ShaderNodeTexCoord")
        split = tree.nodes.new("ShaderNodeSeparateXYZ")
        tree.links.new(where.outputs["Generated"], split.inputs[0])
        bend = tree.nodes.new("ShaderNodeTexNoise")
        bend.inputs["Scale"].default_value = 1.1
        bend.inputs["Detail"].default_value = 0.0
        tree.links.new(where.outputs["Generated"], bend.inputs["Vector"])
        total = tree.nodes.new("ShaderNodeMath")
        total.operation = "ADD"
        tree.links.new(split.outputs["X"], total.inputs[0])
        tree.links.new(split.outputs["Z"], total.inputs[1])
        bent = tree.nodes.new("ShaderNodeMath")
        bent.operation = "MULTIPLY_ADD"                      # (x + z) × 0.34 + noise, about 0 … 1 across the screen
        bent.inputs[1].default_value = 0.34
        tree.links.new(total.outputs[0], bent.inputs[0])
        tree.links.new(bend.outputs[0], bent.inputs[2])
        level = tree.nodes.new("ShaderNodeMapRange")
        level.inputs["From Min"].default_value = 0.3
        level.inputs["From Max"].default_value = 1.25
        tree.links.new(bent.outputs[0], level.inputs["Value"])
        ramp = tree.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "B_SPLINE"
        ramp.color_ramp.elements[0].color = colours[0]
        ramp.color_ramp.elements[1].color = colours[-1]
        for index, colour in enumerate(colours[1:-1], start=1):
            ramp.color_ramp.elements.new(index / (len(colours) - 1)).color = colour
        tree.links.new(level.outputs[0], ramp.inputs[0])
        tree.links.new(ramp.outputs["Color"], shader_of(made).inputs["Emission Color"])
        return made

    return {
        "clay": satin("White", wash(LOOK["clay"], 0.02)),
        "grey": satin("Soft", wash(LOOK["grey"], 0.1)),
        "mark": satin("Mark", wash(0.26, 0.16)),
        "colour": grade("Colour", pale, tone),
        "glass": glass("Frosted Glass", tuple(0.72 + 0.28 * v for v in pale[:3]) + (1.0,), rough=LOOK["frost"], through=0.5),
        "glassorange": glass("Frosted Glass Orange", (1.0, 0.62, 0.45, 1.0), rough=LOOK["frost"], through=0.5),
        "glow": plain("Glow", tone, rough=0.5, glow=1.5),   # a lit core, only ever inside frosted glass
        # Hardware: machined, anodised and moulded parts, and things that are lit.
        "alu": grain(plain("Aluminium", (0.6, 0.61, 0.62, 1.0), rough=0.42, metal=1.0), scale=420.0, deep=0.03),
        "anodised": grain(plain("Anodised", tone, rough=0.36, metal=1.0), scale=420.0, deep=0.03),
        "steel": plain("Steel", (0.12, 0.12, 0.13, 1.0), rough=0.45, metal=1.0),
        "black": plain("Black", (0.012, 0.012, 0.014, 1.0), rough=0.22, coat=0.8),
        "orange": plain("Orange", linear("#ff4a12"), rough=0.4),
        "lit": lit("Lit", tone, 3.2),
        "litwhite": lit("Lit White", (0.9, 0.93, 1.0, 1.0), 1.6),
        "field": field("Field", [deep, tone, pale, far, linear("#ff7a4a")], 1.0),
        "litorange": lit("Lit Orange", linear("#ff4a12"), 3.2),
        "_lamps": (pale, deep),
        "_lit": lit,
    }


# ---------------------------------------------------------------- the objects ----
def shift(outline, across=0.0, up=0.0):
    """An outline moved in its own plane, so a detail stays flat on a slab that leans or is turned."""
    if isinstance(outline[0], (list, tuple)):   # several outlines
        return [shift(one, across, up) for one in outline]
    return [point + Vector((across, up)) for point in outline]


def grown(outline, by):
    """An outline made larger about its own middle."""
    middle = sum(outline, Vector((0.0, 0.0))) / len(outline)
    return [middle + (point - middle) * by for point in outline]


def websitehub(made):
    """
    A real thing, simplified: a touch-screen unit for putting a website together. An anodised case leaning back on its fold-out
    stand, its whole front one sheet of glass lit with flowing colour.
    """
    back = 11.0                                                              # how far it leans back on its stand
    icon = Icon(made, lean=-back)
    case = box(2.4, 1.8, 0.26)
    icon.slab(case, 0.3, "anodised", bevel=LOOK["margin"] * 0.6)
    face = -0.15                                                             # the front of the case
    icon.slab(box(1.5, 1.74, 0.1), 0.05, "anodised", at=(0.0, 0.453, 0.037), tip=19.0, bevel=0.012)   # the stand
    icon.tube([(-0.62, 0.0), (0.62, 0.0)], 0.04, "steel", at=(0.0, 0.17, 0.87))
    icon.slab(box(0.26, 0.1, 0.045), 0.05, "orange", at=(0.74, 0.0, 0.905), flat=True, bevel=0.014)   # the power key
    # The screen shows no page, only its colour, flowing; and the three lights of a window.
    glazed(icon, case, 0.3)
    if not SIMPLE:
        icon.slab([shift(disc(0.032, 24), x, 0.6) for x in (-0.9, -0.78, -0.66)], 0.022, "litwhite", at=(0.0, face, 0.0), bevel=0.002)
    return icon


def spin(thing, degrees):
    """Turns an upright slab about the vertical, to face another way."""
    thing.rotation_euler.z = math.radians(degrees)
    return thing


def inset(outline, by):
    """
    The shape that lies `by` inside an outline, the same distance from it all the way round, as one or more smooth outlines.
    It is found by measuring: every point of a fine grid is given its distance from the outline, and the line where that
    distance is exactly `by` is traced. So it holds for any shape: round a corner it is an arc, through a narrow neck it
    narrows, and where the shape is thinner than twice `by` it simply stops.
    """
    step = 0.006
    points = np.array([(point.x, point.y) for point in outline])
    starts, ends = points, np.roll(points, -1, axis=0)
    low, high = points.min(axis=0) - step * 2, points.max(axis=0) + step * 2
    across, up = np.arange(low[0], high[0], step), np.arange(low[1], high[1], step)
    x, y = np.meshgrid(across, up)
    near = np.full(x.shape, 1e9)
    inside = np.zeros(x.shape, dtype=bool)
    for (ax, ay), (bx, by_) in zip(starts, ends):
        dx, dy = bx - ax, by_ - ay
        long = dx * dx + dy * dy
        if long < 1e-14:
            continue
        part = np.clip(((x - ax) * dx + (y - ay) * dy) / long, 0.0, 1.0)
        near = np.minimum(near, np.hypot(x - (ax + part * dx), y - (ay + part * dy)))
        crosses = ((ay > y) != (by_ > y)) & (x < ax + (y - ay) * dx / (dy if abs(dy) > 1e-14 else 1e-14))
        inside ^= crosses
    field = np.where(inside, near, -near) - by            # above zero: inside the inset shape
    # Trace the zero line, square by square (marching squares): each square the line passes through gives one short piece.
    def cut(first, second):                                # where the line crosses between two grid points
        (r1, c1), (r2, c2) = first, second
        a, b = field[r1, c1], field[r2, c2]
        t = a / (a - b)
        return (across[c1] + (across[c2] - across[c1]) * t, up[r1] + (up[r2] - up[r1]) * t)

    above = field > 0
    mixed = np.argwhere((above[:-1, :-1].astype(int) + above[1:, :-1] + above[:-1, 1:] + above[1:, 1:]) % 4 != 0)
    joins = {}
    for row, column in mixed:
        corners = [(row, column), (row, column + 1), (row + 1, column + 1), (row + 1, column)]
        sides = [(corners[i], corners[(i + 1) % 4]) for i in range(4) if above[corners[i]] != above[corners[(i + 1) % 4]]]
        for pair in (sides[:2], sides[2:]):
            if len(pair) != 2:
                continue
            one, two = tuple(sorted(pair[0])), tuple(sorted(pair[1]))
            joins.setdefault(one, []).append(two)
            joins.setdefault(two, []).append(one)
    traced, seen = [], set()
    for begin in joins:
        if begin in seen:
            continue
        loop, here, came = [], begin, None
        while here not in seen:
            seen.add(here)
            loop.append(cut(*here))
            onward = [other for other in joins[here] if other != came and other not in seen]
            if not onward:
                break
            came, here = here, onward[0]
        if len(loop) > 24:                                 # small specks are left out
            traced.append([Vector(point) for point in loop[::2]])
    return traced


def glazed(icon, outline, thick, show="field", **where):
    """A lit screen set into the front of a slab: the case shows round it as a margin of one width, the same on every object."""
    icon.slab(inset(outline, LOOK["margin"]), thick + 0.008, show, bevel=0.002, **where)


def stand(icon, top, behind, wide, back, opens=19.0):
    """A fold-out stand hinged at the top of a unit's back (`top` above its middle), its foot on the ground level with the unit's own."""
    long = 2 * top * math.cos(math.radians(back)) / math.cos(math.radians(opens - back))
    lean = math.radians(opens)
    icon.slab(box(wide, long, 0.1), 0.05, "anodised", at=(0.0, behind + math.sin(lean) * long / 2, top - math.cos(lean) * long / 2), tip=opens, bevel=0.012)


def dome(icon, radius, at, on=None, glass="glass"):
    """A frosted glass button on a steel collar; lit from beneath when `on` names a light."""
    x, y, z = at
    icon.slab(disc(radius * 1.2, 48), 0.03, "steel", at=at, bevel=0.006)
    if on:
        icon.slab(disc(radius * 1.08, 48), 0.036, on, at=at, bevel=0.002)
    icon.slab(disc(radius, 64), 0.2, glass, at=(x, y - 0.07, z), bevel=min(0.05, radius * 0.4))


def surveyhub(made):
    """A real thing, simplified: an answering pad. A tall unit with a clip, its whole front one touch screen: a tick on flowing colour, and along the bottom a bar of five places to rate with, drawn on the screen, one chosen."""
    back = 11.0
    icon = Icon(made, lean=-back)
    body = box(1.7, 2.25, 0.26)
    icon.slab(body, 0.24, "anodised", bevel=LOOK["margin"] * 0.6)
    glazed(icon, body, 0.24)                                                                            # the screen: the whole front, inside its margin
    icon.slab(stroke([(-0.3, 0.02), (-0.08, -0.22), (0.38, 0.3)], 0.13), 0.258, "litwhite", at=(0.0, 0.0, 0.26), bevel=0.004)
    if not SIMPLE:
        # The rating bar, on the screen: a dark strip with five lit places, the chosen one larger and in the accent.
        icon.slab(box(1.3, 0.36, 0.18), 0.254, "black", at=(0.0, 0.0, -0.7), bevel=0.003)
        for index, x in enumerate((-0.48, -0.24, 0.0, 0.24, 0.48)):
            chosen = index == 3
            icon.slab(disc(0.11 if chosen else 0.07, 40), 0.26, "litorange" if chosen else "litwhite", at=(x, 0.0, -0.7), bevel=0.003)
    icon.slab(box(0.8, 0.34, 0.1), 0.4, "alu", at=(0.0, 0.0, 1.04), bevel=0.04)
    stand(icon, 1.1, 0.14, 1.1, back)
    return icon


def translationhub(made):
    """Two speech bubbles that lock together like puzzle pieces: one a lit unit, one of frosted glass with three lights in it."""
    icon = Icon(made, lean=-11)

    def knob(radius, first, last, steps=24):
        return [(0.21 + radius * math.cos(math.radians(first + (last - first) * i / steps)), 0.1 + radius * math.sin(math.radians(first + (last - first) * i / steps)), 0.0) for i in range(steps + 1)]

    left = rounded([(-1.25, -0.6, 0.3), (-1.02, -0.6, 0.04), (-1.08, -1.1, 0.09), (-0.42, -0.6, 0.04), (0.0, -0.6, 0.2)] + knob(0.3, -134.4, 134.4, 40) + [(0.0, 0.85, 0.2), (-1.25, 0.85, 0.3)])
    right = rounded([(0.06, -0.85, 0.2), (0.6, -0.85, 0.03), (1.05, -1.25, 0.06), (1.0, -0.85, 0.03), (1.3, -0.85, 0.3), (1.3, 0.6, 0.3), (0.06, 0.6, 0.2)] + knob(0.35, 115.4, -115.4, 40))
    icon.slab(left, 0.26, "anodised", bevel=LOOK["margin"] * 0.6)
    glazed(icon, left, 0.26)                                                                            # its whole face is the screen, knob and all, inside its margin
    icon.slab(right, 0.22, "glass", bevel=0.06)
    if not SIMPLE:
        icon.slab([shift(disc(0.085, 32), x) for x in (0.7, 0.92, 1.14)], 0.06, "litwhite", at=(0.0, -0.02, -0.12), bevel=0.02)
    return icon


def correspondencehub(made):
    """An open envelope in metal, a V cut out of its front, and a lit glass sheet rising out of it for the letter."""
    icon = Icon(made, lean=-11)
    icon.slab(rounded([(-1.1, 0.6, 0.12), (1.1, 0.6, 0.12), (0.0, 1.5, 0.26)]), 0.07, "anodised", at=(0.0, 0.14, 0.0), tip=-10)
    icon.slab(box(2.2, 1.4, 0.2), 0.1, "anodised", at=(0.0, 0.1, 0.0), bevel=0.04)
    letter = dict(at=(0.05, 0.0, 0.5), roll=3)
    icon.slab(box(1.8, 1.5, 0.16), 0.06, "anodised", bevel=0.02, **letter)
    glazed(icon, box(1.8, 1.5, 0.16), 0.06, **letter)
    front = icon.slab(box(2.2, 1.4, 0.2), 0.12, "alu", at=(0.0, -0.1, 0.0), bevel=0.04)
    hollowed(icon, front, rounded([(0.0, -0.1, 0.18), (1.25, 0.9, 0.0), (-1.25, 0.9, 0.0)]), 0.4, at=(0.0, -0.1, 0.0))   # the V of the open envelope, cut clean through
    return icon


def aderp(made):
    """Finance and HR in one system. The TALL red: a high lit unit for the ledger, with a short stack of coins and a blank glass badge at its foot, on one base."""
    icon = Icon(made)
    icon.slab(box(1.9, 1.2, 0.36), 0.14, "alu", at=(0.0, 0.0, -1.0), flat=True, bevel=0.05)
    tower = dict(at=(-0.4, 0.14, 0.2))
    icon.slab(box(0.95, 2.26, 0.2), 0.34, "anodised", bevel=LOOK["margin"] * 0.6, **tower)
    glazed(icon, box(0.95, 2.26, 0.2), 0.34, **tower)
    if not SIMPLE:
        for level, x in enumerate((0.0, 0.03, -0.02, 0.02)):
            icon.slab(disc(0.27), 0.1, "alu", at=(0.42 + x, -0.24, -0.87 + 0.105 * level), flat=True, bevel=0.03)
        icon.slab(arc(0.15, 0.19, 0, 359.9, steps=64), 0.012, "litorange", at=(0.44, -0.24, -0.5), flat=True, bevel=0.002)
    card = dict(at=(0.58, 0.36, -0.5), tip=-14, roll=4)
    icon.slab(box(0.6, 0.82, 0.12), 0.07, "glass", bevel=0.03, **card)
    if not SIMPLE:
        icon.slab(shift(box(0.36, 0.07, 0.035), 0.0, 0.27), 0.03, "lit", bevel=0.004, **card)
    return icon


def committeehub(made):
    """A round table with six empty chairs: its top a sheet of lit glass carrying a tick."""
    icon = Icon(made, lean=22)
    icon.slab(disc(0.98, 96), 0.2, "anodised", at=(0.0, 0.0, 0.0), flat=True, bevel=LOOK["margin"] * 0.6)
    glazed(icon, disc(0.98, 96), 0.2, at=(0.0, 0.0, 0.0), flat=True)
    icon.slab(stroke([(-0.3, -0.03), (-0.08, 0.22), (0.36, -0.3)], 0.13), 0.218, "litwhite", at=(0.0, 0.0, 0.0), flat=True, bevel=0.004)
    icon.slab(disc(0.3), 0.6, "steel", at=(0.0, 0.0, -0.36), flat=True, bevel=0.03)
    icon.slab(disc(0.62), 0.1, "steel", at=(0.0, 0.0, -0.66), flat=True, bevel=0.03)
    for seat in range(6):
        angle = 30 + seat * 60
        # The seat stops just inside its back, a little narrower and higher than it, so no two of their faces lie in the same place.
        icon.slab(arc(1.1, 1.435, angle - 15, angle + 15), 0.13, "glass", at=(0.0, 0.0, -0.21), flat=True, bevel=0.045)
        icon.slab(arc(1.42, 1.56, angle - 17, angle + 17), 0.62, "anodised", at=(0.0, 0.0, 0.0), flat=True, bevel=0.045)
    return icon


def onehub(made):
    """Everything in one place. The FLAT red: one low, wide desk slab raised a little at the back, with three glass tiles docked in a row: an envelope, a calendar page, and a folder under a glass tile on its way in."""
    rise = 32.0
    icon = Icon(made, lean=rise)
    side, gap = 0.84, LOOK["margin"]                                         # three tiles, with the margin round each of them and between them
    place = side + gap
    icon.slab(box(side * 3 + gap * 4, side + gap * 2, 0.24 + gap), 0.2, "anodised", at=(0.0, 0.0, 0.0), flat=True, bevel=gap * 0.6)
    icon.slab(box(2.3, 0.6, 0.06), 0.06, "anodised", at=(0.0, 0.4, -0.4), bevel=0.02)                                      # the leg it rests on
    tile = box(side, side, 0.24)
    for x in (-place, 0.0, place):
        icon.slab(tile, 0.03, "black", at=(x, 0.0, 0.1), flat=True, bevel=0.008)
    high = 0.118
    folder = rounded([(-0.28, 0.2, 0.05), (0.28, 0.2, 0.05), (0.28, -0.14, 0.05), (0.0, -0.14, 0.03), (-0.08, -0.22, 0.03), (-0.28, -0.22, 0.05)])
    if SIMPLE:
        for x, light in ((-place, "litwhite"), (0.0, "litorange")):
            icon.slab(grown(tile, 0.62), 0.012, light, at=(x, 0.0, high), flat=True, bevel=0.002)
    else:
        icon.slab(box(0.52, 0.38, 0.07), 0.012, "litwhite", at=(-place, 0.0, high), flat=True, bevel=0.002)                   # envelope
        icon.slab(stroke([(-0.24, -0.17), (0.0, 0.03), (0.24, -0.17)], 0.05), 0.016, "black", at=(-place, 0.0, high), flat=True, bevel=0.002)
        icon.slab(box(0.48, 0.34, 0.06), 0.012, "litwhite", at=(0.0, -0.08, high), flat=True, bevel=0.002)                   # calendar page
        icon.slab(box(0.48, 0.12, 0.05), 0.012, "litorange", at=(0.0, 0.22, high), flat=True, bevel=0.002)
    icon.slab(folder, 0.012, "lit", at=(place, 0.0, high), flat=True, bevel=0.002)                                           # folder
    icon.slab(tile, 0.1, "glass", at=(place, 0.0, 0.36), flat=True, bevel=0.04)                                               # the tile on its way in
    return icon


def hollowed(icon, solid, outline, thick, **where):
    """Cuts a hollow out of a slab, so a box is one machined piece and not walls put together. Its edges are rounded after the cut, rim included."""
    cutter = icon.slab(outline, thick, "anodised", **where)
    cutter.name = "Cutter"            # only a tool: it is never drawn, baked or exported (see `parts`)
    cutter.hide_render = True
    cut = solid.modifiers.new("Hollow", "BOOLEAN")
    cut.operation = "DIFFERENCE"
    cut.object = cutter
    solid.modifiers.move(len(solid.modifiers) - 1, 1)   # after it is given its thickness, before its edges are rounded
    return solid


def servicehub(made):
    """Services, organised and easy to pick. The OPEN red: a catalogue drawer machined from one piece, open at the top, with a row of glass cards, one pulled well up and lit."""
    icon = Icon(made, lean=8)
    drawer = icon.slab(box(1.6, 2.1, 0.2), 0.86, "anodised", at=(0.0, 0.0, -0.32), flat=True, bevel=0.05)
    hollowed(icon, drawer, box(1.4, 1.9, 0.11), 0.86, at=(0.0, 0.0, -0.22), flat=True)   # walls and floor 0.1 thick
    icon.slab(box(0.56, 0.14, 0.07), 0.12, "alu", at=(0.0, -1.09, -0.3), bevel=0.04)

    def card(tab):
        """A card and its tab as one shape, its inner corners rounded a little. `tab` is -1, 0 or 1 (at the left, the middle or the right), or None for a plain card."""
        wide, tall, high, half = 0.65, 0.475, 0.095, 0.17   # the tab is `high` tall and twice `half` wide
        top = tall + high
        soft = LOOK["tab"]
        if tab is None:
            return box(wide * 2, tall * 2, 0.1)
        if tab < 0:
            shape = [(-wide, -tall, 0.1), (wide, -tall, 0.1), (wide, tall, 0.1), (-wide + half * 2, tall, soft), (-wide + half * 2, top, soft), (-wide, top, soft)]
        elif tab > 0:
            shape = [(-wide, -tall, 0.1), (wide, -tall, 0.1), (wide, top, soft), (wide - half * 2, top, soft), (wide - half * 2, tall, soft), (-wide, tall, 0.1)]
        else:
            shape = [(-wide, -tall, 0.1), (wide, -tall, 0.1), (wide, tall, 0.1), (half, tall, soft), (half, top, soft), (-half, top, soft), (-half, tall, soft), (-wide, tall, 0.1)]
        return rounded(shape)

    count = 3 if SIMPLE else 5
    for index in range(count):
        pulled = index == 1
        where = dict(at=(0.0, -0.62 + index * 1.24 / (count - 1), 0.5 if pulled else -0.05), tip=-7)
        shape = card(None if pulled else (-1, 0, 1, -1, 0)[index])   # the lit card is a plain rectangle: its screen needs no tab
        icon.slab(shape, 0.06, "anodised" if pulled else "glass", bevel=0.02, **where)
        if pulled:
            glazed(icon, shape, 0.06, **where)
    return icon


def onebot(made):
    """A rounded assistant orb of frosted glass with a soft glow inside, on a metal base, and a small chat bubble beside it. No face."""
    icon = Icon(made)
    icon.ball(0.95, "glass", (0.0, 0.0, 0.0))
    icon.ball(0.36, "glow", (0.0, 0.0, 0.0))
    icon.slab(disc(0.66), 0.24, "anodised", at=(0.0, 0.0, -0.98), flat=True, bevel=0.08)
    icon.slab(arc(0.5, 0.56, 0, 359.9, steps=96), 0.26, "lit", at=(0.0, 0.0, -0.98), flat=True, bevel=0.004)
    bubble = rounded([(-0.5, -0.32, 0.22), (-0.34, -0.32, 0.02), (-0.44, -0.6, 0.05), (-0.08, -0.32, 0.02), (0.5, -0.32, 0.22), (0.5, 0.34, 0.22), (-0.5, 0.34, 0.22)])
    icon.slab(bubble, 0.18, "anodised", at=(1.2, -0.6, 1.0), roll=6, bevel=0.06)
    if not SIMPLE:
        icon.slab([shift(disc(0.07, 28), x) for x in (-0.24, 0.0, 0.24)], 0.2, "litwhite", at=(1.2, -0.6, 1.0), roll=6, bevel=0.004)
    return icon


def knowledge(made):
    """The knowledge base: three volumes standing on a shelf, spines to the front: one in metal with a lit band, one of frosted glass, one with a lit spine."""
    icon = Icon(made)
    icon.slab(box(2.3, 1.05, 0.3), 0.12, "alu", at=(0.0, 0.0, -1.0), flat=True, bevel=0.045)
    icon.slab(box(0.56, 1.55, 0.12), 0.74, "anodised", at=(-0.7, 0.0, -0.165), bevel=0.05)
    if not SIMPLE:
        icon.slab(shift(box(0.3, 0.08, 0.035), 0.0, 0.45), 0.75, "lit", at=(-0.7, 0.0, -0.165), bevel=0.003)
    icon.slab(box(0.5, 1.82, 0.12), 0.74, "glass", at=(-0.12, 0.0, -0.03), bevel=0.05)
    third = dict(at=(0.5, 0.0, -0.29))
    icon.slab(box(0.62, 1.3, 0.12), 0.74, "anodised", bevel=LOOK["margin"] * 0.6, **third)
    glazed(icon, box(0.62, 1.3, 0.12), 0.74, **third)
    return icon


def askbar(made):
    """The ask bar: one long rounded bar of lit glass, leaning back on its stand, with a caret at one end and a glass send button at the other."""
    back = 11.0
    icon = Icon(made, lean=-back)
    bar = box(2.8, 0.86, 0.43)
    icon.slab(bar, 0.3, "anodised", bevel=LOOK["margin"] * 0.6)
    glazed(icon, bar, 0.3)
    if not SIMPLE:
        icon.slab(box(0.045, 0.3, 0.02), 0.318, "litwhite", at=(-0.9, 0.0, 0.0), bevel=0.003)
    dome(icon, 0.19, (0.93, -0.158, 0.0), on="litorange", glass="glassorange")
    stand(icon, 0.43, 0.15, 1.7, back)
    return icon


def empty(made):
    """An empty state: an open, empty tray, with one frosted glass card held above the place marked out for it."""
    icon = Icon(made, lean=12)
    icon.slab(box(2.1, 1.6, 0.22), 0.1, "anodised", at=(0.0, 0.0, -0.6), flat=True, bevel=0.04)
    for y in (-0.75, 0.75):
        icon.slab(box(2.1, 0.42, 0.14), 0.1, "anodised", at=(0.0, y, -0.42), bevel=0.04)
    for x in (-1.0, 1.0):
        spin(icon.slab(box(1.6, 0.42, 0.14), 0.1, "anodised", at=(x, 0.0, -0.42), bevel=0.04), 90)
    card = box(1.3, 0.95, 0.16)
    icon.slab(card if SIMPLE else dashes(card, 0.1, 0.08, 0.04), 0.012, "lit", at=(0.0, 0.0, -0.545), flat=True, bevel=0.002)
    icon.slab(card, 0.08, "glass", at=(0.0, 0.0, 0.12), flat=True, tip=-12, bevel=0.03)
    return icon


def home(made):
    """Home: the hub. A round base of dark glass with a glowing glass dome at its middle, and nine glass studs round it, each lit in one platform's colour."""
    icon = Icon(made, lean=16)
    icon.slab(disc(1.32, 96), 0.18, "alu", at=(0.0, 0.0, -0.7), flat=True, bevel=0.06)
    icon.slab(disc(1.32 - LOOK["margin"], 96), 0.2, "black", at=(0.0, 0.0, -0.7), flat=True, bevel=0.01)
    icon.ball(0.5, "glass", (0.0, 0.0, -0.42))
    icon.ball(0.32, "glow", (0.0, 0.0, -0.42))
    icon.slab(arc(0.5, 0.56, 0, 359.9, steps=96), 0.21, "lit", at=(0.0, 0.0, -0.7), flat=True, bevel=0.003)
    for index, (_, colour, _) in enumerate(PLATFORMS):
        angle = math.radians(90 - index * 40)
        made[f"stud{index}"] = made["_lit"](f"Stud {index}", linear(colour), 6.0)
        x, y = math.cos(angle) * 0.9, math.sin(angle) * 0.9
        icon.slab(disc(0.15, 40), 0.21, f"stud{index}", at=(x, y, -0.7), flat=True, bevel=0.003)
        icon.slab(disc(0.17, 48), 0.16, "glass", at=(x, y, -0.55), flat=True, bevel=0.06)
    return icon


PLATFORMS = [
    ("websitehub", "#2b9bff", websitehub),
    ("surveyhub", "#a08a5b", surveyhub),
    ("translationhub", "#5b6cff", translationhub),
    ("correspondencehub", "#0b4a8f", correspondencehub),
    ("aderp", "#c8372f", aderp),
    ("committeehub", "#3a2fd0", committeehub),
    ("onehub", "#ce3a30", onehub),
    ("servicehub", "#d9605c", servicehub),
    ("onebot", "#c239f0", onebot),
]
OBJECTS = PLATFORMS + [
    ("knowledge", "#149c7c", knowledge),
    ("askbar", "#c239f0", askbar),
    ("empty", "#7a86a6", empty),
    ("home", "#33457a", home),
]


# ---------------------------------------------------------------- the studio ----
def lamp(name, at, size, power, toward, colour=(1.0, 1.0, 1.0), matt=True):
    light = bpy.data.lights.new(name, "AREA")
    light.shape = "RECTANGLE"
    light.size, light.size_y = size
    light.energy = power
    light.use_shadow = False   # only the main light throws a shadow, so the shadow layer is one clean shape
    light.color = colour[:3]
    made = bpy.data.objects.new(name, light)
    made.location = at
    made.rotation_euler = (Vector(toward) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    made.visible_diffuse = matt   # with this off it lights nothing matt: it is there to be reflected, and seen through glass
    bpy.context.scene.collection.objects.link(made)


def studio(made):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.use_denoising = True
    scene.cycles.samples = LOOK["samples"]
    scene.cycles.transmission_bounces = 12
    scene.cycles.transparent_max_bounces = 12
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for device in prefs.devices:
            device.use = True
        scene.cycles.device = "GPU"
    except Exception as problem:  # noqa: BLE001
        print("rendering on the processor:", problem)
    scene.view_settings.view_transform = "Standard"   # the platform's colour comes out as given
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = LOOK["picture"]
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    world = bpy.data.worlds.new("Room")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (1.0, 1.0, 1.0, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = LOOK["room"]
    scene.world = world
    eye = bpy.data.objects.new("Eye", bpy.data.cameras.new("Eye"))
    eye.data.lens = LOOK["lens"]
    eye.location = Vector(LOOK["from"]).normalized() * LOOK["away"]
    eye.rotation_euler = (-eye.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(eye)
    scene.camera = eye
    sun = bpy.data.objects.new("Key", bpy.data.lights.new("Key", "SUN"))
    sun.data.energy = LOOK["sun"]
    sun.data.angle = math.radians(LOOK["soft"])
    sun.rotation_euler = (-Vector((-0.5, -0.32, 1.0))).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    lamp("Fill", (5.0, -3.0, 1.5), (4.0, 4.0), LOOK["fill"], (0.0, 0.0, 0.0))
    lamp("Rim", (1.5, 5.5, 4.5), (6.0, 2.0), LOOK["rim"], (0.0, 0.0, 0.0))
    pale, deep = made["_lamps"]
    lamp("Glint Left", (-6.0, -1.5, 2.5), (2.0, 6.0), 260.0, (0.0, 0.0, 0.0), colour=pale, matt=False)
    lamp("Glint Right", (5.0, 4.0, 1.0), (2.0, 6.0), 260.0, (0.0, 0.0, 0.0), colour=deep, matt=False)
    return eye


def points(things):
    """Every corner of the object, where it stands in the scene."""
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    found = []
    for thing in things:
        seen = thing.evaluated_get(graph)
        mesh = seen.to_mesh()
        found += [seen.matrix_world @ corner.co for corner in mesh.vertices]
        seen.to_mesh_clear()
    return found


def frame(eye, things):
    """Moves the camera, without turning it, until the object sits in the middle of the square at the set weight, inside the clear margin."""
    scene = bpy.context.scene
    away = LOOK["away"]
    for _ in range(5):
        seen = [world_to_camera_view(scene, eye, point) for point in points(things)]
        left, right = min(p.x for p in seen), max(p.x for p in seen)
        low, high = min(p.y for p in seen), max(p.y for p in seen)
        across = away * 36.0 / LOOK["lens"]
        turned = eye.matrix_world.to_3x3()
        eye.location += turned @ Vector(((left + right) / 2 - 0.5, (low + high) / 2 - 0.5, 0.0)) * across
        wide, tall = right - left, high - low
        nearer = away * (1.0 - max(max(wide, tall) / LOOK["fills"], math.sqrt(wide * tall) / LOOK["weight"]))
        eye.location += turned @ Vector((0.0, 0.0, -nearer))
        away -= nearer
    return away


def parts(icon):
    """An object's own parts (not the cutters that only hollow one of them out)."""
    return [thing for thing in bpy.context.scene.collection.objects if thing.parent == icon.root and not thing.name.startswith("Cutter")]


def measured(colour, build):
    """
    Sets the margin round this object's screens to LOOK["bezel"] of the width of its icon. The object is built once only to
    see how large it comes out in its square (which does not depend on the margin), and that gives the margin in its own size.
    """
    bpy.ops.wm.read_factory_settings(use_empty=True)
    made = materials(colour)
    eye = studio(made)
    icon = build(made)
    away = frame(eye, parts(icon))
    LOOK["margin"] = LOOK["bezel"] * away * 36.0 / LOOK["lens"]
    print(f"margin {LOOK['margin']:.4f}")


def shoot(name, colour, build):
    """Builds one object and renders all of its layers. With SIMPLE set, only the small version and its own light."""
    measured(colour, build)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    made = materials(colour)
    eye = studio(made)
    icon = build(made)
    things = parts(icon)
    # The ground: just under the object's lowest point. It shows nothing but the shadow that falls on it.
    mesh = bpy.data.meshes.new("Ground")
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60.0)
    bm.to_mesh(mesh)
    bm.free()
    ground = bpy.data.objects.new("Ground", mesh)
    ground.location = (0.0, 0.0, min(point.z for point in points(things)) - 0.015)
    ground.is_shadow_catcher = True
    scene.collection.objects.link(ground)
    frame(eye, things)
    eye.data.dof.use_dof = True                       # a little of a real lens: what is far behind goes very slightly soft
    eye.data.dof.focus_distance = eye.location.length - 0.3
    eye.data.dof.aperture_fstop = 2.0
    folder = OUT / name
    folder.mkdir(parents=True, exist_ok=True)
    world = scene.world.node_tree.nodes["Background"].inputs[1]
    lamps = {thing.name: thing for thing in scene.collection.objects if thing.type == "LIGHT"}

    def take(layer, samples=None, shows="object"):
        ground.visible_camera = shows == "ground"
        for thing in things:
            thing.visible_camera = shows == "object"
        scene.cycles.samples = samples or LOOK["samples"]
        scene.render.filepath = str(folder / f"{layer}.png")
        bpy.ops.render.render(write_still=True)
        print("wrote", scene.render.filepath)

    def dark():   # the studio goes dark: what is left is the object's own light
        for light in lamps.values():
            light.hide_render = True
        world.default_value = 0.0

    if SIMPLE:
        scene.render.resolution_x = scene.render.resolution_y = 256 if TEST else 512
        take("small")
        dark()
        take("small-lit", samples=LOOK["few"])
        return
    if not TEST:
        bpy.ops.wm.save_as_mainfile(filepath=str(folder / "source.blend"))
    take("object")
    # For dark pages: less light from the room, a stronger light from behind for the edges, and glass that lets the page show through it.
    room, rim = world.default_value, lamps["Rim"].data.energy
    world.default_value, lamps["Rim"].data.energy = room * 0.5, rim * LOOK["edge"]
    scene.cycles.film_transparent_glass = True
    scene.cycles.film_transparent_roughness = 1.0
    take("dark")
    world.default_value, lamps["Rim"].data.energy = room, rim
    scene.cycles.film_transparent_glass = False
    # For hover: the same object turned a little, from the same camera.
    icon.root.rotation_euler.z += math.radians(LOOK["hover"])
    take("hover")
    icon.root.rotation_euler.z -= math.radians(LOOK["hover"])
    take("shadow", samples=LOOK["few"], shows="ground")
    # A second shadow: short and soft, straight under the object, from a wide light directly overhead.
    lamps["Key"].hide_render = True
    over = bpy.data.objects.new("Over", bpy.data.lights.new("Over", "SUN"))
    over.data.energy = 2.0
    over.data.angle = math.radians(75.0)
    scene.collection.objects.link(over)
    lamps["Over"] = over
    take("contact", samples=LOOK["few"], shows="ground")
    dark()
    take("lit", samples=LOOK["few"])
    icon.root.rotation_euler.z += math.radians(LOOK["hover"])
    take("hover-lit", samples=LOOK["few"])


BAKE = {
    "map": 512 if TEST else 2048,      # the picture of baked light, px
    "ground": 256 if TEST else 1024,   # the picture of the shadow on the ground, px
    "samples": 24 if TEST else 160,
    "most": 4.0,                       # the brightest light the picture can hold; brighter is cut off
    "ground_wide": 8.0,                # how wide the piece of ground is that takes the shadow (m)
}


def models():
    """
    For the live three.js viewer. For every object:
      <name>.glb    its shapes, the names of its materials (the viewer makes the materials), and one layout shared by all its parts
      light.jpg     the light that falls on it, baked: the studio's light with its soft shadows, the light bounced between its
                    parts, and the light its own lit parts throw. Without the parts' own colours. Stored as light / BAKE["most"].
      shadow.png    the shadow it throws on the ground, as black with more or less cover
    and models.json, the list of them with their colours.
    """
    import json

    def web(colour):
        return "#" + "".join(f"{round(max(0.0, min(1.0, v * 12.92 if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055)) * 255):02x}" for v in colour[:3])

    def picture(name, size, values, alpha):
        """Saves numbers (already as the eye reads them, 0 to 1) as an 8-bit picture."""
        made = bpy.data.images.new(name, size, size, alpha=alpha)
        made.pixels.foreach_set(values.astype(np.float32).ravel())
        made.file_format = "PNG" if alpha else "JPEG"
        made.filepath_raw = str(MODELS / name)
        scene.render.image_settings.quality = 92
        made.save()

    def baked(things, name, size):
        """The light falling on some objects, as numbers: one picture shared by all of them."""
        image = bpy.data.images.new(name, size, size, float_buffer=True)
        for material in {slot.material for thing in things for slot in thing.material_slots}:
            nodes = material.node_tree.nodes
            node = nodes.get("Bake") or nodes.new("ShaderNodeTexImage")
            node.name = "Bake"
            node.image = image
            nodes.active = node
        bpy.ops.object.select_all(action="DESELECT")
        for thing in things:
            thing.select_set(True)
        bpy.context.view_layer.objects.active = things[0]
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})
        values = np.empty(size * size * 4, dtype=np.float32)
        image.pixels.foreach_get(values)
        return values.reshape(-1, 4)

    listed = []
    for name, colour, build in OBJECTS:
        if JUST and name != JUST:
            continue
        measured(colour, build)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        made = materials(colour)
        studio(made)
        scene.cycles.samples = BAKE["samples"]
        scene.render.bake.margin = 6
        icon = build(made)
        things = parts(icon)
        # Every part as plain shapes, and one layout for the baked picture, shared by all of them.
        bpy.ops.object.select_all(action="DESELECT")
        for thing in things:
            thing.select_set(True)
        bpy.context.view_layer.objects.active = things[0]
        bpy.ops.object.convert(target="MESH")
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.003)
        bpy.ops.object.mode_set(mode="OBJECT")
        # While baking, whatever is not glass and not lit is matt, in its own colour: the baked light is the light that
        # falls on a part, and metal would give none back. The viewer puts the metal's shine on live.
        own = {}
        for thing in things:
            for slot in thing.material_slots:
                first = slot.material
                if first.name.startswith(("Frosted Glass", "Lit", "Stud", "Glow", "Field")):
                    continue
                if first.name not in own:
                    twin = plain(f"{first.name} matt", tuple(shader_of(first).inputs["Base Color"].default_value), rough=0.7)
                    own[first.name] = (first, twin)
                slot.material = own[first.name][1]
        # The ground, to take the shadow and to send a little light back up.
        spread = points(things)
        middle = [(min(p[axis] for p in spread) + max(p[axis] for p in spread)) / 2 for axis in (0, 1)]
        mesh = bpy.data.meshes.new("Ground")
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=BAKE["ground_wide"] / 2)
        bm.to_mesh(mesh)
        bm.free()
        mesh.uv_layers.new(name="UVMap")
        for loop in mesh.loops:
            corner = mesh.vertices[loop.vertex_index].co
            mesh.uv_layers[0].data[loop.index].uv = (corner.x / BAKE["ground_wide"] + 0.5, corner.y / BAKE["ground_wide"] + 0.5)
        ground = bpy.data.objects.new("Ground", mesh)
        ground.location = (middle[0], middle[1], min(p.z for p in spread) - 0.004)
        mesh.materials.append(plain("Ground", (0.5, 0.5, 0.5, 1.0), rough=0.8))
        scene.collection.objects.link(ground)
        (MODELS / name).mkdir(parents=True, exist_ok=True)
        light = baked(things, "light", BAKE["map"])
        seen = np.clip(light[:, :3] / BAKE["most"], 0.0, 1.0)
        seen = np.where(seen <= 0.0031308, seen * 12.92, 1.055 * seen ** (1 / 2.4) - 0.055)
        picture(f"{name}/light.jpg", BAKE["map"], np.concatenate([seen, np.ones((len(seen), 1))], axis=1), alpha=False)
        fell = baked([ground], "ground", BAKE["ground"])[:, :3].mean(axis=1)
        open_ = np.percentile(fell, 97)                                   # the light on open ground, away from the object
        cover = np.clip(1.0 - fell / max(open_, 1e-6) - 0.02, 0.0, 1.0)
        # Toward the edge of the piece of ground the shadow runs out to nothing, so the piece itself is never seen.
        across = np.linspace(-1.0, 1.0, BAKE["ground"])
        far = np.sqrt(across[None, :] ** 2 + across[:, None] ** 2).ravel()
        cover *= np.clip((0.95 - far) / 0.35, 0.0, 1.0)
        picture(f"{name}/shadow.png", BAKE["ground"], np.stack([np.zeros_like(cover)] * 3 + [cover], axis=1), alpha=True)
        # The model goes out with its real materials' names again.
        for thing in things:
            for slot in thing.material_slots:
                for first, twin in own.values():
                    if slot.material == twin:
                        slot.material = first
        bpy.ops.object.select_all(action="DESELECT")
        icon.root.select_set(True)
        for thing in things:
            thing.select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(MODELS / name / f"{name}.glb"), use_selection=True, export_apply=True, export_yup=True, export_image_format="NONE")
        pale, tone, deep, far = run(colour)
        listed.append({"name": name, "colour": colour, "field": [web(deep), web(tone), web(pale), web(far), "#ff7a4a"], "most": BAKE["most"], "ground": BAKE["ground_wide"]})
        print("wrote", name)
    if not JUST:
        (MODELS / "models.json").write_text(json.dumps(listed, indent=2) + "\n")


def main():
    global SIMPLE
    if "--models" in sys.argv:
        return models()
    for name, colour, build in OBJECTS:
        if JUST and name != JUST:
            continue
        for SIMPLE in (False, True):
            shoot(name, colour, build)


main()
