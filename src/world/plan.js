// The building as a plan: for the map in the player's hand and for the directory boards in the junctions.
//
// The lattice of world.js comes round again after 384 m along a pier and 192 m across, so one sheet shows all there is. The Machine is
// at 0,0; x runs to the right and z down, in metres, as in the world. What the sheet says about a place is what the signs there
// say: gate numbers come from the same generator, for the very halls the player is among, and change with them.
//
// Nothing here needs a document. planOf() is plain data, and paintPlan() draws it with whatever 2D context it is handed.
import { SANS } from '../core/fonts.js';
import { COLOR } from '../ui/theme.js';
import { hash01 } from '../core/rng.js';
import { gateLabel } from './lore.js';
import { PLACES } from './messages.js';
import { drawPi, drawRoot, pictogram } from './pictograms.js';

/** One whole period of the building, the Machine at 0,0; x to the right, z down. */
export const SHEET = { x0: -192, x1: 192, z0: -48, z1: 144 };
const CELL = 24, HALF = 12, LONG = 384, DEEP = 192, SECOND = 96;
/** The modules that hold the five crystals, by number; and the signs for them. */
const ROOMS = ['baggage', 'dutyfree', 'lounge', 'security', 'gate_inf'];
export const SIGNS = ['claim', 'shop', 'lounge', 'security', 'plane'];
const wrap = (v, from, span) => { const q = (v - from) % span; return from + (q < 0 ? q + span : q); };

/** Where the gates of a module are, in its own metres: the boarding door in the window wall. */
const DOORS = { gate_a: [[-8.4, -12], [8.4, 12]], gate_b: [[-8.4, -12]] };

const kept = new WeakMap();
/**
 * The printed part as plain data, for somebody at (px, pz) in the world: the halls one can walk to from there without crossing an edge
 * of the sheet. It changes when somebody does cross one, and when a crystal has been found, which makes the signs a little stranger;
 * until then the same object comes back, so it may be asked for in every frame.
 * { key, seed, stage, hub: [cx, cz], halls: [{ cx, cz, x, z, name, labels, arts, flip }], bridges: [{ x, z0, z1 }], rooms: [{ id, x, z }], planes: [[x, z, nose]] }
 */
export function planOf(world, px, pz) {
  const seed = world.seed, stage = world.mood | 0, kx = Math.round(px / LONG), kz = Math.floor((pz - SHEET.z0) / DEEP); let list = kept.get(world); if (!list) kept.set(world, list = []);
  for (let i = 0; i < list.length; i++) { const o = list[i]; if (o.kx === kx && o.kz === kz && o.plan.seed === seed && o.plan.stage === stage && o.rows === world.rows) return o.plan; }
  const hub = world.locate('hub', kx * LONG, kz * DEEP), halls = [], rooms = [], planes = [];
  for (const [z, cz] of [[0, hub[1]], [SECOND, hub[1] + 4]]) for (let o = -8; o <= 8; o++) {                                  // the halls at both ends are one and the same place, half on either edge
    const cx = hub[0] + o, name = world.rows[z ? 1 : 0][(o + 16) % 16], labels = [], arts = []; for (let n = 0; n < (DOORS[name]?.length || 0); n++) { const l = gateLabel({ i: cx, row: cz / 4, lap: 0, seed, stage }, n); labels.push(l.text); arts.push(l.art || ''); }
    halls.push({ cx, cz, x: o * CELL, z, name, labels, arts, flip: !!world.turnOf?.(name, cx, cz) }); const id = ROOMS.indexOf(name); if (id >= 0 && o < 8) rooms.push({ id, x: o * CELL, z });
  }
  rooms.sort((a, b) => a.id - b.id);
  const bridges = [SHEET.x0, 0, SHEET.x1].flatMap(x => [{ x, z0: SHEET.z0, z1: -HALF }, { x, z0: HALF, z1: SECOND - HALF }, { x, z0: SECOND + HALF, z1: SHEET.z1 }]);
  // the aircraft that stand there, by the same rule as in outside.js: noses towards one pier or the other, between every second pair of halls
  for (const a of [hub[1] / 4 - 1, hub[1] / 4, hub[1] / 4 + 1]) for (let o = -7; o < 8; o += 2) { const k = (o + 16) % 16, h = hash01(hub[0] + o, a, 501); if (h >= .20 && k !== 3 && (k !== 11 || a & 1)) planes.push([o * CELL, (a - hub[1] / 4) * SECOND + 48 + (h < .62 ? -13 : 13), h < .62 ? -1 : 1]); }
  const plan = { key: `${seed}:${hub}:${stage}`, seed, stage, hub: [hub[0], hub[1]], halls, bridges, rooms, planes }; list.unshift({ kx, kz, rows: world.rows, plan }); if (list.length > 3) list.pop(); return plan;
}
/** A point of the world on the sheet. The edges meet: whatever leaves on one side comes in on the other. */
export function onSheet(plan, px, pz, out = [0, 0]) { out[0] = wrap(px - plan.hub[0] * CELL, SHEET.x0, LONG); out[1] = wrap(pz - plan.hub[1] * CELL, SHEET.z0, DEEP); return out; }

