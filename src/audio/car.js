// The car. A small four-cylinder engine with a carburettor, built from what makes the noise in a real one: gas that leaves four exhaust ports one
// after the other, never quite alike, and goes down a long pipe; air that is gulped through a box of sheet steel; valves, a starter, a body that
// booms. Four speeds of it are baked, each with the foot down and with the foot off. They are turned by one and the same shaft (a single number on
// the audio clock), so between two of them the strokes fall together and nobody hears the seam.
//
// From inside, everything goes through the cabin (a very small room, made of its resonances) and the hall is only heard through the glass; from
// outside there is no cabin and the hall answers. The rest hangs on the speed: tyres on whatever the floor is made of, its joints, the wind.
import { SR, TAU, mono, stereo, white, pink, filter, bodyInSlices, sweep, shape, ring, strike, puff, add, fade, finish, finishInSlices, table, osc,
  warm, smooth, clamp, lerp, takes, unsteady, retuned, gainOf } from './dsp.js';
import { wander } from './air.js';
import { steel } from './things.js';
import { Player } from './players.js';
import { Knob } from './mixer.js';

/** Engine speed per metre a second in each of the three gears: 12.5 m/s are 4300 rpm in the last. Anything else between 800 and 5300 sounds right too. */
export const GEARS = [894, 533, 344];
export const IDLE = 850;
/** Seconds from play('carStart'): three turns of the starter, a cough, and at `catch` it runs by itself. */
export const START = { turn: 0.07, cough: 0.74, catch: 0.98, over: 2.4 };
/** What the needle shows t seconds after the key is turned; the loop may be given the same number. */
export const startRpm = t => (t < START.turn ? 0 : t < START.catch ? 235 + 45 * Math.sin((t - START.turn) * TAU * 7.4)
  : IDLE + 1150 * smooth(0, 0.3, t - START.catch) * Math.exp(-Math.max(0, t - START.catch - 0.3) * 3.2));

const BANDS = [[950, 26], [1750, 40], [3000, 64], [4800, 92]]; // rpm, and how many cycles (two turns each) before it repeats
const length = ([rpm, cycles]) => Math.round(cycles * 120 / rpm * 24000);
const TURNS = BANDS.map(band => band[1] * 120 * 24000 / length(band)); // what each of them turns at to the last digit
const AHEAD = 0.25, WHEELBASE = 2.24;
/** What the floor does to a tyre. joint: metres between two of them; clack: how much one feels them; squeal: how well it grips. */
const FLOORS = {
  terrazzo: { hard: 1, soft: 0.1, joint: 6, clack: 0.75, squeal: 1 },
  carpet: { hard: 0, soft: 1, joint: 12, clack: 0.16, squeal: 0.08 },
  rubber: { hard: 0.35, soft: 0.6, joint: 4, clack: 0.35, squeal: 0.45 },
  metal: { hard: 1.2, soft: 0.2, joint: 3, clack: 1.1, squeal: 0.5 },
};

