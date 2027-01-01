// Handwriting: a biro, in the hand of somebody who is in a hurry and wants to be understood.
//
// There is no font. Every letter is written down as the way the pen takes: a few points, a smooth curve through them, a corner where
// the hand stops and turns. What makes it writing rather than lettering happens afterwards: letters that a quick hand would not lift
// for run into each other, no letter comes out twice the same, the line leans, drifts and presses harder on the way down, and the dots
// and bars are put in when the word is finished.
//
// Lengths are in hundredths of a capital's height, y upwards from the line, until write() scales them. The same text, seed and slope
// is always the same piece of writing, so it can be drawn again, or only its beginning (`upTo`), or only what has been added to that
// (`from`), without jumping about.
import { hash, rng } from '../core/rng.js';

export const BIRO = '#1d2f86';
const NIB = 7.4, AIR = 22;                               // width of the line; how far the pen travels between two strokes

// ---------------------------------------------------------------- the letters
// flags | pen way ; next pen way … A pen way is a list of points "x,y". "!": the hand stops there and turns. "~": it flicks off the
// paper. "+" in front of a pen way: put in when the word is finished.
// Flags: how the hand gets out of a letter, R from the line or T from across the top; and into it, E from below without stopping, U at
// the top of a short stem, K of a tall one, L over the shoulder of a bowl, O only from across the top.
const LETTERS = {
  a: 'RL|35,41 25,50 11,42 5,24 9,5 20,1 31,14 37,45! 36,22 39,5 45,2 52,9~',
  b: '|9,106 7,62 6,30 7,4! 9,24 20,46 33,44 39,24 30,4 17,1 7,9',
  c: 'RL|35,38 29,49 17,48 6,32 6,11 17,0 29,3 39,12~',
  d: 'RL|35,38 26,49 13,45 5,27 7,6 18,0 30,13 37,40 42,106! 38,50 38,16 42,3 53,8~',
  e: 'RE|5,21 18,24 31,33 31,46 21,51 9,41 5,21 10,4 22,-1 38,11~',
  f: '|38,94 31,106 22,98 19,66 17,26 14,-2;+3,50 20,52 35,55',
  g: 'L|35,40 25,50 11,43 5,26 9,8 20,4 31,17 37,46! 37,6 33,-26 20,-41 4,-35 0,-24~',
  h: 'RK|8,106 7,58 6,1! 8,24 19,46 31,46 35,28 35,8 41,0 51,8~',
  i: 'RLU|7,49 5,24 7,4 14,0 23,9~;+10,70 12,67',
  j: 'LU|16,49 15,6 10,-29 -2,-41 -14,-32~;+19,70 21,67',
  k: 'K|8,106 7,58 6,0;34,48 21,34 9,23! 20,19 30,4 42,0~',
  l: 'RK|9,106 6,62 6,16 11,1 22,8~',
  m: 'RLU|5,49 6,26 5,1! 7,24 16,46 26,45 28,24 28,1! 30,24 39,46 50,45 52,26 52,8 58,0 68,8~',
  n: 'RLU|5,49 6,26 5,1! 8,26 20,48 32,45 34,26 34,8 40,0 50,8~',
  o: 'TLO|25,50 11,43 5,24 11,3 25,0 37,14 38,36 27,50 17,46',
  p: 'LU|7,49 6,10 4,-42! 7,8 11,36 24,50 37,41 37,16 24,0 9,7',
  q: 'L|35,40 25,50 11,43 5,26 9,7 20,3 31,16 38,47! 37,6 35,-41! 47,-30~',
  r: 'LU|5,49 6,26 5,1! 8,26 18,45 33,47~',
  s: '|34,42 24,51 12,46 12,35 24,25 32,13 24,1 11,0 1,8',
  t: 'RK|15,80 13,46 12,16 18,1 32,9~;+0,51 16,52 33,55',
  u: 'RLU|6,49 5,22 11,3 22,3 32,17 37,49! 36,20 39,4 50,8~',
  v: 'LU|3,49 10,24 17,1! 25,24 35,50~',
  w: 'LU|3,49 7,20 13,1! 21,18 26,40! 30,17 37,1! 46,22 53,50~',
  x: '|4,49 18,26 35,0;35,50 19,25 1,0',
  y: 'LU|5,49 6,28 15,14 28,22 38,49! 34,8 26,-24 12,-41 -1,-34',
  z: '|5,46 20,49 36,48! 20,24 3,2! 20,4 40,2~',
  A: '|1,0 13,46 27,101! 37,54 49,-1;9,34 27,36 45,38',
  B: '|8,98 7,50 6,0;5,96 24,101 41,90 39,68 24,55 12,53! 34,54 49,38 46,13 27,0 4,1',
  C: '|54,81 43,98 27,97 9,70 7,32 20,4 39,0 56,14',
  D: '|9,98 8,50 6,1;3,96 26,99 51,82 58,49 45,15 23,0 3,1',
  E: '|45,97 26,96 9,95! 7,50 7,2! 26,1 47,4;8,51 24,52 38,54',
  F: '|47,98 27,97 9,95! 8,50 5,-1;8,50 24,51 38,53',
  G: '|55,82 43,98 27,97 9,70 7,32 20,4 39,1 53,18 55,43! 34,42',
  H: '|9,100 8,50 6,0;49,101 48,50 46,-1;8,50 28,52 48,53',
  I: '|9,100 8,50 7,0',
  J: '|35,100 35,50 32,16 20,0 7,5 2,19',
  K: '|9,100 8,50 6,0;49,99 30,68 9,44! 28,30 51,0~',
  L: '|10,100 8,50 7,3! 24,1 46,4',
  M: '|3,0 7,50 12,98! 23,64 34,34! 46,66 58,99! 61,50 64,0',
  N: '|6,0 8,50 10,98! 28,50 47,2! 50,50 52,101',
  O: '|33,99 14,86 6,49 15,10 33,0 52,16 58,53 47,89 29,99 20,95',
  P: '|9,98 8,50 6,-1;5,95 25,101 44,91 47,70 34,52 8,47',
  Q: '|33,99 14,86 6,49 15,10 33,0 52,16 58,53 47,89 29,99 20,95;35,24 47,10 61,-7~',
  R: '|9,98 8,50 6,0;5,95 25,101 43,91 45,71 32,55 9,50! 28,28 52,-1~',
  S: '|48,85 37,99 20,98 10,82 17,63 35,48 46,28 36,5 17,-1 2,13',
  T: '|29,97 28,50 26,-1;0,95 26,97 56,100',
  U: '|8,100 6,56 8,16 24,0 41,8 50,38 53,101',
  V: '|2,100 13,50 26,0! 38,50 52,101',
  W: '|2,100 9,50 18,1! 28,42 36,78! 44,40 53,1! 64,50 74,102',
  X: '|5,100 27,52 51,0;52,100 27,49 2,-1',
  Y: '|3,100 14,70 26,51;53,101 32,56 16,0',
  Z: '|4,96 26,98 50,99! 27,50 3,3! 26,3 53,5',
  0: '|27,99 12,86 5,49 11,10 25,0 41,15 46,52 39,88 25,99 16,94',
  1: '|7,79 17,90 25,100! 24,50 22,0',
  2: '|6,79 14,97 31,98 41,80 33,52 16,22 3,3! 24,3 46,5',
  3: '|7,90 22,100 37,92 36,70 17,55! 36,49 43,28 32,5 15,-1 2,11',
  4: '|31,100 18,66 4,35! 26,34 50,37;37,60 35,30 33,-2',
  5: '|13,97 11,76 9,56! 24,62 40,52 43,29 31,5 15,-1 2,9;13,97 28,97 44,100',
  6: '|38,98 20,80 8,45 9,13 23,-1 39,10 41,32 28,47 14,38 8,20',
  7: '|4,95 24,97 46,99! 31,54 20,0;11,49 24,51 38,53',
  8: '|37,84 27,99 12,94 10,75 24,54 39,30 35,6 19,-1 6,11 9,32 25,54 38,72 37,84',
  9: '|39,80 28,99 12,94 6,74 15,56 30,60 40,84! 39,44 31,0',
  '.': '|6,3 9,2', ',': '|9,5 9,-4 3,-17~', '\u2019': '|10,104 10,94 4,82~', '\u2018': '|10,104 5,94 7,83', '\u201c': '|8,104 3,94 5,83;20,104 15,94 17,83', '\u201d': '|10,104 10,94 4,82~;22,104 22,94 16,82~',
  '!': '|12,104 11,66 8,28;6,4 8,2', '?': '|4,84 14,100 31,97 36,80 25,60 16,46 15,27;14,4 16,2', '(': '|22,110 8,82 4,44 9,4 22,-22', ')': '|4,110 17,84 21,48 15,8 1,-20',
  '-': '|3,31 14,32 28,34', '\u2013': '|3,31 24,32 50,34', ':': '|8,40 10,38;6,4 8,2', ';': '|10,40 12,38;10,5 9,-5 3,-17~',
  '&': '|53,36 36,8 20,-1 7,10 11,32 29,57 37,80 28,97 16,88 18,66 37,28 56,0~', '/': '|36,106 18,52 1,-8', '\u00b0': '|14,101 5,95 4,84 13,78 22,85 20,97 12,101', '+': '|3,40 24,42 46,43;25,62 24,40 23,20', '=': '|4,50 24,51 44,53;3,31 24,32 43,34', '"': '|8,104 6,84;20,104 18,84',
  '\u221e': '|50,25 62,42 80,49 96,36 97,16 82,2 65,8 50,25 35,42 19,48 5,36 4,15 17,2 34,8 50,25 58,36',
  '\u25c6': '|16,62 1,38! 15,13! 31,38! 16,62!', '\u2192': '|2,30 30,32 62,34;44,52 53,42 64,34! 52,24 42,14',
};
/** Other ways the same hand writes the letters it writes most. */
const AGAIN = {
  a: ['RL|37,40 27,49 13,43 6,27 8,7 19,0 32,16 38,47! 38,24 41,4 47,2 53,10~'], d: ['RL|36,37 25,48 11,43 5,26 9,6 20,1 32,17 38,46 44,104! 39,54 37,18 39,1'],
  e: ['RE|4,23 19,25 32,35 29,48 18,50 8,39 5,20 12,3 24,0 39,10~', 'RE|6,19 20,26 33,36 32,47 21,50 9,40 4,20 9,3 21,-1 35,7~'], g: ['L|36,41 24,50 10,42 5,25 10,7 21,5 33,20 38,47! 36,4 31,-29 17,-42 2,-33'],
  h: ['RK|9,104 8,56 5,0! 9,28 21,48 33,43 34,24 34,6 39,0 48,7~'], n: ['RLU|4,48 6,26 4,1! 9,30 22,47 32,42 33,22 34,6 39,0 49,9~'], o: ['TLO|23,51 9,42 5,22 13,2 27,1 38,17 37,38 24,51 15,45'], r: ['LU|5,48 6,26 4,1! 7,24 15,43 25,49 34,43~'],
  s: ['|33,43 22,50 11,44 14,33 27,23 32,11 22,0 8,0 0,7'], t: ['RK|15,82 12,46 11,16 17,1 31,10~;+-3,50 17,53 37,58', 'RK|14,79 13,44 12,14 16,2 25,1~;+1,53 16,52 30,54'], u: ['RLU|5,49 5,20 13,2 24,4 33,19 38,50! 36,22 38,3 48,7~'],
};
const SAME = { '\'': '\u2019', '\u2014': '\u2013', '\u2212': '\u2013' };

