"""The Machine and the five Forbidden Crystals (lib 'hero').

An ivory-enamel vending machine from the 1980s that sells things you would only have at home. The engine takes it apart
at the end, so it is built the way the real thing is: a carcass that stays (`machine_body`), fifteen pressed-steel casing
plates that can lift off, a light box, a pane of glass and the same pane already broken. Every `machine_*` prop is
modelled in place around one origin (floor centre, front towards -Y); only the parts that repeat or move on their own
(`machine_socket`, `machine_ring_k`, `machine_coil`, `machine_item_k`, `crystal_*`) sit at their own origin and are put
in place with the tables below. Export with pipeline/export_hero.py, which adds baked light and shard/crystal data."""
import math, random, functools
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix
from mathutils.geometry import tessellate_polygon
from . import core as K, materials as MT
from .registry import prop
import hero_atlas as AT

# ------------------------------------------------------------------ metrics (Blender axes, metres)
XL, XR, YF, YB, H = -.525, .525, -.44, .44, 2.02                      # casing envelope
SEAM, DEPTH = .003, .014                                              # gap between plates, depth of their folded edge
DOOR_Y = -.3165                                                       # the seam between door and cabinet
WIN = (-.455, .213, .478, 1.728)                                      # opening in the door for the window: x0,x1,z0,z1
PANE = (-.450, .208, .483, 1.723, .036)                               # glass outline and corner radius
PANE_Y, PANE_T = -.4275, .006                                         # front face of the glass, thickness
COL = (.216, .458, .978, 1.728)                                       # fixed upper control panel
XC, INLAY_Y = .337, YF + .003                                         # control column centre line, plane of the woodgrain inlay
INLAY = (.232, .442, .994, 1.714)
DISPLAY = dict(center=(XC, INLAY_Y + .0055, 1.6185), size=(.168, .080))
SOCKET_Z = (1.4800, 1.3815, 1.2830, 1.1845, 1.0860)                   # crystal 0..4, top to bottom
SOCKET_R = .0315                                                      # corner radius of the opening inside the brass rim
FLAP = (-.356, .114, .2325, .3840); FLAP_Y = -.4215                   # delivery flap: x0,x1,z0,z1 (hinge along the top edge)
BELT = (.408, .472)                                                   # painted stripes run around the machine at this height
SHELF_Z = (1.474, 1.237, 1.000, .763, .526)                           # rows A..E: top face of the trays
COL_X = tuple(-.121 + (c - 2) * .128 for c in range(5))               # columns 1..5
COIL = dict(R=.0465, r=.0021, pitch=.084, turns=4.5, y=-.292, dz=.0510)   # front end of every coil: y, and axis height above its tray
DEAD = 2                                                              # the lamp under this tray has failed: the night-lights below it have to manage alone
LIVE = ((0, 3), (1, 1), (2, 2), (3, 3), (4, 1))                       # (row, column) of the five slots the engine can turn; item k belongs to row k
IMPACT = (-.055, 1.262)                                               # x,z where the pane breaks

def slot(row, col): return (COL_X[col], COIL['y'], SHELF_Z[row] + COIL['dz'])

# ------------------------------------------------------------------ small helpers
def _mesh(name, V, F, U=None, mats=('hero',), mi=None, smooth=True, sharp=35):
    """Mesh from lists; U per face corner; mi = material index per face."""
    o = K.from_data(V, F, mats[0], U, name, smooth, sharp)
    for m in mats[1:]: o.data.materials.append(MT.mat(m))
    if mi is not None: o.data.polygons.foreach_set('material_index', mi)
    return o
def uv_map(o, fn, pick=None):
    """Assign UVs from fn(position, face normal) to all faces, or to those for which pick(face) is true."""
    me = o.data; l = me.uv_layers.active or me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        if pick is None or pick(p):
            for li in p.loop_indices: l.data[li].uv = fn(me.vertices[me.loops[li].vertex_index].co, p.normal)
    return o
def flat(o, name, pick=None):
    """Paint with one atlas swatch. A little UV slope is kept, otherwise the shader has no tangent frame."""
    u, v = AT.swatch(name); c = lambda t: max(-5, min(5, t)) / 1024
    return uv_map(o, lambda p, n: (u + c(p.x * 9 + p.y * 7), v + c(p.z * 9 + p.y * 5)), pick)
def planar(o, region, x0, x1, z0, z1, ax='xz', pick=None, flip=False):
    """Project along an axis so that the rectangle x0..x1, z0..z1 fills an atlas region (clamped at its border)."""
    i, j = ('xyz'.index(a) for a in ax); c = lambda t: max(.004, min(.996, t))
    def fn(p, n): f = (p[i] - x0) / (x1 - x0); return AT.uv(region, c(1 - f if flip else f), c((p[j] - z0) / (z1 - z0)))
    return uv_map(o, fn, pick)
def enamel(o, seed=0, density=1000.):
    """Box-project small parts into the enamel field; larger ones are squeezed until they fit."""
    lo = [min(v.co[i] for v in o.data.vertices) for i in range(3)]; ext = [max(v.co[i] for v in o.data.vertices) - lo[i] for i in range(3)]; rnd = random.Random(seed)
    k = [min(density, 366 / max(e, 1e-4)) for e in ext]; off = [rnd.uniform(4, max(4, 372 - e * d)) for e, d in zip(ext, k)]; x, y, w, h = AT.REG['enamel']
    def fn(p, n):
        a = max(range(3), key=lambda i: abs(n[i])); i, j = ((1, 2), (0, 2), (0, 1))[a]; return ((x + off[i] + (p[i] - lo[i]) * k[i]) / 1024, 1 - (y + h - off[j] - (p[j] - lo[j]) * k[j]) / 1024)
    return uv_map(o, fn)
def bx(x0, x1, y0, y1, z0, z1, mat='steel_dark', drop='', bev=0, name='bx'):
    """Axis-aligned box from its limits, minus the faces named in `drop` (any of l r f b d u) that can never be seen."""
    P = [(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]
    F = dict(d=(0, 2, 3, 1), u=(4, 5, 7, 6), f=(0, 1, 5, 4), b=(3, 2, 6, 7), l=(2, 0, 4, 6), r=(1, 3, 7, 5))
    o = K.from_data(P, [q for k, q in F.items() if k not in drop], mat, None, name, smooth=False)
    if bev: K.bevel(o, bev, 1); K.uv_box(o)
    return o
def _signed(l): return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(l, l[1:] + l[:1])) / 2
def rr(x0, x1, y0, y1, r, seg=3): return [(x + (x0 + x1) / 2, y + (y0 + y1) / 2) for x, y in K.rrect(x1 - x0, y1 - y0, r, seg)]
def hexagon(cx, cz, r): return [(cx + r * math.cos(math.radians(60 * k)), cz + r * math.sin(math.radians(60 * k))) for k in range(6)]

# ------------------------------------------------------------------ pressed steel
def front(s, t, h): return (s, YF - h, t)
def back(s, t, h): return (-s, YB + h, t)
def left(s, t, h): return (XL - h, -s, t)
def right(s, t, h): return (XR + h, s, t)
def top(s, t, h): return (s, t, H + h)
def bent(p, heading, *segs):
    """Plan-view path of a panel folded around vertical corners: segs are lengths (straight) or (radius, degrees, steps) (left turns).
    Returns (place, total length, fold positions)."""
    pcs = []; s = 0.0; x, y = p; a = math.radians(heading); cuts = []
    for g in segs:
        n = (math.sin(a), -math.cos(a))                               # outward = right of travel
        if isinstance(g, tuple):
            R, deg, k = g; L = R * math.radians(deg); c = (x - n[0] * R, y - n[1] * R); pcs.append((s, s + L, 'a', c, a, R)); cuts += [s + L * i / k for i in range(k + 1)]
            a += math.radians(deg); n = (math.sin(a), -math.cos(a)); x, y = c[0] + n[0] * R, c[1] + n[1] * R; s += L
        else: pcs.append((s, s + g, 'l', (x, y), a, 0)); x += math.cos(a) * g; y += math.sin(a) * g; s += g
    def place(u, t, h):
        q = next((q for q in pcs if u <= q[1] + 1e-9), pcs[-1]); _, _, k, c, a0, R = q; d = u - q[0]
        if k == 'l': n = (math.sin(a0), -math.cos(a0)); return (c[0] + math.cos(a0) * d + n[0] * h, c[1] + math.sin(a0) * d + n[1] * h, t)
        b = a0 + d / R; n = (math.sin(b), -math.cos(b)); return (c[0] + n[0] * (R + h), c[1] + n[1] * (R + h), t)
    return place, s, [c for c in cuts if 1e-6 < c < s - 1e-6]

CW, CH = .372, .396                                                   # one mirrored tile of the enamel field, metres
def _tri(q): k = math.floor(q); f = q - k; return 1 - f if k & 1 else f
def sheet(loops, place, depth=DEPTH, bev=.0035, seg=2, rim=.008, mat='hero', behind='steel_dark', folds=(), seed=0, trim=1, belt=False, name='sheet'):
    """A pressed panel. loops = [outline, hole, ...] in panel coordinates (s to the viewer's right, t up); place(s,t,h) puts it in the
    world, h = height above the face (negative = into the machine). Front edges are rolled (bev: metres or f(s,t)), the edge folds
    back by `depth`. Material `hero`: the face samples mirrored tiles of the enamel field, everything within `rim` of an edge samples the
    chipped trim strips, and `belt` paints the stripes. Any other material gets UVs in metres."""
    loops = [list(l) if (_signed(l) > 0) == (i == 0) else list(l)[::-1] for i, l in enumerate(loops)]
    rnd = random.Random(seed * 7919 + 13); pts = [p for l in loops for p in l]; tris = tessellate_polygon([[Vector((*p, 0)) for p in l] for l in loops])
    bm = bmesh.new(); kind = bm.faces.layers.int.new('kind'); uvl = bm.loops.layers.uv.new('UVMap')
    A = [bm.verts.new((*p, 0)) for p in pts]; B = [bm.verts.new((*p, -depth)) for p in pts]
    def face(vs, k): f = bm.faces.new(vs); f[kind] = k; return f
    for t in tris:
        a, b, c = (pts[i] for i in t); t = t if (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) > 0 else t[::-1]
        face([A[i] for i in t], 0)
    segs = []; i0 = 0
    for l in loops:
        for i in range(len(l)): j = (i + 1) % len(l); face([A[i0 + i], B[i0 + i], B[i0 + j], A[i0 + j]], 3); segs.append((l[i], l[j]))
        i0 += len(l)
    # rolled edge
    width = bev if callable(bev) else (lambda s, t: bev); steps = seg if callable(seg) else (lambda w: seg); SW = [width((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in segs]
    for w in sorted(set(SW), reverse=True):
        if w <= 0: continue
        es = [e for e in bm.edges if len(e.link_faces) == 2 and {f[kind] for f in e.link_faces} == {0, 3} and abs(width(*((e.verts[0].co + e.verts[1].co) / 2).xy) - w) < 1e-9]
        for f in bmesh.ops.bevel(bm, geom=es, offset=w, segments=steps(w), profile=.5, affect='EDGES', clamp_overlap=True, material=-1)['faces']: f[kind] = 2
    if rim and mat == 'hero':
        for f in bmesh.ops.inset_region(bm, faces=[f for f in bm.faces if f[kind] == 0], thickness=rim, use_even_offset=True, use_boundary=True)['faces']: f[kind] = 1
        _close_corners(bm, kind)
    # cuts: folds, stripe borders, tile borders
    lo = [min(p[i] for p in pts) for i in (0, 1)]; hi = [max(p[i] for p in pts) for i in (0, 1)]; ox, oy = lo[0] - rnd.uniform(.1, .9) * CW, lo[1] - rnd.uniform(.1, .9) * CH
    cuts = [(0, c) for c in folds]
    if mat == 'hero': cuts += [(0, ox + k * CW) for k in range(1, 9)] + [(1, oy + k * CH) for k in range(1, 9)] + ([(1, z) for z in BELT] if belt else [])
    for ax, c in cuts:
        if not lo[ax] + .004 < c < hi[ax] - .004: continue
        r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=(c, 0, 0) if ax == 0 else (0, c, 0), plane_no=(1, 0, 0) if ax == 0 else (0, 1, 0))
        for e in r['geom_cut']:
            if isinstance(e, bmesh.types.BMEdge): e.seam = True
    inner = [e for e in bm.edges if not e.seam and len(e.link_faces) == 2 and all(f[kind] == 0 for f in e.link_faces)]
    if inner: bmesh.ops.dissolve_limit(bm, angle_limit=.004, use_dissolve_boundaries=False, verts=[], edges=inner)
    # UVs
    ex, ey, ew, eh = AT.REG['enamel']; tx, ty, tw, th = AT.REG[f'trim{trim}']; u0 = [rnd.uniform(3, 1021 - 1200 * CH) for _ in segs]; bo = rnd.uniform(2, 508 - 1000 * CW)
    def near(c):
        best = None
        for i, (a, b) in enumerate(segs):
            dx, dy = b[0] - a[0], b[1] - a[1]; q = max(0, min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / (dx * dx + dy * dy + 1e-15))); d = math.hypot(a[0] + dx * q - c[0], a[1] + dy * q - c[1])
            if best is None or d < best[0]: best = (d, i)
        return best[1]
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        k = f[kind]; c = f.calc_center_median(); f.smooth = True
        if mat != 'hero':
            if k in (0, 1):
                for l in f.loops: l[uvl].uv = l.vert.co.xy
            else:
                a, b = segs[near(c)]; L = math.hypot(b[0] - a[0], b[1] - a[1])
                for l in f.loops: p = l.vert.co; l[uvl].uv = (((p.x - a[0]) * (b[0] - a[0]) + (p.y - a[1]) * (b[1] - a[1])) / L + a[0], p.z + a[1])
            continue
        qi, qj = math.floor((c.x - ox) / CW), math.floor((c.y - oy) / CH); fold = lambda q, i: (1 - (q - i)) if i & 1 else (q - i)
        if belt and BELT[0] < c.y < BELT[1]:
            for l in f.loops: p = l.vert.co; l[uvl].uv = AT.uv('belt', (bo + (fold((p.x - ox) / CW, qi) * CW - p.z) * 1000) / 512, (p.y - BELT[0]) / (BELT[1] - BELT[0]))
        elif k == 0:
            for l in f.loops: p = l.vert.co; l[uvl].uv = ((ex + 2 + fold((p.x - ox) / CW, qi) * (ew - 4)) / 1024, 1 - (ey + eh - 2 - fold((p.y - oy) / CH, qj) * (eh - 4)) / 1024)
        else:
            i = near(c); a, b = segs[i]; dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy); w = max(SW[i], 1e-5); vert = abs(dy) > abs(dx)
            for l in f.loops:
                p = l.vert.co; e = max(0, abs((p.x - a[0]) * dy - (p.y - a[1]) * dx) / L); along = fold((p.y - oy) / CH, qj) * CH if vert else fold((p.x - ox) / CW, qi) * CW
                if k == 1: v = 11 / 32 * (1 - min(1, max(0, (e - w) / rim)))
                elif k == 2: v = (11 + 7 * math.asin(min(1, max(0, (w - e) / w))) / (math.pi / 2)) / 32
                else: v = (18 + 13.5 * min(1, max(0, (-p.z - w) / max(depth - w, 1e-5)))) / 32
                l[uvl].uv = ((tx + u0[i] + along * 1200) / 1024, 1 - (ty + .4 + v * (th - .8)) / 1024)
    for v in bm.verts: v.co = place(*v.co)
    o = K._from_bm(bm, name, mat, smooth=False)
    return K.shade(K.join([o, _reverse(loops, place, depth, folds, behind)]) if behind else o, 35)

