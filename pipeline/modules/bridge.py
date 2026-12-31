"""Skybridge: one 24 m segment of the glazed bridge between two piers; three in a row cross 72 m of open apron.

Module x runs along the bridge. The inside is 8.0 x 3.2 m, the size of the portals in the hub and the junctions, and every
border cuts a portal frame in half, so that the joint between two bakes always hides behind steel. The place is kept dark on
purpose: light sits in slots at the floor, like the edge lights of a runway, and the glass stays a window instead of a mirror.

 y: -4.0 glass | -3.2 .. -.95 carpet runner | .76 .. 3.7 two moving walkways | 4.0 glass      z: trusses below the floor, apron at -4.5
"""
import math
from kit import arch as A, core as K
from kit.module import Module
from modules.transit import seg, strip, strut, beam, pane, lens, walkway, between, DECK, PLATE, PIT, SODIUM

W,H=4.0,3.2                                      # glass line, ceiling
PITCH=2.0                                        # glazing module; every third mullion is a portal frame
RUN=(-3.20,-.95)                                 # carpet runner
SLOT=(-2.45,-1.75)                               # service slot in the ceiling, above the runner
DOOR=(2.0,4.0)                                   # the way out, in the south glass
LANES=(1.485,2.965)                              # keep right: the near lane runs towards +x
GROUND=-4.5
NIGHT=(.90,1.0,.93); EDGE=(1,.97,.92)

# ------------------------------------------------------------------ parts that the segment and its neighbours in the bake share
RIB_PATH=[(-3.93,-.34),(-3.93,3.13),(3.93,3.13),(3.93,-.34)]
def rib(x, w, n=7):
    """Portal frame bent from one flat box section, with round corners like the inside of an aircraft."""
    return K.sweep([(-.11,-w/2),(.11,-w/2),(.11,w/2),(-.11,w/2)],[(x,y,z) for y,z in RIB_PATH],'paint_white',.62,n,caps=False,sharp=40,name='rib')
def mullions(): return [(i*PITCH,s) for s in (-1,1) for i in range(-5,6) if i%3]
RIBS=((-11.97,.06),(-6,.12),(0,.12),(6,.12),(11.97,.06))
KERB=[(.0,.0),(.0,.052),(.045,.060),(.045,.104),(.0,.112),(.0,.170),(.016,.186),(.185,.186)]             # (depth towards the glass, height)
def kerb(s): return [(s*(3.72+d),z) for d,z in KERB][::s]
def kerb_spans(s): return [(-12,DOOR[0]),(DOOR[1]-.75,12)] if s<0 else [(-12,12)]
def lamps(s):
    """Edge lights, one per pane. Every third hangs on the emergency circuit and never goes out."""
    for i in range(12):
        x=-11+2*i
        if s<0 and DOOR[0]<x<DOOR[1]: continue
        yield x,('accent' if (i+(1 if s>0 else 0))%3==0 else 'own')

# ------------------------------------------------------------------ inside
def floor(m):
    y0,y1=LANES[0]-DECK-.005,LANES[1]+DECK+.005; X=PLATE+.01
    for a,b in ((-W,RUN[0]),(RUN[1],y0),(y1,W)): m.add(K.floor_quad(-12,a,12,b,0,'terrazzo_dark'),1.0)
    m.add(K.floor_quad(-12,RUN[0],12,RUN[1],0,'carpet_gate'),1.0)
    for f in (-1,1): m.add(K.floor_quad(min(f*X,f*12),y0,max(f*X,f*12),y1,0,'terrazzo_dark'),1.0)
    m.add(K.floor_quad(-X,y0,X,y1,-PIT,'void_black'),.15)
    for y in RUN: m.detail(strip([(y-.014,.0045),(y+.014,.0045)],seg(-12,12,12),'alu'))
    Y=seg(-3.74,3.74,10)                                                                                    # the bridge moves: a joint every 24 m
    for f in (-1,1):
        for a,b,z,mt in ((11.900,11.910,.0050,'alu'),(11.910,11.985,.0042,'paint_grey'),(11.985,11.990,.0050,'alu'),(11.990,12.0,.0042,'rubber_black')): m.detail([K.floor_quad(min(f*a,f*b),p,max(f*a,f*b),q,z,mt) for p,q in zip(Y,Y[1:])])
    walkway(m,LANES[0],1,0); walkway(m,LANES[1],-1,1); between(m,*LANES)
