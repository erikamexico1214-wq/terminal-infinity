// One run through the terminal: waking up, looking, carrying, paying, going home, and doing it again.
//
//   title ──start──▶ wake ──▶ play ◀──▶ (paused by main.js) ──fifth crystal──▶ surge ──▶ open ──step through──▶ home ──▶ end
//                                └──sells what is not his to sell──▶ sale ──▶ forbidden ──▶ waking ──▶ field ──▶ end
//
// This file owns the rules. What things look like lives in crystals/machine/portal, what the rooms do in world/rooms, what the
// people do in travellers, and when the building reacts in director. The other ending (docs/PART2.md) is in forbidden and meadow.
import * as THREE from 'three';
import { LANDMARKS, World } from '../world/world.js';
import { CELL } from '../render/surface.js';
import { LAYER } from '../render/pipeline.js';
import { CRYSTALS } from './crystals.js';
import { Rooms } from './rooms.js';
import { Travellers } from './travellers.js';
import { Things } from './things.js';
import { onSheet, planOf } from '../world/plan.js';
import { Director, SURGE } from './director.js';
import { hash01 } from '../core/rng.js';
import { Player, EYE } from './player.js';
import { SoloWorld } from './solo.js';
import { Forbidden } from './forbidden.js';
import { Meadow } from './meadow.js';
import { Car } from './car.js';

const HOLDS = ['baggage', 'dutyfree', 'lounge', 'security', 'jetway'];                    // module with the anchor of each crystal
const LANDMARK_OF = { jetway: 'gate_inf' };
const REACH = 2.15; export const SIGNED = new Set(['way', 'gate', 'fids', 'ad_v', 'ad_h', 'exit', 'notice', 'lane', 'carousel', 'kiosk', 'plan', 'exchange', 'exchange_sign', 'exchange_plate']);
const WARM = [1.0, .62, .32], MORNING = [1.7, 1.42, 1.08], clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ease = x => x * x * (3 - 2 * x), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

