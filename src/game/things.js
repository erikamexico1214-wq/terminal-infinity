// Things one can use, and what they know.
//
// Every hall is furnished with props (see docs/PROPS.md), and a prop that was left lying about may have something to say. This file
// knows which props can be used and how, decides what each of them tells in this run, and keeps the map: which rooms are ringed on
// it. The words are in world/messages.js, the pictures in ui/reader.js and ui/map.js, the sounds in audio/gadgets.js.
//
// A clue is always true. The first thing that is asked knows something, and after two that only have something to say the next one does
// again. But nobody tells of a fourth place while there are three to go to: whoever knows something then speaks of those, and finding one
// of those three brings news. What a thing has told it tells again, for as long as it is still true.
import * as THREE from 'three';
import { hash, hash01 } from '../core/rng.js';
import { CELL } from '../render/surface.js';
import { DynamicProp } from '../world/dynamic.js';
import * as say from '../world/messages.js';
import { gateLabel } from '../world/lore.js';
import { onSheet, planOf } from '../world/plan.js';
import { CRYSTALS } from './crystals.js';

/**
 * Prop → how it is used. at: where one has to look, in the prop's own metres (x across, y up, z towards its front); without it, the
 * top of the prop. near: metres from there. knows: how likely it is to know where a crystal is. bright: it shines, so the verb needs a dark strip behind it.
 */
const phone = { verb: 'Read the phone', show: 'phone', data: say.thread, knows: .75 }, paper = { verb: 'Read the newspaper', show: 'paper', data: say.newspaper, knows: .45 }, magazine = { verb: 'Read the magazine', show: 'magazine', data: say.magazine, knows: .45 }, luggage = { verb: 'Read the tag', show: 'tag', data: say.tag, knows: .35 }, touch = { verb: 'Touch', act: 'touch' };
const USE = {
  map_stand: { verb: 'Take a map', act: 'map', at: [0, 1.06, .1], near: 1.55 }, map_folded: { verb: 'Take the map', act: 'map', near: 1.5 }, map_fan: { verb: 'Take a map', act: 'map', near: 1.6 },
  kiosk_checkin: { verb: 'Touch the screen', act: 'kiosk', at: [0, 1.36, .13], near: 1.35, knows: .8, bright: true },
  payphone_bank: { verb: 'Lift the receiver', act: 'call', at: [.68, 1.22, .22], near: 1.35, knows: .7 },          // the one on the right: the one in the middle hangs by its cord
  podium: { verb: 'Scan your boarding pass', act: 'scan', at: [.80, 1.16, .24], near: 1.3, knows: .6 }, xray_monitor_desk: { verb: 'Press a key', act: 'scan', at: [0, 1.0, .1], near: 1.5, knows: .6 },
  cash_desk: { verb: 'Open the till', act: 'till', near: 1.5, knows: .7 },
  phone_flat: phone, phone_on_seat: phone, newspaper: paper, newspaper_on_seat: paper, magazine, magazine_on_seat: magazine,
  book_open: { verb: 'Read the open page', show: 'book', data: say.bookPage, knows: .45 }, passport: { verb: 'Open the passport', show: 'passport', data: say.passport, knows: .5 }, boardingpass: { verb: 'Look at the boarding pass', show: 'pass', data: say.oldPass, knows: .5 },
  coat_on_seat: { verb: 'Look in the pockets', show: 'note', data: say.note, knows: .6 }, suitcase_vintage: luggage, suitcase_hard: luggage, suitcase_hard_tall: luggage, suitcase_soft: luggage, duffel: luggage, briefcase: luggage, backpack_floor: luggage,
  headphones: { verb: 'Listen', act: 'listen', knows: .7 }, fountain: { verb: 'Drink', act: 'drink', at: [0, .95, .1], near: 1.15 }, charging_post: { verb: 'Hold the loose cable', act: 'charge', at: [0, .7, 0], near: 1.2 }, glasses: { verb: 'Look through them', act: 'glasses' }, toy_plane: { verb: 'Let it fly', act: 'plane' },
  door_double_steel: { verb: 'Knock', act: 'knock', at: [0, 1.25, .08], near: 1.3 }, door_jetbridge: { verb: 'Knock', act: 'knock', at: [0, 1.25, .1], near: 1.3 },
  cup_paper: { ...touch, verb: 'Touch the cup' }, mug: { ...touch, verb: 'Touch the cup' }, shoes_pair: { ...touch, verb: 'Touch the shoes' }, scarf_drop: { ...touch, verb: 'Touch the scarf' }, umbrella_folded: { ...touch, verb: 'Touch the umbrella' }, bottle_water: { ...touch, verb: 'Look at the bottle' }, wheelchair: { ...touch, verb: 'Try the brake', at: [0, .6, 0] },
};
const SOFT = new Set(['shoes_pair', 'scarf_drop', 'umbrella_folded']);
/** Not yours, and everybody knows it: for a moment they all look up. Not every time, or nobody would believe it. */
const PRIVATE = new Set(['phone_flat', 'phone_on_seat', 'passport', 'coat_on_seat']), SHAME = 40;
const NEAR = 1.35, LEASH = 1.75;                                    // metres: how close one has to stand, and how far one gets with something that is not one's own
/** Seconds into a call until the voice has named the place: whoever hangs up before that has learned nothing. */
const SAID = [5.4, 3.9, 5.6, 3.4, 3.4];
const RINGS = 3;                                                    // places to go to at a time: there is news again when one of them has been found
const LINGER = 20, GLANCE = 5;                                      // seconds the map stays up by itself after it has been taken: long enough to read it, and for somebody who walks off with it
const ANSWER = 6;                                                   // seconds for which a machine lets one read its answer before it offers itself again, which is written across it
const CURRENT = 46, AGAIN = 1.6;                                    // metres a second at which a current runs down the halls: slow enough to watch. It comes three times, for one looks at one's hands first
/** Where a check-in machine puts out a map, in its own metres like `at`, and how far one comes out of the slot. */
const SLOT = [-.098, .913, .084], OUT = .125;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;

