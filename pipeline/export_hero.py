"""Exports the Machine and the five crystals (kit/hero.py) to assets/hero.tpk.

    blpy pipeline/hero_atlas.py                    first: the bakes use its colours
    blpy pipeline/export_hero.py [--out assets/hero.tpk] [--spp 1024] [--threads 2] [--no-light]

The pack is an ordinary prop pack (see export_props.py: every prop has .p .n .t .m .a .i), so Library.loadProps('hero') reads it
unchanged. On top of that it carries what the generic format has no place for. Everything below is in three.js axes (x right,
y up, z towards the viewer), metres and radians; the machine stands on y = 0, its middle at x = z = 0, its front faces +z.

EXTRA ARRAYS
  <machine prop>.l       u8x3  light of the machine's own tubes per vertex, path traced with every part in place and the glass out.
                               L = (l / 255)^3 * meta.machine.own; add  albedo * L * level  to the outgoing radiance (level = the factor you
                               also give to `hero_emit`). For rough metals use F0 * L in place of the missing local reflections.
  machine_coil.l         u8x3  the same for all five live slots, one after the other: vertex v in slot k is at k * count + v
  machine_shards.s       u8    which shard a vertex belongs to, 0 .. meta.machine.shards.count - 1
  machine_shards.cells   f32x4 per shard: centre x, y, z and area in m2. Shards are sorted by distance from the point of impact,
                               so `s` also gives the order in which cracks and pieces should start to move.
  crystal_*.k            u8    which convex solid of the crystal a vertex belongs to
  crystal_*.q            i8x3  smooth normal (angle-weighted over all facets that meet there), for rim light and soft refraction
  crystal_*.planes       f32x4 the facets as planes n.x <= d (x in the crystal's own space), solid after solid
  crystal_*.parts        u16x2 per solid: first plane, number of planes

A ray that is inside solid s leaves it at t = min over its planes of (d - n.o) / n.dir, taken where n.dir > 0, and the plane that wins is
the back-face normal. Micro-bevels are in the triangles (UV.x = 1 there, 0 on facets) but not in the planes: they are for the eye, not
for the optics. Solids overlap; a ray that leaves one inside another simply goes on.

META
  meta.machine           plates [{name, centre, normal, drift}], display, sockets, coil, items, flap, glass, shards, header, keypad, slot, glow
  meta.crystals          [{name, height, radius, color}] for crystal_0 .. crystal_4; their origin is the point they hover and turn around"""
import argparse, math, os, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, 'pipeline'))
import numpy as np, bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from kit import core as K, registry as R, materials as MT, hero as H
from export_props import hemi
import hero_atlas as AT
import tpak

T0 = time.time()
def log(*a): print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)
def three(p): return [round(float(p[0]), 5), round(float(p[2]), 5), round(float(-p[1]), 5)]                    # Blender point or direction -> three.js
def three_box(x0, x1, z0, z1): return [round(v, 5) for v in (x0, z0, x1, z1)]                                    # rectangle on the front: left, bottom, right, top

# ------------------------------------------------------------------ geometry
def corners(o, attr=None):
    """Per triangle corner: position, normal, uv, material id and the value of an integer face attribute."""
    P, N, T, M, _ = K.extract(o, weld_out=False); X = np.zeros(len(P), np.int64)
    if attr:
        me = o.data; poly = np.empty(len(me.loop_triangles), np.int32); me.loop_triangles.foreach_get('polygon_index', poly); v = np.empty(len(me.polygons), np.int32); me.attributes[attr].data.foreach_get('value', v); X = np.repeat(v[poly], 3)
    return P, N, T, M, X
def weld(P, N, T, M, X):
    """Shared vertices in order of first use -> P, N, T, M, X, index."""
    key = np.concatenate([np.round(P * 40000), np.round(N * 200), np.round(T * 8000), M[:, None], X[:, None]], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); order = np.argsort(first); rank = np.empty_like(order); rank[order] = np.arange(len(order)); f = first[order]
    return P[f], N[f], T[f], M[f], X[f], rank[inv.reshape(-1)].astype(np.uint32)
