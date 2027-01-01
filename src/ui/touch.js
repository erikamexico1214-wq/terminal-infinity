// Thumbs: walk with a stick that appears under the left one, look with the right, seven flat buttons. In the car the same stick is a
// steering wheel with a pedal in it, and two of the buttons are others.
// State is written into one object the game reads every frame; nothing is allocated while a finger moves.
import { el } from './dom.js';
import { icon } from './theme.js';

const REACH = 46;                    // px of travel for full speed
// At the wheel the two ways do not share one circle: somebody who steers keeps the foot where it is. More way to steer with than to walk with, and a little
// of it that does nothing, so that a thumb that goes straight up drives straight on. Whoever pushes on past the rim has the foot on the floor.
const LOCK = 62, FLOOR = [1.34, 1.12];
const past = (v, free) => { const a = Math.min(1, Math.abs(v)); return a < free ? 0 : Math.sign(v) * (a - free) / (1 - free); };
export class Touch {
  /** @param hooks { action(name, pressed), passKey(down, timeStamp), mapKey(down, timeStamp) } */
  constructor(host, state, hooks) {
    this.state = state; this.hooks = hooks; this.moveId = this.lookId = null; this.ox = this.oy = this.lx = this.ly = 0;
    this.stick = el('div.ti-stick', null, this.wheel = el('span.wheel', { html: '<svg viewBox="0 0 112 112"><path d="M5 52.5H33M79 52.5h28"/><path d="M5 59.5H33M79 59.5h28"/></svg>' }), el('span.ways', { html: '<svg viewBox="0 0 112 112"><path class="on" d="M47 20.5 56 11.5l9 9"/><path class="back" d="M47 91.5l9 9 9-9"/></svg>' }), this.knob = el('i')); this.left = el('div.ti-zone.l'); this.right = el('div.ti-zone.r');
    const button = (name, label, iconName, down, up) => { const b = el('button.ti-tb.' + name, { type: 'button', 'aria-label': label, tabindex: '-1', html: icon(iconName) }); this.press(b, down, up); return b; };
    this.use = button('use', 'Use', 'use', () => { state.interact = true; hooks.action('interact', true); }, () => { state.interact = false; hooks.action('interact', false); });
    this.crouch = button('crouch', 'Crouch', 'crouch', () => this.toggle('crouch')); this.sprint = button('sprint', 'Run', 'run', () => this.toggle('sprint'));
    this.brake = button('brake', 'Hand brake', 'handbrake', () => { state.brake = true; hooks.action('brake', true); }, () => { state.brake = false; hooks.action('brake', false); }); this.horn = button('horn', 'Horn', 'horn', () => { state.horn = true; hooks.action('horn', true); }, () => { state.horn = false; hooks.action('horn', false); });
    this.pass = button('pass', 'Boarding pass', 'ticket', t => hooks.passKey(true, t), t => hooks.passKey(false, t)); this.map = button('map', 'Map', 'map', t => hooks.mapKey(true, t), t => hooks.mapKey(false, t)); this.pause = button('pause', 'Pause', 'pause', null, () => hooks.action('pause', true));
    this.root = el('div.ti-touch', null, this.left, this.right, this.stick, this.use, this.crouch, this.sprint, this.brake, this.horn, this.map, this.pass, this.pause); host.append(this.root);
    this.left.addEventListener('pointerdown', e => this.grab(e, 'moveId', this.left)); this.right.addEventListener('pointerdown', e => this.grab(e, 'lookId', this.right));
    for (const z of [this.left, this.right]) { z.addEventListener('pointermove', e => this.move(e)); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(t, e => this.drop(e)); }
  }
  /** down and up receive the moment the finger moved, which on a busy phone is well before anybody hears of it. */
  press(b, down, up) {
    let held = false; const off = e => { if (!held) return; held = false; b.classList.remove('held'); up?.(e.timeStamp); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); held = true; b.classList.add('held'); try { b.setPointerCapture(e.pointerId); } catch { /* already gone */ } down?.(e.timeStamp); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, off);
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
  toggle(name, on = !this.state[name]) { if (on === this.state[name]) return; this.state[name] = on; this[name].setAttribute('aria-pressed', String(on)); if (on && name === 'sprint') this.toggle('crouch', false); if (on && name === 'crouch') this.toggle('sprint', false); this.hooks.action(name, on); }
  /** In the car, or on foot again: everybody stands up, lets go, and finds other things under the same thumbs. */
  setDriving(on) {
    this.release(true); this.driving = on; const u = this.use; u.innerHTML = icon(on ? 'getout' : 'use'); u.setAttribute('aria-label', on ? 'Get out' : 'Use');
  }
  /** Where the stick waits when nobody is touching it. */
  home(w, h) { this.hx = Math.max(84, w * .17); this.hy = h - Math.max(96, Math.min(140, h * .2)); if (this.moveId === null) this.place(this.hx, this.hy, 0, 0); }
  place(x, y, dx, dy) { this.stick.style.transform = `translate(${x}px,${y}px)`; this.knob.style.transform = this.driving ? `translate(${dx * .5}px,${dy}px)` : `translate(${dx}px,${dy}px)`; this.wheel.style.transform = this.driving ? `rotate(${(dx / REACH * 80).toFixed(1)}deg)` : ''; }
  local(e) { const r = this.root.getBoundingClientRect(); this.px = e.clientX - r.left; this.py = e.clientY - r.top; }
  grab(e, slot, zone) {
    if (this[slot] !== null || (e.pointerType === 'mouse' && e.button)) return; e.preventDefault(); this[slot] = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { /* the finger has already left */ }
    this.local(e); if (slot === 'moveId') { this.ox = this.px; this.oy = this.py; this.stick.classList.add('on'); this.place(this.ox, this.oy, 0, 0); } else { this.lx = this.px; this.ly = this.py; }
  }
  move(e) {
    if (e.pointerId === this.lookId) { this.local(e); this.state.look.dx += this.px - this.lx; this.state.look.dy += this.py - this.ly; this.lx = this.px; this.ly = this.py; return; }
    if (e.pointerId !== this.moveId) return; this.local(e);
    let dx = this.px - this.ox, dy = this.py - this.oy; if (this.driving) { this.drive(dx, dy); return; } const d = Math.hypot(dx, dy);
    if (d > REACH * 1.5) { const pull = 1 - REACH * 1.5 / d; this.ox += dx * pull; this.oy += dy * pull; dx = this.px - this.ox; dy = this.py - this.oy; }       // the base follows a thumb that wanders
    const len = Math.hypot(dx, dy) || 1, r = Math.min(len, REACH), speed = Math.max(0, (r / REACH - .12) / .88); this.state.move.x = dx / len * speed; this.state.move.y = -dy / len * speed; this.place(this.ox, this.oy, dx / len * r, dy / len * r);
  }
  /** Up and down is the foot, left and right the hands. */
  drive(dx, dy) {
    const wide = LOCK * 1.3, long = REACH * 1.6, over = Math.max(0, Math.abs(dx) - wide) * Math.sign(dx), far = Math.max(0, Math.abs(dy) - long) * Math.sign(dy); this.ox += over; dx -= over; this.oy += far; dy -= far;      // here too the base comes along, each way by itself
    const s = this.state, x = Math.max(-1, Math.min(1, dx / LOCK)), y = Math.max(-1, Math.min(1, -dy / REACH)); s.move.x = past(x, .1); s.move.y = past(y, .2); this.floor(-dy > REACH * FLOOR[this.stick.classList.contains('floor') ? 1 : 0]);
    this.stick.classList.toggle('gas', s.move.y > 0); this.stick.classList.toggle('back', s.move.y < 0); this.place(this.ox, this.oy, x * REACH, -y * REACH);
  }
  floor(on) { if (on === this.stick.classList.contains('floor')) return; this.stick.classList.toggle('floor', on); this.state.sprint = on; }
  drop(e) {
    if (e.pointerId === this.lookId) this.lookId = null;
    if (e.pointerId === this.moveId) { this.moveId = null; this.state.move.x = this.state.move.y = 0; this.still(); this.toggle('sprint', false); }
  }
  /** Nobody has the stick. */
  still() { if (this.driving) this.floor(false); this.stick.classList.remove('on', 'gas', 'back'); this.place(this.hx, this.hy, 0, 0); }
  /** Let go of everything because a menu opened. `up`: stand up as well, for this walk is over. */
  release(up = false) { if (up) this.toggle('crouch', false); this.moveId = this.lookId = null; const s = this.state; s.move.x = s.move.y = s.look.dx = s.look.dy = 0; s.interact = s.brake = s.horn = false; this.still(); this.toggle('sprint', false); }
  setPrompt(on) { if (on !== this.live) { this.live = on; this.use.classList.toggle('live', on); } }
}
