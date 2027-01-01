// Artwork for every lit sign: turns a plain description ("spec") into paint on a 2D canvas.
//
// A spec is small, JSON-able data, so two signs that say the same thing can share one piece of artwork. Painters work in
// millimetres on a face of W x H, origin top left. They paint what is printed on the acrylic (or shown on the screen); the tubes
// behind it, the dust, the reflections and the brightness belong to the shader in signs.js.
//
// Alpha carries one extra fact: parts painted with 50 % alpha blink (the cursor on an otherwise empty screen). Thinner still, from 43 %
// down to 12 %, they blink later: up to a whole beat, so that several of them can run one after the other.
import { SANS, MONO } from '../core/fonts.js';
import { rng } from '../core/rng.js';
import { pictogram, arrow, exitFigure, drawPi, drawRoot } from './pictograms.js';
import { TIME } from './lore.js';

export const YELLOW = '#ffc414', INK = '#15130c', CREAM = '#ffe3ae', COCOA = '#3a1c08';
const CAP = .727;                                        // Inter cap height / font size

/* ------------------------------------------------------------------ type ---------------------------------------------------- */

const face = (size, weight, family) => `${weight} ${size}px ${family}`;
// Two characters are drawn by hand: Inter has no pi, and the colon of B612 Mono sits hard left in its cell, which reads "03: 14".
const special = family => (family === SANS ? '\u03C0' : ':');
const specialWidth = (size, family) => size * (family === SANS ? .74 : .65);
function drawSpecial(g, x, size, weight, family) {
  if (family === SANS) return drawPi(g, x, 0, size, weight >= 600);
  const d = size * (weight >= 600 ? .19 : .148), cx = x + size * .325;
  for (const y of [-.07, -.42]) { g.beginPath(); g.arc(cx, y * size - d * .12, d / 2, 0, 7); g.fill(); } return size * .65;
}
export function measure(g, str, size, { weight = 700, family = SANS, track = 0 } = {}) {
  g.font = face(size, weight, family); const parts = str.split(special(family)); let w = (parts.length - 1) * specialWidth(size, family);
  for (const part of parts) w += part ? g.measureText(part).width : 0;
  return w + track * size * [...str].length;
}
/**
 * One line of type. Shrinks to `max` by condensing up to 12 % and then by size, the way a sign painter would.
 * align: left | right | center. Returns the width used.
 */
export function text(g, str, x, y, size, o = {}) {
  const { weight = 700, family = SANS, align = 'left', track = 0, max = Infinity, color } = o;
  let w = measure(g, str, size, o), squeeze = 1;
  if (w > max) { squeeze = Math.max(.88, max / w); if (w * squeeze > max) { size *= max / (w * squeeze); w = measure(g, str, size, o); } w *= squeeze; }
  g.save(); if (color) g.fillStyle = color; g.font = face(size, weight, family); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.translate(align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, y); g.scale(squeeze, 1);
  let at = 0;
  str.split(special(family)).forEach((part, k) => {
    if (k) at += drawSpecial(g, at, size, weight, family);
    if (!part) return;
    if (!track) { g.fillText(part, at, 0); at += g.measureText(part).width; return; }
    const chars = [...part];                             // tracked setting keeps the font's kerning pairs
    chars.forEach((c, i) => { g.fillText(c, at, 0); const next = chars[i + 1]; at += (next ? g.measureText(c + next).width - g.measureText(next).width : g.measureText(c).width) + track * size; });
  });
  g.restore(); return w;
}
/** Break a paragraph into lines no wider than `max`. */
export function wrap(g, str, size, max, o) {
  const lines = []; let cur = '';
  for (const word of str.split(' ')) { const next = cur ? `${cur} ${word}` : word; if (cur && measure(g, next, size, o) > max) { lines.push(cur); cur = word; } else cur = next; }
  if (cur) lines.push(cur); return lines;
}

const fill = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
function plate(g, c, x, y, w, h, r) { g.fillStyle = c; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); }

/* ------------------------------------------------------------------ yellow signs -------------------------------------------- */

