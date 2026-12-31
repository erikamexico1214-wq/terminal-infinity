"""Geometry for the travellers: drop what can never be seen, bake self-occlusion, build three nested levels of detail."""
import heapq
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import humans_source as HS


def hemisphere(n):
    """Cosine-weighted directions around +Z (golden spiral)."""
    i = np.arange(n) + .5; r = np.sqrt(i / n); a = i * np.pi * (3 - 5 ** .5)
    return np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r)], 1)


def frame(n):
    """Tangent frames for unit normals [k,3] -> [k,3,3] with columns t,b,n."""
    up = np.where(np.abs(n[:, 1:2]) < .9, [[0, 1., 0]], [[1., 0, 0]]); t = np.cross(up, n); t /= np.linalg.norm(t, axis=1, keepdims=True)
    return np.stack([t, np.cross(n, t), n], 2)


def _bvh(P, I): return BVHTree.FromPolygons([tuple(p) for p in P.tolist()], [tuple(t) for t in I.tolist()])


def openness(P, N, tree, dirs, reach, floor=True, lift=.0015):
    """Share of the cosine hemisphere above each point that is open. Hits fade out towards `reach` metres."""
    F = frame(N); out = np.empty(len(P)); ray = tree.ray_cast
    for k in range(len(P)):
        o = P[k] + N[k] * lift; D = dirs @ F[k].T; O = Vector(o.tolist()); occ = 0.
        for d in D.tolist():
            h = ray(O, Vector(d), reach)[3]
            if floor and d[1] < -1e-4: g = o[1] / -d[1]; h = g if (h is None or g < h) and g < reach else h
            if h is not None: occ += 1 - (h / reach) ** 2
        out[k] = 1 - occ / len(dirs)
    return out


def visible(tris_by_pose, I, solid, n=26):
    """For every triangle: the largest share of rays (over the given poses) that escape the body. 0 = can never be seen.
    `solid` marks triangles that block light; hair cards do not."""
    dirs = hemisphere(n); best = np.zeros(len(I))
    for P in tris_by_pose:
        tree = _bvh(P, I[solid]); a, b, c = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]; nn = np.cross(b - a, c - a); nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12
        F = frame(nn); ray = tree.ray_cast
        for bary in ((.6, .2, .2), (.2, .6, .2), (.2, .2, .6)):
            Q = a * bary[0] + b * bary[1] + c * bary[2] + nn * 4e-4
            for k in np.nonzero(best < .2)[0]:
                O = Vector(Q[k].tolist()); esc = sum(ray(O, Vector(d), 3.)[3] is None for d in (dirs @ F[k].T).tolist()); best[k] = max(best[k], esc / n)
    return best


# ---------------------------------------------------------------------------------------------- preparation
def refine(A, tol):
    """Round off outlines: split every edge whose curved midpoint (PN triangle) lies more than tol[tri] metres off the straight one.

    The source has seven thousand triangles, a fifth of them in the hands, and straight edges on caps, shoulders and skulls.
    The simplifier afterwards spends the triangle budget where the shape needs it."""
    P, N, I = A['P'], A['N'], A['I']; _, g = np.unique(np.round(P * 20000).astype(np.int64), axis=0, return_inverse=True); g = g.reshape(-1); edges = {}
    for t in range(len(I)):
        for j in range(3): a, b = I[t, j], I[t, (j + 1) % 3]; edges.setdefault((min(g[a], g[b]), max(g[a], g[b])), []).append((a, b, tol[t]))
    split = {}
    for k, (e, ws) in enumerate(edges.items()):
        if k and e[0] == e[1]: continue
        d = np.array([-((P[b] - P[a]) @ N[a] * N[a] + (P[a] - P[b]) @ N[b] * N[b]) / 8 for a, b, _ in ws]); m = d.mean(0); r = np.linalg.norm(m)
        if r > min(w[2] for w in ws) and np.linalg.norm(d - m, axis=1).max() < .3 * r + .0002: split[e] = (len(split), m)      # sides that disagree are a hard edge: leave it alone
    new, add = {}, {k: [] for k in ('P', 'N', 'UV', 'M', 'J', 'W', 'src')}; base = A['src'].max() + 1
    def mid(a, b):
        e = (min(g[a], g[b]), max(g[a], g[b]))
        if e not in split: return -1
        key = (min(a, b), max(a, b))
        if key not in new:
            new[key] = len(P) + len(new); i, d = split[e]; n = N[a] + N[b]; w = {}
            for v in (a, b):
                for j, x in zip(A['J'][v], A['W'][v]): w[j] = w.get(j, 0) + x / 2
            top = sorted(w.items(), key=lambda x: -x[1])[:4]; top += [(top[0][0], 0.)] * (4 - len(top)); tw = np.array([x for _, x in top]); tw /= tw.sum()
            for k, x in dict(P=(P[a] + P[b]) / 2 + d, N=n / np.linalg.norm(n), UV=(A['UV'][a] + A['UV'][b]) / 2, M=A['M'][a], J=[j for j, _ in top], W=tw, src=base + i).items(): add[k].append(x)
        return new[key]
    out = []; pos = lambda v: P[v] if v < len(P) else add['P'][v - len(P)]
    for a, b, c in I.tolist():
        m = [mid(a, b), mid(b, c), mid(c, a)]; n = sum(x >= 0 for x in m)
        if n == 0: out.append((a, b, c))
        elif n == 3: out += [(a, m[0], m[2]), (m[0], b, m[1]), (m[2], m[1], c), tuple(m)]
        else:
            while not (m[0] >= 0 and (n == 1 or m[1] >= 0)): a, b, c = b, c, a; m = m[1:] + m[:1]
            if n == 1: out += [(a, m[0], c), (m[0], b, c)]
            elif np.linalg.norm(pos(a) - pos(m[1])) < np.linalg.norm(pos(m[0]) - pos(c)): out += [(m[0], b, m[1]), (a, m[0], m[1]), (a, m[1], c)]
            else: out += [(m[0], b, m[1]), (a, m[0], c), (m[0], m[1], c)]
    B = dict(A, I=np.array(out, np.int32))
    if new:
        for k, v in add.items(): B[k] = np.concatenate([A[k], np.array(v, A[k].dtype)])
    return B


