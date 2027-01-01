// The Meridian Lounge. The building (pipeline/modules/lounge.py) contributes everything that stands still. This adds what does not:
//
//   the keys        of the baby grand go down one at a time, in step with what the sound engine is about to play. Come within two
//                   metres and look at them, and the tune stops where it is: the last key stays down, and it waits. Look away and it
//                   goes on with the next note. Whoever likes may play that note for it.
//   the crystal     goes round above the strings, and rises and falls like a chest
//   the lamps       breathe with it, three parts in a hundred
//   the telephone   is off the hook, and the piano is on the line
//   the bell        on the cloakroom counter: the whole room listens for a moment. Nobody comes.
//
// When the crystal is taken the tune breaks off, the lamps hold their breath, and the piano is only a piano.
//
// There is one source of truth for the tune, the PianoPlayer of the sound engine. This room listens to what it schedules. Without
// sound, or before the first click, a second player of the same kind plays to nobody on the room's own clock, so the keys move anyway.
import * as THREE from 'three';
import { DynamicProp } from '../dynamic.js';
import { PianoPlayer } from '../../audio/players.js';
import { pianoRate, pianoRoot } from '../../audio/crystals.js';
import { TUNE } from '../../audio/things.js';
import { BREATH, breathing } from '../../game/crystals.js';
import { rng } from '../../core/rng.js';

const NAME = 'lounge', TAU = Math.PI * 2;
const COUNT = 88, DIP = .0102;                    // keys; metres the front edge of a key goes down
const KEYBOARD = [.56, .745, .68];                // half length, height and distance of the keys from the origin of the piano, in its own frame
const NEAR = 2.0;                                 // metres from the keyboard within which it notices that it is being watched
const LOOK = .905, LOOKED = .860;                 // cosine between the view and the keys: enough to stop it, enough to keep it waiting
const SHY = .85;                                  // seconds of not being watched before it dares to go on
const PATIENCE = 14;                              // seconds of being watched after which it shows, without a sound, which key would be next
const HOLD_RIGHT = 1.9, HOLD_LEFT = 3.3;          // seconds a finger stays down when nothing follows
const DOWN = .013, UP = .050;                     // time constants of a key
const SEEN = 30, HEARD = 6;                       // metres: keys are drawn, the receiver is worth a sound
const ORBIT = BREATH * 5;                         // seconds for one turn of the crystal
const PITCH = 443.5;                              // Hz of the A above middle C, as flat as this piano is on average

const damp = (a, b, tau, dt) => b + (a - b) * Math.exp(-dt / tau);
const smooth = (a, b, x) => { const k = Math.min(Math.max((x - a) / (b - a), 0), 1); return k * k * (3 - 2 * k); };
/** Key that belongs to a frequency, counted from the lowest A. */
const keyOf = hz => Math.min(Math.max(Math.round(48 + 12 * Math.log2(hz / PITCH)), 0), COUNT - 1);

/** The surface shader with one more line: every vertex knows its key (uv.x) and how far it is from the pivot (uv.y). */
function sinkable(mat, value) {
  const open = 'void main() {', where = 'vec4(position, 1.)', from = mat.vertexShader;
  if (!from.includes(open) || !from.includes(where)) { console.warn('lounge: the surface shader has changed, the piano keys stand still'); return; }
  mat.uniforms.uKeys = { value };
  mat.vertexShader = from.replace(open, `uniform float uKeys[${COUNT}];\n${open}\n  vec3 sunk = position; sunk.y -= uKeys[int(clamp(uv.x + .5, 0., ${COUNT - 1}.))] * ${DIP} * uv.y;`).replaceAll(where, 'vec4(sunk, 1.)').replace('vUv = uv * uUvScale', 'vUv = position.xz');
  mat.name = 'piano keys';
}

