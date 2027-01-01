// What the things to read are made with: type that is as wide as it says, even columns, print too small to read, folds, light.
// Card stock, worn ink and bar codes come from paper.js, handwriting from pen.js.
import { MONO, SANS } from '../core/fonts.js';
import { hash, rng } from '../core/rng.js';
import { canvas, paperTile, wearInk } from './paper.js';
import { write, writeWidth } from './pen.js';

/** The one typeface here that does not travel with the game: whatever the system has. Nothing may assume how wide it is. */
export const SERIF = "Georgia, 'Times New Roman', Times, serif";

/** The two faces that do travel with the game, as options for type(). */
export const sans = (weight = 500, o) => ({ family: SANS, weight, ...o }), mono = (weight = 700, o) => ({ family: MONO, weight, ...o });
/** The same words always wear, crease and scribble in the same way. */
export const seedOf = s => hash(...Array.from(s, c => c.charCodeAt(0)));

/* ---------------------------------------------------------------- type ------------------------------------------------------ */

// Letters are measured and set at one large size and scaled down. At reading sizes some browsers round every advance to a whole
// pixel, and in a justified column that shows.
const EM = 100, OURS = /([\u221e\u25c6])/, OWN = { '\u221e': 1, '\u25c6': .66 };                     // two signs a system typeface may lack: drawn here
const STOPS = /([.,:;])/;                                                   // B612 Mono sets these hard to the left of their cell, which reads "3: 14"
let ruler;
const face = o => `${o.italic ? 'italic ' : ''}${o.weight || 400} ${EM}px ${o.family || SERIF}`, serif = o => !o.family || o.family === SERIF;
function span(g, s, own) { if (!own || !OURS.test(s)) return g.measureText(s).width; let w = 0; for (const p of s.split(OURS)) w += OWN[p] ? OWN[p] * EM : g.measureText(p).width; return w; }
/** Width of a line of type in points. o: { weight, family, italic, track (in ems) } */
export function wide(str, size, o = {}) { const g = ruler ||= canvas(1, 1).getContext('2d'); g.font = face(o); return (span(g, str, serif(o)) / EM + (o.track || 0) * str.length) * size; }
/** ∞, as light or as bold as the letters around it. */
function loop(g, x, w, bold) {
  const cx = x + w / 2, cy = -EM * .24, a = w * .43, b = EM * (bold ? .30 : .27); g.lineWidth = EM * (bold ? .115 : .062); g.strokeStyle = g.fillStyle; g.beginPath();
  for (let i = 0; i <= 64; i++) {
    const t = i / 64 * 6.28319, q = 1 + Math.sin(t) ** 2; g.lineTo(cx + a * Math.cos(t) / q, cy + b * 1.9 * Math.sin(t) * Math.cos(t) / q);
  }
  g.closePath(); g.stroke();
}
/** Letters that need no help, and those that do. Returns where the next one goes. */
function run(g, s, x, o) {
  if (o.family === MONO && STOPS.test(s)) {
    for (const p of s.split(STOPS)) {
      if (!p) continue; const m = g.measureText(p); g.fillText(p, STOPS.test(p) ? x + (m.width - m.actualBoundingBoxRight + m.actualBoundingBoxLeft) / 2 : x, 0); x += m.width;
    }
    return x;
  }
  if (!serif(o) || !OURS.test(s)) { g.fillText(s, x, 0); return x + g.measureText(s).width; }
  for (const p of s.split(OURS)) {
    if (!p) continue; const w = OWN[p] * EM;
    if (!w) { g.fillText(p, x, 0); x += g.measureText(p).width; } else {
      if (p === '\u221e') loop(g, x, w, o.weight > 500); else {
        g.beginPath(); g.moveTo(x + w / 2, -EM * .74); g.lineTo(x + w * .93, -EM * .33); g.lineTo(x + w / 2, EM * .08); g.lineTo(x + w * .07, -EM * .33); g.fill();
      }
      x += w;
    }
  }
  return x;
}
/** One line of type on baseline y. Too long for `max`, it is condensed a little and then set smaller, as a compositor would. Returns its width. */
export function type(g, str, x, y, size, o = {}) {
  let w = wide(str, size, o), squeeze = 1; if (w > o.max) { squeeze = Math.max(.92, o.max / w); if (w * squeeze > o.max) { size *= o.max / (w * squeeze); w = o.max / squeeze; } w *= squeeze; }
  g.save(); if (o.color) g.fillStyle = o.color; g.font = face(o); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.translate(o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x, y); g.scale(size / EM * squeeze, size / EM);
  if (!o.track) run(g, str, 0, o); else {                                     // tracked, but still kerned
    let at = 0; const s = [...str]; s.forEach((c, i) => { run(g, c, at, o); at += (s[i + 1] ? span(g, c + s[i + 1], serif(o)) - span(g, s[i + 1], serif(o)) : 0) + o.track * EM; });
  }
  g.restore(); return w;
}
/** Break a paragraph into ragged lines no longer than `max`. */
export function wrap(str, size, max, o) {
  const out = []; let cur = '';
  for (const word of str.split(' ')) { const next = cur ? `${cur} ${word}` : word; if (cur && wide(next, size, o) > max) { out.push(cur); cur = word; } else cur = next; }
  if (cur) out.push(cur); return out;
}
/** The same number of lines, as equal in length as they get: for headlines. */
export function even(str, size, max, o) {
  const n = wrap(str, size, max, o).length; let lo = max / n * .8, hi = max;
  if (n > 1) for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (wrap(str, size, mid, o).length > n) lo = mid; else hi = mid; }
  return wrap(str, size, hi, o);
}
/** The largest size at which a headline fits into so many lines. { size, lines } */
export function headline(str, max, most, lines, o) {
  let size = most; while (size > 8 && (wrap(str, size, max, o).length > lines || wrap(str, size, max, o).some(l => wide(l, size, o) > max))) size *= .97;
  return { size, lines: even(str, size, max, o) };
}

