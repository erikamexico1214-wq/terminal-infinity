// The map. What is printed on it has to agree with the building and with the signs, on both piers and however far somebody has walked;
// what it does not know it must not give away; and what somebody has learned is written down once, one thing after the other.
import { readFileSync } from 'node:fs';
import { readTpak } from '../../src/core/tpak.js'; import { World, LANDMARKS } from '../../src/world/world.js'; import { gateLabel } from '../../src/world/lore.js'; import * as say from '../../src/world/messages.js';
import { SHEET, headingOn, onSheet, paintPlan, planOf, pointOn } from '../../src/world/plan.js'; import * as pen from '../../src/ui/pen.js';
let fail = 0; const ok = (c, ...m) => { if (!c && fail++ < 14) console.log('FAIL', ...m); }, near = (a, b, e = 1e-6) => Math.abs(a - b) < e, mod = (a, n) => ((a % n) + n) % n, FIVE = [0, 1, 2, 3, 4];
const building = seed => new World({ library: { modules: new Map(), shared: {} }, shared: { tCells: { value: null } }, seed });

/** A context that draws nothing, notes what is written, and complains about numbers that are none. */
function recorder() {
  const log = { texts: [], calls: 0, depth: 0 }, state = { font: '10px x' }, size = () => parseFloat(/([\d.]+)px/.exec(state.font)[1]);
  const g = new Proxy(state, {
    set(o, k, v) { if (typeof v === 'number') ok(Number.isFinite(v), 'not a number:', k, v); o[k] = v; return true; },
    get(o, k) {
      if (k in o) return o[k]; if (k === 'canvas') return { width: 1160, height: 640 }; if (k === 'measureText') return s => ({ width: [...s].length * size() * .58 });
      if (/^create/.test(k)) return (w, h) => k === 'createImageData' ? { data: new Uint8ClampedArray(w * h * 4) } : { addColorStop() {}, setTransform() {} };
      return (...a) => { log.calls++; if (k === 'save') log.depth++; if (k === 'restore') log.depth--; for (const v of a) if (typeof v === 'number') ok(Number.isFinite(v), 'not a number in', k, a); if (k === 'fillText') log.texts.push({ s: a[0], x: a[1], y: a[2], size: size() }); };
    },
  }); return { g, log };
}

// ---- the edges meet
{
  const w = building(5), a = [0, 0], b = [0, 0];
  for (const [hx, hz] of [[0, 0], [384, 0], [-384, 192], [768, -576]]) { const p = planOf(w, hx + 20, hz + 3); ok(p.hub[0] * 24 === hx && p.hub[1] * 24 === hz, 'another hub', p.hub, hx, hz); ok(onSheet(p, hx, hz).every(v => near(v, 0)), 'the Machine is not in the middle'); }
  for (let n = 0; n < 4000; n++) {
    const x = (Math.sin(n * 12.9898) * 43758.5453 % 1) * 3000, z = (Math.sin(n * 78.233) * 12543.123 % 1) * 2000, p = planOf(w, x, z); onSheet(p, x, z, a); onSheet(p, x + 384, z - 192, b);
    ok(a[0] >= SHEET.x0 && a[0] <= SHEET.x1 && a[1] >= SHEET.z0 && a[1] <= SHEET.z1, 'off the sheet', x, z, a); ok(near(a[0], b[0], 1e-5) && near(a[1], b[1], 1e-5), 'one period away is somewhere else', a, b); ok(mod(a[0] - x, 24) < 1e-5 || mod(a[0] - x, 24) > 24 - 1e-5, 'shifted by part of a hall');
  }
}
// ---- somebody who walks up and down a pier is not handed a new sheet with every step
{
  const w = building(9), count = way => { let n = 0, was = planOf(w, ...way(0)); for (let i = 1; i < 2000; i++) { const p = planOf(w, ...way(i)); if (p !== was) n++; was = p; } return n; }, along = count(i => [i * .5, 0]), over = count(i => [0, -i * .3]);
  ok(count(i => [60 + i * .02, 96 + Math.sin(i * .1) * 9]) === 0, 'a new sheet in the middle of the other pier'); ok(along === 3, 'a thousand metres along a pier are three sheets, not', along); ok(over === 3, 'six hundred metres of bridges are three sheets, not', over);
}

