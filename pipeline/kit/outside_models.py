"""What stands on the apron: an airliner, its boarding bridge, the vehicles around it, the light masts, and a pier seen from outside.

Everything here is looked at from a dark hall through wet, tinted glass, mostly from 6 m above the ground and 6 to 90 m away.
So the triangles go into silhouettes, into edges that catch a floodlight, and into openings that glow. Small print does not exist.

Conventions on top of docs/SPEC.md
 - z = 0 is the APRON. The terminal's finished floor is 4.5 m higher (FLOOR).
 - Things attached to a pier have their origin on the window line, y = 0, and reach out towards -Y (the apron).
 - src/world/outside.js gives a few materials a meaning of their own, so they are used for nothing else in this file:
     em_shelf   cabin windows: u = metres along the cabin with a window every PITCH, v = metres above the window's middle
     em_troffer lit rooms behind the pier's glazing: u,v = metres, v = 0 on the terminal floor
     alu_dark   (pier only) mullions, which disappear together with the glazing where the real hall is drawn instead
     em_yellow  stand-number boxes: u = 0..1 across the two digits, v = 0..1 up
 - `*_far` models are what the engine draws beyond some 40 m and in the wet ground. They keep silhouette, lights and colours.

After changing `ART` or a painter repaint the sheet with   cd pipeline && blpy -m kit.outside_models   and rebuild the atlas."""
import math, os
import numpy as np
from mathutils import Vector
from . import core as K
from .registry import prop
from .decals import duv

FLOOR = 4.5                                                # terminal floor above the apron
SILL = 3.43                                                # cabin floor of the airliner above the apron
PITCH = .533                                               # cabin windows
ART = dict(fan=(2,2,162,162), digits=(168,2,508,74), hazard=(168,80,296,96), shutter=(168,102,296,230), louvre=(302,80,366,144),
           uld=(302,150,398,230), plate=(372,80,436,112), keep=(372,116,436,144), noentry=(442,80,506,144), grille=(404,150,506,230))
def art(name, inset=.5): x0,y0,x1,y1 = ART[name]; return duv('outside',x0+inset,y0+inset,x1-inset,y1-inset)

# ====================================================================================================================
# Lofting and projecting
# ====================================================================================================================
def loft(rings, mat, closed=True, caps=(False,False), sharp=35, name='loft', u0=0.):
    """Skin over rings of equally many points, facing away from the rings' middles. UV in metres: along the rings, across them."""
    n = len(rings[0]); m = n if closed else n-1; V = [tuple(p) for r in rings for p in r]; F = []; U = []
    R = [[Vector(p) for p in r] for r in rings]; L = [0.]
    for a, b in zip(R, R[1:]): L.append(L[-1]+sum((q-p).length for p, q in zip(a,b))/n)
    big = max(R, key=lambda r: sum((q-p).length for p, q in zip(r, r[1:]))); C = [0.]
    for i in range(m): C.append(C[-1]+(big[(i+1)%n]-big[i]).length)
    mid = [sum(r, Vector())/n for r in R]; vote = 0.
    for j in range(len(R)-1):
        for i in range(m):
            k = (i+1)%n; q = [j*n+i,j*n+k,(j+1)*n+k,(j+1)*n+i]; F.append(q); U.append([(u0+C[i],L[j]),(u0+C[i+1],L[j]),(u0+C[i+1],L[j+1]),(u0+C[i],L[j+1])])
            a, b, c, d = R[j][i], R[j][k], R[j+1][k], R[j+1][i]; vote += (c-a).cross(d-b).dot((a+b+c+d)/4-(mid[j]+mid[j+1])/2)
    if vote < 0: F = [f[::-1] for f in F]; U = [u[::-1] for u in U]
    for on, j in zip(caps, (0,len(R)-1)):
        if not on: continue
        f = [j*n+i for i in range(n)]; nrm = sum(((R[j][i]-mid[j]).cross(R[j][(i+1)%n]-mid[j]) for i in range(n)), Vector()); out = mid[j]-mid[1 if j == 0 else j-1]
        if nrm.dot(out) < 0: f = f[::-1]
        F.append(f); U.append([(V[i][0]+V[i][1],V[i][2]) for i in f])
    o = K.from_data(V,F,mat,U,name,sharp=sharp); K.weld(o,1e-4); return K.shade(o,sharp)

