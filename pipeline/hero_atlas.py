"""The Machine's own 1024 px texture atlas: enamel, walnut, price tags, labels, the things it sells.
Writes assets/tex/hero_a.webp (albedo, sRGB) and assets/tex/hero_n.webp (R,G = OpenGL normal.xy, B = roughness).
Used by the materials `hero` (lit) and `hero_emit` (same texture, self-lit).

    blpy pipeline/hero_atlas.py [--out assets/tex] [--png DIR]

REG below is the layout contract with kit/hero.py: pixel rectangles, origin top-left. Everything is painted
procedurally so the artwork stays editable; lettering uses system fonts that end up as pixels only."""
import os, math
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIZE, PAD = 1024, 3                                   # PAD: border around each region filled by edge-extension (mip safety)
REG = dict(                                           # name=(x,y,w,h)
    enamel=(3, 3, 376, 400), walnut=(791, 3, 160, 440), belt=(3, 569, 512, 60), header=(3, 841, 256, 64), letters=(321, 635, 96, 32),
    tags=(385, 3, 400, 200), keys=(717, 449, 220, 88), plate=(3, 635, 312, 200), coin=(215, 511, 96, 48), ret=(677, 209, 96, 24),
    push=(81, 511, 128, 44), socklab=(647, 543, 128, 100), keytag=(321, 679, 72, 220), mugs=(3, 409, 512, 96), milk=(543, 295, 168, 150),
    moon=(521, 451, 120, 120), tartan_a=(521, 577, 96, 96), tartan_b=(623, 649, 96, 96), felt=(647, 451, 64, 64), insole=(725, 649, 44, 110),
    wallpaper=(385, 209, 152, 152), doorframe=(957, 3, 60, 560), smudge=(781, 569, 176, 332), rating=(543, 209, 128, 80),
    swatch=(385, 367, 128, 32), strip=(647, 521, 64, 16), sticker=(3, 511, 72, 48),
    trim0=(0, 923, 1024, 32), trim1=(0, 957, 1024, 32), trim2=(0, 991, 1024, 32))

# flat colours, 16 px squares inside `swatch` (8 columns, 2 rows)
SWATCH = ['ring0', 'ring1', 'ring2', 'ring3', 'ring4', 'ochre', 'orange', 'brown', 'biscuit', 'tea', 'tagred', 'cream', 'blackplastic', 'brownplastic', 'gold', 'fleece']

def uv(name, fx=0.5, fy=0.5):
    """Fraction inside a region (0,0 = bottom-left, 1,1 = top-right) -> atlas UV."""
    x, y, w, h = REG[name]
    return ((x + fx * w) / SIZE, 1 - (y + (1 - fy) * h) / SIZE)
def rect(name, x0=0, y0=0, x1=1, y1=1):
    """Sub-rectangle of a region in fractions, y up -> (u0,v0,u1,v1) for core.uv_rect / core.quad(uv=...)."""
    return (*uv(name, x0, y0), *uv(name, x1, y1))
