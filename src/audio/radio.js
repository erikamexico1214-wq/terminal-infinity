// The radio in the car. Somewhere a small band is playing a slow tune of 1961, as it has been all night: a steel guitar, a vibraphone, a bass, a
// pair of brushes. Hardly any of it gets through. There is static, and the whistle of a second station just beside it, which one cannot find.
//
// Near a crystal the air clears, the whistle stops hunting and comes to rest on a note, and the band plays what it is playing over the chord of that
// crystal instead of its own, in the rhythm the crystal has. So one can drive until the music is beautiful, and get out.
// The tune is played and not looped: 32 bars, not quite two minutes, and never twice in the same way.
import { TAU, D, mono, white, pink, filter, shape, ring, puff, osc, table, SINE, warm, add, fade, finish, finishInSlices, smooth, clamp, lerp, gainOf, takes } from './dsp.js';
import { NOTES } from './crystals.js';
import { wander } from './air.js';
import { Player } from './players.js';
import { Knob } from './mixer.js';

// --- the tune ------------------------------------------------------------------------------------------------------------
/** In the key of the building and as pure as it, with the five notes it does not have, because in 1961 one could not do without them. */
const PITCH = { D: 1, Ds: 75 / 64, E: 9 / 8, F: 6 / 5, Fs: 5 / 4, G: 4 / 3, Gs: 45 / 32, A: 3 / 2, Bb: 8 / 5, B: 5 / 3, C: 16 / 9, Cs: 15 / 8 };
const hz = word => D * PITCH[word.slice(0, -1)] * 2 ** (word.at(-1) - 2); // 'Fs4' → Hz; octaves begin at D
/** bar by bar: what the bass has, and what the vibraphone rolls. Three times the same eight, and another eight before the last. */
const VERSE = ['D D4 Fs4 B4', 'Fs Cs4 E4 A4', 'G D4 Fs4 B4', 'G D4 E4 Bb4', 'D D4 Fs4 A4', 'B Ds4 Fs4 A4', 'E D4 G4 B4|A E4 G4 Cs4', 'D D4 Fs4 B4|A E4 G4 Cs4'];
const BRIDGE = ['G D4 G4 B4', 'G D4 F4 Bb4', 'D D4 Fs4 A4', 'D C4 E4 Fs4', 'G D4 Fs4 B4', 'E D4 Gs4 B4', 'A E4 G4 B4', 'A E4 G4 Cs4'];
/** beat and note of the steel guitar; a third of a beat is as small as it gets. */
const SONG = '0 Fs5, 2.67 E5, 3 D5, 4 Cs4, 7 A4, 8 B4, 9.67 D5, 10 Fs5, 12 E5, 13.67 D5, 14 Bb4, 16 A4, 17.67 B4, 18 D5, 19 E5, 20 Fs5, 21.67 E5, 22 Ds5, 24 E5, 25.67 G5, 26 Fs5, 27 E5, 28 D5';
const MIDDLE = '0 G5, 2.67 Fs5, 3 E5, 4 D5, 6 Bb4, 8 A4, 9.67 D5, 10 Fs5, 12 E5, 13 D5, 14 C5, 16 B4, 17.67 D5, 18 G5, 20 Fs5, 21 E5, 22 Gs4, 24 A4, 25 Cs4, 26 E5, 28 G5, 30 E5';
const TEMPO = 60 / 68, THIRD = TEMPO / 3, BAR = 12, BARS = 32; // a third of a beat is one step
const score = text => text.split(', ').map(n => n.split(' ')).map(([beat, note]) => ({ step: Math.round(beat * 3), hz: hz(note) }));
const MELODY = [score(SONG), score(SONG), score(MIDDLE), score(SONG)].map(part => part.map((n, i) => ({ ...n, last: n.step + ((part[i + 1]?.step ?? 96) - n.step) })));
const HARMONY = [VERSE, VERSE, BRIDGE, VERSE].flat().map(bar => bar.split('|').map(half => {
  const [bass, ...notes] = half.split(' ');
  return { bass: hz(`${bass}2`), notes: notes.map(hz) };
}));
/** What it turns into near each of the five, root first, and when in a bar its own note is struck: on ice, by a heart, in one long breath, with
 *  a stutter, like a bell. */
