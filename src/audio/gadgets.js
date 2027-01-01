// What was left lying about, and the machines along the walls: paper, a receiver and its hook, polite beeps, a printer, water on
// steel, a door, a cable that has come loose. Recipes like those in things.js; shots.js says when they sound and how loud,
// telephone.js has what is held against the ear.
import { SR, TAU, HUM, note, mono, stereo, white, pink, filter, bodyInSlices, sweep, shape, ring, strike, puff, add, pan, fade, finish,
  finishInSlices, scale, table, osc, SINE, warm, smooth, clamp, lerp, bump, takes, unsteady, retuned, peakOf } from './dsp.js';
import { TUNE } from './things.js';
import { wander } from './air.js';

/** When things happen inside them, seconds from the start. shots.js passes these on, so that a picture can be cut to them. */
export const PRINT = { cut: 2.3 };
export const KNOCK = { mine: [.04, .31, .57], answer: 2.95, gap: .5 }; // three of yours, a silence, and then theirs, slowly enough to count

// --- paper ---------------------------------------------------------------------------------------------------------
/** A sheet in somebody's hands. Paper has no voice of its own: it is creases giving way, each of them a tiny burst of noise with a
 *  colour of its own, a great many small ones and a few that are not (their sizes follow a power law, which is why a crumpled
 *  sheet never sounds like a steady noise). haste(seconds): how fast the hands are going, 0..1; they are never quite still.
 *  flaps [[seconds, force], …]: a whole panel falls open, and pushes the air in front of it. from, to: Hz; newsprint is soft and
 *  dull, a coated sheet is neither. rub: dry fingers, whose own colour is `hand`. */
export function* sheet(r, T, haste, flaps, { from = 950, to = 10500, rub = .17, hand = 2700, air = .8 } = {}) {
  const x = mono(T + .2), grip = unsteady(Math.round(T * SR), 55, r), fingers = white(mono(T), r);
  const busy = t => Math.min(1, haste(t) + .18 * smooth(0, .05, t) * (1 - smooth(T * .8, T, t)));
  for (let t = .002, i = 0; t < T; t += .0011 * r.range(.3, 1.8), i++) {
    if (i % 260 === 259) yield;
    const h = busy(t);
    if (r() > h * .9) continue;
    const size = Math.min(.42, .04 * (1 - r()) ** -.8) * h, f = from * (to / from) ** r();
    if (r() < .85) crease(x, t, f, r.range(.0006, .0035), size * 2.4, r);
    else {
      ring(x, t, f, r.range(.0007, .003), size);
      ring(x, t, f * r.range(1.4, 2.3), r.range(.0005, .0016), size * .7);
    }
    ring(x, t + .0004 * r(), r.range(230, 640), r.range(.005, .011), size * .04); // the panel on either side of it
  }
  yield;
  filter(fingers, 'bp', hand, .5, 'lp', hand * 2.4, .6);
  for (let i = 0; i < fingers.length; i++) fingers[i] *= .25 + .75 * Math.abs(grip(i));
  shape(fingers, t => rub * busy(t));
  add(x, fingers);
  yield;
  for (const [at, force] of flaps) {
    puff(x, at, .016, .12, .95 * force * air, r, ['lp', 240, .8, 'hp', 55, .7]);
    strike(x, at + .014, [[112, .07, 1], [196, .055, .8], [331, .04, .65], [548, .026, .5], [905, .016, .45]], .0016, .5 * force * air, r, .08);
    puff(x, at + .012, .003, .04, .3 * force, r, ['bp', hand * .8, .5]);
  }
  return x;
}
/** One snap: n samples of noise between two low-passes, dying away at once. */
function crease(x, t, hz, seconds, amp, r) {
  const n = Math.round(seconds * SR), from = Math.round(t * SR), k = Math.min(1, TAU * hz / SR);
  for (let i = 0, high = 0, low = 0; i < n && from + i < x.length; i++) {
    high += k * (r() * 2 - 1 - high);
    low += .12 * (high - low);
    x[from + i] += (high - low) * amp * Math.exp(-5 * i / n);
  }
}
/** One stroke of a ballpoint. The ball is quiet; what one hears is the paper, which is a small sounding board, and the grain of
 *  it going by faster and slower as the hand goes round. */
