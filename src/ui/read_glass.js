// The two things that give light of their own: a telephone somebody left behind, and the computer behind a gate counter.
import { rng } from '../core/rng.js';
import { LOGO, drawLogo } from './theme.js';
import { even, fade, mono, room, sans, shape, spoken, type, wide } from './read_kit.js';

const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const plate = (g, c, x, y, w, h, r) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
/** A soft round light. */
const lamp = (g, x, y, r, c0, c1, flat = 1) => {
  g.save(); g.translate(x, y); g.scale(1, flat); const l = g.createRadialGradient(0, 0, 0, 0, 0, r); l.addColorStop(0, c0); l.addColorStop(1, c1); g.fillStyle = l;
  g.fillRect(-r, -r, r * 2, r * 2); g.restore();
};
/** The ceiling in a pane of glass: two tubes, out of focus. */
function tubes(g, x, y, w, h, a) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x + w * .62, y); g.transform(1, 0, -.42, 1, 0, 0);
  for (const [at, b, k] of [[0, w * .13, 1], [w * .27, w * .05, .7]]) {
    g.fillStyle = fade(g, at - b, 0, at + b, 0, [0, 'rgba(205,222,226,0)'], [.35, `rgba(205,222,226,${a * k})`], [.65, `rgba(205,222,226,${a * k})`], [1, 'rgba(205,222,226,0)']);
    g.fillRect(at - b, 0, b * 2, h);
  }
  g.restore();
}

/* ================================================================ a telephone ================================================ */

const BODY = { w: 360, h: 740 }, GLASS = [15, 20, 330, 700, 37], SIZE = 20, LEAD = 25.5, LEFT = 30, WIDEST = 272;
const EVERY = .9, TYPING = .34;                                             // seconds from one message to the next, and when the dots appear
const read = new Map();                                                     // telephone → how much of its thread has been seen: what was there stays there
const INKS = { text: '#f4f2f8', dim: 'rgba(226,226,240,.62)', bubble: '#454865' };
export class Phone {
  constructor(d, hand) {
    this.d = d; this.hand = hand; this.key = `${d.battery}/${d.missed}`; this.cracked = d.missed % 3 !== 1;
    const seen = read.get(this.key) || []; let n = 0; while (n < seen.length && seen[n] === d.lines[n]) n++;
    this.n = Math.min(n, d.lines.length); this.t = EVERY * .25; this.pop = 1; this.shiver = 0;      // how many have come, time since the last one, 0..1 while it opens, seconds left to tremble
  }
  layout(W, H) {
    const upright = shape(W, H) === 'tall', r = room(W, H, BODY.w, BODY.h, { share: .82, high: upright ? .85 : .92, text: SIZE, least: 13.4 }); this.low = r.show < .8;
    this.fitBubbles(Math.min(BODY.h * r.show - (this.low ? 24 : 62), 640));
    if (this.low) r.show += .05;                                              // leaning back takes this much off its upper end
    return { ...r, stiff: true, lean: 5, tilt: upright ? -.8 : 1.6, from: upright ? -7 : 11, side: upright || this.low ? 0 : .085 };
  }
  /** Where each message goes: all of them before they arrive, so that nothing moves when one does. In a low window everything sits closer. */
  fitBubbles(foot) {
    const o = sans(500), low = this.low, gap = low ? 5 : 7;
    for (let size = SIZE; ; size -= .5) {
      let y = low ? 133 : 158; const k = size / SIZE;
      this.rows = this.d.lines.map(s => {
        const lines = even(s, size, WIDEST - 32, o), w = Math.max(...lines.map(l => wide(l, size, o))) + 32, h = (lines.length * LEAD + (low ? 13 : 20)) * k;
        const row = { lines, x: LEFT, y, w, h }; y += h + gap; return row;
      });
      this.size = size; this.lead = LEAD * k; if (y - gap <= foot || size < 15) return;
    }
  }
  finish() { this.n = this.d.lines.length; this.t = 0; this.pop = 1; this.shiver = 0; this.hand.relight(); }
  get restless() { return this.hand.up && (this.n < this.d.lines.length || this.pop < 1 || this.shiver > 0); }
  step(dt) {
    const h = this.hand; if (!h.up) return; const still = h.hooks.reduced();
    if (this.shiver > 0) { this.shiver -= dt; this.odd = !this.odd; if (!still) h.roll.v += (this.odd ? 13 : -13) * Math.max(0, this.shiver) / .3; }
    if (this.pop < 1) { this.pop = still ? 1 : Math.min(1, this.pop + dt / .17); if (this.pop === 1) h.relight(); }
    if (this.n >= this.d.lines.length || h.lift.x < .7) return;
    this.t += dt; if (this.t < EVERY) return; this.t -= EVERY; this.n++; this.pop = still ? 1 : 0; this.shiver = .3; h.hooks.sound('buzz');
    read.set(this.key, this.d.lines.slice(0, this.n)); if (read.size > 40) read.delete(read.keys().next().value); h.relight();
  }

