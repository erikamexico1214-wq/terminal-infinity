// Arrivals. The building (pipeline/modules/baggage.py) contributes everything that stands still. This runs belt 3: its rubber
// plates, the three pieces of luggage that have been going round on it for as long as anybody remembers, the strip curtains they
// push through, and crystal 0, which travels in the only suitcase that is open. Belt 4 does not run. The thirty-nine identical
// black cases on it are drawn here as well, because the static part would have to pay for every one of them.
//
// Everything is laid out from anchors of the module: `belt` (moving: true), two `portal`s, `bell`, and extra.cases.
// Along the belt, u is measured in metres from the left-hand curtain; behind the wall the way back is shorter than it looks.
import * as THREE from 'three';
import { createSurfaceMaterial } from '../../render/surface.js';
import { LAYER } from '../../render/pipeline.js';
import { DynamicProp } from '../dynamic.js';
import { hash01 } from '../../core/rng.js';

const SPEED = .4127;                // m/s. The sound of the belt has exactly two clacks to a plate at this speed
const PLATES = 72;                  // of rubber, round the whole loop
const HIDDEN = 2.8;                 // metres a bag spends behind the wall. The real way round is 8.7, but nobody has been there to check
const RUN_ON = 2.4, SLOWING = 3.4;  // seconds until the belt notices that there is nothing left to bring round, and until it has stopped
const HEAR = 40, NEAR = 9;          // metres: sound; black cases with all their ribs
const G = 9.81, GLOW = .30;         // how bright the beams of the crystal are
const DIP = 5;                      // metres: while nobody can see it the crystal goes round below the floor, because its lamp in the engine shines through walls and hands reach through them

/** What goes round. u: place in the queue; t: metres outwards from the middle of the belt; yaw: how it was put down, 0 = squarely, front
 *  towards the public; flat: on its back with the handle outwards; lining: in white satin the crystal drowns in its own light, in blue silk
 *  it is the brightest thing in the hall; boxes: [x0, x1, z0, z1, top], what the curtain feels of it. */
const BAGS = [
  { prop: 'suitcase_open', u: 0, t: .09, yaw: 0, lining: ['laminate_white', 'paint_blue'], boxes: [[-.33, .33, -.20, .37, .19], [-.33, .33, -.33, -.20, .59], [-.09, .09, .01, .19, .38]] },
  { prop: 'suitcase_vintage', u: 4.7, t: .02, yaw: .19, flat: true, boxes: [[-.31, .31, -.235, .235, .21]] },
  { prop: 'duffel', u: 7.35, t: .06, yaw: -.36, boxes: [[-.32, .32, -.15, .15, .31]] },
];
const CRYSTAL = new THREE.Vector3(0, .325, .10);            // floats here, in the axes of the open suitcase: over the satin, clear of the lid

// ------------------------------------------------------------------ the belt really moves: every plate slides one pitch, then takes the place of the next
const SLIDE = /* glsl */`
uniform vec3 uSlide;                                        // metres since the last whole plate; the same as a fraction of a plate; metres of whole plates
uniform vec4 uRun;                                          // axis x, axis z, half length of the straights, radius
uniform vec4 uBagAt[3]; uniform vec3 uBagSize[3];           // x, z, cos, sin; half width, half depth, how dark it is underneath
vec3 gPos, gNrm; vec2 gUv; float gShade;
/** x: centre of the turn, or the point on the axis; y: direction of the outward normal, 0 = towards the hall. */
vec2 track(float s) {
  float a = 2. * uRun.z, b = 3.14159265 * uRun.w; s = mod(s, 2. * (a + b));
  if (s < a) return vec2(s - uRun.z, 0.); s -= a; if (s < b) return vec2(uRun.z, s / uRun.w); s -= b;
  if (s < a) return vec2(uRun.z - s, 3.14159265); return vec2(-uRun.z, 3.14159265 + (s - a) / uRun.w);
}
void slide() {
  vec2 p = track(uv.x), q = track(uv.x + uSlide.x); float r = uRun.w + uv.y, c = cos(q.y - p.y), n = sin(q.y - p.y), loop = 4. * uRun.z + 6.2831853 * uRun.w;
  gPos = vec3(uRun.x + q.x + r * sin(q.y), position.y, uRun.y + r * cos(q.y)); gNrm = vec3(normal.x * c + normal.z * n, normal.y, normal.z * c - normal.x * n);
  gUv = vec2(uv.x - loop * step(3. * uRun.z + 3.14159265 * uRun.w, uv.x) - uSlide.z, uv.y); gShade = 1.;      // the seam of the pattern is on the far side, behind the wall
  for (int i = 0; i < 3; i++) { vec2 d = gPos.xz - uBagAt[i].xy; d = vec2(d.x * uBagAt[i].z - d.y * uBagAt[i].w, d.x * uBagAt[i].w + d.y * uBagAt[i].z); d = max(abs(d) - uBagSize[i].xy, 0.); gShade *= 1. - uBagSize[i].z * exp(-dot(d, d) * 90.); }
}
`;
const LIGHT_IN = 'in vec4 vl0; in vec4 vl1; in vec4 vl2;';     // as surface.js declares it: replaced, so that a plate takes its light from where it is and not from where it started
const LIGHT_AT = 'in vec4 al0; in vec4 al1; in vec4 al2; in vec4 bl0; in vec4 bl1; in vec4 bl2; vec4 vl0, vl1, vl2;';

