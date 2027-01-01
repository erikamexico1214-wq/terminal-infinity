// The boarding pass in the player's hand.
//
// Three layers of canvas keep it cheap enough to hold up while walking:
//   art   - card, print, stamps, punched holes. Repainted only when the pass itself changes.
//   sheet - art plus the one line of ink that moves: the arrow back to the machine.
//   view  - sheet drawn as a bent card, column by column. Repainted only while the card is flexing.
// Where the card is (lift, roll, breathing) is a CSS transform on the view, so a card held still costs nothing.
import { SANS, MONO } from '../core/fonts.js';
import { COLOR, CRYSTALS, LOGO, drawInfinity, drawLogo } from './theme.js';
import { BARCODE_TEXT, barcode, canvas, paperTile, wearInk } from './paper.js';
import { STAMP_TILT, drawTime, soldCanvas, stampCanvas } from './stamps.js';

const LABEL = 'rgba(28,27,25,.66)', FAINT = 'rgba(28,27,25,.30)';
// Sizes and positions are in points on the card. `wide` is a real ATB2 pass (203 x 82 mm); `tall` is for portrait screens.
const LAYOUT = {
  wide: { w: 1040, h: 420, tear: 772, band: 50, stamp: 108, block: [800, 256, 212, 134],
    stamps: [0, 1, 2, 3, 4].map(i => [36 + 54 + i * 148, 281]) },
  tall: { w: 420, h: 740, tear: 173, band: 48, stamp: 112, block: [24, 64, 372, 92],              // the part you keep is on top, clear of the thumbs
    stamps: [[80, 459], [210, 459], [340, 459], [80, 603], [210, 603]] },
};

const text = (c, s, x, y, size, { weight = 500, family = SANS, color = COLOR.ink, align = 'left' } = {}) => {
  c.font = `${weight} ${size}px ${family}`; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(s, x, y); return c.measureText(s).width;
};
const label = (c, s, x, y, size = 12.5, align) => text(c, s, x, y, size, { color: LABEL, align });
/** The wayfinding arrow, centred, pointing up at turn 0. */
export function drawArrow(c, x, y, size, turn) {
  c.save(); c.translate(x, y); c.rotate(turn); c.scale(size / 24, size / 24); c.lineWidth = 3.4; c.lineJoin = 'miter'; c.lineCap = 'butt';
  c.beginPath(); c.moveTo(0, 11); c.lineTo(0, -8); c.moveTo(-9, 0.2); c.lineTo(0, -8.8); c.lineTo(9, .2); c.stroke(); c.restore();
}
/** Gate, seat: data, except that the ∞ is ours. */
function datum(c, s, x, y, size, align = 'left') {
  if (s !== '\u221e') return text(c, s, x, y, size, { weight: 700, family: MONO, align });
  const h = size * .60, w = h * LOGO.infW / LOGO.infH; c.fillStyle = COLOR.ink;
  drawInfinity(c, x + (align === 'right' ? -w / 2 : align === 'center' ? 0 : w / 2), y - size * .375, h); return w;
}
function bars(c, x, y, w, h) {
  const code = barcode(BARCODE_TEXT), k = w / code.width; c.fillStyle = COLOR.ink;
  for (const [at, wide] of code.bars) c.fillRect(x + at * k, y, wide * k - .12, h);
}

