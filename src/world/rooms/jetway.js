// The jet bridge behind Gate ∞, and the line that everybody has walked towards it.
//
// While the crystal hangs out there, things forget which way is down: the rain falls upwards past the open end, puddles give
// their drops back, and a safety strap that nobody fastened reaches for the light. Taking the crystal puts everything right again,
// which is worse. Behind anybody who walks out, the lamps go off one by one; whoever turns round finds them coming back on.
//
// Axes are the module's own: x along the tunnel (-12 door, 11 sill), y up, z across. The lounge is the 24 m before x = -12.
import * as THREE from 'three';
import { CELL } from '../../render/surface.js';
import { LAYER } from '../../render/pipeline.js';
import { DynamicProp } from '../dynamic.js';
import { AIR_FRAG, SCREEN_FRAG, clamp, damp, lerp, overlay, pick, screenUniforms, smooth } from '../../game/fx_common.js';
import { rng } from '../../core/rng.js';

const DOOR = -12, SILL = 11, MAX = 8;                               // MAX: lamps the shader has room for
const GREEN = [.15, 1, .45];                                        // what the crystal looks like if the world has not said so
const v = value => ({ value });

// ------------------------------------------------------------------ lamps
// The bake holds the light of all lamps together. Every lamp gets a state, and each vertex sees the average of the states nearby,
// weighted the way light falls off in a tunnel; a lens sees only its own. That costs nothing per pixel and no second light map.
const LAMPS = lens => /* glsl */`
uniform vec2 uLamp[${MAX}];                                                             // x along the tunnel, brightness; x > 90: no lamp
float lampAt(float x, int m) {
  float s = 0., w = 1e-6, near = 1., best = 99.;
  for (int i = 0; i < ${MAX}; i++) { float d = abs(x - uLamp[i].x), k = pow(1.5 + d * d, -1.5); if (uLamp[i].x > 90.) break; s += k * uLamp[i].y; w += k; if (d < best) { best = d; near = uLamp[i].y; } }
  return m == ${lens} ? near : s / w;
}
void main() {`;
/** Teach the module's own materials about single lamps. If the shared shader ever changes shape, the lamps simply all stay on. */
function patchLamps(def, uLamp, lens) {
  let ok = 0; for (const m of [def.matShell, def.matFloor, def.matProps, def.matShellM, def.matPropsM]) {
    if (!m || m.uniforms.uLamp) continue; const set = 'vOwn = cellTexel(c, 0); vSpillL = cellTexel(c - dx, 0).rgb;', V = m.vertexShader, F = m.fragmentShader;
    if (!V.includes(set) || !V.includes('flat out vec4 vOwn') || !F.includes('flat in vec4 vOwn')) continue;
    m.vertexShader = V.replace('flat out vec4 vOwn', 'out vec4 vOwn').replace(set, set + ' vOwn.rgb *= lampAt(position.x, vMat);').replace('void main() {', LAMPS(lens)); m.fragmentShader = F.replace('flat in vec4 vOwn', 'in vec4 vOwn');
    m.uniforms.uLamp = uLamp; m.needsUpdate = true; ok++;
  }
  // the tunnel's own underside must not stand between the floor and its reflection
  for (const m of [def.matShellM, def.matPropsM]) if (m && !m.fragmentShader.includes('discard')) { m.fragmentShader = m.fragmentShader.replace('void main() {', 'void main() {\n  if (vPos.y < -.02) discard;'); m.needsUpdate = true; }
  return ok > 0;
}
/** Brightness of a lamp, seconds after it was switched. A tube glows, thinks about it, and catches. */
const strike = (s, h) => { const a = .05 + .05 * h, b = a + .14 + .12 * (h * 7 % 1), c = b + .07 + .22 * (h * 13 % 1); return s < a ? .42 * s / a : s < b ? .42 * Math.exp((a - s) / .05) + .05 : s < c ? .30 : .74 + .26 * (1 - Math.exp((c - s) / .8)); };
const fade = s => .88 * Math.exp(-s / .022) + .12 * Math.exp(-s / .30);

