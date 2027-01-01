// What is found in pockets and on handles: a page from a notebook, a receipt, the tag of a suitcase, a boarding pass that is not yours.
import { rng } from '../core/rng.js';
import { CRYSTALS, LOGO, drawInfinity, drawLogo } from './theme.js';
import { BARCODE_TEXT, barcode, canvas, wearInk } from './paper.js';
import { paintPass } from './pass.js';
import { drawTime } from './stamps.js';
import { BIRO, ring, write, writeWidth } from './pen.js';
import { crease, fade, mono, print, room, sans, scrawl, seedOf, shade, shape, spoken, stock, type, wrap } from './read_kit.js';

const INK = '#1c1b19', DIM = 'rgba(28,27,25,.66)';
/** The bar code everything here carries. */
function bars(g, x, y, w, h) { const code = barcode(BARCODE_TEXT), k = w / code.width; for (const [at, wide] of code.bars) g.fillRect(x + at * k, y, wide * k - .1, h); }
/** A cup has stood on it: a ring that dried from the outside in, darker on the side where the cup leaned. */
function coffee(g, x, y, r, seed, a = .20) {
  const q = rng(seed), s = g.getTransform().a, R = r + 30, c = canvas(R * 2 * s, R * 2 * s), k = c.getContext('2d'); k.setTransform(s, 0, 0, s, R * s, R * s);
  const ring = k.createRadialGradient(0, 0, r - 8, 0, 0, r + 2.6);
  for (const [at, v] of [[0, .05], [.45, .12], [.70, .42], [.82, .62], [.88, 1], [.93, .9], [1, 0]]) ring.addColorStop(at, `rgba(116,76,34,${v})`);
  k.fillStyle = ring; k.beginPath();
  for (let i = 0; i <= 80; i++) { const t = i / 80 * 6.2832, w = r + 2.6 + Math.sin(t * 3 + seed) * .5; k.lineTo(Math.cos(t) * w, Math.sin(t) * w); }
  k.fill();
  for (let i = 0; i < 4; i++) {
    const t = q.range(0, 6.28), d = r + q.range(8, 26); k.fillStyle = 'rgba(116,76,34,.8)'; k.beginPath(); k.arc(Math.cos(t) * d, Math.sin(t) * d, q.range(.6, 1.9), 0, 7); k.fill();
  }
  k.globalCompositeOperation = 'destination-in'; const t = q.range(-1, 1), lx = Math.cos(t) * r, ly = Math.sin(t) * r;
  k.fillStyle = fade(k, -lx, -ly, lx, ly, [0, 'rgba(0,0,0,.14)'], [.45, 'rgba(0,0,0,.42)'], [1, '#000']); k.fillRect(-R, -R, R * 2, R * 2); wearInk(k, .98, 11, s * 1.3);
  g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = Math.min(1, a * 2.6); g.drawImage(c, x - R, y - R, R * 2, R * 2); g.restore(); c.width = 1;
}

/* ================================================================ a page from a notebook ==================================== */