// --- recipes -----------------------------------------------------------------------------------------------------------
const UNEVEN = [1, 0.76, 1.12, 0.86], LATE = [0, 0.009, -0.006, 0.012]; // no two cylinders of a car that has stood here since 1983 are alike
/** One band. load 1: the foot is down. load 0: it is off, the strokes are weak, some of them miss, and what has not burnt burns in the pipe. */
function* motor(r, band, load) {
  const [rpm, cycles] = band, n = length(band), cycle = n / SR / cycles, k = clamp((rpm - 900) / 3900);
  const blow = new Float32Array(n), gulp = new Float32Array(n), metal = new Float32Array(n), tall = lerp(0.0042, 0.0017, k), rise = tall * 0.28;
  const pulse = (out, at, amp, a, d) => { // a valve opens: pressure comes at once and goes in a few thousandths of a second
    const count = Math.ceil(d * 7 * SR);
    let j = Math.round(at * SR) % n;
    if (j < 0) j += n;
    for (let i = 0; i < count; i++) {
      const t = i / SR;
      out[j] += amp * (1 - Math.exp(-t / a)) * Math.exp(-t / d);
      if (++j >= n) j = 0;
    }
  };
  const tappets = Array.from({ length: 8 }, (_, i) => [(i + 0.5) / 8 + r.range(-0.02, 0.02), r.range(0.3, 1), r.range(2100, 3600)]);
  for (let c = 0; c < cycles; c++) {
    const breath = 1 + (load ? 0.05 : 0.16) * (r() * 2 - 1); // no two strokes either
    for (let j = 0; j < 4; j++) {
      const at = (c + 0.1 + j / 4 + LATE[j] * lerp(1, 0.4, k) + (r() * 2 - 1) * lerp(0.004, 0.0015, k)) * cycle;
      let amp = UNEVEN[j] * breath * (1 + (load ? 0.05 : 0.2) * (r() * 2 - 1));
      if (!load) amp *= r() < 0.1 ? 0.3 : r() < 0.09 ? 1.55 : 1;
      pulse(blow, at, amp, rise, tall);
      pulse(gulp, at + cycle * (j & 1 ? 0.14 : 0.1), (j & 1 ? 0.62 : 1) * UNEVEN[(j + 2) & 3] * (0.85 + 0.3 * r()), 0.0005, tall * 0.9);
      const hit = (load ? 1 : 0.5) * amp;
      ring(metal, at, 640 * r.range(0.97, 1.03), 0.014, 0.07 * hit, 0, true);
      ring(metal, at, 1180 * r.range(0.96, 1.04), 0.009, 0.075 * hit, 0, true);
      ring(metal, at, 1930 * r.range(0.95, 1.05), 0.006, 0.055 * hit, 0, true);
    }
    for (const [phase, amp, f] of tappets) ring(metal, (c + phase) * cycle, f, 0.004, 0.022 * amp * r.range(0.7, 1.2), 0, true);
    if (c % 16 === 15) yield;
  }
  // A long pipe with a pot at each end: a warm mouth that says "o", and the less the faster it goes.
  const x = yield* bodyInSlices(blow, [[52, 1.6, 1.1], [98, 2, 0.85], [166, 2.5, 0.52], [262, 3.2, 0.62], [405, 3.4, 0.3], [640, 3, 0.14], [980, 2.5, 0.06]], true);
  add(x, blow, 0, 0.16);
  yield;
  if (load) { // what one hears of the throttle is the box that the air is drawn through
    const box = yield* bodyInSlices(gulp, [[142, 3, 0.2], [213, 4, 1.0], [318, 4.5, 1.0], [447, 4.5, 0.7], [655, 4, 0.35]], true);
    add(x, box, 0, 0.62);
    const air = white(new Float32Array(n), r);
    filter(air, 'bp', 520, 0.6, 'lp', 1500, 0.6, true);
    for (let i = 0; i < n; i++) air[i] *= Math.min(1.5, gulp[i]);
    add(x, air, 0, 0.5);
    yield;
  } else { // and off it, gas that crackles in the pot
    const crackle = white(new Float32Array(n), r), grip = wander(r, 12, [5, 7, 11, 17, 23]);
    filter(crackle, 'bp', 240, 0.8, 'lp', 700, 0.6, true);
    for (let i = 0; i < n; i++) crackle[i] *= blow[i] * clamp(grip(i / n) - 0.6, 0, 1.4);
    add(x, crackle, 0, 1.1);
    yield;
  }
  add(x, metal, 0, lerp(0.9, 0.55, k));
  filter(x, 'hp', 26, 0.7, 'lp', lerp(3800, 5200, k), 0.6, true);
  yield;
  let top = 0;
  for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(x[i]));
  for (let i = 0; i < n; i++) x[i] = Math.tanh(1.3 * x[i] / top);
  return yield* finishInSlices(x, -20, true);
}
/** wander() wants to know how much of the round has gone, and shape() says the seconds first. */
const overRound = fn => (_, u) => fn(u);
/** Dull plates, a bumper of rubber, things in the door pocket. */
const SHELL = [[58, .16, 1], [83, .15, .9], [127, .11, .8], [196, .09, .6], [311, .07, .4], [487, .05, .25], [820, .03, .12]];
/** The raffle tag: stiff card on a ring with one key, against the steering column. */
function tag(x, at, amp, r) {
  for (let i = 0, t = at, a = amp; i < 4; i++, t += r.range(.016, .05), a *= r.range(.4, .75)) {
    strike(x, t, [[2750, .035, 1], [4380, .025, .7], [6900, .014, .4]], .0001, a * .35, r, .05);
    strike(x, t + .003, [[640, .012, 1], [1350, .008, .8]], .0004, a * .8, r, .08);
  }
}

