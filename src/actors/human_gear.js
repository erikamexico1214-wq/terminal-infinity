// What people carry and how it behaves: a suitcase that trails on its wheels, bags that swing, a phone that lights a face.
//
// All of one person's things are merged into a single mesh that is skinned from the same row of the bone texture as the
// body. Each thing owns a free matrix slot of that row (two for the coat); straps mix the wearer's bones with that slot.
// Positions are in the person's model space: metres, y up, +z ahead, +x to their left. Luggage goes on the left, small
// things in the right hand, so that any two of them can be combined; a coat takes whichever arm is free.
import * as THREE from 'three';
import { rng, hash } from '../core/rng.js';
import { B, BONES, SLOTS, qrot, qmul, toMat, mmul } from './human_pose.js';

const OWN = 255, WHEEL = .0265, HANDLE = { y: .992, z: -.012 }, BAG_H = .3, FIST = [.085, .030, 0], { sin, cos, sqrt, atan2, abs, min, max, hypot, PI } = Math;
const LEFT = ['suitcase', 'briefcase', 'tote'], RIGHT = ['cup', 'phone', 'newspaper'];
/** What each member of the cast has with them unless told otherwise. */
export const WARDROBE = { captain: ['suitcase'], exec_m: ['briefcase', 'phone'], exec_f: ['suitcase', 'phone'], blazer_f: ['tote', 'cup'], elder: ['coat', 'newspaper'], hood: ['backpack', 'phone'], denim: ['backpack', 'cup'], jacket: ['briefcase', 'phone'], sweater: ['coat', 'cup'], cardigan: ['tote', 'phone'], boots: ['backpack', 'phone'], linen: ['suitcase', 'cup'] };
/** Clips that make no sense empty-handed bring their own prop. */
const NEEDS = { phone_text: 'phone', phone_ear: 'phone', drink: 'cup', read: 'newspaper', stand_bag: 'briefcase' };
// linear colours; the captain's things are always black
const SHELL = [[.026, .027, .030], [.034, .050, .095], [.150, .020, .028], [.36, .37, .39], [.045, .080, .066], [.27, .225, .17]], HIDE = [[.022, .020, .019], [.082, .036, .018], [.235, .092, .036], [.110, .018, .020], [.150, .118, .086]];
const TINTS = { suitcase: SHELL, briefcase: HIDE, tote: HIDE, backpack: [[.022, .023, .026], [.028, .038, .068], [.058, .064, .044], [.095, .096, .102], [.150, .045, .024]], coat: [[.40, .265, .145], [.050, .052, .058], [.030, .036, .060], [.185, .180, .170], [.105, .058, .036]] };

/** accessories.tpk -> shared vertex data and textures */
export async function decodeGear({ meta, arrays }, makeTexture) {
  const [color, normal] = await Promise.all([makeTexture(arrays.color.data, true), makeTexture(arrays.normal.data, false)]), names = Object.keys(meta.items).filter(n => n !== 'tote_loose');
  return { meta, arrays, color, normal, names, dispose() { color.dispose(); normal.dispose(); } };
}

const clamp = (x, a, b) => x < a ? a : x > b ? b : x, smooth = t => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
const v0 = new Float32Array(3), v1 = new Float32Array(3), v2 = new Float32Array(3), q0 = new Float32Array(4), G = new Float32Array(3), M = new Float32Array(12), F12 = new Float32Array(12), X = new Float32Array(3), Y = new Float32Array(3), Z = new Float32Array(3);
const turn = (o, yaw, pitch, roll) => {                         // quaternion of Ry(yaw) Rx(pitch) Rz(roll)
  const a = sin(yaw / 2), b = cos(yaw / 2), c = sin(pitch / 2), d = cos(pitch / 2), e = sin(roll / 2), f = cos(roll / 2), x = b * c, y = a * d, z = -a * c, w = b * d; o[0] = x * f + y * e; o[1] = y * f - x * e; o[2] = z * f + w * e; o[3] = w * f - z * e;
};
const norm = a => { const l = 1 / (hypot(a[0], a[1], a[2]) || 1); a[0] *= l; a[1] *= l; a[2] *= l; return a; };
/** Rotation from orthonormal columns X, Y, Z and a translation, as 3x4. */
const columns = (o, i, x, y, z, tx, ty, tz) => { for (let r = 0; r < 3; r++) { o[i + r * 4] = x[r]; o[i + r * 4 + 1] = y[r]; o[i + r * 4 + 2] = z[r]; } o[i + 3] = tx; o[i + 7] = ty; o[i + 11] = tz; };
const cross = (o, a, b) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; return o; };

