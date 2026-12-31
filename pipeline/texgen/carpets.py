"""The two carpets. The design is drawn as flat artwork, then "tufted": every loop of yarn takes ONE colour from the artwork at
the point where it is stitched, which is what gives real contract carpet its slightly pixelled edges. The pile itself is
modelled in Blender (three twisted plies per loop, cut tufts for the lounge) and rendered straight from above to get the
true relief, the shadowed gaps and which loop each pixel belongs to.
"""
import math, os, tempfile
import numpy as np
from . import core as T
from .core import Canvas, f32, lerp, smooth, rgb8

PATCH, COLS, ROWS, SUB = 500.0, 76, 80, 1024       # mm; stitches along a row, rows; pixels. 80 rows per half metre = 6.25 mm gauge


# ------------------------------------------------------------------ the pile, from real geometry
def _yarn(path, radius, plies=3, twist=7.0, seg=7, rng=None):
    """Twisted plies along a path. Returns verts, quads."""
    P = np.asarray(path, float); T_ = np.gradient(P, axis=0); T_ /= np.linalg.norm(T_, axis=1)[:, None]; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    side = np.tile([0.0, 1.0, 0.0], (len(P), 1)); side -= T_ * (side * T_).sum(1)[:, None]; side /= np.linalg.norm(side, axis=1)[:, None]; up = np.cross(T_, side); V, F = [], []
    for k in range(plies):
        a = 2 * math.pi * (s / twist + k / plies) + rng.uniform(-.3, .3); c = P + (side * np.cos(a)[:, None] + up * np.sin(a)[:, None]) * radius * .50; base = sum(map(len, V)); r = radius * .60 * (1 + rng.normal(0, .05, len(P)))
        for i in range(seg): b = 2 * math.pi * i / seg; V.append(c + (side * math.cos(b) + up * math.sin(b)) * r[:, None])
        n = len(P); F += [[base + i * n + j, base + ((i + 1) % seg) * n + j, base + ((i + 1) % seg) * n + j + 1, base + i * n + j + 1] for i in range(seg) for j in range(n - 1)]
    return np.concatenate(V), F

def _loop(rng):
    """One uncut loop, about 6 mm high, leaning a little."""
    t = np.linspace(0, math.pi, 15); lean = rng.normal(0, .55, 2); h = 5.4 * rng.uniform(.86, 1.10); w = 2.6 * rng.uniform(.9, 1.12)
    x = -np.cos(t) * w; z = h * np.sin(t) ** .55; return _yarn(np.stack([x + lean[0] * z / h, lean[1] * z / h + rng.normal(0, .25) * np.sin(2 * t), z], 1), 2.78 * rng.uniform(.93, 1.05), twist=9.0, rng=rng)

def _tuft(rng):
    """One cut tuft: the yarn bursts open at the tip into a small brush."""
    V, F = [], []
    for k in range(13):
        a = 2.4 * k + rng.uniform(-.3, .3); r = 3.35 * math.sqrt(k / 13); tip = np.array([math.cos(a), math.sin(a)]) * r + rng.normal(0, .35, 2); h = 6.6 * rng.uniform(.88, 1.05); base = tip * .35
        z = np.array([0, .45, .8, .96, 1.0]) * h; q = np.array([1, 1, 1, .74, 0]) * 1.12 * rng.uniform(.82, 1.1); f = np.array([0, .4, .85, .97, 1.0])[:, None]; c = base + (tip - base) * f; off = len(V)
        for i in range(5):
            for j in range(6): b = 2 * math.pi * j / 6; V.append((c[i, 0] + q[i] * math.cos(b), c[i, 1] + q[i] * math.sin(b), z[i]))
        F += [[off + i * 6 + j, off + i * 6 + (j + 1) % 6, off + (i + 1) * 6 + (j + 1) % 6, off + (i + 1) * 6 + j] for i in range(4) for j in range(6)]
    return np.array(V), F

