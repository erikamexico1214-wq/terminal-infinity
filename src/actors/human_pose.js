// Skeletons, clips and the pose of one person, all in flat typed arrays: no Object3D per bone, no garbage per frame.
//
// Bone order (parents first): 22 body bones, 6 for the eyes and lids, 30 finger bones; then 6 free slots for things that
// are carried but do not follow a bone rigidly. Quaternions are x,y,z,w; matrices are 3x4, row by row.
export const BONES = 58, BODY = 22, SLOTS = 6, ROW = (BONES + SLOTS) * 12;
export const B = { pelvis: 0, spine: 1, spine1: 2, spine2: 3, neck: 4, head: 5, clavL: 6, armL: 7, foreL: 8, handL: 9, clavR: 10, armR: 11, foreR: 12, handR: 13, thighL: 14, calfL: 15, footL: 16, toeL: 17, thighR: 18, calfR: 19, footR: 20, toeR: 21, eyeL: 22, eyeR: 23, lidTL: 24, lidTR: 25, lidBL: 26, lidBR: 27, finL: 28, finR: 43 };
const { sin, cos, sqrt, atan2, abs, min, max, PI, floor } = Math;

// ---------------------------------------------------------------- quaternion helpers on arrays with offsets
export function qmul(o, i, a, j, b, k) {
  const ax = a[j], ay = a[j + 1], az = a[j + 2], aw = a[j + 3], bx = b[k], by = b[k + 1], bz = b[k + 2], bw = b[k + 3];
  o[i] = aw * bx + ax * bw + ay * bz - az * by; o[i + 1] = aw * by - ax * bz + ay * bw + az * bx; o[i + 2] = aw * bz + ax * by - ay * bx + az * bw; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** Normalised lerp a->b along the short way. */
export function qmix(o, i, a, j, b, k, t) {
  const d = a[j] * b[k] + a[j + 1] * b[k + 1] + a[j + 2] * b[k + 2] + a[j + 3] * b[k + 3], s = d < 0 ? -t : t, u = 1 - t;
  const x = a[j] * u + b[k] * s, y = a[j + 1] * u + b[k + 1] * s, z = a[j + 2] * u + b[k + 2] * s, w = a[j + 3] * u + b[k + 3] * s, l = 1 / sqrt(x * x + y * y + z * z + w * w);
  o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l;
}
/** o = q applied to vector v */
export function qrot(o, i, q, j, x, y, z) {
  const a = q[j], b = q[j + 1], c = q[j + 2], w = q[j + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  o[i] = x + w * tx + b * tz - c * ty; o[i + 1] = y + w * ty + c * tx - a * tz; o[i + 2] = z + w * tz + a * ty - b * tx;
}
/** 3x4 matrix from quaternion q (offset j) and translation; written at o[i..i+11]. */
export function toMat(o, i, q, j, tx, ty, tz) {
  const x = q[j], y = q[j + 1], z = q[j + 2], w = q[j + 3], x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  o[i] = 1 - yy - zz; o[i + 1] = xy - wz; o[i + 2] = xz + wy; o[i + 3] = tx; o[i + 4] = xy + wz; o[i + 5] = 1 - xx - zz; o[i + 6] = yz - wx; o[i + 7] = ty; o[i + 8] = xz - wy; o[i + 9] = yz + wx; o[i + 10] = 1 - xx - yy; o[i + 11] = tz;
}
/** o = a * b for 3x4 matrices */
export function mmul(o, i, a, j, b, k) {
  for (let r = 0; r < 3; r++) {
    const p = a[j + r * 4], q = a[j + r * 4 + 1], s = a[j + r * 4 + 2], t = a[j + r * 4 + 3];
    o[i + r * 4] = p * b[k] + q * b[k + 4] + s * b[k + 8]; o[i + r * 4 + 1] = p * b[k + 1] + q * b[k + 5] + s * b[k + 9]; o[i + r * 4 + 2] = p * b[k + 2] + q * b[k + 6] + s * b[k + 10]; o[i + r * 4 + 3] = p * b[k + 3] + q * b[k + 7] + s * b[k + 11] + t;
  }
}
const expmap = (o, i, x, y, z) => { const a = sqrt(x * x + y * y + z * z), s = a > 1e-6 ? sin(a / 2) / a : .5; o[i] = x * s; o[i + 1] = y * s; o[i + 2] = z * s; o[i + 3] = cos(a / 2); };
/** Shortest turn from direction a to direction b (any lengths). */
const arc = (o, ax, ay, az, bx, by, bz) => { const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, w = ax * bx + ay * by + az * bz + sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz)), l = 1 / (sqrt(x * x + y * y + z * z + w * w) || 1); o[0] = x * l; o[1] = y * l; o[2] = z * l; o[3] = w * l; };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const wrapPi = a => a - 2 * PI * floor((a + PI) / (2 * PI));