export const CAR_RECIPES = {
  ...Object.fromEntries(BANDS.flatMap((band, i) => [[`car.on.${i}`, r => motor(r, band, 1)], [`car.off.${i}`, r => motor(r, band, 0)]])),
  /** What the cabin makes of any sound in it: the sound itself, dull; a dozen panes and panels at arm's length; and a handful of notes at which a
   *  steel box of two and a half cubic metres booms. */
  'car.cabin': r => {
    const out = stereo(.15);
    for (const [c, x] of out.entries()) {
      x[0] = .72;
      for (let i = 0; i < 16; i++) x[Math.round((.0009 + .0075 * r()) * SR)] += .20 * (r() < .4 ? -1 : 1) * r.range(.4, 1) * .9 ** i;
      filter(x, 'lp', 4600, .55);
      for (const [f, t60, g] of [[61, .13, .30], [93, .15, .50], [128, .12, .32], [171, .10, .40], [236, .08, .30], [318, .06, .24], [447, .045, .2]])
        ring(x, .0004 * c, f * (c ? 1.012 : 1), t60, g * 13.8 / (t60 * SR), c * .5);
      fade(x, 0, .03);
    }
    return out;
  },
  // --- rolling
  /** Terrazzo: the tread sings one note, the air in the tyre another, and the shell carries both. At rate 1 it is 8.5 m/s. */
  'car.roll.hard': function* (r) {
    const T = 5.2, x = white(mono(T), r), turn = T * 5; // five turns of a wheel a second
    pink(x, true);
    yield;
    const hum = yield* bodyInSlices(x, [[74, 1.6, 1.2], [132, 2.4, .9], [214, 9, 1.3], [305, 14, 1.5], [610, 16, .5], [1150, 1.2, .16]], true);
    yield;
    const tread = table([[60, .6], [61, .35, 1], [59, .3, 2], [120, .18], [1, .0]]);
    osc(hum, tread, turn / T, .16);
    const round = wander(r, 3, [Math.round(turn), Math.round(turn) * 2, 7, 11]);
    shape(hum, (_, u) => .7 + .3 * round(u));
    yield;
    return yield* finishInSlices(hum, -24, true);
  },
  /** Carpet: only the weight of the car. */
  'car.roll.soft': function* (r) {
    const T = 4.7, x = white(mono(T), r);
    pink(x, true);
    yield;
    filter(x, 'hp', 38, .7, 'lp', 210, .6, 'lp', 520, .5, true);
    shape(x, overRound(wander(r, 4, [9, 13, 17, 23])));
    yield;
    return yield* finishInSlices(x, -27, true);
  },
  /** Rubber on a polished floor, as in a car park: grips, lets go, grips, a few hundred times a second. */
  'car.squeal': function* (r) {
    const T = 3.4, out = mono(T), wave = table([[1, 1], [2, .42, 1], [3, .24, 2], [4, .1], [5, .06, 1]]);
    for (const [f, a] of [[610, 1], [742, .7], [905, .35]]) {
      const cycles = Math.round(f * T), loud = wander(r, 8, [3, 5, 7, 11]), slides = [2, 3, 5, 8].map(k => [k * TAU, r() * TAU, .011 * f * T / (k * TAU)]);
      for (let i = 0; i < out.length; i++) { // the pitch slides, and after every round it is where it was
        const u = i / out.length, phase = (cycles * u + slides.reduce((sum, [w, p, depth]) => sum + depth * Math.sin(w * u + p), 0) + 99) % 1 * 2048, k = phase | 0;
        out[i] += a * loud(u) ** 2 * lerp(wave[k], wave[k + 1], phase - k);
        if (i % 12000 === 11999) yield;
      }
      yield;
    }
    const rub = white(mono(T), r);
    filter(rub, 'bp', 900, .8, 'lp', 2200, .6, true);
    add(out, rub, 0, .5);
    filter(out, 'lp', 1900, .6, 'hp', 260, .6, true);
    yield;
    return yield* finishInSlices(out, -24, true);
  },
  ...takes('car.chirp', 3, r => {
    const x = mono(.16), f = r.range(780, 1060), wave = table([[1, 1], [2, .3, 1], [3, .12]]);
    osc(x, wave, t => f * (1 + .10 * Math.sin(t * 31)), t => Math.sin(Math.PI * clamp(t / .13)) ** 1.4 * .5);
    return finish(filter(fade(x, .004, .02), 'lp', 2400, .6), -31);
  }),
  /** Air: past the door seals outside, and out of the heater inside. */
  'car.air': function* (r) {
    const x = white(mono(4.1), r);
    pink(x, true);
    yield;
    shape(filter(x, 'hp', 130, .6, true), overRound(wander(r, 4, [3, 5, 7, 11])));
    return yield* finishInSlices(x, -25, true);
  },
  /** One axle over the strip of brass between two slabs. */
  ...takes('car.joint', 4, r => {
    const x = mono(.4);
    strike(x, .002, [[49, .13, 1], [77, .12, .8], [118, .09, .5], [205, .06, .3]], .006, 1, r, .05);
    strike(x, .004, [[420, .03, 1], [760, .02, .6]], .0016, .09, r, .08);
    return finish(filter(fade(x, .001, .1), 'lp', 1100, .6), -27);
  }),
  /** Trim that was pressed in the year nobody ordered enough clips. */
  ...takes('car.rattle', 4, r => {
    const x = mono(.35);
    for (let i = 0, t = .002, a = 1; i < 6; i++, t += r.range(.011, .03), a *= r.range(.5, .9)) strike(x, t, [[510, .022, .9], [930, .016, 1], [1720, .010, .6]], .0004, a * .5, r, .12);
    return finish(filter(fade(x, .001, .08), 'lp', 3000, .6), -35);
  }),
  ...takes('car.tag', 3, r => {
    const x = mono(.45);
    tag(x, .002, 1, r);
    return finish(filter(fade(x, .0006, .1), 'lp', 7000, .6), -37);
  }),
  /** Something burns in the exhaust that should have burnt in the engine. */
  ...takes('car.pop', 4, r => {
    const x = mono(.28);
    puff(x, .001, .0012, .035, 1, r, ['bp', 210, .7]);
    strike(x, .001, [[88, .08, 1], [143, .07, .8], [262, .05, .5]], .003, 1.1, r, .08);
    return finish(filter(fade(x, .001, .06), 'lp', 900, .6), -25);
  }),

  // --- once
  'car.door.open': r => {
    const x = mono(1.1), hinge = white(mono(.55), r), grip = unsteady(hinge.length, 34, r);
    strike(x, .004, [[1480, .03, 1], [2650, .02, .7], [620, .04, .8]], .0003, .5, r, .05); // the handle
    strike(x, .055, steel(r, .6), .0006, .55, r, .05); // the latch lets go, and the seal with it
    strike(x, .058, retuned(SHELL, 1.5), .003, .5, r, .04);
    sweep(hinge, t => lerp(300, 460, t / .55), 5);
    for (let i = 0; i < hinge.length; i++) hinge[i] *= clamp(grip(i) + .2) * Math.sin(Math.PI * i / hinge.length);
    add(x, hinge, .14, .5);
    strike(x, .68, [[170, .08, 1], [330, .06, .6]], .003, .35, r, .05); // as far as the strap allows
    return finish(filter(fade(x, .001, .2), 'lp', 7000, .6), -27);
  },
  /** Thin doors make a small noise first and a large one after it. */
  'car.door.shut': r => {
    const x = mono(1.1);
    puff(x, 0, .05, .03, .16, r, ['lp', 420, .6]); // the air it pushes before it
    strike(x, .062, SHELL, .0042, 1.5, r, .03);
    strike(x, .06, steel(r, .55), .0006, .55, r, .05);
    strike(x, .083, steel(r, .8), .0004, .26, r, .05);
    for (let i = 0, t = .1; i < 5; i++, t += r.range(.012, .024)) strike(x, t, [[260, .03, 1], [415, .025, .8], [980, .012, .5]], .0009, .22 * .6 ** i, r, .06); // the window in it
    tag(x, .12, .10, r);
    return finish(warm(filter(fade(x, .001, .25), 'lp', 5600, .6), 1.2), -21);
  },
  /** A solenoid, three turns of a motor that is a little too small for it, one cylinder that is willing, and all of them. */
  'car.start': function* (r) {
    const x = mono(START.over), { turn, cough, catch: on } = START, squeeze = t => .5 - .5 * Math.cos((t - turn) * TAU * 7.4);
    strike(x, .004, steel(r, .7), .0006, .5, r, .04);
    strike(x, .006, SHELL, .003, .35, r, .03);
    const gate = t => smooth(turn, turn + .03, t) * (1 - smooth(on + .02, on + .09, t)), pinion = table([[1, 1], [2, .6, 1], [3, .42, 2], [4, .2], [6, .14, 1], [8, .07]]);
    const pitch = t => 408 * (1 - .17 * squeeze(t)) * (1 - .35 * Math.exp(-Math.max(0, t - turn) * 26));
    osc(x, pinion, pitch, t => .17 * gate(t) * (.55 + .45 * squeeze(t)));
    yield;
    osc(x, table([[1, 1], [2, .5, 1], [3, .2]]), t => pitch(t) * .118, t => .34 * gate(t) * (.3 + .7 * squeeze(t)));
    const brush = white(mono(on + .1), r);
    filter(brush, 'bp', 1300, .7, 'lp', 3200, .6);
    shape(brush, t => .16 * gate(t) * (.35 + .65 * squeeze(t)));
    add(x, brush);
    yield;
    for (const [at, amp] of [[cough, .5], [cough + .034, .32], [on - .06, .7]]) puff(x, at, .003, .05, amp * 1.2, r, ['lp', 260, .8]);
    for (let i = 0, t = on, gap = .060; t < START.over - .1; i++, t += gap) { // and here the loop takes over
      const amp = .9 * Math.exp(-(t - on) * 3.4) * UNEVEN[i & 3] * r.range(.8, 1.1);
      if (amp < .05) break;
      strike(x, t, [[56, .05, 1], [101, .045, 1], [170, .035, .7], [270, .025, .4]], .003, amp * .7, r, .03);
      puff(x, t, .002, .016, amp * .35, r, ['bp', 420, .6]);
      gap = lerp(gap, .0165, .3);
    }
    tag(x, on + .03, .10, r);
    yield;
    return finish(warm(filter(fade(x, .001, .15), 'lp', 4600, .6), 1.3), -21.5);
  },
  /** Switched off: it turns over a few times more by itself, rocks on its rubbers, and begins to cool. */
  'car.stop': function* (r) {
    const x = mono(3.4);
    strike(x, .003, [[1900, .02, 1], [3100, .014, .7], [900, .03, .6]], .0003, .14, r, .04); // the key
    tag(x, .03, .2, r);
    for (const [at, amp] of [[.05, .55], [.115, .5], [.19, .42], [.285, .36], [.41, .5], [.5, .22]]) {
      strike(x, at, [[39, .12, 1], [56, .10, .9], [92, .07, .6], [155, .05, .3]], .007, amp, r, .04);
      puff(x, at, .004, .03, amp * .18, r, ['bp', 300, .7]);
    }
    for (let i = 0; i < 3; i++) strike(x, .44 + i * r.range(.03, .05), retuned(SHELL, 1.2), .004, .18 * .5 ** i, r, .05);
    yield;
    for (let i = 0, t = 1.1; t < 3.1; i++, t += r.range(.28, .75)) ring(x, t, r.pick([2340, 2910, 3480]) * r.range(.98, 1.02), r.range(.04, .09), .028 * .85 ** i); // tick … tick
    yield;
    return finish(filter(fade(x, .001, .3), 'lp', 6000, .6), -26);
  },
  /** Two discs of steel behind the grille, a fourth apart and tuned to the building, like everything in it that means well. Two seconds of it go round. */
  'car.horn': function* (r) {
    const T = 2, x = mono(T);
    for (const [f, a, skew] of [[400, 1, 0], [300, .85, .7]]) {
      const reed = table(Array.from({ length: 14 }, (_, i) => {
        const k = i + 1, hz = k * f;
        return [k, k ** -.9 * (1 + 2.2 * Math.exp(-(((hz - 1250) / 520) ** 2))) * (hz > 4200 ? .3 : 1), k * k * .13 + skew];
      }));
      osc(x, reed, f, a * .5);
      osc(x, reed, f + 1, a * .11); // the disc is not perfectly flat
      yield;
    }
    return yield* finishInSlices(filter(x, 'lp', 3600, .6, 'hp', 220, .6, true), -19, true);
  },
  ...takes('car.bump', 3, r => {
    const x = mono(.9);
    strike(x, .002, retuned(SHELL, r.range(.9, 1.1)), .0075, 1.6, r, .05);
    puff(x, .001, .005, .05, .5, r, ['lp', 180, .7]);
    strike(x, .012, steel(r, .45), .0016, .12, r, .05);
    for (let i = 0, t = .05; i < 5; i++, t += r.range(.02, .05)) strike(x, t, [[240, .03, 1], [530, .02, .8], [930, .015, .6]], .001, .14 * .7 ** i, r, .1);
    tag(x, .07, .12, r);
    return finish(filter(fade(x, .001, .2), 'lp', 3800, .6), -20);
  }),
  'car.brake.on': r => {
    const x = mono(.75);
    for (let i = 0; i < 6; i++) strike(x, .01 + i * .042 * (1 + .05 * i), [[1250 + 45 * i, .016, 1], [2480, .010, .8], [410, .025, .8], [180, .03, .5]], .0004, .7 * (.7 + .06 * i), r, .03); // one tooth after another
    puff(x, .1, .09, .12, .06, r, ['bp', 330, 4]);
    return finish(filter(fade(x, .001, .15), 'lp', 5200, .6), -30);
  },
  'car.brake.off': r => {
    const x = mono(.5);
    strike(x, .004, [[2200, .012, 1], [3600, .008, .6]], .0002, .25, r, .04);
    strike(x, .085, [[140, .06, 1], [270, .05, .9], [610, .03, .5], [1250, .015, .4]], .0017, .8, r, .04);
    return finish(filter(fade(x, .001, .12), 'lp', 4600, .6), -30);
  },
  /** The lever finds the next gate. */
  'car.gear': r => {
    const x = mono(.3);
    strike(x, .002, [[155, .04, 1], [330, .03, .8], [760, .018, .4]], .0026, .8, r, .04);
    strike(x, .075, [[130, .05, 1], [290, .035, .9], [680, .02, .5]], .0020, 1, r, .04);
    return finish(filter(fade(x, .001, .08), 'lp', 2200, .6), -33);
  },
};

