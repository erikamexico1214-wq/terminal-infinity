// The five voices. Each holds one note of a D major ninth, tuned to the hum of the building (see dsp.js), and each moves the
// way its crystal moves: ice turning on a belt, a heart, something breathing, a stutter, and a bell that rings backwards.
import { SR, TAU, note, mono, stereo, white, pink, filter, bodyInSlices, sweep, shape, ring, strike, puff, add, pan, fade, finish,
  finishInSlices, table, osc, SINE, warm, reverse, smooth, bump, takes } from './dsp.js';
import { wander } from './air.js';

export const NOTES = [note('E', 5), note('D', 3), note('A', 3), note('Fs', 4), note('Cs', 4)]; // 675, 150, 225, 375, 562.5 Hz
/** Where the tension partials of each crystal sit: an octave of its note in the range where beating is felt most. */
export const TENSION = [337.5, 300, 450, 375, 562.5];
/** The heart of crystal 1: seconds from the first sound to the second, beats per second far away and close by. The light of
 *  the crystal beats by the same numbers, and can follow the sound exactly: see AudioEngine.beat. */
export const HEART = { dub: .27, far: .86, near: 1.38 };
/** Crystal 2 breathes in every so many seconds. Its light does too: AudioEngine.breath. */
export const BREATH = 6.2;

// --- bells, glasses, a piano ---------------------------------------------------------------------------------------
/** Partials of a struck bell, [ratio, t60, amp]. Real bells are never quite round, so every partial is a close pair, and the
 *  pair warbles. */
export const BELL = [[.5, 5.2, .55], [1, 4.4, .8], [1.2, 3.6, .55], [1.5, 2.8, .32], [2, 3.0, 1], [2.51, 1.7, .22], [2.66, 1.5, .25],
  [3.01, 1.6, .38], [4.17, 1.0, .26], [5.43, .7, .18], [6.8, .45, .12]];
/** The bending modes of a wine glass. */
const GLASS = [[1, 3.6, 1], [2.32, 2.2, .5], [4.25, 1.2, .3], [6.63, .7, .2], [9.38, .4, .12]];
export function bell(out, at, f, partials, life, amp, r, split = .0012) {
  for (const [ratio, t60, a] of partials) {
    const g = amp * a * r.range(.75, 1.1), s = split * r.range(.5, 1.5);
    ring(out, at, f * ratio * (1 - s), t60 * life, g * .6);
    ring(out, at, f * ratio * (1 + s), t60 * life * r.range(.8, 1), g * .4);
  }
}
/** An upright nobody has tuned: three strings per note that disagree, stiff wire that pulls the partials sharp, felt and wood.
 *  Up to a hundred partials a note, so it yields after every string. */
export function* piano(out, at, f, r, amp = 1, life = 1) {
  const stiff = .00045 * (f / 262) ** 1.1, count = Math.min(16, Math.floor(6200 / f)), t60 = 4.2 * (262 / f) ** .45 * life;
  for (const cents of [-5.5, .6, 6.2]) {
    for (let k = 1; k <= count; k++) {
      const pitch = f * k * Math.sqrt(1 + stiff * k * k) * 2 ** (cents * (.8 + .4 * r()) / 1200);
      const hammer = Math.abs(Math.sin(Math.PI * k * .121)), a = amp * .4 * k ** -.85 * Math.exp(-k * f / 2600) * hammer * 2.2;
      ring(out, at, pitch, t60 / (1 + .16 * k), a * .35, r() * 6);
      ring(out, at, pitch, t60 * .28 / (1 + .1 * k), a * .75, r() * 6); // strings lose their first energy fast and the rest slowly
    }
    yield;
  }
  puff(out, at, .001, .03, .09 * amp, r, ['bp', 480, .7]);
  strike(out, at, [[92, .09, .5], [171, .07, .35], [318, .05, .2]], .003, .35 * amp, r, .05);
}
/** The keys that are baked. Any other is the nearest of these, played faster or slower. */
const KEYS = [note('D', 3), note('A', 3), note('D', 4), note('Fs', 4), note('A', 4), note('Cs', 4), note('E', 5)];
export const pianoRoot = f => KEYS.reduce((best, key, i) => Math.abs(Math.log(key / f)) < Math.abs(Math.log(KEYS[best] / f)) ? i : best, 0);
export const pianoRate = (f, i) => f / KEYS[i];

const swell = (t, attack, hold, fall) => smooth(0, attack, t) * (t < attack + hold ? 1 : Math.exp(-3.2 * (t - attack - hold) / fall));

