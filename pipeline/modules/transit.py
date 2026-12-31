"""Transit hall: the long in-between. Two moving walkways, a wall that has something to offer every few metres and nothing to
say, and on the other side a strip of window with a terrace nobody has sat on for a while.

 y: -9.3 niche | -7.6 wall ... colonnade ... -4.9 | hall with the walkways | 4.9 ... 8.2 wall, strip window | 8.55 terrace 11.9

Not symmetrical: the engine turns every other cell round. The geometry of the walkways (here, because the bridges use it too)
stands still; belts and handrails are added and driven by src/world/rooms/travelators.js from the `travelator` anchors.
"""
import math
from kit import arch as A, core as K
from kit.module import Module

WS,WN=7.60,8.20                                  # wall faces, south and north
SODIUM=(1,.50,.17); LAMP=(1,.95,.86)

# ------------------------------------------------------------------ small tools (the bridges use them as well)
def seg(a, b, n): return [a+(b-a)*i/n for i in range(n+1)]
def strip(profile, xs, mat, name='strip'):
    """Open (y,z) outline drawn out along x, with a ring of vertices at every xs: long parts need them to carry their light.
    The visible side is on the left of the way the outline is drawn (y to the right, z up)."""
    m=len(profile); V=[(x,y,z) for x in xs for y,z in profile]; L=[0]; F=[]; U=[]
    for a,b in zip(profile,profile[1:]): L.append(L[-1]+math.hypot(b[0]-a[0],b[1]-a[1]))
    for i in range(len(xs)-1):
        for k in range(m-1): F.append([i*m+k,(i+1)*m+k,(i+1)*m+k+1,i*m+k+1]); U.append([(xs[i],L[k]),(xs[i+1],L[k]),(xs[i+1],L[k+1]),(xs[i],L[k+1])])
    return K.from_data(V,F,mat,U,name,sharp=30)
def strut(a, b, w, mat, h=None):
    h=h or w; return K.sweep([(-h/2,-w/2),(h/2,-w/2),(h/2,w/2),(-h/2,w/2)],[a,b],mat,caps=False,name='strut')
def beam(xs, y, z, w, h, mat): return strip([(y-w/2,z-h/2),(y-w/2,z+h/2),(y+w/2,z+h/2),(y+w/2,z-h/2),(y-w/2,z-h/2)],xs,mat,'beam')
def pane(m, x0, x1, y, z0, z1, s, wet=True):
    """Glass parallel to x, seen from the -s side. Only wet glass gets rain: at uv 0 the shader has no drops."""
    v=[(x0,y,z0),(x1,y,z0),(x1,y,z1),(x0,y,z1)]; f=[0,1,2,3] if s>0 else [1,0,3,2]
    m.window(K.from_data([v[i] for i in f],[[0,1,2,3]],'glass_clear',[[(v[i][0],v[i][2]) if wet else (0,0) for i in f]],'pane',smooth=False))
def lens(x0, x1, y, z0, z1, f, mat):
    """Glowing face standing upright, looking towards f*y; v runs across the tube."""
    P=[(x0,y,z0),(x1,y,z0),(x1,y,z1),(x0,y,z1)]; q=[0,1,2,3] if f<0 else [1,0,3,2]; h=(z1-z0)/2
    return K.from_data(P,[q],mat,[[(P[i][0],-h if P[i][2]==z0 else h) for i in q]],'lens',smooth=False)

