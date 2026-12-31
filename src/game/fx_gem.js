// Glass and mineral, traced instead of faked. A gem is a handful of convex solids; a convex solid is a list of planes, and
// following a ray through a list of planes is cheap. So every pixel of a gem refracts in, bounces around inside (losing
// colour to the depth of the stone, picking up the light that lives in it), and leaves towards the picture on screen or the
// room's environment cube. The rasterised mesh only provides the first hit and the micro-bevels.
//
// Three draws: depth only, last among the opaque things (it leaves the background's colour alone, so the refraction can still
// see it, but gives temporal anti-aliasing and other effects the right depth); the gem itself among the glass; and a plain
// version in the floor mirror.
import * as THREE from 'three';
import { LAYER } from '../render/pipeline.js';
import { ROOM_VERT, ROOM_FRAG, SCREEN_FRAG, AIR_FRAG, NOISE3_GLSL, Surroundings, acquireNoise, releaseNoise, overlay, screenUniforms } from './fx_common.js';

// ------------------------------------------------------------------ from triangles to planes
export const MAX = 32, PARTS = 24;                                    // solids a gem can hold; how far a dented one is cut up
const COPLANAR = Math.cos(1.4 * Math.PI / 180), OFFSET = 1.6e-4, WELD = 2.5e-5, BEVEL = 1.3e-3, DENT = 9e-4;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Facets of a body as planes, each pushed out until it has every point behind it: exact for a convex body, a tight wrapping for a
 *  dented one. `loss` = how much wrapping was needed. faces: [{n, area, pts}], caps: planes of earlier cuts. */
function wrap(faces, caps) {
  const groups = []; for (const f of faces) {
    const d = dot(f.n, f.pts[0]); let g = groups.find(g => dot(g.n, f.n) > COPLANAR && Math.abs(g.d - d) < OFFSET); if (!g) groups.push(g = { n: f.n, d, area: 0, lo: [9, 9, 9], hi: [-9, -9, -9] });
    g.area += f.area; for (const q of f.pts) for (let c = 0; c < 3; c++) { g.lo[c] = Math.min(g.lo[c], q[c]); g.hi[c] = Math.max(g.hi[c], q[c]); }
  }
  const most = Math.max(...groups.map(g => g.area)), planes = []; let loss = 0, dent = 0;
  for (const g of groups.sort((a, b) => b.area - a.area)) {
    if (g.area < most * .5 && g.area / Math.max(1e-6, Math.hypot(g.hi[0] - g.lo[0], g.hi[1] - g.lo[1], g.hi[2] - g.lo[2])) < BEVEL) continue;          // a bevel, not a facet
    let d = -9; for (const f of faces) for (const q of f.pts) d = Math.max(d, dot(g.n, q)); const push = d - g.d; loss += g.area * push; if (g.area > most * .04) dent = Math.max(dent, push); if (!planes.some(o => dot(o.n, g.n) > .9998)) planes.push({ ...g, d });
  }
  return { faces, caps, loss, dent, planes: [...planes, ...caps] };
}
/** Cut a body in two along n·x = d. */
function cut(part, n, d) {
  const side = [[], []]; for (const f of part.faces) {
    const h = f.pts.map(q => dot(n, q) - d); if (h.every(x => x <= 1e-7)) { side[0].push(f); continue; } if (h.every(x => x >= -1e-7)) { side[1].push(f); continue; }
    const P = [[], []]; f.pts.forEach((q, k) => { const l = (k + 1) % f.pts.length, r = f.pts[l]; P[h[k] <= 0 ? 0 : 1].push(q); if (h[k] * h[l] < 0) { const t = h[k] / (h[k] - h[l]), m = q.map((x, c) => x + (r[c] - x) * t); P[0].push(m); P[1].push(m); } });
    const w = h.filter(x => x <= 0).length / h.length; P.forEach((pts, k) => { if (pts.length > 2) side[k].push({ n: f.n, area: f.area * (k ? 1 - w : w), pts }); });
  }
  if (side[0].length < 3 || side[1].length < 3) return null; const box = { area: 0, lo: [0, 0, 0], hi: [0, 0, 0] }; return [wrap(side[0], [...part.caps, { ...box, n, d }]), wrap(side[1], [...part.caps, { ...box, n: n.map(x => -x), d: -d }])];
}
/** @param mesh {count,p,i} in metres. A connected component is one body; a dented one is cut into nearly convex parts. */
export function findSolids(mesh) {
  const { p, i: I, count } = mesh, nt = I.length / 3, ids = new Int32Array(count), seen = new Map(), at = [];
  for (let k = 0; k < count; k++) { const key = Math.round(p[k * 3] / WELD) + ',' + Math.round(p[k * 3 + 1] / WELD) + ',' + Math.round(p[k * 3 + 2] / WELD); let v = seen.get(key); if (v === undefined) { v = at.length; seen.set(key, v); at.push([p[k * 3], p[k * 3 + 1], p[k * 3 + 2]]); } ids[k] = v; }
  const up = Int32Array.from(at, (_, k) => k), root = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < nt; t++) { const a = root(ids[I[t * 3]]), b = root(ids[I[t * 3 + 1]]); up[b] = a; up[root(ids[I[t * 3 + 2]])] = a; }
  const bodies = new Map(); for (let t = 0; t < nt; t++) {
    const pts = [0, 1, 2].map(k => at[ids[I[t * 3 + k]]]), [a, b, c] = pts, u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n), r = root(ids[I[t * 3]]);
    if (!bodies.has(r)) bodies.set(r, { tris: [], faces: [] }); const o = bodies.get(r); o.tris.push(t); if (l > 2e-10) o.faces.push({ n: n.map(x => x / l), area: l / 2, pts });
  }
  const list = [...bodies.values()].filter(b => b.faces.length > 3), solids = [], solidOf = new Int32Array(nt), loose = new Uint8Array(nt); let parts = list.map(b => Object.assign(wrap(b.faces, []), { body: b }));
  while (parts.length < PARTS) {                                    // always cut the worst part of any body, where it hurts least
    const w = parts.reduce((a, q) => q.dent > DENT && q.loss > (a?.loss ?? 1e-9) ? q : a, null); if (!w) break; let best = null; const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const f of w.faces) for (const q of f.pts) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], q[c]); hi[c] = Math.max(hi[c], q[c]); }
    for (let c = 0; c < 3; c++) for (const f of [.5, .35, .65, .2, .8]) { const two = cut(w, [0, 1, 2].map(k => +(k === c)), lo[c] + (hi[c] - lo[c]) * f); if (two && (!best || two[0].loss + two[1].loss < best[0].loss + best[1].loss)) best = two; }
    if (!best || best[0].loss + best[1].loss > w.loss * .97) { w.dent = 0; continue; } for (const q of best) q.body = w.body; parts.splice(parts.indexOf(w), 1, ...best);
  }
  for (const q of parts) {
    const s = { planes: q.planes, body: q.body, centre: [0, 0, 0], radius: 0 }; let n = 0; for (const f of q.faces) for (const x of f.pts) { n++; for (let c = 0; c < 3; c++) s.centre[c] += x[c]; } s.centre = s.centre.map(x => x / n);
    for (const f of q.faces) for (const x of f.pts) s.radius = Math.max(s.radius, Math.hypot(x[0] - s.centre[0], x[1] - s.centre[1], x[2] - s.centre[2])); solids.push(s);
  }
  for (const b of list) {
    const own = solids.map((s, k) => k).filter(k => solids[k].body === b); for (const t of b.tris) {
      const c = [0, 1, 2].map(k => (at[ids[I[t * 3]]][k] + at[ids[I[t * 3 + 1]]][k] + at[ids[I[t * 3 + 2]]][k]) / 3); let out = 9; for (const k of own) { let o = -9; for (const q of solids[k].planes) o = Math.max(o, dot(q.n, c) - q.d); if (o < out) { out = o; solidOf[t] = k; } } loose[t] = own.length > 1 ? 1 : 0;
    }
  }
  return { solids, solidOf, loose, triangles: nt };
}

