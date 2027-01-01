// What is held against the ear: the receiver of a telephone, and a pair of headphones that somebody has left on a seat. Neither
// of them is in the room. They join the mix behind it (engine.atEar), and while they have something to say the room is turned
// down: hush, which the engine reads every frame.
import { LINES } from './lines.js';
import { Knob } from './mixer.js';
import { HEART, NOTES, pianoRate, pianoRoot } from './crystals.js';
import { TUNE } from './things.js';
import { bufferOf } from './bank.js';
import { note } from './dsp.js';

const LINE = new Map(LINES.map(l => [l.id, l]));
const LEAD = 1105 / 24000; // seconds of nothing at the start of every MP3: the delay of its encoder and decoder

// --- the telephone ---------------------------------------------------------------------------------------------------
const LIFTED = 0.16, AT_EAR = 0.42; // seconds after the receiver has left its hook: the tone begins, and then it is close
const THROUGH = 1.35; // and when somebody answers, although nobody has dialled. If the recording is late the tone goes on a little
const SPEAK = 0.6; // seconds from there to the first word
const PATIENCE = 6; // seconds to wait for a recording before the words come without it
const GOODBYE = 0.5, DEAD = 1.05; // seconds after the last word: the other receiver is put down, the exchange lets go of the line
const SIDE = -0.45; // it is a left ear
const LOUD = 0.33; // how loud somebody is who speaks into your ear: about as loud as the loudspeakers in the hall

/** What is said, sentence by sentence: [{ text, from, to }], in seconds of the recording. */
function sentences({ text, words }) {
  let i = 0;
  return text.match(/[^.?!…]+[.?!…]+/g).map(part => {
    const said = part.trim(), from = words[2 * i];
    i += said.split(' ').length;
    return { text: said, from, to: words[2 * i - 1] };
  });
}

/** A line, from the mouth at the other end to this ear, rendered once and off line: one channel, from the moment somebody
 *  answers to the moment it is dead. recorded: it is not a person but a machine with a tape in it. */
