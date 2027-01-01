// Everything play() can do, one entry per sound.
//   duration  seconds until it is over for the ear (tails run on in the hall)
//   marks     moments inside it, in seconds from the call, for the picture to land on
//   hold      seconds for which the loudspeakers keep quiet, because this matters more
//   note      what the engine should remember, whether or not there is any sound
//   play      (engine, options) make the sound; only called when there is an AudioContext. options always has a gain.
//   stops     true if what play() returns can be cut short: engine.play() passes its stop(fade) on
// duration and hold may depend on the options; then they are functions of them.
import { bufferOf } from './bank.js';
import { cascade, SURGE } from './things.js';
import { KNOCK, PRINT } from './gadgets.js';
import { FORBIDDEN } from './forbidden.js';
import { WAKE } from './field.js';
import { START, horn, inCar } from './car.js';

export { DARK, FORBIDDEN, lampAt } from './forbidden.js';

/** A sound that is simply there, at options.pos. */
const at = (name, group, ref, wet) => (e, { pos, gain }) => e.shot(name, { pos, group, ref, wet, gain });
/** One of several takes in your own hands, a little faster or slower every time. */
const inHand = (e, name, gain, wet = 0.12) => e.shot(name, { group: 'body', wet, gain, rate: e.r.range(0.95, 1.06) });
const LEAVES = Array.from({ length: 10 }, (_, i) => `flap.leaf.${i}`);