/** Geometry with flat facet data per triangle, plus the texture of planes. Cached per library: several views may show one crystal. */
const cache = new WeakMap();
function gemData(lib, name) {
  let m = cache.get(lib); if (!m) cache.set(lib, m = new Map()); let g = m.get(name); if (g) { g.users++; return g; }
  const mesh = lib.prop(name); if (!mesh) throw new Error('missing prop ' + name); const { solids, solidOf, loose, triangles: nt } = findSolids(mesh), S = solids.length;
  const P = new Float32Array(nt * 9), N = new Int8Array(nt * 12), A = new Uint8Array(nt * 12); let start = 0; for (const s of solids) { s.start = start; start += s.planes.length; }
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const v = mesh.i[t * 3 + k], o = t * 3 + k; for (let c = 0; c < 3; c++) { P[o * 3 + c] = mesh.p[v * 3 + c]; N[o * 4 + c] = mesh.n[v * 3 + c]; } A[o * 4] = solidOf[t]; A[o * 4 + 1] = loose[t]; A[o * 4 + 2] = (solidOf[t] * 97 + 31) & 255; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); geo.setAttribute('aux', new THREE.BufferAttribute(A, 4)); geo.computeBoundingBox(); geo.computeBoundingSphere(); geo.boundingSphere.radius *= 1.4;       // room for drifting shells and ghosts
  // row 0: planes (normal, distance); row 1: solids (first plane, count, neighbours as two 16-bit masks); row 2: bounding spheres
  const W = Math.max(start, S, 4), D = new Float32Array(W * 3 * 4); solids.forEach((s, k) => {
    s.planes.forEach((q, i) => D.set([...q.n, q.d], (s.start + i) * 4)); let lo = 0, hi = 0; solids.forEach((o, j) => { if (j !== k && overlap(s, o)) { if (j < 16) lo |= 1 << j; else if (j < MAX) hi |= 1 << (j - 16); } }); D.set([s.start, s.planes.length, lo, hi], (W + k) * 4); D.set([...s.centre, s.radius], (2 * W + k) * 4);
  });
  const tex = new THREE.DataTexture(D, W, 3, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const corners = []; for (let t = 0; t < nt; t++) { const c = [0, 1, 2].map(k => (P[t * 9 + k] + P[t * 9 + 3 + k] + P[t * 9 + 6 + k]) / 3), e = Math.hypot(P[t * 9] - P[t * 9 + 3], P[t * 9 + 1] - P[t * 9 + 4], P[t * 9 + 2] - P[t * 9 + 5]) + Math.hypot(P[t * 9] - P[t * 9 + 6], P[t * 9 + 1] - P[t * 9 + 7], P[t * 9 + 2] - P[t * 9 + 8]); if (e < 3.2e-3) corners.push({ p: c, n: [0, 1, 2].map(k => N[t * 12 + k] / 127), solid: solidOf[t] }); }          // the tiny triangles where bevels meet
  if (!corners.length) corners.push({ p: [0, 0, 0], n: [0, 1, 0], solid: 0 });
  g = { geo, tex, solids, corners, count: S, planes: start, triangles: nt, box: geo.boundingBox, users: 1, release: () => { if (--g.users <= 0) { geo.dispose(); tex.dispose(); m.delete(name); } } }; m.set(name, g); return g;
}
/** Could two convex solids share space? Coarse on purpose: a false yes only costs time. */
function overlap(a, b) {
  if (Math.hypot(...a.centre.map((x, k) => x - b.centre[k])) > a.radius + b.radius) return false;
  for (const [s, o] of [[a, b], [b, a]]) for (const g of s.planes) { let near = 9; for (const f of o.planes) if (f.area) near = Math.min(near, (g.n[0] > 0 ? f.lo[0] : f.hi[0]) * g.n[0] + (g.n[1] > 0 ? f.lo[1] : f.hi[1]) * g.n[1] + (g.n[2] > 0 ? f.lo[2] : f.hi[2]) * g.n[2]); if (near > g.d + 1e-4) return false; }
  return true;
}

