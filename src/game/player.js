// The body behind the camera: weight, breath and footfalls. Movement is driven by the ground it covers, so the head bobs,
// the shoes land and the speed changes all from the same phase.
import * as THREE from 'three';

export const EYE = 1.62, EYE_CROUCH = .94, RADIUS = .28;
const WALK = 2.55, SPRINT = 5.1, CROUCH = 1.25, TIRED = 1.95;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class Player {
  constructor(camera, world) {
    this.cam = camera; this.world = world; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.eye = EYE; this.crouching = false; this.stamina = 1; this.winded = false; this.rest = 0; this.phase = 0; this.foot = 0; this.speed = 0; this.sprinting = false; this.distance = 0; this.bob = 1; this.baseFov = 68; this.fov = 68; this.frozen = false;
    this.off = new THREE.Vector3(); this.roll = 0; this.nod = 0; this.nodV = 0; this.breath = 0; this.sway = 0; this.time = 0; this.look = { x: 0, y: 0 }; this.lookLag = { x: 0, y: 0 }; this.onStep = null; this.forward = new THREE.Vector3(0, 0, -1); this.right = new THREE.Vector3(1, 0, 0); this.shake = 0; this.pull = null; this.ride = { x: 0, z: 0 }; this._e = new THREE.Euler(0, 0, 0, 'YXZ');
  }
  place(x, z, yaw, pitch = 0) { this.pos.set(x, 0, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = pitch; this.eye = EYE; this.crouching = false; this.speed = 0; this.phase = 0; this.ride.x = this.ride.z = 0; }
  reset() { this.stamina = 1; this.winded = false; this.distance = 0; this.frozen = false; this.pull = null; this.shake = 0; this.rest = 0; }

  update(dt, input) {
    this.time += dt; const w = this.world, l = input.takeLook(this.look); if (!this.frozen) { this.yaw -= l.x; this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - l.y)); }
    // ---- intent
    const mx = this.frozen ? 0 : input.move.x, my = this.frozen ? 0 : input.move.y, m = Math.hypot(mx, my), headroom = w.clearance(this.pos.x, this.pos.z, 0) >= RADIUS * .8;
    this.crouching = !this.frozen && (input.crouch || (this.crouching && !headroom)); this.sprinting = input.sprint && m > .5 && my > .2 && !this.crouching && !this.winded && this.stamina > 0;
    const top = this.crouching ? CROUCH : this.sprinting ? SPRINT : this.winded ? TIRED : WALK, back = my < 0 ? .72 : 1, sx = Math.sin(this.yaw), cx = Math.cos(this.yaw); this.forward.set(-sx, 0, -cx); this.right.set(cx, 0, -sx);
    const vx = (this.forward.x * my + this.right.x * mx) * top * back, vz = (this.forward.z * my + this.right.z * mx) * top * back;
    const k = m > .01 ? (this.sprinting ? 5.5 : 9) : 11; this.vel.x = damp(this.vel.x, vx, k, dt); this.vel.z = damp(this.vel.z, vz, k, dt);
    // ---- a floor that moves carries the body but not the feet: no steps, no bob, only a small lurch when it catches hold
    const r = this.ride, rx = r.x, rz = r.z; r.x = damp(rx, this.pull?.x || 0, 7, dt); r.z = damp(rz, this.pull?.z || 0, 7, dt); this.nodV += ((r.x - rx) * this.forward.x + (r.z - rz) * this.forward.z) * .55 * this.bob;
    // ---- walk, sliding along whatever is in the way
    const x0 = this.pos.x, z0 = this.pos.z, ax = this.vel.x + r.x, az = this.vel.z + r.z, n = Math.max(1, Math.ceil(Math.hypot(ax, az) * dt / .1)); for (let i = 0; i < n; i++) this.step(ax * dt / n, az * dt / n);
    const ox = this.pos.x - x0 - r.x * dt, oz = this.pos.z - z0 - r.z * dt, want = Math.hypot(this.vel.x, this.vel.z), moved = Math.min(Math.hypot(ox, oz), want * dt * 1.02); if (dt > 0) { const v = moved / dt; this.speed = damp(this.speed, v, 14, dt); if (v < want * .6) { this.vel.x = ox / dt; this.vel.z = oz / dt; } } this.distance += moved;
    // ---- fatigue
    if (this.sprinting && this.speed > 3) { this.stamina = Math.max(0, this.stamina - dt / 8.5); this.rest = .9; if (this.stamina === 0) this.winded = true; } else { this.rest -= dt; if (this.rest <= 0) this.stamina = Math.min(1, this.stamina + dt / (this.speed > .5 ? 9 : 5.5)); if (this.winded && this.stamina > .38) this.winded = false; }
    const tired = 1 - this.stamina; this.breath += dt * (1.35 + 3.0 * tired);
    // ---- footfalls: one phase unit = one step
    const stepLen = this.crouching ? .62 : .60 + .175 * this.speed; if (moved > 0 && this.speed > .15) { this.phase += moved / stepLen; const f = Math.floor(this.phase + .5); if (f !== this.foot) { this.foot = f; this.nodV -= .10 * Math.min(this.speed / 3, 1.7) * this.bob; this.onStep?.({ foot: f & 1, speed: this.speed, crouch: this.crouching }); } }
    // ---- camera
    const b = this.bob, s = Math.min(this.speed / WALK, 2), amp = s * (this.crouching ? .6 : 1), a = this.phase * Math.PI, vb = (Math.abs(Math.cos(a)) - .64) * .030 * amp * b, lb = Math.sin(a) * .017 * amp * b;
    this.eye = damp(this.eye, this.crouching ? EYE_CROUCH : EYE, 9, dt); this.nodV += (-this.nod * 160 - this.nodV * 18) * dt; this.nod += this.nodV * dt; this.lookLag.x = damp(this.lookLag.x, l.x / Math.max(dt, .004), 8, dt);
    const br = Math.sin(this.breath) * (.0022 + .0075 * tired * tired) * (b * .7 + .3), idle = Math.sin(this.time * .43) * .0016 + Math.sin(this.time * .91 + 1.3) * .0009, sh = this.shake;
    this.roll = damp(this.roll, -mx * .010 * s * b - this.lookLag.x * .0022 * b + Math.sin(a) * .0032 * amp * b, 9, dt); this.fov = damp(this.fov, this.baseFov + (this.sprinting ? 6.5 : 0) - (this.crouching ? 2 : 0), 5, dt);
    const c = this.cam; c.position.set(this.pos.x + this.right.x * lb + (sh ? Math.sin(this.time * 61) * .010 * sh : 0), this.eye + vb + br + this.off.y + (sh ? Math.sin(this.time * 73) * .012 * sh : 0), this.pos.z + this.right.z * lb); c.position.x += this.off.x; c.position.z += this.off.z;
    this._e.set(this.pitch + this.nod * .16 + br * .7 + idle + (sh ? Math.sin(this.time * 47) * .006 * sh : 0), this.yaw + idle * .8, this.roll); c.quaternion.setFromEuler(this._e); if (Math.abs(c.fov - this.fov) > .01) { c.fov = this.fov; c.updateProjectionMatrix(); } c.updateMatrixWorld();
    return this;
  }
  step(dx, dz) {
    const w = this.world, cr = this.crouching ? 1 : 0, p = this.pos, ox = p.x, oz = p.z; let x = ox + dx, z = oz + dz, d = w.clearance(x, z, cr);
    for (let i = 0; i < 4 && d < RADIUS; i++) {
      const e = .07; let gx = w.clearance(x + e, z, cr) - w.clearance(x - e, z, cr), gz = w.clearance(x, z + e, cr) - w.clearance(x, z - e, cr), l = Math.hypot(gx, gz);
      if (l < 1e-4) { gx = ox - x; gz = oz - z; l = Math.hypot(gx, gz); if (l < 1e-6) break; } const push = Math.min(RADIUS - d + .002, .12); x += gx / l * push; z += gz / l * push; d = w.clearance(x, z, cr);
    }
    if (d >= RADIUS - .05 || d >= w.clearance(ox, oz, cr)) { p.x = x; p.z = z; }
  }
}
