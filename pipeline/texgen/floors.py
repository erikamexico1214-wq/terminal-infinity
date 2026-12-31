"""Hard floors and ground: terrazzo (light, dark), polished stone, glazed tile, studded rubber, concrete, asphalt."""
import math
import numpy as np, scipy.ndimage as ni
from . import core as T
from .core import Canvas, f32, lerp, smooth, rgb8


def _terrazzo(seed, grades, stones, binder, sand, polish, mm=2000.0, n=4096):
    """Ground and polished aggregate. `stones`: dicts(c = two sRGB colours a chip may lie between, share = part of the chips
    or spacing = minimum distance in mm for rare ones, vein = marbling strength, rough, pearl)."""
    cv = Canvas(n, mm, seed); rng = cv.rng; X, Y = cv.xy()
    ids, C, S = T.pack_chips(cv, grades, gap=.45, rounds=6, sharp=.42, aspect=(1.0, 1.9)); m = len(C) + 1; chip = ids > 0

    # which stone is each chip? Rare stones are dealt out first, evenly spaced; the common ones share the rest.
    kind = np.full(m, -1, np.int32); big = np.flatnonzero(S > 1.6)
    for k, s in enumerate(stones):
        if 'spacing' in s:
            lo, hi = s.get('size', (2.2, 9)); pool = np.flatnonzero((S > lo) & (S < hi) & (kind[1:] < 0)); chosen = T.spread(rng, C, mm, s['spacing'], pool); kind[1 + chosen[rng.random(len(chosen)) < s.get('keep', 1)]] = k
    common = [k for k, s in enumerate(stones) if 'share' in s]; p = np.array([stones[k]['share'] for k in common]); rest = kind < 0
    kind[rest] = rng.choice(common, rest.sum(), p=p / p.sum())
    kind[0] = -1

    # per-chip colour, then marbling inside the chip. Each chip looks up the vein field somewhere else, so veins stop at its edge.
    base, vein, ro = np.zeros((m, 3), f32), np.zeros(m, f32), np.zeros(m, f32); pearl = np.zeros(m, bool)
    for k, s in enumerate(stones):
        q = kind == k; t = rng.beta(1.6, 1.6, q.sum()).astype(f32)[:, None]; base[q] = lerp(rgb8(*s['c'][0]), rgb8(*s['c'][1]), t); vein[q] = s.get('vein', .12); ro[q] = s.get('rough', .15); pearl[q] = s.get('pearl', False)
    base *= rng.normal(1, .06, (m, 1)).astype(f32); ro += rng.normal(0, .012, m).astype(f32)
    cloud = cv.noise(1.2, 14, 1.2); w = cv.noise(4, 30, 1.5); line = np.exp(-(cv.warp(cv.noise(5, 24, 1.4), w * 1.5, w[::-1] * 1.5) / .16) ** 2); grain = cv.noise(.9, 2.2, 0)
    ox, oy = rng.integers(0, n, m), rng.integers(0, n, m); r, c = np.indices((n, n), dtype=np.int32); r = (r + oy[ids]) % n; c = (c + ox[ids]) % n
    body = 1 + vein[ids] * (cloud[r, c] * .55 + grain * .30 - line[r, c] * 1.5)
    col = base[ids] * np.clip(body, .35, 1.7)[..., None]
    if pearl.any():                                                                           # nacre: thin-film hues drifting across the shell
        q = pearl[ids]; h = (w[r, c] * .9 + cloud[r, c] * .35)[q]; hue = np.stack([np.cos(h * 2.2), np.cos(h * 2.2 + 2.1), np.cos(h * 2.2 + 4.2)], 1); col[q] = base[ids[q]] * (1 + .16 * hue + .05 * grain[q][:, None])

    # binder: cement paste full of marble dust and sand
    speck = cv.noise(.9, 2.6, .2); fine = np.where(speck > 1.35, sand[1], np.where(speck < -1.45, sand[0], 0)); paste = rgb8(*binder)[None, None] * (1 + fine + .045 * cv.noise(3, 60, .8) + .035 * grain)[..., None]
    a = np.where(chip[..., None], col, paste)

    # what forty million people leave behind: hairline bruises at chip borders, pits where grains tore out, a grey film
    edge = cv.edt(chip, 3); inner = np.exp(-(edge / .45) ** 2) * chip; a *= (1 - .10 * inner)[..., None]
    pits = np.zeros((n, n), f32); P = rng.uniform(0, mm, (3400, 2)); ra = cv.raster(); R = np.clip(rng.lognormal(-.55, .55, len(P)), .3, 2.0)
    for (x, y), rad in zip(P, R):
        for _ in range(3): ra.ellipse((x + rng.normal(0, rad * .5), y + rng.normal(0, rad * .5)), rad * rng.uniform(.5, 1), rad * rng.uniform(.4, .8), int(rng.integers(110, 255)))
    pits = cv.blur(ra.array() / 255, .3) * np.where(chip, .35, 1.0)
    a *= (1 - .55 * pits)[..., None]
    film = cv.noise(90, 900, 1.0); a *= (1 + .010 * film)[..., None]; a = a * .985 + .015 * T.lum(a).mean()

    # polish: hard stone takes a better shine than cement; the burnisher leaves faint swirls, grit leaves hairlines
    hair = np.zeros((n, n), f32)
    for wide, count, amp in ((.55, 900, .5), (1.0, 260, 1.0)):
        ra = cv.raster()
        for _ in range(count):
            L = rng.lognormal(4.3, .7); t = rng.uniform(0, 2 * math.pi); bend = rng.normal(0, .0022); s = np.linspace(0, L, 14); th = t + bend * s; ds = s[1]
            ra.line(np.stack([np.cumsum(np.cos(th)), np.cumsum(np.sin(th))], 1) * ds + rng.uniform(0, mm, 2), wide, int(rng.integers(40, 255)))
        hair += amp * ra.array() / 255
    swirl = cv.noise(3, 40, .6); ro_map = np.where(chip, ro[ids], polish) + .014 * film + .012 * swirl + .12 * np.minimum(hair, 1.4) + .5 * pits + .05 * inner
    height = -.55 * pits - .05 * hair + .012 * chip            # stone stands a hair proud of the softer cement
    return T.finish(cv, a, cv.blur(height, .35), np.clip(ro_map, .08, .95), 1024)


