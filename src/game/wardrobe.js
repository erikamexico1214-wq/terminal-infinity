// Who the travellers are and what they carry. Everything here is a pure function of a hash, so the same person waits in the same
// place when you come back.
import { hash01 } from '../core/rng.js';

/** Cast ids of assets/humans in casting order. One of them is kept back for the companion. */
export const WARDROBE = ['captain', 'exec_m', 'exec_f', 'blazer_f', 'elder', 'hood', 'denim', 'jacket', 'sweater', 'cardigan', 'boots', 'linen'];
export const COMPANION = 'cardigan';

/** Sitting places of the seating props in their own frame: [x, z, height, turn]. */
export const SEATS = {
  seat4: [[-.885, .02, .39], [-.295, .02, .39], [.295, .02, .39], [.885, .02, .39]], seat4_worn: [[-.885, .02, .39], [-.295, .02, .39], [.885, .02, .39]], seat2_table: [[-.59, .02, .39], [.59, .02, .39]],
  armchair_club: [[0, .06]], sofa_two: [[-.42, .06], [.42, .06]],
};

const TINTS = [[1, 1, 1], [.92, .95, 1], [1, .95, .9], [.86, .88, .9], [1, 1, .95], [.8, .84, .92]], UNIFORM = new Set(['captain', 'exec_m', 'exec_f']);
const STAND = ['idle', 'idle_shift', 'idle_look', 'idle_wait', 'idle_folded'], SIT = ['sit', 'sit_look', 'sit_relaxed', 'sit_lean'];

/**
 * Outfit of one appearance.
 * @param has  Set of accessory names that exist
 * @returns { list: accessories, clip: what they do while they are not walking, rolls, tint, key: identical outfits share it }
 */
export function dress(role, who, h, has) {
  const r = hash01(h, 41), q = hash01(h, 42), seated = role === 'sitter', out = { list: [], clip: seated ? SIT[h % SIT.length] : STAND[h % STAND.length], rolls: false, tint: UNIFORM.has(who) ? TINTS[0] : TINTS[h % TINTS.length] }, put = (name, clip) => { if (has.has(name)) { out.list.push(name); if (clip) out.clip = clip; } };
  if (role === 'walker') { if (r < .55) { put('suitcase'); if (q < .3) put('coat'); } else if (r < .7) put('backpack'); else if (r < .85) put('tote'); else put('coat'); }
  else if (role === 'rider') put(r < .6 ? 'suitcase' : 'tote', 'idle');
  else if (role === 'companion') { put('coat'); out.clip = 'idle'; }
  else if (role === 'queuer') { if (r < .5) put('suitcase'); else if (r < .7) put('tote'); else if (r < .85) put('briefcase'); }
  else if (seated) { if (r < .22) put('phone', 'sit'); else if (r < .36) put('newspaper', 'sit'); else if (r < .5) put('cup', 'sit'); }
  else if (r < .22) put('suitcase'); else if (r < .36) put('phone', 'phone_text'); else if (r < .46) put('cup', 'idle'); else if (r < .6) put('briefcase'); else if (r < .74) put('backpack'); else if (r < .88) put('coat');
  out.rolls = out.list.includes('suitcase'); out.key = who + '|' + out.list.join('+'); return out;
}