/** Something hanging from a moving point: x lags behind the point like the bob of a damped pendulum. */
class Bob {
  constructor(length, damping = .22) { this.l = length; this.w = sqrt(9.81 / length); this.z = damping; this.x = 0; this.v = 0; this.on = false; }
  step(anchor, dt) {
    if (!this.on || dt > .12) { this.x = anchor; this.v = 0; this.on = true; return 0; }
    for (let left = dt; left > 1e-6; left -= .02) { const h = min(left, .02); this.v += (this.w * this.w * (anchor - this.x) - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; }
    return clamp((this.x - anchor) / this.l, -.4, .4);
  }
}

export class Gear {
  constructor(human, lib, list, base) {
    this.human = human; this.lib = lib; this.items = []; this.slots = new Float32Array(SLOTS * 12); this.dt = 0; this.fit = lib.meta.fits?.[human.id] || {}; const r = this.random = rng(hash(human.seed, 0x6ea2)); this.away = r.range(-.12, .16); this.lightOn = 0; this.at = new Float32Array(3); this.focus = null;       // focus: what they are reading, in model space
    this.uniforms = { ...base, uStep: { value: lib.meta.step }, tColor: { value: lib.color }, tNormal: { value: lib.normal }, uAlpha: { value: 0 }, uGear: { value: 1 }, uTint: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(.5, .5, .5)) } };
    human.pose.ik = pose => this.solve(pose); this.set(list);
  }

  /** @param {(string|{name:string,tint?:number[]})[]} list */
  set(list) {
    const { human, lib } = this; if (this.part) { human.drop(this.part); this.dispose(); }
    this.items = []; this.list = list; let slot = 0, left = null; this.uScreenOff();
    for (const e of list) {
      const name = typeof e === 'string' ? e : e.name, r = rng(hash(human.seed, name.length * 131 + name.charCodeAt(0))), pal = TINTS[name], size = name === 'coat' ? 2 : 1; if (!lib.meta.items[name]) throw new Error(`humans: no accessory "${name}"; there are ${lib.names}`);
      if (this.items.some(i => i.name === name) || slot + size > SLOTS || (LEFT.includes(name) && left)) continue;         // two hands are all they have
      const it = { name, slot, tint: 0, down: 0, goal: 0, shown: true, swing: null, side: null, right: false, x: 0, z: 0, live: false }; slot += size; if (LEFT.includes(name)) left = name;
      if (pal) { it.tint = min(this.items.filter(i => TINTS[i.name]).length, 3); this.uniforms.uTint.value[it.tint].fromArray(e.tint || (human.id === 'captain' ? [.020, .020, .022] : pal[r.int(0, pal.length - 1)])); }
      if (name === 'briefcase') it.swing = new Bob(.24); if (name === 'tote') { it.swing = new Bob(.55); it.side = new Bob(.55); } if (name === 'coat') it.swing = new Bob(.40, .4); this.items.push(it);
    }
    this.by = Object.fromEntries(this.items.map(i => [i.name, i])); if (this.by.coat) this.by.coat.right = left !== null; human.reachRadius = this.by.suitcase ? 2 : 1.35; this.geo = null; this.part = null; if (!this.items.length) { if (this.clip) this.onClip(this.clip.kind, this.clip.name, this.clip.phone, true); return; }
    this.geo = this.merge(); this.part = human.part(this.geo.worn, this.uniforms); if (this.clip) this.onClip(this.clip.kind, this.clip.name, this.clip.phone, true);
  }
  /** Folded arms and a coat, a cup or a bag strap do not go together. */
  adapt(name) { const b = this.by; return name === 'idle_folded' && (b.coat || b.tote || b.cup || b.newspaper) ? 'idle_wait' : name; }

  /** One vertex buffer for everything, and two sets of indices: worn, and put down on the floor (straps come off). */
  merge() {
    const { arrays: A, meta } = this.lib, parts = []; for (const it of this.items) { const add = (g, worn, floor) => g && parts.push({ g, it, worn, floor }); add(meta.items[it.name], true, true); if (it.name === 'tote') { add(this.fit.tote, true, false); add(meta.items.tote_loose, false, true); } if (it.name === 'backpack') add(this.fit.backpack, true, false); }
    const n = parts.reduce((a, p) => a + p.g.v[1], 0), out = { p: new Int16Array(n * 3), n: new Int8Array(n * 2), t: new Uint16Array(n * 2), j: new Uint8Array(n * 4), w: new Uint8Array(n * 4), m: new Uint8Array(n * 4) }; let o = 0; const at = parts.map(p => { const a = o; o += p.g.v[1]; return a; });
    parts.forEach(({ g, it }, k) => { for (const key in out) { const c = A[key].c, s = A[key].data; out[key].set(s.subarray(g.v[0] * c, (g.v[0] + g.v[1]) * c), at[k] * c); } for (let v = at[k]; v < at[k] + g.v[1]; v++) { for (let c = 0; c < 4; c++) { const j = out.j[v * 4 + c]; if (j >= OWN - 1) out.j[v * 4 + c] = BONES + it.slot + (OWN - j); } out.m[v * 4 + 1] = it.tint; } });
    const attr = { position: [out.p, 3, false], oct: [out.n, 2, true], uv: [out.t, 2, false], joint: [out.j, 4, false], weight: [out.w, 4, true], mask: [out.m, 4, true] }, shared = Object.fromEntries(Object.entries(attr).map(([k, [a, c, s]]) => [k, new THREE.BufferAttribute(a, c, s)])), sphere = new THREE.Sphere(new THREE.Vector3(0, .85, 0), 1.9);
    const level = (l, mode) => {
      const use = parts.map((p, k) => [p, k]).filter(([p]) => p[mode]), len = use.reduce((a, [p]) => a + p.g.i[l][1], 0), I = new Uint16Array(len); let c = 0; for (const [p, k] of use) { const [s, e] = p.g.i[l], src = A[`i${l}`].data; for (let q = 0; q < e; q++) I[c++] = src[s + q] + at[k]; if (p.it.right) for (let q = c - e; q < c; q += 3) { const t = I[q]; I[q] = I[q + 1]; I[q + 1] = t; } }          // a coat on the other arm is a mirror image
      const g = new THREE.BufferGeometry(); for (const k in shared) g.setAttribute(k, shared[k]); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = sphere; return g;
    };
    const worn = [0, 1, 2].map(l => level(l, 'worn')); return { worn, floor: parts.every(p => p.worn && p.floor) ? worn : [0, 1, 2].map(l => level(l, 'floor')) };
  }

  // ---------------------------------------------------------------- what the hands do
  onClip(kind, name, phone = null, instant = false) {
    const human = this.human, b = this.by, P = human.pose, sit = kind === 'sit', walk = kind === 'walk', both = name === 'read' || name === 'idle_folded' || name === 'crouch'; this.clip = { kind, name, phone };
    if (sit && b.phone && !b.newspaper && !b.cup) phone ||= 'text';                                                         // why else would they have brought one
    const need = NEEDS[name] || (phone ? 'phone' : null); if (need && !b[need] && !(need === 'briefcase' && this.items.some(i => LEFT.includes(i.name)))) { this.set([...this.list, need]); return; }
    let L = null, R = null; this.sit = sit; this.mode = 'none'; this.focus = null;
    // the right hand holds one thing at a time: whatever the clip is about, else the cup, else the paper
    const now = need && need !== 'briefcase' ? need : both ? null : b.cup ? 'cup' : b.newspaper ? 'newspaper' : null; this.reading = now === 'newspaper' && (name === 'read' || sit);
    for (const it of this.items) { it.shown = !RIGHT.includes(it.name) || it.name === now; it.goal = sit || (both && it.name === 'briefcase') ? 1 : 0; }
    if (b.suitcase) { b.suitcase.goal = walk ? 0 : 1; L = walk ? 'pull' : sit || both ? null : 'stand'; }
    if (b.briefcase) { this.bagHand = name === 'stand_bag' && human.sex === 'f' ? 1 : 0; L = sit || both || name === 'stand_bag' ? null : 'carry'; }
    if (b.tote) L = sit || both ? null : 'strap';
    if (now === 'cup' && name !== 'drink') R = 'cup'; if (now === 'newspaper' && name !== 'read') R = sit ? 'paper_r' : 'carry'; if (now === 'newspaper' && sit) L = 'paper_l'; if (now === 'phone') { this.mode = phone || (name === 'phone_ear' ? 'ear' : 'text'); if (phone) R = phone; }
    if (b.coat) { b.coat.shown = !sit && !(b.coat.right && now); if (b.coat.shown) { if (b.coat.right) R = 'drape'; else L = 'drape'; } }
    P.setHold(0, L, instant); P.setHold(1, R, instant); if (instant) for (const it of this.items) it.down = it.goal;
    if (this.geo) { const g = this.geo[sit ? 'floor' : 'worn']; if (this.part.geo !== g) { this.part.geo = g; human.refreshLod(); } }
  }

  // ---------------------------------------------------------------- per frame
  /** Called by the pose once the body is in place, before the matrices are written: hands reach for handles here. */
  solve(P) {
    const W = P.wq, T = P.wt, dt = this.dt, b = this.by; if (!this.items.length) return;
    for (const it of this.items) if (it.down !== it.goal) it.down = it.goal > it.down ? min(1, it.down + dt / .65) : max(0, it.down - dt / .65);
    if (b.suitcase) this.suitcase(P, b.suitcase, dt); if (b.tote) this.tote(P, b.tote, dt); if (b.briefcase) this.briefcase(P, b.briefcase, dt); if (b.coat) this.coat(P, b.coat, dt); if (b.backpack) this.backpack(P, b.backpack);
    if (b.cup) this.cup(P, b.cup); if (b.phone) this.phone(P, b.phone); if (b.newspaper) this.newspaper(P, b.newspaper);
  }
  after(P, bones, row) {
    bones.set(this.slots, row + BONES * 12); const it = this.by.phone, u = this.uniforms; if (!it) return; const on = it.shown && this.mode === 'text' ? 1.5 : 0; if (!on && !this.lightOn) return; this.lightOn = on;
    const o = it.slot * 12, S = this.slots, e = this.human.object.matrixWorld.elements, x = S[o + 3], y = S[o + 7], z = S[o + 11], nx = S[o + 2], ny = S[o + 6], nz = S[o + 10], s = 1 / this.human.scale;
    u.uScreen.value.set(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14], on); u.uScreenDir.value.set((e[0] * nx + e[4] * ny + e[8] * nz) * s, (e[1] * nx + e[5] * ny + e[9] * nz) * s, (e[2] * nx + e[6] * ny + e[10] * nz) * s);
  }
  uScreenOff() { this.uniforms.uScreen.value.w = 0; this.lightOn = 0; }
  hide(it) { this.slots.fill(0, it.slot * 12, it.slot * 12 + 12); }
  /** Centre of a closed fist, or any other point in a hand's frame. */
  fist(P, side, x = FIST[0], y = FIST[1], z = FIST[2]) { const h = side ? B.handR : B.handL; qrot(G, 0, P.wq, h * 4, x, y, z); G[0] += P.wt[h * 3]; G[1] += P.wt[h * 3 + 1]; G[2] += P.wt[h * 3 + 2]; return G; }
  /** Bring a fist to a point: the wrist goes where that takes it, the hand keeps its angle. */
  grab(P, side, x, y, z, w) { if (w <= 0) return; const h = side ? B.handR : B.handL; qrot(v0, 0, P.wq, h * 4, FIST[0], FIST[1], FIST[2]); P.reach(side, x - v0[0], y - v0[1], z - v0[2], w); }

  /** On two wheels behind a walker (a tractrix: the axle only ever rolls towards the hand), upright beside anybody else. */
  suitcase(P, it, dt) {
    const e = this.human.object.matrixWorld.elements, k = smooth(it.down), f = this.fist(P, 0), gx = f[0], gy = f[1], gz = f[2], L = hypot(HANDLE.y - WHEEL, HANDLE.z), h = clamp(gy - WHEEL, .3, L * .985), D = sqrt(L * L - h * h), s2 = 1 / (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]);
    let dx = 0, dz = 1; if (it.live) { const wx = it.x - e[12], wz = it.z - e[14], ax = (e[0] * wx + e[2] * wz) * s2, az = (e[8] * wx + e[10] * wz) * s2; dx = gx - ax; dz = gz - az; const l = hypot(dx, dz); if (l < .12 || l > 2.4) { dx = 0; dz = 1; } else { dx /= l; dz /= l; } if (dz < .25) { dx = dx < 0 ? -.968 : .968; dz = .25; } }
    const m = this.human.sex === 'm', px = this.sit ? .245 : m ? .34 : .32, pz = this.sit ? .47 : .117, yaw = mix(atan2(dx, dz), this.sit ? -PI / 2 : this.away, k), tilt = mix(atan2(D, h) + .0124, 0, k), ax = mix(gx - dx * D, px, k), az = mix(gz - dz * D, pz, k); it.x = e[0] * ax + e[8] * az + e[12]; it.z = e[2] * ax + e[10] * az + e[14]; it.live = true;
    turn(q0, yaw, tilt, 0); qrot(v0, 0, q0, 0, 0, WHEEL, 0); toMat(this.slots, it.slot * 12, q0, 0, ax - v0[0], WHEEL - v0[1], az - v0[2]);
    if (k > 0 && !this.sit) { qrot(v1, 0, q0, 0, 0, HANDLE.y - WHEEL, HANDLE.z); this.grab(P, 0, ax + v1[0], WHEEL + v1[1], az + v1[2], P.holdWeight(0, 'stand') * k); }
  }
  briefcase(P, it, dt) {
    const s = this.bagHand, h = (s ? B.handR : B.handL) * 4, f = this.fist(P, s), sg = s ? 1 : -1, k = smooth(it.down); qrot(v0, 0, P.wq, h, 0, 0, sg); const yaw = atan2(v0[0], v0[2]) + (s ? PI : 0), swing = it.swing.step(f[2], dt) * (s ? -1 : 1);
    const x = this.sit ? .285 : .30, z = this.sit ? .44 : .04; turn(q0, mix(clamp(yaw - (s ? PI : 0), -.6, .6) + (s ? PI : 0), this.away * .6, k), -swing * .8 * (1 - k), k * -.03); toMat(this.slots, it.slot * 12, q0, 0, mix(f[0], x, k), mix(f[1], .361, k), mix(f[2], z, k));
  }
  tote(P, it, dt) {
    const t = this.fit.tote, k = smooth(it.down); if (!t) return this.hide(it); const r = P.rig, c = B.clavL, W = P.wq; qmul(q0, 0, W, c * 4, r.iq, c * 4); qrot(v0, 0, q0, 0, t.s[0] - r.wt[c * 3], t.s[1] - r.wt[c * 3 + 1], t.s[2] - r.wt[c * 3 + 2]); const sx = v0[0] + P.wt[c * 3], sy = v0[1] + P.wt[c * 3 + 1], sz = v0[2] + P.wt[c * 3 + 2];
    qrot(v1, 0, W, B.spine2 * 4, 0, 1, 0); const yaw = atan2(v1[0], v1[2]) * .8, a = it.swing.step(sz, dt), b = max(-.02, it.side.step(sx, dt)); turn(q0, yaw, -a * .7, b * .6); qrot(v1, 0, q0, 0, t.d[0], t.d[1], t.d[2]); const o = it.slot * 12;
    if (k < 1) { toMat(this.slots, o, q0, 0, sx + v1[0], sy + v1[1], sz + v1[2]); qrot(v2, 0, q0, 0, t.g[0], t.g[1], t.g[2]); this.grab(P, 0, sx + v1[0] + v2[0], sy + v1[1] + v2[1], sz + v1[2] + v2[2], P.holdWeight(0, 'strap')); }
    if (k > 0) { turn(q0, .25 + this.away, 0, -.04); toMat(M, 0, q0, 0, .30, BAG_H + .002, .46); for (let i = 0; i < 12; i++) this.slots[o + i] = mix(k < 1 ? this.slots[o + i] : M[i], M[i], k); }
  }
  backpack(P, it) {
    const f = this.fit.backpack, o = it.slot * 12; if (!f) return this.hide(it); if (this.sit) { turn(q0, -PI / 2 + this.away, -.10, 0); toMat(this.slots, o, q0, 0, .235, .222, .47); return; }
    const r = P.rig, c = B.spine2; qmul(q0, 0, P.wq, c * 4, r.iq, c * 4); qrot(v0, 0, q0, 0, r.wt[c * 3], r.wt[c * 3 + 1], r.wt[c * 3 + 2]); toMat(M, 0, q0, 0, P.wt[c * 3] - v0[0], P.wt[c * 3 + 1] - v0[1], P.wt[c * 3 + 2] - v0[2]); F12.set(f.m); mmul(this.slots, o, M, 0, F12, 0);
  }
  /** Hangs from the forearm; the lower it is, the more it lags behind. Z points towards the body, whichever arm it is on.
   *  It was draped over a man's arm in the pipeline: on a shorter one it sits further back, so that the hand stays clear. */
  coat(P, it, dt) {
    if (!it.shown) { this.hide(it); this.slots.fill(0, it.slot * 12 + 12, it.slot * 12 + 24); return; }
    const r = it.right, E = (r ? B.foreR : B.foreL) * 3, H = (r ? B.handR : B.handL) * 3, T = P.wt; X[0] = T[H] - T[E]; X[1] = T[H + 1] - T[E + 1]; X[2] = T[H + 2] - T[E + 2]; norm(X); Y[0] = -X[0] * X[1]; Y[1] = 1 - X[1] * X[1]; Y[2] = -X[2] * X[1]; norm(Y); if (r) cross(Z, Y, X); else cross(Z, X, Y);
    const back = this.human.sex === 'f' ? .034 : .008, x = (T[H] + T[E]) / 2 - X[0] * back, y = (T[H + 1] + T[E + 1]) / 2 - X[1] * back, z = (T[H + 2] + T[E + 2]) / 2 - X[2] * back, o = it.slot * 12; columns(this.slots, o, X, Y, Z, x, y, z); const a = clamp(it.swing.step(x * Z[0] + z * Z[2], dt), -.2, .2), c = cos(a), s = -sin(a);
    for (let i = 0; i < 3; i++) { v0[i] = Y[i] * c + Z[i] * s; v1[i] = Z[i] * c - Y[i] * s; } columns(this.slots, o + 12, X, v0, v1, x, y, z);
  }
  cup(P, it) {
    if (!it.shown) return this.hide(it); const h = B.handR * 4, f = this.fist(P, 1, .086, .050, .004); qrot(Y, 0, P.wq, h, 0, 0, 1); const k = 1 - clamp((.96 - Y[1]) / .16, 0, 1); Y[0] *= 1 - k * .8; Y[2] *= 1 - k * .8; norm(Y);                // coffee is kept level unless somebody is drinking it
    qrot(X, 0, P.wq, h, 1, 0, 0); cross(Z, X, Y); norm(Z); cross(X, Y, Z); columns(this.slots, it.slot * 12, X, Y, Z, f[0], f[1], f[2]);
  }
  phone(P, it) {
    if (!it.shown || this.mode === 'none') return this.hide(it); const h = B.handR * 4, ear = this.mode === 'ear', f = this.fist(P, 1, ear ? .080 : .084, ear ? .042 : .036, ear ? .012 : .010); qrot(Z, 0, P.wq, h, 0, 1, 0); qrot(Y, 0, P.wq, h, ear ? .80 : .42, 0, ear ? .60 : .91);          // from the mouth to the ear, or away from the reader
    if (!ear) { const n = B.head * 3; v0[0] = P.wt[n] - f[0]; v0[1] = P.wt[n + 1] + .08 - f[1]; v0[2] = P.wt[n + 2] + .08 - f[2]; norm(v0); for (let i = 0; i < 3; i++) Z[i] = Z[i] * .5 + v0[i] * .5; norm(Z); }                      // people tilt the screen towards their eyes
    cross(X, Y, Z); norm(X); cross(Y, Z, X); columns(this.slots, it.slot * 12, X, Y, Z, f[0], f[1], f[2]); if (!ear) this.read(f[0], f[1], f[2]);
  }
  read(x, y, z) { this.at[0] = x; this.at[1] = y; this.at[2] = z; this.focus = this.at; }
  newspaper(P, it) {
    if (!it.shown) return this.hide(it); const o = it.slot * 12;
    if (this.reading) {                                         // stretched between both hands, facing their eyes; everybody else sees the front page
      const l = this.fist(P, 0, .080, .022, 0), lx = l[0], ly = l[1], lz = l[2], r = this.fist(P, 1, .080, .022, 0), n = B.head * 3; X[0] = lx - r[0]; X[1] = ly - r[1]; X[2] = lz - r[2]; norm(X); const cx = (lx + r[0]) / 2, cy = (ly + r[1]) / 2, cz = (lz + r[2]) / 2;
      Z[0] = cx - P.wt[n]; Z[1] = cy - P.wt[n + 1] - .08; Z[2] = cz - P.wt[n + 2] - .08; const d = Z[0] * X[0] + Z[1] * X[1] + Z[2] * X[2]; for (let i = 0; i < 3; i++) Z[i] -= X[i] * d; norm(Z); cross(Y, Z, X); columns(this.slots, o, X, Y, Z, cx + Y[0] * .085, cy + Y[1] * .085, cz + Y[2] * .085); this.read(cx + Y[0] * .1, cy + Y[1] * .1, cz + Y[2] * .1); return;
    }
    const f = this.fist(P, 1, .080, .024, 0); qrot(Y, 0, P.wq, B.handR * 4, 0, 0, 1); Y[1] = Y[1] * .4 - .10; norm(Y); X[0] = 0; X[1] = -1; X[2] = 0; const d = -Y[1]; for (let i = 0; i < 3; i++) X[i] -= Y[i] * d; norm(X); cross(Z, X, Y); columns(this.slots, o, X, Y, Z, f[0] + X[0] * .118, f[1] + X[1] * .118, f[2] + X[2] * .118);     // folded, held by its spine beside the thigh
  }
  dispose() { if (this.geo) for (const g of new Set([...this.geo.worn, ...this.geo.floor])) g.dispose(); this.geo = null; this.part = null; }
}
