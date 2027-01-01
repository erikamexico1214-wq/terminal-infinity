// The loudspeakers. A line is chosen, some of its words are lost, and what is left is squeezed through a horn, repeated by
// every other horn down the pier and returned by the hall. The same list of lost words drives the sound and the caption, so
// reading along never tells you more than listening does.
import { LINES } from './lines.js';
import { HORN } from './things.js';
import { atRate, bufferOf } from './bank.js';
import { biquad, clamp, coef, gainOf, loudness } from './dsp.js';

const LINE = new Map(LINES.map(l => [l.id, l]));
const OPEN = 0.12; // seconds between play() and the channel opening
const CHIME = 0.32, SPEECH_AFTER_CHIME = 2.55, SPEECH = 0.42; // seconds after that
const PITCH = 24; // metres between horns: one per cell of the pier
const SOUND = 343;
const PATIENCE = 6; // seconds to wait for the audio of a line before showing it as text only
const CAR = [['car_owner', 20], ['car_won', 170]]; // what is said to somebody who drives, and after how many seconds of it
const LEAD = 1105 / 24000; // seconds of nothing at the start of every MP3: the delay of its encoder and decoder

// --- damage ----------------------------------------------------------------------------------------------------------
/** Which words the hall swallows: an array of booleans, true for lost. About `share` of them, in two to four runs, as when
 *  an echo lands on the next phrase; never the words a line cannot do without. */
export function lose(line, r, share = 0.47) {
  const n = line.text.split(' ').length, keep = new Set(line.keep), target = Math.min(n - keep.size, Math.round(n * share));
  let best = null, least = Infinity;
  for (let attempt = 0; attempt < 30 && least > 0.4; attempt++) {
    const lost = [];
    let on = false, count = 0, runs = 0;
    for (let i = 0; i < n; i++) {
      const was = on;
      on = !keep.has(i) && r() < (on ? 0.68 : 0.36);
      count += on;
      runs += on && !was;
      lost.push(on);
    }
    const miss = Math.abs(count - target) + Math.max(0, runs - 4) * 0.7 + (runs < 2 ? 0.8 : 0);
    if (miss < least) [least, best] = [miss, lost];
  }
  return best;
}

/** The text with lost words blacked out. Punctuation survives: one still hears where the sentence breathes. */
export const caption = (line, lost) => line.text.split(' ').map((word, i) => (lost[i] ? word.replace(/[^.,…]/g, '▒') : word)).join(' ');

/** Do to the samples what caption() does to the text. In place. */
export function damage(x, rate, line, lost, r) {
  const clean = Float32Array.from(x), sample = t => clamp(Math.round(t * rate), 0, x.length);
  for (let i = 0; i < lost.length; i++) {
    if (!lost[i]) continue;
    let j = i;
    while (lost[j + 1]) j++;
    const from = sample(line.words[2 * i] - 0.01), n = sample(line.words[2 * j + 1] + 0.01) - from;
    i = j;
    if (n < 64) continue;
    const kind = r(), y = (kind < 0.36 ? dropout : kind < 0.8 ? smear : muffle)(clean.subarray(from, from + n), rate, r);
    const edge = Math.min(Math.round(0.014 * rate), n >> 1);
    for (let k = 0; k < n; k++) {
      const wet = Math.min(1, k / edge, (n - 1 - k) / edge);
      x[from + k] = clean[from + k] * (1 - wet) + y[k] * wet;
    }
  }
  return x;
}
/** The line goes dead. A syllable or two gets through in splinters, and the contact crackles. */
function dropout(src, rate, r) {
  const n = src.length, y = new Float32Array(n), cell = Math.round(0.034 * rate);
  for (let at = 0; at < n; at += cell) {
    if (r() >= 0.15) continue;
    for (let k = 0; k < cell && at + k < n; k++) y[at + k] = src[at + k] * 0.8 * Math.sin(Math.PI * k / cell);
  }
  for (let c = 0, count = r.int(1, 4); c < count; c++) {
    const at = r.int(0, n - 40), g = r.range(0.05, 0.22) * (r() < 0.5 ? -1 : 1);
    for (let k = 0; k < 36; k++) y[at + k] += g * Math.exp(-k / 7);
  }
  return y;
}
/** The voice stays but the word is gone: overlapping grains that hardly move forward. */
function smear(src, rate, r) {
  const n = src.length, y = new Float32Array(n), grain = Math.round(r.range(0.075, 0.12) * rate), hop = Math.round(grain / 3.5);
  let head = r() * 0.3 * n;
  for (let at = -grain; at < n; at += hop, head = head + hop * 0.3 > n ? 0 : head + hop * 0.3) {
    const from = Math.floor(clamp(head + (r() * 2 - 1) * 0.07 * rate, 0, Math.max(0, n - grain)));
    for (let k = Math.max(0, -at); k < grain && at + k < n; k++) y[at + k] += (src[from + k] || 0) * 0.55 * Math.sin(Math.PI * k / grain) ** 2;
  }
  return y;
}
/** Somebody has put a hand over the horn. */
function muffle(src, rate) {
  const y = Float32Array.from(src, v => v * 1.9), c = coef('lp', 430 * 48000 / rate, 0.7);
  return biquad(biquad(y, c), c);
}

