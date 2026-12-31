// Shaders for people and what they carry. Three programs:
//   main     per-pixel normals, skin / cloth / hair / eye / polished shading
//   MIRROR   the cheap version seen in the floor reflection
//   contact  darkness by height above the floor, drawn from below by the engine to make soft contact shadows
//
// Bones live in one float texture: a row per person, three texels (a 3x4 matrix) per bone. Everything a person wears uses
// the same row, so bags follow the same matrices as the body without any extra bookkeeping.
import { LIGHTING_GLSL } from '../render/lighting.glsl.js';
import { CONTACT_OUT } from '../render/passes.glsl.js';

export const KIND = { PLAIN: 0, EYE: 1, HEAD: 2, CLOTH: 3, HAIR: 4, SCREEN: 5, METAL: 6 };     // must match pipeline/humans.py

const SKIN_GLSL = /* glsl */`
in vec4 joint; in vec4 weight; in vec2 oct;
uniform highp sampler2D uBones; uniform float uRow; uniform float uStep;
vec3 skinned; vec3 skinnedN;
void skin() {
  int row = int(uRow + .5); vec4 r0 = vec4(0.), r1 = vec4(0.), r2 = vec4(0.);
  for (int k = 0; k < 4; k++) {
    float w = weight[k]; if (w <= 0.) continue; int j = int(joint[k] + .5) * 3;
    r0 += w * texelFetch(uBones, ivec2(j, row), 0); r1 += w * texelFetch(uBones, ivec2(j + 1, row), 0); r2 += w * texelFetch(uBones, ivec2(j + 2, row), 0);
  }
  vec4 p = vec4(position * uStep, 1.); skinned = vec3(dot(r0, p), dot(r1, p), dot(r2, p));
  vec3 n = vec3(oct, 1. - abs(oct.x) - abs(oct.y)); float t = max(-n.z, 0.); n.xy -= t * vec2(n.x >= 0. ? 1. : -1., n.y >= 0. ? 1. : -1.); n = normalize(n);
  skinnedN = vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n));
}`;

export const VERT = /* glsl */`
in vec4 mask;                              // self-occlusion, skin (on luggage: which tint), fuzz, kind of surface
${SKIN_GLSL}
out vec3 vPos; out vec3 vNrm; out vec2 vUv; out vec3 vMask; flat out int vKind;
void main() {
  skin(); vec4 w = modelMatrix * vec4(skinned, 1.);
  vPos = w.xyz; vNrm = mat3(modelMatrix) * skinnedN; vUv = uv / 4096.; vMask = mask.xyz; vKind = int(mask.w * 255. + .5);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const FRAG = /* glsl */`
precision highp float; precision highp int;
in vec3 vPos; in vec3 vNrm; in vec2 vUv; in vec3 vMask; flat in int vKind;
uniform sampler2D tColor; uniform sampler2D tNormal;
uniform vec3 uTint[4]; uniform float uGear; uniform vec3 uHair; uniform vec4 uScreen; uniform vec3 uScreenDir; uniform float uAlpha; uniform float uTexel; uniform float uFrame; uniform float uDither;
layout(location = 0) out vec4 outColor;
${LIGHTING_GLSL}
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }

// Split-sum environment response, analytic fit (Karis).
vec2 envBrdf(float rough, float nv) {
  vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04); float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; return vec2(-1.04, 1.04) * a + r.zw;
}
float ggx(vec3 n, vec3 v, vec3 l, float rough) {          // D * V * n.l, without Fresnel
  vec3 h = normalize(l + v); float a = max(rough * rough, .002), a2 = a * a, nl = max(dot(n, l), 0.), nv = max(dot(n, v), 1e-3), nh = max(dot(n, h), 0.), q = nh * nh * (a2 - 1.) + 1.;
  return a2 / (3.14159 * q * q) * .25 / mix(nl * nv, 1., .5 * a + .02) * nl;
}