/** What the crystal throws on the low ceiling and on the tiles behind it: beams, one to a facet, that turn with it and carry a trace of colour at their edges.
 *  The open lid keeps some of them from the wall, and its shadow travels along with the case. One mesh: a square on the ceiling, a strip on the wall. */
const FACETS = 11, REACH = 3.2, SPIN = .27;
const BEAMS_VERT = 'uniform vec3 uAt; out vec3 vP; flat out vec3 vN; void main() { vec3 p = position + (normal.y < -.5 ? vec3(uAt.x, 0., uAt.z) : vec3(uAt.x, 0., 0.)); vP = p; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }';
const BEAMS_FRAG = /* glsl */`
precision highp float; in vec3 vP; flat in vec3 vN; layout(location = 0) out vec4 o;                       // everything in the axes of the cell
uniform vec3 uAt; uniform vec4 uTurn; uniform vec4 uLid; uniform vec4 uWall; uniform vec3 uColor;         // crystal; cos, sin of the case, turn of the crystal, strength; lid: how far behind, half width, top, softness; wall: z, half length, middle and half width of its openings
float box(float x, float w, float e) { return smoothstep(-w - e, -w + e, x) * (1. - smoothstep(w - e, w + e, x)); }
void main() {
  if (vN.y < -.5 ? vP.z < uWall.x : abs(vP.x) > uWall.y || (abs(abs(vP.x) - uWall.z) < uWall.w && vP.y < 1.625)) discard; vec3 d = vP - uAt; float r = length(d); d /= r; vec3 sum = vec3(.085);
  for (int i = 0; i < ${FACETS}; i++) {
    float f = float(i), a = f * 2.39996 + uTurn.z * (mod(f, 4.) < .5 ? -.7 : 1.), up = .12 + .80 * fract(f * .618 + .21), c = sqrt(1. - up * up); vec3 n = vec3(c * cos(a), up, c * sin(a)), t = normalize(vec3(-n.z, 0., n.x)), b = cross(n, t); float k = dot(d, n); if (k < .3) continue;
    float g = 6.2831853 * fract(f * .37), x = dot(d, t) / k, y = dot(d, b) / k, u = x * cos(g) + y * sin(g), v = y * cos(g) - x * sin(g), w = .045 + .085 * fract(f * .53 + .2), l = .13 + .16 * fract(f * .29); v += u * (.9 - 1.8 * fract(f * .71));
    sum += vec3(box(u - .009, w, .016), box(u, w, .016), box(u + .009, w, .016)) * box(v, l, .035) * (.35 + .65 * fract(f * .83 + .4));
  }
  vec3 q = vec3(d.x * uTurn.x - d.z * uTurn.y, d.y, d.x * uTurn.y + d.z * uTurn.x); float shade = 1.;     // the same ray as the suitcase sees it
  if (q.z < -.02) { vec2 h = q.xy * (uLid.x / -q.z); shade = 1. - .93 * box(h.x, uLid.y, uLid.w) * (1. - smoothstep(uLid.z - uLid.w, uLid.z + uLid.w, h.y)); }
  o = vec4(uColor * sum * uTurn.w * shade * max(-dot(d, vN), 0.) / (.35 + r * .75) * smoothstep(${REACH.toFixed(2)}, 1.2, length(vN.y < -.5 ? vP.xz - uAt.xz : vP.xy - uAt.xy)), 0.);
}`;

