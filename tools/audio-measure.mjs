// Measurements for sound that nobody is there to listen to: levels, loudness (BS.1770), steps in the waveform, loop seams,
// and spectrograms as PNG. Pure functions on arrays of Float32Array (one per channel) at 48 kHz; used by audio-bench.mjs.
import fs from 'node:fs';
import zlib from 'node:zlib';

const RATE = 48000;
export const dB = gain => 20 * Math.log10(Math.max(gain, 1e-9));
const round = (v, digits) => +v.toFixed(digits);

// --- loudness ------------------------------------------------------------------------------------------------------------
// K-weighting at 48 kHz: a high shelf for the head, a high-pass for the ear. [b0, b1, b2, a1, a2]
const SHELF = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585];
const PASS = [1, -2, 1, -1.99004745483398, 0.99007225036621];
const lufs = power => -0.691 + 10 * Math.log10(power + 1e-12);
const mean = a => a.reduce((sum, v) => sum + v, 0) / Math.max(1, a.length);

/** K-weighted power of every 100 ms, summed over the channels. */
function blocks(channels) {
  const hop = RATE / 10, power = new Float64Array(Math.ceil(channels[0].length / hop));
  for (const x of channels) {
    let p1 = 0, p2 = 0, q1 = 0, q2 = 0;
    for (let i = 0; i < x.length; i++) {
      const u = SHELF[0] * x[i] + p1;
      p1 = SHELF[1] * x[i] - SHELF[3] * u + p2;
      p2 = SHELF[2] * x[i] - SHELF[4] * u;
      const y = PASS[0] * u + q1;
      q1 = PASS[1] * u - PASS[3] * y + q2;
      q2 = PASS[2] * u - PASS[4] * y;
      power[(i / hop) | 0] += y * y / hop;
    }
  }
  return power;
}
/** integrated: gated at −70 LUFS and at 10 LU below what is left. momentary, short: the loudest 400 ms and 3 s. */
export function loudness(channels) {
  const power = blocks(channels), windows = width => {
    const out = [];
    for (let i = 0; i + width <= Math.max(power.length, width); i++) {
      let sum = 0;
      for (let j = 0; j < width; j++) sum += power[i + j] || 0;
      out.push(sum / width);
    }
    return out;
  };
  const momentary = windows(4), audible = momentary.filter(p => lufs(p) > -70);
  const gated = audible.filter(p => lufs(p) > lufs(mean(audible)) - 10);
  return {
    integrated: gated.length ? lufs(mean(gated)) : -99,
    momentary: lufs(Math.max(...momentary)),
    short: lufs(Math.max(...windows(30))),
  };
}

// --- peaks, steps, seams ---------------------------------------------------------------------------------------------------
export function peak(x) {
  let top = 0;
  for (let i = 0; i < x.length; i++) top = Math.max(top, Math.abs(x[i]));
  return top;
}
const SINC = [1, 2, 3].map(k => Array.from({ length: 24 }, (_, i) => {
  const t = i - 11 - k / 4;
  return Math.sin(Math.PI * t) / (Math.PI * t) * (0.5 + 0.5 * Math.cos(Math.PI * t / 12.5));
}));
/** The peak between the samples: four times oversampled with a windowed sinc, looked for only near the tops. */
export function truePeak(x) {
  let top = 0;
  for (let i = 12; i < x.length - 13; i++) {
    const here = Math.abs(x[i]);
    if (here > top) top = here;
    if (here <= top * 0.7) continue;
    for (const kernel of SINC) {
      let sum = 0;
      for (let j = 0; j < 24; j++) sum += kernel[j] * x[i - 11 + j];
      top = Math.max(top, Math.abs(sum));
    }
  }
  return top;
}
/** Clicks: one jump from sample to sample that is `ratio` times larger than any other within a millisecond of it. A struck
 *  object never looks like this (its first jump is followed by others just as large); a cut buffer, a gain that jumps or a
 *  bad loop point always does. */
