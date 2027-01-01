// Security. The building (pipeline/modules/security.py) contributes everything that stands still, which is nearly everything.
// This is the rest: belts that crawl and stop, what the monitors show, arches that notice somebody, trays that are never quite
// where they were, and crystal 3, which has got stuck inside the middle scanner in a tray that belongs to nobody.
//
// Places come from anchors of the module (three.js axes, metres, relative to the cell): `belt`, `arch` and `monitor` with the lane
// n = 0..2 (z = 4.4, 0, -4.4), `tray`, `console`, `globe`, `crystal` and `crystal_out`. Belts carry towards +x.
//
// Drawn with three calls: one mesh of small luminous or dark sheets (`Sheets`: pictures, light lines, glow behind the lead strips,
// wear on the belts, shadows under trays, snow), one mesh of trays with their contents, and the tray that carries the crystal.
import * as THREE from 'three';
import { CELL, CELL_GLSL } from '../../render/surface.js';
import { LAYER } from '../../render/pipeline.js';
import { DynamicProp } from '../dynamic.js';
import { hash01 } from '../../core/rng.js';
import { MONO, SANS } from '../../core/fonts.js';

const TAU = Math.PI * 2, LOOP = 6.64;             // metres of rubber round one scanner
const MOUTH = 1.09;                               // the lead strips hang here, at both ends of a tunnel
const AWAY = 21, GONE = 3.5;                      // metres and seconds after which the player counts as having left
const SEE = 48;                                   // metres up to which trays are worth drawing
const PERSONS = 2;                                // that an arch counts whenever one walks through
/** How the tray gets out once somebody runs the belt: seconds, place along the way (0 in the tunnel, 1 on the rollers). It is caught
 *  in time like the thing it carries, and its two jumps are where its end walls would otherwise cut through the lead strips. */
const WAY = [[0, 0], [.42, 0], [.95, .139], [1.32, .139], [1.38, .118], [1.62, .118], [1.655, .190], [2.25, .380], [2.60, .380], [2.635, .500], [3.20, .730], [3.26, .712], [3.45, .712], [4.40, 1]], RUN = 4.4;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, damp = (x, to, k, dt) => to + (x - to) * Math.exp(-k * dt);
const way = t => { let i = 0; while (i < WAY.length - 2 && t > WAY[i + 1][0]) i++; const [t0, a] = WAY[i], [t1, b] = WAY[i + 1]; return a + (b - a) * smooth(t0, t1, t); };

// ------------------------------------------------------------------ pictures: one sheet of 2048 x 1024, painted once
const SHEET = [2048, 1024], PICTURES = {
  case: [0, 0, 512, 320], nest: [512, 0, 512, 320], closed: [1024, 0, 512, 320], house: [1536, 0, 384, 384], digits: [1024, 896, 512, 64],
  stop: [0, 320, 512, 320], run: [512, 320, 512, 320], out: [1024, 320, 512, 320], next: [0, 640, 512, 320], auto: [512, 640, 512, 320], walk: [1024, 640, 512, 128], thanks: [1024, 768, 512, 128], pass: [1536, 384, 480, 200], label: [1536, 600, 256, 128],
}, NAMES = Object.keys(PICTURES), PIC = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const HOUSE = [84, 43, 56];                       // left, top and size of the house in the picture of the case, which is 232 x 145 units
/** Dual-energy X-rays: light passes through, so everything multiplies. Organic matter comes out orange, light metal green, steel
 *  blue and thick metal nearly black. */
const TISSUE = { org: [.10, .52, 1.55], mix: [1.05, .35, 1.0], steel: [1.75, 1.05, .35], dense: [2.6, 2.3, 1.7] };
const through = (m, t) => `rgb(${TISSUE[m].map(k => Math.round(255 * Math.exp(-k * t * .92))).join()})`;
class Xray {
  constructor(g) { this.g = g; g.globalCompositeOperation = 'multiply'; g.lineJoin = g.lineCap = 'round'; }
  fill(m, t, path, rule = 'nonzero') { const g = this.g; g.fillStyle = through(m, t); g.beginPath(); path(g); g.fill(rule); return this; }
  line(m, t, w, path, dash = []) { const g = this.g; g.strokeStyle = through(m, t); g.lineWidth = w; g.setLineDash(dash); g.beginPath(); path(g); g.stroke(); g.setLineDash([]); return this; }
}
const box = (x0, y0, x1, y1, r = 0, deg = 0) => g => { const a = deg * Math.PI / 180, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, c = Math.cos(a), s = Math.sin(a), w = (x1 - x0) / 2, h = (y1 - y0) / 2, p = (u, v) => [cx + u * c - v * s, cy + u * s + v * c]; g.moveTo(...p(0, -h)); for (const [u, v, k, l] of [[w, -h, w, h], [w, h, -w, h], [-w, h, -w, -h], [-w, -h, w, -h]]) g.arcTo(...p(u, v), ...p(k, l), Math.max(r, .01)); g.closePath(); };
const disc = (x, y, r) => g => { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }, poly = (...p) => g => { g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); };
const gable = (x, y, s) => g => { [[14, 92], [14, 47], [6, 47], [50, 8], [94, 47], [86, 47], [86, 92]].forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](x + a * s / 100, y + b * s / 100)); g.closePath(); };

/** An ordinary suitcase, packed with care round something that is not in it. */
function paintCase(g) {
  const x = new Xray(g), h = (...n) => hash01(...n, 314);
  x.fill('org', .15, box(24, 22, 204, 126, 13)).line('org', .46, 2.4, box(25.2, 23.2, 202.8, 124.8, 12)).line('steel', .34, .7, box(26.4, 24.4, 201.6, 123.6, 11)).line('mix', .55, 1.3, box(29, 27, 199, 121, 10), [.8, .8]);
  for (const y of [50, 98]) x.fill('steel', .36, box(18, y - 1.7, 206, y + 1.7)).fill('steel', .28, box(18, y - 1.7, 206, y - .9)).fill('steel', .28, box(18, y + .9, 206, y + 1.7)).fill('steel', .5, box(13, y - 1.2, 29, y + 1.2));
  x.fill('org', .5, box(12, 44, 20, 104, 3)); for (const y of [34, 114]) x.fill('org', .8, disc(207, y, 7)).fill('dense', .28, disc(207, y, 7)).fill('steel', .8, disc(207, y, 2));
  // clothes: they leave out the shape of a house
  g.save(); g.beginPath(); g.rect(0, 0, 232, 145); gable(...HOUSE)(g); g.clip('evenodd');
  for (let k = 0; k < 5; k++) x.line('org', .13 + .05 * h(k), 2.6, gable(HOUSE[0] - 2.6 * k - 1.5, HOUSE[1] - 2.9 * k - 1.5, HOUSE[2] + 5.2 * k + 3));
  for (const [x0, y0, x1, y1, a, t] of [[33, 30, 92, 68, 2, .30], [40, 34, 84, 62, -3, .20], [128, 30, 160, 70, 4, .24], [33, 78, 90, 121, -2, .28], [130, 80, 196, 121, 3, .22], [92, 103, 150, 121, -1, .26], [90, 28, 136, 42, 1, .22]]) {
    x.fill('org', t, box(x0, y0, x1, y1, 7, a)); for (let i = 1; i < 5; i++) { const y = y0 + (y1 - y0) * i / 5, b = (h(i, x0) - .5) * 9, c = (h(i, y0) - .5) * 9; x.line('org', .06 + .08 * h(i, x1), 1 + 1.6 * h(x0, i), q => { q.moveTo(x0 + 3, y); q.bezierCurveTo(x0 + (x1 - x0) * .3, y + b, x0 + (x1 - x0) * .65, y + c, x1 - 3, y + b * .3); }); }
  }
  g.restore();
  // a pair of shoes, sole to sole
  for (const [sx, sy, m] of [[58, 90, 1], [61, 110, -1]]) { const S = [-26, -6, -14, -7.5, 0, -6, 14, -8, 25, -5, 28, 1, 24, 6, 8, 7.5, -8, 5, -22, 6.5, -28, 1], p = k => q => { for (let i = 0; i < S.length; i += 2) q[i ? 'lineTo' : 'moveTo'](sx + S[i] * k, sy + S[i + 1] * m * (k < 1 ? .72 : 1)); q.closePath(); }; x.fill('org', .62, p(1)).line('org', .5, 1.8, p(.97)).fill('org', .16, p(.86)).line('steel', .75, 2.2, poly(sx - 16, sy, sx + 2, sy + .8 * m)); for (let k = 0; k < 5; k++) for (const e of [-2.4, 2.4]) x.fill('steel', .9, disc(sx + 4 + k * 3.4, sy + e, .75)); }
  // sponge bag: shampoo, tube, toothbrush, razor, tweezers
  x.fill('org', .18, box(152, 33, 197, 74, 6)).line('org', .4, 1, box(152.5, 33.5, 196.5, 73.5, 5.6)); for (const [a, b, c, d, t] of [[157, 39, 168, 69, .85], [171, 40, 179, 66, .65]]) { const w = c - a; for (let i = 0; i < 7; i++) { const u = (i + .5) / 7 * 2 - 1; x.fill('org', t * Math.sqrt(1 - u * u * .92), box(a + w * i / 7, b, a + w * (i + 1) / 7, d, .4)); } }
  x.fill('org', .5, box(159.5, 35.5, 165.5, 39, .8)).fill('mix', .6, box(172, 66, 178, 70, .6)).line('org', .7, 2, poly(183, 40, 184, 66)).fill('steel', .9, box(181, 40, 186.4, 41.7)).line('org', .8, 2.4, poly(190, 38, 188.5, 68)).line('org', .5, 3.2, poly(191.5, 38, 191, 47)).line('steel', 1, .9, poly(176, 72, 193.5, 70.4, 176, 70.6));
  // a travelling alarm clock at 3:14
  const [cx, cy] = [171, 100]; x.fill('org', .42, disc(cx, cy, 14)).line('steel', .75, 1.8, disc(cx, cy, 13)).fill('steel', .4, disc(cx, cy, 5)).fill('steel', .9, disc(cx, cy, 1.4)).fill('mix', .55, box(cx - 9, cy + 5, cx + 9, cy + 11, 1)); for (const [d, l, w] of [[7, 6.8, 1.6], [-6, 10.8, .9]]) x.line('dense', .6, w, poly(cx, cy, cx + l * Math.cos(d * Math.PI / 180), cy + l * Math.sin(d * Math.PI / 180))); for (let k = 0; k < 12; k++) x.fill('steel', .7, disc(cx + 11 * Math.cos(k * TAU / 12), cy + 11 * Math.sin(k * TAU / 12), .6));
  // book, umbrella, charger and lead, house keys
  x.fill('org', 1.0, box(36, 34, 66, 57, 1, 6)).line('org', .4, 1.1, box(36, 34, 66, 57, 1, 6)); for (let k = 0; k < 7; k++) x.line('org', .08, .5, poly(38, 37 + k * 2.6, 64.5, 39.6 + k * 2.6)); x.line('steel', .9, 1.7, poly(46, 117.5, 149, 119.5)); for (let k = 0; k < 4; k++) x.line('steel', .5, .6, poly(52, 115 + k * 1.6, 121, 115.7 + k * 1.8)); x.line('org', .8, 2.6, q => { q.moveTo(149, 119.5); q.bezierCurveTo(156, 120, 158, 114, 154, 111.5); });
  x.fill('org', .5, box(146, 78, 160, 89, 2, -8)).fill('steel', .85, box(149, 80, 157, 87, 1, -8)).fill('dense', .4, box(151, 81.5, 155, 85.5, .4, -8)).line('steel', .5, .9, q => { q.moveTo(160, 83); for (let i = 0; i < 40; i++) { const a = i * .35; q.lineTo(163 + a * .9 + 6 * Math.cos(a * .9) * (1 - a / 17), 80 + 5 * Math.sin(a * .9) * (1 - a / 17) - a * .4); } });
  x.line('steel', 1.05, 1.1, disc(75, 70, 4.2)); for (const [a, l] of [[100, 14], [128, 13], [66, 11]]) { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), ex = 75 + 4 * c, ey = 70 + 4 * s; x.line('dense', .55, 1.4, poly(ex, ey, ex + l * c, ey + l * s)).fill('dense', .5, disc(ex + 1.5 * c, ey + 1.5 * s, 2.5)).line('dense', .4, 1.1, poly(ex + l * c, ey + l * s, ex + l * c + 1.7 * s, ey + l * s - 1.7 * c)); }
}
/** Small, dense and perfect. The rooms are furnished, somebody has put a suitcase next to the door, and the upper right-hand window is not
 *  painted here: it is light. */
