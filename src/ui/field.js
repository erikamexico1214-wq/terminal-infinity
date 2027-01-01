// What the interface does in the field: the lids that open on it, and the words that stand in its sky.
import { el, settle } from './dom.js';

/**
 * PART 2 / COMING SOON. A layer of its own, in front of the picture and behind everything else, because the words outlast the screens: they
 * come while one is still walking, and when the stub and the buttons come they have to be there already, and not move by a pixel.
 */
export class PartTwo {
  constructor() {
    this.up = false;
    this.root = el('div.ti-two', { 'aria-hidden': 'true' }, el('i'), el('div.ti-hang', null, el('p.ti-two-a', null, 'PART 2'), el('p.ti-two-b', null, el('span', null, 'COMING SOON')), el('u')));
  }
  /** They take their time, one line after the other. instant: they have been there all along, or are simply gone. */
  show(on, instant = false) {
    if (on === this.up && !instant) return; this.up = on; const c = this.root.classList;
    c.toggle('instant', instant); c.toggle('on', on); if (instant) { settle(this.root); c.remove('instant'); }
  }
}

const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
/**
 * The inside of one's own eyelids: two dark plates whose edges are curved and out of focus, red where the sun comes through. Only transforms
 * and one opacity change, so nothing is painted again while they move; open they are taken out of the picture altogether.
 */
export class Lids {
  constructor() {
    this.haze = el('i.haze'); this.upper = el('i.lid.upper', null, this.upperEdge = el('i')); this.lower = el('i.lid.lower', null, this.lowerEdge = el('i')); this.dark = el('i.dark');
    this.root = el('div.ti-lids', { 'aria-hidden': 'true', hidden: true }, this.haze, this.upper, this.lower, this.dark); this.k = 1; this.most = 0; this.plain = false;
  }
  /** k: 0 closed … 1 open. plain: no lids and no blinking, only a picture that comes up out of the dark and does not go back. */
  set(k, plain = false) {
    k = clamp(Number.isFinite(k) ? k : 1); if (k <= 0) this.most = 0; if (plain) k = this.most = Math.max(this.most, k);
    if (k === this.k && plain === this.plain) return; this.k = k; if (this.root.hidden !== k >= 1) this.root.hidden = k >= 1; if (k >= 1) { this.plain = plain; return; }
    if (plain !== this.plain || this.fresh === undefined) { this.plain = plain; this.fresh = false; this.root.classList.toggle('plain', plain); }
    if (plain) { this.dark.style.opacity = (1 - k * k * (3 - 2 * k)).toFixed(3); return; }
    // they meet a little below the middle; the upper one has the longer way, and both lie flatter the nearer they are to each other
    const bend = (.30 + .70 * k ** .8).toFixed(4), y = n => `translate3d(0,${n.toFixed(3)}cqh,0)`;
    this.upper.style.transform = y(65 - 91 * k); this.lower.style.transform = y(55 + 67 * k); this.upperEdge.style.transform = this.lowerEdge.style.transform = `scaleY(${bend})`;
    this.haze.style.opacity = (.62 * (1 - k) ** 1.8).toFixed(3);                     // eyes that have been shut see too much light at first
  }
}