def glazing(m):
    a,b=DOOR; d=a+1.15
    for s in (-1,1):
        for q0,q1 in ([(-12,a),(b,12)] if s<0 else [(-12,12)]): pane(m,q0,q1,s*W,-.02,3.17,s)
        m.detail(strip([(s*3.90,3.20),(s*3.90,3.11),(s*4.03,3.11),(s*4.03,3.20)][::-s],seg(-12,12,12),'alu_dark'))
    pane(m,a,b,-W,2.22,3.17,-1); pane(m,d,b,-W,.09,2.12,-1)
    for x,s in mullions():
        if s>0 or x not in DOOR: m.detail([K.box((.042,.13,1.6),(x,s*3.955,z),'alu_dark',.004) for z in (.8,2.4)])
    for x,w in RIBS:                                                                                        # those on the border are shared with the next segment
        m.add(rib(x,w),.7)
        for s in (-1,1): m.detail([K.box((w+.012,.235,.10),(x,s*3.93,.05),'rubber_black',.004)]+[K.cyl(.011,.006,(x+dx,s*3.818,z),'steel',8,rot=(s*90,0,0)) for z in (.30,.42) for dx in ((-.03,.03) if w>.1 else (0,))])
    for s in (-1,1):
        for q0,q1 in ([(-11.9,a-.12),(b+.12,11.9)] if s<0 else [(-11.9,11.9)]): m.detail(K.tube([(x,s*3.80,1.02) for x in seg(q0,q1,max(1,round((q1-q0)/2)))],.021,'steel',10))
        m.detail([K.tube([(x,s*3.90,.955),(x,s*3.80,.955),(x,s*3.80,1.0)],.008,'steel',6,.03,3) for x,t in mullions() if t==s and not (s<0 and x in DOOR)])
def edge_lights(m):
    for s in (-1,1):
        for a,b in kerb_spans(s): n=max(1,round((b-a)/2)); m.add(strip(kerb(s),seg(a,b,n),'alu_dark'),.45); m.detail(strip([(s*3.775,.1875),(s*3.885,.1875)][::s],seg(a,b,n),'perforated'))
        if s<0: m.detail([K.box((.012,.19,.186),(x,-3.815,.093),'alu_dark') for x in (DOOR[0]-.006,DOOR[1]-.744)])
        for x,g in lamps(s):
            m.detail(lens(x-.46,x+.46,s*3.757,.064,.100,-s,'em_white' if g=='accent' else 'em_troffer')); m.detail([K.box((.012,.04,.046),(x+q*.468,s*3.742,.082),'alu') for q in (-1,1)])
            m.light(g,(x,s*3.715,.085),(.92,.045),5.5,EDGE if g=='accent' else NIGHT,(-s*84,0,0))
def ceiling(m):
    xs=seg(-12,12,6); a,b=SLOT
    m.add(K.floor_quad(-12,-3.99,12,a,H,'paint_grey',down=True),.3); m.add(K.floor_quad(-12,b,12,3.99,H,'paint_grey',down=True),.3)
    for y in [a-.48*k for k in range(1,4)]+[b+.48*k for k in range(1,12)]: m.detail(K.floor_quad(-12,y-.007,12,y+.007,H-.002,'void_black',down=True))
    # service slot: everything that keeps the bridge alive runs in here
    m.add(strip([(b,H),(b,H+.36),(a,H+.36),(a,H)],xs,'paint_dark'),.25); m.detail([strip([(y+.012,H+.004),(y+.012,H-.012),(y-.012,H-.012),(y-.012,H+.004)],xs,'alu') for y in (a,b)])
    m.detail(K.tube([(x,a+.12,H+.20) for x in seg(-12,12,8)],.030,'paint_red',8,caps=False)); m.detail(K.tube([(x,b-.10,H+.26) for x in seg(-12,12,8)],.017,'steel',6,caps=False)); m.detail(strip([(a+.50,H+.31),(a+.50,H+.25),(a+.24,H+.25),(a+.24,H+.31)],xs,'perforated'))
    for f in (-1,1): m.add(K.quad(b-a,.375,(f*11.955,(a+b)/2,H+.1775),(0,0,-90*f),'plaster_grey'),.6); m.detail([K.cyl(.050,.012,(f*11.948,y,z),'plastic_red',12,rot=(0,90,0)) for y,z in ((a+.12,H+.20),(b-.10,H+.26))]+[K.box((.012,.30,.09),(f*11.950,a+.37,H+.28),'plastic_red')])      # fire stop at the joint, with red mastic round the pipes
    for x in (-10.5,-4.5,1.5,7.5): m.detail([K.box((.03,.05,.16),(x,a+.12,H+.27),'steel_dark'),K.cyl(.034,.06,(x+.7,a+.12,H+.20),'paint_red',8,rot=(0,90,0))])
    c=(a+b)/2+.06
    for x,st in ((-9,'on'),(-3,'off'),(3,'on'),(9,'flick')):                                                # few fittings, one of them spent, one going
        m.detail(K.box((1.34,.15,.085),(x,c,H+.19),'paint_white',.006)); mat={'on':'em_tube','flick':'em_flick'}.get(st); q=(x-.60,c-.055,x+.60,c+.055,H+.146)
        m.detail(A.lens(*q,mat) if mat else A.lens_off(*q))
        if mat: m.light('flick' if st=='flick' else 'own',(x,c,H+.135),(1.18,.11),20,NIGHT)
    for p,x,y,z in (('sprinkler',-6.7,a+.12,H+.17),('sprinkler',5.3,a+.12,H+.17),('speaker_ceiling',-5.2,1.0,H),('speaker_ceiling',6.8,1.0,H),('smoke_detector',.7,-.6,H),('camera_dome',-11.2,-.9,H)): m.put(p,(x,y,z))