// --- what the printer puts on the card -------------------------------------------------------------------------
function printWide(c, d) {
  label(c, 'Passenger', 36, 82); text(c, d.name, 36, 107, 21, { weight: 700, family: MONO });
  label(c, 'Flight', 332, 82); text(c, d.flight, 332, 107, 21, { weight: 700, family: MONO });
  label(c, 'Date', 480, 82); text(c, d.date, 480, 107, 21, { weight: 700, family: MONO });
  label(c, 'Group', 628, 82); text(c, d.group, 628, 107, 21, { weight: 700, family: MONO });
  label(c, 'From', 36, 140); const w = text(c, d.from, 36, 180, 40, { weight: 700, family: MONO });
  label(c, 'To', 332, 140); text(c, d.to, 332, 180, 40, { weight: 700, family: MONO });
  c.strokeStyle = COLOR.ink; drawArrow(c, 36 + w + (296 - w) / 2 - 1, 165.5, 27, Math.PI / 2);
  label(c, 'Gate', 480, 140); datum(c, d.gate, 480, 180, 40);
  label(c, 'Boarding', 570, 140); c.fillStyle = COLOR.ink; drawTime(c, 568, 180, 40, 'left');
  label(c, 'Seat', 736, 140, 12.5, 'right'); datum(c, d.seat, 737, 180, 40, 'right');
  bars(c, 36, 354, 404, 36);
  label(c, 'Valid until 3:15. Gates close when', 480, 369); label(c, 'you stop looking for them.', 480, 387);
  // the part you keep
  label(c, 'Passenger', 800, 82); text(c, d.name, 800, 107, 21, { weight: 700, family: MONO });
  label(c, 'From', 800, 136); text(c, d.from, 800, 158, 18, { weight: 700, family: MONO });
  label(c, 'To', 930, 136); text(c, d.to, 930, 158, 18, { weight: 700, family: MONO });
  label(c, 'Gate', 800, 188); datum(c, d.gate, 800, 222, 32);
  label(c, 'Boarding', 866, 188); c.fillStyle = COLOR.ink; drawTime(c, 866, 222, 32, 'left');
  label(c, 'Seat', 1011, 188, 12.5, 'right'); datum(c, d.seat, 1012, 222, 32, 'right');
}
function printTall(c, d) {
  c.translate(0, 125);
  label(c, 'Passenger', 24, 80, 13.5); text(c, d.name, 24, 105, 21, { weight: 700, family: MONO });
  label(c, 'Date', 396, 80, 13.5, 'right'); text(c, d.date, 396, 105, 21, { weight: 700, family: MONO, align: 'right' });
  label(c, 'From', 24, 137, 13.5); const w = text(c, d.from, 24, 172, 36, { weight: 700, family: MONO });
  label(c, 'To', 396, 137, 13.5, 'right'); const t = text(c, d.to, 397, 172, 36, { weight: 700, family: MONO, align: 'right' });
  c.strokeStyle = COLOR.ink; drawArrow(c, (24 + w + 397 - t) / 2 - 1, 159, 25, Math.PI / 2);
  label(c, 'Gate', 24, 204, 13.5); datum(c, d.gate, 24, 236, 32);
  label(c, 'Boarding', 154, 204, 13.5); c.fillStyle = COLOR.ink; drawTime(c, 154, 236, 32, 'left');
  label(c, 'Seat', 396, 204, 13.5, 'right'); datum(c, d.seat, 397, 236, 32, 'right');
  label(c, 'Valid until', 284, 413, 13.5); c.fillStyle = COLOR.ink; drawTime(c, 283, 447, 32, 'left', '15');
  bars(c, 24, 561, 372, 34); c.translate(0, -125);
}