def terrazzo():
    """Warm light-grey cement, dense marble in white, cream, dove grey and taupe; a few black, dark green and nacre chips."""
    return _terrazzo(314, [(12, 16, .20), (8.5, 12, .22), (5.5, 8.5, .15), (3.2, 5.5, .09), (2, 3.2, .05)],
        [dict(c=((238, 235, 228), (217, 213, 205)), share=.46, vein=.10, rough=.115), dict(c=((212, 196, 168), (184, 164, 134)), share=.20, vein=.14, rough=.125),
         dict(c=((166, 167, 168), (114, 116, 120)), share=.29, vein=.15, rough=.115), dict(c=((140, 124, 106), (98, 84, 73)), spacing=11, keep=.62, vein=.18, rough=.125, size=(2.0, 8.0)),
         dict(c=((52, 51, 53), (76, 73, 72)), spacing=33, vein=.18, rough=.10, size=(2.6, 8.0)), dict(c=((30, 62, 49), (54, 86, 67)), spacing=68, vein=.25, rough=.10, size=(3.4, 8.0)),
         dict(c=((234, 229, 226), (222, 219, 214)), spacing=115, vein=.05, rough=.085, size=(2.8, 6.6), pearl=True)],
        binder=(201, 198, 190), sand=(-.20, .14), polish=.215)


