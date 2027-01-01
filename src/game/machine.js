// The Machine. It sells what you would only have at home, it is plugged into nothing, and it has been keeping the light on.
//
// Three things happen to it: it waits (lamps with old ballasts, a line of text for whoever comes close), it takes a crystal
// (insert), and when it has all five it stops pretending to be a vending machine (transform). Everything is a function of the
// seconds since something started, so frame rate and pauses do not matter; sounds are cued through onEvent.
import * as THREE from 'three';
import { LAYER } from '../render/pipeline.js';
import { contactMaterial } from '../world/dynamic.js';
import { hash01, rng } from '../core/rng.js';
import { CRYSTALS, CrystalView } from './crystals.js';
import { Gem, LOOK } from './fx_gem.js';
import { Display, flutter } from './fx_display.js';
import { PLACE, DRIFT, PLATE, FLAP, COIL, ITEM, PARTS, GLOW, buildBody, buildPane, bodyMaterials, paneMaterial, crumbs } from './fx_machine.js';
import { Surroundings, acquireNoise, releaseNoise, clamp, lerp, smooth, damp, bump, easeIn, easeOut, easeInOut } from './fx_common.js';

export const WARM = [1, .62, .32];
/** Seconds from insert(), on the marks of the sound `insert`: start both in the same frame. */
export const INSERT = { clunk: .40, motor: .56, motorEnd: 1.86, drop: 1.88, seat: 2.06, bloom: 2.12, count: 2.46, end: 2.66 };
/** Seconds from transform(), the same as the sound `surge`: everything is cut at 6.55 and comes back changed at 6.8. */
export const TRANSFORM = { cracks: [4.15, 5.15, 5.95], cut: 6.55, burst: 6.8, open: 9 };
const MARKS = ['clunk', 'motor', 'drop', 'seat', 'bloom', 'count'], REACH = [.17, .42, 1.25];                                      // how far each crack runs, metres from the blow
const LAMP_OUT = [2.95, 2.45, 1.95, 1.42, .90, .40];                 // from the bottom up; lamp 3 has been dead for years and comes on just for this
const LOOSE = [3.75, 3.95, 4.55, 4.90, 3.45, 2.60, 3.10, 2.80, 3.30, 1.95, 1.70, 2.10, 2.25, 2.42, 4.20], ORBIT = { radius: 1.34, height: 1.58, tilt: 1.22, speed: .085 };
const GAIN = 1.35, GRAVITY = 9.81, DEAD = .30;                                    // what reaches the shelf under the broken lamp from everywhere else

