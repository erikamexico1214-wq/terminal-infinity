// Every check-in machine of the building, in many buildings: is the arrow the way one really has to walk, for somebody who stands in front of it?
import { World, LANDMARKS } from '../../src/world/world.js'; import { describe } from '../../src/world/signs.js'; import { EXTRAS } from '../../src/world/extras.js'; import { Game } from '../../src/game/game.js'; import * as say from '../../src/world/messages.js';
const EIGHT = ['ahead', 'ahead-right', 'right', 'back-right', 'back', 'back-left', 'left', 'ahead-left'], CELL = 24; let n = 0, bad = 0, worst = 1, home = 0; const idle = new Set();
for (let seed = 1; seed <= 16; seed++) {
  const world = new World({ library: { modules: new Map(), shared: {} }, shared: { tCells: { value: null } }, seed }), game = { world, r2: [0, 0] };
  for (const cz of [-8, -4, 0, 4, 8]) for (let cx = -16; cx <= 16; cx++) {
    if (!world.infoAt(cx, cz)) continue; const name = world.moduleAt(cx, cz), rot = world.turnOf(name, cx, cz), c = { cx, cz, cos: Math.cos(rot), sin: Math.sin(rot) }, ks = (EXTRAS[name]?.anchors || []).filter(a => a.t === 'kiosk');
    ks.forEach((a, k) => {
      const ctx = { i: cx, row: cz / 4, lap: 0, seed, rot }; idle.add(describe(a, k, k, ctx, false, ks).lines[0]);
      for (let id = -1; id < 5; id++) {
        const room = id < 0 ? 'hub' : LANDMARKS[id], t = world.locate(room, cx * CELL, cz * CELL); if (room === name) continue; const to = Game.prototype.wayTo.call(game, c, t[0] * CELL, t[1] * CELL);
        ctx.told = new Map([['kiosk' + k, { ...say.kiosk({ seed, key: 1, turn: 0, left: id < 0 ? 0 : 3, clue: id < 0 ? null : { id, dist: 100 } }, 'answer'), to }]]); const d = describe(a, k, k, ctx, false, ks), th = EIGHT.indexOf(d.dir) * Math.PI / 4;
        const fx = -Math.sin(a.r), fz = -Math.cos(a.r), lx = Math.cos(th) * fx - Math.sin(th) * fz, lz = Math.cos(th) * fz + Math.sin(th) * fx, dot = lx * to[0] + lz * to[1]; n++; if (id < 0) home++; worst = Math.min(worst, dot); if (!(dot > .9)) { if (bad++ < 5) console.log('  FAIL', name, cx, cz, 'machine', k, 'to', room, d.dir, dot); }
      }
    });
  }
}
console.log(`${n} arrows (${home} of them home), worst agreement ${worst.toFixed(3)} (cos 22.5 degrees = .924); ${idle.size} idle lines in use`); console.log(bad ? bad + ' failures' : 'arrows ok'); process.exit(bad || !n ? 1 : 0);
