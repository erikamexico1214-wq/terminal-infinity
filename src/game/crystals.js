// The five Forbidden Crystals. Each is one traced gem (fx_gem.js) and one cloud of small lights around it, moved by one habit:
// ice that turns, a heart, something breathing, something the clock has lost its grip on, and a needle that unwinds the rain.
import * as THREE from 'three';
import { LAYER } from '../render/pipeline.js';
import { rng, hash01 } from '../core/rng.js';
import { Gem, LOOK, MAX } from './fx_gem.js';
import { SCREEN_FRAG, AIR_FRAG, NOISE3_GLSL, clamp, lerp, smooth, damp, bump, overlay, screenUniforms } from './fx_common.js';

export const CRYSTALS = [
  { id: 0, name: 'ARRIVAL', color: [.18, .85, 1.0] },
  { id: 1, name: 'DUTY', color: [1.0, .10, .12] },
  { id: 2, name: 'LAYOVER', color: [1.0, .55, .12] },
  { id: 3, name: 'SCREENING', color: [.55, .20, 1.0] },
  { id: 4, name: 'DEPARTURE', color: [.15, 1.0, .45] },
];
export const COLLECT_TIME = 1.2;
/** Seconds from the first to the second sound of the heart, and beats per second far away and close by. */
export const HEART = { dub: .27, far: .86, near: 1.38 };
/** One breath of the lantern, seconds. The harmonium loop (audio `cry.2`) breathes twice in 12.4 s. */
export const BREATH = 6.2;