/** Paint the finished card. `ctx` is scaled so that one unit is one point of the layout. */
export function paintPass(ctx, kind, data, scale) {
  const L = LAYOUT[kind], { w, h } = L, tall = kind === 'tall';
  ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.clearRect(0, 0, w, h);
  ctx.beginPath(); ctx.roundRect(0, 0, w, h, 11); ctx.save(); ctx.clip();
  const stock = ctx.createPattern(paperTile(), 'repeat'); ctx.fillStyle = stock; ctx.fillRect(0, 0, w, h);
  // offset-printed form: band, headings, stamp boxes
  ctx.fillStyle = '#161514'; ctx.fillRect(0, 0, w, L.band);
  ctx.fillStyle = COLOR.paper; drawLogo(ctx, tall ? 24 : 36, L.band / 2, tall ? 15.5 : 17);
  if (tall) text(ctx, 'Boarding pass', 396, L.band / 2 + 5.2, 15, { color: COLOR.paper, align: 'right' });
  else { text(ctx, 'Boarding pass', 736, L.band / 2 + 5.4, 15.5, { color: COLOR.paper, align: 'right' }); text(ctx, 'Keep this part', 800, L.band / 2 + 5.4, 15.5, { color: COLOR.paper }); }
  L.stamps.forEach(([x, y], i) => {                                          // where each stamp is issued doubles as a list of places to go
    const s = L.stamp / 2, size = tall ? 13.5 : 12.5, [word, sign] = CRYSTALS[i].place.split(/ (?=\u221e)/);
    ctx.strokeStyle = FAINT; ctx.lineWidth = 1; ctx.setLineDash([1.2, 3]); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.roundRect(x - s + .5, y - s + .5, s * 2 - 1, s * 2 - 1, 5); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt';
    const w1 = label(ctx, word, x - s, y - s - 9, size); if (sign) { ctx.fillStyle = LABEL; drawInfinity(ctx, x - s + w1 + 13, y - s - 9 - size * .37, size * .62); }
  });
  // thermal print, on its own layer so that it can wear
  const ink = canvas(w * scale, h * scale), k = ink.getContext('2d'); k.setTransform(scale, 0, 0, scale, 0, 0);
  (tall ? printTall : printWide)(k, data);
  wearInk(k, 1.02, 11, scale); k.globalCompositeOperation = 'destination-out'; k.fillStyle = 'rgba(0,0,0,.7)';
  if (tall) { k.fillRect(173.4, L.tear, .6, h); k.fillRect(361, L.tear, .45, h); } else { k.fillRect(0, 103.4, w, .55); k.fillRect(0, 174.6, w, .5); }   // two dead dots on the print head
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .96; ctx.drawImage(ink, 0, 0); ctx.restore();
  for (let i = 0; i < 5; i++) if (data.stamps[i]) paintStamp(ctx, L, i, scale, 1, data.stamps[i] === 3 ? .5 : 1);
  for (let i = 0; i < 5; i++) if (data.stamps[i] === 3) paintSold(ctx, L, i, scale);
  // it has been in a pocket: one soft fold, handled corners
  ctx.lineWidth = 1.5; const fold = (a, b, colour, off) => { ctx.strokeStyle = colour; ctx.beginPath(); tall ? (ctx.moveTo(0, a + off), ctx.lineTo(w, b + off)) : (ctx.moveTo(a + off, 0), ctx.lineTo(b + off, h)); ctx.stroke(); };
  const [a, b] = tall ? [528, 525] : [462, 466]; fold(a, b, 'rgba(255,253,247,.42)', 0); fold(a, b, 'rgba(70,58,38,.13)', 1.5);
  ctx.restore();
  ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(82,70,48,.32)'; ctx.beginPath(); ctx.roundRect(.6, .6, w - 1.2, h - 1.2, 10.5); ctx.stroke();
  // perforation and its two half-moon notches
  ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000';
  const end = tall ? w : h; for (let p = 15; p < end - 10; p += 9) { ctx.beginPath(); tall ? ctx.arc(p, L.tear, 1.7, 0, 7) : ctx.arc(L.tear, p, 1.7, 0, 7); ctx.fill(); }
  for (const p of [0, end]) { ctx.beginPath(); tall ? ctx.arc(p, L.tear, 8, 0, 7) : ctx.arc(L.tear, p, 8, 0, 7); ctx.fill(); }
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 5; i++) if (data.stamps[i] === 2) punchHole(ctx, L, i);
  ctx.restore();
}
const SLIP = [[5, -3], [-4, -4], [4, 5], [-4, -2], [5, 3]];                      // nobody hits the box exactly
function paintStamp(ctx, L, i, scale, grow = 1, alpha = 1) {
  const px = L.stamp * 1.15; ctx.save(); ctx.translate(L.stamps[i][0] + SLIP[i][0], L.stamps[i][1] + SLIP[i][1]); ctx.rotate(STAMP_TILT[i]);
  ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = alpha; ctx.drawImage(stampCanvas(i, px * scale), -px * grow / 2, -px * grow / 2, px * grow, px * grow); ctx.restore();
}
/** Sold: struck out with somebody else's stamp, across the field and over its edge. Nobody at the exchange takes much care. */
const SWING = [-.30, -.21, -.34, -.24, -.29];
function paintSold(ctx, L, i, scale, grow = 1, alpha = 1) {
  const px = L.stamp * 1.34; ctx.save(); ctx.translate(L.stamps[i][0] - SLIP[i][0] * .6, L.stamps[i][1] + SLIP[i][1]); ctx.rotate(SWING[i]);
  ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = alpha; ctx.drawImage(soldCanvas(px * scale, i), -px * grow / 2, -px * grow / 2, px * grow, px * grow); ctx.restore();
}
const holeAt = (L, i) => [L.stamps[i][0] + L.stamp * .31, L.stamps[i][1] + L.stamp * .27];
const lozenge = (c, x, y, r) => { c.beginPath(); c.moveTo(x, y - r * 1.36); c.lineTo(x + r, y); c.lineTo(x, y + r * 1.36); c.lineTo(x - r, y); c.closePath(); };
/** Paid in: one lozenge clean through the card, because every price in the machine is one lozenge. */
function punchHole(ctx, L, i) {
  const [x, y] = holeAt(L, i), r = L.stamp * .088;
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; lozenge(ctx, x, y, r); ctx.fill();
  ctx.globalCompositeOperation = 'source-atop'; ctx.lineJoin = 'miter';
  ctx.lineWidth = 2.2; ctx.strokeStyle = 'rgba(255,253,246,.85)'; lozenge(ctx, x + .5, y + .8, r + .6); ctx.stroke();
  ctx.lineWidth = 1.3; ctx.strokeStyle = 'rgba(60,48,30,.55)'; lozenge(ctx, x - .3, y - .5, r + .2); ctx.stroke(); ctx.restore();
}
/** "140 m" as a sign sets it: figures in the cockpit face, stops pulled in, the unit smaller and close. */
function measure(c, range, x, y, size) {
  const [figs, unit] = range.split(' '); c.font = `700 ${size}px ${MONO}`; c.fillStyle = '#141311'; c.textAlign = 'left'; const cell = c.measureText('0').width;
  for (const ch of figs) { if (ch === '.') { c.fillText(ch, x - cell * .06, y); x += cell * .40; } else { c.fillText(ch, x, y); x += cell; } }
  text(c, unit || '', x + size * .16, y, size * .62, { weight: 700, color: '#141311' });
}
/** The wayfinding panel printed on the part you keep. Its arrow is always right, which ink has no business being. */
function paintMachine(ctx, L, to) {
  const [x, y, w, h] = L.block, tall = w > 300;
  if (!to) {
    ctx.strokeStyle = FAINT; ctx.lineWidth = 1; ctx.setLineDash([1.2, 3]); ctx.lineCap = 'round'; ctx.beginPath(); ctx.roundRect(x + .5, y + .5, w - 1, h - 1, 5); ctx.stroke(); ctx.setLineDash([]);
    label(ctx, 'The way back', x + 14, y + h - 32, tall ? 13.5 : 12.5); label(ctx, 'is printed after the first stamp.', x + 14, y + h - 14, tall ? 13.5 : 12.5); return;
  }
  ctx.fillStyle = COLOR.yellow; ctx.beginPath(); ctx.roundRect(x, y, w, h, 3); ctx.fill();
  ctx.strokeStyle = ctx.fillStyle = '#141311';
  const size = tall ? 68 : 74, cx = x + (tall ? 56 : 54); drawArrow(ctx, cx, y + h / 2, size, to.bearing);
  const tx = x + (tall ? 108 : 100);
  text(ctx, to.label, tx, y + h / 2 - (tall ? 12 : 16), tall ? 16 : 14.5, { weight: 700, color: '#141311' });
  measure(ctx, to.range, tx - 1, y + h / 2 + (tall ? 26 : 23), tall ? 36 : 32);
}

