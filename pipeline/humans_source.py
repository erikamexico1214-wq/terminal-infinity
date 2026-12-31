"""Rocketbox avatars and mocap (FBX) -> plain numpy, already in three.js axes: metres, y up, facing +Z.

Biped files parent the clavicles to the neck and the thighs to the first spine bone, although neither actually follows
that parent. Sampling world matrices and re-expressing them in the hierarchy below makes every joint offset constant,
which is what lets one small clip drive every body of the same sex without the feet sliding."""
import bpy, glob, os
import numpy as np

# name, parent, source bone. Order is parent-first; the first 22 are the ones the clips animate.
BODY = [('pelvis', None, 'Pelvis'), ('spine', 'pelvis', 'Spine'), ('spine1', 'spine', 'Spine1'), ('spine2', 'spine1', 'Spine2'),
        ('neck', 'spine2', 'Neck'), ('head', 'neck', 'Head'),
        ('clavL', 'spine2', 'L Clavicle'), ('armL', 'clavL', 'L UpperArm'), ('foreL', 'armL', 'L Forearm'), ('handL', 'foreL', 'L Hand'),
        ('clavR', 'spine2', 'R Clavicle'), ('armR', 'clavR', 'R UpperArm'), ('foreR', 'armR', 'R Forearm'), ('handR', 'foreR', 'R Hand'),
        ('thighL', 'pelvis', 'L Thigh'), ('calfL', 'thighL', 'L Calf'), ('footL', 'calfL', 'L Foot'), ('toeL', 'footL', 'L Toe0'),
        ('thighR', 'pelvis', 'R Thigh'), ('calfR', 'thighR', 'R Calf'), ('footR', 'calfR', 'R Foot'), ('toeR', 'footR', 'R Toe0')]
FACE = [('eyeL', 'head', 'LEye'), ('eyeR', 'head', 'REye'), ('lidTL', 'head', 'LEyeBlinkTop'), ('lidTR', 'head', 'REyeBlinkTop'),
        ('lidBL', 'head', 'LEyeBlinkBottom'), ('lidBR', 'head', 'REyeBlinkBottom')]
FINGERS = [(f'f{s}{f}{j}', f'hand{s}' if j == 0 else f'f{s}{f}{j-1}', f'{s} Finger{f}' + ('' if j == 0 else str(j)))
           for s in 'LR' for f in range(5) for j in range(3)]
BONES = BODY + FACE + FINGERS
NAMES = [b[0] for b in BONES]; INDEX = {n: i for i, n in enumerate(NAMES)}
PARENT = np.array([-1 if p is None else INDEX[p] for _, p, _ in BONES])
SOURCE = ['Bip01 ' + s for _, _, s in BONES]
NBODY, NFACE, NFING = len(BODY), len(FACE), len(FINGERS)

C3 = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], np.float64)      # Blender (x,y,z) -> three.js (x,z,-y)


def _rigid(m):
    """Blender matrix -> 4x4 without scale, in three.js world axes (bone-local axes are kept)."""
    a = np.array(m, np.float64); r = C3 @ a[:3, :3]; r /= np.linalg.norm(r, axis=0)
    o = np.eye(4); o[:3, :3] = r; o[:3, 3] = C3 @ a[:3, 3]; return o


def inv(M):
    """Inverse of rigid 4x4s (any leading shape)."""
    o = np.zeros_like(M); R = np.swapaxes(M[..., :3, :3], -1, -2); o[..., :3, :3] = R
    o[..., :3, 3] = -np.einsum('...ij,...j->...i', R, M[..., :3, 3]); o[..., 3, 3] = 1; return o


def quat(R):
    """Rotation matrices -> quaternions (x,y,z,w)."""
    from scipy.spatial.transform import Rotation
    s = R.shape[:-2]; return Rotation.from_matrix(R.reshape(-1, 3, 3)).as_quat().reshape(*s, 4)


def mat(q):
    from scipy.spatial.transform import Rotation
    s = q.shape[:-1]; return Rotation.from_quat(q.reshape(-1, 4)).as_matrix().reshape(*s, 3, 3)


def _import(path):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.wm.fbx_import(filepath=path)
    return next(o for o in bpy.data.objects if o.type == 'ARMATURE')