// ------------------------------------------------------------------ the air around a crystal: halo, motes, mist, threads, glints
// One instanced draw. Positions are relative to the crystal's middle, in world axes.
const AURA_VERT = /* glsl */`
in vec4 seed; in vec4 at; in vec4 nrm;                  // at.w: which kind of light; nrm: facet a glint sits on (+ solid)
uniform mat3 uRot; uniform float uSize; uniform float uTime; uniform int uKind; uniform float uGather; uniform float uEnergy; uniform vec2 uSceneSize; uniform vec3 uColor; uniform vec3 uHot; uniform vec3 uDrift;
uniform bool uShells; uniform vec4 uSq[${MAX}]; uniform vec4 uSt[${MAX}]; vec3 qrot(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
out vec2 vQ; out vec3 vView; flat out vec4 vCol; flat out int vKind; flat out vec4 vSeed;
void main() {
  int k = int(at.w + .5); vec3 c = vec3(0.), col = uColor; float r = 0., a = 1., t = uTime, len = 0.; vec2 q = position.xy; mat3 V = mat3(modelViewMatrix); vec3 eye = -(modelViewMatrix[3].xyz * V);
  if (k == 0) { r = .22 * uSize * (1. - .5 * uGather); a = uEnergy; }                                                                                      // halo
  else if (k == 1) {                                                                                                                                      // motes: dust that has forgotten to fall
    float s = seed.x * 6.283 + t * (.05 + .10 * seed.w) * (uKind == 4 ? -3. : 1.), R = .075 + .22 * seed.y * seed.y; c = uSize * vec3(cos(s) * R, (seed.z - .5) * .34 + .02 * sin(t * (.3 + seed.w) + seed.x * 40.), sin(s) * R) + uDrift * (R - .07) * 1.5;
    r = .0005 + .0008 * seed.w * seed.w; a = (.3 + .7 * pow(.5 + .5 * sin(t * (.6 + 1.1 * seed.y) + seed.z * 50.), 3.)) * uEnergy * 5. * smoothstep(.12, .35, distance(c, eye)); col = mix(uColor, uHot, .45);
  } else if (k == 2) {                                                                                                                                    // frost mist: cold air sliding off the ice
    float l = fract(t * (.075 + .03 * seed.w) + seed.x), s = seed.y * 6.283 + l * .9; c = uSize * vec3(cos(s) * (.020 + .080 * l), .035 - .03 * seed.z - .19 * pow(l, 1.35), sin(s) * (.020 + .080 * l)); r = uSize * (.028 + .060 * l); a = pow(sin(3.1416 * l), 1.4);
  } else if (k == 3) {                                                                                                                                    // threads: rain, the wrong way
    float v = .55 + .75 * seed.w, l = fract(t * v * .8 + seed.x), s = seed.y * 6.283 - t * .25, R = .040 + .17 * seed.z * seed.z; c = uSize * vec3(cos(s) * R, -.30 + .74 * l * l, sin(s) * R); len = uSize * (.012 + .090 * l) * (.6 + .8 * seed.w); r = .00045; a = sin(3.1416 * l) * (.35 + .65 * seed.x) * uEnergy * 6.; col = mix(uColor, uHot, .35);
  } else {                                                                                                                                                // glints: a cut corner that catches a lamp
    int s = int(nrm.w + .5); vec3 p = at.xyz, n = nrm.xyz; if (uShells) { p = qrot(uSq[s], p) + uSt[s].xyz; n = qrot(uSq[s], n); } c = uRot * p; vec3 N = normalize(uRot * n), W = normalize(eye - c), R = reflect(-W, N); float g = 0.;
    for (int i = 0; i < 4; i++) { float h = float(i) * 2.399 + seed.x * 1.7; vec3 L = normalize(vec3(cos(h), 1.1 + .7 * sin(h * 3.), sin(h))); g = max(g, smoothstep(.990, .9997, dot(R, L))); }
    r = .0006 + .0005 * seed.y; a = g * step(0., dot(N, W)) * 14. * (.25 + uEnergy); col = mix(vec3(1.), uHot, .5); c += W * .002;
  }
  c = mix(c, vec3(0.), uGather * uGather * (k == 1 || k == 2 || k == 3 ? .96 : 0.)); a *= 1. - .85 * uGather * float(k == 2 || k == 5); vec4 v = modelViewMatrix * vec4(c, 1.);
  if (k != 0 && k != 2) { float px = -v.z * 1.1 / (projectionMatrix[1].y * uSceneSize.y), w = max(r, px * .75); a *= k == 3 ? r / w : r * r / (w * w); r = w; }                   // never thinner than a pixel: dim it instead
  if (k == 3) { vec3 up = V * vec3(0., 1., 0.); v.xyz += normalize(cross(v.xyz, up)) * q.x * r + up * q.y * len; } else v.xy += q * r;
  vView = v.xyz; vQ = q; vCol = vec4(col, a); vKind = k; vSeed = seed; gl_Position = projectionMatrix * v; if (a < 1e-3) gl_Position = vec4(2., 2., 2., 1.);
}`;
const AURA_FRAG = /* glsl */`
precision highp float; precision highp int;
in vec2 vQ; in vec3 vView; flat in vec4 vCol; flat in int vKind; flat in vec4 vSeed; layout(location = 0) out vec4 outColor; uniform float uTime; uniform vec3 uHot; uniform vec3 uAmbient; uniform float uFade;
${NOISE3_GLSL}${SCREEN_FRAG}${AIR_FRAG}
void main() {
  float r2 = dot(vQ, vQ), free = clearance(); int k = vKind; if (r2 > 1. && k != 3) discard; vec3 c = vec3(0.); float keep = 1.;
  if (k == 0) { float r = sqrt(r2), f = 1. - r; float g = .030 * f * f / (r2 * 9. + .06) + .012 * f * f * f; g *= .8 + .4 * n3(vec3(vQ * .28, uTime * .015)).r; c = vCol.rgb * g * vCol.a * smoothstep(-.12, .10, free); }
  else if (k == 2) { float n = fbm(vec3(vQ * .11 + vSeed.xy * 7., uTime * .010 + vSeed.z)), d = smoothstep(.38, .70, n) * (1. - r2) * (1. - r2) * vCol.a * smoothstep(0., .05, free); keep = 1. - d * .20; c = (uAmbient * .55 + vCol.rgb * .09) * d * .36; }
  else if (k == 3) { float f = smoothstep(-1., .85, vQ.y) * smoothstep(1., .9, vQ.y); c = vCol.rgb * vCol.a * f * f * (1. - vQ.x * vQ.x) * step(0., free); }
  else { float f = 1. - r2; c = vCol.rgb * vCol.a * f * f * smoothstep(-.004, .0, free); }
  outColor = vec4(c * uFade * airTo(length(vView)), mix(1., keep, uFade));
}`;
const QUAD = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];