// ------------------------------------------------------------------ rain
const RAIN_VERT = /* glsl */`
in vec4 seed; in vec2 kind;
uniform float uFall; uniform float uDir; uniform vec3 uGem; uniform vec3 uGemCol; uniform vec2 uSceneSize; uniform vec3 uTunnel; uniform float uNear; uniform vec3 uEye; uniform vec4 uDrip;
out vec2 vQ; flat out vec3 vCol; out vec3 vView;
void main() {
  float speed = (2.1 + 1.9 * seed.w) * mix(1., 1.35, step(.5, kind.x)), H = 11.6, l, len, a = 1.; vec3 p;
  if (kind.x < 1.5) {                                                                // out in the open: a tight column round the crystal, a wide curtain behind it
    float far = kind.x; l = fract(seed.x + uFall * speed / H); vec2 q = vec2(seed.y, seed.z) * 2. - 1.;
    p.xz = far < .5 ? vec2(.98, 0.) + vec2(q.x * abs(q.x) * .95, q.y * abs(q.y) * 1.5) : vec2(.25 + 7.5 * seed.y * seed.y, q.y * (1.6 + 5.5 * seed.y));
    p.x += 11.02 - .10 * step(.5, far); p.x = max(p.x, 11.10); p.y = -4.45 + H * l;
    float s = (p.y - uGem.y) / 2.2, w = exp(-dot(p.xz - uGem.xz, p.xz - uGem.xz) * 1.6) * exp(-s * s) * uNear, m = 1. - .78 * w;       // time runs slower near the crystal: drops bunch up and hang
    p.y = uGem.y + (p.y - uGem.y) * m; len = speed * abs(uDir) * .019 * m + .004; a = smoothstep(0., .02, l) * smoothstep(1., .97, l);
  } else if (kind.x > 2.5) {                                                         // the leak: the bucket gives back what the ceiling has lost
    l = fract(seed.x + uFall * .36); const float T = .618, L = 2.78; float s = T - l * L; if (s > 0.) { p = vec3(uDrip.x, uDrip.z - 4.9 * s * s, uDrip.w); len = .004 + 9.8 * s * .0075 * min(1., abs(uDir)); } else { p = vec3(uDrip.x, uDrip.z - .004, uDrip.w); len = .0035; a = 1. - smoothstep(0., .75, (l * L - T) / (L - T)); }
  } else {                                                                           // drops that leave the puddles on the sill
    l = fract(seed.x + uFall * (.30 + .25 * seed.w)); p = vec3(mix(9.7, 10.97, sqrt(seed.y)), 1.75 * l * l + .004, (seed.z * 2. - 1.) * .95); len = 3.2 * l * .02 * abs(uDir) + .003; a = smoothstep(0., .05, l) * smoothstep(1., .55, l);
  }
  vec3 toGem = uGem - p, V = normalize(p - uEye); float r2 = dot(toGem, toGem), forward = max(dot(V, toGem) * inversesqrt(r2), 0.);
  vec3 col = uGemCol * (.55 + 7. * pow(forward, 6.)) / (r2 + .045) + vec3(1., .52, .19) * .020 + vec3(.55, .75, 1.) * .014 + uTunnel * .10 * exp(-(p.x - 11.) * .55) * smoothstep(-2.6, .2, p.y);
  vec4 c = modelViewMatrix * vec4(p, 1.); vec3 up = mat3(modelViewMatrix) * vec3(0., 1., 0.); float px = -c.z / (projectionMatrix[1].y * uSceneSize.y) * 2., r = kind.x > 2.5 ? .0021 : .0008 + .0006 * seed.w, wide = max(r, px * .62); a *= min(1., r / wide * 1.25) * smoothstep(.10, .35, -c.z);      // never thinner than a pixel: dimmer instead
  vec3 side = normalize(cross(c.xyz, up)); c.xyz += side * position.x * wide + up * position.y * max(len, wide); vQ = position.xy; vCol = col * a; vView = c.xyz; gl_Position = projectionMatrix * c; if (a < .004) gl_Position = vec4(2., 2., 2., 1.);
}`;
const RAIN_FRAG = /* glsl */`
precision highp float; precision highp int; in vec2 vQ; flat in vec3 vCol; in vec3 vView; layout(location = 0) out vec4 outColor;
${SCREEN_FRAG}${AIR_FRAG}
void main() { float free = clearance(); if (free < 0.) discard; float a = (1. - vQ.x * vQ.x) * smoothstep(1., .25, abs(vQ.y)); outColor = vec4(vCol * a * airTo(length(vView)), 1.); }`;

