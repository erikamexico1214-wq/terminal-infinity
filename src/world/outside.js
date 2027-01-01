// What the windows look out on: an endless apron in the rain, four and a half metres below the floor.
//
// Nothing here is baked. Three ideas carry the picture: the sky is one function that everything far away fades into; the wet
// ground finds its reflections analytically (lamps through a microfacet lobe, which draws the long vertical streaks by itself,
// lit window bands and parked aircraft by following the mirrored ray); and the pier across the apron is a flat pane of glass
// with a room traced behind it. Everything is seeded from its own cell and follows the player in whole cells, so nothing moves
// or pops while it can be seen. Stands sit at the odd cells: x = 24 + 48 k, clear of the bridges at x = 192 k.
import * as THREE from 'three';
import { hash01 } from '../core/rng.js';
import { readTpak } from '../core/tpak.js';
import { unpackMesh } from './library.js';

const CELL = 24, PIER = 96, SPAN = 8, GROUND = -4.5, WALL = 12.08, HALF = 48 - WALL, NL = 14, BW = 32, BH = 4, PITCH = .533;
const mod = (a, n) => ((a % n) + n) % n, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const SODIUM = [1, .56, .20], HALIDE = [.74, 1, .84], AMBER = [1, .42, .06];
const LAMP_Y = 10.2, LAMP_POWER = 420;                       // height of the floodlights, and their intensity in W/sr of our units
/** Code of a surface, stored in the alpha of its colour. */
const PAINT = 0, METAL = 1, GLOW = 2, CABIN = 3, GLAZING = 4, LAMP = 6, RUBBER = 7;

