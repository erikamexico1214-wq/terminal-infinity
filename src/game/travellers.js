// The other passengers. They are ordinary people; only their behaviour is wrong, and only when you are not quite sure:
//
//   sitters    sit. Some of them follow you with their eyes, a little too late.
//   standers   stand still in front of windows and blank boards. While nobody looks they turn towards the nearest crystal.
//   walkers    drift along the hall. Most of them move only while you look straight at them and stop mid-stride otherwise.
//   riders     let the moving walkway carry them.
//   queuers    wait at an empty desk. The queue moves up when unseen.
//   companion  from the second crystal on, somebody always stands fourteen metres behind you.
//
// Nothing here ever happens on screen that a passenger could not deny.
import * as THREE from 'three';
import { hash, hash01, rng } from '../core/rng.js';
import { screenFor } from '../world/lore.js';
import { CELL } from '../render/surface.js';
import { SEATS, WARDROBE, COMPANION, dress } from './wardrobe.js';

const PLAIN = new Set(['gate_a', 'gate_b', 'transit', 'junction']);           // rooms a walker may cross
const TAU = Math.PI * 2, wrap = a => a - TAU * Math.round(a / TAU), clamp = (v, a, b) => v < a ? a : v > b ? b : v;

class Traveller {
  constructor(role, human) { this.role = role; this.h = human; this.o = human.object; this.x = this.z = this.yaw = 0; this.v = 0; this.want = 0; this.home = 0; this.unseen = 9; this.look = new THREE.Vector3(); this.tracking = false; this.awake = true; this.stare = 0; this.stuck = 0; this.wait = 0; this.shy = 0; this.amb = new Float32Array(18); this.amb0 = new Float32Array(18); this.lit = -1; this.dist = 99; this.cos = 0; this.seen = false; this.cell = null; this.noticed = false; }
}

export class Travellers {
  /**
   * @param people  the library returned by loadHumans()
   * @param audio   AudioEngine or null
   */
  constructor({ people, world, audio = null, shared, max = 28 }) {
    Object.assign(this, { people, world, audio, shared, max }); this.group = new THREE.Group(); this.group.matrixAutoUpdate = false; this.list = []; this.cells = new Map(); this.pool = []; this.has = new Set(people.accessories); this.cast = WARDROBE.filter(id => people.models?.has(id) ?? true); this.seatCache = new Map();
    this.noticed = 0; this.met = new Set(); this.frozenCrowd = 0; this.car = this.keep = null; this.stage = 0; this.target = null; this.focus = null; this.time = 0; this.frame = 0; this.companion = null; this.trail = []; this.flowAt = null; this.gathered = []; this.jolt = null; this._f = [0, 0]; this._r = [0, 0]; this._v = new THREE.Vector3(); this.fwd = new THREE.Vector3(); this.cosSeen = .5; this.quiet = 0; this.enabled = true;
    this.act = { sitter() {}, companion() {}, stander: t => this.stander(t), queuer: (t, dt) => this.queuer(t, dt), rider: (t, dt) => this.rider(t, dt), walker: (t, dt) => this.walker(t, dt) };
  }

