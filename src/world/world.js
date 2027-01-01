// The endless building: which module stands where, which cells exist right now, how bright each one is, and what is walkable.
//
// The lattice repeats every 16 cells along the concourse and every 2 piers across it, so walking far enough in any direction
// brings the player back to the Machine. Everything that is not architecture (gate numbers, lamps, people, litter) is seeded
// from the cell's own coordinates instead and never repeats. Positions stay in one absolute frame; the shaders work relative to
// the camera where precision matters, so a walk of many kilometres needs no re-centring.
import * as THREE from 'three';
import { hash, hash01, rng } from '../core/rng.js';
import { CELL, CELL_TEX } from '../render/surface.js';
import { GROUPS } from './library.js';
import { INFO } from './extras.js';

export const PERIOD_X = 16, PERIOD_Z = 8;                       // in cells: 8 lattice steps in z = 2 piers + their bridges
export const VIEW = 8;                                          // cells shown along a pier in each direction
const ROW0 = ['hub', 'gate_a', 'transit', '*', 'gate_a', 'gate_b', 'gate_a', 'transit', 'junction', 'gate_b', '*', 'gate_a', 'transit', 'gate_b', 'gate_a', 'transit'];
const ROW1 = ['junction', 'gate_b', 'gate_a', '*', 'transit', 'gate_a', 'gate_b', 'transit', 'junction', 'gate_a', 'transit', '*', 'gate_b', 'gate_a', '*', 'transit'];
export const LANDMARKS = ['baggage', 'dutyfree', 'lounge', 'security', 'gate_inf'];        // index = crystal id
const ORDINARY = new Set(['gate_a', 'gate_b', 'transit']);
const mod = (a, n) => ((a % n) + n) % n;
export const PIER = CELL * 4, BRIDGES = CELL * 8;                 // metres between piers, and between bridges along a pier

/** Colour of the "special" light group for rooms the game has not said anything about (see World.special). */
const PLAIN_GLOW = new Float32Array([1, 1, 1]);
const ROOM_TUBES = { baggage: .62, dutyfree: .30, lounge: .20, security: .85, gate_inf: .34, jetway: .8 };

