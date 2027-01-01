// Pacing. Knows how close the player is to the next crystal and lets the building show it: a breath of colour that runs through
// the tubes towards it, lamps that go out ahead, lightning over the apron, and at the end the surge. It never touches the player.
import { hash01, rng } from '../core/rng.js';
import { CELL } from '../render/surface.js';
import { CRYSTALS } from './crystals.js';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ease = x => x * x * (3 - 2 * x);
const PLAIN = new Set(['gate_a', 'gate_b', 'transit', 'junction']);
export const SENSE = 40;                                            // metres of walking at which a crystal begins to be felt
/** Seconds into the surge, shared with the sound: the building charges, everything is cut, and comes back changed. */
export const SURGE = { cut: 6.55, hit: 6.8, end: 9 };

export class Director {
  constructor({ world, pipe, audio = null }) {
    Object.assign(this, { world, pipe, audio }); this.calm = false; this.pulse = { x: 0, z: 0, r: 1, g: 1, b: 1, k: 0 }; world.fx.push((cx, cz, t, m, c) => this.shade(cx, cz, t, m, c)); this.reset(1);
  }
  reset(seed) {
    this.r = rng(seed ^ 0x51ab); this.id = -1; this.dist = 1e9; this.strength = 0; this.idle = 0; this.black = null; this.nextBlack = 75; this.nextFlash = 14; this.bolt = null; this.dip = null; this.surge = null; this.after = 0; this.shake = 0; this.insight = 0; this.world.flash = 0; this.world.pulse = null; this.flash = 0;
    const L = this.pipe.look; L.warp = L.flash = L.strain = 0; L.aberration = .0014; L.exposure = 1;
  }
  /** The whole building holds its breath. */
  breathe(depth = .75, hold = .9, rise = 3.2) { this.dip = { t: 0, k: 0, depth: this.calm ? depth * .5 : depth, hold, rise }; }
  /** @param hub [cx, cz] of the Machine's rotunda */
  startSurge(hub) { this.surge = { t: 0, x: hub[0] * CELL, z: hub[1] * CELL, cx: hub[0], cz: hub[1] }; this.black = null; this.world.pulse = null; }

  /** Everything that changes a lamp, in one place. Called for every cell and frame by the world. */
  shade(cx, cz, t, m, c) {
    if (this.dip) m.own *= 1 - this.dip.k * this.dip.depth;
    const b = this.black; if (b && cz === b.cz) {
      const i = (cx - b.cx) * b.dir; if (i >= 0 && i < b.n) { const off = (b.n - 1 - i) * .62, on = b.hold + i * .5, q = b.t; if (q > off && q < on) { m.own *= this.calm ? 1 - .9 * ease(clamp((q - off) / 1.4)) : q < off + .09 ? .4 : .015; m.acc *= .8; } else if (q >= on && q < on + .7) m.own *= this.calm ? .1 + .9 * ease((q - on) / .7) : hash01(cx, Math.floor(q * 17)) > .45 ? 1.1 : .1; }
    }
    const s = this.surge; if (!s) return; const hub = cx === s.cx && cz === s.cz, d = (c.far ??= this.world.walkDistance(cx * CELL, cz * CELL, s.x, s.z)) / CELL, q = s.t;
    if (q < SURGE.cut) {
      const k = q / SURGE.cut, ph = d * .5 - q * q * .11, w = this.calm ? .5 : (.5 + .5 * Math.cos(ph * Math.PI * 2)) ** 3, col = CRYSTALS[(((Math.floor(ph + .5) % 5) + 5) % 5)].color, tint = clamp((.2 + .75 * k) * w), gain = 1 + (.15 + (this.calm ? .7 : 1.9) * k * k) * w - .35 * k * (1 - w);
      m.r *= 1 + (col[0] * 1.6 - 1) * tint; m.g *= 1 + (col[1] * 1.6 - 1) * tint; m.b *= 1 + (col[2] * 1.6 - 1) * tint; m.own *= gain; m.add += .25 * k * w; m.haze *= 1 + .5 * k; m.acc *= 1 + .4 * k * w; m.special *= 1 + k;
    } else if (q < SURGE.hit) { m.own *= 0; m.add = 0; m.acc *= .05; m.special *= .2; }
    else { const h = q - SURGE.hit, pop = this.calm ? 0 : Math.exp(-h * 2.6) * Math.max(0, 1 - d * .25), rest = hub ? .16 : .11 * (.6 + .4 * hash01(cx, cz, 3)); m.own *= rest + pop * 2.2; m.r *= 1.15; m.b *= .8; m.acc *= .25 + .35 * ease(clamp(h / 5)); m.special *= 1; m.haze *= 1.35; }
  }

