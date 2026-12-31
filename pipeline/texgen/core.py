"""Periodic maths shared by every surface.

Conventions
  * A `Canvas` is a square, wrap-around sheet: n x n samples covering `mm` millimetres. Everything is specified in
    millimetres, so a feature keeps its real size whatever resolution it is drawn at.
  * Arrays are float32 [row, col]. Row 0 is the TOP of the image, i.e. v = 1. x runs with u, y runs DOWN (against v).
  * Albedo is linear light until the very last step. Heights are millimetres, positive towards the viewer.
  * Surfaces are built 4x finer than they ship, then reduced with `finish()`: colour is averaged as light, slopes are
    averaged as slopes, and the bumps that become too small to see turn into roughness, the way a real surface does it.
"""
import math
import numpy as np, scipy.fft as sf, scipy.ndimage as ni
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw

WORKERS = 2                      # the machine is shared: never use every core
f32 = np.float32


# ------------------------------------------------------------------ small helpers
def lerp(a, b, t): return a + (b - a) * t
def clamp(x, lo=0.0, hi=1.0): return np.clip(x, lo, hi)
def smooth(lo, hi, x):
    """Smoothstep; works with lo > hi for a falling edge."""
    t = np.clip((x - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t)
def srgb(x):
    x = np.clip(x, 0, 1); return np.where(x <= .0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-9), 1 / 2.4) - .055)
def linear(x):
    x = np.asarray(x, f32); return np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
def rgb8(r, g, b): return linear(np.array([r, g, b], f32) / 255)          # pick colours the way a designer does, use them as light
def lum(c): return c[..., 0] * .2126 + c[..., 1] * .7152 + c[..., 2] * .0722
def tint(gray, colour): return gray[..., None] * np.asarray(colour, f32)
def mix(a, b, t): return a + (b - a) * (t[..., None] if a.ndim == 3 and np.ndim(t) == 2 else t)