export class World {
  /** @param host another world whose light table this one may use (see SoloWorld) */
  constructor({ library, shared, seed = 1, host = null }) {
    this.lib = library; this.shared = shared; this.group = new THREE.Group(); this.group.matrixAutoUpdate = false; this.cells = new Map(); this.list = []; this.pool = new Map(); this.reduceFlashing = false;
    if (host) { this.light = host.light; this.tex = host.tex; } else { this.light = new Float32Array(CELL_TEX * CELL_TEX * 3 * 4); this.tex = new THREE.DataTexture(this.light, CELL_TEX, CELL_TEX * 3, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; shared.tCells.value = this.tex; }
    this.solid = null; this.pulse = null; this.time = 0; this.w = new Float32Array(8); this.ix = new Int32Array(8); this.level = [1, 1, 1, 1, 1];
    /** Room name → linear colour of its "special" light group: the Machine in the hub, a crystal in its room, black once that is gone. */
    this.special = {}; this.setSeed(seed); this.onCell = null; this.offCell = null; this._l = [0, 0]; this._a = {}; this._b = {}; this._h = {};
    /** Functions (cx, cz, t, m, cell) that may change the light of a cell: m = {own, add, r, g, b, acc, haze, special}, all multiplicative except add. */
    this.fx = []; this.m = { own: 1, add: 0, r: 1, g: 1, b: 1, acc: 1, haze: 1, special: 1 };
  }
  /** A new run: the five landmark rooms swap places. */
  setSeed(seed) {
    this.seed = seed; this.mood = 0; const order = [0, 1, 2, 3, 4], r = rng(hash(seed, 77)); for (let i = 4; i > 0; i--) { const j = r.int(0, i); [order[i], order[j]] = [order[j], order[i]]; }
    let k = 0; const fill = row => row.map(m => m === '*' ? LANDMARKS[order[k++]] : m); this.rows = [fill(ROW0), fill(ROW1)]; this.sig = null;
  }
  /** Drop every cell, for instance because the seed changed. They come back with the next update. */
  clear() { for (const c of [...this.list]) this.despawn(c); this.sig = null; }
  /** Module standing at lattice position (cx, cz), or null for open apron. */
  moduleAt(cx, cz) {
    const k = mod(cz, 4), i = mod(cx, PERIOD_X); if (k === 0) return this.rows[mod(cz, PERIOD_Z) / 4][i]; if (i === 0 || i === 8) return 'bridge';
    return k === 3 && this.rows[mod(cz + 1, PERIOD_Z) / 4][i] === 'gate_inf' ? 'jetway' : null;                       // the jet bridge leaves through the window on the -z side
  }
  /** Lattice position of a landmark nearest to a point: [cx, cz]. */
  locate(name, x, z) {
    let best = null, bd = 1e9; const px = x / CELL, pz = z / CELL, jet = name === 'jetway'; if (jet) name = 'gate_inf';
    for (let r = 0; r < 2; r++) for (let i = 0; i < PERIOD_X; i++) { if (this.rows[r][i] !== name) continue; const cx = i + PERIOD_X * Math.round((px - i) / PERIOD_X), cz = r * 4 + PERIOD_Z * Math.round((pz - r * 4) / PERIOD_Z), d = this.walkDistance(x, z, cx * CELL, cz * CELL); if (d < bd) { bd = d; best = [cx, cz - (jet ? 1 : 0)]; } }
    return best;
  }

  // ------------------------------------------------------------------ finding the way
  /** What kind of place a point is in: kind 0 on a pier, 1 on a bridge, 2 out in a jet bridge; x = where that place is attached. */
  where(x, z, o) {
    const row = o.row = Math.round(z / PIER), dz = o.dz = z - row * PIER; o.x = x; if (Math.abs(dz) <= 12.2) { o.kind = 0; return o; }
    if (dz < 0 && dz > -40) { const cx = Math.round(x / CELL); if (this.moduleAt(cx, row * 4) === 'gate_inf') { o.kind = 2; o.x = cx * CELL; return o; } }
    o.kind = 1; o.x = Math.round(x / BRIDGES) * BRIDGES; return o;
  }
  /** Length of the shortest route along piers and bridges (not a straight line through the apron). */
  walkDistance(x0, z0, x1, z1) {
    const a = this.where(x0, z0, this._a), b = this.where(x1, z1, this._b); let extra = 0; if (a.kind === 2 && b.kind === 2 && a.x === b.x && a.row === b.row) return Math.hypot(x1 - x0, z1 - z0);
    if (a.kind === 2) { extra -= a.dz; x0 = a.x; z0 = a.row * PIER; } if (b.kind === 2) { extra -= b.dz; x1 = b.x; z1 = b.row * PIER; }
    if (a.kind !== 1 && b.kind !== 1 && a.row === b.row) return extra + Math.hypot(x1 - x0, z1 - z0);
    let best = 1e9; for (let k = Math.floor(Math.min(x0, x1) / BRIDGES); k <= Math.ceil(Math.max(x0, x1) / BRIDGES); k++) best = Math.min(best, Math.abs(x0 - k * BRIDGES) + Math.abs(x1 - k * BRIDGES)); return extra + best + Math.abs(z1 - z0);
  }
  /** Direction to walk next from (x,z) towards a target, as a unit vector [dx,dz], following the building. */
  route(x, z, tx, tz, out = [0, 0]) {
    const a = this.where(x, z, this._a), b = this.where(tx, tz, this._b), axis = a.row * PIER; let gx, gz;
    if (a.kind === 2) { if (b.kind === 2 && b.x === a.x && b.row === a.row) { gx = tx; gz = tz; } else { gx = a.x; gz = axis; } }                              // out of the jet bridge first
    else if (a.kind === 1) { const up = b.kind === 1 && Math.round(tx / BRIDGES) === Math.round(x / BRIDGES) ? tz > z : b.row * PIER > z; gx = a.x; gz = (up ? Math.floor(z / PIER) + 1 : Math.ceil(z / PIER) - 1) * PIER; if (Math.abs(gz - z) < 14) gx = x; }
    else if (a.row === b.row && b.kind !== 1) {
      if (b.kind === 2) { const near = Math.abs(x - b.x) < 1.1; gx = b.x; gz = near ? tz : Math.abs(x - b.x) > 14 ? axis : axis - 11.4; }                      // line up with the boarding door, then through it
      else { gx = tx; gz = Math.abs(tx - x) > 12 ? axis : tz; }
    } else { let bk = 0, bd = 1e9; const lo = Math.floor(Math.min(x, tx) / BRIDGES), hi = Math.ceil(Math.max(x, tx) / BRIDGES); for (let k = lo; k <= hi; k++) { const d = Math.abs(x - k * BRIDGES) + Math.abs(tx - k * BRIDGES); if (d < bd) { bd = d; bk = k; } } gx = bk * BRIDGES; gz = axis; if (Math.abs(x - gx) < 3.4) gz += Math.sign(tz - z) * 60; }
    if (a.kind === 0 && Math.abs(a.dz) > 3.9 && Math.abs(gx - x) > 9) { gx = x + Math.sign(gx - x) * 2.2; gz = axis + Math.sign(a.dz) * 2.4; }                  // out of a side bay before turning along the hall
    const l = Math.hypot(gx - x, gz - z) || 1; out[0] = (gx - x) / l; out[1] = (gz - z) / l; return out;
  }

  // ------------------------------------------------------------------ light states
  /** Stable personality of a cell's tubes. */
  personality(cx, cz) {
    const m = this.moduleAt(cx, cz), h = hash01(this.seed, cx, cz, 5), calm = (n, d) => hash01(this.seed, cx + n, cz, 5) > d;
    if (m === 'hub') return { kind: 'hub', own: .55, haze: .12 }; if (ROOM_TUBES[m]) return { kind: 'room', own: ROOM_TUBES[m], haze: m === 'jetway' ? .10 : .13, flick: .6 }; if (m === 'junction') return { kind: 'normal', own: .9, haze: .16 };
    if (Math.abs(cx) + Math.abs(cz) < 2) return { kind: 'normal', own: .95, haze: .165 };                                 // the first hall is the reference for everything that goes wrong later
    if (h < .20 && calm(-1, .20)) return { kind: 'dark', own: .03, haze: .10 }; if (h < .38) return { kind: 'dim', own: .33, haze: .14 }; if (h < .54) return { kind: 'failing', own: .78, haze: .17 }; return { kind: 'normal', own: .92 + .16 * hash01(cx, cz, 9), haze: .165 };
  }
  /** Brightness of a failing ballast at time t: mostly on, then a stutter, sometimes a long drop-out. */
  flicker(seed, t, depth = 1) {
    if (this.reduceFlashing) return 1 - .35 * depth * (.5 + .5 * Math.sin(t * .6 + seed % 7));
    const slot = Math.floor(t / 2.7), h = hash01(seed, slot), f = t / 2.7 - slot; if (h < .45) return 1; const n = 3 + Math.floor(h * 9), k = Math.floor(f * n * 3), g = hash01(seed, slot, k); if (h > .9 && f > .3 && f < .85) return 1 - .97 * depth; return g > .42 ? 1 : 1 - depth * (.45 + .5 * g);
  }
  cellLight(c) {
    const t = this.time, cx = c.cx, cz = c.cz, p = c.p, s = c.lamp, m = this.m, L = this.level; let own = p.own, fl = this.flicker(s, t);
    m.own = m.r = m.g = m.b = m.acc = m.haze = m.special = 1; m.add = 0;
    if (p.kind === 'failing') own *= .35 + .65 * this.flicker(s ^ 0x5bd1, t * .8, .9); if (p.kind === 'dark') { fl *= .15; m.acc = .85; }
    if (this.pulse) {                                              // a breath of the crystal's colour that travels through the tubes towards it
      const q = this.pulse, d = this.walkDistance(cx * CELL, cz * CELL, q.x, q.z) / CELL, w = .5 + .5 * Math.cos((d * .9 + t * 1.05) * Math.PI * 2 / 3.2), k = q.k * w ** 6 * Math.max(.55, 1 - d / 12) * (p.kind === 'dark' ? .5 : 1); m.r = 1 + (q.r * 1.7 - 1) * k; m.g = 1 + (q.g * 1.7 - 1) * k; m.b = 1 + (q.b * 1.7 - 1) * k; own *= 1 + .25 * k;
    }
    for (const f of this.fx) f(cx, cz, t, m, c); const gain = L[0]; own = own * gain * m.own + m.add; fl *= gain * m.own; const acc = m.acc * L[1], flash = this.flash || 0, S = this.special[c.name] || PLAIN_GLOW, sp = m.special;
    const o = c.slot, N = CELL_TEX * CELL_TEX * 4, a = this.light; a[o] = own * m.r; a[o + 1] = own * m.g; a[o + 2] = own * m.b; a[o + 3] = acc; a[N + o] = fl * m.r; a[N + o + 1] = fl * m.g; a[N + o + 2] = fl * m.b; a[N + o + 3] = flash; a[2 * N + o] = S[0] * sp * L[2]; a[2 * N + o + 1] = S[1] * sp * L[3]; a[2 * N + o + 2] = S[2] * sp * L[4]; a[2 * N + o + 3] = p.haze * m.haze;
    c.own = own; c.fl = fl;
  }

  // ------------------------------------------------------------------ streaming
  static key(cx, cz) { return (cx + 4096) * 8192 + cz + 4096; }
  cell(cx, cz) { return this.cells.get(World.key(cx, cz)); }
  /** Cells wanted around the player, nearest first. */
  *wanted(px, pz) {
    const h = this.where(px, pz, this._h), cx = Math.round(px / CELL), row = h.row, bridge = h.kind === 1, r2 = row + Math.sign(h.dz || 1), bi = Math.round(px / BRIDGES) * 8;
    if (!bridge) { yield [cx, row * 4]; for (let d = 1; d <= VIEW; d++) { yield [cx + d, row * 4]; yield [cx - d, row * 4]; } }
    else { yield [bi, Math.round(pz / CELL)]; for (const r of [row, r2]) for (let d = 0; d <= 4; d++) { yield [bi + d, r * 4]; if (d) yield [bi - d, r * 4]; } for (let k = 1; k < 4; k++) yield [bi, Math.min(row, r2) * 4 + k]; }
    for (let b = Math.ceil((cx - 6) / 8) * 8; b <= cx + 6; b += 8) for (const s of [1, -1]) { for (let k = 1; k < 4; k++) yield [b, row * 4 + s * k]; if (Math.abs(b - cx) <= 1) { yield [b, (row + s) * 4]; yield [b + 1, (row + s) * 4]; yield [b - 1, (row + s) * 4]; for (let k = 1; k < 4; k++) yield [b, (row + s) * 4 + s * k]; } }
  }
  restream(px, pz) {
    const want = this.want ??= new Set(), add = (cx, cz) => {
      const key = World.key(cx, cz); if (want.has(key)) return; const name = this.moduleAt(cx, cz), def = name && (this.lib.modules.get(name) || this.lib.modules.get(name === 'bridge' || name === 'jetway' ? '-' : this.fallback)); if (!def) return;
      want.add(key); if (!this.cells.has(key)) this.spawn(cx, cz, def, name, key); if (name === 'gate_inf') add(cx, cz - 1);
    }; want.clear(); for (const [cx, cz] of this.wanted(px, pz)) add(cx, cz); for (const c of [...this.list]) if (!want.has(c.key)) this.despawn(c);
  }
  update(camPos, dt) {
    this.time += dt; const x = camPos.x, z = camPos.z, sig = World.key(Math.round(x / CELL), Math.round(z / CELL)) * 4 + this.where(x, z, this._h).kind; if (sig !== this.sig) { this.sig = sig; this.restream(x, z); }
    for (const c of this.list) {
      const near = Math.max(Math.abs(c.cx * CELL - x), Math.abs(c.cz * CELL - z)) < CELL * 1.6; if (near !== c.near) { c.near = near; if (c.inst.lamps) c.inst.lamps.visible = !near; for (let g = 0; g < GROUPS; g++) { const on = !!(c.dress >> g & 1); /* a real boolean: three skips `false`, not 0 */ if (c.inst.near[g]) { c.inst.near[g].visible = on && near; c.inst.far[g].visible = on && !near; c.inst.mirror[g].visible = on && near; if (g) c.inst.contact[g].visible = on && near; } } }
      this.cellLight(c);
    }
    this.tex.needsUpdate = true;
  }
  /** Which of the optional things lie about in a cell: one bit per group. The last group but one is for the strangest and is rare.
   *  `mood` counts the crystals taken: a third of the halls are not quite as they were when you come back to them. */
  dressOf(cx, cz) {
    let h = hash(this.seed, cx, cz, 11); for (let k = 1; k <= this.mood; k++) if (hash(this.seed + k, cx, cz, 12) % 3 === 0) h = hash(this.seed + k, cx, cz, 11); const n = INFO - 1, rare = 1 << n - 1;
    const all = 1 | (h & rare - 1 | ((h >>> 8) % 7 < 2 ? rare : 0)) << 1 | (this.infoAt(cx, cz) ? 1 << INFO : 0); return ((cx + 2) & 15) === 0 && (cz & 7) === 0 ? all & ~(1 << 6) : all;       // no luggage queueing where the car is on show (game/car.js)
  }
  /** Whether a hall has its information point (see extras.js). Where the ways meet there always is one, and in the lounge a map; of the ordinary halls one in every
   *  stretch of four, so that they neither crowd together nor leave anybody without for long. In the first stretch it is the hall in which one wakes up. All this
   *  does not change with the mood: a stand one has walked past is still there on the way back. */
  infoAt(cx, cz) {
    const m = this.moduleAt(cx, cz); if (m === 'hub' || m === 'junction' || m === 'lounge') return true; if (!ORDINARY.has(m)) return false;
    const from = Math.floor(cx / 4) * 4; if (from === 0 && cz === 0) return cx === 1; let n = 0, k = 0; for (let i = from; i < from + 4; i++) if (ORDINARY.has(this.moduleAt(i, cz))) { if (i === cx) k = n; n++; }
    return hash(this.seed, from, cz, 14) % n === k;
  }
  /** How a cell is turned. Ordinary halls are sometimes reversed so that no two in a row look the same. */
  turnOf(name, cx, cz) { return name === 'bridge' ? -Math.PI / 2 : name === 'jetway' ? Math.PI / 2 : ORDINARY.has(name) && Math.abs(cx) + Math.abs(cz) > 1 && hash(cx, cz, 3) & 1 ? Math.PI : 0; }
  spawn(cx, cz, def, name, key) {
    const list = this.pool.get(def) || this.pool.set(def, []).get(def), inst = list.pop() || def.createInstance();
    const c = { key, cx, cz, name, def, inst, rot: this.turnOf(name, cx, cz), p: this.personality(cx, cz), near: null, dress: this.dressOf(cx, cz), h: hash(this.seed, cx, cz, 1), lamp: hash(this.seed, cx, cz, 31), slot: ((cx & 31) + (cz & 31) * CELL_TEX) * 4, own: 1, fl: 1 };
    c.cos = Math.round(Math.cos(c.rot)); c.sin = Math.round(Math.sin(c.rot)); inst.root.position.set(cx * CELL, 0, cz * CELL); inst.root.rotation.y = c.rot; inst.root.updateMatrix(); this.group.add(inst.root); inst.root.updateMatrixWorld(true); this.cells.set(key, c); this.list.push(c); this.cellLight(c); this.onCell?.(c); return c;
  }
  despawn(c) { this.offCell?.(c); this.group.remove(c.inst.root); this.pool.get(c.def).push(c.inst); this.cells.delete(c.key); this.list.splice(this.list.indexOf(c), 1); const N = CELL_TEX * CELL_TEX * 4; for (let r = 0; r < 3; r++) this.light.fill(0, r * N + c.slot, r * N + c.slot + 4); }
  cellAt(x, z) { return this.cells.get(World.key(Math.round(x / CELL), Math.round(z / CELL))); }
  /** World → module space of a cell. three's rotation by angle a about +y. */
  toLocal(c, x, z, out) { const dx = x - c.cx * CELL, dz = z - c.cz * CELL; out[0] = dx * c.cos - dz * c.sin; out[1] = dx * c.sin + dz * c.cos; return out; }
  toWorld(c, lx, lz, out) { out[0] = c.cx * CELL + lx * c.cos + lz * c.sin; out[1] = c.cz * CELL - lx * c.sin + lz * c.cos; return out; }

  // ------------------------------------------------------------------ queries
  /** Distance in metres to the nearest obstacle (0 = inside one). */
  clearance(x, z, crouch = 0) { const d = this.open(x, z, crouch), s = this.solid; return s ? Math.min(d, s(x, z)) : d; }
  /** The same without the one thing that somebody may have left in the hall (`solid`: a function of x and z like this one; see game/car.js). */
  open(x, z, crouch = 0) { const c = this.cellAt(x, z); return c ? this.clearIn(c, x, z, crouch) : 0; }
  clearIn(c, x, z, crouch) {
    const l = this.toLocal(c, x, z, this._l), w = c.def.walk, hx = c.def.meta.half[0], hz = c.def.meta.half[1]; const fx = (l[0] + hx) / w.cell - .5, fz = (l[1] + hz) / w.cell - .5; if (fx < -.51 || fz < -.51 || fx > w.w - .49 || fz > w.h - .49) return 0;
    const x0 = Math.min(Math.max(Math.floor(fx), 0), w.w - 1), z0 = Math.min(Math.max(Math.floor(fz), 0), w.h - 1), x1 = Math.min(x0 + 1, w.w - 1), z1 = Math.min(z0 + 1, w.h - 1), u = Math.min(Math.max(fx - x0, 0), 1), v = Math.min(Math.max(fz - z0, 0), 1), D = w.data, at = (i, j) => D[(j * w.w + i) * 2 + crouch];
    let d = ((at(x0, z0) * (1 - u) + at(x1, z0) * u) * (1 - v) + (at(x0, z1) * (1 - u) + at(x1, z1) * u) * v) / 100; const X = l[0], Z = l[1];
    for (const b of c.def.litter) {                                // trolleys, suitcases and signs that only some halls have; negative inside, so that there is a way out
      if (!(c.dress >> b[0] & 1) || b[9] > (crouch ? 1.02 : 1.78)) continue; const p = X - b[1], q = Z - b[2], lx = p * b[3] - q * b[4], lz = p * b[4] + q * b[3], ex = Math.max(b[5] - lx, lx - b[6]), ez = Math.max(b[7] - lz, lz - b[8]);
      const e = ex > 0 && ez > 0 ? Math.sqrt(ex * ex + ez * ez) : Math.max(ex, ez); if (e < d) d = e;
    }
    return d;
  }
  /** Ambient cube (18 floats, world axes) at a point, including the current state of the lamps. */
  ambientAt(x, y, z, out) {
    const c = this.cellAt(x, z); if (!c) { out.fill(.02); return out; } const l = this.toLocal(c, x, z, this._l), g = c.def.probes, D = g.data, lut = g.lut, R = g.range, a = this.light, N = CELL_TEX * CELL_TEX * 4; g.locate(l[0], y, l[1], this.w, this.ix);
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