// Acrylic faces come in sheets; long signs show a butt joint. Old vinyl leaves a ghost when it is peeled off.
function acrylic(g, W, H, r, colour, ghost) {
  fill(g, colour, 0, 0, W, H);
  if (ghost) { g.save(); g.globalAlpha = .045; text(g, ghost, W * r.range(.1, .4), H * r.range(.56, .7), H * .36, { color: '#5a3800' }); g.restore(); }
  const sheets = Math.max(1, Math.round(W / 1500));
  for (let k = 1; k < sheets; k++) { const x = W * k / sheets; fill(g, 'rgba(60,36,0,.5)', x - 1.5, 0, 3, H); fill(g, 'rgba(255,244,190,.35)', x + 1.5, 0, 2.5, H); }
}
function assetSticker(g, W, H, tag, colour = 'rgba(40,28,4,.62)') { if (tag) text(g, tag, W - 16, H - 14, Math.min(17, H * .05), { weight: 500, align: 'right', color: colour }); }
const metres = d => (d >= 995 ? `${(d / 1000).toFixed(1)} km` : `${Math.max(1, Math.round(d))} m`);
const side = dir => (/left/.test(dir) ? 'l' : /right/.test(dir) ? 'r' : 'c');

/** Overhead wayfinding. items: [{label, icon, dir, sub}], home: {dir, dist} | null */
function way(g, { W, H, items, home, tag, ghost, seed }) {
  const r = rng(seed); acrylic(g, W, H, r, YELLOW, ghost);
  let x0 = 0, x1 = W;
  if (home) {                                            // the insert is newer than the sign it was fitted into: cream, clean, faintly warm
    const pw = Math.min(W * .4, H * 2.85), left = side(home.dir) === 'l', px = left ? 0 : W - pw, m = H * .17, s = H * .58, y = (H - s) / 2;
    fill(g, CREAM, px, 0, pw, H); const lip = left ? pw : px; fill(g, 'rgba(50,26,4,.75)', lip - 2, 0, 5, H); fill(g, 'rgba(255,250,225,.6)', lip + (left ? -5 : 4), 0, 3, H);
    const dist = metres(home.dist), ts = H * .34, tw = Math.min(measure(g, dist, ts), pw - 2 * m - 2 * s - H * .12), ty = H / 2 + ts * CAP / 2;
    const at = left ? [m, m + s + H * .02, m + 2 * s + H * .1] : [pw - m - s, pw - m - 2 * s - H * .02, pw - m - 2 * s - H * .1 - tw];
    arrow(g, home.dir, px + at[0] + s * .08, y + s * .08, s * .84, COCOA); pictogram(g, 'machine', px + at[1], y - s * .02, s * 1.04, COCOA, CREAM);
    text(g, dist, px + at[2], ty, ts, { max: tw + 1, color: COCOA });
    if (left) x0 = pw; else x1 = W - pw;
  }
  const M = H * .2, avail = x1 - x0 - 2 * M, ps = H * .56, as = H * .5, gap = H * .13, between = H * .42;
  const size = H * .345, subSize = H * .172;
  const block = it => ps + gap + Math.max(measure(g, it.label, size, { track: -.005 }), it.sub ? measure(g, it.sub, subSize) : 0);
  const groups = { l: [], c: [], r: [] }; for (const it of items) groups[side(it.dir)].push(it);
  // width of a group: every new direction gets one arrow, items that share it share the arrow
  const width = list => list.reduce((w, it, k) => w + block(it) + (k ? between : 0) + (k && list[k - 1].dir === it.dir ? 0 : as + gap), 0);
  const wl = width(groups.l), wc = width(groups.c), wr = width(groups.r), full = wl + wc + wr + between * ((wl && 1) + (wc && 1) + (wr && 1) - 1);
  const k = Math.min(1, avail / Math.max(1, full));
  g.save(); g.translate(x0 + M, H / 2); g.scale(k, k);
  const span = avail / k;
  const drawItem = (it, x, right) => {
    const bw = block(it), base = it.sub ? -H * .012 : size * CAP / 2, tx = right ? x + bw - ps - gap : x + ps + gap, align = right ? 'right' : 'left';
    pictogram(g, it.icon, right ? x + bw - ps : x, -ps / 2, ps, INK, YELLOW);
    text(g, it.label, tx, base, size, { track: -.005, align, color: INK });
    if (it.sub) text(g, it.sub, tx, base + subSize * 1.42, subSize, { align, color: INK });              // small type on a lit face has to be bold: the light eats it
    return bw;
  };
  const run = (list, x, right) => {
    const seq = right ? [...list].reverse() : list;
    if (right) x -= width(list);
    (right ? list : seq).forEach((it, n) => {
      const newDir = right ? (n === list.length - 1 || list[n + 1].dir !== it.dir) : (n === 0 || list[n - 1].dir !== it.dir);
      if (n) { fill(g, 'rgba(21,19,12,.85)', x + between / 2 - H * .008, -ps / 2, H * .016, ps); x += between; }
      if (newDir && !right) { arrow(g, it.dir, x, -as / 2, as, INK); x += as + gap; }
      x += drawItem(it, x, right);
      if (newDir && right) { arrow(g, it.dir, x + gap, -as / 2, as, INK); x += as + gap; }
    });
  };
  if (wl) run(groups.l, 0, false);
  if (wr) run(groups.r, span, true);
  if (wc) { const lo = wl ? wl + between : 0, hi = wr ? span - wr - between : span; run(groups.c, wl || wr ? lo + Math.max(0, hi - lo - wc) / 2 : 0, false); }
  g.restore(); assetSticker(g, W, H, tag);
}

