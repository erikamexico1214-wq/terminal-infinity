"""Take the sand out of the baked light.  blpy pipeline/clean_maps.py [--out DIR] [--report] NAME ...

Open Image Denoise sees a light map as a flat picture. Broad walls come out clean, but a door frame is a strip three texels wide between
strangers, so its noise survives as speckles. This pass knows where every texel sits in the room: it averages along the same surface, within
a few texels, never across a corner, and only where the light is really noisy. Works on the packed files in assets/mod and may be repeated.

The small map carries five unrelated lights as colour channels of one JPEG. A light that does not exist in a room is stored as its own
noise, blown up to full scale, and the colour coding of JPEG would spread that over the others: such channels are emptied first."""
import sys, os, math, argparse, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tpak
from PIL import Image
from scipy.ndimage import distance_transform_edt, uniform_filter, label, maximum
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R, EDGE = 9, .8                                  # texels: reach of the average, and how far outside its triangle a texel still belongs to it

def surface(meta, arr, size):
    """Per texel: place in the room, direction, metres per texel, and how deep inside its triangle it lies (negative: outside)."""
    P = arr['shell.p'] / 32767. * meta['shell']['s']; N = arr['shell.n'] / 127.; L = arr['shell.l'] / 65535. * size; L = np.stack([L[:, 0], size - L[:, 1]], 1)
    pos = np.zeros((size, size, 3), np.float32); nor = np.zeros((size, size, 3), np.float32); scale = np.zeros((size, size), np.float32); depth = np.full((size, size), -9., np.float32)
    for t in arr['shell.i'].reshape(-1, 3).astype(int):
        a, b, c = L[t]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c) - EDGE).astype(int).clip(0, size - 1); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c) + EDGE).astype(int).clip(1, size); area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(area) < 1e-4: continue
        x = np.arange(x0, x1)[None] + .5; y = np.arange(y0, y1)[:, None] + .5; e = []
        for p, q in ((b, c), (c, a), (a, b)): e.append(((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / area)          # barycentric
        h = [abs(area) / max(1e-6, math.hypot(*(q - p))) for p, q in ((b, c), (c, a), (a, b))]; d = np.minimum(np.minimum(e[0] * h[0], e[1] * h[1]), e[2] * h[2])
        s = (slice(y0, y1), slice(x0, x1)); new = (d > depth[s]) & (d > -EDGE)
        if not new.any(): continue
        w = np.stack(e, -1)[new]; V = P[t]; depth[s][new] = d[new]; pos[s][new] = w @ V; nor[s][new] = w @ N[t]
        scale[s][new] = math.sqrt(np.linalg.norm(np.cross(V[1] - V[0], V[2] - V[0])) / abs(area))
    nor /= np.maximum(np.linalg.norm(nor, axis=-1, keepdims=True), 1e-6); return pos, nor, scale, depth

def average(v, guide, S, where, reach, sigma, tone):
    """Mean of v over neighbours on the same surface, for the texels in `where`. tone: how different in brightness a neighbour may be."""
    pos, nor, scale, depth = S; size = v.shape[0]; yy, xx = np.nonzero(where); P, N, s = pos[yy, xx], nor[yy, xx], scale[yy, xx]; G = guide[yy, xx]; acc = np.zeros((len(yy), v.shape[2]), np.float32); tot = np.zeros(len(yy), np.float32)
    for dy in range(-reach, reach + 1):
        for dx in range(-reach, reach + 1):
            if dx * dx + dy * dy > reach * reach: continue
            y, x = yy + dy, xx + dx; ok = (y >= 0) & (y < size) & (x >= 0) & (x < size); y, x = y.clip(0, size - 1), x.clip(0, size - 1); ok &= depth[y, x] >= 0
            d = pos[y, x] - P; w = np.exp(-(d * d).sum(1) / (2 * (sigma * s) ** 2 + 1e-9)) * np.maximum(0, (nor[y, x] * N).sum(1)) ** 12 * ok
            if tone: k = (guide[y, x] - G) / (tone * (G + 10)); w *= np.exp(-.5 * (k * k).max(1))
            acc += v[y, x] * w[:, None]; tot += w
    out = v.copy(); good = tot > 1e-4; out[yy[good], xx[good]] = acc[good] / tot[good, None]; return out

def lines(g, mine):
    """1 where the picture has a direction, like the grooves of a panelled door; 0 where it is only restless. Strips narrower than 13 texels
    always count as restless: along them everything has a direction."""
    def slope(axis):
        a, b = np.roll(g, 1, axis), np.roll(g, -1, axis); ok = np.roll(mine, 1, axis) & np.roll(mine, -1, axis) & mine; return np.where(ok, (b - a) * .5, 0).astype(np.float64)
    y, x = slope(0), slope(1); box = lambda a: uniform_filter(a, 9); xx, yy, xy = box(x * x), box(y * y), box(x * y); c = np.sqrt((xx - yy) ** 2 + 4 * xy * xy) / (xx + yy + 1e-3); c = np.clip((c - .30) / .30, 0, 1)
    n, _ = label(mine); wide = np.concatenate([[0], np.atleast_1d(maximum(distance_transform_edt(mine), n, np.arange(1, n.max() + 1)))])[n] > 6.5; return np.where(wide, c, 0)

def clean(v, S):
    """v: size x size x channels, as stored (cube roots, 0..255). Returns the cleaned picture and the share of texels that needed it."""
    depth = S[3]; mine = depth > -EDGE; soft = average(v, v, S, mine, 2, 1.5, 0); dev = ((v - soft) / (soft + 10)) ** 2; m = mine.astype(np.float32); near = np.maximum(uniform_filter(m, 7), 1e-4)
    noise = np.sqrt(np.maximum(0, np.stack([uniform_filter((dev[..., k] * m).astype(np.float64), 7) / near for k in range(v.shape[2])], -1))); k = np.clip((noise - .010) / .020, 0, 1); k = k * k * (3 - 2 * k) * (1 - lines(soft.mean(-1), mine))[..., None]; todo = mine & (k.max(-1) > .02)
    guide = average(soft, soft, S, todo, 4, 2.5, .30); strong = average(v, guide, S, todo, R, 3.6, .16); strong = average(strong, strong, S, todo, 3, 2., .12)
    out = np.where(mine[..., None], v + (strong - v) * k, 0); i = distance_transform_edt(~mine, return_distances=False, return_indices=True); return out[i[0], i[1]], todo.sum() / max(1, mine.sum()), noise[mine].mean()

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('names', nargs='+'); ap.add_argument('--out', default=os.path.join(ROOT, 'assets', 'mod')); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True); src = os.path.join(ROOT, 'assets', 'mod')
    for name in a.names:
        meta, arr = tpak.read(f'{src}/{name}.tpk'); A, B = (np.asarray(Image.open(f'{src}/{name}_{x}.webp').convert('RGB')).astype(np.float32) for x in 'ab'); M = np.asarray(Image.open(f'{src}/{name}_m.jpg').convert('RGB')).astype(np.float32); said = []; h = M.shape[0]
        V, share, noise = clean(np.concatenate([A, B], 2), surface(meta, arr, A.shape[0])); said.append(f'{share:.0%} of the big maps (noise {noise:.3f})')
        five = np.concatenate([M[:, :h], M[:, h:]], 2); five[..., [k for k, n in enumerate(('left', 'right', 'flick', 'special', 'flash')) if meta['lm'][n] < .02] + [5]] = 0
        W, share, noise = clean(five, surface(meta, arr, h)); said.append(f'{share:.0%} of the small ones (noise {noise:.3f})'); u8 = lambda x: np.clip(np.round(x), 0, 255).astype(np.uint8)
        Image.fromarray(u8(V[..., :3])).save(f'{a.out}/{name}_a.webp', quality=88, method=6); Image.fromarray(u8(V[..., 3:])).save(f'{a.out}/{name}_b.webp', quality=86, method=6)
        Image.fromarray(u8(np.concatenate([W[..., :3], W[..., 3:]], 1))).save(f'{a.out}/{name}_m.jpg', quality=95, subsampling=0, optimize=True)
        print(name, 'averaged', ', '.join(said), [os.path.getsize(f'{a.out}/{name}{x}') // 1024 for x in ('_a.webp', '_b.webp', '_m.jpg')], 'KB', flush=True)
main()
