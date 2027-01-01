// The soundscape. Everything the player hears goes through this one object; the game only tells it what is true (where the
// listener is, how tired, how close to a crystal) and what has just happened. All sound is synthesised at run time from the
// recipes in this folder, except the announcer's voice.
//
//   group ─ dry ───────────────────────────────────┐
//         └ send ─ room (a convolver per space) ─ glass ─ mix ─ hood ─ gate ─ loudness ─ limiter ─ soft clip ─ volume ─ out
//
// Groups: air (the room tone), set (things standing about, other people), body (the player), tone (the crystals, the
// Machine, whatever carries the story), voice (the loudspeakers), car (the one that can be driven, and what is in it). The glass is its windows:
// who sits behind them has the whole building outside, except for their own body and the car. Interface sounds join after the hood, and what is held against
// the ear (telephone.js) right before it.
// Without an AudioContext every call still works: nothing is heard, but announcements keep producing captions.
import { Bank, atRate } from './bank.js';
import { SPACES } from './spaces.js';
import { SURFACES } from './steps.js';
import { SURGE } from './things.js';
import { Knob, Spot } from './mixer.js';
import { Loop, LOOPS } from './loops.js';
import { CrystalPlayer } from './players.js';
import { ONE_SHOTS } from './shots.js';
import { Announcer } from './pa.js';
import { Headphones, Telephone } from './telephone.js';
import { Scene } from './forbidden.js';
import { SR, TAU, clamp, dBOf, gainOf, lerp, smooth } from './dsp.js';
import { rng } from '../core/rng.js';

export { SURGE, ONE_SHOTS, LOOPS };
export { LINES } from './lines.js';
export { BREATH, HEART } from './crystals.js';
export { DARK, FORBIDDEN, lampAt } from './forbidden.js';
export { GEARS, IDLE, START, startRpm } from './car.js';

const OFF = -90;
/** Room tone per space, dB per layer. Rain on glass is what it is right at the window; nearWindow scales it. */
const BED = {
  concourse: { 'hvac.air': 0, 'hvac.duct': 0, 'hum.field': 0, 'rain.glass': 0, 'rain.roof': OFF, wind: OFF },
  hub: { 'hvac.air': -2, 'hvac.duct': 3, 'hum.field': -3, 'rain.glass': -7, 'rain.roof': OFF, wind: -14 },
  carpeted: { 'hvac.air': -2, 'hvac.duct': -3, 'hum.field': -5, 'rain.glass': -5, 'rain.roof': OFF, wind: OFF },
  bridge: { 'hvac.air': -9, 'hvac.duct': -4, 'hum.field': -5, 'rain.glass': 1, 'rain.roof': -11, wind: -7 },
  tunnel: { 'hvac.air': -18, 'hvac.duct': -9, 'hum.field': -14, 'rain.glass': OFF, 'rain.roof': 0, wind: 0 },
  home: { 'hvac.air': OFF, 'hvac.duct': OFF, 'hum.field': OFF, 'rain.glass': OFF, 'rain.roof': OFF, wind: OFF },
  field: { 'hvac.air': OFF, 'hvac.duct': OFF, 'hum.field': OFF, 'rain.glass': OFF, 'rain.roof': OFF, wind: OFF },
};
const LAYERS = Object.keys(BED.concourse);
const FAR_AWAY = ['far.door', 'far.trolley', 'far.lift', 'far.tonk', 'far.chair', 'far.jet', 'far.moan'];
const TUBES = 4; // fixtures with a voice of their own; all the others are the hum field
const RESOLVED = 0.9375; // 15/16: what turns the hum from the G it always was into the F sharp it should have been
const BUSY = 90; // one-shots at once; more than this is a bug or a stampede, and nobody would hear the difference
const WAITING = 8; // the same while the clock stands still: whatever is started then will all sound at the moment it goes on
const PIER = 96, HALF_PIER = 48; // piers repeat every 96 m in z
const YOURS = /^(ui|ticket|map|paper|pen|touch|forbidden|field)/; // one-shots that are still heard when there is no terminal any more

export class AudioEngine {
  /** getAsset(path relative to assets/) → Promise<ArrayBuffer>.
   *  autoStage: announce a new number of crystals by itself, unless announce({ stage }) has already been called for it.
   *  hrtf: place crystals and the Machine with head-related filters (headphones); otherwise by panning.
   *  context: an OfflineAudioContext, only for tests. */
  constructor({ getAsset, autoStage = true, hrtf = true, seed = 314, context = null } = {}) {
    this.getAsset = getAsset;
    this.autoStage = autoStage;
    this.hrtf = hrtf;
    this.context = context;
    this.ctx = null;
    this.r = rng(seed);
    this.bank = new Bank();
    this.volumes = { master: 0.9, ambience: 1, voice: 1 };
    this.space = 'concourse';
    this.machineAt = null;
    this.time = 0; // the clock of the picture, for what is seen and heard to move: see field.js
    this.cabin = 0; // how much one sits in the car, 0..1
    this.ear = { x: 0, y: 1.62, z: 0 };
    this.ahead = { x: 0, y: 0, z: -1 };
    this.above = { x: 0, y: 1, z: 0 };
    this.heard = { gain: 0, cut: 0 }; // reach() answers in here
    this.loops = new Map();
    this.handlers = new Map();
    this.jobs = []; // { at, fn, story }
    this.live = 0; // audio nodes in existence
    this.shots = 0; // one-shots sounding
    this.ringing = new Set(); // those of them that can be stopped: { stop(fade) }
    this.turn = 0; // frames, for spreading out the baking
    this.want = ''; // the space we may be about to enter
    this.doorway = 0; // and for how long
    this.resting = false; // suspend() was called
    this.hidden = false; // the tab is in the background
    this.deaf = 0; // seconds for which the clock has stood still although nobody asked for it
    this.disposed = false;
    this.onVisibility = () => this.#visibility();
    this.onGesture = () => {
      if (this.ctx?.state !== 'running') this.#wake();
    };
    this.pa = new Announcer(this);
    this.phone = new Telephone(this);
    this.headphones = new Headphones(this);
    this.scene = new Scene(this);
    this.#forget();
  }