/** The big numeral. Everything a font cannot say is handled by `art`. Draws inside x..x+w on baseline y with cap height `cap`. */
function numeral(g, label, x, y, w, cap, align, ink, paper) {
  const str = label.text, natural = label.art ? 0 : measure(g, str, cap / CAP, { track: -.02 }) * .88;
  if (natural > w) { const less = cap * (1 - w / natural); cap -= less; y -= less * .5; }                    // long labels shrink about their middle
  const size = cap / CAP, o = { align, track: -.02, color: ink, max: w }, ox = align === 'center' ? x + w / 2 : x;
  const centreOn = tw => (align === 'center' ? x + (w - tw) / 2 : x);
  switch (label.art) {
    case 'root': { const c = cap * .84, s2 = c / CAP, body = str.slice(1), tw = measure(g, body, s2), sx = centreOn(tw + c * .8); g.strokeStyle = ink; const tx = drawRoot(g, sx, y, c, tw + c * .05); text(g, body, tx, y, s2, { color: ink }); break; }
    case 'frac': { const [a, b] = str.split('/'), s = size * .54, tw = Math.max(measure(g, a, s), measure(g, b, s)) * 1.4, sx = centreOn(tw), mid = y - cap * .53, h = s * CAP; text(g, a, sx + tw / 2, mid - cap * .09, s, { align: 'center', color: ink }); fill(g, ink, sx, mid - cap * .035, tw, cap * .07); text(g, b, sx + tw / 2, mid + cap * .09 + h, s, { align: 'center', color: ink }); break; }
    case 'sup': { const a = str[0], tw = measure(g, a, size), sx = centreOn(tw * 1.5); text(g, a, sx, y, size, { color: ink }); text(g, '2', sx + tw * 1.02, y - cap * .5, size * .5, { color: ink }); break; }
    case 'fallen': {                                     // the eight has tipped over and nobody has picked it up
      const a = measure(g, 'B', size), e = measure(g, '8', size), sx = centreOn(a + cap * 1.06); text(g, 'B', sx, y, size, { color: ink });
      g.save(); g.translate(sx + a + cap * .54, y - e * .46); g.rotate(Math.PI / 2 - .035); text(g, '8', -e / 2, cap / 2, size, { color: ink }); g.restore(); break;
    }
    case 'mirror': { const tw = Math.min(w, measure(g, str, size, { track: -.02 })), sx = centreOn(tw); g.save(); g.translate(sx + tw, 0); g.scale(-1, 1); text(g, str, 0, y, size, { ...o, align: 'left' }); g.restore(); break; }
    case 'tally': {
      const n = +str, step = cap * .155, t = cap * .075, groups = Math.ceil(n / 5), gw = step * 3 + t, tw = groups * (gw + step * 1.6) - step * 1.6; let sx = centreOn(tw);
      for (let left = n; left > 0; left -= 5, sx += gw + step * 1.6) {
        for (let k = 0; k < Math.min(4, left); k++) fill(g, ink, sx + k * step, y - cap, t, cap);
        if (left >= 5) { g.strokeStyle = ink; g.lineWidth = t; g.beginPath(); g.moveTo(sx - step * .55, y - cap * .16); g.lineTo(sx + gw + step * .55, y - cap * .84); g.stroke(); }
      } break;
    }
    case 'overprint': { const tw = cap * 1.3, sx = centreOn(tw); g.save(); g.globalAlpha = .27; for (const c of '0123456789') text(g, c, sx + tw / 2, y, size * 1.04, { align: 'center', color: ink }); g.restore(); break; }
    case 'faded': g.save(); g.globalAlpha = .13; text(g, str, ox, y, size, o); g.restore(); break;
    case 'blank': break;
    default: text(g, str, ox, y, size, o);
  }
}
/** Gate identifier: a black tab with the aeroplane, then the numeral, as large as the box allows. */
function gate(g, { W, H, label, tag, seed, home }) {
  const r = rng(seed); acrylic(g, W, H, r, YELLOW, '');
  const upright = W / H < 1.35, pad = Math.min(W, H) * .1, sub = label.sub;
  if (upright) {
    const tab = H * .2; fill(g, INK, 0, 0, W, tab); text(g, 'Gate', pad, tab * .5 + tab * .5 * CAP / 2, tab * .5, { color: YELLOW });
    g.save(); pictogram(g, 'plane', W - pad - tab * .62, tab * .19, tab * .62, YELLOW, INK); g.restore();
    const cap = Math.min(H * .42, W * .52), y = tab + (H - tab - (sub ? H * .1 : 0)) / 2 + cap / 2; numeral(g, label, pad, y, W - 2 * pad, cap, 'center', INK, YELLOW);
    if (sub) text(g, sub, W / 2, H - pad * .8, H * .062, { align: 'center', color: INK, max: W - pad * 2 });
  } else {
    const tab = Math.min(H * .92, W * .3); fill(g, INK, 0, 0, tab, H); const s = Math.min(tab * .56, H * .46);
    g.save(); g.translate(tab / 2, H * .44); g.rotate(Math.PI / 4); pictogram(g, 'plane', -s / 2, -s / 2, s, YELLOW, INK); g.restore();
    text(g, 'Gate', tab / 2, H * .885, H * .125, { align: 'center', color: YELLOW });
    const x = tab + pad * 1.2, w = W - x - pad, cap = sub ? H * .52 : H * .6, y = sub ? H * .67 : H * .5 + cap / 2;
    numeral(g, label, x, y, w, cap, 'left', INK, YELLOW);
    if (sub) text(g, sub, x + H * .01, H * .875, H * .105, { color: INK, max: w });
  }
  assetSticker(g, W, H, tag);
}

