// After the cut: the grass, the one tree, and the words. world/field.js knows what it looks like; this file knows what one does there.
//
//   dark ──▶ on one's back, eyes opening ──▶ sitting ──▶ standing ──▶ walking about ──words──▶ at the tree, or after a while: the end
import * as THREE from 'three';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ease = x => x * x * (3 - 2 * x), between = (t, a, b) => ease(clamp((t - a) / (b - a))), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), wrap = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
/** Seconds: the first light between the lids, sitting up, standing up, being able to walk, the words; how long the walk may take, and how long somebody stands who does not want to. */
export const TIMES = { lids: 1.1, sit: 5.6, rise: 8.2, walk: 10.2, words: 15.5, late: 62, still: 17 };
const THERE = 3.6;                                                   // metres from the trunk that count as having arrived
/** Lids, as somebody opens them who has slept too long: a crack, shut again, half, a blink, open. */
const LIDS = [[1.1, 0], [1.8, .30], [2.3, .05], [2.6, .05], [3.9, .68], [4.5, .78], [4.62, .1], [4.9, .85], [5.8, 1]];
export function lids(t) { if (t <= LIDS[0][0]) return 0; for (let i = 1; i < LIDS.length; i++) if (t < LIDS[i][0]) { const [a, x] = LIDS[i - 1], [b, y] = LIDS[i]; return x + (y - x) * ease((t - a) / (b - a)); } return 1; }
/** For as long as the field has not arrived (or never will): level ground, and no tree. */
const NOWHERE = { scene: null, clear: new THREE.Color(.02, .025, .03), spawn: { x: 0, z: 0, yaw: 0 }, tree: null, world: { clearance: () => 9 }, look: {} };

export class Meadow {
  constructor(game) { this.game = game; this.v = new THREE.Vector3(); this.keep = null; this.there = false; }
  /** Set by main.js as soon as it has been fetched. */
  get field() { return this.here || NOWHERE; }

  enter() {
    const g = this.game, p = g.player, F = this.here = g.field || null, f = this.field, L = g.pipe.look; this.there = true; this.t = 0; this.idle = 0; this.said = false; this.breath = {}; this.glide = null; g.state = 'waking'; g.outdoors = true; g.travellers.enabled = false; F?.enter?.();
    this.keep = { exposure: L.exposure, bloom: L.bloom, vignette: L.vignette, grain: L.grain, auto: L.auto }; L.strain = L.flash = L.warp = 0; this.dress(); g.director.shake = 0; L.fade.set(0, 0, 0, 0); g.ui?.eyelids?.(0); p.world = f.world; p.reset(); p.place(f.spawn.x, f.spawn.z, f.spawn.yaw, 1.2); p.frozen = true; p.shake = 0; p.pull = null; g.pipe.cut();
  }
  dress() { const L = this.game.pipe.look, k = this.field.look || {}; for (const n of ['exposure', 'bloom', 'vignette', 'grain', 'auto', 'aberration']) if (k[n] !== undefined) L[n] = k[n]; if (k.tint) L.tint.set(...k.tint); }
  leave() { if (!this.there) return; const g = this.game; this.there = false; this.here?.leave?.(); this.here = null; Object.assign(g.pipe.look, this.keep || {}); g.pipe.look.aberration = .0014; g.pipe.look.tint.set(1, 1, 1); g.outdoors = false; g.ui?.eyelids?.(1); g.ui?.partTwo?.(false, { instant: true }); this.air?.stop?.(.4); this.air = null; }