def _close_corners(bm, kind):
    """An inset deeper than a corner cut turns the short edge across that corner inside out. Pull such an edge together to the point
    where its two long neighbours meet."""
    border = lambda e: len(e.link_faces) == 2 and {f[kind] for f in e.link_faces} == {0, 1}; done = []
    for e in [e for e in bm.edges if border(e)]:
        ring = next(l for l in e.link_loops if l.face[kind] == 1); outer = ring.link_loop_next.link_loop_next
        if len(ring.face.verts) != 4 or (ring.link_loop_next.vert.co - ring.vert.co).dot(outer.vert.co - outer.link_loop_next.vert.co) > 0: continue
        (p, d), (q, g) = [(v.co.copy(), next(n for n in v.link_edges if n is not e and border(n)).other_vert(v).co - v.co) for v in e.verts]; t = ((q.x - p.x) * g.y - (q.y - p.y) * g.x) / (d.x * g.y - d.y * g.x); done.append((list(e.verts), p + d * t))
    for vs, c in done: bmesh.ops.pointmerge(bm, verts=vs, merge_co=c)
    bm.normal_update(); assert all(f.normal.z > 0 for f in bm.faces if f[kind] < 2), 'panel border folds over itself: corner radius too small for bev + rim'

def _reverse(loops, place, depth, folds, mat):
    """Unpainted back of a panel: a separate, much simpler mesh that is cut only where the panel folds."""
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap'); pts = [p for l in loops for p in l]; V = [bm.verts.new((*p, -depth)) for p in pts]
    for t in tessellate_polygon([[Vector((*p, 0)) for p in l] for l in loops]):
        a, b, c = (pts[i] for i in t); ccw = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) > 0; bm.faces.new([V[i] for i in (t[::-1] if ccw else t)])
    for c in folds: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=(c, 0, 0), plane_no=(1, 0, 0))
    for f in bm.faces:
        for l in f.loops: l[uvl].uv = l.vert.co.xy
    for v in bm.verts: v.co = place(*v.co)
    return K._from_bm(bm, 'reverse', mat, smooth=False)

def screws(points, place, r=.0052):
    """Domed slotless rivet-screws that hold the casing."""
    out = []
    for s, t in points:
        V = [place(s + r * math.cos(a), t + r * math.sin(a), 0) for a in [math.pi / 3 * i for i in range(6)]] + [place(s, t, r * .42)]
        out.append(_mesh('screw', V, [(i, (i + 1) % 6, 6) for i in range(6)], None, ('steel',), sharp=60))
    return out

# ------------------------------------------------------------------ casing plates
def _left_stile(): p, L, c = bent((XL, -.318), -90, .072, (.05, 90, 6), .017); return sheet([rr(0, L, .190, 1.976, .004, 1)], p, folds=c, belt=True, seed=1, trim=0)
def _right_stile(): p, L, c = bent((.461, YF), 0, .014, (.05, 90, 6), .072); return sheet([rr(0, L, .190, 1.976, .004, 1)], p, folds=c, belt=True, seed=2, trim=1)
def _sill():
    o = sheet([rr(WIN[0], WIN[1], .190, .475, .004, 1), rr(FLAP[0] - .005, FLAP[1] + .005, FLAP[2] - .005, FLAP[3] + .005, .012, 3)], front, belt=True, seed=3, trim=0)
    x0, x1, z0, z1 = FLAP[0] - .0045, FLAP[1] + .0045, FLAP[2] - .0045, FLAP[3] + .0045                                          # black throat behind the flap
    throat = _mesh('throat', [(x, y, z) for y in (YF + .008, YF + .034) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))], [(i, i + 4, (i + 1) % 4 + 4, (i + 1) % 4) for i in range(4)], None, ('plastic_black',), smooth=False)
    return K.join([o, throat])