/** Metres rounded the way a sign rounds them: coarser the further away you are. */
export function roundly(d) {
  const step = d < 10 ? 1 : d < 100 ? 5 : d < 995 ? 10 : d < 9950 ? 100 : 1000;
  return Math.max(0, Math.round(d / step) * step);
}
/** 143 -> '140 m', 1240 -> '1.2 km' */
export function metres(d) {
  if (!Number.isFinite(d)) return '';
  d = roundly(d); return d < 1000 ? d + ' m' : (d / 1000).toFixed(d < 10000 ? 1 : 0) + ' km';
}

/** Damped spring, semi-implicit; stable for the clamped steps used below. */
const spring = (s, target, freq, damp, dt, push = 0) => { const a = freq * freq * (target - s.x) - 2 * damp * freq * s.v + push; s.v += a * dt; s.x += s.v * dt; return a; };

/** One channel of what an ambient cube (+x -x +y -y +z -z) sheds on a card that leans back towards the ceiling. */
const falls = (q, c) => .5 * q[6 + c] + .125 * (q[c] + q[3 + c] + q[12 + c] + q[15 + c]);

export class BoardingPass {
  /** @param host element the card lives in   @param hooks {sound(name), reduced():boolean} */
  constructor(host, hooks) {
    this.hooks = hooks; this.host = host;
    this.view = canvas(1, 1); this.view.className = 'ti-pass'; this.view.setAttribute('role', 'img'); this.view.hidden = true; host.append(this.view);
    this.ctx = this.view.getContext('2d'); this.art = canvas(1, 1); this.sheet = canvas(1, 1); this.flat = canvas(1, 1);
    this.data = { name: 'PASSENGER', from: 'TERMINAL', to: 'HOME', gate: '\u221e', seat: '3A', flight: 'TI 314', date: 'TONIGHT', group: 'LAST', stamps: [0, 0, 0, 0, 0] };
    this.to = { on: false, bearing: 0, label: 'The machine', distance: 0, range: '' };   // written in place every frame by the game
    this.shown = [0, 0, 0, 0, 0];                     // stamps already on the card; the rest land while you watch
    this.up = false; this.light = [1, 1, 1]; this.kind = 'wide'; this.box = { w: 0, h: 0, dpr: 1 }; this.artKey = -1; this.drawnTurn = NaN; this.drawnFar = -1;
    this.lift = { x: 0, v: 0 }; this.roll = { x: 7, v: 0 }; this.curl = { x: .1, v: 0 }; this.drawnCurl = NaN; this.pace = 0; this.phase = 0; this.eye = 0; this.bob = 1; this.faces = 0; this.landing = null; this.wait = 0; this.chads = []; this.clock = 0; this.held = false; this.raf = 0; this.last = 0;
    this.tick = this.tick.bind(this);
  }
  resize(w, h, dpr) {
    if (w === this.box.w && h === this.box.h && dpr === this.box.dpr) return;
    this.box = { w, h, dpr }; this.artKey = -1; if (!this.view.hidden) { this.fit(); this.wake(); }
  }
  /** Choose the layout and canvas sizes for the current viewport. */
  fit() {
    const { w, h, dpr } = this.box; if (!w || !h || this.fitted === this.box) return; this.fitted = this.box;
    this.kind = w / h < 1.05 ? 'tall' : 'wide'; const L = LAYOUT[this.kind];
    const width = this.kind === 'tall' ? Math.min(w - 28, h * .80 * L.w / L.h, 470) : Math.min(w * .72, h * .92 * L.w / L.h, 1500);
    this.width = Math.round(width); this.height = Math.round(width * L.h / L.w); this.pad = Math.round(this.width * .06);
    const px = Math.min(dpr, 2); this.px = px; this.scale = this.width * px * (px < 1.5 ? 1.5 : 1) / L.w;      // supersample on plain screens
    for (const c of [this.art, this.sheet]) { c.width = Math.ceil(L.w * this.scale); c.height = Math.ceil(L.h * this.scale); }
    this.view.width = Math.ceil((this.width + this.pad * 2) * px); this.view.height = Math.ceil((this.height + this.pad * 2) * px);
    this.view.style.width = this.width + this.pad * 2 + 'px'; this.view.style.height = this.height + this.pad * 2 + 'px';
    this.restY = Math.round(h - this.height * (this.kind === 'tall' ? .97 : .945)) - this.pad;                   // the lower edge stays in the hand, out of frame
    this.host.style.setProperty('--card', this.restY + this.pad + 'px');                                         // where the paper begins, for the words that have to stay clear of it
    this.view.style.transformOrigin = this.kind === 'tall' ? '50% 100%' : '62% 120%'; this.artKey = -1; this.drawnTurn = this.drawnCurl = NaN;
  }
  /** Paint the card before anybody asks for it, so that the first time it is raised is as quick as the rest. */
  prepare() { if (!this.view.hidden) return; this.retype(); this.fit(); if (this.width) this.paint(0); }
  /** Letters on a canvas do not change their typeface by themselves: paint again if one has arrived since. */
  retype() { const n = document.fonts?.size || 0; if (n !== this.faces) { this.faces = n; this.artKey = -1; } }
  set(next) {
    const d = this.data; let changed = false;
    for (const k of ['name', 'from', 'to', 'gate', 'seat', 'flight', 'date', 'group']) if (next[k] !== undefined && String(next[k]) !== d[k]) { d[k] = String(next[k]); changed = true; }
    if (next.stamps) for (let i = 0; i < 5; i++) { const v = +next.stamps[i] || 0; if (v !== d.stamps[i]) { d.stamps[i] = v; if (v < this.shown[i]) this.shown[i] = v; changed = true; } }
    if (next.machine !== undefined) {
      const m = next.machine; if (!!m !== this.to.on) { this.to.on = !!m; this.drawnFar = -1; }
      if (m) { this.to.bearing = m.bearing || 0; if (m.label) this.to.label = m.label; const far = roundly(m.distance); if (far !== this.to.distance) { this.to.distance = far; this.to.range = metres(far); } }
    }
    if (changed) this.artKey = -1;
    if (!this.view.hidden) this.wake();
  }
  raise(on, instant = false) {
    if (on === this.up && !instant) return; this.up = on;
    if (on) { if (this.view.hidden) { this.retype(); this.fit(); this.view.hidden = false; this.lift.x = this.lift.v = 0; this.roll.x = this.kind === 'tall' ? -5 : 7; this.curl.x = .34; } this.wait = .42; this.describe(); }
    if (instant || this.hooks.reduced()) { this.lift.x = on ? 1 : 0; this.lift.v = this.roll.v = this.curl.v = 0; this.roll.x = this.tilt; this.curl.x = this.rest; if (instant) { this.shown = [...this.data.stamps]; this.artKey = -1; this.wait = 0; } }
    this.wake();
  }
  get tilt() { return this.kind === 'tall' ? .9 : -1.9; }
  get rest() { return this.kind === 'tall' ? .10 : .17; }
  /** What the body did in this frame: radians the view turned right and down, walking speed in m/s, how much of the walk to show (0..1). */
  sway(yaw, pitch = 0, speed = 0, bob = 1) {
    if (!this.up || this.hooks.reduced()) return;
    this.roll.v -= yaw * 84; this.curl.v += yaw * 4; this.lift.v += pitch * 2.2; this.pace = speed; this.bob = bob; this.wake();
  }
  /** Footfalls reach the card: the same stride and the same rise of the eye as in game/player.js, one unit of phase to a step. */
  walk(dt) {
    if (this.pace > .15) {
      this.phase += this.pace * dt / (.60 + .175 * this.pace);
      const eye = Math.abs(Math.cos(this.phase * Math.PI)) * .030 * Math.min(this.pace / 2.55, 2) * this.bob, rise = eye - this.eye; this.eye = eye; this.curl.v += rise * 20; this.lift.v -= rise * 16;
    }
    this.pace = 0;                                                          // said again every frame, so a paused game stands still
  }
  /**
   * Light falling on the card: a colour, 1,1,1 under the tubes, or the 18 floats that World.ambientAt() writes for the place where the
   * player stands. The picture adapts to the dark the way eyes do, so the paper follows the hall less than the numbers say.
   */
  setLight(r, g, b) {
    if (r.length) {
      const q = r, R = falls(q, 0), G = falls(q, 1), B = falls(q, 2), Y = .2126 * R + .7152 * G + .0722 * B + 1e-4, k = Math.min(1, Math.max(.3, (Y / .5) ** .4));
      r = Math.min(1, k * (.6 + .4 * R / Y)); g = Math.min(1, k * (.6 + .4 * G / Y)); b = Math.min(1, k * (.6 + .4 * B / Y));
    }
    const l = this.light; if (Math.abs(l[0] - r) + Math.abs(l[1] - g) + Math.abs(l[2] - b) < .015) return; l[0] = r; l[1] = g; l[2] = b; this.drawnCurl = NaN; if (!this.view.hidden) this.wake();
  }
  jolt(v) { this.lift.v -= v; this.curl.v += v * 2.6; this.roll.v += v * 9; }
  wake() { if (!this.raf && !this.held) { this.last = 0; this.raf = requestAnimationFrame(this.tick); } }
  /** Behind the pause menu the hand holds its breath: no stamp may land, or be heard, until the game goes on. */
  hold(on) { this.held = on; if (on) { cancelAnimationFrame(this.raf); this.raf = 0; } else if (!this.view.hidden) this.wake(); }

