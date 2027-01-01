// The surface shader: everything built out of pipeline/materials.json goes through here.
//
// One program, a few variants (defines):
//   LIGHTMAP  shell geometry, light from the module's baked maps
//   VLIGHT    details and props, light baked per vertex (evaluated once at load from the probe grid)
//   DYNAMIC   things that move, light from the ambient-cube uniforms
//   FLOOR     polished floors: planar reflection, wear, contact shadows of people
//   MIRROR    the cheap version used while rendering the floor reflection
//
// Per-cell light levels live in a small texture addressed by world position, so all cells that use the same
// module share one material and the CPU uploads nothing per object.
import * as THREE from 'three';
import { LIGHTING_GLSL } from './lighting.glsl.js';

export const CELL = 24;
export const CELL_TEX = 32;                 // the light texture wraps every 32 cells in both directions

/** 4 texels per material: tint+metal, rough scale/bias+normal+1/tile, layer/class/glass/emit group, emission. */
export function buildMaterialTable(json) {
  const list = Object.values(json.materials).sort((a, b) => a.id - b.id), w = 128, data = new Float32Array(w * 4 * 4);
  const GROUP = { own: 1, flick: 2, accent: 3, special: 4 };
  for (const m of list) {
    const put = (row, r, g, b, a) => data.set([r, g, b, a], (row * w + m.id) * 4);
    const isL = json.texL.indexOf(m.tex), isS = json.texS.indexOf(m.tex);
    put(0, m.tint[0], m.tint[1], m.tint[2], m.metal);
    put(1, m.rough[0], m.rough[1], m.nrm, m.tile ? 1 / m.tile : 0);
    put(2, isL >= 0 ? isL : isS, isL >= 0 ? 1 : 0, m.glass || 0, m.emit ? GROUP[m.emit[4]] : 0);
    if (m.emit) put(3, m.emit[0] * m.emit[3], m.emit[1] * m.emit[3], m.emit[2] * m.emit[3], 0);
  }
  const t = new THREE.DataTexture(data, w, 4, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

export const CELL_GLSL = /* glsl */`
uniform highp sampler2D tCells;             // rows of 32: own.rgb+accent | flick.rgb+flash | special.rgb+haze
ivec2 cellOf(vec2 xz) { return ivec2(floor(xz / ${CELL.toFixed(1)} + .5)); }
vec4 cellTexel(ivec2 c, int row) { return texelFetch(tCells, ivec2(c.x & ${CELL_TEX - 1}, (c.y & ${CELL_TEX - 1}) + row * ${CELL_TEX}), 0); }
`;

const VERT = /* glsl */`
in vec2 uv1; in float mat; in vec4 vl0; in vec4 vl1; in vec4 vl2;
uniform float uUvScale;
uniform vec4 uRangeV0; uniform vec4 uRangeV1;             // decode ranges for per-vertex light
out vec3 vPos; out vec3 vNrm; out vec2 vUv; out vec3 vLocal;
flat out vec3 vCellPos; flat out vec2 vAxis;
flat out int vMat; flat out vec4 vOwn; flat out vec3 vSpillL; flat out vec3 vSpillR; flat out vec4 vFlick; flat out vec3 vSpecial;
#ifdef LIGHTMAP
out vec2 vLm;
#endif
#ifdef VLIGHT
out vec3 vLight; out float vAo;
#endif
#ifdef DYNAMIC
in float ao; out float vAo; uniform vec3 uCellPos; uniform vec2 uAxis; uniform vec2 uUvOff;
#endif
${CELL_GLSL}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vPos = w.xyz; vNrm = mat3(modelMatrix) * normal; vUv = uv * uUvScale; vMat = int(mat + .5); vLocal = position;
#ifndef DYNAMIC
  vCellPos = modelMatrix[3].xyz; vAxis = normalize(modelMatrix[0].xz);                    // where this module instance sits and which way its x axis points
  ivec2 c = cellOf(vCellPos.xz), dx = ivec2(round(vAxis));
  vOwn = cellTexel(c, 0); vSpillL = cellTexel(c - dx, 0).rgb; vSpillR = cellTexel(c + dx, 0).rgb; vFlick = cellTexel(c, 1); vSpecial = cellTexel(c, 2).rgb;
#else
  vCellPos = uCellPos; vAxis = uAxis; ivec2 c = cellOf(uCellPos.xz);
  vOwn = cellTexel(c, 0); vSpillL = vSpillR = vOwn.rgb; vFlick = cellTexel(c, 1); vSpecial = cellTexel(c, 2).rgb;
#endif
#ifdef LIGHTMAP
  vLm = uv1;
#endif
#ifdef VLIGHT
  // cube-root encoded: own.rgb,left | accent.rgb,right | flick,special,flash,ao
  vec4 a = vl0 * vl0 * vl0, b = vl1 * vl1 * vl1, d = vl2 * vl2 * vl2;
  vLight = a.rgb * uRangeV0.x * vOwn.rgb + b.rgb * uRangeV0.y * vOwn.a + a.a * uRangeV0.z * vSpillL + b.a * uRangeV0.w * vSpillR
         + d.x * uRangeV1.x * vFlick.rgb + d.y * uRangeV1.y * vSpecial + d.z * uRangeV1.z * vFlick.a * vec3(.75, .85, 1.);
  vAo = vl2.w;
#endif
#ifdef DYNAMIC
  vAo = ao; vUv += uUvOff;                                                               // conveyor belts and handrails scroll their texture
#endif
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);                   // three multiplies this pair in doubles: no jitter far from the origin
}`;

const FRAG = /* glsl */`
precision highp float; precision highp int; precision highp sampler2DArray;
in vec3 vPos; in vec3 vNrm; in vec2 vUv; in vec3 vLocal;
flat in vec3 vCellPos; flat in vec2 vAxis;
flat in int vMat; flat in vec4 vOwn; flat in vec3 vSpillL; flat in vec3 vSpillR; flat in vec4 vFlick; flat in vec3 vSpecial;
uniform sampler2D tMat; uniform sampler2DArray tLA; uniform sampler2DArray tLN; uniform sampler2DArray tSA; uniform sampler2DArray tSN;
uniform float uTime;
layout(location = 0) out vec4 outColor;
${LIGHTING_GLSL}
#ifdef LIGHTMAP
in vec2 vLm;
uniform sampler2D tContact; uniform vec4 uContact;
uniform sampler2D tLmA; uniform sampler2D tLmB; uniform sampler2D tLmM; uniform vec4 uLmRange; uniform vec4 uLmRange2;
#endif
#if defined(VLIGHT)
in vec3 vLight;
#endif
#if defined(VLIGHT) || defined(DYNAMIC)
in float vAo;
#endif
#ifndef MIRROR
uniform samplerCube tEnvOwn; uniform samplerCube tEnvAcc; uniform vec3 uBoxMin; uniform vec3 uBoxMax; uniform vec3 uEnvPos; uniform float uEnvMips;
vec3 toLocal(vec3 v) { return vec3(dot(v.xz, vAxis), v.y, dot(v.xz, vec2(-vAxis.y, vAxis.x))); }
#endif
#if defined(FLOOR) && !defined(MIRROR)
uniform sampler2D tMirror; uniform mat4 uMirrorVP; uniform vec2 uMirrorSize; uniform float uMirrorOn; uniform sampler2D tWear; uniform float uWorn; uniform float uFrame; uniform vec3 uHaze; uniform float uFogDensity;
#endif
#ifdef DYNAMIC
uniform float uEmitScale; uniform vec3 uTintMul;
#endif

vec4 fetchMat(int row) { return texelFetch(tMat, ivec2(vMat, row), 0); }
float cube(float v) { return v * v * v; } vec3 cube(vec3 v) { return v * v * v; }

void main() {
  vec4 m0 = fetchMat(0), m1 = fetchMat(1), m2 = fetchMat(2);
  vec3 toCam = cameraPosition - vPos; float dist = length(toCam); vec3 V = toCam / dist, Ng = normalize(vNrm);
  if (dot(Ng, V) < 0. && !gl_FrontFacing) Ng = -Ng;
  vec2 uv = m1.w > 0. ? vUv * m1.w : vUv; vec2 dx = dFdx(uv), dy = dFdy(uv), fl = vec2(1., -1.); float layer = m2.x;   // images are stored top row first: v is negated when sampling

  // ---- textures: two arrays because floors deserve 1024 px and plastics do not
  vec3 alb, nr;
  if (m2.y > .5) { alb = textureGrad(tLA, vec3(uv * fl, layer), dx * fl, dy * fl).rgb; nr = textureGrad(tLN, vec3(uv * fl, layer), dx * fl, dy * fl).rgb; }
  else { alb = textureGrad(tSA, vec3(uv * fl, layer), dx * fl, dy * fl).rgb; nr = textureGrad(tSN, vec3(uv * fl, layer), dx * fl, dy * fl).rgb; }
  alb *= m0.rgb; float metal = m0.a, rough = clamp(nr.b * m1.x + m1.y, .03, 1.);
#ifdef DYNAMIC
  alb *= uTintMul;
#endif

  // ---- normal, in a tangent frame rebuilt from screen derivatives
  vec3 N = Ng;
#ifndef MIRROR
  float nk = m1.z * clamp(1.6 - dist * .07, 0., 1.);
  if (nk > .01) {
    vec3 dpx = dFdx(vPos), dpy = dFdy(vPos), t = dpx * dy.y - dpy * dx.y, b = -dpx * dy.x + dpy * dx.x; float det = sign(dx.x * dy.y - dx.y * dy.x);
    t = t * det - Ng * dot(Ng, t * det); b = b * det - Ng * dot(Ng, b * det); float l = max(dot(t, t), dot(b, b));
    if (l > 1e-16) { float s = inversesqrt(l); vec2 n2 = (nr.rg * 2. - 1.) * nk; N = normalize(Ng + t * s * n2.x + b * s * n2.y); }
  }
#endif

  // ---- diffuse light
  vec3 light; float ao = 1.;
#ifdef LIGHTMAP
  vec3 lo = cube(texture(tLmA, vLm).rgb) * uLmRange.x, la = cube(texture(tLmB, vLm).rgb) * uLmRange.y;
  vec2 mu = vec2(clamp(vLm.x, .002, .998) * .5, vLm.y);
  vec3 sp = cube(texture(tLmM, mu).rgb), ex = cube(texture(tLmM, mu + vec2(.5, 0.)).rgb);
  light = lo * vOwn.rgb + la * vOwn.a + sp.r * uLmRange.z * vSpillL + sp.g * uLmRange.w * vSpillR + sp.b * uLmRange2.x * vFlick.rgb + ex.r * uLmRange2.y * vSpecial + ex.g * uLmRange2.z * vFlick.a * vec3(.75, .85, 1.);
#elif defined(VLIGHT)
  ao = vAo; light = vLight * ao;
#else
  ao = vAo; light = ambientCube(N) * ao;
#endif
  light += pointDiffuse(vPos, N, 0.) * mix(.35, 1., ao);

#if defined(LIGHTMAP) && !defined(MIRROR)
  // soft shadows under people, luggage and anything else that moves
  float contact = 1.;
  if (Ng.y > .5 && abs(vPos.y) < .06) { vec2 cuv = (vPos.xz - uContact.xy) * uContact.z + .5; if (cuv.x > 0. && cuv.y > 0. && cuv.x < 1. && cuv.y < 1.) { vec2 c = texture(tContact, cuv).rg; contact = (1. - c.r) * exp(-3. * c.g); } }
  light *= contact;
#endif
#if defined(FLOOR) && !defined(MIRROR)
  vec3 wear = texture(tWear, vPos.xz * .25).rgb, wear2 = texture(tWear, vPos.zx * .0713 + .37).rgb;
  float lane = 1. - smoothstep(2.4, 4.4, abs(vLocal.z)), scuff = wear.r * mix(.35, 1., lane) * mix(.4, 1.3, wear2.g), stain = wear.g * smoothstep(.35, .8, wear2.r + .2);
  scuff = smoothstep(.10, .24, scuff) * uWorn; stain = smoothstep(.02, .16, stain) * uWorn; alb *= 1. - .34 * scuff - .30 * stain; rough = clamp(rough + scuff * .22 + stain * .22 + (wear2.g - .5) * .06, .05, 1.);
#endif

  vec3 emission = vec3(0.);
  if (m2.w > .5) {
    vec3 e = fetchMat(3).rgb; int g = int(m2.w + .5);
    e *= g == 1 ? vOwn.rgb : g == 2 ? vFlick.rgb : g == 3 ? vec3(vOwn.a) : vSpecial;
    if (g <= 2 && m1.w > 0.) {                                    // fluorescent lens: two tubes behind a prismatic cover
      vec3 on = g == 1 ? vOwn.rgb : vFlick.rgb; e *= smoothstep(.0, .3, max(on.r, max(on.g, on.b)));                       // a tube is on or off: what is left in a dark hall is other light
      float v = fract(vUv.y * 7.3529 + .5); e *= .62 + .5 * smoothstep(.0, .22, v) * smoothstep(1., .78, v) + .05 * sin(vUv.x * 900.);
    }
    if (m1.w == 0.) e *= alb;                                     // self-lit artwork
    emission = e;
#ifdef DYNAMIC
    emission *= uEmitScale;
#endif
  }

  vec3 diffuse = alb * light * (1. - metal), F0 = mix(vec3(.04), alb, metal), color;
#ifdef MIRROR
  color = diffuse + F0 * light * metal + emission;
#else
  // ---- environment: box-projected cube captured inside this very module
  float nv = max(dot(N, V), .001); vec3 R = reflect(-V, N);
  vec3 lr = toLocal(R), lp = toLocal(vPos - vCellPos), inv = 1. / (lr + step(abs(lr), vec3(1e-5)) * 1e-5), tb = max((uBoxMin - lp) * inv, (uBoxMax - lp) * inv);
  float hit = min(tb.x, min(tb.y, tb.z)); vec3 dir = lp + lr * hit - uEnvPos; float lod = sqrt(rough) * uEnvMips;
  vec3 env = textureLod(tEnvOwn, dir, lod).rgb * mix(vOwn.rgb, .5 * (vSpillL + vSpillR), .3) + textureLod(tEnvAcc, dir, lod).rgb * vOwn.a;
  vec3 Fr = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - nv, 5.);
  float so = clamp(pow(nv + ao, exp2(-16. * rough - 1.)) - 1. + ao, 0., 1.);
#ifdef LIGHTMAP
  so = mix(.35, 1., smoothstep(0., .22, dot(light, vec3(.33))));              // corners the light cannot reach do not mirror the room either
#endif
  vec2 ab = vec2(1. - rough * .55, .04 * (1. - rough)); vec3 spec = env * (Fr * ab.x + ab.y * .6) * so;
#ifdef FLOOR
  // ---- polished floor: planar mirror whose blur grows with roughness and with the distance the light travelled
  if (uMirrorOn > .5 && Ng.y > .5) {
    vec4 q = uMirrorVP * vec4(vPos + vec3(N.x, 0., N.z) * .35, 1.); vec2 s = q.xy / q.w * .5 + .5;
    // A GGX lobe seen on a flat floor: half the height it has in angle along the line of sight, and narrower across it by the sine of
    // the viewing angle. That is why lamps become upright streaks. Seven taps, dense in the middle; the jitter lets TAA fill the gaps.
    float ray = max(textureLod(tMirror, s, 1.).a - dist, .02), k = ray / (ray + dist) * uMirrorSize.y, tall = (1.25 * rough * rough + .0012) * k, wide = tall * clamp(nv * 1.15, .07, 1.) + .3;
    vec3 acc = vec3(0.); float wsum = 0., jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(uFrame, 64.), vec2(.06711056, .00583715)))) - .5;
    for (int i = -3; i <= 3; i++) {
      float f = (float(i) + jit) / 3.5, t = f * (.8 + 1.7 * f * f), d = .8 + 5.1 * f * f, w = d / ((1. + .414 * t * t) * (1. + .414 * t * t)), foot = max(wide, tall * d * .16);
      acc += textureLod(tMirror, s + vec2(jit * .6 * wide, t * tall) / uMirrorSize.y * vec2(uMirrorSize.y / uMirrorSize.x, 1.), max(0., log2(foot))).rgb * w; wsum += w;
    }
    vec3 mir = acc / wsum; float haze = 1. - exp(-ray * uFogDensity); mir = mix(mir, uHaze, haze);
    float F = .04 + .96 * pow(1. - max(dot(Ng, V), .001), 5.); F = mix(F, .04 + .30 * F, clamp(rough * 1.6 - .1, 0., 1.));
    vec2 edge = smoothstep(vec2(0.), vec2(.02), s) * smoothstep(vec2(0.), vec2(.02), 1. - s); spec = mix(spec, mir * F * (1. - .55 * scuff) * mix(.75, 1., contact), edge.x * edge.y);
  }
#endif
  spec += pointSpecular(vPos, N, V, rough, F0);
  if (m2.z > .5) {                                                // coloured glass and liquid: dark body, light arriving from behind
    float edge = pow(1. - nv, 2.); diffuse = alb * light * .25 + alb * env * (1.4 - edge) * 1.3; spec *= 1.35;
  }
  color = diffuse * (1. - Fr * (1. - metal)) + spec + emission;
#endif
  if (any(isnan(color)) || any(isinf(color))) color = vec3(0.);     // one bad pixel would be spread over the floor by the mirror's mip chain
  outColor = vec4(clamp(color, vec3(0.), vec3(60.)), dist);                   // alpha carries the distance travelled: the floor mirror widens its blur with it
}`;

/**
 * @param shared uniforms shared by reference across every material (textures, time, point lights, mirror, …)
 * @param own    uniforms specific to this material (light maps, environment, ranges)
 */
export function createSurfaceMaterial(defines, shared, own = {}, opts = {}) {
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, defines: { ...defines }, side: opts.side ?? THREE.FrontSide });
  // share uniform objects by reference: ShaderMaterial's constructor clones nothing when assigned afterwards
  m.uniforms = { ...shared, ...own };
  m.name = 'surface:' + Object.keys(defines).join('+');
  return m;
}