const BARE = new Set(['hub', 'bridge', 'dutyfree', 'jetway', 'home']);          // rooms without the usual two lines of tubes, which signs would otherwise mirror
export class Game {
  /**
   * @param x { renderer, pipe, shared, lib, audio, ui, people, signs, outside, kit: {CrystalView, Machine, Portal}, rooms: {single, many, home} }
   * Everything with a picture or a sound is handed in, so that the rules can be tested without either.
   */
  constructor(x) {
    Object.assign(this, x); const { shared, lib, renderer, pipe, audio } = x, { CrystalView, Machine, Portal } = x.kit; this.calm = false; this.state = 'title'; this.time = 0; this.seed = 1; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.matrixAutoUpdate = false;
    this.cam = new THREE.PerspectiveCamera(68, 16 / 9, .05, 420); this.cam.rotation.order = 'YXZ'; this.clear = new THREE.Color(.010, .014, .020); this.contact = new THREE.Vector3();
    const world = this.world = new World({ library: lib, shared, seed: 1 }); world.fallback = 'gate_a'; if (this.signs) this.signs.ambientAt = (a, b, c, o) => world.ambientAt(a, b, c, o); this.scene.add(world.group); this.scene.add(this.outside.group);
    this.director = new Director({ world, pipe, audio }); this.player = new Player(this.cam, world); this.player.onStep = s => this.step(s);
    this.travellers = new Travellers({ people: x.people, world, audio, shared, max: 28 }); this.scene.add(this.travellers.group);
    this.crystals = CRYSTALS.map(c => { const v = new CrystalView(c.id, { lib, shared }); this.scene.add(v.object); return v; });
    this.machine = new Machine({ lib, shared, renderer }); this.scene.add(this.machine.group); this.machine.onEvent = (n, d) => this.machineEvent(n, d);
    this.portal = new Portal({ shared, renderer }); this.scene.add(this.portal.group);
    this.rooms = new Rooms({ lib, shared, world, audio, renderer }, x.rooms.single, x.rooms.many); this.travellers.flowAt = (a, b, o) => this.rooms.flowAt(a, b, o); this.signSets = new Map(); this.things = new Things(this);
    const E = x.kit.Exchange; this.exchange = E ? new E({ lib, shared, renderer }) : null; if (E) { this.scene.add(this.exchange.object); this.exchange.onEvent = (n, d) => this.exchangeEvent(n, d); } this.forbidden = new Forbidden(this); this.meadow = new Meadow(this); this.field = null; this.car = new Car(this, x.carView || null);
    world.onCell = c => this.onCell(c); world.offCell = c => this.offCell(c);
    // the other side
    const hs = this.homeScene = new THREE.Scene(); hs.matrixWorldAutoUpdate = false; hs.matrixAutoUpdate = false; this.homeWorld = new SoloWorld({ library: lib, shared, host: world }, 'home', 4, 2); hs.add(this.homeWorld.group); this.homeWorld.update(new THREE.Vector3(4 * CELL, 0, 2 * CELL), 0); this.home = new x.rooms.home({ lib, shared, world: this.homeWorld, audio, renderer }); this.home.attach(this.homeWorld.list[0]);
    this.viewCam = new THREE.PerspectiveCamera(); this.viewCam.matrixAutoUpdate = false; this.viewCam.matrixWorldAutoUpdate = false; this.homeClear = new THREE.Color(.02, .03, .05);

    this.places = HOLDS.map(() => new THREE.Vector3()); this.pose = HOLDS.map(() => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), locked: false })); this.shown = [false, false, false, false, false]; this.hubAt = [0, 0]; this.machinePos = new THREE.Vector3(); this.f = new THREE.Vector3(); this.v = new THREE.Vector3(); this.q = new THREE.Vector3(); this.r2 = [0, 0]; this.prev = new THREE.Vector3(); this.tubes = [0, 1, 2, 3].map(() => ({ pos: { x: 0, y: 4.9, z: 0 }, level: 1, failing: false })); this.near = [];
    this.roomState = { player: this.player.pos, camera: this.cam, taken: false, stage: 0, reduceFlashing: false, takenIn: n => this.takenIn(n) }; this.heard = { machine: { pos: this.machinePos, dist: 99, inserted: 0 }, tubes: this.tubes, crystal: null, remaining: [] }; this.cry = { id: 0, pos: null, dist: 0, strength: 0 }; this.guide = { bearing: 0, distance: 0, label: 'The machine' };
    this.reset(1);
  }

  // ------------------------------------------------------------------ before the first look
  /**
   * Visit every kind of place once behind the loading screen, so that no shader, mesh or picture has to be prepared while somebody
   * is walking. progress(0..1); breath() lets the page show it.
   */
  async warmUp(progress, breath) {
    const R = this.renderer, places = ['hub', 'gate_a', 'gate_b', 'transit', 'junction', 'bridge', ...HOLDS, 'gate_inf'], bare = [], show = root => root.traverse(o => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; bare.push(o); } }), dress = () => { for (const o of bare) o.frustumCulled = true; bare.length = 0; };
    for (const m of this.people.models?.values() || []) { R.initTexture(m.color); R.initTexture(m.normal); } this.reset(1); this.state = 'warm'; const total = places.length + 1; let n = 0;
    for (const name of places) {
      const at = this.world.locate(name, 0, 0) || [0, 1], car = name === 'gate_a' && this.car.view; car?.warm?.(true); if (car) this.player.place(this.car.at.x + 3.5, this.car.at.z + 3.5, Math.PI / 4); else this.player.place(at[0] * CELL + (name === 'hub' ? 6 : 1), at[1] * CELL + (name === 'hub' ? 0 : 1), Math.PI / 2); this.settle(); if (name === 'hub') { this.portal.group.visible = true; this.portal.open(.01); } this.update(1 / 60, null); if (name === 'hub') { this.machine.warm?.(true); this.portal.warm?.(true); this.exchange?.warm?.(true); }
      if (car) { this.car.place(); this.car.picture(0, true); } show(this.scene); if (R.extensions?.has('KHR_parallel_shader_compile')) await R.compileAsync(this.scene, this.cam); this.render(1 / 60); this.signs?.flush?.(); dress(); car?.warm?.(false); if (name === 'hub') { this.machine.warm?.(false); this.exchange?.warm?.(false); this.portal.warm?.(false); this.portal.reset(); this.portal.group.visible = false; } progress(++n / total); await breath();
    }
    show(this.homeScene); if (R.extensions?.has('KHR_parallel_shader_compile')) await R.compileAsync(this.homeScene, this.cam); this.state = 'home'; this.player.place(4 * CELL, 2 * CELL, 0); this.player.update(0, this.still); this.render(1 / 60); dress(); this.reset(1); this.state = 'title'; progress(1); await breath();
  }

  // ------------------------------------------------------------------ runs
  /** Everything back to 3:14. Nothing is created or destroyed on the graphics card. */
  reset(seed) {
    this.meadow.leave(); this.seed = seed; const w = this.world; this.forbidden.reset(); this.car?.eject(); this.car?.reset(); this.exchange?.reset(); this.machine.dim = 1; this.travellers.alone = false; this.travellers.clear(); this.rooms.release(); w.clear(); w.setSeed(seed); w.time = (seed % 97) * 3.7; w.level[0] = w.level[1] = 1; this.director.reset(seed); this.player.reset(); this.rooms.reset(); this.things.reset();
    this.carried = []; this.sold = []; this.wait = 0; this.deposited = [false, false, false, false, false]; this.taken = [false, false, false, false, false]; this.order = []; this.payed = []; this.last = false; this.clock = 0; this.gates = 0; this.passed = new Set(); this.busy = 0; this.queue = 0; this.collecting = -1; this.prompt = null; this.wakeT = 0; this.passShown = false; this.homeT = 0; this.ticked = false; this.openT = 0; this.stats = null; this.gathering = false; this.push = 0;
    for (const c of this.crystals) c.reset(); this.machine.reset(); this.portal.reset(); this.portal.group.visible = false; this.home.reset?.(); this.syncMachine(); this.glow(); this.pipe.look.fade.set(0, 0, 0, 0); this.pipe.look.tint.set(1, 1, 1); this.player.world = w; this.travellers.enabled = true;
  }
  /** The first look at the place: the rotunda from the hall, nobody awake. */
  title(seed) { this.reset(seed); this.state = 'title'; this.titleT = 0; const p = this.world.locate('hub', 0, 0); this.player.place(p[0] * CELL + 11.2, p[1] * CELL + 2.3, Math.PI / 2, 0); this.settle(); }
  /**
   * Begin a run: asleep on one's feet at the edge of the first hall. From here the Machine can be seen through the portal, and the first
   * maps stand on the left; from any of the seats a column would be in the way.
   */
  start(seed) {
    this.reset(seed); this.state = 'wake'; this.wakeT = 0; this.world.update(this.v.set(CELL, 0, 0), 0); const s = this.seat = [CELL - 2, 3, -Math.PI / 2, CELL - 2.6, 3];
    this.player.place(s[3], s[4], Math.atan2(s[3], s[4]), -.05); this.player.frozen = true; this.settle();
  }
  /** A run as plain data, or null when there is nothing worth keeping. Whoever has paid for the fifth finds it in their hand again, and so does whoever was just selling them. */
  snapshot() {
    if (!['wake', 'play', 'surge', 'open', 'sale', 'forbidden'].includes(this.state)) return null; const p = this.player, fifth = this.state === 'surge' || this.state === 'open' || this.last, last = this.order[4], dep = this.deposited.slice(), carried = [...this.carried, ...this.sold]; if (fifth) { const id = this.payed.at(-1) ?? last; dep[id] = false; carried.push(id); } const out = this.car.busy ? this.car.exit() : [p.pos.x, p.pos.z];                     // whoever is in the car stands beside it
    return { v: 1, seed: this.seed, clock: this.clock, order: this.order, carried, deposited: dep, payed: fifth ? this.payed.slice(0, -1) : this.payed, at: [out[0], out[1], p.yaw, p.pitch], distance: p.distance, gates: this.gates, passed: [...this.passed], noticed: this.travellers.noticed, things: this.things.snapshot(), car: this.car.snapshot() };
  }
  /** Carry on from a snapshot. Returns false if it makes no sense. */
  restore(d) {
    if (!d || d.v !== 1 || !(d.seed > 0) || !Array.isArray(d.at) || !d.at.every(Number.isFinite)) return false; this.reset(d.seed); const p = this.player; for (const i of d.order) { this.taken[i] = true; this.order.push(i); } this.carried = d.carried.slice(); this.deposited = d.deposited.slice(); this.payed = d.payed.slice(); this.world.mood = this.order.length; this.clock = d.clock; this.gates = d.gates; this.passed = new Set(d.passed); this.travellers.noticed = d.noticed; this.things.restore(d.things); this.car.restore(d.car);
    this.state = 'play'; p.frozen = false; p.place(...d.at); p.distance = d.distance; this.settle(); if (this.world.clearance(p.pos.x, p.pos.z) < .2) { const h = this.world.locate('hub', p.pos.x, p.pos.z); p.place(h[0] * CELL + 6, h[1] * CELL + 2, Math.PI / 2); this.settle(); } this.glow(); this.syncMachine(); this.resign(); return true;
  }
  /** Stream the surroundings in and forget the last picture. */
  settle() { this.player.update(0, this.still); this.world.update(this.player.pos, 0); this.rooms.dirty = true; this.pipe.cut(); }
  get still() { return this._still ??= { takeLook: o => { o.x = o.y = 0; return o; }, move: { x: 0, y: 0 }, sprint: false, crouch: false }; }
  get stage() { return this.order.length; }
  takenIn(name) { const i = HOLDS.indexOf(name); return i >= 0 ? this.taken[i] : name === 'gate_inf' ? this.taken[4] : false; }

  onCell(c) {
    this.travellers.attach(c); this.rooms.on(c); if (!this.signs) return; let anchors = c.signs ??= c.def.signs ??= c.def.anchors.filter(a => SIGNED.has(a.t)); if (anchors.some(a => a.g && !(c.dress >> a.g & 1))) anchors = c.signs = anchors.filter(a => !a.g || c.dress >> a.g & 1); if (!anchors.length) return;
    const set = this.signs.acquire(c.key, anchors, { i: c.cx, row: Math.round(c.cz / 4), lap: 0, seed: this.seed, stage: this.stage, home: this.homeFor(c), places: this.placesFor(c), tubes: BARE.has(c.name) ? 0 : 1 }); set.mesh.layers.set(LAYER.WORLD); set.mesh.matrixAutoUpdate = false; c.inst.root.add(set.mesh); set.twin ??= new THREE.Mesh(set.mesh.geometry, set.mesh.material); set.twin.layers.set(LAYER.MIRROR); set.twin.matrixAutoUpdate = false; c.inst.root.add(set.twin); set.mesh.updateMatrixWorld(true); set.twin.updateMatrixWorld(true); this.signSets.set(c.key, set); this.board(c);
  }
  offCell(c) { this.travellers.detach(c); this.rooms.off(c); const s = this.signSets.get(c.key); if (s) { c.inst.root.remove(s.mesh, s.twin); this.signs.release(c.key); this.signSets.delete(c.key); } }
  /** The directory boards show the terminal as it is, and what has been learned about it so far. */
  board(c) { const n = c.signs?.filter(a => a.t === 'plan').length; if (!n) return; const x = c.cx * CELL, z = c.cz * CELL, plan = planOf(this.world, x, z), a = c.signs.find(q => q.t === 'plan'), o = this.world.toWorld(c, a.p[0], a.p[2], [0, 0]); for (let k = 0; k < n; k++) this.signSets.get(c.key)?.tell?.('plan', k, { plan, here: onSheet(plan, o[0], o[1]), known: this.things.known.slice(), car: this.car && !this.car.busy ? (r => ({ x: r[0], z: r[1] }))(onSheet(plan, this.car.x, this.car.z, [0, 0])) : null }); }
  boards() { for (const c of this.world.list) this.board(c); }
  /** What the overhead signs of a cell say about the way back: nothing until something has been found. */
  homeFor(c) { if (!this.stage || !this.machinePos) return null; const w = this.world, x = c.cx * CELL, z = c.cz * CELL, h = w.locate('hub', x, z), tx = h[0] * CELL, tz = h[1] * CELL, d = w.walkDistance(x, z, tx, tz); if (d < 13) return null; return { to: this.wayTo(c, tx, tz), dist: Math.max(5, Math.round(d / 5) * 5) }; }
  /** First step from the middle of a cell towards a place, in the cell's own axes. */
  wayTo(c, tx, tz) { const r = this.world.route(c.cx * CELL, c.cz * CELL, tx, tz, this.r2); return [r[0] * c.cos - r[1] * c.sin, r[0] * c.sin + r[1] * c.cos]; }
  /** Where the five rooms lie, seen from a cell, nearest first. */
  placesFor(c) {
    const w = this.world, x = c.cx * CELL, z = c.cz * CELL;
    return HOLDS.map((name, id) => { const at = w.locate(LANDMARK_OF[name] || name, x, z), tx = at[0] * CELL, tz = at[1] * CELL; return { id, to: this.wayTo(c, tx, tz), dist: w.walkDistance(x, z, tx, tz), found: this.taken[id] }; }).filter(p => p.dist > 13).sort((a, b) => a.dist - b.dist);
  }
  resign() { for (const c of this.world.list) this.signSets.get(c.key)?.update({ home: this.homeFor(c), places: this.placesFor(c), stage: this.stage, looked: true }); }

  // ------------------------------------------------------------------ crystals and the machine
  /** Cell of the nearest such room. One half way between two of them keeps the one it had, or every step sideways would turn the arrows on the map round. */
  sideOf(i, name, P) { const w = this.world, at = w.locate(name, P.x, P.z), was = (this.sides ??= [])[i], far = q => w.walkDistance(P.x, P.z, q[0] * CELL, q[1] * CELL); return this.sides[i] = was && w.moduleAt(was[0], was[1]) === name && far(was) < far(at) + 14 ? was : at; }
  /** Where every crystal is right now, near or far. */
  locateAll() {
    const P = this.player.pos, w = this.world, h = w.locate('hub', P.x, P.z); this.hubAt[0] = h[0]; this.hubAt[1] = h[1]; this.shown.fill(false);
    for (let i = 0; i < 5; i++) {
      if (this.taken[i]) continue; const name = HOLDS[i], at = this.sideOf(i, name, P), def = this.lib.modules.get(name), a = def.crystal ??= def.anchors.find(q => q.t === 'crystal') || { p: [0, 1.2, 0] }, c = w.cell(at[0], at[1]), room = c && this.rooms.at[name] === c ? this.rooms.get(name) : null, p = this.pose[i]; const rot = name === 'jetway' ? 1 : 0;
      this.places[i].set(at[0] * CELL + (rot ? a.p[2] : a.p[0]), a.p[1], at[1] * CELL + (rot ? -a.p[0] : a.p[2])); this.shown[i] = !!c; p.locked = false; p.quat.identity(); p.pos.copy(this.places[i]); if (room?.crystalPose) { if (room.crystalPose(this.time, p) === false) this.shown[i] = false; else this.places[i].copy(p.pos); }
    }
    const c = w.cell(h[0], h[1]); this.hub = c || null; const def = this.lib.modules.get('hub'), m = def.machine ??= def.anchors.find(a => a.t === 'machine') || { p: [0, 0, 0], r: Math.PI / 2 }, g = def.portal ??= def.anchors.find(a => a.t === 'portal') || { p: [2.6, 0, 0], r: Math.PI / 2 };
    this.machinePos.set(h[0] * CELL + m.p[0], m.p[1], h[1] * CELL + m.p[2]); this.machine.group.visible = !!c; this.machine.group.position.copy(this.machinePos); this.machine.group.rotation.y = m.r || 0; this.portal.group.position.set(h[0] * CELL + g.p[0], g.p[1], h[1] * CELL + g.p[2]); this.portal.group.rotation.y = g.r || 0;
    const X = this.exchange; if (X) { const a = def.exchangeAt ??= def.anchors.find(a => a.t === 'exchange') || null; X.place(this.world, a && c ? c : null, a); if (c?.key !== this.exchangeKey) { this.exchangeKey = c?.key; X.dirty = true; } }
  }
  syncMachine() { const has = l => [0, 1, 2, 3, 4].map(i => l.includes(i)); this.machine.setState({ inserted: this.deposited, carried: has(this.carried) }); this.ui?.setCrystals({ carried: has(this.carried), deposited: this.deposited, sold: has(this.sold) }); }
  /** Light that crystals and the Machine have baked into their rooms, in their colour, for as long as they are there. */
  glow() { const S = this.world.special; for (let i = 0; i < 5; i++) { const a = S[HOLDS[i]] ??= new Float32Array(3), k = this.taken[i] ? 0 : 1; for (let j = 0; j < 3; j++) a[j] = CRYSTALS[i].color[j] * k; } S.gate_inf = S.jetway; const h = S.hub ??= new Float32Array(3); for (let j = 0; j < 3; j++) h[j] = WARM[j]; }

  /** What the player could do right now. */
  find() {
    const cam = this.cam, e = cam.matrixWorld.elements, f = this.f.set(-e[8], -e[9], -e[10]), eye = this.v.set(e[12], e[13], e[14]), P = this.player.pos; let best = null, bs = -1; if (this.busy > 0 && this.collecting >= 0) return null; if (this.things.open) return { kind: 'leave', verb: this.things.open.verb };
    const look = (p, reach, cone) => { const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, d = Math.hypot(dx, dy, dz); if (d > reach) return -1; const c = (dx * f.x + dy * f.y + dz * f.z) / (d || 1); return c > cone ? c + .2 * (1 - d / reach) : -1; };
    const car = this.car; if (car.busy) return car.driving && Math.abs(car.v) < 1.2 ? { kind: 'out', verb: 'Get out' } : null;
    for (let i = 0; i < 5; i++) if (!this.taken[i] && this.shown[i] && !this.pose[i].locked) { const s = look(this.places[i], REACH, .86); if (s > bs) { bs = s; best = { kind: 'crystal', id: i, verb: 'Take the crystal' }; } }
    for (const i of this.rooms.interactables()) { if (i.enabled === false) continue; const flat = Math.hypot(i.pos.x - P.x, i.pos.z - P.z); if (flat > i.radius) continue; const s = look(i.pos, i.radius + 1.6, .82) - .08; if (s > bs) { bs = s; best = { kind: 'room', verb: i.verb, use: i }; } }
    for (const i of this.things.interactables()) { if (i.enabled === false || Math.hypot(i.pos.x - P.x, i.pos.z - P.z) > i.radius) continue; const s = look(i.pos, i.radius + 1.7, .925) - .17; if (s > bs) { bs = s; best = { kind: 'thing', verb: i.verb, use: i }; } }                   // a button that somebody needs comes before a newspaper that lies next to it
    if (this.hub && this.carried.length && !this.machine.moving && this.machine.canInteract(cam)) { const s = 1.05; if (s > bs) { bs = s; best = { kind: 'machine', verb: `Insert ${CRYSTALS[this.carried[0]].name}` }; } }
    else if (this.hub && !this.carried.length && this.stage < 5 && !(this.things.pressed > 0) && bs < .86 && !this.machine.moving && this.machine.canInteract(cam)) best = { kind: 'press', verb: 'Press a button' };
    { const h = car.handle, d = Math.hypot(h.pos.x - P.x, h.pos.z - P.z); if (h.enabled && d < h.radius) { const s = look(h.pos, h.radius + 1.6, .74) - .12; if (s > bs) { bs = s; best = { kind: 'room', verb: h.verb, use: h }; } } }
    const X = this.exchange; if (X && bs < 1 && (X.state === 'idle' || X.state === 'offer') && X.canInteract(cam)) best = !this.carried.length ? { kind: 'rates', verb: 'Read the rates', bright: true } : X.state === 'idle' ? { kind: 'sell', verb: this.carried.length > 1 ? 'Sell your crystals' : 'Sell your crystal', bright: true } : { kind: 'sell', verb: this.carried.length > 1 ? 'Sell them' : 'Sell it', bright: true };
    if (!best) for (let i = 0; i < 5; i++) if (!this.taken[i] && this.shown[i] && this.pose[i].locked && look(this.places[i], REACH + .35, .80) > 0) best = { kind: 'locked', id: i, verb: 'Reach in' };
    if (this.ui?.mapUp && (!best || best.kind === 'press')) return { kind: 'map', verb: 'Put it away' };                                      // with both hands full there is only what one came for
    return best;
  }
  interact() {
    if (this.state !== 'play') return; const u = this.find(); if (!u) return; if (u.kind === 'crystal') this.take(u.id); else if (u.kind === 'room' || u.kind === 'thing') u.use.act(); else if (u.kind === 'leave') this.things.leave(); else if (u.kind === 'press') this.things.press(); else if (u.kind === 'map') this.ui.toggleMap(false); else if (u.kind === 'out') this.car.leave(); else if (u.kind === 'sell') this.sell(); else if (u.kind === 'rates') this.rates(); else if (u.kind === 'locked') this.outOfReach(u.id); else this.insert();
  }
  /** A hand is too short for the tunnel of a scanner. Say what would help. */
  outOfReach(i) { this.audio?.play('tubeTick', { pos: this.places[i], gain: .5 }); this.ui?.caption?.('Too far in. The belt would have to bring it out.', { seconds: 4.5, hint: true }); }
  take(i) {
    this.taken[i] = true; this.carried.push(i); this.order.push(i); this.world.mood = this.order.length; this.collecting = i; this.busy = 1.3; this.crystals[i].object.position.copy(this.places[i]); this.crystals[i].collect(this.cam); this.audio?.play('pickup', { id: i }); this.director.breathe(.8, 1.1, 3.6); this.travellers.startle(1.1, 3.2 + this.stage * .6); this.glow(); this.syncMachine(); this.ui?.showCrystals?.(5); this.resign(); this.boards(); this.director.nextBlack = Math.min(this.director.nextBlack, 40);
  }
  insert() {
    if (this.busy > 0) return; const id = this.carried.shift(); this.deposited[id] = true; this.payed.push(id); this.busy = 2.7; const from = this.q.set(.22, -.24, -.55).applyMatrix4(this.cam.matrixWorld); this.machine.insert(id, from); this.syncMachine(); this.ui?.showCrystals?.(5); this.audio?.play('insert', { id, pos: this.machine.slot || this.machinePos }); this.last = this.deposited.every(Boolean);
  }
  // ------------------------------------------------------------------ selling
  rates() { if (this.wait > 0) return; this.wait = 3; const X = this.exchange; this.audio?.play('key', { pos: X.pos }); this.ui?.caption?.('It buys crystals. You have none that it would want.', { hint: true, seconds: 4 }); }
  /** The first time it asks whether one means it. One may also walk away. */
  sell() {
    const X = this.exchange; if (this.busy > 0 || this.wait > 0) return; this.things.leave(true); this.ui?.toggleMap?.(false); this.ui?.togglePass?.(false);
    if (X.state === 'idle') { X.offer(this.carried.slice()); this.wait = .8; this.audio?.play('key', { pos: X.pos }); this.audio?.prepareForbidden?.(); this.wantField?.(); this.ui?.tell?.(X.words?.() || ['Sell them?', 'You may also keep them.']); return; }
    this.state = 'sale'; this.wait = 1.3; this.ui?.setPrompt(null); this.ui?.setGuide(null); this.prompt = null; this.selling = this.carried.slice(); X.buy(this.selling.slice(), this.q.set(.16, -.26, -.5).applyMatrix4(this.cam.matrixWorld).clone());
  }
  exchangeEvent(name, d = {}) {
    const A = this.audio, X = this.exchange; if (name === 'take') { const i = this.carried.indexOf(d.id); if (i < 0) return; this.carried.splice(i, 1); this.sold.push(d.id); this.forbidden.cost = this.sold.length; A?.play('sell', { id: d.id, n: this.sold.length - 1, of: this.selling.length, pos: X.pos }); this.director.breathe(.45, .15, 1.1); this.syncMachine(); this.ui?.showCrystals?.(5); }
    else if (name === 'paid') A?.play('paid', { pos: X.pos }); else if (name === 'sold') this.wait = 1;
  }
  /** Nothing is in the hand any more. A moment later the hum stops. */
  condemn() { this.state = 'forbidden'; this.hum?.stop(.25); this.hum = null; this.world.pulse = null; this.ui?.caption?.(null); this.ui?.hideCrystals?.(); this.forbidden.start(this.exchange.pos); this.audio?.play('forbidden', { spots: this.forbidden.spots, calm: this.calm }); this.stats = { kind: 'sold', time: this.clock, distance: this.player.distance, gates: this.gates, noticed: this.travellers.noticed, read: this.things.read, order: this.order.slice(), sold: this.sold.slice(), paid: this.deposited.filter(Boolean).length }; }
  /** One's feet do not obey, one's eyes do. */
  rooted(input) { const s = this._rooted ??= { takeLook: o => (this.input?.takeLook ? this.input.takeLook(o) : this.still.takeLook(o)), move: { x: 0, y: 0 }, sprint: false, crouch: false }; return input ? s : this.still; }
  machineEvent(name) {
    const A = this.audio, pos = this.machinePos; if (name === 'crack') A?.play('glassCrack', { pos }); else if (name === 'burst') { A?.play('glassBurst', { pos }); this.push = 1; } else if (name === 'open') this.openPortal();
  }
  surge() {
    this.state = 'surge'; this.things.leave(true); this.ui?.toggleMap?.(false); this.busy = 1e9; this.last = false; this.ui?.setPrompt(null); this.ui?.setGuide(null); this.director.startSurge(this.hubAt); this.machine.transform(); this.audio?.play('surge', { pos: this.machinePos }); this.travellers.faceAll(this.v.copy(this.machinePos).setY(1.4).clone()); this.gathering = true;
  }
  openPortal() { if (this.state !== 'surge') return; this.state = 'open'; this.openT = 0; this.portal.group.visible = true; this.portal.open(3.1); this.audio?.play('portalOpen', { pos: this.portal.group.position }); this.travellers.faceAll(this.portal.group.position.clone().setY(1.35)); this.voice = this.audio?.loop('portal', 'portal', { pos: this.portal.group.position, gain: 0 }); }

  // ------------------------------------------------------------------ going home
  /** Where a point in front of the opening lies in the hallway behind it, as a matrix. The tear hangs just inside the front door. */
  passage() {
    const c = this.homeWorld.list[0], a = c.def.arrive ??= c.def.anchors.find(q => q.t === 'arrive') || { p: [0, 0, 0], r: 0 }, g = this.portal.group, off = .45, o = this.homeWorld.toWorld(c, a.p[0] - Math.sin(a.r) * off, a.p[2] - Math.cos(a.r) * off, [0, 0]), m = (this._pm ??= new THREE.Matrix4()).makeRotationY(a.r + c.rot + Math.PI), i = (this._pi ??= new THREE.Matrix4()).makeRotationY(g.rotation.y);
    m.setPosition(o[0], 0, o[1]); i.setPosition(g.position).invert(); this.arriveYaw = a.r + c.rot; return m.multiply(i);
  }
  /** The picture in the opening: the home as seen from here, cut off at the plane of the door. */
  lookThrough() {
    const M = this.passage(), v = this.viewCam, m = this.cam; v.matrixWorld.multiplyMatrices(M, m.matrixWorld); v.matrixWorldInverse.copy(v.matrixWorld).invert(); v.projectionMatrix.copy(m.projectionMatrix);
    // oblique near plane (Lengyel): nothing between the eye and the threshold is drawn
    const n = this.v.set(Math.sin(this.arriveYaw), 0, Math.cos(this.arriveYaw)), p = this.q.copy(this.portal.group.position).applyMatrix4(M).addScaledVector(n, .06), pl = (this._pl ??= new THREE.Plane()).setFromNormalAndCoplanarPoint(n, p).applyMatrix4(v.matrixWorldInverse), P = v.projectionMatrix.elements, c = this._c ??= new THREE.Vector4(); c.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    if (pl.constant < -.12) { const q = this._q ??= new THREE.Vector4(); q.set((Math.sign(c.x) + P[8]) / P[0], (Math.sign(c.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); c.multiplyScalar(2 / c.dot(q)); P[2] = c.x; P[6] = c.y; P[10] = c.z + 1; P[14] = c.w; }
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert(); const s = this.pipe.size, W = Math.max(2, Math.round(s.x * .6)), H = Math.max(2, Math.round(s.y * .6)); if (!this.view || this.view.width !== W || this.view.height !== H) { this.view?.dispose(); this.view = new THREE.WebGLRenderTarget(W, H, { samples: Math.min(4, this.renderer?.capabilities?.maxSamples ?? 4), type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); this.portal.setView(this.view.texture); }
    this.homeScene.updateMatrixWorld(); this.pipe.view(this.homeScene, v, this.view, this.homeClear);
  }
  cross() {
    this.car.eject(); if (this.things.has) this.things.show(); const M = this.passage(), p = this.player, q = this.v.copy(p.pos).applyMatrix4(M), turn = this.arriveYaw + Math.PI - this.portal.group.rotation.y; this.state = 'home'; this.homeT = 0; this.voice?.stop(1.2); this.voice = null; this.audio?.play('portalEnter'); this.ui?.caption?.(null); this.travellers.enabled = false; this.stats = { time: this.clock, distance: p.distance, gates: this.gates, noticed: this.travellers.noticed, read: this.things.read, order: this.order.slice() };
    // from the wrong side, or too close to the door frame, one still ends up on the mat, facing in
    const g = this.portal.group, back = (this.prev.x - g.position.x) * Math.sin(g.rotation.y) + (this.prev.z - g.position.z) * Math.cos(g.rotation.y) < 0; if (back || this.homeWorld.clearance(q.x, q.z) < .3) { const c = this.homeWorld.list[0], a = c.def.arrive, o = this.homeWorld.toWorld(c, a.p[0], a.p[2], this.r2); q.set(o[0], 0, o[1]); }
    p.world = this.homeWorld; p.place(q.x, q.z, back ? this.arriveYaw + Math.PI : p.yaw + turn, p.pitch); p.shake = 0; p.pull = null; const L = this.pipe.look; L.warp = 0; L.flash = this.calm ? .1 : .5; L.aberration = .0014; L.strain = 0; this.director.shake = 0; this.pipe.cut(); this.ui?.setPrompt(null); this.ui?.togglePass?.(false); this.things.leave(true); this.ui?.toggleMap?.(false);
  }

  // ------------------------------------------------------------------ frame
  step({ foot, speed, crouch }) { const p = this.player.pos, w = this.world; let surface = 'terrazzo'; if (this.outdoors) surface = 'grass'; else if (this.state === 'home' || this.state === 'end') surface = 'wood'; else { const c = w.cellAt(p.x, p.z); surface = this.surfaceAt(c, p); } this.audio?.footstep({ surface, speed, foot: foot ? 1 : -1, crouch }); }
  surfaceAt(c, p) { if (!c) return 'terrazzo'; const o = this.r3 ??= [0, 0]; if (this.rooms.many.some(r => r.flowAt?.(p.x, p.z, o))) return 'metal'; const l = this.world.toLocal(c, p.x, p.z, o); if (c.name === 'jetway') return l[0] < -3.1 ? 'carpet' : 'rubber'; if (c.name === 'bridge') return l[1] > .95 && l[1] < 3.2 ? 'carpet' : 'terrazzo'; if (c.name === 'junction' && Math.abs(l[0]) < 4.6) return 'terrazzo'; if (['hub', 'security', 'baggage', 'dutyfree'].includes(c.name)) return 'terrazzo'; const dz = Math.abs(p.z - Math.round(p.z / 96) * 96); return dz > 5.2 && c.name !== 'transit' ? 'carpet' : 'terrazzo'; }
  spaceAt(c) { if (this.state === 'home' || this.state === 'end') return 'home'; if (!c) return 'concourse'; const P = this.player.pos, dz = Math.abs(P.z - Math.round(P.z / 96) * 96); if (c.name === 'dutyfree') { const l = this.world.toLocal(c, P.x, P.z, this.r3 ??= [0, 0]); if (l[1] < -5.7 && Math.abs(l[0]) < 6.2) return 'carpeted'; } return c.name === 'hub' ? 'hub' : c.name === 'bridge' ? 'bridge' : c.name === 'jetway' ? 'tunnel' : c.name === 'lounge' && dz > 5 ? 'carpeted' : 'concourse'; }

  /** @param dt seconds (already clamped)  @param input Input or null while nobody is steering */
  update(dt, input) {
    this.time += dt; this.shared.uTime.value = this.time % 3600; const s = this.state; this.input = input;
    if (this.outdoors) return this.meadow.update(dt, input); if (s === 'home' || s === 'end') return this.updateHome(dt, input); const p = this.player, w = this.world; this.prev.copy(p.pos); p.shake = this.director.shake; let steer = input || this.still;
    if (s === 'title') { this.titleT += dt; const a = this.titleT * .045; p.pos.x = this.titleX(a); p.yaw = Math.PI / 2 + .16 + Math.sin(a * 1.3) * .035; p.pitch = .035; steer = this.still; } else if (s === 'wake') steer = this.wake(dt, input); else if (s === 'sale' || s === 'forbidden') { steer = this.rooted(input); if (s === 'sale') this.clock += dt; } else this.clock += dt;
    if (s === 'play' || s === 'surge' || s === 'open') this.carry(dt); if (input && 'driving' in input) input.driving = this.car.driving; if (this.car.busy && s === 'play') this.car.update(dt, input); else p.update(dt, steer); if (s === 'title') p.cam.position.y = 1.5; else if (s === 'wake') this.pillow(); this.cam.updateMatrixWorld();
    w.update(p.pos, dt); this.locateAll(); this.rules(dt); if (!this.outdoors) this.dress(dt);
  }
  titleX(a) { return this.hubAt[0] * CELL + 10.6 - Math.sin(a) * .55; }

  /** Opening your eyes: the floor, the hall, your feet. Any movement key hurries it along. */
  wake(dt, input) {
    const hurry = input && (Math.abs(input.move.x) + Math.abs(input.move.y) > .2) && this.wakeT > .6 ? 2.6 : 1; this.wakeT += dt * hurry; const t = this.wakeT, L = this.pipe.look; L.fade.set(0, 0, 0, 1 - ease(clamp((t - .35) / 1.5))); L.strain = .95 * (1 - ease(clamp((t - .4) / 2.6)));
    if (t > 4.6) { this.state = 'play'; this.player.frozen = false; L.fade.w = 0; this.passAt = .7; } else this.player.frozen = t < 2.6; return t < 2.6 ? this.still : input || this.still;
  }
  pillow() {
    const t = this.wakeT, up = ease(clamp((t - 2.3) / 1.7)), c = this.cam, s = this.seat, lift = ease(clamp((t - .9) / 1.6)); c.position.x += (s[0] - s[3]) * (1 - up) * .8; c.position.z += (s[1] - s[4]) * (1 - up) * .8; c.position.y = 1.13 + (c.position.y - 1.13) * up - .07 * Math.sin(up * Math.PI) + Math.sin(t * 1.5) * .004 * (1 - up);
    const e = this._we ??= new THREE.Euler(0, 0, 0, 'YXZ'), seatYaw = s[2] + Math.PI, y = this.player.yaw; e.set(THREE.MathUtils.lerp(-.62 + .52 * lift, this.player.pitch, up), seatYaw + wrap(y - seatYaw) * ease(clamp((t - 1.5) / 2.2)), .10 * (1 - lift)); c.quaternion.setFromEuler(e);
  }
  /** Moving walkways, and the pressure when the casing lets go. */
  carry(dt) {
    const p = this.player, o = this.r2; this.rooms.flowAt(p.pos.x, p.pos.z, o); let x = o[0], z = o[1];
    if (this.push > 0) { this.push = Math.max(0, this.push - dt * .55); const g = this.portal.group.position, m = this.machinePos, nx = g.x - m.x, nz = g.z - m.z, l = Math.hypot(nx, nz) || 1, d = ((p.pos.x - m.x) * nx + (p.pos.z - m.z) * nz) / l; if (d < l + 2.3 && Math.hypot(p.pos.x - m.x, p.pos.z - m.z) < 7) { x += nx / l * 3.4 * this.push; z += nz / l * 3.4 * this.push; } }
    if (x || z) (p.pull ??= new THREE.Vector3()).set(x, 0, z); else p.pull = null;
  }

  rules(dt) {
    const s = this.state, p = this.player, ui = this.ui, X = this.exchange; if (this.wait > 0) this.wait -= dt; if (X?.dirty) { const set = this.signSets.get(this.exchangeKey); if (set || !this.signs) { X.dirty = false; set?.tell?.('exchange', 0, X.screen); } }
    if (X?.state === 'offer' && s === 'play' && Math.hypot(p.pos.x - X.at.x, p.pos.z - X.at.z) > 1.9) { X.refuse(); this.wait = 0; this.ui?.tell?.(X.words?.() || ['You are keeping them, then.']); }
    if (s === 'sale' && X.state === 'sold' && this.wait <= 0) this.condemn(); if (s === 'forbidden') { const e = this.forbidden.update(dt); if (e === 'cut') { this.pipe.look.fade.set(0, 0, 0, 1); this.ui?.eyelids?.(0); } else if (e === 'end') return this.meadow.enter(); }
    if (this.busy > 0 && this.busy < 1e8) { this.busy -= dt; if (this.busy <= 0) { this.collecting = -1; if (this.last && s === 'play') this.surge(); } }
    if (s === 'play') {
      const u = this.find(), verb = u?.verb || null; if (verb !== this.prompt) { this.prompt = verb; ui?.setPrompt(verb, u?.kind === 'map' ? 'map' : 'interact', !!(u?.bright || u?.use?.t?.use.bright)); }
      if (this.passAt > 0 && (this.passAt -= dt) <= 0 && !ui?.holding) { ui?.togglePass?.(true); this.passDown = 6.5; this.passFrom = p.distance; } if (this.passDown > 0 && ((this.passDown -= dt) <= 0 || (this.passDown < 2 && p.distance > this.passFrom + 2.2))) { this.passDown = 0; ui?.togglePass?.(false); }
      const c = this.world.cellAt(p.pos.x, p.pos.z); if (c && !this.passed.has(c.key)) { this.passed.add(c.key); this.gates += c.def.gates ??= Math.max(0, c.def.anchors.filter(a => a.t === 'gate').length); }
    }
    if (s === 'surge' || s === 'open') { if (this.gathering && this.director.surge.t > 2) { this.travellers.gather((this.portal.group.position.x + this.machinePos.x) / 2, (this.portal.group.position.z + this.machinePos.z) / 2, 15); } this.clear.setRGB(.010, .014, .020); }
    if (s === 'open') { this.openT += dt; const h = this.world.special.hub, k = this.portal.openness; for (let j = 0; j < 3; j++) h[j] = WARM[j] * .25 + MORNING[j] * k; this.voice?.set({ gain: k }); if (this.openT > 2.2 && this.portal.contains(this.prev, p.pos)) this.cross(); }
  }

  /** Bring everything that is only seen or heard up to date with the rules. */
  dress(dt) {
    const p = this.player, w = this.world, t = this.time, cam = this.cam, D = this.director, stage = this.stage, playing = this.state === 'play', left = this._left ??= []; left.length = 0; for (let i = 0; i < 5; i++) if (!this.taken[i]) left.push(i);
    D.update(dt, { player: p.pos, camera: cam, speed: p.speed, stage, remaining: left, places: this.places, stamina: p.stamina, playing });
    const rs = this.roomState; rs.stage = stage; rs.reduceFlashing = this.calm; rs.deposited = this.deposited; rs.state = this.state; this.rooms.update(dt, t, rs); this.things.update(dt); this.car.after(dt);
    // crystals
    for (let i = 0; i < 5; i++) { const v = this.crystals[i], flying = v.taken && !v.done; v.object.visible = flying || (!this.taken[i] && this.shown[i]); if (!v.object.visible) continue; if (!flying) { v.object.position.copy(this.pose[i].pos); v.object.quaternion.copy(this.pose[i].quat); } v.object.updateMatrixWorld(); v.relight(w); v.update(t, dt, { near: i === D.id ? D.strength : 0, stage, reduceFlashing: this.calm, beat: i === 1 ? this.audio?.beat ?? null : null, breath: i === 2 ? this.audio?.breath ?? null : null }); }
    if (this.hub) { this.machine.update(t, dt, { player: p.pos, camera: cam, reduceFlashing: this.calm, world: w }); this.exchange?.update(t, dt, { player: p.pos, camera: cam, calm: this.calm, world: w }); } if (this.portal.group.visible) this.portal.update(t, dt, cam);
    this.lights(); const T = this.travellers; T.update(dt, { camera: cam, player: p.pos, stage: this.state === 'title' ? 0 : stage, target: D.id >= 0 ? this.places[D.id] : this.machinePos, machine: this.machinePos, playing });
    if ((this.tick = (this.tick | 0) + 1) % 11 === 0) this.signage(); this.signs?.tick(t, 1.6);
    const dim = !D.surge || D.surge.t < SURGE.cut ? 1 : D.surge.t < SURGE.hit ? 0 : .11;                                    // halls too far away to have lamps of their own go dark with the rest
    this.outside.update({ time: t, dt, playerPos: p.pos, camera: cam, surge: D.surge ? clamp(D.surge.t / SURGE.cut) * (D.surge.t < SURGE.hit ? 1 : .2) : 0, rain: 1, cellLight: (i, row) => w.cell(i, row * 4)?.own ?? (.3 + .55 * hash01(i, row, 77)) * dim, flash: D.flash });
    this.way(dt, playing); this.hear(dt);
  }
  /** Strongest three glows near the eye become real lights for everything that moves. */
  lights() {
    const pt = this.shared.uPt.value, col = this.shared.uPtCol.value, e = this.cam.matrixWorld.elements, N = this.near; N.length = 0; const add = l => { if (!l || !(l.radius > 0)) return; const c = l.color.x + l.color.y + l.color.z; if (c < .002) return; const d2 = (l.pos.x - e[12]) ** 2 + (l.pos.y - e[13]) ** 2 + (l.pos.z - e[14]) ** 2; if (d2 > 3600) return; l.rank = c / (2 + d2); N.push(l); };
    for (const v of this.crystals) if (v.object.visible) add(v.light); if (this.hub) add(this.machine.light); if (this.portal.group.visible) add(this.portal.light); if (this.hub && this.exchange) add(this.exchange.light); add(this.forbidden.light); for (const l of this.car.lamps) add(l); N.sort((a, b) => b.rank - a.rank); for (let i = 0; i < 3; i++) { const l = N[i]; if (l) { pt[i].set(l.pos.x, l.pos.y, l.pos.z, 1 / l.radius); col[i].copy(l.color); } else { pt[i].set(0, 0, 0, 0); col[i].set(0, 0, 0); } }
  }
  signage() {
    const e = this.cam.matrixWorld.elements, P = this.player.pos; for (const c of this.world.list) { const s = this.signSets.get(c.key); if (!s) continue; const dx = c.cx * CELL - P.x, dz = c.cz * CELL - P.z, d = Math.hypot(dx, dz), seen = d < 26 || (-e[8] * dx - e[10] * dz) / d > .25; s.update({ stage: this.stage, looked: seen }); const q = this.director.surge; s.setPower(this.forbidden.running ? clamp(c.own * 1.5, .02, 1) : q ? (q.t < SURGE.cut ? 1 : q.t < SURGE.hit ? .02 : .35) : c.p.kind === 'dark' ? .9 : 1, clamp(c.own, 0, 1.4)); }
  }
  /** Ways back to the Machine that a passenger would notice: the horizon tick and the arrow on the boarding pass. */
  way(dt, playing) {
    if (!this.ui) return; const p = this.player, w = this.world, m = this.machinePos; w.route(p.pos.x, p.pos.z, m.x, m.z, this.r2); const g = this.guide; g.bearing = wrap(Math.atan2(this.r2[0] * p.right.x + this.r2[1] * p.right.z, this.r2[0] * p.forward.x + this.r2[1] * p.forward.z)); g.distance = Math.max(0, w.walkDistance(p.pos.x, p.pos.z, m.x, m.z));
    const on = playing && this.stage > 0 && g.distance > 6; if (on || this.hadGuide) this.ui.setGuide(on ? g : null); this.hadGuide = on; if (!on && playing) this.ui.setPass({ machine: g }); this.ui.setStamina(p.stamina); this.ui.swayPass?.(p.look.x, p.look.y, p.speed);
  }
  hear(dt) {
    const A = this.audio; if (!A) return; const p = this.player, w = this.world, P = p.pos, h = this.heard, D = this.director, c = w.cellAt(P.x, P.z), e = this.cam.matrixWorld.elements; A.setListener(this.v.set(e[12], e[13], e[14]), this.f.set(-e[8], -e[9], -e[10]), this.q.set(e[4], e[5], e[6]));
    h.speed = p.speed; h.sprinting = p.sprinting; h.crouching = p.crouching; h.stamina = p.stamina; h.space = this.spaceAt(c); const dz = Math.abs(P.z - Math.round(P.z / 96) * 96); h.nearWindow = c?.name === 'bridge' ? .9 : clamp((dz - 4) / 7.5) * (c && ['gate_a', 'gate_b', 'gate_inf', 'junction', 'lounge'].includes(c.name) ? 1 : .35); h.stage = this.stage; h.remaining = this._left; h.paused = false; h.frozenCrowd = this.travellers.frozenCrowd;
    h.machine.dist = Math.hypot(P.x - this.machinePos.x, P.z - this.machinePos.z); h.machine.inserted = this.deposited.reduce((a, b) => a + b, 0); if (D.id >= 0) { const q = this.cry; q.id = D.id; q.pos = this.places[D.id]; q.dist = D.dist; q.strength = D.strength; h.crystal = q; } else h.crystal = null;
    let lit = 0; const cx = Math.round(P.x / CELL), cz = Math.round(P.z / CELL); for (let k = 0; k < 4; k++) { const q = this.tubes[k], n = w.cell(cx + (k >> 1) - (P.x < cx * CELL ? 1 : 0), cz); q.level = n && n.name !== 'bridge' ? (n.p.kind === 'failing' ? n.own / n.p.own : n.own * (.3 + .7 * n.fl)) : 0; q.failing = n?.p.kind === 'failing'; q.pos.x = n ? n.cx * CELL + (k & 1 ? 4 : -4) : 0; q.pos.z = cz * CELL + (k & 1 ? 2.2 : -2.2); if (n && n.cx === cx) lit = n.own; } h.darkness = clamp(1 - lit / .7);
    h.driving = this.car.busy; h.carried = this.carried.length; h.sold = this.sold.length; if (!this.hum && this.hub && this.state !== 'forbidden') this.hum = A.loop('machine', 'machine', { pos: this.machinePos, gain: 1 }); this.hum?.set({ pos: this.machinePos, gain: this.state === 'open' ? .0 : 1 }); A.update(dt, h);
  }

  /** While paused the building goes on murmuring behind a closed door. Returns false when time itself has to stop (the surge is timed by its sound). */
  murmur(dt) { if (['surge', 'sale', 'forbidden', 'waking'].includes(this.state) || this.car.busy || this.machine?.moving) return false; this.heard.paused = true; this.audio?.update(dt, this.heard); return true; }

  updateHome(dt, input) {
    const p = this.player, t = this.homeT += dt, hw = this.homeWorld, H = this.home, L = this.pipe.look, ending = this.state === 'end'; L.flash = Math.max(0, L.flash - dt * 1.1); L.exposure = damp(L.exposure, 1, 1, dt); if (!ending) p.update(dt, input || this.still); hw.time = this.time; hw.update(p.pos, 0);
    if (t > .9 && !this.shut) { this.shut = true; H.closeDoor(); this.audio?.play('homeArrive'); this.morning = this.audio?.loop('home', 'home', { gain: 1 }); } if (t > 8.5 && !this.ticked) { this.ticked = true; H.tick(); } H.setDawn(ease(clamp((t - 6) / 26)));
    H.update(dt, this.time, { player: p.pos, camera: this.cam, taken: true, stage: 5, reduceFlashing: this.calm }); const pt = this.shared.uPt.value; const lamp = H.light; for (let i = 0; i < 3; i++) if (i === 0 && lamp) { pt[0].set(lamp.pos.x, lamp.pos.y, lamp.pos.z, 1 / lamp.radius); this.shared.uPtCol.value[0].copy(lamp.color); } else pt[i].set(0, 0, 0, 0);
    if (!ending && t > 13.5 + (p.speed > .4 && t < 30 ? 99 : 0)) this.finish(); if (ending) this.rest(dt);
    if (this.audio) { const e = this.cam.matrixWorld.elements, h = this.heard; this.audio.setListener(this.v.set(e[12], e[13], e[14]), this.f.set(-e[8], -e[9], -e[10]), this.q.set(e[4], e[5], e[6])); h.space = 'home'; h.paused = false; h.crystal = null; h.speed = p.speed; h.stamina = 1; h.frozenCrowd = 0; h.darkness = 0; h.nearWindow = 0; for (const q of this.tubes) q.level = 0; this.audio.update(dt, h); }
  }
  /** The run is over; the room stays. */
  finish() { this.state = 'end'; const c = this.cam; this.restFrom = { pos: c.position.clone(), quat: c.quaternion.clone(), fov: c.fov, t: 0 }; const o = this.home.restPose?.({ pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50 }); if (o?.pos) { const m = new THREE.Matrix4().lookAt(o.pos, o.look, new THREE.Vector3(0, 1, 0)); this.restTo = { pos: o.pos, quat: new THREE.Quaternion().setFromRotationMatrix(m), fov: o.fov || 50 }; } else this.restTo = null; this.onEnd?.(this.stats); }
  rest(dt) { const a = this.restFrom, b = this.restTo, c = this.cam; if (!b) return; a.t += dt; const k = ease(clamp(a.t / 7)); c.position.lerpVectors(a.pos, b.pos, k); c.position.y += Math.sin(this.time * .8) * .0025; c.quaternion.slerpQuaternions(a.quat, b.quat, k); const f = a.fov + (b.fov - a.fov) * k; if (Math.abs(f - c.fov) > .01) { c.fov = f; c.updateProjectionMatrix(); } c.updateMatrixWorld(); }

  render(dt) {
    if (this.outdoors) { const F = this.meadow.field, e = this.cam.matrixWorld.elements; this.contact.set(e[12], 0, e[14]); this.shared.uHaze.value.set(0, 0, 0); this.pipe.render(F.scene || (this.nothing ??= new THREE.Scene()), this.cam, dt, { clear: F.clear, contactCenter: this.contact }); return; }
    const inside = this.state === 'home' || this.state === 'end', scene = inside ? this.homeScene : this.scene; if (!inside && this.portal.group.visible && this.portal.openness > .001) this.lookThrough(); scene.updateMatrixWorld(); const e = this.cam.matrixWorld.elements; this.contact.set(e[12], 0, e[14]); this.shared.uHaze.value.set(.05, .055, .052).multiplyScalar(inside ? .2 : 1); this.pipe.render(scene, this.cam, dt, { clear: inside ? this.homeClear : this.clear, contactCenter: this.contact });
  }
  quietDown() { this.hum?.stop(.3); this.hum = null; this.morning?.stop(.6); this.morning = null; this.voice?.stop(.3); this.voice = null; this.shut = false; }
}
export { EYE, LANDMARKS, LANDMARK_OF };
