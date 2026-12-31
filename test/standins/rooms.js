// Whatever rooms exist already, code and light bake both; nothing where they do not. The way home has a stub until it is built.
import { HomeStub } from '/test/unit/stubs.mjs';
const have = async (name, mod = name) => { try { if (!(await globalThis.__fetch(`/assets/mod/${mod}.tpk`, { method: 'HEAD' })).ok) return undefined; return (await import(`/src/world/rooms/${name}.js`)).default; } catch (e) { console.warn('no room', name, e.message); return undefined; } };
const single = {}; for (const n of ['hub', 'dutyfree', 'security', 'baggage', 'lounge', 'jetway']) { const R = await have(n); if (R) single[n] = R; }
const T = await have('travelators', 'transit'), H = await have('home');
export const ROOMS = { single, many: T ? { travelators: T } : {}, home: H || HomeStub };