def lids(A):
    """Re-weight the eyelids so that their margins follow the lid bones completely; Rocketbox shares them with the brow, which
    would sink a closing lid into the eyeball. -> dict of the angles (radians about the eyeball centre) a blink needs."""
    B = HS.INDEX; out = {}
    for lid, eye, top in (('lidTL', 'eyeL', 1), ('lidTR', 'eyeR', 1), ('lidBL', 'eyeL', 0), ('lidBR', 'eyeR', 0)):
        b, hit = B[lid], A['J'] == B[lid]; w = (A['W'] * hit).sum(1); x = np.clip(w / w.max() / .8, 0, 1); x = x * x * (3 - 2 * x); v = np.nonzero(w > .01)[0]
        for i in v:
            k = np.argmax(hit[i]); rest = np.delete(A['W'][i], k); rest = rest / max(rest.sum(), 1e-9) * (1 - x[i]); A['W'][i] = np.insert(rest, k, x[i]) if rest.sum() + x[i] > .99 else np.eye(4)[k]
        d = A['P'][v] - A['rest'][B[eye], :3, 3]; c = np.abs(d[:, 0]) < .006; m = np.arctan2(d[c, 1], d[c, 2]); f = x[v][c] > .8; out[lid] = float(m[f].min() if top else m[f].max())
    return dict(top=round((out['lidTL'] + out['lidTR']) / 2, 3), bottom=round((out['lidBL'] + out['lidBR']) / 2, 3))


def mouth_loop(A, I, face):
    """The open rim between the lips: 16 vertices, the same in every Rocketbox head. -> vertex ids in order, or None"""
    _, g = np.unique(np.round(A['P'] * 20000).astype(np.int64), axis=0, return_inverse=True); g = g.reshape(-1); T = I[face]; E = {}
    for t in T:
        for j in range(3): E[(g[t[j]], g[t[(j + 1) % 3]])] = t[j]
    nxt = {a: (b, v) for (a, b), v in E.items() if (b, a) not in E}; eye = A['rest'][HS.INDEX['eyeL'], :3, 3]; todo = set(nxt)
    while todo:
        a = next(iter(todo)); loop = []
        while a in todo: todo.discard(a); loop.append(nxt[a][1]); a = nxt[a][0]
        q = A['P'][loop]; c = q.mean(0)
        if 10 <= len(loop) <= 24 and abs(c[0]) < .01 and -.09 < c[1] - eye[1] < -.045 and np.ptp(q[:, 0]) < .07: return loop
    return None


def plug(A, loop):
    """Triangles that close the slit between the lips, on copies of its rim. -> (old index of each copy, triangles into the copies)"""
    x = A['P'][loop][:, 0]; a, b = int(np.argmin(x)), int(np.argmax(x)); n = len(loop); up = [(a + k) % n for k in range((b - a) % n + 1)]; dn = [(a - k) % n for k in range((a - b) % n + 1)]; T = []; i = j = 0
    while i < len(up) - 1 or j < len(dn) - 1:
        if j == len(dn) - 1 or (i < len(up) - 1 and x[up[i + 1]] <= x[dn[j + 1]]): t = (up[i], dn[j], up[i + 1]); i += 1
        else: t = (up[i], dn[j], dn[j + 1]); j += 1
        if len(set(t)) == 3: T.append(t)
    T = np.array(T); rim = {(loop[k], loop[(k + 1) % n]) for k in range(n)}; same = sum((loop[t[k]], loop[t[(k + 1) % 3]]) in rim for t in T for k in range(3)); against = sum((loop[t[(k + 1) % 3]], loop[t[k]]) in rim for t in T for k in range(3))
    return np.array(loop), T if against > same else T[:, ::-1]


