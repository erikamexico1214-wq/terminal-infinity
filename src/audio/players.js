// Sounds that have to be performed rather than looped: they decide, a quarter of a second ahead, what happens next.
// A player is given a node to play into, schedules on the audio clock from tick(), and is told when it is no longer wanted.
import { gainOf, lerp, note, smooth } from './dsp.js';
import { HEART, NOTES, TENSION, pianoRate, pianoRoot } from './crystals.js';
import { TUNE, TUNE_BEATS } from './things.js';
import { Spot } from './mixer.js';

const AHEAD = 0.25; // seconds scheduled in advance; a frame may be late by this much without anything being heard
const cents = c => 2 ** (c / 1200);

export class Player {
  constructor(engine, into) {
    this.engine = engine;
    this.into = into;
    this.r = engine.r;
    this.parts = new Set(); // { source, level, gain }: everything that runs until it is told to stop
    this.gone = false;
  }
  /** One sound at a time on the audio clock. If the picture was stuck for so long that the time has passed, it was missed:
   *  otherwise everything that was missed would come at once. */
  hit(name, when, gain = 1, rate = 1, lp = 0, into = this.into) {
    const { engine } = this, missed = when < engine.ctx.currentTime - 0.1;
    return this.gone || missed ? null : engine.fire(name, into, { when, gain, rate, lp });
  }
  #part(source, gain, into) {
    const level = this.engine.make('Gain'), part = { source, level, gain: level.gain };
    level.gain.value = gain;
    source.connect(level).connect(into);
    this.parts.add(part);
    return part;
  }
  /** began: when it would have started, had it not been picked up somewhere in the middle. */
  loop(name, gain = 1, into = this.into) {
    const { engine } = this, source = engine.make('BufferSource'), buffer = engine.bank.get(name);
    const now = engine.ctx.currentTime, offset = this.r() * buffer.duration;
    source.buffer = buffer;
    source.loop = true;
    source.start(now, offset);
    return Object.assign(this.#part(source, gain, into), { began: now - offset });
  }
  tone(hz, gain = 1, into = this.into) {
    const source = this.engine.make('Oscillator');
    source.frequency.value = hz;
    source.start();
    return this.#part(source, gain, into);
  }
  end(part, at) {
    this.parts.delete(part);
    part.source.stop(at);
    this.engine.later(at + 0.05, () => this.engine.release([part.source, part.level]));
  }
  tick() {}
  stop(at) {
    if (this.gone) return;
    this.gone = true;
    for (const part of this.parts) this.end(part, at);
  }
}

/** One crystal. Its own voice, and around it a cluster of partials that are not quite in tune: far away they wander, closer
 *  they draw together, at arm's length they are a hair apart and trembling. Taking the crystal lets them meet. */
export class CrystalPlayer extends Player {
  constructor(engine, into, id) {
    super(engine, into);
    const now = engine.ctx.currentTime, f = TENSION[id];
    this.id = id;
    this.next = now + 0.1; // the next beat, note or swell
    this.other = now + 1.1; // the next drip
    this.beat = this.beatBefore = undefined; // the last two beats that have been scheduled; the last may still lie ahead
    this.strength = -1;
    this.voice = id === 0 || id === 2 || id === 3 ? this.loop(`cry.${id}`) : null;
    this.strain = engine.make('Gain');
    this.strain.gain.value = 0;
    this.strain.connect(into);
    // [Hz, side, level]: two pairs that close in on the note and its octave, and one a semitone above that only trembles.
    const semitone = f * 16 / 15;
    const cluster = [[f, 1, 0.5], [f, -1, 0.5], [f * 2, 0.7, 0.26], [f * 2, -0.7, 0.22], [semitone, 0, 0], [semitone, 0, 0]];
    this.partials = cluster.map(([hz, side, level], i) => {
      const { source, gain } = this.tone(hz, level, this.strain);
      return { pitch: source.frequency, gain, hz, side, drift: side ? 0 : i === 4 ? 0.5 : -0.5 };
    });
  }
  stop(at) {
    super.stop(at);
    this.engine.later(at + 0.1, () => this.engine.release([this.strain]));
  }

  tick(now, strength) {
    if (Math.abs(strength - this.strength) > 0.012) this.#tighten(now, (this.strength = strength));
    if (this.id === 1) while (this.next < now + AHEAD) this.#heartbeat(strength);
    if (this.id === 2 && !this.engine.playing('piano') && this.next < now + AHEAD) this.#strayNote();
    if (this.id === 4) this.#backwards(now, strength);
  }