def pile(kind, cache=None):
    """Render one half-metre patch of pile (wrap-around). dict(sx, sy slopes; seen 0..1 sky visibility; z mm; stitch ids: col, row)."""
    f = cache and os.path.join(cache, f'pile_{kind}.npz')
    if f and os.path.exists(f): return dict(np.load(f))
    import bpy
    rng = np.random.default_rng(dict(loop=5, cut=6)[kind]); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; mats = {}
    m = bpy.data.materials.new('probe'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N, L = nt.nodes.new, nt.links.new; em = N('ShaderNodeEmission'); L(em.outputs[0], N('ShaderNodeOutputMaterial').inputs[0])
    geo, info, ao, comb, comb2 = N('ShaderNodeNewGeometry'), N('ShaderNodeObjectInfo'), N('ShaderNodeAmbientOcclusion'), N('ShaderNodeCombineXYZ'), N('ShaderNodeCombineXYZ'); ao.samples = 6; ao.inputs['Distance'].default_value = 16
    sn, sl, sp = (N('ShaderNodeSeparateXYZ') for _ in range(3)); L(geo.outputs['Normal'], sn.inputs[0]); L(info.outputs['Location'], sl.inputs[0]); L(geo.outputs['Position'], sp.inputs[0])
    L(sn.outputs[0], comb.inputs[0]); L(sn.outputs[1], comb.inputs[1]); L(ao.outputs['AO'], comb.inputs[2]); L(sl.outputs[0], comb2.inputs[0]); L(sl.outputs[1], comb2.inputs[1]); L(sp.outputs[2], comb2.inputs[2])
    def mesh(V, F, name): me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], F); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.materials.append(m); return me
    kinds = [mesh(*(_loop if kind == 'loop' else _tuft)(rng), f'{kind}{i}') for i in range(24)]; dx, dy = PATCH / COLS, PATCH / ROWS; jit = rng.normal(0, 1, (ROWS, COLS, 4)); pick = rng.integers(0, 24, (ROWS, COLS))
    for r in range(-3, ROWS + 3):
        for c in range(-3, COLS + 3):
            j = jit[r % ROWS, c % COLS]; o = bpy.data.objects.new('t', kinds[pick[r % ROWS, c % COLS]]); o.location = ((c + .25 + .5 * (r % 2) + .10 * j[0]) * dx, PATCH - (r + .5 + .09 * j[1]) * dy, 0)
            o.rotation_euler = (0, 0, (.16 if kind == 'loop' else 2.0) * j[2]); o.scale = (1, 1, 1 + .07 * j[3]); sc.collection.objects.link(o)
    back = bpy.data.objects.new('b', mesh(np.array([(-40, -40, .4), (540, -40, .4), (540, 540, .4), (-40, 540, .4)], float), [[0, 1, 2, 3]], 'back')); sc.collection.objects.link(back)
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.clip_end = 100; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    R = sc.render; R.engine = 'CYCLES'; R.threads_mode = 'FIXED'; R.threads = 2; R.image_settings.file_format = 'OPEN_EXR'; R.image_settings.color_depth = '32'; sc.cycles.use_denoising = False; sc.cycles.pixel_filter_type = 'BOX'; sc.cycles.max_bounces = 0; sc.view_settings.view_transform = 'Raw'
    H = SUB // 2; cam.ortho_scale = PATCH / 2; R.resolution_x = R.resolution_y = H; out = np.zeros((2, SUB, SUB, 3), f32); tmp = os.path.join(tempfile.gettempdir(), f'_pile_{os.getpid()}.exr')
    for p, (src, spp, width) in enumerate(((comb, 12, 1.0), (comb2, 1, .01))):                     # averaged shape first, then exact ids from pixel centres
        for l in list(em.inputs[0].links): nt.links.remove(l)
        L(src.outputs[0], em.inputs[0]); sc.cycles.samples = spp; sc.cycles.filter_width = width
        for qy in (0, 1):
            for qx in (0, 1):
                co.location = (PATCH * (.25 + .5 * qx), PATCH * (.75 - .5 * qy), 40); R.filepath = tmp; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(tmp); im.colorspace_settings.name = 'Non-Color'
                a = np.empty(H * H * 4, f32); im.pixels.foreach_get(a); bpy.data.images.remove(im); out[p, qy * H:(qy + 1) * H, qx * H:(qx + 1) * H] = a.reshape(H, H, 4)[::-1, :, :3]
    os.remove(tmp); nx, ny, seen = np.moveaxis(out[0], 2, 0); nz = np.sqrt(np.maximum(1 - nx * nx - ny * ny, .04)); lx, ly, z = np.moveaxis(out[1], 2, 0)
    row = np.floor((PATCH - ly) / dy).astype(np.int32) % ROWS; col = np.floor(lx / dx - .5 * (row % 2)).astype(np.int32) % COLS
    d = dict(sx=-nx / nz, sy=ny / nz, seen=seen, z=z, col=col, row=row)                              # slopes with y down, like core.slopes
    if f: np.savez(f, **d)
    return d


