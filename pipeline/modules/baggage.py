"""Arrivals. Two flat-plate carousels run out through the wall of a low, tiled hall and back into it. On the +y side one still
turns for somebody's open, empty suitcase; on the -y side forty black ones stand two by two and the belt has given up.

A real reclaim belt is a racetrack with a wall across its long axis: the public sees the front straight and half of each bend,
the loaders have the rest. The moving parts (belt, bags, curtains, crystal) live in src/world/rooms/baggage.js, which takes every
dimension it needs from the anchors `belt`, `portal` and `bell` and from extra.cases below."""
import math, random, base64
import bpy, bmesh
import numpy as np
from mathutils import Vector
from kit import arch as A, core as K, proplib as PL
from kit.module import Module

HALF,RAD,TOP=2.80,1.055,.42          # carousel path (props_equipment.LOOP): half length of the straights, radius of the bends, height of the plates
AX,PY,BX=10.28,10.38,5.40            # |y| of the carousel's axis; |y| of the wall across it; half length of that wall
P0,P1,PH=3.27,4.58,1.54              # its two openings: from |x| to |x|, and their height
TILE=2.40                            # tiled up to here, plaster above
COLD=(.78,.95,1.0)                   # the tubes in this hall are of the kind nobody would choose
def R(s): return 0 if s>0 else 180   # turns something that faces -y so that it faces the walkway on side s

# ------------------------------------------------------------------ helpers
def flat(P, F, mat, z=0.0):
    """Horizontal faces from (x,y) points, always looking up, UV = position in metres."""
    a=[P[i] for i in F[0]]; up=sum(p[0]*q[1]-q[0]*p[1] for p,q in zip(a,a[1:]+a[:1]))>0; F=[list(f) if up else list(f)[::-1] for f in F]
    return K.from_data([(x,y,z) for x,y in P],F,mat,[[P[i] for i in f] for f in F],'flat',smooth=False)
def rim(r, n=12, k=1):
    """Front of a racetrack at distance r from the carousel's axis as (x, d), d = metres in front of the axis, from wall to wall."""
    e=-math.asin((PY-AX)/r); L=[(-HALF-r*math.cos(q),r*math.sin(q)) for q in (e+(math.pi/2-e)*i/n for i in range(n+1))]
    return L+[(-HALF+2*HALF*i/k,r) for i in range(1,k)]+[(-x,d) for x,d in L[::-1]]
def band(s, r0, r1, z, mat, n=12, k=1):
    a,b=rim(r0,n,k),rim(r1,n,k); N=len(a); P=[(x,s*(AX-d)) for x,d in a+b]; return flat(P,[[i,i+1,N+i+1,N+i] for i in range(N-1)],mat,z)
def sheet(s, y, outline, mat, holes=()):
    """Upright polygon at |y| facing the walkway, outline and holes in (x, z)."""
    bm=bmesh.new(); es=[]
    for ring in (outline,*holes):
        v=[bm.verts.new((s*x,z,0)) for x,z in ring]; es+=[bm.edges.new((v[i],v[(i+1)%len(v)])) for i in range(len(v))]
    bmesh.ops.triangle_fill(bm,use_beauty=True,use_dissolve=False,edges=es)
    for f in bm.faces:
        if f.normal.z<0: f.normal_flip()
    o=K._from_bm(bm,'sheet',mat,smooth=False); K.xform(o,(0,s*y,0),(90,0,R(s))); return K.uv_box(o)
def rect(x0, z0, x1, z1): return [(x0,z0),(x1,z0),(x1,z1),(x0,z1)]
def drop(o, dead):
    """Delete the faces nobody can ever see: dead(centre, normal) -> bool."""
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[f for f in bm.faces if dead(f.calc_center_median(),f.normal)],context='FACES'); bm.to_mesh(o.data); bm.free(); o.data.update(); return o
def upright(x, y, z0, z1, w, d, mat='steel', bev=.004): return K.box((w,d,z1-z0),(x,y,(z0+z1)/2),mat,bev)

def mend():
    """Welding leaves triangles with two corners in one point in a few packed props, and Blender crashes on those. Drop them here."""
    for n,(p,_) in PL.names().items():
        pack_=PL._packs[p]; I=pack_[n+'.i'].reshape(-1,3); ok=(I[:,0]!=I[:,1])&(I[:,1]!=I[:,2])&(I[:,0]!=I[:,2])
        if not ok.all(): pack_[n+'.i']=I[ok].reshape(-1)

# ------------------------------------------------------------------ the belts
def curtain(s, side, seed, bulge=None):
    """Rubber strips in one opening. bulge = (x0, x1, height, reach): something is standing half way through them."""
    rng=random.Random(seed); out=[]; w=.098; n=int((P1-P0-.02)/.086); y=PY+.075; z1=PH-.02
    for i in range(n):
        x=side*(P0+.01+w/2+(P1-P0-.02-w)*i/(n-1)); z0=TOP+.025+rng.uniform(0,.022); lay=(i%2)*.006; pts=[(z1,0),(1.02,rng.uniform(-.004,.004)),(z0,rng.uniform(-.012,.006))]
        if bulge and bulge[0]-.03<x<bulge[1]+.03: h,o=TOP+bulge[2],bulge[3]; pts=[(z1,0),(h+.02,o*.93),(h-.03,o+.012),(z0+.10,o+.004+rng.uniform(0,.02))]
        V=[(x+q*w/2,s*(y+lay-o),z) for z,o in pts for q in (-1,1)]; F=[[2*k,2*k+2,2*k+3,2*k+1] if s>0 else [2*k,2*k+1,2*k+3,2*k+2] for k in range(len(pts)-1)]
        out.append(K.from_data(V,F,'rubber_grey',[[(V[i_][0]+.31*i,V[i_][2]) for i_ in f] for f in F],'strip',sharp=80))
    return out