export const CRYSTAL_RECIPES = {
  // 0 ARRIVAL. A wet finger on the rim of a glass, going round. Friction locks the partials into a near-pure tone; what
  // gives it away is the pressure of the finger, once per turn, and the little catches where it almost lets go.
  'cry.0': function* (r) {
    const T = 16, f = NOTES[0], x = mono(T), finger = u => .5 + .5 * Math.sin(TAU * 6 * u - 1.2), slow = wander(r, 3, [1, 2, 3]);
    const soft = table([[1, 1], [2, .10], [3, .04]]), hard = table([[1, .8], [2, .34, .4], [3, .2, 1], [4, .1], [5, .06], [7, .03]]);
    const pitch = t => f * (1 + .0011 * Math.sin(TAU * 3.125 * t));
    yield;
    osc(x, soft, pitch, t => (.45 + .55 * finger(t / T)) * slow(t / T));
    yield;
    osc(x, hard, pitch, t => .42 * finger(t / T) ** 3 * slow(t / T), { phase: .13 });
    yield;
    osc(x, SINE, f + .1875, .26);
    yield;
    osc(x, SINE, f / 2, t => .20 * (1 - .6 * finger(t / T)));
    yield;
    osc(x, SINE, Math.round(f * 2.32 * T) / T, t => .05 * finger(t / T) ** 2);
    yield;
    const rub = yield* bodyInSlices(white(mono(T), r), [[f, 60, 1], [f * 2, 70, .7], [f * 2.32, 80, .4], [3300, 2, .05]], true);
    shape(rub, (_, u) => .9 * finger(u) ** 2);
    add(x, rub, 0, 1.5);
    yield;
    for (let i = 0; i < 11; i++) { // ice settling
      const t = r() * T, k = r.range(3600, 7400);
      ring(x, t, k, .05 + .1 * r(), .05 * r(), 0, true);
      ring(x, t + .004, k * 1.43, .04, .025 * r(), 0, true);
    }
    return yield* finishInSlices(x, -22.5, true);
  },
  // 1 DUTY. A real heart: the first sound long and low, the second shorter and a little higher. Behind the shutter the
  // perfume bottles answer every beat.
  'cry.1.lub': r => heart(r, .46, 98, 75, 1),
  'cry.1.dub': r => heart(r, .34, 122, 90, .8),
  ...takes('cry.1.glass', 5, (r, i) => {
    const x = mono(1.3), bottles = [1500, 1687.5, 2250, 1875, 2812.5], modes = [[1, .9, 1], [2.71, .5, .55], [5.15, .25, .3], [8.4, .12, .16]];
    for (let j = 0, n = r.int(2, 4); j < n; j++) {
      const at = .004 + j * r.range(.006, .03), one = modes.map(([ratio, t60, a]) => [bottles[(i + j) % 5] * ratio, t60 * r.range(.5, 1), a]);
      strike(x, at, one, .00016, r.range(.3, 1) * .8 ** j, r, .004);
    }
    return finish(fade(x, .0005, .1), -38);
  }),
  // 2 LAYOVER. One harmonium reed and its neighbour, slightly flat; a bellows that breathes in, waits, breathes out.
  'cry.2': function* (r) {
    const T = 2 * BREATH, f = NOTES[2], x = mono(T);
    const breathIn = p => smooth(0, 1.7, p) * (1 - smooth(1.9, 2.5, p)) * .78, breathOut = p => smooth(2.75, 3.7, p) * (1 - smooth(4.1, 6.05, p));
    const breath = t => (t < BREATH ? 1 : .92) * (t % BREATH < 2.5 ? breathIn(t % BREATH) : breathOut(t % BREATH));
    const reed = (slope, bite) => table(Array.from({ length: 18 }, (_, i) => {
      const k = i + 1, hz = k * f;
      return [k, k ** -slope * (1 + 1.5 * bump(hz, 640, 260) + bite * bump(hz, 1500, 420)), k * k * .11];
    }));
    const dark = reed(1.7, 0), bright = reed(.95, 1.6), sag = t => 1 - .0052 * (1 - Math.min(1, breath(t) * 1.6));
    yield;
    for (const [detune, g, phase] of [[1, 1, 0], [.99715, .8, .37]]) {
      osc(x, dark, t => f * detune * sag(t), t => g * breath(t), { phase });
      yield;
      osc(x, bright, t => f * detune * sag(t), t => g * .5 * breath(t) ** 2.4, { phase });
      yield;
    }
    osc(x, table([[1, 1], [2, .3]]), f / 2, t => .22 * breath(t));
    yield;
    const air = white(mono(T), r);
    yield;
    pink(air);
    filter(air, 'bp', 1150, .6, 'hp', 260, .7);
    yield;
    shape(air, t => .10 + breath(t));
    add(x, air, 0, .55);
    yield;
    return yield* finishInSlices(filter(fade(x, .02, .02), 'lp', 5200, .7), -25);
  },
  // 3 SCREENING. One tone, evolving, but time under it is damaged: it holds on a few milliseconds, repeats them, skips.
  'cry.3': function* (r) {
    const T = 10.5, f = NOTES[3], L = 14, tone = mono(L), idx = wander(r, 7, [2, 3, 5, 8]), idx2 = wander(r, 9, [3, 4, 7]);
    let p = 0, m = 0, m2 = 0;
    for (let i = 0; i < tone.length; i++) {
      if (i % 12000 === 11999) yield;
      const u = i / SR / L;
      p += TAU * f / SR;
      m += TAU * f * 2 / SR;
      m2 += TAU * f * 3.5 / SR;
      tone[i] = Math.sin(p + .75 * idx(u) * Math.sin(m) + .32 * idx2(u) * Math.sin(m2)) + .28 * Math.sin(p * .5);
    }
    const x = mono(T), edge = Math.round(.0025 * SR), samples = seconds => Math.round(seconds * SR);
    let out = samples(.12), from = 0;
    const put = (n, gain) => {
      for (let i = 0; i < n + edge && out + i < x.length && from + i < tone.length; i++)
        x[out + i] += tone[from + i] * gain * Math.min(1, i / edge, (n + edge - i) / edge);
    };
    while (out < (T - .5) * SR) {
      const what = r();
      if (what < .34) { // held
        const n = samples(r.pick([.018, .024, .036, .048, .072])), times = r.int(4, 13), fall = r.chance(.4) ? .9 : 1;
        for (let i = 0; i < times; i++) {
          put(n, .9 * fall ** i);
          out += n;
        }
        from += n;
      } else if (what < .62) { // running
        const n = samples(r.range(.18, .75));
        put(n, 1);
        out += n;
        from += n;
      } else if (what < .82) { // gone
        out += samples(r.range(.05, .22));
        from += samples(r.range(0, .3));
      } else { // gated
        const n = samples(.031), times = r.int(3, 7);
        for (let i = 0; i < times; i++) {
          put(n, .85);
          out += n * 2;
        }
        from += samples(.2);
      }
      if (from > tone.length - SR * 1.2) from = Math.round(r() * SR);
    }
    yield;
    osc(x, SINE, f, .05);
    yield;
    return yield* finishInSlices(filter(x, 'hp', 150, .7, 'peak', 2200, .8, 4), -26, true);
  },
  // 4 DEPARTURE. Struck, recorded, and played back the wrong way: the sound gathers itself out of the air and stops at the blow.
  ...takes('cry.4', 3, function* (r, i) {
    const x = mono([4.6, 3.8, 5.2][i]);
    bell(x, 0, NOTES[4] * [1, 1, .5][i], BELL, .85, 1, r);
    if (i === 1) bell(x, .02, NOTES[4] * 1.5, GLASS, .7, .35, r);
    puff(x, 0, .001, .05, .15, r, ['bp', 2600, .7]);
    yield;
    reverse(x);
    shape(x, (_, u) => smooth(0, .3, u));
    return yield* finishInSlices(fade(x, .05, .035), -21.5);
  }),
  ...takes('cry.4.drip', 4, r => {
    const x = mono(.5), n = r.int(1, 3);
    for (let j = 0; j < n; j++) {
      const f = r.range(900, 2300), at = Math.round(j * r.range(.05, .12) * SR);
      for (let k = 0, phase = 0; at + k < x.length; k++) {
        const t = k / SR;
        phase += f * (1 + 1.1 * (1 - Math.exp(-t * 26))) / SR; // a drop closing over its bubble
        x[at + k] += Math.sin(TAU * phase) * Math.exp(-t * 30) * .7 ** j;
      }
    }
    return finish(fade(reverse(x), .05, .004), -36);
  }),
};
function heart(r, T, f0, f1, amp) {
  const x = mono(T), pitch = t => f1 + (f0 - f1) * Math.exp(-t / .028);
  for (const [k, a, phase, life] of [[1, 1, 0, .95], [2, .62, .064, .62], [3, .34, .159, .42], [4, .16, 0, .3]])
    osc(x, SINE, t => k * pitch(t), t => a * Math.min(1, t / .006) * Math.exp(-6.9 * t / (T * life)), { phase });
  puff(x, 0, .003, .035, .5, r, ['bp', 145, .8]);
  puff(x, .001, .0012, .012, .10, r, ['bp', 820, .9]);
  warm(x, 1.4);
  return finish(fade(x, .0008, .06), -20 + 20 * Math.log10(amp));
}

