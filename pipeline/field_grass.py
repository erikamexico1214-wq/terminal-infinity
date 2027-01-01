"""What grows in the field, as pictures: assets/tex/field_grass.webp (pieces of meadow, seed heads and flowers from the side, with holes between the blades)
and assets/tex/field_ground.webp (what one sees between them from above: old straw, moss, clover, young grass).

usage: python pipeline/field_grass.py [--only grass,ground] [--out assets/tex]      needs numpy, scipy, Pillow

Every blade is drawn by itself: a curved, tapering strip with a fold along its middle, pale at the foot, greener above, often dry at the tip, and
darker the deeper it stands in its tuft. Drawn three times as large as it is kept. Light comes at run time; here is only what the plants are.

The sheet (2048 x 1024, 1.25 mm to a pixel in the first row): four pieces of meadow of 512 x 512 | eight of 256 x 512: meadow grass, timothy, cocksfoot,
bent, ox-eye daisy, buttercup, red clover, harebell. Every picture stands on its lower edge, and its foot is in the middle."""
import argparse, os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SS = 3
GREEN = [(70, 98, 38), (82, 110, 42), (96, 120, 48), (62, 92, 44), (108, 126, 56), (88, 104, 40)]; STRAW = [(168, 148, 94), (186, 166, 112), (150, 128, 78)]
mix = lambda a, b, t: np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t

class Sheet:
    def __init__(s, w, h, mode='RGBA', fill=(0, 0, 0, 0)): s.w, s.h = w, h; s.im = Image.new(mode, (w * SS, h * SS), fill); s.d = ImageDraw.Draw(s.im)
    def poly(s, pts, col): s.d.polygon([(float(x) * SS, float(y) * SS) for x, y in pts], fill=tuple(int(max(0, min(255, c))) for c in col[:3]) + ((255,) if s.im.mode == 'RGBA' else ()))
    def strip(s, p, wid, cols, fold=.14):
        """A strip along the points p with half-widths wid: two halves, one turned to the light a little more than the other."""
        t = np.gradient(p, axis=0); t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-6); n = np.stack([-t[:, 1], t[:, 0]], 1); a, b = p - n * wid[:, None], p + n * wid[:, None]
        for i in range(len(p) - 1): s.poly([a[i], p[i], p[i + 1], a[i + 1]], cols[i] * (1 + fold)); s.poly([p[i], b[i], b[i + 1], p[i + 1]], cols[i] * (1 - fold))
    def dot(s, x, y, rx, ry, col, ang=0.):
        a = np.linspace(0, 2 * np.pi, 15)[:-1]; c, n = np.cos(ang), np.sin(ang); px, py = rx * np.cos(a), ry * np.sin(a); s.poly(np.stack([x + px * c - py * n, y + px * n + py * c], 1), col)

def curve(x, y, length, lean, bend, n=16, wob=0., r=None):
    """From (x, y) upwards: leaves at the angle `lean` and has turned by `bend` more at its end."""
    u = np.linspace(0, 1, n); a = lean + bend * u ** 1.6 + (wob * np.sin(u * 5 + (r.random() * 6 if r is not None else 0))); d = np.stack([np.sin(a), -np.cos(a)], 1) * (length / (n - 1)); return np.array([x, y]) + np.vstack([[0, 0], np.cumsum(d[:-1], 0)])
def blade(s, r, x, y, length, width, lean, bend, depth=1., dry=0.):
    """depth: 0 deep inside the tuft .. 1 in front."""
    p = curve(x, y, length, lean, bend, 18, .05, r); u = np.linspace(0, 1, 18); g = mix(GREEN[r.integers(len(GREEN))], GREEN[r.integers(len(GREEN))], r.random()); st = np.array(STRAW[r.integers(3)], float); tip = r.random() ** 3 * .8; cols = []
    for v in u: c = mix(mix((150, 152, 96), g, min(1, v * 4.5 + .25)), g * np.array([1.12, 1.08, .92]), v); c = mix(c, st, max(dry, tip * max(0, (v - .72) / .28))); cols.append(c * (.50 + .50 * depth) * (.94 + .12 * r.random()))
    s.strip(p, np.maximum(width * .5 * np.minimum(1, .55 + 1.6 * u) * (1 - u ** 2.6) ** .9, .28), cols, .10 + .12 * r.random()); return p

