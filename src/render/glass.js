// Window glass: tinted double glazing at night. What makes it read as glass is what it reflects, so reflections are traced
// against the picture on screen first and fall back to the module's own environment cube. On top: fingerprints at hand
// height, wipe marks that only show against light, and rain running down the outside.
import * as THREE from 'three';
import { NOISE_GLSL } from './passes.glsl.js';
import { CELL_GLSL } from './surface.js';

const VERT = /* glsl */`
out vec3 vPos; out vec3 vNrm; out vec2 vUv; flat out vec3 vCellPos; flat out vec2 vAxis; flat out vec4 vOwn; flat out vec3 vSpill;
${CELL_GLSL}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.); vPos = w.xyz; vNrm = mat3(modelMatrix) * normal; vUv = uv; vCellPos = modelMatrix[3].xyz; vAxis = normalize(modelMatrix[0].xz);
  ivec2 c = cellOf(vCellPos.xz), dx = ivec2(round(vAxis)); vOwn = cellTexel(c, 0); vSpill = .5 * (cellTexel(c - dx, 0).rgb + cellTexel(c + dx, 0).rgb); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;

const FRAG = /* glsl */`
precision highp float; precision highp int;
in vec3 vPos; in vec3 vNrm; in vec2 vUv; flat in vec3 vCellPos; flat in vec2 vAxis; flat in vec4 vOwn; flat in vec3 vSpill; layout(location = 0) out vec4 outColor;
uniform sampler2D tSceneColor; uniform sampler2D tSceneDepth; uniform vec2 uSceneSize; uniform mat4 uInvVP; uniform mat4 uVP; uniform float uFrame; uniform int uSsr; uniform float uTime; uniform sampler2D tWear;
uniform samplerCube tEnvOwn; uniform samplerCube tEnvAcc; uniform vec3 uBoxMin; uniform vec3 uBoxMax; uniform vec3 uEnvPos; uniform float uRain; uniform float uTint; uniform float uMirrorK;
${NOISE_GLSL}
vec3 toLocal(vec3 v) { return vec3(dot(v.xz, vAxis), v.y, dot(v.xz, vec2(-vAxis.y, vAxis.x))); }
float viewZ(vec2 uv, float d) { vec4 p = uInvVP * vec4(uv * 2. - 1., d * 2. - 1., 1.); return distance(p.xyz / p.w, cameraPosition); }
vec3 envAt(vec3 R, float lod) {
  vec3 lr = toLocal(R), lp = toLocal(vPos - vCellPos), inv = 1. / (lr + step(abs(lr), vec3(1e-5)) * 1e-5), tb = max((uBoxMin - lp) * inv, (uBoxMax - lp) * inv); vec3 d = lp + lr * min(tb.x, min(tb.y, tb.z)) - uEnvPos;
  return textureLod(tEnvOwn, d, lod).rgb * mix(vOwn.rgb, vSpill, .3) + textureLod(tEnvAcc, d, lod).rgb * vOwn.a;
}
// March the reflected ray through the depth buffer. a = confidence.
vec4 trace(vec3 o, vec3 R, float jitter) {
  float t = .12 + .25 * jitter, dt = .22, tp = 0.; int n = uSsr;
  for (int i = 0; i < n; i++) {
    vec3 p = o + R * t; vec4 c = uVP * vec4(p, 1.); if (c.w < .05) return vec4(0.); vec2 s = c.xy / c.w * .5 + .5; if (s.x < 0. || s.y < 0. || s.x > 1. || s.y > 1.) return vec4(0.);
    float zs = viewZ(s, textureLod(tSceneDepth, s, 0.).r), zr = distance(p, cameraPosition);
    if (zr > zs + .02 && zr < zs + .5 + t * .06) {
      float a = tp, b = t; for (int k = 0; k < 4; k++) { float m = .5 * (a + b); vec3 q = o + R * m; vec4 e = uVP * vec4(q, 1.); vec2 u = e.xy / e.w * .5 + .5; if (distance(q, cameraPosition) > viewZ(u, textureLod(tSceneDepth, u, 0.).r)) b = m; else a = m; s = u; }
      vec2 f = smoothstep(vec2(0.), vec2(.08), s) * smoothstep(vec2(0.), vec2(.08), 1. - s); return vec4(min(textureLod(tSceneColor, s, 0.).rgb, vec3(30.)), f.x * f.y * smoothstep(40., 20., t));
    }
    tp = t; t += dt; dt *= 1.24;
  }
  return vec4(0.);
}
// Rain on the outer pane. xy = surface tilt of the water, z = coverage.
vec3 drops(vec2 p, float t) {
  vec3 r = vec3(0.);
  { vec2 g = p * vec2(26., 26.), id = floor(g), f = fract(g) - .5; float h = hash12(id), h2 = hash12(id + 71.3), life = fract(h2 + t * .012 * (.5 + h)); vec2 o = (vec2(h, h2) - .5) * .5; float s = (.10 + .20 * h * h) * smoothstep(0., .1, life) * smoothstep(1., .85, life), d = length((f - o) * vec2(1., .86)); if (h > .35) { float m = smoothstep(s, s * .72, d); r.xy += (f - o) / max(s, .01) * m; r.z = max(r.z, m); } }
  { vec2 g = p * vec2(9., 1.6); float col = floor(g.x), h = hash12(vec2(col, 3.)); g.y += t * (.10 + .22 * h) + h * 17. + .12 * sin(t * (.7 + h) + h * 40.); vec2 id = vec2(col, floor(g.y)), f = vec2(fract(g.x) - .5, fract(g.y)); float k = hash12(id + 9.1);
    if (k > .62) { float wob = (hash12(id + 2.) - .5) * .4 + .07 * sin(p.y * 38. + k * 50.); vec2 q = vec2((f.x - wob) / 9., (f.y - .3) / 1.6); float d = length(q * vec2(1., .72)), s = .0085 + .006 * k, m = smoothstep(s, s * .75, d); r.xy = mix(r.xy, q / s, m); r.z = max(r.z, m); float tr = smoothstep(.0042, .0018, abs(q.x)) * smoothstep(.3, .36, f.y) * smoothstep(1., .5, f.y); r.x += q.x / .004 * tr * .7; r.z = max(r.z, tr * .75); } }
  return r;
}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); if (texelFetch(tSceneDepth, px, 0).r < gl_FragCoord.z) discard;
  vec3 toCam = cameraPosition - vPos; float dist = length(toCam); vec3 V = toCam / dist, N = normalize(vNrm); if (dot(N, V) < 0.) N = -N; float nv = max(dot(N, V), .001); vec2 suv = gl_FragCoord.xy / uSceneSize;
  vec2 wuv = vec2(vUv.x, vUv.y) * .31; vec3 w1 = texture(tWear, wuv).rgb, w2 = texture(tWear, wuv * .37 + .21).rgb; float hand = smoothstep(.55, 1.0, vUv.y) * smoothstep(2.0, 1.5, vUv.y), smudge = smoothstep(.05, .24, w1.b) * (.25 + .95 * hand) + w2.b * .25;
  vec3 R = reflect(-V, N); float F = .085 + .90 * pow(1. - nv, 5.), rough = .02 + .22 * smudge, j = ign(gl_FragCoord.xy, uFrame);
  vec3 refl = envAt(normalize(R + (vec3(hash12(gl_FragCoord.xy + 3.), hash12(gl_FragCoord.yx + 5.), hash12(gl_FragCoord.xy + 9.)) - .5) * smudge * .05), sqrt(rough) * 5.);
  if (uSsr > 0) { vec4 h = trace(vPos + N * .02, R, j); refl = mix(refl, h.rgb, h.a); }
  // the second pane sits 16 mm further out and reflects a second, fainter picture
  refl *= F * uMirrorK;
  vec3 ambient = textureLod(tEnvOwn, toLocal(N), 5.).rgb * mix(vOwn.rgb, vSpill, .3) + textureLod(tEnvAcc, toLocal(N), 5.).rgb * vOwn.a;
  vec3 scatter = ambient * smudge * (.20 + .50 * pow(1. - nv, 2.)); float T = (1. - F) * (uTint - .10 * smudge), mask = 0.; vec3 thru = vec3(0.);
  float near = uRain * smoothstep(14., 7., dist);
  if (near > .01) {
    vec3 d = drops(vUv, uTime); mask = clamp(d.z, 0., 1.) * near;
    if (mask > .01) { vec2 off = -d.xy * vec2(1., 1.) * .20; off.x *= uSceneSize.y / uSceneSize.x; vec3 bg = textureLod(tSceneColor, clamp(suv + off, .002, .998), 0.).rgb; float rim = smoothstep(.35, 1., length(d.xy)); thru = min(bg, vec3(12.)) * T * (1.25 - .75 * rim) + ambient * .02 * (1. - rim); }
  }
  vec3 o = refl + scatter + thru * mask; if (any(isnan(o)) || any(isinf(o))) o = vec3(0.);
  outColor = vec4(clamp(o, vec3(0.), vec3(60.)), clamp(T * (1. - mask), 0., 1.));
}`;

export function createGlassMaterial(shared, env, opts = {}) {
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendEquation: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.uniforms = { ...shared, ...env, uRain: { value: opts.rain ?? 1 }, uTint: { value: opts.tint ?? .74 }, uMirrorK: { value: opts.mirror ?? 1 } }; m.name = 'glass'; return m;
}
