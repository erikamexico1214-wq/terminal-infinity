"""Security: the concourse runs into a checkpoint. Everything is switched on, wiped down and in its place, and nobody is there.

The cell keeps the standard portals at x = +-12 and then drops to a 3.5 m ceiling with ten unbroken tube lines: hard, even,
shadowless light, the one place in the building that is too bright and where no tube fails. Three lanes run along x. A line of
glass at x = -.5 closes the hall from wall to wall; three arches and one wide gate are the only ways through.

   y  9.0  ------------- staff door, one-way window -------------
      4.4  lane 3    trays - tables - rollers - scanner - rollers      operators sit on the +y side of their lane
      3.0  arch 3
      0.0  lane 2    crystal 3 lies in this tunnel
     -1.4  arch 2
     -4.4  lane 1
     -5.8  arch 1
     -7.5  wide gate, standing open
     -9.0  ------------- search booth with a curtain -------------
           x -12 landside ............ -.5 ............ airside +12

What moves (belts, trays, monitor pictures, the lights of the arches, the crystal) lives in src/world/rooms/security.js and finds
its places through the anchors written at the end of this file."""
import math
from kit import arch as A, core as K
from kit.module import Module

HL=10.5                                         # the low, bright hall is 21 m long ...
YW=9.0                                          # ... and 18 m wide
XI,XO=11.72,11.86                               # inner and outer face of the walls that close the neighbours' side bays
LANES=(-4.4,0.0,4.4); ARCHES=(-5.8,-1.4,3.0)
XB=-.5                                          # the line of glass
GATE=(-8.12,-6.88)                              # clear opening of the wide gate
ROWS=(.9,2.7,4.5,6.3,8.1); P_SEG=46.0           # tube lines at +-y, watts per 1.5 m segment
WHITE=(.92,1.0,.985)                            # a shade colder than everywhere else
DADO=1.04
TABLE=(7.35,0.0)                                # surrendered things, on the axis of the hall

def put(m, parts, loc=(0,0,0), r=0.0):
    """A small built-in thing, modelled around the origin with its front towards -y."""
    m.detail(K.xform(K.join(parts if isinstance(parts,list) else [parts]),loc,(0,0,r)))
def tape(m, x0, y0, x1, y1, mat='paint_yellow', z=.003):
    m.detail(K.floor_quad(min(x0,x1),min(y0,y1),max(x0,x1),max(y0,y1),z,mat))

def bar(size, loc, mat, c=.004, step=1.8, open_=''):
    """Like K.box, for long things. Light and occlusion are stored per vertex, so a plain box that touches the floor and the ceiling
    is dark all the way up; this one has rings of vertices near its ends and every `step` metres. c: chamfer. No end caps."""
    ax=max(range(3),key=lambda i:size[i]); u,v=((1,2),(2,0),(0,1))[ax]; a,b,L=size[u]/2,size[v]/2,size[ax]; e=min(.12,L*.2); n=max(1,round((L-2*e)/step))
    P=[(a,-b+c),(a,b-c),(a-c,b),(-a+c,b),(-a,b-c),(-a,-b+c),(-a+c,-b),(a-c,-b)] if c else [(a,-b),(a,b),(-a,b),(-a,-b)]; k=len(P); T=[0,e]+[e+(L-2*e)*i/n for i in range(1,n)]+[L-e,L]; V=[]; F=[]; U=[]; arc=[0]
    for i in range(k): arc.append(arc[-1]+math.dist(P[i],P[(i+1)%k]))
    for t in T:
        for q in P: w=[0,0,0]; w[ax]=t-L/2+loc[ax]; w[u]=q[0]+loc[u]; w[v]=q[1]+loc[v]; V.append(tuple(w))
    for j in range(len(T)-1):
        for i in range(k): F.append([j*k+i,j*k+(i+1)%k,(j+1)*k+(i+1)%k,(j+1)*k+i]); U.append([(T[j],arc[i]),(T[j],arc[i+1]),(T[j+1],arc[i+1]),(T[j+1],arc[i])])
    return K.from_data(V,F,mat,U,'bar',smooth=bool(c),sharp=50)
def strip(L, section, mat, step=2.4):
    """Moulding along x on a wall that faces -y. section: (y,z) from the lower back edge round the front to the upper back edge."""
    e=.12; n=max(1,round((L-2*e)/step)); T=[0,e]+[e+(L-2*e)*i/n for i in range(1,n)]+[L-e,L]; k=len(section); arc=[0]
    for a,b in zip(section,section[1:]): arc.append(arc[-1]+math.dist(a,b))
    V=[(t-L/2,y,z) for t in T for y,z in section]; F=[]; U=[]
    for j in range(len(T)-1):
        for i in range(k-1): F.append([j*k+i,(j+1)*k+i,(j+1)*k+i+1,j*k+i+1]); U.append([(T[j],arc[i]),(T[j+1],arc[i]),(T[j+1],arc[i+1]),(T[j],arc[i+1])])
    return K.from_data(V,F,mat,U,'strip',smooth=False)
def flat(d, z0, z1): return [(0,z0),(-d,z0),(-d,z1),(0,z1)]

# ------------------------------------------------------------------ the box
def tubes(m, y):
    """One line of fourteen fittings without a gap: white sides, a lip round the lens, a narrow plate at every joint."""
    z=A.HS; X=[-HL+A.SEG*i for i in range(15)]; V=[]; F=[]; U=[]
    for s in (-1,1):
        S=[(y+s*.067,z-.054),(y+s*.070,z-.077),(y+s*.090,z-.077),(y+s*.093,z)]; b=len(V); V+=[(x,a,c) for x in X for a,c in S]
        for j in range(14):
            for i in range(3): f=[b+j*4+i,b+(j+1)*4+i,b+(j+1)*4+i+1,b+j*4+i+1]; f=f if s<0 else f[::-1]; F.append(f); U.append([(V[q][0],V[q][1]+V[q][2]) for q in f])
    for x in X: a,b=max(-HL,x-.02),min(HL,x+.02); q=len(V); V+=[(a,y-.068,z-.0545),(b,y-.068,z-.0545),(b,y+.068,z-.0545),(a,y+.068,z-.0545)]; F.append([q,q+3,q+2,q+1]); U.append([(V[i][0],V[i][1]) for i in F[-1]])
    m.detail(K.from_data(V,F,'paint_white',U,'housing',smooth=False))
    for i in range(14): A.luminaire(m,-HL+A.SEG*(i+.5),y,z,light=False)
    m.light('own',(0,y,z-.06),(2*HL-.06,.136),14*P_SEG,WHITE)
