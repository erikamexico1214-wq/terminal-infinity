"""The clouds over the field (assets/tex/field_sky.webp, field_sky_t.webp): one morning, marched through offline.

usage: python pipeline/field_sky.py [--size 2048] [--out assets/tex] [--preview x.png]      needs numpy, scipy, Pillow

Both pictures look straight up. The zenith is in the middle, the horizon is the circle that touches the edges, x is east (+x), down the picture is
+z, and the distance from the middle is 1 - (elevation / 90 deg) ^ .8, which gives the horizon the most pixels: that is where clouds are small.
  field_sky.webp     light that comes from the clouds themselves, already weighed by how much of them there is: (c / MAX) ^ (1 / 2.2)
  field_sky_t.webp   how much of the clear sky behind them gets through (1 = no cloud)
Three storeys: a broken sheet of altocumulus (a real volume: density, self-shadow, light that goes round the droplets towards the eye), ice far above
it, and long low bars out over the horizon. The sun is the one of src/world/field_light.js; for the clouds it stands a little lower than it does
for the grass, so that it reaches their undersides."""
import argparse, os
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); MAX = 6.0; EARTH = 6.371e6
AZ, SUN_E, LOW_E = .42, .15, .055
SUN = np.array([np.sin(AZ) * np.cos(SUN_E), np.sin(SUN_E), -np.cos(AZ) * np.cos(SUN_E)]); LIT = np.array([np.sin(AZ) * np.cos(LOW_E), np.sin(LOW_E), -np.cos(AZ) * np.cos(LOW_E)])

# ---------------------------------------------------------------- noise that repeats: 3D for the volume, 2D for where the clouds are
def spectrum(shape, beta, seed, lo=0, aniso=None):
    """Gaussian noise with a power law, periodic by construction; scaled to mean 0, deviation 1."""
    r = np.random.default_rng(seed); f = [np.fft.fftfreq(n) * n for n in shape]; g = np.meshgrid(*f, indexing='ij')
    if aniso: g = [a * k for a, k in zip(g, aniso)]
    k = np.sqrt(sum(a * a for a in g)); k[(0,) * len(shape)] = 1; amp = k ** (-beta) * (k >= lo); amp[(0,) * len(shape)] = 0
    n = np.fft.ifftn(np.fft.fftn(r.standard_normal(shape)) * amp).real; return ((n - n.mean()) / n.std()).astype(np.float32)
def cells(n, count, seed):
    """Distance to the nearest of a few points, periodic: 1 in the middle of a puff, 0 between them."""
    from scipy.spatial import cKDTree
    p = np.random.default_rng(seed).random((count, 3)); t = cKDTree(p, boxsize=1.0); g = (np.stack(np.meshgrid(*[np.arange(n)] * 3, indexing='ij'), -1).reshape(-1, 3) + .5) / n
    d = t.query(g, workers=2)[0].reshape(n, n, n) * count ** (1 / 3); return np.clip(1 - d, 0, 1).astype(np.float32)
def look(t, *c):
    """Linear lookup in a periodic table; coordinates in turns of the table."""
    return map_coordinates(t, [np.mod(a, 1) * n for a, n in zip(c, t.shape)], order=1, mode='grid-wrap', prefilter=False).astype(np.float32)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

class Air:
    def __init__(s):
        N = 128; puff = cells(N, 210, 3); fine = cells(N, 1500, 4); s.v = (.62 * puff + .38 * fine).astype(np.float32); s.w = spectrum((N, N, N), 2.1, 5)
        s.big = spectrum((512, 512), 1.75, 21); s.band = spectrum((512, 512), 1.5, 8, aniso=(1, 1)); s.ice = spectrum((1024, 1024), 1.35, 12, aniso=(1, 7)); s.ice2 = spectrum((1024, 1024), 1.15, 13, aniso=(1, 3.2)); s.flat = spectrum((512, 512), 1.7, 31, aniso=(1, 3.4))