// ---------------------------------------------------------------- shared data
/** One skeleton per sex. */
export class Rig {
  constructor(meta, rest) {
    this.parent = Int8Array.from(meta.parent); this.q = new Float32Array(BONES * 4); this.t = new Float32Array(BONES * 3); this.wq = new Float32Array(BONES * 4); this.wt = new Float32Array(BONES * 3); this.iq = new Float32Array(BONES * 4);
    for (let b = 0; b < BONES; b++) { for (let k = 0; k < 4; k++) this.q[b * 4 + k] = rest[b * 7 + k]; for (let k = 0; k < 3; k++) this.t[b * 3 + k] = rest[b * 7 + 4 + k]; }
    const v = new Float32Array(3);
    for (let b = 0; b < BONES; b++) {
      const p = this.parent[b]; if (p < 0) { this.wq.set(this.q.subarray(0, 4)); this.wt.set(this.t.subarray(0, 3)); } else { qmul(this.wq, b * 4, this.wq, p * 4, this.q, b * 4); qrot(v, 0, this.wq, p * 4, this.t[b * 3], this.t[b * 3 + 1], this.t[b * 3 + 2]); for (let k = 0; k < 3; k++) this.wt[b * 3 + k] = this.wt[p * 3 + k] + v[k]; }
      for (let k = 0; k < 4; k++) this.iq[b * 4 + k] = this.wq[b * 4 + k] * (k < 3 ? -1 : 1);
    }
    const len = b => Math.hypot(this.t[b * 3], this.t[b * 3 + 1], this.t[b * 3 + 2]); this.upper = len(B.foreL); this.lower = len(B.handL); this.thigh = len(B.calfL); this.calf = len(B.footL);
  }
}
/** Clip for one sex: body quaternions per frame, pelvis and spine offsets, one finger pose. */
class Clip {
  constructor(name, kind, info, a, base, fingers, rig, meta) {
    const n = info.frames; Object.assign(this, { name, kind, frames: n, fps: info.fps, dur: info.dur, stride: info.stride || 0, plant: info.plant ? [info.plant.L, info.plant.R] : null }); this.q = new Float32Array(n * BODY * 4); this.t = new Float32Array(n * 6); this.mean = base.slice(0, BODY * 4); this.f = new Float32Array(30 * 4);
    const d = new Float32Array(4), w = BODY * 3 + 6;
    for (let f = 0; f < n; f++) {
      for (let b = 0; b < BODY; b++) { const k = f * w + b * 3; expmap(d, 0, a[k] * meta.rq, a[k + 1] * meta.rq, a[k + 2] * meta.rq); qmul(this.q, (f * BODY + b) * 4, this.mean, b * 4, d, 0); }
      for (let k = 0; k < 6; k++) this.t[f * 6 + k] = base[BODY * 4 + k] + a[f * w + BODY * 3 + k] * meta.tq;
    }
    for (let k = 0; k < 30; k++) { expmap(d, 0, fingers[k * 3] * .005, fingers[k * 3 + 1] * .005, fingers[k * 3 + 2] * .005); qmul(this.f, k * 4, rig.q, (B.finL + k) * 4, d, 0); }
  }
  /** Pose at time s (seconds, any value). Writes 22 quaternions and 6 offsets. */
  sample(s, Q, T) {
    let x = s * this.fps; const n = this.frames; x -= n * floor(x / n); let i = floor(x); if (i >= n) i = n - 1; const u = x - i, j = i + 1 < n ? i + 1 : 0, q = this.q, t = this.t, a = i * BODY * 4, b = j * BODY * 4;
    for (let k = 0; k < BODY * 4; k += 4) qmix(Q, k, q, a + k, q, b + k, u);
    for (let k = 0; k < 6; k++) T[k] = t[i * 6 + k] * (1 - u) + t[j * 6 + k] * u;
  }
}
/** clips.tpk -> { rigs, clips: {name: {kind, m, f}}, holds: {name: {keep, m, f}} } */
export function decodeClips({ meta, arrays }) {
  const rigs = { m: new Rig(meta, arrays.rest_m.data), f: new Rig(meta, arrays.rest_f.data) }, clips = {}, holds = {};
  for (const [name, c] of Object.entries(meta.clips)) { clips[name] = { kind: c.kind }; for (const s of ['m', 'f']) { const k = `${name}_${s}`; clips[name][s] = new Clip(name, c.kind, c[s], arrays[k].data, arrays[k + '_0'].data, arrays[k + '_f'].data, rigs[s], meta); } }
  // holds are stored for the left arm; the mirrored copy serves the right one (biped limbs mirror by flipping local z)
  for (const [name, h] of Object.entries(meta.holds)) { holds[name] = { keep: h.keep }; for (const s of ['m', 'f']) { const src = arrays[`hold_${name}_${s}`].data, L = new Float32Array(19 * 4), R = new Float32Array(19 * 4); for (let k = 0; k < 19; k++) { const x = src[k * 4], y = src[k * 4 + 1], z = src[k * 4 + 2], w = src[k * 4 + 3], l = 1 / sqrt(x * x + y * y + z * z + w * w); L.set([x * l, y * l, z * l, w * l], k * 4); R.set([-x * l, -y * l, z * l, w * l], k * 4); } holds[name][s] = [L, R]; } }
  return { rigs, clips, holds, meta };
}