# ---------------------------------------------------------------------------------------------- simplification
class Simplifier:
    """Quadric edge collapse onto existing vertices, so every level of detail indexes one shared vertex buffer.

    The error is summed over several poses at once: a knee that is flat while standing but sharp while seated keeps its
    loops. Texture and normal seams survive because a vertex may only move along an edge that maps all of its copies."""

    def __init__(self, poses, N, I, group, weight, seam=1.0):
        # poses [k,v,3]; group [v] = which copies are the same surface point; weight [tri] = importance
        self.PP = np.swapaxes(poses, 0, 1).astype(np.float64); self.I = I.copy(); self.group = group; self.N = N
        self.alive = np.ones(len(I), bool); ng = group.max() + 1; self.k = poses.shape[0]
        rep = np.empty(ng, np.int64); rep[group[::-1]] = np.arange(len(group))[::-1]; self.X = self.PP[rep]           # [g,k,3]
        self.T = group[I]; bad = (self.T[:, 0] == self.T[:, 1]) | (self.T[:, 1] == self.T[:, 2]) | (self.T[:, 0] == self.T[:, 2]); self.alive[bad] = False
        self.tris = [set() for _ in range(ng)]
        for t in np.nonzero(self.alive)[0]:
            for g in self.T[t]: self.tris[g].add(int(t))
        self.Q = np.zeros((ng, self.k, 4, 4)); X = self.X
        a, b, c = X[self.T[:, 0]], X[self.T[:, 1]], X[self.T[:, 2]]; n = np.cross(b - a, c - a); ar = np.linalg.norm(n, axis=2, keepdims=True); n = n / np.maximum(ar, 1e-12)
        pl = np.concatenate([n, -np.sum(n * a, 2, keepdims=True)], 2); K = np.einsum('tki,tkj->tkij', pl, pl) * (ar * .5 * weight[:, None, None])[..., None]; K[~self.alive] = 0
        for j in range(3): np.add.at(self.Q, self.T[:, j], K)
        # borders and seams get a plane standing on the edge, so outlines keep their shape
        edges = {}
        for t in np.nonzero(self.alive)[0]:
            for j in range(3): u, v = int(self.T[t, j]), int(self.T[t, (j + 1) % 3]); edges.setdefault((min(u, v), max(u, v)), []).append((int(t), j))
        self.border = [set() for _ in range(ng)]; self.locked = np.zeros(ng, bool)
        for (u, v), ts in edges.items():
            wedge = {(self.I[t, j], self.I[t, (j + 1) % 3]) if self.T[t, j] == u else (self.I[t, (j + 1) % 3], self.I[t, j]) for t, j in ts}
            if len(ts) == 1: self.border[u].add(v); self.border[v].add(u)
            elif len(ts) > 2: self.locked[[u, v]] = True
            if len(ts) == 1 or len(wedge) > 1:
                s = 1. if len(ts) == 1 else .12 * seam
                for t, _ in ts:
                    e = X[v] - X[u]; m = np.cross(e, n[t]); l = np.linalg.norm(m, axis=1, keepdims=True); m = m / np.maximum(l, 1e-12)
                    p = np.concatenate([m, -np.sum(m * X[u], 1, keepdims=True)], 1); Kb = np.einsum('ki,kj->kij', p, p) * (np.sum(e * e, 1) * s * weight[t])[:, None, None]
                    self.Q[u] += Kb; self.Q[v] += Kb
        self.stamp = np.zeros(ng, np.int64); self.heap = []; self.edges = edges
        for (u, v) in edges: self._push(u, v); self._push(v, u)

    def _cost(self, u, v):
        x = np.concatenate([self.X[v], np.ones((self.k, 1))], 1); e = np.einsum('ki,kij,kj->', x, self.Q[u] + self.Q[v], x)
        d = self.X[u] - self.X[v]; return max(e, 0) / self.k + 1e-7 * float(np.sum(d * d)) / self.k

    def _push(self, u, v):
        if self.locked[u]: return
        if self.border[u] and (v not in self.border[u] or len(self.border[u]) != 2): return      # outlines only shrink along themselves
        heapq.heappush(self.heap, (self._cost(u, v), int(u), int(v), int(self.stamp[u]), int(self.stamp[v])))

    def _neighbours(self, g): return {int(x) for t in self.tris[g] for x in self.T[t]} - {g}

    def _try(self, u, v):
        shared = self.tris[u] & self.tris[v]
        if not shared: return False
        if len(self._neighbours(u) & self._neighbours(v)) != len(shared): return False           # would pinch the surface
        wedge = {}
        for t in shared:
            i = list(self.T[t]); a, b = self.I[t, i.index(u)], self.I[t, i.index(v)]
            if wedge.setdefault(a, b) != b: return False
        rest = self.tris[u] - shared
        for t in rest:
            if self.I[t, list(self.T[t]).index(u)] not in wedge: return False                     # a copy of u beyond a seam has nowhere to go
        if rest:
            ts = np.fromiter(rest, int); A = self.X[self.T[ts]].copy(); n0 = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]); A[self.T[ts] == u] = self.X[v]
            n1 = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]); l0 = np.linalg.norm(n0, axis=2); l1 = np.linalg.norm(n1, axis=2)
            if (np.sum(n0 * n1, 2) < .25 * l0 * l1).any() or (l1 < 1e-9).any(): return False       # flipped or degenerate
        for t in shared:
            self.alive[t] = False
            for g in self.T[t]: self.tris[g].discard(t)
        for t in rest:
            j = list(self.T[t]).index(u); self.I[t, j] = wedge[self.I[t, j]]; self.T[t, j] = v; self.tris[v].add(t)
        self.tris[u].clear(); self.Q[v] += self.Q[u]
        for b in list(self.border[u]):
            self.border[b].discard(u)
            if b != v: self.border[b].add(v); self.border[v].add(b)
        self.border[u].clear(); self.stamp[u] = -1; self.stamp[v] += 1
        for w in self._neighbours(v): self._push(w, v); self._push(v, w)
        return True

    def drop(self, mask):
        """Remove whole triangles (lashes, earrings...) before going to a coarser level."""
        for t in np.nonzero(mask & self.alive)[0]:
            self.alive[t] = False
            for g in self.T[t]: self.tris[g].discard(int(t))

    def run(self, target, limit=np.inf):
        n = int(self.alive.sum())
        while n > target and self.heap:
            c, u, v, su, sv = heapq.heappop(self.heap)
            if su != self.stamp[u] or sv != self.stamp[v] or c > limit: 
                if c > limit: break
                continue
            before = len(self.tris[u] & self.tris[v])
            if self._try(u, v): n -= before
        return self.I[self.alive], np.nonzero(self.alive)[0]