// --- picking up, putting in ------------------------------------------------------------------------------------------
/** The crystal's own timbre as one event: used when it is taken, and again, larger, when the hall answers for it. */
function* voice(id, T, r, big) {
  const f = NOTES[id], out = stereo(T), put = (x, gain, side, at = 0) => pan(out, x, at, gain, side);
  // Two of everything, a hair apart, one in each ear.
  const pad = function* (partials, attack, hold, fall, amp, spread, detune) {
    for (const s of [-1, 1]) {
      const x = mono(T), wave = table(partials.map(([k, a, p = 0]) => [k, a, p + s * k]));
      osc(x, wave, f * (1 + s * detune), t => amp * swell(t, attack, hold, fall));
      put(x, .7, s * spread);
      yield;
    }
  };
  yield* [ice, heartbeat, reed, stutter, backwards][id]();
  return out;

  function* ice() {
    const x = mono(T);
    bell(x, 0, f, GLASS, big ? 1.25 : .9, 1, r, .0008);
    put(x, .8, -.15);
    yield;
    yield* pad([[1, 1], [2, .16], [3, .05]], big ? .5 : .06, .4, T * .8, .5, .6, .0004);
    for (let i = 0; i < (big ? 9 : 6); i++) {
      const chip = mono(1.2), k = f * [2, 3, 4, 6][i & 3];
      strike(chip, 0, [[k, 1.0, 1], [k * 2.71, .4, .3]], .0001, 1, r, .003);
      put(chip, .10 * .86 ** i, r.range(-.8, .8), .03 + i * r.range(.05, .11));
    }
    yield;
  }
  function* heartbeat() {
    for (const [at, gain] of big ? [[0, 1], [.27, .75], [1.05, .8], [1.32, .6]] : [[0, 1], [.25, .75]]) {
      put(heart(r, .6, 104, 75, 1)[0], gain * 1.4, 0, at);
      yield;
    }
    yield* pad([[1, 1], [2, .5], [3, .28], [4, .12], [5, .1]], big ? .7 : .1, .3, T * .75, .36, .5, .0011);
    const bottle = mono(2);
    bell(bottle, 0, 1500, GLASS, .5, 1, r);
    put(bottle, .16, .3, .02);
    put(bottle, .08, -.5, .29);
    yield;
  }
  function* reed() {
    const partials = Array.from({ length: 14 }, (_, i) => [i + 1, (i + 1) ** -1.25 * (1 + 1.2 * bump((i + 1) * f, 700, 300)), i * i * .13]);
    yield* pad(partials, big ? .8 : .12, .35, T * .7, .34, .45, .0013);
    const x = mono(T);
    yield* piano(x, 0, f, r);
    yield* piano(x, .03, f * 2, r, .5);
    put(x, .9, .2);
    yield;
  }
  function* stutter() {
    const x = mono(T), gates = [0, .031, .062, .093, .155, .186, .248, .31], open = .021;
    for (let i = 0, p = 0; i < x.length; i++) {
      if (i % 48000 === 47999) yield;
      const t = i / SR;
      p += TAU * f / SR;
      if (t < .37 && !gates.some(at => t >= at && t - at < open)) continue;
      const tone = Math.sin(p + (.9 * Math.exp(-t * 1.1) + .2) * Math.sin(2 * p) + .4 * Math.exp(-t * 2) * Math.sin(3.5 * p));
      x[i] = tone * Math.exp(-6.9 * t / (T * .95)) * Math.min(1, t / .003);
    }
    yield;
    filter(x, 'lp', 7000, .6);
    put(x, .55, 0);
    yield;
    yield* pad([[1, 1], [2, .4], [3, .12]], big ? .6 : .3, .3, T * .75, .30, .7, .0009);
  }
  function* backwards() {
    const before = mono(big ? 1.5 : .85), x = mono(T);
    bell(before, 0, f, BELL, .5, 1, r);
    reverse(before);
    shape(before, (_, u) => u ** 2.2);
    fade(before, .05, .01);
    put(before, .8, -.2);
    yield;
    bell(x, 0, f, BELL, big ? 1.1 : .75, 1, r);
    put(x, .8, .15, before.length / SR - .004);
    yield;
  }
}

