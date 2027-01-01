"""ALMOST DUTY FREE. The concourse runs through the shop, as it does in every large airport: there is no way around it.

  y  12 +----------+---------------------------+----------+
        |  (void)  |       perfume room        |  (void)  |
    5.7 +-vitrine--+--glass--[shutter]--glass--+--vitrine-+   one shop front, on the line of the columns
        |            the path swings to the shutter,      |
      0 =            then away from it, between islands   =
        | islands          | shelf fin |   till           |
   -7.2 |                  +-----------+----+--stockroom--+
    -12 +--- shelves along the back wall ---+             |
       x -12              0                3             12

The power is off except for what sells: back-lit shelves, two vitrines, a few spots on their tracks, and one word of the name.
The perfume room is white, so that it can be red: its only light is the crystal (group `special`), which leaves under the shutter
and through the windows and lies across the path outside."""
import math, random
import bmesh
from mathutils import Vector
from kit import core as K, arch as A, proplib as PL
from kit.module import Module

FRONT=5.70                                      # shop front of the perfume room and of the vitrines
XS=-1.2; CY=8.70                                # shutter, crystal table and middle niche share one axis
BASKET=(3.15,-3.95); ISLE=(3.90,1.95)                                # the island with the three giants
PX=6.10; PB=11.62; PH=3.20                      # perfume room: half length, back wall, ceiling
DATUM=2.64                                      # every front stops at this height, dark above
FINX=.40; FIN=(-2.75,-7.55)                     # double row of shelving across the shop
STY=-7.20; STX=2.90                             # stockroom corner
WARM=(1,.86,.69); SHELF=(1,.93,.84)

# ---------------------------------------------------------------- the path
def yc(x): u=x/12; return -1.35*math.sin(math.pi*u)*(1-u**4)
def hw(x): t=min(1,(12-abs(x))/5.5); return 4.5-2.45*t*t*(3-2*t)
def path_lo(x): return yc(x)-hw(x)
def path_hi(x): return yc(x)+hw(x)

# ---------------------------------------------------------------- small geometry helpers
def face(pts, n, mat):
    """Flat polygon whose visible side looks along n."""
    a,b,c=(Vector(p) for p in pts[:3]); pts=list(pts) if (b-a).cross(c-b).dot(Vector(n))>0 else list(pts)[::-1]
    return K.from_data(pts,[list(range(len(pts)))],mat,None,'face',smooth=False)
def wall(axis, a0, a1, z0, z1, at, f, mat, holes=()):
    """Upright plane. axis 'x': along the concourse at y=at; 'y': across it at x=at. f=+1/-1: the side it faces. holes: (a0,a1,z0,z1)."""
    U=sorted({a0,a1,*[v for h in holes for v in h[:2]]}); Z=sorted({z0,z1,*[v for h in holes for v in h[2:]]}); n=len(U); F=[]
    flip=f>0 if axis=='x' else f<0
    for j in range(len(Z)-1):
        for i in range(n-1):
            a,z=(U[i]+U[i+1])/2,(Z[j]+Z[j+1])/2
            if any(h[0]<a<h[1] and h[2]<z<h[3] for h in holes): continue
            q=[j*n+i,j*n+i+1,(j+1)*n+i+1,(j+1)*n+i]; F.append(q[::-1] if flip else q)
    return K.from_data([(a,at,z) if axis=='x' else (at,a,z) for z in Z for a in U],F,mat,None,'wall',smooth=False)
def niche(axis, a0, a1, z0, z1, at, f, depth, mat, back=None):
    """The five inner faces of a recess behind a hole in wall()."""
    d=at-f*depth; p=(lambda a,q,z:(a,q,z)) if axis=='x' else (lambda a,q,z:(q,a,z))
    return [face([p(a0,d,z0),p(a1,d,z0),p(a1,d,z1),p(a0,d,z1)],p(0,f,0),back or mat),
            face([p(a0,at,z0),p(a1,at,z0),p(a1,d,z0),p(a0,d,z0)],(0,0,1),mat), face([p(a0,at,z1),p(a1,at,z1),p(a1,d,z1),p(a0,d,z1)],(0,0,-1),mat),
            face([p(a0,at,z0),p(a0,d,z0),p(a0,d,z1),p(a0,at,z1)],p(1,0,0),mat), face([p(a1,at,z0),p(a1,d,z0),p(a1,d,z1),p(a1,at,z1)],p(-1,0,0),mat)]
def bar(axis, a0, a1, c, w, h, mat, step=2.4):
    """Straight profile w x h from a0 to a1 along an axis; c = its centre in the other two coordinates, in xyz order.
    Cut every `step` metres: parts without a light map are lit per vertex, and light changes quickly in here."""
    n=max(1,math.ceil(abs(a1-a0)/step-1e-6)); P=[]; F=[]
    for i in range(n+1):
        a=a0+(a1-a0)*i/n
        for u,v in ((-w/2,-h/2),(w/2,-h/2),(w/2,h/2),(-w/2,h/2)): P.append({'x':(a,c[0]+u,c[1]+v),'y':(c[0]+u,a,c[1]+v),'z':(c[0]+u,c[1]+v,a)}[axis])
    for i in range(n):
        for k in range(4): l=(k+1)%4; F.append([i*4+k,i*4+l,i*4+4+l,i*4+4+k])
    F+=[[3,2,1,0],[n*4,n*4+1,n*4+2,n*4+3]]; o=K.from_data(P,F,mat,None,'bar',smooth=False)
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data.update(); return K.uv_box(o)
def frame_bars(axis, a0, a1, z0, z1, at, w, d, mat):
    """Four trims around a rectangular opening; w = visible width, d = depth."""
    f=(lambda a,b,c,h: bar('x',a,b,c,d,h,mat)) if axis=='x' else (lambda a,b,c,h: bar('y',a,b,c,d,h,mat)); v=(lambda a: bar('z',z0-w,z1+w,(a,at),w,d,mat)) if axis=='x' else (lambda a: bar('z',z0-w,z1+w,(at,a),d,w,mat))
    return [f(a0,a1,(at,z0-w/2),w),f(a0,a1,(at,z1+w/2),w),v(a0-w/2),v(a1+w/2)]
def ribbon(x0, x1, fa, fb, z, mat, n):
    """Floor between two curves y=fa(x) and y=fb(x)."""
    X=[x0+(x1-x0)*i/n for i in range(n+1)]; P=[(x,fa(x),z) for x in X]+[(x,fb(x),z) for x in X]; F=[[i,i+1,n+2+i,n+1+i] for i in range(n)]
    return K.from_data(P,F,mat,[[P[k][:2] for k in f] for f in F],'floor',smooth=False)
def pane(axis, a0, a1, z0, z1, at):
    v=[(a0,at,z0),(a1,at,z0),(a1,at,z1),(a0,at,z1)] if axis=='x' else [(at,a0,z0),(at,a1,z0),(at,a1,z1),(at,a0,z1)]
    return K.from_data(v,[[0,1,2,3]],'glass_clear',[[(a0,z0),(a1,z0),(a1,z1),(a0,z1)]],'pane',smooth=False)

def crate(cx, cy, z0, w, d, h, mat, rot=0, skip='b', fine=()):
    """Plain box for the light map, standing on z0; faces that can never be seen are left out.
    skip: f(ront, -y) k(back) l(eft, -x) r(ight) t(op) b(ottom). fine: {face: material} for single faces."""
    x,y=w/2,d/2; P=[(-x,-y,0),(x,-y,0),(x,y,0),(-x,y,0),(-x,-y,h),(x,-y,h),(x,y,h),(-x,y,h)]
    S=dict(f=[0,1,5,4],r=[1,2,6,5],k=[2,3,7,6],l=[3,0,4,7],t=[4,5,6,7],b=[3,2,1,0]); K_=[k for k in S if k not in skip]
    o=K.from_data(P,[S[k] for k in K_],mat,None,'crate',smooth=False)
    for k,v in dict(fine).items(): K.set_mat(o,v,[K_.index(k)])
    return K.xform(o,(cx,cy,z0),(0,0,rot))