/* ------------------------------------------------------------------ exits, lanes, belts ------------------------------------- */

const GREEN = '#009a4e', LIT = '#f4fff6';
function exit(g, { W, H, pose, dir, word }) {
  fill(g, GREEN, 0, 0, W, H); const wide = W / H > 1.5, s = Math.min(H * .8, wide ? W * .5 : W * .8), m = (H - s) / 2, flip = dir === 'left';
  g.save(); if (flip) { g.translate(W, 0); g.scale(-1, 1); }
  const px = wide ? m * 1.1 : (W - s) / 2, dx = px + s * .56, dw = s * .4;
  const draw = colour => { g.save(); g.translate(px, m); g.scale(s / 100, s / 100); g.fillStyle = g.strokeStyle = colour; exitFigure(g, pose); g.restore(); };
  g.fillStyle = LIT; g.fillRect(dx, m, dw, s);
  draw(LIT); g.save(); g.beginPath(); g.rect(dx, m, dw, s); g.clip(); draw(GREEN); g.restore();             // the figure crosses the threshold
  if (wide) {
    const rest = W - px - s - m * 1.2, as = Math.min(rest * .8, s * .74);
    if (word) { const size = Math.min(s * .62, rest / 2.35); g.save(); if (flip) { g.translate(px + s + m, 0); g.scale(-1, 1); g.translate(-rest, 0); } else g.translate(px + s + m, 0); text(g, 'EXIT', rest / 2, H / 2 + size * CAP / 2, size, { align: 'center', color: LIT, track: .02 }); g.restore(); }
    else arrow(g, dir === 'left' ? 'right' : dir, px + s + (rest - as) / 2 + m * .4, (H - as) / 2, as, LIT);
  }
  g.restore();
}
function led(g, x, y, s, colour, kind) {                 // lane signal, a grid of LEDs behind smoked plastic
  const n = 13, c = s / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = i - 6, v = j - 6, on = kind === 'cross' ? Math.abs(Math.abs(u) - Math.abs(v)) < 2 && Math.abs(u) < 6 : (Math.abs(u) < 1.5 && v < 3 && v > -6) || (v > -1 && v < 6 && Math.abs(Math.abs(u) + v - 5) < 1.2);
    g.fillStyle = on ? colour : 'rgba(255,255,255,.035)'; g.beginPath(); g.arc(x + (i + .5) * c, y + (j + .5) * c, c * .36, 0, 7); g.fill();
  }
}
function lane(g, { W, H, n, text: line, open }) {
  const back = '#0b0e12', wide = W / H > 1.6; fill(g, back, 0, 0, W, H);
  if (wide) {
    const tab = H * 1.02; fill(g, YELLOW, 0, 0, tab, H); text(g, String(n), tab / 2, H / 2 + H * .29, H * .8, { align: 'center', color: INK, max: tab * .84 });
    const s = H * .66, x = tab + H * .24, w = W - x - s - H * .4;
    let size = H * .25, lines; do { size *= .94; lines = wrap(g, line, size, w); } while (lines.length > 2);
    text(g, 'Lane', x, H * .33, H * .15, { weight: 500, color: '#9fb0bd' });
    lines.forEach((t, k) => text(g, t, x, H * (lines.length > 1 ? .58 : .68) + k * size * 1.2, size, { max: w, color: '#f3f6f8' }));
    led(g, W - s - H * .17, (H - s) / 2, s, open ? '#39ff7a' : '#ff3322', open ? 'arrow' : 'cross');
  } else {
    fill(g, YELLOW, 0, 0, W, H * .56); text(g, String(n), W / 2, H * .47, H * .52, { align: 'center', color: INK, max: W * .8 });
    const s = Math.min(H * .3, W * .32); led(g, W - s - W * .07, H * .63, s, open ? '#39ff7a' : '#ff3322', open ? 'arrow' : 'cross');
    let size = H * .085, lines; do { size *= .94; lines = wrap(g, line, size, W * .5); } while (lines.length > 3);
    lines.forEach((t, k) => text(g, t, W * .07, H * .72 + k * size * 1.2, size, { color: '#f3f6f8', max: W * .51 }));
  }
}
function belt(g, { W, H, n, flight, from, status }) {
  fill(g, '#060a12', 0, 0, W, H); const tab = Math.min(H * 1.05, W * .36); fill(g, YELLOW, 0, 0, tab, H);
  text(g, String(n), tab / 2, H * .7, H * .66, { align: 'center', color: INK, max: tab * .8 }); pictogram(g, 'claim', tab / 2 - H * .1, H * .765, H * .2, INK, YELLOW);
  const x = tab + H * .16, w = W - x - H * .12; text(g, `${TIME}   ${flight}`, x, H * .27, H * .15, { weight: 400, family: MONO, color: '#a9bccb', max: w });
  text(g, from, x, H * .545, H * .235, { family: MONO, color: '#f4f8fb', max: w }); fill(g, 'rgba(255,255,255,.16)', x, H * .655, w, H * .008); text(g, status, x, H * .84, H * .145, { weight: 700, color: '#ffc414', max: w });
}

