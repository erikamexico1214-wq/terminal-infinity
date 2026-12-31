"""wear.webp: what forty million people leave behind, as three linear masks on a 4 m square.

  R  scuffs: a film of fine scratches where the polish has been walked off, rubber heel marks, wheel tracks (hard floors)
  G  stains: dried mop water, drips, cup rings, old spills, gum (any floor)
  B  hands: fingertips, palms, dragged fingers, cloth marks (glass and polished walls). Prints are upright: fingers point to the
     top of the image. They cover the whole sheet, because only the shader knows how high above the floor a pixel is.

R and G carry two things at once. The marks are what you see at your feet; under them lies a soft film with a mean of .3 and .18,
which is what survives in the small mip levels: it dulls the reflection in patches twenty metres away, and a shader can sample the
same map again at a larger scale to decide where the marks are thick. Every kind of mark occurs many times at similar strength,
so no single one gives the repeat away."""
import math
import numpy as np
from . import core as T
from .core import Canvas, f32, lerp, smooth


def _path(rng, start, heading, length, bend, n=48, wander=0.0):
    """A gently curving walk: heading in radians, bend in radians per mm."""
    s = np.linspace(0, length, n); th = heading + bend * s + wander * np.cumsum(rng.normal(0, 1, n)) / math.sqrt(n); st = length / (n - 1)
    return np.stack([start[0] + np.cumsum(np.cos(th)) * st, start[1] + np.cumsum(np.sin(th)) * st], 1), th

def _stroke(ra, P, th, off, width, level):
    """One line parallel to a path. `level` (0..1) may vary along it: pressure is never even."""
    Q = P + np.stack([-np.sin(th), np.cos(th)], 1) * off; lv = np.broadcast_to(level, len(Q))
    for a in range(len(Q) - 1):
        v = int(np.clip((lv[a] + lv[a + 1]) / 2 * 255, 0, 255))
        if v > 3: ra.line(Q[a:a + 2], width, v)

def _over(a, b): return 1 - (1 - np.clip(a, 0, 1)) * (1 - np.clip(b, 0, 1))
def _swell(n, lo=.05, p=.6): return np.sin(np.linspace(lo, math.pi - lo, n)) ** p          # pressure that comes and goes


def scuffs(cv):
    rng = cv.rng; grit = smooth(-1.4, 1.2, cv.noise(9, 40, .3)); skip = smooth(-1.0, .8, cv.noise(20, 120, .8)); w1, w2 = cv.noise(120, 700, 1.4), cv.noise(120, 700, 1.4); walked = np.tanh(.55 * cv.warp(cv.noise(170, 1500, 1.7, stretch=2.6), w1 * 26, w2 * 14) + .22 * cv.noise(60, 500, 1.3, stretch=4, angle=3))
    hair = sum(cv.noise(9, 60, .3, stretch=9, angle=q) * smooth(-1, 1, cv.noise(120, 700, 1)) for q in (6, -31, 52, 97)); film = (.300 + .165 * walked) * np.clip(1 + .055 * hair + .05 * cv.noise(20, 200, .8), .3, 1.8); ra = cv.raster()
    for x, y in cv.scatter(215, 8):                                                               # heels: a bundle of short parallel smears, darker in the middle, no two alike
        L = float(np.clip(rng.lognormal(4.15, .62), 22, 330)); m = 14; P, th = _path(rng, (x, y), rng.normal(0, .8) + rng.choice((0, math.pi)), L, rng.normal(0, .0045), m); env = _swell(m) * np.linspace(1, rng.uniform(.3, 1), m); k = rng.uniform(1.0, 1.5) if rng.random() < .30 else rng.uniform(.18, .65); w = rng.uniform(4, 15)      # a few are truly black, most have been walked over since
        for o in np.arange(-w, w, 3.4): _stroke(ra, P, th, o, 3.4, k * env * np.clip(rng.normal(.78, .26), 0, 1) * (1 - .40 * abs(o / w)))
    marks = cv.blur(ra.array() / 255, 1.3) * lerp(.72, 1, grit); ra = cv.raster()
    for k in range(16):                                                                           # wheels: suitcases (two tracks 260 mm apart) and trolleys (540 mm), mostly along the concourse
        big = k % 3 == 0; gauge = 270 if big else 130; m = 60; P, th = _path(rng, rng.uniform(0, 4000, 2), rng.normal(0, .15) + rng.choice((0, math.pi)), rng.uniform(1300, 4200), rng.normal(0, .00022), m, .16); lv = rng.uniform(.26, .66) * np.clip(.62 + .38 * np.sin(np.linspace(0, rng.uniform(4, 11), m) + rng.uniform(0, 6)), 0, 1) * _swell(m, .02, .35)
        for o in (-gauge, gauge): _stroke(ra, P, th, o + rng.normal(0, 6), rng.uniform(7, 11) if big else rng.uniform(4, 6.5), lv * rng.uniform(.45, 1.1))
    for _ in range(30):                                                                           # casters that were turned on the spot
        P, th = _path(rng, rng.uniform(0, 4000, 2), rng.uniform(0, 6.28), rng.uniform(70, 260), rng.choice((-1, 1)) / rng.uniform(32, 85), 26); _stroke(ra, P, th, 0, rng.uniform(5, 9), rng.uniform(.3, .95) * _swell(26, .1, 1))
    marks = _over(marks, cv.blur(ra.array() / 255, 1.6) * lerp(.55, 1, grit) * lerp(.35, 1, skip)); ra = cv.raster()
    for _ in range(300): P, th = _path(rng, rng.uniform(0, 4000, 2), rng.normal(0, .9), rng.lognormal(4.6, .8), rng.normal(0, .0006), 10); _stroke(ra, P, th, 0, rng.choice((1.5, 2.5)), rng.uniform(.18, .6))      # hard scratches
    return _over(_over(film, marks), cv.blur(ra.array() / 255, .9))