  // ------------------------------------------------------------------ who is where
  /** Sitting places of a module in its own frame: [x, z, yaw, height, group, groups that put something on it], worked out once from its furniture. */
  seats(def) {
    let s = this.seatCache.get(def); if (s) return s; s = []; const P = def.meta.place, names = def.meta.props, things = P.filter(p => !SEATS[names[p[0]]] && (p[2] > .15 && p[2] < 1.1 || names[p[0]].endsWith('_on_seat')));
    for (const [pi, x, y, z, r, , g] of P) {
      const seat = SEATS[names[pi]]; if (!seat) continue; const c = Math.cos(r), d = Math.sin(r);
      for (const [sx, sz, sy = .43, turn = 0] of seat) { const X = x + sx * c + sz * d, Z = z - sx * d + sz * c; let taken = 0; for (const t of things) if (Math.hypot(t[1] - X, t[3] - Z) < .42) taken |= 1 << (t[6] || 0); s.push([X, Z, r + turn, sy + y, g, taken]); }
    }
    this.seatCache.set(def, s); return s;
  }
  /** Places of the longest queue of a module: [x, z, yaw], the first one at the desk. */
  places(def) {
    if (def.queue) return def.queue; let best = null; for (const a of def.anchors) if (a.t === 'queue' && !(best && (best.n || 1) >= (a.n || 1))) best = a; if (!best) return def.queue = [];
    const gap = best.gap || .86, s = Math.sin(best.r || 0), c = Math.cos(best.r || 0); return def.queue = Array.from({ length: best.n || 1 }, (_, i) => [best.p[0] - s * gap * i, best.p[2] - c * gap * i, best.r || 0]);
  }
  /** Decide who is in a cell. Pure function of the seed and the place. */
  plan(c) {
    const r = rng(hash(this.world.seed, c.cx, c.cz, 101)), out = [], A = c.def.anchors, near0 = Math.abs(c.cx) + Math.abs(c.cz) < 2, shop = A.find(a => a.t === 'exchange'), stands = A.filter(a => a.t === 'stand' && !(shop && Math.hypot(a.p[0] - shop.p[0], a.p[2] - shop.p[2]) < 4.2)),                       // nobody is ever seen at the exchange
       queue = this.places(c.def), seats = this.seats(c.def).filter(s => c.dress >> s[4] & 1 && !(c.dress & s[5]));
    const take = arr => arr.splice(r.int(0, arr.length - 1), 1)[0], sit = n => { while (n-- > 0 && seats.length) { const s = take(seats); for (let i = seats.length - 1; i >= 0; i--) if (Math.hypot(seats[i][0] - s[0], seats[i][1] - s[1]) < .7) seats.splice(i, 1); out.push({ role: 'sitter', x: s[0], z: s[1], yaw: s[2], y: s[3] }); } };
    const stand = n => { while (n-- > 0 && stands.length) { const a = take(stands); out.push({ role: 'stander', x: a.p[0], z: a.p[2], yaw: a.r, at: a.look || null }); } }, walk = n => { while (n-- > 0) out.push({ role: 'walker', x: r.range(-9, 9), z: r.pick([-1, 1]) * r.range(2.75, 3.7), dir: r.pick([-1, 1]), freezer: r.chance(near0 ? 0 : .72) }); }, line = n => { const q = queue.slice(0, n); q.forEach((a, i) => out.push({ role: 'queuer', x: a[0], z: a[1], yaw: a[2], i, spots: q })); };
    switch (c.name) {
      case 'gate_a': case 'gate_b': {
        for (const f of A) if (f.t === 'fids' && screenFor({ i: c.cx, row: Math.round(c.cz / 4), seed: this.world.seed }, f.n ?? 0).mode === 'cursor') { const x = f.p[0] + Math.sin(f.r) * 3.2, z = f.p[2] + Math.cos(f.r) * 3.2, q = this.world.toWorld(c, x, z, [0, 0]); if (this.world.clearance(q[0], q[1]) > .5) out.push({ role: 'stander', x, z, yaw: f.r + Math.PI, at: 'board' }); }
        const busy = r(); if (near0) { sit(2); stand(1); walk(1); break; } if (busy < .16) break; if (queue.length > 2 && busy < .32) { line(5); stand(1); break; } sit(r.int(0, 2)); stand(r.int(busy > .8 ? 1 : 0, 2)); if (r.chance(.46)) walk(1); break; }
      case 'transit': if (r.chance(.24)) break; if (r.chance(.62)) out.push({ role: 'rider', x: r.range(-7, 7), z: 0, dir: 1 }); stand(r.int(0, 1)); if (r.chance(.5)) walk(1); break;
      case 'junction': stand(r.int(2, 3)); sit(r.int(0, 1)); if (r.chance(.6)) walk(1); break;
      case 'hub': stand(4); sit(1); break;
      case 'dutyfree': stand(3); break;
      case 'security': line(5); stand(2); break;
      case 'baggage': stand(4); sit(1); break;
      case 'lounge': sit(4); stand(1); break;
      case 'gate_inf': sit(6); line(5); stand(2); break;
      case 'jetway': stand(1); break;
      default: return out;
    }
    out.forEach((p, k) => { p.k = k; p.h = hash(this.world.seed, c.cx, c.cz, 200 + k); }); return out;
  }
  attach(c) {
    if (!this.enabled) return; const here = [], w = this.world, o = [0, 0]; this.cells.set(c.key, here); if (this.stage >= 5 && PLAIN.has(c.name)) { this.guard(c, here); return; }
    for (const p of this.plan(c)) {
      if (this.list.length >= this.max && !['hub', 'baggage', 'gate_inf', 'security', 'lounge'].includes(c.name)) break;
      w.toWorld(c, p.x, p.z, o); if ((this.keep && Math.hypot(o[0] - this.keep.x, o[1] - this.keep.z) < 3) || (w.solid && w.solid(o[0], o[1]) < .45)) continue;                       // the car is there, or belongs there
      const t = this.enter(p.role, p.h, c, p, o[0], o[1]); if (!t) continue; t.yaw = t.home = p.yaw === undefined ? 0 : p.yaw + c.rot; t.o.position.y = 0; here.push(t);
      if (p.role === 'walker') { t.dir = p.dir; t.lane = o[1]; t.row = Math.round(o[1] / 96) * 96; t.yaw = t.dir > 0 ? Math.PI / 2 : -Math.PI / 2; t.freezer = p.freezer; t.pace = .5 + .42 * hash01(p.h, 3); }
      if (p.role === 'rider') { t.dir = p.dir; t.row = Math.round(o[1] / 96) * 96; t.pace = .62; t.freezer = false; }
      if (p.role === 'queuer') { t.i = p.i; t.spots = p.spots.map(a => { w.toWorld(c, a[0], a[1], o); return [o[0], o[1], a[2] + c.rot]; }); t.cellKey = c.key; }
      if (p.role === 'sitter') t.h.seat = p.y; t.at = p.at; this.pose(t); if (p.role === 'walker') { t.moving = true; t.h.walk(t.pace, { fade: 0, time: hash01(p.h, 6) * 1.2 }); if (t.freezer) { t.awake = false; t.h.setFrozen(true); } } this.put(t); this.light(t, true);
    }
  }
  detach(c) { const here = this.cells.get(c.key); if (!here) return; this.cells.delete(c.key); for (const t of here.slice()) if (t.role === 'walker' || t.role === 'rider') { const h = this.world.cellAt(t.x, t.z); if (h && h !== c && this.cells.has(h.key)) { this.cells.get(h.key).push(t); t.cell = h; continue; } this.leave(t); } else this.leave(t); }