// --- one line, from the tape to the far end of the pier -------------------------------------------------------------------
/** Everything that does not depend on where the listener stands is rendered once, off line: channel 0 is the nearest horn
 *  as it leaves the ceiling, channels 1 and 2 are all the other horns and the hall. `own`: the Machine's little speaker,
 *  which has one channel and nothing to hide. */
async function render(speech, { chimeBuffer, hall, at, length, own, rate, r }) {
  const T = at + length + (own ? 0.5 : 3.4), off = new OfflineAudioContext(own ? 1 : 3, Math.ceil(T * rate), rate);
  const node = (type, settings = {}) => {
    const n = off[`create${type}`]();
    for (const k in settings) if (n[k] instanceof AudioParam) n[k].value = settings[k];
      else n[k] = settings[k];
    return n;
  };
  const chain = (...nodes) => nodes.reduce((a, b) => (a.connect(b), b));
  const filter = (type, frequency, Q, gain = 0) => node('BiquadFilter', { type, frequency, Q, gain });
  const buffer = samples => bufferOf([samples], rate);

  // The tape these lines live on is older than the terminal.
  const src = node('BufferSource', { buffer: buffer(speech) }), tape = node('Gain');
  for (const [hz, depth] of own ? [[0.6, 0.0012]] : [[0.63, 0.0042], [1.9, 0.0016], [6.1, 0.0008]]) {
    const wow = node('Oscillator', { frequency: hz });
    chain(wow, node('Gain', { gain: depth })).connect(src.playbackRate);
    wow.start();
  }
  if (!own && r() < 0.4) {
    const t = at + r() * length * 0.8; // now and then it catches
    src.playbackRate.setTargetAtTime(0.93, t, 0.05);
    src.playbackRate.setTargetAtTime(1, t + 0.16, 0.06);
  }
  chain(src, tape);
  src.start(at);
  if (chimeBuffer) {
    const bells = node('BufferSource', { buffer: chimeBuffer });
    chain(bells, node('Gain', { gain: 0.5 }), tape);
    bells.start(CHIME);
  }
  if (!own) {
    // The channel is open: the tick of a relay, and the hiss of an amplifier with nothing to say.
    const noise = Float32Array.from({ length: rate }, () => (r() * 2 - 1) * 0.02), end = at + length + 0.35;
    const hiss = node('BufferSource', { buffer: buffer(noise), loop: true }), gate = node('Gain', { gain: 0 });
    gate.gain.setValueAtTime(0, 0.05);
    gate.gain.linearRampToValueAtTime(1.6, 0.054);
    gate.gain.setTargetAtTime(0.75, 0.06, 0.02);
    gate.gain.setValueAtTime(0.75, end);
    gate.gain.linearRampToValueAtTime(0, end + 0.006);
    chain(hiss, gate, tape);
    hiss.start();
  }

  const drive = own ? 1.2 : HORN.drive, bend = i => Math.tanh((i / 512 - 1) * drive * 1.6) / Math.tanh(drive);
  const overload = node('WaveShaper', { curve: Float32Array.from({ length: 1025 }, (_, i) => bend(i)) });
  if (own) {
    const cone = [filter('highpass', 300, 0.8), filter('peaking', 1150, 1.2, 6), filter('peaking', 2500, 2, 4)];
    chain(tape, ...cone, overload, filter('lowpass', 3400, 0.8), off.destination);
  } else {
    const throat = [filter('highpass', HORN.hp, 0.8), filter('highpass', HORN.hp * 0.8, 0.7), ...HORN.peaks.map(p => filter('peaking', ...p))];
    const horn = chain(tape, ...throat, overload, filter('lowpass', HORN.lp, 0.8), filter('lowpass', HORN.lp * 1.15, 0.6));
    const out = off.createChannelMerger(3), ears = [node('Gain'), node('Gain')];
    const room = node('Gain', { gain: 0.42, channelCount: 1, channelCountMode: 'explicit' });
    chain(horn, room);
    horn.connect(out, 0, 0);
    // The next horns along, one after another, alternately ahead of you and behind.
    for (const [metres, gain, side] of [[31, 0.5, -0.6], [55, 0.36, 0.7], [79, 0.27, -0.8], [104, 0.2, 0.5], [152, 0.14, -0.3], [201, 0.1, 0.3]]) {
      const air = filter('lowpass', 3400 * Math.exp(-metres / 95), 0.6);
      const late = chain(horn, node('Delay', { delayTime: metres / SOUND }), air, node('Gain', { gain }));
      ears.forEach((ear, c) => chain(late, node('Gain', { gain: Math.sqrt((1 + (c ? side : -side)) / 2) }), ear));
    }
    const reverb = off.createConvolver(), split = off.createChannelSplitter(2);
    reverb.normalize = false;
    await new Promise(ok => setTimeout(ok)); // the browser unpacks the echo here, which takes as long as a picture: not in the same breath as the rest
    reverb.buffer = hall;
    await new Promise(ok => setTimeout(ok));
    for (const [c, ear] of ears.entries()) {
      ear.connect(room);
      ear.connect(out, 0, 1 + c);
      split.connect(out, c, 1 + c);
    }
    chain(room, reverb, split);
    out.connect(off.destination);
  }
  return off.startRendering();
}