export class Things {
  constructor(game) { this.game = game; this.near = []; this.tick = 0; this.desk = null; this.trail = []; this.amb = new Float32Array(18); this.at = [0, 0]; this.sheet = { plan: null, me: { x: 0, z: 0, yaw: 0 }, known: [false, false, false, false, false], taken: null, way: [null, null, null, null, null], trail: this.trail }; this.ways = [0, 1, 2, 3, 4].map(() => ({ dist: 0, bearing: 0 })); this.shade = this.shade.bind(this); this.reset(); }

  /** Back to 3:14: no map, and nobody has told anybody anything. */
  reset() {
    this.game.ui?.lowerThing?.(true); this.leave(true); this.has = this.pocket = false; this.known = [false, false, false, false, false]; this.told = new Map(); this.turns = {}; this.plain = 0; this.clues = 0; this.read = 0; this.asked = 1; this.near.length = 0; this.machines = new Map(); this.trail = this.sheet.trail = []; this.sheet.plan = null; this.stay = 0; this.notice = 34; this.pressed = 0; this.hush = 0; this.stared = 0; this.drank = false; this.later = null; this._desk = null; this.rang = false; this.#current(null); this.#paper(null);
    for (const c of this.game.world.list) c.things = null; this.game.ui?.giveMap?.(false);
  }
  snapshot() { return { has: this.has, known: this.known, read: this.read, plain: this.plain, clues: this.clues, turns: this.turns, told: [...this.told].slice(-80) }; }
  restore(d) { if (!d) return; this.has = !!d.has; this.known = [0, 1, 2, 3, 4].map(i => !!d.known?.[i]); this.read = d.read | 0; this.plain = d.plain | 0; this.clues = d.clues | 0; this.turns = { ...d.turns }; this.told = new Map(d.told || []); this.sync(); }
  /** Tell the interface what it may have forgotten: whether there is a map. */
  sync() { this.game.ui?.giveMap?.(this.has); }
  /** While the building holds its breath the telephone can wait. A tape runs on. */
  interrupt() { if (this.open?.kind === 'listen') this.leave(); }

