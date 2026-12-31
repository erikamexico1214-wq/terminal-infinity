// The body of the Machine. Everything opaque is one mesh with a number per vertex that says which part it belongs to, so the
// whole thing, falling mugs and drifting enamel included, is one draw call (and one more in the floor mirror). The light of its
// lamps comes path traced with the model; a formula only decides which lamp a share of it belongs to, so that every shelf can go
// out on its own. The pane is rebuilt from the shards it will break into: whole, cracked and flying are the same geometry.
import * as THREE from 'three';
import { LIGHTING_GLSL } from '../render/lighting.glsl.js';
import { rng } from '../core/rng.js';
import { ROOM_VERT, ROOM_FRAG, SCREEN_FRAG, AIR_FRAG, NOISE3_GLSL, clamp, smooth, overlay, pick, screenUniforms } from './fx_common.js';
import { DISPLAY_GLSL } from './fx_display.js';

/** Where things are, in metres, three.js axes, origin on the floor under the middle, front = +z. Taken from pipeline/kit/hero.py. */
export const PLACE = {
  shelf: [1.474, 1.237, 1.000, .763, .526], deadLamp: 2, column: c => -.121 + (c - 2) * .128, coilZ: .292, coilLift: .051, pitch: .084,
  live: [[0, 3], [1, 1], [2, 2], [3, 3], [4, 1]], itemZ: [.244, .252, .246, .252, .174], itemLift: .0012, fallZ: .366, trayY: .2075,
  socketX: .337, socketY: [1.4800, 1.3815, 1.2830, 1.1845, 1.0860], socketZ: .437, display: [.337, 1.6185, .4315], window: [-.455, .213, .478, 1.728], paneZ: .4275, paneT: .006, impact: [-.055, 1.262], flap: [.384, .4215],
};
/** The way every enamel plate would like to leave (x, y, z). */
export const DRIFT = [[-1, 0, .7], [1, 0, .7], [0, -.35, 1], [.35, -.2, 1], [0, 1, .4], [-1, .25, -.1], [-1, -.1, -.1], [1, .25, -.1], [1, -.1, -.1], [0, 1, .45], [0, 1, -.45], [0, .3, -1], [0, 0, -1], [0, -.2, -1], [0, -.4, 1]];

const WHITE = [1, .74, .45];                                         // colour of its tubes on cream walls, if the pack has no light in it
export const STATIC = 0, PLATE = 1, FLAP = 16, COIL = 17, ITEM = 22, PARTS = 27;
/** Things that glow, each with its own dimmer. */
export const GLOW = { NONE: 0, RING: 1, LENS: 6, LETTERS: 7, LAMP: 8, CORNER: 14, GOODS: 15, SCREEN: 16, COUNT: 17 };

// ------------------------------------------------------------------ light of the Machine's own lamps
const lampOf = y => { let c = 0; while (c < 5 && y < PLACE.shelf[c] - .012) c++; return c; };          // 0 the tube on top, 1..5 the strip under shelf A..E
/** Direct light of the strip above a point and of the two upright tubes, by formula. out = [strip, tubes, which strip] */
function lampLight(x, y, z, nx, ny, nz, out) {
  const [x0, x1] = PLACE.window, c = lampOf(y), ly = c ? PLACE.shelf[c - 1] - .031 : 1.672, lz = c ? .284 : .384, ay = c ? -.977 : -.958, az = c ? -.215 : -.287; let own = 0, side = 0;
  for (let i = 0; i < 5; i++) { const dx = x0 + .02 + (x1 - x0 - .04) * (i + .5) / 5 - x, dy = ly - y, dz = lz - z, d2 = dx * dx + dy * dy + dz * dz, l = 1 / Math.sqrt(d2 + 1e-6), s = (dx * nx + dy * ny + dz * nz) * l, e = -(dy * ay + dz * az) * l; if (s > 0 && e > 0) own += s * e / (d2 + .004); }
  for (const sx of [x0 + .014, x1 - .014]) for (let i = -1; i <= 1; i++) { const ty = clamp(y + i * .06, .52, 1.70), dx = sx - x, dy = ty - y, dz = .410 - z, d2 = dx * dx + dy * dy + dz * dz, l = 1 / Math.sqrt(d2 + 1e-6), s = (dx * nx + dy * ny + dz * nz) * l; if (s > 0) side += s / (d2 + .006); }
  out[0] = own * .015 + .11; out[1] = side * .0062 + .05; out[2] = c; return out;
}

// ------------------------------------------------------------------ geometry
/** Connected pieces of a mesh: for each vertex the number of its piece. */
function pieces(mesh) {
  const ids = new Int32Array(mesh.count), seen = new Map(), up = []; const root = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let k = 0; k < mesh.count; k++) { const key = `${Math.round(mesh.p[k * 3] * 2e4)},${Math.round(mesh.p[k * 3 + 1] * 2e4)},${Math.round(mesh.p[k * 3 + 2] * 2e4)}`; let v = seen.get(key); if (v === undefined) { v = up.length; seen.set(key, v); up.push(v); } ids[k] = v; }
  for (let t = 0; t < mesh.i.length; t += 3) { const a = root(ids[mesh.i[t]]), b = root(ids[mesh.i[t + 1]]); up[b] = a; up[root(ids[mesh.i[t + 2]])] = a; } for (let k = 0; k < mesh.count; k++) ids[k] = root(ids[k]); return ids;
}
const boundsOf = m => { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < m.count * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], m.p[i]); hi[i % 3] = Math.max(hi[i % 3], m.p[i]); } return { lo, hi, mid: lo.map((x, k) => (x + hi[k]) / 2) }; };