def _lower_column():
    """Keypad, coin unit, instruction plate, coin return, lock."""
    cx, cz = XC, .5290; o = [sheet([rr(COL[0], COL[1], .190, .975, .004, 1), rr(cx - .043, cx + .043, cz - .034, cz + .034, .010, 2)], front, belt=True, seed=4, trim=2)]
    # keypad: five letters over five numbers, 21.6 mm pitch
    kz, P = .8800, .0216; o.append(sheet([rr(cx - .0605, cx + .0605, kz - .0285, kz + .0285, .007, 3)], lambda s, t, h: (s, YF - .0045 - h, t), depth=.0045, bev=.0015, seg=1, mat='plastic_black', behind=None))
    for i in range(10):
        x, z = cx + (i % 5 - 2) * P, kz + (.5 - i // 5) * P; a, b, d = .0091, .0077, .0052; V = [(x + sx * r, YF - .0045 - y, z + sz * r) for r, y in ((a, 0), (b, d)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        F = [(4, 5, 6, 7)] + [(j, (j + 1) % 4, (j + 1) % 4 + 4, j + 4) for j in range(4)]; key = _mesh('key', V, F, None, smooth=False); col, row = i % 5, i // 5
        planar(key, 'keys', x - .0095, x + .0095, z - .0095, z + .0095)
        uv_map(key, lambda p, n, col=col, row=row, x=x, z=z: AT.uv('keys', (col + .5 + (p.x - x) / .0204) / 5, 1 - (row + .5 - (p.z - z) / .0204) / 2)); o.append(key)
    # coin unit: chrome plate with a raised slot, reject button, price label
    ux, uz = cx - .0530, .7680; o.append(sheet([rr(ux - .0235, ux + .0235, uz - .0400, uz + .0400, .006, 3)], lambda s, t, h: (s, YF - .004 - h, t), depth=.004, bev=.0014, seg=1, mat='steel', behind=None))
    o.append(sheet([rr(ux - .0085, ux + .0085, uz - .012, uz + .030, .0085, 4), rr(ux - .0016, ux + .0016, uz - .006, uz + .024, .0015, 1)], lambda s, t, h: (s, YF - .0095 - h, t), depth=.0075, bev=.0022, seg=2, mat='chrome', behind=None))
    o.append(_mesh('slit', [(ux + sx * .002, YF - .0035, uz + z) for sx, z in ((-1, -.007), (1, -.007), (1, .025), (-1, .025))], [(0, 1, 2, 3)], None, ('void_black',), smooth=False))
    o.append(K.lathe([(.0088, 0), (.0088, .0035), (.0072, .0056), (0, .0062)], 'chrome', 12, (ux, YF - .004, uz - .0255), (90, 0, 0)))
    o.append(K.quad(.054, .027, (cx + .0250, YF - .0006, .7910), mat='hero', uv=AT.rect('coin')));
    # service lock: tubular barrel in a dished escutcheon
    lx, lz = cx + .0560, .7420; o.append(K.lathe([(.0165, 0), (.0160, .0022), (.0125, .0034), (.0112, .0024), (.0100, .0060), (.0092, .0072), (.0068, .0072), (.0066, .0030), (.0040, .0030), (.0038, .0064), (0, .0068)], 'chrome', 16, (lx, YF, lz), (90, 0, 0)))
    # instruction plate, screwed on very slightly crooked
    w, h, pz = .1056, .0677, .6440; o.append(sheet([rr(-w / 2, w / 2, -h / 2, h / 2, .003, 1)], lambda s, t, h_: (cx + s * math.cos(.009) - t * math.sin(.009), YF - .0014 - h_, pz + t * math.cos(.009) + s * math.sin(.009)), depth=.0014, bev=.0005, seg=1, rim=0, mat='plastic_black', behind=None))
    q = K.quad(w - .001, h - .001, (cx, YF - .00146, pz), (0, -math.degrees(.009), 0), 'hero', AT.rect('plate')); o.append(q)
    # coin return: a chrome lip, a dark cup and a tilting cover
    o.append(sheet([rr(cx - .0455, cx + .0455, cz - .0365, cz + .0365, .012, 3), rr(cx - .0375, cx + .0375, cz - .0285, cz + .0285, .007, 2)], lambda s, t, h_: (s, YF - .003 - h_, t), depth=.018, bev=.0022, seg=2, mat='steel', behind=None))
    o.append(bx(cx - .039, cx + .039, YF + .012, YF + .055, cz - .030, cz + .030, 'plastic_black', 'f'))                                    # the cup is seen from its mouth, so turned inside out
    o[-1].data.flip_normals()
    c, s = math.cos(math.radians(14)), math.sin(math.radians(14)); hinge = (YF + .006, cz + .0265); W, L = .0362, .0500
    cover = sheet([rr(-W, W, -L, 0, .004, 2)], lambda u, t, h_: (cx + u, hinge[0] - t * s - h_ * c, hinge[1] + t * c - h_ * s), depth=.003, bev=.001, seg=1, mat='steel', behind=None); o.append(cover)
    lab = K.quad(.048, .012, (0, 0, 0), mat='hero', uv=AT.rect('ret')); K.xform(lab, (0, 0, -L / 2)); K.xform(lab, (cx, hinge[0] - .0006, hinge[1]), (-14, 0, 0)); o.append(lab)
    o.append(K.quad(.030, .020, (cx + .078, YF - .0004, .366), (0, 3.5, 0), 'hero', AT.rect('sticker')))
    return K.join(o)
def _header_frame(): return sheet([rr(WIN[0], COL[1], 1.731, 1.976, .004, 1), rr(-.424, .427, 1.757, 1.950, .022, 4)], front, rim=.007, seed=5, trim=0)
_SC = lambda s0, s1, t0, t1: [(s, t) for s in (s0, s1) for t in (t0, (t0 + t1) / 2, t1)]
def _side(name, z0, z1, seed, trim, belt):
    if name == 'l': p, L, c = bent((-.490, YB), 180, .013, (.022, 90, 3), .733); pts = _SC(.075, L - .022, z0 + .030, z1 - .030)
    else: p, L, c = bent((XR, -.315), 90, .733, (.022, 90, 3), .013); pts = _SC(.022, L - .075, z0 + .030, z1 - .030)
    return K.join([sheet([rr(0, L, z0, z1, .004, 1)], p, folds=c, belt=belt, seed=seed, trim=trim)] + screws(pts, p))
_cap_bev = lambda edge: (lambda s, t: .0030 if abs(t - edge) < .002 else .0165)
def _cap(y0, y1, rf, rb, edge, seed):
    """Half of the lid; big soft roll outside, tight fold at the joint, where rf or rb is 0."""
    o = []; arc = lambda cx, cy, r, a0, k: [(cx + r * math.cos(math.radians(a0 + 90 * i / k)), cy + r * math.sin(math.radians(a0 + 90 * i / k))) for i in range(k + 1)] if r else [(cx, cy)]
    for sx, y, r, a0, k in ((1, y1, rb, 0, 3), (-1, y1, rb, 90, 3), (-1, y0, rf, 180, 6), (1, y0, rf, 270, 6)): o += arc(sx * (XR - r), y - r if y == y1 else y + r, r, a0, k)
    return sheet([o], top, depth=.041, bev=_cap_bev(edge), seg=lambda w: 4 if w > .01 else 1, rim=.005, seed=seed, trim=1)
def _back_mid():
    """Ventilation panel: perforated mesh behind a rounded opening."""
    o = sheet([rr(-.487, .487, .640, 1.297, .004, 1), rr(-.300, .300, .770, 1.150, .020, 3)], back, seed=11, trim=2)
    mesh = _mesh('mesh', [back(s, t, -.009) for s, t in ((-.302, .768), (.302, .768), (.302, 1.152), (-.302, 1.152))], [(0, 1, 2, 3)], [[(s, t) for s, t in ((-.302, .768), (.302, .768), (.302, 1.152), (-.302, 1.152))]], ('perforated',), smooth=False)
    return K.join([o, mesh] + screws(_SC(-.462, .462, .670, 1.267), back))
def _back_low():
    """Service door with the rating plate and the hole for the cord."""
    o = sheet([rr(-.487, .487, .060, .637, .004, 1), hexagon(-.360, .150, .016)], back, seed=12, trim=1); p = K.quad(.104, .065, (0, 0, 0), (0, 0, 180), 'hero', AT.rect('rating')); K.xform(p, (-.330, YB + .0006, .520))
    return K.join([o, p] + screws(_SC(-.462, .462, .090, .607), back))
def _kick():
    p, L, c = bent((-.511, -.318), -90, .072, (.036, 90, 4), .950, (.036, 90, 4), .072); return sheet([rr(0, L, .057, .186, .003, 1)], p, folds=c, mat='steel', bev=.003, seg=2)

PLATES = [  # builder, suggested direction to drift in when the casing opens (Blender axes)
    (_left_stile, (-1, -.7, 0)), (_right_stile, (1, -.7, 0)), (_sill, (0, -1, -.35)), (_lower_column, (.35, -1, -.2)), (_header_frame, (0, -1, .5)),
    (lambda: _side('l', 1.013, 1.976, 6, 1, False), (-1, .1, .25)), (lambda: _side('l', .060, 1.010, 7, 2, True), (-1, .1, -.1)),
    (lambda: _side('r', 1.013, 1.976, 8, 0, False), (1, .1, .25)), (lambda: _side('r', .060, 1.010, 9, 2, True), (1, .1, -.1)),
    (lambda: _cap(YF, -.0015, .05, 0, -.0015, 21), (0, -.45, 1)), (lambda: _cap(.0015, YB, 0, .022, .0015, 22), (0, .45, 1)),
    (lambda: K.join([sheet([rr(-.487, .487, 1.300, 1.976, .004, 1)], back, seed=10, trim=0)] + screws(_SC(-.462, .462, 1.330, 1.946), back)), (0, 1, .3)), (_back_mid, (0, 1, 0)), (_back_low, (0, 1, -.2)), (_kick, (0, -1, -.4))]
def _plate(i): o = PLATES[i][0](); o.name = f'machine_plate_{i:02d}'; return o
for _i in range(len(PLATES)): prop(f'machine_plate_{_i:02d}', lod=1, ao=.35, solid=False, lib='hero')(functools.partial(_plate, _i))

# ------------------------------------------------------------------ carcass
def _tiles(region, size, a0, a1, b0, b1, place, fx=(0, 1), fy=(0, 1), mirror=False, name='tiles'):
    """Rectangle a0..a1 x b0..b1 covered with repeats of an atlas region (size = metres per repeat), cut at the repeats."""
    cut = lambda lo, hi, s: [lo] + [k * s for k in range(math.ceil(lo / s + 1e-6), math.ceil(hi / s - 1e-6))] + [hi]; V, F, U = [], [], []
    for u0, u1 in zip(cut(a0, a1, size[0]), cut(a0, a1, size[0])[1:]):
        for v0, v1 in zip(cut(b0, b1, size[1]), cut(b0, b1, size[1])[1:]):
            i, j = math.floor((u0 + u1) / 2 / size[0]), math.floor((v0 + v1) / 2 / size[1]); g = lambda t, k, m: 1 - (t - k) if m and k & 1 else t - k; uv = []
            for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1)): uv.append(AT.uv(region, fx[0] + (fx[1] - fx[0]) * g(u / size[0], i, mirror), fy[0] + (fy[1] - fy[0]) * g(v / size[1], j, mirror))); V.append(place(u, v, 0))
            F.append(tuple(range(len(V) - 4, len(V)))); U.append(uv)
    return _mesh(name, V, F, U, smooth=False)

@prop('machine_body', lod=1, ao=.35, lib='hero')
def machine_body():
    """What stays when the casing leaves: window bezel, the control panel that holds the crystals, and, under the enamel, a hallway
    from home: wallpaper, skirting board, and a door frame with somebody's height pencilled on it."""
    o = []; d = .0165; sL = lambda s, t, h: (XL + d - h, -s, t); sR = lambda s, t, h: (XR - d + h, s, t); sB = lambda s, t, h: (-s, YB - d + h, t); sF = lambda s, t, h: (s, YF + d - h, t); yb, xs, zt = YB - d, XR - d, H - .0425
    # wallpaper, skirting
    P = (.228, .228); yf = -(YF + d)
    o += [_tiles('wallpaper', P, -yb, yf, .165, zt, sL), _tiles('wallpaper', P, -yf, yb, .165, zt, sR), _tiles('wallpaper', P, -xs, xs, .165, zt, sB)]
    fx0, fx1, fz0, fz1 = FLAP[0] - .012, FLAP[1] + .012, FLAP[2] - .010, FLAP[3] + .012
    o += [_tiles('wallpaper', P, *r, sF) for r in ((WIN[0], fx0, .165, WIN[2]), (fx1, COL[1], .165, WIN[2]), (fx0, fx1, fz1, WIN[2]), (fx0, fx1, .165, fz0))]
    plain = dict(fx=(.05, .95), fy=(.60, .92), mirror=True); o += [_tiles('doorframe', (.30, .20), *r, .055, .165, f, **plain) for r, f in (((-yb, yf + .004), sL), ((-yf - .004, yb), sR), ((-xs, xs), sB), ((-xs, xs), sF))]
    # door frame on both front corners; the pencil marks are on the left one, at their true heights
    z0, dz = AT.DOOR_SPAN; frame = lambda x0, x1, a, b, f0, f1: _mesh('jamb', [sF(x, z, .004) for x, z in ((x0, a), (x1, a), (x1, b), (x0, b))], [(0, 1, 2, 3)], [[AT.uv('doorframe', u, v) for u, v in ((.02, f0), (.98, f0), (.98, f1), (.02, f1))]], smooth=False)
    o += [frame(-xs, WIN[0], z0, z0 + dz, 0, 1), frame(-xs, WIN[0], .165, z0, .93, .58), frame(-xs, WIN[0], z0 + dz, zt, .99, .92), frame(COL[1], xs, .165, 1.05, .58, .92), frame(COL[1], xs, 1.05, zt, .92, .58)]
    o.append(bx(-xs, xs, YF + d, yb, .050, zt, 'steel_dark', 'lrfb'))
    o.append(bx(WIN[0], COL[1], YF + d - .0005, YF + d, WIN[3], zt, 'steel_dark', 'lrbdu'))
    # rubber seals along every seam, so the joints read black from outside
    g = .008; seal = lambda place, a0, a1, b0, b1: _mesh('seal', [place(s, t, .0014) for s, t in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))], [(0, 1, 2, 3)], None, ('rubber_black',), smooth=False)
    for f, sgn in ((sL, -1), (sR, 1)): y = sgn * DOOR_Y; o += [seal(f, y - g, y + g, .05, zt), seal(f, *sorted((y, sgn * yb)), 1.0115 - g, 1.0115 + g)]
    o += [seal(sB, -.4985, -.4825, .05, zt), seal(sB, .4825, .4985, .05, zt), seal(sB, -.4825, .4825, 1.2985 - g, 1.2985 + g), seal(sB, -.4825, .4825, .6385 - g, .6385 + g)]
    o += [seal(sF, WIN[1] - .006, COL[0] + .008, .05, .478), seal(sF, -xs, xs, .180, .196), seal(sF, WIN[0] - .010, WIN[0] + .004, .05, zt), seal(sF, COL[1] - .004, COL[1] + .010, .05, zt), seal(sF, WIN[0], COL[1], .4685, .4845)]
    # window: steel bezel, rubber gasket
    x0, x1, z0, z1 = WIN; o.append(sheet([rr(x0, x1, z0, z1, .006, 2), rr(x0 + .014, x1 - .014, z0 + .016, z1 - .016, .030, 5)], lambda s, t, h: (s, YF - .003 - h, t), depth=.020, bev=.0026, seg=2, mat='steel', behind=None))
    gx = rr(x0 + .0135, x1 - .0135, z0 + .0155, z1 - .0155, .0305, 5); ring = [(k, y) for k, y in ((0, YF + .0085), (.0052, YF + .0105), (.0052, PANE_Y + .001))]; n = len(gx); cx_, cz_ = (x0 + x1) / 2, (z0 + z1) / 2
    inset = lambda k: rr(x0 + .0135 + k, x1 - .0135 - k, z0 + .0155 + k, z1 - .0155 - k, .0305 - k, 5); V = [(x, y, z) for k, y in ring for x, z in inset(k)]
    o.append(_mesh('gasket', V, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(2) for i in range(n)], None, ('rubber_black',)))
    # upper control panel: enamel surround, book-matched woodgrain inlay
    ix0, ix1, iz0, iz1 = INLAY; o.append(sheet([rr(COL[0], COL[1], COL[2], COL[3], .004, 1), rr(ix0, ix1, iz0, iz1, .016, 4)], front, seed=31, trim=0, behind=None, bev=.0028, rim=.0032))
    dx, dz2 = DISPLAY['size'][0] / 2 + .006, DISPLAY['size'][1] / 2 + .006; dz_ = DISPLAY['center'][2]; holes = [rr(XC - dx, XC + dx, dz_ - dz2, dz_ + dz2, .004, 1)] + [hexagon(XC, z, SOCKET_R + .001) for z in SOCKET_Z]
    lam = sheet([rr(ix0 - .002, ix1 + .002, iz0 - .002, iz1 + .002, .018, 4)] + holes, lambda s, t, h: (s, INLAY_Y - h, t), depth=.0012, bev=0, rim=0, mat='void_black', behind=None, folds=(XC,))
    lam.data.materials[0] = MT.mat('hero'); uv_map(lam, lambda p, n: AT.uv('walnut', max(.004, 1 - abs(p.x - XC) / .109), min(.996, max(.004, (p.z - iz0 + .002) / (iz1 - iz0 + .004))))); o.append(lam)
    # display housing: a black bezel that slopes in to the picture, brass hairline around it
    cx, cy, cz = DISPLAY['center']; hw, hh = DISPLAY['size'][0] / 2, DISPLAY['size'][1] / 2; prof = ((.0105, INLAY_Y), (.0105, INLAY_Y - .0045), (.0085, INLAY_Y - .0062), (.0060, INLAY_Y - .0062), (0, cy))
    V = [(cx + sx * (hw + k), y, cz + sz * (hh + k)) for k, y in prof for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; F = [(j * 4 + i, j * 4 + (i + 1) % 4, j * 4 + (i + 1) % 4 + 4, j * 4 + i + 4) for j in range(4) for i in range(4)]
    o.append(_mesh('bezel', V, F, None, ('plastic_black', 'brass'), [1 if j == 1 else 0 for j in range(4) for i in range(4)], sharp=20))
    for i, z in enumerate(SOCKET_Z):                                                                                                 # engraved name under every socket
        q = K.quad(.0500, .0076, (XC, INLAY_Y - .0011, z - .0478), mat='hero', uv=AT.rect('socklab', 0, 1 - (i + 1) / 5, 1, 1 - i / 5)); o.append(q)
        o.append(bx(XC - .0250, XC + .0250, INLAY_Y - .00108, INLAY_Y, z - .0516, z - .0440, 'plastic_black', 'fb'))
    # delivery bin behind the flap
    bin_ = bx(WIN[0] + .004, WIN[1] - .004, YF + .034, -.262, .205, WIN[2] + .004, 'steel_dark', 'uf'); bin_.data.flip_normals(); o.append(bin_)
    # plinth and feet
    o.append(bx(-.480, .480, -.392, .400, .022, .056, 'paint_dark', 'u'))
    for x in (-.43, .43):
        for y in (-.345, .355): o.append(K.lathe([(.030, 0), (.031, .006), (.022, .012), (.009, .014), (.009, .024)], 'steel_dark', 10, (x, y, 0)))
    # the cord leaves the back, takes a turn on the floor and ends at a plug that is not plugged into anything
    cord = [(.360, .428, .150), (.360, .462, .146), (.361, .486, .110), (.366, .500, .050), (.380, .520, .012), (.420, .560, .0045), (.500, .590, .0045), (.575, .560, .0045), (.590, .490, .0045), (.545, .455, .0090), (.500, .500, .0090), (.530, .580, .0045), (.610, .625, .0045), (.700, .610, .0045), (.752, .560, .0060)]
    pts = []; Q = [Vector(p) for p in cord]; Q = [2 * Q[0] - Q[1]] + Q + [2 * Q[-1] - Q[-2]]
    for a, b, c, e in zip(Q, Q[1:], Q[2:], Q[3:]):
        for t in (0, .5): pts.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t ** 3))
    o.append(K.tube(pts + [Q[-2]], .0042, 'rubber_black', 5, caps=False)); o.append(K.lathe([(.0135, 0), (.0125, .010), (.0075, .020), (.0052, .030)], 'rubber_black', 8, (.360, YB - .002, .150), (-90, 0, 0)))
    plug = K.join([K.box((.024, .034, .021), (0, .017, .0105), 'plastic_black', .004, 1), K.lathe([(.0085, 0), (.0062, .016)], 'rubber_black', 6, (0, .001, .0105), (90, 0, 0))] + [bx(x - .0032, x + .0032, .034, .052, .0095, .0115, 'brass', 'f') for x in (-.0064, .0064)])
    o.append(K.xform(plug, (.764, .546, 0), (0, 0, -130)))
    return K.join(o, 'machine_body')

