// The way out: a tear in the air. Space behaves like cling film here. It is held together by threads; the gap widens, one thread
// after another becomes too short and snaps, and at the end all that is left of them lets go at once. The film keeps its gathers
// and bends the hall behind it, the five colours run along the rim, and through the opening it is morning.
//
// Five draws, all on top of the finished picture (LAYER.GLASS): sunlight and reflection on the floor, the film with the opening in
// it, sunlight in the air, five threads of light, and dust. The shape is one function of height, shared by all of them: see TEAR.
import * as THREE from 'three';
import { LAYER } from '../render/pipeline.js';
import { rng } from '../core/rng.js';
import { CRYSTALS } from './crystals.js';
import { SCREEN_FRAG, AIR_FRAG, NOISE3_GLSL, acquireNoise, releaseNoise, clamp, lerp, smooth, easeOut, overlay, pick, screenUniforms } from './fx_common.js';

export const MORNING = [1, .79, .53];
const TOP = 2.40, FOOT = -.52, START = 1.32, HALF = .66, REACH = .66, ROWS = 120, SIDE = 11, IN = 7, THREADS = 5, STEPS = 260, MOTES = 220, FLOOR = [2.9, -4, 7.5];

/** The outline. s = -1 left, 1 right. Threads hold the film in two sizes: a few strong ones, many weak ones; between two of them it hangs in an arc. */
const TEAR = /* glsl */`
uniform vec4 uTear;                                                  // lower tip, upper tip, how far open (1 = all the way), seconds
const float HALF = ${HALF}, BIG = .300, SMALL = .081;
float hsh(float n) { return fract(sin(n * 12.9898 + 4.137) * 43758.5453); }
float knot(float i, float q) { return i + .5 + .64 * (hsh(i + q) - .5); }
vec2 arc(float y, float q) { float j = floor(y - .5); if (y < knot(j, q)) j -= 1.; else if (y >= knot(j + 1., q)) j += 1.; float a = knot(j, q), b = knot(j + 1., q), t = (y - a) / (b - a); return vec2(4. * t * (1. - t) * (b - a), j); }
float along(float y) { return clamp((y - uTear.x) / (uTear.y - uTear.x), 0., 1.); }
float spine(float y) { return (.050 * sin(y * 1.7 + .5) + .018 * sin(y * 4.3 + 2.1 + uTear.w * .13)) * (.35 + .65 * min(uTear.z, 1.)); }
float wide(float y, float s) {                                       // without the arcs: a long thin point above, broad at the hips
  float a = along(y), b = max(sin(3.14159265 * pow(a, .8)), 0.);
  return HALF * uTear.z * pow(b, 1. + .8 * pow(a, 10.)) * (1. + .080 * sin(y * 2.9 + s * 1.9 + uTear.w * .31) + .035 * sin(y * 7.1 - s * 2.3 - uTear.w * .23)) + .0011 * step(1e-4, b);
}
float arcs(float y, float s, float w) { float q = s * 17., z = uTear.w; vec2 A = arc(y / BIG, q), B = arc(y / SMALL, q + 5.); return min(w * 3., 1.) * (A.x * (.014 + .062 * hsh(A.y + q + 2.)) + B.x * .020 * smoothstep(.25, .95, hsh(A.y + q + 9.)) + .0022 * sin(y * 34. - z * 6.1 + s) * sin(y * 5. + z * .7)); }
float gap(float y, float s) { float w = wide(y, s); return w + arcs(y, s, w); }
`;
const FILM = /* glsl */`
float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
/** Metres into the film if it had a smooth edge; negative inside the opening. */
float sheet(vec2 p) {
  float x = p.x - spine(p.y), s = x < 0. ? -1. : 1., over = max(uTear.x - p.y, p.y - uTear.y); if (over > 0.) return length(vec2(x, over));
  float w = wide(p.y, s), dw = (wide(p.y + .008, s) - w) / .008; return (abs(x) - w) / sqrt(1. + dw * dw);
}
/** One thread: metres inside it, negative beside it. It runs to the same knot on the other side or to a neighbour, thins as the gap grows, snaps at its own length and draws back. */
float strand(vec2 p, float x, float w, float i, float K, float q, float life, float thick) {
  float L = life * (.14 + .86 * hsh(i + q + 31.)), gone = smoothstep(0., 1., (w - L) / (.12 * L + .010)), xi = min(abs(x) / max(w, 1e-4), 1.), free = 1. - xi * xi;
  float over = floor(hsh(i + q + 53.) * 2.99) - 1., y0 = K * mix(knot(i, q - 17.), knot(i + over, q + 17.), clamp(.5 + .5 * x / max(w, 1e-4), 0., 1.)) + (.05 * K * sin(x * 9. + i * 2.) - .16 * K * gone * (hsh(i + 7.) - .3)) * free, th = thick * mix(1., .13, min(w / L, 1.)) * (.22 + .78 * xi * xi * xi), left = smoothstep(gone * 1.01 - .13, gone * 1.03 - .01, xi + .001);
  return mix(th, thick * .09 * smoothstep(.84, 1., xi) + .0008, gone) * left - abs(p.y - y0) - .06 * (1. - left);
}
/** Metres into the film with its arcs (y) and also with its threads (x). */
vec2 film(vec2 p) {
  float x = p.x - spine(p.y), s = x < 0. ? -1. : 1., over = max(uTear.x - p.y, p.y - uTear.y); if (over > 0.) return vec2(length(vec2(x, over)));
  float w0 = wide(p.y, s), dw = (wide(p.y + .008, s) - w0) / .008, d = abs(x) - w0, F = (d - arcs(p.y, s, w0) * exp(-max(d, 0.) / .07)) / sqrt(1. + dw * dw), edge = F;
  if (F < .03 && uTear.z > .003 && (uTear.z < .95 || d > -.34 * w0)) {
    float w = max(abs(x) - F, w0), a = floor(p.y / BIG - .5), b = floor(p.y / SMALL - .5);
    F = smax(F, max(max(strand(p, x, w, a - 1., BIG, 0., .60, .040), strand(p, x, w, a, BIG, 0., .60, .040)), max(strand(p, x, w, a + 1., BIG, 0., .60, .040), strand(p, x, w, a + 2., BIG, 0., .60, .040))), .026);
    F = smax(F, max(max(strand(p, x, w, b - 1., SMALL, 5., .24, .016), strand(p, x, w, b, SMALL, 5., .24, .016)), max(strand(p, x, w, b + 1., SMALL, 5., .24, .016), strand(p, x, w, b + 2., SMALL, 5., .24, .016))), .010);
  }
  return vec2(F, edge);
}
`;