  /** Bring a person into the world: from those who have just left, if possible, in the same clothes and with their own things. */
  enter(role, h, c, spec, x, z) {
    if (!this.cast.length) return null;
    const near = new Set(); for (const t of this.list) if (Math.hypot(t.x - x, t.z - z) < 70) near.add(t.who); const cast = this.cast.filter(id => id !== COMPANION && !near.has(id)), who = role === 'companion' && this.cast.includes(COMPANION) ? COMPANION : cast.length ? cast[h % cast.length] : this.cast[h % this.cast.length], look = dress(role, who, h, this.has), P = this.pool;
    let k = P.findIndex(t => t.key === look.key), t = null; if (k < 0) k = P.findIndex(t => t.who === who); if (k >= 0) { t = P.splice(k, 1)[0]; if (t.key !== look.key) t.h.setAccessories(look.list); }
    else { while (P.length && !this.people.free.length) P.shift().h.dispose(); if (!this.people.free.length) return null; t = new Traveller(role, this.people.create(who, { seed: h, accessories: look.list })); t.h.onFoot = foot => this.step(t, foot); }
    Object.assign(t, { role, key: look.key, who, kit: look, cell: c, h0: h, x, z, v: 0, want: 0, lane: z, eager: hash01(h, 9), offset: (hash01(h, 10) - .5) * .3, noticed: false, unseen: 9, stuck: 0, wait: 0, stare: 0, shy: 0, gaze: 0, awake: true, tracking: false, freezer: false, moving: false, gone: false, after: false, asked: null, at: null }); t.h.setTint(look.tint); this.group.add(t.o); this.list.push(t); return t;
  }
  leave(t) { const i = this.list.indexOf(t); if (i < 0) return; this.list.splice(i, 1); t.roll?.stop(.05); t.roll = null; t.h.lookAt(null); t.h.setFrozen(false); this.group.remove(t.o); this.pool.push(t); t.gone = true; }
  clear() { for (const t of this.list.slice()) this.leave(t); this.cells.clear(); this.companion = null; this.trail.length = 0; this.gathered.length = 0; this.jolt = null; this.noticed = 0; this.met.clear(); this.focus = null; this.stage = 0; this.target = null; }

