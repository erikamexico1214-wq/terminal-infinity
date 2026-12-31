// A very small darkroom. The adverts need pictures that look photographed, and the game has no room to ship any, so they are
// computed: scenes are evaluated per pixel in linear light, given bloom, a film curve and grain, and handed to a 2D canvas where
// the crisp parts and the typography go on top.
//
// Everything that takes time is a generator, so a picture can be exposed a few milliseconds per frame.
import { rng } from '../core/rng.js';

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ---------------------------------------------------------------- noise ----------------------------------------------------- */

const PERM = new Uint8Array(512), GX = new Float32Array(256), GY = new Float32Array(256);
{ const r = rng(0x314), p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = r.int(0, i); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; GX[i] = Math.cos(a); GY[i] = Math.sin(a); } }
/** Gradient noise, about -1..1. */
export function noise(x, y) {
  const X = Math.floor(x), Y = Math.floor(y), f = x - X, g = y - Y, i = X & 255, j = Y & 255, s = f * f * f * (f * (f * 6 - 15) + 10), t = g * g * g * (g * (g * 6 - 15) + 10);
  const a = PERM[PERM[i] + j], b = PERM[PERM[i + 1 & 255] + j], c = PERM[PERM[i] + (j + 1 & 255)], d = PERM[PERM[i + 1 & 255] + (j + 1 & 255)];
  const p = GX[a] * f + GY[a] * g, q = GX[b] * (f - 1) + GY[b] * g, u = GX[c] * f + GY[c] * (g - 1), v = GX[d] * (f - 1) + GY[d] * (g - 1);
  return (p + (q - p) * s + (u + (v - u) * s - p - (q - p) * s) * t) * 1.5;
}
/** Layered noise, about -1..1. */
export function fbm(x, y, n = 4, gain = .5) { let s = 0, a = 1, k = 0; for (let i = 0; i < n; i++) { s += a * noise(x, y); k += a; a *= gain; const X = x * 1.6 + y * 1.2 + 7.3; y = y * 1.6 - x * 1.2 + 3.1; x = X; } return s / k * 1.35; }

/* ---------------------------------------------------------------- geometry -------------------------------------------------- */

/** Signed distance to a rounded rectangle centred on the origin. */
export function roundBox(x, y, hw, hh, r) { const a = Math.abs(x) - hw + r, b = Math.abs(y) - hh + r, u = a > 0 ? a : 0, v = b > 0 ? b : 0; return Math.sqrt(u * u + v * v) + Math.min(Math.max(a, b), 0) - r; }
/** A studio light: how much of the rectangle around direction w (size su x sv, as tangents) lies behind direction d. All arrays xyz, y up, z to camera. */
export function softbox(x, y, z, b) {
  const w = x * b.w[0] + y * b.w[1] + z * b.w[2]; if (w <= .02) return 0;
  const u = Math.abs(x * b.u[0] + y * b.u[1] + z * b.u[2]) / w, v = Math.abs(x * b.v[0] + y * b.v[1] + z * b.v[2]) / w, e = b.edge;
  return (1 - smooth(b.su - e, b.su + e, u)) * (1 - smooth(b.sv - e, b.sv + e, v));
}
/** az, el in degrees (az 0 = behind the camera, + = right); su, sv half sizes as tangents. */
export function light(az, el, su, sv, edge = .08) {
  const a = az * Math.PI / 180, e = el * Math.PI / 180, w = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)], u = [Math.cos(a), 0, -Math.sin(a)];
  return { w, u, v: [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], su, sv, edge };
}

/* ---------------------------------------------------------------- pictures -------------------------------------------------- */

const ENCODE = new Uint8ClampedArray(4097); for (let i = 0; i <= 4096; i++) { const c = i / 4096; ENCODE[i] = 255 * (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055) + .5; }

const film = x => x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14);
/** The colour a radiance will have once developed, for parts drawn directly on the canvas. */
export const css = ([r, g, b], a = 1) => `rgba(${[r, g, b].map(v => ENCODE[clamp(film(Math.max(0, v)), 0, 1) * 4096 | 0]).join(',')},${a})`;

export const newCanvas = (w, h, readable = false) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', readable ? { willReadFrequently: true } : undefined); };

