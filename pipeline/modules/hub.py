"""The rotunda: a round hall where two concourses cross, with the Machine alone in the middle.

Everything hangs on one grid of 36 bays of ten degrees. Ribs, columns, tubes and floor joints share it, so the eye reads one
building even though the four arms differ: the concourse passes through at x = -/+12 (10.4 m wide, 5 m high), the skybridges
leave at y = -/+12 (8 m wide, 3.2 m high), and four niches fill what is left of the square.

 r:  0 -- 1.5 step -- 4.2 star | scale 4.45 -- benches 4.8-5.3 -- 6.2 dark 6.6 -- 8.6 dark 9 -- columns 9.42 -- 10 wall -- 13 niche
 z:  5.0 soffit with a light slot | 5.4 lip, tubes lying behind it | rings at 6.4, 6.75, 7.1 | 7.4 rain on the oculus

The light is arranged so that the middle stays dark: tubes at the rim, small lit things in the niches, and the Machine's own
glow alone on the floor between the benches.
"""
import math, random, bpy
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
from kit import arch as A, core as K, proplib as PL
from kit.module import Module

R=10.0                                           # drum wall
HT=A.HC                                          # soffit of the cornice, level with the concourse ceiling
TY=A.CB                                          # half width of the concourse openings
PW,PH=4.0,3.2                                    # bridge portals: half width, height
RC,COLS=9.42,(35,65)                             # columns: radius of their circle, angle in the first quadrant
LIP,SLOT=8.70,(8.86,8.935)                       # edge of the cornice; slot of light in its underside
MID=50                                           # niches are centred on this angle
OPEN,ROOM=12.5,14.0                              # half angle of a niche's opening, and of the room behind it
RN,HN,HO=13.0,3.35,3.10                          # niche back wall, ceiling, height of the opening
AX,AY=math.degrees(math.asin(TY/R)),math.degrees(math.acos((PW+.06)/R))
STEP=1.5                                         # radius of the round step under the Machine
SEATS=(4.80,5.34,21.0,69.0)                      # curved benches: radii and angles in the first quadrant
TIER=6.40                                        # ceiling of the outermost ring, from which things hang
BOARD_X=7.8                                      # the two departure boards hang over the concourse exits, this far from the middle
NIGHT=A.COOL

# ------------------------------------------------------------------ polar tools
def pol(r, a, z=0.0): a=math.radians(a); return (r*math.cos(a),r*math.sin(a),z)
def quad4(a): return (a,180-a,180+a,360-a)
def arcs4(a0, a1): return ((a0,a1),(180-a1,180-a0),(180+a0,180+a1),(360-a1,360-a0))
def turn(profile, a0, a1, mat, step=5.0, sharp=35, name='turn'):
    """Surface of revolution between two angles. A profile that runs upwards shows its outside, one that runs downwards its inside,
    one that runs outwards its underside."""
    return K.lathe(profile,mat,max(1,int(math.ceil((a1-a0)/step-1e-6))),rot=(0,0,a0),arc=a1-a0,sharp=sharp,name=name)
def tour(profile, mat, seg=72, sharp=35): return K.lathe(profile,mat,seg,sharp=sharp)
def flat(points, z, mat):
    """Flat polygon lying on the floor, facing up."""
    s=sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(points,points[1:]+points[:1])); P=points if s>0 else points[::-1]
    return K.from_data([(x,y,z) for x,y in P],[list(range(len(P)))],mat,[[tuple(p) for p in P]],'flat',smooth=False)
def inlay(p, q, w, mat='brass', z=.0022):
    """Metal strip set into the terrazzo between two points."""
    d=Vector((q[0]-p[0],q[1]-p[1])); n=Vector((-d.y,d.x)).normalized()*w/2; return flat([(p[0]-n.x,p[1]-n.y),(q[0]-n.x,q[1]-n.y),(q[0]+n.x,q[1]+n.y),(p[0]+n.x,p[1]+n.y)],z,mat)
def face_on(o, r, a, z=0.0):
    """Take something modelled with its front towards -y and its back at y = 0 and hang it on a wall of radius r at angle a, facing the centre."""
    return K.xform(o,pol(r,a,z),(0,0,a-90))
def radial(r0, r1, a, z0, z1, mat, side):
    """Upright wall along a radius. side = +1 shows itself to larger angles."""
    P=[pol(r0,a,z0),pol(r1,a,z0),pol(r1,a,z1),pol(r0,a,z1)]; f=[0,1,2,3] if side<0 else [1,0,3,2]; U=[(r0,z0),(r1,z0),(r1,z1),(r0,z1)]
    return K.from_data(P,[f],mat,[[U[i] for i in f]],'radial',smooth=False)

# ------------------------------------------------------------------ the floor
def star():
    """Nine points where a compass has eight: the quarter between east and north holds two of the short ones.
    Each point is split along its length into a dark and a light half. Returns [(dark, (a, b, c))]."""
    pts=[(0,4.06),(30,3.30),(60,3.30),(90,4.06),(135,3.30),(180,4.06),(225,3.30),(270,4.06),(315,3.30)]; out=[]
    for i,(a,L) in enumerate(pts):
        a0=pts[i-1][0]-(360 if i==0 else 0); a1=pts[(i+1)%9][0]+(360 if i==8 else 0); tip=pol(L,a)[:2]; c=pol(1.2,a)[:2]
        for q,b in ((0,(a+a0)/2),(1,(a+a1)/2)): out.append((q==0,(c,pol(1.78,b)[:2],tip)))
    return out
STAR=star()
def in_tri(p, t):
    s=[(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]) for a,b in ((t[0],t[1]),(t[1],t[2]),(t[2],t[0]))]; return min(s)>-1e-9 or max(s)<1e-9