  tick(now) {
    this.raf = 0; const dt = this.last ? Math.min(.05, (now - this.last) / 1000) : 1 / 60; this.last = now; this.clock += dt;
    const still = this.hooks.reduced();
    if (still) { this.lift.x = this.up ? 1 : 0; this.roll.x = this.tilt; this.curl.x = this.rest; this.lift.v = this.roll.v = this.curl.v = 0; }
    else {
      this.walk(dt);
      for (let n = 0, step = dt / 4; n < 4; n++) {
        const a = spring(this.lift, this.up ? 1 : 0, this.up ? 12.5 : 13, this.up ? .74 : 1, step);
        spring(this.roll, this.up ? this.tilt : this.kind === 'tall' ? -5 : 7, 10, .62, step);
        spring(this.curl, this.rest, 19, .17, step, a * .42);               // the free end lags whenever the hand accelerates
        this.curl.x = Math.max(-.35, Math.min(.62, this.curl.x));
      }
    }
    if (this.up && (this.wait -= dt) <= 0) this.land(dt);
    if (!this.up && this.lift.x < .012 && Math.abs(this.lift.v) < .2) { this.view.hidden = true; this.landing = null; this.chads.length = 0; return; }
    this.paint(dt);
    const moving = Math.abs(this.lift.v) > .002 || Math.abs(this.roll.v) > .02 || Math.abs(this.curl.v) > .004 || Math.abs(this.lift.x - (this.up ? 1 : 0)) > .001;
    if (moving || this.landing || this.chads.length || this.wait > 0 || (this.up && !still)) this.raf = requestAnimationFrame(this.tick);     // a raised hand is never quite still
  }
  /** Stamps and punches arrive one at a time, once the card is up. */
  land(dt) {
    if (this.landing) {
      const l = this.landing; l.t += dt / (l.to === 2 ? .10 : .13);
      if (l.t >= 1 || this.hooks.reduced()) { const punch = l.to === 2; this.shown[l.i] = l.to; this.artKey = -1; this.landing = null; this.wait = .30; this.jolt(punch ? .9 : l.to === 3 ? .8 : .62); if (punch && !this.hooks.reduced()) this.drop(l.i); this.hooks.sound(punch ? 'punch' : 'stamp'); this.describe(); }
      return;
    }
    for (let i = 0; i < 5; i++) if (this.data.stamps[i] > this.shown[i]) { this.landing = { i, t: 0, to: this.shown[i] ? this.data.stamps[i] : 1 }; return; }
  }
  drop(i) { const [x, y] = holeAt(LAYOUT[this.kind], i); this.chads.push({ x, y, vx: 26 - i * 13, vy: -40, a: 0, va: 7 + i }); }