def hall(m):
    A.floor_centre(m); A.frames(m); A.columns(m)
    for s in (-1,1):
        m.add(K.floor_quad(-XO,min(s*A.CE,s*YW),XO,max(s*A.CE,s*YW),0,'terrazzo'),1.0)
        for x in range(-9,12,3): m.detail(K.box((.006,YW-A.CE,.003),(x,s*(A.CE+YW)/2,.0002),'steel_dark'))
        m.detail(K.box((2*XI,.006,.003),(0,s*6.95,.0002),'steel_dark'))
        m.add(K.quad(24,A.HS+.3,(0,s*11.99,(A.HS+.3)/2),(0,0,180 if s>0 else 0),'paint_dark'),.12)          # seen from the apron and from the neighbours' windows
        for q in (-1,1):
            a,b=sorted((q*HL,q*12)); A.bulkhead(m,s,a,b)
            m.add(K.floor_quad(min(q*HL,q*XI),min(s*A.CB,s*YW),max(q*HL,q*XI),max(s*A.CB,s*YW),A.HS,'acoustic',down=True),.45)
            a,b=sorted((q*XO,q*12)); A.floor_side(m,s,a,b,grille=False); m.add(K.floor_quad(a,min(s*5.6,s*12),b,max(s*5.6,s*12),A.HS,'acoustic',down=True),.2)
    for q in (-1,1):                                                                   # standard height for a metre and a half, then the ceiling comes down
        a,b=sorted((q*HL,q*12)); A.ceiling_centre(m,a,b)
        m.add(K.quad(2*A.CB,A.HC-A.HS,(q*HL,0,(A.HC+A.HS)/2),(0,0,90*q),'plaster_white'),.6)
        m.detail([bar((.05,2*YW,.05),(q*(HL+.01),0,A.HS+.005),'alu'),K.box((.012,2*A.CB,.02),(q*(HL+.006),0,A.HC-.012),'void_black')])
    m.add(K.floor_quad(-HL,-YW,HL,YW,A.HS,'acoustic',down=True),.6)
    for r in ROWS: tubes(m,-r); tubes(m,r)

def skin(m, L, loc, r, dens=.8, start=0.0):
    """Two-tone laminate wall, L wide, centred on loc (floor level), facing -y before the turn r. start: phase of the 1.2 m panels."""
    x,y=loc; at=lambda o: K.xform(o,(x,y,0),(0,0,r))
    m.add(at(K.quad(L,DADO,(0,0,DADO/2),(0,0,0),'laminate_grey')),dens); m.add(at(K.quad(L,A.HS-DADO,(0,0,(A.HS+DADO)/2),(0,0,0),'laminate_white')),dens)
    p=[strip(L,flat(.014,0,.12),'steel'),strip(L,flat(.018,DADO-.022,DADO+.022),'alu'),K.quad(L,.010,(0,-.002,2.26),(0,0,0),'void_black'),strip(L,flat(.016,A.HS-.022,A.HS),'alu'),strip(L,[(-.004,.295),(-.034,.300),(-.040,.312),(-.040,.368),(-.034,.380),(-.004,.385)],'steel')]
    k=-L/2+start
    while k<L/2-.15:
        if k>-L/2+.15: p.append(K.quad(.009,A.HS-.14,(k,-.002,(A.HS+.12)/2),(0,0,0),'void_black'))
        k+=1.2
    m.detail(at(K.join(p)))
def walls(m):
    b0,b1=4.2,6.0; W=2*XI
    skin(m,W,(0,YW),0,start=.52)
    skin(m,b0+XI,((b0-XI)/2,-YW),180,start=.52); skin(m,XI-b1,((XI+b1)/2,-YW),180,start=.52)
    m.add(K.quad(b1-b0,A.HS-2.45,((b0+b1)/2,-YW,(A.HS+2.45)/2),(0,0,180),'laminate_white'),.6)
    for q in (-1,1):
        for s in (-1,1):
            y0,y1=s*5.7,s*YW; skin(m,YW-5.7,(q*XI,(y0+y1)/2),-90*q,.6,.45)                          # inner face looks into the hall
            A.wall_cross(m,q*XO,s*5.7,s*12,q,mat='laminate_white',dens=.45)                         # outer face belongs to the hall next door
            for y in (6.9,8.1,9.3,10.5,11.7): m.detail(K.box((.004,.007,A.HS-.32),(q*(XO+.001),s*y,(A.HS-.32)/2+.12),'void_black'))
            m.detail(bar((.05,.05,A.HS-.2),(q*(XI-.012),s*5.72,(A.HS-.2)/2),'steel',.006))

# ------------------------------------------------------------------ glass
H=2.0
def pane(m, x0, y0, x1, y1, z0=.09, z1=H-.03):
    L=math.hypot(x1-x0,y1-y0); v=[(x0,y0,z0),(x1,y1,z0),(x1,y1,z1),(x0,y0,z1)]; m.window(K.from_data(v,[[0,1,2,3]],'glass_clear',[[(0,z0),(L,z0),(L,z1),(0,z1)]],'pane',smooth=False))
def post(m, x, y, h=H+.02):
    m.detail([bar((.05,.05,h),(x,y,h/2),'steel',.006),K.quad(.05,.05,(x,y,h),(-90,0,0),'steel'),K.box((.12,.12,.012),(x,y,.006),'steel')])
def dots(m, x, y0, y1, z=(1.02,1.50)):
    """Rows of small frosted squares, so that nobody walks into the glass. One square is missing."""
    n=max(1,int((y1-y0)/.15)); a=(y0+y1)/2-(n-1)*.075; V=[]; F=[]
    for q in (-1,1):
        for zz in z:
            for i in range(n):
                if i==3 and zz>1.2 and n>9: continue
                y=a+i*.15; k=len(V); d=x+q*.004; V+=[(d,y-.016,zz-.016),(d,y+.016,zz-.016),(d,y+.016,zz+.016),(d,y-.016,zz+.016)]; F.append([k,k+1,k+2,k+3] if q>0 else [k+3,k+2,k+1,k])
    if F: m.detail(K.from_data(V,F,'paint_white',None,'dots',smooth=False))
def screen(m, y0, y1, bays=1, ends=(True,True)):
    """Fixed glass in the line x = XB, held by a steel shoe and posts."""
    L=(y1-y0)/bays; c=(y0+y1)/2; m.block(XB-.05,y0,XB+.05,y1)
    m.detail([bar((.06,y1-y0,.09),(XB,c,.045),'steel',.005),bar((.028,y1-y0,.022),(XB,c,H-.02),'steel',.003)])
    for i in range(bays+1):
        if ends[0] or i:
            if ends[1] or i<bays: post(m,XB,y0+L*i)
    for i in range(bays): pane(m,XB,y0+L*i+.03,XB,y0+L*(i+1)-.03); dots(m,XB,y0+L*i+.10,y0+L*(i+1)-.10)