// ------------------------------------------------------------------ shaders
const SHELL_GLSL = /* glsl */`
uniform int uSolids; uniform bool uShells; uniform vec4 uSq[${MAX}]; uniform vec4 uSt[${MAX}];       // where each solid has drifted to: rotation, translation
vec3 qrot(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 shellOut(int s, vec3 p) { return uShells ? qrot(uSq[s], p) + uSt[s].xyz : p; }
vec3 shellIn(int s, vec3 p) { return uShells ? qrot(vec4(-uSq[s].xyz, uSq[s].w), p - uSt[s].xyz) : p; }
vec3 dirOut(int s, vec3 d) { return uShells ? qrot(uSq[s], d) : d; }
vec3 dirIn(int s, vec3 d) { return uShells ? qrot(vec4(-uSq[s].xyz, uSq[s].w), d) : d; }
`;
const VERT = /* glsl */`
in vec4 aux; uniform vec4 uGhost;                          // uGhost: a second image that does not quite agree about where it is
invariant gl_Position;
${SHELL_GLSL}
#ifndef DEPTH
out vec3 vObj; out vec3 vNrm; flat out ivec2 vId; flat out vec3 vEye;
${ROOM_VERT}
#endif
void main() {
  int s = int(aux.x + .5); vec3 o = shellOut(s, position);
#ifndef DEPTH
  mat3 m = mat3(modelViewMatrix); vEye = -(modelViewMatrix[3].xyz * m) / dot(m[0], m[0]) - uGhost.xyz; vObj = o; vNrm = dirOut(s, normal); vId = ivec2(s, int(aux.y + .5)); room();
#endif
  gl_Position = projectionMatrix * modelViewMatrix * vec4(o + uGhost.xyz, 1.);
}`;
const DEPTH_FRAG = 'precision highp float; layout(location = 0) out vec4 o; void main() { o = vec4(0.); }';

