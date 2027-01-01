// The terminal map: a large folded sheet, held in both hands.
//
// Two kinds of ink are on it. What the airport printed is the plan (world/plan.js), the header, the legend and the small print. What
// somebody wrote with a biro are the rings around the rooms where a crystal waits, a note beside each, the ticks, and a dotted line
// for where one has walked. Both are painted onto the sheet once and stay there; the pen adds to it stroke by stroke. Only the red
// mark and the arrows in the legend move, which ink has no business doing, and only they are drawn again while one walks.
//
// Where the notes go is worked out once per run and shape of sheet, for all five rooms, so that nothing that has been written down
// ever moves, and nothing is written across anything else.
import { SANS, MONO } from '../core/fonts.js';
import { hash, rng } from '../core/rng.js';
import { PEN, PLACES } from '../world/messages.js';
import { carBox, headingOn, paintCar, paintHere, paintPlan, parkCar, pointOn } from '../world/plan.js';
import { pictogram } from '../world/pictograms.js';
import { Held } from './held.js';
import { canvas, paperTile, wearTile } from './paper.js';
import { drawArrow, heading, metres, roundly } from './pass.js';
import { BIRO, ring, strike, tick, write, writeWidth } from './pen.js';
import { COLOR, CRYSTALS, drawLogo } from './theme.js';

const SOFT = 'rgba(28,27,25,.70)', FAINT = 'rgba(28,27,25,.34)', BLACK = '#15130c', FIVE = [0, 1, 2, 3, 4];
// Sizes and positions in points. `wide` is the sheet as it was designed; `low` is the same sheet for telephones held sideways, with
// everything that is read a size larger and everything that is not left out; `tall` has the plan turned by a quarter.
//   folds   across, down                                  legend  row, head: heights; name: size of its type
//   print   the small print: a headline above the fold, `next` points down the rest, and how many of its sentences there is room for
//   pen     height of a written capital                   mark, type  the red mark and its words; car  the plate with the car
//   label, spur, foot   how far from the building gate numbers and jet bridges reach, and how much of the lower edge is in the hand
//   flat    how far it is unfolded when it is held up, 0..1: it has been folded for too long to lie quite flat
const LAYOUT = {
  wide: { w: 1160, h: 640, band: 58, plan: { x: 0, y: 58, w: 1160, h: 582 }, folds: [[290, 580, 870], [320]], legend: { x: 884, y: 269, w: 262, row: 27, head: 24, name: 14 }, print: { y: 303, w: 262, h: 118, size: 10.6, next: 36, lines: 3 }, pen: 21, mark: 25, car: 31, type: 15, label: 16, spur: 28, foot: 22, flat: .94, small: false, upright: false },
  low: { w: 860, h: 474, band: 40, plan: { x: 0, y: 40, w: 860, h: 434 }, folds: [[215, 430, 645], [237]], legend: { x: 614, y: 186, w: 236, row: 27.5, head: 2, name: 15.4 }, print: { y: 220, w: 186, h: 96, size: 10.6, next: 33, lines: 2 }, pen: 20, mark: 24, car: 29, type: 15.5, label: 6, spur: 15, foot: 10, flat: .94, small: true, upright: false },
  tall: { w: 480, h: 760, band: 44, plan: { x: 0, y: 44, w: 480, h: 716 }, folds: [[240], [190, 380, 570]], legend: { x: 145, y: 584, w: 190, row: 27, head: 24, name: 12 }, print: { y: 78, w: 168, h: 96, size: 9.8, next: 18, lines: 3 }, pen: 18, mark: 24, car: 27, type: 12.8, label: 6, spur: 13, foot: 12, flat: .967, small: true, upright: true },
};
const EDGES = 'The edges of this map meet.', SMALL = ['What is not shown is still there.', 'If you are not at the red mark, please wait where you are.', 'Surveyed on foot, in both directions. The results agreed.'];
const RING = .45, FOUND = [[0, .36], [.52, 1]];          // seconds for a ring; the two strokes that tick something off, as parts of the .6 s they take