def sward(s, r, n, h, width, lean, droop, dry=.06, foot=205, fringe=.30):
    """A piece of meadow as wide as the picture, painted from the back to the front: not a bunch, or one sees the bunches. Lower towards both
    sides, so that neighbours run into each other; `fringe`: how far single blades stand out above the rest."""
    for i in range(n):
        k = i / (n - 1); x = (r.random() * 2 - 1) * (1 - .25 * r.random()); l = h * (.34 + .36 * r.random() + fringe * r.random() ** 3) * (1 - .42 * abs(x) ** 2.5) * (1.12 - .30 * k); blade(s, r, 256 + x * foot, 516, l, width * (.55 + .8 * r.random()), x * lean * .5 + r.normal() * .17, (x * .5 + r.normal() * .7) * droop, .22 + .78 * k, 1. if r.random() < dry else 0.)
def stem(s, r, x, y, length, lean, bend, w=1.5, col=(112, 124, 62)):
    p = curve(x, y, length, lean, bend, 20); u = np.linspace(0, 1, 20)[:, None]; s.strip(p, np.full(20, w * .5) * np.linspace(1, .6, 20), list(mix(col, (150, 142, 84), 1) * u * .7 + np.array(col, float) * (1 - u * .7)), .12); return p
def seed(s, r, x, y, a, l, w, col): c = np.array(col, float) * (.8 + .4 * r.random()); s.dot(x + np.sin(a) * l * .5, y - np.cos(a) * l * .5, w * .5, l * .5, c, a)

def panicle(s, r, p, span, kind):
    """Seed heads along the upper end of a stem p."""
    q = p[-9:]; t = np.linspace(0, 1, len(q)); at = lambda v: np.array([np.interp(v, t, q[:, 0]), np.interp(v, t, q[:, 1])]); TAN = [(146, 124, 80), (130, 108, 72), (122, 92, 68), (158, 138, 94)]; PINK = [(126, 86, 76), (138, 102, 84), (118, 96, 68)]
    if kind == 'timothy':
        for v in np.linspace(.50, 1, 56):
            for side in (-1, -.5, 0, .5, 1): c = at(v); e = 3.5 * (1 - ((v - .75) / .255) ** 4) ** .5 if abs(v - .75) < .255 else .4; seed(s, r, c[0] + side * e, c[1], side * .9 + r.normal() * .12, 4.2, 1.9, mix((98, 106, 64), (132, 118, 84), r.random()))
        return
    if kind == 'cocksfoot':
        for v, side, l in ((.12, -1, 40), (.30, 1, 30), (.48, -1, 20), (.60, 1, 14), (.72, -1, 8), (.84, 0, 5), (.95, 0, 3)):
            c = at(v); a = side * (.55 + .2 * r.random()); b = curve(c[0], c[1], l, a, .25, 8); s.strip(b, np.full(8, .55), [np.array((140, 138, 84), float)] * 8); e = b[-1]
            for _ in range(46): seed(s, r, e[0] + r.normal() * 5.5 + np.sin(a) * 4, e[1] + r.normal() * 7.5, a + r.normal() * .5, 7, 2.0, mix((98, 98, 60), (130, 108, 86), r.random()))
        return
    n, reach = (15, 46) if kind == 'meadow' else (22, 34)
    for i in range(n):
        v = i / n; c = at(v); l = reach * (1 - v) ** .75 * (.7 + .5 * r.random()) + 5; side = -1 if i % 2 else 1; a = side * (.95 - .35 * v + r.normal() * .14); b = curve(c[0], c[1], l, a, side * .5, 9); s.strip(b, np.full(9, .42), [np.array((150, 138, 92), float)] * 9, .05)
        for j in range(int(5 + l * (.42 if kind == 'meadow' else .30))): k = r.random() ** .6; e = b[min(8, int(k * 8.99))]; seed(s, r, e[0] + r.normal() * 1.8, e[1] + r.normal() * 1.8, a + r.normal() * .5, 5.6 if kind == 'meadow' else 3.6, 1.9 if kind == 'meadow' else 1.4, (PINK if kind == 'bent' else TAN)[r.integers(3)])