// ------------------------------------------------------------------ the film and the opening
const VERT = /* glsl */`
in vec2 at; out vec3 vP; uniform vec3 uEye; ${TEAR}
void main() {
  float y = mix(max(uTear.x - ${REACH}, -.03), uTear.y + ${REACH}, at.y), s = at.x < 0. ? -1. : 1., q = abs(at.x), w = gap(y, s), f = pow(max(q - 1., 0.), 1.7) * ${REACH};
  float in_ = (1. - min(q, 1.)) * w, lift = q < 1. ? -.17 * smoothstep(0., .26, in_) * (uEye.z < 0. ? -1. : 1.) : (.042 * exp(-f / .034) + .016 * sin(y * 21. + s) * exp(-f / .09) * (1. - exp(-f / .02))) * min(uTear.z * 2.5, 1.);          // the lips curl forward, the opening lies a little deeper, so one never sees it cut by the lens
  vP = vec3(spine(y) + s * (min(q, 1.) * w + f), y, lift); gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.);
}`;
const FRAG = /* glsl */`
precision highp float; precision highp int; in vec3 vP; layout(location = 0) out vec4 outColor;
uniform sampler2D tView; uniform vec3 uEye; uniform vec3 uWarm; uniform float uFlare; uniform float uPull;
${TEAR}${FILM}${SCREEN_FRAG}${AIR_FRAG}${NOISE3_GLSL}
/** A gather that starts at a knot and runs outwards, wider and flatter on its way. */
float gather(float y, float f, float i, float K, float q, float reach) { float k = K * knot(i, q), a = hsh(i + q + 3.), d = (y - k - (k - .95) * f * (.25 + .5 * a)) / (.10 * K * .4 + .13 * f); return (.35 + .65 * a) * exp(-d * d - f / (reach * (.5 + a))); }
/** Relief of the film in metres. */
float relief(vec2 p, float f, float s) {
  float q = s * 17., a = floor(p.y / BIG - .5), b = floor(p.y / SMALL - .5), big = gather(p.y, f, a, BIG, q, .19) + gather(p.y, f, a + 1., BIG, q, .19) + gather(p.y, f, a - 1., BIG, q, .19) + gather(p.y, f, a + 2., BIG, q, .19), few = gather(p.y, f, b, SMALL, q + 5., .055) + gather(p.y, f, b + 1., SMALL, q + 5., .055) + gather(p.y, f, b - 1., SMALL, q + 5., .055) + gather(p.y, f, b + 2., SMALL, q + 5., .055);
  return (.0250 * big + .0066 * few) * (1. - exp(-f / .010)) + .0030 * exp(-f / .20) * sin(f * 27. - uTear.w * .9 + 2. * sin(p.y * 2.9 + s));
}
vec3 home(vec2 uv) { return min(textureLod(tView, clamp(uv, .001, .999), 0.).rgb, vec3(16.)); }
void main() {
  vec2 p = vP.xy; if (p.y < 0. || clearance() < 0.) discard; const float E = .003; mat2 J = mat2(dFdx(p), dFdy(p)); float px = .6 * (length(J[0]) + length(J[1])), det = J[0].x * J[1].y - J[1].x * J[0].y; mat2 K = mat2(J[1].y, -J[0].y, -J[1].x, J[0].x) / (abs(det) < 1e-12 ? 1e-12 : det);          // K: metres on this plane -> pixels
  vec2 uv = gl_FragCoord.xy / uSceneSize, n = vec2(0.), F2 = film(p); float F = F2.x, B = F2.y; float much = min(uTear.z * 3., 1.), cover = smoothstep(-px, px, F), keep = 0.; vec3 V = normalize(uEye - vP), col = vec3(0.);
  if (F > -.07) { n = vec2(film(p + vec2(E, 0.)).x, film(p + vec2(0., E)).x) - F; n /= max(length(n), 1e-5); }
  if (cover > 0.) {
    float f = max(F, 0.), s = p.x < spine(p.y) ? -1. : 1., fade = smoothstep(${(REACH * .92).toFixed(3)}, ${(REACH * .30).toFixed(3)}, f), h = relief(p, f, s), S = sheet(p); vec2 m = vec2(sheet(p + vec2(E, 0.)), sheet(p + vec2(0., E))) - S; m /= max(length(m), 1e-5);
    vec2 dh = (vec2(relief(p + vec2(E, 0.), max(f + m.x * E, 0.), s), relief(p + vec2(0., E), max(f + m.y * E, 0.), s)) - h) / E * much, rim = n * exp(-f / .011) * much; float ridge = clamp(h / .013, 0., 1.5);
    vec2 q = K * ((rim * 1.4 - dh) * .21 * fade - m * uPull * exp(-f / .17) * fade) / uSceneSize; q /= 1. + 7. * length(q); vec3 back = vec3(scene(uv + q * .90).r, scene(uv + q).g, scene(uv + q * 1.12).b);
    vec3 N = normalize(vec3(-dh * .9 - rim * 1.6, 1.)); N *= uEye.z < 0. ? -1. : 1.; float nv = max(abs(dot(N, V)), .02), fr = .03 + .9 * pow(1. - nv, 5.); vec3 L = normalize(vec3(-m * (f + .05), .10));
    // light from the other side: white where the film is folded back on itself, then gold, then the red of a hand held before a lamp
    float veins = fbm(vec3(p * vec2(1.1, .55), 3.7 + uTear.w * .004)); vec3 thru = uWarm * (.60 * exp(-f / .012) + (.10 + .42 * ridge) * exp(-f / .050)) + uWarm * vec3(1., .34, .20) * (.030 + .20 * ridge + .12 * smoothstep(.50, .66, veins)) * exp(-f / .13);
    vec3 body = back * (1. - .55 * exp(-f / .045) * much) * (1. - .28 * min(length(dh), 1.) * exp(-f / .25)) + fr * scene(clamp(uv - q * 3. - n * .04, .002, .998)) + (thru * much + uWarm * (.9 * pow(max(dot(N, normalize(L + V)), 0.), 60.) * exp(-f / .10) + .02 * exp(-f / .02))) * (1. + 1.4 * uFlare);
    float lip = exp(-pow((f - .0040) / (.0018 + px * .45), 2.)), sheen = n3(vec3(p.y * .7, s * .3, uTear.w * .012)).r; body += uWarm * lip * (.5 + 3. * sheen * sheen) * (1. + .6 * uFlare) * (.4 + .6 * much);
    col += cover * body * fade; keep = cover * (1. - fade);
  }
  if (cover < 1.) {
    vec2 q = K * (n * .050 * exp(min(B, 0.) / .018) * much) / uSceneSize; vec3 v = vec3(home(uv + q * .85).r, home(uv + q).g, home(uv + q * 1.18).b); float narrow = smoothstep(.09, .010, wide(p.y, 1.));
    v = mix(v, uWarm * 1.5, .03 + .10 * uFlare) * (1. + 1.8 * uFlare) * mix(.30, 1., smoothstep(-.001, -.012, B)); v += uWarm * 1.3 * exp(-pow((B + .0075) / .0028, 2.)) * much;                    // the edge has a thickness: a dark seam, then a bright one
    v = mix(v, vec3(1., .88, .70) * (3.6 + 6. * uFlare), narrow); col += (1. - cover) * v;
  }
  if (any(isnan(col)) || any(isinf(col))) { col = vec3(0.); keep = 1.; } outColor = vec4(min(col, vec3(24.)) * mix(1., airTo(length(uEye - vP)), 1. - keep), keep);
}`;

