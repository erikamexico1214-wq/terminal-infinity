// What the crystals, the Machine and the portal have in common: one small volume of noise, the room as they see it
// (environment cube, cell light, the picture on screen), and a few curves.
import * as THREE from 'three';
import { rng } from '../core/rng.js';
import { CELL, CELL_GLSL } from '../render/surface.js';

// ------------------------------------------------------------------ curves
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const easeOut = (t, p = 3) => 1 - (1 - clamp(t)) ** p;
export const easeIn = (t, p = 3) => clamp(t) ** p;
export const easeInOut = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
/** Rise and fall around `c` with half-width `w`. */
export const bump = (x, c, w) => { const t = 1 - Math.abs(x - c) / w; return t > 0 ? t * t * (3 - 2 * t) : 0; };

// ------------------------------------------------------------------ noise volume, shared by everything and counted
let noise = null, users = 0;
/** 32³ RGBA8, four independent channels, tiles in every direction. Call releaseNoise() when done with it. */
export function acquireNoise() {
  users++; if (noise) return noise;
  const n = 32, d = new Uint8Array(n * n * n * 4), r = rng(314); for (let i = 0; i < d.length; i++) d[i] = r() * 256;
  noise = new THREE.Data3DTexture(d, n, n, n); noise.format = THREE.RGBAFormat; noise.type = THREE.UnsignedByteType; noise.minFilter = noise.magFilter = THREE.LinearFilter;
  noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping; noise.unpackAlignment = 4; noise.needsUpdate = true; return noise;
}
export function releaseNoise() { if (--users <= 0) { noise?.dispose(); noise = null; users = 0; } }

// ------------------------------------------------------------------ the room around an object
/** Uniforms that tell an object where it is: reflections, tube light of its cell, ambient cube. */
export class Surroundings {
  constructor(lib) {
    const v = x => ({ value: x }); this.lib = lib; this.env = null; this.known = false; this.tick = 0; this.amb = new Float32Array(18);
    this.u = { tEnvOwn: v(null), tEnvAcc: v(null), uBoxMin: v(new THREE.Vector3(-30, 0, -12)), uBoxMax: v(new THREE.Vector3(30, 5.2, 12)), uEnvPos: v(new THREE.Vector3(0, 1.7, 0)), uEnvMips: v(5), uCellPos: v(new THREE.Vector3()), uAxis: v(new THREE.Vector2(1, 0)),
      uAmbLo: v(Array.from({ length: 6 }, () => new THREE.Vector3(.10, .11, .115))), uAmbHi: v(Array.from({ length: 6 }, () => new THREE.Vector3(.13, .14, .145))) };
  }
  /** Called with the world when it is known (cheap: refreshes light every few frames). y0/y1 = heights at which the light is sampled.
   *  Something as big as a wardrobe passes its reach: in its own middle it is dark, so each side takes the light from that far in front of it. */
  relight(world, p, y0, y1, force = false, reach = 0) {
    const c = world.cellAt(p.x, p.z); if (!c) return; this.known = true; this.env = c.def.envU; const u = this.u; u.uCellPos.value.set(c.cx * CELL, 0, c.cz * CELL); u.uAxis.value.set(c.cos, -c.sin);
    if (!force && (this.tick = (this.tick + 1) & 3)) return;
    for (const [y, U] of [[y0, u.uAmbLo], [y1, u.uAmbHi]]) for (let i = 0; i < 6; i++) { if (!i || reach) world.ambientAt(p.x + (i === 0 ? reach : i === 1 ? -reach : 0), y, p.z + (i === 4 ? reach : i === 5 ? -reach : 0), this.amb); U.value[i].fromArray(this.amb, i * 3); }
  }
  /** Every frame: pick up the current cubes (they may be captured later than this object was made). */
  update(p) {
    const u = this.u; if (!this.known) u.uCellPos.value.set(Math.round(p.x / CELL) * CELL, 0, Math.round(p.z / CELL) * CELL);
    const e = this.env ||= this.lib.modules.size ? this.lib.anyEnv() : null; if (!e) return; u.tEnvOwn.value = e.tEnvOwn.value; u.tEnvAcc.value = e.tEnvAcc.value; u.uBoxMin.value.copy(e.uBoxMin.value); u.uBoxMax.value.copy(e.uBoxMax.value); u.uEnvPos.value.copy(e.uEnvPos.value); u.uEnvMips.value = e.uEnvMips.value;
  }
}