export class Aura {
  constructor(gem, id, shared) {
    const v = x => ({ value: x }), r = rng(900 + id), n = { motes: 26, mist: id === 0 ? 14 : 0, threads: id === 4 ? 44 : 0, glints: 18 }, seed = [], at = [], nrm = [], push = (k, p = [0, 0, 0], q = [0, 1, 0, 0]) => { seed.push(r(), r(), r(), r()); at.push(...p, k); nrm.push(...q); };
    push(0); for (let i = 0; i < n.mist; i++) push(2); for (let i = 0; i < n.motes; i++) push(1); for (let i = 0; i < n.threads; i++) push(3);
    const { corners } = gem.data; for (let i = 0; i < n.glints; i++) { const c = corners[Math.floor(r() * corners.length)]; push(5, c.p, [...c.n, c.solid]); }
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(QUAD), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4)); g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); g.setAttribute('nrm', new THREE.InstancedBufferAttribute(new Float32Array(nrm), 4)); g.instanceCount = seed.length / 4; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), .8);
    this.u = { uRot: v(new THREE.Matrix3()), uSize: v(1), uGather: v(0), uEnergy: v(1), uDrift: v(new THREE.Vector3()), uAmbient: v(new THREE.Vector3(.12, .13, .14)) }; const G = gem.u;
    const m = this.mat = overlay(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: AURA_VERT, fragmentShader: AURA_FRAG, side: THREE.DoubleSide })); m.name = 'crystal aura';
    m.uniforms = { ...this.u, tNoise: G.tNoise, uTime: G.uTime, uKind: G.uKind, uColor: G.uColor, uHot: G.uHot, uFade: G.uFade, uShells: G.uShells, uSq: G.uSq, uSt: G.uSt, ...screenUniforms(shared) };
    const mesh = this.mesh = new THREE.Mesh(g, m); mesh.layers.set(LAYER.GLASS); mesh.renderOrder = 16; mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}

// ------------------------------------------------------------------ motion
/** Two sounds of a heart, seconds after the beat → 0..1. Fast squeeze, slow release. */
const thump = s => s < 0 ? 0 : (1 - Math.exp(-s / .022)) * Math.exp(-s / .17) * 1.35;
export const heartbeat = s => thump(s) + .70 * thump(s - HEART.dub);
/** In, wait, out, wait: the same curve the harmonium is played with. */
export const breathing = t => { const p = ((t % BREATH) + BREATH) % BREATH; return .10 + .90 * (smooth(0, 2.1, p) * (1 - smooth(3.0, 5.7, p))); };

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _e = new THREE.Euler();
const AXIS_Y = new THREE.Vector3(0, 1, 0), TILT = new THREE.Vector3(.32, .93, .18).normalize();