// ---------------------------------------------------------------- one person
const Q1 = new Float32Array(BODY * 4), Q2 = new Float32Array(BODY * 4), T1 = new Float32Array(6), T2 = new Float32Array(6), F1 = new Float32Array(30 * 4), v3 = new Float32Array(3), q4 = new Float32Array(4), q5 = new Float32Array(4), q6 = new Float32Array(4), m12 = new Float32Array(12), IDQ = new Float32Array([0, 0, 0, 1]);
const smooth = t => t * t * (3 - 2 * t);
const yawPitch = (o, i, yaw, pitch) => { const a = yaw / 2, b = -pitch / 2, sy = sin(a), cy = cos(a), sx = sin(b), cx = cos(b); o[i] = cy * sx; o[i + 1] = sy * cx; o[i + 2] = -sy * sx; o[i + 3] = cy * cx; };   // turn left by yaw, then look up by pitch

/** Damped spring towards a goal; `t` is roughly the time it takes to arrive, `v` the state's velocity slot, `lim` the top speed. */
function spring(s, k, goal, t, lim, dt) {
  const w = 2 / t, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x), d = clamp(s[k] - goal, -lim * t, lim * t), g = s[k] - d, tmp = (s[k + 1] + w * d) * dt; s[k + 1] = (s[k + 1] - w * tmp) * e; s[k] = g + (d + tmp) * e;
}

