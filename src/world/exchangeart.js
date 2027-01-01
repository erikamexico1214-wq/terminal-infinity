// Everything that is written on the machine that buys: its screen, the sign on top of it, a small plate, the print on its glass.
//
// It is a polite machine. It says what it does in as few words as possible, it never asks where something comes from, and it always
// mentions that one may also keep it. It uses the same dark blue glass as the check-in machines (kioskart.js), but it does not wave a
// hand at anybody and nothing on it is yellow before there is something to decide.
//
// Painters work in millimetres like those of signart.js, on a screen of 470 x 520. They get plain data from src/game/exchange.js:
//   { page: 'idle' }
//   { page: 'offer', ids: [0, 3], step: 0..4 }         what one holds; step 0 to 3 it is thinking, 4 it has come to a result
//   { page: 'buying', ids: [0, 3], n: 1 }              the n-th of them is on its way into the hatch (from 1)
//   { page: 'sold', n: 2 }   { page: 'kept' }
import { MONO } from '../core/fonts.js';
import { CRYSTALS } from '../ui/theme.js';
import { TIME } from './lore.js';
import { YELLOW, measure, text, wrap } from './signart.js';

const WHITE = '#f4f8fb', PALE = '#a9bccb', FAINT = '#5d7188', GLASS = ['#071430', '#02070f'];
const M = 24, CAP = .727;                                // margin of a page; cap height of Inter
/** What goes through its mind, one after the other. */
const THOUGHTS = ['One moment.', 'We have seen this before.', 'Somebody has asked about it.', 'That need not concern you.'];
const WORTH = ['WHAT IT IS', 'WORTH TO YOU'];

const fill = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
function lozenge(g, x, y, r, color, full = true) { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * .74, y); g.lineTo(x, y + r); g.lineTo(x - r * .74, y); g.closePath(); if (full) { g.fillStyle = color; g.fill(); } else { g.strokeStyle = color; g.lineWidth = r * .16; g.stroke(); } }
/** A paragraph from the baseline y on. Returns the baseline that would come next. */
function para(g, str, x, y, size, max, o, step = 1.16) { for (const row of wrap(g, str, size, max, o)) { text(g, row, x, y, size, { ...o, max }); y += size * step; } return y; }

const PAGE = {
  idle(g, s, w, H) {
    text(g, 'We buy.', M - 4, 158, 104, { color: WHITE, max: w }); text(g, 'No questions.', M, 232, 62, { color: WHITE, max: w });
    fill(g, 'rgba(190,212,240,.24)', M, 300, 92, 2.4); text(g, 'There is no queue.', M, 356, 36, { weight: 500, color: PALE, max: w }); text(g, 'You are next.', M, 402, 36, { weight: 500, color: PALE, max: w });
    CRYSTALS.forEach((c, k) => lozenge(g, M + 11 + k * 40, H - 46, 14, c.screen, false));
  },
  offer(g, { ids, step = 0 }, w, H) {
    const row = 42, done = step >= THOUGHTS.length, top = 87; text(g, 'You have with you', M, 79, 27, { weight: 500, color: PALE, max: w });
    ids.forEach((id, k) => { const y = top + row * (k + .5), c = CRYSTALS[id]; lozenge(g, M + 12, y, 15, c.screen); text(g, c.name.toUpperCase(), M + 38, y + 35 * CAP / 2, 35, { color: WHITE, max: w - 110 }); if (!done) fill(g, FAINT, M + w - 34, y - 2, 34, 4); fill(g, 'rgba(190,212,240,.13)', M, top + row * (k + 1) - .6, w, 1.2); });
    // the answer stands as low as there is room, so that it does not jump about with the number of stones
    const y = top + row * 5 + 27; text(g, 'We give', M, y, 26, { weight: 500, color: PALE }); if (done) WORTH.forEach((t, k) => text(g, t, M, y + 39 + k * 38, 39, { color: WHITE, max: w })); else { fill(g, WHITE, M, y + 21, 46, 5); text(g, THOUGHTS[step], M, y + 72, 28, { weight: 500, color: PALE, max: w }); }
    fill(g, YELLOW, 4, H - 91, w + 2 * M - 8, 87); text(g, 'Sell them?', M, H - 52, 37, { color: '#000', max: w }); text(g, 'You may also keep them.', M, H - 18.5, 29.5, { color: '#000', max: w });
  },
  buying(g, { ids, n = 1 }, w, H) {
    const c = CRYSTALS[ids[n - 1]]; text(g, String(n), M - 8, 222, 196, { color: WHITE }); const x = M + measure(g, String(n), 196) + 8; text(g, `of ${ids.length}`, x, 222, 62, { weight: 500, color: PALE });
    lozenge(g, M + 15, 288, 20, c.screen); text(g, c.name.toUpperCase(), M + 46, 288 + 46 * CAP / 2, 46, { color: WHITE, max: w - 46 }); para(g, 'Please do not reach after it.', M, 366, 32, w, { weight: 500, color: PALE });
    ids.forEach((id, k) => lozenge(g, M + 15 + k * 54, H - 52, 19, k < n ? FAINT : CRYSTALS[id].screen, k >= n));                    // what has gone in there is an outline
  },
  sold(g, { n }, w, H) {
    text(g, 'Thank you.', M - 3, 152, 78, { color: WHITE, max: w }); para(g, 'Nothing can be returned.', M, 222, 47, w, { color: WHITE }); fill(g, 'rgba(190,212,240,.24)', M, 322, 92, 2.4);
    para(g, 'Please take your slip. It says nothing.', M, 376, 32, w, { weight: 500, color: PALE }); text(g, n === 1 ? '1 item' : `${n || 0} items`, M, H - 32, 26, { weight: 500, color: FAINT });
  },
  kept(g, s, w) { const y = para(g, 'You are keeping them, then.', M, 142, 62, w, { color: WHITE }, 1.1); fill(g, 'rgba(190,212,240,.24)', M, y + 2, 92, 2.4); text(g, 'We are open.', M, y + 66, 40, { weight: 500, color: PALE, max: w }); },
};