def swatch(name):
    i = SWATCH.index(name); return uv('swatch', (i % 8 + .5) / 8, 1 - (i // 8 + .5) / 2)
def tag_rect(row, col):
    """Price tag for shelf row 0..4 (A..E, top to bottom), column 0..4."""
    return rect('tags', col / 5, 1 - (row + 1) / 5, (col + 1) / 5, 1 - row / 5)

# ------------------------------------------------------------------ painting toolbox
_FONTS = dict(sans='liberation/LiberationSans-Regular.ttf', bold='liberation/LiberationSans-Bold.ttf', serif='crosextra/Caladea-Bold.ttf')
def _np():
    import numpy as np
    return np

def noise(h, w, cell, seed, octaves=4, gain=.5, stretch=1.0):
    """Smooth value noise, mean 0.5, roughly 0..1. `cell` = largest feature in pixels, `stretch` > 1 elongates it vertically."""
    np = _np(); from scipy.ndimage import map_coordinates
    rng = np.random.default_rng(seed); out = np.zeros((h, w)); amp, tot = 1.0, 0.0
    for o in range(octaves):
        cx = max(cell / 2 ** o, 1.0); cy = max(cx * stretch, 1.0); gh, gw = int(h / cy) + 5, int(w / cx) + 5
        g = rng.random((gh, gw)); y = np.arange(h) / cy + 1 + rng.random(); x = np.arange(w) / cx + 1 + rng.random()
        out += amp * map_coordinates(g, np.meshgrid(y, x, indexing='ij'), order=3, mode='nearest'); tot += amp; amp *= gain
    return np.clip((out / tot - .5) * 1.5 + .5, 0, 1)

def smooth(a, b, x):
    np = _np(); t = np.clip((x - a) / (b - a + 1e-9), 0, 1); return t * t * (3 - 2 * t)
def blur(a, r):
    from scipy.ndimage import gaussian_filter
    return gaussian_filter(a, (r, r, 0) if a.ndim == 3 else r) if r > 0 else a
def rgb(*c):
    return _np().array(c, float) / 255

class Patch:
    """One region painted at `ss` times its size. a: sRGB albedo 0..1, r: roughness, z: height in final texels (so slopes are true)."""
    def __init__(s, name, ss=4, base=(128, 128, 128), rough=.5):
        np = _np(); s.name = name; s.ss = ss; _, _, w, h = REG[name]; s.w, s.h = w * ss, h * ss
        s.a = np.empty((s.h, s.w, 3)); s.a[:] = rgb(*base); s.r = np.full((s.h, s.w), float(rough)); s.z = np.zeros((s.h, s.w)); s.seed = sum(map(ord, name))
        s.Y, s.X = np.mgrid[0:s.h, 0:s.w] / ss + .5 / ss                       # pixel coordinates in final texels, y down
    def noise(s, cell, k=0, octaves=4, gain=.5, stretch=1.0): return noise(s.h, s.w, cell * s.ss, s.seed * 131 + k, octaves, gain, stretch)
    def mix(s, m, col=None, rough=None, z=None, amount=1.0):
        """Blend towards a colour / roughness and add height, all under mask m (0..1)."""
        m = m * amount
        if col is not None: s.a += (rgb(*col) - s.a) * m[..., None]
        if rough is not None: s.r += (rough - s.r) * m
        if z is not None: s.z += z * m
        return s
    def mul(s, f): s.a *= f if _np().ndim(f) < 2 else f[..., None]; return s
    # -- masks -----------------------------------------------------------------------------------------------
    def _draw(s, fn, soft=0.0):
        from PIL import Image, ImageDraw
        im = Image.new('L', (s.w, s.h), 0); fn(ImageDraw.Draw(im)); return blur(_np().asarray(im, float) / 255, soft * s.ss)
    def box(s, x0, y0, x1, y1, soft=0.0, radius=0.0):
        k = s.ss; return s._draw(lambda d: d.rounded_rectangle((x0 * k, y0 * k, x1 * k - 1, y1 * k - 1), radius * k, fill=255), soft)
    def poly(s, pts, soft=0.0): return s._draw(lambda d: d.polygon([(x * s.ss, y * s.ss) for x, y in pts], fill=255), soft)
    def ellipse(s, cx, cy, rx, ry, soft=0.0): k = s.ss; return s._draw(lambda d: d.ellipse(((cx - rx) * k, (cy - ry) * k, (cx + rx) * k, (cy + ry) * k), fill=255), soft)
    def diamond(s, cx, cy, r, soft=0.0): return s.poly([(cx, cy - r * 1.18), (cx + r, cy), (cx, cy + r * 1.18), (cx - r, cy)], soft)
    def text(s, x, y, string, size, font='bold', track=0.0, anchor='l', soft=0.0, rounder=0.0):
        """Baseline-left (or centred with anchor 'm') lettering; size and tracking in texels. rounder: melts corners like moulded type."""
        from PIL import ImageFont
        np = _np(); k = s.ss; f = ImageFont.truetype('/usr/share/fonts/truetype/' + _FONTS[font], int(round(size * k)))
        width = sum(f.getlength(c) for c in string) + track * k * (len(string) - 1); px = x * k - (width / 2 if anchor == 'm' else width if anchor == 'r' else 0)
        def go(d):
            q = px
            for c in string: d.text((q, y * k), c, font=f, fill=255, anchor='ls'); q += f.getlength(c) + track * k
        m = s._draw(go)
        if rounder: m = smooth(.42, .58, blur(m, rounder * k))
        return blur(m, soft * k)
    def strokes(s, paths, width, soft=0.0, jitter=0.0, seed=0):
        """Pencil or pen strokes: [[(x,y),...],...] in texels, splined, with slightly uneven pressure."""
        np = _np(); rng = np.random.default_rng(seed); k = s.ss
        def go(d):
            for P in paths:
                Q = _spline(P); n = len(Q); pr = 1 + .22 * np.sin(np.linspace(0, 3 + rng.random() * 4, n) + rng.random() * 6)
                for i, (x, y) in enumerate(Q):
                    r = width * k * .5 * pr[i]; x += rng.normal(0, jitter); y += rng.normal(0, jitter); d.ellipse((x * k - r, y * k - r, x * k + r, y * k + r), fill=255)
        return s._draw(go, soft)
    def scratches(s, n, length, k=0, width=.35, angle=None, spread=3.2, soft=.12):
        np = _np(); rng = np.random.default_rng(s.seed * 7 + k); c = s.ss; W, H = s.w / c, s.h / c
        def go(d):
            for _ in range(n):
                x, y = rng.random() * W, rng.random() * H; a = (angle if angle is not None else 0) + rng.normal(0, 1) * spread; l = length * rng.uniform(.25, 1.6); b = rng.normal(0, .12)
                pts = [(c * (x + t * l * math.cos(a + b * t)), c * (y + t * l * math.sin(a + b * t))) for t in np.linspace(0, 1, 7)]
                d.line(pts, fill=int(rng.uniform(70, 255)), width=max(1, int(round(width * c * rng.uniform(.6, 1.5)))))
        return s._draw(go, soft)
    # -- shared wear -----------------------------------------------------------------------------------------
    def chips(s, field, thr, depth=.55, rust=.5):
        """Enamel chips where `field` exceeds thr: pale fractured rim, dark primer, a little bare rusting steel in the middle."""
        edge, inner, core = smooth(thr, thr + .02, field), smooth(thr + .035, thr + .055, field), smooth(thr + .11, thr + .16, field)
        s.mix(smooth(thr - .10, thr + .02, field), (176, 128, 78), amount=.22 * rust)                              # rust halo creeping under the enamel
        s.mix(edge, (240, 234, 219), .6); s.mix(inner, (70, 52, 45), .72, -depth); s.mix(core, (112, 92, 78), .58)
        return s
    def grime(s, amount, k=9, cell=40):
        n = s.noise(cell, k, 5); return s.mix(smooth(.45, .95, n), (120, 104, 78), .55, amount=amount)
    def done(s, A, R, Z):
        """Average down, derive normals from height, write into the atlas and extend the edges into the padding."""
        np = _np(); k = s.ss; _, _, w, h = REG[s.name]; x, y = REG[s.name][:2]
        dn = lambda a: a.reshape(h, k, w, k, -1).mean((1, 3))
        lin = np.clip(s.a, 0, 1); lin = np.where(lin <= .04045, lin / 12.92, ((lin + .055) / 1.055) ** 2.4); a = dn(lin); a = np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)
        z = dn(s.z)[..., 0]; gy, gx = np.gradient(z); n = np.stack([-gx, gy, np.ones_like(z)], -1) / .6           # rows run down, so +gy is -d/dv; .6 is the material's nrm
        n[..., 2] = 1; n /= np.linalg.norm(n, axis=-1, keepdims=True); nr = np.concatenate([n[..., :2] * .5 + .5, np.clip(dn(s.r), .02, 1)], -1)
        px, py = (0 if w == SIZE else PAD), (1 if w == SIZE else PAD)
        for dst, src in ((A, a), (R, nr)): dst[y - py:y + h + py, x - px:x + w + px] = np.pad(src, ((py, py), (px, px), (0, 0)), 'edge')

def _spline(P, step=.18):
    """Catmull-Rom through the points, resampled densely."""
    np = _np(); P = [np.array(p, float) for p in P]
    if len(P) == 2: n = max(2, int(np.linalg.norm(P[1] - P[0]) / step)); return [P[0] + (P[1] - P[0]) * t for t in np.linspace(0, 1, n)]
    Q = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]; out = []
    for a, b, c, d in zip(Q, Q[1:], Q[2:], Q[3:]):
        for t in np.linspace(0, 1, max(2, int(np.linalg.norm(c - b) / step)), endpoint=False): out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [P[-1]]

