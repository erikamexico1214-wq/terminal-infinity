"""Generate the tileable PBR texture sets in assets/tex/ (see docs/SPEC.md, section 4, and pipeline/texgen/).

usage: python pipeline/textures.py [--only a,b] [--out DIR] [--cache DIR] [--encode-only] [--check DIR] [--render DIR] [--list]

  <name>_a.webp   albedo, sRGB
  <name>_n.webp   R,G = tangent-space normal.xy (OpenGL: +x with u, +y with v, value*2-1), B = perceptual roughness
  wear.webp       R scuffs, G stains, B fingerprints (linear masks, 4 m square; prints are upright, fingers towards v = 1)

Any Python with numpy, scipy and Pillow will do; the pile of the carpets and --render need Blender's (bpy).
--cache keeps the unquantised maps so that budgets can be retuned with --encode-only in seconds."""
import argparse, importlib, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path.insert(0, HERE)
import numpy as np
from texgen import core as T, webp as W

# name: (module, KB for the albedo, KB for normal + roughness, softening of the relief in pixels before it is compressed).
# The first seven are 1024 px, the rest 512 px. What the player stands on, or lies under, gets three quarters of the budget.
SETS = dict(
    terrazzo=('floors', 400, 85, .5), terrazzo_dark=('floors', 285, 68, .5), carpet_gate=('carpets', 400, 90, .7), carpet_lounge=('carpets', 300, 80, .6), acoustic=('ceiling', 250, 95, .6),
    wood=('walls', 105, 58, .5), stone=('floors', 52, 14, 0),
    white=('walls', 6, 12, 0), steel=('walls', 14, 48, .5), paint=('walls', 10, 36, .5), plaster=('walls', 12, 38, .5), leather=('soft', 40, 48, .5), plastic=('walls', 8, 40, .5),
    rubber=('floors', 20, 38, .5), ceramic=('floors', 7, 13, .4), fabric=('soft', 24, 52, .5), perforated=('ceiling', 70, 58, .5), concrete=('floors', 20, 28, .5),
    velvet=('soft', 24, 34, .6), asphalt=('floors', 42, 30, .8), paper=('soft', 8, 18, .5),
    wear=('wear', 112, 0, 0),
)

def quantise(d, softening):
    """Float maps -> the two 0..255 pictures that get encoded."""
    n, r = T.soften(d['n'], d['r'], softening); return T.srgb(d['a']) * 255, np.dstack([n * 127.5 + 127.5, np.clip(r, 0, 1) * 255])

def write(path, data):
    """Atomic, because other people's previews read these files while we work."""
    tmp = f'{path}.{os.getpid()}'
    with open(tmp, 'wb') as f: f.write(data)
    os.replace(tmp, path)

def rms(data, wanted): return np.sqrt(((W.decode(data).astype(np.float32) - wanted) ** 2).mean((0, 1)))

def ship(name, d, out):
    _, ka, kn, softening = SETS[name]
    if name == 'wear':
        m = d['mask'] * 255; x, q = W.fit(m, ka * 1024, qmax=97, weights=(1, 1, 1), sns=20, filt=4); write(os.path.join(out, 'wear.webp'), x); return print(f'  {name:14s} masks  {len(x) / 1024:6.1f} KB q{q} rms {rms(x, m).round(1)}/255', flush=True)
    a, n = quantise(d, softening); da, qa = W.fit(a, ka * 1024, qmax=97, weights=W.LUMA); dn, qn = W.fit(n, kn * 1024, qmax=97, weights=(.46, .46, .08), sns=20, filt=4)
    write(os.path.join(out, name + '_a.webp'), da); write(os.path.join(out, name + '_n.webp'), dn); o = W.decode(dn).astype(np.float32); alike = lambda x, y: float(np.corrcoef(x.ravel(), y.ravel())[0, 1])
    print(f'  {name:14s} albedo {len(da) / 1024:6.1f} KB q{qa} rms error {rms(da, a).mean():4.1f}/255   normal+rough {len(dn) / 1024:6.1f} KB q{qn}, survives: relief {alike(o[..., :2], n[..., :2]):.2f} (rms {(n[..., :2] - 127.5).std():4.1f}/255), roughness {alike(o[..., 2], n[..., 2]):.2f} (sd {n[..., 2].std():4.1f}/255)', flush=True)
    return len(da) + len(dn)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--only', default=''); ap.add_argument('--out', default=os.path.join(ROOT, 'assets', 'tex')); ap.add_argument('--cache', default='')
    ap.add_argument('--encode-only', action='store_true'); ap.add_argument('--list', action='store_true'); ap.add_argument('--check', default=''); ap.add_argument('--render', default=''); a = ap.parse_args()
    names = [n for n in a.only.split(',') if n] or list(SETS); os.makedirs(a.out, exist_ok=True)
    if a.list: return print('\n'.join(SETS))
    for name in names:
        c = os.path.join(a.cache, name + '.npz') if a.cache else ''; t = time.time()
        if a.encode_only: d = dict(np.load(c))
        else:
            fn = getattr(importlib.import_module('texgen.' + SETS[name][0]), name); d = fn(a.cache or None) if fn.__code__.co_argcount and fn.__code__.co_varnames[0] == 'cache' else fn(); print(f'{name}: built in {time.time() - t:.0f} s', flush=True)
            if c: os.makedirs(a.cache, exist_ok=True); np.savez(c, **d)
        ship(name, d, a.out)
    if a.check or a.render:
        from texgen import check
        if a.check: check.sheets(names, a.out, a.check)
        if a.render: check.renders(names, a.out, a.render)

if __name__ == '__main__': main()