BASE, TOP = 2550., 3020.
def coverage(a, x, z):
    """Where the sheet of altocumulus is: fields several kilometres wide, drawn up into rolls across the wind."""
    c, s = np.cos(.55), np.sin(.55); u, w = x * c + z * s, -x * s + z * c
    big = look(a.big, x / 43000 + .31, z / 43000 + .12); mid = look(a.band, x / 8200 + .2, z / 8200); roll = np.sin(u / 1060 * 2 * np.pi + 1.5 * mid + 2.0 * look(a.band, x / 21000, z / 21000 + .4)); gap = np.exp(-((x - 6900) ** 2 + (z + 15400) ** 2) / 7600. ** 2)
    return smooth(-.9, 1.7, big + .45 * mid) * .98 - .36 + .28 * roll * smooth(-1.2, .6, big) - .80 * gap                    # the sun stands in a gap
def density(a, x, y, z, cov, cheap=False):
    h = (y - BASE) / (TOP - BASE); wx, wz = look(a.band, x / 15000, z / 15000 + .6), look(a.band, x / 15000 + .5, z / 15000); x, z = x + 420 * wx, z + 420 * wz; n = look(a.v, x / 2300, y / 2300, z / 2300)      # bent, or the table shows its period far out
    d = cov + .95 * (n - .42)
    d = d - (1 - smooth(0, .16, h)) * .5 - smooth(.30, 1.0, h) * .62
    if not cheap: d = d - .085 * look(a.w, x / 900, y / 900, z / 900) - .035 * look(a.w, x / 260 + .3, y / 260, z / 260)
    return np.clip(d, 0, 1) * ((h > 0) & (h < 1))
def hit(s, c, h):
    """Metres along the ray to the height h above a round earth."""
    k = c * c / EARTH; return np.where(k < 1e-12, h / np.maximum(s, 1e-6), (-s + np.sqrt(s * s + 2 * h * k)) / np.maximum(k, 1e-12))
