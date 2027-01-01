// Feet. A step is two contacts, the heel and then the ball of the foot, and the engine plays them separately so that their
// spacing can follow the walker. Each contact is a short force pulse knocking on whatever the shoe and the floor are made
// of. Several takes of each are rendered, then varied again when they are played, so no two steps are ever the same.
import { SR, TAU, mono, strike, puff, ring, finish, fade, filter, white, shape, add, body, retuned, takes, unsteady } from './dsp.js';

/** Sand, grit, the day's dust: a few tiny hard contacts scattered after the main one. */
function grit(out, r, n, from, to, lo, hi, amp) {
  for (let i = 0; i < n; i++) ring(out, from + (to - from) * r() ** 1.6, r.range(lo, hi), r.range(.0015, .005), amp * r() ** 2, r() * 6);
}
/** Friction: a sole dragged a few centimetres. It grips and lets go, so the noise is lumpy. */
function drag(out, r, at, seconds, f, amp, hz = 55) {
  const x = white(mono(seconds), r), grip = unsteady(x.length, hz, r);
  filter(x, 'bp', f, .65, 'hp', f * .35, .7);
  for (let i = 0; i < x.length; i++) x[i] *= .35 + .65 * Math.abs(grip(i));
  shape(x, (_, u) => Math.sin(Math.PI * u ** .7) ** 1.5);
  add(out, x, at, amp);
}
function chirp(out, r, at) {
  const f = r.range(820, 1180), x = mono(.05);
  for (let i = 0, phase = 0; i < x.length; i++) {
    const u = i / x.length;
    phase += f * (1 + .28 * u + .03 * Math.sin(u * 40)) / SR;
    x[i] = (Math.sin(TAU * phase) + .4 * Math.sin(2 * TAU * phase) + .2 * Math.sin(3 * TAU * phase)) * Math.sin(Math.PI * u) ** 2;
  }
  add(out, x, at, .045);
}
/** Wood under strain lets go in tiny steps; the steps come faster than one can hear and the board makes a voice of them. */
function creak(out, r, at) {
  const x = mono(.16), rate = r.range(95, 150);
  for (let t = 0; t < .14; t += 1 / (rate * (1 + .5 * t / .14)) * r.range(.9, 1.1)) x[Math.round(t * SR)] = r.range(.5, 1);
  const y = body(x, [[430, 9, 1], [780, 10, .8], [1260, 11, .6], [2050, 9, .3]]);
  shape(y, (_, u) => Math.sin(Math.PI * u) ** 1.4);
  add(out, y, at, .5);
}
/** The same planks, hit somewhere else: every mode is stronger or weaker depending on where the foot lands. */
const elsewhere = (modes, r, least, longer = 1) => modes.map(([f, t60, a]) => [f, t60 * longer, a * r.range(least, 1.1)]);

