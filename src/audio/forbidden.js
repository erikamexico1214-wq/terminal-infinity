// What happens to somebody who has sold them, for the ear: one piece of fourteen and a half seconds, and the clock for everything that is
// seen meanwhile (game/forbidden.js). Nothing in it is loud. The building stops, which is how one learns that it had been making a noise all
// night; then there is less and less, and at the end of that somebody speaks. What one is afraid of is the next thing one will be able to hear.
//
// From `hush` on the terminal is silent for good (engine.hush(), and until engine.reset()); from `cut` on everything is, to the last digit.
import { LINES } from './lines.js';
import { Spot } from './mixer.js';
import { HUM, mono, white, pink, filter, sweep, shape, ring, strike, puff, osc, table, add, fade, finish, retuned, smooth, clamp, takes, unsteady } from './dsp.js';
import { relay, steel } from './things.js';
import { hash01 } from '../core/rng.js';

/** Seconds from the call. hush: the hum stops. near1..3: a step, and they stand nearer. say: the first word. cut: in the middle of the breath
 *  before the next one. end: one may wake up. */
export const FORBIDDEN = { hush: 0, near1: 6.4, near2: 8, near3: 9.4, say: 10.6, cut: 13.1, end: 14.6 };
/** The halls go out, the farthest first: `halls` of them, `step` seconds apart, beginning at `first`. At `lamp` the last tube strikes. */
export const DARK = { first: 1.2, step: 0.44, halls: 10, lamp: 5.51 };
/** How bright the last tube is, 0..1. It fails at every step, and takes its time to come back. calm: it dims, and nothing flickers. The picture
 *  and its buzz are both this function, so that what flickers is heard to flicker. */
export function lampAt(t, calm = false) {
  if (t < DARK.lamp || t >= FORBIDDEN.cut) return 0;
  const rise = clamp((t - DARK.lamp) / (calm ? 1.2 : 0.12));
  let k = rise * rise * (3 - 2 * rise);
  for (const at of [FORBIDDEN.near1, FORBIDDEN.near2, FORBIDDEN.near3]) {
    const q = t - at;
    if (calm) k *= clamp(Math.abs(q) / 0.55);
    else if (q > -0.22 && q < 0.2) k = 0;
    else if (q >= 0.2 && q < 0.55) k *= hash01(Math.floor(t * 23), 7) > 0.4 ? 1 : 0.15;
    else if (q > -0.6 && q <= -0.22) k *= hash01(Math.floor(t * 19), 5) > 0.5 ? 1 : 0.35;
  }
  return k;
}

const LINE = LINES.find(l => l.id === 'forbidden');
const LEAD = 1105 / 24000; // seconds of nothing at the start of every MP3: the delay of its encoder and decoder
const METRES = [14, 6.2, 2.5, 1.05]; // where they stand, and after every step; only used if the game does not say where

