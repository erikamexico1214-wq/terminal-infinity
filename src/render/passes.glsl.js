// Full-screen shaders of the frame pipeline. All colour is linear HDR until FINAL.
import { CELL_GLSL, CELL, CELL_TEX } from './surface.js';
import { BEAM_GLSL } from './lighting.glsl.js';

export const FS_VERT = /* glsl */`out vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

export const NOISE_GLSL = /* glsl */`
// interleaved gradient noise, offset per frame: cheap, and its spectrum is kind to temporal accumulation
float ign(vec2 p, float f) { p += 5.588238 * mod(f, 64.); return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

// Positions come back relative to the camera, so reprojection stays exact however far the player has walked.
export const DEPTH_GLSL = /* glsl */`
uniform sampler2D tDepth; uniform mat4 uInvRel; uniform vec3 uCam;
vec3 relAt(vec2 uv, float d) { vec4 p = uInvRel * vec4(uv * 2. - 1., d * 2. - 1., 1.); return p.xyz / p.w; }
`;

// ------------------------------------------------------------------ haze: air you can see
// The light in the air comes from the cell each sample is in, so dark stretches stay dark and lit ones glow.
export const HAZE_FRAG = /* glsl */`
precision highp float; precision highp int;
in vec2 vUv; layout(location = 0) out vec4 outColor;
uniform sampler2D tColor; uniform float uFrame; uniform float uFogDensity; uniform float uTime; uniform int uSteps;
uniform vec4 uPt[3]; uniform vec3 uPtCol[3]; uniform float uGlow;
${DEPTH_GLSL}${CELL_GLSL}${NOISE_GLSL}${BEAM_GLSL}
vec3 airLight(vec3 p, out float inside) {
  float iz = floor(p.z / ${CELL.toFixed(1)} + .5), row = floor(iz / 4. + .25) * 4., dz = p.z - row * ${CELL.toFixed(1)}, fx, k;
  inside = step(abs(dz), 12.);
  vec3 a, b;
  if (inside > .5) { fx = p.x / ${CELL.toFixed(1)}; k = floor(fx); ivec2 c = ivec2(int(k), int(row)); a = cellTexel(c, 2).a * cellTexel(c, 0).rgb; b = cellTexel(c + ivec2(1, 0), 2).a * cellTexel(c + ivec2(1, 0), 0).rgb; fx -= k; }
  else {
    float ix = floor(p.x / ${CELL.toFixed(1)} + .5); ivec2 c = ivec2(int(ix), int(iz)); float ex = step(abs(p.x - ix * ${CELL.toFixed(1)}), 4.) * step(1e-4, cellTexel(c, 2).a); inside = ex;
    if (ex < .5) return vec3(0.);
    fx = p.z / ${CELL.toFixed(1)}; k = floor(fx); ivec2 d = ivec2(int(ix), int(k)); a = cellTexel(d, 2).a * cellTexel(d, 0).rgb; b = cellTexel(d + ivec2(0, 1), 2).a * cellTexel(d + ivec2(0, 1), 0).rgb; fx -= k;
  }
  return mix(a, b, smoothstep(.15, .85, fx));
}
void main() {
  vec3 col = texture(tColor, vUv).rgb; if (any(isnan(col)) || any(isinf(col))) col = vec3(0.); float d = texture(tDepth, vUv).r;
  vec3 rd = relAt(vUv, min(d, .99999)); float len = length(rd); rd /= len; float tmax = min(len, 190.);
  float j = ign(gl_FragCoord.xy, uFrame), trans = 1.; vec3 scat = vec3(0.); float prev = 0.;
  for (int i = 0; i < uSteps; i++) {
    float s = (float(i) + j) / float(uSteps), t = tmax * s * s * .35 + tmax * s * .65; vec3 p = uCam + rd * t; float inside; vec3 L = airLight(p, inside);
    float drift = .82 + .18 * sin(p.x * .21 + uTime * .07 + sin(p.z * .33 - uTime * .05) * 1.7), dens = uFogDensity * inside * max(1.25 - .16 * p.y, 0.) * drift, seg = t - prev; prev = t;
    dens *= 1. + 9. * smoothstep(95., 175., t); float a = exp(-dens * seg); scat += trans * (1. - a) * (L + beamAir(p) * .42); trans *= a;
  }
  // light scattered around crystals, the machine and the portal: closed-form integral of 1/r^2 along the ray
  vec3 glow = vec3(0.);
  for (int i = 0; i < 3; i++) if (uPt[i].w > 0.) {
    vec3 q = uPt[i].xyz - uCam; float b = dot(q, rd), h = sqrt(max(dot(q, q) - b * b, 0.) + .012); glow += uPtCol[i] * (atan((len - b) / h) + atan(b / h)) / h * exp(-b * uFogDensity * .6);
  }
  outColor = vec4(col * trans + scat + glow * uGlow, 1.);
}`;

// ------------------------------------------------------------------ temporal anti-aliasing + upsampling
export const TAA_FRAG = /* glsl */`
precision highp float; in vec2 vUv; layout(location = 0) out vec4 outColor;
uniform sampler2D tCur; uniform sampler2D tHist; uniform vec2 uCurSize; uniform vec2 uOutSize; uniform vec2 uJitter; uniform mat4 uPrevRel; uniform float uReset; uniform float uBlend;
${DEPTH_GLSL}
vec3 enc(vec3 c) { c = c / (1. + max(c.r, max(c.g, c.b))); return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); }
vec3 dec(vec3 y) { vec3 c = vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); return max(c, 0.) / max(1. - max(c.r, max(c.g, c.b)), 1e-3); }
vec4 catmull(sampler2D t, vec2 uv, vec2 size) {
  vec2 p = uv * size, c = floor(p - .5) + .5, f = p - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2;
  vec2 a = (c - 1.) / size, b = (c + w2 / w12) / size, d = (c + 2.) / size;
  vec4 s = texture(t, vec2(b.x, a.y)) * (w12.x * w0.y) + texture(t, vec2(a.x, b.y)) * (w0.x * w12.y) + texture(t, b) * (w12.x * w12.y) + texture(t, vec2(d.x, b.y)) * (w3.x * w12.y) + texture(t, vec2(b.x, d.y)) * (w12.x * w3.y);
  return s / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y);
}
void main() {
  vec2 px = vUv * uCurSize - uJitter, base = floor(px) + .5; ivec2 ib = ivec2(floor(px));                 // jitter moved the image, so look where this pixel's content landed
  vec3 m = vec3(0.), m2 = vec3(0.), acc = vec3(0.), mn = vec3(1e9), mx = vec3(-1e9); float w = 0., best = 0., near = 1.; ivec2 nearP = ib, lim = ivec2(uCurSize) - 1;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(ib + ivec2(x, y), ivec2(0), lim); vec3 rgb = texelFetch(tCur, q, 0).rgb; if (any(isnan(rgb))) rgb = vec3(0.); vec3 c = enc(rgb); vec2 o = vec2(q) + .5 - px; float k = exp(-2.29 * dot(o, o));
    acc += c * k; w += k; best = max(best, k); m += c; m2 += c * c; mn = min(mn, c); mx = max(mx, c); float d = texelFetch(tDepth, q, 0).r; if (d < near) { near = d; nearP = q; }
  }
  vec3 cur = acc / w; m /= 9.; vec3 sd = sqrt(max(m2 / 9. - m * m, 0.));
  vec4 pp = uPrevRel * vec4(relAt(vUv, near), 1.); vec2 pv = pp.xy / pp.w * .5 + .5; bool off = any(lessThan(pv, vec2(0.))) || any(greaterThan(pv, vec2(1.))) || uReset > .5;
  if (off) { outColor = vec4(dec(cur), 1.); return; }
  vec4 h = catmull(tHist, pv, uOutSize); vec3 hist = enc(max(h.rgb, 0.));
  float speed = length((pv - vUv) * uOutSize), g = mix(1.35, .85, clamp(speed * .08, 0., 1.)); vec3 lo = max(mn, m - sd * g), hi = min(mx, m + sd * g), ctr = .5 * (lo + hi), ext = .5 * (hi - lo) + 1e-4, dv = hist - ctr, u = abs(dv / ext); float mu = max(u.x, max(u.y, u.z));
  // While the picture stands still a thin line may fall between the samples for a frame, and a lamp may change: then give in slowly, or the
  // slats of the ceiling break up into dashes. Another colour or a very
  // different brightness means that somebody has walked in or out of this spot: that is believed at once.
  if (mu > 1.) { vec3 fit = ctr + dv / mu, e = hist - fit; float other = (abs(e.x) + 3.5 * length(e.yz)) / (hist.x + fit.x + .02); hist = mix(hist, fit, max(mix(.35, 1., smoothstep(.16, .40, other)), clamp(speed * .5, 0., 1.))); }
  float a = uBlend * mix(.45, 1., best) + clamp(speed * .004, 0., .10); outColor = vec4(dec(mix(hist, cur, clamp(a, 0., 1.))), 1.);
}`;

// ------------------------------------------------------------------ bloom
export const BLOOM_DOWN = /* glsl */`
precision highp float; in vec2 vUv; layout(location = 0) out vec4 outColor; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst;
vec3 s(float x, float y) { vec3 c = min(texture(tSrc, vUv + vec2(x, y) * uTexel).rgb, vec3(40.)); return c; }
float kw(vec3 c) { return uFirst > .5 ? 1. / (1. + max(c.r, max(c.g, c.b))) : 1.; }
void main() {
  vec3 a = s(-2., 2.), b = s(0., 2.), c = s(2., 2.), d = s(-2., 0.), e = s(0., 0.), f = s(2., 0.), g = s(-2., -2.), h = s(0., -2.), i = s(2., -2.), j = s(-1., 1.), k = s(1., 1.), l = s(-1., -1.), m = s(1., -1.);
  vec3 g0 = (j + k + l + m) * .25, g1 = (a + b + d + e) * .25, g2 = (b + c + e + f) * .25, g3 = (d + e + g + h) * .25, g4 = (e + f + h + i) * .25;
  float w0 = .5 * kw(g0), w1 = .125 * kw(g1), w2 = .125 * kw(g2), w3 = .125 * kw(g3), w4 = .125 * kw(g4);
  outColor = vec4((g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.);
}`;
export const BLOOM_UP = /* glsl */`
precision highp float; in vec2 vUv; layout(location = 0) out vec4 outColor; uniform sampler2D tSrc; uniform sampler2D tAdd; uniform vec2 uTexel; uniform float uMix;
void main() {
  vec3 c = vec3(0.); float r = 1.1;
  c += texture(tSrc, vUv + uTexel * vec2(-r, -r)).rgb + texture(tSrc, vUv + uTexel * vec2(r, -r)).rgb + texture(tSrc, vUv + uTexel * vec2(-r, r)).rgb + texture(tSrc, vUv + uTexel * vec2(r, r)).rgb;
  c += 2. * (texture(tSrc, vUv + uTexel * vec2(-r, 0.)).rgb + texture(tSrc, vUv + uTexel * vec2(r, 0.)).rgb + texture(tSrc, vUv + uTexel * vec2(0., -r)).rgb + texture(tSrc, vUv + uTexel * vec2(0., r)).rgb) + 4. * texture(tSrc, vUv).rgb;
  outColor = vec4(mix(texture(tAdd, vUv).rgb, c / 16., uMix), 1.);
}`;
// 1x1 running estimate of scene brightness: the eye adapting when you walk into a dark stretch
export const EXPOSE_FRAG = /* glsl */`
precision highp float; layout(location = 0) out vec4 outColor; uniform sampler2D tSrc; uniform sampler2D tPrev; uniform float uRate; uniform float uReset;
void main() { float s = 0., w = 0.; for (int y = 0; y < 5; y++) for (int x = 0; x < 8; x++) { vec2 u = (vec2(x, y) + .5) / vec2(8., 5.); float k = 1. - .7 * length(u - .5); s += log(max(dot(textureLod(tSrc, u, 0.).rgb, vec3(.2126, .7152, .0722)), 1e-4)) * k; w += k; }
  float l = s / w, p = texelFetch(tPrev, ivec2(0), 0).r; outColor = vec4(uReset > .5 ? l : mix(p, l, uRate), 0., 0., 1.); }`;

// ------------------------------------------------------------------ final: lens, film, display
export const FINAL_FRAG = /* glsl */`
precision highp float; in vec2 vUv; layout(location = 0) out vec4 outColor;
uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tWide; uniform sampler2D tExp; uniform vec2 uSize; uniform float uTime; uniform float uExposure; uniform float uBloom; uniform float uGrain; uniform float uVignette; uniform float uAberration; uniform float uStrain; uniform vec3 uTint; uniform float uFlash; uniform vec4 uFade; uniform float uWarp; uniform float uSharp; uniform float uAuto;
${NOISE_GLSL}
// AgX (Troy Sobotka), polynomial fit by Benjamin Wrensch
vec3 agx(vec3 c) {
  const mat3 I = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104);
  c = I * max(c, 0.); c = clamp((log2(max(c, 1e-10)) + 12.47393) / (4.026069 + 12.47393), 0., 1.); vec3 x2 = c * c, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232;
}
vec3 agxOut(vec3 c) { const mat3 O = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116); return pow(max(O * c, 0.), vec3(2.2)); }
void main() {
  vec2 c = vUv - .5; float r2 = dot(c * vec2(uSize.x / uSize.y, 1.), c * vec2(uSize.x / uSize.y, 1.)); vec2 uv = vUv;
  uv += c * r2 * (-.012 + uWarp * .22 * sin(r2 * 18. - uTime * 5.)); vec2 ca = c * r2 * uAberration;
  vec3 col = vec3(texture(tScene, uv - ca).r, texture(tScene, uv).g, texture(tScene, uv + ca).b);
  vec2 t = 1. / uSize; vec3 blur = .25 * (texture(tScene, uv + vec2(t.x, 0.)).rgb + texture(tScene, uv - vec2(t.x, 0.)).rgb + texture(tScene, uv + vec2(0., t.y)).rgb + texture(tScene, uv - vec2(0., t.y)).rgb);
  vec3 sh = (col - blur) * uSharp; col = max(col + clamp(sh, -.12 * (col + .02), .12 * (col + .02)), 0.);
  vec3 bloom = texture(tBloom, uv).rgb, wide = texture(tWide, uv).rgb;
  col = mix(col, bloom, uBloom) + wide * vec3(1.2, .55, .30) * uBloom * .10;                                       // last term: halation, red light bouncing off the film base
  // The eye opens up a little in the dark and never enough: a hall without tubes has to stay a hall without tubes.
  float dk = -1.55 - texelFetch(tExp, ivec2(0), 0).r, ev = uAuto * (dk > 0. ? .66 * (1. - exp(-dk * .5)) : max(dk * .42, -.75));
  float vig = 1. - uVignette * smoothstep(.12, 1.05, r2 * 1.35) - uStrain * smoothstep(.05, .75, r2) * .75;
  col *= uExposure * exp2(ev) * uTint * max(vig, 0.); col += uFlash * vec3(1., .97, .9);
  float l0 = dot(col, vec3(.2126, .7152, .0722)); vec3 a = agx(col);
  a = clamp(a, 0., 1.); a = mix(a, a * a * (3. - 2. * a), .50); float l = dot(a, vec3(.2126, .7152, .0722)); a = max(l + (a - l) * 1.20, 0.);      // contrast round the middle and some colour back after AgX: deep shadows, lamps that hurt
  a += vec3(-.004, .003, .007) * (1. - smoothstep(0., .35, l));                                                     // night stock: shadows lean blue-green
  vec3 o = agxOut(a);
  float g = hash12(gl_FragCoord.xy + fract(uTime * 7.13) * 831.7) + hash12(gl_FragCoord.yx * 1.31 + fract(uTime * 3.71) * 517.3) - 1.;
  o = max(o + g * uGrain * (.018 + .16 * sqrt(max(l, 0.)) * (1. - l)) * .55 * (.25 + o), 0.);
  o = mix(o, uFade.rgb, uFade.a); vec3 s = mix(o * 12.92, 1.055 * pow(o, vec3(1. / 2.4)) - .055, step(.0031308, o));
  outColor = vec4(s + (hash12(gl_FragCoord.xy + 17.) - .5) / 255., 1.);
}`;

// ------------------------------------------------------------------ contact shadows: people seen from below, blurred
/** What a thing at height h (metres) leaves in the contact picture: r where it nearly touches the floor, g the room it takes from the light. */
export const CONTACT_OUT = 'vec4(.95 * exp(-h * 6.), min(1., 1.25 * exp(-h * .55)), 0., 1.)';
export const CONTACT_BLUR = /* glsl */`
precision highp float; in vec2 vUv; layout(location = 0) out vec4 outColor; uniform sampler2D tSrc; uniform vec2 uDir;
void main() { vec2 s = vec2(0.); float w = 0.; for (int i = -6; i <= 6; i++) { float k = exp(-float(i * i) * .075), o = float(i); s += vec2(texture(tSrc, vUv + uDir * o * .8).r, texture(tSrc, vUv + uDir * o * 3.6).g) * k; w += k; } outColor = vec4(s / w, 0., 1.); }`;

// ------------------------------------------------------------------ environment prefilter (GGX, filtered importance sampling)
export const PREFILTER_FRAG = /* glsl */`
precision highp float; in vec2 vUv; layout(location = 0) out vec4 outColor; uniform samplerCube tEnv; uniform int uFace; uniform float uRough; uniform float uSrcSize;
vec3 dirOf(int f, vec2 p) { return f == 0 ? vec3(1., -p.y, -p.x) : f == 1 ? vec3(-1., -p.y, p.x) : f == 2 ? vec3(p.x, 1., p.y) : f == 3 ? vec3(p.x, -1., -p.y) : f == 4 ? vec3(p.x, -p.y, 1.) : vec3(-p.x, -p.y, -1.); }
void main() {
  vec3 N = normalize(dirOf(uFace, vUv * 2. - 1.)), up = abs(N.y) < .99 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), T = normalize(cross(up, N)), B = cross(N, T); float a = uRough * uRough, a2 = a * a, w = 0.; vec3 c = vec3(0.);
  const int S = 40;
  for (int i = 0; i < S; i++) {
    float u = (float(i) + .5) / float(S), v = fract(float(i) * .61803398875), ct = sqrt((1. - u) / (1. + (a2 - 1.) * u)), st = sqrt(1. - ct * ct), ph = 6.2831853 * v; vec3 H = T * st * cos(ph) + B * st * sin(ph) + N * ct, L = 2. * dot(N, H) * H - N; float nl = dot(N, L);
    if (nl > 0.) { float q = ct * ct * (a2 - 1.) + 1., D = a2 / (3.14159 * q * q), pdf = D * .25 + 1e-4, om = 1. / (float(S) * pdf), op = 12.566 / (6. * uSrcSize * uSrcSize), lod = uRough < .02 ? 0. : max(0., .5 * log2(om / op) + .6); c += min(textureLod(tEnv, L, lod).rgb, vec3(24.)) * nl; w += nl; }
  }
  outColor = vec4(c / max(w, 1e-4), 1.);
}`;