const PAD = { w: 430, h: 570 }, RULE = 34;
export class Note {
  constructor(d) { this.d = d; this.seed = seedOf(d.pen.join(' ')); }
  layout(W, H) {
    const s = shape(W, H), up = s === 'tall', size = room(W, H, PAD.w, PAD.h, { share: .84, show: .94, text: 34, least: 20 });
    return { ...size, curl: .12, tilt: up ? 1 : 2.4, from: up ? -6 : 12, side: s === 'wide' ? .07 : 0 };
  }
  /** Torn off a wire: every hole has lost its roof. */
  outline(g) {
    const { w, h } = PAD, r = rng(this.seed); g.beginPath(); g.moveTo(3, h - 3); g.lineTo(2, 12); const n = 17, p = (w - 20) / n;
    for (let i = 0; i < n; i++) {
      const x = 10 + i * p, a = r.range(1, 6), b = r.range(1, 6); g.lineTo(x + 1, a); g.lineTo(x + p * .2, r.range(0, 4)); g.lineTo(x + p * .28, b + 3);
      g.lineTo(x + p * .30, 13); g.quadraticCurveTo(x + p * .32, 22, x + p * .5, 22); g.quadraticCurveTo(x + p * .68, 22, x + p * .70, 13);
      g.lineTo(x + p * .73, r.range(1, 7)); g.lineTo(x + p * .86, r.range(0, 3));
    }
    g.lineTo(w - 2, 10); g.lineTo(w - 3, h - 9); g.quadraticCurveTo(w - 3, h - 3, w - 9, h - 3); g.closePath();
  }
  art(g, scale) {
    const { w, h } = PAD, r = rng(this.seed + 1); g.save(); this.outline(g); stock(g, '#fbfcfd', .5); g.save(); g.clip();
    g.globalCompositeOperation = 'multiply'; for (let y = 96; y < h; y += RULE) { g.fillStyle = 'rgba(92,140,190,.50)'; g.fillRect(0, y, w, 1); }
    g.fillStyle = 'rgba(206,86,92,.5)'; g.fillRect(0, 62, w, 1); g.fillRect(0, 65, w, 1); g.globalCompositeOperation = 'source-over';
    // the biro would not start
    g.save(); g.translate(w - 84, 46); g.rotate(-.12); g.strokeStyle = BIRO; g.lineWidth = 1.5; g.globalAlpha = .8; g.beginPath();
    for (let i = 0; i < 70; i++) {
      const t = i / 70, a = t * 31; if (i && r() < .12) g.moveTo(t * 50 + Math.cos(a) * 7, Math.sin(a) * 9); else g.lineTo(t * 50 + Math.cos(a) * 7, Math.sin(a) * 9);
    }
    g.stroke(); g.restore();
    print(g, scale, k => {
      let size = 37; const max = w - 74; while (size > 20 && this.d.pen.some(l => writeWidth(l, size) > max)) size -= 1;
      this.d.pen.forEach((l, i) => write(k, l, 34 + (i % 2) * 6, 96 + RULE * (2 + i * 2) - 3, size, { seed: this.seed % 97 + i, weight: 1.05 }));
    }, { cover: 1.06, seed: 11, alpha: .95 });
    crease(g, 0, h * .5, w, h * .506, { soft: 26, k: .95 }); crease(g, w * .497, 0, w * .503, h, { soft: 24, k: .62 }); coffee(g, w - 62, h - 74, 58, this.seed, .17);
    shade(g, 0, 0, w, 34, [[0, 'rgba(60,52,40,.10)'], [1, 'rgba(60,52,40,0)']], false); g.restore(); g.lineWidth = 1; g.strokeStyle = 'rgba(70,66,58,.34)'; this.outline(g); g.stroke(); g.restore();
  }
  words() { return `A page from a notebook, in biro: ${this.d.pen.join('. ')}.`; }
}

/* ================================================================ a receipt ================================================= */