# a small single-stroke hand: x-height 1, y up. Enough letters for the tags and the pencil marks.
_HAND = {
    'a': (1.0, [[(.8, .9), (.45, 1), (.1, .65), (.12, .22), (.42, 0), (.76, .25), (.82, .95), (.8, .3), (.98, .02)]]),
    'b': (.95, [[(.12, 1.75), (.1, 0)], [(.1, .55), (.45, 1), (.82, .7), (.8, .25), (.45, 0), (.1, .18)]]),
    'c': (.85, [[(.78, .82), (.45, 1), (.1, .65), (.12, .25), (.45, 0), (.82, .2)]]),
    'd': (1.0, [[(.8, .8), (.45, 1), (.1, .65), (.12, .22), (.42, 0), (.8, .3)], [(.84, 1.75), (.8, .2), (.96, 0)]]),
    'e': (.88, [[(.12, .5), (.78, .58), (.62, .96), (.35, .98), (.1, .6), (.14, .2), (.45, 0), (.82, .2)]]),
    'h': (.95, [[(.12, 1.75), (.1, 0)], [(.1, .55), (.45, 1), (.76, .75), (.78, 0)]]),
    'k': (.85, [[(.12, 1.7), (.1, 0)], [(.7, .95), (.14, .45), (.78, 0)]]),
    'm': (1.3, [[(.1, 1), (.1, 0)], [(.1, .6), (.36, 1), (.56, .75), (.56, 0)], [(.56, .6), (.84, 1), (1.06, .75), (1.1, 0)]]),
    'n': (.95, [[(.1, 1), (.1, 0)], [(.1, .55), (.42, 1), (.74, .75), (.78, 0)]]),
    'o': (.95, [[(.5, 1), (.12, .7), (.1, .3), (.42, 0), (.8, .3), (.8, .72), (.45, 1.02)]]),
    'p': (.95, [[(.1, 1), (.1, -.7)], [(.1, .6), (.45, 1), (.82, .7), (.8, .25), (.45, 0), (.1, .2)]]),
    'r': (.7, [[(.1, 1), (.1, 0)], [(.1, .55), (.34, .95), (.64, .95)]]),
    's': (.8, [[(.7, .88), (.4, 1), (.12, .8), (.3, .55), (.66, .38), (.68, .12), (.38, 0), (.06, .14)]]),
    't': (.7, [[(.32, 1.5), (.3, .22), (.48, 0), (.68, .1)], [(.04, 1.02), (.62, 1.05)]]),
    'u': (.95, [[(.1, 1), (.1, .3), (.36, 0), (.72, .3), (.74, 1)], [(.74, .4), (.78, .05), (.92, 0)]]),
    'y': (.9, [[(.1, 1), (.16, .4), (.42, .2), (.74, .5)], [(.78, 1), (.72, -.2), (.42, -.68), (.08, -.5)]]),
    "'": (.35, [[(.2, 1.7), (.12, 1.35)]]), ' ': (.6, []),
    '1': (.6, [[(.12, 1.25), (.4, 1.6), (.4, 0)]]), '6': (.9, [[(.7, 1.6), (.25, 1.0), (.1, .45), (.38, 0), (.75, .3), (.55, .75), (.14, .5)]]),
    '7': (.85, [[(.08, 1.55), (.8, 1.55), (.32, 0)]]), '8': (.9, [[(.65, 1.4), (.35, 1.6), (.15, 1.25), (.6, .75), (.72, .3), (.4, 0), (.1, .3), (.3, .75), (.7, 1.2), (.62, 1.45)]]),
    '9': (.9, [[(.75, 1.2), (.4, 1.6), (.12, 1.2), (.4, .85), (.74, 1.2), (.7, .5), (.5, 0)]]), '0': (.9, [[(.45, 1.6), (.1, 1.1), (.1, .5), (.42, 0), (.8, .5), (.78, 1.15), (.42, 1.6)]]),
    '2': (.9, [[(.1, 1.25), (.42, 1.6), (.75, 1.2), (.08, 0), (.82, .04)]]), '4': (.9, [[(.5, 1.6), (.06, .55), (.82, .55)], [(.6, 1.0), (.58, 0)]]), '5': (.9, [[(.75, 1.58), (.2, 1.55), (.14, .95), (.55, 1.0), (.75, .5), (.45, 0), (.08, .15)]]),
    '3': (.85, [[(.12, 1.4), (.42, 1.6), (.7, 1.25), (.32, .88), (.74, .5), (.42, 0), (.06, .2)]]), '½': (1.5, [[(.1, 1.5), (.28, 1.7), (.28, .95)], [(.95, 1.6), (.3, .1)], [(.85, .75), (1.05, .9), (1.2, .7), (.85, .05), (1.25, .08)]])}
def hand(string, x, y, size, seed=0, slant=.08):
    """Stroke paths for a handwritten word; (x,y) = baseline start in texels (y down), size = x-height."""
    np = _np(); rng = np.random.default_rng(seed); out = []; q = x
    for c in string:
        adv, strokes = _HAND[c]; dy = rng.normal(0, .05) * size; k = size * rng.uniform(.94, 1.07)
        for st in strokes: out.append([(q + (px + py * slant) * k + rng.normal(0, .02) * size, y + dy - py * k + rng.normal(0, .02) * size) for px, py in st])
        q += (adv + .1) * size
    return out

# ------------------------------------------------------------------ the artwork
IVORY, AGED = (234, 214, 168), (216, 186, 124)
CRYSTAL = [(.18, .85, 1.0), (1.0, .10, .12), (1.0, .55, .12), (.55, .20, 1.0), (.15, 1.0, .45)]                     # linear, from docs/SPEC.md

def enamel_base(p):
    np = _np(); p.mix(smooth(.45, .95, p.noise(34, 1, 5)), AGED, amount=.13); p.mix(smooth(.40, 1.0, p.noise(90, 9, 3)), AGED, amount=.10)      # uneven yellowing, kept faint: tiles are mirrored and strong clouds turn into faces
    p.mul(1 + (p.noise(2.2, 2, 2) - .5) * .022)
    p.r[:] = .27 + (p.noise(30, 3, 4) - .5) * .10; p.z += (p.noise(6, 4, 2) - .5) * .10 + (p.noise(70, 5, 2) - .5) * 1.4      # orange peel, faint oil-canning
    return p

def paint_enamel(A, R, Z):
    """The field of every casing plate; plates mirror-tile it, so it carries no memorable features."""
    np = _np(); p = enamel_base(Patch('enamel', 3, IVORY, .27))
    wipe = smooth(.5, .9, p.noise(26, 6, 4, stretch=.28)); p.mix(wipe, rough=.42, amount=.55)                                  # dried cleaning streaks
    p.mix(p.scratches(46, 42, 1, .22, angle=0, spread=.5), (190, 176, 146), .5, -.05, .42); p.mix(p.scratches(30, 26, 2, .2), (246, 240, 224), .45, amount=.5)
    p.done(A, R, Z)

def paint_trims(A, R, Z):
    """Three strips for plate edges. Rows: 0-11 flat rim, 11-18 rolled edge, 18-32 return into the seam."""
    np = _np()
    for i in range(3):
        p = enamel_base(Patch(f'trim{i}', 3, IVORY, .27)); y = p.Y; edge = np.exp(-((y - 15) / 4.6) ** 2)
        p.mix(edge, AGED, amount=.5); p.mix(smooth(19, 32, y), (120, 104, 78), .6, amount=.72)                                 # yellowed roll, dirt collecting in the seam
        run = p.noise(150, 11, 3, stretch=9); fine = p.noise(13, 12, 4, .55); f = fine * .55 + run * .30 + edge * .30
        p.mix(smooth(.55, .95, edge * (.55 + p.noise(34, 13, 3, stretch=3) * .75)), (196, 178, 140), .20, amount=.45)           # rubbed thin along the crest
        p.chips(f, (.905, .865, .825)[i], .7); p.mix(p.scratches(30 + 25 * i, 16, 3, .22, angle=math.pi / 2, spread=.5), (170, 152, 120), .5, amount=.5); p.done(A, R, Z)