const attribute = (g, name, data, size, normalized = false) => g.setAttribute(name, new THREE.BufferAttribute(data, size, normalized));
const mod = (a, n) => a - n * Math.floor(a / n), clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => (x = clamp((x - a) / (b - a), 0, 1), x * x * (3 - 2 * x));
/** The small shock when the plates begin or cease to turn under a bag; d = metres since. */
const jolt = d => d > 0 && d < 1.4 ? Math.exp(-d / .20) * Math.sin(d * 27) : 0;

export default class Baggage {
  /** @param ctx { lib, shared, world, audio = null, renderer } */
  constructor({ lib, shared, world, audio = null }) {
    Object.assign(this, { lib, shared, world, audio }); this.group = new THREE.Group(); this.group.name = 'arrivals'; this.group.matrixAutoUpdate = false; this.cell = null;
    this.u = 0; this.v = SPEED; this.time = 0; this.left = RUN_ON; this.fresh = true; this.lod = -1; this.sound = null; this.rung = -1; this.answers = 0;
    this.bell = { pos: new THREE.Vector3(), radius: 1.35, verb: 'Ring for attention', enabled: false, act: () => this.ring() }; this.list = [this.bell]; this.ear = new THREE.Vector3(); this.far = new THREE.Vector3(); this.opt = { pos: this.ear, gain: 1, rate: 1 }; this.w = [0, 0];
    this.o = { x: 0, y: 0, z: 0, q: 0, yaw: 0, roll: 0, pitch: 0 }; this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.gem = new THREE.Vector3(); this.def = null;
    const def = lib.modules.get('baggage'); if (def) this.build(def);
  }
  /** The two bells are the only thing here that can be asked for. */
  get interactables() { return this.list; }