def way_out(m):
    """A real emergency exit half way across: door, panic bar, green light, a landing with a rail all round, and no stairs."""
    y=-W; a,b=DOOR; d=a+1.15; x0,x1=a+.055,d-.055; c=(x0+x1)/2
    m.detail([K.box((.09,.17,H-.02),(x,y+.02,H/2),'alu_dark',.006) for x in (a,d,b)]+[K.box((b-a,.15,.10),((a+b)/2,y+.02,2.17),'alu_dark',.006),K.box((b-d-.09,.12,.09),((b+d)/2,y+.02,.045),'alu_dark',.004),K.box((1.07,.26,.018),((a+d)/2,y+.02,.009),'steel',.004)])
    m.detail([K.box((.085,.05,2.07),(x,y+.03,1.055),'alu',.008,2) for x in (x0+.0425,x1-.0425)]+[K.box((x1-x0-.17,.05,.09),(c,y+.03,2.045),'alu',.006),K.box((x1-x0-.17,.05,.26),(c,y+.03,.15),'alu',.006)])
    m.detail([K.box((x1-x0-.10,.045,.055),(c,y+.115,1.02),'steel',.012,2),K.box((.07,.075,.12),(x0+.05,y+.09,1.02),'plastic_black',.01),K.box((.07,.075,.12),(x1-.05,y+.09,1.02),'plastic_black',.01),K.box((.26,.07,.06),(x0+.17,y+.10,2.02),'alu_dark',.01),K.tube([(x0+.26,y+.10,2.03),(x0+.44,y+.20,2.035),(x0+.62,y+.10,2.12)],.009,'steel',6)])
    pane(m,x0+.08,x1-.08,y+.03,.28,2.0,-1)
    # a mat for wet shoes, the sign and its light
    m.detail([K.box((.96,.60,.014),(c,y+.62,.007),'rubber_black',.004),K.box((.86,.50,.004),(c,y+.62,.0155),'fabric_black')])
    m.detail([K.box((.56,.075,.27),(c,y+.115,2.46),'paint_white',.006)]+[K.box((.02,.02,.58),(c+q,y+.115,2.88),'alu') for q in (-.2,.2)]); m.anchor('exit',(c,y+.1565,2.46),180,w=.52,h=.23,dir='ahead'); m.light('accent',(c,y+.19,2.46),(.5,.2),3.0,(.10,1,.36),(78,0,0))
    m.detail(K.box((.32,.014,.45),((b+d)/2,y+.080,1.52),'paint_grey',.004)); m.anchor('notice',((b+d)/2,y+.0905,1.52),180,w=.30,h=.43,notice=dict(look='care',icon='exit',title='Way out',body=['This door is not locked.','Please look at the weather before you leave.']))
    # outside: a lamp, a grating on two brackets, a rail on all three sides
    m.detail([K.box((.34,.13,.10),(c,y-.10,2.42),'paint_dark',.02),K.floor_quad(c-.14,y-.155,c+.14,y-.055,2.368,'em_white',down=True)]); m.light('accent',(c,y-.115,2.35),(.28,.10),16,EDGE,(-20,0,0))
    L0,L1,y1,z=a-.10,b+.15,-W-1.30,-.05
    m.detail([K.box((L1-L0,1.14,.035),((L0+L1)/2,-W-.72,z),'perforated'),K.box((L1-L0,.07,.12),((L0+L1)/2,y1,z-.02),'paint_grey'),K.box((.07,1.2,.12),(L0,-W-.72,z-.02),'paint_grey'),K.box((.07,1.2,.12),(L1,-W-.72,z-.02),'paint_grey')])
    m.detail([K.tube([(L0,-W-.14,h),(L0,y1,h),(L1,y1,h),(L1,-W-.14,h)],r,'steel',8,.08,3) for h,r in ((1.05,.024),(.55,.016))]+[K.tube([(x,q,0),(x,q,1.05)],.018,'steel',8) for x,q in ((L0,-W-.20),(L0,y1),((L0+L1)/2,y1),(L1,y1),(L1,-W-.20))])
    m.detail([strut((x,y1+.05,z-.08),(x,-W-.10,-.95),.06,'paint_grey') for x in (L0+.12,L1-.12)])

