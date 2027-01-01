// The field one wakes up in: an endless meadow a quarter of an hour after sunrise, one tree, and nothing else.
//
// Four ideas carry it. The sky is the clear sky of field_light.js with clouds that were marched through offline (pipeline/field_sky.py). Grass is
// grown in the vertex shader: a draw call holds one square of blades, and every copy of it is given a place on an endless grid and finds out by
// itself, from that place, what stands there; so nothing has to be stored, nothing pops, and the same spot always looks the same. Near the
// player there are real blades, further out tufts cut from a drawing (pipeline/field_grass.py), and beyond those the ground takes over their
// colour. The sun stands so low that its light only reaches the uppermost hand's breadth of the grass: almost everything one sees of the
// morning comes from that one line (`reach`). And the land rises and falls only where nobody stands: it is flat around whoever looks at it.
import * as THREE from 'three';
import { FIELD_GLSL, SUN, TREE } from './field_light.js';
import { LAYER } from '../render/pipeline.js';
import { rng } from '../core/rng.js';

const CARD = .62;                                                            // metres across the picture of a tuft, and its height
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** How many of the things in a square are drawn, out of those it holds (the fewer, the wider). `reach` stretches the rings. */
const TIERS = { low: { amount: .36, reach: .74, wide: 1.5, motes: 24 }, medium: { amount: .70, reach: .88, wide: 1.16, motes: 44 }, high: { amount: 1, reach: 1, wide: 1, motes: 70 }, ultra: { amount: 1, reach: 1.3, wide: 1, motes: 90 } };
// The rings. cell: metres of one square · n: things in it · seg: pieces along each · from/to: where the ring begins and ends, both soft ·
// stalks: how many of n are seed heads and flowers, the first ones, so that those are always there.
const RINGS = [
  { blade: true, cell: 1, n: 176, seg: 4, from: [-2, -1], to: [4.2, 7] }, { blade: true, cell: 2, n: 270, seg: 2, from: [4, 7], to: [11, 17] },
  { cell: 2, n: 58, seg: 3, from: [-2, -1], to: [8, 13], stalks: 9 }, { cell: 5, n: 130, seg: 2, from: [8, 13], to: [30, 46], stalks: 16 }, { cell: 16, n: 260, seg: 1, from: [30, 46], to: [110, 175], wide: 2.3, stalks: 14 },
];

