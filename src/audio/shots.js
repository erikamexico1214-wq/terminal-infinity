// Everything play() can do, one entry per sound.
//   duration  seconds until it is over for the ear (tails run on in the hall)
//   marks     moments inside it, in seconds from the call, for the picture to land on
//   hold      seconds for which the loudspeakers keep quiet, because this matters more
//   note      what the engine should remember, whether or not there is any sound
//   play      (engine, options) make the sound; only called when there is an AudioContext. options always has a gain.
import { bufferOf } from './bank.js';
import { cascade, SURGE } from './things.js';

/** A sound that is simply there, at options.pos. */
const at = (name, group, ref, wet) => (e, { pos, gain }) => e.shot(name, { pos, group, ref, wet, gain });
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
};