// --- driving it --------------------------------------------------------------------------------------------------------
/** loop('car'): set({ pos, rpm, load, speed, slip, surface, inside, gain }), and, if there is one to tell, gear: its lever is heard. rpm 0 is an
 *  engine that stands still in a car that may roll. */
export class CarPlayer extends Player {
  constructor(engine, into, loop) {
    super(engine, into);
    const now = engine.ctx.currentTime, start = now + 0.03;
    this.home = loop;
    this.nodes = [];
    const gain = value => {
      const n = this.#make('Gain');
      n.gain.value = value;
      return n;
    };
    const filter = (type, hz, q = 0.5) => {
      const n = this.#make('BiquadFilter');
      n.type = type;
      n.frequency.value = hz;
      n.Q.value = q;
      return n;
    };
    // the cabin
    const hall = engine.convolver('car.cabin'), side = (this.side = this.#make('StereoPanner')), close = gain(0);
    this.cabin = gain(1);
    this.cabin.channelCount = 1;
    this.cabin.channelCountMode = 'explicit';
    this.nodes.push(hall);
    this.cabin.connect(hall).connect(close).connect(side).connect(engine.groups.car.dry);
    this.close = new Knob(close.gain, 0);
    this.turned = new Knob(side.pan, 0);
    // the engine: one shaft, and everything else geared to it
    this.shaft = this.#make('ConstantSource');
    this.shaft.offset.value = this.rpm = Math.max(0, loop.rpm);
    this.shaft.start(now);
    this.exhaust = gain(1);
    const muffled = filter('lowpass', 1200);
    this.exhaust.connect(muffled).connect(this.cabin);
    this.exhaust.connect(gain(0.7)).connect(into);
    this.dull = new Knob(muffled.frequency, 1200);
    this.bands = BANDS.map((_, i) => {
      const ratio = gain(1 / TURNS[i]);
      this.shaft.connect(ratio);
      const voice = name => {
        const source = this.#make('BufferSource'), level = gain(0);
        source.buffer = engine.bank.get(`${name}.${i}`);
        source.loop = true;
        source.playbackRate.value = 0;
        ratio.connect(source.playbackRate);
        source.connect(level).connect(this.exhaust);
        source.start(start); // all at the same stroke
        return Object.assign(new Knob(level.gain, 0), { source });
      };
      return { on: voice('car.on'), off: voice('car.off') };
    });
    // the gears sing, in reverse a good deal louder: those teeth are cut straight
    const whine = this.tone(100, 0, this.cabin);
    this.whine = { pitch: new Knob(whine.source.frequency, 100), level: new Knob(whine.gain, 0) };
    whine.source.type = 'triangle';
    // the floor
    const rolling = name => {
      const part = this.loop(name, 0, this.cabin);
      return { level: new Knob(part.gain, 0), rate: new Knob(part.source.playbackRate, 1) };
    };
    this.hard = rolling('car.roll.hard');
    this.soft = rolling('car.roll.soft');
    this.squeal = rolling('car.squeal');
    const seals = filter('bandpass', 620, 0.5), heater = filter('lowpass', 420);
    seals.connect(this.cabin);
    heater.connect(this.cabin);
    this.wind = new Knob(this.loop('car.air', 0, seals).gain, 0);
    this.heater = new Knob(this.loop('car.air', 0, heater).gain, 0);
    this.metres = 0;
    this.joint = 2;
    this.chirp = now;
    this.load = loop.load;
    this.pushed = now - 9;
    this.gear = loop.gear;
  }
  #make(type) {
    const n = this.engine.make(type);
    this.nodes.push(n);
    return n;
  }

