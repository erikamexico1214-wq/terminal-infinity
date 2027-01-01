// The car somebody was supposed to win (docs/CAR.md). Where it stands, how it drives, what stops it, and who is sitting in the back.
//
// It is driven like a toy and feels like a car: a bicycle with a wheelbase, tyres that hold only so much on polished terrazzo, a body on springs.
// Its picture is car_view.js, its sound two loops of the engine. This file works without either.
//
// The car's own frame: origin on the ground between the axles, +z forward, so +x is its left. yaw 0 looks along +z.
import * as THREE from 'three';
import { hash } from '../core/rng.js';
import { CELL } from '../render/surface.js';
import { COMPANION } from './wardrobe.js';
import { startRpm } from '../audio/car.js';

/** Where the platform is, metres from the Machine: by the windows of a hall beyond the rotunda. The building repeats every PX along the piers and every PZ across them, and so does it. */
export const HOME = [-57.1, -7.35, .5], PX = 16 * CELL, PZ = 8 * CELL;
export const AXLE = 1.12, TOP = 8.5, FLOOR = 12.5;                   // half the wheelbase; metres a second, and with a foot on the floor
/** Handles, and where one stands for them: driver's side, passenger's side, behind, in front. */
const RIGHT = [0, 1, 2, 3], LEFT = [1, 0, 2, 3], DOORS = [[-.86, .18], [.86, .18], [0, -1.62], [0, 1.72]], STAND = [[[-1.28, .1], [-1.28, -.7]], [[1.28, 0], [1.28, -.8]], [[0, -2.25]], [[0, 2.3]]];
/** The platform, and the board beside it in the frame of the parked car (as in car_view.js). */
const DISC = { r: 2.3, h: .07 }, BOARD = [2.52, 1.15];
const START = 1.3;                                                   // the key is turned: the engine catches about a second later (audio/car.js)
const BACK = 3, GAS = 3.9, STOP = 8.2, GRIP = 6.2, LOCK = .74, IN = 2.3, OUT = 1.15;
/** What touches first: circles in the car's frame, [x, z, radius]. */
const HULL = [[.44, 1.46, .36], [-.44, 1.46, .36], [.44, -1.38, .36], [-.44, -1.38, .36], [0, .62, .78], [0, -.58, .78]], HALF = [.80, 1.80];
const EYE = { x: -.34, y: 1.10, z: -.12 }, GEARS = [[0, 4.2], [3.4, 8], [7, 13.5]];        // metres a second in which each gear is used
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ease = x => x * x * (3 - 2 * x), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), wrap = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2)), near = (a, b, p) => a + p * Math.round((b - a) / p);

export class Car {
  /** @param game  @param view CarView or null */
  constructor(game, view = null) {
    this.game = game; this.view = view; this.pos = new THREE.Vector3(); this.door = new THREE.Vector3(); this.at = new THREE.Vector3(); this.v3 = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.m = new THREE.Matrix4(); this.seatM = new THREE.Matrix4(); this.amb = new Float32Array(18); this.hear = { pos: this.pos }; this.tune = { pos: new THREE.Vector3() }; this.sheet = [0, 0];
    // a spot over the platform, and what the dials and the radio give off inside
    const lamp = (r, g, b, radius) => ({ pos: new THREE.Vector3(), color: new THREE.Vector3(r, g, b), full: new THREE.Vector3(r, g, b), radius }); this.spot_ = lamp(1.75, 1.5, 1.08, 6); this.dash = lamp(.030, .018, .0075, 1.9); this.lamps = [this.spot_, this.dash];
    this.handle = { pos: this.door, radius: 1.5, verb: 'Get in', enabled: true, act: () => this.enter() }; if (view) { game.scene.add(view.object); game.scene.add(view.stand); } this.solid = this.solid.bind(this); this.reset();
  }
  reset() {
    this.mode = 'parked'; this.t = 0; this.v = 0; this.steer = 0; this.angle = 0; this.rpm = 0; this.gear = 0; this.load = 0; this.slip = 0; this.pitch = { x: 0, v: 0 }; this.roll = { x: 0, v: 0 }; this.heave = { x: 0, v: 0 }; this.shut = 1; this.lights = 0; this.glow = 0; this.look = { yaw: 0, pitch: 0, idle: 9 }; this.driven = 0; this.time = 0; this.moved = false; this.braking = 0; this.bumpT = 0; this.honk?.stop?.(); this.honk = null; this.hand = false; this.surface = 'terrazzo'; this.dismiss(); this.rideT = 25; this.looked = 0; this.stopSound(.1);
    this.ground = null; this.side = 0; this.x = HOME[0]; this.z = HOME[1]; this.yaw = HOME[2]; this.game.world.solid = this.solid; this.place(); if (this.view) this.picture(0, true);
  }
  /** Is somebody in it, or getting in or out? */
  get busy() { return this.mode !== 'parked'; }
  get driving() { return this.mode === 'driving'; }
  snapshot() { return { at: [this.x, this.z, this.yaw], driven: this.driven, moved: this.moved }; }
  restore(d) { if (!d || !Array.isArray(d.at) || !d.at.every(Number.isFinite)) return; [this.x, this.z, this.yaw] = d.at; this.driven = +d.driven || 0; this.moved = !!d.moved; this.ground = null; this.place(); }