def terrazzo_dark():
    """Charcoal cement with bone, brass-coloured and smoke chips; the dark ones are nearly black and only show in reflections."""
    return _terrazzo(271, [(12, 16, .15), (8.5, 12, .20), (5.5, 8.5, .15), (3.2, 5.5, .10), (2, 3.2, .06)],
        [dict(c=((66, 66, 69), (84, 84, 87)), share=.46, vein=.22, rough=.105), dict(c=((38, 38, 41), (52, 52, 55)), share=.34, vein=.18, rough=.095),
         dict(c=((118, 116, 113), (142, 139, 134)), share=.20, vein=.15, rough=.115), dict(c=((216, 206, 184), (188, 176, 152)), spacing=15, keep=.55, vein=.12, rough=.12, size=(1.6, 8.0)),
         dict(c=((176, 148, 88), (148, 120, 66)), spacing=26, keep=.6, vein=.10, rough=.09, size=(1.8, 6.4)), dict(c=((196, 200, 198), (180, 186, 188)), spacing=130, vein=.05, rough=.085, size=(2.4, 5.4), pearl=True)],
        binder=(62, 62, 64), sand=(-.25, .45), polish=.20)


def stone(n=4096):
    """Honed marble, mid-grey so that one tint makes it bianco and another makes it near-black. Everything follows one bedding
    direction: feathered grey veins with a dark core, paler bands between them, and thin white calcite that healed later cracks."""
    cv = Canvas(n, 2000.0, 8); ang = 28; j1, j2 = cv.noise(9, 90, 1.25), cv.noise(9, 90, 1.25); b1, b2 = cv.noise(90, 700, 1.7), cv.noise(90, 700, 1.7)
    def bed(lo, hi, st, a, bend=16, jag=3.2, beta=1.5): return cv.warp(cv.noise(lo, hi, beta, stretch=st, angle=a), b1 * bend + j1 * jag, b2 * bend + j2 * jag)
    def line(f, width): gx, gy = T.slopes(f, cv.px); return np.abs(f) / (np.hypot(gx, gy) + 9e-4) / width                              # distance to a contour in units of width: veins keep their thickness
    def patchy(lo, hi, a, b): return smooth(a, b, cv.noise(lo, hi, 1.0, stretch=2, angle=ang))
    f1, f2, f3 = bed(90, 620, 3.4, ang), bed(55, 420, 3.0, ang + 9), bed(70, 600, 2.4, ang - 58, 10, 2.0); p1, p2, p3 = patchy(150, 700, -.5, 1.1), patchy(90, 500, -.1, 1.3), patchy(80, 450, .2, 1.5)
    haze = np.exp(-line(f1, 26)) * p1; core = np.exp(-line(f1, 3.0) ** 1.2) * p1; thin = np.exp(-line(f2, 1.5) ** 1.2) * p2; heal = np.exp(-line(f3, .9) ** 1.4) * p3
    band = 1.25 * np.tanh(.8 * bed(40, 420, 3.0, ang, 20, 5, 1.1)); fine = cv.noise(3, 40, .7); crystal = cv.noise(1.0, 4, .15)
    g = .515 + .030 * band + .010 * fine + .013 * crystal - .085 * haze * (1 + .35 * fine).clip(.3, 2) - .085 * core - .065 * thin + .085 * heal
    a = g[..., None] * (np.array([1.0, .988, .962], f32) + (haze + thin * .5)[..., None] * np.array([-.012, .004, .030], f32)); ro = .262 + .012 * band - .045 * heal + .030 * core + .010 * crystal + .016 * cv.noise(120, 900, 1)
    return T.finish(cv, np.clip(a, .02, .62), cv.blur(.004 * crystal - .012 * core, .3), np.clip(ro, .12, .5), 1024)