  #tighten(now, s) {
    const apart = lerp(36, 3.5, s ** 0.8), tremble = lerp(2.2, 8.5, s); // cents; Hz
    this.strain.gain.setTargetAtTime(gainOf(-41 + 12 * s ** 1.4) * smooth(0, 0.12, s), now, 0.2);
    for (const p of this.partials) {
      p.pitch.setTargetAtTime(p.side ? p.hz * cents(p.side * apart) : p.hz + p.drift * tremble, now, 0.25);
      if (!p.side) p.gain.setTargetAtTime(0.5 * s * s, now, 0.25);
    }
  }
  /** The heart quickens as you come closer, and the perfume bottles answer it. */
  #heartbeat(s) {
    const { r } = this, force = 0.72 * r.range(0.92, 1.06);
    this.hit('cry.1.lub', this.next, force);
    this.hit('cry.1.dub', this.next + HEART.dub, force * 0.8);
    for (const at of [0.03, HEART.dub + 0.035]) {
      if (r() > 0.35 + 0.5 * s) continue;
      this.hit(`cry.1.glass.${r.int(0, 4)}`, this.next + at + r() * 0.02, r.range(0.4, 1) * (0.4 + s), r.pick([1, 1, 1.5, 0.75]));
    }
    this.beatBefore = this.beat;
    this.beat = this.next;
    this.next += r.range(0.97, 1) / lerp(HEART.far, HEART.near, s);
  }
  /** Where the piano itself is out of earshot, single notes of it still get through. */
  #strayNote() {
    const { r } = this, hz = r.pick([NOTES[2], note('D', 4), note('E', 4), note('A', 4), note('B', 4)]), i = pianoRoot(hz);
    this.hit(`piano.${i}`, this.next, r.range(0.25, 0.6), pianoRate(hz, i) * cents(r.range(-24, 9)), 2600);
    this.next += r.range(2.4, 6.5);
  }
  /** Bells that gather themselves out of the air and stop at the blow; drops that fall upwards. */
  #backwards(now, s) {
    const { r } = this;
    while (this.next < now + AHEAD) {
      const i = r.int(0, 2), rate = r.pick([1, 1, 1, 0.5, 1.5]);
      this.hit(`cry.4.${i}`, this.next, r.range(0.6, 1) * (rate > 1 ? 0.5 : 1), rate);
      this.next += [4.6, 3.8, 5.2][i] / rate * r.range(0.62, 0.95);
    }
    while (this.other < now + AHEAD) {
      this.hit(`cry.4.drip.${r.int(0, 3)}`, this.other, r.range(0.3, 1), r.range(0.7, 1.5));
      this.other -= Math.log(1 - r()) / lerp(1.2, 5, s);
    }
  }

  /** Seconds since the heart last struck; null before it has. */
  sinceBeat(now) {
    const at = now < this.beat ? this.beatBefore : this.beat;
    return at === undefined ? null : now - at;
  }
}

/** The Machine: a transformer that never stops, a compressor that does, and a tune with teeth missing. While you carry
 *  something that belongs to it, the tune comes more often and from much further away: that is the way back. */