// The ambient cube read back with a linear term: a face that points straight ahead must still react when a pore or a fold tips
// it towards the ceiling, and the plain squared blend is flat exactly there.
vec3 daylight(vec3 n) {
  vec3 n2 = n * n, e = n2.x * .5 * (uAmb[0] + uAmb[1]) + n2.y * .5 * (uAmb[2] + uAmb[3]) + n2.z * .5 * (uAmb[4] + uAmb[5]) + n.x * .5 * (uAmb[0] - uAmb[1]) + n.y * .5 * (uAmb[2] - uAmb[3]) + n.z * .5 * (uAmb[4] - uAmb[5]); vec3 c = ambientCube(n);
  return max(mix(c, e, .8), .3 * c);
}
// What a glossy surface sees: the same cube, but the ceiling is mostly dark tile with a few very bright tubes.
vec3 surroundings(vec3 r, float rough) { return ambientCube(r) * mix(1., 1.9, smoothstep(-.05, .55, r.y) * (1.15 - rough)); }

void main() {
  vec3 toCam = cameraPosition - vPos; float dist = length(toCam); vec3 V = toCam / dist, Ng = normalize(vNrm); int kind = vKind; bool inside = !gl_FrontFacing;
  if (inside) { if (kind == ${KIND.HAIR}) discard; Ng = -Ng; }     // hair cards come with their own back sides; the inside of a collar is just dark cloth
  vec2 st = vec2(vUv.x, 1. - vUv.y); vec4 tex = texture(tColor, st);
  if (uAlpha > 0.) {
    // Coverage thins out in the smaller mips, so it is boosted with the mip level; the edge is one pixel wide at any distance.
    vec2 q = fwidth(st) * uTexel; float lod = max(0., log2(max(q.x, q.y))), a = tex.a * (1. + lod * .3);
    if (uDither > .5) { float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(uFrame, 64.), vec2(.06711056, .00583715)))); if (a < .12 + .76 * n) discard; }
    else { a = (a - .42) / max(fwidth(a), 1e-3) + .5; if (a < .5) discard; }
  }
  float ao = vMask.x * (inside ? .3 : 1.), skin = uGear < .5 && (kind == ${KIND.HEAD} || kind == ${KIND.CLOTH} || kind == ${KIND.PLAIN}) ? vMask.y : 0., fuzz = vMask.z * (1. - skin);
  float hair = kind == ${KIND.HAIR} ? 1. : kind == ${KIND.HEAD} ? 1. - skin : 0.;
  vec3 alb = tex.rgb * mix(vec3(1.), uTint[uGear > .5 ? int(vMask.y * 255. + .5) : 0], kind == ${KIND.CLOTH} ? 1. - skin : 0.) * mix(vec3(1.), uHair, hair);

#ifdef MIRROR
  vec3 L0 = daylight(Ng) * ao + pointDiffuse(vPos, Ng, .3); vec3 color = alb * L0;
  if (kind == ${KIND.SCREEN}) color = tex.rgb * uScreen.w;
  outColor = vec4(min(color, vec3(40.)), dist); return;