hg = lambda mu, g: (1 - g * g) / (1 + g * g - 2 * g * mu) ** 1.5
def march(a, d, steps=26, lights=6):
    """→ light (rgb) and clear (one number) for rays d (n, 3)."""
    d = d.astype(np.float32); s, c = d[:, 1], np.sqrt(np.maximum(1 - d[:, 1] ** 2, 0)); mu = d @ SUN.astype(np.float32); low = np.exp(-s * 5.5)
    toward = .5 + .5 * (d[:, 0] * np.sin(AZ) - d[:, 2] * np.cos(AZ)) / np.maximum(c, 1e-4)
    sunc = np.array([3.7, 2.05, 1.02]) * (1 - low[:, None] * np.array([.02, .20, .42])); warm = np.array([.86, .50, .40]); cool = np.array([.20, .26, .41])
    rgb = np.zeros((len(d), 3), np.float32); T = np.ones(len(d), np.float32)
    # --- the sheet
    t0, t1 = hit(s, c, BASE), hit(s, c, TOP); dt = (t1 - t0) / steps; keep = np.exp(-(t0 / 62000.) ** 1.6); jit = np.random.default_rng(1).random(len(d)).astype(np.float32); sun = np.zeros(len(d), np.float32); amb = np.zeros(len(d), np.float32); under = np.zeros(len(d), np.float32)
    phase = .11 * hg(mu, .80) + .36 * hg(mu, .42) + .30 * hg(mu, -.15); phase = np.minimum(phase, 2.9); SIG = .0125
    for i in range(steps):
        t = t0 + (i + jit) * dt; x, z = d[:, 0] * t, d[:, 2] * t; y = d[:, 1] * t + (c * t) ** 2 / (2 * EARTH); live = T > .012
        cov = coverage(a, x, z); rho = np.zeros_like(x); m = live & (cov > -.55); rho[m] = density(a, x[m], y[m], z[m], cov[m]); m = rho > 1e-3
        if not m.any(): continue
        od = np.zeros(m.sum(), np.float32); xm, ym, zm = x[m], y[m], z[m]; step = 42.
        for j in range(lights): q = step * (j + .5) if j == 0 else q + step; step *= 1.45; lx, ly, lz = xm + LIT[0] * q, ym + LIT[1] * q, zm + LIT[2] * q; od += density(a, lx, ly, lz, coverage(a, lx, lz), True) * step
        od *= SIG; h = (ym - BASE) / (TOP - BASE); S = np.exp(-od) + .36 * np.exp(-od * .30) * (1 - np.exp(-od * 1.2 - .12)) + .09 * np.exp(-od * .07)      # once scattered, several times, and what the whole cloud passes on
        e = 1 - np.exp(-rho[m] * SIG * np.minimum(dt[m], 260.)); w = T[m] * e; sun[m] += w * S; amb[m] += w * (.45 + .55 * smooth(-.1, .9, h)); under[m] += w * (1 - smooth(0, .75, h)); T[m] *= 1 - e
    sheet = sun[:, None] * sunc * phase[:, None] * .68 + amb[:, None] * cool * .66 + under[:, None] * warm * (.12 + .26 * toward[:, None] ** 2)
    o = (1 - T) * keep; rgb += sheet * keep[:, None]; T = 1 - o
    # --- ice, eight kilometres up, seen through the gaps
    t = hit(s, c, 8200.); x, z = d[:, 0] * t, d[:, 2] * t; bend = look(a.big, x / 90000 + .7, z / 90000); u, w = x * .80 - z * .60, x * .60 + z * .80; u = u + 5200 * bend
    f = look(a.ice, w / 46000 + .1, u / 46000) * .8 + .55 * look(a.ice2, w / 17000, u / 17000 + .3) + .25 * look(a.ice2, w / 6100 + .2, u / 6100); mask = smooth(-.5, 1.3, look(a.big, x / 88000 + .05, z / 88000 + .55)); tau = np.maximum(f * .55 + .28, 0) ** 1.7 * mask * .42
    path = np.minimum(1 / np.maximum(s, .09), 5.); o2 = (1 - np.exp(-tau * path * .55)) * np.exp(-(t / 150000.) ** 2); ph = .11 * hg(mu, .86) + .42 * hg(mu, .3) + .32
    rgb += (T * o2)[:, None] * (sunc * np.minimum(ph, 3.2)[:, None] * .40 + cool * .55); T = T * (1 - o2 * .80)
    # --- bars of low cloud far out, thin from here, bright along the edge that looks at the sun
    t = hit(s, c, 1500.); x, z = d[:, 0] * t, d[:, 2] * t; el = np.degrees(np.arcsin(np.clip(s, 0, 1))); az = np.arctan2(d[:, 0], -d[:, 2]); p = look(a.flat, el / 21. + .13, az / (2 * np.pi) * 2 + .37) + .38 * look(a.band, el / 6., az * 1.9 / np.pi + .1) + .17 * look(a.band, el / 1.9, az * 6 / np.pi)
    env = smooth(1.1, 3.2, el) * (1 - smooth(5.5, 12.5, el)) * (1 - .75 * np.exp(-((az - AZ) / .16) ** 2 - ((el - 8.6) / 3.2) ** 2)); b = smooth(.42, 1.25, p) * env; e = look(a.flat, (el + .45) / 21. + .13, az / (2 * np.pi) * 2 + .37) + .38 * look(a.band, (el + .45) / 6., az * 1.9 / np.pi + .1); rim = np.clip(smooth(.42, 1.25, p) - smooth(.42, 1.25, e) + .18, 0, 1)
    o3 = b * .62; col = np.array([.60, .47, .46]) * (.55 + .75 * toward[:, None] ** 2) + sunc * (rim * (.16 + .55 * np.minimum(phase, 2.2)))[:, None] * .75; rgb = rgb * (1 - o3[:, None]) + o3[:, None] * col; T = T * (1 - o3)
    return rgb, T