const ROLL = { w: 300, h: 640 };
export class Slip {
  constructor(d) { this.d = d; }
  layout(W, H) {
    const s = shape(W, H), up = s === 'tall', size = room(W, H, ROLL.w, ROLL.h, { share: .74, show: .93, text: 17, least: 12 });
    return { ...size, curl: .15, tilt: up ? -1.2 : -2.6, from: up ? 6 : 9, side: s === 'wide' ? .07 : 0 };
  }
  /** Torn along the cutter, until the paper had other ideas. */
  outline(g) {
    const { w, h } = ROLL, r = rng(9), off = w * .70; g.beginPath(); g.moveTo(1, h); g.lineTo(1, 8);
    for (let x = 1, i = 0; x < off; x += 4.2, i++) g.lineTo(x, i & 1 ? 1 : 5.6);
    for (let x = off; x < w - 2; x += r.range(2, 6)) { const t = (x - off) / (w - off); g.lineTo(x, 6 + 24 * t ** 1.4 + Math.sin(t * 9) * 2.2 + r.range(-.9, .9)); }
    g.lineTo(w - 1, 31); g.lineTo(w - 1, h); g.closePath();
  }
  art(g, scale) {
    const { w, h } = ROLL; g.save(); this.outline(g); stock(g, '#f4f8fb', .62); g.save(); g.clip();
    print(g, scale, k => this.text(k), { cover: 1.04, seed: 11, alpha: .95 });
    shade(g, 0, 0, w, 62, [[0, 'rgba(40,46,52,.20)'], [.35, 'rgba(255,255,255,.22)'], [1, 'rgba(255,255,255,0)']], false); crease(g, 0, 402, w, 396, { soft: 14, k: .7 });
    crease(g, 36, h, 118, 470, { soft: 10, k: .35 });
    shade(g, 0, 0, w, h, [[0, 'rgba(46,52,60,.10)'], [.16, 'rgba(46,52,60,0)'], [.8, 'rgba(46,52,60,0)'], [1, 'rgba(46,52,60,.13)']]); g.restore(); g.lineWidth = .9;
    g.strokeStyle = 'rgba(70,74,80,.34)'; this.outline(g); g.stroke(); g.restore();
  }
  text(g) {
    const { w } = ROLL, d = this.d, L = 20, R = w - 20, S = 16.6, o = mono(400, { max: R - L }), dash = y => {
      g.fillStyle = INK; for (let x = L; x < R - 3; x += 9.6) g.fillRect(x, y - 1, 6, 1.5);
    };
    g.fillStyle = '#23252e'; let y = 52;
    type(g, d.title, w / 2, y, 31, mono(700, { align: 'center', max: R - L })); y += 24; drawLogo(g, w / 2 - LOGO.width * 9.6 / LOGO.cap / 2, y - 4, 9.6); y += 26;
    type(g, 'TONIGHT', L, y, S, o); drawTime(g, R, y, S, 'right'); y += 14; dash(y); y += 26;
    for (const row of d.rows) {
      if (typeof row === 'string') type(g, row, L + 10, y - 2, S, mono(700, { max: R - L - 10 })); else {
        const pw = type(g, row[1], R, y, S, { ...o, align: 'right' }); type(g, row[0], L, y, S, { ...o, max: R - L - pw - 8 });
      }
      y += 24;
    }
    y -= 8; dash(y); y += 33; type(g, 'TOTAL', L, y, 25, mono(700)); g.beginPath(); const q = 10.5, x = R - q, c = y - 9; g.moveTo(x, c - q * 1.36); g.lineTo(x + q, c);
    g.lineTo(x, c + q * 1.36); g.lineTo(x - q, c); g.fill(); y += 18; dash(y); y += 30;
    for (const f of d.foot) { type(g, f, w / 2, y, S * .94, mono(400, { align: 'center', max: R - L })); y += 21; } y += 10; bars(g, 42, y, w - 84, 46);
    // a head that is worn out in one place, and years in a pocket
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = fade(g, w * .55, 0, w * .80, 0, [0, 'rgba(0,0,0,0)'], [.3, 'rgba(0,0,0,.40)'], [.7, 'rgba(0,0,0,.44)'], [1, 'rgba(0,0,0,0)']);
    g.fillRect(0, 0, w, ROLL.h); g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(w * .315, 0, .7, ROLL.h);
  }
  words() { const d = this.d; return `A receipt. ${[d.title, ...d.rows.map(r => typeof r === 'string' ? r.trim() : `${r[0]}, ${r[1]}`), 'Total: one lozenge', ...d.foot].map(spoken).join('. ')}.`; }
}

/* ================================================================ the tag of a suitcase ===================================== */