def reclaim(m, s, moving):
    """Wall, openings, floor and fittings around one belt."""
    rng=random.Random(5+s); yw=s*PY
    # wall: glazed tile, plaster, and the two notches the belt passes through
    m.add(sheet(s,PY,[(-BX,0),(-P1,0),(-P1,PH),(-P0,PH),(-P0,0),(P0,0),(P0,PH),(P1,PH),(P1,0),(BX,0),(BX,TILE),(-BX,TILE)],'ceramic_white'),.8); m.add(sheet(s,PY,rect(-BX,TILE,BX,A.HS),'plaster_white'),.6)
    m.detail([K.box((2*BX,.012,.022),(0,yw-s*.004,TILE),'alu',.003),K.box((2*BX,.03,.03),(0,yw-s*.012,A.HS-.012),'paint_white')])
    for q in (-1,1):                                                          # returns of the block, corner guards
        L=12-PY-.03; c=(q*BX,s*(PY+L/2)); r=90 if q>0 else -90; m.add(K.quad(L,TILE,(*c,TILE/2),(0,0,r),'ceramic_white'),.5); m.add(K.quad(L,A.HS-TILE,(*c,(A.HS+TILE)/2),(0,0,r),'plaster_white'),.4)
        m.detail([K.box((.012,L,.022),(q*(BX+.004),c[1],TILE),'alu'),K.box((.048,.004,1.26),(q*(BX-.024),yw-s*.002,.70),'steel',.001),K.box((.004,.052,1.26),(q*(BX+.002),yw+s*.022,.70),'steel',.001)])
        for a,b in ((P1+.10,BX),): m.detail(K.box((b-a,.014,.12),(q*(a+b)/2,yw-s*.006,.06),'steel',.002))
        # opening: folded steel frame, hazard edge, black throat
        cx=q*(P0+P1)/2; w=P1-P0; y0=yw+s*.045
        m.detail([upright(q*(P0-.040),y0,.50,PH+.08,.080,.16),upright(q*(P1+.040),y0,0,PH+.08,.080,.16),K.box((w+.004,.16,.085),(cx,y0,PH+.0375),'steel',.004)])
        n=13; h=.034; z=PH+.018
        for i in range(n):
            x0=cx-w/2+w*i/n; V=[(x0,s*(PY-.0362),z),(x0+w/n,s*(PY-.0362),z),(x0+w/n+(.03 if i<n-1 else 0),s*(PY-.0362),z+h),(x0+(.03 if i else 0),s*(PY-.0362),z+h)]
            m.detail(K.from_data(V,[[0,1,2,3] if s>0 else [1,0,3,2]],('paint_yellow','paint_dark')[i%2],None,'hazard',smooth=False))
        X=(cx-w/2-.02,cx+w/2+.02); D=(yw+s*.05,s*11.93); t=lambda a,b,c_,d: K.from_data([a,b,c_,d],[[0,1,2,3],[3,2,1,0]][:1],'void_black',None,'throat',smooth=False)
        box=drop(K.box((w+.04,abs(D[1]-D[0]),PH+.02),(cx,(D[0]+D[1])/2,(PH+.02)/2),'void_black'),lambda c_,n_: n_.y*s<-.9 or n_.z<-.9); box.data.flip_normals(); m.detail(box)
        m.detail(K.box((w-.01,.05,.045),(cx,yw+s*.085,PH-.024),'steel_dark',.004)); m.detail([K.cyl(.007,.006,(cx-w/2+.12+k*(w-.24)/5,yw+s*.0595,PH-.024),'chrome',6,rot=(90,0,0) if s>0 else (-90,0,0)) for k in range(6)])
        if not moving: m.detail(curtain(s,q,30+q))
    if not moving:
        W,H,z,d=2.8,1.4,1.62,.12; m.detail([K.box((W+.09,d,H+.09),(0,yw-s*d/2,z),'alu',.010,2),K.box((W+.01,.006,H+.01),(0,yw-s*(d+.001),z),'laminate_dark')]+[K.cyl(.006,.004,(q*(W/2+.022),yw-s*(d+.001),z+k*(H/2-.12)),'chrome',6,rot=(-90*s,0,0)) for q in (-1,1) for k in (-1,1)])
        m.anchor('ad_h',(0,yw-s*(d+.004),z),R(s),w=W,h=H,id='insurer'); m.light('accent',(0,yw-s*(d+.02),z),(W-.06,H-.06),26,(.93,.97,1.0),(90,0,R(s)))
    # rubber bumper rail between the openings, standing on the island
    m.detail([K.extrude(K.rrect(.032,.10,.014,2),2*(P0-.10),'rubber_black',(-(P0-.10),yw-s*.030,.80),(90,0,90)),K.box((2*(P0-.10),.014,.06),(0,yw-s*.007,.80),'steel')])
    # studded rubber where the trolleys stop, held down by a steel strip
    m.add(band(s,1.50,2.42,.003,'rubber_black',10),.7); m.detail(band(s,2.42,2.445,.0045,'steel',14))
    m.add(line(s,71+s),.45)
    m.put('carousel',(0,s*AX,0),R(s))
    # local control: enclosure, conduit, key switch and one lamp, green or red
    x=s*5.02; e=[K.box((.24,.11,.34),(x,yw-s*.055,1.42),'paint_grey',.008,2),K.box((.20,.006,.30),(x,yw-s*.112,1.42),'paint_grey',.002),K.tube([(x,yw-s*.035,1.58),(x,yw-s*.035,A.HS-.01)],.011,'steel',8)]
    e+=[K.box((.05,.018,.02),(x,yw-s*.012,z),'steel',.002) for z in (1.9,2.7,3.3)]+[K.cyl(.013,.014,(x+.05*s,yw-s*.115,1.36),'chrome',10,.002,rot=(90*s,0,0)),K.box((.003,.012,.016),(x+.05*s,yw-s*.131,1.36),'steel_dark'),K.cyl(.020,.012,(x-.045*s,yw-s*.115,1.36),'plastic_red',12,.003,rot=(90*s,0,0))]
    e+=[K.cyl(.011,.012,(x,yw-s*.115,1.50),'em_green' if moving else 'em_red',10,.003,rot=(90*s,0,0)),K.lathe([(.016,0),(.016,.006),(.011,.006)],'chrome',12,(x,yw-s*.115,1.50),(90*s,0,0))]; m.detail(e)
