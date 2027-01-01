// What happens to somebody who has sold them.
//
// The hum stops. Hall after hall goes out, the farthest first, until there is one lamp left, over the person who has been standing fourteen
// metres behind the player since the second crystal. Every time the lamp fails they are nearer. Nothing in here touches anybody: they only
// come as close as one comes to somebody one knows, and say so. The sound (audio/forbidden.js) is the clock for all of it.
import * as THREE from 'three';
import { hash } from '../core/rng.js';
import { CELL } from '../render/surface.js';
import { DARK, FORBIDDEN as MARKS, lampAt } from '../audio/forbidden.js';
import { COMPANION } from './wardrobe.js';

export { MARKS };
const STAND = [14, 6.2, 2.5, 1.05];                                  // metres: where they stand, and after every failure of the lamp
const { first: OUT, step: HALL } = DARK, LAST = DARK.halls - 1;      // the first lamps go out, seconds from one hall to the next, how many of them count
const COST = .13;                                                    // what every stone in the hatch takes from every lamp
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ease = x => x * x * (3 - 2 * x), wrap = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

export class Forbidden {
  constructor(game) {
    this.game = game; this.light = { pos: new THREE.Vector3(), color: new THREE.Vector3(), radius: 5.5 }; this.eyes = new THREE.Vector3(); this.amb = new Float32Array(18); this.spots = []; this.h = null;
    game.world.fx.push((cx, cz, t, m, c) => this.shade(cx, cz, m, c)); this.reset();
  }
  reset() { this.t = -1; this.cost = 0; this.paid = 0; this.hub = null; this.step = -1; this.lamp = 0; this.over = false; this.light.color.set(0, 0, 0); if (this.h) { this.h.dispose(); this.h = null; } }
  get running() { return this.t >= 0; }

  /** @param from Vector3 of the exchange: they come from the other side */
  start(from) {
    const g = this.game, P = g.player.pos, w = g.world, T = g.travellers; this.t = 0; this.over = false; this.step = -1; this.hub = g.hubAt.slice();
    // ---- a line away from the machine that leads to places where somebody can stand
    const a0 = Math.atan2(P.x - from.x, P.z - from.z); let best = null, most = -1;
    for (let k = 0; k < 15; k++) {
      const a = a0 + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * .16, l = []; let n = 0;
      for (const d of STAND) { let s = null; for (const e of [0, .25, -.2, .5, .8, 1.2]) { const r = d + e * Math.min(1, d / 2), x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r; if (w.clearance(x, z) > .3) { s = [x, z]; break; } } l.push(s); if (s) n += d < 3 ? 4 : 1; }
      const q = n - Math.abs(wrap(a - a0)) * .8; if (q > most) { most = q; best = l; }
    }
    // somebody who stands between a desk and a wall is come to all the same
    this.spots = STAND.map((d, i) => best[i] || [P.x + Math.sin(a0) * d, P.z + Math.cos(a0) * d]);
    if (T.companion) { T.leave(T.companion); T.companion = null; } T.alone = true; T.faceAll(P.clone().setY(1.55));
    const H = g.people; if (H?.create) { try { this.h = H.create(H.models && !H.models.has(COMPANION) ? [...H.models.keys()][0] : COMPANION, { seed: hash(w.seed, 4242), accessories: [] }); this.h.play('idle', { fade: 0, time: 1 }); this.h.lookAt(this.eyes, { head: 1, eyes: 1, torso: .4, speed: 1.4 }); this.h.object.visible = false; this.h.object.matrixAutoUpdate = false; T.group.add(this.h.object); } catch (e) { console.warn('nobody came', e); this.h = null; } }
  }
  /** Put them where they stand now, looking at the player. */
  stand(i) {
    this.step = i; const h = this.h; if (!h) return; const [x, z] = this.spots[i], P = this.game.player.pos, o = h.object; o.visible = true; o.position.set(x, 0, z); o.rotation.y = Math.atan2(P.x - x, P.z - z); o.updateMatrix(); o.updateMatrixWorld(true);
    this.game.world.ambientAt(x, 1.35, z, this.amb); h.setLighting(this.amb, this.game.shared.uPt.value, this.game.shared.uPtCol.value); h.stale = true;
  }

