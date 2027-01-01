// A page of Meridian, the puzzles and stars at the back of the in-flight magazine: glossy paper, folded back on itself.
import { rng } from '../core/rng.js';
import { tick, write } from './pen.js';
import { photograph } from './read_photo.js';
import { crease, fade, print, room, sans, seedOf, shade, shape, smallPrint, stock, type, wide, wrap } from './read_kit.js';

const INK = '#191815', NAVY = '#15224d', SKY = '#3f6fa8';
const N = 11;                                                               // squares to a side
// On telephones the lower right corner is where the thumb button is: whatever has to be read ends above it.
const LEAF = {
  wide: { w: 600, h: 800, x: 46, grid: 46, cell: 30, top: 116, text: 17.5, share: .56, side: .03, sky: 330 },
  low:  { w: 600, h: 800, x: 46, grid: 46, cell: 30, top: 112, text: 17.5, share: .62, side: -.035, sky: 186 },
  tall: { w: 470, h: 800, x: 36, grid: 62, cell: 31.4, top: 100, text: 18.5, share: .93, side: 0, sky: 300 },
};
/**
 * A crossword in which the two given words cross: across first, then down. Black squares in the usual lattice, and the grid looks the same
 * upside down. Of everything that is possible the one a setter would print: in the middle, all of a piece, no letter on its own.
 * Returns { black: [[bool]], no: [[number]], a: { r, c, no }, d: { r, c, no } }.
 */