# ---------------------------------------------------------------- built letters
# Capitals of Jost Regular, flattened to polygons, in thousandths of the cap height: advance, outline, counters.
# Copyright 2020 The Jost Project Authors (https://github.com/indestructible-type), SIL Open Font License 1.1; full text in src/world/lettering.js.
JOST={
    'A': (943, '269,300 143,0 7,0 471,1050 936,0 800,0 672,300', '625,414 471,774 319,414'),
    'L': (643, '114,1000 114,0 629,0 629,114 236,114 236,1000'),
    'M': (1157, '253,676 579,93 904,676 979,0 1100,0 979,1050 579,326 179,1050 57,0 179,0'),
    'O': (1129, '67,606 95,704 141,791 201,866 276,928 363,975 460,1004 564,1014 670,1004 766,975 853,928 927,866 988,791 1034,704 1062,606 1071,500 1062,395 1034,297 988,209 927,134 853,72 766,25 670,-4 564,-14 460,-4 363,25 276,72 201,134 141,209 95,297 67,395 57,500', '198,393 235,299 293,219 370,159 461,120 564,107 668,120 759,159 835,219 894,299 931,393 943,500 931,607 894,701 835,781 759,841 668,880 564,893 461,880 370,841 293,781 235,701 198,607 186,500'),
    'S': (783, '151,303 54,237 92,173 139,114 196,61 261,21 333,-6 411,-14 470,-9 526,6 579,30 625,63 664,104 694,153 712,209 719,271 712,335 694,389 667,435 632,474 550,531 466,569 388,599 328,629 284,661 256,695 240,732 234,771 244,818 271,859 320,889 390,899 444,893 489,876 559,817 606,744 710,804 681,856 643,905 596,949 539,984 473,1007 397,1014 318,1006 247,981 189,941 144,889 116,826 107,756 114,692 134,640 164,597 201,561 289,508 479,429 525,401 561,364 585,318 593,257 581,195 544,144 488,111 416,100 359,106 309,126 264,156 224,197'),
    'T': (664, '14,886 271,886 271,0 393,0 393,886 650,886 650,1000 14,1000'),
    'D': (971, '114,0 114,1000 414,1000 552,984 673,937 774,862 850,762 886,683 907,596 914,500 907,404 886,317 850,238 774,138 673,63 552,16 414,0', '236,121 414,121 495,128 569,148 634,180 689,224 733,278 766,343 786,417 793,500 786,583 766,657 733,722 689,776 634,820 569,852 495,872 414,879 236,879'),
    'U': (894, '107,1000 107,329 113,257 131,191 160,133 199,83 249,42 307,11 374,-8 447,-14 521,-8 587,11 646,42 695,83 735,133 764,191 781,257 787,329 787,1000 666,1000 666,329 652,236 610,163 567,128 513,107 447,100 381,107 327,128 284,163 242,236 229,329 229,1000'),
    'Y': (801, '659,1000 400,537 143,1000 7,1000 340,430 340,0 461,0 461,431 794,1000'),
    'F': (714, '236,0 114,0 114,1000 629,1000 629,886 236,886 236,600 614,600 614,486 236,486'),
    'R': (800, '786,0 636,0 358,400 236,400 236,0 114,0 114,1000 386,1000 478,991 559,964 628,919 681,860 714,786 726,700 714,614 681,541 628,481 559,436 488,412', '386,507 446,513 499,530 543,558 576,596 597,643 604,700 597,757 576,804 543,842 499,870 446,887 386,893 236,893 236,507'),
    'E': (786, '114,0 114,1000 686,1000 686,886 236,886 236,600 657,600 657,486 236,486 236,114 686,114 686,0'),
    # the figures of the price card (Jost Medium, coarser)
    '3': (823, '654,484 737,396 767,269 724,119 604,19 424,-17 281,6 172,72 103,169 79,286 249,286 272,203 336,148 427,129 517,147 576,201 597,286 581,357 536,410 466,443 374,454 374,580 456,592 516,626 555,677 569,737 554,808 509,856 433,873 324,834 280,734 121,734 161,880 270,979 431,1016 597,979 702,881 739,746 691,611 562,521'),
    '.': (441, '120,73 149,3 221,-27 293,3 321,73 293,144 221,173 149,144'),
    '1': (677, '107,766 340,830 340,0 506,0 506,1016 107,926'),
    '4': (899, '26,191 519,191 519,0 691,0 691,191 849,191 849,337 691,337 691,1000 590,1000', '281,337 519,337 519,683'),
    'P': (783, '236,0 114,0 114,1000 386,1000 478,991 559,964 628,919 681,860 714,786 726,700 714,614 681,541 628,481 559,436 478,409 386,400 236,400', '236,514 386,514 474,526 544,561 577,598 598,644 604,700 598,757 577,803 544,839 474,874 386,886 236,886'),
}
def letters(text, cap, depth, edge, fronts, track=.16, halo=None):
    """Built-up letters standing in the XZ plane, facing -Y, centred on x=0, baseline at z=0. fronts: face material of each word.
    halo: material of the backs of the first word, which light the wall behind; all other backs are left out."""
    k=cap/1000; x=0; word=0; out=[]
    for i,ch in enumerate(text):
        if ch==' ': x+=.42*cap; word+=1; continue
        adv,*rings=JOST[ch]; R=[[(float(a)*k+x,float(b)*k) for a,b in (p.split(',') for p in r.split())] for r in rings]
        o=K.extrude(R[0],depth,edge,holes=R[1:],name='letter'); K.set_mat(o,fronts[min(word,len(fronts)-1)],[p.index for p in o.data.polygons if p.normal.z>.9])
        back=[p.index for p in o.data.polygons if p.normal.z<-.9]
        if halo and word==0: K.set_mat(o,halo,back)
        else: bm=bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm,geom=[bm.faces[i] for i in back],context='FACES'); bm.to_mesh(o.data); bm.free()
        out.append(o); x+=(adv+(43 if text[i:i+2]=='TY' else 0))*k+track*cap
    x-=track*cap; return K.xform(K.xform(K.join(out,'letters'),(-x/2,0,0)),rot=(90,0,0)),x

# ---------------------------------------------------------------- fittings
def aim(d): return [math.degrees(a) for a in Vector((0,0,-1)).rotation_difference(Vector(d)).to_euler()]
def spot(m, x, y, target, on=True, W=7.0, col=WARM, spread=44, z=3.34, cast=True):
    """Track spotlight: a black can on its adapter, aimed at a point. Most of them are off. cast=False: a wash light elsewhere does the work."""
    d=Vector([target[i]-(x,y,z)[i] for i in range(3)]).normalized(); r=aim(d)
    m.detail([K.lathe([(.029,.016),(.032,0),(.038,0),(.037,.11),(0,.125)],'plastic_black',8,(x,y,z),r),crate(x,y,z+.05,.018,.018,.10,'plastic_black',skip='bt'),K.lathe([(0,.018),(.029,.016)],'em_white' if on else 'screen_black',8,(x,y,z),r)])
    if on and cast: p=Vector((x,y,z))+d*.012; m.light('accent',tuple(p),(.055,.055),W,col,r,spread)
def art(name, part=(0,0,1,1)):
    """Artwork of the equipment sheet (labels, price cards, door plates). None while that sheet does not exist."""
    try: from kit import props_equipment as E; return E.art(name,part)
    except Exception as e: print('WARNING: artwork missing:',name,e); return None
def picture(name, w, h, loc, rot=(0,0,0), part=(0,0,1,1)): uv=art(name,part); return K.quad(w,h,loc,rot,'decal' if uv else 'paper',uv=uv)
def figures(text, cap, mat):
    """Flat printed figures in the XZ plane, facing -Y, centred on the origin."""
    k=cap/1000; x=0; out=[]
    for ch in text:
        adv,*rings=JOST[ch]; R=[[(float(a)*k+x,float(b)*k) for a,b in (q.split(',') for q in r.split())] for r in rings]; o=K.extrude(R[0],.001,mat,holes=R[1:],name='figure')
        bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.normal.z<.9],context='FACES'); bm.to_mesh(o.data); bm.free(); K.xform(o,(0,0,-o.data.vertices[0].co.z)); out.append(o); x+=adv*k
    return K.xform(K.xform(K.join(out),(-x/2,-cap/2,0)),rot=(90,0,0))
def price(x, y, z, rot=0, w=.058, tilt=16):
    """The price card. There is only one price."""
    h=w*.62; o=K.join([K.quad(w,h,(0,0,h/2),mat='paper'),K.xform(figures('3.14',w*.30,'plastic_black'),(0,-.0004,h*.52))]); K.xform(o,rot=(-tilt,0,0))
    return K.xform(K.join([o,K.xform(K.quad(w,h,(0,0,h/2),(0,0,180),'paper'),(0,h*math.sin(math.radians(tilt))*2,0),(tilt,0,0))]),(x,y,z),(0,0,rot))
def ticket(x, y, z, w=.040): return picture('fl_d',w,w*.60,(x,y,z),part=(.06,.10,.94,.62))                          # the same price again, for shelf edges
def mirror_column(m, x, y, r=.37, z1=3.5, n=14):
    """Column clad in flat mirror staves with one ring joint; the steel foot has been dulled by trolleys."""
    P=[]; F=[]
    for k in range(n):
        for z0,z2 in ((.14,1.70),(1.706,z1-.1)):
            i=len(P); P+=[(x+r*math.cos(2*math.pi*a/n),y+r*math.sin(2*math.pi*a/n),z) for z in (z0,z2) for a in (k-.485,k+.485)]; F.append([i,i+1,i+3,i+2])
    m.detail([K.from_data(P,F,'chrome',None,'staves',smooth=False),K.cyl(r-.012,z1-.2,(x,y,.12),'void_black',n,caps=False),K.lathe([(r+.004,0),(r+.012,.004),(r+.012,.132),(r+.004,.14),(r-.012,.14)],'steel',24,(x,y,0)),K.lathe([(r-.012,z1-.1),(r+.010,z1-.1),(r+.010,z1)],'plastic_black',20,(x,y,0))])