const TAG = { w: 300, h: 720, top: 74 }, GREEN = '#2c8a53';
export class Tag {
  constructor(d) { this.d = d; this.seed = seedOf(d.no); }
  layout(W, H) {
    const s = shape(W, H), up = s === 'tall', size = room(W, H, TAG.w, TAG.h, { share: .72, show: .95, high: up ? .86 : .92, text: 20, least: 12.4 }); this.low = s === 'low';
    return { ...size, curl: .07, tilt: up ? -1 : 2.2, from: up ? 7 : 12, side: s === 'wide' ? .07 : 0 };
  }
  outline(g) {
    const { w, h, top } = TAG, c = 52; g.beginPath(); g.moveTo(8 + c, top); g.lineTo(w - 8 - c, top); g.quadraticCurveTo(w - 4 - c, top, w - c, top + 4);
    g.lineTo(w - 12, top + c - 2); g.quadraticCurveTo(w - 8, top + c + 2, w - 8, top + c + 8); g.lineTo(w - 8, h); g.lineTo(8, h); g.lineTo(8, top + c + 8);
    g.quadraticCurveTo(8, top + c + 2, 12, top + c - 2); g.lineTo(c, top + 4); g.quadraticCurveTo(4 + c, top, 8 + c, top); g.closePath();
  }
  art(g, scale) {
    const { w, h, top } = TAG, ex = w / 2, ey = top + 34; g.save(); this.loop(g, ex, ey, true); this.outline(g); stock(g, '#fdfbf6', .42); g.save(); g.clip();
    g.globalCompositeOperation = 'multiply'; g.fillStyle = GREEN; g.fillRect(8, top, 15, h); g.fillRect(w - 23, top, 15, h); g.globalCompositeOperation = 'source-over';
    print(g, scale, k => this.form(k), { cover: 1.03, seed: 11, alpha: .95 });
    if (this.d.pen) print(g, scale, k => {
      k.save(); k.translate(36, this.penAt); k.rotate(-.045); scrawl(k, this.d.pen, 0, 0, 33, w - 70, { seed: this.seed % 89, lines: 2, leading: 1.32 }); k.restore();
    }, { cover: 1.08, seed: 11, alpha: .95 });
    crease(g, 0, h * .60, w, h * .585, { soft: 20, k: .9 }); crease(g, 0, top + 120, w * .5, top + 112, { soft: 9, k: .35 }); coffee(g, 30, h - 40, 52, this.seed, .10);
    for (let i = 0, r = rng(this.seed); i < 7; i++) {
      const x = r.range(20, w - 20), y = r.range(top + 60, h - 40), a = r.range(-.5, .5), l = r.range(14, 60); g.strokeStyle = 'rgba(90,82,66,.16)';
      g.lineWidth = r.range(.5, 1.3); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.restore();
    g.lineWidth = 1; g.strokeStyle = 'rgba(70,64,50,.38)'; this.outline(g); g.stroke();
    // the eyelet, and the near half of the loop
    g.fillStyle = '#a8643a'; g.beginPath(); g.arc(ex, ey, 18, 0, 7); g.fill();
    g.fillStyle = fade(g, ex - 12, ey - 14, ex + 12, ey + 14, [0, 'rgba(255,240,220,.34)'], [1, 'rgba(40,20,6,.28)']); g.beginPath(); g.arc(ex, ey, 18, 0, 7); g.fill();
    g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(ex, ey, 7.6, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(40,20,6,.55)'; g.lineWidth = 1.2; g.beginPath(); g.arc(ex, ey, 7.8, 0, 7); g.stroke(); this.loop(g, ex, ey, false); g.restore();
  }
  /** Elastic cord, knotted once: one side passes behind the card, the other comes through the hole. */
  loop(g, x, y, behind) {
    const way = () => {
      g.beginPath();
      if (behind) {
        g.moveTo(x + 1, y + 3); g.bezierCurveTo(x + 8, y - 34, x + 38, y - 62, x + 30, y - 88); g.bezierCurveTo(x + 24, y - 106, x + 4, y - 106, x - 6, y - 98);
      } else {
        g.moveTo(x - 1, y + 5); g.bezierCurveTo(x - 2, y - 20, x - 30, y - 52, x - 30, y - 76); g.bezierCurveTo(x - 30, y - 92, x - 18, y - 102, x - 5, y - 98.5);
      }
    };
    g.save(); g.lineCap = 'round';
    for (const [w, c] of [[6.6, 'rgba(30,26,20,.55)'], [5.4, '#d9d2c0'], [2.2, 'rgba(255,253,246,.65)']]) { g.lineWidth = w; g.strokeStyle = c; way(); g.stroke(); }
    g.setLineDash([1.6, 3.4]); g.lineCap = 'butt'; g.lineWidth = 5; g.strokeStyle = 'rgba(92,80,58,.45)'; way(); g.stroke(); g.setLineDash([]);
    if (!behind) {
      g.fillStyle = '#cfc7b3'; g.strokeStyle = 'rgba(30,26,20,.5)'; g.lineWidth = 1; g.beginPath(); g.ellipse(x - 6, y - 98, 6.4, 5, .5, 0, 7); g.fill(); g.stroke();
      g.lineWidth = 3; g.strokeStyle = '#d9d2c0'; g.beginPath(); g.moveTo(x - 9, y - 96); g.quadraticCurveTo(x - 20, y - 88, x - 17, y - 80); g.stroke();
    }
    g.restore();
  }
  form(g) {
    const d = this.d, { w, top } = TAG, L = 36, R = w - 36; g.fillStyle = INK; let y = top + 84; g.fillRect(L, y - 20, 38, 25);
    type(g, 'TO', L + 19, y - .6, 18, sans(700, { align: 'center', color: '#f4f0e6' })); drawLogo(g, R - 78, y - 8, 8.6);
    y += 75; type(g, d.to, L - 3, y, 82, sans(700, { max: R - L + 4 })); y += 14; g.fillRect(L, y, R - L, 2); y += 27; const no = d.no.split('\u221e'); let x = L;
    no.forEach((s, i) => { if (i) { drawInfinity(g, x + 10, y - 7, 11.6); x += 21; } x += type(g, s, x, y, 21, mono(700)); }); drawTime(g, R, y, 21, 'right'); y += 11;
    const tall = this.low ? 24 : 42; bars(g, L, y, R - L, tall); y += tall + (this.low ? 24 : 30);
    type(g, d.line[0], L, y, 15, sans(500, { color: DIM, max: R - L })); y += 28; const size = d.line[1].length > 26 ? 20 : 25;
    for (const l of wrap(d.line[1], size, R - L, sans(700))) { type(g, l, L, y, size, sans(700, { color: INK, max: R - L })); y += size * 1.24; }
    y += this.low ? 6 : 14; this.penAt = y + 26; g.fillStyle = 'rgba(28,27,25,.38)';
    for (let k = 0; k < 2; k++) for (let q = L; q < R; q += 4.4) g.fillRect(q, y + 34 + k * 46, 1.5, 1.1);             // two dotted lines to write on
    y = TAG.h - 128; for (let q = 26; q < w - 26; q += 9) g.fillRect(q, y, 5, 1.2); g.fillStyle = INK; bars(g, L, y + 20, R - L, 30); type(g, `${d.to}   ${d.no.slice(-7)}`, L, y + 72, 15, mono(700));
  }
  words() {
    const d = this.d; return `A luggage tag. To: ${d.to.toLowerCase()}. Number ${d.no.replace('\u221e', ' infinity')}. ${d.line[0]}: ${d.line[1]}.${d.pen ? ` Written on it by hand: ${d.pen}.` : ''}`;
  }
}

/* ================================================================ somebody else's boarding pass ============================== */

// The wide one has been used: torn where paintPass() perforates it, and the part to keep was kept.
const STUB = 772;
export class OldPass {
  constructor(d) { this.d = d; this.seed = seedOf(d.flight + d.pen.join(' ')); }
  layout(W, H) {
    const s = shape(W, H); this.tall = s === 'tall'; if (this.tall) return { ...room(W, H, 420, 740, { share: .88 }), curl: .09, tilt: 1.6, from: -6 };
    return { ...room(W, H, STUB, 420, { share: s === 'low' ? .74 : .60 }), curl: .13, grip: .55, tilt: 1.7, from: 8 };
  }
  art(g, scale) {
    const { d, tall } = this, [w, h] = tall ? [420, 740] : [STUB, 420], card = canvas((tall ? w : 1040) * scale, h * scale);
    paintPass(card.getContext('2d'), tall ? 'tall' : 'wide', { from: 'TERMINAL', to: 'HOME', gate: '\u221e', stamps: [0, 0, 0, 0, 0], ...d }, scale);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath(); g.rect(0, 0, w * scale, h * scale); g.clip(); g.drawImage(card, 0, 0); g.restore(); card.width = 1;
    // it has been sat on, and somebody put a cup on it
    g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(150,120,70,.07)'; g.fillRect(0, 0, w, h);
    if (tall) { crease(g, 0, 300, w, 318, { soft: 34, k: 1.2 }); crease(g, 60, 740, 250, 560, { soft: 14, k: .6 }); coffee(g, 352, 640, 66, this.seed, .2); } else {
      crease(g, 262, 0, 246, h, { soft: 38, k: 1.25 }); crease(g, 560, h, 772, 262, { soft: 18, k: .8 }); crease(g, 0, 96, 130, 0, { soft: 14, k: .6 });
      coffee(g, 646, 92, 74, this.seed, .22); shade(g, w - 26, 0, 26, h, [[0, 'rgba(60,50,30,0)'], [1, 'rgba(60,50,30,.16)']]);
    }
    print(g, scale, k => this.hand(k), { cover: 1.07, seed: 11, alpha: .96 }); g.restore();
  }
  /** Written across whatever was printed there, and the right box ringed. */
  hand(g) {
    const { pen } = this.d, seed = this.seed % 83, at = CRYSTALS.findIndex(c => c.place.replace('\u221e', 'infinity') === pen[0]);
    if (this.tall) {
      if (at >= 0) ring(g, [80, 210, 340, 80, 210][at], [459, 459, 459, 603, 603][at] + 2, 64, 66, { seed, weight: 1.15 });
      const two = pen.length > 1; g.save(); g.translate(30, two ? 104 : 118); g.rotate(-.035);
      write(g, pen[0], 0, 0, fitPen(pen[0], two ? 37 : 42, 355), { seed, weight: 1.05 });
      if (two) write(g, pen[1], 8, 44, fitPen(pen[1], 31, 352), { seed: seed + 1, weight: 1.05 });
      g.restore(); return;
    }
    if (at >= 0) ring(g, 90 + at * 148, 283, 66, 61, { seed, weight: 1.25 });
    g.save(); g.translate(at > 2 ? 52 : at < 0 ? 96 : 210, pen.length > 1 ? 277 : 300); g.rotate(-.04); const x = at === 1 ? 145 : at === 2 ? 278 : 0;
    write(g, pen[0], x, 0, fitPen(pen[0], 46, at > 2 ? 380 : 530 - x), { seed, weight: 1.05 });
    if (pen[1]) write(g, pen[1], x + 6, 58, fitPen(pen[1], 42, at > 2 ? 400 : 530 - x), { seed: seed + 1, weight: 1.05 });
    g.restore();
  }
  words() {
    const d = this.d;
    return `Somebody else\u2019s boarding pass. Name: ${d.name.toLowerCase()}. Flight ${d.flight}, ${d.date.toLowerCase()}. From terminal to home. Gate \u221e, seat ${d.seat}, group ${d.group.toLowerCase()}. Written across it by hand: ${d.pen.join(', ')}.`;
  }
}
const fitPen = (text, size, max) => Math.min(size, size * max / writeWidth(text, size));
