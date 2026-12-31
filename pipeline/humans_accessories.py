"""What the travellers carry -> accessories.tpk: suitcase, briefcase, tote, backpack, phone, cup, newspaper, coat.

Shapes come from the modelling kit, the coat from a cloth simulation over a real forearm. Everything shares one atlas that is
painted here, texel by texel, from procedural materials, so the file needs nothing else at runtime.

Rigid things live in their own space and follow one matrix slot (written as joint 255 here, a real slot number at runtime).
Straps are fitted to every single wearer: they are pulled taut over that person's clothes and borrow the clothes' weights.
Model space is three.js: y up, the wearer faces +z, their left is +x."""
import math, os, random
import numpy as np
import bpy
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from kit import core as K, materials as MT
import humans_source as HS, humans_mesh as HM, humans_atlas as HA, humans_clips as HC
import tpak

B = HS.INDEX
PX, SS, STEP = 1024, 2, .00025
Q_COLOR, Q_NORMAL = 80, 72
PLAIN, CLOTH, SCREEN, METAL = 0, 3, 5, 6                    # kinds of surface, see src/actors/human_shader.js; CLOTH takes the owner's colour
OWN = 255                                                   # joint number that stands for "the slot of this item"
TRIS = dict(suitcase=(1500, 460, 130), briefcase=(1000, 320, 90), tote=(760, 260, 90), tote_loose=(120, 60, 30), backpack=(980, 320, 110), phone=(130, 40, 12), cup=(300, 100, 36), newspaper=(220, 80, 24), coat=(1100, 380, 130))
DENSITY = dict(suitcase=1., briefcase=1.15, tote=1.15, tote_loose=1.15, backpack=1., phone=3.6, cup=1.9, newspaper=2.1, coat=.95)      # texels per metre, relative


# ================================================================================================ shapes. Blender axes here: z up, front = -y
def loft(rings, mat, cap0=False, cap1=False, uv=None):
    """Skin over closed rings [k][n] of points; uv(k, i) -> metres."""
    n = len(rings[0]); V = [p for r in rings for p in r]; F, U = [], []
    if uv is None:
        run = [0.]
        for a, b in zip(rings, rings[1:]): run.append(run[-1] + max((Vector(q) - Vector(p)).length for p, q in zip(a, b)))
        arc = [0.]; big = max(rings, key=lambda r: sum((Vector(r[i]) - Vector(r[i - 1])).length for i in range(n)))
        for i in range(n): arc.append(arc[-1] + (Vector(big[(i + 1) % n]) - Vector(big[i])).length)
        uv = lambda k, i: (arc[i], run[k])
    for k in range(len(rings) - 1):
        for i in range(n): j = (i + 1) % n; F.append([k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i]); U.append([uv(k, i), uv(k, i + 1), uv(k + 1, i + 1), uv(k + 1, i)])
    for on, k, flip in ((cap0, 0, True), (cap1, len(rings) - 1, False)):
        if on: f = [k * n + i for i in range(n)]; f = f[::-1] if flip else f; F.append(f); U.append([(V[v][1] * .999 + .7, V[v][0] + .2) for v in f])
    return K.from_data(V, F, mat, U, 'loft', sharp=50)


def oval(a, b, p, n):
    """Superellipse outline, half axes a (along y) and b (along x); starts at the back and runs counter-clockwise."""
    out = []
    for i in range(n): t = 2 * math.pi * (i + .5) / n; c, s = math.cos(t), math.sin(t); out.append((math.copysign(abs(s) ** (2 / p), s) * b, math.copysign(abs(c) ** (2 / p), c) * a))
    return out


def soft_box(w, d, h, nx, ny, nz, top=1., mat='fabric_grey', power=5.):
    """A stuffed box: superelliptic outline, slightly narrower at the top; origin at the bottom centre."""
    o = K.box((1, 1, 1), mat=mat); bm = K.bmesh.new(); bm.from_mesh(o.data); K.delete(o)
    for ax, n in ((0, nx), (1, ny), (2, nz)):
        es = [e for e in bm.edges if abs((e.verts[1].co - e.verts[0].co)[ax]) > 1e-4 and abs((e.verts[1].co - e.verts[0].co)[(ax + 1) % 3]) < 1e-6 and abs((e.verts[1].co - e.verts[0].co)[(ax + 2) % 3]) < 1e-6]
        K.bmesh.ops.subdivide_edges(bm, edges=es, cuts=n - 1, use_grid_fill=True)
    for v in bm.verts:
        c = v.co * 2; m = max(abs(c.x), abs(c.y), abs(c.z)); l = (abs(c.x) ** power + abs(c.y) ** power + abs(c.z) ** power) ** (1 / power); c = c * (m / l if l else 1); k = 1 + (top - 1) * (c.z * .5 + .5); v.co = Vector((c.x * w / 2 * k, c.y * d / 2 * k, (c.z * .5 + .5) * h))
    o = K._from_bm(bm, 'soft', mat, sharp=60); K.uv_box(o); return o


def spread(o, gap=.62):
    """Move the sides of a box-projected object apart in UV space, so that front, side and top can be painted differently."""
    me = o.data; l = me.uv_layers.active
    for p in me.polygons:
        ax = max(range(3), key=lambda k: abs(p.normal[k])); d = (gap, 0, 2 * gap)[ax]
        for li in p.loop_indices: l.data[li].uv[0] += d
    return o


def piping(pts, r, mat, seg=5): return K.tube(pts, r, mat, seg, closed=True)


def suitcase():
    """Hard cabin case, 36 x 22 x 55 cm, two wheels, telescopic handle out. Origin: floor point under the wheel axle; the walker is towards -y."""
    W, D, H, z0 = .36, .205, .495, .048; y0 = D / 2 + .004; parts = []
    shell = K.extrude(K.rrect(W, H, .050, 6), D, 'plastic_grey', rot=(90, 0, 0), loc=(0, D / 2, 0)); K.bevel(shell, .030, 4, angle=40); K.uv_box(shell); spread(shell); K.xform(shell, (0, y0, z0 + H / 2)); parts.append(shell)
    parts.append(K.sweep([(-.0022, -.007), (.0016, -.006), (.0016, .006), (-.0022, .007)], [(x, y0, z0 + H / 2 + z) for x, z in K.rrect(W + .0005, H + .0005, .050, 6)], 'plastic_black', closed=True, name='zip'))
    for s in (-1, 1):
        parts.append(K.box((.055, .062, .070), (s * (W / 2 - .040), .030, .044), 'plastic_black', bev=.014, seg=2)); parts.append(K.cyl(.0265, .020, (s * (W / 2 - .040) - .010, .0, .0265), 'rubber_black', 18, bev=.005, bseg=1, rot=(0, 90, 0)))
        parts.append(K.cyl(.013, .0215, (s * (W / 2 - .040) - .01075, .0, .0265), 'plastic_silver', 12, rot=(0, 90, 0))); parts.append(K.box((.034, .026, .036), (s * (W / 2 - .045), D - .032, .020), 'plastic_black', bev=.008, seg=1))
        parts.append(K.tube([(s * .062, .012, z0 + H - .03), (s * .062, .012, .775)], .0075, 'alu', 8, caps=False)); parts.append(K.tube([(s * .062, .012, .76), (s * .062, .012, .985)], .0060, 'alu', 8, caps=False)); parts.append(K.cyl(.0092, .012, (s * .062, .012, .766), 'plastic_black', 10))
    parts.append(K.box((.170, .034, .016), (0, .016, z0 + H - .004), 'plastic_black', bev=.005, seg=1))
    parts.append(K.sweep(K.rrect(.024, .030, .010, 2), [(-.079, .012, .955), (-.079, .012, .992), (.079, .012, .992), (.079, .012, .955)], 'plastic_black', corner=.016, cseg=4)); parts.append(K.box((.030, .012, .005), (0, .012, 1.0045), 'plastic_silver', bev=.0015))
    parts.append(K.sweep(K.rrect(.006, .030, .0028, 1), [(-.075, y0 + .02, z0 + H - .004), (-.055, y0 + .02, z0 + H + .026), (.055, y0 + .02, z0 + H + .026), (.075, y0 + .02, z0 + H - .004)], 'plastic_black', corner=.022, cseg=4))      # carry handles
    parts.append(K.sweep(K.rrect(.006, .028, .0028, 1), [(W / 2 - .004, y0, z0 + .17), (W / 2 + .022, y0, z0 + .19), (W / 2 + .022, y0, z0 + .30), (W / 2 - .004, y0, z0 + .32)], 'plastic_black', corner=.018, cseg=3))
    parts.append(K.tube([(-.050, y0 + .02, z0 + H + .024), (-.066, y0 - .055, z0 + H - .006), (-.071, y0 - D / 2 - .001, z0 + H - .035), (-.072, y0 - D / 2 - .005, z0 + H - .060)], .0022, 'leather_tan', 5)); parts.append(K.box((.046, .005, .080), (-.073, y0 - D / 2 - .0065, z0 + H - .100), 'leather_tan', bev=.002))
    parts.append(K.box((.052, .004, .030), (W / 2 - .075, y0 + D / 2 + .001, z0 + H - .072), 'alu', bev=.0012)); return parts