# ---------------------------------------------------------------- the two ends
def ends(m):
    """What the neighbouring gates see: portal, name, and the void above the grid closed off."""
    A.frames(m); z0,z1=3.39,4.72
    for e in (-1,1):
        x=e*11.58; w0=(-e*3.45,-e*.25); a,b=min(w0),max(w0)                                                 # the lit word lies on the reader's left: that part of the wall gets a finer light map for its halo
        m.add([wall('y',-A.CB,a,z0,z1,x,e,'wood_walnut'),wall('y',b,A.CB,z0,z1,x,e,'wood_walnut')],1.0); m.add(wall('y',a,b,z0,z1,x,e,'wood_walnut'),2.6)
        m.add([wall('y',-A.CB,A.CB,z0,z1,e*11.40,-e,'laminate_dark'),face([(e*11.4,-A.CB,z0),(x,-A.CB,z0),(x,A.CB,z0),(e*11.4,A.CB,z0)],(0,0,-1),'laminate_dark')],.5)
        for y in (-3.9,-2.6,-1.3,0,1.3,2.6,3.9): m.detail(K.quad(.006,z1-z0-.02,(x+e*.0012,y,(z0+z1)/2),(0,0,90*e),'void_black'))
        m.detail(bar('y',-A.CB,A.CB,(e*11.587,z0+.012),.03,.024,'brass',1.3))
        o,w=letters('ALMOST DUTY FREE',.46,.05,'alu_dark',('em_shelf','laminate_grey','laminate_grey'),halo='em_shelf'); m.detail(K.xform(o,(e*11.615,0,3.80),(0,0,90*e)))
        m.add(face([(e*12,-A.CB,A.HC),(e*11.4,-A.CB,A.HC),(e*11.4,A.CB,A.HC),(e*12,A.CB,A.HC)],(0,0,-1),'paint_white'),.4)
        for s in (-1,1):
            m.add(face([(e*12,s*A.CB,3.4),(e*11.4,s*A.CB,3.4),(e*11.4,s*A.CB,A.HC),(e*12,s*A.CB,A.HC)],(0,-s,0),'plaster_white'),.5)
            m.add(wall('y',s*A.CB,s*12,3.48,4.95,e*11.70,-e,'void_black') if s>0 else wall('y',-12,-A.CB,3.48,4.95,e*11.70,-e,'void_black'),.12)

def floors(m):
    D='terrazzo_dark'; n=48
    m.add(ribbon(-12,12,path_lo,path_hi,0,'terrazzo',n),1.0); m.add(ribbon(-12,12,path_hi,lambda x:FRONT,0,D,n),1.0)
    m.add(ribbon(-12,STX,lambda x:-12,path_lo,0,D,30),1.0); m.add(ribbon(STX,12,lambda x:STY,path_lo,0,D,18),1.0)
    m.add(K.floor_quad(-PX,FRONT,PX,PB,0,'terrazzo'),1.0)
    for f in (path_lo,path_hi):                                                                           # flush brass where the two floors meet
        m.detail(ribbon(-12,12,lambda x:f(x)-.008,lambda x:f(x)+.008,.0012,'brass',n))
    for x in range(-11,12):
        if x%2: m.detail(K.floor_quad(x-.003,path_lo(x)+.01,x+.003,path_hi(x)-.01,.0009,'steel_dark'))

def ceiling(m):
    """Open black grid at 3.5 m; above it nothing but darkness and two ducts."""
    m.add(K.floor_quad(-11.72,-12,11.72,12,4.95,'void_black',down=True),.12); y1=FRONT-.01
    def blade(ax, a0, a1, c, z, w, h):                                                                    # nobody will ever see its upper edge
        n=max(1,math.ceil((a1-a0)/3.2)); P=[]; F=[]
        for i in range(n+1): a=a0+(a1-a0)*i/n; P+=[(c+u,a,z+v) if ax=='y' else (a,c+u,z+v) for u,v in ((-w/2,h/2),(-w/2,-h/2),(w/2,-h/2),(w/2,h/2))]
        for i in range(n):
            for k in range(3): q=[i*4+k,i*4+k+1,i*4+5+k,i*4+4+k]; F.append(q[::-1] if ax=='y' else q)
        return K.from_data(P,F,'paint_dark',None,'blade',smooth=False)
    for i in range(39): x=-11.4+.6*i; m.detail(blade('y',-11.95 if x<STX else STY,y1,x,3.46,.022,.08))
    for j in range(30):
        y=y1-.3-.6*j
        if y>-11.95: m.detail(blade('x',-11.4,11.4 if y>STY else STX,y,3.465,.022,.07))
    for y,r in ((-4.6,.22),(1.9,.16)): m.detail(K.lathe([(r,-11.4+22.8*i/8) for i in range(9)],'steel_dark',10,(0,y,4.25),(0,90,0)))
    hand_lamp(m,-5.1,.35)

def hand_lamp(m, x, y, z=4.46):
    """An inspection lamp, still burning above the grid: it hangs from a duct and lays the shadow of the whole ceiling across the path."""
    m.light('accent',(x,y,z-.06),(.02,.02),27,(1,.80,.56)); m.light('accent',(x,y,z+.02),(.04,.04),9,(1,.80,.56),(180,0,0)); c=[K.lathe([(0,-.050),(.018,-.044),(.029,-.022),(.027,.004),(.015,.030)],'em_warm',10,(x,y,z)),K.lathe([(.015,.030),(.026,.034),(.026,.075),(.017,.090),(.017,.20),(.010,.215)],'rubber_black',10,(x,y,z))]
    for i in range(5): t=2*math.pi*i/5; c.append(K.tube([(x+r*math.cos(t),y+r*math.sin(t),z+h) for r,h in ((.024,.045),(.046,.020),(.048,-.030),(.004,-.075))],.0022,'steel',4,.02,2,caps=False))
    m.detail(c+[K.tube([(x,y,z+.21),(x+.02,y+.03,z+.32),(x+.5,y+.12,z+.12),(x+1.7,y+.2,z-.02),(x+2.2,y+1.2,z+.12)],.0045,'rubber_black',5,.12,3,caps=False)])

# ---------------------------------------------------------------- the perfume room
def roller(m, x0, x1, gap, z1):
    """Roller shutter, lacquered grey, stopped on its way down. Light-mapped on both faces: outside two spots graze it, inside the crystal does."""
    G='paint_grey'; p=.077; w0,w1=x0+.06,x1-.06; zb=gap+.05; n=math.ceil((z1-zb)/p)
    # One smooth surface for the light map; the curve of the slats is painted on in five greys, which stays clean at any map size and distance.
    B=((.009,'paint_dark'),(.023,'plaster_grey'),(.050,G),(.066,'laminate_grey'),(p,'fabric_grey')); Z=[zb]+[zb+i*p+p-t for i in range(n) for t,_ in B[::-1]][1:]+[zb+n*p]; M=[k for _ in range(n) for _,k in B[::-1]]
    for f in (-1,1):
        o=K.from_data([(x,FRONT+f*.006,z) for z in Z for x in (w0,w1)],[[2*i,2*i+1,2*i+3,2*i+2][::-f] for i in range(len(Z)-1)],G,None,'curtain',smooth=False); m.add(o,2.4)
        for k in {k for _,k in B}-{G}: K.set_mat(o,k,[i for i,q in enumerate(M) if q==k])
    for x,s in ((x0,1),(x1,-1)): m.add([crate(x+s*.0375,FRONT,0,.075,.10,z1,G,skip='bt')],1.0)
    m.add(crate((x0+x1)/2,FRONT+.05,z1,x1-x0,.30,.36,G,skip='t'),1.0); m.detail([K.quad(.004,.355,(x0+(x1-x0)*t,FRONT-.1008,z1+.18),mat='void_black') for t in (1/3,2/3)])
    # bottom rail: hazard tape, because people used to walk into it
    m.detail([bar('x',w0-.02,w1+.02,(FRONT,gap+.0225),.036,.055,'alu',1.0),bar('x',w0-.02,w1+.02,(FRONT,gap-.009),.018,.016,'rubber_black',1.6)])
    for t in (.055,.375,.625,.945): m.detail(picture('hazard',.20,.0375,(w0+(w1-w0)*t,FRONT-.0186,gap+.0225)))
    for x in ((x0+x1)/2-.62,(x0+x1)/2+.62): m.detail(K.tube([(x-.07,FRONT-.017,gap+.022),(x-.07,FRONT-.050,gap+.022),(x+.07,FRONT-.050,gap+.022),(x+.07,FRONT-.017,gap+.022)],.006,'chrome',6,.015,2))
    m.detail([crate((x0+x1)/2,FRONT-.0215,gap,.10,.010,.044,'steel',skip='k'),K.lathe([(.011,0),(.011,.006),(0,.007)],'brass',10,((x0+x1)/2,FRONT-.0265,gap+.022),(90,0,0))])
    m.detail([crate(x1-.0375,FRONT-.072,1.30,.075,.045,.13,'plastic_grey',skip='k'),K.lathe([(.013,0),(.013,.004),(.005,.005),(0,.005)],'chrome',10,(x1-.0375,FRONT-.0945,1.385),(90,0,0)),K.quad(.012,.012,(x1-.0375,FRONT-.0952,1.33),mat='em_red')])