#else
  // ---- normal map, in a tangent frame rebuilt from screen derivatives
  vec3 nr = texture(tNormal, st).rgb; float rough = clamp(nr.b, .08, 1.); vec3 N = Ng, T = vec3(0.), Bt = vec3(0.);
  vec3 dpx = dFdx(vPos), dpy = dFdy(vPos); vec2 dx = dFdx(vUv), dy = dFdy(vUv); float det = dx.x * dy.y - dx.y * dy.x;
  if (abs(det) > 1e-14) {
    T = (dpx * dy.y - dpy * dx.y) * sign(det); Bt = (dpy * dx.x - dpx * dy.x) * sign(det); T -= Ng * dot(Ng, T); Bt -= Ng * dot(Ng, Bt); float s = inversesqrt(max(max(dot(T, T), dot(Bt, Bt)), 1e-20)); T *= s; Bt *= s;
    vec2 n2 = (nr.rg * 2. - 1.) * clamp(1.5 - dist * .05, .25, 1.) * (kind == ${KIND.EYE} ? 0. : 1.05); N = normalize(Ng + T * n2.x + Bt * n2.y);
  }
  float nv = clamp(dot(N, V), .001, 1.);

  // ---- light. The ambient cube knows how much arrives from where; the brightest direction doubles as a soft key light
  // so that skin, shoes and hair get highlights instead of an even sheen.
  vec3 key = vec3(lum(uAmb[0]) - lum(uAmb[1]), lum(uAmb[2]) - lum(uAmb[3]), lum(uAmb[4]) - lum(uAmb[5])); float keyI = length(key); key = keyI > 1e-4 ? key / keyI : vec3(0., 1., 0.);
  vec3 keyCol = (uAmb[2] + .25 * (uAmb[0] + uAmb[1] + uAmb[4] + uAmb[5])) * .5; keyCol *= keyI / max(lum(keyCol), 1e-4);
  vec3 L;
  if (skin > .02) {                                              // light bleeds sideways under skin, red furthest: each channel sees a differently softened normal
    vec3 Nr = normalize(mix(Ng, N, .30)), Ns = normalize(mix(Ng, N, .62)); vec3 soft = vec3(daylight(Nr).r, daylight(Ns).g, daylight(N).b) + vec3(pointDiffuse(vPos, Nr, .55).r, pointDiffuse(vPos, Ns, .32).g, pointDiffuse(vPos, N, .22).b);
    L = mix(daylight(N) + pointDiffuse(vPos, N, .3), soft, skin);
  } else L = daylight(N) + pointDiffuse(vPos, N, .25);
  vec3 aoCol = mix(vec3(ao), pow(vec3(max(ao, .001)), vec3(.74, .96, 1.06)), skin);                             // occluded skin turns red, not grey
  if (uScreen.w > 0.) {                                          // the phone in their hand is a lamp
    vec3 d = uScreen.xyz - vPos; float r2 = dot(d, d); vec3 l = d * inversesqrt(r2); L += vec3(.62, .84, 1.12) * (uScreen.w * .011 * max(0., (dot(N, l) + .25) / 1.25) * max(0., -dot(l, uScreenDir) + .15) / (r2 + .012));
  }
  vec3 color = alb * L * aoCol;

  // ---- reflections
  float f0 = kind == ${KIND.METAL} ? .55 : skin > .5 ? .028 : .04, so = clamp(pow(nv + ao, exp2(-16. * rough - 1.)) - 1. + ao, 0., 1.); vec3 F0 = kind == ${KIND.METAL} ? alb : vec3(f0);
  vec3 R = reflect(-V, N); vec2 e = envBrdf(rough, nv); vec3 spec = surroundings(R, rough) * (F0 * e.x + e.y * (1. - .55 * fuzz)) * so;
  float keep = 1. - .75 * fuzz;
  if (hair > .5) {                                               // strands: the highlight runs across them
    vec3 S = normalize(Bt + N * .12 + 1e-4), h = normalize(key + V); float th = dot(S, h), ring = pow(max(1. - th * th, 0.), 46.) * .035 + pow(max(1. - th * th, 0.), 9.) * .012; spec = spec * .35 + keyCol * ring * so * (alb * 3. + .3) * max(0., dot(Ng, key) * .5 + .5);
  } else spec += (F0 + .3 * F0 * pow(1. - nv, 4.)) * keyCol * 3.14159 * ggx(N, V, key, max(rough, .18)) * so * keep;
  spec += pointSpecular(vPos, N, V, max(rough, .12), F0) * keep;
  if (kind == ${KIND.EYE}) {                                     // somewhere along the concourse there is always a tube that this wet surface can see
    vec3 up = normalize(V + vec3(0., .82, 0.) + .22 * normalize(cross(V, vec3(0., 1., 0.)))); color *= .74 * mix(ao, 1., .3); spec = ambientCube(R) * .024 * so + keyCol * 3.14159 * .010 * ggx(Ng, V, up, .115) * smoothstep(.12, .45, ao);
  }
  color += spec;

  // ---- cloth: fibres standing off the surface catch light at grazing angles
  color += fuzz * pow(1. - nv, 3.2) * ambientCube(normalize(N + V * .4)) * (alb * .9 + .035) * ao;
  if (kind == ${KIND.SCREEN}) color = tex.rgb * uScreen.w + spec * .6;
  if (any(isnan(color)) || any(isinf(color))) color = vec3(0.);
  outColor = vec4(clamp(color, vec3(0.), vec3(40.)), dist);      // alpha carries the distance, like every surface in the building
#endif
}`;

export const CONTACT_VERT = /* glsl */`
${SKIN_GLSL}
out float vH;
void main() { skin(); vec4 w = modelMatrix * vec4(skinned, 1.); vH = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const CONTACT_FRAG = /* glsl */`precision highp float; in float vH; layout(location = 0) out vec4 o; void main() { float h = max(vH, 0.); o = ${CONTACT_OUT}; }`;
export const FLAT_FRAG = /* glsl */`precision highp float; in float vH; layout(location = 0) out vec4 o; void main() { o = vec4(0., 0., 0., 1.); }`;