/**
 * Paragraphs as justified lines. The breaks are chosen for the whole paragraph at once, so that no line has to pay for the one before.
 * Returns [{ words, ws, x, gap, track, first, last }]: x is the indent, gap the space between words, track what is added between letters.
 */
export function compose(paragraphs, size, measure, o = {}) {
  const out = [], space = wide('n n', size, o) - wide('nn', size, o), { indent = size * 1.1, lead = 0 } = o;
  paragraphs.forEach((p, k) => {
    const words = p.split(' '), ws = words.map(w => wide(w, size, o)), n = words.length, cost = [0], from = [0], inset = k || lead ? (k ? indent : lead) : 0;
    for (let j = 1; j <= n; j++) {
      cost[j] = Infinity; let w = 0;
      for (let i = j - 1; i >= 0; i--) {
        w += ws[i]; const room = measure - (i ? 0 : inset), gaps = j - i - 1, slack = room - w - gaps * space; if (slack < -gaps * space * .28 && gaps) break;
        const r = gaps ? slack / gaps / space : 9, c = cost[i] + (j === n && slack > 0 ? (gaps ? 0 : 6) : (gaps ? Math.abs(r) ** 2.4 * (r < 0 ? 5 : 1) : 90)) + .2;
        if (c < cost[j]) { cost[j] = c; from[j] = i; }
      }
    }
    const lines = []; for (let j = n; j > 0; j = from[j]) lines.unshift([from[j], j]);
    lines.forEach(([a, b], i) => {
      const x = i ? 0 : inset, part = words.slice(a, b), w = ws.slice(a, b).reduce((s, v) => s + v, 0), last = i === lines.length - 1, gaps = Math.max(1, b - a - 1);
      // some of what is over goes between the letters, where nobody sees it
      const letters = part.reduce((s, v) => s + v.length, 0), slack = measure - x - w - gaps * space;
      const track = last ? 0 : Math.max(-.012, Math.min(.026, slack * .5 / letters / size)), gap = last && slack > 0 ? space : (measure - x - w - letters * track * size) / gaps;
      out.push({ words: part, ws: ws.slice(a, b).map((v, k) => v + part[k].length * track * size), x, gap, track, first: i === 0, last });
    });
  });
  return out;
}
/** Set composed lines from baseline y downwards. Returns the next baseline. */
export function setLines(g, lines, x, y, size, leading, o = {}) {
  for (const l of lines) {
    let at = x + l.x; const p = l.track ? { ...o, track: l.track } : o; l.words.forEach((w, i) => { type(g, w, at, y, size, p); at += l.ws[i] + l.gap; }); y += leading;
  }
  return y;
}

/* ---------------------------------------------------------------- handwriting ------------------------------------------------ */

/** Handwriting no wider than `max`, in at most so many lines, smaller only if it has to be. o: see write() in pen.js. Returns the last baseline. */
export function scrawl(g, text, x, y, size, max, { leading = 1.45, lines = 3, seed = 1, ...o } = {}) {
  const fits = s => writeWidth(s, size) <= max, split = () => {
    const out = []; let cur = ''; for (const w of text.split(' ')) { const t = cur ? `${cur} ${w}` : w; if (cur && !fits(t)) { out.push(cur); cur = w; } else cur = t; } return [...out, cur];
  };
  let rows = split(); while (size > 12 && (rows.length > lines || !rows.every(fits))) { size *= .95; rows = split(); }
  rows.forEach((row, i) => write(g, row, x + (i ? size * .2 : 0), y + i * size * leading, size, { seed: seed + i, ...o })); return y + (rows.length - 1) * size * leading;
}

