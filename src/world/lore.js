// The words of the terminal, and the seeded generators that hand them out.
//
// House style. The airport is calm, polite and bureaucratic. It never threatens and never jokes; it is simply a little too
// personal, and it has been awake for a very long time. One thing is wrong per sign, and the sign does not know it.
//
// Nothing here draws. A place is described by { i, row, lap, seed, stage }: cell along the pier, pier number, how often the
// player has come round, world seed, crystals collected. The same place always says the same thing.
import { hash, hash01, rng } from '../core/rng.js';

export const TIME = '03:14';
const MINUS = '\u2212';

/** 0 at the hub, about 1 a few cells out, 4 as strange as it gets. */
export function strangeness({ i = 0, row = 0, lap = 0, stage = 0 } = {}) {
  return Math.max(0, Math.min(4, Math.abs(i) * .22 + Math.abs(row) * .5 + lap * .6 + stage * .3 - .3));
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/**
 * Hands out a list so that nothing repeats inside any run of list.length consecutive slots (you never see the same oddity
 * twice in one view) while still looking shuffled. `slot` counts places along the pier.
 */
function deal(list, slot, salt) {
  const n = list.length; let step = 1 + hash(salt, 77) % (n - 1);
  while (gcd(step, n) !== 1) step = step % (n - 1) + 1;
  return list[(((slot * step + hash(salt, 78)) % n) + n) % n];
}

/* ====================================================== gates ============================================================ */

// `w`: how strange a place must be before the label may appear. `art` asks the painter for something a font cannot do.
export const ODD_GATES = [
  { w: .5, text: 'C22', sub: 'again' },
  { w: .5, text: '13\u00BD' },
  { w: .5, text: '14a', sub: 'formerly 13' },
  { w: .6, text: '0', sub: 'start here' },
  { w: .6, text: '12', sub: 'see also 12' },
  { w: .7, text: '27\u00BE' },
  { w: .8, text: 'B07', sub: 'and B7' },
  { w: .8, text: '1.5' },
  { w: .9, text: `${MINUS}3` },
  { w: 1.0, text: '19', sub: 'temporary since 1998' },
  { w: 1.0, text: '\u2248 8', sub: 'about here' },
  { w: 1.1, text: '\u00BD', sub: 'other half: Pier C' },
  { w: 1.2, text: '3:14', sub: 'now' },
  { w: 1.2, text: 'B\u221E' },
  { w: 1.3, text: '\u221A2', art: 'root', sub: 'walk 1.41 minutes' },
  { w: 1.3, text: '\u03C0', sub: 'and so on' },
  { w: 1.4, text: '\u00D8', sub: 'not a gate' },
  { w: 1.5, text: '\u00B1 9', sub: 'either side' },
  { w: 1.5, text: '\u2260 4', sub: 'any gate but 4' },
  { w: 1.6, text: 'B\u00B2', art: 'sup', sub: 'larger than it was' },
  { w: 1.6, text: '1/0', art: 'frac', sub: 'please ask staff' },
  { w: 1.7, text: 'A\u2013Z', sub: 'all gates' },
  { w: 1.8, text: 'x', sub: 'to be found on arrival' },
  { w: 1.9, text: 'B8', art: 'fallen', sub: 'do not straighten' },
  { w: 2.0, text: 'GATE GATE' },
  { w: 2.0, text: 'B', sub: 'number withheld' },
  { w: 2.1, text: 'TBC', sub: 'since 1998' },
  { w: 2.1, text: 'NOT 31', sub: '31 is further on' },
  { w: 2.2, text: 'AEGT', sub: 'in alphabetical order' },
  { w: 2.3, text: 'LAST', sub: 'before the next' },
  { w: 2.3, text: '14', art: 'tally', sub: 'and counting' },
  { w: 2.4, text: '\u2026', sub: 'please wait' },
  { w: 2.5, text: 'B21', art: 'mirror', sub: 'as seen from the aircraft' },
  { w: 2.6, text: 'HERE', sub: 'already' },
  { w: 2.7, text: '', art: 'blank', sub: 'This sign is correct.' },
  { w: 2.8, text: '#', art: 'overprint', sub: 'number on request' },
  { w: 2.9, text: 'B22?', sub: 'you decide' },
  { w: 3.0, text: 'THIS ONE', sub: 'or the next' },
  { w: 3.2, text: 'YOURS', sub: 'when ready' },
  { w: 3.3, text: '\u2205', sub: 'boarding complete' },
  { w: 3.5, text: 'B22', art: 'faded', sub: 'you were here' },
];

/** Pier letters run on past A into Z, as if the alphabet were a ring. Row 0, the hub's pier, is B. */
export const pierLetter = row => String.fromCharCode(65 + ((((row + 1) % 26) + 26) % 26));
/** The number a gate ought to have. It counts down through zero, since nobody told the pier to stop. */
export const gateNumber = (i, n = 0) => 22 + 2 * i + (n & 1);
const plain = v => (v < 0 ? MINUS + -v : String(v));

/**
 * Label of the n-th gate of a cell (n = 0,1 … as numbered by the module; two gates per cell keep the numbers consecutive).
 * @returns {{text:string, sub:string, art?:string, id:string, odd:boolean}}
 */
export function gateLabel(ctx, n = 0) {
  const { i = 0, row = 0, lap = 0, seed = 1 } = ctx, w = strangeness(ctx), num = gateNumber(i, n), L = pierLetter(row);
  const extra = n > 1 ? 'abcdefgh'[(n >> 1) - 1] : '';
  const label = (text, sub, art, odd) => ({ text, sub, art, odd, id: `${art || ''}|${text}|${sub}` });
  // Labels built from the gate's own number are unique by construction, unless they happen to spell one of the oddities above.
  const make = (text, sub = '', art, odd = true) => label(text, !art && ODD_GATES.some(o => o.text === text && (o.sub || '') === sub) ? 'as numbered' : sub, art, odd);
  const r = rng(hash(seed, i, row, n, 0x6a7e));
  if (Math.abs(i) + Math.abs(row) > 0 && r() < Math.min(.72, w * .3)) {
    const o = deal(ODD_GATES, i * 2 + (n & 1), hash(seed, row, 0x0dd));
    if (o.w <= w && !extra) return label(o.text, o.sub || '', o.art, true);
    // Not strange enough out here for that one: a clerical slip on this gate's own number, which cannot repeat either.
    const slip = r.int(0, 5);
    if (slip === 0) return make(plain(num) + '\u00BD');
    if (slip === 1) return make(L + plain(num) + extra, `formerly ${L}${plain(num + 1)}`);
    if (slip === 2) return make(L + plain(num) + extra, `see also ${L}${plain(num)}`);
    if (slip === 3 && num >= 0 && num < 10) return make(`${L}0${num}`);
    if (slip === 4) return make(L + plain(num) + extra, 'again');
    return make(L + plain(num) + extra, `or ${L}${plain(num + 2)}`);
  }
  return make(L + plain(num) + extra, lap > 0 && r.chance(.3 * lap) ? 'again' : '', undefined, false);
}

/** "Gates B18–B−4": the range printed on overhead signs. dirSign +1 or -1 says which way along the pier the sign points. */
export function gateRange(ctx, dirSign = 1) {
  const L = pierLetter(ctx.row || 0), a = gateNumber(ctx.i || 0, 0) + dirSign * 2, b = a + dirSign * 14, w = strangeness(ctx);
  if (w > 2.4 && hash01(ctx.seed || 1, ctx.i | 0, 5) < .3) return `Gates ${L}${plain(a)}\u2013${L}\u221E`;
  return `Gates ${L}${plain(a)}\u2013${L}${plain(b)}`;
}

/* ====================================================== flights ========================================================== */

// None of these airlines exists. `hue` colours the little tail mark on the screens.
export const AIRLINES = [
  { name: 'Still Air', code: 'S1', hue: '#d8e6f2' }, { name: 'Aer Lethe', code: 'L0', hue: '#58b3a2' }, { name: 'Interim', code: 'I1', hue: '#e4572e' },
  { name: 'Nocturne', code: 'N0', hue: '#6d79d8' }, { name: 'Perpetua', code: 'P8', hue: '#d9a441' }, { name: 'Halcyon Regional', code: 'H4', hue: '#4f9fd6' },
  { name: 'Antipode', code: 'A0', hue: '#c94f6d' }, { name: 'Longway', code: 'L9', hue: '#7fb24a' }, { name: 'Vesper & Orient', code: 'V3', hue: '#b57bd0' },
];

// w: 0 = an ordinary city with one letter wrong; higher = less of a city. `c` is what the baggage tag would say.
export const DESTINATIONS = [
  { w: 0, n: 'LONDOM', c: 'LDM' }, { w: 0, n: 'VIENMA', c: 'VNM' }, { w: 0, n: 'OSLU', c: 'OSU' }, { w: 0, n: 'LISBOM', c: 'LSB' }, { w: 0, n: 'BUDAPAST', c: 'BPT' },
  { w: 0, n: 'ATHEMS', c: 'ATM' }, { w: 0, n: 'DUBLIM', c: 'DBM' }, { w: 0, n: 'HELSINKY', c: 'HKY' }, { w: 0, n: 'TORONTA', c: 'TTA' }, { w: 0, n: 'MADRIB', c: 'MDB' },
  { w: 0, n: 'ZURICK', c: 'ZRK' }, { w: 0, n: 'MUNICK', c: 'MNK' }, { w: 0, n: 'GENEVU', c: 'GVU' }, { w: 0, n: 'STOCKHOLN', c: 'STN' }, { w: 0, n: 'COPENHAGAN', c: 'CPA' },
  { w: 0, n: 'REYKJAVIC', c: 'RVC' }, { w: 0, n: 'MONTREAD', c: 'MTD' }, { w: 0, n: 'NAIROBE', c: 'NBE' }, { w: 0, n: 'PRAGUS', c: 'PGS' }, { w: 0, n: 'SYDNEX', c: 'SDX' },
  { w: 0, n: 'CAIRU', c: 'CRU' }, { w: 0, n: 'EDINBURGE', c: 'EDE' }, { w: 0, n: 'AMSTERDAN', c: 'ASD' }, { w: 0, n: 'BARCELOMA', c: 'BLM' }, { w: 0, n: 'WARSAN', c: 'WSN' },
  { w: 0, n: 'SEOUT', c: 'SET' }, { w: 0, n: 'CHICAGA', c: 'CGA' }, { w: 0, n: 'BOSTOM', c: 'BSM' }, { w: 0, n: 'TOKYE', c: 'TKE' }, { w: 0, n: 'HAVANE', c: 'HVE' },
  { w: .4, n: 'ELSEWHERE', c: 'ELS' }, { w: .4, n: 'YESTERDAY', c: 'YDA' }, { w: .5, n: 'NOWHERE', c: 'NWR' }, { w: .5, n: 'TOMORROW', c: 'TMW' }, { w: .6, n: 'THERE', c: 'THR' },
  { w: .8, n: 'HERE', c: 'HRE' }, { w: .8, n: 'LATER', c: 'LTR' }, { w: 1.0, n: 'ABOUT THERE', c: 'ABT' }, { w: 1.0, n: 'THE PLACE YOU MEAN', c: 'TPY' }, { w: 1.2, n: 'THIS AIRPORT', c: 'INF' },
  { w: 1.2, n: 'THE OTHER ONE', c: 'TOO' }, { w: 1.4, n: 'THE SMALL HOURS', c: 'TSH' }, { w: 1.5, n: 'BACK', c: 'BCK' }, { w: 1.6, n: 'HOME', c: 'HOM' }, { w: 1.8, n: 'WHERE YOU LEFT IT', c: 'WYL' },
  { w: 2.0, n: 'NOT LONDOM', c: 'NLD' }, { w: 2.2, n: 'AWAY', c: 'AWY' }, { w: 2.5, n: 'THE HOUSE YOU GREW UP IN', c: 'HYG' }, { w: 2.8, n: 'WITH YOU SHORTLY', c: 'WYS' },
];

// tone: ok (white) go (green) warn (amber) stop (red) dim (grey). `b` is the short form for the split-flap board (≤ 10).
export const REMARKS = [
  { w: 0, t: 'ON TIME', b: 'ON TIME', tone: 'ok' }, { w: 0, t: 'BOARDING SOON', b: 'SOON', tone: 'ok' }, { w: 0, t: 'GO TO GATE', b: 'GO TO GATE', tone: 'go' },
  { w: 0, t: 'DELAYED \u221E', b: 'DELAYED \u221E', tone: 'warn' }, { w: 0, t: 'ESTIMATED 03:14', b: 'EXP 03:14', tone: 'ok' }, { w: 0, t: 'GATE OPEN', b: 'OPEN', tone: 'go' },
  { w: .5, t: 'LAST CALL FOR YOU', b: 'LAST CALL', tone: 'stop' }, { w: .5, t: 'DEPARTED TOMORROW', b: 'DEPARTED', tone: 'dim' }, { w: .6, t: 'NOT YET', b: 'NOT YET', tone: 'ok' },
  { w: .8, t: 'HELD FOR YOU', b: 'HELD', tone: 'go' }, { w: .8, t: 'STILL BOARDING', b: 'BOARDING', tone: 'go' }, { w: 1.0, t: 'GATE CLOSING SLOWLY', b: 'CLOSING', tone: 'warn' },
  { w: 1.0, t: 'DIVERTED HERE', b: 'DIVERTED', tone: 'warn' }, { w: 1.2, t: 'YOU HAVE TIME', b: 'WAIT', tone: 'ok' }, { w: 1.4, t: 'DELAYED ONE YEAR', b: 'NEXT YEAR', tone: 'warn' },
  { w: 1.6, t: 'BOARDED QUIETLY', b: 'QUIETLY', tone: 'dim' }, { w: 1.8, t: 'ASK AGAIN', b: 'ASK AGAIN', tone: 'ok' }, { w: 2.0, t: 'CANCELLED, SORRY', b: 'SORRY', tone: 'stop' },
  { w: 2.4, t: 'NOBODY CAME', b: 'NOBODY', tone: 'dim' }, { w: 2.8, t: 'PLEASE LOOK UP', b: 'LOOK UP', tone: 'warn' },
];

const pickUpTo = (r, list, w) => { for (;;) { const e = r.pick(list); if (e.w <= w) return e; } };

/** One departure. `w` is the strangeness of the place; `avoid` and `said` are Sets of the destinations and remarks already on the same screen. */
export function makeFlight(r, w, avoid, said) {
  let d; do d = r.chance(.22 + w * .13) ? pickUpTo(r, DESTINATIONS, w + .5) : r.pick(DESTINATIONS.slice(0, 30)); while (avoid?.has(d.n));
  avoid?.add(d.n);
  const a = r.pick(AIRLINES);
  let m, tries = 0; do m = pickUpTo(r, REMARKS, w + .3); while (said?.has(m.t) && tries++ < 6);      // a screen of identical remarks looks broken
  said?.add(m.t);
  const no = r.chance(.18) ? '314' : String(r.int(1, 9)) + String(r.int(0, 99)).padStart(2, '0');
  let gate = r.chance(.12 + w * .12) ? r.pick(['B\u221E', '0', '\u22123', '\u00D8', '\u221A2', '3:14', '13\u00BD', '?']) : r.pick('ABBBCCD') + r.int(1, 48);
  if (d.n === 'HERE' || d.n === 'THIS AIRPORT') gate = 'HERE';
  return { time: TIME, airline: a.name, hue: a.hue, no: `${a.code} ${no}`, dest: d.n, code: d.c, gate, remark: m.t, short: m.b, tone: m.tone };
}
/** What is shown at the gate that has no number. */
export const LAST_FLIGHT = { airline: 'Still Air', hue: '#d8e6f2', no: 'S1 314', dest: 'ALL DESTINATIONS', remark: 'NOW BOARDING', short: 'BOARDING', tone: 'go' };
/** A full screen of departures for one display. */
export function flightsFor(ctx, n = 0, count = 10) {
  const r = rng(hash(ctx.seed || 1, ctx.i | 0, ctx.row | 0, n, 0xf11d)), w = strangeness(ctx), seen = new Set(), said = new Set();
  return Array.from({ length: count }, () => makeFlight(r, w, seen, said));
}
/**
 * The change you only notice on the second look: one row, sometimes two, becomes slightly different. Edits in place.
 * @returns {number[]} indices of the rows that changed
 */
export function mutateFlights(list, r, w) {
  const touched = [], times = r.chance(.25) ? 2 : 1;
  for (let k = 0; k < times; k++) {
    const at = r.int(0, list.length - 1), f = list[at], what = r();
    if (what < .5) { const m = pickUpTo(r, REMARKS, w + .6); f.remark = m.t; f.short = m.b; f.tone = m.tone; }
    else if (what < .72) f.gate = r.pick(['B\u221E', 'B22', 'B23', '0', '\u22123', 'C22', '3:14', '?', '\u00D8']);
    else if (what < .9) list[at] = makeFlight(r, w + .5, new Set(list.map(o => o.dest)));
    else { f.dest = 'HOME'; f.code = 'HOM'; f.remark = 'NOT YET'; f.short = 'NOT YET'; f.tone = 'ok'; }
    touched.push(at);
  }
  return touched;
}

/** What one screen shows: { mode: 'board' | 'cursor' | 'message', title, flights, message, page }. */
export function screenFor(ctx, n = 0) {
  const w = strangeness(ctx), r = rng(hash(ctx.seed || 1, ctx.i | 0, ctx.row | 0, n, 0x5c4e)), x = r();
  if (x < .06 + w * .055) return { mode: 'cursor' };
  if (x < .10 + w * .10) return { mode: 'message', message: r.pick(SCREEN_MESSAGES) };
  return { mode: 'board', title: 'Departures', page: r.int(1, 9), flights: flightsFor(ctx, n, 10) };
}
export const SCREEN_MESSAGES = [
  ['Information will be shown', 'when it is needed.'], ['Please keep watching', 'this screen.'], ['All flights are', 'the next flight.'],
  ['Your flight is not listed', 'to avoid worrying you.'], ['Nothing has changed', 'since you last looked.'], ['Thank you.', 'You may look away now.'],
];

/* ------------------------------------------------------ split-flap rows --------------------------------------------------- */

/** "03:14 S1 314 BUDAPAST     B∞  DELAYED ∞": five fields in forty columns. Long destinations push the rest off the board. */
export function boardRow(f, cols = 40) {
  const pad = (s, n) => (s.length > n ? s.slice(0, n) : s.padEnd(n)), head = `${pad(f.time, 5)} ${pad(f.no, 6)} `, room = cols - head.length;
  if (f.dest.length > 12) return pad(head + f.dest, cols);
  return pad(`${head}${pad(f.dest, 12)}${f.gate.length > 3 && f.dest.length < 12 ? `${pad(f.gate, 4)} ` : ` ${pad(f.gate, 4)}`}${pad(f.short, room - 17)}`, cols);      // four letters of gate borrow the gap before them
}
/** Eight rows for the big board in the hub. */
export const boardRows = (ctx, rows = 8, cols = 40) => flightsFor(ctx, 99, rows).map(f => boardRow(f, cols));
/** Things the board says when nobody has asked it anything: eight rows each, to be centred. */
export const BOARD_PHRASES = [
  ['', '', 'IT IS 03:14', '', 'IT HAS BEEN 03:14', '', '', ''], ['', '', '', 'ALL PASSENGERS PLEASE REMAIN', 'WHERE YOU WERE GOING', '', '', ''],
  ['', '', '', 'THANK YOU FOR WAITING', '', '', '', ''], ['', '', '', 'NOW DEPARTING FROM', 'WHERE YOU ARE STANDING', '', '', ''],
  ['', '', '', 'YOUR GATE HAS NOT CHANGED', '', 'YOU MAY HAVE', '', ''], ['', '', '', 'THIS BOARD IS CORRECTED', 'WHEN YOU LOOK AWAY', '', '', ''],
  ['', '', '', 'NOTHING HAS BEEN CANCELLED', 'SO FAR', '', '', ''],
];
/** Centred on the white part of the board: the last ten columns are printed in yellow, for remarks. */
export const centred = (s, cols = 30) => ' '.repeat(Math.max(0, (cols - s.length) >> 1)) + s;
/** The k-th phrase, ready for FlipBoard.setRows(). */
export const boardPhrase = k => BOARD_PHRASES[((k % BOARD_PHRASES.length) + BOARD_PHRASES.length) % BOARD_PHRASES.length].map(s => centred(s));
/** For the moment the way home opens: every line says the same. */
export const homeRows = (rows = 8, cols = 40) => Array.from({ length: rows }, () => boardRow({ time: TIME, no: 'S1 314', dest: 'HOME', gate: 'HERE', short: 'BOARDING' }, cols));

/* ====================================================== overhead signs =================================================== */

// The small second line of a wayfinding sign, from ordinary to over-familiar. Index grows with strangeness.
export const WAY = {
  wc: { label: 'Toilets', subs: ['2 minutes', 'Also ahead', 'As before', 'Nobody is waiting'] },
  claim: { label: 'Baggage reclaim', subs: ['Halls 1\u20133', 'Halls 3\u20131', 'Your bag is early', 'For bags you remember'] },
  transfer: { label: 'Transfers', subs: ['All gates', 'All other gates', 'To further transfers', 'To the same flight'] },
  lounge: { label: 'Meridian Lounge', subs: ['Level 0', 'Open late', 'Still open', 'You are expected'] },
  security: { label: 'Security', subs: ['Lanes 1\u20138', 'Have documents ready', 'Once more, please', 'You did well last time'] },
  exit: { label: 'Exit', subs: ['', 'Also an exit', 'Not this evening', 'Ask when ready'] },
  plane: { label: 'All gates', subs: ['10\u201315 minutes', '15\u201310 minutes', 'Keep going', 'Nearly there'] },
  shop: { label: 'Duty free', subs: ['Open', 'Open late', 'Open later', 'You have nothing to declare'] },
  info: { label: 'Information', subs: ['', 'Unattended', 'On request', 'We have your details'] },
  arrive: { label: 'Arrivals', subs: ['', 'Hall 2', 'Not yet', 'Someone has come for you'] },
  depart: { label: 'Departures', subs: ['', 'Same way', 'Same way back', 'In your own time'] },
  umbrella: { label: 'Lost property', subs: ['Level 0', 'By appointment', 'It has been handed in', 'It asked after you'] },
  cafe: { label: 'Caf\u00E9', subs: ['Open', 'Closes 03:15', 'Closed until 03:14', 'Your table is ready'] },
  rest: { label: 'Quiet area', subs: ['', 'Please lower your voice', 'You are already in it', 'Thank you'] },
  train: { label: 'Trains to city', subs: ['Every 10 minutes', 'Every other 10 minutes', 'Next train 03:14', 'Which city?'] },
  phone: { label: 'Telephones', subs: ['', 'Local calls only', 'It is for you', 'It is still for you'] },
  meet: { label: 'Meeting point', subs: ['', 'You are early', 'Please remember who', 'Wait a little longer'] },
  passport: { label: 'Passport control', subs: ['All passports', 'All other passports', 'Page 3, please', 'It is a good likeness'] },
  lift: { label: 'Lifts', subs: ['Levels 0\u20133', 'Level 0', 'Level 0 only', 'This level'] },
  home: { label: 'Way home', subs: ['Follow signs', 'Follow signs', 'Follow signs', 'Follow signs'] },
};
export function waySub(icon, ctx, salt = 0) {
  const w = strangeness(ctx), e = WAY[icon]; if (!e) return '';
  const lift = hash01(ctx.seed || 1, ctx.i | 0, ctx.row | 0, salt, 0x5b) < .5 ? .9 : -.4;        // half the lines stay ordinary for longer
  return e.subs[Math.max(0, Math.min(3, Math.floor(w * .8 + lift)))];
}

// Signs that disagree with themselves, politely. dir is for a reader of the front face.
const DISAGREE = [
  [['exit', 'Exit', '', 'left'], ['exit', 'Exit', 'Also an exit', 'right']],
  [['plane', 'All gates', '', 'left'], ['plane', 'All other gates', '', 'right']],
  [['umbrella', 'Lost property', '', 'ahead'], ['umbrella', 'Lost property', 'If ahead is closed', 'back']],
  [['transfer', 'Transfers', '', 'left'], ['transfer', 'Transfers', 'From transfers', 'right']],
  [['passport', 'Passport control', '', 'ahead'], ['meet', 'After passport control', 'Before passport control', 'ahead']],
  [['arrive', 'Arrivals', 'Same way', 'left'], ['depart', 'Departures', 'Same way', 'left']],
  [['wc', 'Toilets', 'This way', 'left'], ['wc', 'Toilets', 'That way', 'right']],
  [['exit', 'Exit', 'Via arrivals', 'right'], ['arrive', 'Arrivals', 'Via exit', 'left']],
  [['info', 'Information', 'Ask at the gate', 'left'], ['plane', 'All gates', 'Ask at information', 'right']],
  [['passport', 'All passports', '', 'left'], ['passport', 'Your passport', '', 'right']],
];
/** The five rooms worth finding, by number of the crystal that waits there: icon and words on a sign. */
const PLACES = [['claim', WAY.claim.label], ['shop', WAY.shop.label], ['lounge', WAY.lounge.label], ['security', WAY.security.label], ['plane', 'Gate \u221E']], PLACE_OF = { claim: 0, shop: 1, lounge: 2, security: 3 };
const PLAIN = ['wc', 'claim', 'transfer', 'lounge', 'security', 'exit', 'shop', 'cafe', 'info', 'umbrella', 'rest', 'phone', 'train', 'meet', 'lift', 'arrive'];

/**
 * Items for a sign the engine has no real directions for. Many list the gates; which ones depends on who is reading.
 * heading: +1 or -1 for a reader who walks up or down the pier, 0 for one who comes out of a side corridor and has it across
 * his way; then right = +1 when the higher numbers are on his right.
 * @returns {{label,icon,dir,sub,own?}[]} own: dir is already as this reader sees it, the others are as a reader of the front face does
 */
export function waysFor(ctx, n = 0, heading = 1, right = 1) {
  const r = rng(hash(ctx.seed || 1, ctx.i | 0, ctx.row | 0, n, 0x3a9)), w = strangeness(ctx);
  if (r() < .12 + w * .14) return r.pick(DISAGREE).map(([icon, label, sub, dir]) => ({ icon, label, sub, dir, joke: true }));
  const out = [], used = new Set(), gates = r.chance(.6), dirs = gates ? (heading ? ['left', 'right'] : ['ahead']) : r.chance(.5) ? ['left', 'ahead', 'right'] : ['left', 'right', 'right'], count = gates ? r.int(heading ? 1 : 0, dirs.length) : r.int(2, 3);
  if (gates) for (const [s, dir] of heading ? [[heading, 'ahead']] : [[-right, 'left'], [right, 'right']]) out.push({ icon: 'plane', label: gateRange(ctx, s), sub: '', dir, own: true });
  for (let k = 0; k < count; k++) {
    let icon; do icon = r.pick(PLAIN); while (used.has(icon)); used.add(icon);
    out.push({ icon, label: WAY[icon].label, sub: waySub(icon, ctx, k), dir: !gates && count === 2 && k === 1 ? 'right' : dirs[(k + n) % (gates ? dirs.length : count)] });
  }
  return out;
}

/**
 * Gate numbers may lie and lifts may lead nowhere, but a sign to one of the five rooms is right: it is the only help there is.
 * Takes the items of a sign, turns those the way the rooms really lie, drops the room the sign hangs in, and names one that
 * somebody still has to find, mostly the nearest.
 * @param ctx.places [{ id, to: [dx, dz], dist, found }] nearest first, without the room itself
 */
export function trueWays(items, ctx, n = 0, room = 3) {
  const places = ctx.places; if (!places) return items.slice(0, room);
  const out = []; for (const it of items.slice(0, room)) { const id = PLACE_OF[it.icon]; if (id === undefined) { out.push(it); continue; } const p = places.find(q => q.id === id); if (p) out.push({ ...it, to: p.to, id }); }
  const open = places.filter(p => !p.found), h = k => hash01(ctx.seed || 1, ctx.i | 0, ctx.row | 0, n, k);
  const helps = n === 0 ? h(0x71) < .88 : !out[0]?.joke && h(0x71) < (room > 1 ? .55 : .35);                     // the first sign of a hall nearly always; the others may be as odd as they like
  if (open.length && helps && !out.some(it => open.some(p => p.id === it.id))) {
    const x = h(0x72), p = open[Math.min(open.length - 1, x < .6 ? 0 : x < .88 ? 1 : 2)], [icon, label] = PLACES[p.id], min = Math.max(1, Math.round(p.dist / 90));
    const it = { icon, label, id: p.id, to: p.to, sub: p.id === 4 ? 'Last call' : h(0x73) < .5 ? min + (min > 1 ? ' minutes' : ' minute') : waySub(icon, ctx, n) }; if (out.length < room) out.push(it); else out[out.length - 1] = it;
  }
  return out.length ? out : [{ icon: 'wc', label: WAY.wc.label, sub: '', dir: 'ahead' }];
}

/* ====================================================== exits, lanes, belts ============================================== */

/** The running figure slows down with distance: 'run' | 'back' | 'stand' | 'sit'. */
export function exitPose(ctx, n = 0) {
  const w = strangeness(ctx), x = hash01(ctx.seed || 1, ctx.i | 0, ctx.row | 0, n, 0xe41);
  return x > w * .17 ? 'run' : x < w * .05 ? 'sit' : x < w * .1 ? 'back' : 'stand';
}
const LANES = [
  { w: 0, t: 'All passengers' }, { w: 0, t: 'All passengers' }, { w: 0, t: 'Families' }, { w: 0, t: 'Priority' }, { w: 0, t: 'Crew' },
  { w: .4, t: 'Families, crew and you' }, { w: .6, t: 'All other passengers' }, { w: .8, t: 'Passengers with nothing' }, { w: 1.2, t: 'Closed until you are ready' }, { w: 1.6, t: 'Second attempts' },
];
/** Security lane n (1-based). open decides arrow or cross. */
export function laneText(ctx, n = 1) {
  const r = rng(hash(ctx.seed || 1, ctx.i | 0, ctx.row | 0, n, 0x1a9e)), e = pickUpTo(r, LANES, strangeness(ctx) + .6);
  return { n, text: e.t, open: !e.t.startsWith('Closed') && r.chance(.7) };
}
/** Baggage belt n (1-based). */
export function beltText(ctx, n = 1) {
  const r = rng(hash(ctx.seed || 1, ctx.i | 0, ctx.row | 0, n, 0xbe17)), w = strangeness(ctx), f = makeFlight(r, w + .6);
  const status = pickUpTo(r, [{ w: 0, t: 'First bag 03:14' }, { w: 0, t: 'Bags on belt' }, { w: .3, t: 'Last bag 03:14' }, { w: .5, t: 'One bag remaining' }, { w: .9, t: 'Yours is next' }, { w: 1.3, t: 'All bags belong to someone' }], w + .5);
  return { n, flight: f.no, from: f.dest, status: status.t };
}

/* ====================================================== notices ========================================================== */

// look: info (blue) | plain (white) | care (yellow) | log (a table) | slate (dark plaque). Lines wrap by themselves.
export const NOTICES = [
  { look: 'plain', icon: 'bag', title: 'Unattended items', body: ['Please do not leave your belongings unattended.', 'Please do not leave.'] },
  { look: 'info', icon: 'clock', title: 'Time', body: ['For your convenience the time is 03:14.', 'Please adjust your watch.'] },
  { look: 'care', icon: 'walkway', title: 'Moving walkway', body: ['Stand on the right.', 'Walk on the left.', 'Wait in the middle.'] },
  { look: 'info', icon: 'umbrella', title: 'Lost property', body: ['Items are returned in the order in which they were missed.'] },
  { look: 'plain', icon: 'rest', title: 'Quiet, please', body: ['Passengers are listening.'] },
  { look: 'plain', icon: 'info', title: 'About this corridor', body: ['This corridor is the same length in both directions.'] },
  { look: 'log', icon: 'clock', title: 'Cleaning record', body: ['03:14|M.', '03:14|M.', '03:14|M.', '03:14|M.', '03:14|you'] },
  { look: 'care', icon: 'exit', title: 'In an emergency', body: ['Walk calmly to the nearest exit.', 'If there is no exit, continue to walk calmly.'] },
  { look: 'info', icon: 'cafe', title: 'Drinking water', body: ['The water here is safe to drink.', 'We checked again after you asked.'] },
  { look: 'plain', icon: 'seat', title: 'Seating', body: ['These seats are reserved for passengers who are waiting for someone.'] },
  { look: 'plain', icon: 'info', title: 'View', body: ['The view is being repaired.', 'We apologise for the appearance of the apron.'] },
  { look: 'slate', icon: 'camera', title: 'Photography', body: ['You may appear in other passengers\u2019 photographs.'] },
  { look: 'info', icon: 'meet', title: 'Meeting point', body: ['If you have agreed to meet someone, please remember who.'] },
  { look: 'plain', icon: 'info', title: 'Your comments', body: ['Thank you for your comments.', 'We have read all of them, including the ones you did not send.'] },
  { look: 'info', icon: 'lift', title: 'Lift', body: ['This lift serves this floor only.'] },
  { look: 'slate', icon: 'machine', title: 'Vending', body: ['There is one vending machine in this terminal.', 'It is not out of order.'] },
  { look: 'care', icon: 'security', title: 'No admittance', body: ['Passengers may not pass this point.', 'Passengers past this point, please carry on.'] },
  { look: 'log', icon: 'clock', title: 'Length of stay', body: ['Up to 1 hour|free', 'Up to 1 night|free', 'Longer|please ask'] },
  { look: 'plain', icon: 'umbrella', title: 'Found', body: ['One shoe (left).', 'One umbrella.', 'One name.', 'Ask at any desk.'] },
  { look: 'info', icon: 'info', title: 'Languages', body: ['Our staff speak English, Fran\u00E7ais, Deutsch and quietly.'] },
  { look: 'slate', icon: 'phone', title: 'Silent terminal', body: ['We do not make general announcements.', 'If you hear one, it is for you.'] },
  { look: 'plain', icon: 'info', title: 'Your patience', body: ['Your patience has been received.', 'Thank you.'] },
  { look: 'care', icon: 'info', title: 'Works ahead', body: ['This pier is being extended.', 'Expected completion: further along.'] },
  { look: 'info', icon: 'wifi', title: 'Free Wi-Fi', body: ['Network: TERMINAL-GUEST', 'Password: the one you always use'] },
  { look: 'plain', icon: 'bag', title: 'Cabin baggage', body: ['One bag. One coat.', 'Nothing you cannot carry home.'] },
  { look: 'info', icon: 'passport', title: 'Passport control', body: ['Please open your passport at the photograph.', 'Check that it is still you.'] },
  { look: 'slate', icon: 'plane', title: 'Terminal \u221E', body: ['This stone was laid on the first day of construction.', 'Construction is continuing.'] },
  { look: 'plain', icon: 'liquid', title: 'Liquids', body: ['Tears up to 100 ml may be carried in the cabin.'] },
  { look: 'care', icon: 'umbrella', title: 'Wet floor', body: ['It has been raining indoors.', 'It has stopped.'] },
];
/** Notice n of a cell; none repeats along a pier within any fourteen cells. */
export function noticeFor(ctx, n = 0) { return deal(NOTICES, (ctx.i | 0) * 2 + n, hash(ctx.seed || 1, ctx.row | 0, 0x0072)); }

/** The tiny asset number in the corner of every sign, which is where the maintenance department keeps its secrets. */
export const assetTag = (ctx, n = 0) => `T\u221E-${pierLetter(ctx.row || 0)}${plain(ctx.i | 0)}-${String(hash(ctx.seed || 1, ctx.i | 0, ctx.row | 0, n) % 1000).padStart(3, '0')}`;