/** The light that lives in a stone: where it is, how hot, and how it moves. Everything in object space. */
const LIVING_GLSL = /* glsl */`
uniform int uKind; uniform float uTime; uniform vec3 uColor; uniform vec3 uHot; uniform vec4 uCore; uniform vec3 uCoreAt; uniform float uGlow; uniform float uPhase; uniform float uBeat;
${NOISE3_GLSL}
float hash1(float x) { return fract(sin(x * 91.3458) * 47453.5453); }
/** x = coloured light, y = white-hot light, per metre. e = distance from the middle in units of the core's size. */
vec2 alive(vec3 p, float e2) {
  float b = exp(-e2);
  if (uKind == 0) {                                                 // breath, frozen while it was being let out: thin folded sheets that drift
    vec3 q = p * vec3(2.1, 1.1, 2.1), w = n3(q * .7 + vec3(0., uTime * .006, 0.)).xyz - .5; float r = fbm(q + w * .42 - vec3(0., uTime * .011, 0.)), f = 1. - abs(r * 2. - 1.) * 1.7; f = max(f, 0.); f *= f; f *= f; return vec2(f * 1.7 + .05, f * f * .8) * b;
  } else if (uKind == 1) {                                          // blood: heavy folds, and every beat sends a skin of light outwards
    float r = length(p), k = r - .008 - uBeat * .135; vec3 q = p * 1.5, w = n3(q * .8 + uTime * .01).xyz - .5; float n = smoothstep(.40, .66, fbm(q + w * .6 - normalize(p + 1e-5) * uPhase * .035)), ring = exp(-k * k * 3.2e4) * exp(-uBeat * 4.5); return vec2(n * 1.25 + .10 + ring * 1.6, n * n * b * .9 + ring * .5) * b;
  } else if (uKind == 4) {                                          // sap: beads of light climbing the strand while the strand turns away under them
    float a = p.y * 26. - uTime * 1.15 + 1.4 * n3(vec3(p.xz * 2., uTime * .02)).r, f = fract(a), d = exp(-f * 4.2) * smoothstep(0., .07, f), v = pow(n3(vec3(p.x * 9., p.y * .7 - uTime * .03, p.z * 9.)).g, 2.); return vec2(.10 + 2.4 * d + v * .8, d * d * 2.6) * b;
  }
  return vec2(b, b * b);
}
/** A flame standing in a hollow stone, seen through anything. */
vec2 flame(vec3 p) {
  p -= uCoreAt; float h = p.y / uCore.y * .5 + .5; if (h < 0. || h > 1.) return vec2(0.); vec4 w = n3(vec3(uTime * .045, h * .11 - uTime * .035, .3)); p.xz -= (w.xy - .5) * h * h * uCore.x * 2.4;
  float r = uCore.x * sqrt(h) * pow(1. - h, .75) * 2.05, q = length(p.xz) / max(r, 1e-4), n = n3(p * vec3(2.4, 1.1, 2.4) - vec3(0., uTime * .06, 0.)).r; q += (n - .5) * .55; float m = n3(p * vec3(5.2, 1.9, 5.2) - vec3(0., uTime * .11, 0.)).g, d = smoothstep(1.05, .30, q), c = smoothstep(.55, .0, q + h * .42 + (m - .5) * .4); return vec2(d * (.30 + .9 * n * m * 2.) * (1. - .35 * h), c * c * 1.1);
}
/** Light picked up between o and o + d t, in n steps, dithered by j. */
vec3 living(vec3 o, vec3 d, float t, int n, float j) {
  vec3 a = (o - uCoreAt) / uCore.xyz, b = d / uCore.xyz; float B = dot(b, b), C = dot(a, b), dd = dot(a, a) - C * C / B; if (dd > 3.6) return vec3(0.); float h = sqrt((3.6 - dd) / B), t0 = max(-C / B - h, 0.), t1 = min(-C / B + h, t); if (t1 <= t0) return vec3(0.); vec2 s = vec2(0.);
  if (uKind == 3) {                                                 // a body known only in slices: sheets of light, one of them always missing
    const vec3 A = vec3(.1757, .9763, .1074); const float gap = .0165; float zd = dot(d, A), z0 = dot(o, A), k = zd > 0. ? ceil((z0 + zd * t0) / gap) : floor((z0 + zd * t0) / gap), dir = zd > 0. ? 1. : -1.; zd = abs(zd) < .03 ? .03 * dir : zd;
    for (int i = 0; i < n + 2; i++) { float tk = (k * gap - z0) / zd; if (tk > t1) break; vec3 p = o + d * tk, e = (p - uCoreAt) / uCore.xyz; float u = floor(uPhase * 2.5), on = step(.22, hash1(k * 3.1 + u * .37)), v = fbm(p * vec3(1.15, .3, 1.15) + vec3(uPhase * .012, k * .061, 0.)), body = smoothstep(.46, .58, v), rim = smoothstep(.045, .0, abs(v - .52)), g = exp(-dot(e, e)) * on; float th = min(1. / abs(zd), 5.) * .0021; s += vec2(body * .50 + rim * 2.2, rim * rim * 1.8) * g * (.5 + .9 * hash1(k + u * 1.7)) * th; k += dir; }
    return (uColor * s.x + uHot * s.y) * uCore.w * uGlow;
  }
  float dt = (t1 - t0) / float(n); for (int i = 0; i < n; i++) { vec3 p = o + d * (t0 + dt * (float(i) + j)), e = (p - uCoreAt) / uCore.xyz; s += uKind == 2 ? flame(p) : alive(p, dot(e, e)); }
  return (uColor * s.x + uHot * s.y) * dt * uCore.w * uGlow;
}
`;

