// Shortest walk between two points of the whole endless building, whether or not it is streamed in: proof that a place can be reached.
const CELL = 24;
export function finder(world, step = .4, body = .3) {
  const places = new Map(), place = (cx, cz) => { const k = cx * 65536 + cz; let c = places.get(k); if (c === undefined) { const name = world.moduleAt(cx, cz), def = name && world.lib.modules.get(name); c = null; if (def) { const rot = world.turnOf(name, cx, cz); c = { cx, cz, name, def, rot, dress: world.cell(cx, cz)?.dress ?? world.dressOf(cx, cz), cos: Math.round(Math.cos(rot)), sin: Math.round(Math.sin(rot)) }; } places.set(k, c); } return c; };
  const clear = (x, z, low) => { const c = place(Math.round(x / CELL), Math.round(z / CELL)); return c ? world.clearIn(c, x, z, low) : 0; };
  /** @returns [[x, z, crouch], …] or null. `near`: how close to the target counts as there. */
  return function path(x0, z0, x1, z1, near = 1, limit = 900000) {
    const I = v => Math.round(v / step), key = (i, j) => (i + 32768) * 65536 + j + 32768, H = (i, j) => Math.hypot(i * step - x1, j * step - z1), open = [], cost = new Map(), from = new Map(), push = (f, k, i, j) => { let n = open.length; open.push([f, k, i, j]); while (n) { const p = n - 1 >> 1; if (open[p][0] <= f) break; [open[p], open[n]] = [open[n], open[p]]; n = p; } };
    const pop = () => { const top = open[0], l = open.pop(); if (open.length) { open[0] = l; let n = 0; for (;;) { let m = 2 * n + 1; if (m >= open.length) break; if (m + 1 < open.length && open[m + 1][0] < open[m][0]) m++; if (open[m][0] >= l[0]) break; [open[m], open[n]] = [open[n], open[m]]; n = m; } } return top; };
    const s = [I(x0), I(z0)]; cost.set(key(...s), 0); push(H(...s), key(...s), ...s); let n = 0; const done = new Set(), low = new Map();
    while (open.length && n++ < limit) {
      const [, k, i, j] = pop(); if (done.has(k)) continue; done.add(k);
      if (H(i, j) <= near) { const out = []; for (let q = k; q !== undefined; q = from.get(q)) out.push([(Math.floor(q / 65536) - 32768) * step, (q % 65536 - 32768) * step, low.get(q) || 0]); return out.reverse(); }
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const u = i + a, v = j + b, q = key(u, v); if (done.has(q)) continue; const on = low => Math.min(clear(u * step, v * step, low), clear((i + u) * step / 2, (j + v) * step / 2, low)), c = on(0); let w = 1, l = 0;       // half way counts too: a corner can be tighter than both ends
        if (c < body) { if (on(1) < body) continue; w = 2.5; l = 1; } else if (c < .6) w = 1 + (.6 - c) * 3;
        const g = cost.get(k) + Math.hypot(a, b) * step * w; if (g < (cost.get(q) ?? 1e9)) { cost.set(q, g); from.set(q, k); low.set(q, l); push(g + H(u, v), q, u, v); }
      }
    } return null;
  };
}
/** Follow a path: returns { yaw, done, crouch } for a body at (x, z). The path is consumed as it goes, a step at a time: the nearest point of it may lie behind a rope. */
export function follow(path, x, z) {
  for (let i = 0; i < 8 && i < path.length; i++) if (path[i][2]) path.low = path[i];                                       // stay down until the low place is well behind
  while (path.length > 1 && Math.hypot(path[0][0] - x, path[0][1] - z) < .38) path.shift(); if (!path.length) return { done: true }; let near = 0, d = 1e9; for (let i = 0; i < Math.min(4, path.length); i++) { const e = Math.hypot(path[i][0] - x, path[i][1] - z); if (e < d) { d = e; near = i; } } if (near) path.splice(0, near);
  const t = path[Math.min(1, path.length - 1)], e = Math.hypot(t[0] - x, t[1] - z); return { yaw: Math.atan2(-(t[0] - x), -(t[1] - z)), done: path.length === 1 && e < .5, crouch: path.slice(0, 5).some(p => p[2]) || !!path.low && Math.hypot(path.low[0] - x, path.low[1] - z) < 1.3 };
}