// ------------------------------------------------------------------ morning on the terrazzo, and the opening mirrored in it
/** The sun stands low behind the opening: whatever it lights in the hall looks back through the tear at some height, past a window with a cross in it. */
const SUN = /* glsl */`
float inside(vec2 p, float soft) { float x = p.x - spine(p.y), s = x < 0. ? -1. : 1.; return p.y > uTear.y || p.y < uTear.x ? 0. : smoothstep(soft, -soft, abs(x) - wide(p.y, s) - .02); }
vec2 against(vec3 p) { return vec2(p.x + p.z * .17, p.y + p.z * .40); }
float blur(float z) { return .010 + .030 * z; }
float bars(vec2 q, float b) { return mix(.30, 1., min(smoothstep(0., .012 + b, abs(q.x - .03) - .020), smoothstep(0., .012 + b, abs(q.y - 1.12) - .020))); }
`;
const FLOOR_VERT = /* glsl */`
in vec2 at; out vec3 vP; flat out float vRef; uniform mat4 uClip; uniform highp sampler2D tSceneColor; ${TEAR}
void main() {
  vP = vec3(at.x * ${FLOOR[0]}, .003, mix(${FLOOR[1].toFixed(1)}, ${FLOOR[2].toFixed(1)}, at.y)); gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.);
  // how bright is this floor at the moment? What is painted on it only shows relative to that
  float sum = .004, n = 1.; for (int i = 0; i < 18; i++) { vec4 c = uClip * vec4((hsh(float(i)) - .5) * 2.4, 0., .25 + 2.6 * hsh(float(i) + 40.), 1.); vec2 u = c.xy / max(c.w, .01) * .5 + .5; if (c.w < .1 || any(lessThan(u, vec2(.01))) || any(greaterThan(u, vec2(.99)))) continue; sum += min(dot(textureLod(tSceneColor, u, 0.).rgb, vec3(.3, .6, .1)), 1.); n += 1.; } vRef = sum / n;
}`;
const FLOOR_FRAG = /* glsl */`
precision highp float; precision highp int; in vec3 vP; flat in float vRef; layout(location = 0) out vec4 outColor;
uniform sampler2D tView; uniform mat4 uClip; uniform vec3 uEye; uniform vec3 uWarm; uniform float uFlare; uniform float uSun;
${TEAR}${SUN}${SCREEN_FRAG}${AIR_FRAG}${NOISE3_GLSL}
void main() {
  float dist = length(uEye - vP); if (abs(clearance()) > .012 + .006 * dist) discard; vec3 V = (uEye - vP) / dist, stone = scene(gl_FragCoord.xy / uSceneSize), add = vec3(0.); float z = vP.z, keep = 1.;
  // polished stone: the ray that comes back up meets the opening at height hit.y
  float t = z * (uEye.z - z) > 0. ? z / (uEye.z - z) : 0., there = step(1e-4, t) * step(.002, uTear.z); vec2 hit = vec2(vP.x + (vP.x - uEye.x) * t, uEye.y * t);
  // the engine lights the hall with a lamp in the opening, and stone would show it as a dot; nothing over there is a dot
  float dot_ = dot(stone, vec3(.3, .6, .1)) / (vRef * 1.5); if (there > 0. && dot_ > 1.) { float k = mix(1., pow(dot_, -.72), inside(hit, .16)); stone *= k; keep = k; }
  if (z > (uEye.z > 0. ? -.18 : 0.) && uSun > 0.) {
    float d = max(z, 0.), b = blur(d); vec2 q = against(vec3(vP.xy, d)); float leaf = smoothstep(.34, .62, fbm(vec3(q * .115 + vec2(uTear.w * .0018, 0.), uTear.w * .0035)));                    // somewhere there is a tree, too
    float sun = inside(q, b) * bars(q, b) * mix(1., mix(.45, 1.08, leaf), smoothstep(.2, 1.2, d)) / (1. + .10 * d), spill = .26 * exp(-(vP.x * vP.x / 1.1 + z * z / 1.9)) * smoothstep(0., .5, uTear.z);
    add = clamp(stone / vRef * .40, 0., .72) * uWarm * (sun * 1.9 + spill) * uSun * (1. + .8 * uFlare);
  }
  if (there > 0.) {
    float j = ign(gl_FragCoord.xy, uFrame) - .5, far = length(vec2(hit.x - vP.x, z)), k = inside(hit, .012 + .05 * far);
    if (k > 0.) { hit += vec2(.010, .055) * far * vec2(fract(j * 7.31 + .5) - .5, j); vec4 c = uClip * vec4(hit.x, max(hit.y, .01), 0., 1.); vec3 v = min(textureLod(tView, clamp(c.xy / c.w * .5 + .5, .002, .998), 0.).rgb, vec3(8.)); v = mix(v, uWarm * 5., smoothstep(.10, .012, wide(hit.y, 1.))); float F = .035 + .965 * pow(1. - V.y, 5.); add += v * F * k * .85 * (1. + uFlare); keep *= 1. - k * F; }
  }
  outColor = vec4(add * airTo(dist), keep);
}`;

