// Almost duty free. The building (pipeline/modules/dutyfree.py) contributes everything that stands still. This keeps the few
// things going that should have stopped when the power went:
//
//   the light of the crystal   beats, and with it everything it falls on: the red room, the slats, the path outside
//   its beams                  what a cut stone throws on walls, ceiling and floor. They twitch with every beat
//   a sampler strip            still spinning on its glass, as if somebody had just let go of it. It slows down while it is watched
//   a turntable                shows an empty plate and its price to nobody
//
// When the crystal is taken the light goes out, the strip comes to rest, and the price card falls over.
import * as THREE from 'three';
import { LAYER } from '../../render/pipeline.js';
import { DynamicProp } from '../dynamic.js';
import { rng } from '../../core/rng.js';

const NAME = 'dutyfree', NONE = [];
const HEART = { dub: .27, rest: 1.16, near: .72 };          // seconds: second sound after the first; from beat to beat, far away and close by
const ROOM = { x: 6.10, back: 11.62, front: 5.75, top: 3.20 };  // the perfume room, half length and the z of its walls (negative in here)
const SHUTTER = { x: -1.20, half: 1.575, z: 5.72 };         // it ends 1.15 m above the floor
const TABLE = { x: 1.60, z: 1.04 };                         // half extents of the shadow the table throws on the floor
const SHELF = [1, .93, .84];

/** Outlines of the figures on the price card: Jost Medium, thousandths of the cap height (SIL Open Font License 1.1, see lettering.js). */
const FIGURES = {
  3: [823, '654,484 737,396 767,269 724,119 604,19 424,-17 281,6 172,72 103,169 79,286 249,286 272,203 336,148 427,129 517,147 576,201 597,286 581,357 536,410 466,443 374,454 374,580 456,592 516,626 555,677 569,737 554,808 509,856 433,873 324,834 280,734 121,734 161,880 270,979 431,1016 597,979 702,881 739,746 691,611 562,521'],
  '.': [441, '120,73 149,3 221,-27 293,3 321,73 293,144 221,173 149,144'],
  1: [677, '107,766 340,830 340,0 506,0 506,1016 107,926'],
  4: [899, '26,191 519,191 519,0 691,0 691,191 849,191 849,337 691,337 691,1000 590,1000', '281,337 519,337 519,683'],
};

const clamp = (x, a, b) => x < a ? a : x > b ? b : x, damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
/** One sound of a heart, s seconds after it began: a quick squeeze and a slow release. The same curve the crystal swells with. */
const thump = s => s < 0 ? 0 : (1 - Math.exp(-s / .022)) * Math.exp(-s / .17) * 1.35;

// ------------------------------------------------------------------ geometry for things that move: the attributes the surface shader reads
class Sheet {
  constructor(lib) { this.id = lib.matId || {}; this.P = []; this.N = []; this.T = []; this.M = []; this.A = []; this.I = []; }
  vertex(x, y, z, nx, ny, nz, u, v, mat, ao = 1) { this.P.push(x, y, z); this.N.push(nx, ny, nz); this.T.push(u, v); this.M.push(this.id[mat] ?? 0); this.A.push(ao); return this.P.length / 3 - 1; }
  quad(a, b, c, d) { this.I.push(a, b, c, a, c, d); }
  build() {
    const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s)); f('position', this.P, 3); f('normal', this.N, 3); f('uv', this.T, 2); f('mat', this.M, 1); f('ao', this.A, 1); g.setIndex(this.I); g.computeBoundingSphere(); return g;
  }
}

