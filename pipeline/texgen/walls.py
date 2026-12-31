"""Things that are painted, laminated, moulded, brushed or veneered. All of these are tinted by materials.json, so their albedo is a
near-white base that only carries what use has done to it. Wood is the exception and has its own colour."""
import math
import numpy as np
from . import core as T
from .core import Canvas, f32, lerp, smooth, rgb8


def _hairlines(cv, count, length, spread_, widths, levels, bend=.006, any_way=False):
    """Scratches and rubs: short, nearly straight strokes, mostly horizontal because that is how things are pushed past a wall."""
    rng = cv.rng; ra = cv.raster()
    for _ in range(count):
        L = rng.lognormal(math.log(length), .7); t = rng.uniform(0, 2 * math.pi) if any_way else rng.normal(0, spread_) + math.pi * rng.integers(0, 2); s = np.linspace(0, L, 10); th = t + rng.normal(0, bend) * s
        ra.line(np.stack([np.cumsum(np.cos(th)), np.cumsum(np.sin(th))], 1) * s[1] + rng.uniform(0, cv.mm, 2), rng.choice(widths), int(rng.integers(*levels)))
    return ra.array() / 255

def _grimy(a, dirt, tone):
    """Handled surfaces go slightly darker and slightly yellower in the same places."""
    return a[..., None] * (1 - np.clip(.5 + .4 * dirt, 0, 1.4)[..., None] * np.array(tone, f32))


def white(n=2048):
    """Laminate, enamel, glass, anything smooth: almost nothing, on purpose. The faint waviness is the pressed film on its board."""
    cv = Canvas(n, 1000.0, 1); film = cv.noise(60, 700, 1.0); wipe = cv.noise(10, 120, .7, stretch=6, angle=12); h = T.steep(cv.noise(16, 70, .8), cv.px, .0085); rub = cv.blur(_hairlines(cv, 110, 45, .5, (.5, 1.0), (40, 190)), .4)
    a = _grimy(.965 * (1 + .009 * film + .006 * wipe - .045 * rub), film, (.0, .003, .010)); return T.finish(cv, a, h, np.clip(.50 + .022 * film + .018 * wipe + .10 * rub, 0, 1), 512)


def paint(n=2048):
    """Sprayed enamel: orange peel, dust nibs under the film, hairline scuffs that have polished the high spots."""
    cv = Canvas(n, 500.0, 2); rng = cv.rng; peel = cv.noise(4.6, 17, .35); broad = cv.noise(22, 130, .9); dirt = cv.noise(35, 330, 1.0); ra = cv.raster()
    for x, y in rng.uniform(0, 500, (230, 2)): r = float(np.clip(rng.lognormal(-.45, .45), .35, 1.6)); ra.ellipse((x, y), r, r * rng.uniform(.6, 1), int(255 * rng.beta(1.2, 2.2)))
    nib = cv.blur(ra.array() / 255, .55); scuff = cv.blur(_hairlines(cv, 150, 20, .5, (.5, .75, 1.25), (50, 230)), .35)
    h = T.steep(peel, cv.px, .024) + T.steep(broad, cv.px, .010) + .10 * nib - .02 * scuff
    a = _grimy(.93 * (1 + .016 * dirt + .006 * broad - .09 * nib - .085 * scuff), dirt, (.004, .009, .022))
    return T.finish(cv, a, h, np.clip(.46 + .020 * peel + .034 * dirt + .12 * scuff + .06 * nib, .2, .9), 512)


def plaster(n=2048):
    """Emulsion on skimmed board: roller stipple, the long shallow waves of the trowel, and at every height the faint marks of
    things carried past it."""
    cv = Canvas(n, 2000.0, 3); stipple = cv.noise(13, 40, .3); trowel = cv.noise(80, 700, 1.3, stretch=1.7, angle=35); lap = cv.noise(90, 260, .8, stretch=3, angle=90); soil = cv.noise(130, 1500, 1.05); fine = cv.noise(8, 20, 0)
    scuff = cv.blur(_hairlines(cv, 95, 80, .35, (2.0, 3.5, 6.0), (40, 190), bend=.002), 1.4); h = T.steep(stipple * (1 + .25 * trowel).clip(.4, 1.6), cv.px, .034) + T.steep(trowel, cv.px, .014) + T.steep(fine, cv.px, .008)
    a = _grimy(.92 * (1 + .017 * soil + .010 * lap + .010 * stipple - .070 * scuff), soil, (.002, .009, .023))
    return T.finish(cv, a, h, np.clip(.86 + .03 * lap - .10 * scuff + .02 * stipple, .5, 1), 512)


def plastic(n=2048):
    """Injection-moulded shell with a spark-eroded grain: fine pebbles, worn smooth and shiny where hands go."""
    cv = Canvas(n, 300.0, 4); peb = cv.noise(1.9, 4.8, .2); peb = np.maximum(peb, -.5); hand = cv.noise(22, 170, 1.0); scr = cv.blur(_hairlines(cv, 230, 13, 0, (.3, .45, .6), (50, 240), bend=.008, any_way=True), .2); worn = .5 + .5 * np.tanh(.8 * hand - .35)
    h = T.steep(peb, cv.px, .080) * (1 - .40 * worn) - .03 * scr; a = _grimy(.94 * (1 + .014 * hand + .016 * peb + .075 * scr).clip(0, 1.04), hand, (.0, .004, .010))
    return T.finish(cv, a, h, np.clip(.575 - .075 * worn + .09 * scr, .2, .9), 512)


