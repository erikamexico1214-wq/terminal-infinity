// The rooms. Each impulse response is built from geometry and absorption instead of being recorded: the first hundred
// milliseconds are mirror images of the source in the walls of a box, the rest is noise dying away at a different rate in
// every octave. The oddities (a flutter between parallel glass, a dome that hands the sound back) are what make a hall
// recognisable with your eyes shut.
import { SR, TAU, clamp, coef, biquad, filter, mono, stereo, pink, white, smooth, gainOf, scale } from './dsp.js';
import { rng } from '../core/rng.js';

const OCTAVES = [125, 250, 500, 1000, 2000, 4000, 8000];
/** size     x, y, z in metres; x is the long axis
 *  rt       seconds to −60 dB, per octave
 *  tilt     dB per octave at the beginning of the tail
 *  soft     how much treble every bounce costs, 0..1
 *  early    weight of the mirror images against the tail
 *  wet      return level: how much of the room is heard
 *  half, ceiling, own   distance of the side walls and the ceiling, and how loudly they answer your own feet (those
 *           reflections are placed in the world by the engine, not baked)
 *  flutter  sound going to and fro between two hard parallel walls
 *  echo     one distinct answer from far away
 *  tube     [Hz, seconds, level]: the notes of a pipe */
export const SPACES = {
  concourse: {
    size: [150, 4.6, 24], rt: [1.9, 2.3, 2.5, 2.3, 1.75, 1.15, .6], tilt: -1.2, soft: .30, early: .9, wet: .62, half: 12, ceiling: 5, own: .9,
    // Seventy metres down the pier something answers. It answers from the same distance wherever you stand.
    echo: { t: .83, spread: .06, gain: -27, lo: 260, hi: 1500 },
  },
  hub: {
    size: [20, 9, 20], rt: [2.9, 3.5, 3.6, 3.2, 2.3, 1.4, .7], tilt: -1.4, soft: .24, early: .8, wet: .9, half: 10, ceiling: 9, own: .6,
    flutter: { t: .0545, n: 8, keep: .74, gain: -13 },
  },
  carpeted: {
    size: [30, 3.5, 16], rt: [1.1, .95, .8, .65, .5, .4, .28], tilt: -2.4, soft: .55, early: 1, wet: .34, half: 7, ceiling: 3.5, own: .35,
  },
  bridge: {
    size: [72, 3.2, 6], rt: [1.2, 1.5, 1.7, 1.65, 1.35, .95, .5], tilt: -.8, soft: .2, early: 1.1, wet: .7, half: 3, ceiling: 3.2, own: 1,
    flutter: { t: .0175, n: 16, keep: .82, gain: -14 },
  },
  tunnel: {
    size: [20, 2.35, 2.4], rt: [.8, .85, .85, .8, .7, .5, .3], tilt: -.7, soft: .22, early: 1.2, wet: .8, half: 1.2, ceiling: 2.35, own: .8,
    flutter: { t: .01405, n: 22, keep: .86, gain: -13 }, tube: [[71.5, .55, .5], [143, .42, .35], [214, .33, .22], [357, .25, .1]],
  },
  home: {
    size: [5.2, 2.5, 4.1], rt: [.55, .45, .38, .34, .3, .27, .2], tilt: -1.8, soft: .5, early: 1, wet: .25, half: 2, ceiling: 2.5, own: .15,
  },
  /** No walls at all: nothing comes back. */
  field: { open: true, half: 100, ceiling: 100, own: 0 },
};

/** Two channels at SR. An ordinary sound comes back as loud as it went in; SPACES.wet decides how much of that is heard. */
export function* impulse(name) {
  const space = SPACES[name], r = rng(9001 + Object.keys(SPACES).indexOf(name));
  const T = Math.min(3.8, Math.max(...space.rt) * 1.05), out = stereo(T), n = out[0].length;
  for (const ch of out) yield* tail(ch, space, r);
  const level = 1 / Math.sqrt(energy(out));
  for (const ch of out) scale(ch, level);

  const early = yield* mirrorImages(space, r);
  for (let c = 0; c < 2; c++) for (let i = 0; i < early[c].length && i < n; i++) out[c][i] += early[c][i];
  if (space.flutter) flutter(out, space.flutter, r);
  if (space.echo) for (const ch of out) echo(ch, space.echo, r);
  if (space.tube) for (const mode of space.tube) for (const ch of out) resonate(ch, ...mode);
  yield;

  let through = throughput(out[0]);
  yield;
  through += throughput(out[1]);
  yield;
  for (const ch of out) {
    filter(ch, 'hp', 70, .7);
    scale(ch, 1 / Math.sqrt(through / 2));
    for (let i = 0, m = Math.round(.03 * SR); i < m; i++) ch[n - 1 - i] *= i / m;
  }
  return out;
}

/** Noise, one octave at a time, each with its own decay. No pinking here: a hall returns every frequency, and the short
 *  decays do the rest. */