def paint_belt(A, R, Z):
    """Three silk-screened stripes that run once around the machine."""
    np = _np(); p = enamel_base(Patch('belt', 4, IVORY, .27)); w = (p.noise(26, 21, 4) - .5) * .5
    for y0, col in ((8, (212, 156, 62)), (23.5, (196, 92, 40)), (39, (92, 54, 38))):
        m = smooth(y0 - .35, y0 + .35, p.Y + w) * (1 - smooth(y0 + 13 - .35, y0 + 13 + .35, p.Y + w)); worn = smooth(.72, .90, p.noise(7, 22, 5, .6) * .6 + p.noise(90, 23, 3) * .4)
        p.mix(m * (1 - worn * .6), col, .34, .10)
    p.mix(p.scratches(54, 30, 24, .22, angle=0, spread=.25), (232, 214, 172), .5, amount=.55); p.grime(.12); p.done(A, R, Z)

def paint_walnut(A, R, Z):
    """Woodgrain vinyl of the control panel: left half of a book-matched sheet (right edge = centre line). Texels are ~0.66 x 1.64 mm."""
    np = _np(); p = Patch('walnut', 4, (112, 72, 45), .40); x, y = p.X / 160, p.Y / 440
    warp = (p.noise(60, 31, 3, stretch=3.4) - .5) * .50 + (p.noise(18, 32, 3, stretch=9) - .5) * .06; arch = ((y - .46) * 1.9) ** 2 * smooth(.35, 1.0, x)    # cathedral figure towards the centre
    v = x + warp * .8 + arch * .33; rings = .5 + .5 * np.sin(v * 46 + 2.2 * np.sin(v * 7)); band = .5 + .5 * np.sin(v * 11 + 1)
    fibre = p.noise(1.1, 33, 2, stretch=26); pores = smooth(.66, .82, p.noise(1.5, 34, 2, stretch=12)); t = np.clip(rings * .42 + band * .30 + fibre * .34, 0, 1)[..., None]
    p.a = rgb(62, 37, 24) * (1 - t) + rgb(142, 95, 60) * t; p.mix(pores, (44, 26, 18), .5, -.10, .55); p.mul(1 + (p.noise(90, 35, 3) - .5) * .20)
    edge = 1 - smooth(0, 7, np.minimum(p.X, 1e9)) * smooth(0, 4, p.Y) * smooth(0, 4, 440 - p.Y); p.mix(edge, (52, 32, 22), .5, amount=.55)
    p.r += (p.noise(40, 36, 4) - .5) * .16; p.mix(p.scratches(34, 14, 37, .22), (150, 112, 80), .55, amount=.35); p.done(A, R, Z)

def paint_header(A, R, Z):
    """Backlit acrylic of the light box: two tubes behind it, one tired end, yellowed edges, a few dead flies at the bottom."""
    np = _np(); p = Patch('header', 6, (255, 216, 142), .3); x, y = p.X / 256, p.Y / 64
    glow = .60 + .26 * np.exp(-((y - .30) / .15) ** 2) + .24 * np.exp(-((y - .72) / .15) ** 2); ends = smooth(-.02, .11, x) * smooth(-.02, .16, 1 - x); glow *= .62 + .38 * ends
    p.mul(glow); p.mix(1 - smooth(0, .22, np.minimum(np.minimum(x * 4, (1 - x) * 4), np.minimum(y, 1 - y) * 1.3)), (206, 132, 58), amount=.55); p.mul(1 + (p.noise(60, 41, 4) - .5) * .10)
    rng = np.random.default_rng(5); flies = np.zeros_like(x)
    for _ in range(19): cx = rng.beta(1.2, 1.2) * 250 + 3; cy = 61.5 - abs(rng.normal(0, 1.5)); flies = np.maximum(flies, p.ellipse(cx, cy, rng.uniform(.5, 1.1), rng.uniform(.4, .8), .28))
    p.mix(flies, (96, 58, 30), amount=.75); p.mix(smooth(.93, 1.0, y), (150, 98, 50), amount=.6); p.done(A, R, Z)
    p = Patch('letters', 4, (176, 44, 16), .3); y = p.Y / 32; p.mul(.80 + .22 * np.exp(-((y - .30) / .17) ** 2) + .20 * np.exp(-((y - .72) / .17) ** 2)); p.done(A, R, Z)

def paint_tags(A, R, Z):
    """5 x 5 price tags, 80 x 40 texels each. Everything costs one."""
    np = _np(); p = Patch('tags', 5, (233, 226, 206), .62); rng = np.random.default_rng(8)
    p.mix(smooth(.45, .95, p.noise(70, 51, 4)), (208, 190, 146), amount=.55)
    for r in range(5):
        for c in range(5):
            x, y = c * 80, r * 40; dx, dy = rng.normal(0, .5, 2); written = (r, c) in ((2, 3), (4, 0)); ink = (46, 38, 34)
            p.mix(p.box(x, y, x + 80, y + 40) * rng.uniform(0, 1), (214, 196, 154), amount=.5); p.mix(p.box(x, y, x + 80, y + 5.5), (170, 66, 34) if not written else (222, 214, 196), .5)
            if written:                                                                                                            # two tags were replaced by hand
                p.mix(p.strokes(hand('1', x + 33 + dx, y + 34, 15, r * 9 + c, .05), 1.9, .15), (38, 50, 92), .55); d = [(x + 60, y + 11), (x + 68, y + 22), (x + 60, y + 34), (x + 51, y + 22), (x + 60, y + 11)]
                p.mix(p.strokes([d[:2], d[1:3], d[2:4], d[3:]], 1.8, .15, .04, r), (38, 50, 92), .55); p.mix(p.strokes(hand(('c4', 'e1')[r == 4].replace('4', '4'), x + 8, y + 17, 5.5, c), 1.2, .12), (38, 50, 92))
            else:
                p.mix(p.text(x + 38 + dx, y + 34.5 + dy, '1', 31, 'bold'), ink, .5); p.mix(p.diamond(x + 61 + dx, y + 23 + dy, 9.6), ink, .5); p.mix(p.text(x + 7 + dx, y + 18.5 + dy, 'ABCDE'[r] + str(c + 1), 11.5, 'bold', .2), (126, 56, 34), .5)
            p.mix(1 - smooth(0, 1.6, np.minimum(np.minimum(p.X - x, x + 80 - p.X), np.minimum(p.Y - y, y + 40 - p.Y))), (150, 130, 92), amount=.5 * 1.0 * ((p.X >= x) & (p.X < x + 80) & (p.Y >= y) & (p.Y < y + 40)))
    p.mix(p.ellipse(352, 71, 9, 9, .3) - p.ellipse(352, 71, 7.6, 7.6, .3), (150, 104, 56), amount=.45); p.mix(p.scratches(40, 20, 52, .25), (246, 242, 230), amount=.4); p.done(A, R, Z)

