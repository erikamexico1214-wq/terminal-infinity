"""The jet bridge behind Gate ∞, standing outside the boarding door of gate_inf.

Module x runs along the tunnel, away from the building: x = -12 is the boarding door, the sill is at x = 11, and past it there is
no aircraft, only a drop of 4.5 m. y = +1 is the left-hand wall of somebody walking out. Three things make 23 m feel longer than
they are, and none of them can be pointed at: every section is a little narrower and lower than the last, the fittings get further
apart, and everything fixed to the walls (rails, joints, frames) runs downhill and leans while the floor stays dead level.

 x: -12 vestibule -9.3 tunnel A -2.6 tunnel B 3.7 tunnel C 9.1 bellows 11.0 sill | 11.9 crystal
"""
import math
from kit import core as K, arch as A
from kit.module import Module

SILL,GROUND=11.0,-4.5
LEAN,FALL=.040,.0105                             # how far things tilt per metre of height, and sink per metre of tunnel
# x0, x1, half width at both ends, ceiling at both ends
SECT=((-12.0,-9.3,1.350,1.350,2.350,2.340),(-9.3,-2.6,1.285,1.235,2.290,2.220),(-2.6,3.7,1.185,1.135,2.180,2.120),(3.7,9.1,1.085,1.040,2.090,2.045))
FITTINGS=(-11.15,-8.70,-5.80,-2.05,2.55); DEAD=8.05     # lamps 2.45, 2.9, 3.75, 4.6 and 5.5 m apart: the next one is always a little further than expected, and the last one does not work
POSTERS=tuple(round(-7.95+2.1*i,3) for i in range(7)); PW,PH,PZ=.80,1.20,1.44
LEFT,RIGHT=1,-1
WIN=(7.72,8.98,1.36,1.94)                         # window of the cab in the right-hand wall: x0, x1, z0, z1
SODIUM=(1,.50,.17); COOL=A.COOL

def lerp(a,b,t): return a+(b-a)*t
def _sect(x):
    for s in SECT:
        if x<=s[1]+1e-9: return s
    return SECT[-1]
def hw(x): s=_sect(x); return lerp(s[2],s[3],(x-s[0])/(s[1]-s[0]))
def hc(x): s=_sect(x); return lerp(s[4],s[5],(x-s[0])/(s[1]-s[0]))
def fall(x): return -FALL*(x+12)
def seg(a,b,step): n=max(1,round((b-a)/step)); return [a+(b-a)*i/n for i in range(n+1)]

def lean(o,k=LEAN):
    """Tilt as if square to a tunnel that runs downhill."""
    for v in o.data.vertices: v.co.x+=k*v.co.z
    o.data.update(); return o
def sheet(V,F,mat,face,uv=None,name='sheet'):
    """Single-sided surface whose faces look along `face`."""
    o=K.from_data(V,F,mat,uv,name,smooth=False); s=sum((p.normal.x*face[0]+p.normal.y*face[1]+p.normal.z*face[2])*p.area for p in o.data.polygons)
    if s<0: o.data.flip_normals(); o.data.update()
    return o
def strip_x(prof,xs,mat,face,name='strip',sharp=30,smooth=True):
    """(y,z) outline per station, prof(x) -> list, joined along x."""
    P=[prof(x) for x in xs]; m=len(P[0]); V=[(x,y,z) for x,p in zip(xs,P) for y,z in p]; L=[0]; F=[]; U=[]
    for a,b in zip(P[0],P[0][1:]): L.append(L[-1]+math.hypot(b[0]-a[0],b[1]-a[1]))
    for i in range(len(xs)-1):
        for k in range(m-1): F.append([i*m+k,(i+1)*m+k,(i+1)*m+k+1,i*m+k+1]); U.append([(xs[i],L[k]),(xs[i+1],L[k]),(xs[i+1],L[k+1]),(xs[i],L[k+1])])
    o=K.from_data(V,F,mat,U,name,smooth=smooth,sharp=sharp); s=sum((p.normal.x*face[0]+p.normal.y*face[1]+p.normal.z*face[2])*p.area for p in o.data.polygons)
    if s<0: o.data.flip_normals(); o.data.update()
    return o

# ------------------------------------------------------------------ the inside
def ribbed(x0,x1,s,mat,z0=.0,pitch=.158,depth=.014,gaps=()):
    """Profiled wall sheet with upright ribs, cut out where something is set into the wall."""
    out=[]; a=x0
    for ga,gb in list(gaps)+[(x1,x1)]:
        b=ga
        if b-a>.05:
            n=max(1,round((b-a)/pitch)); p=(b-a)/n; pts=[]
            for i in range(n): q=a+i*p; pts+=[(q,0),(q+.36*p,0),(q+.50*p,depth),(q+.86*p,depth)]
            pts.append((b,0)); V=[]; F=[]; U=[]
            for x,d in pts: z1=hc(x)+.02; V+=[(x+LEAN*z0,s*(hw(x)-d),z0),(x+LEAN*z1,s*(hw(x)-d),z1)]
            for i in range(len(pts)-1): F.append([2*i,2*i+2,2*i+3,2*i+1]); U.append([(pts[i][0],z0),(pts[i+1][0],z0),(pts[i+1][0],2.3),(pts[i][0],2.3)])
            out.append(sheet(V,F,mat,(0,-s,0),U,'ribs'))
        a=gb
    return out
def slats(x0,x1,s,mat,pitch=.094):
    """Roller curtain of the pivoting part: rounded upright slats."""
    n=round((x1-x0)/pitch); p=(x1-x0)/n; pts=[]
    for i in range(n): q=x0+i*p; pts+=[(q,.0),(q+.16*p,.010),(q+.5*p,.017),(q+.84*p,.010)]
    pts.append((x1,0)); V=[]; F=[]; U=[]
    for x,d in pts: V+=[(x,s*(hw(x)-d),0),(x,s*(hw(x)-d),hc(x)+.02)]
    for i in range(len(pts)-1): F.append([2*i,2*i+2,2*i+3,2*i+1]); U.append([(pts[i][0],0),(pts[i+1][0],0),(pts[i+1][0],2.3),(pts[i][0],2.3)])
    return sheet(V,F,mat,(0,-s,0),U,'slats')
def floor(m,x0,x1,mat,y0=None,y1=None,z=0,dens=1.0,step=.75):
    a=(lambda x:-hw(x)) if y0 is None else (lambda x:y0); b=(lambda x:hw(x)) if y1 is None else (lambda x:y1)
    m.add(strip_x(lambda x:[(a(x),z),(b(x),z)],seg(x0,x1,step),mat,(0,0,1),'floor'),dens)