const FRAG = /* glsl */`
precision highp float; precision highp int;
in vec3 vObj; in vec3 vNrm; flat in ivec2 vId; flat in vec3 vEye; layout(location = 0) out vec4 outColor;
uniform mat4 modelMatrix; uniform mat4 modelViewMatrix; uniform highp sampler2D tSolid; uniform vec4 uGhost;
uniform vec3 uSigma; uniform vec2 uIor; uniform vec4 uVeil[3]; uniform vec3 uBody; uniform float uFrost; uniform float uFade; uniform float uSurface; uniform int uSteps; uniform int uMarch;      // uBody: veils, milkiness, zoning
${LIVING_GLSL}${ROOM_FRAG}${AIR_FRAG}${SHELL_GLSL}
#ifndef MIRROR
${SCREEN_FRAG}
#endif
vec4 plane(int i) { return texelFetch(tSolid, ivec2(i, 0), 0); }

// Where the ray leaves solid s. Coordinates of that solid.
float leave(int s, vec3 o, vec3 d, out vec3 n) {
  vec4 q = texelFetch(tSolid, ivec2(s, 1), 0); int a = int(q.x), b = a + int(q.y); float t = 9.; n = d;
  for (int i = a; i < b; i++) { vec4 p = plane(i); float c = dot(p.xyz, d); if (c > 1e-4) { float k = (p.w - dot(p.xyz, o)) / c; if (k < t) { t = k; n = p.xyz; } } }
  return t > 1. ? 0. : max(t, 0.);
}
bool within(int s, vec3 x) { vec4 q = texelFetch(tSolid, ivec2(s, 1), 0); int a = int(q.x), b = a + int(q.y); for (int i = a; i < b; i++) { vec4 p = plane(i); if (dot(p.xyz, x) > p.w) return false; } return true; }
/** A solid other than s that also contains x, or -1: solids that grew into each other have no surface between them. */
int through(int s, vec3 x) { vec4 q = texelFetch(tSolid, ivec2(s, 1), 0); int lo = int(q.z), hi = int(q.w); if (lo + hi == 0) return -1; for (int j = 0; j < uSolids; j++) if (((j < 16 ? lo >> j : hi >> (j - 16)) & 1) == 1 && within(j, shellIn(j, x))) return j; return -1; }
/** First solid a free ray meets. */
bool meet(vec3 o, vec3 d, int skip, out float t, out vec3 n, out int id) {
  t = 9.; id = -1; n = d;
  for (int s = 0; s < uSolids; s++) {
    if (s == skip) continue; vec4 b = texelFetch(tSolid, ivec2(s, 2), 0); vec3 oo = shellIn(s, o), dd = dirIn(s, d), oc = b.xyz - oo; float h = dot(oc, dd); if (h < -b.w || dot(oc, oc) - h * h > b.w * b.w) continue;
    vec4 q = texelFetch(tSolid, ivec2(s, 1), 0); int a = int(q.x), e = a + int(q.y); float t0 = -9., t1 = 9.; vec3 m = vec3(0.);
    for (int i = a; i < e; i++) { vec4 p = plane(i); float c = dot(p.xyz, dd), k = p.w - dot(p.xyz, oo); if (abs(c) < 1e-5) { if (k < 0.) t1 = -9.; } else { k /= c; if (c < 0.) { if (k > t0) { t0 = k; m = p.xyz; } } else t1 = min(t1, k); } }
    if (t0 < t1 && t0 > 2e-4 && t0 < t) { t = t0; n = dirOut(s, m); id = s; }
  }
  return id >= 0;
}

// ---- what a ray sees once it is out in the room again (object space in, radiance out) ---------------------------------
/** The three colours leave in slightly different directions. far: how often the ray was thrown about before; such rays see the soft cube, not the sharp picture. */
vec3 away(vec3 x, vec3 dr, vec3 dg, vec3 db, int far) {
  vec3 p = (modelMatrix * vec4(x, 1.)).xyz - uCellPos, q; mat3 M = mat3(modelMatrix); vec3 w = normalize(M * dg); float t = roomExit(p, w, q), lod = far == 0 ? .3 : .8 + .5 * float(far); vec3 e;
  if (far < 2) { vec3 qr, qb; roomExit(p, normalize(M * dr), qr); roomExit(p, normalize(M * db), qb); e = vec3(envDir(qr, lod).r, envDir(q, lod).g, envDir(qb, lod).b); } else e = envDir(q, lod); e = lamps(e);
#ifndef MIRROR
  if (far == 0) { vec3 v = (modelViewMatrix * vec4(x, 1.)).xyz; mat3 V = mat3(viewMatrix); vec3 g = onScreen(v + V * w * t); if (g.z > 0.) { vec3 r = onScreen(v + V * normalize(M * dr) * t), b = onScreen(v + V * normalize(M * db) * t); e = mix(e, vec3(scene(r.xy).r, scene(g.xy).g, scene(b.xy).b), g.z * min(r.z, 1.) ); } }
#endif
  return e;
}
/** Light of the core as it reaches x through the stone: what makes milk, feathers and dust inside it glow. */
vec3 coreLight(vec3 x) { vec3 e = (x - uCoreAt) / (uCore.xyz + .010); return uColor * uGlow / (1. + 2.6 * dot(e, e)); }
/** Old cracks that healed: planes of tiny mirrors and bubbles, invisible until they stand right. */
vec3 veils(vec3 o, vec3 d, float t) {
  vec3 s = vec3(0.); for (int i = 0; i < 3; i++) { vec4 v = uVeil[i]; float c = dot(v.xyz, d), k = (v.w - dot(v.xyz, o)) / c; if (abs(c) < .02 || k <= 0. || k >= t) continue; vec3 x = o + d * k; vec4 a = n3(x * 1.15 + float(i) * .37), f = n3(x * 7.3 + .2); float m = smoothstep(.53, .66, a.r * .8 + f.g * .24) * (.25 + 1.5 * f.b * f.b); if (m < .01) continue;
    vec3 r = normalize(mat3(modelMatrix) * reflect(d, normalize(v.xyz + (f.rgb - .5) * .35))); s += m * (coreLight(x) * .9 + lamps(roomAt((modelMatrix * vec4(x, 1.)).xyz - uCellPos, r, 1.8)) * .16) * min(1.6, .55 / abs(c)); }
  return s * uBody.x;
}
vec3 outside(vec3 x, vec3 dr, vec3 d, vec3 db, int s, int far, float j) {
  float t; vec3 n, add = vec3(0.); int id;
  if (far == 0 && uSolids > 1 && meet(x, d, s, t, n, id)) {         // another part of the same crystal stands in the way: one simple layer of it
    vec3 y = x + d * t, m; float c = clamp(-dot(d, n), 0., 1.), F = .045 + .955 * pow(1. - c, 5.); vec3 ld = dirIn(id, refract(d, n, 1. / uIor.x)); float l = leave(id, shellIn(id, y), ld, m); vec3 dd = dirOut(id, ld), z = y + dd * l, a = exp(-uSigma * l);
    if (uKind == 2) add = living(x, d, t, 4, j); vec3 r = reflect(d, n); vec3 in2 = uKind == 2 ? coreLight(z) * uBody.y * (1. - a.b) : living(y, dd, l, 2, j) + coreLight(z) * uBody.y * (1. - exp(-l * 45.)); vec3 on = uKind == 2 ? living(z, d, .2, 3, j) : vec3(0.);
    return add + away(y, r, r, r, 2) * F + (1. - F) * (in2 + a * (on + away(z, dr, d, db, 0)));
  }
  if (uKind == 2) add = living(x, d, .22, 5, j);                    // the lantern is hollow: its flame burns in the open between the blades
  return add + away(x, dr, d, db, far);
}

/** Follow one ray from just under the surface. o, d in object space, s = the solid it is in. */
vec3 inside(vec3 o, vec3 d, int s, float j) {
  vec3 thr = vec3(1.), sum = vec3(0.), io = uIor.x + uIor.y * vec3(-1., 0., 1.); int bounce = 0;
  for (int k = 0; k < uSteps; k++) {
    vec3 n, ld = dirIn(s, d); float t = leave(s, shellIn(s, o), ld, n); n = dirOut(s, n); vec3 x = o + d * t, mid = o + d * t * .5, a = exp(-uSigma * t * (1. + uBody.z * (n3(mid * vec3(1.6, .7, 1.6)).a * 2. - 1.))), soft = thr * sqrt(a);
    if (uKind != 2) sum += soft * living(o, d, t, bounce == 0 ? uMarch : bounce == 1 ? 2 : 1, j);
    sum += soft * coreLight(mid) * uBody.y * (1. - exp(-t * 45.)); if (bounce < 2 && uBody.x > 0.) sum += soft * veils(o, d, t); thr *= a;
    int m = uSolids > 1 ? through(s, x + d * 1.5e-4) : -1; if (m >= 0) { s = m; o = x; continue; }
    float ci = clamp(dot(d, n), 0., 1.); vec3 k2 = 1. - io * io * (1. - ci * ci), co = sqrt(max(k2, 0.)), rs = (io * ci - co) / (io * ci + co + 1e-5), rp = (io * co - ci) / (io * co + ci + 1e-5), F = mix(vec3(1.), .5 * (rs * rs + rp * rp), step(vec3(1e-6), k2)), T = thr * (1. - F);
    if (max(T.r, max(T.g, T.b)) > .004) sum += T * outside(x, normalize(io.r * d + (co.r - io.r * ci) * n), normalize(io.g * d + (co.g - io.g * ci) * n), normalize(io.b * d + (co.b - io.b * ci) * n), s, bounce, j);
    thr *= F; d = reflect(d, n); o = x; bounce++; if (max(thr.r, max(thr.g, thr.b)) < .015) return sum;
  }
  return sum + thr * away(o, d, d, d, 4) * .55;                     // light still inside after the last bounce gets out somewhere
}

void main() {
#ifndef MIRROR
  if (uGhost.w > 0.) { if (clearance() < -.16) discard; } else if (gl_FragCoord.z > depthHere() + 1.2e-6) discard;
  float j = ign(gl_FragCoord.xy, uFrame);
#else
  float j = .5;
#endif
  vec3 D = normalize(vObj - vEye), N = normalize(vNrm); float dist = length(mat3(modelMatrix) * (vObj - vEye));
  // growth lines: natural faces are never quite flat, they carry fine steps across the long axis
  vec4 g = n3(vObj * vec3(1.1, 8.5, 1.1)), g2 = n3(vObj * vec3(.7, 1.4, .7) + .5); vec3 nS = normalize(N + ((g.rgb - .5) * vec3(.6, 1.3, .6) + (g2.rgb - .5) * .8) * uSurface); if (dot(nS, D) > -.02) nS = normalize(nS - D * (dot(nS, D) + .03));
  float frost = 0.; if (uFrost > 0.) { float h = fbm(vObj * 2.1), fine = n3(vObj * 13.).a, low = smoothstep(.02, -.06, vObj.y); frost = uFrost * smoothstep(.50, .74, h + .34 * low) * (.45 + .8 * fine); frost = clamp(frost, 0., .9); }
  float c = clamp(-dot(D, nS), 0., 1.), f0 = (uIor.x - 1.) / (uIor.x + 1.); f0 *= f0; float F = f0 + (1. - f0) * pow(1. - c, 5.); vec3 R = normalize(mat3(modelMatrix) * reflect(D, nS)), P = (modelMatrix * vec4(vObj, 1.)).xyz - uCellPos;
  vec3 refl = lamps(roomAt(P, R, .1 + 3.4 * frost)) * F;
#ifndef MIRROR
  if (frost > .02) { vec3 r = vec3(ign(gl_FragCoord.yx + 17., uFrame), ign(gl_FragCoord.xy + 41., uFrame), j) - .5; nS = normalize(nS + r * frost * .5); if (dot(nS, D) > -.02) nS = normalize(nS - D * (dot(nS, D) + .03)); }
#endif
  vec3 T = refract(D, nS, 1. / uIor.x); int s = vId.x; if (vId.y == 1 && !within(s, shellIn(s, vObj + T * 3e-4))) for (int k = 0; k < uSolids; k++) if (within(k, vObj + T * 3e-4)) { s = k; break; }      // a body that was cut into parts: which one is this?
  vec3 col = inside(vObj, T, s, j);
  if (frost > 0.) { vec3 amb = envDir(vec3(0., 1., 0.), uEnvMips) * .5 + envDir(toLocal(R), uEnvMips - 1.) * .5; col = mix(col, amb * .62 + col * .30 + coreLight(vObj) * .10, frost * .8); }
  col = col * (1. - F) + refl; if (any(isnan(col)) || any(isinf(col))) col = vec3(0.);
#ifdef MIRROR
  outColor = vec4(min(col, vec3(24.)), dist);
#else
  float air = airTo(dist); col = min(col, vec3(40.)) * air + uHaze * (1. - air); outColor = uGhost.w > 0. ? vec4(col * uGhost.w, 1. - uGhost.w * .6) : vec4(col, 0.);
#endif
}`;
/** The open flame between the blades of a hollow gem, up to whatever stands in front of it. */
const FLAME_VERT = /* glsl */`
uniform vec4 uCore; uniform vec3 uCoreAt; out vec3 vObj; flat out vec3 vEye; out vec3 vView;
void main() { mat3 m = mat3(modelViewMatrix); float s = length(m[0]); vEye = -(modelViewMatrix[3].xyz * m) / (s * s); vec3 v = (modelViewMatrix * vec4(uCoreAt, 1.)).xyz + vec3(position.xy * (uCore.y + uCore.x) * 1.15 * s, 0.); vView = v; vObj = (v - modelViewMatrix[3].xyz) * m / (s * s); gl_Position = projectionMatrix * vec4(v, 1.); }`;
const FLAME_FRAG = /* glsl */`
precision highp float; precision highp int; in vec3 vObj; flat in vec3 vEye; in vec3 vView; layout(location = 0) out vec4 outColor; uniform mat4 modelMatrix;
${LIVING_GLSL}${AIR_FRAG}${SCREEN_FRAG}
void main() {
  vec3 d = vObj - vEye; float l = length(d); d /= l; float r = 1.9 * uCore.y, t0 = max(l - r, 0.), s = length(mat3(modelMatrix) * d), stop = viewZ(depthHere()) * length(vView) / -vView.z / s; if (stop <= t0) discard;
  outColor = vec4(min(living(vEye + d * t0, d, min(stop - t0, 2. * r), 9, ign(gl_FragCoord.xy, uFrame)), vec3(30.)) * airTo(l * s), 1.);
}`;