# ------------------------------------------------------------------ artwork
def _arc(ra, c, R, w, a0, a1, fill=255):
    a = np.radians(np.linspace(a0, a1, max(6, int(abs(a1 - a0) / 3)))); C_, S_ = np.cos(a), np.sin(a); ro, ri = R + w / 2, R - w / 2
    ra.polygon([(c[0] + ro * x, c[1] + ro * y) for x, y in zip(C_, S_)] + [(c[0] + ri * x, c[1] + ri * y) for x, y in zip(C_[::-1], S_[::-1])], fill)

TURNS, SWAP = (315, 225, 270, 225, 45, 90, 90, 45, 45, 0, 135, 45, 270, 270, 180, 315), (0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0)
def gate_artwork(cv, turns=TURNS, swap=SWAP):
    """Swooshes, rings and dashes: the carpet every airport bought in 1994. Sixteen motifs on a half-drop lattice, turned in
    45 degree steps. The order of turns and colourways was found by annealing: it is the one with the least contrast at
    scales above half a metre, so the two-metre repeat has neither holes nor knots for the eye to find again."""
    L = {k: cv.raster() for k in ('teal', 'slate', 'ochre', 'burgundy', 'pale', 'shade')}
    for k in range(16):
        i, j = k % 4, k // 4; c = (500 * i + (250 if j % 2 else 0) + 125, 500 * j + 125); t = turns[k]; s = (1.0, .78)[(i + j) % 2]; A, B, C_, D = ('teal', 'slate', 'ochre', 'burgundy') if not swap[k] else ('slate', 'teal', 'burgundy', 'ochre')
        _arc(L[A], c, 265 * s, 66 * s, t, t + 168); _arc(L[B], c, 336 * s, 30 * s, t + 40, t + 248); _arc(L[C_], c, 214 * s, 12.5, t - 14, t + 112)
        for q in range(6): _arc(L[D], c, 384 * s, 18, t + 182 + q * 13, t + 189.6 + q * 13)
        u = np.array([math.cos(math.radians(t + 30)), math.sin(math.radians(t + 30))]); v = np.array([-u[1], u[0]]); o = np.array(c) - u * 62 * s       # runway threshold: four parallel bars
        for q in range(4): m = o + v * (q - 1.5) * 34 * s; L['pale'].polygon([m - u * 42 * s - v * 9 * s, m + u * 42 * s - v * 9 * s, m + u * 42 * s + v * 9 * s, m - u * 42 * s + v * 9 * s], 255)
    for y in range(0, 2000, 125):                                   # tone-on-tone diagonal hatching fills the quiet ground
        for x in range(0, 2000, 125):
            if (x // 125 + 2 * (y // 125)) % 5 < 2: q = 34; ox, oy = x + 40, y + 60; L['shade'].polygon([(ox, oy), (ox + 13, oy), (ox + 13 + q, oy + q * 1.6), (ox + q, oy + q * 1.6)], 255)
    return {k: v.array() > 127 for k, v in L.items()}


def _leaf(p0, p1, bend, width, n=18, blunt=.0):
    """A blade from p0 to p1: quadratic spine pushed sideways by `bend`, full in the middle, pointed at the tip."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float); d = p1 - p0; q = np.array([-d[1], d[0]]); t = np.linspace(0, 1, n)[:, None]; m = (p0 + p1) / 2 + q * bend; c = p0 * (1 - t) ** 2 + m * 2 * t * (1 - t) + p1 * t * t
    g = np.gradient(c, axis=0); g /= np.linalg.norm(g, axis=1)[:, None] + 1e-9; w = (np.sin(np.pi * t ** .8) * (1 - blunt) + blunt * (1 - t) ** .5) * width / 2; o = np.stack([-g[:, 1], g[:, 0]], 1) * w; return np.concatenate([c + o, (c - o)[::-1]])

def lounge_artwork(cv, W=500.0, H=2000 / 3):
    """A damask for people who are waiting: where the pomegranate used to be there is a globe with its meridians, where the
    acanthus was there are pilot's wings, and the finial is a very small aircraft climbing straight up."""
    L = {k: cv.raster() for k in ('shade', 'motif', 'body', 'line')}
    def put(layer, P, o, mirror=True):
        P = np.asarray(P, float) * (1, -1)                                                       # drawn with y up
        for s in ((1, -1) if mirror else (1,)):
            for k_ in L: L[k_].polygon(P * (s, 1) + o, 255 if k_ == layer else 0)                    # painter's order: the last shape wins
    y = np.linspace(-H / 2, H / 2, 61)
    for k in range(24):
        o = np.array([W * (k % 4) + (W / 2 if (k // 4) % 2 else 0), H / 2 * (k // 4)]) + (130, 90)
        # wings: eight feathers a side, long and low at the front, short and steep behind the globe
        for q in range(7):
            a = math.radians(4 + q * 13.5); r = 200 - q * 13; root = np.array([58 * math.cos(a * .8 + .1), 58 * math.sin(a * .8 + .1) - 4]); put('motif', _leaf(root, root + np.array([math.cos(a), math.sin(a)]) * (r - 58), -.20 + .015 * q, 19 - q * .8), o)
        for q in range(3): a = math.radians(-14 - q * 24); put('motif', _leaf((40, -12 - q * 12), (40 + math.cos(a) * (112 - q * 14), -12 - q * 12 + math.sin(a) * (112 - q * 14)), .24, 18), o)
        put('motif', _leaf((0, -52), (0, -176), 0, 30), o, False); put('motif', _leaf((9, -58), (58, -148), .24, 21), o); put('motif', _leaf((16, -60), (92, -106), .26, 17), o)
        # globe: only its meridians, because a stitch is 6 mm and anything finer turns to crumbs
        d = np.radians(np.linspace(0, 360, 64)); disc = np.stack([np.cos(d), np.sin(d)], 1)
        put('shade', disc * 72, o, False); put('line', disc * 64, o, False); put('body', disc * 52, o, False); put('line', disc * (34, 58), o, False); put('body', disc * (21, 54), o, False)
        # aircraft, seen from above, nose up
        z = np.array([0, 176]); put('line', np.array([(0, 66), (6, 58), (10, 44), (10, -40), (6, -58), (-6, -58), (-10, -40), (-10, 44), (-6, 58)]) + z, o, False)
        put('line', np.array([(8, 26), (68, -14), (68, -27), (8, -8)]) + z, o); put('line', np.array([(6, -36), (31, -53), (31, -63), (6, -52)]) + z, o)
        # ogee lattice: a pair of contrails with small leaves
        x = W / 4 * (1 + np.cos(2 * math.pi * y / H)); T_ = np.gradient(np.stack([x, y], 1), axis=0); T_ /= np.linalg.norm(T_, axis=1)[:, None]; N_ = np.stack([-T_[:, 1], T_[:, 0]], 1); c = np.stack([x, y], 1)
        for off, w in ((-9, 7), (9, 7)): put('line', np.concatenate([c + N_ * (off + w / 2), (c + N_ * (off - w / 2))[::-1]]), o)
        for q in range(7, 55, 6):
            for sd in (-1, 1): p = c[q] + N_[q] * sd * 14; put('motif', _leaf(p, p + (T_[q] * .72 * np.sign(30.5 - q) + N_[q] * sd * .70) * 44, .16 * sd * np.sign(30.5 - q), 16), o)
    return {k: v.array() > 127 for k, v in L.items()}


# ------------------------------------------------------------------ tufting
def _stitches(piles, n):
    """Lay the half-metre patches over the two-metre sheet; give every pixel the (row, col) of its stitch on the whole sheet."""
    k = 4; out = {}
    for key, d in piles.items():
        t = {q: np.tile(d[q], (k, k)) for q in ('sx', 'sy', 'seen', 'z')}; m = d['z'].shape[0]; R, C = np.tile(d['row'], (k, k)), np.tile(d['col'], (k, k)); big = np.arange(n) // m
        # a loop that leans over the patch border belongs to the neighbouring patch: decide by which end of the numbering it carries
        rr, cc = np.indices((n, n)); fr, fc = (rr % m) / m * ROWS, (cc % m) / m * COLS; R = R + ROWS * (big[:, None] + np.round((fr - R) / ROWS).astype(int)); C = C + COLS * (big[None, :] + np.round((fc - C) / COLS).astype(int))
        gap = t['z'] < .45                                             # between the rows you see the backing: colour it like the stitch next to it
        R[gap] = (rr[gap] / n * ROWS * k).astype(int); C[gap] = (cc[gap] / n * COLS * k - .5 * (R[gap] % 2)).round().astype(int)
        t['row'], t['col'] = R % (ROWS * k), C % (COLS * k); out[key] = t
    return out

def _tuft_colours(cv, art, order, palette, spread_, blend=()):
    """One yarn colour per stitch. `order` paints layers bottom to top; `blend` pairs mix stitch by stitch where they cross,
    the way a loom fakes transparency with two yarns."""
    R, C = ROWS * 4, COLS * 4; r, c = np.indices((R, C)); m = len(next(iter(art.values()))); y = ((r + .5) / R * m).astype(int) % m; x = ((c + .5 + .5 * (r % 2)) / C * m).astype(int) % m
    g = palette['ground']; w = np.array([k[1] for k in g]); col = np.array([k[0] for k in g], f32)[cv.rng.choice(len(g), (R, C), p=w / w.sum())]; hit = {k: a[y, x] for k, a in art.items()}; twill = (c + r) % 3 == 0
    for k in order:
        m = hit[k]
        for a, b in blend:
            if k == a: m = m & ~(hit[b] & twill)
        y_ = palette[k]; w = np.array([q[1] for q in y_]); pick = np.array([q[0] for q in y_], f32)[cv.rng.choice(len(y_), (R, C), p=w / w.sum())]; col = np.where(m[..., None], pick, col)
    return col * np.clip(cv.rng.normal(1, spread_, (R, C, 1)), .6, 1.5).astype(f32), hit

def _seams(cv, step=500.0):
    """The joints between carpet tiles: distance in mm to the nearest one, slightly wandering, and a random number per tile."""
    X, Y = cv.xy(); w = cv.noise(20, 200, 1) * .35; dx = np.abs((X + step / 2) % step - step / 2 + w); dy = np.abs((Y + step / 2) % step - step / 2 + w[::-1]); k = round(cv.mm / step); lay = cv.rng.normal(0, 1, (k, k, 3)).astype(f32); lay -= lay.mean((0, 1))
    return np.minimum(dx, dy), lay[(Y // step).astype(int) % k, (X // step).astype(int) % k]

def carpet_gate(cache=None, n=4096):
    cv = Canvas(n, 2000.0, 1994); art = gate_artwork(Canvas(2000, 2000.0, 1)); P = _stitches(dict(loop=pile('loop', cache)), n)['loop']
    pal = dict(ground=[(rgb8(76, 89, 111), 6), (rgb8(64, 76, 97), 3), (rgb8(104, 117, 134), 1.2), (rgb8(53, 61, 78), .8)], shade=[(rgb8(59, 70, 91), 5), (rgb8(51, 60, 78), 2)], teal=[(rgb8(52, 133, 137), 5), (rgb8(43, 117, 123), 2), (rgb8(80, 150, 152), 1)],
               slate=[(rgb8(130, 144, 160), 5), (rgb8(114, 127, 144), 2), (rgb8(148, 160, 173), 1)], ochre=[(rgb8(208, 166, 92), 4), (rgb8(190, 148, 78), 2)], burgundy=[(rgb8(150, 62, 78), 4), (rgb8(130, 52, 68), 2)], pale=[(rgb8(118, 132, 148), 3), (rgb8(106, 120, 136), 1)])
    col, _ = _tuft_colours(cv, art, ('shade', 'slate', 'teal', 'pale', 'burgundy', 'ochre'), pal, .075, blend=(('teal', 'slate'),)); a = col[P['row'], P['col']]
    return _finish_carpet(cv, a, P, grime=rgb8(128, 124, 117), wear=1.0)

def _finish_carpet(cv, a, P, grime, wear, relief=.8, joints=.24):
    seam, lay = _seams(cv); traffic = cv.noise(150, 900, 1.4); mottle = cv.noise(25, 160, .8); flat = smooth(-.2, 1.8, traffic + .35 * mottle) * wear
    seen = P['seen']; seen = lerp(seen, np.minimum(1, seen * 1.12 + .06), flat)                       # walked-on pile is pressed together: fewer deep gaps
    dirt = np.clip(.13 + .05 * traffic + .04 * mottle, .02, .34) * wear + .10 * np.clip(.6 - P['z'] / 9, 0, 1); a = lerp(a, grime * .72, dirt[..., None])
    a = T.in_cavity(a, seen) * (1 + .022 * lay[..., 0] + .020 * traffic * wear + .022 * mottle)[..., None]
    joint = np.exp(-(seam / 1.5) ** 2) * (.75 + .25 * np.clip(mottle, -1, 1)); a = a * (1 - joints * joint)[..., None]
    k = relief * lerp(1.0, .72, flat); ro = np.clip(.97 - .10 * flat, 0, 1)
    return T.finish(cv, a, None, ro, 1024, tilt=(P['sx'] * k + .012 * lay[..., 1], P['sy'] * k + .012 * lay[..., 2]), max_slope=1.6)

def carpet_lounge(cache=None, n=4096):
    cv = Canvas(n, 2000.0, 1961); art = lounge_artwork(Canvas(2000, 2000.0, 1)); P = _stitches(dict(loop=pile('loop', cache), cut=pile('cut', cache)), n)
    pal = dict(ground=[(rgb8(118, 46, 58), 6), (rgb8(104, 40, 51), 3), (rgb8(130, 56, 66), 1.5), (rgb8(88, 34, 44), 1)], shade=[(rgb8(84, 36, 43), 1)], body=[(rgb8(116, 70, 61), 3), (rgb8(104, 62, 55), 1)], motif=[(rgb8(126, 78, 66), 5), (rgb8(112, 68, 58), 3), (rgb8(140, 90, 76), 1)], line=[(rgb8(153, 110, 85), 4), (rgb8(140, 99, 76), 2)])
    col, hit = _tuft_colours(cv, art, ('motif', 'shade', 'body', 'line'), pal, .06); looped = hit['line'] | hit['motif']                                      # plush ground, design in uncut loops
    A, B = P['cut'], P['loop']; use = looped[B['row'], B['col']] & ~((A['z'] > B['z'] + 1.5) & ~looped[A['row'], A['col']]); M = {k: np.where(use, B[k], A[k]) for k in A}; M['seen'] = np.where(use, B['seen'], np.minimum(1, A['seen'] * 1.12))
    return _finish_carpet(cv, col[M['row'], M['col']], M, grime=rgb8(110, 92, 84), wear=.6, relief=.7, joints=0)          # broadloom: no tiles, no joints
