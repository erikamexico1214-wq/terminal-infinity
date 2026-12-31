"""Mocap for the whole cast -> clips.tpk: loops cut from Rocketbox's library, cleaned and stored as small rotations.

Every clip exists twice, because men and women have different skeletons (within a sex all avatars share one). Rotations are
parent-relative and drive any body of that sex exactly. The origin is the floor point between the feet, or for seated clips
the floor point straight below the hips, and the traveller faces +Z."""
import os, sys
import numpy as np
from scipy.signal import savgol_filter
import tpak
import humans_source as HS

B = HS.INDEX; NB = HS.NBODY
RQ, TQ = .0006, .0002                                       # rotation step in radians, translation step in metres
SEAT = .43                                                  # height of the seats in the terminal
# name: (kind, seconds of cross-fade at the loop point, {sex: (file, first source frame, last source frame)})
CLIPS = dict(
    walk=('walk', 0, dict(m=('xy/m_walk_neutral',), f=('xy/f_walk_neutral_01',))),
    walk_slow=('walk', 0, dict(m=('xy/m_walk_slow_01',), f=('xy/f_walk_slow_01',))),
    walk_stroll=('walk', 0, dict(m=('xy/m_walk_stroll_02',), f=('xy/f_walk_stroll_02',))),
    idle=('stand', .8, dict(m=('static/m_idle_breathe_02',), f=('static/f_idle_breathe_02',))),
    idle_shift=('stand', 1.2, dict(m=('static/m_idle_neutral_05', 1, 330), f=('static/f_idle_neutral_08', 450, 800))),
    idle_look=('stand', .8, dict(m=('static/m_idle_look_around_03',), f=('static/f_idle_neutral_06', 940, 1330))),
    idle_wait=('stand', 1.2, dict(m=('static/m_idle_waiting_01', 325, 600), f=('static/f_idle_waiting_01', 520, 730))),
    idle_folded=('stand', 1., dict(m=('static/m_idle_neutral_08', 665, 832), f=('static/f_idle_neutral_06', 690, 880))),
    stand_bag=('stand', 1.2, dict(m=('static/m_hold_bag_idle', 1, 270), f=('static/f_hold_bag_idle_01', 1, 300))),
    phone_text=('stand', 1.2, dict(m=('static/m_cell_phone_textmessage', 180, 450), f=('static/f_cell_phone_textmessage', 90, 400))),
    phone_ear=('stand', 1.2, dict(m=('static/m_cell_phone_listen_01', 80, 330), f=('xyz/f_cell_phone_talk_01', 835, 1060))),
    drink=('stand', 1., dict(m=('static/m_drink_drinking', 1, 345), f=('static/f_drink_drinking',))),
    read=('stand', 1.2, dict(m=('static/m_documents_check', 75, 385), f=('static/m_documents_check', 75, 385))),
    sit=('sit', 1., dict(m=('static/m_sit_chair_breathe_01',), f=('static/f_sit_chair_breathe_01', 1, 330))),
    sit_look=('sit', .6, dict(m=('static/m_sit_chair_idle_look_around',), f=('static/f_sit_chair_idle_look_around',))),
    sit_relaxed=('sit', 1.2, dict(m=('static/m_sit_chair_idle_relaxed_01', 175, 420), f=('static/f_sit_chair_idle_relaxed_01', 165, 440))),
    sit_lean=('sit', 1.2, dict(m=('static/m_sit_chair_idle_waiting_02', 105, 375), f=('static/f_sit_chair_idle_waiting_02', 110, 290))),
    crouch=('stand', 1., dict(m=('static/m_crouch_idle',), f=('static/f_crouch_idle', 1, 240))),
)

