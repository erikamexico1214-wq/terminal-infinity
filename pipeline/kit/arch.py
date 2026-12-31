"""Shared architecture. Every pier cell uses the same cross-section so that any module can follow any other.
Blender axes: x along the concourse, y across, z up. `side` is +1 or -1 (sign of y).

 y: 0 ---- 4.5 ---- 4.9 -- 5.2 -------------------- 11.4 ---- 12
    walkway   border   bulkhead     side bay          grille   glass
 z: centre ceiling 5.0, side ceiling 3.5
"""
import math, os, random
from . import core as K
CW,CE,CB,CG,HW=4.5,4.9,5.2,11.4,12.0; HC,HS=5.0,3.5
SEG=1.5; LINES=(-2.2,2.2)                      # fluorescent runs: 16 segments of 1.5 m per 24 m
# Watts per lit segment / troffer, and the angle they spread to. Louvred fittings throw their light down: bright pools, dark walls and ceilings.
# LOUVRES=0 bakes with bare tubes, which light a hall evenly.
LOUVRES=os.environ.get('LOUVRES','1')=='1'; P_TUBE,S_TUBE=(42.0,92) if LOUVRES else (34.0,180); P_TROF,S_TROF=(36.0,112) if LOUVRES else (24.0,180)
COOL=(.90,1.0,.93)
# After midnight somebody saves electricity: three segments on, five off, the two runs out of step. Light falls in pools from alternating sides.
STAGGER={(0,i) for i in range(16) if i not in (1,2,3,9,10,11)}|{(1,i) for i in range(16) if i not in (5,6,7,13,14,15)}

# ------------------------------------------------------------------ floors
def floor_centre(m, x0=-12, x1=12, mat='terrazzo', border=True, joints=True):
    m.add(K.floor_quad(x0,-CW,x1,CW,0,mat),1.0)
    if border:
        for s in (-1,1):
            m.add(K.floor_quad(x0,min(s*CW,s*CE),x1,max(s*CW,s*CE),0,'terrazzo_dark'),.8)
            for y in (CW,CE): m.detail(K.box((x1-x0,.010,.004),((x0+x1)/2,s*y,.0005),'brass'))
    if joints:                                  # zinc divider strips in the terrazzo
        x=math.ceil(x0/3)*3
        while x<=x1-.2:
            if x>x0+.2: m.detail(K.box((.006,2*CW,.003),(x,0,.0002),'steel_dark'))
            x+=3
def joint(m, x, y0=-HW, y1=HW):
    """Expansion joint across the floor at a cell boundary (each cell contributes its half)."""
    s=1 if x>0 else -1; m.detail([K.box((.07,y1-y0,.006),(x-s*.035,(y0+y1)/2,.001),'steel'),K.box((.012,y1-y0,.007),(x-s*.004,(y0+y1)/2,.001),'rubber_black')])
def floor_side(m, side, x0=-12, x1=12, mat='carpet_gate', grille=True, y1=HW):
    s=side; g=CG if grille else y1
    m.add(K.floor_quad(x0,min(s*CE,s*g),x1,max(s*CE,s*g),0,mat),1.0)
    if grille:
        m.add(K.floor_quad(x0,min(s*CG,s*HW),x1,max(s*CG,s*HW),0,'terrazzo_dark'),.6)
        m.detail([K.box((x1-x0,.26,.012),((x0+x1)/2,s*(HW-.24),.004),'perforated'),K.box((x1-x0,.012,.010),((x0+x1)/2,s*CG,.002),'steel')])

# ------------------------------------------------------------------ light fittings
def lens(x0,y0,x1,y1,z,mat,along='x'):
    q=[0,3,2,1]; P=[(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)]; uv=(lambda p:(p[0]-x0,p[1]-y0)) if along=='x' else (lambda p:(p[1]-y0,p[0]-x0))
    return K.from_data(P,[q],mat,[[uv(P[i]) for i in q]],'lens',smooth=False)
def lens_off(x0,y0,x1,y1,z,e=.03):
    """Unlit cover: an inset ring of vertices keeps the corner occlusion at the edge instead of darkening the whole pane."""
    X=(x0,x0+e,x1-e,x1); Y=(y0,y0+e,y1-e,y1); P=[(x,y,z) for y in Y for x in X]; F=[[j*4+i,(j+1)*4+i,(j+1)*4+i+1,j*4+i+1] for j in range(3) for i in range(3)]
    return K.from_data(P,F,'laminate_white',[[(P[i][0],P[i][1]) for i in f] for f in F],'lens_off',smooth=False)
