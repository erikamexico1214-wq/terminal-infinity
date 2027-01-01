// The field, for the ear. After a night in a building one hears first of all what is not there: no wall gives anything back, and nothing hums.
// Then wind, which comes across the grass in long waves, the same ones one sees; a lark, so high that it is only a place in the sky; a few
// crickets that are cold; a tree, when one is close to it. And once in a long while, from behind, something one would have to be wrong about.
import { TAU, note, mono, stereo, white, pink, filter, shape, ring, strike, puff, osc, table, SINE, add, pan, fade, finish, finishInSlices,
  smooth, clamp, lerp, bump, takes, unsteady } from './dsp.js';
import { throat, wander } from './air.js';
import { sheet } from './gadgets.js';
import { Player } from './players.js';
import { Knob } from './mixer.js';

/** Waking up, seconds from the call: the first breath in, and out; sitting up; standing up. seconds: how long each part takes by itself. */
export const WAKE = { breath: 0.25, out: 1.95, sit: 5.25, rise: 7.85, seconds: { breath: 4, sit: 2.1, rise: 2.2 } };
/** The wind of world/field_light.js, gust(): how hard it blows at a place and a time, 0..1, without the quick trembling of single blades. The
 *  numbers have to be the same there and here, or one hears a wave that one does not see (tools/audio-life.mjs compares them). */
export function gustAt(x, z, t) {
  const k = Math.hypot(.86, -.42), a = (x * .86 - z * .42) / k, b = (x * .42 + z * .86) / k;
  const slow = .5 + .5 * Math.sin(a * .055 - t * .62 + 1.3 * Math.sin(b * .031 + t * .11)), roll = .5 + .5 * Math.sin(a * .19 - t * 1.55 + 1.7 * Math.sin(b * .083 - t * .23));
  return slow * (.6 * slow + .4 * roll);
}
/** The crown of the only tree (field_light.js, TREE), and where the terminal would have to be. */
const CROWN = { x: -5.5, y: 7.5, z: -46 }, BEHIND = { x: 120, y: 2, z: 900 };

/** One syllable of a skylark: a whistle that is thrown from one pitch to another in a few hundredths of a second. */
const LARK = table([[1, 1], [2, .05], [3, .02]]);
function syllable(x, at, seconds, f0, f1, bend, amp) {
  osc(x, LARK, t => lerp(f0, f1, t / seconds) + bend * Math.sin(Math.PI * t / seconds), t => amp * Math.sin(Math.PI * clamp(t / seconds) ** .8) ** 1.1, { at, dur: seconds });
}