def smooth_normals(P, I, X):
    """Angle-weighted average over everything that meets at a corner of the same solid."""
    key = np.concatenate([np.round(P * 40000), X[:, None]], 1).astype(np.int64); _, at = np.unique(key, axis=0, return_inverse=True); at = at.reshape(-1); F = I.reshape(-1, 3); S = np.zeros((at.max() + 1, 3)); A = P[F]; fn = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-20)
    for k in range(3):
        u, v = A[:, (k + 1) % 3] - A[:, k], A[:, (k + 2) % 3] - A[:, k]; c = (u * v).sum(1) / np.maximum(np.linalg.norm(u, axis=1) * np.linalg.norm(v, axis=1), 1e-20); np.add.at(S, at[F[:, k]], fn * np.arccos(np.clip(c, -1, 1))[:, None])
    S /= np.maximum(np.linalg.norm(S, axis=1, keepdims=True), 1e-20); return S[at]

# ------------------------------------------------------------------ occlusion and light, both with every part in its place
_HEMI = hemi(48)
def occlusion(P, N, bvh, dist, floor=True):
    """1 = open. Cosine-weighted, near things count more; the floor is a plane at z = 0."""
    out = np.empty(len(P), np.float32); memo = {}
    for k in range(len(P)):
        key = (*np.round(P[k] * 700).astype(int), *np.round(N[k] * 12).astype(int)); v = memo.get(key)
        if v is None:
            n = Vector(N[k].tolist()).normalized(); t = (Vector((0, 0, 1)) if abs(n.z) < .9 else Vector((1, 0, 0))).cross(n).normalized(); b = n.cross(t); o = Vector(P[k].tolist()) + n * .0016; hit = 0.0
            for x, y, z in _HEMI:
                d = t * x + b * y + n * z; h = bvh.ray_cast(o, d, dist)[3]
                if floor and d.z < -1e-4: g = o.z / -d.z; h = g if h is None or g < h else h
                if h is not None and h < dist: hit += 1 - max(h, 0) / dist * .8
            v = memo[key] = 1 - hit / len(_HEMI)
        out[k] = v
    return np.clip(out, 0, 1)

def bake_light(P, N, spp):
    """Irradiance / pi arriving at points P with normals N (Blender axes): one tiny triangle per point, path traced by Cycles.
    The radiance of a matt surface is its albedo times this."""
    sc = bpy.context.scene; key = np.concatenate([np.round(P * 1500), np.round(N * 10)], 1).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); p, n = P[first].astype(np.float64), N[first].astype(np.float64); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    a = np.cross(n, np.where(np.abs(n[:, 2:]) < .9, (0., 0., 1.), (1., 0., 0.))); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(n, a); c = p + n * .0016; m = len(p); V = np.stack([c + (a * math.cos(t) + b * math.sin(t)) * .0003 for t in (0, 2.0944, 4.1888)], 1)
    me = bpy.data.meshes.new('probe'); me.vertices.add(m * 3); me.vertices.foreach_set('co', V.astype(np.float32).ravel()); me.loops.add(m * 3); me.loops.foreach_set('vertex_index', np.arange(m * 3, dtype=np.int32)); me.polygons.add(m); me.polygons.foreach_set('loop_start', np.arange(0, m * 3, 3, dtype=np.int32)); me.update(calc_edges=True)
    white = bpy.data.materials.new('probe'); white.use_nodes = True; bsdf = white.node_tree.nodes['Principled BSDF']; bsdf.inputs['Roughness'].default_value = 1; bsdf.inputs['Specular IOR Level'].default_value = 0; me.materials.append(white); o = bpy.data.objects.new('probe', me); sc.collection.objects.link(o)
    for q in ('visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter', 'visible_shadow'): setattr(o, q, False)
    col = me.color_attributes.new('L', 'FLOAT_COLOR', 'CORNER'); me.color_attributes.active_color = col
    for x in sc.objects: x.select_set(x is o)
    bpy.context.view_layer.objects.active = o; sc.cycles.samples = spp; sc.render.bake.target = 'VERTEX_COLORS'; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'})
    L = np.empty(m * 12, np.float32); me.color_attributes['L'].data.foreach_get('color', L); bpy.data.objects.remove(o); return np.maximum(L.reshape(m, 3, 4)[:, :, :3].mean(1), 0)[inv.reshape(-1)]