# ---------------------------------------------------------------------------------------------- ordering
def order(levels, nv, cache=24):
    """Reorder triangles for the vertex cache and vertices by first use (coarsest level first), which also makes the
    delta-coded file small. levels: [lod0, lod1, lod2] index arrays -> (new levels, old index of each new vertex)."""
    def greedy(I):
        adj = [[] for _ in range(nv)]
        for t, tri in enumerate(I.tolist()):
            for v in tri: adj[v].append(t)
        done = np.zeros(len(I), bool); live = np.array([len(a) for a in adj]); stamp = np.full(nv, -10 ** 9); clock = 0; out = []; cur = int(I[0, 0]); cursor = 0; L = I.tolist(); stack = []
        while True:
            for t in adj[cur]:
                if done[t]: continue
                done[t] = True; out.append(t)
                for v in L[t]:
                    live[v] -= 1; stack.append(v)
                    if clock - stamp[v] > cache: stamp[v] = clock; clock += 1
            best, pick = -1, -1
            for t in adj[cur]:
                for v in L[t]:
                    if live[v] > 0:
                        p = clock - stamp[v] if clock - stamp[v] + 2 * live[v] <= cache else 0
                        if p > best: best, pick = p, v
            if pick < 0:
                while stack:
                    v = stack.pop()
                    if live[v] > 0: pick = v; break
            if pick < 0:
                while cursor < nv and live[cursor] <= 0: cursor += 1
                if cursor >= nv: break
                pick = cursor
            cur = pick
        return I[out]
    lv = [greedy(I) for I in levels]; seen = np.full(nv, -1); keep = []
    for v in np.concatenate([lv[0].ravel()]):
        if seen[v] < 0: seen[v] = len(keep); keep.append(v)
    def roll(I):                                         # start every triangle at its lowest vertex: winding stays, deltas shrink
        k = np.argmin(I, 1); return np.stack([np.take_along_axis(I, ((k + j) % 3)[:, None], 1)[:, 0] for j in range(3)], 1)
    return [roll(seen[I]) for I in lv], np.array(keep)
