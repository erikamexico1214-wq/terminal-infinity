// Moving walkways. The building (pipeline/modules/transit.py, bridge.py) contributes everything that stands still; this adds the
// pallets and the handrails, makes them run, and tells the engine how fast the floor moves.
//
// One object serves every cell whose module carries `travelator` anchors:
//   { t: 'travelator', p: [x, y, z], r, len, width, dir: ±1, speed, lane, rail: [across, top, newel radius, half straight] }
// p is the middle of the belt at floor level; the belt lies along the anchor's x axis and runs towards dir * x.
//
// All lanes of a cell are one mesh with one material, plus a second mesh for the handrails in the floor mirror: two draw calls.
// The pattern of the pallets is computed in the shader, so the belt needs no texture and scrolling costs one uniform.
//
// Not all of them behave the same. Most run. Some have idled down because nobody came, and pick up when somebody does. Some
// stand still, as do all of them where the lights have gone out.
import * as THREE from 'three';
import { createSurfaceMaterial } from '../../render/surface.js';
import { LAYER } from '../../render/pipeline.js';
import { hash01 } from '../../core/rng.js';

const LOOP = 16;                    // metres after which every pattern on the belt repeats: a multiple of the pallet and of all texture tiles
const PALLET = .4;
const RAMP = .35;                   // metres over which a passenger is brought up to speed when stepping on
const IDLE = .22;                   // speed of a walkway that is waiting, as a fraction
const HEAR = 30;                    // metres
const RAIL = [.575, .93, .36];      // when an anchor says nothing about its handrails

const DECLARE = /* glsl */`
in vec2 walk; uniform vec4 uScroll; flat out float vKind;
void main() {`;
const PLACE = /* glsl */`vKind = walk.y; vUv.x += dot(uScroll, vec4(equal(vec4(walk.x), vec4(0., 1., 2., 3.)))); gl_Position =`;
const PATTERN = /* glsl */`
flat in float vKind;
float hash1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
// Box-filtered line: d = distance to its middle, w = width, px = size of a pixel. Thin lines fade instead of sparkling.
float bar(float d, float w, float px) { return clamp((w * .5 - abs(d)) / px + .5, 0., 1.) * min(1., w / px); }
void walkway(inout vec3 alb, inout float metal, inout float rough, inout vec3 nr) {
  float u = vUv.x, v = vUv.y, pu = max(fwidth(u), 1e-5), pv = max(fwidth(v), 1e-5);
  if (vKind < .5) {                                              // pallets: grooved aluminium, 400 mm each, yellow at the edges
    float n = u / ${PALLET}, id = mod(floor(n), ${(LOOP / PALLET).toFixed(1)}), f = (fract(n + .5) - .5) * ${PALLET}, h = hash1(id), h2 = hash1(id + 7.);
    float g = abs(fract(v / .0092) - .5) * 2., near = clamp(1.7 - pv / .0046, 0., 1.), ridge = mix(.60, smoothstep(.22, .62, g), near);
    float tread = 1. - smoothstep(.12, .40, abs(v)), gap = bar(f, .008, pu), lip = bar(abs(f) - .012, .006, pu), bevel = exp(-abs(f) * 55.), track = smoothstep(.085, .02, abs(abs(v) - .225));
    alb = vec3(.47, .475, .47) * (.74 + .30 * h) * mix(.20, 1., ridge) * (1. - .34 * bevel) * (1. - (.10 + .12 * h2) * track); metal = .62; rough = mix(.44, .30, tread * ridge) + .10 * h2;
    alb *= 1. - .35 * smoothstep(.30, .5, abs(v)) * (.6 + .4 * h2);                                            // dirt collects along the skirt, wheels leave two tracks
    float edge = smoothstep(.448 - pv, .448 + pv, abs(v)); vec3 paint = vec3(.60, .37, .022) * (.70 + .30 * h) * mix(.55, 1., ridge);
    alb = mix(alb, paint, edge); metal *= 1. - edge; rough = mix(rough, .5, edge);
    alb *= 1. - .93 * gap; alb *= 1. + .35 * lip; metal *= 1. - gap; rough = mix(rough, .9, gap); nr.rg = vec2(.5);
  } else {                                                       // handrail: black rubber polished by hands, one splice every eight metres
    float s = abs(fract(u / 8.) - .5) * 8. - .012 * sin(v * 160.), k = hash1(mod(floor(u * 5.), 80.)) * .6 + hash1(mod(floor(u * 1.25 + .3), 20.) + 40.) * .4;
    alb = vec3(.020, .0205, .022) * (.85 + .5 * k); metal = 0.; rough = .30 + .16 * k; float cut = bar(s, .006, pu); alb = mix(alb, vec3(.06), cut * .6); rough = mix(rough, .7, cut); nr.rg = vec2(.5);
  }
}
void main() {`;
const HOOK = 'alb *= m0.rgb; float metal = m0.a, rough = clamp(nr.b * m1.x + m1.y, .03, 1.);';