def steel(n=2048):
    """Satin stainless: the belt leaves lines of every length along u; cleaners leave wipe marks and people leave grease, both of
    which show only in the reflection. The relief is all in v, which is what stretches highlights across the grain."""
    cv = Canvas(n, 800.0, 5); rng = cv.rng
    fine = cv.noise(2.6, 7, .0, stretch=150); long_ = cv.noise(5, 60, .5, stretch=70); brush = .92 * fine + .30 * long_; ra = cv.raster()
    for _ in range(170): L = rng.lognormal(3.6, .8); x, y = rng.uniform(0, 800, 2); ra.line([(x, y), (x + L, y + rng.normal(0, .004) * L)], .5, int(rng.integers(40, 200)))
    groove = cv.blur(ra.array() / 255, .3, .2)
    film = np.tanh(.8 * cv.noise(60, 500, 1.2)); wipe = cv.noise(12, 110, .9, stretch=6, angle=74) * (.6 + .4 * film); ra = cv.raster()
    for x, y in cv.scatter(125, 5):                                                                                 # a few hands' worth of fingertips, too faint to find twice
        t = rng.uniform(0, 2 * math.pi)
        for k in range(rng.integers(1, 5)): q = t + (k - 1.5) * .30; d = 60 + rng.normal(0, 4); ra.ellipse((x + d * math.cos(q), y + d * math.sin(q)), rng.uniform(4.5, 6), rng.uniform(5.5, 8), int(rng.integers(50, 190)))
    tips = cv.blur(cv.warp(ra.array() / 255, film * 2, wipe * 2), 1.4)
    a = .925 * (1 + .014 * brush - .04 * groove - .003 * tips + .005 * film); sy = .040 * brush + .07 * groove * np.sign(fine); sx = np.zeros_like(sy)
    return T.finish(cv, a, None, np.clip(.272 + .010 * brush + .020 * film + .011 * wipe + .075 * tips + .03 * groove, .15, .7), 512, tilt=(sx, sy), max_slope=.6)


def wood(n=4096):
    """Rift-cut veneer, grain along u: the calm cut that joiners choose for long counters, because it has no cathedral for the eye to
    come back to. The figure is what a knife does to a slightly crooked trunk: contour lines of one smooth height field. Early wood is
    pale and open, late wood dark and dense, pores are short dashes in the early wood, and a satin lacquer fills most of it."""
    cv = Canvas(n, 1600.0, 6); X, Y = cv.xy(); N = 104; k = 2 * math.pi / 1600; fl = cv.noise(170, 1100, 1.7, stretch=6.0); w = cv.noise(24, 160, 1.1, stretch=8); q = cv.noise(4, 40, 1.0, stretch=16)
    slow = 3.2 * np.sin(k * Y + 1.1) + 1.4 * np.sin(2 * k * Y + 4.0) + .6 * np.sin(3 * k * Y + .4); lean = T.slopes(fl, cv.px)[1]; amp = .32 * (N / 1600) / float(np.abs(lean).max())          # good years and lean years; a ring may bend but never doubles back
    rings = Y / 1600 * N + slow + amp * fl + .17 * w + .05 * q; f = rings - np.floor(rings); idx = np.floor(rings).astype(int) % N; years = cv.rng.normal(0, 1, (N, 2)).astype(f32); late = np.clip(.46 + .25 * years[idx, 0], .08, .74)
    ring = smooth(.22, .90, f) * smooth(1.0, .93, f); dark = ring * late; fibre = cv.noise(.8, 7, .3, stretch=42); streak = cv.noise(7, 110, .8, stretch=20); cloud = np.tanh(cv.noise(90, 600, .9, stretch=3.5))
    pore = smooth(1.30, 2.0, cv.noise(.75, 3.2, .1, stretch=15)) * lerp(1.0, .30, ring); ray = smooth(1.9, 2.7, cv.noise(1.3, 6, .2, stretch=6)); fleck = smooth(.9, 2.4, cv.noise(5, 45, .7, stretch=.22)) * smooth(-.3, 1.2, cv.noise(120, 700, 1, stretch=2))
    pale, deep = np.array([.545, .398, .268], f32), np.array([.300, .186, .108], f32); t = np.clip(.14 + .66 * dark + .085 * fibre + .115 * streak + .075 * cloud, 0, 1.25); a = lerp(pale, deep, t[..., None])
    a = a * (1 - .42 * pore + .07 * ray + .05 * fleck)[..., None]; grain = cv.noise(3.4, 13, .3, stretch=30); h = T.steep(grain, cv.px, .034) + T.steep(ring, cv.px, .018) - .12 * pore
    return T.finish(cv, a, cv.blur(h, .25), np.clip(.40 - .035 * ring + .22 * pore + .022 * cloud + .018 * fibre - .03 * fleck, .2, .8), 1024)