def ceiling(m,x0,x1,mat='paint_white'):
    m.add(strip_x(lambda x:[(-hw(x),hc(x)),(hw(x),hc(x))],seg(x0,x1,.75),mat,(0,0,-1),'ceiling'),.75)
    for x in seg(x0+.15,x1-.15,1.18)[1:-1]: m.detail(K.box((.030,2*hw(x),.010),(x+LEAN*2.2,0,hc(x)-.004),'alu'))      # joint covers
    for s in (-1,1): m.detail(strip_x(lambda x,s=s:[(s*(hw(x)-.004),hc(x)-.052),(s*(hw(x)-.030),hc(x)-.046),(s*(hw(x)-.052),hc(x)-.004)],seg(x0,x1,1.6),'alu',(0,-s,-1)))

def fitting(m,x,y=0,on=True):
    """Small surface-mounted bulkhead light, 660 mm, one end cap yellowed."""
    z=hc(x); L,W=.66,.170; m.detail([K.box((L,W,.030),(x,y,z-.015),'paint_white',.006),K.box((L-.03,.020,.052),(x,y+W/2-.012,z-.046),'paint_white',.004),K.box((L-.03,.020,.052),(x,y-W/2+.012,z-.046),'paint_white',.004)])
    m.detail([K.box((.036,W,.062),(x+s*(L/2-.012),y,z-.041),'paint_cream' if s>0 else 'paint_white',.005) for s in (-1,1)])
    q=(x-L/2+.030,y-W/2+.024,x+L/2-.030,y+W/2-.024,z-.066); m.detail(A.lens(*q,'em_troffer') if on else A.lens_off(*q))
    if on: m.anchor('fitting',(x,y,z-.07),0,i=FITTINGS.index(x)); m.light('own',(x,0,z-.075),(.58,.115),7.5 if x<-11 else 10,COOL)

def rail_bumper(m,x0,x1,s,z=.42):
    """Rubber crash rail in an aluminium channel."""
    def p(x): y=hw(x)-.012; h=z+fall(x)*.55; return [(s*y,h-.075),(s*(y-.026),h-.075),(s*(y-.028),h-.062)]
    def q(x): y=hw(x)-.012; h=z+fall(x)*.55; return [(s*(y-.026),h-.062),(s*(y-.050),h-.052),(s*(y-.062),h-.026),(s*(y-.062),h+.026),(s*(y-.050),h+.052),(s*(y-.026),h+.062)]
    def r(x): y=hw(x)-.012; h=z+fall(x)*.55; return [(s*(y-.028),h+.062),(s*(y-.026),h+.075),(s*y,h+.075)]
    xs=seg(x0,x1,.8); m.detail([strip_x(p,xs,'alu',(0,-s,-1)),strip_x(q,xs,'rubber_black',(0,-s,0)),strip_x(r,xs,'alu',(0,-s,1))])
    for x in (x0,x1): y=hw(x)-.045; m.detail(K.box((.030,.085,.150),(x,s*y,z+fall(x)*.55),'plastic_black',.010,1))
def handrail(m,x0,x1,s,z=.99):
    zz=lambda x:z+fall(x); y=lambda x:s*(hw(x)-.088); xs=seg(x0,x1,.9)
    m.detail(K.tube([(x0-.0,s*(hw(x0)-.012),zz(x0)-.0),(x0,y(x0),zz(x0))]+[(x,y(x),zz(x)) for x in xs[1:-1]]+[(x1,y(x1),zz(x1)),(x1,s*(hw(x1)-.012),zz(x1))],.0185,'steel',10,.035,3,caps=False))
    for x in seg(x0+.22,x1-.22,1.25): m.detail([K.tube([(x,s*(hw(x)-.012),zz(x)-.060),(x,y(x),zz(x)-.052),(x,y(x),zz(x)-.012)],.0065,'steel',5,.02,1,caps=False),K.cyl(.028,.006,(x,s*(hw(x)-.010),zz(x)-.060),'steel',10,rot=(90*s,0,0))])
def kick(m,x0,x1,s):
    """Scuffed kick plate along the floor with a coved foot."""
    m.detail(strip_x(lambda x:[(s*(hw(x)-.058),.002),(s*(hw(x)-.026),.010),(s*(hw(x)-.017),.030),(s*(hw(x)-.017),.215),(s*(hw(x)-.008),.222)],seg(x0,x1,.8),'steel_dark',(0,-s,.2)))

def portal(m,x0,x1,wi,hi,wo,ho,mat,bev=0,seg_=1):
    """Two posts and a lintel around the passage; wi, hi = clear half width and height."""
    x,d=(x0+x1)/2,x1-x0; m.detail([lean(K.box((d,wo-wi,ho),(x,s*(wi+wo)/2,ho/2),mat,bev,seg_)) for s in (-1,1)]+[lean(K.box((d,2*wi,ho-hi),(x,0,(hi+ho)/2),mat,bev,seg_))])
def frame(m,x):
    """Where one tunnel telescopes into the next: flange, rubber bellows, a channel that sticks out furthest, flange; a chequer plate over the step."""
    a,b=hw(x-.02),hw(x+.02); ha,hb=hc(x-.02),hc(x+.02); w,h=min(a,b)-.052,min(ha,hb)-.050; wo,ho=max(a,b)+.03,max(ha,hb)+.03
    portal(m,x-.200,x-.150,a-.026,ha-.026,wo,ho,'steel_dark',.004); portal(m,x-.150,x-.052,a-.002,ha-.002,wo,ho,'rubber_black'); portal(m,x-.052,x+.040,w,h,wo,ho,'alu',.007,2); portal(m,x+.040,x+.150,b-.002,hb-.002,wo,ho,'rubber_black'); portal(m,x+.150,x+.200,b-.024,hb-.024,wo,ho,'steel_dark',.004)
    for i in range(3): X=x-.133+.030*i; portal(m,X,X+.012,a-.018,ha-.018,wo,ho,'rubber_black')                         # folds of the seal
    for s in (-1,1):
        for z in seg(.16,h-.12,.52): m.detail([lean(K.cyl(.0085,.005,(x+dx,s*(q-.0002),z),'steel',6,rot=(90*s,0,0))) for dx,q in ((-.175,a-.026),(.175,b-.024))])
        for k in range(13):                                                                                                # tape on the edge, half rubbed off where hands go
            z=.10+.135*k
            if (s,k) in ((1,6),(1,7),(-1,8)): continue
            q=s*(w-.0008); m.detail(lean(sheet([(x-.045,q,z),(x+.033,q,z+.055),(x+.033,q,z+.122),(x-.045,q,z+.067)],[[0,1,2,3]],'paint_yellow',(0,-s,0))))
        m.detail(lean(K.box((.076,.003,1.80),(x-.006,s*(w+.0012),.98),'plastic_black')))
    m.detail([lean(K.cyl(.0085,.005,(x-.175,y,ha-.026),'steel',6,rot=(180,0,0))) for y in seg(-a+.18,a-.18,.42)])
    # step plate: two shallow ramps, anti-slip strips, yellow nosings, countersunk screws
    x0,x1,t,w=x-.46,x+.36,.016,w-.004; V=[(X,Y,Z) for Y in (-w,w) for X,Z in ((x0,.001),(x0+.10,t),(x1-.10,t),(x1,.001))]; F=[[i,i+1,i+5,i+4] for i in range(3)]
    m.add(sheet(V,F,'steel_dark',(0,0,1),[[(V[i][0],V[i][1]) for i in f] for f in F],'plate'),.9)
    for q,mt in ((x0+.125,'paint_yellow'),(x1-.125,'paint_yellow')): m.detail(K.box((.036,2*w-.08,.003),(q,0,t+.0012),mt))
    for i in range(6): m.detail(K.box((.030,2*w-.16,.0045),(x0+.21+.08*i,0,t+.002),'rubber_black'))
    for s in (-1,1):
        for q in (x0+.17,x1-.17): m.detail(K.cyl(.009,.0015,(q,s*(w-.035),t),'steel',8))