@prop('machine_flap', lod=1, ao=.35, solid=False, lib='hero')
def machine_flap():
    """Delivery flap, closed. Swings inwards about its top edge."""
    x0, x1, z0, z1 = FLAP; L = z1 - z0; lip = .012                                                                                   # gentle outward roll along the bottom edge
    def place(s, t, h):
        b = max(0, (lip * 2.2 - (t - z0)) / (lip * 2.2)); return (s, FLAP_Y - .004 * (1 - (t - z0) / L) - .006 * b * b - h, t)
    o = sheet([rr(x0, x1, z0, z1, .010, 3)], place, depth=.004, bev=.0014, seg=1, mat='steel', behind='steel_dark', folds=()); cx = (x0 + x1) / 2; cz = z0 + L * .47
    pad = sheet([rr(cx - .068, cx + .068, cz - .0245, cz + .0245, .008, 3)], lambda s, t, h: (s, place(s, t, 0)[1] - .0030 - h, t), depth=.0035, bev=.0012, seg=1, mat='plastic_black', behind=None)
    word = _mesh('push', [(cx + a * .0650, place(cx, cz + b * .02235, 0)[1] - .0032, cz + b * .02235) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3)], [[AT.uv('push', a, b) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]], smooth=False)
    return K.join([o, pad, word], 'machine_flap')

@prop('machine_display', lod=1, ao=.05, ground=False, solid=False, lib='hero')
def machine_display():
    """The picture area only: UV 0..1, u to the viewer's right, v up."""
    return K.quad(*DISPLAY['size'], DISPLAY['center'], mat='screen_black', uv=(0, 0, 1, 1), name='machine_display')

# ------------------------------------------------------------------ light box
def _letters():
    """H O M E in fat rounded strokes, drawn as outlines: [(loops, x offset)] for a cap height of 1."""
    n = 5; h = .138; hb = .118; arc = lambda cx, cy, r, a0, a1, k=n: [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / k)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / k))) for i in range(k + 1)]
    def H_(): b = .275; m = .515; return [arc(b, h, h, 180, 360) + arc(b, 1 - h, h, 0, 180) + [(b - h, m + hb), (-b + h, m + hb)] + arc(-b, 1 - h, h, 0, 180) + arc(-b, h, h, 180, 360) + [(-b + h, m - hb), (b - h, m - hb)]], .275 + h
    def O_(): return [[(.485 * math.cos(2 * math.pi * i / 26), .5 + .512 * math.sin(2 * math.pi * i / 26)) for i in range(26)], [(.215 * math.cos(2 * math.pi * i / 18), .5 + .236 * math.sin(2 * math.pi * i / 18)) for i in range(18)]], .485
    def M_():
        b, yv, w = .375, .355, .128; top_ = (b, 1 - h); L = math.hypot(b, 1 - h - yv); dx, dy = b / L, (1 - h - yv) / L; nx, ny = dy, -dx                                # right diagonal: unit direction and its right-hand normal
        low = lambda x: yv + (x - nx * w) / dx * dy + ny * w; up = lambda x: yv + (x + nx * w) / dx * dy - ny * w; a = math.degrees(math.atan2(dx, -dy))
        right_ = [(nx * w, yv + ny * w), (b - h, low(b - h))] + arc(b, h, h, 180, 360) + arc(b, 1 - h, h, 0, a, 5) + [(0, up(0))]
        vee = arc(0, yv, w, 270, math.degrees(math.atan2(ny, nx)) % 360, 2)[:-1]; half = vee[1:] + right_
        return [[(0, yv - w)] + half + [(-x, y) for x, y in half[::-1][1:]]], b + h
    def E_(): b = .235; hm = .112; rc = .19; m = .515; x0 = -b - h + rc; return [arc(b, h, h, -90, 90) + [(-b + h, 2 * h), (-b + h, m - hm)] + arc(b - .075, m, hm, -90, 90) + [(-b + h, m + hm), (-b + h, 1 - 2 * h)] + arc(b, 1 - h, h, -90, 90) + arc(x0, 1 - rc, rc, 90, 180, 4) + arc(x0, rc, rc, 180, 270, 4)], b + h
    out = []; x = 0; gap = .145
    for f in (H_, O_, M_, E_): l, hw = f(); x += hw; out.append((l, x)); x += hw + gap
    return out, x - gap

@prop('machine_header', lod=1, ao=.25, ground=False, solid=False, lib='hero')
def machine_header():
    """The light box. Moulded letters on tired backlit acrylic; everything that glows is `hero_emit`."""
    x0, x1, z0, z1 = -.419, .422, 1.7615, 1.9455; cx, cz = (x0 + x1) / 2, (z0 + z1) / 2; y = YF + .009; bulge = lambda x, z: y - .0055 * (1 - (2 * (x - cx) / (x1 - x0)) ** 4) * (1 - (2 * (z - cz) / (z1 - z0)) ** 4)
    nx, nz = 12, 4; X = [x0 + (x1 - x0) * i / nx for i in range(nx + 1)]; Z = [z0 + (z1 - z0) * (.5 - .5 * math.cos(math.pi * j / nz)) for j in range(nz + 1)]
    lens = _mesh('lens', [(a, bulge(a, b), b) for b in Z for a in X], [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(nz) for i in range(nx)], None, ('hero_emit',)); planar(lens, 'header', x0, x1, z0, z1); o = [lens]
    L, W = _letters(); cap = .1120; base = cz - cap * .5 - .001; left_ = cx - W * cap / 2
    for loops, off in L:
        ox = left_ + off * cap; g = sheet([[(ox + a * cap, base + b * cap) for a, b in l] for l in loops], lambda s, t, h: (s, bulge(s, t) - .0062 - h, t), depth=.0066, bev=.0024, seg=1, rim=0, mat='hero_emit', behind=None)
        planar(g, 'letters', x0, x1, z0, z1); flat(g, 'orange', lambda p: abs(p.normal.y) < .3); o.append(g)
    for a, b in ((x0 + .012, left_ - .022), (left_ + W * cap + .022, x1 - .012)):                                                       # speed lines either side, continued by the belt below
        for i, c in enumerate(('ochre', 'orange', 'brown')):
            zc = cz + (1 - i) * .0125; k = 4; xs = [a + (b - a) * j / k for j in range(k + 1)]; V = [(x, bulge(x, zc) - .0005, zc + s * .0040) for x in xs for s in (-1, 1)]
            o.append(flat(_mesh('line', V, [(2 * j, 2 * j + 2, 2 * j + 3, 2 * j + 1) for j in range(k)], None, ('hero_emit',), smooth=False), c))
    o.append(sheet([rr(-.4235, .4265, 1.7575, 1.9495, .022, 4), rr(x0 + .001, x1 - .001, z0 + .001, z1 - .001, .017, 4)], lambda s, t, h: (s, YF + .003 - h, t), depth=.060, bev=.0014, seg=1, mat='alu', behind=None))
    return K.join(o, 'machine_header')

# ------------------------------------------------------------------ glass
def _prism(poly, name):
    """A convex piece of the pane; faces are glass_clear, broken edges glass_green (so a shader can tell them apart). UV in metres."""
    n = len(poly); V = [(x, PANE_Y, z) for x, z in poly] + [(x, PANE_Y + PANE_T, z) for x, z in poly]; F = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    return uv_map(_mesh(name, V, F, None, ('glass_clear', 'glass_green'), [0, 0] + [1] * n, smooth=False), lambda p, m: (p.x + (p.y - PANE_Y) * .5, p.z + (p.y - PANE_Y) * .3))
@prop('machine_glass', lod=1, ao=.05, ground=False, solid=False, lib='hero')
def machine_glass():
    """The intact pane, front face only: its edges sit in the gasket. UV in metres, like every window; the hand prints are the
    atlas region `smudge`, stretched over the rectangle PANE."""
    V = [(x, PANE_Y, z) for x, z in rr(*PANE[:4], PANE[4], 5)]; return _mesh('machine_glass', V, [tuple(range(len(V)))], [[(x, z) for x, _, z in V]], ('glass_clear',), smooth=False)

def _clip(poly, clip):
    """Intersection of two convex counter-clockwise polygons."""
    for (ax, az), (bx_, bz) in zip(clip, clip[1:] + clip[:1]):
        side = lambda p: (bx_ - ax) * (p[1] - az) - (bz - az) * (p[0] - ax); out = []
        for p, q in zip(poly, poly[1:] + poly[:1]):
            dp, dq = side(p), side(q)
            if dp >= 0: out.append(p)
            if (dp > 0) != (dq > 0) and abs(dp - dq) > 1e-14: t = dp / (dp - dq); out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
        poly = out
        if len(poly) < 3: return []
    return [p for k, p in enumerate(poly) if math.hypot(p[0] - poly[k - 1][0], p[1] - poly[k - 1][1]) > 3e-4]