def brand_bay(m, x, w, stock, name=None, back='laminate_white'):
    """Wall unit: dark portal, pale back that takes the shadows of its boards, brass line under the header."""
    y=PB; d=.30; D='laminate_dark'; a,b=x-w/2,x+w/2; W='laminate_white'
    m.add(wall('x',a+.035,b-.035,.36,2.10,y-.012,-1,back),2.2)
    m.add([crate(q,y-d/2,0,.035,d,2.44,D,skip='bk') for q in (a+.0175,b-.0175)]+[crate(x,y-d/2+.005,2.10,w-.07,d-.01,.34,D,skip='klr'),crate(x,y-d/2+.005,0,w-.07,d-.01,.36,D,skip='bklr',fine=dict(t=W))],1.0)
    m.add([crate(x,y-d/2+.012,z-.016,w-.072,d-.040,.016,W,skip='klr') for z in (.72,1.08,1.44,1.80)],1.5)
    m.detail([bar('x',a+.035,b-.035,(y-d+.006,2.094),.012,.012,'brass',1),K.quad(.004,.34,(x,y-d+.0095,.18),mat='void_black')]+[crate(x+q,y-d+.004,.295,.14,.012,.010,'brass',skip='k') for q in (-w/4,w/4)])
    if name: o,_=letters(name,.105,.012,'brass',('brass',),.34); m.detail(K.xform(o,(x,y-d-.001,2.225)))
    R=random.Random(int(x*100))
    for z,(p,n,s) in zip((.36,.72,1.08,1.44,1.80),stock):
        for i in range(n): m.put(p,(x+(w-.30)*((i+.5)/n-.5)+R.uniform(-.008,.008),y-.165+R.uniform(-.012,.012),z),R.uniform(-6,6),scale=s)
        if z>.4: m.detail([ticket(x+(w-.30)*t,y-d+.0265,z-.014) for t in (-.33,0,.33)])
def plinth(m, x, y, z, w, h, rot=0, front='laminate_grey', body='laminate_grey'): m.add(crate(x,y,z,w,w,h,body,rot,fine=dict(t='screen_black',f=front)),1.6)
def vanity(m, x, y, rot, L=2.0):
    """Counter with two round mirrors, one of them turned down."""
    q=lambda u,v: (x+u*math.cos(math.radians(rot))-v*math.sin(math.radians(rot)),y+u*math.sin(math.radians(rot))+v*math.cos(math.radians(rot)))
    m.add([crate(*q(0,0),.875,L,.48,.045,'laminate_white',rot,skip='k'),crate(*q(0,.02),.075,L-.10,.40,.80,'laminate_dark',rot,skip='bk'),crate(*q(0,.04),0,L-.16,.34,.075,'void_black',rot,skip='bkt')],1.3)
    m.detail([K.quad(.004,.80,(*q(u,-.1808),.475),(0,0,rot),'void_black') for u in (-.32,.32)])
    for u,t,s in ((-.46,99,8),(.50,76,-14)): m.detail(K.xform(K.join([K.cyl(.075,.012,(0,.06,.92),'steel_dark',16),K.cyl(.007,.20,(0,.06,.93),'steel_dark',6,caps=False),K.xform(K.join([K.lathe([(0,-.009),(.158,-.008),(.166,0),(.158,.008),(.152,.0086)],'plastic_black',26),K.lathe([(.152,.0086),(0,.0086)],'chrome',26)]),(0,.045,1.285),(t,0,s))]),(*q(u,0),0),(0,0,rot)))
def stool(m, x, y, mat='velvet_red'):
    m.detail([K.lathe([(.19,.003),(.19,.012),(.03,.03),(.024,.05),(.024,.47),(.05,.50)],'steel_dark',14,(x,y,0)),K.lathe([(.05,.50),(.172,.502),(.186,.53),(.175,.572),(.13,.590),(0,.592)],mat,18,(x,y,0),sharp=60)])