def lighting_scene(threads):
    """Lamps on, metals replaced by matt grey (a mirror only makes noise in a diffuse bake), a stone floor to bounce off."""
    sc = bpy.context.scene; r = sc.render; r.engine = 'CYCLES'; r.threads_mode = 'FIXED'; r.threads = threads; c = sc.cycles; c.device = 'CPU'; c.use_adaptive_sampling = False; c.max_bounces = c.diffuse_bounces = 7; c.glossy_bounces = 0; c.transmission_bounces = 2; c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 8
    for name, m in MT._cache.items():
        d, b = MT.TABLE[name], m.node_tree.nodes['Principled BSDF']; b.inputs['Specular IOR Level'].default_value = 0
        if d['metal'] > .5 or d['glass']:
            for s in ('Base Color', 'Normal', 'Roughness'):
                for l in list(b.inputs[s].links): m.node_tree.links.remove(l)
            b.inputs['Base Color'].default_value = (*[min(.75, .62 * x) for x in d['tint']], 1); b.inputs['Metallic'].default_value = 0; b.inputs['Transmission Weight'].default_value = 0; b.inputs['Roughness'].default_value = 1
    world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True; world.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1); H.machine_lights(); K.floor_quad(-5, -5, 5, 5, 0, 'terrazzo', name='floor')