def barrier(m):
    screen(m,-YW+.02,GATE[0]-.05); screen(m,GATE[1]+.05,-6.34)
    screen(m,-5.26,-4.93); screen(m,-3.87,-1.94,2); screen(m,-.86,-.53); screen(m,.53,2.46,2); screen(m,3.54,3.87); screen(m,4.93,YW-.02,3)
    for y in ARCHES:                                                                    # .76 m between the posts; the walker gets eight free cells of the field
        m.put('metal_detector',(XB,y,0),90)
        for q in (-1,1): m.block(XB-.30,y+q*.41,XB+.30,y+q*.49)
        m.detail(K.box((.74,.75,.006),(XB,y,.002),'steel',.002)); m.detail(K.box((.66,.67,.007),(XB,y,.0025),'rubber_black',.002))
    # the wide gate: a glass leaf that has been standing open for a long time
    h=GATE[0]-.025; L=1.16; m.block(XB,h-.05,XB+L+.05,h+.03); pane(m,XB+.07,h,XB+L,h,.12,1.90)
    m.detail([bar((L-.04,.034,.10),(XB+.07+(L-.04)/2,h,.11),'steel'),bar((L-.04,.034,.05),(XB+.07+(L-.04)/2,h,1.92),'steel'),bar((.034,.036,1.86),(XB+L+.03,h,1.015),'steel')])
    for q in (-1,1): m.detail(K.tube([(XB+L-.10,h,.80),(XB+L-.10,h+q*.06,.80),(XB+L-.10,h+q*.06,1.25),(XB+L-.10,h,1.25)],.012,'steel',8,corner=.03,cseg=3))
    m.detail([K.cyl(.028,.05,(XB+L+.10,h+.07,0),'rubber_black',12,.006),K.floor_quad(XB-.03,GATE[0]+.02,XB+.03,GATE[1]-.02,.003,'steel')])

# ------------------------------------------------------------------ paint on the floor
def foot(q, x, y, r, mat='paint_yellow'):
    """Printed sole. q = -1 left, 1 right; points along +x before the turn r."""
    ball=[(.005,.034),(.005,-.030),(.062,-.040),(.110,-.036),(.142,-.018),(.152,.008),(.140,.036),(.105,.050),(.058,.046)]; heel=[(-.030,.028),(-.090,.030),(-.124,.020),(-.134,0),(-.124,-.020),(-.090,-.030),(-.030,-.027)]
    for P in (ball,heel):
        P=[(a,-b*q) for a,b in P]
        if sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(P,P[1:]+P[:1]))<0: P=P[::-1]
        yield K.xform(K.from_data([(a,b,0) for a,b in P],[list(range(len(P)))],mat,[[p for p in P]],'sole',smooth=False),(x,y,.003),(0,0,r))
def feet(m, x, y, r=0, gap=.105, mat='paint_yellow'):
    a=math.radians(r)
    for q in (-1,1): m.detail(list(foot(q,x+math.sin(a)*q*gap,y-math.cos(a)*q*gap,r-q*5,mat)))
def stroke(pts, w, z, mat):
    """Flat painted line along a polyline, mitred."""
    n=len(pts); V=[]
    for i,(x,y) in enumerate(pts):
        a=pts[max(i-1,0)]; b=pts[min(i+1,n-1)]; d0=(x-a[0],y-a[1]) if i else (b[0]-x,b[1]-y); d1=(b[0]-x,b[1]-y) if i<n-1 else d0
        l0,l1=math.hypot(*d0),math.hypot(*d1); d0=(d0[0]/l0,d0[1]/l0); d1=(d1[0]/l1,d1[1]/l1); t=(d0[0]+d1[0],d0[1]+d1[1]); l=math.hypot(*t) or 1; t=(t[0]/l,t[1]/l); k=min(2.2,1/max(.3,t[0]*d1[0]+t[1]*d1[1]))*w/2
        V+=[(x-t[1]*k,y+t[0]*k,z),(x+t[1]*k,y-t[0]*k,z)]
    F=[[2*i+1,2*i+3,2*i+2,2*i] for i in range(n-1)]; return K.from_data(V,F,mat,[[(V[k][0],V[k][1]) for k in f] for f in F],'stroke',smooth=False)
def numeral(m, n, x, y, h=.80, w=.115, mat='paint_yellow'):
    """Lane number for somebody walking towards +x."""
    arc=lambda cx,cy,rx,ry,a0,a1,k=14: [(cx+rx*math.cos(math.radians(a0+(a1-a0)*i/k)),cy+ry*math.sin(math.radians(a0+(a1-a0)*i/k))) for i in range(k+1)]; e=w/h/2
    G={1:[[(.10,.79),(.33,1-e*.2),(.33,0)]],2:[arc(.30,.70,.30-e,.30-e,172,-32)+[(.03,e),(.62,e)]],3:[arc(.29,.735,.25-e,.265-e,155,-88),arc(.30,.285,.30-e,.285-e,88,-158)]}[n]
    for g in G: m.detail(stroke([(x+(v-.5)*h,y-(u-.31)*h) for u,v in g],w,.003,mat))

# ------------------------------------------------------------------ lanes
def lane(m, i, y):
    m.put('xray_machine',(0,y,0)); m.put('roller_table',(-2.42,y,0)); m.put('divest_table',(-3.96,y,0)); m.put('divest_table',(-5.49,y,0))
    m.put('roller_table',(2.42,y,0)); m.put('roller_table',(3.95,y,0)); m.put('xray_monitor_desk',(.75,y+1.34,0),90)
    # end stop, power pole from the ceiling, floor box, mat where the operator's feet would be
    m.detail([K.box((.02,.66,.13),(4.72,y,.80),'steel',.004),K.box((.012,.60,.09),(4.704,y,.80),'rubber_black',.003)])
    m.detail([bar((.075,.055,A.HS),(.20,y+.70,A.HS/2),'alu',.006),K.box((.16,.14,.016),(.20,y+.70,.008),'alu',.003),K.box((.16,.14,.02),(.20,y+.70,A.HS-.01),'alu',.003),K.box((.05,.008,.24),(.20,y+.67,.98),'plastic_white',.002),K.box((.034,.004,.034),(.20,y+.665,1.03),'void_black'),K.box((.034,.004,.034),(.20,y+.665,.93),'void_black')])
    m.detail(K.tube([(.20,y+.66,.93),(.19,y+.60,.80),(.12,y+.55,.40),(.02,y+.50,.30)],.008,'rubber_black',6))
    m.detail([K.box((.24,.24,.004),(-1.35,y+.72,.001),'steel',.001),K.box((.09,.09,.005),(-1.35,y+.72,.0015),'steel_dark',.001)])
    m.detail([K.box((.95,1.25,.012),(1.62,y+1.36,.006),'rubber_black',.004),K.box((.80,.80,.012),(.62,ARCHES[i],.006),'rubber_black',.004)])
    tape(m,-2.02,ARCHES[i]-.62,-1.95,ARCHES[i]+.62); feet(m,-1.62,ARCHES[i]); numeral(m,i+1,-7.72,y)
    # clean trays nested on a low dolly at the head of the lane
    dx,dy=((-6.78,y+.70),(-5.62,y+.80),(-6.78,y+.70))[i]
    m.detail([K.box((.68,.50,.035),(dx,dy,.16),'steel',.006),K.box((.62,.44,.02),(dx,dy,.183),'rubber_black',.003)]+[K.cyl(.045,.028,(dx+a*.27,dy+b*.19-.014,.047),'rubber_grey',12,.005,rot=(-90,0,0)) for a in (-1,1) for b in (-1,1)]+[K.box((.05,.05,.08),(dx+a*.27,dy+b*.19,.11),'steel_dark') for a in (-1,1) for b in (-1,1)])
    for k,(z,r) in enumerate(((.195,0),(.435,1.5),(.675,-1))[:(3,2,3)[i]]): m.put('tray_stack',(dx,dy,z),r)