export class Pose {
  constructor(data, sex, random) {
    this.data = data; this.sex = sex; this.rig = data.rigs[sex]; this.random = random; this.seat = data.meta.seat; this.ground = 0; this.lids = { top: .3, bottom: -.3 };                       // ground: thickness of their soles compared with the reference
    this.q = new Float32Array(BODY * 4); this.t = new Float32Array(6); this.f = new Float32Array(30 * 4);             // current local pose
    this.wq = new Float32Array(BODY * 4); this.wt = new Float32Array(BODY * 3);                                          // current world pose (model space)
    this.finger = new Float32Array(30 * 12); this.fingerDirty = true;                                                     // finger chains relative to the hand, rest space to rest space
    this.clip = null; this.time = 0; this.speed = 1; this.old = null; this.oldTime = 0; this.oldSpeed = 1; this.fade = 1; this.fadeDur = .3; this.snapQ = new Float32Array(BODY * 4); this.snapT = new Float32Array(6); this.snapF = new Float32Array(30 * 4);
    this.hold = [{ now: null, w: 0, on: false }, { now: null, w: 0, on: false }];
    // gaze: [value, velocity] pairs
    this.torso = new Float32Array(2); this.yaw = new Float32Array(2); this.pitch = new Float32Array(2); this.eyes = new Float32Array(2); this.look = null; this.lookW = 0; this.since = 0; this.side = 1; this.settled = 0; this.snap = false;                                    // snap: arrive at once, for the first frame
    this.blinkIn = 1 + 4 * random(); this.blink = 0; this.dartIn = 0; this.dart = new Float32Array(2); this.lid = 0;
    this.events = 0;                                                                                                      // bit 0/1: left/right foot landed during the last step
  }
  play(clip, { fade = .35, time = null, speed = 1 } = {}) {
    if (this.clip === clip) { this.speed = speed; if (time !== null) this.time = time; return; }
    if (this.clip && fade > 0) {
      // a clip that is still fading in cannot be the start of another fade, so its current look is frozen and used instead
      if (this.fade < 1) { this.snapQ.set(this.q); this.snapT.set(this.t); this.snapF.set(this.f); this.old = 'snap'; } else { this.old = this.clip; this.oldTime = this.time; this.oldSpeed = this.speed; }
      this.fade = 0; this.fadeDur = fade;
    } else { this.old = null; this.fade = 1; }
    const sync = this.clip?.kind === 'walk' && clip.kind === 'walk' && time === null;                                    // keep in step when the pace changes
    this.time = time !== null ? time : sync ? this.time / this.clip.dur * clip.dur + this.shift(this.clip, clip) * clip.dur : 0; this.clip = clip; this.speed = speed; this.fingerDirty = true;
  }
  shift(a, b) { return b.plant[0] - a.plant[0]; }
  setHold(side, name, instant = false) { const h = this.hold[side], n = name ? this.data.holds[name] : null; if (n) { if (h.now !== n) { h.now = n; if (h.w > .5 && !instant) h.w = .5; } h.on = true; } else h.on = false; if (instant) h.w = h.on ? 1 : 0; this.fingerDirty = true; }

  /** 0..1: how far an arm has taken up the named carrying pose. */
  holdWeight(side, name) { const h = this.hold[side]; return h.now === this.data.holds[name] ? smooth(h.w) : 0; }
  /** Bend an arm (0 left, 1 right) so that its wrist arrives at a point in model space. The elbow stays in its plane, the hand keeps its angle. */
  reach(side, x, y, z, w) { this.bend(side ? B.armR : B.armL, this.rig.upper, this.rig.lower, x, y, z, w); }
  /** Two-bone IK for the limb that starts at bone a and whose next two bones are its joints. */
  bend(a, l1, l2, x, y, z, w) {
    const W = this.wq, P = this.wt, A = a * 3, E = A + 3, H = A + 6; let dx = P[H] + (x - P[H]) * w - P[A], dy = P[H + 1] + (y - P[H + 1]) * w - P[A + 1], dz = P[H + 2] + (z - P[H + 2]) * w - P[A + 2];
    const r = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, c = clamp(r, abs(l1 - l2) + .01, (l1 + l2) * .998), k = (l1 * l1 - l2 * l2 + c * c) / (2 * c), h = sqrt(max(l1 * l1 - k * k, 0)); dx /= r; dy /= r; dz /= r;
    const ux = P[E] - P[A], uy = P[E + 1] - P[A + 1], uz = P[E + 2] - P[A + 2], fx = P[H] - P[E], fy = P[H + 1] - P[E + 1], fz = P[H + 2] - P[E + 2]; let s = ux * dx + uy * dy + uz * dz, px = ux - dx * s, py = uy - dy * s, pz = uz - dz * s; s = 1 / (sqrt(px * px + py * py + pz * pz) || 1e-6); px *= s * h; py *= s * h; pz *= s * h;
    const ex = dx * k + px, ey = dy * k + py, ez = dz * k + pz; arc(q4, ux, uy, uz, ex, ey, ez); qmul(W, a * 4, q4, 0, W, a * 4); qrot(v3, 0, q4, 0, fx, fy, fz); arc(q5, v3[0], v3[1], v3[2], dx * c - ex, dy * c - ey, dz * c - ez); qmul(q4, 0, q5, 0, q4, 0); qmul(W, a * 4 + 4, q4, 0, W, a * 4 + 4);
    P[E] = P[A] + ex; P[E + 1] = P[A + 1] + ey; P[E + 2] = P[A + 2] + ez; P[H] = P[A] + dx * c; P[H + 1] = P[A + 1] + dy * c; P[H + 2] = P[A + 2] + dz * c;
  }
  /** Seats differ in height: raise or lower a sitting body, the feet stay on the floor. */
  lift() {
    const f = smooth(this.fade), w = (this.clip.kind === 'sit' ? this.fade < 1 && this.old ? f : 1 : 0) + (this.fade < 1 && this.old && this.old !== 'snap' && this.old.kind === 'sit' ? 1 - f : 0), d = (this.seat - this.data.meta.seat) * w; if (abs(d) < 1e-4) return; const P = this.wt, r = this.rig;
    for (let b = 0; b < BODY; b++) P[b * 3 + 1] += d; for (let a = B.thighL; a <= B.thighR; a += 4) { const F = (a + 2) * 3; P[F + 4] -= d; this.bend(a, r.thigh, r.calf, P[F], P[F + 1] - d, P[F + 2], 1); }
  }