// ------------------------------------------------------------------ the floor film: what feet and weather have done
// One transparent layer over carpet, rubber and steel. It reads the finished picture, so the wear sits in exactly the light the
// floor sits in: pile that has been walked flat loses its pattern (an average of its surroundings), then its colour, then itself.
const FILM_VERT = /* glsl */`
out vec3 vL; out vec3 vW; out vec3 vView;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vL = position; vW = w.xyz - modelMatrix[3].xyz; vec4 c = modelViewMatrix * vec4(position, 1.); vView = c.xyz; gl_Position = projectionMatrix * c; }`;
const FILM_FRAG = /* glsl */`
precision highp float; precision highp int; in vec3 vL; in vec3 vW; in vec3 vView; layout(location = 0) out vec4 outColor;
uniform vec3 uGem; uniform vec3 uGemCol; uniform float uFall; uniform float uUp; uniform mat4 uMirrorVP; uniform sampler2D tMirror; uniform vec2 uMirrorSize; uniform float uMirrorOn; uniform vec3 uCam; uniform mat4 uModel; uniform sampler2D tWear;
${SCREEN_FRAG}${AIR_FRAG}
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
float fb(vec2 p) { return vn(p) * .55 + vn(p * 2.13 + 3.7) * .28 + vn(p * 4.31 + 9.1) * .17; }
/** Rings on the water. While the rain falls upwards they run inwards, and end in a drop that leaves. */
vec2 rings(vec2 p, float scale, float o) {
  vec2 g = p * scale + o, id = floor(g), f = fract(g) - .5; float h = h1(id + o), k = h1(id + o + 17.), life = fract(h * 7. + uFall * (.30 + .25 * k)), t = uUp > 0. ? 1. - life : life; if (k < .45) return vec2(0.);
  vec2 q = f - (vec2(h, k) - .5) * .30; float d = length(q) + 1e-4, r = .32 * t, amp = (1. - t) * (1. - t) * smoothstep(0., .08, t + .02); return q / d * sin((d - r) * 60.) * exp(-pow((d - r) * 14., 2.)) * amp;
}
void main() {
  float dist = length(vView), free = clearance(); if (free < -.010 - .004 * dist || free > .05 + .03 * dist) discard;          // something stands on the floor here, or there is no floor
  vec2 uv = gl_FragCoord.xy / uSceneSize, g = vL.xz; vec3 base = scene(uv), col = base, V = normalize(vView); float x = g.x, nv = clamp(-dot(normalize(vW - uCam), vec3(0., 1., 0.)), .02, 1.), air = airTo(dist);
  // ---- where people walk: one line, a little unsteady
  float mid = .055 * sin(x * .43 + 1.3) + .035 * sin(x * 1.17), n = fb(vec2(x * 1.1, g.y * 4.)), d = abs(g.y - mid) + (n - .5) * .13, lane = 1. - smoothstep(.13, .50, d), core = 1. - smoothstep(.02, .30, d);
  vec2 jx = dFdx(g), jy = dFdy(g); mat2 toPx = mat2(jy.y, -jx.y, -jy.x, jx.x) / max(abs(jx.x * jy.y - jy.x * jx.y), 1e-9) * sign(jx.x * jy.y - jy.x * jx.y);                                     // metres on the floor to pixels on the screen
  if (x < -2.95) {
    // carpet: the pattern is rubbed out, then the pile
    float strength = x < -28. ? .42 * smoothstep(-35., -31., x) : x < ${DOOR.toFixed(1)} ? mix(.72, 1., smoothstep(-19., -13., x)) : 1.; float w = lane * strength;
    if (w > .01) {
      vec3 mean = base; float sum = 1.; for (int i = 0; i < 7; i++) { float a = float(i) * 2.399, r = .035 + .022 * float(i); vec2 o = toPx * (vec2(cos(a), sin(a)) * r); float l = length(o); o *= min(1., 60. / max(l, 1e-3)); vec3 c = scene(uv + o / uSceneSize); if (dot(c, vec3(1.)) > dot(base, vec3(1.)) * 6. + .05) continue; mean += c; sum += 1.; } mean /= sum;
      float lum = dot(mean, vec3(.25, .6, .15)), tuft = fb(g * 46.) * smoothstep(9., 2., dist) + .5 * smoothstep(2., 9., dist), bald = smoothstep(.50, .78, fb(vec2(x * 1.7 + 4., g.y * 5.)) * .72 + core * .34) * core * strength;
      vec3 flatPile = mix(mean, vec3(lum) * vec3(1.12, 1.01, .86), .74) * (.76 + .24 * (tuft - .5)); col = mix(base, flatPile, w * .92);
      col = mix(col, lum * vec3(1.36, 1.14, .84) * (.62 + .72 * tuft), bald * .55);                                 // the jute shows
      col *= 1. - .16 * strength * smoothstep(.20, .34, d) * smoothstep(.56, .38, d);                                       // what the shoes push aside stays along the edges
    }
  } else {
    // rubber: ribs worn smooth in the middle, dust along the walls, water towards the sill
    float steel = smoothstep(9.08, 9.10, x) * step(x, 10.70), lip = step(10.70, x), rubber = 1. - max(steel, lip), fw = max(fwidth(g.y), 1e-5), P = .028, rib = .5 + .5 * cos(g.y / P * 6.2832), seen = clamp(1.4 - fw / P * 3.2, 0., 1.);
    float soft = lane * .85, dust = (1. - smoothstep(.10, .62, 1.12 - abs(g.y) + (n - .5) * .3)) * rubber; col *= mix(1., mix(.40, .74, lane * (.75 + .5 * n)), rubber); col *= mix(1., 1. - .62 * (1. - soft) * smoothstep(.58, .90, rib) * seen - .14 * (1. - seen) * (1. - soft), rubber); col += dot(base, vec3(.33)) * vec3(.30, .285, .255) * dust;
    float wetness = smoothstep(6.3, 10.2, x + (fb(g * vec2(1.3, 2.1) + 11.) - .5) * 3.4), pool = smoothstep(.52, .72, fb(g * vec2(1.9, 2.6) + 2.) * .55 + .50 * smoothstep(7.8, 10.8, x)) * step(.12, wetness); pool = max(pool, lip * .8);
    vec2 tilt = (vec2(vn(g * 23. + uFall * .15), vn(g * 23. + 40. - uFall * .13)) - .5) * (.045 + .10 * (1. - pool)); if (wetness > .02) { float k = smoothstep(7., 3.5, dist) * smoothstep(8.6, 10.2, x) * (.3 + .7 * pool); if (k > .01) tilt += (rings(g, 5.3, 0.) + rings(g, 7.9, 3.7)) * .30 * k; }
    float gloss = max(lane * .30 * rubber, wetness * mix(.45, 1., pool)); col *= mix(1., .50, wetness * mix(.6, 1., pool));
    vec3 N = normalize(mat3(uModel) * vec3(tilt.x, 1., tilt.y)), I = normalize(vW - uCam), R = reflect(I, N); float F = .02 + .98 * pow(1. - clamp(-dot(I, N), 0., 1.), 5.);
    if (uMirrorOn > .5) { vec4 q = uMirrorVP * vec4(vW + uModel[3].xyz + vec3(N.x, 0., N.z) * .8, 1.); vec2 s = q.xy / q.w * .5 + .5; vec3 m = min(textureLod(tMirror, s, mix(3.6, .4, max(pool, .35 * steel) * wetness)).rgb, vec3(12.)); col += m * F * gloss; }
    vec3 G = mat3(uModel) * uGem - vW; float b = dot(G, R), h2 = dot(G, G) - b * b, rough = mix(.028, .0018, pool * wetness); if (b > 0.) col += uGemCol * F * gloss * (2.6 * exp(-h2 / (.0035 + rough * 2.)) / (1. + rough * 90.) + .05 / (h2 + .05));          // crystals are drawn after the mirror picture, so this one is worked out by hand
  }
  if (any(isnan(col)) || any(isinf(col))) col = base; outColor = vec4(mix(base, col, air), 0.);
}`;