export function buildBody(lib) {
  const pack = lib.libs?.hero, bright = pack?.meta.machine?.own || 3.5, list = [], id = lib.matId, emit = id.hero_emit, rest = Array.from({ length: PARTS }, () => [0, 0, 0]), have = n => lib.prop(n) || (console.warn('the Machine is missing', n), null), P = PLACE;
  const add = (name, part, at = [0, 0, 0], pivot = null, o = {}) => { const m = have(name); if (!m) return; if (pivot) rest[part] = pivot.map((x, k) => x + at[k]); list.push({ m, l: pack?.arrays[name + '.l']?.data, part, at, pivot: pivot || at.map(x => -x), ...o }); };          // no pivot: modelled in place, or simply moved there
  add('machine_body', STATIC, undefined, null, { body: true }); add('machine_interior', STATIC, undefined, null, { inside: true, lamps: true }); add('machine_header', STATIC, undefined, null, { header: true }); add('machine_display', STATIC, undefined, null, { glow: GLOW.SCREEN });
  P.socketY.forEach((y, k) => { const at = [P.socketX, y, P.socketZ]; add('machine_socket', STATIC, at); add(`machine_ring_${k}`, STATIC, at, null, { glow: GLOW.RING + k }); });
  for (let k = 0; k < 15; k++) { const n = `machine_plate_${String(k).padStart(2, '0')}`, m = lib.prop(n); add(n, PLATE + k, undefined, m && boundsOf(m).mid); }
  add('machine_flap', FLAP, undefined, [0, P.flap[0], P.flap[1]]);
  P.live.forEach(([r, c], k) => { add('machine_coil', COIL + k, [P.column(c), P.shelf[r] + P.coilLift, P.coilZ], [0, 0, 0], { inside: true, copy: k }); const m = lib.prop(`machine_item_${k}`); if (m) { const b = boundsOf(m); add(`machine_item_${k}`, ITEM + k, [P.column(c), P.shelf[r] + P.itemLift, P.itemZ[k]], [0, b.mid[1], 0], { inside: true, goods: true }); } });
  let N = 0, T = 0; for (const s of list) { N += s.m.count; T += s.m.i.length; }
  const pos = new Float32Array(N * 3), nor = new Int8Array(N * 4), uv = new Float32Array(N * 2), info = new Uint8Array(N * 4), bake = new Uint8Array(N * 4), zone = new Uint8Array(N * 4), idx = N > 65535 ? new Uint32Array(T) : new Uint16Array(T), L = [0, 0, 0], [wx0, wx1, wy0, wy1] = P.window; let v = 0, j = 0;
  for (const s of list) {
    const { m, at, pivot } = s, letters = s.header ? pieces(m) : null, span = new Map(); if (letters) for (let i = 0; i < m.count; i++) if (m.m[i] === emit) { const w = span.get(letters[i]) || [9, -9], x = m.p[i * 3]; w[0] = Math.min(w[0], x); w[1] = Math.max(w[1], x); span.set(letters[i], w); }
    const lens = [...span].sort((a, b) => b[1][1] - b[1][0] - a[1][1] + a[1][0])[0]?.[0];                                       // the sheet of glass behind the letters is the widest thing that glows up there
    for (let i = 0; i < m.count; i++, v++) {
      const x = m.p[i * 3] + at[0], y = m.p[i * 3 + 1] + at[1], z = m.p[i * 3 + 2] + at[2], nx = m.n[i * 3] / 127, ny = m.n[i * 3 + 1] / 127, nz = m.n[i * 3 + 2] / 127; pos.set([m.p[i * 3] - pivot[0], m.p[i * 3 + 1] - pivot[1], m.p[i * 3 + 2] - pivot[2]], v * 3); nor.set([m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2]], v * 4); uv.set([m.t[i * 2], m.t[i * 2 + 1]], v * 2);
      let glow = s.glow || 0; if (m.m[i] === emit && !glow) glow = s.header ? (letters[i] === lens ? GLOW.LENS : GLOW.LETTERS) : s.goods ? GLOW.GOODS : 0; const inside = s.inside || (s.body && z > .30 && z < .4445 && x > wx0 - .004 && x < wx1 + .004 && y > wy0 - .004 && y < wy1 + .004);
      if (s.lamps && m.m[i] === emit) { const near = P.shelf.findIndex(h => Math.abs(y - (h - .030)) < .003); glow = y > 1.66 && z > .36 && z < .40 ? GLOW.LAMP : near >= 0 && z > .26 ? GLOW.LAMP + 1 + near : z > .40 ? GLOW.CORNER : GLOW.GOODS; }
      const wall = s.lamps && !glow && ((Math.min(Math.abs(x - wx0), Math.abs(x - wx1)) < .002 && Math.abs(nx) > .9) || (z < -.198 && nz > .9) || (y > wy1 && ny < -.9)); info.set([m.m[i], s.part, glow, m.a ? m.a[i] : 255], v * 4);
      if (inside) lampLight(x, y, z, nx, ny, nz, L); else L.fill(1); const o = ((s.copy || 0) * m.count + i) * 3, sum = L[0] + L[1];
      const least = inside ? .05 + .07 * smooth(-.25, .30, z) : 0;                                   // probes that ended up inside a neighbour came out black; nothing in there really is
      for (let k = 0; k < 3; k++) bake[v * 4 + k] = Math.max(s.l ? s.l[o + k] : inside ? 255 * Math.cbrt(sum * WHITE[k] / bright) : 0, 255 * Math.cbrt(least * WHITE[k] / bright)); bake[v * 4 + 3] = inside ? 255 * L[0] / sum : 255; zone.set([inside ? L[2] : 6, wall ? 2 : inside ? 1 : 0], v * 4);
    }
    for (const q of m.i) idx[j++] = q + v - m.count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('info', new THREE.BufferAttribute(info, 4)); g.setAttribute('bake', new THREE.BufferAttribute(bake, 4, true)); g.setAttribute('zone', new THREE.BufferAttribute(zone, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.6); return { geometry: g, rest, bright, triangles: T / 3 };
}

const hull = pts => { pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = list => { const h = []; for (const p of list) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 1e-9) h.pop(); h.push(p); } h.pop(); return h; }; return [...half(pts), ...half(pts.slice().reverse())]; };
/** The pane as the pieces it will break into. Every face is a fan around its middle and carries the distance to its edge, so cracks can be drawn exactly on it. */
export function buildPane(lib) {
  const m = lib.prop('machine_shards') || lib.prop('machine_glass'); if (!m) return null; const r = rng(5150), pos = [], nor = [], at = [], seed = [], edge = [], [ix, iy] = PLACE.impact, nt = m.i.length / 3; let front = -9; for (let i = 0; i < m.count; i++) front = Math.max(front, m.p[i * 3 + 2]);
  // neighbours share their corners, so shards are what is left of the front face when it is cut wherever a side face starts
  const key = i => m.p[i * 3 + 2] > front - .0012 ? Math.round(m.p[i * 3] * 2e4) + ',' + Math.round(m.p[i * 3 + 1] * 2e4) : null, cuts = new Set(), face = [], owner = new Map(), up = []; const root = x => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; }, pair = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  for (let t = 0; t < nt; t++) { const v = [0, 1, 2].map(k => m.i[t * 3 + k]), k = v.map(key), flat = Math.abs(m.n[v[0] * 3 + 2]) > 90; if (flat) { if (k.every(Boolean)) { up[face.length] = face.length; face.push({ v, k }); } } else for (let e = 0; e < 3; e++) if (k[e] && k[(e + 1) % 3]) cuts.add(pair(k[e], k[(e + 1) % 3])); }
  face.forEach(({ k }, f) => { for (let e = 0; e < 3; e++) { const p = pair(k[e], k[(e + 1) % 3]); if (cuts.has(p)) continue; if (owner.has(p)) up[root(f)] = root(owner.get(p)); else owner.set(p, f); } });
  const sets = new Map(); face.forEach(({ v }, f) => { const s = root(f); if (!sets.has(s)) sets.set(s, []); for (const i of v) sets.get(s).push([m.p[i * 3], m.p[i * 3 + 1]]); });
  let count = 0; for (const pts of sets.values()) {
    const H = hull(pts); if (H.length < 3) continue; let A = 0, cx = 0, cy = 0; H.forEach((p, i) => { const q = H[(i + 1) % H.length], w = p[0] * q[1] - q[0] * p[1]; A += w; cx += (p[0] + q[0]) * w; cy += (p[1] + q[1]) * w; }); cx /= 3 * A; cy /= 3 * A; const s = [r(), r(), r(), r()], size = Math.sqrt(Math.abs(A) / 2), t = PLACE.paneT; count++;
    const put = (x, y, z, n, e, kind) => { pos.push(x - cx, y - cy, z); nor.push(...n); at.push(cx, cy, Math.hypot(cx - ix, cy - iy), size); seed.push(...s); edge.push(e, kind); };
    H.forEach((p, i) => { const q = H[(i + 1) % H.length], ex = q[0] - p[0], ey = q[1] - p[1], l = Math.hypot(ex, ey) || 1, d = Math.abs((cx - p[0]) * ey - (cy - p[1]) * ex) / l, n = [ey / l, -ex / l, 0];
      put(cx, cy, 0, [0, 0, 1], d, 0); put(...p, 0, [0, 0, 1], 0, 0); put(...q, 0, [0, 0, 1], 0, 0); put(cx, cy, -t, [0, 0, -1], d, 1); put(...q, -t, [0, 0, -1], 0, 1); put(...p, -t, [0, 0, -1], 0, 1);
      for (const [a, z] of [[p, 0], [p, -t], [q, -t], [p, 0], [q, -t], [q, 0]]) put(...a, z, n, 0, 2); });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('at', new THREE.BufferAttribute(new Float32Array(at), 4)); g.setAttribute('seed', new THREE.BufferAttribute(new Float32Array(seed), 4)); g.setAttribute('edge', new THREE.BufferAttribute(new Float32Array(edge), 2));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, .6), 1.9); return { geometry: g, count, triangles: pos.length / 9 };
}

