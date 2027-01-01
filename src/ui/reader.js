// Something somebody left behind, picked up to be read: a telephone, a newspaper, a passport … Held (held.js) does the holding,
// readables.js knows what each of the ten kinds looks like, and the words come from world/messages.js.
import { Held } from './held.js';
import { KINDS } from './readables.js';

export class Reader extends Held {
  /** @param host element it is held in front of   @param hooks { sound(name, options), reduced(): boolean } */
  constructor(host, hooks) { super(host, hooks, 'thing'); this.thing = null; this.name = null; }
  /** What is up, or null. */
  get kind() { return this.up ? this.name : null; }
  /** Pick up a thing. kind: 'phone' 'paper' 'magazine' 'book' 'passport' 'tag' 'slip' 'pass' 'note' 'screen'; data: what messages.js says is on it. */
  show(kind, data) {
    const Kind = KINDS[kind]; if (!Kind) throw new Error(`nothing to read: ${kind}`);
    const t = this.thing = new Kind(data, this); this.name = kind;
    // the base class asks whether something gives light or moves by looking for the method; most things are only paper
    this.shine = t.shine && (g => t.shine(g, this.scale)); this.blink = t.blink && ((g, at) => t.blink(g, at)); this.step = t.step && (dt => t.step(dt));
    this.fitted = null; this.stale = true; this.up = false; this.view.hidden = true; this.raise(true);               // whatever was up is simply gone: one pair of hands
  }
  layout(w, h) { return this.thing.layout(w, h); }
  art(g) { this.thing.art(g, this.scale); }
  get restless() { return !!this.thing?.restless; }
  /** The whole of it as plain sentences, whatever has arrived so far. */
  words() { return (this.thing?.words() ?? '').replace(/ ?\u221e/g, ' infinity').replace(/  +/g, ' ').replace(/([.?!])\./g, '$1'); }
  /** Only the light has changed: leave the paint alone. */
  relight() {
    const c = this.lamp, s = this.scale; if (!c || !this.shine || this.stale) return; const g = c.getContext('2d'); g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height); g.setTransform(s, 0, 0, s, 0, 0); this.shine(g); g.restore(); this.drawn = NaN;
  }
  /** Out of sight: nobody needs megabytes of a newspaper that has been put down. */
  lowered() { for (const c of [this.sheet, this.lamp, this.flat, this.view]) if (c) c.width = c.height = 1; this.fitted = null; this.thing = null; }
}