export const FIELD_RECIPES = {
  // Air over open land. It has no edge to whistle on: a low, wide, soft push, and a flutter where it gets into one's ears.
  'field.air': function* (r) {
    const T = 13.3, out = stereo(T);
    for (const ch of out) {
      white(ch, r);
      yield;
      filter(ch, 'hp', 60, .6, 'lp', 330, .5, 'lp', 1100, .5, true);
      yield;
      shape(ch, wanderOf(r, 2.5, [1, 2, 3, 5]));
      const ears = filter(white(mono(T), r), 'lp', 85, .7, 'hp', 24, .7, true);
      yield;
      add(ch, shape(ears, wanderOf(r, 9, [3, 5, 8, 13])), 0, 1.1);
      yield;
    }
    return yield* finishInSlices(out, -33, true);
  },
  // Stalks that brush against each other. Close to, a hiss like this is thousands of small separate contacts; one hears that they are separate.
  'field.grass': function* (r) {
    const T = 10.7, x = white(mono(T), r), fine = unsteady(x.length, 160, r);
    yield;
    filter(x, 'hp', 1500, .6, 'peak', 3900, .7, 5, 'lp', 6800, .5, true);
    yield;
    for (let i = 0; i < x.length; i++) x[i] *= .45 + .55 * Math.abs(fine(i));
    yield;
    shape(x, wanderOf(r, 2.5, [2, 3, 7, 11]));
    for (let i = 0; i < 2600; i++) {
      if (i % 300 === 299) yield;
      ring(x, r() * T, r.range(2400, 8200), r.range(.0012, .005), .5 * (1 - r()) ** 2.2, 0, true);
    }
    return yield* finishInSlices(x, -36, true);
  },
  // Some ten thousand leaves on short stems. Every one of them is a small dry clap against its neighbour, and together they nearly make rain.
  'field.leaves': function* (r) {
    const T = 9.1, out = stereo(T);
    for (const ch of out) {
      white(ch, r);
      yield;
      filter(ch, 'hp', 700, .6, 'peak', 2300, .6, 5, 'lp', 5200, .5, true);
      yield;
      shape(ch, wanderOf(r, 4, [2, 5, 9, 14]));
      for (let i = 0; i < ch.length; i++) ch[i] *= .3;
      yield;
    }
    const clap = mono(.02), flock = wanderOf(r, 7, [3, 7, 11, 19]);
    for (let i = 0; i < 5200; i++) {
      if (i % 350 === 349) yield;
      const t = r() * T, f = r.range(1300, 5600);
      clap.fill(0);
      ring(clap, 0, f, r.range(.002, .007), 1, r() * 6);
      ring(clap, 0, f * r.range(1.4, 2.2), r.range(.001, .004), .6, r() * 6);
      pan(out, clap, t, .42 * (1 - r()) ** 1.8 * flock(t, t / T), r.range(-1, 1), true);
    }
    return yield* finishInSlices(out, -33, true);
  },
  // A skylark, a hundred metres up. It sings without a gap for as long as it can stay there: some phrase, several times over, and at once the
  // next. What reaches the ground has lost its edge on the way, and swells and fades with the air in between.
  ...takes('field.lark', 4, function* (r) {
    const T = 5.6, x = mono(T);
    let t = .03, pitch = r.range(3200, 4300);
    while (t < T - .3) {
      const kind = r(), loud = r.range(.55, 1);
      pitch = clamp(pitch * r.range(.8, 1.25), 2300, 5600);
      if (kind < .5) { // a phrase of one to three notes, over and over
        const notes = Array.from({ length: r.int(1, 3) }, () => [r.range(.022, .06), pitch * r.range(.8, 1.25), pitch * r.range(.72, 1.35), r.range(-900, 900), r.range(.006, .02)]);
        for (let i = 0, n = r.int(3, 11); i < n && t < T - .25; i++) for (const [seconds, f0, f1, bend, gap] of notes) {
          syllable(x, t, seconds, f0 * r.range(.99, 1.01), f1, bend, loud);
          t += seconds + gap;
        }
      } else if (kind < .8) { // all kinds of notes
        for (let i = 0, n = r.int(5, 13), f = pitch; i < n && t < T - .2; i++) {
          const to = clamp(f * r.range(.72, 1.38), 2100, 6300), seconds = r.range(.028, .075);
          syllable(x, t, seconds, f, to, r.range(-500, 700), loud * r.range(.6, 1));
          t += seconds + r.range(.004, .022);
          f = clamp(to * r.range(.8, 1.25), 2100, 6300);
        }
      } else if (kind < .92) { // one that is held, or nearly
        const seconds = r.range(.09, .17);
        syllable(x, t, seconds, pitch * .8, pitch * r.range(.76, .86), r.range(-150, 150), loud * .8);
        t += seconds + .02;
      } else { // and a rattle
        const seconds = r.range(.12, .22), rate = r.range(75, 130);
        osc(x, LARK, s => pitch * (1 + .13 * Math.sin(TAU * rate * s)), s => loud * .6 * Math.sin(Math.PI * s / seconds) * (.5 + .5 * Math.sin(TAU * rate * s)), { at: t, dur: seconds });
        t += seconds + .02;
      }
      yield;
    }
    const between = unsteady(x.length, 2.6, r);
    for (let i = 0; i < x.length; i++) x[i] *= 10 ** (.28 * between(i));
    return finish(filter(fade(x, .02, .06), 'lp', 5200, .6, 'hp', 1500, .7), -36);
  }),
  // A cricket, and it is cold: three or four strokes of one wing over the other, and then a rest.
  ...takes('field.cricket', 3, (r, i) => {
    const x = mono(.2), f = [4150, 4480, 4790][i], strokes = [4, 3, 4][i];
    for (let k = 0; k < strokes; k++) osc(x, SINE, t => f * (1.012 - .6 * t), t => (.55 + .15 * k) * smooth(0, .006, t) * (1 - smooth(.008, .021, t)) * (.8 + .2 * Math.sin(TAU * 410 * t)), { at: .004 + k * .036, dur: .021 });
    return finish(fade(x, .001, .02), -46);
  }),
  // Two notes of a chime from a ceiling, over some kilometres of grass. They come by so many ways that they have no beginning.
  'field.chime': function* (r) {
    const T = 7.5, x = mono(T);
    for (const [i, f] of [note('D', 5), note('A', 4)].entries())
      for (let k = 0; k < 9; k++) osc(x, SINE, f * (1 + r.range(-.0016, .0016)), t => r.range(.97, 1) * .2 * .86 ** k * smooth(0, .09, t) * Math.exp(-t * 1.25), { at: .25 + i * .95 + .17 * k * r.range(.7, 1.2), dur: 3.4 });
    yield;
    const between = unsteady(x.length, 1.2, r);
    for (let i = 0; i < x.length; i++) x[i] *= 1 + .6 * between(i);
    return finish(filter(fade(x, .05, 1), 'lp', 700, .6), -40);
  },

  // --- waking up. All of it is one's own.
  // Somebody has been lying there for a long time, and the first thing they notice is that they breathe.
  'wake.breath': function* (r) {
    const x = mono(4), into = yield* throat(r, 1.45, white, [[520, 900, 2.6, 1], [1250, 1700, 3.2, .8], [2400, 2900, 3.6, .4], [4200, 4600, 3, .16]], 0, .8);
    shape(into, (_, u) => smooth(0, .55, u) ** 1.2 * (1 - smooth(.86, 1, u)));
    add(x, into, WAKE.breath, .9);
    const out = yield* throat(r, 1.75, (n, r) => pink(white(n, r)), [[480, 360, 2.2, 1], [1050, 900, 3, .6], [2100, 1900, 3.6, .25]], 0, .7);
    shape(out, (_, u) => smooth(0, .1, u) * (1 - smooth(.12, 1, u)) ** 1.3);
    add(x, out, WAKE.out, 3.6);
    yield;
    yield* straw(x, r, 1.5, .5, t => .14 * Math.sin(Math.PI * t / .5), .8); // one's head turns a little on the grass
    return finish(fade(filter(x, 'hp', 170, .7), .05, .2), -29);
  },
  // Up on one's elbow, and then the hands. Dry stalks of last year under the new grass, and a coat that has been slept in.
  'wake.sit': function* (r) {
    const T = 2.3, x = mono(T);
    yield* straw(x, r, 0, 1.9, t => bump(t, .24, .17) + .9 * bump(t, .86, .2) + .45 * bump(t, 1.36, .1) + .12 * (1 - smooth(1.3, 1.9, t)), 1);
    for (const [at, g] of [[.34, 1], [.93, .7]]) hand(x, r, at, g);
    yield;
    sleeves(x, r, .05, 1.5, 1);
    const effort = yield* throat(r, .55, white, [[620, 860, 3, .9], [1500, 1800, 4, .8], [2700, 2900, 4, .5]], 0);
    shape(effort, (_, u) => smooth(0, .35, u) * (1 - smooth(.7, 1, u)));
    add(x, effort, .12, .12);
    return finish(fade(filter(x, 'hp', 48, .7), .004, .3), -28);
  },
  'wake.rise': function* (r) {
    const T = 2.4, x = mono(T);
    yield* straw(x, r, 0, 1.9, t => .8 * bump(t, .2, .15) + .9 * bump(t, .7, .17) + .55 * bump(t, 1.24, .13) + .1 * (1 - smooth(1.3, 1.9, t)), .9);
    for (const [at, g] of [[.18, .8], [.72, 1.1], [1.22, .9]]) hand(x, r, at, g);
    yield;
    sleeves(x, r, .1, 1.7, 1.1);
    const sigh = yield* throat(r, .95, (n, r) => pink(white(n, r)), [[500, 410, 2.4, 1], [1150, 1000, 3.2, .7], [2300, 2100, 4, .3]], 0);
    shape(sigh, (_, u) => smooth(0, .15, u) * (1 - smooth(.2, 1, u)) ** 1.2);
    add(x, sigh, 1.3, .5);
    return finish(fade(filter(x, 'hp', 48, .7), .004, .3), -28);
  },
};
function wanderOf(r, depth, cycles) {
  const g = wander(r, depth, cycles);
  return (_, u) => g(u);
}
/** Dry grass giving way under somebody: it snaps and rubs as paper does, only that every piece of it is narrow. */
function* straw(out, r, at, seconds, haste, amp) {
  add(out, filter(yield* sheet(r, seconds, haste, [], { from: 1500, to: 8800, rub: .2, hand: 3600, air: 0 }), 'hp', 700, .6), at, amp);
  yield;
}
/** A palm, or a boot, that looks for the ground. */
function hand(out, r, at, amp) {
  strike(out, at, [[58, .09, 1], [97, .06, .7], [160, .04, .35]], .009, .5 * amp, r, .1);
  puff(out, at - .02, .03, .09, .22 * amp, r, ['lp', 500, .7, 'hp', 80, .7]);
  puff(out, at - .03, .03, .07, .16 * amp, r, ['bp', 3600, .5]);
}
function sleeves(out, r, at, seconds, amp) {
  const x = white(mono(seconds), r), fold = unsteady(x.length, 21, r);
  filter(x, 'hp', 420, .7, 'lp', 2400, .6);
  for (let i = 0; i < x.length; i++) x[i] *= (.15 + .85 * Math.abs(fold(i))) * Math.sin(Math.PI * i / x.length) ** .8;
  add(out, x, at, .10 * amp);
}

