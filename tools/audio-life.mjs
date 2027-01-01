// Behaviour of the sound engine rather than its sound: starting, stopping, surviving without audio, and not leaking.
//   node tools/audio-life.mjs [minutes of simulated play, default 12]
// Ends with 1 if anything is not as it should be.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const minutes = Math.max(4, +(process.argv[2] ?? 12));
const server = await serve();
const browser = await chromium.launch({ args: ['--mute-audio'] }); // autoplay is blocked, as for a real visitor
const page = await browser.newPage();
const complaints = [];
page.on('console', m => m.type() === 'error' && complaints.push(m.text()));
page.on('pageerror', e => complaints.push(e.stack ?? e.message));
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(ok ? 'ok  ' : 'FAIL', name, detail);
};

// --- no AudioContext at all --------------------------------------------------------------------------------------------------
async function withoutSound() {
  const got = await page.evaluate(async () => {
    const { AudioContext } = window;
    window.AudioContext = window.webkitAudioContext = undefined;
    const e = new bench.AudioEngine({ getAsset: () => Promise.reject(new Error('offline')) }), captions = [];
    e.on('caption', c => captions.push(c.text));
    const unlocked = await e.unlock(), pos = { x: 0, y: 1, z: 0 };
    e.loop('m', 'machine', { pos }).set({ gain: 0.5 });
    const said = e.announce({ stage: 2 }), marks = e.play('insert', { id: 1 });
    e.footstep({ surface: 'metal' });
    e.npcStep(pos);
    e.play('headphones', { id: 3 }).stop();
    const state = {
      stage: 2,
      space: 'hub',
      machine: { pos, dist: 2, inserted: 1 },
      tubes: [{ pos, level: 1, failing: true }],
      crystal: { id: 1, pos, strength: 0.7 },
    };
    for (let i = 0; i < 300; i++) e.update(0.1, state);
    const clocks = [e.beat, e.breath], spoken = [], call = e.call('call_0', { pos });
    e.on('caption', c => c.kind === 'phone' && spoken.push(c.text));
    for (let i = 0; i < 120; i++) e.update(0.1, state);
    e.hangUp();
    const hers = [], scene = e.play('forbidden', { from: 'dark' });
    e.on('caption', c => hers.push({ ...c, at }));
    let at = 0;
    for (; at < 15; at += 0.1) e.update(0.1, state);
    const dead = e.announce({ id: 'rows' }) === null && e.call('call_0', { pos }) === null;
    e.loop('f', 'field', { gain: 1 }).set({ gain: 0.5, tree: 1 });
    e.play('fieldWake');
    for (let i = 0; i < 30; i++) e.update(0.1, { space: 'field' });
    e.reset();
    const back = e.announce({ id: 'rows', force: true }) !== null;
    await e.suspend();
    await e.resume();
    e.dispose();
    e.update(0.1, {});
    window.AudioContext = AudioContext;
    return { unlocked, said, marks, captions, clocks, heard: spoken.join(' ') === call.text, hers, scene, dead, back };
  });
  check('without WebAudio unlock() resolves to false', got.unlocked === false);
  check('without WebAudio announcements still produce captions', got.captions[0] === got.said.text, got.captions[0]);
  check('without WebAudio play() still returns its timing', got.marks.bloom === 2.12 && got.marks.duration === 8);
  check('without WebAudio there is no beat to follow', got.clocks.every(v => v === null));
  check('without WebAudio a call is still spoken, sentence by sentence', got.heard);
  check('without WebAudio she still says it, and then nobody says anything', got.hers.length === 1 && got.hers[0].text === 'You did the forbidden…' && Math.abs(got.hers[0].at - got.scene.say) < 0.2 && got.dead && got.back,
    `${got.hers.map(c => `"${c.text}" at ${c.at.toFixed(1)} s`)}`);
}