for (let id = 0; id < 5; id++) {
  const f = NOTES[id];
  // Taken: a short intake of air, the note, and underneath it something heavy being put down.
  CRYSTAL_RECIPES[`pickup.${id}`] = function* (r) {
    const out = stereo(4.4), note = .335, sound = yield* voice(id, 4, r, false), suck = white(mono(.34), r), low = mono(1.5);
    sweep(suck, t => 300 + 5200 * (t / .34) ** 2.5, 1.2, 'bp');
    shape(suck, (_, u) => u ** 3);
    fade(suck, .05, .004);
    pan(out, suck, 0, .5, 0);
    for (let c = 0; c < 2; c++) add(out[c], sound[c], note, 1);
    osc(low, SINE, t => 75 + 40 * Math.exp(-t * 22), t => smooth(0, .008, t) * Math.exp(-4.5 * t));
    pan(out, low, note, .55, 0);
    for (const ch of out) fade(ch, .01, .9);
    yield;
    return yield* finishInSlices(out, -19);
  };
  // Given: the same note again, but it is the hall that sings it.
  CRYSTAL_RECIPES[`bloom.${id}`] = function* (r) {
    const T = 6.2, out = yield* voice(id, T, r, true), ah = table([[1, 1], [2, .42, 1], [3, .2, 2], [4, .10], [5, .05, 1]]);
    // [octave, level, cents, side]: six slow singers who do not quite agree.
    for (const [k, gain, cents, side] of [[.5, .5, -4, -.5], [.5, .5, 3, .6], [1, .7, 5, -.8], [1, .7, -3, .8], [2, .26, 2, -.3], [2, .26, -5, .4]]) {
      const x = mono(T), w = r() * 6, vibrato = t => 5 * Math.sin(w + t * 27) * smooth(.6, 2.4, t);
      osc(x, ah, t => f * k * 2 ** ((cents + vibrato(t)) / 1200), t => .30 * gain * swell(t, 1.15, .5, 3.4));
      pan(out, x, 0, 1, side);
      yield;
    }
    // [partial, side, seconds late]: overtones that arrive one after another, as if a door were opening on them.
    for (const [k, side, late] of [[2, -.7, .5], [3, .7, .9], [4, -.4, 1.3]]) {
      const x = mono(T);
      osc(x, SINE, f * k * (1 + side * .0006), t => t > late ? .14 / k * swell(t - late, .9, .3, 2.4) : 0);
      pan(out, x, 0, 1, side);
      yield;
    }
    for (const ch of out) fade(ch, .004, 1.6);
    return yield* finishInSlices(out, -19);
  };
  // Sold: the same voice once more, for a quarter of a second. Then the flap falls, and there is steel between you and it: the treble goes
  // first, then the note lets go of its pitch, the way a turntable does that somebody has unplugged, and that is all.
  CRYSTAL_RECIPES[`sell.${id}`] = function* (r) {
    const T = 1.7, shut = .26, whole = yield* voice(id, T + .7, r, false), out = stereo(T), skip = id === 4 ? .5 : id === 2 ? .05 : 0; // the bell that gathers itself gets to its blow only when it is behind the flap
    for (const [c, ch] of out.entries()) {
      for (let i = 0, p = skip * SR; i < ch.length - 1; i++) {
        const t = i / SR, j = p | 0;
        ch[i] = (whole[c][j] ?? 0) * (1 - p + j) + (whole[c][j + 1] ?? 0) * (p - j);
        p += t < shut ? 1 : 1 - .42 * smooth(shut, shut + .9, t);
      }
      yield;
      sweep(ch, t => t < shut ? 9500 : 190 + 9300 * Math.exp(-(t - shut) * 24), .75, 'lp');
      yield;
      shape(ch, t => t < shut ? 1 : .8 * Math.exp(-(t - shut) * 4.6));
      fade(ch, .003, .5);
      yield;
    }
    return yield* finishInSlices(out, -22);
  };
  // What the Machine goes on humming to itself afterwards.
  CRYSTAL_RECIPES[`pad.${id}`] = function* (r) {
    const T = 8, x = mono(T), a = wander(r, 4, [1, 2, 3]), b = wander(r, 5, [1, 3, 4]);
    osc(x, table([[1, 1], [2, .35, 1], [3, .12, 2]]), f, t => a(t / T));
    yield;
    osc(x, table([[1, .7], [2, .3]]), f + .125 * (id + 1), t => .7 * b(t / T));
    yield;
    if (f > 300) osc(x, SINE, f / 2, .25);
    filter(x, 'lp', 2600, .6, true);
    yield;
    return yield* finishInSlices(x, -38, true);
  };
}
for (const [i, f] of KEYS.entries()) {
  CRYSTAL_RECIPES[`piano.${i}`] = function* (r) {
    const x = mono(3.6);
    yield* piano(x, .001, f, r);
    filter(x, 'lp', 4200, .6);
    return finish(fade(x, .0008, .8), -26);
  };
}
