"""
Concepts: photoreal style frames. One machined object, set in five material worlds, each lit by the Aurora.

The rules, read off the reference (hero-object stills made for a film):
  - one hero object in every frame, precise and machined: here a milled dial, bead-blasted with a turned top and a knurled grip;
  - a different material world each time, with grain you can see close up: cast stone, raked sand, raw rock, satin, glass;
  - one hard, narrow light and a lot of dark. The light is the Aurora: its colours run across the band, violet at one edge,
    through pink and hot, to warm at the other (the same colours as src/aurora/light.ts);
  - the neutrals are Cloud and Black, the one accent is violet;
  - a long lens, shallow focus, a 4:3 frame. Stills, not motion.

It writes public/concepts/<name>.webp for each world.

Run:  npm run concepts                    (Blender, no window; a few minutes)
      npm run concepts -- --test          small and quick
      npm run concepts -- --just sand     one world only
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Quaternion, Vector

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "concepts"
TEST = "--test" in sys.argv
JUST = sys.argv[sys.argv.index("--just") + 1] if "--just" in sys.argv else None

LOOK = {
    "wide": 800 if TEST else 1920,
    "tall": 600 if TEST else 1440,
    "samples": 72 if TEST else 256,
}


def linear(hex_colour, alpha=1.0):
    """A colour written as on the web, as the numbers Blender works in."""
    value = hex_colour.lstrip("#")
    parts = [int(value[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*[c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in parts], alpha)


CLOUD, CLOUD_DEEP = linear("#f2f1ed"), linear("#d9d6cd")
BLACK = linear("#0e0e0c")
VIOLET, VIOLET_LIGHT, VIOLET_DEEP = linear("#7d3ae3"), linear("#c6aff6"), linear("#5b2ba6")
PINK, HOT, WARM = linear("#fa5499"), linear("#ff6e42"), linear("#ffed8c")
AURORA = [VIOLET_DEEP, VIOLET, PINK, HOT, WARM]   # the order the colours run in across the light


# ---------------------------------------------------------------- helpers ----
def shader_of(material):
    return next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")


def new_material(name):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    return made, made.node_tree, shader_of(made)


def mesh_object(name, bm, smooth=True):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for face in mesh.polygons:
            face.use_smooth = True
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def box(name, size, at, material, bevel=0.012, turn=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    thing = mesh_object(name, bm, smooth=False)
    thing.scale = size
    thing.location = at
    thing.rotation_euler = (0.0, 0.0, math.radians(turn))
    if bevel:
        edge = thing.modifiers.new("Edge", "BEVEL")
        edge.width = bevel
        edge.segments = 3
    thing.data.materials.append(material)
    return thing


def ground(name, size, cells, heights, material):
    """A square of ground, `size` across, whose height at each point is heights(x, y)."""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=cells, y_segments=cells, size=size / 2)
    thing = mesh_object(name, bm)
    mesh = thing.data
    flat = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", flat)
    points = flat.reshape(-1, 3)
    points[:, 2] = heights(points[:, 0], points[:, 1])
    mesh.vertices.foreach_set("co", points.ravel())
    mesh.update()
    mesh.materials.append(material)
    return thing


def level(x, y):
    """Flat ground: the same height everywhere."""
    return x * 0.0


def lamp(name, at, size, power, colour, toward, matt=True):
    """A soft rectangular lamp. With `matt` off it lights nothing matt: it is there to be seen in metal and glass."""
    light = bpy.data.lights.new(name, "AREA")
    light.shape = "RECTANGLE"
    light.size, light.size_y = size
    light.energy = power
    light.color = colour[:3]
    made = bpy.data.objects.new(name, light)
    made.location = at
    made.rotation_euler = (Vector(toward) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    made.visible_diffuse = matt
    bpy.context.scene.collection.objects.link(made)
    return made


def sun(name, toward, power, colour, soft=1.0):
    light = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
    light.data.energy = power
    light.data.color = colour[:3]
    light.data.angle = math.radians(soft)
    light.rotation_euler = Vector(toward).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(light)
    return light


def aurora_band(target, source, roll=0.0, gap=0.6, spread=7.0, power=1.7, soft=1.2, long=None):
    """
    The Aurora as a band of hard light: the sun through a slit, five times over, once in each of the Aurora's colours and
    each a little further round, so the colours run across the band and add up to a hot pale core where they overlap.
    `gap` is the slit's width, `spread` the angle from the first colour to the last, `roll` turns the band on the ground,
    and `long`, if given, is the slit's length: the band then ends instead of running on out of sight.
    """
    target = Vector(target)
    way = (target - Vector(source)).normalized()
    turn = way.to_track_quat("-Z", "Y") @ Quaternion((0.0, 0.0, 1.0), math.radians(roll))
    along = turn @ Vector((1.0, 0.0, 0.0))
    for index, colour in enumerate(AURORA):
        off = (index / (len(AURORA) - 1) - 0.5) * spread
        sun(f"Aurora {index}", Quaternion(along, math.radians(off)) @ way, power, colour, soft)
    places = [Vector((0.0, side * (60.0 + gap / 2), 0.0)) for side in (-1.0, 1.0)]
    if long:
        places += [Vector((side * (60.0 + long / 2), 0.0, 0.0)) for side in (-1.0, 1.0)]
    for place in places:
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60.0)   # big enough to shade everything the camera sees
        card = mesh_object("Card", bm, smooth=False)
        card.rotation_euler = turn.to_euler()
        card.location = target - way * 5.0 + (turn @ place)
        card.visible_camera = False
        card.visible_glossy = False


def camera(at, look, lens=85.0, fstop=2.8, focus=None):
    eye = bpy.data.objects.new("Eye", bpy.data.cameras.new("Eye"))
    eye.data.lens = lens
    eye.location = at
    eye.rotation_euler = (Vector(look) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    eye.data.dof.use_dof = True
    eye.data.dof.focus_distance = (Vector(focus if focus else look) - Vector(at)).length
    eye.data.dof.aperture_fstop = fstop
    bpy.context.scene.collection.objects.link(eye)
    bpy.context.scene.camera = eye


def room(strength, colour=(0.02, 0.018, 0.03, 1.0)):
    """The little light that is everywhere."""
    world = bpy.data.worlds.new("Room")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = colour
    world.node_tree.nodes["Background"].inputs[1].default_value = strength
    bpy.context.scene.world = world


# ---------------------------------------------------------------- materials ----
def bumped(tree, shader, height, strength, distance, after=None):
    bump = tree.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = distance
    tree.links.new(height, bump.inputs["Height"])
    if after:
        tree.links.new(after.outputs["Normal"], bump.inputs["Normal"])
    tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return bump


def noise(tree, scale, detail=4.0, rough=0.6, stretch=None):
    where = tree.nodes.new("ShaderNodeTexCoord")
    made = tree.nodes.new("ShaderNodeTexNoise")
    made.inputs["Scale"].default_value = scale
    made.inputs["Detail"].default_value = detail
    made.inputs["Roughness"].default_value = rough
    if stretch:
        mapped = tree.nodes.new("ShaderNodeMapping")
        mapped.inputs["Scale"].default_value = stretch
        tree.links.new(where.outputs["Object"], mapped.inputs["Vector"])
        tree.links.new(mapped.outputs["Vector"], made.inputs["Vector"])
    else:
        tree.links.new(where.outputs["Object"], made.inputs["Vector"])
    return made


def ramp(tree, value, stops):
    made = tree.nodes.new("ShaderNodeValToRGB")
    made.color_ramp.elements[0].position, made.color_ramp.elements[0].color = stops[0]
    made.color_ramp.elements[1].position, made.color_ramp.elements[1].color = stops[-1]
    for position, colour in stops[1:-1]:
        made.color_ramp.elements.new(position).color = colour
    tree.links.new(value, made.inputs[0])
    return made


def blasted():
    """Bead-blasted aluminium: an even, fine, soft shine."""
    made, tree, shader = new_material("Blasted")
    shader.inputs["Base Color"].default_value = (0.82, 0.82, 0.84, 1.0)
    shader.inputs["Metallic"].default_value = 1.0
    shader.inputs["Roughness"].default_value = 0.36
    bumped(tree, shader, noise(tree, 1400.0, detail=1.0).outputs[0], 0.12, 0.001)
    return made


def turned():
    """Metal turned on a lathe: fine rings round the axis, and light that stretches across them."""
    made, tree, shader = new_material("Turned")
    shader.inputs["Base Color"].default_value = (0.84, 0.84, 0.86, 1.0)
    shader.inputs["Metallic"].default_value = 1.0
    shader.inputs["Roughness"].default_value = 0.26
    shader.inputs["Anisotropic"].default_value = 0.85
    tangent = tree.nodes.new("ShaderNodeTangent")
    tangent.direction_type = "RADIAL"
    tangent.axis = "Z"
    tree.links.new(tangent.outputs[0], shader.inputs["Tangent"])
    where = tree.nodes.new("ShaderNodeTexCoord")
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    tree.links.new(where.outputs["Object"], split.inputs[0])
    flat = tree.nodes.new("ShaderNodeCombineXYZ")
    tree.links.new(split.outputs["X"], flat.inputs[0])
    tree.links.new(split.outputs["Y"], flat.inputs[1])
    far = tree.nodes.new("ShaderNodeVectorMath")
    far.operation = "LENGTH"
    tree.links.new(flat.outputs[0], far.inputs[0])
    rings = tree.nodes.new("ShaderNodeTexNoise")
    rings.noise_dimensions = "1D"
    rings.inputs["Scale"].default_value = 700.0
    rings.inputs["Detail"].default_value = 2.0
    tree.links.new(far.outputs["Value"], rings.inputs["W"])
    bumped(tree, shader, rings.outputs[0], 0.1, 0.001)
    return made


def enamel(colour):
    made, _tree, shader = new_material("Enamel")
    shader.inputs["Base Color"].default_value = colour
    shader.inputs["Roughness"].default_value = 0.25
    shader.inputs["Coat Weight"].default_value = 1.0
    shader.inputs["Emission Color"].default_value = colour
    shader.inputs["Emission Strength"].default_value = 0.25
    return made


def cast_stone(name, light, dark, rough=0.88, pits=1.0, grain=260.0):
    """Cast stone or plaster: uneven colour, a fine grain, and small pits left by air."""
    made, tree, shader = new_material(name)
    shader.inputs["Roughness"].default_value = rough
    cloud = noise(tree, 1.8, detail=9.0, rough=0.68)
    tree.links.new(ramp(tree, cloud.outputs[0], [(0.32, dark), (0.72, light)]).outputs["Color"], shader.inputs["Base Color"])
    last = bumped(tree, shader, noise(tree, grain, detail=5.0).outputs[0], 0.3, 0.003)
    last = bumped(tree, shader, noise(tree, 9.0, detail=6.0, rough=0.7).outputs[0], 0.35, 0.01, after=last)   # the trowel's unevenness
    if pits:
        where = tree.nodes.new("ShaderNodeTexCoord")
        cells = tree.nodes.new("ShaderNodeTexVoronoi")
        cells.inputs["Scale"].default_value = 34.0
        cells.inputs["Randomness"].default_value = 1.0
        tree.links.new(where.outputs["Object"], cells.inputs["Vector"])
        few = noise(tree, 5.0)   # pits come in patches, not evenly
        size = tree.nodes.new("ShaderNodeMapRange")
        size.inputs["From Min"].default_value = 0.45
        size.inputs["From Max"].default_value = 0.75
        size.inputs["To Min"].default_value = 0.0
        size.inputs["To Max"].default_value = 0.11
        tree.links.new(few.outputs[0], size.inputs["Value"])
        hole = tree.nodes.new("ShaderNodeMapRange")
        hole.inputs["From Min"].default_value = 0.0
        tree.links.new(size.outputs[0], hole.inputs["From Max"])
        tree.links.new(cells.outputs["Distance"], hole.inputs["Value"])
        bumped(tree, shader, hole.outputs[0], pits, 0.02, after=last)
    return made


def sand():
    """Fine pale sand: every grain a slightly different colour, and a surface that is all grain."""
    made, tree, shader = new_material("Sand")
    shader.inputs["Roughness"].default_value = 0.95
    grains = noise(tree, 1900.0, detail=2.0)
    patches = noise(tree, 3.0, detail=5.0)
    mix = tree.nodes.new("ShaderNodeMath")
    mix.operation = "MULTIPLY_ADD"
    tree.links.new(grains.outputs[0], mix.inputs[0])
    mix.inputs[1].default_value = 0.7
    patch = tree.nodes.new("ShaderNodeMath")
    patch.operation = "MULTIPLY"
    patch.inputs[1].default_value = 0.3
    tree.links.new(patches.outputs[0], patch.inputs[0])
    tree.links.new(patch.outputs[0], mix.inputs[2])
    tree.links.new(ramp(tree, mix.outputs[0], [(0.3, linear("#b9b2a4")), (0.5, linear("#e6e2d8")), (0.72, CLOUD)]).outputs["Color"], shader.inputs["Base Color"])
    last = bumped(tree, shader, grains.outputs[0], 0.7, 0.003)
    bumped(tree, shader, noise(tree, 260.0, detail=3.0).outputs[0], 0.5, 0.004, after=last)
    return made


def basalt():
    """Raw black rock: nearly black, a little lighter on its high points, duller in places and glinting in others."""
    made, tree, shader = new_material("Basalt")
    big = noise(tree, 2.4, detail=10.0, rough=0.7)
    tree.links.new(ramp(tree, big.outputs[0], [(0.3, linear("#070707")), (0.62, linear("#1b1a1c")), (0.85, linear("#34323a"))]).outputs["Color"], shader.inputs["Base Color"])
    tree.links.new(ramp(tree, noise(tree, 11.0, detail=6.0).outputs[0], [(0.3, (0.38, 0.38, 0.38, 1.0)), (0.75, (0.85, 0.85, 0.85, 1.0))]).outputs["Color"], shader.inputs["Roughness"])
    last = bumped(tree, shader, noise(tree, 6.0, detail=12.0, rough=0.75).outputs[0], 1.0, 0.06)
    layers = noise(tree, 5.0, detail=8.0, rough=0.7, stretch=(0.25, 0.25, 6.0))   # strata: long thin bands, lying nearly level
    last = bumped(tree, shader, layers.outputs[0], 0.8, 0.04, after=last)
    bumped(tree, shader, noise(tree, 120.0, detail=6.0).outputs[0], 0.5, 0.004, after=last)
    return made


def satin():
    """Heavy satin in deep violet: a soft sheen that runs along the weave, and a weave you can just see."""
    made, tree, shader = new_material("Satin")
    shader.inputs["Base Color"].default_value = linear("#3a1c78")
    shader.inputs["Roughness"].default_value = 0.42
    shader.inputs["Metallic"].default_value = 0.35
    shader.inputs["Anisotropic"].default_value = 0.7
    shader.inputs["Sheen Weight"].default_value = 1.0
    shader.inputs["Sheen Tint"].default_value = VIOLET_LIGHT
    shader.inputs["Sheen Roughness"].default_value = 0.35
    where = tree.nodes.new("ShaderNodeTexCoord")
    weave = tree.nodes.new("ShaderNodeTexWave")
    weave.inputs["Scale"].default_value = 420.0
    weave.inputs["Distortion"].default_value = 0.0
    tree.links.new(where.outputs["Object"], weave.inputs["Vector"])
    last = bumped(tree, shader, weave.outputs["Fac"], 0.25, 0.001)
    bumped(tree, shader, noise(tree, 1500.0, detail=1.0).outputs[0], 0.3, 0.001, after=last)   # the glint of single threads
    return made


def clear_glass():
    made, _tree, shader = new_material("Glass")
    shader.inputs["Base Color"].default_value = (0.97, 0.96, 1.0, 1.0)
    shader.inputs["Roughness"].default_value = 0.04
    shader.inputs["Transmission Weight"].default_value = 1.0
    shader.inputs["IOR"].default_value = 1.5
    return made


def aurora_glow(strength):
    """A strip that gives off the Aurora: its colours run along its length."""
    made, tree, shader = new_material("Aurora")
    where = tree.nodes.new("ShaderNodeTexCoord")
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    tree.links.new(where.outputs["Generated"], split.inputs[0])
    run = ramp(tree, split.outputs["X"], [(0.04, VIOLET_DEEP), (0.3, VIOLET), (0.55, PINK), (0.76, HOT), (0.96, WARM)])
    shader.inputs["Base Color"].default_value = (0.0, 0.0, 0.0, 1.0)
    tree.links.new(run.outputs["Color"], shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = strength
    return made


def dusk():
    """A backdrop that gives off its own light: warm and pale at the bottom, through violet, to black at the top."""
    made, tree, shader = new_material("Dusk")
    where = tree.nodes.new("ShaderNodeTexCoord")
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    tree.links.new(where.outputs["Generated"], split.inputs[0])
    run = ramp(tree, split.outputs["Y"], [(0.2, linear("#ffc7a8")), (0.27, linear("#ff8f8a")), (0.33, PINK), (0.4, VIOLET), (0.5, linear("#2a1456")), (0.62, linear("#050409"))])
    shader.inputs["Base Color"].default_value = (0.0, 0.0, 0.0, 1.0)
    tree.links.new(run.outputs["Color"], shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = 1.0
    return made


# ---------------------------------------------------------------- the object ----
def disc(name, radius, height, z, material, bevel=0.01):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=192, radius1=radius, radius2=radius, depth=height)
    thing = mesh_object(name, bm)
    thing.location = (0.0, 0.0, z + height / 2)
    edge = thing.modifiers.new("Edge", "BEVEL")
    edge.width = bevel
    edge.segments = 4
    edge.limit_method = "ANGLE"
    edge.angle_limit = math.radians(40)
    thing.modifiers.new("Faces", "WEIGHTED_NORMAL")
    thing.data.materials.append(material)
    return thing


def knurl(radius, deep, height, z, material, teeth=120):
    """The grip: straight teeth cut round the side, each a small V."""
    bm = bmesh.new()
    low, high = [], []
    for index in range(teeth * 2):
        angle = math.tau * index / (teeth * 2)
        reach = radius if index % 2 == 0 else radius - deep
        low.append(bm.verts.new((math.cos(angle) * reach, math.sin(angle) * reach, 0.0)))
        high.append(bm.verts.new((math.cos(angle) * reach, math.sin(angle) * reach, height)))
    for index in range(teeth * 2):
        after = (index + 1) % (teeth * 2)
        bm.faces.new([low[index], low[after], high[after], high[index]])
    bm.faces.new(list(reversed(low)))
    bm.faces.new(high)
    thing = mesh_object("Knurl", bm, smooth=False)
    thing.location = (0.0, 0.0, z)
    thing.data.materials.append(material)
    return thing


def dial(at, lean=(0.0, 0.0), turn=-35.0):
    """The hero: a milled dial, 1.14 across at its skirt and 0.44 tall. `at` is the middle of its underside."""
    matte, lathe = blasted(), turned()
    parts = [
        disc("Skirt", 0.57, 0.06, 0.0, lathe, bevel=0.012),
        disc("Shoulder", 0.5, 0.05, 0.06, matte, bevel=0.006),
        knurl(0.503, 0.014, 0.24, 0.11, matte),
        disc("Crown", 0.5, 0.07, 0.35, matte, bevel=0.022),
        disc("Cap", 0.42, 0.02, 0.42, lathe, bevel=0.006),
    ]
    mark = box("Mark", (0.034, 0.19, 0.012), (0.0, 0.27, 0.442), enamel(VIOLET), bevel=0.003)
    root = bpy.data.objects.new("Dial", None)
    bpy.context.scene.collection.objects.link(root)
    for part in parts + [mark]:
        part.parent = root
    root.location = at
    root.rotation_euler = (math.radians(lean[0]), math.radians(lean[1]), math.radians(turn))
    return root


# ---------------------------------------------------------------- the worlds ----
def plinth():
    """Cast stone. The dial on a block of Cloud-coloured stone in a dark room, and the Aurora falling across both through a gap."""
    room(0.16, (0.05, 0.045, 0.07, 1.0))
    stone = cast_stone("Stone", CLOUD, CLOUD_DEEP)
    box("Block", (1.9, 1.5, 0.5), (0.1, 0.0, 0.25), stone, bevel=0.014, turn=18)
    box("Step", (0.7, 1.5, 0.22), (1.25, 0.42, 0.11), stone, bevel=0.014, turn=18)
    ground("Floor", 60.0, 1, level, cast_stone("Plaster", linear("#dedbd3"), linear("#c4c0b6"), rough=0.8, pits=0.0, grain=150.0))
    wall = ground("Wall", 60.0, 1, level, cast_stone("Wall", linear("#d6d3cb"), linear("#bdb9b0"), rough=0.85, pits=0.0, grain=90.0))
    wall.scale = (1.0, 0.05, 1.0)   # 3 m tall: it fills the top of the frame, and the light still comes over it
    wall.rotation_euler = (math.radians(90), 0.0, 0.0)
    wall.location = (0.0, 3.2, 1.5)
    dial((0.0, 0.0, 0.5))
    aurora_band((0.0, 0.0, 0.6), (-3.2, 3.4, 5.0), roll=25, gap=0.95, spread=8.0, power=3.6, long=4.6)
    lamp("Strip", (3.5, -2.5, 2.2), (0.5, 5.0), 240.0, (1.0, 0.96, 0.92), (0.0, 0.0, 0.7), matt=False)
    lamp("Top", (-0.5, 0.5, 5.0), (3.0, 3.0), 22.0, (0.92, 0.9, 1.0), (0.0, 0.0, 0.7))
    lamp("Fill", (4.0, -4.0, 3.0), (5.0, 5.0), 7.0, (0.8, 0.78, 1.0), (0.0, 0.0, 0.6))
    camera((5.0, -7.2, 3.3), (0.1, 0.0, 0.55), lens=85, fstop=2.8, focus=(0.0, -0.2, 0.9))


def raked():
    """Raked sand. The dial pressed into pale sand whose furrows part round it, and the Aurora raking low across them."""
    room(0.3, (0.05, 0.045, 0.07, 1.0))

    def heights(x, y):
        far = np.hypot(x, y)
        near = np.clip((far - 0.62) / 0.75, 0.0, 1.0)
        near = near * near * (3.0 - 2.0 * near)                       # 0 under the dial, 1 where the furrows are whole
        across = y + 0.28 * np.sin(x * 0.55 + 0.6)
        furrows = 0.034 * np.sin(across * math.tau / 0.2) * near
        rim = 0.03 * np.exp(-((far - 0.66) / 0.09) ** 2)              # the sand pushed up round it
        loose = 0.004 * np.random.default_rng(7).standard_normal(x.shape)
        return furrows + rim + loose - 0.03 * (1.0 - near)

    ground("Sand", 11.0, 640, heights, sand())
    dial((0.0, 0.0, -0.05), lean=(2.5, -1.5))
    aurora_band((0.0, 0.0, 0.1), (-5.0, 3.6, 2.4), roll=62, gap=1.5, spread=9.0, power=2.0, soft=0.8)
    lamp("Strip", (3.0, -3.0, 3.0), (0.5, 5.0), 160.0, (1.0, 0.95, 0.9), (0.0, 0.0, 0.3), matt=False)
    lamp("Fill", (2.0, -5.0, 4.0), (5.0, 5.0), 14.0, (0.78, 0.76, 1.0), (0.0, 0.0, 0.0))
    camera((2.3, -4.4, 5.6), (0.0, 0.05, 0.1), lens=85, fstop=3.2, focus=(0.0, 0.0, 0.4))


def basalt_peak():
    """Raw rock. The dial on a flat milled into the top of black rock, against a dusk that runs from warm through violet to black."""
    room(0.05)
    top = 1.3

    def heights(x, y):
        far = np.maximum(np.hypot(x * 0.85, y) - 0.6, 0.0)
        return top / (1.0 + (far / 1.35) ** 2.6)

    rock = ground("Rock", 9.0, 420, heights, basalt())
    group = rock.vertex_groups.new(name="Rough")   # the rock is left smooth under the dial, and rough everywhere else
    for vertex in rock.data.vertices:
        group.add([vertex.index], min(max((math.hypot(vertex.co.x, vertex.co.y) - 0.6) / 0.45, 0.0), 1.0), "REPLACE")
    for name, kind, scale, strength in (("Mass", "CLOUDS", 1.1, 0.75), ("Break", "VORONOI", 0.55, 0.3), ("Chip", "CLOUDS", 0.16, 0.09)):
        texture = bpy.data.textures.new(name, kind)
        texture.noise_scale = scale
        if kind == "CLOUDS":
            texture.noise_depth = 6
        push = rock.modifiers.new(name, "DISPLACE")
        push.texture = texture
        push.strength = strength
        push.vertex_group = "Rough"
    sky = ground("Dusk", 20.0, 1, level, dusk())
    sky.rotation_euler = (math.radians(90), 0.0, math.radians(33))
    sky.location = (-7.0, 10.5, 6.0)
    sky.visible_shadow = False
    dial((0.0, 0.0, top), turn=-20)
    sun("Rim Violet", (-0.9, -1.0, -0.4), 5.0, VIOLET, soft=3.0)
    sun("Rim Hot", (1.0, -0.7, -0.16), 3.6, HOT, soft=3.0)
    lamp("Strip", (3.2, -2.6, 2.8), (0.5, 4.0), 150.0, (1.0, 0.95, 0.92), (0.0, 0.0, top + 0.2), matt=False)
    lamp("Fill", (3.0, -5.0, 3.5), (4.0, 4.0), 14.0, VIOLET_LIGHT, (0.0, 0.0, top))
    camera((4.6, -6.9, 1.75), (0.0, 0.0, top - 0.12), lens=85, fstop=2.8, focus=(0.0, -0.3, top + 0.3))


def satin_fold():
    """Satin. The dial sunk into heavy violet satin, the cloth drawn into creases round it, under a violet lamp and a hot one."""
    room(0.04)
    deep = 0.2

    def heights(x, y):
        far = np.hypot(x, y)
        angle = np.arctan2(y, x)
        dent = -deep / (1.0 + (far / 0.8) ** 4)
        pull = np.exp(-((far - 0.95) / 0.55) ** 2)                    # where the cloth is drawn in
        creases = 0.05 * pull * (np.sin(angle * 9 + far * 2.2) + 0.6 * np.sin(angle * 5 - far * 1.4 + 1.3))
        folds = 0.11 * np.sin(x * 0.95 + 0.7) * np.sin(y * 0.7 + 0.3) + 0.05 * np.sin(x * 1.9 - y * 1.3)
        swell = 0.5 * np.exp(-((far) / 3.2) ** 2)                     # the whole thing a low cushion
        return dent + creases + folds * np.clip(far / 1.4, 0.0, 1.0) + swell

    ground("Cloth", 14.0, 520, heights, satin())
    dial((0.0, 0.0, 0.5 - deep + 0.02), lean=(5.0, -4.0), turn=-28)
    lamp("Hot", (-5.5, -1.0, 1.6), (1.2, 5.0), 420.0, HOT, (0.0, 0.0, 0.3))
    lamp("Violet", (4.5, 3.5, 3.0), (5.0, 3.0), 520.0, VIOLET, (0.0, 0.0, 0.3))
    lamp("Pale", (0.5, 4.5, 4.5), (2.0, 2.0), 130.0, VIOLET_LIGHT, (0.0, 0.0, 0.4))
    lamp("Strip", (3.5, -2.5, 2.4), (0.4, 4.0), 130.0, (1.0, 0.95, 0.92), (0.0, 0.0, 0.5), matt=False)
    camera((4.2, -6.6, 2.7), (0.0, 0.0, 0.42), lens=85, fstop=2.4, focus=(0.0, -0.3, 0.75))


def glass_edge():
    """Glass. The dial on a thick slab of clear glass over black, with the Aurora as a line of light along the slab's far edge."""
    room(0.03)
    dark, _tree, shader = new_material("Gloss Black")
    shader.inputs["Base Color"].default_value = BLACK
    shader.inputs["Roughness"].default_value = 0.16
    shader.inputs["Coat Weight"].default_value = 0.5
    ground("Floor", 60.0, 1, level, dark)
    slab = box("Slab", (2.5, 1.7, 0.26), (0.0, 0.0, 0.17), clear_glass(), bevel=0.02, turn=14)
    slab.modifiers["Edge"].segments = 5
    for face in slab.data.polygons:
        face.use_smooth = True
    slab.modifiers.new("Faces", "WEIGHTED_NORMAL")
    turn = math.radians(14)
    back = Vector((-math.sin(turn), math.cos(turn), 0.0)) * 0.7        # the slab rests on two rails; the far one is the light
    box("Aurora", (2.3, 0.09, 0.04), (back.x, back.y, 0.02), aurora_glow(60.0), bevel=0.0, turn=14)
    box("Rail", (2.3, 0.09, 0.04), (-back.x, -back.y, 0.02), dark, bevel=0.004, turn=14)
    dial((0.0, 0.0, 0.3), turn=-30)
    lamp("Sky", (-1.5, 5.0, 4.0), (5.0, 3.0), 220.0, VIOLET_LIGHT, (0.0, 0.0, 0.6), matt=False)
    lamp("Top", (0.5, -0.5, 4.5), (2.5, 2.5), 60.0, VIOLET_LIGHT, (0.0, 0.0, 0.5))
    lamp("Strip", (3.6, -2.4, 2.0), (0.4, 4.0), 120.0, (1.0, 0.95, 0.92), (0.0, 0.0, 0.5), matt=False)
    bpy.context.scene.cycles.caustics_refractive = True               # the strip's light is carried through the slab
    camera((4.4, -6.6, 2.3), (0.0, 0.05, 0.36), lens=85, fstop=2.8, focus=(0.0, -0.3, 0.65))


WORLDS = [("plinth", plinth), ("sand", raked), ("rock", basalt_peak), ("satin", satin_fold), ("glass", glass_edge)]


# ---------------------------------------------------------------- render ----
def studio():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = LOOK["samples"]
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 12
    scene.cycles.transmission_bounces = 12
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
    scene.render.resolution_x, scene.render.resolution_y = LOOK["wide"], LOOK["tall"]
    scene.view_settings.view_transform = "AgX"   # a film-like response: bright light rolls off as in a photograph
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 92
    scene.render.image_settings.color_mode = "RGB"


def main():
    for name, build in WORLDS:
        if JUST and name != JUST:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        studio()
        build()
        target = OUT / f"{name}.webp"
        target.parent.mkdir(parents=True, exist_ok=True)
        bpy.context.scene.render.filepath = str(target)
        bpy.ops.render.render(write_still=True)
        print("wrote", target)


main()
