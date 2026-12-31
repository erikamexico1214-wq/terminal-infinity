"""WebP encoding that knows what the channels mean.

Lossy WebP keeps one full-resolution plane (Y) and two half-resolution ones (U, V). The usual RGB weights give 59 % of the
sharp detail to green and 11 % to blue, which is right for pictures and wrong for a normal map: x and y would lose different
amounts of relief and both would leak into roughness. `encode` therefore chooses Y itself, so that the decoded picture has the
least error under weights WE pick per file: luma weights for albedo, x = y for normals.

libwebp is the copy inside Pillow, called directly because Pillow offers no way to hand over YUV planes or to tune the filters.
"""
import ctypes as C, glob, io, os
import numpy as np, PIL
from PIL import Image

LUMA = (.299, .587, .114)
_L = None

class _Config(C.Structure):
    _fields_ = [('lossless', C.c_int), ('quality', C.c_float), ('method', C.c_int), ('image_hint', C.c_int), ('target_size', C.c_int), ('target_PSNR', C.c_float),
                ('segments', C.c_int), ('sns_strength', C.c_int), ('filter_strength', C.c_int), ('filter_sharpness', C.c_int), ('filter_type', C.c_int), ('autofilter', C.c_int),
                ('alpha_compression', C.c_int), ('alpha_filtering', C.c_int), ('alpha_quality', C.c_int), ('passes', C.c_int), ('show_compressed', C.c_int), ('preprocessing', C.c_int),
                ('partitions', C.c_int), ('partition_limit', C.c_int), ('emulate_jpeg_size', C.c_int), ('thread_level', C.c_int), ('low_memory', C.c_int), ('near_lossless', C.c_int),
                ('exact', C.c_int), ('use_delta_palette', C.c_int), ('use_sharp_yuv', C.c_int), ('qmin', C.c_int), ('qmax', C.c_int), ('room', C.c_uint32 * 16)]

class _Picture(C.Structure):
    _fields_ = [('use_argb', C.c_int), ('colorspace', C.c_int), ('width', C.c_int), ('height', C.c_int), ('y', C.c_void_p), ('u', C.c_void_p), ('v', C.c_void_p),
                ('y_stride', C.c_int), ('uv_stride', C.c_int), ('a', C.c_void_p), ('a_stride', C.c_int), ('pad1', C.c_uint32 * 2), ('argb', C.c_void_p), ('argb_stride', C.c_int),
                ('pad2', C.c_uint32 * 3), ('writer', C.c_void_p), ('custom_ptr', C.c_void_p), ('extra_info_type', C.c_int), ('extra_info', C.c_void_p), ('stats', C.c_void_p),
                ('error_code', C.c_int), ('progress_hook', C.c_void_p), ('user_data', C.c_void_p), ('pad3', C.c_uint32 * 3), ('pad4', C.c_void_p), ('pad5', C.c_void_p),
                ('pad6', C.c_uint32 * 8), ('memory_', C.c_void_p), ('memory_argb_', C.c_void_p), ('pad7', C.c_void_p * 2), ('room', C.c_uint32 * 32)]

class _Writer(C.Structure):
    _fields_ = [('mem', C.c_void_p), ('size', C.c_size_t), ('max_size', C.c_size_t), ('pad', C.c_uint32 * 8)]

def _lib():
    global _L
    if _L is None:
        d = os.path.join(os.path.dirname(os.path.dirname(PIL.__file__)), 'pillow.libs')
        for name in ('libsharpyuv-*', 'libwebp-*'): _L = C.CDLL(glob.glob(os.path.join(d, name))[0], mode=C.RTLD_GLOBAL)
        _L.WebPMemoryWriterClear.argtypes = [C.c_void_p]; _L.WebPEncode.argtypes = [C.c_void_p, C.c_void_p]
    return _L