  // ------------------------------------------------------------------ building it, once
  build(def) {
    this.def = def; const find = (t, f = () => true) => def.anchors.find(a => a.t === t && f(a)), b = find('belt', a => a.moving) || { p: [0, 0, -10.28], half: 2.8, radius: 1.055, top: .42, wall: .1 }, turn = Math.PI / 2 * b.radius + Math.asin(b.wall / b.radius) * b.radius;
    /** in: metres from the left-hand opening to the start of the front straight; seen: metres of belt in the hall; loop: until a bag is back */
    this.path = { wall: b.wall, x: b.p[0], y: b.p[1] + b.top, z: b.p[2], half: b.half, radius: b.radius, in: turn, seen: 2 * b.half + 2 * turn, loop: 2 * b.half + 2 * turn + HIDDEN, pitch: (4 * b.half + 2 * Math.PI * b.radius) / PLATES };
    this.belt = this.buildBelt(def); this.bags = BAGS.map(b => this.buildBag(b, def)).filter(Boolean); this.curtain = this.buildCurtain(def, def.anchors.filter(a => a.t === 'portal')); this.buildCases(def); this.beams = this.buildBeams(b, find('portal')); const bell = find('bell'); this.bellAt = bell ? bell.p : null; if (bell?.verb) this.bell.verb = bell.verb;
  }
  mesh(geo, mat, layer) { const m = new THREE.Mesh(geo, mat); m.layers.set(layer); m.matrixAutoUpdate = false; this.group.add(m); return m; }
  /** Light for geometry that stands in the hall, looked up in the module's probe grid like that of every prop. */
  shade(def, g, names = ['vl0', 'vl1', 'vl2'], move = null) {
    const p = g.attributes.position.array, q = g.attributes.normal.array, n = p.length / 3, a = new Float32Array(n).fill(1); for (let i = 0; i < n; i++) if (g.attributes.ao) a[i] = g.attributes.ao.array[i * 4] / 255; def.probes.shade(move ? move(p) : p, q, a, n).forEach((l, i) => attribute(g, names[i], l, 4, true)); return g;
  }
  buildBelt(def) {
    if (!this.lib.prop('carousel_belt')) { console.warn('arrivals: no belt in the prop library'); return null; }
    const P = this.path, g = this.lib.propGeometry('carousel_belt'), p = g.attributes.position, uv = g.attributes.uv.array; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + P.x, p.getY(i) + P.y - .42, p.getZ(i) + P.z); g.computeBoundingSphere(); this.shade(def, g);
    const next = a => { const b = new Float32Array(a.length), o = { x: 0, z: 0, q: 0 }; for (let i = 0; i < a.length / 3; i++) { this.track(uv[i * 2] + P.pitch, uv[i * 2 + 1], o); b[i * 3] = o.x; b[i * 3 + 1] = a[i * 3 + 1]; b[i * 3 + 2] = o.z; } return b; }; ['al0', 'al1', 'al2'].forEach((n, i) => g.setAttribute(n, g.attributes['vl' + i])); this.shade(def, g, ['bl0', 'bl1', 'bl2'], next);
    const v = value => ({ value }), u = { uSlide: v(new THREE.Vector3()), uRun: v(new THREE.Vector4(P.x, P.z, P.half, P.radius)), uBagAt: v([0, 1, 2].map(() => new THREE.Vector4(0, 99, 1, 0))), uBagSize: v([0, 1, 2].map(() => new THREE.Vector3())) }, m = createSurfaceMaterial({ VLIGHT: 1 }, this.shared, { ...def.vlU, ...def.envU, uUvScale: v(1), ...u }); let s = m.vertexShader;
    if (/void main\(\)/.test(s) && /vAo\s*=/.test(s)) {
      const mixes = s.includes(LIGHT_IN); s = s.replace(LIGHT_IN, LIGHT_AT); m.vertexShader = `${SLIDE}\n#define position gPos\n#define normal gNrm\n#define uv gUv\n#define main surfaceMain\n${s}\n#undef main\nvoid main() { slide(); ${mixes ? 'vl0 = mix(al0, bl0, uSlide.y); vl1 = mix(al1, bl1, uSlide.y); vl2 = mix(al2, bl2, uSlide.y);' : ''} surfaceMain(); vAo *= gShade; }`;
    } else console.warn('arrivals: the surface shader has changed, the belt stands still');
    m.name = 'carousel belt'; return { mesh: this.mesh(g, m, LAYER.WORLD), geo: g, mat: m, u };                                 // no twin in the floor: from down there one only sees the skirt
  }
  buildBag(spec, def) {
    if (!this.lib.prop(spec.prop)) { console.warn('arrivals: no', spec.prop, 'in the prop library'); return null; }
    const g = this.lib.propGeometry(spec.prop), id = this.lib.matId, M = g.attributes.mat; if (spec.lining && id && id[spec.lining[1]] !== undefined) for (let i = 0; i < M.count; i++) if (M.getX(i) === id[spec.lining[0]]) M.setX(i, id[spec.lining[1]]);
    if (spec.flat) g.rotateX(-Math.PI / 2).rotateY(Math.PI); g.computeBoundingBox(); const b = g.boundingBox; if (spec.flat) g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); g.computeBoundingSphere(); g.computeBoundingBox();
    const d = new DynamicProp(this.lib, g, { def, contact: false }); d.object.name = spec.prop; d.object.rotation.order = 'YXZ'; this.group.add(d.object); return { ...spec, d, geo: g, half: [(b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2] };
  }
  /** Rubber strips, both sides of each, swinging from the lintel. One mesh for both openings. */
  buildCurtain(def, portals) {
    if (!portals.length) return null; const W = .098, S = [0, .30, .56, .80, 1], R = S.length, strips = [], T = [], M = [], A = [], I = [], id = this.lib.matId?.rubber_grey ?? 0;                   // black rubber after ten years of other people's corners
    portals.forEach((a, k) => { const n = Math.floor(a.w / .086); for (let i = 0; i < n; i++) strips.push({ k, i, first: !i, last: i === n - 1, x: a.p[0] - a.w / 2 + W / 2 + (a.w - W) * i / (n - 1), z: a.p[2] + (i % 2 ? -.0055 : 0), top: a.top, len: a.top - a.bottom - .022 * hash01(k, i, 5), way: a.way === 'out' ? 1 : -1, a: 0, v: 0, hang: .012 * (hash01(k, i, 6) - .5), lo: 0, tone: (i % 2 ? .52 : .9) * (.72 + .28 * hash01(k, i, 7)) }); });
    strips.forEach((s, j) => { for (const side of [1, -1]) { const b = T.length / 2; for (let r = 0; r < R; r++) for (const e of [-1, 1]) { T.push(s.x + e * W / 2 + j * .31, S[r] * s.len); M.push(id, 0, 0, 0); A.push(s.tone * (.30 + .70 * S[r]) * (side > 0 ? 1 : .35)); } for (let r = 0; r < R - 1; r++) { const q = b + r * 2; if (side > 0) I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); else I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } });
    const n = T.length / 2, g = new THREE.BufferGeometry(); attribute(g, 'position', new Float32Array(n * 3), 3); attribute(g, 'normal', new Int8Array(n * 4), 4, true); attribute(g, 'uv', new Float32Array(T), 2); attribute(g, 'mat', new Uint8Array(M), 4); g.setIndex(I); g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    const c = { strips, geo: g, S, W }; this.drape(c); def.probes.shade(g.attributes.position.array, g.attributes.normal.array, A, n).forEach((l, i) => attribute(g, 'vl' + i, l, 4, true)); g.computeBoundingSphere(); g.boundingSphere.radius += 1; c.mesh = this.mesh(g, def.matProps, LAYER.WORLD); c.twin = this.mesh(g, def.matPropsM, LAYER.MIRROR); return c;
  }
  /** Write the strips' angles into the mesh. */
  drape(c) {
    const p = c.geo.attributes.position, q = c.geo.attributes.normal, P = p.array, Q = q.array, W = c.W / 2; let i = 0;
    for (const s of c.strips) for (let side = 1; side > -2; side -= 2) {
      let y = s.top, z = s.z, l = 0; for (let r = 0; r < c.S.length; r++) {
        const h = c.S[r] * s.len, f = (s.a + s.hang) * (1.10 - .26 * c.S[r]), n = Math.sin(f) * s.way, m = Math.cos(f); y -= (h - l) * m; z += (h - l) * n; l = h;                      // stiff at the top, limp at the bottom
        for (let e = -1; e < 2; e += 2, i++) { P[i * 3] = s.x + e * W; P[i * 3 + 1] = y; P[i * 3 + 2] = z; Q[i * 4 + 1] = Math.round(n * side * 127); Q[i * 4 + 2] = Math.round(m * side * 127); }
      }
    }
    p.needsUpdate = q.needsUpdate = true;
  }
  /** Thirty-nine times the same case. The mesh comes with the module, in full and as a sketch for far away and for the floor. */
  buildCases(def) {
    this.cases = null; const c = def.extra.cases; if (!c?.place?.length) return; const raw = (s, T) => { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return new T(b.buffer); };
    const merge = d => {
      const p = raw(d.p, Int16Array), q = raw(d.q, Int8Array), t = raw(d.t, Int16Array), m = raw(d.m, Uint8Array), a = raw(d.a, Uint8Array), I = raw(d.i, Uint16Array), n = d.n, K = c.place.length, N = n * K, P = new Float32Array(N * 3), Q = new Int8Array(N * 4), T = new Float32Array(N * 2), M = new Uint8Array(N * 4), A = new Float32Array(N), J = N > 65535 ? new Uint32Array(I.length * K) : new Uint16Array(I.length * K), s = d.s / 32767, u = d.u / 32767;
      c.place.forEach(([x, y, z, r], k) => {
        const e = Math.cos(r), f = Math.sin(r), o = k * n; for (let i = 0; i < n; i++) {
          const j = o + i, X = p[i * 3] * s, Z = p[i * 3 + 2] * s, U = q[i * 3], V = q[i * 3 + 2]; P[j * 3] = x + X * e + Z * f; P[j * 3 + 1] = y + p[i * 3 + 1] * s; P[j * 3 + 2] = z - X * f + Z * e; Q[j * 4] = Math.round(U * e + V * f); Q[j * 4 + 1] = q[i * 3 + 1]; Q[j * 4 + 2] = Math.round(V * e - U * f); T[j * 2] = t[i * 2] * u; T[j * 2 + 1] = t[i * 2 + 1] * u; M[j * 4] = m[i]; A[j] = a[i] / 255;
        } for (let i = 0; i < I.length; i++) J[k * I.length + i] = I[i] + o;
      });
      const g = new THREE.BufferGeometry(); attribute(g, 'position', P, 3); attribute(g, 'normal', Q, 4, true); attribute(g, 'uv', T, 2); attribute(g, 'mat', M, 4); g.setIndex(new THREE.BufferAttribute(J, 1)); def.probes.shade(P, Q, A, N).forEach((l, i) => attribute(g, 'vl' + i, l, 4, true)); g.computeBoundingSphere(); return g;
    }, near = merge(c.near), far = merge(c.far); this.cases = { geo: [near, far], near: this.mesh(near, def.matProps, LAYER.WORLD), far: this.mesh(far, def.matProps, LAYER.WORLD), twin: this.mesh(far, def.matPropsM, LAYER.MIRROR), z: c.place[0][2] };
  }

  buildBeams(b, door) {
    const v = value => ({ value }), wall = b.p[2] - b.wall, top = (b.ceiling || 3.5) - .006, low = b.p[1] + b.top + .45, R = REACH, P = [], N = [], I = [0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]; for (const [x, z] of [[-R, -R], [R, -R], [-R, R], [R, R]]) { P.push(x, top, z); N.push(0, -1, 0); } for (const [x, y] of [[-R, low], [R, low], [-R, top], [R, top]]) { P.push(x, y, wall + .006); N.push(0, 0, 1); }
    const g = new THREE.BufferGeometry(); attribute(g, 'position', new Float32Array(P), 3); attribute(g, 'normal', new Float32Array(N), 3); g.setIndex(I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(b.p[0], 2, b.p[2] + 1), 9);
    const u = { uAt: v(new THREE.Vector3()), uTurn: v(new THREE.Vector4(1, 0, 0, 0)), uLid: v(new THREE.Vector4(.40, .33, .262, .03)), uColor: v(new THREE.Vector3(.18, .85, 1)), uWall: v(new THREE.Vector4(wall, b.face || 5.4, door ? Math.abs(door.p[0]) : 0, door ? door.w / 2 + .10 : 0)) }, m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BEAMS_VERT, fragmentShader: BEAMS_FRAG, uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); m.name = 'light of the crystal';
    const mesh = this.mesh(g, m, LAYER.WORLD); mesh.layers.enable(LAYER.MIRROR); mesh.renderOrder = 5; return { mesh, geo: g, mat: m, u, k: 0 };
  }

  // ------------------------------------------------------------------ the way round
  /** Point of the belt s metres from the start of the front straight and t outwards from its middle; q = direction of the outward normal (0 = +z). */
  track(s, t, o) {
    const P = this.path, a = 2 * P.half, b = Math.PI * P.radius; if (s > a + b) s -= 2 * (a + b); let x; if (s < -b) { o.q = Math.PI; x = -P.half - b - s; } else if (s < 0) { o.q = s / P.radius; x = -P.half; } else if (s <= a) { o.q = 0; x = s - P.half; } else { o.q = (s - a) / P.radius; x = P.half; }
    o.x = P.x + x + (P.radius + t) * Math.sin(o.q); o.z = P.z + (P.radius + t) * Math.cos(o.q); return o;
  }
  /** Where a bag is that has come u metres since it was at the left-hand curtain, and how it sits. */
  place(bag, u, o) {
    const P = this.path; u = mod(u, P.loop); const s = (u < P.seen + HIDDEN / 2 ? u : u - P.loop) - P.in, j = jolt(s) - jolt(s - 2 * P.half), k = jolt(s - .30) - jolt(s - 2 * P.half - .30), plate = Math.sin(s / P.pitch * 6.2831853); this.track(s, bag.t, o);        // front wheels, back wheels
    o.y = P.y + .0035 * Math.abs(j) + .0004 * plate; o.yaw = o.q + bag.yaw + .030 * j; o.roll = .013 * (k - j) + .0008 * plate; o.pitch = .008 * j; o.s = s; return o;
  }
  /** crystal 0: world position and attitude. `out.hidden` is set while it is behind the wall, where it can neither be seen nor reached. */
  crystalPose(t, out) {
    const bag = this.cell && this.bags?.[0]; if (!bag || bag.prop !== 'suitcase_open') return false; const o = this.place(bag, this.u + bag.u + this.v * clamp(t - this.time, 0, .1), this.o), q = this.gem.copy(CRYSTAL).applyEuler(this.e.set(o.pitch, o.yaw, o.roll, 'YXZ'));
    const w = this.world.toWorld(this.cell, o.x + q.x, o.z + q.z, this.w); const d = (mod(this.u + bag.u, this.path.loop) - this.path.seen) / HIDDEN; out.pos.set(w[0], o.y + q.y - DIP * smooth(.22, .45, d) * smooth(.78, .55, d), w[1]); if (out.quat) { this.e.y += this.cell.rot; out.quat.setFromEuler(this.e); } out.hidden = o.z + q.z < this.path.z - .32; return true;
  }

  // ------------------------------------------------------------------ coming and going
  attach(cell) {
    if (this.cell) this.detach(); if (!this.def || cell.def !== this.def) { this.clear(); this.build(cell.def); } this.cell = cell; const g = this.group; g.position.set(cell.cx * 24, 0, cell.cz * 24); g.rotation.y = cell.rot || 0; g.updateMatrix(); this.world.group.add(g);
    if (this.bellAt) { const w = this.world.toWorld(cell, this.bellAt[0], this.bellAt[2], this.w); this.bell.pos.set(w[0], this.bellAt[1], w[1]); this.world.toWorld(cell, this.bellAt[0] - .9, this.bellAt[2] - 13, this.w); this.far.set(this.w[0], 1.1, this.w[1]); }
    this.bell.enabled = !!this.bellAt; this.fresh = true; this.lod = -1; this.move(0); g.updateMatrixWorld(true); for (const b of this.bags) b.d.relight(this.world, true);
  }
  detach() { this.group.removeFromParent(); this.sound?.stop(.6); this.sound = null; this.bell.enabled = false; this.rung = -1; this.cell = null; }
  /** A new run: the belt turns again. */
  reset() { this.fresh = true; this.v = SPEED; this.rung = -1; this.answers = 0; }

  /** Everything that depends on how far the belt has come. */
  move(dt) {
    const P = this.path, B = this.belt; if (B) { const n = Math.floor(this.u / P.pitch), f = this.u - n * P.pitch; B.u.uSlide.value.set(f, f / P.pitch, n * P.pitch); }
    for (let i = 0; i < this.bags.length; i++) {
      const b = this.bags[i], o = this.place(b, this.u + b.u, b.o ??= { ...this.o }), g = b.d.object; g.position.set(o.x, o.y, o.z); g.rotation.set(o.pitch, o.yaw, o.roll); g.updateMatrix(); if (B) { B.u.uBagAt.value[i].set(o.x, o.z, Math.cos(o.yaw), Math.sin(o.yaw)); B.u.uBagSize.value[i].set(b.half[0] - .05, b.half[1] - .05, .82); }
    }
    if (this.curtain) this.swing(this.curtain, Math.max(dt, 1e-4)); const L = this.beams, b = this.bags[0]; if (!L || b?.prop !== 'suitcase_open') return;
    const o = b.o, q = this.gem.copy(CRYSTAL).applyEuler(this.e.set(o.pitch, o.yaw, o.roll, 'YXZ')), z = o.z + q.z; L.k += clamp((this.gone ? 0 : 1) - L.k, -dt / .7, dt / .7); const k = L.k * clamp((z - P.z + P.wall) / .5 + .3, 0, 1);
    L.mesh.visible = k > .001; L.u.uAt.value.set(o.x + q.x, o.y + q.y, z); L.u.uTurn.value.set(Math.cos(o.yaw), Math.sin(o.yaw), this.time * SPIN, k * GLOW);
  }
  /** Strips that are pushed aside by whatever comes through, lie on top of it, fall off its end and swing until they have forgotten it. */
  swing(c, dt) {
    const S = c.strips, n = Math.ceil(dt / .017), h = dt / n; let any = 0;
    for (const s of S) { s.lo = 0; s.lie = 9; }
    for (const b of this.bags) {
      const o = b.o; if (Math.abs(o.z - S[0].z) > 1.5) continue; const C = Math.cos(o.yaw), N = Math.sin(o.yaw);
      for (const [x0, x1, z0, z1, top] of b.boxes) {
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2, X = o.x + mx * C + mz * N, Z = o.z - mx * N + mz * C, ex = Math.abs(C) * hx + Math.abs(N) * hz, ez = Math.abs(N) * hx + Math.abs(C) * hz;
        for (const s of S) {
          if (Math.abs(s.x - X) > ex + .04) continue; const H = s.top - this.path.y - top, f = (Z - s.z) * s.way + ez, g = f - 2 * ez; if (f <= 0 || H >= s.len) continue; const over = Math.acos(H / s.len);
          if (g < 0) s.lo = Math.max(s.lo, Math.min(Math.atan(f / H), over)); else if (g < Math.sqrt(s.len * s.len - H * H) && s.a > over - .06) s.lo = Math.max(s.lo, over);
        }
      }
    }
    for (let k = 0; k < n; k++) for (let i = 0; i < S.length; i++) {
      const s = S[i], l = s.first ? s.a : S[i - 1].a, r = s.last ? s.a : S[i + 1].a; s.v += h * (-1.5 * G / s.len * Math.sin(s.a) - 1.9 * s.v + 5 * (l + r - 2 * s.a) + .05 * Math.sin(this.time * 1.3 + i * .35) * Math.sin(this.time * .37 + s.k)); s.a += h * s.v; if (s.a < s.lo) { s.a += (s.lo - s.a) * Math.min(1, h * 30); s.v = Math.max(s.v, 0); } any = Math.max(any, Math.abs(s.v));
    }
    if (any > .004 || !c.done) { this.drape(c); c.done = true; }
  }

  /** @param s { player: Vector3 on the floor, camera, taken: the crystal is gone, stage, reduceFlashing } */
  update(dt, t, { player, camera, taken = false } = {}) {
    if (!this.cell) return; dt = Math.min(dt, .1); this.time = t; this.gone = taken; if (this.fresh) { this.fresh = false; if (this.beams) this.beams.k = taken ? 0 : 1; this.left = taken ? 0 : RUN_ON; this.v = taken ? 0 : SPEED; }
    if (!taken) { this.left = RUN_ON; this.v = Math.min(SPEED, this.v + SPEED / 1.5 * dt); } else if (this.left > 0) this.left -= dt; else this.v = Math.max(0, this.v - SPEED / SLOWING * dt);
    this.u += this.v * dt; if (this.u > this.path.loop * 4096) this.u -= this.path.loop * 4096; const eye = camera ? camera.matrixWorld.elements : null, c = this.cell, ex = eye ? eye[12] - c.cx * 24 : 0, ez = eye ? eye[14] - c.cz * 24 : 0, away = Math.hypot(ex, ez); if (away < 40) this.move(dt); this.group.updateMatrixWorld(); for (const b of this.bags) b.d.relight(this.world);
    if (this.cases) { const l = this.world.toLocal(c, c.cx * 24 + ex, c.cz * 24 + ez, this.w), d = Math.hypot(Math.max(0, Math.abs(l[0]) - 4), l[1] - this.cases.z), lod = d < NEAR + (this.lod === 0 ? 1 : 0) ? 0 : 1; if (lod !== this.lod) { this.lod = lod; this.cases.near.visible = !lod; this.cases.far.visible = !!lod; } }
    this.listen(player, t);
  }

  // ------------------------------------------------------------------ sound
  listen(player, t) {
    if (this.rung >= 0 && t > this.rung) { this.rung = -1; this.strike(this.far, .5); }
    if (!this.audio || !player) return; const l = this.world.toLocal(this.cell, player.x, player.z, this.w), P = this.path, x = clamp(l[0], P.x - P.half, P.x + P.half), k = this.v / SPEED, near = Math.hypot(l[0] - x, l[1] - P.z) < HEAR; this.world.toWorld(this.cell, x, P.z + P.radius, this.w); this.ear.set(this.w[0], .45, this.w[1]);
    if (!near || k <= 0) { this.sound?.stop(.5); this.sound = null; return; } this.opt.gain = Math.sqrt(k); this.opt.rate = .25 + .75 * k; if (this.sound) this.sound.set(this.opt); else this.sound = this.audio.loop('carousel', 'carousel', this.opt) || null;
  }
  /** You ring. A little later a bell just like it rings once, a long way behind the shelves. */
  ring() { this.strike(this.bell.pos, 1); if (this.rung < 0) this.rung = this.time + 4.2 + 3 * hash01(this.answers++, 91); }
  strike(pos, gain) {
    const A = this.audio, ctx = A?.ctx; if (!ctx || typeof A.shot !== 'function') return; let b = this.ding; if (!b) {
      const sr = ctx.sampleRate, n = Math.floor(sr * 2.6), d = (b = this.ding = ctx.createBuffer(1, n, sr)).getChannelData(0); for (const [f, a, k] of [[2093, .50, 1.9], [2101, .34, 1.6], [4410, .20, 3.6], [5630, .22, 4.4], [8870, .12, 8], [12100, .05, 16]]) for (let i = 0; i < n; i++) { const s = i / sr; d[i] += a * Math.exp(-s * k) * Math.sin(6.2831853 * f * s) * Math.min(1, s * 900); }
      for (let i = 0; i < n; i++) { const s = i / sr; d[i] = .55 * d[i] + .25 * (hash01(i, 3) - .5) * Math.exp(-s * 420); if (i > n - 900) d[i] *= (n - i) / 900; }                                  // the plunger under the finger
    }
    try { A.shot('bell', { buffer: b, pos, group: 'set', gain: .5 * gain, rate: gain < 1 ? .985 : 1, wet: .7, ref: gain < 1 ? 5 : 1.6, lp: gain < 1 ? 3200 : 20000 }); } catch (e) { console.warn('arrivals: bell', e.message); }
  }

  clear() {
    this.bags?.forEach(b => { b.d.dispose(); b.geo.dispose(); }); if (this.belt) { this.belt.geo.dispose(); this.belt.mat.dispose(); } this.curtain?.geo.dispose(); this.cases?.geo.forEach(g => g.dispose()); this.beams?.geo.dispose(); this.beams?.mat.dispose(); this.group.clear(); this.belt = this.curtain = this.cases = this.beams = this.def = null; this.bags = [];
  }
  dispose() { if (this.cell) this.detach(); this.clear(); this.ding = null; this.list.length = 0; }
}