// ------------------------------------------------------------------ what all of it shares
const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
${FIELD_GLSL}
uniform float uTime; uniform vec3 uEye; uniform vec3 uFeet; uniform float uLow; uniform float uPx; uniform sampler2D tNoise; uniform sampler2D tShade; uniform vec4 uShadeRect;
const vec2 TRUNK = vec2(${TREE[0].toFixed(2)}, ${TREE[2].toFixed(2)}), SUN_XZ = vec2(${(SUN.x / Math.hypot(SUN.x, SUN.z)).toFixed(5)}, ${(SUN.z / Math.hypot(SUN.x, SUN.z)).toFixed(5)});
// Which part of the noise lies where was chosen by looking: high grass on both sides of the way to the tree, hills behind it.
const vec2 MEADOW = vec2(.675, .10), HILLS = vec2(.975, .90), RIDGES = vec2(0., .10);
vec4 patches(vec2 p) { return textureLod(tNoise, p / 74. + MEADOW, 0.); }
/** Where somebody has lain: 0 in the middle, 1 outside. The head is at the origin, the feet point along -z. */
float pressed(vec2 p) { vec2 e = (p - vec2(.02, -.74)) / vec2(.36 - .05 * smoothstep(-.9, -1.6, p.y), 1.02); return smoothstep(.72, 1.22, length(e) + .10 * sin(p.y * 9. + p.x * 5.)); }
/** How high the grass stands. */
float canopy(vec2 p, vec4 n) { float h = mix(.27, .47, smoothstep(.30, .70, n.r)) + .16 * (n.g - .5), t = distance(p, TRUNK); return max(h, .17) * mix(.60, 1., smoothstep(1., 9., t + 3. * (n.b - .5))); }
/** The lie of the land. Flat where one stands and at the foot of the tree, a little less so further on, and hills only where the mist is. */
float land(vec2 p) {
  float d = distance(p, uEye.xz), t = distance(p, TRUNK); vec4 a = textureLod(tNoise, p / 210. + .37, 0.); float y = (a.g - .5) * .9 * smoothstep(9., 60., d) * smoothstep(4., 22., t);
  if (d > 60.) { vec4 b = textureLod(tNoise, p / 2600. + HILLS, 0.), c = textureLod(tNoise, p / 9000. + RIDGES, 0.); y += (((b.r - .5) * 26. + 5.) * smoothstep(55., 340., d) + (c.g - .33) * 200. * smoothstep(400., 2500., d)) * smoothstep(20., 150., t); }                // on the whole it rises: one stands in a very wide, very shallow bowl, and the eye has something to climb
  return y;
}
/** Sun that gets past the tree to a point p: its shadow on flat ground, looked up where the ray from p would have come from. */
float shade(vec3 p) { vec2 g = p.xz - TRUNK - SUN_DIR.xz * (p.y / SUN_DIR.y), uv = (g - uShadeRect.xy) / (uShadeRect.zw - uShadeRect.xy), e = smoothstep(vec2(0.), vec2(.03), uv) * smoothstep(vec2(0.), vec2(.03), 1. - uv); return mix(1., textureLod(tShade, uv, 0.).r, e.x * e.y); }
/** What the morning looks like from d metres away. Mist as in field_light.js, which near the tree it has to equal; further out it thins, or the hills would never be seen; and it lies in the hollows. */
vec3 distant(vec3 c, vec3 p, float d, vec3 rd) {
  float e = d < 70. ? d : 70. + 390. * (1. - exp(-(d - 70.) / 480.)); c = airBetween(c, e, rd);
  float low = smoothstep(.56, .34, textureLod(tNoise, p.xz / 2600. + HILLS, 0.).r), m = low * smoothstep(80., 380., d) * (.62 + .25 * smoothstep(.4, .7, textureLod(tNoise, p.xz / vec2(700., 420.) + uTime * .0006, 0.).b)); vec3 f = skyColor(normalize(vec3(rd.x, .03, rd.z)));
  c = mix(c, f * .96, m); return d > 1500. ? mix(c, skyColor(normalize(vec3(rd.x, max(rd.y, .015), rd.z))), smoothstep(1500., 4700., d)) : c;
}
/** Colour of a place: drier here, lusher there. */
vec3 tint(vec4 n) { return mix(mix(vec3(.92, 1.02, 1.05), vec3(1.46, 1.18, .84), smoothstep(.42, .74, n.b)), vec3(.74, .92, .80), smoothstep(.55, .80, n.a)); }
/** Light on grass. alb: what it throws back, and, yellower, lets through; sun: how much of the sun gets here; open: how much of the sky; gloss: 1 for a single wet blade. */
vec3 grassLight(vec3 alb, vec3 N, vec3 rd, float sun, float open, float gloss) {
  float nl = dot(N, SUN_DIR), s = max(dot(rd, SUN_DIR), 0.), fw = s * s * s; vec3 thru = alb * vec3(1.20, 1.46, .44);
  vec3 c = (alb * skyLight(N) + thru * skyLight(-N) * .45) * vec3(.94, 1.02, 1.16) * open * 1.2; c += SUN_COL * sun * (alb * max(nl, 0.) * 1.05 + thru * max(-nl, 0.) * (.75 + 1.5 * fw));
  vec3 H = normalize(SUN_DIR - rd); float nh = abs(dot(N, H)), F = .04 + .96 * pow(1. - max(dot(-rd, H), 0.), 5.); c += SUN_COL * sun * gloss * F * (.9 * pow(nh, 22.) + 2.4 * pow(nh, 140.));      // wet, so it shines
  float g = pow(1. - abs(dot(N, rd)), 4.); return c + skyColor(normalize(reflect(rd, N) + vec3(0., .25, 0.))) * (.012 + .10 * g) * open * open * gloss;
}
`;
const HASH = /* glsl */`
uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 rnd(uvec3 v) { return vec3(v >> 8u) / 16777215.; }
`;
// Every plant starts the same way: where it stands, whether it is its turn at this distance, how high it grows, and how much sun gets to it.
const PLANT = HASH + /* glsl */`
in vec2 aCell; uniform float uCell; uniform vec4 uRing; uniform float uWide;
out vec3 vPos; out vec3 vNrm; out vec4 vLight; out vec3 vTint;                    // vLight: sun, open sky, silver of the wind, distance
uvec3 h0; vec3 r0, r1, r2; vec2 root; float dist, up, here; vec4 pn; vec2 wind;
/** Light that is left after the grass it had to cross: the depth below the tops, divided by the sine of the sun's height. */
float reach(float y, float top, float luck) { return exp(-max(top - y, 0.) / SUN_DIR.y * mix(.45, 3.0, luck)); }
bool plant(float id) {
  ivec2 c = ivec2(floor(aCell + .5)); h0 = pcg(uvec3(uint(c.x + 1048576), uint(c.y + 1048576), uint(id))); r0 = rnd(h0); uvec3 h1 = pcg(h0 + 77u); r1 = rnd(h1); r2 = rnd(pcg(h1 + 13u));
  root = (vec2(c) + r0.xy) * uCell; dist = length(vec3(root.x, .1, root.y) - uEye); float turn = fract(id * .61803 + r0.z * .05);
  float in_ = smoothstep(mix(uRing.x, uRing.y, turn) - .6, mix(uRing.x, uRing.y, turn) + .4, dist), out_ = 1. - smoothstep(mix(uRing.z, uRing.w, turn) * .94, mix(uRing.z, uRing.w, turn) * 1.02, dist); here = in_ * out_ * smoothstep(.34, .60, distance(root, TRUNK));
  if (here < .004) return false;
  pn = patches(root); up = canopy(root, pn); wind = gust(root, uTime); return true;
}
/** Everything that stands in the way of a body bends aside. */
vec2 aside(vec2 p) { vec2 q = p - uFeet.xz; float l = length(q); return q / max(l, .05) * (1. - smoothstep(.12, .55, l)) * (1. - uLow); }
void nowhere() { gl_Position = vec4(2., 2., 2., 1.); vPos = vNrm = vTint = vec3(0.); vLight = vec4(0.); }
/** Depth beyond 300 m is squeezed in front of the far plane, which ends long before the land does. */
vec4 project(vec3 p) { vec4 q = projectionMatrix * viewMatrix * vec4(p, 1.); if (q.w > 300.) { float a = (projectionMatrix[2][2] * -300. + projectionMatrix[3][2]) / 300.; q.z = (1. - (1. - a) * 300. / q.w) * q.w; } return q; }
`;

// ------------------------------------------------------------------ blades
const BLADE_VERT = COMMON + PLANT + /* glsl */`
out vec3 vAt; flat out vec4 vSelf;                                                 // vAt: across, along, half width in pixels; vSelf: four numbers of its own
void main() {
  float side = position.x, u = position.y; if (!plant(position.z)) { nowhere(); vAt = vec3(0.); vSelf = vec4(0.); return; }
  float lie = pressed(root);
  float h = up * mix(.50, 1.22, r1.x * r1.x * .6 + r1.x * .4) * here, w = mix(.0016, .0042, r1.y * r1.y) * (.6 + up) * uWide; vec2 a = aside(root);
  float ang = r0.z * 6.2832, lean = mix(.10, .95, r1.z * r1.z) + .35 * (1. - lie); vec2 dir = vec2(cos(ang), sin(ang)); dir = normalize(dir + (pn.ba - .5) * 2.2 + wind * 2. + a * 3.);
  dir = normalize(mix(normalize((root - vec2(0., -.7)) * vec2(2.5, .5) + dir * .4), dir, lie)); h *= mix(.34, 1., lie); h *= 1. - .45 * length(a); lean += 1.1 * length(a);
  float s = u * u; vec2 blow = wind * (1.5 * h + .9 * h * h) + vec2(-dir.y, dir.x) * sin(uTime * (2.3 + 3. * r2.y) + ang * 3.) * .028 * h * (.3 + 3. * length(wind)); blow *= lie;
  vec2 off = dir * lean * h * s + blow * s * (.6 + .4 * u); float y = h * u - dot(off, off) / max(1.7 * h * max(u, .05), 1e-3) - .16 * lean * h * s * s; if (lie < .99) y = max(y * mix(.22, 1., lie), .012 * u);
  vec3 p = vec3(root.x + off.x, land(root) + y, root.y + off.y), T = normalize(vec3(2. * u * (dir * lean * h + blow) / h, 1. - lean * s).xzy + vec3(0., .05, 0.));
  float turn = ang + 1.5708 + (r2.z - .5) * 1.4; vec3 S = vec3(cos(turn), 0., sin(turn)), E = normalize(uEye - p), flatTo = normalize(cross(T, E)); S = normalize(mix(S, flatTo * sign(dot(S, flatTo) + 1e-4), .25 + .4 * smoothstep(2., 9., dist)));
  float near = length(p - uEye), half_ = w * (1. - u * u * u) * (.72 + .9 * u * (1. - u)), least = near * uPx * .62 * (1. - .75 * u); vec3 N = normalize(cross(S, T));
  half_ = max(half_, least) * smoothstep(0., .25, here) * smoothstep(.11, .30, near);
  p += S * side * half_; vPos = p; vNrm = normalize(N + S * side * .38); vAt = vec3(side, u, w / max(near * uPx, 1e-5)); vSelf = vec4(r1, r2.x);
  float top = max(up, canopy(root + SUN_XZ * .9, patches(root + SUN_XZ * .9))) * 1.04, luck = r2.y; vLight = vec4(reach(y, top, luck) * shade(p), mix(.16, 1., smoothstep(-.1, .95, y / max(top, .05))) * mix(.7, 1., lie), length(wind) * 3., near); vTint = tint(pn);
  gl_Position = project(p);
}`;
const BLADE_FRAG = COMMON + /* glsl */`
in vec3 vPos; in vec3 vNrm; in vec4 vLight; in vec3 vTint; in vec3 vAt; flat in vec4 vSelf; layout(location = 0) out vec4 outColor;
void main() {
  vec3 rd = normalize(vPos - uEye), N = normalize(vNrm); if (!gl_FrontFacing) N = -N; float x = vAt.x, u = vAt.y, big = smoothstep(1.5, 5., vAt.z);
  vec3 a = mix(vec3(.050, .098, .020), vec3(.110, .165, .030), vSelf.x); a = mix(a, vec3(.085, .125, .050), vSelf.w * .6); a *= vTint; a = mix(vec3(.19, .19, .09), a, smoothstep(-.06, .24, u)); a = mix(a, vec3(.36, .27, .125), max(step(.93, vSelf.y), smoothstep(.70, 1., u) * smoothstep(.45, .95, vSelf.z) * .8));
  float vein = 1. - big * (.16 * (.5 + .5 * cos(x * 26.)) + .30 * exp(-x * x * 90.)); a *= vein;
  vec3 c = grassLight(a, N, rd, vLight.x, vLight.y, 1.);
  if (vAt.z > 1.1) {                                                                // dew: round drops near the edges, each with the sun upside down in it
    float k = floor(u * 23.), q = fract(sin(k * 12.9898 + vSelf.x * 78.233 + vSelf.y * 37.7) * 43758.5453), on = step(.70, q) * smoothstep(.25, .6, u) * step(.3, vSelf.z); vec2 e = vec2((x - (q - .85) * 4.) * .9, (fract(u * 23.) - .5) * 3.2); float r = length(e), drop = on * smoothstep(.62, .34, r) * smoothstep(1.1, 2.6, vAt.z);
    c = mix(c, c * .55 + skyLight(vec3(0., 1., 0.)) * .22 + SUN_COL * vLight.x * (.25 + 7. * smoothstep(.20, .0, length(e - vec2(.12, -.16)))), drop);
  }
  outColor = vec4(distant(c, vPos, vLight.w, rd), 1.);
}`;

// ------------------------------------------------------------------ tufts, seed heads, flowers
const TUFT_VERT = COMMON + PLANT + /* glsl */`
uniform float uStalks; out vec2 vUv; flat out vec4 vSelf;
void main() {
  float x = position.x, u = position.y, id = position.z; if (!plant(id)) { nowhere(); vUv = vec2(0.); vSelf = vec4(0.); return; }
  bool stalk = id < uStalks; float lie = pressed(root), kind, wide = ${CARD}, tall = ${CARD}, size; vec2 a = aside(root);
  if (stalk) {
    vec4 f = textureLod(tNoise, root / 31. + vec2(.70, .90), 0.); float flowery = smoothstep(.50, .66, f.r), seedy = smoothstep(.34, .62, f.g);      // both keep company
    bool bloom = r1.x < flowery * .55; if (!bloom && r1.y > .10 + .75 * seedy) { nowhere(); vUv = vec2(0.); vSelf = vec4(0.); return; }
    kind = bloom ? 4. + floor(fract(f.b * 5. + r2.x * .42) * 3.999) : floor(fract(f.a * 3. + r2.x * .5) * 3.999); wide *= .5; size = bloom ? mix(.62, .95, r1.z) * (kind == 6. ? .8 : 1.) : mix(.85, 1.32, r1.z); size *= mix(.55, 1., smoothstep(.12, .40, up));
  } else { kind = floor(fract(pn.a * 2.6 + r2.x * .8) * 3.999); if (up < .24 && r1.x > .3) kind = 3.; size = up / .47 * mix(.56, 1.26, r1.y) * mix(.80, 1., smoothstep(4., 13., dist)) * (kind == 3. ? 1.25 : 1.); }
  size *= here * smoothstep(.35, .95, lie) * mix(1., .75, length(a)); float near0 = length(vec3(root.x, .2, root.y) - uEye); size *= stalk ? smoothstep(.42, .80, near0) : smoothstep(.45, 1.0, near0); if (size < .05) { nowhere(); vUv = vec2(0.); vSelf = vec4(0.); return; }
  float h = tall * size, w = wide * mix(size, 1., .12) * (stalk ? 1. : uWide) * (r0.z > .5 ? 1. : -1.), s = u * u, ang = r1.z * 6.2832 + r2.y;
  vec2 to = normalize(uEye.xz - root), S = vec2(cos(ang), sin(ang)); vec2 face = vec2(-to.y, to.x); S = normalize(mix(S, face * sign(dot(S, face) + 1e-4), stalk ? .75 : mix(.30, .72, smoothstep(5., 30., dist)))); vec2 D = vec2(-S.y, S.x); D *= r2.z > .5 ? 1. : -1.;
  float lean = stalk ? .16 * r2.z : mix(.10, .62, r2.z) * (1. - .55 * smoothstep(8., 30., dist)); vec2 blow = wind * (1.35 * h + .9 * h * h) * (stalk ? 1.2 : .9) + S * sin(uTime * (1.9 + 2.2 * r2.x) + ang) * .020 * h * (.3 + 3. * length(wind));
  vec2 off = (D * lean * h + blow + a * .5 * h) * s; float y = h * u - dot(off, off) / max(1.7 * h * max(u, .05), 1e-3) * .8; vec3 p = vec3(root.x + off.x + S.x * x * w, land(root) + y - .008, root.y + off.y + S.y * x * w);
  vec3 N = normalize(vec3(D.x, 0., D.y) * .9 + vec3(S.x, 0., S.y) * x * sign(w) * 1.3 + vec3(0., .55 + .6 * lean, 0.)); vPos = p; vNrm = N;
  vec2 cell = stalk ? vec2(kind * .125, .5) : vec2(kind * .25, 0.), span = vec2(stalk ? .125 : .25, .5); vUv = cell + span * vec2(x + .5, 1. - u) * vec2(.985, .99) + span * vec2(.0075, .004);
  float top = max(up, canopy(root + SUN_XZ * .9, patches(root + SUN_XZ * .9))) * 1.02; float far = smoothstep(14., 60., dist);
  vLight = vec4(mix(reach(y, top, .15 + .6 * r0.z), reach(y, top, .25) * .8, far) * shade(p), mix(.14, 1., smoothstep(-.05, .95, y / max(top, .05))) * mix(.7, 1., lie), length(wind) * 3., length(p - uEye)); vTint = mix(tint(pn), vec3(1.), stalk ? .75 : 0.) * (.82 + .36 * r2.x); vSelf = vec4(stalk ? 1. : 0., kind, shade(p), far);
  gl_Position = project(p);
}`;
const TUFT_FRAG = COMMON + /* glsl */`
in vec3 vPos; in vec3 vNrm; in vec4 vLight; in vec3 vTint; in vec2 vUv; flat in vec4 vSelf; uniform sampler2D tGrass; layout(location = 0) out vec4 outColor;
void main() {
  vec2 q = vUv * vec2(2048., 1024.), dx = dFdx(q), dy = dFdy(q); float lod = .5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-6)); vec4 t = texture(tGrass, vUv);
  if (t.a < mix(.45, vSelf.x > .5 ? .26 : .17, smoothstep(.3, 4., lod))) discard;                        // smaller copies are thinner: what counts as grass has to give way with them
  vec3 rd = normalize(vPos - uEye), N = normalize(vNrm); if (dot(N, rd) > 0. && vSelf.x < .5) N = normalize(N - rd * dot(N, rd) * 1.2);
  // over: blades above this one in the drawing, for only the topmost stand in the sun. Far off what is dark is hidden by whatever stands in front
  float over = textureLod(tGrass, vUv - vec2(.0016, .028 - .012 * vSelf.w), 3.).a * (1. - vSelf.x), even = .75 * smoothstep(7., 38., vLight.w), lit = mix(vLight.x * mix(1.40, mix(.40, .9, vSelf.x), max(over, vSelf.x)), (.35 + .25 * (1. - over)) * vSelf.z, even), open = mix(vLight.y * mix(1.12, .80, over), .80, even * .8); vec3 a = t.rgb * vTint * (1. - .48 * vSelf.x * step(vSelf.y, 3.5)); a = mix(a, vec3(dot(a, vec3(.3, .6, .1))), .10); float petal = vSelf.x * smoothstep(.0, .12, abs(t.r - t.g) + abs(t.b - t.g * .3) * .5) * step(3.5, vSelf.y); vec3 c = grassLight(a, N, rd, lit, open, .22 * smoothstep(.02, .16, t.g));
  float back = max(dot(rd, SUN_DIR), 0.); c += a * vec3(1.08, 1.30, .46) * SUN_COL * lit * (.16 + .55 * back * back * back) * (1. + petal) * (1. - .62 * vSelf.x * (1. - petal));      // blades of a tuft face every way, so some always let the sun through
  c += vec3(.55, .60, .58) * SUN_COL * .035 * vLight.z * vLight.x * smoothstep(6., 30., vLight.w);              // the wind turns their paler sides up
  outColor = vec4(distant(c, vPos, vLight.w, rd), 1.);
}`;

// ------------------------------------------------------------------ the ground, and everything further away than tufts are drawn
const GROUND_VERT = COMMON + /* glsl */`
out vec3 vPos; out vec3 vNrm;
${PLANT.slice(PLANT.indexOf('/** Depth beyond'))}
void main() {
  vec2 p = position.xz + uEye.xz; float d = length(position.xz), e = max(.5, d * .04), y = land(p); vNrm = normalize(vec3(y - land(p + vec2(e, 0.)), e, y - land(p + vec2(0., e))));
  y += smoothstep(45., 150., d) * .34; vPos = vec3(p.x, y, p.y); gl_Position = project(vPos);                // out there it is the tops of the grass that one sees
}`;
const GROUND_FRAG = COMMON + /* glsl */`
in vec3 vPos; in vec3 vNrm; uniform sampler2D tGround; layout(location = 0) out vec4 outColor;
void main() {
  vec3 q = vPos - uEye, rd = normalize(q); float d = length(q), far = smoothstep(9., 46., d); vec2 p = vPos.xz; vec4 n = texture(tNoise, p / 74. + MEADOW), f = texture(tNoise, p / 11.3 + .2), w = texture(tNoise, p / 330. + .7); vec2 wind = gust(p, uTime); float sh = shade(vec3(p.x, .3, p.y)), lie = d < 9. ? pressed(p) : 1.;
  vec3 near = texture(tGround, p * .5).rgb; near = mix(near, texture(tGround, mat2(.8, -.6, .6, .8) * p * .31 + .4).rgb, smoothstep(.35, .65, f.g)); vec3 a = near * tint(n) * 1.08;
  vec3 N = normalize(vNrm + vec3(dot(near, vec3(1.)) - .25, 0., near.g - .09) * .35 * (1. - far)); vec3 c = (a * skyLight(N)) * mix(.40, .62, 1. - lie) + a * SUN_COL * sh * .05 * (1. + 2. * (1. - lie));
  if (far > 0.) {                                                                    // the meadow as a whole: dark bodies, lit tips, and the slopes that lean towards the sun
    vec3 m = mix(vec3(.066, .096, .026), vec3(.100, .124, .038), f.r) * tint(mix(n, w, smoothstep(60., 400., d))) * (.70 + .62 * mix(f.b, w.g, smoothstep(50., 260., d))); float back = .5 + .5 * dot(normalize(rd.xz), SUN_XZ), up = canopy(p, n) * 2.2;
    float face = clamp(1. + dot(vNrm.xz, SUN_XZ) * 7. + (texture(tNoise, p / 74. + MEADOW - SUN_XZ * .02).r - n.r) * 1.4, .15, 2.); vec3 thru = m * vec3(1.20, 1.46, .44);
    vec3 g = m * (skyLight(vec3(0., 1., 0.)) * .46 + SKY_LOW * .16) + SUN_COL * sh * face * (m * .36 * (1. - back) + thru * (.10 + .62 * back * back * back)) * (.7 + .5 * up) + vec3(.55, .60, .58) * SUN_COL * sh * (.020 + .075 * length(wind) * 3.) * (.4 + .8 * back); c = mix(c, g, far);
  }
  outColor = vec4(distant(c, vPos, d, rd), 1.);
}`;

// ------------------------------------------------------------------ sky
const SKY_VERT = /* glsl */`out vec3 vDir; void main() { vec4 q = inverse(projectionMatrix) * vec4(position.xy, 1., 1.); vDir = transpose(mat3(viewMatrix)) * (q.xyz / q.w); gl_Position = vec4(position.xy, 1., 1.); }`;
const SKY_FRAG = COMMON + /* glsl */`
in vec3 vDir; uniform sampler2D tSky; uniform sampler2D tSkyT; uniform float uFrame; layout(location = 0) out vec4 outColor;
void main() {
  vec3 d = normalize(vDir), clearSky = skyColor(vec3(d.x, max(d.y, .015), d.z)), c = clearSky; float h = max(d.y, 0.);
  vec3 m = normalize(vec3(d.xz + vec2(.30, -.17) * sin(uTime * .0054) * h, h + 1e-4).xzy);               // the sheet drifts as a plane would: quickly overhead, not at all at the horizon; and in a quarter of an hour it comes back, so that it never runs out
  float r = 1. - pow(asin(clamp(m.y, 0., 1.)) / 1.5707963, .8); vec2 uv = normalize(m.xz + 1e-6) * r; vec2 w = texture(tNoise, uv * 9.).rg + .5 * texture(tNoise, uv * 23.).ba - .75; uv = uv * .5 + .5 + w * .0011;
  vec3 k = pow(texture(tSky, uv).rgb, vec3(2.2)) * 6.; float t = texture(tSkyT, uv).r, in_ = smoothstep(.004, .05, d.y); t = mix(1., t, in_); k *= in_;
  { float l = dot(k, vec3(.3, .6, .1)) / max(1. - t, .15); k *= mix(vec3(.70, .80, 1.02), vec3(1.), smoothstep(.12, .95, l)); }      // what the sun does not reach is lit by the blue above
  float fray = t * (1. - t) * 4., g = 1. + .40 * fray * (w.x + .6 * w.y); k *= clamp(g, .4, 1.6); t = clamp(1. - (1. - t) * g, 0., 1.);                          // finer than the picture is
  c = clearSky * t + k; float s = dot(d, SUN_DIR), a = acos(clamp(s, -1., 1.)); c += SUN_COL * (34. * smoothstep(.0074, .0056, a) + 1.1 * exp(-a * 42.)) * (.25 + .75 * t);
  outColor = vec4(c, 1.);
}`;

// ------------------------------------------------------------------ what floats: sheets of mist, and seeds and gnats in the sun
const DEPTH = /* glsl */`
/** The picture these are drawn into has no depth of its own: metres to what is already there, as project() has written it. */
uniform highp sampler2D tSceneDepth; uniform mat4 projectionMatrix;
float behind() { float n = texelFetch(tSceneDepth, ivec2(gl_FragCoord.xy), 0).r * 2. - 1., a = (projectionMatrix[2][2] * -300. + projectionMatrix[3][2]) / 300.; return n > a ? (1. - a) * 300. / max(1. - n, 1e-7) : projectionMatrix[3][2] / (n + projectionMatrix[2][2]); }
`;
const MIST_VERT = COMMON + HASH + /* glsl */`
in float aId; out vec2 vQ; out vec3 vPos; flat out vec3 vR; out float vW;
void main() {
  vec3 r = rnd(pcg(uvec3(uint(aId), 5u, 9u))), s = rnd(pcg(uvec3(uint(aId), 15u, 3u))); vec2 c = (fract((r.xy * 1100. + vec2(.5, -.24) * uTime - uEye.xz) / 1100.) - .5) * 1100.; float d = length(c); vR = vec3(r.z, smoothstep(75., 130., d) * (1. - smoothstep(430., 540., d)), s.x);
  vec2 to = c / max(d, 1.), side = vec2(-to.y, to.x); float w = mix(90., 210., s.y) * (.5 + d / 500.), h = mix(3.2, 8., s.z) * (.6 + d / 380.); vec2 g = uEye.xz + c; vQ = position.xy; vPos = vec3(g.x + side.x * position.x * w * .5, land(g) - .6 + (position.y * .5 + .5) * h, g.y + side.y * position.x * w * .5); gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.); vW = gl_Position.w; if (d > 560. || d < 70.) gl_Position = vec4(2., 2., 2., 1.); else gl_Position.z = 0.;
}`;
const MIST_FRAG = COMMON + DEPTH + /* glsl */`
in vec2 vQ; in vec3 vPos; flat in vec3 vR; in float vW; layout(location = 0) out vec4 outColor;
void main() {
  float y = vQ.y * .5 + .5, n = texture(tNoise, vec2(vQ.x * .21 + vR.x * 7. + uTime * .0011, y * .10 + vR.z * 3.)).r * .6 + texture(tNoise, vec2(vQ.x * .8 + vR.z * 5. - uTime * .002, y * .22 + vR.x)).g * .4;
  float a = smoothstep(.36, .66, n + .10 * (1. - y)) * smoothstep(0., .25, y) * smoothstep(1., .45, y) * smoothstep(1., .55, abs(vQ.x)) * vR.y * .85; a *= smoothstep(0., 30., behind() - vW); vec3 rd = normalize(vPos - uEye); outColor = vec4(skyColor(normalize(vec3(rd.x, .03, rd.z))) * 1.02, a);
}`;
const MOTE_VERT = COMMON + HASH + /* glsl */`
in float aId; out vec2 vQ; out float vK; flat out float vGnat; out float vW;
void main() {
  vec3 r = rnd(pcg(uvec3(uint(aId), 71u, 2u))), s = rnd(pcg(uvec3(uint(aId), 3u, 44u))); vGnat = step(.72, s.x); vec3 box = vec3(13., 2.6, 13.), o = r * box + vec3(.30, .015, -.14) * uTime * mix(.6, 1.3, s.y) + vec3(sin(uTime * .31 + s.x * 40.), sin(uTime * .23 + s.y * 40.) * .6, cos(uTime * .27 + s.z * 40.)) * .35;
  if (vGnat > .5) o = r * box + vec3(sin(uTime * 2.3 + s.y * 9.) + .5 * sin(uTime * 5.1 + s.z * 7.), .7 * sin(uTime * 3.1 + s.z * 5.), cos(uTime * 1.9 + s.y * 8.) + .5 * sin(uTime * 4.3)) * .16;
  vec3 c = vec3(uEye.x, .35 + box.y * .5, uEye.z) + (fract((o - uEye * vec3(1., 0., 1.)) / box) - .5) * box; vec3 q = c - uEye; float d = length(q), size = max(mix(.0022, .0042, s.z) * (vGnat > .5 ? .6 : 1.), d * uPx * .75); vec3 rd = q / d; vQ = position.xy;
  float s0 = max(dot(rd, SUN_DIR), 0.); vK = smoothstep(.45, 1.3, d) * (1. - smoothstep(4.6, 6.4, d)) * (.05 + 1.4 * pow(s0, 7.)) * shade(c) * smoothstep(.1, .5, c.y) * min(1., mix(.0022, .0042, s.z) / (d * uPx * .75)) * 1.6;
  vec4 v = viewMatrix * vec4(c, 1.); v.xy += position.xy * size * 1.6; vW = -v.z; gl_Position = vK < .002 ? vec4(2., 2., 2., 1.) : projectionMatrix * v;
}`;
const MOTE_FRAG = COMMON + DEPTH + /* glsl */`in vec2 vQ; in float vK; flat in float vGnat; in float vW; layout(location = 0) out vec4 outColor; void main() { if (behind() < vW) discard; float r = length(vQ), a = smoothstep(1., .2, r); outColor = vec4(SUN_COL * a * vK * .8, 0.); }`;

// ------------------------------------------------------------------ the grass around the head of somebody who lies in it
// So close to the lens that it has to be drawn by itself: many pieces along every blade, and edges that melt the nearer they are. It is gone
// when one stands.
const WISPS = 170, WISP_VERT = COMMON + HASH + /* glsl */`
in float aId; out vec3 vPos; out vec3 vNrm; out vec4 vAt; flat out vec4 vSelf; out vec2 vUv; out float vTop;
void main() {
  vec3 r = rnd(pcg(uvec3(uint(aId), 9u, 4u))), s = rnd(pcg(uvec3(uint(aId), 31u, 8u))), q = rnd(pcg(uvec3(uint(aId), 7u, 62u))); float u = position.y, side = position.x; bool ear = s.x > .86;
  float ang = aId * 2.39996 + r.x, far = mix(1.15, .24, pow(aId / ${(170).toFixed(1)}, .8)); vec2 root = vec2(cos(ang), sin(ang)) * far; if (root.y < 0.) root.x = sign(root.x + 1e-4) * max(abs(root.x), .30 + .1 * r.y);      // not where the body is
  float h = (.20 + far * mix(.55, 1.25, r.y)) * (ear ? 1.2 : 1.) * smoothstep(0., .6, uLow), w = mix(.0015, .0044, r.z * r.z); vec2 in_ = -root / max(length(root), .01), dir = normalize(in_ * mix(-.3, 1.5, q.x) + vec2(-in_.y, in_.x) * (q.y - .5) * 2.4), wind = gust(root, uTime);
  float lean = mix(.04, .62, q.z * q.z) * (ear ? .4 : 1.); vec2 off = (dir * lean * h * (u * u + .35 * u * u * u) + (wind * .55 + vec2(-dir.y, dir.x) * sin(uTime * (1.7 + 2. * s.y) + ang) * .03) * h * u * u);
  float y = h * (u - lean * lean * .5 * u * u * u); vec3 p = vec3(root.x + off.x, y, root.y + off.y), T = normalize(vec3(dir.x * lean * 2. * u, 1. - lean * lean * u * u, dir.y * lean * 2. * u)), E = normalize(uEye - p); float turn = ang * 3.; vec3 S = vec3(cos(turn), 0., sin(turn)), F = normalize(cross(T, E)); S = normalize(mix(S, F * sign(dot(S, F) + 1e-4), ear ? 1. : .55));
  float near = length(p - uEye), blur = near * uPx * .8 + .0017 * smoothstep(.55, .12, near), half_ = ear ? .155 * h * .62 : w * (1. - pow(u, 3.)) * (.75 + .9 * u * (1. - u)) + .0002;
  p += S * side * (ear ? half_ : half_ + blur); vPos = p; vNrm = normalize(normalize(cross(S, T)) + S * side * .4); vAt = vec4(side * (half_ + blur), half_, blur, u); vSelf = vec4(r.z, s.y, s.z, ear ? 1. : 0.); vTop = smoothstep(.07, .20, near) * smoothstep(.05, .35, uLow) * shade(p);
  vUv = vec2(.125 * (floor(s.y * 3.999) + .5 + side * .485), .996 - u * .49); gl_Position = uLow < .05 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
const WISP_FRAG = COMMON + /* glsl */`
in vec3 vPos; in vec3 vNrm; in vec4 vAt; flat in vec4 vSelf; in vec2 vUv; in float vTop; uniform sampler2D tGrass; layout(location = 0) out vec4 outColor;
void main() {
  vec3 rd = normalize(vPos - uEye), N = normalize(vNrm); if (!gl_FrontFacing) N = -N; float u = vAt.w, x = vAt.x / max(vAt.y, 1e-4), sun = mix(.10, 1., smoothstep(.15, .5, vPos.y)), cover; vec3 a;
  if (vSelf.w > .5) { vec4 t = textureLod(tGrass, vUv, 1.3); cover = t.a; a = t.rgb * .5; }
  else { cover = smoothstep(vAt.y + vAt.z, max(vAt.y - vAt.z, 0.), abs(vAt.x)) * min(1., (vAt.y + .0006) / vAt.z * 2.2) * smoothstep(1., .90, u); a = mix(vec3(.050, .098, .020), vec3(.110, .165, .030), vSelf.x); a = mix(a, vec3(.36, .27, .125), max(step(.94, vSelf.y), smoothstep(.75, 1., u) * vSelf.z * .7)); a *= 1. - .22 * exp(-x * x * 60.) - .10 * (.5 + .5 * cos(x * 22.)); }
  outColor = vec4(grassLight(a, N, rd, sun, .9, vSelf.w > .5 ? .2 : .8), cover * vTop);
}`;

// ------------------------------------------------------------------ geometry and pictures
/** One square's worth of things: (across, along, number of the thing). Blades end in a point, tufts do not. */
function square(n, seg, blade) {
  const pos = [], idx = []; for (let k = 0; k < n; k++) {
    const b = pos.length / 3; for (let i = 0; i <= seg; i++) { const u = i / seg; if (blade && i === seg) pos.push(0, 1, k); else pos.push(blade ? -1 : -.5, u, k, blade ? 1 : .5, u, k); }
    for (let i = 0; i < seg; i++) { const a = b + i * 2; if (blade && i === seg - 1) idx.push(a, a + 1, a + 2); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); g.instanceCount = 0; return g;
}
/** Rings around the eye, closer together near it, out to where the mist has taken everything. */
function disc(sectors = 112, rings = 62, out = 5200) {
  const pos = [0, 0, 0], idx = []; for (let i = 1; i <= rings; i++) { const r = .8 * (Math.pow(out / .8, (i - 1) / (rings - 1))); for (let j = 0; j < sectors; j++) { const a = (j + (i % 2) * .5) / sectors * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); } }
  for (let j = 0; j < sectors; j++) idx.push(0, 1 + (j + 1) % sectors, 1 + j);
  for (let i = 1; i < rings; i++) for (let j = 0; j < sectors; j++) { const a = 1 + (i - 1) * sectors, b = a + sectors, o = i % 2, k = (j + 1) % sectors; if (o) idx.push(a + j, a + k, b + j, a + k, b + k, b + j); else idx.push(a + j, a + k, b + k, a + j, b + k, b + j); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); return g;
}
/** Four kinds of smooth noise that repeat, spread so that each covers 0..1 with its middle at .5. */
function noise(n = 256) {
  const out = new Uint8Array(n * n * 4), f = new Float32Array(n * n); for (let c = 0; c < 4; c++) {
    f.fill(0); let amp = 1; for (let o = 0; o < 6; o++) {
      const p = 4 << o, r = rng(911 + c * 31 + o), g = Float32Array.from({ length: p * p }, () => r()), k = p / n;
      for (let y = 0; y < n; y++) { const v = y * k, iy = v | 0, fy = v - iy, sy = fy * fy * (3 - 2 * fy), a = (iy % p) * p, b = ((iy + 1) % p) * p; for (let x = 0; x < n; x++) { const u = x * k, ix = u | 0, fx = u - ix, sx = fx * fx * (3 - 2 * fx), i1 = (ix + 1) % p, t = g[a + ix] + (g[a + i1] - g[a + ix]) * sx, w = g[b + ix] + (g[b + i1] - g[b + ix]) * sx; f[y * n + x] += amp * (t + (w - t) * sy - .5); } }
      amp *= .52;
    }
    let s = 0; for (const v of f) s += v * v; s = Math.sqrt(s / f.length); for (let i = 0; i < f.length; i++) out[i * 4 + c] = Math.round(clamp(.5 + f[i] / s * .2) * 255);
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
async function picture(getAsset, name, { srgb = true, size = 0, repeat = false, mips = true, aniso = 1 } = {}) {
  const blob = new Blob([await getAsset('tex/' + name)], { type: 'image/webp' }), opt = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; if (size) Object.assign(opt, { resizeWidth: size[0], resizeHeight: size[1], resizeQuality: 'high' });
  let im; try { im = await createImageBitmap(blob, opt); } catch { im = await createImageBitmap(blob); }                                                                  // older Safari knows no options
  const t = new THREE.Texture(im); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mips; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
/** Until the tree has been planted: something dark of its size. */
function standIn() {
  const g = new THREE.Group(), m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'out vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `precision highp float; in vec3 vP; layout(location = 0) out vec4 o; ${FIELD_GLSL} void main() { vec3 q = vP - cameraPosition; float d = length(q); o = vec4(airBetween(vec3(.018, .024, .012), d, q / d), 1.); }` });
  const add = (geo, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.updateMatrix(); g.add(o); }; add(new THREE.CylinderGeometry(.22, .38, 5, 10), 0, 2.5, 0); add(new THREE.IcosahedronGeometry(4.2, 2), 0, 7.4, 0); add(new THREE.IcosahedronGeometry(2.9, 2), 2.3, 6.2, .6); add(new THREE.IcosahedronGeometry(2.8, 2), -2.4, 6.5, -.5);
  return { object: g, radius: .4, shadow: null, shadowRect: null, update() {}, dispose() { g.traverse(o => o.geometry?.dispose()); m.dispose(); } };
}

export class Field {
  static async load({ getAsset, renderer, shared, small = false }) {
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()), half = small ? [1024, 1024] : 0, soft = import('./tree.js').then(m => m.Tree.load({ getAsset, renderer, small })).catch(e => { console.warn('field: a stand-in for the tree,', e.message); return standIn(); });
    const [grass, ground, sky, skyT, tree] = await Promise.all([picture(getAsset, 'field_grass.webp', { aniso, size: small ? [1024, 512] : 0 }), picture(getAsset, 'field_ground.webp', { aniso, repeat: true, size: small ? [512, 512] : 0 }), picture(getAsset, 'field_sky.webp', { srgb: false, mips: false, size: half }), picture(getAsset, 'field_sky_t.webp', { srgb: false, mips: false, size: half }), soft]);
    return new Field({ renderer, shared, tree, grass, ground, sky, skyT });
  }
  constructor({ renderer, shared, tree, grass, ground, sky, skyT }) {
    this.shared = shared; this.kept = null; this.own = [grass, ground, sky, skyT]; this.plant = tree; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.clear = new THREE.Color(.75, .62, .50);
    this.spawn = { x: 0, z: 0, yaw: 0 }; this.tree = new THREE.Vector3(...TREE); this.look = { exposure: .86, bloom: .085, vignette: .30, grain: .45, aberration: .0010, auto: .55, tint: [1, 1, 1] };
    this.world = { clearance: (x, z) => Math.hypot(x - this.tree.x, z - this.tree.z) - tree.radius };
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true; const ns = noise(); this.own.push(white, ns); const r = tree.shadowRect || [-1, -1, 1, 1], u = v => ({ value: v });
    this.u = { uTime: u(0), uEye: u(new THREE.Vector3(0, 1.62, 0)), uFeet: u(new THREE.Vector3()), uLow: u(0), uPx: u(.0015), tNoise: u(ns), tShade: u(tree.shadow || white), uShadeRect: u(new THREE.Vector4(...r)) };
    const mat = (v, f, extra = {}, opt = {}) => { const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: v, fragmentShader: f, uniforms: { ...this.u, ...extra }, ...opt }); this.own.push(m); return m; };
    const add = (geo, m, layer, order, name) => { const o = new THREE.Mesh(geo, m); o.name = name; o.frustumCulled = false; o.matrixAutoUpdate = false; o.layers.set(layer); o.renderOrder = order; this.own.push(geo); this.scene.add(o); return o; };
    this.rings = RINGS.map((d, i) => {
      const geo = square(d.n, d.seg, d.blade), span = Math.ceil(d.to[1] * 1.3 * 1.02 / d.cell) + 1, off = []; for (let x = -span; x <= span; x++) for (let z = -span; z <= span; z++) { const l = Math.hypot(x, z); if (l <= span + .8) off.push([x, z, l]); } off.sort((a, b) => a[2] - b[2]);
      const at = new THREE.InstancedBufferAttribute(new Float32Array(Math.min(off.length, 900) * 2), 2); at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aCell', at);
      const m = mat(d.blade ? BLADE_VERT : TUFT_VERT, d.blade ? BLADE_FRAG : TUFT_FRAG, { uCell: u(d.cell), uRing: u(new THREE.Vector4()), uWide: u(1), ...(d.blade ? {} : { uStalks: u(d.stalks), tGrass: u(grass) }) }, { side: THREE.DoubleSide });
      return { ...d, off, at, geo, m, mesh: add(geo, m, LAYER.WORLD, i, 'grass' + i) };
    });
    this.ground = add(disc(), mat(GROUND_VERT, GROUND_FRAG, { tGround: u(ground) }), LAYER.WORLD, 6, 'ground');
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.sky = add(tri, mat(SKY_VERT, SKY_FRAG, { tSky: u(sky), tSkyT: u(skyT) }, { depthWrite: false }), LAYER.WORLD, 9, 'sky');
    const many = n => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aId', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1)); g.instanceCount = n; return g; };
    this.mist = add(many(44), mat(MIST_VERT, MIST_FRAG, { tSceneDepth: shared.tSceneDepth }, { transparent: true, depthWrite: false, depthTest: false }), LAYER.GLASS, 1, 'mist');
    this.motes = add(many(90), mat(MOTE_VERT, MOTE_FRAG, { tSceneDepth: shared.tSceneDepth }, { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }), LAYER.GLASS, 2, 'motes');
    const strip = new THREE.InstancedBufferGeometry(), sp = [], si = []; for (let i = 0; i <= 14; i++) { sp.push(-1, i / 14, 0, 1, i / 14, 0); if (i) si.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2); } strip.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sp), 3)); strip.setIndex(si); strip.setAttribute('aId', new THREE.InstancedBufferAttribute(Float32Array.from({ length: WISPS }, (_, i) => i), 1)); strip.instanceCount = WISPS;
    this.wisps = add(strip, mat(WISP_VERT, WISP_FRAG, { tGrass: u(grass) }, { transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }), LAYER.GLASS, 3, 'wisps');
    tree.object.position.copy(this.tree); tree.object.updateMatrix(); tree.object.updateMatrixWorld(true); this.scene.add(tree.object);
    this.frustum = new THREE.Frustum(); this.m = new THREE.Matrix4(); this.ball = new THREE.Sphere(); this.setQuality('high'); this.scene.onBeforeRender = (r, _, cam) => this.sow(r, cam);
  }
  setQuality(tier) {
    const q = TIERS[tier] || TIERS.high; this.tier = tier; for (const g of this.rings) { const k = g.from[1] < 0 ? 1 : q.reach; g.m.uniforms.uRing.value.set(g.from[0] * k, g.from[1] * k, g.to[0] * q.reach, g.to[1] * q.reach); g.m.uniforms.uWide.value = (g.wide || 1) * q.wide; g.geo.setDrawRange(0, g.geo.index.count / g.n * Math.round(g.n * q.amount)); g.far = g.to[1] * q.reach * 1.02; g.near = g.from[0] * k - .6; }
    this.motes.geometry.instanceCount = q.motes;
  }
  /** Which squares can be seen: asked when the picture is taken, with the very camera that takes it. */
  sow(r, cam) {
    if (!cam.isPerspectiveCamera || !(cam.layers.mask & 1)) return; const e = cam.matrixWorld.elements, eye = this.u.uEye.value.set(e[12], e[13], e[14]), h = r.getRenderTarget()?.height || r.domElement.height; this.u.uPx.value = 2 / (cam.projectionMatrix.elements[5] * h);
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const g of this.rings) {
      const c = g.cell, cx = Math.floor(eye.x / c), cz = Math.floor(eye.z / c), a = g.at.array, R = c * .71, top = a.length / 2; let n = 0;
      for (const [dx, dz, l] of g.off) { if ((l - 1.5) * c > g.far) break; const x = (cx + dx + .5) * c, z = (cz + dz + .5) * c, d = Math.hypot(x - eye.x, z - eye.z); if (d - R > g.far || d + R < g.near) continue; this.ball.center.set(x, .3, z); this.ball.radius = R + .7; if (!this.frustum.intersectsSphere(this.ball)) continue; if (n === top) break; a[n * 2] = cx + dx; a[n * 2 + 1] = cz + dz; n++; }
      g.geo.instanceCount = n; g.mesh.visible = n > 0; g.at.needsUpdate = true;
    }
  }
  enter() { const s = this.shared; if (this.kept) return; this.kept = { fog: s.uFogDensity.value, mirror: s.uMirrorOn.value, pt: s.uPt.value.map(v => v.w) }; this.hush(); }
  hush() { const s = this.shared; s.uFogDensity.value = 0; s.uMirrorOn.value = 0; for (const p of s.uPt.value) p.w = 0; }
  leave() { const s = this.shared, k = this.kept; if (!k) return; s.uFogDensity.value = k.fog; s.uMirrorOn.value = k.mirror; s.uPt.value.forEach((p, i) => { p.w = k.pt[i]; }); this.kept = null; }
  update(dt, { time, camera, player, calm = false, eye = 1.62 }) {
    const u = this.u; u.uTime.value = time; if (player) u.uFeet.value.copy(player); u.uLow.value = 1 - clamp((eye - .25) / .85); this.wisps.visible = u.uLow.value > .05; if (this.kept) this.hush(); this.plant.update({ time, camera, calm });
  }
  dispose() { this.leave(); this.plant.dispose?.(); for (const o of this.own) o.dispose(); this.scene.clear(); }
}