function paintHouse(g) {
  const x = new Xray(g), win = [[23, 53, 38, 66], [62, 53, 77, 66], [23, 74, 38, 86]];
  x.fill('steel', .92, q => { q.moveTo(14, 92); q.lineTo(14, 44); q.lineTo(50, 13); q.lineTo(86, 44); q.lineTo(86, 92); q.closePath(); for (const w of win) q.rect(w[0], w[1], w[2] - w[0], w[3] - w[1]); q.rect(45, 72, 11, 20); q.moveTo(54, 33); q.arc(50, 33, 4, 0, TAU, true); }, 'evenodd');
  x.fill('org', .35, q => { for (const w of win) q.rect(w[0], w[1], w[2] - w[0], w[3] - w[1]); }).fill('org', .95, box(45, 72, 56, 92)).line('steel', .6, .8, box(47, 74.5, 54, 81)).line('steel', .6, .8, box(47, 83.5, 54, 90)).fill('dense', 1, disc(54, 82.6, .9));
  x.fill('dense', .95, q => { poly(6, 47, 50, 8, 94, 47, 87.5, 47, 50, 14, 12.5, 47)(q); q.closePath(); }).fill('dense', .75, box(13.6, 46, 17.4, 92)).fill('dense', .75, box(82.6, 46, 86.4, 92)).fill('dense', .75, box(14, 90, 86, 92.6)).fill('dense', .6, box(17, 68.6, 83, 70.8)).fill('steel', .5, box(17, 45.6, 83, 47)).fill('dense', .9, box(67, 10, 75, 30)).fill('dense', .7, box(65.6, 8.6, 76.4, 11.4));
  for (let k = 1; k < 9; k++) { const u = k / 9; x.line('steel', .35, .55, poly(50 - 43 * u, 9 + 38 * u, 50 - 37 * u + 1, 14 + 32 * u)).line('steel', .35, .55, poly(50 + 43 * u, 9 + 38 * u, 50 + 37 * u - 1, 14 + 32 * u)); }
  for (const w of win) x.line('steel', .75, 1.2, box(...w)).line('steel', .7, .8, poly((w[0] + w[2]) / 2, w[1], (w[0] + w[2]) / 2, w[3])).line('steel', .7, .8, poly(w[0], (w[1] + w[3]) / 2, w[2], (w[1] + w[3]) / 2)).fill('steel', .5, box(w[0] - 1.6, w[3], w[2] + 1.6, w[3] + 1.8));
  // stairs, a bed that has been made, a table with two chairs, the suitcase
  x.line('mix', .7, 1.1, q => { q.moveTo(59, 90); for (let k = 0; k < 7; k++) { q.lineTo(59 + k * 2.6, 90 - (k + 1) * 3); q.lineTo(59 + (k + 1) * 2.6, 90 - (k + 1) * 3); } }).fill('org', .6, box(40, 62.5, 58, 66, 1)).fill('org', .5, box(40.5, 60, 46, 63, 1)).fill('steel', .8, box(39, 58, 40.2, 68.6)).fill('steel', .8, box(57.6, 62, 58.6, 68.6));
  x.fill('steel', .7, box(20, 81, 34, 82.2)).fill('steel', .7, box(21, 82, 22, 90)).fill('steel', .7, box(32, 82, 33, 90)).fill('org', .5, box(36, 78, 37, 90)).fill('org', .5, box(36, 84, 41, 85)).fill('org', .5, box(40, 85, 41, 90)); x.fill('dense', .9, box(75.5, 84.4, 81.5, 90, .7)).line('steel', 1, .7, box(77, 82.6, 80, 85, .4));
}
/** A suitcase that holds a suitcase that holds a suitcase. */
function paintNest(g) {
  const x = new Xray(g); let k = 1, cx = 114, cy = 74, a = 0; for (let i = 0; i < 6; i++) {
    const w = 88 * k, h = 50 * k, r = 12 * k, c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), at = (u, v) => [cx + (u * c - v * s) * k, cy + (u * s + v * c) * k], b = (x0, y0, x1, y1, q = 0) => { const [px, py] = at((x0 + x1) / 2, (y0 + y1) / 2), hw = (x1 - x0) / 2 * k, hh = (y1 - y0) / 2 * k; return box(px - hw, py - hh, px + hw, py + hh, q * k, a); };
    x.fill('org', .13 + .02 * i, box(cx - w, cy - h, cx + w, cy + h, r, a)).line('org', .5, 2.4 * k, box(cx - w + k, cy - h + k, cx + w - k, cy + h - k, r, a)).line('steel', .4, .8 * k + .15, box(cx - w + 3 * k, cy - h + 3 * k, cx + w - 3 * k, cy + h - 3 * k, r * .9, a)).line('mix', .5, 1.2 * k, box(cx - w + 6 * k, cy - h + 6 * k, cx + w - 6 * k, cy + h - 6 * k, r * .7, a), [.9 * k, .9 * k]);
    for (const y of [-24, 24]) x.fill('steel', .42, b(-94, y - 1.7, 92, y + 1.7)); x.fill('org', .55, b(-101, -29, -93, 29, 3)); for (const y of [-40, 40]) x.fill('org', .8, disc(...at(93, y), 7 * k)).fill('steel', .8, disc(...at(93, y), 2.2 * k)); if (i < 5) for (const [u, v] of [[-70, -34], [66, 36], [-66, 34]]) x.line('org', .12, 3 * k, b(u - 14, v - 8, u + 14, v + 8, 4));
    [cx, cy] = at(4, 1); a += [4, -7, 6, -5, 8, 0][i]; k *= .60;
  }
}
/** Bars above and below every picture, as the makers of the scanner wanted them. */
function paintBars(g, bag, lane, key) {
  g.globalCompositeOperation = 'source-over'; g.textBaseline = 'middle'; const text = (s, x, y, size, css, align = 'left', w = 400) => { g.font = `${w} ${size}px ${MONO}`; g.textAlign = align; g.fillStyle = css; g.fillText(s, x, y); };
  g.fillStyle = 'rgb(28,34,40)'; g.fillRect(0, 0, 232, 9); g.fillRect(0, 135, 232, 10); text('CX·64', 4, 4.8, 5.2, 'rgb(210,220,225)', 'left', 700); text(`${bag}   LANE ${lane}`, 116, 4.8, 5, 'rgb(210,220,225)', 'center'); text('03:14', 228, 4.8, 5.2, 'rgb(255,196,60)', 'right', 700);
  ['B/W', 'NEG', 'HI', 'LO', 'O2', 'EDGE', 'ZOOM'].forEach((s, i) => { const x = 4 + i * 32; g.fillStyle = i === key ? 'rgb(190,140,30)' : 'rgb(62,74,84)'; g.beginPath(); box(x, 136.6, x + 29, 143.4, 1)(g); g.fill(); text(s, x + 14.5, 140.2, 4.4, i === key ? '#141414' : 'rgb(225,230,232)', 'center', 700); });
}
/** The second monitor: a side view and the few things the machine knows for certain. 512 x 320. */
function paintStatus(g, title, rows, line, css, inset) {
  g.globalCompositeOperation = 'source-over'; g.textBaseline = 'middle'; const text = (s, x, y, size, c, align = 'left', w = 400) => { g.font = `${w} ${size}px ${MONO}`; g.textAlign = align; g.fillStyle = c; g.fillText(s, x, y); };
  g.fillStyle = 'rgb(14,18,22)'; g.fillRect(0, 0, 512, 320); g.fillStyle = 'rgb(34,42,50)'; g.fillRect(0, 0, 512, 36); text(title, 14, 19, 18, 'rgb(200,210,216)', 'left', 700); text('03:14', 498, 19, 18, 'rgb(255,196,60)', 'right', 700); g.fillStyle = 'rgb(225,232,232)'; g.fillRect(14, 50, 268, 168); inset?.(14, 50, 268, 168); g.strokeStyle = 'rgb(70,84,94)'; g.lineWidth = 2; g.strokeRect(14, 50, 268, 168);
  rows.forEach(([a, b, c], i) => { const y = 66 + i * 35; text(a, 300, y, 18, 'rgb(178,192,202)', 'left', 700); text(b, 498, y, 19, c || 'rgb(205,214,220)', 'right', 700); g.fillStyle = 'rgb(38,46,53)'; g.fillRect(300, y + 16, 198, 1.5); }); g.fillStyle = 'rgb(30,38,45)'; g.fillRect(14, 262, 484, 44); text(line, 256, 285, 20, css, 'center', 700); for (let i = 0; i < 12; i++) { g.fillStyle = i < 5 ? 'rgb(70,150,96)' : 'rgb(38,46,53)'; g.fillRect(14 + i * 22.6, 232, 19, 14); }
}
/** Paints everything into a canvas. Returns the canvas and where the counter's digits go in an arch's display. */
function paintSheet() {
  const c = document.createElement('canvas'); [c.width, c.height] = SHEET; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, ...SHEET);
  const into = (n, units, fn, css = null) => { const [x, y, w, h] = PICTURES[n]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.globalCompositeOperation = 'source-over'; if (css) { g.fillStyle = css; g.fillRect(0, 0, w, h); } g.scale(w / units, w / units); fn(g); g.restore(); };
  const paper = 'rgb(248,251,249)', amber = 'rgb(255,196,60)', red = 'rgb(255,96,66)', green = 'rgb(120,230,150)';
  into('case', 232, g => paintCase(g), paper); into('nest', 232, g => paintNest(g), paper); into('house', 100, g => paintHouse(g), '#fff');
  const small = (house, bag) => (x, y, w, h) => { const [a, b, cw, ch] = PICTURES.case, m = 22, s = [a + m, b + m, cw - 2 * m, ch - 2 * m]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.filter = 'grayscale(1) contrast(1.15)'; if (bag) g.drawImage(c, ...s, x, y, w, h); if (house) { const k = cw / 232, u = w / s[2], v = h / s[3], [hx, hy, hs] = HOUSE.map(n => n * k); g.globalCompositeOperation = 'multiply'; g.drawImage(c, ...PICTURES.house, x + (hx - m) * u, y + (hy - m) * v, hs * u, hs * v); } g.restore(); };
  into('stop', 512, g => paintStatus(g, 'SIDE VIEW', [['BELT', 'STOP', red], ['BEAM', 'ON', amber], ['BAGS', '1'], ['OWNER', '—'], ['OPER.', 'AWAY']], 'PLEASE LOOK AGAIN', green, small(true, true)));
  into('run', 512, g => paintStatus(g, 'SIDE VIEW', [['BELT', 'RUN', green], ['BEAM', 'ON', amber], ['BAGS', '1'], ['OWNER', '—'], ['OPER.', 'YOU']], 'STAND CLEAR OF THE BELT', amber, small(true, false)));
  into('out', 512, g => paintStatus(g, 'SIDE VIEW', [['BELT', 'STOP', red], ['BEAM', 'ON', amber], ['BAGS', '0'], ['OWNER', 'YOU'], ['OPER.', 'AWAY']], 'PLEASE TAKE ALL ITEMS', green, small(true, false)));
  into('next', 512, g => paintStatus(g, 'SIDE VIEW', [['BELT', 'STOP', red], ['BEAM', 'ON', amber], ['BAGS', '1'], ['OWNER', '—'], ['OPER.', 'AWAY']], 'ONE ITEM IS MISSING', red, small(false, true)));
  into('auto', 512, g => paintStatus(g, 'SIDE VIEW', [['BELT', 'AUTO', green], ['BEAM', 'ON', amber], ['BAGS', '6'], ['OWNER', '1'], ['OPER.', 'AWAY']], 'PLEASE OPEN ALL BAGS', amber, (x, y, w, h) => { const [a, b, cw, ch] = PICTURES.nest; g.save(); g.filter = 'grayscale(1) contrast(1.15)'; g.drawImage(c, a + 22, b + 22, cw - 44, ch - 44, x, y, w, h); g.restore(); }));
  into('case', 232, g => paintBars(g, 'BAG 000 314', 2, 3)); into('nest', 232, g => paintBars(g, 'BAG 000 006', 3, 6));
  into('closed', 512, g => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgb(120,130,138)'; g.font = `500 22px ${SANS}`; g.fillText('Lane 1', 256, 104); g.font = `700 46px ${SANS}`; g.fillStyle = 'rgb(176,186,192)'; g.fillText('Closed', 256, 150); g.font = `500 22px ${SANS}`; g.fillStyle = 'rgb(120,130,138)'; g.fillText('This lane opens at 03:14.', 256, 206); }, 'rgb(9,12,15)');
  // the arches' displays, as they are drawn on the static model, plus digits that can count
  const digits = [0, 0, 1, 1], lens = (g, first) => { g.fillStyle = 'rgb(70,235,120)'; g.beginPath(); poly(24, 82, 50, 38, 76, 82)(g); g.fill(); g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `700 29px ${MONO}`; const s = Math.min(1, 392 / g.measureText(first).width); g.save(); g.translate(106, 45); g.scale(s, 1); g.fillText(first, 0, 0); g.restore(); g.font = `400 24px ${MONO}`; g.fillStyle = 'rgb(230,160,50)'; g.fillText('TODAY 0 000 ', 106, 87); const a = g.measureText('0').width, x = 106 + g.measureText('TODAY 0 000 ').width; digits[0] = x / 512; digits[1] = 1 - 104 / 128; digits[2] = a / 512; digits[3] = 34 / 128; };
  into('walk', 512, g => lens(g, 'PLEASE WALK THROUGH'), 'rgb(6,9,8)'); into('thanks', 512, g => lens(g, 'THANK YOU'), 'rgb(6,9,8)'); into('digits', 512, g => { g.font = `400 45px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgb(230,160,50)'; for (let i = 0; i < 10; i++) { g.save(); g.translate(51.2 * (i + .5), 33); g.scale(1.05, 1); g.fillText(String(i), 0, 0); g.restore(); } }, 'rgb(6,9,8)');
  // things that have been lying on the rubber for a while
  into('pass', 480, g => { g.fillStyle = 'rgb(38,48,62)'; g.fillRect(0, 0, 480, 34); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.font = `700 19px ${SANS}`; g.fillText('Boarding pass', 14, 18); g.textAlign = 'right'; g.fillText('B31', 466, 18); g.textAlign = 'left'; g.fillStyle = 'rgb(40,44,50)'; [['Name', '', 14, 62], ['From', 'HERE', 14, 116], ['To', 'HOME', 130, 116], ['Boarding', '03:14', 246, 116], ['Seat', '14A', 246, 62]].forEach(([a, b, x, y]) => { g.font = `500 12px ${SANS}`; g.globalAlpha = .6; g.fillText(a, x, y - 8); g.globalAlpha = 1; g.font = `700 24px ${SANS}`; g.fillText(b, x, y + 14); }); g.fillRect(14, 74, 120, 1.5); for (let x = 14; x < 330; x += 3 + 4 * hash01(x, 5)) g.fillRect(x, 154, 1 + 2.4 * hash01(x, 6), 34); g.setLineDash([5, 5]); g.beginPath(); g.moveTo(356, 34); g.lineTo(356, 200); g.strokeStyle = 'rgb(140,140,140)'; g.stroke(); g.setLineDash([]); g.font = `700 40px ${SANS}`; g.fillText('14A', 376, 100); }, 'rgb(236,235,228)');
  into('label', 256, g => { g.fillStyle = 'rgb(20,20,22)'; for (let x = 16; x < 238; x += 3 + 4 * hash01(x, 8)) g.fillRect(x, 14, 1 + 2.6 * hash01(x, 9), 56); g.font = `700 20px ${MONO}`; g.textBaseline = 'middle'; g.fillText('TEST PIECE 314', 16, 88); g.font = `400 13px ${MONO}`; g.fillText('Do not remove. Do not open.', 16, 111); }, 'rgb(232,231,224)');
  return { canvas: c, digits };
}

// ------------------------------------------------------------------ sheets: everything flat that glows, darkens or changes
const KIND = { MONITOR: 0, LINE: 1, DISPLAY: 2, GLOW: 3, FAN: 4, BELT: 5, SHADOW: 6, SNOW: 7, LAMP: 8 };
const define = (o, prefix = '') => Object.entries(o).map(([k, v]) => `const int ${prefix}${k.toUpperCase()} = ${v};`).join(' ');
const VERT = /* glsl */`
in vec4 info; uniform vec4 uTray; out vec2 vUv; out vec3 vAt; flat out vec4 vInfo; flat out vec4 vOwn;                       // info: kind, which one, two numbers of its own
${CELL_GLSL}
void main() {
  vec3 p = position; int k = int(info.x + .5); if (k == ${KIND.SHADOW} && info.y > .5) p += vec3(uTray.x, 0., uTray.y);
  vec4 w = modelMatrix * vec4(p, 1.); if (k >= ${KIND.SNOW}) w.xyz += (vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x) * uv.x + vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y) * uv.y) * info.z;     // faces the eye
  vUv = uv; vAt = p; vInfo = info; vOwn = cellTexel(cellOf(modelMatrix[3].xz), 0); gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */`
precision highp float; precision highp int;
in vec2 vUv; in vec3 vAt; flat in vec4 vInfo; flat in vec4 vOwn; layout(location = 0) out vec4 o;                              // o.a is how much of what is behind disappears; the depth in the target's alpha stays as it is
uniform sampler2D uSheet; uniform vec4 uCell[${NAMES.length}]; uniform float uTime; uniform vec4 uTray;
uniform vec2 uShow[6];                                     // monitors: picture, brightness
uniform vec4 uScan; uniform vec4 uHouse; uniform vec2 uLit; uniform float uSlide;      // middle lane: shift of the case, refresh line, number of the picture, how badly it tears; where the house is; house, window; right-hand lane: shift
uniform vec4 uArch[3]; uniform vec4 uDigits; uniform float uStage; uniform float uCalm;  // arches: seconds since somebody passed, which way, count
uniform vec3 uBelt; uniform vec3 uLight; uniform vec4 uViolet; uniform vec3 uLamp[2];   // metres each belt has run; light at belt height; crystal: colour, place along the belt
${define(KIND)} ${define(PIC, 'P_')}
vec2 gx, gy;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1.)), f.x), f.y); }
vec3 ink(int c, vec2 p, vec2 k) { vec4 r = uCell[c]; vec3 t = textureGrad(uSheet, r.xy + clamp(p, .003, .997) * r.zw, gx * k * r.zw, gy * k * r.zw).rgb; return t * (t * (t * .3053 + .6822) + .0125); }
bool bar(float y) { return y < .069 || y > .938; }
const vec3 PAPER = vec3(.93, .955, .94), RED = vec3(1., .05, .03), GREEN = vec3(.09, 1., .28), GLOWING = vec3(1., .60, .20);

/** The suitcase is what the belt brings. The house does not come from there: whatever the picture does, it stays. */
vec3 scanner(vec2 p) {
  if (bar(p.y)) return ink(P_CASE, p, vec2(1.)); float fresh = step(p.x, uScan.y), n = uScan.z - 1. + fresh, band = floor(p.x * 30. + 4. * hash(vec2(n, 2.))), col = floor(p.x * 256.), tear = hash(vec2(band, n)) > .80 ? (hash(vec2(n, band + 9.)) - .5) * .13 * uScan.w : 0.;
  float x = p.x + tear - uScan.x; vec3 c = x > .004 && x < .996 ? ink(P_CASE, vec2(x, p.y), vec2(1.)) : PAPER;
  vec2 h = (p - uHouse.xy) / uHouse.zw; if (uLit.x > .001 && all(greaterThan(h, vec2(0.))) && all(lessThan(h, vec2(1.)))) { vec3 t = ink(P_HOUSE, h, 1. / uHouse.zw); c *= mix(vec3(1.), t, uLit.x);
    vec2 w = (h - vec2(.695, .405)) / vec2(.075, .065); if (abs(w.x) < 1. && abs(w.y) < 1.) { float someone = smoothstep(.34, .22, length((w - vec2(-.25, -.30)) * vec2(1.3, .62))) * step(.82, hash(vec2(floor(n * .5), 5.))); c = mix(c, GLOWING * 2.6 * smoothstep(.1, .5, t.g) * (1. - .85 * someone) * (.92 + .16 * hash(vec2(n, 1.))), uLit.y); } }
  c *= 1. - .30 * uScan.w * step(.982, hash(vec2(col, n + 3.))); c *= 1. + .07 * (hash(vec2(col, floor(p.y * 160.) + n * 7.)) - .5); float d = p.x - uScan.y; c = mix(c, vec3(.35, 1.15, 1.0), .8 * smoothstep(.0045, .0015, abs(d))); return c * (1. - .30 * uScan.w * step(0., d) * smoothstep(.07, 0., d));
}
vec3 nested(vec2 p) { if (bar(p.y)) return ink(P_NEST, p, vec2(1.)); float x = mod(p.x - uSlide + .9, 2.7) - .9, col = floor(p.x * 256.); vec3 c = x > .004 && x < .996 ? ink(P_NEST, vec2(x, p.y), vec2(1.)) : PAPER; return c * (1. + .05 * (hash(vec2(col, floor(p.y * 160.))) - .5)); }

void main() {
  gx = dFdx(vUv); gy = dFdy(vUv); int k = int(vInfo.x + .5), i = int(vInfo.y + .5); vec2 p = vUv; float lamps = vOwn.a; o = vec4(0.);
  if (k == MONITOR) {
    int pic = int(uShow[i].x + .5); vec3 c = pic == P_CASE ? scanner(p) : pic == P_NEST ? nested(p) : ink(pic, p, vec2(1.)); o = vec4(c * uShow[i].y * lamps + .010 * vOwn.rgb, 1.);
  } else if (k == LINE) {                                  // the light lines of an arch: six zones, one above the other
    float age = uArch[i].x, dir = uArch[i].y; if (age > 3.6) discard; float u = abs(vUv.x), core = smoothstep(.0058, .0044, u), z = vUv.y, zone = min(floor(z * 6.), 5.), env = smoothstep(0., mix(.05, .5, uCalm), age) * smoothstep(3.6, 2.7, age), front = age * 3.4, seen = mix(step(z, front), 1., uCalm);
    float hit = 0.; if (vInfo.z * dir < 0.) hit = zone == 3. ? 1. : 0.;                                             // it has found something: on the left, at the height of the heart
    else for (int q = 0; q < 5; q++) if (float(q) < uStage && zone == float((q * 2 + 1) % 6 + (q > 2 ? -1 : 0))) hit = 1.;   // and on the right one thing for every crystal
    vec3 c = mix(GREEN * 1.5, RED * 4.5, hit * seen) + GREEN * 7. * (1. - uCalm) * smoothstep(.15, 0., abs(z - front)); c *= smoothstep(.49, .465, abs(fract(z * 6.) - .5)); o = vec4(c * (core + .05 * exp(-u * u * 9000.) * (hit * 2. + .4)) * env * lamps, core * env);
  } else if (k == DISPLAY) {
    float n = uArch[i].z; if (n < 1.5) discard; vec3 c = ink(uArch[i].x < 2.8 ? P_THANKS : P_WALK, p, vec2(1.)); vec2 q = (p - uDigits.xy) / uDigits.zw; if (q.x > 0. && q.x < 3. && q.y > 0. && q.y < 1.) c = ink(P_DIGITS, vec2((mod(floor(n / pow(10., 2. - floor(q.x)) + .001), 10.) + fract(q.x)) / 10., q.y), vec2(.1 / uDigits.z, 1. / uDigits.w)); o = vec4(c * 2.4 * lamps, 1.);
  } else if (k == GLOW) {                                  // what is seen of the lit tunnel between the strips
    vec2 d = vec2(vAt.z - .03, (vAt.y - .90) * 1.25); float near = .5 + .5 * smoothstep(-.9, .9, uViolet.w * sign(vAt.x)); o = vec4(uViolet.rgb * (.13 + .75 / (1. + dot(d, d) * 60.)) * near, 0.);
  } else if (k == FAN) {                                   // and what gets out: one broad ray where the strips are worn, thin ones between the others
    float side = sign(vAt.x), x = abs(vAt.x), xc = uViolet.w * side, z = .03 + (vAt.z - .03) * (${MOUTH.toFixed(2)} - xc) / max(x - xc, .05), open = side > 0. ? smoothstep(.115, .085, abs(z - .07)) : 0., slits = smoothstep(.0085, .003, abs(fract((z + .31) / .0693) - .5) * .0693) * step(abs(z), .31), fall = .30 / (.09 + (x - xc) * (x - xc)), roll = x > 1.655 ? smoothstep(.0095, .003, abs(fract((x - 1.67) / .0577) - .5) * .0577) : 1.;
    o = vec4(uViolet.rgb * (open * .55 + slits * .30) * fall * roll * smoothstep(3.0, 1.9, x) * smoothstep(${MOUTH.toFixed(2)}, 1.12, x) * smoothstep(.302, .285, abs(vAt.z)), 0.);
  } else if (k == BELT) {                                  // rubber that has been round a few million times
    float run = i == 0 ? uBelt.x : i == 1 ? uBelt.y : uBelt.z, z = vUv.y, x = vUv.x, s = mod(x - run + ${(LOOP / 2).toFixed(2)}, ${LOOP.toFixed(2)}) - ${(LOOP / 2).toFixed(2)}, aa = max(length(vec2(gx.x, gy.x)), 1e-4); vec3 E = uLight * (.05 + .95 * exp(-max(0., 1.13 - abs(x)) * 7.));
    float worn = noise(vec2(s * 2.3, z * 26.)) * noise(vec2(s * 9. + 4., z * 70.)), dust = smoothstep(.55, .9, noise(vec2(s * 5., z * 9. + 3.))) * smoothstep(.12, .30, abs(z)), fade = smoothstep(.02, .004, aa); o = vec4(E * (.050 * worn * worn * 2.2 + .022 * dust), .10 * worn) * fade;
    float j = s - .92 - z * .45; o = mix(o, vec4(E * .010, .75), smoothstep(.0055 + aa, .0045, abs(j)) * min(1., .009 / aa)); o.rgb += E * .05 * smoothstep(.004 + aa, .0, abs(j - .010)) * min(1., .006 / aa);                                       // the join
    float n = vInfo.z; vec2 size = n > 1.5 ? vec2(.095, .040) : vec2(.048, .024), at = n > 1.5 ? vec2(.30, -.05) : vec2(-1.30, .16), q = vec2(s - at.x, at.y - z); float a = n > 1.5 ? .21 : -.05; q = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a)) / size; vec2 e = 1. - abs(q);
    if (min(e.x, e.y) > -.25) { float in_ = smoothstep(0., .04, min(e.x, e.y)); vec3 c = ink(n > 1.5 ? P_PASS : P_LABEL, q * .5 + .5, .5 / size); o = mix(o * vec4(1., 1., 1., 1.) + vec4(0., 0., 0., .35 * (1. - in_) * smoothstep(-.25, 0., min(e.x, e.y))), vec4(c * E * .92, 1.), in_); }
  } else if (k == SHADOW) {
    vec2 q = max(abs(p) - vec2(.62, .52), 0.) / vec2(.38, .48); float d = 1. - min(length(q), 1.); o = vec4(0., 0., 0., .66 * d * d * (3. - 2. * d));
  } else if (k == SNOW) {                                  // it has never settled
    float r = length(p); if (r > 1. || p.y < vInfo.w) discard; float s = 0.; for (int q = 0; q < 3; q++) { float f = float(q), m = 7. + 4. * f; vec2 g = p * m + vec2(sin(uTime * (.31 + .1 * f) + f * 2. + p.y * 3.) * .7, uTime * (.55 + .2 * f)), c = floor(g), h = vec2(hash(c + f * 17.), hash(c + 41.)); s += step(.45, hash(c + 7.)) * smoothstep(.13, .05, length(fract(g) - .2 - .6 * h)) * (1. - .22 * f); }
    o = vec4(vOwn.rgb * .85, .9) * min(s, 1.) * smoothstep(1., .86, r);
  } else { float r = dot(p, p); if (r > 1.) discard; o = vec4(uLamp[i] * exp(-4.5 * r) * (1. - r) * lamps, 0.); }
  if (any(isnan(o)) || any(isinf(o))) o = vec4(0.);
}`;

class Sheets {
  constructor() { this.p = []; this.t = []; this.f = []; this.i = []; }
  /** Rectangle of w x h round c; right and up are unit vectors as the eye sees them; t: texture coordinates of its corners [left, bottom, right, top]. */
  rect(c, right, up, w, h, info, t = [0, 0, 1, 1]) {
    const b = this.p.length / 3; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { for (let k = 0; k < 3; k++) this.p.push(c[k] + right[k] * u * w / 2 + up[k] * v * h / 2); this.t.push(u < 0 ? t[0] : t[2], v < 0 ? t[1] : t[3]); this.f.push(...info); } this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); return b;
  }
  /** Square that always faces the eye, r metres in each direction. */
  sprite(c, r, kind, n, extra = 0) { const b = this.p.length / 3; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { this.p.push(...c); this.t.push(u, v); this.f.push(kind, n, r, extra); } this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.t), 2)); g.setAttribute('info', new THREE.BufferAttribute(new Float32Array(this.f), 4)); g.setIndex(this.i); g.computeBoundingSphere(); g.boundingSphere.radius += .5; return g; }
}