def luminaire(m, x, y, z, L=SEG, state='on', group='own', light=True):
    """One segment of the continuous fluorescent run, lens facing down."""
    mat={'on':'em_tube','flick':'em_flick','off':'laminate_white'}[state]
    b=(x-L/2+.018,y-.068,x+L/2-.018,y+.068,z-.052); m.detail(lens_off(*b) if state=='off' else lens(*b,mat))
    if light and state!='off': m.light('flick' if state=='flick' else group,(x,y,z-.06),(L-.04,.136),P_TUBE,COOL,spread=S_TUBE)
def luminaire_housing(m, x0, x1, y, z):
    for s in (-1,1): m.detail(K.box((x1-x0,.022,.075),((x0+x1)/2,y+s*.079,z-.0375),'paint_white',.003))
    m.detail(K.floor_quad(x0,y-.07,x1,y+.07,z-.012,'paint_grey',down=True))
    x=x0
    while x<=x1+1e-6: m.detail(K.box((.034,.15,.05),(min(max(x,x0+.017),x1-.017),y,z-.03),'paint_white')); x+=SEG
def troffer(m, x, y, z=HS, state='on', group='own', light=True, power=P_TROF, along='x'):
    """600 x 1200 recessed fitting aligned with the ceiling grid."""
    a,b=(1.2,.6) if along=='x' else (.6,1.2); mat={'on':'em_troffer','flick':'em_flick','off':'laminate_white'}[state]
    q=(x-a/2+.045,y-b/2+.045,x+a/2-.045,y+b/2-.045,z-.004); m.detail(lens_off(*q) if state=='off' else lens(*q,mat,along))
    for q in (((a,.045,.012),(0,b/2-.0225)),((a,.045,.012),(0,-b/2+.0225)),((.045,b-.09,.012),(a/2-.0225,0)),((.045,b-.09,.012),(-a/2+.0225,0))): m.detail(K.box(q[0],(x+q[1][0],y+q[1][1],z-.006),'paint_white',.002))
    m.detail(K.box(((.004,b-.09,.006) if along=='x' else (a-.09,.004,.006)),(x,y,z-.006),'paint_white'))
    if light and state!='off': m.light('flick' if state=='flick' else group,(x,y,z-.02),(a-.1,b-.1),power,COOL,spread=S_TROF)

# ------------------------------------------------------------------ ceilings
def ceiling_centre(m, x0=-12, x1=12, off=(), flick=(), lines=LINES, planks=True):
    """Linear metal plank ceiling with fluorescent runs. off/flick: sets of (line index, segment index), segment 0 starts at x0."""
    m.add(K.floor_quad(x0,-CB,x1,CB,HC,'paint_white',down=True),.5); cx=(x0+x1)/2
    if planks:
        edges=[-CB]+[y+d for y in lines for d in (-.09,.09)]+[CB]
        for a,b in zip(edges[::2],edges[1::2]):
            n=max(1,round((b-a)/.295)); 
            for i in range(n+1):
                y=a+(b-a)*i/n
                if 0<i<n or abs(y)<CB-.01: m.detail(K.floor_quad(x0,y-.009,x1,y+.009,HC-.002,'void_black',down=True))
    n=int(round((x1-x0)/SEG))
    for li,y in enumerate(lines):
        luminaire_housing(m,x0,x1,y,HC)
        for i in range(n): luminaire(m,x0+SEG*(i+.5),y,HC,SEG,'off' if (li,i) in off else 'flick' if (li,i) in flick else 'on')
