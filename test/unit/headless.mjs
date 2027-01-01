// A terminal without pictures or sound: real module data, real rules, stand-ins for everything that needs a graphics card.
import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs';
import { readTpak } from '../../src/core/tpak.js'; import { ProbeGrid, footprints } from '../../src/world/library.js'; import { withExtras } from '../../src/world/extras.js';
const root = new URL('../../', import.meta.url).pathname;
export const NAMES = ['hub', 'gate_a', 'gate_b', 'transit', 'junction', 'bridge', 'baggage', 'dutyfree', 'lounge', 'security', 'gate_inf', 'jetway', 'home'];
export * from './stubs.mjs'; import { node } from './stubs.mjs';
/** Module that has not been built yet: an empty hall (or tube) with the anchors the game needs. */
function blank(name) {
  const W = 96, cell = .25, data = new Uint8Array(W * W * 2), halfZ = name === 'jetway' ? 1.35 : name === 'bridge' ? 4 : 11.5, open = name === 'home' ? 5 : 12.2;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = (i + .5) * cell - 12, z = (j + .5) * cell - 12; let d = Math.min(halfZ - Math.abs(z), open < 12 ? open - Math.abs(x) : 9);
    if (name === 'hub' || name === 'junction') d = Math.max(d, 4 - Math.abs(x)); if (name === 'gate_inf' && z < 0) d = Math.max(d, 1.2 - Math.abs(x));                 // ways out: to the bridges, to the jet bridge
    if (name === 'hub') d = Math.min(d, Math.max(Math.abs(x), Math.abs(z)) - .55); data[(j * W + i) * 2] = data[(j * W + i) * 2 + 1] = Math.max(0, Math.min(250, d * 100));
  }
  const A = { hub: [{ t: 'machine', p: [0, 0, 0], r: Math.PI / 2 }, { t: 'portal', p: [2.9, 0, 0], r: Math.PI / 2 }], home: [{ t: 'arrive', p: [-3, 0, 0], r: Math.PI / 2 }, { t: 'rest', p: [2, 1.2, 1], r: 0 }], baggage: [{ t: 'crystal', id: 0, p: [3, 1, -8] }], dutyfree: [{ t: 'crystal', id: 1, p: [2, 1.25, -8] }], lounge: [{ t: 'crystal', id: 2, p: [6, 1.4, -8] }], security: [{ t: 'crystal', id: 3, p: [1, 1.1, 2] }], jetway: [{ t: 'crystal', id: 4, p: [11.2, 1.3, 0] }] };
  return { name, meta: { half: [12, 12], place: [], props: [], height: 5 }, anchors: A[name] || [], litter: [], extra: {}, walk: { w: W, h: W, cell, data }, probes: null };
}
export async function headlessLibrary() {
  const modules = new Map(), missing = [], props = {}, pack = async f => { const b = await readFile(f); return readTpak(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
  for (const lib of ['props', 'hero', 'home']) { const f = `${root}assets/${lib}.tpk`; if (existsSync(f)) for (const [n, meta] of Object.entries((await pack(f)).meta.props)) props[n] = { meta }; }
  for (const name of NAMES) {
    const f = `${root}assets/mod/${name}.tpk`; let def; if (existsSync(f)) { const { meta: baked, arrays } = await pack(f), meta = withExtras(name, baked); def = { name, meta, anchors: meta.anchors, litter: footprints(meta, props), extra: meta.extra || {}, walk: { ...meta.walk, data: arrays.walk.data }, probes: new ProbeGrid(meta.probes, arrays.probes.data) }; } else { def = blank(name); missing.push(name); }
    def.createInstance = () => ({ def, root: node(), near: [], far: [], mirror: [], contact: [] }); modules.set(name, def);
  }
  for (const d of modules.values()) d.probes ??= modules.get('gate_a').probes; return { modules, missing, shared: {}, props };
}