def stains(cv):
    rng = cv.rng; X, Y = cv.xy(); w1, w2 = cv.noise(180, 900, 1.6), cv.noise(180, 900, 1.6); f1, f2 = cv.noise(10, 60, .9), cv.noise(10, 60, .9); damp = cv.noise(200, 1800, 1.1); mop = np.zeros_like(X)
    for layer, (count, sigma, weight) in enumerate(((70, 15, 1.0), (38, 4.5, .85))):              # the mop: wide arcs of dried water swung left and right, last month's under last night's
        ra = cv.raster()
        for k in range(count):
            R = rng.uniform(480, 1050); m = 48; c = np.array([4000 * ((k * .7549 + .31 * layer) % 1), 4000 * ((k * .5698 + .17 * layer) % 1)]) + rng.normal(0, 110, 2); a0 = rng.normal(math.pi / 2, .45) + math.pi * (k % 2); a = np.linspace(a0 - 1.0, a0 + 1.0, m); q = rng.uniform(.28, .60)
            P = c + np.stack([np.cos(a), np.sin(a) * .8], 1) * R; th = a + math.pi / 2; head = np.clip(np.interp(np.arange(-165, 166, 11), np.arange(-165, 166, 33), rng.normal(.46, .22, 11)) + rng.normal(0, .12, 31), 0, 1)      # each string of the mop holds a different amount of water
            for o, h in zip(np.arange(-165, 166, 11), head): shift = rng.normal(0, .10); _stroke(ra, P, th, o + rng.normal(0, 2), rng.uniform(7, 13), q * h * (1 - (o / 175) ** 2) * np.clip(np.sin(np.linspace(shift, math.pi + shift, m)), 0, 1) ** 1.7)      # and lets go of the floor at its own moment
        mop = 1 - (1 - mop) * (1 - weight * cv.blur(cv.warp(ra.array() / 255, w1 * 6 + f1 * 1.5, w2 * 6 + f2 * 1.5), sigma))
    base = cv.blur(mop, 330); mop = np.clip(mop * (base.mean() / np.maximum(base, .3 * base.mean())) ** .75, 0, 1)                                                    # where many strokes happen to cross, the repeat would show
    out = .105 + .035 * np.tanh(damp) + .80 * mop * lerp(.62, 1, smooth(-1.6, 1.2, damp))

    spill = np.zeros_like(out)                                                                    # old spills: liquids dry from the outside in, so the rim is what stays
    for x, y in cv.scatter(900, 6):
        rx = rng.uniform(50, 135); dx, dy = (X - x + 2000) % 4000 - 2000, (Y - y + 2000) % 4000 - 2000; th = np.arctan2(dy, dx); p = rng.uniform(0, 2 * math.pi, 4); k = min(1, 75 / rx); rim, fill = k * rng.uniform(.22, .55), k * rng.uniform(.06, .15)
        r = np.hypot(dx, dy * rng.uniform(1, 1.5)) / rx / (1 + rng.uniform(.04, .17) * np.cos(2 * th + p[0]) + rng.uniform(.03, .11) * np.cos(3 * th + p[1]) + .04 * np.cos(5 * th + p[2])) + .014 * f1
        spill = np.maximum(spill, np.maximum(rim * (.62 + .38 * np.cos(th + p[3])) * np.exp(-((1 - r) / np.where(r > 1, .03, .08)) ** 2), fill * smooth(1.03, .9, r) * (1 + .14 * f2)))
    ra = cv.raster()
    for _ in range(10):                                                                           # drips along somebody's walk, with satellites
        m = int(rng.integers(8, 20)); P, th = _path(rng, rng.uniform(0, 4000, 2), rng.normal(0, .5) + rng.choice((0, math.pi)), rng.uniform(900, 2600), rng.normal(0, .0004), m, .5); k = rng.uniform(.3, .75)
        for p in P:
            q = p + rng.normal(0, 26, 2); r = float(np.clip(rng.lognormal(1.45, .5), 2, 13)); ra.ellipse(q, r, r * rng.uniform(.75, 1), int(255 * k))
            for _ in range(rng.integers(0, 4)): z = q + rng.normal(0, r * 2.6, 2); ra.ellipse(z, r * .25, r * .25, int(255 * k))
    d = cv.warp(ra.array() / 255, f1 * 1.2, f2 * 1.2); drip = cv.blur(d, 1.2) * .75 + .8 * np.clip(cv.blur(d, 1.2) - cv.blur(d, 5), 0, 1); ra = cv.raster()
    for x, y in cv.scatter(1200, 6): a0 = rng.uniform(0, 6.28); a = np.linspace(a0, a0 + rng.uniform(2.6, 5.6), 40); _stroke(ra, np.stack([x + 38 * np.cos(a), y + 38 * np.sin(a)], 1), a + math.pi / 2, 0, 4.5, rng.uniform(.55, 1.0) * (.55 + .45 * np.sin(a * 2.3 + a0)))      # cup rings, never whole
    ring = cv.blur(cv.warp(ra.array() / 255, f1, f2), 1.5); ra = cv.raster()
    for x, y in cv.scatter(560, 6): r = rng.uniform(6.5, 11.5); ra.ellipse((x, y), r, r * rng.uniform(.7, 1), int(rng.integers(110, 250)))                                    # gum
    for m in (spill, drip, ring, cv.blur(cv.warp(ra.array() / 255, f1 * 1.4, f2 * 1.4), 1.6)): out = _over(out, m)
    return out