# ------------------------------------------------------------------ moving walkway
PIT=.035; TIP=9.0; NEWEL=.36; STRAIGHT=TIP-NEWEL; DECK=.72; RAIL=(.575,.93); COMB=8.30; PLATE=9.46      # metres from the middle; DECK = half the width of a lane
def walkway(m, y, d, lane=0):
    """One lane, 18 m from newel to newel. d = +1 / -1: which way it runs along x."""
    X=STRAIGHT; xs=seg(-X-.20,X+.20,12); rn=NEWEL-.026; za=RAIL[1]-NEWEL
    for s in (-1,1):
        q=lambda P:[(y+s*u,z) for u,z in P][::s]; yg=y+s*RAIL[0]; e=X+.20
        m.detail(strip(q([(.505,-PIT),(.505,.125)]),xs,'steel')); m.detail(strip(q([(.505,.050),(.489,.055),(.489,.070),(.505,.076)]),xs,'rubber_black'))
        m.detail(strip(q([(.505,.125),(.512,.137),(.545,.160),(.605,.160),(.685,.143),(.72,.118),(.72,0)]),xs,'alu'))
        # glass, joints between its panes, the profile that carries the handrail
        arc=lambda c,a0,a1,n,r:[(c+r*math.cos(math.radians(a0+(a1-a0)*i/n)),za+r*math.sin(math.radians(a0+(a1-a0)*i/n))) for i in range(n+1)]
        o=[(-X,.158),(X,.158)]+arc(X,-72,90,9,rn)+arc(-X,90,252,9,rn); m.window(K.from_data([(a,yg,b) for a,b in o],[list(range(len(o)))],'glass_clear',[[(0,0)]*len(o)],'balustrade',smooth=False))
        m.detail([K.box((.007,.013,.735),(x,yg,.158+.735/2),'glass_green') for x in seg(-X,X,12)])
        g=arc(-X,270,90,8,rn+.008)+[(x,RAIL[1]-.018) for x in seg(-X,X,12)[1:-1]]+arc(X,90,-90,8,rn+.008); m.detail(K.sweep([(-.008,-.024),(.008,-.024),(.008,.024),(-.008,.024)],[(a,yg,b) for a,b in g],'steel',caps=False))
        for f in (-1,1):
            cap=[(.505,0),(.505,.125),(.512,.137),(.545,.160),(.605,.160),(.685,.143),(.72,.118),(.72,0)]; P=[(f*e,y+s*u,z) for u,z in cap]; k=list(range(8))
            m.detail(K.from_data(P,[k if s*f<0 else k[::-1]],'alu',[[(P[i][1],P[i][2]) for i in (k if s*f<0 else k[::-1])]],'cap',smooth=False))
            m.detail([K.box((.16,.105,.105),(f*(X-.02),yg,.205),'rubber_black',.012,2),K.cyl(.030,.006,(f*(e+.002),y+s*.632,.072),'plastic_black',16,rot=(0,f*90,0))])                # where the handrail disappears; lamp at the newel's foot
            m.detail(K.cyl(.021,.0085,(f*(e+.002),y+s*.632,.072),'em_green' if f*d<0 else 'em_red',14,rot=(0,f*90,0)))
        if s*d>0: m.detail([K.box((.10,.055,.004),(-d*7.7,y+s*.632,.1555),'paint_yellow'),K.cyl(.019,.020,(-d*7.7,y+s*.632,.156),'paint_red',12,.004)])                                                          # emergency stop, on the right of whoever steps on
    for f in (-1,1):                                                                                      # comb and landing plate
        a,b,c=COMB+.045,X+.24,PLATE; box=lambda x0,x1,w,z,mat:K.box((x1-x0,2*w,z+PIT),(f*(x0+x1)/2,y,(z-PIT)/2),mat)
        m.detail([box(a,b,.500,.004,'plastic_silver'),box(b,c,DECK,.004,'plastic_silver'),box(COMB,a,.500,.007,'paint_yellow')])
        t=[]; F=[]; n=25
        for i in range(n):
            u=-.5+(i+.5)/n; j=len(t); t+=[(f*COMB,y+u-.014,.007),(f*COMB,y+u+.014,.007),(f*(COMB-.035),y+u,.0015)]; F.append([j,j+1,j+2] if f<0 else [j+1,j,j+2])
        m.detail(K.from_data(t,F,'paint_yellow',[[(t[i][0],t[i][1]) for i in q] for q in F],'teeth',smooth=False)); m.detail(K.floor_quad(min(f*(COMB-.046),f*(COMB-.0515)),y-.485,max(f*(COMB-.046),f*(COMB-.0515)),y+.485,.0032,'em_green'))
        for i in range(17): x=a+.05+i*.062; w=.47 if x<b else .69; m.detail(K.floor_quad(min(f*x,f*(x+.007)),y-w,max(f*x,f*(x+.007)),y+w,.0046,'void_black')) if x<c-.03 else None
        m.detail([K.box((.012,2*DECK+.02,.006),(f*(c+.004),y,.002),'rubber_black')]+[K.cyl(.007,.0014,(f*x,y+q*(.44 if x<b else .66),.0045),'steel_dark',6) for x in (a+.03,c-.05) for q in (-1,1)])
    m.anchor('travelator',(0,y,0),0,len=2*COMB,width=1.0,dir=d,speed=.65,lane=lane,rail=[RAIL[0],RAIL[1],NEWEL,STRAIGHT])
    for s in (-1,1): m.block(-TIP,y+s*.51,TIP,y+s*DECK)
STAND_RIGHT=dict(look='care',icon='walkway',title='Moving walkway',body=['Stand on the right.','Walk on the left.','Wait in the middle.'])
def between(m, y0, y1):
    """Cover plate between two lanes whose deckings stand side by side, and a sign at either end for whoever arrives."""
    c=(y0+y1)/2
    for f in (-1,1):
        x=f*(TIP+.02); m.detail([K.box((.030,.030,1.10),(x,c,.55),'steel',.004),K.cyl(.055,.010,(x,c,.003),'steel',14),K.box((.016,.320,.450),(x+f*.010,c,1.235),'alu',.004)]); m.anchor('notice',(x+f*.0195,c,1.235),90*f,w=.30,h=.43,notice=STAND_RIGHT)
    a,b=y0+DECK,y1-DECK
    if b-a<.004: return
    m.detail(strip([(a,.118),(b,.118)],seg(-STRAIGHT-.20,STRAIGHT+.20,12),'steel')); m.block(-TIP,a,TIP,b); m.detail([K.box((PLATE-STRAIGHT-.21,b-a+.004,.0355),(f*(PLATE+STRAIGHT+.21)/2,(a+b)/2,-.0145),'paint_grey') for f in (-1,1)])

# ------------------------------------------------------------------ walls with openings
def wall(m, y, f, x0, x1, bands, holes, dens=.7):
    """Wall parallel to the concourse at y, looking towards f*y. bands: [(z0,z1,material)]; holes: [(x0,x1,z0,z1)]."""
    X=sorted({x0,x1,*[v for h in holes for v in h[:2] if x0<v<x1]})
    for z0,z1,mat in bands:
        Z=sorted({z0,z1,*[v for h in holes for v in h[2:] if z0<v<z1]}); V=[(a,y,b) for b in Z for a in X]; n=len(X); F=[]
        for j in range(len(Z)-1):
            for i in range(n-1):
                cx,cz=(X[i]+X[i+1])/2,(Z[j]+Z[j+1])/2
                if not any(h[0]<cx<h[1] and h[2]<cz<h[3] for h in holes): q=[j*n+i,j*n+i+1,(j+1)*n+i+1,(j+1)*n+i]; F.append(q if f<0 else q[::-1])
        if F: o=K.from_data(V,F,mat,[[(V[i][0],V[i][2]) for i in q] for q in F],'wall',smooth=False); K.tris(o); m.add(o,dens)
def reveal(m, y, f, h, depth, mat, dens=.6, floor=None):
    """The four inner sides of an opening that goes `depth` into the wall."""
    x0,x1,z0,z1=h; b=y-f*depth; lo,hi=min(y,b),max(y,b); c=(y+b)/2; zc=(z0+z1)/2
    m.add([K.floor_quad(x0,lo,x1,hi,z0,floor or mat),K.floor_quad(x0,lo,x1,hi,z1,mat,down=True),K.quad(depth,z1-z0,(x0,c,zc),(0,0,90),mat),K.quad(depth,z1-z0,(x1,c,zc),(0,0,-90),mat)],dens)
