// Turns recipes into AudioBuffers. Baking takes a second or two of arithmetic in all, so it is done in slices: a loading
// screen can await prepare(); otherwise the engine spends a couple of milliseconds a frame on it. Whatever is asked for
// before its turn is finished on the spot. Sounds that belong to one moment (a crystal, the ending) are only baked when
// that moment comes near, and dropped after it: want() and drop().
import { SR, withRate } from './dsp.js';
import { SPACES, impulse } from './spaces.js';
import { STEP_RECIPES } from './steps.js';
import { AIR_RECIPES } from './air.js';
import { CRYSTAL_RECIPES } from './crystals.js';
import { THING_RECIPES } from './things.js';
import { GADGET_RECIPES } from './gadgets.js';
import { FORBIDDEN_RECIPES } from './forbidden.js';
import { FIELD_RECIPES } from './field.js';
import { CAR_RECIPES } from './car.js';
import { RADIO_RECIPES } from './radio.js';
import { hash, rng } from '../core/rng.js';

const IR_RECIPES = Object.fromEntries(Object.keys(SPACES).filter(name => !SPACES[name].open).map(name => [`ir.${name}`, () => impulse(name)]));
export const RECIPES = { ...IR_RECIPES, ...STEP_RECIPES, ...AIR_RECIPES, ...CRYSTAL_RECIPES, ...THING_RECIPES, ...GADGET_RECIPES, ...FORBIDDEN_RECIPES, ...FIELD_RECIPES,
  ...CAR_RECIPES, ...RADIO_RECIPES };
const NAMES = Object.keys(RECIPES);

// Baked without being asked, in this order: what can be heard in the first minute comes first.
const ALWAYS = [/^ir\.concourse/, /^step\.terrazzo/, /^cloth/, /^hvac/, /^hum/, /^tube/, /^rain\.glass/, /^ui/, /^ticket/,
  /^chime\.raw\.a/, /^step/, /^map|^key|^touch|^pen/, /^breath|^gasp|^air/, /^paper|^handset|^line|^buzz|^typing|^scan/, /^far/, /^machine|^box/,
  /^ir\.hub/, /^ir/, /^printer|^drink|^knock|^till/, /^flap/, /^phone|^insert/, /^rollerbag|^travelator|^board/, /^rain|^wind/,
  /^carousel|^xray|^piano|^latch/, /^charge|^jet|^sink|^cry\.1\./, /^sell\.hatch|^paid/, // a heart can be heard from afar, in somebody's headphones
  /^car\.(door|start|cabin|on|off)/, /^car/, /^radio/];
// Slow or dull sounds do not need 48 kHz. Convolvers do: they must run at the rate of the context.
const RATE = [
  [/^hvac\.duct|^wind$|^line\.|^field\.(air|chime)|^dark\.door/, 8000],
  [/^hvac\.air|^hum|^rain|^air\.stop|^far|^machine|^board|^carousel|^xray|^travelator/, 24000],
  [/^cry\.[023]$|^pad|^piano|^portal$|^home\.(arrive|rain|fridge|bird)/, 24000],
  [/^buzz|^printer|^drink|^knock|^charge\.run|^jet|^sink/, 24000],
  [/^car\.(on|off|roll|squeal|air|horn|joint|bump|pop|rattle|stop|gear|chirp)|^radio\.static/, 24000],
  [/^radio/, 16000],
  [/^field|^wake|^sell\.\d|^dark\.(hall|sleeve)/, 24000],
];
const rateOf = name => RATE.find(([re]) => re.test(name))?.[1] ?? 48000;
const rank = name => ALWAYS.findIndex(re => re.test(name));
const seedOf = name => hash(...Array.from(name, c => c.charCodeAt(0)));
const clock = () => (typeof performance === 'undefined' ? Date : performance).now();

