// A world with exactly one cell, for the place on the other side. It borrows a corner of the terminal's light table.
import { World } from '../world/world.js';
import { CELL } from '../render/surface.js';

export class SoloWorld extends World {
  constructor(o, name, cx, cz) { super(o); this.only = { name, cx, cz }; }
  personality() { return { kind: 'home', own: 1, haze: 0 }; }
  moduleAt(cx, cz) { const q = this.only; return q && cx === q.cx && cz === q.cz ? q.name : null; }
  *wanted() { yield [this.only.cx, this.only.cz]; }
  where(x, z, o) { o.row = 0; o.dz = 0; o.x = x; o.kind = 0; return o; }
  cellAt(x, z) { const q = this.only; return Math.abs(x - q.cx * CELL) < CELL / 2 && Math.abs(z - q.cz * CELL) < CELL / 2 ? this.list[0] : undefined; }
}
