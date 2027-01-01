"""The only tree: an old oak that has stood alone in a field all its life (docs/PART2.md, src/world/tree.js).

usage: python pipeline/field_tree.py [--only leaf,bark,tree] [--cache DIR] [--encode-only]

  leaf   four twigs with real leaves, modelled and rendered flat in Cycles   -> assets/tex/field_leaf_a.webp (albedo, alpha), field_leaf_n.webp (normal.xy, light that gets through)
  bark   a height field of interlaced ridges, .7 m square                     -> assets/tex/field_bark_a.webp (albedo, sRGB),  field_bark_n.webp (normal.xy, height)
  tree   skeleton, skin, foliage, the light in the crown, the shadow          -> assets/field.tpk, assets/tex/field_leaf_shadow.webp

`leaf` needs Blender's Python, and leaves its renders in the cache (--encode-only packs them again); the others need
any Python with numpy, scipy and Pillow. `tree` reads what `leaf` has written there. Unlike the
other models this one is built in the axes of the game: metres, y up, trunk at the origin, the sun where src/world/field_light.js has it."""
import argparse, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path.insert(0, HERE)
import numpy as np
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation
from PIL import Image
import tpak
from texgen import webp as W

TEX = os.path.join(ROOT, 'assets', 'tex'); SUN = np.array([np.sin(.42) * np.cos(.15), np.sin(.15), -np.cos(.42) * np.cos(.15)])       # as in field_light.js
CELL = .58                                                                                       # metres one twig of the atlas is wide and high
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)

# ------------------------------------------------------------------ leaves
def leaf_mesh(r, size):
    """One oak leaf along +y, stalk at the origin: round lobes that point forward, folded along the midrib, wavy at the edge. -> positions, faces, albedo, light that gets through"""
    nu, nt = 72, 35; u = np.linspace(0, 1, nu)[:, None]; t = np.linspace(-1, 1, nt)[None, :]; n = r.choice([4, 4, 5, 5]); w0 = r.uniform(.27, .32); side = np.where(t < 0, 0., r.uniform(.12, .3))
    env = np.sin(np.pi * np.clip(u, 0, 1) ** r.uniform(1.25, 1.5)) ** .8 * w0 + .018 * (1 - u) + .03 * smooth(.06, .0, abs(u - .09)); q = u * n + side
    sinus = np.abs(np.cos(np.pi * q)) ** r.uniform(2.6, 4.2); deep = r.uniform(.36, .56) * smooth(.06, .25, u) * (1 - .55 * smooth(.72, 1, u)); w = env * (1 - deep * sinus)
    x = t * w; y = u * (1 - .03) + .26 * np.abs(t) ** 1.3 * w * (1 - .5 * u); p1, p2 = r.uniform(0, 6.3, 2)
    z = np.abs(x) * r.uniform(.08, .32) - (y - .2) ** 2 * r.uniform(-.05, .34) + .028 * np.sin(q * 2 * np.pi + p1) * np.abs(t) ** 1.5 + .05 * np.sin(y * 4.4 + p2) * x / w0
    mid = np.exp(-(x / (.0125 * (1.15 - u))) ** 2); k = np.round(q - .5) + .5; off = (q - k) / n; vein = np.exp(-(off / (.0075 * (1.2 - np.abs(t)))) ** 2) * (np.abs(t) < .93) * smooth(.03, .1, u)
    fine = .5 + .5 * np.sin(off * 130 + np.abs(x) * 95 + 2 * np.sin(y * 31 + p1)) * np.sin(y * 105 - np.abs(x) * 60 + p2); blot = .5 + .5 * np.sin(x * 21 + p2 * 3) * np.sin(y * 13 + p1 * 5); z = z - .010 * mid - .006 * vein - .0015 * fine
    hue = r.uniform(0, 1); base = np.array([.068, .118, .027]) * (1 - hue) + np.array([.098, .142, .030]) * hue; base = base * r.uniform(.78, 1.15); c = base[None, None] * (.86 + .16 * fine + .16 * (blot - .5))[..., None]
    c = c + (np.array([.17, .20, .075]) - c) * np.clip(mid * .85 + vein * .5, 0, 1)[..., None]
    edge = smooth(.90, 1., np.abs(t) + .05 * blot) * r.choice([0, .25, .7], p=[.55, .3, .15]); c = c + (np.array([.16, .10, .035]) - c) * edge[..., None]                    # dry rims
    tr = (.62 + .10 * fine + .10 * (blot - .5)) * (1 - .55 * mid) * (1 - .22 * vein) * (1 - .4 * edge) * r.uniform(.85, 1.05)
    sp = 0 * u * t
    for _ in range(r.integers(0, 4)): sp = np.maximum(sp, smooth(.030, .018, np.hypot(x - r.uniform(-.2, .2), y - r.uniform(.25, .9))))                       # spots
    c = c + (np.array([.11, .07, .03]) - c) * (sp * .8)[..., None]; tr = tr * (1 - .6 * sp)
    P = np.stack([x + 0 * u, y, z], -1).reshape(-1, 3) * size; i = np.arange((nu - 1) * nt).reshape(nu - 1, nt)[:, :-1].ravel(); F = np.stack([i, i + 1, i + nt + 1, i + nt], 1)
    return P, F, c.reshape(-1, 3), np.broadcast_to(tr, (nu, nt)).ravel()

def rot(axis, a): x, y, z = unit(np.asarray(axis, float)); c, s = np.cos(a), np.sin(a); d = 1 - c; return np.array([[c + x * x * d, x * y * d - z * s, x * z * d + y * s], [y * x * d + z * s, c + y * y * d, y * z * d - x * s], [z * x * d - y * s, z * y * d + x * s, c + z * z * d]])

def stalk(P, R, col):
    """A thin round tube through the points P."""
    P = np.asarray(P, float); k = 7; T = unit(np.gradient(P, axis=0)); S = unit(np.cross(T, [0, 0, 1.])); U = np.cross(S, T); a = np.arange(k) / k * 2 * np.pi; R = np.broadcast_to(R, len(P))
    V = P[:, None] + R[:, None, None] * (np.cos(a)[None, :, None] * S[:, None] + np.sin(a)[None, :, None] * U[:, None]); i = np.arange((len(P) - 1) * k).reshape(-1, k); j = np.roll(i, -1, 1)
    return V.reshape(-1, 3), np.stack([i, j, j + k, i + k], -1).reshape(-1, 4), np.broadcast_to(col, (len(P) * k, 3)), np.full(len(P) * k, .03)