// ---- the print agrees with the building and its signs, wherever one stands
const ANCHORS = {}; for (const n of ['gate_a', 'gate_b', 'gate_inf', 'transit', 'junction', 'hub', ...LANDMARKS]) { const b = readFileSync(new URL(`../../assets/mod/${n}.tpk`, import.meta.url)); ANCHORS[n] = (await readTpak(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))).meta.anchors.filter(a => a.t === 'gate' && a.text === undefined); }
let gates = 0; const arts = new Set();
for (let seed = 1; seed <= 30; seed++) {
  const w = building(seed), sides = new Set(); w.mood = seed % 6;
  for (const [x, z] of [[24, 0], [24, -47], [24, -49], [0, 60], [-70, 96], [150, -96], [400, 190], [-900, -410], [2000, 1290]]) {
    const p = planOf(w, x, z), rz = z - p.hub[1] * 24, [sx, sz] = onSheet(p, x, z); sides.add(rz > 48); ok(p.halls.length === 34, 'halls', p.halls.length); ok(rz >= SHEET.z0 && rz <= SHEET.z1 && Math.abs(x - p.hub[0] * 24) <= 192, 'the sheet of another part of the building', x, z, p.hub);
    // somebody standing in a hall finds on the sheet what is around them
    if (Math.abs(z - Math.round(z / 96) * 96) < 12) { const h = p.halls.find(q => q.cx === Math.round(x / 24) && q.cz === Math.round(z / 24)); ok(h && h.z === (sz > 48 ? 96 : 0) && Math.abs(mod(h.x - sx + 192, 384) - 192) <= 12, `seed ${seed}: the hall at ${x},${z} is not where it is on the sheet`, h, sx, sz); }
    for (const h of p.halls) {
      ok(w.moduleAt(h.cx, h.cz) === h.name, `seed ${seed}: ${h.cx},${h.cz} is a ${w.moduleAt(h.cx, h.cz)}, not a ${h.name}`); ok(h.x === (h.cx - p.hub[0]) * 24 && h.z === (h.cz - p.hub[1]) * 24 && (h.z === 0 || h.z === 96), 'a hall is somewhere else', h); ok(h.flip === (w.turnOf(h.name, h.cx, h.cz) !== 0), 'turned the wrong way', h);
      const signs = ANCHORS[h.name] || []; ok(signs.length === h.labels.length, h.name, 'has', signs.length, 'gates, not', h.labels.length);
      h.labels.forEach((t, n) => { const l = gateLabel({ i: h.cx, row: h.cz / 4, lap: 0, seed, stage: w.mood }, n); ok(l.text === t && (l.art || '') === h.arts[n], `gate ${l.text} is called ${t}`); arts.add(l.art || ''); gates++; });
    }
    ok(p.rooms.length === 5 && p.rooms.every((q, i) => q.id === i), 'rooms', p.rooms); for (const q of p.rooms) { const at = w.locate(LANDMARKS[q.id], x, z), s = onSheet(p, at[0] * 24, at[1] * 24); ok(near(s[0], q.x) && near(s[1], q.z), `seed ${seed}: ${LANDMARKS[q.id]} is at`, s, 'not', q); }
    const m = w.mood; ok(planOf(w, x + .01, z) === p, 'printed again for nothing'); w.mood = m + 1; ok(planOf(w, x, z).key !== p.key, 'the signs have changed and the sheet has not'); w.setSeed(seed + 1000); w.mood = m; ok(planOf(w, x, z).key !== p.key, 'another building, the same sheet'); w.setSeed(seed); w.mood = m;
  }
  ok(sides.size === 2, 'only one of the piers was looked at');
}
// the number stands beside the door its sign hangs over, on the same side of the hall
for (const n of ['gate_a', 'gate_b']) {
  const p = planOf(building(2), 24, 0), h = p.halls.find(q => q.name === n && !q.flip), r = { x: 0, y: 0, w: 1152, h: 576 }, { g, log } = recorder(); paintPlan(g, p, r, { known: [] });
  ANCHORS[n].forEach((a, k) => { const i = a.n ?? k, t = log.texts.find(q => q.s === h.labels[i] && Math.abs(q.x - pointOn(r, h.x + a.p[0], 0)[0]) < 40); ok(t || h.arts[i], 'the number is not printed beside its gate', n, h.labels); if (t) ok(Math.sign(t.y - pointOn(r, 0, h.z)[1]) === Math.sign(a.p[2]), 'the number is on the other side of the hall', n, h.labels[i]); });
}
console.log(`${gates} gate numbers compared, drawn as: ${[...arts].map(a => a || 'plain').join(', ')}`);

