// Menus on a gamepad: stick or d-pad moves the focus, A presses, B goes back. Only polls while a menu is open.
import { PAD_BUTTON as B } from './bindings.js';

const FIRST = 380, NEXT = 90;                     // ms before a held direction repeats, and between repeats

export class PadNav {
  /** @param hooks { move(dy), adjust(dx), press(), back(), start(), active(id) } */
  constructor(hooks) {
    this.hooks = hooks; this.on = false; this.raf = 0; this.loop = this.loop.bind(this);
    this.was = 0; this.armed = 0;                 // buttons down in the last frame; buttons that went down while this menu was open
    this.dir = 0; this.next = 0;
  }

  static first() {
    try { for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.mapping === 'standard') return p; } catch { /* not allowed in this frame */ }
    return null;
  }
  /** The pad, if somebody is touching it right now. */
  static busy() { const p = PadNav.first(); return p && (p.buttons.some(b => b.pressed) || p.axes.some(a => Math.abs(a) > .5)) ? p : null; }

  /** Whatever is held as a menu opens does not count: hence ~0. */
  run(on) { this.on = on; if (on && !this.raf) { this.was = ~0; this.armed = 0; this.raf = requestAnimationFrame(this.loop); } }

  loop(now) {
    this.raf = 0; const pad = this.on && PadNav.first(); if (!pad) return;                    // started again by gamepadconnected
    const h = this.hooks, x = pad.axes[0] || 0, y = pad.axes[1] || 0;
    let bits = 0; for (let i = 0; i < 16; i++) if (pad.buttons[i]?.pressed) bits |= 1 << i;
    const held = b => bits >> b & 1, dir = held(B.Up) || y < -.6 ? 1 : held(B.Down) || y > .6 ? 2 : held(B.Left) || x < -.6 ? 3 : held(B.Right) || x > .6 ? 4 : 0;
    if (dir || bits) h.active(pad.id);
    if (dir && (dir !== this.dir || now >= this.next)) {
      this.next = now + (dir !== this.dir ? FIRST : NEXT);
      if (dir < 3) h.move(dir === 1 ? -1 : 1); else h.adjust(dir === 3 ? -1 : 1);
    }
    this.dir = dir;
    // Buttons act when they are let go. The game polls the same pad: had Start resumed on the way down, the game would
    // see it go down in the same frame and pause again, and the A that pressed Resume would also use whatever is in front of you.
    const done = this.armed & ~bits; this.armed = (this.armed | bits & ~this.was) & bits; this.was = bits;
    if (done >> B.A & 1) h.press(); else if (done >> B.B & 1) h.back(); else if (done >> B.Start & 1) h.start();
    if (this.on && !this.raf) this.raf = requestAnimationFrame(this.loop);
  }
  destroy() { this.on = false; cancelAnimationFrame(this.raf); this.raf = 0; }
}