// ------------------------------------------------------------------ morning in the air of the hall
const AIR_VERT = /* glsl */`in vec2 at; out vec2 vS; void main() { vS = at; gl_Position = vec4(at, 0., 1.); }`;
const SHAFT_FRAG = /* glsl */`
precision highp float; precision highp int; in vec2 vS; layout(location = 0) out vec4 outColor; uniform vec3 uEye; uniform mat3 uAxes; uniform vec3 uWarm; uniform float uFlare; uniform float uSun;
${TEAR}${SUN}${SCREEN_FRAG}${NOISE3_GLSL}
void main() {
  vec3 v = vec3((vS.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (vS.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.); float far = viewZ(depthHere()) * length(v); vec3 d = normalize(uAxes * v), iv = 1. / (d + (step(0., d) * 2. - 1.) * 1e-5), a = (vec3(-2.0, .0, .0) - uEye) * iv, b = (vec3(1.0, 2.42, 6.2) - uEye) * iv, lo = min(a, b), hi = max(a, b);
  float t0 = max(max(lo.x, max(lo.y, lo.z)), 0.), t1 = min(min(hi.x, min(hi.y, hi.z)), far); if (t1 <= t0) discard; float h = (t1 - t0) / 9., t = t0 + h * ign(gl_FragCoord.xy, uFrame), sum = 0.;
  for (int i = 0; i < 9; i++, t += h) { vec3 p = uEye + d * t; vec2 q = against(p); float k = inside(q, blur(p.z)); if (k > 0.) sum += k * bars(q, blur(p.z)) * (.35 + 1.3 * n3(p * vec3(.16, .13, .16) + vec3(0., uTear.w * .004, uTear.w * -.010)).g) / (1. + .22 * p.z); }
  float ahead = max(dot(d, normalize(vec3(.17, .40, -1.))), 0.); outColor = vec4(uWarm * sum * h * (.055 + .115 * pow(ahead, 8.)) * uSun * (1. + 3. * uFlare), 1.);
}`;

