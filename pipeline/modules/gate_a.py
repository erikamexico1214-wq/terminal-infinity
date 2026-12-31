"""Standard gate lounge: a gate on each side, point-symmetric so that the hall reads the same from both ends."""
import math
from kit import arch as A, core as K
from kit.module import Module
def benches(s, x, rows=2):
    """Back-to-back double row running towards the window: (x, y, rot), pairs that look left and right."""
    return [(x+q*.40,s*(6.75+1.21+i*2.46),q*90) for i in range(rows) for q in (-1,1)]
def dressing(m, L, R):
    """Six small stories, one group each. A hall shows any combination of them, the sixth rarely, and it may stand the other way round.
    L: benches of the +y side, R: of the -y side."""
    on,by=lambda *a,**k:A.on_seat(m,*a,**k),lambda *a,**k:A.by_seat(m,*a,**k)
    # 1 a family that was only going to be a minute
    by('suitcase_hard',L[5],1,-.50,14,1); by('backpack_floor',L[5],2,-.55,-20,1); by('toy_plane',L[5],3,-.95,55,1); on('magazine_on_seat',L[5],0,1); by('suitcase_soft',R[2],3,-.62,170,1); by('book_open',R[2],1,-.70,30,1)
    # 2 the cleaner's round, stopped halfway
    m.put('cleaning_cart',(8.6,6.5,0),8,2); m.put('sign_wet',(5.2,3.0,0),72,2); m.put('sign_wet',(-3.6,-3.5,0),-65,2)
    # 3 drinks
    by('cup_paper',L[0],2,-.52,0,3); by('cup_tipped',L[0],3,-.78,140,3); m.put('cup_paper',(-6.45,4.72,0),0,3); by('bottle_water',R[1],1,-.50,0,3); by('cup_paper',R[7],0,-.55,0,3); m.put('mug',(6.42,-4.74,0),200,3); on('newspaper_on_seat',R[7],1,3)
    # 4 wheels that rolled here by themselves
    m.put('trolley',(-9.4,-6.9,0),-150,4); m.put('suitcase_vintage',(-9.4,-6.9,.24),-150,4); m.put('wheelchair',(10.3,10.4,0),180,4); m.put('trolley',(-9.9,-10.2,0),62,4)
    # 5 people who left without their things
    on('coat_on_seat',L[8],2,5); by('briefcase',L[8],1,-.45,80,5); on('phone_on_seat',R[0],0,5); by('scarf_drop',R[0],1,-1.05,20,5); m.put('boardingpass',(-7.2,8.7,0),70,5); m.put('boardingpass',(-7.9,9.9,0),-20,5); m.put('boardingpass',(-8.25,10.8,0),35,5); by('umbrella_folded',R[9],2,-.48,6,5)
    # 6 boarding has begun for luggage
    for k,(p,r) in enumerate((('suitcase_hard_tall',4),('suitcase_soft',-7),('suitcase_vintage',3),('duffel',9),('suitcase_hard',-3),('backpack_floor',12),('briefcase',-5))): m.put(p,(8.4+.05*math.sin(k*2.3),-10.15+.72*k,0),r,6)
def build():
    m=Module('gate_a'); A.floor_centre(m); A.ceiling_centre(m,off=A.STAGGER-{(1,8)},flick={(1,8)}); A.frames(m); A.columns(m)
    both=[]
    for s in (-1,1):
        A.floor_side(m,s); A.bulkhead(m,s); d=-8.4*s
        A.ceiling_side(m,s,on=A.NIGHT[s],missing=(3.3*s,s*8.7) if s>0 else None)
        A.window_wall(m,s,gaps=[(d-1.6,d+1.6)],blinds={2:.35,3:.35} if s>0 else {8:.6})
        # solid surround and bridge door
        m.add(K.quad(3.2,A.HS,(d,s*11.99,A.HS/2),(0,0,0 if s>0 else 180),'laminate_grey'),.6)
        m.put('door_jetbridge',(d,s*11.9,0),0 if s>0 else 180)
        B=[b for x in ((-3.4,.2,3.8) if s>0 else (3.4,-.2,-3.8)) for b in benches(s,x)]; both.append(B)
        for b in B: m.put('seat4',(b[0],b[1],0),b[2])
        m.put('podium',(d+s*2.9,s*9.7,0),90 if s>0 else -90)
        m.anchor('gate',(d+s*1.9,s*5.0,2.95),-90 if s>0 else 90,w=1.25,h=.62,n=0 if s>0 else 1,two=True); m.anchor('fids',(d,s*11.55,2.72),0 if s>0 else 180,w=2.2,h=.62,n=0 if s>0 else 1)
        for x in (-6,6): m.anchor('stand',(x*.55,s*10.9,0),180 if s>0 else 0)
        A.exit_sign(m,d+s*3.3,s*7.3)
        m.anchor('stand',(d+s*1.2,s*7.2,0),0 if s<0 else 180)
    dressing(m,both[1],both[0]); m.anchor('way',(0,0,3.75),90,w=6.4,h=.56,two=True)
    A.neighbours(m); A.outside_glow(m)
    m.extra['views']=[((-11.4,.5,1.62),(12,-.2,1.75),20),((-9,-6.4,1.62),(8,11,1.4),20)]
    return m