export default class Lounge {
  /** @param ctx { lib, shared, world, audio = null } */
  constructor({ lib, shared, world, audio = null }) {
    Object.assign(this, { lib, shared, world, audio }); this.cell = null; this.group = new THREE.Group(); this.group.name = 'meridian lounge'; this.group.matrixAutoUpdate = false; this.w = [0, 0];
    const def = lib.modules.get(NAME), find = t => def?.anchors.find(a => a.t === t) || null; this.crystal = find('crystal'); this.keyAnchor = find('piano_keys'); this.phoneAnchor = find('phone'); this.bellAnchor = find('bell');
    // --- the keys: one mesh, one draw call
    this.at = new Float32Array(COUNT); this.goal = new Uint8Array(COUNT); this.tau = new Float32Array(COUNT).fill(UP); this.lift = new Float64Array(COUNT).fill(-1); this.right = this.left = -1;
    this.queue = { n: 0, key: new Int16Array(32), when: new Float64Array(32) }; this.keyboard = new THREE.Vector3(); this.along = new THREE.Vector3(); this.front = new THREE.Vector3();
    if (this.keyAnchor && lib.props.piano_keys) { this.keys = new DynamicProp(lib, 'piano_keys', { def, mirror: false, contact: false, tint: [1, .955, .86] }); sinkable(this.keys.mat, this.at); this.group.add(this.keys.object); } else this.keys = null;
    // --- the pianist
    this.clock = 0; this.sound = this.player = this.mute = null; this.say = { pos: new THREE.Vector3(), gain: 1 }; this.phone = new THREE.Vector3(); this.line = { pos: this.phone, group: 'tone', ref: .32, wet: .04, lp: 1900, gain: 0, rate: 1, when: 0 };
    try { const self = this; this.mute = new PianoPlayer({ ctx: { get currentTime() { return self.clock; } }, r: rng(0x3142), fire: () => null }, null); } catch (e) { console.warn('lounge: nobody at the piano,', e.message); }
    // --- what one can do here
    this.note = { pos: this.keyboard, radius: 1.45, verb: 'Play the next note', enabled: false, act: () => this.play() }; this.bell = { pos: new THREE.Vector3(), radius: 1.5, verb: 'Ring', enabled: false, act: () => this.ring() }; this.list = [this.note, this.bell];
    // --- lamps
    this.breathe = (cx, cz, t, m, cell) => {
      if (cell !== this.cell || !cell) return; const b = breathing(this.audio?.breath ?? this.t) - .5, k = this.calm ? 0 : this.alive, heard = this.calm ? 0 : this.heard;
      m.acc *= (1 + .030 * 2 * b * k) * (.93 + .07 * this.alive) * (1 - .16 * heard); m.special *= 1 + (this.calm ? .16 : .46) * b;
    };
    this.reset(); this.sit(this.mute);
  }

  get interactables() { return this.list; }

  // ------------------------------------------------------------------ coming and going
  attach(cell) {
    if (this.cell) this.detach(); this.cell = cell; const { world, w } = this, place = (v, x, y, z) => { world.toWorld(cell, x, z, w); return v.set(w[0], y, w[1]); };
    const a = this.keyAnchor; if (a) {
      const s = Math.sin(a.r), c = Math.cos(a.r), [half, y, z] = KEYBOARD; place(this.keyboard, a.p[0] + s * z, a.p[1] + y, a.p[2] + c * z); place(this.front, a.p[0] + s * (z + 1), 0, a.p[2] + c * (z + 1)); this.front.sub(this.keyboard).setY(0).normalize(); this.along.set(this.front.z, 0, -this.front.x).multiplyScalar(half);
      place(this.say.pos, a.p[0], a.p[1] + .95, a.p[2]); if (this.keys) { const o = this.keys.object; place(o.position, a.p[0], a.p[1], a.p[2]); o.rotation.y = a.r + cell.rot; }
    }
    if (this.phoneAnchor) place(this.phone, ...this.phoneAnchor.p); if (this.bellAnchor) { place(this.bell.pos, ...this.bellAnchor.p); this.bell.enabled = true; }
    world.group.add(this.group); this.group.updateMatrixWorld(true); this.lighted = -9; const fx = world.fx ??= []; if (!fx.includes(this.breathe)) fx.push(this.breathe);
  }
  detach() {
    const fx = this.world.fx, i = fx ? fx.indexOf(this.breathe) : -1; if (i >= 0) fx.splice(i, 1);
    this.quiet(.6); this.group.removeFromParent(); this.cell = null; this.note.enabled = this.bell.enabled = false; this.rest();
  }
  /** Back to 3:14. */
  reset() {
    this.t = 0; this.alive = 1; this.taken = this.calm = this.hush = this.shown = false; this.stare = this.away = 0; this.until = -1; this.heard = 0; this.quiet(.1); this.rest(); if (this.mute) { this.mute.at = 0; this.mute.next = this.clock + .8; }
  }
  /** All fingers off the keys. */
  rest() { this.goal.fill(0); this.at.fill(0); this.tau.fill(UP); this.lift.fill(-1); this.right = this.left = -1; this.queue.n = 0; }
  quiet(fade) { this.sound?.stop?.(fade); this.sound = null; if (this.mute) this.sit(this.mute); }
  dispose() { this.detach(); this.keys?.dispose(); }