// ---------------------------------------------------------------- from metres to paper
/** Points per metre along the piers, and across the apron between them: halls stay square whatever the shape of the sheet, and the apron takes what is left. */
const scales = (r, upright) => { const k = (upright ? r.h : r.w) / LONG; return [k, ((upright ? r.w : r.h) - 4 * HALF * k) / (DEEP - 4 * HALF)]; };
const across = (z, k, q) => (z <= -HALF ? (z + 48) * q : z <= HALF ? 36 * q + (z + HALF) * k : z <= 84 ? 36 * q + 24 * k + (z - HALF) * q : z <= 108 ? 108 * q + 24 * k + (z - 84) * k : 108 * q + 48 * k + (z - 108) * q);
/** Where a point of the sheet lies in that rectangle: [x, y]. Upright sheets are turned clockwise by a quarter: what was up is right. */
export function pointOn(r, sx, sz, upright = false, out = [0, 0]) {
  const k = (upright ? r.h : r.w) / LONG, q = ((upright ? r.w : r.h) - 4 * HALF * k) / (DEEP - 4 * HALF), a = across(sz, k, q), l = (sx + 192) * k; if (upright) { out[0] = r.x + r.w - a; out[1] = r.y + l; } else { out[0] = r.x + l; out[1] = r.y + a; } return out;
}
/** Which way on the paper somebody looks who looks along `yaw`: radians clockwise from up. */
export const headingOn = (yaw, upright = false) => -yaw + (upright ? Math.PI / 2 : 0);

// ---------------------------------------------------------------- the furniture, in metres of the module: x0, z0, x1, z1
const SEATS = {
  gate_a: [[-4.2, -11.6, -2.6, -6.8], [-.6, -11.6, 1, -6.8], [3, -11.6, 4.6, -6.8], [-4.6, 6.8, -3, 11.6], [-1, 6.8, .6, 11.6], [2.6, 6.8, 4.2, 11.6]],
  gate_b: [[-5.1, -9.9, 5.1, -9.2], [7, -9.9, 11.8, -9.2], [-5.1, -7.7, 2.5, -7], [7, -7.7, 11.8, -7], [-10.3, 6.8, -3.8, 7.6]],
  junction: [[-9.8, 7, -7.4, 7.8], [7.3, -8, 11.5, -7.2], [7.7, 10.4, 9.5, 11.2], [-7.5, -10.9, -5.3, -10.3]],
  transit: [[-8, -11, -5.5, -10.2], [-5.2, -11, -2.7, -10.2], [.5, -11, 3, -10.2]],
};
const DESKS = { gate_a: [[-5.9, -10.9, -5.1, -8.5], [5.1, 8.5, 5.9, 10.9]], gate_b: [[-5.9, -10.9, -5.1, -8.5]] };
/** What passengers do not get to see: service rooms behind the walls. */
const BACK = { gate_b: [[-12, 9.2, -.8, 12], [4.9, 9.2, 12, 12]], transit: [[-12, 7.6, 12, 12]] };
const TERRACE = { transit: [[-12, -12, 12, -8.3]] };
const APRON = '#2c4753';                                   // the one tint on the sheet: night, printed thin
const PLANE = [0, 17.6, 1.7, 15.2, 2, 10, 2, 5.2, 16.9, -4.6, 16.9, -7.2, 2, -2.9, 1.6, -12.4, 6.4, -16.6, 6.4, -18.6, 0, -17];      // half an aircraft, nose first, where x is the wing