# ------------------------------------------------------------------ what the gates see
def outside_of_it(m):
    """Roof with gutters, slab edge, two trusses with everything that hangs between them, one pair of legs."""
    xs=seg(-12,12,12)
    for s in (-1,1):
        eave=[(3.99,3.20),(4.30,3.20),(4.30,3.30),(4.34,3.30),(4.34,3.335),(4.47,3.335),(4.50,3.36),(4.50,3.49),(4.475,3.49),(4.475,3.39),(4.36,3.39),(4.36,3.60),(4.20,3.66)][::-1]; slab=[(3.99,-.02),(4.13,-.02),(4.13,-.30),(4.05,-.36),(3.90,-.36)]
        for p,mt in ((eave,'paint_grey'),(slab,'alu')): m.add(strip([(s*y,z) for y,z in p][::s],xs,mt),.35)
        m.detail([K.box((.012,.30,.34),(x,s*4.20,3.44),'void_black') for x in seg(-9,9,3)]+[K.box((.05,.13,.035),(x,s*4.41,3.505),'alu') for x in seg(-11,11,11)])
    m.add(K.floor_quad(-12,-4.2,12,4.2,3.66,'paint_grey'),.12); m.add(K.floor_quad(-12,-3.92,12,3.92,-.36,'paint_grey',down=True),.2)
    for y in seg(-3.6,3.6,8): m.detail(strip([(y+.05,-.36),(y+.03,-.40),(y-.03,-.40),(y-.05,-.36)],seg(-12,12,6),'paint_grey'))                                                # ribs of the steel deck
    zt,zb=-.50,-1.46
    for s in (-1,1):                                                                                        # trusses, three metres to the panel
        y=s*2.7; m.detail([beam(seg(-12,12,8),y,z,.17,.17,'paint_grey') for z in (zt,zb)])
        for i in range(8):
            x0=-12+3*i; up=i%2==0; m.detail(strut((x0,y,zb if up else zt),(x0+3,y,zt if up else zb),.10,'paint_grey'))
            if i: m.detail([K.box((.09,.09,zt-zb),(x0,y,(zt+zb)/2),'paint_grey'),K.box((.34,.012,.30),(x0,y-s*.092,zb+.10),'paint_grey')])
    for i in range(9):
        x=-12+3*i+(.07 if i==0 else -.07 if i==8 else 0); w=.14 if i%2==0 else .09; m.detail(K.box((w,5.4,w),(x,0,zb),'paint_grey'))
        if i%2==0: m.detail(K.box((w,8.1,.20),(x,0,-.46),'paint_grey'))
    m.detail([strut((-12+6*i,-2.7,zb),(-6+6*i,2.7,zb),.07,'paint_grey') for i in range(4)])
    for y,z,r,mt in ((-1.55,-.78,.085,'paint_grey'),(-1.20,-.74,.055,'paint_blue'),(1.05,-.80,.11,'steel_dark')):                                                                      # drain, water, chilled water
        m.detail(K.tube([(x,y,z) for x in seg(-12,12,8)],r,mt,8,caps=False))
        for x in (-7.5,-1.5,4.5,10.5): m.detail([K.cyl(r+.035,.05,(x-.025,y,z),mt,10,rot=(0,90,0)),K.box((.03,.03,abs(z)-.40),(x+.9,y,(z-.40)/2),'steel_dark')])
    m.detail([beam(seg(-12,12,8),y,-.86,.03,.08,'steel_dark') for y in (.15,.55)]+[K.box((.03,.40,.02),(x,.35,-.89),'steel_dark') for x in seg(-11.6,11.6,29)]+[K.tube([(x,y,-.85+.02*math.sin(x*1.7+y*9)) for x in seg(-12,12,24)],.022,'rubber_black',5,caps=False) for y in (.24,.31,.42)])
    legs(m,zb-.09)
    for x in (-6,6): m.detail([K.box((.62,.20,.11),(x,-.45,-1.60),'paint_grey',.02),K.floor_quad(x-.27,-.52,x+.27,-.38,-1.657,'em_white',down=True)]); m.light('accent',(x,-.45,-1.68),(.55,.14),46,(1,.96,.88))