def twig(r, kind):
    """A whole twig, .55 m long, lying in the xy plane with its broken end at the origin: shoots that end in a fan of leaves, as an oak has them."""
    parts = []; brown, green = np.array([.085, .062, .042]), np.array([.10, .105, .045])
    def leaf(p, d, size, lift):
        a = np.arctan2(-d[0], d[1]); M = rot([0, 0, 1], a) @ rot([1, 0, 0], lift) @ rot([0, 1, 0], r.normal(0, .42)); s = .10 * size; S, F, c, t = stalk([[0, 0, 0], [0, s * .6, .002], [0, s * 1.12, .003]], [.0011, .0009, .0009], green * .9)
        parts.append((S @ M.T + p, F, c, t)); P, F, c, t = leaf_mesh(r, size); parts.append(((P + [0, s, .002]) @ M.T + p, F, c, t))
    def shoot(p, ang, length, rad, fan, along):
        n = 9; q = [np.array(p, float)]; a = ang
        for _ in range(n): a += r.normal(0, .07) - .05 * (a - ang); q.append(q[-1] + length / n * np.array([np.sin(a), np.cos(a), r.normal(0, .06)]))
        q = np.array(q); parts.append(stalk(q, np.linspace(rad, rad * .55, len(q)), brown * .7 + green * .3)); s = r.choice([-1, 1])
        for i in range(along):
            f = (.30 + .6 * (i + r.uniform(0, .6)) / max(along, 1)) * n; j = int(f); b = q[j] + (q[min(j + 1, n)] - q[j]) * (f - j); s = -s; e = a + s * r.uniform(.7, 1.25); leaf(b + [0, 0, r.uniform(-.01, .01)], (np.sin(e), np.cos(e)), r.uniform(.066, .100), r.normal(.05, .28))
        for i in range(fan): e = a + (i - (fan - 1) / 2) * r.uniform(.50, .72) + r.normal(0, .12); leaf(q[-1] + [0, 0, .007 * ((i * 3) % 5)], (np.sin(e), np.cos(e)), r.uniform(.082, .118) * (1 - .1 * abs(i - (fan - 1) / 2) / fan), r.normal(0, .30))
        return q
    lean = r.normal(0, .08); m = shoot((0, 0, 0), lean, .44 if kind != 3 else .40, .0036, 6, 6)
    shoots = [[(.05, -1.05, .19, 5, 3), (.10, .95, .21, 5, 3), (.22, -.75, .17, 5, 2), (.27, .75, .15, 5, 1)], [(.04, 1.05, .22, 5, 3), (.09, -.9, .22, 5, 3), (.21, .85, .17, 5, 2), (.27, -.7, .15, 4, 1)], [(.06, -1.05, .20, 5, 3), (.08, 1., .21, 5, 3), (.19, -.8, .17, 5, 2), (.26, .7, .15, 5, 1)], [(.05, .95, .22, 5, 3), (.07, -1.05, .21, 5, 3), (.18, .9, .16, 5, 1), (.22, -.8, .16, 5, 1)]][kind]
    for y, a, l, fan, along in shoots: i = int(np.argmin(abs(m[:, 1] - y))); shoot(m[i], lean + a, l, .0028, fan, along)
    return parts

