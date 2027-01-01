// Objects: the Machine, belts and wheels, paper, glass, and the end of the night. Long recipes are generators: they yield
// between layers so the bank can bake them a few milliseconds at a time while the game is running.
import { SR, TAU, HUM, note, mono, stereo, white, filter, body, bodyInSlices, sweep, shape, ring, strike, puff, add, pan, fade,
  finish, finishInSlices, scale, table, osc, SINE, warm, reverse, retuned, smooth, clamp, lerp, bump, takes, unsteady, peakOf } from './dsp.js';
import { wander } from './air.js';
import { bell, piano, BELL } from './crystals.js';

// --- the tune ------------------------------------------------------------------------------------------------------
// Three-four time, eight bars, in the key of the building. The Machine's little speaker plays it with teeth missing, and the
// missing ones are exactly the notes it ought to come to rest on. The piano in the lounge half remembers it. It is only
// ever finished once, at home. [beat, note, octave, held back by the terminal?]
export const TUNE = [
  [0, 'D', 5], [1, 'A', 4], [2, 'G', 4], [3, 'Fs', 4, true], [6, 'B', 4], [7, 'A', 4], [8, 'E', 4], [9, 'Fs', 4, true],
  [12, 'D', 5], [13, 'A', 4], [14, 'G', 4], [15, 'Fs', 4], [16, 'A', 4], [17, 'D', 5, true], [18, 'E', 5], [20, 'Cs', 4], [21, 'D', 5, true],
].map(([beat, name, octave, lost = false]) => ({ beat, hz: note(name, octave), lost }));
export const TUNE_BEATS = 24;

/** When things happen inside the surge, seconds from its start. Visuals can be cut to these. */
export const SURGE = { charge: 0, cut: 6.55, hit: 6.8, end: 9 };

// --- small parts ---------------------------------------------------------------------------------------------------
const PLATE = [[318, .07, .8], [612, .06, .9], [1130, .045, 1], [1890, .03, .9], [3120, .02, .8], [4850, .012, .6]];
/** A piece of sheet steel, never exactly the same piece. */
export const steel = (r, size = 1) => PLATE.map(([f, t60, a]) => [f * size * r.range(.95, 1.05), t60, a]);
/** Relay contactor in a steel cabinet: the biggest switch in the building. */
export function relay(out, at, amp, r, size = 1) {
  const cabinet = [[61, .26, 1], [97, .2, .9], [154, .14, .7], [310, .1, .6], [640, .07, .6], [1420, .045, .6], [2900, .028, .5]];
  strike(out, at, retuned(cabinet, size), .0007, amp, r, .04);
  strike(out, at + .013, steel(r), .0004, amp * .35, r, .03);
  puff(out, at, .0004, .02, amp * .22, r, ['bp', 2400, .6]);
}
function bottle(out, at, amp, r) {
  strike(out, at, [[2230, .14, 1], [3480, .1, .7], [5710, .06, .5]], .0001, amp, r, .06);
}
/** One leaf of a split-flap display falling on the next: thin plastic, then the drum behind it. */
function leaf(r) {
  const x = mono(.075);
  strike(x, .001, [[430, .03, .6], [870, .024, .7], [1650, .014, .9], [2950, .009, 1], [4700, .006, .8]], .0004, 1, r, .08);
  puff(x, .001, .0003, .005, .5, r, ['bp', 3800, .7]);
  return fade(x, .0003, .02);
}
/** Thin card and paper: a crackle of small unequal snaps, each of them a few milliseconds of the sheet ringing, denser where
 *  the hand moves faster; the rub of dry fingers; and `flick` seconds in, the card springing straight. */
function paper(r, T, haste, flick) {
  const x = mono(T + .15), grip = unsteady(Math.round(T * SR), 70, r), rub = white(mono(T), r);
  for (let t = 0; t < T; t += .0017 * r.range(.4, 1.8)) {
    const h = haste(t / T);
    if (r() > h * .8) continue;
    const a = Math.min(.55, .05 * (1 - r()) ** -.62) * h, f = r.range(950, 4600);
    ring(x, t, f, r.range(.0035, .011), a);
    ring(x, t, f * r.range(1.35, 2.2), r.range(.002, .006), a * .8);
    ring(x, t + .0003 * r(), r.range(380, 860), .008, a * .45);
  }
  filter(rub, 'bp', 2700, .45, 'lp', 6500, .6);
  shape(rub, (_, u) => .34 * haste(u));
  for (let i = 0; i < rub.length; i++) x[i] += rub[i] * (.3 + .7 * Math.abs(grip(i)));
  strike(x, flick, [[176, .05, 1], [395, .04, .9], [820, .025, .7], [1650, .012, .5]], .0011, .4, r, .06);
  puff(x, flick, .0015, .03, .09, r, ['bp', 1900, .6]);
  return finish(filter(fade(x, .002, .06), 'lp', 7500, .6), -31);
}

// --- the loudspeakers ----------------------------------------------------------------------------------------------
/** The horn. The spoken lines go through the same chain in WebAudio (see pa.js): keep them alike. */
export const HORN = { hp: 420, lp: 3700, peaks: [[820, 1.6, 5], [1750, 2.2, 7], [2900, 2.6, 5]], drive: 2.2 };
function* throughHorn(x) {
  filter(x, 'hp', HORN.hp, .8, 'hp', HORN.hp * .8, .7);
  for (const [f, q, gain] of HORN.peaks) filter(x, 'peak', f, q, gain);
  yield;
  warm(scale(x, 1 / peakOf([x])), HORN.drive);
  yield;
  filter(x, 'lp', HORN.lp, .8, 'lp', HORN.lp * 1.15, .6);
  return yield* finishInSlices(fade(x, .002, .5), -20);
}
/** Three notes from the ceiling, as from every ceiling: D, A, and then the one that keeps you waiting, or the one that does not. */
function chime(last, r) {
  const x = mono(4.4);
  for (const [i, f] of [note('D', 5), note('A', 4), note(last, 4)].entries()) {
    const at = .03 + i * .56;
    for (const [ratio, t60, a] of [[1, 2.6, 1], [2, 1.1, .14], [4, .7, .22], [10.1, .12, .05]]) {
      ring(x, at, f * ratio, t60, a * .5);
      ring(x, at, f * ratio * 1.0009, t60 * .95, a * .35);
    }
    strike(x, at, [[f * .5, .1, .4]], .002, .3, r);
  }
  return x;
}