// --- a real context, unlocked by a real click, with calls made before, during and after -----------------------------------------
async function lifeCycle() {
  await page.evaluate(() => {
    const e = (window.e = new bench.AudioEngine({ getAsset: async path => (await fetch(`../assets/${path}`)).arrayBuffer() }));
    e.loop('early', 'carousel', { pos: { x: 2, y: 0, z: 0 } });
    e.play('uiHover');
    const b = document.createElement('button');
    b.id = 'go';
    b.style.cssText = 'position:fixed;inset:0;z-index:9';
    b.onclick = () => (window.unlocked = Promise.all([e.unlock(), e.unlock()]).then(async both => [...both, await e.unlock()]));
    document.body.append(b);
  });
  await page.click('#go');
  const got = await page.evaluate(async () => {
    const results = await unlocked, { ctx } = e, got = { results };
    const frames = n => {
      for (let i = 0; i < n; i++) e.update(1 / 60, { space: 'concourse', stage: 0 });
    };
    const hide = value => {
      Object.defineProperty(document, 'hidden', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    let from = ctx.currentTime;
    frames(5);
    await bench.sleep(400);
    frames(5);
    got.ran = ctx.currentTime - from;
    got.early = e.loops.get('early').spot !== null;

    await e.suspend();
    got.paused = ctx.state;
    from = ctx.currentTime;
    await bench.sleep(250);
    got.still = ctx.currentTime - from;
    await e.resume();
    got.again = ctx.state;

    const undecided = e.suspend(); // and thinking better of it at once
    await e.resume();
    await undecided;
    got.undecided = ctx.state;

    hide(true);
    await bench.sleep(300);
    got.hidden = ctx.state;
    hide(false);
    await bench.sleep(300);
    got.back = ctx.state;
    e.suspend();
    hide(true);
    hide(false);
    await bench.sleep(300);
    got.stillPaused = ctx.state;
    await e.resume();

    await ctx.suspend(); // not by us: a telephone call, the operating system. Meanwhile the player walks on
    for (let i = 0; i < 100; i++) e.footstep();
    got.waiting = e.shots;
    for (let i = 0; i < 25 && ctx.state !== 'running'; i++) {
      e.update(0.1, {});
      await bench.sleep(10);
    }
    await bench.sleep(100);
    got.recovered = ctx.state;

    e.dispose();
    e.dispose();
    await bench.sleep(50);
    e.update(0.1, {});
    e.footstep({});
    got.closed = ctx.state;
    got.after = await e.unlock();
    document.getElementById('go').remove();
    return got;
  });
  check('three calls to unlock(), two of them at once, all succeed', got.results.length === 3 && got.results.every(v => v === true));
  check('time runs after a click', got.ran > 0.2, `${got.ran.toFixed(2)} s`);
  check('a loop asked for before the click is heard after it', got.early);
  check('suspend() stops the clock, resume() starts it', got.paused === 'suspended' && got.still === 0 && got.again === 'running');
  check('suspend() and resume() at once end up running', got.undecided === 'running');
  check('a hidden tab falls silent and comes back', got.hidden === 'suspended' && got.back === 'running');
  check('coming back to a paused game leaves it paused', got.stillPaused === 'suspended');
  check('a clock that was stopped by somebody else is started again', got.recovered === 'running');
  check('and what was started in the meantime has not piled up', got.waiting <= 8, `${got.waiting} sounds waiting after 100 steps`);
  check('dispose() closes the context, twice is fine, later calls are harmless', got.closed === 'closed' && got.after === false);
}

// --- stopping: a telephone is picked up in mid-ring; a new run begins in the middle of the ending of the last one ----------------
async function silence() {
  const got = await page.evaluate(async () => {
    const pos = { x: 0, y: 1, z: -2 };
    const most = ({ L, R }, from, to, of) => {
      let top = 0;
      for (let i = Math.round(from * 48000); i < to * 48000; i++) top = Math.max(top, of(L, i), of(R, i));
      return top;
    };
    const level = (x, i) => Math.abs(x[i]), jump = (x, i) => Math.abs(x[i] - x[i - 1]);
    let ring, before, after, pads, parts;

    const phone = await bench.render({
      seconds: 3, solo: ['tone'],
      frame(e, s, t, i) {
        if (i === 6) ring = e.shot('phone', { pos, group: 'tone', wet: 0 });
        if (i !== 30) return;
        ring.stop();
        ring.stop();
      },
    });
    const ending = await bench.render({
      seconds: 20, solo: ['tone', 'voice'], state: { stage: 5, machine: { pos, dist: 2, inserted: 4 } },
      frame(e, s, t, i) {
        if (i === 29) before = e.live;
        if (i === 30) {
          e.play('insert', { id: 4 });
          s.machine.inserted = 5;
        }
        if (i === 270) e.play('surge');
        if (i === 720) {
          e.play('portalOpen', { pos });
          e.play('portalEnter');
        }
        if (i === 780) {
          e.reset();
          s.stage = s.machine.inserted = 0;
        }
        if (i === 1140) after = e.live;
      },
    });
    await bench.render({
      seconds: 11, solo: ['tone'], state: { stage: 2, machine: { pos, dist: 2, inserted: 0 } },
      frame(e, s, t, i) {
        const { player } = e.loop('m', 'machine', { pos });
        if (i === 30) for (const id of [0, 1]) {
          e.play('insert', { id });
          s.machine.inserted++;
        }
        if (i === 480) pads = player.pads.size;
        if (i === 500) s.stage = s.machine.inserted = 0;
        if (i === 600) parts = player.pads.size + player.parts.size;
      },
    });
    return {
      ringing: most(phone, 0.2, 0.5, level), stopped: most(phone, 0.56, 3, level),
      usual: most(phone, 0.2, 0.5, jump), cut: most(phone, 0.5, 0.56, jump),
      loud: most(ending, 12, 13, level), silent: most(ending, 18, 20, level),
      before, after, pads, parts,
    };
  });
  check('a one-shot can be stopped, without a click', got.ringing > 0.01 && got.stopped < got.ringing * 0.02 && got.cut <= got.usual,
    `peak ${got.ringing.toFixed(3)} ringing, ${got.stopped.toFixed(5)} after stop()`);
  check('a new run silences the ending of the last one', got.loud > 0.1 && got.silent < 0.003 && got.after <= got.before + 4,
    `peak ${got.loud.toFixed(3)} before, ${got.silent.toFixed(5)} after; ${got.before} nodes at the start, ${got.after} after`);
  check('the Machine forgets the chord of the last run', got.pads === 2 && got.parts <= 2, `${got.pads} notes, then ${got.parts} parts left`);
}

// --- a telephone is hung up at any moment, waits behind the pause menu, and leaves nothing running; so do the headphones -----------------
async function heldToTheEar() {
  const got = await page.evaluate(async () => {
    const quiet = e => (e.pa.wait = e.farIn = 1e9), pos = { x: 0.3, y: 1.2, z: -1 }, moments = [64, 70, 100, 140, 150, 200, 330], nodes = [];
    const loudest = ({ L, R }, from, to) => {
      let top = 0;
      for (let i = Math.round(from * 48000); i < to * 48000; i++) top = Math.max(top, Math.abs(L[i]), Math.abs(R[i]));
      return top;
    };
    await bench.render({
      seconds: 8 * moments.length, solo: ['tone'],
      frame(e, s, t, i) {
        quiet(e);
        const k = Math.floor(i / 480), at = i % 480;
        if (at === 60) e.call('call_0', { pos });
        if (at === moments[k]) e.hangUp();
        if (at === 59 || at === 478) nodes.push(e.live);
      },
    });
    const waiting = await bench.render({
      seconds: 18, solo: [],
      frame(e, s, t, i) {
        quiet(e);
        if (i === 30) e.call('call_0');
        s.paused = t > 5 && t < 9;
      },
    });
    let worn, after;
    const headphones = await bench.render({
      seconds: 16, solo: [],
      frame(e, s, t, i) {
        quiet(e);
        if (i === 29) after = -e.live;
        if (i === 30) e.play('headphones', { id: 2 });
        if (i === 660) worn = e.play('headphones', { id: 1 });
        if (i === 750) worn.stop(0.2);
        if (i === 940) after += e.live;
      },
    });
    return { nodes, sentences: waiting.captions.length, last: waiting.captions.at(-1)?.at, paused: loudest(waiting, 5.3, 8.9), resumed: loudest(waiting, 9.1, 12),
      ran: loudest(headphones, 1, 9), over: loudest(headphones, 9.7, 10.9), stopped: loudest(headphones, 13, 16), after };
  });
  check('hanging up at any moment leaves nothing running', got.nodes.every(n => n === got.nodes[0]), `${got.nodes[0]} nodes, and ${[...new Set(got.nodes)].join(', ')} afterwards`);
  check('whoever calls waits behind the pause menu, and then goes on', got.sentences === 3 && got.last > 12 && got.paused < 1e-4 && got.resumed > 0.05,
    `peak ${got.paused.toFixed(5)} while paused, ${got.resumed.toFixed(3)} after it`);
  check('headphones run down by themselves, and can be taken off', got.ran > 0.05 && got.over < 1e-4 && got.stopped < 1e-4 && got.after === 0);
}

// --- the picture gets stuck for eight seconds: what was missed must not all come at the end ------------------------------------------
async function stuck() {
  const got = await page.evaluate(async () => {
    const pos = { x: 0, y: 1.5, z: -1.2 }, near = id => ({ crystal: { id, pos, dist: 1, strength: 0.8 } });
    const peak = ({ L, R }, from, to) => {
      let top = 0;
      for (let i = Math.round(from * 48000); i < to * 48000; i++) top = Math.max(top, Math.abs(L[i]), Math.abs(R[i]));
      return top;
    };
    const cases = {
      heart: { state: near(1) }, bells: { state: near(4) }, breath: { state: { stamina: 0.05 }, solo: ['body'] },
      machine: { loop: 'machine' }, piano: { loop: 'piano' }, home: { loop: 'home' },
    };
    const rise = {};
    for (const [name, { state, loop, solo = ['tone'] }] of Object.entries(cases)) {
      const r = await bench.render({
        seconds: 24, solo, state,
        frame(e, s, t) {
          if (loop) e.loop('x', loop, { pos });
          return t < 10 || t > 18;
        },
      });
      rise[name] = peak(r, 18, 21) / peak(r, 2, 10);
    }
    return rise;
  });
  check('nothing piles up while the picture is stuck', Object.values(got).every(k => k < 1.35),
    `loudest moment after it, against before: ${Object.entries(got).map(([name, k]) => `${name} ${k.toFixed(2)}`).join(', ')}`);
}

// --- pictures can follow the heart of crystal 1 and the breath of crystal 2 --------------------------------------------------------
async function inTime() {
  const got = await page.evaluate(async () => {
    const near = id => ({ seconds: 14, solo: ['tone'], state: { crystal: { id, pos: { x: 0, y: 1.6, z: -1 }, dist: 1, strength: 0.8 } } });
    const beats = [], swells = [];
    let last = 99;
    const heart = await bench.render({
      ...near(1),
      frame(e, s, t) {
        if (e.beat === null) return;
        if (e.beat < last && t > 2) beats.push(t - e.beat);
        last = e.beat;
      },
    });
    const reed = await bench.render({
      ...near(2),
      frame(e, s, t) {
        if (e.breath !== null) swells[0] ??= t - e.breath % 6.2;
      },
    });
    const power = (x, from, to) => {
      let sum = 0;
      for (let i = Math.round(from * 48000); i < to * 48000; i++) sum += x[i] * x[i];
      return Math.sqrt(sum / (to - from) / 48000);
    };
    return {
      gaps: beats.slice(1).map((b, i) => b - beats[i]),
      attack: beats.map(at => power(heart.L, at + 0.01, at + 0.06) / power(heart.L, at - 0.06, at - 0.01)), // loud after, quiet before
      held: power(reed.L, swells[0] + 6.2 + 1, swells[0] + 6.2 + 2), // breathing in …
      turn: power(reed.L, swells[0] + 6.2 - 0.1, swells[0] + 6.2 + 0.2), // … and the moment between two breaths
    };
  });
  const apart = got.gaps.slice(0, 5).map(g => g.toFixed(2)).join(' '), rise = Math.min(...got.attack);
  check('beat tells when the heart strikes', got.gaps.length > 8 && rise > 2.5 && got.gaps.every(g => g > 0.7 && g < 0.85),
    `${got.gaps.length + 1} beats, ${apart} … s apart, at least ${rise.toFixed(1)} times louder after than before`);
  check('breath tells when the reed breathes in', got.held > 2 * got.turn, `${(got.held / got.turn).toFixed(1)} times louder in mid-breath`);
}

// --- somebody sells them: the building falls silent and stays so, the film tears, the field has nothing of the terminal in it, and a new run
//     has everything again ----------------------------------------------------------------------------------------------------------------
async function sold() {
  const got = await page.evaluate(async () => {
    const pos = { x: 2, y: 1.2, z: -2 }, HUSH = 8, WAKE = HUSH + 15, AGAIN = WAKE + 22, refused = [], seen = [], nodes = {};
    const play = solo => bench.render({
      seconds: AGAIN + 30, solo, seed: 5,
      state: { space: 'hub', stage: 3, carried: 3, sold: 0, tubes: [{ pos: { x: 1, y: 5, z: 2 }, level: 1, failing: true }], machine: { pos, dist: 3, inserted: 0 }, crystal: { id: 4, pos, dist: 3, strength: 0.5 } },
      async frame(e, s, t, i) {
        const is = at => i === Math.round(at * 60);
        if (is(0)) {
          e.setReverb('hub', true);
          if (solo) e.atEar.disconnect(); // that is her, and she does not belong to the building
        }
        e.pa.wait = t < HUSH + 4 || t > AGAIN ? 99 : 0; // somebody very much wants to say something in the meantime
        // the game goes on telling everything it always tells
        e.loop('m', 'machine', { pos });
        e.loop('c', 'carousel', { pos });
        e.loop('bag', 'rollerbag', { pos });
        if (i % 30 === 0) e.npcStep(pos);
        if (i % 97 === 0) e.play('flap', { count: 40, pos });
        if (is(6)) nodes.before = e.live;
        if (is(HUSH - 1)) e.call('call_light', { pos });
        for (let n = 0; n < 3; n++) if (is(1 + n)) {
          e.play('sell', { id: n, n, of: 3, pos });
          s.carried--;
          s.sold++;
        }
        if (is(HUSH)) e.play('forbidden', { from: 'dark' });
        if (t > HUSH && t < AGAIN && i % 60 === 0) refused.push(e.announce({ id: 'rows', force: true }), e.call('call_0', { pos }));
        if (e.sinceHush !== null) seen.push(t - HUSH - e.sinceHush);
        if (is(HUSH + 3)) nodes.running = e.stats().running;
        if (is(HUSH + 14)) nodes.dark = e.live;
        if (t >= WAKE && t < AGAIN) {
          s.space = 'field';
          s.time = t;
          e.loop('field', 'field', { gain: 0 }).set({ gain: Math.min(1, (t - WAKE) / 4), tree: 0.4 });
          if (is(WAKE + 0.35)) e.play('fieldWake');
          if (t > WAKE + 11 && i % 32 === 0) e.footstep({ surface: 'grass' });
        }
        if (is(AGAIN)) {
          e.reset();
          Object.assign(s, { space: 'hub', stage: 0, carried: 0, sold: 0 });
        }
        if (is(AGAIN + 24)) {
          nodes.after = e.live;
          nodes.loops = [...e.loops.keys()].join();
        }
      },
    });
    const loudest = ({ L, R }, from, to) => {
      let top = 0;
      for (let i = Math.round(from * 48000); i < to * 48000; i++) top = Math.max(top, Math.abs(L[i]), Math.abs(R[i]));
      return top;
    };
    const all = await play(null), building = await play(['air', 'set', 'voice']), { say, cut, end } = { say: 10.6, cut: 13.1, end: 14.6 };
    return {
      hum: loudest(building, HUSH - 2, HUSH - 1.2), hushed: loudest(building, HUSH + 5.5, AGAIN), back: loudest(building, AGAIN + 4, AGAIN + 20),
      she: loudest(all, HUSH + say, HUSH + say + 1.6), torn: loudest(all, HUSH + cut + 0.03, HUSH + end), field: loudest(all, WAKE + 5, WAKE + 9), captions: all.captions.filter(c => c.kind === 'her'), phone: all.captions.filter(c => c.kind === 'phone' && c.at > HUSH).length,
      refused: refused.every(v => v === null), nodes, drift: Math.max(...seen.map(Math.abs)), HUSH, peak: loudest(all, 0, AGAIN),
    };
  });
  check('from the hush on nothing of the terminal is heard, whatever the game goes on telling', got.hum > 0.02 && got.hushed < 1e-4 && got.refused && got.phone === 0 && got.nodes.running === 0, `peak ${got.hum.toFixed(3)} before, ${got.hushed.toFixed(6)} after, ${got.nodes.running} loops running`);
  check('she says it, once, when she should', got.captions.length === 1 && got.captions[0].text === 'You did the forbidden…' && Math.abs(got.captions[0].at - got.HUSH - 10.6) < 0.05 && got.she > 0.08, `at ${(got.captions[0]?.at - got.HUSH).toFixed(2)} s, peak ${got.she.toFixed(3)}`);
  check('after the cut there is nothing, to the last digit', got.torn < 1e-7, `peak ${got.torn.toExponential(1)}`);
  check('the picture can keep to it', got.drift < 0.04, `${(got.drift * 1000).toFixed(0)} ms apart at most`);
  check('in the field one hears the field', got.field > 0.01 && got.peak < 0.97, `peak ${got.field.toFixed(3)}`);
  check('a new run has its building back, and leaves nothing of the field', got.back > got.hum * 0.5 && got.nodes.after <= got.nodes.before + 30 && got.nodes.dark < 60 && !got.nodes.loops.includes('field'),
    `peak ${got.back.toFixed(3)}; ${got.nodes.before} nodes before, ${got.nodes.dark} in the dark, ${got.nodes.after} in the new run`);
}

// --- somebody drives the car: gets in, drives, blows the horn, stands behind the pause menu, gets out, and sells what they have found. Then the same
//     with a run that is over in the middle of it ------------------------------------------------------------------------------------------------
async function driven() {
  const got = await page.evaluate(async () => {
    const IN = 8, GO = 11, OUT = 50, SELL = 62, pos = { x: 0, y: 0.6, z: 0 }, machine = { x: 2, y: 1.2, z: -3 }, nodes = {}, out = { nodes };
    const loudest = ({ L, R }, from, to) => {
      let top = 0;
      for (let i = Math.round(from * 48000); i < to * 48000; i++) top = Math.max(top, Math.abs(L[i]), Math.abs(R[i]));
      return top;
    };
    const wheel = (e, t, inside = 1) => {
      const speed = Math.min(8.5, (t - GO) * 2), rpm = t < GO ? 850 : 850 + speed * 250;
      e.loop('car', 'car', { pos }).set({ rpm, load: t > GO ? 0.5 : 0, speed: Math.max(0, speed), slip: t > 30 && t < 31 ? 0.7 : 0, surface: t < 34 ? 'terrazzo' : 'carpet', inside, gain: 1 });
      e.loop('radio', 'radio', { pos }).set({ inside, crystal: t > 20 && t < 36 ? { id: 3, strength: 0.8 } : null });
    };
    const play = solo => bench.render({
      seconds: SELL + 26, solo, seed: 11, options: { autoStage: false }, state: { machine: { pos: machine, dist: 3, inserted: 0 }, stage: 2, carried: 0, sold: 0 },
      frame(e, s, t, i) {
        const is = at => i === Math.round(at * 60), at = t > OUT + 1 ? { x: 1.3, y: 1.62, z: 0 } : { x: 0, y: 1.1, z: 0 };
        e.setListener(at, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
        e.loop('m', 'machine', { pos: machine });
        e.loop('c', 'carousel', { pos: { x: 3, y: 0, z: 2 } });
        e.pa.wait = 99;
        if (i === 0) e.atEar.disconnect(); // she belongs to neither
        if (is(OUT)) s.carried = 2;
        s.driving = t > IN && t < OUT;
        if (is(IN - 1)) nodes.before = e.live;
        if (is(IN)) e.play('carDoor', { open: true, pos });
        if (is(IN + 1)) e.play('carDoor', { open: false, pos });
        if (is(IN + 1.4)) out.marks = e.play('carStart', { pos });
        if (t > IN + 1 && t < OUT) wheel(e, t, Math.min(1, t - IN - 1));
        if (is(24)) out.horn = e.play('carHorn', { pos });
        if (is(25)) out.horn.stop();
        if (is(26)) e.play('carBump', { pos, strength: 1 });
        if (is(30) || is(31)) e.play('carHandbrake', { pos, on: is(30) });
        if (t > 27 && t < 27.9 && i % 15 === 0) { // one's own feet, which are on the pedals
          const was = e.shots;
          e.footstep();
          out.steps = (out.steps ?? 0) + e.shots - was;
        }
        if (is(40)) { // pause menu: everything of the car is taken away, and comes back
          nodes.driving = e.live;
          e.loop('car', 'car').stop(0.1);
          e.loop('radio', 'radio').stop(0.1);
        }
        if (is(49)) nodes.still = e.live;
        if (is(OUT)) {
          e.play('carStop', { pos });
          e.play('carDoor', { open: true, pos });
          e.loop('car', 'car').stop(0.4);
          e.loop('radio', 'radio').stop(0.3);
        }
        if (is(SELL - 1)) nodes.after = e.live;
        for (const n of [0, 1]) if (is(SELL + n)) {
          e.play('sell', { id: n, n, of: 2, pos: machine });
          s.carried--;
          s.sold++;
        }
        if (is(SELL + 4)) e.play('forbidden', { from: 'dark' });
        if (is(SELL + 20)) out.cabin = e.cabin;
      },
    });
    const car = await play(['car']), building = await play(['air', 'set', 'voice']);
    Object.assign(out, {
      crank: loudest(car, IN + 1.5, IN + 2.2), drive: loudest(car, 35, 39), again: loudest(car, 41, 49), parked: loudest(car, OUT + 6, SELL + 25),
      open: loudest(building, 2, IN), glass: loudest(building, 14, 22), back: loudest(building, OUT + 4, SELL - 1), hushed: loudest(building, SELL + 9, SELL + 13),
      captions: car.captions.filter(c => c.id?.startsWith('car_')).map(c => [c.id, c.at]),
    });
    // a new run, a hush and the field in the middle of it, and nobody who takes the loops away
    for (const end of ['reset', 'hush', 'field']) {
      const left = {}, r = await bench.render({
        seconds: 24, solo: ['car'],
        frame(e, s, t, i) {
          s.driving = t < 14;
          if (t > 1 && t < 14) wheel(e, t + 10);
          if (i === 780) out.stuck = e.play('carHorn', { pos });
          if (i === 840) {
            if (end === 'field') s.space = 'field';
            else e[end]();
            s.driving = false;
          }
          if (i === 1380) Object.assign(left, { cabin: e.cabin, running: ['car', 'radio'].filter(id => e.loops.get(id)?.spot).length });
        },
      });
      out[end] = { ...left, before: loudest(r, 10, 13), after: loudest(r, 18, 24) };
    }
    return out;
  });
  const { nodes } = got;
  check('the car starts, is heard, and is silent once it is parked', got.marks.catch > 0.5 && got.crank > 0.02 && got.drive > 0.05 && got.drive < 0.9 && got.parked < 2e-4, `peak ${got.crank.toFixed(3)} on the starter, ${got.drive.toFixed(3)} on the way, ${got.parked.toFixed(6)} afterwards`);
  check('taken away and started again it sounds as before', Math.abs(Math.log2(got.again / got.drive)) < 0.8 && nodes.still <= nodes.driving + 12, `peak ${got.again.toFixed(3)}; ${nodes.driving} nodes, then ${nodes.still}`);
  check('the building is behind glass, and comes back', got.glass < got.open * 0.6 && got.back > got.open * 0.7, `peak ${got.open.toFixed(3)} before, ${got.glass.toFixed(3)} inside, ${got.back.toFixed(3)} after`);
  check('who drives has no steps', got.steps === 0);
  check('getting out leaves nothing running', nodes.after <= nodes.before + 10, `${nodes.before} nodes before, ${nodes.driving} at the wheel, ${nodes.after} after`);
  check('and after the sale it is as silent as without a car', got.hushed < 1e-4 && got.cabin === 0);
  check('the owner is asked to continue', got.captions.length === 1 && got.captions[0][0] === 'car_owner' && got.captions[0][1] > 28 && got.captions[0][1] < 40, JSON.stringify(got.captions));
  for (const end of ['reset', 'hush', 'field']) check(`${end} in the middle of a drive ends it`, got[end].before > 0.05 && got[end].after < 2e-4 && got[end].cabin === 0 && got[end].running === 0, `peak ${got[end].before.toFixed(3)}, then ${got[end].after.toFixed(6)}`);
}

// --- who carries two of them is reminded, once, and not before everything else has been said --------------------------------------------
async function reminder() {
  const got = await page.evaluate(() => {
    const { AudioContext } = window;
    window.AudioContext = window.webkitAudioContext = undefined;
    const run = (seed, story) => {
      const e = new bench.AudioEngine({ getAsset: () => Promise.reject(new Error('offline')), seed }), said = [], s = { stage: 0, carried: 0, sold: 0, machine: { pos: { x: 0, y: 1, z: 0 }, dist: 50, inserted: 0 } };
      e.on('caption', c => said.push(c.id));
      for (let t = 0; t < 900; t += 0.1) {
        story(t, s, e);
        e.update(0.1, s);
      }
      return said;
    };
    const keeps = (t, s) => { s.stage = s.carried = t < 60 ? 0 : t < 120 ? 1 : t < 400 ? 2 : 3; }, out = { keeps: [], pays: [], sells: [], silent: [], drives: [] };
    for (let seed = 1; seed <= 6; seed++) {
      out.keeps.push(run(seed, keeps));
      out.pays.push(run(seed, (t, s) => { keeps(t, s); s.carried = Math.min(1, s.stage); s.machine.inserted = s.stage - s.carried; }));
      out.sells.push(run(seed, (t, s) => { keeps(t, s); s.sold = s.stage ? 1 : 0; }));
      out.silent.push(run(seed, (t, s) => { keeps(t, s); delete s.carried; delete s.sold; }));
      out.drives.push(run(seed, (t, s) => { s.driving = t > 40 && t % 120 > 20; }));
    }
    const e = new bench.AudioEngine({ getAsset: () => Promise.reject(new Error('offline')) });
    out.asked = [e.announce({ id: 'forbidden_sale' })?.id, e.announce({ id: 'forbidden_sale' })];
    window.AudioContext = AudioContext;
    return out;
  });
  const count = list => list.filter(id => id === 'forbidden_sale').length;
  check('who keeps two of them is reminded once, after the announcement that counts them', got.keeps.every(l => count(l) === 1 && l.indexOf('forbidden_sale') > l.indexOf('two_collected') && l.includes('two_collected')), got.keeps[0].join(' '));
  const last = list => [list.indexOf('car_owner'), list.indexOf('car_won')];
  check('the car is noticed once, and won once, much later', got.drives.every(l => l.filter(id => id.startsWith('car_')).length === 2 && last(l)[0] >= 0 && last(l)[1] > last(l)[0] + 1) && !got.keeps.flat().some(id => id.startsWith('car_')), got.drives[0].slice(0, 9).join(' '));
  check('who pays, or has sold, is not', [...got.pays, ...got.sells, ...got.silent].every(l => count(l) === 0));
  check('it can be asked for, but not twice', got.asked[0] === 'forbidden_sale' && got.asked[1] === null);
}

/** The wind is written down twice: in GLSL for what one sees, in src/audio/field.js for what one hears. */
function oneWind() {
  const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), seen = read('src/world/field_light.js'), heard = read('src/audio/field.js');
  const wave = (text, name) => text.match(new RegExp(`${name} = \\.5 \\+ \\.5 \\* (.*?), ?(roll|quick)?|${name} = \\.5 \\+ \\.5 \\* (.*?);`))?.[0].replace(/Math\.|, ?(roll|quick)?$|;$/g, '');
  const tree = seen.match(/TREE = \[(.*?), 0, (.*?)\]/), crown = heard.match(/CROWN = \{ x: (.*?), y: .*?, z: (.*?) \}/);
  check('the wind one hears is the wind one sees', ['slow', 'roll'].every(n => wave(seen, n) && wave(seen, n) === wave(heard, n)) && seen.includes('vec2(.86, -.42)') && heard.includes('.hypot(.86, -.42)'), `${wave(seen, 'slow')} | ${wave(heard, 'slow')}`);
  check('and the tree one hears stands where it is seen', tree?.[1] === crown?.[1] && tree?.[2] === crown?.[2], `${tree?.slice(1)} | ${crown?.slice(1)}`);
}

// --- many minutes of play in one go: nodes must come and go, announcements must keep their distance ----------------------------------
async function longPlay() {
  const got = await page.evaluate(async minutes => {
    const FPS = 12, nodes = [], events = [], machine = { x: 300, y: 1, z: -2 }, up = { x: 0, y: 1, z: 0 };
    const spaces = ['concourse', 'hub', 'carpeted', 'bridge', 'tunnel'];
    const r = await bench.render({
      seconds: minutes * 60, fps: FPS, seed: 7, state: { machine: { pos: machine, dist: 99, inserted: 0 } },
      frame(e, s, t, i) {
        const x = 150 + 150 * Math.sin(t * 0.021), moving = t % 40 < 30, cell = Math.round(x / 6) * 6;
        s.speed = moving ? 1.8 : 0;
        s.stamina = 0.6 + 0.4 * Math.cos(t * 0.05);
        s.space = spaces[Math.floor(t / 37) % 5];
        s.frozenCrowd = t % 97 > 90 ? 1 : 0;
        s.machine.dist = Math.abs(machine.x - x);
        s.tubes = [0, 6, -6].map((d, k) => ({ pos: { x: cell + d, y: 5, z: 2.2 }, level: k === 1 && e.r() < 0.2 ? 0 : 1, failing: k === 1 }));
        e.setListener({ x, y: 1.62, z: 0 }, { x: 1, y: 0, z: 0 }, up);

        // Every 110 seconds a crystal: found, taken after 80 of them, given to the Machine after 100.
        const id = Math.floor(t / 110), near = (t % 110) / 80;
        s.crystal = id < 5 && near < 1 ? { id, pos: { x: x + 40 * (1 - near), y: 1, z: 3 }, dist: 40, strength: near ** 2 } : null;
        if (id < 5 && i === (id * 110 + 80) * FPS) {
          e.play('pickup', { id });
          s.stage = id + 1;
          events.push(t);
        }
        if (id < 5 && i === (id * 110 + 100) * FPS) {
          e.play('insert', { id });
          s.machine.inserted = id + 1;
          events.push(t);
        }

        if (moving && i % 6 === 0) e.footstep({ speed: 1.8 });
        if (i % 7 === 0) e.npcStep({ x: x + 5, y: 0, z: 2 });
        e.loop('m', 'machine', { pos: machine });
        e.loop('c', 'carousel', { pos: { x: 80, y: 0, z: 9 } });
        e.loop('p', 'piano', { pos: { x: 200, y: 1, z: 5 } });
        const bag = Math.floor(t / 20);
        e.loop(`bag${bag}`, 'rollerbag', { pos: { x: x + 4, y: 0, z: 3 }, rate: t % 20 < 12 ? 1 : 0 });
        if (i % (20 * FPS) === 0) e.loop(`bag${bag - 1}`, 'rollerbag').stop(0.2);
        if (i % FPS === 0) nodes.push(e.live);
      },
    });
    let peak = 0;
    for (const v of r.L) peak = Math.max(peak, Math.abs(v));
    return { nodes, events, peak, captions: r.captions, stats: r.stats };
  }, minutes);
  const mean = a => a.reduce((sum, v) => sum + v, 0) / a.length, { captions, nodes } = got;
  const early = mean(nodes.slice(60, 180)), late = mean(nodes.slice(-60)), most = Math.max(...nodes);
  check(`${minutes} minutes of play leak no nodes`, late < early * 1.35 + 10 && most < 420,
    `mean ${early.toFixed(0)} early, ${late.toFixed(0)} at the end, ${most} at most`);
  check('the limiter holds', got.peak < 0.97, `peak ${got.peak.toFixed(3)}`);
  const gaps = captions.slice(1).map((c, i) => c.at - captions[i].at - captions[i].seconds);
  check('announcements keep their distance', gaps.every(g => g > 5),
    `${captions.length} in ${minutes} min; silences ${gaps.map(g => g.toFixed(0)).join(' ')} s`);
  const clash = captions.filter(c => got.events.some(t => c.at > t && c.at < t + 7));
  check('and never talk over a crystal', clash.length === 0, clash.map(c => c.id).join(' '));
  console.log('    ', captions.map(c => `${c.at.toFixed(0)}:${c.id}`).join('  '));
  console.log('    ', JSON.stringify(got.stats));
}

try {
  await page.goto(`http://127.0.0.1:${server.port}/test/audio.html`);
  await page.waitForFunction('window.__ready');
  await withoutSound();
  await lifeCycle();
  await silence();
  await heldToTheEar();
  await stuck();
  await inTime();
  oneWind();
  await reminder();
  await driven();
  await sold();
  await longPlay();
  check('no errors in the console', complaints.length === 0, complaints.slice(0, 3).join('\n'));
} catch (e) {
  failed++;
  console.log('FAIL', e.stack);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