export const ONE_SHOTS = {
  /** { id 0..4 } The crystal leaves its place. It is in your hands, so it has no position. */
  pickup: {
    duration: 3.6, hold: 9, marks: { note: 0.335 },
    note: (e, { id = 0 }) => e.taken(id),
    play(e, { id = 0, gain }) {
      e.dip(-9, 1.6, 2.2);
      e.shot(`pickup.${id}`, { group: 'tone', wet: 0.5, gain: 0.8 * gain });
    },
  },
  /** { id 0..4, pos of the coin slot } A coin mechanism, a spiral motor, a click behind the glass; then the hall sings the note. */
  insert: {
    duration: 8, hold: 11, marks: { clunk: 0.4, motorOn: 0.56, motorOff: 1.86, lens: 2.06, bloom: 2.12 },
    note: (e, { id = 0 }) => e.gave(id),
    play(e, { id = 0, pos = e.machineAt, gain }) {
      const t = e.ctx.currentTime + 0.01;
      e.shot('insert.mech', { pos, group: 'tone', when: t, ref: 1.7, wet: 0.4, gain });
      e.dip(-8, 3.4, 3, t + 1.9);
      e.shot(`bloom.${id}`, { group: 'tone', when: t + 2.1, wet: 0.8, gain: 0.9 * gain });
      e.chord(id, t + 2.7, gain);
    },
  },
  /** Nothing to give it: the slot spits the hand back. */
  insertDeny: {
    duration: 0.95,
    play: (e, { pos = e.machineAt, gain }) => e.shot('insert.deny', { pos, group: 'tone', ref: 1.7, wet: 0.35, gain }),
  },
  paChime: {
    duration: 3,
    play(e, { pos = { x: e.ear.x + 8, y: e.ear.y + 3, z: e.ear.z }, gain }) {
      e.shot(e.resolved ? 'chime.b' : 'chime.a', { pos, group: 'voice', ref: 6, wet: 0.9, gain: 0.6 * gain });
    },
  },
  /** { count of cells that change, pos } A split-flap board turning over. A few cells are mixed afresh each time, so no two are alike;
   *  a whole board would take longer than a frame to mix and is played from one of four takes. */
  flap: {
    duration: 2.4,
    play(e, { count = 24, pos, gain }) {
      if (count > 10) return e.shot(`flap.many.${e.r.int(0, 3)}`, { pos, ref: 3.2, wet: 0.5, gain: gain * Math.min(1, 0.6 + count / 200), rate: e.r.range(0.94, 1.06) });
      const leaves = LEAVES.map(name => e.bank.get(name).getChannelData(0));
      e.shot('', { buffer: bufferOf(cascade(count, e.r, leaves)), pos, ref: 3.2, wet: 0.5, gain });
    },
  },
  tubeTick: {
    duration: 0.15,
    play(e, { pos, gain, ref = 2 }) {
      e.shot(`tube.tick.${e.r.int(0, 3)}`, { pos, ref, wet: 0.5, gain: gain * e.r.range(0.6, 1), rate: e.r.range(0.9, 1.12) });
    },
  },
  tubeRestrike: {
    duration: 1,
    play: (e, { pos, gain, ref = 2 }) => e.shot(`tube.strike.${e.r.int(0, 2)}`, { pos, ref, wet: 0.5, gain, rate: e.pitch * e.r.range(0.998, 1.002) }),
  },
  uiHover: { duration: 0.06, play: e => e.fire('ui.hover', e.ui, { rate: e.r.range(0.94, 1.06) }) },
  uiClick: { duration: 0.2, play: e => e.fire('ui.click', e.ui) },
  /** { up: true | false } The boarding pass. */
  ticket: {
    duration: 0.5,
    play: (e, { up = true, gain }) => e.shot(up ? 'ticket.up' : 'ticket.down', { group: 'body', wet: 0.12, gain, rate: e.r.range(0.95, 1.06) }),
  },

  /** The fifth crystal. { voice: false } leaves the loudspeakers out of it. */
  surge: { duration: SURGE.end, hold: 60, marks: SURGE, note: e => e.ending(), play: (e, options) => e.surge(options) },
  glassCrack: {
    duration: 0.9,
    play: (e, { pos, gain }) => e.shot('glass.crack', { pos, group: 'tone', ref: 2.5, wet: 0.5, gain, rate: e.r.range(0.94, 1.06) }),
  },
  glassBurst: { duration: 3, play: at('glass.burst', 'tone', 3.5, 0.5) },
  portalOpen: { duration: 5.2, hold: 20, marks: { open: 3.1 }, play: at('portal.open', 'tone', 6, 0.5) },
  portalEnter: {
    duration: 5, hold: 60, marks: { over: 1.35 }, note: e => { e.pa.stop(.6); e.jobs = e.jobs.filter(j => !j.story); },
    play(e, { gain }) {
      e.dip(-40, 5, 1);
      e.shot('portal.enter', { group: 'tone', wet: 0.1, gain });
    },
  },
  homeArrive: { duration: 9, hold: 60, marks: { chord: 3.75 }, play: (e, { gain }) => e.shot('home.arrive', { group: 'tone', wet: 0.5, gain }) },

  phoneRing: { duration: 3, play: at('phone', 'tone', 2.5, 0.6) },
  doorLatch: { duration: 1.4, play: at('latch', 'tone', 1.8, 0.4) },
  gasp: { duration: 0.6, play: (e, { gain }) => e.shot('gasp', { group: 'body', wet: 0.1, gain }) },

  // --- what one can pick up. All of it is in your hands.
  /** { up: true | false } The map, unfolded and folded. */
  map: { duration: ({ up = true }) => (up ? 0.7 : 0.95), play: (e, { up = true, gain }) => inHand(e, up ? 'map.up' : 'map.down', gain, 0.18) },
  /** { up: true | false } A newspaper, a magazine, a passport: picked up, put down. */
  paper: { duration: 0.5, play: (e, { up = true, gain }) => inHand(e, up ? 'paper.up' : 'paper.down', gain) },
  /** A ring round a room, a word beside it. */
  pen: { duration: 0.45, play: (e, { gain }) => inHand(e, `pen.${e.r.int(0, 2)}`, gain, 0.05) },
  /** A telephone that is not yours, and somebody who knows that you are holding it. */
  buzz: { duration: 0.55, play: (e, { gain }) => e.shot('buzz', { group: 'body', wet: 0.08, gain }) },
  /** Text arriving on an old terminal. */
  typing: { duration: 0.8, play: (e, { gain }) => inHand(e, `typing.${e.r.int(0, 1)}`, gain, 0.1) },
  /** { soft: true | false } A cup, a pair of glasses; or cloth, a shoe. */
  touch: { duration: 0.3, play: (e, { soft = false, gain }) => inHand(e, `touch.${soft ? 'soft' : 'hard'}.${e.r.int(0, 2)}`, gain, 0.1) },

  // --- what stands along the walls: { pos }
  /** { up: true | false, pos } A receiver lifted off its hook, and hung up. engine.call() and hangUp() do this by themselves. */
  handset: { duration: 0.45, play: (e, { up = true, pos, gain }) => e.shot(up ? 'handset.up' : 'handset.down', { pos, group: 'tone', ref: 1.1, wet: 0.35, gain }) },
  /** One touch of a check-in machine. It is tuned to the lights, and so it goes down with them in the end. */
  key: { duration: 0.15, play: (e, { pos, gain }) => e.shot('key', { pos, group: 'tone', ref: 1.1, wet: 0.35, gain, rate: e.pitch }) },
  /** { ok: true | false, pos } The eye that reads boarding passes: one good beep, or two that are sorry. */
  scan: { duration: 0.45, play: (e, { ok = true, pos, gain }) => e.shot(ok ? 'scan.ok' : 'scan.no', { pos, group: 'tone', ref: 1.1, wet: 0.45, gain, rate: e.pitch }) },
  /** { pos } Something is printed, and cut off. */
  printer: { duration: 2.75, hold: 3, marks: PRINT, play: at('printer', 'tone', 1.1, 0.35) },
  till: { duration: 1.1, play: at('till', 'tone', 1.2, 0.4) },
  /** { pos } Cold water on steel, for as long as it takes to drink some. */
  drink: { duration: 2.8, play: at('drink', 'tone', 1.1, 0.4) },
  /** { pos, back } Three knocks on a door of steel; nothing; and then `back` knocks, from the other side. */
  knock: {
    duration: ({ back = 3 }) => KNOCK.answer + KNOCK.gap * back + 0.3, hold: ({ back = 3 }) => KNOCK.answer + KNOCK.gap * back + 3, marks: { answer: KNOCK.answer, gap: KNOCK.gap },
    play(e, { pos, back = 3, gain }) {
      const now = e.ctx.currentTime + 0.01, door = { pos: pos && { x: pos.x, y: pos.y, z: pos.z }, group: 'tone', ref: 1.3 };
      for (const [i, t] of KNOCK.mine.entries()) e.shot(`knock.near.${i}`, { ...door, wet: 0.5, when: now + t + e.r.range(0, 0.012), gain: gain * [0.8, 0.66, 0.92][i] });
      e.dip(-5, 1.6 + KNOCK.gap * back, 3, now + 1.1); // one listens
      for (let i = 0; i < back; i++) {
        const when = now + KNOCK.answer + KNOCK.gap * i + e.r.range(-0.012, 0.012);
        // Heard from where you are by then, which may be further away.
        e.later(when - 0.06, () => e.shot(`knock.far.${e.r.int(0, 2)}`, { ...door, wet: 0.75, when, gain: gain * e.r.range(0.72, 0.85) }), true);
      }
    },
  },
  /** { pos, toward: { x, z } } A loose cable finds something, and what was in it leaves along the hall: towards that point (where one
   *  would go next, not what lies behind the wall: at a junction that may be across the bridge), or the way you are looking. At `run` it sets out. */
  charge: {
    duration: 3.4, hold: 3, marks: { run: 0.35 },
    play(e, { pos = { x: e.ear.x, y: e.ear.y - 0.7, z: e.ear.z }, toward, gain }) {
      const now = e.ctx.currentTime + 0.01, run = now + 0.35, axis = (toward ? Math.abs(toward.z - pos.z) > Math.abs(toward.x - pos.x) : e.space === 'bridge') ? 'z' : 'x'; // piers lie along x, bridges along z
      const way = Math.sign(toward ? toward[axis] - pos[axis] : e.ahead[axis]) || 1;
      e.shot('charge.arc', { pos, group: 'tone', ref: 1.1, wet: 0.4, when: now, gain });
      runAway(e, run, pos, axis, way, gain);
      for (let hall = 1; hall < 6; hall++) { // the tubes it passes
        const there = { x: pos.x, y: 5, z: pos.z };
        there[axis] += way * 24 * hall;
        e.shot(`tube.strike.${hall % 3}`, { pos: there, group: 'tone', ref: 7, wet: 0.7, when: run + 24 * hall / CURRENT, gain: 0.8 * gain, rate: e.pitch });
      }
    },
  },
  /** { id: 0..4 | null, nothing: 0..2 } Nine seconds of somebody's headphones: the room of that crystal. Without one: a kitchen, the sea or an air
   *  conditioner, and you, a moment ago. */
  headphones: { duration: 9, hold: 11, stops: true, play: (e, options) => e.headphones.play(options) },
  /** An aircraft over the roof. There is nothing to see. At `over` it is overhead. */
  flyover: { duration: 6, hold: 7, marks: { over: 2.9 }, play: (e, { gain }) => e.shot('jet', { group: 'tone', wet: 0.22, gain }) },

  // --- the car (docs/CAR.md): { pos }. Who sits in it has them all round, and the hall behind glass.
  /** { open: true | false } At `shut` it is shut. */
  carDoor: {
    duration: 0.9, marks: { shut: 0.06 }, note: e => { e.bank.want(/^(car|radio)/); e.hurry = true; }, // in case it has all been very quick
    play: (e, { open = true, ...o }) => inCar(e, open ? 'car.door.open' : 'car.door.shut', { ...o, cabin: 5000, rate: e.r.range(0.98, 1.02) }),
  },
  /** Three turns, and at `catch` it runs: not before then does the loop let its engine be heard. startRpm(t) in car.js is what the needle does. */
  carStart: {
    duration: START.over, marks: START, note: e => { e.cranking = (e.ctx?.currentTime ?? 0) + START.catch - 0.03; },
    play: (e, o) => inCar(e, 'car.start', { ...o, gain: 0.8 * o.gain, cabin: 2600 }),
  },
  carStop: { duration: 0.6, play: (e, o) => inCar(e, 'car.stop', { ...o, cabin: 4200 }) },
  /** { seconds } Held until stop(), or for that long. */
  carHorn: { duration: ({ seconds = 12 }) => seconds, stops: true, play: horn },
  /** { strength: 0..1 } */
  carBump: {
    duration: 0.6,
    play: (e, { strength = 0.5, gain, ...o }) => inCar(e, `car.bump.${e.r.int(0, 2)}`, { ...o, gain: gain * (0.2 + 0.8 * strength), rate: e.r.range(0.94, 1.08) - 0.08 * strength, lp: 700 + 3600 * strength, cabin: 3200 }),
  },
  /** { on: true | false } */
  carHandbrake: { duration: 0.35, play: (e, { on = true, gain, ...o }) => inCar(e, on ? 'car.brake.on' : 'car.brake.off', { ...o, gain: 0.8 * gain, ref: 1.4, cabin: 5000, rate: e.r.range(0.97, 1.04) }) },

  // --- the other ending (docs/PART2.md)
  /** { id: 0..4, n: 0.., of, pos } The nth stone goes into the hatch, and at `shut` its note is put out. Each of them is a little lower than
   *  the one before, and the hall has a little less to say to it. */
  sell: {
    duration: 1.5, hold: 20, marks: { drop: 0.17, shut: 0.43 }, // from the moment the hatch takes it: SALE in game/exchange.js
    note: (e, { id = 0 }) => e.sold(id),
    play(e, { id = 0, n = 0, pos = null, gain }) {
      const when = e.ctx.currentTime + 0.01, tired = Math.min(n, 4);
      e.dip(-7, 1.1, 1.4);
      e.shot(`sell.hatch.${n % 3}`, { pos, group: 'tone', ref: 1.5, wet: 0.4, when, gain: 0.75 * gain, rate: 1 - 0.012 * tired });
      e.shot(`sell.${id}`, { pos, group: 'tone', ref: 1.5, wet: [0.6, 0.42, 0.28, 0.16, 0.06][tired], when: when + 0.17, gain: 0.85 * gain * 0.94 ** tired, rate: 2 ** (-tired * 1.1 / 12), lp: [20000, 5200, 2900, 1700, 1000][tired] });
    },
  },
  /** { pos } A slip, a few coins in a cup, and a shutter that comes down. */
  paid: { duration: 2.1, hold: 20, marks: { slip: 0.02, coins: 0.47, shutter: 1.24, shut: 1.71 }, play: at('paid', 'tone', 1.4, 0.45) },
  /** { spots: [[x, z] × 4], calm } The whole scene: see forbidden.js. The caption comes by itself, at `say`. Everything else is silent from now on. */
  forbidden: { duration: FORBIDDEN.end, hold: 60, marks: FORBIDDEN, stops: true, note: (e, options) => e.scene.start(options), play: e => e.scene },
  /** { only: 'breath' | 'sit' | 'rise' } Somebody wakes up, sits up at `sit` and stands up at `rise`. Or one thing at a time, if the picture has
   *  a clock of its own. */
  fieldWake: {
    duration: ({ only }) => (only ? WAKE.seconds[only] : WAKE.rise + WAKE.seconds.rise), marks: { breath: WAKE.breath, out: WAKE.out, sit: WAKE.sit, rise: WAKE.rise },
    play(e, { only = null, gain }) {
      for (const part of only ? [only] : ['breath', 'sit', 'rise']) {
        const at = e.ctx.currentTime + 0.01 + (only ? 0 : part === 'breath' ? 0 : WAKE[part]);
        e.later(at - 0.3, () => e.shot(`wake.${part}`, { group: 'body', wet: 0, when: at, gain }), true);
      }
    },
  },
};

