// Registry of the light-box posters. The paintings themselves are in campaigns.js; this file knows which hangs where and hands
// signs.js a painter that can be stopped and resumed.
import { hash } from '../core/rng.js';
import * as campaigns from './campaigns.js';
import { newCanvas } from './photo.js';

/** @type {{id:string, wide:boolean, brand:string}[]} */
export const ADVERTS = [
  { id: 'watch', wide: false, brand: 'Halvard' },
  { id: 'watches', wide: true, brand: 'Halvard' },
  { id: 'perfume', wide: false, brand: 'Almost' },
  { id: 'airline', wide: true, brand: 'Still Air' },
  { id: 'insurer', wide: true, brand: 'Constant Mutual' },
  { id: 'beach', wide: true, brand: 'Isla Perpetua' },
  { id: 'bank', wide: false, brand: 'Ansel & Rhee' },
  { id: 'mobile', wide: false, brand: 'nil' },
  { id: 'hotel', wide: false, brand: 'Hotel Vesperine' },
  { id: 'coffee', wide: false, brand: 'Nattkaffe' },
];
const pool = wide => ADVERTS.filter(a => a.wide === wide), UPRIGHT = pool(false), ACROSS = pool(true);

/** Poster for the n-th light box of a cell. Neighbouring boxes along a pier never show the same one. `id` picks one by name. */
export function advertFor(ctx, n = 0, wide = false, id) {
  const named = id && ADVERTS.find(a => a.id === id); if (named) return named;
  const list = wide ? ACROSS : UPRIGHT, at = (ctx.i | 0) * 2 + n + (hash(ctx.seed || 1, ctx.row | 0, wide ? 1 : 2) % list.length); return list[((at % list.length) + list.length) % list.length] || ADVERTS[0];
}
/** Paint advert spec.id over a w x h canvas in small steps. The generator's return value is the finished 2D context. */
export function* advertSteps(spec, w, h) {
  const ad = ADVERTS.find(a => a.id === spec.id), g = newCanvas(w, h, true); g.scale(w / (ad.wide ? 2000 : 1000), h / (ad.wide ? 1000 : 1500));
  yield* campaigns[ad.id](g); return g;
}