/* ------------------------------------------------------------------ screens -------------------------------------------------- */

const TONE = { ok: '#eef4f8', go: '#5dff9b', warn: '#ffc23a', stop: '#ff6a55', dim: '#7c8b99' };
const SCREEN = '#04070d';
function screen(g, s) {
  const { W, H, mode, flights } = s, u = H / 700, table = s.desk ? desk : boardTable; fill(g, SCREEN, 0, 0, W, H);
  if (mode === 'cursor') {                               // nothing to say, with the last thing it said still burnt in
    g.save(); g.globalAlpha = .035; table(g, s, u); g.restore();
    g.save(); g.clearRect(34 * u, 36 * u, 19 * u, 34 * u); g.globalAlpha = .5; fill(g, '#e9f1f6', 34 * u, 36 * u, 19 * u, 34 * u); g.restore(); return;
  }
  if (mode === 'message') {
    g.save(); g.globalAlpha = .03; table(g, s, u); g.restore();
    const size = Math.min((s.desk ? 122 : 62) * u, W * .062); s.message.forEach((t, k) => text(g, t, W / 2, H / 2 + (k - (s.message.length - 1) / 2) * size * 1.36 + size * .3, size, { weight: 500, align: 'center', color: '#e8eff4', max: W * .84 }));
    fill(g, YELLOW, W / 2 - 34 * u, H * .82, 68 * u, 4 * u); text(g, TIME, W - 34 * u, 58 * u, 34 * u, { family: MONO, weight: 400, align: 'right', color: '#7f909e' }); return;
  }
  table(g, s, u);
}
/** The strip above a gate desk: one flight, said large. */
function desk(g, { W, H, desk: label, flights: [f] }) {
  const tab = Math.min(H * 1.3, W * .32), x = tab + H * .2, right = W - H * .2, w = right - x, cap = H * .40; fill(g, YELLOW, 0, 0, tab, H); numeral(g, label, tab * .09, (H + cap) / 2, tab * .82, cap, 'center', INK, YELLOW);
  fill(g, f.hue, x, H * .125, H * .028, H * .155); text(g, f.no, x + H * .085, H * .265, H * .17, { family: MONO, weight: 700, color: '#eef4f8' }); if (measure(g, f.airline, H * .135, { weight: 500 }) < w - H * 1.62) text(g, f.airline, x + H * .92, H * .262, H * .135, { weight: 500, color: '#93a6b5' }); text(g, f.time, right, H * .265, H * .17, { family: MONO, weight: 700, align: 'right', color: '#eef4f8' });
  text(g, f.dest, x - H * .012, H * .655, H * .37, { color: '#f6fafc', max: w }); fill(g, 'rgba(255,255,255,.16)', x, H * .735, w, H * .008); text(g, f.remark, x, H * .895, H * .155, { color: TONE[f.tone], max: w });
}
function boardTable(g, { W, H, flights, title, page }, u) {
  const bar = 92 * u, col = 42 * u, foot = 30 * u, rows = flights.length, rh = (H - bar - col - foot) / rows, m = 26 * u, sx = W / (1250 * u);
  fill(g, YELLOW, 0, 0, W, bar); pictogram(g, 'depart', m, 15 * u, 62 * u, INK, YELLOW); text(g, title || 'Departures', m + 82 * u, 65 * u, 54 * u, { color: INK, max: W * .45 });
  text(g, TIME, W - m, 65 * u, 56 * u, { family: MONO, align: 'right', color: INK }); text(g, `Page ${page || 1} of \u221E`, W - m - 220 * u, 61 * u, 22 * u, { weight: 500, align: 'right', color: INK });
  // five columns that keep their order at any aspect ratio
  const X = [m, 172, 350, 806, 926].map((v, k) => (k ? v * u * sx : v)), end = W - m;
  ['Time', 'Flight', 'Destination', 'Gate', 'Remarks'].forEach((t, k) => text(g, t, X[k], bar + 29 * u, 20 * u, { weight: 500, color: '#8ea3b4' }));
  const size = Math.min(34 * u, rh * .62);
  flights.forEach((f, k) => {
    const y = bar + col + k * rh, base = y + rh / 2 + size * .36, room = n => X[n + 1] - X[n] - 14 * u, dim = f.tone === 'dim', c = dim ? '#8b9aa6' : '#f1f6f9';
    if (!(k & 1)) fill(g, '#0a1320', 0, y, W, rh); fill(g, f.hue, X[1] - 18 * u, y + rh * .24, 6 * u, rh * .52);
    text(g, f.time, X[0], base, size, { family: MONO, weight: 400, color: c }); text(g, f.no, X[1], base, size, { family: MONO, weight: 400, color: c, max: room(1) });
    text(g, f.dest, X[2], base, size, { family: MONO, weight: 700, color: c, max: room(2) }); text(g, f.gate, X[3], base, size, { color: YELLOW, max: room(3) });
    text(g, f.remark, X[4], base, size * .84, { weight: 700, color: TONE[f.tone] || TONE.ok, max: end - X[4] });
  });
  text(g, 'All times are local.', m, H - 9 * u, 17 * u, { weight: 500, color: '#6d7f8d' });
}

