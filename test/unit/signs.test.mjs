// Gates may lie. A sign to one of the five rooms must not: every overhead sign of the real rooms, both faces, in many buildings, is
// read the way a traveller below it would read it, and its arrow compared with the way one really has to walk from there.
import { readFileSync } from 'node:fs';
import { readTpak } from '../../src/core/tpak.js'; import { World, LANDMARKS } from '../../src/world/world.js'; import { describe } from '../../src/world/signs.js'; import { Game } from '../../src/game/game.js';
const at = f => new URL('../../assets/mod/' + f, import.meta.url), CELL = 24, ANCHORS = {};
for (const n of ['hub', 'gate_a', 'gate_b', 'transit', 'junction', 'bridge', 'jetway', ...LANDMARKS]) { const b = readFileSync(at(n + '.tpk')); ANCHORS[n] = (await readTpak(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))).meta.anchors; }
let fail = 0; const ok = (c, ...m) => { if (!c && fail++ < 12) console.log('FAIL', ...m); };
const LABEL = { 'Baggage reclaim': 0, 'Duty free': 1, 'Meridian Lounge': 2, Security: 3, 'Gate \u221E': 4 }, EIGHT = ['ahead', 'ahead-right', 'right', 'back-right', 'back', 'back-left', 'left', 'ahead-left'];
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
ok(bigTold / big > .6, 'large signs help too rarely'); ok(gap[Math.floor(gap.length * .9)] <= 2, 'too many halls without help'); console.log(fail ? fail + ' failures' : 'signs ok'); process.exit(fail ? 1 : 0);