// ------------------------------------------------------------------ what people have put in the trays: prop, x, z, turn
const ITEMS = [[['coil', -.13, .05, .4], ['phone_flat', .10, -.06, .35], ['passport', .13, .09, -.5]], [['glasses', -.12, -.04, .5], ['book_open', .10, .02, .22]], [['headphones', -.08, .0, 1.35], ['boardingpass', .13, .05, -.3]], [['coil', .12, -.05, 2.2], ['boardingpass', -.09, .06, .25], ['phone_flat', -.08, -.08, 1.45]], [['magazine', -.10, .0, 1.72], ['glasses', .14, .03, -.6]]];
/** A leather belt, rolled up and standing on its edge, with a buckle and a loose end. */
function coil(lib) {
  const P = [], N = [], T = [], M = [], A = [], I = [], leather = lib.matId.leather_brown, chrome = lib.matId.chrome, n = 60, w = .032, th = .0036, at = k => { const a = k / n, q = a * TAU * 3.4, r = .020 + .0052 * q / TAU + (a > .86 ? (a - .86) * .34 : 0); return [r * Math.cos(q), r * Math.sin(q)]; };
  const push = (x, y, z, nx, ny, nz, u, v, m, a) => { P.push(x, y, z); N.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127)); T.push(u, v); M.push(m); A.push(Math.round(a * 255)); }; let len = 0, last = at(0);
  for (let k = 0; k <= n; k++) { const c = at(k), e = at(Math.min(k + 1, n)), d = at(Math.max(k - 1, 0)), tx = e[0] - d[0], tz = e[1] - d[1], l = Math.hypot(tx, tz) || 1, nx = tz / l, nz = -tx / l; len += Math.hypot(c[0] - last[0], c[1] - last[1]); last = c; for (const [o, m] of [[th / 2, 1], [-th / 2, -1]]) for (const y of [0, w]) push(c[0] + nx * o, y, c[1] + nz * o, nx * m, 0, nz * m, len, y, leather, .35 + .65 * y / w); for (const o of [th / 2, -th / 2]) push(c[0] + nx * o, w, c[1] + nz * o, 0, 1, 0, len, w + o, leather, .9); }
  for (let k = 0; k < n; k++) { const a = k * 6, b = a + 6; I.push(a, a + 1, b + 1, a, b + 1, b, a + 2, b + 3, a + 3, a + 2, b + 2, b + 3, a + 4, b + 5, b + 4, a + 4, a + 5, b + 5); }
  const [bx, bz] = at(n), q = 3.4 * TAU + Math.PI / 2, C = Math.cos(q), S = Math.sin(q), cube = (u0, u1, y0, y1, v0, v1) => { for (const [f, g, h, s] of [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]]) { const b = P.length / 3, lo = [u0, y0, v0], hi = [u1, y1, v1]; for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const r = [0, 0, 0], m = [0, 0, 0]; r[f] = s > 0 ? hi[f] : lo[f]; r[g] = i ? hi[g] : lo[g]; r[h] = j ? hi[h] : lo[h]; m[f] = s; push(bx + r[0] * C - r[2] * S, r[1], bz + r[0] * S + r[2] * C, m[0] * C - m[2] * S, m[1], m[0] * S + m[2] * C, r[g], r[h], chrome, .85); } if (s > 0) I.push(b, b + 1, b + 2, b, b + 2, b + 3); else I.push(b, b + 2, b + 1, b, b + 3, b + 2); } };
  cube(0, .034, 0, .004, -.003, .003); cube(0, .034, .036, .040, -.003, .003); cube(.030, .034, .004, .036, -.003, .003); cube(0, .004, .004, .036, -.003, .003); cube(.002, .033, .0185, .0215, -.0015, .0035);
  return { count: P.length / 3, p: P, n: N, t: T, m: M, a: A, i: I };
}