/* ---------------------------------------------------------------- print too small to read ------------------------------------- */

// Each letter is a few strokes in units of the x-height: [width, [x, y, w, h], …]. From where a reader holds it, it is print; nobody can
// find a word in it.
const S = .17, LOWER = [
  /* o */ [.92, [0, 0, S, 1], [.62, 0, S, 1], [.1, 0, .6, S], [.1, 1 - S, .6, S]], /* n */ [.94, [0, 0, S, 1], [.62, .1, S, .9], [.1, 0, .55, S]],
  /* u */ [.94, [0, 0, S, .9], [.62, 0, S, 1], [.1, 1 - S, .55, S]], /* i */ [.36, [0, 0, S, 1], [0, -.38, S, .2]], /* l */ [.36, [0, -.55, S, 1.55]],
  /* d */ [.95, [0, 0, S, 1], [.62, -.55, S, 1.55], [.1, 0, .6, S], [.1, 1 - S, .6, S]], /* h */ [.95, [0, -.55, S, 1.55], [.62, .1, S, .9], [.1, 0, .55, S]],
  /* p */ [.95, [0, 0, S, 1.5], [.62, 0, S, 1], [.1, 0, .6, S], [.1, 1 - S, .6, S]], /* y */ [.94, [0, 0, S, .9], [.62, 0, S, 1.5], [.1, 1 - S, .55, S], [.1, 1.34, .55, S]],
  /* m */ [1.36, [0, 0, S, 1], [.54, .1, S, .9], [1.06, .1, S, .9], [.1, 0, .95, S]], /* e */ [.78, [0, 0, S, 1], [.1, 0, .5, S], [.1, .42, .5, S], [.1, 1 - S, .5, S], [.48, 0, S, .55]],
  /* a */ [.82, [.5, 0, S, 1], [.06, 0, .5, S], [0, .5, S, .4], [.06, .42, .5, S], [.06, 1 - S, .5, S]],
  /* s */ [.68, [.05, 0, .45, S], [.05, .42, .45, S], [.05, 1 - S, .45, S], [0, .1, S, .35], [.4, .5, S, .4]],
  /* t */ [.5, [.1, -.35, S, 1.3], [0, 0, .42, S]], /* r */ [.58, [0, 0, S, 1], [.1, 0, .38, S]], /* c */ [.8, [.1, 0, .5, S], [0, 0, S, 1], [.1, 1 - S, .5, S]],
];
const UPPER = [
  /* H */ [1.1, [0, -.5, S, 1.5], [.74, -.5, S, 1.5], [.1, .1, .7, S]], /* E */ [.9, [0, -.5, S, 1.5], [.1, -.5, .6, S], [.1, .12, .46, S], [.1, 1 - S, .6, S]],
  /* T */ [1, [.38, -.5, S, 1.5], [0, -.5, .92, S]], /* D */ [1.1, [0, -.5, S, 1.5], [.76, -.3, S, 1.1], [.1, -.5, .62, S], [.1, 1 - S, .62, S]],
  /* P */ [.95, [0, -.5, S, 1.5], [.1, -.5, .58, S], [.1, .2, .58, S], [.62, -.4, S, .6]],
];
const POINT = [.4, [.02, 1 - S, S, S]], COMMA = [.4, [.02, 1 - S, S, .36]];
// how often a page needs each of the sixteen
const USUAL = [0, 0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 6, 6, 7, 8, 9, 10, 10, 10, 10, 11, 11, 11, 12, 12, 13, 13, 13, 14, 14, 15];
/** Columns of it: `lines` lines of `w` points, `pitch` apart, the first on baseline y. */
export function smallPrint(g, x, y, w, lines, pitch, seed, { size = pitch * .84, color = 'rgba(28,27,25,.66)', start = true, end = true, ragged = false } = {}) {
  const r = rng(seed), h = size * .47, ink = g.fillStyle; g.fillStyle = color; g.beginPath(); let left = r.int(3, 8), fresh = start, capital = start;
  for (let n = 0; n < lines; n++) {
    const close = left === 0 || (end && n === lines - 1), full = close ? w * r.range(.25, .8) : ragged ? w * r.range(.86, 1) : w, words = [], from = fresh ? size * 1.1 : 0;
    let at = from; fresh = false;
    while (at < full - size) {
      const word = [], count = r.pick([1, 2, 2, 3, 3, 3, 4, 4, 5, 6, 7, 9]), last = close && at + size * 4 > full; let u = 0;
      for (let i = 0; i < count; i++) { const s = (capital || r() < .012) && i === 0 ? r.pick(UPPER) : LOWER[r.pick(USUAL)]; word.push([u, s]); u += s[0] * h; }
      capital = false; const stop = last ? 0 : r();
      if (last || stop < .17) { const s = last || stop < .09 ? POINT : COMMA; word.push([u, s]); u += s[0] * h; capital = s === POINT; }
      words.push([at, word, u]); at += u + h * .66;
    }
    const natural = at - h * .66 - from, k = close || ragged ? Math.min(1, (w - from) / natural) : (w - from) / natural;               // every full line ends at the margin
    for (const [a, word] of words) for (const [u, s] of word) for (let i = 1; i < s.length; i++) {
      const q = s[i]; g.rect(x + from + (a - from + u + q[0] * h) * k, y + n * pitch - h + q[1] * h, q[2] * h * k, q[3] * h);
    }
    if (close) { left = r.int(3, 9); fresh = capital = true; } else left--;
  }
  g.fill(); g.fillStyle = ink;
}

