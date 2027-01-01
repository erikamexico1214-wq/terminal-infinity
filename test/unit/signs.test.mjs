// Gates may lie. A sign to one of the five rooms must not: every overhead sign of the real rooms, both faces, in many buildings, is
// read the way a traveller below it would read it, and its arrow compared with the way one really has to walk from there.
import { readFileSync } from 'node:fs';
import { readTpak } from '../../src/core/tpak.js'; import { World, LANDMARKS } from '../../src/world/world.js'; import { describe } from '../../src/world/signs.js'; import { Game } from '../../src/game/game.js'; import { exchange } from '../../src/world/exchangeart.js'; import { EXTRAS } from '../../src/world/extras.js';
const at = f => new URL('../../assets/mod/' + f, import.meta.url), CELL = 24, ANCHORS = {};
for (const n of ['hub', 'gate_a', 'gate_b', 'transit', 'junction', 'bridge', 'jetway', ...LANDMARKS]) { const b = readFileSync(at(n + '.tpk')); ANCHORS[n] = (await readTpak(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))).meta.anchors; }
let fail = 0; const ok = (c, ...m) => { if (!c && fail++ < 12) console.log('FAIL', ...m); };
const LABEL = { 'Baggage claim': 0, 'Duty free': 1, 'Meridian Lounge': 2, Security: 3, 'Gate \u221E': 4 }, EIGHT = ['ahead', 'ahead-right', 'right', 'back-right', 'back', 'back-left', 'left', 'ahead-left'];
let signs = 0, told = 0, missing = 0, big = 0, bigTold = 0; const gap = [];
for (let seed = 1; seed <= 24; seed++) {
  const world = new World({ library: { modules: new Map(), shared: {} }, shared: { tCells: { value: null } }, seed }), taken = [0, 1, 2, 3, 4].map(i => !!(seed >> i & 1)), game = { world, taken, r2: [0, 0], wayTo: Game.prototype.wayTo }; if (taken.every(Boolean)) taken[seed % 5] = false;
  for (let cz = -8; cz <= 8; cz += 4) { let dark = 0; for (let cx = -16; cx <= 16; cx++) {
    const name = world.moduleAt(cx, cz), rot = world.turnOf(name, cx, cz), c = { cx, cz, cos: Math.cos(rot), sin: Math.sin(rot) }, places = Game.prototype.placesFor.call(game, c), ctx = { i: cx, row: cz / 4, lap: 0, seed, stage: taken.filter(Boolean).length, home: null, places, rot }; let helps = false;
    const all = ANCHORS[name]; let nth = 0; all.forEach((a, k) => {
      if (a.t !== 'way') return; const n = nth++; for (const rear of a.two ? [false, true] : [false]) {
        const d = describe(a, k, n, ctx, rear, all); signs++; ok(d.items.length, 'an empty sign', name, k);
        const yaw = a.r || 0, s = rear ? 1 : -1, fx = s * Math.sin(yaw), fz = s * Math.cos(yaw); let any = false;                      // the reader of the front looks along -n
        for (const it of d.items) {
          const id = LABEL[it.label]; if (id === undefined || a.ways) continue; const th = EIGHT.indexOf(it.dir) * Math.PI / 4; ok(th >= 0, 'no such direction', it.dir);
          const lx = Math.cos(th) * fx - Math.sin(th) * fz, lz = Math.cos(th) * fz + Math.sin(th) * fx, wx = lx * c.cos + lz * c.sin, wz = -lx * c.sin + lz * c.cos;       // right of the reader is (-fz, fx)
          const room = id === 4 ? 'gate_inf' : LANDMARKS[id], t = world.locate(room, cx * CELL, cz * CELL), r = world.route(cx * CELL, cz * CELL, t[0] * CELL, t[1] * CELL);
          ok(name !== room, 'announces the room it hangs in', name); ok(wx * r[0] + wz * r[1] > .7, `seed ${seed} cell ${cx},${cz} ${name}: "${it.label}" ${it.dir} but the way is`, r.map(v => +v.toFixed(1)), 'arrow', [wx, wz].map(v => +v.toFixed(1)));
          told++; if (!taken[id]) { missing++; any = true; }
        }
        if (any) helps = true; if (!a.ways && a.w / a.h > 7) { big++; if (any) bigTold++; }
      }
    });
    if (helps) { gap.push(dark); dark = 0; } else dark++;
  } }
}
gap.sort((a, b) => a - b); console.log(`${signs} faces read, ${told} times one of the five rooms, ${missing} times one still missing; on large signs ${(bigTold / big * 100).toFixed(0)} %; halls in a row without help: half ${gap[gap.length >> 1]}, nine in ten ${gap[Math.floor(gap.length * .9)]}, most ${gap.at(-1)}`);
// The machine that buys says what it was told, and nothing when it was told nothing. Every page can be painted: here on a sheet that only measures, with letters a little wider than the real ones.
{ const hub = ANCHORS.hub, all = [...hub, ...EXTRAS.hub.anchors], a = all.find(a => a.t === 'exchange'), ctx = { i: 0, row: 0, lap: 0, seed: 1 }, page = s => describe(a, 0, 0, { ...ctx, told: new Map(s ? [['exchange0', s]] : []) }, false, all); ok(page().page === 'idle' && page({ page: 'sold', n: 2 }).page === 'sold', 'the exchange says', page()); ok(['sign', 'plate'].every(p => { const e = all.find(e => e.t === 'exchange_' + p); return e && describe(e, 0, 0, ctx, false, all).page === p; }), 'the exchange has lost its name');
  const sheet = (W, H) => { let size = 10, k = 1, x0 = 0, y0 = 0; const stack = [], say = []; const g = { say, measureText: t => ({ width: [...t].reduce((w, c) => w + (/[ilI.,' ]/.test(c) ? .32 : /[mwMW]/.test(c) ? .95 : /[A-Z]/.test(c) ? .74 : .60), 0) * size }), set font(f) { size = +f.match(/([\d.]+)px/)[1]; }, save() { stack.push([k, x0, y0]); }, restore() { [k, x0, y0] = stack.pop(); }, translate(x, y) { x0 += x; y0 += y; }, scale(x) { k = x; }, createLinearGradient: () => ({ addColorStop() {} }), fillText(t, x) { const r = x0 + (x + this.measureText(t).width) * k; say.push(t); ok(x0 >= 0 && r <= W + 1 && y0 > 0 && y0 < H, `"${t}" runs off the page`, x0.toFixed(0), r.toFixed(0), y0.toFixed(0), W, H); } }; return new Proxy(g, { get: (o, n) => (n in o ? o[n] : () => {}), set: (o, n, v) => { o[n] = v; return true; } }); };
  const paint = (s, W = 470, H = 520) => { const g = sheet(W, H); exchange(g, { W, H, ...s }); return g.say.join(' '); }; let pages = 0; for (let set = 1; set < 32; set++) { const ids = [0, 1, 2, 3, 4].filter(k => set >> k & 1); for (let step = 0; step < 5; step++, pages++) { const t = paint({ page: 'offer', ids, step }); ok(t.includes('Sell them?') && t.includes('You may also keep them.') && t.includes('WORTH TO YOU') === (step === 4), 'offers', t); } for (let n = 1; n <= ids.length; n++, pages++) ok(paint({ page: 'buying', ids, n }).includes(`of ${ids.length}`), 'miscounts'); }
  for (const s of [{ page: 'idle' }, { page: 'kept' }, { page: 'sold', n: 1 }]) { paint(s); pages++; } ok(paint({ page: 'sign' }, 880, 262).replace(/ /g, '') === 'EXCHANGEWEBUYCRYSTALS', 'the sign says', paint({ page: 'sign' }, 880, 262)); paint({ page: 'plate' }, 190, 46); console.log(pages, 'pages of the exchange fit'); }
ok(bigTold / big > .6, 'large signs help too rarely'); ok(gap[Math.floor(gap.length * .9)] <= 2, 'too many halls without help'); console.log(fail ? fail + ' failures' : 'signs ok'); process.exit(fail ? 1 : 0);