function stroke(r) {
  const T = .46, x = mono(T), grain = unsteady(x.length, 300, r), ball = white(mono(T), r), turn = r.range(0, TAU);
  const pace = t => smooth(0, .03, t) * (1 - smooth(.38, .43, t)) * (.4 + .6 * Math.sin(TAU * 5.4 * t + turn) ** 2);
  filter(ball, 'bp', 3100, .6, 'hp', 500, .7, 'lp', 7800, .6);
  for (let i = 0; i < ball.length; i++) ball[i] *= 1.5 * Math.abs(grain(i));
  shape(ball, t => pace(t) ** 1.4);
  for (const [f, q, g] of [[410, 3, 1.1], [860, 4, .8], [1480, 4, .5]]) add(x, filter(Float32Array.from(ball), 'bp', f, q), 0, g);
  add(x, ball, 0, .8);
  strike(x, .006, [[330, .03, 1], [720, .02, .8], [1900, .01, .7], [3600, .005, .5]], .0006, .12, r, .08); // put down …
  strike(x, .425, [[380, .02, 1], [1100, .012, .7], [2900, .006, .6]], .0005, .05, r, .08); // … and lifted
  return finish(fade(x, .001, .02), -35);
}

// --- small parts ---------------------------------------------------------------------------------------------------
/** A receiver: a hollow handle of hard plastic with something heavy in either end. */
const HANDLE = [[286, .034, 1], [507, .03, .9], [841, .024, .9], [1370, .018, .8], [2290, .012, .8], [3750, .007, .6]];
/** The hook is a sprung lever of steel. */
const HOOK = [[1180, .03, .6], [1960, .026, 1], [3140, .02, .9], [4870, .013, .6]];
/** The bells of a telephone that is hung up too quickly. The same two that ring in the rotunda. */
const GONGS = [[1064, 1.0, 1], [1330, .8, .8], [1724, .5, .3], [2155, .4, .25]];
const CABINET = [[168, .05, .9], [322, .045, 1], [641, .032, .8], [1190, .022, .7], [2080, .014, .6], [3430, .009, .5]];
/** What comes out of a loudspeaker the size of a coin. */
const small = x => filter(x, 'hp', 430, .8, 'peak', 1700, 1.1, 4, 'lp', 5600, .7);
/** Every machine in the building speaks in the key of its lights (see dsp.js). Level in and out over a few milliseconds: a
 *  beep that begins with a click is an alarm, one that does not is a courtesy. */
const beep = (x, at, seconds, hz, partials, amp, ease = .006) =>
  osc(x, table(partials), hz, t => amp * smooth(0, ease, t) * (1 - smooth(seconds - ease * 1.5, seconds, t)), { at, dur: seconds + .01 });
/** The flex of a payphone is a steel hose: it swings, and its rings knock on one another. */
function flex(x, r, at, n, amp) {
  for (let i = 0; i < n; i++, at += r.range(.025, .07), amp *= .8)
    strike(x, at, [[2380, .02, 1], [3710, .014, .8], [5620, .008, .5], [420, .02, .4]], .0002, amp * r.range(.5, 1), r, .12);
}
/** A drop, or a bubble, which is the same thing the other way round: a note that rises while it dies. */
function drop(x, at, hz, life, amp, bend = .5) {
  const from = Math.round(at * SR), n = Math.min(x.length - from, Math.ceil(life * 1.6 * SR));
  for (let i = 0, phase = 0; i < n; i++) {
    const t = i / SR;
    phase += hz * (1 + bend * (1 - Math.exp(-t * 40))) / SR;
    x[from + i] += amp * Math.sin(TAU * phase) * Math.min(1, t / .0008) * Math.exp(-4.6 * t / life);
  }
}