/** One line of type, condensed a little before it is made smaller. Returns its width. */
function put(g, str, x, y, size, { weight = 700, align = 'left', max = Infinity } = {}) {
  g.font = `${weight} ${size}px ${SANS}`; let w = g.measureText(str).width, s = 1; if (w > max) { s = Math.max(.86, max / w); if (w * s > max) { size *= max / (w * s); g.font = `${weight} ${size}px ${SANS}`; w = g.measureText(str).width; } }
  g.textAlign = 'left'; g.textBaseline = 'alphabetic'; w *= s; const at = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x; if (s < 1) { g.save(); g.translate(at, y); g.scale(s, 1); g.fillText(str, 0, 0); g.restore(); } else g.fillText(str, at, y); return w;
}
/** A gate's number as its sign has it, oddities included. (x, y) is the near end of the line it stands on. Returns its width. */
function gateNumber(g, text, art, x, y, size, align, max) {
  const left = align === 'left', wide = s => { g.font = `700 ${size}px ${SANS}`; return g.measureText(s).width; }, from = w => (left ? x : x - w); let w = size; g.save();
  switch (art) {
    case 'mirror': w = wide(text); g.translate(from(w) + w, y); g.scale(-1, 1); put(g, text, 0, 0, size); break;
    case 'fallen': { const a = wide(text[0]), e = wide(text[1]); w = a + size * .78; put(g, text[0], from(w), y, size); g.translate(from(w) + a + size * .42, y - size * .33); g.rotate(Math.PI / 2 - .04); put(g, text[1], -e / 2, size * .36, size); break; }
    case 'sup': { const a = wide(text[0]); w = a + size * .4; put(g, text[0], from(w), y, size); put(g, '2', from(w) + a + size * .03, y - size * .34, size * .6); break; }
    case 'tally': {
      const step = size * .17, t = size * .085, h = size * .72, n = +text; w = Math.ceil(n / 5) * step * 5.2 - step * 1.6; let at = from(w);
      for (let left = n; left > 0; left -= 5, at += step * 5.2) { for (let k = 0; k < Math.min(4, left); k++) g.fillRect(at + k * step, y - h, t, h); if (left >= 5) { g.save(); g.translate(at + step * 1.6, y - h / 2); g.rotate(-.72); g.fillRect(-step * 2.5, -t / 2, step * 5, t); g.restore(); } } break;
    }
    case 'root': { const cap = size * .62, a = wide('2') * .86; w = cap * .78 + a; g.strokeStyle = g.fillStyle; put(g, text.slice(1), drawRoot(g, from(w), y, cap, a), y, size * .86); break; }
    case 'overprint': w = size * .8; g.globalAlpha *= .3; for (const c of '0123456789') put(g, c, from(w) + w / 2, y, size, { align: 'center' }); break;
    case 'faded': g.globalAlpha *= .26; w = put(g, text, x, y, size, { align, max }); break;
    default: if (text === '\u03c0') drawPi(g, from(w = size * .74), y, size); else w = put(g, text, x, y, size, { align, max });              // Inter has no pi
  }
  g.restore(); return w;
}

const TILT = [[1, 1], [-1, 1], [-1, -1], [1, -1]], ROUND = 10, DOOR_X = Math.atan2(4.4, 9), DOOR_Z = Math.atan2(4, 9.17);      // the rotunda: its radius, and half the angle of its doors along and across the pier
/**
 * Paint the plan into a rectangle.
 *   known    which of the five rooms are named; the others are "Not shown on this edition"
 *   upright  turned by a quarter, for tall sheets; everything that is read stays upright
 *   here     [x, z] on the sheet for a printed "You are here"
 *   small    for little paper and poor eyes: fewer and heavier lines, no gate numbers
 *   ink, paper   the two colours of the print; paper is only used for what is cut out of black, for aircraft, and behind red type
 *   type     how large the lettering is, 1 by default
 * @returns where it has put lettering, as [x0, y0, x1, y1], for somebody who wants to write something else on it
 */