// ------------------------------------------------------------------ five threads of light
const THREAD_VERT = /* glsl */`
in vec2 at; in float id; out float vV; out float vSide; flat out vec3 vCol; flat out float vId; out float vThin; uniform vec3 uCols[${THREADS}]; uniform vec2 uPx; ${TEAR}
vec3 path(float v) {
  float a = v * 6.2831853, y = mix(uTear.x, uTear.y, .5 - .5 * cos(a)), s = sin(a) >= 0. ? 1. : -1., b = sin(3.14159265 * along(y)), k = id * 1.2566 + 6.2831853 * v * (3. + id) + uTear.w * (.10 + .03 * id) * (mod(id, 2.) < .5 ? 1. : -1.) + 1.4 * sin(v * 23. + id * 2.), r = (.006 + .058 * pow(.5 + .5 * sin(v * 17. + id * 4.1 + uTear.w * .21), 2.)) * smoothstep(0., .35, b) * min(uTear.z * 3., 1.), w = wide(y, s);
  return vec3(spine(y) + s * (w + .024 * min(uTear.z * 3., 1.) + r * cos(k)), y, .036 * min(uTear.z * 2.5, 1.) + r * sin(k));
}
void main() {
  vec3 p = path(at.x), q = path(at.x + .0016); vec4 a = projectionMatrix * modelViewMatrix * vec4(p, 1.), b = projectionMatrix * modelViewMatrix * vec4(q, 1.); vec2 d = (b.xy / b.w - a.xy / a.w) * uPx; d = length(d) > 1e-6 ? normalize(d) : vec2(0., 1.);
  float real = .0010 * projectionMatrix[1][1] * uPx.y / max(a.w, .05), wide = max(real, .85); a.xy += vec2(-d.y, d.x) / uPx * at.y * (wide + 1.) * a.w; gl_Position = a; vV = at.x; vSide = at.y * (wide + 1.) ; vThin = wide; vCol = uCols[int(id + .5)] * min(1., .35 + .65 * real / wide); vId = id;
}`;
const THREAD_FRAG = /* glsl */`
precision highp float; precision highp int; in float vV; in float vSide; in float vThin; flat in vec3 vCol; flat in float vId; layout(location = 0) out vec4 outColor; uniform float uFlare; ${TEAR}${SCREEN_FRAG}
void main() {
  if (clearance() < 0.) discard; float t = uTear.w, d = vId * .37, run = 0.; for (int i = 0; i < 3; i++) { float x = fract(vV - t * (.050 + .017 * vId) * (mod(vId, 2.) < .5 ? 1. : -1.) + float(i) / 3. + d) - .5; run += exp(-x * x * 900.) + .35 * exp(-max(x, 0.) * 26.) * step(0., x); }
  float core = smoothstep(vThin + 1., max(vThin - .6, 0.), abs(vSide)), here = smoothstep(.0, 1.1, sin(vV * 31. + vId * 2.3 - t * .17) + .6 * sin(vV * 73. + vId * 5. + t * .11)), I = here * (.9 + .4 * sin(vV * 190. + vId * 5. + t * .6)) + 5. * run * (.15 + .85 * here) + 2. * uFlare;          // it dips into the film and comes out again
  outColor = vec4(vCol * core * I * smoothstep(0., .02, uTear.z + .01), 1.);
}`;