// ------------------------------------------------------------------ the room
export default class Security {
  /** @param ctx { lib, shared, world, audio = null, renderer } */
  constructor({ lib, shared, world, audio = null, renderer = null }) {
    Object.assign(this, { lib, shared, world, audio, renderer }); this.group = new THREE.Group(); this.group.name = 'security'; this.group.matrixAutoUpdate = false; this.cell = null; this.def = null; this.w = [0, 0]; this.amb = new Float32Array(18); this.v = new THREE.Vector3(); this.pose = null; this.poseY = 0;
    this.button = { pos: new THREE.Vector3(), radius: 1.7, verb: 'Run the belt', enabled: false, act: () => this.run() }; this.list = [this.button]; this.ears = [1, 2].map(() => ({ at: new THREE.Vector3(), o: { pos: null, gain: .4, rate: 1 }, loop: null, v: 0 })); for (const e of this.ears) e.o.pos = e.at; this.beepAt = new THREE.Vector3(); this.beepIt = { buffer: null, pos: this.beepAt, group: 'set', ref: 2, wet: .55, gain: .28 };
    /** The light that the crystal has baked into the tunnel and its mouths follows it: it stutters, and is gone once the crystal is out. */
    this.leak = 0; this.fx = (cx, cz, t, m, c) => { if (c === this.cell) m.special *= this.leak; }; this.lanes = [0, 1, 2].map(n => ({ n, run: 0, v: 0, to: 0, wait: 2 + 3 * hash01(n, 1), k: 0, jerk: 0, jerkTo: 0 })); this.clear(); const def = lib.modules.get('security'); if (def) this.build(def);
  }
  /** What can be used here. Always the same array. */
  get interactables() { return this.list; }
  /** True while the crystal can be seen but not reached: a hand cannot go through the housing. */
  get crystalLocked() { return this.phase !== 'out'; }