export function paintPlan(g, plan, r, { known = [], upright = false, here = null, small = false, ink = COLOR.ink, paper = COLOR.paper, type = 1, names = true } = {}) {
  const [k, q] = scales(r, upright), u = CELL * k, turn = upright ? Math.PI / 2 : 0, bold = small ? 1.45 : 1, spur = small ? 5.6 : 8.2, words = [], P = (x, z) => pointOn(r, x, z, upright);
  const shade = (a, draw) => { g.globalAlpha = a; draw(); g.globalAlpha = 1; }, line = (w, draw) => { g.lineWidth = w * bold; g.beginPath(); draw(); g.stroke(); }, boxes = list => { for (const [x0, z0, x1, z1] of list || []) g.fillRect(x0, z0, x1 - x0, z1 - z0); };
  /** Draw in the metres of a place: x along the pier, y across it. */
  const inside = (x, z, flip, draw) => { const [X, Y] = P(x, z); g.save(); g.translate(X, Y); g.rotate(turn + (flip ? Math.PI : 0)); g.scale(k, k); draw(); g.restore(); };
  const rect = (x0, z0, x1, z1) => { const a = P(x0, z0), b = P(x1, z1); g.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])); };
  const noted = (x, y, w, size, align) => { if (!w) return; const x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x; words.push([x0, y - size * .78, x0 + w, y + size * .16]); };
  /** The two long walls of a hall, with a gap where a bridge leaves. */
  const walls = open => line(.42, () => { for (const s of [-HALF, HALF]) { g.moveTo(-HALF, s); if (open) { g.lineTo(-4, s); g.moveTo(4, s); } g.lineTo(HALF, s); } });
  g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); g.lineJoin = 'round'; g.lineCap = 'butt'; g.strokeStyle = ink;

  // ---- the apron: a tint with the building left out of it, and the aircraft nearly
  g.beginPath(); g.rect(r.x, r.y, r.w, r.h); rect(SHEET.x0, -HALF, SHEET.x1, HALF); rect(SHEET.x0, SECOND - HALF, SHEET.x1, SECOND + HALF); for (const b of plan.bridges) rect(b.x - 4, b.z0, b.x + 4, b.z1); g.fillStyle = APRON; shade(.19, () => g.fill('evenodd'));
  g.fillStyle = paper; if (!small) for (const [x, z, nose] of plan.planes || []) inside(x, z, nose < 0, () => { g.beginPath(); g.moveTo(0, PLANE[1]); for (let i = 2; i < PLANE.length; i += 2) g.lineTo(PLANE[i], PLANE[i + 1]); for (let i = PLANE.length - 2; i >= 0; i -= 2) g.lineTo(-PLANE[i], PLANE[i + 1]); g.closePath(); shade(.42, () => g.fill()); });
  g.fillStyle = ink; for (const b of plan.bridges) bridge(b); for (const h of plan.halls) hall(h); machineName(); if (here) youAreHere(); g.restore(); return words;

  /** Glass on both sides, moving walkways on one. */
  function bridge({ x, z0, z1 }) {
    const a = P(x, z0), c = P(x, z1), L = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.round(L / (CELL * q)), d = L / n; g.save(); g.translate(a[0], a[1]); g.rotate(Math.atan2(c[1] - a[1], c[0] - a[0]) - Math.PI / 2);
    line(.42 * k, () => { for (const s of [-4, 4]) { g.moveTo(s * k, 0); g.lineTo(s * k, L); } }); if (!small) shade(.55, () => line(.16 * k, () => { for (const e of [1.45, 2.95]) for (let i = 0; i < n; i++) g.rect((e - .62) * k, d * (i + .1), 1.24 * k, d * .8); })); g.restore();
  }
  function hall(h) {
    const id = ROOMS.indexOf(h.name); if (id >= 0) return room(h, id); if (h.name === 'hub') return inside(h.x, h.z, false, rotunda);
    inside(h.x, h.z, h.flip, () => {
      const open = h.name === 'junction'; shade(.055, () => boxes(open ? [[-12, -12, -4, -5.2], [4, -12, 12, -5.2], [-12, 5.2, -4, 12], [4, 5.2, 12, 12]] : [[-12, -12, 12, -5.2], [-12, 5.2, 12, 12]])); shade(.30, () => boxes(BACK[h.name])); shade(.12, () => boxes(TERRACE[h.name]));
      if (!small) { shade(.46, () => boxes(SEATS[h.name])); shade(.85, () => { boxes(DESKS[h.name]); g.beginPath(); for (const x of [-6, 6]) for (const z of [-5.7, 5.7]) { g.moveTo(x + .42, z); g.arc(x, z, .42, 0, 7); } g.fill(); }); }
      if (h.name === 'transit') shade(.7, () => line(.2, () => { g.rect(-9, -1.5, 18, 1.35); g.rect(-9, .15, 18, 1.35); if (!small) for (let x = -6; x <= 6; x += 3) for (const s of [-1, 1]) { const y = s * .825; g.moveTo(x - s * .35, y - .45); g.lineTo(x + s * .35, y); g.lineTo(x - s * .35, y + .45); } }));
      if (open) star(); walls(open); line(.42, () => { for (const b of BACK[h.name] || []) { g.moveTo(b[0], b[1]); g.lineTo(b[2], b[1]); } });
    });
    // its gates: the stump of a jet bridge, and the number beside it
    DOORS[h.name]?.forEach(([dx, dz], n) => {
      const s = h.flip ? -1 : 1, x = h.x + dx * s, out = Math.sign(dz * s), go = -Math.sign(dx * s); inside(x, h.z + dz * s, out < 0, () => { g.rotate(.16); shade(.3, () => g.fillRect(-1.05, 0, 2.1, spur)); line(.34, () => g.rect(-1.05, 0, 2.1, spur)); g.fillRect(-1.5, spur - .6, 3, 1.6); });
      if (small) return; const size = u * .152 * type, [X, Y] = P(x + go * (upright ? 2.6 : 2.3), h.z + out * HALF), al = upright ? (out > 0 ? 'right' : 'left') : go > 0 ? 'left' : 'right', tx = upright ? X - out * size * .5 : X, ty = upright ? Y + (go > 0 ? size * .72 : 0) : Y + (out > 0 ? size * 1.15 : -size * .45);
      noted(tx, ty, gateNumber(g, h.labels[n], h.arts?.[n], tx, ty, size, al, (upright ? 11 : 17) * k), size, al);
    });
  }
  /** One round hall, four ways out, and the one thing on this sheet that is not black. */
  function rotunda() {
    g.fillStyle = COLOR.yellow; g.beginPath(); g.arc(0, 0, ROUND, 0, 7); g.fill(); g.fillStyle = ink; const a = DOOR_X, b = Math.PI / 2 - DOOR_Z;
    for (const [sx, sz] of TILT) { const on = t => [sx * Math.cos(a + (b - a) * t) * ROUND, sz * Math.sin(a + (b - a) * t) * ROUND]; shade(.3, () => { g.beginPath(); g.moveTo(sx * 12, sz * 5.2); g.lineTo(sx * 12, sz * 12); g.lineTo(sx * 4, sz * 12); for (let i = 8; i >= 0; i--) g.lineTo(...on(i / 8)); g.closePath(); g.fill(); }); line(.95, () => { for (let i = 0; i <= 8; i++) i ? g.lineTo(...on(i / 8)) : g.moveTo(...on(0)); }); }
    walls(true); g.rotate(-turn); pictogram(g, 'machine', -6.3, -6.2, 12.6, COLOR.ink, COLOR.yellow);
  }
  function machineName() { const size = u * (small ? .215 : .175) * type, [X, Y] = P(upright ? -4 : -5.6, HALF), x = upright ? X - size * .7 : X, y = upright ? Y - size * .5 : Y + size * 1.22; noted(x, y, put(g, 'The machine', x, y, size, { align: 'right' }), size, 'right'); }
  /** Brass in the floor of every junction: nine points, one more than a compass has. */
  function star() { shade(.55, () => { g.beginPath(); for (let i = 0; i < 18; i++) { const a = -Math.PI / 2 + i * Math.PI / 9, d = i & 1 ? 1 : 3.2; i ? g.lineTo(Math.cos(a) * d, Math.sin(a) * d) : g.moveTo(Math.cos(a) * d, Math.sin(a) * d); } g.closePath(); g.fill(); }); }
  /** One of the five. Who knows it gets a name and a sign; who does not gets a hall like any other, and an apology. */
  function room(h, id) {
    const [X, Y] = P(h.x, h.z), s = u / 2;
    if (!known[id]) {
      const size = u * (small ? .135 : .126) * type, lines = ['Not shown', 'on this', 'edition']; g.save(); g.beginPath(); g.rect(X - s, Y - s, u, u); g.rect(X - u * .37, Y - size * 1.9, u * .74, size * 3.75); g.clip('evenodd'); g.lineWidth = .13 * k * bold; g.beginPath(); for (let d = -u; d < u; d += u * .062) { g.moveTo(X + d - s, Y + s); g.lineTo(X + d + s, Y - s); } shade(.5, () => g.stroke()); g.restore();
      shade(.82, () => lines.forEach((t, i) => put(g, t, X, Y + size * (.36 + (i - 1) * 1.14), size, { weight: 500, align: 'center', max: u * .72 }))); inside(h.x, h.z, false, () => walls(false)); return;
    }
    const lines = id === 1 || id === 4 ? [PLACES[id]] : PLACES[id].split(' '), size = u * (small ? .195 : .16) * type, plate = u * (names ? .45 : .74), top = names ? Y - s + u * (lines.length > 1 ? .07 : .15) : Y - plate / 2; if (id === 4) inside(h.x, h.z, false, () => { g.fillRect(-1.5, -36.5, 3, 25); g.beginPath(); g.arc(0, -36.5, 2, 0, 7); g.fill(); });              // the bridge at the end of which there is no aircraft
    line(.95 * k, () => g.rect(X - s, Y - s, u, u)); g.beginPath(); g.roundRect(X - plate / 2, top, plate, plate, plate * .09); g.fill(); pictogram(g, SIGNS[id], X - plate * .37, top + plate * .13, plate * .74, paper, ink); if (names) lines.forEach((t, i) => put(g, t, X, Y + s - u * .11 - (lines.length - 1 - i) * size * 1.06, size, { align: 'center', max: u * .88 })); words.push([X - s, Y - s, X + s, Y + s]);
  }
  function youAreHere() {
    const R = u * .17, [X, Y] = P(here[0], here[1]), x = Math.max(r.x + R * 1.3, Math.min(r.x + r.w - R * 1.3, X)), y = Math.max(r.y + R * 1.3, Math.min(r.y + r.h - R * 1.3, Y)), size = u * (small ? .26 : .21) * type, side = here[1] > 48 === upright ? 1 : -1;       // towards the middle of the sheet
    paintHere(g, x, y, R * 2, { paper, label: 'You are here', type: size, dx: upright ? side * u * .62 : 0, dy: upright ? 0 : side * u * .9, align: upright ? (side < 0 ? 'right' : 'left') : x > r.x + r.w * .8 ? 'right' : 'left' });
  }
}