def shard_cells(seed=353):
    """How annealed glass breaks: straight cracks radiate from IMPACT and fork on their way out, short cracks run around it, and here
    and there one of those is missing, which leaves a long splinter. Every cell lies between two rays and two chords, hence is convex.
    Returns [polygon (x, z)], counter-clockwise, tiling the pane exactly."""
    rnd = random.Random(seed); n = 9; R = (.014, .044, .098, .180, .300, .450, .640, 1.4); fork = (0, 0, 1, 0, 1, 0, 0)                          # crack radii; fork[k] = rays split where ring k begins
    ang = [2 * math.pi * (i + rnd.uniform(-.27, .27)) / n for i in range(n)]; P = lambda a, r: (IMPACT[0] + r * math.cos(a), IMPACT[1] + r * math.sin(a)); pane = rr(*PANE[:4], PANE[4], 5)
    r0 = [R[0] * rnd.uniform(.8, 1.3) for _ in ang]; inner = [P(a, r) for a, r in zip(ang, r0)]; cells = [inner[:]]; open_ = [None] * n
    for k in range(len(R) - 1):
        if fork[k]:                                                       # a new ray leaves the middle of every chord that is long enough
            a2, i2, o2 = [], [], []
            for i in range(len(ang)):
                j = (i + 1) % len(ang); a2.append(ang[i]); i2.append(inner[i]); split = (ang[j] - ang[i]) % (2 * math.pi) > (.36 if k < 4 else .26) and rnd.random() < .86
                o2.append(None if split else open_[i])
                if split: t = rnd.uniform(.36, .64); q = (inner[i][0] + (inner[j][0] - inner[i][0]) * t, inner[i][1] + (inner[j][1] - inner[i][1]) * t); a2.append(math.atan2(q[1] - IMPACT[1], q[0] - IMPACT[0]) % (2 * math.pi)); i2.append(q); o2.append(None)
                if split and open_[i]: cells.append(open_[i])
            ang, inner, open_ = a2, i2, o2
        m = len(ang); last = k == len(R) - 2; outer = [P(a, R[k + 1] * (1 if last else rnd.uniform(.80, 1.22))) for a in ang]; nxt = []
        for i in range(m):
            j = (i + 1) % m; foot = open_[i][:1] + open_[i][-1:] if open_[i] else [inner[i], inner[j]]; c = [foot[0], outer[i], outer[j], foot[1]]            # a skipped crack hands its inner chord on to the next ring
            if not last and k and rnd.random() < .24: nxt.append(c)
            else: cells.append(c); nxt.append(None)
        inner, open_ = outer, nxt
    out = []
    for c in cells:
        q = _clip(c if _signed(c) > 0 else c[::-1], pane)
        if len(q) > 2 and _signed(q) > 1e-5: out.append(q)
    return out
@prop('machine_shards', lod=1, ao=.05, ground=False, solid=False, lib='hero')
def machine_shards():
    """The broken pane. Polygons carry the face attribute `shard` (0..n-1), which export_hero.py turns into per-vertex arrays."""
    o = []
    for i, c in enumerate(shard_cells()):
        s = _prism(c, 'shard'); a = s.data.attributes.new('shard', 'INT', 'FACE'); a.data.foreach_set('value', [i] * len(s.data.polygons)); o.append(s)
    return K.join(o, 'machine_shards')

# ------------------------------------------------------------------ sockets
@prop('machine_socket', lod=1, ao=.06, ground=False, solid=False, lib='hero')
def machine_socket():
    """One brass-rimmed hexagonal glass cup. Origin: centre of the opening, on the woodgrain; flats top and bottom; opens towards -Y."""
    def ring(prof, mat, sharp=25):
        V = [(r * math.cos(math.radians(60 * k)), -y, r * math.sin(math.radians(60 * k))) for r, y in prof for k in range(6)]
        return _mesh('ring', V, [(j * 6 + i, j * 6 + (i + 1) % 6, (j + 1) * 6 + (i + 1) % 6, (j + 1) * 6 + i) for j in range(len(prof) - 1) for i in range(6)], None, (mat,), sharp=sharp)
    R = SOCKET_R; rim = ring([(R + .0085, 0), (R + .0085, .0040), (R + .0068, .0062), (R + .0030, .0062), (R + .0008, .0044), (R, .0010)], 'brass')
    cup = ring([(R, .0010), (R - .0065, -.0100), (R - .0130, -.0165), (R - .0190, -.0185)], 'glass_clear'); pin = K.lathe([(R - .0185, 0), (.0070, .0006), (.0058, .0034), (.0030, .0044), (0, .0046)], 'brass', 6, (0, .0186, 0), (90, 0, 0))
    return K.join([rim, cup, pin], 'machine_socket')
def _ring(k):
    """Faint tinted light ring at the mouth of socket k (hero_emit, so the engine can raise it when the crystal is home)."""
    R = SOCKET_R; prof = ((R + .0004, .0030), (R - .0020, .0012), (R - .0040, -.0026)); V = [(r * math.cos(math.radians(60 * j)), -y, r * math.sin(math.radians(60 * j))) for r, y in prof for j in range(6)]
    o = _mesh(f'machine_ring_{k}', V, [(j * 6 + i, j * 6 + (i + 1) % 6, (j + 1) * 6 + (i + 1) % 6, (j + 1) * 6 + i) for j in range(2) for i in range(6)], None, ('hero_emit',), smooth=False); return flat(o, f'ring{k}')
for _i in range(5): prop(f'machine_ring_{_i}', lod=1, ao=.03, ground=False, solid=False, lib='hero')(functools.partial(_ring, _i))

# ------------------------------------------------------------------ what it sells. Every item stands on z=0, seen from -Y
def mug(design, chips=((-.9, 1.0),), yaw=0.0, detail=True):
    """A mug that somebody kept after it chipped. design = column of the atlas strip `mugs`, chips = [(angle from the front, size)], angles in radians.
    The strip holds the outside wrapped around half the mug (mirrored behind), above it the rim and the inside."""
    R = .0395; n, bowl = (20, 6) if detail else (10, 2)                                                  # segments; index of the profile point on top of the rim
    prof = [(.0300, .0000), (.0340, .0012), (.0378, .0100), (R, .0300), (R, .0800), (.0392, .0905), (.0375, .0920), (.0360, .0900), (.0350, .0140), (0, .0100)] if detail else [(.0360, 0), (R, .012), (R, .0915), (.0358, .0905), (.0350, .040), (0, .040)]
    front_ = math.pi * 1.5; V, F, U = [], [], []; m = len(prof); bite = lambda a: max([c * max(0, 1 - abs((a - front_ - q + math.pi) % (2 * math.pi) - math.pi) / .36) for q, c in chips] or [0]) if detail else 0
    for j, (r, z) in enumerate(prof[:-1]):
        for i in range(n): a = 2 * math.pi * i / n; V.append((r * math.cos(a), r * math.sin(a), z - bite(a) * ((.0085 if j < 7 else .0056) if j in (5, 6, 7) else 0)))
    V.append((0, 0, prof[-1][1]))
    def uv(j, i, z):
        q = abs((((2 * math.pi * i / n - front_ + yaw) / math.pi + 1.5) % 2) - 1); fy = z / .0920 * 82 if j <= bowl else 95.7 - max(0, min(1, (z - .010) / .080)) * 12.6      # atlas rows, counted from the foot
        return AT.uv('mugs', (design + .012 + .976 * q) / 4, max(.4, min(95.7, fy)) / 96)
    for j in range(m - 1):
        for i in range(n):
            k = (i + 1) % n; tip = j == m - 2; f = [j * n + i, j * n + k] + ([(m - 1) * n] if tip else [(j + 1) * n + k, (j + 1) * n + i]); ids = [(j, i), (j, i + 1)] + ([(j + 1, i + .5)] if tip else [(j + 1, i + 1), (j + 1, i)]); P = [V[q] for q in f]
            if detail and j in (5, 6) and bite(2 * math.pi * (i + .5) / n) > .2: su, sv = AT.swatch('biscuit'); U.append([(su + q[0] * .1, sv + q[2] * .05 + q[1] * .03) for q in P])      # bare clay where the glaze broke away
            else:
                c = [uv(a, b, q[2]) for (a, b), q in zip(ids, P)]
                if j == bowl: c = [(u, AT.uv('mugs', 0, (82 if q < 2 else 83.6) / 96)[1]) for q, (u, v) in enumerate(c)]
                U.append(c)
            F.append(f)
    o = [_mesh('mug', V, F, U, sharp=48)]
    if detail:
        h = K.sweep([(.0045 * math.cos(t), .0075 * math.sin(t)) for t in [2 * math.pi * k / 6 for k in range(6)]], [(.0375, 0, .0760), (.0520, 0, .0760), (.0625, 0, .0670), (.0655, 0, .0500), (.0600, 0, .0330), (.0500, 0, .0225), (.0370, 0, .0190)], 'hero', caps=False, sharp=60)
        fx, fy = ((.03, .69), (.50, .12), (.06, .70), (.50, .80))[design]; u, v = AT.uv('mugs', (design + fx) / 4, fy); uv_map(h, lambda p, nn: (u + p.y * .12, v + p.z * .06)); o.append(K.xform(h, rot=(0, 0, math.degrees(yaw) - 6)))
    return K.join(o)

def key_tag(k, detail=True, seed=0):
    """House key on a red plastic tag with a handwritten insert."""
    rnd = random.Random(seed); w, h, t = .0215, .0375, .0021; out = [(-w, -h + .006), (-w + .006, -h), (w - .006, -h), (w, -h + .006), (w, h - .017), (.0085, h), (-.0085, h), (-w, h - .017)]; cz = h + .004; tag = []
    V = [(x, -t, z + cz) for x, z in out] + [(x, t, z + cz) for x, z in out]; n = len(out); tag.append(_mesh('tag', V, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)], None, smooth=False)); flat(tag[0], 'tagred')
    if not detail: return tag[0]
    tag.append(K.quad(.0372, .0227, (0, -t - .0004, cz - .0090), mat='hero', uv=AT.rect('keytag', 0, 1 - (k + 1) / 5, 1, 1 - k / 5))); o = K.join(tag); K.xform(o, (-.0150, .004, 0), (rnd.uniform(-7, -3), 0, rnd.uniform(-7, 7)))
    ring = K.tube([(.0105 * math.cos(a), 0, .0105 * math.sin(a)) for a in [2 * math.pi * i / 9 for i in range(9)]], .0009, 'chrome', 3, closed=True); K.xform(ring, (-.004, -.0035, cz + h - .003), (0, 0, 24))
    bow = [(.0098 * math.cos(a), .0098 * math.sin(a)) for a in [math.radians(x) for x in range(-60, 241, 30)]]; blade = [(-.0034, -.0135), (-.0034, -.0365), (-.0010, -.0395), (.0012, -.0365), (.0028, -.0345), (.0014, -.0320), (.0032, -.0290), (.0012, -.0262), (.0032, -.0235), (.0022, -.0205), (.0034, -.0180), (.0034, -.0135)]
    key = sheet([bow + blade, [(.0030 * math.cos(a), .0046 + .0030 * math.sin(a)) for a in [math.pi / 3 * i for i in range(6)]]], lambda s, t_, h_: (s, -h_, t_), depth=.0019, bev=0, rim=0, mat='brass' if k % 2 == 0 else 'steel', behind=None)
    K.xform(key, (.0165, -.0065, cz + h - .0160), (rnd.uniform(-4, 4), rnd.uniform(-24, -8), rnd.uniform(-12, 12))); return K.join([o, ring, key])

def milk(detail=True):
    """Half-litre gable-top carton."""
    w, d, zs, zr, zt = .0345, .0345, .1140, .1500, .1620; px = 1 / .957e3; R = AT.REG['milk']; fv = lambda row: 1 - row / 150
    V = [(-w, -d, 0), (w, -d, 0), (w, d, 0), (-w, d, 0), (-w, -d, zs), (w, -d, zs), (w, d, zs), (-w, d, zs), (-w, -.0016, zr), (w, -.0016, zr), (w, .0016, zr), (-w, .0016, zr), (-w, -.0014, zt), (w, -.0014, zt), (w, .0014, zt), (-w, .0014, zt), (-w + .016, 0, zr - .004), (w - .016, 0, zr - .004)]
    q = lambda x0, x1, a, b: [AT.uv('milk', x0 / 2, fv(a)), AT.uv('milk', x1 / 2, fv(a)), AT.uv('milk', x1 / 2, fv(b)), AT.uv('milk', x0 / 2, fv(b))]
    F = [(0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 9, 8), (8, 9, 13, 12), (6, 7, 11, 10), (10, 11, 15, 14), (12, 13, 14, 15), (5, 6, 17), (7, 4, 16), (5, 17, 9), (6, 10, 17), (4, 8, 16), (7, 16, 11), (9, 13, 14, 10), (8, 11, 15, 12)]
    U = [q(.01, .99, 149, 40.5), q(1.01, 1.99, 149, 40.5), q(1.01, 1.99, 149, 40.5), q(.01, .99, 40, 12), q(.01, .99, 11, .6), q(1.99, 1.01, 40, 12), q(1.99, 1.01, 11, .6), q(.01, .99, 3, 1)] + [[AT.uv('milk', .55, fv(39)), AT.uv('milk', .95, fv(39)), AT.uv('milk', .75, fv(16))]] * 2 + [[AT.uv('milk', .56, fv(38)), AT.uv('milk', .72, fv(16)), AT.uv('milk', .60, fv(14))]] * 4 + [q(1.2, 1.3, 11, .6)] * 2
    return _mesh('milk', V, F, U, smooth=False)