// ---- paper: corners, and which way is which
for (const upright of [false, true]) for (const r of [{ x: 10, y: 50, w: 1160, h: 582 }, { x: 0, y: 44, w: 480, h: 716 }]) {
  const xs = [r.x, r.x + r.w], ys = [r.y, r.y + r.h]; for (const [x, z] of [[-192, -48], [192, 144]]) { const p = pointOn(r, x, z, upright); ok(xs.some(v => near(v, p[0], 1e-3)) && ys.some(v => near(v, p[1], 1e-3)), 'a corner is not in a corner', upright, r, p); }
  for (const yaw of [0, .7, 2, -1.2, 3]) { const a = pointOn(r, 10, 2, upright), b = pointOn(r, 10 - Math.sin(yaw) * 2, 2 - Math.cos(yaw) * 2, upright), t = headingOn(yaw, upright), d = Math.hypot(b[0] - a[0], b[1] - a[1]); ok(near(Math.sin(t) * d, b[0] - a[0]) && near(-Math.cos(t) * d, b[1] - a[1]), 'the mark looks another way than it walks', yaw, upright); }
}

// ---- what is not known is not given away
const plain = /^(The machine|Not shown|on this|edition|You are here)$/; let painted = 0;
for (let seed = 1; seed <= 24; seed++) {
  const w = building(seed); w.mood = seed % 5; const p = planOf(w, 24, seed % 3 ? 0 : -60), labels = new Set(p.halls.flatMap(h => h.labels));
  for (const upright of [false, true]) for (const small of [false, true]) for (const known of [[], FIVE.map(() => false), [1, 0, 1, 0, 1].map(Boolean), FIVE.map(() => true)]) {
    const { g, log } = recorder(), r = upright ? { x: 0, y: 0, w: 480, h: 716 } : { x: 0, y: 0, w: 1160, h: 580 }, words = paintPlan(g, p, r, { known, upright, small, here: seed % 2 ? [24, 2] : null }), blanks = log.texts.filter(t => t.s === 'Not shown').length, all = log.texts.map(t => t.s).join(' '); painted++;
    ok(log.depth === 0, 'save and restore do not match', log.depth); ok(blanks === 5 - known.filter(Boolean).length, 'not shown', blanks); for (const b of words) ok(b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1], 'lettering without a size', b);
    for (const i of FIVE) ok(say.PLACES[i].split(' ').every(s => all.includes(s)) === !!known[i] || (i === 4 && !known[i] && !all.includes('Gate')), `${say.PLACES[i]} ${known[i] ? 'has no name' : 'is given away'}`, all.slice(0, 200));
    if (!known.some(Boolean)) for (const t of log.texts) ok(plain.test(t.s) || labels.has(t.s) || [...labels].some(l => l.includes(t.s)) || /^\d$/.test(t.s), 'something else is printed:', t.s);
  }
}
console.log(`${painted} sheets painted`);