/** One picture in linear light. W x H are the scene's own units (posters are 1000 wide), w x h its pixels. */
export class Photo {
  constructor(w, h, W, H) { this.w = w; this.h = h; this.W = W; this.H = H; this.d = new Float32Array(w * h * 3); this.sx = W / w; this.sy = H / h; }
  /** fn(X, Y, out) for every pixel (or for those inside box [x0, y0, x1, y1]); out holds what is there already. Where fine(X, Y) is
   *  true the pixel is the average of four samples. */
  *expose(fn, box, fine) {
    const { w, h, d, sx, sy } = this, out = [0, 0, 0, 0], x0 = box ? Math.max(0, Math.floor(box[0] / sx)) : 0, y0 = box ? Math.max(0, Math.floor(box[1] / sy)) : 0, x1 = box ? Math.min(w, Math.ceil(box[2] / sx)) : w, y1 = box ? Math.min(h, Math.ceil(box[3] / sy)) : h;
    for (let y = y0; y < y1; y++) {
      for (let x = x0, i = (y * w + x0) * 3; x < x1; x++, i += 3) {
        const X = (x + .5) * sx, Y = (y + .5) * sy, a = d[i], b = d[i + 1], c = d[i + 2]; out[0] = a; out[1] = b; out[2] = c;
        if (fine && fine(X, Y)) {
          let r = 0, u = 0, v = 0; for (let k = 0; k < 4; k++) { out[0] = a; out[1] = b; out[2] = c; fn(X + (k & 1 ? .375 : -.125) * (k & 2 ? -1 : 1) * sx, Y + (k & 1 ? .125 : .375) * (k & 2 ? -1 : 1) * sy, out); r += Math.min(out[0], 4); u += Math.min(out[1], 4); v += Math.min(out[2], 4); }
          d[i] = r / 4; d[i + 1] = u / 4; d[i + 2] = v / 4;
        } else { fn(X, Y, out); d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; }
      }
      if ((y & 15) === 15) yield;
    }
  }
  /** Glow of the lens: everything above `cut`, blurred by `radius` scene units and added back. Worked out at quarter size. */
  *bloom(gain, radius, cut = 1) {
    const { w, h, d } = this, W = w >> 2, H = h >> 2, a = [0, 1, 2].map(() => new Float32Array(W * H));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += Math.max(0, d[((y * 4 + j) * w + x * 4 + i) * 3 + c] - cut); a[c][y * W + x] = Math.min(s / 16, 12); }
    yield; for (const f of a) { blur(f, W, H, radius / this.sx / 4, radius / this.sy / 4); yield; }
    for (let y = 0, i = 0; y < h; y++) {
      const fy = clamp((y - 1.5) / 4, 0, H - 1.001), y0 = fy | 0, ty = fy - y0;
      for (let x = 0; x < w; x++, i += 3) { const fx = clamp((x - 1.5) / 4, 0, W - 1.001), x0 = fx | 0, tx = fx - x0, k = y0 * W + x0; for (let c = 0; c < 3; c++) { const f = a[c]; d[i + c] += gain * ((f[k] * (1 - tx) + f[k + 1] * tx) * (1 - ty) + (f[k + W] * (1 - tx) + f[k + W + 1] * tx) * ty); } }
      if ((y & 63) === 63) yield;
    }
  }
  /** Film curve, grain, and onto the canvas (covering g's own pixels 1:1 when sizes match, scaled otherwise). */
  *develop(g, { exposure = 1, grain = .012, seed = 1 } = {}) {
    const { w, h, d } = this, im = new ImageData(w, h), p = im.data; let q = seed * 7919 | 1;
    for (let i = 0, j = 0, n = w * h; j < n; j++, i += 4) {
      q = Math.imul(q, 1664525) + 1013904223 | 0; const k = j * 3, e = ((q >>> 8 & 4095) + (q >>> 20) - 4095) / 4096 * grain * 1.2;
      for (let c = 0; c < 3; c++) { const y = film(Math.max(0, d[k + c] * exposure)); p[i + c] = ENCODE[clamp(y * (1 + e) + e * .02, 0, 1) * 4096 | 0]; }
      p[i + 3] = 255; if ((j & 65535) === 65535) yield;
    }
    if (g.canvas.width === w && g.canvas.height === h) g.putImageData(im, 0, 0); else { const t = newCanvas(w, h); t.putImageData(im, 0, 0); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(t.canvas, 0, 0, g.canvas.width, g.canvas.height); g.restore(); t.canvas.width = 0; }
  }
}

/** Three box blurs, near enough a Gaussian of standard deviation sx, sy pixels. In place. */
export function blur(f, w, h, sx, sy = sx) {
  const t = new Float32Array(Math.max(w, h));
  const pass = (n, stride, count, step, s) => {
    const r = Math.max(0, Math.round((Math.sqrt(4 * s * s + 1) - 1) / 2)); if (!r) return; const k = 1 / (2 * r + 1);
    for (let l = 0; l < count; l++) { const o = l * step; for (let it = 0; it < 3; it++) { let sum = f[o] * (r + 1); for (let i = 0; i < r; i++) sum += f[o + Math.min(n - 1, i) * stride]; for (let i = 0; i < n; i++) { sum += f[o + Math.min(n - 1, i + r) * stride] - (i ? f[o + Math.max(0, i - r - 1) * stride] : f[o]); t[i] = sum * k; } for (let i = 0; i < n; i++) f[o + i * stride] = t[i]; } }
  };
  pass(w, 1, h, w, sx); pass(h, w, w, 1, sy); return f;
}
/** Rasterise a drawing to a coverage field 0..1. draw(g) works in the photo's scene units and paints in opaque white. */
export function field(photo, draw) {
  const { w, h, W, H } = photo, g = newCanvas(w, h, true); g.scale(w / W, h / H); g.fillStyle = g.strokeStyle = '#fff'; draw(g);
  const p = g.getImageData(0, 0, w, h).data, f = new Float32Array(w * h); for (let i = 0; i < f.length; i++) f[i] = p[i * 4 + 3] / 255; g.canvas.width = 0; return f;
}
/** Bilinear lookup of a field at scene coordinates. */
export function sample(f, photo, X, Y) {
  const { w, h } = photo, x = clamp(X / photo.sx - .5, 0, w - 1.001), y = clamp(Y / photo.sy - .5, 0, h - 1.001), i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * w + i;
  return (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + w] * (1 - u) + f[k + w + 1] * u) * v;
}