export class Bank {
  constructor() {
    this.buffers = new Map();
    this.bytes = this.ms = this.longest = 0; // for reports: memory, time spent, the longest slice
    this.queue = NAMES.filter(n => rank(n) >= 0).sort((a, b) => rank(a) - rank(b));
    this.total = this.queue.length;
    this.job = null;
  }
  get done() {
    return !this.job && this.queue.length === 0;
  }
  get progress() {
    return Math.max(0, 1 - (this.queue.length + (this.job ? 1 : 0)) / this.total);
  }

  /** The buffer for a recipe, now. */
  get(name) {
    const ready = this.buffers.get(name);
    if (ready) return ready;
    if (!RECIPES[name]) throw new Error(`no such sound: ${name}`);
    if (this.job?.name !== name) this.#begin(name, true);
    while (!this.buffers.has(name)) this.#advance();
    return this.buffers.get(name);
  }
  has(name) {
    return this.buffers.has(name);
  }
  /** These will be needed soon: every recipe matching the pattern goes to the front of the queue. Returns their names. */
  want(pattern) {
    const names = NAMES.filter(n => pattern.test(n));
    for (const n of names) {
      if (this.buffers.has(n) || this.job?.name === n) continue;
      const i = this.queue.indexOf(n);
      if (i >= 0) this.queue.splice(i, 1);
      this.queue.unshift(n);
    }
    return names;
  }
  /** These will not be needed again for a while. */
  drop(pattern) {
    for (const [n, b] of this.buffers)
      if (pattern.test(n)) {
        this.buffers.delete(n);
        this.bytes -= b.length * b.numberOfChannels * 4;
      }
  }
  /** Work for about `budget` milliseconds. Returns true while there is more to do. */
  step(budget) {
    const until = clock() + budget;
    while (!this.done) {
      if (!this.job) this.#begin(this.queue[0]);
      this.#advance();
      if (clock() >= until) break;
    }
    return !this.done;
  }
  #begin(name, urgent = false) {
    const i = this.queue.indexOf(name);
    if (i >= 0) this.queue.splice(i, 1);
    if (this.job && urgent) this.queue.unshift(this.job.name); // a half-baked sound simply starts again later
    this.job = { name, rate: rateOf(name), work: null };
  }
  #advance() {
    const t = clock(), { job } = this;
    const chans = withRate(job.rate, () => {
      job.work ??= RECIPES[job.name](rng(seedOf(job.name)));
      if (typeof job.work.next !== 'function') return job.work;
      const { done, value } = job.work.next();
      return done ? value : null;
    });
    if (chans) {
      const b = bufferOf(chans, job.rate);
      this.buffers.set(job.name, b);
      this.bytes += b.length * b.numberOfChannels * 4;
      this.job = null;
    }
    const spent = clock() - t;
    this.ms += spent;
    if (spent > this.longest) {
      this.longest = spent;
      this.slowest = job.name;
    }
  }
  dispose() {
    this.buffers.clear();
    this.queue.length = 0;
    this.job = null;
  }
}

/** Float32Arrays → AudioBuffer. The constructor needs no context, so this works before the first click. */
export function bufferOf(chans, sampleRate = SR) {
  const b = new AudioBuffer({ length: chans[0].length, numberOfChannels: chans.length, sampleRate });
  chans.forEach((c, i) => b.copyToChannel(c, i));
  return b;
}
/** Convolvers insist on the context's own rate. Only needed where a browser will not give us 48 kHz. */
export function atRate(buffer, rate) {
  if (buffer.sampleRate === rate) return buffer;
  const n = Math.round(buffer.length * rate / buffer.sampleRate), k = buffer.sampleRate / rate, g = Math.sqrt(k), chans = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const s = buffer.getChannelData(c), o = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = i * k, j = Math.floor(p), u = p - j;
      o[i] = ((s[j] || 0) * (1 - u) + (s[j + 1] || 0) * u) * g;
    }
    chans.push(o);
  }
  return bufferOf(chans, rate);
}