/**
 * Optical character of the five crystals.
 * sigma: how fast a colour dies in the stone, per metre. core: radii of the light inside (m), and its strength. body: [veils, milkiness, colour zoning].
 */
export const LOOK = [
  { ior: [1.42, .016], sigma: [24, 4.4, 2.4], hot: [.70, 1, 1.05], core: [.022, .050, .022, 34], body: [.75, .035, .5], frost: .62, surface: .040, steps: 6 },
  { ior: [1.74, .026], sigma: [3.5, 95, 80], hot: [1, .34, .22], core: [.027, .027, .020, 38], body: [0, .06, .2], frost: 0, surface: .006, steps: 7 },
  { ior: [1.54, .014], sigma: [7, 52, 210], hot: [1, .72, .32], core: [.0135, .046, .0135, 62], body: [.10, .34, .8], frost: 0, surface: .040, steps: 5 },
  { ior: [1.58, .026], sigma: [11, 34, 2.2], hot: [.84, .62, 1], core: [.040, .078, .036, 52], body: [.20, .02, .7], frost: 0, surface: .010, steps: 7 },
  { ior: [1.60, .022], sigma: [105, 10, 33], hot: [.62, 1, .78], core: [.034, .100, .034, 44], body: [.18, .10, .4], frost: 0, surface: .018, steps: 7 },
];
const VEILS = [[.36, .20, .91, .003, -.80, .34, .49, -.004, .12, -.55, .83, .010], [.8, .3, .52, .0, .2, .9, -.39, .01, -.6, .1, .79, 0]];