  /** Called for every hall and frame. */
  shade(cx, cz, m, c) {
    if (this.cost) { const k = 1 - COST * this.cost; m.own *= k; m.acc *= k; m.haze *= .5 + .5 * k; } if (this.t < 0) return;
    const d = Math.min(LAST, (c.out ??= this.game.world.walkDistance(cx * CELL, cz * CELL, this.hub[0] * CELL, this.hub[1] * CELL)) / CELL), at = OUT + (LAST - d) * HALL, q = this.t - at; if (q < 0) return;
    const calm = this.game.calm, off = calm ? ease(clamp(q / 1.3)) : q < .09 ? .6 : q < .17 ? .1 : q < .26 ? .8 : 1, last = d < .5 ? .05 * this.lamp : 0;
    m.own *= 1 - off * (1 - last); m.acc *= 1 - off; m.special *= 1 - off * .97; m.add *= 1 - off; m.haze *= 1 - off * .6;
  }
  /** How bright the last lamp is: it fails three times, and comes back. One hears it do so. */
  tube() {
    const calm = this.game.calm, k = lampAt(this.t, calm); return k * (calm ? 1 : .94 + .06 * Math.sin(this.t * 53));
  }

  /** → 'cut' when the sentence is broken off, 'end' when it is time to wake up. */
  update(dt) {
    if (this.t < 0) return null; const g = this.game, was = this.t, heard = this.free ? null : g.audio?.sinceHush ?? null; let now = was + dt; if (heard !== null) now = Math.max(was, Math.abs(heard - now) > .4 ? heard : now + (heard - now) * Math.min(1, dt * 8));      // a slow machine draws fewer pictures, but it does not speak more slowly
    const t = this.t = now, p = g.player, e = g.cam.matrixWorld.elements; this.lamp = this.tube(); this.eyes.set(e[12], e[13], e[14]);
    // ---- nobody sees them walk: they are where they are when the light comes back
    const on = DARK.lamp - .1, next = t >= MARKS.near3 ? 3 : t >= MARKS.near2 ? 2 : t >= MARKS.near1 ? 1 : t >= on ? 0 : -1; if (next !== this.step && next >= 0) { if (next === 0) g.travellers.vanish?.(p.pos.x, p.pos.z, 45); this.stand(next); }
    const [x, z] = this.spots[Math.max(0, this.step)] || [0, 0], a = Math.atan2(p.pos.x - x, p.pos.z - z), k = this.lamp * (this.step === 3 ? .30 : .62);
    this.light.pos.set(x + Math.sin(a) * .42, this.step === 3 ? 2.15 : 2.7, z + Math.cos(a) * .42); this.light.color.set(.80 * k, .96 * k, .86 * k);
    // ---- one turns round. First because of the step behind one, in the end because one has to
    if (this.step >= 0 && t < MARKS.cut) {
      const pull = t > MARKS.say - .5 ? 5 : t > MARKS.near3 ? 3.2 : t > MARKS.near2 ? 2.4 : t > MARKS.near1 ? 1.7 : .7, dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz) || 1; p.yaw += wrap(Math.atan2(-dx, -dz) - p.yaw) * (1 - Math.exp(-pull * dt)); p.pitch += (Math.atan2((d < 3 ? 1.56 : 1.35) - p.eye, d) - p.pitch) * (1 - Math.exp(-pull * .8 * dt));
    }
    this.h?.update?.(dt, g.cam, true);
    g.machine.dim = 1 - ease(clamp((t - OUT - 1.5) / 3.5)) * .97; if (g.exchange) g.exchange.dim = 1 - ease(clamp((t - DARK.lamp + 1.2) / 1.1));
    return was < MARKS.cut && t >= MARKS.cut ? 'cut' : was < MARKS.end && t >= MARKS.end ? 'end' : null;
  }
}
