// The endless building: which module stands where, which cells exist right now, how bright each one is, and what is walkable.
//
// The lattice repeats every 16 cells along the concourse and every 2 piers across it, so walking far enough in any direction
// brings the player back to the Machine. Everything that is not architecture (gate numbers, lamps, people, litter) is seeded
// from absolute coordinates instead and never repeats.
import * as THREE from 'three';
import { hash, hash01, rng } from '../core/rng.js';
import { CELL, CELL_TEX } from '../render/surface.js';

export const PERIOD_X = 16, PERIOD_Z = 8;                       // in cells: 8 lattice steps in z = 2 piers + their bridges
export const VIEW = 8;                                          // cells shown along a pier in each direction
const ROW0 = ['hub', 'gate_a', 'transit', '*', 'gate_a', 'gate_b', 'gate_a', 'transit', 'junction', 'gate_b', '*', 'gate_a', 'transit', 'gate_b', 'gate_a', 'transit'];
const ROW1 = ['junction', 'gate_b', 'gate_a', '*', 'transit', 'gate_a', 'gate_b', 'transit', 'junction', 'gate_a', 'transit', '*', 'gate_b', 'gate_a', '*', 'transit'];
export const LANDMARKS = ['baggage', 'dutyfree', 'lounge', 'security', 'gate_inf'];        // index = crystal id
const mod = (a, n) => ((a % n) + n) % n;

