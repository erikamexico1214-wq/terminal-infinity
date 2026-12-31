"""Gate ∞. The same lounge as everywhere else, until one notices that every seat has been turned towards the door.

The boarding door in the +y window wall stands open (x = -1.2 .. 1.2, 2.3 m high) and the jet bridge of modules/jetway.py begins
behind it. Only the lane that leads there is properly lit. Blender axes: x along the concourse, the door at y = 12.
"""
import math
from kit import arch as A, core as K
from kit.module import Module
from modules import jetway as J

DOOR=(0.0,12.0); OW,OH=1.2,2.3; YI=11.64                        # opening: half width, height; room side of the door wall
WARM_WHITE=(1,.95,.86)
# rotation that makes something at (x,y) look at the door
def facing(x,y): return math.degrees(math.atan2(DOOR[0]-x,-(DOOR[1]-y)))
def ring(r,deg): a=math.radians(deg); return DOOR[0]+r*math.sin(a),DOOR[1]-r*math.cos(a)

# seats on circles around the door: (radius, angle off the axis). The gaps are the lane, the podium, the columns and the walkway.
SEATS_NEAR=((4.7,-69),(6.95,-24),(6.95,-45.5),(6.95,-67),(9.25,-55),(9.25,-70.5),(11.55,-64.5),
            (6.95,47),(6.95,67.5),(9.25,55.5),(9.25,70.5),(11.55,64.5))
SEATS_FAR=((19.55,-7.6),(19.55,7.6),(19.9,-22.2),(19.9,22.2),(22.0,-6.8),(22.0,6.8))

def leaf(m,s):
    """Glazed door leaf, folded back into the lounge and held by a magnet on the floor."""
    w,h,t=1.17,2.26,.046; st=.085; P=[]; G=[]
    P+=[K.box((st,t,h),(st/2,0,.012+h/2),'alu_dark',.004),K.box((st,t,h),(w-st/2,0,.012+h/2),'alu_dark',.004),K.box((w-2*st,t,.10),(w/2,0,.012+h-.05),'alu_dark',.004),K.box((w-2*st,t,.22),(w/2,0,.122),'alu_dark',.004),K.box((w-2*st,t*.9,.055),(w/2,0,1.02),'alu_dark',.004)]
    for q in (-1,1): P+=[K.tube([(st*.6,q*(t/2),1.02),(st*.6,q*(t/2+.055),1.02),(w-st*.6,q*(t/2+.055),1.02),(w-st*.6,q*(t/2),1.02)],.013,'steel',8,.025,3,caps=False),K.box((w-2*st,.002,.17),(w/2,q*(t/2+.001),.125),'steel')]
    P+=[K.cyl(.011,.11,(-.004,s*.026,z),'steel_dark',8) for z in (.20,1.10,1.98)]+[K.box((.26,.040,.055),(.17,-s*(t/2+.020),2.20),'alu_dark',.006)]
    for z0,z1 in ((.232,.992),(1.048,2.162)): G.append(K.quad(w-2*st,z1-z0,(w/2,0,(z0+z1)/2),(0,0,0),'glass_clear'))
    # rows of small printed squares, so that nobody walks into a door that is open anyway
    for i in range(13): P.append(K.quad(.022,.022,(.16+i*.071,-.0015,1.42),(0,0,0),'paint_white')); P.append(K.quad(.022,.022,(.16+i*.071,.0015,1.42),(0,0,180),'paint_white'))
    a=-90+8*s
    for o in P: m.detail(K.xform(o,(s*OW,YI-.03,0),(0,0,a)))
    for o in G: m.window(K.xform(o,(s*OW,YI-.03,0),(0,0,a)))
    e=(s*OW+1.10*math.cos(math.radians(a)),YI-.03+1.10*math.sin(math.radians(a))); m.detail([K.box((.05,.07,.13),(e[0]+s*.062,e[1],.065),'steel',.004),K.cyl(.028,.022,(e[0]+s*.032,e[1],.105),'steel_dark',12,rot=(0,90*s,0))])

