"""Leather, seat fabric, velvet and paper: near-white bases, tinted by materials.json."""
import math
import numpy as np
from . import core as T
from .core import Canvas, f32, lerp, smooth, rgb8


def leather(n=2048):
    """Pebbled hide on a seat that has been sat on for twenty years: plump grains, valleys that kept their dye and dirt, crowns that
    coats have polished, and broad soft folds where the cushion gives. The folds are relief, not lines: leather bends, it does not crack."""
    cv = Canvas(n, 500.0, 21); rng = cv.rng; b1, b2 = cv.noise(40, 220, 1.4), cv.noise(40, 220, 1.4); w1, w2 = cv.noise(5, 30, .8), cv.noise(5, 30, .8)
    d, i, m = cv.nearest(cv.scatter(3.7, 9), 3); d1, d2, d3 = (cv.warp(x, w1 * .35, w2 * .35) for x in np.moveaxis(d, 2, 0)); size = rng.normal(0, 1, m).astype(f32)[i[..., 0]]
    grain = 1 - (1 - np.clip((d2 - d1) / 2.3, 0, 1)) ** 2.0; grain *= .80 + .20 * smooth(0, 1.6, d3 - d1); fine = cv.noise(.55, 2.2, .2)
    def folds(lo, hi, st, an, width, a, b): f = cv.warp(cv.noise(lo, hi, 1.8, stretch=st, angle=an), b1 * 7, b2 * 7); gx, gy = T.slopes(f, cv.px); return np.exp(-(f / (np.hypot(gx, gy) + 5e-3) / width) ** 2) * smooth(a, b, cv.noise(60, 350, 1.2))
    fold = np.maximum(folds(60, 300, 4.0, 7, 2.6, -.5, 1.4), .7 * folds(45, 220, 3.5, -24, 2.0, .0, 1.8)); wear = smooth(-1.2, 1.8, cv.noise(60, 400, 1.2)); cushion = cv.noise(24, 150, 1.4); valley = (1 - grain) * (1 - .35 * wear)
    h = .30 * grain * (1 - .30 * wear) * (1 + .20 * size) * (1 - .35 * fold) + .010 * fine - .38 * cv.blur(fold, .9) + .45 * cushion; seen = T.openness(h, cv.px, 3.0, 8, 5)
    a = .90 * (1 + .020 * size * grain + .012 * cushion - .15 * valley - .035 * fold + .045 * wear * grain); a = T.in_cavity(np.clip(a, 0, .97), seen); warm = np.clip(valley, 0, 1)[..., None] * np.array([0, .010, .020], f32)
    return T.finish(cv, a[..., None] * (1 - warm), cv.blur(h, .18), np.clip(.43 - .11 * wear * grain + .15 * valley + .04 * fold + .02 * size, .2, .95), 512, relief=.80, max_slope=1.0)


def fabric(n=2048):
    """Contract hopsack, two by two: 64 pairs of ends and picks in 300 mm, each thread a twisted yarn that is never quite straight."""
    cv = Canvas(n, 300.0, 22); rng = cv.rng; X, Y = cv.xy(); N = 128; p = 300 / N; wx, wy = .30 * cv.noise(6, 60, .8), .30 * cv.noise(6, 60, .8); u, v = (X + wx) / p, (Y + wy) / p; iu, iv = np.floor(u).astype(int), np.floor(v).astype(int); fu, fv = u - iu - .5, v - iv - .5
    over = ((iu // 2 + iv // 2) % 2) == 0; r = rng.normal(0, 1, (2, N, 3)).astype(f32); warp_, weft = r[0][iu % N], r[1][iv % N]                                                    # over: the warp (vertical) thread is on top
    def bow(k, f): t = (k % 2 + f + .5) / 2; return np.sin(np.pi * np.clip(t, 0, 1))                              # the float arches over its two neighbours
    ha = np.sqrt(np.maximum(1 - (fu / .54) ** 2, 0)) * .46 + .62 * bow(iv, fv) * over; hb = np.sqrt(np.maximum(1 - (fv / .54) ** 2, 0)) * .46 + .62 * bow(iu, fu) * ~over; top = ha > hb
    ply = np.where(top, np.sin(2 * np.pi * (v * .85 + fu * 1.1 + warp_[..., 0])), np.sin(2 * np.pi * (u * .85 - fv * 1.1 + weft[..., 0]))); h = np.maximum(ha, hb) * .95 + .055 * ply + .035 * cv.noise(.4, 1.4, .2); seen = T.openness(h, cv.px, 3.2, 10, 5)
    slub = np.where(top, warp_[..., 1], weft[..., 1]); lint = cv.noise(.5, 5, .4); rub = cv.noise(30, 250, 1.1); a = np.clip(.95 * (1 + .020 * np.clip(slub, -1.6, 1.6) + .040 * lint + .035 * ply + .009 * rub), 0, .97); a = T.in_cavity(a, seen ** 1.6)
    return T.finish(cv, a, h, np.clip(.88 - .03 * rub + .02 * lint, .6, 1), 512, relief=.55, max_slope=1.0)


def velvet(n=2048):
    """Short dense pile. There is no pattern, only the direction the last hand brushed it, which changes how much light it drinks."""
    cv = Canvas(n, 400.0, 23); s1, s2 = cv.noise(24, 160, 1.2), cv.noise(24, 160, 1.2); brushed = cv.warp(cv.noise(26, 220, 1.25, stretch=2.2, angle=72), s1 * 3.5, s2 * 3.5); pile_ = cv.noise(.75, 2.4, .1); tuft = cv.noise(2.2, 9, .5, stretch=1.8, angle=80); lay = np.tanh(brushed * .55)
    a = .85 * (1 + .085 * lay + .055 * pile_ + .030 * tuft); h = .055 * pile_ + .07 * tuft + .5 * brushed; return T.finish(cv, np.clip(a, 0, 1), h, np.clip(.90 - .05 * lay + .02 * pile_, .5, 1), 512, max_slope=.8)


def paper(n=2048):
    """Uncoated stock and kraft board: felted fibres, a few darker specks, the slow cockle of paper that has been damp."""
    cv = Canvas(n, 500.0, 24); rng = cv.rng; felt = cv.warp(cv.noise(.7, 7, .5, stretch=3.0, angle=8), cv.noise(4, 30, 1) * 1.6, cv.noise(4, 30, 1) * 1.6); form = cv.noise(5, 45, .8); cockle = cv.noise(50, 400, 1.4); ra, rb = cv.raster(), cv.raster()
    for k in range(5200):
        L = rng.lognormal(.75, .45); t = rng.normal(.14, .8); b = rng.normal(0, .25); s = np.linspace(0, L, 6); th = t + b * s; P = np.stack([np.cumsum(np.cos(th)), np.cumsum(np.sin(th))], 1) * s[1] + rng.uniform(0, 500, 2); (ra if k % 4 else rb).line(P, .25, int(rng.integers(40, 230)))
    light, darkf = cv.blur(ra.array() / 255, .12), cv.blur(rb.array() / 255, .12); a = .925 * (1 + .012 * felt + .014 * form + .008 * cockle + .030 * light - .085 * darkf); warm = np.clip(.5 + .3 * form, 0, 1.5)[..., None] * np.array([0, .003, .009], f32)
    return T.finish(cv, np.clip(a[..., None] * (1 - warm), 0, 1), .018 * felt + .030 * form + .55 * cockle + .02 * light, np.clip(.82 + .015 * felt + .02 * form, .5, 1), 512, max_slope=.6)
