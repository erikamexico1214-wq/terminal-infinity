// Thumbs: walk with a stick that appears under the left one, look with the right, seven flat buttons.
// State is written into one object the game reads every frame; nothing is allocated while a finger moves.
import { el } from './dom.js';
import { icon } from './theme.js';

const REACH = 46;                    // px of travel for full speed
export class Touch {
  /** @param hooks { action(name, pressed), passKey(down, timeStamp), mapKey(down, timeStamp) } */
  constructor(host, state, hooks) {
    this.state = state; this.hooks = hooks; this.moveId = this.lookId = null; this.ox = this.oy = this.lx = this.ly = 0;
    this.stick = el('div.ti-stick', null, this.knob = el('i')); this.left = el('div.ti-zone.l'); this.right = el('div.ti-zone.r');
    const button = (name, label, iconName, down, up) => { const b = el('button.ti-tb.' + name, { type: 'button', 'aria-label': label, tabindex: '-1', html: icon(iconName) }); this.press(b, down, up); return b; };
    this.use = button('use', 'Use', 'use', () => { state.interact = true; hooks.action('interact', true); }, () => { state.interact = false; hooks.action('interact', false); });
    this.crouch = button('crouch', 'Crouch', 'crouch', () => this.toggle('crouch')); this.sprint = button('sprint', 'Run', 'run', () => this.toggle('sprint'));
    this.pass = button('pass', 'Boarding pass', 'ticket', t => hooks.passKey(true, t), t => hooks.passKey(false, t)); this.map = button('map', 'Map', 'map', t => hooks.mapKey(true, t), t => hooks.mapKey(false, t)); this.pause = button('pause', 'Pause', 'pause', null, () => hooks.action('pause', true));
    this.root = el('div.ti-touch', null, this.left, this.right, this.stick, this.use, this.crouch, this.sprint, this.map, this.pass, this.pause); host.append(this.root);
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
  /** Where the stick waits when nobody is touching it. */
  home(w, h) { this.hx = Math.max(84, w * .17); this.hy = h - Math.max(96, Math.min(150, h * .2)); if (this.moveId === null) this.place(this.hx, this.hy, 0, 0); }
  place(x, y, dx, dy) { this.stick.style.transform = `translate(${x}px,${y}px)`; this.knob.style.transform = `translate(${dx}px,${dy}px)`; }
  local(e) { const r = this.root.getBoundingClientRect(); this.px = e.clientX - r.left; this.py = e.clientY - r.top; }
  grab(e, slot, zone) {
    if (this[slot] !== null || (e.pointerType === 'mouse' && e.button)) return; e.preventDefault(); this[slot] = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { /* the finger has already left */ }
    this.local(e); if (slot === 'moveId') { this.ox = this.px; this.oy = this.py; this.stick.classList.add('on'); this.place(this.ox, this.oy, 0, 0); } else { this.lx = this.px; this.ly = this.py; }
  }
  move(e) {
    if (e.pointerId === this.lookId) { this.local(e); this.state.look.dx += this.px - this.lx; this.state.look.dy += this.py - this.ly; this.lx = this.px; this.ly = this.py; return; }
    if (e.pointerId !== this.moveId) return; this.local(e);
    let dx = this.px - this.ox, dy = this.py - this.oy; const d = Math.hypot(dx, dy);
    if (d > REACH * 1.5) { const pull = 1 - REACH * 1.5 / d; this.ox += dx * pull; this.oy += dy * pull; dx = this.px - this.ox; dy = this.py - this.oy; }       // the base follows a thumb that wanders
    const len = Math.hypot(dx, dy) || 1, r = Math.min(len, REACH), speed = Math.max(0, (r / REACH - .12) / .88); this.state.move.x = dx / len * speed; this.state.move.y = -dy / len * speed; this.place(this.ox, this.oy, dx / len * r, dy / len * r);
  }
  drop(e) {
    if (e.pointerId === this.lookId) this.lookId = null;
    if (e.pointerId === this.moveId) { this.moveId = null; this.state.move.x = this.state.move.y = 0; this.stick.classList.remove('on'); this.place(this.hx, this.hy, 0, 0); this.toggle('sprint', false); }
  }
  /** Let go of everything because a menu opened. `up`: stand up as well, for this walk is over. */
  release(up = false) { if (up) this.toggle('crouch', false); this.moveId = this.lookId = null; const s = this.state; s.move.x = s.move.y = s.look.dx = s.look.dy = 0; s.interact = false; this.toggle('sprint', false); this.stick.classList.remove('on'); this.place(this.hx, this.hy, 0, 0); }
  setPrompt(on) { if (on !== this.live) { this.live = on; this.use.classList.toggle('live', on); } }
}