def ribbon(points, normals, width, mat, taper=None, uv=None, name='line'):
    """Flat band along points on a surface; normals are the surface normals there. taper: width factor per point."""
    P = [Vector(p) for p in points]; N = [Vector(n).normalized() for n in normals]; V = []; F = []; U = []; s = 0.
    for i, p in enumerate(P):
        t = (P[min(i+1,len(P)-1)]-P[max(i-1,0)]).normalized(); b = N[i].cross(t).normalized()*width/2*(taper[i] if taper else 1)
        if i: s += (p-P[i-1]).length
        V += [p-b,p+b]
        if i: F.append([2*i-2,2*i,2*i+1,2*i-1]); U.append([(s0,0),(s,0),(s,width),(s0,width)])
        s0 = s
    o = K.from_data(V,F,mat,uv or U,name,smooth=False)
    if sum((o.data.polygons[i].normal.dot(N[i]) for i in range(len(F)))) < 0: o.data.flip_normals()
    return o

def patch(corners, fn, mat, nu=3, nv=3, name='patch'):
    """Quad given by four corners in some parameter plane, subdivided and pushed through fn(a,b) -> point. Counter-clockwise seen from outside."""
    V = []; F = []; U = []
    for j in range(nv+1):
        for i in range(nu+1):
            s, t = i/nu, j/nv; a = [(1-s)*(1-t)*corners[0][k]+s*(1-t)*corners[1][k]+s*t*corners[2][k]+(1-s)*t*corners[3][k] for k in (0,1)]; V.append(fn(*a))
    for j in range(nv):
        for i in range(nu): q = [j*(nu+1)+i,j*(nu+1)+i+1,(j+1)*(nu+1)+i+1,(j+1)*(nu+1)+i]; F.append(q); U.append([(V[k][1],V[k][2]) for k in q])
    return K.from_data(V,F,mat,U,name,sharp=60)

def pchip(xs, ys):
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(np.array(xs,float), np.array(ys,float))

# ====================================================================================================================
# The airliner. Stations are metres behind the tip of the nose, 0..34; the nose points to -Y.
# ====================================================================================================================
LEN = 34.
_S   = [0,   .05, .20, .50, .95, 1.42,1.95,2.45,3.10,4.10,5.30,6.30, 21.,  23.,  25.,  27.,  29.,  31.,  32.4, 33.4, 34.]
_TOP = [3.20,3.40,3.60,3.83,4.09,4.31,4.76,5.16,5.49,5.73,5.85,5.87, 5.87, 5.87, 5.87, 5.86, 5.83, 5.74, 5.62, 5.50, 5.40]
_BOT = [3.20,3.01,2.82,2.61,2.40,2.23,2.09,1.98,1.87,1.77,1.735,1.73,1.73, 1.79, 2.06, 2.60, 3.30, 4.04, 4.55, 4.88, 5.06]
_WID = [0,   .20, .40, .65, .92, 1.14,1.34,1.50,1.67,1.84,1.95,1.975,1.975,1.965,1.89, 1.70, 1.38, .96,  .63,  .37,  .19]
_top, _bot, _wid = pchip(_S,_TOP), pchip(_S,_BOT), pchip(_S,_WID)
def hull(s, a, off=0.):
    """Point on the fuselage at station s, a degrees from the crown towards +x, pushed out by off metres."""
    t, b, w = float(_top(s)), float(_bot(s)), float(_wid(s)); r = math.radians(a); c = (t+b)/2; h = (t-b)/2; p = Vector((w*math.sin(r), s-LEN/2, c+h*math.cos(r)))
    return p if off == 0 else p+hull_n(s,a)*off
def hull_n(s, a):
    e = .02; s0, s1 = max(0.,s-e), min(LEN,s+e); d = hull(s1,a)-hull(s0,a); g = hull(s,a+.5)-hull(s,a-.5); n = g.cross(d); n = -n if n.length > 0 else Vector((0,-1,0)); n.normalize()
    r = math.radians(a); return n if n.dot(Vector((math.sin(r),0,math.cos(r)))) > -.2 else -n
def at_z(s, z, side):
    """Angle at which the side of the hull reaches height z."""
    t, b = float(_top(s)), float(_bot(s)); return side*math.degrees(math.acos(max(-1,min(1,(z-(t+b)/2)/((t-b)/2)))))
def on_side(side, off): return lambda s, z: hull(s,at_z(s,z,side),off)
def side_n(side): return lambda s, z: hull_n(s,at_z(s,z,side))