def main():
    p = argparse.ArgumentParser(); p.add_argument('--size', type=int, default=2048); p.add_argument('--out', default=os.path.join(ROOT, 'assets', 'tex')); p.add_argument('--preview'); p.add_argument('--quality', type=int, default=82); A = p.parse_args()
    n = A.size; g = (np.arange(n) + .5) / n * 2 - 1; X, Z = np.meshgrid(g, g); R = np.hypot(X, Z); rr = np.clip(1 - np.minimum(R, 1), 0, 1); e = np.pi / 2 * rr ** 1.25; k = np.cos(e) / np.maximum(R, 1e-6); d = np.stack([X * k, np.sin(e), Z * k], -1).reshape(-1, 3)
    a = Air(); ok = (R < 1.02).reshape(-1); idx = np.flatnonzero(ok); rgb = np.zeros((n * n, 3), np.float32); T = np.ones(n * n, np.float32); parts = np.array_split(idx, max(1, len(idx) // 60000))
    def work(i): rgb[i], T[i] = march(a, d[i])
    with ThreadPoolExecutor(2) as ex: list(ex.map(work, parts))
    rgb = rgb.reshape(n, n, 3); T = T.reshape(n, n)
    for c in range(3): rgb[..., c] = gaussian_filter(rgb[..., c], .55)                                     # the rays were jittered: what is left of that
    T = gaussian_filter(T, .55); os.makedirs(A.out, exist_ok=True)
    enc = np.clip(rgb / MAX, 0, 1) ** (1 / 2.2); Image.fromarray((enc * 255 + .5).astype(np.uint8)).save(os.path.join(A.out, 'field_sky.webp'), quality=A.quality, method=6); Image.fromarray((np.clip(T, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(A.out, 'field_sky_t.webp'), quality=A.quality - 18, method=6)
    print('max', rgb.max(), 'share of sky', T.mean(), [os.path.getsize(os.path.join(A.out, f)) // 1024 for f in ('field_sky.webp', 'field_sky_t.webp')], 'KB')
    if A.preview: preview(rgb, T, A.preview)

def clear(d):
    """skyColor() of field_light.js, for the preview."""
    top, lowc, sc = np.array([.20, .31, .50]), np.array([.95, .74, .55]), np.array([3.1, 1.95, 1.02]); h = np.maximum(d[..., 1], 0); s = np.maximum(d @ SUN, 0); low = np.exp(-h * 5.5)[..., None]; f = d[..., [0, 2]] / np.maximum(np.linalg.norm(d[..., [0, 2]], axis=-1, keepdims=True), 1e-5); sh = SUN[[0, 2]] / np.hypot(SUN[0], SUN[2]); m = low * (.55 + .45 * (.5 + .5 * (f @ sh)[..., None]) ** 2)
    return top * (1 - m) + lowc * m + sc * (.10 * s ** 6 + .30 * s ** 48 + .9 * s ** 420)[..., None] * (.35 + .65 * low)
def preview(rgb, T, path):
    """Three views: towards the tree, straight up, and back."""
    n = len(T); W, H = 760, 428; out = []
    for yaw, pitch in ((.12, .30), (0, 1.25), (np.pi, .35)):
        f = .5 * H / np.tan(np.radians(34)); x, y = np.meshgrid((np.arange(W) + .5 - W / 2) / f, (H / 2 - np.arange(H) - .5) / f); v = np.stack([x, y, -np.ones_like(x)], -1); v /= np.linalg.norm(v, axis=-1, keepdims=True); cp, sp = np.cos(pitch), np.sin(pitch); v = np.stack([v[..., 0], v[..., 1] * cp - v[..., 2] * sp, v[..., 1] * sp + v[..., 2] * cp], -1); cy, sy = np.cos(-yaw), np.sin(-yaw); v = np.stack([v[..., 0] * cy + v[..., 2] * sy, v[..., 1], -v[..., 0] * sy + v[..., 2] * cy], -1)
        el = np.arcsin(np.clip(v[..., 1], 0, 1)); r = 1 - (el / (np.pi / 2)) ** .8; q = np.maximum(np.hypot(v[..., 0], v[..., 2]), 1e-6); u, w = (v[..., 0] / q * r * .5 + .5) * n - .5, (v[..., 2] / q * r * .5 + .5) * n - .5
        c = np.stack([map_coordinates(rgb[..., i], [w, u], order=1, mode='nearest') for i in range(3)], -1) + clear(v) * map_coordinates(T, [w, u], order=1, mode='nearest')[..., None]; c = np.where(v[..., 1:2] < 0, .05, c); c = 1 - np.exp(-c * 1.1); out.append(c)
    Image.fromarray((np.clip(np.vstack(out), 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(path)
if __name__ == '__main__': main()