def trim(m, y, f, h, w=.04, t=.012, mat='alu', sill=True):
    x0,x1,z0,z1=h; c=y+f*(t/2-.001); n=max(1,round((x1-x0)/1.5)); X=seg(x0-w,x1+w,n)
    for a,b in zip(X,X[1:]): m.detail([K.box((b-a,t,w),((a+b)/2,c,z),mat) for z in ([z0-w/2] if sill else [])+[z1+w/2]])
    m.detail([K.box((w,t,z1-z0),(x,c,(z0+z1)/2),mat) for x in (x0-w/2,x1+w/2)])
def joints(m, y, f, xs, z0, z1, holes, w=.008):
    """Vertical joints between wall panels, leaving out the openings."""
    for x in xs:
        z=[z0]+[v for h in sorted(holes,key=lambda h:h[2]) if h[0]-.05<x<h[1]+.05 for v in h[2:]]+[z1]
        for a,b in zip(z[::2],z[1::2]):
            if b-a>.06: m.detail(K.quad(w,b-a,(x,y+f*.0015,(a+b)/2),(0,0,0 if f<0 else 180),'void_black'))
def rail(m, y, f, spans, z0, z1, d, mat):
    P=[(y,z0),(y+f*d,z0+d*.5),(y+f*d,z1-d*.5),(y,z1)][::-f]
    for a,b in spans: m.detail(strip(P,seg(a,b,max(1,round((b-a)/1.6))),mat))
def plate(m, x, y, f, z, kind='socket'):
    """What electricians leave on walls."""
    if kind=='socket': m.detail([K.box((.086,.010,.086),(x,y+f*.005,z),'plastic_white',.003),K.cyl(.020,.0012,(x,y+f*.010,z),'plastic_grey',12,rot=(-f*90,0,0))]+[K.cyl(.0032,.0014,(x+q*.0095,y+f*.0106,z),'void_black',6,rot=(-f*90,0,0)) for q in (-1,1)])
    elif kind=='switch': m.detail([K.box((.086,.010,.086),(x,y+f*.005,z),'plastic_white',.003),K.box((.055,.008,.055),(x,y+f*.012,z),'plastic_white',.003,rot=(3*f,0,0))])
    elif kind=='hatch': m.detail([K.box((.42,.006,.42),(x,y+f*.003,z),'paint_white',.002),K.cyl(.012,.004,(x+.17,y+f*.006,z),'chrome',10,rot=(-f*90,0,0))])
def door(m, x0, x1, y, f, z0=0.0, h=2.10, leaves=1, mat='paint_grey', vision=False, bar=False, hinge=-1):
    """Steel door in a pressed frame, 40 mm back from the wall."""
    d=.055; r=y-f*d; q=(x0,x1,z0,z0+h); reveal(m,y,f,q,.10,'steel_dark',.4); w=(x1-x0)/leaves; W=.052
    m.detail([K.box((W,.10,h),(x,y-f*.036,z0+h/2),'paint_dark',.003) for x in (x0+W/2-.02,x1-W/2+.02)]+[K.box((x1-x0+.04,.10,W),((x0+x1)/2,y-f*.036,z0+h-W/2+.02),'paint_dark',.003)])
    for i in range(leaves):
        a=x0+i*w+(.034 if i==0 else .003); b=x0+(i+1)*w-(.034 if i==leaves-1 else .003); c=(a+b)/2; hs=(1 if i==0 else -1) if leaves>1 else -hinge; hx=b-.075 if hs>0 else a+.075      # handle side
        m.add(K.quad(b-a,h-.045,(c,r+f*.022,z0+.010+(h-.045)/2),(0,0,0 if f<0 else 180),mat),.8); m.detail(K.quad(b-a-.10,.26,(c,r+f*.0235,z0+.16),(0,0,0 if f<0 else 180),'steel'))
        if vision:
            vx=c+hs*.12; m.detail([K.box((.20,.012,.86),(vx,r+f*.022,z0+1.50),'steel',.003),K.box((.155,.016,.81),(vx,r+f*.022,z0+1.50),'screen_black')])
        m.detail([K.box((.048,.010,.17),(hx,r+f*.027,z0+1.02),'steel',.004),K.tube([(hx,r+f*.03,z0+1.05),(hx,r+f*.075,z0+1.05),(hx-hs*.125,r+f*.075,z0+1.05)],.0095,'steel',8,.018,3),K.cyl(.010,.006,(hx,r+f*.030,z0+.975),'brass',10,rot=(-f*90,0,0))])
        m.detail([K.cyl(.011,.11,((a if hs>0 else b)-hs*.006,r+f*.026,z0+z),'steel',8) for z in (.22,1.05,1.80)]); o=(a if hs>0 else b)+hs*.20
        m.detail([K.box((.24,.052,.058),(o,r+f*.046,z0+h-.10),'alu',.005),K.tube([(o-hs*.05,r+f*.075,z0+h-.066),(o+hs*.12,r+f*.13,z0+h-.062),(o+hs*.20,y+f*.004,z0+h-.05)],.007,'alu_dark',6)])
        if bar: m.detail([K.box((b-a-.12,.042,.052),(c,r+f*.075,z0+1.02),'steel',.012,2),K.box((.06,.07,.11),(a+.06,r+f*.05,z0+1.02),'plastic_black',.008),K.box((.06,.07,.11),(b-.06,r+f*.05,z0+1.02),'plastic_black',.008)])
def advert(m, cx, cz, w, h, y, f, lit=True, up=False):
    """Light box set into the wall. A dead one keeps its poster and loses its light."""
    q=(cx-w/2-.05,cx+w/2+.05,cz-h/2-.05,cz+h/2+.05); reveal(m,y,f,q,.11,'alu',.5); trim(m,y,f,q,.045,.014,'alu'); b=y-f*.11
    m.add(K.quad(w+.1,h+.1,(cx,b,cz),(0,0,0 if f<0 else 180),'laminate_dark'),.2); m.anchor('ad_v' if up else 'ad_h',(cx,y-f*.052,cz),0 if f<0 else 180,w=w,h=h,**({} if lit else dict(glow=.05)))
    m.detail([K.cyl(.009,.004,(cx+q_*(w/2-.10),y+f*.012,cz-h/2-.072),'chrome',10,rot=(-f*90,0,0)) for q_ in (-1,1)])
    if lit: m.light('accent',(cx,y-f*.034,cz),(w-.04,h-.04),4.0*w*h,(1,.97,.93),(f*90,0,0))
    return q