const LOW = -50, BAND = 10, BANDS = 17;                 // the outline of a letter, left and right, in bands of height: for spacing by eye
const cut = new Map();
/** A letter, read from the table the first time it is needed. which: 0 the usual way, 1 … another. */
function letter(ch, which = 0) {
  const key = ch + which; let L = cut.get(key); if (L) return L; const c = SAME[ch] || ch, src = which ? AGAIN[c][which - 1] : LETTERS[c]; if (!src) return null; const [flags, ways] = src.split('|');
  L = { flags, ways: ways.split(';').map(w => { const late = w[0] === '+'; return { late, pts: (late ? w.slice(1) : w).trim().split(/\s+/).map(p => { const [x, y] = p.split(','); return [+x, parseFloat(y), /!/.test(y) ? 1 : 0, /~/.test(y) ? 1 : 0]; }) }; }), l: new Float32Array(BANDS).fill(999), r: new Float32Array(BANDS).fill(-999), x0: 999, x1: -999 };
  for (const w of L.ways) if (!w.late) run(w.pts, 3, (x, y) => { const b = Math.max(0, Math.min(BANDS - 1, Math.floor((y - LOW) / BAND))); if (x < L.l[b]) L.l[b] = x; if (x > L.r[b]) L.r[b] = x; if (x < L.x0) L.x0 = x; if (x > L.x1) L.x1 = x; });
  cut.set(key, L); return L;
}
const small = c => c >= 'a' && c <= 'z', digit = c => c >= '0' && c <= '9', stop = c => '.,:;!'.includes(c);
/** How far apart two letters stand: by eye, so that round ones move in under their neighbours, but figures and capitals keep their distance. */
function gap(a, A, b, B) {
  if (stop(a) || stop(b)) return B.x0 - A.x1 - (stop(b) ? 11 : digit(b) ? 15 : 9); let near = 1e9, sum = 0, n = 0;
  for (let i = 0; i < BANDS; i++) { let R = A.r[i]; if (i && A.r[i - 1] > R) R = A.r[i - 1]; if (i < BANDS - 1 && A.r[i + 1] > R) R = A.r[i + 1]; if (R < -900 || B.l[i] > 900) continue; const e = B.l[i] - R; if (e < near) near = e; sum += e; n++; } if (!n) return B.x0 - A.x1 - 5;
  const mean = Math.min(sum / n, near + 26); if (small(a) && small(b)) return .62 * near + .38 * mean - 12.5; if (digit(a) && digit(b)) return .5 * near + .5 * (B.x0 - A.x1) - 13; return .8 * near + .2 * mean - (small(b) ? 13 : 17);
}