def briefcase():
    """Leather document case, 40 x 29 x 8 cm. Origin: the middle of the handle; the long side runs along y, the walking direction."""
    L, H, T, zt = .400, .285, .074, -.073; parts = []; zc = zt - H / 2; out = [(y, z) for y, z in K.rrect(L, H, .030, 4)]
    body = K.extrude(out, T, 'leather_brown', rot=(90, 0, 90), loc=(-T / 2, 0, 0)); K.bevel(body, .007, 2, angle=40); g = body.data; bm = K.bmesh.new(); bm.from_mesh(g); K.bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > .11], cuts=3, use_grid_fill=True); bm.to_mesh(g); bm.free()
    for v in g.vertices:                                     # a little fuller low in the middle, slack at the top
        k = max(0, 1 - (v.co.y / (L / 2)) ** 2) * max(0, 1 - ((v.co.z + .03) / (H / 2)) ** 2); v.co.x += math.copysign(.011 * k, v.co.x) if abs(v.co.x) > T * .3 else 0; v.co.x *= 1 - .22 * max(0, v.co.z / (H / 2)) ** 2
    K.xform(body, (0, 0, zc)); K.shade(body, 40); K.uv_box(body); spread(body); parts.append(body)
    for s in (-1, 1):
        ring = [(s * (T / 2 - .001 - (.22 * T / 2 * max(0, z / (H / 2)) ** 2)), y, z + zc) for y, z in K.rrect(L + .001, H + .001, .030, 4)]; parts.append(piping(ring, .0026, 'leather_brown', 5))
        parts.append(K.tube([(s * .012, -.078, zt - .012), (s * .013, -.074, -.030), (s * .006, -.045, -.003), (s * .006, .045, -.003), (s * .013, .074, -.030), (s * .012, .078, zt - .012)], .0072, 'leather_brown', 8, corner=.034, cseg=3))
        for y in (-.077, .077): parts.append(K.box((.0036, .032, .052), (s * (T / 2 * .80 + .0010), y, zt - .040), 'leather_brown', bev=.0012)); parts.append(K.tube([(s * .012, y + .010 * math.cos(a), zt - .002 + .010 * math.sin(a)) for a in [k * math.pi / 4 for k in range(8)]], .0017, 'brass', 4, closed=True))
    pocket = K.extrude([(y, z) for y, z in K.rrect(.300, .150, .012, 2)], .0050, 'leather_brown', rot=(90, 0, 90), loc=(T / 2 + .0052, 0, zc - .045)); K.bevel(pocket, .0018, 1, angle=40); K.uv_box(pocket); parts.append(pocket); parts.append(K.box((.004, .030, .022), (T / 2 + .0116, 0, zc + .018), 'brass', bev=.0014))
    parts.append(K.tube([(0, -L / 2 + .035, zt + .0005), (0, L / 2 - .035, zt + .0005)], .0030, 'brass', 5)); return parts


RIM, BAG = -.0, .300
def tote():
    """Leather shopper, open at the top, 36 x 30 cm. Origin: centre of the rim; the long side runs along y, +x faces away from the body."""
    parts = []; n = 28; rings = []
    def ring(t, inset=0.):
        a = .150 + .030 * t; bo = .058 * (1 - t) ** .8 + .026; bi = .034 * (1 - t) ** .8 + .018; p = 6 - 3.4 * t; sag = -.010 * t ** 3
        return [((x if x > 0 else x * bi / bo) * 1., y, t * BAG - BAG + sag * math.cos(y / a * math.pi / 2) - 0.) for x, y in oval(a - inset, bo - inset, p, n)]
    base = ring(0); rings.append([(x * .86, y * .955, -BAG) for x, y, _ in base]); rings.append([(x, y, -BAG + .012) for x, y, _ in base])
    for t in (.14, .34, .56, .78, .92, 1.): rings.append(ring(t))
    outer = loft(rings, 'leather_brown', cap0=True); outer.data.flip_normals(); parts.append(outer); inner = [ring(1.)] + [[(x, y, z + .0005) for x, y, z in ring(1., .0035)]] + [[(x, y, z) for x, y, z in ring(.80, .0045)], [(x * .96, y, z) for x, y, z in ring(.55, .005)]]
    lining = loft(inner, 'fabric_black', cap1=True); lining.data.flip_normals(); parts.append(lining)
    for s in (-1, 1):
        for y in (-.092, .092): x = .0265 if s > 0 else -.0185; parts.append(K.box((.0040, .030, .060), (s * abs(x) + s * .0030, y, -.040), 'leather_brown', bev=.0012)); parts.append(K.cyl(.0042, .0026, (s * abs(x) + s * .0050 + (0 if s > 0 else -.0026), y, -.052), 'brass', 8, rot=(0, 90, 0)))
    parts.append(K.box((.0030, .040, .014), (.0335, 0, -.060), 'brass', bev=.0008)); return parts


def tote_loose():
    """The shopper's handles when nobody wears it: standing in an arc, flopped a little outwards."""
    out = []
    for s in (-1, 1): x = .0295 if s > 0 else -.0215; out.append(K.sweep([(-.002, -.006), (.002, -.006), (.002, .006), (-.002, .006)], [(x, -.092, -.030), (x + s * .012, -.088, .075), (x + s * .045, -.050, .190), (x + s * .060, 0, .225), (x + s * .045, .050, .190), (x + s * .012, .088, .075), (x, .092, -.030)], 'leather_brown', corner=.05, cseg=2))
    return out


PACK_LOW, PACK_TOP = -.22, .235
def backpack():
    """Laptop backpack. Origin: middle of the panel that lies on the back, 22 cm above the bottom; the pack extends towards +y."""
    parts = []; body = soft_box(.292, .150, .455, 8, 4, 11, top=.93, power=4.5)
    for v in body.data.vertices: t = v.co.z / .455; v.co.y = (v.co.y + .075) * (1.08 - .34 * t ** 2.4); v.co.y += .018 * math.sin(t * math.pi) if v.co.y > .05 else 0
    K.bend_noise(body, .010, 7, 1); K.uv_box(body); spread(body); parts.append(body); pocket = soft_box(.236, .062, .235, 6, 2, 6, power=4.5); K.bend_noise(pocket, .008, 9, 2); K.uv_box(pocket); spread(pocket); K.xform(pocket, (0, .163, .028)); parts.append(pocket)
    for s in (-1, 1): side = soft_box(.030, .100, .170, 1, 3, 4, power=4); K.bend_noise(side, .006, 10, 4); K.xform(side, (s * .142, .078, .020)); parts.append(side)
    arch = [(-.137, .060, .05), (-.137, .075, .28), (-.112, .078, .415), (0, .075, .462), (.112, .078, .415), (.137, .075, .28), (.137, .060, .05)]; parts.append(K.tube(arch, .0034, 'fabric_black', 5, corner=.05, cseg=3))
    parts.append(K.tube([(-.106, .186, .205), (-.090, .192, .240), (0, .198, .254), (.090, .192, .240), (.106, .186, .205)], .0032, 'fabric_black', 5, corner=.02, cseg=2)); parts.append(K.sweep(K.rrect(.004, .026, .0015, 1), [(-.045, .018, .445), (-.030, .012, .486), (.030, .012, .486), (.045, .018, .445)], 'fabric_black', corner=.02, cseg=2))
    parts.append(K.box((.009, .003, .030), (.088, .2000, .222), 'alu', bev=.0008)); parts.append(K.box((.056, .0035, .034), (0, .2035, .140), 'leather_tan', bev=.0012)); [K.xform(p, (0, 0, PACK_LOW)) for p in parts]; return parts


def phone():
    """Origin: centre of the body; the screen faces -y, the top is +z."""
    slab = K.extrude(K.rrect(.0715, .1465, .0105, 3), .0074, 'paint_dark', rot=(90, 0, 0), loc=(0, .0037, 0)); K.bevel(slab, .0018, 1, angle=40); R = K.rrect(.0668, .1418, .0085, 3)
    glass = K.from_data([(x, -.00385, z) for x, z in R], [list(range(len(R)))], 'decal_emit', [[(x / .0668 + .5, z / .1418 + .5) for x, z in R]], 'screen', smooth=False)
    if glass.data.polygons[0].normal.y > 0: glass.data.flip_normals()
    parts = [slab, glass, K.box((.026, .0020, .028), (.0185, .0045, .053), 'screen_black')]; return parts


def cup():
    """Paper cup with lid and sleeve, 12 oz. Origin: centre of the sleeve."""
    parts = [K.lathe([(0, .004), (.0275, .004), (.0285, 0), (.0418, .108)], 'ceramic_white', 18), K.lathe([(.0330, .030), (.0341, .031), (.0398, .083), (.0390, .0845)], 'cardboard', 18), K.lathe([(.0436, .1065), (.0447, .1085), (.0444, .1125), (.0415, .1140), (.0398, .1210), (.0372, .1215), (.0355, .1185), (0, .1180)], 'plastic_white', 18)]
    [K.xform(p, (0, 0, -.057)) for p in parts]; return parts


