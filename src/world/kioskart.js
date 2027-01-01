// The screens of the check-in machines, and the directory boards at the junctions.
//
// The machines run the airport's own software, bought in 2003 and not touched since: one family of type on dark blue glass, nothing
// that moves for its own sake, and never more than one thing in yellow. The yellow plate is where a person looks next: it holds the
// hand while there is something to touch and the arrow while there is somewhere to go. Without a plate nobody is asked to do anything.
//
// Painters work in millimetres like those of signart.js, a page of 330 x 528 or a board of W x H, and know nothing of the world: signs.js has
// already turned a direction into `dir`. The words come from messages.js; only what a machine says to nobody in particular is here.
import { MONO, SANS } from '../core/fonts.js';
import { hash } from '../core/rng.js';
import { CRYSTALS, drawInfinity, drawLogo } from '../ui/theme.js';
import { TIME } from './lore.js';
import * as messages from './messages.js';
import { arrow, pictogram } from './pictograms.js';
import { paintCar, paintHere, paintPlan, parkCar, pointOn } from './plan.js';
import { text, wrap, measure, YELLOW, INK, CREAM, COCOA } from './signart.js';

const WHITE = '#f4f8fb', PALE = '#a9bccb', GLASS = ['#07142c', '#030913'];
const M = 20, EDGE = 5, CAP = .727;                      // margin of a page; black glass around the picture, which covers the bezel's own; cap height of Inter
const PLATE = { y: 344, h: 112 };