// --- when, and what ----------------------------------------------------------------------------------------------------
export class Announcer {
  constructor(engine) {
    this.engine = engine;
    this.r = engine.r;
    this.current = null;
    this.reset();
  }
  reset() {
    this.stop(0.05);
    this.heard = new Map(); // id → how often
    this.told = new Set(); // stages that have had their line
    this.stage = 0;
    this.pending = null; // a stage line waiting for its moment
    this.wait = this.r.range(7, 9.5); // the first line comes early: somebody has noticed that you are awake
    this.quiet = 0;
    this.near = 0;
    this.tempted = 0; // seconds for which somebody has carried two of them and could have been reminded
    this.driven = 0; // seconds at the wheel
    this.since = 99; // seconds since anybody said anything
  }
  get speaking() {
    return !!this.current?.nodes;
  }
  /** Leave the next few seconds alone: something more important is happening. */
  hold(seconds) {
    this.quiet = Math.max(this.quiet, seconds);
  }

  /** What engine.announce() does. Without `force` it is polite: during a hold a stage line is put off rather than lost. */
  request({ stage, id, tags, force = false } = {}) {
    if (this.engine.gone) return null; // there is nothing left to speak through
    if (!force && (this.quiet > 0 || this.current)) {
      if (typeof stage === 'number' && !this.told.has(stage)) this.pending = { stage, delay: 1.5 };
      return null;
    }
    return this.say({ stage, id, tags, force });
  }