  // ------------------------------------------------------------------ where
  /** A point of the car's frame in the world. */
  point(x, z, o = this._o ??= [0, 0]) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); o[0] = this.x + x * c + z * s; o[1] = this.z - x * s + z * c; return o; }
  /** There is one car, and the building repeats: it is always the nearest one. */
  place() {
    const P = this.game.player?.pos; if (P && !this.busy) { this.x = near(this.x, P.x, PX); this.z = near(this.z, P.z, PZ); } this.pos.set(this.x, .6, this.z); if (!this.busy) this.side = this.way(); const o = this.point(...DOORS[this.busy ? 0 : this.side]); this.door.set(o[0], .95, o[1]);
    if (P) { this.at.set(near(HOME[0], P.x, PX), 0, near(HOME[1], P.z, PZ)); const s = Math.sin(HOME[2]), c = Math.cos(HOME[2]), B = this.board ??= [0, 0]; B[0] = this.at.x + BOARD[0] * c + BOARD[1] * s; B[1] = this.at.z - BOARD[0] * s + BOARD[1] * c; }
    const lift = z => { const q = this.point(0, z), d = Math.hypot(q[0] - this.at.x, q[1] - this.at.z); return DISC.h * ease(clamp((DISC.r - d) / .22)); }, a = lift(AXLE), b = lift(-AXLE); this.base = (a + b) / 2; this.tilt = (a - b) / (2 * AXLE); if (this.game.travellers) this.game.travellers.keep = this.at;
  }
  /** Where one can get in: at the door one is nearer to (from the left one climbs over), or else through the back. What counts is where somebody can stand. */
  way() { const w = this.game.world, P = this.game.player?.pos, left = P && (P.x - this.x) * Math.cos(this.yaw) - (P.z - this.z) * Math.sin(this.yaw) > 0; for (const i of left ? LEFT : RIGHT) for (const [x, z] of STAND[i]) { const o = this.point(x, z); if (w.open(o[0], o[1]) > .30) return i; } return 0; }
  /** Metres of room around it, negative when it stands in something. */
  depth() { let d = 9; for (const [x, z, r] of HULL) { const o = this.point(x, z); d = Math.min(d, this.room(o[0], o[1]) - r); } return d; }
  /** The halls change while one is away, and the next repetition of a hall has other luggage in it. It is never left standing in something: this happens when its hall is built, far away. */
  settle() { if (this.depth() > -.02) return; const at = [this.x, this.z, this.yaw]; for (let r = .3; r < 7; r += .35) for (let k = 0; k < 14; k++) for (const turn of [0, .5, -.5, 1.57]) { const a = k * .449; this.x = at[0] + Math.sin(a) * r; this.z = at[1] + Math.cos(a) * r; this.yaw = wrap(at[2] + turn); if (this.depth() > .05) { this.place(); return; } } [this.x, this.z, this.yaw] = HOME; this.place(); }
  /** Distance from its walls, for everybody who walks: negative inside, as in World.clearance(). */
  solid(x, z) { const B = this.board, e = B ? Math.hypot(x - B[0], z - B[1]) - .30 : 9; return Math.min(e, this.walls(x, z)); }
  walls(x, z) { const dx = x - this.x, dz = z - this.z; if (dx * dx + dz * dz > 25) return 9; const s = Math.sin(this.yaw), c = Math.cos(this.yaw), ex = Math.abs(dx * c - dz * s) - HALF[0], ez = Math.abs(dx * s + dz * c) - HALF[1]; return ex > 0 && ez > 0 ? Math.hypot(ex, ez) : Math.max(ex, ez); }
  /** How much room there is for the car: the building, without the way down to the aircraft that is not there, and without whatever must not be driven into. */
  room(x, z) {
    const g = this.game, w = g.world; let d = w.open(x, z);
    // every hall knows only its own furniture: close to the border ask the next one as well
    const bx = (Math.floor(x / CELL - .5) + .5) * CELL, bz = (Math.floor(z / CELL - .5) + .5) * CELL; for (const [b, s] of [[bx, -1], [bx + CELL, 1]]) { const e = Math.abs(x - b); if (e < 1.1) { const q = w.open(b + s * .06, z); if (q || w.cellAt(b + s * .06, z)) d = Math.min(d, q + e); } } for (const [b, s] of [[bz, -1], [bz + CELL, 1]]) { const e = Math.abs(z - b); if (e < 1.1 && w.cellAt(x, b + s * .06)) d = Math.min(d, w.open(x, b + s * .06) + e); }
    const row = Math.round(z / (4 * CELL)) * 4 * CELL, dz = z - row; if (dz < -11.2 && w.moduleAt(Math.round(x / CELL), Math.round(z / CELL)) === 'jetway' || (dz < -11.2 && dz > -40 && w.moduleAt(Math.round(x / CELL), row / CELL) === 'gate_inf')) d = Math.min(d, dz + 11.2);
    if (g.portal?.group.visible) { const q = g.portal.group.position; d = Math.min(d, Math.hypot(x - q.x, z - q.z) - 1.3); } const B = this.board; if (B) d = Math.min(d, Math.hypot(x - B[0], z - B[1]) - .45); return d;
  }

  // ------------------------------------------------------------------ in and out
  enter() {
    const g = this.game, p = g.player, c = g.cam; if (this.busy || g.state !== 'play' || g.last) return; this.mode = 'entering'; this.t = 0; this.glow = 0; this.across = this.side !== 0; g.things.leave(true); g.ui?.toggleMap?.(false); g.ui?.togglePass?.(false); this.from = { pos: c.position.clone(), quat: c.quaternion.clone() }; this.look.yaw = this.look.pitch = 0; this.look.idle = 9; this.fired = 0; p.speed = 0; p.sprinting = false; g.audio?.play('carDoor', { open: true, pos: this.door }); g.travellers.alone = true;
  }
  leave() {
    if (!this.driving || Math.abs(this.v) > 1.6) return; const g = this.game; this.spot = this.exit(); this.across = Math.hypot(this.spot[0] - this.door.x, this.spot[1] - this.door.z) > 1.1; this.mode = 'leaving'; this.t = 0; this.v = 0; this.fired = 0; this.honk?.stop?.(); this.honk = null; g.audio?.play('carStop', { pos: this.pos }); g.audio?.play('carDoor', { open: true, pos: this.door }); g.ui?.setDriving?.(false); this.dismiss(); const c = g.cam; this.from = { pos: c.position.clone(), quat: c.quaternion.clone() }; this.fromYaw = this.yaw + Math.PI + this.look.yaw;
  }
  /** Where one can stand beside it: at one's own door if possible. */
  exit() { const w = this.game.world; for (const [x, z] of [[-1.28, .1], [-1.28, -.7], [1.28, 0], [1.28, -.8], [-1.3, 1.2], [1.3, 1.2], [0, -2.25], [0, 2.3], [-1.9, -1.9], [1.9, -1.9]]) { const o = this.point(x, z); if (w.clearance(o[0], o[1]) > .30) return [o[0], o[1]]; }
    for (let r = 1.9; r < 7; r += .35) for (let k = 0; k < 20; k++) { const a = this.yaw - Math.PI / 2 + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 10, x = this.x + Math.sin(a) * r, z = this.z + Math.cos(a) * r; if (w.clearance(x, z) > .30) return [x, z]; } return [this.x, this.z];          // parked in a cupboard: one climbs out at the nearest place where one can stand
  }
  /** At once, for instance because the run is over. */
  eject() { if (!this.busy) return; const g = this.game, s = this.mode === 'leaving' ? this.spot : this.exit(); this.mode = 'parked'; this.v = 0; this.shut = 1; g.input && (g.input.driving = false); this.dismiss(); g.travellers.alone = false; g.ui?.setDriving?.(false, true); this.honk?.stop?.(); this.honk = null; g.player.place(s[0], s[1], g.player.yaw, 0); this.stopSound(.2); }

  /** Instead of Player.update() for as long as somebody is in it. */
  update(dt, input) {
    const g = this.game, p = g.player; this.t += dt; this.time += dt;
    if (this.mode === 'entering') {
      const t = this.t, sit = ease(clamp((t - .30) / .9)); this.shut = this.across ? 1 : t < .5 ? 1 - ease(clamp(t / .45)) : ease(clamp((t - .98) / .34)); this.mark([[1.22, () => g.audio?.play('carDoor', { open: false, pos: this.door })], [START, () => g.audio?.play('carStart', { pos: this.pos })]]); this.eye(0); this.blend(sit, .16); this.rpm = t > START ? startRpm(t - START) : 0; this.lights = t > START + .98 ? 1 : 0;
      if (t >= IN) { this.mode = 'driving'; this.moved = true; g.ui?.setDriving?.(true); this.shut = 1; }
    } else if (this.mode === 'leaving') {
      const t = this.t, k = ease(clamp((t - .3) / .8)); this.shut = this.across ? 1 : t < .5 ? 1 - ease(clamp(t / .4)) : ease(clamp((t - .9) / .3)); this.rpm = damp(this.rpm, 0, 7, dt); p.place(this.spot[0], this.spot[1], this.fromYaw, 0); p.update(0, g.still); this.blend(k, .10); this.mark([[1.05, () => g.audio?.play('carDoor', { open: false, pos: this.door })]]);
      if (t >= OUT) { this.mode = 'parked'; this.shut = 1; this.glow = 2.5; g.travellers.alone = false; p.place(this.spot[0], this.spot[1], this.fromYaw, 0); this.stopSound(.4); return; }
    } else { this.drive(dt, input); this.head(dt, input); this.eye(1); this.back(dt); }
    const o = this.point(EYE.x, EYE.z); if (this.mode !== 'leaving') { p.pos.set(o[0], 0, o[1]); const yaw = this.yaw + Math.PI + this.look.yaw; p.yaw = yaw; p.pitch = this.look.pitch; p.forward.set(-Math.sin(yaw), 0, -Math.cos(yaw)); p.right.set(Math.cos(yaw), 0, -Math.sin(yaw)); p.speed = 0; p.sprinting = p.crouching = false; p.vel.set(0, 0, 0); p.stamina = Math.min(1, p.stamina + dt * .25); }
  }
  mark(list) { while (this.fired < list.length && this.t >= list[this.fired][0]) list[this.fired++][1](); }
  /** The camera on its way between standing and sitting, a little lower than a straight line, because there is a roof. */
  blend(k, dip) { const c = this.game.cam, a = this.from, to = this.v3.copy(c.position), q = this.q.copy(c.quaternion); c.position.lerpVectors(a.pos, to, k); c.position.y -= Math.sin(k * Math.PI) * dip; c.quaternion.slerpQuaternions(a.quat, q, k); c.updateMatrixWorld(); }

  // ------------------------------------------------------------------ driving
  /** @param input { move: { x right, y forward }, sprint, brake, horn } */
  drive(dt, input) {
    const g = this.game, gas = clamp(input?.move.y || 0, -1, 1), turn = -clamp(input?.move.x || 0, -1, 1), hand = !!input?.brake, full = !!input?.sprint, v0 = this.v, speed = Math.abs(v0); let a = 0, v = v0; this.braking = 0;
    this.push = Math.abs(gas) > .05 ? Math.sign(gas) : 0;
    // ---- lengthways
    const top = full ? FLOOR : TOP, drag = .35 + .010 * v * v; if (gas > .05) a = v < -.2 ? STOP : v < top * gas ? GAS * (full ? 1.25 : 1) * (1 - .55 * Math.max(0, v) / top) * Math.min(1, .35 + gas) : -1.6; else if (gas < -.05) { if (v > .25) { a = STOP * gas; this.braking = 1; } else a = v > -BACK * -gas ? 2.6 * gas : 1.5; } if (hand && speed > .02) { a = -Math.sign(v) * 5.6; this.braking = 1; }
    if (hand !== this.hand) { this.hand = hand; g.audio?.play('carHandbrake', { on: hand, pos: this.pos }); }
    // ---- nobody is ever hit: whatever the foot says, there is always room to stop
    const way = v < -.05 || (gas < 0 && v < .25) ? -1 : 1, room = this.people(way), most = Math.sqrt(2 * 6.4 * Math.max(0, room - 1.15)); this.waiting = room < 1.5; if (v * way > most) { a = Math.min(a * way, -STOP * 1.25) * way; this.braking = 1; }
    v += a * dt; if (gas > -.05 && gas < .05 || hand) { const d = drag * dt; v = Math.abs(v) < d ? 0 : v - Math.sign(v) * d; } if (hand && Math.sign(v) !== Math.sign(v0) && v0) v = 0; if (v0 > .25 && v < 0 || (v0 < -.2 && v > 0 && gas > 0)) v = 0; if (v * way > most) v = Math.max(most, v * way - STOP * 1.25 * dt) * way; if (room < 1.2 && v * way > 0) v = 0;
    // ---- and sideways: less lock the faster it goes, and no more than the floor will give
    // (and it has a mind of its own about posts: close to one it leans the other way a little, which everybody takes for their own skill)
    const shy = this.shy(v), lock = LOCK / (1 + (speed / 4.6) ** 1.8), want = clamp(turn + shy * (1 - .45 * Math.abs(turn)), -1, 1) * lock; this.steer += clamp(want - this.steer, -2.6 * dt, 2.6 * dt) * (turn ? 1 : 1.3); let rate = v / (AXLE * 2) * Math.tan(this.steer); const side = Math.abs(rate * v), hold = hand ? GRIP * .55 : GRIP; let slip = 0; if (side > hold) { slip = clamp((side - hold) / 4); rate *= hand ? 1.18 : hold / side; } if (hand && speed > 3) slip = Math.max(slip, .55); if (gas > .9 && full && speed < 2.2 && v > 0) slip = Math.max(slip, .35); this.slip = damp(this.slip, slip, 9, dt);
    const r = this.point(0, -AXLE), x = r[0], z = r[1], s = Math.sin(this.yaw), c = Math.cos(this.yaw), nx = x + s * v * dt, nz = z + c * v * dt, was = [this.x, this.z, this.yaw]; this.yaw = wrap(this.yaw + rate * dt); this.x = nx + Math.sin(this.yaw) * AXLE; this.z = nz + Math.cos(this.yaw) * AXLE; this.v = v; const hit = this.collide(was, dt);
    this.angle += this.v * dt / .27; this.driven += Math.abs(this.v) * dt;
    // ---- three gears, and somebody who changes them well
    const now = Math.abs(this.v); if (this.gear < 2 && now > GEARS[this.gear][1] * .93) { this.gear++; this.shift = .22; } else if (this.gear > 0 && now < GEARS[this.gear][0]) { this.gear--; this.shift = .15; } this.shift = Math.max(0, (this.shift || 0) - dt); const turns = 850 + now / GEARS[this.gear][1] * 4000, rev = this.shift > 0 ? turns * .9 : Math.max(turns, now < 1.2 && gas > .1 ? 1500 : 0); this.rpm = damp(this.rpm, rev, 9, dt); this.load = damp(this.load, this.shift > 0 ? 0 : gas > 0 ? gas * (full ? 1 : .72) : gas < 0 && v < .1 ? -gas * .6 : 0, 8, dt);
    // ---- the body on its springs: the nose comes up (pitch < 0) when it pulls away, and it leans out of a bend
    const ax = (this.v - v0) / Math.max(dt, .004), ay = rate * this.v, sp = (q, to, k, d) => { q.v += ((to - q.x) * k - q.v * d) * dt; q.x += q.v * dt; }; const cx = this.surface === 'carpet' ? .4 : 1, joint = Math.floor((this.x + this.z * .7) / 1.5); if (joint !== this.joint) { this.joint = joint; this.heave.v += .02 * cx * Math.min(1, now / 5); } sp(this.pitch, clamp(ax * -.0052, -.045, .045), 95, 9); sp(this.roll, clamp(ay * .0062, -.05, .05), 80, 8); sp(this.heave, 0, 260, 13); if (hit > .5) { this.pitch.v += .05 * hit; this.heave.v += .03 * hit; }
    // ---- and what one hears of it
    const horn = !!input?.horn; if (horn && !this.honk) { this.honk = g.audio?.play('carHorn', { pos: this.pos }) || {}; g.travellers.startle(.15, 1.6); } else if (!horn && this.honk) { this.honk.stop?.(); this.honk = null; }
  }
  /** -1 … 1: which way to lean, and how much, because something stands close to one of the front wings (or the back ones, in reverse). */
  shy(v) { if (Math.abs(v) < .15) return 0; const way = Math.sign(v), far = 1.75 + Math.min(2.2, Math.abs(v) * .42), ask = q => { const a = this.point(q * .62, way * far), m = this.room(a[0], a[1]), b = this.point(q * .74, way * (1.1 + far * .2)); return Math.min(m, this.room(b[0], b[1])); }, l = ask(1), r = ask(-1), near = Math.min(l, r); return near > .62 ? 0 : clamp((1 - near / .62) * 1.1) * clamp((r - l) * -2.2, -1, 1); }
  /** Metres between the bumper and the nearest person in the way it is going. Whoever sits has a seat around them, and the belts have railings: it cannot get there anyway. */
  people(way) { let d = 40; const s = Math.sin(this.yaw), c = Math.cos(this.yaw); for (const t of this.game.travellers.list) { if (t.role === 'sitter' || t.role === 'rider') continue; const dx = t.x - this.x, dz = t.z - this.z; if (dx * dx + dz * dz > 1600) continue; const f = (dx * s + dz * c) * way, l = Math.abs(dx * c - dz * s); if (f > 0 && l < .80 + .36) d = Math.min(d, f - 1.80); } return d; }
  /** Push it out of walls, turn it along them, and take away the speed it had into them. */
  collide(was, dt) {
    let most = 0; for (let n = 0; n < 4; n++) {
      let deep = 0, hx = 0, hz = 0, px = 0, pz = 0; for (const [x, z, r] of HULL) { const o = this.point(x, z), d = this.room(o[0], o[1]) - r; if (d < deep) { deep = d; hx = o[0]; hz = o[1]; px = x; pz = z; } } if (deep > -.004) break;
      const e = .09; let gx = this.room(hx + e, hz) - this.room(hx - e, hz), gz = this.room(hx, hz + e) - this.room(hx, hz - e), l = Math.hypot(gx, gz); if (l < 1e-4) { gx = was[0] - this.x; gz = was[1] - this.z; l = Math.hypot(gx, gz) || 1; } gx /= l; gz /= l;
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), into = -(s * gx + c * gz) * Math.sign(this.v || 1), push = Math.min(-deep + .003, .25); this.x += gx * push; this.z += gz * push;
      const lx = gx * c - gz * s, lz = gx * s + gz * c; this.yaw = wrap(this.yaw + clamp((pz * lx - px * lz) * push * 2.4, -.035, .035)); if (into > 0) { const loss = Math.abs(this.v) * into; most = Math.max(most, loss); this.v -= this.v * into * (into > .75 ? 1.05 : into * .55); }
    }
    const now = this.depth(); if (now < -.09) { const at = [this.x, this.z, this.yaw]; [this.x, this.z, this.yaw] = was; if (this.depth() < now) [this.x, this.z, this.yaw] = at; else this.v *= -.15; }          // never back into something worse
    this.bumpT -= dt; if (most > .9 && this.bumpT <= 0) { this.bumpT = .35; const k = clamp(most / 7); this.game.audio?.play('carBump', { pos: this.pos, strength: k }); this.game.director.shake = Math.max(this.game.director.shake, .5 * k); this.jolt = k; } return most;
  }

  // ------------------------------------------------------------------ the driver
  /** One looks about freely, and sooner or later at the road again. */
  head(dt, input) {
    const L = this.look, o = this._l ??= { x: 0, y: 0 }; input?.takeLook?.(o); if (Math.abs(o.x) + Math.abs(o.y) > 1e-4) L.idle = 0; else L.idle += dt; L.yaw = clamp(L.yaw - o.x, -2.75, 2.75); L.pitch = clamp(L.pitch - o.y, -.95, .8);
    const go = Math.abs(this.v) > 1.5 ? 1 : 0, ahead = this.v < -.4 ? 0 : this.steer * .42 * Math.min(1, this.v / 4); if (L.idle > 1.1 && go) { L.yaw = damp(L.yaw, ahead, 1.7, dt); L.pitch = damp(L.pitch, -.035, 1.5, dt); }
  }
  matrix() { this.e.set(this.pitch.x - this.tilt, this.yaw, this.roll.x); return this.m.compose(this.v3.set(this.x, this.heave.x + this.base, this.z), this.q.setFromEuler(this.e), this._one ??= new THREE.Vector3(1, 1, 1)); }
  eye() {
    const c = this.game.cam, M = this.matrix(), L = this.look, sh = this.jolt = Math.max(0, (this.jolt || 0) - .03), lean = clamp(Math.abs(L.yaw) - 1.2, 0, 1) * Math.sign(L.yaw), t = this.time, idle = Math.min(1, this.rpm / 900) * .0006; c.position.set(EYE.x + lean * .12, EYE.y + Math.sin(t * 83) * idle + this.heave.x * .6 + Math.sin(t * 71) * sh * .012, EYE.z + Math.abs(lean) * .10).applyMatrix4(M);
    this.e.set(L.pitch - .01 - this.pitch.x * .5 + this.tilt * .7, this.yaw + Math.PI + L.yaw, -this.roll.x * .6 + this.steer * Math.min(1, this.v / 8) * .05); c.quaternion.setFromEuler(this.e); const p = this.game.player, fov = p.baseFov + clamp((this.v - 6) / 7) * 6; if (Math.abs(c.fov - fov) > .01) { p.fov = c.fov = damp(c.fov, fov, 3, 1 / 60); c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }

  // ------------------------------------------------------------------ the back seat
  /** From the second crystal on. They are simply there when one turns round, and look out of the window. When one has looked for long enough they are not. */
  back(dt) {
    const g = this.game, looking = Math.abs(this.look.yaw) > 1.55, H = g.people; if (this.rider) { const h = this.rider; this.seatM.copy(this.matrix()).multiply(this.local); h.object.matrix.copy(this.seatM); h.object.matrixWorld.copy(this.seatM); if ((this.tick = (this.tick | 0) + 1) % 5 === 0) { g.world.ambientAt(this.x, 1.0, this.z, this.amb); for (let i = 0; i < 18; i++) this.amb[i] *= .55; h.setLighting(this.amb, g.shared.uPt.value, g.shared.uPtCol.value); } if (this.looked > 1.3) h.lookAt(this.window.copy(g.cam.position), { head: .8, eyes: 1, torso: .05, speed: .8 }); else h.lookAt(this.window.set(4, 1.0, 1.2).applyMatrix4(this.m), { head: .8, eyes: 1, torso: 0, speed: .6 });       // out of the window, until one has looked for a little too long
      h.update(dt, g.cam, true); if (looking) this.looked += dt; else if (this.looked > 1.4) { this.dismiss(); this.rideT = 55; } return; }
    if (g.stage < 2 || g.stage > 4 || looking || Math.abs(this.v) < 2.5 || (this.rideT -= dt) > 0 || !H?.create || !H.free?.length) return; const T = g.travellers; if (T.companion) { T.leave(T.companion); T.companion = null; }
    const s = this.view?.seats?.[2] || { x: .34, y: .60, z: -.92, yaw: 0 }; try { const h = H.create(H.models && !H.models.has(COMPANION) ? [...H.models.keys()][0] : COMPANION, { seed: hash(g.world.seed, 4242), accessories: [] }); h.seat = .36; h.play('sit', { fade: 0, time: 1 }); h.object.matrixAutoUpdate = false; h.object.matrixWorldAutoUpdate = false; this.local = new THREE.Matrix4().makeRotationY(s.yaw || 0).setPosition(s.x, Math.min(s.y, .47) - .36, s.z); this.window = new THREE.Vector3(); T.group.add(h.object); this.rider = h; this.looked = 0; } catch { this.rideT = 1e9; }
  }
  dismiss() { const h = this.rider; if (h) { h.dispose(); this.rider = null; } this.looked = 0; }

  // ------------------------------------------------------------------ every frame, whether anybody is in it or not
  after(dt) {
    const g = this.game, w = g.world; if (!this.busy && (g.state === 'surge' || g.state === 'sale') && this.near(g)) this.tidy(dt);
    if (this.glow > 0 && (this.glow -= dt) <= 0) this.lights = 0; if (this.mode === 'parked' && !(this.glow > 0)) this.lights = 0; this.place(); const c = w.cellAt(this.x, this.z), c_ = w.cellAt(this.at.x, this.at.z); if (c !== this.ground) { this.ground = c; if (c && !this.busy) this.settle(); }
    if (c && g.surfaceAt) { this.v3.set(this.x, 0, this.z); this.surface = g.surfaceAt(c, this.v3); }
    g.travellers.car = this.driving ? this : null; const S = this.spot_, D = this.dash, o = this.point(-.16, .30); S.pos.set(this.at.x + .9, 2.55, this.at.z + 1.9); S.color.copy(S.full).multiplyScalar(c_ ? c_.fl : 0); D.pos.set(o[0], .98 + this.base, o[1]); D.color.copy(D.full).multiplyScalar(this.mode === 'parked' ? 0 : this.lights); this.handle.enabled = g.state === 'play' && !this.busy && !g.last; this.beam(); this.picture(dt); this.sound(dt);
  }
  /** What happens in the rotunda at the end needs the floor. Somebody puts the car back, in one of the moments when one is not looking or the light is out. */
  near(g) { const m = g.machinePos; return Math.hypot(this.x - m.x, this.z - m.z) < 15; }
  tidy(dt) { const g = this.game, p = g.player, dx = this.x - p.pos.x, dz = this.z - p.pos.z, l = Math.hypot(dx, dz) || 1; this.late = (this.late || 0) + dt; if ((dx * p.forward.x + dz * p.forward.z) / l > .2 && this.late < (g.state === 'sale' ? 9 : 2)) return; this.late = 0; this.x = HOME[0]; this.z = HOME[1]; this.yaw = HOME[2]; this.v = 0; this.place(); }
  beam() { const u = this.game.shared, k = this.lights * (this.glow > 0 ? clamp(this.glow / .6) : 1); if (!u.uBeam) return; if (k <= 0) { u.uBeam.value.w = 0; return; } const o = this.point(0, 1.80), f = this.v3.set(Math.sin(this.yaw), -.030 - (this.pitch.x - this.tilt) * .8, Math.cos(this.yaw)).normalize(); u.uBeam.value.set(o[0], .66 + this.heave.x + this.base, o[1], 1 / 46); u.uBeamDir.value.copy(f); u.uBeamCol.value.set(118, 97, 66).multiplyScalar(k); }
  picture(dt, now = false) {
    const V = this.view; if (!V) return; const g = this.game, here = !!g.world.cellAt(this.x, this.z), home = !!g.world.cellAt(this.at.x, this.at.z), o = V.object; o.visible = here; V.stand.visible = home; if (home && (now || this.stoodAt !== this.at.x + this.at.z * 7)) { this.stoodAt = this.at.x + this.at.z * 7; V.stand.position.copy(this.at); now = true; V.stand.rotation.y = HOME[2]; V.stand.updateMatrixWorld(true); } if (!here) return;
    if (Math.abs(o.position.x - this.x) + Math.abs(o.position.z - this.z) > 3) now = true; o.position.set(this.x, this.base, this.z); o.rotation.set(-this.tilt, this.yaw, 0, 'YXZ'); const inside = this.mode === 'driving' ? 1 : this.mode === 'entering' ? clamp((this.t - .9) / .3) : this.mode === 'leaving' ? 1 - clamp((this.t - .35) / .25) : 0; V.set({ steer: this.steer, wheel: this.angle, pitch: this.pitch.x, roll: this.roll.x, heave: this.heave.x, door: 1 - this.shut, speed: Math.abs(this.v), rpm: this.rpm, lights: this.lights * (this.glow > 0 ? clamp(this.glow / .6) : 1), brake: this.braking, reverse: this.v < -.15 ? 1 : 0, horn: this.honk ? 1 : 0, inside, time: g.time }); o.updateMatrixWorld(true); V.relight(g.world, now);
  }
  sound() {
    const g = this.game, A = g.audio; if (!A || !this.busy) return; const inside = this.mode === 'driving' ? 1 : this.mode === 'entering' ? 1 - (1 - clamp(this.t / 1.6)) ** 2 : 1 - clamp(this.t / .8), h = this.hear, e = g.cam.matrixWorld.elements; if (this.rpm > 60 || this.driving || this.engine) { this.engine ??= A.loop('car', 'car', { pos: this.pos, rpm: this.rpm, gain: 0 }) || {}; h.rpm = this.rpm; h.load = this.load; h.speed = Math.abs(this.v); h.slip = this.slip; h.surface = this.surface; h.yaw = this.yaw; h.gear = this.v < -.1 ? -1 : this.gear; h.inside = inside; h.gain = this.mode === 'leaving' ? clamp(1 - this.t / .5) : 1; this.engine.set?.(h); }
    if (this.driving) { this.radio ??= A.loop('radio', 'radio', { pos: this.pos, gain: 0 }) || {}; const D = g.director, o = this.tune; o.pos.set(e[12], .75, e[14]); o.inside = inside; o.gain = clamp(this.t / 3); o.crystal = D.id >= 0 && D.strength > .02 ? (this._c ??= {}, this._c.id = D.id, this._c.strength = D.strength, this._c) : null; this.radio.set?.(o); }
  }
  stopSound(fade) { this.engine?.stop?.(fade); this.radio?.stop?.(fade); this.engine = this.radio = null; }
}
