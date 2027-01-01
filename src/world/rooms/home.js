// Home. The building (pipeline/modules/home.py) contributes everything that stands still, which here is nearly everything. This adds
//
//   the clock       real hands. It is fourteen past three when somebody comes in, and the second hand has not long to go to the top
//   the morning     what is to be seen through the window, and how much of it reaches the room: setDawn()
//   the tear        a line of light in front of the closed door, for as long as it takes to fall shut: closeDoor()
//   the mug         is still warm
//
// Nothing here waits for the player, and nothing here is about the player.
import * as THREE from 'three';
import { DynamicProp } from '../dynamic.js';
import { LAYER } from '../../render/pipeline.js';

const TAU = Math.PI * 2;
const COMES_IN = 51.5;                            // where the second hand stands on arrival: the game lets the minute go 8.5 s later, and that is when it gets to the top
const NIGHT = [.030, .040, .062], MORNING = [.40, .43, .46];          // how much of the window's baked light is let in, and its colour, before and after
const SHUT = .55;                                 // seconds the tear needs to close
const smooth = (a, b, x) => { const k = Math.min(Math.max((x - a) / (b - a), 0), 1); return k * k * (3 - 2 * k); };
/** A hand that is let go: it swings a little too far and comes back. */
const settle = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.exp(-9 * x) * Math.cos(15 * x) * (1 - x);

