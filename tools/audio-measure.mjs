// Measurements for sound that nobody is there to listen to: levels, loudness (BS.1770), steps in the waveform, loop seams,
// and spectrograms as PNG. Pure functions on Float32Arrays at 48 kHz; used by audio-bench.mjs.
import fs from 'node:fs'; import zlib from 'node:zlib';
export const dB = g => 20 * Math.log10(Math.max(g, 1e-9));
const mean = (x, f) => { let s = 0; for (let i = 0; i < x.length; i++) s += f(x[i]); return s / Math.max(1, x.length); };

/** K-weighted power of every 100 ms, summed over channels. */
function blocks(chs, sr = 48000) {
  const hop = sr / 10, n = Math.ceil(chs[0].length / hop), e = new Float64Array(n), a = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, .73248077421585], b = [-1.99004745483398, .99007225036621];
  for (const x of chs) { let p = 0, q = 0, u1 = 0, u2 = 0; for (let i = 0; i < x.length; i++) { const u = a[0] * x[i] + p; p = a[1] * x[i] - a[3] * u + q; q = a[2] * x[i] - a[4] * u; const y = u + u1; u1 = -2 * u - b[0] * y + u2; u2 = u - b[1] * y; e[(i / hop) | 0] += y * y / hop; } }
  return e;
}
const lufs = p => -.691 + 10 * Math.log10(p + 1e-12);
export function loudness(chs) {
  const e = blocks(chs), run = w => { const o = []; for (let i = 0; i + w <= Math.max(e.length, w); i++) { let s = 0; for (let j = 0; j < w; j++) s += e[i + j] || 0; o.push(s / w); } return o; };
  const m = run(4), s = run(30), g1 = m.filter(p => lufs(p) > -70), avg = v => v.reduce((q, p) => q + p, 0) / Math.max(1, v.length), g2 = g1.filter(p => lufs(p) > lufs(avg(g1)) - 10);
  return { integrated: g2.length ? lufs(avg(g2)) : -99, momentary: lufs(Math.max(...m)), short: lufs(Math.max(...s)) };
}
/** Peak between samples, four times oversampled with a windowed sinc. */
export function truePeak(x) { let p = 0; const H = []; for (let k = 1; k < 4; k++) H.push(Array.from({ length: 24 }, (_, i) => { const t = i - 11 - k / 4; return Math.sin(Math.PI * t) / (Math.PI * t) * (.5 + .5 * Math.cos(Math.PI * t / 12.5)); })); for (let i = 12; i < x.length - 13; i++) { const a = Math.abs(x[i]); if (a > p) p = a; if (a > p * .7) for (const h of H) { let s = 0; for (let j = 0; j < 24; j++) s += h[j] * x[i - 11 + j]; if (Math.abs(s) > p) p = Math.abs(s); } } return p; }
/** Steps: one sample-to-sample jump far larger than everything around it. A struck object never looks like this (its first
 *  jump is followed by others just as large); a cut buffer, a jumping gain or a bad loop point always does. */
export function steps(x, floor = .0012, ratio = 5) {
  const W = 48, d = new Float32Array(x.length), out = []; for (let i = 1; i < x.length; i++) d[i] = Math.abs(x[i] - x[i - 1]);
  for (let i = W; i < x.length - W; i++) { if (d[i] < floor || d[i] < d[i - 1] || d[i] < d[i + 1]) continue; let m = 0; for (let j = 3; j < W && m * ratio < d[i]; j++) m = Math.max(m, d[i - j], d[i + j]); if (m * ratio < d[i]) out.push({ at: +(i / 48000).toFixed(4), jump: +dB(d[i]).toFixed(1) }); }
  return out;
}
/** How the last sample meets the first: value and slope mismatch in units of the signal's own typical movement. Under about 4 is ordinary. */
export function seam(x) { const n = x.length, rms = f => Math.sqrt(f), v = rms(mean(x.subarray(1), (_, i) => 0) || 0); let s1 = 0, s2 = 0; for (let i = 2; i < n; i++) { const a = x[i] - x[i - 1], b = a - (x[i - 1] - x[i - 2]); s1 += a * a; s2 += b * b; } s1 = Math.sqrt(s1 / n) + 1e-9; s2 = Math.sqrt(s2 / n) + 1e-9; const j = x[0] - x[n - 1], k = (x[1] - x[0]) - j, l = j - (x[n - 1] - x[n - 2]); return +Math.max(Math.abs(j) / s1, Math.abs(k) / s2, Math.abs(l) / s2, v).toFixed(2); }
export function measure(chs) {
  const L = loudness(chs), pk = Math.max(...chs.map(c => { let p = 0; for (const v of c) p = Math.max(p, Math.abs(v)); return p; })), dc = Math.max(...chs.map(c => Math.abs(mean(c, v => v)))), rms = Math.sqrt(mean(chs[0], v => v * v)), n = chs[0].length, tail = Math.max(...chs.map(c => { let p = 0; for (let i = Math.max(0, n - 96); i < n; i++) p = Math.max(p, Math.abs(c[i])); return p; })), clip = chs.reduce((q, c) => { for (const v of c) if (Math.abs(v) >= .999) q++; return q; }, 0), bad = chs.some(c => c.some(v => !Number.isFinite(v)));
  return { seconds: +(n / 48000).toFixed(2), peak: +dB(pk).toFixed(1), truePeak: +dB(Math.max(...chs.map(truePeak))).toFixed(1), rms: +dB(rms).toFixed(1), integrated: +L.integrated.toFixed(1), momentary: +L.momentary.toFixed(1), dc: +dB(dc).toFixed(0), start: +dB(Math.max(...chs.map(c => Math.abs(c[0])))).toFixed(0), end: +dB(tail).toFixed(0), steps: chs.flatMap(c => steps(c)), clip, bad };
}