// ------------------------------------------------------------------ beams
const VERT = 'out vec3 vP; flat out vec3 vN; flat out float vK; in float kind; void main() { vP = position; vN = normal; vK = kind; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const FRAG = /* glsl */`
precision highp float; in vec3 vP; flat in vec3 vN; flat in float vK; layout(location = 0) out vec4 o;                 // everything in the axes of the cell
uniform sampler2D tBeams; uniform vec3 uAt; uniform vec4 uTurn; uniform float uFacets; uniform float uThreads; uniform vec3 uColor; uniform vec3 uHot;
/** Direction → square, the two half spheres folded over each other. */
vec2 octa(vec3 d) { d /= abs(d.x) + abs(d.y) + abs(d.z); vec2 p = d.y >= 0. ? d.xz : (1. - abs(d.zx)) * vec2(d.x >= 0. ? 1. : -1., d.z >= 0. ? 1. : -1.); return p * .5 + .5; }
vec3 turn(vec3 d, vec2 q) { return vec3(d.x * q.x - d.z * q.y, d.y, d.x * q.y + d.z * q.x); }
void main() {
  vec3 d = vP - uAt; float r = length(d); d /= r; float k = max(-dot(d, vN), 0.) / (.5 + r * r * .30);
  if (vK > 1.5) { vec2 e = abs(vP.xz - uAt.xz) - vec2(${TABLE.x}, ${TABLE.z}); k *= smoothstep(-.02, .22, length(max(e, 0.)) + min(max(e.x, e.y), 0.)); }      // the table is in the way
  float a = texture(tBeams, octa(turn(d, uTurn.xy))).r, b = texture(tBeams, octa(turn(d, uTurn.zw))).g; a *= a; b *= b;
  float s = a * uFacets + b * uThreads; o = vec4((uColor * s + uHot * s * s * .5) * k * (vK < .5 ? .55 : 1.), 0.);                                          // kind 0 is the dark ceiling
}`;
const N = 384;
/** What the stone does to light, once and for all: red, the polygons of its facets; green, the bright threads between them. Painted over all directions. */
function paintBeams() {
  const r = rng(314), px = new Uint8Array(N * N * 4), facets = [], threads = [], unit = (a, y) => { const c = Math.sqrt(1 - y * y); return [c * Math.cos(a), y, c * Math.sin(a)]; };
  const frame = n => { const l = Math.hypot(n[0], n[2]) || 1, t = [-n[2] / l, 0, n[0] / l]; return [n, t, [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]]; };
  for (let i = 0; i < 46; i++) { const f = frame(unit(i * 2.39996 + r() * .5, -.92 + 1.84 * (i + r()) / 46)), m = r.int(3, 5), R = r.range(.045, .15), g = r() * 6.283, sq = r.range(.35, 1), edges = []; for (let k = 0; k < m; k++) { const a = g + (k + r.range(-.22, .22)) * 6.283 / m; edges.push([Math.cos(a), Math.sin(a) / sq, R * r.range(.7, 1.1)]); } facets.push({ f, edges, k: r.range(.25, 1) ** 1.5, cos: Math.cos(R * 3.2), tilt: r.range(-4, 4) }); }
  for (let i = 0; i < 30; i++) threads.push({ f: frame(unit(r() * 6.283, r.range(-.9, .95))), g: r() * 6.283, l: r.range(.10, .34), bend: r.range(-2.4, 2.4), w: r.range(.004, .011), k: r.range(.3, 1) });
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let x = (i + .5) / N * 2 - 1, z = (j + .5) / N * 2 - 1; const y = 1 - Math.abs(x) - Math.abs(z); if (y < 0) { const q = x; x = (1 - Math.abs(z)) * (q >= 0 ? 1 : -1); z = (1 - Math.abs(q)) * (z >= 0 ? 1 : -1); } const l = 1 / Math.hypot(x, y, z), d = [x * l, y * l, z * l]; let a = 0, b = 0;
    for (const { f, edges, k, cos, tilt } of facets) { const c = d[0] * f[0][0] + d[1] * f[0][1] + d[2] * f[0][2]; if (c < cos || c < .2) continue; const u = (d[0] * f[1][0] + d[1] * f[1][1] + d[2] * f[1][2]) / c, v = (d[0] * f[2][0] + d[1] * f[2][1] + d[2] * f[2][2]) / c; let e = 9; for (const [p, q, R] of edges) e = Math.min(e, R - u * p - v * q); if (e > -.012) a = Math.max(a, k * clamp((e + .012) / .024, 0, 1) * clamp(.62 + u * tilt + .38 * Math.exp(-Math.max(e, 0) / .012), .2, 1)); }          // a facet is brightest along its rim
    for (const { f, g, l: L, bend, w, k } of threads) { const c = d[0] * f[0][0] + d[1] * f[0][1] + d[2] * f[0][2]; if (c < .85) continue; const p = (d[0] * f[1][0] + d[1] * f[1][1] + d[2] * f[1][2]) / c, q = (d[0] * f[2][0] + d[1] * f[2][1] + d[2] * f[2][2]) / c, u = p * Math.cos(g) + q * Math.sin(g), v = q * Math.cos(g) - p * Math.sin(g) - bend * u * u, t = u / L; if (Math.abs(t) < 1) b = Math.max(b, k * (1 - t * t) * Math.exp(-((v / (w * (1.6 - t * t))) ** 2))); }
    const o = (j * N + i) * 4; px[o] = Math.sqrt(a) * 255; px[o + 1] = Math.sqrt(b) * 255; px[o + 3] = 255;                                             // square roots, because the picture is dark
  }
  const t = new THREE.DataTexture(px, N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
}

export default class DutyFree {
  /** @param ctx { lib, shared, world, audio = null, renderer } */
  constructor({ lib, shared, world, audio = null }) {
    Object.assign(this, { lib, shared, world, audio }); this.group = new THREE.Group(); this.group.name = 'almost duty free'; this.group.matrixAutoUpdate = false; this.cell = this.def = null; this.w = [0, 0]; this.v = new THREE.Vector3();
    this.gem = new THREE.Vector3(); this.k = 1; this.beat = 0; this.clock = 0; this.floor = 0; this.heard = 0; this.reset();
    /** The world asks this for every cell in every frame: only light of the shop in the group `special`, the crystal's own, is touched. */
    this.fx = (cx, cz, t, m, c) => { if (c?.name === NAME) m.special *= this.k; }; const def = lib.modules.get(NAME); if (def) this.build(def);
  }
  /** A new run. */
  reset() { this.spin = 9; this.angle = 1; this.unseen = 9; this.plate = 0; this.pace = .42; this.fall = 0; this.fallen = 0; this.dark = 0; this.sway = 0; this.fresh = true; }
  get interactables() { return NONE; }

  // ------------------------------------------------------------------ building it, once
  build(def) {
    this.def = def; this.headroom(def); const find = t => def.anchors.find(a => a.t === t); this.at = find('crystal')?.p || [-1.2, 1.25, -8.8]; const s = find('sampler'), t = find('turntable');
    this.strip = s && this.thing(this.stripGeometry(s.length || .125, s.width || .011), s.p); this.plateAt = t && this.thing(this.plateGeometry(t.radius || .16), t.p); this.card = t && this.thing(this.cardGeometry(), [t.p[0], t.p[1] + .0065, t.p[2]]); this.beams = this.buildBeams();
  }
  /** The exporter takes ground that can only be reached on your knees for unreachable when you stand, so nobody could get up again behind the shutter.
   *  In there the two fields differ by nothing but the shutter itself: copy the low one and keep away from the slats. Harmless once the exporter knows better. */
  headroom({ walk: w }) {
    const X = w.w * w.cell / 2, Z = w.h * w.cell / 2; for (let j = 0; j < w.h; j++) { const deep = Z - (j + .5) * w.cell - SHUTTER.z; if (deep <= 0) break; for (let i = 0; i < w.w; i++) { const x = (i + .5) * w.cell - X, k = (j * w.w + i) * 2; if (Math.abs(x) < ROOM.x) w.data[k] = Math.max(w.data[k], Math.min(w.data[k + 1], 100 * Math.hypot(Math.max(0, Math.abs(x - SHUTTER.x) - SHUTTER.half), deep))); } }
  }
  thing(geo, p) { const d = new DynamicProp(this.lib, geo, { def: this.def, contact: false, mirror: false }); d.object.position.set(...p); d.object.rotation.order = 'YXZ'; this.group.add(d.object); return d; }
  /** Used blotter: 125 x 11 mm, one end still bent from the nose it was held to. */
  stripGeometry(L, W) {
    const g = new Sheet(this.lib), n = 8; for (const side of [1, -1]) { let q = []; for (let i = 0; i <= n; i++) { const t = i / n, x = (t - .5) * L, bend = Math.max(0, t - .62) / .38, y = .0004 + .011 * bend * bend + .0010 * Math.sin(t * 5), s = .19 * bend, l = Math.hypot(1, s), e = [-1, 1].map(k => g.vertex(x, y, k * W / 2, -s / l * side, side / l, 0, x, k * W / 2, 'paper', .92)); if (i) side > 0 ? g.quad(q[1], e[1], e[0], q[0]) : g.quad(q[0], e[0], e[1], q[1]); q = e; } } return g.build();
  }
  /** Rotating glass plate with a steel rim. */
  plateGeometry(R) {
    const g = new Sheet(this.lib), n = 40, c = g.vertex(0, .006, 0, 0, 1, 0, 0, 0, 'laminate_dark'); let q = null; for (let i = 0; i <= n; i++) { const a = i / n * 6.28318531, x = Math.cos(a), z = Math.sin(a), e = [g.vertex(x * (R - .004), .006, z * (R - .004), 0, 1, 0, x * R, z * R, 'laminate_dark'), g.vertex(x * (R - .004), .006, z * (R - .004), 0, 1, 0, x * R, z * R, 'steel'), g.vertex(x * R, .0045, z * R, x * .7, .7, z * .7, x * R, z * R, 'steel'), g.vertex(x * R, 0, z * R, x, 0, z, x * R, 0, 'steel')]; if (q) { g.I.push(c, e[0], q[0]); g.quad(q[1], e[1], e[2], q[2]); g.quad(q[2], e[2], e[3], q[3]); } q = e; } return g.build();
  }
  /** The price card: folded paper, standing. Its hinge for falling over is the back edge. */
  cardGeometry(W = .150, H = .094) {
    const g = new Sheet(this.lib), lean = .27, c = Math.cos(lean), s = Math.sin(lean), at = (x, h, o) => [x, h * c + o * s, H * s - h * s + o * c]; const face = (x0, h0, x1, h1, o, mat) => { const v = [[x0, h0], [x1, h0], [x1, h1], [x0, h1]].map(([x, h]) => g.vertex(...at(x, h, o), 0, s, c, x, h, mat, .95)); g.quad(...v); };
    face(-W / 2, 0, W / 2, H, 0, 'paper'); { const v = [[W / 2, 0], [-W / 2, 0], [-W / 2, H], [W / 2, H]].map(([x, h]) => g.vertex(x, h * c, -H * s + h * s, 0, s, -c, x, h, 'paper', .85)); g.quad(...v); }
    const cap = W * .31, k = cap / 1000; let x = -[...'3.14'].reduce((a, q) => a + FIGURES[q][0], 0) * k / 2; for (const q of '3.14') {
      const [adv, ...rings] = FIGURES[q], [shape, ...holes] = rings.map(p => p.split(' ').map(e => { const [a, b] = e.split(','); return new THREE.Vector2(+a, +b); })), all = [shape, ...holes].flat(), tri = THREE.ShapeUtils.triangulateShape(shape, holes), o = g.P.length / 3; for (const p of all) g.vertex(...at(x + p.x * k, H * .52 - cap / 2 + p.y * k, .0004), 0, s, c, 0, 0, 'plastic_black');
      for (const [a, b, e] of tri) { const A = all[a], B = all[b], C = all[e], up = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0; up ? g.I.push(o + a, o + b, o + e) : g.I.push(o + a, o + e, o + b); } x += adv * k;
    } return g.build();
  }
  buildBeams() {
    const { x: X, back: B, front: F, top: H } = ROOM, e = .008, P = [], Q = [], K = [], I = [], add = (n, k, ...c) => { const o = P.length / 3; for (const p of c) { P.push(...p); Q.push(...n); K.push(k); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    add([0, -1, 0], 0, [-X, H - e, -B], [X, H - e, -B], [X, H - e, -F], [-X, H - e, -F]); add([0, 0, 1], 1, [-X, 0, e - B], [X, 0, e - B], [X, H, e - B], [-X, H, e - B]); add([1, 0, 0], 1, [e - X, 0, -F], [e - X, 0, -B], [e - X, H, -B], [e - X, H, -F]); add([-1, 0, 0], 1, [X - e, 0, -B], [X - e, 0, -F], [X - e, H, -F], [X - e, H, -B]); add([0, 1, 0], 2, [-X, .0035, -F], [X, .0035, -F], [X, .0035, -B], [-X, .0035, -B]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(Q), 3)); g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(K), 1)); g.setIndex(I); g.computeBoundingSphere();
    const v = value => ({ value }), u = { tBeams: v(paintBeams()), uAt: v(new THREE.Vector3(...this.at)), uTurn: v(new THREE.Vector4(1, 0, 1, 0)), uFacets: v(0), uThreads: v(0), uColor: v(new THREE.Vector3(1, .10, .12)), uHot: v(new THREE.Vector3(.8, .22, .18)) };
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); m.name = 'beams of the heart';
    const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.layers.set(LAYER.WORLD); mesh.layers.enable(LAYER.MIRROR); mesh.renderOrder = 5; this.group.add(mesh); return { mesh, geo: g, mat: m, u };
  }

  // ------------------------------------------------------------------ coming and going
  attach(cell) {
    if (this.cell) this.detach(); if (this.def !== cell.def) { this.clear(); this.build(cell.def); } this.cell = cell; const g = this.group; g.position.set(cell.cx * 24, 0, cell.cz * 24); g.rotation.y = cell.rot || 0; g.updateMatrix(); this.world.group.add(g); g.updateMatrixWorld(true);
    const q = this.world.toWorld(cell, this.at[0], this.at[2], this.w); this.gem.set(q[0], this.at[1], q[1]); this.world.fx.push(this.fx); this.floor = 0; for (const d of [this.strip, this.plateAt, this.card]) d?.relight(this.world, true); this.lamp();
  }
  detach() { const i = this.world.fx.indexOf(this.fx); if (i >= 0) this.world.fx.splice(i, 1); this.group.removeFromParent(); this.cell = null; }
  /** The niche with the turntable is smaller than the grid the building's light is stored in, so its one lamp is written down here. */
  lamp() { const l = this.world.level?.[1] ?? 1; for (const d of [this.plateAt, this.card]) if (d) d.u.uAmb.value.forEach((a, i) => { const k = [.34, .34, 1.9, .10, .40, .30][i] * l; a.set(SHELF[0] * k, SHELF[1] * k, SHELF[2] * k); }); }

  // ------------------------------------------------------------------ every frame
  /** Where the heart is in its beat, 0..1.2. The game may say so (`pulse`); otherwise the crystal's own light tells: it is one of the moving lights. */
  listen(dt, s) {
    if (s.pulse !== undefined) return s.pulse; const P = this.shared.uPt?.value, C = this.shared.uPtCol?.value;
    if (P && C) for (let i = 0; i < P.length; i++) if (P[i].w > 0 && Math.abs(P[i].x - this.gem.x) + Math.abs(P[i].y - this.gem.y) + Math.abs(P[i].z - this.gem.z) < .25) { const l = C[i].x; this.floor = this.floor ? Math.min(l, this.floor * (1 + .04 * dt)) : l; return clamp((l / this.floor - 1) / 1.1, 0, 1.3); }                    // never darker than between two beats
    const p = s.player, near = clamp(1 - Math.hypot(p.x - this.gem.x, p.z - this.gem.z) / 14, 0, 1); this.clock += dt; if (this.clock > HEART.rest + (HEART.near - HEART.rest) * near) this.clock = 0; return thump(this.clock) + .70 * thump(this.clock - HEART.dub);
  }
  /** Is somebody looking at this point? */
  watched(p, s, reach) { const v = this.v.setFromMatrixPosition(p.object.matrixWorld), e = s.camera.matrixWorld.elements, x = v.x - e[12], y = v.y - e[13], z = v.z - e[14], d = Math.hypot(x, y, z); return d < reach && -(e[8] * x + e[9] * y + e[10] * z) > .74 * d; }

  update(dt, t, s) {
    if (!this.cell) return; const calm = s.reduceFlashing, b = this.listen(dt, s), away = Math.hypot(s.player.x - this.gem.x, s.player.z - this.gem.z);
    if (this.fresh) { this.fresh = false; this.fall = this.dark = s.taken ? 1 : 0; } this.dark = damp(this.dark, s.taken ? 1 : 0, 3, dt); this.beat = calm ? damp(this.beat, b, 1.6, dt) : b; this.k = calm ? .92 + .16 * this.beat : .70 + .66 * this.beat;

    // ---- beams: only for those who can see into the room
    const B = this.beams, lit = 1 - this.dark; B.mesh.visible = lit > .01 && away < 30;
    if (B.mesh.visible) { this.sway += dt * .06; const y = .5 * Math.sin(this.sway) + (calm ? 0 : .012 * this.beat), z = -.8 * y + t * .008, u = B.u.uTurn.value; u.set(Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)); B.u.uFacets.value = lit * 1.15 * (calm ? 1 : .55 + .95 * this.beat); B.u.uThreads.value = lit * 1.4 * (calm ? 1 : .35 + 1.3 * this.beat); }
    if (away > 26) return;

    // ---- the strip. Friction is something it only knows about when somebody is there to see it
    const S = this.strip; if (S) {
      const seen = this.watched(S, s, 5); this.unseen = seen ? 0 : this.unseen + dt; if (s.taken) this.spin = this.unseen > 1 ? 0 : damp(this.spin, 0, .9, dt); else if (seen) this.spin = Math.max(1.15, damp(this.spin, .9, .22, dt)); else if (this.unseen > 1.6) this.spin = 9;
      if (this.spin < .04) this.spin = 0; if (this.spin) { this.angle = (this.angle + this.spin * dt) % 6.28318531; S.object.rotation.y = this.angle; S.object.updateMatrixWorld(true); } S.relight(this.world);
    }
    // ---- the turntable and its card
    const T = this.plateAt, C = this.card; if (T) {
      this.pace = damp(this.pace, s.taken ? 0 : .42, .8, dt); if (this.pace > .002) { this.plate = (this.plate + this.pace * dt) % 6.28318531; T.object.rotation.y = C.object.rotation.y = this.plate; }
      if (s.taken && this.fall < 1) { this.fallen += dt * (.6 + 9 * this.fall); this.fall = Math.min(1, this.fall + this.fallen * dt); } else if (!s.taken) this.fall = this.fallen = 0;
      C.object.rotation.x = -1.30 * this.fall * this.fall; T.object.updateMatrixWorld(true); C.object.updateMatrixWorld(true); this.lamp();
    }
  }
  clear() { for (const d of [this.strip, this.plateAt, this.card]) if (d) { d.dispose(); d.geo.dispose(); } if (this.beams) { this.beams.mesh.removeFromParent(); this.beams.geo.dispose(); this.beams.mat.uniforms.tBeams.value.dispose(); this.beams.mat.dispose(); } this.strip = this.plateAt = this.card = this.beams = this.def = null; }
  dispose() { this.detach(); this.clear(); }
}