def paint_keys(A, R, Z):
    """Selection keypad: A-E over 1-5, 44 texels per key. Someone has pressed E far more often than anything else."""
    np = _np(); p = Patch('keys', 5, (222, 211, 184), .38)
    for i, ch in enumerate('ABCDE12345'):
        x, y = i % 5 * 44, i // 5 * 44; cx, cy = x + 22, y + 22; m = p.box(x, y, x + 44, y + 44); worn = {'E': 1.0, '1': .45, 'C': .25}.get(ch, .1)
        p.z += m * (((p.X - cx) ** 2 + (p.Y - cy) ** 2) / 484) * 2.2; t = p.text(cx, cy + 10, ch, 28, 'bold', anchor='m'); hole = smooth(.40, .62, p.noise(7, 60 + i, 3) * .55 + np.exp(-((p.X - cx) ** 2 + (p.Y - cy) ** 2) / 150) * .6)
        p.mix(t * (1 - hole * worn * .93), (70, 44, 32), .45); p.mix(m * np.exp(-((p.X - cx) ** 2 + (p.Y - cy) ** 2) / 130), (206, 190, 156), .16, amount=.35 + .55 * worn)
        p.mix(m * (1 - smooth(0, 5, 22 - np.maximum(abs(p.X - cx), abs(p.Y - cy)))), (134, 112, 78), .55, amount=.55)
    p.done(A, R, Z)

def paint_plate(A, R, Z):
    """Instruction plate, 104 x 66.7 mm at 3 texels per mm. Bureaucratic, polite, a little too personal."""
    np = _np(); p = Patch('plate', 4, (52, 38, 31), .42); cream = (226, 214, 184); p.mul(1 + (p.noise(50, 71, 4) - .5) * .16)
    frame = p.box(6, 6, 306, 194, radius=7) - p.box(8, 8, 304, 192, radius=6); ink = [frame, p.text(156, 37, 'HOW TO GO HOME', 24, 'bold', 1.6, 'm'), p.box(20, 46, 292, 47.4)]
    for i, line in enumerate(('Find the five things you lost.', 'Put each in the opening that knows it.', 'Wait for the light.', 'Step through. Mind the step.')):
        y = 67 + i * 22; ink += [p.text(24, y, str(i + 1), 16, 'bold'), p.text(42, y, line, 13.8, 'sans', .12)]
    ink += [p.box(20, 146, 292, 147.4), p.text(156, 164, 'THIS MACHINE DOES NOT GIVE CHANGE', 12.6, 'bold', .45, 'm'), p.text(156, 181, 'In case of doubt, wait here. Someone will come.', 11, 'sans', .1, 'm')]
    m = np.clip(sum(ink), 0, 1); worn = smooth(.52, .72, p.noise(20, 72, 5, .6) * .62 + np.exp(-(((p.X - 236) / 60) ** 2 + ((p.Y - 122) / 34) ** 2)) * .34); p.mix(m * (1 - worn * .72), cream, .5, .25)
    p.mix(worn, (96, 78, 62), .34, amount=.42); p.mix(p.scratches(60, 40, 73, .25), (150, 130, 106), .5, amount=.6); p.mix(p.scratches(26, 22, 74, .4, angle=.3, spread=.35), (170, 160, 146), .5, -.2, .5)
    for sx, sy in ((14, 14), (298, 14), (14, 186), (298, 186)):                                                                   # four small slotted screws
        d = np.hypot(p.X - sx, p.Y - sy); p.mix(1 - smooth(4.6, 5.2, d), (150, 146, 138), .35, 1.0); slot = p.poly([(sx - 4.5, sy - 1.6), (sx + 4, sy + .4), (sx + 4.5, sy + 1.6), (sx - 4, sy - .4)]); p.mix(slot, (40, 34, 30), .7, -.8); p.mix(np.exp(-((d - 5.6) / .8) ** 2), (30, 22, 18), amount=.7)
    p.done(A, R, Z)

def paint_small_labels(A, R, Z):
    np = _np()
    p = Patch('coin', 5, (228, 216, 186), .5); p.mix(p.text(21, 33, '1', 27, 'bold'), (58, 40, 32)); p.mix(p.diamond(46, 24, 8.6), (58, 40, 32)); p.mix(p.text(60, 28.5, 'ONLY', 11.5, 'bold', .3), (164, 62, 32)); p.mix(p.box(0, 0, 96, 48) - p.box(2.2, 2.2, 93.8, 45.8, radius=2), (164, 62, 32)); p.grime(.35, cell=22); p.mix(p.scratches(24, 18, 5, .3), (246, 240, 224), amount=.6); p.done(A, R, Z)
    p = Patch('ret', 5, (30, 25, 23), .45); t = p.text(48, 17.3, 'RETURN', 14.5, 'bold', 1.6, 'm'); p.mix(t, (222, 212, 188), .5, -.5); p.mix(p.scratches(16, 14, 5, .3), (110, 100, 90), amount=.5); p.done(A, R, Z)
    p = Patch('push', 5, (50, 38, 32), .46); t = p.text(64, 33, 'PUSH', 31, 'bold', 4, 'm', rounder=.9); worn = smooth(.45, .8, p.noise(22, 5, 4) * .6 + np.exp(-(((p.X - 70) / 30) ** 2 + ((p.Y - 24) / 13) ** 2)) * .4)
    p.z += blur(t, .5 * 5) * 1.6; p.mix(t, (216, 202, 172), .42, amount=.0); p.mix(t * (1 - worn * .8), (222, 208, 176), .4); p.mix(worn, (78, 62, 52), .28, amount=.6); p.mix(p.scratches(34, 24, 6, .3), (120, 104, 90), amount=.5); p.done(A, R, Z)
    p = Patch('socklab', 5, (26, 22, 21), .42)                                                                                     # engraved two-ply plastic, one per socket
    for i, s in enumerate(('ARRIVAL', 'DUTY', 'LAYOVER', 'SCREENING', 'DEPARTURE')):
        y = i * 20; p.mix(p.text(64, y + 14.6, s, 12.6, 'bold', 2.1, 'm'), (228, 220, 200), .55, -.45); e = np.minimum(np.minimum(p.X, 128 - p.X), np.minimum(p.Y - y, y + 20 - p.Y)); p.mix((e >= 0) * (1 - smooth(.7, 1.5, e)), (206, 198, 180), .5, amount=.65)
    p.mix(p.scratches(40, 18, 5, .25), (110, 102, 94), amount=.45); p.done(A, R, Z)
    p = Patch('rating', 6, (170, 168, 160), .42); p.mul(1 + (p.noise(2, 5, 2, stretch=.05) - .5) * .10); k = (38, 34, 32)
    for y, s, z, f in ((12.5, 'HOME VENDING EQUIPMENT', 7.6, 'bold'), (24, 'MODEL  5         SERIAL  03 14', 6.6, 'sans'), (34, 'VOLTS  —        AMPS  —        HZ  —', 6.6, 'sans'), (44, 'CAPACITY  25 SELECTIONS', 6.6, 'sans')): p.mix(p.text(7, y, s, z, f, .1), k)
    p.mix(p.box(6, 49, 122, 49.8), k); p.mix(p.box(6, 54, 122, 72, radius=1), (164, 40, 28)); p.mix(p.text(64, 66.4, 'DO NOT UNPLUG', 10.4, 'bold', .9, 'm'), (236, 230, 214)); p.mix(p.box(0, 0, 128, 80) - p.box(1.4, 1.4, 126.6, 78.6, radius=2), (110, 106, 98)); p.grime(.4, cell=30); p.done(A, R, Z)
    p = Patch('sticker', 6, (214, 178, 70), .5); k = (52, 40, 30); p.mix(p.text(36, 13, 'INSPECTED', 9.6, 'bold', .5, 'm'), k); p.mix(p.box(5, 17, 67, 17.8) + p.box(5, 40, 67, 40.6), k)
    p.mix(p.strokes(hand('03 14', 14, 35, 8, 4, .12), 1.2, .15), (36, 48, 96)); fade = smooth(.4, .9, p.noise(30, 5, 4)); p.mix(fade, (226, 206, 150), amount=.5); p.mix(1 - smooth(0, 3, np.minimum(np.minimum(p.X, 72 - p.X), np.minimum(p.Y, 48 - p.Y))), (170, 146, 96), amount=.5); p.done(A, R, Z)

