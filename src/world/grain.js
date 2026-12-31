// Dust, grime and specks for printed and painted things: one small tiling texture, computed once per system that uses it.
import * as THREE from 'three';
import { rng } from '../core/rng.js';

/** Tiling gradient noise for dust and smears: r broad mottling, g finer grime, b specks and streaks. */
export function grainTexture() {
  const N = 128, d = new Uint8Array(N * N * 4), r = rng(314), dirs = Float32Array.from({ length: 4096 * 2 }, (_, k) => (k & 1 ? 0 : r() * Math.PI * 2));
  const grad = (n, x, y, X, Y) => { const a = dirs[((((Y % n) + n) % n) * n + (((X % n) + n) % n) + n * 57 & 4095) * 2]; return Math.cos(a) * (x - X) + Math.sin(a) * (y - Y); };
  const noise = (n, u, v) => { const x = u * n, y = v * n, X = Math.floor(x), Y = Math.floor(y), f = x - X, g = y - Y, s = f * f * f * (f * (f * 6 - 15) + 10), t = g * g * g * (g * (g * 6 - 15) + 10);
    const a = grad(n, x, y, X, Y), b = grad(n, x, y, X + 1, Y), c = grad(n, x, y, X, Y + 1), e = grad(n, x, y, X + 1, Y + 1); return (a + (b - a) * s) * (1 - t) + (c + (e - c) * s) * t; };
  const byte = v => Math.max(0, Math.min(255, 127.5 + 255 * v));
  for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) {
    const u = x / N, v = y / N, a = noise(4, u, v) + .5 * noise(8, u, v) + .25 * noise(16, u, v), b = noise(12, u, v) + .6 * noise(26, u, v) + .4 * noise(52, u, v);
    d[o] = byte(a * .8); d[o + 1] = byte(b * .7); d[o + 2] = byte(noise(30, u, v) * 1.1); d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