/* ------------------------------------------------------------------ notices -------------------------------------------------- */

// Besides these there is `map`, the head of a map stand, which has a layout of its own.
const LOOK = {
  plain: { bg: '#e9ece8', ink: '#161a1c', sub: '#3b4347', tab: '#161a1c', tabInk: '#e9ece8' }, info: { bg: '#0c3f7c', ink: '#f3f8fc', sub: '#cfe0ef', tab: '#f3f8fc', tabInk: '#0c3f7c' },
  care: { bg: '#e9ece8', ink: '#161a1c', sub: '#3b4347', tab: YELLOW, tabInk: INK }, log: { bg: '#eceee6', ink: '#1a1d1e', sub: '#2c3438', tab: '#50636e', tabInk: '#f0f4f2' },
  slate: { bg: '#1b2126', ink: '#e8ecec', sub: '#aeb9be', tab: '#1b2126', tabInk: '#e8ecec' },
};
function notice(g, { W, H, look, icon, title, body, tag }) {
  if (look === 'map') return mapStand(g, { W, H, title, body }); const c = LOOK[look] || LOOK.plain, m = Math.min(W, H) * .085, tall = H / W > 1.05, u = Math.min(W / 420, H / (tall ? 594 : 300)); fill(g, c.bg, 0, 0, W, H);
  const inner = W - 2 * m; let y;
  if (tall) {
    const band = 150 * u; fill(g, c.tab, 0, 0, W, band); pictogram(g, icon, m, band * .2, band * .6, c.tabInk, c.tab);
    if (look === 'slate') fill(g, c.sub, m, band * 1.02, inner, 1.6 * u);
    y = band + 58 * u; for (const l of wrap(g, title, 41 * u, inner)) { text(g, l, m, y, 41 * u, { color: c.ink, max: inner }); y += 46 * u; } y += 8 * u;
  } else {
    const band = Math.min(H * .74, 132 * u); plate(g, c.tab, m, m, band, band, 8 * u); pictogram(g, icon, m + band * .17, m + band * .17, band * .66, c.tabInk, c.tab); y = m + 31 * u;
    return noticeWide(g, { W, H, look, title, body, tag, c, m, u, x: m + band + 26 * u, y });
  }
  if (look === 'log') return logTable(g, { x: m, y: y - 6 * u, w: inner, u, body, c, H, m, W, tag });
  for (const p of body) { for (const l of wrap(g, p, 27 * u, inner, { weight: 500 })) { text(g, l, m, y, 27 * u, { weight: 500, color: c.sub, max: inner }); y += 35 * u; } y += 13 * u; }
  fill(g, c.sub, m, H - m - 26 * u, 46 * u, 2.4 * u); text(g, 'Terminal \u221E Operations', m, H - m * .78, 13.5 * u, { weight: 500, color: c.sub }); text(g, tag, W - m, H - m * .78, 11.5 * u, { weight: 500, align: 'right', color: c.sub });
}
function noticeWide(g, { W, H, look, title, body, tag, c, m, u, x, y }) {
  const w = W - x - m; text(g, title, x, y, 37 * u, { color: c.ink, max: w }); y += 42 * u;
  if (look === 'log') return logTable(g, { x, y: y - 14 * u, w, u: u * .86, body, c, H, m, W, tag });
  for (const p of body) for (const l of wrap(g, p, 24 * u, w, { weight: 500 })) { text(g, l, x, y, 24 * u, { weight: 500, color: c.sub, max: w }); y += 31 * u; }
  text(g, tag, W - m, H - m * .7, 11 * u, { weight: 500, align: 'right', color: c.sub });
}
/** The head of a yellow map stand. The maps are right below it, and it says so. */
function mapStand(g, { W, H, title, body }) {
  const u = Math.min(W / 300, H / 200), m = 22 * u; fill(g, INK, 0, 0, W, H); wrap(g, title, 56 * u, W * .84).forEach((t, k) => text(g, t, m - 2 * u, 62 * u + k * 53 * u, 56 * u, { color: YELLOW, max: W - 2 * m }));
  text(g, body[0], m, H - 24 * u, 25 * u, { weight: 500, color: '#f1efe9', max: W - 3 * m }); g.save(); g.translate(W - m - 23 * u, H - 62 * u); g.rotate(Math.PI); arrow(g, 'ahead', -27 * u, -27 * u, 54 * u, YELLOW); g.restore();
}
function logTable(g, { x, y, w, u, body, c, H, m, W, tag }) {
  const rh = 45 * u; body.forEach((row, k) => {
    const [a, b] = row.split('|'), base = y + rh * (k + .68); fill(g, 'rgba(30,40,44,.28)', x, y + rh * (k + 1), w, 1.4 * u);
    text(g, a, x, base, 27 * u, { family: a[0] === '0' ? MONO : SANS, weight: a[0] === '0' ? 400 : 500, color: c.ink, max: w * .6 });
    if (a[0] === '0') script(g, b, x + w * .58, base, 34 * u); else text(g, b, x + w, base, 27 * u, { align: 'right', color: c.ink });      // initials are in biro
  });
  text(g, tag, W - m, H - m * .78, 11.5 * u, { weight: 500, align: 'right', color: c.sub });
}
// Handwriting without a handwriting font: "M." and "you", one stroke each.
function script(g, word, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.strokeStyle = '#1c2f8f'; g.lineWidth = 5.5; g.lineCap = g.lineJoin = 'round'; g.beginPath();
  if (word === 'you') {
    g.moveTo(2, -48); g.bezierCurveTo(0, -12, 26, -6, 34, -46); g.bezierCurveTo(33, -10, 30, 34, 10, 34); g.bezierCurveTo(-6, 32, 14, 6, 44, -8);
    g.bezierCurveTo(50, -46, 84, -46, 76, -18); g.bezierCurveTo(68, 6, 42, 2, 52, -24); g.bezierCurveTo(60, -44, 80, -36, 94, -46); g.bezierCurveTo(88, -10, 104, 4, 122, -44); g.bezierCurveTo(120, -10, 124, 2, 150, -12);
  } else { g.moveTo(0, 2); g.bezierCurveTo(10, -30, 16, -58, 24, -74); g.bezierCurveTo(26, -44, 30, -28, 36, -14); g.bezierCurveTo(48, -40, 58, -62, 68, -78); g.bezierCurveTo(66, -40, 66, -18, 78, -2); g.moveTo(96, -3); g.lineTo(97, -2); }
  g.stroke(); g.restore();
}

/* ------------------------------------------------------------------ entry points --------------------------------------------- */

const PAINT = { way, gate, exit, lane, belt, screen, notice, blank(g, { W, H, colour }) { fill(g, colour || YELLOW, 0, 0, W, H); } };
/** Paint `spec` over the whole of a pw x ph pixel canvas region at the origin. painter: somebody else's; over: on top of what is there already. */
export function paintSign(g, spec, pw, ph, painter = PAINT[spec.type], over = false) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); if (!over) g.clearRect(0, 0, pw, ph); g.setTransform(pw / spec.W, 0, 0, ph / spec.H, 0, 0); g.beginPath(); g.rect(0, 0, spec.W, spec.H); g.clip();
  painter(g, spec); g.restore();
}