  // ------------------------------------------------------------------ the tune
  /** Somebody else takes the stool: the player with sound, or the one without. The tune goes on where it was. */
  sit(player) {
    const was = this.player; if (!player || player === was) return; this.player = player; this.queue.n = 0; if (was && typeof was.at === 'number') player.at = was.at % TUNE.length;
    for (let k = 0; k < COUNT; k++) if (this.goal[k]) { this.goal[k] = 0; this.lift[k] = -1; } this.right = this.left = -1;
    if (player.seated) return; player.seated = true; const { hit, tick } = player, self = this;            // its hands are watched from here on
    player.hit = function (name, when, gain, rate, lp, into) { self.overhear(name, when, gain, rate); return hit.call(this, name, when, gain, rate, lp, into); };
    player.tick = function (now, dt) { if (self.hush) this.next = Math.max(this.next, now + .5); return tick.call(this, now, dt); };
  }
  /** The player has decided to strike a string at a moment still to come. */
  overhear(name, when, gain, rate) {
    const i = parseInt(name.slice(6), 10); if (!name.startsWith('piano.') || !(i >= 0)) return; this.strike(rate / pianoRate(1, i), when);
    const A = this.audio; if (this.player !== this.mute && this.near < HEARD && A?.ctx && A.shot) { const l = this.line; l.when = when + .11; l.gain = gain * .30; l.rate = rate * .997; A.shot(name, l); }          // and this is how it sounds down the line
  }
  strike(hz, when) { const q = this.queue; if (q.n < q.key.length) { q.key[q.n] = keyOf(hz); q.when[q.n++] = when; } }
  press(k, now) {
    const low = k < 37, before = low ? this.left : this.right; if (before >= 0 && before !== k) this.lift[before] = Math.min(this.lift[before], now + .07); if (this.goal[k]) this.at[k] = Math.min(this.at[k], .30);         // the same key again: it has to come up first
    this.goal[k] = 1; this.tau[k] = DOWN; this.lift[k] = now + (low ? HOLD_LEFT : HOLD_RIGHT); if (low) this.left = k; else this.right = k;
  }
  /** One note, played by a stranger. Some of them make no sound: those are the ones it cannot remember. */
  play() {
    const p = this.player, now = this.now; if (!p || !this.cell) return; const n = TUNE[p.at % TUNE.length], i = pianoRoot(n.hz); p.at = (p.at + 1) % TUNE.length; p.next = Math.max(p.next, now + 1.6); if (this.shown) { this.letGo(now); this.shown = false; } this.stare = Math.min(this.stare, .5);
    if (n.lost) this.strike(n.hz, now); else p.hit(`piano.${i}`, now, .8, pianoRate(n.hz, i) * 2 ** ((-19 + 13 * Math.sin(n.hz * 1.7)) / 1200), 3600);
  }
  letGo(now) { for (let k = 0; k < COUNT; k++) if (this.goal[k]) this.lift[k] = Math.min(this.lift[k], now + .06); }

  /** A call bell is not among the engine's sounds: a struck brass cup, a clapper, nothing else. */
  ring() {
    this.until = this.t + 4.6; this.rung = this.t; const A = this.audio, ctx = A?.ctx; if (!ctx || !A.shot) return; let b = this.brass;
    if (!b) { const sr = ctx.sampleRate, n = Math.floor(sr * 2.4), d = (b = this.brass = ctx.createBuffer(1, n, sr)).getChannelData(0); for (const [f, a, k] of [[2349, .44, 2.2], [2361, .30, 1.9], [4722, .16, 4.4], [6630, .20, 6.0], [9780, .09, 11], [1060, .05, 30]]) for (let i = 0; i < n; i++) { const s = i / sr; d[i] += a * Math.exp(-s * k) * Math.sin(TAU * f * s) * Math.min(1, s * 1300); } }
    A.shot('', { buffer: b, pos: this.bell.pos, ref: 2, wet: .5, gain: .42, group: 'set' });
  }

  // ------------------------------------------------------------------ the crystal
  /** One slow turn over the strings, up with every breath in, leaning a little into the curve. */
  crystalPose(t, out) {
    const a = this.crystal, c = this.cell; if (!a || !c) return; const q = t * TAU / ORBIT, r = a.orbit ?? .1, b = breathing(this.audio?.breath ?? t); this.world.toWorld(c, a.p[0] + r * Math.cos(q), a.p[2] + r * .8 * Math.sin(q), this.w);
    out.pos.set(this.w[0], a.p[1] + .060 * (b - .45) + .007 * Math.sin(t * .83), this.w[1]); out.quat?.set(.035 * Math.sin(q), 0, -.035 * Math.cos(q), 1).normalize();
  }