const AHEAD = 0.25; // seconds scheduled in advance: see players.js
const SIDES = 9; // metres to the left and to the right at which the grass is listened to: far enough for a wave to come to one ear first
/** What goes on out there, and when. */
export class FieldPlayer extends Player {
  constructor(engine, into, loop) {
    super(engine, into);
    const now = engine.ctx.currentTime, { r } = this;
    this.home = loop;
    this.nodes = [];
    const make = (type, settings = {}) => {
      const n = engine.make(type);
      for (const k in settings) if (n[k] instanceof AudioParam) n[k].value = settings[k];
        else n[k] = settings[k];
      this.nodes.push(n);
      return n;
    };
    // One wakes up, and one's ears do so last of all.
    const waking = make('BiquadFilter', { type: 'lowpass', frequency: 260, Q: 0.5 });
    waking.frequency.setValueAtTime(260, now);
    waking.frequency.setTargetAtTime(18000, now + 1.2, 1.7);
    waking.connect(into);
    const voice = (name, pan = null) => { // a loop with a level and a brightness that follow the wind
      const tone = make('BiquadFilter', { type: 'lowpass', frequency: 6000, Q: 0.5 }), side = pan === null ? null : make('StereoPanner', { pan });
      if (side) tone.connect(side).connect(waking);
      else tone.connect(waking);
      const part = this.loop(name, 0, tone);
      return { level: new Knob(part.gain, 0), cut: new Knob(tone.frequency, 6000) };
    };
    this.air = voice('field.air');
    this.grass = [voice('field.grass', -0.8), voice('field.grass', 0.8)];
    this.leaves = voice('field.leaves');
    // Under it one stands in the middle of its sound; from further off it is a tree over there.
    this.crown = engine.panner(CROWN);
    this.nodes.push(this.crown);
    this.crown.connect(waking);
    this.far = { tone: make('BiquadFilter', { type: 'lowpass', frequency: 3000, Q: 0.5 }) };
    this.far.tone.channelCount = 1;
    this.far.tone.channelCountMode = 'explicit';
    this.far.tone.connect(this.crown);
    this.far.level = new Knob(this.loop('field.leaves', 0, this.far.tone).gain, 0);
    // The lark goes round in the sky, slowly.
    this.sky = engine.panner(engine.ear);
    this.nodes.push(this.sky);
    this.sky.connect(waking);
    this.lark = now + 2.6;
    this.until = this.lark + r.range(26, 40);
    this.song = -1;
    this.crickets = [0, 1, 2].map(i => {
      const pan = engine.panner(engine.ear), level = make('Gain');
      this.nodes.push(pan);
      level.connect(pan).connect(waking);
      return { i, pan, into: level, level: new Knob(level.gain, 0), pos: null, next: now + r.range(1.5, 6), rest: 0, pace: [0.82, 0.97, 0.71][i] };
    });
    this.terminal = engine.panner(BEHIND);
    this.nodes.push(this.terminal);
    this.terminal.connect(waking);
    this.chime = now + r.range(25, 33);
    this.wind = 0;
  }