# ------------------------------------------------------------------ the hall
S=-WS                                                                                                       # y of the south wall
Z0=[(-11.52,-9.68,.42,2.58),(-.30,4.30,0,2.62),(8.62,10.38,0,2.30)]                                       # raised door, niche, drinking water
ADS=[(-7.70,1.62,3.0,1.5,True,False),(-2.45,1.62,3.0,1.5,False,False),(7.25,1.42,1.2,1.8,True,True)]
def south(m):
    y=S; f=1; holes=Z0+[advert(m,cx,cz,w,h,y,f,lit,up) for cx,cz,w,h,lit,up in ADS]; a,b=-11.80,11.80
    wall(m,y,f,a,b,[(0,1.00,'laminate_grey'),(1.00,1.07,'paint_blue'),(1.07,2.90,'laminate_white'),(2.90,A.HS,'plaster_grey')],holes)
    joints(m,y,f,[i*1.2 for i in range(-9,10)],.12,2.90,holes); m.detail(strip([(y+.004,2.915),(y+.004,2.892)],seg(a,b,12),'void_black'))
    X=[a]+[v for h in sorted(holes) if h[2]<.99<h[3] for v in h[:2]]+[b]; m.detail([strip([(y+.0015,.996),(y+.0015,.988)],[p,q],'void_black') for p,q in zip(X[::2],X[1::2])])      # joint under the blue band
    spans=[(a,-.30),(4.30,8.62),(10.38,b)]; rail(m,y,f,spans,0,.115,.014,'steel'); rail(m,y,f,[(-9.68+.06,-.36),(4.36,8.56),(10.44,b)],.245,.345,.030,'steel_dark')
    m.detail(strip([(y+.030,A.HS-.006),(y+.002,A.HS-.006)],seg(a,b,1),'void_black'))
    # the door that nobody can have used
    x0,x1,z0,z1=Z0[0]; door(m,x0+.02,x1-.02,y,f,z0,z1-z0,2,'paint_grey',vision=True); m.detail(K.box((x1-x0+.06,.11,.035),((x0+x1)/2,y+.02,z0-.006),'steel',.005))
    m.detail(K.box((.24,.010,.34),(x1+.30,y+.005,1.62),'paint_white',.003)); m.anchor('notice',(x1+.30,y+.0125,1.62),180,w=.22,h=.32,notice=dict(look='care',icon='security',title='Staff only',body=['Mind the step.']))
    # hose reel behind a red door, extinguisher
    x,z=-4.92,1.34; m.detail([K.box((.86,.030,.86),(x,y+.015,z),'paint_white',.004),K.box((.76,.022,.76),(x,y+.034,z),'paint_red',.006,2),K.box((.10,.022,.030),(x+.29,y+.050,z),'steel',.006),K.cyl(.013,.008,(x+.29,y+.046,z-.07),'chrome',10,rot=(-90,0,0))]+[K.box((.30,.004,.010),(x,y+.046,z-.25+i*.030),'void_black') for i in range(4)]+[K.cyl(.009,.14,(x-.385,y+.040,z+dz),'steel',8) for dz in (-.30,.16)])
    m.put('fire_ext',(-5.66,y+.02,0),180); plate(m,-9.0+.55,y,f,.42); plate(m,6.24,y,f,.42)
    # one panel was replaced from another batch; one sign was taken down and its shadow stayed
    m.add(K.quad(1.192,1.826,(5.40,y+.0022,1.985),(0,0,180),'paint_cream'),.6); m.detail(K.quad(.44,.30,(11.02,y+.002,2.45),(0,0,180),'paint_white')); m.detail([K.cyl(.0045,.0020,(11.02+dx,y+.002,2.45+dz),'plastic_grey',6,rot=(-90,0,0)) for dx in (-.18,.18) for dz in (-.11,.11)])
    # return air grille low on the wall, notice about the water
    x=11.02; m.detail([K.box((.92,.016,.44),(x,y+.008,.62),'paint_white',.004),K.quad(.84,.36,(x,y+.0165,.62),(0,0,180),'void_black')]+[K.box((.84,.020,.008),(x,y+.020,.62-.165+i*.030),'paint_white',rot=(28,0,0)) for i in range(12)])
    m.detail(K.box((.32,.010,.44),(11.02,y+.005,1.62),'paint_white',.003)); m.anchor('notice',(11.02,y+.0125,1.62),180,w=.30,h=.42,notice=dict(look='info',icon='cafe',title='Drinking water',body=['The water here is safe to drink.','We checked again after you asked.']))
    niche(m); water(m)