  clear() {
    this.phase = 'in'; this.clock = 0; this.at = 0; this.gone = false; this.since = 99; this.house = this.window = 1; this.shift = 0; this.count = [1, 1, 1]; this.age = [99, 99, 99]; this.dir = [1, 1, 1]; this.side = [0, 0, 0]; this.visits = 0; this.far = 0; this.owed = false; this.late = false;
    this.scan = { y: .4, n: 7, hold: 0, k: 0 }; this.glow = { hold: 0, k: 0, to: 1, now: 1 };
  }

  // ------------------------------------------------------------------ building it, once
  build(def) {
    this.def = def; const all = t => def.anchors.filter(a => a.t === t), one = t => def.anchors.find(a => a.t === t), S = new Sheets(), X = [1, 0, 0], Y = [0, 1, 0], N = [0, 0, -1];
    this.belts = all('belt').sort((a, b) => a.n - b.n); this.arches = all('arch').sort((a, b) => a.n - b.n); this.from = one('crystal').p; this.goal = (one('crystal_out') || { p: [2.36, .9, .03] }).p; this.consoleAt = one('console'); this.top = this.belts[1].p[1];
    const front = r => [Math.sin(r), 0, Math.cos(r)], right = f => [f[2], 0, -f[0]];
    for (const m of all('monitor')) { const f = front(m.r), a = -(m.tilt || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), n = [f[0] * c, s, f[2] * c], u = [-f[0] * s, c, -f[2] * s]; S.rect(m.p.map((q, i) => q + n[i] * .0092), right(f), u, m.w, m.h, [KIND.MONITOR, m.n * 2 + (m.side > 0 ? 1 : 0), 0, 0]); }
    for (const a of this.arches) {
      for (const e of [-1, 1]) for (const s of [-1, 1]) { const f = [e, 0, 0]; S.rect([a.p[0] + e * .2868, 1.06, a.p[2] + s * .43], right(f), Y, .09, 1.66, [KIND.LINE, a.n, s, e], [-.045, 0, .045, 1]); }
      const f = front(a.r); S.rect([a.p[0] + f[0] * .2352, 2.102, a.p[2] + f[2] * .2352], right(f), Y, .44, .11, [KIND.DISPLAY, a.n, 0, 0]);
    }
    for (const b of this.belts) S.rect([b.p[0], b.p[1] + .0012, b.p[2]], X, N, 3.18, .604, [KIND.BELT, b.n, b.n, 0], [-1.59, .302, 1.59, -.302]);
    const y = this.top; for (const e of [-1, 1]) { S.rect([e * (MOUTH - .035), y + .215, 0], right([e, 0, 0]), Y, .61, .41, [KIND.GLOW, 0, 0, 0]); S.rect([e * 2.05, y + .0022, 0], X, N, 1.9, .61, [KIND.FAN, 0, 0, 0]); }
    this.trayShadow = S.p.length / 3; this.trays = all('tray').map((a, i) => ({ n: a.n, k: a.k, x: a.p[0], y: a.p[1], z: a.p[2], mid: this.belts[a.n].p[2], yaw: a.r, home: [a.p[0], a.p[2], a.r], full: a.full, i })).sort((a, b) => a.n - b.n || a.x - b.x); for (const t of this.trays) S.rect([t.x, t.y + .0016, t.z], X, N, .74, .56, [KIND.SHADOW, 0, 0, 0], [-1, -1, 1, 1]); S.rect([0, y + .0026, 0], X, N, .74, .56, [KIND.SHADOW, 1, 0, 0], [-1, -1, 1, 1]);
    const g = one('globe'); if (g) S.sprite(g.p, g.radius, KIND.SNOW, 0, clamp((g.floor - g.p[1]) / g.radius, -1, 1)); S.sprite([.9987, .768, -1.228], .055, KIND.LAMP, 0); S.sprite([.40, 1.522, -.18], .16, KIND.LAMP, 1); this.geo = S.build(); this.geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
    // material
    const v = value => ({ value }), V4 = (...a) => new THREE.Vector4(...a), [W, H] = SHEET; this.u = {
      uSheet: v(null), uCell: v(NAMES.map(n => { const [x, y, w, h] = PICTURES[n]; return V4(x / W, 1 - (y + h) / H, w / W, h / H); })), uShow: v([0, 1, 2, 3, 4, 5].map(() => new THREE.Vector2())), uScan: v(V4()), uHouse: v(V4(HOUSE[0] / 232, 1 - (HOUSE[1] + HOUSE[2]) / 145, HOUSE[2] / 232, HOUSE[2] / 145)), uLit: v(new THREE.Vector2(1, 1)), uSlide: v(0),
      uArch: v([0, 1, 2].map(() => V4(99, 1, 1, 0))), uDigits: v(V4(0, 0, 1, 1)), uStage: v(0), uCalm: v(0), uBelt: v(new THREE.Vector3()), uLight: v(new THREE.Vector3(1, 1, 1)), uViolet: v(V4()), uLamp: v([new THREE.Vector3(), new THREE.Vector3()]), uTray: v(V4()),
    };
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); this.mat.uniforms = { ...this.shared, ...this.u }; this.mat.name = 'security sheets';
    this.sheet = this.mesh(this.geo, this.mat, LAYER.WORLD); this.twin = this.mesh(this.geo, this.mat, LAYER.MIRROR); this.sheet.renderOrder = this.twin.renderOrder = 4; this.buildTrays(def);
    this.carrier = this.lib.prop('tray') ? new DynamicProp(this.lib, 'tray', { def, mirror: false, contact: false }) : null; if (this.carrier) { this.carrier.object.name = 'tray of the crystal'; this.group.add(this.carrier.object); }
    const c = this.consoleAt; if (c?.radius) this.button.radius = Math.max(c.radius, 1.5);
  }
  mesh(geo, mat, layer) { const m = new THREE.Mesh(geo, mat); m.layers.set(layer); m.matrixAutoUpdate = false; this.group.add(m); return m; }
  /** Pictures are painted when they are first needed, by then the fonts are there; if they were late, once more. */
  paint() {
    const ok = !document.fonts?.check || document.fonts.check(`700 20px 'B612 Mono'`); if (this.tex && (this.painted || !ok)) return; const { canvas, digits } = paintSheet(); this.painted = ok; this.u.uDigits.value.set(...digits);
    if (this.tex) this.tex.dispose(); const t = this.tex = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4); this.u.uSheet.value = t;
  }
  /** All loose trays with their contents in one mesh. Only its positions change, and only while nobody is looking. */
  buildTrays(def) {
    this.loose = this.trays.filter(t => t.full).flatMap((t, k) => ITEMS[k % ITEMS.length].filter(([name]) => name !== 'coil').map(([name, x, z]) => ({ name, t, x, z, pos: new THREE.Vector3() })));
    const tray = this.lib.prop('tray'); this.load = null; if (!tray) { console.warn('security: no tray in the prop library'); return; } const parts = [], belt = coil(this.lib); let full = 0;
    for (const t of this.trays) { parts.push([tray, t, 0, 0, 0, 0]); if (t.full) for (const [name, x, z, r] of ITEMS[full++ % ITEMS.length]) { const far = name === 'headphones' || name === 'coat', s = name === 'coil' ? belt : this.lib.prop(name, far ? 1 : 0); if (s) parts.push([s, t, x, .0135, z, r]); } }
    const n = parts.reduce((a, p) => a + p[0].count, 0), m = parts.reduce((a, p) => a + p[0].i.length, 0), T = new Float32Array(n * 2), M = new Uint8Array(n * 4), A = new Float32Array(n), I = n > 65535 ? new Uint32Array(m) : new Uint16Array(m); let o = 0, q = 0;
    for (const [s] of parts) { T.set(s.t, o * 2); for (let i = 0; i < s.count; i++) { M[(o + i) * 4] = s.m[i]; A[o + i] = s.a ? s.a[i] / 255 : 1; } for (let i = 0; i < s.i.length; i++) I[q++] = s.i[i] + o; o += s.count; }
    const g = new THREE.BufferGeometry(), set = (k, a, c, u = false) => { const b = new THREE.BufferAttribute(a, c, u); g.setAttribute(k, b); return b; }; set('position', new Float32Array(n * 3), 3); set('normal', new Int8Array(n * 4), 4, true); set('uv', T, 2); set('mat', M, 4); for (const k of ['vl0', 'vl1', 'vl2']) set(k, new Uint8Array(n * 4), 4, true); g.setIndex(new THREE.BufferAttribute(I, 1)); this.load = { geo: g, parts, A, n }; this.load.mesh = this.mesh(g, def.matProps, LAYER.WORLD); this.lay();
  }
  /** Where the loose things are by now, in the world: for somebody who wants to pick one up (game/things.js). */
  find() { if (this.cell) for (const q of this.loose) { const t = q.t, c = Math.cos(t.yaw), s = Math.sin(t.yaw), w = this.world.toWorld(this.cell, t.x + q.x * c + q.z * s, t.z - q.x * s + q.z * c, this.w); q.pos.set(w[0], t.y + .03, w[1]); } }
  /** Write the trays to where they are now, with the light they get there. */
  lay() {
    this.find(); const L = this.load, s = this.geo.attributes.position; this.trays.forEach((t, k) => { const b = this.trayShadow + k * 4, c = Math.cos(t.yaw), d = Math.sin(t.yaw); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], i) => { const x = u * .37, z = -v * .28; s.setXYZ(b + i, t.x + x * c + z * d, t.y + .0016, t.z - x * d + z * c); }); }); s.needsUpdate = true; if (!L) return;
    const P = L.geo.attributes.position.array, Q = L.geo.attributes.normal.array; let o = 0; for (const [m, t, x, y, z, r] of L.parts) {
      const c0 = Math.cos(t.yaw), s0 = Math.sin(t.yaw), X = t.x + x * c0 + z * s0, Z = t.z - x * s0 + z * c0, c = Math.cos(t.yaw + r), d = Math.sin(t.yaw + r);
      for (let i = 0; i < m.count; i++, o++) { const a = m.p[i * 3], e = m.p[i * 3 + 2], na = m.n[i * 3], ne = m.n[i * 3 + 2]; P[o * 3] = X + a * c + e * d; P[o * 3 + 1] = t.y + y + m.p[i * 3 + 1]; P[o * 3 + 2] = Z - a * d + e * c; Q[o * 4] = Math.round(na * c + ne * d); Q[o * 4 + 1] = m.n[i * 3 + 1]; Q[o * 4 + 2] = Math.round(ne * c - na * d); }
    }
    this.def.probes.shade(P, Q, L.A, L.n).forEach((a, i) => { L.geo.attributes['vl' + i].array.set(a); L.geo.attributes['vl' + i].needsUpdate = true; }); L.geo.attributes.position.needsUpdate = L.geo.attributes.normal.needsUpdate = true; L.geo.computeBoundingSphere();
  }
  /** You were away. The trays have not been idle: they edge towards the scanners, and now and then one has been through. */
  shuffle() {
    const V = ++this.visits; for (let n = 0; n < 3; n++) {
      const row = this.trays.filter(t => t.n === n).sort((a, b) => b.x - a.x), out = n === 1 ? 3.18 : 2.02; let limit = 4.36, stop = -1.98; const exit = row.filter(t => t.x > 0), entry = row.filter(t => t.x <= 0);
      for (const t of exit) { this.nudge(t, limit, V, .5); limit = t.x - .645; } for (const t of entry) { if (t.x > stop - .06 && limit > out + .05 && hash01(V, t.i, 77) < .6) { t.x = out + (limit - out) * hash01(V, t.i, 78); t.yaw = (hash01(V, t.i, 79) - .5) * .1; limit = t.x - .645; continue; } this.nudge(t, stop, V, 1); stop = t.x - .645; }
    }
    this.lay();
  }
  nudge(t, max, V, k) { const h = q => hash01(V, t.i, q), rolls = t.x > -3.25; if (h(1) < .72) t.x = Math.min(max, t.x + (.02 + .20 * h(2) * h(3)) * k); else t.x = Math.min(max, t.x); const free = rolls ? .035 : .085, turn = rolls ? .05 : .14; t.z = t.mid + clamp(t.z - t.mid + (h(4) - .5) * .07, -free, free); t.yaw = clamp(t.yaw + (h(5) - .5) * .13, -turn, turn); }

  // ------------------------------------------------------------------ coming and going
  attach(cell) {
    if (this.cell) this.detach(); if (!this.def) this.build(cell.def); if (!this.def) return; this.cell = cell; this.paint(); const g = this.group; g.position.set(cell.cx * CELL, 0, cell.cz * CELL); g.rotation.y = cell.rot || 0; g.updateMatrix(); this.world.group.add(g); g.updateMatrixWorld(true); this.world.fx.push(this.fx); if (this.owed) { this.owed = false; this.shuffle(); this.late = this.gone; } this.far = 0;
    const c = this.consoleAt, w = this.world.toWorld(cell, c.p[0], c.p[2], this.w); this.button.pos.set(w[0], c.p[1], w[1]); this.button.enabled = this.phase !== 'run'; this.find(); this.ears.forEach((e, i) => { const b = this.belts[i + 1].p, w = this.world.toWorld(cell, b[0], b[2], this.w); e.at.set(w[0], .9, w[1]); }); this.place(true); this.relight();
  }
  detach() { this.group.removeFromParent(); const i = this.world.fx.indexOf(this.fx); if (i >= 0) this.world.fx.splice(i, 1); for (const e of this.ears) { e.loop?.stop(.6); e.loop = null; } this.button.enabled = false; this.cell = null; this.owed = true; }
  /** A new run: the crystal is back in the tunnel, and nobody has walked through anything yet. */
  reset() { this.clear(); for (const t of this.trays || []) [t.x, t.z, t.yaw] = t.home; if (this.def) this.lay(); this.owed = false; this.button.enabled = !!this.cell; if (this.cell) this.place(true); }
  dispose() { if (this.cell) this.detach(); this.geo?.dispose(); this.mat?.dispose(); this.tex?.dispose(); this.load?.geo.dispose(); this.carrier?.dispose(); }

  /** Somebody presses the button that the operator would have pressed. */
  run() {
    if (!this.cell || this.phase === 'run') return; this.audio?.play?.('doorLatch', { pos: this.button.pos, gain: .30 }); this.clock = 0; if (this.phase === 'in') { this.phase = 'run'; this.button.enabled = false; } else { const L = this.lanes[1]; L.to = .34; L.wait = 3.2; }          // nothing left to bring: it runs anyway
  }
  /** Crystal 3: world position. While it is inside, `out.locked` says that it cannot be reached. A host that does not know that flag (it is not in `out`) is told
   *  a place under the floor until update() puts it right, because it would let a hand pass through the housing. */
  crystalPose(t, out) {
    if (!this.cell) return false; const w = this.world.toWorld(this.cell, this.at + this.lanes[1].jerk, this.from[2], this.w), y = this.from[1], locked = this.crystalLocked; out.pos.set(w[0], y, w[1]); if ('locked' in out) out.locked = locked; else if (locked) { this.pose = out; this.poseY = y; out.pos.y = -1.4; } return true;
  }

  // ------------------------------------------------------------------ every frame
  /** @param s { player: Vector3 on the floor, camera, taken: the crystal is gone, stage, reduceFlashing } */
  update(dt, t, { player, camera, taken = false, stage = 0, reduceFlashing = false } = {}) {
    if (this.pose) { this.pose.pos.y = this.poseY; this.pose = null; } if (!this.cell || !this.def) return; dt = Math.min(dt, .1); const calm = reduceFlashing, u = this.u, l = this.world.toLocal(this.cell, player.x, player.z, this.w), px = l[0], pz = l[1], away = Math.hypot(px, pz);
    this.sheet.visible = this.twin.visible = away < 70; if (this.load) this.load.mesh.visible = away < SEE; if (away > 60) { this.quiet(); return; }
    if (taken && !this.gone) { this.since = this.phase === 'out' ? 0 : 99; this.phase = 'out'; } this.gone = taken; this.since += dt;
    // somebody who has been away
    this.far = away > AWAY ? this.far + dt : 0; if (this.far > GONE) this.owed = true; if (this.owed && away > AWAY - 4) { const e = camera?.matrixWorld.elements, back = !e || e[8] * (this.cell.cx * CELL - player.x) + e[10] * (this.cell.cz * CELL - player.z) > 0; if (back || away > 40) { this.owed = false; this.far = -1e3; this.shuffle(); if (this.gone) this.late = true; } } if (away < AWAY - 4 && this.far < 0) this.far = 0;
    this.runBelts(dt, t, calm); this.place(false); this.scanPicture(dt, calm); this.light(dt, t, calm); this.watchArches(dt, px, pz); u.uStage.value = Math.min(stage, 5); u.uCalm.value = calm ? 1 : 0; if ((this.tick = (this.tick | 0) + 1) % 9 === 0) this.relight(); this.carrier?.relight(this.world); if (this.carrier) this.shade(); this.listen(away);
  }
  /** Lane 1 stands still. Lane 2 is caught: it tries, and is put back. Lane 3 crawls for a while and forgets why. */
  runBelts(dt, t, calm) {
    const [a, b, c] = this.lanes; a.v = 0; c.wait -= dt; if (c.wait <= 0) { const h = q => hash01(++c.k, 33, q); if (c.to) { c.to = 0; c.wait = 3 + 9 * h(1); } else { c.to = h(2) < .22 ? -.07 : .10 + .09 * h(3); c.wait = c.to < 0 ? .6 + h(4) : 2.2 + 5 * h(5); } }
    c.v = damp(c.v, c.to, 7, dt); c.run += c.v * dt;
    if (this.phase === 'run') {
      this.clock += dt; const f = calm ? smooth(.3, RUN, this.clock) : way(this.clock), x = this.from[0] + (this.goal[0] - this.from[0]) * f, d = x - this.at; if (x < 1.62) b.run += d; else b.v = damp(b.v, 0, 3, dt), b.run += b.v * dt; if (x < 1.62) b.v = damp(b.v, clamp(d / Math.max(dt, 1e-3), -.2, .7), 12, dt); this.at = x; b.jerk = 0; b.jerkTo = 0; if (this.clock >= RUN) { this.phase = 'out'; this.at = this.goal[0]; this.button.enabled = true; b.wait = 5; b.to = 0; }
    } else if (this.phase === 'in') {
      b.wait -= dt; if (b.wait <= 0) { const h = q => hash01(b.k, 34, q); b.k++; if (b.jerkTo === 0) { b.jerkTo = (.012 + .030 * h(1)) * (calm ? .5 : 1); b.wait = .10 + .5 * h(2); if (h(3) < .5) this.audio?.play?.('tubeTick', { pos: this.ears[0].at, gain: .22 }); } else { b.jerkTo = 0; b.wait = h(4) < .4 ? .12 + .2 * h(5) : 2.2 + 5 * h(6); } }
      const j = b.jerk; b.jerk = damp(b.jerk, b.jerkTo, calm ? 5 : 34, dt); b.run += b.jerk - j; b.v = damp(b.v, 0, 8, dt);
    } else { b.wait -= dt; if (b.wait <= 0) b.to = 0; b.v = damp(b.v, b.to, 5, dt); b.run += b.v * dt; b.jerk = damp(b.jerk, 0, 20, dt); }
    for (const q of this.lanes) if (Math.abs(q.run) > LOOP * 64) q.run -= Math.sign(q.run) * LOOP * 64; this.u.uBelt.value.set(a.run, b.run, c.run); this.u.uSlide.value = (c.run * 1.35) % 2.7;
  }
  /** The tray, and with it the crystal. */
  place(force) {
    const x = this.at || (this.at = this.from[0]), z = 0, c = this.carrier, j = this.lanes[1].jerk; this.u.uTray.value.set(x + j, z, 0, 0); if (!c) return; const o = c.object; o.position.set(x + j, this.top + .002, z); o.rotation.y = .035; o.updateMatrix(); o.updateMatrixWorld(true); if (force) { c.relight(this.world, true); this.shade(); }
  }
  /** Inside the machine there is no light but one. */
  shade() { const k = .05 + .95 * smooth(1.02, 1.62, this.at) + .10 * smooth(.6, 1.1, this.at) * (1 - smooth(1.1, 1.6, this.at)), U = this.carrier.u.uAmb.value, a = this.carrier.amb; for (let i = 0; i < 6; i++) U[i].fromArray(a, i * 3).multiplyScalar(k); }
  /** The picture is read line by line, by something that keeps losing its place. */
  scanPicture(dt, calm) {
    const s = this.scan, u = this.u, on = 1.05; s.hold -= dt;
    if (calm) { s.y += dt * .28; if (s.y > 1.15) { s.y = -.05; s.n++; } } else if (s.hold <= 0) { const h = q => hash01(s.k, 35, q); s.k++; if (s.y > 1.06) { s.y = 0; s.n++; s.hold = .25 + 1.3 * h(1) * h(2); } else { const r = h(3); s.y += r < .12 ? -.10 * h(4) : r < .3 ? .16 * h(5) : .012 + .05 * h(6); s.y = Math.max(0, s.y); s.hold = r < .3 ? .05 : r > .93 ? .3 + .5 * h(7) : .02 + .05 * h(8); } }
    // the case goes with the belt; the house stays; when the crystal is taken, its light goes out; next time only the hole is left
    if (this.phase === 'in') { this.shift = this.lanes[1].jerk * 1.5; this.house = 1; this.window = 1; } else { if (this.phase === 'run') this.shift = (this.at - this.from[0]) * 1.5; if (this.gone && this.late) { this.shift = 0; this.house = 0; this.window = 0; } else { if (this.phase === 'out') this.shift = 9; this.window = this.gone && this.since > 1.1 ? 0 : 1; } }
    u.uScan.value.set(this.shift, s.y, s.n % 997, calm ? 0 : 1); u.uLit.value.set(this.house, this.window); const S = u.uShow.value; S[0].set(PIC.closed, on * .55); S[1].set(PIC.closed, on * .18); S[2].set(PIC.case, on); S[3].set(this.phase === 'in' ? PIC.stop : this.phase === 'run' ? PIC.run : this.gone && this.late ? PIC.next : PIC.out, on); S[4].set(PIC.nest, on); S[5].set(PIC.auto, on);
  }
  /** How bright the crystal is at this moment, taken from the light it lends to moving things; without one, from a stutter of our own. */
  light(dt, t, calm) {
    const P = this.shared.uPt.value, C = this.shared.uPtCol.value, w = this.world.toWorld(this.cell, this.at, this.from[2], this.w); let k = -1; for (let i = 0; i < 3; i++) if (P[i].w > 0 && Math.abs(P[i].x - w[0]) < .3 && Math.abs(P[i].z - w[1]) < .3 && Math.abs(P[i].y - this.from[1]) < .4) k = clamp(C[i].z / .20, .35, 1.6);
    if (k < 0) { const g = this.glow; g.hold -= dt; if (g.hold <= 0) { const h = q => hash01(g.k, 36, q); g.k++; g.hold = (h(1) < .3 ? .05 : h(1) < .72 ? .1 + .22 * h(2) : .45 + .7 * h(2)) * (calm ? 3 : 1); g.to = calm ? .9 + .2 * h(3) : .5 + .95 * h(3); } g.now = damp(g.now, g.to, calm ? 2 : 40, dt); k = g.now; }
    const inside = this.gone ? 0 : 1 - smooth(.80, 1.42, this.at), S = this.world.special.security, a = this.u.uViolet.value, K = 1.7 * k * inside; this.leak = this.gone ? 0 : k * inside; a.set((S ? S[0] : .55) * K, (S ? S[1] : .2) * K, (S ? S[2] : 1) * K, this.at);
    const L = this.u.uLamp.value, run = this.phase === 'run' ? .5 + .5 * Math.sin(this.clock * 9 - 1.6) : 0, wait = this.phase === 'in' ? .55 + .45 * Math.sin(t * 2.6) : .25; L[0].set(.05, .55, .13).multiplyScalar(this.button.enabled ? wait * 2.2 : .1); L[1].set(1, .42, .06).multiplyScalar(calm ? .8 * Math.sign(run) : 2.4 * run);
  }
  /** Light on the rubber, from the probes just above it. */
  relight() { const b = this.belts[1].p, w = this.world.toWorld(this.cell, b[0] + 2.0, b[2], this.w); this.world.ambientAt(w[0], b[1] + .35, w[1], this.amb); this.u.uLight.value.fromArray(this.amb, 6); }
  /** One quiet tone, and a number that goes up by two. */
  watchArches(dt, x, z) {
    const U = this.u.uArch.value; for (let i = 0; i < 3; i++) {
      const p = this.arches[i].p, d = x - p[0], now = Math.abs(z - p[2]) < .46 && Math.abs(d) < .8 ? Math.sign(d) || 1 : 0; this.age[i] += dt; if (now && this.side[i] && now !== this.side[i]) { this.age[i] = 0; this.dir[i] = now; this.count[i] = Math.min(999, this.count[i] + PERSONS); this.beep(p); } this.side[i] = now; U[i].set(this.age[i], this.dir[i], this.count[i], 0);
    }
  }

  // ------------------------------------------------------------------ sound
  beep(p) {
    const A = this.audio, ctx = A?.ctx; if (!ctx || typeof A.shot !== 'function') { A?.beep?.(p); return; } const w = this.world.toWorld(this.cell, p[0], p[2], this.w); this.beepAt.set(w[0], 2.1, w[1]);
    if (!this.beepIt.buffer || this.beepIt.buffer.sampleRate !== ctx.sampleRate) { const sr = ctx.sampleRate, n = Math.floor(sr * .19), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0); for (let i = 0; i < n; i++) { const s = i / sr, e = Math.min(1, s / .004) * Math.min(1, (.19 - s) / .05) * (.72 + .28 * Math.exp(-s * 24)); d[i] = e * (.62 * Math.sin(TAU * 1568 * s) + .16 * Math.sin(TAU * 3136 * s + .4) + .07 * Math.sin(TAU * 4704 * s)); } this.beepIt.buffer = b; }
    try { A.shot('detector', this.beepIt); } catch (e) { console.warn('security: tone', e.message); }
  }
  /** Two scanners are running; the closed lane is quiet. */
  listen(away) {
    if (!this.audio?.loop) return; if (away > 40) { this.quiet(); return; } for (let i = 0; i < 2; i++) { const e = this.ears[i], v = clamp(Math.abs(this.lanes[i + 1].v) / .35); e.v = e.v + (v - e.v) * .12; e.o.gain = .30 + .60 * Math.sqrt(e.v); e.o.rate = .90 + .14 * e.v; if (e.loop) e.loop.set(e.o); else e.loop = this.audio.loop('security.' + i, 'xray', e.o) || null; }
  }
  quiet() { for (const e of this.ears) if (e.loop) { e.loop.stop(.6); e.loop = null; } }
}