const BENT = [
  { chord: 'E G B D', strokes: [0, 4, 8] }, { chord: 'D A E A', strokes: [0, 1, 6, 7] }, { chord: 'A D E G', strokes: [0] },
  { chord: 'Fs A Cs E', strokes: [0, 0.3, 0.6, 0.9, 6, 6.3] }, { chord: 'Cs E G B', strokes: [0, 6] },
].map(({ chord, strokes }, id) => {
  const names = chord.split(' '), every = names.flatMap(n => [3, 4, 5].map(o => hz(n + o))).sort((a, b) => a - b);
  return { bass: hz(`${names[0]}2`), notes: names.slice(0, 3).map(n => hz(`${n}4`)), every, strokes, own: NOTES[id] * (NOTES[id] < 200 ? 4 : NOTES[id] < 300 ? 2 : 1) };
});
const nearest = (list, f) => list.reduce((best, v) => (Math.abs(Math.log(v / f)) < Math.abs(Math.log(best / f)) ? v : best));
const AHEAD = 0.25, cents = c => 2 ** (c / 1200);

// --- recipes ---------------------------------------------------------------------------------------------------------------
const STEEL = [400, 600, 800], VIBE = 450, BASS = 100;
export const RADIO_RECIPES = {
  /** A bar of steel laid on a string, an amplifier, a foot on the volume pedal. */
  ...takes('radio.steel', 3, function* (r, i) {
    const x = mono(3.6), f = STEEL[i], shake = t => 1 + .0068 * smooth(.25, .8, t) * Math.sin(TAU * 5.3 * t);
    for (let k = 1; k * f < 4200; k++) {
      const a = k ** -1.15 * Math.abs(Math.sin(Math.PI * k * .19)) * 1.7, life = 3.4 / (1 + .35 * (k - 1));
      osc(x, SINE, t => f * k * shake(t), t => a * smooth(0, .05, t) * Math.exp(-2.3 * t / life), { phase: r() });
      yield;
    }
    puff(x, .0, .004, .03, .05, r, ['bp', 1900, .8]);
    return yield* finishInSlices(fade(warm(x, 1.3), .004, .5), -22);
  }),
  'radio.vibe': r => {
    const x = mono(2.9);
    for (const [k, t60, a] of [[1, 3.6, 1], [1.002, 3.2, .3], [3.99, 1.1, .20], [9.1, .22, .05]]) ring(x, .001, VIBE * k, t60, a);
    puff(x, 0, .002, .016, .10, r, ['bp', 700, .7]);
    shape(x, t => 1 - .30 * smooth(.1, .5, t) * (.5 - .5 * Math.cos(TAU * 4.6 * t))); // the discs that turn under the bars
    return finish(fade(x, .002, .6), -25);
  },
  'radio.bass': r => {
    const x = mono(1.3);
    for (let k = 1; k <= 9; k++) ring(x, .001, BASS * k * (1 + .0006 * k * k), 1.5 / k ** .7, k ** -.7 * Math.abs(Math.sin(k * .7)));
    puff(x, 0, .002, .03, .2, r, ['bp', 600, .8]);
    return finish(fade(x, .003, .3), -23);
  },
  ...takes('radio.brush', 3, (r, i) => {
    const x = mono(i < 2 ? .5 : .22), T = i < 2 ? .42 : .12;
    white(x, r);
    filter(x, 'hp', 1500, .6, 'lp', 4200, .6);
    shape(x, t => (i < 2 ? Math.sin(Math.PI * clamp(t / T)) ** 1.5 : Math.min(1, t / .003) * Math.exp(-t * 30)));
    return finish(fade(x, .002, .03), i < 2 ? -38 : -36);
  }),
  /** Everything between the stations: thunderstorms beyond the horizon, motors, lamps, whatever arrived from further away. */
  'radio.static': function* (r) {
    const T = 11.9, x = white(mono(T), r), storm = mono(T);
    pink(x, true);
    yield;
    filter(x, 'peak', 1700, .6, 7, true);
    const swell = wander(r, 5, [2, 3, 5, 8, 13]);
    shape(x, (_, u) => swell(u));
    yield;
    for (let i = 0; i < 520; i++) {
      if (i % 90 === 89) yield;
      const at = r() * T, a = .04 * (1 - r()) ** -.75;
      ring(storm, at, r.range(500, 3600), r.range(.0015, .006), Math.min(2.2, a), 0, true);
    }
    for (let i = 0; i < 7; i++) { // a stroke of lightning is a whole handful
      const at = r() * T;
      for (let k = 0, t = at, n = r.int(6, 18); k < n; k++, t += r.range(.004, .035)) ring(storm, t, r.range(400, 2400), r.range(.002, .009), r.range(.3, 1.3), 0, true);
    }
    add(x, storm, 0, .5);
    yield;
    shape(x, t => 1 + .16 * Math.sin(TAU * 100 * t)); // and the lamps of this building
    return yield* finishInSlices(x, -24, true);
  },
};