  advance(dt) {
    const c = this.clip, a = this.time / c.dur; this.time += dt * this.speed; this.events = 0;
    if (c.plant && dt > 0) { const b = this.time / c.dur; for (let k = 0; k < 2; k++) if (floor(a - c.plant[k]) !== floor(b - c.plant[k])) this.events |= 1 << k; }
    if (this.time > 1e4) this.time -= floor(this.time / c.dur) * c.dur;
    if (this.fade < 1) { this.fade = min(1, this.fade + dt / this.fadeDur); if (this.old !== 'snap') this.oldTime += dt * this.oldSpeed; this.fingerDirty = true; if (this.fade >= 1) this.old = null; }
    for (const h of this.hold) { const g = h.on ? 1 : 0; if (h.w !== g) { h.w = g > h.w ? min(1, h.w + dt / .45) : max(0, h.w - dt / .45); this.fingerDirty = true; if (h.w === 0) h.now = null; } }
  }

  /** Local pose from clips, cross-fade and carried things. */
  sample() {
    const Q = this.q, T = this.t, c = this.clip; c.sample(this.time, Q, T);
    if (this.fade < 1 && this.old) {
      const w = smooth(this.fade), snap = this.old === 'snap', a = snap ? this.snapQ : Q1, b = snap ? this.snapT : T1; if (!snap) this.old.sample(this.oldTime, Q1, T1);
      for (let k = 0; k < BODY * 4; k += 4) qmix(Q, k, a, k, Q, k, w); for (let k = 0; k < 6; k++) T[k] = b[k] * (1 - w) + T[k] * w;
    }
    for (let s = 0; s < 2; s++) {
      const h = this.hold[s]; if (h.w <= 0 || !h.now) continue; const pose = h.now[this.sex][s], w = smooth(h.w), b0 = s ? B.clavR : B.clavL, m = c.mean;
      for (let k = 0; k < 4; k++) {                                       // hold * (a little of the clip's own movement about its average)
        const i = (b0 + k) * 4; q4[0] = -m[i]; q4[1] = -m[i + 1]; q4[2] = -m[i + 2]; q4[3] = m[i + 3]; qmul(q5, 0, q4, 0, Q, i); qmix(q5, 0, IDQ, 0, q5, 0, k === 0 ? .6 : h.now.keep); qmul(q6, 0, pose, k * 4, q5, 0); qmix(Q, i, Q, i, q6, 0, w);
      }
    }
    if (this.fingerDirty) this.fingers();
  }
  fingers() {
    const F = this.f, r = this.rig, w = smooth(this.fade), snap = this.old === 'snap'; this.fingerDirty = false; F.set(this.clip.f);
    if (this.fade < 1 && this.old) { const a = snap ? this.snapF : this.old.f; for (let k = 0; k < 120; k += 4) qmix(F, k, a, k, F, k, w); }
    for (let s = 0; s < 2; s++) { const h = this.hold[s]; if (h.w > 0 && h.now) { const p = h.now[this.sex][s], u = smooth(h.w); for (let k = 0; k < 15; k++) qmix(F, (s * 15 + k) * 4, F, (s * 15 + k) * 4, p, (4 + k) * 4, u); } }
    // chain along each finger in rest space: M = T(joint) R T(-joint), nested
    for (let k = 0; k < 30; k++) {
      const b = B.finL + k, p = r.parent[b], root = p < BODY, wq = r.wq, wt = r.wt; qmul(q4, 0, wq, p * 4, F, k * 4); qmul(q5, 0, q4, 0, r.iq, b * 4); qrot(v3, 0, q5, 0, wt[b * 3], wt[b * 3 + 1], wt[b * 3 + 2]);
      toMat(m12, 0, q5, 0, wt[b * 3] - v3[0], wt[b * 3 + 1] - v3[1], wt[b * 3 + 2] - v3[2]); if (root) this.finger.set(m12, k * 12); else mmul(this.finger, k * 12, this.finger, (p - B.finL) * 12, m12, 0);
    }
  }