def ceramic(n=2048):
    """150 mm glazed wall tile, 3 mm grout. Every tile was fired and set by hand: it leans a little and its glaze pools at the edge."""
    cv = Canvas(n, 600.0, 9); X, Y = cv.xy(); t = 150.0; k = 4; wob = .05 * cv.noise(30, 200, 1); lx, ly = np.abs((X + wob) % t - t / 2), np.abs((Y + wob[::-1]) % t - t / 2); q = np.maximum(lx, ly); c = np.hypot(np.maximum(lx - 70.5, 0), np.maximum(ly - 70.5, 0))
    d = np.where((lx > 70.5) & (ly > 70.5), 3.0 - c, 73.5 - q); face = smooth(-.15, .25, d); iy, ix = (Y // t).astype(int) % k, (X // t).astype(int) % k; r = cv.rng.normal(0, 1, (k, k, 4)).astype(f32); r -= r.mean((0, 1)); r = r[iy, ix]
    peel = cv.noise(9, 40, .8); sand = cv.noise(.7, 3, .2); grime = np.clip(cv.noise(25, 250, 1.0), -2, 2); crawl = smooth(2.5, 3.2, cv.noise(1.4, 5, .3))
    h = np.where(face > .5, .75 * (1 - np.exp(-np.maximum(d, 0) / 1.3)) + .012 * peel, .10 + .05 * sand); pool = np.exp(-np.maximum(d, 0) / 2.2) * face
    glaze = .925 * (1 + .007 * r[..., 0] + .004 * peel - .030 * pool - .16 * crawl)[..., None] * (1 - np.array([.0, .004, .012], f32) * (1 + .30 * r[..., 1:2])); grout = (.52 + .030 * sand - .070 * grime)[..., None] * np.array([1, .975, .93], f32)
    a = lerp(grout, glaze, face[..., None]); ro = lerp(.90, .115 + .008 * peel + .022 * np.clip(grime, 0, 2) + .02 * pool + .3 * crawl, face); tilt = tuple(.0085 * r[..., i] * face for i in (2, 3))
    return T.finish(cv, a, cv.blur(h, .30), np.clip(ro, .07, 1), 512, tilt=tilt, max_slope=1.0)


def rubber(n=2048):
    """Studded rubber flooring, the sort that has carried trolleys since 1982: 27 mm discs on a staggered 41.7 mm pitch, tops worn
    grey and slightly shiny, dust in the field between them."""
    cv = Canvas(n, 500.0, 10); X, Y = cv.xy(); p = 500 / 12; best, who = np.full((n, n), 1e9, f32), np.zeros((n, n), np.int32)
    for off in (.25, .75):
        cx, cy = np.floor(X / p - off + .5), np.floor(Y / p - off + .5); d = np.hypot(X - (cx + off) * p, Y - (cy + off) * p); m = d < best; best = np.where(m, d, best); who = np.where(m, ((cy % 12) * 24 + (cx % 12) * 2 + (off > .5)).astype(np.int32), who)
    d = 10.6 - best; stud = smooth(-1.1, .15, d); r = cv.rng.normal(0, 1, 400).astype(f32)[who]; grain = cv.noise(.8, 3.5, .3); wear = np.clip(cv.noise(40, 300, 1.0) + .5 * r, -2, 2); marks = np.clip(cv.noise(2, 40, .6, stretch=9, angle=20), 0, 3); dust = cv.noise(4, 60, .8)
    top = smooth(.2, 1.6, d); moat = np.exp(-(np.minimum(d, 0) / 2.6) ** 2) * (1 - stud); h = 1.05 * stud + .10 * top * (1 - (best / 10.6) ** 2) + .022 * grain * (1 - .5 * top); seen = T.openness(h, cv.px, 6, 8, 5)
    a = .84 * (1 + .030 * grain * (1 - .6 * top) + top * (.045 + .035 * wear + .035 * marks) + (1 - stud) * (.045 * dust + .05) - .10 * moat); a = T.in_cavity(np.clip(a, 0, .97), seen)
    return T.finish(cv, a, cv.blur(h, .22), np.clip(.74 - top * (.13 + .05 * wear + .02 * marks) + .02 * grain + .05 * (1 - stud), .3, 1), 512, max_slope=1.2)


def concrete(n=2048):
    """Floated slab: cement clouds, sand, a few air pockets, hairline crazing that only the light finds."""
    cv = Canvas(n, 2000.0, 11); rng = cv.rng; cloud = 1.2 * np.tanh(.8 * cv.warp(cv.noise(30, 700, .95), cv.noise(40, 300, 1.3) * 14, cv.noise(40, 300, 1.3) * 14)); mott = cv.noise(8, 90, .9); sand = cv.noise(2.0, 7, .15); swirl = cv.noise(12, 120, .8, stretch=5, angle=18) * .6 + cv.noise(12, 120, .8, stretch=5, angle=-41) * .4; ra = cv.raster()
    for x, y in cv.scatter(30, 6):
        if rng.random() < .55: r = float(np.clip(rng.lognormal(.35, .55), .8, 5)); ra.ellipse((x, y), r, r * rng.uniform(.6, 1), int(rng.integers(120, 255)))
    pore = cv.blur(ra.array() / 255, .6); d, _, _ = cv.cells(150, jitter=1.0); w = cv.noise(15, 120, 1.2); craze = np.exp(-((d[..., 1] - d[..., 0] + 1.5 * w) / 1.1) ** 2) * smooth(.2, 1.2, cv.noise(90, 500, 1)); h = .10 * sand + .12 * mott + .22 * cloud + .10 * swirl - 1.6 * pore - .30 * craze
    g = .385 * (1 + .050 * cloud + .032 * mott + .055 * sand + .030 * swirl - .42 * pore - .13 * craze); a = g[..., None] * (np.array([1.015, 1.0, .965], f32) + .012 * cloud[..., None] * np.array([1, 0, -1.4], f32))
    return T.finish(cv, a, cv.blur(h, .8), np.clip(.80 + .03 * cloud + .03 * mott + .04 * sand - .04 * swirl + .10 * pore, .4, 1), 512, max_slope=1.0)


def asphalt(n=2048):
    """Apron asphalt from 4.5 m up: rolled stone in bitumen, the paver's joint once per tile width, one sealed crack."""
    cv = Canvas(n, 3000.0, 12); rng = cv.rng; X, Y = cv.xy(); ids, C, S = T.pack_chips(cv, [(16, 24, .20), (10, 16, .20), (6, 10, .10)], gap=1.6, rounds=4, sharp=.4); m = len(C) + 1; g = rng.normal(0, 1, (m, 2)).astype(f32); chip = ids > 0
    polished = smooth(-1.0, 1.5, g[ids, 0] + .5 * cv.noise(120, 900, 1)); stone_ = np.clip(.070 + .030 * g[ids, 1], .025, .20); patch = np.tanh(.7 * cv.noise(120, 1100, .8)); fines = cv.noise(4, 14, .2); tar = np.array([.0265, .0275, .0295], f32); a = np.where(chip[..., None], lerp(.036, stone_, polished)[..., None] * np.array([1.03, 1.0, .94], f32), tar * (1 + .18 * fines)[..., None])
    a = a * (1 + .085 * patch + .04 * cv.noise(30, 200, 1))[..., None]; r = np.sqrt(S); inner = cv.edt(chip, 14); h = np.where(chip, 1.9 * (1 - np.exp(-inner / 2.4)) + .45 * g[ids, 0], -.2) + .35 * fines
    # the paver lays three metres at a time, so the joint may repeat; the one crack that crosses it was sealed by hand, badly
    w = cv.noise(60, 900, 1.5); t = np.linspace(0, 1, 400); path = 1900 + 210 * np.sin(2 * math.pi * (t + .13)) + 95 * np.sin(2 * math.pi * (2 * t + .41)) + 40 * np.sin(2 * math.pi * (5 * t + .77)) + 16 * np.sin(2 * math.pi * (11 * t + .2)); ra = cv.raster(); ra.line(np.stack([path, t * 3000], 1), 17, 255)
    crack = cv.blur(cv.warp(ra.array() / 255, w * 9, w[::-1] * 9), 2.5) * smooth(-1.1, -.1, cv.noise(250, 1200, 1.2)); joint = np.exp(-((Y - 640 - 5 * w) / 8) ** 4) * (.50 + .35 * np.clip(w[::-1], -1, 1))
    black = np.clip(joint + .8 * crack, 0, 1); a = lerp(a, np.broadcast_to(tar * .74, a.shape), .85 * black[..., None]); h = lerp(h, 2.0 + .12 * w, .92 * black)
    return T.finish(cv, a, cv.blur(h, 1.4), np.clip(np.where(chip, .74 - .10 * polished, .82) - .30 * black + .02 * patch, .3, 1), 512, relief=.9, max_slope=1.0)