  /**
   * @param s { player: Vector3, camera, speed, stage 0..5, remaining: [ids], places: Vector3[5], stamina, playing: bool }
   */
  update(dt, s) {
    const w = this.world, t = w.time, r = this.r, P = s.player, L = this.pipe.look;
    // ---- the nearest crystal
    let id = -1, d = 1e9; for (const i of s.remaining) { const q = s.places[i], e = w.walkDistance(P.x, P.z, q.x, q.z); if (e < d - (i === this.id ? 6 : 0)) { d = e; id = i; } } if (id !== this.id) { this.id = id; this.strength *= .3; } this.dist = d;
    const near = clamp(1 - d / SENSE), k = id < 0 ? 0 : ease(near); this.strength += (k - this.strength) * Math.min(1, dt * 1.6); this.idle = this.strength > .1 ? 0 : this.idle + dt;
    if (id >= 0 && !this.surge) { const p = this.pulse, c = CRYSTALS[id].color; p.x = s.places[id].x; p.z = s.places[id].z; p.r = c[0]; p.g = c[1]; p.b = c[2]; this.insight = Math.max(0, this.insight - dt); const clear = this.insight > 0 ? .42 * clamp(this.insight / 4) : 0;       // somebody else's glasses
      p.k += ((.27 + Math.max(.38 * this.strength + .14 * clamp((this.idle - 45) / 60), clear)) * (this.calm ? .6 : 1) - p.k) * Math.min(1, dt * (clear ? 2 : .8)); w.pulse = p; } else w.pulse = null;
    if (this.dip) { const q = this.dip; q.t += dt; q.k = q.t < .12 ? q.t / .12 : q.t < .12 + q.hold ? 1 : 1 - ease(clamp((q.t - .12 - q.hold) / q.rise)); if (q.t > .12 + q.hold + q.rise) this.dip = null; }
    // ---- the lamps ahead go out, one hall after another, and come back as if nothing had happened
    if (this.black) { const b = this.black; b.t += dt; for (let i = 0; i < b.n; i++) { const off = (b.n - 1 - i) * .62, on = b.hold + i * .5; for (const [at, bit, name] of [[off, 1, 'tubeTick'], [on, 2, 'tubeRestrike']]) if (b.t > at && !(b.done[i] & bit)) { b.done[i] |= bit; this.audio?.play(name, { pos: { x: (b.cx + i * b.dir) * CELL, y: 4.6, z: b.cz * CELL }, gain: name === 'tubeTick' ? 1.6 : 1, ref: 40 }); } } if (b.t > b.hold + b.n * .5 + 1) this.black = null; }
    else if (s.playing && s.stage >= 1 && !this.surge && this.strength < .25 && (this.nextBlack -= dt) <= 0) {
      const e = s.camera.matrixWorld.elements, dir = -e[8] > .75 ? 1 : e[8] > .75 ? -1 : 0, cx = Math.round(P.x / CELL), cz = Math.round(P.z / CELL); let n = 0;
      if (dir && s.speed > 1 && cz % 4 === 0) while (n < 5 && PLAIN.has(w.moduleAt(cx + dir * (n + 2), cz))) n++; if (n >= 3) { this.black = { t: 0, cx: cx + dir * 2, cz, dir, n, hold: n * .62 + 3.2 + 2.5 * r(), done: new Uint8Array(n) }; this.nextBlack = 85 + 90 * r(); } else this.nextBlack = 4;
    }
    // ---- weather
    if ((this.nextFlash -= dt) <= 0) { this.bolt = { t: 0, k: .3 + .7 * r() ** 2, a: .06 + .1 * r(), b: .22 + .2 * r() }; this.nextFlash = 28 + 75 * r(); }
    let f = 0; if (this.bolt) { const b = this.bolt; b.t += dt; if (this.calm) f = .22 * b.k * Math.sin(Math.min(1, b.t / 1.6) * Math.PI); else for (const [at, g] of [[0, .5], [b.a, 1], [b.b, .7]]) if (b.t > at) f += g * b.k * Math.exp(-(b.t - at) * 11); if (b.t > 1.8) this.bolt = null; } this.flash = w.flash = f;
    // ---- the surge as the player feels it
    if (this.surge) {
      const q = this.surge.t += dt, c = clamp(q / SURGE.cut), h = q - SURGE.hit; this.shake = q < SURGE.cut ? .08 + .75 * c ** 3 : h < 0 ? 0 : 1.1 * Math.exp(-h * 1.7); L.aberration = .0014 + (q < SURGE.cut ? .006 * c ** 3 : .010 * Math.exp(-Math.max(h, 0) * 1.4)); L.warp = h > 0 ? .5 * Math.exp(-h * 1.5) * (this.calm ? .3 : 1) : 0; L.flash = h > 0 ? (this.calm ? .05 : .55) * Math.exp(-h * 5) : 0; if (h > 12) { L.warp = L.flash = 0; this.shake = 0; }
    } else this.shake = 0;
    const tired = 1 - s.stamina; L.strain += (.55 * tired * tired * (s.playing ? 1 : 0) - L.strain) * Math.min(1, dt * 2.5);
  }
}