def perfume_room(m):
    G='laminate_grey'; W='laminate_white'; D='laminate_dark'; sx0,sx1=XS-1.575,XS+1.575; sill=.42
    # front: glass between the columns, a low display behind it, dark header above
    m.add(wall('x',-11.72,11.72,DATUM,4.95,FRONT,-1,'laminate_dark',[(sx0,sx1,DATUM,3.0)]),.7); m.detail(bar('x',-11.72,11.72,(FRONT-.006,DATUM),.03,.03,'brass',2))
    m.add(wall('x',-PX,PX,DATUM,PH,FRONT+.05,1,G,[(sx0,sx1,DATUM,3.0)]),.5)
    for a,b in ((-5.66,sx0),(sx1,5.66)):
        m.add([wall('x',a,b,0,sill,FRONT-.02,-1,'laminate_dark'),face([(a,FRONT-.02,sill),(b,FRONT-.02,sill),(b,FRONT+.66,sill),(a,FRONT+.66,sill)],(0,0,1),W),wall('x',a,b,0,sill,FRONT+.66,1,G)],1.0)
        for x in (a,b): m.add(wall('y',FRONT-.02,FRONT+.66,0,sill,x,1 if x==b else -1,G),.5)
        m.detail([bar('x',a,b,(FRONT,sill+.012),.04,.024,'steel',1.4),bar('x',a,b,(FRONT,DATUM-.02),.04,.04,'steel_dark',1.4),bar('x',a,b,(FRONT-.026,.05),.014,.10,'steel',2)])
        k=max(1,round((b-a)/1.35)); m.window([pane('x',a+(b-a)*i/k,a+(b-a)*(i+1)/k,sill+.02,DATUM-.03,FRONT) for i in range(k)])
        for i in range(1,k): x=a+(b-a)*i/k; m.detail(bar('z',sill+.02,DATUM-.04,(x,FRONT),.008,.014,'rubber_black',1.2))
    roller(m,sx0,sx1,1.15,DATUM); m.block(-PX,FRONT-.05,sx0,FRONT+.05); m.block(sx1,FRONT-.05,PX,FRONT+.05)
    o,w=letters('PARFUM',.20,.025,'brass',('laminate_white',),.62); m.detail(K.xform(o,(XS,FRONT-.012,3.15)))
    # the room
    m.add(wall('x',-PX,PX,0,PH,PB,-1,G),1.0); m.add([wall('y',FRONT+.05,PB,0,PH,s*PX,-s,G) for s in (-1,1)],1.0)
    m.add(face([(-PX,FRONT+.05,PH),(PX,FRONT+.05,PH),(PX,PB,PH),(-PX,PB,PH)],(0,0,-1),'plaster_dark'),.8)
    for x in (-5.40,-2.68,.27,2.85,5.45): m.detail(K.quad(.005,PH,(x,PB-.0008,PH/2),mat='void_black'))
    for s in (-1,1):
        for y in (6.9,8.1,9.3,10.5): m.detail(K.quad(.005,PH,(s*(PX-.0008),y,PH/2),(0,0,-90*s),'void_black'))
        m.detail(bar('y',FRONT+.05,PB,(s*(PX-.006),.05),.012,.10,'steel',2))
    m.detail(bar('x',-PX,PX,(PB-.006,.05),.012,.10,'steel',2))
    brand_bay(m,XS,1.9,(('carton_gift',4,1),('flacon_d',5,1),('flacon_b',7,1),('flacon_a',5,1),('flacon_b',6,1.1)),'ALMOST',D)                                          # dark inside: the stone stands in front of it and needs something to burn against
    brand_bay(m,XS-2.75,1.5,(('carton_gift',2,1.1),('flacon_b',5,1),('flacon_b',4,1),('flacon_c',1,1.2),('flacon_b',0,1)))
    brand_bay(m,XS+2.75,1.5,(('carton_gift',3,1),('flacon_b',5,1.1),('flacon_b',5,1),('flacon_b',4,1),('flacon_b',0,1)))
    brand_bay(m,XS+5.35,1.5,(('carton_gift',2,1),('flacon_b',0,1),('flacon_b',1,1),('flacon_b',0,1),('flacon_b',0,1)))
    # the table, the crystal, its light. It has a price like everything else
    m.put('perfume_table',(XS,CY,0)); m.add(crate(XS,CY+.10,1.02,.15,.15,.13,W),4); m.anchor('crystal',(XS,CY+.10,1.25),0,id=1); m.detail(K.xform(price(0,0,0,0,.054,0),(XS,CY+.0235,1.104)))
    c=(XS,CY+.10,1.25); q=.08
    for r,d,P in (((180,0,0),(0,0,1),16),((-90,0,0),(0,-1,0),44),((90,0,0),(0,1,0),44),((0,90,0),(-1,0,0),44),((0,-90,0),(1,0,0),44)): m.light('special',tuple(c[i]+d[i]*q for i in range(3)),(.05,.05),P,(1,1,1),r)
    m.light('special',(XS,FRONT-.03,.62),(2.6,.9),7,(1,1,1),(-84,0,0),110)                                 # and what the many bounces of the white room would send out under the shutter
    for r in (1.62,1.92): m.detail(K.lathe([(r+.012,.0012),(r-.012,.0012)],'brass',48,(XS,CY,0)))
    m.detail(K.tube([(XS+.95*math.cos(2*math.pi*i/32),CY+.95*math.sin(2*math.pi*i/32),2.62) for i in range(32)],.020,'paint_white',6,closed=True))                   # a ring lamp, switched off
    for i in range(3): t=math.radians(90+120*i); m.detail(bar('z',2.63,PH,(XS+.95*math.cos(t),CY+.95*math.sin(t)),.004,.004,'steel',1))
    for x in (-4.4,1.9,4.4):
        for y in (7.3,10.1): m.detail([K.lathe([(.062,-.004),(.080,-.006),(.082,0)],'steel',14,(x,y,PH)),K.lathe([(0,-.001),(.062,-.004)],'screen_black',14,(x,y,PH))])
    # sampler stand: the strip on its glass is still spinning (runtime)
    x,y=.36,7.98; m.detail([K.lathe([(.16,0),(.165,.006),(.155,.012),(.022,.022),(.016,.05),(.016,.99),(.05,1.0)],'steel_dark',18,(x,y,0)),K.lathe([(.05,1.0),(.186,1.003),(.190,1.008),(.187,1.014)],'steel',28,(x,y,0)),K.lathe([(.187,1.014),(0,1.014)],'screen_black',28,(x,y,0))])
    m.detail(K.lathe([(.030,0),(.034,.004),(.034,.034),(.031,.034),(.031,.006),(0,.006)],'brass',12,(x-.06,y+.10,1.014))); m.put('flacon_c',(x+.075,y+.09,1.014),14,scale=1.15); m.block(x-.17,y-.17,x+.17,y+.17)
    for i in range(6): m.detail([K.xform(K.quad(.011,.125,(0,0,.0625),(0,0,t),'paper'),(x-.06+.0025*(i-2.5),y+.10+.002*(i%3),1.021),(-9+4*(i%4),-22+9*i,-12+5*i)) for t in (0,180)])
    m.anchor('sampler',(x,y-.075,1.0148),0,length=.125,width=.011)
    # displays on the floor and in the windows
    vanity(m,-5.80,8.6,90); stool(m,-5.22,8.05); stool(m,-4.85,9.30)
    for x,y,h,p,s,r in ((-3.75,7.75,.95,'flacon_c',2.7,14),(-3.55,10.05,1.12,'flacon_b',2.8,-16),(1.75,9.95,1.05,'flacon_a',2.6,8)): plinth(m,x,y,0,.40,h,r); m.put(p,(x,y,h),r+6,scale=s); m.detail(price(x+.05,y-.155,h,r))
    for x,h,p,s,r in ((-5.15,.30,'flacon_a',2.5,8),(-4.35,.52,'flacon_d',2.4,-6),(-3.45,.22,'flacon_c',2.8,4),(1.05,.46,'flacon_b',2.7,-8),(1.95,.24,'flacon_d',2.5,10),(3.05,.60,'flacon_a',2.7,0),(4.25,.34,'flacon_c',2.8,-10),(5.05,.50,'flacon_b',2.6,6)):
        y=FRONT+.36; plinth(m,x,y,sill,.30,h,r,'chrome'); m.put(p,(x,y,sill+h),r,scale=s); m.detail(price(x+.02,y-.25,sill,r*.5,.070))
    # the corner where you wait for somebody who is choosing: a pouf, and a bag that is already packed
    x,y=4.55,7.75; m.detail([K.lathe([(.44,0),(.44,.05)],'void_black',24,(x,y,0)),K.lathe([(.46,.05),(.49,.07),(.50,.24),(.49,.37),(.45,.415),(.30,.432),(.03,.425),(0,.415)],'velvet_red',28,(x,y,0),sharp=60)])
    m.add(crate(x+.10,y+.06,.428,.23,.10,.29,'paper',24,skip='bt'),2); m.detail([K.xform(K.tube([(-.055,0,.29),(-.05,0,.37),(0,0,.40),(.05,0,.37),(.055,0,.29)],.0025,'plastic_black',5,.03,3),(x+.10-s*.02,y+.06+s*.045,.428),(0,0,24)) for s in (-1,1)]); m.detail(K.xform(price(0,0,0,0,.062,0),(x+.10+.0208,y+.06-.0467,.60),(0,0,24)))
    m.add(picture('promo',.80,1.267,(PX-.024,9.55,1.60),(0,0,-90)),1.6); m.detail(frame_bars('y',9.15,9.95,.967,2.233,PX-.016,.025,.032,'alu_dark'))
    m.put('camera_dome',(2.9,6.35,PH)); m.put('sprinkler',(-2.9,9.6,PH)); m.put('sprinkler',(3.1,9.6,PH)); m.put('smoke_detector',(.9,7.6,PH)); m.put('vent_diffuser',(-4.3,8.7,PH))
    m.put('shoes_pair',(XS+1.16,FRONT-.42,0),180+4)                                                      # somebody took them off before going in
    m.anchor('notice',(-3.42,FRONT-.006,1.56),0,w=.30,h=.42,glow=.20,notice=dict(look='plain',icon='info',title='This shop is closed',body=['The shutter does not go all the way down.','Thank you for your understanding.']))
    m.anchor('notice',(.80,FRONT-.006,1.56),0,w=.30,h=.42,glow=.20,notice=dict(look='plain',icon='info',title='Testers',body=['All testers are full.','None of them has been tried.']))

# ---------------------------------------------------------------- the open shop
def shelves(m):
    x,(y1,y0)=FINX,FIN; ym=(y0+y1)/2; D='laminate_dark'
    for i in range(4): y=y1-.6-1.2*i; m.put('shelf_bay',(x-.225,y,0),-90); m.put('shelf_bay_b',(x+.225,y,0),90)
    for y in (y1+.05,y0-.05):
        m.add(crate(x,y,0,1.34,.10,2.36,'wood_walnut'),1.0); m.detail(bar('x',x-.676,x+.676,(y,.05),.112,.10,'steel',1.4))
    m.detail([bar('y',y0,y1,(x,2.235),.90,.05,D,1.6),bar('y',y0,y1,(x,2.262),1.02,.012,'brass',1.6)]); m.anchor('ad_v',(x,y1+.115,1.24),180,w=1.2,h=1.8,id='perfume'); m.detail(frame_bars('x',x-.6,x+.6,.34,2.14,y1+.105,.03,.03,'alu_dark'))
    m.add(wall('x',-11.8,STX,0,4.95,-11.92,1,D),.7); m.detail(bar('x',-11.75,STX,(-11.914,.05),.012,.10,'steel',2.4))
    for i,p in enumerate(('shelf_bay','shelf_bay_b','shelf_bay_b','shelf_bay_b')): m.put(p,(-7.9+1.2*i,-11.70,0),180)
    # front light, so that the goods are more than silhouettes: long washes that stand for the spots on the tracks
    m.light('accent',(x-1.9,ym,3.30),(.06,4.4),20,WARM,(0,-44,0),110); m.light('accent',(x+1.9,ym,3.30),(.06,4.4),20,WARM,(0,44,0),110); m.light('accent',(-6.1,-9.9,3.30),(4.4,.06),17,WARM,(-44,0,0),110)
    for dx,t in ((-1.9,-.2),(1.9,.2)):
        m.detail(bar('y',y0+.1,y1-.1,(x+dx,3.445),.036,.034,'plastic_black',2.4))
        for i in range(4): y=y1-.6-1.25*i; spot(m,x+dx,y,(x+t,y+.05,1.2),i!=(3 if dx<0 else 1),cast=False)
    m.detail(bar('x',-8.4,-3.8,(-9.9,3.445),.036,.034,'plastic_black',2.4))
    for i in range(4): spot(m,-7.9+1.2*i,-9.9,(-7.9+1.2*i,-11.5,1.2),i!=2,cast=False)
    rack(m,-2.55,1.85)