def maze(m):
    """A queue with room for forty people. The belts are closed all the way round: there is no way in and no way out."""
    xs=(-10.05,-8.25); ys=(-8.30,-6.50,-4.70,-2.90); k=.9
    for x in xs:
        for y in ys: m.put('stanchion_belt',(x,y,0),90)
        for a,b in zip(ys,ys[1:]): m.put('belt_span',(x,(a+b)/2,.05*(1-1/k)*0),90,0,k)
    for y in (ys[0],ys[-1]): m.put('belt_span',((xs[0]+xs[1])/2,y,0),0,0,k)
    m.block(xs[0]-.05,ys[0]-.05,xs[1]+.05,ys[-1]+.05)

# ------------------------------------------------------------------ surrendered things
def scissors(x, y, z, r):
    o=[]
    for q in (-1,1):
        b=K.extrude([(-.004,-.006),(.004,-.006),(.0045,.035),(.0005,.092),(-.004,.035)],.0016,'steel'); K.xform(b,(0,0,.002+.0016*q),(0,0,q*9)); o.append(b)
        c=math.radians(q*9); hx,hy=.030*math.sin(c)*1.0,-.030*math.cos(c); ring=[(hx+q*.010+.0145*math.cos(t),hy-.020+.021*math.sin(t),.005) for t in [2*math.pi*i/14 for i in range(14)]]
        o.append(K.tube(ring,.0042,'plastic_orange',6,closed=True)); o.append(K.tube([(0,-.004,.005),(hx,hy,.005)],.0044,'plastic_orange',6))
    o.append(K.cyl(.0042,.007,(0,0,0),'chrome',10)); return K.xform(K.join(o),(x,y,z),(0,0,r))
def cake(m, x, y, z):
    """Somebody's birthday. One slice is gone and the figure on top has fallen over."""
    R,h,a=.108,.082,315; o=[K.lathe([(.145,0),(.145,.004),(0,.004)],'paper',32),K.lathe([(R,.004),(R,h-.010),(R-.004,h-.003),(R-.012,h),(0,h)],'paint_cream',36,arc=a,sharp=40)]
    lay=((.004,.028,'cardboard'),(.028,.034,'velvet_red'),(.034,.040,'paint_white'),(.040,.066,'cardboard'),(.066,h-.001,'paint_cream'))
    for ang,f in ((0,1),(a,-1)):
        c,s=math.cos(math.radians(ang)),math.sin(math.radians(ang))
        for z0,z1,mt in lay:
            v=[(0,0,z0),((R-.003)*c,(R-.003)*s,z0),((R-.003)*c,(R-.003)*s,z1),(0,0,z1)]; q=[0,1,2,3] if f>0 else [3,2,1,0]; o.append(K.from_data(v,[q],mt,[[(math.hypot(v[k][0],v[k][1]),v[k][2]) for k in q]],'cut',smooth=False))
    for i in range(14):
        t=math.radians(12+i*22.5)
        if math.degrees(t)<a-6: o.append(K.lathe([(.0130,0),(.0135,.006),(.0055,.015),(0,.019)],'paint_white',7,((R-.020)*math.cos(t),(R-.020)*math.sin(t),h-.001)))
    # the figure eight, lying down
    for cx,r in ((-.0165,.0130),(.0165,.0155)): o.append(K.tube([(cx+r*math.cos(t),r*math.sin(t),h+.0045) for t in [2*math.pi*i/16 for i in range(16)]],.0046,'plastic_blue',7,closed=True))
    o+=[K.tube([(-.032,0,h+.0045),(-.056,.004,h+.003)],.0016,'plastic_white',5),K.tube([(.034,0,h+.0045),(.0385,.0015,h+.0055)],.0008,'void_black',4)]
    m.detail(K.xform(K.join(o),(x,y,z),(0,0,157)))
