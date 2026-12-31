"""Junction: the concourse crosses two skybridges. Same bones as a gate, but the side bays between the columns turn into two
arms that leave through 8 m portals. A floor compass, a planter and a directory stand where everybody has to decide."""
import math
from kit import arch as A, core as K
from kit.module import Module
PW,PH=4.0,3.2                                   # half width and height of the bridge portals
def portal(m, s):
    """Opening to the bridge: jambs, header and threshold in the plane of the window wall."""
    y=s*(A.HW-.14)
    for q in (-1,1): m.add(K.box((.30,.28,PH+.02),(q*(PW+.15),y,(PH+.02)/2),'plaster_white',.012,2),.6); m.detail(K.box((.31,.29,.9),(q*(PW+.15),y,.58),'steel',.006)); m.detail(K.box((.32,.30,.11),(q*(PW+.15),y,.055),'rubber_black',.004))
    m.add(K.box((2*PW+.6,.28,A.HS-PH),(0,y,(A.HS+PH)/2),'plaster_white',.006),.6)
    m.detail([K.box((2*PW,.10,.006),(0,s*11.9,.001),'steel'),K.box((2*PW,.012,.007),(0,s*11.96,.001),'rubber_black')])
def compass(m, r=3.4):
    """Brass and dark stone star with nine points: one more than a compass has."""
    n=9
    m.detail(K.lathe([(r,.0004),(r,.0022),(r+.05,.0022),(r+.05,.0004)],'brass',72)); m.detail(K.lathe([(r*.42,.0004),(r*.42,.0022),(r*.42+.03,.0022),(r*.42+.03,.0004)],'brass',48))
    for i in range(n):
        a=2*math.pi*i/n+.35; b=math.pi/n*.62; L=r*(.97 if i%2==0 else .74); t=(math.cos(a)*L,math.sin(a)*L,.0016); c0=(0,0,.0016)
        for q,mt in ((-1,'terrazzo_dark'),(1,'brass')):
            e=(math.cos(a+q*b)*r*.34,math.sin(a+q*b)*r*.34,.0016); v=[c0,e,t] if q<0 else [c0,t,e]; m.detail(K.from_data(v,[[0,1,2]],mt,[[(p[0],p[1]) for p in v]],'star',smooth=False))
def build():
    # a pool of light over the star; the four ways out of it lie in the dusk
    on={(l,i) for l in (0,1) for i in (6,7,8,9)}|{(1,1),(1,2),(0,13),(0,14),(0,12)}
    m=Module('junction'); A.floor_centre(m,joints=False); compass(m); A.ceiling_centre(m,off={(l,i) for l in (0,1) for i in range(16)}-on,flick={(0,12)}); A.frames(m); A.columns(m)
    for s in (-1,1):
        A.bulkhead(m,s); A.ceiling_side(m,s,on={(0,1),(0,3),(1,2)} if s>0 else {(0,1),(0,3),(1,2),(0,4)},missing=None)
        # terrazzo runs through the arm, carpet fills the corners
        m.add(K.floor_quad(-PW-.4,min(s*A.CE,s*12),PW+.4,max(s*A.CE,s*12),0,'terrazzo'),1.0)
        for q in (-1,1):
            A.floor_side(m,s,*sorted((q*(PW+.4),q*12)))
            m.detail(K.box((.010,7.1,.004),(q*(PW+.4),s*(A.CE+3.55),.0005),'brass'))
        portal(m,s); A.window_wall(m,s,gaps=[(-PW-.3,PW+.3)],blinds={9:.4} if s>0 else {})
        m.anchor('way',(0,s*11.55,3.02),0 if s>0 else 180,w=4.2,h=.42,n=1); m.anchor('exit',(5.0,s*11.7,3.2),0 if s>0 else 180,w=.5,h=.22)
    m.anchor('way',(-7.6,0,3.75),90,w=6.4,h=.56,two=True); m.anchor('way',(7.6,0,3.75),90,w=6.4,h=.56,two=True,n=2)
    # four corners, four small still lives
    m.put('planter_palm',(-9.9,-10.2,0)); m.put('planter_palm',(-7.6,-10.4,0),70); m.put('seat4',(-8.6,-7.4,0),0); m.put('bin_trio',(-11.0,-6.6,0),90)
    m.put('directory_totem',(5.6,-7.6,0),35); m.put('fountain',(11.3,-8.6,0),-90 ); m.put('trolley_row',(8.6,-10.9,0),90)
    m.put('seat2_table',(8.2,7.6,0),180); m.put('seat2_table',(10.6,7.6,0),180); m.put('planter_snake',(6.4,10.6,0)); m.put('charging_post',(9.4,9.6,0),180)
    m.put('ad_lightbox_v',(-11.55,8.6,0),90); m.anchor('ad_v',(-11.40,8.6,1.35),90,w=1.2,h=1.8); m.put('payphone_bank',(-6.4,10.9,0),0); m.anchor('phone',(-6.4,10.7,1.2),0)
    m.put('clock_double',(0,0,4.95)); m.anchor('clock',(0,0,4.95),0)
    m.put('suitcase_soft',(-7.2,-6.9,0),24,1); m.put('cup_paper',(-9.3,-7.35,.44),0,1); m.put('newspaper',(8.35,7.5,.45),12,1)
    m.put('suitcase_vintage',(1.9,-1.5,0),-32,2); m.put('umbrella_folded',(9.0,7.2,0),10,2); m.put('coat_on_seat',(-8.0,-7.4,0),0,2)
    m.put('sign_wet',(-2.2,1.4,0),20,3); m.put('cleaning_cart',(-6.9,7.3,0),110,3); m.put('trolley',(4.4,9.6,0),-20,3); m.put('duffel',(4.4,9.6,.24),-20,3)
    m.put('cup_paper',(6.42,4.74,0),0,4); m.put('cup_tipped',(3.4,-3.6,0),75,4); m.put('newspaper',(5.05,-6.6,0),40,4); m.put('bottle_water',(-6.3,-6.35,0),0,4); m.put('suitcase_hard',(9.4,6.75,0),-12,4)
    m.put('wheelchair',(-2.6,10.3,0),165,5); m.put('trolley',(-10.6,2.9,0),96,5); m.put('duffel',(-10.6,2.9,.24),96,5); m.put('briefcase',(5.1,9.0,0),84,5); m.put('boardingpass',(-1.2,6.4,0),20,5); m.put('boardingpass',(-.4,8.1,0),-35,5)
    A.exhibit(m,0,0,'shoes_pair',14,6,10)                                                              # in the middle of the star, where nobody has stood since
    for x,y,r in ((-3.2,2.6,200),(2.7,-3.0,40),(-7.9,9.7,0),(7.4,-9.2,180),(3.1,8.9,0)): m.anchor('stand',(x,y,0),r)
    A.neighbours(m); A.outside_glow(m)
    for s,g in ((1,'accent'),(-1,'accent')): m.light(g,(0,s*13.2,2.6),(6,1.6),70,(.75,.9,1.0),(s*62,0,0))        # a little of the bridges' own light
    m.extra['views']=[((-11,-1,1.62),(6,1.5,1.6),20),((0,-11,1.62),(0,9,1.7),20)]
    return m
