// Card stock, worn ink and bar codes: the raw materials of everything in the interface that is printed.
// All of it is generated once from seeded noise, so nothing is downloaded and every run gets the same sheet.
import { rng } from '../core/rng.js';
import { COLOR } from './theme.js';

const TILE = 256;
export function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

/**
 * Soft periodic noise for a whole tile. Every wave has whole-number frequencies: the tile then repeats without a seam,
 * and on whole pixels a wave only ever takes TILE different values, so it is a table (a sine per pixel took 120 ms).
 */
function waves(r, count, maxFreq) {
  const sum = new Float32Array(TILE * TILE), table = new Float32Array(TILE), norm = 1 / Math.sqrt(count / 2);
  for (let n = 0; n < count; n++) {
    const a = r.int(-maxFreq, maxFreq), b = r.int(1, maxFreq), phase = r.range(0, 6.283), k = r.range(.5, 1) * norm;
    for (let i = 0; i < TILE; i++) table[i] = k * Math.sin(i * 6.28318 / TILE + phase);
    for (let j = 0, at = 0; j < TILE; j++) for (let i = 0; i < TILE; i++, at++) sum[at] += table[a * i + b * j & TILE - 1];
  }
  return sum;
}

let stock;
/** One seamless tile of uncoated card: a little mottling from the pulp, fine tooth, a few stray fibres. */
export function paperTile() {
  if (stock) return stock;
  const c = canvas(TILE, TILE), x = c.getContext('2d'), img = x.createImageData(TILE, TILE), d = img.data, r = rng(314);
  const base = [1, 3, 5].map(i => parseInt(COLOR.paper.slice(i, i + 2), 16)), cloud = waves(r, 14, 9);
  for (let i = 0, k = 0; i < cloud.length; i++, k += 4) {
    const v = cloud[i] * .9 + (r() + r() - 1) * 5;
    d[k] = base[0] + v; d[k + 1] = base[1] + v; d[k + 2] = base[2] + v * 1.15; d[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  x.lineWidth = .55; x.lineCap = 'round';
  for (let n = 0; n < 95; n++) {
    const px = r() * TILE, py = r() * TILE, a = r() * 6.283, len = r.range(4, 15), bend = r.range(-5, 5);
    x.strokeStyle = r() < .62 ? `rgba(92,78,56,${r.range(.05, .16)})` : `rgba(255,253,246,${r.range(.25, .55)})`;
    for (const ox of [-TILE, 0, TILE]) for (const oy of [-TILE, 0, TILE]) {
      const X = px + ox, Y = py + oy; if (X < -20 || Y < -20 || X > TILE + 20 || Y > TILE + 20) continue;
      x.beginPath(); x.moveTo(X, Y); x.quadraticCurveTo(X + Math.cos(a) * len / 2 - Math.sin(a) * bend, Y + Math.sin(a) * len / 2 + Math.cos(a) * bend, X + Math.cos(a) * len, Y + Math.sin(a) * len); x.stroke();
    }
  }
  return stock = c;
}
let stockURL;
/** The same tile for CSS backgrounds. */
export const paperURL = () => stockURL ||= `url(${paperTile().toDataURL('image/png')})`;

const wear = new Map();
/** Alpha noise that eats into ink. `cover` 0..1 is how much of the ink survives; low values look like a dry stamp pad. */
export function wearTile(cover, seed = 1) {
  const key = cover + ':' + seed; if (wear.has(key)) return wear.get(key);
  const c = canvas(TILE, TILE), x = c.getContext('2d'), img = x.createImageData(TILE, TILE), d = img.data, r = rng(seed * 7919);
  const press = waves(r, 9, 5), blot = waves(r, 26, 34);
  for (let i = 0, k = 3; i < press.length; i++, k += 4) {
    const v = press[i] * .30 + blot[i] * .20 + (r() + r() + r() - 1.5) * .62;             // pressure, blotting, tooth of the paper
    d[k] = 255 * Math.min(1, Math.max(0, (v + .62 - cover * 1.24) * 1.9));
  }
  x.putImageData(img, 0, 0); wear.set(key, c); return c;
}
/** Remove ink from everything already drawn on `ctx` (device pixels), so print looks printed. */
export function wearInk(ctx, cover, seed, scale = 1) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'destination-out';
  const p = ctx.createPattern(wearTile(cover, seed), 'repeat'); p.setTransform(new DOMMatrix([scale, 0, 0, scale, 0, 0]));
  ctx.fillStyle = p; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore();
}

// Code 128: every symbol is six alternating bar and space widths.
const CODE128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 '
  + '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 '
  + '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 '
  + '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 '
  + '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 '
  + '114131 311141 411131 211412 211214 211232 2331112').split(' ');
const START_B = 104, STOP = 106;
/** Real bars for real text (it scans). Returns { width, bars: [[x, w], …] } in modules. */
export function barcode(text) {
  const codes = [START_B, ...Array.from(text, ch => ch.charCodeAt(0) - 32)];
  codes.push(codes.reduce((sum, c, i) => sum + c * Math.max(1, i), 0) % 103, STOP);
  const bars = []; let x = 0;
  for (const c of codes) Array.from(CODE128[c], (w, i) => { if (i % 2 === 0) bars.push([x, +w]); x += +w; });
  return { width: x, bars };
}
/** What the airport has to say to anyone who scans it. */
export const BARCODE_TEXT = 'YOU ARE STILL HERE';