const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _e = new THREE.Euler();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export class Machine {
  constructor({ lib, shared, renderer }) {
    const v = x => ({ value: x }), group = this.group = new THREE.Group(); group.name = 'machine'; this.lib = lib; this.renderer = renderer; this.onEvent = null; this.room = new Surroundings(lib); this.display = new Display(); this.matrix = new THREE.Matrix4();
    const body = buildBody(lib), pane = buildPane(lib); this.rest = body.rest; this.counts = { body: body.triangles, pane: pane?.triangles || 0, shards: pane?.count || 0 }; const four = () => Array.from({ length: PARTS }, () => new THREE.Vector4(0, 0, 0, 1));
    this.u = { uPartQ: v(four()), uPartP: v(four()), uGlow: v(new Array(GLOW.COUNT).fill(0)), uLamp: v(new Array(7).fill(1)), uCorner: v(1), uBright: v(body.bright * GAIN), uWarm: v(new THREE.Vector3(1.0, .70, .40)), uRing: v(Array.from({ length: 5 }, () => new THREE.Vector3())), uClimb: v(new THREE.Vector4(0, 0, .05, 0)), uClimbCol: v(new THREE.Vector3()), uScreen: v(1), uHead: v(1), uPure: v(0), uSelf: v(new THREE.Vector3()), tDots: v(this.display.texture) };
    this.g = { uCrack: v(0), uBurst: v(-1), uInner: v(1), uLeak: v(0), uWarm: this.u.uWarm, uCalm: v(0) }; const mats = bodyMaterials(shared, this.room, this.u); this.mats = [mats.world, mats.mirror]; this.geos = [body.geometry];
    const mesh = (geo, mat, layer, order = 0) => { const m = new THREE.Mesh(geo, mat); m.layers.set(layer); m.renderOrder = order; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; group.add(m); return m; };
    this.moved = [mesh(body.geometry, mats.world, LAYER.WORLD), mesh(body.geometry, mats.mirror, LAYER.MIRROR)];
    if (pane) { const m = paneMaterial(shared, this.room, this.g, acquireNoise()); this.mats.push(m); this.geos.push(pane.geometry); this.moved.push(this.pane = mesh(pane.geometry, m, LAYER.GLASS, 4)); const c = crumbs(shared, this.g); this.mats.push(c.material); this.geos.push(c.geometry); this.moved.push(this.crumbs = mesh(c.geometry, c.material, LAYER.GLASS, 5)); }
    const foot = new THREE.PlaneGeometry(.98, .82).rotateX(-Math.PI / 2).translate(0, .024, 0); this.geos.push(foot); this.contact = mesh(foot, contactMaterial, LAYER.CONTACT); this.moved.push(this.contact);
    // one stone per socket, and the crystals on their way there: all made now, so nothing has to be built while somebody is watching
    this.stones = CRYSTALS.map(({ id, color }) => { const L = LOOK[id], g = new Gem({ lib, shared }, `crystal_socketed_${id}`, color, { ...L, sigma: L.sigma.map(s => s * 2.2), core: [.0135, .0135, .0085, 120], body: [L.body[0] * .5, .16, .4], frost: L.frost * .5, steps: 5 }, { kind: 5, mirror: false, order: 8, room: this.room }); group.add(g.group); g.visible = false; return g; });
    this.flyers = CRYSTALS.map(({ id }) => { const c = new CrystalView(id, { lib, shared, room: this.room }); c.frame = new THREE.Matrix4(); c.object.visible = false; group.add(c.object); return c; });
    this.light = { pos: new THREE.Vector3(), color: new THREE.Vector3(), radius: 8 }; /** Where its mechanism is, for sounds. */ this.slot = new THREE.Vector3(); this.mix = new THREE.Vector3(); /** Colour of the hub's baked "special" light: world.special.hub = machine.special, once. */ this.special = new Float32Array(3); this.plan(); this.reset();
  }
  /** Where every plate goes once it is free: the casing keeps its order and becomes a ring, high in front and low behind. */
  plan() {
    const r = rng(71), faces = [-.8, .8, 0, 0, 0, -Math.PI / 2, -Math.PI / 2, Math.PI / 2, Math.PI / 2, 0, 0, Math.PI, Math.PI, Math.PI, 0], sizes = DRIFT.map((_, i) => { const g = this.lib.prop(`machine_plate_${String(i).padStart(2, '0')}`); if (!g) return [1, 1]; const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let k = 0; k < g.count * 3; k++) { lo[k % 3] = Math.min(lo[k % 3], g.p[k]); hi[k % 3] = Math.max(hi[k % 3], g.p[k]); } return [Math.hypot(hi[0] - lo[0], hi[2] - lo[2]), hi[1] - lo[1]]; });
    this.plates = DRIFT.map((d, i) => { const c = this.rest[PLATE + i], l = Math.hypot(...d); return { c, d: d.map(x => x / l), a: Math.atan2(c[0], c[2]), rad: Math.hypot(c[0], c[2]), face: faces[i], roll: sizes[i][1] > sizes[i][0] * 1.35 ? Math.PI / 2 * (r() > .5 ? 1 : -1) : 0, axis: new THREE.Vector3(r() - .5, r() - .5, r() - .5).normalize(), s: [r(), r(), r(), r()], cap: i === 9 || i === 10 }; });
    const ring = this.plates.filter(p => !p.cap).sort((p, q) => p.a - q.a || p.c[1] - q.c[1]); ring.forEach((p, i) => { p.slot = (i + .5) / ring.length * Math.PI * 2 - Math.PI; p.odd = i % 2 ? 1 : -1; });
  }
  reset() {
    this.inserted = [false, false, false, false, false]; this.carried = [false, false, false, false, false]; this.count = 0; this.job = null; this.end = null; this.clock = 0; this.ring = [0, 0, 0, 0, 0]; this.glow = [0, 0, 0, 0, 0]; this.sway = 0; this.swayV = 0; this.hop = 0; this.hopV = 0; this.swing = 0; this.swingV = 0; this.joy = 0; this.level = 1; this.drained = 0; this.near = 0; this.leave = false; this.climb = { t: 9, id: 0 };
    this.stones.forEach(s => { s.visible = false; }); this.flyers.forEach(f => { f.object.visible = false; }); for (let i = 0; i < PARTS; i++) this.pose(i, this.rest[i][0], this.rest[i][1], this.rest[i][2]); this.g.uCrack.value = 0; this.g.uBurst.value = -1; this.u.uPure.value = 0; this.u.uClimb.value.y = 0; this.u.uScreen.value = 1; this.display.reset();
  }
  pose(part, x, y, z, q = null) { this.u.uPartP.value[part].set(x, y, z, 0); const o = this.u.uPartQ.value[part]; if (q) o.set(q.x, q.y, q.z, q.w); else o.set(0, 0, 0, 1); }
  emit(name, data) { this.onEvent?.(name, data); }
  /** World position of a point of the Machine. */
  toWorld(x, y, z, out = new THREE.Vector3()) { return out.set(x, y, z).applyMatrix4(this.matrix); }
  /** Where crystal `id` belongs, for prompts and hands. */
  socket(id, out) { return this.toWorld(PLACE.socketX, PLACE.socketY[id], PLACE.socketZ, out); }
  /** Something is going on that must not be interrupted. */
  get moving() { return !!this.job || (!!this.end && this.end.t < TRANSFORM.open); }
  get transformed() { return !!this.end && this.end.t >= TRANSFORM.open; }

  /** What has been given so far, and what the player carries. Takes effect at once, except for a crystal that is just being inserted. */
  setState({ inserted = this.inserted, carried = this.carried }) {
    for (let k = 0; k < 5; k++) { this.carried[k] = !!carried[k]; if (this.job?.id === k || this.inserted[k] === !!inserted[k]) continue; this.inserted[k] = !!inserted[k]; this.stones[k].visible = this.inserted[k]; this.ring[k] = this.glow[k] = this.inserted[k] ? 1 : 0; this.settle(k, this.inserted[k]); }
    this.count = this.inserted.filter(Boolean).length; if (!this.job) this.display.set(this.count, true);
  }
  /** Product k: still on its shelf, or long since in the tray. */
  settle(k, sold) { const r = this.rest[ITEM + k]; if (sold) { _q.setFromEuler(_e.set(1.35 - .3 * k, .4 * k, .2)); this.pose(ITEM + k, r[0], PLACE.trayY + .04, PLACE.fallZ - .03, _q); } else this.pose(ITEM + k, ...r); this.pose(COIL + k, ...this.rest[COIL + k]); }

  /** Standing within arm's length of the front and looking at it. */
  canInteract(camera) {
    if (this.end || this.job) return false; _v.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_m.copy(this.matrix).invert()); if (_v.z < .5) return false; _w.set(clamp(_v.x, -.45, .45), clamp(_v.y, .9, 1.6), PLACE.socketZ).sub(_v); const d = _w.length(); if (d > 2.1) return false;
    const e = camera.matrixWorld.elements; _a.set(-e[8], -e[9], -e[10]).transformDirection(_m); return _a.dot(_w) / d > .82;
  }
  /** Give it crystal `id`. @param from world position of the hand; the crystal starts there. Returns the seconds until it is free again. */
  insert(id, from) {
    if (this.job) this.finish(); const f = this.flyers[id]; f.reset(); f.object.visible = true; this.inserted[id] = true; this.carried[id] = false; this.count = this.inserted.filter(Boolean).length; this.job = { id, t: 0, from: from.clone(), fired: 0, turn: 0, spin: 0 }; this.glow[id] = 0; this.ring[id] = 0; this.emit('fly', { id, pos: from }); return INSERT.end;
  }
  /** All five are in. Nine seconds later there is a way out. */
  transform() { if (this.job) this.finish(); if (!this.end) { this.end = { t: 0, fired: 0, phase: 0 }; this.display.say('THANK YOU', 3.4); this.emit('surge', { pos: this.toWorld(0, 1.2, .5) }); } return TRANSFORM.open; }
  /** Straight to the end state, for loading a finished game. */
  skip() { this.setState({ inserted: [1, 1, 1, 1, 1] }); this.end = { t: TRANSFORM.open + 8, fired: 99, phase: 0 }; this.g.uCrack.value = 2; this.g.uBurst.value = 12; }
  finish() { const { id } = this.job; this.job = null; this.flyers[id].object.visible = false; this.stones[id].visible = true; this.settle(id, true); this.display.set(this.count); this.ring[id] = this.glow[id] = 1; }
  /** Reflections and hall light. Call every frame or every few; it paces itself. */
  relight(world, force) { this.room.relight(world, _v.setFromMatrixPosition(this.group.matrixWorld), .5, 1.6, force, 1.3); }
  /** Make everything visible that can ever be seen, so that one hidden frame compiles and uploads it all. */
  warm(on) { if (this.crumbs) this.crumbs.visible = on || this.g.uBurst.value >= 0; this.stones.forEach((s, k) => { s.visible = on || this.inserted[k]; }); this.flyers.forEach(f => { f.object.visible = on; if (on) { f.frame.copy(this.matrix).multiply(_m.makeTranslation(0, 1, .8)); f.update(0, 0); } }); }

  /** @param ctx { player: Vector3 on the floor, camera, reduceFlashing, world } with a world given it keeps its reflections up to date by itself */
  update(t, dt, { player = null, camera = null, reduceFlashing = false, world = null } = {}) {
    if (world) this.relight(world);
    const calm = reduceFlashing, u = this.u, G = u.uGlow.value, lamp = u.uLamp.value; this.clock += dt; this.group.updateWorldMatrix(true, false);
    if (player) { _v.copy(player).applyMatrix4(_m.copy(this.group.matrixWorld).invert()); this.near = _v.z > 0 && Math.hypot(_v.x, _v.z - .4) < 3.4 ? 1 : 0; }
    // ---- waiting: every lamp has a ballast, and every ballast has its own opinion
    let level = 0; for (let i = 0; i < 6; i++) { lamp[i] = i === PLACE.deadLamp + 1 ? DEAD : flutter(t, i + 3); level += lamp[i] / 5; } u.uCorner.value = flutter(t, 11); G[GLOW.LENS] = .95 * flutter(t, 17); G[GLOW.LETTERS] = 1.2 * flutter(t, 19); G[GLOW.GOODS] = 1; u.uScreen.value = 1; u.uPure.value = 0; this.shake = 0;
    const carrying = this.carried.reduce((n, c, k) => n + (c && !this.inserted[k] ? 1 : 0), 0);
    for (let k = 0; k < 5; k++) { const wants = this.carried[k] && !this.inserted[k] ? .75 + .55 * Math.sin(t * 2.6 - k * .4) : 0; this.ring[k] = this.inserted[k] && this.job?.id !== k ? damp(this.ring[k], 1, 5, dt) : this.ring[k]; G[GLOW.RING + k] = .42 + wants * .9 + this.ring[k] * 1.4; }
    if (this.job) this.inserting(t, dt, calm);
    // light climbs the panel from a new stone to the count, and takes its time to fade
    const C = u.uClimb.value, up = this.climb; if (up.t < 1.4) { const k = easeInOut(up.t / (INSERT.count - INSERT.bloom)); C.set(lerp(PLACE.socketY[up.id], 1.64, k), (calm ? .5 : 1.5) * smooth(0, .07, up.t) * (1 - smooth(.34, 1.4, up.t)), .045 + .03 * k, 0); u.uClimbCol.value.fromArray(CRYSTALS[up.id].color); up.t += dt; } else C.y = 0;
    this.joy *= Math.exp(-dt * 1.1); for (let i = 0; i < 6; i++) lamp[i] *= 1 + this.joy * .35; u.uCorner.value *= 1 + this.joy * .3;
    let tint = 0, power = 1; if (this.end) { const o = this.ending(t, dt, calm); level = o.x; tint = o.y; power = o.z; }
    const dim = this.dim ?? 1; if (dim < 1) { level *= dim; power *= dim; for (let i = 0; i < 6; i++) lamp[i] *= dim; u.uCorner.value *= dim; u.uScreen.value *= dim; for (const k of [GLOW.LENS, GLOW.LETTERS, GLOW.GOODS]) G[k] *= dim; for (let k = 0; k < 5; k++) G[GLOW.RING + k] *= dim; }          // somebody has turned the building off
    // ---- a heavy thing on four small feet
    const steps = Math.max(1, Math.ceil(dt / .008)), h = dt / steps; for (let i = 0; i < steps; i++) { this.swayV += (-this.sway * 1500 - this.swayV * 11) * h; this.sway += this.swayV * h; this.hopV += (-this.hop * 2600 - this.hopV * 20) * h; this.hop += this.hopV * h; this.swingV += (-this.swing * 90 - this.swingV * 3.2) * h; this.swing = Math.max(0, this.swing + this.swingV * h); if (this.swing === 0) this.swingV = Math.abs(this.swingV) * .25; }
    const j = this.shake; _q.setFromEuler(_e.set(-this.sway + j * (hash01(Math.floor(t * 48), 1) - .5) * .004, 0, j * (hash01(Math.floor(t * 41), 2) - .5) * .005)); _n.compose(_v.set(j * (hash01(Math.floor(t * 53), 3) - .5) * .003, this.hop + j * Math.abs(hash01(Math.floor(t * 37), 4) - .5) * .002, -this.sway * .4), _q, _one); this.matrix.multiplyMatrices(this.group.matrixWorld, _n);
    lamp[6] = level; for (const m of this.moved) m.matrixWorld.copy(this.matrix); this.contact.matrixWorld.copy(this.group.matrixWorld); if (!this.end) { _q.setFromAxisAngle(X, this.swing); this.pose(FLAP, 0, PLACE.flap[0], PLACE.flap[1], _q); }
    // ---- stones and their light on the panel
    const cam = camera ? _w.setFromMatrixPosition(camera.matrixWorld).distanceTo(this.socket(2, _a)) : 2; for (let k = 0; k < 5; k++) {
      const s = this.stones[k], c = CRYSTALS[k].color; u.uRing.value[k].fromArray(c).multiplyScalar(.16 * G[GLOW.RING + k] + .55 * this.glow[k]); if (!s.visible) continue; const out = this.job?.id === k ? this.job.out : 0, twist = this.job?.id === k ? this.job.twist : 0; s.place(_m.multiplyMatrices(this.matrix, _n.compose(_v.set(PLACE.socketX, PLACE.socketY[k], PLACE.socketZ + out), _q.setFromAxisAngle(Z, twist), _one))); s.u.uGlow.value = this.glow[k] * (1 + .16 * Math.sin(t * (1.1 + k * .23) + k)) + .05 * clamp(this.level * 3); s.detail(cam);
    }
    u.uHead.value = G[GLOW.LENS]; this.room.update(_v.setFromMatrixPosition(this.matrix)); this.g.uInner.value = Math.max(level * 1.1, u.uPure.value * 4); this.g.uCalm.value = calm ? 1 : 0; if (this.crumbs) this.crumbs.visible = this.g.uBurst.value >= 0; this.display.update(dt, { near: this.near, carrying });
    // ---- what it does to the room
    const L = this.light, I = (.42 * level + .10 * this.joy) * power; this.toWorld(-.12, 1.14, .46, L.pos); this.toWorld(PLACE.socketX, 1.05, PLACE.socketZ, this.slot); u.uSelf.value.copy(L.pos); L.color.set(WARM[0], lerp(WARM[1], .80, tint), lerp(WARM[2], .58, tint)).multiplyScalar(I); if (this.job && this.joy > .01) { const c = CRYSTALS[this.job.id].color; L.color.x += c[0] * this.joy * .28; L.color.y += c[1] * this.joy * .28; L.color.z += c[2] * this.joy * .28; } L.radius = 8 + 4 * clamp(power - 1); const S = this.special, k = level * lerp(1, power, .5); S[0] = WARM[0] * k; S[1] = lerp(WARM[1], .80, tint) * k; S[2] = lerp(WARM[2], .58, tint) * k; this.level = level;
  }

  // ------------------------------------------------------------------ one crystal
  inserting(t, dt, calm) {
    const J = this.job, { id } = J, T = J.t += dt, f = this.flyers[id], c = CRYSTALS[id].color, y = PLACE.socketY[id];
    while (J.fired < MARKS.length && T >= INSERT[MARKS[J.fired]]) this.cue(MARKS[J.fired++], J);
    // ---- through the air: out of the hand, a slow arc, then tip first into the brass
    if (T < INSERT.clunk + .05) {
      const go = easeInOut(T / .33), push = easeIn((T - .29) / .11, 2), swell = smooth(.12, .38, T), v = 1 - go; this.toWorld(PLACE.socketX, y, PLACE.socketZ + lerp(.085, -.010, push), _b); this.toWorld(PLACE.socketX * .6, lerp(J.from.y, y, .5) + .14, PLACE.socketZ + .42, _a);
      _w.set(0, 0, 0).addScaledVector(J.from, v * v).addScaledVector(_a, 2 * v * go).addScaledVector(_b, go * go); J.spin += dt * (9 - 8 * go) * (id === 4 ? -1 : 1); const aim = smooth(.05, .29, T); _q.setFromAxisAngle(Y, J.spin * (1 - aim)); _r.setFromAxisAngle(X, -Math.PI / 2); _s.setFromRotationMatrix(this.matrix); _r.premultiply(_s); _q.slerp(_r, aim);
      f.frame.compose(_w, _q, _v.setScalar(lerp(lerp(.66, .36, go), .19, push))); f.gain = 1 + 2.2 * swell * (calm ? .4 : 1); f.gather = swell; f.still = aim; f.update(t, dt, { near: 1, reduceFlashing: calm });
    } else f.object.visible = false;
    // ---- what is left of it: a stone, cut to the socket. It sits proud until the lens clicks home
    const s = this.stones[id]; s.visible = T > INSERT.clunk - .05; const a = T - INSERT.clunk, b = T - INSERT.bloom, seat = easeOut((T - INSERT.seat) / .09, 2); J.out = .0045 * (1 - seat); J.twist = -Math.PI / 3 * (1 - easeInOut((T - INSERT.motor) / (INSERT.motorEnd - INSERT.motor)));
    this.glow[id] = a < 0 ? 0 : (calm ? 1.2 : 3.4) * Math.exp(-a * 3.2) + .45 * smooth(0, .3, a) + (b > 0 ? .55 * smooth(0, .25, b) + (calm ? .4 : 1.9) * bump(b, .16, .5) : 0); this.ring[id] = b > 0 ? smooth(0, .12, b) * (1 + (calm ? .3 : 1.5) * Math.exp(-b * 2.2)) : a > 0 ? .5 * Math.exp(-a * 5) : 0;
    // ---- a coil turns once, and something falls that you would recognise
    const run = INSERT.motorEnd - INSERT.motor, m = clamp((T - INSERT.motor) / run), turn = m * m * (3 - 2 * m) * .35 + m * .65, r = this.rest[COIL + id], p = this.rest[ITEM + id]; _q.setFromAxisAngle(Z, turn * Math.PI * 2); this.pose(COIL + id, r[0], r[1], r[2], _q);
    const h = p[1] - (PLACE.trayY + .04), fall = Math.sqrt(2 * h / GRAVITY), drop = INSERT.drop - fall, tip = smooth(drop - .34, drop, T), z = lerp(p[2], PLACE.fallZ, clamp(turn * .62 + tip * .38)); let down = 0; const g = T - drop; if (g > 0) down = Math.min(h, .5 * GRAVITY * g * g); const hit = T - INSERT.drop; if (hit > 0) down -= Math.abs(Math.sin(Math.min(hit / .16, 1) * Math.PI)) * .022 * (hit < .16 ? 1 : 0);
    _q.setFromEuler(_e.set(tip * .5 + clamp(g / fall) * (.85 - .3 * id) * (g > 0 ? 1 : 0), clamp(g / fall) * .4 * id, clamp(g / fall) * .2)); this.pose(ITEM + id, p[0], p[1] - down - tip * .006, g > fall ? PLACE.fallZ - .03 * smooth(0, .15, hit) : z, _q); if (T >= INSERT.end) this.finish();
  }
  cue(name, J) {
    const pos = this.socket(J.id), at = { id: J.id, pos };
    if (name === 'clunk') { this.swayV += .085; this.hopV += .012; this.emit('clunk', at); } else if (name === 'motor') { this.swayV += .012; this.emit('motor', { ...at, seconds: INSERT.motorEnd - INSERT.motor }); }
    else if (name === 'drop') { this.hopV -= .03; this.swayV -= .022; this.swingV += 3.1; this.emit('drop', { id: J.id, pos: this.toWorld(-.12, .30, .42) }); } else if (name === 'seat') { this.swayV += .034; this.emit('seat', at); } else if (name === 'bloom') { this.joy = 1; this.climb.t = 0; this.climb.id = J.id; this.emit('bloom', { ...at, count: this.count }); } else this.display.set(this.count);
  }

  // ------------------------------------------------------------------ all five
  ending(t, dt, calm) {
    const E = this.end, T = E.t += dt, u = this.u, G = u.uGlow.value, lamp = u.uLamp.value, { cut, burst, open, cracks } = TRANSFORM, charge = clamp(T / cut), after = T - burst, dark = T >= cut && T < burst, gone = T >= cut;
    while (E.fired < CUES.length && T >= CUES[E.fired][0]) { const [, name, n] = CUES[E.fired++]; if (name === 'crack') { this.swayV += .03; this.emit('crack', { index: n, pos: this.toWorld(...PLACE.impact, PLACE.paneZ) }); } else if (name === 'plate') this.emit('plate', { index: n, pos: this.toWorld(...this.plates[n].c) }); else if (name === 'burst') { this.swayV += .16; this.hopV += .05; this.emit('burst', { pos: this.toWorld(-.12, 1.1, .5) }); } else if (name === 'say') this.display.say(n, 30); else if (name === 'open') this.emit('open', { pos: this.toWorld(0, 0, 1.25) }); }
    // ---- shelf after shelf takes one deep breath and goes out
    let level = 0; for (let i = 0; i < 6; i++) { const q = T - LAMP_OUT[i]; const alive = i === PLACE.deadLamp + 1 ? (q > -.25 && q < 0 ? .4 : DEAD) : lamp[i]; lamp[i] = q < 0 ? alive : calm ? (1 + .3 * bump(q, .3, .3)) * (1 - smooth(.3, 1.2, q)) : q < .24 ? lerp(alive, 3.6, smooth(0, .10, q)) * (hash01(Math.floor(q * 60), i) > .22 ? 1 : .35) : .05 * Math.exp(-(q - .24) * 2.4); level += lamp[i] / 6; }
    const qc = T - 3.45; u.uCorner.value = qc < 0 ? u.uCorner.value : calm ? 1 - smooth(0, 1, qc) : qc < .5 ? (hash01(Math.floor(qc * 34), 9) > .5 ? 1.3 : .12) : .04 * Math.exp(-(qc - .5) * 2); level = level * .75 + u.uCorner.value * .25;
    const ql = T - 3.7; if (ql > 0) G[GLOW.LENS] = dark ? .26 : gone ? .62 + .10 * Math.sin(t * .7) : (calm ? lerp(.95, .34, smooth(0, 1, ql)) : ql < .7 ? (hash01(Math.floor(ql * 26), 13) > .45 ? 1 : .3) : .34); G[GLOW.GOODS] = gone ? 0 : 1 + .6 * charge; u.uScreen.value = dark ? 0 : 1;
    G[GLOW.LETTERS] = dark ? .75 : gone ? 1.35 + (calm ? .3 : 2.2) * Math.exp(-after * 1.8) : 1.2 + .25 * charge;                          // HOME stays on. It is the last thing that does.
    E.phase += dt * (calm ? .35 : .45 + 3.4 * charge ** 2.2); for (let k = 0; k < 5; k++) { const w = (.5 + .5 * Math.cos((E.phase - k / 5) * Math.PI * 2)) ** 4, on = dark ? 0 : gone ? 1 + 1.6 * Math.exp(-after * 1.2) + .25 * Math.sin(t * .8 + k * 1.26) : .55 + (.9 + 1.4 * charge) * w; G[GLOW.RING + k] = .2 + 1.6 * on; this.glow[k] = dark ? .006 : gone ? 1.1 + 1.5 * Math.exp(-after) : .6 + 2.2 * charge * w; }
    // ---- something behind the goods has begun to shine; then the window goes, and there is nothing in there but light
    const swell = T > 3.9 && !gone ? .42 * smooth(3.9, cut, T) ** 2 * (1 + (calm ? 0 : .35) * Math.sin(E.phase * Math.PI * 2)) : 0; this.drained = this.leave ? damp(this.drained, 1, .35, dt) : this.drained;
    const pure = u.uPure.value = dark ? 0 : gone ? (1 + (calm ? .3 : 1.6) * Math.exp(-after * 2.4)) * smooth(0, calm ? .9 : .05, after) * lerp(1, .34, this.drained) : swell; let reach = 0; for (let i = 0; i < 3; i++) if (T > cracks[i]) reach = lerp(reach, REACH[i], easeOut((T - cracks[i]) / (i === 2 ? .22 : .13), 4)) + .010 * Math.min(1, T - cracks[i]); this.g.uCrack.value = reach; this.g.uBurst.value = gone && after >= 0 ? after : -1; this.g.uLeak.value = gone ? 0 : 1 + 5 * swell;
    this.shake = gone ? Math.max(0, .5 * Math.exp(-after * 3)) : .10 + 1.0 * charge ** 2.4; if (dark) this.shake = 0; this.orbit(T, t, calm); _q.setFromAxisAngle(X, gone && after > 0 ? .75 * (1 - Math.exp(-after * 1.6)) + .08 * Math.sin(t * .5) : this.shake * .10 * hash01(Math.floor(t * 30), 21)); this.pose(FLAP, 0, PLACE.flap[0], PLACE.flap[1], _q);
    return this.mix.set(Math.max(level, pure * .9), smooth(0, .5, pure), 1 + pure * 1.7);
  }
  /** Fifteen plates of enamel: rattle, come loose, drift, and are thrown into a slow ring in the order in which they were a box, painted side towards whoever stands in front. */
  orbit(T, t, calm) {
    const { burst, cut } = TRANSFORM, e = T > burst ? 1 - Math.exp(-(T - burst) * .95) : 0, spin = T > burst ? ORBIT.speed * (T - burst - (1 - Math.exp(-(T - burst) * .7)) / .7) : 0;
    for (let i = 0; i < 15; i++) {
      const p = this.plates[i], s = Math.max(0, T - LOOSE[i]), c = p.c, held = s > 0 ? 0 : (calm ? .3 : 1) * (T / cut) ** 2, rat = held * .0011; let out = s > 0 ? .016 * (1 - Math.exp(-s * 9)) + .034 * s * smooth(0, 1.6, s) : 0; const lazy = Math.sin(t * .4 + p.s[0] * 6.3) * .012 * smooth(.3, 2, s);
      let x = c[0] + p.d[0] * out + rat * (hash01(Math.floor(t * 45), i) - .5), y = c[1] + p.d[1] * out + lazy + rat * (hash01(Math.floor(t * 45), i + 40) - .5), z = c[2] + p.d[2] * out; _q.setFromAxisAngle(p.axis, (.014 * (1 - Math.exp(-s * 8)) + .035 * s * smooth(0, 2, s)) * (p.s[1] > .5 ? 1 : -1));
      if (e > 0) {
        const k = e * e * (3 - 2 * e); if (p.cap) { const side = i === 9 ? 1 : -1; x = lerp(x, side * .30 * Math.sin(spin * 2), k); y = lerp(y, 2.72 + (side > 0 ? .10 : -.02) + .03 * Math.sin(t * .37 + side), k); z = lerp(z, side * .30 * Math.cos(spin * 2) - .15, k); _r.setFromEuler(_e.set(.16 * side + .05 * Math.sin(t * .31), spin * 2, .10 * Math.sin(t * .27 + side))); }
        else {
          const a0 = Math.atan2(x, z), r0 = Math.hypot(x, z); let da = p.slot - a0; da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2; const a = a0 + da * k + spin, r = lerp(r0, ORBIT.radius + .15 * p.odd, 1 - (1 - e) ** 1.6), ca = Math.cos(a); x = Math.sin(a) * r; z = ca * r; y = lerp(y, ORBIT.height + ORBIT.tilt * ca + .13 * p.odd + .025 * Math.sin(t * .33 + p.s[0] * 9), k);
          _s.setFromAxisAngle(_a.set(Math.sin(p.face), 0, Math.cos(p.face)), p.roll * .96 + .10 * Math.sin(t * .21 + p.s[1] * 9)); _r.setFromAxisAngle(Y, -Math.sin(a) * .8 - p.face).multiply(_s); _s.setFromAxisAngle(X, .42 * ca + .06 * Math.sin(t * .17 + p.s[2] * 9)); _r.premultiply(_s);
        }
        _q.slerp(_r, k);
      }
      this.pose(PLATE + i, x, y, z, _q);
    }
  }
  /** The portal is open: from now on the light inside is on its way out through it. */
  drain() { this.leave = true; }
  dispose() { for (const m of this.mats) m.dispose(); for (const g of this.geos) g.dispose(); for (const s of this.stones) s.dispose(); for (const f of this.flyers) f.dispose(); this.display.dispose(); if (this.pane) releaseNoise(); this.group.removeFromParent(); }
}
const CUES = [...LOOSE.map((at, i) => [at, 'plate', i]), ...TRANSFORM.cracks.map((at, i) => [at, 'crack', i]), [3.4, 'say', 'STAND CLEAR|OF THE DOOR'], [TRANSFORM.burst, 'burst'], [TRANSFORM.burst + .6, 'say', 'MIND THE STEP'], [TRANSFORM.open, 'open']].sort((a, b) => a[0] - b[0]);