def dense(pts, step=.28):
    """Closed outline with its long edges cut up, so that it can follow a curved skin."""
    out = []
    for a, b in zip(pts, pts[1:]+pts[:1]): n = max(1,math.ceil(math.hypot(b[0]-a[0],b[1]-a[1])/step)); out += [(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n) for i in range(n)]
    return out
def outline(side, s, z, w, h, r, t, mat='paint_dark', off=.006, seg=2):
    """Rounded frame lying on the fuselage: the gap around a door."""
    A = dense(K.rrect(w,h,r,seg)); B = [(x*(1-2*t/w),y*(1-2*t/h)) for x, y in A]; f = on_side(side,off); n = len(A); V = [f(s+x,z+y) for x, y in A]+[f(s+x,z+y) for x, y in B]
    F = [[i,(i+1)%n,n+(i+1)%n,n+i] for i in range(n)]; o = K.from_data(V,F if side > 0 else [q[::-1] for q in F],mat,None,'gap',smooth=False); return o

def pane(side, s, z, w, h, r, mat, off=.008, seg=2, k=0, rim=0.):
    """Rounded pane on the fuselage; its uv puts window number k at u = k*PITCH."""
    A = K.rrect(w,h,r,seg); f = on_side(side,off); V = [f(s+x,z+y) for x, y in A]; i = list(range(len(A))); uv = [(k*PITCH+x*side,y) for x, y in A]
    if side < 0: i = i[::-1]
    o = K.from_data(V,[i],mat,[[uv[j] for j in i]],'pane',smooth=False)
    if not rim: return [o]
    return [o,outline(side,s,z,w+2*rim,h+2*rim,r+rim,rim,'plastic_silver',off-.003,seg)]

def airfoil(n, t, camber=.018):
    """Unit-chord section as a loop from the trailing edge over the top to the nose and back underneath: 2n points."""
    X = [.5+.5*math.cos(math.pi*i/n) for i in range(n+1)]; yt = lambda x: 5*t*(.2969*math.sqrt(x)-.1260*x-.3516*x*x+.2843*x**3-.1036*x**4); yc = lambda x: camber*4*x*(1-x)
    return [(x,yc(x)+yt(x)) for x in X]+[(x,yc(x)-yt(x)) for x in X[-2:0:-1]]

class Wing:
    """Lifting surface through stations (offset along the span, lateral x, height z, leading edge s, chord, thickness, roll in degrees)."""
    def __init__(self, stations, n=10, camber=.018): self.st = stations; self.n = n; self.camber = camber
    def ring(self, x, z, s, c, t, roll):
        r = math.radians(roll); return [Vector((x-y*c*math.sin(r), s+q*c-LEN/2, z+y*c*math.cos(r))) for q, y in airfoil(self.n,t,self.camber)]
    def mesh(self, mat, tip=True, lead='alu'):
        o = loft([self.ring(*s) for s in self.st], mat, caps=(False,tip), sharp=40, name='wing')
        if lead:                                                                    # bare metal on the leading edge
            n = 2*self.n; k = self.n; L = [j*n+i for j in range(len(self.st)-1) for i in (k-2,k-1,k,k+1)]; K.set_mat(o,lead,[i for i in L if i < len(o.data.polygons)])
        return o
    def at(self, u, q, up=True):
        """Point and normal at span parameter u (0..stations-1) and chord fraction q."""
        i = min(int(u),len(self.st)-2); f = u-i; x, z, s, c, t, roll = [a+(b-a)*f for a, b in zip(self.st[i],self.st[i+1])]
        y = 5*t*(.2969*math.sqrt(q)-.1260*q-.3516*q*q+.2843*q**3-.1015*q**4); y = self.camber*4*q*(1-q)+(y if up else -y); r = math.radians(roll)
        return Vector((x-y*c*math.sin(r), s+q*c-LEN/2, z+y*c*math.cos(r)))
    def line(self, pts, width=.03, mat='paint_dark', up=True, off=.006):
        """Panel gap through (u,q) points on the upper or lower skin."""
        P = []; N = []
        for u, q in pts:
            p = self.at(u,q,up); a = self.at(u,min(1,q+.02),up)-self.at(u,max(0,q-.02),up); b = self.at(min(u+.02,len(self.st)-1.001),q,up)-self.at(max(u-.02,0),q,up); n = a.cross(b).normalized(); n = n if (n.z > 0) == up or abs(n.z) < 1e-3 else -n; P.append(p+n*off); N.append(n)
        return ribbon(P,N,width,mat)