def ceiling_side(m, side, x0=-12, x1=12, on=(), flick=(), rows=(7.5,10.5), xs=(-9.6,-4.8,0,4.8,9.6), y1=HW, fixtures=True, missing=None, mat='acoustic'):
    """Acoustic tile bay with troffers. on/flick: sets of (row,index). missing: (x,y) centre of a missing 600 mm tile."""
    s=side; m.add(K.floor_quad(x0,min(s*CB,s*y1),x1,max(s*CB,s*y1),HS,mat,down=True),.55)
    for r,y in enumerate(rows):
        for i,x in enumerate(xs):
            if x0<x<x1: troffer(m,x,s*y,HS,'on' if (r,i) in on else 'flick' if (r,i) in flick else 'off')
    if fixtures:
        for i,x in enumerate((-10.8,-6.6,-1.8,2.4,7.2,11.4)):
            if x0<x<x1:
                opt=[('sprinkler',9.0),('speaker_ceiling',9.0),('smoke_detector',6.3)][i%3]
                try: m.put(opt[0],(x,s*(opt[1]+.3*(i%2)),HS))
                except KeyError: pass
        for x in (-7.5,7.5):
            if x0<x<x1:
                try: m.put('vent_diffuser',(x-.6,s*6.3,HS))
                except KeyError: pass
    if missing:
        x,y=missing; m.detail(K.floor_quad(x-.29,y-.29,x+.29,y+.29,HS-.003,'void_black',down=True))
        for dx,dy,a,b in ((0,.3,.62,.024),(0,-.3,.62,.024),(.3,0,.024,.58),(-.3,0,.024,.58)): m.detail(K.box((a,b,.03),(x+dx,y+dy,HS-.004),'paint_white'))
def bulkhead(m, side, x0=-12, x1=12, z0=HS, z1=HC, mat='plaster_white'):
    s=side; v=[(x0,s*CB,z0),(x1,s*CB,z0),(x1,s*CB,z1),(x0,s*CB,z1)]; f=[0,3,2,1] if s<0 else [0,1,2,3]
    m.add(K.from_data(v,[f],mat,[[(v[i][0],v[i][2]) for i in f]],'bulkhead',smooth=False),.55)
    m.detail([K.box((x1-x0,.05,.05),((x0+x1)/2,s*(CB+.01),z0+.005),'alu',.004),K.box((x1-x0,.012,.02),((x0+x1)/2,s*(CB-.004),z1-.012),'void_black')])

# ------------------------------------------------------------------ verticals
def column(m, x, y, z1=HS, r=.35, number=None):
    m.add(K.cyl(r,1.10,(x,y,0),'steel',28,caps=False),.6); m.add(K.cyl(r-.006,z1-1.10,(x,y,1.10),'paint_white',28,caps=False),.6)
    m.detail([K.lathe([(r+.004,1.085),(r+.014,1.09),(r+.014,1.115),(r-.006,1.12)],'alu',28,(x,y,0)),K.lathe([(r,0),(r+.022,0),(r+.022,.075),(r+.012,.09),(r,.095)],'rubber_black',28,(x,y,0)),K.lathe([(r-.006,z1-.09),(r+.02,z1-.085),(r+.02,z1),(r-.006,z1)],'alu',28,(x,y,0))])
def columns(m, xs=(-6,6), y=5.7, sides=(-1,1)):
    for x in xs:
        for s in sides: column(m,x,s*y)
def frame(m, x, centre=True, sides=(-1,1), pilasters=True, y1=HW):
    """Structural portal at a cell boundary: hides the seam between two baked modules and gives the hall its rhythm."""
    s=1 if x>0 else -1; c=x-s*.14
    if centre: m.add(K.box((.28,2*CB,.30),(c,0,HC-.15),'plaster_white',.006),.5)
    for q in sides:
        m.add(K.box((.28,y1-CB,.20),(c,q*(CB+y1)/2,HS-.10),'plaster_white',.006),.5)
        if pilasters:
            m.add(K.box((.28,.50,HS-.2),(c,q*(CB+.25),(HS-.2)/2),'plaster_white',.012,2),.6)
            m.detail([K.box((.30,.52,.11),(c+s*-.004,q*(CB+.25),.055),'rubber_black',.004),K.box((.292,.512,.9),(c,q*(CB+.25),.58),'steel',.006)])
def frames(m, **k): frame(m,-12,**k); frame(m,12,**k); joint(m,-12); joint(m,12)