def niche(m):
    """Somewhere to sit while a telephone charges: carpet, timber, one warm strip of light."""
    x0,x1,z0,z1=Z0[1]; b=-9.30; c=(x0+x1)/2; w=x1-x0
    m.add(K.floor_quad(x0,b,x1,S,0,'carpet_gate'),1.0); m.add(K.floor_quad(x0,b,x1,S,z1,'paint_dark',down=True),.4); m.add([K.quad(S-b,z1,(x0,(b+S)/2,z1/2),(0,0,90),'laminate_white'),K.quad(S-b,z1,(x1,(b+S)/2,z1/2),(0,0,-90),'laminate_white')],.7); m.add(K.quad(w,z1,(c,b,z1/2),(0,0,180),'laminate_dark'),.5)
    m.detail(K.box((w,.05,.006),(c,S,.002),'steel')); m.detail([K.box((.045,.045,z1-.1),(x+q*.0205,S+.0005,z1/2),'steel',.003) for x,q in ((x0,-1),(x1,1))]+[K.box((w+.09,.045,.045),(c,S+.0005,z1+.0205),'alu',.003)])
    # timber slats, denser than they need to be
    n=36; V=[]; F=[]; U=[]; T=(.02,.62,1.25,1.9,2.50); g=.026
    for i in range(n):
        x=x0+.13+(w-.26)*i/(n-1); k=len(V); V+=[(x+dx,b+dy,z) for z in T for dx,dy in ((g,0),(g,.045),(-g,.045),(-g,0))]
        for j in range(4):
            for e in range(3): q=[k+j*4+e,k+j*4+e+1,k+j*4+e+5,k+j*4+e+4]; F.append(q); U.append([(i*.31+e*.05,T[j]),(i*.31+e*.05+.05,T[j]),(i*.31+e*.05+.05,T[j+1]),(i*.31+e*.05,T[j+1])])
    m.detail(K.from_data(V,F,'wood_oak',U,'slats',smooth=False))
    # light behind a fascia at the top of the timber
    m.detail([K.box((w,.030,.13),(c,b+.26,z1-.065),'laminate_dark',.003),K.floor_quad(x0+.04,b+.10,x1-.04,b+.15,z1-.012,'em_shelf',down=True)]); m.light('accent',(c,b+.13,z1-.03),(w-.1,.05),30,(1,.86,.66),(8,0,0))
    # bench built into the back: three cushions, the middle one has seen most of it
    m.add(K.box((3.90,.44,.27),(c,b+.33,.135),'laminate_dark'),.5); m.add(K.box((4.02,.60,.035),(c,b+.355,.288),'wood_oak',.004),.6)
    for i,x in enumerate((-1.34,0,1.34)): m.add([K.box((1.325,.575,.125),(c+x,b+.355,.366-(.006 if i==1 else 0)),'fabric_teal',.034,3),K.box((1.325,.105,.36),(c+x,b+.105,.635),'fabric_teal',.034,3,rot=(-7,0,0))],.7)
    m.detail([K.tube([(c-1.9,b+.07,.835),(c+1.9,b+.07,.835)],.013,'brass',8)])
    m.put('charging_post',(x0+.46,S-.34,0),180); m.put('charging_post',(x1-.46,S-.34,0),180)
    for x in (-1.45,.35,1.30): m.anchor('seat',(c+x,b+.40,.43),180)
    m.anchor('notice',(x1-.0125,-8.42,1.60),-90,w=.30,h=.42); m.detail(K.box((.010,.32,.44),(x1-.005,-8.42,1.60),'paint_white',.003))
    m.detail([K.box((.086,.010,.086),(c+q*.67,b+.655,.17),'plastic_white',.003) for q in (-1,1)])
def water(m):
    x0,x1,z0,z1=Z0[2]; b=S-.46; c=(x0+x1)/2; w=x1-x0
    m.add([K.floor_quad(x0,b,x1,S,0,'ceramic_dark'),K.floor_quad(x0,b,x1,S,z1,'paint_white',down=True)],.7); m.add([K.quad(.46,z1,(x0,(b+S)/2,z1/2),(0,0,90),'ceramic_white'),K.quad(.46,z1,(x1,(b+S)/2,z1/2),(0,0,-90),'ceramic_white'),K.quad(w,z1,(c,b,z1/2),(0,0,180),'ceramic_white')],.8)
    m.detail([K.box((.040,.040,z1),(x,S,z1/2),'steel',.003) for x in (x0-.018,x1+.018)]+[K.box((w+.076,.040,.040),(c,S,z1+.018),'steel',.003),K.box((w,.040,.006),(c,S+.002,.002),'steel'),K.box((.42,.14,.004),(c,b+.33,.002),'perforated')])
    m.detail(K.floor_quad(x0+.12,b+.08,x1-.12,b+.13,z1-.006,'em_white',down=True)); m.light('accent',(c,b+.105,z1-.02),(w-.24,.05),13,LAMP,(6,0,0)); m.put('fountain',(c,b,0),180)

WIN=(-9.60,6.00,.62,2.42); OUT=(-11.48,-10.42,0,2.12); CLOSET=(9.30,10.30,0,2.10)
def north(m):
    y=WN; f=-1; holes=[WIN,OUT,CLOSET]; a,b=-11.80,11.80; x0,x1,z0,z1=WIN
    wall(m,y,f,a,b,[(0,.62,'laminate_grey'),(.62,2.90,'plaster_white'),(2.90,A.HS,'plaster_grey')],holes); reveal(m,y,f,WIN,.27,'plaster_white',.6); spans=[(a,OUT[0]),(OUT[1],CLOSET[0]),(CLOSET[1],b)]; rail(m,y,f,spans,0,.115,.014,'steel')
    m.detail(strip([(y-.002,A.HS-.006),(y-.030,A.HS-.006)],seg(a,b,1),'void_black')); m.detail(strip([(y-.004,2.892),(y-.004,2.915)],seg(a,b,12),'alu'))
    # sill of dark stone with a rounded nose, perforated casing of the convector underneath
    m.add(strip([(y+.27,z0+.012),(y-.075,z0+.012),(y-.090,z0),(y-.090,z0-.018),(y-.075,z0-.030),(y,z0-.030)][::-1],seg(x0-.05,x1+.05,8),'stone_dark'),.7)
    rail(m,y,f,[(x0+.05,x1-.05)],.15,.545,.055,'perforated'); m.detail(strip([(y-.057,.520),(y-.057,.548),(y,.552)],seg(x0+.05,x1-.05,8),'alu')); m.detail([K.box((.010,.058,.395),(x,y-.029,.348),'alu') for x in seg(x0+.05,x1-.05,6)])
    # glazing
    yg=y+.225; pane(m,x0,x1,yg,z0,z1,1); n=13
    for i in range(n+1):
        x=x0+(x1-x0)*i/n; m.detail(K.box((.050 if 0<i<n else .07,.105,z1-z0),(x+(.03 if i==0 else -.03 if i==n else 0),yg-.02,(z0+z1)/2),'alu_dark',.004))
        if i<n: c=x+(x1-x0)/n/2; m.detail([K.box(((x1-x0)/n-.05,.09,.055),(c,yg-.02,z),'alu_dark',.003) for z in (z0+.035,z1-.025)])
    for i,drop in ((4,.62),(5,1.18),(10,.34)):                                                              # blinds; one of them has slipped off its bracket
        w=(x1-x0)/n; c=x0+w*(i+.5); r=2.2 if i==5 else 0; m.add(K.quad(w-.07,drop,(c,yg-.09,z1-.05-drop/2),(0,r,0),'fabric_grey'),.7); m.detail(K.box((w-.07,.020,.026),(c+(.02 if r else 0),yg-.09,z1-.05-drop),'alu',.004,rot=(0,r,0)))
    m.detail(K.box((x1-x0-.1,.075,.075),((x0+x1)/2,yg-.09,z1-.045),'alu',.006))
    # emergency exit with its light, a cupboard for the cleaners
    door(m,OUT[0],OUT[1],y,f,0,OUT[3],1,'paint_white',vision=True,bar=True,hinge=1); c=(OUT[0]+OUT[1])/2
    m.detail([K.box((.56,.070,.27),(c,y-.036,2.52),'paint_white',.006)]); m.anchor('exit',(c,y-.0745,2.52),0,w=.52,h=.23); m.light('accent',(c,y-.10,2.52),(.5,.2),4.0,(.10,1,.36),(-80,0,0))
    door(m,CLOSET[0],CLOSET[1],y,f,0,CLOSET[3],1,'paint_white',hinge=-1); plate(m,CLOSET[0]-.22,y,f,1.12,'switch'); plate(m,7.05,y,f,.36); plate(m,10.95,y,f,2.55,'hatch')
    m.detail(K.box((.26,.010,.10),(9.80,y+.055-.034,1.62),'paint_blue',.002))
    m.detail(K.box((.44,.012,.64),(7.9,y-.006,1.60),'paint_white',.003)); m.anchor('notice',(7.9,y-.0145,1.60),0,w=.42,h=.62)
