"""Makes what lies on the cards of the age screen: src/screens/age/*.webp and the throw of the die (throw.ts).
The die is thrown by Blender's physics, the drink and every moment of the throw are rendered with Cycles.
pip install bpy==5.2.6 pillow numpy; python tools/age-table/render.py [samples, 40 if left out]
With --throw-only it writes throw.ts alone.

One step is a centimetre: a card is 6.3 wide, the camera hangs 80 above the table and 26.42 px of the
402 px wide screen are one step."""
import math, os, random, sys, tempfile
from pathlib import Path
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
OUT = HERE.parent.parent / 'src/screens/age'
SAMPLES = int(sys.argv[1]) if len(sys.argv) > 1 else 40
TMP = Path(tempfile.mkdtemp())
HIGH, PX, MIDDLE = 80, 590 / (36 * 80 / 129), -1.1
SIZE, FIRST, LAST = 2.3, 2, 48     # the die, and the part of the throw that is on the screen
MAT = (.1, 2.6)


# ---------- The throw ----------

def throw(seed=800080, frames=100):
    """This throw was picked out of thousands: in from the right, well past the glass, two bounces, and at rest between
    the two lower cards in under a second. It goes straight on all the way: when a bounce kicks it aside near the glass,
    it looks as if it had hit it. Gravity is a third of the real one, as in a film."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.fps, s.frame_start, s.frame_end, s.gravity = 60, 1, frames, (0, 0, -330)
    bpy.ops.rigidbody.world_add()
    w = s.rigidbody_world
    w.substeps_per_frame, w.solver_iterations, w.point_cache.frame_end = 24, 40, frames
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -5))
    table = bpy.context.object
    table.scale = (400, 400, 10)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.rigidbody.object_add(type='PASSIVE')
    b = table.rigid_body
    b.friction, b.restitution, b.collision_shape = .55, .45, 'BOX'
    bpy.ops.mesh.primitive_cube_add(size=SIZE)
    die = bpy.context.object
    m = die.modifiers.new('b', 'BEVEL')
    m.width, m.segments = .17 * SIZE, 5
    bpy.ops.object.modifier_apply(modifier='b')
    bpy.ops.rigidbody.object_add(type='ACTIVE')
    b = die.rigid_body
    b.friction, b.restitution, b.collision_shape, b.use_margin, b.collision_margin = .55, .42, 'CONVEX_HULL', True, 0
    b.linear_damping, b.angular_damping, b.use_deactivation, die.rotation_mode = .12, .18, False, 'QUATERNION'

    r = random.Random(seed)
    v = Vector((-1, 0, 0)) * r.uniform(9, 24) + Vector((0, 0, r.uniform(-18, 6)))
    spin = Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-.6, .6))) + Vector((0, 0, 1)).cross(v) * r.uniform(.25, .6)
    turned = Quaternion([r.gauss(0, 1) for _ in range(4)]).normalized()
    at = Vector((0, 0, r.uniform(4, 9)))
    # Led by hand for three frames, then let go: that gives it its speed.
    b.kinematic = True
    for f in (1, 2, 3):
        t = (f - 1) / 60
        die.location, die.rotation_quaternion = at + v * t, Quaternion(spin.normalized(), spin.length * t) @ turned
        for what in ('location', 'rotation_quaternion', 'rigid_body.kinematic'):
            die.keyframe_insert(what, frame=f)
    b.kinematic = False
    die.keyframe_insert('rigid_body.kinematic', frame=4)
    path = []
    for f in range(1, frames + 1):
        s.frame_set(f)
        path.append((die.matrix_world.to_translation(), die.matrix_world.to_quaternion()))
    # Turned and moved as a whole to where the die is to lie.
    end, way = path[-1][0], Quaternion((0, 0, 1), math.radians(-93.432))
    return [(way @ (p - end) + Vector((.6, -8.3, SIZE / 2)), way @ q) for p, q in path]


# ---------- Things ----------

def lin(h):
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))) + (1,)

def shader(m): return m.node_tree.nodes['Principled BSDF']

def material(name, picture=None, **k):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    for a, v in k.items():
        shader(m).inputs[a.replace('_', ' ')].default_value = v
    if picture:
        i = m.node_tree.nodes.new('ShaderNodeTexImage')
        i.image, i.interpolation = bpy.data.images.load(str(HERE / picture)), 'Cubic'
        m.node_tree.links.new(i.outputs['Color'], shader(m).inputs['Base Color'])
    return m

def rough(m, size, strength):
    """Paper and peel are not smooth."""
    t = m.node_tree
    n, u, c = (t.nodes.new(k) for k in ('ShaderNodeTexNoise', 'ShaderNodeBump', 'ShaderNodeTexCoord'))
    n.inputs['Scale'].default_value, n.inputs['Detail'].default_value = size, 6
    u.inputs['Strength'].default_value, u.inputs['Distance'].default_value = strength, .02
    t.links.new(c.outputs['Object'], n.inputs['Vector'])
    t.links.new(n.outputs['Fac'], u.inputs['Height'])
    t.links.new(u.outputs['Normal'], shader(m).inputs['Normal'])
    return m

def smooth(o, deg):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.shade_auto_smooth(angle=math.radians(deg))

def turn(o, x, y, z): o.rotation_euler = tuple(map(math.radians, (x, y, z)))

def make_die():
    """A cube with round edges and drilled pips: 5 above 2, 1 across from 6, 3 across from 4."""
    lime = material('lime', Base_Color=lin('#b4ea1e'), Roughness=.22, Coat_Weight=.6, Coat_Roughness=.06)
    pip = material('pip', Base_Color=lin('#14150f'), Roughness=.35)
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    b = o.modifiers.new('b', 'BEVEL')
    b.width, b.segments, b.profile = .17, 14, .5
    q, f, r, deep = .27, .5, .125, .045
    four, line = [(a, c) for a in (-q, q) for c in (-q, q)], [(-q, q), (q, -q)]
    pips = {1: [(0, 0)], 2: line, 3: line + [(0, 0)], 4: four, 5: four + [(0, 0)], 6: four + [(-q, 0), (q, 0)]}
    side = {5: lambda a, c: (a, c, f), 2: lambda a, c: (a, c, -f), 1: lambda a, c: (a, -f, c), 6: lambda a, c: (a, f, c), 3: lambda a, c: (f, a, c), 4: lambda a, c: (-f, a, c)}
    drills = []
    for n, at in pips.items():
        for a, c in at:
            v = Vector(side[n](a, c))
            k = max(range(3), key=lambda i: abs(v[i]))
            v[k] += math.copysign(r - deep, v[k])
            bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=64, ring_count=48, location=v)
            drills.append(bpy.context.object)
    for d in [o, *drills]:
        d.data.materials.append(lime)
        d.data.materials.append(pip)
    for d in drills:
        for p in d.data.polygons:
            p.material_index, p.use_smooth = 1, True
    bpy.ops.object.select_all(action='DESELECT')
    for d in drills:
        d.select_set(True)
    bpy.context.view_layer.objects.active = drills[0]
    bpy.ops.object.join()
    drill = bpy.context.object
    m = o.modifiers.new('p', 'BOOLEAN')
    m.operation, m.object, m.solver = 'DIFFERENCE', drill, 'EXACT'
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    for n in 'bp':
        bpy.ops.object.modifier_apply(modifier=n)
    bpy.data.objects.remove(drill)
    smooth(o, 32)
    o.scale, o.rotation_mode = (SIZE,) * 3, 'QUATERNION'
    return o

def disc(r, h, edge, face, bevel):
    """A round thing with a picture on both faces."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=256, radius=r, depth=h)
    o = bpy.context.object
    o.data.materials.append(edge)
    o.data.materials.append(face)
    uv = o.data.uv_layers.active.data
    for p in o.data.polygons:
        if abs(p.normal.z) > .9:
            p.material_index = 1
            for i in p.loop_indices:
                v = o.data.vertices[o.data.loops[i].vertex_index].co
                uv[i].uv = (.5 + v.x / r / 2, .5 + v.y / r / 2)
    b = o.modifiers.new('b', 'BEVEL')
    b.width, b.segments, b.limit_method = bevel, 4, 'ANGLE'
    smooth(o, 50)
    return o