def hands(cv):
    rng = cv.rng; w1, w2 = cv.noise(25, 220, 1.2), cv.noise(25, 220, 1.2); ridge = .62 + .38 * smooth(-1.2, 1.0, cv.noise(6, 18, .2)); greasy = cv.noise(150, 1500, 1.1); tips, palms, drags = cv.raster(), cv.raster(), cv.raster()
    for x, y in cv.scatter(300, 9):                                                               # about ten visits per square metre; most are old and nearly wiped away
        if rng.random() < .14: continue
        s = rng.choice((-1, 1)); lean = rng.normal(0, .30); lv = float(np.clip(rng.beta(1.2, 2.6) * 1.15 + .10, 0, 1)); full = rng.random(); lv *= .62 if full < .08 else 1; size = .74 if rng.random() < .16 else rng.uniform(.9, 1.08); used = rng.random(4) < .80
        for f, (a, L) in enumerate(((-.42, 82), (-.13, 98), (.13, 94), (.40, 74))):                # a fan of four fingertips above the palm
            if not used[f]: continue
            t = a * s + lean; u = np.array([math.sin(t), -math.cos(t)]); q = np.array([x, y]) + u * L * size + rng.normal(0, 3, 2); lf = lv * rng.uniform(.6, 1)
            for j in range(4): tips.ellipse(q + u * (j - 1.5) * 4.0 * size, 6.4 * size, 6.4 * size, int(255 * lf))
            if full < .08:
                for z in (24, 30, 46, 50): palms.ellipse(q - u * z * size, 6 * size, 6.5 * size, int(120 * lf))
        if full < .08:                                                                            # the whole hand: pads under the fingers, ball of the thumb, outer edge, and a hollow in the middle that never touches
            c, k = math.cos(lean), math.sin(lean); at = lambda px, py: (x + (px * s * c + py * k) * size, y + (px * s * k - py * c) * size)
            for px in (-26, -9, 9, 25): palms.ellipse(at(px, 34 - abs(px) * .15), 10.5 * size, 9 * size, int(150 * lv * rng.uniform(.6, 1)))
            for t_ in np.linspace(0, 1, 5): palms.ellipse(at(-27 + 11 * t_, 6 - 40 * t_), 14 * size, 13 * size, int(165 * lv)); palms.ellipse(at(29 - 6 * t_, 16 - 50 * t_), 9.5 * size, 12 * size, int(150 * lv))
            for t_ in (0, 1, 2): tips.ellipse(at(-62 - 5 * t_, 14 + 6 * t_), 7.5 * size, 7.5 * size, int(210 * lv))
        if full > .72:                                                                            # and then the hand slides off
            L = rng.lognormal(4.8, .5); b = rng.normal(0, .0014)
            for f in range(4):
                if not used[f]: continue
                t = (-.36 + .24 * f) * s + lean; P, th = _path(rng, (x + math.sin(t) * 88 * size, y - math.cos(t) * 88 * size), math.pi / 2 + lean * .5 + rng.normal(0, .05), L * rng.uniform(.7, 1.1), b, 16)
                for o in (-4.5, -1.5, 1.5, 4.5): _stroke(drags, P, th, o, 3.4, lv * .60 * np.linspace(1, 0, 16) ** 1.4 * rng.uniform(.45, 1))
    print_ = _over(cv.blur(cv.warp(tips.array() / 255, w1 * 1.0, w2 * 1.0), 2.0) * ridge, cv.blur(cv.warp(palms.array() / 255, w1 * 3, w2 * 3), 2.8) * ridge * .9); print_ = _over(print_, cv.blur(drags.array() / 255, 1.8) * ridge)
    ra = cv.raster()                                                                              # the cleaner's cloth: long flat sweeps that push the grease around without removing it
    for x, y in cv.scatter(420, 9):
        m = 40; L = rng.uniform(500, 1500); P, th = _path(rng, (x, y), rng.normal(0, .30) + rng.choice((0, math.pi)), L, rng.choice((-1, 1)) * rng.uniform(.0004, .0016), m, .25); q = rng.uniform(.10, .34) * _swell(m, .05, .8); w = rng.uniform(45, 110)
        for o in np.arange(-w, w, 7.5): _stroke(ra, P, th, o + rng.normal(0, 2), rng.uniform(3, 8), q * np.clip(rng.normal(.42, .30), 0, 1))
    cloth = cv.blur(cv.warp(ra.array() / 255, w1 * 8, w2 * 8), 3.0); film = np.clip(.045 + .030 * greasy, 0, .16) * np.clip(1 + .25 * w1 + .15 * cv.noise(9, 60, .6), .3, 2)
    return _over(_over(film, cloth * smooth(-1.6, 1.0, greasy)), print_)


def wear(n=4096, out=1024):
    k = n // out; return dict(mask=np.stack([T.shrink(np.clip(f(Canvas(n, 4000.0, seed)), 0, 1).astype(f32), k) for f, seed in ((scuffs, 101), (stains, 102), (hands, 103))], 2))