def paint_keytags(A, R, Z):
    """Paper inserts of the red key tags, handwritten: five doors."""
    p = Patch('keytag', 6, (228, 220, 198), .7); np = _np(); p.mix(smooth(.4, .95, p.noise(40, 5, 4)), (204, 186, 146), amount=.55)
    for i, s in enumerate(('home', 'spare', "mum's", 'back door', 'shed')):
        y = i * 44; n = sum(_HAND[c][0] + .1 for c in s); size = min(12.5, 60 / n); p.mix(p.strokes(hand(s, 36 - n * size / 2, y + 22 + size * .5, size, i * 3 + 1), 1.75 if i != 1 else 1.4, .16), ((34, 42, 84), (56, 48, 44), (34, 42, 84), (30, 30, 34), (92, 60, 44))[i], .6)
        p.mix(p.box(0, y, 72, y + 44) - p.box(1.5, y + 1.5, 70.5, y + 42.5, .3), (150, 40, 30), amount=.8)
    p.grime(.4, cell=18); p.done(A, R, Z)

def paint_mugs(A, R, Z):
    """Four mugs, 128 x 96 each: the front half of the wrap (the back mirrors it). Rows 0-13 are the inside, tea-stained towards row 0."""
    np = _np(); p = Patch('mugs', 5, (236, 230, 214), .20); y = p.Y; X = p.X % 128
    col = lambda i: ((p.X >= i * 128) & (p.X < i * 128 + 128)).astype(float)
    for y0, y1 in ((24, 31), (38, 52), (59, 66), (73, 82)): p.mix(col(0) * smooth(y0 - .5, y0 + .5, y + (p.noise(30, 80, 3) - .5) * 1.2) * (1 - smooth(y1 - .5, y1 + .5, y + (p.noise(30, 81, 3) - .5) * 1.2)), (58, 96, 150), .20)   # banded blue kitchenware
    sp = smooth(.74, .80, p.noise(2.6, 82, 2)); p.mix(col(1), (196, 168, 128), .28); drip = 47 + 7 * np.sin(X / 128 * 9.4 + 1) + 3 * np.sin(X / 128 * 23); p.mix(col(1) * smooth(drip - 1, drip + 1.5, y), (98, 62, 40), .24, .0); p.mix(col(1) * sp, (84, 56, 38), amount=.55)   # stoneware, dipped glaze
    t = np.clip(p.text(320, 45, "World's", 23, 'serif', .2, 'm', rounder=.55) + p.text(320, 66, 'Best', 23, 'serif', .4, 'm', rounder=.55), 0, 1); gone = smooth(.60, .72, p.noise(9, 83, 4, .6))
    p.mix(t * (1 - gone * .55), (150, 52, 34), .3); ghost = p.text(320, 86, 'Mum', 22, 'serif', .4, 'm', rounder=.55); p.mix(ghost * smooth(.68, .76, p.noise(5, 84, 3)), (150, 52, 34), amount=.38)                                    # the last word has been washed away
    p.mix(col(3), (222, 142, 44), .22)
    for cx, cy, r in ((24, 38, 13), (68, 62, 15), (108, 34, 12), (28, 84, 11), (112, 84, 12)):
        d = np.hypot(X - cx, y - cy); a = np.arctan2(y - cy, X - cx); petal = r * (.72 + .28 * np.cos(a * 8)); p.mix(col(3) * (1 - smooth(petal - .6, petal + .6, d)), (242, 232, 206), .22); p.mix(col(3) * (1 - smooth(r * .30 - .5, r * .30 + .5, d)), (150, 70, 30), .22)
    ins = 1 - smooth(13, 14.5, y); p.mix(ins, (232, 224, 204), .22); p.mix(col(1) * ins, (186, 160, 122), .26); stain = ins * (1 - smooth(3, 11, y)); p.mix(stain, (112, 74, 44), .34, amount=.80); p.mix(ins * np.exp(-((y - 8.5) / .9) ** 2), (120, 80, 48), amount=.45)
    p.mix(smooth(90, 96, y), (150, 128, 100), .6, amount=.6); craze = p.noise(5, 85, 1); p.mix(np.exp(-((craze - .5) / .012) ** 2) * (1 - ins), (150, 120, 84), amount=.10); p.done(A, R, Z)

def paint_milk(A, R, Z):
    """Gable-top carton with no brand. Left 84 texels = front, right 84 = side; the top 40 rows are the roof and crimp."""
    np = _np(); p = Patch('milk', 5, (236, 235, 228), .42); X = p.X % 84; blue = (44, 84, 156); side = p.X >= 84
    wave = 118 + 5 * np.sin(p.X / 168 * 2 * math.pi * 2 + .6); m = smooth(wave - .5, wave + .5, p.Y); p.mix(m, blue); p.mix(smooth(wave - 5.6, wave - 4.8, p.Y) * (1 - smooth(wave - 3.4, wave - 2.6, p.Y)), blue)
    p.mix(p.text(42, 88, 'milk', 33, 'bold', -.6, 'm', rounder=1.3), blue); p.mix(p.text(42, 101, 'WHOLE', 7, 'bold', 1.4, 'm'), blue)
    for i, s in enumerate(('1 PINT  568 ml', 'Keep cold.', 'Shake gently.', 'Pour one glass', 'before bed.')): p.mix(p.text(92, 58 + i * 11, s, 7.4 if i else 7.8, 'bold' if not i else 'sans', .1), blue)
    p.mix(p.text(42, 27, 'BEST BEFORE', 6.6, 'bold', .4, 'm'), blue); p.mix(p.text(42, 36.5, '03:14', 9.5, 'bold', .6, 'm'), (50, 48, 52)); p.mix(p.box(0, 11.6, 168, 12.6) + p.box(0, 40, 168, 40.7), (176, 174, 166), z=-.5, amount=.7)
    e = np.minimum(X, 84 - X); p.mix(1 - smooth(0, 1.4, e), (196, 194, 184), amount=.5); p.mul(1 - .05 * smooth(.4, .9, p.noise(50, 5, 4))); p.done(A, R, Z)