def poster(m,x,n,lit=True):
    """Slim light box, always the same one."""
    s=RIGHT; y=hw(x)-.016; d=.052; m.detail([K.box((PW+.060,d,.030),(x,s*(y-d/2),PZ+q*(PH/2+.015)),'alu',.004) for q in (-1,1)]+[K.box((.030,d,PH),(x+q*(PW/2+.015),s*(y-d/2),PZ),'alu',.004) for q in (-1,1)])
    m.detail(sheet([(x-PW/2,s*(y-d+.010),PZ-PH/2),(x+PW/2,s*(y-d+.010),PZ-PH/2),(x+PW/2,s*(y-d+.010),PZ+PH/2),(x-PW/2,s*(y-d+.010),PZ+PH/2)],[[0,1,2,3]],'laminate_dark',(0,-s,0)))
    m.anchor('ad_v',(x,s*(y-d+.008),PZ),180,w=PW,h=PH,id='bank',n=n,glow=.24 if lit else .02)
    if lit: m.light('accent',(x,s*(y-d-.02),PZ),(PW*.9,PH*.9),.9,(1,.80,.58),(90,0,0))

def service_door(m,x,s):
    """Way down to the apron for the crew: flush steel door, wired glass, push bar."""
    W2,H=.40,1.93; y=hw(x)-.004; q=lambda d:s*(y-d)
    m.detail([K.box((.055,.060,H+.055),(x+e*(W2+.0275),q(.022),(H+.055)/2),'paint_grey',.005) for e in (-1,1)]+[K.box((2*W2+.11,.060,.055),(x,q(.022),H+.0275),'paint_grey',.005)])
    # leaf around the vision panel
    vx,v0,v1=x+.13,1.12,1.68; w=.085
    for a,b,c,d in ((x-W2+.004,vx-w,.012,H-.006),(vx+w,x+W2-.004,.012,H-.006),(vx-w,vx+w,.012,v0),(vx-w,vx+w,v1,H-.006)): m.detail(K.box((b-a,.030,d-c),((a+b)/2,q(.018),(c+d)/2),'paint_grey'))
    m.detail([K.box((2*w+.05,.010,.025),(vx,q(.036),z),'alu',.003) for z in (v0-.008,v1+.008)]+[K.box((.025,.010,v1-v0+.03),(vx+e*(w+.008),q(.036),(v0+v1)/2),'alu',.003) for e in (-1,1)]+[K.box((2*w,.004,v1-v0),(vx,q(.010),(v0+v1)/2),'screen_black')])
    for i in range(1,5): m.detail(K.box((.0016,.0016,v1-v0),(vx-w+i*2*w/5,q(.0135),(v0+v1)/2),'steel'))
    for i in range(1,14): m.detail(K.box((2*w,.0016,.0016),(vx,q(.0135),v0+i*(v1-v0)/14),'steel'))
    m.detail([K.box((2*W2-.10,.034,.050),(x,q(.075),.985),'steel',.012,2)]+[K.box((.060,.066,.110),(x+e*(W2-.055),q(.060),.985),'plastic_black',.010,2) for e in (-1,1)]+[K.box((2*W2-.06,.003,.26),(x,q(.0345),.155),'steel',.001)]+[K.cyl(.012,.10,(x-W2-.004,q(.030),z),'steel_dark',8) for z in (.22,.96,1.66)])
    m.detail(K.box((.30,.045,.060),(x-.12,q(.055),H-.070),'alu_dark',.008)); m.detail(K.tube([(x-.12,q(.080),H-.045),(x+.16,q(.13),H-.040),(x+.22,q(.052),H-.030)],.007,'alu_dark',6))
    m.add(strip_x(lambda x:[(s*(hw(x)-.001),0),(s*(hw(x)-.001),hc(x)+.02)],seg(x-.60,x+.60,.6),'laminate_grey',(0,-s,0)),.8); m.detail(K.box((2*W2+.13,.018,.030),(x,q(.012),H+.072),'alu',.004))
    m.anchor('notice',(x-.15,q(.0365),1.42),0 if s>0 else 180,w=.26,h=.20,notice=dict(look='plain',icon='info',title='Crew only',body=['Passengers have been down already.']))

def telephone(m,x,s):
    """Emergency telephone in an open yellow hood; the coiled cord has been stretched."""
    y=hw(x)-.016; q=lambda d:s*(y-d); z=1.40
    m.detail([K.box((.250,.012,.360),(x,q(.006),z),'plastic_yellow',.004),K.box((.014,.130,.360),(x-.125,q(.065),z),'plastic_yellow',.005),K.box((.014,.130,.360),(x+.125,q(.065),z),'plastic_yellow',.005),K.box((.264,.136,.014),(x,q(.068),z+.180),'plastic_yellow',.005),K.box((.264,.100,.014),(x,q(.050),z-.180),'plastic_yellow',.005)])
    m.detail([K.box((.205,.050,.250),(x,q(.037),z-.020),'plastic_grey',.012,2),K.box((.052,.030,.030),(x-.045,q(.070),z+.075),'plastic_black',.006,2),K.box((.052,.030,.030),(x-.045,q(.070),z-.085),'plastic_black',.006,2)])
    H=[(x-.045,q(.082),z+.092),(x-.045,q(.112),z+.080),(x-.045,q(.118),z-.005),(x-.045,q(.112),z-.090),(x-.045,q(.082),z-.102)]
    m.detail([K.sweep([(-.013,-.016),(.013,-.016),(.016,0),(.013,.016),(-.013,.016),(-.016,0)],H[1:4],'plastic_red',.03,3),K.cyl(.029,.030,(x-.045,q(.082),z+.083),'plastic_red',14,.007,rot=(90*s,0,0)),K.cyl(.029,.030,(x-.045,q(.082),z-.093),'plastic_red',14,.007,rot=(90*s,0,0))])
    n=96; C=[]
    for i in range(n+1):
        t=i/n; a=t*2*math.pi*19; cy=.100+.012*math.sin(t*math.pi); px=x-.045+.115*t; pz=z-.115-.150*math.sin(t*math.pi)**1.1+.020*t; C.append((px+.0075*math.cos(a),q(cy)+.0075*math.sin(a),pz))
    m.detail(K.tube(C[::1],.0021,'plastic_black',3,caps=False))
    m.detail([K.cyl(.017,.006,(x+.055,q(.062),z+.045),'em_red',12,.002,rot=(90*s,0,0)),K.box((.070,.003,.045),(x+.055,q(.0635),z-.03),'paper'),K.box((.030,.004,.030),(x+.055,q(.064),z+.095),'chrome',.002)]+[K.box((.050,.0025,.003),(x+.055,q(.0635),z-.100-.009*k),'plastic_black') for k in range(4)])
    m.light('accent',(x+.055,q(.085),z+.045),(.03,.03),.02,(1,.05,.02),(-90 if s>0 else 90,0,0)); m.anchor('phone',(x,q(.10),z),0 if s>0 else 180)
    m.anchor('notice',(x,q(.004),z+.36),0 if s>0 else 180,w=.25,h=.26,notice=dict(look='care',icon='phone',title='Emergency',body=['Lift the receiver.','You are already connected.']))

