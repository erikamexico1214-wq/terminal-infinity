"""What people see when they lie across three seats: mineral-fibre ceiling tiles in a T-bar grid; and perforated sheet metal."""
import math
import numpy as np
from . import core as T
from .core import Canvas, f32, lerp, smooth, rgb8


def acoustic(n=4096):
    """2 x 2 fissured mineral-fibre tiles, 600 mm, tegular edge, 24 mm T-bar. The grid runs along the borders of the texture and
    through its middle, and nothing crosses it, so a shader may shuffle or mirror the four tiles freely."""
    cv = Canvas(n, 1200.0, 60); rng = cv.rng; X, Y = cv.xy(); half = 600.0; tx, ty = (X // half).astype(int), (Y // half).astype(int); which = ty * 2 + tx
    ex, ey = (np.minimum(a % half, half - a % half) for a in (X, Y)); edge = np.minimum(ex, ey)                    # distance to the grid centre line

    # felted wool and clay, torn open as it dries: worm-shaped fissures that follow the forming belt, down to mere crumbs
    ra = cv.raster(); W = cv.noise(25, 160, .5)
    for q in range(4): W[which == q] -= W[which == q].mean()                                                        # every tile left the factory with the same number of holes
    for x, y in rng.uniform(0, 1200, (6200, 2)):
        if rng.random() > .60 + .24 * W[int(y / cv.px) % n, int(x / cv.px) % n]: continue                                 # they come in shoals
        L = float(np.clip(rng.lognormal(2.0, .52), 3, 30)); k = max(5, int(L / 1.4)); th = rng.normal(0, .24) + rng.choice((0, math.pi)); s = np.linspace(0, 1, k)
        d = th + np.cumsum(rng.normal(0, .17, k)); c = np.stack([np.cumsum(np.cos(d)), np.cumsum(np.sin(d))], 1) * L / k; w = np.sin(np.pi * np.clip(s * .94 + .03, 0, 1)) ** .5 * rng.uniform(.45, 1.0) * (.85 + .050 * L) * rng.uniform(.45, 1.35, k)
        o = np.stack([-np.sin(d), np.cos(d)], 1) * w[:, None]; ra.polygon(np.concatenate([c + o, (c - o)[::-1]]) + (x, y), int(rng.integers(140, 255)))
    w1, w2 = cv.noise(1.0, 7, .4), cv.noise(1.0, 7, .4); drawn = cv.blur(cv.warp(ra.array() / 255, w1 * .62, w2 * .62), .15)
    torn = cv.warp(cv.noise(1.8, 14, .5, stretch=2.9), w1 * 1.3, w2 * 1.7) + .20 * cv.noise(.9, 3.0, .3) + .26 * W
    small = cv.warp(cv.noise(1.3, 7, .4, stretch=2.4), w2 * .8, w1 * .8) + .18 * cv.noise(.8, 2.2, .2) + .20 * W
    holes = np.maximum(np.maximum(smooth(.16, .70, drawn), smooth(2.05, 2.35, torn)), .75 * smooth(2.25, 2.6, small))
    ra = cv.raster(); P = cv.scatter(6.6, 8); R = np.clip(rng.normal(.50, .12, len(P)), .25, .85)                     # needle holes that let the sound in
    for (x, y), r in zip(P, R): ra.ellipse((x, y), r * 1.08, r, 255)
    pins = cv.blur(ra.array() / 255, .12)
    crumb = cv.noise(.8, 5, .5); skin = cv.noise(4, 60, 1.0)
    face = 6.0 + .10 * crumb + .16 * skin - (5.0 + 4.5 * smooth(.3, .9, drawn)) * holes - 3.0 * pins

    # profile across the grid: flange, shadow gap, bevelled edge of the tile standing 6 mm proud
    # no tile is ever centred in its frame, so the gap is a hairline on one side and a slot on the other
    sx, sy = (rng.permutation([-1.5, -.6, .7, 1.4])[which].astype(f32) for _ in 'xy'); lx, ly = X % half, Y % half; wob = .30 * cv.noise(30, 300, 1.0) + .22 * cv.noise(2, 12, .8)
    g = np.minimum(np.minimum(lx - sx, half - lx + sx), np.minimum(ly - sy, half - ly + sy)) + wob; bev = smooth(14.6, 18.2, g)
    tile = g > 14.3; flange = edge < 12.0; h = np.where(flange, 0.0, np.where(tile, lerp(1.2, face, bev), -3.5)).astype(f32)
    nick = (cv.noise(3, 16, .6) > 2.35) & (edge > 16) & (edge < 24); h = np.where(nick, h - 2.0, h)
    butt = (np.abs(ey - 12.0) < .45) & (ex < 12.4); h = np.where(butt, -1.0, h)                                       # cross tees end against the main runner

    seen = T.openness(cv.blur(h, .25), cv.px, 26, ndir=12, steps=8)
    tone = np.array([1.0, .996, .997, 1.002], f32)[which]; yellow = np.array([.50, .53, .56, .49], f32)[which]                    # kept close: four tiles that differ would make a chequerboard of the whole hall
    paint = lerp(np.array([.815, .808, .780], f32), np.array([.800, .775, .700], f32), (yellow * .75 + .10 * cv.noise(120, 900, 1.2)).clip(0, 1)[..., None]) * tone[..., None]
    paint = paint * (1 + .012 * crumb + .012 * skin)[..., None]; raw = np.array([.52, .485, .42], f32)                  # unpainted fibre inside the tears
    a = lerp(paint, raw, np.clip(1.3 * holes + pins, 0, 1)[..., None]); steel = np.array([.79, .79, .77], f32) * (1 + .010 * cv.noise(30, 300, 1))[..., None]
    a = np.where(tile[..., None], a, np.where(flange[..., None], steel, .42)); a = np.where(butt[..., None], .35, a)

    # air leaks past the grid for thirty years and leaves its dust; one tile once had a pipe above it
    a = a * (1 - .075 * np.exp(-np.maximum(edge - 16, 0) / 9) * tile * (1 + .5 * cv.noise(15, 120, 1)).clip(0, 2))[..., None]
    q = which == 1; r = np.hypot(X - 1010, (Y - 250) * 1.12) + 26 * cv.noise(60, 320, 1.4) + 4 * cv.noise(6, 40, 1.0); ring = .62 * np.exp(-((r - 168) / 7.0) ** 2) * (r < 176) + .30 * np.exp(-((r - 121) / 9.0) ** 2) + .10 * smooth(176, 150, r); ring = ring * q * tile * (.8 + .3 * cv.noise(40, 200, 1)).clip(0, 1.4)
    a = a * (1 - ring[..., None] * np.array([.045, .085, .165], f32))
    a = T.in_cavity(a, seen); ro = np.where(tile, .95, .46) + .03 * np.where(flange, cv.noise(20, 200, 1), 0)
    return T.finish(cv, a, cv.blur(h, .30), np.clip(ro, .3, 1), 1024, relief=.55, max_slope=1.1)


def perforated(n=2048):
    """1.2 mm sheet with 3 mm holes on a 5 mm triangular pitch, punched from the back: the rim is slightly rolled, the inside is dark."""
    cv = Canvas(n, 200.0, 77); X, Y = cv.xy(); cols, rows = 40, 46; dx, dy = 200 / cols, 200 / rows; r0 = np.round((Y / dy - .5)); best = np.full((n, n), 1e9, f32)
    for k in (-1, 0, 1):
        r = r0 + k; off = .25 * dx + .5 * dx * (r % 2); c = np.round((X - off) / dx); best = np.minimum(best, np.hypot(X - (c * dx + off), Y - (r + .5) * dy))
    d = best - 1.5; hole = smooth(.10, -.10, d); rim = np.exp(-(np.maximum(d, 0) / .32) ** 2) * (1 - hole); streak = cv.noise(.5, 60, .5, stretch=26); grease = np.clip(cv.noise(12, 90, 1.3), -2, 2)
    h = -.16 * np.exp(-(np.maximum(d, 0) / .30) ** 1.5) - .9 * hole + .004 * streak; body = .90 * (1 + .025 * streak + .018 * grease - .10 * rim); a = lerp(body, .035, hole)
    ro = lerp(.40 + .035 * streak + .05 * grease + .05 * rim, .95, hole); return T.finish(cv, a, cv.blur(h, .12), np.clip(ro, .2, 1), 512, relief=.8, max_slope=1.2)