def leaves(s, r, cx, y, n, h, w=5, spread=.5):
    for i in range(n): blade(s, r, cx + r.normal() * 12, y + 4, h * (.5 + .5 * r.random()), w * (.7 + .5 * r.random()), r.normal() * spread, r.normal() * .9, .4 + .6 * i / n)
def trefoil(s, r, x, y, size, k=1., flat=.62):
    a0 = r.random() * 6.28; g = np.array((76, 112, 50), float) * k * (.85 + .3 * r.random())
    for j in range(3):
        a = a0 + j * 2.094; cx, cy = x + np.cos(a) * size * .55, y + np.sin(a) * size * .55 * flat; v = np.array([np.cos(a), np.sin(a) * flat]); v /= np.linalg.norm(v); ang = np.arctan2(v[1], v[0]); s.dot(cx, cy, size * .56, size * .46 * (.6 + .4 * flat), g * (.9 + .2 * r.random()), ang); s.dot(cx + v[0] * size * .06, cy + v[1] * size * .06, size * .15, size * .34 * (.6 + .4 * flat), mix(g, (176, 190, 150), .42), ang); s.dot(cx - v[0] * size * .1, cy - v[1] * size * .1, size * .20, size * .30 * (.6 + .4 * flat), g * .96, ang)

def flower(s, r, cx, y, kind):
    if kind == 'daisy':
        leaves(s, r, cx, y, 9, 130, 5)
        for lean, l, size, tilt in ((-.07, 395, 25, .52), (.16, 300, 21, .42), (-.24, 232, 17, .66)):
            p = stem(s, r, cx + lean * 30, y + 4, l, lean, -lean * .6, 2.3, (92, 116, 56)); x, z = p[-1]
            for ring in (0, 1):
                for j in range(17):
                    a = (j + ring * .5) / 17 * 2 * np.pi + r.normal() * .05; d = np.array([np.cos(a), np.sin(a) * tilt]); q = np.array([x, z]) + d * size * .62 * (.9 + .12 * r.random()); s.dot(q[0], q[1], size * .46, size * .125, np.array((226, 226, 216), float) * ((.80 if ring == 0 else .96) + .05 * r.normal()), np.arctan2(d[1], d[0]))
            for j in range(90): a, q = r.random() * 6.28, r.random() ** .5; s.dot(x + np.cos(a) * size * .30 * q, z - 1.5 + np.sin(a) * size * .30 * q * tilt, 1.5, 1.3, mix((206, 150, 22), (232, 186, 44), r.random()))
    elif kind == 'buttercup':
        leaves(s, r, cx, y, 7, 110, 6)
        for lean, l in ((-.05, 372), (.13, 318), (-.20, 276), (.27, 236), (.05, 330)):
            p = stem(s, r, cx + lean * 24, y + 4, l, lean, lean * .5, 1.7, (96, 122, 56)); x, z = p[-1]
            for j, a in enumerate((-1.25, 1.25, -.62, .62, 0)): s.dot(x + np.sin(a) * 6.5, z - np.cos(a) * 4.5 + 2, 5.2, 7.4, np.array((228, 182, 18), float) * (.80 + .07 * j + .04 * r.normal()), a)
            s.dot(x, z + 1, 3.2, 2.2, (190, 160, 30))
    elif kind == 'clover':
        for i in range(13): a = r.normal() * .5; p = stem(s, r, cx + a * 28, y + 4, 60 + 120 * r.random(), a, a * .5, 1.5, (96, 120, 62)); trefoil(s, r, p[-1][0], p[-1][1], 15 + 6 * r.random(), .7 + .3 * i / 13, .5)
        for lean, l, size in ((-.10, 248, 15), (.20, 206, 14), (.02, 166, 12)):
            p = stem(s, r, cx + lean * 30, y + 4, l, lean, -lean * .4, 2.2, (104, 122, 66)); x, z = p[-1]
            for j in range(120): a = r.normal() * .62; q = .45 + .55 * r.random(); seed(s, r, x + np.sin(a) * size * .55 * q, z + size * .25 - np.cos(a) * size * .55 * q, a, size * .62, 2.0, mix((150, 74, 112), (196, 128, 158), r.random() * (.4 + .6 * q)))
    else:
        leaves(s, r, cx, y, 9, 150, 3.4)
        for lean, l, n in ((-.08, 372, 3), (.15, 318, 2), (-.22, 260, 2)):
            p = stem(s, r, cx + lean * 24, y + 4, l, lean, lean * .8, 1.5, (100, 122, 74))
            for j in range(n):
                q = p[-1 - j * 3]; side = (-1) ** j * (1 if lean > 0 else -1); b = curve(q[0], q[1], 17, side * .9, side * 1.5, 7); s.strip(b, np.full(7, .6), [np.array((104, 120, 80), float)] * 7); x, z = b[-1]; c = np.array((112, 112, 178), float) * (.9 + .2 * r.random())
                s.poly([(x - 3, z), (x + 3, z), (x + 7, z + 8), (x + 9.5, z + 17), (x + 5, z + 15), (x, z + 19), (x - 5, z + 15), (x - 9.5, z + 17), (x - 7, z + 8)], c); s.poly([(x - 1, z + 1), (x + 3, z), (x + 7, z + 8), (x + 9.5, z + 17), (x + 5, z + 15), (x + 1, z + 17)], c * .82)