class Canvas:
    def __init__(s, n, mm, seed):
        s.n, s.mm, s.px, s.rng = n, float(mm), mm / n, np.random.default_rng(seed)

    # -------------------------------------------------------------- coordinates
    def xy(s):
        """Pixel-centre coordinates in millimetres (y down)."""
        a = (np.arange(s.n, dtype=f32) + .5) * s.px; return np.meshgrid(a, a)

    def _freq(s, stretch, angle):
        fx = sf.rfftfreq(s.n, s.px)[None, :].astype(f32); fy = sf.fftfreq(s.n, s.px)[:, None].astype(f32)
        if angle:
            c, k = math.cos(math.radians(angle)), math.sin(math.radians(angle)); fx, fy = fx * c + fy * k, -fx * k + fy * c
        return np.sqrt((fx * stretch) ** 2 + (fy / 1.0) ** 2)

    # -------------------------------------------------------------- noise
    def noise(s, lo, hi=None, beta=1.0, stretch=1.0, angle=0.0):
        """Gaussian noise, zero mean, unit variance, periodic by construction (it is synthesised in the frequency domain).
        lo, hi: shortest and longest wavelength in mm. beta: amplitude falls as f^-beta in between (0 white, 1 cloudy, 2 soft).
        stretch > 1 elongates features along `angle` (degrees, 0 = along u)."""
        hi = hi or s.mm; f = s._freq(stretch, angle); w = np.zeros_like(f); m = f > 0
        w[m] = f[m] ** -beta; w *= np.exp(-(f * lo * .75) ** 4); w *= 1 - np.exp(-(f * hi * 1.1) ** 4)
        spec = sf.rfft2(s.rng.standard_normal((s.n, s.n), f32), workers=WORKERS); spec *= w
        a = sf.irfft2(spec, s=(s.n, s.n), workers=WORKERS).astype(f32); a -= a.mean(); return a / (a.std() + 1e-9)

    def blur(s, a, sigma, sigma_y=None):
        """Wrap-around Gaussian blur, sigma in mm (optionally different along y)."""
        sx = sigma / s.px; sy = sx if sigma_y is None else sigma_y / s.px
        return ni.gaussian_filter(a.astype(f32), (sy, sx), mode='wrap', truncate=3.0)

    def warp(s, a, dx, dy, order=1):
        """Sample `a` at displaced positions (displacement in mm)."""
        r, c = np.meshgrid(np.arange(s.n, dtype=f32), np.arange(s.n, dtype=f32), indexing='ij')
        return ni.map_coordinates(a, [r + dy / s.px, c + dx / s.px], order=order, mode='grid-wrap', output=f32, prefilter=order > 1)

    def cells(s, spacing, jitter=.9, k=2, count=None):
        """Voronoi cells of a jittered grid. Returns (distances [n,n,k] in mm, ids [n,n,k], number of cells)."""
        m = count or max(2, round(s.mm / spacing)); g = (np.arange(m) + .5) / m; X, Y = np.meshgrid(g, g); j = jitter / m
        P = np.stack([X.ravel() + s.rng.uniform(-.5, .5, m * m) * j, Y.ravel() + s.rng.uniform(-.5, .5, m * m) * j], 1) % 1.0
        return s.nearest(P * s.mm, k)

    def nearest(s, pts, k=2):
        """k nearest of the given points (mm) for every pixel, on the wrapped sheet."""
        t = cKDTree(np.mod(pts, s.mm - 1e-6), boxsize=s.mm); X, Y = s.xy()
        d, i = t.query(np.stack([X.ravel(), Y.ravel()], 1), k=k, workers=WORKERS)
        return d.reshape(s.n, s.n, k).astype(f32), i.reshape(s.n, s.n, k).astype(np.int32), len(pts)

    def scatter(s, spacing, tries=12):
        """Blue-noise points (mm): random but never closer than `spacing`, on the wrapped sheet."""
        want = int((s.mm / spacing) ** 2 * tries); P = s.rng.uniform(0, s.mm, (want, 2)); keep = np.ones(want, bool)
        t = cKDTree(P, boxsize=s.mm)
        pairs = t.query_pairs(spacing, output_type='ndarray'); pairs.sort(1)
        order = np.argsort(pairs[:, 0], kind='stable'); pairs = pairs[order]
        for a, b in pairs:                                    # first come, first served: the lower index always wins
            if keep[a]: keep[b] = False
        return P[keep]

    # -------------------------------------------------------------- drawing
    def raster(s, mode='L', fill=0): return Raster(s, mode, fill)

    def edt(s, mask, pad_mm):
        """Distance in mm to the nearest False sample of `mask`, wrapped; exact up to pad_mm."""
        p = min(s.n // 2, int(pad_mm / s.px) + 2); d = ni.distance_transform_edt(np.pad(mask, p, mode='wrap'))
        return (d[p:-p, p:-p] * s.px).astype(f32)


class Raster:
    """PIL drawing in millimetres on the wrapped sheet: whatever leaves one edge re-enters at the opposite one."""
    def __init__(s, cv, mode, fill): s.cv = cv; s.im = Image.new(mode, (cv.n, cv.n), fill); s.d = ImageDraw.Draw(s.im)
    def _copies(s, P, grow=0.0):
        P = np.asarray(P, float) / s.cv.px - .5; n = s.cv.n; lo, hi = P.min(0) - grow, P.max(0) + grow
        for ox in range(-math.floor(hi[0] / n), -math.floor(lo[0] / n) + 1):
            for oy in range(-math.floor(hi[1] / n), -math.floor(lo[1] / n) + 1): yield P + (ox * n, oy * n)
    def polygon(s, P, fill):
        for Q in s._copies(P): s.d.polygon([tuple(p) for p in Q], fill=fill)
    def line(s, P, width, fill):
        w = max(1, width / s.cv.px)
        for Q in s._copies(P, w): s.d.line([tuple(p) for p in Q], fill=fill, width=round(w), joint='curve')
    def ellipse(s, c, rx, ry, fill):
        for Q in s._copies([(c[0] - rx, c[1] - ry), (c[0] + rx, c[1] + ry)]): s.d.ellipse([tuple(Q[0]), tuple(Q[1])], fill=fill)
    def array(s, dtype=f32): return np.asarray(s.im).astype(dtype)


# ------------------------------------------------------------------ shape and light
def slopes(h, px):
    """dh/dx and dh/dy (y down), wrapped central differences."""
    return (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px), (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)

def steep(h, px, rms):
    """Scale a height field until its slopes have the given rms. For low relief that is easier to judge than millimetres, and it
    keeps us honest about the file format: one step of an 8-bit normal is .008, so anything much flatter simply vanishes."""
    sx, sy = slopes(h, px); return h * (rms / (math.sqrt(float((sx * sx + sy * sy).mean())) + 1e-12))

def openness(h, px, radius, ndir=12, steps=6):
    """How much of the sky each point of a height field can see (1 = all): cosine-weighted, from the horizon in ndir directions."""
    out = np.zeros_like(h, f32); rs = np.unique(np.maximum(1, np.round(np.geomspace(1, max(1.01, radius / px), steps)).astype(int)))
    for k in range(ndir):
        a = 2 * math.pi * (k + .5) / ndir; hz = np.zeros_like(h, f32); seen = set()
        for r in rs:
            dx, dy = round(r * math.cos(a)), round(r * math.sin(a))
            if (dx, dy) == (0, 0) or (dx, dy) in seen: continue
            seen.add((dx, dy)); np.maximum(hz, (np.roll(h, (-dy, -dx), (0, 1)) - h) / (math.hypot(dx, dy) * px), out=hz)
        out += 1 / (1 + hz * hz)
    return out / ndir

def in_cavity(albedo, seen):
    """Reflectance of a surface element that sees only the fraction `seen` of the sky, with the light that bounces between the
    walls of the cavity put back. This is why holes in a white tile are grey-cream and not black."""
    v = seen[..., None] if albedo.ndim == 3 else seen; return albedo * v / (1 - albedo * (1 - v))

def shrink(a, k):
    """Box average k x k blocks."""
    if k == 1: return a
    n = a.shape[0] // k; return a.reshape(n, k, n, k, *a.shape[2:]).mean((1, 3), dtype=np.float64).astype(f32)

def finish(cv, albedo, height, rough, out, relief=1.0, tilt=None, max_slope=2.0):
    """Reduce a finely built surface to `out` pixels. Returns dict(a = linear albedo, n = normal.xy, r = roughness).
    tilt: optional extra (sx, sy) slopes, for features that are easier to describe as slopes than as heights."""
    k = cv.n // out; rough = np.broadcast_to(np.asarray(rough, f32), (cv.n, cv.n))
    if height is None: sx = sy = np.zeros((cv.n, cv.n), f32)
    else: sx, sy = slopes(height, cv.px); sx, sy = sx * relief, sy * relief
    if tilt is not None: sx, sy = sx + tilt[0], sy + tilt[1]
    m = np.sqrt(1 + (sx * sx + sy * sy) / max_slope ** 2); sx, sy = sx / m, sy / m            # tame near-vertical walls
    mx, my = shrink(sx, k), shrink(sy, k); var = shrink(sx * sx + sy * sy, k) - mx * mx - my * my
    al2 = shrink(rough, k) ** 4 + np.maximum(var, 0)                                           # slope variance adds to GGX alpha^2
    r = np.clip(al2, 0, 1) ** .25; inv = 1 / np.sqrt(1 + mx * mx + my * my)
    a = shrink(albedo, k); a = np.repeat(a[..., None], 3, 2) if a.ndim == 2 else a
    return dict(a=np.clip(a, 0, 1), n=np.stack([-mx * inv, my * inv], 2), r=r)                 # y is down here, v is up: hence +my


def soften(n, r, sigma):
    """Take relief finer than `sigma` pixels out of a normal map and hand it to the roughness, as finish() does. The finest bumps
    are the first thing lossy compression turns into noise, so it is better to remove them honestly than to have them mangled."""
    if not sigma: return n, r
    g = lambda a: ni.gaussian_filter(a, sigma, mode='wrap'); s = n / np.sqrt(np.maximum(1 - (n * n).sum(2, keepdims=True), 1e-3)); m = np.stack([g(s[..., 0]), g(s[..., 1])], 2); mm = (m * m).sum(2)
    return m / np.sqrt(1 + mm)[..., None], np.clip(g(r ** 4) + np.maximum(g((s * s).sum(2)) - mm, 0), 0, 1) ** .25


# ------------------------------------------------------------------ packing irregular chips (terrazzo, asphalt)
def chip_shapes(rng, R, sharp=.35, aspect=(1.0, 1.7)):
    """Convex crushed-stone outlines: list of [k,2] arrays in mm around 0. R = outer radius of each."""
    out = []
    for r in R:
        k = rng.integers(4, 9); a = np.sort((np.arange(k) + rng.uniform(-sharp, sharp, k)) / k * 2 * math.pi); q = r * rng.uniform(.78, 1.0, k)
        asp = rng.uniform(*aspect); t = rng.uniform(0, math.pi); P = np.stack([np.cos(a) * q, np.sin(a) * q / asp], 1)
        c, s = math.cos(t), math.sin(t); out.append(P @ np.array([[c, s], [-s, c]]))
    return out

def pack_chips(cv, grades, gap, rounds=4, sharp=.35, aspect=(1.0, 1.7), verbose=False):
    """Fill the sheet with chips, large grades first, each new chip settling into the space that is left.
    grades: [(outer diameter lo, hi in mm, wanted area fraction)]. Returns (id map, 0 = binder; arrays: centre, radius)."""
    ids = np.zeros((cv.n, cv.n), np.int32); C, S = [], []; n = 0
    for lo, hi, frac in grades:
        got = 0.0
        for _ in range(rounds):
            free = cv.edt(ids == 0, hi) if n else np.full((cv.n, cv.n), 1e9, f32)
            need = (frac - got) * cv.mm ** 2 / (.60 * math.pi / 4 * ((lo + hi) / 2) ** 2)
            if need < 1: break
            m = int(min(need * 3, 400000)); d = cv.rng.uniform(lo, hi, m); p = cv.rng.integers(0, cv.n, (m * 4, 2)); room = free[p[:, 0], p[:, 1]]
            ok = np.flatnonzero(room > lo * .36 + gap)[:m]                                      # the centre must have room for the chip's narrow side
            if not len(ok): break
            P = (p[ok][:, ::-1] + .5) * cv.px; d = d[:len(ok)]; t = cKDTree(P, boxsize=cv.mm); pairs = t.query_pairs(hi * .86, output_type='ndarray'); pairs.sort(1)
            pairs = pairs[np.hypot(*(np.abs(P[pairs[:, 0]] - P[pairs[:, 1]]) - cv.mm * (np.abs(P[pairs[:, 0]] - P[pairs[:, 1]]) > cv.mm / 2)).T) < (d[pairs[:, 0]] + d[pairs[:, 1]]) * .43]
            keep = np.ones(len(P), bool)
            for a, b in pairs[np.argsort(pairs[:, 0], kind='stable')]:
                if keep[a]: keep[b] = False
            sel = np.flatnonzero(keep)[:int(need)]; ra = cv.raster('I')
            for i, shp in zip(sel, chip_shapes(cv.rng, d[sel] / 2, sharp, aspect)):
                n += 1; ra.polygon(shp + P[i], n); C.append(P[i]); S.append(d[i] / 2)
            new = ra.array(np.int32); put = (ids == 0) & (free > gap) & (new > 0); ids[put] = new[put]; got += put.mean()
        if verbose: print(f'   grade {lo}-{hi} mm: {got:.3f} of {frac:.3f}, {n} chips')
    return ids, np.array(C), np.array(S)

def spread(rng, centres, mm, spacing, among=None):
    """Pick a subset of points that keeps its distance: used so that rare chips never form a cluster the eye can find again."""
    idx = rng.permutation(len(centres) if among is None else among); t = cKDTree(centres[idx], boxsize=mm); keep = np.ones(len(idx), bool)
    for i in range(len(idx)):
        if keep[i]:
            for j in t.query_ball_point(centres[idx[i]], spacing):
                if j > i: keep[j] = False
    return idx[keep]
