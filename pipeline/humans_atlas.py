"""One texture atlas per traveller: re-pack the UV islands of Rocketbox's 2048 px maps by how closely people look at them
(eyes > face > hands > clothes), then resample colour, normals and roughness into it."""
import io
import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, gaussian_filter
from scipy.signal import fftconvolve
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

to_lin = lambda s: np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
to_srgb = lambda l: np.where(l <= .0031308, l * 12.92, 1.055 * np.clip(l, 0, None) ** (1 / 2.4) - .055)


def raster(XY, size, cb):
    """Call cb(t, rows, cols, bary) with the pixel centres covered by each triangle XY [t,3,2] (pixels, y down)."""
    H, W = size; lo = np.maximum(np.ceil(XY.min(1) - .5), 0).astype(int); hi = np.minimum(np.floor(XY.max(1) - .5), [W - 1, H - 1]).astype(int)
    a, b, c = XY[:, 0], XY[:, 1], XY[:, 2]; det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
    for t in np.nonzero((np.abs(det) > 1e-9) & (hi >= lo).all(1))[0]:
        xs = np.arange(lo[t, 0], hi[t, 0] + 1); ys = np.arange(lo[t, 1], hi[t, 1] + 1); px = xs[None, :] + .5 - a[t, 0]; py = ys[:, None] + .5 - a[t, 1]
        u = (px * (c[t, 1] - a[t, 1]) - (c[t, 0] - a[t, 0]) * py) / det[t]; v = ((b[t, 0] - a[t, 0]) * py - px * (b[t, 1] - a[t, 1])) / det[t]
        m = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6); r, k = np.nonzero(m)
        if len(r): cb(t, ys[r], xs[k], np.stack([1 - u[m] - v[m], u[m], v[m]], 1))


def islands(src, UV, M, I, res=1024):
    """Triangle -> chart id. Islands that reuse the same texture area (both eyes, two-sided hair cards) share one chart."""
    key = np.concatenate([src[:, None], np.round(UV * 8192).astype(np.int64), M[:, None]], 1); _, w = np.unique(key, axis=0, return_inverse=True); w = w.reshape(-1)[I]; n = w.max() + 1
    lab = connected_components(coo_matrix((np.ones(len(w) * 2), (np.r_[w[:, 0], w[:, 1]], np.r_[w[:, 1], w[:, 2]])), shape=(n, n)), directed=False)[1][w[:, 0]]
    _, lab = np.unique(lab, return_inverse=True); parent = list(range(lab.max() + 1))
    def find(a):
        while parent[a] != a: a = parent[a]
        return a
    XY = np.stack([UV[I][..., 0], 1 - UV[I][..., 1]], 2) * res; own = {m: np.full((res, res), -1) for m in np.unique(M)}; cover = np.bincount(lab) * 0
    for c in np.argsort(-np.bincount(lab)):
        ts = np.nonzero(lab == c)[0]; g = own[M[I[ts[0], 0]]]; mine = np.zeros((res, res), bool)
        raster(XY[ts], (res, res), lambda t, r, k, b: mine.__setitem__((r, k), True)); cover[c] = mine.sum()
        hit = g[mine]; hit = hit[hit >= 0]
        for o in np.unique(hit):
            if (hit == o).sum() > .04 * min(max(cover[c], 1), max(cover[o], 1)): parent[find(c)] = find(o)
        g[mine & (g < 0)] = c
    root = np.array([find(a) for a in range(len(parent))]); return np.unique(root[lab], return_inverse=True)[1].reshape(-1)


class Chart:
    """Source-texel rectangle -> atlas pixels through separable monotone warps, then a quarter-turn and an offset."""
    def __init__(self, uv, scale, focus=None):
        # uv [n,2] in source texels, y down. focus = (x0,x1,y0,y1,gain): the part that deserves more texels than the rest
        self.lo = np.floor(uv.min(0)) - 1; self.hi = np.ceil(uv.max(0)) + 1; self.focus = focus; self.k = scale; self.turn = 0; self.off = np.zeros(2); self.g = 1.
    def curves(self, g):
        out = []
        for a in range(2):
            x = np.arange(self.lo[a], self.hi[a] + 1); s = np.full(len(x), self.k * g)
            if self.focus:
                f0, f1, gain = self.focus[2 * a], self.focus[2 * a + 1], self.focus[4]; d = np.maximum(np.maximum(f0 - x, x - f1), 0) / max(1., .55 * (f1 - f0)); s = s * (1 + (gain - 1) * np.exp(-d * d * 2.2))
            s = np.minimum(s, 1.); out.append((x, np.concatenate([[0], np.cumsum((s[1:] + s[:-1]) / 2)])))
        return out
    def place(self, uv, g=None):
        """Source texels -> atlas pixels."""
        cx, cy = self.curves(self.g if g is None else g); x, y = np.interp(uv[..., 0], *cx), np.interp(uv[..., 1], *cy); W, H = cx[1][-1], cy[1][-1]
        x, y = ((x, y), (H - y, x), (W - x, H - y), (y, W - x))[self.turn]; return np.stack([x + self.off[0], y + self.off[1]], -1)
    def turn_normal(self, nx, ny):
        """A quarter-turn of the island turns its tangent frame with it (nx right, ny up)."""
        return ((nx, ny), (ny, -nx), (-nx, -ny), (-ny, nx))[self.turn]