def moon(lit=True, detail=True):
    """Night-light: a sleeping crescent on a small stand. The plug at its back is not plugged in either."""
    mat = 'hero_emit' if lit else 'hero'; R, r, c = .0430, .0355, .0205; n = 14 if detail else 8; xt = (R * R - r * r + c * c) / (2 * c); a1 = math.atan2(math.sqrt(R * R - xt * xt), xt); b1 = math.atan2(math.sqrt(R * R - xt * xt), xt - c)
    V, F = [], []; prof = [(0, 0), (.16, .62), (.5, 1.0), (.84, .62), (1, 0)] if detail else [(0, 0), (.5, 1), (1, 0)]; m = len(prof)
    for i in range(n + 1):
        t = i / n; a = a1 + (2 * math.pi - 2 * a1) * t; b = b1 + (2 * math.pi - 2 * b1) * t; po = (R * math.cos(a), R * math.sin(a)); pi_ = (c + r * math.cos(b), r * math.sin(b)); th = .0135 * math.sin(math.pi * t) ** .6
        for f, g in prof: V.append((po[0] + (pi_[0] - po[0]) * f, -g * th, po[1] + (pi_[1] - po[1]) * f))
        V.append(((po[0] + pi_[0]) / 2, .0050 * math.sin(math.pi * t), (po[1] + pi_[1]) / 2))
    k = m + 1
    for i in range(n):
        for j in range(m - 1): F.append((i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j))
        F += [(i * k + m, i * k, (i + 1) * k, (i + 1) * k + m), (i * k + m - 1, i * k + m, (i + 1) * k + m, (i + 1) * k + m - 1)]
    o = _mesh('moon', V, F, None, (mat,), sharp=70); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); K.shade(o, 70)
    planar(o, 'moon', -.045, .045, -.045, .045); K.xform(o, (.004, 0, .0535), (-8, -14, 0)); foot = [bx(-.0135, .0135, -.0125, .0165, 0, .0105, 'plastic_white', 'd', .0025 if detail else 0), bx(-.0045, .0045, .0015, .0085, .010, .024, 'plastic_white', 'ud')]
    return K.join([o] + (foot if detail else foot[:1]))

def slipper(pattern='tartan_a', scale=1.0, right_foot=False, seed=0):
    """One slipper, toe towards the viewer. There is never a second one."""
    L = .232; ns = 11; rows = []; prof = lambda t: (.030 + .0125 * math.sin(math.pi * min(1, t * 1.02) ** .85) + .004 * math.sin(math.pi * t) ** 2) * (1 - max(0, (.10 - t) / .10) ** 2 * .42) * (1 - max(0, (t - .93) / .07) ** 2 * .30)
    bow = lambda t: .0075 * math.sin(math.pi * t) - .010 * (1 - t) ** 2 * .6; T = [0, .05, .13, .25, .38, .50, .535, .66, .80, .93, 1.0]; V, F, mi = [], [], []; sole = .010
    for i, t in enumerate(T):
        y = -L / 2 + L * t; w = prof(t); x0 = bow(t); arch = i <= 5; top_ = sole + (.012 + .0445 * math.sin(math.pi * .5 * min(1, t / .46)) ** .8 if arch else .0400 + .010 * smoothstep(.6, 1, t)); ring = []
        if arch:
            for k in range(11): a = math.pi * k / 10; ring.append((x0 - w * math.cos(a) * (1.0 if 0 < k < 10 else 1.0), y, sole + (top_ - sole) * math.sin(a) ** .72))
        else:
            q = .0050; ring = [(x0 - w, y, sole), (x0 - w * 1.03, y, sole + (top_ - sole) * .55), (x0 - w * .97, y, top_ - .002), (x0 - w * .93 + q * .3, y, top_), (x0 - w + q * 1.7, y, sole + .010), (x0, y, sole + .006), (x0 + w - q * 1.7, y, sole + .010), (x0 + w * .93 - q * .3, y, top_), (x0 + w * .97, y, top_ - .002), (x0 + w * 1.03, y, sole + (top_ - sole) * .55), (x0 + w, y, sole)]
        if i == 0: ring = [(x, y - .010 * math.sin(math.pi * k / 10), min(z, sole + .018)) for k, (x, _, z) in enumerate(ring)]
        if i == len(T) - 1: ring = [(x0 + (x - x0) * .86, y + .004 * math.sin(math.pi * k / 10), z) for k, (x, _, z) in enumerate(ring)]
        V += ring; rows.append((x0, w, y))
    for i in range(len(T) - 1):
        for k in range(10): F.append((i * 11 + k, i * 11 + k + 1, (i + 1) * 11 + k + 1, (i + 1) * 11 + k)[::-1]); mi.append((i, k))
    F.append(tuple(range(11))); mi.append((-1, 0)); e = (len(T) - 1) * 11; heel = len(V); V += [(rows[-1][0], rows[-1][2] + .004, sole), ]; F += [(e + 4, e + 3, e + 7, e + 6)[::1], (e + 0, e + 1, e + 9, e + 10)[::-1], (e + 1, e + 2, e + 8, e + 9)[::-1], (e + 2, e + 3, e + 7, e + 8)[::-1]]; mi += [(99, 1)] + [(99, 0)] * 3
    up = _mesh('upper', V[:heel], F, None, sharp=50); me = up.data; me.uv_layers.new(name='UVMap') if not me.uv_layers.active else None; l = me.uv_layers.active
    for p, (i, k) in zip(me.polygons, mi):
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co; inside = (i >= 5 and 3 <= k <= 6 and i < 90) or (i == 99 and k == 1); trim_ = (6 <= i < 90 and k in (2, 7)) or (i == 5 and 3 <= k <= 6)
            if trim_: uvp = AT.uv('felt', .5 + max(-.45, min(.45, (v.x + v.z) * 6)), .5 + max(-.45, min(.45, (v.y - me.vertices[p.vertices[0]].co.y) * 6)))
            elif inside: uvp = AT.uv('insole', .5 + max(-.49, min(.49, (v.x - .003) / .078)), max(.01, min(.99, .5 - (v.y + .02) / .24)))
            else: c = .096; f = lambda q: .012 + .976 * _tri(q); uvp = AT.uv(pattern, f((v.x + (v.z if abs(p.normal.x) > .6 else 0)) / c + .5), f((v.y + (v.z if abs(p.normal.x) <= .6 else 0)) / c + .5))
            l.data[li].uv = uvp
    n = 9; ol = [(bow(t) - prof(t) * 1.045, -L / 2 + L * t - (.006 if t == 0 else 0)) for t in [j / (n - 1) for j in range(n)]] + [(bow(t) + prof(t) * 1.045, -L / 2 + L * t - (.006 if t == 0 else 0)) for t in [1 - j / (n - 1) for j in range(n)]]
    s = sheet([ol], lambda a, b, h: (a, b, sole + .0008 + h), depth=sole + .0008, bev=0, rim=0, mat='rubber_grey' if pattern == 'tartan_b' else 'rubber_black', behind=None); o = K.join([up, s])
    if right_foot: o = K.xform(o, scale=(-1, 1, 1))
    return K.xform(o, scale=scale)
def smoothstep(a, b, x): t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t)

ITEMS = (lambda: mug(2, ((-.15, 1.0),), -.10), lambda: key_tag(1, seed=3), lambda: milk(), lambda: moon(), lambda: slipper('tartan_b', .94, seed=2))
def item_place(row, col):
    """Resting place of the front item of a slot (Blender axes)."""
    y = {0: COIL['y'] + .048, 1: COIL['y'] + .040, 2: COIL['y'] + .046, 3: COIL['y'] + .040, 4: COIL['y'] + .118}[row]; return (COL_X[col], y, SHELF_Z[row] + .0012)
def _item(k): o = ITEMS[k](); o.name = f'machine_item_{k}'; return o
for _i in range(5): prop(f'machine_item_{_i}', lod=1, ao=.12, ground=True, solid=False, lib='hero')(functools.partial(_item, _i))

# ------------------------------------------------------------------ coils, shelves, light
def helix(turns=COIL['turns'], name='coil'):
    """Spiral of wire along +Y, front end at the origin of the axis. Right-handed as seen from the front: turning it counter-clockwise walks the goods forward."""
    R, r, p = COIL['R'], COIL['r'], COIL['pitch']; ph = []; t = 0.0
    while t < turns - 1e-6: ph.append(t); t += 1 / 16 if t < .97 else 1 / 10 if t < 1.97 else 1 / 8          # only the front turn is seen up close
    ph.append(turns); V, F, U = [], [], []; a0 = -1.75
    for i, t in enumerate(ph):
        a = a0 + 2 * math.pi * t; er = Vector((math.cos(a), 0, math.sin(a))); eb = Vector((0, 1, 0)); c = er * R + Vector((0, p * t, 0))
        for k in range(3): b = 2 * math.pi * k / 3 + .5; q = c + (er * math.cos(b) + eb * math.sin(b)) * r * 1.18; V.append(q)
    for i in range(len(ph) - 1):
        for k in range(3): k2 = (k + 1) % 3; F.append((i * 3 + k, (i + 1) * 3 + k, (i + 1) * 3 + k2, i * 3 + k2)); U.append([(ph[i] * .29, k * .005), (ph[i + 1] * .29, k * .005), (ph[i + 1] * .29, k * .005 + .005), (ph[i] * .29, k * .005 + .005)])
    F += [(0, 1, 2)]; U.append([(0, 0), (.004, 0), (0, .004)]); o = _mesh(name, V, F, U, ('steel',), sharp=180); return o
@prop('machine_coil', lod=1, ao=.10, ground=False, solid=False, lib='hero')
def machine_coil(): return helix(name='machine_coil')

STOCK = {  # (row, column): what is in the slots that never turn; empty coils are sold out
    (0, 0): 'mug0', (0, 1): 'mug1', (0, 2): 'mug3', (0, 4): None, (1, 0): 'key0', (1, 2): 'key2', (1, 3): None, (1, 4): 'key3', (2, 0): 'milk', (2, 1): 'milk', (2, 3): 'milk1', (2, 4): 'milk',
    (3, 0): 'moon', (3, 1): 'moon', (3, 2): 'dark', (3, 4): 'moon', (4, 0): 'slip0', (4, 2): 'slip1', (4, 3): None, (4, 4): 'slip2'}
RAIL_TILT = math.degrees(math.atan2(.0090, .0310))                    # the price rails lean back so that a standing customer can read them
def _stock():
    o = []; rnd = random.Random(1983); pitch = COIL['pitch']
    def put(ob, row, col, depth=0, rot=0, dx=0): x, y, z = item_place(row, col); o.append(K.xform(ob, (x + dx, y + depth * pitch, z), (0, 0, rot)))
    for (r, c), k in STOCK.items():
        if k is None: continue
        if k[:3] == 'mug': d = int(k[3]); put(mug(d, (((-.55, 1.0),), ((.50, 1.15),), (), ((.62, .9),))[d], (.22, -.30, 0, .04)[d]), r, c, 0, rnd.uniform(-5, 5)); put(mug((d + 1) % 4, (), rnd.uniform(0, 1.5), False), r, c, 1)
        elif k[:3] == 'key': d = int(k[3]); put(key_tag(d, True, d + 5), r, c, 0); put(key_tag(4, False), r, c, 1, rnd.uniform(-9, 9), -.014)
        elif k[:4] == 'milk': put(milk(), r, c, 0, rnd.uniform(-6, 6)); (put(milk(), r, c, 1, rnd.uniform(-5, 5)) if k == 'milk' else None)
        elif k in ('moon', 'dark'): put(moon(k == 'moon'), r, c, 0, rnd.uniform(-9, 9)); put(moon(k == 'moon', False), r, c, 1, rnd.uniform(-6, 6))
        elif k[:4] == 'slip': d = int(k[4]); put(slipper(('tartan_a', 'felt', 'tartan_a')[d], (1.0, .66, .97)[d], d == 2, d), r, c, 0, (-3, 5, 4)[d]) if d != 1 else o.append(K.xform(slipper('felt', .64), (COL_X[c] + .004, COIL['y'] + .080, SHELF_Z[r] + .0012), (0, 0, 6)))
    return o