def doorway(m):
    """Solid piece of wall between the windows, steel reveal, threshold, and everything screwed to it."""
    for s in (-1,1):
        m.add(K.box((.74,.36,A.HS),(s*1.63,YI+.18,A.HS/2),'laminate_grey',.004),.7); m.detail(K.box((.752,.375,.12),(s*1.63,YI+.18,.06),'steel',.003))
        m.add(K.box((.06,.44,OH+.06),(s*(OW+.03),YI+.17,(OH+.06)/2),'steel',.005,2),.6)
        for z in (1.16,2.32): m.detail(K.box((.742,.004,.006),(s*1.63,YI-.0005,z),'void_black'))
    m.add(K.box((2.52,.36,A.HS-OH-.06),(0,YI+.18,(A.HS+OH+.06)/2),'laminate_grey',.004),.7); m.add(K.box((2.52,.44,.06),(0,YI+.17,OH+.03),'steel',.005,2),.6)
    m.add(K.box((2*OW,.46,.012),(0,YI+.17,.003),'steel',.003),.8); m.detail([K.box((2*OW-.06,.012,.004),(0,YI+.03+.055*i,.0105),'steel_dark') for i in range(6)]+[K.box((2*OW,.05,.007),(0,YI-.085,.0015),'alu',.002)])
    for s in (-1,1): leaf(m,s)
    # the flight above the door; its display brings the gate number along
    m.detail([K.box((2.66,.17,.82),(0,YI-.08,2.93),'plastic_black',.012,2),K.box((2.68,.02,.012),(0,YI-.155,2.93-.415),'alu')])
    m.anchor('fids',(0,YI-.1665,2.93),0,w=2.52,h=.70,n=0,special='inf'); m.light('accent',(0,YI-.20,2.93),(2.4,.6),6,(1,.88,.66),(-90,0,0))
    # two lamps beside the door: do not board, board. The lower one is on
    x=1.66; m.detail([K.box((.13,.075,.27),(x,YI-.037,2.02),'plastic_black',.012,2)]+[K.lathe([(.040,0),(.046,.004),(.046,.030),(.040,.030)],'plastic_black',16,(x,YI-.074,z),(90,0,0)) for z in (2.082,1.958)]+[K.cyl(.038,.008,(x,YI-.074,2.082),'plastic_red',16,.003,rot=(90,0,0)),K.cyl(.038,.008,(x,YI-.074,1.958),'em_green',16,.003,rot=(90,0,0))])
    m.light('accent',(x,YI-.13,1.958),(.06,.06),.5,(.08,1,.2),(-90,0,0))
    # card reader, door release behind a cover, sockets, plant room hatch
    m.detail([K.box((.078,.026,.125),(x,YI-.013,1.16),'plastic_black',.008,2),K.box((.034,.003,.004),(x,YI-.027,1.198),'em_green'),K.box((.09,.045,.09),(x,YI-.022,1.36),'plastic_green',.006,2),K.box((.05,.004,.05),(x,YI-.046,1.36),'plastic_white',.002),K.box((.15,.012,.085),(x,YI-.006,.42),'plastic_white',.003)]+[K.cyl(.019,.004,(x+dx,YI-.011,.42),'plastic_grey',12,rot=(90,0,0)) for dx in (-.036,.036)])
    m.detail([K.box((.46,.012,.62),(-1.64,YI-.006,.62),'laminate_grey',.003),K.box((.024,.010,.05),(-1.46,YI-.016,.62),'steel',.002)]+[K.box((.30,.004,.007),(-1.64,YI-.0125,.40+.018*i),'void_black') for i in range(5)])
    m.detail(K.box((.33,.006,.45),(-1.64,YI-.003,1.62),'paint_white',.001)); m.anchor('notice',(-1.64,YI-.0065,1.62),0,w=.31,h=.43,notice=dict(look='plain',icon='seat',title='Now boarding',body=['Please remain seated until you are the only one left.']))
    # carpet in front of the threshold instead of the heating grille
    A.floor_side(m,1,-12,-2.0); A.floor_side(m,1,2.0,12); A.floor_side(m,1,-2.0,2.0,grille=False,y1=YI-.06)