const type = (g, s, x, y, size, { weight = 500, color = COLOR.ink, align = 'left' } = {}) => { g.font = `${weight} ${size}px ${SANS}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); };
/** The best way to break a few words into n lines: as even as they will go. */
function broken(words, n) {
  const all = words.split(' '); if (n > all.length) return null; let best = null, low = 1e9;
  const go = (from, left, lines) => {
    if (left > 1) { for (let i = from + 1; i <= all.length - left + 1; i++) go(i, left - 1, [...lines, all.slice(from, i).join(' ')]); return; }
    const L = [...lines, all.slice(from).join(' ')], m = Math.max(...L.map(s => s.length)); if (m < low) { low = m; best = L; }
  }; go(0, n, []); return best;
}
// boxes are [x0, y0, x1, y1]
const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

let bare;
/** Paper where the ink has come off: the wear of paper.js, the other way round. */
function rubbed() { if (bare) return bare; const t = wearTile(1.03, 17); bare = canvas(t.width, t.height); const g = bare.getContext('2d'); g.drawImage(t, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = COLOR.paper; g.fillRect(0, 0, t.width, t.height); return bare; }

export class TerminalMap extends Held {
  /** @param host element the map lives in   @param hooks { sound(name, options), reduced(): boolean } */
  constructor(host, hooks) {
    super(host, hooks, 'map'); this.S = LAYOUT.wide; this.kind = 'wide'; this.u = 72; this.plan = null; this.me = { x: 0, z: 0, yaw: 0 }; this.known = FIVE.map(() => false); this.taken = FIVE.map(() => false);
    this.way = FIVE.map(() => ({ on: false, bearing: 0, far: -1, figures: '', unit: '', range: '' })); this.lettered = []; this.walls = []; this.open = { x: 0, v: 0 };
    // written over in every frame instead of made anew
    this.pt = [0, 0]; this.area = [0, 0, 0, 0]; this.here = { turn: 0, label: 'You are here', type: 15, dx: 0, dy: 0, gap0: 0, gap1: 0, align: 'left' };
    this.car = { on: false, x: 0, z: 0, spot: -1, box: [0, 0, 0, 0] }; this.mine = [0, 0, 0, 0]; this.written = []; this.circled = []; this.reset();
  }
  /** A new run: a clean sheet, which somebody else has had before. */
  reset() {
    for (const i of FIVE) { this.known[i] = this.taken[i] = false; this.way[i].on = false; } this.ringed = [0, 0, 0, 0, 0]; this.ticked = [0, 0, 0, 0, 0];      // how much of each ring and tick is on the paper, 0..1
    this.fresh = this.stale = this.moved = true; this.job = null; this.wait = 0; this.fades = []; this.trail = []; this.dot = null; this.dots = 0; this.notes = null; this.spot = -1; this.was = 0; this.cling = 0; this.car.on = false; this.car.spot = -1;
  }

  // ------------------------------------------------------------------ what it shows
  /** Any of these, every frame if you like: { plan, me: { x, z, yaw }, known: [bool x5], taken: [bool x5], way: [{ dist, bearing } | null x5], trail: [[x, z], …], car: { x, z } | null } */
  set({ plan, me, known, taken, way, trail, car }) {
    let news = false;
    for (let i = 0; i < 5; i++) {
      if (known && !known[i] === this.known[i]) { this.known[i] = !!known[i]; news = true; } if (taken && !taken[i] === this.taken[i]) { this.taken[i] = !!taken[i]; news = true; } if (!way) continue;
      const w = this.way[i], v = way[i]; if (!v === w.on) { w.on = !!v; this.moved = true; } if (!v) continue; const far = roundly(v.dist);
      if (Math.abs(v.bearing - w.bearing) > .012) { w.bearing = v.bearing; this.moved = true; } if (far !== w.far) { w.far = far; w.range = metres(far); [w.figures, w.unit] = w.range.split(' '); this.moved = true; }
    }
    // the bridge at x = 192 is half on one edge of the sheet and half on the other: whoever walks along it stays on the side they came from, and keeps the sheet they had
    if (me) { if (Math.abs(me.x) < 185) this.cling = 0; else if (Math.abs(me.x - this.was) > 300) this.cling = this.cling ? 0 : Math.sign(this.was); this.was = me.x; }
    if (plan && plan.key !== this.plan?.key) { const P = this.plan; if (!this.cling || plan.seed !== P?.seed || plan.stage !== P.stage || plan.hub[1] !== P.hub[1]) { if (plan.seed !== P?.seed) this.notes = null; this.plan = plan; this.cling = 0; this.stale = news = true; } }
    if (me) { const m = this.me, x = this.cling ? 192 * this.cling : me.x; if (Math.abs(x - m.x) + Math.abs(me.z - m.z) > .07 || Math.abs(me.yaw - m.yaw) > .006) { m.x = x; m.z = me.z; m.yaw = me.yaw; this.moved = true; } }
    if (car !== undefined) {                                                 // whoever drives along the bridge at the edge has the car on the same edge as themselves
      const c = this.car, x = car && (this.cling && Math.abs(car.x) > 185 ? 192 * this.cling : car.x); if (!car !== !c.on) { c.on = !!car; c.spot = -1; this.moved = news = true; } if (car && Math.abs(x - c.x) + Math.abs(car.z - c.z) > .07) { c.x = x; c.z = car.z; this.moved = true; }
    }
    if (trail) this.trail = trail; if (this.view.hidden) return; if (news) this.describe(); if (news || this.moved) this.wake();
  }
  /** What is known by now is on the map, as if it had always been. */
  settle() { for (const i of FIVE) { const t = this.taken[i] ? 1 : 0, r = this.known[i] ? 1 : t; if (r !== this.ringed[i] || t !== this.ticked[i]) this.stale = true; this.ringed[i] = r; this.ticked[i] = t; } this.job = null; }
  /** What was on the map when it was taken is simply there. Everything that is learned later is written down in front of one's eyes. */
  raise(on, instant = false) {
    if (on) { if (instant || this.fresh) this.settle(); if (this.view.hidden) this.open.x = this.open.v = 0; this.fresh = false; this.wait = .55; this.moved = true; } super.raise(on, instant); if (instant || this.hooks.reduced()) { this.open.x = this.S.flat; this.open.v = 0; this.drawn = NaN; }
  }
  /** Paint the sheet before anybody asks for it, so that the first time it is raised is as quick as the rest. Call set() first. */
  prepare() { if (!this.view.hidden) return; if (this.fresh) this.settle(); this.faces = document.fonts?.size || 0; this.fit(); if (this.L && this.stale) this.paint(); }
  get restless() { return this.moved || this.job !== null || this.fades.length > 0 || (this.up && this.next() >= 0); }
  words() {
    const name = i => PLACES[i].replace('\u221e', 'infinity'), say = i => `${name(i)}${this.way[i].on ? `, ${this.way[i].range}, ${heading(this.way[i].bearing)}` : ''}: ${PEN[i]}`, open = FIVE.filter(i => this.known[i] && !this.taken[i]), got = FIVE.filter(i => this.taken[i]);
    return `Terminal map. The red mark is where you are. The machine is in the middle. ${EDGES}${this.carWords()}${open.length ? ` Ringed by hand: ${open.map(say).join('; ')}.` : ''}${got.length ? ` Ticked off: ${got.map(name).join(', ')}.` : ''}`;
  }
  /** Where the car is, for somebody who has to be told: how far to walk, along this pier or over one of the bridges to the other. */
  carWords() {
    const c = this.car, m = this.me; if (!c.on) return ''; const over = (a, b) => { const d = Math.abs(a - b) % 384; return Math.min(d, 384 - d); }, on = z => (Math.abs(z) <= 12.5 ? 0 : Math.abs(z - 96) <= 12.5 ? 96 : -1), here = on(m.z), there = on(c.z), dx = (c.x - m.x + 576) % 384 - 192, dz = (c.z - m.z + 288) % 192 - 96;
    if (Math.hypot(dx, dz) < 2.5) return ' The car is where you are.'; if (here < 0 || there < 0) return ` A car stands ${metres(Math.abs(dx) + Math.abs(dz))} from here${there < 0 ? ', on a bridge' : ''}.`;
    if (here === there) return ` A car stands on this pier, ${metres(Math.hypot(dx, dz))}, ${heading(Math.atan2(dx * Math.cos(m.yaw) - dz * Math.sin(m.yaw), -dx * Math.sin(m.yaw) - dz * Math.cos(m.yaw)))}.`;
    return ` A car stands on the other pier, ${metres(96 + Math.min(...[0, 192].map(x => over(m.x, x) + over(x, c.x))))} over the bridge.`;
  }
  layout(w, h) {
    const tall = w / h < 1.05, W = LAYOUT.wide; this.kind = tall ? 'tall' : Math.min(w * .80, h * .86 * W.w / W.h) < 740 ? 'low' : 'wide'; const S = this.S = LAYOUT[this.kind], r = S.plan; this.u = 24 * (S.upright ? r.h : r.w) / 384; this.notes = null; this.spot = -1;
    return { ...S, width: Math.min(w * (tall ? .94 : .80), h * .86 * S.w / S.h, 1760), show: S === W ? .968 : .975, tilt: tall ? .6 : -.7, from: 5, curl: .055, breathes: .8 };
  }
  room(id) { return this.plan.rooms.find(q => q.id === id); }

  // ------------------------------------------------------------------ print
  art(g) { this.print(g); this.pen(g); this.fades.length = 0; }
  print(g) {
    const S = this.S, { w, h } = S; g.save(); this.edge(g); g.save(); g.clip(); const stock = g.createPattern(paperTile(), 'repeat'); g.fillStyle = stock; g.fillRect(0, 0, w, h);
    if (this.plan) { const named = this.named(); this.lettered = paintPlan(g, this.plan, S.plan, { known: named, upright: S.upright, small: S.small }); this.legend(g, stock, named); this.smallprint(g); } this.header(g);
    g.globalAlpha = .8; g.fillStyle = g.createPattern(rubbed(), 'repeat'); g.fillRect(0, 0, w, h); g.globalAlpha = 1; this.creases(g); g.restore(); g.lineWidth = 1; g.strokeStyle = 'rgba(70,60,40,.34)'; this.edge(g); g.stroke(); g.restore();
  }
  /** Which rooms have a name in the print: those with a ring all the way round. */
  named() { const N = this.arrange(); return this.ringed.map((v, i) => v > N[i].parts[0][1]); }
  /** The outline of the sheet: cut straight, but it has been folded, so the edge has a knee at every crease, and one corner has gone soft. */
  edge(g) {
    const { w, h, folds: [V, H] } = this.S, a = this.S.small ? 1.1 : 1.6; g.beginPath(); g.moveTo(7, a); V.forEach((x, i) => g.lineTo(x, i & 1 ? a * 1.7 : 0)); g.lineTo(w - 20, a); g.quadraticCurveTo(w - 3, a + 1, w - a, 17); H.forEach((y, i) => g.lineTo(w - (i & 1 ? a : 0), y));
    g.lineTo(w - a, h - 9); g.quadraticCurveTo(w - a - 1, h - a, w - 9, h - a); for (let i = V.length - 1; i >= 0; i--) g.lineTo(V[i], h - (i & 1 ? 0 : a * 1.7)); g.lineTo(9, h - a); g.quadraticCurveTo(a, h - a, a, h - 9); for (let i = H.length - 1; i >= 0; i--) g.lineTo(i & 1 ? a : 0, H[i]); g.lineTo(a, 7); g.quadraticCurveTo(a, a, 7, a); g.closePath();
  }
  /** Like the signs: a black tab and a yellow face. Ink on soft paper lets a little of the paper through. */
  header(g) {
    const { w, band, folds, upright } = this.S, tab = upright ? w * .46 : folds[0][0], s = band * (upright ? .36 : .42), icon = s * 1.18, x = tab + band * .32, y = band / 2 + s * .36, bold = { weight: 700, color: BLACK }, last = { ...bold, align: 'right' };
    g.globalAlpha = .95; g.fillStyle = COLOR.yellow; g.fillRect(tab, 0, w - tab, band); g.fillStyle = '#161514'; g.fillRect(0, 0, tab, band); g.fillRect(0, band, w, 1.6); g.globalAlpha = 1; g.fillStyle = COLOR.paper; drawLogo(g, upright ? 20 : 26, band / 2, band * .32);
    pictogram(g, 'info', x, (band - icon) / 2, icon, BLACK, COLOR.yellow); type(g, 'Terminal map', x + icon + s * .42, y, s, bold); if (upright) { type(g, '3:14', w - 18, y, s, last); return; } type(g, 'Correct at 3:14', w - 30, band / 2 + s * .24, s * .66, last); type(g, 'All levels', w - 30 - s * 6.6, band / 2 + s * .24, s * .66, last);
  }
  /** How far down in the legend the i-th crystal is. */
  line(i) { const l = this.S.legend; return l.y + l.head + 4 + l.row * (i + .5); }
  legend(g, stock, named) {
    const { x, y, w, row, head, name } = this.S.legend, c = row * .80, tx = x + 11 + c + name * .62; g.fillStyle = stock; g.beginPath(); g.roundRect(x, y, w, head + row * 5 + 8, 3); g.fill(); g.lineWidth = .9; g.strokeStyle = COLOR.ink; g.stroke();
    if (head > 12) { type(g, 'Held for you', x + 11, y + head - 6, name * .94, { weight: 700 }); type(g, 'as you stand', x + w - 11, y + head - 6, name * .78, { color: SOFT, align: 'right' }); }                // the plan keeps still; the arrows turn with one's head
    for (const i of FIVE) {
      const mid = this.line(i); g.strokeStyle = FAINT; g.lineWidth = .7; g.beginPath(); g.moveTo(x + 11, mid - row / 2); g.lineTo(x + w - 11, mid - row / 2); g.stroke(); g.beginPath();
      if (named[i]) { g.fillStyle = CRYSTALS[i].ink; g.roundRect(x + 11, mid - c / 2, c, c, 2.5); g.fill(); type(g, PLACES[i], tx, mid + name * .36, name, { weight: 700 }); continue; }
      g.strokeStyle = 'rgba(28,27,25,.5)'; g.lineWidth = .9; g.setLineDash([1.2, 2.6]); g.lineCap = 'round'; g.roundRect(x + 11.5, mid - c / 2 + .5, c - 1, c - 1, 2.5); g.stroke(); g.setLineDash([]); g.lineCap = 'butt'; type(g, 'Not shown on this edition', tx, mid + name * .30, name * .80, { color: SOFT });
    }
  }
  smallprint(g) {
    const { y, w, size, next, lines } = this.S.print, x = this.printAt(), k = this.u / 24, L = Math.min(90, Math.floor(w / k / 30) * 30), soft = { color: SOFT }; let at = y + next; type(g, EDGES, x, y, size * 1.27, { weight: 700 });
    for (const s of SMALL.slice(0, lines)) { g.font = `500 ${size}px ${SANS}`; for (const line of broken(s, Math.ceil(g.measureText(s).width / w))) { type(g, line, x, at, size, soft); at += size * 1.32; } at += size * .30; } at += size * .1;
    g.fillStyle = g.strokeStyle = COLOR.ink; g.lineWidth = .8; g.strokeRect(x + .4, at, L * k, 4); for (let i = 0; i < L / 15; i += 2) g.fillRect(x + i * 15 * k, at, 15 * k, 4); at += 5 + size;
    type(g, '0', x, at, size * .92, soft); type(g, `${L} m`, x + L * k, at, size * .92, { ...soft, align: 'right' }); if (L === 90) type(g, '1 minute', x + 45 * k, at, size * .92, { ...soft, align: 'center' });                    // ninety metres to the minute, here as on the signs
  }
  /** The small print makes way for the long ring around the last gate, if that is on this side of the apron. */
  printAt() { const S = this.S; if (S.upright) return 156; const q = this.room(4); return q.z && q.x < -84 ? 95 * this.u / 24 + 8 : S.small ? 20 : 26; }

  /** Eight panels. Every fold catches the light on one side and has lost some ink, most of it where two folds meet. */
  creases(g) {
    const { w, h, folds: [V, H], small } = this.S, r = rng(0xf01d), xs = [0, ...V, w], ys = [0, ...H, h], dark = a => `rgba(40,34,22,${a})`, light = a => `rgba(255,253,246,${a})`, flakes = (a, draw) => { g.globalAlpha = a; g.fillStyle = COLOR.paper; g.beginPath(); draw(); g.fill(); g.globalAlpha = 1; };
    const shade = (x0, y0, x1, y1, stops, x, y, wide, high) => { const q = g.createLinearGradient(x0, y0, x1, y1); for (const [t, c] of stops) q.addColorStop(t, c); g.fillStyle = q; g.fillRect(x, y, wide, high); };
    for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {                                        // the panels lie at different angles to the tubes
      const x = xs[i], y = ys[j], X = xs[i + 1], Y = ys[j + 1]; shade(x, 0, X, 0, (i + j) & 1 ? [[0, dark(.055)], [.5, dark(.012)], [1, light(.05)]] : [[0, light(.05)], [.5, dark(.008)], [1, dark(.055)]], x, y, X - x, Y - y); shade(0, y, 0, Y, j & 1 ? [[0, dark(.07)], [.35, dark(.02)], [1, dark(0)]] : [[0, dark(0)], [.7, dark(0)], [1, light(.07)]], x, y, X - x, Y - y);
    }
    const fold = (x0, y0, x1, y1, valley) => {
      const L = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / L, dy = (y1 - y0) / L, worn = [0, 1, 2].map(() => [r() * L, r.range(14, 70), r.range(.3, 1)]), often = t => Math.min(1, .22 + Math.exp(-t / 26) + Math.exp(-(L - t) / 26) + worn.reduce((s, [c, q, k]) => s + k * Math.exp(-(((t - c) / q) ** 2)), 0));
      g.save(); g.transform(dx, dy, -dy, dx, x0, y0); shade(0, -7, 0, 7, valley ? [[0, dark(0)], [.46, dark(.13)], [.5, dark(.30)], [.54, light(.16)], [1, light(0)]] : [[0, light(0)], [.44, light(.14)], [.5, light(.42)], [.55, dark(.15)], [1, dark(0)]], 0, -7, L, 14);
      // the ridge has gone through to the paper in slivers, and has shed flakes on both sides
      const k = valley ? .55 : 1, n = Math.ceil(L / 1.9), wide = new Float32Array(n + 1); for (let i = 1; i < n; i++) wide[i] = .45 * wide[i - 1] + .55 * k * Math.max(0, often(L * i / n) * r.range(.3, 1.35) - .30);
      flakes(.88, () => { g.moveTo(0, 0); for (let i = 1; i <= n; i++) g.lineTo(L * i / n, -wide[i] * .9 + (r() - .5) * .5); for (let i = n; i > 0; i--) g.lineTo(L * i / n, wide[i] * .9 + (r() - .5) * .3); });
      for (const [a, dense, far, big] of [[.42, 1.9, 2.8, 1], [.8, 1, 1.5, .8]]) flakes(a, () => { for (let i = 0; i < L * dense; i++) { const t = r() * L, p = often(t), y = (r() + r() + r() - 1.5) * far * (.5 + p), q = r.range(.25, .95) * big, e = q * r.range(.6, 1.9), l = (r() - .5) * 1.6 * q; if (r() > p * k) continue; g.moveTo(t, y - q * .5); g.lineTo(t + e, y + l * .5); g.lineTo(t + e * .6, y + q * .5); g.lineTo(t - q * .4, y + l * .3); } }); g.restore();
    };
    for (let j = 0; j < ys.length - 1; j++) V.forEach((x, i) => fold(x, ys[j], x, ys[j + 1], !((i + j) & 1))); H.forEach((y, j) => { for (let i = 0; i < xs.length - 1; i++) fold(xs[i], y, xs[i + 1], y, !(j & 1)); });
    for (const x of V) for (const y of H) for (const [a, n, far] of [[.45, 90, 7], [.9, 46, 3.2]]) flakes(a, () => { for (let i = 0; i < n; i++) { const t = r() * 6.283, d = (r() + r()) * far * .7, s = r.range(.4, 1.7); g.rect(x + Math.cos(t) * d, y + Math.sin(t) * d, s, s * r.range(.5, 1)); } });
    const c = small ? 24 : 34; fold(w - c, 0, w, c * .86, true); for (const a of [.35, .7]) flakes(a, () => { for (let i = 0; i < 190; i++) g.rect(w - r() * r() * c * .8, r() * r() * c * .8, r.range(.5, 2.4), r.range(.4, 1.5)); });     // the corner that goes into the pocket first
  }

  // ------------------------------------------------------------------ pen
  /**
   * Where the rings and notes are, for all five rooms, known or not. Every note is tried on all sides of its ring and broken into more
   * or fewer lines; it pays for whatever it would lie on, for distance, and for being on the busy side of its pier.
   * [{ ring: [x, y, rx, ry], lines, x, y: the first line, pitch, box, tilt, seed, indent, T: seconds to write, parts: when each stroke of the whole begins and ends, 0..1 }]
   */
  arrange() {
    if (this.notes) return this.notes; const S = this.S, up = S.upright, u = this.u, size = S.pen, seed = this.plan.seed, P = (x, z) => pointOn(S.plan, x, z, up), walls = [], own = [], stumps = [], out = [null, null, null, null, null];
    const box = (list, x0, z0, x1, z1, mx, mz) => { const a = P(x0, z0), b = P(x1, z1), X = up ? mz : mx, Y = up ? mx : mz; list.push([Math.min(a[0], b[0]) - X, Math.min(a[1], b[1]) - Y, Math.max(a[0], b[0]) + X, Math.max(a[1], b[1]) + Y]); };
    for (const z of [0, 96]) box(walls, -192, z - 12, 192, z + 12, 0, S.label); for (const b of this.plan.bridges) box(walls, b.x - 4, b.z0, b.x + 4, b.z1, 5, 0);
    for (const q of this.plan.halls) if (/^gate_[ab]$/.test(q.name)) for (const e of [-8.4, 8.4]) for (const d of [-12, 12]) box(stumps, q.x + e - 1.6, q.z + d, q.x + e + 1.6, q.z + d, 1, S.spur);               // halls are turned round now and then, so wherever a jet bridge may be
    const l = S.legend, p = S.print, px = this.printAt(), [nx, ny] = P(up ? -4 : -6, 12), name = u * (S.small ? .215 : .175), far = 99;
    own.push([l.x - 8, l.y - 8, l.x + l.w + 8, l.y + l.head + l.row * 5 + 16], [px - 8, p.y - p.size * 1.6, px + p.w + 8, p.y + p.h], up ? [nx - name * 6.6, ny - name * 1.6, nx, ny] : [nx - name * 6, ny, nx, ny + name * 1.6], [-far, -far, S.w + far, S.band + 6], [-far, S.h - S.foot, S.w + far, S.h + far], [-far, 0, 9, S.h], [S.w - 9, 0, S.w + far, S.h]); walls.push(...own); this.walls = own;
    // the last gate is ringed together with the bridge behind it, for that is where the crystal is
    const rings = FIVE.map(id => { const q = this.room(id), [x, y] = P(q.x, q.z), a = u * .635; if (id < 4) return [x, y, a, a]; const near = P(q.x, q.z + 12)[up ? 0 : 1] + (up ? -1 : 1) * u * .135, end = P(q.x, q.z - 38.5)[up ? 0 : 1] + (up ? 1 : -1) * u * .15, mid = (near + end) / 2, half = Math.abs(near - end) / 2; return up ? [mid, y, half, a] : [x, mid, a, half]; });
    // everybody takes the best place there is, then looks again now that the others have sat down
    for (let round = 0; round < 3; round++) for (const id of [4, 2, 0, 3, 1]) {
      const [cx, cy, rx, ry] = rings[id], second = this.room(id).z > 0, hand = seed + id * 31, rnd = rng(hash(seed, id, 0x707e)), wide = (s, i) => writeWidth(s, size, { seed: hand + i * 7 }); let best = null, low = 1e9; out[id] = null;
      for (let n = 1; n <= (up ? 5 : 3); n++) {
        const lines = broken(PEN[id], n); if (!lines) continue; const pitch = size * 1.40, W = Math.max(...lines.map(wide)), H = pitch * (n - 1) + size * 1.34, top = size * 1.02, gap = size * .32, shape = up ? 1.5 * (n - 1) + Math.max(0, W - size * 4.6) * .2 : 4 * (n - 1) + Math.max(0, W - size * 7.5) * .06;
        const put = (x, y, side) => {
          const b = [x - 5, y - top, x + W + 5, y - top + H]; let cost = side + shape + Math.hypot(x + W / 2 - cx, y - top + H / 2 - cy) * .03; const pay = (o, m, k) => { const a = overlap(b, [o[0] - m, o[1] - m * .4, o[2] + m, o[3] + m * .4]); if (a > 0) cost += k + a * .06; };
          for (const o of walls) pay(o, 0, 14); for (const o of stumps) pay(o, 0, 5); for (const i of FIVE) { const [X, Y, A, B] = rings[i], m = i === id ? .9 : 1.04; pay([X - A * m, Y - B * m, X + A * m, Y + B * m], 0, 14); } for (const o of out) if (o) pay(o.box, size * 1.1, 16); if (cost < low) { low = cost; best = { lines, x, y, pitch, W, box: b }; }
        }, over = up ? 12 : second ? 18 : 0, under = up ? 12 : second ? 0 : 18, left = up ? (second ? 0 : 9) : 12, right = up ? (second ? 9 : 0) : 12;
        for (let t = 0; t <= 10; t++) { const f = t / 10, off = Math.abs(f - .5) * 9, x = cx - W * f, y = cy - ry + (2 * ry - H) * f + top; for (const far of [0, S.spur * .62]) { put(x, cy - ry - gap - far - H + top, over + off + far * .3); put(x, cy + ry + gap + far + top, under + off + far * .3); } put(cx - rx - gap - W, y, left + off * .5); put(cx + rx + gap, y, right + off * .5); }
      }
      const parts = [[0, RING]]; for (const s of best.lines) { const t = parts[parts.length - 1][1] + .07; parts.push([t, t + .14 + s.length * .036]); } const T = parts[parts.length - 1][1];
      out[id] = { ring: rings[id], ...best, tilt: (rnd() - .55) * .05, seed: hand, indent: best.lines.map((s, i) => (best.W - wide(s, i)) * (.2 + .6 * rnd())), T, parts: parts.map(q => q.map(t => t / T)) };
    }
    return this.notes = out;
  }
  /** One room's ring and note, from `a` to `b` of the whole of it, so that it can be written bit by bit. */
  note(g, id, a, b) {
    const N = this.arrange()[id], size = this.S.pen; N.parts.forEach(([t0, t1], i) => {
      const from = clamp((a - t0) / (t1 - t0), 0, 1), upTo = clamp((b - t0) / (t1 - t0), 0, 1); if (upTo <= from) return; if (!i) { ring(g, ...N.ring, { seed: N.seed, weight: size / 21, from, upTo }); return; }
      g.save(); g.translate(N.x, N.y); g.rotate(N.tilt); write(g, N.lines[i - 1], N.indent[i - 1], (i - 1) * N.pitch, size, { seed: N.seed + (i - 1) * 7, from, upTo }); g.restore();
    });
  }
  /** Found: a tick in the ring, on the side where there is paper to see it on, and a line through the entry. */
  found(g, id, a, b) {
    const S = this.S, u = this.u, seed = this.arrange()[id].seed, q = this.room(id), [x, y] = pointOn(S.plan, q.x, q.z, S.upright), { x: lx, row, name } = S.legend, mid = this.line(id);
    FOUND.forEach(([t0, t1], i) => { const from = clamp((a - t0) / (t1 - t0), 0, 1), upTo = clamp((b - t0) / (t1 - t0), 0, 1); if (upTo <= from) return; if (i) strike(g, lx + 7, mid + 1, lx + row + name * (PLACES[id].length * .56 + .9), mid - 1, { seed, weight: .9, from, upTo }); else tick(g, x + u * .37, y + u * .21, u * .76, { seed, weight: S.pen / 20, from, upTo }); });
  }
  /** Everything that has been written so far. */
  pen(g) { if (!this.plan) return; this.dot = null; this.dots = 0; this.walked(g); for (const i of FIVE) { if (this.ringed[i] > 0) this.note(g, i, 0, this.ringed[i]); if (this.ticked[i] > 0) this.found(g, i, 0, this.ticked[i]); } }
  /** Dots for where one has been, as far as they are not on the paper yet. */
  walked(g) {
    const T = this.trail, { small, plan, upright } = this.S, size = small ? 1.25 : 1.15, last = T[T.length - 1]; if (!last || last === this.dot) return; let j = T.length - 1; while (j >= 0 && T[j] !== this.dot) j--; g.fillStyle = BIRO; g.globalAlpha = .55; g.beginPath();
    for (j++; j < T.length; j++) {
      const b = T[j], a = j ? T[j - 1] : b, dx = b[0] - a[0], dz = b[1] - a[1], over = Math.abs(dx) > 99 || Math.abs(dz) > 99, n = over ? 1 : Math.max(1, Math.round(Math.hypot(dx, dz) / (small ? 3 : 2.4)));           // no line across the whole sheet where somebody has stepped over its edge
      for (let m = 1; m <= n; m++) { const t = over ? 1 : m / n, h = hash(this.dots++, 0x40), p = pointOn(plan, a[0] + dx * t, a[1] + dz * t, upright, this.pt), x = p[0] + ((h & 15) / 15 - .5) * 1.1, y = p[1] + ((h >> 4 & 15) / 15 - .5) * 1.1, q = size * (.8 + (h >> 8 & 7) / 18); g.moveTo(x + q, y); g.arc(x, y, q, 0, 7); }
    }
    g.fill(); g.globalAlpha = 1; this.dot = last;
  }
  /** Draw straight onto the sheet, as a pen does. */
  onto(draw) { const g = this.sheet.getContext('2d'), s = this.scale; g.save(); g.setTransform(s, 0, 0, s, 0, 0); draw(g); g.restore(); this.drawn = NaN; }

  /** What has to be written next: a ring (0..4), a tick (5..9), or nothing (-1). */
  next() { for (let i = 0; i < 5; i++) { if ((this.known[i] || this.taken[i]) && this.ringed[i] < 1) return i; if (this.taken[i] && this.ticked[i] < 1) return i + 5; } return -1; }
  step(dt) {
    const o = this.open, flat = this.S.flat, goal = this.up ? flat : 0; if (this.hooks.reduced()) o.x = flat; else if (o.x !== goal) { for (let i = 0; i < 4; i++) { const f = this.up ? 9.5 : 7; o.v += (f * f * (goal - o.x) - 1.66 * f * o.v) * dt / 4; o.x = clamp(o.x + o.v * dt / 4, 0, 1.03); } if (Math.abs(goal - o.x) < .002 && Math.abs(o.v) < .03) { o.x = goal; o.v = 0; } this.drawn = NaN; this.due = 0; }
    if (!this.plan || this.stale) return; if (this.trail.length && this.trail[this.trail.length - 1] !== this.dot) this.onto(g => this.walked(g)); if (this.fades.length) this.fade(dt);
    if (!this.up || (this.wait -= dt) > 0) return; if (!this.job) { const n = this.next(); if (n < 0) return; const i = n % 5, tick = n > 4; this.job = { id: i, tick, t: (tick ? this.ticked : this.ringed)[i], part: -1, quiet: 0 }; } this.write(dt);
  }
  /** The pen moves on by one frame. */
  write(dt) {
    const J = this.job, { id, tick } = J, N = this.arrange()[id], parts = tick ? FOUND : N.parts, T = tick ? .6 : N.T, was = J.t, now = J.t = this.hooks.reduced() ? 1 : Math.min(1, was + dt / T); this.onto(g => tick ? this.found(g, id, was, now) : this.note(g, id, was, now)); (tick ? this.ticked : this.ringed)[id] = now;
    // it scratches whenever it is put down, and again if it goes on for long
    let part = -1; for (let i = 0; i < parts.length; i++) if (now > parts[i][0]) part = i; J.quiet += dt; if (part !== J.part) { if (!tick && part === 1 && J.part < 1) this.develop(id); this.hooks.sound('pen'); J.part = part; J.quiet = 0; } else if (J.quiet > .43 && (parts[part][1] - now) * T > .14) { this.hooks.sound('pen'); J.quiet = 0; }
    if (now < 1) return; if (!tick && this.hooks.reduced()) this.stale = true; this.job = null; this.wait = .28; this.describe();
  }
  /** What is printed there has been known to the sheet all along: once there is a ring around it, it comes up like a photograph. */
  develop(id) {
    const S = this.S, l = S.legend, u = this.u, q = this.room(id), [x, y] = pointOn(S.plan, q.x, q.z, S.upright), s = this.scale, { dot, dots } = this, areas = [[x - u / 2 - 2, y - u / 2 - 2, u + 4, u + 4], [l.x + 2, this.line(id) - l.row / 2 - 1, l.w - 4, l.row + 2]];
    if (id === 4) { const [X, Y] = pointOn(S.plan, q.x, q.z - 40, S.upright); areas.push(S.upright ? [x + u / 2, y - u * .12, X - x - u / 2, u * .24] : [x - u * .12, Y, u * .24, y - u / 2 - Y]); }
    for (const [ax, ay, aw, ah] of areas) { const X = Math.floor(ax * s), Y = Math.floor(ay * s), c = canvas(Math.ceil(aw * s), Math.ceil(ah * s)), g = c.getContext('2d'); g.setTransform(s, 0, 0, s, -X, -Y); this.print(g); this.pen(g); this.fades.push({ c, X, Y, left: .7 }); } this.dot = dot; this.dots = dots;
  }
  fade(dt) { for (let i = this.fades.length - 1; i >= 0; i--) { const f = this.fades[i], a = Math.min(1, dt / f.left); f.left -= dt; this.onto(g => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = a; g.drawImage(f.c, f.X, f.Y); }); if (a >= 1) this.fades.splice(i, 1); } }

  // ------------------------------------------------------------------ paper
  /**
   * On its way up it is still being unfolded, like a screen: every second panel stands the other way, those that turn away from the
   * tubes are in shade. Held has just worked out how the columns of the sheet lie; the angle of the panel they are on is added to that.
   */
  lay(img) {
    const turn = (1 - this.open.x) * 1.22; if (Math.abs(turn) < .004) { super.lay(img); return; }
    const c = this.ctx, o = this.cols, n = this.n, P = this.S.folds[0].length + 1, W = this.width * this.px, H = this.height * this.px, pad = this.pad * this.px, deep = Math.sin(turn) * W / P, D = W * 2.1, eye = -H * .35, flat = Math.cos(turn);
    for (let i = 0; i <= n; i++) { const t = i / n * P, p = Math.min(P - 1, Math.floor(t)), k = D / (D + (p & 1 ? 1 - t + p : t - p) * deep); o[i * 3] = W / 2 + (o[i * 3] - W / 2) * flat * k; o[i * 3 + 1] += eye - eye * k; o[i * 3 + 2] *= k; }
    super.lay(img); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop'; const dark = Math.min(1, Math.abs(turn));
    for (let p = 0; p < P; p++) { const a = o[Math.round(p * n / P) * 3], b = o[Math.round((p + 1) * n / P) * 3]; c.fillStyle = `rgba(16,20,22,${(dark * (p & 1 ? .50 : .14)).toFixed(3)})`; c.fillRect(pad + a, 0, b - a, c.canvas.height); } c.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------------ ink that moves
  live(g, at) {
    this.moved = false; if (!this.plan) return; this.arrange(); const S = this.S, l = S.legend, c = l.row * .80, m = this.me; g.globalCompositeOperation = 'source-atop';                        // ink ends where the paper does
    for (let i = 0; i < 5; i++) { const w = this.way[i]; if (!w.on || this.ringed[i] < .6 || this.ticked[i] > 0) continue; const y = this.line(i); at(l.x + 11 + c / 2, y); g.strokeStyle = COLOR.paper; drawArrow(g, 0, 0, c * .78, w.bearing); at(l.x + l.w - 11, y); this.distance(g, w, l.name * .38, l.name * 1.08); }
    const p = pointOn(S.plan, m.x, m.z, S.upright, this.pt), r = S.plan, e = S.mark * .62, x = clamp(p[0], r.x + e, r.x + r.w - e), y = clamp(p[1], r.y + e, r.y + r.h - e - S.h * .015), o = this.here; this.park(g, at, x, y); this.flag(x, y); o.turn = headingOn(m.yaw, S.upright); o.type = S.type; at(x, y); paintHere(g, 0, 0, S.mark, o);
  }
  /** The car is printed on top of everything that is printed, off the red mark and whatever has been written. Its plate does not move about more than it has to. */
  park(g, at, mx, my) {
    const c = this.car, S = this.S, r = S.plan, s = S.car, b = this.mine; if (!c.on) return; const p = pointOn(r, c.x, c.z, S.upright, this.pt), x = clamp(p[0], r.x + 3, r.x + r.w - 3), y = clamp(p[1], r.y + 3, r.y + r.h - 3), R = S.mark; b[0] = mx - R; b[1] = my - R; b[2] = mx + R; b[3] = my + R;
    if (this.marked !== this.notes) { this.marked = this.notes; this.boxes = this.notes.map(n => n.box); this.rounds = this.notes.map(({ ring: [X, Y, A, B] }) => [X - A, Y - B, X + A, Y + B]); this.places = [{ x: 0, z: 0 }, ...this.plan.rooms].map(q => { const [X, Y] = pointOn(r, q.x, q.z, S.upright), e = this.u * .40; return [X - e, Y - e, X + e, Y + e]; }); } this.written.length = this.circled.length = 0; for (const i of FIVE) if (this.ringed[i] > 0) { this.written.push(this.boxes[i]); this.circled.push(this.rounds[i]); }
    c.spot = parkCar(x, y, s, r, [[this.lettered, 9], [this.places, 12], [this.walls, 30], [this.written, 22], [this.circled, 8], [[b], 40]], { was: c.spot, upright: S.upright }); carBox(x, y, s, c.spot, c.box); at(x, y); g.globalAlpha = .96; paintCar(g, 0, 0, s, c.spot); g.globalAlpha = 1;
  }
  /** "140 m" as a sign sets it, its right edge at 0. */
  distance(g, w, y, size) {
    g.fillStyle = COLOR.ink; g.textBaseline = 'alphabetic'; g.textAlign = 'right'; g.font = `700 ${size * .74}px ${SANS}`; g.fillText(w.unit, 0, y); let x = -g.measureText(w.unit).width - size * .22; g.textAlign = 'left'; g.font = `700 ${size}px ${MONO}`; const cell = g.measureText('0').width;
    for (let i = w.figures.length - 1; i >= 0; i--) { const ch = w.figures[i], stop = ch === '.'; x -= stop ? cell * .46 : cell; g.fillText(ch, stop ? x - cell * .06 : x, y); }
  }
  /** Where the words go that belong to the mark at (x, y): off the building, where nothing else is written, and not somewhere else in every frame. */
  flag(x, y) {
    const S = this.S, up = S.upright, m = this.me, row = Math.abs(m.z) <= 12.5 ? 0 : Math.abs(m.z - 96) <= 12.5 ? 1 : -1, level = up === row >= 0, half = row < 0 ? this.u / 6 : this.u / 2, mid = row < 0 ? 0 : pointOn(S.plan, m.x, row * 96, up, this.pt)[up ? 0 : 1] - (up ? x : y), W = S.type * 6.35, H = S.type * 1.25, inner = row < 0 || row === +up ? 1 : -1, O = this.here, b = this.area; let low = 1e9;
    const was = this.spot; for (let i = 0; i < (level ? 2 : 4); i++) {
      const s = i & 1 ? -inner : inner, e = mid + s * (half + (level ? S.type * .5 : S.spur + S.type * 1.1)), right = i > 1; if (level) { b[0] = s > 0 ? x + e : x + e - W; b[1] = y - H / 2; } else { b[0] = right ? x - W : x; b[1] = y + e - (s > 0 ? H * .9 : 0); } b[2] = b[0] + W; b[3] = b[1] + H;
      let cost = (i & 1 ? 5 : 0) + (right ? 1.5 : 0) - (was === i ? 4 : 0); for (const w of this.walls) if (overlap(b, w) > 0) cost += 30; for (const w of this.lettered) if (overlap(b, w) > 0) cost += 8;
      if (this.car.on) { const w = this.car.box; if (overlap(b, w) > 0) cost += 26; if (!level && x > w[0] && x < w[2] && (w[1] + w[3] - 2 * y) * s > 0) cost += 7; }
      for (let n = 0; n < 5; n++) if (this.ringed[n] > 0) { const N = this.notes[n], q = N.ring; if (overlap(b, N.box) > 0) cost += 22; if (b[2] > q[0] - q[2] && b[0] < q[0] + q[2] && b[3] > q[1] - q[3] && b[1] < q[1] + q[3]) cost += 9; }
      if (cost < low) { low = cost; this.spot = i; O.dx = level ? e : 0; O.dy = level ? 0 : e; O.align = (level ? s < 0 : right) ? 'right' : 'left'; }
    }
    O.gap0 = O.gap1 = 0; if (level) return; const s = Math.sign(O.dy);                                                       // the line goes behind a gate's number
    for (const w of this.lettered) { const a = (s > 0 ? w[1] : w[3]) - y, z = (s > 0 ? w[3] : w[1]) - y; if (x > w[0] - 3 && x < w[2] + 3 && a * s > half * .6 && z * s < O.dy * s) { O.gap0 = a - s * 3; O.gap1 = z + s * 3; } }
  }
}