export function steps(x, floor = 0.0012, ratio = 5) {
  const W = RATE / 1000, jump = new Float32Array(x.length), found = [];
  for (let i = 1; i < x.length; i++) jump[i] = Math.abs(x[i] - x[i - 1]);
  for (let i = W; i < x.length - W; i++) {
    if (jump[i] < floor || jump[i] < jump[i - 1] || jump[i] < jump[i + 1]) continue;
    let around = 0;
    for (let j = 3; j < W && around * ratio < jump[i]; j++) around = Math.max(around, jump[i - j], jump[i + j]);
    if (around * ratio < jump[i]) found.push({ at: round(i / RATE, 4), jump: round(dB(jump[i]), 1) });
  }
  return found;
}
/** How the end of a loop meets its beginning: the mismatch in value and in slope, in units of the signal's own ordinary
 *  movement. Anything under about 4 is ordinary too. */
export function seam(x) {
  const n = x.length;
  let first = 0, second = 0;
  for (let i = 2; i < n; i++) {
    const d = x[i] - x[i - 1], dd = d - (x[i - 1] - x[i - 2]);
    first += d * d;
    second += dd * dd;
  }
  const move = Math.sqrt(first / n) + 1e-9, bend = Math.sqrt(second / n) + 1e-9;
  const across = x[0] - x[n - 1], before = x[n - 1] - x[n - 2], after = x[1] - x[0];
  return round(Math.max(Math.abs(across) / move, Math.abs(after - across) / bend, Math.abs(across - before) / bend), 2);
}

export function measure(channels) {
  const n = channels[0].length, L = loudness(channels), most = f => Math.max(...channels.map(f));
  let clip = 0, bad = false;
  for (const x of channels) for (let i = 0; i < n; i++) {
    if (Math.abs(x[i]) >= 0.999) clip++;
    if (!Number.isFinite(x[i])) bad = true;
  }
  return {
    seconds: round(n / RATE, 2),
    peak: round(dB(most(peak)), 1),
    truePeak: round(dB(most(truePeak)), 1),
    integrated: round(L.integrated, 1),
    momentary: round(L.momentary, 1),
    dc: round(dB(most(x => Math.abs(mean(x)))), 0),
    start: round(dB(most(x => Math.abs(x[0]))), 0),
    end: round(dB(most(x => peak(x.subarray(Math.max(0, n - 12))))), 0),
    steps: channels.flatMap(x => steps(x)),
    clip,
    bad,
  };
}