# ------------------------------------------------------------------ curtain wall
def window_wall(m, side, x0=-12, x1=12, pitch=2.0, gaps=(), rail=True, blinds=(), z1=HS):
    """Floor-to-ceiling glazing. gaps: [(xa,xb)] left free for doors. blinds: {(bay index): drop 0..1}."""
    s=side; y=s*HW; spans=[]; a=x0
    for ga,gb in sorted(gaps): spans.append((a,ga)); a=gb
    spans.append((a,x1)); sill,head,tr=.12,z1-.06,2.62
    for a,b in spans:
        if b-a<.05: continue
        cx,L=(a+b)/2,b-a
        m.detail([K.box((L,.16,sill),(cx,y-s*.05,sill/2),'alu_dark',.004),K.box((L,.12,.06),(cx,y-s*.05,head),'alu_dark',.003),K.box((L,.11,.055),(cx,y-s*.045,tr),'alu_dark',.004)])
        m.add(K.quad(L,z1-head+.03,(cx,y-s*.001,(z1+head)/2),(0,0,0 if s>0 else 180),'paint_dark'),.2)
        k=math.ceil((a-1e-6)/pitch); xs=[a+.03]+[i*pitch for i in range(k,int(math.floor((b+1e-6)/pitch))+1) if a+.3<i*pitch<b-.3]+[b-.03]
        for x in xs: m.detail(K.box((.06,.17,z1-.1),(x,y-s*.06,z1/2),'alu_dark',.005))
        v=[(a,y+s*.0,sill),(b,y,sill),(b,y,head),(a,y,head)]; f=[0,1,2,3] if s>0 else [1,0,3,2]
        m.window(K.from_data([v[i] for i in f],[[0,1,2,3]],'glass_clear',[[(v[i][0],v[i][2]) for i in f]],'pane',smooth=False))
        if rail:
            m.detail([K.tube([(a+.1,y-s*.27,1.02),(b-.1,y-s*.27,1.02)],.021,'steel',10)]+[K.tube([(x,y-s*.12,.97),(x,y-s*.27,.97),(x,y-s*.27,1.0)],.008,'steel',6) for x in xs[1:-1]])
        for i,x in enumerate(xs[:-1]):
            m.detail(K.box((xs[i+1]-x-.08,.07,.075),((x+xs[i+1])/2,y-s*.12,head-.075),'alu',.006))
            d=blinds.get(i,0) if isinstance(blinds,dict) else 0
            if d: 
                h=d*(head-.15); m.add(K.quad(xs[i+1]-x-.12,h,((x+xs[i+1])/2,y-s*.12,head-.11-h/2),(0,0,0 if s>0 else 180),'fabric_grey'),.5); m.detail(K.box((xs[i+1]-x-.12,.022,.03),((x+xs[i+1])/2,y-s*.12,head-.12-h),'alu',.004))
def wall_side(m, side, x0, x1, y, z1=HS, mat='laminate_white', panel=1.2, skirting=True, dens=.7, face=None):
    """Panelled wall parallel to the concourse at |y|, facing the walkway (face=-side) unless face says otherwise."""
    s=side; f=-s if face is None else face; L=x1-x0; cx=(x0+x1)/2
    m.add(K.quad(L,z1,(cx,s*y,z1/2),(0,0,0 if f<0 else 180),mat),dens)
    k=math.ceil((x0+.2)/panel); 
    while k*panel<x1-.2: m.detail(K.box((.008,.004,z1),(k*panel,s*y+f*.001,z1/2),'void_black')); k+=1
    if skirting: m.detail(K.box((L,.014,.12),(cx,s*y+f*.006,.06),'steel',.002))
def wall_cross(m, x, y0, y1, face, z1=HS, mat='laminate_white', dens=.7, skirting=True):
    """Wall across a side bay at x, facing +x or -x (face=+1/-1)."""
    y0,y1=min(y0,y1),max(y0,y1); m.add(K.quad(y1-y0,z1,(x,(y0+y1)/2,z1/2),(0,0,90 if face>0 else -90),mat),dens)
    if skirting: m.detail(K.box((.014,y1-y0,.12),(x+face*.006,(y0+y1)/2,.06),'steel',.002))

def exit_sign(m, x, y, z=HS, rot=90, power=4.0):
    """Hung exit sign and the green it leaves on everything around it. In a hall without tubes it is the only light with an opinion."""
    m.put('exit_box',(x,y,z),rot); a=math.radians(rot)
    for s in (-1,1): m.light('accent',(x+s*math.sin(a)*.10,y-s*math.cos(a)*.10,z-.36),(.40,.17),power*.5,(.10,1,.36),(s*62,0,rot))
# ------------------------------------------------------------------ things people leave behind
SEAT_PITCH=.59
def on_seat(m, item, bench, i, group=1, n=4):
    """Something left on seat i of the bench (x, y, rot) with n seats. For the *_on_seat props, which are modelled on a seat."""
    x,y,rot=bench; X=(i-(n-1)/2)*SEAT_PITCH; a=math.radians(rot); m.put(item,(x+X*math.cos(a),y+X*math.sin(a),0),rot,group)