# Arm poses that go on top of any clip while something is being carried. Taken from mocap of people really holding that thing;
# stored for the left arm and mirrored at runtime. `keep` = how much of the clip's own arm movement survives.
HOLDS = dict(pull=(.12, dict(m=('static/m_trolley_idle', 'L', 40, 130), f=('static/f_trolley_idle', 'R', 40, 130))),
             carry=(.32, dict(m=('static/m_hold_bag_idle', 'L', 30, 130), f=('static/f_hold_bag_idle_01', 'R', 30, 130))),
             cup=(.10, dict(m=('static/m_drink_drinking', 'R', 1, 30), f=('static/f_drink_drinking', 'R', 1, 20))),
             text=(.08, dict(m=('static/m_cell_phone_textmessage', 'R', 200, 440), f=('static/f_cell_phone_textmessage', 'R', 100, 400))),
             ear=(.08, dict(m=('static/m_cell_phone_listen_01', 'R', 100, 330), f=('xyz/f_cell_phone_talk_01', 'R', 840, 1050))),
             paper_l=(.25, dict(m=('static/m_documents_check', 'L', 90, 370), f=('static/m_documents_check', 'L', 90, 370))),      # both arms of somebody reading, for those who sit
             paper_r=(.25, dict(m=('static/m_documents_check', 'R', 90, 370), f=('static/m_documents_check', 'R', 90, 370))))


# ------------------------------------------------------------------------------------------------ quaternions (x,y,z,w)
def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0); bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)
def qinv(q): return q * [-1, -1, -1, 1]
def qnorm(q): return q / np.linalg.norm(q, axis=-1, keepdims=True)
def near(q, ref): return q * np.where((q * ref).sum(-1, keepdims=True) < 0, -1, 1)
def qlerp(a, b, t): b = near(b, a); return qnorm(a + (b - a) * t)
def qlog(q):
    q = q * np.where(q[..., 3:] < 0, -1, 1); s = np.linalg.norm(q[..., :3], axis=-1, keepdims=True); a = 2 * np.arctan2(s, q[..., 3:]); return q[..., :3] * np.where(s > 1e-9, a / np.maximum(s, 1e-12), 2.)
def qexp(r): a = np.linalg.norm(r, axis=-1, keepdims=True); return np.concatenate([r * np.where(a > 1e-9, np.sin(a / 2) / np.maximum(a, 1e-12), .5), np.cos(a / 2)], -1)
def qmean(q):
    """Average of rotations over the first axis."""
    m = q[0]
    for _ in range(8): m = qnorm(qmul(m, qexp(qlog(qmul(qinv(m), q)).mean(0))))
    return m


# ------------------------------------------------------------------------------------------------ skeleton helpers
def offsets(rest): return HS.local(rest)[:, :3, 3]

def solve(L, off):
    """Parent-relative matrices with this sex's bone lengths -> world. Pelvis and first spine joint keep their own translation."""
    L = L.copy(); fix = [i for i in range(len(HS.BONES)) if i not in (B['pelvis'], B['spine'])]; L[..., :3, 3][..., fix, :] = off[fix]; return HS.world(L)

def two_bone(a, l1, l2, target, pole):
    """Joint positions of a two-bone chain: root a -> target, elbow or knee towards `pole` (a point). -> (joint, end)"""
    d = target - a; r = np.linalg.norm(d, axis=-1, keepdims=True); n = d / r; c = np.clip(r, abs(l1 - l2) + 1e-4, (l1 + l2) * .9995); x = (l1 * l1 - l2 * l2 + c * c) / (2 * c); h = np.sqrt(np.maximum(l1 * l1 - x * x, 0))
    p = pole - a; p = p - (p * n).sum(-1, keepdims=True) * n; p /= np.linalg.norm(p, axis=-1, keepdims=True) + 1e-12; return a + n * x + p * h, a + n * c

def swing(u, v):
    """Rotation matrices of the shortest turn from directions u to v."""
    u = u / np.linalg.norm(u, axis=-1, keepdims=True); v = v / np.linalg.norm(v, axis=-1, keepdims=True); w = np.cross(u, v); q = np.concatenate([w, 1 + (u * v).sum(-1, keepdims=True)], -1); return HS.mat(qnorm(q))