const fill = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
function plate(g, c, x, y, w, h, r = 5) { g.fillStyle = c; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); }
function poly(g, pts) { g.beginPath(); pts.forEach((p, k) => (k ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fill(); }
/**
 * Let what `draw` covers come and go (see the header of signart.js), `late` of a beat after everything else that does. What has gone is
 * black, so on the yellow plate this is how something black blinks: it is there whenever the yellow over it is not. Strokes inside must
 * not cross, or the light is taken off twice.
 */
function blinking(g, late, draw) { g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = g.strokeStyle = '#000'; g.globalAlpha = late ? .57 + .31 * late : .5; draw(); g.restore(); }

/** A hand that points: back of the hand, a cuff and a sleeve, the way such hands have been printed for a hundred years. (x, y) is the tip of the finger; the sleeve goes on for as long as there is paper. */
function hand(g, x, y, s, turn, left, ink) {
  const bar = (a, b, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(a, b, w, h, r) : g.rect(a, b, w, h); g.fill(); };
  g.save(); g.translate(x, y); if (left) g.scale(-1, 1); g.rotate(turn); g.scale(s / 100, s / 100); g.translate(-38.5, 0); g.fillStyle = ink;
  g.beginPath(); g.moveTo(31, 63); g.bezierCurveTo(25, 59, 21, 52, 14, 52); g.bezierCurveTo(5.5, 52, 2, 61, 7, 68); g.bezierCurveTo(15, 79, 27, 99, 41, 113); g.lineTo(46, 100); g.lineTo(46, 63); g.closePath(); g.fill();      // thumb
  bar(30, 0, 17, 90, 8.5); bar(49.6, 42, 14.6, 50, 7.3); bar(66.8, 46, 13.6, 50, 6.8); bar(83, 53, 12, 42, 6);
  g.beginPath(); g.moveTo(30, 74); g.lineTo(95, 74); g.lineTo(95, 86); g.bezierCurveTo(95, 100, 88, 106, 86, 118); g.lineTo(42, 118); g.bezierCurveTo(41, 108, 30, 102, 30, 90); g.closePath(); g.fill();
  bar(37, 121, 54, 13, 2); g.fillRect(33, 137, 62, 90); g.restore();
}
/** Twelve lamps in a row, one after the other, for a machine that has to think. What blinks reaches a little beyond the lamp, or its rim would stay behind when it goes out. */
function patience(g, y, w) {
  const n = 12, gap = 5, s = (w - gap * (n - 1)) / n;
  for (let k = 0; k < n; k++) { const x = M + k * (s + gap); fill(g, '#cfe0f2', x + 1.6, y + 1.6, s - 3.2, s - 3.2); blinking(g, k / n, () => g.fillRect(x, y, s, s)); }
}

/* ------------------------------------------------------------------ pages ---------------------------------------------------- */

/** Two lines of about the same length read more calmly than a long one and a single word. */
function balanced(g, str, size, w, o) {
  const rows = wrap(g, str, size, w, o); if (rows.length !== 2) return rows; const words = str.split(' '); let best = rows, least = Infinity;
  for (let k = 1; k < words.length; k++) { const pair = [words.slice(0, k).join(' '), words.slice(k).join(' ')], wide = Math.max(...pair.map(t => measure(g, t, size, o))); if (wide <= w && wide < least) { least = wide; best = pair; } } return best;
}
/** Title and lines, the way most pages begin. Returns the last baseline. */
function say(g, { title, lines }, w) {
  const o = { weight: 500 }; let y = 106; for (const t of balanced(g, title, 42, w)) { text(g, t, M, y, 42, { max: w, color: WHITE }); y += 46; } y -= 4;
  for (const l of lines) for (const t of measure(g, l, 25, o) > w * 1.18 ? balanced(g, l, 25, w, o) : [l]) { text(g, t, M, y, 25, { ...o, max: w, color: PALE }); y += 33; } return y - (lines.length ? 33 : 42);
}
const PAGE = {
  idle(g, s, w) {
    const top = 176, h = PLATE.y + PLATE.h - top, side = s.left ? -1 : 1, x = M + w / 2 - 22 * side, y = top + 104; say(g, s, w); plate(g, YELLOW, M, top, w, h); text(g, s.button, M + w / 2, top + 50, 37, { align: 'center', max: w - 32, color: INK });
    g.save(); g.beginPath(); g.rect(M, top, w, h); g.clip(); hand(g, x, y, 128, -.13, s.left, INK); g.restore();
    blinking(g, 0, () => { g.lineWidth = 6.5; g.lineCap = 'round'; for (const a of [-.95, -.05, .85]) { const c = Math.sin(a) * side, d = -Math.cos(a); g.beginPath(); g.moveTo(x + c * 17, y + 9 + d * 21); g.lineTo(x + c * 29, y + 9 + d * 35); g.stroke(); } });
    text(g, s.small || '', M, 494, 18, { weight: 500, max: w, color: PALE });
  },
  clue(g, s, w) {
    text(g, s.title, M, 75, 24, { color: WHITE }); text(g, s.lines[0], M, 97, 17, { weight: 500, color: PALE, max: w });
    const rows = measure(g, s.place, 70) <= w * .95 ? [s.place] : s.place.split(' '), size = Math.min(70, w / Math.max(...rows.map(t => measure(g, t, 1)))), step = size * .97; let y = rows.length > 1 ? 173 : 200;
    for (const r of rows) { text(g, r, M - size * .035, y, size, { color: WHITE }); y += step; }
    y += 41 - step; for (const r of s.how.replace(/([.,]) /g, '$1\n').split('\n')) { text(g, r, M, y, 26, { weight: 500, color: WHITE, max: w }); y += 32; }
    const mid = PLATE.y + PLATE.h / 2, c = CRYSTALS[s.id].screen; plate(g, YELLOW, M, PLATE.y, w, PLATE.h); if (s.dir) arrow(g, s.dir, M + 17, mid - 41, 82, INK); text(g, s.dist, s.dir ? M + w - 18 : M + w / 2, mid + 58 * CAP / 2, 58, { align: s.dir ? 'right' : 'center', color: INK, max: w - 138 });
    g.fillStyle = c; poly(g, [[M + 11, 476.5], [M + 22, 491], [M + 11, 505.5], [M, 491]]); text(g, s.foot, M + 31, 500, 25, { color: c });
  },
  talk(g, s, w) {
    const keys = s.lines.length === 2 && s.lines[0] === s.lines[1]; say(g, keys ? { ...s, lines: [] } : s, w);
    if (keys) s.lines.forEach((t, k) => { const kw = (w - 12) / 2, x = M + k * (kw + 12); plate(g, '#dde7f0', x, PLATE.y, kw, PLATE.h); text(g, t, x + kw / 2, PLATE.y + PLATE.h / 2 + 48 * CAP / 2, 48, { align: 'center', color: '#0b1d3c' }); });          // it does ask, but it leaves nothing to chance
  },
  busy(g, s, w) { patience(g, say(g, s, w) + 38, w); },
  ready(g, s, w) {
    const mid = PLATE.y + PLATE.h / 2, a = .82; say(g, s, w); plate(g, YELLOW, M, PLATE.y, w, PLATE.h);
    blinking(g, 0, () => { g.translate(M + 58, mid - 2); poly(g, [[-7.25, -46], [-7.25, 23.5], [-33.9, -3.1], [-44.1, 7.1], [0, 51.25], [44.1, 7.1], [33.9, -3.1], [7.25, 23.5], [7.25, -46]].map(p => p.map(v => v * a))); });      // the arrow of the signs overhead, in one piece
    const rows = balanced(g, s.foot, 26.5, w - 124); rows.forEach((t, k) => text(g, t, M + 114, mid + 26.5 * CAP / 2 + (k - (rows.length - 1) / 2) * 34, 26.5, { color: INK, max: w - 124 }));
  },
  home(g, s, w) {
    const mid = PLATE.y + PLATE.h / 2, x = M + (s.dist ? 16 : s.dir ? 66 : 32); say(g, s, w); plate(g, CREAM, M, PLATE.y, w, PLATE.h); if (s.dir) arrow(g, s.dir, x, mid - 38, 76, COCOA);
    pictogram(g, 'machine', x + 72, mid - 42, 84, COCOA, CREAM); if (s.dist) text(g, s.dist, M + w - 16, mid + 44 * CAP / 2, 44, { align: 'right', color: COCOA, max: w - 184 });      // warm, like the inserts that point the way back
    text(g, s.foot, M, 494, 20, { weight: 500, max: w, color: CREAM });
  },
  bye(g, s, w) { say(g, s, w); },
};

/** One page of a check-in machine: what messages.kiosk() returned, and dir, the way to walk as the person in front of it sees it. */
export function kiosk(g, s) {
  const W = 330, H = 528, w = W - 2 * M, v = g.createLinearGradient(0, 0, 0, H); g.scale(s.W / W, s.H / H); v.addColorStop(0, GLASS[0]); v.addColorStop(1, GLASS[1]); fill(g, '#000', 0, 0, W, H); fill(g, v, EDGE, EDGE, W - 2 * EDGE, H - 2 * EDGE);
  g.save(); g.beginPath(); g.rect(EDGE, EDGE, W - 2 * EDGE, H - 2 * EDGE); g.clip(); g.fillStyle = 'rgba(150,185,230,.055)'; drawInfinity(g, W * .80, H * .76, 236); g.restore();      // whoever bought software had his mark put behind it
  g.fillStyle = WHITE; drawLogo(g, M, 25, 11); text(g, TIME, W - M, 31.5, 18, { family: MONO, weight: 400, align: 'right', color: PALE }); fill(g, 'rgba(190,212,240,.24)', M, 43, w, 1.2);
  (PAGE[s.mode] || PAGE.talk)(g, s, w);
}

/** What a machine says about the queue while there is none. */
const QUEUE = ['Nobody is waiting', 'You were here first', 'Takes about one night', 'Now serving: you', 'One passenger at a time', 'Have yourself ready', 'All others are in use', 'Open until you finish'];
/** The page of a machine that nobody is using. No two next to each other are the same, and the first one anybody meets has nothing wrong with it yet. */
export function idle(ctx, n = 0) {
  const { seed = 1, i = 0, row = 0 } = ctx, near = Math.abs(i) + Math.abs(row) < 2, h = near ? 0 : hash(seed, i, row, 0x1d1e), page = messages.kiosk({ seed, key: 0, turn: 0, left: 5 }, 'idle'), k = (h + n) % QUEUE.length;
  return { ...page, lines: k ? [QUEUE[k]] : page.lines, small: 'Maps and boarding passes', left: (h >>> 8 & 1) ^ (n & 1) };
}

/* ------------------------------------------------------------------ directory boards ------------------------------------------ */

const DARK = '#10141a', LINE = '#e6ebee', RED = '#ff4a36';
const PLAN = { x: 30, y: 118, w: 660, h: 1030 }, HALF = 12;   // where the plan lies on a board of 720 x 1254; metres from the middle of a pier to its windows
/** Names stand beside their rooms, out on the apron, where there is space for letters that can be read from the other side of the junction. */
function beside(g, x, z, left, words, color) {
  const [X, Y] = pointOn(PLAN, x, z + (left ? HALF : -HALF), true), size = 27.5, rows = words.split(' '), wide = Math.max(...rows.map(t => measure(g, t, size))); rows.forEach((t, k) => text(g, t, X + (left ? -9 : 9), Y + size * CAP / 2 + (k - (rows.length - 1) / 2) * size * 1.04, size, { align: left ? 'right' : 'left', color })); const tall = rows.length * size * .55;
  return [left ? X - 9 - wide : X + 9, Y - tall, left ? X - 9 : X + 9 + wide, Y + tall];
}
/**
 * A directory board: the plan of the terminal as it is tonight, and what has been learned about it so far. Three painters, one after the
 * other on the same sheet: the plan in the middle takes as long as a whole sign, and nobody should have to wait for more than one.
 * state: { plan, known, here: [x, z], car: { x, z } | null }, all of it on the sheet.
 */
const printed = new WeakMap();                             // where the second painter has put lettering, for the third
export const board = [
  (g, { W, H }) => {
    fill(g, DARK, 0, 0, W, H); fill(g, YELLOW, 0, 0, W, 92); text(g, 'Terminal map', 30, 65, 54, { color: INK }); text(g, TIME, W - 30, 62, 42, { family: MONO, align: 'right', color: INK });
    const small = { weight: 500, color: LINE }; text(g, 'The edges of this map meet.', 30, H - 42, 23, small); text(g, 'Please do not fold.', W - 30, H - 42, 23, { ...small, align: 'right' });
  },
  (g, { plan, known }) => { if (plan) printed.set(g, paintPlan(g, plan, PLAN, { known, upright: true, ink: LINE, paper: DARK, type: 1.25, names: false })); },
  (g, { W, plan, known, here, car }) => {
    if (!plan) return; const names = [...printed.get(g) || []]; for (const { id, x, z } of plan.rooms) if (known?.[id]) names.push(beside(g, x, z, id === 4 || z > 48, messages.PLACES[id], LINE));       // the jet bridge of Gate \u221e leaves on the other side
    const [X, Y] = pointOn(PLAN, 0, 0, true), [e, f] = pointOn(PLAN, -4, HALF, true), name = [e - 9, f - 9], o = { align: 'right', color: YELLOW }; g.fillStyle = YELLOW; g.beginPath(); g.arc(X, Y, 20, 0, 7); g.fill(); pictogram(g, 'machine', X - 16, Y - 16, 32, INK, YELLOW);
    g.font = `700 27.5px ${SANS}`; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = DARK; g.strokeText('The machine', ...name); text(g, 'The machine', ...name, 27.5, o);                  // the same words as on the plan, over them, for people further away
    const red = here && pointOn(PLAN, here[0], here[1], true), side = red?.[0] > W / 2 ? -1 : 1, wide = red ? 64 + measure(g, 'You are here', 34) : 0;
    if (car) { const [x, y] = pointOn(PLAN, car.x, car.z, true), s = 50, mine = red ? [[red[0] - 26, red[1] - 26, red[0] + 26, red[1] + 26], [Math.min(red[0], red[0] + side * wide), red[1] - 22, Math.max(red[0], red[0] + side * wide), red[1] + 22]] : []; paintCar(g, x, y, s, parkCar(x, y, s, PLAN, [[names, 9], [mine, 40], [[[name[0] - 176, name[1] - 24, name[0] + 4, name[1] + 8], [X - 28, Y - 28, X + 28, Y + 28]], 22]], { upright: true }), { ink: LINE, paper: DARK }); }
    if (red) { const [x, y] = red; paintHere(g, x, y, 40, { paper: DARK, color: RED, label: 'You are here', type: 34, dx: side * 50, align: side > 0 ? 'left' : 'right' }); }
  },
];
