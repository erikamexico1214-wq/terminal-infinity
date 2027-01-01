// The situations that audio-bench.mjs renders. Each is a function that runs inside test/audio.html and returns what
// bench.render() takes: { seconds, state, options, solo, frame(engine, state, t, i) }, with frame called sixty times a second.
// They are sent over as source text, so a function here may use its own arguments and nothing else.
import { LINES } from '../src/audio/lines.js';

const machineFront = { x: 0, y: 1.1, z: -1.2 };

/** One one-shot, a third of a second in, without the room tone. */
const once = (name, seconds, options = {}) => [({ name, seconds, options }) => ({
  seconds,
  solo: ['body', 'tone', 'set', 'voice'],
  frame(e, s, t, i) {
    if (i === 18) e.play(name, options);
  },
}), { name, seconds, options }];

const loop = (name, seconds) => [({ name, seconds }) => ({
  seconds,
  solo: ['tone', 'set'],
  frame(e, s, t, i) {
    if (i === 0) e.loop('a', name, { pos: { x: 1, y: 1.1, z: -2 } });
  },
}), { name, seconds }];

/** Four seconds of walking, four of running, four of creeping. */
const steps = (surface, space) => [({ surface, space }) => {
  let next = 0.3;
  return {
    seconds: 13,
    solo: ['body'],
    state: { space },
    frame(e, s, t, i) {
      if (i === 0) e.setReverb(space, true);
      if (t < next) return;
      const [speed, gap, crouch] = t < 5 ? [1.8, 0.54, false] : t < 9 ? [5, 0.345, false] : [0.9, 0.86, true];
      e.footstep({ surface, speed, crouch });
      next += gap;
    },
  };
}, { surface, space }];