  /** Where to look, in model space (metres), or null. The eyes go first, the head follows, the shoulders come last. */
  gaze(dt, target, cfg) {
    const s = cfg.speed, r = this.random, on = target !== null && !cfg.reading; if ((target !== null) !== (this.look !== null)) { this.since = 0; if (target && this.lookW <= 0) { this.yaw[0] = this.animYaw || 0; this.pitch[0] = this.animPitch || 0; this.yaw[1] = this.pitch[1] = 0; } } this.look = target; this.since += dt;
    // blinking: rare while they watch something
    this.blinkIn -= dt; if (this.blinkIn <= 0) { this.blink = 1e-4; this.blinkIn = on ? 11 + 16 * r() : 2.4 + 4.5 * r() * r() * 1.6; }
    if (this.blink > 0) { this.blink += dt / .24; if (this.blink >= 1) this.blink = 0; }
    this.dartIn -= dt; if (this.dartIn <= 0) { this.dartIn = on ? 1.6 + 3 * r() : .5 + 2.2 * r(); const k = on ? .012 : cfg.reading ? .04 : .085; this.dart[0] = (r() - .5) * 2 * k; this.dart[1] = (r() - .62) * (cfg.reading ? .5 : 1.2) * k; }
    this.cfg = cfg; this.dt = dt;
  }

  /** World pose from the local one, with the gaze layered on top; then every skinning matrix into out[o..]. */
  write(out, o) {
    const r = this.rig, Q = this.q, T = this.t, W = this.wq, P = this.wt, dt = this.dt || 0, cfg = this.cfg || { head: 0, eyes: 0, torso: 0, speed: 1 }; this.dt = 0;
    const look = this.look;
    // ---- pelvis and spine, turned a little towards what is being watched
    let turn = 0;
    if (look) { const hx = P[B.head * 3] || 0, hz = P[B.head * 3 + 2] || 0, a = atan2(look[0] - hx, look[2] - hz); if (abs(a) > 2.62) turn = this.side * abs(a); else { turn = a; this.side = a < 0 ? -1 : 1; } }
    const eager = clamp((this.since - .42 / cfg.speed) * 2.5, 0, 1), goalT = look ? clamp(turn - clamp(turn, -.30, .30), -1.1, 1.1) * .42 * cfg.torso * eager : 0; if (dt > 0) spring(this.torso, 0, goalT, .95 / cfg.speed, 1.0 * cfg.speed, dt);
    const tw = this.torso[0]; W[0] = Q[0]; W[1] = Q[1]; W[2] = Q[2]; W[3] = Q[3]; P[0] = T[0]; P[1] = T[1] + this.ground; P[2] = T[2];
    for (let b = 1; b < BODY; b++) {
      const p = r.parent[b], i = b * 4; if (b === B.neck) continue; if (b === B.head) { this.head(look, turn, cfg, dt); continue; }
      const tx = b === 1 ? T[3] : r.t[b * 3], ty = b === 1 ? T[4] : r.t[b * 3 + 1], tz = b === 1 ? T[5] : r.t[b * 3 + 2]; qmul(W, i, W, p * 4, Q, i); qrot(v3, 0, W, p * 4, tx, ty, tz); P[b * 3] = P[p * 3] + v3[0]; P[b * 3 + 1] = P[p * 3 + 1] + v3[1]; P[b * 3 + 2] = P[p * 3 + 2] + v3[2];
      if (b < 4 && abs(tw) > 1e-4) { const a = tw * (b === 1 ? .26 : .37) / 2; q4[0] = q4[2] = 0; q4[1] = sin(a); q4[3] = cos(a); qmul(W, i, q4, 0, W, i); }
    }
    this.lift(); this.ik?.(this);                                                                                                     // hands on handles: see human_gear.js
    // ---- skinning matrices
    for (let b = 0; b < BODY; b++) { qmul(q4, 0, W, b * 4, r.iq, b * 4); qrot(v3, 0, q4, 0, r.wt[b * 3], r.wt[b * 3 + 1], r.wt[b * 3 + 2]); toMat(out, o + b * 12, q4, 0, P[b * 3] - v3[0], P[b * 3 + 1] - v3[1], P[b * 3 + 2] - v3[2]); }
    for (let k = 0; k < 30; k++) mmul(out, o + (B.finL + k) * 12, out, o + (k < 15 ? B.handL : B.handR) * 12, this.finger, k * 12);
    this.face(out, o, look, cfg, dt); this.snap = false;
  }

