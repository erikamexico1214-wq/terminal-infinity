// A passport, open at the photograph. Not one of a country: of a place where one changes.
import { rng } from '../core/rng.js';
import { CRYSTALS, LOGO, drawInfinity, drawLogo } from './theme.js';
import { canvas, wearInk } from './paper.js';
import { fade, mono, print, room, sans, scrawl, seedOf, shape, spoken, stock, type, wide } from './read_kit.js';

const INK = '#1c1b19', COVER = '#571a22', PADS = ['#3a4a86', '#7a2f3a', '#2d6b57', '#5a3d7a', '#33383f'];
export class Passport {
  constructor(d) { this.d = d; this.seed = seedOf(JSON.stringify(d.fields) + d.stamps.map(s => s.text).join()); }
  layout(W, H) {
    const s = shape(W, H), up = s === 'tall'; this.side = s === 'low';        // on a telephone held sideways the two pages lie beside each other
    if (this.side) return { ...room(W, H, 730, 500, { share: .80, show: .96, high: .90 }), stiff: true, lean: 4, tilt: -.8, from: 7 };
    return { ...room(W, H, 520, 736, { share: .93, show: .975 }), stiff: true, lean: 4, tilt: up ? .8 : 1.8, from: up ? -6 : 11, side: up ? 0 : .06 };
  }
  art(g, scale) {
    const [w, h] = this.side ? [730, 500] : [520, 736]; g.save(); g.fillStyle = COVER; g.beginPath(); g.roundRect(0, 0, w, h, 15); g.fill();
    g.strokeStyle = 'rgba(255,214,200,.22)'; g.lineWidth = 1.4; g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, 14); g.stroke();
    if (this.side) {
      this.page(g, scale, 7, 6, 356, 488, k => this.bearer(k, 356, 488, scale), 3); this.page(g, scale, 367, 6, 356, 488, k => this.visas(k, 356, 488), 4); this.spine(g, 365, 6, 488, true);
    } else {
      this.page(g, scale, 7, 6, 506, 360, k => this.visas(k, 506, 360), 4); this.page(g, scale, 7, 370, 506, 360, k => this.bearer(k, 506, 360, scale), 3); this.spine(g, 7, 368, 506, false);
    }
    g.restore();
  }
  page(g, scale, x, y, w, h, draw, tone) {
    g.save(); g.translate(x, y); g.beginPath(); g.roundRect(0, 0, w, h, 9); g.fillStyle = '#c9c2b2'; g.fill(); g.beginPath(); g.roundRect(0, 0, w - 1.6, h - 1.4, 9);
    stock(g, '#f6f4ef', .30); g.clip(); guilloche(g, w, h, tone); draw(g); g.restore();
  }
  /** The fold, and the thread it is sewn with. */
  spine(g, x, y, l, upright) {
    g.save(); g.translate(x, y); if (upright) { g.rotate(Math.PI / 2); g.scale(1, -1); }
    g.fillStyle = fade(g, 0, -34, 0, 0, [0, 'rgba(50,38,30,0)'], [.7, 'rgba(50,38,30,.10)'], [1, 'rgba(40,28,22,.44)']); g.fillRect(0, -34, l, 34);
    g.fillStyle = fade(g, 0, 0, 0, 40, [0, 'rgba(40,28,22,.40)'], [.2, 'rgba(50,38,30,.13)'], [1, 'rgba(50,38,30,0)']); g.fillRect(0, 0, l, 40);
    g.fillStyle = 'rgba(30,18,14,.6)'; g.fillRect(0, -.8, l, 1.6);
    g.strokeStyle = '#efe6d6'; g.lineWidth = 1.6; g.beginPath(); for (let i = 0; i < 9; i++) { const at = l * (i + .22) / 9; g.moveTo(at, 0); g.lineTo(at + l * .062, 0); } g.stroke(); g.restore();
  }
  visas(g, w, h) {
    const d = this.d, scale = g.getTransform().a, c = d.stamps.find(s => s.pen); type(g, 'Visas', 24, 33, 15, sans(700, { color: 'rgba(60,54,70,.74)' }));
    type(g, '14', w - 24, 33, 15, mono(400, { color: 'rgba(60,54,70,.74)', align: 'right' })); g.save(); g.fillStyle = 'rgba(70,90,120,.055)';
    drawInfinity(g, w / 2, h / 2 + 8, Math.min(h, w) * .42); g.restore();
    // one stamp with room for a note under it, or several, as they came
    const flat = w > 400, r = rng(this.seed), place = i => (flat ? (c ? [.47, .42, 1.34] : [.30 + i * .40, .45 + i * .18, 1.08]) : c ? [.5, .33, 1.12] : [.46 + i * .08, .33 + i * .34, 1]);
    d.stamps.forEach((s, i) => {
      const known = s.id !== undefined, id = known ? s.id : r.int(0, 4), [x, y, k] = place(i), ink = known ? CRYSTALS[id].ink : PADS[(id + i * 2) % 5];
      entryStamp(g, x * w, y * h, k, scale, { text: s.text, line: s.line, ink, shape: known ? id % 4 : (r.int(0, 3) + i) % 4, turn: [-.13, .09, -.06, .11][(id + i) % 4] });
    });
    if (c) print(g, scale, k => {
      k.save(); k.translate(flat ? 54 : 26, h * (flat ? .79 : .66)); k.rotate(-.055);
      scrawl(k, c.pen, 0, 0, flat ? 42 : 36, w - (flat ? 96 : 50), { seed: this.seed % 71, lines: 2, leading: 1.3, weight: 1.05 }); k.restore();
    }, { cover: 1.07, seed: 11 });
  }
  bearer(g, w, h, scale) {
    const d = this.d, flat = w > 400, hue = 'rgba(54,48,64,.80)', L = 24; type(g, 'Passport', L, 33, 15, sans(700, { color: hue })); g.fillStyle = hue;
    drawLogo(g, w - 24 - LOGO.width * 10.6 / LOGO.cap, 27.6, 10.6);
    const pw = flat ? 152 : 138, ph = pw * 1.285, py = 50; portrait(g, L, py, pw, ph, scale, this.seed);
    if (flat) {
      const x = L + pw + 24, cw = w - x - 20;
      d.fields.forEach(([a, b], i) => {
        const two = i > 1, cx = two ? x + ((i - 2) % 2) * cw * .52 : x, cy = py + 10 + (two ? 2 + ((i - 2) / 2 | 0) : i) * 41;
        type(g, a, cx, cy, 11.5, sans(500, { color: hue })); type(g, b, cx, cy + 19, 18.5, mono(700, { color: INK, max: two ? cw * .5 : cw }));
      });
      this.signature(g, x, py + ph - 3, cw);
    } else {
      const x = L + pw + 18;
      d.fields.forEach(([a, b], i) => {
        const right = i < 4, cx = right ? x : i === 4 ? L : x, cy = right ? py + 11 + i * 46 : py + ph + 26; type(g, a, cx, cy, 11.5, sans(500, { color: hue }));
        type(g, b, cx, cy + 20, 18, mono(700, { color: INK, max: right ? w - x - 14 : 150 }));
      });
      this.signature(g, L, py + ph + 96, w - 2 * L);
    }
    // the two lines a machine reads
    const name = Object.fromEntries(d.fields), mrz = s => s.replace(/ /g, '<').padEnd(44, '<').slice(0, 44);
    const rows = [mrz(`P<TIO${name.Surname}<<${name['Given names']}`), mrz('0000314<<3TIO0003143X0003151<<<<<<<<<<<<<<<3')];
    const cell = (w - 2 * L) / 44, size = cell / wide('0', 1, mono(400)); g.fillStyle = 'rgba(255,255,255,.34)'; g.fillRect(0, h - 62, w, 62);
    print(g, scale, k => rows.forEach((s, j) => [...s].forEach((c, i) => type(k, c, L + i * cell, h - 40 + j * 20, size, mono(700, { color: INK })))), { cover: 1.05 });
    // pressed through both, half on the photograph
    g.save(); g.translate(L + pw - 6, py + ph - 26); g.rotate(-.2);
    for (const [o, c] of [[.9, 'rgba(255,255,255,.34)'], [-.5, 'rgba(40,34,40,.22)']]) {
      g.strokeStyle = g.fillStyle = c; g.lineWidth = 1.6; for (const q of [36, 30]) { g.beginPath(); g.arc(o, o, q, 0, 7); g.stroke(); }
      drawInfinity(g, o, o, 19);
      for (let i = 0; i < 28; i++) {
        const t = i / 28 * 6.283; g.beginPath(); g.moveTo(o + Math.cos(t) * 31, o + Math.sin(t) * 31); g.lineTo(o + Math.cos(t) * 35, o + Math.sin(t) * 35); g.stroke();
      }
    }
    g.restore();
  }
  signature(g, x, y, w) {
    g.fillStyle = 'rgba(54,48,64,.4)'; g.fillRect(x, y, Math.min(w, 230), .9); const r = rng(this.seed + 9); g.save(); g.translate(x + 16, y - 9);
    g.strokeStyle = '#26324f'; g.lineWidth = 1.7; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, 2); g.bezierCurveTo(6, -40, 26, -34, 16, -2);
    g.bezierCurveTo(12, 12, 2, 2, 22, -10); let at = 24;
    for (let i = 0; i < 8; i++) {
      const s = r.range(7, 13), a = r.range(6, 13) * (1 - i * .08); g.bezierCurveTo(at + s * .3, -a * 1.4, at + s * .6, -a, at + s * .6, 0);
      g.bezierCurveTo(at + s * .7, 4, at + s, 2, at + s, -2); at += s;
    }
    g.bezierCurveTo(at + 20, -6, at + 40, -12, at + 64, -16); g.stroke(); g.restore();
  }
  words() {
    const d = this.d;
    return `A passport, open at the photograph. The photograph shows the back of a head. ${d.fields.map(([a, b]) => `${a}: ${b.toLowerCase()}`).join('. ')}. ${d.stamps.map(s => `A stamp: ${spoken(s.text)}, ${s.line.toLowerCase()}.${s.pen ? ` Written under it by hand: ${s.pen}.` : ''}`).join(' ')}`;
  }
}
/** Lines no photocopier can follow: a few hundred waves that pull at each other, in two pale inks that change colour across the page. */
function guilloche(g, w, h, tone) {
  const inks = [['rgba(52,128,162,', 'rgba(196,84,116,'], ['rgba(58,150,112,', 'rgba(150,84,178,']][tone & 1]; g.save(); g.lineWidth = .55;
  inks.forEach((c, n) => {
    g.strokeStyle = fade(g, 0, 0, w, n ? h : 0, [0, c + '.50)'], [.5, inks[1 - n] + '.34)'], [1, c + '.50)']);
    for (let i = -2; i < 26; i++) {
      g.beginPath();
      for (let x = 0; x <= w; x += 7) {
        const t = x / w * 6.283, y = h * (i + .5) / 24 + Math.sin(t * (2 + n) + i * .32) * h * .055 + Math.sin(t * 5 - i * .5 + n) * h * .018; x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    }
  });
  g.translate(w * .78, h * .56); const R = Math.min(w, h) * .34;
  for (let k = 0; k < 22; k++) {
    g.strokeStyle = inks[k & 1] + '.40)'; g.beginPath();
    for (let i = 0; i <= 120; i++) {
      const a = i / 120 * 6.283, q = R * (.34 + .03 * k + .11 * Math.sin(a * 9 + k * .26) * (1 - k / 26)); i ? g.lineTo(Math.cos(a) * q, Math.sin(a) * q) : g.moveTo(Math.cos(a) * q, Math.sin(a) * q);
    }
    g.stroke();
  }
  g.restore();
}
/** Somebody at a desk let somebody in. Four shapes, one rubber. */
function entryStamp(g, x, y, k, scale, { text, line, ink, shape, turn }) {
  const W = 190, H = 112, c = canvas(W * 1.2 * k * scale, H * 1.2 * k * scale), q = c.getContext('2d'), s = k * scale;
  q.setTransform(s, 0, 0, s, c.width / 2, c.height / 2); q.strokeStyle = q.fillStyle = ink; q.lineJoin = 'round';
  const frame = (a, b) => {
    q.beginPath();
    if (shape === 1) q.ellipse(0, 0, a, b, 0, 0, 7); else if (shape === 2) {
      for (const [i, j] of [[-1, -.55], [-.84, -1], [.84, -1], [1, -.55], [1, .55], [.84, 1], [-.84, 1], [-1, .55]]) q.lineTo(a * i, b * j); q.closePath();
    } else if (shape === 3) {
      for (const [i, j] of [[-1, 0], [-.76, -1], [.76, -1], [1, 0], [.76, 1], [-.76, 1]]) q.lineTo(a * i, b * j); q.closePath();
    } else q.roundRect(-a, -b, a * 2, b * 2, 7);
    q.stroke();
  };
  q.lineWidth = 3.1; frame(shape === 1 ? 93 : 91, shape === 1 ? 52 : 47); q.lineWidth = 1.2; frame(shape === 1 ? 87 : 85.5, shape === 1 ? 46.5 : 41.5);
  drawLogo(q, -LOGO.width * 7.2 / LOGO.cap / 2, -28, 7.2); type(q, text, 0, 6, 25, sans(700, { align: 'center', max: shape === 0 ? 156 : 146 }));
  q.fillRect(-58, 13.4, 116, 1.5); type(q, line, 0, 30, 14, mono(700, { align: 'center', max: 118 }));
  wearInk(q, .80, 3 + shape, Math.max(.6, s * .55)); g.save(); g.translate(x, y); g.rotate(turn); g.globalCompositeOperation = 'multiply';
  const a = c.width / scale, b = c.height / scale; g.globalAlpha = .2; g.drawImage(c, -a / 2 + 1, -b / 2 + .8, a, b); g.globalAlpha = .93;
  g.drawImage(c, -a / 2, -b / 2, a, b); g.restore(); c.width = 1;
}
/** The photograph. Whoever it is was looking the other way. */
function portrait(g, x, y, w, h, scale, seed) {
  // a little less sharp than the print around it: a booth, not a studio
  const r = rng(seed), W = 146, H = 188, k = Math.min(1.5, scale * .85), c = canvas(W * k, H * k), q = c.getContext('2d'); q.scale(c.width / W, c.height / H);
  const fill = (...p) => { q.fillStyle = fade(q, ...p); }, way = (...p) => { q.beginPath(); q.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 6) q.bezierCurveTo(...p.slice(i, i + 6)); };
  // a flash, and the shadow it throws on the wall
  fill(0, 0, W, H, [0, '#d3dbde'], [.55, '#bcc6ca'], [1, '#97a2a8']); q.fillRect(0, 0, W, H); const sh = q.createRadialGradient(90, 88, 24, 90, 92, 72);
  sh.addColorStop(0, 'rgba(52,62,70,.55)'); sh.addColorStop(1, 'rgba(52,62,70,0)'); q.fillStyle = sh; q.fillRect(0, 0, W, H);
  // ears, and everything of the neck that hair does not cover
  for (const s of [-1, 1]) {
    const ex = 73 + s * 37.6; fill(ex + s * 6, 0, ex - s * 4, 0, [0, s < 0 ? '#d3a58c' : '#a97b66'], [1, s < 0 ? '#9b6b55' : '#7c523f']);
    way(ex - s * 3, 72, ex + s * 3, 67, ex + s * 8, 71, ex + s * 6.4, 80, ex + s * 5.4, 88, ex + s * 2.6, 95, ex - s * 2.6, 95); q.closePath(); q.fill();
    q.strokeStyle = 'rgba(86,48,34,.35)'; q.lineWidth = .9; way(ex + s * 2.4, 73, ex + s * 4.4, 78, ex + s * 3, 88, ex - s * .4, 92); q.stroke();
  }
  fill(40, 0, 106, 0, [0, '#9a7059'], [.22, '#cc9f86'], [.58, '#c09078'], [.86, '#8d6350'], [1, '#6f4a3a']);
  way(37, 80, 38, 98, 44, 106, 51, 112, 55, 124, 52, 136, 42, 146); q.lineTo(106, 146); q.bezierCurveTo(95, 136, 91, 124, 95, 112);
  q.bezierCurveTo(102, 106, 108, 98, 109, 80); q.closePath(); q.fill();
  fill(0, 106, 0, 142, [0, 'rgba(60,30,18,.42)'], [.5, 'rgba(60,30,18,.08)'], [1, 'rgba(50,26,16,.40)']); q.fill(); q.strokeStyle = 'rgba(90,54,40,.35)';
  q.lineWidth = .8; for (const t of [126, 131]) { way(58, t, 66, t + 2, 80, t + 2, 89, t - .6); q.stroke(); }
  // hair: a dark cap with an edge that is not an edge, then every strand from the crown outwards and down
  const cap = () => {
    way(38.4, 84, 29, 36, 49, 17, 74, 17, 98.5, 17, 117, 36, 107.8, 84, 107, 93, 103, 101, 97, 109, 93, 114, 86, 117.5, 74, 117.5, 62, 117.5, 54, 114, 50, 109, 43.5, 101, 39.6, 93, 38.4, 84);
    q.closePath();
  };
  fill(36, 18, 108, 112, [0, '#54402f'], [.45, '#34251b'], [1, '#1d140e']); cap(); q.fill(); const cx = 79, cy = 43;
  for (let i = 0; i < 1900; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 31, px = cx + Math.cos(a) * d, py = cy + Math.sin(a) * d * .92, ta = a + .62 * (1 - d / 36), fall = Math.max(0, Math.sin(ta) * .5 + .5);
    const l = r.range(8, 20) + fall * r.range(8, 26), ex = px + Math.cos(ta) * l * (1 - fall * .35), ey = py + Math.sin(ta) * l * .5 + l * (.25 + fall * .62);
    if (ey > 117 - ((ex - 73) / 34) ** 2 * 22 || Math.hypot((ex - 73) / 37.5, (ey - 62) / 47) > 1.03) continue;
    const lit = Math.exp(-(((py - 38 + (px - 70) * .22) / 13) ** 2)) * (px < 86 ? 1 : .5) + .25 * Math.exp(-(((px - 48) / 9) ** 2)), v = r();
    q.strokeStyle = v < .48 ? `rgba(14,8,5,${r.range(.18, .55)})` : `rgba(${128 + lit * 78 | 0},${94 + lit * 66 | 0},${66 + lit * 56 | 0},${(.05 + lit * .25) * r.range(.4, 1.3)})`;
    q.lineWidth = r.range(.35, 1); q.beginPath(); q.moveTo(px, py); q.quadraticCurveTo(px + Math.cos(ta) * l * .6, py + Math.sin(ta) * l * .4, ex, ey); q.stroke();
  }
  // it was cut some weeks ago
  for (let i = 0; i < 420; i++) {
    const t = r(), px = 48 + t * 50, e = Math.abs(t - .5) * 2, py = 116 - e ** 2.2 * 12 + r.range(-3, 6) * (1 - e * .5);
    q.strokeStyle = `rgba(30,18,12,${r.range(.12, .5)})`; q.lineWidth = .55; q.beginPath(); q.moveTo(px, py);
    q.lineTo(px + (73 - px) * .03 + r.range(-.5, .5), py + r.range(1.4, 4)); q.stroke();
  }
  for (let i = 0; i < 60; i++) {
    const a = -Math.PI * r.range(.02, .98), px = 73 + Math.cos(a) * 35.5, py = 52 + Math.sin(a) * 34.6; q.strokeStyle = `rgba(52,36,26,${r.range(.2, .6)})`;
    q.lineWidth = .45; q.beginPath(); q.moveTo(px, py);
    q.quadraticCurveTo(px + Math.cos(a) * 2, py + Math.sin(a) * 2.4, px + Math.cos(a + .6) * r.range(2, 5), py + Math.sin(a + .6) * r.range(2, 5)); q.stroke();
  }
  // a coat, collar up
  fill(0, 132, 0, H, [0, '#434c56'], [1, '#1f2429']); way(0, 172, 10, 154, 32, 148, 44, 139, 60, 150, 88, 150, 102, 139, 114, 148, 136, 154, 146, 172); q.lineTo(W, H);
  q.lineTo(0, H); q.closePath(); q.fill(); fill(0, 126, 0, 156, [0, '#6a7580'], [.25, '#4a545e'], [1, '#2a3138']);
  way(43, 132, 58, 143, 88, 143, 103, 132, 110, 140, 112, 148, 109, 155, 90, 162, 56, 162, 37, 155, 34, 148, 36, 140, 43, 132); q.fill();
  q.strokeStyle = 'rgba(10,13,16,.65)'; q.lineWidth = 1.1; way(37, 155, 56, 163, 90, 163, 109, 155); q.stroke(); q.beginPath(); q.moveTo(73, 161); q.lineTo(73.4, H);
  q.stroke(); q.fillStyle = 'rgba(0,0,0,.34)'; way(50, 137, 62, 145, 84, 145, 96, 137, 84, 148, 62, 148, 50, 137); q.fill();
  for (let i = 0; i < 1500; i++) { q.fillStyle = r() < .5 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.07)'; q.fillRect(r() * W, r() * H, .9, .9); }
  const v = q.createRadialGradient(64, 76, 40, 73, 94, 124); v.addColorStop(0, 'rgba(255,255,255,.07)'); v.addColorStop(1, 'rgba(14,20,26,.30)'); q.fillStyle = v;
  q.fillRect(0, 0, W, H);
  g.save(); g.imageSmoothingQuality = 'high'; g.globalCompositeOperation = 'multiply'; g.globalAlpha = .96; g.drawImage(c, x, y, w, h);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = .13; g.fillStyle = '#e8e2d6'; g.fillRect(x, y, w, h); g.restore(); c.width = 1;
}
