// The rooms that do something: belts, boards, a piano. A room object exists once and moves into the nearest cell of its kind.
import { CELL } from '../render/surface.js';

export class Rooms {
  /** @param classes { cellName: RoomClass }  @param many { key: RoomClass } classes that serve any number of cells themselves */
  constructor(ctx, classes, many = {}) {
    this.world = ctx.world; this.single = {}; this.at = {}; this.many = []; this.faults = {};
    for (const [name, Room] of Object.entries(classes)) if (Room && ctx.lib.modules.has(name)) this.guard(name, () => { this.single[name] = new Room(ctx); });
    for (const [name, Room] of Object.entries(many)) if (Room) this.guard(name, () => { const r = new Room(ctx); r.kind = name; this.many.push(r); });
  }
  /** One broken piano must not stop the building: say so, and after a few times leave the room without its machinery. */
  guard(name, f) {
    try { f(); } catch (e) {
      const n = this.faults[name] = (this.faults[name] || 0) + 1; if (n <= 3) console.error(`room ${name}:`, e); if (n < 4) return; const i = this.many.findIndex(r => r.kind === name);
      if (i >= 0) { const [r] = this.many.splice(i, 1); try { r.dispose?.(); } catch { /* it had its chance */ } return; }
      if (!this.single[name]) return; try { this.single[name].detach(); } catch { /* likewise */ } delete this.single[name]; delete this.at[name];
    }
  }
  /** The same for everything that serves many cells; a copy, because a broken one is taken out of the list on the way. */
  each(f) { for (const r of [...this.many]) this.guard(r.kind, () => f(r)); }
  on(c) { this.each(r => r.attach(c)); this.dirty = true; }
  off(c) { this.each(r => r.detach(c)); if (this.at[c.name] === c) { this.guard(c.name, () => this.single[c.name]?.detach()); this.at[c.name] = null; } this.dirty = true; }
  /** Room object of a kind if it is currently somewhere near, else null. */
  get(name) { return this.at[name] ? this.single[name] : null; }
  update(dt, t, s) {
    const P = s.player; if (this.dirty || (this.n = (this.n | 0) + 1) % 30 === 0) {
      this.dirty = false; for (const name in this.single) {
        let best = null, bd = 1e9; for (const c of this.world.list) if (c.name === name) { const d = Math.abs(c.cx * CELL - P.x) + Math.abs(c.cz * CELL - P.z) - (c === this.at[name] ? 8 : 0); if (d < bd) { bd = d; best = c; } }
        if (best !== this.at[name]) this.guard(name, () => { if (this.at[name]) this.single[name].detach(); this.at[name] = best; if (best) this.single[name].attach(best); });
      }
    }
    for (const name in this.at) { const c = this.at[name]; if (c && Math.abs(c.cx * CELL - P.x) < CELL * 5.5 && Math.abs(c.cz * CELL - P.z) < CELL * 4.5) { s.taken = s.takenIn(name); this.guard(name, () => this.single[name].update(dt, t, s)); } }
    for (let i = this.many.length; i--;) { const r = this.many[i]; this.guard(r.kind, () => r.update(dt, t, s)); }
  }
  /** Velocity of the floor at a point: moving walkways. */
  flowAt(x, z, out) { out[0] = out[1] = 0; for (const r of this.many) r.flowAt?.(x, z, out); return out; }
  *interactables() { for (const name in this.at) if (this.at[name]) for (const i of this.single[name].interactables || []) yield i; for (const r of this.many) for (const i of r.interactables || []) yield i; }
  release() { for (const name in this.at) if (this.at[name]) { this.guard(name, () => this.single[name].detach()); this.at[name] = null; } this.dirty = true; }
  reset() { for (const name in this.single) this.guard(name, () => this.single[name].reset?.()); this.each(r => r.reset?.()); }
}