// ------------------------------------------------------------------ enamel, steel, walnut, mugs
const BODY_VERT = /* glsl */`
in vec4 info; in vec4 bake; in vec4 zone; uniform vec4 uPartQ[${PARTS}]; uniform vec4 uPartP[${PARTS}]; uniform float uGlow[${GLOW.COUNT}]; uniform float uLamp[7]; uniform float uCorner; uniform float uBright;
out vec3 vPos; out vec3 vRel; out vec3 vLocal; out vec3 vNrm; out vec3 vObjN; out vec2 vUv; out float vAo; out vec4 vLit; flat out ivec4 vKind; flat out float vGlow;
${ROOM_VERT}
vec3 qrot(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  int part = int(info.y + .5), g = int(info.z + .5); vec3 p = qrot(uPartQ[part], position) + uPartP[part].xyz, n = qrot(uPartQ[part], normal); vec4 w = modelMatrix * vec4(p, 1.);
  vLocal = p; vPos = w.xyz; vRel = w.xyz - uCellPos; vObjN = n; vNrm = mat3(modelMatrix) * n; vUv = uv; vAo = info.w / 255.; vKind = ivec4(int(info.x + .5), part, g, int(zone.y + .5)); vGlow = uGlow[g]; room();
  float lamp = uLamp[int(zone.x + .5)]; vLit = vec4(bake.rgb * bake.rgb * bake.rgb * uBright * mix(uCorner, lamp, bake.a), mix(uCorner, lamp, bake.a));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;
const BODY_FRAG = /* glsl */`
precision highp float; precision highp int; precision highp sampler2DArray;
in vec3 vPos; in vec3 vRel; in vec3 vLocal; in vec3 vNrm; in vec3 vObjN; in vec2 vUv; in float vAo; in vec4 vLit; uniform float uLamp[7]; uniform float uCorner; flat in ivec4 vKind; flat in float vGlow; layout(location = 0) out vec4 outColor;
uniform mat4 modelMatrix; uniform sampler2D tMat; uniform sampler2DArray tLA; uniform sampler2DArray tLN; uniform sampler2DArray tSA; uniform sampler2DArray tSN;
uniform vec3 uAmbLo[6]; uniform vec3 uAmbHi[6]; uniform vec3 uWarm; uniform vec3 uRing[5]; uniform vec4 uClimb; uniform vec3 uClimbCol; uniform float uScreen; uniform float uHead; uniform float uPure; uniform vec3 uSelf; uniform float uTime;
${LIGHTING_GLSL}${ROOM_FRAG}${DISPLAY_GLSL}
vec4 row(int r) { return texelFetch(tMat, ivec2(vKind.x, r), 0); }
vec3 cubeLight(vec3 a[6], vec3 n) { vec3 n2 = n * n; return n2.x * (n.x >= 0. ? a[0] : a[1]) + n2.y * (n.y >= 0. ? a[2] : a[3]) + n2.z * (n.z >= 0. ? a[4] : a[5]); }
/** The moving lights of the hall, except the one that stands for this very machine. */
void movingLights(vec3 n, vec3 v, float rough, vec3 f0, out vec3 diff, out vec3 spec) {
  diff = spec = vec3(0.); float a = max(.02, rough * rough), a2 = a * a, nv = max(dot(n, v), 1e-3);
  for (int i = 0; i < NUM_PT; i++) {
    vec3 d = uPt[i].xyz - vPos, s = uPt[i].xyz - uSelf; float r2 = dot(d, d), x = r2 * uPt[i].w * uPt[i].w, win = max(0., 1. - x * x); if (uPt[i].w <= 0. || win <= 0. || dot(s, s) < .0004) continue;
    vec3 l = d * inversesqrt(r2 + 1e-4), h = normalize(l + v), c = uPtCol[i] * win * win / (r2 + .06); float nl = max(dot(n, l), 0.), nh = max(dot(n, h), 0.), q = nh * nh * (a2 - 1.) + 1.; diff += c * nl; spec += c * 3.14159 * (f0 + (1. - f0) * pow(1. - max(dot(h, v), 0.), 5.)) * (a2 / (3.14159 * q * q) * .25 / mix(nl * nv, 1., .5 * a + .02) * nl);
  }
}
/** The cream walls behind the goods are too large and too plain for light at their corners: here it is worked out for every pixel. x = strip above, y = the two upright tubes */
const float SHELF[6] = float[6](9., ${PLACE.shelf.map(y => y.toFixed(4)).join(', ')});
vec2 lining(vec3 p, vec3 n, out int lamp) {
  lamp = 0; for (int i = 1; i < 6; i++) if (p.y < SHELF[i] - .012) lamp = i; vec3 q = lamp == 0 ? vec3(0., 1.672, .384) : vec3(0., SHELF[lamp] - .031, .284); vec2 aim = lamp == 0 ? vec2(-.958, -.287) : vec2(-.977, -.215); float a = 0., b = 0.;
  for (int i = 0; i < 6; i++) { vec3 d = vec3(${(PLACE.window[0] + .02).toFixed(3)} + .628 * (float(i) + .5) / 6., q.yz) - p; float d2 = dot(d, d), l = inversesqrt(d2 + 1e-6); a += max(dot(d, n) * l, 0.) * max(-dot(d.yz, aim) * l, 0.) / (d2 + .004); }
  for (int s = 0; s < 2; s++) for (int i = -2; i <= 2; i++) { vec3 d = vec3(s == 0 ? ${(PLACE.window[0] + .014).toFixed(3)} : ${(PLACE.window[1] - .014).toFixed(3)}, clamp(p.y + float(i) * .07, .52, 1.70), .41) - p; float d2 = dot(d, d); b += max(dot(d, n), 0.) * inversesqrt(d2 + 1e-6) / (d2 + .006); }
  float under = lamp == 5 ? .6 : 1.; return vec2(a * .0105, b * .0024) * smoothstep(.0, .05, min(abs(p.y - SHELF[max(lamp, 1)]), 1.) + .03) * under;
}
void main() {
  vec4 m0 = row(0), m1 = row(1), m2 = row(2); vec3 toCam = cameraPosition - vPos; float dist = length(toCam); vec3 V = toCam / dist, Ng = normalize(vNrm); bool inside = vKind.w > 0; if (!gl_FrontFacing) Ng = -Ng;
#ifndef MIRROR
  if (vKind.z == ${GLOW.SCREEN}) {                                   // the dot matrix, behind a pane of its own
    float F = .04 + .96 * pow(1. - max(dot(Ng, V), 0.), 5.); outColor = vec4(dots(vUv) * uScreen + lamps(roomAt(vRel, reflect(-V, Ng), .5)) * F, dist); return;
  }
#endif
  vec2 uv = m1.w > 0. ? vUv * m1.w : vUv, dx = dFdx(uv), dy = dFdy(uv), fl = vec2(1., -1.); vec3 q = vec3(uv * fl, m2.x), alb, nr;
  if (m2.y > .5) { alb = textureGrad(tLA, q, dx * fl, dy * fl).rgb; nr = textureGrad(tLN, q, dx * fl, dy * fl).rgb; } else { alb = textureGrad(tSA, q, dx * fl, dy * fl).rgb; nr = textureGrad(tSN, q, dx * fl, dy * fl).rgb; }
  alb *= m0.rgb; float metal = m0.a, rough = clamp(nr.b * m1.x + m1.y, .04, 1.); vec3 N = Ng;
#ifndef MIRROR
  float nk = m1.z * clamp(1.6 - dist * .07, 0., 1.); if (nk > .01) {
    vec3 px = dFdx(vRel), py = dFdy(vRel), t = px * dy.y - py * dx.y, b = -px * dy.x + py * dx.x; float det = sign(dx.x * dy.y - dx.y * dy.x); t = t * det - Ng * dot(Ng, t * det); b = b * det - Ng * dot(Ng, b * det); float l = max(dot(t, t), dot(b, b));
    if (l > 1e-16) { vec2 n2 = (nr.rg * 2. - 1.) * nk * inversesqrt(l); N = normalize(Ng + t * n2.x + b * n2.y); }
  }
#endif
  // ---- light: the hall outside, its own lamps inside
  vec3 light = mix(cubeLight(uAmbLo, N), cubeLight(uAmbHi, N), clamp(vLocal.y * .5, 0., 1.)) * vAo * (inside ? .22 : 1.), pd, ps, own = vLit.rgb, F0 = mix(vec3(.04), alb, metal); if (vKind.w == 2) { int l; vec3 n = normalize(vObjN) * (gl_FrontFacing ? 1. : -1.); vec2 a = lining(vLocal, n, l); own = vec3(1., .74, .46) * (a.x * uLamp[l] + a.y * uCorner + .085 * max(uLamp[l], uCorner) * (.6 + .4 * smoothstep(-.2, .3, vLocal.z))); }
  movingLights(N, V, rough, F0, pd, ps); light += pd * mix(.35, 1., vAo) + own;
  if (!inside) {
    vec3 c = vec3(0., 1.15, 0.) - vLocal; float d2 = dot(c, c); light += uWarm * uPure * max(dot(normalize(vObjN) * (gl_FrontFacing ? 1. : -1.), c) * inversesqrt(d2), 0.) * 1.6 / (d2 + .25);      // loose enamel, lit from what it used to cover
    if (vKind.y == ${STATIC} && vLocal.z > .40 && vLocal.x > .222 && vLocal.y > .98 && vLocal.y < 1.73) {                              // the walnut panel under its small lights
      vec2 g = vLocal.xy - vec2(${PLACE.display[0]}, ${PLACE.display[1]}), e = max(abs(g) - vec2(.084, .040), 0.); light += vec3(1., .36, .08) * uScreen * .42 * exp(-length(e) * 34.) + vec3(1., .80, .55) * uHead * .62 / (1. + pow(max(1.80 - vLocal.y, 0.) * 5.2, 2.));
      for (int i = 0; i < 5; i++) { float r = length(vLocal.xy - vec2(${PLACE.socketX}, 1.48 - .0985 * float(i))); light += uRing[i] * (exp(-max(r - .031, 0.) * 48.) * 2.6 + .16 / (1. + r * r * 200.)); }
      vec2 h = (vLocal.xy - vec2(${PLACE.socketX}, uClimb.x)) / vec2(.10, uClimb.z); light += uClimbCol * uClimb.y * exp(-dot(h, h));
    }
  }
  vec3 emission = vec3(0.); if (vGlow > 0.) emission = row(3).rgb * alb * vGlow;
  vec3 diffuse = alb * light * (1. - metal), color; float edge = .3;
#ifdef MIRROR
  if (vKind.z == ${GLOW.SCREEN}) { color = vec3(1., .37, .075) * textureLod(tDots, vec2(vUv.x, 1. - vUv.y), 1.).r * 2.4 * uScreen; } else color = diffuse + F0 * light * metal + emission;
#else
  float nv = max(dot(N, V), .001); vec3 R = reflect(-V, N), Fr = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - nv, 5.); vec2 ab = vec2(1. - rough * .55, .04 * (1. - rough)); float so = clamp(pow(nv + vAo, exp2(-16. * rough - 1.)) - 1. + vAo, 0., 1.);
  // inside the cabinet there is nothing to mirror but the lamps at the front and the cream walls
  vec3 env = inside ? own * .5 + uWarm * vLit.w * (.34 + .34 * smoothstep(-.3, .9, R.z) + 2.4 * smoothstep(.80, .97, abs(R.x) * .55 + R.z * .8) + .9 * smoothstep(.75, .98, R.y)) * mix(.45, 1., vAo) + uWarm * uPure * 2.6 : lamps(roomAt(vRel, R, sqrt(rough) * uEnvMips));
  vec3 spec = env * (Fr * ab.x + ab.y * .6) * so + ps * mix(.4, 1., vAo); if (m2.z > .5) { diffuse = alb * light * .22 + alb * env * .10; spec *= 1.6; }                      // glass cups: dark, and all reflection
  color = diffuse * (1. - Fr * (1. - metal)) + spec + emission;
  edge = pow(1. - nv, 2.);