  // ------------------------------------------------------------------ every frame
  update(dt, t, { player, camera, taken = false, reduceFlashing = false } = {}) {
    if (!this.cell) return; this.t = t; this.calm = reduceFlashing; dt = Math.min(dt, .1); this.clock += dt; this.alive = damp(this.alive, taken ? 0 : 1, taken ? 1.4 : .5, dt); const s = t - (this.rung ?? -99); this.heard = s >= 0 && s < 4.6 ? smooth(.10, .5, s) * (1 - smooth(1.6, 4.4, s)) : 0;
    // --- who plays, and what time it is for them
    const A = this.audio; if (this.sound?.ended) this.sound = null; if (A && !this.sound) this.sound = A.loop?.('piano', 'piano', this.say) || null;
    const real = A?.ctx && this.sound?.player || null, p = real || this.mute; if (p !== this.player) this.sit(p); const now = this.now = p === this.mute || !p ? this.clock : A.ctx.currentTime;
    // --- is somebody watching?
    const K = this.keyboard; let near = 1e9, watching = false; this.near = 1e9;
    if (player) {
      const x = player.x - K.x, z = player.z - K.z, u = Math.min(Math.max((x * this.along.x + z * this.along.z) / (KEYBOARD[0] * KEYBOARD[0]), -1), 1); near = Math.hypot(x - this.along.x * u, z - this.along.z * u); this.near = Math.hypot(player.x - this.phone.x, player.z - this.phone.z);
      if (near < NEAR && camera) {
        const e = camera.matrixWorld.elements, inFront = (e[12] - K.x) * this.front.x + (e[14] - K.z) * this.front.z > -.35; let best = -1;          // the fallboard hides the keys from everywhere else
        if (inFront) for (let i = -2; i <= 2; i++) { const X = K.x + this.along.x * i * .5 - e[12], Y = K.y - e[13], Z = K.z + this.along.z * i * .5 - e[14], l = Math.hypot(X, Y, Z) || 1; best = Math.max(best, -(X * e[8] + Y * e[9] + Z * e[10]) / l); }
        watching = best > (this.stare > 0 ? LOOKED : LOOK); this.note.enabled = inFront;
      } else this.note.enabled = false;
    } else this.note.enabled = false;
    if (watching) { this.stare += dt; this.away = 0; } else if (this.stare > 0 && (this.away += dt) > SHY) this.stare = 0;
    const waiting = this.stare > .08, was = this.hush; this.hush = taken || waiting || t < this.until;
    // --- the finger that was down stays down for as long as it is watched
    if (waiting && !taken) {
      for (let k = 0; k < COUNT; k++) if (this.goal[k]) this.lift[k] = Math.max(this.lift[k], now + .25);
      if (this.stare > PATIENCE && !this.shown && p) { this.shown = true; this.letGo(now); const k = keyOf(TUNE[p.at % TUNE.length].hz); this.goal[k] = 1; this.tau[k] = 1.1; this.lift[k] = now + 1; this.right = k; }
    } else if (was && !this.hush) this.shown = false;
    if (taken && !this.taken) for (let k = 0; k < COUNT; k++) if (this.goal[k]) { this.lift[k] = now + 1.2; this.tau[k] = -.45; } this.taken = taken;                // negative: how slowly it will come up again
    if (p && p === this.mute) p.tick(now);
    // --- keys
    const q = this.queue; for (let i = 0; i < q.n; i++) if (q.when[i] <= now) { this.press(q.key[i], now); q.n--; q.key[i] = q.key[q.n]; q.when[i] = q.when[q.n]; i--; }
    for (let k = 0; k < COUNT; k++) {
      if (this.goal[k] && this.lift[k] <= now) { this.goal[k] = 0; this.tau[k] = this.tau[k] < 0 ? -this.tau[k] : UP; if (this.right === k) this.right = -1; if (this.left === k) this.left = -1; }
      const a = this.at[k], g = this.goal[k]; if (a !== g) { const v = damp(a, g, Math.abs(this.tau[k]), dt); this.at[k] = Math.abs(v - g) < .004 ? g : v; }
    }
    if (this.keys) { const seen = near < SEEN; this.keys.visible = seen; if (seen && Math.abs(t - this.lighted) > .2) this.relight(t); }
  }
  /** The prop would measure the light at the feet of the piano. It is the keyboard that counts. */
  relight(t) {
    this.lighted = t; const d = this.keys, K = this.keyboard, f = this.front; d.relight(this.world, true); this.world.ambientAt(K.x + f.x * .06, K.y + .14, K.z + f.z * .06, d.amb); for (let i = 0; i < 6; i++) d.u.uAmb.value[i].fromArray(d.amb, i * 3);
  }
}
