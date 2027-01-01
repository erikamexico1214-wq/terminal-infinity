// What the building does when nobody is speaking: ventilation, ballasts, rain on glass, far-off doors, and the player's
// own breath. All loops here are periodic by construction (see dsp.js) and their lengths share no common measure, so the
// room tone as a whole does not come round again for hours.
import { SR, TAU, HUM, mono, stereo, white, pink, filter, body, bodyInSlices, sweep, shape, ring, strike, puff, add, pan, fade,
  finish, finishInSlices, scale, table, osc, smooth, lerp, takes, unsteady } from './dsp.js';

/** A slow, smooth, periodic wander around 1: a few whole cycles per loop at random phases. depth in dB, roughly. */
export function wander(r, depth, cycles) {
  const waves = cycles.map(k => [k * TAU, r() * TAU, r.range(.6, 1)]), sum = waves.reduce((q, w) => q + w[2], 0);
  return u => {
    let level = 0;
    for (let i = 0; i < waves.length; i++) level += waves[i][2] * Math.sin(waves[i][0] * u + waves[i][1]);
    return 10 ** (depth / 20 * level / sum);
  };
}
const times = (x, g) => shape(x, (_, u) => g(u));

export const AIR_RECIPES = {
  // Diffusers: air leaving slots in the ceiling, everywhere at once.
  'hvac.air': function* (r) {
    const T = 11.3, out = stereo(T);
    for (const ch of out) {
      white(ch, r);
      yield;
      filter(ch, 'hp', 95, .6, 'peak', 260, .8, 5, true);
      yield;
      filter(ch, 'lp', 620, .5, 'lp', 2300, .55, true);
      yield;
      times(ch, wander(r, 1.6, [1, 2, 3, 5, 9]));
      yield;
      const hiss = white(mono(T), r);
      yield;
      filter(hiss, 'bp', 3100, .5, 'lp', 6500, .6, true);
      yield;
      add(ch, times(hiss, wander(r, 2.5, [2, 3, 7])), 0, .055);
      yield;
    }
    return yield* finishInSlices(out, -36, true);
  },
  // Ducts and the plant room behind them: tonal lumps of low noise, and the blades of a large slow fan.
  'hvac.duct': function* (r) {
    const T = 17.9, noise = () => filter(white(mono(T), r), 'lp', 240, .6, true);
    const lumps = [[37.5, 7, 1.5], [49, 9, 1.3], [66, 6, 1], [94, 9, .75], [119, 13, .7], [168, 11, .42], [243, 9, .26], [331, 8, .12]];
    const left = yield* bodyInSlices(noise(), lumps, true), other = yield* bodyInSlices(noise(), lumps, true);
    const right = add(scale(left.slice(), .8), other, 0, .5); // wide, but not two different buildings
    add(left, other, 0, -.32);
    yield;
    const blade = Math.round(29.4 * T) / T, fan = mono(T); // a whole number of turns per loop
    osc(fan, table([[1, .5], [2, 1, 1], [3, .4, 2], [4, .5, .4], [6, .16, 1], [8, .1, 2]]), blade, 1);
    times(fan, wander(r, 4, [3, 5, 8, 11]));
    yield;
    for (const ch of [left, right]) {
      add(ch, fan, 0, .010);
      times(ch, wander(r, 1.8, [1, 2, 4]));
      yield;
    }
    return yield* finishInSlices([left, right], -39, true);
  },
  // Hundreds of ballasts heard together. Each is locked to the same mains, so they never beat: they only add up differently
  // in every place, which is what the two channels are.
  'hum.field': function* (r) {
    const T = 6, out = stereo(T), strength = k => [0, .55, 1, .7, .55][k] ?? 1.5 / k ** 1.05;
    for (const ch of out) {
      const parts = [];
      for (let k = 1; k <= 26; k++) parts.push([k, strength(k) * r.range(.5, 1) * Math.exp(-k / 11), r() * TAU]);
      osc(ch, table(parts), HUM, 1);
      yield;
      times(ch, wander(r, 1.1, [1, 2, 5]));
      const n = white(mono(T), r);
      yield;
      filter(n, 'bp', 2700, .9, true);
      for (let i = 0; i < n.length; i++) ch[i] += n[i] * .05 * Math.abs(Math.sin(Math.PI * HUM * i / SR));
      yield;
    }
    return yield* finishInSlices(out, -47, true);
  },
  // One fixture, close to. The arc goes out and strikes again a hundred times a second; each strike is a small tick, and the
  // sheet-metal housing adds its own three notes. A trace of high whine sits where only the young and the sleepless hear it.
  'tube.buzz': function* (r) {
    const T = 3, x = mono(T), parts = [];
    for (let k = 1; k <= 60; k++) parts.push([k, (k & 1 ? .8 : 1) * (.25 + 1 / k) * Math.exp(-k / 26), .35 * k + r() * .7]);
    osc(x, table(parts), HUM, 1);
    yield;
    const n = white(mono(T), r);
    filter(n, 'hp', 1800, .7, 'lp', 7000, .7, true);
    yield;
    for (let i = 0; i < x.length; i++) {
      const p = (i * HUM / SR) % 1;
      x[i] = x[i] * .35 + n[i] * .55 * Math.exp(-p * 9);
    }
    yield;
    const y = yield* bodyInSlices(x, [[205, 5, 1], [410, 7, .8], [1180, 6, .9], [2350, 5, .75], [4200, 3, .4]], true);
    add(y, x, 0, .16);
    const w = mono(T);
    osc(w, table([[1, 1]]), 7866, 1);
    yield;
    times(w, wander(r, 3, [2, 5, 7]));
    add(y, w, 0, .012);
    times(y, wander(r, .7, [1, 3, 4]));
    yield;
    return yield* finishInSlices(y, -36, true);
  },
  // Rain, heard from inside: the pane itself, driven by drops of every size. Large ones thud on the glass, small ones tick.
  'rain.glass': function* (r) {
    const T = 12.7, out = stereo(T);
    for (const ch of out) {
      white(ch, r);
      yield;
      filter(ch, 'hp', 240, .6, 'peak', 850, .7, 4, true);
      yield;
      filter(ch, 'lp', 2600, .5, 'lp', 5200, .6, true);
      yield;
      scale(ch, .23);
      times(ch, wander(r, 3.2, [1, 2, 3, 7]));
      yield;
    }
    const gust = wander(r, 4, [1, 2, 5]), small = mono(.03), large = mono(.09);
    for (let i = 0; i < 4200; i++) {
      if (i % 350 === 349) yield;
      const t = r() * T, size = Math.min(1, .05 * (1 - r()) ** -.62), p = r.range(-1, 1); // many small drops, few large ones
      const f = r.range(900, 4200) * (1.15 - .75 * size), drop = size > .42 ? large : small;
      drop.fill(0);
      ring(drop, 0, f, .004 + .012 * r() + .012 * size, 1);
      ring(drop, 0, f * r.range(1.5, 2.3), .004 + .005 * r(), .5);
      if (size > .42) ring(drop, 0, r.range(160, 340), .04, .9 * size, .5);
      pan(out, drop, t, .55 * size * gust(t / T), p, true);
    }
    yield;
    for (const ch of out) filter(ch, 'lp', 6800, .5, true);
    return yield* finishInSlices(out, -33, true);
  },
  // The same rain on the roof of a jet bridge: thin corrugated metal, right above your head.
  'rain.roof': function* (r) {
    const T = 9.1, out = stereo(T);
    for (const ch of out) {
      white(ch, r);
      yield;
      filter(ch, 'hp', 170, .6, 'peak', 620, .8, 6, 'lp', 1900, .5, true);
      yield;
      scale(ch, .2);
      times(ch, wander(r, 2.6, [1, 2, 5]));
      yield;
    }
    const gust = wander(r, 3.5, [1, 3, 4]), drop = mono(.15), ribs = [232, 318, 447, 590, 803, 1122, 1510, 2090];
    for (let i = 0; i < 2100; i++) {
      if (i % 150 === 149) yield;
      const t = r() * T, size = Math.min(1, .07 * (1 - r()) ** -.6), k = r.int(0, ribs.length - 3);
      drop.fill(0);
      for (let j = 0; j < 3; j++) ring(drop, 0, ribs[k + j] * r.range(.97, 1.03), .02 + .10 * r() * size + .02, (1 - .28 * j) * r.range(.5, 1));
      ring(drop, 0, r.range(2500, 5200), .004, .8);
      pan(out, drop, t, .42 * size * gust(t / T), r.range(-1, 1), true);
    }
    return yield* finishInSlices(out, -31, true);
  },
  // Wind across the end of a long tube.
  'wind': function* (r) {
    const T = 13.9, out = stereo(T), pipe = [[71.5, 14, 1], [143, 18, .5], [214, 22, .3], [310, 9, .14], [620, 6, .06]];
    for (const ch of out) {
      white(ch, r);
      ch.set(yield* bodyInSlices(ch, pipe, true));
      times(ch, wander(r, 6, [1, 2, 3, 5]));
      yield;
    }
    return yield* finishInSlices(out, -40, true);
  },
  // The air handling stopping, all at once, somewhere above the ceiling. Heard only when everybody stands still.
  'air.stop': function* (r) {
    const x = white(mono(1.5), r);
    pink(x);
    sweep(x, t => 900 * Math.exp(-t * 4.2) + 55, .9, 'lp');
    yield;
    shape(x, (t, u) => smooth(0, .12, t) * (1 - u) ** 2.2);
    osc(x, table([[1, 1], [2, .5], [3, .2]]), t => 118 * Math.exp(-t * 1.5), t => .05 * smooth(0, .1, t) * Math.exp(-t * 3));
    return finish(fade(x, .02, .3), -35);
  },

  // --- far away. The engine plays these mostly into the reverb: the building, not an object.
  'far.door': r => {
    const x = mono(1.6);
    strike(x, .01, [[58, .5, 1], [83, .42, .9], [121, .3, .7], [176, .22, .5], [262, .15, .3], [410, .1, .16]], .004, 1, r, .05);
    puff(x, .01, .002, .06, .3, r, ['lp', 700, .7]);
    strike(x, .22, [[74, .25, .5], [140, .18, .4], [520, .08, .2]], .003, .35, r, .05);
    return finish(filter(x, 'lp', 900, .6), -24);
  },
  'far.trolley': r => {
    const x = mono(2.2), cage = [[318, .2, .8], [522, .25, 1], [847, .2, .8], [1240, .16, .6], [1915, .1, .4], [2780, .06, .25]];
    for (let i = 0, t = .02; i < 9; i++, t += r.range(.05, .26)) {
      const bent = cage.map(([f, t60, a]) => [f * r.range(.96, 1.04), t60, a]);
      strike(x, t, bent, .0009, r.range(.25, 1), r, .02);
    }
    return finish(filter(x, 'lp', 1700, .6), -27);
  },
  'far.lift': function* (r) {
    const T = 5.5, x = mono(T), motor = table([[1, 1], [2, .7, 1], [3, .35], [5, .16], [8, .06]]);
    osc(x, motor, t => lerp(41, 62, smooth(0, 1.4, t)) - 24 * smooth(3.8, 5.4, t), t => smooth(0, .5, t) * (1 - smooth(4.4, 5.4, t)));
    yield;
    const n = white(mono(T), r);
    filter(n, 'bp', 260, .8);
    yield;
    shape(n, t => .35 * smooth(0, .7, t) * (1 - smooth(4.2, 5.4, t)));
    add(x, n);
    strike(x, .05, [[95, .2, 1], [210, .12, .6]], .003, .8, r, .05);
    strike(x, 5.0, [[88, .22, 1], [190, .14, .6]], .003, .7, r, .05);
    yield;
    return yield* finishInSlices(filter(fade(x, .01, .3), 'lp', 700, .6), -29);
  },
  'far.tonk': r => {
    const x = mono(1.4);
    strike(x, .01, [[137, .6, .5], [291, .75, 1], [466, .55, .6], [742, .35, .35], [1130, .2, .2]], .0016, 1, r, .03);
    return finish(x, -28);
  },
  'far.chair': r => {
    const T = 1.1, x = mono(T), stick = white(mono(T), r);
    filter(stick, 'lp', 26, .7);
    for (let i = 0, ph = 0; i < x.length; i++) {
      const t = i / SR;
      ph = (ph + (176 + 34 * Math.sin(t * 5) + 1800 * stick[i]) / SR) % 1;
      x[i] = (ph * 2 - 1) * Math.sin(Math.PI * t / T) ** .6;
    }
    const y = body(x, [[530, 8, 1], [880, 10, .9], [1420, 9, .5], [2100, 7, .2]]);
    return finish(fade(y, .03, .2), -31);
  },
  // Something very large, a long way out, spooling up and changing its mind.
  'far.jet': function* (r) {
    const T = 11, x = white(mono(T), r), swell = t => Math.sin(Math.PI * t / T);
    yield;
    pink(x);
    sweep(x, t => 90 + 330 * swell(t) ** 2, .7, 'lp');
    yield;
    shape(x, (_, u) => Math.sin(Math.PI * u) ** 1.7);
    osc(x, table([[1, 1], [2, .3]]), t => 212 + 150 * swell(t), t => .008 * swell(t) ** 2);
    yield;
    return yield* finishInSlices(x, -30);
  },
  'far.moan': function* (r) {
    const T = 7, x = white(mono(T), r), y = Float32Array.from(x), pitch = t => 188 + 46 * Math.sin(t * .9) + 20 * Math.sin(t * 2.3);
    yield;
    sweep(x, pitch, 26, 'bp');
    yield;
    sweep(y, t => 2.02 * pitch(t), 22, 'bp');
    yield;
    add(x, y, 0, .3);
    shape(x, (_, u) => Math.sin(Math.PI * u) ** 1.5);
    return yield* finishInSlices(x, -34);
  },

  // --- fixtures misbehaving. Glow starters tick, ballasts knock, gas catches on the second or third try.
  ...takes('tube.tick', 4, r => {
    const x = mono(.16), k = r.range(.9, 1.1);
    strike(x, .001, [[2650 * k, .028, 1], [4180 * k, .02, .8], [6900 * k, .012, .6], [1240 * k, .03, .4]], .00012, .7, r, .05);
    strike(x, .001, [[212 * k, .06, .5], [395 * k, .045, .4]], .0012, .5, r, .05);
    return finish(x, -36);
  }),
  ...takes('tube.strike', 3, function* (r) {
    const T = 1.15, x = mono(T), buzz = mono(T), parts = [];
    for (let k = 1; k <= 50; k++) parts.push([k, (.3 + 1 / k) * Math.exp(-k / 24), .35 * k]);
    osc(buzz, table(parts), HUM, 1);
    yield;
    const tries = [.02, .02 + r.range(.12, .22), .02 + r.range(.34, .46)].slice(0, r.int(2, 3)), on = tries[tries.length - 1];
    const flash = t => t < 0 ? 0 : Math.exp(-t * 38) * 1.2, caught = t => t < 0 ? 0 : smooth(0, .012, t) * (1 + 1.6 * Math.exp(-t * 14));
    shape(buzz, t => Math.max(...tries.map(at => at === on ? caught(t - at) : flash(t - at))) * (1 - smooth(.55, 1.12, t)));
    yield;
    add(x, body(buzz, [[205, 4, 1], [410, 5, .8], [1180, 5, .9], [2350, 4, .8]]), 0, .8);
    for (const at of tries) strike(x, at, [[2650, .02, 1], [4180, .016, .8], [6900, .01, .5], [212, .07, .8], [395, .05, .6]], .0003, 1.1, r, .06);
    yield;
    return finish(fade(x, .0005, .05), -33);
  }),

  // --- breath. Turbulence in a throat: no voice in it, ever; a voice would make it funny.
  ...takes('breath.in', 4, function* (r) {
    const formants = [[760, 980, 3.2, .8], [1650, 2050, 4, 1], [2750, 3050, 4.5, .8], [4200, 4500, 3, .5]];
    const x = yield* throat(r, r.range(.62, .82), white, formants, .06);
    shape(x, (_, u) => smooth(0, .42, u) * (1 - smooth(.72, 1, u)));
    return finish(filter(x, 'hp', 380, .7), -30);
  }),
  ...takes('breath.out', 4, function* (r) {
    const formants = [[520, 430, 2.6, 1], [1180, 1040, 3.4, .8], [2350, 2200, 4, .45], [3400, 3300, 3, .2]];
    const x = yield* throat(r, r.range(.8, 1.05), (n, r) => pink(white(n, r)), formants, .05);
    shape(x, (_, u) => smooth(0, .12, u) * (1 - smooth(.18, 1, u)) ** 1.15);
    return finish(filter(x, 'hp', 170, .7), -31);
  }),
  'gasp': function* (r) {
    const formants = [[640, 1050, 3, .9], [1500, 2250, 4, 1], [2700, 3250, 4, .9], [4300, 5000, 3, .6]];
    const x = yield* throat(r, .62, white, formants, 0, .7);
    shape(x, (_, u) => smooth(0, .35, u) ** 1.3 * (1 - smooth(.74, .9, u)));
    return finish(filter(x, 'hp', 420, .7), -27);
  },
};
/** Air through a throat whose resonances glide: formants [[from Hz, to Hz, q, gain], …]. It is never steady; it flutters at
 *  20 to 40 Hz. loose: how much taller or shorter this throat may be than the last. curve: < 1 glides early. */
export function* throat(r, T, noise, formants, loose, curve = 1) {
  const n = noise(mono(T), r), x = mono(T);
  for (const [from, to, q, gain] of formants) {
    const band = Float32Array.from(n), size = loose ? r.range(.95, 1 + loose) : 1;
    sweep(band, t => size * lerp(from, to, (t / T) ** curve), q, 'bp');
    add(x, band, 0, gain);
    yield;
  }
  const flutter = unsteady(x.length, 30, r);
  for (let i = 0; i < x.length; i++) x[i] *= 1 + .35 * flutter(i);
  yield;
  return x;
}
