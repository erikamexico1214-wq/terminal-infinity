// Continuous sounds. A Loop is what engine.loop() hands out: a promise that something is going on somewhere, which only turns
// into audio nodes while somebody could hear it.
import { Spot } from './mixer.js';
import { HomePlayer, MachinePlayer, PianoPlayer } from './players.js';
import { FieldPlayer } from './field.js';

/** Everything loop() can start. range: metres beyond which it has no nodes at all. outdoors: it does not belong to the terminal, and does not
 *  fall silent with it. */
export const LOOPS = {
  machine: { group: 'tone', player: MachinePlayer, ref: 1.8, wet: 0.45, range: e => (e.carrying ? 260 : 60), hrtf: true }, // carrying: it calls you
  piano: { group: 'tone', player: PianoPlayer, ref: 2.3, wet: 0.6, range: 60, hrtf: true },
  home: { group: 'tone', player: HomePlayer, wet: 0.1 },
  portal: { group: 'tone', buffer: 'portal', ref: 4, wet: 0.5, range: 90 },
  carousel: { group: 'set', buffer: 'carousel', ref: 4, wet: 0.55, range: 70 },
  xray: { group: 'set', buffer: 'xray', ref: 2.2, wet: 0.4, range: 45 },
  travelator: { group: 'set', buffer: 'travelator', ref: 3, wet: 0.5, range: 55 },
  rollerbag: { group: 'set', buffer: 'rollerbag', ref: 2.6, wet: 0.5, range: 46 },
  boardIdle: { group: 'set', buffer: 'board', ref: 2.4, wet: 0.35, range: 26 },
  field: { group: 'tone', player: FieldPlayer, wet: 0, outdoors: true }, // set({ gain, tree }): tree 0..1, how near one is to it
};
const STILL = 0.02; // a rate below this is standing still

/** What engine.loop() returns. Far away, at rest, or before the first click it exists without any audio nodes. */
export class Loop {
  constructor(engine, id, name, { pos = null, gain = 1, rate = 1, tree = 0 } = {}) {
    this.engine = engine;
    this.id = id;
    this.name = name;
    this.spec = LOOPS[name];
    this.pos = pos && { x: pos.x, y: pos.y, z: pos.z };
    this.gain = gain;
    this.rate = rate;
    this.tree = tree;
    this.spot = this.player = this.source = null;
    this.idle = 0;
    this.ended = false;
  }

  /** Any of { pos, gain, rate, tree }. rate 0 stops it dead, the way a suitcase stops when its owner does. */
  set({ pos, gain, rate, tree } = {}) {
    if (this.ended) return this;
    if (pos) {
      this.pos ??= { x: 0, y: 0, z: 0 };
      this.pos.x = pos.x;
      this.pos.y = pos.y;
      this.pos.z = pos.z;
      if (this.spot?.pan) this.spot.move(pos);
    }
    if (gain !== undefined) this.gain = gain;
    if (tree !== undefined) this.tree = tree;
    if (rate !== undefined && Math.abs(rate - this.rate) > 0.004) {
      const was = this.rate;
      this.rate = rate;
      if (this.spot) this.#changePace(was);
    }
    return this;
  }
  stop(fade = 0.4) {
    if (this.ended) return;
    this.ended = true;
    if (this.engine.loops.get(this.id) === this) this.engine.loops.delete(this.id);
    this.#sleep(fade);
  }

  /** Silent at once, without being over: it goes on as soon as it may be heard again. */
  rest(fade = 0.1) {
    this.#sleep(fade);
  }

  #changePace(was) {
    const { engine, spot, source, rate } = this, now = engine.ctx.currentTime;
    if (rate <= STILL) {
      spot.level.jump(0, now, 0.012);
      if (was > STILL && this.name === 'rollerbag') { // the shell settles on its wheels
        engine.fire('step.rubber.ball.0', spot.dry, { when: now + 0.015, gain: 0.5, rate: 1.7 });
      }
      return;
    }
    if (source) source.playbackRate.setTargetAtTime(rate, now, was <= STILL ? 0.001 : 0.06);
    if (was <= STILL) spot.level.jump(this.gain, now, 0.05);
  }

  tick(now, dt) {
    if (this.#inRange() && this.gain > 0.001 && this.rate > STILL) {
      this.idle = 0;
      if (!this.spot) this.#wake(now);
    } else if (this.spot && (this.idle += dt) > 1.5) this.#sleep(0.1);
    if (!this.spot) return;
    if (this.rate > STILL) this.spot.level.to(this.gain, now, 0.06);
    this.spot.aim(now);
    this.player?.tick(now, dt);
  }

  #inRange() {
    if (this.engine.gone && !this.spec.outdoors) return false;
    if (!this.pos) return true;
    const { range = 60 } = this.spec, metres = typeof range === 'function' ? range(this.engine) : range;
    return this.engine.distance(this.pos) < metres * (this.spot ? 1.1 : 1); // a little reluctant to let go, or it would flicker at the edge
  }

  #wake(now) {
    const { engine, spec } = this, spot = (this.spot = new Spot(engine, engine.groups[spec.group], { ...spec, pos: this.pos }));
    spot.level.jump(0, now, 0.001);
    spot.level.jump(this.gain, now + 0.005, 0.25);
    spot.aim(now, 0.001);
    if (spec.player) {
      this.player = new spec.player(engine, spot.into, this);
      return;
    }
    const s = (this.source = engine.make('BufferSource'));
    s.buffer = engine.bank.get(spec.buffer);
    s.loop = true;
    s.playbackRate.value = this.rate;
    s.connect(spot.into);
    s.start(now, engine.r() * s.buffer.duration); // two carousels side by side must not run in step
  }

  #sleep(fade) {
    const { engine, spot, player, source } = this;
    if (!spot) return;
    this.spot = this.player = this.source = null;
    const now = engine.ctx.currentTime, end = now + fade * 1.4 + 0.05;
    spot.level.jump(0, now, fade);
    player?.stop(end);
    source?.stop(end);
    engine.later(end + 0.1, () => {
      spot.free();
      if (source) engine.release([source]);
    });
  }
}