  // ------------------------------------------------------------------ what there is
  /** Usable props of a module, in its own frame: worked out once per kind of hall. */
  static list(def, props) {
    const out = []; (def.meta.place || []).forEach(([pi, x, y, z, r, q, g], i) => {
      const name = def.meta.props[pi], use = USE[name]; if (!use) return; const m = props?.[name]?.meta, [ax, ay, az] = use.at || (m ? [(m.lo[0] + m.hi[0]) / 2, m.hi[1], (m.lo[2] + m.hi[2]) / 2] : [0, 0, 0]), c = Math.cos(r), s = Math.sin(r), o = { name, use, g, i, x: x + (ax * c + az * s) * q, y: y + ay * q, z: z + (-ax * s + az * c) * q, r };
      const closest = t => { let n = -1, best = null, bd = 9; for (const a of def.anchors) if (a.t === t) { n++; const d = Math.hypot(a.p[0] - o.x, a.p[2] - o.z); if (d < bd) { bd = d; best = { a, n }; } } return best; };
      if (use.act === 'kiosk') { o.screen = closest('kiosk')?.n ?? 0; o.base = [x, y, z]; } if (name === 'podium') { const e = closest('gate'); if (e) o.gate = { n: e.a.n ?? e.n, text: e.a.text }; } out.push(o);
    }); return out;
  }
  /** Handles for the things of one cell that are really there tonight. What lies in the trays at Security moves about, so that room says where it is. */
  #handles(c) {
    const w = this.game.world, o = this.at, handle = (t, i, pos) => { const h = { t, cell: c, key: hash(this.game.seed, c.cx, c.cz, i, t.name.length), pos, radius: t.use.near || NEAR, verb: t.use.verb, enabled: true, wakes: 0 }; h.act = () => this.use(h); return h; };
    const out = (c.def.things ??= Things.list(c.def, this.game.lib.props)).filter(t => !t.g || c.dress >> t.g & 1).map(t => { w.toWorld(c, t.x, t.z, o); return handle(t, t.i, new THREE.Vector3(o[0], t.y, o[1])); });
    (this.#loose(c) || []).forEach((q, k) => { const use = USE[q.name]; if (use) out.push(handle({ name: q.name, use }, 900 + k, q.pos)); }); return out;
  }
  #loose(c) { const room = this.game.rooms.get('security'); return room?.cell === c ? room.loose : null; }

  /** What could be used from here, for Game.find(). */
  *interactables() { if (this.open || this.hush > 0 || this.game.ui?.mapUp) return; for (const h of this.near) if (h.enabled) yield h; if (this.desk) yield this.desk; }

  // ------------------------------------------------------------------ what they know
  /** The moment as the words need it. Decides, the first time a thing is asked, whether it knows something. */
  ask(h, kind = h.t.use.show || h.t.use.act) {
    const g = this.game, left = 5 - g.stage, seed = g.seed; let m = this.told.get(h.key); if (m && m.clue >= 0 && g.taken[m.clue]) m = null;          // that is no longer true
    if (!m) {
      const full = this.#rings() >= RINGS, list = full ? [0, 1, 2, 3, 4].filter(i => this.#heard(i) && !g.taken[i]) : this.#open(h.cell.cx * CELL, h.cell.cz * CELL), sure = !full && (!this.clues || this.plain >= 2), knows = list.length && (sure || hash01(seed, h.key, 0x77) < (h.t.use.knows ?? 0));
      if (knows && full) m = { clue: list[(this.turns.round = (this.turns.round | 0) + 1) % list.length], turn: 0 }; else if (knows) { m = { clue: list[list.length > 1 && hash01(seed, h.key, 0x78) < .25 ? 1 : 0], turn: 0 }; this.clues++; this.plain = 0; } else { m = { clue: -1, turn: this.turns[kind] = (this.turns[kind] ?? -1) + 1 }; this.plain++; } if (!this.told.has(h.key)) this.read++; this.told.set(h.key, m);
    }
    const P = g.player.pos, q = g.places[m.clue]; return { seed, key: h.key & 0xffff, turn: m.turn, left, carried: g.carried.length, clue: m.clue < 0 ? null : { id: m.clue, dist: g.world.walkDistance(P.x, P.z, q.x, q.z) }, stats: { distance: g.player.distance, gates: g.gates, minutes: g.clock / 60, read: this.read } };
  }
  /** Does one know of that place, or is somebody about to say it: a machine that is still thinking, a thing that is still in the hand? */
  #heard(i) { if (this.known[i] || this.open?.clue === i) return true; for (const m of this.machines.values()) if (m.step === 'busy' && m.c.clue?.id === i) return true; return false; }
  /** How many of those there are where one has not been. */
  #rings() { let n = 0; for (let i = 0; i < 5; i++) if (!this.game.taken[i] && this.#heard(i)) n++; return n; }
  /** Crystals nobody has told us about yet, nearest first. */
  #open(x, z) { const g = this.game, d = i => g.world.walkDistance(x, z, g.places[i].x, g.places[i].z); return [0, 1, 2, 3, 4].filter(i => !g.taken[i] && !this.#heard(i)).sort((a, b) => d(a) - d(b)); }
  /** From now on one knows where that is. quiet: several at once, and somebody else says so. */
  learn(id, quiet = false) {
    if (id === undefined || id < 0 || this.known[id] || this.game.taken[id]) return false; this.known[id] = true; this.game.boards?.(); if (!quiet) this.game.ui?.tip?.(this.has ? `${say.PLACES[id]} is marked on your map` : `${say.PLACES[id]}. Worth remembering`, this.has ? 'map' : null); return true;
  }