  tick(now, dt) {
    const { engine, home, r } = this, { spot } = home, inside = clamp(home.inside), speed = Math.abs(home.speed), load = clamp(home.load), slip = clamp(home.slip);
    const floor = FLOORS[home.surface] ?? FLOORS.terrazzo;
    this.#turn(now, home.rpm, load);
    // Where one hears it from. Inside there is no direction to it, except for a head that is turned; the hall hears it all the same.
    const heard = engine.reach(home.pos ?? engine.ear, 3.4);
    spot.near.to(heard.gain * (1 - inside), now, 0.08);
    spot.far.to(spot.wet * Math.sqrt(heard.gain) * lerp(1, 0.9, inside), now, 0.12);
    spot.cut.to(lerp(heard.cut, 1500, inside), now, 0.1);
    this.close.to(0.5 * inside * home.gain, now, 0.08);
    if (home.yaw !== null) { // +z is forward in the car
      const { x, z } = engine.ahead, ahead = Math.hypot(x, z) || 1;
      this.turned.to(0.32 * inside * (x * Math.cos(home.yaw) - z * Math.sin(home.yaw)) / ahead, now, 0.08); // looking left, one has the engine at one's right ear
    }
    // the floor, the wind
    const pace = speed / 8.5, roll = pace < 0.02 ? 0 : Math.min(1.5, pace) ** 0.85;
    this.hard.level.to(0.62 * roll * floor.hard, now, 0.12);
    this.soft.level.to(0.95 * roll * floor.soft, now, 0.12);
    this.hard.rate.to(0.3 + 0.7 * pace, now, 0.1);
    this.soft.rate.to(0.5 + 0.5 * pace, now, 0.1);
    const grip = smooth(0.14, 0.75, slip) * lerp(0.35, 1, smooth(0.6, 4, speed)) * floor.squeal;
    this.squeal.level.to(1.25 * grip, now, 0.05);
    this.squeal.rate.to(0.82 + 0.16 * slip + 0.09 * smooth(2, 10, speed) + 0.02 * Math.sin(now * 5.3), now, 0.06);
    this.wind.to(0.72 * smooth(6.5, 14, speed) ** 1.2, now, 0.25);
    this.heater.to(home.rpm > 400 ? 0.22 : 0, now, 0.5);
    this.whine.pitch.to(24 + 50 * speed, now, 0.06);
    this.whine.level.to((home.gear < 0 ? 0.05 : 0.012) * smooth(0.5, 3, speed) * (1 - 0.5 * smooth(6, 12, speed)) * (0.5 + 0.7 * load), now, 0.12);
    if (inside < 0.3) return;
    this.#joints(now, dt, speed, floor);
    if (floor.squeal > 0.3 && slip > 0.05 && slip < 0.35 && now > this.chirp && speed > 0.4) { // not yet a squeal
      this.hit(`car.chirp.${r.int(0, 2)}`, now + 0.01, r.range(0.25, 0.8) * floor.squeal, r.range(0.88, 1.1), 0, this.cabin);
      this.chirp = now + r.range(0.18, 0.9);
    }
    if (home.gear !== this.gear) {
      if (home.gear !== null && this.gear !== null) this.hit('car.gear', now + 0.01, 0.8, r.range(0.95, 1.05), 0, this.cabin);
      this.gear = home.gear;
    }
  }