async function render(speech, { rate, length, noise, click, recorded, r }) {
  const off = new OfflineAudioContext(1, Math.ceil((SPEAK + length + DEAD + 0.05) * rate), rate), end = SPEAK + length;
  const node = (type, settings = {}) => {
    const n = off[`create${type}`]();
    for (const k in settings) if (n[k] instanceof AudioParam) n[k].value = settings[k];
      else n[k] = settings[k];
    return n;
  };
  const chain = (...nodes) => nodes.reduce((a, b) => (a.connect(b), b));
  const filter = (type, frequency, Q, gain = 0) => node('BiquadFilter', { type, frequency, Q, gain });
  const floor = () => [-5.3, 2.3].map(Q => filter('highpass', 300, Q)); // Butterworth; here the Q of a high- or low-pass is in decibels
  const ceiling = () => [-5.7, -3, 5.7].map(Q => filter('lowpass', 3400, Q));
  const play = (buffer, at, settings = {}, offset = 0) => {
    const source = node('BufferSource', { buffer, ...settings });
    source.start(at, offset);
    return source;
  };
  const curve = (n, fn) => Float32Array.from({ length: n }, (_, i) => fn(i / (n - 1) * 2 - 1));
  const voice = play(bufferOf([speech], rate), SPEAK), sum = node('Gain'), wire = node('Gain');
  const nobody = () => play(noise, 0, { loop: true }, r() * noise.duration);
  if (recorded) {
    const wow = node('Oscillator', { frequency: 0.63 });
    chain(wow, node('Gain', { gain: 0.0045 })).connect(voice.playbackRate);
    wow.start();
  }

  // The mouthpiece: coal dust behind a small drum. Pressed together it conducts better than it does when it is let go, so one half
  // of every wave comes out larger than the other; and it grates, the more so the louder one speaks.
  const carbon = node('WaveShaper', { curve: curve(2049, x => Math.tanh(2.3 * x + 0.42) - Math.tanh(0.42)), oversample: '2x' });
  chain(voice, ...floor(), filter('peaking', 420, 0.9, 4), filter('peaking', 1150, 0.8, 2), filter('peaking', 2400, 1, 6), carbon, sum);
  const loud = node('WaveShaper', { curve: curve(1025, Math.abs) }), grating = node('Gain', { gain: 0 });
  chain(voice, loud, filter('lowpass', 24, 0.6), node('Gain', { gain: 46 })).connect(grating.gain);
  chain(nobody(), filter('highpass', 900, 0.7), grating, sum);
  // Somebody else's conversation, on a wire that runs next to this one. Not a word of it can be understood: it is this one, backwards,
  // and in another person's voice.
  const others = play(bufferOf([speech.slice().reverse()], rate), 0.2, { playbackRate: recorded ? 1.19 : 0.79 });
  chain(others, filter('highpass', 420, 0.7), filter('lowpass', 1500, 0.7), node('Gain', { gain: 0.08 }), wire);

  // The wire is long: what is said comes back from its far end, and it fades a little, as things do that are far away.
  chain(sum, wire);
  chain(sum, node('Delay', { delayTime: 0.29 }), filter('lowpass', 1700, 0.6), node('Gain', { gain: 0.045 }), wire);
  chain(nobody(), node('Gain', { gain: 3.3 }), wire);
  const swell = node('Oscillator', { frequency: 0.23 });
  chain(swell, node('Gain', { gain: 0.1 })).connect(wire.gain);
  swell.start();
  // Relays: the connection is made; the other side puts the receiver down; the exchange takes the connection away.
  for (const [at, gain, playbackRate] of [[0, 0.9, 1], [0.075, 0.5, 1.12], [end + GOODBYE, 1, 0.8], [end + GOODBYE + 0.09, 0.6, 0.72], [end + DEAD, 0.9, 1]])
    chain(play(click, at, { playbackRate }), node('Gain', { gain: 1.5 * gain }), wire);
  const out = node('Gain', { gain: LOUD });
  chain(wire, ...floor(), ...ceiling(), out, off.destination);
  out.gain.setValueAtTime(LOUD, end + DEAD + 0.012);
  out.gain.linearRampToValueAtTime(0, end + DEAD + 0.03);
  return off.startRendering();
}

/** One receiver, one call at a time. */
export class Telephone {
  constructor(engine) {
    this.engine = engine;
    this.current = null;
    this.hook = null; // where the receiver in your hand belongs: { pos }
  }
  /** dB by which the room is turned down. */
  get hush() {
    return this.current ? -8 : 0;
  }
  /** Lift the receiver: a dial tone, a long line, a voice, and then it is dead. Returns { id, text, duration, stop(fade) }, or
   *  null if nobody has that to say. The sentences arrive as captions of kind 'phone', each of them when it is spoken. */
  call(id, { pos = null } = {}) {
    const { engine } = this, line = LINE.get(id);
    if (!line || engine.gone) return null;
    this.stop();
    this.hook = { pos: pos && { x: pos.x, y: pos.y, z: pos.z } };
    engine.play('handset', { up: true, pos: this.hook.pos });
    if (engine.pa.current) { // whoever was announcing something stops, and needs a while to find the thread again
      engine.pa.stop(0.5);
      engine.pa.wait = engine.r.range(25, 60);
    }
    const now = engine.ctx?.currentTime ?? 0, job = (this.current = {
      line, left: sentences(line),
      at: 0, // seconds since the receiver was lifted; once somebody has answered, seconds of the recording
      clock: now, // when that was last looked at
      answered: false, waiting: false, // has somebody? and: the game is paused
      ready: !engine.ctx, sound: null, // rendered, or given up
      heard: null, // { source, level }: what is in the ear at the moment
    });
    if (engine.ctx) this.#tone(job, now);
    this.#prepare(job)
      .catch(e => console.warn('a call without sound:', id, e?.message ?? e))
      .finally(() => (job.ready = true));
    return {
      id, text: line.text, duration: THROUGH + SPEAK + line.duration + DEAD,
      stop: fade => this.current === job && this.stop(fade),
    };
  }
  /** Put the receiver back, whether or not there is still somebody on the line. */
  hangUp() {
    this.stop();
    if (this.hook) this.engine.play('handset', { up: false, pos: this.hook.pos });
    this.hook = null;
  }
  /** Cut the line, and keep the receiver. */
  stop(fade = 0.05) {
    const job = this.current;
    this.current = null;
    if (job) this.#silence(job, fade);
  }
  /** A new run: whatever was in your hand is back where it was. */
  reset() {
    this.stop(0.2);
    this.hook = null;
  }