def _upsample(c):
    """The decoder's own chroma interpolation (9:3:3:1), so that we predict exactly what the browser will see."""
    p = np.pad(c, 1, mode='edge'); n, m = c.shape; out = np.empty((n * 2, m * 2), np.float32); q = p[1:-1, 1:-1]
    for r, dy in ((0, -1), (1, 1)):
        for k, dx in ((0, -1), (1, 1)):
            out[r::2, k::2] = (9 * q + 3 * p[1:-1, 1 + dx:m + 1 + dx] + 3 * p[1 + dy:n + 1 + dy, 1:-1] + p[1 + dy:n + 1 + dy, 1 + dx:m + 1 + dx]) / 16
    return out

def _planes(rgb, w):
    """RGB 0..255 float -> Y, U, V uint8 planes that decode closest to `rgb` under channel weights w."""
    R, G, B = (rgb[..., i].astype(np.float32) for i in range(3)); half = lambda a: a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2).mean((1, 3))
    Ut, Vt = -.1482 * R - .2910 * G + .4392 * B, .4392 * R - .3678 * G - .0714 * B
    U, V = half(Ut), half(Vt)
    for _ in range(3): U, V = U + half(Ut - _upsample(U)), V + half(Vt - _upsample(V))     # undo the softening of the interpolation
    U, V = np.clip(np.round(U + 128), 0, 255), np.clip(np.round(V + 128), 0, 255); u, v = _upsample(U) - 128, _upsample(V) - 128
    Y = 16 + (w[0] * (R - 1.5960 * v) + w[1] * (G + .3918 * u + .8130 * v) + w[2] * (B - 2.0172 * u)) / (sum(w) * 1.1644)
    return [np.ascontiguousarray(np.clip(np.round(p), 0, 255).astype(np.uint8)) for p in (Y, U, V)]

def encode(rgb, quality=80, weights=LUMA, sns=40, filt=12, passes=4):
    """rgb: [h,w,3] float or uint8, 0..255. sns: how much error may hide in busy areas. filt: deblocking (blurs grain)."""
    L = _lib(); cfg, pic, wr = _Config(), _Picture(), _Writer()
    assert L.WebPConfigInitInternal(C.byref(cfg), 0, C.c_float(quality), 0x0210) and L.WebPPictureInitInternal(C.byref(pic), 0x0210), 'libwebp ABI'
    cfg.method, cfg.sns_strength, cfg.filter_strength, cfg.filter_sharpness, cfg.passes, cfg.segments = 6, sns, filt, 2, passes, 4
    P = _planes(np.asarray(rgb, np.float32), weights); pic.use_argb = 0; pic.height, pic.width = P[0].shape
    pic.y, pic.u, pic.v = (p.ctypes.data for p in P); pic.y_stride, pic.uv_stride = P[0].shape[1], P[1].shape[1]
    L.WebPMemoryWriterInit(C.byref(wr)); pic.writer = C.cast(L.WebPMemoryWrite, C.c_void_p).value; pic.custom_ptr = C.addressof(wr)
    ok = L.WebPEncode(C.byref(cfg), C.byref(pic)); data = C.string_at(wr.mem, wr.size) if ok else b''; err = pic.error_code; L.WebPMemoryWriterClear(C.byref(wr))
    if not ok: raise RuntimeError(f'WebPEncode failed, error {err}')
    return data

def decode(data): return np.asarray(Image.open(io.BytesIO(data)).convert('RGB'))

def fit(rgb, budget, qmax=92, qmin=20, **kw):
    """Highest quality whose file is not larger than `budget` bytes. Returns (data, quality)."""
    best = encode(rgb, qmax, **kw), qmax
    if len(best[0]) <= budget: return best
    lo, hi = qmin, qmax; best = None
    while hi - lo > 1:
        q = (lo + hi) // 2; d = encode(rgb, q, **kw)
        if len(d) <= budget: lo, best = q, (d, q)
        else: hi = q
    return best or (encode(rgb, lo, **kw), lo)
