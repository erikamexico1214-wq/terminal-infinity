"""Builds assets/humans/ from Microsoft Rocketbox (MIT): twelve travellers, their shared mocap clips and their luggage.

  blpy -I pipeline/humans.py --src <rocketbox checkout> [--stage chars,clips,accessories] [--only captain,hood] [--dump DIR]

chars        <id>.tpk          one mesh with three nested LODs, colour+opacity and normal+roughness atlases (WebP)
clips        clips.tpk         parent-relative quaternions for the 22 body bones, looped, plus a finger pose per clip
accessories  accessories.tpk   suitcase, bags, phone, cup, newspaper, coat; see humans_accessories.py"""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path.insert(0, HERE)      # -I drops the script folder
import argparse, time
import numpy as np
import tpak
import humans_source as HS, humans_mesh as HM, humans_atlas as HA, humans_clips as HC, humans_accessories as HX

OUT = os.path.join(ROOT, 'assets', 'humans')
# id: (Rocketbox folder, sex, options)
CAST = dict(captain=('Professions/Pilot_Male_01', 'm'), exec_m=('Professions/Business_Male_02', 'm'), exec_f=('Professions/Business_Female_01', 'f'),
            blazer_f=('Professions/Business_Female_02', 'f'), elder=('Adults/Male_Adult_03', 'm'), hood=('Adults/Male_Adult_18', 'm'),
            denim=('Adults/Male_Adult_12', 'm'), jacket=('Adults/Male_Adult_07', 'm'), sweater=('Adults/Male_Adult_02', 'm'),
            cardigan=('Adults/Female_Adult_09', 'f'), boots=('Adults/Female_Adult_04', 'f'), linen=('Adults/Female_Adult_14', 'f'))
LOD_TRIS = (7500, 2600, 900)
COLOR_PX, NORMAL_PX, SS = 1024, 1024, 3
# texels per metre asked for at 1024 px, before the common factor that makes everything fit
DENSITY = dict(eye=3600, lash=2000, face=640, head=640, hair=820, glasses=1500, hand=760, shoe=520, cloth=470)
FACE_GAIN = 2.2
IMPORTANCE = dict(face=10, eye=60, hair=2, head=2, lash=1, glasses=3, hand=1, shoe=1, cloth=1)      # weight of simplification error
STEP = .00025                                               # position grid in metres; .25 mm keeps 14 bits and compresses well
PLAIN, EYE, HEAD, CLOTH, HAIR = 0, 1, 2, 3, 4               # kinds of surface the shader tells apart (src/actors/human_shader.js); constant per triangle
# Every traveller must fit in BUDGET bytes. Steps of (colour quality, normal quality, blur of the clothes in texels), best first:
# tweed and leather grain cost the most and are missed the least, so cloth gives way long before the face does.
BUDGET = 190 * 1024
FIT = ((84, 74, 0), (82, 70, .35), (80, 68, .45), (78, 66, .55), (75, 62, .62), (72, 58, .7), (68, 54, .78), (64, 50, .86), (58, 46, .95), (50, 40, 1.05))
# How each outfit takes light. sheen: fuzz at grazing angles (knit 1, wool .8, suiting .35). shoe: base roughness.
LOOK = dict(captain=dict(sheen=.35, shoe=.34), exec_m=dict(sheen=.35, shoe=.34), exec_f=dict(sheen=.3, shoe=.36), blazer_f=dict(sheen=.9, shoe=.4), elder=dict(sheen=.8, shoe=.42),
            hood=dict(sheen=.6, shoe=.6), denim=dict(sheen=.35, shoe=.6), jacket=dict(sheen=.6, shoe=.42), sweater=dict(sheen=1., shoe=.45), cardigan=dict(sheen=.9, shoe=.45),
            boots=dict(sheen=.12, shoe=.44, gloss={(0, 1.2, .1): .46}), linen=dict(sheen=1., shoe=.45))