export class Gem {
  /** @param name prop name, @param color linear rgb, @param look entry of LOOK (or a variation), @param opts {kind, shells, ghosts, mirror, depth, room: Surroundings, order} */
  constructor({ lib, shared }, name, color, look, opts = {}) {
    const v = x => ({ value: x }), V3 = a => new THREE.Vector3(...a), data = this.data = gemData(lib, name); this.shells = !!opts.shells; this.group = new THREE.Group(); this.room = opts.room || new Surroundings(lib); this.lib = lib; if (data.count > MAX) console.warn(name, 'has more solids than a gem can trace:', data.count);
    const four = w => Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 0, w)), hollow = opts.kind === 2 && this.shells, veil = VEILS[opts.kind ? 1 : 0];
    this.u = { tNoise: v(acquireNoise()), tSolid: v(data.tex), uTime: shared.uTime, uKind: v(opts.kind === 2 && !hollow ? 5 : opts.kind ?? 5), uSolids: v(Math.min(MAX, data.count)), uShells: v(this.shells), uSq: v(four(1)), uSt: v(four(0)), uColor: v(V3(color)), uHot: v(V3(look.hot)), uSigma: v(V3(look.sigma)), uIor: v(new THREE.Vector2(...look.ior)), uCore: v(new THREE.Vector4(...look.core)), uCoreAt: v(V3(look.at || [0, 0, 0])),
      uGlow: v(1), uPhase: v(0), uBeat: v(9), uBody: v(V3(look.body)), uVeil: v([0, 1, 2].map(i => { const q = new THREE.Vector4(...veil.slice(i * 4, i * 4 + 4)), l = Math.hypot(q.x, q.y, q.z); q.x /= l; q.y /= l; q.z /= l; return q; })), uFrost: v(look.frost), uFade: v(1), uSurface: v(look.surface), uGhost: v(new THREE.Vector4(0, 0, 0, 0)), uSteps: v(look.steps), uMarch: v(6), tCells: shared.tCells, ...this.room.u, ...screenUniforms(shared) };
    this.steps = look.steps; const mk = (name, vert, frag, defines, o = {}, u = {}) => { const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, defines, ...o }); m.uniforms = { ...this.u, ...u }; m.name = name; return m; };
    const add = (mat, layer, order = 0, geo = data.geo) => { const m = new THREE.Mesh(geo, mat); m.layers.set(layer); m.renderOrder = order; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; this.group.add(m); return m; }, order = opts.order ?? 10; this.mats = [];
    this.mats.push(this.mat = mk('gem', VERT, FRAG, {}, overlay({}))); this.mesh = add(this.mat, LAYER.GLASS, order);
    if (opts.depth !== false) { this.mats.push(this.matD = mk('gem depth', VERT, DEPTH_FRAG, { DEPTH: 1 }, { colorWrite: false })); this.depth = add(this.matD, LAYER.WORLD, 9000); }
    if (opts.mirror !== false) { this.mats.push(this.matM = mk('gem mirror', VERT, FRAG, { MIRROR: 1 }, {}, { uSteps: v(3), uMarch: v(2) })); this.mirror = add(this.matM, LAYER.MIRROR); }
    if (hollow) { this.quad = new THREE.PlaneGeometry(2, 2); this.quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), .15); this.mats.push(this.matF = mk('gem flame', FLAME_VERT, FLAME_FRAG, {}, overlay({}))); this.flame = add(this.matF, LAYER.GLASS, order + 1, this.quad); }
    this.ghosts = []; for (let i = 0; i < (opts.ghosts || 0); i++) { const g = v(new THREE.Vector4()), m = mk('gem', VERT, FRAG, {}, overlay({}), { uGhost: g, uSteps: v(3), uMarch: v(3), uSigma: v(this.u.uSigma.value.clone()), uColor: v(V3(color)), uHot: v(V3(look.hot)) }); this.mats.push(m); this.ghosts.push({ mat: m, mesh: add(m, LAYER.GLASS, order + 2 + i), offset: g.value }); }
  }
  /** World matrix of the gem (uniform scale). Set directly, so it does not matter who updates the scene graph or when. */
  place(matrix) { for (const m of this.group.children) m.matrixWorld.copy(matrix); }
  /** Far away nobody can count bounces. d = metres to the camera. */
  detail(d) { this.u.uSteps.value = d < 2.5 ? this.steps : d < 7 ? 4 : 3; this.u.uMarch.value = d < 2.5 ? 6 : d < 7 ? 4 : 2; }
  set visible(x) { this.group.visible = x; } get visible() { return this.group.visible; }
  dispose() { for (const m of this.mats) m.dispose(); this.quad?.dispose(); this.data.release(); releaseNoise(); this.group.removeFromParent(); }
}