def retarget_limb(G, off, up, lo, end, target):
    """Move the end joint (ankle) of a limb to `target` [F,3] in world space, keeping its knee plane and the end's orientation."""
    a, k, e = G[:, B[up], :3, 3], G[:, B[lo], :3, 3], G[:, B[end], :3, 3]; l1, l2 = np.linalg.norm(off[B[lo]]), np.linalg.norm(off[B[end]])
    pole = k + (k - (a + e) / 2) * 4; j, t = two_bone(a, l1, l2, target, pole); R = swing(k - a, j - a); G[:, B[up], :3, :3] = R @ G[:, B[up], :3, :3]
    S = swing(np.einsum('fij,fj->fi', R, e - k), t - j); G[:, B[lo], :3, :3] = S @ R @ G[:, B[lo], :3, :3]; G[:, B[lo], :3, 3] = j; d = t - e; G[:, B[end], :3, 3] = t
    for i in range(len(HS.BONES)):                       # children of the end joint ride along
        p = HS.PARENT[i]
        while p >= 0 and p != B[end]: p = HS.PARENT[p]
        if p == B[end]: G[:, i, :3, 3] += d
    return G


# ------------------------------------------------------------------------------------------------ one clip
def cut(src, spec, kind, fade, off, avatar):
    file, *win = spec; raw = HS.load_clip(src(file), step=1, start=win[0] if win else None, end=win[1] if win else None)['L']; info = {}
    q = HS.quat(raw[..., :3, :3]); T = raw[..., :3, 3][:, [B['pelvis'], B['spine']]].copy(); q = np.array([near(x, y) for x, y in zip(np.moveaxis(q, 1, 0), np.moveaxis(q[:1], 1, 0))]).swapaxes(0, 1)
    if kind == 'walk':
        n = len(q) - 1; v = (T[n, 0] - T[0, 0]) / n; info['stride'] = float(np.hypot(v[0], v[2]) * n); T = T[:n].copy(); T[:, 0] -= v * np.arange(n)[:, None] * [1, 0, 1]; q = q[:n]; fps = 30
    else:
        q = qnorm(savgol_filter(q, 9, 2, axis=0)); T = savgol_filter(T, 9, 2, axis=0); q, T = q[::2], T[::2]; fps = 15; X = int(round(fade * fps)); n = len(q) - X     # the mocap jitters by a few tenths of a degree at 30 Hz
        w = np.arange(X) / X; w = (w * w * (3 - 2 * w))[:, None, None]; q[:X] = qlerp(q[n:n + X], q[:X], w); T[:X] = T[n:n + X] * (1 - w) + T[:X] * w; q, T = q[:n], T[:n]

    def assemble():
        L = np.zeros((len(q), len(HS.BONES), 4, 4)); L[..., 3, 3] = 1; L[..., :3, :3] = HS.mat(q); L[:, B['pelvis'], :3, 3] = T[:, 0]; L[:, B['spine'], :3, 3] = T[:, 1]
        r = HS.local(avatar['rest']); f = slice(NB, NB + HS.NFACE); L[:, f] = r[f]; return solve(L, off)
    G = assemble(); feet = G[..., :3, 3][:, [B['footL'], B['footR'], B['toeL'], B['toeR']]].mean(1)
    if kind == 'walk': shift = -G[:, B['pelvis'], :3, 3].mean(0)
    elif kind == 'sit': shift = -G[:, B['pelvis'], :3, 3].mean(0)
    else: shift = -feet.mean(0)
    G[..., 0, 3] += shift[0]; G[..., 2, 3] += shift[2]

    sole = np.isin(avatar['J'][:, 0], [B[b + s] for b in ('foot', 'toe') for s in 'LR']); shoe = {k: avatar[k][sole] for k in 'PNJW'} | dict(rest=avatar['rest'])
    lowest = lambda f: HS.skin(shoe, G[f])[0][:, 1].min()
    if kind == 'walk':                                       # one shoe is always on the ground: ride exactly that high
        h = np.array([lowest(f) for f in range(len(G))]); k = np.array([1, 4, 6, 4, 1]) / 16.
        for _ in range(3): h = np.convolve(np.r_[h[-2:], h, h[:2]], k, 'valid')
        G[..., 1, 3] -= h[:, None]
    elif kind == 'stand': G[..., 1, 3] -= np.median([lowest(f) for f in range(0, len(G), 8)])

    if kind == 'sit':                                        # sink until thighs and buttocks press 1.5 cm into the pad, feet stay where they are
        low = []
        for f in range(0, len(G), max(1, len(G) // 6)):
            P, _ = HS.skin(avatar, G[f]); s = (P[:, 2] < .20) & (P[:, 2] > -.12) & (P[:, 1] > .3) & (P[:, 1] < .75) & np.isin(avatar['J'][:, 0], [B['pelvis'], B['thighL'], B['thighR']]); low.append(np.percentile(P[s, 1], 2))
        drop = np.median(low) - SEAT + .015; info['drop'] = round(float(drop), 4); ank = {s: G[:, B['foot' + s], :3, 3].copy() for s in 'LR'}; G[..., 1, 3] -= drop
        for s in 'LR':
            for i in (B['foot' + s], B['toe' + s]): G[:, i, 1, 3] += drop
            H = G.copy(); H[:, B['foot' + s], :3, 3] = ank[s] - [0, drop, 0]; G[:, B['foot' + s], 1, 3] -= drop; G[:, B['toe' + s], 1, 3] -= drop; G = retarget_limb(G, off, 'thigh' + s, 'calf' + s, 'foot' + s, ank[s])
    if kind == 'stand':                                      # people shift their weight; their soles do not skate
        for s in 'LR':
            foot = [B['foot' + s], B['toe' + s]]; hold = G[:, foot].copy(); mid = np.median(hold[..., :3, 3], 0)
            if np.ptp(hold[..., :3, 3], 0).max() < .011: continue      # already planted; bending a straight leg again would only make the knee pop
            r = HS.mat(np.stack([qmean(near(x, x[:1])) for x in np.moveaxis(HS.quat(hold[..., :3, :3]), 1, 0)]))
            G = retarget_limb(G, off, 'thigh' + s, 'calf' + s, 'foot' + s, np.repeat(mid[:1], len(G), 0)); G[:, foot[0], :3, :3] = r[0]; G[:, foot[1], :3, :3] = r[1]; G[:, foot[1], :3, 3] = G[:, foot[0], :3, 3] + r[0] @ off[foot[1]]
    L = HS.local(G); q = HS.quat(L[..., :3, :3]); T = L[..., :3, 3][:, [B['pelvis'], B['spine']]]
    q = np.array([near(x, y) for x, y in zip(np.moveaxis(q, 1, 0), np.moveaxis(q[:1], 1, 0))]).swapaxes(0, 1)
    info.update(fps=fps, frames=len(q)); return q, T, G, info


def plants(G, off, info):
    """When each foot lands: the ankle, seen from the moving body, stops travelling forward. -> phases in 0..1"""
    n = len(G); v = info['stride'] / n; z = np.arange(n) * v; out = {}
    for s in 'LR':
        p = G[:, B['toe' + s], :3, 3]; w = p[:, 2] + z; sp = np.diff(np.r_[w, w[0] + info['stride']]); still = np.convolve(np.r_[sp, sp, sp], np.ones(3) / 3, 'same')[n:2 * n] < .012 * 30 / info['fps']
        on = [i for i in range(n) if still[i] and not still[i - 1]]; best = max(on, key=lambda i: sum(still[(i + k) % n] for k in range(n // 2))) if on else 0; out[s] = round(((best - 1) % n) / n, 4)
    return out


ARM = ['clav', 'arm', 'fore', 'hand'] + [f'f{{}}{f}{j}' for f in range(5) for j in range(3)]
def arm_bones(side): return [B[n.format(side)] if '{' in n else B[n + side] for n in ARM]
def mirror(q): return q * [-1, -1, 1, 1]                      # biped limbs mirror by flipping their local z axis


def ground(src, A):
    """Height of the lowest shoe vertex in the reference stance. The clips put the reference avatar's soles at y = 0; everybody
    else is shifted by the difference, because soles differ in thickness."""
    L = HS.load_clip(src(f"static/{A['sex']}_idle_breathe_02"), step=1, start=1, end=1)['L']; P, _ = HS.skin(A, HS.pose(A, L)[0]); return P[:, 1].min()


def holds(src, skeletons):
    """-> {name: {sex: [19,4] parent-relative quaternions of the left clavicle, arm, forearm, hand and fingers}}"""
    out = {}
    for name, (_, per) in HOLDS.items():
        out[name] = {}
        for s, (file, side, a, b) in per.items():
            L = HS.load_clip(src(file), step=6, start=a, end=b)['L']; q = HS.quat(L[..., :3, :3])[:, arm_bones(side)]; q = np.array([qmean(near(q[:, k], q[:1, k])) for k in range(len(ARM))]); out[name][s] = mirror(q) if side == 'R' else q
    return out


def build(src, out, skeletons, extra_holds=None, log=print):
    sole = {s: round(float(ground(src, A)), 5) for s, A in skeletons.items()}; meta = dict(sole=sole, bones=HS.NAMES, parent=HS.PARENT.tolist(), nbody=NB, rq=RQ, tq=TQ, seat=SEAT, clips={}); arr = {}; world = {}
    for s, A in skeletons.items():
        r = HS.local(A['rest']); arr['rest_' + s] = np.concatenate([HS.quat(r[:, :3, :3]), r[:, :3, 3]], 1).astype(np.float32)
    for name, (kind, fade, per) in CLIPS.items():
        meta['clips'][name] = dict(kind=kind)
        for s, spec in per.items():
            A = skeletons[s]; off = offsets(A['rest']); q, T, G, info = cut(src, spec, kind, fade, off, A); body = q[:, :NB]; m = np.array([qmean(body[:, b]) for b in range(NB)])
            r = np.round(qlog(qmul(qinv(m)[None], body)) / RQ).astype(np.int32); t0 = T.mean(0); t = np.round((T - t0) / TQ).astype(np.int32); assert np.abs(r).max() < 32767 and np.abs(t).max() < 32767, name
            F = qlog(qmul(qinv(HS.quat(HS.local(A['rest'])[NB + HS.NFACE:, :3, :3])), qmean(q[:, NB + HS.NFACE:]))); fps, n = info['fps'], info['frames']
            if kind == 'walk': info['plant'] = plants(G, off, info); info['stride'] = round(info['stride'], 4)
            arr[f'{name}_{s}'] = np.concatenate([r.reshape(n, -1), t.reshape(n, -1)], 1).astype(np.int16); arr[f'{name}_{s}_0'] = np.concatenate([m.ravel(), t0.ravel()]).astype(np.float32)[None]; arr[f'{name}_{s}_f'] = np.round(F / .005).astype(np.int16).reshape(1, -1)
            meta['clips'][name][s] = dict(info, dur=round(n / fps, 4)); world[name, s] = G
    hold = holds(src, skeletons); keep = {k: v[0] for k, v in HOLDS.items()}
    for name, (k, fn) in (extra_holds or {}).items(): keep[name] = k; hold[name] = {s: fn(s, skeletons[s], hold, world) for s in skeletons}
    meta['holds'] = {k: dict(keep=keep[k]) for k in hold}
    for k, per in hold.items():
        for s, q in per.items(): arr[f'hold_{k}_{s}'] = np.round(near(q, np.array([0, 0, 0, 1.])) * 32767).astype(np.int16).reshape(1, -1)
    path = os.path.join(out, 'clips.tpk'); tpak.write(path, meta, arr); log(f'clips.tpk {os.path.getsize(path)/1024:.0f} KB'); return meta, world, hold