// ---------------------------------------------------------------- curves
/**
 * Walk a smooth curve through points [x, y, corner, flick] in steps of about `step` and call put(x, y, k) for each; k is 1 on a
 * corner. Centripetal Catmull-Rom: it never loops or overshoots between points that lie close together.
 */
function run(P, step, put) {
  const n = P.length; if (n === 1) { put(P[0][0], P[0][1], 0); return; } put(P[0][0], P[0][1], 0);
  for (let i = 0; i < n - 1; i++) {
    const a = P[i], b = P[i + 1], p = i > 0 && !a[2] ? P[i - 1] : null, q = i < n - 2 && !b[2] ? P[i + 2] : null, d2 = Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-3;
    let ax = (b[0] - a[0]) / 3, ay = (b[1] - a[1]) / 3, bx = ax, by = ay;
    if (p) { const d1 = Math.sqrt(Math.hypot(a[0] - p[0], a[1] - p[1])) || 1e-3, k = 3 * d1 * (d1 + d2), m = 2 * d1 * d1 + 3 * d1 * d2 + d2 * d2; ax = (d1 * d1 * b[0] - d2 * d2 * p[0] + m * a[0]) / k - a[0]; ay = (d1 * d1 * b[1] - d2 * d2 * p[1] + m * a[1]) / k - a[1]; }
    if (q) { const d3 = Math.sqrt(Math.hypot(q[0] - b[0], q[1] - b[1])) || 1e-3, k = 3 * d3 * (d3 + d2), m = 2 * d3 * d3 + 3 * d3 * d2 + d2 * d2; bx = b[0] - (d3 * d3 * a[0] - d2 * d2 * q[0] + m * b[0]) / k; by = b[1] - (d3 * d3 * a[1] - d2 * d2 * q[1] + m * b[1]) / k; }
    // without a neighbour the curve leaves the way it is pulled, so that a stroke begins and ends on a bend instead of a stub
    if (!p && q) { ax = (b[0] - bx - a[0]) * .6; ay = (b[1] - by - a[1]) * .6; } if (!q && p) { bx = (b[0] - a[0] - ax) * .6; by = (b[1] - a[1] - ay) * .6; }
    const m = Math.max(2, Math.min(16, Math.ceil(d2 * d2 / step)));
    for (let k = 1; k <= m; k++) { const t = k / m, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t; put(c0 * a[0] + c1 * (a[0] + ax) + c2 * (b[0] - bx) + c3 * b[0], c0 * a[1] + c1 * (a[1] + ay) + c2 * (b[1] - by) + c3 * b[1], k === m ? b[2] : 0); }
  }
}
/** A pen way as numbers ready to draw: x, y (down), width, corner; with its length. */
function ink(P, nib, r, flick) {
  const o = []; let far = 0, px = 0, py = 0; run(P, 4.5, (x, y, k) => { if (o.length) far += Math.hypot(x - px, -y - py); o.push(x, -y, 1, k, far); px = x; py = -y; });
  const n = o.length / 5, phase = r() * 6.28, wave = .19 + .12 * r(); let old = 1;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1) * 5, b = Math.min(n - 1, i + 1) * 5, dy = (o[b + 1] - o[a + 1]) / (Math.hypot(o[b] - o[a], o[b + 1] - o[a + 1]) || 1), s = o[i * 5 + 4];
    let w = 1 + (dy > 0 ? .13 : .22) * dy; w = old += (w - old) * .6; w *= 1 + .035 * Math.sin(s * wave + phase);               // heavier on the way down; the tooth of the paper
    w *= .78 + .22 * Math.min(1, s / 5); const e = far - s; w *= flick ? .34 + .66 * Math.min(1, e / 15) : .80 + .20 * Math.min(1, e / 5); o[i * 5 + 2] = w * nib / 2;
  }
  return { d: Float32Array.from(o), n, far };
}
/** Fill a pen way, or the part of it between `from` and `to`, as one shape: both edges of the line, and a round nib wherever it starts, turns or stops. */
function stroke(g, s, k = 1, from = 0, to = 1e9) {
  const d = s.d, last = s.n - 1; if (to <= 0 || from >= s.far) return; let i0 = 0, i1 = last; if (from > 0) while (i0 < last - 1 && d[(i0 + 1) * 5 + 4] <= from) i0++; if (to < s.far) { i1 = i0 + 1; while (i1 < last && d[i1 * 5 + 4] < to) i1++; }
  const side = (i, a, b, q) => { const c = i * 5, A = Math.max(a, i - 1) * 5, B = Math.min(b, i + 1) * 5, dx = d[B] - d[A], dy = d[B + 1] - d[A + 1], w = d[c + 2] * k * q / (Math.hypot(dx, dy) || 1); g.lineTo(d[c] - dy * w, d[c + 1] + dx * w); }, nib = i => { const c = i * 5, w = d[c + 2] * k; g.moveTo(d[c] + w, d[c + 1]); g.arc(d[c], d[c + 1], w, 0, Math.PI * 2, true); };
  g.beginPath(); nib(i0); for (let a = i0, i = i0 + 1; i <= i1; i++) if (d[i * 5 + 3] || i === i1) { g.moveTo(d[a * 5], d[a * 5 + 1]); for (let j = a; j <= i; j++) side(j, a, i, 1); for (let j = i; j >= a; j--) side(j, a, i, -1); g.closePath(); nib(i); a = i; } g.fill();
}