// ---- handwriting: every letter that is needed is there, and the same words are always the same writing
{
  const need = new Set(), take = s => { for (const c of s) need.add(c); }; say.PEN.forEach(take); take('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,\'\u2019!?()-\u2013:;&/\u00b0\u221e');
  for (const id of FIVE) for (let key = 0; key < 40; key++) for (const clue of [{ id, dist: 120 }, null]) { const c = { seed: 7, key, turn: key, left: 3, clue, stats: {} }, m = say.magazine(c); say.note(c).pen.forEach(take); say.oldPass(c).pen.forEach(take); take(say.tag(c).pen); say.passport(c).stamps.forEach(s => s.pen && take(s.pen)); if (m.across) { take(m.across[1]); take(m.down[1]); } }
  for (const c of need) { const { g, log } = recorder(); pen.write(g, c, 0, 0, 20, {}); ok(c === ' ' || log.calls > 8, 'cannot write', JSON.stringify(c)); }
  for (const s of say.PEN) for (const seed of [1, 9, 77]) {
    const a = recorder(), b = recorder(), w = pen.write(a.g, s, 0, 0, 20, { seed }); ok(w === pen.write(b.g, s, 0, 0, 20, { seed }) && a.log.calls === b.log.calls, 'written differently the second time', s); ok(near(w, pen.writeWidth(s, 20, { seed }), 1e-9), 'not as wide as was said', s); ok(w > s.length * 6 && w < s.length * 13, 'odd width', s, w);
    let n = 0; for (let t = 0; t < 1; t += .1) { const q = recorder(); pen.write(q.g, s, 0, 0, 20, { seed, from: t, upTo: t + .1 }); n += q.log.calls; } ok(n > a.log.calls * .3, 'bit by bit there is less of it'); for (const align of ['center', 'right']) pen.write(a.g, s, 0, 0, 20, { seed, align });
  }
  for (let seed = 0; seed < 50; seed++) for (const upTo of [0, .01, .5, 1]) { const { g } = recorder(), o = { seed, upTo }; pen.ring(g, 5, 5, 40, 30, o); pen.tick(g, 0, 0, 20, o); pen.cross(g, 0, 0, 20, o); pen.strike(g, 0, 0, 90, 2, o); } console.log(`${need.size} characters can be written`);
}