  // ---- the body, in the light of the hall
  art(g) {
    const { w, h } = BODY, r = rng(this.d.missed);
    for (const [x, y, l] of [[w - 6.5, 176, 66], [1.5, 148, 40], [1.5, 202, 40]]) plate(g, fade(g, 0, y, 0, y + l, [0, '#8a8f92'], [.1, '#4b4f52'], [1, '#2b2d2f']), x, y, 5, l, 2);
    plate(g, fade(g, 0, 0, 0, h, [0, '#b9bec0'], [.012, '#6d7275'], [.05, '#43474a'], [.6, '#2e3133'], [.985, '#1c1e20'], [1, '#55595c']), 4, 3, w - 8, h - 6, 50);
    const edge = [[0, 'rgba(225,232,234,.5)'], [.008, 'rgba(225,232,234,.10)'], [.04, 'rgba(0,0,0,0)'], [.96, 'rgba(0,0,0,0)'], [.992, 'rgba(225,232,234,.08)'], [1, 'rgba(225,232,234,.36)']];
    plate(g, fade(g, 4, 0, w - 4, 0, ...edge), 4, 3, w - 8, h - 6, 50);
    // it has been dropped before
    for (let i = 0; i < 9; i++) {
      const a = r.int(0, 3), x = a & 1 ? w - 6.4 : 6.4, y = a & 2 ? h - r.range(58, 130) : r.range(58, 120); g.fillStyle = `rgba(214,220,222,${r.range(.25, .6)})`;
      g.beginPath(); g.ellipse(x, y, r.range(.5, 1.1), r.range(1, 3.6), 0, 0, 7); g.fill();
    }
    plate(g, '#050607', 8.2, 7.2, w - 16.4, h - 14.4, 46); plate(g, fade(g, 0, 7, 0, h, [0, '#1b1d20'], [.1, '#101113'], [1, '#0a0b0c']), 9.2, 8.2, w - 18.4, h - 16.4, 45);
    g.lineWidth = 1; g.strokeStyle = 'rgba(190,200,206,.20)'; g.beginPath(); g.roundRect(9.2, 8.2, w - 18.4, h - 16.4, 45); g.stroke();
  }