// ---------------------------------------------------------------- writing
const pages = new Map();
/** Does a quick hand run on from one letter into the next? From the line or across the top, and not every time. */
const joins = (o, i, next, r) => (o.includes('R') ? (i.includes('E') ? r() < .94 : i.includes('U') ? r() < .84 : i.includes('K') ? next === 't' && r() < .5 : i.includes('L') && r() < .34) : o.includes('T') && /[UEO]/.test(i) && r() < .66);
/** Lay out a piece of writing: { width, far, strokes: [{ d, n, far }] }, in hundredths of a capital. */
function compose(text, seed, slope) {
  const key = `${seed}|${slope}|${text}`; let W = pages.get(key); if (W) return W; if (pages.size > 160) pages.clear();
  const r = rng(hash(seed, text.length, 0x9e11)), n = s => (r() + r() - 1) * s, strokes = [], f1 = r() * 6.28, f2 = r() * 6.28, climb = .004 + .016 * r(); let x = 0, end = 0;
  const line = X => climb * X + 2 * Math.sin(X / 210 + f1) + 1.2 * Math.sin(X / 74 + f2), put = P => strokes.push(ink(P, NIB, r, P[P.length - 1][3]));
  text.split(' ').forEach((word, wi) => {
    const late = [], chars = [...word]; let prev = null, pc = '', way = null, bar = null; if (wi) x += 35 + n(6);
    chars.forEach(ch => {
      const more = AGAIN[ch]?.length || 0, L = letter(ch, more && r() < .42 ? 1 + Math.floor(r() * more) : 0); if (!L) { x += 30; return; }
      // no two letters come out the same: a little larger, narrower, turned, off the line, and every point somewhere near where it was meant
      const sx = 1 + n(.09), sy = 1 + n(.075), turn = n(.055), dy = n(2.8), at = ([px, py, c, f]) => { const qx = px * sx + n(1.7), qy = py * sy + n(1.7), X = qx - qy * turn + x, Y = qy + qx * turn + dy; return [X + Y * slope, Y + line(X), c, f]; };
      if (prev) x -= gap(pc, prev, ch, L) + n(2.4); const ways = L.ways.map(w => ({ late: w.late, pts: w.pts.map(at) })), body = ways[0].pts;
      if (way && small(ch) && small(pc) && joins(prev.flags, L.flags, ch, r)) {
        way[way.length - 1][3] = 0; const i = L.flags;
        // into an e from below; down a stem from its top; over the shoulder of a bowl, and back the same way
        if (i.includes('E')) { if (prev.flags.includes('T')) body.shift(); } else { body[0][2] = 1; if (i.includes('L') && !i.includes('U') && prev.flags.includes('R')) body.unshift(at([-1, 25, 0, 0]), at([8, 43, 0, 0]), ...(body[0][0] - x > 30 ? [at([22, 52, 0, 0])] : [])); } way.push(...body);
      } else { if (way) put(way); way = body; }
      for (const w of ways.slice(1)) if (!w.late) { put(way); way = w.pts; } else if (ch === 't' && pc === 't' && bar) bar.splice(1, bar.length - 1, [(bar[0][0] + w.pts[2][0]) / 2, (bar[0][1] + w.pts[2][1]) / 2 + 1, 0, 0], w.pts[2]); else { late.push(w.pts); bar = ch === 't' ? w.pts : null; }          // two t, one bar
      prev = L; pc = ch; for (const w of ways) for (const p of w.pts) if (p[0] > end) end = p[0];
    });
    if (way) put(way); late.forEach(put); if (prev) x += prev.x1 * .96;
  });
  let far = 0; for (const s of strokes) far += s.far + AIR; W = { width: Math.max(end, x), far, strokes }; pages.set(key, W); return W;
}
const START = { left: 0, center: .5, right: 1 };
/**
 * Write a line. Baseline at y, `size` is the height of a capital; `slope` how far the letters lean, `weight` how hard it is pressed.
 * upTo 0..1 writes only the beginning. Returns the width.
 */