  /** Neck and head: the turn is shared between them, added to whatever the clip does. */
  head(look, turn, cfg, dt) {
    const r = this.rig, Q = this.q, W = this.wq, P = this.wt, n = B.neck * 4, h = B.head * 4, s2 = B.spine2 * 4; qmul(W, n, W, s2, Q, n); qrot(v3, 0, W, s2, r.t[B.neck * 3], r.t[B.neck * 3 + 1], r.t[B.neck * 3 + 2]); for (let k = 0; k < 3; k++) P[B.neck * 3 + k] = P[B.spine2 * 3 + k] + v3[k];
    qmul(W, h, W, n, Q, h); qmul(q5, 0, W, h, r.iq, h); qrot(v3, 0, q5, 0, 0, 0, 1); const chest = this.torso[0]; let aYaw = atan2(v3[0], v3[2]), aPitch = atan2(v3[1], sqrt(v3[0] * v3[0] + v3[2] * v3[2])); this.animYaw = aYaw; this.animPitch = aPitch;
    const goal = look && (this.snap || this.since > .13 / cfg.speed) ? cfg.head : 0, rate = dt * 3.2 * cfg.speed; if (this.snap) this.lookW = goal; else if (dt > 0) this.lookW = goal > this.lookW ? min(goal, this.lookW + rate) : max(goal, this.lookW - rate * .7);
    if (this.lookW > 0) {
      const ex = P[B.neck * 3], ey = P[B.neck * 3 + 1] + .17, ez = P[B.neck * 3 + 2]; let gy = aYaw, gp = aPitch;
      if (look) { gy = chest + clamp(turn - chest, -1.31, 1.31); gp = clamp(atan2(look[1] - ey, Math.hypot(look[0] - ex, look[2] - ez)), -.62, .5); gy = aYaw + wrapPi(gy - aYaw) * cfg.head; gp = aPitch + (gp - aPitch) * cfg.head; }
      if (this.snap) { this.yaw[0] = gy; this.pitch[0] = gp; this.yaw[1] = this.pitch[1] = 0; } else if (dt > 0) { spring(this.yaw, 0, gy, .62 / cfg.speed, 1.9 * cfg.speed, dt); spring(this.pitch, 0, gp, .55 / cfg.speed, 1.3 * cfg.speed, dt); }
      if (!look && this.lookW < .02) { this.lookW = 0; } const k = look ? 1 : smooth(clamp(this.lookW / Math.max(cfg.head, .01), 0, 1)), y = aYaw + (this.yaw[0] - aYaw) * k, p = aPitch + (this.pitch[0] - aPitch) * k;
      // D(f) = aim(anim + f * change) * aim(anim)^-1, applied in model space: roll and tremor of the clip survive
      yawPitch(q6, 0, aYaw, aPitch); q6[0] = -q6[0]; q6[1] = -q6[1]; q6[2] = -q6[2]; yawPitch(q4, 0, aYaw + (y - aYaw) * .42, aPitch + (p - aPitch) * .38); qmul(q4, 0, q4, 0, q6, 0); const hq = q5; qmul(hq, 0, W, n, Q, h); qmul(W, n, q4, 0, W, n); yawPitch(q4, 0, y, p); qmul(q4, 0, q4, 0, q6, 0); qmul(W, h, q4, 0, hq, 0);
    } else { this.yaw[0] = aYaw; this.pitch[0] = aPitch; this.yaw[1] = this.pitch[1] = 0; }
    qrot(v3, 0, W, n, r.t[B.head * 3], r.t[B.head * 3 + 1], r.t[B.head * 3 + 2]); for (let k = 0; k < 3; k++) P[B.head * 3 + k] = P[B.neck * 3 + k] + v3[k];
  }