def legs(m, zb):
    m.detail(K.box((.34,6.3,.26),(0,0,zb-.13),'paint_grey',.01))
    for s in (-1,1):
        m.detail(K.sweep([(.21*math.cos(2*math.pi*k/18),.21*math.sin(2*math.pi*k/18)) for k in range(18)],[(0,s*(.62+1.93*t),GROUND+.70+(zb-.26-GROUND-.70)*t) for t in (0,.25,.5,.75,1)],'paint_white',caps=False,name='leg'))
        m.detail([K.box((.50,.50,.04),(0,s*2.55,zb-.28),'paint_grey'),K.box((.62,.62,.05),(0,s*.62,GROUND+.70),'steel_dark')]+[K.cyl(.025,.07,(dx,s*.62+dy,GROUND+.72),'steel_dark',6) for dx in (-.25,.25) for dy in (-.25,.25)])
    m.add(K.box((1.5,2.7,.72),(0,0,GROUND+.36),'concrete',.05,2),.5); m.add(K.floor_quad(-3.4,-4.2,3.4,4.2,GROUND+.05,'concrete'),.5); m.detail([K.box((6.8,.14,.10),(0,s*4.2,GROUND+.03),'concrete') for s in (-1,1)]+[K.box((.14,8.5,.10),(s*3.4,0,GROUND+.03),'concrete') for s in (-1,1)])
    for i in range(9): m.detail([K.box((.012,.30,.22),(f*.752,-1.2+.3*i,GROUND+.50),'paint_yellow' if i%2 else 'rubber_black') for f in (-1,1)])
    for f in (-1,1):
        for y in (-3.4,-1.2,1.2,3.4): m.detail([K.cyl(.10,1.05,(f*2.7,y,GROUND+.05),'paint_yellow',14,.03),K.cyl(.102,.16,(f*2.7,y,GROUND+.62),'rubber_black',14,caps=False)])
    for s in (-1,1): m.detail([K.tube([(1.2,s*4.42,3.34),(1.2,s*4.42,-.45),(1.2,s*3.2,-1.15),(1.2,s*3.2,GROUND+.05)],.045,'paint_grey',8,.18,3)]+[K.box((.05,.10,.03),(1.2,s*4.37,z),'steel_dark') for z in (2.6,1.4,.2)])       # downpipes

