// GLSL shared by every shader that is lit at runtime (people, moving props, the machine, crystals).
// Baked surfaces add their light maps on top of the same helpers, so everything agrees on units:
//   radiance = albedo * ambient(n)        ambient() already contains the 1/PI
// World axes: x along the concourse, y up, z across it.
/**
 * The headlights of the car (game/car.js): two lamps of a low beam, as one shape. A wide flat fan, a hot spot straight ahead, a sharp edge at the
 * height of the lamps, and a little stray light above it. They throw no shadows, so they do not reach further than a hall and a half. A material that
 * is not given the three uniforms is simply not lit by them.
 */
export const BEAM_GLSL = /* glsl */`
uniform vec4 uBeam;            // xyz: middle between the lamps, w: 1/range (0 = off)
uniform vec3 uBeamDir;         // where they point
uniform vec3 uBeamCol;
/** What arrives at p from the lamp on one side (s = -1, 1), and from where. */
vec3 beamFrom(vec3 p, float s, out vec3 d) {
  vec3 side = normalize(vec3(-uBeamDir.z, 0., uBeamDir.x)), up = cross(side, uBeamDir); d = uBeam.xyz + side * s * .53 - p; float f = -dot(d, uBeamDir); if (f <= .02) return vec3(0.);
  float x = -dot(d, side) / f, y = -dot(d, up) / f, r2 = dot(d, d), q = r2 * uBeam.w * uBeam.w, win = max(0., 1. - q * q);
  float fan = .42 * exp(-x * x * 1.9) + exp(-x * x * 26.), low = smoothstep(.045, -.012, y) * (exp(min(y, 0.) * 4.2) * .9 + .1) + .035 * exp(-abs(y) * 2.6);
  return uBeamCol * fan * low * win * win / (r2 + 7.);
}
vec3 beamAir(vec3 p) { if (uBeam.w <= 0.) return vec3(0.); vec3 d; return beamFrom(p, -1., d) + beamFrom(p, 1., d); }
`;
export const LIGHTING_GLSL = BEAM_GLSL + /* glsl */`
#define NUM_PT 3
uniform vec3 uAmb[6];          // baked irradiance arriving from +X,-X,+Y,-Y,+Z,-Z (ambient cube)
uniform vec4 uPt[NUM_PT];      // moving point lights: xyz world position, w = 1/radius (0 = off)
uniform vec3 uPtCol[NUM_PT];   // linear radiance scale

vec3 ambientCube(vec3 n) {
  vec3 n2 = n * n;
  return n2.x * (n.x >= 0. ? uAmb[0] : uAmb[1]) + n2.y * (n.y >= 0. ? uAmb[2] : uAmb[3]) + n2.z * (n.z >= 0. ? uAmb[4] : uAmb[5]);
}
// Diffuse from the moving lights. wrap softens the terminator (0 = hard surfaces, .5 = skin and cloth).
vec3 pointDiffuse(vec3 p, vec3 n, float wrap) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < NUM_PT; i++) {
    vec3 d = uPt[i].xyz - p; float r2 = dot(d, d), x = r2 * uPt[i].w * uPt[i].w;
    float win = max(0., 1. - x * x); if (uPt[i].w <= 0. || win <= 0.) continue;
    float ndl = max(0., (dot(n, d) * inversesqrt(r2 + 1e-4) + wrap) / (1. + wrap));
    sum += uPtCol[i] * (ndl * win * win / (r2 + .06));
  }
  if (uBeam.w > 0.) for (int k = -1; k < 2; k += 2) { vec3 d, c = beamFrom(p, float(k), d); d.y += .85; sum += c * max(0., (dot(n, d) * inversesqrt(dot(d, d) + 1e-4) + wrap) / (1. + wrap)); }          // (a little from above, or a floor would hardly get any of it)
  return sum;
}
// GGX lobe from the moving lights.
vec3 pointSpecular(vec3 p, vec3 n, vec3 v, float rough, vec3 f0) {
  vec3 sum = vec3(0.); float a = max(.02, rough * rough), a2 = a * a, nv = max(dot(n, v), 1e-3);
  for (int i = 0; i < NUM_PT; i++) {
    vec3 d = uPt[i].xyz - p; float r2 = dot(d, d), x = r2 * uPt[i].w * uPt[i].w, win = max(0., 1. - x * x);
    if (uPt[i].w <= 0. || win <= 0.) continue;
    vec3 l = d * inversesqrt(r2 + 1e-4), h = normalize(l + v); float nl = max(dot(n, l), 0.), nh = max(dot(n, h), 0.), q = nh * nh * (a2 - 1.) + 1.;
    float D = a2 / (3.14159 * q * q), V = .25 / mix(nl * nv, 1., .5 * a + .02); vec3 F = f0 + (1. - f0) * pow(1. - max(dot(h, v), 0.), 5.);
    sum += uPtCol[i] * 3.14159 * F * (D * V * nl * win * win / (r2 + .06));
  }
  return sum;
}
`;
export const NUM_POINT_LIGHTS = 3;