def line(s, seed):
    """Everybody waits behind the line. Thirty years of toes have eaten it away from the outside, in pairs, always in the same nine places."""
    rng=random.Random(seed); r0,r1=2.60,2.70; G=[rng.random() for _ in range(4096)]
    def noise(x):
        i=math.floor(x); f=x-i; f=f*f*(3-2*f); return G[i&4095]*(1-f)+G[(i+1)&4095]*f                             # 0..1, one bump per unit
    toes=[]
    for k in range(9):
        c=-2.64+.66*k+rng.uniform(-.05,.05); much=1.12-.10*abs(k-3.6)
        for q in (-1,1):
            for _ in range(3): toes.append((c+q*.108+rng.gauss(0,.022),rng.uniform(.036,.062),much*rng.uniform(.030,.084)))    # nobody stands exactly where he stood yesterday
    def edges(x):
        out=.0015+.0045*noise(x*31)+.003*noise(x*140+9)+.012*max(0,noise(x*4.3+70)-.62)/.38; inn=.001+.003*noise(x*23+300)+.0025*noise(x*150+40)+.020*max(0,noise(x*5.1+500)-.74)/.26
        for c,w,d in toes:
            u=abs(x-c)/w
            if u<1: out=max(out,d*(1-u**2.6)**.75*(.80+.28*noise(x*62+c*50)+.14*noise(x*210)))
        return r0+inn,r1-min(out,.0985)
    n=430; L=2*HALF; T=[(-HALF+L*(i+(rng.uniform(-.32,.32) if 0<i<n else 0))/n,) for i in range(n+1)]; T=[(x,*edges(x)) for x, in T]; e=-math.asin((PY-AX)/r1); Q=[e+(math.pi/2-e)*i/26 for i in range(27)]; P=[]; F=[]
    for side in (-1,1):                                                       # round the bends nobody waits: there it is only old
        k=len(P); P+=[(side*(HALF+r*math.cos(q)),r*math.sin(q)) for i,q in enumerate(Q) for r in (r0+.003*noise(i*.9+side*40),r1-.007*noise(i*1.3+side*90))]; F+=[[k+2*i,k+2*i+1,k+2*i+3,k+2*i+2][::-side] for i in range(len(Q)-1)]
    k=len(P); P+=[(x,r) for x,a,b in T for r in (a,b)]; F+=[[k+2*i,k+2*i+1,k+2*i+3,k+2*i+2] for i in range(n) if max(T[i][2]-T[i][1],T[i+1][2]-T[i+1][1])>.006]
    W=[(x,s*(AX-d)) for x,d in P]; o=K.from_data([(x,y,.0016) for x,y in W],F,'paint_yellow',[[W[i] for i in f] for f in F],'line',smooth=False)
    for p in o.data.polygons:
        if p.normal.z<0: p.flip()
    o.data.update(); return o