  update(dt, input) {
    const g = this.game, p = g.player, f = this.field, c = g.cam, calm = g.calm, moving = input && Math.abs(input.move.x) + Math.abs(input.move.y) > .2; this.t += dt * (g.state === 'waking' && this.t > 4.9 && moving ? 1.8 : 1); const t = this.t;
    if (!this.here && g.field) { this.here = g.field; this.here.enter?.(); this.dress(); p.world = this.here.world; }                                              // it has only just arrived
    if (!this.air) this.air = g.audio?.loop?.('field', 'field', { gain: 0 }) || null; for (const [at, only] of [[.35, 'breath'], [TIMES.sit, 'sit'], [TIMES.rise, 'rise']]) if (t > at && !this.breath[only]) { this.breath[only] = true; g.audio?.play?.('fieldWake', { only }); }
    if (g.state === 'end') this.rest(dt); else { const steady = t < TIMES.walk; p.frozen = steady; p.update(dt, steady ? this.looking(input) : input || g.still); if (steady) this.wake(t); else if (g.state === 'waking') g.state = 'field'; }
    const e = c.matrixWorld.elements, near = f.tree ? Math.hypot(f.tree.x - e[12], f.tree.z - e[14]) : 99; this.near = near;
    f.update?.(dt, { time: g.time, camera: c, player: p.pos, calm, eye: e[13] }); if (g.state !== 'end') g.ui?.eyelids?.(lids(t));
    // ---- the words, and when it is over
    if (t > TIMES.words && !this.said) { this.said = true; g.ui?.partTwo?.(true); } this.idle = moving ? 0 : this.idle + dt;
    if (g.state === 'field' && this.said && t > TIMES.words + 8.5 && (near < THERE || t > TIMES.late || this.idle > TIMES.still - 8)) this.finish();
    this.hear(dt, near);
  }
  /** While one cannot walk yet one can already look about a little. */
  looking(input) { const s = this._s ??= { takeLook: o => { o.x = o.y = 0; return o; }, move: { x: 0, y: 0 }, sprint: false, crouch: false }; input?.takeLook?.(this._l ??= {}); return s; }
  /** On one's back, looking at the sky through the grass; then up, in two goes. */
  wake(t) {
    const c = this.game.cam, p = this.game.player, f = this.field, up = between(t, TIMES.sit, TIMES.sit + 1.7), stand = between(t, TIMES.rise, TIMES.walk - .1), slow = Math.sin(t * .5) * .02, e = this._e ??= new THREE.Euler(0, 0, 0, 'YXZ');
    const eye = .2 + .56 * up + .86 * stand + .05 * Math.sin(up * Math.PI) - .06 * Math.sin(stand * Math.PI), back = -.35 * (1 - up), fx = -Math.sin(f.spawn.yaw), fz = -Math.cos(f.spawn.yaw);
    const sky = 1.16 + slow + .05 * Math.sin(t * .31), hands = -.30 * Math.sin(clamp((t - TIMES.sit - .7) / 1.8) * Math.PI), ahead = .05, pitch = sky + (ahead - sky) * up + hands - .10 * Math.sin(stand * Math.PI), yaw = f.spawn.yaw + (.34 + slow) * (1 - between(t, TIMES.sit + .5, TIMES.walk - .6)) * (1 - .2 * up), roll = .09 * (1 - up) + .05 * Math.sin(up * Math.PI) - .025 * Math.sin(stand * Math.PI);
    c.position.set(f.spawn.x + fx * back, eye + Math.sin(t * 1.35) * .003, f.spawn.z + fz * back); e.set(pitch, yaw, roll); c.quaternion.setFromEuler(e); c.updateMatrixWorld(); p.yaw = f.spawn.yaw; p.pitch = ahead;
  }
  finish() { const g = this.game, c = g.cam, f = this.field; g.state = 'end'; this.glide = { t: 0, pos: c.position.clone(), quat: c.quaternion.clone(), fov: c.fov }; const T = f.tree || new THREE.Vector3(-5, 0, -46), to = this.to = new THREE.Vector3(T.x + 7.5, 1.95, T.z + 31), m = new THREE.Matrix4().lookAt(to, this.v.set(T.x + 4.6, 6.4, T.z), new THREE.Vector3(0, 1, 0)); this.toQuat = new THREE.Quaternion().setFromRotationMatrix(m); g.onEnd?.(g.stats); }
  /** One looks back at it from a little further away, for as long as one likes. */
  rest(dt) { const a = this.glide, c = this.game.cam; a.t += dt; const k = ease(clamp(a.t / 11)); c.position.lerpVectors(a.pos, this.to, k); c.position.y += Math.sin(this.game.time * .7) * .004; c.quaternion.slerpQuaternions(a.quat, this.toQuat, k); const fov = a.fov + (54 - a.fov) * k; if (Math.abs(fov - c.fov) > .01) { c.fov = fov; c.updateProjectionMatrix(); } c.updateMatrixWorld(); }
  hear(dt, near) {
    const g = this.game, A = g.audio; if (!A) return; const e = g.cam.matrixWorld.elements, h = g.heard, p = g.player; this.air?.set?.({ gain: between(this.t, .3, 4.5), tree: clamp(1 - (near - 3) / 24) }); A.setListener(this.v.set(e[12], e[13], e[14]), g.f.set(-e[8], -e[9], -e[10]), g.q.set(e[4], e[5], e[6]));
    h.space = 'field'; h.time = g.time; h.paused = false; h.crystal = null; h.speed = g.state === 'field' ? p.speed : 0; h.stamina = p.stamina; h.sprinting = p.sprinting; h.crouching = p.crouching; h.frozenCrowd = 0; h.darkness = 0; h.nearWindow = 0; h.machine.dist = 999; for (const q of g.tubes) q.level = 0; A.update(dt, h);
  }
}