def by_seat(m, item, bench, i, dy=-.62, rot=0, group=1, n=4):
    """Something on the floor in front of (dy < 0) seat i."""
    x,y,r=bench; X=(i-(n-1)/2)*SEAT_PITCH; a=math.radians(r); m.put(item,(x+X*math.cos(a)-dy*math.sin(a),y+X*math.sin(a)+dy*math.cos(a),0),r+rot,group)
def velvet(m, pts, group=1, closed=False):
    """Brass posts joined by red rope. Neighbouring points have to be 1.5 m apart."""
    n=len(pts); D=[math.degrees(math.atan2(pts[(i+1)%n][1]-pts[i][1],pts[(i+1)%n][0]-pts[i][0])) for i in range(n if closed else n-1)]
    for i,(x,y) in enumerate(pts):
        a=D[i-1] if (i or closed) else D[0]; b=D[i] if i<len(D) else a; m.put('stanchion_velvet',(x,y,0),a+((b-a+180)%360-180)/2,group)
    for i,d in enumerate(D): p,q=pts[i],pts[(i+1)%n]; m.put('rope_velvet',((p[0]+q[0])/2,(p[1]+q[1])/2,0),d,group)
def exhibit(m, x, y, item=None, rot=0, group=1, turn=0):
    """A square of velvet rope around something that does not deserve it."""
    a=math.radians(turn); c,s=math.cos(a)*.75,math.sin(a)*.75; velvet(m,[(x+u*c-v*s,y+u*s+v*c) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))],group,True)
    if item: m.put(item,(x,y,0),rot,group)

# ------------------------------------------------------------------ whole neighbours for the bake
def lights_only(m, group, xo, off=(), on=None):
    """Lights of a standard cell centred at xo, assigned to one group."""
    for li,y in enumerate(LINES):
        for i in range(16):
            if (li,i) not in off: m.light(group,(xo-12+SEG*(i+.5),y,HC-.06),(SEG-.04,.136),P_TUBE,COOL,spread=S_TUBE)
    for s in (-1,1):
        for r,i in (on or NIGHT[s]): m.light(group,((-9.6,-4.8,0,4.8,9.6)[i]+xo,s*(7.5,10.5)[r],HS-.02),(1.1,.5),P_TROF,COOL,spread=S_TROF)
NIGHT={1:((0,0),(0,3),(1,1)),-1:((0,1),(0,4),(1,3))}   # troffers left on at night on each side
def ghost_pier(m, xo, group, reach=24):
    """Simplified standard cell next door: blocks and bounces light during the bake and donates its own light as `group`."""
    x0,x1=(xo-12,xo+12); g=[]
    g.append(K.floor_quad(x0,-CW,x1,CW,0,'terrazzo')); g.append(K.floor_quad(x0,-CB,x1,CB,HC,'paint_white',down=True))
    for s in (-1,1):
        g+= [K.floor_quad(x0,min(s*CW,s*HW),x1,max(s*CW,s*HW),0,'carpet_gate'),K.floor_quad(x0,min(s*CB,s*HW),x1,max(s*CB,s*HW),HS,'acoustic',down=True),K.quad(24,HC-HS,(xo,s*CB,(HC+HS)/2),(0,0,0),'plaster_white')]
        g+= [K.cyl(.35,HS,(xo+dx,s*5.7,0),'paint_white',12,caps=False) for dx in (-6,6)]
        g+= [K.box((.07,.16,HS),(xo-12+2*i,s*(HW-.06),HS/2),'alu_dark') for i in range(13)]
        for q in (-1,1): g+=[K.box((.28,.5,HS),(xo+q*11.86,s*(CB+.25),HS/2),'plaster_white'),K.box((.28,HW-CB,.2),(xo+q*11.86,s*(CB+HW)/2,HS-.1),'plaster_white')]
    for q in (-1,1): g.append(K.box((.28,2*CB,.3),(xo+q*11.86,0,HC-.15),'plaster_white'))
    m.ghost_add(g); lights_only(m,group,xo,STAGGER)
def neighbours(m): ghost_pier(m,-24,'left'); ghost_pier(m,24,'right')
def outside_glow(m, sides=(-1,1)):
    """What little arrives from the apron: sodium amber low, cold blue-green high."""
    for s in sides:
        m.light('accent',(4,s*18,3.6),(22,3),900,(1,.50,.17),(-s*70,0,0)); m.light('accent',(-5,s*16,7.0),(26,5),420,(.30,.55,.80),(-s*48,0,0)); m.light('flash',(0,s*20,9),(40,10),4200,(.72,.82,1.0),(-s*58,0,0))
