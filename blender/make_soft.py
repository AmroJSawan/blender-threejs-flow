"""
The soft set: the platform objects again, with the same meanings, drawn as soft frosted-glass illustrations. Seen from the
front, in even light: a solid plate of the platform's colour behind, white sheets in the middle, and a thick sheet of milky
frosted glass in front that blurs what stands behind it.

No letters, numbers, flags, emblems, people or faces. Each object is rendered alone into platforms/soft/<name>.png (not kept
in the repository); blender/finish_soft.py then lays it on its pale page with its soft coloured shadow, and makes a sheet of all.

Run:  npm run soft                       every object, then the finishing
      npm run soft -- -- --just aderp    one object
"""
import colorsys
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "platforms" / "soft"

# The shapes and material helpers of the Icons set, without running it.
kit = {"__file__": str(ROOT / "blender" / "make_icons.py"), "__name__": "kit"}
exec(compile((ROOT / "blender" / "make_icons.py").read_text().rsplit("\nmain()", 1)[0], "make_icons.py", "exec"), kit)
Icon, plain, glass, graded, shader_of, linear = (kit[name] for name in ("Icon", "plain", "glass", "graded", "shader_of", "linear"))
rounded, box, disc, arc, stroke = (kit[name] for name in ("rounded", "box", "disc", "arc", "stroke"))
JUST = sys.argv[sys.argv.index("--just") + 1] if "--just" in sys.argv else None
kit["LOOK"].update({"bevel": 0.05, "at": (0.0, 0.0, 0.0)})

LOOK = {
    "picture": 1024,
    "samples": 192,
    "lens": 135.0,
    "from": (0.10, -0.98, 0.14),   # almost straight on: a little to the right and a little above
    "away": 13.0,
    "room": 1.0,                   # even light from everywhere: nothing is in deep shade
    "sun": 1.2,                    # a very wide, soft light from the top left
    "soft": 60.0,
    "frost": 0.42,                 # how much the glass blurs what is behind it
    "milk": 0.1,                  # how much of the glass is milky and not clear
}


def mixed(first, second, part):
    return tuple(a * (1 - part) + b * part for a, b in zip(first[:3], second[:3])) + (1.0,)


def deeper(colour):
    """The platform's colour, a little darker and a touch warmer: the far end of the back plate's run."""
    red, green, blue = (int(colour.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4))
    hue, light, strong = colorsys.rgb_to_hls(red, green, blue)
    return "#" + "".join(f"{round(v * 255):02x}" for v in colorsys.hls_to_rgb((hue + 0.02) % 1.0, max(0.16, light - 0.14), strong))


def tinted(colour, light):
    """The platform's hue at a set lightness, at least fairly strong: so the glass of a dark colour is still that colour, not grey."""
    red, green, blue = (int(colour.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4))
    hue, _, strong = colorsys.rgb_to_hls(red, green, blue)
    return linear("#" + "".join(f"{round(v * 255):02x}" for v in colorsys.hls_to_rgb(hue, light, min(1.0, strong * 1.6))))


def materials(colour):
    white = (1.0, 1.0, 1.0, 1.0)
    tone, dark = linear(colour), linear(deeper(colour))
    made = {
        "back": graded("Back", mixed(tone, white, 0.12), dark, rough=0.55, coat=0.0),
        "paper": plain("Paper", (0.94, 0.94, 0.95, 1.0), rough=0.6),
        "line": plain("Line", mixed(tone, white, 0.6), rough=0.6),
        "glass": glass("Milky Glass", tinted(colour, 0.9), rough=LOOK["frost"], through=0.6),
    }
    shader_of(made["glass"]).inputs["Transmission Weight"].default_value = 1.0 - LOOK["milk"]
    shader_of(made["glass"]).inputs["Coat Weight"].default_value = 0.25
    shader_of(made["glass"]).inputs["Emission Color"].default_value = tinted(colour, 0.8)   # a little light of its own, so it is never muddy
    shader_of(made["glass"]).inputs["Emission Strength"].default_value = 0.16
    return made


def studio():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.use_denoising = True
    scene.cycles.samples = LOOK["samples"]
    scene.cycles.transmission_bounces = 12
    scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for device in prefs.devices:
            device.use = True
        scene.cycles.device = "GPU"
    except Exception as problem:  # noqa: BLE001
        print("rendering on the processor:", problem)
    scene.view_settings.view_transform = "Standard"
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = LOOK["picture"]
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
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
    sun.rotation_euler = (-Vector((-0.4, -0.7, 1.0))).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun)


BACK, MID, GLASS, TOP = 0.3, 0.05, -0.34, -0.47   # how far back each layer stands: the plate, the white things, the glass, what lies on the glass


def moved(outline, x=0.0, z=0.0):
    return [point + Vector((x, z)) for point in outline]


