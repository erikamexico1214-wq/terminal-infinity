// Anything the player holds up to look at: a map, somebody's telephone, a newspaper.
//
// A subclass says how large the thing is and paints it; this class does the holding. The hand (lift, roll, breathing) is a CSS
// transform on one canvas, so that something held still costs nothing. Paper is drawn again only while it flexes, column by column,
// the way the boarding pass is (see pass.js, which came first and has stamps to worry about). Stiff things lean in perspective instead.
//
//   layout(w, h)      { w, h: size in points, width: CSS pixels, … } for a window of w x h; see REST for the rest and what it means
//   art(ctx)          everything that keeps still, in points; call changed() when it no longer does
//   shine(ctx)        what gives off light of its own (a screen), same size, drawn after the light of the hall has been taken off the rest
//   live(ctx, at)     ink that moves, on top of the art. at(x, y) puts the origin of ctx at a point of the sheet, bent as the sheet is
//   blink(ctx, at)    the same for light that moves
//   get restless()    true while live() or blink() has something new to show
//   words()           the same facts for people who are listening rather than looking
import { canvas } from './paper.js';

/** How a thing is held unless it says otherwise. */
const REST = {
  show: .95,          // share of its height above the lower edge of the window: the rest is where the hand is
  tilt: -1.4,         // degrees it leans when it is up, and `from` while it is down
  from: 7,
  curl: .10,          // how far the free ends of paper fall away
  grip: .5,           // where along its width it is held
  stiff: false,       // does not bend: leans back by `lean` degrees instead
  lean: 7,
  side: 0,            // share of the window's width by which it is held off centre
  breathes: 1,        // how much an arm trembles: 0 for something that lies on a table
};
/** Damped spring, semi-implicit; stable for the clamped steps used below. */
const spring = (s, target, freq, damp, dt, push = 0) => { const a = freq * freq * (target - s.x) - 2 * damp * freq * s.v + push; s.v += a * dt; s.x += s.v * dt; return a; };
/** One channel of what an ambient cube (+x -x +y -y +z -z) sheds on something that leans back towards the ceiling. */
const falls = (q, c) => .5 * q[6 + c] + .125 * (q[c] + q[3 + c] + q[12 + c] + q[15 + c]);

export class Held {
  /** @param host element the thing lives in   @param hooks { sound(name, options), reduced(): boolean }   @param cls class of its canvas */
  constructor(host, hooks, cls = '') {
    this.host = host; this.hooks = hooks; this.view = canvas(1, 1); this.view.className = `ti-held ${cls}`.trim(); this.view.setAttribute('role', 'img'); this.view.hidden = true; host.append(this.view);
    this.ctx = this.view.getContext('2d'); this.sheet = canvas(1, 1); this.lamp = null; this.flat = canvas(1, 1);
    this.up = false; this.stale = true; this.light = [1, 1, 1]; this.box = { w: 0, h: 0, dpr: 1 }; this.fitted = null; this.L = null; this.drawn = NaN; this.faces = 0;
    this.lift = { x: 0, v: 0 }; this.roll = { x: 7, v: 0 }; this.curl = { x: .1, v: 0 }; this.yaw = { x: 0, v: 0 }; this.pace = 0; this.phase = 0; this.eye = 0; this.bob = 1; this.clock = 0; this.held = false; this.owed = false; this.due = 0; this.raf = 0; this.last = 0; this.tick = this.tick.bind(this);
    this.cols = new Float32Array(121 * 3); this.at = this.at.bind(this);
  }
  // ---- for the subclass to say
  layout() { throw new Error('a held thing has a size'); }
  art() {}
  get restless() { return false; }
  words() { return ''; }