@prop('machine_interior', lod=1, ao=.16, ground=False, solid=False, lib='hero')
def machine_interior():
    """Everything behind the glass except the five live slots (see LIVE): lining, trays with price rails, coils, goods and lights."""
    o = []; x0, x1, z0, z1 = WIN; y0, y1 = PANE_Y + PANE_T + .004, .200; e = lambda ob, s: enamel(ob, s)
    def grid(place, a, b, seed):
        V = [place(u, v) for v in b for u in a]; n = len(a); return e(_mesh('lining', V, [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(len(b) - 1) for i in range(n - 1)], None, smooth=False), seed)
    lin = lambda a, b, n: [a + (b - a) * i / n for i in range(n + 1)]; zs = sorted([z0 + .004] + [z for z in SHELF_Z] + [z - .06 for z in SHELF_Z] + [z1 + .004]); ys = [y0, -.36, -.30, -.22, -.12, 0, y1]
    o += [grid(lambda u, v: (x0 + .0005, -u, v), [-y for y in ys[::-1]], zs, 41), grid(lambda u, v: (x1 - .0005, u, v), ys, zs, 42), grid(lambda u, v: (u, y1, v), lin(x0, x1, 5), zs, 43)]
    o.append(grid(lambda u, v: (u, -v, z1 + .004), lin(x0, x1, 5), [-y1, 0, .22, .30, -y0], 44))
    glow = lambda V: (lambda ob: uv_map(ob, lambda p, n: AT.uv('strip', .5, .5)))(_mesh('strip', V, [(0, 1, 2, 3)], None, ('hero_emit',), smooth=False))
    def strip(V): q = _mesh('strip', V, [(0, 1, 2, 3)], [[AT.uv('strip', .03, .06), AT.uv('strip', .97, .06), AT.uv('strip', .97, .94), AT.uv('strip', .03, .94)]], ('hero_emit',), smooth=False); return q
    # lights: a tube diffuser down each front corner and one along the top, all facing the goods
    zl0, zl1 = .520, 1.700; o += [strip([(x0 + .0008, y0 + .020, zl0), (x0 + .0008, y0 + .020, zl1), (x0 + .016, y0 + .002, zl1), (x0 + .016, y0 + .002, zl0)]), strip([(x1 - .016, y0 + .002, zl0), (x1 - .016, y0 + .002, zl1), (x1 - .0008, y0 + .020, zl1), (x1 - .0008, y0 + .020, zl0)])]
    # the fluorescent tube over the top shelf, in its clips
    xt, yt, zt = (x0 + x1) / 2, -.384, 1.690; tube = K.tube([(xt - .285, yt, zt), (xt + .285, yt, zt)], .013, 'hero_emit', 8, caps=False); uv_map(tube, lambda p, n: AT.uv('strip', .5 + max(-.47, min(.47, (p.x - xt) / .59)), .5 + (p.z - zt) * 22)); o.append(tube)
    for s in (-1, 1): o += [K.lathe([(.0135, 0), (.0135, .016), (.0105, .020), (0, .020)], 'alu', 8, (xt + s * .283, yt, zt), (0, 90 * s, 0)), bx(xt + s * .300 - .009, xt + s * .300 + .009, yt - .010, yt + .010, zt - .012, z1 + .004, 'plastic_white', 'u')]
    for r, z in enumerate(SHELF_Z):
        o.append(e(_mesh('tray', [(x, y, z) for y in (-.300, -.262, -.205, -.110, .020, y1) for x in lin(x0, x1, 10)], [(j * 11 + i, j * 11 + i + 1, (j + 1) * 11 + i + 1, (j + 1) * 11 + i) for j in range(5) for i in range(10)], None, smooth=False), 50 + r))
        # price rail: brown plastic extrusion that leans back, paper tags slid into it
        prof = [(-.3000, .0000), (-.3070, .0014), (-.3092, -.0008), (-.3182, -.0318), (-.3166, -.0342), (-.3000, -.0342)]; m = len(prof); V = [(x, y, z + dz) for x in (x0, x1) for y, dz in prof]
        o.append(flat(_mesh('rail', V, [(i, i + m, i + m + 1, i + 1)[::-1] for i in range(m - 1)], None, sharp=20), 'brownplastic'))
        for c in range(5): o.append(K.xform(K.quad(.0540, .0270, mat='hero', uv=AT.tag_rect(r, c)), (COL_X[c] + (r * 5 + c * 3) % 4 * .0008, -.3142, z - .0161), (-RAIL_TILT, 0, ((r * 7 + c * 5) % 5 - 2) * .35)))
        lamp = strip([(x0 + .01, -.299, z - .0300), (x1 - .01, -.299, z - .0300), (x1 - .01, -.270, z - .0300), (x0 + .01, -.270, z - .0300)][::-1]); o.append(lamp)                                                                                                            # light under the tray, for the row below
        if r == DEAD: K.set_mat(lamp, 'hero')
        o.append(_mesh('under', [(x0, -.3, z - .0285), (x1, -.3, z - .0285), (x1, y1, z - .006), (x0, y1, z - .006)][::-1], [(0, 1, 2, 3)], None, ('paint_grey',), smooth=False))
        o.append(_mesh('motors', [(x, y1 - .012 * b, z + h) for h, b in ((.018, 0), (.022, 1), (.084, 1), (.088, 0)) for x in (x0, x1)], [(0, 1, 3, 2), (2, 3, 5, 4), (4, 5, 7, 6)], None, ('paint_dark',), smooth=False))      # the drives behind every row
        for c in range(4): x = (COL_X[c] + COL_X[c + 1]) / 2; o.append(bx(x - .0008, x + .0008, -.290, .150, z, z + .046, 'alu', 'db'))
        for c in range(5):
            if (r, c) not in LIVE: ob = helix(); o.append(K.xform(ob, slot(r, c)))
    return K.join(o + _stock(), 'machine_interior')