def load_avatar(folder):
    """-> dict(P,N,UV,M [per welded vertex], I [tris], J,W [4 influences], rest [bones,4,4], materials [names], textures {(part,kind): path})"""
    fbx = next(f for f in sorted(glob.glob(folder + '/Export/*.fbx')) if 'facial' not in f)
    arm = _import(fbx); ob = next(o for o in bpy.data.objects if o.type == 'MESH'); me = ob.data; me.calc_loop_triangles()
    A = arm.matrix_world; rest = np.stack([_rigid(A @ arm.data.bones[s].matrix_local) for s in SOURCE])
    for lid, eye in (('lidTL', 'eyeL'), ('lidBL', 'eyeL'), ('lidTR', 'eyeR'), ('lidBR', 'eyeR')):
        rest[INDEX[lid]] = rest[INDEX[eye]]             # lids are turned about the eyeball centre, so they must pivot there

    nv, nl, nt = len(me.vertices), len(me.loops), len(me.loop_triangles)
    co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); O = np.array(ob.matrix_world, np.float64)
    co = (C3 @ (O[:3, :3] @ co.reshape(-1, 3).T.astype(np.float64) + O[:3, 3:4])).T
    nr = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', nr)
    nr = (C3 @ (O[:3, :3] @ nr.reshape(-1, 3).T.astype(np.float64))).T; nr /= np.linalg.norm(nr, axis=1, keepdims=True) + 1e-12
    uv = np.empty(nl * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2).astype(np.float64)
    vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    li = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', li)
    mi = np.empty(nt, np.int32); me.loop_triangles.foreach_get('material_index', mi); mi = np.repeat(mi, 3)

    # weights: everything that is not in our skeleton is a face bone that stays at rest, so it moves with the head
    group = {g.index: INDEX.get(NAMES[SOURCE.index(g.name)]) if g.name in SOURCE else INDEX['head'] for g in ob.vertex_groups}
    WF = np.zeros((nv, len(BONES)))
    for v in me.vertices:
        for g in v.groups: WF[v.index, group[g.group]] += g.weight
    bare = WF.sum(1) < 1e-6
    if bare.any():                                      # a few source vertices carry no weights: copy the nearest one that does
        from scipy.spatial import cKDTree
        ok = np.nonzero(~bare)[0]; WF[bare] = WF[ok[cKDTree(co[ok]).query(co[bare])[1]]]
    J = np.argsort(-WF, axis=1)[:, :4]; W = np.take_along_axis(WF, J, 1); W /= W.sum(1, keepdims=True); J[W <= 0] = 0

    key = np.concatenate([vi[li][:, None], np.round(uv[li] * 16384).astype(np.int64), np.round(nr[li] * 512).astype(np.int64), mi[:, None]], 1)
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); back = back.reshape(-1); c = li[first]
    mats = [m.name for m in me.materials]
    def part(n): return 'head' if 'head' in n else 'glasses' if 'glasses' in n else 'opacity' if 'opac' in n else 'body'
    tex = {}
    for f in sorted(glob.glob(folder + '/Textures/*.tga')):
        b = os.path.basename(f)[:-4]
        if ' - ' in b: continue
        tex[(part(b), b.split('_')[-1])] = f
    return dict(P=co[vi[c]], N=nr[c], UV=uv[c], M=mi[first], I=back.reshape(-1, 3), J=J[vi[c]], W=W[vi[c]], rest=rest,
                src=vi[c], materials=[part(n) for n in mats], textures=tex)


def load_clip(path, step=2, start=None, end=None):
    """Sample an animation every `step` source frames (30 fps). -> dict(fps, L [F,bones,4,4] parent-relative, G [F,bones,4,4] world)"""
    arm = _import(path); sc = bpy.context.scene; f0, f1 = (int(round(v)) for v in arm.animation_data.action.frame_range)
    f0, f1 = f0 if start is None else start, f1 if end is None else min(end, f1); A = arm.matrix_world.copy(); G = []
    pb = [arm.pose.bones[s] for s in SOURCE]
    for f in range(f0, f1 + 1, step):
        sc.frame_set(f); G.append([_rigid(arm.matrix_world @ b.matrix) for b in pb])
    G = np.array(G); return dict(fps=sc.render.fps / step, G=G, L=local(G), frames=(f0, f1))


def local(G):
    """World matrices [...,bones,4,4] -> parent-relative."""
    L = G.copy(); c = PARENT >= 0; L[..., c, :, :] = inv(G[..., PARENT[c], :, :]) @ G[..., c, :, :]; return L


def world(L):
    """Parent-relative matrices -> world."""
    G = L.copy()
    for i, p in enumerate(PARENT):
        if p >= 0: G[..., i, :, :] = G[..., p, :, :] @ L[..., i, :, :]
    return G


def pose(avatar, clip_L):
    """Clip rotations on the avatar's own bone lengths. Only the pelvis and the first spine joint keep their mocap translation."""
    rl = local(avatar['rest']); L = clip_L.copy(); keep = [INDEX['pelvis'], INDEX['spine']]
    for i in range(len(BONES)):
        if i not in keep: L[..., i, :3, 3] = rl[i, :3, 3]
    for i in range(NBODY, NBODY + NFACE): L[..., i, :, :] = rl[i]
    return world(L)


def skin(avatar, G):
    """Linear blend skinning of positions and normals for one pose G [bones,4,4]."""
    M = G @ inv(avatar['rest']); B = np.einsum('vk,vkij->vij', avatar['W'], M[avatar['J']])
    P = np.einsum('vij,vj->vi', B[:, :3, :3], avatar['P']) + B[:, :3, 3]; N = np.einsum('vij,vj->vi', B[:, :3, :3], avatar['N'])
    return P, N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)