// ------------------------------------------------------------------ dust on its way out
const DUST_VERT = /* glsl */`
in vec2 at; in vec4 seed; out vec2 vQ; out float vI; uniform vec2 uPx; ${TEAR}${SUN}${NOISE3_GLSL}
void main() {
  float life = fract(uTear.w * (.045 + .05 * seed.w) + seed.x * 7.3), g = pow(life, 2.6), y1 = .25 + 1.75 * seed.y; vec3 from = vec3((seed.x - .5) * 4.6, .06 + 2.6 * fract(seed.y * 9.7), .25 + 3.1 * seed.z), to = vec3(spine(y1) + (seed.w - .5) * 1.1 * uTear.z * HALF, y1, -.04);
  vec3 p = mix(from, to, g) + (n3(vec3(seed.xy * 3., uTear.w * .008 + seed.z)).rgb - .5) * vec3(.9, .6, .7) * (1. - g) * smoothstep(0., .2, life); vec4 c = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  float real = (.0011 + .0016 * seed.z * seed.z) * projectionMatrix[1][1] * uPx.y / max(c.w, .05), r = max(real, .9); c.xy += at * r / uPx * c.w; gl_Position = c; vQ = at; float lit = .5 / (.22 + dot(p - vec3(0., 1.1, .2), p - vec3(0., 1.1, .2))) + 2.6 * inside(against(p), .05) * step(0., p.z) * min(uTear.z * 2., 1.);
  vI = lit * min(real * real / (r * r) * 1.3, 1.6) * smoothstep(0., .12, life) * smoothstep(1., .97, life) * smoothstep(.05, .5, uTear.z) * (.6 + .4 * sin(uTear.w * (1.5 + 3. * seed.w) + seed.x * 40.)) * smoothstep(.12, .5, c.w);
}`;
const DUST_FRAG = /* glsl */`
precision highp float; precision highp int; in vec2 vQ; in float vI; layout(location = 0) out vec4 outColor; uniform vec3 uWarm; ${SCREEN_FRAG}
void main() { float d = dot(vQ, vQ); if (d > 1. || clearance() < 0.) discard; outColor = vec4(uWarm * vI * (1. - d) * 1.5, 1.); }`;