def cab_panel(m,x,s):
    """What the operator steers the tunnel with, switched on for nobody."""
    y=hw(x)-.016; q=lambda d:s*(y-d); z=1.08; m.detail([K.box((.46,.090,.36),(x,q(.045),z),'paint_grey',.012,2),K.box((.40,.004,.30),(x,q(.091),z),'alu',.002)])
    for i,(dx,dz,mt,r) in enumerate(((-.13,.08,'em_green',.011),(-.07,.08,'plastic_black',.011),(-.01,.08,'em_amber',.007),(-.13,.01,'plastic_black',.015),(-.07,.01,'plastic_black',.015),(-.01,.01,'plastic_green',.015),(-.13,-.06,'plastic_black',.015),(-.07,-.06,'plastic_black',.015),(-.01,-.06,'plastic_white',.015))):
        m.detail([K.cyl(r+.004,.006,(x+dx,q(.092),z+dz),'chrome',10,rot=(90*s,0,0)),K.cyl(r,.013,(x+dx,q(.092),z+dz),mt,10,.003,rot=(90*s,0,0),bseg=1),K.box((.036,.0015,.008),(x+dx,q(.0935),z+dz+.028),'plastic_black')])
    m.detail([K.cyl(.036,.006,(x+.115,q(.092),z+.055),'paint_yellow',18,.002,rot=(90*s,0,0)),K.cyl(.014,.022,(x+.115,q(.098),z+.055),'plastic_red',12,rot=(90*s,0,0)),K.cyl(.026,.018,(x+.115,q(.118),z+.055),'plastic_red',18,.006,rot=(90*s,0,0))])
    j=(x+.115,q(.092),z-.075); m.detail([K.cyl(.030,.020,j,'rubber_black',16,.008,r2=.016,rot=(90*s,0,0)),K.tube([j,(x+.115+.012,q(.165),z-.070)],.005,'chrome',8),K.box((.026,.045,.026),(x+.115+.013,q(.180),z-.069),'plastic_black',.010,2)])
    X=WIN[0]-.10; m.detail([K.tube([(x-.20,q(.03),z-dz),(X+dz,q(.03),z-dz),(X+dz,q(.03),hc(X)-.03)],r,'steel',8,.05,3) for dz,r in ((.0,.011),(.045,.008))]+[K.box((.05,.012,.02),(X+.02,q(.012),zz),'steel') for zz in (1.35,1.85)]+[K.box((.21,.002,.297),(X-.28,q(.0165),1.55),'paper'),K.box((.026,.004,.012),(X-.28,q(.019),1.69),'chrome')])
    m.light('accent',(x-.13,q(.13),z+.08),(.03,.03),.05,(.08,1,.2),(-90 if s>0 else 90,0,0))

def cab_window(m):
    """The operator's window, over the panel. From the lounge it is the only lit window in the whole apron."""
    x0,x1,z0,z1=WIN; X=(x0+x1)/2; W=SECT[3][2]+.20; y=lambda x:-hw(x); m.add(strip_x(lambda x:[(y(x)+.002,0),(y(x)+.002,z0)],seg(x0,x1,.42),'laminate_grey',(0,1,0)),1.0); m.add(strip_x(lambda x:[(y(x)+.002,z1),(y(x)+.002,hc(x)+.02)],seg(x0,x1,.42),'laminate_grey',(0,1,0)),1.0)
    yi,yo=-hw(X)+.014,-(W+.012); cy,d=(yi+yo)/2,yi-yo
    m.add([K.box((x1-x0,d,.022),(X,cy,z0-.011),'paint_grey',.004),K.box((x1-x0,d,.022),(X,cy,z1+.011),'paint_grey',.004),K.box((.022,d,z1-z0+.044),(x0-.011,cy,(z0+z1)/2),'paint_grey',.004),K.box((.022,d,z1-z0+.044),(x1+.011,cy,(z0+z1)/2),'paint_grey',.004)],.8)
    m.detail([K.box((x1-x0+.09,.014,.045),(X,yi+.005,z),'alu',.004) for z in (z0-.020,z1+.020)]+[K.box((.045,.014,z1-z0+.085),(x,yi+.005,(z0+z1)/2),'alu',.004) for x in (x0-.022,x1+.022)]+[K.box((x1-x0,.022,.026),(X,yo+.030,z),'rubber_black',.005) for z in (z0+.013,z1-.013)]+[K.box((.026,.022,z1-z0),(x,yo+.030,(z0+z1)/2),'rubber_black',.005) for x in (x0+.013,x1-.013)])
    P=[(x1,yo+.030,z0),(x0,yo+.030,z0),(x0,yo+.030,z1),(x1,yo+.030,z1)]; m.window(K.from_data(P,[[0,1,2,3]],'glass_clear',[[(p[0],p[2]) for p in P]],'pane',smooth=False))
    m.detail([K.tube([(x0+.42,yo+.052,z0+.03),(x0+.60,yo+.046,z0+.30)],.0045,'plastic_black',5),K.box((.016,.010,.36),(x0+.64,yo+.045,z0+.30),'plastic_black')])        # wiper, on the wrong side of the glass
    m.put('cup_paper',(x1-.20,(yi+yo)/2+.02,z0),30)