  paint(dt) {
    const L = LAYOUT[this.kind], s = this.scale; let fresh = false, key = 0; for (const v of this.shown) key = key * 4 + v;
    if (key !== this.artKey) { paintPass(this.art.getContext('2d'), this.kind, { ...this.data, stamps: this.shown }, s); this.artKey = key; this.drawnFar = -1; }
    const turn = Math.round(this.to.bearing * 120) / 120;                    // half a degree: finer than the ink
    if (turn !== this.drawnTurn || this.to.distance !== this.drawnFar || this.landing) {
      const c = this.sheet.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'copy'; c.drawImage(this.art, 0, 0); c.globalCompositeOperation = 'source-over'; c.setTransform(s, 0, 0, s, 0, 0);
      paintMachine(c, L, this.to.on ? this.to : null);
      if (this.landing && this.landing.to !== 2) { const t = this.landing.t; (this.landing.to === 3 ? paintSold : paintStamp)(c, L, this.landing.i, s, 1.55 - .55 * t * t, .25 + .5 * t); }
      this.drawnTurn = turn; this.drawnFar = this.landing ? -1 : this.to.distance; fresh = true;
    }
    if (fresh || this.chads.length || !(Math.abs(this.curl.x - this.drawnCurl) < .0006)) this.bend(L, dt);
    const breathe = this.hooks.reduced() ? 0 : 1, t = this.clock;
    const y = this.restY + (1 - this.lift.x) * (this.height + this.pad * 2) + breathe * Math.sin(t * 1.25) * 1.3, r = this.roll.x + breathe * (Math.sin(t * .83) * .16 + Math.sin(t * 2.1) * .05);
    const x = (this.box.w - this.width) / 2 - this.pad + (this.kind === 'tall' ? -this.height * .008 : this.box.w * .012) + breathe * Math.sin(t * .71) * .9;
    this.view.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${r.toFixed(3)}deg)`;
    this.view.style.visibility = this.hooks.reduced() || this.lift.x > .05 ? '' : 'hidden';
  }
  /** Draw the sheet as a card held at `grip`, its free ends falling away: narrow columns, each sheared to follow the curve. */
  bend(L, dt) {
    const c = this.ctx, px = this.px, W = this.width * px, H = this.height * px, pad = this.pad * px, sw = this.sheet.width, sh = this.sheet.height;
    const curl = this.curl.x, grip = this.kind === 'tall' ? .5 : .60, D = W * 2.1, lean = .42, eye = -H * .35;
    const n = Math.min(120, Math.max(36, Math.round(W / 13))), cols = this.cols ||= new Float32Array(121 * 3);
    // walk outwards from the grip so the curve is a true arc length, not a stretch
    const place = i => {
      const u = i / n - grip, a = curl * 2 * u * (1 + Math.abs(u) * .8), z = W * u * a * .5;       // small-angle: slope ~ curvature * distance
      const k = D / (D + z), X = (grip + u * (1 - a * a / 6)) * W; cols[i * 3] = W * .5 + (X - W * .5) * k; cols[i * 3 + 1] = z * lean + eye + (0 - eye) * k; cols[i * 3 + 2] = k;
    };
    for (let i = 0; i <= n; i++) place(i);
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    for (let i = 0; i < n; i++) {
      const x0 = cols[i * 3], x1 = cols[i * 3 + 3], y0 = cols[i * 3 + 1], y1 = cols[i * 3 + 4], k = (cols[i * 3 + 2] + cols[i * 3 + 5]) / 2, src = i / n * sw, wide = sw / n, over = i < n - 1 ? 1.2 : 0;
      c.setTransform((x1 - x0) / wide, (y1 - y0) / wide, 0, H * k / sh, pad + x0, pad + y0);
      c.drawImage(this.sheet, src, 0, Math.min(sw - src, wide + over), sh, 0, 0, Math.min(sw - src, wide + over), sh);
    }
    // the tubes are overhead: the card is brightest where it faces them and falls off towards the hand and the drooping end
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop';
    const across = c.createLinearGradient(pad, 0, pad + W, 0); for (let i = 0; i <= 8; i++) { const u = i / 8 - grip, a = curl * 2 * u * (1 + Math.abs(u) * .8); across.addColorStop(i / 8, `rgba(18,22,24,${Math.min(.42, Math.max(0, a * a * 1.7 + Math.abs(a) * .16)).toFixed(3)})`); }
    c.fillStyle = across; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    const down = c.createLinearGradient(0, pad, 0, pad + H); down.addColorStop(0, 'rgba(22,26,28,.02)'); down.addColorStop(.55, 'rgba(22,26,28,.06)'); down.addColorStop(1, 'rgba(22,26,28,.26)'); c.fillStyle = down; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    const [r, g, b] = this.light; if (r < .995 || g < .995 || b < .995) { c.globalCompositeOperation = 'multiply'; const f = v => Math.round(Math.max(0, Math.min(1, v)) * 255); this.tintLayer(c, `rgb(${f(r)},${f(g)},${f(b)})`); }
    c.globalCompositeOperation = 'source-over'; this.drawnCurl = this.curl.x;
    for (const q of this.chads) {                                            // what the punch took out
      q.vy += 900 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.a += q.va * dt; const m = W / L.w;
      c.save(); c.translate(pad + q.x * m, pad + q.y * m); c.rotate(q.a); c.scale(m, m * Math.cos(q.a * 1.7)); c.fillStyle = COLOR.paper; lozenge(c, 0, 0, L.stamp * .085); c.fill(); c.restore();
    }
    if (this.chads.length && this.chads.every(q => q.y > L.h * 1.05)) { this.chads.length = 0; this.drawnCurl = NaN; }
  }
  /** Multiply the card, and only the card, by a colour: 'multiply' alone would paint the empty corners. */
  tintLayer(c, colour) {
    const f = this.flat, w = c.canvas.width, h = c.canvas.height; if (f.width !== w || f.height !== h) { f.width = w; f.height = h; }
    const x = f.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(c.canvas, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = colour; x.fillRect(0, 0, w, h);
    c.drawImage(f, 0, 0);
  }
  /** The same facts for people who are listening rather than looking. */
  describe() {
    const d = this.data, got = CRYSTALS.filter(c => d.stamps[c.id]).map(c => c.name + ['', '', ', paid in', ', sold'][d.stamps[c.id]]), way = this.to.on ? ` The machine is ${metres(this.to.distance)} away, ${heading(this.to.bearing)}.` : '';
    this.view.setAttribute('aria-label', `Boarding pass. ${d.name.toLowerCase()}. From terminal to home. Gate ${d.gate === '\u221e' ? 'infinity' : d.gate}, seat ${d.seat}, boarding 3:14. Stamps: ${got.length ? got.join('; ') : 'none yet'}.${way}`);
  }
  destroy() { cancelAnimationFrame(this.raf); this.raf = 0; this.view.remove(); }
}
/** A bearing in words. */
export function heading(b) {
  b = Math.atan2(Math.sin(b), Math.cos(b)); const a = Math.abs(b), side = b > 0 ? 'right' : 'left';
  return a < .35 ? 'straight ahead' : a < 1.2 ? 'ahead to the ' + side : a < 1.95 ? 'to your ' + side : a < 2.8 ? 'behind you to the ' + side : 'behind you';
}
