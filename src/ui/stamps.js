// Five ink stamps, one per crystal. Each has its own silhouette (circle, frame, hexagon, octagon, arch), so the
// pass can be read without telling the colours apart. Drawn as solid art, then worn like a stamp pad at 3 AM.
import { SANS, MONO } from '../core/fonts.js';
import { CRYSTALS, drawInfinity } from './theme.js';
import { canvas, wearInk } from './paper.js';

/** Resting angle of each stamp, in radians: nobody stamps straight. */
export const STAMP_TILT = [-.13, .07, -.055, .10, -.045];

function word(ctx, text, x, y, size, family = SANS, weight = 700, track = 0) {
  ctx.font = `${weight} ${size}px ${family}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  if (!track) { ctx.fillText(text, x, y); return; }
  let w = 0; for (const ch of text) w += ctx.measureText(ch).width + track;
  let at = x - (w - track) / 2; ctx.textAlign = 'left';
  for (const ch of text) { ctx.fillText(ch, at, y); at += ctx.measureText(ch).width + track; }
}
/** Letters along a circle. `turn` is the middle of the word in radians (-PI/2 = top); bottom words read left to right. */
function wordOnArc(ctx, text, radius, turn, size, track = 1) {
  ctx.font = `700 ${size}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const under = Math.sin(turn) > 0, dir = under ? -1 : 1, r = under ? radius + size * .72 : radius;
  const widths = Array.from(text, ch => ctx.measureText(ch).width + track), total = widths.reduce((a, b) => a + b, 0) - track;
  let at = turn - dir * total / 2 / r;
  Array.from(text, (ch, i) => {
    const a = at + dir * (widths[i] - track) / 2 / r; at += dir * widths[i] / r;
    ctx.save(); ctx.translate(Math.cos(a) * r, Math.sin(a) * r); ctx.rotate(a + dir * Math.PI / 2); ctx.fillText(ch, 0, 0); ctx.restore();
  });
}
/** 3:14 in the cockpit face. Its colon hugs the left of a fixed-pitch cell, so the figures are set by hand: equal gaps. */
export function drawTime(ctx, x, y, size, align = 'center', minutes = '14') {
  ctx.font = `700 ${size}px ${MONO}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const cell = ctx.measureText('0').width, width = cell * 3.32, at = x - (align === 'center' ? width / 2 : align === 'right' ? width : 0);
  ctx.fillText('3', at, y); ctx.fillText(':', at + cell * .925, y); ctx.fillText(minutes, at + cell * 1.32, y);
  return width;
}
function polygon(ctx, points) { ctx.beginPath(); points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); }
const regular = (n, r, turn) => Array.from({ length: n }, (_, i) => [Math.cos(turn + i * 2 * Math.PI / n) * r, Math.sin(turn + i * 2 * Math.PI / n) * r]);

// Every drawing fits a 100-unit box centred on the origin and uses the current fill and stroke colour.
const ART = [
  function arrival(c) {
    c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 47, 0, 7); c.stroke();
    c.lineWidth = 1.3; c.beginPath(); c.arc(0, 0, 30.5, 0, 7); c.stroke();
    wordOnArc(c, 'ARRIVAL', 34.4, -Math.PI / 2, 12.4, 2.2); wordOnArc(c, 'BAGGAGE CLAIM', 35.2, Math.PI / 2, 7.4, 1.1);
    for (const s of [-1, 1]) { c.beginPath(); c.arc(38.7 * s, -1.5, 1.9, 0, 7); c.fill(); }
    c.beginPath(); c.roundRect(-10.5, -13.5, 21, 14.5, 2.2); c.fill();                       // the suitcase, on its belt
    c.lineWidth = 2.1; c.beginPath(); c.roundRect(-4.4, -18.2, 8.8, 7, 1.6); c.stroke();
    c.lineWidth = 1.6; c.beginPath(); c.moveTo(-19, 4); c.lineTo(19, 4); c.stroke();
    drawTime(c, 0, 18.8, 14.6);
  },
  function duty(c) {
    c.lineWidth = 3.2; c.beginPath(); c.roundRect(-47, -32, 94, 64, 5); c.stroke();
    c.lineWidth = 1.2; c.beginPath(); c.roundRect(-42, -27, 84, 54, 2); c.stroke();
    word(c, 'DUTY', 0, 2.8, 25, SANS, 700, 2.2);
    c.lineWidth = 1.2; c.beginPath(); c.moveTo(-36, 9.4); c.lineTo(36, 9.4); c.stroke();
    word(c, 'PAID', -17.5, 21.2, 10.4, SANS, 700, 1.2); drawTime(c, 20, 21.4, 11.8);
  },
  function layover(c) {
    c.lineWidth = 3; polygon(c, [[-49, 0], [-31, -32], [31, -32], [49, 0], [31, 32], [-31, 32]]); c.stroke();
    c.lineWidth = 1.2; polygon(c, [[-43, 0], [-28.2, -27], [28.2, -27], [43, 0], [28.2, 27], [-28.2, 27]]); c.stroke();
    word(c, 'LAYOVER', 0, 5, 13.6, SANS, 700, .7);
    word(c, 'MERIDIAN', 0, 13.4, 6.2, SANS, 700, 1); drawTime(c, 0, 23.2, 8.6);
    c.beginPath(); c.arc(0, -17, 6.6, .55, 5.2); c.arc(3.9, -18.6, 5.9, 4.75, .98, true); c.closePath(); c.fill();     // the wrong moon
  },
  function screening(c) {
    c.lineWidth = 3; polygon(c, regular(8, 48.5, Math.PI / 8)); c.stroke();
    c.lineWidth = 1.2; polygon(c, regular(8, 43, Math.PI / 8)); c.stroke();
    for (const [y, half] of [[-31, 15], [-27.2, 19], [-23.4, 23], [23.4, 23], [27.2, 19], [31, 15]]) c.fillRect(-half, y - .8, half * 2, 1.6);   // scan lines
    word(c, 'SCREENING', 0, -9.4, 11, SANS, 700, .4);
    c.fillRect(-38.6, -4.6, 77.2, 17.2);
    c.save(); c.globalCompositeOperation = 'destination-out'; word(c, 'CLEAR', -15, 8.2, 10.8, SANS, 700, .5); drawTime(c, 19.5, 8.5, 12); c.restore();
  },
  function departure(c) {
    const arch = (w, top, bottom) => { c.beginPath(); c.moveTo(-w, bottom); c.lineTo(-w, top + w); c.arc(0, top + w, w, Math.PI, 0); c.lineTo(w, bottom); c.closePath(); };
    c.lineWidth = 3; arch(39.5, -48, 47); c.stroke();
    c.lineWidth = 1.2; arch(34.2, -42.7, 41.7); c.stroke();
    word(c, 'GATE', 0, -21.5, 8.6, SANS, 700, 1.4);
    drawInfinity(c, 0, -5.2, 19.5);
    c.lineWidth = 1.2; c.beginPath(); c.moveTo(-34, 12.4); c.lineTo(34, 12.4); c.stroke();
    word(c, 'DEPARTURE', 0, 23.4, 9.5, SANS, 700, .1); drawTime(c, 0, 36.4, 11.4);
  },
];

/** The exchange's own stamp: one word in a frame, and the wavy bars with which a post office makes sure that nobody uses a thing twice. */
function sold(c) {
  c.lineWidth = 1.7; c.lineCap = 'round';
  for (const y of [-32, -25.5, 25.5, 32]) { c.beginPath(); for (let x = -42; x <= 42; x += 1.5) { const q = y + Math.sin((x + y) * .30) * 1.9; x > -42 ? c.lineTo(x, q) : c.moveTo(x, q); } c.stroke(); }
  c.lineWidth = 3.4; c.beginPath(); c.roundRect(-46, -17.5, 92, 35, 3); c.stroke();
  c.lineWidth = .9; c.lineJoin = 'miter'; word(c, 'SOLD', 0, 10.8, 30, SANS, 700, 2.4);
}
const BLACK = '#201d22';                                                                         // record ink, a little violet where it is thin

const cache = new Map();
/** The word SOLD and its bars, `px` device pixels square; n picks one of a few impressions. Composite it with 'multiply', over the stamp it takes back. */
export function soldCanvas(px, n = 0) { return impression('sold' + n, px, BLACK, sold, .84 - n * .014, 21 + n); }
/** The finished stamp on a transparent canvas `px` device pixels square. Composite it with 'multiply'. */
export function stampCanvas(id, px) { return impression(id, px, CRYSTALS[id].ink, ART[id], .80 - id * .012, 3 + id); }
function impression(id, px, ink, art, cover, seed) {
  px = Math.max(8, Math.round(px)); const key = id + ':' + px + ':' + (document.fonts?.size ?? 0);
  if (cache.has(key)) return cache.get(key);
  if (cache.size > 24) cache.clear();
  const c = canvas(px, px), x = c.getContext('2d'), k = px / 112;                              // a little room for the slip
  x.fillStyle = x.strokeStyle = ink; x.lineJoin = 'round';
  x.setTransform(k, 0, 0, k, px / 2, px / 2); art(x);
  wearInk(x, cover, seed, Math.max(.6, px / 260));
  const out = canvas(px, px), o = out.getContext('2d');                                        // the hand slipped by a hair
  o.globalAlpha = .20; o.drawImage(c, k * .9, k * .7); o.globalAlpha = .95; o.drawImage(c, 0, 0);
  cache.set(key, out); return out;
}