  async #prepare(job) {
    const { engine } = this, { ctx, bank } = engine, { line } = job;
    if (!ctx || typeof OfflineAudioContext === 'undefined') return;
    const bytes = await engine.getAsset(line.file);
    const speech = await ctx.decodeAudioData(bytes.slice(0)); // decoding detaches its buffer, and the asset cache wants to keep it
    if (this.current !== job) return;
    const rate = ctx.sampleRate, x = speech.getChannelData(0).slice(Math.round(LEAD * rate)); // now it agrees with the word times
    job.sound = await render(x, {
      rate, length: line.duration, noise: bank.get('line.noise'), click: bank.get('line.click'), recorded: line.voice === 'operator', r: engine.r,
    });
  }

  /** Put something into the ear, from `offset` seconds of it on. */
  #play(job, buffer, when, { offset = 0, loop = false, rise = 0 } = {}) {
    const { engine } = this, [source, near, level, side] = ['BufferSource', 'Gain', 'Gain', 'StereoPanner'].map(type => engine.make(type));
    source.buffer = buffer;
    source.loop = loop;
    side.pan.value = SIDE;
    source.connect(near).connect(level).connect(side).connect(engine.atEar);
    source.onended = () => engine.release([source, near, level, side]);
    source.start(when, offset);
    if (rise) { // from arm's length to the ear
      near.gain.value = 0.06;
      near.gain.setTargetAtTime(1, when + rise * 0.3, rise / 4);
    }
    job.heard = { source, level: new Knob(level.gain, engine.volumes.voice) };
  }
  #tone(job, now, rise = AT_EAR - LIFTED, after = LIFTED) {
    this.#play(job, this.engine.bank.get('line.tone'), now + after, { loop: true, rise });
  }
  #silence(job, fade) {
    const { heard } = job, now = this.engine.ctx?.currentTime;
    job.heard = null;
    if (!heard || now === undefined) return;
    heard.level.jump(0, now, fade);
    heard.source.stop(now + fade * 2);
  }

  /** Every frame, paused or not. */
  update(dt, { paused = false }) {
    const job = this.current, { engine } = this, { ctx } = engine;
    if (!job) return;
    engine.pa.hold(2.5); // the loudspeakers do not talk to somebody who is on the telephone, nor at once when they have rung off
    const now = ctx?.currentTime ?? 0, passed = ctx && (engine.context || ctx.state === 'running') ? now - job.clock : dt; // without a sound the words still keep time
    job.clock = now;
    if (paused !== job.waiting) this.#wait(job, paused, now);
    if (paused) return;
    job.at += passed;
    if (!job.answered) {
      if (job.at < THROUGH || (!job.ready && job.at < PATIENCE)) return;
      this.#silence(job, 0.012);
      job.answered = true;
      job.at = 0;
      if (job.sound) this.#play(job, job.sound, now);
    }
    job.heard?.level.to(engine.volumes.voice, now);
    const { left, line } = job, spoken = job.at - SPEAK;
    while (left.length && spoken >= left[0].from - 0.05) {
      const { text, from, to } = left.shift();
      engine.emit('caption', { text, seconds: Math.max(1.6, to - from + 1), kind: 'phone', id: line.id });
    }
    if (spoken > line.duration + DEAD + 0.05) this.current = null;
  }
  /** Behind the pause menu the building goes on, but whoever is calling waits: what is said only once has to be heard. */
  #wait(job, waiting, now) {
    job.waiting = waiting;
    if (!this.engine.ctx) return;
    if (waiting) return this.#silence(job, 0.06);
    if (!job.answered) return this.#tone(job, now, 0.1, 0);
    job.at = Math.max(0, job.at - 0.4); // and takes up the last word again
    if (job.sound) this.#play(job, job.sound, now, { offset: job.at, rise: 0.1 });
  }
}