const RED = '#d6291c';
/**
 * You are here. s is the width of the disc; turn, radians clockwise from up, points its nose the way one looks (null: no nose).
 * label: the words, `type` points high, at the end of a line that leads (dx, dy) away from the disc, off whatever it stands on. Lines
 * that go up or down have the words on the side `align` runs to; level ones end at the words. gap0 to gap1, measured from the disc, is
 * left out of a line that goes up or down, because something else is written there.
 */
export function paintHere(g, x, y, s, { turn = null, label = '', type = s, dx = 0, dy = 0, gap0 = 0, gap1 = 0, align = 'left', paper = COLOR.paper, color = RED } = {}) {
  const R = s / 2; g.save(); g.translate(x, y); g.lineJoin = g.lineCap = 'round';
  if (label) {
    const level = Math.abs(dx) > Math.abs(dy), side = align === 'right' ? -1 : 1, tx = level ? dx + Math.sign(dx) * type * .32 : side * type * .36, ty = level ? dy + type * .36 : dy + (dy < 0 ? type * .72 : 0);
    g.font = `700 ${type}px ${SANS}`; g.textBaseline = 'alphabetic'; g.textAlign = align; for (let over = 0; over < 2; over++) { g.strokeStyle = over ? color : paper; g.lineWidth = type * (over ? .13 : .34); g.beginPath(); g.moveTo(0, 0); if (gap1 !== gap0) { g.lineTo(0, gap0); g.moveTo(0, gap1); } g.lineTo(dx, dy); g.stroke(); if (!over) { g.lineWidth = type * .36; g.strokeText(label, tx, ty); } } g.fillStyle = color; g.fillText(label, tx, ty);
  }
  g.save(); if (turn !== null) g.rotate(turn); g.beginPath(); if (turn === null) g.arc(0, 0, R, 0, 7); else { g.arc(0, 0, R, -Math.PI / 2 + .78, -Math.PI / 2 - .78 + Math.PI * 2); g.lineTo(0, -R * 2.05); g.closePath(); } g.lineWidth = s * .24; g.strokeStyle = paper; g.stroke(); g.fillStyle = color; g.fill(); g.restore();
  g.fillStyle = paper; g.beginPath(); g.arc(0, 0, R * .36, 0, 7); g.fill(); g.restore();
}