export class CrystalView {
  constructor(id, { lib, shared, room = undefined }) {
    const def = CRYSTALS[id], look = LOOK[id]; this.id = id; this.def = def; this.look = look; this.object = new THREE.Group(); this.object.name = 'crystal ' + def.name;
    this.gem = new Gem({ lib, shared }, `crystal_${id}`, def.color, look, { kind: id, shells: id === 2, ghosts: id === 3 ? 2 : 0, room }); this.aura = new Aura(this.gem, id, shared); this.object.add(this.gem.group, this.aura.mesh);
    this.light = { pos: new THREE.Vector3(), color: new THREE.Vector3(), radius: 4.5 }; this.onBeat = null;           // onBeat(0|1): the two sounds of the heart, exactly when the light swells
    this.gem.ghosts.forEach((g, i) => { g.mat.uniforms.uColor.value.set(...(i ? [.16, .16, 1] : [1, .14, .34])); g.mat.uniforms.uHot.value.set(...(i ? [.3, .5, 1] : [1, .4, .5])); g.mat.uniforms.uSigma.value.set(...(i ? [60, 40, 1.5] : [2, 60, 34])); });          // violet, taken apart
    /** Set to a world matrix to steer it from outside (the Machine does), instead of placing `object`. gain, gather (0..1) and still (0..1) go with it. */ this.frame = null; this.world = new THREE.Matrix4(); this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.scale = 1; this.reset();
  }
  reset() {
    this.done = false; this.taken = null; this.angle = 0; this.beatAt = 0; this.beatNo = 0; this.lub = this.dubbed = true; this.phase = 0; this.near = 0; this.energy = 1; this.hold = 0; this.jump = 0; this.slot = 0; this.local = 0; this.shown = 0; this.kick = new THREE.Vector3(); this.swell = 0; this.object.visible = true; this.gain = 1; this.gather = 0; this.still = 0;
    this.gem.u.uFade.value = 1; this.aura.u.uGather.value = 0;
  }
  /** Reflections and ambient light of the room it is in. Optional but recommended: every few frames is enough. */
  relight(world, force) { this.gem.room.relight(world, this.pos, this.pos.y - .3, this.pos.y + .3, force); const a = this.gem.room.u.uAmbHi.value, o = this.aura.u.uAmbient.value.set(0, 0, 0); for (let i = 0; i < 6; i++) o.addScaledVector(a[i], 1 / 6); }