// ---- the sheet in the hand, without a screen to show it on
const made = []; let wish = null, now = 5000; globalThis.Path2D = class {}; globalThis.requestAnimationFrame = f => { wish = f; return 1; }; globalThis.cancelAnimationFrame = () => { wish = null; };
globalThis.document = { fonts: { size: 8 }, createElement: () => { const r = recorder(), c = { width: 1, height: 1, style: { setProperty() {} }, setAttribute() {}, remove() {}, getContext: () => r.g, log: r.log, hidden: false }; made.push(c); return c; } };
const run = s => { for (let i = 0; i < s * 60; i++) { now += 1000 / 60; const f = wish; wish = null; f?.(now); } }, is = list => FIVE.map(i => list.includes(i));
const { TerminalMap } = await import('../../src/ui/map.js'), heard = [], host = { append() {}, style: { setProperty() {} } }, w = building(11), m = new TerminalMap(host, { sound: n => heard.push(n), reduced: () => false });
const put = (known, taken = [], to = m) => to.set({ plan: planOf(w, 24, 0), me: { x: 24, z: 0, yaw: 1 }, known: is(known), taken: is(taken), trail: [], way: FIVE.map(i => known.includes(i) && !taken.includes(i) ? { dist: 100 + i, bearing: .1 * i } : null) });
const go = (x, z) => { const plan = planOf(w, x, z), q = onSheet(plan, x, z); m.set({ plan, me: { x: q[0], z: q[1], yaw: 0 } }); run(1 / 60); };
for (const [W, H] of [[1280, 720], [740, 342], [390, 664], [2560, 1080], [667, 331], [320, 568]]) {
  m.reset(); heard.length = 0; m.resize(W, H, 2); put([0, 2]); m.raise(true); run(2); ok(m.up && !m.view.hidden && !heard.length && m.ringed[0] === 1 && m.ringed[2] === 1, 'the first map has its rings already', W, H, heard, m.ringed); ok(m.width <= W && m.height <= H * .9, `too large for ${W} x ${H}:`, m.width, m.height);
  // what is learned is written down, one after the other, and crossed out when it has been found
  put([0, 1, 2, 4]); run(.3); ok(m.ringed[1] > 0 && m.ringed[1] < 1 && m.ringed[4] === 0, 'one after the other', m.ringed); run(5); ok(m.ringed[1] === 1 && m.ringed[4] === 1 && m.ringed[3] === 0, 'not all written down', m.ringed); ok(heard.length >= 4 && heard.length <= 12 && heard.every(n => n === 'pen'), 'the pen was heard', heard);
  put([0, 1, 2, 4], [1]); run(1.5); ok(m.ticked[1] === 1 && m.ticked[0] === 0, 'not ticked off', m.ticked); m.raise(false); run(1.5); ok(m.view.hidden, 'does not go down');
  put(FIVE, [1, 3]); run(1); ok(m.ringed[3] === 0, 'written behind one\u2019s back'); m.raise(true); run(.2); ok(m.ringed[3] === 0, 'written before it is up'); run(4); ok(m.ringed[3] === 1 && m.ticked[3] === 1, 'found without a clue, and not on the map', m.ringed, m.ticked); ok(/Ticked off: Duty free, Security/.test(m.words()) && /Baggage claim, 100 m/.test(m.words()), 'words', m.words());
  // printed again while somebody is writing on it: the name that has just come up stays
  const names = () => m.lettered.filter(b => near(b[2] - b[0], m.u, .01)).length; m.reset(); put([0]); m.raise(true, true); run(.6); put([0, 2]); for (let i = 0; i < 200 && m.ringed[2] < .7; i++) run(1 / 60); ok(m.ringed[2] < 1 && names() === 2, 'no name came up beside the note', m.ringed[2], names());
  m.changed(true); run(.1); ok(m.ringed[2] < 1 && names() === 2, 'the name has gone again', names()); run(3); ok(m.ringed[2] === 1 && names() === 2, 'the name is missing at the end');
  // along the bridge at the edge, weaving from one side of the line to the other, then off to the right, and back, and over the corner
  let prints = 0, was; m.reset(); put([0]); m.raise(true, true); run(.2); const art = m.art; m.art = function (g) { prints++; art.call(this, g); };
  for (let x = 30; x < 186; x += .4) go(x, 0); was = prints; for (let i = 0; i < 400; i++) { go(192 + Math.sin(i * .2) * 3.8, 20 + i * .1); ok(m.me.x > 185, 'the mark jumps from edge to edge', m.me.x); } ok(prints === was, `printed ${prints - was} times on the bridge at the edge`);
  for (let x = 192; x < 230; x += .4) go(x, 96); ok(m.me.x < -150 && m.plan.hub[0] === 16 && prints === was + 1, 'did not come in on the other side', m.me.x, m.plan.hub, prints - was); for (let x = 230; x > 150; x -= .4) go(x, 96); ok(m.me.x > 140 && m.plan.hub[0] === 0, 'did not come back', m.me.x, m.plan.hub);
  for (let x = 150; x < 190; x += .4) go(x, 96); was = prints; for (let i = 0; i < 1900; i++) go(192 + Math.sin(i * .2) * 3.8, 96 + i * .05); ok(prints === was + 1 && m.plan.hub[1] === 8, `${prints - was} sheets on the way over the bridge at the edge, and the last is of`, m.plan.hub); delete m.art;
  // notes never lie on each other, on a ring, on the legend, or beyond the paper
  const hit = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > .5 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > .5;
  for (let seed = 1; seed <= 60; seed++) {
    w.setSeed(seed); w.mood = 0; m.reset(); put(FIVE); const N = m.arrange(), L = m.L, l = L.legend, at = `${m.kind} seed ${seed}: note`, legend = [l.x, l.y, l.x + l.w, l.y + l.head + l.row * 5 + 8];
    N.forEach((n, i) => {
      const b = [n.box[0] + 5, n.box[1], n.box[2] - 5, n.box[3]]; ok(b[0] >= 4 && b[2] <= L.w - 4 && b[1] >= L.band && b[3] <= L.h - 6, at, i, 'leaves the paper', b); ok(!hit(b, legend), at, i, 'on the legend');
      N.forEach((o, j) => { const [x, y, rx, ry] = o.ring, k = j === i ? .8 : .95; if (j > i) ok(!hit(b, o.box), at, i, 'and', j, 'on each other', b, o.box); ok(!hit(b, [x - rx * k, y - ry * k, x + rx * k, y + ry * k]), at, i, 'in ring', j); });
    });
  } w.setSeed(11); m.raise(false, true); run(1);
}
// the car: on the spot where there is room, off everything that is written where there is none, and not somewhere else in every frame
{
  const boxed = (b, o) => Math.min(b[2], o[2]) - Math.max(b[0], o[0]) > .5 && Math.min(b[3], o[3]) - Math.max(b[1], o[1]) > .5; let over = 0, moves = 0, seen = 0;
  for (const [W, H] of [[1280, 720], [740, 342], [390, 664]]) for (const [n, known] of [[1, [0, 2]], [2, FIVE], [3, []]]) {
    m.reset(); m.resize(W, H, 1); w.setSeed(40 + n); put(known); m.raise(true, true); const park = (x, z, me = [150, 96]) => { const plan = planOf(w, 24, 0); m.set({ plan, me: { x: me[0], z: me[1], yaw: 0 }, car: { x, z } }); run(.08); return m.car.box; }, r = m.S.plan;
    let b = park(-48, 0), at = pointOn(r, -48, 0, m.S.upright); ok(m.car.on && m.car.spot === 0 && Math.abs((b[0] + b[2]) / 2 - at[0]) < 1, 'the car is not where it stands', W, m.car);
    b = park(-48, 0, [-48, 1]); ok(m.car.spot > 0 && !boxed(b, m.mine), 'the car lies under the red mark', W, m.car);
    let was = -1; for (let x = -190; x < 190; x += 1.5) for (const z of [1]) { b = park(x, z); seen++; if (m.lettered.some(o => boxed(b, o)) || m.written.some(o => boxed(b, o))) over++; if (was >= 0 && m.car.spot !== was) moves++; was = m.car.spot; ok(b[0] > r.x - 1 && b[2] < r.x + r.w + 1 && b[1] > r.y - 1 && b[3] < r.y + r.h + 1, 'the car leaves the sheet', W, x, b); }
    const prints = m.art; let again = 0; m.art = function (g) { again++; prints.call(this, g); }; for (let x = 0; x < 60; x += .5) park(x, 0); ok(!again, 'printed again because the car has moved', again); delete m.art;
    m.set({ car: null }); run(.1); ok(!m.car.on && !/car/.test(m.words()), 'a car that is nowhere'); m.raise(false, true); run(.2);
  }
  ok(over < seen * .02, `${over} of ${seen} times the car lies on words`); ok(moves < seen * .12, 'its plate jumps about', moves, seen);
  const say = (me, car) => { m.set({ plan: planOf(w, 24, 0), me: { x: me[0], z: me[1], yaw: me[2] || 0 }, car: { x: car[0], z: car[1] } }); return m.carWords(); };
  for (const [me, car, words] of [[[24, 0], [-48, 0], /this pier, 70 m, to your left/], [[180, 0], [-180, 0], /this pier, 25 m, to your right/], [[20, 96], [-48, 0], /other pier, 160 m over the bridge/], [[0, 48], [0, 0], /50 m from here/], [[24, 0], [24, 1], /car is where you are/]]) ok(words.test(say(me, car)), 'says', say(me, car), 'not', words);
  // and on the boards, wherever it is and whoever asks
  const { board } = await import('../../src/world/kioskart.js'), plan = planOf(w, 24, 0); for (const car of [undefined, null, { x: -48, z: 0 }, { x: 24, z: 2 }, { x: -191.9, z: 50 }, { x: 100, z: 143 }]) for (const here of [null, [24, 2]]) for (const known of [FIVE.map(() => true), undefined]) { const { g, log } = recorder(); for (const paint of board) paint(g, { W: 720, H: 1254, plan, known, here, car }); ok(log.depth === 0 && log.calls > 200, 'the board', car, here); }
  w.setSeed(11); console.log(`the car: ${seen} places, on words ${over} times, its plate moved ${moves} times`);
}
// for somebody who asked for less motion it is simply there, and then the sheet rests
{
  const still = new TerminalMap(host, { sound: () => {}, reduced: () => true }); let wishes = 0; still.resize(1280, 720, 1); put([1], [], still); still.raise(true); run(.2); put([1, 3], [], still); run(1); ok(still.ringed[3] === 1 && !still.job && !still.fades.length, 'still writing', still.ringed);
  for (let i = 0; i < 30; i++) { if (wish) wishes++; run(1 / 60); } ok(wishes === 0, 'does not rest when there is nothing to do', wishes); still.destroy();
}
for (const c of made) ok(c.log.depth === 0, 'save and restore do not match on a canvas', c.log.depth); m.destroy(); console.log('the sheet in the hand: six windows, sixty buildings each');
console.log(fail ? fail + ' failures' : 'map ok'); process.exit(fail ? 1 : 0);