def snow_globe(m, x, y, z):
    """The house from the monitor, in a glass ball. One window is lit. (The falling snow is the runtime's.)"""
    R=.044; zc=z+.030+.036; o=[K.lathe([(.043,0),(.045,.003),(.045,.010),(.040,.014),(.0385,.024),(.036,.030),(0,.030)],'wood_walnut',28),K.lathe([(.0405,.0135),(.0412,.0145),(.0405,.0155)],'brass',28)]
    o.append(K.lathe([(.0365,.0300),(.0345,.0345),(.020,.0385),(.010,.0395),(0,.0395)],'paint_white',24))
    g=.0385; w,d,e=.0125,.0095,.0150                                                     # half width, half depth, eaves height
    o.append(K.box((2*d,2*w,e),(0,0,g+e/2),'paint_cream')); ridge=g+e+.0115
    for q in (-1,1):                                                                      # gables and roof slopes; the ridge runs along y
        v=[(q*(d+.0022),-w-.0022,g+e-.0016),(q*(d+.0022),w+.0022,g+e-.0016),(0,w+.0022,ridge),(0,-w-.0022,ridge)]; f=[0,1,2,3] if q>0 else [3,2,1,0]; o.append(K.from_data(v,[f],'velvet_red',None,'roof',smooth=False))
        f2=[0,3,2,1] if q>0 else [0,1,2,3]; u=[(a,b,c-.0009) for a,b,c in v]; o.append(K.from_data(u,[f2],'paint_dark',None,'soffit',smooth=False))
        o.append(K.from_data([(-d,q*w,g+e),(d,q*w,g+e),(0,q*w,ridge-.001)],[[0,1,2] if q<0 else [2,1,0]],'paint_cream',None,'gable',smooth=False))
        o.append(K.quad(.0032,.0042,(0,q*(w+.0002),g+.0085),(0,0,0 if q<0 else 180),'screen_black'))
    o.append(K.box((.0036,.0036,.011),(.0035,.0062,ridge-.0012),'paint_red')); o.append(K.box((.0040,.0040,.0016),(.0035,.0062,ridge+.0046),'paint_white'))
    for q in (-1,1): o.append(K.quad(.0046,.0056,(-d-.0002,q*.0070,g+.0088),(0,0,-90),'em_warm' if q<0 else 'screen_black'))
    o.append(K.quad(.0044,.0095,(-d-.0002,0,g+.0048),(0,0,-90),'wood_walnut')); o.append(K.quad(.0046,.0056,(d+.0002,.004,g+.0088),(0,0,90),'screen_black'))
    for a,b,k in ((-.013,-.021,1),(.012,.022,1.25),(.017,-.017,.8)): o.append(K.lathe([(.0058*k,0),(.0006,.0165*k),(0,.0168*k)],'paint_green',8,(a,b,g-.0015)))
    m.detail(K.xform(K.join(o),(x,y,z)))
    n,k=18,10; V=[]; F=[]; U=[]                                                           # the ball itself, open where it meets the base
    for j in range(k+1):
        t=math.radians(-54+144*j/k)
        for i in range(n): p=2*math.pi*i/n; V.append((x+R*math.cos(t)*math.cos(p),y+R*math.cos(t)*math.sin(p),zc+R*math.sin(t)))
    for j in range(k):
        for i in range(n): q=[j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i]; F.append(q); U.append([(V[c][0],V[c][2]*.1) for c in q])
    m.window(K.from_data(V,F,'glass_clear',U,'globe',smooth=True)); m.anchor('globe',(x,y,zc),-90,radius=R-.003,floor=round(z+.0385,4))
def surrendered(m):
    """Everything that was taken from somebody, in one straight row with a card for each. The gap has a card as well."""
    x,y=TABLE; L,D,T=2.44,.52,.80; o=[]
    m.add(K.box((D,L,.034),(x,y,T-.017),'laminate_white',.006,2),.9)
    m.detail([K.box((D-.05,L-.05,.05),(x,y,T-.06),'alu',.004),K.box((D-.10,L-.20,.018),(x,y,.22),'laminate_grey',.004)]+[bar((.045,.045,T-.036),(x+a*(D/2-.04),y+b*(L/2-.06),(T-.036)/2),'alu',.005) for a in (-1,1) for b in (-1,1)]+[K.cyl(.022,.012,(x+a*(D/2-.04),y+b*(L/2-.06),0),'rubber_black',10) for a in (-1,1) for b in (-1,1)])
    row=[-1.10+.112*i for i in range(9)]
    for i,yy in enumerate(row):
        if i!=5: m.put('bottle_water',(x,y+yy,T),(0,40,-25,10,75,0,-50,20,5)[i])
    items=list(row)
    for yy,p in ((.02,'flacon_c'),(.125,'flacon_a'),(.23,'flacon_b')): m.put(p,(x,y+yy,T),-90); items.append(yy)
    o.append(scissors(x,y+.345,T,-90)); items.append(.345); snow_globe(m,x,y+.50,T); items.append(.50); cake(m,x,y+.74,T); items.append(.74); m.put('toy_plane',(x,y+1.02,T),-78); items.append(1.02)
    card=lambda cx,cy,a,b,z,mt: K.floor_quad(cx-a/2,cy-b/2,cx+a/2,cy+b/2,z,mt)
    for yy in items: o+=[card(x-.195,y+yy,.030,.046,T+.0010,'paper'),card(x-.190,y+yy,.003,.030,T+.0018,'void_black'),card(x-.199,y+yy+.006,.003,.018,T+.0018,'void_black')]
    m.put('umbrella_folded',(x+.205,y-.30,T),90)
    m.detail(K.join(o))

# ------------------------------------------------------------------ rooms at the side
def curtain(m, x0, x1, y, z0, z1, folds, mat='fabric_teal', amp=.040):
    n=folds*8; V=[]; F=[]; U=[]
    for q in (0,1):
        b=len(V)
        for j,z in enumerate((z0,z0+.5*(z1-z0),z1-.10,z1)):
            for i in range(n+1):
                u=i/n; k=(1.15,1.0,.8,.55)[j]; V.append((x0+(x1-x0)*u+.012*math.sin(i*2.1+j),y+amp*k*math.sin(u*folds*2*math.pi+.35*math.sin(u*9))+(.0025 if q else -.0025),z))
        for j in range(3):
            for i in range(n): f=[b+j*(n+1)+i,b+j*(n+1)+i+1,b+(j+1)*(n+1)+i+1,b+(j+1)*(n+1)+i]; f=f[::-1] if q else f; F.append(f); U.append([((c-b)%(n+1)/n*(x1-x0)*1.7,V[c][2]) for c in f])
    m.detail(K.from_data(V,F,mat,U,'curtain',smooth=True,sharp=80))
def booth(m):
    """Private search. One chair, turned to the wall. The footprints on the mat stand very close to it."""
    x0,x1,d,z1=4.2,6.0,2.0,2.45; c=(x0+x1)/2; y=-YW; yb=y-d
    m.add(K.floor_quad(x0,yb,x1,y,0,'terrazzo_dark'),.8); m.add(K.floor_quad(x0,yb,x1,y,z1,'paint_white',down=True),.5)
    m.add(K.quad(x1-x0,z1,(c,yb,z1/2),(0,0,180),'paint_cream'),.8); A.wall_cross(m,x0,yb,y,1,z1,'paint_cream',.7); A.wall_cross(m,x1,yb,y,-1,z1,'paint_cream',.7)
    m.detail([K.box((x1-x0,.014,.12),(c,yb+.006,.06),'steel',.002)]+[K.box((.07,.16,z1),(x,y+.02,z1/2),'alu',.006) for x in (x0-.01,x1+.01)]+[K.box((x1-x0+.16,.16,.08),(c,y+.02,z1+.02),'alu',.006)])
    A.troffer(m,c,yb+.95,z1,'on','accent',True,15,'x')
    # rail, rings and a curtain drawn half way
    m.detail(K.tube([(x0+.03,y-.10,z1-.12),(x1-.03,y-.10,z1-.12)],.0125,'chrome',10)); curtain(m,x0+.06,x0+1.02,y-.10,.26,z1-.15,7)
    m.detail([K.box((.006,.030,.045),(x0+.06+i*.96/13,y-.10,z1-.135),'chrome') for i in range(14)]+[K.box((.006,.030,.045),(x1-.07-i*.014,y-.10,z1-.135),'chrome') for i in range(3)])
    # chair, facing the corner
    ch=[K.box((.42,.40,.028),(0,0,.45),'plastic_grey',.012,2),K.box((.40,.026,.26),(0,.205,.74),'plastic_grey',.012,2,rot=(-9,0,0))]
    for q in (-1,1): ch+=[K.tube([(q*.19,-.17,0),(q*.19,-.17,.435),(q*.19,.17,.435)],.011,'chrome',8,corner=.04,cseg=3),K.tube([(q*.19,.21,0),(q*.19,.19,.44),(q*.185,.235,.86)],.011,'chrome',8,corner=.05,cseg=3)]
    put(m,ch,(x1-.52,yb+.66,0),24); m.block(x1-.78,yb+.40,x1-.26,yb+.92)
    m.detail(K.box((.80,.80,.014),(x0+.62,yb+.52,.007),'rubber_black',.004)); feet(m,x0+.62,yb+.30,-90)
    # coat hooks, a box of gloves, a mirror nobody has cleaned
    m.detail([K.box((.60,.018,.07),(x0+.62,yb+.012,1.62),'laminate_dark',.004)]+[K.tube([(x0+.40+.22*i,yb+.02,1.60),(x0+.40+.22*i,yb+.065,1.585),(x0+.40+.22*i,yb+.075,1.63)],.006,'chrome',6,corner=.015,cseg=2) for i in range(3)])
    m.detail([K.box((.24,.10,.13),(x1-.06,yb+1.25,1.28),'plastic_white',.004,rot=(0,0,90)),K.box((.006,.13,.03),(x1-.122,yb+1.25,1.28),'void_black'),K.box((.03,.07,.05),(x1-.128,yb+1.24,1.27),'plastic_blue',.012,2)])
