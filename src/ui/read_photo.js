// The pictures in the newspaper. Each is a small scene drawn in greys through a pinhole, then treated as a picture desk treats a
// bad photograph from the night shift: glow around the lamps, grain, hard sharpening, a steep curve. Last it is broken into dots.
//
// A newspaper's screen is so coarse that a hundred dots across hide every shortcut in the drawing, and that is what makes it a
// photograph. Numbers in a scene are places in a frame of 300 x 206 and greys from 0 to 1; there is nothing else to know about them.
import { MONO, SANS } from '../core/fonts.js';
import { rng } from '../core/rng.js';
import { blur } from '../world/photo.js';
import { drawInfinity } from './theme.js';
import { canvas, wearTile } from './paper.js';

const W = 300, H = 206, K = 1.3;                                            // the scene's own units, and its pixels to one of them
const grey = (v, a = 1) => { v = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgba(${v},${v},${v},${a})`; };
const box = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const poly = (g, c, ...p) => { g.fillStyle = c; g.beginPath(); for (const [x, y] of p) g.lineTo(x, y); g.closePath(); g.fill(); };
const line = (g, c, w, ...p) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (const [x, y] of p) g.lineTo(x, y); g.stroke(); };
const ramp = (g, x0, y0, x1, y1, ...stops) => { const l = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([at, v, a]) => l.addColorStop(at, grey(v, a))); return l; };
/** Light in the air or on a wall, added to what is there. */
const glow = (g, x, y, r, v, flat = 1) => {
  g.save(); g.globalCompositeOperation = 'lighter'; g.translate(x, y); g.scale(1, flat); const l = g.createRadialGradient(0, 0, 0, 0, 0, r); l.addColorStop(0, grey(v));
  l.addColorStop(.4, grey(v * .42)); l.addColorStop(1, grey(0)); g.fillStyle = l; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
};
/** A pinhole: eye at (ex, ey), horizon at cy, x right, y up, z into the picture. */
const lens = (f, cx, cy, ex, ey) => (x, y, z) => [cx + (x - ex) * f / z, cy - (y - ey) * f / z];
/** Somebody far enough away to be only a coat. */
function figure(g, x, y, h, v = .03) {
  const u = h / 100; g.fillStyle = grey(v); g.beginPath(); g.ellipse(x, y - 92 * u, 6.2 * u, 7.6 * u, 0, 0, 7); g.fill();
  poly(g, grey(v), [x - 5 * u, y - 85 * u], [x + 5 * u, y - 85 * u], [x + 13 * u, y - 78 * u], [x + 15 * u, y - 36 * u], [x + 11 * u, y - 34 * u], [x + 8 * u, y - 2 * u], [x + 1.5 * u, y], [x, y - 32 * u], [x - 2 * u, y], [x - 8 * u, y - 1 * u], [x - 10 * u, y - 34 * u], [x - 14 * u, y - 36 * u], [x - 13 * u, y - 78 * u]);
}

// What the reporter saw. hall(g, metres to the one person in it); seat(g) has a newspaper in it with a picture of itself.
const SCENES = {
  // two lines of tubes and their reflections, columns, signs, and somebody in the middle
  hall(g, near = 17) {
    const P = lens(210, 152, 88, .35, 1.55); box(g, grey(.03), 0, 0, W, H);
    poly(g, ramp(g, 0, 0, 0, 88, [0, .30], [.7, .44], [1, .62]), P(-5, 3.5, 1.4), P(5, 3.5, 1.4), P(5, 3.5, 70), P(-5, 3.5, 70));
    poly(g, ramp(g, 0, 206, 0, 88, [0, .10], [.55, .22], [1, .60]), P(-5, 0, 1.2), P(5, 0, 1.2), P(5, 0, 70), P(-5, 0, 70));
    for (const s of [-1, 1]) {
      poly(g, ramp(g, s < 0 ? 0 : W, 0, 152, 0, [0, .05], [.7, .11], [1, .5]), P(5 * s, 0, 1.2), P(5 * s, 3.5, 1.2), P(5 * s, 3.5, 70), P(5 * s, 0, 70));
      for (let z = 2.2; z < 50; z += 3.1) poly(g, grey(.20 + z * .006), P(5 * s, .1, z), P(5 * s, 3.5, z), P(5 * s, 3.5, z + .16), P(5 * s, .1, z + .16));                 // glazing bars against the night
      for (let z = 44; z > 2; z -= 5.2) {
        const d = .10 + z * .009, x0 = 3.55 * s, x1 = 4.2 * s; poly(g, grey(d + .22), P(x0, 0, z), P(x0, 3.5, z), P(x1, 3.5, z), P(x1, 0, z));
        poly(g, ramp(g, P(x0, 0, z)[0], 0, P(x0, 0, z + .7)[0], 0, [0, d + .32], [1, d + .05]), P(x0, 0, z), P(x0, 3.5, z), P(x0, 3.5, z + .7), P(x0, 0, z + .7));
        poly(g, grey(d * .5, .5), P(x0, 0, z), P(x0, -1.5, z), P(x1, -1.5, z), P(x1, 0, z));
      }
      for (let z = 9; z < 40; z += 10.4) poly(g, grey(.92), P(s * 3.4, 2.65, z), P(s * 3.4, 3.05, z), P(s * 2.2, 3.05, z), P(s * 2.2, 2.65, z));
      for (let z = 1.5; z < 60; z += 2.5) {
        poly(g, grey(1), P(1.5 * s - .11, 3.46, z), P(1.5 * s + .11, 3.46, z), P(1.5 * s + .11, 3.46, z + 2.1), P(1.5 * s - .11, 3.46, z + 2.1));
        poly(g, grey(1, .34), P(1.5 * s - .16, -3.3, z), P(1.5 * s + .16, -3.3, z), P(1.5 * s + .2, -3.3, z + 2.5), P(1.5 * s - .2, -3.3, z + 2.5));
      }
    }
    glow(g, 152, 86, 60, .5); const f = P(.9, 0, near), tall = 374 / near; figure(g, f[0], f[1], tall); g.save(); g.globalAlpha = .4; g.translate(0, f[1] * 2);
    g.scale(1, -1); figure(g, f[0], f[1], tall); g.restore();
  },
  // from below, with the ceiling behind it: fourteen minutes past three
  clock(g) {
    box(g, ramp(g, 0, 0, 0, H, [0, .20], [.6, .10], [1, .05]), 0, 0, W, H); const P = lens(150, 236, 190, 0, 1.6);
    for (const x of [-6.4, -3.1]) poly(g, ramp(g, 0, 0, 236, 190, [0, .95], [.8, .4]), P(x, 4.6, 1), P(x + .3, 4.6, 1), P(x + .3, 4.6, 14), P(x, 4.6, 14));
    for (let z = 1.2; z < 20; z *= 1.28) line(g, grey(.06, .8), 1.1, P(-9, 4.6, z), P(6, 4.6, z));
    glow(g, 236, 190, 70, .30); const cx = 138, cy = 104, R = 76;
    box(g, grey(.03), cx - 34, 0, 6, 40); box(g, grey(.03), cx + 28, 0, 6, 40); box(g, grey(.3), cx - 33, 0, 1.4, 40); box(g, grey(.3), cx + 29, 0, 1.4, 40);
    g.fillStyle = grey(.10); g.beginPath(); g.ellipse(cx + 15, cy, R + 8, R + 8, 0, 0, 7); g.fill();
    g.fillStyle = ramp(g, cx - 80, cy - 60, cx + 70, cy + 70, [0, .42], [.5, .16], [1, .05]); g.beginPath(); g.arc(cx, cy, R + 9, 0, 7); g.fill();
    g.fillStyle = grey(.02); g.beginPath(); g.arc(cx, cy, R + 2.5, 0, 7); g.fill();
    g.fillStyle = ramp(g, cx - 50, cy - 60, cx + 50, cy + 76, [0, 1], [.55, .93], [1, .70]); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    const ray = (deg, a, b, w) => { g.save(); g.translate(cx, cy); g.rotate(deg * Math.PI / 180); g.fillStyle = grey(.02); g.fillRect(-w / 2, -b, w, b - a); g.restore(); };
    for (let i = 0; i < 60; i++) ray(i * 6, i % 5 ? R * .90 : R * .76, R * .965, i % 5 ? 1.5 : i % 15 ? 5 : 6.5);
    g.save(); g.globalAlpha = .22; g.translate(3, 5); ray(97, -R * .16, R * .54, 8.5); ray(84, -R * .18, R * .86, 6.2); g.restore(); ray(97, -R * .16, R * .54, 8.5);
    ray(84, -R * .18, R * .86, 6.2); g.fillStyle = grey(.02); g.beginPath(); g.arc(cx, cy, 6.5, 0, 7); g.fill();
  },
  // alone in the rotunda
  machine(g) {
    box(g, ramp(g, 0, 0, 0, H, [0, .05], [.45, .17], [.62, .20], [1, .07]), 0, 0, W, H); const r = rng(5);
    for (let i = 0; i < 4; i++) { g.strokeStyle = grey(.5 - i * .1); g.lineWidth = 5 - i; g.beginPath(); g.ellipse(150, 2, 210 - i * 34, 40 - i * 7, 0, .15, Math.PI - .15); g.stroke(); }
    for (const x of [14, 58, 232, 276]) { box(g, ramp(g, x, 0, x + 17, 0, [0, .36], [.5, .2], [1, .07]), x, 38, 17, 94); box(g, grey(.03), x + 20, 62, 22, 66); }
    for (let i = -9; i < 10; i++) poly(g, grey(i & 1 ? .17 : .09), [150 + i * 15, 132], [150 + (i + 1) * 15, 132], [150 + (i + 1) * 62, H], [150 + i * 62, H]);
    g.fillStyle = grey(.30); g.beginPath(); g.ellipse(150, 184, 92, 19, 0, 0, 7); g.fill(); g.fillStyle = ramp(g, 60, 0, 240, 0, [0, .10], [.5, .30], [1, .10]);
    g.beginPath(); g.ellipse(150, 182, 88, 17, 0, 0, 7); g.fill();
    glow(g, 150, 90, 130, .34); box(g, grey(.02), 106, 176, 92, 9);
    box(g, ramp(g, 104, 0, 196, 0, [0, .70], [.12, .95], [.8, .88], [1, .58]), 104, 20, 92, 157); g.strokeStyle = grey(.35); g.lineWidth = 1.2;
    g.strokeRect(104, 20, 92, 157); box(g, grey(1), 109, 25, 82, 21); g.fillStyle = grey(.05); g.font = `700 19px ${SANS}`; g.textAlign = 'center';
    g.textBaseline = 'alphabetic'; g.fillText('HOME', 150, 42.4);
    box(g, grey(.05), 109, 51, 57, 100); box(g, ramp(g, 109, 0, 166, 0, [0, .42], [.5, .62], [1, .36]), 111, 53, 53, 96);
    for (let j = 0; j < 5; j++) {
      const y = 53 + j * 19.2; box(g, grey(.10), 111, y + 15.6, 53, 3.6);
      for (let i = 0; i < 5; i++) { const x = 113 + i * 10.4, h = r.range(8, 12.5); box(g, grey(r.pick([.96, .9, .2, .12, .78])), x, y + 15.6 - h, r.range(5.4, 8), h); }
    }
    box(g, grey(.10), 170, 51, 21, 42); box(g, grey(.95), 172.5, 54, 16, 8); g.fillStyle = grey(.1); g.font = `700 7px ${MONO}`; g.fillText('0/5', 180.5, 60.6);
    for (let j = 0; j < 5; j++) { g.fillStyle = grey(.55); g.beginPath(); g.arc(180.5, 68 + j * 5, 1.7, 0, 7); g.fill(); }
    box(g, grey(.3), 174, 100, 13, 20); box(g, grey(.04), 179, 104, 3, 9); box(g, grey(.06), 112, 156, 58, 14); box(g, grey(.5), 115, 158, 52, 1.6);
    glow(g, 150, 188, 84, .34, .22);
  },
  // the carousel from just above, and one open case
  belt(g) {
    box(g, ramp(g, 0, 0, 0, 120, [0, .10], [.5, .24], [1, .30]), 0, 0, W, 120); box(g, ramp(g, 0, 96, 0, H, [0, .30], [1, .07]), 0, 96, W, H - 96);
    for (const [x, y, w] of [[20, 9, 64], [108, 16, 50], [190, 12, 74]]) poly(g, grey(.98), [x, y], [x + w, y], [x + w * .86 + 10, y + 4.5], [x + w * .14 + 10, y + 4.5]);
    box(g, grey(.06), 84, 44, 74, 48); for (let i = 0; i < 11; i++) box(g, ramp(g, 86 + i * 6.5, 0, 92 + i * 6.5, 0, [0, .26], [1, .07]), 86 + i * 6.5, 50, 5.6, 42);
    box(g, grey(.5), 80, 40, 82, 6); box(g, grey(.95), 196, 34, 20, 26); g.fillStyle = grey(.04); g.font = `700 23px ${SANS}`; g.textAlign = 'center';
    g.fillText('3', 206, 55.4); box(g, grey(.09), 216, 34, 42, 26); for (let i = 0; i < 3; i++) box(g, grey(.75), 220, 39 + i * 6.5, [30, 22, 33][i], 2.2);
    box(g, grey(.1), 212, 0, 2, 34); box(g, grey(.1), 244, 0, 2, 34);
    const E = (x, y, a, b, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
    E(146, 158, 172, 48, grey(.02)); E(146, 149, 172, 48, ramp(g, 0, 0, W, 0, [0, .16], [.3, .62], [.55, .30], [.8, .70], [1, .25])); E(146, 146, 170, 46, grey(.05));
    E(146, 136, 168, 45, ramp(g, 0, 90, 0, 182, [0, .50], [1, .34]));
    g.save(); g.beginPath(); g.ellipse(146, 136, 168, 45, 0, 0, 7); g.clip();
    for (let i = 0; i < 52; i++) {
      const a = i / 52 * 6.2832, c = Math.cos(a), s = Math.sin(a), b = Math.cos(a + .17), t = Math.sin(a + .17);
      line(g, grey(.06, .9), 1.5, [146 + c * 96, 132 + s * 20], [146 + (c + b) * 70, 134 + (s + t) * 17], [146 + b * 168, 136 + t * 45]);
    }
    g.restore();
    E(146, 131, 98, 20.5, grey(.62)); E(146, 128.5, 97, 20, ramp(g, 0, 108, 0, 148, [0, .18], [1, .34]));
    glow(g, 196, 138, 96, .62, .7); g.fillStyle = grey(0, .55); g.beginPath(); g.ellipse(196, 172, 52, 7, 0, 0, 7); g.fill();                        // the case, open, and what it gives off
    poly(g, ramp(g, 0, 84, 0, 140, [0, .58], [1, .98]), [162, 142], [232, 139], [238, 88], [170, 82]); g.strokeStyle = grey(.10); g.lineWidth = 4; g.lineJoin = 'round';
    g.beginPath(); for (const p of [[162, 142], [232, 139], [238, 88], [170, 82]]) g.lineTo(...p);
    g.closePath(); g.stroke();
    poly(g, grey(1), [158, 147], [230, 143], [240, 154], [160, 160]);
    poly(g, ramp(g, 150, 0, 246, 0, [0, .34], [.6, .16], [1, .08]), [154, 156], [241, 151], [239, 172], [157, 179]);
    poly(g, grey(.5), [154, 155], [241, 150], [241, 153], [154, 158.5]); box(g, grey(.78), 176, 163, 9, 5); box(g, grey(.78), 217, 160, 9, 5);
    line(g, grey(.07), 3, [190, 169], [191, 174], [210, 172.5], [210, 167]);
    glow(g, 198, 146, 34, .9, .55);
  },
  // four fifths down, the shop still lit behind it
  shutter(g) {
    box(g, ramp(g, 0, 0, W, 0, [0, .16], [.5, .30], [1, .14]), 0, 0, W, H); box(g, ramp(g, 0, 150, 0, H, [0, .26], [1, .08]), 0, 158, W, 48);
    box(g, grey(.05), 34, 10, 232, 30); box(g, grey(.10), 37, 13, 226, 24); g.fillStyle = grey(1); g.font = `700 20px ${SANS}`; g.textAlign = 'center';
    g.fillText('DUTY FREE', 150, 32.4); glow(g, 150, 26, 110, .16, .35);
    box(g, grey(.03), 34, 40, 232, 118); const top = 42, low = 122; for (let y = top; y < low; y += 6.6) box(g, ramp(g, 0, y, 0, y + 6.6, [0, .66], [.35, .46], [.8, .22], [1, .08]), 42, y, 216, 6.6);
    box(g, ramp(g, 42, 0, 258, 0, [0, 0, .5], [.25, 0, 0], [.75, 0, 0], [1, 0, .55]), 42, top, 216, low - top); box(g, grey(.80), 42, low, 216, 4.6);
    box(g, grey(.14), 42, low + 4.6, 216, 2); box(g, grey(.35), 143, low - 1, 14, 5);
    box(g, ramp(g, 42, 0, 258, 0, [0, .72], [.35, 1], [.7, 1], [1, .68]), 42, low + 6, 216, 158 - low - 6); const r = rng(3); g.fillStyle = grey(.05);                                              // a shelf of bottles with the light behind them
    box(g, grey(.10), 62, 152, 176, 6); let x = 66;
    while (x < 230) {
      const w = r.range(6, 13), h = r.range(9, 18), v = r.pick([.05, .12, .28]); g.fillStyle = grey(v); g.beginPath(); g.roundRect(x, 152 - h, w, h, 2); g.fill();
      box(g, grey(v), x + w / 2 - 1.6, 152 - h - 4, 3.2, 5); box(g, grey(.7), x + 1.2, 152 - h + 2, 1.2, h - 4); x += w + r.range(2.5, 8);
    }
    box(g, ramp(g, 30, 0, 42, 0, [0, .1], [.5, .6], [1, .12]), 32, 40, 10, 118); box(g, ramp(g, 258, 0, 270, 0, [0, .12], [.5, .55], [1, .1]), 258, 40, 10, 118);
    poly(g, ramp(g, 0, 158, 0, H, [0, .95], [.5, .5], [1, .16]), [42, 158], [258, 158], [292, H], [8, H]);
    for (let i = 0; i < 6; i++) { const a = 74 + i * 30, d = (a - 150) * .22; poly(g, grey(.10, .5), [a, 158], [a + 9, 158], [a + 9 + d * 1.1, H], [a + d * .9 - 3, H]); }
    glow(g, 150, 148, 120, .40, .42);
  },
  // lid up, bench empty, rain on the window
  piano(g) {
    box(g, ramp(g, 0, 0, W, 0, [0, .10], [.5, .36], [1, .30]), 0, 0, W, H);
    for (let i = 0; i < 4; i++) { box(g, ramp(g, 0, 8, 0, 120, [0, .10], [1, .28]), 10 + i * 30, 8, 26, 122); }
    const r = rng(9);
    for (let i = 0; i < 70; i++) { g.fillStyle = grey(r.range(.4, .95)); g.beginPath(); g.arc(10 + r() * 116, 40 + r() * 84, r.range(.5, 2.3), 0, 7); g.fill(); }
    for (let i = 0; i < 4; i++) box(g, grey(.04), 36 + i * 30, 6, 4, 126);
    box(g, grey(.04), 8, 62, 120, 4);
    for (const [x, w] of [[206, 26], [250, 28]]) {
      box(g, grey(.08), x, 30, w, 34); box(g, grey(.62), x + 4, 34, w - 8, 26); g.fillStyle = grey(.95); g.beginPath(); g.arc(x + w / 2, 47, 6.5, 0, 7); g.fill(); glow(g, x + w / 2, 30, 34, .30);
    }
    box(g, ramp(g, 0, 132, 0, H, [0, .30], [1, .20]), 0, 132, W, 74); glow(g, 176, 192, 150, .46, .30); g.fillStyle = grey(0, .5); g.beginPath(); g.ellipse(172, 192, 84, 8, 0, 0, 7); g.fill();
    const leg = (x, y) => {
      box(g, grey(.02), x - 3, y, 6, 42); box(g, grey(.3), x - 3, y, 1.2, 42); g.fillStyle = grey(.02); g.beginPath(); g.arc(x, y + 44, 3.4, 0, 7); g.fill();
    };
    leg(112, 148); leg(238, 142); leg(176, 136);
    // the lid, its underside lit from below
    g.fillStyle = ramp(g, 120, 110, 210, 20, [0, .98], [.35, .55], [1, .14]); g.beginPath(); g.moveTo(104, 118); g.bezierCurveTo(118, 84, 124, 40, 128, 16);
    g.bezierCurveTo(168, 6, 196, 20, 214, 42); g.bezierCurveTo(230, 62, 262, 62, 274, 84); g.bezierCurveTo(280, 98, 268, 110, 258, 114); g.closePath(); g.fill();
    g.strokeStyle = grey(.02); g.lineWidth = 3; g.stroke(); line(g, grey(.85), 1, [129, 17], [170, 11], [206, 34]);
    line(g, grey(.03), 3.2, [214, 122], [206, 46]); line(g, grey(.8), .8, [212.6, 122], [204.6, 46]);
    // the case
    g.fillStyle = grey(1); g.beginPath(); g.moveTo(100, 122); g.lineTo(262, 117); g.lineTo(256, 126); g.lineTo(108, 130); g.closePath(); g.fill();
    for (let i = 0; i < 16; i++) line(g, grey(.3), .8, [118 + i * 8, 128], [128 + i * 8.2, 119]);
    g.fillStyle = ramp(g, 0, 122, 0, 152, [0, .22], [.25, .05], [1, .02]); g.beginPath(); g.moveTo(84, 126); g.lineTo(104, 128);
    g.bezierCurveTo(160, 133, 220, 130, 270, 116); g.bezierCurveTo(280, 120, 278, 136, 268, 142); g.bezierCurveTo(220, 156, 150, 158, 100, 152); g.lineTo(84, 148);
    g.closePath(); g.fill(); g.strokeStyle = grey(.72); g.lineWidth = 1.3; g.beginPath(); g.moveTo(104, 128.6); g.bezierCurveTo(160, 133.6, 220, 130.6, 271, 116.6);
    g.stroke(); g.strokeStyle = grey(.34); g.lineWidth = 2.4; g.beginPath(); g.moveTo(118, 145); g.bezierCurveTo(170, 150, 226, 146, 266, 134); g.stroke();
    poly(g, grey(.95), [72, 138], [104, 141], [104, 145.5], [71, 142.5]);
    for (let i = 0; i < 9; i++) line(g, grey(.1), .9, [74.5 + i * 3.4, 138.3 + i * .3], [74.3 + i * 3.4, 142.7 + i * .3]);
    poly(g, grey(.04), [71, 142.5], [104, 145.5], [104, 152], [72, 149]); box(g, grey(.03), 30, 156, 42, 8); box(g, grey(.35), 30, 156, 42, 1.4);
    box(g, grey(.03), 34, 164, 4, 28); box(g, grey(.03), 64, 164, 4, 28);
    poly(g, grey(.88), [92, 112], [112, 110], [114, 126], [96, 127]); glow(g, 184, 118, 74, .58, .8); glow(g, 190, 112, 18, 1);
  },
  // along the belt into the tunnel
  scanner(g) {
    box(g, ramp(g, 0, 0, 0, H, [0, .42], [.5, .34], [.62, .26], [1, .10]), 0, 0, W, H);
    for (const x of [16, 250]) { box(g, ramp(g, x, 0, x + 34, 0, [0, .5], [.5, .26], [1, .12]), x, 0, 34, 128); }
    for (const [x, w] of [[54, 60], [136, 50], [204, 40]]) box(g, grey(1), x, 6, w, 4);
    glow(g, 150, 8, 120, .2, .3);
    poly(g, grey(.14), [66, 34], [88, 24], [238, 24], [234, 34]); box(g, ramp(g, 66, 0, 234, 0, [0, .56], [.5, .70], [1, .48]), 66, 34, 168, 118);
    box(g, grey(.95), 66, 34, 168, 1.6); poly(g, ramp(g, 234, 0, 262, 0, [0, .26], [1, .12]), [234, 34], [258, 27], [258, 138], [234, 152]);
    box(g, grey(.10), 76, 42, 40, 15); g.fillStyle = grey(.92); g.font = `700 10.5px ${SANS}`; g.textAlign = 'left'; g.fillText('X-RAY', 79, 53.4);
    for (const [x, v] of [[206, 1], [218, .2]]) {
      g.fillStyle = grey(.05); g.beginPath(); g.arc(x, 50, 5.4, 0, 7); g.fill(); g.fillStyle = grey(v); g.beginPath(); g.arc(x, 50, 3.6, 0, 7); g.fill();
    }
    g.fillStyle = grey(.02); g.beginPath(); g.roundRect(98, 64, 104, 66, 6); g.fill(); g.fillStyle = ramp(g, 0, 70, 0, 130, [0, .5], [1, 1]); g.beginPath(); g.roundRect(103, 69, 94, 61, 3); g.fill();
    // rubber strips, and something that holds them apart
    for (let i = 0; i < 10; i++) {
      const x = 103 + i * 9.5, t = i > 3 && i < 7 ? 1 : 0, lift = t * (i === 5 ? 30 : 20);
      poly(g, ramp(g, x, 0, x + 9, 0, [0, .17], [.5, .06], [1, .02]), [x, 69], [x + 8.9, 69], [x + 8.7 + t * (i - 4.6) * 3, 130 - lift], [x + .4 + t * (i - 5.4) * 3, 130 - lift]);
    }
    glow(g, 152, 122, 46, .8, .7);
    poly(g, ramp(g, 0, 128, 0, H, [0, .10], [1, .24]), [104, 130], [196, 130], [248, H], [44, H]);
    for (let y = 130, d = 2.2; y < H; y += d, d *= 1.13) { const k = (y - 130) / 76; line(g, grey(.62 - k * .2), .7 + k * 1.7, [104 - k * 60, y], [196 + k * 52, y]); }
    poly(g, grey(.72), [100, 130], [104, 130], [44, H], [30, H]); poly(g, grey(.6), [196, 130], [200, 130], [262, H], [248, H]);
    glow(g, 150, 140, 70, .36, .6); box(g, grey(.05), 262, 84, 30, 24); box(g, grey(.8), 265, 87, 24, 18); box(g, grey(.2), 271, 92, 12, 8);
    box(g, grey(.05), 274, 108, 5, 40); glow(g, 277, 96, 26, .25);
  },
  // the last one
  gate(g) {
    box(g, ramp(g, 0, 0, W, 0, [0, .10], [.55, .34], [1, .16]), 0, 0, W, H); box(g, ramp(g, 0, 156, 0, H, [0, .24], [1, .07]), 0, 158, W, 48);
    box(g, grey(.05), 0, 154, W, 5); for (const x of [18, 92, 272]) line(g, grey(.1, .8), 1, [x, 0], [x, 154]);
    box(g, grey(.04), 138, 8, 96, 32); box(g, grey(1), 141, 11, 90, 26); g.fillStyle = grey(.04); drawInfinity(g, 207, 24, 14); g.font = `700 16px ${SANS}`;
    g.textAlign = 'left'; g.fillText('Gate', 147, 29.8); glow(g, 186, 26, 84, .26, .6);
    box(g, grey(.03), 132, 50, 108, 108); box(g, ramp(g, 138, 0, 234, 0, [0, .10], [.5, .06], [1, .10]), 138, 56, 96, 102);
    // one leaf stands open: the passage behind it, leaning a little to the left
    poly(g, ramp(g, 0, 56, 0, 158, [0, .55], [.5, .85], [1, .62]), [140, 57], [186, 57], [186, 158], [140, 158]);
    poly(g, grey(.20), [140, 57], [186, 57], [170, 86], [150, 86]); poly(g, grey(.95), [158, 57], [167, 57], [162, 86], [158, 86]);
    poly(g, ramp(g, 0, 128, 0, 158, [0, .6], [1, .2]), [150, 124], [170, 124], [186, 158], [140, 158]); poly(g, grey(.30), [140, 57], [150, 86], [150, 124], [140, 158]);
    poly(g, grey(.42), [186, 57], [170, 86], [170, 124], [186, 158]); box(g, grey(.02), 150, 86, 20, 38); glow(g, 160, 104, 34, .5, 1.2);
    for (const s of [0, 1, 2]) {
      line(g, grey(.1, .7), .9, [141 + s * 3.2, 60 + s * 8], [141 + s * 3.2, 152 - s * 9]); line(g, grey(.1, .7), .9, [184 - s * 5, 62 + s * 8], [184 - s * 5, 150 - s * 9]);
    }
    poly(g, ramp(g, 188, 0, 234, 0, [0, .55], [1, .32]), [188, 57], [234, 57], [234, 158], [188, 158]); box(g, grey(.10), 197, 70, 15, 34);
    box(g, grey(.5), 199, 72, 11, 30); box(g, grey(.85), 190, 112, 4, 13); box(g, grey(.12), 188, 104, 46, 3);
    poly(g, grey(.9, .5), [140, 158], [186, 158], [176, H], [84, H]);
    // the desk nobody is behind
    poly(g, ramp(g, 20, 0, 108, 0, [0, .16], [.6, .30], [1, .10]), [18, 112], [104, 112], [102, 176], [22, 176]); box(g, grey(.74), 12, 107, 98, 5.5);
    box(g, grey(.03), 38, 84, 38, 24); box(g, grey(.92), 41, 87, 32, 17); glow(g, 57, 96, 40, .32);
    for (let i = 0; i < 4; i++) box(g, grey(.3), 44, 89.5 + i * 3.6, [20, 14, 24, 10][i], 1.5);
    box(g, grey(.95), 84, 99, 12, 8.5);
    for (const x of [124, 254]) {
      box(g, grey(.06), x - 1.8, 116, 4, 62); box(g, grey(.6), x - 1.2, 116, 1, 62); g.fillStyle = grey(.05); g.beginPath(); g.ellipse(x, 179, 10, 3, 0, 0, 7); g.fill();
      g.fillStyle = grey(.5); g.beginPath(); g.arc(x, 115, 3.4, 0, 7); g.fill();
    }
  },
  // four seats, one of them taken
  seat(g, depth = 0) {
    box(g, ramp(g, 0, 0, 0, 130, [0, .06], [1, .17]), 0, 0, W, 130); const r = rng(21);
    for (let i = 0; i < 60; i++) { g.fillStyle = grey(r.range(.35, .9)); g.beginPath(); g.arc(r() * W, 64 + r() * 46, r.range(.5, 2), 0, 7); g.fill(); }
    for (let x = -6; x < W; x += 62) box(g, grey(.34), x, 0, 5, 130);
    box(g, grey(.30), 0, 126, W, 6); box(g, grey(.95), 0, 4, W, 3.4); glow(g, 150, 4, 190, .24, .3);
    box(g, ramp(g, 0, 130, 0, H, [0, .44], [1, .24]), 0, 132, W, 74); g.fillStyle = grey(0, .45); g.beginPath(); g.ellipse(150, 192, 142, 8, 0, 0, 7); g.fill();
    for (let i = 0; i < 4; i++) {
      const x = 18 + i * 67; g.fillStyle = ramp(g, 0, 70, 0, 128, [0, .24], [.2, .10], [1, .04]); g.beginPath(); g.roundRect(x, 72, 60, 58, 7); g.fill();
      g.strokeStyle = grey(.5); g.lineWidth = 1.2; g.beginPath(); g.roundRect(x, 72, 60, 58, 7); g.stroke();
      g.fillStyle = ramp(g, 0, 128, 0, 148, [0, .36], [.5, .12], [1, .03]); g.beginPath(); g.roundRect(x - 2, 128, 64, 18, 7); g.fill();
      box(g, grey(.62), x - 6, 118, 5, 26);
    }
    box(g, grey(.62), 288, 118, 5, 26); box(g, grey(.5), 10, 147, 280, 5);
    for (const x of [52, 244]) { box(g, grey(.5), x, 152, 7, 36); box(g, grey(.5), x - 14, 186, 36, 4); }
    // somebody, behind a newspaper
    const x = 182;
    poly(g, ramp(g, 0, 128, 0, 196, [0, .58], [1, .34]), [x - 26, 126], [x + 24, 126], [x + 30, 140], [x + 27, 192], [x + 12, 192], [x + 8, 150], [x - 4, 152], [x - 8, 192], [x - 24, 192], [x - 30, 142]);
    line(g, grey(.03), 1.4, [x + 1, 130], [x + 2, 150]);
    for (const s of [-20, 18]) { g.fillStyle = grey(.03); g.beginPath(); g.ellipse(x + s, 194, 12, 4.4, 0, 0, 7); g.fill(); box(g, grey(.5), x + s - 7, 191, 8, 1); }
    poly(g, grey(.16), [x - 38, 112], [x - 24, 92], [x - 14, 126]); poly(g, grey(.16), [x + 38, 112], [x + 24, 92], [x + 14, 126]); g.fillStyle = grey(.02);
    g.beginPath(); g.ellipse(x, 66, 12.5, 15, 0, Math.PI, 0); g.fill(); g.strokeStyle = grey(.5); g.lineWidth = 1.4; g.beginPath();
    g.ellipse(x, 66, 12.5, 15, 0, Math.PI * 1.15, Math.PI * 1.7); g.stroke();
    poly(g, grey(.95), [x - 44, 64], [x, 68], [x, 130], [x - 42, 124]); poly(g, grey(.80), [x, 68], [x + 44, 63], [x + 42, 123], [x, 130]);
    line(g, grey(.4), 1, [x, 68], [x, 130]);
    for (const [a, b] of [[x - 43, 100], [x + 42, 99]]) { g.fillStyle = grey(.74); g.beginPath(); g.ellipse(a, b, 4.2, 7, 0, 0, 7); g.fill(); }
    box(g, grey(.10), x - 38, 72, 32, 5.5); for (let i = 0; i < 8; i++) { box(g, grey(.55), x - 38, 82 + i * 5, 14, 1.8); box(g, grey(.50), x + 6, 76 + i * 6, 32, 1.8); }
    // … which has a picture of it on the front page
    if (depth < 1) {
      const c = canvas(96, 66), k = c.getContext('2d'); k.scale(96 / W, 66 / H); SCENES.seat(k, depth + 1); g.drawImage(c, x - 21, 81, 18, 24);
    } else box(g, grey(.15), x - 21, 81, 18, 24);
  },
};

const plates = new Map();                                                     // eight of them, 400 KB each: developing one takes longer than a frame
/** The developed picture: how much ink each spot wants, 0..1. */
function develop(name, ...how) {
  const key = name + how; if (plates.has(key)) return plates.get(key); const w = W * K, h = Math.round(H * K), c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.scale(K, K); SCENES[name](g, ...how);
  const p = g.getImageData(0, 0, w, h).data, n = w * h, v = new Float32Array(n), lamp = new Float32Array(n), r = rng(name.length * 77 + 5); c.width = 1;
  for (let i = 0; i < n; i++) { v[i] = p[i * 4] / 255; lamp[i] = Math.max(0, v[i] - .80) * 2; } const wideGlow = blur(lamp.slice(), w, h, 9 * K); blur(lamp, w, h, 2.4 * K);
  for (let i = 0; i < n; i++) v[i] += lamp[i] * .5 + wideGlow[i] * .85; blur(v, w, h, .55 * K); const soft = blur(v.slice(), w, h, 2.6 * K);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const e = ((x / w - .5) ** 2 + (y / h - .5) ** 2) * .46, q = Math.max(0, Math.min(1, v[i] + (v[i] - soft[i]) * .75 - e + (r() + r() - 1) * .055));
    const t = q * q * (3 - 2 * q) * .4 + q * .6; v[i] = 1 - (.04 + .935 * Math.min(1, t * 1.04) ** .66);
  }
  const plate = { w, h, v }; plates.set(key, plate); return plate;
}
// How much of a cell each value of the spot function covers, so that half the ink is half the paper.
let cover;
const spots = () => {
  if (cover) return cover; const N = 96, all = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) all.push((Math.cos(i / N * 6.28319) + Math.cos(j / N * 6.28319)) / 4 + .5);
  all.sort((a, b) => a - b); cover = new Float32Array(1025); let k = 0;
  for (let i = 0; i <= 1024; i++) { while (k < all.length && all[k] < i / 1024) k++; cover[i] = k / all.length; }
  return cover;
};
/** Print a picture into a rectangle: a screen of dots at 45 degrees, `pitch` points apart. g's transform may scale and move, not turn. */
export function picture(g, name, x, y, w, h, { pitch = 3.4, ink = [25, 24, 21] } = {}) {
  const t = g.getTransform(), X = Math.round(t.a * x + t.e), Y = Math.round(t.d * y + t.f), pw = Math.round(t.a * w), ph = Math.round(t.d * h);
  const src = develop(SCENES[name] ? name : 'hall'), f = spots(), c = canvas(pw, ph), k = c.getContext('2d'), im = k.createImageData(pw, ph), d = im.data;
  // at 45 degrees the two waves of the screen depend only on i + j and i - j: two tables instead of two cosines for every pixel
  const step = Math.SQRT1_2 / (pitch * t.a) * 6.28319, sum = new Float32Array(pw + ph + 1), dif = new Float32Array(pw + ph + 1), sharp = Math.max(1.6, pitch * t.a * .62);
  for (let i = 0; i <= pw + ph; i++) { sum[i] = Math.cos(i * step) / 4; dif[i] = Math.cos((i - ph) * step) / 4; }
  const s = Math.max(pw / src.w, ph / src.h), ox = (src.w - pw / s) / 2, oy = (src.h - ph / s) / 2;                                                   // fill the frame, cut what hangs over
  for (let j = 0, o = 0; j < ph; j++) {
    const v = Math.min(src.h - 1.001, oy + j / s), v0 = v | 0, fv = v - v0;
    for (let i = 0; i < pw; i++, o += 4) {
      const u = Math.min(src.w - 1.001, ox + i / s), u0 = u | 0, fu = u - u0, q = v0 * src.w + u0, V = src.v;
      const want = (V[q] * (1 - fu) + V[q + 1] * fu) * (1 - fv) + (V[q + src.w] * (1 - fu) + V[q + src.w + 1] * fu) * fv;
      const a = (f[(sum[i + j] + dif[i - j + ph] + .5) * 1024 | 0] - 1 + want) * sharp + .5; d[o] = ink[0]; d[o + 1] = ink[1]; d[o + 2] = ink[2];
      d[o + 3] = a <= 0 ? 0 : a >= 1 ? 255 : a * 255;
    }
  }
  k.putImageData(im, 0, 0); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, X, Y); g.restore(); c.width = 1;
}
/** The same pictures on glossy paper, where the dots are too fine to see: two inks, one for the shadows and one for the light. */
export function photograph(g, name, x, y, w, h, { dark = [14, 20, 44], light = [255, 243, 222], how = [] } = {}) {
  const src = develop(name, ...how), c = canvas(src.w, src.h), k = c.getContext('2d'), im = k.createImageData(src.w, src.h), d = im.data;
  for (let i = 0, o = 0; i < src.v.length; i++, o += 4) {
    const a = src.v[i] ** 1.25; for (let j = 0; j < 3; j++) d[o + j] = light[j] + (dark[j] - light[j]) * a; d[o + 3] = 255;
  }
  k.putImageData(im, 0, 0); const s = Math.max(w / src.w, h / src.h), sw = w / s, sh = h / s; g.save(); g.imageSmoothingQuality = 'high';
  g.drawImage(c, (src.w - sw) / 2, (src.h - sh) / 2, sw, sh, x, y, w, h); g.restore(); c.width = 1;
}
export const PICTURES = Object.keys(SCENES);
/** What takes longest when something to read is picked up, done on the title screen instead: every picture, and how worn the ink is. rest() lets a frame through. */
export async function darkroom(rest) { spots(); for (const how of [...PICTURES.map(n => [n]), ['hall', 17], ['hall', 6.4]]) { develop(...how); await rest(); } for (const [cover, seed] of [[1.17, 11], [1, 11], [1.02, 11]]) { wearTile(cover, seed); await rest(); } }
/** For the test page: the scene before it was sent to the press. */
export const scene = (g, name) => SCENES[name](g);