export function wav(path, chs, sr = 48000) { const n = chs[0].length, C = chs.length, b = Buffer.alloc(44 + n * C * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * C * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(C, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * C * 2, 28); b.writeUInt16LE(C * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * C * 2, 40); for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < C; c++, o += 2) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(chs[c][i] * 32767))), o); fs.writeFileSync(path, b); }

// --- pictures ----------------------------------------------------------------------------------------------------------
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let l = 2; l <= n; l <<= 1) { const a = -2 * Math.PI / l, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += l) { let c = 1, s = 0; for (let k = 0; k < l / 2; k++) { const p = i + k, q = p + l / 2, xr = re[q] * c - im[q] * s, xi = re[q] * s + im[q] * c; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; const t = c * wr - s * wi; s = c * wi + s * wr; c = t; } } } }
const HEAT = [[0, 0, 3], [30, 12, 60], [90, 20, 110], [160, 42, 100], [220, 80, 60], [248, 150, 30], [252, 235, 150]].map(c => c);
const heat = t => { t = Math.max(0, Math.min(.9999, t)) * (HEAT.length - 1); const i = t | 0, f = t - i; return HEAT[i].map((v, k) => v + (HEAT[i + 1][k] - v) * f); };
/** Waveform above, spectrogram below (40 Hz to 18 kHz, logarithmic, `range` dB deep). marks: [[seconds, text]] drawn as lines. */
export function spectrogram(path, x, { width = 1200, height = 380, range = 85, size = 4096, marks = [], top = null } = {}) {
  const wave = 80, H = height, px = Buffer.alloc((width * 3 + 1) * H), n = x.length, win = Float64Array.from({ length: size }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / size)), S = H - wave, grid = []; let max = -200;
  for (let c = 0; c < width; c++) { const mid = Math.round((c + .5) / width * n), re = new Float64Array(size), im = new Float64Array(size); for (let i = 0; i < size; i++) re[i] = (x[mid - size / 2 + i] || 0) * win[i]; fft(re, im); const col = new Float32Array(S); for (let y = 0; y < S; y++) { const f0 = 40 * 450 ** (y / S), f1 = 40 * 450 ** ((y + 1) / S), a = Math.max(1, Math.floor(f0 / 48000 * size)), b = Math.max(a + 1, Math.ceil(f1 / 48000 * size)); let p = 0; for (let k = a; k < b; k++) p = Math.max(p, re[k] ** 2 + im[k] ** 2); col[y] = 10 * Math.log10(p / (size * size / 16) + 1e-14); if (col[y] > max) max = col[y]; } grid.push(col); }
  const ref = top ?? max, put = (c, y, [r, g, b]) => { const o = y * (width * 3 + 1) + 1 + c * 3; px[o] = r; px[o + 1] = g; px[o + 2] = b; }; let pk = 1e-6; for (const v of x) pk = Math.max(pk, Math.abs(v));
  for (let c = 0; c < width; c++) { const a = Math.floor(c / width * n), b = Math.max(a + 1, Math.floor((c + 1) / width * n)); let lo = 0, hi = 0; for (let i = a; i < b && i < n; i++) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; } const m = wave / 2; for (let y = Math.max(0, Math.round(m - hi / pk * (m - 3))); y <= Math.min(wave - 2, Math.round(m - lo / pk * (m - 3))); y++) put(c, y, [150, 190, 200]); for (let y = 0; y < S; y++) put(c, H - 1 - y, heat((grid[c][y] - ref + range) / range)); }
  for (const f of [100, 1000, 10000]) { const y = H - 1 - Math.round(S * Math.log(f / 40) / Math.log(450)); for (let c = 0; c < width; c += 6) put(c, y, [90, 110, 110]); }
  for (const [t] of marks) { const c = Math.round(t * 48000 / n * width); if (c >= 0 && c < width) for (let y = 0; y < H; y += 3) put(c, y, [80, 255, 140]); }
  const crc = (() => { const T = Array.from({ length: 256 }, (_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1; return i >>> 0; }); return b => { let c = ~0; for (const v of b) c = T[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; }; })(), chunk = (t, d) => { const b = Buffer.alloc(d.length + 12); b.writeUInt32BE(d.length); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, d.length + 8)), d.length + 8); return b; }, head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  fs.writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(px)), chunk('IEND', Buffer.alloc(0))]));
}