export default class Travelators {
  /** @param ctx { lib, shared, world, audio = null }: lib and shared as everywhere, world for the cells' axes, audio an AudioEngine */
  constructor({ lib, shared, world, audio = null }) {
    Object.assign(this, { lib, shared, world, audio }); this.kits = new Map(); this.units = new Map();
    /** 0..1, for the moments when the building holds its breath. Walkways coast to a stop and start again like the machines they are. */
    this.power = 1;
    this.sound = null; this._pos = new THREE.Vector3(); this._opt = { pos: this._pos, gain: 0, rate: 1 };
  }

  // ------------------------------------------------------------------ geometry and material, once per kind of module
  kit(def) {
    let k = this.kits.get(def); if (k !== undefined) return k; const lanes = def.anchors.filter(a => a.t === 'travelator').slice(0, 4); if (!lanes.length) { this.kits.set(def, null); return null; }
    const P = [], Q = [], T = [], M = [], A = [], W = [], I = []; let mirrorFrom = 0; const id = n => this.lib.matId?.[n] ?? 0, steel = id('steel'), rubber = id('rubber_black');
    const put = (a, lx, ly, lz, nx, ny, nz, u, v, ao, mat, lane, kind) => { const c = Math.cos(a.r || 0), s = Math.sin(a.r || 0); P.push(a.p[0] + lx * c + lz * s, a.p[1] + ly, a.p[2] - lx * s + lz * c); Q.push(Math.round((nx * c + nz * s) * 127), Math.round(ny * 127), Math.round((-nx * s + nz * c) * 127), 0); T.push(u, v); M.push(mat, 0, 0, 0); A.push(ao); W.push(lane, kind); };
    lanes.forEach((a, lane) => {                                   // belts: enough vertices to carry the light along the hall and the dark along the skirt
      const n = Math.max(8, Math.round(a.len / .7)), w = a.width / 2, cols = [[-1, .42], [-.82, .86], [0, 1], [.82, .86], [1, .42]], b = P.length / 3;
      for (let i = 0; i <= n; i++) for (const [q, ao] of cols) { const x = (i / n - .5) * a.len; put(a, x, .001, q * w, 0, 1, 0, x, q * .5, ao * (i % n ? 1 : .5), steel, lane, 0); }
      for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const k0 = b + i * 5 + j, k1 = k0 + 5; I.push(k0, k0 + 1, k1, k1, k0 + 1, k1 + 1); }
    }); mirrorFrom = I.length;
    lanes.forEach((a, lane) => {                                   // handrails: a flat oval drawn along the top and round both newels
      const [across, top, r, half = a.len / 2 + .34] = a.rail || RAIL, path = [], arc = 9, n = Math.max(6, Math.round(half * 2 / 1.1)), zc = top - r;
      for (let i = 0; i <= arc; i++) { const t = -Math.PI / 2 - Math.PI * i / arc; path.push([-half + r * Math.cos(t), zc + r * Math.sin(t), Math.cos(t), Math.sin(t)]); }
      for (let i = 1; i < n; i++) path.push([-half + 2 * half * i / n, top, 0, 1]);
      for (let i = 0; i <= arc; i++) { const t = Math.PI / 2 - Math.PI * i / arc; path.push([half + r * Math.cos(t), zc + r * Math.sin(t), Math.cos(t), Math.sin(t)]); }
      const ring = []; for (let j = 0; j <= 10; j++) { const t = j / 10 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); ring.push([.039 * Math.sign(c) * Math.abs(c) ** .55, .0165 * Math.sign(s) * Math.abs(s) ** .75, c * .5, s, s < -.3 ? .35 : .95]); }        // [across, up, normal, shade]
      for (const side of [-1, 1]) {
        const b = P.length / 3; let s = 0; path.forEach((q, i) => {
          if (i) s += Math.hypot(q[0] - path[i - 1][0], q[1] - path[i - 1][1]);
          for (let j = 0; j <= 10; j++) { const [ex, ey, nx, ny, ao] = ring[j], l = Math.hypot(nx, ny); put(a, q[0] + q[2] * ey, q[1] + q[3] * ey, side * across + ex, q[2] * ny / l, q[3] * ny / l, nx / l, s, j / 10, ao, rubber, lane, 1); }
        });
        for (let i = 0; i < path.length - 1; i++) for (let j = 0; j < 10; j++) { const k0 = b + i * 11 + j, k1 = k0 + 11; I.push(k0, k1, k0 + 1, k1, k1 + 1, k0 + 1); }
      }
    });
    const N = P.length / 3, p = new Float32Array(P), q = new Int8Array(Q), L = def.probes.shade(p, q, A, N), g = new THREE.BufferGeometry(), at = (name, data, size, norm = false) => g.setAttribute(name, new THREE.BufferAttribute(data, size, norm));
    at('position', p, 3); at('normal', q, 4, true); at('uv', new Float32Array(T), 2); at('mat', new Uint8Array(M), 4); at('walk', new Float32Array(W), 2); L.forEach((l, i) => at('vl' + i, l, 4, true)); g.setIndex(I); g.computeBoundingSphere();
    const gm = new THREE.BufferGeometry(); for (const n in g.attributes) gm.setAttribute(n, g.attributes[n]); gm.setIndex(I.slice(mirrorFrom)); gm.boundingSphere = g.boundingSphere;
    k = { def, lanes, geo: g, geoMirror: gm, mat: this.material(def), free: [] }; this.kits.set(def, k); return k;
  }
  /** The building's own surface shader with a pattern written into it. If that shader has changed beyond recognition, the belt is plain steel. */
  material(def) {
    const m = createSurfaceMaterial({ VLIGHT: 1 }, this.shared, { ...def.vlU, ...def.envU, uUvScale: { value: 1 }, uScroll: { value: new THREE.Vector4() } });
    if (m.fragmentShader.includes(HOOK) && m.vertexShader.includes('gl_Position =') && m.vertexShader.includes('void main() {')) {
      m.vertexShader = m.vertexShader.replace('void main() {', DECLARE).replace('gl_Position =', PLACE); m.fragmentShader = m.fragmentShader.replace('void main() {', PATTERN).replace(HOOK, HOOK + '\n  walkway(alb, metal, rough, nr);');
    } else console.warn('travelators: the surface shader has changed, belts are drawn without their pattern');
    m.name = 'travelator'; return m;
  }

  // ------------------------------------------------------------------ cells
  attach(cell) {
    if (this.units.has(cell)) return; const kit = this.kit(cell.def); if (!kit) return; let u = kit.free.pop(); const still = cell.p?.kind === 'dark', first = Math.abs(cell.cx) + Math.abs(cell.cz) < 4;
    if (!u) {
      const scroll = new THREE.Vector4(), mesh = new THREE.Mesh(kit.geo, kit.mat), twin = new THREE.Mesh(kit.geoMirror, kit.def.matPropsM); mesh.layers.set(LAYER.WORLD); twin.layers.set(LAYER.MIRROR); mesh.matrixAutoUpdate = twin.matrixAutoUpdate = false;
      mesh.onBeforeRender = () => { kit.mat.uniforms.uScroll.value.copy(scroll); kit.mat.uniformsNeedUpdate = true; }; u = { kit, mesh, twin, scroll, lanes: kit.lanes.map(a => ({ a, x: 0, z: 0, dx: 0, dz: 0, run: 0, idle: false, v: 0, woke: 0 })) };
    }
    u.cell = cell; const root = cell.inst.root; root.add(u.mesh, u.twin); u.mesh.matrixWorld.copy(root.matrixWorld); u.twin.matrixWorld.copy(root.matrixWorld);
    u.lanes.forEach((l, i) => {
      const a = l.a, h = hash01(cell.h | 0, i, 611), c = Math.cos(a.r || 0) * a.dir, s = -Math.sin(a.r || 0) * a.dir; this.world.toWorld(cell, a.p[0], a.p[2], this._w ??= [0, 0]); l.x = this._w[0]; l.z = this._w[1];
      l.dx = c * cell.cos + s * cell.sin; l.dz = -c * cell.sin + s * cell.cos; l.run = still || (h < .18 && !first) ? 0 : 1; l.idle = l.run > 0 && h > .62 && !first; l.woke = 0; l.v = l.run * (l.idle ? IDLE : 1) * this.power; u.scroll.setComponent(i, hash01(cell.h | 0, i, 613) * LOOP);
    });
    this.units.set(cell, u);
  }
  /** @param cell leave out to let go of all of them */
  detach(cell) {
    if (!cell) { for (const c of [...this.units.keys()]) this.detach(c); this.hush(); return; }
    const u = this.units.get(cell); if (!u) return; this.units.delete(cell); u.mesh.removeFromParent(); u.twin.removeFromParent(); u.cell = null; u.kit.free.push(u);
  }

  // ------------------------------------------------------------------ every frame
  update(dt, t, { player } = {}) {
    let best = 1e9, bv = 0; const q = this._pos, e = Math.min(dt, .1);
    for (const u of this.units.values()) {
      for (let i = 0; i < u.lanes.length; i++) {
        const l = u.lanes[i]; let along = 1e9, off = 1e9; if (player) { const x = player.x - l.x, z = player.z - l.z; along = x * l.dx + z * l.dz; off = x * l.dz - z * l.dx; }
        const half = l.a.len / 2; if (l.idle) { if (Math.abs(off) < 1.6 && along > -half - 2.6 && along < half) l.woke = 14; else l.woke -= e; }                        // the light barrier at the entrance
        const want = l.run * this.power * (l.idle && l.woke <= 0 ? IDLE : 1); l.v += Math.min(Math.max(want - l.v, -e / 2.6), e / 1.7);
        if (l.v > 1e-4) { const s = u.scroll.getComponent(i) - l.a.dir * l.a.speed * l.v * e; u.scroll.setComponent(i, s - LOOP * Math.floor(s / LOOP)); }
        if (l.v > .02 && player) { const k = Math.min(Math.max(along, -half), half), d = Math.hypot(along - k, off); if (d < best) { best = d; bv = l.v; q.set(l.x + l.dx * k, .1, l.z + l.dz * k); } }
      }
    }
    if (!this.audio) return; const o = this._opt; if (best > HEAR) { this.hush(); return; }
    o.gain = .25 + .75 * bv; o.rate = .55 + .45 * bv; if (this.sound) this.sound.set(o); else this.sound = this.audio.loop('travelator', 'travelator', o) || null;
  }
  hush() { this.sound?.stop?.(.6); this.sound = null; }
  /**
   * Velocity of the floor at a point of the world, in metres per second. Writes out = [vx, vz] and returns true if there is a
   * walkway under the point; otherwise leaves out alone and returns false.
   */
  flowAt(x, z, out) {
    for (const u of this.units.values()) {
      const c = u.cell; if (Math.abs(x - c.cx * 24) > 13 || Math.abs(z - c.cz * 24) > 13) continue;
      for (const l of u.lanes) {
        const X = x - l.x, Z = z - l.z, along = X * l.dx + Z * l.dz, off = X * l.dz - Z * l.dx, half = l.a.len / 2; if (Math.abs(off) > l.a.width / 2 + .06 || Math.abs(along) > half + .06) continue;
        const v = l.a.speed * l.v * Math.min(1, .25 + .75 * (along + half) / RAMP); out[0] = l.dx * v; out[1] = l.dz * v; return true;      // full speed to the very end: nobody gets stuck on the comb
      }
    }
    return false;
  }
  reset() { this.power = 1; }
  dispose() {
    this.detach(); for (const k of this.kits.values()) if (k) { k.geo.dispose(); k.geoMirror.dispose(); k.mat.dispose(); } this.kits.clear();
  }
}