def pack(charts, tris, size, gutter=2.0, cell=4, log=None):
    """Largest common texel density at which every chart fits. tris[c] = source-texel triangles of chart c."""
    n = size // cell; order = sorted(range(len(charts)), key=lambda c: -np.prod(charts[c].hi - charts[c].lo) * charts[c].k ** 2)
    def attempt(g):
        used = np.zeros((n, n)); used_top = 0
        for c in order:
            ch = charts[c]; best = None
            for turn in range(4):
                ch.turn, ch.off = turn, np.zeros(2); T = ch.place(tris[c], g); lo = T.min((0, 1)) - gutter; T = T - lo; wh = T.max((0, 1)) + gutter; w, h = (np.ceil(wh / cell)).astype(int) + 1
                if w > n or h > n: continue
                fine = np.zeros((h * cell, w * cell), bool); raster(T, fine.shape, lambda t, r, k, b: fine.__setitem__((r, k), True))
                pts = np.floor(T.reshape(-1, 2)).astype(int); fine[np.clip(pts[:, 1], 0, h * cell - 1), np.clip(pts[:, 0], 0, w * cell - 1)] = True
                fine = binary_dilation(fine, iterations=int(np.ceil(gutter))); m = fine.reshape(h, cell, w, cell).any((1, 3))
                room = n - h + 1, n - w + 1; hits = fftconvolve(used, m[::-1, ::-1].astype(float), mode='valid') if used_top else np.zeros(room); free = hits < .5
                if not free.any(): continue
                r, k = np.nonzero(free); s = np.maximum(r + h, used_top) * 1e4 + (r + h) * 30 + k; j = np.argmin(s)
                if best is None or s[j] < best[0]: best = (s[j], turn, r[j], k[j], m, lo)
            if best is None: return False
            _, turn, r, k, m, lo = best; h, w = m.shape; used[r:r + h, k:k + w] += m; used_top = max(used_top, r + h); ch.turn = turn; ch.off = np.array([k * cell, r * cell], float) - lo
        return True
    a, b = .2, 3.; 
    for _ in range(9):
        g = (a * b) ** .5
        if attempt(g): a = g; best = [(c.turn, c.off.copy()) for c in charts]
        else: b = g
    for ch, (t, o) in zip(charts, best): ch.turn, ch.off, ch.g = t, o, a
    if log: log(f'atlas {size}px: density x{a:.3f}')
    return a


def mips(a):
    out = [a]
    while min(out[-1].shape[:2]) > 8: b = out[-1]; h, w = b.shape[0] // 2 * 2, b.shape[1] // 2 * 2; b = b[:h, :w]; out.append((b[0::2, 0::2] + b[1::2, 0::2] + b[0::2, 1::2] + b[1::2, 1::2]) / 4)
    return out


def sample(pyr, x, y, spacing):
    """Bilinear lookup in the mip level that matches the sample spacing (source texels)."""
    l = np.clip(np.round(np.log2(np.maximum(spacing, 1e-6))), 0, len(pyr) - 1).astype(int); out = np.empty((len(x), pyr[0].shape[2]), np.float32)
    for k in np.unique(l):
        s = l == k; a = pyr[k]; h, w = a.shape[:2]; fx = np.clip(x[s] / 2 ** k - .5, 0, w - 1.001); fy = np.clip(y[s] / 2 ** k - .5, 0, h - 1.001); i, j = fx.astype(int), fy.astype(int); u, v = (fx - i)[:, None], (fy - j)[:, None]
        out[s] = (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
    return out


def fill(img, w):
    """Push-pull: spread colour into texels nobody covers, so filtering and compression never see an edge there."""
    lv = [(img * w[..., None], w.astype(np.float64))]
    while lv[-1][1].shape[0] > 1:
        c, a = lv[-1]; c = c[0::2, 0::2] + c[1::2, 0::2] + c[0::2, 1::2] + c[1::2, 1::2]; a = a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]; lv.append((c, a))
    c, a = lv[-1]; up = c / np.maximum(a, 1e-9)[..., None]
    for c, a in lv[-2::-1]:
        n = a.shape[0]; up = np.asarray(up); y = (np.arange(n) + .5) / 2 - .5; i = np.clip(np.floor(y).astype(int), 0, up.shape[0] - 1); j = np.clip(i + 1, 0, up.shape[0] - 1); f = np.clip(y - i, 0, 1)
        s = up[i] * (1 - f)[:, None, None] + up[j] * f[:, None, None]; s = s[:, i] * (1 - f)[None, :, None] + s[:, j] * f[None, :, None]; k = np.clip(a, 0, 1)[..., None]; up = c / np.maximum(a, 1e-9)[..., None] * k + s * (1 - k)
    return up


def webp(a, quality, alpha_quality=80, **kw):
    b = io.BytesIO(); im = Image.fromarray(a); im.save(b, 'WEBP', quality=quality, method=6, alpha_quality=alpha_quality, **kw); return b.getvalue()


def unwebp(b): return np.asarray(Image.open(io.BytesIO(b)))