  /** The clip that fits what somebody is doing. */
  pose(t, fade = 0) { t.h.play(t.kit.clip, { fade, time: fade ? null : hash01(t.h0, 6) * 9 }); }
  put(t) { t.o.position.x = t.x; t.o.position.z = t.z; t.o.rotation.y = t.yaw; t.o.updateMatrixWorld(true); }
  step(t, foot) { if (this.audio && t.dist < 26 && t.awake) { this._v.set(t.x, 0, t.z); this.audio.npcStep(this._v, Math.abs(t.z - Math.round(t.z / 96) * 96) > 5.2 ? 'carpet' : 'terrazzo', .5 * (.7 + .3 * t.v)); } }

  /** Light where the person stands, spread over frames; near ones more often. */
  light(t, now = false) {
    if (!now && (this.frame + (t.h0 & 15)) % (t.dist < 14 ? 4 : t.dist < 40 ? 9 : 24)) return; this.world.ambientAt(t.x, t.role === 'sitter' ? .9 : 1.25, t.z, t.amb0); const k = now ? 1 : t.dist < 14 ? .5 : .8; for (let i = 0; i < 18; i++) t.amb[i] += (t.amb0[i] - t.amb[i]) * k; t.h.setLighting(t.amb, this.shared.uPt.value, this.shared.uPtCol.value);
  }