  /** Eyeballs turn about their centres (at most 30 degrees sideways); lids follow them and blink. */
  face(out, o, look, cfg, dt) {
    const r = this.rig, H = o + B.head * 12, h = B.head * 4; qmul(q5, 0, this.wq, h, r.iq, h);                              // rest -> current turn of the head
    let gy = this.dart[0], gp = this.dart[1], far = 0;
    if (look && cfg.eyes > 0) {
      const eL = B.eyeL * 3, x = 0, y = r.wt[eL + 1], z = r.wt[eL + 2], cx = out[H] * x + out[H + 1] * y + out[H + 2] * z + out[H + 3], cy = out[H + 4] * x + out[H + 5] * y + out[H + 6] * z + out[H + 7], cz = out[H + 8] * x + out[H + 9] * y + out[H + 10] * z + out[H + 11];
      q4[0] = -q5[0]; q4[1] = -q5[1]; q4[2] = -q5[2]; q4[3] = q5[3]; qrot(v3, 0, q4, 0, look[0] - cx, look[1] - cy, look[2] - cz); const a = atan2(v3[0], v3[2]), b = atan2(v3[1], sqrt(v3[0] * v3[0] + v3[2] * v3[2])); far = abs(a); gy += clamp(abs(a) > 2.7 ? this.side * PI : a, -.52, .52) * cfg.eyes; gp += clamp(b, -.38, .3) * cfg.eyes;
      this.near = Math.hypot(v3[0], v3[2]);
    }
    this.settled = look ? clamp(1 - (far - .06) * 3, 0, 1) : 0; const k = this.snap ? 1 : 1 - Math.exp(-dt * 26); this.eyes[0] += (gy - this.eyes[0]) * k; this.eyes[1] += (gp - this.eyes[1]) * k;
    const b = this.blink, shut = b <= 0 ? 0 : b < .34 ? smooth(b / .34) : b < .46 ? 1 : 1 - smooth((b - .46) / .54); this.lid = shut; const verge = look && this.near ? clamp(.032 / max(this.near, .25), 0, .12) * cfg.eyes : .008;
    for (let e = 0; e < 2; e++) {
      const i = (B.eyeL + e) * 3, x = r.wt[i], y = r.wt[i + 1], z = r.wt[i + 2], px = out[H] * x + out[H + 1] * y + out[H + 2] * z + out[H + 3], py = out[H + 4] * x + out[H + 5] * y + out[H + 6] * z + out[H + 7], pz = out[H + 8] * x + out[H + 9] * y + out[H + 10] * z + out[H + 11];
      // a closed lid is thicker than an eyeball: it swells a little so that the half-weighted skin above it stays outside
      const gap = this.lids.top - this.lids.bottom, p = this.eyes[1] * .6 * (1 - shut); this.ball(out, o, B.eyeL + e, this.eyes[0] + (e ? verge : -verge), this.eyes[1] - shut * .06, 0, x, y, z, px, py, pz); this.ball(out, o, B.lidTL + e, 0, p - shut * (gap * .84 + .03), shut * .055, x, y, z, px, py, pz); this.ball(out, o, B.lidBL + e, 0, p * .5 + shut * gap * .18, shut * .03, x, y, z, px, py, pz);
    }
  }
  /** Turn an eye or a lid about the centre of the eyeball: x,y,z at rest, px,py,pz now. q5 still holds the turn of the head. */
  ball(out, o, bone, yaw, pitch, grow, x, y, z, px, py, pz) {
    yawPitch(q4, 0, yaw, pitch); qmul(q4, 0, q5, 0, q4, 0); const k = o + bone * 12; toMat(out, k, q4, 0, 0, 0, 0); if (grow) for (let c = 0; c < 11; c++) out[k + c] *= 1 + grow;
    out[k + 3] = px - out[k] * x - out[k + 1] * y - out[k + 2] * z; out[k + 7] = py - out[k + 4] * x - out[k + 5] * y - out[k + 6] * z; out[k + 11] = pz - out[k + 8] * x - out[k + 9] * y - out[k + 10] * z;
  }
}