// --- recipes ---------------------------------------------------------------------------------------------------------
export const FORBIDDEN_RECIPES = {
  // A heavy door falls shut on the sound of the whole building. What one hears is not the door but the hum behind it, for as long as the hall
  // can keep it, and a little pressure in the ears.
  'dark.door': function* (r) {
    const T = 2.2, x = mono(T), air = white(mono(T), r), coil = table([[1, 1], [2, .8, 1], [3, .3, .4], [4, .16, 2]]);
    pink(air);
    yield;
    sweep(air, t => 70 + 620 * Math.exp(-t * 13), .7, 'lp');
    shape(air, t => smooth(0, .012, t) * Math.exp(-t * 4.2));
    add(x, air, 0, 1.5);
    yield;
    osc(x, coil, HUM, t => .10 * smooth(0, .02, t) * Math.exp(-t * 2.6));
    strike(x, .035, [[41, .5, 1], [67, .36, .8], [103, .22, .45], [171, .12, .2]], .009, .55, r, .03); // felt on steel
    puff(x, .03, .012, .10, .5, r, ['lp', 150, .7]);
    yield;
    return finish(filter(fade(x, .001, .5), 'lp', 900, .6), -27);
  },
  // One hall goes out: a contactor in its cabinet, then the tubes, which do not quite let go together, then the sheet metal round them, which
  // begins to cool.
  ...takes('dark.hall', 3, function* (r) {
    const T = 2.4, x = mono(T), ticks = mono(.5);
    relay(x, .004, .8, r, r.range(.74, .86));
    yield;
    for (let i = 0; i < 16; i++) {
      const at = .012 + .16 * r() ** 2, k = r.range(.9, 1.1), g = r.range(.2, 1) * (1 - at * 3);
      strike(ticks, at, [[2650 * k, .024, 1], [4180 * k, .016, .7], [1240 * k, .03, .5], [395 * k, .05, .6]], .0002, .13 * g, r, .06);
    }
    add(x, ticks);
    yield;
    for (let i = 0, t = r.range(.5, .8); i < 3; i++, t += r.range(.25, .6)) ring(x, t, r.range(2300, 3900), r.range(.05, .12), .012 * .6 ** i); // tick … tick
    return finish(filter(fade(x, .0004, .4), 'lp', 7200, .6), -24);
  }),
  // A flat shoe of rubber and leather, and a knitted sleeve that arrives a moment after it.
  'dark.sleeve': r => {
    const T = .7, x = white(mono(T), r), fold = unsteady(x.length, 26, r);
    filter(x, 'hp', 500, .7, 'lp', 2600, .6);
    for (let i = 0; i < x.length; i++) x[i] *= (.25 + .75 * Math.abs(fold(i))) * Math.sin(Math.PI * (i / x.length) ** .7) ** 2;
    return finish(x, -41);
  },

  // --- the exchange. A tray of steel, a chute behind it, a flap that falls: the same for every stone; only the stones differ (crystals.js).
  ...takes('sell.hatch', 3, r => {
    const x = mono(2), plate = steel(r, .8), slide = white(mono(.17), r), grip = unsteady(slide.length, 60, r);
    const stone = [[2870, .07, 1], [4650, .05, .8], [7240, .03, .5]], k = r.range(.95, 1.06);
    strike(x, .004, retuned(stone, k), .0001, .12, r, .02); // it lies on the tray …
    strike(x, .004, plate, .0006, .18, r, .05);
    filter(slide, 'bp', 2500, .6, 'hp', 700, .7);
    for (let i = 0; i < slide.length; i++) slide[i] *= (.2 + .8 * Math.abs(grip(i))) * Math.sin(Math.PI * i / slide.length);
    add(x, slide, .01, .09); // … is pushed …
    for (let i = 0; i < 5; i++) strike(x, r.range(.03, .15), retuned(stone, k * r.range(.97, 1.03)), .0001, .035 * r(), r, .03);
    strike(x, .17, [[126, .26, 1], [203, .22, .9], [338, .17, .7], [571, .12, .55], [1040, .07, .4], [2210, .03, .25]], .0021, .75, r, .03); // … and gone
    strike(x, .173, retuned(stone, k), .0001, .13, r, .02);
    for (const [at, g] of [[.245, .3], [.3, .16], [.335, .08]]) strike(x, at, [[203, .13, 1], [571, .08, .7], [1040, .05, .6]], .001, g, r, .04);
    strike(x, .43, [[74, .16, 1], [131, .13, .9], [262, .09, .7], [488, .07, .6], [1210, .04, .5]], .0016, .9, r, .03); // the flap
    strike(x, .432, plate, .0004, .4, r, .04);
    strike(x, .5, [[1480, .03, 1], [2650, .02, .8], [3900, .012, .5], [310, .05, .5]], .0003, .22, r, .05); // its latch
    return finish(fade(x, .0004, .25), -25);
  }),
  // What one gets for it. A slip, torn off; coins, and not many, into a cup of pressed steel; and a shutter.
  'paid': function* (r) {
    const x = mono(2.5), cup = [[1180, .11, .6], [1940, .1, .8], [3270, .07, .6], [5400, .04, .3]];
    for (let i = 0, t = .47; i < 8; i++, t += r.range(.04, .12)) {
      const size = r.range(.84, 1.2), g = r.range(.4, 1), coin = [[3350, .2, 1], [5210, .15, .8], [7900, .09, .5], [10400, .05, .3]];
      strike(x, t, retuned(coin, size), .00006, .20 * g, r, .02);
      strike(x, t, cup, .0004, .24 * g, r, .03);
      for (let b = 1, gap = r.range(.05, .08); b < 4; b++, gap *= .7) strike(x, t + b * gap, retuned(coin, size), .00006, .08 * g * .5 ** b, r, .03);
      if (i % 3 === 2) yield;
    }
    const slip = white(mono(.34), r), teeth = 152;
    filter(slip, 'bp', 2900, .7, 'hp', 600, .7);
    shape(slip, t => (.35 + .65 * Math.abs(Math.sin(Math.PI * teeth * t))) * smooth(0, .01, t) * (1 - smooth(.31, .34, t)));
    add(x, slip, .02, .09);
    puff(x, .385, .004, .06, .17, r, ['bp', 4300, .5, 'hp', 1500, .7]); // torn off
    yield;
    for (let i = 0; i < 15; i++) { // one slat after the other round the bar, faster as it gets heavier
      const at = 1.24 + .44 * (i / 14) ** .72, slat = [[410, .035, .7], [930, .028, 1], [1720, .02, .9], [3080, .012, .6]];
      strike(x, at, retuned(slat, r.range(.94, 1.06)), .0005, .17 + .012 * i, r, .05);
    }
    strike(x, 1.71, [[58, .24, 1], [97, .2, .9], [168, .14, .7], [310, .1, .6], [640, .07, .5], [1420, .04, .4]], .0018, 1.1, r, .03);
    strike(x, 1.715, steel(r, .9), .0004, .5, r, .04);
    strike(x, 1.77, steel(r, .9), .0004, .18, r, .04);
    return finish(fade(x, .0004, .4), -22);
  },
};