def anim(src, name): return os.path.join(src, 'Assets', 'Animations', 'all_animations_max_motextr_' + name + '.max.fbx')


def load(src, cid):
    folder, sex = CAST[cid][:2]; A = HS.load_avatar(os.path.join(src, 'Assets', 'Avatars', folder)); A['id'], A['sex'] = cid, sex; A['lids'] = HM.lids(A); return A


def smooth_outline(A):
    """Curve tolerance by body part: the eye forgives a coat, not a skull."""
    mats = np.array(A['materials'])[A['M'][A['I'][:, 0]]]; hand = np.isin(A['J'][A['I'][:, 0], 0], [i for i, n in enumerate(HS.NAMES) if n[0] == 'f' and n[1] in 'LR'])
    return HM.refine(A, np.where(np.isin(mats, ('opacity', 'glasses')), 1., np.where(mats == 'head', .0007, np.where(hand, .001, .0013))))


def study_poses(src, A):
    """The poses in which visibility, occlusion and simplification error are judged: bind, standing, striding, seated, phone."""
    s = A['sex']; P = [A['P']]; N = [A['N']]
    for clip, f in ((f'static/{s}_idle_breathe_02', 1), (f'xy/{s}_walk_neutral', 9), (f'static/{s}_sit_chair_breathe_01', 1), (f'static/{s}_cell_phone_textmessage', 300)):
        L = HS.load_clip(anim(src, clip), step=1, start=f, end=f)['L']; L[:, 0, :3, 3] *= [0, 1, 0]; p, n = HS.skin(A, HS.pose(A, L)[0]); P.append(p); N.append(n)
    return np.array(P), np.array(N)


def classify(A, I, chart):
    """Name what each chart shows; decides texel density, gloss and shading."""
    P, J, W = A['P'], A['J'], A['W']; B = HS.INDEX; dom = J[np.arange(len(J)), W.argmax(1)]; mats = np.array(A['materials'])[A['M']]; eyes = A['rest'][[B['eyeL'], B['eyeR']], :3, 3]
    c3 = P[I].mean(1); ar = np.linalg.norm(np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]), axis=1) / 2; kind = {}
    head = [c for c in np.unique(chart) if mats[I[chart == c][0, 0]] == 'head']; face = max(head, key=lambda c: ar[chart == c].sum())
    group = {}
    for i, n in enumerate(HS.NAMES): group[i] = 'hand' if n[0] == 'f' and n[1] in 'LR' or n.startswith('hand') else 'shoe' if n[:4] in ('foot', 'toeL', 'toeR') else 'eye' if n.startswith('eye') else 'cloth'
    for c in np.unique(chart):
        s = chart == c; m = mats[I[s][0, 0]]; d = dom[I[s]].ravel(); names = [group[x] for x in d]; top = max(set(names), key=names.count); near = np.linalg.norm(c3[s][:, None] - eyes[None], axis=2).min(1).mean()
        if m == 'glasses': k = 'glasses'
        elif m == 'opacity': k = 'lash' if near < .034 and ar[s].mean() < 6e-5 else 'hair'
        elif m == 'head': k = 'eye' if top == 'eye' else 'face' if c == face else 'head'
        else: k = 'hand' if top == 'hand' and ar[s].sum() / s.sum() < 1.2e-4 else 'shoe' if top == 'shoe' else 'cloth'
        kind[c] = k
    return kind