export class MachinePlayer extends Player {
  constructor(engine, into, loop) {
    super(engine, into);
    const now = engine.ctx.currentTime;
    this.loop('machine.hum');
    this.given = engine.given; // a new run has a new set
    this.pads = new Map(); // one note for every crystal in it
    this.motor = null;
    this.motorAt = now + this.r.range(3, 9);
    this.home = loop;
    this.speaker = new Spot(engine, engine.groups.tone, { pos: loop.pos ?? engine.ear, ref: 1.8, wet: 0.5, hrtf: true });
    this.at = 0;
    this.bar = now + this.r.range(1, 3);
  }
  tick(now) {
    const { engine, speaker, home } = this;
    if (now > this.motorAt) this.#motor(now);
    if (this.given !== engine.given) this.#forget(now);
    if (this.pads.size < engine.given.size) this.#remember(now);
    if (home.pos) speaker.move(home.pos);
    speaker.level.to(home.gain, now, 0.1);
    speaker.aim(now, 0.08, engine.carrying ? 0.2 : 0);
    if (!engine.surged) this.#tune(now);
  }
  #remember(now) {
    for (const id of this.given) {
      if (this.pads.has(id)) continue;
      const pad = this.loop(`pad.${id}`, 0);
      pad.gain.setTargetAtTime(1, now + 2.5, 2.2);
      this.pads.set(id, pad);
    }
  }
  #forget(now) {
    for (const pad of this.pads.values()) {
      pad.gain.cancelScheduledValues(now);
      pad.gain.setTargetAtTime(0, now, 0.1);
      this.end(pad, now + 0.6);
    }
    this.pads.clear();
    this.given = this.engine.given;
  }
  #motor(now) {
    const { r } = this;
    if (!this.motor) {
      this.hit('machine.start', now + 0.02);
      this.motor = this.loop('machine.run', 0);
      this.motor.gain.setValueAtTime(0, now + 0.75);
      this.motor.gain.linearRampToValueAtTime(1, now + 1.55);
      this.motorAt = now + r.range(14, 24);
      return;
    }
    this.motor.gain.cancelScheduledValues(now);
    this.motor.gain.setTargetAtTime(0, now + 0.03, 0.02);
    this.end(this.motor, now + 0.4);
    this.motor = null;
    this.hit('machine.stop', now + 0.02);
    this.motorAt = now + r.range(16, 34);
  }
  #tune(now) {
    const { r } = this, beat = 60 / 63;
    while (this.bar + TUNE[this.at].beat * beat < now + AHEAD) {
      const n = TUNE[this.at], sag = cents(-14 + 10 * Math.sin(this.bar + n.beat * 0.37)); // a tape or a motor somewhere, not quite up to speed
      const when = this.bar + n.beat * beat + r.range(-0.012, 0.012);
      if (!n.lost && r() > 0.05) this.hit('box', when, r.range(0.7, 1), n.hz / 600 * sag, 0, this.speaker.into);
      if (++this.at < TUNE.length) continue;
      this.at = 0;
      this.bar += TUNE_BEATS * beat + (this.engine.carrying ? r.range(2, 6) : r.range(9, 26));
    }
  }
  stop(at) {
    if (this.gone) return;
    super.stop(at);
    this.speaker.level.jump(0, this.engine.ctx.currentTime, 0.2);
    this.engine.later(at + 2, () => this.speaker.free()); // its last notes are one-shots of up to two seconds
  }
}

/** The piano in the lounge. It plays the same tune, but it is remembering it: slowly, one hand, some of it wrong. */
export class PianoPlayer extends Player {
  constructor(engine, into) {
    super(engine, into);
    this.next = engine.ctx.currentTime + 0.8;
    this.at = 0;
  }
  tick(now) {
    while (this.next < now + AHEAD) this.#play();
  }
  #key(hz, gain, delay = 0) {
    const i = pianoRoot(hz); // every key is out of tune by its own fixed amount
    this.hit(`piano.${i}`, this.next + delay, gain, pianoRate(hz, i) * cents(-19 + 13 * Math.sin(hz * 1.7)), 3600);
  }
  #play() {
    const { r } = this, n = TUNE[this.at], wrong = r() < 0.07, silent = r() < 0.16 || (n.lost && r() < 0.7);
    if (!silent) this.#key(wrong ? n.hz * 16 / 15 : n.hz, r.range(0.45, 0.95));
    if (n.beat % 6 === 0 && r() < 0.55) this.#key(r.pick([note('D', 3), note('A', 2), note('G', 3)]), r.range(0.3, 0.5), r.range(0, 0.06));
    const gap = ((TUNE[this.at + 1]?.beat ?? TUNE_BEATS) - n.beat) * r.range(0.98, 1.3);
    this.at = (this.at + 1) % TUNE.length;
    this.next += gap + (this.at === 0 ? r.range(3, 7) : r() < 0.12 ? r.range(1, 2.6) : 0);
  }
}

/** Morning. The rain is nearly over; things drip; somebody's garden has a blackbird in it; the clock moves. */
export class HomePlayer extends Player {
  constructor(engine, into) {
    super(engine, into);
    const now = (this.began = engine.ctx.currentTime), rain = this.loop('home.rain');
    this.loop('home.fridge');
    this.loop('home.clock');
    rain.gain.setValueAtTime(1, now);
    rain.gain.setTargetAtTime(0.16, now + 6, 14);
    this.drip = now + 2;
    this.bird = now + 7;
  }
  tick(now) {
    const { r } = this;
    while (this.drip < now + AHEAD) {
      this.hit(`home.drip.${r.int(0, 3)}`, this.drip, r.range(0.3, 1), r.range(0.8, 1.25));
      this.drip += r() < 0.3 ? r.range(0.15, 0.5) : r.range(0.7, 2.8);
    }
    while (this.bird < now + AHEAD) {
      const awake = smooth(5, 25, now - this.began);
      this.hit(`home.bird.${r.int(0, 4)}`, this.bird, r.range(0.35, 1) * (0.4 + 0.6 * awake), r.range(0.94, 1.06), 5200);
      this.bird += lerp(6, 2.6, awake) * r.range(0.7, 1.6);
    }
  }
}