// ------------------------------------------------------------------ the strap
const LINKS = 24, LENGTH = 1.22, HALF = .020;
/** Webbing in black and yellow, four vertices per link so that the colours keep hard edges, and a snap hook at the loose end. */
function strapGeometry(id) {
  const n = LINKS * 4 + 24, P = new Float32Array(n * 3), N = new Int8Array(n * 4), T = new Float32Array(n * 2), M = new Uint8Array(n * 4), A = new Uint8Array(n * 4).fill(235), I = [];
  for (let i = 0; i < LINKS; i++) { const o = i * 4; I.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); for (let k = 0; k < 4; k++) { M[(o + k) * 4] = i % 2 ? id.plastic_yellow : id.fabric_black; T[(o + k) * 2] = (k & 1) * HALF * 2; T[(o + k) * 2 + 1] = (i + (k >> 1)) * LENGTH / LINKS; } }
  for (let f = 0; f < 6; f++) { const o = LINKS * 4 + f * 4; I.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); for (let k = 0; k < 4; k++) M[(o + k) * 4] = id.steel; }
  const g = new THREE.BufferGeometry(), p = new THREE.BufferAttribute(P, 3), q = new THREE.BufferAttribute(N, 4, true); p.setUsage(THREE.DynamicDrawUsage); q.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', p); g.setAttribute('normal', q); g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.setAttribute('mat', new THREE.BufferAttribute(M, 4)); g.setAttribute('ao', new THREE.BufferAttribute(A, 4, true)); g.setIndex(I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), LENGTH + .1); return g;
}
const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], HOOK = [.013, .034, .008];