  update(t, dt, { near = 0, stage = 0, reduceFlashing = false, beat = null, breath = null } = {}) {
    if (this.done) return; const id = this.id, u = this.gem.u, calm = reduceFlashing ? .35 : 1; this.near = damp(this.near, near, 3, dt); const n = this.near; let glow = 1, size = 1, energy = 1; _q.identity(); _p.set(0, 0, 0);
    if (id === 0) { this.angle += dt * lerp(.24, .34, n); _q.setFromAxisAngle(AXIS_Y, this.angle); _q2.setFromEuler(_e.set(.07 * Math.sin(t * .21), 0, .06 * Math.sin(t * .17 + 1))); _q.premultiply(_q2); glow = 1 + .10 * Math.sin(t * .8) + .25 * n; _p.y = .006 * Math.sin(t * .6); }
    else if (id === 1) {
      const was = this.beatAt, T = 1 / lerp(HEART.far, HEART.near, n); this.beatAt = beat ?? was + dt; if (beat === null ? this.beatAt >= T : beat < was) { if (beat === null) this.beatAt %= T; this.lub = this.dubbed = false; this.beatNo++; } if (!this.lub) { this.lub = true; this.onBeat?.(0); } if (!this.dubbed && this.beatAt >= HEART.dub) { this.dubbed = true; this.onBeat?.(1); }
      const b = heartbeat(this.beatAt) + heartbeat(this.beatAt + T) * .15; size = 1 + .050 * b; glow = lerp(.95, .50 + 1.55 * b, calm); this.phase += dt * (.35 + 2.4 * b); u.uPhase.value = this.phase; u.uBeat.value = this.beatAt < HEART.dub ? this.beatAt : this.beatAt - HEART.dub; this.angle += dt * .06; _q.setFromEuler(_e.set(.05 * Math.sin(t * .33), .5 * Math.sin(this.angle), .04 * Math.sin(t * .27))); this.pulse = b; energy = lerp(1, .55 + 1.2 * b, calm);
    } else if (id === 2) {
      const b = this.pulse = breathing(breath ?? t); _p.set(.022 * Math.cos(t * .31), .016 * Math.sin(t * 1.013 * .5) + .014 * (b - .5), .022 * Math.sin(t * .31)); this.shells(t, b); const out = this.frame ? 0 : 1; glow = .62 + .75 * b + out * (.68 + .75 * b); energy = .65 + .55 * b + out * (2.55 + 2.15 * b); size = 1 + .02 * b + .45 * out; this.phase = t % BREATH / BREATH;      // out: in the open, under the lid of a piano, it has to hold its own against the lamps
    } else if (id === 3) this.stutter(t, dt, calm);
    else { this.angle -= dt * lerp(1.05, 1.5, n); _q.setFromAxisAngle(AXIS_Y, this.angle); _q2.setFromEuler(_e.set(.05 * Math.sin(t * .4), 0, .05 * Math.cos(t * .4))); _q.premultiply(_q2); glow = 1 + .15 * Math.sin(t * 1.9); _p.y = .010 * Math.sin(t * .7); }
    if (id === 3) { glow = this.energy; energy = this.energy; }
    glow *= (1 + .06 * stage) * this.gain; if (this.still > 0) { _p.multiplyScalar(1 - this.still); _q.slerp(_q2.identity(), this.still); } this.object.updateWorldMatrix(true, false); _m.compose(_p, _q, _s.setScalar(size)); this.world.multiplyMatrices(this.frame || this.object.matrixWorld, _m); let fade = 1, gather = this.gather;
    if (this.taken) [glow, fade, gather, energy] = this.fly(t, dt, glow, energy);
    this.world.decompose(this.pos, this.quat, _s); this.scale = _s.x; this.gem.place(this.world); this.gem.room.update(this.pos); u.uGlow.value = glow; u.uFade.value = fade;
    const a = this.aura.u; a.uRot.value.setFromMatrix4(this.world); a.uSize.value = this.scale; a.uEnergy.value = energy; a.uGather.value = gather; this.aura.mesh.matrixWorld.makeTranslation(this.pos.x, this.pos.y, this.pos.z);
    const L = this.light, k = lerp(.20, .13, this.near) * (.35 + .65 * energy) * fade * (this.taken ? 1 + .8 * gather : 1); L.pos.copy(this.pos); L.color.fromArray(this.def.color).multiplyScalar(k); L.radius = 4.5; if (this.taken && this.taken.u >= 1) { this.done = true; this.object.visible = false; L.color.set(0, 0, 0); }
  }