def pill(wide, high):
    return box(wide, high, high / 2)


def star(radius, waist=0.34):
    """A four-pointed spark."""
    turn = [math.tau * i / 8 + math.pi / 2 for i in range(8)]
    return [Vector((math.cos(t) * r, math.sin(t) * r)) for t, r in zip(turn, [radius, radius * waist] * 4)]


def lines(icon, widths, wide, tall, at, roll=0.0, pad=0.16, high=0.075, pitch=0.17, material="line"):
    """Lines of text on a sheet `wide` by `tall`, keeping the same clear margin from its left and top edges."""
    for row, long in enumerate(widths):
        icon.slab(moved(pill(long, high), long / 2 - wide / 2 + pad, tall / 2 - pad - high / 2 - pitch * row), 0.012, material, at=(at[0], at[1] - 0.035, at[2]), roll=roll, bevel=0.004)


def cut(icon, solid, outline, **where):
    """Cuts a shape clean through a slab."""
    cutter = icon.slab(outline, 1.0, "paper", **where)
    cutter.hide_render = True
    hole = solid.modifiers.new("Cut", "BOOLEAN")
    hole.operation = "DIFFERENCE"
    hole.object = cutter
    solid.modifiers.move(len(solid.modifiers) - 1, 1)   # after it is given its thickness, before its edges are rounded
    return solid


def websitehub(made):
    """A site, built and published: a page in its window, and a glass panel laid over its corner."""
    icon = Icon(made)
    icon.slab(box(2.2, 1.7, 0.3), 0.16, "back", at=(0.0, BACK, 0.12), bevel=0.07)
    page = (-0.1, MID, 0.2)
    icon.slab(box(1.8, 1.3, 0.16), 0.05, "paper", at=page, bevel=0.02)
    for dot in range(3):
        icon.slab(moved(disc(0.045, 32), -0.9 + 0.16 + 0.045 + 0.14 * dot, 0.65 - 0.16 - 0.045), 0.012, "line", at=(page[0], MID - 0.035, page[2]), bevel=0.004)
    icon.slab(moved(box(0.62, 0.5, 0.07), -0.9 + 0.16 + 0.31, 0.0), 0.012, "line", at=(page[0], MID - 0.035, page[2]), bevel=0.004)
    icon.slab(box(1.3, 0.95, 0.24), 0.2, "glass", at=(0.45, GLASS, -0.45), bevel=0.085)
    icon.slab(pill(0.62, 0.17), 0.04, "paper", at=(0.45, TOP, -0.62), bevel=0.015)
    return icon


def surveyhub(made):
    """Questions asked and answered: a sheet of choices, and a glass seal with a tick."""
    icon = Icon(made)
    icon.slab(box(1.8, 2.1, 0.3), 0.16, "back", at=(0.0, BACK, 0.0), bevel=0.07)
    icon.slab(box(1.5, 1.8, 0.14), 0.05, "paper", at=(-0.06, MID, 0.06), bevel=0.02)
    for row in range(3):
        z = 0.06 + 0.9 - 0.2 - 0.1 - 0.4 * row
        icon.slab(disc(0.1, 40), 0.012, "line", at=(-0.06 - 0.75 + 0.2 + 0.1, MID - 0.035, z), bevel=0.004)
        icon.slab(pill(0.7, 0.075), 0.012, "line", at=(0.1, MID - 0.035, z), bevel=0.004)
    icon.slab(disc(0.6, 96), 0.2, "glass", at=(0.52, GLASS, -0.6), bevel=0.085)
    icon.slab(stroke([(-0.24, 0.0), (-0.07, -0.17), (0.25, 0.19)], 0.11), 0.04, "paper", at=(0.52, TOP, -0.6), bevel=0.015)
    return icon


def bubble(wide, tall, corner, left=True):
    """A speech bubble with its tail at the bottom, on the left or the right."""
    w, h = wide / 2, tall / 2
    shape = [(-w, -h, corner), (-w + 0.2, -h, 0.02), (-w + 0.2, -h - 0.3, 0.05), (-w + 0.6, -h, 0.02), (w, -h, corner), (w, h, corner), (-w, h, corner)]
    return rounded(shape if left else [(-x, z, r) for x, z, r in reversed(shape)])


def translationhub(made):
    """One thing said two ways: a solid bubble behind and a glass one in front, each with its lines."""
    icon = Icon(made)
    icon.slab(bubble(1.55, 1.1, 0.3), 0.16, "back", at=(-0.3, BACK, 0.42), bevel=0.07)
    lines(icon, (0.9, 0.6), 1.55, 1.1, (-0.3, BACK - 0.1, 0.42), pad=0.3, material="paper")
    icon.slab(bubble(1.55, 1.1, 0.3, left=False), 0.2, "glass", at=(0.3, GLASS, -0.3), bevel=0.085)
    lines(icon, (0.95, 0.6), 1.55, 1.1, (0.3, TOP, -0.3), pad=0.3, pitch=0.22, material="paper")
    return icon


