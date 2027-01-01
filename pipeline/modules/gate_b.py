"""Second gate lounge: seats face the glass on one side; on the other the terminal shows its back: a shuttered coffee bar,
washrooms with the light on, a wall with adverts. Not symmetrical, so turning it round gives a different hall."""
import math
from kit import arch as A, core as K
from kit.module import Module
WY=9.2                                          # face of the service wall
def shutter(m, x0, x1, y, z1=2.55, top=None):
    """Closed roller shutter: slats as a ribbed sheet facing +y, guides and a hood. top: how far the sheet goes on behind the hood."""
    n=int(round(z1/.085)); v=[]; f=[]; uv=[]
    for i in range(n+1):
        z=top if top and i==n else i*z1/n; o=.0 if i%2 else .014; v+=[(x0,y+o,z),(x1,y+o,z)]
    for i in range(n): f.append([i*2+2,i*2+3,i*2+1,i*2]); uv.append([(x0,v[i*2+2][2]),(x1,v[i*2+2][2]),(x1,v[i*2][2]),(x0,v[i*2][2])])
    m.detail(K.from_data(v,f,'steel',uv,'slats',smooth=False))
    for x in (x0,x1): m.detail(K.box((.09,.10,z1+.02),(x,y+.02,z1/2),'alu_dark',.005))
    m.detail([K.box((x1-x0+.18,.30,.32),((x0+x1)/2,y-.02,z1+.14),'paint_dark',.01),K.box((x1-x0,.05,.06),((x0+x1)/2,y+.03,.03),'rubber_black',.004),K.box((.16,.03,.05),((x0+x1)/2,y+.035,.42),'chrome',.008)])
def cafe(m, s):
    """Counter with a tiled front, dead menu boards above, one machine light still on."""
    y=s*(WY-1.55); m.add(K.box((6.4,.72,1.08),(-7.0,s*(WY-1.9),.54),'laminate_dark',.012,2),.7); m.add(K.box((6.6,.86,.05),(-7.0,s*(WY-1.9),1.105),'stone_white',.008,2),.8)
    k=-10.1
    while k<-3.9: m.detail(K.box((.006,.004,1.0),(k,s*(WY-1.9)-s*.362,.54),'void_black')); k+=.8
    m.detail([K.tube([(-10.1,s*(WY-2.34),.18),(-3.9,s*(WY-2.34),.18)],.022,'brass',10)]+[K.tube([(x,s*(WY-2.26),.18),(x,s*(WY-2.34),.18)],.012,'brass',8) for x in (-9.9,-7,-4.1)])
    for x in (-9.0,-7.0,-5.0): m.detail([K.box((1.7,.06,.72),(x,s*(WY-.08),2.35),'laminate_dark',.006),K.box((1.62,.01,.64),(x,s*(WY-.115),2.35),'screen_black')])