  // ---- the screen, in its own
  shine(g) {
    const [x, y, w, h, r] = GLASS, d = this.d;
    // it lights the edge of its own glass
    g.save(); g.strokeStyle = 'rgba(92,98,150,.10)'; for (const k of [12, 8, 4.5, 2]) { g.lineWidth = k; g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke(); }
    g.restore();
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip();
    g.fillStyle = fade(g, 0, y, 0, y + h, [0, '#131732'], [.45, '#1c1a33'], [.8, '#2a1b2d'], [1, '#231624']); g.fillRect(x, y, w, h); this.door(g);
    // status bar
    type(g, 'No service', x + 27, 46, 14, sans(500, { color: INKS.dim })); g.fillStyle = INKS.text; type(g, '3:14', 180, 46.5, 17, sans(700, { align: 'center' }));
    const bx = x + w - 52, low = d.battery < 11 ? '#ff6a5a' : '#f0eef6'; type(g, `${d.battery}%`, bx - 6, 46, 14, sans(500, { color: INKS.dim, align: 'right' }));
    g.strokeStyle = 'rgba(226,226,240,.5)'; g.lineWidth = 1.3; g.beginPath(); g.roundRect(bx, 35, 23, 12, 3.6); g.stroke();
    plate(g, 'rgba(226,226,240,.5)', bx + 24.4, 38.6, 2, 4.8, 1); plate(g, low, bx + 2, 37, Math.max(2.4, 19 * d.battery / 100), 8, 2);
    // who it is
    g.strokeStyle = INKS.dim; g.lineWidth = 2.6; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(37, 82); g.lineTo(29, 91); g.lineTo(37, 100); g.stroke();
    g.fillStyle = '#4fae68'; disc(g, 70, 91, 19); g.fillStyle = '#f2f7f1'; g.beginPath(); g.moveTo(70, 80.5); g.lineTo(81, 90.5); g.lineTo(78, 90.5); g.lineTo(78, 100);
    g.lineTo(72.6, 100); g.lineTo(72.6, 93.4); g.lineTo(67.4, 93.4); g.lineTo(67.4, 100); g.lineTo(62, 100); g.lineTo(62, 90.5); g.lineTo(59, 90.5); g.closePath();
    g.fill();
    type(g, d.from, 100, 89, 21, sans(700, { color: INKS.text })); type(g, `${d.missed} missed calls`, 100, 108, 14, sans(500, { color: INKS.dim }));
    g.fillStyle = 'rgba(226,226,240,.13)'; g.fillRect(x, 124, w, 1);
    if (!this.low) type(g, 'Tonight 3:14', 180, 146, 13, sans(500, { color: INKS.dim, align: 'center' }));
    for (let i = 0; i < this.n - (this.pop < 1 ? 1 : 0); i++) this.bubble(g, this.rows[i]);
    // where one could answer
    g.strokeStyle = 'rgba(226,226,240,.26)'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(30, 650, 250, 38, 19); g.stroke();
    type(g, 'Message', 47, 674.6, 16, sans(500, { color: 'rgba(226,226,240,.36)' })); g.fillStyle = 'rgba(226,226,240,.14)'; disc(g, 309, 669, 18);
    g.strokeStyle = 'rgba(226,226,240,.5)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(309, 677); g.lineTo(309, 662); g.moveTo(302.5, 668); g.lineTo(309, 661.5);
    g.lineTo(315.5, 668); g.stroke(); plate(g, 'rgba(240,238,246,.72)', 126, 706, 108, 4.6, 2.3);
    this.pane(g); g.restore();
  }
  /** Whoever owns it has a picture of home on it: a door at the end of a passage, and light under the door. */
  door(g) {
    g.fillStyle = fade(g, 0, 330, 0, 604, [0, 'rgba(255,214,160,0)'], [1, 'rgba(255,214,160,.035)']); g.fillRect(122, 360, 116, 244); g.strokeStyle = 'rgba(10,6,14,.55)';
    g.lineWidth = 2; g.strokeRect(122, 360, 116, 244); g.strokeStyle = 'rgba(10,6,14,.28)'; g.lineWidth = 1.4;
    for (const y of [376, 486]) g.strokeRect(138, y, 84, y === 376 ? 94 : 98);
    g.fillStyle = 'rgba(255,214,160,.16)'; disc(g, 229, 488, 2.6);
    g.fillStyle = fade(g, 0, 604, 0, 720, [0, 'rgba(255,190,112,.42)'], [.25, 'rgba(255,178,100,.15)'], [1, 'rgba(255,170,96,0)']); g.beginPath(); g.moveTo(124, 604);
    g.lineTo(236, 604); g.lineTo(296, 720); g.lineTo(64, 720); g.closePath(); g.fill();
    lamp(g, 180, 604, 118, 'rgba(255,190,112,.30)', 'rgba(255,190,112,0)', .30); plate(g, '#ffe0ae', 124, 602.4, 112, 2.6, 1);
  }
  bubble(g, b) {
    plate(g, INKS.bubble, b.x, b.y, b.w, b.h, Math.min(20, b.h / 2)); g.beginPath(); g.moveTo(b.x + 3, b.y + b.h - 17);
    g.quadraticCurveTo(b.x + 1, b.y + b.h - 3, b.x - 6, b.y + b.h); g.quadraticCurveTo(b.x + 7, b.y + b.h + 2, b.x + 16, b.y + b.h - 4); g.fill();
    b.lines.forEach((l, i) => type(g, l, b.x + 16, b.y + (b.h - b.lines.length * this.lead) / 2 + this.lead * (i + .5) + this.size * .36, this.size, sans(500, { color: INKS.text })));
  }
  /** What is on the glass and not behind it: the hall, a thumb, a fall. */
  pane(g) {
    const [x, y, w, h] = GLASS, r = rng(this.d.missed * 7 + 1); tubes(g, x, y, w, h, .045);
    g.save(); g.translate(250 + r.range(-26, 22), 560 + r.range(-34, 26)); g.rotate(r.range(-.7, -.2)); g.beginPath(); g.ellipse(0, 0, 37, 50, 0, 0, 7); g.clip();
    lamp(g, 0, 0, 52, 'rgba(214,218,236,.075)', 'rgba(214,218,236,.02)');
    g.strokeStyle = 'rgba(224,228,244,.13)'; g.lineWidth = 1.15;
    for (let i = 1; i < 19; i++) {
      const k = i * 3.1; g.beginPath();
      for (let a = 0; a <= 40; a++) {
        const t = -3.5 + a / 40 * 7, q = k * (1 + .07 * Math.sin(t * 2 + i * .4)) + Math.sin(t * 5 + i) * .5;
        const px = Math.sin(t) * q * .86, py = -Math.cos(t) * q * (Math.cos(t) < 0 ? 1.5 : 1.02) + 7; if (r() < .05) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.stroke();
    }
    g.restore();
    if (!this.cracked) return;                                              // from the corner it landed on
    const ox = x + w - 3, oy = y + h * .66, paths = [];
    for (let i = 0; i < 6; i++) {
      let a = Math.PI * (.62 + i * .155) + r.range(-.08, .08), px = ox, py = oy; const p = [[px, py]], n = r.int(3, i === 2 || i === 3 ? 10 : 5);
      for (let k = 0; k < n; k++) { a += r.range(-.24, .24); const s = r.range(13, 34); px += Math.cos(a) * s; py += Math.sin(a) * s; p.push([px, py]); }
      paths.push(p);
    }
    g.lineJoin = 'round';
    for (const [dx, dy, c, lw] of [[.8, .9, 'rgba(6,6,14,.55)', 1.3], [0, 0, 'rgba(226,232,246,.55)', .75]]) {
      g.strokeStyle = c; g.lineWidth = lw; for (const p of paths) { g.beginPath(); for (const [a, b] of p) g.lineTo(a + dx, b + dy); g.stroke(); }
      g.beginPath(); for (let i = 0; i < 5; i++) { const a = paths[i][1], b = paths[i + 1][1]; g.moveTo(a[0] + dx, a[1] + dy); g.lineTo(b[0] + dx, b[1] + dy); }
      g.stroke();
    }
    lamp(g, ox, oy, 15, 'rgba(232,236,248,.28)', 'rgba(232,236,248,0)');
  }
  /** The next message on its way, and the one that has just come. */
  blink(g, at) {
    if (!this.hand.up || this.hand.lift.x < .05) return; at(0, 0);
    if (this.pop < 1) {
      const b = this.rows[this.n - 1], e = 1 - (1 - this.pop) ** 3, k = .86 + .14 * e; g.globalAlpha = Math.min(1, this.pop * 2.2); g.translate(b.x, b.y + b.h);
      g.scale(k, k); g.translate(-b.x, -b.y - b.h); this.bubble(g, b); g.globalAlpha = 1; at(0, 0);
    }
    if (this.n >= this.d.lines.length || this.t < TYPING) return; const b = this.rows[this.n], still = this.hand.hooks.reduced();
    plate(g, INKS.bubble, b.x, b.y, 66, 40, 20);
    for (let i = 0; i < 3; i++) {
      const q = still ? .6 : .5 + .5 * Math.sin(this.t * 15 - i * 1.1); g.fillStyle = INKS.text; g.globalAlpha = .3 + .5 * q; disc(g, b.x + 21 + i * 12, b.y + 20 - (still ? 0 : q * 2.4), 4);
    }
    g.globalAlpha = 1;
  }
  words() {
    const d = this.d;
    return `Somebody\u2019s telephone. ${d.missed} missed calls from ${d.from}. Messages from ${d.from}: ${d.lines.map(l => /[.?!]$/.test(l) ? l : l + '.').join(' ')} It is 3:14. Battery ${d.battery} percent.`;
  }
}

/* ================================================================ the computer at a gate ===================================== */

const TUBE = { back: '#050b12', bar: '#143a55', barText: '#d5edf7', label: '#3f8f6c', text: '#7ff0ad', late: '#ffb648', rule: 'rgba(95,190,150,.35)' };
const DESK = { wide: { w: 900, h: 700, cols: 54, value: 19, share: .62 }, tall: { w: 600, h: 720, cols: 37, value: 13, share: .94 } }, NECK = 62;
export class Screen {
  constructor(d, hand) { this.d = d; this.hand = hand; this.n = 0; this.t = 0; this.clock = 0; this.on = true; this.flip = false; this.heard = false; }
  layout(W, H) {
    const P = this.P = DESK[shape(W, H) === 'tall' ? 'tall' : 'wide'], r = room(W, H, P.w, P.h, { share: P.share, show: .99 }); this.compose();
    return { ...r, stiff: true, lean: 3, tilt: P === DESK.tall ? 0 : -.5, from: 0, breathes: 0 };
  }
  /** Cut everything into lines of the screen: { label, value, late, rule }. */
  compose() {
    const P = this.P, [x, , w] = this.glass, cell = (w - 30) / P.cols; this.x = x + 15; this.cell = cell; this.size = cell / wide('0', 1, mono(400)); this.lines = [];
    let late = false;
    const words = (s, n) => {
      const out = []; let cur = ''; for (const q of s.split(' ')) { const t = cur ? `${cur} ${q}` : q; if (cur && t.length > n) { out.push(cur); cur = q; } else cur = t; } return [...out, cur];
    };
    for (const row of this.d.rows) {
      if (!row) { this.lines.push({ rule: true }); late = true; continue; }
      const [label, value] = row, over = label.length > P.value - 2, parts = words(value, P.cols - P.value - 1); if (over) this.lines.push({ label, late });
      parts.forEach((v, i) => this.lines.push({ label: i || over ? '' : label, value: v, late }));
    }
    const top = this.glass[1], h = this.glass[3]; this.pitch = Math.min(this.size * 1.62, (h - 92) / (this.lines.length + 1.6)); this.y0 = top + 64 + this.pitch * .95;
  }
  get glass() { const { w, h } = this.P; return [36, 34, w - 72, h - NECK - 98]; }
  finish() { this.n = this.lines.length; this.heard = true; this.hand.relight(); }
  get restless() { return this.hand.up && (this.n < this.lines.length || this.flip); }
  step(dt) {
    const h = this.hand; this.flip = false; if (!h.up) return; if (h.lift.x < .55) return;
    if (!this.heard) { this.heard = true; h.hooks.sound('typing'); }
    const all = this.lines.length;
    if (this.n < all) { this.t += dt; const due = Math.min(all, Math.ceil(this.t / .85 * all)); if (due > this.n) { this.n = due; h.relight(); } return; }
    if (h.hooks.reduced()) return; this.clock += dt; const on = this.clock % 1.06 < .6; this.flip = on !== this.on; this.on = on;
  }
  art(g) {
    const { w } = this.P, h = this.P.h - NECK, [x, y, gw, gh] = this.glass, r = rng(41), cx = w / 2;
    // what it stands on goes down behind the counter
    g.fillStyle = fade(g, cx - 74, 0, cx + 74, 0, [0, '#3a3e41'], [.06, '#1d2022'], [.5, '#2a2d30'], [.94, '#17191b'], [1, '#2e3235']); g.beginPath();
    g.moveTo(cx - 66, h - 12); g.lineTo(cx + 66, h - 12); g.lineTo(cx + 74, this.P.h); g.lineTo(cx - 74, this.P.h); g.fill();
    g.fillStyle = fade(g, 0, h - 8, 0, h + 34, [0, 'rgba(0,0,0,.72)'], [1, 'rgba(0,0,0,0)']); g.fill();
    // the frame: a moulding with a soft outer edge and a slope down to the glass
    plate(g, fade(g, 0, 0, 0, h, [0, '#8a8f91'], [.006, '#54585b'], [.02, '#383b3e'], [.86, '#2b2e30'], [.965, '#1d1f21'], [.995, '#121415'], [1, '#33373a']), 2, 2, w - 4, h - 4, 17);
    const edge = [[0, 'rgba(216,224,228,.30)'], [.005, 'rgba(216,224,228,.08)'], [.03, 'rgba(0,0,0,0)'], [.99, 'rgba(0,0,0,.18)'], [1, 'rgba(216,224,228,.16)']];
    plate(g, fade(g, 0, 0, w, 0, ...edge), 2, 2, w - 4, h - 4, 17);
    // the grain of the plastic, and where hands go
    g.fillStyle = 'rgba(232,236,236,.030)'; for (let i = 0; i < 1100; i++) g.fillRect(r() * w, r() * h, 1.3, 1.3);
    lamp(g, cx, h - 30, 130, 'rgba(214,214,204,.085)', 'rgba(214,214,204,0)', .25);
    const a = 11, X = x + gw, Y = y + gh, slope = (c, ...p) => { g.fillStyle = c; g.beginPath(); for (const q of p) g.lineTo(...q); g.fill(); };
    slope('rgba(0,0,0,.34)', [x - a, y - a], [X + a, y - a], [X, y], [x, y]); slope('rgba(0,0,0,.20)', [x - a, y - a], [x, y], [x, Y], [x - a, Y + a]);
    slope('rgba(190,198,202,.10)', [X + a, y - a], [X + a, Y + a], [X, Y], [X, y]); slope('rgba(190,198,202,.17)', [x - a, Y + a], [x, Y], [X, Y], [X + a, Y + a]);
    g.strokeStyle = 'rgba(190,200,204,.13)'; g.lineWidth = 1; g.strokeRect(x - a, y - a, gw + a * 2, gh + a * 2); g.fillStyle = '#050607'; g.fillRect(x - 1, y - 1, gw + 2, gh + 2);
    g.fillStyle = '#a4aaab'; const lw = LOGO.width * 9.6 / LOGO.cap; drawLogo(g, cx - lw / 2, h - 33, 9.6);
    for (let i = 0; i < 4; i++) {
      plate(g, '#111314', w - 172 + i * 23, h - 38, 15, 9, 2); g.fillStyle = 'rgba(200,208,210,.22)'; g.fillRect(w - 171 + i * 23, h - 38, 13, 1);
    }
    // an inventory number, because everything here has one
    g.save(); g.translate(40, h - 45); g.rotate(-.012); plate(g, '#cfcabb', 0, 0, 86, 24, 2); g.fillStyle = '#1b1a17';
    for (let i = 0, q = 5; q < 48; i++) { const b = r.pick([1, 1, 1.8, 2.6]); g.fillRect(q, 4, b, 11); q += b + r.pick([1, 1.4, 2.2]); }
    type(g, '0314', 53, 14.6, 11, mono(700, { color: '#1b1a17' })); g.restore();
  }
  shine(g) {
    const [x, y, w, h] = this.glass, { P, size } = this;
    g.save(); g.strokeStyle = 'rgba(70,150,150,.055)'; for (const k of [34, 24, 15, 8]) { g.lineWidth = k; g.strokeRect(x, y, w, h); }
    g.restore(); const ly = P.h - NECK - 33.5; g.fillStyle = '#54e07f'; disc(g, P.w - 54, ly, 2.9);
    lamp(g, P.w - 54, ly, 12, 'rgba(84,224,127,.5)', 'rgba(84,224,127,0)');
    // the lamps behind the panel leak at the corners
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = TUBE.back; g.fillRect(x, y, w, h);
    for (const [a, b] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) lamp(g, a, b, w * .42, 'rgba(52,86,112,.30)', 'rgba(52,86,112,0)', .8);
    const o = mono(700), left = this.x + this.cell * .5, right = x + w - 15 - this.cell * .5; g.fillStyle = TUBE.bar; g.fillRect(x, y, w, 50);
    g.fillStyle = 'rgba(160,214,236,.25)'; g.fillRect(x, y + 50, w, 1.4); type(g, this.d.title, left, y + 34, size * 1.06, { ...o, color: TUBE.barText, max: w * .7 });
    type(g, this.d.clock, right, y + 34, size * 1.06, { ...o, color: TUBE.barText, align: 'right' });
    for (let i = 0; i < Math.min(this.n, this.lines.length); i++) this.row(g, this.lines[i], this.y0 + i * this.pitch); this.face(g, x, y, w, h); g.restore();
  }
  row(g, l, y) {
    const left = this.x + this.cell * .5, o = mono(400); if (l.rule) { g.fillStyle = TUBE.rule; g.fillRect(left, y - this.size * .32, this.cell * (this.P.cols - 1), 1.3); return; }
    if (l.label) type(g, l.label, left, y, this.size, { ...o, color: TUBE.label });
    if (l.value) type(g, l.value, left + this.cell * this.P.value, y, this.size, mono(700, { color: l.late ? TUBE.late : TUBE.text }));
  }
  /** The face of an old panel: rows of pixels one can almost count, and the ceiling. */
  face(g, x, y, w, h) { g.fillStyle = 'rgba(0,4,8,.13)'; for (let j = y; j < y + h; j += 2.4) g.fillRect(x, j, w, .9); tubes(g, x, y, w, h, .05); }
  blink(g, at) {
    if (!this.on && this.n >= this.lines.length) return; at(0, 0); const i = Math.min(this.n, this.lines.length), y = this.y0 + i * this.pitch; g.fillStyle = TUBE.late;
    g.fillRect(this.x + this.cell * .5, y - this.size * .74, this.cell * .92, this.size * .9);
  }
  words() { const d = this.d; return `The computer behind the counter. ${spoken(d.title)}. ${d.clock}. ${d.rows.filter(Boolean).map(([a, b]) => `${spoken(a)}: ${spoken(b)}`).join('. ')}.`; }
}