const CURRENT = 46; // metres a second: as fast as the lamps brighten one after another (game/things.js)
/** The hum that leaves. It keeps its place in the world while it goes, so it is heard to go somewhere; a line of lamps is a long thing,
 *  so it fades more slowly than one lamp would; and whatever runs away sounds lower than what stands still. */
function runAway(e, when, from, axis, way, gain) {
  const [source, tone, near, far, gate] = ['BufferSource', 'BiquadFilter', 'Gain', 'Gain', 'Gain'].map(type => e.make(type)), at = { x: from.x, y: 4, z: from.z }, pan = e.panner(at);
  const { send, dry } = e.groups.tone, place = axis === 'x' ? pan.positionX : pan.positionZ; // some older browsers cannot move it: there it only fades
  source.buffer = e.bank.get('charge.run');
  tone.type = 'lowpass';
  tone.Q.value = 0.5;
  source.connect(gate).connect(tone);
  tone.connect(near).connect(pan).connect(dry);
  tone.connect(far).connect(send);
  for (let t = 0; t <= 3.3; t += 0.15) {
    at[axis] = from[axis] + way * CURRENT * t;
    const heard = e.reach(at, 2.4), level = gain * Math.sqrt(heard.gain), plan = [[near.gain, level * 1.2], [far.gain, level * 0.8], [tone.frequency, heard.cut]];
    if (place) plan.push([place, at[axis]]);
    for (const [param, value] of plan) param[t ? 'linearRampToValueAtTime' : 'setValueAtTime'](value, when + t);
  }
  source.playbackRate.setValueAtTime(e.pitch, when);
  source.playbackRate.linearRampToValueAtTime(e.pitch * 343 / (343 + CURRENT), when + 0.4);
  const sound = { // a new run may begin while it is still on its way
    stop(fade = 0.02) {
      const now = e.ctx.currentTime;
      e.ringing.delete(sound);
      gate.gain.setTargetAtTime(0, now, fade / 4);
      source.stop(now + fade * 1.5);
    },
  };
  e.ringing.add(sound);
  source.onended = () => {
    e.ringing.delete(sound);
    e.release([source, gate, tone, near, far, pan]);
  };
  source.start(when);
}