/* ---------------------------------------------------------------- light and paper --------------------------------------------- */

/** A gradient from one point to another: [where, colour], … */
export const fade = (g, x0, y0, x1, y1, ...stops) => { const l = g.createLinearGradient(x0, y0, x1, y1); for (const [at, c] of stops) l.addColorStop(at, c); return l; };

/** Fill the current path with card stock: bleached (white 0..1) and then dyed, if need be. */
export function stock(g, tint, white = 0) {
  g.save(); g.fillStyle = g.createPattern(paperTile(), 'repeat'); g.fill(); if (white) { g.fillStyle = `rgba(255,255,255,${white})`; g.fill(); }
  if (tint) { g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fill(); }
  g.restore();
}
/** Print on a layer of its own, so that the ink can wear before it meets the paper. draw(k) works in the same points. */
export function print(g, scale, draw, { cover = 1.02, seed = 11, alpha = .96 } = {}) {
  const { width, height } = g.canvas, ink = canvas(width, height), k = ink.getContext('2d'); k.setTransform(g.getTransform()); draw(k); if (cover) wearInk(k, cover, seed, scale);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'multiply'; g.globalAlpha = alpha; g.drawImage(ink, 0, 0); g.restore(); ink.width = ink.height = 1;
}
/** A fold that has been opened again, seen by light from above: one side of the ridge catches it, the other turns away. */
export function crease(g, x0, y0, x1, y1, { soft = 18, k = 1 } = {}) {
  const l = Math.hypot(x1 - x0, y1 - y0); g.save(); g.globalCompositeOperation = 'source-atop'; g.translate(x0, y0); g.rotate(Math.atan2(y1 - y0, x1 - x0));
  g.fillStyle = fade(g, 0, -soft, 0, 0, [0, 'rgba(255,253,246,0)'], [1, `rgba(255,253,246,${.20 * k})`]); g.fillRect(0, -soft, l, soft);
  g.fillStyle = fade(g, 0, 0, 0, soft, [0, `rgba(58,46,28,${.17 * k})`], [1, 'rgba(58,46,28,0)']); g.fillRect(0, 0, l, soft);
  g.fillStyle = `rgba(255,253,246,${.42 * k})`; g.fillRect(0, -.8, l, .9); g.fillStyle = `rgba(58,46,28,${.20 * k})`; g.fillRect(0, .2, l, .8); g.restore();
}
/** Shade or shine over a part of the sheet, from left to right (or from top to bottom): the curve into a spine, the roll of an edge. */
export function shade(g, x, y, w, h, stops, across = true) {
  g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = across ? fade(g, x, 0, x + w, 0, ...stops) : fade(g, 0, y, 0, y + h, ...stops); g.fillRect(x, y, w, h); g.restore();
}
/** What a machine printed in capitals, as somebody would say it. */
export const spoken = s => {
  s = s.replace(/(\d) M\b/g, '$1 metres').split(/\s+/).map(w => (/\d/.test(w) ? w : w.toLowerCase())).join(' ').replace(/([.?!] )([a-z])/g, (_, a, c) => a + c.toUpperCase());
  return s[0].toUpperCase() + s.slice(1);
};
/** The three ways a window can be: 'wide', 'low' (a telephone held sideways) or 'tall' (held upright). */
export const shape = (W, H) => (W / H < 1.05 ? 'tall' : H < 470 ? 'low' : 'wide');
/**
 * How large a thing of w x h points may be in a window of W x H: as high as the captions above it allow (on upright telephones they sit
 * lower), never wider than its share, and if `text` points would come out below `least` pixels, larger and deeper in the hand.
 */
export function room(W, H, w, h, { share = .84, show = .95, high = shape(W, H) === 'tall' ? .83 : .89, most = 1600, text = 0, least = 12 } = {}) {
  let s = Math.min(W * share / w, H * high / show / h, most / w); if (text && s * text < least) { s = Math.min(least / text, W * share / w); show = Math.min(show, H * high / (s * h)); }
  return { w, h, width: w * s, show };
}
