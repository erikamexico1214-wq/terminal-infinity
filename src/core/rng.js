// Deterministic randomness: the terminal must look the same when you turn around.
export function hash(...n) {               // integers in, uint32 out
  let h = 0x9e3779b9;
  for (let i = 0; i < n.length; i++) {
    h ^= (n[i] | 0) + 0x9e3779b9 + (h << 6) + (h >>> 2);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  }
  return h >>> 0;
}
export const hash01 = (...n) => hash(...n) / 4294967296;
/** Small fast PRNG (mulberry32). const r = rng(seed); r() → [0,1) */
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (lo, hi) => lo + Math.floor((hi - lo + 1) * f());       // inclusive
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  f.chance = p => f() < p;
  return f;
}
