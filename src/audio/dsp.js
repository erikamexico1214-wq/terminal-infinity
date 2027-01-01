// Sample-domain building blocks. Nothing in this file knows about WebAudio: a recipe is a plain function that fills
// Float32Arrays, so it can run before the player has clicked anything, and gives the same result every time.
//
// Two habits keep every loop in the game seamless without a single crossfade:
//  * noise is just an array of random numbers, and *any* array is periodic when it is looped. Filtering it "in the round"
//    (loop = true: run once to settle, once more to write) keeps it periodic, because filters are linear and time-invariant;
//  * events are written with wrap = true, so a tail that runs past the end continues at the beginning.
//
// And one keeps the picture smooth: a long recipe is a generator that yields between any two layers, so that the bank can
// spread it over many frames. The two tools that take longest themselves come in slices as well: bodyInSlices() and
// finishInSlices(), to be used with yield*.
export const TAU = Math.PI * 2;
/** Samples per second while a recipe runs. 48 kHz, except where the bank says otherwise: a duct has nothing above 1 kHz, and
 *  baking it at 8 kHz saves five sixths of the time and memory. (An ES export is a live binding, so everybody sees the change.) */
export let SR = 48000;
export function withRate(rate, fn) {
  const was = SR;
  SR = rate;
  try {
    return fn();
  } finally {
    SR = was;
  }
}

// --- The key of the building ---------------------------------------------------------------------------------------
// Magnetic ballasts hum at twice the mains frequency: 100 Hz, more or less a G. Everything pitched in the game is tuned,
// in just intonation, to the D for which that hum is the fourth. So the whole terminal is a suspended chord that never
// resolves, until the fifth crystal is in the Machine and the hum itself steps down to F sharp.
export const HUM = 100;
export const D = 75; // D2
export const DEGREE = { D: 1, E: 9 / 8, Fs: 5 / 4, G: 4 / 3, A: 3 / 2, B: 5 / 3, Cs: 15 / 8 };
/** note('Fs', 4) → Hz. Octave numbers change at D here, not at C: the scale starts on D. */
export const note = (name, octave) => D * DEGREE[name] * 2 ** (octave - 2);

export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** A Gaussian hump of height 1: formants, mostly. */
export const bump = (x, centre, width) => Math.exp(-(((x - centre) / width) ** 2));
export const gainOf = dB => 10 ** (dB / 20);
export const dBOf = g => 20 * Math.log10(Math.max(g, 1e-9));
export const len = seconds => Math.max(1, Math.round(seconds * SR));
export const mono = seconds => new Float32Array(len(seconds));
export const stereo = seconds => [mono(seconds), mono(seconds)];

/** Several takes of one sound, no two alike: { 'name.0': …, 'name.1': …, … }. recipe(r, i). */
export const takes = (name, count, recipe) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`${name}.${i}`, r => recipe(r, i)]));

// --- noise ---------------------------------------------------------------------------------------------------------
export function white(x, r, gain = 1) {
  for (let i = 0; i < x.length; i++) x[i] = (r() * 2 - 1) * gain;
  return x;
}
/** −3 dB per octave (Julius Smith's three-pole fit), in place. */
export function pink(x, loop = false) {
  return iir(x, [0.049922035, -0.095993537, 0.050612699, -0.004408786], [-2.494956002, 2.017265875, -0.5221894], loop);
}
function iir(x, b, a, loop) {
  let x1 = 0, x2 = 0, x3 = 0, y1 = 0, y2 = 0, y3 = 0;
  for (let pass = loop ? 0 : 1; pass < 2; pass++)
    for (let i = 0; i < x.length; i++) {
      const s = x[i], y = b[0] * s + b[1] * x1 + b[2] * x2 + b[3] * x3 - a[0] * y1 - a[1] * y2 - a[2] * y3;
      x3 = x2;
      x2 = x1;
      x1 = s;
      y3 = y2;
      y2 = y1;
      y1 = y;
      if (pass) x[i] = y;
    }
  return x;
}