/** One page of its screen. */
function screen(g, s) {
  const W = 470, H = 520, w = W - 2 * M, v = g.createLinearGradient(0, 0, 0, H); g.scale(s.W / W, s.H / H); v.addColorStop(0, GLASS[0]); v.addColorStop(1, GLASS[1]); fill(g, '#000', 0, 0, W, H); fill(g, v, 4, 4, W - 8, H - 8);
  lozenge(g, M + 8, 28, 10, PALE); text(g, 'EXCHANGE', M + 24, 35, 19, { color: PALE, track: .08 }); text(g, TIME, W - M, 35.5, 20, { family: MONO, weight: 400, align: 'right', color: PALE }); fill(g, 'rgba(190,212,240,.24)', M, 48, w, 1.2);
  (PAGE[s.page] || PAGE.idle)(g, s, w, H);
}
/** The sign on top, 880 x 262. Yellow on black, like the inserts that stay on when a gate is closed. */
function sign(g, { W, H }) {
  fill(g, '#050505', 0, 0, W, H); text(g, 'EXCHANGE', W / 2, 134, 150, { align: 'center', color: YELLOW, max: W - 56, track: .005 }); fill(g, YELLOW, 32, 160, W - 64, 4);
  text(g, 'WE BUY CRYSTALS', W / 2, 228, 74, { align: 'center', color: YELLOW, max: W - 62, track: .01 });
}
/** Engraved plate, 190 x 46: as much as it has to say about itself. */
function plate(g, { W, H }) { fill(g, '#a9adad', 0, 0, W, H); text(g, 'No questions asked.', W / 2, H / 2 + 15.5 * CAP / 2, 15.5, { align: 'center', color: '#101214', max: W - 24, weight: 500, track: .01 }); }

export function exchange(g, s) { (s.page === 'sign' ? sign : s.page === 'plate' ? plate : screen)(g, s); }

/** The same page in sentences, for those who have it read to them. */
export function exchangeWords({ page, ids = [], n = 0 }) {
  const names = ids.map(i => CRYSTALS[i].name); return page === 'offer' ? [`You have with you: ${names.join(', ')}.`, 'We give what it is worth to you.', 'Sell them? You may also keep them.'] : page === 'buying' ? [`${n} of ${ids.length}: ${names[n - 1]}.`, 'Please do not reach after it.']
    : page === 'sold' ? ['Thank you.', 'Nothing can be returned.'] : page === 'kept' ? ['You are keeping them, then.', 'We are open.'] : ['We buy.', 'No questions.'];
}
/** What is printed on the back of its glass around the rates, white on nothing, 380 x 520 mm. cols: middle of the two columns. */
export function boardPrint(g, [buy, sell]) {
  const ink = '#e9eef0', o = { align: 'center', color: ink }; text(g, 'WE BUY', buy, 43, 30, { ...o, max: 150 }); text(g, 'WE SELL', sell, 43, 30, { ...o, max: 150 }); fill(g, ink, 14, 58, 352, 1.6);
  text(g, 'Rates may change while you decide.', 190, 500, 17, { ...o, weight: 500, max: 352 });
}
/** The slip, 86 x 110 mm, of which a hand's breadth ever comes out of the slot. */
export function slipPrint(g) {
  fill(g, '#efece2', 0, 0, 86, 110); const o = { align: 'center', color: '#23262c' }; text(g, 'EXCHANGE', 43, 20, 11, { ...o, track: .06 }); text(g, TIME, 43, 33, 8.5, { ...o, family: MONO, weight: 400 }); for (const y of [40, 84]) fill(g, '#55585e', 8, y, 70, .5);
  text(g, 'Received with thanks', 43, 53, 6.6, { ...o, weight: 500 }); text(g, '\u2014', 43, 71, 15, o);
}