def machine_lights():
    """The tubes as they really shine (the visible strips are only as bright as `hero_emit` allows). Used by the light bakes, group `special`.
    Returns Blender area-light objects already linked to the scene; delete them when done."""
    warm = (1.0, .765, .490); out = []; x0, x1, z0, z1 = WIN; yy = PANE_Y + PANE_T
    def area(loc, size, watts, aim):
        l = bpy.data.lights.new('machine_tube', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = size; l.energy = watts; l.color = warm; o = bpy.data.objects.new('machine_tube', l); o.location = loc
        o.rotation_euler = (Vector(aim)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o); out.append(o)
    zc, L = (z0 + z1) / 2, 1.16; area((x0 + .014, yy + .016, zc), (.020, L), 1.5, (.62, .78, 0)); area((x1 - .014, yy + .016, zc), (.020, L), 1.5, (-.62, .78, 0)); area(((x0 + x1) / 2, -.384, 1.672), (.56, .024), 2.0, (0, .30, -1))
    for r, z in enumerate(SHELF_Z):
        if r != DEAD: area(((x0 + x1) / 2, -.284, z - .0310), (.62, .022), .62, (0, .22, -1))
    return out

# ------------------------------------------------------------------ crystals
# Every crystal is a handful of convex solids, and a convex solid is a list of planes n.x <= d. That is what lets a shader follow a ray
# through it exactly (see export_hero.py). Rules that keep the triangles readable for shaders which recover the planes from the mesh alone
# (src/game/fx_gem.js): facets are wider than 1.5 mm, micro-bevels narrower than 1 mm, solids never share a vertex, never more than 24 solids.
def _facets(planes):
    """The polygon of every plane of the solid {x: n.x <= d}: [(corner, index of the plane across the edge that starts there)], None if cut away."""
    out = []; N = [n for n, _ in planes]; D = [d for _, d in planes]
    for i, n in enumerate(N):
        a = np.cross(n, (0, 0, 1) if abs(n[2]) < .9 else (1, 0, 0)); a /= np.linalg.norm(a); b = np.cross(n, a); poly = [(n * D[i] + a * x + b * y, -1) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for j, m in enumerate(N):
            if j == i or len(poly) < 3: continue
            s = [float(m @ p) - D[j] for p, _ in poly]; cut = []
            if max(s) <= 1e-9: continue
            for k, (p, e) in enumerate(poly):
                q, sp, sq = poly[(k + 1) % len(poly)][0], s[k], s[(k + 1) % len(poly)]
                if sp <= 1e-9: cut.append((p, e))
                if (sp <= 1e-9) != (sq <= 1e-9): cut.append((p + (q - p) * (sp / (sp - sq)), j if sp <= 1e-9 else e))
            poly = cut
        poly = [(p, e) for k, (p, e) in enumerate(poly) if np.linalg.norm(p - poly[(k + 1) % len(poly)][0]) > 1e-6]; out.append(poly if len(poly) > 2 else None)
    return out
def _solid(planes, bevel=.00075, sharp=(), least=8):
    """Convex solid with a micro-bevel of that width on every edge that turns by more than `least` degrees, except those
    of the planes listed in `sharp`.     Returns (polygons, is it a bevel, planes of the true facets)."""
    planes = [(np.asarray(n, float) / np.linalg.norm(n), float(d) / np.linalg.norm(n)) for n, d in planes]; F = _facets(planes); cuts = []
    for i, f in enumerate(F):
        for p, j in f or ():
            if j <= i or not bevel or i in sharp or j in sharp: continue
            n = planes[i][0] + planes[j][0]; half = math.acos(max(-1, min(1, planes[i][0] @ planes[j][0]))) / 2
            if half > math.radians(least / 2): n /= np.linalg.norm(n); cuts.append((n, n @ p - bevel / 2 * math.tan(half)))
    true = [planes[i] for i, f in enumerate(F) if f]; G = _facets(true + cuts); return [[p for p, _ in g] for g in G if g], [k >= len(true) for k, g in enumerate(G) if g], true
def gem(name, solids, mat):
    """Mesh from [_solid(...)]. Facets are flat. UV.x = 1 on micro-bevels, 0 on facets; UV.y = height, 0..1. The face attribute `part` numbers
    the solids, and the object property `solids` carries their planes [nx, ny, nz, d] to export_hero.py."""
    V, F, U, part = [], [], [], []; z = [q[2] for polys, _, _ in solids for g in polys for q in g]; z0, z1 = min(z), max(z)
    for k, (polys, bevels, _) in enumerate(solids):
        weld = {}
        for g, b in zip(polys, bevels):
            ids = []
            for q in g:
                i = weld.setdefault(tuple(np.round(q * 2e5).astype(int).tolist()), len(V))
                if i == len(V): V.append(tuple(map(float, q)))
                if i not in ids: ids.append(i)
            if len(ids) > 2: F.append(ids); U.append([(float(b), float((V[i][2] - z0) / (z1 - z0))) for i in ids]); part.append(k)
    o = _mesh(name, V, F, U, (mat,), smooth=False); o.data.attributes.new('part', 'INT', 'FACE').data.foreach_set('value', part); o['solids'] = [[[*map(float, n), float(d)] for n, d in s] for _, _, s in solids]; return o
def _axes(d):
    """Unit vector along d and two more that complete it to a right-handed frame (u, v, along)."""
    a = np.asarray(d, float); a = a / np.linalg.norm(a); u = np.cross((0, 1, 0) if abs(a[1]) < .9 else (1, 0, 0), a); u /= np.linalg.norm(u); return u, np.cross(a, u), a

def shard(rnd, foot, along, length, width, flat=.7, sides=6, taper=3.0, point=62, tail=.18, bevel=.00075):
    """A splinter of ice: an uneven prism that narrows towards a lopsided point; its other end is a blunt point too."""
    u, v, a = _axes(along); foot = np.asarray(foot, float); tip = foot + a * length; P = []; turn = rnd.uniform(0, 6.28); tp = math.radians(taper)
    for k in range(sides):
        f = turn + 2 * math.pi * (k + rnd.uniform(-.18, .18)) / sides; c = u * math.cos(f) + v * math.sin(f); r = width / 2 * math.hypot(math.cos(f - turn), flat * math.sin(f - turn)) * rnd.uniform(.88, 1.10)
        n = c * math.cos(tp) + a * math.sin(tp); P.append((n, n @ (foot + c * (r + length * .5 * math.tan(tp)))))                    # r is the half width at half length
    for end, o, b0, m in ((tip, a, point, 3), (foot - a * length * tail * .2, -a, 48, 3)):
        t2 = rnd.uniform(0, 6.28)
        for k in range(m): f = t2 + 2 * math.pi * (k + rnd.uniform(-.22, .22)) / m; b = math.radians(b0 + rnd.uniform(-12, 9)); n = o * math.cos(b) + (u * math.cos(f) + v * math.sin(f)) * math.sin(b); P.append((n, n @ end))
    return _solid(P, bevel)
def _hull(points):
    """Planes around a small set of points: every triple that has all others behind it."""
    P = [np.asarray(q, float) for q in points]; out = []
    for i in range(len(P)):
        for j in range(i + 1, len(P)):
            for k in range(j + 1, len(P)):
                n = np.cross(P[j] - P[i], P[k] - P[i]); l = np.linalg.norm(n)
                if l < 1e-10: continue
                n = n / l; h = [float(n @ q - n @ P[i]) for q in P]
                if min(h) < -1e-7 and max(h) > 1e-7: continue
                n = n if max(h) <= 1e-7 else -n; d = max(float(n @ q) for q in P)
                if not any(n @ m > 1 - 1e-7 and abs(d - e) < 1e-7 for m, e in out): out.append((n, d))
    return out

def _arrival():
    """0: frost that grew overnight. One long blade of clear ice, shorter ones crowding against it, needles where they meet."""
    rnd = random.Random(1403); polar = lambda az, el: (lambda e, z: np.array((math.cos(e) * math.cos(z), math.cos(e) * math.sin(z), math.sin(e))))(math.radians(el), math.radians(az)); o = [shard(rnd, (.002, 0, -.088), (.06, .03, 1), .200, .042, .62, 6, 2.0, 67)]
    #            azimuth, elevation, foot x, y, z, length, width
    for az, el, x, y, z, l, w in ((205, 77, -.019, -.007, -.080, .142, .031), (330, 71, .017, -.013, -.078, .112, .029), (75, 74, .006, .019, -.080, .096, .026), (150, 57, -.012, .010, -.074, .080, .022), (18, 46, .010, .002, -.070, .076, .021), (262, 34, .000, -.010, -.066, .058, .018), (120, -52, -.004, .006, -.056, .050, .018)):
        o.append(shard(rnd, (x, y, z), polar(az, el), l, w, rnd.uniform(.55, .78), 6 if l > .09 else 5, 3.0, 65))
    for k in range(8): d = polar(45 * k + rnd.uniform(-16, 16), rnd.uniform(-38, 40)); o.append(shard(rnd, np.array((0, 0, -.066)) + d * .012, d, rnd.uniform(.030, .044), .0082, .8, 4, 5, 66, bevel=0))
    return o
def lobe(rnd, top, r, tip, squash, rings, turn):
    """Faceted drop: planes touching the hull of a ball `top` (radius r, scaled per axis by squash) and the point `tip`, in staggered rings of (latitude, facets)."""
    P = []; q = np.asarray(squash, float); top, tip = np.asarray(top, float), np.asarray(tip, float)
    for i, (lat, n) in enumerate(rings):
        for k in range(n):
            f = turn + 2 * math.pi * (k + (.5 if i & 1 else 0) + rnd.uniform(-.06, .06)) / n; b = math.radians(lat + rnd.uniform(-2, 2)); m = np.array((math.cos(b) * math.cos(f), math.cos(b) * math.sin(f), math.sin(b)))
            P.append((m, max(m @ top + r * np.linalg.norm(m * q), m @ tip + .0030)))
    return _solid(P)
def _duty():
    """1: a heart, more or less. Two unequal drops grown together at the point, with a cleft between them that goes most of the way down."""
    rnd = random.Random(7); rings = ((90, 1), (60, 6), (30, 7), (4, 8), (-20, 8), (-38, 6)); tip = (.005, .001, -.084)
    return [lobe(rnd, (-.0170, .007, .040), .0430, tip, (.82, .76, 1.0), rings, .2), lobe(rnd, (.0310, -.014, .022), .0300, tip, (.80, .86, 1.0), rings, .9)]
def _layover():
    """2: a lantern folded out of amber leaves. Two rings of seven thin blades lean over each other around nothing."""
    o = []; n = 7; w, h = .0190, .1040; lean, ridge = math.radians(23.5), math.radians(5.5)
    for tier in (1, -1):
        for k in range(n):
            f = 2 * math.pi * (k + (.5 if tier < 0 else 0)) / n; c, s = math.cos(f), math.sin(f); out, side = np.array((c, s, 0)), np.array((-s, c, 0)); yaw = math.radians(24) * tier
            side, out = side * math.cos(yaw) + out * math.sin(yaw), out * math.cos(yaw) - side * math.sin(yaw); up = np.array((0, 0, tier)) * math.cos(lean) - out * math.sin(lean); face = np.cross(side, up); face = face * np.sign(face @ out)
            at = np.array((c, s, 0)) * (.0500 if tier > 0 else .0455) - np.array((0, 0, tier * .0030)); leaf = [at + side * x * tier + up * y for x, y in ((-w * .62, 0), (w * .70, .003), (w, .040), (w * .18, h), (-w * .92, .046))]; mid = sum(leaf) / 5; P = [(-face, -face @ (at - face * .0016))]
            for a, b in zip(leaf, leaf[1:] + leaf[:1]): m = np.cross(b - a, face); m = m * np.sign(m @ (a - mid)); P.append((m, m @ a))
            for g in (1, -1): m = face * math.cos(ridge) + side * g * math.sin(ridge); P.append((m, m @ (at + face * .0028)))                                      # the outside is ground to a low ridge
            o.append(_solid(P))
    return o
def _screening():
    """3: the same block twice, in almost the same place. The scanner could not decide which one was there."""
    o = []; half = (.0330, .0410, .0770)
    for shift, yaw, tx, ty in (((-.0045, .0030, -.0055), -8.0, 3.2, -2.4), ((.0045, -.0030, .0055), 8.0, -3.4, 2.6)):
        R = np.array(Matrix.Rotation(math.radians(yaw), 3, 'Z') @ Matrix.Rotation(math.radians(tx), 3, 'X') @ Matrix.Rotation(math.radians(ty), 3, 'Y')); P = []; t = np.array(shift)
        for m in ((x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if x or y or z):
            k = sum(map(abs, m)); cut = (0, 0, .0085, .0215)[k]; m = np.array(m, float); d = sum(abs(a) * b for a, b in zip(m, half)) - cut; n = R @ m; P.append((n, d + n @ t))                      # faces, cut edges, cut corners
        o.append(_solid(P))
    return o
def _departure():
    """4: two strands that wind around a needle and close on it at both ends. Neighbouring pieces of a strand share a cross-section, give or take .5 mm."""
    n, turns, H = 11, 1.75, .238; o = []; swell = lambda t, p: max(0, math.sin(math.pi * min(1, max(0, t)))) ** p
    for strand in (0, 1):
        def section(t, slip):
            a = 2 * math.pi * turns * t + math.pi * strand; q = lambda s: (lambda b, r: np.array((r * math.cos(b), r * math.sin(b), H * (s - .5))))(2 * math.pi * turns * s + math.pi * strand, .0165 * swell(s, .62)); d = q(min(1, t + .01)) - q(max(0, t - .01)); d /= np.linalg.norm(d)
            out = np.array((math.cos(a), math.sin(a), 0)); out -= d * (out @ d); out /= np.linalg.norm(out); b = np.cross(d, out); r = .0017 + .0058 * swell(t, .8); c = q(t) + d * slip
            return [c + (out * math.cos(2 * math.pi * i / 5) + b * math.sin(2 * math.pi * i / 5) * 1.12) * r for i in range(5)], d
        for k in range(n):
            (A, d0), (B, d1) = section(k / n, -.0005), section((k + 1) / n, .0005); P = _hull(A + B); caps = [i for i, (m, d) in enumerate(P) if all(abs(m @ q - d) < 1e-6 for q in A) or all(abs(m @ q - d) < 1e-6 for q in B)]; o.append(_solid(P, sharp=caps, least=25))
    return o + [_solid([((math.cos(f), math.sin(f), s * .0290), .0034) for f in [math.pi / 2 * i + .5 for i in range(4)] for s in (1, -1)])]

CRYSTAL = [(_arrival, 'glass_blue'), (_duty, 'glass_rose'), (_layover, 'glass_amber'), (_screening, 'glass_blue'), (_departure, 'glass_green')]
def _crystal(k): return gem(f'crystal_{k}', CRYSTAL[k][0](), CRYSTAL[k][1])

def _cut(k):
    """What the Machine makes of crystal k: a stone cut to the socket, 46 mm across the flats, that still remembers its shape.
    Same origin and orientation as `machine_socket`: the opening is the plane y = 0 and the stone looks towards -Y."""
    rnd = random.Random(60 + k); side = lambda f, lat=0.0: np.array((math.cos(lat) * math.cos(f), -math.sin(lat), math.cos(lat) * math.sin(f)))
    def stone(rows, A=.0231, front_=.0115, table=.93, turn=0.0, at=(0, 0, 0), extra=()):
        """A = half width across the flats; rows = (facets, t, phase, wobble), all in degrees, touch a dome of height front_: t = 0 at the girdle, 90 on top."""
        P = [(side(math.radians(30 + 60 * i) + turn), A) for i in range(6)]
        for i in range(6): lat = math.radians(-54); P.append((side(math.radians(30 + 60 * i) + turn, lat), math.cos(lat) * A))              # back facets start in the plane of the opening
        P.append((np.array((0., 1., 0.)), .0124)); hidden = range(6, 13)
        for n, t, phase, wobble in rows:
            for i in range(n): u = math.radians(t + rnd.uniform(-1, 1) * wobble); lat = math.atan2(math.sin(u) * A, math.cos(u) * front_); P.append((side(math.radians(phase + 360 * i / n) + turn, lat), math.cos(lat) * A * math.cos(u) + math.sin(lat) * front_ * math.sin(u)))
        P += [(np.array((0., -1., 0.)), front_ * table), *extra]; return _solid([(n, d + float(n @ np.array(at, float))) for n, d in P], bevel=.0006, sharp=hidden)
    if k == 0: return [stone([(6, 16, 30, 3), (6, 44, 0, 7), (3, 66, 20, 5)])]                                                          # frost: six arms, every one a little different
    if k == 1:                                                                                                                      # the cleft runs down the stone, not quite straight
        cleft = lambda g, tilt, lat, d: (np.array((-g * math.cos(tilt) * math.cos(lat), -math.sin(lat), -g * math.sin(tilt) * math.cos(lat))), d); return [stone([(6, 18, 30, 0), (6, 48, 0, 0)], front_=h, extra=[cleft(g, .15, -.10, -.0005), cleft(g, .15, .72, .0052)]) for g, h in ((1, .0104), (-1, .0122))]
    if k == 2: return [stone([(6, 16, 44, 0), (6, 38, 62, 0), (6, 62, 80, 0)])]                                                         # leaves folded over each other, all leaning the same way
    if k == 3: return [stone([(6, 30, 30, 0)], A=.0208, front_=.0100 + .0012 * g, table=.80, turn=.10 * g, at=(.0011 * g, 0, -.0013 * g)) for g in (1, -1)]      # the same stone twice
    return [stone([(3, 8 + 14 * i, 30 + 40 * i, 0) for i in range(6)], front_=.0125)]                                                     # a stair that winds up to the top
def _socketed(k): return gem(f'crystal_socketed_{k}', _cut(k), CRYSTAL[k][1])
for _i in range(5):
    prop(f'crystal_{_i}', lod=1, ao=.02, ground=False, solid=False, lib='hero')(functools.partial(_crystal, _i))
    prop(f'crystal_socketed_{_i}', lod=1, ao=.02, ground=False, solid=False, lib='hero')(functools.partial(_socketed, _i))

# ------------------------------------------------------------------ assembly
def placements():
    """Instanced parts: [(prop name, (x,y,z))]."""
    p = [('machine_socket', (XC, INLAY_Y, z)) for z in SOCKET_Z] + [(f'machine_ring_{k}', (XC, INLAY_Y, z)) for k, z in enumerate(SOCKET_Z)]
    for k, (r, c) in enumerate(LIVE): p += [('machine_coil', slot(r, c)), (f'machine_item_{k}', item_place(r, c))]
    return p
def assemble(glass=False, shards=False, crystals=(), plates=None):
    """Build the whole machine in place and return its objects (for renders and for baking its light onto the hub).
    glass/shards are left out by default because bakes should let light through; crystals = ids already deposited."""
    from .registry import PROPS
    names = ['machine_body', 'machine_header', 'machine_interior', 'machine_flap', 'machine_display'] + [f'machine_plate_{i:02d}' for i in (range(len(PLATES)) if plates is None else plates)] + (['machine_glass'] if glass else []) + (['machine_shards'] if shards else [])
    out = [PROPS[n]['fn']() for n in names]
    for n, loc in placements(): out.append(K.xform(PROPS[n]['fn'](), loc))
    for k in crystals: out.append(K.xform(PROPS[f'crystal_socketed_{k}']['fn'](), (XC, INLAY_Y, SOCKET_Z[k])))
    return out