// --- files -----------------------------------------------------------------------------------------------------------------
/** 16-bit PCM. */
export function wav(path, channels) {
  const n = channels[0].length, C = channels.length, bytes = n * C * 2, b = Buffer.alloc(44 + bytes);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + bytes, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(C, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * C * 2, 28);
  b.writeUInt16LE(C * 2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(bytes, 40);
  let at = 44;
  for (let i = 0; i < n; i++) for (const x of channels) {
    b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), at);
    at += 2;
  }
  fs.writeFileSync(path, b);
}
const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
/** rows: 8-bit RGB with one zero byte (no filter) in front of every row. */
function png(path, width, height, rows) {
  const chunk = (type, data) => {
    const b = Buffer.alloc(data.length + 12);
    b.writeUInt32BE(data.length);
    b.write(type, 4);
    data.copy(b, 8);
    let c = ~0;
    for (const v of b.subarray(4, data.length + 8)) c = CRC[(c ^ v) & 255] ^ (c >>> 8);
    b.writeUInt32BE(~c >>> 0, data.length + 8);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head[8] = 8; // bits per channel
  head[9] = 2; // RGB
  const magic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  fs.writeFileSync(path, Buffer.concat([magic, chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
}

// --- pictures ----------------------------------------------------------------------------------------------------------------
/** In place, radix 2. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, wr = Math.cos(2 * Math.PI / size), wi = -Math.sin(2 * Math.PI / size);
    for (let i = 0; i < n; i += size) {
      let c = 1, s = 0;
      for (let p = i; p < i + half; p++) {
        const q = p + half, xr = re[q] * c - im[q] * s, xi = re[q] * s + im[q] * c;
        re[q] = re[p] - xr;
        im[q] = im[p] - xi;
        re[p] += xr;
        im[p] += xi;
        [c, s] = [c * wr - s * wi, c * wi + s * wr];
      }
    }
  }
}
const HEAT = [[0, 0, 3], [30, 12, 60], [90, 20, 110], [160, 42, 100], [220, 80, 60], [248, 150, 30], [252, 235, 150]];
function heat(t) {
  const at = Math.max(0, Math.min(0.9999, t)) * (HEAT.length - 1), i = Math.floor(at);
  return HEAT[i].map((v, k) => v + (HEAT[i + 1][k] - v) * (at - i));
}
const WAVE = 80, LOWEST = 40, OCTAVES = Math.log(450); // rows for the waveform; Hz at the bottom; 40 Hz × 450 = 18 kHz at the top
/** Waveform above, spectrogram below: 40 Hz to 18 kHz, logarithmic, `range` dB deep, dotted lines at 100 Hz, 1 kHz and
 *  10 kHz. marks: seconds at which to draw a line. */
export function spectrogram(path, x, { width = 1200, height = 380, range = 85, marks = [] } = {}) {
  const size = 4096, rows = Buffer.alloc((width * 3 + 1) * height), n = x.length, S = height - WAVE;
  const put = (column, row, [r, g, b]) => {
    const at = row * (width * 3 + 1) + 1 + column * 3;
    rows[at] = r;
    rows[at + 1] = g;
    rows[at + 2] = b;
  };
  const hann = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size));
  const binOf = row => LOWEST * Math.exp(OCTAVES * row / S) / RATE * size, columns = [];
  let top = -200;
  for (let c = 0; c < width; c++) {
    const from = Math.round((c + 0.5) / width * n) - size / 2, column = new Float32Array(S);
    const re = Float64Array.from({ length: size }, (_, i) => (x[from + i] || 0) * hann[i]), im = new Float64Array(size);
    fft(re, im);
    for (let row = 0; row < S; row++) {
      const a = Math.max(1, Math.floor(binOf(row))), b = Math.max(a + 1, Math.ceil(binOf(row + 1)));
      let power = 0;
      for (let k = a; k < b; k++) power = Math.max(power, re[k] ** 2 + im[k] ** 2);
      column[row] = 10 * Math.log10(power / (size * size / 16) + 1e-14);
      top = Math.max(top, column[row]);
    }
    columns.push(column);
  }
  const loudest = Math.max(1e-6, peak(x)), middle = WAVE / 2;
  for (let c = 0; c < width; c++) {
    const from = Math.floor(c / width * n), to = Math.min(n, Math.max(from + 1, Math.floor((c + 1) / width * n)));
    let low = 0, high = 0;
    for (let i = from; i < to; i++) {
      low = Math.min(low, x[i]);
      high = Math.max(high, x[i]);
    }
    const rowOf = v => Math.max(0, Math.min(WAVE - 2, Math.round(middle - v / loudest * (middle - 3))));
    for (let row = rowOf(high); row <= rowOf(low); row++) put(c, row, [150, 190, 200]);
    for (let row = 0; row < S; row++) put(c, height - 1 - row, heat((columns[c][row] - top + range) / range));
  }
  for (const hz of [100, 1000, 10000]) {
    const row = height - 1 - Math.round(S * Math.log(hz / LOWEST) / OCTAVES);
    for (let c = 0; c < width; c += 6) put(c, row, [90, 110, 110]);
  }
  for (const seconds of marks) {
    const c = Math.round(seconds * RATE / n * width);
    if (c >= 0 && c < width) for (let row = 0; row < height; row += 3) put(c, row, [80, 255, 140]);
  }
  png(path, width, height, rows);
}