// --- headphones ------------------------------------------------------------------------------------------------------
const NINE = 9; // seconds, and then the batteries are flat

/** What is on the tape, by crystal: the room it lies in, from the sounds of that room. And three tapes without a clue, in the
 *  order of LISTEN_NOTHING in world/messages.js. Each plays into a tape: { loop(name, options), hit(name, at, gain, rate) }. */
const TAPES = {
  0: t => t.loop('carousel', { gain: 1.5 }),
  1(t) {
    t.loop('hvac.air', { gain: 0.4, rate: 0.7 });
    for (let at = 0.5, i = 0; at < NINE - 0.5; at += 1 / HEART.far, i++) {
      t.hit('cry.1.lub', at, 0.62, 1.25); // small loudspeakers cannot go as low as a heart
      t.hit('cry.1.dub', at + HEART.dub, 0.5, 1.25);
      if (i % 2) t.hit(`cry.1.glass.${i >> 1 & 3}`, at + 0.04, 1.6);
    }
  },
  /** The tune as the piano in the lounge has it: what is missing is waited for. */
  2(t) {
    const beat = 0.86, low = [[0, note('D', 3)], [6, note('G', 3)]];
    for (const n of TUNE) if (n.beat < 9 && !n.lost) t.key(n.hz, 0.5 + n.beat * beat + (n.beat % 3 ? t.r.range(0, 0.07) : 0), t.r.range(0.75, 1));
    for (const [b, hz] of low) t.key(hz, 0.53 + b * beat, 0.5);
    t.key(NOTES[2], 0.5 + 9.15 * beat, 0.4);
  },
  /** Twice the belt gives a jerk, and thinks better of it. */
  3(t) {
    t.loop('xray', { gain: 1.35 });
    for (const [at, seconds] of [[2.1, 1], [5.6, 1.5]]) t.loop('travelator', { gain: 2.7, at, seconds, rate: 0.3, to: 1.25 });
  },
  4(t) {
    t.loop('rain.roof', { gain: 2.3 });
    t.loop('wind', { gain: 1.2 });
  },
  home: [
    t => t.loop('sink', { gain: 0.7, from: 0 }),
    /** The sea, or an air conditioner. */
    (t) => {
      for (const at of [0, 3.1, 6.4]) t.loop('hvac.air', { gain: 5.6, at, seconds: 4.4, rate: 1.5, to: 1.1, swell: true });
      t.loop('wind', { gain: 2 });
    },
    /** You, a moment ago: somebody comes up, stops, and puts on a pair of headphones. */
    (t) => {
      t.loop('hvac.air', { gain: 0.8 });
      t.loop('hum.field', { gain: 1.5 });
      let at = 0.45;
      for (let i = 0; i < 9; i++, at += 0.53 + i * 0.006) {
        const near = 0.10 + 0.05 * i;
        t.hit(`step.terrazzo.heel.${i % 7}`, at, near, t.r.range(0.96, 1.04));
        t.hit(`step.terrazzo.ball.${(i * 3) % 7}`, at + 0.11, near);
        t.hit(`cloth.${i % 5}`, at, near * 3);
      }
      t.hit('breath.in.1', at + 0.35, 0.7);
      t.hit('touch.soft.1', at + 0.9, 2.4);
      t.hit('touch.hard.1', at + 1.25, 1.6);
      t.hit('breath.out.2', at + 1.5, 0.7);
    },
  ],
};