# ------------------------------------------------------------------ where things are
def machine_meta(cells):
    x, y, z = H.DISPLAY['center']; w, h = H.DISPLAY['size']; fx0, fx1, fz0, fz1 = H.FLAP; sx, sy, sw, sh = AT.REG['smudge']; p0, p1, q0, q1, _ = H.PANE; mid = lambda o: three(sum((Vector(v.co) for v in o.data.vertices), Vector()) / len(o.data.vertices)); plates = []
    face = ('left corner', 'right corner', 'sill', 'lower control column', 'header frame', 'left, upper', 'left, lower', 'right, upper', 'right, lower', 'lid, front', 'lid, rear', 'back, upper', 'back, middle', 'back, service door', 'kick plate')
    for i, (_, drift) in enumerate(H.PLATES):
        o = R.PROPS[f'machine_plate_{i:02d}']['fn'](); n = Vector((0, 0, 0))
        for p in o.data.polygons:
            if o.data.materials[p.material_index].name.startswith(('hero', 'steel')): n += p.normal * p.area
        plates.append(dict(name=f'machine_plate_{i:02d}', what=face[i], centre=mid(o), normal=three(n.normalized()), drift=three(Vector(drift).normalized()))); K.delete(o)
    rows = ('mugs', 'keys', 'milk', 'moons', 'slippers')
    return dict(size=[1.05, 2.02, .88], plates=plates,
        display=dict(prop='machine_display', centre=three((x, y, z)), width=w, height=h, rect=three_box(x - w / 2, x + w / 2, z - h / 2, z + h / 2), normal=[0, 0, 1]),
        sockets=[dict(centre=three((H.XC, H.INLAY_Y, q)), ring=f'machine_ring_{k}', stone=f'crystal_socketed_{k}') for k, q in enumerate(H.SOCKET_Z)], socket=dict(prop='machine_socket', radius=H.SOCKET_R, depth=.0185, normal=[0, 0, 1]),
        coils=[dict(row=r, col=c, at=three(H.slot(r, c)), item=f'machine_item_{k}', item_at=three(H.item_place(r, c)), what=rows[k]) for k, (r, c) in enumerate(H.LIVE)], coil=dict(prop='machine_coil', axis=[0, 0, 1], pitch=H.COIL['pitch'], turns=H.COIL['turns'], radius=H.COIL['R']),
        fall=dict(z=round(-(H.PANE_Y + H.PANE_T + .058), 5), floor=.206, what='between the trays and the glass: an item pushed out by one turn drops here, down to the bin behind the flap'),
        flap=dict(prop='machine_flap', hinge=three(((fx0 + fx1) / 2, H.FLAP_Y, fz1)), axis=[1, 0, 0], swing=[0, 1.05], rect=three_box(fx0, fx1, fz0, fz1)),
        glass=dict(prop='machine_glass', rect=three_box(p0, p1, q0, q1), z=round(-H.PANE_Y, 5), thickness=H.PANE_T, smudge=[round(v, 6) for v in (sx / 1024, 1 - (sy + sh) / 1024, (sx + sw) / 1024, 1 - sy / 1024)], impact=three((H.IMPACT[0], H.PANE_Y, H.IMPACT[1]))),
        shards=dict(prop='machine_shards', count=len(cells)),
        header=dict(rect=three_box(-.419, .422, 1.7615, 1.9455), z=round(-(H.YF + .0035), 5)), keypad=dict(centre=three((H.XC, H.YF - .0095, .88)), pitch=.0216, keys='ABCDE12345'), slot=dict(centre=three((H.XC - .053, H.YF - .0095, .777))),
        plug=dict(at=three((.764, .546, .0105)), what='the end of the cord, on the floor'), glow=dict(at=[-.12, 1.10, .36], color=[1.0, .765, .49], what='middle of the lit window, for a point light that stands in for the whole'),
        seams=dict(what='the carcass under the plates is a hallway: wallpaper, skirting, a door frame with pencil marks behind plate 00'))

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--out', default=os.path.join(ROOT, 'assets', 'hero.tpk')); ap.add_argument('--spp', type=int, default=1024); ap.add_argument('--threads', type=int, default=2); ap.add_argument('--no-light', action='store_true'); a = ap.parse_args()
    K.reset(); names = [n for n, s in R.PROPS.items() if s['lib'] == 'hero']; geo = {}
    for n in names:
        o = R.PROPS[n]['fn'](); P, N, T, M, X = corners(o, 'shard' if n == 'machine_shards' else 'part' if n.startswith('crystal') else None)
        if n == 'machine_shards':                                                                                                       # number them outwards from the point of impact
            c = np.stack([P[X == k].mean(0) for k in range(X.max() + 1)]); rank = np.argsort(np.argsort(np.hypot(c[:, 0] - H.IMPACT[0], c[:, 2] - H.IMPACT[1]))); X = rank[X]; od = np.argsort(np.repeat(X[::3], 1), kind='stable'); od = (od[:, None] * 3 + np.arange(3)).ravel(); P, N, T, M, X = P[od], N[od], T[od], M[od], X[od]
        geo[n] = dict(zip(('P', 'N', 'T', 'M', 'X', 'I'), weld(P, N, T, M, X))); geo[n]['solids'] = [[list(p) for p in s] for s in o['solids']] if 'solids' in o else None; K.delete(o)
    log(len(names), 'props,', sum(len(g['I']) // 3 for g in geo.values()), 'triangles,', sum(len(g['P']) for g in geo.values()), 'vertices')

    # ---- occlusion: the closed machine for what is seen while it stands, each plate alone for its unpainted back
    places = {}
    for n, at in H.placements(): places.setdefault(n, []).append(np.array(at, np.float32))
    inside = [n for n in names if n.startswith('machine_') and n not in ('machine_glass', 'machine_shards')]; at_ = lambda n: places.get(n, [np.zeros(3, np.float32)])
    def tree(parts):
        V, F, k = [], [], 0
        for n in parts:
            for t in at_(n): V.append(geo[n]['P'] + t); F.append(geo[n]['I'].reshape(-1, 3) + k); k += len(geo[n]['P'])
        return BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(F).tolist())
    closed, open_ = tree(inside), tree([n for n in inside if not n.startswith('machine_plate')]); back = MT.TABLE['steel_dark']['id']
    for n in inside:
        g, dist = geo[n], R.PROPS[n]['ao']; g['A'] = occlusion(g['P'] + at_(n)[0], g['N'], open_ if n == 'machine_body' else closed, dist)
        if n.startswith('machine_plate'): k = g['M'] == back; g['A'][k] = occlusion(g['P'][k], g['N'][k], tree([n]), .12, floor=False) if k.any() else 0
    log('occlusion')

    # ---- the machine's own light
    own = 1.0
    if not a.no_light:
        MT.clear(); H.assemble(); lighting_scene(a.threads); jobs = [(n, k, t) for n in inside for k, t in enumerate(at_(n)) if k == 0 or n == 'machine_coil']; L = bake_light(np.concatenate([geo[n]['P'] + t for n, _, t in jobs]), np.concatenate([geo[n]['N'] for n, _, _ in jobs]), a.spp); own = round(float(np.percentile(L.max(1), 99.8)), 4); i = 0
        for n, _, t in jobs: c = len(geo[n]['P']); geo[n].setdefault('L', []).append(np.round(np.cbrt(np.clip(L[i:i + c] / own, 0, 1)) * 255).astype(np.uint8)); i += c
        log('own light: brightest', own)

    # ---- pack
    arr, props = {}, {}
    for n in names:
        g = geo[n]; Q = K.to_three(g['P']); s = float(np.abs(Q).max()) + 1e-6; u = float(np.abs(g['T']).max()) + 1e-6; c = len(Q)
        arr[n + '.p'] = np.round(Q / s * 32767).astype(np.int16); arr[n + '.n'] = np.round(K.to_three(g['N']) * 127).astype(np.int8); arr[n + '.t'] = np.round(g['T'] / u * 32767).astype(np.int16); arr[n + '.m'] = g['M'].astype(np.uint8); arr[n + '.a'] = np.round(g.get('A', np.ones(c)) * 255).astype(np.uint8); arr[n + '.i'] = g['I'].astype(np.uint16)
        props[n] = dict(s=s, u=u, tri=len(g['I']) // 3, lo=[round(float(x), 4) for x in Q.min(0)], hi=[round(float(x), 4) for x in Q.max(0)], solid=R.PROPS[n]['solid'])
        if 'L' in g: arr[n + '.l'] = np.concatenate(g['L'])
        if n == 'machine_shards':
            arr[n + '.s'] = g['X'].astype(np.uint8); cells = np.zeros((g['X'].max() + 1, 4), np.float32); F = g['I'].reshape(-1, 3); q = Q[F]; area = np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1) / 2; front = (g['X'][F[:, 0]], K.to_three(g['N'])[F[:, 0], 2] > .9)
            for k in range(len(cells)): f = (front[0] == k) & front[1]; cells[k] = [*((q[f].mean(1) * area[f, None]).sum(0) / area[f].sum() - (0, 0, H.PANE_T / 2)), area[f].sum()]
            arr[n + '.cells'] = cells
        if g['solids']:
            arr[n + '.k'] = g['X'].astype(np.uint8); arr[n + '.q'] = np.round(K.to_three(smooth_normals(g['P'], g['I'], g['X'])) * 127).astype(np.int8); planes = np.array([p for s_ in g['solids'] for p in s_], np.float32); planes[:, :3] = K.to_three(planes[:, :3]); arr[n + '.planes'] = planes
            count = [len(s_) for s_ in g['solids']]; arr[n + '.parts'] = np.stack([np.cumsum([0] + count[:-1]), count], 1).astype(np.uint16)
    crystals = []
    for k, name in enumerate(('ARRIVAL', 'DUTY', 'LAYOVER', 'SCREENING', 'DEPARTURE')): m = props[f'crystal_{k}']; crystals.append(dict(name=name, height=round(m['hi'][1] - m['lo'][1], 4), radius=round(float(np.linalg.norm(geo[f'crystal_{k}']['P'], axis=1).max()), 4), color=list(AT.CRYSTAL[k])))
    machine = machine_meta(arr['machine_shards.cells']); machine['own'] = own
    raw = tpak.write(a.out, dict(props=props, machine=machine, crystals=crystals), arr); tri = lambda *p: sum(props[n]['tri'] * len(at_(n)) for n in names if n.startswith(p))
    log(f"wrote {a.out}: {os.path.getsize(a.out) / 1024:.0f} KB ({raw // 1024} KB unpacked)"); log('triangles: machine', tri('machine_'), '| crystals', [props[f'crystal_{k}']['tri'] for k in range(5)], '| socketed', [props[f'crystal_socketed_{k}']['tri'] for k in range(5)])
if __name__ == '__main__': main()