  resize(w, h, dpr) { const b = this.box; if (w === b.w && h === b.h && dpr === b.dpr) return; this.box = { w, h, dpr }; if (!this.view.hidden) { this.fit(); this.wake(); } }
  /** The art has to be painted again. Pass true if its size or shape is another as well. */
  changed(shape = false) { this.stale = true; if (shape) this.fitted = null; if (!this.view.hidden) { if (shape) this.fit(); this.wake(); this.describe(); } }
  fit() {
    const { w, h, dpr } = this.box; if (!w || !h || this.fitted === this.box) return; this.fitted = this.box; const L = this.L = { ...REST, ...this.layout(w, h) }, v = this.view;
    this.width = Math.round(L.width); this.height = Math.round(L.width * L.h / L.w); this.pad = Math.round(Math.max(this.width, this.height) * .055); const px = this.px = Math.min(dpr, 2, Math.max(1.5, Math.sqrt(4e6 / ((this.width + this.pad * 2) * (this.height + this.pad * 2))))); this.scale = this.width * px * (px < 1.5 ? 1.5 : 1) / L.w;       // supersampled on plain screens
    this.sheet.width = Math.ceil(L.w * this.scale); this.sheet.height = Math.ceil(L.h * this.scale); if (this.shine) { this.lamp ??= canvas(1, 1); this.lamp.width = this.sheet.width; this.lamp.height = this.sheet.height; }
    v.width = Math.ceil((this.width + this.pad * 2) * px); v.height = Math.ceil((this.height + this.pad * 2) * px); v.style.width = this.width + this.pad * 2 + 'px'; v.style.height = this.height + this.pad * 2 + 'px';
    this.restX = (w - this.width) / 2 - this.pad + w * L.side; this.restY = Math.round(h - this.height * L.show) - this.pad; v.style.transformOrigin = '50% 110%'; this.stale = true; this.drawn = NaN; if (this.up) this.place();
  }
  /** Where the thing begins, for the words that have to stay clear of it. */
  place() { this.host.style.setProperty('--card', this.restY + this.pad + 'px'); this.host.style.setProperty('--cardw', this.width + 'px'); }

  raise(on, instant = false) {
    if (on === this.up && !instant) return; this.up = on;
    if (on) {
      const n = document.fonts?.size || 0; if (n !== this.faces) { this.faces = n; this.stale = true; }                       // letters on a canvas do not change their typeface by themselves
      this.fit(); if (this.view.hidden) { this.view.hidden = false; this.lift.x = this.lift.v = 0; this.roll.x = this.L?.from ?? 7; this.curl.x = (this.L?.curl ?? .1) + .2; this.yaw.x = this.yaw.v = 0; } if (this.L) this.place(); this.describe();
    }
    if ((instant || this.hooks.reduced()) && this.L) { this.lift.x = on ? 1 : 0; this.lift.v = this.roll.v = this.curl.v = this.yaw.v = this.yaw.x = 0; this.roll.x = this.L.tilt; this.curl.x = this.L.curl; }
    this.wake();
  }
  /** What the body did in this frame: radians the view turned right and down, walking speed in m/s, how much of the walk to show (0..1). */
  sway(yaw, pitch = 0, speed = 0, bob = 1) { if (!this.up || this.hooks.reduced()) return; this.roll.v -= yaw * 60; this.curl.v += yaw * 4; this.yaw.v += yaw * 160; this.lift.v += pitch * 1.6; this.pace = speed; this.bob = bob; this.wake(); }
  /** Footfalls reach the hand: the same stride and the same rise of the eye as in game/player.js, one unit of phase to a step. */
  walk(dt) {
    if (this.pace > .15) { this.phase += this.pace * dt / (.60 + .175 * this.pace); const eye = Math.abs(Math.cos(this.phase * Math.PI)) * .030 * Math.min(this.pace / 2.55, 2) * this.bob, rise = eye - this.eye; this.eye = eye; this.curl.v += rise * 20; this.lift.v -= rise * 12; }
    this.pace = 0;                                                          // said again every frame, so a paused game stands still
  }
  /** Light falling on it: a colour, 1,1,1 under the tubes, or the 18 floats that World.ambientAt() writes for where the player stands. Eyes adapt, and somebody wants to read this, so paper follows the hall much less than the numbers say. */
  setLight(r, g, b) {
    if (r.length) { const q = r, R = falls(q, 0), G = falls(q, 1), B = falls(q, 2), Y = .2126 * R + .7152 * G + .0722 * B + 1e-4, k = Math.min(1, Math.max(.60, (Y / .5) ** .30)); r = Math.min(1, k * (.6 + .4 * R / Y)); g = Math.min(1, k * (.6 + .4 * G / Y)); b = Math.min(1, k * (.6 + .4 * B / Y)); }
    const l = this.light; if (Math.abs(l[0] - r) + Math.abs(l[1] - g) + Math.abs(l[2] - b) < .02) return; l[0] = r; l[1] = g; l[2] = b; this.drawn = NaN; if (!this.view.hidden) this.wake();
  }
  jolt(v) { this.lift.v -= v; this.curl.v += v * 2.6; this.roll.v += v * 7; this.wake(); }
  wake() { if (!this.raf && !this.held) { this.last = 0; this.raf = requestAnimationFrame(this.tick); } }
  /** Behind the pause menu the hand holds its breath. */
  hold(on) { this.held = on; if (on) { cancelAnimationFrame(this.raf); this.raf = 0; } else if (!this.view.hidden) this.wake(); }