/** A pair of cheap headphones: two cones the size of a coin in a plastic shell, one of them with a loose wire. */
export class Headphones {
  constructor(engine) {
    this.engine = engine;
    this.worn = null;
  }
  get hush() {
    return this.worn ? -20 : 0;
  }
  /** id: 0..4, the crystal whose room it is, or null; then nothing: 0..2 says which of the other tapes. Returns { stop(fade) }. */
  play({ id = null, nothing = 0, gain = 1 }) {
    this.stop(0.05);
    if (this.engine.pa.current) { // nobody would hear the end of it
      this.engine.pa.stop(0.3);
      this.engine.pa.wait = this.engine.r.range(25, 60);
    }
    const { engine } = this, now = engine.ctx.currentTime + 0.02, set = (this.worn = { sources: [], nodes: [], over: now + NINE, gate: null });
    const make = (type, settings = {}) => {
      const n = engine.make(type);
      for (const k in settings) if (n[k] instanceof AudioParam) n[k].value = settings[k];
        else n[k] = settings[k];
      set.nodes.push(n);
      return n;
    };
    const filter = (type, frequency, Q, gain = 0) => make('BiquadFilter', { type, frequency, Q, gain });
    const into = make('Gain', { channelCount: 1, channelCountMode: 'explicit' }), level = make('Gain', { gain: 0 }), gate = make('Gain');
    const cone = [filter('highpass', 165, 0.9), filter('peaking', 1250, 0.9, 5), filter('peaking', 3300, 1.3, 7), filter('lowpass', 5800, 0.8), filter('lowpass', 8200, 0.6)];
    const strained = make('WaveShaper', { curve: Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 2.2) / 2.2) });
    [into, ...cone, strained, level, gate].reduce((a, b) => (a.connect(b), b));
    for (const [pan, gain, hz] of [[-0.9, 0.8, 7000], [0.9, 0.55, 2300]]) gate.connect(filter('lowpass', hz, 0.6)).connect(make('Gain', { gain })).connect(make('StereoPanner', { pan })).connect(engine.atEar);
    // Pressed on to the ears, and somebody has found the button. At the end it runs down.
    set.gate = new Knob(gate.gain, 1);
    level.gain.setValueAtTime(0, now + 0.18);
    level.gain.linearRampToValueAtTime(gain, now + 0.24);
    level.gain.setValueAtTime(gain, now + NINE - 0.9);
    level.gain.linearRampToValueAtTime(0, now + NINE);

    const source = (name, at, offset, { gain, rate = 1, loop = false }) => {
      const s = engine.make('BufferSource'), g = make('Gain', { gain });
      s.buffer = engine.bank.get(name);
      s.loop = loop;
      s.playbackRate.value = rate;
      s.connect(g).connect(into);
      s.start(now + at, offset);
      set.sources.push(s);
      return [s, g.gain];
    };
    const { r } = engine, tape = {
      r,
      loop(name, { gain = 1, rate = 1, at = 0, from, seconds = NINE - at, to = rate, swell = false }) {
        const [s, g] = source(name, at, from ?? r() * 4, { gain, rate, loop: true }), t = now + at;
        if (to !== rate) {
          s.playbackRate.setValueAtTime(rate, t);
          s.playbackRate.linearRampToValueAtTime(to, t + seconds * 0.5);
          s.playbackRate.linearRampToValueAtTime(rate, t + seconds);
        }
        if (seconds < NINE - at || swell) {
          g.setValueAtTime(0, t);
          g.linearRampToValueAtTime(gain, t + seconds * (swell ? 0.55 : 0.12));
          g.linearRampToValueAtTime(0, t + seconds);
        }
        s.stop(t + seconds + 0.05);
      },
      hit: (name, at, gain = 1, rate = 1) => at < NINE && source(name, at, 0, { gain, rate }),
      key(hz, at, gain) {
        const i = pianoRoot(hz);
        tape.hit(`piano.${i}`, at, gain * 0.7, pianoRate(hz, i) * 2 ** (-14 / 1200));
      },
    };
    (TAPES[id] ?? TAPES.home[nothing % TAPES.home.length])(tape);
    return { stop: fade => this.worn === set && this.stop(fade) };
  }
  stop(fade = 0.1) {
    const set = this.worn;
    this.worn = null;
    if (!set || !this.engine.ctx) return;
    const now = this.engine.ctx.currentTime, end = now + fade * 1.5 + 0.02;
    set.gate.jump(0, now, fade);
    for (const s of set.sources) s.stop(end);
    this.engine.later(end + 0.1, () => this.engine.release(set.nodes.concat(set.sources)));
  }
  update(now) {
    if (this.worn && now > this.worn.over) this.stop(0.02);
  }
}