export function write(g, text, x, y, size, { color = BIRO, seed = 1, slope = .10, weight = 1, align = 'left', from = 0, upTo = 1 } = {}) {
  const W = compose(text, seed, slope), k = size / 100; if (upTo > from) { g.save(); g.translate(x - W.width * k * START[align], y); g.scale(k, k); g.fillStyle = color; let a = W.far * from, b = upTo >= 1 ? 1e9 : W.far * upTo; for (const s of W.strokes) { stroke(g, s, weight, a, b); a -= s.far + AIR; b -= s.far + AIR; if (b <= 0) break; } g.restore(); } return W.width * k;
}
/** How wide write() will be. Writing differs a little from seed to seed; without one this is a fair guess for all of them. */
export function writeWidth(text, size, { seed = 1, slope = .10 } = {}) { return compose(text, seed, slope).width * size / 100; }

// ---------------------------------------------------------------- marks
const marks = new Map();
/** A mark is made once per shape and then kept, because a ring is drawn again in every frame while it grows. */
function mark(key, make) { let s = marks.get(key); if (!s) { if (marks.size > 120) marks.clear(); marks.set(key, s = make()); } return s; }
/** A ring round something, as a hand draws it in a hurry: a loop and a bit, mostly anticlockwise, which does not meet its own beginning. */
export function ring(g, x, y, rx, ry, { color = BIRO, seed = 1, weight = 1, from = 0, upTo = 1 } = {}) {
  const s = mark(`o|${rx.toFixed(1)}|${ry.toFixed(1)}|${seed}`, () => {
    // begun somewhere near the top, a little too far in or out; the second time round it goes its own way and flies off
    const r = rng(hash(seed, 0x0c17)), from = -Math.PI * (.22 + .46 * r()), turns = 1.06 + .24 * r() ** 1.5, way = r() < .8 ? -1 : 1, begin = (r() < .62 ? -1 : 1) * (.03 + .07 * r()), end = (r() < .7 ? 1 : -1) * (.03 + .09 * r()), tilt = (r() - .5) * .22, egg = (r() - .5) * .16, soft = 2 / (2.15 + .55 * r()), n = 26, P = [], a1 = r() * 6.28, a2 = r() * 6.28;
    for (let i = 0; i <= n; i++) { const t = i / n, a = from + way * t * turns * Math.PI * 2, k = 1 + begin * Math.max(0, 1 - t * 3) ** 2 + end * Math.max(0, t * 1.7 - .7) ** 2 + .020 * Math.sin(a * 2 + a1) + .013 * Math.sin(a * 3 + a2), c = Math.cos(a), q = Math.sin(a), X = rx * k * Math.sign(c) * Math.abs(c) ** soft * (1 + egg * q), Y = ry * k * Math.sign(q) * Math.abs(q) ** soft; P.push([X * Math.cos(tilt) - Y * Math.sin(tilt), -(X * Math.sin(tilt) + Y * Math.cos(tilt)), 0, 0]); }
    return ink(P, 2.1, r, 1);
  });
  g.save(); g.translate(x, y); g.fillStyle = color; stroke(g, s, weight, s.far * from, upTo >= 1 ? 1e9 : s.far * upTo); g.restore();
}
/** It is the same pen, however large the mark: pressed a little harder for a large one. In hundredths of s. */
const same = s => 100 * (.8 + s * .032) / s;
/** Found. s is the height of the long side. */
export function tick(g, x, y, s, { color = BIRO, seed = 1, weight = 1, from = 0, upTo = 1 } = {}) {
  const m = mark(`v|${seed}|${s.toFixed(0)}`, () => { const r = rng(hash(seed, 0x71c)), n = k => (r() - .5) * k; return ink([[-34 + n(8), 30 + n(8), 0, 0], [-22 + n(4), 12 + n(4), 0, 0], [-10 + n(5), 0, 1, 0], [10 + n(6), 42 + n(8), 0, 0], [48 + n(10), 100 + n(8), 0, 1]], same(s), r, 1); });
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.fillStyle = color; stroke(g, m, weight, m.far * from, upTo >= 1 ? 1e9 : m.far * upTo); g.restore();
}
/** Not that one. */
export function cross(g, x, y, s, { color = BIRO, seed = 1, weight = 1, from = 0, upTo = 1 } = {}) {
  const m = mark(`x|${seed}|${s.toFixed(0)}`, () => { const r = rng(hash(seed, 0xc05)), n = k => (r() - .5) * k; return [ink([[-46 + n(8), 48 + n(8), 0, 0], [4 + n(6), 4 + n(6), 0, 0], [48 + n(8), -50 + n(8), 0, 1]], same(s), r, 1), ink([[46 + n(8), 50 + n(8), 0, 0], [-2 + n(6), -2 + n(6), 0, 0], [-48 + n(8), -46 + n(8), 0, 1]], same(s), r, 1)]; });
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.fillStyle = color; const all = m[0].far + m[1].far; let a = all * from, b = upTo >= 1 ? 1e9 : all * upTo; for (const q of m) { stroke(g, q, weight, a, b); a -= q.far; b -= q.far; } g.restore();
}
/** Crossing something out, from one end to the other. */
export function strike(g, x0, y0, x1, y1, { color = BIRO, seed = 1, weight = 1, from = 0, upTo = 1 } = {}) {
  const L = Math.hypot(x1 - x0, y1 - y0), m = mark(`-|${seed}|${L.toFixed(0)}`, () => { const r = rng(hash(seed, 0x57e)), n = k => (r() - .5) * k, a = Math.max(1.2, L * .012); return ink([[n(3), n(a), 0, 0], [L * .32 + n(6), a * .7 + n(a), 0, 0], [L * .70 + n(6), -a * .5 + n(a), 0, 0], [L + n(4), a * .4 + n(a), 0, 1]], 2.1, r, 1); });
  g.save(); g.translate(x0, y0); g.rotate(Math.atan2(y1 - y0, x1 - x0)); g.fillStyle = color; stroke(g, m, weight, m.far * from, upTo >= 1 ? 1e9 : m.far * upTo); g.restore();
}