def terrace(m):
    """Out in the rain: a deck, a rail, three rows of seats that look in."""
    y0,y1=8.55,11.72; e=11.60; f=1
    wall(m,y0,f,-e,e,[(-.35,3.96,'alu')],[WIN,OUT],.35); m.add(K.floor_quad(-e,y0,e,y1,0,'terrazzo_dark'),.8); m.add([K.quad(y1-y0+.4,4.3,(-e,(y0+y1+.4)/2,1.80),(0,0,90),'alu'),K.quad(y1-y0+.4,4.3,(e,(y0+y1+.4)/2,1.80),(0,0,-90),'alu')],.35)
    x0,x1,z0,z1=WIN; m.detail([K.box((x1-x0+.1,.09,.03),((x0+x1)/2,y0+.02,z0-.01),'alu_dark',.003),K.box((x1-x0+.1,.05,.04),((x0+x1)/2,y0+.01,z1+.02),'alu_dark')]); m.add(K.quad(OUT[1]-OUT[0],OUT[3],((OUT[0]+OUT[1])/2,y0+.001,OUT[3]/2),(0,0,180),'paint_grey'),.4)
    for x in seg(-10.8,10.8,18): m.detail([K.quad(.012,1.40,(x,y0+.002,3.18),(0,0,180),'void_black'),K.floor_quad(x-.004,y0,x+.004,y1,.0012,'void_black')])
    for y in (9.75,10.95): m.detail(K.floor_quad(-e,y-.004,e,y+.004,.0012,'void_black'))
    # upstand, rail, drain
    m.add(strip([(y1,-.35),(y1,.26),(y1+.20,.26),(y1+.20,-.55)],seg(-12,12,8),'concrete'),.5); m.detail(K.box((2*e,.10,.006),(0,y1-.12,.002),'perforated'))
    for z,r in ((1.08,.024),(.82,.010),(.62,.010),(.42,.010)): m.detail(K.tube([(x,y1+.10,z) for x in seg(-e,e,8)],r,'steel',8 if r>.02 else 5,caps=False))
    m.detail([K.box((.045,.012,.84),(x,y1+.10,.66),'steel') for x in seg(-10.8,10.8,9)])
    for x in (-6.75,-3.95,1.75): m.put('seat4',(x,10.62,0),0)
    # caged bulkhead lamp
    x=e-.05; m.detail([K.cyl(.13,.05,(x+.05,10.05,2.30),'paint_dark',18,rot=(0,-90,0)),K.lathe([(0,.115),(.060,.105),(.098,.070),(.108,.02),(.108,0)],'em_amber',16,(x,10.05,2.30),(0,-90,0))]+[K.tube([(x+.02,10.05+.125*math.cos(t),2.30+.125*math.sin(t)),(x-.11,10.05+.07*math.cos(t),2.30+.07*math.sin(t)),(x-.13,10.05,2.30)],.005,'steel_dark',5,.03,2) for t in (.5,2.07,3.64,5.21)])
    m.light('accent',(x-.16,10.05,2.28),(.22,.22),44,SODIUM,(0,80,0))