export default class Jetway {
  constructor({ lib, shared, world, audio }) {
    this.lib = lib; this.shared = shared; this.world = world; this.audio = audio || null; this.cell = null; const def = this.def = lib.modules.get('jetway'), at = t => def.anchors.filter(a => a.t === t);
    this.group = new THREE.Group(); this.group.name = 'jetway'; this.group.matrixAutoUpdate = false;
    // ---- lamps
    this.lamps = at('fitting').sort((a, b) => a.p[0] - b.p[0]).slice(0, MAX).map(a => ({ x: a.p[0], y: a.p[1], z: a.p[2], fixed: !!a.fixed, on: true, since: 99, h: .5, level: 1 })); this.outer = this.lamps.filter(l => !l.fixed).at(-1); this.uLamp = def.matShell?.uniforms.uLamp || v(Array.from({ length: MAX }, (_, i) => new THREE.Vector2(this.lamps[i]?.x ?? 99, 1)));
    this.dims = patchLamps(def, this.uLamp, lib.matId?.em_troffer ?? 76); this.wait = 0; this.away = 0; this.turned = 0; this.r = rng(314); this.mean = 1; this.px = 0;
    // People, notices and loose things are lit by one number per cell. It follows the brightness around the visitor; the shader puts back how it is spread.
    this.fx = (cx, cz, t, m, c) => { if (c.name !== 'jetway') return; const here = Math.max(.03, this.around(this.px)), U = this.uLamp.value; m.own *= here; m.haze *= .3 + .7 * this.mean; for (let i = 0; i < this.lamps.length; i++) U[i].y = this.lamps[i].level / here; };
    // reflections inside a tunnel need the tunnel's walls, not those of a 24 m hall
    def.envU?.uBoxMin.value.set(DOOR, 0, -1.25); def.envU?.uBoxMax.value.set(SILL + 1, 2.25, 1.25);
    // ---- the crystal, or where it was
    const c = at('crystal')[0]?.p || [11.9, 1.28, 0]; this.home = new THREE.Vector3(...c); this.gem = new THREE.Vector3(...c); this.taken = false; this.up = 1; this.fall = 0; this.glow = v(new THREE.Vector3()); this.q1 = new THREE.Quaternion(); this.e1 = new THREE.Euler(); this.p1 = new THREE.Vector3(); this.o = [0, 0]; this.ring = 0; this.fresh = true;
    // The emergency telephone. Whoever lifts the receiver is put through (answered: whoever knows what is said there), or hears another one ringing,
    // somewhere; the day it rings here, nobody is left to answer it.
    const ph = at('phone')[0]?.p; this.phone = ph ? { p: ph, pos: new THREE.Vector3(), radius: 1.05, verb: 'Lift the receiver', enabled: true, act: () => { if (this.answered) return this.answered(); this.line = 8; this.phone.enabled = false; this.audio?.play('phoneRing', { pos: this.phone.pos, gain: .22 }); } } : null; this.line = 0; this.interactables = this.phone ? [this.phone] : [];
    const gem = v(this.gem), fall = v(0), up = v(1); this.u = { fall, up }; const S = screenUniforms(shared);
    // ---- rain: one draw
    const r = rng(27), seed = [], kind = [], drops = (n, k) => { for (let i = 0; i < n; i++) { seed.push(r(), r(), r(), r()); kind.push(k, 0); } }; drops(420, 0); drops(860, 1); drops(70, 2); drops(1, 3);
    const g = this.rainGeo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4)); g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(kind), 2)); g.instanceCount = kind.length / 2; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(13, 1.3, 0), 10.5);
    const rm = this.rainMat = overlay(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, side: THREE.DoubleSide })); rm.name = 'upward rain'; rm.uniforms = { ...S, uFall: fall, uDir: up, uGem: gem, uGemCol: this.glow, uTunnel: v(new THREE.Vector3()), uNear: v(1), uEye: v(new THREE.Vector3()), uDrip: v(new THREE.Vector4(6.72, .20, 2.055, .70)) };
    this.rain = this.layer(new THREE.Mesh(g, rm), 6);
    // ---- wear and water: one draw, first of all transparent things because it replaces what it covers
    const strips = [[-35, -28.95, .62], [-19.08, -12.62, .62], [-11.93, -2.95, .62], [-2.95, 3.2, 1.10], [4.05, 9.1, 1.03], [9.1, SILL, 1.0]], fp = [], fi = []; strips.forEach(([a, b, w], k) => { fp.push(a, .0025, -w, b, .0025, -w, b, .0025, w, a, .0025, w); const o = k * 4; fi.push(o, o + 2, o + 1, o, o + 3, o + 2); });
    const f = this.filmGeo = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.BufferAttribute(new Float32Array(fp), 3)); f.setIndex(fi); f.computeBoundingSphere();
    const fm = this.filmMat = overlay(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FILM_VERT, fragmentShader: FILM_FRAG })); fm.name = 'floor film'; this.cam = new THREE.Vector3(); fm.uniforms = { ...S, ...pick(shared, 'tMirror', 'uMirrorVP', 'uMirrorSize', 'uMirrorOn', 'tWear'), uFall: fall, uUp: up, uGem: gem, uGemCol: this.glow, uCam: v(this.cam), uModel: v(this.group.matrixWorld) };
    this.film = this.layer(new THREE.Mesh(f, fm), -10);
    // ---- strap
    const eye = at('strap')[0]?.p || [10.84, 1, 1.015]; this.eye = new THREE.Vector3(...eye); this.pts = Array.from({ length: LINKS + 1 }, () => ({ p: new THREE.Vector3(), q: new THREE.Vector3() })); this.strapGeo = strapGeometry(lib.matId || {}); this.strap = new DynamicProp(lib, this.strapGeo, { def, side: THREE.DoubleSide }); this.group.add(this.strap.object);
    this.t = new THREE.Vector3(); this.s = new THREE.Vector3(); this.n = new THREE.Vector3(); this.a = new THREE.Vector3(); this.acc = 0; this.gust = 0; this.reset();
  }
  layer(mesh, order) { mesh.layers.set(LAYER.GLASS); mesh.renderOrder = order; mesh.matrixAutoUpdate = false; this.group.add(mesh); return mesh; }

  // ------------------------------------------------------------------ life cycle
  reset() {
    this.taken = false; this.fresh = true; this.ring = this.line = 0; if (this.phone) this.phone.enabled = true; this.up = 1; this.wait = this.away = this.turned = 0; for (const l of this.lamps) { l.on = true; l.since = 99; l.level = 1; } this.uLamp.value.forEach(u => { u.y = 1; }); this.mean = 1;
    const e = this.eye, d = LENGTH / LINKS; this.pts.forEach((k, i) => { const s = i * d; k.p.set(e.x + s * .62, e.y + .10 * Math.sin(s * 2.2), e.z - s * .72); k.q.copy(k.p); }); for (let i = 0; i < 90; i++) this.swing(1 / 60, i / 60); this.sew();
  }
  attach(cell) {
    this.cell = cell; this.fresh = true; const G = this.group; G.position.set(cell.cx * CELL, 0, cell.cz * CELL); G.rotation.y = cell.rot; G.updateMatrix(); this.world.group.add(G); this.place(); if (this.phone) { const p = this.world.toWorld(cell, this.phone.p[0], this.phone.p[2], this.o); this.phone.pos.set(p[0], this.phone.p[1], p[1]); } this.world.fx.push(this.fx); this.strap.relight(this.world, true);
  }
  /** Matrices by hand: neither the game's scene nor the world group updates them by itself. */
  place() { const G = this.group; G.matrixWorld.copy(G.matrix); for (const o of G.children) { o.updateMatrix(); o.updateWorldMatrix(false, true); } }
  detach() { this.group.removeFromParent(); const i = this.world.fx.indexOf(this.fx); if (i >= 0) this.world.fx.splice(i, 1); this.cell = null; for (const u of this.uLamp.value) u.y = 1; for (const l of this.lamps) { l.on = true; l.since = 99; l.level = 1; } }
  dispose() { if (this.cell) this.detach(); this.rainGeo.dispose(); this.rainMat.dispose(); this.filmGeo.dispose(); this.filmMat.dispose(); this.strap.dispose(); this.strapGeo.dispose(); }

  // ------------------------------------------------------------------ every frame
  update(dt, t, { player, camera, taken = false, reduceFlashing = false }) {
    const c = this.cell; if (!c) return; const e = camera.matrixWorld.elements, o = this.world.toLocal(c, player.x, player.z, this.o), x = o[0], z = o[1], along = -(e[8] * c.cos - e[10] * c.sin), level = Math.hypot(e[8], e[10]) || 1; this.calm = reduceFlashing; this.time = t;
    if (this.fresh) { this.fresh = false; if (taken) { this.taken = true; this.up = -2.3; for (let i = 0; i < 240; i++) this.swing(1 / 60, i / 60); } }                // taken in an earlier life: everything has fallen long ago
    if (taken && !this.taken) this.ring = 1; this.taken = !!taken; this.up = damp(this.up, taken ? -2.3 : 1, taken ? 1.5 : 1, dt);
    if (this.phone) { if (this.line > 0 && (this.line -= dt) <= 0) this.phone.enabled = true; if (this.ring === 1 && x < -3.4) { this.ring = 2; this.audio?.play('phoneRing', { pos: this.phone.pos }); } }
    this.fall += dt * this.up; this.u.fall.value = this.fall; this.u.up.value = this.up;
    const S = this.world.special[c.name], k = this.glow.value; S && !taken ? k.set(S[0], S[1], S[2]) : taken ? k.multiplyScalar(Math.exp(-dt * 3.2)) : k.set(...GREEN); if (!taken) k.multiplyScalar(.135 + .02 * Math.sin(t * 1.9)); this.rainMat.uniforms.uNear.value = clamp(this.up);
    this.cam.set(e[12] - this.group.position.x, e[13], e[14] - this.group.position.z); this.world.toLocal(c, e[12], e[14], o); this.rainMat.uniforms.uEye.value.set(o[0], e[13], o[1]); this.px = clamp(x, DOOR, SILL); this.switching(dt, x, z, along / level); this.rainMat.uniforms.uTunnel.value.setScalar(this.outer?.level ?? 1);
    this.acc = Math.min(this.acc + dt, .05); let moved = false; while (this.acc >= 1 / 90) { this.acc -= 1 / 90; this.swing(1 / 90, t); moved = true; } if (moved && Math.abs(x - this.eye.x) < 26) this.sew(); this.strap.relight(this.world);
  }
  /** along: how squarely the visitor looks down the tunnel, 1 = straight out into the night, -1 = back at the lounge. */
  switching(dt, x, z, along) {
    const inside = Math.abs(z) < 1.6 && x > DOOR - .2 && x < 12.5, L = this.lamps; this.wait -= dt;
    if (inside && along > .3) { this.away += dt; this.turned = 0; } else if (!inside || along < .12) { this.away = 0; this.turned += dt; if (this.turned <= dt) this.wait = Math.min(this.wait, 0) + (inside ? .34 : 0); }
    if (this.wait <= 0) {
      let i = -1; if (this.away > .45 && !this.taken) i = L.findIndex(l => l.on && !l.fixed && x > l.x + 2.5);                                                 // the furthest first: the dark comes closer, but always from behind
      if (i >= 0) this.flip(L[i], false, .55); else if (this.turned > 0) { for (let k = L.length - 1; k >= 0; k--) if (!L[k].on && (i < 0 || Math.abs(L[k].x - x) < Math.abs(L[i].x - x))) i = k; if (i >= 0) this.flip(L[i], true, .17); }       // the nearest first: they run ahead of the look
    }
    let sum = 0, n = 0; for (let i = 0; i < L.length; i++) { const l = L[i]; if (l.fixed) { l.level = this.calm ? 1 : .94 + .06 * Math.sin(this.time * 7.3) * Math.sin(this.time * 2.1); continue; } if (l.since < 90) l.since += dt; n++; l.level = l.on ? this.calm ? smooth(0, 1.3, l.since) : l.since > 6 ? 1 : strike(l.since, l.h) : this.calm ? 1 - smooth(0, 1.1, l.since) : fade(l.since); sum += l.level; } this.mean = n ? sum / n : 1;
  }
  /** Brightness at x, the way the shader weighs it. */
  around(x) { let s = 0, w = 1e-6; for (const l of this.lamps) { const d = x - l.x, k = (1.5 + d * d) ** -1.5; s += k * l.level; w += k; } return s / w; }
  flip(l, on, pause) { l.on = on; l.since = 0; l.h = this.r(); this.wait = pause * (.7 + .8 * this.r()); if (!this.audio) return; const p = this.world.toWorld(this.cell, l.x, l.z, this.o); this.audio.play(on ? 'tubeRestrike' : 'tubeTick', { pos: { x: p[0], y: l.y, z: p[1] }, gain: on ? .7 : 1 }); }

  /** Verlet: webbing in a draught that comes and goes. Its weight depends on whether the crystal is still there. */
  swing(h, t) {
    const P = this.pts, G = this.home, a = this.a, d = LENGTH / LINKS, free = clamp(this.up), g = lerp(-9.6, .35, free), breath = .5 + .5 * Math.sin(t * .37 + Math.sin(t * .23) * 2), wind = .55 + 1.9 * breath * breath; this.gust = t;
    for (let i = 1; i <= LINKS; i++) {
      const { p, q } = P[i], s = i / LINKS, vx = p.x - q.x, vy = p.y - q.y, vz = p.z - q.z; a.copy(G).sub(p); const r = a.length() || 1; a.multiplyScalar(free * 3.4 * s / r); a.y += g; const w = t * 2.6 - s * 5.2;
      a.x += wind * (.55 + .9 * Math.sin(w) * s); a.y += wind * 1.5 * Math.sin(w * 1.21 + 1.) * s; a.z += wind * 1.1 * Math.sin(w * .83 + 2.3) * s;
      q.copy(p); const k = i === LINKS ? .988 : .984; p.x += vx * k + a.x * h * h; p.y += vy * k + a.y * h * h; p.z += vz * k + a.z * h * h;
    }
    for (let j = 0; j < 7; j++) {
      P[0].p.copy(this.eye); for (let i = 0; i < LINKS; i++) { const A = P[i].p, B = P[i + 1].p, u = this.t.copy(B).sub(A), l = u.length() || 1e-6, m = (l - d) / l * (i ? .5 : 1); if (i) A.addScaledVector(u, m); B.addScaledVector(u, -m); }
      for (let i = 1; i <= LINKS; i++) { const p = P[i].p; if (p.x < SILL + .02 && p.y < .014) p.y = .014; if (p.x < SILL + .06) p.z = clamp(p.z, -1.0, 1.0); }           // the floor, and the cloth of the hood
    }
  }
  /** Points to webbing: the width follows the curve without twisting on its own, plus a slow roll towards the loose end. */
  sew() {
    const P = this.pts, pos = this.strapGeo.attributes.position, nor = this.strapGeo.attributes.normal, A = pos.array, B = nor.array, { t, s, n } = this, e = this.eye, d = LENGTH / LINKS; s.set(0, 1, 0);
    for (let i = 0; i <= LINKS; i++) {
      t.copy(P[Math.min(i + 1, LINKS)].p).sub(P[Math.max(i - 1, 0)].p).normalize(); s.addScaledVector(t, -s.dot(t)).normalize(); n.crossVectors(t, s); const roll = .9 * Math.sin(this.gust * .8 - i * .11) * i / LINKS / LINKS; s.addScaledVector(n, roll).normalize(); n.crossVectors(t, s); const p = P[i].p;
      for (const o of [i * 4, i * 4 - 2]) { if (o < 0 || o >= LINKS * 4) continue; for (let k = 0; k < 2; k++) { const f = k ? HALF : -HALF, j = o + k; A[j * 3] = p.x + s.x * f - e.x; A[j * 3 + 1] = p.y + s.y * f - e.y; A[j * 3 + 2] = p.z + s.z * f - e.z; B[j * 4] = n.x * 127; B[j * 4 + 1] = n.y * 127; B[j * 4 + 2] = n.z * 127; } }
    }
    const p = P[LINKS].p, H = HOOK; for (let f = 0; f < 6; f++) { const F = FACES[f], ax = F[0] ? 0 : F[1] ? 1 : 2, u = (ax + 1) % 3, w = (ax + 2) % 3, sg = F[ax]; for (let k = 0; k < 4; k++) { const j = LINKS * 4 + f * 4 + k, c = this.k ??= [0, 0, 0]; c[ax] = sg * H[ax]; c[u] = (k & 1 ? 1 : -1) * H[u] * sg; c[w] = (k >> 1 ? 1 : -1) * H[w]; const L = c[0] + H[0] * .4; A[j * 3] = p.x - e.x + t.x * (c[1] + H[1]) + s.x * L + n.x * c[2]; A[j * 3 + 1] = p.y - e.y + t.y * (c[1] + H[1]) + s.y * L + n.y * c[2]; A[j * 3 + 2] = p.z - e.z + t.z * (c[1] + H[1]) + s.z * L + n.z * c[2]; const N = ax === 0 ? s : ax === 1 ? t : n; B[j * 4] = N.x * 127 * sg; B[j * 4 + 1] = N.y * 127 * sg; B[j * 4 + 2] = N.z * 127 * sg; } }
    pos.needsUpdate = nor.needsUpdate = true; this.strap.object.position.copy(e); if (this.cell) { this.strap.object.updateMatrix(); this.strap.object.updateWorldMatrix(false, true); } this.reach = d;
  }

  /** Where the crystal hangs right now. It turns against everything else, and its axis wanders the wrong way round as well. */
  crystalPose(t, out) {
    if (!this.cell || this.taken) return false; const g = this.gem, w = t * .55; g.set(this.home.x + .018 * Math.sin(t * .31), this.home.y + .022 * Math.sin(t * .47), this.home.z + .030 * Math.sin(t * .23 + 1)); const p = this.world.toWorld(this.cell, g.x, g.z, this.o); out.pos.set(p[0], g.y, p[1]);
    if (out.quat) { out.quat.setFromEuler(this.e1.set(.10 * Math.cos(w), 0, -.10 * Math.sin(w))); out.quat.multiply(this.q1.setFromAxisAngle(this.p1.set(0, 1, 0), -t * .4)); } return true;
  }
}