def wing_stations(side, tip=True):
    st = [(side*1.55,2.52,11.95,6.45,.150,0), (side*6.4,2.98,14.42,3.92,.125,side*-5.1), (side*16.0,3.84,19.42,1.72,.110,side*-5.1)]
    if tip:                                                                         # the winglet: the section rolls upright along a short arc
        for k, (dx, dz, ds, c, roll) in enumerate(((.42,.09,.22,1.55,22),(.70,.30,.46,1.38,48),(.86,.62,.74,1.20,68),(1.10,1.72,1.52,.80,79),(1.20,2.12,1.92,.46,80))): st.append((side*(16.0+dx),3.84+dz,19.42+ds,c,.095,side*-roll))
    return st

def nacelle(side, seg=28, fine=True):
    """Turbofan at the origin with its axis along +Y (aft); inlet at y = 0. Returns parts."""
    turn = lambda prof, mat, n=seg, sharp=35: K.lathe(prof,mat,n,rot=(-90,0,0),sharp=sharp)       # profile (radius, distance aft), outside surface
    lip = [(.84,.30),(.865,.12),(.905,.03),(.95,.0),(1.0,.03),(1.045,.12)] if fine else [(.84,.30),(.92,.0),(1.045,.12)]
    cowl = [(1.045,.12),(1.12,.45),(1.175,.95),(1.19,1.6),(1.165,2.4),(1.09,3.15),(.985,3.75),(.94,3.95)] if fine else [(1.045,.12),(1.18,1.0),(1.17,2.2),(.94,3.95)]
    P = [turn(lip[::-1][::-1],'alu'), turn(cowl,'paint_white')]
    P += [turn([(.80,.85),(.84,.30)],'plastic_grey')]                                    # inlet duct, seen from its inside
    P[-1].data.flip_normals(); P[0].data.update()
    f = K.from_data([(.80*math.cos(2*math.pi*i/seg),.85,.80*math.sin(2*math.pi*i/seg)) for i in range(seg)],[list(range(seg))],'decal',None,'fan',smooth=False); a = art('fan')
    l = f.data.uv_layers.active
    for li, lp in enumerate(f.data.loops): c = f.data.vertices[lp.vertex_index].co; l.data[li].uv = (a[0]+(a[2]-a[0])*(.5+c.x/1.62),a[1]+(a[3]-a[1])*(.5+c.z/1.62))
    if f.data.polygons[0].normal.y > 0: f.data.flip_normals()
    P.append(f)
    sp = turn([(.0,.42),(.10,.47),(.19,.60),(.26,.85)],'plastic_grey',max(10,seg//2),60); P.append(sp)
    P += [turn([(.94,3.95),(.90,3.95),(.86,3.55),(.80,3.2)][:3 if not fine else 4],'plastic_black')]
    P += [turn([(.70,3.2),(.66,3.9),(.52,4.6),(.40,5.05),(.37,5.05),(.36,4.8)] if fine else [(.70,3.2),(.40,5.05),(.36,4.9)],'steel_dark',max(12,seg*2//3))]
    P += [turn([(.30,4.75),(.24,5.1),(.02,5.75),(0,5.76)] if fine else [(.30,4.8),(0,5.75)],'steel_dark',max(8,seg//2))]
    if fine:
        for q, w in ((1.62,.016),(2.55,.022)): r = 1.192 if q < 2 else 1.158; P.append(turn([(r,q),(r,q+w)],'paint_dark'))       # cowl joints
        for a_ in (52,128):                                                            # strakes
            P.append(fin_plate([(.75,1.13),(1.75,1.15),(1.62,1.42),(1.35,1.43)],.018,(0,0,0),(0,90-a_,0)))
    o = K.join(P); return K.xform(o,(side*5.75,10.55-LEN/2,1.80),(1.2,0,side*-1.0))

def wheel(r, w, loc, seg=18, hub='plastic_silver'):
    """Aircraft wheel with its axle along x."""
    p = [(r*.52,-w/2),(r*.86,-w/2),(r*.97,-w*.36),(r,-w*.16),(r,w*.16),(r*.97,w*.36),(r*.86,w/2),(r*.52,w/2)]; t = K.lathe(p,'rubber_black',seg,rot=(0,90,0))
    h = [K.lathe([(r*.52,s*w*.5),(r*.44,s*w*.34),(r*.16,s*w*.30),(r*.13,s*w*.46),(0,s*w*.46)][::s],hub,max(8,seg//2),rot=(0,90,0)) for s in (-1,1)]
    for q in h:
        if sum(f.normal.x*f.center.x for f in q.data.polygons) < 0: q.data.flip_normals()
    return K.xform(K.join([t]+h),loc)

def gear(fine=True):
    P = []; seg = 18 if fine else 8; Y = lambda s: s-LEN/2
    for x in (-.25,.25): P.append(wheel(.385,.225,(x,Y(5.07),.385),seg if fine else 8))
    P += [K.cyl(.075,1.75,(0,Y(5.07),.30),'steel',10 if fine else 5,caps=False), K.cyl(.045,.50,(-.25,Y(5.07),.385),'steel_dark',6,rot=(0,90,0),caps=False)]
    if fine:
        P += [K.tube([(0,Y(5.02),1.15),(0,Y(4.0),2.0)],.045,'steel',6,caps=False), K.box((.30,.10,.12),(0,Y(4.93),1.28),'plastic_grey'), K.cyl(.075,.03,(0,Y(4.90),1.28),'em_white',10,rot=(90,0,0)), K.box((.10,.04,.9),(0,Y(5.18),1.05),'paint_white',.01)]
        P += [K.box((.025,1.7,.52),(s*.33,Y(4.6),1.66),'paint_white',.008,rot=(0,s*-8,0)) for s in (-1,1)]
    for s in (-1,1):
        x = s*3.80; y = Y(17.65); P += [wheel(.585,.42,(x+d,y,.585),seg) for d in (-.465,.465)]; P.append(K.cyl(.13,2.2,(x,y,.5),'steel',10 if fine else 5,caps=False))
        if fine:
            P += [K.cyl(.085,.9,(x-.45,y,.585),'steel_dark',8,rot=(0,90,0),caps=False), K.tube([(x,y,1.35),(s*2.3,y+.1,2.25)],.06,'steel',6,caps=False), K.tube([(x,y+.18,.75),(x,y+.36,1.15),(x,y+.16,1.55)],.035,'steel_dark',5,caps=False)]
            P.append(K.box((.05,1.05,1.35),(x+s*.36,y,1.62),'paint_white',.01,rot=(0,s*7,0)))
            for d in (-1,1): P.append(K.box((.42,.20,.17),(x+s*.465,y+d*.60,.085),'paint_yellow',.02))              # chocks: it is not going anywhere
    return P

def ring_mark(off=.0, n=54):
    """The airline's mark, in the plane of the fin, as (points, widths): one line that climbs the tail, goes once round a ring and is about to
    close a second one. An infinity somebody did not finish. Units are metres, origin at the crossing."""
    a = 1.22; pts = []; w = []
    for i in range(n+1):
        t = -math.pi/2-.10+(i/n)*(2*math.pi-1.08); d = 1+math.sin(t)**2; pts.append((a*math.cos(t)/d*1.02, a*math.sin(t)*math.cos(t)/d*1.32)); w.append(min(1,(n-i)/n*9+.25))
    return pts, w

def fin_plate(side_view, t, loc, rot=(0,0,0), mat='paint_white'):
    """Small blade: outline in (aft, up), thickness t across."""
    return K.xform(K.xform(K.extrude([(y,z) for y, z in side_view],t,mat,loc=(0,0,-t/2)),rot=(90,0,90)),loc,rot)

def lettering(text, height, side, s0, z0, mat='paint_dark', off=.010, font='Inter-SemiBold.otf', slices=4):
    """Solid letters laid onto the fuselage. s0 = station of the edge nearest to the nose, z0 = baseline."""
    import bpy, bmesh
    c = bpy.data.curves.new('t','FONT'); c.body = text; c.resolution_u = 2; c.space_character = 1.06; p = '/usr/share/fonts/opentype/inter/'+font
    if os.path.exists(p): c.font = bpy.data.fonts.load(p,check_existing=True)
    ob = bpy.data.objects.new('t',c); bpy.context.scene.collection.objects.link(ob); me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob); bpy.data.curves.remove(c)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-4); H = max(v.co.y for v in bm.verts); k = height/H; W = max(v.co.x for v in bm.verts)*k
    for i in range(1,slices): bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,H*i/slices,0),plane_no=(0,1,0))
    bm.verts.ensure_lookup_table(); f = on_side(side,off); V = [f(s0+(v.co.x*k if side > 0 else W-v.co.x*k), z0+v.co.y*k) for v in bm.verts]; F = [[v.index for v in q.verts] for q in bm.faces]; bm.free(); bpy.data.meshes.remove(me)
    o = K.from_data(V,F,mat,None,'letters',smooth=False); q = o.data.polygons
    if sum(p.normal.x*p.area for p in q)*side < 0: o.data.flip_normals()
    return o

FIN = dict(root=(25.9,7.0,5.45), tip=(31.75,2.15,11.76))                             # leading edge station, chord, height
def fin_at(s, z, x): return Vector((x,s-LEN/2,z))

def airliner_parts(fine=True):
    P = []; Y = lambda s: s-LEN/2
    # --- fuselage
    seg = 36 if fine else 14; S = [0,.05,.14,.28,.50,.75,1.05,1.42,1.70,1.95,2.20,2.45,2.80,3.3,4.0,4.8,5.6,6.4,9,12,15,18,21,22,23,24,25,26,27,28,29,30,31,31.8,32.5,33.2,33.7,34.] if fine else [0,.10,.40,1.0,1.95,2.6,4.0,6.2,21,24,27,29.5,32,34.]
    P.append(loft([[hull(s,a*360/seg) for a in range(seg)] for s in S],'paint_white',caps=(False,True),sharp=50,name='hull'))
    P.append(K.from_data([hull(34.,a*30,.0)*.999+Vector((0,.012,0)) for a in range(12)],[list(range(12))[::-1]],'void_black',None,'apu',smooth=False))
    # belly fairing
    ring = lambda s, w, b, t: [Vector((w*math.copysign(abs(math.sin(math.radians(a)))**.72,math.sin(math.radians(a))), Y(s), t+(b-t)*abs(math.cos(math.radians(a)))**.8 if abs(a) < 90 else t)) for a in ([-90,-72,-50,-25,0,25,50,72,90] if fine else [-90,-45,0,45,90])]
    P.append(loft([ring(*q) for q in ((10.3,1.15,1.98,2.45),(11.2,1.90,1.60,2.75),(12.6,2.12,1.45,2.95),(15.5,2.16,1.42,3.0),(18.4,2.12,1.45,2.95),(20.4,1.92,1.60,2.70),(21.9,1.15,2.02,2.40))],'paint_white',closed=False,sharp=50,name='belly'))
    # --- wings, engines, tail
    for side in (-1,1):
        W = Wing(wing_stations(side),10 if fine else 4); P.append(W.mesh('paint_grey'))
        if fine:
            o = P[-1]; n = 20; K.set_mat(o,'paint_white',[j*n+i for j in range(3,len(W.st)-1) for i in range(n)])      # white winglets
            P += [W.line([(.10,.13),(1,.145),(1.98,.17)],.022), W.line([(.35,.70),(1,.66),(1.62,.70),(1.98,.70)],.035), W.line([(.35,.56),(1,.52),(1.55,.56)],.022)]
            for u, q0, q1 in ((.35,.56,.995),(1.02,.52,.995),(1.60,.55,.995),(1.97,.70,.995)): P.append(W.line([(u,q0),(u,(q0+q1)/2),(u,q1)],.030))
            for u in (1.15,1.30,1.45): P.append(W.line([(u,.54),(u,.68)],.020))
            for u, l in ((.93,1.9),(1.36,1.7),(1.78,1.4)):                             # flap track fairings
                b = W.at(u,.60,False); e = W.at(u,.995,False); R = []
                for f, r in ((0,.02),(.18,.13),(.45,.18),(.75,.14),(1.05,.05),(1.18,.01)): p = b.lerp(e,f); p.z = b.z+(e.z-b.z)*f*.35-r*.55-.03; R.append([p+Vector((r*.62*math.sin(math.radians(q)),0,r*1.15*math.cos(math.radians(q)))) for q in range(0,360,60)])
                P.append(loft(R,'paint_grey',sharp=60,name='track'))
        P.append(nacelle(side,28 if fine else 12,fine))
        q = [(12.2,2.86,.10),(13.3,3.02,.22),(14.6,3.05,.26),(16.4,2.72,.20),(17.0,2.60,.08)]                            # pylon
        P.append(loft([[Vector((side*5.75+x*w,Y(s),z+d)) for x, d in ((-1,-.62),(-1,0),(-.5,.06),(.5,.06),(1,0),(1,-.62))] for s, z, w in q],'paint_white',caps=(True,True),sharp=50,name='pylon'))
        T = Wing([(side*.30,4.98,28.95,3.45,.10,0),(side*6.20,5.58,32.15,1.42,.09,side*-5.8)],8 if fine else 4,0.); P.append(T.mesh('paint_white'))
        if fine: P += [T.line([(.12,.66),(.98,.66)],.026), T.line([(.12,.66),(.12,.99)],.022)]
    lo, hi = FIN['root'], FIN['tip']; fs = [(0.,lo[2],lo[0],lo[1],.095),(0.,7.3,27.72,5.35,.10),(0.,hi[2]-.12,hi[0]-.08,hi[1]+.03,.095),(0.,hi[2],hi[0]+.28,hi[1]-.45,.05)]; n = 9 if fine else 4
    rings = [[Vector((y*c,Y(s+q*c),z)) for q, y in airfoil(n,t,0.)] for x, z, s, c, t in fs]; f = loft(rings,'paint_white',caps=(False,True),sharp=40,name='fin'); K.set_mat(f,'alu',[j*2*n+i for j in range(1,3) for i in ((n-1,n) if fine else ())]) if fine else None; P.append(f)
    P.append(loft([[Vector((x,Y(s),z)) for x, z in ((-w,5.70),(-w*.4,5.72+h*.6),(0,5.74+h),(w*.4,5.72+h*.6),(w,5.70))] for s, h, w in ((23.6,.03,.03),(25.2,.30,.12),(26.6,.80,.20),(27.4,1.0,.20))],'paint_white',closed=False,sharp=60,name='dorsal'))
    # the line: along the cabin, up the tail, into the mark
    for side in (-1,1):
        w = .085 if fine else .13; ss = [1.1,1.4,1.7,2.0,2.4,2.8,3.3,3.8,4.4,5.0,5.7,6.4,14,21.5,23,24.5,26,27.2,28.4,29.6,30.6,31.6,32.4,33.] if fine else [1.4,2.4,4.2,6.4,21.5,25,28,31,33]; z = lambda s: 3.90+(max(0,s-21.5)/11.5)**1.7*1.22; fn, nn = on_side(side,.009 if fine else .03), side_n(side)
        P.append(ribbon([fn(s,z(s)) for s in ss],[nn(s,z(s)) for s in ss],w,'paint_yellow',[.2,.6]+[1]*(len(ss)-5)+[.85,.6,.2]))
        pts, wd = ring_mark(n=54 if fine else 20); th = .30; c = (30.75,8.55); tilt = math.radians(-14)
        def skin(u, v):                                                                # point of the mark on the fin's skin; it leans with the fin
            s = c[0]+u*math.cos(tilt)+v*math.sin(tilt)*-.9; q = c[1]-u*math.sin(tilt)*-1+v; f0 = [a+(b-a)*max(0,min(1,(q-7.3)/(hi[2]-.12-7.3))) for a, b in zip(fs[1],fs[2])]; r = max(.0,min(1,(s-f0[2])/f0[3])); t = f0[4]
            return Vector((side*(5*t*(.2969*math.sqrt(r)-.1260*r-.3516*r*r+.2843*r**3-.1015*r**4)*f0[3]+.008),Y(s),q))
        P.append(ribbon([skin(u,v) for u, v in pts],[(side,0,0)]*len(pts),.21 if fine else .24,'paint_yellow',wd))
        # cabin windows
        ks = [k for k in range(38) if abs(6.45+k*PITCH-27.2) > .9]
        if fine:
            for k in ks:
                if k in (17,18): continue
                P += pane(side,6.45+k*PITCH,4.42,.245,.345,.10,'em_shelf',k=k,rim=.022 if k < 14 else 0.)
        else:
            s0, s1 = 6.45-PITCH/2, 6.45+37.5*PITCH; r = [s0,s1]; f = on_side(side,.02); V = [f(s,4.42+d) for s in r for d in (-.2,.2)]; q = [0,2,3,1] if side > 0 else [1,3,2,0]; uv = [((s-6.45),d) for s in r for d in (-.2,.2)]
            P.append(K.from_data(V,[q],'em_shelf',[[uv[i] for i in q]],'windows',smooth=False))
        # cockpit glazing
        A = [[(1.44,3.5),(1.74,41.5),(2.40,34.),(2.27,3.8)],[(1.80,45.),(2.46,65.),(2.93,46.),(2.45,36.5)],[(2.54,67.),(3.24,69.),(3.42,52.5),(3.00,47.3)]]
        for a in A:
            c0 = [sum(q[k] for q in a)/4 for k in (0,1)]; big = [(c0[0]+(q[0]-c0[0])*1.09,c0[1]+(q[1]-c0[1])*1.09) for q in a]
            for q, m, off, nn_ in ((big,'paint_dark',.004,3),(a,'screen_black',.011,3)):
                if not fine and m == 'paint_dark': continue
                o = patch([(s,side*g) for s, g in q],lambda s, g: hull(s,g,off if fine else .02),m,nn_ if fine else 1,nn_ if fine else 1,'cockpit'); p = o.data.polygons
                if sum((p_.normal.dot(Vector((p_.center.x,0,p_.center.z-3.5))-Vector((0,1,0))) for p_ in p)) < 0: o.data.flip_normals()
                P.append(o)
    if fine:
        for side in (-1,1):
            P += [outline(side,5.05,SILL+.93,.86,1.92,.16,.028), outline(side,27.2,SILL+.93,.80,1.86,.16,.028), outline(side,15.8,4.36,.55,1.02,.12,.022)]
            P += pane(side,5.05,4.62,.17,.24,.07,'screen_black'); P += pane(side,27.2,4.62,.17,.24,.07,'screen_black'); P += [q for k in (17,18) for q in pane(side,6.45+k*PITCH,4.42,.245,.345,.10,'em_shelf',k=k)]
            P.append(lettering('Still Air',.80,side,7.15,4.92)); P.append(lettering('T8-314',.30,side,24.2,4.86,font='Inter-Medium.otf',slices=2))
        P += [outline(1,9.2,2.62,1.85,1.28,.12,.026), outline(1,23.2,2.68,1.6,1.15,.12,.026)]                          # holds, on the right as always
        for s, w in ((.95,.018),(6.05,.014),(12.0,.014),(21.4,.014),(26.6,.014)):                                      # joints of the hull sections
            A = range(0,361,10); P.append(ribbon([hull(s,a,.004) for a in A],[hull_n(s,a) for a in A],w,'plastic_grey'))
        P += [ribbon([(sx*(5*.1*(.2969*math.sqrt(.68)-.1260*.68-.3516*.68**2+.2843*.68**3-.1015*.68**4)*c+.008),Y(s+.68*c),z) for x, z, s, c, t in fs[:3]],[(sx,0,0)]*3,.028,'plastic_grey') for sx in (-1,1)]      # rudder
        P += [fin_plate([(-.30,-.02),(.22,-.02),(.26,.34),(.02,.34)],.024,(0,Y(s),float(_top(s)))) for s in (8.6,19.5)]+[fin_plate([(-.25,.02),(0,-.30),(.20,-.30),(.25,.02)],.024,(0,Y(8.2),1.74))]
        for side in (-1,1): P.append(K.tube([hull(1.9,side*98,.0),hull(1.86,side*98,.10),hull(1.60,side*98,.11)],.016,'steel_dark',5))              # pitot
        for side in (-1,1): P.append(ribbon([hull(1.50,side*7,.022),hull(1.80,side*17,.026),hull(2.02,side*24,.024)],[hull_n(1.8,side*16)]*3,.022,'plastic_black'))          # wipers
    dome = lambda p, r, m, rot=(0,0,0): K.lathe([(r,0),(r*.86,r*.55),(r*.45,r*.9),(0,r)],m,8 if fine else 5,p,rot)
    P += [dome((0,Y(15.4),5.865),.10,'em_red'), dome((0,Y(14.6),1.43),.10,'em_red',(180,0,0)), dome((0,Y(34.0),5.23),.05,'em_white',(-90,0,0)), dome((-16.75,Y(20.05),4.16),.06,'em_red',(0,-60,0)), dome((16.75,Y(20.05),4.16),.06,'em_green',(0,60,0))]
    return P+gear(fine)

@prop('airliner', lod=1, ao=3.0, solid=False, lib='outside')
def airliner(): return K.join(airliner_parts(True),'airliner')
@prop('airliner_far', lod=1, ao=3.0, solid=False, lib='outside')
def airliner_far(): return K.join(airliner_parts(False),'airliner_far')