  tick(now) {
    const { engine, home, r } = this, { ear, ahead, time } = engine, turn = Math.hypot(ahead.x, ahead.z) || 1, rx = -ahead.z / turn * SIDES, rz = ahead.x / turn * SIDES;
    const here = gustAt(ear.x, ear.z, time), near = clamp(home.tree);
    this.wind = here;
    this.air.level.to(0.28 + 0.85 * here, now, 0.25);
    this.air.cut.to(500 + 1500 * here, now, 0.25);
    for (const [i, blade] of this.grass.entries()) { // somebody who sits in it has it round their ears
      const g = gustAt(ear.x + (i ? rx : -rx), ear.z + (i ? rz : -rz), time), low = lerp(1.35, 1, clamp(ear.y / 1.5));
      blade.level.to(low * (0.10 + 0.95 * g ** 1.25), now, 0.16);
      blade.cut.to(1900 + 5600 * g, now, 0.16);
    }
    const gust = gustAt(CROWN.x, CROWN.z, time), rustle = 0.16 + gust ** 1.1;
    this.leaves.level.to(near ** 2 * 1.3 * rustle, now, 0.2);
    this.leaves.cut.to(1800 + 7000 * gust, now, 0.2);
    this.far.level.to((1 - near * 0.7) * rustle * 0.5 * clamp(9 / (engine.distance(CROWN) + 1), 0.05, 1), now, 0.2);
    this.#lark(now);
    for (const c of this.crickets) this.#cricket(now, c);
    if (now < this.chime) return;
    if (here > 0.16 && now < this.chime + 9) return; // it waits for the wind to drop
    this.hit('field.chime', now + 0.05, 0.12 * r.range(0.8, 1.1), 1, 0, this.terminal);
    this.chime = now + r.range(55, 110);
  }
  #lark(now) {
    const { engine, r } = this, { ear } = engine, a = now * 0.05;
    engine.place(this.sky, { x: ear.x + 30 * Math.cos(a) + 18, y: ear.y + 95, z: ear.z - 40 + 30 * Math.sin(a * 1.3) });
    while (this.lark < now + AHEAD) {
      if (this.lark > this.until) { // it stops. One notices it a moment later
        this.lark += r.range(7, 17);
        this.until = this.lark + r.range(17, 46);
        continue;
      }
      let i = r.int(0, 3);
      if (i === this.song) i = (i + 1) % 4;
      this.song = i;
      const rate = r.range(0.96, 1.05);
      this.hit(`field.lark.${i}`, this.lark, r.range(0.75, 1), rate, 0, this.sky);
      this.lark += 5.5 / rate;
    }
  }
  /** It sits somewhere in the grass and stays there. When one comes too close it is quiet, and then it was always somewhere else. */
  #cricket(now, c) {
    const { engine, r } = this, { ear } = engine, d = c.pos ? Math.hypot(c.pos.x - ear.x, c.pos.z - ear.z) : 99;
    if (d > 30) {
      const a = r() * TAU, metres = r.range(8, 24);
      c.pos = { x: ear.x + Math.cos(a) * metres, y: 0.1, z: ear.z + Math.sin(a) * metres };
      engine.place(c.pan, c.pos);
    }
    if (d < 3.5) c.next = Math.max(c.next, now + 5);
    c.level.to(clamp(5 / Math.max(d, 1), 0.1, 1.2), now, 0.2);
    while (c.next < now + AHEAD) {
      this.hit(`field.cricket.${c.i}`, c.next, r.range(0.75, 1), r.range(0.995, 1.005), 0, c.into);
      c.next += c.pace * r.range(0.96, 1.05);
      if (--c.rest < 0 && r() < 0.09) {
        c.next += r.range(3, 11);
        c.rest = 6;
      }
    }
  }
  stop(at) {
    if (this.gone) return;
    super.stop(at);
    this.engine.later(at + 0.3, () => this.engine.release(this.nodes));
  }
}