def far_side(m):
    """The back of the service rooms as the apron and the bridges see it: cladding, a few lit slits, one lamp over a door."""
    y=-11.98; X=seg(-11.99,11.99,8); m.add(K.quad(23.98,4.31,(0,y,1.805),(0,0,0),'paint_grey'),.5)
    for z in (.35,1.45,2.55,3.35): m.detail(strip([(y-.004,z-.009),(y-.004,z+.009)],X,'void_black'))
    for i,x in enumerate((-8.0,-4.4,3.1,8.2)): m.detail([K.box((1.70,.07,.46),(x,y-.02,2.95),'alu_dark',.004),K.quad(1.60,.36,(x,y-.057,2.95),(0,0,0),'em_screen' if i!=2 else 'screen_black')]+[K.box((.03,.05,.36),(x+k*.4,y-.045,2.95),'alu_dark') for k in (-1,0,1)])
    m.detail([K.tube([(6.2,y-.10,z) for z in seg(3.9,-.35,4)],.05,'paint_grey',8),K.box((1.0,.42,.62),(1.3,y-.24,.62),'paint_white',.02),K.box((.92,.02,.54),(1.3,y-.455,.62),'perforated'),K.tube([(1.62,y-.12,.92),(1.62,y-.12,1.6),(1.62,y+.04,1.7)],.022,'rubber_black',6,.08,3)]+[K.box((.09,.08,.05),(6.2,y-.05,z),'steel_dark') for z in (.6,1.9,3.2)])
    m.detail(beam(X,y-.03,3.92,.10,.12,'alu'))
    # wall packs: one burns the colour of the apron, one has been replaced with whatever was in the store, one is waiting for a lift
    for x,c,p in ((-6.2,SODIUM,95),(5.35,(.80,1.0,.92),70),(10.6,None,0)): m.detail([K.box((.38,.20,.20),(x,y-.10,3.72),'paint_dark',.025),K.box((.30,.012,.12),(x,y-.206,3.71),'glass_green' if not p else 'paint_dark'),K.floor_quad(x-.15,y-.185,x+.15,y-.035,3.617,{95:'em_amber',70:'em_white'}.get(p,'laminate_white'),down=True)]); p and m.light('accent',(x,y-.12,3.60),(.30,.15),p,c,(-16,0,0))
    # door, landing, lamp
    x=-1.35; m.add(K.quad(1.02,2.08,(x,y-.018,1.04),(0,0,0),'paint_grey'),.8); m.detail([K.box((.07,.09,2.14),(x+k*.545,y-.03,1.07),'alu_dark',.004) for k in (-1,1)]+[K.box((1.16,.09,.07),(x,y-.03,2.115),'alu_dark',.004),K.tube([(x+.40,y-.02,1.02),(x+.40,y-.09,1.02),(x+.27,y-.09,1.02)],.010,'steel',6,.02,2),K.box((1.5,1.05,.05),(x,y-.54,-.03),'perforated'),K.box((1.56,.05,.12),(x,y-1.08,-.05),'paint_grey')]+[K.tube([(x+k*.74,y-.06,1.05),(x+k*.74,y-1.06,1.05),(x+k*.74,y-1.06,-.05)],.02,'steel',8,.06,3) for k in (-1,1)])
    m.detail([K.box((.30,.16,.10),(x,y-.10,2.42),'paint_dark',.02),K.floor_quad(x-.12,y-.165,x+.12,y-.045,2.368,'em_white',down=True)]); m.light('accent',(x,y-.12,2.35),(.24,.12),34,(1,.96,.88),(-14,0,0))

def ends(m):
    """The neighbours' side bays stop here: four short walls that face out of the module."""
    for f in (-1,1):
        x=f*11.80
        for a,b,mat in ((-12,-WS,'laminate_white'),(WN,12,'laminate_white')):
            m.add(K.quad(b-a,2.90,(x,(a+b)/2,1.45),(0,0,90 if f>0 else -90),mat),.6); m.add(K.quad(b-a,A.HS-2.90,(x,(a+b)/2,(A.HS+2.90)/2),(0,0,90 if f>0 else -90),'plaster_grey'),.4)
            m.detail([K.box((.014,b-a,.12),(x+f*.006,(a+b)/2,.06),'steel',.002),K.box((.006,b-a,.022),(x+f*.002,(a+b)/2,2.90),'void_black')]); c=math.ceil((a+.25)/1.2)*1.2
            while c<b-.2: m.detail(K.quad(.008,2.78,(x+f*.0015,c,1.51),(0,0,90 if f>0 else -90),'void_black')); c+=1.2
        for s,y0 in ((-1,WS),(1,WN)): m.detail(K.box((.20,.035,A.HS-.2),(f*11.86,s*(y0+.012),(A.HS-.2)/2),'steel',.004))                                                           # corner of the opening
        # a strip of the neighbour's floor up to the wall
        for lo,hi in ((-12,-WS),(WN,12)): m.add(K.floor_quad(min(x,f*12),lo,max(x,f*12),hi,0,'carpet_gate'),.6); m.add(K.floor_quad(min(x,f*12),lo,max(x,f*12),hi,A.HS-.001,'plaster_white',down=True),.2)
    def side_ad(x,y,z,f): q=dict(w=1.2,h=1.8); m.detail([K.box((.10,1.34,1.94),(x+f*.05,y,z),'alu',.008,2),K.box((.012,1.24,1.84),(x+f*.098,y,z),'laminate_dark')]); m.anchor('ad_v',(x+f*.108,y,z),90 if f>0 else -90,**q); m.light('accent',(x+f*.125,y,z),(1.76,1.16),4.0*2.16,(1,.97,.93),(0,-f*90,0))
    side_ad(-11.80,-9.80,1.42,-1); side_ad(11.80,10.15,1.42,1)
    for x,y,f in ((11.80,-9.55,1),(-11.80,10.20,-1)):
        m.detail([K.box((.012,.46,.62),(x+f*.006,y,1.62),'paint_white',.003)]); m.anchor('notice',(x+f*.0145,y,1.62),90 if f>0 else -90,w=.44,h=.60); m.detail([K.box((.010,.086,.086),(x+f*.005,y+.9,.36),'plastic_white',.003)])

def floor(m):
    X,Y=PLATE+.01,2*DECK+.005; q=A.CW
    for a,b,c,d in ((-12,-q,-X,q),(X,-q,12,q),(-X,-q,X,-Y),(-X,Y,X,q)): m.add(K.floor_quad(a,b,c,d,0,'terrazzo'),1.0)
    m.add(K.floor_quad(-X,-Y,X,Y,-PIT,'void_black'),.15)
    for s,w in ((-1,WS),(1,WN)):
        m.add(K.floor_quad(-12,min(s*q,s*w),12,max(s*q,s*w),0,'terrazzo_dark'),1.0); m.detail([K.box((24,.010,.004),(0,s*y,.0005),'brass') for y in (A.CW,A.CE)])
        for x in (-9,-6,-3,0,3,6,9): m.detail(K.box((.006,q-Y,.003),(x,s*(q+Y)/2,.0002),'steel_dark'))
        for x in range(-10,11,4): m.detail(K.box((.006,w-A.CE,.003),(x,s*(w+A.CE)/2,.0002),'steel_dark'))
    # inspection cover in the terrazzo, and a floor box for sockets
    for x,y,w in ((2.55,3.20,.62),(-7.95,-5.02,.26)): m.detail([K.box((w,.012,.005),(x,y+k*w/2,.0008),'brass') for k in (-1,1)]+[K.box((.012,w,.005),(x+k*w/2,y,.0008),'brass') for k in (-1,1)]+[K.cyl(.014,.003,(x+k*w*.36,y,.0002),'steel_dark',8) for k in (-1,1)])