def grass(path, quality):
    W, H = 2048, 1024; s = Sheet(W, H); parts = []
    def cell(x0, y0, w, h, fn):
        """Its own sheet, so that nothing leans into the neighbour's place."""
        c = Sheet(w, h); fn(c); c.d.rectangle([0, 0, 1 * SS, h * SS], fill=(0, 0, 0, 0)); c.d.rectangle([(w - 1) * SS, 0, w * SS, h * SS], fill=(0, 0, 0, 0)); s.im.paste(c.im, (x0 * SS, y0 * SS))
    def t0(c): sward(c, np.random.default_rng(1), 230, 500, 3.4, .35, .75, .07)                                                # red fescue: fine and dense
    def t1(c): sward(c, np.random.default_rng(2), 84, 540, 8.2, .35, 1.25, .04)                                              # cocksfoot: broad, hangs over
    def t2(c):
        r = np.random.default_rng(3); sward(c, r, 150, 480, 4.8, .35, .95, .13)
        for i in range(4): a = r.normal() * .13; panicle(c, r, stem(c, r, 120 + 90 * i + r.normal() * 12, 516, 380 + 100 * r.random(), a, a * .8 + r.normal() * .18, 1.9), 1, ('meadow', 'bent')[i % 2])
    def t3(c): r = np.random.default_rng(4); sward(c, r, 190, 400, 4.2, .4, 1.1, .10, 215); [trefoil(c, r, 256 + (r.random() * 2 - 1) * 200, 512 - 20 - 130 * r.random(), 13 + 6 * r.random(), .6 + .4 * r.random(), .5) for _ in range(30)]
    for i, f in enumerate((t0, t1, t2, t3)): cell(i * 512, 0, 512, 512, f)
    def head(kind, k):
        def f(c):
            r = np.random.default_rng(20 + k); leaves(c, r, 128, 512, 8, 190, 4.2, .28)
            for lean, l in ((-.05, 475), (.11, 410), (-.15, 350)): panicle(c, r, stem(c, r, 128 + lean * 60, 516, l, lean, lean * .9 + .05, 2.1), 1, kind)
        return f
    for i, k in enumerate(('meadow', 'timothy', 'cocksfoot', 'bent')): cell(i * 256, 512, 256, 512, head(k, i))
    for i, k in enumerate(('daisy', 'buttercup', 'clover', 'harebell')): cell(1024 + i * 256, 512, 256, 512, lambda c, k=k, i=i: flower(c, np.random.default_rng(40 + i), 128, 512, k))
    a = np.asarray(s.im, np.float32); A = a[..., 3:] / 255; big = a[..., :3] * A; f = lambda v: v.reshape(H, SS, W, SS, -1).mean((1, 3)); al = f(A); rgb = f(big) / np.maximum(al, 1e-4)
    g = np.asarray(Image.fromarray(np.uint8(np.clip(rgb, 0, 255)))).astype(np.float32); hole = al[..., 0] < .25; near = distance_transform_edt(hole, return_indices=True)[1]; rgb = np.where(hole[..., None], rgb[near[0], near[1]], rgb)      # colour runs on behind the edges, or smaller copies get dark rims
    far = np.dstack([gaussian_filter(rgb[..., c], 6) for c in range(3)]); w = np.clip(distance_transform_edt(hole) / 10, 0, 1)[..., None]; rgb = rgb * (1 - w) + far * w
    out = np.dstack([np.clip(rgb, 0, 255), np.clip(al * 255, 0, 255)]); Image.fromarray((out + .5).astype(np.uint8), 'RGBA').save(path, quality=quality, alpha_quality=70, method=6, exact=True); print(path, os.path.getsize(path) // 1024, 'KB')

def ground(path, quality, n=1024, metres=2.0):
    r = np.random.default_rng(77); k = n / metres; s = Sheet(n, n, 'RGB', (40, 34, 24)); im = np.asarray(s.im, np.float32)
    def noise(b, seed): q = np.random.default_rng(seed); f = np.fft.fftfreq(n * SS) * n * SS; kk = np.hypot(*np.meshgrid(f, f)); kk[0, 0] = 1; v = np.fft.ifft2(np.fft.fft2(q.standard_normal((n * SS,) * 2)) * kk ** -b * (kk > 2)).real; return (v / v.std()).astype(np.float32)
    im = im * (1 + .22 * noise(1.1, 5))[..., None]; moss = np.clip(noise(1.5, 6) * .8 - .1, 0, 1)[..., None]; im = im * (1 - moss) + moss * np.array([62, 76, 30]) * (1 + .25 * noise(.5, 7))[..., None]; s.im = Image.fromarray(np.uint8(np.clip(im, 0, 255))); s.d = ImageDraw.Draw(s.im)
    def round_(fn, x, y, reach):
        """Whatever crosses an edge comes in again on the other side."""
        st = r.bit_generator.state
        for dx in (-n, 0, n):
            for dy in (-n, 0, n):
                if -reach < x + dx < n + reach and -reach < y + dy < n + reach: r.bit_generator.state = st; fn(x + dx, y + dy)
    def lying(l, w, cols, k0, k1):
        def f(x, y):
            a = r.random() * 6.283; p = curve(x, y, l * (.5 + .7 * r.random()), a, r.normal() * .9, 12); u = np.linspace(0, 1, 12); c = np.array(cols[r.integers(len(cols))], float) * (k0 + (k1 - k0) * r.random()); s.strip(p, np.maximum(w * .5 * (.6 + .5 * r.random()) * (1 - u ** 3), .3), [c * (.92 + .16 * r.random()) for _ in u], .16)
        return f
    layers = [(5200, lying(.13 * k, .0032 * k, STRAW, .22, .48), .16), (3600, lying(.15 * k, .0040 * k, GREEN, .30, .55), .2), (2600, lying(.14 * k, .0032 * k, STRAW, .38, .74), .2), (420, lambda x, y: trefoil(s, r, x, y, .0115 * k * (.8 + .5 * r.random()), .5 + .3 * r.random(), .95), .03), (5200, lying(.17 * k, .0044 * k, GREEN, .46, .92), .2), (500, lambda x, y: trefoil(s, r, x, y, .0125 * k * (.8 + .5 * r.random()), .75 + .3 * r.random(), .95), .03), (2400, lying(.15 * k, .0044 * k, GREEN + STRAW[:1], .70, 1.1), .2)]
    patch = noise(1.6, 9)[::SS, ::SS]
    for num, f, reach in layers:
        for x, y in r.random((num, 2)) * n:
            if num < 1000 and patch[int(y), int(x)] < .25: continue                                         # clover grows in company
            round_(f, x, y, reach * k)
    a = np.asarray(s.im, np.float32).reshape(n, SS, n, SS, 3).mean((1, 3)); Image.fromarray((np.clip(a, 0, 255) + .5).astype(np.uint8)).save(path, quality=quality, method=6); print(path, os.path.getsize(path) // 1024, 'KB')

if __name__ == '__main__':
    p = argparse.ArgumentParser(); p.add_argument('--only', default='grass,ground'); p.add_argument('--out', default=os.path.join(ROOT, 'assets', 'tex')); A = p.parse_args(); os.makedirs(A.out, exist_ok=True)
    if 'grass' in A.only: grass(os.path.join(A.out, 'field_grass.webp'), 78)
    if 'ground' in A.only: ground(os.path.join(A.out, 'field_ground.webp'), 74)