# ------------------------------------------------------------------ light that comes from elsewhere
def neighbours(m):
    """The bridge goes on in both directions. One more segment each way is enough: light at the floor does not travel far."""
    a,b=SLOT; c=(a+b)/2+.06
    for o,g in ((-24,'left'),(24,'right')):
        G=[K.floor_quad(o-12,-W,o+12,W,0,'terrazzo_dark'),K.floor_quad(o-12,RUN[0],o+12,RUN[1],.001,'carpet_gate'),K.floor_quad(o-12,-4.2,o+12,4.2,3.66,'paint_grey'),K.floor_quad(o-12,-3.99,o+12,a,H,'paint_grey',down=True),K.floor_quad(o-12,b,o+12,3.99,H,'paint_grey',down=True),K.floor_quad(o-12,-3.9,o+12,3.9,-.36,'paint_grey',down=True)]
        G+=[rib(o+x,w,3) for x,w in RIBS]+[K.box((.042,.13,3.2),(o+x,s*3.955,1.6),'alu_dark') for x,s in mullions()]+[K.box((18,.10,.16),(o,y+q*.61,.08),'alu') for y in LANES for q in (-1,1)]
        for s in (-1,1): G+=[strip(kerb(s),[o+q[0],o+q[1]],'alu_dark') for q in kerb_spans(s)]+[K.box((24,.36,.34),(o,s*4.18,3.43),'paint_grey'),K.box((24,.14,.34),(o,s*4.06,-.19),'alu')]
        m.ghost_add(G)
        for x in (-9,3,9): m.light(g,(o+x,c,H+.135),(1.18,.11),20,NIGHT)
        for s in (-1,1):
            for x,kind in lamps(s):
                if kind=='own': m.light(g,(o+x,s*3.715,.085),(.92,.045),5.5,NIGHT,(-s*84,0,0))
                elif abs(o+x)<18: m.light('accent',(o+x,s*3.715,.085),(.92,.045),5.5,EDGE,(-s*84,0,0))             # always on, so it lights both sides of the joint
    m.ghost_add(K.floor_quad(-60,-60,60,60,GROUND,'asphalt'))
def apron(m):
    """The flood mast stands so far away that its shadows line up across the joints between segments."""
    d=1500; el,az=24,20; ce=math.cos(math.radians(el))
    m.light('accent',(d*math.sin(math.radians(az))*ce,-d*math.cos(math.radians(az))*ce,d*math.sin(math.radians(el))),(1.7,1.7),1.5e7,SODIUM,(90-el,0,az))
    m.light('accent',(-4,17,6.0),(40,5),260,(.30,.55,.80),(-52,0,0)); m.light('accent',(4,-18,2.4),(40,3),240,SODIUM,(74,0,0))
    for s in (-1,1): m.light('flash',(0,s*22,8),(60,10),4200,(.72,.82,1.0),(-s*62,0,0))

def build():
    m=Module('bridge',half=(12,12),height=3.2,axis='bridge')
    floor(m); glazing(m); edge_lights(m); ceiling(m); way_out(m); outside_of_it(m); neighbours(m); apron(m)
    for s in (-1,1): m.block(-12,s*3.70,12,s*12)
    # ---- left behind: six stories, any combination of them and the last one rarely
    m.put('umbrella_folded',(3.52,-3.16,0),81,1); m.put('suitcase_hard_tall',(-7.4,-3.35,0),12,1)                      # 1 out for a moment
    m.put('sign_wet',(-.6,-1.9,0),12,2); m.put('mug',(1.05,-3.80,.187),200,2)                                            # 2 the carpet is wet, although it has not rained in here
    m.put('trolley',(7.6,-3.05,0),97,3); m.put('cup_paper',(-3.2,-3.80,.187),0,3)                                         # 3 it rolled until the bridge was level
    m.put('wheelchair',(-5.0,-2.90,0),4,4); m.put('scarf_drop',(-3.95,-2.05,0),35,4)                                      # 4 a place at the window
    for x,y,r in ((-1.9,-1.35,70),(-.5,-1.75,12),(.75,-1.60,-35),(1.75,-2.45,-60)): m.put('boardingpass',(x,y,.001),r,5)   # 5 this way
    m.put('passport',(2.72,-3.30,.018),24,5)
    for k,x in enumerate((4.35,4.79,5.21,5.66,6.10)): m.put('shoes_pair',(x,-3.44+.012*(k%2),0),(2,-3,1,4,-12)[k],6)        # 6 the others
    for x,y,r,k in ((-8.9,-3.25,0,'window'),(5.2,-3.25,0,'window'),(10.9,3.05,180,'window'),(-10.8,.2,-90,None)): m.anchor('stand',(x,y,0),r,**(dict(look=k) if k else {}))
    m.extra.update(walk_seed=(0,-2.2),env_pos=[0,1.6,1.6],env_half=[12,4],glass=dict(rain=1.5,tint=.90,mirror=.9),probe_grid=dict(nx=13,nz=17,ys=[-4.1,-2.4,-.95,.12,.6,1.1,2.1,2.95,4.2]))
    m.extra['views']=[((-11.2,-2.2,1.62),(12,-1.4,1.5),20),((-4,-2.2,1.62),(3.2,-4.0,1.5),24)]
    return m