def repairs(m):
    """Somebody keeps this place going."""
    x,s=5.78,RIGHT; y=s*(hw(x)-.018); o=[K.box((.54,.004,.36),(0,0,0),'alu',.001)]+[K.cyl(.0055,.0035,(dx,-.002,dz),'steel',6,rot=(90,0,0)) for dx,dz in [(-.25+.10*i,q) for i in range(6) for q in (-.16,.16)]+[(q,-.08+.08*i) for i in range(3) for q in (-.25,.25)]]; m.detail([K.xform(K.xform(q,(0,0,0),(0,1.6,180)),(x,y,.92)) for q in o])
    m.detail([K.xform(K.box((.34,.050,.0012),(0,0,0),'plastic_silver'),(x,y,hc(x)-.0095),(0,0,r)) for x,y,r in ((-.93,-.42,4),(-.90,-.52,-3),(-.95,.58,2))])
    # emergency light: the lamp over the last stretch has failed, so this one is on, and its battery is nearly flat
    x,s=4.42,LEFT; y=lambda d:s*(hw(x)-.016-d); m.detail([K.box((.27,.070,.115),(x,y(.035),1.86),'plastic_white',.012,2),K.box((.020,.003,.006),(x+.10,y(.071),1.82),'em_red')])
    for dx,yaw,down,p in ((.075,51,33,5.2),(-.075,-55,40,2.6)):
        o=[K.lathe([(0,-.048),(.022,-.046),(.036,-.030),(.038,.0),(.037,.010),(.027,.004)],'plastic_white',14),K.lathe([(.027,.004),(0,.005)],'em_shelf',14)]; c=(x+dx,y(.082),1.948)
        m.detail([K.xform(q,c,(90+down,0,yaw)) for q in o]+[K.box((.016,.016,.05),(x+dx,y(.060),1.925),'plastic_white')]); f=(math.sin(math.radians(yaw)),-math.cos(math.radians(yaw)))
        m.light('own',(c[0]+.03*f[0],c[1]+.03*f[1],c[2]-.02),(.05,.05),p,(1,.76,.50),(down-90,0,yaw),spread=84)                 # with the lamps: few lights in that group, so it bakes clean
    m.anchor('fitting',(6.3,0,1.9),0,i=len(FITTINGS),fixed=True)                                                         # where its light lies; the runtime never switches this one
    for x,s,z in ((-10.1,LEFT,1.62),(-1.25,RIGHT,1.93)): m.detail([K.box((.12,.030,.12),(x,s*(hw(x)-.030),z),'plastic_grey',.006),K.tube([(x,s*(hw(x)-.024),z+.06),(x,s*(hw(x)-.024),hc(x)-.03)],.0095,'steel',7,caps=False)])

def leak(m,x,y):
    """A stain on the ceiling and a bucket under it. See rooms/jetway.js for which of the two is being filled."""
    z=hc(x); P=lambda r,k,n=26:[(x+r*(1+.16*math.sin(3*a+.7)+.09*math.sin(5*a+k)+.05*math.sin(9*a+2*k))*math.cos(a)*1.35,y+r*(1+.16*math.sin(3*a+.7)+.09*math.sin(5*a+k)+.05*math.sin(9*a+2*k))*math.sin(a)) for a in [2*math.pi*i/n for i in range(n)]]
    for r,k,mt,d in ((.235,1.1,'paint_cream',.0012),(.150,2.0,'paint_cream',.0040)):
        A_,B_=P(r,k),P(r*.955,k); n=len(A_); m.detail(sheet([(a,b,z-d) for a,b in A_+B_],[[i,(i+1)%n,n+(i+1)%n,n+i] for i in range(n)],'fabric_tan',(0,0,-1))); m.detail(sheet([(a,b,z-d) for a,b in B_],[list(range(n))],mt,(0,0,-1)))
    m.detail(K.lathe([(0,.0),(.104,.0),(.108,.006),(.140,.262),(.150,.266),(.150,.276),(.137,.276),(.1275,.190)],'plastic_grey',22,(x,y,.002),(0,0,20))); m.detail(K.lathe([(.129,.0),(0,.0)],'screen_black',22,(x,y,.196)))
    m.detail([K.tube([(x+.150*math.cos(a)*(1 if abs(math.cos(a))>.99 else .98),y-.150*math.sin(a)*.93-.012,.262-.075*math.sin(a)) for a in [math.pi*i/10 for i in range(11)]],.0032,'steel',6,caps=False)]+[K.box((.016,.026,.022),(x+e*.150,y-.004,.256),'plastic_grey',.004) for e in (-1,1)])
    m.block(x-.13,y-.13,x+.13,y+.13)

def bellows(m):
    """The hood that would close around an aircraft: pleated cloth on hoops, a fat rubber lip, and nothing to press it against."""
    def arch(w,h,r=.34,n=5,sag=0):
        P=[(-w,.0),(-w,h*.5),(-w,h-r)]+[(-(w-r)-r*math.cos(math.pi/2*k/n),h-r+r*math.sin(math.pi/2*k/n)) for k in range(1,n+1)]; P+=[(-.33*(w-r),h-sag),(.33*(w-r),h-sag)]; return P+[(-y,z) for y,z in P[:-2]][::-1]
    x0,x1,n=9.1,SILL-.06,11; X=[]; R=[]
    for i in range(2*n+1):
        t=i/(2*n); x=lerp(x0,x1,t); inner=i%2==1; w=lerp(1.075,1.02,t)+(0 if inner else .085); h=lerp(2.075,2.10,t)+(0 if inner else .080); X.append(x); R.append(arch(w,h,.36,5,(.020+.012*math.sin(i*2.1)) if inner else .008))
    k=len(R[0]); V=[(x+LEAN*z*(1-t_),y,z) for x,r,t_ in zip(X,R,[i/(2*n) for i in range(2*n+1)]) for y,z in r]; F=[]; U=[]; L=[0]
    for a,b in zip(R[0],R[0][1:]): L.append(L[-1]+math.dist(a,b))
    for i in range(len(X)-1):
        for j in range(k-1): F.append([i*k+j,(i+1)*k+j,(i+1)*k+j+1,i*k+j+1]); U.append([(i*.13,L[j]),((i+1)*.13,L[j]),((i+1)*.13,L[j+1]),(i*.13,L[j+1])])
    c=lambda p:(0-p.center.y,1.0-p.center.z)
    o=K.from_data(V,F,'fabric_grey',U,'bellows',smooth=True,sharp=25); d=sum((p.normal.y*c(p)[0]+p.normal.z*c(p)[1])*p.area for p in o.data.polygons)
    if d<0: o.data.flip_normals()
    m.add(o,.9); back=K.copy(o); back.data.flip_normals(); back.data.update()
    for v in back.data.vertices: v.co.y*=1.012; v.co.z=v.co.z*1.010 if v.co.z>.1 else v.co.z
    m.add(K.set_mat(back,'rubber_black'),.15)
    lip=[(SILL-.02+LEAN*0,y,z) for y,z in arch(1.10,2.19,.42,6)]; m.detail(K.sweep([(.075*math.cos(a)*(1.0),.085*math.sin(a)) for a in [2*math.pi*i/10 for i in range(10)]],lip,'rubber_black',caps=True,sharp=50))
    for y,z in ((-1.06,.55),(-1.06,1.45),(1.06,.95),(1.06,1.75)): m.detail(K.box((.13,.035,.05),(SILL-.10,y,z),'steel_dark',.004))        # clamps