const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
#define PI 3.14159265
#define NL ${NL}
uniform float uTime; uniform float uFlash; uniform float uRain; uniform float uFrame; uniform vec4 uLamp[NL]; uniform vec3 uLampCol[NL]; uniform sampler2D tBays;
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h12(i), h12(i + vec2(1., 0.)), f.x), mix(h12(i + vec2(0., 1.)), h12(i + 1.), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; } return s; }
/** Rain and city light on the horizon: the colour that distance turns into. */
vec3 haze(vec3 d) {
  float e = max(d.y, 0.), az = .85 + .30 * d.x + .12 * d.z;
  return vec3(.050, .0265, .0105) * exp(-e * 7.) * az + vec3(.0085, .0140, .0110) * exp(-e * 2.) + vec3(.0018, .0027, .0036) + uFlash * vec3(.10, .13, .19) * exp(-e * 1.5);
}
float clear(float dist) { float k = dist / 128.; k *= k; return exp(-k * k); }
vec3 far(vec3 c, vec3 d, float dist) { return mix(haze(d), c, clear(dist)); }
vec4 bay(int i, int a) { return texelFetch(tBays, ivec2(i & ${BW - 1}, a & ${BH - 1}), 0); }
const vec3 BAND = vec3(.30, .275, .225);
/** The amber lamps on vehicles turn; everything else shines all round. */
vec3 lampCol(int i, vec3 L) { vec3 c = uLampCol[i]; if (uLamp[i].w >= 0.) { float a = uLamp[i].w; vec2 q = L.xz / max(length(L.xz), 1e-3); float k = max(-dot(q, vec2(cos(a), sin(a))), 0.); k *= k; k *= k; c *= .06 + 1.6 * k * k; } return c; }
`;

const WET = /* glsl */`
float puddles(vec2 p) { return smoothstep(.43, .55, fbm(p * .085) + .12 * (vn(p * .9) - .5)); }
/** Beckmann lobe in slope space. m = rms slope of the water film. Seen at a flat angle it becomes a tall streak. */
float lobe(vec3 V, vec3 L, vec2 ns, float m) { vec3 H = L - V; float hy = max(H.y, 1e-3); vec2 s = H.xz / hy - ns; float c2 = 1. / (1. + dot(H.xz, H.xz) / (hy * hy)); return exp(-dot(s, s) / (m * m)) / (PI * m * m * c2 * c2); }
`;

// ------------------------------------------------------------------ sky
const SKY_VERT = /* glsl */`out vec3 vDir; void main() { vec4 q = inverse(projectionMatrix) * vec4(position.xy, 1., 1.); vDir = transpose(mat3(viewMatrix)) * (q.xyz / q.w); gl_Position = vec4(position.xy, 1., 1.); }`;
const SKY_FRAG = COMMON + /* glsl */`
in vec3 vDir; layout(location = 0) out vec4 outColor;
void main() {
  vec3 d = normalize(vDir), c = haze(d); vec2 p = d.xz / (max(d.y, 0.) + .13);
  float n = fbm(p * .55 + uTime * vec2(.010, .004)), n2 = fbm(p * 1.7 - uTime * vec2(.006, .013) + n * 1.3), k = smoothstep(.28, .72, n * .7 + n2 * .35);
  c *= .70 + 1.30 * k; c += uFlash * vec3(.34, .42, .62) * k * k * smoothstep(-.4, .7, sin(p.x * .7 + 1.3) * .5 + .5 * d.y);      // lightning stays inside the cloud
  outColor = vec4(max(c, vec3(0.)), 400.);
}`;

// ------------------------------------------------------------------ the apron
const GROUND_VERT = /* glsl */`uniform vec2 uOrigin; out vec3 vPos; void main() { vPos = vec3(position.x + uOrigin.x, ${GROUND.toFixed(1)}, position.z + uOrigin.y); gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.); }`;
const GROUND_FRAG = COMMON + WET + /* glsl */`
in vec3 vPos; layout(location = 0) out vec4 outColor;
float edge(float x) { return .5 + .5 * x / (1. + abs(x)); }
float ln(float d, float w, float f) { return clamp((w - abs(d)) / f + .5, 0., 1.) * min(1., 2. * w / f); }                     // a painted line that keeps its weight when it gets thinner than a pixel
float band(float x, int a, float s) { float u = x / 24., k = floor(u), f = smoothstep(.25, .75, u - k); vec4 p = bay(int(k), a), q = bay(int(k) + 1, a); return s > 0. ? mix(p.g, q.g, f) : mix(p.r, q.r, f); }
vec2 ring(vec2 p, float t) { vec2 g = floor(p), f = fract(p) - .5; float h = h12(g), c = t * (1.1 + .5 * h) + h * 7., ph = fract(c); vec2 q = f - (vec2(h12(g + floor(c) + 3.1), h12(g - floor(c) + 8.7)) - .5) * .5; float d = length(q), w = d - ph * .30; return q / max(d, .02) * sin(w * 52.) * exp(-abs(w) * 26.) * (1. - ph) * smoothstep(.34, .2, d); }
/** The mirrored ray against a parked fuselage: how much of it is hit, and at which height above the ground. */
float hull(vec3 o, vec3 R, float cx, float s, out float h) {
  vec3 q = vec3(o.x - cx, 0., o.z - s * 13.), inv = 1. / (R + vec3(R.x < 0. ? -1e-4 : 1e-4, 1e-4, R.z < 0. ? -1e-4 : 1e-4)), b = vec3(1.85, 2.0, 16.6), t0 = (-b - q + vec3(0., 3.8, 0.)) * inv, t1 = (b - q + vec3(0., 3.8, 0.)) * inv, lo = min(t0, t1), hi = max(t0, t1);
  float n = max(lo.x, max(lo.y, lo.z)), f = min(hi.x, min(hi.y, hi.z)); h = R.y * max(n, 0.); return smoothstep(0., .8, f - max(n, 0.));
}
void main() {
  vec3 V = vPos - cameraPosition; float dist = length(V); V /= dist; vec2 p = vPos.xz, fw = max(fwidth(p), vec2(1e-3)); float ap = floor(p.y / 96.), zc = p.y - ap * 96. - 48., az = abs(zc); int a = int(ap);
  if (az > ${(HALF + .3).toFixed(2)}) { outColor = vec4(vec3(.002), dist); return; }
  // ---- what it is made of
  float pud = puddles(p), n2 = vn(p * .9), n3 = mix(.5, vn(p * 19.) * .6 + vn(p * 47.) * .4, smoothstep(40., 8., dist)); vec2 jd = abs(fract(p / 7.5) - .5) * 7.5; float joint = max(ln(jd.x, .022, fw.x), ln(jd.y, .022, fw.y)), slabs = h12(floor(p / 7.5 + .5));
  vec3 alb = vec3(.050, .049, .046) * (.62 + .30 * slabs + .5 * n2) * (.55 + .9 * n3) * (1. - .6 * joint); float cell = floor(p.x / 48.), sx = p.x - cell * 48. - 24., wear = smoothstep(.12, .55, vn(p * 2.3) * .6 + n3 * .5);
  float yel = max(ln(sx, .10, fw.x) * step(az, 30.), ln(zc, .10, fw.y)); yel = max(yel, ln(az - 25.6, .10, fw.y) * step(abs(sx), 1.3)); yel = max(yel, ln(length(vec2(abs(sx) - 9., az - 9.)) - 9., .08, max(fw.x, fw.y)) * step(az, 9.) * step(abs(sx), 9.));
  float whi = max(ln(az - 31.3, .07, fw.y), ln(az - 35.1, .07, fw.y) * .8), red = ln(abs(sx) - 19.2, .08, fw.x) * step(11., az) * step(az, 31.3); whi = max(whi, ln(az - 33.2, .05, fw.y) * step(.5, fract(p.x / 4.)));
  alb = mix(alb, vec3(.46, .27, .03), yel * wear); alb = mix(alb, vec3(.42), whi * wear * .9); alb = mix(alb, vec3(.36, .05, .03), red * wear);
  // ---- its surface: a rough film of water with standing puddles
  float near = smoothstep(30., 5., dist), m = mix(.118, .032, pud) + .012 * smoothstep(10., 90., dist); vec2 ns = (vec2(vn(p * 5.3), vn(p * 5.3 + 41.)) - .5) * mix(.10, .012, pud); ns += (ring(p * 2.3, uTime) + ring(p * 3.7 + 5.5, uTime * 1.13)) * near * uRain * mix(.05, .16, pud);
  vec3 N = normalize(vec3(ns.x, 1., ns.y)), R = reflect(V, N); R.y = max(R.y, .004); float nv = max(-dot(N, V), .02), F = (.02 + .98 * pow(1. - nv, 5.)) * mix(.75, 1., pud);
  // ---- light arriving
  vec3 dif = vec3(.030, .026, .020) + uFlash * vec3(.5, .6, .9), spec = vec3(0.);
  for (int i = 0; i < NL; i++) { vec3 L = uLamp[i].xyz - vPos; float d2 = dot(L, L), id = inversesqrt(d2 + 1e-3); L *= id; vec3 C = lampCol(i, L) / (d2 + 6.); dif += C * max(L.y, 0.); spec += C * lobe(V, L, ns, m); }
  dif += BAND * (band(p.x, a, 1.) * exp(-(36. - zc) * .10) + band(p.x, a, -1.) * exp(-(36. + zc) * .10)) * 1.5;
  // ---- parked aircraft: their shade, and later their place in the reflection
  float pl = bay(int(cell) * 2 + 1, a).b, occ = 1.;
  if (pl != 0.) { vec2 q = vec2(sx, zc * pl - 13.); float f = exp(-q.x * q.x / 7.) * smoothstep(19., 13., abs(q.y)), w = smoothstep(17.5, 13., abs(q.x)) * exp(-pow((q.y - .5 + abs(q.x) * .42) / 3., 2.)); occ = 1. - .82 * max(f, .8 * w); }
  dif *= occ;
  // ---- the mirrored ray: facade, lit band, roof line, sky
  float s = R.z >= 0. ? 1. : -1., t = min(max(s * ${HALF.toFixed(2)} - zc, 0.) * s / (abs(R.z) < 1e-3 ? s * 1e-3 : R.z), 500.), h = R.y * t, sig = t * m * .9 + .22, xh = vPos.x + R.x * t, vis = clear(t + dist);
  float lit = edge((h - 4.5) / sig) - edge((h - 8.) / sig), up = edge((h - 9.5) / sig), bars = 1. - .45 * smoothstep(.72, .95, cos(xh * PI)) * exp(-sig * abs(R.x) * 2.) , door = exp(-pow((mod(xh, 24.) - 3.) / (.5 + sig * .15), 2.)) * exp(-pow((h - 2.9) / (.4 + sig), 2.)) / (1. + sig);
  vec3 wall = vec3(.0065, .006, .0052) + BAND * band(xh, a, s) * lit * bars * 2.4 + vec3(1., .52, .17) * door * 1.4, refl = mix(haze(R), mix(wall, haze(R), up), vis);
  float jit = (h12(gl_FragCoord.xy + mod(uFrame, 32.) * 5.7) - .5) * m * 1.2; vec3 Rj = normalize(R + vec3(0., jit * .7, 0.)); Rj.y = max(Rj.y, .004);
  for (int k = 0; k < 2; k++) {                                                                                             // this stand's aircraft and the next one the ray runs into
    float c2 = cell + float(k) * (R.x < 0. ? -1. : 1.), who = bay(int(c2) * 2 + 1, a).b; if (who == 0.) continue; float hh, hit = hull(vec3(p.x, 0., zc), Rj, c2 * 48. + 24., who, hh); if (hit <= 0.) continue;
    float win = exp(-pow((hh - 4.42) / (.20 + sig * .25), 2.)) / (1. + sig * .8); vec3 skin = vec3(.020, .018, .015) * (.5 + .16 * hh) + vec3(1., .82, .58) * win * .55; refl = mix(refl, skin, hit); break;
  }
  vec3 c = alb * dif / PI + refl * F + min(spec * F * .16 / nv, vec3(5.)) * mix(1., occ, .5);
  c = far(c, V, dist); if (any(isnan(c)) || any(isinf(c))) c = vec3(0.); outColor = vec4(clamp(c, vec3(0.), vec3(20.)), dist);
}`;

// ------------------------------------------------------------------ everything that stands on it
const SOLID_VERT = /* glsl */`
in vec4 aCol; in vec3 aExt; in vec4 iData; uniform highp sampler2D tBays;
out vec3 vPos; out vec3 vNrm; out vec3 vExt; out vec3 vCol; out vec2 vBand; out vec3 vLoc; flat out int vCode; flat out vec4 vData;
void main() {
  vec4 w = instanceMatrix * vec4(position, 1.); vPos = w.xyz; vNrm = mat3(instanceMatrix) * normal; vExt = aExt; vCol = aCol.rgb * aCol.rgb; vCode = int(aCol.a * 255. + .5); vData = iData; vLoc = position;
  vBand = texelFetch(tBays, ivec2(int(iData.x) & ${BW - 1}, int(iData.y) & ${BH - 1}), 0).rg; gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SOLID_FRAG = COMMON + /* glsl */`
in vec3 vPos; in vec3 vNrm; in vec3 vExt; in vec3 vCol; in vec2 vBand; in vec3 vLoc; flat in int vCode; flat in vec4 vData; layout(location = 0) out vec4 outColor;
uniform vec4 uHole; uniform float uPower;
float seg(vec2 p, vec2 a, vec2 b, float r) { vec2 q = p - a, e = b - a; return length(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.)) - r; }
/** Somebody standing at the window with their arms at their sides, about 1.72 m tall. */
float person(vec2 p, float k) {
  p.y /= .94 + .1 * k; float d = length((p - vec2(0., 1.60)) * vec2(1.22, 1.)) - .115; d = min(d, seg(p, vec2(0., 1.40), vec2(0., 1.52), .052)); vec2 q = vec2(abs(p.x), p.y);
  float w = mix(.150, .195, smoothstep(.95, 1.36, p.y)) + (k > .5 ? .045 * smoothstep(1.1, .55, p.y) : 0.), torso = max(q.x - w, max(k > .5 ? .52 - p.y : .84 - p.y, p.y - 1.42 + q.x * .22)); d = min(d, torso);
  d = min(d, seg(q, vec2(.195, 1.33), vec2(.235, .80), .043)); return min(d, seg(q, vec2(.082, .86), vec2(.092, .03), .068));
}
/** A departure hall behind the pane. p = place on the pane in this bay, d = direction into the building (z = depth). */
vec3 hall(vec2 p, vec3 d, vec4 id, float g) {
  vec2 k = d.xy / max(d.z, .06); float seed = h12(id.xy + id.z * 7.7), pane = floor(p.x * .5), px = max(fwidth(p.x), 1e-3); vec3 c;
  { vec2 q = p + k * 23.; c = vec3(.045, .050, .046) * smoothstep(.05, .11, abs(mod(q.x + 1., 2.) - 1.)) + vec3(.20, .22, .19) * (exp(-pow((q.y - 2.9) / .10, 2.)) + .6 * exp(-pow((q.y - 2.2) / .07, 2.))); }                                    // far windows, with the tubes mirrored in them
  if (k.y > 1e-4) { float t = (3.5 - p.y) / k.y; if (t < 22.) { float X = p.x + k.x * t; c = t > 6.8 && t < 17.2 ? vec3(.62, .66, .58) : vec3(.40, .42, .38) + 1.6 * step(abs(mod(X, 6.) - 3.), .6) * step(abs(mod(t, 3.4) - 1.7), .3); } }
  else if (k.y < -1e-4) { float t = -p.y / k.y; if (t < 22.) c = mix(vec3(.050, .056, .060), vec3(.26, .27, .24), smoothstep(7., 7.6, t) * smoothstep(17., 16.4, t)); }
  { vec2 q = p + k * 17.7; float x = abs(mod(q.x, 12.) - 6.); if (x < .35) c = vec3(.19, .20, .18) * (.45 + .55 * sqrt(1. - x * x / .1226)); }
  { vec2 q = p + k * 12.; float b = h12(vec2(floor((q.x + 12.) / 8.), seed * 91.)); vec2 r = vec2(mod(q.x + 12., 8.) - 4., q.y - 1.35); if (b > .62 && abs(r.x) < .62 && abs(r.y) < .92) c = (b > .81 ? vec3(.50, .62, .66) : vec3(.72, .52, .34)) * (.7 + .5 * vn(r * 3. + b * 50.)); }                  // light boxes along the walkway
  { vec2 q = p + k * 9.; if (seed > .45 && abs(q.x - (seed - .7) * 16.) < 2.6 && abs(q.y - 2.93) < .20) c = vec3(.95, .60, .06) * (abs(q.y - 2.93) < .07 && abs(fract(q.x * 1.7) - .5) < .3 ? .15 : .9); }
  { vec2 q = p + k * 6.3; float x = abs(mod(q.x, 12.) - 6.); if (x < .35) c = vec3(.30, .31, .28) * (.35 + .65 * sqrt(1. - x * x / .1226)); }
  c += mix(vec3(.10, .095, .08), vec3(.24, .235, .20), smoothstep(.2, 3.4, p.y));                                                 // light hanging in the air and on dirty glass
  { vec2 q = p + k * 2.4; float u = mod(q.x + seed * 5., 6.), s = step(.4, u) * step(u, 5.2), y = .80 + .02 * sin(q.x * 10.5); if (s > .5 && q.y < y && q.y > .36 && abs(fract(u / .6) - .5) < .44) c = vec3(.020, .021, .022); else if (s > .5 && q.y <= .36 && abs(mod(u, 2.4) - 1.2) < .03) c = vec3(.03); }
  float bl = h12(vec2(pane + id.x * 12., id.y * 3. + id.z)); if (bl > .84 && p.y > 3.5 - 2.6 * (bl - .80) * 5.) c = vec3(.17, .165, .14) * (.9 + .1 * sin(p.y * 90. * step(px, .01)));                                                                                                       // a blind that stayed down
  if (id.w > -50.) { vec2 q = p + k * .7 - vec2(id.w, 0.); float e = person(q, h12(id.xy + 4.4)), aa = max(px, .008), rim = smoothstep(-.05, 0., e); c = mix(c, vec3(.010, .0105, .011) + .035 * rim * smoothstep(.3, 1.7, q.y), smoothstep(aa, -aa, e)); }
  c *= 1. - .8 * smoothstep(.035 + px, .035, abs(p.y - 2.62)); c *= smoothstep(.10, .14, p.y); return c * g * vec3(1.08, .94, .75);
}
void main() {
  vec3 V = cameraPosition - vPos; float dist = length(V); V /= dist; vec3 N = normalize(vNrm), c;
  if (abs(vPos.x - uHole.x) < uHole.w && abs(vPos.z - uHole.y) < uHole.z && vPos.y > -1. && vPos.y < 4.2) discard;                                       // doorways with a real hall behind them
  vec3 R = reflect(-V, N), env = haze(R) * (R.y > 0. ? 1. : .35); float nv = max(dot(N, V), .02), F = .04 + .96 * pow(1. - nv, 5.);
  if (vCode == ${GLOW}) c = vCol * 3.;
  else if (vCode == ${LAMP}) c = vCol * 20. * uPower;
  else if (vCode == ${GLAZING}) { float s = vData.z; vec3 d = vec3(V.x * s, -V.y, abs(V.z)); vec2 p = vec2(vLoc.x, vPos.y); c = hall(p, d, vData, s > 0. ? vBand.g : vBand.r) * (.86 + .14 * vn(vec2(p.x * 7., p.y * .8 + uTime * .3))) + env * F * .8; }
  else {
    float ao = vExt.x; vec3 dif = mix(vec3(.026, .021, .015), vec3(.019, .021, .019), N.y * .5 + .5) * ao, spec = vec3(0.); dif += uFlash * vec3(.10, .12, .18) * (N.y * .5 + .5) * ao; float gl = vCode == ${METAL} ? 34. : vCode == ${RUBBER} ? 8. : 70.;
    dif += BAND * (vBand.g * max(N.z, 0.) + vBand.r * max(-N.z, 0.)) * .16 * ao * smoothstep(-7., 1., vPos.y);
    for (int i = 0; i < NL; i++) { vec3 L = uLamp[i].xyz - vPos; float d2 = dot(L, L); L *= inversesqrt(d2 + 1e-3); vec3 C = lampCol(i, L) / (d2 + 6.); float nl = dot(N, L); dif += C * max(nl * .94 + .06, 0.) * (.35 + .65 * ao) / PI; spec += C * pow(max(dot(N, normalize(L + V)), 0.), gl) * step(0., nl); }
    c = vCol * dif * (vCode == ${METAL} ? .45 : 1.);
    if (vCode == ${CABIN}) { float k = floor(vExt.y / ${PITCH} + .5), h = h12(vec2(k + 3., vData.w * 97.)); vec2 q = abs(vec2(vExt.y - k * ${PITCH}, vExt.z)); float in_ = smoothstep(.135, .110, q.x) * smoothstep(.185, .155, q.y); c = mix(vec3(.6) * dif, vec3(1., .80, .54) * (h < .24 ? .05 : .55 + .75 * h) * (vData.w > .22 ? 1. : .06), in_); }
    c += (vCode == ${METAL} ? vCol : vec3(1.)) * (env * (vCode == ${METAL} ? mix(.8, 1., F) : F) * mix(.4, 1., ao) + spec * (vCode == ${RUBBER} ? .1 : .55));
  }
  c = far(c, -V, dist); if (any(isnan(c)) || any(isinf(c))) c = vec3(0.); outColor = vec4(clamp(c, vec3(0.), vec3(24.)), dist);
}`;

// ------------------------------------------------------------------ points of light, their streaks on the ground, and rain
const SPRITE_VERT = /* glsl */`
in vec4 iPos; in vec4 iCol; out vec2 vQ; flat out vec4 vC; flat out float vSize; flat out float vCore; out float vDist; uniform float uTime; uniform float uPower;
void main() {
  vec4 c = viewMatrix * vec4(iPos.xyz, 1.); float d = length(c.xyz), r = iPos.w, px = max(1., d * .0024 / (r * .06)); vC = iCol; vSize = r; vDist = d; vCore = r > 2. ? .045 : .075;
  float ph = fract(uTime * .55 + iCol.a); if (iCol.a >= 0.) vC.rgb *= .02 + smoothstep(.0, .05, ph) * smoothstep(.22, .10, ph); else vC.rgb *= iCol.a < -1.5 ? uPower : 1.;
  c.xyz *= 1. - min(.5, r * .3) / max(d, 1.); vQ = position.xy; c.xy += position.xy * r * (r > 2. ? 1. : px); vC.rgb /= r > 2. ? 1. : px; gl_Position = projectionMatrix * c;
}`;
const SPRITE_FRAG = COMMON + /* glsl */`
in vec2 vQ; flat in vec4 vC; flat in float vSize; flat in float vCore; in float vDist; layout(location = 0) out vec4 outColor;
void main() {
  float r = length(vQ), f = max(1. - r, 0.), k; f *= f;
  if (vSize > 2.) { float wet = .55 + .9 * vn(vec2(vQ.x * 34. + vQ.y * 7., vQ.y * 3.2 + uTime * 9.)) * vn(vec2(vQ.x * 15. + vQ.y * 3., vQ.y * 1.5 + uTime * 6.) + 7.); k = f * (.050 / (r * r * 5. + .030) * .16 + .035) * wet; }                     // the glow of wet air, with the rain drawn in it
  else k = smoothstep(vCore * 1.6, vCore * .6, r) * 3. + f * .06 / (r * 9. + .25);
  outColor = vec4(max(vC.rgb * k * clear(vDist), vec3(0.)), 0.);
}`;
const STREAK_VERT = /* glsl */`
in vec4 iPos; in vec4 iCol; out vec3 vPos; flat out vec4 vL; flat out vec4 vC;
void main() {
  vec2 d = cameraPosition.xz - iPos.xz; float D = max(length(d), .1); d /= D; float len = min(D * .5, 16.) * step(iPos.w, 2.); vPos = vec3(iPos.x, ${(GROUND + .015).toFixed(3)}, iPos.z); vPos.xz += d * (position.y * .5 + .5) * len + vec2(-d.y, d.x) * position.x * (.5 + D * .006); vL = iPos; vC = iCol; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
}`;
const STREAK_FRAG = COMMON + WET + /* glsl */`
in vec3 vPos; flat in vec4 vL; flat in vec4 vC; layout(location = 0) out vec4 outColor;
void main() {
  vec3 V = vPos - cameraPosition; float dist = length(V); V /= dist; vec3 L = vL.xyz - vPos; float d2 = dot(L, L); L *= inversesqrt(d2 + 1e-4); float pud = puddles(vPos.xz), m = mix(.150, .040, pud), nv = max(-V.y, .03), F = (.02 + .98 * pow(1. - nv, 5.)) * mix(.55, 1., pud);
  float k = lobe(V, L, vec2(0.), m) * F / (nv * (d2 + .05)) * .012; if (vC.a >= 0.) k = 0.; outColor = vec4(min(vC.rgb * k * clear(dist), vec3(2.5)), 0.);
}`;
const RAIN_VERT = /* glsl */`
#define NL ${NL}
uniform float uTime; uniform vec4 uLamp[NL]; uniform vec3 uLampCol[NL]; uniform highp sampler2D tBays; out vec2 vQ; out vec3 vC; out float vDist;
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  float id = float(gl_InstanceID); vec3 box = vec3(46., 15., 46.), h = vec3(h1(id + .1), h1(id + 57.3), h1(id + 113.7)), v = vec3(2.1, -10.5 - 2. * h.x, 1.3 * sin(id)), p = h * box + v * uTime; p = mod(p - cameraPosition, box) - .5 * box; p += cameraPosition; p.y += 1.;
  float ap = floor(p.z / 96.), dz = p.z - floor(p.z / 96. + .5) * 96., bx = abs(p.x - floor(p.x / 192. + .5) * 192.), i = p.x - floor(p.x / 384.) * 384., j = min(min(abs(i - 72.), abs(i - 240.)), min(abs(i - 264.), abs(i - 336.)));
  vec3 to = p - cameraPosition; float d = length(to); vDist = d;
  // dry: inside the piers, under the bridges' roofs, and in the one jet bridge that can be walked
  if (abs(dz) < 12.35 || (bx < 4.4 && p.y < 4.6) || (j < 2.6 && dz < 0. && dz > -46. && p.y < 4.) || d < 1.2) { gl_Position = vec4(2., 2., 2., 1.); vC = vec3(0.); vQ = vec2(0.); return; }
  vec3 c = vec3(.010, .010, .009); for (int k = 0; k < NL; k++) { vec3 L = uLamp[k].xyz - p; float d2 = dot(L, L); if (uLamp[k].w < 0.) c += uLampCol[k] / (d2 + 9.) * (.10 + .9 * pow(max(dot(L * inversesqrt(d2), to / d), 0.), 6.)) * .16; }
  vec2 b = texelFetch(tBays, ivec2(int(floor(p.x / 24. + .5)) & ${BW - 1}, int(ap) & ${BH - 1}), 0).rg; float zc = p.z - ap * 96. - 48.; c += vec3(.30, .30, .26) * (b.g * exp(-(36. - zc) * .30) + b.r * exp(-(36. + zc) * .30)) * smoothstep(-5., 1., p.y);
  vec3 dir = normalize(v), side = normalize(cross(dir, to)); float w = max(.0035, d * .00075); p += side * position.x * w + dir * position.y * (.16 + .20 * h.z); vQ = position.xy; vC = c * .10 / w * (.5 + h.y) * smoothstep(1.2, 3., d) * smoothstep(23., 15., d); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
const RAIN_FRAG = /* glsl */`precision highp float; in vec2 vQ; in vec3 vC; in float vDist; uniform float uRain; layout(location = 0) out vec4 outColor; void main() { float k = (1. - vQ.x * vQ.x) * (1. - vQ.y * vQ.y); outColor = vec4(max(vC * k * uRain, vec3(0.)), 0.); }`;

// ------------------------------------------------------------------ models made of boxes
class Shape {
  constructor() { this.p = []; this.n = []; this.c = []; this.e = []; this.i = []; }
  vert(x, y, z, nx, ny, nz, col, code, ao = 1, u = 0, v = 0) { this.p.push(x, y, z); this.n.push(nx * 127, ny * 127, nz * 127, 0); this.c.push(Math.sqrt(col[0]) * 255 + .5, Math.sqrt(col[1]) * 255 + .5, Math.sqrt(col[2]) * 255 + .5, code); this.e.push(ao, u, v); return this.p.length / 3 - 1; }
  quad(P, col, code = PAINT, ao = 1) { const [a, b, , d] = P, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const k = P.map(q => this.vert(q[0], q[1], q[2], nx, ny, nz, col, code, ao)); this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]); return this; }
  /** Box by its extents. skip: letters of faces nobody sees (l r b t k f = -x +x -y +y -z +z). glow: {face: [colour, code]}. at: function that moves a point into place. */
  box(x0, x1, y0, y1, z0, z1, col, { code = PAINT, skip = '', glow = {}, ao = 1, at = q => q } = {}) {
    const F = { l: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], r: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], b: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], t: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], k: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], f: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] };
    for (const k in F) if (!skip.includes(k)) { const g = glow[k]; this.quad(F[k].map(at), g ? g[0] : col, g ? g[1] : code, k === 'b' ? ao * .45 : ao); } return this;
  }
  /** Upright cylinder. */
  tube(x, z, y0, y1, r0, r1, col, { code = PAINT, seg = 8, cap = false, axis = 'y' } = {}) {
    const m = axis === 'y' ? (a, b, y) => [x + a, y, z + b] : (a, b, y) => [y, z + a, x + b]; const s = axis === 'y' ? 1 : 1, base = this.p.length / 3;
    for (let j = 0; j <= seg; j++) { const t = j / seg * Math.PI * 2, c = Math.cos(t), q = Math.sin(t), n = m(c, q, 0).map((v, k) => v - m(0, 0, 0)[k]); for (const [y, r] of [[y0, r0], [y1, r1]]) this.vert(...m(c * r, q * r, y), ...n, col, code); }
    for (let j = 0; j < seg; j++) { const a = base + j * 2; this.i.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    if (cap) for (const [y, r, d] of [[y0, r0, -1], [y1, r1, 1]]) { const n = m(0, 0, d).map((v, k) => v - m(0, 0, 0)[k]), c = this.vert(...m(0, 0, y), ...n, col, code), f = this.p.length / 3; for (let j = 0; j <= seg; j++) { const t = j / seg * Math.PI * 2; this.vert(...m(Math.cos(t) * r, Math.sin(t) * r, y), ...n, col, code); } for (let j = 0; j < seg; j++) d * s > 0 ? this.i.push(c, f + j + 1, f + j) : this.i.push(c, f + j, f + j + 1); }
    return this;
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(this.c), 4, true)); g.setAttribute('aExt', new THREE.BufferAttribute(new Float32Array(this.e), 3)); g.setIndex(new THREE.BufferAttribute(this.p.length / 3 > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); return g; }
}

const DARK = [.030, .031, .033], PANEL = [.115, .118, .115], CONC = [.16, .155, .145], STEEL = [.30, .31, .31], WHITE = [.62, .62, .59], YELLOW = [.62, .36, .02], BLACK = [.018, .018, .019];
/** One 24 m bay of a pier from outside. x along it, z towards the viewer, y = 0 the hall's floor. */
function bayShape() {
  const s = new Shape(); s.quad([[-12, 0, 0], [12, 0, 0], [12, 3.5, 0], [-12, 3.5, 0]], WHITE, GLAZING);
  for (let x = -12; x < 12; x += 2) s.box(x - .035, x + .035, -.05, 3.55, 0, .15, DARK, { skip: 'kbt', code: METAL });
  s.box(-12, 12, 3.5, 5, -.2, .55, PANEL, { skip: 'klr' }).box(-12, 12, 4.86, 5.06, .5, .68, STEEL, { skip: 'klr', code: METAL }).box(-12, 12, -.82, -.02, -.2, .42, PANEL, { skip: 'klr' }).box(-12, 12, -.10, 0, .40, .50, STEEL, { skip: 'klr', code: METAL });
  for (const x of [-12, -6, 0, 6]) s.box(x - .02, x + .02, 3.5, 4.86, .55, .575, DARK, { skip: 'kbt' });
  s.quad([[-12, GROUND, -1.6], [12, GROUND, -1.6], [12, -.8, -1.6], [-12, -.8, -1.6]], [.075, .073, .068], PAINT, .5);                 // ground floor, set back
  for (const x of [-6, 6]) s.box(x - .35, x + .35, GROUND, -.82, -.5, .2, CONC, { skip: 'kbt', ao: .75 }).box(x - .37, x + .37, GROUND, GROUND + 1.1, -.5, .225, YELLOW, { skip: 'kbt', ao: .7 });
  s.box(1, 5, GROUND, -1.35, -1.6, -1.5, STEEL, { skip: 'kb', ao: .55 }); for (let y = GROUND + .35; y < -1.5; y += .35) s.box(1.05, 4.95, y, y + .03, -1.5, -1.47, DARK, { skip: 'kblr' });      // roller shutter
  s.box(-10.1, -9.1, GROUND, -2.35, -1.6, -1.52, [.10, .13, .12], { skip: 'kb', ao: .6 }).box(-4, -1.4, -2.6, -1.4, -1.6, -1.52, DARK, { skip: 'k', ao: .6 }).box(8, 11.2, GROUND, -3, -1.6, -.7, STEEL, { skip: 'kb', ao: .6 });
  s.box(2.75, 3.25, -1.25, -1.08, -1.5, -1.28, DARK, { skip: 'k', glow: { b: [[1, .52, .17], GLOW], f: [[.8, .42, .14], GLOW] } }).box(-9.75, -9.45, -2.2, -2.08, -1.52, -1.38, DARK, { skip: 'k', glow: { b: [[.5, .8, .6], GLOW], f: [[.25, .4, .3], GLOW] } });
  return s.build();
}
function mastShape() {
  const s = new Shape(), top = LAMP_Y; s.tube(0, 0, GROUND, top + .5, .19, .09, STEEL, { code: METAL }).box(-.5, .5, GROUND, GROUND + .55, -.5, .5, CONC, { skip: 'b' }).box(-1.5, 1.5, top + .1, top + .24, -.07, .07, STEEL, { code: METAL });
  for (const d of [1, -1]) for (const x of [-1.15, -.38, .38, 1.15]) { const c = Math.cos(.62), q = Math.sin(.62); s.box(-.27, .27, -.19, .19, 0, .16, DARK, { glow: { f: [[1, 1, 1], LAMP] }, at: ([a, b, z]) => { const y = b * c - z * q, w = b * q + z * c + .12; return [d * a + x, top + y, d * w]; } }); }
  return s.build();
}
/** Boarding bridge, in the frame of its aircraft: nose towards +z, the pier's windows at z = 22.9. */
function bridgeShape() {
  const s = new Shape(), a = [12.4, 19.4], b = [3.9, 12.3], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
  const run = (y0, y1, off) => ([x, y, t]) => [a[0] + ux * t + uz * x, y + y0 + (y1 - y0) * clamp(t / L) + off, a[1] + uz * t - ux * x];
  s.tube(a[0], a[1], -.25, 2.75, 1.75, 1.75, PANEL, { seg: 14, cap: true }).tube(a[0], a[1], GROUND, -.25, .42, .42, CONC).box(a[0] - 1.35, a[0] + 1.35, -.2, 2.6, a[1], 23, PANEL, { skip: 'kf' });
  for (const [t0, t1, w, h0, h1] of [[1.2, L * .56, 1.5, -.25, 2.6], [L * .5, L - .4, 1.32, -.12, 2.45]]) { const at = run(0, -.95, 0); s.box(-w, w, h0, h1, t0, t1, [.34, .345, .33], { at }); for (let t = t0 + .5; t < t1 - .4; t += 1.05) for (const d of [-1, 1]) s.box(Math.min(d * w, d * (w + .05)), Math.max(d * w, d * (w + .05)), h0, h1, t, t + .09, STEEL, { at, code: METAL }); for (const d of [-1, 1]) for (let t = t0 + .59, k = 0; t < t1 - 1.2; t += 1.05, k++) for (const [y0, y1, q] of [[1.15, 1.36, .30], [1.36, 1.64, .75], [1.64, 1.69, 5], [1.69, 1.80, 1.3]]) { const g = q * [1, .85, 1.1, .06, .9, 1, .5][(k * 3 + (d > 0 ? 1 : 0)) % 7]; s.box(Math.min(d * w, d * (w + .02)), Math.max(d * w, d * (w + .02)), y0, y1, t, t + .80, [.085 * g, .078 * g, .060 * g], { at, code: GLOW, skip: 'tblrkf'.replace(d > 0 ? 'r' : 'l', '') }); } }
  s.box(2.2, 5.4, -1.15, 1.75, 10.6, 13.8, [.34, .345, .33]).box(2.05, 2.3, -1.2, 1.85, 10.9, 13.2, BLACK, { code: RUBBER });
  const g = [a[0] + ux * L * .72, a[1] + uz * L * .72]; for (const d of [-.8, .8]) s.box(g[0] - .16 + d * uz, g[0] + .16 + d * uz, GROUND + .5, -.8, g[1] - .16 - d * ux, g[1] + .16 - d * ux, STEEL, { skip: 'tb', code: METAL }).box(g[0] - .2 + d * uz * 1.5, g[0] + .2 + d * uz * 1.5, GROUND, GROUND + .95, g[1] - .48 - d * ux * 1.5, g[1] + .48 - d * ux * 1.5, BLACK, { skip: 'b', code: RUBBER });
  return s.build();
}
/** A tug with two baggage carts, front towards +z. */
function tugShape() {
  const s = new Shape(), G = GROUND, wheel = (x, z, r = .34) => s.tube(z, G + r, x - .13, x + .13, r, r, BLACK, { code: RUBBER, axis: 'x', seg: 10, cap: true });
  s.box(-.75, .75, G + .32, G + .95, -1.5, 1.6, YELLOW, { skip: 'b' }).box(-.72, .72, G + .95, G + 1.12, .55, 1.55, YELLOW, { skip: 'b' }).box(-.76, .76, G + .30, G + .42, 1.55, 1.75, BLACK, { code: RUBBER });
  for (const x of [-.66, .60]) for (const z of [-1.1, .5]) s.box(x, x + .06, G + .95, G + 1.95, z, z + .06, BLACK, { skip: 'tb' }); s.box(-.74, .74, G + 1.93, G + 2.02, -1.2, .65, WHITE).box(-.55, .55, G + .95, G + 1.35, -.75, -.25, BLACK); s.box(-.12, .12, G + 2.02, G + 2.2, -.4, -.16, [1, .42, .06], { code: GLOW, skip: 'b' });
  s.box(-.62, -.42, G + .66, G + .80, 1.6, 1.62, [1, .9, .7], { code: GLOW, skip: 'lrtbk' }).box(.42, .62, G + .66, G + .80, 1.6, 1.62, [1, .9, .7], { code: GLOW, skip: 'lrtbk' }); for (const x of [-.68, .68]) for (const z of [-.95, 1]) wheel(x, z);
  for (const z of [-4.1, -7.4]) { s.box(-.8, .8, G + .42, G + .56, z - 1.35, z + 1.35, STEEL, { code: METAL }).box(-.82, .82, G + 1.86, G + 1.94, z - 1.4, z + 1.4, [.10, .16, .24]); for (const x of [-.78, .73]) for (const w of [-1.3, 1.25]) s.box(x, x + .05, G + .56, G + 1.86, z + w, z + w + .05, STEEL, { skip: 'tb', code: METAL }); s.box(-.03, .03, G + .40, G + .46, z + 1.35, z + 2.0, STEEL); for (const x of [-.62, .62]) for (const w of [-.95, .95]) wheel(x, z + w, .21); }
  const bag = [[.12, .03, .03], [.03, .04, .07], [.06, .06, .06], [.10, .08, .05], [.02, .05, .04]]; let k = 0; for (const z of [-4.1, -7.4]) for (const [x, w, y, h, l] of [[-.42, -.8, 0, .42, .7], [.3, -.75, 0, .5, .8], [-.35, .1, 0, .36, .75], [.36, .2, 0, .44, .7], [-.05, -.4, .45, .34, .8]]) s.box(x - .33, x + .33, G + .56 + y, G + .56 + y + h, z + w, z + w + l, bag[k++ % 5], { skip: 'b', ao: .7 });
  return s.build();
}
/** A bridge between two piers as it looks from far along the apron; the engine draws the near ones. */
function skybridgeShape() { const s = new Shape(); s.box(-4.1, 4.1, -.9, 0, -HALF, HALF, PANEL, { skip: 'kf' }).box(-4, 4, 0, 3.4, -HALF, HALF, [.055, .052, .045], { skip: 'kftb', code: GLOW }).box(-4.2, 4.2, 3.4, 4, -HALF, HALF, PANEL, { skip: 'kf' }); for (let z = -34; z <= 34; z += 4) for (const x of [-4.06, 4]) s.box(x, x + .06, 0, 3.4, z - .06, z + .06, DARK, { skip: 'kftb' }); return s.build(); }

/** Aircraft from the pack, with the colours of its materials. Null when the pack is missing: then the stands stay empty. */
function planeShape(pack, name, table) {
  const meta = pack?.meta.props[name]; if (!meta) return null; const m = unpackMesh(pack.arrays, name + '.', meta), s = new Shape();
  for (let i = 0; i < m.count; i++) {
    let mat = table[m.m[i]] || { name: 'paint_white', tint: [.8, .8, .8] }; const x = m.p[i * 3], n = mat.name, wing = Math.abs(x) > 10;
    const code = n === 'em_shelf' ? CABIN : mat.emit ? GLOW : n.startsWith('rubber') ? RUBBER : mat.metal ? METAL : PAINT; let col = mat.emit ? mat.emit.slice(0, 3) : mat.tint; if (wing && (n === 'em_red' || n === 'em_green')) col = x > 0 ? [1, .05, .02] : [.06, 1, .22];   // red is on the pilot's left
    if (n === 'paint_white') col = [.70, .71, .69]; s.vert(m.p[i * 3], m.p[i * 3 + 1] + GROUND, m.p[i * 3 + 2], m.n[i * 3] / 127, m.n[i * 3 + 1] / 127, m.n[i * 3 + 2] / 127, col, code, m.a ? m.a[i] / 255 : 1, m.t[i * 2], m.t[i * 2 + 1]);
  }
  s.i = m.i; return s.build();
}

// ------------------------------------------------------------------ the class
const MAX = { bay: SPAN * 2 * 4 + 4, mast: 32, plane: 18, near: 1, tug: 14, sky: 8, sprite: 260 };
export class Outside {
  constructor({ getAsset, renderer, shared }) {
    Object.assign(this, { getAsset, renderer, shared }); this.group = new THREE.Group(); this.group.name = 'outside'; this.own = []; this.sig = null; this.tick = 0; this.fill = 0; this.peak = 0; this.spill = 0;
    const v = x => ({ value: x }), bays = this.bays = new Float32Array(BW * BH * 4).fill(.6); for (let i = 2; i < bays.length; i += 4) bays[i] = 0;
    this.tBays = new THREE.DataTexture(bays, BW, BH, THREE.RGBAFormat, THREE.FloatType); this.tBays.needsUpdate = true;
    this.lampPos = Array.from({ length: NL }, () => new THREE.Vector4(0, 500, 0, -1)); this.lampCol = Array.from({ length: NL }, () => new THREE.Vector3()); this.lampBase = this.lampCol.map(() => new THREE.Vector3()); this.lampKind = new Int8Array(NL);
    this.u = { uTime: v(0), uFlash: v(0), uRain: v(1), uFrame: shared?.uFrame || v(0), uPower: v(1), uLamp: v(this.lampPos), uLampCol: v(this.lampCol), tBays: v(this.tBays), uHole: v(new THREE.Vector4(0, 0, 0, -1)), uOrigin: v(new THREE.Vector2()) };
    this.solid = this.mat(SOLID_VERT, SOLID_FRAG); const add = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide };
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.put(new THREE.Mesh(tri, this.mat(SKY_VERT, SKY_FRAG, { depthWrite: false, depthFunc: THREE.LessEqualDepth })), 7);
    const E = 620, pl = new THREE.BufferGeometry(); pl.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-E, 0, -E, -E, 0, E, E, 0, E, E, 0, -E]), 3)); pl.setIndex([0, 1, 2, 0, 2, 3]); this.put(new THREE.Mesh(pl, this.mat(GROUND_VERT, GROUND_FRAG)), 6);
    this.sets = { bay: this.set(bayShape(), MAX.bay), mast: this.set(mastShape(), MAX.mast), tug: this.set(tugShape(), MAX.tug), jet: this.set(bridgeShape(), MAX.plane), sky: this.set(skybridgeShape(), MAX.sky) };
    // points of light and what they leave on the wet ground share one list
    const q = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), g = this.points = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(q, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iPos', this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX.sprite * 4), 4)); g.setAttribute('iCol', this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX.sprite * 4), 4)); g.instanceCount = 0;
    this.put(new THREE.Mesh(g, this.mat(STREAK_VERT, STREAK_FRAG, add)), 8); this.put(new THREE.Mesh(g, this.mat(SPRITE_VERT, SPRITE_FRAG, add)), 9);
    const r = new THREE.InstancedBufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(q, 3)); r.setIndex([0, 1, 2, 0, 2, 3]); r.instanceCount = 3200; this.rain = this.put(new THREE.Mesh(r, this.mat(RAIN_VERT, RAIN_FRAG, add)), 10);
    this._m = new THREE.Matrix4(); this._list = [];
  }
  mat(vertexShader, fragmentShader, o = {}) { const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: this.u, ...o }); this.own.push(m); return m; }
  put(mesh, order) { mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = order; mesh.layers.set(0); this.own.push(mesh.geometry); this.group.add(mesh); return mesh; }              // after the building, so that its walls have already hidden most of this
  set(geo, n) { const m = new THREE.InstancedMesh(geo, this.solid, n); m.data = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); geo.setAttribute('iData', m.data); m.count = 0; return this.put(m, 5); }

  /** The aircraft. Without its pack everything else still works. */
  async load() {
    try {
      const [pack, json] = await Promise.all([this.getAsset('outside.tpk').then(readTpak), this.getAsset('materials.json').then(b => JSON.parse(new TextDecoder().decode(b)))]), table = []; for (const [name, m] of Object.entries(json.materials)) table[m.id] = { name, ...m };
      const near = planeShape(pack, 'airliner', table), far = planeShape(pack, 'airliner_far', table) || near; if (near) { this.sets.near = this.set(near, MAX.near); this.sets.plane = this.set(far, MAX.plane); this.sig = null; }
    } catch (e) { console.warn('no aircraft on the apron:', e.message); }
  }

  /** Who stands at cell i of apron a: 0 nobody, 1 nose towards the pier at +z, -1 towards the one at -z. */
  plane(i, a) {
    const k = mod(i, 16); if (!(k & 1) || k === 3 || (k === 11 && !(a & 1))) return 0;                                         // the last two may be next to a jet bridge that leads nowhere
    const h = hash01(i, a, 501); return h < .20 ? 0 : h < .62 ? -1 : 1;
  }
  place(set, x, z, turn, a, b, c, d) { if (!set || set.count >= set.instanceMatrix.count) return; const n = set.count++, m = this._m.makeRotationY(turn); m.setPosition(x, 0, z); m.toArray(set.instanceMatrix.array, n * 16); set.data.setXYZW(n, a, b, c, d); }
  point(x, y, z, size, col, k, mode) { const n = this.points.instanceCount; if (n >= MAX.sprite) return; this.iPos.setXYZW(n, x, y, z, size); this.iCol.setXYZW(n, col[0] * k, col[1] * k, col[2] * k, mode); this.points.instanceCount++; }

  /** Rebuild the lists for the cells around the player. Runs when a cell border is crossed, never in between. */
  restock(ci, row, out, px, pz) {
    const S = this.sets, L = this._list; for (const k in S) S[k].count = 0; this.points.instanceCount = 0; L.length = 0; let best = null, bd = 1e9;
    for (let a = row - 2; a <= row + 1; a++) for (let i = ci - 10; i <= ci + 10; i++) this.bays[((a & 3) * BW + (i & 31)) * 4 + 2] = this.plane(i, a);
    // facades that can be seen: across both aprons, and the player's own pier only from outside of it. [apron, side]
    const walls = [[row, 1], [row - 1, -1]]; if (out) walls.push([row, -1], [row - 1, 1]);
    for (const [a, s] of walls) for (let i = ci - SPAN; i <= ci + SPAN; i++) { const f = hash01(i, a, s, 77) < .42 ? Math.floor(hash01(i, a, s, 78) * 11) * 2 - 10 + (hash01(i, a, s, 79) - .5) : -99; this.place(S.bay, i * CELL, a * PIER + 48 + s * HALF, s > 0 ? Math.PI : 0, i, a, s, f); }
    for (const a of [row, row - 1, row + 1, row - 2]) {
      const zc = a * PIER + 48, here = a === row || a === row - 1;
      for (let i = ci - SPAN; i <= ci + SPAN; i++) {
        const x = i * CELL;
        if (mod(i, 2) === 0 && mod(i, 8)) {                                                                                    // light masts between the stands
          const side = hash01(i, a, 31) < .5 ? -1 : 1, z = zc + side * 7.5, col = hash01(i, a, 32) < .28 ? HALIDE : SODIUM, d = Math.hypot(x - px, z - pz); this.place(S.mast, x, z, 0, i, a, 0, 0); for (const q of [-1, 1]) this.point(x, LAMP_Y - .1, z + q * .35, 6.5, col, 1, -2); if (here) L.push({ d, x, y: LAMP_Y - .2, z, col, p: LAMP_POWER, kind: 0 });
          if (here && hash01(i, a, 41) < .32) { const t = hash01(i, a, 42) < .5 ? -1 : 1, tx = x + (hash01(i, a, 43) - .5) * 5, tz = zc + t * (21 + 4 * hash01(i, a, 44)); this.place(S.tug, tx, tz, hash01(i, a, 45) * 1.2 - .6 + (t > 0 ? 0 : Math.PI), i, a, t, 0); L.push({ d: Math.hypot(tx - px, tz - pz), x: tx, y: GROUND + 2.2, z: tz, col: AMBER, p: 34, kind: 1 + (i & 1) }); this.point(tx, GROUND + 2.15, tz, 1.4, AMBER, 1.1, hash01(i, a, 46)); }
        }
        if (mod(i, 8) === 0 && (out ? Math.abs(x - px) > 20 : Math.abs(i - ci) > 6) && here) this.place(S.sky, x, zc, 0, i, a, 0, 0);
        if (!here) continue;
        for (const o of [-6, 6]) this.point(x + o, GROUND + .10, zc, .34, [.10, 1, .30], 1.5, -1); if (mod(i, 8)) for (const o of [-1, 1]) this.point(x + 12, GROUND + .38, zc + o * 10.5, .46, [.06, .22, 1], 2.2, -1);
        const p = this.plane(i, a); if (!p) continue; const z = zc + p * 13, d = Math.hypot(x - px, z - pz), seed = hash01(i, a, 502); if (d < bd && S.near) { bd = d; best = [x, z, p, i, a, seed]; } if (S.plane) this.place(S.plane, x, z, p > 0 ? 0 : Math.PI, i, a, p, seed);
        if (S.plane) { this.place(S.jet, x, z, p > 0 ? 0 : Math.PI, i, a, p, seed); if (seed > .72) for (const y of [1.55, -3.1]) this.point(x, y, z + p * (1.6 + (y < 0 ? .8 : 0)), 1.5, [1, .05, .02], 1.3, seed * 7); }
      }
    }
    if (best && bd < 62) { const [x, z, p, i, a, seed] = best, F = S.plane; this.place(S.near, x, z, p > 0 ? 0 : Math.PI, i, a, p, seed); for (let k = 0; k < F.count; k++) if (F.data.getX(k) === i && F.data.getY(k) === a) { const n = --F.count; F.instanceMatrix.array.copyWithin(k * 16, n * 16, n * 16 + 16); F.data.array.copyWithin(k * 4, n * 4, n * 4 + 4); break; } }
    L.sort((p, q) => p.d - q.d); let n = 0; const take = (kinds, max) => { for (const l of L) if (n < max && (l.kind > 0) === kinds) { this.lampPos[n].set(l.x, l.y, l.z, kinds ? 0 : -1); this.lampBase[n].fromArray(l.col).multiplyScalar(l.p * clamp((200 - l.d) / 60)); this.lampKind[n++] = l.kind; } }; take(true, 2); take(false, NL); for (; n < NL; n++) { this.lampPos[n].set(px, 500, pz, -1); this.lampBase[n].set(0, 0, 0); this.lampKind[n] = 0; }
    for (const k in S) { S[k].visible = S[k].count > 0; S[k].instanceMatrix.needsUpdate = S[k].data.needsUpdate = true; } this.iPos.needsUpdate = this.iCol.needsUpdate = true;
  }

  update({ time = 0, dt = 0, camera, surge = 0, rain = 1, cellLight, flash = 0 }) {
    const e = camera.matrixWorld.elements, px = e[12], pz = e[14], U = this.u, ci = Math.round(px / CELL), row = Math.round(pz / PIER), dz = pz - row * PIER, out = Math.abs(dz) > 11.2, sig = ci * 4 + (out ? 1 : 0) + row * 65536;
    if (sig !== this.sig) { this.sig = sig; this.restock(ci, row, out, px, pz); this.fill = 0; }
    // the building's own light, a third of the bays per frame; all of them right after a move
    if (cellLight) { const all = this.fill++ < 1, B = this.bays; for (let a = row - 1; a <= row; a++) for (let i = ci - SPAN - 1; i <= ci + SPAN + 1; i++) { if (!all && mod(i + this.tick, 3)) continue; const o = ((a & 3) * BW + (i & 31)) * 4; B[o] = this.level(cellLight, i, a); B[o + 1] = this.level(cellLight, i, a + 1); } this.tick++; this.tBays.needsUpdate = true; }
    // the surge: lamps swell, sag when it breaks, and take a few seconds to come back
    this.peak = Math.max(surge, this.peak - dt * .22); const power = (1 + .9 * surge * surge + .015 * Math.sin(time * 31) * surge) * (surge < this.peak * .5 ? 1 - .85 * this.peak : 1); U.uPower.value = power; for (let i = 0; i < NL; i++) { const k = this.lampKind[i]; this.lampCol[i].copy(this.lampBase[i]).multiplyScalar(k ? 1 : power); if (k) this.lampPos[i].w = mod(time * 3.4 + k * 1.7, Math.PI * 2); }
    U.uTime.value = time; U.uFlash.value = clamp(flash || 0, 0, 1.5); U.uRain.value = rain; this.rain.visible = rain > .01; U.uOrigin.value.set(ci * CELL, Math.round(pz / CELL) * CELL);
    // doorways: at both ends of a bridge as soon as the engine draws the hall there (see World.wanted), and at the foot of a jet bridge only from inside of it
    const b = Math.round(px / 192) * 192; if (Math.abs(px - b) < (out ? 6 : CELL * 1.5)) U.uHole.value.set(b, 0, 1e9, 4.1); else if (out) U.uHole.value.set(ci * CELL, row * PIER + Math.sign(dz) * WALL, 1.4, 1.7); else U.uHole.value.w = -1;
    this.spill = .05 * power + U.uFlash.value; if (!this.group.matrixWorldAutoUpdate) this.group.updateMatrixWorld();
  }
  /** How bright bay i of a pier looks from outside. Cells the engine does not keep get a steady level of their own. */
  level(f, i, row) { const v = f(i, row), h = hash01(i, row, 91); return clamp((Number.isFinite(v) ? v : .6) * (h < .10 ? .22 : .75 + .5 * h), 0, 1.6); }
  /** Light the apron throws into the building right now, for whoever wants to follow it. */
  sampleSpill() { return this.spill; }
  dispose() { for (const o of this.own) o.dispose(); for (const k in this.sets) this.sets[k].dispose(); this.tBays.dispose(); this.group.removeFromParent(); this.group.clear(); }
}
