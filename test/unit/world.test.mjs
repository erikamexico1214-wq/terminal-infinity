// topology checks for the endless lattice, no GPU needed
import { World, LANDMARKS, PIER, BRIDGES } from '../../src/world/world.js';
const lib = { modules: new Map(), shared: {} }, shared = { tCells: { value: null } };
const mk = n => ({ name: n, anchors: [], meta: { half: [12, 12] }, createInstance: () => ({ near: [], far: [], mirror: [], root: { position: { set() {} }, rotation: {}, updateMatrix() {}, updateMatrixWorld() {}, removeFromParent() {}, addEventListener() {}, dispatchEvent() {}, isObject3D: true, parent: null } }) });
for (const n of ['hub', 'gate_a', 'gate_b', 'transit', 'junction', 'bridge', 'jetway', ...LANDMARKS]) lib.modules.set(n, mk(n));
let fail = 0; const ok = (c, ...m) => { if (!c) { fail++; console.log('FAIL', ...m); } };
for (let seed = 1; seed < 40; seed++) {
  const w = new World({ library: lib, shared, seed }); w.group.add = () => {}; w.group.remove = () => {};
  const names = w.rows.flat(); for (const l of LANDMARKS) ok(names.filter(n => n === l).length === 1, seed, l, 'count');
  // walking by route() from the start always arrives, and roughly as fast as walkDistance() promises
  for (const l of [...LANDMARKS, 'jetway', 'hub']) for (const [sx, sz] of [[24, 0], [-70, 3], [192, 40], [100, 96], [-300, -96], [0, -50]]) {
    const c = w.locate(l, sx, sz), tx = c[0] * 24, tz = c[1] * 24 + (l === 'jetway' ? 1 : 0); let x = sx, z = sz, n = 0; const d0 = w.walkDistance(x, z, tx, tz), out = [0, 0];
    while (Math.hypot(tx - x, tz - z) > 1.2 && n < 6000) { w.route(x, z, tx, tz, out); x += out[0] * .5; z += out[1] * .5; n++; const h = w.where(x, z, {}); if (h.kind === 1) ok(Math.abs(x - h.x) < 4.1, seed, l, 'outside the bridge', x, z); if (h.kind === 2) ok(Math.abs(x - h.x) < 1.35, seed, l, 'outside the jet bridge', x, z); }
    ok(n < 6000, seed, l, 'never arrives', sx, sz, '→', tx, tz); ok(n * .5 < d0 * 1.12 + 12, seed, l, 'detour', n * .5, d0);
  }
  if (seed < 4) { // streaming: never more than ~45 cells, the player's cell always exists
    let mx = 0; const p = { x: 24, z: 0 }, out = [0, 0]; for (const l of LANDMARKS) { const c = w.locate(l, p.x, p.z); for (let n = 0; n < 4000 && Math.hypot(c[0] * 24 - p.x, c[1] * 24 - p.z) > 1; n++) { w.route(p.x, p.z, c[0] * 24, c[1] * 24, out); p.x += out[0]; p.z += out[1]; w.update(p, .1); ok(w.cellAt(p.x, p.z), 'no cell under the player', p); mx = Math.max(mx, w.list.length); } }
    // two cells may never share a slot of the light texture
    const s = new Set(w.list.map(c => c.slot)); ok(s.size === w.list.length, 'light slots collide'); console.log('seed', seed, 'max cells', mx, 'pool', [...w.pool].map(([d, l]) => d.name + ':' + l.length).join(' '));
  }
}
console.log(fail ? fail + ' failures' : 'topology ok');