// --- listening to it -------------------------------------------------------------------------------------------------------
/** loop('radio'): set({ pos, inside, gain, crystal: { id, strength } | null }). */
export class RadioPlayer extends Player {
  constructor(engine, into, loop) {
    super(engine, into);
    const now = engine.ctx.currentTime, { r } = this;
    this.home = loop;
    this.nodes = [];
    const make = (type, settings = {}) => {
      const n = engine.make(type);
      for (const k in settings) if (n[k] instanceof AudioParam) n[k].value = settings[k];
        else n[k] = settings[k];
      this.nodes.push(n);
      return n;
    };
    // Ten centimetres of paper behind a grille of punched steel, in the middle of the dashboard.
    const cone = make('WaveShaper', { curve: Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.9) / Math.tanh(1.9)) });
    const paper = [make('BiquadFilter', { type: 'highpass', frequency: 300, Q: 0.8 }), make('BiquadFilter', { type: 'peaking', frequency: 850, Q: 1.1, gain: 4 }),
      make('BiquadFilter', { type: 'lowpass', frequency: 3300, Q: 0.7 }), make('BiquadFilter', { type: 'lowpass', frequency: 3700, Q: 0.6 })];
    const close = make('Gain', { gain: 0 }), side = make('StereoPanner', { pan: -0.22 }), open = make('Gain', { gain: 0.3 });
    [cone, ...paper].reduce((a, b) => (a.connect(b), b));
    paper[3].connect(close).connect(side).connect(engine.groups.car.dry);
    paper[3].connect(open).connect(into);
    this.close = new Knob(close.gain, 0);
    // The band comes and goes; so does everything else.
    this.band = make('Gain', { gain: 0 });
    const ether = make('BiquadFilter', { type: 'lowpass', frequency: 1500, Q: 0.5 });
    this.band.connect(ether).connect(cone);
    this.level = new Knob(this.band.gain, 0);
    this.clear = new Knob(ether.frequency, 1500);
    this.noise = new Knob(this.loop('radio.static', 0, cone).gain, 0);
    const whistle = this.tone(900, 0, cone);
    this.whistle = { pitch: new Knob(whistle.source.frequency, 900), level: new Knob(whistle.gain, 0) };
    this.next = now + 0.3;
    this.step = r.int(0, 7) * 4 * BAR; // somewhere in the middle of it: they did not wait for us
    this.strength = 0;
    this.id = -1;
    this.bent = null;
    this.last = 0;
    this.phase = r() * 100;
  }

  tick(now, dt) {
    const { engine, home } = this, { spot, crystal } = home, inside = clamp(home.inside), t = now + this.phase;
    const heard = engine.reach(home.pos ?? engine.ear, 0.7);
    spot.near.to(heard.gain * (1 - inside), now, 0.08);
    spot.far.to(spot.wet * Math.sqrt(heard.gain) * (1 - 0.8 * inside), now, 0.12);
    spot.cut.to(heard.cut, now, 0.1);
    this.close.to(0.34 * inside * home.gain, now, 0.08);

    if (crystal && crystal.id !== this.id && this.strength < 0.1) this.id = crystal.id;
    const strength = crystal && crystal.id === this.id ? clamp(crystal.strength) : 0;
    this.strength += (strength - this.strength) * (1 - Math.exp(-dt / 0.6));
    const s = this.strength, near = BENT[this.id];
    // It fades like something that has come a long way: two slow waves that do not agree.
    const swell = 0.5 + 0.3 * Math.sin(t * 0.31) + 0.2 * Math.sin(t * 0.83 + 1), clear = smooth(0.04, 0.72, s);
    this.level.to(lerp(0.10 + 0.34 * swell, 1, clear), now, 0.15);
    this.clear.to(lerp(1100 + 900 * swell, 5200, clear), now, 0.2);
    this.noise.to(lerp(0.60 - 0.16 * swell, 0.035, clear ** 0.7), now, 0.2);
    const lost = 1150 + 620 * Math.sin(t * 0.137) + 330 * Math.sin(t * 0.41) + 90 * Math.sin(t * 1.9), found = near ? near.own * (near.own < 500 ? 2 : 1) : lost;
    this.whistle.pitch.to(lerp(lost, found, smooth(0.05, 0.4, s)) * cents(4 * Math.sin(t * 31)), now, 0.08);
    this.whistle.level.to(0.026 * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.23))) * (1 - smooth(0.35, 0.7, s)), now, 0.2);

    while (this.next < now + AHEAD) {
      this.#play(this.step, near);
      this.step = (this.step + 1) % (BARS * BAR);
      this.next += THIRD;
    }
  }

  #play(step, near) {
    const { r, next, strength: s } = this, at = step % BAR, bar = Math.floor(step / BAR), part = Math.floor(bar / 8), when = next + r.range(0, 0.012), sag = cents(7 * Math.sin(this.next * 0.9) - 6);
    if (at === 0) this.bent = near && s > 0.16 ? near : null; // the harmony only ever changes with a bar
    const { bent } = this, halves = HARMONY[bar], chord = bent ?? halves[halves.length > 1 && at >= 6 ? 1 : 0];
    const note = (name, root, f, gain, delay = 0, slide = 0) => {
      const rate = f / root * sag, source = this.hit(name, when + delay, gain, rate, 0, this.band);
      if (source && slide) {
        source.playbackRate.setValueAtTime(rate * slide, when + delay);
        source.playbackRate.setTargetAtTime(rate, when + delay + 0.02, 0.055);
      }
    };
    // the steel guitar, which never goes to a note without touching the one it comes from
    const sung = MELODY[part].find(n => n.step === step - part * 8 * BAR);
    if (sung && r() > (bent ? 0.1 : 0.04)) {
      const f = bent ? nearest(bent.every, sung.hz) : sung.hz, i = f < 490 ? 0 : f < 690 ? 1 : 2, from = this.last ? clamp(this.last / f, 0.84, 1.19) : 0.94;
      note(`radio.steel.${i}`, STEEL[i], f, r.range(0.75, 1) * (sung.last - sung.step < 2 ? 0.7 : 1), 0, from === 1 ? 0.944 : from);
      this.last = f;
    }
    // the vibraphone rolls a chord on two and four
    if (at === 3 || at === 9) chord.notes.map((f, i) => (bent && (bar + (at > 6)) % 3 > i ? 2 * f : f)).sort((a, b) => a - b).forEach((f, i) => note('radio.vibe', VIBE, f, 0.42 * r.range(0.8, 1.1), 0.045 * i));
    if (at === 0 || at === 6) note('radio.bass', BASS, at && (bent || halves.length < 2) ? chord.bass * (chord.bass > 110 ? 0.75 : 1.5) : chord.bass, 0.75 * r.range(0.85, 1.1));
    if (at % 3 === 0) this.hit(`radio.brush.${at % 6 ? 2 : r.int(0, 1)}`, when, r.range(0.7, 1.1), r.range(0.95, 1.05), 0, this.band);
    if (bent) for (const stroke of bent.strokes) if (Math.floor(stroke) === at) { // and somebody who was not in the band until now
      note('radio.vibe', VIBE, bent.own * (bent.own > 700 ? 0.5 : 1) * 2, (stroke ? 0.5 : 0.8) * smooth(0.1, 0.5, s), stroke % 1 * THIRD);
    }
  }

  stop(at) {
    if (this.gone) return;
    super.stop(at);
    const { engine } = this, now = engine.ctx.currentTime;
    this.close.jump(0, now, Math.max(0.02, (at - now) * 0.7));
    this.level.jump(0, now, Math.max(0.02, (at - now) * 0.7));
    engine.later(at + 0.3, () => engine.release(this.nodes)); // notes that are still ringing have nowhere to go, and end by themselves
  }
}