export function crossword(across, down, seed) {
  const mid = (N - 1) / 2, r = rng(seed), A = across.length, D = down.length, grid = new Uint8Array(N * N), seen = new Uint8Array(N * N), stack = []; let best = null;
  const dark = (a, b) => a < 0 || b < 0 || a >= N || b >= N || grid[a * N + b] === 1, put = (a, b) => { grid[a * N + b] = grid[(N - 1 - a) * N + N - 1 - b] = 1; };
  for (let i = 0; i < A; i++) for (let j = 0; j < D; j++) if (across[i] === down[j]) for (let R = 0; R < N; R++) for (let C = R % 2; C < N; C += 2) {
    const c0 = C - i, r0 = R - j, p = R % 2; if (c0 < 0 || r0 < 0 || c0 + A > N || r0 + D > N) continue;
    const ends = [[R, c0 - 1], [R, c0 + A], [r0 - 1, C], [r0 + D, C]].filter(([a, b]) => a >= 0 && b >= 0 && a < N && b < N), mine = (a, b) => (a === R && b >= c0 && b < c0 + A) || (b === C && a >= r0 && a < r0 + D);
    if (ends.some(([a, b]) => mine(a, b) || mine(N - 1 - a, N - 1 - b))) continue;
    const off = Math.abs(c0 + (A - 1) / 2 - mid) + Math.abs(r0 + (D - 1) / 2 - mid) + (Math.abs(i - A / 2) + Math.abs(j - D / 2)) * .25;
    for (let round = 0; round < 3; round++) {
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) grid[a * N + b] = a % 2 !== p && b % 2 !== p ? 1 : 0; for (const [a, b] of ends) put(a, b);
      // the long rows are broken somewhere
      for (let a = p; a <= mid; a += 2) for (const flip of [false, true]) {
        const q = r.int(1, 4) * 2 + (p ? 0 : 1), y = flip ? q : a, x = flip ? a : q; if (r() < .62 && !mine(y, x) && !mine(N - 1 - y, N - 1 - x)) put(y, x);
      }
      let lone = 0, pairs = 0, white = 0, parts = 0, walls = 0; seen.fill(0);
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
        if (dark(a, b)) { if (a < N - 1 && b < N - 1 && dark(a, b + 1) && dark(a + 1, b) && dark(a + 1, b + 1)) walls++; continue; }
        white++; const l = !dark(a, b - 1), t = !dark(a, b + 1), u = !dark(a - 1, b), v = !dark(a + 1, b); if (!l && !t && !u && !v) lone++;
        if (!l && t && dark(a, b + 2)) pairs++; if (!u && v && dark(a + 2, b)) pairs++;
        if (!seen[a * N + b]) {
          parts++; stack.push(a * N + b); seen[a * N + b] = 1;
          while (stack.length) {
            const k = stack.pop(), y = k / N | 0, x = k % N;
            for (const [m, n] of [[y, x - 1], [y, x + 1], [y - 1, x], [y + 1, x]]) if (!dark(m, n) && !seen[m * N + n]) { seen[m * N + n] = 1; stack.push(m * N + n); }
          }
        }
      }
      const cost = off + lone * 9 + pairs * 2.2 + (parts - 1) * 5 + walls * 1.6 + Math.abs(white - 80) * .25; if (!best || cost < best.cost) best = { cost, R, C, c0, r0, grid: grid.slice() };
    }
  }
  if (!best) return null; grid.set(best.grid); const black = Array.from({ length: N }, (_, a) => Array.from({ length: N }, (_, b) => dark(a, b))), no = black.map(row => row.map(() => 0)); let n = 0;
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) if (!dark(a, b) && ((dark(a, b - 1) && !dark(a, b + 1)) || (dark(a - 1, b) && !dark(a + 1, b)))) no[a][b] = ++n;
  return { black, no, a: { r: best.R, c: best.c0, no: no[best.R][best.c0] }, d: { r: best.r0, c: best.C, no: no[best.r0][best.C] } };
}
// What the signs look like in the sky: stars in a box of 100, and which of them belong together.
const SIGNS = {
  Departure: [[[90, 14], [70, 31], [50, 48], [26, 69], [12, 80], [24, 22], [72, 80], [8, 60], [33, 88]], [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 2], [2, 6], [6, 1], [4, 7], [7, 3], [3, 8], [8, 4]]],
  Arrivals: [[[90, 82], [69, 66], [48, 50], [22, 34], [8, 27], [66, 12], [30, 84], [18, 10], [6, 46]], [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 2], [2, 6], [6, 1], [4, 7], [7, 3], [3, 8], [8, 4]]],
  Transfer: [[[8, 32], [44, 30], [84, 33], [66, 16], [68, 49], [92, 68], [55, 71], [16, 67], [33, 52], [34, 85]], [[0, 1], [1, 2], [2, 3], [2, 4], [5, 6], [6, 7], [7, 8], [7, 9]]],
  Transit: [[[50, 8], [50, 27], [34, 30], [66, 29], [27, 56], [72, 55], [50, 57], [40, 92], [61, 93]], [[0, 1], [1, 2], [1, 3], [2, 4], [3, 5], [1, 6], [6, 7], [6, 8]]],
  Delay: [[[50, 8], [80, 20], [93, 50], [80, 80], [50, 92], [20, 80], [7, 50], [20, 20], [50, 50], [79, 47], [69, 54]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0], [8, 9], [8, 10]]],
  'Cabin crew': [[[26, 26], [78, 27], [77, 76], [27, 77], [12, 13], [35, 93], [68, 92], [27, 50], [78, 51]], [[0, 1], [1, 8], [8, 2], [2, 3], [3, 7], [7, 0], [0, 4], [3, 5], [2, 6], [7, 8]]],
};
function constellation(g, name, x, y, s, ink, bold = 1) {
  const [stars, lines] = SIGNS[name] || SIGNS.Transit, at = i => [x + (stars[i][0] - 50) * s / 100, y + (stars[i][1] - 50) * s / 100]; g.strokeStyle = ink;
  g.fillStyle = ink; g.globalAlpha = .55; g.lineWidth = Math.max(.6, s * .0052) * bold; g.beginPath();
  for (const [a, b] of lines) {
    const [ax, ay] = at(a), [bx, by] = at(b), l = Math.hypot(bx - ax, by - ay), k = Math.min(.3, s * .035 / l); g.moveTo(ax + (bx - ax) * k, ay + (by - ay) * k);
    g.lineTo(bx - (bx - ax) * k, by - (by - ay) * k);
  }
  g.stroke(); g.globalAlpha = 1;
  stars.forEach((_, i) => {
    const [a, b] = at(i), r = s * [.030, .019, .024, .016, .021][i % 5] * bold; g.beginPath();
    for (let k = 0; k < 8; k++) { const t = k * Math.PI / 4, q = k & 1 ? r * .30 : r; g.lineTo(a + Math.cos(t) * q, b + Math.sin(t) * q); }
    g.closePath(); g.fill();
  });
}
export class Magazine {
  constructor(d) {
    this.d = d; const stars = d.kind === 'stars'; this.seed = seedOf(stars ? d.title : d.across[1]); this.puzzle = stars ? null : crossword(d.across[1], d.down[1], this.seed);
  }
  layout(W, H) {
    const s = shape(W, H), up = s === 'tall', P = this.P = LEAF[s], size = room(W, H, P.w, P.h, { share: P.share, show: .95, text: P.text, least: 12.6 });
    return { ...size, curl: .10, grip: .62, tilt: up ? .9 : 1.5, from: up ? -6 : 9, side: P.side };
  }
  art(g, scale) {
    const { w, h } = this.P, sheet = () => { g.beginPath(); g.moveTo(0, 0); g.lineTo(w - 5, 0); g.quadraticCurveTo(w, 0, w, 5); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); };
    g.save(); for (let i = 3; i > 0; i--) { g.fillStyle = i & 1 ? '#d5d6d3' : '#b9bab8'; g.fillRect(6, i * .9, w - 6 + i * .1, h); }
    sheet(); stock(g, '#fdfdfc', .74); g.save(); g.clip(); this.d.kind === 'stars' ? this.stars(g, scale) : this.cross(g, scale);
    // folded back on itself: the page comes round the fold on the left, and shines where it faces the lamps
    shade(g, 0, 0, 74, h, [[0, 'rgba(20,24,34,.42)'], [.10, 'rgba(20,24,34,.16)'], [.34, 'rgba(20,24,34,.05)'], [1, 'rgba(20,24,34,0)']]); g.save();
    g.globalCompositeOperation = 'source-atop'; g.translate(w * .2, 0); g.transform(1, 0, -.34, 1, 0, 0);
    g.fillStyle = fade(g, 0, 0, 250, 0, [0, 'rgba(255,255,255,0)'], [.42, 'rgba(255,255,255,.17)'], [.56, 'rgba(255,255,255,.20)'], [1, 'rgba(255,255,255,0)']);
    g.fillRect(0, 0, 250, h); g.restore();
    crease(g, w - 62, 0, w, 74, { soft: 12, k: .7 }); g.restore(); g.lineWidth = .9; g.strokeStyle = 'rgba(40,44,54,.35)'; sheet(); g.stroke(); g.restore();
  }
  /** Name of the magazine, name of the page. */
  head(g, title, y, c = NAVY, ruled = true) {
    const { w, x } = this.P, o = { weight: 700, italic: true, color: c }; type(g, 'Meridian', x, 34, 23, o);
    const n = type(g, '31', w - 30, 33, 15, sans(700, { color: c, align: 'right' })); type(g, 'The art of waiting', w - 42 - n, 33, 13, sans(500, { color: c, align: 'right' }));
    g.fillStyle = c; if (ruled) g.fillRect(x, 43, w - x - 30, 1.2); if (title) type(g, title, x - 2, y, 43, { weight: 700, color: c });
  }
  cross(g, scale) {
    const { w, h, x, grid: gx, cell, top, text } = this.P, d = this.d, q = this.puzzle, size = cell * N, tall = this.P === LEAF.tall, low = this.P === LEAF.low, seed = this.seed;
    print(g, scale, k => {
      this.head(k, 'Crossword', top - 18); type(k, 'No. 314', w - 30, top - 18, 16, sans(500, { color: SKY, align: 'right' })); k.fillStyle = INK;
      k.fillRect(gx - 1.6, top - 1.6, size + 3.2, size + 3.2); k.globalCompositeOperation = 'destination-out';
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) if (!q.black[a][b]) k.fillRect(gx + b * cell + .6, top + a * cell + .6, cell - 1.2, cell - 1.2);
      k.globalCompositeOperation = 'source-over';
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) if (q.no[a][b]) type(k, String(q.no[a][b]), gx + b * cell + 2.6, top + a * cell + cell * .30, cell * .27, sans(500, { color: INK }));
      // the clues: two can be read, the others are only there
      const cx = tall ? x : gx + size + 24, cw = tall ? (w - x - 30 - 22) / 2 : w - 30 - cx;
      const other = (no, X, Y, s, lines) => {
        type(k, String(no), X, Y, 7.6, sans(700)); smallPrint(k, X + 15, Y, cw - 15, lines, 8.4, s, { start: false, size: 7.4, ragged: true }); return Y + 4.4 + lines * 8.4;
      };
      const list = (name, at, clue, X, Y, end, s) => {
        type(k, name, X, Y, 17, sans(700, { color: NAVY })); Y += 17;
        const lines = wrap(clue, text, cw - 27, sans(500)), high = lines.length * text * 1.26 + 12, before = tall || low ? 0 : Math.max(0, Math.min(4, Math.floor((end - Y - high) / 2 / 21)));
        for (let i = before; i > 0; i--) Y = other(Math.max(1, at - i), X, Y, s + i, 2);
        Y += before ? 9 : 6; type(k, String(at), X, Y, text, sans(700));
        for (const l of lines) { type(k, l, X + 27, Y, text, sans(500, { max: cw - 26 })); Y += text * 1.26; }
        Y -= 3;
        for (let i = 1; Y + 8 < end && at + i * 2 < 22; i++) { const n = Y + 17 < end ? 1 + (i + s) % 2 : 1; Y = other(at + i * 2, X, Y, s + 9 + i, n); }
      };
      if (tall) {
        const y = top + size + 28; list('Across', q.a.no, d.across[0], cx, y, h, seed % 50); list('Down', q.d.no, d.down[0], cx + cw + 22, y, h, seed % 50 + 30);
      } else {
        const long = c => wrap(c, text, cw - 27, sans(500)).length, half = top + 12 + (low ? 46 + long(d.across[0]) * text * 1.26 : size * (long(d.across[0]) >= long(d.down[0]) ? .52 : .46));
        list('Across', q.a.no, d.across[0], cx, top + 12, half - 18, seed % 50); list('Down', q.d.no, d.down[0], cx, half + 8, top + size + 2, seed % 50 + 30);
      }
      if (!tall) { k.fillStyle = NAVY; k.fillRect(x, top + size + 26, w - x - 30, 1.2); type(k, 'Spot the difference', x, top + size + 54, 22, { weight: 700, color: NAVY }); }
    }, { cover: 1.17, seed: 11, alpha: .97 });
    if (!tall) {
      const y = top + size + 68, pw = (w - x - 30 - 16) / 2;
      [17, 6.4].forEach((near, i) => { photograph(g, 'hall', x + i * (pw + 16), y, pw, pw * .70, { how: [near] }); });
      print(g, scale, k => {
        smallPrint(k, x, y + pw * .70 + 13, w - x - 30, 3, 8.6, 77, { start: false, size: 7.4 }); k.save(); k.translate(w - 30, h - 22); k.rotate(Math.PI);
        smallPrint(k, 0, 0, 150, 2, 7, 5, { start: false, size: 6 }); k.restore();
      }, { cover: 1.06 });
    }
    // somebody has been here before
    print(g, scale, k => {
      const put = (ch, a, b, i) => write(k, ch, gx + (b + .5) * cell - 1, top + (a + .84) * cell, cell * .60, { align: 'center', seed: seed % 61 + i, weight: 1.3, slope: .06 });
      [...d.across[1]].forEach((ch, i) => put(ch, q.a.r, q.a.c + i, i));
      [...d.down[1]].forEach((ch, i) => { if (q.d.r + i !== q.a.r) put(ch, q.d.r + i, q.d.c, i + 20); });
      tick(k, x + wide('Crossword', 43, { weight: 700 }) + 16, top - 21, 22, { seed: 3 });
    }, { cover: 1.08, alpha: .95 });
  }
  stars(g, scale) {
    const { w, x, sky } = this.P, tall = this.P === LEAF.tall, d = this.d, r = rng(this.seed);
    g.fillStyle = fade(g, 0, 0, w * .3, sky, [0, '#0d1738'], [.6, '#1b2c62'], [1, '#33508f']); g.fillRect(0, 0, w, sky);
    g.save(); g.beginPath(); g.rect(0, 0, w, sky); g.clip(); g.strokeStyle = 'rgba(190,210,244,.15)'; g.lineWidth = .8; const px = w * .30, py = sky * 1.5;
    for (let i = 1; i < 9; i++) { g.beginPath(); g.arc(px, py, i * 74, 0, 7); g.stroke(); }
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * 6.283; g.beginPath(); g.moveTo(px + Math.cos(a) * 74, py + Math.sin(a) * 74); g.lineTo(px + Math.cos(a) * 800, py + Math.sin(a) * 800); g.stroke();
    }
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(232,238,255,${r.range(.15, .8)})`; const q = r() ** 4 * 1.5 + .45; g.beginPath(); g.arc(r() * w, r() * sky, q, 0, 7); g.fill();
    }
    constellation(g, d.title, w * .56, sky * .54, Math.min(sky, 300) * .78, '#f3f6ff', sky < 200 ? 1.4 : 1); g.restore(); this.head(g, '', 0, '#e9eefc', false);
    print(g, scale, k => {
      type(k, d.title, x - 2, sky + 58, 50, { weight: 700, color: NAVY, max: w - x - 30 }); const size = tall ? 22 : 23.5; let y = sky + 98;
      for (const s of wrap(d.text, size, w - x - 34)) { type(k, s, x, y, size); y += size * 1.38; }
      y += 8; k.fillStyle = NAVY; k.fillRect(x, y - 16, w - x - 30, 1.2);
      const others = Object.keys(SIGNS).filter(n => n !== d.title), cols = tall ? 2 : 3, gap = 20, cw = (w - x - 30 - gap * (cols - 1)) / cols;
      others.forEach((n, i) => {
        const X = x + (i % cols) * (cw + gap), Y = y + 12 + (i / cols | 0) * 108; k.save(); constellation(k, n, X + 17, Y + 9, 36, SKY, 1.5); k.restore();
        type(k, n, X + 42, Y + 14, 15, { weight: 700, color: NAVY, max: cw - 42 }); smallPrint(k, X, Y + 42, cw, 6, 8.6, this.seed % 90 + i, { start: false, size: 7.5 });
      });
    }, { cover: 1.17, seed: 11, alpha: .97 });
  }
  words() {
    const d = this.d, name = 'A page of Meridian, the in-flight magazine.'; if (d.kind === 'stars') return `${name} Your stars. ${d.title}: ${d.text}`;
    const q = this.puzzle, tell = (no, way, [clue, answer]) => `${no} ${way}: ${clue.replace(/ \((\d+)\)$/, ', $1 letters')}. Somebody has written in ${answer.toLowerCase()}.`;
    return `${name} A crossword. ${tell(q.a.no, 'across', d.across)} ${tell(q.d.no, 'down', d.down)}`;
  }
}