export class Portal {
  constructor({ shared, renderer }) {
    const v = x => ({ value: x }), group = this.group = new THREE.Group(); group.name = 'portal'; this.shared = shared; this.renderer = renderer; this.calm = false; this.light = { pos: new THREE.Vector3(), color: new THREE.Vector3(), radius: 10 }; this.blank = new THREE.DataTexture(new Uint8Array([255, 214, 160, 255]), 1, 1); this.blank.needsUpdate = true;
    this.u = { uTear: v(new THREE.Vector4(START, START, 0, 0)), uEye: v(new THREE.Vector3(0, 1.6, 3)), uWarm: v(new THREE.Vector3(...MORNING)), uFlare: v(0), uPull: v(0), uSun: v(0), tView: v(this.blank), uClip: v(new THREE.Matrix4()), uAxes: v(new THREE.Matrix3()), uPx: v(new THREE.Vector2(1, 1)), uCols: v(CRYSTALS.map(c => new THREE.Vector3(...c.color))), tNoise: v(acquireNoise()) };
    this.mats = []; this.geos = []; this.inv = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); const base = screenUniforms(shared), r = rng(2350);
    const mesh = (name, geo, vert, frag, order) => { const m = overlay(new THREE.ShaderMaterial({ name: 'portal ' + name, glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide })); m.uniforms = { ...base, ...this.u }; const o = new THREE.Mesh(geo, m); o.layers.set(LAYER.GLASS); o.renderOrder = order; o.frustumCulled = false; o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; group.add(o); this.mats.push(m); this.geos.push(geo); return o; };
    const grid = (xs, rows) => { const p = new Float32Array(xs.length * rows * 2), idx = []; for (let j = 0, k = 0; j < rows; j++) for (const x of xs) { p[k++] = x; p[k++] = j / (rows - 1); } for (let j = 0; j < rows - 1; j++) for (let i = 0; i < xs.length - 1; i++) { const a = j * xs.length + i, b = a + xs.length; idx.push(a, a + 1, b, a + 1, b + 1, b); } const g = new THREE.BufferGeometry(); g.setAttribute('at', new THREE.BufferAttribute(p, 2)); g.setIndex(idx); return g; };
    const half = [...Array.from({ length: IN }, (_, i) => (i + 1) / IN), ...Array.from({ length: SIDE }, (_, i) => 1 + (i + 1) / SIDE)], xs = [...half.map(x => -x).reverse(), 0, ...half];
    // threads: a ribbon that is widened on screen, so it is a hair near by and never less than a pixel far away
    const ribbon = new THREE.InstancedBufferGeometry(), at = [], ix = []; for (let i = 0; i <= STEPS; i++) { at.push(i / STEPS, -1, i / STEPS, 1); if (i < STEPS) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } ribbon.setAttribute('at', new THREE.BufferAttribute(new Float32Array(at), 2)); ribbon.setAttribute('id', new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 2, 3, 4]), 1)); ribbon.setIndex(ix); ribbon.instanceCount = THREADS;
    const dust = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(MOTES * 4); for (let i = 0; i < seeds.length; i++) seeds[i] = r(); dust.setAttribute('at', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2)); dust.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4)); dust.setIndex([0, 1, 2, 0, 2, 3]); dust.instanceCount = MOTES;
    const screen = new THREE.BufferGeometry(); screen.setAttribute('at', new THREE.BufferAttribute(new Float32Array([-1, -1, 3, -1, -1, 3]), 2));
    this.parts = [mesh('floor', grid([-1, 1], 2), FLOOR_VERT, FLOOR_FRAG, 20), mesh('film', grid(xs, ROWS), VERT, FRAG, 21), mesh('shaft', screen, AIR_VERT, SHAFT_FRAG, 22), mesh('threads', ribbon, THREAD_VERT, THREAD_FRAG, 23), mesh('dust', dust, DUST_VERT, DUST_FRAG, 24)]; this.reset();
  }
  reset() { this.time = -1; this.span = 3.1; this.closing = -1; this.width = 0; this.speed = 0; this.flare = 0; this.openness = 0; this.show(false); this.light.color.set(0, 0, 0); this.light.radius = 0; }
  show(on) { for (const m of this.parts) m.visible = on; }
  /** Make everything visible, so that one hidden frame compiles and uploads it all. */
  warm(on) { this.show(on || this.time >= 0); }

  /** Tear it open. After `seconds` the last threads let go; the sound `portalOpen` has the same moment at 3.1. */
  open(seconds = 3.1) { this.time = 0; this.span = seconds; this.closing = -1; this.width = 0; this.speed = 0; this.flare = 0; this.done = false; this.show(true); }
  close(seconds = 1.1) { if (this.time < 0 || this.closing >= 0) return; this.closing = 0; this.closeIn = seconds; this.from = this.width; }
  /** What lies behind it: a picture as large as the screen (any resolution), taken through a camera that stands there as the player stands here. */
  setView(texture) { this.u.tView.value = texture || this.blank; }

  update(t, dt, camera) {
    const g = this.group; g.updateWorldMatrix(true, false); for (const m of this.parts) m.matrixWorld.copy(g.matrixWorld); if (this.time < 0) return; const u = this.u, k = (this.time += dt) / this.span, T = this.time, tear = u.uTear.value;
    // ---- a scratch that grows both ways, then a gap that every thread tries to keep shut, then nothing holds it any more
    const grow = easeOut(k / .30, 2.4), foot = lerp(START, FOOT, easeOut((k - .02) / .40, 2)), head = lerp(START, TOP, grow); const pull = smooth(.16, .34, k) * .030 + .53 * clamp((k - .22) / .78) ** 2.3, n = Math.max(1, Math.ceil(dt / .01)), h = dt / n;
    if (this.closing >= 0) { const c = clamp((this.closing += dt) / this.closeIn); this.width = this.from * (1 - c * c * (3 - 2 * c)); this.flare = 0; if (c >= 1) { this.reset(); return; } }
    else if (k < 1) { this.width = pull * (1 + .03 * Math.sin(T * 47) * Math.exp(-((T * 5.3) % 1) * 5) * smooth(.3, .6, k)); this.speed = 0; }
    else { if (!this.done) { this.done = true; this.flare = this.calm ? .25 : 1; this.speed = 1.2; } const goal = 1 + .012 * Math.sin(T * .9) + .008 * Math.sin(T * 2.3); for (let i = 0; i < n; i++) { this.speed += ((goal - this.width) * 95 - this.speed * 11) * h; this.width += this.speed * h; } this.flare *= Math.exp(-dt * 1.5); }
    const W = this.width, shut = this.closing >= 0 ? 1 - W / Math.max(this.from, .01) : 0; tear.set(lerp(foot, START, shut * .8), lerp(head, START, shut * .8), W, t % 3600); this.openness = clamp(W); u.uFlare.value = this.flare; u.uPull.value = this.closing >= 0 ? 0 : .055 * smooth(0, .30, k) * (1 - smooth(.72, 1, k)) + (k < 1 ? 0 : -.05 * Math.exp(-(T - this.span) * 3.2) * Math.sin((T - this.span) * 17) * (this.calm ? .3 : 1)); u.uSun.value = smooth(.002, .10, W) * (.35 + .65 * smooth(.1, .8, W));
    if (camera) { this.inv.copy(g.matrixWorld).invert(); u.uEye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.inv); u.uAxes.value.setFromMatrix4(this.vp.multiplyMatrices(this.inv, camera.matrixWorld)); u.uClip.value.multiplyMatrices(camera.projectionMatrix, this.vp.multiplyMatrices(camera.matrixWorldInverse, g.matrixWorld)); } u.uPx.value.copy(this.shared.uSceneSize.value).multiplyScalar(.5);
    const L = this.light, I = .05 * smooth(0, .2, k) + 1.15 * W ** .8 + .9 * this.flare; L.pos.set(0, 1.12, .06).applyMatrix4(g.matrixWorld); L.color.set(...MORNING_).multiplyScalar(I); L.radius = 10;
  }
  /** Did somebody who walked from `prev` to `next` go through the opening? Points anywhere on the vertical through the body. */
  contains(prev, next) {
    if (this.openness < .5) return false; const inv = this.inv.copy(this.group.matrixWorld).invert(), a = this.a.copy(prev).applyMatrix4(inv), b = this.b.copy(next).applyMatrix4(inv); if (a.z === b.z || a.z * b.z > 0 || Math.abs(a.z - b.z) > 3) return false;
    const x = a.x + (b.x - a.x) * a.z / (a.z - b.z); return Math.abs(x) < HALF * this.openness;
  }
  dispose() { for (const m of this.mats) m.dispose(); for (const g of this.geos) g.dispose(); this.blank.dispose(); releaseNoise(); this.group.removeFromParent(); }
}
const MORNING_ = [1, .80, .55];