def sill(m):
    """The edge. Everything in it is ordinary except that it is the last thing."""
    w=1.06; m.add(strip_x(lambda x:[(-hw(9.1)-.02,.0),(hw(9.1)+.02,.0)],seg(9.1,SILL-.30,.45),'steel_dark',(0,0,1)),1.0)
    m.detail([K.box((.012,2*w-.02,.004),(9.1+.45*i,0,.001),'void_black') for i in (1,2,3)]+[K.cyl(.010,.002,(9.18+.45*i,s*(w-.06),0),'steel',8) for i in range(4) for s in (-1,1)])
    m.add(K.box((.30,2*w+.04,.10),(SILL-.15,0,-.046),'rubber_black',.02,3),1.0)
    n=16
    for i in range(n):                                                                                                  # hazard stripes, rubbed out in the middle where people step over
        y=-w+.02+(i+.5)*2*w/n; k=w/n*.92
        if i%2==0 and abs(y+.05)>.16: V=[(SILL-.27,y-k,.0052),(SILL-.27,y,.0052),(SILL-.05,y+k,.0052),(SILL-.05,y,.0052)]; m.detail(sheet(V,[[0,1,2,3]],'paint_yellow',(0,0,1)))
    m.detail(K.box((.028,2*w,.055),(SILL-.012,0,.030),'alu',.006,2))                                                    # toe board: 55 mm between you and the apron
    # eyes for the safety strap: hooked on the right, never fastened on the left
    for s in (-1,1): m.detail([K.box((.012,.055,.10),(SILL-.16,s*(w-.005),1.02),'steel',.003),K.tube([(SILL-.16+.022*math.cos(a),s*(w-.045),1.02+.022*math.sin(a)) for a in [2*math.pi*i/12 for i in range(12)]],.0042,'steel',6,closed=True,caps=False)])
    m.anchor('strap',(SILL-.16,-(w-.045),1.00),0); m.anchor('sill',(SILL,0,0),0,w=2*w,h=2.10)
    m.anchor('notice',(8.93,hw(8.9)-.022,1.52),0,w=.30,h=.40,notice=dict(look='care',icon='info',title='Mind the step',body=['This step is deeper than usual.']))
    m.detail(K.box((.32,.012,.42),(8.93,hw(8.9)-.014,1.52),'paint_white',.002))

def inside(m):
    (v,a,b,c)=SECT; door=(6.55,7.45)
    # ---- floors: the lounge carpet comes along for the first two sections, then rubber
    floor(m,v[0],v[1],'carpet_gate'); floor(m,a[0],a[1],'carpet_gate'); floor(m,b[0],b[1],'rubber_grey'); floor(m,c[0],c[1],'rubber_grey')
    # ---- walls
    for s in (LEFT,RIGHT):
        m.add(slats(v[0],v[1],s,'paint_grey'),.8)
        for t in (a,b): m.add(ribbed(t[0],t[1],s,'laminate_grey'),1.0)
        m.add(ribbed(c[0],c[1],s,'laminate_grey',gaps=[door] if s>0 else [WIN[:2]]),1.0)
        for t in (v,a,b,c):
            x0,x1=t[0]+(.20 if t is not v else .02),t[1]-(.18 if t is not c else .02)
            for p,q in (((x0,door[0]-.01),(door[1]+.01,x1)) if t is c and s>0 else ((x0,x1),)): kick(m,p,q,s); rail_bumper(m,p+.03,q-.03,s)
    for t in SECT: ceiling(m,t[0],t[1],'paint_white' if t is v else 'laminate_white')
    m.detail(strip_x(lambda x:[(-hw(x),.0),(hw(x),.0)],[-12.0,-11.94],'rubber_black',(0,0,1)))
    # ---- collar behind the door frame of the lounge
    for s in (-1,1): m.detail(K.box((.05,.17,2.35),(-11.975,s*1.285,1.175),'paint_grey',.004))
    m.detail(K.box((.05,2.7,.07),(-11.975,0,2.335),'paint_grey',.004))
    for x in (v[1],a[1],b[1]): frame(m,x)
    m.add(K.box((.10,.10,2.12),(c[1]+.02,1.08,1.06),'paint_grey',.01,2),.4); m.add(K.box((.10,.10,2.12),(c[1]+.02,-1.08,1.06),'paint_grey',.01,2),.4); m.add(K.box((.10,2.2,.10),(c[1]+.02,0,2.09),'paint_grey',.01,2),.4)
    # ---- light
    for x in FITTINGS+(DEAD,): fitting(m,x,on=x!=DEAD)
    # conduit from lamp to lamp, saddle clips, a box at each
    for t in SECT:
        x0,x1=t[0]+.1,t[1]-.1; m.detail(K.tube([(x,.20,hc(x)-.014) for x in seg(x0,x1,1.6)],.0095,'steel',7,caps=False)); m.detail([K.box((.018,.036,.006),(x,.20,hc(x)-.006),'steel') for x in seg(x0+.3,x1-.3,1.0)])
    for x in FITTINGS+(DEAD,): m.detail([K.box((.085,.085,.040),(x,.20,hc(x)-.020),'plastic_grey',.006),K.tube([(x,.16,hc(x)-.016),(x,.085,hc(x)-.016)],.008,'steel',6,caps=False)])
    for i,x in enumerate(POSTERS): poster(m,x,i,i<len(POSTERS)-1)
    # ---- the left wall is for safety
    for p,q in ((a[0]+.35,a[1]-.35),(b[0]+.35,b[1]-.32),(c[0]+.35,door[0]-.12),(door[1]+.12,c[1]-.10)): handrail(m,p,q,LEFT)
    service_door(m,7.0,LEFT); telephone(m,5.35,LEFT); cab_window(m); cab_panel(m,8.42,RIGHT); repairs(m); leak(m,6.72,-.70)
    def plate(x,z,w,h,**n): y=hw(x)-.016; m.detail(K.box((w+.02,.006,h+.02),(x,y-.003,z),'paint_white',.001)); m.anchor('notice',(x,y-.0065,z),0,w=w,h=h,notice=n)
    x=-10.55; m.detail(K.box((.44,.010,.32),(x,-(hw(x)-.019),1.58),'paint_white',.001)); m.anchor('notice',(x,-(hw(x)-.0245),1.58),180,w=.42,h=.30,notice=dict(look='info',icon='info',title='About this corridor',body=['This corridor is the same length in both directions.']))
    plate(-7.45,1.56,.30,.42,look='care',icon='exit',title='In case of fire',body=['Leave by the door you came in by.','Do not stop to decide.'])
    m.put('fire_ext',(-6.95,hw(-6.95)-.02,0),0); plate(-6.95,1.52,.20,.20,look='plain',icon='info',title='Extinguisher',body=['For small fires.'])
    plate(-.75,1.58,.30,.42,look='care',icon='meet',title='Assembly point',body=['Please go to the far end and wait to be counted.'])
    plate(2.15,1.56,.42,.30,look='log',icon='clock',title='Last inspected',body=['03:14|here','03:14|further on','03:14|further on'])
    m.put('camera_dome',(6.0,-.52,hc(6.0)),0); m.put('speaker_ceiling',(1.9,.55,hc(1.9)),0); m.put('smoke_detector',(-4.9,-.50,hc(-4.9)),0); m.put('sprinkler',(-7.6,.55,hc(-7.6)),0); m.put('sprinkler',(2.9,-.55,hc(2.9)),0)
    m.detail([K.box((.085,.012,.085),(x,s*(hw(x)-.020),.62),'plastic_white',.003) for x,s in ((-8.6,LEFT),(3.0,LEFT))]+[K.box((.30,.016,.22),(-4.65,hw(-4.65)-.022,.74),'paint_grey',.003)])
    bellows(m); sill(m)