/** Vertex side: light of the cell the object is in. */
export const ROOM_VERT = /* glsl */`
uniform vec3 uCellPos; flat out vec4 vOwn;
${CELL_GLSL}
void room() { vOwn = cellTexel(cellOf(uCellPos.xz), 0); }
`;
/** Fragment side: roomAt(p, d, lod) = radiance arriving from direction d (world axes) at p, a point relative to the middle of the cell
 *  (world position - uCellPos: small numbers, so it stays exact however far the player has walked). */
export const ROOM_FRAG = /* glsl */`
uniform samplerCube tEnvOwn; uniform samplerCube tEnvAcc; uniform vec3 uBoxMin; uniform vec3 uBoxMax; uniform vec3 uEnvPos; uniform vec3 uCellPos; uniform vec2 uAxis; uniform float uEnvMips; flat in vec4 vOwn;
vec3 toLocal(vec3 v) { return vec3(dot(v.xz, uAxis), v.y, dot(v.xz, vec2(-uAxis.y, uAxis.x))); }
float roomExit(vec3 p, vec3 d, out vec3 dir) {
  vec3 ld = toLocal(d), lp = clamp(toLocal(p), uBoxMin + .01, uBoxMax - .01), inv = 1. / (ld + (step(0., ld) * 2. - 1.) * 1e-5), tb = max((uBoxMin - lp) * inv, (uBoxMax - lp) * inv);
  float t = min(tb.x, min(tb.y, tb.z)); dir = lp + ld * t - uEnvPos; return t;
}
vec3 envDir(vec3 dir, float lod) { return textureLod(tEnvOwn, dir, lod).rgb * vOwn.rgb + textureLod(tEnvAcc, dir, lod).rgb * vOwn.a; }
/** The cubes are small and flatten lamps; polished things need them back as bright as they were. */
vec3 lamps(vec3 e) { return e * (1. + .16 * max(e.r, max(e.g, e.b))); }
vec3 roomAt(vec3 p, vec3 d, float lod) { vec3 q; roomExit(p, d, q); return envDir(q, lod); }
`;
/** The picture so far, for things drawn on top of it (LAYER.GLASS). Distances come from the projection alone, not from world positions. */
export const SCREEN_FRAG = /* glsl */`
uniform mat4 projectionMatrix; uniform sampler2D tSceneColor; uniform sampler2D tSceneDepth; uniform vec2 uSceneSize; uniform float uFrame;
float depthHere() { return texelFetch(tSceneDepth, ivec2(gl_FragCoord.xy), 0).r; }
float viewZ(float d) { return projectionMatrix[3][2] / (d * 2. - 1. + projectionMatrix[2][2]); }          // metres in front of the camera plane
/** Metres between this fragment and the opaque scene behind it, along the view axis; negative when it is hidden. */
float clearance() { return viewZ(depthHere()) - viewZ(gl_FragCoord.z); }
vec3 scene(vec2 uv) { vec3 c = textureLod(tSceneColor, uv, 0.).rgb; return mix(vec3(0.), min(c, vec3(24.)), greaterThanEqual(c, vec3(0.))); }          // broken pixels (NaN) must not spread through a lens
/** Screen position of a point in view space; z = 1 well inside the picture, 0 at its border and outside. */
vec3 onScreen(vec3 v) { vec4 c = projectionMatrix * vec4(v, 1.); if (c.w < .05) return vec3(.5, .5, 0.); vec2 s = c.xy / c.w * .5 + .5, f = smoothstep(vec2(0.), vec2(.06), s) * smoothstep(vec2(0.), vec2(.06), 1. - s); return vec3(s, f.x * f.y); }
float ign(vec2 p, float f) { p += 5.588238 * mod(f, 64.); return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }      // dither that temporal anti-aliasing averages away
`;
export const AIR_FRAG = /* glsl */`
uniform float uFogDensity; uniform vec3 uHaze; float airTo(float dist) { return exp(-uFogDensity * dist); }
`;
/** Tiles once per unit; 32 cells per tile, so n3(p * 3.) has features of about a centimetre when p is in metres. */
export const NOISE3_GLSL = /* glsl */`
uniform highp sampler3D tNoise;
vec4 n3(vec3 p) { return textureLod(tNoise, p, 0.); }
float fbm(vec3 p) { return n3(p).r * .56 + n3(p * 2.03 + .31).g * .28 + n3(p * 4.09 + .72).b * .16; }
`;
/** Premultiplied output: rgb is added, alpha says how much of the picture behind stays. */
export const overlay = o => Object.assign(o, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
export const pick = (o, ...keys) => Object.fromEntries(keys.map(k => [k, o[k]]));
/** The part of the shared uniforms that LAYER.GLASS materials of this folder read. */
export const screenUniforms = shared => pick(shared, 'tSceneColor', 'tSceneDepth', 'uSceneSize', 'uFrame', 'uFogDensity', 'uHaze');