// --- the scene --------------------------------------------------------------------------------------------------------
export class Scene {
  constructor(engine) {
    this.engine = engine;
    this.began = null; // on the audio clock
    this.at = -1; // seconds since `hush`; negative: there is no scene
    this.voice = null; // the recording, as soon as it is there
    this.coming = null;
  }
  get running() {
    return this.at >= 0;
  }
  /** Fetch and unpack the one recording that has to be on time. → whether it is there. May be asked for as often as one likes. */
  async prepare() {
    const { engine } = this, { ctx } = engine;
    if (!ctx || this.voice) return !!this.voice;
    this.coming ??= engine.getAsset(LINE.file).then(bytes => ctx.decodeAudioData(bytes.slice(0))) // decoding detaches its buffer, and the asset cache wants to keep it
      .then(sound => (this.voice = sound), e => console.warn('the last line without sound:', e?.message ?? e));
    await this.coming;
    this.coming = null;
    return !!this.voice;
  }

  /** spots: [[x, z] × 4], where they stand at first and after every step; otherwise behind the listener, in a straight line. calm: see lampAt(). */
  start({ spots = null, calm = false, gain = 1 } = {}) {
    const { engine } = this, { ear, ahead } = engine, level = Math.hypot(ahead.x, ahead.z) || 1;
    this.stop(0);
    this.at = 0;
    this.said = this.spoken = this.cut = false;
    this.gain = gain;
    this.spots = spots?.length === 4 ? spots.map(([x, z]) => ({ x, y: 0.05, z })) : METRES.map(d => ({ x: ear.x - ahead.x / level * d, y: 0.05, z: ear.z - ahead.z / level * d }));
    engine.hush();
    this.prepare();
    if (!engine.ctx) return;
    const t0 = (this.began = engine.ctx.currentTime + 0.01);
    // Not everything at once: each sound gets its nodes a moment before it is due, and its place from where one is looking by then.
    const ring = (name, t, how) => engine.later(t0 + t - 0.3, () => engine.shot(name, { group: 'tone', when: t0 + t, ...how, gain: gain * (how.gain ?? 1) }), true);
    ring('dark.door', 0, { wet: 0.9, gain: 0.4 });
    this.#halls(ring);
    this.#lamp(t0, calm, gain, ring);
    for (let i = 1; i <= 3; i++) { // every one of them is heard from where the last darkness has let them come
      const pos = this.spots[i], near = FORBIDDEN[`near${i}`], foot = { pos, ref: 2.1, wet: 0.5, hrtf: true };
      ring(`step.terrazzo.heel.${i}`, near, { ...foot, gain: [0.62, 0.58, 0.42][i - 1], rate: 0.93, lp: 7000 });
      ring(`step.terrazzo.ball.${i + 1}`, near + 0.16, { ...foot, gain: [0.6, 0.56, 0.42][i - 1], rate: 0.95, lp: 6000 });
      ring('dark.sleeve', near + 0.1, { pos: { ...pos, y: 1.2 }, ref: 1, wet: 0.1, hrtf: true, gain: [0.5, 0.9, 1.1][i - 1], rate: 1 + 0.06 * i });
    }
    // The film tears. Three thousandths of a second, which is the shortest that is not a click.
    const gate = engine.gate.gain;
    gate.cancelScheduledValues(t0);
    gate.setValueAtTime(1, t0 + FORBIDDEN.cut - 0.003);
    gate.linearRampToValueAtTime(0, t0 + FORBIDDEN.cut);
  }
  /** From both ends of the building at once, and never quite at once. */
  #halls(ring) {
    const { engine } = this, { ear, r } = engine, { first, step, halls } = DARK;
    for (let i = 0; i < halls; i++) {
      const d = halls - 1 - i, metres = 24 * d;
      for (const way of d ? [1, -1] : [1]) {
        const pos = { x: ear.x + way * metres * (i % 3 === 1 ? 0.25 : 1), y: 3.5, z: ear.z + (i % 3 === 1 ? way * metres : 3) };
        ring(`dark.hall.${(i + (way > 0)) % 3}`, first + step * i + (way > 0 ? 0 : r.range(0.05, 0.13)), {
          pos, ref: 18, wet: 0.85, gain: 0.42 * (way > 0 ? 1 : 0.7), rate: r.range(0.94, 1.03) * (1 - 0.012 * i), lp: 900 + 5200 * (i / (halls - 1)) ** 1.6,
        });
      }
    }
  }
  /** The last tube. Its buzz has been there all night as well, under everything else. */
  #lamp(t0, calm, gain, ring) {
    const { engine } = this, { spots } = this, from = DARK.lamp, seconds = FORBIDDEN.cut - from, n = Math.round(seconds * 120), at = { x: (spots[1].x + engine.ear.x) / 2, y: 2.9, z: (spots[1].z + engine.ear.z) / 2 };
    const spot = new Spot(engine, engine.groups.tone, { pos: at, ref: 3.4, wet: 0.35 }), source = engine.make('BufferSource'), plug = engine.make('Gain');
    const tick = (name, t, g) => ring(name, t, { pos: at, ref: 3.4, wet: 0.5, gain: g, rate: engine.r.range(0.94, 1.06) });
    source.buffer = engine.bank.get('tube.buzz');
    source.loop = true;
    source.connect(plug).connect(spot.into);
    spot.aim(t0, 0.001);
    const level = spot.into.gain, curve = Float32Array.from({ length: n + 1 }, (_, i) => gain * 0.5 * lampAt(from + seconds * i / n * 0.99999, calm) ** 1.4);
    level.cancelScheduledValues(0);
    level.setValueAtTime(0, 0);
    level.setValueCurveAtTime(curve, t0 + from, seconds);
    source.start(t0 + from);
    source.stop(t0 + FORBIDDEN.cut + 0.02);
    engine.stoppable(source, plug.gain, () => {
      spot.free();
      engine.release([source, plug]);
    });
    if (calm) return;
    tick('tube.strike.1', from - 0.02, 0.55);
    for (let i = 1, was = 0; i <= n; i++) {
      const now = lampAt(from + seconds * i / n), rise = now - was;
      if (Math.abs(rise) > 0.4 && i > 20 && i < n) tick(`tube.tick.${i % 4}`, from + seconds * i / n, rise < 0 ? 0.5 : 0.35);
      was = now;
    }
  }

  /** Every frame. */
  update(dt) {
    if (!this.running) return;
    const { engine } = this, { ctx } = engine, { say, cut, end } = FORBIDDEN;
    this.at = ctx ? Math.max(0, ctx.currentTime - this.began) : this.at + dt;
    if (ctx && this.voice && !this.spoken && this.at < cut) this.#speak();
    if (!this.said && this.at >= say - 0.03) {
      this.said = true;
      engine.emit('caption', { text: LINE.text, seconds: cut - say, kind: 'her', id: LINE.id });
    }
    if (!this.cut && this.at > cut + 0.05) {
      this.cut = true;
      engine.leave();
    }
    if (this.at > end) this.at = -1; // and the gate stays shut until somebody wakes up, or begins again
  }
  /** As close as one comes to somebody one knows. Neither the hall nor the building has any part in it. */
  #speak() {
    this.spoken = true;
    const { engine, voice } = this, [source, level, side] = ['BufferSource', 'Gain', 'StereoPanner'].map(type => engine.make(type)), now = engine.ctx.currentTime;
    const when = this.began + FORBIDDEN.say - LINE.words[0], late = Math.max(0, now - when); // a recording that came too late is joined where it would be
    source.buffer = voice;
    level.gain.value = VOICE * this.gain * engine.volumes.voice;
    side.pan.value = 0.07;
    source.connect(level).connect(side).connect(engine.atEar);
    source.start(Math.max(now, when), LEAD + late);
    engine.stoppable(source, level.gain, () => engine.release([source, level, side]));
  }
  /** Broken off. The terminal stays silent: engine.reset() brings it back. */
  stop(fade = 0.1) {
    if (!this.running) return;
    this.at = -1;
    const { engine } = this;
    if (!engine.ctx) return;
    engine.jobs = engine.jobs.filter(j => !j.story);
    for (const sound of engine.ringing) sound.stop(fade);
    engine.openGate();
  }
}
const VOICE = 0.4; // how loud she is: as loud as somebody has to be who does not want to be heard by anybody else