  /** Returns { id, text, duration } at once, with the text already damaged. duration runs from now to the last word. */
  say({ stage, id, tags, force = false, chime = true }) {
    if ((this.current && !force) || this.engine.gone) return null;
    const wanted = typeof stage === 'number' ? `stage${clamp(Math.round(stage), 0, 5)}` : stage ?? 'ambient';
    const line = id === undefined ? this.#choose(tags ?? [wanted]) : LINE.get(id);
    if (!line || line.voice === 'her' || (!force && line.tags.some(t => t === 'keep' || t === 'car') && this.heard.has(line.id))) return null; // a reminder is not a nagging
    this.stop(0.12);
    this.heard.set(line.id, (this.heard.get(line.id) ?? 0) + 1);
    if (typeof stage === 'number') this.told.add(stage);
    for (const tag of line.tags) if (/^stage/.test(tag)) this.told.add(+tag[5]);

    const own = line.voice === 'near', lost = own ? line.words.map(() => false) : lose(line, this.r), text = caption(line, lost);
    const at = own ? 0.15 : chime ? SPEECH_AFTER_CHIME : SPEECH;
    // ready: rendered, or given up. age: seconds since now. began: when it was heard, on the audio clock. elapsed: seconds of it.
    const job = (this.current = {
      line, lost, text, own, at, chime: chime && !own,
      ready: false, age: 0, began: null, elapsed: 0, shown: false, sound: null, nodes: null,
    });
    this.#prepare(job)
      .catch(e => console.warn('announcement without sound:', line.id, e?.message ?? e))
      .finally(() => (job.ready = true));
    return { id: line.id, text, duration: OPEN + at + line.duration };
  }
  /** Nothing comes round again until everything in its class has been said. */
  #choose(tags) {
    const times = l => this.heard.get(l.id) ?? 0, pool = LINES.filter(l => l.tags.some(t => tags.includes(t)));
    if (!pool.length) return null;
    const least = Math.min(...pool.map(times));
    return this.r.pick(pool.filter(l => times(l) === least));
  }

  async #prepare(job) {
    const { engine, r } = this, { ctx, bank } = engine, { line, own } = job;
    if (!ctx || typeof OfflineAudioContext === 'undefined') return;
    const bytes = await engine.getAsset(line.file);
    const speech = await ctx.decodeAudioData(bytes.slice(0)); // decoding detaches its buffer, and the asset cache wants to keep it
    if (this.current !== job) return;
    const rate = ctx.sampleRate, x = speech.getChannelData(0).slice(Math.round(LEAD * rate)); // now it agrees with the word times
    if (!own) damage(x, rate, line, job.lost, r);
    const done = await render(x, {
      own, rate, r, at: job.at, length: line.duration,
      chimeBuffer: job.chime ? bank.get(engine.resolved ? 'chime.raw.b' : 'chime.raw.a') : null,
      hall: own ? null : atRate(bank.get('ir.hub'), rate),
    });
    const channels = Array.from({ length: done.numberOfChannels }, (_, c) => done.getChannelData(c)), gain = gainOf(-22 - loudness([channels[0]]));
    for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= gain;
    job.sound = { near: bufferOf([channels[0]], rate), wash: own ? null : bufferOf(channels.slice(1), rate) };
  }

  /** Put a rendered line into the world, from where the listener stands now. */
  #play(job) {
    const { engine } = this, { ctx, groups, ear } = engine, when = ctx.currentTime + 0.02, nodes = (job.nodes = []);
    const make = type => {
      const n = engine.make(type);
      nodes.push(n);
      return n;
    };
    const gain = v => {
      const g = make('Gain');
      g.gain.value = v;
      return g;
    };
    const source = buffer => {
      const s = make('BufferSource');
      s.buffer = buffer;
      s.start(when);
      return s;
    };
    const place = (pos, hrtf) => {
      const p = engine.panner(pos, hrtf);
      nodes.push(p);
      return p;
    };
    job.gate = gain(1);
    job.gate.connect(groups.voice.dry);
    const near = source(job.sound.near);
    let last = near;
    if (job.own) {
      const level = gain(gainOf(-7));
      near.connect(level).connect(place(engine.machineAt ?? ear, true)).connect(job.gate);
      level.connect(gain(0.3)).connect(groups.voice.send);
    } else {
      // The two horns you stand between, each late by its own distance; walls take the treble out of what comes in from the pier.
      const dull = { tunnel: 900, carpeted: 5200, bridge: 2600 }[engine.space] ?? 7000, { x, y, z } = ear;
      const nearest = (Math.round(x / PITCH - 0.5) + 0.5) * PITCH, axis = Math.round(z / 96) * 96;
      for (const hornX of [nearest, nearest + (x > nearest ? PITCH : -PITCH)]) {
        const pos = { x: hornX, y: y + 2.9, z: axis }, metres = Math.hypot(hornX - x, 2.9, axis - z);
        const late = make('Delay'), tone = make('BiquadFilter');
        late.delayTime.value = Math.min(0.9, metres / SOUND);
        tone.type = 'lowpass';
        tone.frequency.value = Math.min(dull, 9000 * Math.exp(-metres / 40));
        near.connect(late).connect(tone).connect(gain(6.5 / Math.max(6.5, metres))).connect(place(pos, false)).connect(job.gate);
      }
      const tone = make('BiquadFilter');
      tone.type = 'lowpass';
      tone.frequency.value = dull;
      last = source(job.sound.wash);
      last.connect(gain(engine.space === 'tunnel' ? 0.7 : 1)).connect(tone).connect(job.gate);
    }
    last.onended = () => engine.release(nodes);
    job.sources = [near, last];
    job.began = when;
  }
  stop(fade = 0.25) {
    const job = this.current;
    this.current = null;
    if (!job?.nodes) return;
    const now = this.engine.ctx.currentTime;
    job.gate.gain.setTargetAtTime(0, now, fade / 4);
    for (const s of job.sources) s.stop(now + fade * 1.5);
  }

  /** Every frame: run the current line, or decide whether there should be another one. */
  update(dt, s) {
    this.quiet = Math.max(0, this.quiet - dt);
    if (this.current) this.#run(this.current, dt);
    else if (s.space !== 'home' && !this.engine.surged) this.#consider(dt, s);
  }
  #run(job, dt) {
    job.age += dt;
    if (!job.nodes) {
      if (job.sound) this.#play(job);
      else if (!job.ready && job.age < PATIENCE) return;
      else job.elapsed += dt; // no sound to be had: the captions still keep time
    }
    if (job.nodes) job.elapsed = this.engine.ctx.currentTime - job.began;
    const spoken = job.elapsed - job.at;
    if (!job.shown && spoken >= -0.05) {
      job.shown = true;
      this.engine.emit('caption', { text: job.text, seconds: job.line.duration + 0.9, kind: job.own ? 'machine' : 'pa', id: job.line.id });
    }
    if (spoken < job.line.duration + (job.own ? 0.4 : 1.6)) return;
    this.current = null;
    this.since = 0;
    this.wait = this.r.range(45, 120);
  }
  #consider(dt, s) {
    const { r, engine } = this, stage = s.stage | 0, machine = s.machine, calm = this.quiet === 0 && !((s.crystal?.strength ?? 0) > 0.72);
    this.since += dt;
    if (stage !== this.stage) {
      this.stage = stage;
      if (engine.autoStage && !this.told.has(stage)) this.pending = { stage, delay: 5.5 };
    }
    // She only speaks from the Machine to somebody who has given it something, stands close to it, and is not in a hurry.
    const close = machine && machine.dist < 2.6 && machine.inserted > 0 && machine.inserted < 5 && (s.speed ?? 0) < 0.4;
    this.near = close ? this.near + dt : 0;
    if (this.near > 4.5 && calm && !this.heard.has('kept_warm')) return void this.say({ id: 'kept_warm' });
    if (this.pending && (this.pending.delay -= dt) <= 0 && calm) {
      const { stage: due } = this.pending;
      this.pending = null;
      if (!this.told.has(due)) return void this.say({ stage: due });
    }
    // Two of them in one's pocket, and somebody who buys round the corner: all passengers are reminded, once, when what there is to say about
    // finding them has been said.
    const tempted = (s.carried ?? 0) >= 2 && !((s.sold ?? 0) > 0) && !this.pending && (this.told.has(stage) || !engine.autoStage) && !this.heard.has('forbidden_sale');
    this.tempted = tempted ? this.tempted + dt : 0;
    if (this.tempted > 14 && calm) return void this.say({ id: 'forbidden_sale' });
    // Somebody is driving the car that nobody was ever meant to win. That has been noticed; a good while later it has been looked up.
    if (s.driving) this.driven += dt;
    const due = s.driving && calm && !this.pending && this.since > 9 && CAR.find(([id, after]) => this.driven > after && !this.heard.has(id));
    if (due) return void this.say({ id: due[0] });
    if ((this.wait -= dt) > 0 || !calm) return;
    if (stage === 0 && !this.told.has(0)) return void this.say({ stage: 0 });
    const left = s.remaining ?? (s.crystal ? [s.crystal.id] : []);
    if (left.length && r() < 0.34) return void this.say({ tags: left.map(i => `hint${i}`) });
    if (r() < 0.34) return void this.say({ tags: ['impossible'] });
    const mood = s.frozenCrowd > 0.5 ? 'crowd' : s.stamina < 0.3 ? 'tired' : s.darkness > 0.5 ? 'dark' : s.nearWindow > 0.7 ? 'window' : null;
    const apt = mood && LINES.find(l => l.tags.includes(mood) && !this.heard.has(l.id));
    this.say(apt && r() < 0.6 ? { id: apt.id } : { tags: ['ambient'] });
  }
}