# ------------------------------------------------------------------ forty black suitcases
def case(low=False):
    """A cabin case like every other cabin case: .35 x .22 x .52 on four wheels, handle up, white tag. Front towards -y."""
    w,d,h,z=.350,.215,.485,.052; zc=z+h/2; B='plastic_black'; out=[K.box((w,d,h),(0,0,zc),B,.030,1 if low else 2)]
    for q in (-1,1):                                                          # pressed ribs front and back: the only thing that says black plastic and not black hole
        for i in range(5):
            x,a,b,e,H=-.112+.056*i,.0165,.0115,.0055,(h-.085)/2; y0,y1=q*(d/2-.0005),q*(d/2+e); V=[(x-a,y0,zc-H),(x+a,y0,zc-H),(x+a,y0,zc+H),(x-a,y0,zc+H),(x-b,y1,zc-H+.008),(x+b,y1,zc-H+.008),(x+b,y1,zc+H-.008),(x-b,y1,zc+H-.008)]
            F=[(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]; F=[f if q<0 else f[::-1] for f in F]; out.append(K.from_data(V,F if not low else F[:1]+F[2:3]+F[4:5],B,[[(V[j][0],V[j][2]) for j in f] for f in (F if not low else F[:1]+F[2:3]+F[4:5])],'rib',smooth=False))
    tube=lambda P,r,mt,n: K.tube(P,r,mt,n,caps=False)
    yh=d/2-.030; top=1.005; g=3 if low else 6
    for q in (-1,1): out+=[tube([(q*.082,yh,z+h-.01),(q*.082,yh,.79)],.0080,'alu',g),tube([(q*.082,yh,.79),(q*.082,yh,top)],.0062,'alu',g)]
    out+=[K.box((.205,.024,.030),(0,yh,top+.006),B,0 if low else .008,1),K.box((.200,.034,.008),(0,yh,z+h+.002),B)]
    if not low:
        out.append(drop(K.box((w+.004,.007,h+.004),(0,-.012,zc),'steel_dark',.031,2),lambda c,n: abs(n.y)>.9))    # zip
        out+=[K.tube([(-.070,-.030,z+h-.002),(-.058,-.030,z+h+.020),(.058,-.030,z+h+.020),(.070,-.030,z+h-.002)],.0075,'rubber_black',5,caps=False)]
        for x in (-1,1):
            for y in (-1,1): out+=[K.cyl(.022,.020,(x*.135-.010,y*.074,.022),'rubber_black',8,rot=(0,90,0)),K.box((.030,.040,.030),(x*.135,y*.074,.040),B)]
        out.append(K.quad(.046,.013,(.0,-d/2-.0062,zc+.150),(0,0,0),'chrome'))
    try:                                                                       # the airline's tag, as printed on every other tag in the building
        import importlib; u=importlib.import_module('kit.props_small').art('bagtag'); tag=lambda *a: K.quad(*a,'decal',u)
    except Exception: tag=lambda *a: K.quad(*a,'paper')
    out+=[tag(.050,.205,(.045,yh-.0165,top-.115),(3,0,0))]+([] if low else [tag(.050,.190,(.047,yh+.0170,top-.107),(-3,0,180)),K.box((.034,.036,.0035),(.046,yh,top+.0225),'paper')])
    o=K.join(out,'case_black'); return drop(o,lambda c,n: n.z<-.9 and c.z<.10)
def spots():
    """Where the cases stand: (x, y, degrees). Two by two along the path, one pair missing its outer half."""
    q=math.asin((PY-AX)/RAD)*RAD; L=2*HALF+math.pi*RAD; n=20; pitch=(L+2*q-.10)/n; out=[]
    for i in range(n):
        u=-q+.05+pitch*(i+.5)
        for t in (.262,-.100):
            if i==12 and t>0: continue                                         # somebody found theirs. Or it is yours, and it has gone round
            a=math.pi*RAD/2                                                    # u: along the visible path from the left-hand opening
            if u<a: g=u/RAD; x,d=-HALF-(RAD+t)*math.cos(g),(RAD+t)*math.sin(g); r=math.degrees(g)-90
            elif u<a+2*HALF: x,d,r=-HALF+u-a,RAD+t,0
            else: g=(u-a-2*HALF)/RAD; x,d=HALF+(RAD+t)*math.sin(g),(RAD+t)*math.cos(g); r=math.degrees(g)
            out.append((-x,-(AX-d),180+r))                                      # turned half round for the -y side
    return out
def pack(o, near):
    """Mesh as base64 for extra.cases: too heavy for the detail budget and not in the prop library, so the room merges it at run time."""
    from export_props import ao
    P,N,T,M,I=K.extract(o); W=[K.xform(K.copy(o),(x,0,0)) for x in near]; gp=[P]+[K.extract(w)[0] for w in W]; gi=[]; n=0
    for g in [o]+W: p,_,_,_,i=K.extract(g); gi.append(i+n); n+=len(p)
    A_=ao(np.concatenate(gp),np.concatenate([N]+[np.tile((0,0,1.),(len(p),1)) for p in gp[1:]]),np.concatenate(gi),.35,True)[:len(P)]
    for w in W: K.delete(w)
    Q=K.to_three(P); S=float(np.abs(Q).max())+1e-6; U=float(np.abs(T).max())+1e-6; e=lambda a: base64.b64encode(a.tobytes()).decode()
    return dict(n=len(P),s=round(S,6),u=round(U,6),p=e(np.round(Q/S*32767).astype('<i2')),q=e(np.round(K.to_three(N)*127).astype('i1')),t=e(np.round(T/U*32767).astype('<i2')),m=e(M.astype('u1')),a=e(np.round(A_*255).astype('u1')),i=e(I.astype('<u2')))

# ------------------------------------------------------------------ lost luggage, customs
def office(m):
    """Counter with a bell, a shutter that stopped a hand's breadth short, and shelves of things that are waiting to be missed."""
    s=1; X0,X1=-11.86,-BX; a,b,z0,z1=-11.25,-7.95,1.09,2.28; y=PY; back=11.93
    m.add(sheet(s,y,rect(X0,0,X1,A.HS),'laminate_white',[rect(a,z0,b,z1)]),.7); A.wall_cross(m,X0,y,12,-1,A.HS,'laminate_white',.4)
    for x in (-10.8,-9.6,-8.4,-7.2,-6.0): m.detail([K.box((.008,.004,z0-.06),(x,y-.001,(z0+.06)/2),'void_black')]+([K.box((.008,.004,A.HS-z1),(x,y-.001,(A.HS+z1)/2),'void_black')] if x<b else [K.box((.008,.004,A.HS-z0+.06),(x,y-.001,(A.HS+z0-.06)/2),'void_black')]))
    m.detail([K.box((X1-X0,.014,.12),((X0+X1)/2,y-.006,.06),'steel',.002),K.box((X1-X0,.03,.03),((X0+X1)/2,y-.012,A.HS-.012),'paint_white')])
    # room behind
    c=(a+b)/2; g0,g1=a-.35,b+.55; L=g1-g0; cx=(g0+g1)/2
    m.add(K.quad(L,2.7,(cx,back,1.35),(0,0,0),'plaster_grey'),.7); m.add(K.floor_quad(g0,y+.02,g1,back,2.62,'acoustic',down=True),.4); m.add(K.floor_quad(g0,y+.02,g1,back,0,'laminate_grey'),.2)
    A.wall_cross(m,g0,y+.01,back,1,2.7,'plaster_grey',.5,False); A.wall_cross(m,g1,y+.01,back,-1,2.7,'plaster_grey',.5,False)
    # window frame, counter, ledge for bags, kick plate
    for x in (a,b): m.detail(upright(x,y+.03,z0,z1,.05,.16,'alu'))
    m.detail([K.box((b-a+.10,.16,.05),(c,y+.03,z1+.02),'alu',.004)])
    m.add(K.box((b-a+.30,.72,.045),(c,y+.02,z0-.005),'laminate_dark',.010,2),.7); m.detail([K.box((b-a+.31,.012,.030),(c,y-.343,z0-.006),'alu',.003)])
    m.detail([K.box((b-a+.1,.012,.52),(c,y-.007,.42),'steel',.003)]+[K.box((.03,.26,.17),(x,y-.13,z0-.115),'steel',.004) for x in (a+.15,c,b-.15)])
    m.detail([K.box((b-a-.3,.30,.030),(c,y-.165,.46),'steel',.004)]+[K.tube([(x,y-.02,.30),(x,y-.27,.445)],.010,'steel',6) for x in (a+.35,c,b-.35)])
    # roller shutter, stopped on the way down
    zs=1.93; n=8
    for i in range(n): z=z1-.02-(z1-zs)*i/n; h=(z1-zs)/n; m.detail(K.extrude([(0,0),(.010,.006),(.012,h*.5),(.010,h-.006),(0,h)],b-a-.06,'steel',(b-.03,y+.075,z-h),(90,0,-90)))
    m.detail([K.box((b-a-.05,.030,.050),(c,y+.070,zs-.018),'alu',.006),K.box((.12,.012,.018),(c,y+.050,zs-.018),'plastic_black',.003)])
    # shelves
    sx0,sx1=a+.02,b-.25; m.detail([K.box((sx1-sx0,.42,.022),((sx0+sx1)/2,back-.23,z),'steel',.003) for z in (.84,1.50,1.95)]+[upright(x,back-.23+q*.19,.0,2.25,.035,.035,'steel_dark') for x in (sx0,(sx0+sx1)/2,sx1) for q in (-1,1)])
    yb=back-.22; put=lambda p,x,z,r=0,k=1.0: m.put(p,(x,yb,z+.012),r,0,k)
    put('briefcase',-10.95,.84,4); put('suitcase_hard',-10.36,.84,-8); put('backpack_floor',-9.50,.84,12); put('suitcase_vintage',-8.72,.84,-3,.94)
    for i in range(7): m.put('umbrella_folded',(-10.55+.012*i,yb-.15+.047*i,1.512),(0,2,-1.5,1,-2,.5,1.5)[i],0,.95)
    put('shoes_pair',-9.55,1.50,-10); put('shoes_pair',-9.22,1.50,6); put('shoes_pair',-8.89,1.50,-4); put('headphones',-8.50,1.50,30); put('duffel',-10.7,1.95,8,.8); put('duffel',-8.9,1.95,-5,.8)
    for x,z in ((-10.95,.84),(-10.36,.84),(-9.50,.84),(-8.72,.84),(-10.55,1.50),(-9.55,1.50),(-9.22,1.50),(-8.89,1.50),(-8.50,1.50),(-10.7,1.95),(-8.9,1.95)): m.detail(K.quad(.085,.050,(x,back-.4455,z-.002),(-8,0,0),'paper'))
    A.troffer(m,cx-.35,11.35,2.62,'on','accent',False); m.light('accent',(cx-.35,11.35,2.58),(1.1,.5),30,COLD)
    # on the counter: a bell, and the place where people put their elbows
    bx,by,bz=-9.02,y-.17,z0+.0175; m.detail([K.lathe([(.046,0),(.046,.006),(.040,.010)],'plastic_black',18,(bx,by,bz)),K.lathe([(.0405,.011),(.0415,.013),(.040,.022),(.033,.036),(.020,.0455),(.0075,.0485)],'brass',22,(bx,by,bz),sharp=70),K.lathe([(.0045,.047),(.0045,.058),(.0085,.060),(.0085,.064),(0,.0655)],'chrome',10,(bx,by,bz))])
    m.anchor('bell',(bx,by,bz+.03),0,verb='Ring for attention'); m.anchor('notice',(-8.36,y-.045,1.375),0,w=.30,h=.40,n=0,notice=dict(look='info',icon='umbrella',title='Lost luggage',body=['Please ring once.','Someone is already on their way.']))
    m.detail([K.box((.32,.024,.42),(-8.36,y-.031,1.375),'plastic_grey',.004),K.box((.34,.09,.012),(-8.36,y-.045,1.118),'plastic_grey',.003)])
    for z in (2.80,): m.detail(K.box((2.34,.10,.36),(c,y-.05,z),'paint_dark',.008,2)); m.anchor('way',(c,y-.1005,z),0,w=2.3,h=.32,ways=[dict(icon='umbrella',label='Lost luggage',dir='ahead')])
    # the hatch for everything that is too big for the belt, with today's delivery
    hx=-6.52; m.put('baggage_hatch',(hx,y,0),0); m.put('toy_plane',(hx+.05,y-.55,.463),24); m.detail(K.box((1.52,.08,.26),(hx,y-.04,1.90),'paint_dark',.006,2)); m.anchor('way',(hx,y-.0805,1.90),0,w=1.48,h=.22,ways=[dict(icon='bag',label='Outsize baggage',dir='ahead')])
    m.put('mug',(-10.42,y+.15,z0+.0175),140); m.put('book_open',(-10.12,y+.12,z0+.0175),12); m.put('camera_dome',(-7.35,y-.35,A.HS))
def customs(m):
    """Green octagon, red square: the two channels as every traveller knows them. Only one of them was given a door."""
    s=1; y=11.96; X0,X1=BX,12.0; m.add(sheet(s,y,rect(X0,0,X1,A.HS),'laminate_white'),.6)
    m.detail([K.box((.008,.004,A.HS),(x,y-.001,A.HS/2),'void_black') for x in (6.0,8.4,9.62,10.84)]+[K.box((X1-X0,.03,.03),((X0+X1)/2,y-.012,A.HS-.012),'paint_white')]+[K.box((b-a,.014,.12),((a+b)/2,y-.006,.06),'steel',.002) for a,b in ((X0,6.21),(8.17,X1))])
    for cx,green in ((7.19,True),(10.10,False)):
        w,h=1.77,2.17; f=[upright(cx+q*(w/2+.05),y-.09,0,h+.46,.10,.20) for q in (-1,1)]+[K.box((w,.20,.05),(cx,y-.09,h+.025),'steel',.004),K.box((w,.12,.36),(cx,y-.07,h+.23),'laminate_dark',.004),K.box((w+.2,.20,.05),(cx,y-.09,h+.435),'steel',.004)]
        f+=[K.box((.104,.204,.10),(cx+q*(w/2+.05),y-.09,.05),'rubber_black',.004) for q in (-1,1)]; m.detail(f); c=(cx-w/2+.22,y-.130,h+.23)
        if green:
            oct_=[(.135*math.cos(math.pi*(k+.5)/4)/math.cos(math.pi/8),.135*math.sin(math.pi*(k+.5)/4)/math.cos(math.pi/8)) for k in range(8)]
            m.detail([K.extrude([(1.10*a,1.10*b) for a,b in oct_],.012,'alu',c,(90,0,0),.002),K.extrude(oct_,.016,'em_green',c,(90,0,0))]); m.light('accent',(cx,y-.35,h+.10),(1.2,.10),9,(.10,1,.34),(28,0,0))
            if PL.has('door_double_steel'): m.put('door_double_steel',(cx,y-.02,0),0)
            else: doors(m,cx,y-.02,w,h)
            m.anchor('way',(cx+.21,y-.1335,h+.23),0,w=1.28,h=.26,ways=[dict(icon='passport',label='Nothing to declare',dir='ahead')])
        else:
            m.detail([K.box((.285,.012,.285),(c[0],c[1]-.004,c[2]),'alu',.002),K.box((.255,.016,.255),(c[0],c[1]-.006,c[2]),'paint_red',.002)]); m.detail(K.box((w,.014,.12),(cx,y-.006,.06),'steel',.002)); m.anchor('way',(cx+.21,y-.1335,h+.23),0,w=1.28,h=.26,glow=.04,ways=[dict(icon='bag',label='Goods to declare',dir='ahead')])
    m.anchor('notice',(8.645,y-.030,1.60),0,w=.46,h=.62,n=1,notice=dict(look='plain',icon='passport',title='Customs',body=['There is nothing to declare.','We have checked on your behalf.'])); m.detail(K.box((.48,.024,.64),(8.645,y-.015,1.60),'alu',.003))
def doors(m, cx, y, w, h):
    """Pair of steel service doors with kick plates, used until the library has its own."""
    f=[]
    for q in (-1,1):
        x=cx+q*w/4; f+=[K.box((w/2-.008,.045,h-.012),(x,y-.022,h/2+.004),'paint_grey',.004),K.box((w/2-.06,.004,.38),(x,y-.047,.24),'steel',.001),K.box((.045,.012,.30),(cx+q*.075,y-.051,1.06),'steel',.004),K.tube([(cx+q*.075,y-.058,.94),(cx+q*.075,y-.095,.95),(cx+q*.075,y-.095,1.17),(cx+q*.075,y-.058,1.18)],.009,'steel',8,.02,3)]
        f+=[K.cyl(.010,.11,(cx+q*(w/2-.006),y-.050,z),'steel',8) for z in (.22,1.03,1.84)]
    f.append(K.box((.006,.05,h),(cx,y-.022,h/2),'void_black')); m.detail(f)

# ------------------------------------------------------------------ ceiling with one tile out of place
def lifted(m, x, y):
    """One tile pushed up and left askew. Above it is not the roof but another ceiling, with its light on."""
    z=A.HS; e=.29; W=1.5; up=4.52
    m.detail([K.box((a,b,.030),(x+dx,y+dy,z-.004),'paint_white') for dx,dy,a,b in ((0,.30,.62,.024),(0,-.30,.62,.024),(.30,0,.024,.58),(-.30,0,.024,.58))])
    m.add(K.box((.594,.594,.016),(x-.33,y+.20,z+.062),'acoustic',rot=(-3.0,3.6,17)),.8)
    m.add(K.floor_quad(x-W,y-W,x+W,y+W,up,'acoustic',down=True),.35)
    for q,r in ((1,0),(-1,180)): m.add(K.quad(2*W,up-z,(x,y+q*W,(z+up)/2),(0,0,r),'plaster_dark'),.15); m.add(K.quad(2*W,up-z,(x+q*W,y,(z+up)/2),(0,0,-90*q),'plaster_dark'),.15)
    A.troffer(m,x+.3,y,up,'on','accent',False); m.light('accent',(x+.3,y,up-.03),(1.1,.5),62,COLD)
    m.detail([K.tube([(x+a,y+b,z),(x+a,y+b,up)],.002,'steel',4) for a,b in ((.31,.31),(-.31,-.31),(.31,-.31),(-.31,.31))]+[K.tube([(x-W,y+.62,4.12),(x+W,y+.62,4.12)],.11,'alu',12)])
def bays(m, s):
    """Acoustic ceilings of one side with their fittings; most of the tubes were taken out years ago."""
    hole=(-8.7,-8.7) if s<0 else None; H=A.HS; ac=lambda x0,y0,x1,y1: m.add(K.floor_quad(x0,min(s*y0,s*y1),x1,max(s*y0,s*y1),H,'acoustic',down=True),.5)
    if hole: x,y=hole[0],-hole[1]; ac(-12,A.CB,x-.3,PY); ac(x+.3,A.CB,12,PY); ac(x-.3,A.CB,x+.3,y-.3); ac(x-.3,y+.3,x+.3,PY); lifted(m,*hole)
    else: ac(-12,A.CB,12,PY)
    if s<0: ac(-12,PY,-BX,12); ac(BX,PY,12,12)
    else: ac(BX,PY,12,11.97)
    on={(-1,7.5):'on',(-1,2.4):'on',(-1,-4.2):'flick',(1,-9.0):'on',(1,8.4):'on'}
    for x in (-9.0,-4.2,2.4,8.4) if s>0 else (-6.6,-4.2,2.4,7.5): A.troffer(m,x,s*(8.1 if s>0 else 8.1),H,on.get((s,x),'off'))
    for x in (-7.2,-1.8,3.6,10.2): m.put(('sprinkler','speaker_ceiling','smoke_detector','sprinkler')[int((x+12)/5)%4],(x,s*(6.6+.6*(int(x)%2)),H))
    for x in (-5.7,.3,6.3): m.put('vent_diffuser',(x,s*6.9,H))

# ------------------------------------------------------------------ the hall
def panels(m, s):
    """The bulkhead is not one endless white band: boards three metres long, slots that breathe out, a flap for the electrician."""
    y=s*(A.CB-.003); q=lambda w,h,x,z,mt,d=0: K.quad(w,h,(x,y-s*d,z),(0,0,R(s)),mt)
    m.detail([q(.009,1.44,x,4.245,'void_black') for x in range(-9,12,3)])
    for x in (-7.5,-1.5,4.5) if s>0 else (-4.5,1.5,7.5): m.detail([K.box((2.36,.016,.19),(x,y-s*.006,3.93),'alu',.003)]+[q(2.30,.036,x,3.93+k*.052,'void_black',.0150) for k in (-1,0,1)])
    x=1.5*s+.2*s; m.detail([q(.616,.616,x,4.36,'void_black',.0006),K.box((.60,.008,.60),(x,y-s*.003,4.36),'paint_white',.002),K.cyl(.012,.004,(x+.24,y-s*.007,4.36),'steel',10,rot=(90*s,0,0))])
def hang(m, x, y, z, w, h, r, d=.14):
    """Housing and two rods for a sign hung from the side ceiling. r as in m.anchor; the anchor plane is the front of the box."""
    q=math.radians(r); n=(math.sin(q),-math.cos(q)); t=(math.cos(q),math.sin(q)); c=(x-n[0]*d/2,y-n[1]*d/2)
    m.detail([K.box((w+.05,d-.004,h+.05),(*c,z),'paint_dark',.010,2,(0,0,r))]+[K.tube([(c[0]+t[0]*k*w*.36,c[1]+t[1]*k*w*.36,z+h/2),(c[0]+t[0]*k*w*.36,c[1]+t[1]*k*w*.36,A.HS)],.008,'steel',6) for k in (-1,1)]+[K.cyl(.028,.012,(c[0]+t[0]*k*w*.36,c[1]+t[1]*k*w*.36,A.HS-.012),'steel',10) for k in (-1,1)])
def floor(m):
    """The hall is older than its belts. A third one once stood in the middle of the walkway; the masons kept its outline. And two covers over the ducts."""
    for r,w,mt in ((1.709,.014,'steel_dark'),(2.42,.008,'brass')):
        L=[(HALF*q+r*math.cos(a),r*math.sin(a)) for q,a0 in ((1,-math.pi/2),(-1,math.pi/2)) for a in (a0+math.pi*i/20 for i in range(21))]; I=[(HALF*q+(r-w)*math.cos(a),(r-w)*math.sin(a)) for q,a0 in ((1,-math.pi/2),(-1,math.pi/2)) for a in (a0+math.pi*i/20 for i in range(21))]; n=len(L)
        m.detail(flat(L+I,[[i,(i+1)%n,n+(i+1)%n,n+i] for i in range(n)],mt,.0014))
    for x,y,a,b in ((-7.55,-2.9,.60,.60),(8.1,3.25,.90,.60)):
        m.detail([K.box((a+.05,.018,.004),(x,y+q*(b/2+.016),.0004),'steel') for q in (-1,1)]+[K.box((.018,b+.05,.004),(x+q*(a/2+.016),y,.0004),'steel') for q in (-1,1)]+[K.box((a+.014,.006,.003),(x,y+q*(b/2+.003),.0002),'void_black') for q in (-1,1)]+[K.box((.006,b+.014,.003),(x+q*(a/2+.003),y,.0002),'void_black') for q in (-1,1)]+[K.cyl(.017,.0024,(x+q*(a/2-.07),y+t*(b/2-.07),0),'brass',12) for q in (-1,1) for t in (-1,1)])
def build():
    mend(); m=Module('baggage'); m.extra['probe_grid']=dict(nx=13,nz=13,ys=[.3,1.1,2.1,3.2,4.6])
    on={(0,4),(1,11)}                                                          # two tubes of thirty-two: the building saves electricity where nobody lands
    A.floor_centre(m); floor(m); A.ceiling_centre(m,off={(l,i) for l in (0,1) for i in range(16)}-on); A.frames(m); A.columns(m)
    for s in (-1,1):
        A.bulkhead(m,s); panels(m,s); m.add(K.floor_quad(-12,min(s*A.CE,s*PY),12,max(s*A.CE,s*PY),0,'terrazzo'),1.0); bays(m,s); reclaim(m,s,s>0)
        for x in range(-9,12,3): e=7.83 if abs(x)<BX else PY; m.detail(K.box((.006,e-A.CE,.003),(x,s*(e+A.CE)/2,.0002),'steel_dark'))   # zinc strips; they show through the paint
        # belt number over each carousel, and one to be read from the walkway
        m.anchor('carousel',(0,s*8.30,2.93),R(s),w=2.0,h=.64,n=3 if s>0 else 4); hang(m,0,s*8.30,2.93,2.0,.64,R(s)); m.light('accent',(0,s*8.28,2.93),(1.9,.55),7,(.72,.86,1.0),(90,0,R(s)))
        for i,x in enumerate((-3.96,-2.64,-.66,1.32,3.30)): m.anchor('stand',(x,s*(7.34-.06*(i%2)),0),180-R(s),look='belt')
    office(m); customs(m)
    # +y floor behind the wall line and the outside faces
    m.add(K.floor_quad(BX,PY,12,11.97,0,'terrazzo'),.7); m.add(K.quad(24,A.HS,(0,11.995,A.HS/2),(0,0,180),'paint_grey'),.08); m.add(K.quad(2*BX,A.HS,(0,-11.995,A.HS/2),(0,0,0),'paint_grey'),.08)
    # -y ends: glass, trolleys, and the ladder
    for x0,x1,b in ((-12,-BX,{}),(BX,12,{1:.45,2:.45})): m.add(K.floor_quad(x0,-12,x1,-PY,0,'terrazzo'),.8); A.window_wall(m,-1,x0,x1,blinds=b)
    for i,x in enumerate((7.05,7.80,8.55,9.30)):
        for k in range((2,1,1,1)[i]): m.put('trolley_row',(x,-10.35+1.135*k,0),180)
    m.detail([K.tube([(x,-11.55,.045),(x,-8.2,.045)],.020,'steel',8) for x in (6.66,7.425,8.175,8.925,9.69)]+[K.cyl(.045,.012,(x,y,0),'steel',12,.003) for x in (6.66,7.425,8.175,8.925,9.69) for y in (-11.45,-8.25)])
    m.put('trolley',(3.05,-7.05,0),148); m.put('trolley',(-6.75,8.05,0),-62)
    m.put('ladder_a',(-8.66,-8.95,0),8); m.put('seat4',(-9.2,-11.05,0),180); m.put('bin_round',(-7.35,-11.2,0),30); m.put('wheelchair',(-6.35,-9.9,0),205)
    m.put('bin_trio',(7.75,5.62,0),0); m.put('fire_ext',(BX+.02,11.2,0),90); m.put('charging_post',(-11.3,-6.5,0),90)
    # signs over the walkway
    m.anchor('way',(0,0,3.75),90,w=6.4,h=.56,two=True,ways=[dict(icon='claim',label='Belt 3',sub='Last bag',to=[0,-1]),dict(icon='claim',label='Belt 4',sub='All bags',to=[0,1]),dict(icon='umbrella',label='Lost luggage',sub='Open',to=[-1,-1])])
    m.anchor('notice',(-1.05,PY-.022,1.62),0,w=.46,h=.62,n=2,notice=dict(look='care',icon='claim',title='Moving belt',body=['Please do not travel on this belt.','It comes back here.'])); m.anchor('notice',(2.35,-PY+.022,1.62),180,w=.46,h=.62,n=3,notice=dict(look='info',icon='bag',title='Many bags look alike',body=['Please take only the one that is yours.']))
    m.detail([K.box((.48,.016,.64),(x,y,1.62),'alu',.003) for x,y in ((-1.05,PY-.0115),(2.35,-PY+.0115))])
    m.anchor('queue',(-9.05,9.62,0),180,n=4); m.anchor('stand',(8.66,10.7,0),180,look='wall'); m.anchor('stand',(-9.6,-9.6,0),0,look='window')
    # what the runtime needs to know about the machinery
    m.anchor('belt',(0,AX,0),0,half=HALF,radius=RAD,top=TOP,wall=round(PY-AX,3),ceiling=A.HS,face=BX,moving=True); m.anchor('belt',(0,-AX,0),180,half=HALF,radius=RAD,top=TOP,wall=round(PY-AX,3),moving=False); m.put('carousel_belt',(0,-AX,0),180)
    for q in (-1,1): m.anchor('portal',(q*(P0+P1)/2,PY+.075,0),0,w=round(P1-P0-.02,3),top=round(PH-.02,3),bottom=TOP+.03,way='out' if q<0 else 'in')
    m.anchor('crystal',(0,AX-RAD-.12,TOP+.25),0,id=0)
    c=case(); lo=case(True); S=spots(); m.ghost_add([K.xform(K.copy(lo),(x,y,TOP),(0,0,r)) for x,y,r in S]); m.extra['cases']=dict(near=pack(c,(-.451,.451)),far=pack(lo,(-.451,.451)),place=[[round(x,4),TOP,round(-y,4),round(math.radians(r),4)] for x,y,r in S]); print('black case',K.tris(c),'/',K.tris(lo),'tris x',len(S))
    for o in (c,lo): K.delete(o)
    # abandoned sets
    m.put('coat_on_seat',(-9.0,-11.05,0),180,1); m.put('newspaper',(-9.75,-11.0,.45),170,1); m.put('backpack_floor',(6.6,6.55,0),150,1)
    m.put('trolley',(-4.35,6.4,0),75,2); m.put('briefcase',(-4.35,6.4,.24),75,2); m.put('umbrella_folded',(1.8,-6.6,0),40,2)
    m.put('sign_wet',(4.9,1.9,0),20,3); m.put('cleaning_cart',(10.9,6.5,0),100,3); m.put('suitcase_soft',(-2.0,6.6,0),190,3)
    A.neighbours(m); A.outside_glow(m,(-1,))
    for d in m.lights:
        if d['group'] in ('own','flick'): d['color']=COLD
    m.extra['views']=[((-11.4,-.6,1.62),(6,3.5,1.3),20),((-2.2,7.2,1.62),(2.4,10.4,.7),20),((3.0,-5.6,1.62),(-2.5,-10.4,.9),20)]
    return m