def rack(m, x0, x1, z0=.22, H=2.10, s=.42):
    """Diagonal wine rack along the back wall, lit along its upper edge. Five bottles are left, none of them next to another."""
    y=-11.92; d=.29; W='wood_walnut'; L=x1-x0; t=.009; q=math.sqrt(.5)
    fy,fz=y+d+.34,z0+H+.30; m.detail([bar('x',x0+.25,x1-.25,(fy,fz),.06,.04,'plastic_black',1.4),bar('x',x0+.27,x1-.27,(fy-.006,fz-.021),.034,.006,'em_shelf',1.4)]+[K.tube([(x,y+.01,z0+H+.12),(x,y+d*.6,fz+.04),(x,fy,fz)],.008,'plastic_black',5,.10,3) for x in (x0+.45,x1-.45)]); m.light('accent',((x0+x1)/2,fy-.008,fz-.034),(L-.6,.03),13,WARM,(-36,0,0),130)
    m.add([crate((x0+x1)/2,y+d/2,0,L+.05,d-.03,z0,'laminate_dark',skip='bk'),crate((x0+x1)/2,y+d/2,z0+H,L+.08,d+.01,.03,W,skip='k')]+[crate(x,y+d/2,z0,.03,d+.01,H,W,skip='bkt') for x in (x0-.015,x1+.015)],.8)
    for sg in (1,-1):
        for k in range(-20,40):
            c=k*s; za,zb=(max(0,-c),min(H,L-c)) if sg>0 else (max(0,c-L),min(H,c))                          # x = c + z  or  x = c - z
            if zb-za<.08: continue
            A_,B_=Vector((x0+c+sg*za,0,z0+za)),Vector((x0+c+sg*zb,0,z0+zb)); n=Vector((-sg*q,0,q))*t; P=[(*(v+o)[:1],yy,(v+o)[2]) for yy in (y,y+d) for v in (A_,B_) for o in (-n,n)]
            F=[[4,5,7,6],[1,3,7,5],[0,4,6,2]]; m.add(K.from_data(P,F if sg>0 else [f[::-1] for f in F],W,None,'plank',smooth=False),.55)
    for a,b,foil in ((1,2,'paint_red'),(2,5,'paint_cream'),(4,7,'paint_red'),(5,12,'paint_yellow'),(7,10,'paint_red')):
        x,z=x0+(a+b)*s/2,z0+(b-a)*s/2+.066; m.add([K.lathe([(.038,.03),(.038,.17),(.030,.20),(.0165,.228)],'glass_green',10,(x,y+.02,z),(-90,0,0)),K.lathe([(.0165,.228),(.0145,.275),(.0160,.278),(.0160,.294),(0,.295)],foil,8,(x,y+.02,z),(-90,0,0))],4)

DESK=(8.75,-4.75,-90)                             # till: the customer comes from the shelves, the open drawer looks towards the east gate
def till(m):
    D='laminate_dark'; a,b=6.6,9.6; z0,z1=1.0,2.36; m.add(wall('x',STX,11.8,0,4.95,STY,1,D,[(a,b,z0,z1)]),.8); m.add(niche('x',a,b,z0,z1,STY,1,.34,D,'wood_walnut'),1.8); m.add(wall('y',-11.92,STY,0,4.95,STX,-1,D),.7)
    m.detail(frame_bars('x',a,b,z0,z1,STY+.006,.02,.016,'brass')); m.detail(bar('x',STX,11.8,(STY+.006,.05),.012,.10,'steel',2.2)); m.detail(bar('y',-11.92,STY,(STX-.006,.05),.012,.10,'steel',2.4)); m.detail(bar('z',.10,1.50,(STX-.002,STY+.002),.05,.05,'steel',1.4))
    lev=(z0,1.46,1.93)
    for z in lev[1:]: m.add(crate((a+b)/2,STY-.185,z-.018,b-a-.004,.30,.018,D,skip='klr'),1.6); m.detail(bar('x',a+.002,b-.002,(STY-.032,z-.009),.006,.022,'brass',1.5))
    for z in (*lev[1:],z1): m.detail(bar('x',a+.03,b-.03,(STY-.055,z-.024),.014,.010,'em_shelf',1.5)); m.light('accent',((a+b)/2,STY-.062,z-.032),(2.9,.016),5.5,SHELF,(-28,0,0))
    n=14                                                                                                    # one shelf of whisky has its back to us; the shelves above and below behave
    for i in range(n): x=a+.17+2.66*i/(n-1); m.put('bottle_whisky',(x,STY-.17,lev[1]),0); m.detail(K.xform(ticket(0,0,0,.034),(x,STY-.0275,lev[1]-.009),(0,0,180)))
    for i in range(6): m.put('bottle_vodka',(a+.30+2.40*i/5,STY-.18,lev[2]),180)
    for i in range(5): m.put('carton_gift',(a+.40+2.2*i/4,STY-.17,z0),180+5*(i%3-1),scale=1.35)
    # the drawer is open and its lamp is on. Everything here is in the desk's own axes: customers at -y, staff at +y
    X,Y,r=DESK; m.put('cash_desk',(X,Y,0),r); c,s=math.cos(math.radians(r)),math.sin(math.radians(r)); w=lambda x,y,z=0: (X+x*c-y*s,Y+x*s+y*c,z); G='laminate_grey'
    dx,dy=-.42,.53; tray=[crate(*w(dx,dy)[:2],.752,.44,.30,.034,G,r),crate(*w(dx,dy+.150)[:2],.752,.44,.008,.09,G,r),crate(*w(dx-.217,dy)[:2],.752,.006,.30,.09,G,r),crate(*w(dx+.217,dy)[:2],.752,.006,.30,.09,G,r)]; m.add(tray,3.5)
    m.detail([K.xform(K.box((.085,.12,.002),(-.155+.103*i,.06,.7872),'void_black'),w(dx,dy),(0,0,r)) for i in range(4)]+[K.lathe([(.041,.002),(.034,.0),(.020,.0005),(0,.001)],'void_black',10,w(dx-.155+.103*i,dy-.08,.7862)) for i in range(4)])
    m.detail(K.xform(price(0,0,0,180,.05,0),w(dx,.6845,.800),(0,0,r)))
    # somebody's own lamp, bent over the open drawer
    L=(-.31,.515,1.185); m.detail(K.xform(K.join([K.lathe([(.038,0),(.038,.010),(.030,.018),(.007,.022),(.007,.034)],'paint_cream',16,(-.15,.348,.92)),K.tube([(-.15,.348,.95),(-.15,.348,1.18),(-.20,.420,1.305),(L[0]+.012,L[1]-.010,1.262)],.0045,'plastic_black',6,.07,5,caps=False),
        K.xform(K.join([K.lathe([(.047,0),(.043,.012),(.024,.052),(.013,.064),(.013,.080),(0,.082)],'paint_cream',18),K.lathe([(0,.050),(.021,.049),(.045,.001)],'paint_white',14),K.lathe([(0,-.001),(.013,.006),(.016,.018),(.010,.034)],'em_warm',10)]),L,(-8,10,0))]),(X,Y,0),(0,0,r)))
    m.light('accent',w(L[0],L[1],L[2]-.012),(.05,.05),4.2,(1,.66,.36),(-6,6,r),140)
    # staff door, and over it the only green thing in the shop
    y=-10.75; m.detail([crate(STX-.02,y,0,.05,1.04,2.12,'steel_dark',skip='br'),crate(STX-.045,y,0,.03,.94,2.07,G,skip='br'),crate(STX-.0615,y,.02,.005,.90,.30,'steel',skip='br'),K.tube([(STX-.06,y+.38,1.02),(STX-.115,y+.38,1.02),(STX-.115,y+.26,1.02)],.009,'steel',6,.02,2),K.cyl(.026,.006,(STX-.06,y+.38,1.02),'steel',12,rot=(0,-90,0))])
    m.detail(picture('door_auth',.42,.13,(STX-.0615,y,1.56),(0,0,-90))); m.detail(crate(STX-.03,y,2.27,.06,.46,.23,'alu_dark',skip='r')); m.anchor('exit',(STX-.0605,y,2.385),-90,w=.43,h=.20,dir='ahead'); m.light('accent',(STX-.09,y,2.38),(.36,.12),1.3,(.10,1.0,.40),(0,62,0))
    m.anchor('ad_v',(STX-.05,-8.75,1.32),-90,w=1.2,h=1.8,id='watch'); m.detail(frame_bars('y',-9.35,-8.15,.42,2.22,STX-.025,.03,.05,'alu_dark')); m.put('fire_ext',(STX-.02,-9.80,0),-90)
    # fuse box next to the rack, and the sockets of a shop that has moved its shelves
    m.detail([K.quad(.46,.74,(2.40,-11.9185,1.52),(0,0,180),G)]+frame_bars('x',2.17,2.63,1.15,1.89,-11.916,.012,.010,'steel')+[K.lathe([(.012,0),(.012,.005),(0,.006)],'steel',8,(2.56,-11.918,1.52),(-90,0,0))])