def leaves(cache, seed=5):
    import bpy
    r = np.random.default_rng(seed); V, F, C, Tr = [], [], [], []; n = 0
    for k in range(4):
        parts = twig(r, k); P = np.concatenate([p[0] for p in parts]); lo, hi = P[:, 0].min(), P[:, 0].max(); s = min(1, CELL * .97 / (hi - lo), CELL * .975 / P[:, 1].max()); at = np.array([(k % 2 - .5) * CELL, (.0 if k < 2 else -1.) * CELL + .004, 0])
        dx = np.clip(0, -CELL * .485 - lo * s, CELL * .485 - hi * s); print(f'twig {k}: {len(parts)} parts, scaled {s:.2f}, moved {dx:.3f}')
        for p, f, c, t in parts: V.append(np.column_stack([p[:, 0] * s + at[0] + dx * smooth(0, .15, p[:, 1]), p[:, 1] * s + at[1], p[:, 2] * s])); F.append(f + n); C.append(c); Tr.append(t); n += len(p)
    V, F, C, Tr = map(np.concatenate, (V, F, C, Tr)); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; me = bpy.data.meshes.new('twigs'); me.from_pydata(V.tolist(), [], F.tolist()); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    for name, data in (('col', C), ('tr', np.repeat(Tr[:, None], 3, 1))): a = me.attributes.new(name, 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.column_stack([data, np.ones(len(data))]).astype(np.float32).ravel())
    ob = bpy.data.objects.new('twigs', me); sc.collection.objects.link(ob); cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 2 * CELL; co = bpy.data.objects.new('c', cam); co.location = (0, 0, 2); sc.collection.objects.link(co); sc.camera = co
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.use_denoising = False; sc.cycles.use_adaptive_sampling = False; sc.cycles.transparent_max_bounces = 40; sc.cycles.filter_width = 1.1; sc.render.threads_mode = 'FIXED'; sc.render.threads = 2; sc.render.resolution_x = sc.render.resolution_y = 1024
    sc.view_settings.view_transform = 'Raw'; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '32'; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    m = bpy.data.materials.new('m'); m.use_nodes = True; me.materials.append(m); N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); out = N.new('ShaderNodeOutputMaterial'); em = N.new('ShaderNodeEmission'); col = N.new('ShaderNodeAttribute'); col.attribute_name = 'col'; tr = N.new('ShaderNodeAttribute'); tr.attribute_name = 'tr'
    ao = N.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .06; ao.samples = 8; mul = N.new('ShaderNodeMixRGB'); mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = .62; L.new(col.outputs['Color'], mul.inputs[1]); L.new(ao.outputs['AO'], mul.inputs[2])
    geo = N.new('ShaderNodeNewGeometry'); ma = N.new('ShaderNodeVectorMath'); ma.operation = 'MULTIPLY_ADD'; ma.inputs[1].default_value = ma.inputs[2].default_value = (.5, .5, .5); L.new(geo.outputs['Normal'], ma.inputs[0]); tp = N.new('ShaderNodeBsdfTransparent'); L.new(tr.outputs['Color'], tp.inputs[0])
    def shot(name, film, link):
        sc.render.film_transparent = film; sc.render.image_settings.color_mode = 'RGBA'; p = os.path.join(cache, name + '.exr'); link(); sc.render.filepath = p; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(p); a = np.empty(1024 * 1024 * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(1024, 1024, 4)[::-1].copy()
    a = shot('a', True, lambda: (L.new(mul.outputs[0], em.inputs[0]), L.new(em.outputs[0], out.inputs[0]))); nrm = shot('n', True, lambda: L.new(ma.outputs[0], em.inputs[0])); t = shot('t', False, lambda: L.new(tp.outputs[0], out.inputs[0]))
    np.savez(os.path.join(cache, 'leaf.npz'), a=a, n=nrm, t=t[..., 0])

def spread(img, alpha, depth=14):
    """Colours go on past the edge of a leaf, and fade to the mean far from it: small mip levels would otherwise mix in the background."""
    solid = alpha > .6; d, (i, j) = ndi.distance_transform_edt(~solid, return_indices=True); near = img[i, j]; mean = img[solid].mean(0); k = smooth(2, depth, d)[..., None]; return near * (1 - k) + mean * k

def ship_leaf(cache):
    d = np.load(os.path.join(cache, 'leaf.npz')); al = np.clip(d['a'][..., 3], 0, 1); un = lambda x: x[..., :3] / np.maximum(x[..., 3:], 1e-3); c = spread(un(d['a']), al); n = spread(un(d['n']), al); t = spread(d['t'][..., None], al)[..., 0]; t = np.clip(t, 0, .8) / .8
    for y in range(2): al[y * 512:y * 512 + 2, :] = 0                       # nothing may touch the neighbour above
    al[:, :2] = al[:, -2:] = al[:, 510:514] = 0
    # Coverage of the small mip levels: how much the alpha of each level has to be raised so that as much of the twig remains as at full size (Castano).
    want = (al > .5).mean(); m = al.copy(); keep = [1.]
    for _ in range(8): m = m.reshape(m.shape[0] // 2, 2, -1, 2).mean((1, 3)); lo, hi = .5, 12.; [(lo := (lo + hi) / 2) if ((m * (lo + hi) / 2) > .5).mean() < want else (hi := (lo + hi) / 2) for _ in range(18)]; keep.append(round(hi, 3))
    print('coverage', round(float(want), 3), 'raise per mip level', keep); im = np.dstack([srgb(c) * 255, al * 255]).clip(0, 255).round().astype(np.uint8); p = os.path.join(TEX, 'field_leaf_a.webp'); Image.fromarray(im, 'RGBA').save(p, quality=72, alpha_quality=88, method=6, exact=True)
    x, q = W.fit(np.dstack([n[..., :2] * 255, t * 255]), 130 * 1024, qmax=85, weights=(1, 1, 1), sns=20, filt=4); open(os.path.join(TEX, 'field_leaf_n.webp'), 'wb').write(x); print('leaf', os.path.getsize(p) // 1024, '+', len(x) // 1024, 'KB, q', q); np.savez(os.path.join(cache, 'leaf_alpha.npz'), a=al.astype(np.float32), keep=keep)

# ------------------------------------------------------------------ bark
def band(r, n, fx, sx, fy, sy):
    """Periodic noise whose ripples are fx per tile across and up to sy per tile along: what grows along a trunk looks like this."""
    k = np.fft.fftfreq(n, 1 / n); X, Y = np.meshgrid(k, k); g = np.exp(-((np.abs(X) - fx) / sx) ** 2 - ((np.abs(Y) - fy) / sy) ** 2); z = np.fft.ifft2(np.fft.fft2(r.normal(size=(n, n))) * g).real; return z / z.std()

def bark(seed=11):
    n = 1024; r = np.random.default_rng(seed); warp = band(r, n, 0, 3, 0, 3) * 13 + band(r, n, 0, 9, 0, 9) * 4.5 + band(r, n, 0, 40, 0, 40) * 1.6; yy, xx = np.mgrid[0:n, 0:n].astype(float); pull = lambda a, k=1.: ndi.map_coordinates(a, [yy + k * .6 * np.roll(warp, 311, 0), xx + k * warp], order=1, mode='grid-wrap')
    g = pull(band(r, n, 12, 3.6, 0, 3.4)); g2 = pull(band(r, n, 27, 8, 0, 9)); cross = pull(band(r, n, 2, 9, 17, 7), .5); grain = band(r, n, 0, 130, 0, 26); rough = band(r, n, 0, 90, 0, 90); lump = band(r, n, 0, 14, 0, 11)
    ridge = .25 * smooth(-3.1, -1., g) + .75 * smooth(-1.55, .05, g) ** 1.15; small = smooth(-1.9, -.55, g2); snap = smooth(-1.9, -1.15, cross); h = ridge * (.50 + .32 * small + .18 * snap) * (1 + .09 * lump) + .022 * grain * (.3 + ridge) + .034 * rough * (.5 + ridge); h = (h - h.min()) / (np.percentile(h, 99.8) - h.min()); h = h.clip(0, 1)
    px = .7 / n; depth = .021; hs = ndi.gaussian_filter(h, .8, mode='wrap') * depth; dx = (np.roll(hs, -1, 1) - np.roll(hs, 1, 1)) / (2 * px); dy = -(np.roll(hs, -1, 0) - np.roll(hs, 1, 0)) / (2 * px); N = unit(np.dstack([-dx, -dy, np.ones_like(dx)]))
    cav = np.clip(1 + 2.6 * (h - ndi.gaussian_filter(h, 13, mode='wrap')) - 1.0 * np.clip(ndi.gaussian_filter(h, 4, mode='wrap') - h, 0, 1), .12, 1.25); mix = lambda a, b, k: a + (b - a) * np.asarray(k)[..., None]; col = lambda *c: np.array(c)
    c = mix(col(.040, .028, .020), col(.115, .078, .052), smooth(.05, .42, h)); c = mix(c, col(.178, .155, .128), smooth(.36, .9, h + .06 * grain)); c = c * (1 + .10 * lump + .07 * grain + .05 * rough)[..., None]; c = mix(c, col(.25, .238, .212), .45 * smooth(.3, 1.6, lump + .4 * rough) * smooth(.55, .9, h))
    spot = smooth(1.35, 2.0, band(r, n, 0, 17, 0, 17) + .35 * rough); c = mix(c, col(.30, .325, .235), .72 * spot * smooth(.35, .7, h)); crust = smooth(1.9, 2.3, band(r, n, 0, 30, 0, 30) + .2 * rough); c = mix(c, col(.34, .29, .09), .5 * crust * smooth(.5, .8, h)); c = c * cav[..., None] ** .8
    a, qa = W.fit(srgb(c.clip(.004, 1)) * 255, 205 * 1024, qmax=88, weights=W.LUMA); nn, qn = W.fit(np.dstack([N[..., :2] * 127.5 + 127.5, h * 255]), 190 * 1024, qmax=88, weights=(1, 1, .8), sns=20, filt=4)
    open(os.path.join(TEX, 'field_bark_a.webp'), 'wb').write(a); open(os.path.join(TEX, 'field_bark_n.webp'), 'wb').write(nn); print('bark', len(a) // 1024, '+', len(nn) // 1024, 'KB, q', qa, qn)

# ------------------------------------------------------------------ skeleton
# x to the right of somebody who comes from where the player wakes up, y up, z towards them. The wind of every winter has come from -x.
LIMBS = [  # (from limb, how far along it, points): the trunk and what a storm could not take
    (None, 0, [(0, -.35, 0), (.0, 0, 0), (.05, .7, .02), (-.03, 1.45, .03), (.03, 2.1, -.02), (.10, 2.65, -.05)]),
    (0, .78, [(-.62, 2.75, .22), (-1.35, 3.05, .50), (-2.25, 3.62, .52), (-3.2, 3.85, .85), (-4.2, 4.35, .80), (-5.2, 5.2, .35)]),
    (0, 1., [(.48, 3.35, -.25), (.98, 4.1, -.62), (1.25, 5.1, -.70), (1.95, 6.0, -.95), (2.35, 7.2, -.6), (2.95, 8.3, -.65)]),
    (0, 1., [(-.12, 3.4, -.02), (-.50, 4.3, -.18), (-.42, 5.4, .10), (-.85, 6.5, .12), (-.70, 7.7, -.25), (-1.05, 8.9, -.1)]),
    (0, .86, [(.28, 2.82, .55), (.42, 3.2, 1.2), (.95, 3.42, 2.05), (1.05, 3.85, 3.0), (1.55, 3.75, 3.9), (1.5, 3.45, 4.6)]),
    (2, .30, [(1.35, 3.75, .0), (2.2, 3.95, .35), (3.1, 4.5, .35), (4.1, 4.55, .8), (5.0, 4.9, .75)]),
    (3, .22, [(-.75, 4.0, -.9), (-1.1, 4.5, -1.9), (-1.0, 5.3, -2.8), (-1.6, 5.9, -3.7)]),
    (2, .22, [(1.1, 3.7, -1.3), (1.7, 4.3, -2.3), (2.3, 4.6, -3.3), (2.3, 5.4, -4.2)]),
    (3, .55, [(-1.5, 6.2, .9), (-2.0, 7.0, 1.7), (-2.9, 7.6, 2.1)]),
    (2, .50, [(1.35, 5.9, .4), (1.9, 6.7, 1.3), (1.8, 7.7, 2.1)]),
]
STEP = .21

def envelope(p):
    """> 0 inside the crown: broad, flat on top, drawn out to the side the wind blows to."""
    x, y, z = p[..., 0] - .30 - .07 * (p[..., 1] - 4), p[..., 1], p[..., 2]; a = np.arctan2(z, x); R = 6.95 * np.where(y > 5.4, np.sqrt(np.clip(1 - ((y - 5.4) / 7.0) ** 2, 0, 1)), 1 - .55 * np.clip((5.4 - y) / 3.2, 0, 2) ** 2)
    return R * (1 + .10 * np.sin(2 * a + .6) + .11 * np.sin(3 * a + 2.1 + y * .45) + .07 * np.sin(5 * a + y * .9)) - np.hypot(x, z)

LOW = np.array([(1.75, 2.62, 4.75, .85), (.75, 2.75, 5.25, .75), (2.6, 2.8, 4.1, .8), (-4.1, 2.95, 2.1, .9), (5.6, 3.3, 1.6, .9)])                     # boughs that hang down to where one can touch them
def clumps(r):
    """An oak carries its leaves in cushions with air between them. Their centres, and how wide they are."""
    c, tries = [], 0
    while len(c) < 112 and tries < 60000:
        tries += 1; p = np.array([r.uniform(-7, 7.5), r.uniform(2.7, 12.0), r.uniform(-7, 7)]); e = envelope(p)
        if e < .55 or (np.hypot(p[0], p[2]) < 1.9 and p[1] < 5.0) or (e > 3.1 and r.random() < .86) or (p[1] < 3.4 and p[2] < 1.5 and r.random() < .7): continue
        if all(np.linalg.norm((p - q[:3]) * [1, 1.25, 1]) > r.uniform(1.35, 2.0) for q in c): c.append(np.array([*p, r.uniform(.60, 1.25)]))
    c = np.array(c); return np.vstack([c[r.random(len(c)) > .12], LOW])

def skeleton(r):
    P, par, lim = [], [], []; ends = []
    for src, at, pts in LIMBS:                                                                    # Catmull-Rom through the points, a node every STEP
        pts = np.array(pts, float); start = None
        if src is not None: ids = ends[src]; start = ids[min(int(at * (len(ids) - 1)), len(ids) - 1)]; pts = np.vstack([P[start], pts])
        q = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]]); fine = []
        for i in range(1, len(q) - 2): t = np.linspace(0, 1, 24, endpoint=False)[:, None]; a, b, c, d = q[i - 1:i + 3]; fine.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
        fine = np.vstack(fine + [q[-2:-1]]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))]; s = np.arange(0 if start is None else STEP, L[-1], STEP); line = np.column_stack([np.interp(s, L, fine[:, k]) for k in range(3)]); ids = []; last = -1 if start is None else start
        for p in line: P.append(p); par.append(last); last = len(P) - 1; ids.append(last)
        ends.append(ids)
    hard = len(P); cl = clumps(r); A = []
    for c in cl: k = int(46 * (c[3] / .9) ** 2); u = unit(r.normal(size=(k, 3))) * r.random((k, 1)) ** .45 * c[3] * [1, .62, 1]; A.append(c[:3] + u)
    A = np.vstack(A); A = A[((envelope(A) > 0) | (cKDTree(LOW[:, :3]).query(A)[0] < .95)) & (A[:, 1] > 1.95)]; kids = np.zeros(len(P) + 40000, int); d_in = [np.zeros(3)] * len(P); free = np.array([p[1] > 2.7 for p in P] + [True] * 40000)
    for i, q in enumerate(par): kids[q] += q >= 0; d_in[i] = unit(P[i] - P[q]) if q >= 0 else np.array([0, 1., 0])
    for it in range(150):
        X = np.array(P); ok = np.flatnonzero((kids[:len(P)] < 3) & free[:len(P)]); dist, j = cKDTree(X[ok]).query(A, distance_upper_bound=4.5); far = dist > .30; A, dist, j = A[far], dist[far], j[far]; has = np.isfinite(dist)
        if not has.any(): break
        n = ok[j[has]]; pull = np.zeros((len(P), 3)); np.add.at(pull, n, unit(A[has] - X[n])); new = 0
        for i in np.unique(n):
            f = np.linalg.norm(pull[i]); d = unit(pull[i]) if f > .2 else r.normal(size=3); d = unit(d + .55 * d_in[i] + [.05, .07 if X[i, 1] > 4 else -.06, 0] + r.normal(0, .20, 3)); q = X[i] + d * STEP
            if kids[i] and np.linalg.norm(q - X[ok], axis=1).min() < .11: kids[i] += 1; continue      # the same twig a second time
            P.append(q); par.append(i); d_in.append(d); kids[i] += 1; new += 1
        if not new: break
    live = len(P); dead = np.zeros(live, bool)
    def snag(start, d, n, depth=0):                                                                 # dead wood: crooked, forked, bare
        nonlocal dead; last = start; d = unit(np.array(d, float))
        for k in range(n):
            d = unit(d + r.normal(0, .24, 3) + [0, .03, 0]); P.append(P[last] + d * STEP * .9); par.append(last); last = len(P) - 1
            if depth < 2 and k > 1 and r.random() < .42: snag(last, unit(d + r.normal(0, .8, 3)), max(2, (n - k) // 2 + 1), depth + 1)
    near = lambda p: int(np.argmin(np.linalg.norm(np.array(P[:live]) - p, axis=1)))
    for p, d, n in (((-2.3, 3.6, .5), (-.5, -.35, .8), 7), ((1.25, 5.1, -.7), (.9, .1, .9), 8), ((-1.05, 8.9, -.1), (-.5, 1, .2), 15), ((1.6, 12.6, .4), (.25, 1, .2), 8), ((7.6, 7.4, .2), (1, .45, .1), 7), ((-7.6, 6.6, .6), (-1, .5, .3), 8), ((-2.6, 11.6, .5), (-.5, 1, .2), 7), ((6.6, 4.2, 1.0), (1, -.1, .3), 6), ((.95, 3.4, 2.0), (-.9, .05, .6), 7), ((3.1, 4.5, .35), (.5, -.5, .6), 6), ((-4.3, 5.3, .5), (-1, .35, .2), 9)): snag(near(np.array(p)), d, n)
    P, par = np.array(P), np.array(par); dead = np.arange(len(P)) >= live; n = len(P); kid = [[] for _ in range(n)]
    for i, q in enumerate(par): q >= 0 and kid[q].append(i)
    return P, par, kid, dead, hard

def thickness(P, par, kid, dead):
    """The cross-sections of all branches together are about as large as that of what carries them (Leonardo), and a little is added along the way."""
    n = len(P); e = 2.15; a = np.zeros(n); order = np.arange(n)[::-1]; tips = np.array([not k for k in kid])
    for i in order: a[i] += .0050 ** e if tips[i] else 0; a[i] += .0016 ** e; (par[i] >= 0) and a.__setitem__(par[i], a[par[i]] + a[i])
    R = a ** (1 / e); hip = R[np.argmin(np.linalg.norm(P - [.05, 1.0, 0], axis=1))]; k = .44 / hip; f = smooth(.10, .62, R / hip); R = R * (1 + (k - 1) * f); R = np.where(dead & (R < .02), R * 1.35, R); return np.clip(R, .0035, None)

def chains(P, par, kid, R):
    """Every branch from where it leaves another one to its tip: at a fork the thicker one goes on."""
    out, stack = [], [0]
    while stack:
        i = stack.pop(); c = [i]
        while kid[i]:
            k = sorted(kid[i], key=lambda q: -(R[q] + .3 * R[i] * (unit(P[q] - P[i]) @ unit(P[i] - P[par[i]] if par[i] >= 0 else np.array([0, 1., 0]))))); stack += k[1:]; i = k[0]; c.append(i)
        out.append(c)
    return out

# ------------------------------------------------------------------ skin
ROOTS = [(.25, 1.15, .20), (1.15, .85, .15), (1.85, 1.30, .22), (2.95, 1.0, .17), (3.75, 1.45, .23), (4.5, .8, .14), (5.45, 1.2, .19)]                         # direction, reach, thickness
def skin(P, par, R, CH):
    """Tubes along the chains. Where two meet, both are pushed out to one common rounded surface and share its normal: a collar, not a pipe stuck into a pipe."""
    lines = []
    for c in CH:
        p, r_ = P[c], R[c]; q = par[c[0]]
        if q >= 0: p = np.vstack([P[q], p]); r_ = np.r_[min(R[q], R[c[0]] * 1.25), r_]
        if len(p) < 2: continue
        lines.append((p, r_, False))
    for a, reach, t in ROOTS: s = np.linspace(0, 1, 9)[:, None]; d = np.array([np.cos(a), 0, np.sin(a)]); b = np.array([np.cos(a + .5), 0, np.sin(a + .5)]); lines.append((d * (.16 + reach * s) + b * (.22 * s ** 2 + .05 * np.sin(s * 7 + a * 5)) + [0, 1, 0] * (.60 * (1 - s) ** 2.6 + .035 * np.sin(s * 9 + a * 3) * s - .05 - .24 * s ** 1.5), (t * (1.1 - .62 * s[:, 0])), True))
    S0, S1, r0, r1, own = [], [], [], [], []
    for k, (p, r_, root) in enumerate(lines): S0.append(p[:-1]); S1.append(p[1:]); r0.append(r_[:-1]); r1.append(r_[1:]); own.append(np.full(len(p) - 1, k))
    S0, S1, r0, r1, own = map(np.concatenate, (S0, S1, r0, r1, own)); thick = (r0 > .02); S0, S1, r0, r1, own = S0[thick], S1[thick], r0[thick], r1[thick], own[thick]; kd = cKDTree((S0 + S1) / 2)
    def others(x, k, m=28):
        """Distance to the nearest other branch, the direction away from its axis, and its thickness there."""
        _, j = kd.query(x, k=m); d = S1[j] - S0[j]; t = np.clip(((x[:, None] - S0[j]) * d).sum(-1) / (d * d).sum(-1), 0, 1); v = x[:, None] - S0[j] - d * t[..., None]; L = np.linalg.norm(v, axis=-1); rr = r0[j] + (r1[j] - r0[j]) * t; D = np.where(own[j] == k, 9., L - rr); b = np.argmin(D, 1); i = np.arange(len(x)); return D[i, b], v[i, b] / L[i, b][:, None].clip(1e-6), rr[i, b]
    V, N, UV, RA, I, FAR = [], [], [], [], [], []; base = 0
    for k, (p, r_, root) in enumerate(lines):
        # crooked between its nodes too, and smooth: a cubic through the softened line
        if not root and len(p) > 3:
            for _ in range(2): p = np.vstack([p[:1], .25 * p[:-2] + .5 * p[1:-1] + .25 * p[2:], p[-1:]]); r_ = np.r_[r_[:1], .25 * r_[:-2] + .5 * r_[1:-1] + .25 * r_[2:], r_[-1:]]
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; s = [0.]; trunk = k == 0
        while s[-1] < L[-1]: q = np.interp(s[-1], L, r_); s.append(s[-1] + (.085 if trunk and s[-1] < 1.3 else np.clip(.10 + 1.5 * q, .14, .30) if q > .03 else .29 if q > .012 else .5))
        if len(s) > 2 and L[-1] - s[-2] < .35 * (s[-2] - s[-3]): s.pop(-2)
        s[-1] = L[-1]; s = np.array(s)
        C = PchipInterpolator(L, p)(s) if len(p) > 2 else np.column_stack([np.interp(s, L, p[:, i]) for i in range(3)]); rr = np.interp(s, L, r_); T = unit(np.gradient(C, s, axis=0) if len(s) > 1 else p[1:] - p[:1]); rr[-1] = min(rr[-1], .003) if not root else rr[-1]
        if k and not root and R[CH[k][0]] > .012: rr = rr * (1 + .30 * np.exp(-np.maximum(s - r_[0], 0) / (2.2 * rr[0] + .02)))           # collar
        u = np.zeros_like(T); q = np.cross(T[0], [0, 0, 1.] if abs(T[0, 2]) < .8 else [1., 0, 0]); u[0] = unit(q)
        for i in range(1, len(T)): q = u[i - 1] - T[i] * (u[i - 1] @ T[i]); u[i] = unit(q)
        w = np.cross(T, u); hide = np.zeros(len(s), bool)
        if k: D, _, _ = others(C, k); hide = D < -1.15 * rr; hide[-1] = False
        full = 32; tile = 4 if rr[0] > .26 else 2 if rr[0] > .09 else 1; circ = 2 * np.pi * np.maximum(rr, .04); v = np.r_[0, np.cumsum(np.diff(s) / np.minimum(.7, (circ[1:] + circ[:-1]) / 2 / tile))] + k * .37 % 3; a = np.arange(full + 1) / full * 2 * np.pi
        ray = np.cos(a)[None, :, None] * u[:, None] + np.sin(a)[None, :, None] * w[:, None]; rho = np.broadcast_to(rr[:, None], (len(s), full + 1)).copy()
        if trunk: rho *= 1 + .34 * np.exp(-np.maximum(C[:, 1], 0) / .26)[:, None]
        if rr[0] > .05: f = np.sin(3 * a + s[:, None] * .9 + k) * .5 + np.sin(5 * a - s[:, None] * 1.7 + k * 2) * .3 + np.sin(2 * a + s[:, None] * 2.6) * .4; rho *= 1 + (.050 if trunk else .035) * f + .035 * np.sin(s[:, None] * 7.3 + 2 * np.sin(2 * a + k))
        # which corners exist: 32 round the trunk, 16, 8, 4 as it gets thinner, always a part of the finer ring
        lev = np.where(rr > .17, 32, np.where(rr > .070, 16, np.where(rr > .027, 8, 4))); lev = np.minimum.accumulate(lev)
        want = np.zeros_like(rho, bool)
        for i in range(len(s)): want[i, ::full // max(lev[i], lev[max(i - 1, 0)])] = not hide[i] or (i + 1 < len(s) and not hide[i + 1])
        g = np.argwhere(want); X0, X1 = g[:, 0], g[:, 1]; o, ry = C[X0], ray[X0, X1]; rad = rho[X0, X1]; R0 = rad.copy(); wn = np.zeros(len(g)); nj = np.zeros((len(g), 3)); big = rr[0] > .016
        if big:
            cap = 2.6 if trunk else 1.28
            for _ in range(14 if trunk else 9): D, nj, rj = others(o + ry * rad[:, None], k); kk = np.clip(1.05 * np.minimum(R0, rj), .012, .22) + (.16 if trunk else 0) * smooth(1.3, .5, o[:, 1]); h = np.clip(kk - np.abs(rad - R0 - D), 0, None) / kk; rad = np.clip(rad - .75 * (np.minimum(rad - R0, D) - h * h * kk / 4), R0 * .9, R0 * cap)
            wn = np.where(rad - R0 < D, h / 2, 1 - h / 2)
        full_r = np.full_like(rho, np.nan); full_r[X0, X1] = rad; pos = o + ry * rad[:, None]
        # normals of the tube itself from its own neighbours, then towards the common surface
        nn = ry - T[X0] * (np.gradient(rr, s)[X0] if len(s) > 1 else 0)[:, None]
        if rr[0] > .05:
            fr = np.array([np.interp(np.arange(full + 1), np.flatnonzero(~np.isnan(q)), q[~np.isnan(q)]) if (~np.isnan(q)).any() else q0 for q, q0 in zip(full_r, rho)]) if trunk else rho; G = C[:, None] + ray * fr[..., None]
            du = np.roll(G[:, :-1], -1, 1) - np.roll(G[:, :-1], 1, 1); du = np.concatenate([du, du[:, :1]], 1); dv = np.gradient(G, axis=0); m = unit(np.cross(du, dv)); m *= np.sign((m * ray).sum(-1, keepdims=True)); nn = m[X0, X1]
        nn = unit(unit(nn) * (1 - wn[:, None]) + nj * wn[:, None]) if big and not trunk else unit(nn); bad = ~(np.linalg.norm(nn, axis=1) > .5); bad.any() and print('no normal', k, bad.sum(), trunk, rr[0]); nn[bad] = ry[bad]
        idx = np.full(want.shape, -1); idx[X0, X1] = np.arange(len(g)) + base; V.append(pos); N.append(nn); UV.append(np.column_stack([X1 / full * tile, v[X0]])); RA.append(rr[X0]); base += len(g)
        for i in range(len(s) - 1):
            st = full // lev[i]; j = np.arange(0, full, st)
            A_, B_, C_, D_ = idx[i, j], idx[i, j + st], idx[i + 1, j + st], idx[i + 1, j]; ok = (A_ >= 0) & (B_ >= 0) & (C_ >= 0) & (D_ >= 0); tip = i == len(s) - 2 and rr[-1] < .004
            I.append(np.column_stack([A_, C_, B_])[ok]); I.append(np.column_stack([A_, D_, C_])[ok]) if not tip else None
        if rr[0] > .0095 or root:                                                                    # far away: every second corner of every second ring
            ring = [i for i in range(len(s)) if (want[i].any())]; ring = ring[::2] + ([ring[-1]] if len(ring) % 2 == 0 else []) if len(ring) > 3 else ring
            for i, n_ in zip(ring[:-1], ring[1:]):
                l = max(4, min(lev[i], lev[n_]) // 2); st = full // l; j = np.arange(0, full, st); A_, B_, C_, D_ = idx[i, j], idx[i, j + st], idx[n_, j + st], idx[n_, j]; ok = (A_ >= 0) & (B_ >= 0) & (C_ >= 0) & (D_ >= 0); FAR.append(np.column_stack([A_, C_, B_])[ok]); FAR.append(np.column_stack([A_, D_, C_])[ok])
    V, N, UV, RA, I, FAR = map(np.concatenate, (V, N, UV, RA, I, FAR)); f = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); flip = (f * N[I].mean(1)).sum(-1) < 0
    print('wound the wrong way:', round(float(flip.mean()), 3)); I[flip] = I[flip][:, ::-1]; f = np.cross(V[FAR[:, 1]] - V[FAR[:, 0]], V[FAR[:, 2]] - V[FAR[:, 0]]); flip = (f * N[FAR].mean(1)).sum(-1) < 0; FAR[flip] = FAR[flip][:, ::-1]
    return V, N, UV, RA, I, FAR, lines

# ------------------------------------------------------------------ foliage
def foliage(r, P, par, kid, R, dead, want=5200):
    """Where the twigs of the atlas grow: at the tips and along what is thinner than a finger. -> pivot, stem, normal, size, which twig, node"""
    d = np.array([unit(P[i] - P[q]) if (q := par[i]) >= 0 else [0, 1., 0] for i in range(len(P))]); tip = np.array([not k for k in kid]); out = []; c = np.array([.3, 6.0, 0])
    for i in np.flatnonzero((R < .020) & ~dead):
        for k in range(3 if tip[i] else 1 + (r.random() < .45)):
            a = unit(np.cross(d[i], r.normal(size=3))); s = unit(d[i] * (r.uniform(.5, 1.2) if tip[i] else r.uniform(.15, .6)) + a * (.35 + .25 * k if tip[i] else 1.) + unit(P[i] - c) * .25 + [0, .10, 0]); o = unit((P[i] - c) * [1, .8, 1])
            n = unit(o * .55 + [0, .50, 0] + r.normal(0, .48, 3)); n = unit(n - s * (n @ s)); f = r.uniform(0, 1); out.append((P[i] - d[i] * STEP * f * (not tip[i]), s, n, r.uniform(.80, 1.22), r.integers(0, 4), i, tip[i]))
    p, s, n, z, k, i, t = (np.array(x) for x in zip(*out)); print('places for twigs', len(p))
    if len(p) > want: keep = np.sort(r.permutation(len(p))[:want]); z = z * min(1.12, (len(p) / want) ** .25); p, s, n, z, k, i = (x[keep] for x in (p, s, n, z, k, i))
    return p, s, n, z * CELL, k, i

# ------------------------------------------------------------------ light
GRID, LO = .22, np.array([-9., -.5, -9.])
def density(cards, V, I, cover):
    """Leaf area per cubic metre, and wood."""
    shape = (84, 64, 84); g = np.zeros(shape); p, s, n, z, *_ = cards; w = np.cross(s, n)
    for a in (-.33, 0, .33):
        for b in (.2, .5, .8): q = ((p + s * (b * z)[:, None] + w * (a * z)[:, None] - LO) / GRID).astype(int); np.add.at(g, tuple(q.clip(0, np.array(shape) - 1).T), z * z * cover / 9 / GRID ** 3)
    t = V[I]; c = t.mean(1); ar = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1) / 2; q = ((c - LO) / GRID).astype(int); np.add.at(g, tuple(q.clip(0, np.array(shape) - 1).T), ar * 1.2 / GRID ** 3); return ndi.gaussian_filter(g, .55)

def through(g, X, D, start, reach=15., ds=.20):
    """Light that reaches the places X from the directions D through the crown. X [n,3], D [n,3] or [3]."""
    t = np.arange(start, reach, ds); tau = np.zeros(len(X))
    for q in t: x = (X + D * q - LO) / GRID - .5; tau += ndi.map_coordinates(g, x.T, order=1, mode='constant') * ds
    return np.exp(-.5 * tau)

def sky(g, X, N, start, wrap):
    """How much of the sky a place sees, and where most of that comes from. The sky is brighter near the horizon, and the sun's side brighter still."""
    k = 40; i = np.arange(k) + .5; y = 1 - 1.25 * i / k; a = np.pi * (1 + 5 ** .5) * i; D = np.column_stack([np.sqrt(np.clip(1 - y * y, 0, 1)) * np.cos(a), y, np.sqrt(np.clip(1 - y * y, 0, 1)) * np.sin(a)]); s = np.zeros(len(X)); w = s.copy(); b = np.zeros((len(X), 3))
    for d in D:
        f = np.clip((N @ d + wrap) / (1 + wrap), 0, 1) if N is not None else 1.; T = through(g, X, d, start) * (1 if d[1] > 0 else .55); s += f * T; w += f; b += d * (T * (1 if N is None else f))[:, None]
    return s / np.maximum(w, 1e-6), unit(b + [0, 1e-3, 0])

def shade(r, cards, wood, cache, RECT, size=(576, 1008)):
    """The shadow on flat ground. Every leaf and every branch is thrown down along the sun as a cloud of points, height by height, and each height is
    blurred by what the sun is wide from there: nearly nothing at the trunk, metres at the far end."""
    al = np.load(os.path.join(cache, 'leaf_alpha.npz'))['a']; p, s, n, z, kind, *_ = cards; w = np.cross(s, n); m = 110; u, v = r.random((2, len(p), m)); c = kind[:, None]; on = al[((c // 2 + 1 - v) * 511.9).astype(int).clip(0, 1023), ((c % 2 + u) * 511.9).astype(int)] > .5
    X = (p[:, None] + w[:, None] * ((u - .5) * z[:, None])[..., None] + s[:, None] * (v * z[:, None])[..., None])[on]; Nn = np.broadcast_to(n[:, None], (len(p), m, 3))[on]; A = np.broadcast_to((z * z / m)[:, None], (len(p), m))[on] * np.abs(Nn @ SUN)
    V, I, RA = wood; t = V[I]; fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); ar = np.linalg.norm(fn, axis=1) / 2; face = np.clip(unit(fn) @ SUN, 0, 1) * ar; k = np.minimum(np.ceil(face * 9000).astype(int), 4000); j = np.repeat(np.arange(len(I)), k); a, b = r.random((2, len(j))); over = a + b > 1; a[over], b[over] = 1 - a[over], 1 - b[over]
    X = np.vstack([X, t[j, 0] + (t[j, 1] - t[j, 0]) * a[:, None] + (t[j, 2] - t[j, 0]) * b[:, None]]); A = np.r_[A, (face / np.maximum(k, 1))[j] * 3.]; X, A = X[X[:, 1] > 0], A[X[:, 1] > 0]
    d = -unit(SUN * [1, 0, 1]); e = np.array([-d[2], 0, d[0]]); G = X - SUN * (X[:, 1] / SUN[1])[:, None]; S, Q = G @ d, G @ e; ns, nq, ls, lq = 2400, 440, (-8., 92.), (-9., 9.); hs, hq = (ls[1] - ls[0]) / ns, (lq[1] - lq[0]) / nq; tau = np.zeros((ns, nq)); way = X[:, 1] / SUN[1]; edge = np.r_[0, np.geomspace(.6, 92, 26)]
    for a, b in zip(edge[:-1], edge[1:]):
        o = (way >= a) & (way < b)
        if not o.any(): continue
        h = np.histogram2d(S[o], Q[o], (ns, nq), (ls, lq), weights=A[o] / SUN[1] / (hs * hq))[0]; f = (a + b) / 2 * .0093 / 2.2; tau += ndi.gaussian_filter(h, (np.hypot(f / SUN[1], .05) / hs, np.hypot(f, .028) / hq), truncate=3)
    T = np.exp(-tau); x0, z0, x1, z1 = RECT; W_, H_ = size; x, y = np.meshgrid(x0 + (np.arange(W_) + .5) / W_ * (x1 - x0), z0 + (np.arange(H_) + .5) / H_ * (z1 - z0)); g = np.stack([x, 0 * x, y], -1); T = ndi.map_coordinates(T, [(g @ d - ls[0]) / hs - .5, (g @ e - lq[0]) / hq - .5], order=1, cval=1.); return np.clip(T, 0, 1)

def tree(cache, seed=7):
    r = np.random.default_rng(seed); t = time.time(); P, par, kid, dead, hard = skeleton(r); R = thickness(P, par, kid, dead)
    for _ in range(3):                                                                             # softer bends; the heavy limbs are already as they should be
        Q = P.copy(); m = np.array([P[k].mean(0) if k else p for k, p in zip(kid, P)]); w = np.where((np.arange(len(P)) > hard) & np.array([bool(k) for k in kid]), .5, 0)[:, None]; P = Q * (1 - w) + w * (m + P[par]) / 2
    CH = chains(P, par, kid, R); print(f'{len(P)} nodes, {len(CH)} branches, {sum(not k for k in kid)} tips, {time.time() - t:.0f} s; highest {P[:, 1].max():.1f} m, wide {np.ptp(P[:, 0]):.1f} x {np.ptp(P[:, 2]):.1f} m', flush=True)
    flex = np.zeros(len(P))                                                                         # how far the wind moves a place: the thinner what carries it, the more
    for i in range(1, len(P)): q = par[i]; flex[i] = flex[q] + np.linalg.norm(P[i] - P[q]) * .010 / (R[i] + .012)
    cards = foliage(r, P, par, kid, R, dead); V, N, UV, RA, I, FAR, lines = skin(P, par, R, CH); print(f'wood {len(V)} corners, {len(I)} triangles, far {len(FAR)}; {len(cards[0])} twigs; {time.time() - t:.0f} s', flush=True)
    pp, s, n, z, kind, node = cards; cover = float((np.load(os.path.join(cache, 'leaf_alpha.npz'))['a'] > .5).mean()); g = density(cards, V, I, cover); mid = pp + s * (z * .55)[:, None]
    sun = through(g, mid, SUN, .30); ao, out = sky(g, mid, None, .25, 0); wsun = through(g, V + N * .06, SUN, .10); wao, _ = sky(g, V + N * .08, N, .12, .15); wsun = wsun * smooth(-.25, .1, N @ SUN); print(f'light {time.time() - t:.0f} s; sun in the crown {np.percentile(sun, [5, 25, 50, 75, 95]).round(2)}, sky {np.percentile(ao, [5, 25, 50, 75, 95]).round(2)}', flush=True)
    wao *= .35 + .65 * smooth(-.02, .45, V[:, 1]); _, j = cKDTree(P).query(V); fw = flex[j]; top = max(fw.max(), flex[node].max()); print('flex', round(top, 2))
    RECT = [-42., -8., 9., 84.]; T = shade(r, cards, (V, I, RA), cache, RECT); data = W.fit(np.repeat(T[..., None] * 255, 3, 2), 26 * 1024, qmax=90, weights=(1, 1, 1), sns=10, filt=20)[0]; open(os.path.join(TEX, 'field_leaf_shadow.webp'), 'wb').write(data)
    i16 = lambda a, k: np.clip(np.round(a * k), -32767, 32767).astype(np.int16); i8 = lambda a: np.round(np.clip(a, -1, 1) * 127).astype(np.int8); u8 = lambda a: np.round(np.clip(a, 0, 1) * 255).astype(np.uint8); SC = 32767 / 13.2
    o = np.lexsort((pp[:, 0], pp[:, 2] // .8, pp[:, 1] // .8)); q = np.stack([np.cross(s, n), s, n], -1); quat = Rotation.from_matrix(q).as_quat()
    arr = dict(pos=i16(V, SC), nrm=i8(N), uv=np.round(UV * [32, 512]).astype(np.int16), lit=np.column_stack([u8(wsun), u8(wao), u8(fw / top), u8(np.sqrt(np.clip(RA, 0, .5) * 2))]), idx=I.astype(np.uint16 if len(V) < 65536 else np.uint32).reshape(-1), far=FAR.astype(np.uint16 if len(V) < 65536 else np.uint32).reshape(-1),
        cpos=i16(pp, SC)[o], cquat=i8(quat)[o], cform=np.column_stack([u8(z), (kind * 64).astype(np.uint8), u8(r.random(len(z))), u8(flex[node] / top)])[o], clit=np.column_stack([u8(sun), u8(ao)])[o], cout=i8(out)[o])
    hip = np.array([np.hypot(*(V[(abs(V[:, 1] - 1.0) < .1) & (np.hypot(V[:, 0], V[:, 2]) < .8)][:, [0, 2]] - [.03, .02]).T)]).mean()
    size = tpak.write(os.path.join(ROOT, 'assets', 'field.tpk'), dict(scale=1 / SC, radius=round(float(hip), 3), height=round(float(mid[:, 1].max() + .2), 2), rect=RECT, keep=np.load(os.path.join(cache, 'leaf_alpha.npz'))['keep'].tolist(), cards=len(z)), arr)
    files = ['assets/field.tpk'] + ['assets/tex/field_' + f + '.webp' for f in ('leaf_a', 'leaf_n', 'leaf_shadow', 'bark_a', 'bark_n')]; kb = [os.path.getsize(os.path.join(ROOT, f)) / 1024 for f in files]; print('KB', dict(zip(files, np.round(kb, 1).tolist())), 'together', round(sum(kb)), '; trunk', round(hip, 3)); print('near', len(I) + 8 * len(z), 'far', len(FAR) + 2 * len(z), 'triangles')

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--only', default='leaf,bark,tree'); ap.add_argument('--cache', default=os.path.join(ROOT, '.cache', 'field_tree')); ap.add_argument('--encode-only', action='store_true'); a = ap.parse_args(); os.makedirs(a.cache, exist_ok=True); t = time.time()
    for what in a.only.split(','):
        if what == 'leaf': a.encode_only or leaves(a.cache); ship_leaf(a.cache)
        elif what == 'bark': bark()
        elif what == 'tree': tree(a.cache)
        print(f'{what}: {time.time() - t:.0f} s', flush=True)
if __name__ == '__main__': main()