// --- filters -------------------------------------------------------------------------------------------------------
/** Biquad coefficients after Robert Bristow-Johnson. type: lp hp bp (0 dB peak) notch peak ls hs. */
export function coef(type, f, q = Math.SQRT1_2, dB = 0) {
  const w = TAU * Math.min(f, SR * .49) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (dB / 40),
    r = 2 * Math.sqrt(A) * al;
  let b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  switch (type) {
    case 'lp':
      b1 = 1 - c;
      b0 = b2 = b1 / 2;
      break;
    case 'hp':
      b1 = -(1 + c);
      b0 = b2 = -b1 / 2;
      break;
    case 'bp':
      b0 = al;
      b1 = 0;
      b2 = -al;
      break;
    case 'notch':
      b0 = b2 = 1;
      b1 = -2 * c;
      break;
    case 'peak':
      b0 = 1 + al * A;
      b1 = -2 * c;
      b2 = 1 - al * A;
      a0 = 1 + al / A;
      a2 = 1 - al / A;
      break;
    case 'ls':
      b0 = A * (A + 1 - (A - 1) * c + r);
      b1 = 2 * A * (A - 1 - (A + 1) * c);
      b2 = A * (A + 1 - (A - 1) * c - r);
      a0 = A + 1 + (A - 1) * c + r;
      a1 = -2 * (A - 1 + (A + 1) * c);
      a2 = A + 1 + (A - 1) * c - r;
      break;
    case 'hs':
      b0 = A * (A + 1 + (A - 1) * c + r);
      b1 = -2 * A * (A - 1 + (A + 1) * c);
      b2 = A * (A + 1 + (A - 1) * c - r);
      a0 = A + 1 - (A - 1) * c + r;
      a1 = 2 * (A - 1 - (A + 1) * c);
      a2 = A + 1 - (A - 1) * c - r;
      break;
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
/** Run x through one biquad, in place. */
export function biquad(x, c, loop = false) {
  const [b0, b1, b2, a1, a2] = c;
  let z1 = 0, z2 = 0;
  for (let pass = loop ? 0 : 1; pass < 2; pass++)
    for (let i = 0; i < x.length; i++) {
      const s = x[i], y = b0 * s + z1;
      z1 = b1 * s - a1 * y + z2;
      z2 = b2 * s - a2 * y;
      if (pass) x[i] = y;
    }
  return x;
}
/** filter(x, 'hp', 80, .7, 'peak', 900, 1, 6, …): a cascade written the way one would say it. End with true to filter in the round. */
export function filter(x, ...spec) {
  const loop = spec[spec.length - 1] === true;
  if (loop) spec.pop();
  for (let i = 0; i < spec.length;) {
    const [type, f, q] = [spec[i++], spec[i++], spec[i++]],
      dB = type === 'peak' || type === 'ls' || type === 'hs' ? spec[i++] : 0;
    biquad(x, coef(type, f, q, dB), loop);
  }
  return x;
}
/** Sum of parallel band-passes: a body with several resonances. bands: [[freq, q, gain], …]. Returns a new array. */
export const body = (x, bands, loop = false) => whole(bodyInSlices(x, bands, loop));
export function* bodyInSlices(x, bands, loop = false) {
  const out = new Float32Array(x.length), t = new Float32Array(x.length);
  for (const [f, q, g] of bands) {
    t.set(x);
    biquad(t, coef('bp', f, q), loop);
    for (let i = 0; i < t.length; i++) out[i] += t[i] * g;
    yield;
  }
  return out;
}
/** Run a sliced job to its end, for those who need the result at once. */
function whole(job) {
  let step;
  do step = job.next(); while (!step.done);
  return step.value;
}
/** State-variable filter with a moving cutoff: freq(t seconds) is read every 32 samples. type: lp bp hp. In place. */
export function sweep(x, freq, q = .8, type = 'bp') {
  const k = 1 / q;
  let s1 = 0, s2 = 0, g = 0, a1 = 0, a2 = 0, a3 = 0;
  for (let i = 0; i < x.length; i++) {
    if ((i & 31) === 0) {
      g = Math.tan(Math.PI * clamp(freq(i / SR), 8, SR * .45) / SR);
      a1 = 1 / (1 + g * (g + k));
      a2 = g * a1;
      a3 = g * a2;
    }
    const v3 = x[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1;
    s2 = 2 * v2 - s2;
    x[i] = type === 'lp' ? v2 : type === 'bp' ? v1 * k : x[i] - k * v1 - v2;
  }
  return x;
}

// --- things that ring ----------------------------------------------------------------------------------------------
/** Add one decaying sine: amp·sin(2πft+φ)·e^(−6.9t/t60). A two-term recurrence, so hundreds of these are cheap. */
export function ring(out, at, f, t60, amp, phase = 0, wrap = false) {
  if (f > SR * .45 || amp === 0) return;
  const N = out.length, start = Math.round(at * SR),
    n = wrap ? Math.min(Math.ceil(t60 * 1.15 * SR), N) : Math.min(Math.ceil(t60 * 1.15 * SR), N - start);
  const w = TAU * f / SR, d = Math.exp(-6.9078 / (t60 * SR)), k = 2 * d * Math.cos(w), dd = d * d;
  let y2 = amp * Math.sin(phase - w) / d, y1 = amp * Math.sin(phase), j = start;
  if (wrap) j = ((start % N) + N) % N;
  let y0 = y1;
  for (let i = 0; i < n; i++) {
    if (j >= 0) out[j] += y0;
    y0 = k * y1 - dd * y2;
    y2 = y1;
    y1 = y0;
    if (++j >= N) {
      if (!wrap) break;
      j = 0;
    }
  }
}
/** How strongly a contact lasting tc seconds excites a mode at f: hard things touch briefly and sound bright. (The envelope
 *  of a half-sine force pulse; the nulls between its lobes are left out, since no real heel is that regular.) */
export const contact = (f, tc) => (1 + (2 * f * tc) ** 2) ** -.75;
/** The same body, a little larger or smaller. */
export const retuned = (modes, k) => modes.map(([f, t60, amp]) => [f * k, t60, amp]);
/** Hit a body: modes [[freq, t60, amp], …] with a contact of tc seconds. jitter detunes it a little: no two hits land alike. */
export function strike(out, at, modes, tc, amp, r = null, jitter = 0, wrap = false) {
  for (const [f, t60, a] of modes) {
    const g = r ? 1 + (r() * 2 - 1) * jitter : 1, l = r ? 1 + (r() * 2 - 1) * Math.min(.6, jitter * 5) : 1;
    ring(out, at, f * g, t60 * (r ? 1 + (r() * 2 - 1) * jitter * 2 : 1), amp * a * l * contact(f, tc), 0, wrap);
  }
}
/** A burst of filtered noise with its own attack and decay (seconds). spec is a filter() cascade. */
export function puff(out, at, attack, decay, amp, r, spec, wrap = false) {
  const n = len(attack + decay * 1.2), t = new Float32Array(n), a = Math.max(1, attack * SR);
  white(t, r);
  filter(t, ...spec);
  for (let i = 0; i < n; i++)
    t[i] *= (i < a ? i / a : Math.exp(-5.5 * (i - a) / (decay * SR))) * amp * Math.min(1, (n - i) / 64);
  add(out, t, at, 1, wrap);
}
/** Mix src into out at a time in seconds. */
export function add(out, src, at = 0, gain = 1, wrap = false) {
  const N = out.length;
  let j = Math.round(at * SR), i = 0;
  if (wrap) {
    j = ((j % N) + N) % N;
    for (; i < src.length; i++) {
      out[j] += src[i] * gain;
      if (++j >= N) j = 0;
    }
    return out;
  }
  if (j < 0) {
    i = -j;
    j = 0;
  }
  for (; i < src.length && j < N; i++, j++) out[j] += src[i] * gain;
  return out;
}
/** Equal-power pan of a mono array into a stereo pair. pan −1..1. */
export function pan(out, src, at, gain, p, wrap = false) {
  const a = (p + 1) * Math.PI / 4;
  add(out[0], src, at, gain * Math.cos(a), wrap);
  add(out[1], src, at, gain * Math.sin(a), wrap);
  return out;
}

// --- periodic sources ----------------------------------------------------------------------------------------------
/** One cycle built from partials [[harmonic, amp, phase?], …], 2048 points and a guard sample. */
export function table(partials) {
  const N = 2048, t = new Float32Array(N + 1);
  for (const [h, a, p = 0] of partials) {
    const w = TAU * h / N;
    for (let i = 0; i < N; i++) t[i] += a * Math.sin(w * i + p);
  }
  t[N] = t[0];
  return t;
}
/** Read a table at a moving frequency and level. f and a are numbers or functions of seconds, sampled every 32 samples. */
export function osc(out, tab, f, a = 1, { at = 0, dur = null, phase = 0 } = {}) {
  const s = Math.round(at * SR), n = Math.min(out.length - s, dur === null ? Infinity : len(dur)), F = typeof f === 'function',
    A = typeof a === 'function', N = tab.length - 1;
  let ph = phase * N, inc = (F ? f(0) : f) * N / SR, g = A ? a(0) : a, dInc = 0, dg = 0;
  for (let i = 0; i < n; i++) {
    if ((i & 31) === 0) {
      const t = (i + 32) / SR;
      if (F) dInc = (f(t) * N / SR - inc) / 32;
      if (A) dg = (a(t) - g) / 32;
    }
    const k = ph | 0, u = ph - k;
    out[s + i] += (tab[k] + (tab[k + 1] - tab[k]) * u) * g;
    ph += inc;
    while (ph >= N) ph -= N;
    while (ph < 0) ph += N;
    inc += dInc;
    g += dg;
  }
  return out;
}
export const SINE = table([[1, 1]]);

// --- shaping -------------------------------------------------------------------------------------------------------
/** Multiply by fn(seconds, 0..1), read every 32 samples. */
export function shape(x, fn) {
  const N = x.length;
  let g = fn(0, 0), d = 0;
  for (let i = 0; i < N; i++) {
    if ((i & 31) === 0) d = (fn(Math.min(i + 32, N) / SR, Math.min(1, (i + 32) / N)) - g) / 32;
    x[i] *= g;
    g += d;
  }
  return x;
}
/** Raised-cosine ends, seconds. */
export function fade(x, a = .003, b = .02) {
  const na = Math.min(len(a), x.length >> 1), nb = Math.min(len(b), x.length >> 1);
  if (a > 0) { for (let i = 0; i < na; i++) x[i] *= .5 - .5 * Math.cos(Math.PI * i / na); }
  if (b > 0) { for (let i = 0; i < nb; i++) x[x.length - 1 - i] *= .5 - .5 * Math.cos(Math.PI * i / nb); }
  return x;
}
export function scale(x, g) {
  for (let i = 0; i < x.length; i++) x[i] *= g;
  return x;
}
export function reverse(x) {
  return x.reverse();
}
/** Gentle saturation that leaves quiet signals alone. */
export function warm(x, drive = 1) {
  const k = Math.tanh(drive);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * drive) / k;
  return x;
}
/** Something that is never quite steady: friction that grips and lets go, breath that flutters. Noise below hz, −1..1, as a
 *  function of the sample index. */
export function unsteady(n, hz, r) {
  const x = white(new Float32Array(n), r);
  filter(x, 'lp', hz, .7);
  const peak = peakOf([x]);
  return i => x[i] / peak;
}

// --- level ---------------------------------------------------------------------------------------------------------
// Every sound is balanced by loudness, not by peak: BS.1770 K-weighting, the loudest 400 ms. A mix written in LUFS can be
// read, argued about and changed; a mix written in peak amplitudes cannot.
export function loudness(chans, window = .4) {
  const cells = cellsOf(chans[0]);
  for (const ch of chans) weigh(ch, cells);
  return loudest(cells, window);
}
const CELL = .05; // seconds: how finely the loudest moment is looked for
const cellsOf = ch => new Float64Array(Math.ceil(ch.length / (SR * CELL)) + 1);
/** Add the K-weighted energy of one channel to its cells. */
function weigh(ch, cells) {
  const hop = SR * CELL, a = coef('hs', 1682, .7072, 4), b = coef('hp', 38.1, .5);
  let p1 = 0, p2 = 0, q1 = 0, q2 = 0;
  for (let i = 0; i < ch.length; i++) {
    // a trace far below hearing: in real silence the filters would fade into numbers so small that processors take thirty times as long
    const s = ch[i] + (i & 1 ? 1e-9 : -1e-9), u = a[0] * s + p1;
    p1 = a[1] * s - a[3] * u + p2;
    p2 = a[2] * s - a[4] * u;
    const y = b[0] * u + q1;
    q1 = b[1] * u - b[3] * y + q2;
    q2 = b[2] * u - b[4] * y;
    cells[(i / hop) | 0] += y * y;
  }
}
function loudest(cells, window) {
  const w = Math.round(window / CELL);
  let best = 0, run = 0;
  for (let i = 0; i < cells.length - 1; i++) {
    run += cells[i];
    if (i >= w) run -= cells[i - w];
    if (run > best) best = run;
  }
  return -.691 + 10 * Math.log10(best / (w * SR * CELL) + 1e-15);
}
export function peakOf(chans) {
  let p = 0;
  for (const ch of chans)
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]);
      if (a > p) p = a;
    }
  return p;
}
/** Finish a sound: no DC, the loudest moment at `lufs`, no sample past `ceiling`. Takes one array or [L, R], returns channels.
 *  A loop loses its mean, which leaves it periodic; a one-shot goes through a 14 Hz high-pass, which leaves its ends at zero. */
export const finish = (chans, lufs, loop = false, ceiling = .89) => whole(finishInSlices(chans, lufs, loop, ceiling));
export function* finishInSlices(chans, lufs, loop = false, ceiling = .89) {
  const all = Array.isArray(chans) ? chans : [chans], cells = cellsOf(all[0]);
  yield;
  for (const ch of all) {
    if (loop) centre(ch);
    else biquad(ch, coef('hp', 14, .6));
    yield;
    weigh(ch, cells);
    yield;
  }
  let gain = gainOf(lufs - loudest(cells, .4));
  const peak = peakOf(all) * gain;
  if (peak > ceiling) gain *= ceiling / peak;
  for (const ch of all) scale(ch, gain);
  return all;
}
function centre(x) {
  let mean = 0;
  for (let i = 0; i < x.length; i++) mean += x[i];
  mean /= x.length;
  for (let i = 0; i < x.length; i++) x[i] -= mean;
}