def build_atlas(A, I, vis, dump=None, log=print):
    """-> new UVs [v,2] (0..1, v up), colour RGBA, normal.xy+roughness, per-vertex skin weight, per-triangle kind"""
    P, UV, M = A['P'], A['UV'], A['M']; chart = HA.islands(A['src'], UV, M, I); kind = classify(A, I, chart); mats = A['materials']; B = HS.INDEX
    size = {i: HA.Image.open(A['textures'][(m, 'color')]).size for i, m in enumerate(mats)}; dim = np.array([size[m] for m in range(len(mats))], float)
    px = np.stack([UV[:, 0], 1 - UV[:, 1]], 1) * dim[M]; X = P[I]; a3 = np.linalg.norm(np.cross(X[:, 1] - X[:, 0], X[:, 2] - X[:, 0]), axis=1) / 2
    e = px[I]; a2 = np.abs((e[:, 1, 0] - e[:, 0, 0]) * (e[:, 2, 1] - e[:, 0, 1]) - (e[:, 2, 0] - e[:, 0, 0]) * (e[:, 1, 1] - e[:, 0, 1])) / 2
    eye = A['rest'][B['eyeL'], :3, 3]; charts, tris = [], []; ids = np.unique(chart); slot = {c: k for k, c in enumerate(ids)}
    for c in ids:
        s = chart == c; dens = (a2[s].sum() / a3[s].sum()) ** .5; k = kind[c]; want = DENSITY[k] * (.6 if (vis[s] * a3[s]).sum() / a3[s].sum() < .12 and k == 'cloth' else 1); focus = None
        if k == 'face':                                     # the front of the face gets the texels, the back of the head does not need them
            v = np.unique(I[s]); q = P[v]; f = v[(np.abs(q[:, 0]) < .058) & (q[:, 1] > eye[1] - .118) & (q[:, 1] < eye[1] + .042) & (A['N'][v, 2] > .3) & (q[:, 2] > eye[2] - .012)]; lo, hi = px[f].min(0), px[f].max(0); focus = (lo[0], hi[0], lo[1], hi[1], FACE_GAIN)
        charts.append(HA.Chart(px[I[s]].reshape(-1, 2), min(1., want / dens), focus)); tris.append(px[I[s]])
    g = HA.pack(charts, tris, COLOR_PX, log=log); XY = np.empty((len(I), 3, 2))
    for c in ids: XY[chart == c] = charts[slot[c]].place(px[I[chart == c]])

    n = COLOR_PX * SS; src = np.full((n, n, 2), np.nan, np.float32); tri = np.full((n, n), -1, np.int32); pos = np.zeros((n, n, 3), np.float32)
    def put(t, r, k, b): src[r, k] = b @ px[I[t]]; pos[r, k] = b @ P[I[t]]; tri[r, k] = t
    HA.raster(XY * SS, (n, n), put); hit = tri >= 0; T = tri[hit]; S = src[hit]; mt = M[I[:, 0]][T]
    e = XY * SS; b2 = np.abs((e[:, 1, 0] - e[:, 0, 0]) * (e[:, 2, 1] - e[:, 0, 1]) - (e[:, 2, 0] - e[:, 0, 0]) * (e[:, 1, 1] - e[:, 0, 1])) / 2; spacing = np.sqrt(a2 / np.maximum(b2, 1e-9))[T]
    col = np.zeros((len(T), 4), np.float32); nrm = np.zeros((len(T), 3), np.float32); spec = np.zeros(len(T), np.float32)
    for m, name in enumerate(mats):
        q = mt == m
        if not q.any(): continue
        a = np.asarray(HA.Image.open(A['textures'][(name, 'color')])).astype(np.float32) / 255; al = a[..., 3:] if a.shape[2] == 4 else np.ones_like(a[..., :1]); lin = HA.to_lin(a[..., :3]).astype(np.float32)
        col[q] = HA.sample(HA.mips(np.concatenate([lin * al, al], 2)), S[q, 0], S[q, 1], spacing[q])
        if (name, 'normal') in A['textures']: nrm[q] = HA.sample(HA.mips(np.asarray(HA.Image.open(A['textures'][(name, 'normal')]).convert('RGB')).astype(np.float32) / 127.5 - 1), S[q, 0], S[q, 1], spacing[q])
        else: nrm[q] = [0, 0, 1]
        if (name, 'specular') in A['textures']: spec[q] = HA.sample(HA.mips(np.asarray(HA.Image.open(A['textures'][(name, 'specular')]).convert('L')).astype(np.float32)[..., None] / 255), S[q, 0], S[q, 1], spacing[q])[:, 0]
    ct = np.array([slot[c] for c in chart])[T]
    for k, ch in enumerate(charts):
        q = ct == k; nrm[q, 0], nrm[q, 1] = ch.turn_normal(nrm[q, 0].copy(), nrm[q, 1].copy())

    def down(v, w):                                         # box filter over covered samples only
        c = v.shape[-1]; f = np.zeros((n, n, c), np.float32); f[hit] = v * w[:, None]; s = np.zeros((n, n), np.float32); s[hit] = w; r = COLOR_PX
        return f.reshape(r, SS, r, SS, c).sum((1, 3)), s.reshape(r, SS, r, SS).sum((1, 3))
    one = np.ones(len(T), np.float32); C, w = down(col, one); cover = w > 0; alpha = np.where(cover, C[..., 3] / np.maximum(w, 1e-6), 1); rgb = C[..., :3] / np.maximum(C[..., 3:], 1e-6)
    rgb = HA.fill(rgb, np.clip(C[..., 3] / SS ** 2, 0, 1) * (C[..., 3] > .02)); Nn, _ = down(nrm, one); Nn /= np.linalg.norm(Nn, axis=2, keepdims=True) + 1e-9; Sp, _ = down(spec[:, None], one); Sp = Sp[..., 0] / np.maximum(w, 1e-6)
    Pp, _ = down(pos[hit], one); Pp /= np.maximum(w, 1e-6)[..., None]; names = np.array([kind[c] for c in ids]); ck = np.full((COLOR_PX, COLOR_PX), -1); mid = tri[SS // 2::SS, SS // 2::SS]; ck[mid >= 0] = np.array([slot[c] for c in chart])[mid[mid >= 0]]
    label = np.where(ck >= 0, names[ck], '')
    return dict(uv=XY, chart=chart, kind=kind, rgb=rgb, alpha=alpha, normal=Nn, spec=Sp, pos=Pp, cover=cover, label=label, chartmap=np.where(ck >= 0, ids[ck], -1), density=g)


def lab(rgb):
    M = np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]]); x = np.clip(rgb, 0, None) @ M.T / np.array([.9505, 1, 1.089]); f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def skin_mask(A, R):
    """Texels that show skin: close to the cheek colour, smooth (hair is not), and in a place where skin can be."""
    from scipy.ndimage import gaussian_filter
    L = lab(gaussian_filter(R['rgb'], (1.5, 1.5, 0))); eye = A['rest'][HS.INDEX['eyeL'], :3, 3]; p, kind = R['pos'], R['label']; f = kind == 'face'
    ref = np.median(L[f & (np.abs(p[..., 0]) < .045) & (np.abs(p[..., 0]) > .015) & (p[..., 1] < eye[1] - .02) & (p[..., 1] > eye[1] - .06) & (p[..., 2] > eye[2])], 0)
    d = np.sqrt(((L[..., 0] - ref[0]) * .55) ** 2 + (L[..., 1] - ref[1]) ** 2 + (L[..., 2] - ref[2]) ** 2)
    fine = L[..., 0] - gaussian_filter(L[..., 0], 5); rough = np.sqrt(gaussian_filter(fine ** 2, 5)); front = (p[..., 2] > eye[2] - .035) & (p[..., 1] < eye[1] + .05) & (np.abs(p[..., 0]) < .07)
    m = np.clip((25 - d - np.where(front, 0, np.maximum(rough - 2.2, 0) * 9)) / 8, 0, 1) * f; m[front & f] = np.clip((38 - d[front & f]) / 8, 0, 1); m[kind == 'hand'] = 1      # brows, lips and stubble are still skin, and nobody wears gloves
    for c, k in R['kind'].items():                          # an open collar, a bare instep: whole charts that match closely
        if k in ('cloth', 'shoe'):
            q = R['chartmap'] == c
            if q.any() and (d[q] < 10).mean() > .35: m[q] = np.clip((14 - d[q]) / 5, 0, 1)
    return m