/** Where the plate of the car may lie, in its own widths: on the spot, then around it; the last are for a car at the edge of the sheet. */
const AROUND = [[0, 0]]; for (const d of [1.42, 2.15, 3.1]) for (let i = 0; i < 8; i++) AROUND.push([Math.cos(i * Math.PI / 4) * d, Math.sin(i * Math.PI / 4) * d]); for (const a of [-.8, .8]) for (const b of [-1.42, 1.42, -2.15, 2.15, -3.1, 3.1]) AROUND.push([a, b], [b, a]);
const TALL = .80;                                          // the plate: its height to its width
/**
 * A place for the car that stands at (x, y): there, or as near to it as nothing is written. s is the width of the plate, r what it has to stay in; every list is
 * [boxes, what it costs to lie on one of them], 40 for the red mark. `was`, the last answer, is kept as long as it will do. Say where the piers run (upright), for beside the car there is
 * room along the pier, and the names stand across it. Returns a number for paintCar().
 */
export function parkCar(x, y, s, r, lists, { was = -1, upright = false } = {}) {
  const w = s * .56, h = s * .56 * TALL; let best = 0, low = Infinity;
  for (let i = 0; i < AROUND.length; i++) {
    const [dx, dy] = AROUND[i], X = x + dx * s, Y = y + dy * s; let cost = Math.hypot(dx, dy) * 3 + Math.abs(upright ? dx : dy) * 2 - (i === was ? 3 : 0), mx = (x + X) / 2, my = (y + Y) / 2; if (X - w < r.x || X + w > r.x + r.w || Y - h < r.y || Y + h > r.y + r.h) cost += 90;
    for (const [boxes, k] of lists) for (const b of boxes) if (X + w > b[0] && X - w < b[2] && Y + h > b[1] && Y - h < b[3]) cost += k; else if (i && k < 40 && mx > b[0] && mx < b[2] && my > b[1] && my < b[3]) cost += k * .4;      // nor should the line cross it, unless it is the one thing it has to come out of
    if (cost < low) { low = cost; best = i; }
  } return best;
}
/** The box of that plate, for whoever wants to write something else. */
export function carBox(x, y, s, spot = 0, out = [0, 0, 0, 0]) { const [dx, dy] = AROUND[spot], X = x + dx * s, Y = y + dy * s, w = s * .56, h = w * TALL; out[0] = X - w; out[1] = Y - h; out[2] = X + w; out[3] = Y + h; return out; }
/** The car, black on a yellow plate. Where it cannot lie on the spot a line leads there. */
export function paintCar(g, x, y, s, spot = 0, { ink = COLOR.ink, paper = COLOR.paper } = {}) {
  const [dx, dy] = AROUND[spot], X = x + dx * s, Y = y + dy * s, w = s, h = s * TALL, t = s * .045; g.save(); g.lineJoin = 'round'; g.lineCap = 'butt';
  if (spot) for (const over of [0, 1]) { g.strokeStyle = g.fillStyle = over ? ink : paper; g.lineWidth = t * (over ? 1.3 : 3.6); g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); g.beginPath(); g.arc(x, y, t * (over ? 2.1 : 3.3), 0, 7); g.fill(); }
  const plate = (o, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(X - w / 2 - o, Y - h / 2 - o, w + o * 2, h + o * 2, s * .09 + o); g.fill(); };
  plate(t * 1.7, paper); plate(0, '#161514'); plate(-t, COLOR.yellow); pictogram(g, 'car', X - s * .41, Y - s * .41 + s * .025, s * .82, '#161514', COLOR.yellow); g.restore();
}