  /** Lantern: two counter-turning tiers of blades that open with every breath in. */
  shells(t, b) {
    const S = this.gem.data.solids, q = this.gem.u.uSq.value, o = this.gem.u.uSt.value, N = S.length;
    for (let i = 0; i < N; i++) {
      const c = S[i].centre, tier = c[1] >= 0 ? 1 : -1, r = Math.hypot(c[0], c[2]) || 1e-4, x = c[0] / r, z = c[2] / r, lag = .12 * Math.sin(t * .9 + i * 2.4), open = (b + lag * .25) * .15;      // tilt outwards about the tangent through the blade's middle
      _q.setFromAxisAngle(_a.set(z * tier, 0, -x * tier), open); _q2.setFromAxisAngle(AXIS_Y, tier * t * .17); _q.premultiply(_q2); q[i].set(_q.x, _q.y, _q.z, _q.w);
      // keep the blade's centre where it was, pushed out a little, and then turned with its tier
      _b.set(c[0] + x * .010 * (b - .3), c[1] + tier * .004 * b, c[2] + z * .010 * (b - .3)).applyQuaternion(_q2); _c.set(c[0], c[1], c[2]).applyQuaternion(_q); o[i].set(_b.x - _c.x, _b.y - _c.y, _b.z - _c.z, 0);
    }
  }
  /** Screening: its own time runs on, but it is only shown some of it. Holds, skips, repeats; two images never quite land on each other. */
  stutter(t, dt, calm) {
    this.local += dt; this.hold -= dt;
    if (this.hold <= 0) { const k = ++this.slot, h = hash01(k, 41), g = hash01(k, 77); this.hold = (h < .30 ? .035 + .05 * g : h < .72 ? .10 + .22 * g : .45 + .70 * g) * (calm < 1 ? 3 : 1); if (h > .22) this.shown = h > .86 ? this.local - .55 : this.local; this.jump = 1; this.kick.set(hash01(k, 1) - .5, (hash01(k, 2) - .5) * .7, hash01(k, 3) - .5); this.swell = .35 + 1.0 * hash01(k, 9); }
    this.jump *= Math.exp(-dt * (calm < 1 ? 3 : 9)); const s = this.shown; if (calm < 1) this.smoothShown = damp(this.smoothShown ?? s, s, 2.5, dt); const w = calm < 1 ? this.smoothShown : s;
    _q.setFromAxisAngle(TILT, w * .55); _p.copy(this.kick).multiplyScalar(.010 * (.35 + .65 * this.jump) * calm); this.energy = damp(this.energy, .55 + .75 * this.swell * calm, calm < 1 ? 2 : 40, dt); this.gem.u.uPhase.value = w;
    this.gem.ghosts.forEach((g, i) => { const f = i ? -1 : 1, a = (.0045 + .017 * this.jump) * f; g.offset.set(this.kick.z * a * 2 + .004 * f, this.kick.x * a * 1.4, this.kick.y * a * 2, (.16 + .34 * this.jump) * (calm < 1 ? .6 : 1)); });
  }

  /** It comes loose, draws its light in, and goes where a hand would hold it: past the lower corner of the view. */
  collect(camera) { if (this.taken) return; this.object.updateWorldMatrix(true, false); this.taken = { camera, time: 0, u: 0, from: this.pos.clone(), quat: this.quat.clone(), scale: this.scale || 1, spin: 0 }; }
  fly(t, dt, glow, energy) {
    const k = this.taken, cam = k.camera; k.time += dt; const u = k.u = clamp(k.time / COLLECT_TIME), loose = smooth(0, .34, u), go = clamp((u - .26) / .74), e = go * go * (2.1 - 1.1 * go), P = cam.projectionMatrix.elements, z = .42, hw = z / P[0], hh = z / P[5];
    cam.updateMatrixWorld?.(); _a.copy(k.from); const tremble = bump(u, .16, .16) * .0035; _a.x += Math.sin(t * 61) * tremble; _a.z += Math.cos(t * 53) * tremble; _a.y += .045 * loose;
    _b.set(hw * .10, -hh * .10, -Math.min(.95, .35 + k.from.distanceTo(_p.setFromMatrixPosition(cam.matrixWorld)) * .45)).applyMatrix4(cam.matrixWorld); _c.set(hw * .60, -hh - .11, -z).applyMatrix4(cam.matrixWorld);          // a quadratic curve that ends just outside the picture, whatever its shape
    const v = 1 - e; this.pos.set(0, 0, 0).addScaledVector(_a, v * v).addScaledVector(_b, 2 * v * e).addScaledVector(_c, e * e); k.spin += dt * (1 + 9 * loose * (1 - go * .5)) * (this.id === 4 ? -1 : 1);
    _q.copy(k.quat).premultiply(_q2.setFromAxisAngle(AXIS_Y, k.spin)); this.world.compose(this.pos, _q, _s.setScalar(k.scale * lerp(1, .40, e)));
    return [glow * (1 + 1.7 * bump(u, .34, .34)) * (1 - .35 * smooth(.7, 1, u)), 1, smooth(.04, .55, u), energy * (1 + 1.2 * bump(u, .30, .30)) * (1 - smooth(.72, .98, u))];
  }
  dispose() { this.gem.dispose(); this.aura.dispose(); this.object.removeFromParent(); }
}