export const GADGET_RECIPES = {
  // --- in the hand -------------------------------------------------------------------------------------------------
  // A sheet almost as wide as your arms: found by its corner, opened, opened again, and pulled straight. It lies still after .4 s (ui/map.js), and
  // paper that lies still says nothing.
  'map.up': function* (r) {
    const haste = t => .4 * bump(t, .04, .03) + .85 * bump(t, .13, .05) + bump(t, .26, .06) + .95 * bump(t, .40, .045) + .2 * smooth(.40, .46, t) * (1 - smooth(.50, .72, t));
    const x = yield* sheet(r, .76, haste, [[.14, .55], [.27, .9], [.39, .7]]);
    strike(x, .40, [[240, .05, 1], [515, .034, 1], [1130, .02, .9], [2350, .01, .8]], .0008, .3, r, .06); // taut
    return yield* finishInSlices(filter(fade(x, .002, .12), 'hp', 70, .7, 'lp', 10500, .6), -28);
  },
  // Folded up again, along the creases it has, and patted flat.
  'map.down': function* (r) {
    const haste = t => .9 * bump(t, .13, .09) + .85 * bump(t, .42, .09) + .6 * bump(t, .66, .06) + .1 * (1 - smooth(.7, 1, t));
    const x = yield* sheet(r, 1, haste, [[.12, .7], [.42, .5]], { rub: .22, hand: 2300 });
    for (const [at, seconds, g] of [[.25, .09, .5], [.53, .11, .65]]) { // a thumb along the crease
      const thumb = white(mono(seconds), r);
      sweep(thumb, t => 2200 + 2600 * t / seconds, 1.1, 'bp');
      add(x, shape(thumb, (_, u) => Math.sin(Math.PI * u) ** 1.5), at, g * .3);
    }
    yield;
    for (const [at, g] of [[.74, .5], [.87, .28]]) {
      strike(x, at, [[128, .05, 1], [236, .04, .8], [420, .028, .5], [800, .016, .3]], .0028, g, r, .06);
      puff(x, at, .002, .03, g * .4, r, ['bp', 1700, .5]);
    }
    return yield* finishInSlices(filter(fade(x, .002, .12), 'hp', 70, .7, 'lp', 9500, .6), -29);
  },
  // Newsprint: twelve soft pages that slide over one another.
  'paper.up': function* (r) {
    const haste = t => .7 * bump(t, .09, .06) + bump(t, .27, .08) + .6 * bump(t, .45, .06);
    const x = yield* sheet(r, .58, haste, [[.3, .5]], { from: 700, to: 6500, rub: .3, hand: 1900 });
    return yield* finishInSlices(filter(fade(x, .002, .1), 'hp', 80, .7, 'lp', 6500, .6), -30);
  },
  'paper.down': function* (r) {
    const haste = t => .5 * bump(t, .06, .05) + .9 * bump(t, .17, .035) + .3 * smooth(.18, .2, t) * (1 - smooth(.22, .46, t));
    const x = yield* sheet(r, .48, haste, [[.14, .8]], { from: 650, to: 6000, rub: .25, hand: 1700 });
    strike(x, .165, [[84, .07, 1], [147, .055, .8], [262, .035, .5]], .0045, .4, r, .06); // the seat underneath
    return yield* finishInSlices(filter(fade(x, .002, .1), 'hp', 60, .7, 'lp', 6000, .6), -30);
  },
  ...takes('pen', 3, stroke),
  // A motor no larger than a pea, with its weight on one side, and the loose case around it. It turns at F sharp: whoever is
  // calling is calling from home.
  'buzz': function* (r) {
    const T = .62, x = mono(T), hz = note('Fs', 3), speed = t => hz * smooth(-.03, .07, t) * (1 - .55 * smooth(.42, .56, t));
    const level = t => smooth(0, .05, t) * (1 - smooth(.43, .55, t)) * (1 + .12 * Math.sin(TAU * 13 * t)), loose = white(mono(T), r);
    yield;
    osc(x, table([[1, .7], [2, 1, 1], [3, .55, .4], [4, .5, 2], [5, .25], [6, .28, 1], [8, .14], [10, .07, 2]]), speed, t => .5 * level(t));
    yield;
    filter(loose, 'bp', 1900, .7, 'lp', 4200, .6);
    yield;
    for (let i = 0, p = 0; i < loose.length; i++) {
      const t = i / SR;
      p = (p + speed(t) / SR) % 1;
      loose[i] *= level(t) * Math.exp(-p * 9);
    }
    yield;
    add(x, loose, 0, .5);
    return finish(filter(fade(x, .002, .04), 'hp', 110, .7, 'peak', 560, 1, 4, 'lp', 2600, .6), -29);
  },
  // A screenful of news for somebody with time to read it: thirty letters a second, in words, on three lines.
  ...takes('typing', 2, r => {
    const x = mono(.86);
    for (let t = .01, left = r.int(2, 6), line = 0; t < .78; t += .0285) {
      if (left-- === 0) {
        left = r.int(2, 7);
        if (r() > .32 || line > 2) continue;
        line++;
        ring(x, t, 800, .016, .34); // a new line
        ring(x, t, 1600, .007, .2);
        continue;
      }
      const a = r.range(.55, 1);
      ring(x, t, 2000 * r.range(.992, 1.008), .0055, .34 * a);
      ring(x, t, 4000, .002, .16 * a);
      ring(x, t, 640, .006, .1 * a);
    }
    return finish(small(fade(x, .001, .03)), -36);
  }),
  // A fingertip on a paper cup, on a shoe, on the frame of somebody's glasses.
  ...takes('touch.hard', 3, (r, i) => {
    const x = mono(.3), body = [[[520, .03, 1], [1180, .02, .9], [2450, .011, .6], [4300, .005, .35]], [[690, .036, 1], [1580, .026, .8], [3300, .013, .5], [5200, .006, .25]],
      [[880, .018, 1], [2100, .013, .9], [3900, .008, .6], [340, .02, .5]]][i];
    strike(x, .004, body, .0009, .8, r, .05);
    strike(x, .004 + r.range(.05, .08), body, .0012, .28, r, .07);
    puff(x, .012, .02, .09, .05, r, ['bp', 2600, .6]);
    return finish(fade(x, .001, .05), -34);
  }),
  // Wool, leather, a folded umbrella.
  ...takes('touch.soft', 3, function* (r) {
    const x = white(mono(.42), r), fold = unsteady(x.length, 42, r);
    yield;
    filter(x, 'hp', 320, .7, 'bp', 1150, .35, 'lp', 3600, .6);
    for (let i = 0; i < x.length; i++) x[i] *= Math.sin(Math.PI * (i / x.length) ** .7) ** 2 * (.25 + .75 * Math.abs(fold(i)));
    return finish(fade(x, .01, .05), -36);
  }),

  // --- a telephone -------------------------------------------------------------------------------------------------
  'handset.up': r => {
    const x = mono(.75);
    puff(x, .004, .012, .05, .16, r, ['bp', 2100, .6]); // plastic along steel
    strike(x, .05, HANDLE, .0006, .5, r, .04);
    strike(x, .085, HOOK, .00025, .62, r, .04); // the lever comes up, and meets its stop
    strike(x, .112, HOOK, .0003, .3, r, .05);
    strike(x, .086, CABINET, .0012, .4, r, .04);
    strike(x, .088, GONGS, .0006, .02, r, .0006);
    flex(x, r, .19, 6, .2);
    return finish(fade(x, .0005, .12), -29);
  },
  'handset.down': r => {
    const x = mono(1.5);
    flex(x, r, .004, 2, .08);
    strike(x, .05, HANDLE, .00045, .75, r, .04); // one end, and then the other
    strike(x, .103, HANDLE, .0004, 1, r, .05);
    strike(x, .104, CABINET, .001, 1, r, .04);
    strike(x, .118, HOOK, .00025, .55, r, .04);
    strike(x, .119, GONGS, .0005, .055, r, .0006); // it is a good bell, and nobody meant to ring it
    flex(x, r, .22, 5, .16);
    return finish(fade(x, .0005, .4), -25);
  },
  // Everything on the line is baked at 8 kHz, which is all a telephone has ever needed.
  // The tone that says go on: 350 and 440 Hz, as in every British house. One second of it, and round again.
  'line.tone': r => {
    const x = mono(1);
    osc(x, SINE, 350, .5);
    osc(x, SINE, 440, .5);
    osc(x, table([[3, .5], [5, .3, 1], [7, .2, 2]]), HUM, .012);
    add(x, filter(white(mono(1), r), 'bp', 1500, .4, true), 0, .012);
    return finish(x, -28, true);
  },
  // A very long wire with nobody on it. Hiss, the hum of the exchange (what gets through of it), dirt in the contacts, and
  // somewhere along the way a selector counting out another number.
  'line.noise': function* (r) {
    const T = 8, x = white(mono(T), r);
    filter(x, 'bp', 1300, .35, true);
    shape(x, (_, u) => .05 + .012 * Math.sin(TAU * u) + .008 * Math.sin(TAU * 3 * u + 1));
    yield;
    osc(x, table([[3, 1], [4, .35, 2], [5, .8, 1], [6, .2], [7, .5, 2], [9, .3], [11, .2, 1], [13, .1]]), HUM, .022);
    for (let i = 0; i < 46; i++) { // crackle: mostly single, now and then a handful
      const at = r() * T, n = r() < .2 ? r.int(3, 7) : 1;
      for (let k = 0; k < n; k++) ring(x, at + k * r.range(.004, .03), r.range(700, 3000), r.range(.0008, .003), .5 * (1 - r()) ** -.4 * r.range(.1, .35), r() * 6, true);
    }
    for (const [from, digit] of [[1.3, 3], [2.2, 1], [3, 4], [5.9, 3], [6.8, 1]]) // ten pulses a second. It is always the same number
      for (let k = 0; k < digit; k++) strike(x, from + k * .1, [[460, .008, .7], [1240, .006, 1], [2300, .003, .7]], .0003, .07, r, .05, true);
    yield;
    return yield* finishInSlices(x, -46, true);
  },
  // A relay in the exchange makes up its mind.
  'line.click': r => {
    const x = mono(.14), relay = [[390, .016, .8], [870, .012, 1], [1650, .008, .9], [2700, .004, .6]];
    strike(x, .002, relay, .0002, 1, r, .05);
    strike(x, .031, relay, .0003, .45, r, .08);
    ring(x, .002, 320, .03, .4);
    return finish(fade(x, .0005, .03), -27);
  },

  // --- machines ----------------------------------------------------------------------------------------------------
  // Three octaves above the hum: the check-in machine agrees with the building. A fingertip on glass, and a small yes.
  'key': r => {
    const x = mono(.34), finger = mono(.34);
    beep(x, .028, .085, HUM * 8, [[1, 1], [2, .16, 1], [3, .07]], .5, .009);
    ring(x, .105, HUM * 8, .11, .10); // it is let down gently
    small(x);
    strike(finger, .003, [[188, .03, 1], [431, .022, .7], [1020, .01, .3]], .002, .16, r, .05);
    return finish(fade(add(x, finger), .001, .05), -31);
  },
  // Good: the D above it. Not good: twice the C sharp, which is the one note of the scale that the lights do not get along with.
  'scan.ok': r => {
    const x = mono(.42);
    beep(x, .012, .15, note('D', 6), [[1, 1], [2, .5, 1], [3, .22], [4, .1]], .5, .003);
    ring(x, .158, note('D', 6), .07, .12);
    ring(x, .004, 3200, .004, .1);
    return finish(small(fade(x, .001, .06)), -28);
  },
  'scan.no': r => {
    const x = mono(.68), buzzer = [[1, 1], [2, .35, 1], [3, .55], [4, .2], [5, .36], [7, .22], [9, .12]];
    for (const at of [.012, .262]) beep(x, at, .17, note('Cs', 4) / 2, buzzer, .5, .004);
    return finish(small(fade(x, .001, .06)), -28);
  },
  // Thermal paper: a stepping motor that takes one step for every row of dots, a little faster over the empty ones, its
  // gears, and the paper hissing out past the edge of the cutter. Then the blade.
  'printer': function* (r) {
    const T = 2.95, x = mono(T), { cut } = PRINT, hz = note('D', 5);
    // [from, to, pace]: the machine thinks between two paragraphs
    const runs = [[.05, .31, 1.25], [.37, .66, 1], [.69, .97, 1], [1.02, 1.13, 1.25], [1.17, 1.66, 1], [1.69, 1.93, 1], [1.97, 2.2, 1.35]];
    const gear = table([[1, .5], [2, 1, 1], [3, .35], [4, .5, 2], [6, .22], [8, .14, 1], [11, .06]]), rows = unsteady(x.length, 46, r);
    for (const [from, to, pace] of runs) {
      const t1 = to - from;
      osc(x, gear, t => hz * pace * smooth(-.02, .025, t) * (1 - .3 * smooth(t1 - .02, t1, t)), t => .3 * smooth(0, .012, t) * (1 - smooth(t1 - .015, t1, t)), { at: from, dur: t1 });
      strike(x, from, CABINET, .0008, .22, r, .05);
      strike(x, to, CABINET, .001, .16, r, .05);
    }
    yield;
    for (let i = 0; i < x.length; i++) x[i] *= .7 + .6 * Math.abs(rows(i)); // some rows are darker than others, and take longer
    const y = yield* bodyInSlices(x, CABINET.map(([f, , g]) => [f * 1.2, 4, g])), hiss = white(mono(T), r);
    add(y, x, 0, .25);
    filter(hiss, 'bp', 4600, .5, 'hp', 1500, .7);
    yield;
    const sliding = t => runs.reduce((sum, [from, to, pace]) => sum + (t > from && t < to ? pace * smooth(0, .03, t - from) * smooth(0, .03, to - t) : 0), 0);
    shape(hiss, sliding);
    add(y, hiss, 0, .075);
    for (let i = 0; i < 46; i++) ring(y, r.range(.3, 2.2), r.range(1500, 5200), r.range(.002, .006), .035 * r()); // it curls
    yield;
    // The cut: a small motor winds up, the blade goes across, and comes back to where it lives.
    osc(y, table([[1, 1], [2, .5], [3, .5, 1], [5, .2]]), t => 330 + 900 * t, t => .16 * smooth(0, .02, t) * (1 - smooth(.06, .075, t)), { at: cut - .07, dur: .08 });
    strike(y, cut, retuned(CABINET, 1.3), .00035, 1.1, r, .04);
    strike(y, cut + .002, [[2650, .03, 1], [4120, .022, .9], [6350, .012, .6]], .00008, .5, r, .04);
    puff(y, cut - .012, .008, .03, .3, r, ['bp', 5200, .6]); // paper, all the way across
    strike(y, cut + .125, retuned(CABINET, 1.2), .0006, .45, r, .05);
    for (let i = 0; i < 9; i++) ring(y, cut + .14 + .16 * r(), r.range(900, 3600), .005, .06 * r()); // and the end of it drops
    return yield* finishInSlices(filter(fade(y, .002, .2), 'hp', 120, .7), -27);
  },
  // Spring, drawer, coins. Somebody once put a cloth over the bell.
  'till': function* (r) {
    const x = mono(1.5), stop = .36, tray = [[92, .15, 1], [171, .12, .9], [334, .085, .8], [690, .05, .7], [1480, .028, .55], [2900, .014, .4]];
    strike(x, .008, CABINET, .0004, .8, r, .04);
    strike(x, .03, retuned(HOOK, .8), .0002, .45, r, .04);
    for (const [ratio, t60, a] of [[1, .28, 1], [1.62, .18, .5], [2.44, .13, .6], [3.61, .09, .5], [4.93, .06, .35], [6.7, .035, .25]])
      for (const pair of [.999, 1.0013]) ring(x, .034, note('D', 6) * ratio * pair, t60, .19 * a); // under the cloth it is still a bell
    const rails = white(mono(stop), r);
    filter(rails, 'bp', 340, .6, 'lp', 1700, .6);
    shape(rails, (_, u) => .6 * smooth(0, .25, u) * (.6 + .8 * u));
    add(x, rails, .03);
    for (let i = 0; i < 15; i++) strike(x, .05 + (stop - .06) * i / 15 * r.range(.94, 1.06), [[780, .012, 1], [1620, .008, .8]], .0006, .1 * r.range(.5, 1), r, .1); // ball bearings
    yield;
    strike(x, stop, tray, .0011, 1.1, r, .04);
    strike(x, stop + .045, tray, .0016, .3, r, .05);
    for (let i = 0; i < 50; i++) { // a few coins slide all the way; the rest arrive a little later than the drawer
      const late = i < 6 ? r.range(-.3, -.03) : .004 + .2 * r() ** 2, f = r.range(2900, 5600), a = (i < 6 ? .05 : .18 * (1 - r()) ** .8) * Math.exp(-Math.max(0, late) * 9);
      for (const [ratio, g] of [[1, 1], [1.52, .8], [2.31, .6], [3.17, .35]]) ring(x, stop + late, f * ratio * r.range(.99, 1.01), r.range(.03, .1), a * g);
    }
    yield;
    return yield* finishInSlices(filter(fade(x, .0005, .25), 'hp', 45, .7), -24);
  },
  // A button like a door handle, a valve behind it, and an arc of water that lands on sheet steel. Water is bubbles: each of them rings
  // at a note of its own size, and without them it would only be a noise. For a moment somebody's mouth is in the way. The plate
  // under it all hums along, and the drain has the last word.
  'drink': function* (r) {
    const T = 3, on = .1, off = 2.02, x = mono(T), jet = white(mono(T), r), uneven = wander(r, 2, [5, 8, 13, 21]);
    const flow = t => smooth(on, on + .12, t) * (1 - smooth(off, off + .13, t)) * (1 - .62 * smooth(.7, .8, t) * (1 - smooth(1.5, 1.62, t)));
    filter(jet, 'hp', 700, .6, 'bp', 2600, .35, 'lp', 7200, .6);
    yield;
    shape(jet, t => .5 * flow(t - .09) * uneven(t / T)); // it takes a moment to come down
    yield;
    for (let i = 0, t = on + .1; t < off + .16; t += .0042 * r.range(.1, 1.9), i++) {
      if (i % 120 === 119) yield;
      const f = 400 * (4400 / 400) ** (r() ** .8);
      drop(x, t, f, .006 + 7 / f, .2 * (1 - r()) ** -.35 * flow(t - .09), .25);
    }
    for (let i = 0; i < 26; i++) drop(x, r.range(.5, 2.75), r.range(190, 460), r.range(.03, .07), .2 * r() * (i % 3 ? 1 : 1.8), .9); // the drain
    for (const [at, f, a] of [[2.27, 1480, .22], [2.38, 1130, .16], [2.61, 1710, .13]]) drop(x, at, f, .03, a, .5); // and the last of it
    yield;
    add(jet, x, 0, .5);
    const basin = yield* bodyInSlices(jet, [[318, 7, .7], [522, 9, .8], [874, 11, .7], [1390, 12, .6], [2240, 12, .5]]);
    add(x, jet, 0, .2);
    add(x, basin, 0, .9);
    yield;
    strike(x, .006, CABINET, .0012, .5, r, .04); // the button …
    puff(x, .04, .01, .07, .1, r, ['hp', 2400, .7]);
    strike(x, off, [[74, .12, 1], [139, .1, .8], [263, .07, .5]], .004, .34, r, .03); // … and the pipe, when it is let go
    strike(x, off + .012, CABINET, .0009, .3, r, .05);
    return yield* finishInSlices(filter(fade(x, .002, .2), 'hp', 55, .7), -27);
  },

  // --- a door ------------------------------------------------------------------------------------------------------
  // On this side one hears the knuckle as well; what comes from the other side is only the door.
  ...takes('knock.near', 3, r => knock(r, .0004, true)),
  ...takes('knock.far', 3, r => knock(r, .0009, false)),

  // --- a cable -----------------------------------------------------------------------------------------------------
  // Mains, through a contact that is not quite one. The arc goes out and strikes again with every half wave, so even the spitting
  // is a hundred to the second. It tries three times, finds something, and has nothing left.
  'charge.arc': function* (r) {
    const T = 1.15, x = mono(T), spit = white(mono(T), r), harsh = table(Array.from({ length: 40 }, (_, i) => [i + 1, (i + 1) ** -.7 * Math.exp(-i / 24), i * i * .37]));
    yield;
    const sparks = [[.03, .04, .6], [.12, .02, .5], [.19, .06, .7], [.33, .17, 1], [.61, .03, .45], [.79, .015, .3]], held = mono(T); // [seconds, for how long, size]
    for (const [at, n, a] of sparks) held.fill(a, Math.round(at * SR), Math.round((at + n) * SR));
    osc(x, harsh, HUM, t => .16 * smooth(.01, .05, t) * (1 - smooth(.5, .72, t)));
    for (let i = 0; i < x.length; i++) x[i] *= .3 + .9 * held[i];
    yield;
    filter(spit, 'hp', 1900, .7, 'lp', 9500, .6);
    for (let i = 0; i < spit.length; i++) spit[i] *= held[i] * Math.exp(-((i * HUM / SR) % 1) * 7);
    yield;
    add(x, spit, 0, .5);
    for (const [at, n, a] of sparks) {
      ring(x, at, r.range(5200, 7800), .0016, .7 * a);
      ring(x, at, r.range(2100, 3400), .003, .7 * a);
      strike(x, at, [[240, .04, .7], [610, .03, 1], [1400, .016, .8]], .0003, .28 * a, r, .1); // the post is hollow
      if (n > .05) ring(x, at + n, r.range(3000, 6000), .002, .5 * a);
    }
    yield;
    return yield* finishInSlices(filter(fade(x, .002, .12), 'hp', 75, .7), -24);
  },
  // What leaves. Every row of lamps that it passes joins in for a moment.
  'charge.run': function* (r) {
    const T = 3.4, x = mono(T), n = white(mono(T), r), rows = t => .55 + .45 * Math.abs(Math.sin(TAU * 1.92 * t)) ** .7; // twelve metres apart, at 46 a second
    const rich = table(Array.from({ length: 24 }, (_, i) => [i + 1, [.5, 1, .7, .6][i] ?? 1.7 / (i + 1), i * 1.7])), swell = t => smooth(0, .22, t) * (1 - smooth(2.2, 3.35, t)) * rows(t);
    yield;
    osc(x, rich, HUM, t => .4 * swell(t));
    osc(x, rich, HUM * 1.5, t => .13 * swell(t)); // the D above it
    yield;
    filter(n, 'bp', 2400, .8);
    for (let i = 0; i < n.length; i++) n[i] *= Math.exp(-((i * HUM / SR) % 1) * 8);
    yield;
    add(x, shape(n, t => .4 * swell(t) * rows(t)));
    return yield* finishInSlices(fade(x, .01, .1), -24);
  },

  // --- overhead ----------------------------------------------------------------------------------------------------
  // Something very large, very low, going over from left to right. What gives it away is the comb that slides through the roar: its own
  // echo from the roof, late by less and less, and then by more.
  'jet': function* (r) {
    const T = 7, over = 2.9, out = stereo(T), near = t => 1 / (1 + ((t - over) / (t < over ? 1.5 : 2)) ** 2);
    const level = t => near(t) ** .85 * smooth(0, .9, t) * (1 - smooth(5.2, 7, t)), ragged = unsteady(out[0].length, 9, r);
    const roar = white(mono(T), r), fans = white(mono(T), r), echo = mono(T);
    yield;
    pink(roar);
    yield;
    sweep(roar, t => 210 + 4200 * near(t) ** 1.2, .6, 'lp');
    yield;
    for (let i = 0, late = 0; i < echo.length; i++) {
      if ((i & 31) === 0) late = (.0009 + .0075 * (1 - near(i / SR)) ** .7) * SR;
      const j = Math.floor(i - late), u = i - late - j;
      if (j >= 0) echo[i] = roar[j] * (1 - u) + roar[j + 1] * u;
      if (i % 60000 === 59999) yield;
    }
    add(roar, echo, 0, .3);
    for (let i = 0; i < roar.length; i++) roar[i] *= 1 + .3 * ragged(i); // it comes in gusts
    yield;
    sweep(fans, t => 1400 * (1.24 - .46 * smooth(over - .8, over + .8, t)), 5, 'bp'); // higher coming than going
    add(roar, fans, 0, .17);
    shape(roar, level);
    yield;
    const side = t => .95 * clamp((t - over) / 1.4, -1, 1);
    for (const [c, ch] of out.entries()) {
      white(ch, r);
      filter(ch, 'lp', 90, .7, 'lp', 140, .7, 'hp', 28, .7); // what comes through the floor
      yield;
      shape(ch, t => 4 * level(t));
      add(ch, shape(Float32Array.from(roar), t => Math.sqrt((1 + (c ? 1 : -1) * side(t)) / 2)), 0, 2.6);
      yield;
    }
    for (let t = over - .9; t < over + 1.2; t += r.range(.02, .055)) { // the lamps in their frames
      const x = mono(.07);
      strike(x, .001, [[640, .03, 1], [1510, .022, .8], [2860, .012, .6], [4700, .007, .4]], .0004, .02 * r.range(.3, 1), r, .12);
      pan(out, x, t, 1, r.range(-.8, .8));
    }
    for (const ch of out) fade(ch, .05, .6);
    yield;
    return yield* finishInSlices(out, -19);
  },

  // --- somebody at home ----------------------------------------------------------------------------------------------
  // For a pair of headphones: a tap running into a full bowl, the plates going into the rack one by one, and whoever does it
  // humming what she remembers of the tune. She stops where everybody stops.
  'sink': function* (r) {
    const T = 9.4, x = mono(T), tap = white(mono(T), r), ease = wander(r, 1.6, [3, 5, 8]);
    filter(tap, 'bp', 900, .4, 'hp', 240, .7);
    yield;
    filter(tap, 'lp', 4600, .6);
    shape(tap, (t, u) => .2 * ease(u) * (1 - .72 * smooth(5.2, 5.5, t))); // turned down, to hear something
    add(x, tap);
    yield;
    for (let i = 0, t = 0; t < T - .1; t += .009 * r.range(.1, 1.9), i++) {
      if (i % 100 === 99) yield;
      const f = 240 * (2600 / 240) ** r();
      drop(x, t, f, .01 + 8 / f, .2 * (1 - r()) ** -.3 * (t > 5.4 ? .35 : 1), .35);
    }
    yield;
    const china = [[1090, .2, 1], [2480, .15, .9], [4130, .1, .7], [6050, .06, .5], [520, .03, .3]];
    for (const [at, size, g] of [[1.25, 1, .6], [1.33, 1.06, .35], [3.0, .93, .7], [3.08, 1.2, .3], [4.72, 1.1, .5], [4.79, .98, .3], [6.55, 1, .75], [6.63, 1.05, .4], [6.68, .96, .25], [8.35, .9, .5]])
      strike(x, at, retuned(china, size), .00016, 1.5 * g, r, .03);
    for (const at of [2.1, 2.17, 7.4]) strike(x, at, [[2960, .12, .7], [5230, .09, 1], [7600, .05, .6]], .0001, .4, r, .05); // a fork
    yield;
    const voice = table([[1, 1], [2, .42, 1], [3, .12, 2], [4, .05], [5, .025]]), beat = .82, held = n => (n.beat % 6 === 2 ? 1.25 : .93 * beat);
    let before = 0;
    for (const n of TUNE) { // an octave lower than the Machine has it, with her mouth closed
      if (n.lost || n.beat > 8) continue;
      const hz = n.hz / 2, from = before || hz, long = held(n), waver = t => Math.sin(TAU * 5.1 * t);
      osc(x, voice, t => lerp(from, hz, smooth(0, .09, t)) * (1 + .007 * smooth(.25, .6, t) * waver(t)),
        t => .055 * smooth(0, .07, t) * (1 - smooth(long - .18, long, t)) * (1 + .1 * waver(t + .2)), { at: .55 + n.beat * beat, dur: long });
      before = n.beat % 6 === 2 ? 0 : hz; // and takes a breath
      yield;
    }
    return yield* finishInSlices(filter(fade(x, .1, .2), 'hp', 120, .7), -26);
  },
};
/** Two sheets of steel with cardboard between them: a drum that has been told to be quiet. What is left is mostly the knock itself,
 *  short and dry, and a little of the steel. tc: how hard the knuckle is, as far as this side of the door can tell. */