export const THING_RECIPES = {
  // chime: from the loudspeaker. chime.raw: before it, for lines that go through the horn as a whole. a: as it is all night.
  // b: as it should have been.
  'chime.a': r => throughHorn(chime('G', r)),
  'chime.b': r => throughHorn(chime('Fs', r)),
  'chime.raw.a': r => finishInSlices(chime('G', r), -19),
  'chime.raw.b': r => finishInSlices(chime('Fs', r), -19),

  // --- the Machine -------------------------------------------------------------------------------------------------
  'machine.hum': function* (r) {
    const T = 6, x = mono(T), coil = [[1, .8], [2, 1, 1], [3, .5, .3], [4, .34, 2], [5, .12], [6, .16, 1], [8, .08], [10, .05], [12, .03]];
    osc(x, table(coil), HUM, 1);
    yield;
    const y = yield* bodyInSlices(x, [[103, 2, 1], [196, 5, .9], [305, 6, .5]], true), n = white(mono(T), r);
    add(y, x, 0, .3);
    filter(n, 'bp', 320, .5, 'lp', 1100, .6, true);
    yield;
    add(y, n, 0, .22);
    shape(y, (_, u) => 1 + .07 * Math.sin(TAU * 2 * u) + .04 * Math.sin(TAU * 5 * u));
    return yield* finishInSlices(y, -36, true);
  },
  'machine.run': function* (r) {
    const T = 5, x = mono(T), rev = 24.2;
    osc(x, table([[1, .5], [2, 1, 1], [4, .7, 2], [6, .4], [8, .3, 1], [12, .12], [16, .08, 2]]), rev, 1);
    yield;
    const gas = filter(white(mono(T), r), 'bp', 640, .5, true);
    yield;
    const rattle = filter(white(mono(T), r), 'bp', 2100, 1.2, true);
    yield;
    for (let i = 0; i < x.length; i++) {
      const p = (i * rev / SR) % 1;
      x[i] = x[i] * (1 + .3 * Math.sin(TAU * p)) + gas[i] * .34 * (1 + .8 * Math.sin(TAU * p + 1)) + rattle[i] * .10 * Math.exp(-p * 7);
    }
    yield;
    for (let i = 0; i < 7; i++) ring(x, r() * T, r.pick([2210, 2730, 3180]), .09, .10 * r(), 0, true);
    return yield* finishInSlices(filter(x, 'hp', 38, .7, true), -35, true);
  },
  'machine.start': function* (r) {
    const T = 1.7, x = mono(T);
    strike(x, .01, steel(r), .0003, .5, r, .04);
    const heave = t => (1 + 1.9 * bump(t, .28, .17)) * smooth(.02, .07, t) * (1 - smooth(1.25, 1.7, t));
    osc(x, table([[1, .5], [2, 1, 1], [4, .7, 2], [8, .3]]), t => 24.2 * smooth(-.15, .62, t), heave);
    yield;
    const n = filter(white(mono(T), r), 'bp', 760, .5);
    shape(n, t => .3 * smooth(.02, .3, t) * (1 - smooth(1.25, 1.7, t)));
    add(x, n);
    for (let i = 0; i < 5; i++) bottle(x, r.range(.1, .5), .12 * r(), r);
    yield;
    return finish(filter(fade(x, .001, .2), 'hp', 34, .7), -32);
  },
  'machine.stop': function* (r) {
    const x = mono(1.5), feet = [[52, .12, 1], [88, .1, .8], [170, .07, .6], [420, .05, .3]];
    strike(x, .01, steel(r, .9), .0003, .45, r, .04);
    const shudder = t => (1 - smooth(.4, .66, t)) * (1 + 1.2 * smooth(.2, .5, t)) * smooth(0, .03, t);
    osc(x, table([[1, .7], [2, 1, 1], [4, .6, 2]]), t => 24.2 * Math.max(0, 1 - t / .62), shudder);
    yield;
    for (const [at, g] of [[.56, 1], [.66, .6], [.78, .32], [.91, .16]]) strike(x, at, feet, .003, g * 1.2, r, .05);
    for (let i = 0; i < 6; i++) bottle(x, r.range(.5, .95), .16 * r(), r);
    yield;
    return finish(filter(fade(x, .001, .3), 'hp', 34, .7), -31);
  },
  // One tine of the tune, already through the Machine's two-inch speaker.
  'box': r => {
    const x = mono(1.9), f = 600;
    for (const [ratio, t60, a] of [[1, 1.5, 1], [2.005, .7, .22], [6.27, .16, .3], [10.8, .07, .12]]) {
      ring(x, .002, f * ratio, t60, a * .6);
      ring(x, .002, f * ratio * 1.0016, t60 * .9, a * .4);
    }
    puff(x, .001, .0004, .008, .2, r, ['bp', 2600, 1]);
    filter(x, 'hp', 390, .9, 'peak', 1250, 1.4, 7, 'lp', 3100, .8);
    warm(x, 1.6);
    return finish(fade(x, .0006, .3), -30);
  },
  // Coin drops, solenoid throws, a spiral turns once and a bit, something clicks home behind glass. 2.1 s; the note follows.
  'insert.mech': function* (r) {
    const x = mono(2.5), chute = steel(r, 1.35), on = .56, off = 1.86;
    for (const [at, g] of [[.02, .5], [.075, .34], [.13, .42], [.17, .2], [.255, .8]]) strike(x, at, chute, .00022, g, r, .05);
    for (const [f, t60] of [[5230, .16], [7910, .1]]) ring(x, .021, f, t60, .06); // the coin itself, once
    relay(x, .40, .75, r, 1.25);
    puff(x, .40, .002, .06, .10, r, ['lp', 500, .7]);
    yield;
    // The motor: one turn of its shaft, with nine teeth on the gear, two and three times nine in the overtones, and an axle
    // slightly off centre (8 and 10). It labours halfway round.
    const gear = table([[1, .02], [8, .0155, TAU / 4], [9, .062], [10, .0155, -TAU / 4], [18, .034, .4], [27, .022]]);
    const speed = t => smooth(0, .09, t) * (1 - .16 * bump(t, .62, .1)) * (1 - smooth(1.2, 1.3, t));
    const level = t => smooth(0, .03, t) * (1 - smooth(1.24, 1.3, t)), brushes = white(mono(off - on), r, .022);
    osc(x, gear, t => 38 * speed(t), level, { at: on, dur: off - on });
    add(x, shape(brushes, t => level(t) * (.6 + .4 * Math.sin(TAU * 19 * t))), on);
    yield;
    for (let i = 0; i < 9; i++) { // the wire of the spiral over its rail
      const at = .62 + i * .138 + r.range(-.006, .006);
      strike(x, at, [[840, .03, .6], [1720, .022, .8], [3300, .012, .6]], .0004, r.range(.08, .16), r, .08);
    }
    strike(x, 1.88, [[190, .09, .8], [410, .07, .6], [950, .04, .5]], .0012, .5, r, .04);
    strike(x, 2.06, [[2480, .06, 1], [3910, .05, .9], [6120, .03, .7], [8800, .016, .5]], .00006, .5, r, .02);
    strike(x, 2.06, [[330, .05, .6], [760, .035, .5]], .0009, .5, r, .03);
    return yield* finishInSlices(fade(x, .0005, .2), -20);
  },
  'insert.deny': r => {
    const x = mono(.95), buzzer = table([[1, 1], [2, .6], [3, .5], [4, .3], [5, .3], [7, .2]]);
    relay(x, .01, .6, r, 1.3);
    strike(x, .13, steel(r, 1.35), .00025, .55, r, .05);
    osc(x, buzzer, 112.5, t => .16 * smooth(0, .01, t) * (1 - smooth(.2, .25, t)), { at: .24, dur: .27 });
    for (const [at, g] of [[.56, .7], [.63, .45], [.69, .3], [.735, .2]]) strike(x, at, steel(r, 1.5), .0002, g * .5, r, .06);
    return finish(fade(x, .0005, .1), -25);
  },

  // --- wheels and belts --------------------------------------------------------------------------------------------
  'carousel': function* (r) {
    const T = 9.6, low = filter(white(mono(T), r), 'lp', 210, .6, true);
    yield;
    const x = yield* bodyInSlices(low, [[52, 5, 1.3], [83, 6, 1.1], [127, 7, .8], [196, 6, .5]], true);
    shape(x, (_, u) => 1 + .22 * Math.sin(TAU * 15 * u) + .13 * Math.sin(TAU * 7 * u + 2));
    osc(x, table([[1, .4], [2, 1], [3, .3], [6, .2], [12, .1]]), 48.75, .035);
    yield;
    osc(x, table([[1, 1], [2, .4]]), 312.5, t => .009 * (1 + .5 * Math.sin(TAU * 15 * t / T)));
    const belt = white(mono(T), r);
    yield;
    filter(belt, 'bp', 1450, .5, 'lp', 3400, .6, true);
    shape(belt, (_, u) => 1 + .4 * Math.sin(TAU * 16 * u) + .2 * Math.sin(TAU * 5 * u + 1));
    add(x, belt, 0, .035);
    yield;
    const plate = [[162, .07, 1], [287, .055, .9], [536, .04, .8], [985, .026, .7], [1770, .016, .55], [2900, .01, .4]];
    for (let i = 0; i < 32; i++) { // overlapping plates, each with its own voice, the same ones every time round
      const at = i * .3 + r.range(-.012, .012), g = (i === 7 ? 1.7 : i === 19 ? .25 : 1) * r.range(.5, 1);
      strike(x, at, retuned(plate, r.range(.88, 1.14)), .0013, .36 * g, r, .02, true);
      strike(x, at + r.range(.045, .07), [[640, .02, 1], [1480, .014, .8], [3100, .008, .5]], .0006, .17 * g, r, .06, true);
    }
    const squeal = mono(.42); // one roller has wanted oil since before you arrived
    osc(squeal, table([[1, 1], [2, .5], [3, .25]]), t => 1310 + 170 * Math.sin(t / .42 * 3.4) + 40 * Math.sin(t / .42 * 60));
    shape(squeal, (_, u) => Math.sin(Math.PI * u) ** 2 * (.6 + .4 * Math.sin(u * 90)));
    add(x, squeal, 3.32, .012, true);
    add(x, squeal, 8.1, .006, true);
    yield;
    return yield* finishInSlices(x, -27, true);
  },
  'xray': function* (r) {
    const T = 8, x = white(mono(T), r);
    yield;
    filter(x, 'hp', 170, .7, 'peak', 460, 1, 5, true);
    yield;
    filter(x, 'lp', 1500, .5, 'lp', 5200, .6, true);
    scale(x, .6);
    yield;
    osc(x, table([[1, 1], [2, .5, 1], [3, .22], [5, .1]]), 208, .035);
    osc(x, table([[1, .5], [2, 1], [3, .5], [4, .5], [6, .3], [9, .15]]), HUM, .05);
    yield;
    osc(x, table([[1, 1], [2, .3]]), 2400, t => .006 * (1 + .7 * Math.sin(TAU * 100 * t)) * (1 + .5 * Math.sin(TAU * t / 4)));
    const low = filter(white(mono(T), r), 'lp', 260, .7, true);
    yield;
    add(x, yield* bodyInSlices(low, [[74, 6, 1], [118, 7, .8], [187, 6, .4]], true), 0, 1.3);
    for (let i = 0; i < 5; i++) { // the curtain of lead strips, and a belt that slips
      strike(x, i * 1.6 + .3, [[410, .04, .7], [1220, .025, .7], [2600, .012, .4]], .001, .09, r, .05, true);
      const slip = osc(mono(.2), SINE, t => 940 + 120 * t / .2);
      shape(slip, (_, u) => Math.sin(Math.PI * u) ** 2);
      add(x, slip, i * 1.6 + .75, .009, true);
    }
    yield;
    return yield* finishInSlices(x, -33, true);
  },
  'travelator': function* (r) {
    const T = 8, low = filter(white(mono(T), r), 'lp', 260, .6, true);
    yield;
    const x = yield* bodyInSlices(low, [[58, 5, 1.2], [96, 6, 1], [151, 7, .7], [233, 6, .4]], true);
    osc(x, table([[1, 1], [2, .55, 1], [3, .3], [4, .15]]), 291, t => .016 * (1 + .45 * Math.sin(TAU * 3.75 * t)));
    osc(x, table([[1, .4], [2, 1], [4, .3]]), 48.75, .03);
    yield;
    const handrail = white(mono(T), r);
    yield;
    filter(handrail, 'bp', 2300, .5, 'lp', 5000, .6, true);
    shape(handrail, (_, u) => 1 + .35 * Math.sin(TAU * 30 * u) + .3 * Math.sin(TAU * 3 * u));
    add(x, handrail, 0, .03);
    yield;
    for (let i = 0; i < 30; i++) { // pallets over the comb
      const at = i / 3.75 + r.range(-.004, .004), g = r.range(.6, 1) * (i % 15 === 4 ? 1.5 : 1);
      strike(x, at, [[71, .1, 1], [134, .08, .8], [246, .05, .4]], .004, .24 * g, r, .03, true);
      strike(x, at + .016, [[720, .02, .7], [1530, .014, .8], [2750, .008, .5]], .0005, .05 * g, r, .08, true);
      strike(x, at + .13, [[190, .04, .6], [930, .015, .4]], .002, .05 * g, r, .06, true);
    }
    return yield* finishInSlices(x, -28, true);
  },
  // Two hard wheels and an empty shell. The floor is cast in panels, with a brass strip at every joint.
  'rollerbag': function* (r) {
    const T = 5.6, x = white(mono(T), r), turns = 42;
    yield;
    filter(x, 'hp', 130, .7, 'lp', 5200, .5, true);
    yield;
    const round = u => .34 * Math.sin(TAU * turns * u) + .22 * Math.sin(TAU * (turns + 1) * u + 1) + .12 * Math.sin(TAU * 11 * u); // no wheel is
    shape(x, (_, u) => 1 + round(u));
    yield;
    const y = yield* bodyInSlices(x, [[176, 5, 1.1], [338, 6, 1], [622, 5, .85], [1150, 3, .55], [2300, 1.6, .42]], true);
    add(y, x, 0, .10);
    const shell = [[176, .07, 1], [338, .06, 1], [622, .045, .9], [1410, .022, .8], [3000, .01, .6]];
    for (const at of [.4, 1.52, 2.61, 3.78, 4.88])
      for (const [late, g] of [[0, 1], [.041, .75]]) {
        strike(y, at + late, shell, .0008, .8 * g, r, .04, true);
        strike(y, at + late + .012, [[5100, .03, 1], [7600, .02, .7]], .0001, .05 * g, r, .04, true);
      }
    for (let i = 0; i < 26; i++) ring(y, r() * T, r.range(1800, 5200), .004, .16 * r() ** 2, 0, true);
    yield;
    return yield* finishInSlices(y, -27, true);
  },
  'board': function* (r) {
    const T = 10, x = mono(T), n = white(mono(T), r);
    yield;
    osc(x, table([[1, .5], [2, 1], [3, .4], [4, .4], [6, .25], [8, .12], [12, .08]]), HUM, .5);
    yield;
    filter(n, 'bp', 900, .5, 'lp', 2600, .6, true);
    add(x, n, 0, .5);
    for (const at of [1.7, 4.94, 5.06, 8.45]) add(x, leaf(r), at, .9, true); // now and then a single leaf lets go
    yield;
    return yield* finishInSlices(x, -40, true);
  },
  ...takes('flap.leaf', 10, r => finish(leaf(r), -34)),
  ...takes('flap.many', 4, r => cascade(80, r, Array.from({ length: 10 }, () => finish(leaf(r), -34)[0]))),

  // --- in the hand -------------------------------------------------------------------------------------------------
  'ui.hover': r => finish(leaf(r), -39),
  'ui.click': r => {
    const x = mono(.26);
    strike(x, .002, [[148, .06, 1], [262, .05, .8], [540, .03, .6]], .0014, .8, r, .04);
    strike(x, .004, [[2140, .035, .8], [3420, .028, .7], [5300, .015, .5]], .0002, .5, r, .04);
    puff(x, .003, .001, .014, .3, r, ['bp', 2900, .8]);
    strike(x, .082, [[1650, .02, .7], [2900, .016, .7], [420, .03, .5]], .0004, .3, r, .05);
    return finish(fade(x, .0005, .05), -30);
  },
  // Up: out of the pocket, a moment's hold, and straightened. Down: one movement.
  'ticket.up': r => paper(r, .52, u => smooth(0, .12, u) * (1 - smooth(.3, .52, u)) + .7 * smooth(.42, .6, u) * (1 - smooth(.7, 1, u)), .40),
  'ticket.down': r => paper(r, .36, u => smooth(0, .18, u) * (1 - smooth(.35, 1, u)), .27),
  'latch': r => {
    const x = mono(1.5), leafOfDoor = [[96, .11, 1], [172, .09, .9], [331, .06, .7], [880, .035, .6], [2100, .02, .6], [3700, .012, .5]];
    strike(x, .02, [[1320, .03, .8], [2650, .024, .9], [4300, .014, .6], [360, .05, .6]], .0003, .5, r, .04);
    strike(x, .115, leafOfDoor, .0009, 1, r, .03);
    puff(x, .16, .06, .5, .05, r, ['lp', 900, .6, 'hp', 120, .7]);
    const hinge = mono(.7);
    for (let t = 0; t < .62;) {
      hinge[Math.round(t * SR)] = r.range(.4, 1);
      t += r.range(.85, 1.15) / (46 + 60 * Math.sin(t * 4));
    }
    const w = body(hinge, [[390, 10, 1], [710, 12, .9], [1190, 12, .6], [1900, 9, .3]]);
    shape(w, (_, u) => Math.sin(Math.PI * u) ** 2);
    add(x, w, .5, .22);
    return finish(fade(x, .0005, .15), -26);
  },
  // A telephone with two bells and a clapper, ringing for somebody, twice.
  'phone': function* (r) {
    const x = mono(3.4), gong = [[1, 1.1, 1], [1.62, .7, .5], [2.44, .5, .6], [3.61, .35, .5], [4.93, .25, .35], [6.7, .14, .25]];
    const gongs = [retuned(gong, 1064), retuned(gong, 1330)];
    for (const from of [.02, .62]) {
      for (let t = from, k = 0; t < from + .4; t += .02, k++) {
        const g = r.range(.55, 1) * (k < 2 ? .7 : 1);
        strike(x, t + r.range(-.0008, .0008), gongs[1 - (k & 1)], .00016, .22 * g, r, .0006);
        strike(x, t, [[460, .02, 1], [1750, .008, .6]], .0006, .10 * g, r, .05);
        if (k % 5 === 4) yield;
      }
      yield;
    }
    filter(x, 'peak', 740, 1, 4, 'lp', 7000, .6);
    return yield* finishInSlices(fade(x, .0005, .4), -24);
  },

  // --- glass -------------------------------------------------------------------------------------------------------
  'glass.crack': r => {
    const x = mono(1.2);
    let t = .004;
    for (let i = 0, n = r.int(7, 10); i < n; i++) {
      const g = i === 0 ? 1 : r.range(.15, .7);
      const splinters = Array.from({ length: 7 }, () => [r.range(1500, 9800), r.range(.006, .04), r.range(.4, 1)]);
      strike(x, t, splinters, .00002, .42 * g, r);
      strike(x, t, [[r.range(260, 520), .05, 1], [r.range(700, 1100), .03, .6]], .0006, .6 * g, r); // the pane as a whole
      puff(x, t, .0002, .006, .5 * g, r, ['hp', 2500, .7]);
      t += r() < .55 ? r.range(.006, .03) : r.range(.05, .2);
    }
    return finish(fade(x, .0003, .2), -21);
  },
  'glass.burst': function* (r) {
    const out = stereo(3.6), x = mono(.42);
    const shard = (gain, big = false) => {
      const f = r.range(1700, 7200) * (big ? .6 : 1);
      x.fill(0);
      for (const [ratio, a] of [[1, 1], [r.range(1.5, 1.9), .7], [r.range(2.3, 3.1), .5], [r.range(3.4, 4.4), .3]])
        ring(x, 0, f * ratio, r.range(.03, .3) / ratio ** .5, a * gain, r() * 6);
      return x;
    };
    for (let i = 0; i < 130; i++) {
      if (i % 26 === 25) yield;
      pan(out, shard(.35 * r() ** 1.5, r.chance(.2)), .004 + .075 * r() ** 1.7, 1, r.range(-.8, .8));
    }
    yield;
    const pane = mono(.7);
    strike(pane, 0, [[74, .3, 1], [133, .22, .9], [248, .15, .8], [430, .1, .7], [920, .06, .6]], .0009, 1.4, r, .03);
    puff(pane, 0, .0006, .05, 1.5, r, ['hp', 900, .6]);
    puff(pane, .002, .004, .30, .8, r, ['bp', 4300, .5]);
    pan(out, pane, .004, 1, 0);
    yield;
    for (let i = 0; i < 150; i++) { // what comes down afterwards, and bounces
      if (i % 25 === 24) yield;
      const t = .22 + 2.5 * r() ** 1.9, gain = .30 * (1 - r()) ** 1.2 * Math.exp(-t * .55), side = r.range(-1, 1);
      pan(out, shard(gain), t, 1, side);
      if (r.chance(.35)) pan(out, shard(gain * .4), t + r.range(.04, .12), 1, side);
    }
    for (const ch of out) fade(ch, .0003, .5);
    yield;
    return yield* finishInSlices(out, -16);
  },

  // --- the fifth crystal, and after --------------------------------------------------------------------------------
  // Every ballast in the building charges at once and the mains, which cannot change its note, changes its note: G climbs to
  // A, the fifth of the key, and hangs there. Contactors close one after another, from far away towards you. Then nothing at
  // all for a quarter of a second. Then D.
  'surge': function* (r) {
    const { cut, hit } = SURGE, T = 11, out = stereo(T), before = [mono(cut + .1), mono(cut + .1)];
    const climb = t => HUM * (1 + .125 * smooth(1.2, 6.3, t) ** 1.5);
    const grow = (from, to, curve = 1.3) => t => 10 ** (lerp(from, to, clamp(t / cut) ** curve) / 20); // dB
    const mellow = table([[1, .8], [2, 1, 1], [3, .6, 2], [4, .5], [5, .3, 1], [6, .25], [8, .12]]);
    const harsh = table(Array.from({ length: 44 }, (_, i) => [i + 1, (i + 1) ** -.62 * Math.exp(-i / 34), i * i * .21]));
    const near = grow(-22, -4), rasp = grow(-46, 0, 1.6), octave = grow(-70, 0, 1.9), twelfth = grow(-90, 0, 2.2);
    yield;
    for (const [ch, detune] of [[before[0], .9988], [before[1], 1.0011]]) {
      osc(ch, mellow, t => climb(t) * detune, t => .5 * near(t) * (1 - .55 * bump(t, .25, .28)));
      yield;
      osc(ch, harsh, t => climb(t) * detune, t => .34 * rasp(t));
      yield;
      osc(ch, harsh, t => climb(t) * 2 * detune, t => .2 * octave(t));
      yield;
      osc(ch, harsh, t => climb(t) * 3 / detune, t => .12 * twelfth(t));
      yield;
    }
    const whine = table([[1, 1], [2, .25], [3, .1]]), rising = grow(-34, 0, 1.5);
    for (const [f0, f1, side] of [[610, 4500, -.5], [640, 4950, .5], [905, 6750, .1]]) {
      const x = mono(cut + .1);
      osc(x, whine, t => f0 * (f1 / f0) ** (clamp(t / cut) ** 1.4), t => .055 * rising(t) * (1 + .5 * Math.sin(TAU * 25 * t)));
      yield;
      pan(before, x, 0, 1, side);
      yield;
    }
    const wind = grow(-32, 0, 1.5), ground = grow(-30, -3), deep = table([[1, 1], [2, .4]]);
    for (const ch of before) {
      const n = white(mono(cut + .1), r);
      yield;
      sweep(n, t => 170 * (4200 / 170) ** (clamp(t / cut) ** 1.7), 1.5, 'bp');
      yield;
      shape(n, t => .55 * wind(t));
      add(ch, n);
      yield;
    }
    for (const ch of before) {
      osc(ch, deep, 37.5, t => .5 * ground(t));
      yield;
    }
    for (let t = .42, gap = .98, i = 0; t < cut - .06; t += gap, gap = Math.max(.085, gap * .845), i++) {
      const u = t / cut, x = mono(.8);
      relay(x, .002, 1, r, r.range(.88, 1.12));
      filter(x, 'lp', 500 + 9000 * u ** 1.6, .6); // the walls between you and it come away one by one
      pan(before, x, t, .22 + .62 * u ** 1.5, (i & 1 ? 1 : -1) * (.85 - .5 * u));
      if (i % 6 === 5) yield;
    }
    yield;
    for (let i = 0; i < 90; i++) { // starters, everywhere
      const t = cut * (1 - .72 * r() ** 1.8), x = mono(.12);
      ring(x, 0, r.range(2100, 6800), r.range(.02, .08), .13 * (t / cut) ** 3 * r());
      pan(before, x, t, 1, r.range(-.9, .9));
    }
    yield;
    for (const [c, ch] of before.entries()) { // cut: the plug is pulled
      shape(ch, t => t < cut ? 1 : Math.max(0, 1 - (t - cut) / .014));
      ch.fill(0, Math.round((cut + .014) * SR));
      add(out[c], ch);
      yield;
    }

    const low = mono(4), n = white(mono(3), r); // hit
    osc(low, SINE, t => 26 + 58 * Math.exp(-t * 2.6), t => 1.5 * Math.min(1, t / .004) * Math.exp(-1.7 * t));
    yield;
    sweep(n, t => 60 + 900 * Math.exp(-t * 6), .7, 'lp');
    shape(n, t => 1.6 * Math.min(1, t / .002) * Math.exp(-2.6 * t));
    yield;
    add(low, n);
    warm(low, 1.5);
    puff(low, 0, .0004, .05, .8, r, ['hp', 1200, .6]);
    strike(low, 0, [[47, 1.6, 1], [71, 1.4, .9], [112, 1.1, .7], [168, .9, .5], [265, .7, .4], [430, .5, .3]], .003, .7, r, .02);
    pan(out, low, hit, 1.15, 0);
    yield;
    const chord = [[75, .5, 0], [150, .5, -.2], [225, .42, .3], [300, .34, -.4], [375, .40, .4], [450, .28, -.6], [562.5, .30, .6],
      [675, .26, -.7], [750, .16, .8], [900, .14, -.8], [1200, .09, .5]]; // [Hz, level, side]
    const bright = table([[1, 1], [2, .3, 1], [3, .12, 2]]);
    for (const [f, gain, side] of chord) {
      const x = mono(T - hit);
      osc(x, bright, f * r.range(.9994, 1.0006), t => gain * .42 * smooth(0, .05, t) * (.45 + .55 * smooth(.2, 1.1, t)) * Math.exp(-.62 * t));
      yield;
      bell(x, .004, f, BELL.slice(1, 7), .7, gain * .30, r);
      pan(out, x, hit, 1, side);
      yield;
    }
    for (const ch of out) {
      const dust = filter(white(mono(3.5), r), 'bp', 6800, .7);
      shape(dust, t => .14 * smooth(0, .03, t) * Math.exp(-1.6 * t));
      add(ch, dust, hit);
      fade(ch, .02, 2.6);
      yield;
    }
    return yield* finishInSlices(out, -12.5, false, .92);
  },
  // Something that was never a door is opened anyway.
  'portal.open': function* (r) {
    const T = 5.4, out = stereo(T), open = 3.1;
    for (const ch of out) {
      // The tear: thousands of threads, each a small snap of its own, giving way faster and faster.
      const cloth = mono(open + .12);
      for (let t = .02, i = 0; t < open; i++) {
        const u = t / open, a = r.range(.3, 1) * (.15 + .85 * u), f = r.range(700, 4400) * (1.2 - .4 * u);
        ring(cloth, t, f, r.range(.003, .009), a * .55);
        ring(cloth, t, f * r.range(1.5, 2.6), r.range(.002, .005), a * .45);
        t += (1 - r()) ** .7 / (26 + 900 * u ** 2.2);
        if (i % 500 === 499) yield;
      }
      filter(cloth, 'lp', 8500, .6);
      add(ch, cloth);
      yield;
      const n = white(mono(T), r);
      yield;
      sweep(n, t => t < open ? 70 + 700 * (t / open) ** 2.4 : 150 + 620 * Math.exp(-(t - open) * 2.2), .9, 'lp');
      yield;
      shape(n, t => t < open ? .1 + 1.3 * (t / open) ** 2 : 1.4 * Math.exp(-(t - open) * 1.3));
      add(ch, n);
      yield;
    }
    const after = table([[1, 1], [2, .3], [3, .1]]);
    const chord = [ // [Hz, level, side]
      [75, .8, 0], [150, .6, .2], [225, .45, -.4], [375, .4, .5], [562.5, .3, -.6], [675, .28, .7], [900, .16, -.8],
    ];
    for (const [f, gain, side] of chord) {
      const drawnIn = mono(open), held = mono(T - open);
      bell(drawnIn, 0, f, BELL.slice(1, 9), .8, gain * .4, r);
      reverse(drawnIn);
      shape(drawnIn, (_, u) => u ** 1.6);
      fade(drawnIn, .2, .03);
      pan(out, drawnIn, 0, 1, side);
      yield;
      osc(held, after, f, t => gain * .2 * smooth(0, .04, t) * (1 - smooth(.5, 2.2, t)));
      pan(out, held, open, 1, -side);
      yield;
    }
    const thump = mono(2);
    osc(thump, SINE, t => 37.5 + 60 * Math.exp(-t * 14), t => Math.min(1, t / .004) * Math.exp(-2.4 * t));
    puff(thump, 0, .001, .09, .5, r, ['lp', 1800, .6]);
    pan(out, thump, open, 1.1, 0);
    for (const ch of out) fade(ch, .01, .8);
    yield;
    return yield* finishInSlices(out, -16);
  },
  // While it stands open: a draught, always inwards, finding the notes of the chord as it goes through.
  'portal': function* (r) {
    const T = 12.8, out = stereo(T), chord = [150, 225, 300, 375, 450, 562.5, 675, 900];
    for (const [c, ch] of out.entries()) {
      const n = white(mono(T), r), bands = chord.map((f, i) => [f, 55, 1.5 / (1 + i * .22) * r.range(.6, 1)]);
      yield;
      const sung = yield* bodyInSlices(n, bands, true), air = white(mono(T), r);
      yield;
      filter(air, 'hp', 60, .6, 'lp', 900, .5, true);
      yield;
      filter(air, 'lp', 2600, .5, true);
      yield;
      const swell = u => {
        const p = (u * 4 + c * .06) % 1;
        return .4 + .9 * p ** 2.6 * (1 - smooth(.88, 1, p));
      };
      shape(air, (_, u) => swell(u));
      yield;
      shape(sung, (_, u) => .6 + .4 * Math.sin(TAU * (u * 3 + c * .25)));
      add(ch, air, 0, .5);
      add(ch, sung, 0, 2.2);
      yield;
      osc(ch, table([[1, 1], [2, .7, 1], [4, .2]]), 37.5, t => .26 * (1 + .4 * Math.sin(TAU * (t / T * 5 + c * .2))));
      yield;
      osc(ch, SINE, 75 + 2 / T * (c ? 1 : -1), .12);
      yield;
    }
    for (let i = 0; i < 60; i++) { // glints, backwards
      const x = mono(.5), f = r.pick([1200, 1350, 1500, 1800, 2250]);
      ring(x, 0, f, r.range(.1, .4), .05 * r());
      pan(out, reverse(x), r() * T, 1, r.range(-1, 1), true);
      if (i % 20 === 19) yield;
    }
    return yield* finishInSlices(out, -23, true);
  },
  // Through it. All the noise in the world, a pressure in the ears, and then the ears of somebody waking up.
  'portal.enter': function* (r) {
    const T = 5.2, out = stereo(T), over = 1.35, pull = table([[1, 1], [2, .4], [3, .2]]);
    for (const ch of out) {
      const n = white(mono(T), r);
      yield;
      sweep(n, t => t < over ? 160 * (9000 / 160) ** ((t / over) ** 1.3) : 60 + 8000 * Math.exp(-(t - over) * 7.5), .8, 'lp');
      yield;
      shape(n, t => t < over ? .12 + 1.1 * (t / over) ** 1.8 : 1.2 * Math.exp(-(t - over) * 2.1));
      add(ch, n);
      yield;
    }
    for (const [k, side] of [[1, -.6], [1.5, .6], [2, .2], [3, -.3]]) {
      const x = mono(2.2);
      osc(x, pull, t => 75 * k * 2 ** smooth(0, over, t), t => .20 / k ** .4 * (t < over ? (t / over) ** 1.5 : Math.exp(-(t - over) * 6)));
      pan(out, x, 0, 1, side);
      yield;
    }
    const thump = mono(1);
    osc(thump, SINE, t => 42 + 60 * Math.exp(-t * 20), t => Math.min(1, t / .004) * Math.exp(-6 * t));
    pan(out, thump, over, 1.2, 0);
    for (const [f, side, gain] of [[2400, -.5, .02], [2403, .5, .02], [4797, .1, .008]]) { // ringing ears
      const x = mono(T - over);
      osc(x, SINE, f, t => gain * smooth(0, .5, t) * (1 - smooth(1.2, 3.6, t)));
      pan(out, x, over, 1, side);
      yield;
    }
    for (const ch of out) fade(ch, .01, 1);
    return yield* finishInSlices(out, -15);
  },

  // --- home ----------------------------------------------------------------------------------------------------------
  // The last two bars of the tune, on a real piano in the next room, with every note present.
  'home.arrive': function* (r) {
    const T = 9.5, x = mono(T), last = [note('D', 3) / 2, note('D', 3), note('A', 3), note('Fs', 4), note('A', 4), note('D', 5)];
    const score = [ // [seconds, Hz, touch]
      [1.1, note('E', 5), .5], [1.1, note('A', 3), .34], [1.16, note('G', 3), .26], [2.75, note('Cs', 4), .44], [2.78, note('E', 4), .24],
      ...last.map((f, i) => [3.75 + i * .055, f, [.42, .34, .30, .36, .28, .52][i]]),
    ];
    strike(x, .02, [[92, .12, .8], [168, .09, .7], [345, .06, .5], [1100, .03, .3]], .0016, .16, r, .03); // a door, behind you
    for (const [at, f, touch] of score) yield* piano(x, at, f, r, touch, 1.15);
    filter(x, 'lp', 2100, .6, 'peak', 420, .8, 3);
    fade(x, .001, 2.4);
    const out = stereo(T);
    add(out[0], x, 0, .8);
    add(out[1], x, .0007, .9);
    yield;
    return yield* finishInSlices(out, -23);
  },
  'home.rain': function* (r) {
    const T = 9.7, out = stereo(T), drop = mono(.03);
    for (const ch of out) {
      white(ch, r);
      yield;
      filter(ch, 'hp', 420, .5, 'peak', 1700, .5, 4, true);
      yield;
      filter(ch, 'lp', 4200, .5, 'lp', 9000, .6, true);
      yield;
      const ease = wander(r, 2.2, [1, 2, 3, 5]);
      shape(ch, (_, u) => ease(u));
      yield;
    }
    for (let i = 0; i < 700; i++) {
      drop.fill(0);
      ring(drop, 0, r.range(1400, 5200), r.range(.003, .016), .5 * r() ** 3);
      pan(out, drop, r() * T, 1.4, r.range(-1, 1), true);
      if (i % 350 === 349) yield;
    }
    return yield* finishInSlices(out, -39, true);
  },
  ...takes('home.drip', 4, r => {
    const x = mono(.35), n = r.int(1, 2);
    for (let j = 0; j < n; j++) {
      const f = r.range(820, 1750), at = Math.round((.004 + j * r.range(.07, .13)) * SR);
      for (let k = 0, phase = 0; at + k < x.length; k++) {
        const t = k / SR;
        phase += f * (1 + .55 * (1 - Math.exp(-t * 40))) / SR;
        x[at + k] += Math.sin(TAU * phase) * Math.exp(-t * 46) * Math.min(1, t / .0012) * .6 ** j;
      }
    }
    return finish(fade(x, .001, .05), -41);
  }),
  // The refrigerator hums F sharp. It is the note the building was waiting for.
  'home.fridge': function* (r) {
    const T = 8, f = note('Fs', 2), x = mono(T);
    osc(x, table([[1, .7], [2, 1, 1], [3, .35], [4, .22, 2], [6, .08]]), f, 1);
    yield;
    osc(x, table([[1, .8], [2, .3]]), f / 2, .3);
    const n = white(mono(T), r);
    yield;
    filter(n, 'bp', 280, .6, 'lp', 700, .6, true);
    add(x, n, 0, .35);
    shape(x, (_, u) => 1 + .05 * Math.sin(TAU * 3 * u));
    yield;
    return yield* finishInSlices(x, -47, true);
  },
  'home.clock': r => {
    const x = mono(2), tick = [[640, .035, .7], [1180, .03, 1], [2050, .02, .8], [3700, .01, .5], [5600, .006, .3]];
    strike(x, .02, tick, .0003, 1, r, .01);
    strike(x, .029, tick, .0002, .22, r, .03);
    strike(x, 1.02, retuned(tick, .86), .00035, .9, r, .01);
    strike(x, 1.031, tick, .0002, .2, r, .03);
    return finish(x, -43, true);
  },
  // Birds a garden or two away: short flute phrases that bend, a scratchy ending, never the same order.
  ...takes('home.bird', 5, function* (r, i) {
    const x = mono(2.3), whistle = table([[1, 1], [2, .10]]);
    const sing = (at, seconds, f0, f1, bend, amp, trill = 0) => {
      const hz = t => lerp(f0, f1, t / seconds) + bend * Math.sin(Math.PI * t / seconds) + trill * Math.sin(TAU * 28 * t);
      osc(x, whistle, hz, t => amp * Math.sin(Math.PI * Math.min(1, t / seconds) ** .8) ** 1.3, { at, dur: seconds });
    };
    let t = .02;
    if (i < 3) { // a blackbird
      for (let k = 0, n = r.int(3, 6); k < n; k++) {
        const d = r.range(.09, .26), f = r.pick([1800, 2025, 2250, 2400, 2700, 3000]);
        sing(t, d, f, f * r.range(.88, 1.14), r.range(-260, 320), r.range(.6, 1));
        t += d + r.range(.02, .09);
      }
      for (let k = 0, n = r.int(4, 8); k < n; k++, t += .045) sing(t, .035, r.range(4200, 6400), r.range(3800, 6800), 0, .22, 500);
    } else { // something smaller
      for (let k = 0, f = r.range(4300, 5200), n = r.int(6, 11); k < n; k++) {
        sing(t, .07, f, f * .82, 500, .5);
        t += r.range(.10, .14);
        f *= r.range(.97, 1.02);
      }
    }
    yield;
    return finish(filter(fade(x, .001, .1), 'lp', 6500, .5), -42);
  }),
};

/** A cascade on a split-flap board: `count` cells, each turning through a few leaves, all started within a moment of one
 *  another, finishing one by one. Mixed on demand from the baked leaves, so no two are the same. leaves: Float32Array[] */
export function cascade(count, r, leaves) {
  const cells = clamp(count | 0, 1, 140), falls = [];
  let end = 0;
  for (let c = 0; c < cells; c++) {
    const from = .02 + (cells > 1 ? .5 * r() ** 1.5 : 0), rate = r.range(15.5, 18.5);
    const n = Math.max(1, Math.round((cells < 4 ? 3 : 4) + 24 * r() ** 2.1)), side = r.range(-.7, .7), gain = r.range(.45, 1);
    for (let i = 0; i < n; i++) {
      const landing = i === n - 1 ? 1.5 : 1;
      falls.push([from + i / rate + r.range(-.004, .004), side, gain * landing * r.range(.7, 1)]);
    }
    end = Math.max(end, from + n / rate);
  }
  const out = stereo(end + .12), level = 1.9 / Math.sqrt(8 + cells * .45);
  for (const [at, side, gain] of falls) pan(out, leaves[r.int(0, leaves.length - 1)], at, gain * level, side);
  return out;
}
