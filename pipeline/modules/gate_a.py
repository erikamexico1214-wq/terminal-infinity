"""Standard gate lounge: a gate on each side, point-symmetric so that the hall reads the same from both ends."""
from kit import arch as A, core as K, registry as R
from kit.module import Module
def seats(m, s, x, rows=2):
    """Back-to-back double row running towards the window."""
    for i in range(rows):
        y=s*(6.75+1.21+i*2.46)
        m.put('seat4',(x-.40,y,0),-90 if s>0 else -90); m.put('seat4',(x+.40,y,0),90)
def build():
    m=Module('gate_a'); A.floor_centre(m); A.ceiling_centre(m,off={(0,5),(1,2),(1,11)},flick={(1,10)}); A.frames(m); A.columns(m)
    for s in (-1,1):
        A.floor_side(m,s); A.bulkhead(m,s); d=-8.4*s
        A.ceiling_side(m,s,on=A.NIGHT[s],missing=(3.3*s,s*8.7) if s>0 else None)
        A.window_wall(m,s,gaps=[(d-1.6,d+1.6)],blinds={2:.35,3:.35} if s>0 else {8:.6})
        # solid surround and bridge door
        m.add(K.quad(3.2,A.HS,(d,s*11.99,A.HS/2),(0,0,0 if s>0 else 180),'laminate_grey'),.6)
        if 'door_jetbridge' in R.PROPS: m.put('door_jetbridge',(d,s*11.9,0),0 if s>0 else 180)
        for x in (-3.4,.2,3.8) if s>0 else (3.4,-.2,-3.8): seats(m,s,x)
        if 'podium' in R.PROPS: m.put('podium',(d+s*2.9,s*9.7,0),90 if s>0 else -90)
        m.anchor('gate',(d+s*1.9,s*5.0,2.95),-90 if s>0 else 90,w=1.25,h=.62,n=0 if s>0 else 1,two=True); m.anchor('fids',(d,s*11.55,2.72),0 if s>0 else 180,w=2.2,h=.62,n=0 if s>0 else 1)
        for x in (-6,6): m.anchor('stand',(x*.55,s*10.9,0),180 if s>0 else 0)
        m.anchor('stand',(d+s*1.2,s*7.2,0),0 if s<0 else 180)
    m.anchor('way',(0,0,3.75),90,w=6.4,h=.56,two=True)
    A.neighbours(m); A.outside_glow(m)
    m.extra['views']=[((-11.4,.5,1.62),(12,-.2,1.75),20),((-9,-6.4,1.62),(8,11,1.4),20)]
    return m
