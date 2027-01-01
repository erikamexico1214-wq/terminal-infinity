// The light of the field: one sun, one sky, one wind, for everything that stands or grows in it. tree.js and field.js both take it from
// here, so that a leaf and the blade of grass below it are lit by the same morning and bend in the same gust.
//
// Metres, y up. One wakes up at the origin and looks along -z. Colours are linear, and about as bright as the halls of the terminal: the
// film (render/passes.glsl.js) expects a picture whose middle grey is near .2.
import * as THREE from 'three';

/** Where the trunk of the only tree stands. */
export const TREE = [-5.5, 0, -46];
/** Towards the sun: low, to the right of the tree and behind it, a quarter of an hour after it has come up. */
export const SUN = new THREE.Vector3(Math.sin(.42) * Math.cos(.15), Math.sin(.15), -Math.cos(.42) * Math.cos(.15));
export const SUN_COLOR = [3.1, 1.95, 1.02];
/** What the sky sheds from above, from the horizon, and what comes back from the grass. */
export const ZENITH = [.20, .31, .50], HORIZON = [.95, .74, .55], GROUND = [.075, .085, .035];

const v3 = a => `vec3(${[...a].map(x => x.toFixed(4)).join(', ')})`;
/**
 * GLSL for both. Needs nothing but what it is given.
 *   skyLight(n)            light of the whole sky on a surface with normal n, without the sun
 *   skyColor(rd)           the clear sky in direction rd, without clouds and without the disc of the sun
 *   airBetween(c, d, rd)   c seen from d metres away: the mist of the morning lies between, brightest towards the sun
 *   gust(p, t)             wind at the place p (x, z) at the time t: how far things lean (metres at one metre above the ground), along x and z
 */
export const FIELD_GLSL = /* glsl */`
const vec3 SUN_DIR = ${v3(SUN.toArray())}, SUN_COL = ${v3(SUN_COLOR)}, SKY_TOP = ${v3(ZENITH)}, SKY_LOW = ${v3(HORIZON)}, SKY_GROUND = ${v3(GROUND)};
vec3 skyColor(vec3 rd) {
  float h = max(rd.y, 0.), s = max(dot(rd, SUN_DIR), 0.), low = exp(-h * 5.5);
  vec3 c = mix(SKY_TOP, SKY_LOW, low * (.55 + .45 * pow(.5 + .5 * dot(normalize(rd.xz + 1e-5), normalize(SUN_DIR.xz)), 2.)));
  return c + SUN_COL * (.10 * pow(s, 6.) + .30 * pow(s, 48.) + .9 * pow(s, 420.)) * (.35 + .65 * low);
}
vec3 skyLight(vec3 n) {
  vec3 up = mix(SKY_LOW * .42, SKY_TOP, clamp(n.y * .5 + .5, 0., 1.)), side = SKY_LOW * (.28 + .30 * max(dot(normalize(n.xz + 1e-5), normalize(SUN_DIR.xz)), 0.)) * (1. - abs(n.y));
  return mix(SKY_GROUND, up, smoothstep(-.9, .25, n.y)) + side * .6;
}
vec3 airBetween(vec3 c, float d, vec3 rd) {
  float a = 1. - exp(-pow(d * .0042, 1.35)); vec3 far = skyColor(normalize(vec3(rd.x, max(rd.y, .015), rd.z)));
  return mix(c, far, a);
}
vec2 gust(vec2 p, float t) {
  vec2 dir = normalize(vec2(.86, -.42)); float a = dot(p, dir), b = dot(p, vec2(-dir.y, dir.x));
  float slow = .5 + .5 * sin(a * .055 - t * .62 + 1.3 * sin(b * .031 + t * .11)), roll = .5 + .5 * sin(a * .19 - t * 1.55 + 1.7 * sin(b * .083 - t * .23)), quick = sin(a * 1.3 - t * 4.1 + b * .7) * .5 + sin(a * 2.9 - t * 6.7 - b * 1.9) * .25;
  return dir * (.05 + .15 * slow * slow + .10 * slow * roll) + vec2(-dir.y, dir.x) * .025 * quick * (.4 + slow);
}`;