def lane(m):
    """Velvet for one, belts for everybody else."""
    for s in (-1,1):
        for y in (6.9,8.4,9.9): m.put('stanchion_velvet',(s*1.25,y,0),0)
        for y in (7.65,9.15): m.put('rope_velvet',(s*1.25,y,0),90)
    for y in (5.3,7.3,9.3): m.put('stanchion_belt',(2.55,y,0),90)
    for y in (6.3,8.3): m.put('belt_span',(2.55,y,0),90)
    m.put('podium',(4.05,9.85,0),90)
    # the only lamps that are really on
    for y,p in ((5.9,62),(7.9,84),(9.9,108)):
        m.detail([K.lathe([(.085,.004),(.115,-.006),(.118,0)],'paint_white',24,(0,y,A.HS)),K.lathe([(.085,.004),(.074,.055)],'alu',24,(0,y,A.HS)),K.from_data([(.074*math.cos(a),y+.074*math.sin(a),A.HS+.0) for a in [2*math.pi*i/16 for i in range(16)]],[list(range(16))[::-1]],'em_white',[[(.074*math.cos(2*math.pi*i/16),.074*math.sin(2*math.pi*i/16)) for i in range(16)][::-1]],'lens',smooth=False)])
        m.light('accent',(0,y,A.HS-.012),(.14,.14),p,WARM_WHITE,spread=116)
    m.anchor('queue',(1.92,8.62,0),180,n=5,gap=.82)
    # luggage that has already lined up by itself
    for i,(n,dx,r) in enumerate((('suitcase_hard_tall',0,3),('suitcase_soft',.03,-4),('suitcase_vintage',-.02,2),('suitcase_hard',.02,6),('duffel',-.04,-3))): m.put(n,(-1.98+dx,9.30-.66*i,0),180+r)

def build():
    m=Module('gate_inf'); A.floor_centre(m); A.frames(m); A.columns(m)
    on={0:(2,8,13),1:(0,5,12)}; A.ceiling_centre(m,off={(l,i) for l in (0,1) for i in range(16) if i not in on[l]}-{(1,9)},flick={(1,9)})
    A.floor_side(m,-1); A.ceiling_side(m,-1,on={(1,4)}); A.ceiling_side(m,1,on=(),xs=(-9.6,-4.8,4.8,9.6),missing=(-7.5,8.1))
    for s in (-1,1): A.bulkhead(m,s)
    A.window_wall(m,1,gaps=[(-2.0,2.0)]); A.window_wall(m,-1,blinds={i:(.93,.95,.9,.94)[i%4] for i in range(12) if i not in (3,8)})
    doorway(m); lane(m)
    for r,a in SEATS_NEAR+SEATS_FAR: x,y=ring(r,a); m.put('seat4',(x,y,0),facing(x,y))
    # signs: across the walkway as at every other gate
    m.anchor('gate',(1.9,5.0,2.95),-90,w=1.25,h=.62,n=0,two=True,text='\u221E',special='inf'); m.anchor('way',(0,0,3.75),90,w=6.4,h=.56,two=True)
    for x,y in ((3.02,9.95),(-3.3,11.05),(-9.4,3.75),(5.6,4.7),(-2.7,-5.6),(7.4,-6.9)): m.anchor('stand',(x,y,0),facing(x,y))
    A.exit_sign(m,3.3,-7.3)                                                                                              # points away from the door, for what it is worth
    # ---- left behind; always pointing the same way
    m.put('shoes_pair',(.62,11.30,0),180); x,y=-7.3,4.9; m.put('wheelchair',(x,y,0),facing(x,y),1); x,y=.35,-5.35; m.put('umbrella_folded',(x,y,0),90,2)
    m.put('passport',(-.42,6.2,.002),172,3); m.put('boardingpass',(.30,8.9,.002),183,2)
    b=lambda r,q: (*ring(r,q),facing(*ring(r,q))); A.on_seat(m,'newspaper_on_seat',b(6.95,-24),2,2); A.on_seat(m,'coat_on_seat',b(6.95,47),1,1); A.by_seat(m,'briefcase',b(6.95,47),1,-.52,8,1)          # somebody will be right back
    # ---- light from outside the room
    A.neighbours(m); A.outside_glow(m); J.ghost(m); m.light('accent',(0,11.98,1.25),(2.1,2.0),46,(.94,1,.97),(-86,0,0))         # the open door shines on everybody who has been facing it
    m.light('special',(0,12.4,1.25),(1.6,1.6),1.2,(1,1,1),(-90,0,0),spread=120)
    m.extra.update(probe_grid=dict(nx=17,nz=17,ys=[.3,1.1,2.1,3.2,4.6]),views=[((-9.5,-1.5,1.62),(3,12,1.2),20),((0,1.5,1.62),(0,12,1.4),22)])
    return m