def in_niche(r, a, half): return r>R-.02 and any(abs((a-c+180)%360-180)<half for c in quad4(MID))
def floor_kind(x, y):
    """None outside the hall, otherwise 1 for dark stone and 0 for light."""
    r=math.hypot(x,y); a=math.degrees(math.atan2(y,x))%360; ax,ay=abs(x),abs(y)
    if r<STEP-.05: return None
    if r>R:
        if in_niche(r,a,ROOM): return None if r>RN else int(r<10.26)
        if ay<TY and ax<12: return int(4.5<ay<4.9)
        if ax<PW+.06 and ay<12: return int(ay>11.5 or 3.36<ax<3.76)
        return None
    if r<4.2: return next((int(d) for d,t in STAR if in_tri((x,y),t)),0)
    if r<4.45: return int(a//5)%2 if min((a-c)%360 for c in (355,85,175,265,55))>10 else 0          # room for the letters
    if 6.2<r<6.6 or 8.6<r<9.0: return 1
    if r>9.0 and ((ax>ay and 4.5<ay<4.9) or (ay>ax and 3.36<ax<3.76)): return 1
    return 0
def floor(m):
    V=[];E=[]; ix={}
    def pt(p):
        k=(round(p[0],5),round(p[1],5))
        if k not in ix: ix[k]=len(V); V.append(Vector(k))
        return ix[k]
    def line(P, closed=False):
        for p,q in zip(P,P[1:]+(P[:1] if closed else [])):
            a,b=pt(p),pt(q)
            if a!=b: E.append((a,b))
    ring=lambda r,a0=0,a1=360,n=72: [pol(r,a0+(a1-a0)*i/n)[:2] for i in range(n+(a1-a0<360))]
    line(ring(STEP-.02,n=36),True)
    for r in (4.2,4.45,6.2,6.6,8.6,9.0): line(ring(r),True)
    for _,t in STAR: line(list(t),True)
    for k in range(72): line([pol(4.2,5*k)[:2],pol(4.45,5*k)[:2]])
    for sx in (-1,1):
        for sy in (-1,1):
            for y in (4.5,4.9): line([(sx*math.sqrt(81-y*y),sy*y),(sx*12,sy*y)])
            for x in (3.36,3.76): line([(sx*x,sy*math.sqrt(81-x*x)),(sx*x,sy*11.5)])
            line([(sx*math.sqrt(R*R-TY*TY),sy*TY),(sx*12,sy*TY)]); line([(sx*(PW+.06),sy*math.sqrt(R*R-(PW+.06)**2)),(sx*(PW+.06),sy*12)])
    for s in (-1,1): line([(s*12,-TY),(s*12,TY)]); line([(-PW-.06,s*12),(PW+.06,s*12)]); line([(-PW-.06,s*11.5),(PW+.06,s*11.5)])
    for a0,a1 in arcs4(AX,AY): line(ring(R,a0,a1,7))
    for c in quad4(MID):
        line(ring(10.26,c-ROOM,c+ROOM,6)); line(ring(RN,c-ROOM,c+ROOM,6))
        for s in (-1,1): line([pol(9.98,c+s*ROOM)[:2],pol(RN,c+s*ROOM)[:2]])
    P,_,F,*_=delaunay_2d_cdt(V,E,[],0,1e-5,True); keep=[];dark=[]
    for f in F:
        a,b,c=[P[i] for i in f]; k=floor_kind((a.x+b.x+c.x)/3,(a.y+b.y+c.y)/3)
        if k is None or abs((b-a).cross(c-a))<1e-9: continue
        if (b-a).cross(c-a)<0: f=f[::-1]
        if k: dark.append(len(keep))
        keep.append(list(f))
    used=sorted({i for f in keep for i in f}); new={i:k for k,i in enumerate(used)}
    o=K.from_data([(P[i].x,P[i].y,0) for i in used],[[new[i] for i in f] for f in keep],'terrazzo',[[tuple(P[i]) for i in f] for f in keep],'floor',smooth=False)
    K.set_mat(o,'terrazzo_dark',dark); m.add(o,1.0)
    for r in (4.2,4.45,6.2,6.6,8.6,9.0): m.detail(tour([(r+.005,.0022),(r-.005,.0022)],'brass'))
    for _,(c,b,t) in STAR: m.detail(inlay(b,t,.011))
    for a,L in [(a,4.06) for a in (0,90,180,270)]+[(a,3.30) for a in (30,60,135,225,315)]: m.detail(inlay(pol(STEP,a),pol(L,a),.009))
    for s in (-1,1):
        for q in (-1,1):
            m.detail([inlay((s*math.sqrt(81-y*y),q*y),(s*12,q*y),.010) for y in (4.5,4.9)]+[inlay((s*x,q*math.sqrt(81-x*x)),(s*x,q*11.5),.010) for x in (3.36,3.76)])
        m.detail(inlay((-PW-.06,s*11.5),(PW+.06,s*11.5),.010))
    for k in range(36):                                                      # zinc dividers on the bay grid; none may cut a letter or a bench foot
        m.detail(inlay(pol(6.6,10*k+5),pol(8.6,10*k+5),.006,'steel_dark',.0012))
        if k%2==0: m.detail(inlay(pol(4.45,10*k+5),pol(6.2,10*k+5),.006,'steel_dark',.0012))
    for t,a in (('E',0),('N',90),('W',180),('S',270),('H',60)): m.detail(letter(t,.185,4.325,a))
def letter(t, h, r, a):
    """Brass capital set into the scale of the compass, to be read from outside the circle."""
    c=bpy.data.curves.new(t,'FONT'); c.body=t; c.size=h/.72; c.resolution_u=3; c.align_x='CENTER'; o=bpy.data.objects.new(t,c); bpy.context.scene.collection.objects.link(o); dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    V=[tuple(v.co) for v in me.vertices]; F=[list(p.vertices) for p in me.polygons]; bpy.data.objects.remove(o); y0,y1=min(v[1] for v in V),max(v[1] for v in V); x0,x1=min(v[0] for v in V),max(v[0] for v in V)
    out=K.from_data([(v[0]-(x0+x1)/2,v[1]-(y0+y1)/2,0) for v in V],F,'brass',None,'letter',smooth=False)
    if out.data.polygons[0].normal.z<0: out.data.flip_normals()
    return K.xform(out,pol(r,a,.0024),(0,0,a+90))

# ------------------------------------------------------------------ drum, cornice, ceiling
def column(m, a):
    """Same dress as the columns of the piers, but five metres tall."""
    x,y,_=pol(RC,a); r=.35; n=20
    m.add(K.cyl(r,1.10,(x,y,0),'steel',n,caps=False),.5); m.add(K.cyl(r-.006,HT-1.10,(x,y,1.10),'paint_white',n,caps=False),.5)
    m.detail([K.lathe([(r+.014,1.088),(r+.014,1.115),(r-.006,1.12)],'alu',n,(x,y,0)),K.lathe([(r+.022,0),(r+.022,.075),(r,.095)],'rubber_black',n,(x,y,0)),K.lathe([(r-.006,HT-.13),(r+.05,HT-.11),(r+.05,HT)],'alu',n,(x,y,0))])
def drum(m):
    for a0,a1 in arcs4(AX,MID-OPEN)+arcs4(MID+OPEN,AY): walls(m,a0,a1)
    for a0,a1 in arcs4(MID-OPEN,MID+OPEN): lintel(m,a0,a1,HO)
    for c in (90,270): lintel(m,c-90+AY,c+90-AY,PH+.06)
    for a in COLS:
        for q in quad4(a): column(m,q)
def facets(a0, a1, step=5.0):
    """Corner angles of a wall made with turn()."""
    n=max(1,int(math.ceil((a1-a0)/step-1e-6))); return [a0+(a1-a0)*i/n for i in range(n+1)]
def chord(a0, a1, a, step=5.0):
    """Distance from the centre to that wall at angle a: its facets are flat, so between corners it stands a little closer."""
    n=len(facets(a0,a1,step))-1; h=(a1-a0)/n; k=min(n-1,int((a-a0)/h)); return R*math.cos(math.radians(h/2))/math.cos(math.radians(a-a0-h*(k+.5)))
def seams(m, a0, a1, z0, z1):
    """Panel joints on the ten degree grid."""
    m.detail([K.quad(.008,z1-z0,pol(chord(a0,a1,a)-.002,a,(z0+z1)/2),(0,0,a-90),'void_black') for a in range(5,360,10) if a0+.4<a<a1-.4])
def walls(m, a0, a1):
    m.add(turn([(R,1.10),(R,0)],a0,a1,'laminate_grey'),.5); m.add(turn([(R,HT),(R,1.10)],a0,a1,'plaster_white'),.55); seams(m,a0,a1,DATUM,HT)
    m.detail([turn([(R-.012,1.125),(R-.016,1.120),(R-.016,1.095),(R-.012,1.09)],a0,a1,'alu'),turn([(R,.125),(R-.014,.120),(R-.014,0)],a0,a1,'steel'),*band(a0,a1)])
def lintel(m, a0, a1, z0):
    m.add(turn([(R,HT),(R,z0)],a0,a1,'plaster_white'),.55); seams(m,a0,a1,DATUM,HT); m.detail(band(a0,a1))
DATUM=3.42                                       # a flat architrave runs around the whole drum above every opening
def band(a0, a1): return [turn([(R,DATUM+.077),(R-.010,DATUM+.075),(R-.010,DATUM-.075),(R,DATUM-.077)],a0,a1,'laminate_grey'),turn([(R-.0015,DATUM-.077),(R-.0015,DATUM-.087)],a0,a1,'void_black')]
def cornice(m):
    """Ring beam with a slot of light underneath and a trough on top. Bakes in twelve pieces that meet at columns or behind the light."""
    for k in range(12):
        a0,a1=30*k+5,30*k+35
        m.add([turn([(LIP,5.40),(LIP,5.03),(LIP+.02,HT),(SLOT[0],HT)],a0,a1,'plaster_white'),turn([(SLOT[1],HT),(R,HT)],a0,a1,'plaster_white')],.5)
    m.detail([tour([(SLOT[0],HT),(SLOT[0],HT+.045)],'paint_white'),tour([(SLOT[1],HT+.045),(SLOT[1],HT)],'paint_white'),
              tour([(LIP-.003,5.352),(LIP-.003,5.336)],'void_black'),tour([(LIP-.006,5.42),(LIP-.006,5.385)],'alu')])
    # Night setting: every second tube. One of those has failed, one is failing, and no two are of the same age.
    dead,flick={18},{12}; r=random.Random(314)
    for b in range(36):
        a=10*b; st='off' if b%2 or b in dead else 'flick' if b in flick else 'on'; mat={'on':'em_tube','flick':'em_flick','off':'laminate_white'}[st]; g='flick' if st=='flick' else 'own'
        P=[pol(q,a+s*4.65,HT+.022) for q,s in ((SLOT[0]+.004,-1),(SLOT[0]+.004,1),(SLOT[1]-.004,1),(SLOT[1]-.004,-1))]; m.detail(K.from_data(P,[[0,1,2,3]],mat,[[(0,0),(1.44,0),(1.44,.0),(0,.0)]],'lens',smooth=False))
        m.detail(K.xform(K.box((.055,SLOT[1]-SLOT[0],.035),mat='paint_grey'),pol(sum(SLOT)/2,a+5,HT+.024),(0,0,a+95)))
        k=r.uniform(.62,1.12); t=r.uniform(-1,1); tint=(NIGHT[0]*(1+.05*t),NIGHT[1]*(1-.03*abs(t)),NIGHT[2]*(1-.06*t))
        if st!='off':
            m.light(g,pol(sum(SLOT)/2,a,HT-.004),(1.44,.066),P_SLOT*k,tint,(0,0,a+90)); m.light(g,pol(9.35,a,5.335),(1.44,.11),P_COVE*k,tint,(180,0,a-90))
    trough=[tour([(LIP+.08,5.16),(R-.06,5.16)][::-1],'paint_white',36),tour([(LIP+.08,5.40),(LIP+.08,5.16)][::-1],'paint_white',36),tour([(LIP,5.40),(LIP+.08,5.40)][::-1],'paint_white',36),tour([(R,5.5),(R,HT)],'paint_white',36)]
    m.ghost_add(trough)                                                      # nobody can look into the trough; it only has to hold the light back
P_SLOT,P_COVE=7.5,22.0
COVE=[(9.90,5.44),(9.90,5.80),(9.80,6.08),(9.52,6.31),(9.10,TIER)]
RINGS=[(3.50,7.42),(3.50,6.92),(3.80,6.92),(3.80,7.10),(5.40,7.10),(5.40,6.75),(7.20,6.75),(7.20,TIER)]+COVE[::-1]
def ceiling(m):
    """Three steps up to the oculus. Ribs climb out of the cove on the bay grid and die into a ring beam at the edge of every step."""
    for k in range(12): m.add(turn(RINGS,30*k+15,30*k+45,'plaster_white',10,sharp=30),.42)
    for b in range(36):
        a=10*b+5; main=a%30==15; w=.20 if main else .13                      # the main ribs meet the bars of the oculus
        m.detail([vault_rib(a,w),rib(5.60,7.20,a,6.75,.17,w)]+([rib(3.80,5.40,a,7.10,.18,.20)] if main else []))
    for r,z,w in ((7.20,TIER,.22),(5.40,6.75,.20)): m.detail(K.lathe([(r,z),(r,z-.17),(r+w,z-.17),(r+w,z)],'plaster_white',36,rot=(0,0,5)))
    # what a ceiling collects: air, sprinklers, eyes, ears
    for k in range(12): a=30*k; m.detail(grille(pol(6.40,a,6.75),a))
    for p,r,a,z in [('sprinkler',8.2,20+40*k,TIER) for k in range(9)]+[('speaker_ceiling',8.2,40*k,TIER) for k in range(9)]+[('smoke_detector',4.6,60*k+30,7.10) for k in range(6)]+[('camera_dome',8.0,170,TIER),('camera_dome',8.0,330,TIER)]: m.put(p,pol(r,a,z),a-90)
def beam(top, low, a, w):
    """Rib along a radius: two cheeks and an underside between an upper and a lower line of (radius, height)."""
    n=len(top); P=[(r,s*w/2,z) for s in (-1,1) for L in (top,low) for r,z in L]; F=[]
    for i in range(n-1): F+=[[i,i+1,n+i+1,n+i],[3*n+i,3*n+i+1,2*n+i+1,2*n+i],[n+i,n+i+1,3*n+i+1,3*n+i]]
    return K.xform(K.from_data(P,F,'plaster_white',None,'rib',sharp=50),rot=(0,0,a))
def rib(r0, r1, a, z, d, w): return beam([(r1,z),(r0,z)],[(r1,z-d),(r0,z-d)],a,w)
def vault_rib(a, w): return beam(COVE+[(7.42,TIER)],[(9.73,5.44),(9.73,5.77),(9.65,5.97),(9.43,6.15),(9.07,TIER-.17),(7.42,TIER-.17)],a,w)
def grille(p, a):
    """Slot diffuser: two dark slits between three blades."""
    o=[K.box((.110,1.32,.018),(0,0,-.006),'paint_white')]+[K.floor_quad(q-.013,-.63,q+.013,.63,-.0158,'void_black',down=True) for q in (-.022,.022)]; return K.xform(K.join(o),p,(0,0,a))
def disc_down(r, z, n=18, mat='void_black', c=(0,0,0)): return K.from_data([(c[0]+pol(r,360*i/n)[0],c[1]+pol(r,360*i/n)[1],z) for i in range(n)],[list(range(n))[::-1]],mat,None,'lid',smooth=False)
def oculus(m):
    """Shallow glass cone, twelve bays, seen from underneath with rain on it."""
    apex,r0,z0=7.78,3.50,7.42; n=36; V=[(0,0,apex)];F=[];U=[]; L=math.hypot(r0,apex-z0); rows=(.36,.68,1.0)
    for t in rows: V+=[pol(r0*t,360*i/n,apex+(z0-apex)*t) for i in range(n)]
    # rain runs towards -v on the engine's glass, so v falls from the middle to the rim; it stays far above the band where hands leave marks
    uv=lambda i,j: (2*math.pi*r0*.7*i/n,10-(rows[j]*L if j>=0 else 0))
    for i in range(n):
        q=(i+1)%n; F.append([0,1+q,1+i]); U.append([uv(i+.5,-1),uv(i+1,0),uv(i,0)])
        for j in (0,1): F.append([1+j*n+i,1+j*n+q,1+(j+1)*n+q,1+(j+1)*n+i]); U.append([uv(i,j),uv(i+1,j),uv(i+1,j+1),uv(i,j+1)])
    o=K.from_data(V,F,'glass_clear',U,'oculus',smooth=False); m.window(o)
    if o.data.polygons[0].normal.z>0: o.data.flip_normals()
    for k in range(12): a=30*k+15; m.detail(K.sweep([(-.05,-.026),(.05,-.026),(.05,.026),(-.05,.026)],[pol(.30,a,apex-.085),pol(r0,a,z0-.055)],'alu_dark',caps=False))
    for t in (.36,.68): m.detail(tour([(r0*t-.022,apex+(z0-apex)*t-.020),(r0*t-.022,apex+(z0-apex)*t-.075),(r0*t+.022,apex+(z0-apex)*t-.080),(r0*t+.022,apex+(z0-apex)*t-.025)],'alu_dark',36))
    m.detail([K.lathe([(.34,apex-.04),(.34,apex-.13),(.33,apex-.14),(0,apex-.14)][::-1],'alu_dark',24),tour([(3.47,7.36),(3.47,7.30),(3.50,7.30)],'alu_dark',36)])
    m.ghost_add([K.quad(.05,r0,pol(r0/2,30*k+15,apex-.06),(90,0,30*k+105),'alu_dark') for k in range(12)])
    m.detail([K.lathe([(3.62,8.42),(3.62,7.40)],'void_black',18),disc_down(3.62,8.42)])                                     # darkness has to end somewhere: rays that go on for ever collect haze
    m.light('flash',(0,0,8.36),(4.9,4.9),1300,(.72,.82,1.0)); m.light('accent',(0,0,8.34),(4.8,4.8),30,(.34,.52,.86)); m.light('accent',(1.7,-1.0,8.30),(1.5,1.5),22,(1,.52,.20),(0,18,0))

# ------------------------------------------------------------------ the two directions
def concourse(m):
    """Short throats of standard concourse, from the drum to the cell boundary, and the walls that close the side bays of the neighbours."""
    A.frames(m); xw=math.sqrt(R*R-TY*TY)
    for s in (-1,1):
        E=[math.degrees(math.asin(TY/R))*(i/7*2-1) for i in range(8)]; V=[];F=[]            # ceiling between the round opening and the frame
        for a in E: x,y,_=pol(R,a); V+=[(s*x,y,HT),(s*12,y,HT)]
        F=[[2*i,2*i+1,2*i+3,2*i+2][::s*-1] for i in range(7)]; m.add(K.from_data(V,F,'paint_white',[[V[i][:2] for i in f] for f in F],'throat',smooth=False),.5)
        edges=[-TY]+[y+d for y in A.LINES for d in (-.09,.09)]+[TY]
        for a,b in zip(edges[::2],edges[1::2]):
            n=max(1,round((b-a)/.295))
            for i in range(n+1):
                y=a+(b-a)*i/n
                if 0<i<n or abs(y)<TY-.01: x0,x1=sorted((s*math.sqrt(R*R-y*y),s*12)); m.detail(K.floor_quad(x0,y-.009,x1,y+.009,HT-.002,'void_black',down=True))
        for y in A.LINES:
            x0,x1=sorted((s*10.5,s*12)); A.luminaire_housing(m,x0,x1,y,HT); A.luminaire(m,(x0+x1)/2,y,HT,A.SEG,'off' if (s,y)==(-1,2.2) else 'on')
            x0,x1=sorted((s*math.sqrt(R*R-y*y),s*10.5)); m.detail(K.box((x1-x0,.16,.05),((x0+x1)/2,y,HT-.022),'paint_white',.003))
        m.detail(turn([(R+.03,HT-.012),(R-.012,HT-.012),(R-.012,HT)][::-1],*((-AX,AX) if s>0 else (180-AX,180+AX)),'alu'))
        for q in (-1,1):
            L=11.72-xw; cx=s*(11.72+xw)/2; rot=(0,0,0 if q>0 else 180)
            m.add(K.quad(L,HT-1.10,(cx,q*TY,(HT+1.10)/2),rot,'plaster_white'),.55); m.add(K.quad(L,1.10,(cx,q*TY,.55),rot,'laminate_grey'),.5)
            m.detail([K.box((L,.016,.030),(cx,q*(TY-.006),1.108),'alu',.002),K.box((L,.014,.12),(cx,q*(TY-.006),.06),'steel',.002)])
            m.detail([K.box((.05,.05,1.5),(s*(xw+.022),q*(TY-.004+.02),.75+.12),'steel',.003)])
            # wall that ends the neighbour's side bay
            x=s*11.46; m.add(K.quad(12-TY,A.HS,(x,q*(TY+12)/2,A.HS/2),(0,0,90*s),'laminate_white'),.45); m.add(K.quad(.54,A.HS,(s*11.73,q*11.97,A.HS/2),rot,'plaster_white'),.3)
            A.floor_side(m,q,*sorted((x,s*12))); m.detail([K.box((.014,12-TY,.12),(x+s*.007,q*(TY+12)/2,.06),'steel',.002)]+[K.box((.004,.008,A.HS),(x+s*.001,q*y,A.HS/2),'void_black') for y in (6.9,8.1,9.3,10.5)])
def bridges(m):
    """Passages to the skybridges: a low, wide throat and a steel-lined portal with a fire shutter waiting in its lintel."""
    y0=math.sqrt(R*R-(PW+.06)**2); a0=math.degrees(math.acos((PW+.06)/R))
    for s in (-1,1):
        E=[90-a0]; n=8; V=[];F=[]
        for i in range(n+1): a=(a0+(180-2*a0)*i/n)*s; x,y,_=pol(R,a); V+=[(x,y,PH+.06),(x,s*12,PH+.06)]
        F=[[2*i,2*i+1,2*i+3,2*i+2][::s] for i in range(n)]; o=K.from_data(V,F,'plaster_white',[[V[i][:2] for i in f] for f in F],'throat',smooth=False); m.add(o,.5)
        if o.data.polygons[0].normal.z>0: o.data.flip_normals()
        for q in (-1,1):
            L=11.72-y0; cy=s*(11.72+y0)/2; x=q*(PW+.06); rot=(0,0,-90*q)
            m.add(K.quad(L,PH-1.04,(x,cy,(PH+1.16)/2),rot,'plaster_white'),.55); m.add(K.quad(L,1.10,(x,cy,.55),rot,'laminate_grey'),.5)
            m.detail([K.box((.016,L,.030),(q*(PW+.054),cy,1.108),'alu',.002),K.box((.014,L,.12),(q*(PW+.054),cy,.06),'steel',.002)])
            # jamb: plaster box clad to waist height, guide rail of the shutter
            j=s*11.86; m.add(K.box((.30,.28,PH+.02),(q*(PW+.15),j,(PH+.02)/2),'plaster_white',.012,2),.6)
            m.detail([K.box((.31,.29,.94),(q*(PW+.15),j,.58),'steel',.006),K.box((.32,.30,.11),(q*(PW+.15),j,.055),'rubber_black',.004),K.box((.034,.11,PH),(q*(PW-.014),j,PH/2),'steel_dark',.004),K.box((.010,.030,PH),(q*(PW-.032),j,PH/2),'void_black')])
        m.add(K.box((2*PW+.6,.28,HT-PH+.35),(0,s*11.86,(HT+PH+.35)/2),'plaster_white',.006),.4)
        m.detail([K.box((2*PW,.16,.05),(0,s*11.86,PH-.022),'steel',.004),K.box((2*PW-.10,.050,.030),(0,s*11.86,PH-.052),'steel_dark',.003),K.box((2*PW-.10,.012,.006),(0,s*11.86,PH-.068),'paint_yellow')])
        m.detail([K.box((2*PW,.10,.006),(0,s*11.9,.001),'steel'),K.box((2*PW,.012,.007),(0,s*11.96,.001),'rubber_black')])
        m.detail(turn([(R+.03,PH+.048),(R-.012,PH+.048),(R-.012,PH+.10)][::-1],*sorted((s*a0,s*(180-a0))),'alu'))
        m.light('accent',(0,s*13.2,2.6),(6,1.6),26,(.75,.9,1.0),(s*62,0,0))
def facade(m):
    """What the skybridges see of us: a flat grey pier wall with the drum standing up behind it."""
    for s in (-1,1):
        rot=(0,0,180 if s>0 else 0)
        for q in (-1,1): m.add([K.quad(3.5,5.8,(q*6.05,s*12.0,2.45),rot,'paint_grey'),K.quad(4.2,5.8,(q*9.9,s*12.0,2.45),rot,'paint_grey')],.16)
        m.add(K.quad(8.6,1.85,(0,s*12.0,4.43),rot,'paint_grey'),.16)
        for x in (-11.0,-9.4,-7.8,-6.2,6.2,7.8,9.4,11.0): m.detail(K.box((.02,.012,5.8),(x,s*12.0,2.45),'void_black'))
        for z in (.95,3.55): m.detail([K.box((7.7,.012,.02),(q*8.15,s*12.0,z),'void_black') for q in (-1,1)])
        m.detail([K.box((24,.14,.16),(0,s*12.02,5.42),'alu_dark',.01)])
    # A wall nobody will ever see, in the dead corner behind one of the niches. It is the largest face of the building on purpose: the
    # unwrapper of the light map takes its bearings from that one. Turned like the niches, it keeps the seams out of the middle of them.
    m.add(K.quad(6.6,5.7,out_of(pol(13.2,MID),MID-90,(.5,0,2.42)),(0,0,MID-90),'void_black'),.02)
    m.add(K.lathe([(10.7,5.35),(10.7,7.62)],'paint_grey',48),.12); m.detail(K.lathe([(10.7,7.60),(10.86,7.62),(10.86,7.80),(10.7,7.84)],'alu_dark',48))
def niche(m, c, back, side, ghost=None, top='plaster_white'):
    """Room behind an opening in the drum. c is the angle of its axis."""
    a0,a1=c-ROOM,c+ROOM; o0,o1=c-OPEN,c+OPEN
    wall=turn([(RN,HN),(RN,2.06),(RN,.26),(RN,0)] if ghost else [(RN,HN),(RN,0)],a0,a1,back,4.7); m.add(wall,.6)
    if ghost: K.set_mat(wall,ghost,[9,10])                                   # two of the six panels kept the colour they had behind something
    m.add([radial(10.25,RN,a0,0,HN,side,1),radial(10.25,RN,a1,0,HN,side,-1)],.5)
    m.add(turn([(10.25,HN),(RN,HN)],a0,a1,top,4.7),.45); m.add(turn([(10.25,HO),(10.25,HN)],a0,a1,'plaster_white',4.7),.3); m.add(turn([(R,HO),(10.25,HO)],o0,o1,'plaster_white',5),.4)
    m.add([radial(R,10.25,o0,0,HO,'plaster_white',1),radial(R,10.25,o1,0,HO,'plaster_white',-1)],.5); m.add([turn([(10.25,0),(10.25,HO)],a0,o0,'plaster_white'),turn([(10.25,0),(10.25,HO)],o1,a1,'plaster_white')],.3)
    m.detail([turn([(RN,.125),(RN-.014,.120),(RN-.014,0)],a0,a1,'steel',4.7),turn([(R-.012,HO-.014),(R-.012,HO+.03),(R,HO+.034)],o0,o1,'alu')])
    if back[:4] in ('lami','wood'): m.detail([K.quad(.005,HN-.125,pol(RN*math.cos(math.radians(2.334))/math.cos(math.radians(.2))-.0025,c+4.668*(k+.5),(HN+.125)/2),(0,0,c+4.668*(k+.5)-90),'void_black') for k in range(-3,3)])
    for a in (o0,o1): m.detail([K.xform(K.box((.055,.055,1.55),mat='plastic_grey',bev=.004),pol(R+.012,a+(.13 if a==o0 else -.13)*-1,.90),(0,0,a))])

# ------------------------------------------------------------------ small building parts, front towards -y, back on the plane y = 0
def place(o, loc, r=0): return K.xform(K.join(o) if isinstance(o,(list,tuple)) else o,loc,(0,0,r))
def out_of(loc, r, p):
    """Point p of something that stands at loc, turned by r."""
    a=math.radians(r); return (loc[0]+p[0]*math.cos(a)-p[1]*math.sin(a),loc[1]+p[0]*math.sin(a)+p[1]*math.cos(a),loc[2]+p[2])
def rect(w, h, x=0, y=0): return [(x-w/2,y-h/2),(x+w/2,y-h/2),(x+w/2,y+h/2),(x-w/2,y+h/2)]
def slab(outline, y0, y1, mat, bev=0, holes=()):
    """Plate standing in the xz plane between two depths."""
    return K.xform(K.extrude(outline,y1-y0,mat,bev=bev,holes=holes),(0,y1,0),(90,0,0))
def disc(r, y, mat, seg=12, x=0, z=0): return K.from_data([(x+r*math.cos(2*math.pi*i/seg),y,z+r*math.sin(2*math.pi*i/seg)) for i in range(seg)],[list(range(seg))],mat,None,'disc',smooth=False)
def drum_y(profile, mat, seg=16, loc=(0,0,0)):
    """Turned part whose axis points at the reader; profile = [(radius, distance from the wall), ...]."""
    return K.xform(K.lathe(profile,mat,seg),loc,(90,0,0))
def rod(p, z1, r=.008, mat='steel', buckle=True):
    """Hanger from a point up to a ceiling: rod, turnbuckle, rose."""
    x,y,z=p; o=[K.cyl(r,z1-z,p,mat,6,caps=False),K.lathe([(r,z1-.030),(.042,z1-.010),(.046,z1)],'paint_white',10,(x,y,0))]
    if buckle: o.append(K.lathe([(r,.0),(r+.009,.012),(r+.009,.115),(r,.127)],mat,6,(x,y,z+.10)))
    return o
def lamp_box(m, loc, r, w, h, d=.15, mat='alu_dark'):
    """Housing of an illuminated sign; loc is the centre of its front face, which the engine draws."""
    m.detail(place([K.box((w+.05,d,h+.05),(0,d/2+.002,0),mat,.006)]+[K.box((w+.05,.014,.020),(0,-.003,s*(h/2+.014)),mat) for s in (-1,1)],loc,r))
def plaque(m, loc, r, w, h, notice, glow=.5, frame='alu'):
    """Printed notice in a thin frame."""
    m.detail(place(K.box((w+.028,.014,h+.028),(0,.007,0),frame,.002),loc,r)); m.anchor('notice',loc,r,w=w,h=h,notice=notice,glow=glow)
def louvre(w, h, n=9, mat='paint_white'):
    """Air grille with sloping blades."""
    o=[K.quad(w,h,(0,-.003,0),mat='void_black')]+[K.box((w+.05,.016,.026),(0,-.008,s*(h/2+.012)),mat) for s in (-1,1)]+[K.box((.026,.016,h),(s*(w/2+.012),-.008,0),mat) for s in (-1,1)]
    return o+[K.quad(w,.030,(0,-.010,-h/2+h*(k+.5)/n),(-38,0,0),mat) for k in range(n)]
def socket(): return [K.box((.088,.009,.088),(0,-.0045,0),'plastic_white',.002),disc(.024,-.0093,'plastic_grey',10)]+[K.quad(.006,.006,(s*.010,-.0098,0),mat='void_black') for s in (-1,1)]
def door(w=.92, h=2.08, leaves=1, mat='paint_grey', closer=True):
    """Flush steel door standing in the plane of the wall."""
    W=w*leaves; o=[K.box((.065,.055,h+.065),(s*(W/2+.0325),-.0275,(h+.065)/2),'paint_white',.003) for s in (-1,1)]+[K.box((W,.055,.065),(0,-.0275,h+.0325),'paint_white',.003),K.quad(W,h,(0,-.012,h/2),mat='void_black')]
    for k in range(leaves):
        x=(k-(leaves-1)/2)*w; s=1 if leaves==1 or k==0 else -1                                    # s: side of the lock
        o+=[K.quad(w-.010,h-.016,(x,-.028,h/2-.004),mat=mat),K.box((w-.05,.003,.26),(x,-.0293,.165),'steel'),K.box((.24,.004,.70),(x+s*.20,-.0295,1.46),'alu'),K.quad(.185,.645,(x+s*.20,-.0322,1.46),mat='screen_black')]
        o+=[drum_y([(.026,0),(.026,.006),(0,.006)],'steel',10,(x+s*(w/2-.065),-.028,1.03)),K.tube([(x+s*(w/2-.065),-.028,1.03),(x+s*(w/2-.065),-.078,1.03),(x+s*(w/2-.195),-.078,1.03)],.009,'steel',6,corner=.014,cseg=2),drum_y([(.017,0),(.017,.008),(0,.008)],'steel',8,(x+s*(w/2-.065),-.028,.93))]
        if closer: o+=[K.box((.23,.048,.058),(x-s*(w/2-.19),-.052,h-.060),'alu',.004),K.box((.30,.016,.012),(x-s*(w/2-.36),-.070,h-.018),'alu',rot=(0,0,s*7))]
        o+=[K.cyl(.0085,.10,(x-s*(w/2+.002),-.034,z),'steel',6,caps=False) for z in (.22,1.05,1.86)]
    return o

# ------------------------------------------------------------------ things that hang
def flap_board(m, x, z, r, n):
    """Case of a split-flap board. The engine fills the opening; the back has the doors one services it through."""
    w,h=5.6,1.9; t=h/2+.09; at=(x,0,z); o=[slab(rect(w+.20,h+.20),-.022,.030,'alu_dark',.006,[rect(w+.012,h+.012)]),K.box((w+.18,.27,h+.18),(0,.165,0),'paint_dark',.005)]
    o+=[K.floor_quad(-2.62+.44*k,y,-2.62+.44*k+.36,y+.014,-t-.0008,'void_black',down=True) for k in range(12) for y in (.12,.16,.20)]
    for k in range(5): o.append(K.quad(.007,h+.04,(1.42*(k-2),.3012,0),(0,0,180),'void_black'))
    for k in range(4):
        c=1.42*(k-1.5); o+=[K.quad(.96,.26,(c,.3010,-.52),(0,0,180),'void_black')]+[K.quad(.96,.036,(c,.309,-.63+.037*i),(38,0,180),'paint_dark') for i in range(7)]
        o+=[K.box((.022,.010,.022),(c+s*.62,.305,q),'steel') for s in (-1,1) for q in (.60,-.80)]; o.append(K.quad(.13,.055,(c+.40,.3013,.62),(0,0,180),'alu' if k else 'paint_yellow'))
    # lamps over the top edge, turned back onto the leaves
    o+=[K.box((w-.16,.080,.046),(0,-.33,t+.105),'alu_dark',.004),K.quad(w-.26,.045,(0,-.322,t+.0805),(108,0,0),'em_white')]+[K.box((.022,.44,.016),(q,-.10,t+.105),'alu_dark') for q in (-2.4,-.8,.8,2.4)]+[K.box((.05,.05,.10),(q,.10,t+.05),'alu_dark') for q in (-2.4,-.8,.8,2.4)]
    zc=TIER-z
    for q in (-2.55,-.95,.95,2.55): o+=rod((q,.165,t),zc)
    o.append(K.tube([(.36,.20,t),(.36,.20,t+.10),(.60,.23,t+.32),(.93,.18,t+.55),(.945,.18,zc-.12),(.99,.24,zc)],.0075,'rubber_black',5,corner=.09,cseg=3,caps=False)); o+=[K.box((.030,.030,.007),(.95,.172,q),'plastic_white') for q in (t+.60,(t+zc)/2+.2)]
    m.detail(place(o,at,r)); m.anchor('flipboard',at,r,n=n,w=w,h=h)
    for q in (-1.32,1.32): m.light('accent',out_of(at,r,(q,-.318,t+.076)),(2.6,.045),P_BOARD,(.95,1,.96),(28,0,r))
P_BOARD=15.0
def signs(m):
    """Yellow signs over the four ways out and over the niches, each face written for whoever stands in front of it."""
    way=lambda icon,label,to='ahead',**k:dict(icon=icon,label=label,dir=to,**k); on=[way('plane','All gates'),way('transfer','Transfers')]
    # +x: a box in the throat
    at=(11.24,0,3.47); lamp_box(m,at,90,6.4,.5,.16); m.detail([place(rod((q,.08,.27),1.53),at,90) for q in (-2.6,2.6)])
    m.anchor('way',at,90,w=6.4,h=.5,ways=[way('phone','Telephones','left'),way('info','Information','ahead-left'),way('plane','All gates')]); m.anchor('way',(11.074,0,3.47),-90,w=6.4,h=.5,ways=on)
    # -x: a strip slung under the departure board
    at=(-BOARD_X-.02,0,2.615); lamp_box(m,at,90,5.55,.42,.16); m.detail([place(K.box((.045,.012,.17),(q,y,.30),'steel',.002),at,90) for q in (-2.3,-.8,.8,2.3) for y in (.010,.150)])
    m.anchor('way',at,90,w=5.55,h=.42,ways=on); m.anchor('way',(-BOARD_X-.186,0,2.615),-90,w=5.55,h=.42,ways=[way('meet','Meeting point','left'),way('plane','All gates'),way('info','Information','right')])
    # +-y: on the lintels of the skybridges
    for s in (-1,1):
        at=(0,s*9.52,4.02); r=0 if s>0 else 180; lamp_box(m,at,r,4.8,.5,.13); m.detail([place(K.box((.05,.34,.05),(q,.26,z),'alu_dark'),at,r) for q in (-1.5,1.5) for z in (-.14,.14)])
        m.anchor('way',at,r,w=4.8,h=.5,ways=[way('plane','Next pier',sub='Skybridge, 4 minutes')])
    for c,icon,label in ((230,'info','Information'),(310,'phone','Telephones'),(130,'meet','Meeting point')):
        at=pol(9.74,c,3.78); lamp_box(m,at,c-90,2.5,.42,.13); m.anchor('way',at,c-90,w=2.5,h=.42,ways=[way(icon,label)])
def clock(m):
    """Four-faced lantern clock on a stem. Faces and hands are the engine's; the plates behind them are blank."""
    x,y,_=pol(6.3,140); z=CLOCK_Z; b=.31; o=[K.box((2*b,2*b,.60),(0,0,0),'alu_dark',.035,2)]
    for k in range(4): o.append(K.xform(K.join([drum_y([(.292,-.004),(.292,.016),(.278,.021),(.270,.002)],'chrome',24),disc(.271,-.0025,'laminate_white',24)]),pol(b,90*k-90),(0,0,90*k)))
    o+=[K.lathe([(b*1.30,.300),(b*1.30,.312),(.17,.375),(.060,.405),(.060,.47),(.036,.485)],'alu_dark',4,rot=(0,0,45),sharp=20),K.lathe([(0,-.372),(.052,-.366),(.060,-.350),(.066,-.330),(.20,-.312),(b*1.28,-.300)],'alu_dark',12),K.cyl(.05,.001,(0,0,-.3725),'em_white',12)]
    top=6.75-z; o+=[K.cyl(.022,top-.47,(0,0,.47),'alu_dark',10,caps=False),K.lathe([(.022,1.45),(.034,1.46),(.034,1.52),(.022,1.53)],'chrome',10),K.lathe([(.022,top-.10),(.060,top-.05),(.105,top-.02),(.11,top)],'alu_dark',16)]
    m.detail(place(o,(x,y,z))); m.anchor('clock4',(x,y,z),0,b=b,rad=.27); m.light('accent',(x,y,z-.40),(.10,.10),9,(1,.97,.92))
CLOCK_Z=3.86

# ------------------------------------------------------------------ in the middle of the hall
def benches(m):
    """Four curved benches, walnut on steel, with the axes left open between them. One armrest has been unscrewed, and the bench it
    belonged to is the only one long enough to lie down on."""
    r0,r1,a0,a1=SEATS; z0,z1=.388,.450; wood=[(r0,z1-.010),(r0+.010,z1),(r1-.010,z1),(r1,z1-.010)]; n=12
    for q,(b0,b1) in enumerate(arcs4(a0,a1)):
        m.add(turn(wood[::-1],b0,b1,'wood_walnut',(b1-b0)/n,sharp=25),1.0)
        o=[turn([(r1,z0),(r1,z1-.010)],b0,b1,'wood_walnut',(b1-b0)/n),turn([(r0,z1-.010),(r0,z0)],b0,b1,'wood_walnut',(b1-b0)/n),turn([(r0,z0),(r1,z0)],b0,b1,'paint_dark',(b1-b0)/n)]
        for b,s in ((b0,-1),(b1,1)): o.append(K.from_data([pol(r,b,z) for r,z in ((r0,z0),(r1,z0),(r1,z1-.010),(r1-.010,z1),(r0+.010,z1),(r0,z1-.010))],[[0,1,2,3,4,5][::-s]],'wood_walnut',None,'end',smooth=False))
        for r in (4.935,5.070,5.205): o.append(turn([(r+.0035,z1+.0006),(r-.0035,z1+.0006)],b0,b1,'void_black',(b1-b0)/n))      # joints between the staves
        for k in range(5):
            b=b0+3+(b1-b0-6)*k/4; x,y,_=pol(5.07,b); o+=[K.cyl(.028,z0-.02,(x,y,0),'steel',8,caps=False),K.lathe([(.090,0),(.090,.009),(.028,.014)],'steel',10,(x,y,0)),K.xform(K.box((.44,.05,.016),(0,0,z0-.010),'steel_dark'),(x,y,0),(0,0,b))]
        for k in range(1,4):
            b=b0+3+(b1-b0-6)*k/4; lost=(q,k)==(0,2)
            if lost: o+=[K.xform(disc(.007,0,'void_black',8),pol(r,b,z1+.0008),(-90,0,0)) for r in (4.90,5.24)]
            else: o.append(K.xform(K.sweep([(-.004,-.021),(.004,-.021),(.004,.021),(-.004,.021)],[(-.19,0,z1),(-.19,0,z1+.20),(.19,0,z1+.20),(.19,0,z1)],'steel',.045,2,caps=False),pol(5.07,b),(0,0,b)))
        m.detail(o)
        for k in (0,3): b=b0+3+(b1-b0-6)*(k+.5)/4; m.anchor('seat',pol(5.02,b,z1),b-90,h=z1)
def barrier(m):
    """Velvet rope around three sides of the Machine; its open side is the one it faces."""
    P=[pol(ROPE_R,180+(k-2.5)*ROPE_A) for k in range(6)]
    for k,p in enumerate(P): m.put('stanchion_velvet',p,180+(k-2.5)*ROPE_A+90)
    for k,(p,q) in enumerate(zip(P,P[1:])):
        c=((p[0]+q[0])/2,(p[1]+q[1])/2,0); m.put('rope_velvet',c,180+(k-2)*ROPE_A+90)
        for i in range(1,6): x,y=p[0]+(q[0]-p[0])*i/6,p[1]+(q[1]-p[1])*i/6; m.block(x-.06,y-.06,x+.06,y+.06)
ROPE_R=1.80; ROPE_A=2*math.degrees(math.asin(.75/ROPE_R))
def floor_boxes(m):
    """An open floor socket behind the Machine. Its cord lies on the step, a metre and a half too short. The other boxes are closed."""
    x,y=-2.42,.56; o=[K.box((.20,.014,.006),(x,y+s*.093,.0025),'steel',.001) for s in (-1,1)]+[K.box((.014,.20,.006),(x+s*.093,y,.0025),'steel',.001) for s in (-1,1)]
    o+=[K.floor_quad(x-.086,y-.086,x+.086,y+.086,.0012,'void_black'),K.xform(K.box((.19,.19,.007),(0,.095,0),'steel',.001),(x,y-.102,.007),(97,0,0))]
    for s in (-1,1): o+=[K.box((.066,.070,.003),(x+s*.038,y+.034,.0022),'plastic_grey'),K.lathe([(.021,.0042),(0,.0042)],'void_black',10,(x+s*.038,y+.034,0))]
    m.detail(o); m.detail([K.xform(K.box((.19,.19,.005),(0,0,.0015),'steel'),pol(r,a),(0,0,a)) for r,a in ((7.55,100),(7.3,262),(7.9,340))])

# ------------------------------------------------------------------ the four niches
def staff_corner(m, c=50):
    """Where the building keeps its own things: a locked door, and what one needs in a fire."""
    m.detail(face_on(K.join(door(.86,2.08,2)),12.965,c-3.5)); m.put('exit_box',pol(12.66,c-3.5,HN),c-3.5-90); m.light('accent',pol(12.55,c-3.5,2.98),(.36,.14),1.9,(.25,1,.45),(62,0,c-3.5+90))
    plaque(m,out_of(pol(12.965,c-3.5),c-3.5-90,(-.61,-.043,1.56)),c-3.5-90,.24,.16,dict(look='plain',icon='rest',title='Staff',body=['Nobody else is on duty.']))
    h=[K.box((.74,.21,.84),(0,-.105,0),'paint_red',.010,2),K.quad(.68,.78,(0,-.2112,0),mat='void_black'),K.box((.672,.004,.772),(0,-.2125,0),'paint_red',.0015),drum_y([(.205,.2150),(.205,.2162),(.165,.2162),(.165,.2150)],'paint_white',22,(-.03,0,.06)),drum_y([(.105,.2150),(.105,.2162),(.050,.2162),(.050,.2150)],'paint_white',16,(-.03,0,.06)),K.box((.22,.0014,.040),(.095,-.2155,-.125),'paint_white',rot=(0,0,0)),K.box((.030,.010,.090),(.295,-.219,-.02),'steel',.002)]+[K.box((.012,.012,.07),(-.338,-.214,q),'steel') for q in (-.27,.27)]
    m.detail(face_on(K.join(h),12.97,c+7.4,1.02)); m.put('fire_ext',pol(12.93,c+11.0),c+11.0-90)
    m.detail(face_on(K.join([K.box((.092,.042,.092),(0,-.021,0),'plastic_red',.004),K.quad(.058,.058,(0,-.0428,0),mat='plastic_white'),drum_y([(.013,.0432),(.013,.0445),(0,.0445)],'plastic_black',10)]),12.97,c+3.6,1.40))
    plaque(m,pol(12.95,c+7.4,1.86),c+7.4-90,.42,.42,dict(look='care',icon='exit',title='In a fire',body=['Leave everything.','Somebody will bring it to you.']))
    m.put('planter_snake',pol(11.2,c-ROOM+2.6),c-ROOM)
def meeting_point(m, c=130):
    """A lit advertisement between two palms, and nobody waiting."""
    a=c+3; at=pol(12.84,a,1.62); m.detail(place([slab(rect(1.32,1.92),-.012,.13,'alu',.006,[rect(1.20,1.80)]),K.quad(1.22,1.82,(0,.012,0),mat='laminate_white')]+[K.box((.03,.004,.012),(s*.40,-.012,-.93),'steel_dark') for s in (-1,1)],at,a-90))
    m.anchor('ad_v',at,a-90,w=1.2,h=1.8); m.light('accent',pol(12.80,a,1.62),(1.15,1.75),46,(1,.97,.92),(90,0,a+90)); m.light('accent',pol(12.93,a,2.66),(1.2,.05),7,(1,.97,.92),(180,0,a-90))
    m.put('planter_palm',pol(11.55,c-5.6),c-20); m.put('planter_palm',pol(11.62,c+8.4),c+8.4)
def three(p): return [round(p[0],4),round(p[2],4),round(-p[1],4)]           # a point inside an anchor's own data, in the engine's axes
def phones(m, c=310):
    """Three telephones. The middle receiver has been left hanging, and the light over the right one has failed."""
    a=c-4.667; at=pol(12.93,a); m.put('payphone_bank',at,a-90)
    for q in (-.681,0): m.light('accent',out_of(at,a-90,(q,-.235,1.950)),(.42,.10),11,(1,.97,.90),(0,0,a-90))
    m.anchor('phone',out_of(at,a-90,(0,-.17,1.34)),a-90,hook=three(out_of(at,a-90,(-.078,-.41,.60))),lamp=three(out_of(at,a-90,(-.056,-.1745,1.527))))
    b=c+ROOM; seat=out_of(pol(11.72,b),b,(0,-.44,0)); m.put('seat2_table',seat,b); m.put('cup_paper',out_of(seat,b,(.13,-.06,.4505)),20)
    # There used to be two banks. The wall is paler where the other one hung; its wires end behind three blank plates.
    g=c+4.667
    for k in (-1,0,1):
        m.detail(face_on(K.join([K.box((.13,.006,.13),(0,-.003,0),'steel',.0015)]+[drum_y([(.0055,.006),(.0055,.008),(0,.0085)],'steel_dark',6,(q,0,q)) for q in (-.047,.047)]),12.986,g+3.05*k,1.10))
    m.detail([K.lathe([(.0075,0),(.0075,.016),(0,.017)],'steel_dark',5,pol(12.90,g+k*4.4)) for k in (-1,-.33,.33,1)])
    p=pol(11.75,c+9.3,HN); m.detail([K.lathe([(.086,-.030),(.090,-.006),(.112,-.008),(.112,0)],'paint_white',16,p),disc_down(.087,HN-.028,12,'em_white',p)]); m.light('accent',(p[0],p[1],HN-.034),(.15,.15),9,(1,.96,.88))
    s=c-ROOM; plaque(m,out_of(pol(11.7,s),s+180,(0,-.016,1.62)),s+180,.42,.60,dict(look='info',icon='phone',title='Telephones',body=['If it rings, let it ring.','If it goes on ringing, it is for you.']))
DESK=12.2
def desk(m, c=230):
    """The information desk. Somebody tidied it and left; the chair has been turned to the wall."""
    T=lambda o:face_on(K.join(o) if isinstance(o,list) else o,DESK,c); Y=.35; arc=lambda prof,mat,n=24:K.lathe(prof,mat,n,(0,Y,0),(0,0,-162),arc=144,sharp=30)
    P=lambda ro,al,z=0:(ro*math.sin(math.radians(al)),Y-ro*math.cos(math.radians(al)),z)                      # polar in the desk's own circle; 0 = front
    m.add([T(arc([(1.73,.10),(1.73,1.055)],'wood_walnut')),T(arc([(1.80,1.095),(1.795,1.10),(1.32,1.10)],'stone_dark'))],.8); m.add(T(arc([(1.32,.74),(.90,.74)],'laminate_white')),.5)
    o=[arc([(1.66,0),(1.66,.10),(1.73,.10)],'steel'),arc([(1.73,1.055),(1.80,1.055),(1.80,1.095)],'stone_dark'),arc([(1.32,1.10),(1.32,.74)],'laminate_white'),arc([(.90,.74),(.90,.705)],'laminate_white'),arc([(1.32,.70),(1.32,0)],'laminate_grey',12)]
    for al in (-72,72): o.append(K.xform(K.box((.90,.042,1.055),(1.31,0,.5275),'wood_walnut',.003),(0,Y,0),(0,0,al-90))); o.append(K.xform(K.box((.482,.046,.046),(1.56,0,1.0775),'stone_dark',.003),(0,Y,0),(0,0,al-90)))
    for al in range(-60,61,15): o.append(K.quad(.005,.955,P(1.7315,al,.5775),(0,0,al),'void_black'))
    # bell, card, telephone, monitor
    o+=[K.lathe([(.046,0),(.047,.004),(.044,.012),(.030,.014)],'steel_dark',14,P(1.60,-7,1.10)),K.lathe([(.041,.014),(.0425,.018),(.040,.030),(.030,.040),(.014,.0455),(.0055,.0465),(.0055,.054),(.0085,.055),(.0085,.059),(0,.0605)],'brass',18,P(1.60,-7,1.10),sharp=50)]
    o.append(K.xform(K.box((.21,.003,.150),(0,0,0),'plastic_white',rot=(-14,0,0)),P(1.60,4,1.172),(0,0,4)))
    o+=[K.xform(K.join([K.box((.46,.035,.31),(0,0,.32),'plastic_black',.006),K.quad(.42,.265,(0,.0182,.325),(0,0,180),'screen_black'),K.box((.05,.03,.16),(0,-.01,.10),'plastic_black'),K.box((.22,.17,.012),(0,0,.006),'plastic_black',.003)]),P(1.16,30,.74),(0,0,30)),K.xform(K.box((.42,.14,.018),(0,0,.009),'plastic_grey',.003),P(1.0,14,.74),(0,0,14))]
    o.append(K.xform(K.join([K.box((.17,.20,.040),(0,0,.022),'plastic_black',.006,rot=(7,0,0)),K.box((.050,.205,.034),(-.055,0,.062),'plastic_black',.012,2,rot=(7,0,0)),K.quad(.072,.100,(.032,-.0,.0475),(-83,0,0),'plastic_grey')]),P(1.10,-34,.74),(0,0,146)))
    m.detail(T(o)); m.anchor('screen',out_of(pol(DESK,c),c-90,out_of(P(1.16,30,1.065),30,(0,.020,0))),c-90+30+180,w=.42,h=.265)
    m.detail(T(K.xform(chair(),(.27,-.13,0),(0,0,166)))); at=lambda p:out_of(pol(DESK,c),c-90,p)
    m.anchor('bell',at(P(1.60,-7,1.13)),c-90-7); q=at(out_of(P(1.60,4,1.172),4,(0,-.0022,0))); m.anchor('notice',q,c-90+4,w=.20,h=.142,tilt=-.244,notice=dict(look='plain',icon='info',title='Please ring once',body=['We heard you the first time.']),glow=.5)
    m.put('book_open',at(P(1.52,38,1.10)),c-90+38+12)
    # back wall: five clocks, a run of cupboards, leaflets
    for k,city in enumerate(('London','New York','Tokyo','Sydney','Here')):
        a=c+(2-k)*4.6667; m.detail(face_on(K.join([drum_y([(.190,0),(.190,.040),(.174,.043),(.170,.022)],'alu',20),disc(.171,-.021,'laminate_white',20)]),12.990,a,2.42)); m.anchor('wallclock',pol(12.990-.022,a,2.42),a-90,rad=.17,city=city,plate=[0,-.265]); m.detail(face_on(K.box((.44,.008,.075),(0,-.004,0),'alu_dark'),12.990,a,2.155))
    for k in (-1,0,1): a=c+4.67*k; m.detail(face_on(K.join([K.box((1.02,.40,.78),(0,-.20,.47),'laminate_white',.004),K.box((.98,.36,.08),(0,-.20,.04),'paint_dark'),K.box((1.045,.42,.028),(0,-.205,.874),'stone_dark',.003),K.quad(.006,.76,(0,-.4012,.47),mat='void_black')]+[K.box((.012,.018,.14),(s*.045,-.409,.70),'steel',.003) for s in (-1,1)]),12.93,a))
    for k in range(-2,3): m.light('accent',pol(12.76,c+4.2*k,HN-.012),(.90,.10),P_DESK/5,(1,.98,.93),(-9,0,c+4.2*k+90))                # a slot of light over the wall
    m.detail([turn([(12.72,HN-.001),(12.84,HN-.001)],c-10.5,c+10.5,'em_white',4.2)]+[turn([(r-.012,HN-.034),(r+.012,HN-.034)],c-10.6,c+10.6,'paint_white',4.24) for r in (12.71,12.85)]+[turn([(12.698,HN-.034),(12.698,HN)][::-1],c-10.6,c+10.6,'paint_white',4.24),turn([(12.838,HN),(12.838,HN-.034)],c-10.6,c+10.6,'paint_white',4.24)])
P_DESK=42.0
def chair():
    """Office chair, front towards -y."""
    o=[K.cyl(.026,.24,(0,0,.17),'chrome',8,caps=False),K.cyl(.042,.10,(0,0,.33),'plastic_black',8,caps=False)]
    for k in range(5):
        a=72*k+11; o+=[K.xform(K.box((.29,.044,.030),(.155,0,.092),'plastic_black'),rot=(0,0,a)),K.xform(K.cyl(.028,.046,(0,.023,0),'plastic_black',8,rot=(90,0,0)),pol(.292,a,.028),(0,0,a+33*k))]
    o+=[K.box((.48,.46,.075),(0,0,.468),'fabric_navy',.026,2),K.xform(K.box((.43,.060,.50),(0,0,0),'fabric_navy',.026,2),(0,.245,.86),(-9,0,0)),K.xform(K.box((.055,.014,.40),(0,0,0),'plastic_black'),(0,.262,.60),(-9,0,0))]
    for s in (-1,1): o+=[K.tube([(s*.20,.06,.44),(s*.268,.06,.44),(s*.268,.06,.66)],.012,'plastic_black',5,corner=.03,cseg=2,caps=False),K.box((.050,.24,.026),(s*.268,.0,.672),'plastic_black',.008)]
    return K.join(o)
def directory(m):
    """Free-standing directory. Everything in it is on this level."""
    at=pol(7.95,50); r=-8; m.add(place(K.box((.90,.15,2.06),(0,0,1.07),'laminate_dark',.006),at,r),.5); m.detail(place([K.box((.916,.166,.10),(0,0,2.10),'paint_yellow',.004),K.box((.94,.19,.045),(0,0,.022),'steel',.004)]+[K.box((.012,.158,2.04),(s*.451,0,1.07),'alu',.002) for s in (-1,1)],at,r))
    rows=['Gates|Level 0','Baggage reclaim|Level 0','Duty free|Level 0','Security|Level 0','Meridian Lounge|Level 0','Telephones|Level 0','You are here|Level 0','Home|please ask']
    for s in (-1,1): m.anchor('notice',out_of(at,r,(0,s*.0775,1.24)),r if s<0 else r+180,w=.80,h=1.42,notice=dict(look='log',icon='info',title='Directory',body=rows),glow=.62)

# ------------------------------------------------------------------ the walls one passes without looking
def fittings(m):
    """Service things on the throats and on the walls that end the neighbours' side bays."""
    f=lambda s:0 if s>0 else 180                                                                     # throats run along x: s = side of y
    plaque(m,(10.15,TY-.012,1.62),0,.62,.42,dict(look='slate',icon='plane',title='Terminal \u221E',body=['This stone was laid on the first day of construction.','Construction is continuing.']),.42)
    plaque(m,(-10.35,-TY+.012,1.62),180,.42,.60,dict(look='info',icon='machine',title='Vending',body=['There is one vending machine in this terminal.','It is not out of order.']))
    m.detail([place(louvre(.62,.34),(10.7,-TY+.002,.42),180),place(louvre(.62,.34),(-10.6,TY-.002,.42),0)]); m.detail([place(socket(),p,r) for p,r in (((9.45,TY-.001,.30),0),((-9.6,-TY+.001,.30),180),((-11.2,TY-.001,.30),0))])
    m.detail(place([K.box((.080,.022,.120),(0,-.011,0),'plastic_white',.004),K.quad(.050,.030,(0,-.0225,.022),mat='screen_black'),K.box((.012,.006,.012),(0,-.024,-.030),'plastic_grey')],(9.7,-TY+.001,1.45),180))
    # x = +-11.46: seen from the side bays of the next gates, so they only ever have ordinary lamps on them
    W=11.462; far=lambda s,y,o:place(o,(s*W,y,0),90*s)
    m.detail(far(1,8.72,door(.96,2.10))); m.detail(far(-1,-8.72,door(.96,2.10))); m.put('fountain',(W+.02,-7.9,0),90); m.put('bin_round',(W+.30,-7.25,0),20)
    for s,y,t in ((1,8.72,'Maintenance'),(-1,-8.72,'Linen')): plaque(m,(s*(W+.043),y,1.86),90*s,.20,.10,dict(look='plain',icon='rest',title=t,body=[]),.45)
    plaque(m,(W+.014,-9.6,1.58),90,.60,.86,dict(look='info',icon='cafe',title='Drinking water',body=['The water here is safe to drink.','We checked again after you asked.'])); plaque(m,(-W-.014,8.4,1.58),-90,.84,1.18,dict(look='plain',icon='info',title='About this wall',body=['Behind this wall is a round hall.','If you have come from there, welcome back.']))
    m.detail([far(1,6.35,[K.xform(K.join(louvre(1.10,.50,12)),(0,0,2.72))]),far(-1,10.2,[K.xform(K.join(louvre(1.10,.50,12)),(0,0,2.72))]),far(-1,-6.3,[K.xform(K.join(louvre(.70,.38)),(0,0,.42))])]); m.detail([far(s,y,[K.xform(K.join(socket()),(0,0,.30))]) for s,y in ((1,10.4),(-1,-10.6),(-1,7.1),(1,-6.1))])
    for s in (-1,1): m.detail([K.box((.022,12-TY-.6,.14),(s*(W+.013),q*(TY+12)/2+q*.2,.86),'rubber_grey',.006) for q in (-1,1) if (s,q) not in ((1,1),(-1,-1))])
def people(m):
    """Where somebody might be standing, r = where they look."""
    for x,y,to,k in ((-5.3,-2.9,(-BOARD_X,0),'board'),(-4.9,3.3,(-BOARD_X,0),'board'),(*pol(10.15,232)[:2],pol(12,231),'wall'),(*pol(10.75,131.5)[:2],pol(12.8,133),'wall'),(*pol(7.15,52)[:2],pol(7.95,50),'wall'),(3.3,8.7,(1.2,14),None),(*pol(8.0,327)[:2],(0,0),None)):
        m.anchor('stand',(x,y,0),math.degrees(math.atan2(to[1]-y,to[0]-x))+90,**(dict(look=k) if k else {}))
def left_behind(m):
    """Three stories, any of which may be missing: somebody slept here; somebody waited; somebody is still cleaning."""
    m.put('suitcase_vintage',pol(5.68,58),58+82,1); m.put('shoes_pair',pol(4.62,40),40-90+4,1); m.put('newspaper',pol(5.06,60,.451),22,1); m.put('glasses',pol(5.02,61.5,.484),150,1)
    m.put('cup_paper',pol(4.93,318,.451),0,2); m.put('umbrella_folded',pol(5.62,322),322+82,2); m.put('boardingpass',pol(2.62,300,.001),35,2); m.put('passport',pol(5.12,316.4,.451),70,2)
    m.put('sign_wet',pol(7.35,205),30,3); m.put('cup_tipped',pol(6.75,120),200,3); m.put('toy_plane',pol(1.36,-52,.031),-150,3)

def build():
    m=Module('hub',height=7.6)
    floor(m); drum(m); cornice(m); ceiling(m); oculus(m); concourse(m); bridges(m); facade(m)
    for c,b,s,g in zip(quad4(MID),('laminate_white','plaster_dark','wood_walnut','laminate_grey'),('plaster_white','plaster_dark','plaster_white','laminate_grey'),(None,None,None,'plaster_grey')): niche(m,c,b,s,g)
    # the step the Machine stands on
    m.add(K.lathe([(STEP,0),(STEP,.022),(STEP-.008,.030),(0,.030)],'terrazzo_dark',72),1.0); m.detail(tour([(STEP+.001,.002),(STEP+.004,.022),(STEP-.006,.0315),(STEP-.045,.0315)],'brass'))
    benches(m); barrier(m); floor_boxes(m); flap_board(m,-BOARD_X,3.95,90,0); flap_board(m,BOARD_X,4.55,-90,1); signs(m); clock(m)
    staff_corner(m); meeting_point(m); phones(m); desk(m); directory(m); fittings(m); people(m); left_behind(m)
    A.neighbours(m)
    # the Machine is not here, but its shadow and its glow are
    m.ghost_add(K.box((.88,1.05,1.99),(0,0,.03),'paint_cream',anchor='b')); m.block(-.50,-.58,.50,.58)
    m.light('special',(.55,0,1.10),(1.4,.9),P_GLOW,(1,1,1),(0,-90,0)); m.light('special',(.10,0,2.16),(.7,.9),P_GLOW*.075,(1,1,1),(0,-150,0))
    m.anchor('machine',(0,0,.03),90); m.anchor('portal',(2.84,0,0),90)
    m.extra.update(walk_seed=(4,0),env_pos=[0,1.7,0],probe_grid=dict(nx=13,nz=13,ys=[.3,1.0,1.9,3.0,4.3,5.6,6.5]),glass=dict(rain=1.0,mirror=.8))
    m.extra['views']=[((23.5,0,1.62),(0,0,1.9),24),((11,1.5,1.62),(-6,-1,1.9),16)]
    return m
P_GLOW=300.0