def roughness(A, R, skin):
    """Rocketbox ships Phong specular intensities; read them as gloss, separately for each kind of surface."""
    s, k = R['spec'], R['label']; look = LOOK.get(A['id'], {}); out = np.full(s.shape, .85)
    base = dict(cloth=(.86, 1.2), shoe=(look.get('shoe', .5), 1.5), hair=(.62, 0), lash=(.8, 0), glasses=(.3, .2), eye=(.16, 0), hand=(.58, .7), face=(.62, .6), head=(.62, .5))
    for n, (r, g) in base.items(): q = k == n; out[q] = r - g * s[q]
    body = skin > .5; out[body] = np.clip(.60 - .85 * s[body], .36, .62); hair = (k == 'face') & ~body; out[hair] = np.clip(.66 - .5 * s[hair], .5, .7)
    for c, r in look.get('gloss', {}).items():              # leather jackets, patent peaks: charts named by a point on the body
        q = np.isin(R['chartmap'], charts_at(R, c)); out[q] = r - 1.0 * (s[q] - np.median(s[q]))
    return np.clip(out, .1, .95)


def charts_at(R, point):
    """Chart ids whose texels come within 2.5 cm of a bind-pose point."""
    d = np.linalg.norm(R['pos'] - np.array(point), axis=2); return [c for c in np.unique(R['chartmap'][(d < .025) & R['cover']]) if c >= 0]