def paint_moon(A, R, Z):
    """Night-light: warm moulded plastic lit from inside, planar front projection, asleep. The crescent opens to the right."""
    np = _np(); p = Patch('moon', 5, (240, 190, 96), .42); x, y = (p.X - 60) / 60, (p.Y - 60) / 60; d = np.hypot(x + .52, y - .02); hot = np.exp(-(d / .62) ** 2)
    p.a = rgb(208, 146, 62) * (1 - hot[..., None]) + rgb(255, 226, 148) * hot[..., None]; p.mul(1 + (p.noise(16, 5, 4) - .5) * .06); k = (112, 52, 18)
    eye = [[(17, 47), (21.5, 51.5), (27, 52.5), (32.5, 49.5)], [(19.6, 50.4), (17.6, 54)], [(24, 52.6), (23.4, 56.6)], [(29, 51.8), (30, 55.6)]]; smile = [[(27, 80), (32, 84.5), (39, 85), (44.5, 81.5)], [(43.6, 79.4), (45.8, 83)]]; brow = [[(15.5, 38), (21, 35.4), (27.5, 36.4)]]
    p.mix(p.strokes(eye + smile, 1.9, .16), k, .5, -.5); p.mix(p.strokes(brow, 1.4, .3), k, amount=.55); p.mix(np.exp(-(((p.X - 23) / 6.5) ** 2 + ((p.Y - 68) / 5.5) ** 2)), (214, 96, 44), amount=.5); p.done(A, R, Z)

def paint_slippers(A, R, Z):
    np = _np()
    for name, base, bands in (('tartan_a', (134, 36, 32), (((38, 50, 74), .0, .26), ((38, 50, 74), .42, .50), ((222, 196, 130), .335, .352), ((36, 70, 52), .62, .84), ((222, 196, 130), .915, .932))), ('tartan_b', (146, 112, 78), (((74, 50, 36), .0, .22), ((74, 50, 36), .34, .40), ((214, 196, 160), .27, .295), ((96, 72, 52), .58, .80), ((166, 66, 40), .885, .91)))):
        p = Patch(name, 5, base, .92); warp = p.a.copy(); weft = p.a.copy()
        for arr, t in ((warp, p.X % 48 / 48), (weft, p.Y % 48 / 48)):
            for col, a, b in bands: arr += (rgb(*col) - arr) * (smooth(a - .008, a + .008, t) * (1 - smooth(b - .008, b + .008, t)))[..., None]
        twill = .5 + .5 * np.sin((p.X + p.Y) * 2 * math.pi / 2.4); p.a = warp * twill[..., None] + weft * (1 - twill[..., None]); p.z += twill * .25; p.mul(.94 + .16 * p.noise(3, 5, 3)); p.mix(smooth(.55, .95, p.noise(26, 6, 4)), (170, 140, 112), amount=.16); p.done(A, R, Z)
    p = Patch('felt', 5, (178, 160, 134), .97); n = p.noise(5, 5, 4, .7); p.mul(.72 + .5 * n); p.z += n * 1.7; p.mix(smooth(.6, 1, p.noise(30, 6, 3)), (140, 116, 88), amount=.45); p.done(A, R, Z)
    p = Patch('insole', 5, (132, 104, 78), .9); d = np.exp(-(((p.X - 22) / 13) ** 2 + ((p.Y - 26) / 20) ** 2)) + np.exp(-(((p.X - 22) / 10) ** 2 + ((p.Y - 88) / 14) ** 2)); p.mix(d, (70, 52, 40), .55, -1.2, .75); p.mul(.9 + .2 * p.noise(6, 5, 4)); p.done(A, R, Z)

def paint_inside(A, R, Z):
    """What is under the casing: a hallway at home. Wallpaper (tiles) and a door frame with pencil height marks."""
    np = _np(); p = Patch('wallpaper', 5, (226, 212, 182), .82); W = 152
    for x, w, c in ((0, 3.2, (196, 176, 138)), (38, 1.1, (176, 142, 112)), (76, 3.2, (196, 176, 138)), (114, 1.1, (176, 142, 112))): d = np.minimum((p.X - x) % W, (x - p.X) % W); p.mix(1 - smooth(w * .5 - .3, w * .5 + .3, d), c, amount=.8)
    def sprig(cx, cy, flip):
        for ox in (-W, 0, W):
            for oy in (-W, 0, W):
                X, Y = cx + ox, cy + oy
                if not (-40 < X < W + 40 and -40 < Y < W + 40): continue
                f = -1 if flip else 1; p.mix(p.strokes([[(X, Y + 22), (X + f * 2.5, Y + 9), (X, Y - 2)], [(X + f * 1.6, Y + 12), (X - f * 7, Y + 6)], [(X + f * 2, Y + 7), (X + f * 9, Y + 1)]], 1.3, .15), (120, 128, 88), amount=.85)
                for lx, ly in ((-f * 8, 5), (f * 10, -.5), (-f * 3.5, 16)): p.mix(p.ellipse(X + lx, Y + ly, 3.4, 1.9, .2), (132, 140, 96), amount=.85)
                for k in range(5): a = k * 2 * math.pi / 5 - 1.57; p.mix(p.ellipse(X + 4.3 * math.cos(a), Y - 6 + 4.3 * math.sin(a), 3.5, 3.5, .2), (190, 104, 88) if not flip else (112, 124, 150), amount=.82)
                p.mix(p.ellipse(X, Y - 6, 2.2, 2.2, .2), (236, 206, 130))
    sprig(19, 40, False); sprig(95, 40, True); sprig(57, 116, True); sprig(133, 116, False)
    p.mix(smooth(.4, .95, p.noise(80, 5, 4)), (206, 178, 126), amount=.35); p.mul(1 + (p.noise(3, 6, 2) - .5) * .05); p.done(A, R, Z)
    p = Patch('doorframe', 5, (232, 224, 203), .30); p.mix(smooth(.4, .95, p.noise(60, 5, 4, stretch=3)), (214, 196, 156), amount=.5); p.z += (p.noise(2.2, 6, 2, stretch=20) - .5) * .35       # brushed gloss paint over timber
    per_m = 560 / DOOR_SPAN[1]                                                                                                       # region covers DOOR_SPAN[0] .. +DOOR_SPAN[1] metres of real height
    for i, (h, s) in enumerate(HEIGHTS):
        y = 560 - (h - DOOR_SPAN[0]) * per_m; x1 = 30 + (i * 37 % 9); p.mix(p.strokes([[(3, y + .6), (x1 * .5, y - .3), (x1, y)]], 1.0, .18), (92, 88, 88), amount=.85); p.mix(p.strokes(hand(s, x1 + 3 if s != 'today' else 14, y + 4 if s != 'today' else y - 4.5, 6.4 if s != 'today' else 7.6, i + 11), 1.05, .18), (92, 88, 88), amount=.88)
    p.mix(p.scratches(24, 20, 7, .3), (250, 246, 234), amount=.5); p.done(A, R, Z)
DOOR_SPAN = (1.135, .640)                                                                                                         # metres: bottom of the region, height covered
HEIGHTS = [(1.160, '6'), (1.219, '7'), (1.276, '8'), (1.296, '8½'), (1.333, '9'), (1.385, '10'), (1.438, '11'), (1.502, '12'), (1.730, 'today')]