/** lufs: how loud a firm heel is. takes: how many of each contact are baked. */
export const SURFACES = {
  // Polished stone over a void: a dry, bright knock with nothing underneath, and all the rest is the hall.
  terrazzo: {
    lufs: -24, takes: 7,
    heel(out, r) {
      strike(out, .002, [[104, .075, .62], [228, .055, .5], [405, .046, .6], [742, .038, .95], [1130, .032, .95], [1790, .024, 1.15],
        [2720, .017, 1.5], [3650, .012, 1.4], [5100, .008, 1.2], [7300, .005, .9]], .0006, 1, r, .07);
      const rocking = [[420, .03, .5], [1210, .02, .8], [2900, .011, 1]]; // and lands on its edge once more
      strike(out, .002 + r.range(.007, .015), rocking, .0006, r.range(.14, .34), r, .1);
      puff(out, .002, .0004, .008, .34, r, ['bp', 5400, .6]);
      grit(out, r, 7, .006, .07, 2800, 8800, .10);
    },
    ball(out, r) {
      strike(out, .002, [[88, .07, .55], [176, .05, .5], [322, .04, .6], [548, .034, .75], [935, .024, .8], [1580, .017, .9],
        [2600, .011, .9]], .0015, .8, r, .09);
      puff(out, .002, .0015, .02, .20, r, ['bp', 1500, .6]);
      grit(out, r, 5, .004, .05, 2500, 7500, .05);
      drag(out, r, .035, r.range(.05, .09), 3700, .10);
    },
  },
  // Carpet on underlay: no click at all, a dull push and the sound of fibres closing over the shoe.
  carpet: {
    lufs: -32, takes: 6,
    heel(out, r) {
      strike(out, .003, [[64, .11, 1], [103, .085, .8], [168, .055, .45], [262, .035, .2]], .0052, 1, r, .08);
      puff(out, .001, .007, .055, .30, r, ['lp', 620, .6, 'hp', 120, .7]);
      puff(out, .004, .012, .05, .028, r, ['bp', 2300, .6]);
    },
    ball(out, r) {
      strike(out, .003, [[72, .09, .8], [128, .06, .55], [205, .04, .25]], .0066, .7, r, .1);
      puff(out, .001, .010, .07, .24, r, ['lp', 780, .6, 'hp', 140, .7]);
      drag(out, r, .03, r.range(.08, .13), 1500, .085, 30);
    },
  },
  // Aluminium planking on a steel frame, over a drop. The panel sings, then chatters against its neighbour.
  metal: {
    lufs: -26.5, takes: 6,
    heel(out, r) {
      const size = r.range(.93, 1.07), panel = elsewhere(retuned([[86, .30, .55], [141, .34, .6], [197, .30, .6], [268, .33, .7],
        [352, .27, .6], [437, .28, .62], [561, .22, .5], [688, .2, .48], [853, .18, .6], [1046, .16, .66], [1370, .13, .7],
        [1795, .1, .8], [2440, .08, .9], [3350, .055, 1]], size), r, .35, 1.25);
      strike(out, .002, panel, .0007, .8, r, .012);
      puff(out, .002, .0004, .007, .28, r, ['bp', 4100, .7]);
      for (let i = 0, t = r.range(.018, .034), g = r.range(.2, .34); i < 4; i++, t += r.range(.011, .024), g *= .55)
        strike(out, t, panel.slice(4), .0006, g, r, .02);
    },
    ball(out, r) {
      const size = r.range(.92, 1.08), panel = elsewhere(retuned([[78, .22, .8], [134, .26, .8], [205, .24, .62], [291, .24, .55],
        [402, .2, .45], [533, .16, .46], [742, .13, .45], [1090, .09, .5], [1720, .06, .5]], size), r, .35, 1.2);
      strike(out, .002, panel, .0024, .8, r, .012);
      puff(out, .002, .0015, .018, .10, r, ['bp', 1700, .7]);
      strike(out, r.range(.02, .035), panel.slice(3), .001, .13, r, .03);
      drag(out, r, .03, .06, 3200, .06);
    },
  },
  // Studded rubber: a flat, dead tap, now and then a chirp where the sole sticks.
  rubber: {
    lufs: -29, takes: 6,
    heel(out, r) {
      strike(out, .002, [[82, .085, 1], [138, .065, .8], [243, .046, .6], [398, .032, .42], [640, .022, .3], [1050, .013, .22]], .0031, 1, r, .08);
      puff(out, .002, .002, .018, .13, r, ['bp', 1150, .6]);
      if (r.chance(.3)) chirp(out, r, .02);
    },
    ball(out, r) {
      strike(out, .002, [[94, .075, .8], [162, .055, .65], [285, .038, .45], [455, .026, .3], [760, .017, .2]], .0038, .8, r, .1);
      puff(out, .002, .003, .024, .12, r, ['bp', 1400, .55]);
      drag(out, r, .025, r.range(.05, .08), 2300, .07);
      if (r.chance(.22)) chirp(out, r, .05);
    },
  },
  // Boards on joists: hollow, tuned, warm. One in several gives a little under the weight.
  wood: {
    lufs: -26, takes: 6,
    heel(out, r) {
      const size = r.range(.94, 1.06), board = elsewhere(retuned([[91, .15, 1], [158, .135, .95], [231, .11, .8], [337, .09, .7],
        [486, .07, .7], [745, .05, .72], [1120, .035, .75], [1820, .022, .7], [2900, .013, .6]], size), r, .6);
      strike(out, .002, board, .001, 1, r, .03);
      puff(out, .002, .0005, .009, .14, r, ['bp', 3300, .6]);
      if (r.chance(.3)) creak(out, r, r.range(.03, .07));
    },
    ball(out, r) {
      const size = r.range(.94, 1.06), board = [[84, .12, .85], [149, .11, .8], [226, .085, .62], [345, .065, .5], [520, .048, .38], [840, .03, .25]];
      strike(out, .002, retuned(board, size), .0025, .8, r, .04);
      puff(out, .002, .002, .02, .09, r, ['bp', 1500, .6]);
      drag(out, r, .03, .06, 2600, .05);
    },
  },
  // Long grass, wet up to the ankle. The foot goes in through the stalks, and they close behind it; the ground gives; dew is pressed out and
  // comes back; a few stems of last year snap. Nothing in it has a note.
  grass: {
    lufs: -31.5, takes: 7,
    heel(out, r) {
      const rush = r.range(.10, .15);
      stalks(out, r, 0, rush, 1, r.range(2900, 3900));
      const down = rush * .62;
      strike(out, down, [[54, .085, 1], [86, .06, .8], [139, .04, .4]], .0085, .9, r, .1);
      puff(out, down - .004, .010, .07, .34, r, ['lp', 420, .7, 'hp', 70, .7]);
      puff(out, down + .012, .012, .05, .12, r, ['bp', r.range(820, 1150), 1.1]); // wet
      for (let i = 0, n = r.int(2, 5); i < n; i++) snap(out, r, down + r.range(0, .09), .16 * r() ** 1.5);
    },
    ball(out, r) {
      strike(out, .006, [[61, .07, .8], [104, .05, .6]], .009, .5, r, .1);
      puff(out, .002, .012, .06, .2, r, ['lp', 520, .7, 'hp', 90, .7]);
      puff(out, .02, .014, .06, .10, r, ['bp', r.range(1000, 1500), 1]);
      stalks(out, r, .02, r.range(.2, .3), .8, r.range(3300, 4600)); // … and out again
      for (let i = 0, n = r.int(1, 4); i < n; i++) snap(out, r, r.range(.01, .22), .12 * r() ** 1.5);
      for (let i = 0, n = r.int(1, 4); i < n; i++) ring(out, r.range(.1, .33), r.range(1500, 3400), r.range(.006, .014), .05 * r(), 0); // drops, shaken off
    },
  },
};
/** Blades against leather: a rush of noise that is nowhere quite even, because every one of them lets go by itself. */
function stalks(out, r, at, seconds, amp, hz) {
  const x = white(mono(seconds), r), low = unsteady(x.length, 70, r), fine = unsteady(x.length, 420, r);
  filter(x, 'hp', 900, .7, 'bp', hz, .42, 'lp', 7600, .6);
  for (let i = 0; i < x.length; i++) x[i] *= (.2 + .8 * Math.abs(low(i))) * (.35 + .65 * Math.abs(fine(i)));
  shape(x, (_, u) => Math.sin(Math.PI * u ** .8) ** 1.2);
  add(out, x, at, 1.1 * amp);
}
/** A dry stem. */
function snap(out, r, at, amp) {
  const f = r.range(1300, 3800);
  ring(out, at, f, r.range(.002, .006), amp);
  ring(out, at + .0004, f * r.range(1.5, 2.3), .002, amp * .7);
}

const RINGS = { metal: .55, wood: .3, grass: .42 }; // seconds; anything else is over in .22
export const STEP_RECIPES = {
  // Cloth and straps moving with each stride: almost nothing, but without it the body is missing.
  ...takes('cloth', 5, r => {
    const x = white(mono(.32), r);
    filter(x, 'hp', 700, .7, 'lp', 3800, .6);
    const fold = unsteady(x.length, 38, r);
    for (let i = 0; i < x.length; i++) x[i] *= Math.sin(Math.PI * (i / x.length) ** .8) ** 2 * (.3 + .7 * Math.abs(fold(i)));
    return finish(x, -46);
  }),
};
for (const [name, surface] of Object.entries(SURFACES))
  for (const [part, dB] of [['heel', 0], ['ball', -4.5]])
    Object.assign(STEP_RECIPES, takes(`step.${name}.${part}`, surface.takes, r => {
      const out = mono(RINGS[name] ?? .22);
      surface[part](out, r);
      return finish(fade(out, .0004, .03), surface.lufs + dB);
    }));