  #turn(now, wanted, load) {
    const { r, engine } = this, running = now >= engine.cranking; // as long as the starter is at it, that is all there is to hear
    // Left to itself it hunts a little: a carburettor is never sure. And no foot is so steady that one would have to hear one note for ten minutes.
    const idle = 1 - smooth(1000, 1700, wanted), rpm = wanted * (1 + lerp(0.004, 0.011, idle) * Math.sin(now * 2.7) * Math.sin(now * 0.83) + 0.006 * idle * Math.sin(now * 9.1));
    if (Math.abs(rpm - this.rpm) > 0.002 * this.rpm) this.shaft.offset.setTargetAtTime(this.rpm = Math.max(0, rpm), now, 0.03);
    const rev = clamp((rpm - 850) / 3600, 0, 1.2), level = running ? smooth(180, 620, rpm) * gainOf(lerp(-11, -1.5, rev) + 3.5 * load) : 0;
    const at = Math.log(Math.max(rpm, 1)), push = Math.sqrt(smooth(0.02, 0.75, load)), pull = Math.sqrt(1 - smooth(0.05, 0.8, load));
    for (const [i, { on, off }] of this.bands.entries()) {
      const below = i ? clamp((at - Math.log(TURNS[i - 1])) / Math.log(TURNS[i] / TURNS[i - 1])) : 1, above = i < 3 ? clamp((Math.log(TURNS[i + 1]) - at) / Math.log(TURNS[i + 1] / TURNS[i])) : 1;
      const share = level * Math.min(below, above) ** 0.7; // half in step, half not: between 1 and the square root
      on.to(share * push, now, 0.03);
      off.to(share * pull * 0.9, now, 0.03);
    }
    this.dull.to(lerp(1500, 2600, rev) * lerp(0.8, 1.3, load), now, 0.06);
    if (load > 0.5 && rpm > 2300) this.pushed = now;
    else if (load < 0.08 && now - this.pushed < 0.3) { // the foot has just come off
      this.pushed = now - 9;
      if (running) for (let i = 0, t = now + r.range(0.12, 0.25), n = r.int(1, 4); i < n; i++, t += r.range(0.07, 0.24)) this.hit(`car.pop.${r.int(0, 3)}`, t, r.range(0.25, 0.7) * level, r.range(0.85, 1.15), 0, this.exhaust);
    }
  }
  /** Both axles go over every joint, and what is loose in the car says so. */
  #joints(now, dt, speed, floor) {
    const { r } = this;
    if (speed < 0.8) return;
    this.metres += speed * dt;
    if (this.metres < this.joint) return;
    this.metres = 0;
    this.joint = floor.joint;
    const force = 0.62 * floor.clack * lerp(0.35, 1, smooth(1, 9, speed)), late = WHEELBASE / speed;
    for (const [at, k] of [[0.02, 1], [0.02 + late, 0.8]]) this.hit(`car.joint.${r.int(0, 3)}`, now + at, force * k * r.range(0.8, 1.1), r.range(0.92, 1.08), 0, this.cabin);
    if (r() < 0.5 * floor.clack) this.hit(`car.rattle.${r.int(0, 3)}`, now + 0.03 + (r() < 0.5 ? late : 0), force * r.range(0.3, 1), r.range(0.9, 1.15), 0, this.cabin);
    if (r() < 0.4 * floor.clack) this.hit(`car.tag.${r.int(0, 2)}`, now + 0.05 + late, force * r.range(0.3, 1), r.range(0.92, 1.1), 0, this.cabin);
  }

  stop(at) {
    if (this.gone) return;
    super.stop(at);
    const { engine } = this, now = engine.ctx.currentTime;
    this.close.jump(0, now, Math.max(0.02, (at - now) * 0.7));
    for (const { on, off } of this.bands) for (const { source } of [on, off]) source.stop(at + 0.05);
    this.shaft.stop(at + 0.05);
    engine.later(at + 0.3, () => engine.release(this.nodes));
  }
}