def correspondencehub(made):
    """A letter in its envelope, the front of the envelope a sheet of glass with the V cut out."""
    icon = Icon(made)
    icon.slab(box(2.2, 1.5, 0.26), 0.16, "back", at=(0.0, BACK, -0.12), bevel=0.07)
    letter = (0.0, MID, 0.3)
    icon.slab(box(1.7, 1.5, 0.13), 0.05, "paper", at=letter, bevel=0.02)
    lines(icon, (0.7, 1.38, 1.38), 1.7, 1.5, letter)
    front = icon.slab(box(2.24, 1.5, 0.28), 0.2, "glass", at=(0.0, GLASS, -0.14), bevel=0.085)
    cut(icon, front, rounded([(0.0, -0.05, 0.2), (1.35, 0.98, 0.0), (-1.35, 0.98, 0.0)]), at=(0.0, GLASS, -0.14))
    return icon


def aderp(made):
    """Finance and HR in one system: a payment card of glass over a solid one, and a coin between them."""
    icon = Icon(made)
    icon.slab(box(1.9, 1.2, 0.2), 0.16, "back", at=(-0.12, BACK, 0.34), roll=8.0, bevel=0.07)
    icon.slab(pill(1.9, 0.2), 0.012, "paper", at=(-0.12, BACK - 0.1, 0.34), roll=8.0, bevel=0.004)   # the card's stripe, edge to edge
    coin = (0.5, MID, 0.56)
    icon.slab(disc(0.5, 96), 0.07, "paper", at=coin, bevel=0.03)
    icon.slab(arc(0.27, 0.35, 0, 359.9, steps=72), 0.012, "back", at=(coin[0], MID - 0.045, coin[2]), bevel=0.004)
    card = dict(at=(0.1, GLASS, -0.3), roll=-6.0)
    icon.slab(box(1.9, 1.2, 0.2), 0.2, "glass", bevel=0.085, **card)
    on = dict(at=(0.1, TOP, -0.3), roll=-6.0)
    icon.slab(moved(box(0.34, 0.26, 0.07), -0.95 + 0.2 + 0.17, 0.6 - 0.2 - 0.13), 0.04, "paper", bevel=0.015, **on)   # the chip
    for group in range(4):                                                                                            # the number, as four dashes
        icon.slab(moved(pill(0.24, 0.075), -0.95 + 0.2 + 0.12 + 0.34 * group, -0.6 + 0.2 + 0.04), 0.04, "paper", bevel=0.015, **on)
    return icon


def committeehub(made):
    """A decision, made together: a ballot marked with a tick, going into a box of glass."""
    icon = Icon(made)
    icon.slab(box(2.0, 1.5, 0.3), 0.16, "back", at=(0.0, BACK, -0.3), bevel=0.07)
    ballot = dict(at=(0.06, MID, 0.38), roll=-7.0)
    icon.slab(box(1.2, 1.4, 0.14), 0.05, "paper", bevel=0.02, **ballot)
    icon.slab(moved(stroke([(-0.25, 0.0), (-0.07, -0.18), (0.27, 0.2)], 0.11), 0.0, 0.3), 0.012, "back", at=(0.06, MID - 0.035, 0.38), roll=-7.0, bevel=0.004)
    icon.slab(box(2.1, 1.3, 0.3), 0.2, "glass", at=(0.0, GLASS, -0.42), bevel=0.085)
    icon.slab(pill(1.3, 0.1), 0.04, "paper", at=(0.0, TOP, 0.02), bevel=0.015)   # the slot
    return icon


def onehub(made):
    """One portal for every service: a single screen with all the apps on it, and a glass dock along its foot that holds the ones in use."""
    icon = Icon(made)
    icon.slab(box(2.2, 1.9, 0.3), 0.16, "back", at=(0.0, BACK, 0.06), bevel=0.07)
    screen = (0.0, MID, 0.18)
    icon.slab(box(1.9, 1.5, 0.16), 0.05, "paper", at=screen, bevel=0.02)
    side, pad = 0.3, 0.17
    gap = (1.9 - 2 * pad - 4 * side) / 3   # four tiles across, the same margin left and right
    for row in range(2):
        for column in range(4):
            x = -0.95 + pad + side / 2 + (side + gap) * column
            z = 0.75 - pad - side / 2 - (side + gap * 0.6) * row
            icon.slab(box(side, side, 0.09), 0.012, "back" if (row, column) in ((0, 1), (1, 3)) else "line", at=(screen[0] + x, MID - 0.035, screen[2] + z), bevel=0.004)
    dock = -0.62
    icon.slab(pill(2.0, 0.62), 0.2, "glass", at=(0.0, GLASS, dock), bevel=0.085)
    for x in (-0.5, 0.0, 0.5):
        icon.slab(box(0.34, 0.34, 0.1), 0.04, "paper", at=(x, TOP, dock), bevel=0.015)
    return icon