  /** Everything the engine remembers about the run. */
  #forget() {
    this.given = new Set(); // crystals inside the Machine
    this.takenId = -1; // the crystal in your hands is silent
    this.nextId = -1; // the nearest one still out there
    this.wanted = []; // and what has to be baked before it can be heard
    this.carrying = false;
    this.gone = false; // there is no terminal any more: see hush()
    this.surged = false; // the building has let go of its breath
    this.resolved = false;
    this.stage = 0;
    this.inserted = 0;
    this.tired = 0;
    this.breathAt = 0;
    this.froze = 0;
    this.stoppedAt = -99;
    this.driving = false;
    this.cranking = 0; // until then only the starter turns the engine
    this.farIn = 11;
    this.lastFar = '';
    this.lastTake = new Map();
    this.foot = 1;
  }
  /** A new run: whatever is still ringing from the last one fades out, and everything is forgotten. Called by itself when
   *  state.stage or state.machine.inserted goes down. Loops started by the game are left alone, except for
   *  the field, the car and its radio: those end, and have to be asked for again. */
  reset() {
    const { gone } = this;
    this.#forget();
    this.scene.at = -1;
    this.pa.reset();
    this.phone.reset();
    this.headphones.stop(0.2);
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.jobs = this.jobs.filter(j => !j.story);
    for (const sound of this.ringing) sound.stop(0.25);
    for (const l of this.loops.values()) if (l.spec.run) l.stop(0.3);
    this.openGate();
    if (gone && !SPACES[this.space].open) this.setReverb(this.space, true);
    if (gone) this.bank.drop(/^(dark|field|wake|sell\.\d)/);
    for (const name of ['air', 'set']) for (const bus of [this.groups[name].bus, this.groups[name].sendBus]) {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(this.volumes.ambience, now, 0.3);
    }
    this.#retune(1);
  }

  // --- life cycle ----------------------------------------------------------------------------------------------------
  /** Compute the sounds ahead of time, a slice at a time, for a loading screen: 1 to 2 s of work. Needs no click and no
   *  AudioContext, and may be skipped. progress(0..1). */
  async prepare(progress = () => {}, slice = 10) {
    while (!this.disposed && this.bank.step(slice)) {
      progress(this.bank.progress);
      await new Promise(ok => setTimeout(ok, 0));
    }
    progress(1);
  }

  /** Call inside a click or key press. Resolves to whether sound is running; never throws. May be called again at any time. */
  async unlock() {
    if (this.disposed) return false;
    this.resting = false;
    if (!this.ctx) {
      try {
        if (globalThis.navigator?.audioSession) navigator.audioSession.type = 'playback'; // Safari: the ring switch must not mute a game
      } catch {} // eslint-disable-line no-empty
      try {
        this.ctx = this.context ?? open();
        this.#build();
      } catch (e) {
        console.warn('no sound:', e?.message ?? e);
        this.ctx = null;
        return false;
      }
      if (!this.context) {
        // A telephone call, another application or the operating system may stop the clock behind our back, and some browsers
        // only start it again from inside a click: so every click and key is an occasion.
        globalThis.document?.addEventListener('visibilitychange', this.onVisibility);
        for (const type of GESTURES) globalThis.document?.addEventListener(type, this.onGesture, { capture: true, passive: true });
      }
    }
    return this.#wake();
  }
  /** Fade out and stop the clock: pause menu. Hidden tabs are taken care of here. resume() continues exactly where it was. */
  async suspend() {
    this.resting = true;
    return this.#sleep();
  }
  async resume() {
    this.resting = false;
    return this.#wake();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.pa.current = this.phone.current = this.headphones.worn = null;
    for (const l of this.loops.values()) l.ended = true;
    this.scene.at = -1;
    this.loops.clear();
    this.handlers.clear();
    this.bank.dispose();
    globalThis.document?.removeEventListener('visibilitychange', this.onVisibility);
    for (const type of GESTURES) globalThis.document?.removeEventListener(type, this.onGesture, { capture: true });
    this.ringing.clear();
    if (this.ctx && !this.context) this.ctx.close().catch(() => {});
    this.ctx = null;
  }
  #visibility() {
    this.hidden = document.hidden;
    if (this.hidden) this.#sleep();
    else this.#wake();
  }
  async #wake() {
    if (!this.ctx || this.resting || this.hidden) return false;
    // Outside a gesture the promise of resume() may never settle.
    if (!this.context && this.ctx.state !== 'running') await Promise.race([this.ctx.resume().catch(() => {}), pause(1500)]);
    if (!this.ctx) return false;
    if (this.resting || this.hidden) { // somebody has changed their mind in the meantime
      await this.#sleep();
      return false;
    }
    this.fader.jump(this.volumes.master, this.ctx.currentTime, 0.25);
    return !!this.context || this.ctx.state === 'running';
  }
  async #sleep() {
    if (!this.ctx || this.context || this.ctx.state !== 'running') return;
    this.fader.jump(0, this.ctx.currentTime, 0.09);
    await pause(130);
    if (this.ctx && (this.resting || this.hidden)) await this.ctx.suspend().catch(() => {});
  }

  // --- the desk ----------------------------------------------------------------------------------------------------------
  #build() {
    const { ctx } = this;
    const gain = v => {
      const n = this.make('Gain');
      n.gain.value = v;
      return n;
    };
    const filter = (type, hz, q = 0.5) => {
      const n = this.make('BiquadFilter');
      n.type = type;
      n.frequency.value = hz;
      n.Q.value = q;
      return n;
    };
    this.rooms = [];
    this.layers = new Map();
    this.cry = null;

    // Master chain, from the end. The compressor is a limiter for the few things that are meant to be too loud. It adds
    // make-up gain of its own, fixed by its threshold and ratio, which `trim` takes off again.
    const out = gain(0), clip = this.make('WaveShaper'), limiter = this.make('DynamicsCompressor'), threshold = -4, ratio = 20;
    this.fader = new Knob(out.gain, 0);
    clip.curve = softClip();
    limiter.threshold.value = threshold;
    limiter.knee.value = 0;
    limiter.ratio.value = ratio;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.16;
    const trim = gain(gainOf(0.6 * (threshold - threshold / ratio)) / 2); // ÷2: the clipper's curve spans ±2
    limiter.connect(trim).connect(clip).connect(out).connect(ctx.destination);

    // Ears lose the bottom, and a little of the top, as things get quieter. Turning the volume down tilts the mix back.
    this.low = filter('lowshelf', 150);
    this.high = filter('highshelf', 7500);
    this.low.connect(this.high).connect(limiter);
    this.ui = gain(1);
    this.ui.connect(this.low);

    // The hood comes down when the game is paused.
    this.mix = gain(1);
    this.mixLevel = new Knob(this.mix.gain, 1);
    const hood = filter('lowpass', 20000);
    this.hoodCut = new Knob(hood.frequency, 20000);
    this.gate = gain(1); // shut once in the whole game, in the middle of a breath: see forbidden.js
    this.mix.connect(hood).connect(this.gate).connect(this.low);
    this.atEar = gain(1);
    this.atEarLevel = new Knob(this.atEar.gain, 1);
    this.atEar.connect(hood);
    this.roomIn = gain(1);
    this.roomIn.channelCount = 1;
    this.roomIn.channelCountMode = 'explicit';

    this.groups = {};
    // Behind glass there is less of everything, and hardly any of it is treble. Without a car the building does not pass through any of this.
    this.hall = gain(1);
    const open = gain(1), glass = filter('lowpass', 950), pane = gain(0);
    this.hall.connect(open).connect(this.mix);
    this.hall.connect(glass).connect(pane).connect(this.mix);
    this.openAir = new Knob(open.gain, 1);
    this.pane = new Knob(pane.gain, 0);
    for (const name of ['air', 'set', 'body', 'tone', 'voice', 'car']) {
      const dry = gain(1), send = gain(1), bus = gain(1), sendBus = gain(1);
      dry.connect(bus).connect(name === 'body' || name === 'car' ? this.mix : this.hall);
      send.connect(sendBus).connect(this.roomIn);
      this.groups[name] = { dry, send, bus, sendBus, duck: new Knob(dry.gain, 1) };
    }

    // The room tone has a filter of its own, so that the air can be taken out of the room.
    this.air = filter('lowpass', 20000);
    this.airCut = new Knob(this.air.frequency, 20000);
    this.air.connect(this.groups.air.dry);

    // Your own feet, answered by the two long walls and by the ceiling: three mirror images, placed in the world. Walk up to
    // the window and its echo closes in on you.
    const { body } = this.groups, wet = gain(0.5);
    this.feet = gain(1.3);
    this.feet.connect(body.dry);
    this.feet.connect(wet).connect(body.send);
    this.feetWet = new Knob(wet.gain, 0.5);
    this.walls = [-1, 1, 0].map(side => {
      const delay = this.make('Delay'), tone = filter('lowpass', side ? 4200 : 2600), level = gain(0), pan = this.panner(this.ear);
      this.feet.connect(delay).connect(tone).connect(level).connect(pan).connect(body.dry);
      return { side, pan, at: { x: 0, y: 0, z: 0 }, level: new Knob(level.gain, 0), late: new Knob(delay.delayTime, 0.05) };
    });

    this.tubes = Array.from({ length: TUBES }, () => ({ spot: null, source: null, pos: null, level: 0, seen: false, idle: 0, ticked: -9 }));
    this.setVolumes(this.volumes);
    this.setReverb(this.space, true);
    this.setListener(this.ear, this.ahead, this.above);
  }

  // --- tools, also used by the players, the loops and the loudspeakers ----------------------------------------------------
  make(type) {
    this.live++;
    return this.ctx[`create${type}`]();
  }
  release(nodes) {
    for (const n of nodes) {
      n.onended = null;
      n.disconnect();
      this.live--;
    }
    nodes.length = 0;
  }
  /** Do something at a time on the audio clock, give or take a frame. story: forgotten when a new run begins. */
  later(at, fn, story = false) {
    this.jobs.push({ at, fn, story });
  }
  /** A room, from its impulse response. */
  convolver(name) {
    const c = this.make('Convolver');
    c.normalize = false;
    c.buffer = atRate(this.bank.get(name), this.ctx.sampleRate);
    return c;
  }
  panner(pos, hrtf = false) {
    const p = this.make('Panner');
    p.panningModel = hrtf && this.hrtf ? 'HRTF' : 'equalpower';
    p.distanceModel = 'inverse';
    p.rolloffFactor = 0; // distance is reach()'s business
    this.place(p, pos);
    return p;
  }
  place(p, { x, y, z }) {
    if (!p.positionX) return p.setPosition(x, y, z); // older Firefox and Safari
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
  }
  distance(p) {
    return Math.hypot(p.x - this.ear.x, p.y - this.ear.y, p.z - this.ear.z);
  }
  /** Direct level (1 at `ref` metres), and how much treble is left after the air and the back of your head. The answer is
   *  always the same object. */
  reach(pos, ref) {
    const { ear, ahead, heard } = this, dx = pos.x - ear.x, dy = pos.y - ear.y, dz = pos.z - ear.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const behind = d > 0.2 ? (1 - (dx * ahead.x + dy * ahead.y + dz * ahead.z) / d) / 2 : 0;
    heard.gain = Math.min(1.25, ref / Math.max(d, 0.35)) * (1 - 0.16 * behind);
    heard.cut = clamp(19000 * Math.exp(-d / 34) * (1 - 0.5 * behind * behind), 420, 19000);
    return heard;
  }
  /** How everything that hums is tuned: 1, or RESOLVED after the surge. */
  get pitch() {
    return this.resolved ? RESOLVED : 1;
  }
  #retune(pitch) {
    const now = this.ctx.currentTime;
    this.layers.get('hum.field')?.source?.playbackRate.setTargetAtTime(pitch, now, 0.002);
    for (const t of this.tubes) t.source?.playbackRate.setTargetAtTime(pitch, now, 0.002);
  }
  playing(name) {
    for (const l of this.loops.values()) if (l.name === name && l.spot) return true;
    return false;
  }

  /** Play a baked sound into a node. Returns the source, or null if it would not have been heard. */
  fire(name, into, { when = 0, gain = 1, rate = 1, lp = 0, buffer = null } = {}) {
    const most = this.context || this.ctx.state === 'running' ? BUSY : WAITING;
    if (gain < 0.0008 || this.shots >= most) return null;
    this.shots++;
    const source = this.make('BufferSource'), level = this.make('Gain'), nodes = [source, level];
    source.buffer = buffer ?? this.bank.get(name);
    source.playbackRate.value = rate;
    level.gain.value = gain;
    let last = source.connect(level);
    if (lp) {
      last = this.make('BiquadFilter');
      last.type = 'lowpass';
      last.frequency.value = lp;
      last.Q.value = 0.5;
      level.connect(last);
      nodes.push(last);
    }
    last.connect(into);
    source.onended = () => {
      this.shots--;
      this.release(nodes);
    };
    source.start(Math.max(when, this.ctx.currentTime));
    return source;
  }
  /** Play a baked sound (or a buffer of your own) somewhere in the world, dry and into the room; with no pos, in your head.
   *  Returns { stop(fade seconds) }, or null if it is too far away to be heard. */
  shot(name, { pos = null, group = 'set', gain = 1, rate = 1, when = 0, wet = 0.5, ref = 1.6, lp = 20000, buffer = null, hrtf = false } = {}) {
    if (!this.ctx) return null;
    let near = 1, cut = lp;
    if (pos) {
      const heard = this.reach(pos, ref);
      near = heard.gain;
      cut = Math.min(cut, heard.cut);
    }
    const far = wet * Math.sqrt(near), { dry, send } = this.groups[group];
    if (gain * Math.max(near, far) < 0.0006) return null;
    const into = this.make('Gain'), direct = this.make('Gain'), room = this.make('Gain'), nodes = [into, direct, room];
    direct.gain.value = near;
    room.gain.value = far;
    into.connect(direct);
    into.connect(room).connect(send);
    if (pos) {
      const pan = this.panner(pos, hrtf);
      direct.connect(pan).connect(dry);
      nodes.push(pan);
    } else direct.connect(dry);
    const source = this.fire(name, into, { when, gain, rate, lp: cut < 18500 ? cut : 0, buffer });
    this.#with(source, nodes);
    return source && this.stoppable(source, into.gain, null, group);
  }
  /** When this source has ended, these nodes go with it. */
  #with(source, nodes) {
    if (!source) return this.release(nodes);
    const ended = source.onended;
    source.onended = () => {
      ended?.();
      this.release(nodes);
    };
  }
  /** For as long as it sounds it can be stopped: by whoever started it, or by a new run. over: what to do when it has ended. */
  stoppable(source, level, over = null, group = '') {
    const ended = source.onended, sound = {
      group,
      stop: (fade = 0.02) => {
        if (!this.ringing.delete(sound) || !this.ctx) return;
        const now = this.ctx.currentTime;
        level.cancelScheduledValues(now);
        level.setTargetAtTime(0, now, fade / 4);
        source.stop(now + fade * 1.5);
      },
    };
    this.ringing.add(sound);
    source.onended = () => {
      this.ringing.delete(sound);
      ended?.();
      over?.();
    };
    return sound;
  }
  /** Take the room down for a moment, so that something can be heard. dB, seconds down, seconds back up. */
  dip(dB, hold, back = 1.2, when = 0) {
    const t = Math.max(when, this.ctx.currentTime), level = this.volumes.ambience;
    for (const name of ['air', 'set']) {
      this.groups[name].bus.gain.setTargetAtTime(level * gainOf(dB), t, 0.06);
      this.groups[name].bus.gain.setTargetAtTime(level, t + hold, back / 3);
    }
  }

  /** on('caption', fn({ text, seconds, kind: 'pa' | 'machine' | 'phone' | 'her', id })) → a function that takes the handler off again. */
  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.handlers.get(type)?.delete(fn);
  }
  emit(type, data) {
    for (const fn of this.handlers.get(type) ?? []) fn(data);
  }

  // --- settings --------------------------------------------------------------------------------------------------------
  /** Linear 0..1 each; pass only what changes. ambience: room tone, tubes, belts, other people, the car. voice: the loudspeakers. */
  setVolumes(changes) {
    Object.assign(this.volumes, changes);
    if (!this.ctx) return;
    const now = this.ctx.currentTime, { master, ambience, voice } = this.volumes, quieter = clamp(-dBOf(master), 0, 30);
    if (!this.resting && !this.hidden) this.fader.to(master, now);
    this.low.gain.setTargetAtTime(Math.min(8, quieter * 0.28), now, 0.1);
    this.high.gain.setTargetAtTime(Math.min(3, quieter * 0.09), now, 0.1);
    for (const [name, level] of [['air', ambience], ['set', ambience], ['car', ambience], ['voice', voice]]) {
      this.groups[name].bus.gain.setTargetAtTime(level, now, 0.05);
      this.groups[name].sendBus.gain.setTargetAtTime(level, now, 0.05);
    }
  }
  /** Which room we are in: a crossfade, never a cut. update() does this from state.space. */
  setReverb(space, at_once = false) {
    if (!SPACES[space]) return;
    this.space = space;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    let room = this.rooms.find(q => q.name === space);
    if (!room && !SPACES[space].open) {
      const hall = this.convolver(`ir.${space}`), level = this.make('Gain');
      level.gain.value = 0;
      this.roomIn.connect(hall).connect(level).connect(this.hall);
      this.rooms.push((room = { name: space, nodes: [hall, level], gain: level.gain, until: 0 }));
    }
    for (const q of this.rooms) {
      const here = q === room;
      q.gain.setTargetAtTime(here ? SPACES[space].wet : 0, now, at_once ? 0.001 : 0.4);
      if (here) q.until = 0;
      else if (!q.until) q.until = now + 4.5; // let the last of it ring out before taking it apart
    }
  }
  /** Position, forward and up of the camera, as { x, y, z }, in metres. Every frame. */
  setListener(pos, forward, up) {
    copy(this.ear, pos);
    if (forward) copy(this.ahead, forward);
    if (up) copy(this.above, up);
    if (!this.ctx) return;
    const { listener } = this.ctx, { ear, ahead, above } = this;
    if (!listener.positionX) {
      listener.setPosition(ear.x, ear.y, ear.z); // Firefox
      listener.setOrientation(ahead.x, ahead.y, ahead.z, above.x, above.y, above.z);
      return;
    }
    listener.positionX.value = ear.x;
    listener.positionY.value = ear.y;
    listener.positionZ.value = ear.z;
    listener.forwardX.value = ahead.x;
    listener.forwardY.value = ahead.y;
    listener.forwardZ.value = ahead.z;
    listener.upX.value = above.x;
    listener.upY.value = above.y;
    listener.upZ.value = above.z;
  }

  // --- feet ----------------------------------------------------------------------------------------------------------
  /** One of several takes, never the same one twice running. */
  #take(prefix, count) {
    const last = this.lastTake.get(prefix);
    let i = this.r.int(0, count - 1);
    if (i === last) i = (i + this.r.int(1, count - 1)) % count;
    this.lastTake.set(prefix, i);
    return `${prefix}.${i}`;
  }
  /** One of the player's steps, at the moment the heel lands. speed in m/s. foot: 'L' | 'R' (alternates if left out). */
  footstep({ surface = 'terrazzo', speed = 1.8, foot, crouch = false } = {}) {
    if (!this.ctx || this.driving || (this.gone && this.space !== 'field')) return;
    const { r } = this, now = this.ctx.currentTime + 0.004, run = smooth(2.6, 5.2, speed);
    const name = SURFACES[surface] ? surface : 'terrazzo', { takes } = SURFACES[name];
    this.foot = foot === undefined ? -this.foot : foot === 'L' || foot === 0 || foot < 0 ? -1 : 1;
    const force = crouch ? 0.3 : lerp(0.6, 1.12, run) * lerp(0.75, 1, smooth(0.4, 1.6, speed));
    const roll = crouch ? r.range(0.12, 0.17) : lerp(0.112, 0.04, run) * r.range(0.86, 1.14); // seconds from heel to ball
    const bright = this.make('BiquadFilter'), side = this.make('StereoPanner'), rate = r.range(0.95, 1.05) * (crouch ? 0.94 : 1);
    bright.type = 'lowpass';
    bright.Q.value = 0.5;
    bright.frequency.value = clamp(2600 + 14000 * force * r.range(0.8, 1.15), 1500, 18000); // a harder step is a brighter one, not only a louder one
    side.pan.value = this.foot * 0.13;
    bright.connect(side).connect(this.feet);
    this.fire(this.#take(`step.${name}.heel`, takes), bright, { when: now, gain: force * r.range(0.86, 1.12) * (crouch ? 0.7 : 1), rate });
    const ball = this.fire(this.#take(`step.${name}.ball`, takes), bright, {
      when: now + roll,
      gain: force * r.range(0.86, 1.12) * lerp(1, 1.25, run),
      rate: rate * r.range(0.96, 1.04),
    });
    this.#with(ball, [bright, side]);
    this.fire(this.#take('cloth', 5), this.groups.body.dry, {
      when: now + r.range(0, 0.05),
      gain: crouch ? 1.5 : lerp(0.8, 2.6, run),
      rate: lerp(0.9, 1.3, run) * r.range(0.92, 1.08),
    });
  }
  /** Somebody else's step. gain 1 is an adult walking. */
  npcStep(pos, surface = 'terrazzo', gain = 1) {
    if (!this.ctx || this.gone || this.distance(pos) > 45) return;
    const name = SURFACES[surface] ? surface : 'terrazzo', { takes } = SURFACES[name], { r } = this;
    const how = { pos, group: 'set', ref: 1.7, wet: 0.55, gain: gain * 0.63 * r.range(0.8, 1.1), rate: r.range(0.9, 1.1) };
    this.shot(this.#take(`step.${name}.heel`, takes), how);
    this.shot(this.#take(`step.${name}.ball`, takes), { ...how, when: this.ctx.currentTime + r.range(0.09, 0.13), wet: 0.3 });
  }

  // --- things that happen, things that go on ------------------------------------------------------------------------------
  /** Play a one-shot by name; shots.js lists them with their options. Returns { duration, ...marks } in seconds from now, the
   *  same whether or not there is any sound, so that the picture can be timed against it; and stop(fade) for those that one
   *  can cut short. */
  play(name, options = {}) {
    const shot = ONE_SHOTS[name], { gain = 1 } = options, seconds = v => (typeof v === 'function' ? v(options) : v);
    if (!shot) return void console.warn('unknown sound', name);
    if (shot.hold) this.pa.hold(seconds(shot.hold));
    shot.note?.(this, options);
    const sound = this.ctx && (!this.gone || YOURS.test(name)) ? shot.play(this, { ...options, gain }) : null;
    return { duration: seconds(shot.duration), ...shot.marks, ...(shot.stops && { stop: fade => sound?.stop?.(fade) }) };
  }
  /** Lift the receiver of a telephone at pos, and somebody is there. id: a line of lines.js that is tagged 'call'. Returns { id,
   *  text, duration, stop(fade) }, or null. The sentences are emitted as captions, kind 'phone', while they are spoken. */
  call(id, options) {
    return this.phone.call(id, options);
  }
  /** Put the receiver back, at any time: in mid-sentence, or when the line has long been dead. */
  hangUp() {
    this.phone.hangUp();
  }
  /** Start, or fetch, a continuous sound. The same id always returns the same handle: { set({ pos, gain, rate }), stop(fade) }. */
  loop(id, name, options = {}) {
    const running = this.loops.get(id);
    if (running?.name === name) return running.set(options);
    running?.stop(0.2);
    if (!LOOPS[name]) {
      console.warn('unknown loop', name);
      return { id, name, set() { return this; }, stop() {} };
    }
    const l = new Loop(this, id, name, options);
    this.loops.set(id, l);
    return l;
  }
  /** Make the loudspeakers speak. stage: 0..5, or a tag such as 'impossible'; id: one exact line; force: cut off whatever is
   *  being said and ignore holds. Returns { id, text, duration }, with the lost words already blacked out, or null if this is
   *  not the moment (a stage line is then said as soon as it is). */
  announce(options = {}) {
    return this.pa.request(options);
  }

  // --- the story, as far as the sound is concerned ---------------------------------------------------------------------------
  taken(id) {
    this.takenId = id;
    this.bank.want(crystalSounds(id, 'bloom|pad|sell'));
  }
  gave(id) {
    this.given.add(id);
    if (this.given.size >= 3) this.bank.want(/^(surge|glass|portal|chime)/);
    const { bank } = this;
    if (this.ctx) this.later(this.ctx.currentTime + 14, () => bank.drop(crystalSounds(id, 'cry|pickup|bloom|sell')), true);
  }
  /** Its place is not in the Machine, and nobody will hear it again. */
  sold(id) {
    this.takenId = id;
    this.prepareForbidden();
    if (this.ctx) this.later(this.ctx.currentTime + 6, () => this.bank.drop(crystalSounds(id, 'cry|pickup|bloom|pad|sell')));
  }
  /** Something is being offered to somebody who buys: fetch the one recording that has to be there in time, and bake what will be heard from
   *  now on, two milliseconds a frame. → Promise<whether the recording is there>; never rejects. The more often it is called the better. */
  prepareForbidden() {
    for (const names of [/^(field|wake)/, /^dark/, /^(sell\.hatch|paid)/]) this.bank.want(names); // the last of these comes first
    this.hurry = true;
    return this.scene.prepare();
  }
  /** The terminal falls silent: whatever goes on in it, the loudspeakers, whoever is on the telephone. It stays so, whatever the game goes on
   *  telling, until reset(). `forbidden` begins with this, and state.space 'field' does it as well. */
  hush(fade = 0.12) {
    if (this.gone) return;
    this.gone = true;
    this.carrying = false;
    this.pa.stop(fade);
    this.phone.stop(fade);
    this.headphones.stop(fade);
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.jobs = this.jobs.filter(j => !j.story);
    for (const sound of this.ringing) if (sound.group === 'set' || sound.group === 'car') sound.stop(fade);
    for (const l of this.loops.values()) if (!l.spec.outdoors) l.rest(fade);
    this.airCut.jump(150, now, 0.12); // somebody has closed a door on it …
    this.groups.air.duck.jump(0, now + 0.05, 0.4);
  }
  /** … and nothing of it is left, not even the echo. Only to be called when the gate is shut, or outside. */
  leave() {
    if (!this.ctx) return;
    for (const sound of this.ringing) sound.stop(0);
    for (const room of this.rooms) this.release(room.nodes);
    this.rooms.length = 0;
  }
  openGate() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, { gain } = this.gate;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(1, now, 0.01);
  }
  /** Outside: no walls, no loudspeakers, nothing that hums. */
  #outside() {
    if (this.scene.running) { // the picture was quicker
      this.scene.at = -1;
      this.leave();
    }
    this.hush(0.3);
    this.setReverb('field');
    this.openGate();
  }
  /** Seconds since the hum has stopped, as they reach the ear, for the picture to keep to; null while there is no such scene, or no sound:
   *  audio.sinceHush ?? clockOfYourOwn. */
  get sinceHush() {
    return this.ctx && this.scene.running ? Math.max(0, this.#heardNow() - this.scene.began) : null;
  }
  /** The notes it already has answer the new one, in the order they were given: the chord grows by one each time. */
  chord(newest, when, gain) {
    let i = 0;
    for (const id of this.given) {
      if (id === newest) continue;
      const at = when + 0.21 * i++, source = this.make('BufferSource'), level = this.make('Gain');
      const side = this.make('StereoPanner'), room = this.make('Gain');
      source.buffer = this.bank.get(`pad.${id}`);
      side.pan.value = i & 1 ? -0.5 : 0.5;
      room.gain.value = 0.9;
      level.gain.value = 0;
      level.gain.setTargetAtTime(6 * gain, at, 0.5);
      level.gain.setTargetAtTime(0, at + 2.2, 1.1);
      source.connect(level).connect(side).connect(this.groups.tone.dry);
      level.connect(room).connect(this.groups.tone.send);
      source.start(at);
      source.stop(at + 7.5);
      this.#with(source, [source, level, side, room]);
      this.stoppable(source, level.gain);
    }
  }
  ending() {
    this.bank.want(/^home/);
    if (!this.ctx) this.surged = this.resolved = true;
  }
  /** Nine seconds in which the sound leads: at `cut` everything that hums is switched off, at `hit` it comes back in tune. */
  surge({ gain = 1, voice = true } = {}) {
    const { groups, pa } = this, level = this.volumes.ambience, start = this.ctx.currentTime + 0.03, { cut, hit } = SURGE;
    this.shot('surge', { group: 'tone', when: start, wet: 0.35, gain });
    for (const { bus, sendBus } of [groups.air, groups.set]) for (const { gain: g } of [bus, sendBus]) {
      g.setTargetAtTime(level * 0.5, start, 1.5);
      g.setTargetAtTime(0, start + cut, 0.004);
      g.setTargetAtTime(level * 0.8, start + hit + 1.6, 1.6);
    }
    this.later(start + cut + 0.05, () => {
      this.surged = this.resolved = true;
      pa.stop(0.03);
      this.#retune(RESOLVED);
      for (const l of this.loops.values()) if (l.name === 'machine') l.stop(0.02);
    }, true);
    if (!voice) return;
    pa.say({ id: 'departing', chime: false, force: true });
    this.later(start + hit + 5.5, () => pa.say({ id: 'final_call', chime: false, force: true }), true);
  }

  // --- every frame -----------------------------------------------------------------------------------------------------
  /** state: { speed, crouching, stamina, space, nearWindow, crystal: { id, pos, strength } | null, machine: { pos, dist,
   *  inserted }, tubes: [{ pos, level, failing }], darkness, stage, frozenCrowd, paused, remaining?, carried?, sold?, driving?, time? }. Everything is
   *  optional. driving: one sits in the car, and has no steps. time: the clock the field is drawn by, so that the wind one hears is the wind one sees. */
  update(dt, state = {}) {
    if (this.disposed) return;
    dt = Math.min(dt, 0.25);
    this.time = state.time ?? this.time + dt;
    this.#story(state);
    if (!state.paused && !this.gone) this.pa.update(dt, state);
    this.phone.update(dt, state);
    this.scene.update(dt);
    if (!this.ctx) return;
    this.headphones.update(this.ctx.currentTime);
    const now = this.ctx.currentTime, { gone } = this, crystal = gone ? null : state.crystal, strength = clamp(crystal?.strength ?? 0);
    const frozen = clamp(state.frozenCrowd ?? 0), dark = clamp(state.darkness ?? 0);
    this.#errands(now, dt, state);
    this.#windows(now);
    this.#roomTone(now, state, frozen, dark, strength);
    this.#fixtures(now, dt, gone ? null : state.tubes, frozen);
    this.#crystal(now, dt, crystal, strength);
    this.#echoes(now, frozen);
    if (!state.paused) {
      if (!this.scene.running) this.#breath(now, dt, state);
      if (!gone) this.#distantThings(dt, frozen, dark);
    }
    for (const l of this.loops.values()) l.tick(now, dt);
  }

  #story(s) {
    const stage = s.stage | 0, inserted = s.machine?.inserted ?? this.inserted;
    if (stage < this.stage || inserted < this.inserted) this.reset();
    this.stage = stage;
    this.inserted = inserted;
    this.driving = !!s.driving;
    this.carrying = (s.carried ?? stage - inserted) > 0 && !this.surged && !this.gone;
    if (s.machine?.pos) this.machineAt = s.machine.pos;
    if (s.space === 'field' && this.space !== 'field') this.#outside();
  }
  #errands(now, dt, s) {
    // Stopped without being told to: ask for it back now and then (unless the page has never been touched, when it is no use).
    if (this.context || this.ctx.state === 'running') this.deaf = 0;
    else if ((this.deaf += dt) > 2 && globalThis.navigator?.userActivation?.hasBeenActive !== false) {
      this.deaf = 0;
      this.#wake();
    }
    for (let i = this.jobs.length - 1; i >= 0; i--) if (this.jobs[i].at <= now) {
      const [job] = this.jobs.splice(i, 1);
      job.fn();
    }
    for (let i = this.rooms.length - 1; i >= 0; i--) if (this.rooms[i].until && now > this.rooms[i].until) {
      const [room] = this.rooms.splice(i, 1);
      this.release(room.nodes);
    }
    if (this.bank.done) this.hurry = false;
    else if (++this.turn % 3 === 0 || this.hurry) this.bank.step(2); // one slice, every third frame, unless somebody is waiting
    this.hoodCut.to(s.paused ? 480 : 20000, now, 0.08);
    const hush = Math.min(this.phone.hush, this.headphones.hush); // the room steps back quickly, and returns a little later than you
    this.mixLevel.to((s.paused ? 0.4 : 1) * gainOf(hush), now, hush || s.paused ? 0.1 : 0.3);
    this.atEarLevel.to(s.paused ? 0.4 : 1, now, 0.1);
    // A new space has to last a moment: standing in a doorway must not flap between two rooms.
    if (!s.space || s.space === this.space) this.doorway = 0;
    else if (s.space !== this.want) {
      this.want = s.space;
      this.doorway = 0;
    } else if ((this.doorway += dt) > 0.2) this.setReverb(s.space);
  }

  /** Who sits in the car hears the terminal through its windows. A loudspeaker that wants something of them comes through better than the rest. */
  #windows(now) {
    let inside = 0;
    if (!this.gone) for (const l of this.loops.values()) if (l.inside > inside) inside = l.inside;
    this.cabin = inside = clamp(inside);
    this.openAir.to((1 - inside) ** 1.5, now, 0.07);
    this.pane.to(0.46 * Math.sqrt(inside), now, 0.07);
    this.groups.voice.duck.to(1 + 1.6 * inside, now, 0.1);
    this.groups.car.duck.to(inside && this.pa.speaking ? 0.5 : 1, now, 0.3);
  }

  /** The building breathes, a little more deeply for every crystal. When everybody in sight has stopped moving, it stops with
   *  them; you notice the silence before you notice them. */
  #roomTone(now, s, frozen, dark, strength) {
    if (this.gone) {
      for (const name of this.layers.keys()) this.#layer(name, 0, 150, now);
      return;
    }
    const bed = BED[this.space], window = clamp(s.nearWindow ?? 0.3), chest = Math.sin(now * TAU / 9.4), depth = 0.7 + 0.45 * this.stage;
    if (frozen > 0.55 && this.froze <= 0.55 && now - this.stoppedAt > 7) {
      this.stoppedAt = now;
      this.shot('air.stop', { group: 'tone', gain: 0.8, wet: 0.6 });
    }
    this.froze = frozen;
    const level = lerp(1, 0.055, frozen) * (this.pa.speaking ? 0.72 : 1) * (1 - 0.25 * strength) * gainOf(chest * depth);
    const cut = lerp(11000, 320, Math.sqrt(frozen)) * (1 - 0.45 * strength) * 2 ** (chest * depth * 0.12);
    const tau = frozen > 0.02 ? 0.1 : 0.7; // it stops at once and starts again reluctantly
    this.groups.air.duck.to(level, now, tau);
    this.airCut.to(cut, now, tau);
    for (const name of LAYERS) {
      let dB = bed[name], cut = 11000;
      if (name === 'rain.glass') {
        dB += lerp(-15, 0, window ** 0.7);
        cut = lerp(850, 9000, window ** 1.4);
      } else if (name === 'hum.field') dB -= 26 * dark;
      else if (name === 'hvac.air') dB -= 4 * dark;
      else if (name === 'hvac.duct') dB += 2.5 * dark;
      this.#layer(name, dB <= -60 ? 0 : gainOf(dB), cut, now);
    }
  }
  #layer(name, level, cut, now) {
    let l = this.layers.get(name);
    if (!l) this.layers.set(name, (l = { nodes: null, source: null, level: null, cut: null, silentSince: 0 }));
    if (level > 0) {
      l.silentSince = 0;
      if (!l.nodes) {
        const source = (l.source = this.make('BufferSource')), filter = this.make('BiquadFilter'), gain = this.make('Gain');
        source.buffer = this.bank.get(name);
        source.loop = true;
        if (name === 'hum.field') source.playbackRate.value = this.pitch;
        filter.type = 'lowpass';
        filter.Q.value = 0.5;
        l.cut = new Knob(filter.frequency, cut);
        l.level = new Knob(gain.gain, 0);
        l.nodes = [source, filter, gain];
        source.connect(filter).connect(gain).connect(this.air);
        source.start(now, this.r() * source.buffer.duration);
      }
    } else if (!l.nodes) return;
    l.level.to(level, now, 0.6);
    l.cut.to(cut, now, 0.3);
    if (level > 0) return;
    if (!l.silentSince) l.silentSince = now;
    else if (now - l.silentSince > 5) {
      l.source.stop();
      this.release(l.nodes);
      l.nodes = l.source = null;
    }
  }

  /** The nearest few fixtures. Their buzz follows the light exactly, so a flicker is heard and seen as one thing. */
  #fixtures(now, dt, list, frozen) {
    for (const t of this.tubes) t.seen = false;
    const count = Math.min(TUBES, list?.length ?? 0);
    for (let i = 0; i < count; i++) {
      const { pos, level, failing } = list[i], t = this.#fixture(now, pos, level);
      if (!t) continue;
      const step = level - t.level;
      t.seen = true;
      t.idle = 0;
      t.level = level;
      if (failing && Math.abs(step) > 0.3 && now - t.ticked > 0.085 && (step < 0 || this.r() < 0.55)) {
        t.ticked = now;
        this.play('tubeTick', { pos: t.pos, gain: clamp(Math.abs(step), 0.3, 1) });
      }
      t.spot.level.to(level * (failing ? 1.7 : 1) * (1 - 0.35 * frozen), now, failing ? 0.006 : 0.05);
      t.spot.aim(now);
    }
    for (const t of this.tubes) {
      if (!t.spot || t.seen) continue;
      t.spot.level.to(0, now, 0.12);
      t.level = 0;
      if ((t.idle += dt) < 0.8) continue;
      t.source.stop();
      this.release([t.source]);
      t.spot.free();
      t.spot = t.source = t.pos = null;
    }
  }
  /** The voice already hanging at that position, or a free one. */
  #fixture(now, pos, level) {
    let free = null;
    for (const t of this.tubes) {
      if (!t.spot) free ??= t;
      else if (Math.abs(t.pos.x - pos.x) < 0.4 && Math.abs(t.pos.z - pos.z) < 0.4) return t;
    }
    if (!free) return null;
    free.spot = new Spot(this, this.groups.set, { pos, ref: 1.9, wet: 0.16 });
    free.spot.level.jump(0, now, 0.001);
    free.pos = free.spot.pos;
    free.level = level;
    const source = (free.source = this.make('BufferSource'));
    source.buffer = this.bank.get('tube.buzz');
    source.loop = true;
    source.playbackRate.value = this.pitch;
    source.connect(free.spot.into);
    source.start(now, this.r() * source.buffer.duration);
    return free;
  }

  /** The nearest crystal. strength (0..1) is the game's own idea of how close you are to finding it. */
  #crystal(now, dt, c, strength) {
    if (c && c.id !== this.nextId) this.wanted = this.bank.want(crystalSounds((this.nextId = c.id), 'cry|pickup'));
    if (this.cry && (!c || c.id !== this.cry.id || c.id === this.takenId)) this.#silence(c?.id === this.takenId ? 0.9 : 0.7);
    if (!c?.pos || c.id === this.takenId) return;
    let v = this.cry;
    if (!v) {
      if (strength < 0.012 || (strength < 0.3 && !this.wanted.every(n => this.bank.has(n)))) return; // its sounds may still be baking
      const spot = new Spot(this, this.groups.tone, { pos: c.pos, wet: 1, hrtf: true });
      spot.level.jump(0, now, 0.001);
      v = this.cry = { id: c.id, spot, player: new CrystalPlayer(this, spot.into, c.id), strength: 0, idle: 0 };
    }
    v.strength += (strength - v.strength) * (1 - Math.exp(-dt / 0.22));
    const s = v.strength, { spot } = v;
    spot.move(c.pos);
    // Far off it is all reverberation and no treble; near, it is a thing in front of you.
    spot.level.to(s < 0.004 ? 0 : gainOf(lerp(-29, -4, s ** 0.62)), now, 0.09);
    spot.near.to(lerp(0.42, 1, s), now, 0.1);
    spot.far.to(lerp(0.95, 0.42, s), now, 0.1);
    spot.cut.to(Math.max(this.reach(c.pos, 1).cut, lerp(1100, 19000, s ** 0.8)), now, 0.1);
    v.player.tick(now, s);
    v.idle = s < 0.004 && strength < 0.004 ? v.idle + dt : 0;
    if (v.idle > 3) this.#silence(0.1);
  }
  #silence(fade) {
    const { spot, player } = this.cry, now = this.ctx.currentTime, end = now + fade * 1.5 + 0.1;
    this.cry = null;
    spot.level.jump(0, now, fade);
    player.stop(end);
    this.later(end + 0.2, () => spot.free());
  }
  // For pictures that move with a sound. Both are null while there is nothing to follow: audio.beat ?? clockOfYourOwn.
  /** Seconds since the heart of crystal 1 struck. Its second sound comes HEART.dub (0.27 s) after the first. */
  get beat() {
    return this.cry?.id === 1 ? this.cry.player.sinceBeat(this.#heardNow()) : null;
  }
  /** A clock for crystal 2, in seconds: it begins to breathe in whenever this passes a multiple of BREATH (6.2 s). */
  get breath() {
    return this.cry?.id === 2 ? this.#heardNow() - this.cry.player.voice.began : null;
  }
  /** What the clock says has been computed; it takes a moment more to reach the ear, over some headphones a long one. */
  #heardNow() {
    return this.ctx.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0);
  }

  /** The mirror images of your feet. Piers are 24 m wide, so the side walls are known from z alone. */
  #echoes(now, frozen) {
    const { half, ceiling, own } = SPACES[this.space], { x, y, z } = this.ear, pier = this.space === 'concourse' || this.space === 'carpeted';
    const across = pier ? clamp((((z + HALF_PIER) % PIER) + PIER) % PIER - HALF_PIER, -half, half) : 0;
    for (const w of this.walls) {
      const path = Math.max(1.2, w.side ? 2 * (half - w.side * across) : 2 * ceiling - y);
      w.at.x = x;
      w.at.y = w.side ? y - 1 : y + path;
      w.at.z = z + w.side * path;
      this.place(w.pan, w.at);
      w.late.to(clamp(path / 343, 0.003, 0.9), now, 0.08);
      w.level.to(own * 1.5 / (path + 1.2) * (w.side ? 1 : 0.7), now, 0.1);
    }
    this.feetWet.to(lerp(0.5, 0.66, frozen), now, 0.2); // when the air stops, your own steps are suddenly very loud
  }

  /** Breath follows the body, not the button: it is still quick when you have stopped running. */
  #breath(now, dt, s) {
    const need = 1 - clamp(s.stamina ?? 1), { r } = this;
    this.tired += (need - this.tired) * (1 - Math.exp(-dt / (need > this.tired ? 0.9 : 4.5)));
    const e = this.tired;
    if (e < 0.14 || this.space === 'home') {
      this.breathAt = 0;
      return;
    }
    if (this.breathAt < now - 0.3) this.breathAt = now + 0.15; // the first one, or the picture was stuck
    if (now + 0.12 < this.breathAt) return;
    const period = 60 / lerp(17, 43, e) * r.range(0.94, 1.06), level = gainOf(lerp(-22, 1, smooth(0.12, 0.95, e))) * (s.crouching ? 0.7 : 1) * (s.driving ? 0.3 : 1);
    const how = when => ({ when, gain: level * r.range(0.8, 1.1), rate: lerp(0.88, 1.16, e) * r.range(0.95, 1.05), lp: lerp(2600, 7500, e) });
    this.fire(this.#take('breath.in', 4), this.groups.body.dry, how(this.breathAt));
    this.fire(this.#take('breath.out', 4), this.groups.body.dry, how(this.breathAt + period * lerp(0.4, 0.46, e)));
    this.breathAt += period;
  }

  /** Now and then the building does something, a long way away. Little of it arrives except through the hall. */
  #distantThings(dt, frozen, dark) {
    if (this.space === 'home' || (this.farIn -= dt * (1 + dark) * (1 - frozen)) > 0) return;
    const { r, ear } = this, bearing = r() * TAU, metres = r.range(30, 60);
    this.farIn = r.range(14, 42);
    let name;
    do name = r.pick(FAR_AWAY);
    while (name === this.lastFar);
    this.lastFar = name;
    this.shot(name, {
      pos: { x: ear.x + Math.cos(bearing) * metres, y: 2, z: ear.z + Math.sin(bearing) * metres },
      ref: 9,
      wet: r.range(0.8, 1.3),
      gain: r.range(0.35, 0.9),
      rate: r.range(0.88, 1.08),
      lp: r.range(700, 2400),
    });
  }

  /** For the test bench. */
  stats() {
    const { bank } = this;
    let running = 0;
    for (const l of this.loops.values()) if (l.spot) running++;
    return {
      state: this.ctx?.state ?? 'none',
      nodes: this.live,
      shots: this.shots,
      loops: this.loops.size,
      running,
      baked: bank.buffers.size,
      megabytes: +(bank.bytes / 1e6).toFixed(1),
      bakeMs: Math.round(bank.ms),
      longestSliceMs: Math.round(bank.longest),
    };
  }
}

const GESTURES = ['pointerdown', 'touchend', 'keydown'];
const pause = ms => new Promise(ok => setTimeout(ok, ms));
const copy = (to, from) => {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
};
const crystalSounds = (id, kinds) => new RegExp(`^(${kinds})\\.${id}(\\.|$)`);

function open() {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  try {
    return new Context({ latencyHint: 'interactive', sampleRate: SR });
  } catch {
    return new Context(); // a device that will not run at 48 kHz: the bank converts what has to be converted
  }
}
/** Straight up to 0.8, then bending towards 0.96. Input ±2. */
function softClip() {
  return Float32Array.from({ length: 4097 }, (_, i) => {
    const x = (i / 2048 - 1) * 2, a = Math.abs(x);
    return a < 0.8 ? x : Math.sign(x) * (0.8 + 0.16 * Math.tanh((a - 0.8) / 0.16));
  });
}