/** Walking up to a crystal, turning the head on the way. */
const crystal = id => [({ id }) => ({
  seconds: 26,
  solo: ['tone'],
  frame(e, s, t) {
    const k = Math.min(1, t / 20), metres = 40 * (1 - k) + 1;
    s.crystal = { id, strength: k * k, dist: metres, pos: { x: 2, y: 1.4, z: -metres } };
    e.setListener({ x: 0, y: 1.62, z: 0 }, { x: Math.sin(t * 0.5) * 0.6, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
  },
}), { id }];

const announcement = id => [({ id }) => ({
  seconds: 13,
  solo: ['voice'],
  state: { machine: { pos: { x: 0, y: 1.2, z: -1.5 }, dist: 1.5, inserted: 1 } },
  frame(e, s, t, i) {
    if (i === 3) e.announce({ id });
  },
}), { id }];

/** A telephone at arm's length, and whoever is on the line. Hung up when it has been dead for a second. */
const call = ({ id, duration }) => [({ id, duration }) => ({
  seconds: duration + 5.5,
  solo: ['tone', 'voice'],
  frame(e, s, t, i) {
    if (i === 18) this.ends = 0.3 + e.call(id, { pos: { x: 0.2, y: 1.2, z: -1.1 } }).duration + 0.6;
    if (i > 18 && t >= this.ends && !this.hungUp) {
      this.hungUp = true;
      e.hangUp();
    }
  },
}), { id, duration }];

/** Every space for eight seconds, half of it away from the window and half right at it. */
const everySpace = [() => {
  const order = ['concourse', 'hub', 'carpeted', 'bridge', 'tunnel'];
  return {
    seconds: 40,
    solo: ['air'],
    frame(e, s, t) {
      s.space = order[Math.min(4, Math.floor(t / 8))];
      s.nearWindow = t % 8 > 4 ? 1 : 0.1;
    },
  };
}];

const everyoneStops = [() => ({
  seconds: 16,
  solo: ['air', 'set', 'tone'],
  state: { tubes: [{ pos: { x: 1, y: 5, z: 2.2 }, level: 1, failing: false }] },
  frame(e, s, t) {
    s.frozenCrowd = t > 5 && t < 10 ? 1 : 0;
  },
})];

/** A tube flickers for eight seconds, goes out, and is struck again; its neighbour is well. */
const failingTube = [() => {
  const bad = { pos: { x: 1, y: 5, z: -1.2 }, level: 1, failing: true }, good = { pos: { x: -3, y: 5, z: 2.2 }, level: 0.9, failing: false };
  return {
    seconds: 12,
    solo: ['set'],
    state: { tubes: [bad, good] },
    frame(e, s, t, i) {
      if (t > 1 && t < 9 && i % 3 === 0) bad.level = e.r() < 0.7 ? 1 : 0.08;
      if (t >= 9) bad.level = t > 9.8 ? 0 : 1;
      if (i === 588) e.play('tubeRestrike', { pos: bad.pos });
    },
  };
}];

/** Ten seconds until exhaustion, and the time it takes to get over it. */
const outOfBreath = [() => ({
  seconds: 30,
  solo: ['body'],
  frame(e, s, t) {
    s.stamina = t < 10 ? 1 - t / 10 : Math.min(1, (t - 10) / 14);
  },
})];

const suitcaseStops = [() => ({
  seconds: 6,
  solo: ['set'],
  frame(e, s, t, i) {
    if (i === 0) this.bag = e.loop('a', 'rollerbag', { pos: { x: 1, y: 0.2, z: -2 } });
    if (i === 150) this.bag.set({ rate: 0 });
    if (i === 240) this.bag.set({ rate: 1 });
  },
})];

/** All five crystals, one after another, so that the chord can be heard growing. */
const allFive = [({ pos }) => ({
  seconds: 62,
  solo: ['tone'],
  state: { machine: { pos, dist: 1.3, inserted: 0 } },
  frame(e, s, t, i) {
    if (i % 660 !== 30 || t > 50) return;
    const n = Math.floor(t / 11);
    e.play('insert', { id: [2, 0, 3, 1, 4][n], pos });
    s.stage = s.machine.inserted = n + 1;
  },
}), { pos: machineFront }];

/** A pure tone and a turning head: anything but the tone in the result is the panner stepping from angle to angle. */
const turningHead = [() => ({
  seconds: 6,
  solo: ['tone'],
  frame(e, s, t, i) {
    if (i === 0) {
      const tone = e.make('Oscillator'), level = e.make('Gain');
      tone.frequency.value = 440;
      level.gain.value = 0.2;
      tone.connect(level).connect(e.panner({ x: 3, y: 1.6, z: 0 })).connect(e.groups.tone.dry);
      tone.start();
    }
    e.setListener({ x: 0, y: 1.6, z: 0 }, { x: Math.sin(t * 3), y: 0, z: -Math.cos(t * 3) }, { x: 0, y: 1, z: 0 });
  },
})];

/** A minute of play: walk past a failing tube and somebody with a suitcase, run, creep, stand in front of a crystal, take it,
 *  meet a crowd that has stopped moving, come back to the Machine and give it up. */
const walkthrough = [() => {
  const me = { x: -30, z: 0 }, machine = { x: 62, y: 1.2, z: -2 }, frame60 = seconds => Math.round(seconds * 60);
  let nextStep = 0.5, nextOther = 1, lamp = 1, bag = null;
  return {
    seconds: 62,
    options: { seed: 41 },
    state: { machine: { pos: machine, dist: 90, inserted: 0 } },
    frame(e, s, t, i) {
      const running = t > 14 && t < 21, creeping = t > 23 && t < 25.5, standing = (t > 25.5 && t < 30) || t > 50, frozen = t > 33 && t < 39;
      // the player
      s.speed = standing ? 0 : running ? 5 : creeping ? 0.9 : 1.8;
      s.sprinting = running;
      s.crouching = creeping;
      s.stamina = t < 14 ? 1 : running ? Math.max(0.12, 1 - (t - 14) / 7) : Math.min(1, 0.12 + (t - 21) / 12);
      me.x += s.speed / 60;
      me.z = 3 * Math.sin(t * 0.2);
      if (i === frame60(40)) {
        me.x = 55; // the way back is long and nothing happens on it
        nextStep = t + 0.3;
      }
      e.setListener({ x: me.x, y: creeping ? 0.95 : 1.62, z: me.z }, { x: 1, y: 0, z: 0.4 * Math.sin(t * 0.7) }, { x: 0, y: 1, z: 0 });
      if (!standing && t >= nextStep) {
        e.footstep({ surface: 'terrazzo', speed: s.speed, crouch: creeping });
        nextStep = t + (running ? 0.345 : creeping ? 0.86 : 0.54);
      }
      // somebody else, who stops when everybody stops
      const other = { x: me.x + 6 * Math.cos(t * 0.3), y: 0, z: -4 };
      if (!frozen && t >= nextOther) {
        e.npcStep(other, 'terrazzo', 1);
        nextOther += 0.57;
      }
      bag ??= e.loop('bag', 'rollerbag', { pos: other });
      bag.set({ pos: other, rate: frozen ? 0 : 1 });
      s.frozenCrowd = frozen ? 1 : 0;
      // the building
      const cell = Math.round(me.x / 6) * 6, failing = cell === -6;
      if (i % 4 === 0) lamp = e.r() < 0.75 ? 1 : 0.1;
      s.tubes = [
        { pos: { x: cell, y: 5, z: 2.2 }, level: 1, failing: false },
        { pos: { x: cell, y: 5, z: -2.2 }, level: failing ? lamp : 1, failing },
        { pos: { x: cell + 6, y: 5, z: 2.2 }, level: 1, failing: false },
      ];
      s.nearWindow = 0.5 + 0.5 * Math.sin(t * 0.2);
      s.space = me.x > 48 ? 'hub' : 'concourse';
      if (i === frame60(45)) e.play('flap', { count: 40, pos: { x: 58, y: 3, z: -7 } });
      // the story
      const metres = t > 16 && t < 28.5 ? Math.max(1.2, (28 - t) * 3 + 1.2) : 0;
      s.crystal = metres ? { id: 1, pos: { x: me.x + metres, y: 1, z: -2 }, dist: metres, strength: Math.max(0, 1 - metres / 36) ** 1.5 } : null;
      if (i === 0) e.loop('m', 'machine', { pos: machine });
      s.machine.dist = Math.hypot(machine.x - me.x, 2);
      if (i === frame60(28.5)) {
        e.play('pickup', { id: 1 });
        s.stage = 1;
      }
      if (i === frame60(51)) {
        e.play('insert', { id: 1, pos: machine });
        s.machine.inserted = 1;
      }
    },
  };
}];

/** The ending: the surge, the glass, the portal, through it, and home. */
const ending = [() => {
  const pos = { x: 0, y: 1.2, z: -2 }, events = {
    2: e => e.play('surge'),
    8.8: e => e.play('glassBurst', { pos }),
    10.5: e => e.play('portalOpen', { pos }),
    13.67: e => e.loop('p', 'portal', { pos }),
    23: e => {
      e.play('portalEnter');
      e.loop('p', 'portal').stop(1.2);
    },
    27: (e, s) => {
      s.space = 'home';
      e.play('homeArrive');
      e.loop('h', 'home');
    },
  }, byFrame = new Map(Object.entries(events).map(([t, fn]) => [Math.round(t * 60), fn]));
  return {
    seconds: 38,
    state: { space: 'hub', stage: 5, machine: { pos, dist: 2, inserted: 5 }, tubes: [{ pos: { x: 1, y: 5, z: 2.2 }, level: 1, failing: false }] },
    frame(e, s, t, i) {
      if (i === 0) {
        e.setReverb('hub', true);
        e.loop('m', 'machine', { pos });
      }
      byFrame.get(i)?.(e, s);
    },
  };
}];

/** Everything that is in one's hands goes into the hatch, and what comes after it: paid, the hum stops, the four words, the field, and a walk
 *  to the tree. from: seconds of it to leave out. */
const sold = ({ from = 0, seconds = 78, calm = false } = {}) => [({ from, seconds, calm }) => {
  const exchange = { x: -2, y: 1.2, z: -1.3 }, me = { x: 0, z: 0 }, tree = { x: -5.5, z: -46 }, at = { paid: 5.55, hush: 12.2, wake: 26.8, walk: 37 };
  let next = at.walk, sitting = 1.6;
  return {
    seconds,
    state: { space: 'hub', stage: 5, carried: 5, sold: 0, machine: { pos: { x: 6, y: 1.1, z: 2 }, dist: 6, inserted: 0 }, tubes: [{ pos: { x: 1, y: 5, z: 2.2 }, level: 1, failing: false }] },
    frame(e, s, t, i) {
      const T = t + from, is = seconds => i === Math.round((seconds - from) * 60);
      if (i === 0) {
        e.setReverb('hub', true);
        e.prepareForbidden();
        e.pa.wait = 1e9;
        if (T < at.hush) e.loop('m', 'machine', { pos: s.machine.pos });
      }
      for (let n = 0; n < 5; n++) if (is(1 + n * 0.95)) {
        e.play('sell', { id: [1, 3, 0, 4, 2][n], n, of: 5, pos: exchange });
        s.sold = n + 1;
        s.carried = 4 - n;
      }
      if (is(at.paid)) e.play('paid', { pos: exchange });
      if (is(at.hush)) e.play('forbidden', { from: 'dark', calm });
      if (T >= at.wake) {
        s.space = 'field';
        s.time = T + 40;
        this.air ??= e.loop('field', 'field', { gain: 0 });
        if (is(at.wake + 0.35)) e.play('fieldWake');
        sitting = T < at.wake + 5.6 ? 0.25 : T < at.wake + 9 ? 0.8 : 1.62;
        const far = Math.hypot(tree.x - me.x, tree.z - me.z);
        if (T > at.walk && far > 3) {
          me.x += (tree.x - me.x) / far * 1.8 / 60;
          me.z += (tree.z - me.z) / far * 1.8 / 60;
          if (T >= next) {
            e.footstep({ surface: 'grass', speed: 1.8 });
            next += 0.54;
          }
        }
        this.air.set({ gain: Math.min(1, (T - at.wake - 0.3) / 4.2), tree: Math.max(0, Math.min(1, 1 - (far - 3) / 24)) });
      }
      e.setListener({ x: me.x, y: sitting, z: me.z }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
    },
  };
}, { from, seconds, calm }];

/** At the wheel. plan: [until (s), gas -1..1, hand brake?, surface?, space?]. outside: one stands three metres from the kerb instead. story: getting in
 *  comes before it, getting out after it. The car is the one of game/car.js, as far as the ear is concerned. */
const drive = ({ plan, solo = null, outside = false, story = false, tune = false, options = {} }) => [({ plan, solo, outside, story, tune, options }) => {
  const TOP = [4.2, 8, 13.5], FROM = [0, 3.4, 7], go = story ? 3.2 : 0, leave = go + plan.at(-1)[0], home = { x: 0, y: 0, z: 0 };
  let v = 0, gear = 0, shift = 0, rpm = story ? 0 : 850, load = 0, slip = 0, hand = false;
  return {
    seconds: leave + (story ? 6 : 0.5),
    solo,
    options,
    frame(e, s, t, i) {
      const now = plan.find(([until]) => t - go < until) ?? plan.at(-1), [, gas, brake = false, surface = 'terrazzo', space = 'concourse'] = now, is = at => i === Math.round(at * 60), dt = 1 / 60;
      const seated = story ? Math.max(0, Math.min(1, t < leave ? t / 1.5 : 1 - (t - leave) / 0.8)) : outside ? 0 : 1, driving = t >= go && t < leave, pos = { x: home.x, y: 0.6, z: home.z };
      if (i === 0) e.setReverb(space, true);
      s.space = space;
      if (story) {
        if (is(0.1)) e.play('carDoor', { open: true, pos });
        if (is(1.5)) e.play('carDoor', { open: false, pos });
        if (is(1.9)) this.start = t, e.play('carStart', { pos });
        if (is(leave)) e.play('carStop', { pos }), e.play('carDoor', { open: true, pos });
        if (is(leave + 1)) e.play('carDoor', { open: false, pos });
      }
      if (driving) {
        if (brake !== hand) e.play('carHandbrake', { on: (hand = brake), pos });
        v = Math.max(0, v + (gas > 0 ? gas * 3.4 * Math.max(0, 1 - v / 12.6) : gas * 7) * dt - (brake ? 4 * dt : 0) - 0.25 * dt);
        if (gear < 2 && v > TOP[gear] * 0.93) gear++, shift = 0.22;
        else if (gear > 0 && v < FROM[gear]) gear--, shift = 0.15;
        shift -= dt;
        const turns = 850 + v / TOP[gear] * 4000, rev = shift > 0 ? turns * 0.9 : Math.max(turns, v < 1.2 && gas > 0.1 ? 1500 : 0);
        rpm += (rev - rpm) * (1 - Math.exp(-9 * dt));
        load += ((shift > 0 ? 0 : Math.max(0, gas)) - load) * (1 - Math.exp(-8 * dt));
        slip += ((brake && v > 1 ? 0.6 : 0) - slip) * (1 - Math.exp(-9 * dt));
        home.x += v * dt;
      } else rpm += ((story && t > 2.1 && t < go ? 1500 : 0) - rpm) * (1 - Math.exp(-7 * dt));
      if (outside) home.x = -20 + 40 * t / leave;
      e.setListener(outside ? { x: 0, y: 1.62, z: 3 } : { x: home.x, y: 1.1, z: home.z - 0.3 * seated + 1.3 * (1 - seated) }, { x: 1, y: 0, z: 0.3 * Math.sin(t) }, { x: 0, y: 1, z: 0 });
      s.driving = seated > 0.5;
      const on = !story || (t > 1.9 && t < leave + 1.1);
      if (on) e.loop('car', 'car', { pos }).set({ rpm, load, speed: v, slip, surface, inside: seated, gain: 1 });
      if (!on && e.loops.has('car')) e.loop('car', 'car').stop(0.4);
      if (tune) s.crystal = { id: tune.id, pos: { x: tune.at, y: 1, z: 3 }, strength: Math.max(0, 1 - Math.abs(tune.at - home.x) / 46) ** 1.7 };
      if (tune && driving) e.loop('radio', 'radio', { pos }).set({ inside: seated, gain: 1, crystal: s.crystal });
      if (!driving && e.loops.has('radio')) e.loop('radio', 'radio').stop(0.3);
    },
  };
}, { plan, solo, outside, story, tune, options }];
/** The radio by itself, from nowhere near a crystal to right beside it, and away again. */
const radio = (id, solo = ['car']) => [({ id, solo }) => ({
  seconds: 44,
  solo,
  frame(e, s, t) {
    const strength = id === null ? 0 : Math.max(0, Math.min(1, (t - 12) / 12)) * Math.max(0, Math.min(1, (44 - t) / 6));
    e.loop('radio', 'radio', { inside: 1 }).set({ crystal: id === null ? null : { id, strength } });
  },
}), { id, solo }];
const LAP = [[1.5, 0], [6, 0.75], [9, 0.3], [11, 1], [15, 1], [17, 0], [19, -0.6], [21, 0], [23, 0.9], [25, 0.2, true], [27, 0]];

const five = [0, 1, 2, 3, 4], arm = { x: 0.2, y: 1.2, z: -1.1 }, onTheLine = LINES.filter(l => l.tags.includes('call'));
const all = (names, fn) => Object.fromEntries(names.map(name => fn(name)));
/** name → [function, its argument] */
const SITUATIONS = {
  ...all(five, id => [`pickup.${id}`, once('pickup', 6, { id })]),
  ...all(five, id => [`insert.${id}`, once('insert', 11, { id, pos: machineFront })]),
  insertDeny: once('insertDeny', 2.5, { pos: machineFront }),
  paChime: once('paChime', 6),
  flap: once('flap', 5, { count: 60, pos: { x: 2, y: 3, z: -5 } }),
  flapFew: once('flap', 4, { count: 3, pos: { x: 1, y: 2.4, z: -3 } }),
  tubeTick: once('tubeTick', 1.5, { pos: { x: 1, y: 5, z: -1 } }),
  tubeRestrike: once('tubeRestrike', 2.5, { pos: { x: 1, y: 5, z: -1 } }),
  uiHover: once('uiHover', 0.8),
  uiClick: once('uiClick', 0.9),
  ticketUp: once('ticket', 1.4, { up: true }),
  ticketDown: once('ticket', 1.4, { up: false }),
  surge: once('surge', 14, { voice: false }),
  glassCrack: once('glassCrack', 3, { pos: { x: 0, y: 1.2, z: -2.5 } }),
  glassBurst: once('glassBurst', 5, { pos: { x: 0, y: 1.2, z: -2.5 } }),
  portalOpen: once('portalOpen', 8, { pos: { x: 0, y: 1.4, z: -3 } }),
  portalEnter: once('portalEnter', 7),
  homeArrive: once('homeArrive', 12),
  phoneRing: once('phoneRing', 5, { pos: { x: 3, y: 1.1, z: -2 } }),
  doorLatch: once('doorLatch', 2.5, { pos: { x: 0, y: 1, z: -1.4 } }),
  gasp: once('gasp', 1.6),
  ...all([['mapUp', 'map', { up: true }], ['mapDown', 'map', { up: false }], ['paperUp', 'paper', { up: true }], ['paperDown', 'paper', { up: false }], ['pen', 'pen'],
    ['buzz', 'buzz'], ['typing', 'typing'], ['touch', 'touch'], ['touchSoft', 'touch', { soft: true }]], ([name, shot, options]) => [name, once(shot, 2, options)]),
  ...all([['handsetUp', 'handset', 2, { up: true }], ['handsetDown', 'handset', 2.6, { up: false }], ['key', 'key', 1.6], ['scanOk', 'scan', 2, { ok: true }], ['scanNo', 'scan', 2, { ok: false }],
    ['paid', 'paid', 5], ...five.map(n => [`sell.${n}`, 'sell', 4, { id: n, n, of: 5 }]), ['printer', 'printer', 4.5], ['till', 'till', 3], ['drink', 'drink', 4.5], ['knock', 'knock', 9, { back: 4 }], ['charge', 'charge', 6, { toward: { x: 100, z: 0 } }]],
  ([name, shot, seconds, options]) => [name, once(shot, seconds, { pos: arm, ...options })]),
  flyover: once('flyover', 9),
  ...all(five, id => [`headphones.${id}`, once('headphones', 10.5, { id })]),
  ...all([0, 1, 2], nothing => [`headphones.nothing.${nothing}`, once('headphones', 10.5, { nothing })]),
  ...all(['machine', 'piano'], name => [`loop.${name}`, loop(name, 40)]),
  ...all(['carousel', 'xray', 'travelator', 'rollerbag', 'portal', 'boardIdle'], name => [`loop.${name}`, loop(name, 20)]),
  'loop.home': [() => ({
    seconds: 40,
    state: { space: 'home' },
    frame(e, s, t, i) {
      if (i > 0) return;
      e.setReverb('home', true);
      e.loop('a', 'home');
    },
  })],
  fieldWake: [() => ({
    seconds: 12,
    state: { space: 'field' },
    frame(e, s, t, i) {
      if (i === 18) e.play('fieldWake');
    },
  })],
  'loop.field': [() => ({
    seconds: 75,
    state: { space: 'field' },
    frame(e, s, t, i) {
      s.time = t;
      if (i === 0) e.loop('a', 'field', { tree: 0 });
    },
  })],
  'loop.field.tree': [() => ({
    seconds: 24,
    state: { space: 'field' },
    frame(e, s, t, i) {
      s.time = t;
      if (i === 0) e.loop('a', 'field', { tree: 1 });
      e.setListener({ x: -3, y: 1.62, z: -43 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
    },
  })],
  'loop.rollerbag.stops': suitcaseStops,
  'steps.terrazzo': steps('terrazzo', 'concourse'),
  'steps.carpet': steps('carpet', 'carpeted'),
  'steps.metal': steps('metal', 'tunnel'),
  'steps.rubber': steps('rubber', 'tunnel'),
  'steps.wood': steps('wood', 'home'),
  'steps.grass': steps('grass', 'field'),
  ...all(five, id => [`crystal.${id}`, crystal(id)]),
  'bed.spaces': everySpace,
  'bed.frozen': everyoneStops,
  'bed.failing': failingTube,
  breath: outOfBreath,
  ...all(LINES.filter(l => !onTheLine.includes(l) && l.voice !== 'her'), ({ id }) => [`pa.${id}`, announcement(id)]),
  ...all(onTheLine, line => [`phone.${line.id}`, call(line)]),
  'insert.all': allFive,
  'pan.turning': turningHead,
  ...all([['carDoor', 2, { open: true }], ['carDoorShut', 2, { open: false }, 'carDoor'], ['carStart', 3.5], ['carStop', 4.5], ['carHorn', 3, { seconds: 1.1 }], ['carBump', 2, { strength: 0.9 }],
    ['carBumpSoft', 2, { strength: 0.15 }, 'carBump'], ['carHandbrake', 1.5, { on: true }], ['carHandbrakeOff', 1.5, { on: false }, 'carHandbrake']],
  ([name, seconds, options, shot = name]) => [name, [({ shot, seconds, options }) => ({ seconds, solo: ['car'], frame(e, s, t, i) { if (i === 18) e.play(shot, { pos: { x: 1, y: 0.8, z: -1.6 }, ...options }); } }), { shot, seconds, options }]]),
  'car.idle': drive({ plan: [[8, 0]], solo: ['car'] }),
  'car.lap': drive({ plan: LAP, solo: ['car'] }),
  'car.cruise': drive({ plan: [[6, 0.9], [20, 0.42]], solo: ['car'] }),
  'car.flat': drive({ plan: [[20, 1]], solo: ['car'] }),
  'car.floors': drive({ plan: [[5, 0.8], [8, 0.35, false, 'terrazzo'], [11, 0.35, false, 'carpet', 'carpeted'], [14, 0.35, false, 'rubber', 'bridge'], [17, 0.35, false, 'metal', 'tunnel'], [18, 0.35, true], [20, 0]], solo: ['car'] }),
  'car.passes': drive({ plan: [[9, 0.4]], solo: ['car'], outside: true }),
  'radio.alone': radio(null),
  ...all(five, id => [`radio.${id}`, radio(id)]),
  'scene.drive': drive({ plan: [...LAP, [40, 0.5], [41, -0.5], [42, 0]], story: true, tune: { id: 2, at: 190 } }),
  scene: walkthrough,
  'scene.surge': ending,
  'scene.sold': sold(),
  'scene.forbidden': sold({ from: 11, seconds: 17 }),
  'scene.forbidden.calm': sold({ from: 11, seconds: 17, calm: true }),
};
/** name → source text for bench.pcm(). */
const source = ([name, [make, argument = {}]]) => [name, `(${make})(${JSON.stringify(argument)})`];
export const SCENES = Object.fromEntries(Object.entries(SITUATIONS).map(source));