def surface_groups(P, N, I, card):
    """Vertices that are the same point of the same sheet: coincident, and for two-sided cards also facing the same way."""
    _, first, pos = np.unique(np.round(P * 5000).astype(np.int64), axis=0, return_index=True, return_inverse=True); pos = pos.reshape(-1); c = np.zeros(len(P), int); c[I[card].ravel()] = 1
    side = np.where(c, (np.einsum('ij,ij->i', N, N[first][pos]) > 0).astype(int), 0); return np.unique(np.stack([pos, c, side], 1), axis=0, return_inverse=True)[1].reshape(-1)


def build_character(src, cid, dump='', log=print):
    t0 = time.time(); A = smooth_outline(load(src, cid)); P, N = study_poses(src, A); I = A['I']; mats = np.array(A['materials'])[A['M']]; card = np.isin(mats[I[:, 0]], ('opacity', 'glasses'))
    key = np.sort(np.round(P[0][I] * 5000).astype(np.int64) @ np.array([1, 40000, 1600000000]), 1); face_n = np.cross(P[0][I[:, 1]] - P[0][I[:, 0]], P[0][I[:, 2]] - P[0][I[:, 0]]); side = (np.sum(face_n * [.61, .53, .59], 1) > 0)[:, None]
    once = np.zeros(len(I), bool); once[np.unique(np.concatenate([key, side], 1), axis=0, return_index=True)[1]] = True      # some hair cards are stacked twice
    I, card = I[once], card[once]; pre = HA.islands(A['src'], A['UV'], A['M'], I); kind = classify(A, I, pre); face = np.array([kind[c] == 'face' for c in pre]); lips = HM.mouth_loop(A, I, face); rim = P[0][lips].mean(0); shut = np.ones(len(I), bool)
    for c in np.unique(pre):                                # teeth, tongue and gums: nobody opens their mouth here
        if kind[c] == 'head' and np.linalg.norm(P[0][I[pre == c]].mean((0, 1)) - rim) < .045: shut[pre == c] = False
    I, card = I[shut], card[shut]; vis = HM.visible(P[[0, 1, 3]], I, ~card, n=48); keep = (vis > .021) | card; I, vis, card = I[keep], vis[keep], card[keep]
    R = build_atlas(A, I, vis, log=log); skin = skin_mask(A, R); rough = roughness(A, R, skin)
    if dump:
        os.makedirs(dump, exist_ok=True); s8 = lambda x: (np.clip(x, 0, 1) * 255 + .5).astype(np.uint8)
        HA.Image.fromarray(s8(HA.to_srgb(R['rgb']))).save(f'{dump}/{cid}_color.png'); HA.Image.fromarray(s8(np.dstack([skin, rough, R['alpha']]))).save(f'{dump}/{cid}_masks.png')

    # close the slit between the lips with a dark sliver
    copies, T = HM.plug(A, lips); nv = len(A['P']); corner = {int(v): R['uv'][t, j] for t in range(len(I)) for j, v in enumerate(I[t])}; dark = np.arange(nv, nv + len(copies)); A = dict(A, **{k: np.concatenate([A[k], A[k][copies]]) for k in ('P', 'N', 'UV', 'M', 'J', 'W', 'src')})
    P, N = np.concatenate([P, P[:, copies]], 1), np.concatenate([N, N[:, copies]], 1); fc = next(c for c, k in R['kind'].items() if k == 'face'); I = np.concatenate([I, T + nv]); card = np.concatenate([card, np.zeros(len(T), bool)])
    R['uv'] = np.concatenate([R['uv'], [[corner[int(copies[v])] for v in t] for t in T]]); R['chart'] = np.concatenate([R['chart'], np.full(len(T), fc)])

    kinds = np.array([R['kind'][c] for c in R['chart']]); w = np.array([IMPORTANCE[k] for k in kinds], float); group = surface_groups(P[0], N[0], I, card)
    S = HM.Simplifier(P[:4], N[0], I, group, w); lods = []
    for lod, n in enumerate(LOD_TRIS):
        if lod: S.drop(np.isin(kinds, ('lash',) if lod == 1 else ('lash', 'glasses')))
        lods.append(S.run(min(n, int(S.alive.sum()))))
    levels, used = HM.order([l[0] for l in lods], len(P[0])); used = np.asarray(used)

    dirs = HM.hemisphere(56); solid = I[~card]; ao = np.mean([HM.openness(P[p][used], N[p][used], HM._bvh(P[p], solid), dirs, .45) for p in (1, 2)], 0); ao[np.isin(used, dark)] = .22; rimmed = np.isin(used, lips); ao[rimmed] = np.maximum(ao[rimmed], .42)
    px = np.full((len(P[0]), 2), np.nan); own = np.empty(len(P[0]), object); own[:] = ''
    for t in range(len(I)): px[I[t]] = R['uv'][t]; own[I[t]] = kinds[t]
    px, own = px[used], own[used]; ix = np.clip(px, 0, COLOR_PX - 1).astype(int); from scipy.ndimage import uniform_filter
    cov = R['cover'].astype(float); sk = (uniform_filter(skin * cov, 5) / np.maximum(uniform_filter(cov, 5), 1e-6))[ix[:, 1], ix[:, 0]]
    sheen = np.where(own == 'cloth', LOOK.get(cid, {}).get('sheen', .5), 0) * (1 - sk); cls = np.select([own == 'eye', np.isin(own, ('hair', 'lash')), own == 'face', own == 'head', own == 'cloth'], [EYE, HAIR, HEAD, PLAIN if cid in ('captain', 'hood') else HEAD, CLOTH], PLAIN)      # a cap and a hood are not hair

    p16 = np.round(P[0][used] / STEP).astype(np.int16); nn = N[0][used]; o = nn / np.abs(nn).sum(1, keepdims=True); neg = o[:, 2] < 0; xy = o[:, :2].copy(); xy[neg] = (1 - np.abs(o[neg][:, 1::-1])) * np.where(o[neg][:, :2] >= 0, 1, -1)
    W = A['W'][used]; J = A['J'][used].copy(); q = np.floor(W * 255).astype(int); q[:, 0] += 255 - q.sum(1); J[q == 0] = np.repeat(J[:, :1], 4, 1)[q == 0]
    uv = np.stack([px[:, 0], COLOR_PX - px[:, 1]], 1) / COLOR_PX
    u8 = lambda x: np.round(np.clip(x, 0, 1) * 255).astype(np.uint8)
    has_alpha = bool((R['alpha'] < .98).any()); nrm = HA.fill(np.dstack([R['normal'][..., 0] * .5 + .5, R['normal'][..., 1] * .5 + .5, rough]), R['cover'].astype(float)); from scipy.ndimage import gaussian_filter
    lab_ = R['label']; soft = gaussian_filter(np.isin(lab_, ('cloth', 'shoe')).astype(np.float32), 1.2) * (1 - skin); soft = np.clip(soft * 2 - 1, 0, 1)[..., None]
    def encode(qc, qn, blur):
        c, m = R['rgb'], nrm
        if blur: c, m = (x * (1 - soft) + gaussian_filter(x, (blur, blur, 0)) * soft for x in (c, m))
        c = u8(HA.to_srgb(c)); return HA.webp(np.dstack([c, u8(R['alpha'])]) if has_alpha else c, qc, 60), HA.webp(u8(m), qn)
    arr = dict(p=p16, n=np.round(xy * 127).astype(np.int8), t=np.round(uv * 4096).astype(np.uint16), j=J.astype(np.uint8), w=q.astype(np.uint8), m=np.stack([u8(ao), u8(sk), u8(sheen), cls.astype(np.uint8)], 1))
    for k, L in enumerate(levels): arr[f'i{k}'] = L.astype(np.uint16)
    meta = dict(id=cid, sex=A['sex'], step=STEP, uv=4096, tris=[len(L) for L in levels], verts=[int(len(np.unique(L))) for L in levels], height=round(float(P[1][:, 1].max() - P[1][:, 1].min()), 3), sole=round(float(P[1][:, 1].min()), 5), alpha=has_alpha, lids=A['lids'], source=CAST[cid][0])
    path = os.path.join(OUT, cid + '.tpk'); os.makedirs(OUT, exist_ok=True); tpak.write(path, meta, arr); geo = os.path.getsize(path); k = 0
    while True:
        cw, nw = encode(*FIT[k])
        if geo + len(cw) + len(nw) + 200 <= BUDGET or k == len(FIT) - 1: break
        k += 2 if geo + len(cw) + len(nw) > BUDGET * 1.2 and k < len(FIT) - 2 else 1
    arr.update(color=np.frombuffer(cw, np.uint8)[None], normal=np.frombuffer(nw, np.uint8)[None]); tpak.write(path, meta, arr)                     # one-row arrays are stored unfiltered
    log(f"{cid:9s} tris {meta['tris']} verts {len(used)} | geometry {geo/1024:.0f} KB colour {len(cw)/1024:.0f} KB normal {len(nw)/1024:.0f} KB = {os.path.getsize(path)/1024:.0f} KB (step {k}) | {time.time()-t0:.0f}s"); return meta


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--src', required=True); ap.add_argument('--stage', default='chars,clips,accessories'); ap.add_argument('--only', default=''); ap.add_argument('--dump', default=''); a = ap.parse_args()
    if 'chars' in a.stage:
        for cid in CAST:
            if not a.only or cid in a.only.split(','): build_character(a.src, cid, a.dump, log=lambda s: print(s, flush=True))
    if 'clips' in a.stage or 'accessories' in a.stage:       # luggage is fitted to people in their average pose, so it needs the clips
        sk = dict(m=load(a.src, 'captain'), f=load(a.src, 'exec_f')); _, world, hold = HC.build(lambda n: anim(a.src, n), OUT, sk, extra_holds=HX.EXTRA_HOLDS)
        if 'accessories' in a.stage: HX.build(OUT, list(CAST), lambda c: load(a.src, c), sk, hold, world, a.dump)