def watch(strap, dial):
    """On its stand, tilted to the customer: strap loop, case, dial, two hands at 3:14."""
    ink='laminate_white' if dial=='screen_black' else 'plastic_black'; o=[crate(0,.012,0,.062,.075,.014,'plastic_black'),crate(0,.030,.010,.016,.010,.055,'plastic_black',skip='bt')]
    o.append(K.xform(K.sweep([(-.0014,-.009),(.0014,-.009),(.0014,.009),(-.0014,.009)],[(0,.026*math.cos(t),.034*math.sin(t)) for t in (2*math.pi*i/14 for i in range(14))],strap,closed=True),(0,.022,.062),(-12,0,0)))
    f=[K.lathe([(.0205,0),(.0208,.0070),(.0190,.0095),(.0180,.0093)],'steel',20),K.lathe([(.0180,.0093),(0,.0093)],dial,20),crate(.0220,0,.003,.0035,.0022,.003,'steel')]
    mark=lambda r,l,w,z,deg: K.xform(K.floor_quad(r-l/2,-w/2,r+l/2,w/2,z,ink),rot=(0,0,90-deg))
    f+=[mark(.0062,.0165,.0011,.0099,84),mark(.0040,.0115,.0017,.0102,97)]+[mark(.0155,.0026 if h%3 else .0040,.0009,.0097,30*h) for h in range(12)]
    o.append(K.xform(K.join(f),(0,-.006,.071),(62,0,0))); return K.join(o)
def vitrines(m):
    P='wood_walnut'; w=(-10.2,-7.6,1.04,1.60); e=(8.04,8.96,1.00,1.66)
    m.add(wall('x',-11.72,-PX+.1,0,DATUM,FRONT,-1,P,[w]),1.0); m.add(wall('x',PX-.1,11.72,0,DATUM,FRONT,-1,P,[e]),1.0)
    for s,J,h in ((-1,(6.7,8.9,10.95),w),(1,(7.2,9.75,10.95),e)):
        m.detail(bar('x',s*6.3,s*11.72,(FRONT-.006,.05),.012,.10,'steel',2))
        for x in J: low=h[0]<s*x<h[1]; m.detail([K.quad(.005,z1-z0,(s*x,FRONT-.0012,(z0+z1)/2),mat='void_black') for z0,z1 in (((0,h[2]-.03),(h[3]+.03,DATUM)) if low else ((0,DATUM),))])
    m.add(niche('x',*w,FRONT,-1,.36,'fabric_black','laminate_grey'),2.4); m.add(niche('x',*e,FRONT,-1,.54,'fabric_black','laminate_grey'),2.2)
    for h in (w,e): m.window(pane('x',*h,FRONT-.002)); m.detail(frame_bars('x',*h,FRONT-.006,.022,.02,'brass'))
    # five watches, each in its own small light, and it is always the same moment
    S=('leather_black','leather_brown','leather_black','leather_tan','leather_brown'); D=('laminate_white','screen_black','laminate_white','laminate_white','screen_black')
    for i in range(5):
        x=w[0]+.30+.50*i; h=(.12,.17,.12,.21,.12)[i]; y=FRONT+.17; m.add(crate(x,y,w[2],.12,.12,h,'leather_black'),2); m.add(K.xform(watch(S[i],D[i]),(x,y-.012,w[2]+h),(0,0,(-6,4,0,-3,5)[i]),1.5),6); m.add(price(x+.115,FRONT+.075,w[2],0,.050),5)
        m.light('accent',(x,FRONT+.075,w[3]-.012),(.03,.03),.42,SHELF,(14,0,0),76); m.detail([K.lathe([(0,0),(.020,0)],'em_white',10,(x,FRONT+.075,w[3]-.003)),K.lathe([(.020,-.003),(.030,-.003),(.030,0)],'steel_dark',10,(x,FRONT+.075,w[3]))])
    # the other one is lit for something that has already been sold; the runtime turns the empty plate and its card
    tx,ty=(e[0]+e[1])/2,FRONT+.28; m.light('accent',(tx,ty,e[3]-.03),(.05,.05),2.4,SHELF,(0,0,0),70); m.detail([K.lathe([(0,0),(.028,0)],'em_white',12,(tx,ty,e[3]-.004)),K.lathe([(.028,-.004),(.040,-.004),(.040,0)],'steel_dark',12,(tx,ty,e[3]))]); m.add(K.lathe([(.205,0),(.205,.026),(.198,.030),(0,.030)],'plastic_black',32,(tx,ty,e[2])),2)
    m.anchor('turntable',(tx,ty,e[2]+.031),0,radius=.19); m.anchor('notice',(e[1]+.36,FRONT-.006,1.44),0,w=.30,h=.20,glow=.42,notice=dict(look='slate',icon='info',title='Reserved',body=['This item has been collected.','Thank you for coming back for it.']))

def basket(m, x, y, rot):
    """Shopping basket on the floor with one thing in it."""
    o=[]; T=[(.17,.10,.012),(.215,.145,.205),(.228,.158,.21),(.228,.158,.222),(.211,.141,.222),(.166,.096,.018)]
    for (w0,d0,za),(w1,d1,zb) in zip(T,T[1:]):
        r=lambda w,d,z:[(px,py,z) for px,py in K.rrect(2*w,2*d,.05,3)]; A_,B_=r(w0,d0,za),r(w1,d1,zb); n=len(A_); o.append(K.from_data(A_+B_,[[i,(i+1)%n,n+(i+1)%n,n+i] for i in range(n)],'plastic_red',None,'tub'))
    o+=[K.extrude(K.rrect(.332,.192,.045,3),.004,'plastic_red',(0,0,.014)),K.extrude(K.rrect(.30,.16,.04,2),.012,'plastic_black',(0,0,0))]
    for s in (-1,1): o.append(K.xform(K.tube([(-.20,0,0),(-.17,0,.14),(-.10,0,.165),(.10,0,.165),(.17,0,.14),(.20,0,0)],.006,'steel',6,.03,2),(0,s*.02,.205),(s*62,0,0)))
    m.detail(K.xform(K.join(o),(x,y,0),(0,0,rot))); m.put('carton_gift',(x-.04,y+.01,.02),rot+28); m.block(x-.2,y-.2,x+.2,y+.2)

def pallet(m, x, y, rot):
    """Tonight's delivery, strapped and never opened. Every label says the same."""
    q=lambda o: K.xform(o,(x,y,0),(0,0,rot)); R=random.Random(9); W='wood_oak'; bx=lambda u,v,z,w,d,h,mat,t=0,skip='b': crate(u,v,z,w,d,h,mat,t,skip)
    m.add([q(bx(0,(j-2)*.17,.122,1.2,.12,.022,W,0,'')) for j in range(5)]+[q(bx((i-1)*.53,(j-1)*.327,.022,.145,.10 if j!=1 else .145,.10,W,0,'bt')) for i in range(3) for j in range(3)]+[q(bx(0,(j-1)*.35,0,1.2,.10,.022,W)) for j in range(3)],.8)
    m.add([q(bx((i-1)*.402,(j-.5)*.402,.145+.342*k,.394,.394,.338,'cardboard',R.uniform(-1.6,1.6))) for k in range(4) for i in range(3) for j in range(2) if k<3 or (i,j) in ((0,0),(0,1),(1,1))],1.3)
    for u,v,k,f in ((0,-.402,2,0),(1,-.402,1,0),(-1,-.402,0,0),(-1,.402,1,180),(1,.402,2,180)): m.detail(q(K.xform(K.join([K.quad(.15,.10,(0,0,0),mat='paper'),K.xform(figures('3.14',.040,'plastic_black'),(0,-.0006,.012))]),(u*.402+.05,v*1.01,.145+.342*k+.20),(0,0,f))))
    for u,h in ((-.30,1.5115),(.34,1.1695)): m.detail([q(K.quad(.016,h-.145,(u,s*.4085,(h+.145)/2),(0,0,0 if s<0 else 180),'plastic_black')) for s in (-1,1)]+[q(K.floor_quad(u-.008,-.4085,u+.008,.4085,h,'plastic_black'))])
    for u,v,z in ((-.402,-.201,1.5125),(-.402,.201,1.5125),(0,.201,1.5125),(0,-.201,1.1705),(.402,-.201,1.1705),(.402,.201,1.1705)): m.detail(q(K.floor_quad(u-.19,v-.026,u+.19,v+.026,z,'paint_cream')))

