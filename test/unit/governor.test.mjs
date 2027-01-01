// The governor against made-up computers: it must settle quickly, stay there, and give way when something else eats the time.
import { Governor } from '../../src/core/governor.js';
const COST = [.34, .44, .58, .73, .90, 1.11, 1.4, 1.8];      // proportions measured at 1920 x 1080 on software graphics
let cap = 0;      // frames never shorter than this many milliseconds, whatever is drawn
let fail = 0; const ok = (c, ...m) => { if (!c) { fail++; console.log('FAIL', ...m); } };
/** speed: milliseconds a picture of cost 1 takes; hz: refresh rate; load(t): extra factor */
function run(speed, hz, seconds, load = () => 1, start = 4, mode = 'auto') {
  const g = new Governor(() => { changes.push([t, g.step]); }, start), changes = []; let t = 0, late = 0, frames = 0, seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; if (mode !== 'auto') g.setMode(mode); else g.set(start);
  while (t < seconds) { const ms = speed * COST[g.step] * load(t) * (.92 + .16 * rnd()), frame = Math.max(1, Math.ceil(Math.max(ms, cap) / (1000 / hz) - .02)) / hz * (1 + .03 * (rnd() - .5)); t += frame; frames++; if (frame > 1.5 / 60 && t > 8) late++; g.sample(frame); }
  return { step: g.step, changes: changes.length - 1, last: changes.at(-1)[0], late: late / frames, fps: frames / t };
}
for (const [name, speed, hz, want] of [['big graphics card, 60 Hz', 4, 60, [7, 7]], ['big graphics card, 144 Hz', 4, 144, [6, 7]], ['good laptop', 11, 60, [5, 6]], ['ordinary laptop', 18, 60, [3, 4]], ['old laptop', 32, 60, [1, 2]], ['office computer', 48, 60, [0, 1]], ['hopeless', 200, 60, [0, 0]]]) {
  const r = run(speed, hz, 240); console.log(name.padEnd(26), 'step', r.step, 'after', r.changes, 'changes, last at', r.last.toFixed(0) + 's,', r.fps.toFixed(0), 'fps, late', (r.late * 100).toFixed(1) + '%'); ok(r.step >= want[0] - 1 && r.step <= want[1], name, 'ends at', r.step); ok(r.changes < 12, name, 'keeps changing', r.changes);
}
const dip = run(11, 60, 200, t => t > 60 && t < 100 ? 1.9 : 1); console.log('forty busy seconds: ends at', dip.step, 'after', dip.changes, 'changes'); ok(dip.step >= 4, 'does not recover', dip.step);
for (const [name, hz, ms] of [['power saver at 30 fps', 60, 33], ['48 Hz panel', 48, 0], ['40 Hz panel', 40, 0], ['30 Hz screen', 30, 0]]) { cap = ms; const r = run(6, hz, 240); cap = 0; console.log(name.padEnd(26), 'step', r.step, 'after', r.changes, 'changes, last at', r.last.toFixed(0) + 's,', r.fps.toFixed(0), 'fps'); ok(r.step >= 4, name, 'loses quality for nothing', r.step); ok(r.last < 20, name, 'keeps changing', r.last); }
const fixed = run(18, 60, 60, () => 1, 4, 'ultra'); ok(fixed.step === 7, 'a chosen tier is left alone', fixed.step); const kept = run(40, 60, 60, () => 1, 4, 'high'); ok(kept.step >= 5, 'a chosen tier only loses resolution', kept.step);
console.log(fail ? fail + ' failures' : 'governor ok'); process.exit(fail ? 1 : 0);