def build():
    m=Module('gate_b'); A.floor_centre(m); A.ceiling_centre(m,off={(0,i) for i in range(16) if i not in (3,11)}|{(1,4),(1,5),(1,10),(1,11)},flick={(0,3),(0,11)})
    A.frames(m); A.columns(m); s=1                          # one run of tubes only: this hall is lit from the window side
    # ---- window side
    A.floor_side(m,s); A.bulkhead(m,s); A.ceiling_side(m,s,on={(0,0),(1,3)},flick={(1,1)}); d=-8.4; A.window_wall(m,s,gaps=[(d-1.6,d+1.6)],blinds={7:.5,8:.5,9:.42})
    m.add(K.quad(3.2,A.HS,(d,s*11.99,A.HS/2),(0,0,0),'laminate_grey'),.6); m.put('door_jetbridge',(d,s*11.9,0),0)
    for i,x in enumerate((-3.9,-1.3,1.3,3.9,8.2,10.75)):
        for j,y in enumerate((7.35,9.55)):
            if (i,j)!=(3,0): m.put('seat4_worn' if (i,j)==(1,1) else 'seat4',(x*1.0,y,0),180)
    m.put('podium',(d+2.9,9.7,0),90)
    for k,(x,y) in enumerate(((d+1.6,7.2),(d+1.6,5.9),(d+3.4,5.9))): m.put('stanchion_belt',(x,y,0))
    m.put('belt_span',(d+1.6,6.55,0),90,0,.65); m.put('belt_span',(d+2.5,5.9,0),0,0,.9)
    m.anchor('gate',(d+1.9,5.0,2.95),-90,w=1.25,h=.62,n=0,two=True); m.anchor('fids',(d,11.55,2.72),0,w=2.2,h=.62,n=0)
    for i in range(5): m.anchor('queue',(d+2.4+.95*i,6.5,0),-90 if False else 90,n=5,i=i)
    for x in (-2.6,2.7,6.6): m.anchor('stand',(x,11.0,0),180,look='window')
    # ---- service side
    s=-1; A.bulkhead(m,s); A.floor_side(m,s,mat='terrazzo',grille=False,y1=WY); A.ceiling_side(m,s,on={(0,1),(0,3)},y1=WY,rows=(7.0,),fixtures=True)
    A.wall_side(m,s,-12,-10.4,WY); A.wall_side(m,s,-3.6,-.9,WY); A.wall_side(m,s,4.9,12,WY); y=s*WY
    # coffee bar: back wall set in, shutter down behind the counter
    m.add(K.quad(6.8,.7,(-7.0,y,3.15),(0,0,180),'laminate_dark'),.6); shutter(m,-10.4,-3.6,y-.02,2.02,2.84); cafe(m,s)
    m.put('bar_stool',(-9.2,s*(WY-2.75),0),12); m.put('bar_stool',(-6.1,s*(WY-2.72),0),-30); m.put('cup_paper',(-8.1,s*(WY-2.05),1.13),0); m.put('mug',(-4.7,s*(WY-1.95),1.13),40)
    # washrooms: two tiled recesses around a pier, light on, nobody
    m.add(K.quad(5.8,1.0,(2.0,y,3.0),(0,0,180),'laminate_white'),.6)
    m.add(K.floor_quad(-.9,s*11.6,4.9,s*WY,0,'ceramic_white'),.7); m.add(K.floor_quad(-.9,s*11.6,4.9,s*WY,2.5,'paint_white',down=True),.4); m.add(K.quad(5.8,2.5,(2.0,s*11.6,1.25),(0,0,180),'ceramic_white'),.7)
    A.wall_cross(m,-.9,s*11.6,s*WY,1,2.5,'ceramic_white',.6,False); A.wall_cross(m,4.9,s*11.6,s*WY,-1,2.5,'ceramic_white',.6,False)
    m.add(K.box((1.5,1.5,2.5),(2.0,s*(WY+.78),1.25),'ceramic_white',.01),.7); m.detail(K.box((1.52,1.52,.1),(2.0,s*(WY+.78),.05),'ceramic_dark',.004))
    for x in (.2,3.8): A.troffer(m,x,s*10.5,2.5,'on','accent',True,20,'y')
    m.detail([K.box((.05,.05,2.5),(x,y+.02,1.25),'steel',.004) for x in (-.9,4.9,1.24,2.76)])
    m.anchor('notice',(2.0,y+.03,1.72),180,w=.5,h=.62,n=0); m.anchor('exit',(5.6,y+.05,2.9),180,w=.5,h=.22)
    m.put('fountain',(5.75,y,0),180); m.put('ad_lightbox_h',(8.9,y,0),180); m.anchor('ad_h',(8.9,y+.14,1.55),180,w=3.0,h=1.5)
    A.exit_sign(m,d+3.3,7.0); m.put('bin_round',(-3.0,s*(WY-.5),0)); m.put('fire_ext',(-1.6,y+.02,0),180); m.put('payphone_bank',(-2.3,y+.02,0),180,1)
    for x,q in ((-7.2,0),(1.9,180),(8.2,0)): m.anchor('stand',(x,s*5.9,0),q)
    # ---- left behind
    m.put('coat_on_seat',(1.0,7.35,0),180,1); m.put('suitcase_hard',(2.4,8.1,0),200,1); m.put('newspaper',(-3.5,9.5,.45),190,1); m.put('cup_tipped',(8.4,8.4,0),30,1)
    m.put('duffel',(-1.7,6.6,0),70,2); m.put('phone_flat',(4.4,9.5,.45),20,2); m.put('shoes_pair',(8.6,6.7,0),180,2); m.put('magazine',(10.4,9.5,.45),160,2)
    m.put('sign_wet',(2.0,s*7.3,0),15,3); m.put('cleaning_cart',(3.9,s*8.3,0),100,3); m.put('trolley',(6.6,6.4,0),150,3); m.put('suitcase_vintage',(6.6,6.4,.24),150,3)
    for x in (-8.7,-7.5): A.velvet(m,[(x,-4.95),(x,-6.45)],4)                                          # this way to the coffee
    m.put('cup_paper',(-6.45,-5.05,0),0,4); m.put('cup_tipped',(-3.1,3.9,0),200,4); m.put('bottle_water',(4.55,8.3,0),0,4); A.on_seat(m,'newspaper_on_seat',(1.3,9.55,180),2,4)
    A.on_seat(m,'coat_on_seat',(8.2,9.55,180),1,5); A.by_seat(m,'briefcase',(8.2,9.55,180),2,-.5,70,5); m.put('scarf_drop',(4.1,6.6,0),35,5); m.put('boardingpass',(-7.3,8.4,0),80,5); m.put('boardingpass',(-8.1,10.4,0),15,5); m.put('headphones',(-1.9,6.55,0),40,5); m.put('ladder_a',(10.4,-6.3,0),24,5)
    A.exhibit(m,9.0,-6.7,'wheelchair',28,6,-5)                                                         # a chair behind ropes, turned to the wall
    A.neighbours(m); A.outside_glow(m,(1,)); m.anchor('way',(0,0,3.75),90,w=6.4,h=.56,two=True)
    m.extra['views']=[((-11.4,1.5,1.62),(8,-3.5,1.6),20),((9,-7.6,1.62),(-6,6,1.4),20)]
    return m