def paint_smudge(A, R, Z):
    """Dirt on the display glass, mapped over the whole pane and all its shards. Albedo (linear) = how much is there; roughness follows."""
    np = _np(); p = Patch('smudge', 4, (0, 0, 0), .04); X, Y = p.X, p.Y; rng = np.random.default_rng(31); d = np.zeros_like(X)
    arc = np.hypot(X - 60, Y - 420); d += .10 * smooth(.45, .9, noise(p.h, p.w, 40, 301, 5)) * (.6 + .4 * np.sin(arc * 1.3 + 5 * noise(p.h, p.w, 160, 302, 2)))                    # the last time it was wiped, in arcs
    def print_(cx, cy, r, a, k=.5):                                                                                                 # one fingertip, with ridges just resolvable
        c, s_ = math.cos(a), math.sin(a); u, v = (X - cx) * c + (Y - cy) * s_, -(X - cx) * s_ + (Y - cy) * c; e = (u / r) ** 2 + (v / (r * 1.4)) ** 2
        return k * np.exp(-e ** 2 * .9) * (.72 + .28 * np.sin(np.hypot(u, v + r * .5) * 5.2))
    def palm(cx, cy, s, a, k):                                                                                                       # a hand laid flat: palm, thumb, four fingers
        out = np.zeros_like(X); c, s_ = math.cos(a), math.sin(a)
        for ox, oy, rx, ry in ((0, 0, .36, .34), (.12, .10, .28, .28), (-.46, -.10, .13, .20), (-.24, -.56, .095, .20), (-.02, -.68, .095, .22), (.19, -.62, .09, .21), (.37, -.46, .08, .17)):
            x, y = cx + (ox * c - oy * s_) * s, cy + (ox * s_ + oy * c) * s; u, v = (X - x) * c + (Y - y) * s_, -(X - x) * s_ + (Y - y) * c; out = np.maximum(out, np.exp(-((u / (rx * s)) ** 2 + (v / (ry * s)) ** 2) ** 2.2))
        return k * out * (.55 + .6 * noise(p.h, p.w, 7, int(cx * 7 + cy), 3))
    for _ in range(34): d += print_(rng.uniform(70, 172), rng.normal(118, 40), rng.uniform(1.5, 2.3), rng.normal(0, .5), rng.uniform(.12, .42))                        # pointing at what they wanted
    d += palm(118, 238, 24, .18, .34) + palm(58, 232, 22, -.22, .24)                                                                  # two small hands, low down
    d += .30 * np.exp(-(((X - 92) / 9) ** 2 + ((Y - 44) / 6) ** 2) ** 1.5) + .24 * np.exp(-(((X - 93) / 2.6) ** 2 + ((Y - 57) / 3.6) ** 2))                          # a forehead and the tip of a nose
    for x0, y0, x1, y1, w, k in ((100, 140, 150, 128, 5, .22), (30, 170, 70, 186, 6, .16), (120, 96, 96, 150, 4, .15)):                       # dragged fingers
        L = math.hypot(x1 - x0, y1 - y0); u = ((X - x0) * (x1 - x0) + (Y - y0) * (y1 - y0)) / L; v = (-(X - x0) * (y1 - y0) + (Y - y0) * (x1 - x0)) / L; d += k * smooth(0, 6, u) * (1 - smooth(L * .5, L, u)) * np.exp(-(v / w) ** 4) * (.5 + .5 * np.sin(v * 3.6))
    d += .30 * smooth(300, 332, Y) ** 2 + .12 * (1 - smooth(0, 6, np.minimum(X, 176 - X))); d = np.clip(d * (.8 + .4 * noise(p.h, p.w, 5, 303, 3)), 0, .9)
    s = np.where(d <= .0031308, d * 12.92, 1.055 * np.maximum(d, 1e-6) ** (1 / 2.4) - .055); p.a = np.repeat(s[..., None], 3, 2); p.r = .04 + d * .62; p.done(A, R, Z)

def paint_flat(A, R, Z):
    np = _np(); p = Patch('swatch', 2, (128, 128, 128), .4); enc = lambda c: tuple(255 * (1.055 * max(v, .002) ** (1 / 2.4) - .055) for v in c)
    cols = dict(ochre=(212, 156, 62), orange=(196, 92, 40), brown=(92, 54, 38), biscuit=(206, 176, 140), tea=(112, 74, 44), tagred=(158, 30, 26), cream=(232, 222, 198), blackplastic=(30, 28, 28), brownplastic=(66, 46, 36), gold=(222, 170, 60), fleece=(216, 202, 176)); cols.update({f'ring{i}': enc([v * .085 + .004 for v in c]) for i, c in enumerate(CRYSTAL)})
    for i, n in enumerate(SWATCH): p.mix(p.box(i % 8 * 16, i // 8 * 16, i % 8 * 16 + 16, i // 8 * 16 + 16), cols[n], .85 if n in ('biscuit', 'fleece') else .4)
    p.done(A, R, Z); p = Patch('strip', 4, (255, 226, 178), .5); p.mul(.80 + .20 * np.exp(-((p.Y / 16 - .5) / .26) ** 2)); p.done(A, R, Z)

def build(out=None, png=None):
    np = _np(); from PIL import Image
    A = np.zeros((SIZE, SIZE, 3)); A[:] = rgb(*IVORY); N = np.zeros((SIZE, SIZE, 3)); N[:] = (.5, .5, .4); used = np.zeros((SIZE, SIZE), np.uint8)
    for n, (x, y, w, h) in REG.items():
        assert 0 <= x and x + w <= SIZE and 0 <= y and y + h <= SIZE and not used[y:y + h, x:x + w].any(), f'region {n} overlaps'; used[y:y + h, x:x + w] = 1
    for fn in (paint_enamel, paint_trims, paint_belt, paint_walnut, paint_header, paint_tags, paint_keys, paint_plate, paint_small_labels, paint_keytags, paint_mugs, paint_milk, paint_moon, paint_slippers, paint_inside, paint_smudge, paint_flat): fn(A, N, None)
    a, n = (Image.fromarray(np.round(np.clip(i, 0, 1) * 255).astype(np.uint8)) for i in (A, N)); out = out or os.path.join(ROOT, 'assets', 'tex'); os.makedirs(out, exist_ok=True)
    a.save(os.path.join(out, 'hero_a.webp'), quality=86, method=6); n.save(os.path.join(out, 'hero_n.webp'), quality=84, method=6)
    if png: os.makedirs(png, exist_ok=True); a.save(os.path.join(png, 'hero_a.png')); n.save(os.path.join(png, 'hero_n.png'))
    print('hero atlas', *(f'{f} {os.path.getsize(os.path.join(out, f)) // 1024} KB' for f in ('hero_a.webp', 'hero_n.webp')), f'{used.mean():.0%} used')
if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser(); ap.add_argument('--out'); ap.add_argument('--png'); a = ap.parse_args(); build(a.out, a.png)