export class World {
  constructor({ library, shared, seed = 1 }) {
    this.lib = library; this.shared = shared; this.group = new THREE.Group(); this.group.matrixWorldAutoUpdate = false; this.cells = new Map(); this.pool = new Map(); this.reduceFlashing = false;
    const data = this.light = new Float32Array(CELL_TEX * CELL_TEX * 3 * 4); this.tex = new THREE.DataTexture(data, CELL_TEX, CELL_TEX * 3, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; shared.tCells.value = this.tex;
    this.surge = 0; this.pulse = null; this.lapX = 0; this.lapZ = 0; this.time = 0; this.w = new Float32Array(8); this.ix = new Int32Array(8); this.level = [1, 1, 1, 1, 1]; this.setSeed(seed); this.onCell = null; this.offCell = null;
  }
  /** A new run: the five landmark rooms swap places. */
  setSeed(seed) {
    this.seed = seed; const order = [0, 1, 2, 3, 4], r = rng(hash(seed, 77)); for (let i = 4; i > 0; i--) { const j = r.int(0, i); [order[i], order[j]] = [order[j], order[i]]; }
    let k = 0; const fill = row => row.map(m => m === '*' ? LANDMARKS[order[k++]] : m); this.rows = [fill(ROW0), fill(ROW1)]; this.lapX = this.lapZ = 0;
  }
  /** Module standing at lattice position (cx, cz), or null for open apron. */
  moduleAt(cx, cz) { const k = mod(cz, 4), i = mod(cx, PERIOD_X); return k === 0 ? this.rows[mod(cz, PERIOD_Z) / 4][i] : (i === 0 || i === 8) ? 'bridge' : null; }
  /** Lattice position of a landmark nearest to a point: [cx, cz]. */
  locate(name, x, z) {
    let best = null, bd = 1e9; const px = x / CELL, pz = z / CELL;
    for (let r = 0; r < 2; r++) this.rows[r].forEach((m, i) => { if (m !== name) return; const cx = i + PERIOD_X * Math.round((px - i) / PERIOD_X), cz = r * 4 + PERIOD_Z * Math.round((pz - r * 4) / PERIOD_Z), d = this.walkDistance(x, z, cx * CELL, cz * CELL); if (d < bd) { bd = d; best = [cx, cz]; } });
    return best;
  }
  /** Length of the shortest route along piers and bridges (not a straight line through the apron). */
  walkDistance(x0, z0, x1, z1) {
    const r0 = Math.round(z0 / 96), r1 = Math.round(z1 / 96); if (r0 === r1 && Math.abs(z0 - r0 * 96) <= 12.5) return Math.hypot(x1 - x0, z1 - z0);
    let best = 1e9; const w = CELL * 8; for (let k = Math.floor(Math.min(x0, x1) / w); k <= Math.ceil(Math.max(x0, x1) / w); k++) best = Math.min(best, Math.abs(x0 - k * w) + Math.abs(x1 - k * w)); return best + Math.abs(z1 - z0);
  }
  /** Direction to walk next from (x,z) towards a target, as a unit vector [dx,dz], following the building. */
  route(x, z, tx, tz, out = [0, 0]) {
    const r0 = Math.round(z / 96), dz = z - r0 * 96, r1 = Math.round(tz / 96), w = CELL * 8; let gx, gz;
    if (Math.abs(dz) > 12.2) { gx = Math.round(x / w) * w; const up = tz > z; gz = (up ? Math.floor(z / 96) + 1 : Math.ceil(z / 96) - 1) * 96; if (Math.abs(gz - z) < 14) gx = x; }                              // on a bridge: walk to its end
    else if (r0 === r1) { gx = tx; gz = Math.abs(tx - x) > 12 ? r0 * 96 : tz; }
    else { let bk = 0, bd = 1e9; for (let k = Math.floor(Math.min(x, tx) / w); k <= Math.ceil(Math.max(x, tx) / w); k++) { const d = Math.abs(x - k * w) + Math.abs(tx - k * w); if (d < bd) { bd = d; bk = k; } } gx = bk * w; gz = r0 * 96; if (Math.abs(x - gx) < 3.4) gz += Math.sign(tz - z) * 60; }
    const l = Math.hypot(gx - x, gz - z) || 1; out[0] = (gx - x) / l; out[1] = (gz - z) / l; return out;
  }

  // ------------------------------------------------------------------ light states
  /** Stable personality of a cell's tubes. */
  personality(cx, cz) {
    const ax = cx + this.lapX * PERIOD_X, az = cz + this.lapZ * PERIOD_Z, m = this.moduleAt(cx, cz), h = hash01(this.seed, ax, az, 5), calm = (n, d) => hash01(this.seed, ax + n, az, 5) > d;
    if (m === 'hub') return { kind: 'hub', own: .55, haze: .12 }; if (LANDMARKS.includes(m)) return { kind: 'room', own: { baggage: .62, dutyfree: .30, lounge: .20, security: .85, gate_inf: .34 }[m], haze: .13, flick: .6 }; if (m === 'junction') return { kind: 'normal', own: .9, haze: .16 };
    if (h < .17 && calm(-1, .17) ) return { kind: 'dark', own: .03, haze: .10 }; if (h < .34) return { kind: 'dim', own: .38, haze: .14 }; if (h < .44) return { kind: 'failing', own: .72, haze: .16 }; return { kind: 'normal', own: .92 + .16 * hash01(ax, az, 9), haze: .165 };
  }
  /** Brightness of a failing ballast at time t: mostly on, then a stutter, sometimes a long drop-out. */
  flicker(seed, t, depth = 1) {
    if (this.reduceFlashing) return 1 - .35 * depth * (.5 + .5 * Math.sin(t * .6 + seed % 7));
    const slot = Math.floor(t / 2.7), h = hash01(seed, slot), f = t / 2.7 - slot; if (h < .45) return 1; const n = 3 + Math.floor(h * 9), k = Math.floor(f * n * 3), g = hash01(seed, slot, k); if (h > .9 && f > .3 && f < .85) return 1 - .97 * depth; return g > .42 ? 1 : 1 - depth * (.45 + .5 * g);
  }
  cellLight(cx, cz, c) {
    const t = this.time, p = c?.p || this.personality(cx, cz), s = hash(this.seed, cx + this.lapX * PERIOD_X, cz + this.lapZ * PERIOD_Z, 31); let own = p.own, fl = this.flicker(s, t), acc = 1, fr = 1, fg = 1, fb = 1;
    if (p.kind === 'failing') own *= .35 + .65 * this.flicker(s ^ 0x5bd1, t * .8, .9); if (p.kind === 'dark') { fl *= .15; acc = .85; }
    if (this.pulse) {                                              // a breath of the crystal's colour that travels through the tubes towards it
      const q = this.pulse, d = this.walkDistance(cx * CELL, cz * CELL, q.x, q.z) / CELL, w = .5 + .5 * Math.cos((d * .9 + t * 1.05) * Math.PI * 2 / 3.2), k = q.k * w ** 6 * Math.max(0, 1 - d / 9) * (p.kind === 'dark' ? .25 : 1); fr = 1 + (q.r * 1.7 - 1) * k; fg = 1 + (q.g * 1.7 - 1) * k; fb = 1 + (q.b * 1.7 - 1) * k; own *= 1 + .25 * k;
    }
    const L = this.level, gain = L[0]; let special = 1, flash = 0, haze = p.haze; own = own * gain; acc *= L[1];
    if (this.surge && this.surgeFn) { const o = this.surgeFn(cx, cz, t); own = own * o.own + o.add; fr *= o.r; fg *= o.g; fb *= o.b; acc *= o.acc; fl *= o.own; haze *= o.haze; }
    if (this.flashFn) flash = this.flashFn(t);
    const o0 = ((cx & 31) + (cz & 31) * CELL_TEX) * 4, N = CELL_TEX * CELL_TEX * 4, a = this.light; a[o0] = own * fr; a[o0 + 1] = own * fg; a[o0 + 2] = own * fb; a[o0 + 3] = acc; const f = fl * gain; a[N + o0] = f * fr; a[N + o0 + 1] = f * fg; a[N + o0 + 2] = f * fb; a[N + o0 + 3] = flash; a[2 * N + o0] = special * L[2]; a[2 * N + o0 + 1] = special * L[3]; a[2 * N + o0 + 2] = special * L[4]; a[2 * N + o0 + 3] = haze;
    if (c) { c.own = own; c.fl = fl; }
  }

  // ------------------------------------------------------------------ streaming
  static key(cx, cz) { return (cx + 512) * 1024 + cz + 512; }
  /** Cells wanted around the player. Order = priority. */
  *wanted(px, pz) {
    const cx = Math.round(px / CELL), row = Math.round(pz / 96), dz = pz - row * 96, onBridge = Math.abs(dz) > 11.5, r2 = row + Math.sign(dz || 1), bi = Math.round(px / (CELL * 8)) * 8;
    if (!onBridge) { yield [cx, row * 4]; for (let d = 1; d <= VIEW; d++) { yield [cx + d, row * 4]; yield [cx - d, row * 4]; } }
    else { const cz = Math.round(pz / CELL); yield [bi, cz]; for (const r of [row, r2]) { for (let d = 0; d <= 3; d++) { yield [bi + d, r * 4]; if (d) yield [bi - d, r * 4]; } } for (let k = 1; k < 4; k++) yield [bi, Math.min(row, r2) * 4 + k]; }
    for (let b = Math.ceil((cx - 6) / 8) * 8; b <= cx + 6; b += 8) for (const s of [1, -1]) { for (let k = 1; k < 4; k++) yield [b, row * 4 + s * k]; if (Math.abs(b - cx) <= 1) { yield [b, (row + s) * 4]; yield [b + 1, (row + s) * 4]; yield [b - 1, (row + s) * 4]; for (let k = 1; k < 4; k++) yield [b, (row + s) * 4 + s * k]; } }
  }
  update(camPos, dt) {
    this.time += dt; const want = this.want ??= new Set(); want.clear(); let made = 0;
    for (const [cx, cz] of this.wanted(camPos.x, camPos.z)) {
      const key = World.key(cx, cz); if (want.has(key)) continue; want.add(key); let c = this.cells.get(key);
      if (!c) { const name = this.moduleAt(cx, cz), def = name && (this.lib.modules.get(name) || this.lib.modules.get(name === 'bridge' ? '-' : this.fallback)); if (!def) continue; c = this.spawn(cx, cz, def, name, key); made++; }
      const d = Math.max(Math.abs(cx * CELL - camPos.x), Math.abs(cz * CELL - camPos.z)) / CELL, near = d < 1.6; if (near !== c.near) { c.near = near; for (let g = 0; g < 4; g++) { const on = c.dress >> g & 1; if (c.inst.near[g]) { c.inst.near[g].visible = on && near; c.inst.far[g].visible = on && !near; c.inst.mirror[g].visible = !!on; } } }
      this.cellLight(cx, cz, c);
    }
    for (const [key, c] of this.cells) if (!want.has(key)) this.despawn(key, c);
    this.tex.needsUpdate = true; return made;
  }
  spawn(cx, cz, def, name, key) {
    const list = this.pool.get(def) || this.pool.set(def, []).get(def), inst = list.pop() || def.createInstance(), ax = cx + this.lapX * PERIOD_X, az = cz + this.lapZ * PERIOD_Z, bridge = mod(cz, 4) !== 0, flip = !bridge && ['gate_a', 'gate_b', 'transit'].includes(name) && hash(ax, az, 3) & 1;
    const c = { cx, cz, ax, az, name, def, inst, rot: bridge ? -Math.PI / 2 : flip ? Math.PI : 0, p: this.personality(cx, cz), near: null, dress: 1 | (hash(this.seed, ax, az, 11) & 7) << 1, h: hash(this.seed, ax, az, 1) };
    c.cos = Math.round(Math.cos(c.rot)); c.sin = Math.round(Math.sin(c.rot)); inst.root.position.set(cx * CELL, 0, cz * CELL); inst.root.rotation.y = c.rot; inst.root.updateMatrix(); this.group.add(inst.root); inst.root.updateMatrixWorld(true); this.cells.set(key, c); this.onCell?.(c); return c;
  }
  despawn(key, c) { this.offCell?.(c); this.group.remove(c.inst.root); this.pool.get(c.def).push(c.inst); this.cells.delete(key); }
  cellAt(x, z) { const cx = Math.round(x / CELL), cz = Math.round(z / CELL); return this.cells.get(World.key(cx, cz)); }
  /** World → module space of a cell. three's rotation by angle a about +y. */
  toLocal(c, x, z, out) { const dx = x - c.cx * CELL, dz = z - c.cz * CELL; out[0] = dx * c.cos - dz * c.sin; out[1] = dx * c.sin + dz * c.cos; return out; }
  toWorld(c, lx, lz, out) { out[0] = c.cx * CELL + lx * c.cos + lz * c.sin; out[1] = c.cz * CELL - lx * c.sin + lz * c.cos; return out; }

  // ------------------------------------------------------------------ queries
  /** Distance in metres to the nearest obstacle (0 = inside one). */
  clearance(x, z, crouch = 0) {
    const c = this.cellAt(x, z); if (!c) return 0; const l = this.toLocal(c, x, z, this._l ??= [0, 0]), w = c.def.walk, hx = c.def.meta.half[0], hz = c.def.meta.half[1]; const fx = (l[0] + hx) / w.cell - .5, fz = (l[1] + hz) / w.cell - .5; if (fx < -.51 || fz < -.51 || fx > w.w - .49 || fz > w.h - .49) return 0;
    const x0 = Math.min(Math.max(Math.floor(fx), 0), w.w - 1), z0 = Math.min(Math.max(Math.floor(fz), 0), w.h - 1), x1 = Math.min(x0 + 1, w.w - 1), z1 = Math.min(z0 + 1, w.h - 1), u = Math.min(Math.max(fx - x0, 0), 1), v = Math.min(Math.max(fz - z0, 0), 1), D = w.data, at = (i, j) => D[(j * w.w + i) * 2 + crouch];
    return ((at(x0, z0) * (1 - u) + at(x1, z0) * u) * (1 - v) + (at(x0, z1) * (1 - u) + at(x1, z1) * u) * v) / 100;
  }
  /** Ambient cube (18 floats, world axes) at a point, including the current state of the lamps. */
  ambientAt(x, y, z, out) {
    const c = this.cellAt(x, z); if (!c) { out.fill(.02); return out; } const l = this.toLocal(c, x, z, this._l ??= [0, 0]), g = c.def.probes, D = g.data, lut = g.lut, R = g.range, a = this.light, N = CELL_TEX * CELL_TEX * 4; g.locate(l[0], y, l[1], this.w, this.ix);
    const at = (i, j) => ((i & 31) + (j & 31) * CELL_TEX) * 4, o = at(c.cx, c.cz), oL = at(c.cx - c.cos, c.cz + c.sin), oR = at(c.cx + c.cos, c.cz - c.sin), fl = a[N + o + 3];
    for (let d = 0; d < 6; d++) {
      let r = 0, gg = 0, b = 0;
      for (let k = 0; k < 8; k++) { const w = this.w[k]; if (w <= 0) continue; const q = (this.ix[k] * 6 + d) * 12, s0 = lut[D[q + 6]] * R[2], s1 = lut[D[q + 7]] * R[3], f = lut[D[q + 8]] * R[4], sp = lut[D[q + 9]] * R[5], fz = lut[D[q + 10]] * R[6] * fl, ac = a[o + 3] * R[1];
        r += w * (lut[D[q]] * R[0] * a[o] + lut[D[q + 3]] * ac + s0 * a[oL] + s1 * a[oR] + f * a[N + o] + sp * a[2 * N + o] + fz * .75);
        gg += w * (lut[D[q + 1]] * R[0] * a[o + 1] + lut[D[q + 4]] * ac + s0 * a[oL + 1] + s1 * a[oR + 1] + f * a[N + o + 1] + sp * a[2 * N + o + 1] + fz * .85);
        b += w * (lut[D[q + 2]] * R[0] * a[o + 2] + lut[D[q + 5]] * ac + s0 * a[oL + 2] + s1 * a[oR + 2] + f * a[N + o + 2] + sp * a[2 * N + o + 2] + fz); }
      // rotate the module's axes into the world's: only quarter turns occur
      const e = d === 2 || d === 3 ? d : this.dirToWorld(d, c); out[e * 3] = r; out[e * 3 + 1] = gg; out[e * 3 + 2] = b;
    }
    return out;
  }
  dirToWorld(d, c) { const lx = d === 0 ? 1 : d === 1 ? -1 : 0, lz = d === 4 ? 1 : d === 5 ? -1 : 0, x = lx * c.cos + lz * c.sin, z = -lx * c.sin + lz * c.cos; return x > .5 ? 0 : x < -.5 ? 1 : z > .5 ? 4 : 5; }
  dispose() { this.tex.dispose(); }
}