// --- once: what ONE_SHOTS plays (shots.js) -----------------------------------------------------------------------------------
/** Whoever sits in it has it all round them, and duller; whoever stands beside it hears where it is. */
export function inCar(e, name, { pos, gain, when = 0, rate = 1, ref = 2.4, wet = 0.5, lp = 20000, cabin = 2600 }) {
  const within = e.cabin > 0.5;
  return e.shot(name, { pos: within ? null : pos, group: 'car', ref, wet: wet * (within ? 0.5 : 1), gain: gain * (within ? 0.85 : 1), rate, when, lp: within ? Math.min(lp, cabin) : lp });
}
/** It sounds for as long as it is held, and begins as if it was sorry to have to. */
export function horn(e, { pos, gain, seconds }) {
  const now = e.ctx.currentTime + 0.01, within = e.cabin > 0.5, heard = e.reach(pos ?? e.ear, 4.5), { dry, send } = e.groups.car;
  const [source, level, tone, near, far] = ['BufferSource', 'Gain', 'BiquadFilter', 'Gain', 'Gain'].map(type => e.make(type)), nodes = [source, level, tone, near, far];
  source.buffer = e.bank.get('car.horn');
  source.loop = true;
  level.gain.value = 0;
  level.gain.setTargetAtTime(gain, now, 0.022);
  tone.type = 'lowpass';
  tone.Q.value = 0.5;
  tone.frequency.value = within ? 1700 : heard.cut;
  near.gain.value = within ? 0.36 : 0.55 * heard.gain;
  far.gain.value = within ? 0.7 : 0.55 * Math.sqrt(heard.gain); // from inside one hears above all what the hall does with it
  source.connect(level);
  level.connect(tone).connect(near);
  level.connect(far).connect(send);
  if (pos && !within) {
    const pan = e.panner(pos);
    near.connect(pan).connect(dry);
    nodes.push(pan);
  } else near.connect(dry);
  source.onended = () => e.release(nodes);
  source.start(now);
  const sound = e.stoppable(source, level.gain, null, 'car');
  e.later(now + Math.min(seconds ?? 12, 12), () => sound.stop(0.09)); // a key that was lost under another window is let go in the end
  return { stop: (fade = 0.09) => sound.stop(Math.max(0.05, fade)) };
}