def servicehub(made):
    """A request, sent: a filled card, and the glass button that submits it."""
    icon = Icon(made)
    icon.slab(box(1.9, 2.0, 0.3), 0.16, "back", at=(0.0, BACK, 0.06), bevel=0.07)
    card = (0.0, MID, 0.2)
    icon.slab(box(1.5, 1.6, 0.14), 0.05, "paper", at=card, bevel=0.02)
    lines(icon, (0.5, 1.14, 1.14, 0.8), 1.5, 1.6, card, pad=0.18)
    icon.slab(pill(1.9, 0.66), 0.2, "glass", at=(0.0, GLASS, -0.66), bevel=0.085)
    icon.slab(pill(0.5, 0.08), 0.04, "paper", at=(-0.03, TOP, -0.66), bevel=0.015)                                      # an arrow on the button: go
    icon.slab(stroke([(0.1, 0.15), (0.25, 0.0), (0.1, -0.15)], 0.08), 0.04, "paper", at=(0.0, TOP, -0.66), bevel=0.015)
    return icon


def onebot(made):
    """The assistant, with no face: the bar a question is typed into, a long pill of glass with a spark at one end and a round button at the other."""
    icon = Icon(made)
    card = (-0.12, BACK, 0.4)
    icon.slab(box(1.9, 1.0, 0.3), 0.16, "back", at=card, bevel=0.07)
    lines(icon, (0.6, 1.1), 1.9, 1.0, (card[0], BACK - 0.1, card[2]), pad=0.26, pitch=0.2, material="paper")
    icon.slab(pill(2.3, 0.74), 0.2, "glass", at=(0.0, GLASS, -0.3), bevel=0.085)
    icon.slab(star(0.17), 0.04, "paper", at=(-0.8, TOP, -0.3), bevel=0.006)
    icon.slab(pill(0.66, 0.075), 0.04, "paper", at=(-0.2, TOP, -0.3), bevel=0.015)
    icon.slab(disc(0.22, 48), 0.04, "paper", at=(0.78, TOP, -0.3), bevel=0.015)
    return icon


def knowledge(made):
    """What is known, kept: an open book, one of its leaves of glass."""
    icon = Icon(made)
    icon.slab(box(2.2, 1.7, 0.22), 0.16, "back", at=(0.0, BACK, -0.04), bevel=0.07)
    for x in (-0.5, 0.5):
        icon.slab(box(0.94, 1.5, 0.1), 0.05, "paper", at=(x, MID, 0.06), bevel=0.02)
    lines(icon, (0.4, 0.62, 0.62, 0.62, 0.3), 0.94, 1.5, (0.5, MID, 0.06))
    icon.slab(box(1.0, 1.56, 0.16), 0.2, "glass", at=(-0.56, GLASS, -0.06), roll=-5.0, bevel=0.085)
    return icon


def empty(made):
    """Nothing here: a plain grey rectangle."""
    icon = Icon(made)
    icon.slab(box(2.2, 1.6, 0.3), 0.16, "back", at=(0.0, BACK, 0.0), bevel=0.07)
    return icon


def home(made):
    """Where everything starts: a house, its lower half of glass."""
    icon = Icon(made)
    icon.slab(rounded([(-0.95, -0.9, 0.26), (0.95, -0.9, 0.26), (0.95, 0.22, 0.14), (0.0, 1.05, 0.22), (-0.95, 0.22, 0.14)]), 0.16, "back", at=(0.0, BACK, 0.0), bevel=0.07)
    icon.slab(box(2.2, 0.96, 0.3), 0.2, "glass", at=(0.0, GLASS, -0.52), bevel=0.085)
    return icon


OBJECTS = [
    ("websitehub", "#2b9bff", websitehub), ("surveyhub", "#a08a5b", surveyhub), ("translationhub", "#5b6cff", translationhub),
    ("correspondencehub", "#0b4a8f", correspondencehub), ("aderp", "#c8372f", aderp), ("committeehub", "#3a2fd0", committeehub),
    ("onehub", "#ce3a30", onehub), ("servicehub", "#d9605c", servicehub), ("onebot", "#c239f0", onebot),
    ("knowledge", "#149c7c", knowledge), ("empty", "#a3a7b0", empty), ("home", "#33457a", home),
]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, colour, build in OBJECTS:
        if JUST and name != JUST:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        studio()
        build(materials(colour))
        bpy.context.scene.render.filepath = str(OUT / f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print("wrote", name)


main()