  // ------------------------------------------------------------------ using one
  use(h) { const u = h.t.use; this.game.ui?.toggleMap?.(false); if (u.show) this.#read(h, u.show, u.data(this.ask(h))); else this[u.act](h); }
  #read(h, kind, data, o = {}) { const c = this.told.get(h.key)?.clue ?? -1, P = this.game.player.pos; this.open = { h, kind, clue: c, x: P.x, z: P.z, t: 0, verb: o.verb || 'Put it back', leash: o.leash || LEASH }; this.game.ui?.showThing?.(kind, data); if (PRIVATE.has(h.t.name) && this.game.time > this.stared) { this.stared = this.game.time + SHAME; this.game.travellers.startle(.9, 2.6); } }
  /** Put down whatever one is holding, take off the headphones, hang up. */
  leave(quiet = false) {
    const o = this.open; if (!o) return; this.open = null; const A = this.game.audio, ear = o.kind === 'call' || o.kind === 'listen'; if (ear && o.t < o.ends) this.game.ui?.caption?.(null);                         // what one does not want to hear one need not read either
    if (o.kind === 'call') A?.hangUp?.(); else if (o.kind === 'listen') { o.sound?.stop?.(.3); if (!quiet) A?.play('touch', { soft: true }); } else this.game.ui?.lowerThing?.(); if (!quiet && o.clue >= 0 && o.t > (o.kind === 'call' ? SAID[o.clue] : o.kind === 'listen' ? 1.5 : 0)) this.learn(o.clue);
  }

  /** The first map has the two nearest rooms ringed by somebody who had it before. Other maps know what is near where they lie. */
  map(h) {
    const g = this.game, x = h.cell.cx * CELL, z = h.cell.cz * CELL, open = this.#open(x, z), first = !this.has; let news = 0; if (!this.told.has(h.key)) this.read++; this.told.set(h.key, { clue: -1, turn: 0 }); this.has = true;
    for (const id of open) { if (news >= (first ? 2 : 1) || this.#rings() >= RINGS || (!first && g.world.walkDistance(x, z, g.places[id].x, g.places[id].z) > 170)) break; if (this.learn(id, true)) news++; }
    g.ui?.giveMap?.(true); this.#names(h); if (first || news) { this.show(); g.ui?.toggleMap?.(true); this.stay = LINGER; this.from = g.player.distance; } else { g.audio?.play('map', { up: false }); g.ui?.caption?.('The same map. It is folded better.', { hint: true, seconds: 3.5 }); }
  }
  /** Maps are for taking while one has none, for comparing after that, and for nothing once they have been compared. */
  #names(h) { const map = h.t.use.act === 'map'; if (!map) return; h.verb = this.has ? 'Compare the maps' : h.t.use.verb; h.enabled = !this.has || (!this.told.has(h.key) && this.#rings() < RINGS && this.#open(0, 0).length > 0); }

  /** A check-in machine thinks, answers, and prints a map for somebody who has none. */
  kiosk(h) {
    let m = this.machines.get(h.key); const A = this.game.audio; if (m?.step === 'ready') { this.machines.delete(h.key); h.verb = h.t.use.verb; this.#screen(h, null); if (this.printed === m) this.#paper(null); this.map(h); return; }
    if (m?.step === 'busy' || m?.step === 'printing') return; this.#again(h.key); this.machines.set(h.key, m = { h, step: 'busy', t: 0, c: this.ask(h, 'kiosk') }); h.enabled = false; A?.play('key', { pos: h.pos }); this.#screen(h, say.kiosk(m.c, 'busy'));
  }
  /** Machines make conversation: whoever asks twice hears something else, unless the first answer is still worth repeating. With three places to go to they take them in turn. */
  #again(key) { const m = this.told.get(key); if (m && (m.clue < 0 || this.#rings() >= RINGS)) this.told.delete(key); }
  #screen(h, state) { this.game.signSets.get(h.cell.key)?.tell?.('kiosk', h.t.screen, state); }
  #machines(dt) {
    const g = this.game, P = g.player.pos; for (const [key, m] of this.machines) {
      const { h } = m, d = Math.hypot(P.x - h.pos.x, P.z - h.pos.z), go = (step, page = say.kiosk(m.c, step)) => { m.step = step; m.t = 0; this.#screen(h, page); }; m.t += dt; if (g.world.cells.get(h.cell.key) !== h.cell) { this.machines.delete(key); if (this.printed === m) this.#paper(null); continue; }
      if (m.step === 'busy' && m.t > 1.6) {
        const s = say.kiosk(m.c, 'answer'), id = m.c.clue?.id ?? -1, to = id >= 0 ? g.places[id] : g.stage >= 5 ? g.machinePos : null; if (to) s.to = g.wayTo(h.cell, to.x, to.z); go('answer', s); g.audio?.play('scan', { ok: true, pos: h.pos });
        g.ui?.tell?.([s.title, ...s.lines, ...(s.place ? [s.place, s.how, s.dist] : [])]); if (id >= 0) this.learn(id);
      } else if (m.step === 'answer' && !this.has && m.t > (m.c.clue ? 4.2 : 2.8)) { go('printing'); this.#paper(m); g.audio?.play('printer', { pos: h.pos }); } else if (m.step === 'printing' && m.t > 2.5) { go('ready'); h.verb = 'Take the map'; }
      else if (m.step === 'answer' && m.t > 3 && d > 3.4) go('bye'); else if (m.step === 'bye' && m.t > 5) { this.#screen(h, null); this.machines.delete(key); }
      h.enabled = m.step === 'ready' || m.step === 'bye' || (m.step === 'answer' && this.has && m.t > ANSWER);
    }
    if (this.printed) this.#slide(dt);
  }
  /** The map that is coming out of a machine, in short pulls like the noise it makes. There is only ever one to be seen: the latest. */
  #paper(m) {
    const g = this.game, p = this.sheetProp ??= g.lib.propGeometry ? new DynamicProp(g.lib, 'map_folded', { def: g.lib.modules.get('gate_a'), mirror: false, contact: false }) : null; this.printed = m; if (!p) return; const o = p.object; o.removeFromParent(); if (!m) return;
    o.matrixAutoUpdate = false; g.world.group.add(o); this.#slide(0); p.relight(g.world, true);
  }
  #slide(dt) {
    const m = this.printed, g = this.game, p = this.sheetProp, { cell: c, t } = m.h; if (!p) return; const k = m.step === 'printing' ? clamp(m.t / 2.3) : 1, out = OUT * (Math.floor(k * 9) + clamp((k * 9) % 1 * 2.2)) / 9 - .105, w = this.at, o = p.object;
    const cos = Math.cos(t.r), sin = Math.sin(t.r), lz = SLOT[2] + out, x = t.base[0] + SLOT[0] * cos + lz * sin, z = t.base[2] - SLOT[0] * sin + lz * cos; g.world.toWorld(c, x, z, w); o.position.set(w[0], t.base[1] + SLOT[1] - out * .10, w[1]); o.rotation.set(.10, t.r + (c.rot || 0), 0, 'YXZ'); o.updateMatrix(); o.updateMatrixWorld(true); if (dt) p.relight(g.world);
  }

  /** Have the first map printed while nobody is looking, with the two rings it gets if it is taken where one wakes up. Taken anywhere else it is printed again. */
  prepare() { const k = this.known; this.game.locateAll(); const two = this.#open(CELL, 0).slice(0, 2); this.known = k.map((v, i) => two.includes(i)); this.show(); this.game.ui?.prepareMap?.(); this.known = k; }

  /** Somebody answers before one has dialled. */
  call(h) { const g = this.game, c = this.ask(h, 'call'), id = say.call(c), P = g.player.pos, line = g.audio?.call?.(id, { pos: h.pos }); g.ui?.caption?.(null); this.open = { h, kind: 'call', clue: c.clue ? c.clue.id : -1, x: P.x, z: P.z, t: 0, verb: 'Hang up', leash: 1.6, ends: (line?.duration ?? 6) + .6 }; }
  /** The computer at a gate, which calls itself what the sign over it says, or the one at a lane of Security. */
  scan(h) { const g = this.game, t = h.t, c = h.cell, label = t.gate ? t.gate.text ?? gateLabel({ i: c.cx, row: Math.round(c.cz / 4), lap: 0, seed: g.seed, stage: g.stage }, t.gate.n).text : null; g.audio?.play(t.gate ? 'scan' : 'key', { ok: true, pos: h.pos }); this.#read(h, 'screen', say.gateScreen(this.ask(h, 'screen'), label === '' ? 'AS SHOWN' : label), { verb: 'Step back' }); }
  till(h) { this.game.audio?.play('till', { pos: h.pos }); this.#read(h, 'slip', say.receipt(this.ask(h, 'slip'))); }
  listen(h) { const g = this.game, c = this.ask(h, 'listen'), id = c.clue ? c.clue.id : null, P = g.player.pos, s = g.audio?.play('headphones', { id, nothing: c.turn }); g.audio?.play('touch', { soft: true }); g.ui?.caption?.(null); this.open = { h, kind: 'listen', clue: id ?? -1, x: P.x, z: P.z, t: 0, verb: 'Take them off', leash: 1.5, ends: 9, sound: s }; g.ui?.caption?.(id === null ? say.LISTEN_NOTHING[c.turn % say.LISTEN_NOTHING.length] : say.LISTEN[id], { seconds: 7 }); }
  drink(h) { const g = this.game, p = g.player; g.audio?.play('drink', { pos: h.pos }); p.stamina = 1; p.winded = false; this.#once(h); if (!this.drank) { this.drank = true; g.ui?.caption?.('Cold. You are less tired than you were.', { hint: true, seconds: 3.5 }); } this.#rest(h, 3); }
  /** The lamps are easier to read for a while. */
  glasses(h) { const g = this.game; g.audio?.play('touch', {}); g.director.insight = 16; this.#once(h); g.ui?.caption?.('For a moment the lamps are easier to read.', { hint: true, seconds: 4 }); this.#rest(h, 18); }
  plane(h) { const g = this.game; g.audio?.play('flyover', {}); this.#once(h); g.ui?.caption?.('(An aircraft passes over the roof. None of those outside has moved.)', { seconds: 5 }); this.#rest(h, 12); }
  touch(h) {
    const g = this.game, name = h.t.name, L = say.TOUCH[name]; if (name === 'wheelchair') g.audio?.play('doorLatch', { pos: h.pos, gain: .3 }); else g.audio?.play('touch', { soft: SOFT.has(name) }); let m = this.told.get(h.key); if (!m) { this.#once(h); m = this.told.get(h.key); m.turn = this.turns[L[0]] = (this.turns[L[0]] ?? -1) + 1; }
    g.ui?.caption?.(L[Math.min(m.turn, L.length - 1)], { hint: true, seconds: 3.2 }); this.#rest(h, 6);
  }
  /** As many knocks come back as there are halls between here and the nearest of one's things. */
  knock(h) { const g = this.game, P = h.pos, left = [0, 1, 2, 3, 4].filter(i => !g.taken[i]), d = left.length ? Math.min(...left.map(i => g.world.walkDistance(P.x, P.z, g.places[i].x, g.places[i].z))) : g.world.walkDistance(P.x, P.z, g.machinePos.x, g.machinePos.z), n = Math.round(clamp(d / CELL, 1, 9)); g.audio?.play('knock', { pos: P, back: n }); this.#once(h); this.later = { t: 2.95 + .5 * n, text: say.KNOCK(n) }; this.#rest(h, 6 + n * .5); }                       // one wants to count them oneself
  /** The current goes somewhere, and every lamp on the way shows where. */
  charge(h) { const g = this.game, left = [0, 1, 2, 3, 4].filter(i => !g.taken[i]), P = h.pos, far = i => g.world.walkDistance(P.x, P.z, g.places[i].x, g.places[i].z), id = left.sort((a, b) => far(a) - far(b))[0], q = id === undefined ? g.machinePos : g.places[id]; const r = g.world.route(h.cell.cx * CELL, h.cell.cz * CELL, q.x, q.z, this.at); g.audio?.play('charge', { pos: P, toward: { x: P.x + r[0], z: P.z + r[1] } }); this.#once(h); this.#current({ t: -.35, x: P.x, z: P.z, tx: q.x, tz: q.z, far: g.world.walkDistance(P.x, P.z, q.x, q.z), color: id === undefined ? [1, .8, .5] : CRYSTALS[id].color }); g.ui?.caption?.('(The current goes somewhere.)', { seconds: 3.5 }); this.#rest(h, 9); }
  /** Not again just yet. The clock runs while one is somewhere else, too. */
  #rest(h, seconds) { h.enabled = false; h.wakes = this.game.time + seconds; }
  #woken(h) { if (h?.wakes && this.game.time >= h.wakes) { h.wakes = 0; h.enabled = true; } }
  #once(h) { if (!this.told.has(h.key)) { this.told.set(h.key, { clue: -1, turn: 0 }); this.read++; } }
  #current(w) { const fx = this.game.world.fx, i = fx.indexOf(this.shade); this.wave = w; if (w && i < 0) fx.push(this.shade); else if (!w && i >= 0) fx.splice(i, 1); }
  /** One hall brightens after the other, along the way a person would walk. Called for every cell and frame while it runs. */
  shade(cx, cz, t, m) {
    const w = this.wave, W = this.game.world, x = cx * CELL, z = cz * CELL, from = W.walkDistance(w.x, w.z, x, z); if (from + W.walkDistance(x, z, w.tx, w.tz) > w.far + 34) return; const calm = this.game.calm, c = w.color; let k = 0; for (let n = 0; n < 3; n++) { const q = (from - (w.t - n * AGAIN) * CURRENT) / CELL; k = Math.max(k, Math.exp(-q * q * (calm ? .5 : 1.5)) * (calm ? .45 : 1)); }
    m.own *= 1 + 1.6 * k; m.add += .5 * k; m.r *= 1 + (c[0] * 1.3 - 1) * k * .45; m.g *= 1 + (c[1] * 1.3 - 1) * k * .45; m.b *= 1 + (c[2] * 1.3 - 1) * k * .45;
  }

  // ------------------------------------------------------------------ every frame
  update(dt) {
    const g = this.game, P = g.player.pos, w = g.world, ui = g.ui, playing = g.state === 'play';
    // ---- what is within reach. Cells hand out their things when somebody comes near, which is rare enough to allocate
    if (this.tick-- <= 0) {
      this.tick = 6; const N = this.near; N.length = 0; if (playing) for (const c of w.list) { if (Math.abs(c.cx * CELL - P.x) > 15 || Math.abs(c.cz * CELL - P.z) > 15) continue; if (c.things?.dress !== c.dress || c.things.loose !== !!this.#loose(c)) { c.things = this.#handles(c); c.things.dress = c.dress; c.things.loose = !!this.#loose(c); } for (const h of c.things) if (Math.abs(h.pos.x - P.x) < 2.2 && Math.abs(h.pos.z - P.z) < 2.2) { this.#names(h); N.push(h); } }
      const hub = g.rooms.get('hub'); this.desk = playing && hub?.deskAt && hub.ask ? (this._desk ??= { pos: hub.deskAt, radius: 2.05, verb: 'Ask for your things', enabled: true, act: () => this.#desk() }) : null; if (hub && !hub.answered) hub.answered = () => this.#lift(hub.phone, 0x9103 + (hub.phone.calls | 0), g.hub);
      const jet = g.rooms.get('jetway'); if (jet?.phone && !jet.answered) jet.answered = () => { this.#again(hash(g.seed, 0x9114)); this.#lift(jet.phone, 0x9114, jet.cell); };
      const rings = playing && hub?.phone?.ringing > 0; if (rings && !this.rang) ui?.caption?.('(A telephone is ringing.)', { seconds: 4.5 }); this.rang = rings;
    }
    if (this.hush > 0) this.hush -= dt; if (this.pressed > 0) this.pressed -= dt; for (const h of this.near) this.#woken(h); this.#woken(this._desk);
    // ---- what one is holding. It belongs here, so it does not come along
    const o = this.open; if (o) { o.t += dt; if ((o.kind !== 'call' && o.kind !== 'listen' && ui?.thingUp === false) || Math.hypot(P.x - o.x, P.z - o.z) > o.leash || (o.ends && o.t > o.ends && !(o.kind === 'call' && g.audio?.phone?.current)) || !playing) this.leave(!playing); }                         // a recording that arrived late is heard to the end
    if (this.machines.size) this.#machines(dt); if (this.wave && (this.wave.t += dt) * CURRENT > this.wave.far + 60 + 2 * AGAIN * CURRENT) this.#current(null);
    if (this.later && (this.later.t -= dt) <= 0) { ui?.caption?.(this.later.text, { seconds: 4.5 }); this.later = null; }
    // ---- the loudspeakers mention the maps to somebody who has walked past them
    if (playing && !this.has && (this.notice -= dt) <= 0) this.notice = g.audio?.announce?.({ id: 'maps' }) ? 1e9 : 4;
    if (this.stay > 0 && ((this.stay -= dt) <= 0 ||  (this.stay < LINGER - GLANCE && g.player.distance > this.from + 4))) { this.stay = 0; ui?.toggleMap?.(false); if (!this.pocket) { this.pocket = true; ui?.tip?.('The map is in your pocket', 'map', 8); } }
    // ---- where one has been, in steps of six metres
    const T = this.trail, l = T[T.length - 1]; if (playing && (!l || Math.hypot(P.x - T.x, P.z - T.z) > 6)) { const plan = this.#plan(); onSheet(plan, P.x, P.z, this.at); T.push([this.at[0], this.at[1]]); T.x = P.x; T.z = P.z; if (T.length > 600) T.shift(); }
    if (ui?.mapUp) { this.show(); } if (ui?.holding && (this.lit = (this.lit | 0) + 1) % 5 === 0) { w.ambientAt(P.x, 1.35, P.z, this.amb); ui.setHeldLight?.(this.amb); }
  }
  /** The sheet is printed again when one has walked off its edge, and when the signs have changed their minds: planOf() knows, and is free to ask. */
  #plan() { const P = this.game.player.pos; return this.sheet.plan = planOf(this.game.world, P.x, P.z); }
  /** Where everything is on the sheet by now. At home it keeps the place where one left the building. */
  show() {
    const g = this.game; if (g.state === 'home' || g.state === 'end') return; const s = this.sheet, p = g.player, P = p.pos, w = g.world, r = this.at; onSheet(this.#plan(), P.x, P.z, r); s.me.x = r[0]; s.me.z = r[1]; s.me.yaw = p.yaw; s.known = this.known; s.taken = g.taken;
    for (let i = 0; i < 5; i++) { if (!this.known[i] || g.taken[i]) { s.way[i] = null; continue; } const q = g.places[i], e = s.way[i] = this.ways[i]; e.dist = w.walkDistance(P.x, P.z, q.x, q.z); w.route(P.x, P.z, q.x, q.z, r); e.bearing = Math.atan2(r[0] * p.right.x + r[1] * p.right.z, r[0] * p.forward.x + r[1] * p.forward.z); } s.car = this.parked(s.plan, w, P); g.ui?.setMap?.(s);
  }

  /** Where the car is on the sheet: nothing while one sits in it. */
  parked(plan) { const c = this.game.car; if (!c || c.busy) return null; const r = onSheet(plan, c.x, c.z, c.sheet), o = this._car ??= { x: 0, z: 0 }; o.x = r[0]; o.z = r[1]; return o; }

  // ------------------------------------------------------------------ the rotunda
  /** The Machine has nothing against being asked. It means well. */
  press() { const g = this.game, h = this._slot ??= { key: 0x4d41, t: { use: { knows: 1 } }, cell: null }; h.cell = g.hub; if (!h.cell || this.pressed > 0) return; this.pressed = 7; this.#again(h.key); const c = this.ask(h, 'machine'); g.audio?.play('insertDeny', { pos: g.machine.slot || g.machinePos, gain: .6 }); g.machine.display?.say?.(say.button(c), 7); g.ui?.caption?.(say.button(c).replace('|', ' '), { hint: true, seconds: 5, speaker: 'The machine' }); if (c.clue) this.learn(c.clue.id); }
  /** The desk where nobody sits answers on its screen, and the boards say it as well. */
  #desk() { const g = this.game, h = this._deskThing ??= { key: 0x3141, t: { use: { knows: .8 } }, cell: null }; h.cell = g.hub; if (!h.cell) return; this.#again(h.key); const c = this.ask(h, 'desk'), a = say.desk(c, ++this.asked); g.audio?.play('key', { pos: this.desk.pos }); g.rooms.get('hub').ask(a); g.ui?.tell?.([`${a.question}?`, ...a.answer]); if (c.clue) this.learn(c.clue.id); this.#rest(this._desk, 7); this.hush = 7; }
  /** The telephone in the rotunda rang, and somebody has picked it up. Or the one in the last jet bridge, which has to be tried. */
  #lift(phone, key, cell) { if (cell) this.call({ key: hash(this.game.seed, key), pos: phone.pos, t: { name: 'payphone_bank', use: USE.payphone_bank }, cell }); }
}