function knock(r, tc, here) {
  const x = mono(.7), steel = [[147, .13, .5], [298, .15, .8], [421, .135, .7], [566, .12, 1], [765, .1, .7], [1010, .08, .9], [1390, .06, .7], [1900, .05, .8], [2640, .035, .5]];
  let life = here ? .028 : .038;
  for (const [f, a] of [[168, .35], [262, .6], [388, .9], [534, 1], [742, 1], [1015, .9], [1420, .8], [2050, .7], [2900, .5]]) {
    strike(x, .003 + .0014 * r(), [[f, life, a]], tc, 1, r, .018); // a knuckle is round: it does not arrive everywhere at once
    life *= .87;
  }
  strike(x, .003, steel, tc, .2, r, .01);
  if (here) puff(x, .003, .0006, .006, .5, r, ['bp', 2100, .6]); // the bone
  for (const [late, g] of [[.017, 1], [.029, .5]]) // the latch: it does not fit its frame quite as well as it did
    strike(x, .003 + late * r.range(.9, 1.1), [[1340, .028, 1], [2610, .018, .8], [3900, .01, .5]], .0004, (here ? .1 : .05) * g, r, .06);
  if (!here) filter(x, 'lp', 1250, .6);
  warm(scale(x, 1 / peakOf([x])), 1.6); // a door can only take so much
  return finish(filter(fade(x, .0005, .2), 'hp', 80, .7), here ? -23 : -22);
}