  // ------------------------------------------------------------------ every frame
  /** @param s { camera, player: Vector3 on the floor, stage 0..5, target: Vector3|null, machine: Vector3 } */
  update(dt, s) {
    this.time += dt; this.frame++; this.stage = s.stage; this.target = s.target; const cam = s.camera, e = cam.matrixWorld.elements, P = s.player, half = Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect); this.fwd.set(-e[8], -e[9], -e[10]); this.cosSeen = Math.cos(Math.min(half + .14, 2.6)); this.cx = e[12]; this.cy = e[13]; this.cz = e[14]; let frozen = 0, near = 0;
    this.remember(P); this.people.begin(cam);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const t = this.list[i]; let dx = t.x - this.cx, dy = (t.role === 'sitter' ? .85 : 1.2) - this.cy, dz = t.z - this.cz; const d3 = Math.hypot(dx, dy, dz) || 1; t.dist = Math.hypot(t.x - P.x, t.z - P.z); t.cos = (dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z) / d3; const flat = Math.hypot(dx, dz) || 1, fl = Math.hypot(this.fwd.x, this.fwd.z) || 1; t.flat = (dx * this.fwd.x + dz * this.fwd.z) / (flat * fl); t.seen = t.flat > this.cosSeen && t.dist < 150; t.unseen = t.seen ? 0 : t.unseen + dt; t.o.visible = true;
      if (t.dist < 24) near++; if (!(this.car && this.aside(t, dt))) this.act[t.role](t, dt, s); if (this.world.solid && t.role !== 'sitter' && t.role !== 'rider') this.clear_(t); if (t.gone) continue; if (!t.awake && t.dist < 24) frozen++;
      this.attend(t, dt, s); this.light(t); this.put(t); t.h.update(dt, cam, true);
    }
    if (s.stage >= 2 && s.stage < 5 && !this.focus) this.follow(dt, s); this.frozenCrowd += ((near ? Math.min(1, frozen / 1.5) : 0) - this.frozenCrowd) * Math.min(1, dt * 2.5);
  }

  /** Eyes and heads. The delay is what makes it unpleasant. */
  attend(t, dt, s) {
    if (this.focus) { t.look.lerp(this.focus, Math.min(1, dt * .8)); t.h.lookAt(t.look, { head: 1, eyes: 1, torso: .3, speed: .6 }); return; }
    const dx = this.cx - t.x, dz = this.cz - t.z, front = Math.cos(wrap(Math.atan2(dx, dz) - t.yaw)), all = this.jolt && this.time > this.jolt.from + t.eager * .8 && this.time < this.jolt.to + t.eager, eager = t.role === 'companion' ? 1 : (.16 + .17 * s.stage) * (t.role === 'walker' ? .6 : 1), want = all ? t.dist < 60 && front > -.35 : t.dist < (t.role === 'companion' ? 40 : 5.5 + 2 * s.stage) && front > -.25 && t.eager < eager && t.awake && !(t.shy > 0); if (t.shy > 0) t.shy -= dt;
    if (want && !t.tracking) { t.tracking = true; t.look.set(t.x + Math.sin(t.yaw) * 6, 1.55, t.z + Math.cos(t.yaw) * 6); } else if (!want && t.tracking) { t.tracking = false; t.h.lookAt(t.asked || null, { head: .6, eyes: 1, torso: 0, speed: .5 }); }
    if (!t.tracking) { if (t.asked) t.h.lookAt(t.asked, { head: .7, eyes: 1, torso: 0, speed: .7 }); return; }
    this._v.set(this.cx, this.cy, this.cz); t.look.lerp(this._v, 1 - Math.exp(-dt * (1.1 + .25 * s.stage))); t.h.lookAt(t.look, { head: .92, eyes: 1, torso: s.stage >= 3 ? .35 : .12, speed: .9 });
    if (!t.noticed && t.seen && t.dist < 12) { t.noticed = true; if (!this.met.has(t.h0)) { this.met.add(t.h0); this.noticed++; } }
    // held in the middle of the picture for a while, some of them look away first
    t.stare = t.cos > .985 ? t.stare + dt : 0; if (t.stare > 2.6 + 3 * t.eager && t.role !== 'companion') { t.shy = 6 + 9 * t.eager; t.stare = 0; }
  }
  /** Something has been picked up: after a moment, everybody looks. */
  startle(delay, seconds) { this.jolt = { from: this.time + delay, to: this.time + delay + seconds }; }
  /** Turn while nobody looks. */
  turn(t, yaw, after = 1.2) { if (t.unseen > after && t.dist > 3 && Math.abs(wrap(yaw - t.yaw)) > .12) { t.yaw = wrap(yaw); this.light(t, true); } }
  /** Heading along the building towards the nearest crystal, or the way somebody already faces when there is none. */
  bearing(t) { if (!this.target) return t.home; const r = this.world.route(t.x, t.z, this.target.x, this.target.z, this._r); return Math.atan2(r[0], r[1]) + t.offset; }

  stander(t) { if (this.focus) return this.swing(t); this.turn(t, t.at === 'board' && t.unseen < 14 ? t.home : this.bearing(t)); }
  swing(t) { const y = Math.atan2(this.focus.x - t.x, this.focus.z - t.z); if (!t.seen) t.yaw = y; else t.yaw += clamp(wrap(y - t.yaw), -.5, .5) * .02; }
  queuer(t, dt) {
    if (this.focus) return this.swing(t); t.wait -= dt; const spot = t.spots[t.i]; if (t.i === 0 && t.wait < -14 - 16 * t.eager && t.unseen > 1.5) { const all = this.list.filter(q => q.role === 'queuer' && q.cellKey === t.cellKey); if (all.every(q => q.unseen > 1.2)) { for (const q of all) { q.i = (q.i + all.length - 1) % all.length; const n = q.spots[q.i]; q.x = n[0]; q.z = n[1]; q.yaw = n[2]; q.wait = 0; } } }
    else if (spot) t.yaw = spot[2] + t.offset * .4;
  }
  rider(t, dt) {
    const f = this.flowAt?.(t.x, t.z, this._f); if (f && (f[0] || f[1])) { t.x += f[0] * dt; t.z += f[1] * dt; t.dir = Math.sign(f[0]) || t.dir; if (t.moving) { t.moving = false; this.pose(t, .35); } t.yaw += wrap((t.dir > 0 ? Math.PI / 2 : -Math.PI / 2) - t.yaw) * Math.min(1, dt * 2); t.v = 0; return; }
    if (!t.lane || Math.abs(t.lane - t.row) < .1) t.lane = t.z; this.walker(t, dt);                                             // the belt has ended: walk on
  }
  walker(t, dt) {
    const w = this.world; if (this.focus) { this.halt(t); return this.swing(t); }
    if (t.freezer) {                                                // only moves while you look straight at them
      const size = Math.atan2(.4, t.dist), lim = Math.cos((t.awake ? .27 : .16) + size), looked = t.cos > lim; t.gaze = looked ? (t.gaze || 0) + dt : 0; const awake = looked && t.gaze > .09;
      if (awake !== t.awake) { t.awake = awake; t.h.setFrozen(!awake); if (!awake) t.roll?.set({ rate: 0 }); } if (!awake) { t.v = 0; return; }
    }
    const near = t.dist < 1.7 && ((this.cx - t.x) * t.dir > -.2); if (near || t.wait > 0) { t.wait -= dt; this.halt(t); if (!near && t.wait <= 0 && t.after) { t.dir = -t.dir; t.after = false; } return; }
    const ahead = w.cellAt(t.x + t.dir * 3, t.row); if (!ahead || !PLAIN.has(ahead.name) || t.stuck > 1.6) { t.stuck = 0; t.wait = 4 + 9 * hash01(t.h0, Math.floor(this.time)); t.after = true; return; }
    // steer: along the hall, back to the own lane, away from whatever is in the way
    let vx = t.dir, vz = clamp((t.lane + Math.sin(this.time * .11 + t.h0 % 7) * .5 - t.z) * .5, -.45, .45); const px = t.x + vx * .85, pz = t.z + vz * .85, c = w.clearance(px, pz);
    if (c < .62) { const g = .12, gx = w.clearance(px + g, pz) - w.clearance(px - g, pz), gz = w.clearance(px, pz + g) - w.clearance(px, pz - g), k = (.62 - c) * 5; vx += gx * k * 2; vz += gz * k * 4 + (Math.abs(gz) < .01 ? (t.h0 & 1 ? .5 : -.5) * k : 0); }
    for (const q of this.list) if (q !== t && Math.abs(q.x - t.x) < 1.4 && Math.abs(q.z - t.z) < .8 && (q.x - t.x) * t.dir > 0) vz += (t.z >= q.z ? 1 : -1) * .7;
    const l = Math.hypot(vx, vz) || 1, sp = t.v += (t.pace - t.v) * Math.min(1, dt * 1.8), nx = t.x + vx / l * sp * dt, nz = t.z + vz / l * sp * dt; if (w.clearance(nx, nz) > .3) { t.x = nx; t.z = nz; t.stuck = Math.max(0, t.stuck - dt); } else t.stuck += dt;
    t.h.walk(Math.max(.25, sp), t.moving ? undefined : { fade: .35 }); t.moving = true; t.yaw += wrap(Math.atan2(vx, vz) - t.yaw) * Math.min(1, dt * 2.6);
    if (t.kit.rolls && this.audio && t.dist < 22) { t.roll ||= this.audio.loop('bag' + t.h0, 'rollerbag', { pos: this._v.set(t.x, .1, t.z), gain: .5, rate: 0 }); t.roll?.set({ pos: this._v.set(t.x, .1, t.z), rate: sp }); } else if (t.roll) { t.roll.stop(.2); t.roll = null; }
  }
  /**
   * A car is coming. Nobody runs, nobody is surprised: they have left the way before it is there, and go on standing where they are then.
   * car: { x, z, yaw, v, push: which way somebody would like to go } as in game/car.js. Returns true while somebody is busy with that.
   */
  aside(t, dt) {
    const c = this.car; if (t.role === 'sitter' || t.role === 'rider' || this.focus) return false; const dx = t.x - c.x, dz = t.z - c.z, d2 = dx * dx + dz * dz; if (d2 > 900) { t.goal = null; return false; }
    const way = c.v < -.1 || (c.v < .1 && c.push < 0) ? -1 : 1, s = Math.sin(c.yaw) * way, k = Math.cos(c.yaw) * way, f = dx * s + dz * k, l = dx * k - dz * s, v = Math.max(Math.abs(c.v), c.push ? 1 : 0), danger = v > .3 && f > -2.3 && f < 3.6 + v * 2.1 && Math.abs(l) < 1.5;
    if (danger && !(t.goal && t.sure > 0)) {                       // the nearest place beside the way, or further along it, that one can get to
      let best = null, least = 1e9; for (const r of [1.1, 1.7, 2.4, 3.3, 4.6]) for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, gf = Math.cos(a) * r, gl = Math.sin(a) * r, L = Math.abs(l + gl), x = t.x + s * gf + k * gl, z = t.z + k * gf - s * gl; if (L < 1.62 || (Math.abs(l + gl / 2) < 1.05 && f + gf < 2.2 && Math.sign(l + gl) !== Math.sign(l))) continue; const w = this.world; if (w.open(x, z) < .36 || w.open((x + t.x) / 2, (z + t.z) / 2) < .24 || w.open(t.x + (x - t.x) * .25, t.z + (z - t.z) * .25) < .2) continue; const q = r + (gf < 0 ? 1.2 : 0); if (q < least) { least = q; best = [x, z]; } }
      if (best) { t.goal = best; t.sure = 1.4; } else if (!t.seen || d2 < 2) { for (const l of this.cells.values()) { const i = l.indexOf(t); if (i >= 0) l.splice(i, 1); } this.leave(t); return true; }                                    // somebody who was in the way, and is not any more
      else { t.goal = null; }
    }
    if (!t.goal) return false; t.sure -= dt; const gx = t.goal[0] - t.x, gz = t.goal[1] - t.z, left = Math.hypot(gx, gz); if (left < .12 || (!danger && left < .5) || t.sure < -3) { t.goal = null; this.halt(t); t.lane = t.z; if (t.role === 'stander') t.home = t.yaw; return danger; }
    const sp = t.v += (clamp(left / Math.max(.4, (f - 2.2) / Math.max(v, 1)) * 1.3, .9, 2.8) - t.v) * Math.min(1, dt * 7), q = Math.min(left, sp * dt), nx = t.x + gx / left * q, nz = t.z + gz / left * q; if (this.world.open(nx, nz) > .16) { t.x = nx; t.z = nz; } else { t.goal = null; return true; }
    if (!t.awake) { t.awake = true; t.h.setFrozen(false); } t.h.walk(Math.max(.5, sp), t.moving ? undefined : { fade: .2 }); t.moving = true; t.yaw += wrap(Math.atan2(gx, gz) - t.yaw) * Math.min(1, dt * 8); return true;
  }
  /** Nobody leans on the car, or is brushed by it while they pass. */
  clear_(t) { const S = this.world.solid, d = S(t.x, t.z); if (d > .30) return; const e = .05, gx = S(t.x + e, t.z) - S(t.x - e, t.z), gz = S(t.x, t.z + e) - S(t.x, t.z - e), l = Math.hypot(gx, gz) || 1, q = .30 - d, x = t.x + gx / l * q, z = t.z + gz / l * q; if (this.world.open(x, z) > .1) { t.x = x; t.z = z; } }
  halt(t) { t.v = 0; if (t.moving) { t.moving = false; this.pose(t, .4); } t.roll?.set({ rate: 0 }); }

  // ------------------------------------------------------------------ the one behind you
  remember(P) { const T = this.trail, l = T[T.length - 1]; if (!l || Math.hypot(l[0] - P.x, l[1] - P.z) > .8) { if (l && Math.hypot(l[0] - P.x, l[1] - P.z) > 12) T.length = 0; T.push([P.x, P.z]); if (T.length > 40) T.shift(); } }
  hidden(x, z, y = 1.2) { const dx = x - this.cx, dz = z - this.cz, l = Math.hypot(dx, dz) || 1, f = Math.hypot(this.fwd.x, this.fwd.z) || 1; return (dx * this.fwd.x + dz * this.fwd.z) / (l * f) < this.cosSeen - .05; }
  follow(dt, s) {
    if (this.alone) return; this.quiet -= dt; const t = this.companion; if (t?.gone) this.companion = null; if (this.quiet > 0 || (t && t.unseen < 1.1)) return; const T = this.trail; let far = 0, spot = null;
    for (let i = T.length - 1; i > 0 && far < 19; i--) { far += Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1]); const [x, z] = T[i - 1], d = Math.hypot(x - s.player.x, z - s.player.z); if (far > 13 && d > 9.5 && this.hidden(x, z) && this.world.clearance(x, z) > .42 && !this.list.some(q => q !== t && Math.hypot(q.x - x, q.z - z) < 1)) { spot = [x, z]; break; } }
    if (!spot) return; const yaw = Math.atan2(s.player.x - spot[0], s.player.z - spot[1]); this.quiet = 1.5;
    if (!t) { const n = this.companion = this.enter('companion', hash(this.world.seed, 4242), null, {}, spot[0], spot[1]); if (!n) return; n.yaw = yaw; this.pose(n); this.put(n); this.light(n, true); return; }
    if (Math.hypot(t.x - spot[0], t.z - spot[1]) > 1.5) { t.x = spot[0]; t.z = spot[1]; } t.yaw = yaw; this.light(t, true);
  }

  // ------------------------------------------------------------------ the end
  /** When the light comes back there is nobody left in the hall but one. */
  vanish(x, z, r) { for (const t of this.list.slice()) if (Math.hypot(t.x - x, t.z - z) < r) this.leave(t); this.gathered.length = 0; }
  /** Everybody turns to one point (the Machine, then the opening), or goes back to normal with null. */
  faceAll(pos) { this.focus = pos; if (pos) for (const t of this.list) t.h.setFrozen(false), t.awake = true, t.look.set(t.x + Math.sin(t.yaw) * 5, 1.5, t.z + Math.cos(t.yaw) * 5); }
  /** Passengers come to see you off: they are simply there the next time you turn round. Returns how many are standing. */
  gather(x, z, count = 14) {
    const w = this.world; let n = this.gathered.length; for (let i = 0; i < 40 && n < count; i++) {
      const h = hash(w.seed, 900 + i, n), a = i * 2.39996 + .4, r = 6.6 + 3.2 * hash01(h, 1), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!this.hidden(px, pz) || w.clearance(px, pz) < .45 || this.list.some(q => Math.hypot(q.x - px, q.z - pz) < 1.05)) continue;
      const t = this.enter('stander', h, w.cellAt(px, pz), {}, px, pz); if (!t) break; t.yaw = Math.atan2(x - px, z - pz); t.home = t.yaw; this.pose(t); this.put(t); this.light(t, true); t.look.set(x, 1.5, z); this.gathered.push(t); n++;
    } return n;
  }
  /** With all five found, people line the halls on the way back. */
  guard(c, here) {
    const w = this.world, o = [0, 0]; for (const [x, z] of [[-7.5, -3.5], [-7.5, 3.5], [4.5, -3.5], [4.5, 3.5]]) { if (this.list.length >= this.max) return; w.toWorld(c, x, z, o); if (w.clearance(o[0], o[1]) < .4) continue; const h = hash(w.seed, c.cx, c.cz, Math.round(x * 10), Math.round(z * 10)), t = this.enter('stander', h, c, {}, o[0], o[1]); if (!t) return; t.home = t.yaw = this.bearing(t); this.pose(t); this.put(t); this.light(t, true); here.push(t); }
  }
  dispose() { this.clear(); for (const t of this.pool) t.h.dispose(); this.pool.length = 0; }
}