const VERT = 'out vec2 vUv; out vec3 vPos; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const HEAD = `precision highp float; in vec2 vUv; in vec3 vPos; layout(location = 0) out vec4 o;
float h1(float n) { return fract(sin(n * 91.17) * 4375.85); } float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.85); }
float n1(float x) { float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.), f * f * (3. - 2. * f)); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + 1.), f.x), f.y); }`;
/** The street behind the garden, before anybody is up: a sky with one thin bank of cloud, roofs, a bare tree, two lamps still on. uv in metres. */
const OUTSIDE = `${HEAD} uniform float uDawn; uniform float uTime;
float roof(float x, float s, float w) { float i = floor(x / w + h1(s)), f = fract(x / w + h1(s)), k = h1(i * 3.1 + s), g = 1. - abs(f - .5) * 2.; return .55 * k + .62 * min(g * 1.25, .78) + step(abs(f - .34 - .3 * k), .034) * .17 * step(.45, k); }
void main() {
  vec2 p = vUv; float d = uDawn, y = p.y, e = max(fwidth(p.y), .004);
  vec3 low = mix(vec3(.060, .076, .108), vec3(.60, .60, .64), d), high = mix(vec3(.016, .025, .050), vec3(.17, .26, .42), d); vec3 sky = mix(low, high, smoothstep(-.4, 3.4, y));
  float c = n2(p * vec2(.55, 2.1) + vec2(uTime * .004, 0.)) * .6 + n2(p * vec2(1.3, 5.2) + 7.) * .4; sky *= 1. - .26 * smoothstep(.46, .78, c) * smoothstep(.1, .9, y); sky += low * .22 * smoothstep(.30, .0, abs(y - .75 - .2 * c)) * d;
  float far = -.55 + roof(p.x, 4., 2.1) * .8, near = -1.05 + roof(p.x + .6, 9., 3.3) * 1.25; vec3 col = sky;
  col = mix(col, mix(vec3(.013, .017, .026), sky * .30 + vec3(.012, .014, .018), d * .9), smoothstep(e, -e, y - far));
  // a birch: trunk, and twigs that get finer
  float tx = p.x + 1.55 + .10 * sin(y * 1.3), tw = 0.; tw = max(tw, smoothstep(.055 + e, .055 - e, abs(tx) + .012 * max(y, 0.)) * step(y, 3.2));
  for (int i = 0; i < 9; i++) { float k = float(i), a = -.2 + k * .33, s = mod(k, 2.) * 2. - 1., u = (tx * s) / (.75 + .3 * h1(k)); float b = y - a - u * 1.05 + u * u * .32 - .03 * sin(u * 9. + k); tw = max(tw, step(0., u) * step(u, 1.) * smoothstep(.022 * (1.15 - u) + e, .022 * (1.15 - u) - e, abs(b)));
    float f2 = y - a - .35 - u * .55 - .06 * sin(u * 13. + k); tw = max(tw, step(.2, u) * step(u, .9) * smoothstep(.007 + e, .007 - e, abs(f2))); }
  vec3 hut = mix(vec3(.008, .010, .015), vec3(.052, .056, .064), d); col = mix(col, hut * 1.25, tw * .92); col = mix(col, hut, smoothstep(e, -e, y - near));
  // one kitchen across the street is awake too
  vec2 q = abs(p - vec2(.92, -.62)) - vec2(.085, .11); col = mix(col, vec3(1.25, .74, .34) * (1. - .45 * d), smoothstep(e, -e, max(q.x, q.y)) * step(.010, abs(p.x - .92)));
  vec2 l = p - vec2(2.35, .12); col += vec3(1., .60, .26) * (.0030 / (dot(l, l) + .0020)) * (1. - .75 * d); o = vec4(max(col, 0.), distance(vPos, cameraPosition));
}`;
/** Something that only adds a little light to what is behind it; the distance in alpha is left alone. */
const veil = (fragment, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: HEAD + fragment, uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
const STEAM = ` uniform float uTime; void main() { float y = vUv.y, t = uTime * .11, x = vUv.x - .5 + (n1(y * 2.2 - t * 3.) - .5) * .55 * y; float w = .10 + .22 * y, s = exp(-x * x / (w * w)) * smoothstep(0., .10, y) * smoothstep(1., .35, y);
  s *= smoothstep(.34, .80, n2(vec2(x * 5. + 3., y * 3.4 - uTime * .42)) * .65 + n2(vec2(x * 11., y * 7. - uTime * .66)) * .35 + .10); o = vec4(vec3(1., .80, .56) * .42 * s, s * .16); }`;
const TEAR = ` uniform float uOpen; void main() { vec2 p = vec2(vUv.x - .5, (vUv.y - .5) * 2.); float tall = mix(.05, .96, smoothstep(0., .55, uOpen)), x = abs(p.x + .012 * (n1(vUv.y * 21.) - .5)), w = .012 * uOpen * sqrt(max(1. - p.y * p.y / (tall * tall), 0.)) + 1e-4;
  float in_ = smoothstep(tall, tall * .9, abs(p.y)); vec3 c = vec3(1., .96, .90) * (6. * smoothstep(w, w * .5, x) + .30 * exp(-x / .055) + .10 * exp(-x / .16)) * in_ * uOpen; o = vec4(c * smoothstep(.5, .3, x), 0.); }`;

export default class Home {
  /** @param ctx { lib, shared, world, audio = null } */
  constructor({ lib, shared, world, audio = null }) {
    Object.assign(this, { lib, shared, world, audio }); this.cell = null; this.w = [0, 0]; this.group = new THREE.Group(); this.group.name = 'home';
    const def = lib.modules.get('home'), find = t => def?.anchors.find(a => a.t === t) || null; this.at = { clock: find('clock'), mug: find('mug'), window: find('window'), arrive: find('arrive'), rest: find('rest') };
    this.hands = this.at.clock ? ['home_hand_h', 'home_hand_m', 'home_hand_s'].map(n => lib.props[n] ? new DynamicProp(lib, n, { def, mirror: false, contact: false }) : null) : []; for (const h of this.hands) if (h) this.group.add(h.object);
    this.uTime = { value: 0 }; this.uDawn = { value: 0 }; this.uOpen = { value: 1 }; const add = (w, h, mat, order) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.layers.set(LAYER.WORLD); m.renderOrder = order; m.frustumCulled = false; this.group.add(m); return m; };
    // the street is a painting twelve metres wide; far enough behind the glass to move against the frame when one walks past
    this.outside = add(16, 8, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT.replace('vUv = uv', 'vUv = position.xy'), fragmentShader: OUTSIDE, uniforms: { uDawn: this.uDawn, uTime: this.uTime } }), 3);
    this.steam = add(.10, .26, veil(STEAM, { uTime: this.uTime }), 8); this.tear = add(1.0, 2.0, veil(TEAR, { uOpen: this.uOpen }), 9);
    /** The window's light and the light of the tear, whenever the world works out the state of its lamps. */
    this.lamps = (cx, cz, t, m, cell) => { if (cell !== this.cell || !cell) return; const k = this.dawn; m.r *= NIGHT[0] + (MORNING[0] - NIGHT[0]) * k; m.g *= NIGHT[1] + (MORNING[1] - NIGHT[1]) * k; m.b *= NIGHT[2] + (MORNING[2] - NIGHT[2]) * k; m.special *= .5 * this.open; };
    this.reset();
  }

  // ------------------------------------------------------------------ coming and going
  place(o, x, y, z, r = 0) { const c = this.cell; this.world.toWorld(c, x, z, this.w); o.position.set(this.w[0], y, this.w[1]); o.rotation.y = r + c.rot; return o; }
  attach(cell) {
    if (this.cell) this.detach(); this.cell = cell; const A = this.at, a = A.arrive;
    for (const h of this.hands) if (h) { this.place(h.object, ...A.clock.p, A.clock.r); h.object.rotation.order = 'YXZ'; const k = A.clock.k || 1; h.object.scale.set(k, k, 1); }
    if (this.outside.visible = !!A.window) this.place(this.outside, A.window.p[0] - Math.sin(A.window.r) * 5.5, A.window.p[1] + .10, A.window.p[2] - Math.cos(A.window.r) * 5.5, A.window.r);
    if (this.steam.visible = !!A.mug) this.place(this.steam, A.mug.p[0], A.mug.p[1] + .115, A.mug.p[2]); if (this.tear.visible = !!a) this.place(this.tear, a.p[0] - Math.sin(a.r) * .45, 1.08, a.p[2] - Math.cos(a.r) * .45, a.r);
    const fx = this.world.fx ??= []; if (!fx.includes(this.lamps)) fx.push(this.lamps); this.world.group.add(this.group); this.show(); this.group.updateMatrixWorld(true); this.fresh = true;
  }
  detach() { const fx = this.world.fx, i = fx ? fx.indexOf(this.lamps) : -1; if (i >= 0) fx.splice(i, 1); this.group.removeFromParent(); this.cell = null; }
  /** Fourteen past three, before anybody came in. */
  reset() { this.dawn = 0; this.uDawn.value = 0; this.s = COMES_IN; this.minute = 14; this.moved = -9; this.shut = -1; this.open = this.uOpen.value = 1; this.tear.visible = !!this.at.arrive; this.fresh = true; if (this.cell) this.show(); }
  dispose() { this.detach(); for (const h of this.hands) h?.dispose(); for (const m of [this.outside, this.steam, this.tear]) { m.geometry.dispose(); m.material.dispose(); } }

  // ------------------------------------------------------------------ what the game asks for
  /** 0 = the first grey, 1 = morning. */
  setDawn(k) { this.dawn = Math.min(Math.max(k, 0), 1); this.uDawn.value = this.dawn; }
  /** It is 3:15. */
  tick() {
    if (this.minute !== 14) return; this.minute = 15; this.moved = this.s; if (!this.cell || !this.at.clock) return; const p = this.at.clock.p; this.world.toWorld(this.cell, p[0], p[2], this.w); this.audio?.play('doorLatch', { pos: { x: this.w[0], y: p[1], z: this.w[1] }, gain: .35 });
  }
  closeDoor() { if (this.shut < 0) this.shut = 0; }
  /** Sitting down, looking at the window and the clock; the wall beside them is left empty. */
  restPose(out) {
    const a = this.at.rest, c = this.cell; if (!a || !c) return out; const { w, world } = this; world.toWorld(c, a.p[0], a.p[2], w); out.pos.set(w[0], a.p[1], w[1]); const l = a.look; world.toWorld(c, l[0], l[2], w); out.look.set(w[0], l[1], w[1]); out.fov = a.fov; return out;
  }

  // ------------------------------------------------------------------ every frame
  /** Turn the hands to the present moment. A quartz movement: one step a second, each with a small swing. */
  show() {
    const [h, m, s] = this.hands, n = Math.floor(this.s), step = n - 1 + settle((this.s - n) / .30), k = settle((this.s - this.moved) / .55), min = this.minute - 1 + (this.moved < 0 ? 1 : k);
    if (h) h.object.rotation.z = -TAU * (3 + min / 60) / 12; if (m) m.object.rotation.z = -TAU * min / 60; if (s) s.object.rotation.z = -TAU * step / 60;
  }
  update(dt, t, { camera, reduceFlashing = false } = {}) {
    if (!this.cell) return; dt = Math.min(dt, .1); this.uTime.value = t; const before = Math.floor(this.s / 60); this.s += dt; if (this.minute >= 15 && this.s - this.moved > 30 && Math.floor(this.s / 60) > before) { this.minute++; this.moved = this.s; }          // and so on, all morning
    if (this.shut >= 0 && this.open > 0) { this.shut += dt; this.open = this.uOpen.value = 1 - smooth(0, reduceFlashing ? 2 * SHUT : SHUT, this.shut); if (this.open <= 0) this.tear.visible = false; }
    if (camera) { const e = camera.matrixWorld.elements, p = this.steam.position; this.steam.rotation.y = Math.atan2(e[12] - p.x, e[14] - p.z); } this.show(); for (const h of this.hands) h?.relight(this.world, this.fresh); this.fresh = false;
  }
}