#endif
  if (inside && uPure > 0.) {                                          // behind the glass everything turns to light; the goods stay a little darker, like things seen through a curtain
    vec3 pure = vec3(1., .82, .57) * uPure * (2.6 + 3.4 * (1. - smoothstep(.1, 1.25, length((vLocal.xy - vec2(-.121, 1.103)) / vec2(.34, .64))))); color = mix(color, pure * (vKind.w == 2 ? 1. : .42 + .4 * edge), (1. - exp(-uPure * 1.9)) * (vKind.w == 2 ? 1. : .90));
  }
  if (any(isnan(color)) || any(isinf(color))) color = vec3(0.); outColor = vec4(clamp(color, vec3(0.), vec3(60.)), dist);
}`;

// ------------------------------------------------------------------ the pane
const PANE_VERT = /* glsl */`
in vec4 at; in vec4 seed; in vec2 edge; uniform float uCrack; uniform float uBurst; uniform float uTime;
out vec3 vPos; out vec3 vRel; out vec3 vNrm; out vec3 vLocal; out vec3 vRest; out float vEdge; out float vOrder; flat out float vLoose; flat out int vSide;
${ROOM_VERT}
mat3 turn(vec3 a, float t) { float c = cos(t), s = sin(t), o = 1. - c; return mat3(c + a.x * a.x * o, a.y * a.x * o + a.z * s, a.z * a.x * o - a.y * s, a.x * a.y * o - a.z * s, c + a.y * a.y * o, a.z * a.y * o + a.x * s, a.x * a.z * o + a.y * s, a.y * a.z * o - a.x * s, c + a.z * a.z * o); }
void main() {
  vec3 I = vec3(${PLACE.impact.join(', ')}, 0.), rest = vec3(at.xy, ${PLACE.paneZ}); vec2 p2 = at.xy + position.xy - I.xy; float an = atan(p2.y, p2.x), k = step(at.z, uCrack), b = max(uBurst, 0.); vSide = int(edge.y + .5); vRest = vec3(at.xy + position.xy, position.z);
  vOrder = length(p2) * (1. + .16 * sin(an * 5. + 1.) + .10 * sin(an * 11.)); vEdge = edge.x; vLoose = uBurst >= 0. ? 1. : 0.;
  vec3 ax = normalize(vec3(seed.xy - .5, (seed.z - .5) * .5) + 1e-4); mat3 R = turn(ax, uBurst < 0. ? k * (.004 + .010 * seed.w) : (.7 + 3.2 * seed.w) * (1. - exp(-b * 1.5)) + b * (.05 + .10 * seed.x) * (seed.y > .5 ? 1. : -1.));
  vec3 c = rest; if (uBurst >= 0.) {                                 // thrown out hard, stopped by the air as if by honey, and then nobody tells them to fall
    vec2 off = at.xy - I.xy; vec3 d = vec3(off * (vec2(.75, .28) + vec2(1.5, .55) * seed.x) + (seed.xy - .5) * vec2(.50, .30), .12 + 1.10 * seed.w * seed.w + .26 * seed.z); c += d * (1. - exp(-b * 2.3)) * mix(1.2, .8, clamp(at.w * 11., 0., 1.));
    c += vec3(sin(uTime * .19 + seed.x * 30.), sin(uTime * .23 + seed.y * 30.) + .02 * min(b, 9.), sin(uTime * .17 + seed.z * 30.)) * .014 * smoothstep(.5, 4., b); c.y = mix(c.y, min(c.y, 1.60 - .22 * seed.x), smoothstep(0., .5, b)); }                    // never in front of the word on the header
  else c.z += k * (seed.z - .5) * .0009;
  vec3 p = c + R * position; vec4 w = modelMatrix * vec4(p, 1.); vLocal = p; vPos = w.xyz; vRel = w.xyz - uCellPos; vNrm = mat3(modelMatrix) * (R * normal); room(); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  if (uBurst < 0. && vSide > 0) gl_Position = vec4(2., 2., 2., 1.);                                                       // while it is whole only its front is worth drawing
}`;
const PANE_FRAG = /* glsl */`
precision highp float; precision highp int;
in vec3 vPos; in vec3 vRel; in vec3 vNrm; in vec3 vLocal; in vec3 vRest; in float vEdge; in float vOrder; flat in float vLoose; flat in int vSide; layout(location = 0) out vec4 outColor;
uniform mat4 modelMatrix; uniform sampler2D tWear; uniform vec3 uWarm; uniform float uInner; uniform float uLeak; uniform float uCrack; uniform float uTime;
${NOISE3_GLSL}${ROOM_FRAG}${SCREEN_FRAG}${AIR_FRAG}
void main() {
  if (clearance() < -.0008) discard;
  vec3 toCam = cameraPosition - vPos; float dist = length(toCam); vec3 V = toCam / dist, N = normalize(vNrm); if (dot(N, V) < 0.) N = -N; float nv = max(dot(N, V), .001); vec3 R = reflect(-V, N); mat3 M = mat3(modelMatrix); vec3 lR = R * M;
  // what the glass mirrors: the hall, and once it floats free also the glowing window it came from
  vec3 inner = uWarm * uInner; float rect = 0.; if (vLoose > .5 && lR.z < -.05) { float t = (vLocal.z - .42) / -lR.z; vec2 h = (vLocal.xy + lR.xy * t - vec2(-.121, 1.103)) / vec2(.33, .62); h = smoothstep(vec2(1.08), vec2(.92), abs(h)); rect = h.x * h.y; }
  vec3 refl = mix(lamps(roomAt(vRel, R, .2)), inner, rect * step(0., vLocal.z - .42)); float F = .075 + .90 * pow(1. - nv, 5.);
  if (vSide == 2) {                                                  // broken edge: bottle green, full of the light that got lost in the pane
    float s = n3(vRest * 9.).r, lit = pow(max(dot(N * M, normalize(vec3(-.121, 1.10, .05) - vLocal)), 0.), 2.); vec3 thr = scene(gl_FragCoord.xy / uSceneSize + N.xy * .012) * vec3(.42, .80, .62);
    outColor = vec4((thr + inner * vec3(.55, .95, .72) * (vLoose > .5 ? .008 + .34 * lit * s * s : .05 + .28 * s * s) + refl * F * (vLoose > .5 ? .8 : 1.5)) * airTo(dist), 0.); return;
  }
  // forty years of foreheads: prints at eye and hand height, a wiped arc, dust along the bottom
  vec2 g = vRest.xy; vec3 w1 = texture(tWear, g * .62 + .13).rgb, w2 = texture(tWear, g * 1.7 + .4).rgb; float hand = exp(-pow((g.y - 1.18) * 3.4, 2.)) + .6 * exp(-pow((g.y - 1.52) * 7., 2.)), arc = smoothstep(.02, .0, abs(length(g - vec2(-.30, .86)) - .34)) * .25 + smoothstep(.016, .0, abs(length(g - vec2(-.27, .84)) - .39)) * .18;
  float smudge = w1.b * (.12 + .75 * hand) + w2.b * .10 + arc * w2.r + .16 * smoothstep(.56, .484, g.y) * w2.g; vec3 amb = envDir(toLocal(N), uEnvMips) + inner * (vLoose > .5 ? .10 : .035); vec3 add = refl * F + amb * smudge * .11; float T = (1. - F) * (1. - .16 * smudge) * .97;
  // cracks run along the edges of the pieces, from the blow outwards
  float seen = smoothstep(uCrack, uCrack - .05, vOrder) * step(.001, uCrack), px = length(vec2(dFdx(vEdge), dFdy(vEdge))), wd = .00055 + .0009 * n3(vec3(g * 6., 0.)).g, line = seen * smoothstep(wd + px, wd * .3, vEdge) * min(1., .35 + wd / max(px, 1e-5) * 1.6);
  if (line > .001) { float s = n3(vec3(g * 5., uTime * .02)).r, c = pow(n3(vec3(g * 13., .4)).b, 3.); add += line * (inner * (.10 + 1.3 * s * s * uLeak) + amb * (.35 + 2.6 * c)); T *= 1. - .62 * line; }
  if (vLoose > .5) {                                                 // all that dirt stands in the light of the window now, and shows how large the pieces are
    vec3 W = vLocal - vec3(-.121, 1.10, .42); float r2 = dot(W, W), E = .82 * abs(dot(N * M, W)) * max(W.z, .15 * abs(W.z)) / (r2 * (3.14 * r2 + .82) + 1e-4); add += inner * E * (.040 + .62 * smudge + .22 * w2.g * w2.g);
    vec2 uv = gl_FragCoord.xy / uSceneSize; add = add * 1.5 + scene(uv + (N * mat3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x, viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y, 0., 0., 0.)).xy * .012 / max(dist * .5, .4)) * T * vec3(.50, .56, .53); T *= .42; }                         // no pane is perfectly flat: what is behind a piece sits a little off
  outColor = vec4(min(add, vec3(40.)) * airTo(dist), T);
}`;

// Tempered glass also turns to crumbs. They hang between the pieces and catch the light now and then.
const CRUMBS = 320, CRUMB_VERT = /* glsl */`
in vec2 at; in vec4 seed; out vec2 vQ; out float vI; uniform float uBurst; uniform float uTime; uniform float uInner; uniform float uCalm; uniform vec2 uSceneSize;
void main() {
  float b = max(uBurst, 0.), far = 1. - exp(-b * mix(1.7, 3.4, seed.w)), a = fract(seed.x * 7.3 + seed.w * 3.1); vec3 p = vec3(mix(${PLACE.window[0]}, ${PLACE.window[2]}, seed.x), mix(${PLACE.window[1]}, ${PLACE.window[3]}, seed.y), ${PLACE.paneZ}); vec2 off = p.xy - vec2(${PLACE.impact.join(', ')});
  p += vec3(off * (.6 + 1.9 * seed.z) + (vec2(a, seed.z) - .5) * .6, .10 + 2.0 * seed.w * seed.w * (.4 + a)) * far; p += .02 * sin(uTime * vec3(.21, .17, .13) + seed.xyz * 40.) * smoothstep(.5, 4., b); p.y = max(p.y, .02);
  vec4 c = projectionMatrix * modelViewMatrix * vec4(p, 1.); vec2 px = .5 * uSceneSize; float real = (.0008 + .0016 * a * a) * projectionMatrix[1][1] * px.y / max(c.w, .05), r = max(real, .85); c.xy += at * r / px * c.w; gl_Position = uBurst < 0. ? vec4(2., 2., 2., 1.) : c; vQ = at;
  float turn = uTime * (.25 + 1.6 * a) * mix(1., .3, uCalm) + 9. * far * (seed.z - .5) + seed.y * 60.; vec3 W = p - vec3(-.121, 1.10, .42); vI = uInner * (.05 + 1.5 * pow(abs(sin(turn)), 42.)) / (.35 + dot(W, W)) * min(real * real / (r * r), 1.5) * smoothstep(.10, .4, c.w);
}`, CRUMB_FRAG = /* glsl */`
precision highp float; precision highp int; in vec2 vQ; in float vI; layout(location = 0) out vec4 outColor; uniform vec3 uWarm; ${SCREEN_FRAG}
void main() { if (dot(vQ, vQ) > 1. || clearance() < 0.) discard; outColor = vec4(uWarm * vI, 1.); }`;
export function crumbs(shared, own) {
  const g = new THREE.InstancedBufferGeometry(), r = rng(86), seeds = Float32Array.from({ length: CRUMBS * 4 }, () => r()), m = overlay(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: CRUMB_VERT, fragmentShader: CRUMB_FRAG })); m.name = 'machine crumbs'; m.uniforms = { ...pick(shared, 'uTime'), ...screenUniforms(shared), ...own };
  g.setAttribute('at', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = CRUMBS; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 1), 3.2); return { geometry: g, material: m };
}

export function bodyMaterials(shared, room, own) {
  const mk = (defines, extra = {}) => { const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BODY_VERT, fragmentShader: BODY_FRAG, defines, side: THREE.DoubleSide, ...extra }); m.uniforms = { ...pick(shared, 'tMat', 'tLA', 'tLN', 'tSA', 'tSN', 'tCells', 'uTime', 'uPt', 'uPtCol', 'uAmb'), ...room.u, ...own }; m.name = 'machine'; return m; }; return { world: mk({}), mirror: mk({ MIRROR: 1 }) };
}
export function paneMaterial(shared, room, own, noise) {
  const m = overlay(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: PANE_VERT, fragmentShader: PANE_FRAG, side: THREE.DoubleSide })); m.uniforms = { ...pick(shared, 'tWear', 'tCells', 'uTime'), ...screenUniforms(shared), ...room.u, tNoise: { value: noise }, ...own }; m.name = 'machine pane'; return m;
}