ON=({1,2,3,10},{6,7,14,15}); FLICK={(0,11)}                                                              # tubes left on at night, in step with the halls next door but fewer: here the advertisements do the rest
def ceilings(m):
    A.ceiling_centre(m,off={(l,i) for l in (0,1) for i in range(16) if i not in ON[l] and (l,i) not in FLICK},flick=FLICK)
    A.bulkhead(m,-1); A.bulkhead(m,1); xs=(-9.6,-4.8,0,4.8,9.6)
    A.ceiling_side(m,-1,rows=(6.6,),xs=(-9.6,-4.8,4.8,9.6),on={(0,1),(0,3)},y1=WS,fixtures=False); A.ceiling_side(m,1,rows=(6.9,),xs=xs,on={(0,0)},flick=set(),y1=WN,fixtures=False)
    # one fitting has been taken away: the hole, its grid, the cable that waits for the next one
    x,y,z=0,-6.6,A.HS; m.detail(K.floor_quad(x-.575,y-.275,x+.575,y+.275,z-.003,'void_black',down=True)); m.detail([K.box((1.2,.024,.028),(x,y+k*.288,z-.004),'paint_white') for k in (-1,1)]+[K.box((.024,.60,.028),(x+k*.588,y,z-.004),'paint_white') for k in (-1,1)])
    m.detail([K.tube([(x+.18,y+.03,z+.0),(x+.16,y+.02,z-.16),(x+.06,y-.03,z-.31),(x+.03,y-.05,z-.24)],.0095,'plastic_white',7,.07,4),K.box((.045,.028,.020),(x+.025,y-.052,z-.225),'plastic_orange',.003),K.box((.028,.010,.46),(x-.36,y+.06,z-.10),'steel_dark',rot=(0,18,0))])
    for p,X,Y in (('sprinkler',-7.2,-5.85),('sprinkler',2.4,-5.85),('sprinkler',7.2,-7.0),('sprinkler',-2.4,6.0),('sprinkler',7.2,6.0),('speaker_ceiling',-2.4,-6.6),('speaker_ceiling',7.2,-5.85),('speaker_ceiling',-7.2,6.9),('speaker_ceiling',2.4,6.9),('smoke_detector',-6.0,-6.9),('smoke_detector',2.9,6.0),('camera_dome',11.1,-6.0)): m.put(p,(X,Y,z))
    for X,Y in ((-2.4,-6.0),(2.4,6.0)): m.put('vent_diffuser',(X+(1.2 if Y<0 else 0),Y,z))

def build():
    m=Module('transit'); floor(m); A.frames(m); A.columns(m); ceilings(m); south(m); north(m); terrace(m); far_side(m); ends(m)
    y=DECK+.015; walkway(m,-y,1,0); walkway(m,y,-1,1); between(m,-y,y)                                      # keep right
    # overhead sign across both lanes, on rods
    m.anchor('way',(0,0,3.75),90,w=6.4,h=.56,two=True); m.detail([K.cyl(.008,A.HC-4.02,(-.08,q,4.02),'steel',8) for q in (-2.6,2.6)]+[K.cyl(.035,.012,(-.08,q,A.HC-.012),'steel',12) for q in (-2.6,2.6)])
    A.neighbours(m); A.outside_glow(m,(1,))
    # people
    for x,q,r,k in ((-7.9,7.55,180,'window'),(3.4,7.55,180,'window'),(-2.6,-6.75,0,'wall'),(9.5,-7.05,0,None),(10.9,3.6,90,None)): m.anchor('stand',(x,q,0),r,**(dict(look=k) if k else {}))
    # ---- left behind: six stories, a hall shows any combination of them and the last one rarely
    # 1 the cleaner's round; the floor is still wet
    m.put('cleaning_cart',(7.55,7.62,0),0,1); m.put('sign_wet',(5.75,6.75,0),24,1); m.put('mug',(2.95,8.24,.632),150,1)
    # 2 somebody came about the light and went to fetch a longer ladder
    m.put('ladder_a',(.35,-6.55,0),84,2); m.put('sign_wet',(1.95,-5.85,0),-60,2); m.put('cup_paper',(3.1,-8.75,.43),0,2)
    # 3 an evening in the niche
    m.put('suitcase_hard_tall',(4.55,-7.25,0),195,3); m.put('newspaper',(1.2,-8.95,.428),172,3); m.put('headphones',(2.32,-8.86,.43),150,3); m.put('phone_flat',(3.62,-8.80,.43),20,3)
    # 4 a coat and an umbrella that wait outside, in the rain
    A.on_seat(m,'coat_on_seat',(-3.95,10.62,0),2,4); m.put('umbrella_folded',(-4.35,10.55,.45),8,4); m.put('trolley',(8.35,4.05,0),12,4)
    # 5 a walkway that is closed and runs, and the luggage that respects it
    for q in (-1,1): m.put('stanchion_belt',(-9.76,-y+q*.63,0),0,5)
    m.put('belt_span_13',(-9.76,-y,0),90,5); m.put('suitcase_soft',(-10.42,-y+.05,0),94,5); m.put('suitcase_hard',(-11.0,-y-.05,0),86,5); m.put('backpack_floor',(-11.52,-y+.06,0),97,5)
    # 6 the matinee
    for k,(x,r) in enumerate(((-3.84,3),(-2.92,-2),(-1.98,1),(-1.04,-11))): m.put('wheelchair',(x,-5.98+.03*(k%2),0),r,6)
    m.put('bin_round',(4.95,-7.30,0),180)
    m.extra.update(walk_seed=(0,3.3),env_pos=[.0,1.7,3.2],glass=dict(rain=1.3,tint=.90,mirror=1.0),probe_grid=dict(nx=13,nz=17,ys=[.12,.5,1.05,1.8,2.9,4.1,4.85]))
    m.extra['views']=[((-11.2,-3.4,1.62),(6,-5.4,1.45),20),((6,3.4,1.62),(-6,8.4,1.2),22)]
    return m