# ------------------------------------------------------------------ the outside, for whoever looks out of a lounge window
def wheel(m,x,y,z,r=.50,w=.30):
    m.detail([K.lathe([(r*.55,0),(r*.92,.01),(r,.06),(r,w-.06),(r*.92,w-.01),(r*.55,w)],'rubber_black',20,(x,y+w/2,z),(90,0,0)),K.lathe([(0,.05),(r*.30,.05),(r*.34,.02),(r*.56,.02),(r*.56,w-.02),(r*.34,w-.02),(r*.30,w-.05),(0,w-.05)],'paint_yellow',16,(x,y+w/2,z),(90,0,0))])
def outside(m):
    for i,(x0,x1,w0,w1,h0,h1) in enumerate(SECT):
        g=.20 if i else .27; xs=seg(x0-(.35 if i else 0),x1,2.2); W=w0+g; zb,zt=(-.34,h0+.20) if i else (-.42,h0+.34)
        box=[(-W,zb),(-W,zt),(-W+.10,zt+.06),(W-.10,zt+.06),(W,zt),(W,zb),(-W,zb)]; mt='paint_dark' if i else 'paint_grey'
        parts=[(xs,box)] if i<3 else [(seg(xs[0],WIN[0],2.2),box),(list(WIN[:2]),[(-W,WIN[3]),(-W,zt),(-W+.10,zt+.06),(W-.10,zt+.06),(W,zt),(W,zb),(-W,zb),(-W,WIN[2])]),([WIN[1],x1],box)]
        for X,P in parts:
            skin=strip_x(lambda x:P,X,mt,(0,0,0))
            if sum((p.normal.y*p.center.y+p.normal.z*(p.center.z-1))*p.area for p in skin.data.polygons)<0: skin.data.flip_normals(); skin.data.update()
            m.add(skin,.13)
        for s in (-1,1):
            for x in seg(xs[0]+.12,x1-.12,.98 if i else .30):
                if i==3 and ((s==RIGHT and WIN[0]-.05<x<WIN[1]+.05) or (s==LEFT and 6.5<x<7.5)): continue
                m.add(K.box((.055,.050,zt-zb-.02),(x,s*(W+.022),(zt+zb)/2),'paint_grey' if i else 'paint_dark'),.10)
            m.add(K.box((x1-xs[0],.06,.10),((x1+xs[0])/2,s*(W+.02),zb+.05),'paint_grey'),.10)
    # end rings close the gap between inner and outer skin
    for x,(wi,hi),(wo,ho) in ((SECT[1][1]+.17,(1.16,2.16),(1.485,2.49)),(SECT[2][1]+.17,(1.06,2.06),(1.385,2.38)),(9.1,(1.04,2.04),(1.285,2.29)),(SECT[0][1]+.17,(1.26,2.26),(1.62,2.69))):
        V=[(x,-wo,-.42),(x,-wi,-.42),(x,-wi,hi),(x,wi,hi),(x,wi,-.42),(x,wo,-.42),(x,wo,ho),(x,-wo,ho)]; m.add(sheet(V,[[0,1,2,7],[7,2,3,6],[3,4,5,6]],'paint_dark',(1,0,0)),.08)
    m.add(sheet([(SILL-.3,-1.06,-.05),(SILL-.3,1.06,-.05),(SILL-.3,1.06,-.34),(SILL-.3,-1.06,-.34)],[[0,1,2,3]],'paint_dark',(1,0,0)),.05); m.add(sheet([(9.1,-1.1,-.34),(SILL-.3,-1.1,-.34),(SILL-.3,1.1,-.34),(9.1,1.1,-.34)],[[0,1,2,3]],'paint_dark',(0,0,-1)),.05)
    for s in (-1,1): m.detail(K.box((SILL-.3-9.1,.05,.36),((SILL-.3+9.1)/2,s*1.10,-.17),'paint_dark'))
    y=SECT[3][2]+.20; m.add(K.box((.80,.03,1.93),(7.0,y+.012,.97),'paint_grey',.004),.3); m.detail([K.box((.06,.05,2.0),(7.0+q*.43,y+.02,.99),'steel_dark') for q in (-1,1)]+[K.box((.92,.05,.06),(7.0,y+.02,1.97),'steel_dark'),K.box((.03,.05,.14),(7.30,y+.045,1.0),'steel',.004)])
    # girders, cable tray on the roof, festoons of cable that let the sections move
    m.detail([K.box((20.6,.14,.20),(-1.4,s*.62,-.46),'paint_grey') for s in (-1,1)]+[K.box((20.2,.26,.05),(-1.6,.75,2.66),'steel_dark')]+[K.box((.05,.34,.05),(x,.75,2.62),'steel_dark') for x in seg(-11,8,2.4)])
    for i in range(7): m.detail(K.catenary((-8.2+1.5*i,-1.02,-.42),(-6.7+1.5*i,-1.02,-.42),.34+.05*math.sin(i*2.3),.028,'rubber_black',8,5))
    # fixed column under the pivot
    m.detail([K.cyl(.42,3.72,(-10.6,0,GROUND+.36),'paint_white',20,caps=False),K.cyl(.62,.36,(-10.6,0,GROUND),'concrete',20,.03),K.box((1.5,1.5,.16),(-10.6,0,-.50),'paint_grey',.01),K.cyl(.424,.30,(-10.6,0,GROUND+1.3),'paint_yellow',20,caps=False)])
    # drive column near the cab: two lifting legs, cross-beam, bogie with a pair of wheels
    x=8.95
    for s in (-1,1): m.detail([K.box((.30,.26,4.15),(x,s*1.56,-1.42),'paint_grey',.012),K.box((.21,.18,1.9),(x,s*1.56,1.35),'steel_dark',.01),K.box((.36,.34,.06),(x,s*1.56,.66),'paint_yellow',.005),K.tube([(x+.20,s*1.60,-3.2),(x+.20,s*1.60,1.6)],.030,'steel',8)])
    m.detail([K.box((.30,3.3,.30),(x,0,-.62),'paint_grey',.012),K.box((.34,3.3,.34),(x,0,-3.30),'paint_grey',.012),K.cyl(.17,.55,(x,0,-3.86),'steel_dark',14),K.box((.95,.62,.28),(x,0,GROUND+.52),'paint_yellow',.03,2)])
    for s in (-1,1): wheel(m,x,s*.55,GROUND+.50)
    # crew stair on the left: landing at the service door, one flight back towards the building
    y0,y1=1.30,2.22; lx0,lx1=6.40,7.62; m.detail([K.box((lx1-lx0,y1-y0,.05),((lx0+lx1)/2,(y0+y1)/2,-.055),'perforated'),K.box((lx1-lx0,.05,.18),((lx0+lx1)/2,y1,-.10),'paint_grey'),K.box((.05,y1-y0,.18),(lx1,(y0+y1)/2,-.10),'paint_grey')])
    n=21; rise=(GROUND+.05)/n*-1; run=.245
    for i in range(1,n): m.detail(K.box((.24,.80,.03),(lx0-run*(i-.5),(y0+y1)/2+.02,-.06-rise*i),'perforated'))
    e=(lx0-run*(n-.2),GROUND+.10)
    for y in (y0+.06,y1-.02):
        m.detail(K.sweep([(-.10,-.02),(.10,-.02),(.10,.02),(-.10,.02)],[(lx0,y,-.10),(e[0],y,e[1])],'paint_grey'));
    m.detail([K.tube([(lx1-.03,y1,-.05),(lx1-.03,y1,1.02),(lx0,y1,1.02),(e[0]+.1,y1,e[1]+1.05),(e[0]+.1,y1,e[1])],.020,'paint_yellow',7,.08,2),K.tube([(lx1-.03,y0+.02,1.02),(lx1-.03,y1,1.02)],.020,'paint_yellow',7),K.tube([(lx1-.03,y1,.50),(lx0,y1,.50),(e[0]+.1,y1,e[1]+.55)],.014,'paint_yellow',6)])
    for i in range(1,6): t=i/6; X=lerp(lx0,e[0]+.1,t); Z=lerp(-.05,e[1],t); m.detail(K.tube([(X,y1,Z),(X,y1,Z+1.04)],.014,'paint_yellow',6,caps=False))
    m.detail([K.box((.24,.10,.16),(7.0,SECT[3][2]+.27,2.10),'paint_dark',.02),K.floor_quad(6.90,SECT[3][2]+.23,7.10,SECT[3][2]+.31,2.018,'em_white',down=True)]); m.light('accent',(7.0,SECT[3][2]+.30,2.00),(.18,.08),13,(1,.94,.82))