def islands(m):
    m.put('gondola',(-7.3,-2.05,0),8); m.put('gondola',(-4.5,-1.75,0),-4); pallet(m,-6.0,-6.2,14)
    m.put('promo_totem',(-9.5,-3.6,0),-70); m.put('promo_totem',(6.7,1.8,0),-82)
    # three giants on their plinths, where the path turns
    x,y=ISLE; m.add(K.lathe([(.80,0),(.80,.085),(.79,.095),(0,.095)],'laminate_dark',36,(x,y,0),sharp=30),1.5); m.detail(K.lathe([(.803,.085),(.803,.096),(.785,.0965)],'brass',36,(x,y,0)))
    for u,v,h,p,sc,rt in ((-.34,-.02,.86,'flacon_a',2.7,10),(.16,.32,1.10,'flacon_c',2.9,-8),(.26,-.30,.62,'flacon_d',2.5,16)):
        plinth(m,x+u,y+v,.095,.32,h,rt,'laminate_white',body='laminate_white'); m.put(p,(x+u,y+v,.095+h),rt+4,scale=sc); q=math.radians(rt); m.detail(price(x+u+.128*math.sin(q)+.03,y+v-.128*math.cos(q),.095+h,rt,.066))
    basket(m,*BASKET,24)
    for x in (-6,6):
        for y in (-5.7,5.7): mirror_column(m,x,y)
    # cables of things that were never meant to stand there, taped down
    for (xa,ya),(xb,yb) in (((6.93,1.95),(6.28,5.38)),((-9.35,-3.85),(-6.36,-5.50))):
        L=math.hypot(xb-xa,yb-ya); m.detail(K.xform(K.floor_quad(0,-.025,L,.025,.0014,'rubber_black'),(xa,ya,0),(0,0,math.degrees(math.atan2(yb-ya,xb-xa)))))

def tracks(m):
    for y,x0,x1 in ((-2.9,-10.5,-2.4),(-6.2,-10.5,-2.4),(4.1,-10.5,10.5),(-4.4,3.0,10.5)): m.detail(bar('x',x0,x1,(y,3.445),.036,.034,'plastic_black',4))
    for x,y,t,on in ((-9.2,-2.9,(-9.5,-3.6,1.0),False),(-7.4,-2.9,(-7.3,-2.1,1.0),True),(-6.0,-2.9,(-6.0,-2.2,.8),False),(-4.6,-2.9,(-4.5,-1.8,1.0),True),
        (-8.0,-6.2,(-8,-7,0),False),(-6.0,-6.2,(-6,-6.2,1.0),True),
        (-9.0,4.1,(-9,5.5,1.2),False),(2.5,4.1,(3.7,2.0,1.1),True),(5.4,4.1,(4.05,2.1,1.1),True),(6.4,4.1,(6.6,2.4,1),False),(9.4,4.1,(9,5.5,1),False),
        (3.2,-4.4,(*BASKET,0),True),(5.2,-4.4,(5.2,-6,1),False),(8.2,-4.4,(8.3,-4.7,1.1),False)): spot(m,x,y,t,on,7.0 if x==3.2 else 4.8)
    for s in (-1,1): spot(m,XS+s*.9,4.1,(XS+s*.62,FRONT,2.45),True,4.2,spread=40)                     # on the closed half of the perfume shop
    for x,y,st in ((-10.4,-9.3,'on'),(-8.9,-9.3,'off'),(1.9,-9.8,'on'),(8.4,-6.3,'on'),(9.9,-6.3,'flick'),(8.4,4.7,'off'),(9.9,4.7,'on')):
        A.luminaire_housing(m,x-.75,x+.75,y,3.50); A.luminaire(m,x,y,3.50,1.5,st)
    m.put('camera_dome',(7.2,-3.3,3.42)); m.put('sprinkler',(-4.5,-4.6,3.42)); m.put('sprinkler',(4.5,-1.6,3.42))

def side_walls(m):
    # west: glass towards the gate; you can see the shop from its seats
    x=-11.80; y0,y1=-11.92,-5.72
    m.detail([bar('y',y0,y1,(x,.06),.08,.12,'steel_dark',1.6),bar('y',y0,y1,(x,3.27),.08,.08,'steel_dark',1.6)]); n=4
    m.window([pane('y',y0+(y1-y0)*i/n,y0+(y1-y0)*(i+1)/n,.12,3.24,x) for i in range(n)]); m.block(x-.05,y0,x+.05,y1)
    for i in range(1,n): m.detail(bar('z',.12,3.23,(x,y0+(y1-y0)*i/n),.014,.008,'rubber_black',.8))
    # everything else is closed: outer faces with panel joints and a skirting
    for e,a,b in ((-1,FRONT,11.95),(1,FRONT,11.95),(1,-11.95,-5.7)):
        X=e*11.86; m.add(wall('y',a,b,0,3.32,X,e,'laminate_white'),.6); m.detail(bar('y',a,b,(X+e*.006,.06),.012,.12,'steel',1.6))
        k=math.ceil((a+.3)/1.2)
        while k*1.2<b-.2: m.detail(K.quad(.007,3.32,(X+e*.001,k*1.2,1.66),(0,0,90*e),'void_black')); k+=1
    m.add(wall('y',STY,-5.7,0,4.95,11.80,-1,'laminate_dark'),.6)
    for s,yy in ((-1,8.85),(1,8.85),(1,-9.2)): m.anchor('ad_h',(s*11.90,yy,1.62),90*s,w=3.0,h=1.5); m.detail(frame_bars('y',yy-1.5,yy+1.5,.87,2.37,s*11.875,.045,.05,'alu_dark'))
    for s in (-1,1): m.add(wall('x',-12,12,-.3,5.2,s*12.0,s,'paint_dark'),.15)

def people(m):
    for x,y,r,look in ((-1.5,-4.35,90,'shelf'),(-5.6,-10.5,0,'shelf'),(2.35,-6.1,-90,'shelf'),(2.75,4.55,180,'shelf'),(-8.6,4.75,180,'shelf'),(-9.9,-8.4,-90,'window')): m.anchor('stand',(x,y,0),r,look=look)
    m.anchor('queue',(7.75,-4.75,0),90,n=3)

def dressing(m):
    """Six small stories, one group each. A hall shows any combination of them, the sixth rarely; none of them narrows the path."""
    # 1 somebody put a suitcase down to look at the chocolate
    m.put('suitcase_hard',(-5.95,-2.55,0),-24,1); m.put('scarf_drop',(-5.6,-2.2,0),0,1)
    # 2 someone was going to change a tube
    m.put('ladder_a',(-8.95,-8.75,0),-8,2); m.put('sign_wet',(1.2,3.9,0),20,2)
    # 3 shopping, all of it wrapped
    m.put('trolley',(5.1,-6.1,0),-62,3); m.put('carton_gift',(5.05,-6.15,.32),-52,3,2.0); m.put('carton_gift',(5.25,-6.0,.32),-80,3,1.7)
    # 4 the basket has been declared a work of art
    A.exhibit(m,*BASKET,None,0,4)
    # 5 hand luggage does not fit under a shutter
    m.put('backpack_floor',(.78,FRONT-.36,0),168,5); m.put('umbrella_folded',(1.22,FRONT-.44,0),84,5)
    # 6 neither do shoes, it seems
    for x,r in ((XS-1.02,177),(XS-.30,183)): m.put('shoes_pair',(x,FRONT-.42,0),r,6)

def mend(m):
    """Blender dies on triangles with two equal corners, and welding has left a few in the prop library (cash_desk: ten). Drop them from the copy in memory."""
    for n in {p['prop'] for p in m.placed}&set(PL.names()):
        A_=PL._packs[PL.names()[n][0]]; I=A_[n+'.i'].reshape(-1,3); A_[n+'.i']=I[(I[:,0]!=I[:,1])&(I[:,1]!=I[:,2])&(I[:,0]!=I[:,2])].reshape(-1)

def build():
    m=Module('dutyfree',height=3.55)
    for part in (ends,floors,ceiling,perfume_room,shelves,till,vitrines,islands,tracks,side_walls,people,dressing): part(m)
    m.anchor('way',(0,.2,2.98),90,w=3.4,h=.38,two=True); m.detail([bar('y',-1.52,1.92,(.08,2.98),.13,.42,'plastic_black',1.8)]+[bar('z',3.19,3.46,(.08,y),.016,.016,'steel_dark') for y in (-1.1,1.5)])
    A.neighbours(m)
    m.extra['glass']=dict(rain=0,tint=.86); m.extra['env_pos']=[-2.4,1.7,-1.0]; m.extra['probe_grid']=dict(nx=16,nz=13,ys=[.3,1.0,1.7,2.5,3.35])
    m.extra['views']=[((-11,.4,1.62),(0,.4,1.5),20),((11,.2,1.62),(0,-.4,1.5),20)]
    mend(m); return m