function* tail(ch, { size, rt, tilt }, r) {
  const build = clamp(Math.cbrt(size[0] * size[1] * size[2]) / 343 * 1.6, .006, .06); // it needs a few mean free paths to thicken
  for (const [k, f] of OCTAVES.entries()) {
    const band = white(new Float32Array(ch.length), r), decay = Math.exp(-6.9078 / (rt[k] * SR));
    biquad(band, coef('bp', f, 1.1));
    if (k < 6) biquad(band, coef('lp', f * 1.7, .8)); // or a slow low band would leak over a fast high one
    let g = gainOf(tilt * (k - 2));
    for (let i = 0; i < ch.length; i++) {
      ch[i] += band[i] * g * (i < build * SR ? smooth(0, build, i / SR) : 1);
      g *= decay;
    }
    yield;
  }
}
/** The listener stands a little off centre, the source a few steps ahead: symmetry would whistle. The first few milliseconds
 *  are skipped (that is the floor under your own feet, already part of the dry sound), and every arrival is broken into a
 *  handful of pieces, because walls here have seats, columns and planters in front of them. */
function* mirrorImages({ size: [X, Y, Z], soft, early }, r) {
  const me = [0, 1.62 - Y / 2, Z * .06], source = [2.7, .4 - Y / 2, -Z * .05], direct = Math.hypot(...source.map((v, i) => v - me[i]));
  const out = [mono(.14), mono(.14)], mirrored = (k, length, at) => k * length + (k & 1 ? -1 : 1) * at;
  for (let a = -3; a <= 3; a++) {
    yield;
    for (let b = -9; b <= 9; b++)
      for (let c = -6; c <= 6; c++) {
        const dx = mirrored(a, X, source[0]) - me[0], dy = mirrored(b, Y, source[1]) - me[1], dz = mirrored(c, Z, source[2]) - me[2];
        const metres = Math.hypot(dx, dy, dz), t = (metres - direct) / 343, bounces = Math.abs(a) + Math.abs(b) + Math.abs(c);
        if (t > .105 || t < Math.min(.008, Z / 343 * .4)) continue;
        const amp = (1 - soft * .55) ** bounces / metres, loose = .00025 + .0003 * bounces, width = 1.6 + bounces * (1 + 4 * soft);
        for (let j = 0; j < 5; j++) {
          const at = t + r.range(0, 3) * loose, piece = amp * r.range(.15, .6) * (r() < .25 ? -1 : 1);
          arrival(out, at, piece, clamp(dz / metres + r.range(-.2, .2), -1, 1), width);
        }
      }
  }
  const level = Math.sqrt(.32 * early / energy(out));
  for (const ch of out) scale(ch, level);
  return out;
}
/** Each trip arrives a little more ragged than the one before. */
function flutter(out, { t, n, keep, gain }, r) {
  for (let i = 1, g = gainOf(gain); i <= n; i++, g *= keep)
    for (let j = 0; j < 9; j++) {
      const at = t * (i + r.range(-.022, .022) * Math.sqrt(i)), piece = g * r.range(.2, .5) * (r() < .5 ? -1 : 1);
      arrival(out, at, piece, r.range(-.9, .9), 2 + i * .8);
    }
}
/** A smudge, not a click. */
function echo(ch, { t, spread, gain, lo, hi }, r) {
  const n = Math.round(spread * SR * 2), e = white(new Float32Array(n), r), at = Math.round((t - spread) * SR);
  filter(e, 'hp', lo, .7, 'lp', hi, .55, 'lp', hi, 1.2);
  for (let i = 0; i < n; i++) e[i] *= Math.sin(Math.PI * i / n) ** 2;
  const g = Math.sqrt(gainOf(2 * gain) / energy([e]));
  for (let i = 0; i < n && at + i < ch.length; i++) ch[at + i] += e[i] * g;
}
function resonate(ch, f, t60, level) {
  const w = TAU * f / SR, decay = Math.exp(-6.9078 / (t60 * SR));
  for (let i = 0, a = level * .01; i < ch.length; i++, a *= decay) ch[i] += Math.sin(w * i) * a;
}
/** One reflection: a raised-cosine blip `width` samples wide (each bounce rounds it off), early and louder in the nearer ear. */
function arrival(out, t, amp, side, width) {
  for (let c = 0; c < 2; c++) {
    const s = c ? side : -side, at = (t - s * .00027) * SR, g = amp * (.72 + .28 * s) / Math.sqrt(width);
    const from = Math.max(0, Math.ceil(at - width)), to = Math.min(out[c].length - 1, Math.floor(at + width));
    for (let i = from; i <= to; i++) out[c][i] += g * (.5 + .5 * Math.cos(Math.PI * (i - at) / width));
  }
}

/** How much of an ordinary sound (pink, 180 Hz to 5.6 kHz) comes back out of a room, as a power. Rooms are matched by this and
 *  not by their energy, which would say nothing about how loud they are. */
function throughput(ir) {
  const click = new Float32Array(4096), heard = x => energy([pink(filter(x, 'hp', 180, .7, 'lp', 5600, .7))]);
  click[0] = 1;
  return heard(Float32Array.from(ir)) / heard(click);
}
function energy(chans) {
  let sum = 0;
  for (const ch of chans) for (let i = 0; i < ch.length; i++) sum += ch[i] * ch[i];
  return sum;
}
