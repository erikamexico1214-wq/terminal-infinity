// A terminal without pictures or sound: real module data, real rules, stand-ins for everything that needs a graphics card.
import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs';
import * as THREE from 'three'; import { readTpak } from '../../src/core/tpak.js'; import { ProbeGrid } from '../../src/world/library.js';
const root = new URL('../../', import.meta.url).pathname;
export const NAMES = ['hub', 'gate_a', 'gate_b', 'transit', 'junction', 'bridge', 'baggage', 'dutyfree', 'lounge', 'security', 'gate_inf', 'jetway', 'home'];
const node = () => { const g = new THREE.Group(); g.matrixAutoUpdate = false; return g; }, mesh = () => ({ visible: true });
/** Module that has not been built yet: an empty hall (or tube) with the anchors the game needs. */
function blank(name) {
  const W = 96, cell = .25, data = new Uint8Array(W * W * 2), halfZ = name === 'jetway' ? 1.35 : name === 'bridge' ? 4 : 11.5, open = name === 'home' ? 5 : 12.2;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = (i + .5) * cell - 12, z = (j + .5) * cell - 12; let d = Math.min(halfZ - Math.abs(z), open < 12 ? open - Math.abs(x) : 9);
    if (name === 'hub' || name === 'junction') d = Math.max(d, 4 - Math.abs(x)); if (name === 'gate_inf' && z < 0) d = Math.max(d, 1.2 - Math.abs(x));                 // ways out: to the bridges, to the jet bridge
    if (name === 'hub') d = Math.min(d, Math.max(Math.abs(x), Math.abs(z)) - .55); data[(j * W + i) * 2] = data[(j * W + i) * 2 + 1] = Math.max(0, Math.min(250, d * 100));
  }
  const A = { hub: [{ t: 'machine', p: [0, 0, 0], r: Math.PI / 2 }, { t: 'portal', p: [2.9, 0, 0], r: Math.PI / 2 }], home: [{ t: 'arrive', p: [-3, 0, 0], r: Math.PI / 2 }, { t: 'rest', p: [2, 1.2, 1], r: 0 }], baggage: [{ t: 'crystal', id: 0, p: [3, 1, -8] }], dutyfree: [{ t: 'crystal', id: 1, p: [2, 1.25, -8] }], lounge: [{ t: 'crystal', id: 2, p: [6, 1.4, -8] }], security: [{ t: 'crystal', id: 3, p: [1, 1.1, 2] }], jetway: [{ t: 'crystal', id: 4, p: [11.2, 1.3, 0] }] };
  return { name, meta: { half: [12, 12], place: [], props: [], height: 5 }, anchors: A[name] || [], extra: {}, walk: { w: W, h: W, cell, data }, probes: null };
}
export async function headlessLibrary() {
  const modules = new Map(), missing = []; for (const name of NAMES) {
    const f = `${root}assets/mod/${name}.tpk`; let def; if (existsSync(f)) { const b = await readFile(f), { meta, arrays } = await readTpak(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); def = { name, meta, anchors: meta.anchors, extra: meta.extra || {}, walk: { ...meta.walk, data: arrays.walk.data }, probes: new ProbeGrid(meta.probes, arrays.probes.data) }; } else { def = blank(name); missing.push(name); }
    def.createInstance = () => ({ def, root: node(), near: [], far: [], mirror: [] }); modules.set(name, def);
  }
  for (const d of modules.values()) d.probes ??= modules.get('gate_a').probes; return { modules, missing, shared: {}, props: {} };
}
const V = () => new THREE.Vector3(), light = () => ({ pos: V(), color: new THREE.Vector3(0, 0, 0), radius: 3 });
export class CrystalStub { constructor(id) { this.id = id; this.object = node(); this.light = light(); this.reset(); } reset() { this.taken = null; this.done = false; this.t = 0; } relight() {} update(t, dt) { if (this.taken) { this.t += dt; if (this.t > 1.2) this.done = true; } } collect(c) { this.taken = { camera: c }; } dispose() {} }
export class MachineStub {
  constructor() { this.group = node(); this.light = light(); this.reset(); } reset() { this.q = []; this.busyT = 0; this.trans = -1; this.fired = 0; }
  setState(s) { this.state = s; } get moving() { return this.busyT > 0; } insert(id) { this.busyT = 2.6; this.lastInsert = id; } transform() { this.trans = 0; }
  canInteract(cam) { const e = cam.matrixWorld.elements, dx = this.group.position.x - e[12], dz = this.group.position.z - e[14], d = Math.hypot(dx, dz); return d < 2.1 && (-dx * e[8] - dz * e[10]) / d > .6; }
  update(t, dt) { if (this.busyT > 0) this.busyT -= dt; if (this.trans >= 0) { this.trans += dt; for (const [k, [at, n]] of [[6.55, 'crack'], [6.8, 'burst'], [9, 'open']].entries()) if (this.trans > at && !(this.fired & 1 << k)) { this.fired |= 1 << k; this.onEvent?.(n); } } }
}
export class PortalStub {
  constructor() { this.group = node(); this.light = light(); this.reset(); } reset() { this.openness = 0; this.goal = 0; } open(s) { this.goal = 1; this.rate = 1 / s; } update(t, dt) { if (this.goal) this.openness = Math.min(1, this.openness + dt * this.rate); } setView() {}
  contains(a, b) { const g = this.group, s = Math.sin(g.rotation.y), c = Math.cos(g.rotation.y), side = p => (p.x - g.position.x) * s + (p.z - g.position.z) * c, across = p => (p.x - g.position.x) * c - (p.z - g.position.z) * s, u = side(a), v = side(b); if (u * v > 0 || u === v) return false; const k = u / (u - v); return Math.abs(across(a) + (across(b) - across(a)) * k) < .68 && this.openness > .5; }
}
export class HomeStub { attach(c) { this.c = c; } detach() {} update() {} setDawn(v) { this.dawn = v; } tick() { this.ticked = true; } closeDoor() { this.closed = true; } restPose(o) { o.pos.copy(this.c ? new THREE.Vector3(this.c.cx * 24 + 2, 1.2, this.c.cz * 24 + 1) : V()); o.look.set(0, 1, 0); return o; } reset() { this.closed = this.ticked = false; } }
export class PeopleStub {
  constructor(n = 48) { this.accessories = ['suitcase', 'backpack', 'tote', 'briefcase', 'phone', 'cup', 'newspaper', 'coat']; this.free = Array.from({ length: n }, (_, i) => i); this.made = 0; this.clips = new Set(['walk', 'walk_slow', 'walk_stroll', 'idle', 'idle_shift', 'idle_look', 'idle_wait', 'idle_folded', 'stand_bag', 'phone_text', 'phone_ear', 'drink', 'read', 'sit', 'sit_look', 'sit_relaxed', 'sit_lean', 'crouch']); }
  begin() {} create(id) { const lib = this; if (!this.free.length) throw new Error('no room for ' + id); const row = this.free.pop(); this.made++; const o = new THREE.Group(); return { object: o, play(n) { if (!lib.clips.has(n)) throw new Error('no clip ' + n); this.clip = n; return this; }, walk(v) { if (!(v > 0)) throw new Error('walk ' + v); this.clip = 'walk'; return this; }, setFrozen(f) { this.frozen = f; }, lookAt(p) { this.target = p; return this; }, setTint() {}, setAccessories() {}, setLighting(a) { for (const v of a) if (!(v >= 0)) throw new Error('bad light ' + v); }, update() {}, dispose() { lib.free.push(row); } }; }
}
export const outsideStub = () => ({ group: node(), update() {}, load: async () => {} });
export const pipeStub = () => ({ look: { exposure: 1, bloom: .075, aberration: .0014, strain: 0, tint: V(), flash: 0, fade: new THREE.Vector4(), warp: 0 }, size: new THREE.Vector2(1280, 720), cuts: 0, cut() { this.cuts++; }, render() {}, view() {} });
const v = x => ({ value: x }); export const sharedStub = () => ({ tCells: v(null), uTime: v(0), uHaze: v(V()), uPt: v([0, 1, 2].map(() => new THREE.Vector4())), uPtCol: v([V(), V(), V()]) });
/** Records what was played and said; answers like the real thing. */
export class AudioStub { constructor() { this.log = []; this.loops = new Set(); } play(n) { this.log.push(n); return { duration: 1 }; } loop(id, n, o) { if (typeof o !== 'object') throw new Error('loop arguments'); this.loops.add(id); return { set() {}, stop: () => this.loops.delete(id) }; } footstep(s) { this.steps = (this.steps | 0) + 1; this.surface = s.surface; } npcStep() {} setListener() {} update(dt, s) { this.state = s; } }
export class UIStub { constructor() { this.calls = {}; } #n(k, a) { (this.calls[k] ??= []).push(a); } setPrompt(v) { this.prompt = v; this.#n('prompt', v); } setCrystals(s) { this.crystals = JSON.parse(JSON.stringify(s)); } showCrystals() {} setGuide(g) { this.guide = g && { ...g }; } setPass(p) { this.pass = p; } togglePass(on) { this.up = on; } setStamina(v) { this.stamina = v; } swayPass() {} caption() {} }