def staff(m):
    """Staff door and a window that only works from the other side."""
    y=YW; x=5.35
    d=[K.box((.055,.10,2.16),(q*.515,0,1.08),'steel',.005) for q in (-1,1)]+[K.box((1.085,.10,.055),(0,0,2.135),'steel',.005),K.box((.975,.04,2.10),(0,.012,1.055),'paint_grey',.004),K.box((.93,.004,.30),(0,-.010,.20),'steel',.001),K.box((.10,.004,.30),(.40,-.010,1.10),'steel',.001),K.tube([(.40,-.008,1.02),(.40,-.055,1.02),(.27,-.060,1.02)],.010,'chrome',8,corner=.02,cseg=3),K.box((.20,.05,.06),(-.30,-.035,2.03),'alu',.008),K.tube([(-.26,-.06,2.03),(-.02,-.11,2.05),(.02,-.04,2.09)],.008,'alu',6)]
    d+=[K.box((.24,.012,.24),(0,-.012,1.62),'steel',.003),K.box((.20,.004,.20),(0,-.0185,1.62),'screen_black')]+[K.box((.02,.06,.11),(-.488,-.012,z),'steel',.003) for z in (.28,1.05,1.86)]
    d+=[K.box((.085,.022,.135),(.68,-.012,1.18),'plastic_black',.006)]+[K.box((.014,.004,.012),(.66+.02*(k%3),-.0245,1.215-.018*(k//3)),'steel') for k in range(12)]+[K.box((.006,.003,.006),(.70,-.0245,1.233),'em_red')]
    put(m,d,(x,y-.012,0)); m.anchor('exit',(x,y-.075,2.52),0,w=.6,h=.3); put(m,[K.box((.63,.07,.33),(0,-.036,0),'plastic_white',.008),K.box((.20,.05,.03),(0,-.02,.18),'steel')],(x,y,2.52))
    xw,w,h,zc=1.75,3.4,1.12,1.72
    f=[K.box((w+.12,.07,.06),(0,-.02,q*(h/2+.03)),'alu_dark',.005) for q in (-1,1)]+[K.box((.06,.07,h),(q*(w/2+.03),-.02,0),'alu_dark',.005) for q in (-1,1)]+[K.box((.03,.05,h),(0,-.02,0),'alu_dark',.003)]
    put(m,f,(xw,y,zc)); m.add(K.quad(w,h,(xw,y-.012,zc),(0,0,0),'screen_black'),.4)
    m.detail([K.box((w+.20,.12,.03),(xw,y-.05,zc-h/2-.075),'laminate_grey',.004),K.box((.005,.003,.005),(xw+.92,y-.0145,zc+.21),'em_red')])   # something behind the glass is recording
    put(m,[K.box((.17,.018,.25),(0,-.009,0),'steel',.004),K.lathe([(0,0),(.052,0),(.052,.002),(0,.002)],'perforated',18,(0,-.018,.045),(90,0,0)),K.cyl(.014,.010,(0,-.018,-.075),'chrome',12,.002,rot=(90,0,0))],(xw+2.0,y,1.32))

# ------------------------------------------------------------------ furniture that belongs to nobody
def bench(m, x, y, r, L=1.8):
    p=[K.box((L,.42,.022),(0,0,.455),'perforated',.006,2)]+[K.box((L,.030,.045),(0,q*.20,.445),'steel',.008,2) for q in (-1,1)]
    for q in (-1,1): p+=[K.tube([(q*(L/2-.22),-.20,0),(q*(L/2-.22),-.15,.42),(q*(L/2-.22),.15,.42),(q*(L/2-.22),.20,0)],.017,'steel',8,corner=.05,cseg=3)]
    p.append(K.box((L-.44,.03,.05),(0,0,.40),'steel_dark')); put(m,p,(x,y,0),r)
def preparation(m, x, y, r):
    """Standing counter with a dispenser for clear bags. The roll has run out; the cardboard core is still turning up."""
    p=[K.box((1.7,.46,.036),(0,0,1.03),'laminate_white',.006,2),K.box((1.58,.36,.90),(0,.02,.55),'laminate_grey',.004),K.box((1.5,.30,.10),(0,.03,.05),'void_black'),K.box((.004,.004,.86),(0,-.161,.55),'void_black'),K.box((.14,.012,.014),(-.12,-.168,.92),'chrome',.004),K.box((.14,.012,.014),(.12,-.168,.92),'chrome',.004)]
    p+=[K.box((.012,.16,.20),(q*.165-.45,.06,1.148),'steel',.003) for q in (-1,1)]+[K.cyl(.034,.29,(-.595,.06,1.19),'cardboard',16,rot=(0,90,0),caps=False),K.cyl(.026,.29,(-.595,.06,1.19),'void_black',12,rot=(0,90,0)),K.box((.33,.05,.012),(-.45,-.03,1.055),'steel',.003)]
    p+=[K.box((.040,.040,1.02),(.62,.14,1.55),'alu',.005),K.box((.46,.028,.63),(.62,.108,1.78),'alu_dark',.005)]; put(m,p,(x,y,0),r)
    a=math.radians(r); c,s=math.cos(a),math.sin(a); f=lambda u,v:(x+u*c-v*s,y+u*s+v*c); return f(.62,.108-.015),r

def lamps_and_ceiling(m):
    P=lambda n,x,y,r=0: m.put(n,(x,y,A.HS),r)
    for x in (-8.4,-3.6,1.2,6.0):
        for y in (-7.2,-1.8,5.4): P('sprinkler',x,y)
    for x in (-6.0,3.6):
        for y in (-3.6,1.8): P('speaker_ceiling',x,y)
    for x,y in ((-9.6,0),(-1.2,5.4),(8.4,-5.4),(4.8,0)): P('smoke_detector',x,y)
    for x,y in ((-7.2,-5.4),(-7.2,5.4),(7.8,-3.6),(7.8,5.4)): P('vent_diffuser',x,y)
    for y in (-3.6,3.6): P('camera_dome',-2.7,y)
    for i in range(5): a=2*math.pi*i/5+.3; P('camera_dome',TABLE[0]+.62*math.cos(a),TABLE[1]+.62*math.sin(a))                  # five of them, for one table
def fittings(m):
    sock=lambda x,y,z,r: put(m,[K.box((.15,.010,.085),(0,-.005,0),'plastic_white',.003)]+[K.cyl(.020,.002,(q*.036,-.0102,0),'plastic_grey',12,rot=(90,0,0)) for q in (-1,1)]+[K.quad(.005,.005,(q*.036+p*.0095,-.0128,0),(0,0,0),'void_black') for q in (-1,1) for p in (-1,1)],(x,y,z),r)
    for x in (-9.4,-2.2,8.8): sock(x,YW,.62,0)
    for x in (-8.2,1.2,9.4): sock(x,-YW,.62,180)
    hatch=lambda x,y,z,w,h,r: put(m,[K.box((w,.012,h),(0,-.006,0),'laminate_white',.002),K.box((w+.014,.004,h+.014),(0,-.001,0),'void_black'),K.cyl(.012,.004,(w/2-.05,-.012,0),'steel',12,rot=(90,0,0))],(x,y,z),r)
    hatch(-4.9,YW,1.62,.60,.90,0); hatch(8.05,YW,2.86,.60,.45,0); hatch(-2.6,-YW,1.45,.45,.60,180); hatch(9.85,-YW,2.86,.60,.45,180)
    put(m,[K.box((.085,.022,.12),(0,-.011,0),'plastic_white',.005),K.box((.045,.002,.022),(0,-.0225,.022),'screen_black')],(7.2,YW,1.45),0)      # thermostat
    for x,r,y in ((-11.0,0,YW),(-10.9,180,-YW)): put(m,[K.box((.10,.05,.10),(0,-.025,0),'paint_red',.006),K.box((.06,.004,.06),(0,-.052,0),'plastic_white')],(x,y,1.40),r)        # fire alarm
def wall_clock(m, x, y, z, r):
    R=.21; o=[K.lathe([(0,0),(R,0),(R,.045),(R-.006,.052),(R-.016,.052),(R-.022,.040),(0,.040)],'alu',40)]
    o.append(K.lathe([(R-.022,.0402),(0,.0404)],'plastic_white',40)); V=[]; F=[]
    for i in range(60):
        a=math.radians(6*i); big=i%5==0; r0,r1,w=(R-.064,R-.032,.0050) if big else (R-.043,R-.032,.0017); u=(math.sin(a),math.cos(a)); t=(math.cos(a)*w,-math.sin(a)*w); k=len(V)
        V+=[(u[0]*r0-t[0],u[1]*r0-t[1],.0412),(u[0]*r0+t[0],u[1]*r0+t[1],.0412),(u[0]*r1+t[0],u[1]*r1+t[1],.0412),(u[0]*r1-t[0],u[1]*r1-t[1],.0412)]; F.append([k,k+1,k+2,k+3])
    o.append(K.from_data(V,F,'void_black',None,'marks',smooth=False))
    for deg,l,w,zz in ((97,.105,.0075,.0425),(84,.160,.0052,.0445)):
        b=K.extrude([(-w,-.032),(w,-.032),(w*.7,l),(-w*.7,l)],.0014,'void_black'); o.append(K.xform(b,(0,0,zz),(0,0,-deg)))
    o.append(K.cyl(.011,.008,(0,0,.041),'void_black',12)); put(m,[K.xform(K.join(o),rot=(90,0,0))],(x,y,z),r)

# ------------------------------------------------------------------ signs
def hang(m, w, h, d, x, y, z, mat='paint_dark', drop=None, r=-90):
    """Housing for a hanging sign whose front face is at x (facing -x for r = -90) and whose back is d behind it."""
    q=1 if r==-90 else -1; cx=x+q*d/2; m.detail(K.box((d-.004,w+.03,h+.03),(cx,y,z),mat,.006,2))
    for s in (-1,1): m.detail([K.cyl(.009,A.HS-z-h/2-.015,(cx,y+s*(w/2-.12),z+h/2+.015),'steel',8,caps=False),K.cyl(.032,.012,(cx,y+s*(w/2-.12),A.HS-.012),'steel',12,.003)])
def plate(m, w, h, loc, r, mat='alu', d=.012):
    """Thin frame behind a notice."""
    put(m,[K.box((w+.024,d,h+.024),(0,d/2+.0006,0),mat,.003)],loc,r)
def notice(m, w, h, loc, r, body=None, frame='alu', d=.012, **kw):
    if frame: plate(m,w,h,loc,r,frame,d)
    m.anchor('notice',loc,r,w=w,h=h,**({'notice':body} if body else {}),**kw)
def signs(m):
    for q in (-1,1):                                                                       # across the hall, on the wall above the low ceiling
        m.detail(K.box((.10,6.46,.62),(q*(HL+.05),0,4.24),'paint_dark',.006,2)); m.anchor('way',(q*(HL+.102),0,4.24),90*q,w=6.4,h=.56,n=0)
        for s in (-1,1):                                                                   # the closed bays next door
            y=s*8.85
            if q*s>0: m.detail(K.box((.11,3.12,1.62),(q*(XO+.055),y,1.62),'alu_dark',.008,2)); m.anchor('ad_h',(q*(XO+.112),y,1.62),90*q,w=3.0,h=1.5)
            else:
                m.detail([K.box((.016,.90,1.20),(q*(XO+.008),y-s*1.4,1.30),'steel',.003),K.box((.004,.012,1.14),(q*(XO+.017),y-s*1.4,1.30),'void_black'),K.cyl(.012,.006,(q*(XO+.016),y-s*1.36,1.30),'chrome',12,rot=(0,90*q,0))])
                notice(m,.42,.594,(q*(XO+.018),y+s*.35,1.55),90*q)
    for i,y in enumerate(LANES): m.anchor('lane',(-3.10,y,2.80),-90,w=1.2,h=.36,n=i+1,two=True,d=.16); hang(m,1.2,.36,.16,-3.10,y,2.80)
def words(m):
    """What the place would like you to know."""
    p,r=preparation(m,-9.0,4.75,-90)
    notice(m,.42,.594,(p[0]-.0004,p[1],1.78),r,dict(look='info',icon='bag',title='Before you continue',body=['Coats, belts and shoes in a tray, please.','Please also remove anything you would miss.']),frame=None)
    notice(m,.30,.42,(XB-.034,-2.42,1.46),-90,dict(look='plain',icon='walkway',title='One at a time',body=['If the arch says nothing, neither will we.']),d=.010)
    m.anchor('notice',(XB-.0230,-2.42,1.46),90,w=.30,h=.42,notice=dict(look='plain',icon='walkway',title='Going back?',body=['Please use the arch again.','You will be counted again.']))   # its other side, read through the glass
    notice(m,.42,.594,(-5.9,-YW+.014,1.62),180,dict(look='care',icon='bag',title='Did you pack this bag yourself?',body=['If somebody else packed it, please thank them.']))
    notice(m,.30,.42,(3.72,-YW+.014,1.58),180,dict(look='plain',icon='security',title='Private screening',body=['Please wait behind the curtain until you are called.','You have been called.']))
    x,y=TABLE; z=.80; yy=y-1.36
    m.detail([K.box((.034,.034,1.09),(x-.10,yy,.545),'alu',.005),K.box((.30,.30,.012),(x-.10,yy,.006),'steel',.004),K.box((.020,.324,.444),(x-.10,yy,1.32),'alu_dark',.004)])
    for q in (-1,1): m.anchor('notice',(x-.10+q*.0106,yy,1.32),90*q,w=.30,h=.42,notice=dict(look='plain',icon='umbrella',title='Surrendered items',body=['They are kept here for their owners.','They are dusted on Thursdays.']))
    notice(m,.42,.594,(8.9,YW-.014,1.62),0,dict(look='info',icon='rest',title='Shoes',body=['Please put your shoes back on before leaving.','One pair has been waiting since 03:14.']))

# ------------------------------------------------------------------ light that is not the ceiling's
def glow(m):
    """The crystal inside the middle tunnel: white here, violet in the game. It leaves through both mouths and lies on whatever is in front of them."""
    m.light('special',(.20,0,1.16),(1.5,.40),10,(1,1,1))
    for q in (-1,1): m.light('special',(q*1.24,0,1.06),(.24,.44),26 if q>0 else 17,(1,1,1),(0,-q*58,0)); m.light('special',(q*1.24,0,1.10),(.10,.44),5,(1,1,1),(0,-q*100,0))
    for i,y in enumerate(LANES): m.light('accent',(1.02,y+1.34,1.12),(.9,.30),2.2,(.75,.90,1.0),(0,-80,0))                       # monitors
    for y in ARCHES:
        for q in (-1,1): m.light('accent',(XB+q*.31,y,1.05),(1.6,.80),1.3,(.35,1.0,.45),(0,-q*90,0))
    for y in LANES: m.light('accent',(-3.13,y,2.60),(1.1,.10),2.0,(.9,1,.95),(0,0,90))

def markers(m):
    """Everything src/world/rooms/security.js needs to know. r as for every anchor: 0 faces -y (+z in three.js)."""
    m.anchor('crystal',(.52,-.03,.90),90,id=3); m.anchor('crystal_out',(2.36,-.03,.90),90)
    for i,y in enumerate(LANES):
        m.anchor('belt',(0,y,.75),90,n=i,half=1.64,w=.30,mouth=1.15,rolls=4.68)
        m.anchor('arch',(XB,ARCHES[i],0),90,n=i,half=.38,depth=.31,top=2.19)
        for k in (-1,1): a=math.radians(90); u,v,z=k*.292,.085-.0,1.085; m.anchor('monitor',(.75-v,y+1.34+u,z),90-k*13,n=i,side=k,w=.512,h=.320,tilt=-6)
        for k,(x,dy,a,on) in enumerate(((-5.88,-.05,2,0),(-5.12,-.02,-3,1),(-4.20,-.04,5,0),(-2.75,0,0,1),(3.62,.02,-3,0),(4.32,.0,1,0))):
            if (i,k) not in ((0,1),(1,0),(1,5),(2,2),(0,4)): m.anchor('tray',(x,y+dy,.752 if abs(x)>2.9 and x<0 else .752),a,n=i,k=k,full=on)
    m.anchor('console',(.96,1.37,.76),90,radius=1.55)

def build():
    m=Module('security',height=3.62); hall(m); walls(m); barrier(m)
    for i,y in enumerate(LANES): lane(m,i,y)
    maze(m); surrendered(m); booth(m); staff(m); lamps_and_ceiling(m); fittings(m); signs(m); words(m); glow(m); wall_clock(m,2.35,-YW,2.62,180)
    m.put('shoes_pair',(-6.62,0,0),90)                                                     # toes to the belt
    m.put('bin_trio',(-9.6,YW-.30,0)); m.put('bin_round',(-1.15,1.45,0)); m.put('bin_round',(5.2,1.9,0)); m.put('fire_ext',(-7.6,-YW+.02,0),180)
    for s in (-1,1): bench(m,7.6,s*4.6,90)
    m.put('mug',(.92,-4.4+1.98,.74),200); m.put('phone_flat',(.95,4.4+.86,.74),70)
    # left behind, on some nights
    m.put('coat_on_seat',(7.6,4.9,.02),-90,1); m.put('backpack_floor',(7.0,3.9,0),-60,1); m.put('briefcase',(4.0,-4.4,.752),84,1)
    m.put('umbrella_folded',(7.62,-4.6,.468),88,2); m.put('book_open',(7.6,-3.98,.468),30,2); m.put('duffel',(-9.0,3.55,0),20,2)
    m.put('sign_wet',(4.9,-2.3,0),30,3); m.put('wheelchair',(1.5,-8.35,0),75,3)
    A.neighbours(m); markers(m)
    m.extra.update(probe_grid=dict(nx=16,nz=14,ys=[.25,1.0,1.9,3.1,4.6]),walk_seed=(-8.0,1.8),env_pos=[-3.2,1.7,1.7],glass=dict(rain=0,tint=.92,mirror=1.0))
    m.extra['views']=[((-11.4,.5,1.62),(6,-.3,1.35),16),((4.2,-1.9,1.62),(0,.6,1.0),18),((5.2,-1.3,1.62),(8.0,.6,.7),20)]
    return m