def newspaper():
    """Tabloid folded once more, as people hold it in a queue: 29 x 38 cm, a few loose pages. Origin: centre; the front page faces -y, the top is +z."""
    n, m = 8, 4; W, H = .285, .375; parts = []; bend = lambda x: .022 * math.cos(x * 7.5) - .022
    def sheet(off, sc, mat, back=False, ph=0.):
        V = []; F = []; U = []
        for j in range(m + 1):
            for i in range(n + 1): x, z = (i / n - .5) * W * sc, (j / m - .5) * H * sc; V.append((x, bend(x) + .004 * math.sin(z * 11 + ph) * (x / W + .5) + off * (.55 + .9 * i / n), z))
        for j in range(m):
            for i in range(n): a = j * (n + 1) + i; q = [a, a + 1, a + n + 2, a + n + 1]; F.append(q[::-1] if back else q); U.append([(((k % (n + 1)) / n) * (-1 if back else 1) + (1 if back else 0), (k // (n + 1)) / m) for k in F[-1]])
        return K.from_data(V, F, mat, U, 'sheet')
    parts += [sheet(-.0040, 1., 'decal'), sheet(.0040, 1., 'decal', True, .6), sheet(-.0004, .985, 'paper', False, .9), sheet(.0004, .985, 'paper', True, .9)]
    parts.append(K.tube([(-.1425, bend(.1425), -.187), (-.1425, bend(.1425), .187)], .0026, 'paper', 5, caps=False)); return parts


BUILDERS = dict(suitcase=suitcase, briefcase=briefcase, tote=tote, tote_loose=tote_loose, backpack=backpack, phone=phone, cup=cup, newspaper=newspaper)


# ================================================================================================ arm poses for carrying
def arm_pose(sex, A, hold, world, wrist, x, z, pole, fingers, curl=1.):
    """Left-arm pose by two-bone IK in the average standing pose. x: where the fingers point, z: where the little finger is;
    `pole`: a point the elbow leans towards. -> [19,4] parent-relative quaternions"""
    G = world['idle', sex][:1].copy(); off = HC.offsets(A['rest']); a = G[0, B['armL'], :3, 3]; t = np.array(wrist, float); l1, l2 = np.linalg.norm(off[B['foreL']]), np.linalg.norm(off[B['handL']])
    e, t = HC.two_bone(a, l1, l2, t, np.array(pole, float)); rest = A['rest']
    def aim(u, hinge):                                       # these bones bend about their own -z axis; x runs along them
        X = u / np.linalg.norm(u); Z = X * (hinge @ X) - hinge; Z /= np.linalg.norm(Z); return np.stack([X, np.cross(Z, X), Z], 1)
    side = np.cross(e - a, t - e); side /= np.linalg.norm(side) + 1e-9
    G[0, B['armL'], :3, :3] = aim(e - a, side); G[0, B['foreL'], :3, 3] = e; F = aim(t - e, side); X = np.array(x, float); X /= np.linalg.norm(X); Z = np.array(z, float); Z -= X * (Z @ X); Z /= np.linalg.norm(Z)
    G[0, B['handL'], :3, 3] = t; G[0, B['handL'], :3, :3] = np.stack([X, np.cross(Z, X), Z], 1)
    # part of the hand's roll belongs in the forearm, as it does in a real one, or the sleeve would wring at the wrist
    def roll(F, z): v = F.T @ z; return math.atan2(v[1], v[2])
    c = .45 * ((roll(F, Z) - roll(rest[B['foreL'], :3, :3], rest[B['handL'], :3, 2]) + math.pi) % (2 * math.pi) - math.pi); G[0, B['foreL'], :3, :3] = F @ np.array([[1, 0, 0], [0, math.cos(c), math.sin(c)], [0, -math.sin(c), math.cos(c)]])
    P = G[0].copy(); L = np.linalg.inv(P[[HS.PARENT[B['armL']], B['armL'], B['foreL']]]) @ P[[B['armL'], B['foreL'], B['handL']]]; q = hold[fingers][sex].copy(); q[1:4] = HS.quat(L[:, :3, :3]); q[0] = HS.quat(np.linalg.inv(P[B['spine2']])[:3, :3] @ P[B['clavL'], :3, :3])
    if curl != 1.: r = HS.quat(HS.local(rest)[[B[f'fL{f}{j}'] for f in range(5) for j in range(3)], :3, :3]); q[4:] = HC.qlerp(r, q[4:], curl)
    return q


GRIP = np.array([.085, .030, 0.])                            # centre of a closed fist in the hand bone's frame
def _stand(sex, A, hold, world):
    """Hand resting on the handle of an upright suitcase, elbow behind the body."""
    s = world['idle', sex][0, B['armL'], :3, 3]; x = .34 if sex == 'm' else .32; return arm_pose(sex, A, hold, world, (x, .992 + .030, .105 - .085), (-.10, -.12, 1), (1, 0, .1), s + [.16, -.30, -.80], 'pull', .8)
STRAP = .185                                                 # how far below the shoulder joint people hold a strap
def _strap(sex, A, hold, world):
    """Fist around the strap of a shoulder bag."""
    s = world['idle', sex][0, B['armL'], :3, 3]; return arm_pose(sex, A, hold, world, s + [.105, -STRAP, .105], (-1, .22, -.18), (-.10, -1, .12), s + [.32, -.62, -.52], 'carry')
def _drape(sex, A, hold, world):
    """Forearm level in front of the body, the hand relaxed; what a waiter does, or somebody with a coat."""
    s = world['idle', sex][0, B['armL'], :3, 3]; k = 1 if sex == 'm' else .885; return arm_pose(sex, A, hold, world, s + np.array([.030, -.262, .385]) * k, (-.30, .04, .95), (.15, -1, 0), s + [.10, -.6, -.35], 'cup', .75)
EXTRA_HOLDS = dict(stand=(.05, _stand), strap=(.10, _strap), drape=(.10, _drape))


def posed(A, sex, hold, world, name=None, clip='idle'):
    """World matrices of the first idle frame with a left-arm hold on top."""
    G = world[clip, sex][0].copy()
    if name:
        L = HS.local(G)
        for k, b in enumerate(HC.arm_bones('L')): L[b, :3, :3] = HS.mat(hold[name][sex][k])
        off = HC.offsets(A['rest']); L[B['clavL'], :3, 3] = off[B['clavL']]; G = HC.solve(L[None], off)[0]
    G[..., 1, 3] += 0; return G


# ================================================================================================ the coat
class Cloth:
    """Rectangular sheets as position-based dynamics: stretch, shear and bending constraints, solved in independent sets."""
    def __init__(self): self.x = np.zeros((0, 3)); self.sets = []; self.sheets = []
    def sheet(self, w, h, nu, nv, start, bend=(.35, .35)):
        """start(u, v) -> initial point for u in 0..w, v in 0..h. -> index grid [nv+1, nu+1]"""
        u, v = np.meshgrid(np.linspace(0, w, nu + 1), np.linspace(0, h, nv + 1)); g = np.arange(u.size).reshape(u.shape) + len(self.x); self.x = np.r_[self.x, start(u.ravel(), v.ravel())]; du, dv = w / nu, h / nv; self.sheets.append(g)
        def link(a, b, rest, k, parity): a, b, q = a.ravel(), b.ravel(), np.broadcast_to(parity, a.shape).ravel(); [self.sets.append((a[q == c], b[q == c], rest, k)) for c in np.unique(q)]
        i, j = np.meshgrid(np.arange(nu + 1), np.arange(nv + 1)); link(g[:, :-1], g[:, 1:], du, 1., i[:, :-1] % 2); link(g[:-1], g[1:], dv, 1., j[:-1] % 2); d = math.hypot(du, dv); link(g[:-1, :-1], g[1:, 1:], d, .5, j[:-1, :-1] % 2); link(g[:-1, 1:], g[1:, :-1], d, .5, j[:-1, 1:] % 2)
        link(g[:, :-2], g[:, 2:], 2 * du, bend[0], i[:, :-2] % 4 // 2); link(g[:-2], g[2:], 2 * dv, bend[1], j[:-2] % 4 // 2); link(g[:-4], g[4:], 4 * dv, bend[1] * .5, j[:-4] % 8 // 4); return g
    def run(self, steps, collide, dt=1 / 60, sub=14):
        v = np.zeros_like(self.x)
        for s in range(steps):
            v[:, 1] -= 9.81 * dt; v *= .965; old = self.x.copy(); x = self.x = old + v * dt
            for it in range(sub):
                for a, b, rest, k in self.sets: d = x[b] - x[a]; l = np.linalg.norm(d, axis=1, keepdims=True); d *= (.5 * k * (1 - rest / np.maximum(l, 1e-9))); x[a] += d; x[b] -= d
                if it % 5 == 4: collide(x, old, s)
            collide(x, old, s); v = (x - old) / dt


def coat(sim_body, elbow, wrist, log=print):
    """A heavy wool overcoat, folded lengthwise and hung over a forearm: a slab of cloth, its lining, buttons and one loose sleeve.
    sim_body: (P, I) of the posed wearer in model space. -> kit parts in model space (Blender axes)"""
    P, I = sim_body; E, W = np.asarray(elbow, float), np.asarray(wrist, float); X = (W - E) / np.linalg.norm(W - E); Y = np.array([0, 1., 0]) - X * X[1]; Y /= np.linalg.norm(Y); Z = np.cross(X, Y); mid = E + (W - E) * .66; used = P[np.unique(I)]
    t = (used - E) @ X; r = np.linalg.norm(used - E - t[:, None] * X, axis=1); near = (t > .08) & (t < np.linalg.norm(W - E) - .04) & (r < .085); R = float(np.percentile(r[near], 96)) + .002; out = P[I].mean(1); arm = (((out - E) @ X) > .0) & (np.linalg.norm(out - E - ((out - E) @ X)[:, None] * X, axis=1) < .085); tree = HM._bvh(P, I[~arm])      # sleeve radius; the rest of the body
    w, h, over = .40, .94, .49; ra = R + .003; c = Cloth(); rng = np.random.default_rng(5)
    def hang(u, v, lift, squeeze, skew=0., wave=0.):         # wrapped over the arm like a sheet over a rail, gathered along it so that it falls in folds
        s = v - over + skew * (u - .17); q = ra + lift + wave * np.sin(u / w * 2 * math.pi * 2.2 + .8 + np.sign(s) * .9 + 1.5 * np.sin(u * 14)) * np.clip((np.abs(s) - .10) / .16, 0, 1); a = np.clip(s / q, -math.pi / 2, math.pi / 2); drop = np.maximum(np.abs(s) - q * math.pi / 2, 0); side = np.sin(a) * q; up = np.cos(a) * q - drop; return mid + np.outer((u - w / 2) * squeeze, X) + np.outer(up, Y) + np.outer(-side, Z) + rng.normal(0, .0012, (len(u), 3))
    g = c.sheet(w, h, 22, 46, lambda u, v: hang(u, v, 0, .76, .16, .022), bend=(.06, .30)); sl = c.sheet(.145, .56, 6, 26, lambda u, v: hang(u * (1 - .16 * v / .56) + .105 + .10 * v, v + over - .20, .016, .80, .16, .006), bend=(.5, .35)); n0 = g.size
    def collide(x, old, step):
        d = x - E; along = d @ X; rad = d - along[:, None] * X; l = np.linalg.norm(rad, axis=1); need = np.where(np.arange(len(x)) < n0, ra, ra + .012); hit = (l < need) & (along > -.02) & (along < .42); x[hit] += (rad[hit] / l[hit, None]) * (need[hit] - l[hit])[:, None]; top = hit & ((rad @ Y) > .2 * R); x[top] = x[top] + (old[top] - x[top]) * .85                                                            # wool does not slide on wool
        from scipy.spatial import cKDTree
        for k in range(len(x)):
            if (x[k, 0] < .26) and k % 2 == step % 2 or step % 5 == 0:
                q, n, _, dist = tree.find_nearest(Vector(x[k].tolist()), .06)
                if q is not None: s = (x[k] - q) @ np.array(n); m = .013; x[k] += np.array(n) * (m - s) if s < m else 0
        G = x[:n0].reshape(g.shape + (3,)); nu = np.gradient(G, axis=1); nv = np.gradient(G, axis=0); N = np.cross(nu, nv).reshape(-1, 3); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; N *= np.sign(np.sum(N.reshape(g.shape + (3,))[g.shape[0] // 2] @ Y)) or 1; _, i = cKDTree(x[:n0]).query(x[n0:]); s = np.sum((x[n0:] - x[i]) * N[i], 1); push = np.clip(.0115 - s, 0, .02)[:, None] * N[i]; x[n0:] += push
    c.run(150, collide); x = c.x; log(f'coat: sleeve radius {R:.3f}, hangs from {x[:, 1].max():.2f} to {x[:, 1].min():.2f} m')
    def slab(grid, w_, h_, mat, du):
        nv, nu = grid.shape[0] - 1, grid.shape[1] - 1; Yb = [(p[0], -p[2], p[1]) for p in x[grid.ravel()]]; q = [[j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i] for j in range(nv) for i in range(nu)]; o = K.from_data(Yb, q, mat, [[(du + (k % (nu + 1)) / nu * w_, (k // (nu + 1)) / nv * h_) for k in f] for f in q], 'slab', sharp=80); ctr = mid[[0, 2, 1]] * [1, -1, 1]
        if sum(p.normal.dot(p.center - Vector(ctr)) * p.area for p in o.data.polygons) < 0: o.data.flip_normals()
        return o
    a = slab(g, w, h, 'fabric_tan', 0); lin = K.copy(a); me = a.data; me.update(); parts = []
    for v in (7, 13, 19):                                    # buttons near one edge of the outer half
        i = (len(g) - 1 - v) * g.shape[1] + 1; p, n = me.vertices[i].co, me.vertices[i].normal; parts.append(K.lathe([(0, 0), (.0115, 0), (.0118, .0032), (.0088, .0040), (0, .0030)], 'rubber_black', 9, loc=tuple(p + n * .0080), rot=tuple(math.degrees(k) for k in n.to_track_quat('Z', 'Y').to_euler())))
    K.solidify(a, .0085, offset=1); K.bevel(a, .0030, 1, angle=55); K.shade(a, 75); K.set_mat(lin, 'velvet_blue'); lin.data.flip_normals(); [setattr(v, 'co', v.co + v.normal * .0015) for v in lin.data.vertices]; s = slab(sl, .145, .56, 'fabric_tan', .46); K.solidify(s, .0110, offset=1); K.bevel(s, .0044, 1, angle=55); K.shade(s, 75); return [a, lin, s] + parts


# ================================================================================================ meshes -> arrays
NAME_OF = {d['id']: n for n, d in MT.TABLE.items()}
def gather(parts):
    """Join kit objects -> dict of arrays in three.js axes; M holds kit material names."""
    o = K.join(parts); P, N, UV, M, I = K.extract(o); K.delete(o); return dict(P=K.to_three(P).astype(np.float64), N=K.to_three(N).astype(np.float64), UV=UV.astype(np.float64), M=np.array([NAME_OF[i] for i in M]), I=I.reshape(-1, 3).astype(np.int64))


def levels_of(m, targets):
    """Three nested levels of detail; buckles and buttons vanish first."""
    P, I = m['P'], m['I']; g = np.unique(np.round(P * 20000).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1); par = np.arange(g.max() + 1)
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for t in g[I].tolist(): a, b, c = map(find, t); par[b] = a; par[find(c)] = a
    root = np.array([find(a) for a in range(len(par))])[g[I[:, 0]]]; size = {r: np.linalg.norm(np.ptp(P[I[root == r]].reshape(-1, 3), axis=0)) for r in np.unique(root)}; size = np.array([size[r] for r in root]); S = HM.Simplifier(P[None], m['N'], I, g, np.ones(len(I)), seam=.3); out = []; whole = np.linalg.norm(np.ptp(P, axis=0))
    for k, n in enumerate(targets):
        if k: S.drop(size < whole * (.05, .16)[k - 1])
        out.append(S.run(n)[0])
    return out


# ================================================================================================ paint
def rnd(ix, iy, seed):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + seed * 1442695041) & 0xffffffff; h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; return ((h ^ (h >> 16)) & 0xffff).astype(np.float32) / 65535
def noise(x, y, seed=0):
    ix, iy = np.floor(x), np.floor(y); fx, fy = x - ix, y - iy; fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy); a = rnd(ix, iy, seed) * (1 - fx) + rnd(ix + 1, iy, seed) * fx; b = rnd(ix, iy + 1, seed) * (1 - fx) + rnd(ix + 1, iy + 1, seed) * fx; return a * (1 - fy) + b * fy
def fbm(x, y, n=4, seed=0): return sum(noise(x * 2 ** k, y * 2 ** k, seed + k) * .5 ** k for k in range(n)) / sum(.5 ** k for k in range(n))
def cells(x, y, seed=0):
    """Distance to the nearest of one jittered point per unit cell: pebbles."""
    ix, iy = np.floor(x), np.floor(y); best = np.full(x.shape, 9., np.float32)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1): cx, cy = ix + dx, iy + dy; best = np.minimum(best, (cx + rnd(cx, cy, seed) - x) ** 2 + (cy + rnd(cx, cy, seed + 7) - y) ** 2)
    return np.sqrt(best)
ramp = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
grey = lambda v: np.repeat(np.asarray(v)[..., None], 3, -1)


def _font(size, serif=True, bold=True):
    for f in (('LiberationSerif-Bold' if bold else 'LiberationSerif-Regular') if serif else ('LiberationSans-Bold' if bold else 'LiberationSans-Regular'),):
        return ImageFont.truetype(f'/usr/share/fonts/truetype/liberation/{f}.ttf', size)


def front_page():
    """The paper they are all reading. It has been the same issue for a while."""
    W, H = 760, 1000; im = Image.new('L', (W, H), 214); d = ImageDraw.Draw(im); r = random.Random(12); ink = 34
    def center(y, s, f): w = d.textlength(s, font=f); d.text(((W - w) / 2, y), s, font=f, fill=ink)
    center(22, 'The Departure', _font(104)); d.line((30, 150, W - 30, 150), fill=ink, width=4); f = _font(20, bold=False); d.text((34, 156), 'No. \u221e', font=f, fill=ink); center(156, 'TUESDAY, 3:14 A.M.', f); s = 'LATE EDITION'; d.text((W - 34 - d.textlength(s, font=f), 156), s, font=f, fill=ink); d.line((30, 186, W - 30, 186), fill=ink, width=2)
    center(198, 'ALL FLIGHTS ON TIME', _font(66)); center(276, 'Passengers asked to remain where they are', _font(30, bold=False))
    x0, y0, x1, y1 = 34, 330, 500, 640; cx, cy = 262, 470; px = im.load()                                                           # photograph: a concourse, one person, very far away
    for y in range(y0, y1):
        for x in range(x0, x1):
            u, v = (x - cx) / 235, (y - cy) / 160; m = max(abs(u), abs(v), 1e-3); z = 1 / m; g = 74 + 90 * min(1, m)
            if abs(v) >= abs(u) and v < 0: g += 95 * (abs(abs(u) / m - .45) < .10) * (z % 1. < .62)
            elif abs(v) >= abs(u): g = 96 + 70 * m + 26 * (abs(abs(u) / m - .45) < .16) - 12 * (z * 2 % 1 < .06)
            else: g = 58 + 60 * m + 34 * (z * 1.5 % 1 < .5) * (-.3 < v / m < .55)
            px[x, y] = int(np.clip(g + r.uniform(-14, 14), 12, 232))
    d.rectangle((cx - 5, cy - 4, cx + 5, cy + 24), fill=16); d.ellipse((cx - 4, cy - 13, cx + 4, cy - 4), fill=20); d.text((34, 646), 'Terminal, seen from the terminal.', font=_font(17, bold=False), fill=70)
    def column(x, y, w, h):
        while y < h:
            para = r.randint(4, 9)
            for k in range(para):
                if y >= h: return
                X = x + (14 if k == 0 else 0); end = x + w - (r.randint(20, w // 2) if k == para - 1 else 0)
                while X < end - 6: n = r.randint(6, 26); n = min(n, end - X); d.rectangle((X, y + 2, X + n, y + 7), fill=r.randint(82, 116)); X += n + 5
                y += 12
            y += 5
    d.text((520, 332), 'Lost property', font=_font(29), fill=ink); d.text((520, 364), 'finds its owner', font=_font(29), fill=ink); column(520, 404, 206, 660); d.line((30, 676, W - 30, 676), fill=ink, width=2); d.text((34, 684), 'Weather: rain, continuing', font=_font(29), fill=ink); d.text((394, 684), 'Five still missing', font=_font(29), fill=ink)
    for k in range(4): column(34 + k * 176, 726, 162, 968)
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(.6))).astype(np.float32) / 255; return HA.to_lin(np.stack([a, a * .985, a * .94], 2)).astype(np.float32)


def phone_screen():
    """A conversation that has only one side."""
    W, H = 400, 850; im = Image.new('RGB', (W, H), (236, 240, 246)); d = ImageDraw.Draw(im); f = _font(23, False, False); b = _font(24, False); d.rectangle((0, 0, W, 104), fill=(250, 251, 253)); d.text((26, 14), '3:14', font=_font(24, False), fill=(20, 22, 26)); d.text((150, 54), 'Home', font=_font(28, False), fill=(20, 22, 26)); y = 134
    for me, s in ((1, 'Just landed'), (0, 'You said that'), (1, 'Which gate?'), (0, 'You said that'), (1, 'I can see the exit'), (0, 'No'), (1, 'Just landed'), (1, 'Just landed'), (1, 'Just landed')):
        w = d.textlength(s, font=f) + 36; x = W - 22 - w if me else 22; d.rounded_rectangle((x, y, x + w, y + 50), 22, fill=(52, 128, 246) if me else (255, 255, 255)); d.text((x + 18, y + 11), s, font=f, fill=(255, 255, 255) if me else (30, 32, 36)); y += 64
    d.rounded_rectangle((22, H - 92, W - 22, H - 40), 24, fill=(255, 255, 255)); d.rectangle((44, H - 78, 46, H - 54), fill=(52, 128, 246)); d.rounded_rectangle((130, H - 18, W - 130, H - 12), 3, fill=(60, 62, 66)); a = np.asarray(im).astype(np.float32) / 255; return HA.to_lin(a).astype(np.float32)


# kit material -> (kind, fuzz, flat colour, roughness) for small parts; anything in PAINT gets its own texels instead
SWATCH = dict(plastic_black=(PLAIN, 0, (.018, .018, .020), .42), rubber_black=(PLAIN, 0, (.022, .022, .023), .72), plastic_silver=(METAL, 0, (.42, .43, .45), .38), alu=(METAL, 0, (.62, .63, .65), .30), brass=(METAL, 0, (.62, .45, .19), .30), leather_tan=(PLAIN, .05, (.24, .125, .055), .50),
              fabric_black=(PLAIN, .3, (.016, .016, .018), .86), velvet_blue=(PLAIN, .05, (.050, .022, .028), .34), paper=(PLAIN, .1, (.60, .59, .54), .85), ceramic_white=(PLAIN, 0, (.74, .74, .72), .42), plastic_white=(PLAIN, 0, (.030, .028, .027), .36), screen_black=(PLAIN, 0, (.006, .006, .007), .12), paint_dark=(PLAIN, 0, (.030, .031, .035), .26))
PROFILE = dict(strap_leather=(CLOTH, .05), strap_web=(PLAIN, .3))       # straps: one line of texels across the width
PAINTED = dict(plastic_grey=(CLOTH, 0), leather_brown=(CLOTH, .06), fabric_grey=(CLOTH, .3), fabric_tan=(CLOTH, 1.), decal=(PLAIN, .1), decal_emit=(SCREEN, 0), cardboard=(PLAIN, .15))


def paint(name, item, u, v, P, N, images):
    """-> colour (linear) [k,3], height(u, v) in metres or None, roughness [k]. Colours of CLOTH things are multiplied by the owner's tint."""
    if name == 'plastic_grey':                              # polycarbonate with vertical ribs, scuffed by many conveyor belts
        flat = ramp(-np.abs(P[:, 0]), -.152, -.146) * ramp(P[:, 1], .088, .096) * ramp(-P[:, 1], -.506, -.498) * (np.abs(N[:, 2]) > .9); h = lambda a, b: -.0021 * flat * np.exp(-(((a / .0292) % 1 - .5) / .155) ** 2)
        low = ramp(-P[:, 1], -.24, -.05); ang = .55; s1 = noise((u * math.cos(ang) + v * math.sin(ang)) * 26, (v * math.cos(ang) - u * math.sin(ang)) * 620, 3); s2 = noise((u * math.cos(-.9) + v * math.sin(-.9)) * 18, (v * math.cos(-.9) - u * math.sin(-.9)) * 560, 9); scr = ramp(s1, .90, .97) * ramp(fbm(u * 9, v * 9, 2, 5), .48, .66) + ramp(s2, .91, .98) * ramp(fbm(u * 8, v * 8, 2, 15), .5, .68); m = fbm(u * 14, v * 14, 4, 2)
        c = .92 - .10 * m - .16 * low * fbm(u * 30, v * 30, 3, 8) + .35 * scr * (1 - .4 * low); return grey(c), h, .33 + .16 * m + .25 * np.clip(scr, 0, 1) + .12 * low
    if name == 'leather_brown':
        m = fbm(u * 11, v * 11, 4, 1); f = cells(u * 230, v * 230, 2); wrinkle = lambda a, b: ramp(1 - np.abs(2 * fbm(a * 24 + 2 * fbm(a * 9, b * 9, 2, 40), b * 11, 3, 33) - 1), .90, 1.) * ramp(fbm(a * 7, b * 7, 2, 51), .42, .66)       # thin folds, in patches
        crease = wrinkle(u, v); c = .98 - .30 * m - .16 * f - .06 * crease; st = np.zeros_like(u)
        if item.startswith('tote'):                         # hem below the rim, seams down the sides, a panel at the bottom
            y = P[:, 1]; d1 = np.abs(y + .014); d2 = np.abs(y + .232); side = np.abs(np.abs(P[:, 2]) - (.150 + .03 * (1 + y / BAG)) * .93); on = lambda d, along: np.exp(-(d / .0011) ** 2) * ((along / .0062) % 1 < .66); st = np.maximum(on(d1, P[:, 2]), on(d2, P[:, 2])); c = c - .20 * np.exp(-(np.abs(y + .236) / .0022) ** 2) - .35 * np.exp(-(side / .0025) ** 2) * (y < -.02); c = c - .20 * ramp(-y, .25, .30)
        elif item == 'briefcase':                            # stitched all around, darker where hands and floors go
            a, b = .200 - np.abs(P[:, 2]), .1425 - np.abs(P[:, 1] + .2155); d = np.minimum(a, b); st = np.exp(-((d - .0105) / .0011) ** 2) * ((np.where(a < b, P[:, 1], P[:, 2]) / .0062) % 1 < .66) * (np.abs(N[:, 0]) > .8); c = c - .20 * ramp(-d, -.03, 0) * (np.abs(N[:, 0]) > .8)
        h = lambda a, b: -.00030 * cells(a * 230, b * 230, 2) - .00055 * wrinkle(a, b); c = c + .45 * st; return grey(np.clip(c, .08, 1.3)), h, np.clip(.44 + .14 * m + .10 * crease - .05 * f, .3, .8)
    if name == 'fabric_grey':                               # melange nylon, creased where it has been thrown into lockers
        g = rnd(np.floor(u * 900), np.floor(v * 900), 3) * .5 + rnd(np.floor(u * 520), np.floor(v * 520), 5) * .5; m = fbm(u * 10, v * 10, 3, 6); c = .70 + .42 * g - .20 * m - .18 * ramp(-P[:, 1], .10, .22); zipline = np.zeros_like(u); h = lambda a, b: .0042 * fbm(a * 17, b * 11, 3, 21) + .00016 * rnd(np.floor(a * 620), np.floor(b * 620), 9); return grey(c), h, .80 + .08 * g
    if name == 'fabric_tan':                                # overcoat wool: twill, flecks, a pressed edge along the hems
        g = fbm(u * 420, v * 420, 2, 4); tw = np.sin((u + v) * 2 * math.pi / .0052) * .5 + .5; m = fbm(u * 13, v * 13, 3, 8); a = u < .43; e = np.minimum(np.minimum(np.minimum(np.where(a, u, u - .46), np.where(a, .40 - u, .605 - u)), v), np.where(a, .94 - v, .56 - v)); hem = np.exp(-((e - .010) / .0022) ** 2); c = .62 + .46 * g + .07 * tw - .12 * m - .22 * hem
        return grey(c), lambda a, b: .00055 * fbm(a * 380, b * 380, 2, 4) - .0008 * np.exp(-((e - .010) / .003) ** 2) + .0012 * fbm(a * 24, b * 24, 2, 11), .90 + 0 * u
    if name in ('decal', 'decal_emit'):
        im = images[name]; h_, w_ = im.shape[:2]; s = HA.sample([im], np.clip(u, 0, 1) * w_, (1 - np.clip(v, 0, 1)) * h_, np.ones(len(u)))
        if name == 'decal': return s * grey(.90 + .16 * fbm(u * 6, v * 8, 3, 2)), lambda a, b: .0009 * fbm(a * 5, b * 7, 3, 12) / 1, .82 + 0 * u
        return s, None, .08 + 0 * u
    if name == 'cardboard':
        g = fbm(u * 300, v * 300, 2, 6); L = 2 * math.pi * .0398; x = (u % (L / 2)) - L / 4; y = v - .027; r_ = .0085; q = np.minimum(np.abs(np.hypot(x - r_, y) - r_ * .82), np.abs(np.hypot(x + r_, y) - r_ * .82)); logo = ramp(-q, -.0019, -.0010)
        c = np.array([.40, .265, .15]) * (.82 + .36 * g)[:, None]; c = c * (1 - .86 * logo)[:, None]; return c.astype(np.float32), lambda a, b: .00035 * np.cos(a * 2 * math.pi / .0052), .86 - .2 * logo
    raise KeyError(name)


def paint_profile(name, x):
    """Strap seen across: x 0..1."""
    e = np.minimum(x, 1 - x); stitch = np.exp(-((e - .17) / .035) ** 2)
    if name == 'strap_leather': return grey(.88 - .35 * np.exp(-(e / .06) ** 2) + .22 * stitch), np.where(x < .5, -1, 1) * np.exp(-(e / .10) ** 2) * .5, .5 + 0 * x
    return grey(.018 + .012 * stitch), np.where(x < .5, -1, 1) * np.exp(-(e / .12) ** 2) * .6, .84 + 0 * x


class Atlas:
    """Collects everything that wants texels, packs it, paints it."""
    UNIT = 4000.                                             # source units per metre for the packer
    def __init__(self): self.jobs = []; self.small = {}
    def add(self, item, m):
        """Register an item's painted triangles; every other material becomes a swatch. -> nothing yet; call uv() after pack()."""
        mats = m['M'][m['I'][:, 0]]; src = np.unique(np.round(m['P'] * 20000).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)
        for name in np.unique(mats):
            s = np.nonzero(mats == name)[0]
            if name not in PAINTED: self.small.setdefault(name, None); continue
            I = m['I'][s]; uv = m['UV'].copy(); used = np.unique(I); size = np.array([1., 1.])
            if name == 'decal': size = np.array([.285, .375])
            if name == 'decal_emit': size = np.array([.0668, .1418])
            lo = uv[used].min(0); span = np.ptp(uv[used], axis=0).max() * 1.001; ch = HA.islands(src, (uv - lo) / span, np.zeros(len(uv), int), I)
            for c in np.unique(ch): t = s[ch == c]; q = np.stack([uv[m['I'][t]][..., 0] * size[0], -uv[m['I'][t]][..., 1] * size[1]], -1) * self.UNIT; self.jobs.append(dict(item=item, name=name, m=m, t=t, q=q, size=size, chart=HA.Chart(q.reshape(-1, 2), DENSITY[item] * 520 / self.UNIT)))
    def pack(self, log):
        for name in list(self.small) + list(PROFILE):
            w, h = (30, 8) if name in PROFILE else (12, 12); q = np.array([[[0, 0], [w, 0], [w, h]], [[0, 0], [w, h], [0, h]]], float); self.jobs.append(dict(item=None, name=name, t=None, q=q, chart=HA.Chart(q.reshape(-1, 2), 1.)))
        self.g = HA.pack([j['chart'] for j in self.jobs], [j['q'] for j in self.jobs], PX, gutter=2., log=log)
    def place(self, item, m):
        """Atlas coordinates (0..1, v up) for every vertex, plus (kind, fuzz)."""
        xy = np.zeros((len(m['P']), 2)); look = np.zeros((len(m['P']), 2))
        for j in self.jobs:
            if j['item'] == item and j['m'] is m: xy[m['I'][j['t']]] = j['chart'].place(j['q'])
            if j['item'] is None and j['name'] in SWATCH: v = m['M'] == j['name']; xy[v] = j['chart'].place(np.array([6., 6.]))
        for name in np.unique(m['M']): look[m['M'] == name] = (PAINTED.get(name) or SWATCH[name][:2])
        return np.stack([xy[:, 0], PX - xy[:, 1]], 1) / PX, look
    def strap(self, name, x, y):
        """Atlas coordinates across (0..1) and along (0..1, tiny) a strap."""
        c = next(j for j in self.jobs if j['name'] == name)['chart']; xy = c.place(np.stack([1.5 + 27 * np.asarray(x), 2.5 + 3 * np.asarray(y)], -1)); return np.stack([xy[..., 0], PX - xy[..., 1]], -1) / PX
    def render(self, dump=None):
        n = PX * SS; hit = np.zeros((n, n), bool); col = np.zeros((n, n, 3), np.float32); nrm = np.zeros((n, n, 3), np.float32); nrm[..., 2] = 1; rough = np.full((n, n), .6, np.float32); images = dict(decal=front_page(), decal_emit=phone_screen())
        for j in self.jobs:
            ch = j['chart']; XY = ch.place(j['q']) * SS; rows, cols, tri, bar = [], [], [], []
            def put(t, r, k, b): rows.append(r); cols.append(k); tri.append(np.full(len(r), t)); bar.append(b)
            HA.raster(XY, (n, n), put); r, k, t, b = np.concatenate(rows), np.concatenate(cols), np.concatenate(tri), np.concatenate(bar); q = np.einsum('ki,kij->kj', b, j['q'][t]); hit[r, k] = True
            if j['item'] is None:
                if j['name'] in PROFILE: c, nx, ro = paint_profile(j['name'], np.clip((q[:, 0] - 1.5) / 27, 0, 1)); nx, ny = ch.turn_normal(nx, nx * 0)
                else: _, _, c, ro = SWATCH[j['name']]; c = np.array(c) * (.94 + .12 * rnd(r, k, 1))[:, None]; nx = ny = np.zeros(len(r)); ro = np.full(len(r), ro)
            else:
                m = j['m']; I = m['I'][j['t']]; u, v = q[:, 0] / self.UNIT / j['size'][0], -q[:, 1] / self.UNIT / j['size'][1]; P = np.einsum('ki,kij->kj', b, m['P'][I[t]]); N = np.einsum('ki,kij->kj', b, m['N'][I[t]]); c, h, ro = paint(j['name'], j['item'], u, v, P, N, images); nx = ny = np.zeros(len(u))
                if h: e = np.array([.0007, .0007]) / j['size']; nx = -(h(u + e[0], v) - h(u - e[0], v)) / .0014; ny = -(h(u, v + e[1]) - h(u, v - e[1])) / .0014
                nx, ny = ch.turn_normal(nx, ny)
            col[r, k] = np.clip(c, 0, 1); l = np.sqrt(1 + nx * nx + ny * ny); nrm[r, k] = np.stack([nx / l, ny / l, 1 / l], 1); rough[r, k] = ro
        down = lambda a: a.reshape(PX, SS, PX, SS, -1).sum((1, 3)); w = down(hit[..., None].astype(np.float32))[..., 0]; W = np.maximum(w, 1e-6)[..., None]; f = lambda a: HA.fill(down(a * hit[..., None]) / W, w / SS ** 2)
        col = f(col); N = f(nrm); N /= np.linalg.norm(N, axis=2, keepdims=True); ro = f(rough[..., None])[..., 0]; u8 = lambda x: np.round(np.clip(x, 0, 1) * 255).astype(np.uint8); C = u8(HA.to_srgb(col)); M = u8(np.dstack([N[..., 0] * .5 + .5, N[..., 1] * .5 + .5, ro]))
        if dump: Image.fromarray(C).save(f'{dump}/gear_color.png'); Image.fromarray(M).save(f'{dump}/gear_normal.png')
        return HA.webp(C, Q_COLOR), HA.webp(M, Q_NORMAL)


# ================================================================================================ straps, fitted to one wearer
class Wearer:
    """One person in a given pose, ready to have things hung on them."""
    TRUNK = ('pelvis', 'spine', 'spine1', 'spine2', 'neck', 'clavL', 'clavR'); ARMS = TRUNK + ('armL', 'armR')
    def __init__(self, A, G):
        self.A, self.G = A, G; self.S = G @ HS.inv(A['rest']); self.P, self.N = HS.skin(A, G); self.P[:, 1] -= self.P[:, 1].min(); self.dy = -(HS.skin(A, G)[0][:, 1].min())
        dom = A['J'][np.arange(len(A['J'])), A['W'].argmax(1)]; solid = np.isin(np.array(A['materials'])[A['M']], ('body',)); self.trees = {}
        for name, bones in (('trunk', self.TRUNK), ('arms', self.ARMS)):
            v = np.isin(dom, [B[b] for b in bones]) & solid; I = A['I'][v[A['I']].all(1)]; self.trees[name] = (HM._bvh(self.P, I), np.unique(I))
        self.trunk = self.trees['trunk'][1]
        from scipy.spatial import cKDTree
        self.kd = cKDTree(self.P[self.trunk])
    def outside(self, o, d, tree='trunk'):
        """First surface met when coming in from far away along -d towards o. -> point or None"""
        h = self.trees[tree][0].ray_cast(Vector((np.asarray(o) + np.asarray(d) * .7).tolist()), Vector((-np.asarray(d)).tolist()), .7)[0]; return None if h is None else np.array(h)
    def lift(self, p, off, tree='trunk'):
        """Push a point out of the body until it is `off` above the surface. -> point, surface normal"""
        q, n, _, dist = self.trees[tree][0].find_nearest(Vector(p.tolist())); q, n = np.array(q), np.array(n); s = (p - q) @ n
        return (q + n * off if s < off and dist < .09 else p), n
    def weights(self, pts):
        """Skin weights of the clothes under each point, evened out along the strap. -> [k,58]"""
        W = np.zeros((len(pts), len(HS.BONES))); d, i = self.kd.query(pts, k=5)
        for k in range(len(pts)):
            for v, x in zip(self.trunk[i[k]], 1 / (d[k] + .004)): np.add.at(W[k], self.A['J'][v], self.A['W'][v] * x)
        W /= W.sum(1, keepdims=True)
        for _ in range(3): Z = np.r_[W[:1], W, W[-1:]]; W = (Z[:-2] + 2 * Z[1:-1] + Z[2:]) / 4
        return W
    def bind(self, pts, W):
        """Posed positions -> bind pose, through the inverse of the blended matrices."""
        M = np.einsum('kb,bij->kij', W, self.S); q = pts - [0, self.dy, 0]; return np.einsum('kij,kj->ki', np.linalg.inv(M[:, :3, :3]), q - M[:, :3, 3]), M[:, :3, :3]


def taut(w, pts, off, free, tree='trunk', rounds=260):
    """Shorten a string that may not enter the body; `free` = which coordinates each point may move in."""
    p = pts.copy()
    for _ in range(rounds):
        q = p.copy(); q[1:-1] += ((p[:-2] + p[2:]) / 2 - p[1:-1]) * .8 * free[1:-1]
        for k in range(1, len(p) - 1): z, _ = w.lift(q[k], off, tree); q[k] = q[k] + (z - q[k])
        p = q
    return p


def resample(p, n):
    l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; s = np.linspace(0, l[-1], n); return np.stack([np.interp(s, l, p[:, k]) for k in range(3)], 1), s


def ribbon(w, path, half, thick, normals, own, to_own, atlas, profile):
    """Padded strap along `path` (posed). own: rings that hang on the item itself (joint 255) -> dict of vertex arrays + indices per LOD"""
    n = len(path); T = np.gradient(path, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); Nn = normals - T * np.sum(normals * T, 1, keepdims=True); Nn /= np.linalg.norm(Nn, axis=1, keepdims=True); S = np.cross(Nn, T); W = w.weights(path); P, N, U, J, Wt = [], [], [], [], []
    ring = [(-1, 0, (-1, .1)), (-.86, 1, (-.45, .9)), (.86, 1, (.45, .9)), (1, 0, (1, .1))]
    for k in range(n):
        if own[k]: R, t = to_own; j, x = np.array([OWN, 0, 0, 0]), np.array([255, 0, 0, 0]); M = R; f = lambda p: R @ (p - t)
        else:
            top = np.argsort(-W[k])[:4]; x = W[k][top] / W[k][top].sum(); j = top; q = np.floor(x * 255).astype(int); q[0] += 255 - q.sum(); full = np.zeros((1, len(HS.BONES))); full[0, top] = q / 255; x = q; f = None
        for a, b, (na, nb) in ring:
            p = path[k] + S[k] * a * half[k] + Nn[k] * b * thick[k]; m = S[k] * na + Nn[k] * nb; m /= np.linalg.norm(m)
            if f is not None: P.append(f(p)); N.append(M @ m)
            else: q_, M3 = w.bind(p[None], full); P.append(q_[0]); m = np.linalg.inv(M3[0]) @ m; N.append(m / np.linalg.norm(m))
            J.append(j); Wt.append(x); U.append(atlas.strap(profile, {-1: 0., -.86: .22, .86: .78, 1: 1.}[a], k % 2))
    lods = []
    for step in (1, 2, 4):
        rows = sorted(set(range(0, n, step)) | {0, n - 1} | {k for k in range(n - 1) if own[k] != own[k + 1]} | {k + 1 for k in range(n - 1) if own[k] != own[k + 1]}); I = []
        for a, b in zip(rows, rows[1:]):
            for c in range(3): I += [(a * 4 + c, a * 4 + c + 1, b * 4 + c + 1), (a * 4 + c, b * 4 + c + 1, b * 4 + c)]
        lods.append(np.array(I))
    m = dict(P=np.array(P), N=np.array(N), T=np.array(U), J=np.array(J), W=np.array(Wt)); a, b, c = m['P'][lods[0][:, 0]], m['P'][lods[0][:, 1]], m['P'][lods[0][:, 2]]; good = np.sum(np.cross(b - a, c - a) * m['N'][lods[0][:, 1]]) > 0; m['I'] = lods if good else [i[:, ::-1] for i in lods]
    kind, fuzz = PROFILE[profile]; m['m'] = np.tile([.92, 0, fuzz, 0], (len(P), 1)); m['kind'] = np.full(len(P), kind); return m


def wear_backpack(w, atlas):
    """Rest the pack on this person's back and run both straps over the shoulders and under the arms."""
    P = w.P; t = w.trunk; X = P[t]; s = X[(np.abs(np.abs(X[:, 0]) - .10) < .022) & (X[:, 2] < .06)]; ys = np.percentile(s[:, 1], 99); oy = ys - .020 - PACK_TOP; rows = np.linspace(oy - .19, oy + .20, 14)
    zb = np.array([np.min(X[(np.abs(X[:, 0]) < .115) & (np.abs(X[:, 1] - y) < .022), 2], initial=.2) for y in rows]); ok = zb < .15; dy = rows - oy; best = None
    for k in np.linspace(-.22, .22, 45):
        z0 = np.min((zb - k * dy)[ok]); gap = np.sum(((zb - k * dy - z0) * (1 + 1.5 * (dy > .05)))[ok])
        if best is None or gap < best[0]: best = (gap, k, z0)
    _, k, z0 = best; c = 1 / math.hypot(1, k); R = np.array([[1, 0, 0], [0, c, -k * c], [0, k * c, c]]); o = np.array([0, oy, z0 + .007]); place = lambda p: R @ np.array(p) + o; parts = []
    zc = np.mean([X[(np.abs(X[:, 1] - (ys - .17)) < .02), 2].min(), X[(np.abs(X[:, 1] - (ys - .17)) < .02) & (np.abs(X[:, 0]) < .13), 2].max()])
    for s in (-1, 1):
        a, b = place((s * .070, .200, -.004)), place((s * .137, -.165, -.030)); pts, free = [a], [np.zeros(3)]
        for phi in np.radians(np.arange(128, -26, -9.)): x = s * np.interp(-phi, np.radians([-90, 0, 25]), [.096, .108, .122]); h = w.outside((x, ys - .17, zc), (0, math.sin(phi), math.cos(phi))); pts.append(h if h is not None else np.array([np.nan] * 3)); free.append(np.array([0, 1., 1.]))
        y0 = pts[-1][1] if np.isfinite(pts[-1][1]) else ys - .25
        for al in np.radians(np.arange(62, 150, 11.)): y = np.interp(al, np.radians([45, 150]), [min(y0, ys - .24) - .02, b[1] + .015]); h = w.outside((0, y, zc), (s * math.sin(al), 0, math.cos(al))); pts.append(h if h is not None else np.array([np.nan] * 3)); free.append(np.array([1., .5, 1.]))
        pts.append(b); free.append(np.zeros(3)); pts, free = np.array(pts), np.array(free); bad = ~np.isfinite(pts[:, 0]); ix = np.arange(len(pts)); pts = np.stack([np.interp(ix, ix[~bad], pts[~bad, c_]) for c_ in range(3)], 1); fine, _ = resample(pts, 44); fr = np.stack([np.interp(np.linspace(0, len(pts) - 1, 44), ix, free[:, c_]) for c_ in range(3)], 1); fr[0] = fr[-1] = 0
        q = taut(w, fine, .0035, fr); q, l = resample(q, 17); Nn = np.array([w.lift(p, 0)[1] for p in q])
        for _ in range(3): Z = np.r_[Nn[:1], Nn, Nn[-1:]]; Nn = (Z[:-2] + Z[1:-1] + Z[2:]) / 3
        u = l / l[-1]; half = np.interp(u, [0, .06, .16, .52, .62, 1], [.017, .024, .029, .027, .0125, .0125]); thick = np.interp(u, [0, .08, .16, .52, .60, 1], [.005, .009, .012, .011, .0035, .003]); own = np.zeros(17, bool); own[[0, -1]] = True; parts.append(ribbon(w, q, half, thick, Nn, own, (R.T, o), atlas, 'strap_web'))
    M = np.eye(4); M[:3, :3], M[:3, 3] = R, o - [0, w.dy, 0]; fit = HS.inv(w.S[B['spine2']]) @ M; return parts, dict(m=[round(float(x), 5) for x in fit[:3].ravel()])


DROP = .415                                                  # shoulder to rim of the shopper
def over(body, a, b, across):
    """Taut string from a (front) to b (back) over the body: the upper convex hull of the slice it lies in. across(y) -> x of that slice."""
    from scipy.spatial import ConvexHull
    near = np.abs(body[:, 0] - across(body[:, 1])) < .016; p = np.r_[body[near][:, [2, 1]], [a[[2, 1]], b[[2, 1]]]]; k = len(p); h = ConvexHull(p).vertices.tolist(); i = h.index(k - 2); h = h[i:] + h[:i]; c = p[h[:h.index(k - 1) + 1]]; return np.c_[across(c[:, 1]), c[:, 1], c[:, 0]]              # counter-clockwise from the front, over the top, to the back


def wear_tote(w, atlas):
    """Hang the shopper from the left shoulder, clear of the hip."""
    P = w.P; sh = w.G[B['armL'], :3, 3] + [0, w.dy, 0]; xs = sh[0] * .74; tops = [w.outside((xs, sh[1] - .10, sh[2] + z), (0, 1, 0), 'arms') for z in np.linspace(-.05, .05, 9)]; top = max((p for p in tops if p is not None), key=lambda p: p[1]); rim = top[1] - DROP
    dom = w.A['J'][np.arange(len(P)), w.A['W'].argmax(1)]; hips = np.isin(dom, [B[b] for b in ('pelvis', 'spine', 'spine1', 'spine2', 'thighL')]) & (np.abs(P[:, 2] - top[2]) < .15) & (P[:, 1] < rim + .02) & (P[:, 1] > rim - BAG); xb = np.percentile(P[hips, 0], 99.7) + .040; o = np.array([xb, rim, top[2] + .005]); parts = []; tag = {}
    used = np.unique(np.concatenate([w.trees['trunk'][1], w.trees['arms'][1][P[w.trees['arms'][1], 1] > sh[1] - .03]])); body = P[used]; body = body[(body[:, 1] > rim + .06) & (body[:, 0] > 0)]        # the arm goes through the loop, so only the shoulder itself counts
    for s in (1, -1):
        x0 = o[0] + (.0335 if s > 0 else -.0245); a, b = np.array([x0, rim - .030, o[2] + .092]), np.array([x0, rim - .030, o[2] - .092]); peak = top[0] + s * .0085; across = lambda y: x0 + (peak - x0) * np.clip((y - rim + .03) / (top[1] - rim + .03), 0, 1) ** .8
        q, _ = resample(over(body, a, b, across), 60)
        for _ in range(4): q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4                                     # leather does not kink
        q, l = resample(q, 17); T = np.gradient(q, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); Nn = np.cross([1., 0, 0], T); Nn[:, 1] = np.abs(Nn[:, 1]); mid = np.array([0, rim, o[2]]); Nn *= np.sign(np.sum(Nn * (q - mid) * [0, 1, 1], 1, keepdims=True)); lie = np.clip((q[:, 1:2] - top[1] + .16) / .10, 0, 1)
        q = q + Nn * .0045 * lie; Nn = Nn * lie + np.array([1., 0, 0]) * (1 - lie)                          # flat on the shoulder, edge-on where it reaches the bag
        for _ in range(2): Z = np.r_[Nn[:1], Nn, Nn[-1:]]; Nn = (Z[:-2] + Z[1:-1] + Z[2:]) / 3
        own = q[:, 1] < top[1] - .20; parts.append(ribbon(w, q, np.full(17, .0062), np.full(17, .0034), Nn, own, (np.eye(3), o), atlas, 'strap_leather')); tag[s] = q
    c = HS.inv(w.S[B['clavL']]) @ np.r_[top - [0, w.dy, 0], 1]; f = tag[1][:8]; g = np.array([np.interp(sh[1] - STRAP, f[:, 1], f[:, c_]) for c_ in range(3)])
    return parts, dict(s=[round(float(x), 5) for x in c[:3]], d=[round(float(x), 5) for x in o - top], g=[round(float(x), 5) for x in g - o])


# ================================================================================================ everything -> accessories.tpk
def build(out, cast, load, skeletons, hold, world, dump='', log=print, only=None):
    """cast: ids; load(id) -> avatar; skeletons {sex: avatar}; hold, world: from humans_clips.build"""
    items = {}
    for name, fn in BUILDERS.items(): K.reset(); items[name] = gather(fn())
    A = skeletons['m']; G = posed(A, 'm', hold, world, 'drape'); thick = load('sweater'); P, _ = HS.skin(thick, G); solid = np.isin(np.array(thick['materials'])[thick['M'][thick['I'][:, 0]]], ('body',)); K.reset(); E, W = G[B['foreL'], :3, 3], G[B['handL'], :3, 3]; items['coat'] = c = gather(coat((P, thick['I'][solid]), E, W, log))
    x = (W - E) / np.linalg.norm(W - E); y = np.array([0, 1., 0]) - x * x[1]; y /= np.linalg.norm(y); F = np.stack([x, y, np.cross(x, y)], 1); c['P'] = (c['P'] - (E + W) / 2) @ F; c['N'] = c['N'] @ F
    atlas = Atlas(); [atlas.add(n, m) for n, m in items.items()]; atlas.small['leather_brown'] = None; atlas.small.pop('leather_brown'); atlas.pack(log); cw, nw = atlas.render(dump)
    V = {k: [] for k in 'PNTJWm'}; I = [[], [], []]; meta = dict(step=STEP, uv=4096, items={}, fits={}); nv = 0; dirs = HM.hemisphere(48)
    def push(m):
        nonlocal nv; r = dict(v=[nv, len(m['P'])], i=[]); nv += len(m['P'])
        for k in 'PNTJW': V[k].append(m[k])
        V['m'].append(np.c_[m['m'][:, :3] * 255, m['kind']]); 
        for l in range(3): r['i'].append([sum(len(q) for q in I[l]) * 3, len(m['I'][l]) * 3]); I[l].append(m['I'][l])
        return r
    for name, m in items.items():
        lods = levels_of(m, TRIS[name]); lv, used = HM.order(lods, len(m['P'])); T, look = atlas.place(name, m); P, N = m['P'][used], m['N'][used]; ao = HM.openness(P, N, HM._bvh(m['P'], m['I']), dirs, .16, floor=name == 'suitcase')
        J = np.tile([OWN, OWN - 1, 0, 0], (len(P), 1)); W = np.tile([255, 0, 0, 0], (len(P), 1))
        if name == 'coat': s = np.round(np.clip((-P[:, 1] - .02) / .22, 0, 1) * 255).astype(int); W[:, 0], W[:, 1] = 255 - s, s      # the lower it hangs, the more it swings
        meta['items'][name] = push(dict(P=P, N=N, T=T[used], J=J, W=W, I=lv, m=np.c_[ao, ao * 0, look[used, 1]], kind=look[used, 0])); log(f"{name:11s} tris {[len(l) for l in lv]} verts {len(P)}")
    for cid in cast:
        A = load(cid); s = A['sex']; fit = {}
        for name, fn, G in (('backpack', wear_backpack, A['rest']), ('tote', wear_tote, posed(A, s, hold, world))):      # a pack sits square on the back, so it is fitted to the symmetric bind pose
            parts, info = fn(Wearer(A, G), atlas); k = np.cumsum([0] + [len(p['P']) for p in parts]); m = {q: np.concatenate([p[q] for p in parts]) for q in ('P', 'N', 'T', 'J', 'W', 'm', 'kind')}; m['I'] = [np.concatenate([p['I'][l] + o for p, o in zip(parts, k)]) for l in range(3)]; fit[name] = dict(info, **push(m))
        meta['fits'][cid] = fit; log(f"{cid}: pack {np.round(fit['backpack']['m'], 3)[[3, 7, 11]]}, shopper {fit['tote']['d']}")
    P, N, T, J, W, m = (np.concatenate(V[k]) for k in 'PNTJWm'); p16 = np.round(P / STEP); assert np.abs(p16).max() < 32767; N = N / np.linalg.norm(N, axis=1, keepdims=True); o = N / np.abs(N).sum(1, keepdims=True); neg = o[:, 2] < 0; xy = o[:, :2].copy(); xy[neg] = (1 - np.abs(o[neg][:, 1::-1])) * np.where(o[neg][:, :2] >= 0, 1, -1)
    arr = dict(p=p16.astype(np.int16), n=np.round(xy * 127).astype(np.int8), t=np.round(np.clip(T, 0, 1) * 4096).astype(np.uint16), j=J.astype(np.uint8), w=W.astype(np.uint8), m=np.round(m).astype(np.uint8)); [arr.__setitem__(f'i{l}', np.concatenate(I[l]).astype(np.uint16)) for l in range(3)]
    path = os.path.join(out, 'accessories.tpk'); tpak.write(path, meta, arr); geo = os.path.getsize(path); arr.update(color=np.frombuffer(cw, np.uint8)[None], normal=np.frombuffer(nw, np.uint8)[None]); tpak.write(path, meta, arr); log(f'accessories.tpk: {nv} verts, geometry {geo/1024:.0f} KB colour {len(cw)/1024:.0f} KB normal {len(nw)/1024:.0f} KB = {os.path.getsize(path)/1024:.0f} KB'); return meta