  tick(now) {
    this.raf = 0; if (!this.L) { this.fit(); if (!this.L) return; } const dt = this.last ? Math.min(.05, (now - this.last) / 1000) : 1 / 60, L = this.L, still = this.hooks.reduced(); this.last = now; this.clock += dt;
    if (still) { this.lift.x = this.up ? 1 : 0; this.roll.x = L.tilt; this.curl.x = L.curl; this.yaw.x = 0; this.lift.v = this.roll.v = this.curl.v = this.yaw.v = 0; }
    else { this.walk(dt); for (let n = 0, step = dt / 4; n < 4; n++) { const a = spring(this.lift, this.up ? 1 : 0, this.up ? 11 : 12.5, this.up ? .78 : 1, step); spring(this.roll, this.up ? L.tilt : L.from, 10, .66, step); spring(this.yaw, 0, 9, .7, step); spring(this.curl, L.curl, 17, .2, step, a * .36); this.curl.x = Math.max(-.35, Math.min(.62, this.curl.x)); } }
    if (!this.up && this.lift.x < .012 && Math.abs(this.lift.v) < .2) { this.view.hidden = true; this.lowered?.(); return; }
    this.step?.(dt); this.paint();
    const moving = Math.abs(this.lift.v) > .002 || Math.abs(this.roll.v) > .02 || Math.abs(this.curl.v) > .004 || Math.abs(this.yaw.v) > .02 || Math.abs(this.lift.x - (this.up ? 1 : 0)) > .001; if (moving || this.owed || this.restless || (this.up && !still)) this.raf = requestAnimationFrame(this.tick);                       // a raised hand is never quite still
  }
  paint() {
    const L = this.L, s = this.scale; let fresh = this.restless; if (this.stale) { this.stale = false; fresh = true; for (const [c, draw] of [[this.sheet, this.art], [this.lamp, this.shine]]) { if (!c || !draw) continue; const g = c.getContext('2d'); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(s, 0, 0, s, 0, 0); draw.call(this, g); g.restore(); } }
    // nothing to bend while it is still below the edge of the window: that is the next frame's work. And once it is up, thirty times a second will do for paper
    this.owed ||= fresh || !(L.stiff || Math.abs(this.curl.x - this.drawn) < .0006) || this.drawn !== this.drawn;
    if (this.owed && (this.hooks.reduced() || this.lift.x > .05) && (!this.up || this.lift.x < .97 || this.clock >= this.due)) { this.bend(); this.owed = false; this.due = this.clock + 1 / 31; }
    const b = this.hooks.reduced() ? 0 : L.breathes, t = this.clock, y = this.restY + (1 - this.lift.x) * (this.height + this.pad * 2) + b * Math.sin(t * 1.25) * 1.3, r = this.roll.x + b * (Math.sin(t * .83) * .16 + Math.sin(t * 2.1) * .05), x = this.restX + b * Math.sin(t * .71) * .9;
    const lean = L.stiff ? ` perspective(${Math.round(this.box.h * 2.2)}px) rotateX(${L.lean}deg) rotateY(${(this.yaw.x + b * Math.sin(t * .6) * .4).toFixed(2)}deg)` : '';
    this.view.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${r.toFixed(3)}deg)${lean}`; this.view.style.visibility = this.hooks.reduced() || this.lift.x > .05 ? '' : 'hidden';
  }
  /** Draw the sheet as paper held at `grip`, its free ends falling away: narrow columns, each sheared to follow the curve. */
  bend() {
    const L = this.L, c = this.ctx, px = this.px, W = this.width * px, H = this.height * px, pad = this.pad * px, curl = L.stiff ? 0 : this.curl.x, D = W * 2.1, eye = -H * .35, n = this.n = L.stiff ? 1 : Math.min(120, Math.max(36, Math.round(W / 13))), cols = this.cols;
    for (let i = 0; i <= n; i++) { const u = i / n - L.grip, a = curl * 2 * u * (1 + Math.abs(u) * .8), z = W * u * a * .5, k = D / (D + z), X = (L.grip + u * (1 - a * a / 6)) * W; cols[i * 3] = W * .5 + (X - W * .5) * k; cols[i * 3 + 1] = z * .42 + eye - eye * k; cols[i * 3 + 2] = k; }       // outwards from the grip, so the curve is a true arc length and not a stretch
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, c.canvas.width, c.canvas.height); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; this.lay(this.sheet);
    if (this.live) { c.save(); this.live(c, this.at); c.restore(); }
    // the tubes are overhead: brightest where it faces them, falling off towards the hand and the drooping ends
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop'; const all = [0, 0, c.canvas.width, c.canvas.height];
    if (curl) { const across = c.createLinearGradient(pad, 0, pad + W, 0); for (let i = 0; i <= 8; i++) { const u = i / 8 - L.grip, a = curl * 2 * u * (1 + Math.abs(u) * .8); across.addColorStop(i / 8, `rgba(18,22,24,${Math.min(.42, Math.max(0, a * a * 1.7 + Math.abs(a) * .16)).toFixed(3)})`); } c.fillStyle = across; c.fillRect(...all); }
    const down = c.createLinearGradient(0, pad, 0, pad + H); down.addColorStop(0, 'rgba(22,26,28,.02)'); down.addColorStop(.55, 'rgba(22,26,28,.06)'); down.addColorStop(1, 'rgba(22,26,28,.26)'); c.fillStyle = down; c.fillRect(...all);
    const [r, g, b] = this.light; if (r < .995 || g < .995 || b < .995) { c.globalCompositeOperation = 'multiply'; const f = v => Math.round(Math.max(0, Math.min(1, v)) * 255); this.tint(c, `rgb(${f(r)},${f(g)},${f(b)})`); }
    c.globalCompositeOperation = 'source-over'; if (this.lamp && this.shine) this.lay(this.lamp); if (this.blink) { c.save(); this.blink(c, this.at); c.restore(); } this.drawn = this.curl.x;
  }
  /** Look through the i-th column: sets the transform of the drawing context, returns its width on the sheet. */
  column(i) { const o = this.cols, c = this.ctx, px = this.px, H = this.height * px, pad = this.pad * px, wide = this.sheet.width / this.n, x0 = o[i * 3], x1 = o[i * 3 + 3], y0 = o[i * 3 + 1], y1 = o[i * 3 + 4], k = (o[i * 3 + 2] + o[i * 3 + 5]) / 2; c.setTransform((x1 - x0) / wide, (y1 - y0) / wide, 0, H * k / this.sheet.height, pad + x0, pad + y0); return wide; }
  /** The columns overlap by a good two pixels of the screen: where two only just meet the paper is not quite there, and in a dark hall one sees the seam. */
  lay(img) { const c = this.ctx, n = this.n, sw = img.width, sh = img.height, over = n > 1 ? 2.3 * sw / (this.width * this.px) : 0; for (let i = 0; i < n; i++) { const wide = this.column(i), src = i * wide, w = Math.min(sw - src, wide + over); c.drawImage(img, src, 0, w, sh, 0, 0, w, sh); } }
  /** Put the origin of the drawing context at a point of the sheet, one unit to a point, sheared as the paper is there. */
  at(x, y) { const s = this.scale, wide = this.sheet.width / this.n, i = Math.max(0, Math.min(this.n - 1, Math.floor(x * s / wide))); this.column(i); this.ctx.translate(x * s - i * wide, y * s); this.ctx.scale(s, s); return this.ctx; }
  /** Multiply the thing, and only the thing, by a colour: 'multiply' alone would paint the empty corners. */
  tint(c, colour) { const f = this.flat, w = c.canvas.width, h = c.canvas.height; if (f.width !== w || f.height !== h) { f.width = w; f.height = h; } const x = f.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(c.canvas, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = colour; x.fillRect(0, 0, w, h); c.drawImage(f, 0, 0); }
  describe() { this.view.setAttribute('aria-label', this.words()); }
  destroy() { cancelAnimationFrame(this.raf); this.raf = 0; this.view.remove(); }
}