def clear(name, ior, tint=(1, 1, 1, 1), roughness=0):
    """Glass whose shadow lets all light through: without caustics it would be black."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    g, p, l, x, o = (t.nodes.new(k) for k in ('ShaderNodeBsdfGlass', 'ShaderNodeBsdfTransparent', 'ShaderNodeLightPath', 'ShaderNodeMixShader', 'ShaderNodeOutputMaterial'))
    g.inputs['IOR'].default_value, g.inputs['Color'].default_value, g.inputs['Roughness'].default_value = ior, tint, roughness
    for a, b in ((l.outputs['Is Shadow Ray'], x.inputs[0]), (g.outputs[0], x.inputs[1]), (p.outputs[0], x.inputs[2]), (x.outputs[0], o.inputs[0])):
        t.links.new(a, b)
    return m

def lathe(name, outline, m, n=192):
    v = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for i in range(n) for r, z in outline]
    k = len(outline)
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], [(i * k + q, (i + 1) % n * k + q, (i + 1) % n * k + q + 1, i * k + q + 1) for i in range(n) for q in range(k - 1)])
    me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    smooth(o, 60)
    return o

def arc(cx, cz, r, a, b, n=8):
    return [(cx + r * math.cos(math.radians(a + (b - a) * i / n)), cz + r * math.sin(math.radians(a + (b - a) * i / n))) for i in range(n + 1)]

def drink():
    """The glass of Dice Roulette with sparkling water, ice and lime."""
    high, wide, foot_r, wall, foot, level = 9.2, 3.75, 3.0, .17, 1.05, 6.6
    side = lambda z: foot_r + (wide - foot_r) * z / high
    inner = side(foot) - wall - .45
    parts = [lathe('glass', [(0, .12), (foot_r - .75, .12), (foot_r - .45, 0)] + arc(foot_r - .22, .22, .22, -90, 0, 6) + [(side(z), z) for z in (1.5, 4, 7)]
                   + arc(wide - wall / 2, high, wall / 2, 0, 180, 10) + [(side(z) - wall, z) for z in (7, 4, 2)] + arc(inner, foot + .45, .45, 0, -90) + [(0, foot)], clear('glass', 1.47))]
    e = .012    # the drink reaches into the wall a little: no gap of air between them
    s = lambda z: side(z) - wall + e
    full = clear('water', 1.333, (.985, 1, .995, 1))
    parts.append(lathe('drink', [(0, foot - e)] + arc(inner, foot + .45, .45 + e, -90, 0) + [(s(z), z) for z in (2, 4, level - .1)] + [(s(level), level + .06), (s(level) - .08, level), (0, level)], full))
    ice = clear('ice', 1.31, roughness=.03)
    t = ice.node_tree
    n, u = t.nodes.new('ShaderNodeTexNoise'), t.nodes.new('ShaderNodeBump')
    n.inputs['Scale'].default_value, u.inputs['Strength'].default_value, u.inputs['Distance'].default_value = 1.6, .35, .2
    t.links.new(n.outputs['Fac'], u.inputs['Height'])
    t.links.new(u.outputs['Normal'], next(q for q in t.nodes if q.type == 'BSDF_GLASS').inputs['Normal'])
    for x, y, z, a in ((-1.05, -.75, -.25, (.3, .2, .4)), (1.2, -.2, -.45, (-.25, .35, 1.1)), (-.15, 1.35, -.2, (.15, -.3, .8)), (.2, -.3, -2.1, (.7, .4, .2))):
        bpy.ops.mesh.primitive_cube_add(size=2.05, location=(x, y, level + z), rotation=a)
        c = bpy.context.object
        c.data.materials.append(ice)
        b = c.modifiers.new('b', 'BEVEL')
        b.width, b.segments = .28, 6
        smooth(c, 50)
        parts.append(c)
    r = random.Random(7)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=20, ring_count=14, location=(0, 0, -50))
    one = bpy.context.object
    one.data.materials.append(clear('air', .76))
    smooth(one, 180)
    one.hide_render = True
    for i in range(150):
        z, a = r.uniform(foot + .25, level - .15), r.uniform(0, 2 * math.pi)
        d = (side(z) - wall - .09) * (1 if i % 3 else math.sqrt(r.random()) * .9)
        q = bpy.data.objects.new('bubble', one.data)
        bpy.context.collection.objects.link(q)
        q.location, q.scale = (d * math.cos(a), d * math.sin(a), z), (r.uniform(.025, .07),) * 3
        parts.append(q)
    fruit = material('fruit', 'lime.webp', Roughness=.25, Subsurface_Weight=.35, Subsurface_Radius=(.3, .5, .1), Coat_Weight=.5, Emission_Strength=.18)
    fruit.node_tree.links.new(next(q for q in fruit.node_tree.nodes if q.type == 'TEX_IMAGE').outputs['Color'], shader(fruit).inputs['Emission Color'])
    piece = disc(2.2, .55, rough(material('peel', Base_Color=lin('#4f8f1d'), Roughness=.35), 9, .35), fruit, .06)
    piece.location = (-.75, .35, 7.75)
    turn(piece, 9, -11, 0)
    root = bpy.data.objects.new('drink', None)
    bpy.context.collection.objects.link(root)
    for p in [*parts, piece]:
        p.parent = root
    return root


# ---------- Pictures ----------

def studio(samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    c = s.cycles
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold, c.use_denoising, c.denoiser = 'CPU', samples, True, .03, True, 'OPENIMAGEDENOISE'
    c.max_bounces, c.transmission_bounces, c.transparent_max_bounces, c.caustics_reflective, c.caustics_refractive, c.sample_clamp_indirect = 16, 14, 16, False, False, 6
    s.render.film_transparent, s.render.image_settings.color_mode, s.view_settings.view_transform = True, 'RGBA', 'Standard'
    s.world = bpy.data.worlds.new('w')
    s.world.use_nodes = True
    s.world.node_tree.nodes['Background'].inputs[0].default_value = lin('#6a6a66')
    light((-14, 12, 26), (0, 0, 0), (7, 7), 11500)
    return s

def light(at, to, size, power):
    d = bpy.data.lights.new('l', 'AREA')
    d.shape, (d.size, d.size_y), d.energy = 'RECTANGLE', size, power
    o = bpy.data.objects.new('l', d)
    bpy.context.collection.objects.link(o)
    o.location, o.rotation_euler = at, (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()

def ground(z=0, catcher=True):
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, z))
    g = bpy.context.object
    g.data.materials.append(material('ground', Base_Color=lin('#262625' if catcher else '#a9a49a'), Roughness=.9))
    if catcher:
        g.is_shadow_catcher, g.visible_transmission, g.visible_glossy = True, False, False
    else:
        g.visible_camera = False    # it only throws light back up at the die

def shoot(name, x, y, wide, px, z=0):
    """Straight down on a square of the table, `wide` steps, whose middle is x, y at the height z."""
    s = bpy.context.scene
    if not s.camera:
        s.camera = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
        bpy.context.collection.objects.link(s.camera)
        s.camera.location = (0, MIDDLE, HIGH)
    c = s.camera.data
    c.sensor_width, c.lens, c.shift_x, c.shift_y = 36, 36 * (HIGH - z) / wide, x / wide, (y - MIDDLE) / wide
    s.render.resolution_x = s.render.resolution_y = px
    s.render.filepath = str(TMP / name)
    bpy.ops.render.render(write_still=True)
    return Image.open(TMP / f'{name}.png').convert('RGBA')

def save(i, name, quality):
    i.save(OUT / f'{name}.webp', quality=quality, alpha_quality=90, method=6)

def beer_mat():
    o = disc(4.7, .15, rough(material('board', Base_Color=lin('#cfc3a4'), Roughness=.95), 40, .3), rough(material('mat', 'mat.webp', Roughness=.8), 90, .06), .025)
    o.location = (*MAT, .375)
    turn(o, 0, 0, 12)
    return o

def sides():
    light((14, -8, 14), (0, 0, 2), (4, 9), 2600)
    for a, b in ((-16, -4), (16, 2), (0, 19)):
        light((MAT[0] + a, MAT[1] + b, 8), (*MAT, 6), (9, 3), 700)

def black(i, px, blur):
    """Only a shadow: how dark it is as black, its darkest full (the app lays them together and then makes them light)."""
    a = np.asarray(i)[..., 3].astype(float)
    a = np.where(a < 5, 0, a - 4) / (.46 * 255)
    o = Image.new('RGBA', (px, px))
    o.putalpha(Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')).resize((px, px), Image.LANCZOS).filter(ImageFilter.GaussianBlur(blur)))
    return o

def drinks():
    # At rest: the glass on its mat, with everything they do to each other.
    studio(SAMPLES)
    sides()
    ground(.27)
    beer_mat()
    drink().location = (*MAT, .45)
    a = np.asarray(shoot('glass', 2.2, 1.6, 15.6, 1237)).astype(float)
    # The last of its shadow ends before the picture does.
    n = np.arange(1237)
    n = np.minimum(n, 1236 - n)
    a[..., 3] = np.where(a[..., 3] < 5, 0, a[..., 3]) * np.clip(np.minimum.outer(n, n) / 70, 0, 1)
    save(Image.fromarray(a.round().astype('uint8'), 'RGBA').resize((1100, 1100), Image.LANCZOS), 'glass', 84)
    # On its way it is the same glass, cut out: rendered on its own it would lose the light the mat throws up into it.
    a = np.array(shoot('drink', .12, 3.1, 9, 714)).astype(float)
    a[..., 3] = 255 * np.clip(338.5 - np.hypot(*(np.mgrid[:714, :714] - 356.5)), 0, 1)
    save(Image.fromarray(a.round().astype('uint8'), 'RGBA'), 'drink', 84)
    parts()

def parts():
    """For the way from hand to hand: the mat on its own, and the shadow of each."""
    studio(SAMPLES)
    bpy.context.scene.objects['l'].data.energy = 7600    # nothing takes light off it here
    beer_mat()
    a = np.array(shoot('mat', *MAT, 10, 760, .45)).astype(float)
    # As bright as it is under the glass, without its pale middle turning white.
    a[..., :3] *= 1.97 - .97 * a[..., :3].max(-1, keepdims=True) / 255
    save(Image.fromarray(a.round().astype('uint8'), 'RGBA'), 'mat', 84)

    for name, make in (('drink-shadow', drink), ('mat-shadow', beer_mat)):
        studio(SAMPLES)
        o = make()
        o.location = (*MAT, .45 if make is drink else 9.8)
        for p in [o, *o.children_recursive]:
            p.visible_camera = False
        ground(.27)
        x, y, wide = (4.2, .4, 15) if make is drink else (8.4, -2.9, 22)    # the lamp is at -14, 12, 26
        save(black(shoot(name, x, y, wide, 400), 200, 1), name, 80)

def dice(path):
    studio(SAMPLES)
    end, at_rest = path[LAST]
    # Whichever side came to lie on top is given the five.
    sides = [Vector(v) for v in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
    five = Vector((0, 0, 1)).rotation_difference(max(sides, key=lambda v: (at_rest @ v).z))

    def lie(f):
        die.location, die.rotation_quaternion = path[f][0], path[f][1] @ five

    # Its shadow, from the one main light and never quite black.
    die = make_die()
    lie(LAST)
    die.visible_camera = False
    ground()
    dark = np.asarray(shoot('shadow', end.x + .6, end.y - .5, 8, 422))[..., 3].astype(float)
    dark = np.where(dark < 6, 0, np.minimum(dark, .46 * 255)).astype('uint8')
    shadow = Image.new('RGBA', (211, 211))
    shadow.putalpha(Image.fromarray(dark).resize((211, 211), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.6)))
    save(shadow, 'shadow', 80)

    studio(SAMPLES)
    die = make_die()
    ground(catcher=False)
    light((14, -8, 14), (0, 0, 2), (4, 9), 2600)
    lamps = [o for o in bpy.context.scene.objects if o.type == 'LIGHT']
    cell, sheet = 168, Image.new('RGBA', (8 * 168, 8 * 168))
    for i, f in enumerate(range(FIRST, LAST + 1)):
        lie(f)
        p = path[f][0]
        for glint in (True, False):
            for o in lamps:
                o.visible_glossy = glint
            now = shoot('roll', p.x, p.y, 4, cell, p.z)
            # A whole side mirroring a lamp, for one picture, looks like a flicker: once more without.
            if (np.asarray(now).min(-1) > 225).mean() < .025:
                break
        sheet.paste(now, (i % 8 * cell, i // 8 * cell))
    for o in lamps:
        o.visible_glossy = True
    save(sheet, 'roll', 72)
    save(shoot('die', end.x, end.y, 4, 320, end.z), 'die', 90)


if __name__ == '__main__':
    path = throw()
    rows = ['[' + ', '.join(f'{v:.2f}'.rstrip('0').rstrip('.') for v in p) + ']' for p, _ in path[FIRST:LAST + 1]]
    file = OUT / 'throw.ts'
    head = file.read_text().split('= [\n')[0]
    file.write_text(head + '= [\n' + ''.join('  ' + ', '.join(rows[i:i + 5]) + ',\n' for i in range(0, len(rows), 5)) + '];\n')
    if '--throw-only' not in sys.argv:
        drinks()
        dice(path)