def building(m):
    """Rough lounge behind the door, for the light bake of the tunnel: without it the night shines in through the open end."""
    x=-12.03; o=[K.box((.05,9,9),(x,q*5.86,1.5),'paint_dark') for q in (-1,1)]+[K.box((.05,2.8,4),(x,0,z),'paint_dark') for z in (4.36,-2.01)]
    o+=[sheet([(-19,-5,0),(-12,-5,0),(-12,5,0),(-19,5,0)],[[0,1,2,3]],'carpet_gate',(0,0,1)),sheet([(-19,-5,3.5),(-12,-5,3.5),(-12,5,3.5),(-19,5,3.5)],[[0,1,2,3]],'acoustic',(0,0,-1)),K.box((.05,10,3.5),(-19,0,1.75),'plaster_grey')]+[K.box((7,.05,3.5),(-15.5,q*5,1.75),'plaster_grey') for q in (-1,1)]
    m.ghost_add(o)
def ghost(m):
    """The same tunnel, rough, for the light bake of the lounge: placed behind the door, it keeps the night out and lets a little light back."""
    o=[]
    for x0,x1,w0,w1,h0,h1 in SECT:
        for s in (-1,1): o.append(sheet([(x0,s*w0,0),(x1,s*w1,0),(x1,s*w1,h1),(x0,s*w0,h0)],[[0,1,2,3]],'laminate_grey',(0,-s,0)))
        o+=[sheet([(x0,-w0,0),(x1,-w1,0),(x1,w1,0),(x0,w0,0)],[[0,1,2,3]],'rubber_grey',(0,0,1)),sheet([(x0,-w0,h0),(x1,-w1,h1),(x1,w1,h1),(x0,w0,h0)],[[0,1,2,3]],'laminate_white',(0,0,-1))]
        o.append(K.box((x1-x0,2*w0+.4,.10),((x0+x1)/2,0,h0+.3),'paint_dark')); o+=[K.box((x1-x0,.10,h0+.7),((x0+x1)/2,s*(w0+.20),h0/2),'paint_dark') for s in (-1,1)]; o.append(K.box((x1-x0,2*w0+.4,.10),((x0+x1)/2,0,-.35),'paint_dark'))
    for q in o: K.xform(q,(0,24,0),(0,0,90))                       # tunnel x -> lounge y
    m.ghost_add(o)
    for x in FITTINGS: m.light('accent',(0,x+24,hc(x)-.075),(.115,.58),9.5*.8,COOL)

def build():
    m=Module('jetway',axis='jetway',height=2.35); inside(m); outside(m); building(m)
    # ---- light from both ends
    m.light('left',(-11.97,0,1.15),(2.2,2.4),4,COOL,(0,-90,0)); m.light('accent',(-11.97,0,1.30),(1.8,2.2),1.6,(1,.97,.90),(0,-90,0))
    m.light('special',(11.9,0,1.28),(.34,.16),31,(1,1,1),(0,90,0)); m.light('special',(11.9,0,1.28),(.16,.16),7,(1,1,1),(0,155,0)); m.light('special',(11.9,0,1.28),(.16,.16),7,(1,1,1),(0,25,0))
    m.light('accent',(14.5,.8,-2.6),(5,6),26,SODIUM,(0,128,0)); m.light('accent',(13.5,-2,3.0),(4,5),4.5,(.30,.55,.80),(0,62,0)); m.light('flash',(18,0,3.0),(9,9),900,(.72,.82,1.0),(0,82,0))
    d=(26-10.4,9.5+.1,7.2-1.0); m.light('accent',(26,9.5,7.2),(1.1,1.1),800,SODIUM,(math.degrees(math.atan2(math.hypot(d[0],d[1]),d[2])),0,math.degrees(math.atan2(d[1],d[0]))+90))         # one mast finds its way in and lies on the right-hand wall
    for s in (-1,1): m.light('accent',(0,s*11.5,-1.0),(22,4),230,SODIUM,(s*-100,0,0)); m.light('flash',(0,s*11.5,5),(22,6),1500,(.72,.82,1.0),(s*-65,0,0))
    m.anchor('crystal',(11.9,0,1.28),90,id=4)
    for x,y in ((1.2,-.52),(-4.95,.60),(6.0,-.46)): m.anchor('stand',(x,y,0),90)
    # ---- left behind
    m.put('boardingpass',(9.75,.42,.002),63); m.put('umbrella_folded',(8.72,.86,0),12,1); m.put('suitcase_vintage',(2.95,.72,0),4,2); m.put('cup_paper',(5.95,-.80,0),40,3); m.put('newspaper',(-10.4,-.98,.002),71,3)
    m.block(-12,1.36,12,12); m.block(-12,-12,12,-1.36); m.block(SILL,-1.4,12,1.4)
    m.extra.update(closed=True,env_pos=[-1.6,1.30,0],walk_seed=(-11,0),probe_grid=dict(nx=25,nz=25,ys=[-3.0,-.75,.25,.95,1.55,2.0]),views=[((-11.6,.1,1.62),(11,-.05,1.35),18),((6.0,.1,1.62),(12,0,1.35),20)])
    return m
