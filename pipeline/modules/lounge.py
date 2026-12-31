"""The Meridian Lounge: the only warm place in the building, and somehow the least comfortable one.

        x  -12        -9        -6        -3         0         3         6         9        12
 y  12  |#window#####drape#####drape#####[ sofa between two lamps ]#####drape#####drape#######|
     9  | back  bar    stools  two chairs      low table        listener's      PIANO, crystal 2
        | bar  counter          and a lamp   chair    chair      chair   the notice
     6  | pantry door            palm            host's desk         table laid for five      |
   5.2  |=== vitrine =====[pier]==            PORTAL           ==[pier]=== walnut fins =======|
     0  |                                  walkway                                            |
  -5.2  |   (open)       (column)   planters     gap     planters   (column)     (open)       |
    -8  | magazines                 five wing chairs that look at the rain        cloakroom   |
   -12  |#######telephone############################ window #################################|

The front of the lounge is one wall 26 cm thick (y 5.20 to 5.46) and carries everything that faces the walkway. Lamps are library
props; `lamp()` puts two small rectangles inside each shade, so the shade itself cuts the cones of light on floor and ceiling.
Long thin things live in the light-mapped shell: there they cost two triangles a face and still get their light along the whole length.
"""
import bmesh, bpy, math, os, random
from kit import arch as A, core as K, proplib as PL
from kit.module import Module
from mathutils import Vector

FW, FB = A.CB, 5.46                             # front wall: face to the walkway, face to the lounge
WX, WO = 11.70, 11.93                           # walls that close the bays at both ends: inner face, face to the neighbour
PX, PH = 3.6, 2.72                              # portal: half width, height
SX0, SX1 = 6.55, 11.58                          # fin screen
FZ = 2.86                                       # top of the tall panels, under the frieze that carries the name
HL = 3.46                                       # lounge ceiling, between the beams
AX = -7.95                                      # edge of the stone floor in front of the bar
WARM = (1, .76, .50); LOW = (1, .68, .39)       # lamp light; lamps turned down
W, B, TAU = 'wood_walnut', 'brass', 2*math.pi
X, Y, Z, NX, NY, NZ = (1,0,0), (0,1,0), (0,0,1), (-1,0,0), (0,-1,0), (0,0,-1)

# ------------------------------------------------------------------------------------------------------------ helpers
def aim(dx, dy, dz):
    """Euler angles in degrees that turn a light's -z towards a direction."""
    L = math.sqrt(dx*dx+dy*dy+dz*dz); return (math.degrees(math.acos(max(-1,min(1,-dz/L)))), 0, math.degrees(math.atan2(-dx, dy)))
def cut(o, *dirs):
    """Drop the faces that look along any of the given directions: backs against walls, undersides on floors."""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update(); D = [Vector(d) for d in dirs]
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if any(f.normal.dot(d) > .99 for d in D)], context='FACES'); bm.to_mesh(o.data); bm.free(); o.data.update(); return o
VENEER = random.Random(31)
def grain(o, axis, off=None):
    """Run the wood grain (u) along an axis; every piece is cut from another spot of the veneer."""
    k = 'xyz'.index(axis); me = o.data; me.update(); uv = me.uv_layers.active.data; du, dv = off or (VENEER.uniform(0,1.6), VENEER.uniform(0,1.6))
    for p in me.polygons:
        n = [abs(q) for q in p.normal]
        if n[k] > .8: continue                                              # end grain
        j = min((i for i in range(3) if i != k), key=lambda i: n[i])
        for i in p.loop_indices: c = me.vertices[me.loops[i].vertex_index].co; uv[i].uv = (c[k]+du, c[j]+dv)
    return o
def wood(size, loc, axis='z', hide=(), bev=0.0, seg=1, mat=W): return grain(cut(K.box(size, loc, mat, bev, seg), *hide) if hide else K.box(size, loc, mat, bev, seg), axis)
def slab(size, loc, mat, hide=(), bev=0.0, seg=1): o = K.box(size, loc, mat, bev, seg); return cut(o, *hide) if hide else o
def veneer(x0, x1, z0, z1, y, n):
    """Upright walnut panels facing -y, laid in mirrored pairs from the same leaves of veneer."""
    w = (x1-x0)/n; out = []
    for i in range(n):
        if i%2 == 0: du, dv = VENEER.uniform(0,1.6), VENEER.uniform(0,1.6)
        o = K.quad(w, z1-z0, (x0+w*(i+.5),y,(z0+z1)/2), mat=W); joint = x0+w*(i+1-i%2); uv = o.data.uv_layers.active.data
        for l in o.data.loops: c = o.data.vertices[l.vertex_index].co; uv[l.index].uv = (c.z+du, abs(c.x-joint)+dv)
        out.append(o)
    return out
def turn(objs, loc, rot):
    """Place things that were modelled around the origin, front towards -y."""
    return [K.xform(o, loc, (0,0,rot)) for o in (objs if isinstance(objs, (list,tuple)) else [objs])]
def loft(rings, mat, sharp=40, cap0=True, cap1=True, closed=True):
    """Skin over equally long rings of points; uv in metres along both directions."""
    n = len(rings[0]); V = [p for r in rings for p in r]; F = []; U = []; m = n if closed else n-1
    s = [0]; [s.append(s[-1]+math.dist(rings[0][i], rings[0][(i+1)%n])) for i in range(m)]; t = [0]; [t.append(t[-1]+max(math.dist(a[k], b[k]) for k in range(0,n,max(1,n//4)))) for a, b in zip(rings, rings[1:])]
    for j in range(len(rings)-1):
        for i in range(m): F.append([j*n+i, j*n+(i+1)%n, (j+1)*n+(i+1)%n, (j+1)*n+i]); U.append([(s[i],t[j]),(s[i+1],t[j]),(s[i+1],t[j+1]),(s[i],t[j+1])])
    for on, j in ((cap0,0),(cap1,len(rings)-1)):
        if on: f = [j*n+i for i in range(n)]; f = f[::-1] if j == 0 else f; F.append(f); U.append([(V[i][0],V[i][1]) for i in f])
    return K.from_data(V, F, mat, U, 'loft', sharp=sharp)
def art(name, *part):
    """Atlas rectangle of a piece of printed artwork (or of a part of it); the sheets belong to the prop artists."""
    from kit import props_small, props_equipment
    return props_small.art(name, *part) if name in props_small.ART else props_equipment.art(name, *([part] if part else []))
def letters(text, cap, mat=B, depth=0.0, track=1.16, bev=.003, res=2):
    """Serif capitals centred on x = 0, standing on z = 0, faces in the plane y = 0. Without depth they are a flat inlay."""
    c = bpy.data.curves.new('T', 'FONT'); c.body = text
    for f in ('crosextra/Caladea-Bold','liberation/LiberationSerif-Bold','freefont/FreeSerifBold','dejavu/DejaVuSerif-Bold'):
        p = f'/usr/share/fonts/truetype/{f}.ttf'
        if os.path.exists(p): c.font = bpy.data.fonts.load(p, check_existing=True); break
    c.size = 1; c.space_character = track; c.resolution_u = res; c.fill_mode = 'BOTH' if depth else 'FRONT'; o = bpy.data.objects.new('T', c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); c.size = cap/o.dimensions.y
    if depth: c.extrude = depth/2-bev; c.bevel_depth = bev; c.bevel_resolution = 0
    bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); bpy.data.curves.remove(c)
    q = bpy.data.objects.new('letters', me); bpy.context.scene.collection.objects.link(q); xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]; K.xform(q, (-(min(xs)+max(xs))/2, -min(ys), -depth/2)); K.xform(q, rot=(90,0,0)); K.weld(q, 1e-4); K.set_mat(q, mat)
    if depth:                                                               # nobody sees their backs
        bm = bmesh.new(); bm.from_mesh(q.data); bm.normal_update(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y > .5], context='FACES'); bm.to_mesh(q.data); bm.free()
    elif sum(p.normal.y for p in q.data.polygons) > 0: q.data.flip_normals()
    q.data.update(); K.uv_box(q); return K.shade(q, 40)

# ------------------------------------------------------------------------------------------------------------- lights
def lamp(m, kind, x, y, z=0.0, rot=0, k=1.0, scale=1.0, col=WARM):
    """A library lamp and its light: a pool below, a circle on the ceiling, and the glow of the linen all round."""
    f = kind == 'lamp_floor'; m.put(kind, (x,y,z), rot, 0, scale); b = z+scale*(1.45 if f else .415); r, h, down, up, side = (.200,.24,48,9,3.6) if f else (.155,.17,8,7,3.2); k *= scale*scale
    m.light('accent', (x,y,b-.050*scale), (.05,.05), down*k, col, spread=104 if f else 130); m.light('accent', (x,y,b+.052*scale), (.05,.05), up*k, col, (180,0,0), 86)
    for i in range(4): a = TAU*(i+.5)/4; m.light('accent', (x+r*scale*math.cos(a),y+r*scale*math.sin(a),b), (r*1.3*scale,h*scale), side*k, col, aim(math.cos(a),math.sin(a),0))
def downlight(m, x, y, z, watts=0.0, spread=58, col=WARM):
    """Recessed fitting; without watts it has failed."""
    m.detail(K.lathe([(.060,.0),(.058,-.003),(.050,-.006),(.034,-.004)], B, 10, (x,y,z), sharp=60)); m.detail(K.floor_quad(x-.030,y-.030,x+.030,y+.030,z-.0035,'em_warm' if watts else 'void_black',down=True))
    if watts: m.light('accent', (x,y,z-.012), (.06,.06), watts, col, spread=spread)

# ------------------------------------------------------------------------------------------------------ building parts
def coffers(m, s, y0, y1, nx, ny, mat='plaster_warm', dens=.6):
    """Walnut beams with plaster fields between them and a brass bead along the beams."""
    a, b = sorted((s*y0, s*y1)); L = b-a; m.add(K.floor_quad(-WX,a,WX,b,HL,mat,down=True), dens); d = .34; w = .13; e = .016
    for i in range(nx+1): x = -WX+2*WX*i/nx; m.add(wood((w,L,d), (x,(a+b)/2,HL-d/2), 'y', (Z,Y,NY)), .42); [m.detail(K.floor_quad(q-e/2,a,q+e/2,b,HL-.004,B,down=True)) for q in (x-w/2-e/2,x+w/2+e/2) if abs(q) < WX]
    for j in range(ny+1): y = a+L*j/ny; m.add(wood((2*WX,w,d-.012), (0,y,HL-(d-.012)/2), 'x', (Z,X,NX)), .42); [m.detail(K.floor_quad(-WX,q-e/2,WX,q+e/2,HL-.004,B,down=True)) for q in (y-w/2-e/2,y+w/2+e/2) if a < q < b]
    return lambda i, j: (-WX+2*WX*(i+.5)/nx, a+L*(j+.5)/ny)
def panelling(L, H=HL, n=None, dado=1.0, upper='fabric_green', field=True):
    """A length of panelled wall around x = 0, facing -y."""
    n = n or max(1, round(L/1.15)); w = L/n; S = [grain(K.quad(L, dado, (0,0,dado/2), mat=W), 'x'), K.quad(L, H-dado, (0,0,(H+dado)/2), mat=upper)]
    if field: S += [wood((w-.20,.022,dado-.36), (-L/2+w*(i+.5),-.011,.17+(dado-.36)/2+.02), 'z', (Y,), .011) for i in range(n)]
    S += [wood((L,.020,.15), (0,-.010,.075), 'x', (Y,NZ,X,NX)), wood((L,.034,.045), (0,-.017,dado), 'x', (Y,X,NX)), wood((L,.030,.055), (0,-.015,H-.0275), 'x', (Y,Z,X,NX)), slab((L,.006,.010), (0,-.037,dado+.004), B, (Y,X,NX))]; return S
def wall(m, L, loc, rot, dens=.75, **k): m.add(turn(panelling(L, **k), loc, rot), dens)
def drape(x0, x1, y, z1, seed=0, pleat=.135, amp=.052, mat='fabric_tan'):
    """Lined cloth, hung from a rail and gathered; the back is a plainer sheet."""
    R = random.Random(seed); n = max(2, round((x1-x0)/pleat)); ph = [R.uniform(-.16,.16) for _ in range(n+1)]; am = [R.uniform(.72,1.22) for _ in range(n+1)]; out = []
    for k, rows, back in ((6, ((z1,.55),(z1-.30,.84),(1.7,.98),(.42,1.04),(.012,1.12)), 0), (2, ((z1,.55),(1.15,1.0),(.012,1.12)), 1)):
        V = []; c = n*k+1
        for z, g in rows:
            for i in range(c):
                t = i/k; j = min(n-1, int(t)); f = t-j; a = am[j]*(1-f)+am[j+1]*f; p = ph[j]*(1-f)+ph[j+1]*f; low = 1-z/z1
                V.append((x0+(x1-x0)*i/(c-1)+.020*math.sin(2*TAU*t+p)*g, y+amp*g*a*math.sin(TAU*t+p*3*low)+.010*back, z))
        F = []; U = []; run = [0]
        for i in range(c-1): run.append(run[-1]+(pleat/k*1.7 if back else math.dist(V[c*2+i], V[c*2+i+1])))
        for j in range(len(rows)-1):
            for i in range(c-1): f = [j*c+i+1, j*c+i, (j+1)*c+i, (j+1)*c+i+1]; uv = [(run[q%c],V[q][2]) for q in f]; F.append(f[::-1] if back else f); U.append(uv[::-1] if back else uv)
        out.append(K.from_data(V, F, mat, U, 'drape', sharp=180))
    return out

def front(m):
    """The wall between walkway and lounge."""
    V0, V1, Z0, Z1 = -10.0, -7.7, 1.02, 1.82; P = lambda *a: m.add(veneer(*a), .55); lo = .172       # V: the vitrine
    P(-WX-.02,V0,lo,FZ,FW,2); P(V0,V1,lo,Z0,FW,2); P(V0,V1,Z1,FZ,FW,2); P(V1,-6.46,lo,FZ,FW,1); P(-5.54,-PX-.1,lo,FZ,FW,2); P(PX+.1,5.54,lo,FZ,FW,2)
    m.add(grain(K.quad(2*WX+.04, 3.5-FZ, (0,FW,(3.5+FZ)/2), mat=W), 'x'), .6); m.add(grain(K.quad(2*PX+.2, FZ-PH, (0,FW,(FZ+PH)/2), mat=W), 'x'), .7); m.add([grain(K.quad(SX1-6.46, FZ-PH, ((6.46+SX1)/2,FW,(FZ+PH)/2), mat=W), 'x'), K.quad(WX+.02-SX1, FZ, ((WX+.02+SX1)/2,FW,FZ/2), mat=W)], .5)
    # fascia above: dark boards with shadow between them, so that the light stays below
    m.add(K.quad(2*WX+.04, 1.5, (0,FW,4.25), mat='void_black'), .1); m.add([wood((2*WX+.04,.055,.112), (0,FW-.0275,3.60+.160*i), 'x', (Y,X,NX)) for i in range(9)], .42)
    m.detail([slab((2*WX+.04,.05,.030), (0,FW-.010,3.505), B, (Y,X,NX)), slab((2*WX,.012,.02), (0,FW-.004,4.988), 'void_black', (Y,Z,X,NX))])
    # stone plinth with a brass line, brass in the joints of the veneer
    for a, b in ((-WX,-6.48),(-5.52,-PX-.1),(PX+.1,5.52)): m.add(slab((b-a,.030,.16), ((a+b)/2,FW-.015,.08), 'ceramic_dark', (Y,NZ,X,NX)), .5); m.detail(K.quad(b-a, .012, ((a+b)/2,FW-.001,.166), mat=B))
    m.detail([K.quad(.007, FZ-.172, (x,FW-.001,(FZ+.172)/2), mat=B) for x in (-10.88,-10.01,-7.69,-6.47,-5.53,-4.62,-PX-.11,PX+.11,4.62,5.53)]+[K.quad(.007, h, (-8.85,FW-.001,z), mat=B) for h, z in ((Z0-.172,(Z0+.172)/2),(FZ-Z1,(FZ+Z1)/2))]+[slab((2*WX,.010,.014), (0,FW-.005,FZ), B, (Y,X,NX))])
    # portal: walnut lining with a brass arris, kick plates at trolley height, stone sill between brass strips
    c = (FW+FB)/2
    for q in (-1,1):
        m.add(wood((.10,.42,PH), (q*(PX+.05),c,PH/2), 'z', (NZ,), .006), .7); m.detail([K.box((.012,.012,PH-.02), (q*(PX+.001),y,PH/2), B) for y in (FW-.082,FB+.082)]+[K.box((.006,.30,.95), (q*(PX-.002),c,.60), B, .002), K.box((.006,.40,.012), (q*(PX-.002),c,PH-.10), B)])
    m.add(wood((2*PX+.2,.42,.10), (0,c,PH+.05), 'x', (Z,), .006), .6); m.add(K.floor_quad(-PX-.1,A.CE,PX+.1,FB+.10,.004,'stone_dark'), .8); m.detail([K.box((2*PX+.2,.020,.007), (0,y,.0035), B) for y in (A.CE+.012,FB+.10)])
    for x in (-2.4,0,2.4): downlight(m, x, c, PH, 36 if x else 0, 92, LOW)
    # name: cast letters on pins, lit from a trough below
    m.detail(K.xform(letters('MERIDIAN LOUNGE', .30, depth=.024), (0,FW-.038,3.03))); m.detail([slab((5.2,.055,.030), (0,FW-.050,FZ+.020), B), slab((5.1,.020,.004), (0,FW-.045,FZ+.036), 'em_warm', (NZ,))])
    for x in (-1.75,0,1.75): m.light('accent', (x,FW-.045,FZ+.045), (1.7,.016), 8, LOW, aim(0,.34,1))
    lantern(m, 3.98); vitrine(m, V0, V1, Z0, Z1)
    # fins with the lounge glowing between them
    n = 30; m.add(slab((SX1-SX0,.30,.14), ((SX0+SX1)/2,c,.07), 'ceramic_dark', (NZ,), .006), .5); m.add(wood((SX1-SX0,.27,.05), ((SX0+SX1)/2,c,PH-.025), 'x', (Z,)), .4)
    m.add([wood((.044,.235,PH-.18), (SX0+.085+(SX1-SX0-.17)*i/(n-1),c,.14+(PH-.18)/2), 'z', (Z,NZ)) for i in range(n)], .32)
    # piers round the columns, with brass guards on the edges people brush past
    for x in (-6,6):
        m.add(wood((.92,1.00,HL-.16), (x,5.66,.16+(HL-.16)/2), 'z', (Z,NZ), .008), .6); m.add(slab((.96,1.04,.16), (x,5.66,.08), 'ceramic_dark', (NZ,), .006), .4)
        m.detail([K.box((.022,.022,1.05), (x+sx*.452,5.66+sy*.492,.72), B, .002) for sx in (-1,1) for sy in (-1,1)])
    # inside
    for a, b in ((-WX,-6.46),(-5.54,-PX-.10),(PX+.10,5.54)): wall(m, b-a, ((a+b)/2,FB,0), 180, .7)
    m.add(K.quad(SX1-6.46+.2, HL-PH, ((6.46+SX1+.1)/2,FB,(HL+PH)/2), (0,0,180), 'fabric_green'), .5); m.add(K.quad(2*PX+.2, HL-PH-.10, (0,FB,(HL+PH+.10)/2), (0,0,180), 'fabric_green'), .6)
def lantern(m, x, y0=4.60, y1=5.08, z0=2.74, z1=3.20, t=.15):
    """Hanging sign for people who come along the walkway: linen behind glass, a word on both sides."""
    c, h, w = (y0+y1)/2, z1-z0, y1-y0; D = [K.box((t+.020,w+.020,.022), (x,c,z), B, .003) for z in (z0,z1)]+[K.box((.018,.018,h), (x+sx*(t/2),c+sy*(w/2),(z0+z1)/2), B) for sx in (-1,1) for sy in (-1,1)]
    D += [K.tube([(x,FW,z1+.20),(x,c-.10,z1+.20)], .011, B, 8), K.lathe([(.040,0),(.040,.008),(.014,.014)], B, 12, (x,FW,z1+.20), (90,0,0))]+[K.box((.008,.008,.20), (x,c+q,z1+.10), B) for q in (-.12,.12)]
    for s in (-1,1):
        D.append(K.quad(w-.016, h-.02, (x+s*(t/2-.004),c,(z0+z1)/2), (0,0,90*s), 'decal_emit', art('shade'))); D.append(K.xform(letters('LOUNGE', .066, 'void_black', res=1), (x+s*(t/2-.002),c,(z0+z1)/2-.033), (0,0,90*s)))
        D.append(K.quad(.016, h-.02, (x,c+s*(w/2-.002),(z0+z1)/2), (0,0,0 if s < 0 else 180), B))
    m.detail(D); m.light('accent', (x,c,z0-.02), (.10,.40), 9, LOW)
def vitrine(m, V0, V1, Z0, Z1):
    """A model of the aircraft, mounted the wrong way round: it is leaving."""
    c, w, h, d = (V0+V1)/2, V1-V0, Z1-Z0, .24
    m.add([K.quad(w,h,(c,FW+d,(Z0+Z1)/2),mat='velvet_blue'), K.floor_quad(V0,FW,V1,FW+d,Z0,W), K.floor_quad(V0,FW,V1,FW+d,Z1,W,down=True), K.quad(d,h,(V0,FW+d/2,(Z0+Z1)/2),(0,0,90),W), K.quad(d,h,(V1,FW+d/2,(Z0+Z1)/2),(0,0,-90),W)], .8)
    m.detail([slab((w+.05,.022,.022), (c,FW-.008,z), B, (Y,)) for z in (Z0,Z1)]+[slab((.022,.022,h), (x,FW-.008,(Z0+Z1)/2), B, (Y,)) for x in (V0,V1)])
    m.detail(airliner((c,FW+.125,Z0+.36), .92, 0)); m.detail([K.lathe([(.055,0),(.055,.008),(.012,.016),(.006,.03),(.006,.32)], B, 10, (c,FW+.125,Z0)), slab((w-.1,.018,.012), (c,FW+.03,Z1-.012), 'em_warm', (Z,)), slab((.22,.004,.055), (c+.62,FW+.022,Z0+.028), B, (Y,))])
    m.light('accent', (c,FW+.045,Z1-.024), (w-.2,.02), 16, WARM, aim(0,.5,-1))
def airliner(loc, L, rot):
    r = L*.055; P = [K.lathe([(0,0),(r*.45,L*.02),(r*.8,L*.06),(r,L*.13),(r,L*.70),(r*.72,L*.84),(r*.30,L*.96),(0,L)], 'plastic_white', 12, sharp=60)]; K.xform(P[0], rot=(90,0,0))
    def fin(pts, t, mat='alu'): V = [(x,y,z+t) for x, y, z in pts]+[(x,y,z-t) for x, y, z in pts]; n = len(pts); return K.from_data(V, [list(range(n)),list(range(n,2*n))[::-1]]+[[i,i+n,(i+1)%n+n,(i+1)%n][::-1] for i in range(n)], mat, sharp=30)
    for s in (-1,1):
        w = [(s*r*.8,-L*.33,-r*.45),(s*L*.47,-L*.60,-r*.1),(s*L*.47,-L*.635,-r*.1),(s*r*.8,-L*.52,-r*.45)]; P.append(fin(w if s < 0 else w[::-1], L*.004)); t = [(s*r*.3,-L*.86,r*.3),(s*L*.17,-L*.955,r*.45),(s*L*.17,-L*.985,r*.45),(s*r*.3,-L*.95,r*.3)]; P.append(fin(t if s < 0 else t[::-1], L*.003))
        for q in (.17,.30): P.append(K.xform(K.lathe([(r*.30,0),(r*.36,L*.02),(r*.30,L*.075),(r*.1,L*.09)], 'alu', 8), (s*L*q,-L*(.33+q*.52),-r*.95), (90,0,0)))
    v = [(0,-L*.80,r*.6),(0,-L*.945,r*3.4),(0,-L*.99,r*3.4),(0,-L*.95,r*.5)]; P.append(K.from_data([(x+q*L*.004,y,z) for q in (-1,1) for x, y, z in v], [[0,1,2,3],[7,6,5,4],[0,4,5,1],[1,5,6,2],[2,6,7,3]], 'paint_red', sharp=30)); o = K.join(P); K.xform(o, (0,L*.5,0)); return K.xform(o, loc, (0,0,rot+90))

# ------------------------------------------------------------------------------------------------------------ furniture
def drink(kind='rocks', level=.5, liquid='glass_amber', seed=0):
    """A glass somebody has only just put down: the ice has kept its edges."""
    R = random.Random(seed); P = []
    if kind == 'coupe': P.append(K.lathe([(.036,0),(.034,.003),(.005,.010),(.004,.085),(.020,.092),(.044,.112),(.049,.138)], 'glass_clear', 12, sharp=50)); P.append(K.xform(K.floor_quad(-.0315,-.0315,.0315,.0315,0,liquid), (0,0,.126), (0,0,45))); return P
    r0, r1, h = (.036,.041,.090) if kind == 'rocks' else (.030,.034,.142); z = .012+(h-.014)*level; q = lambda t: r0+(r1-r0)*t/h
    P += [K.lathe([(r0-.002,0),(r0,.004),(q(z),z),(0,z+.0005)], liquid, 12, sharp=60), K.lathe([(q(z),z),(r1,h),(r1-.0018,h),(q(z)-.0018,z+.001)], 'glass_clear', 12, sharp=60)]
    for i in range(3 if kind == 'rocks' else 2): a = TAU*i/3+R.uniform(0,1); e = .021; P.append(K.box((e,e,e), (r0*.42*math.cos(a),r0*.42*math.sin(a),z+.002+.007*i%.011), 'glass_clear', rot=(R.uniform(-24,24),R.uniform(-24,24),R.uniform(0,90))))
    return P
def drinks(m, items):
    for i, (x, y, z, kind, level, liquid) in enumerate(items): m.detail(turn([K.xform(K.floor_quad(-.047,-.047,.047,.047,.0016,'paper'), rot=(0,0,17*i)), *[K.xform(o, (0,0,.0016)) for o in drink(kind, level, liquid, i)]], (x,y,z), 40*i))
def low_table(loc, rot):
    P = [K.box((1.20,.62,.030), (0,0,.385), 'stone_dark', .005), slab((1.13,.55,.012), (0,0,.362), B, (Z,))]+[slab((.024,.024,.356), (sx*.53,sy*.245,.178), B, (Z,NZ)) for sx in (-1,1) for sy in (-1,1)]
    P += [K.box((.024,.47,.018), (sx*.53,0,.10), B) for sx in (-1,1)]+[K.box((1.04,.018,.018), (0,0,.10), B)]; return turn(P, loc, rot)
def dining_chair(loc, rot):
    P = [K.shade(slab((.45,.44,.075), (0,0,.445), 'leather_red', (NZ,), .026, 2), 60), wood((.43,.42,.05), (0,0,.392), 'x', (NZ,), .006)]
    P += [K.tube([(s*.185,-.18,.37),(s*.190,-.20,.0)], .017, W, 6) for s in (-1,1)]
    P += [K.sweep([(.016,.013),(-.016,.013),(-.016,-.013),(.016,-.013)], [(s*.185,.235,0),(s*.186,.200,.22),(s*.187,.190,.44),(s*.186,.215,.70),(s*.180,.265,.93)], W, caps=True) for s in (-1,1)]
    P += [K.xform(wood((.36,.020,.085), (0,0,0), 'x', (), .008), (0,.258,.885), (-14,0,0)), K.xform(wood((.36,.016,.045), (0,0,0), 'x'), (0,.222,.735), (-10,0,0)), K.xform(wood((.34,.016,.045), (0,0,0), 'x'), (0,.200,.60), (-6,0,0))]; return turn(P, loc, rot)
def table_for_five(m, x, y):
    """Round table, linen, five covers, one chair."""
    r, h, n = .74, .745, 50; V = []; F = []; rings = [(0,h),(r-.012,h),(r+.004,h-.012),(r+.022,h-.13),(r+.040,h-.29)]
    for j, (q, z) in enumerate(rings):
        for i in range(n): a = TAU*i/n; k = max(0,j-2)/2; wv = k*(.030*math.sin(10*a)+.012*math.sin(23*a+1)); V.append(((q+wv)*math.cos(a),(q+wv)*math.sin(a),z-(k*.016*math.sin(10*a+1.3) if j == 4 else 0)))
    for j in range(len(rings)-1): F += [[(j+1)*n+i, (j+1)*n+(i+1)%n, j*n+(i+1)%n, j*n+i] for i in range(n)]
    c = K.from_data(V, F, 'paper', [[(V[i][0],V[i][1]+V[i][2]) for i in f] for f in F], 'linen', sharp=70); K.weld(c); K.shade(c, 70); m.add(K.xform(c, (x,y,0)), 1.4)
    m.detail(K.lathe([(.26,0),(.26,.012),(.05,.05),(.036,.12),(.036,.70)], W, 14, (x,y,0), sharp=50)); m.block(x-.34,y-.34,x+.34,y+.34); one = []
    one += [K.lathe([(.085,0),(.128,.012),(.133,.015),(.084,.0055),(0,.0050)], 'ceramic_white', 16, sharp=60), K.lathe([(.052,.0055),(.0885,.0140),(.050,.0075),(0,.0072)], 'ceramic_white', 14, sharp=60)]
    one += [slab(s, p, 'chrome', (NZ,)) for s, p in (((.016,.190,.0018),(.158,-.004,.002)),((.020,.075,.0024),(.158,-.075,.0024)),((.013,.195,.0018),(-.156,-.002,.002)),((.026,.052,.0024),(-.156,.078,.0024)),((.012,.185,.0018),(-.184,-.006,.002)),((.022,.045,.0024),(-.184,.070,.0024)))]
    one.append(K.lathe([(.034,0),(.0045,.010),(.0038,.082),(.020,.093),(.0385,.145),(.0322,.188)], 'glass_clear', 10, (.150,.190,0), sharp=50))
    one.append(K.xform(K.from_data([(-.046,-.018,0),(.046,-.018,0),(0,.040,0),(0,-.004,.118),(0,-.030,.0)], [[4,1,3],[0,4,3],[1,2,3],[2,0,3]], 'paper', sharp=20), (0,.004,.0085))); one = K.join(one)
    for i in range(5): a = math.radians(-90+72*i); m.detail(K.copy(one, (x+.495*math.cos(a),y+.495*math.sin(a),h), (0,0,72*i)))
    K.delete(one); a = math.radians(198); m.detail(dining_chair((x+.98*math.cos(a),y+.98*math.sin(a),0), 198+90-14))
    # a folded card, for whoever comes
    cx, cy = x-.30, y-.17; q = -52; m.detail([K.xform(K.quad(.150,.108,(0,0,0),mat='paper'), (cx+.018*s*math.sin(math.radians(q)),cy-.018*s*math.cos(math.radians(q)),h+.053), (-18*s,0,q+(0 if s > 0 else 180))) for s in (1,-1)]); d = .0215
    m.anchor('notice', (cx+d*math.sin(math.radians(q)),cy-d*math.cos(math.radians(q)),h+.0535), q, w=.140, h=.098, notice=dict(look='plain', title='Reserved', body=['Four guests have been delayed.','Please begin.']))
def wing_chair(seed=0, mat='fabric_green'):
    """Porter's chair for one: the back closes round the sitter, so from behind it is only a shape."""
    P = []; t = .085; prof = [(.30,.345,.66,.0),(.605,.355,.69,.0),(.640,.352,.60,.0),(.72,.345,.45,.02),(.92,.340,.36,.05),(1.10,.330,.31,.085),(1.215,.300,.255,.115),(1.262,.235,.19,.13)]
    def ring(z, w, d, back):
        yb = .40+back; c = .10; o = [(-w,yb-d),(-w,yb-c),(-w+c*.3,yb-c*.3),(-w+c,yb),(w-c,yb),(w-c*.3,yb-c*.3),(w,yb-c),(w,yb-d)]; i = [(w-t,yb-d+.02),(w-t,yb-c-t*.4),(w-c*1.25,yb-t),(-w+c*1.25,yb-t),(-w+t,yb-c-t*.4),(-w+t,yb-d+.02)]; return [(x,y,z) for x, y in o+i]
    P.append(loft([ring(*p) for p in prof], mat, 55, cap0=False)); K.bend_noise(P[0], .006, 4, seed)
    P += [K.shade(slab((.535,.60,.165), (0,-.005,.405), mat, (NZ,), .045, 2), 60), K.shade(K.box((.50,.13,.56), (0,.300,.80), mat, .045, 2, (-9,0,0)), 60), slab((.68,.64,.12), (0,.055,.265), mat, (NZ,)), slab((.52,.018,.022), (0,-.268,.215), B, (Y,))]
    P += [loft([[(sx*.29+a*q,y+b*q,z) for a, b in ((-1,-1),(1,-1),(1,1),(-1,1))] for z, q in ((0,.017),(.21,.026))], W, 40, False, False) for sx in (-1,1) for y in (-.215,.345)]; return P
def telephone(loc, rot):
    """Wall set, receiver off the hook and lying on the shelf below."""
    P = [slab((.21,.10,.30), (0,-.05,0), 'plastic_black', (Y,), .014), K.quad(.085,.107,(.030,-.1015,-.045),mat='decal',uv=art('keypad')), K.box((.030,.028,.055), (-.068,-.112,.095), 'chrome'), K.box((.030,.028,.055), (.010,-.112,.095), 'chrome'), K.quad(.052,.016, (.045,-.1015,.075), mat='chrome')]
    r = [K.shade(K.box((.050,.052,.060), (q*.085,0,0), 'plastic_black', .016, 2), 60) for q in (-1,1)]+[K.sweep([(.013,.018),(-.013,.018),(-.013,-.018),(.013,-.018)], [(-.085,0,.022),(-.05,0,.040),(.05,0,.040),(.085,0,.022)], 'plastic_black', caps=False)]
    P += [K.xform(o, (.09,-.20,-.375), (0,0,24)) for o in r]; P.append(K.tube([(-.07,-.05,-.15),(-.10,-.09,-.24),(-.08,-.16,-.34),(-.02,-.20,-.398),(.02,-.235,-.375)], .0055, 'rubber_black', 5)); return turn(P, loc, rot)

# ------------------------------------------------------------------------------------------------------- the two halves
def lounge(m):
    m.add(K.floor_quad(AX,FB+.10,WX,12,0,'carpet_lounge'), 1.0); m.add(K.floor_quad(-WX,FB-.02,AX,12,0,'terrazzo_dark'), .9); m.add([K.floor_quad(a,FB-.02,b,FB+.10,0,'carpet_lounge') for a, b in ((AX,-PX-.1),(PX+.1,WX))], .6)
    m.detail(K.box((.030,12-.32-FB,.006), (AX,(12-.32+FB)/2,.002), B))
    at = coffers(m, 1, FB, 11.62, 11, 4); m.add(K.floor_quad(-WX,11.62,WX,12,HL,'plaster_dark',down=True), .3)
    for k, (i, j) in enumerate(((1,1),(4,2),(6,1),(9,2),(2,2),(8,1))): x, y = at(i, j); m.put(('sprinkler','smoke_detector','speaker_ceiling')[k%3], (x+(.35 if k < 3 else -.3),y,HL))
    for i, j in ((3,1),(7,2)): m.put('vent_diffuser', (*at(i, j),HL))
    m.put('camera_dome', (*at(5,0),HL))
    # window side: rail and pelmet, curtains, a low cabinet for the convectors
    A.window_wall(m, 1, -WX, WX, rail=False); m.add(wood((2*WX,.30,.30), (0,11.50,HL-.15), 'x', (Z,X,NX)), .35); m.detail(slab((2*WX,.012,.014), (0,11.346,HL-.285), B, (Y,X,NX)))
    m.add(wood((2*WX,.30,.40), (0,11.78,.20), 'x', (NZ,X,NX), .004), .5); m.detail(K.floor_quad(-WX,11.67,WX,11.87,.4015,'perforated')); m.detail([K.quad(.006,.36,(x,11.629,.20),mat='void_black') for x in [-10.4+1.6*i for i in range(14)]])
    for i, (a, b) in enumerate(((-11.62,-10.95),(-7.25,-6.45),(-3.10,-2.25),(2.25,3.10),(6.30,7.05),(10.85,11.62))): m.detail(drape(a, b, 11.50, HL-.02, i))
    # end walls: linen behind the piano, where the light of the crystal lands
    wall(m, 12-FB, (WX,(12+FB)/2,0), -90, .95, n=6, upper='fabric_tan'); wall(m, 12-FB, (-WX,(12+FB)/2,0), 90, .6, n=5, dado=2.45, field=False); prints(m); pantry(m, 6.16)
    bar(m, -9.95, 8.75)
    # sofa between two lamps, in the axis of the portal
    m.put('sofa_two', (0,10.72,0), 0)
    for q in (-1,1): m.put('side_table', (q*1.14,10.86,0), 30*q); lamp(m, 'lamp_table', q*1.14, 10.86, .5212, 90)
    drum(m, 0, 9.42)
    m.detail(low_table((0,9.42,0), 0)); m.put('armchair_club', (-1.62,9.10,0), 128); m.put('armchair_club', (1.58,9.02,0), 236); m.put('coat_on_seat', (1.58,9.02,0), 236); m.put('boardingpass', (.47,9.27,.402), 71); m.put('newspaper', (-.24,9.46,.402), 12)
    # two chairs and a floor lamp
    m.put('armchair_club', (-6.05,10.05,0), 78); m.put('armchair_club', (-4.00,10.22,0), -66); m.put('side_table', (-5.02,10.42,0), 10); lamp(m, 'lamp_floor', -5.10, 11.06, 0, 200); m.put('briefcase', (-3.42,9.92,0), 28)
    # the listener
    m.put('armchair_club', (5.05,8.35,0), 112); m.put('side_table', (4.98,9.22,0), 0); lamp(m, 'lamp_floor', 4.32, 8.95, 0, 90, .85, col=LOW)
    table_for_five(m, 8.05, 6.98); lamp(m, 'lamp_table', 8.05, 6.98, .745, 40, 1.0, .82)
    drinks(m, [(.30,9.36,.401,'rocks',.55,'glass_amber'),(.21,9.56,.401,'tall',.5,'glass_clear'),(-5.12,10.36,.5215,'rocks',.5,'glass_amber'),(-4.90,10.52,.5215,'rocks',.42,'glass_amber'),(4.92,9.14,.5215,'coupe',0,'glass_amber')])
    m.put('planter_palm', (-4.75,6.35,0), 40, 0, .92); desk(m, 2.86, 6.32); piano(m); m.anchor('exit', (0,FB+.03,3.02), 180, w=.5, h=.22)
    for x, y in ((-5.7,11.0),(1.75,10.9),(4.6,9.35)): m.detail(K.lathe([(.048,0),(.046,.004),(.030,.005),(0,.004)], B, 8, (x,y,0), sharp=60))      # floor outlets
def drum(m, x, y, z=2.30, r=.46, h=.36, n=30):
    """Linen drum on three wires over the low table: what one sees first, from the far side of the walkway."""
    u0, v0, u1, v1 = art('shade'); V = []; F = []; U = []; vm = (v0+v1)/2
    for i in range(n+1): a = TAU*i/n; V += [(r*math.cos(a),r*math.sin(a),0),(r*math.cos(a),r*math.sin(a),h)]
    for i in range(n): a, b = (u0,u1) if i%2 == 0 else (u1,u0); F.append([2*i,2*i+2,2*i+3,2*i+1]); U.append([(a,v0),(b,v0),(b,v1),(a,v1)])
    D = [K.weld(K.from_data(V, F, 'decal_emit', U, 'drum', sharp=80))]; c = (u0+u1)/2; R = [(r-.022)*q for q in (.0,.55,1.0)]; V = [(0,0,.030)]+[(q*math.cos(TAU*i/n),q*math.sin(TAU*i/n),.030) for q in R[1:] for i in range(n)]      # frosted glass below, brightest in the middle
    F = [[0,1+(i+1)%n,1+i] for i in range(n)]+[[1+i,1+(i+1)%n,1+n+(i+1)%n,1+n+i] for i in range(n)]; w = lambda q: (c, vm+(v1-vm)*.92*math.hypot(V[q][0],V[q][1])/r); D.append(K.from_data(V, F, 'decal_emit', [[w(q) for q in f] for f in F], 'glass', sharp=80))
    D += [K.lathe([(r-.024,z0-.004),(r+.004,z0-.004),(r+.004,z0+.010),(r-.002,z0+.012)], B, n, sharp=50) for z0 in (0,h-.008)]+[K.lathe([(r-.024,.026),(r-.024,-.004)], B, n)]
    top = HL-z; D += [K.tube([(r*.92*math.cos(a),r*.92*math.sin(a),h),(.03*math.cos(a),.03*math.sin(a),top-.10)], .0022, B, 4, caps=False) for a in (.5,.5+TAU/3,.5+2*TAU/3)]+[K.cyl(.007,.12,(0,0,top-.12),B,6), K.lathe([(.066,top),(.062,top-.016),(.016,top-.026)][::-1], B, 14)]
    m.detail([K.xform(o, (x,y,z)) for o in D]); m.light('accent', (x,y,z-.02), (.62,.62), 26, WARM, spread=112); m.light('accent', (x,y,z+h+.03), (.6,.6), 6, WARM, (180,0,0), 120)
    for i in range(6): a = TAU*(i+.5)/6; m.light('accent', (x+(r+.02)*math.cos(a),y+(r+.02)*math.sin(a),z+h/2), (r,h), 1.7, WARM, aim(math.cos(a),math.sin(a),0))
def bar(m, x, y):
    """Counter and back bar are library props; the canopy, its lights and the glasses are ours."""
    m.put('bar_back', (-WX+.236,y,0), 90); m.put('bar_counter', (x,y,0), 90)
    m.add(wood((.86,5.2,.13), (x-.02,y,2.50), 'y', (), .006), .7); m.detail([slab((.88,5.22,.014), (x-.02,y,2.445), B, (Z,))]+[K.cyl(.009,HL-2.56,(x+sx*.34,y+sy*2.3,2.56),B,6,caps=False) for sx in (-1,1) for sy in (-1,0,1)])
    for i, d in enumerate((-1.9,-.6,.7,2.0)): downlight(m, x+.12, y+d, 2.437, 0 if i == 2 else 15, 76)
    m.detail([K.box((.010,1.62,.012), (x-.20-.10*k,y+q,2.424), B) for k in (-.5,.5,1.5) for q in (-1.32,1.32)])
    g = K.lathe([(.034,-.004),(.0042,-.012),(.0040,-.078),(.024,-.092),(.037,-.135),(.031,-.170)], 'glass_clear', 8, sharp=60)
    m.detail([K.copy(g, (x-.20-.10*(k%2),y+(-1.32 if k < 22 else 1.32)-.75+.15*(k%22//2),2.424)) for k in range(44) if k not in (13,30,31,38)]); K.delete(g)
    m.light('accent', (-WX+.52,y,1.62), (3.6,1.1), 42, (1,.82,.62), aim(1,0,-.30), 130)
    m.detail(slab((.018,4.3,.004), (x+.33,y,2.433), 'em_warm', (Z,))); m.light('accent', (x+.32,y,2.42), (.03,4.0), 60, WARM, aim(-1,0,-.46), 84)
    for d, r in ((-2.05,-90),(-1.32,-84),(-.58,-96),(.22,-90),(1.05,-60),(2.02,-93)): m.put('bar_stool', (x+.62+(.28 if r == -60 else 0),y+d,0), r)
    z = 1.1015; drinks(m, [(x+.20,y-1.98,z,'rocks',.45,'glass_amber'),(x+.16,y-.52,z,'tall',.70,'glass_clear'),(x+.22,y+.30,z,'rocks',.30,'glass_amber'),(x+.14,y+2.08,z,'coupe',0,'glass_rose')])
def pantry(m, y):
    """Door behind the bar. There is a light on in there."""
    x = -WX; m.add(turn([wood((.80,.030,2.05), (0,-.015,1.03), 'z', (Y,NZ))]+[wood((.075,.045,2.12), (q*.4375,-.0225,1.06), 'z', (Y,NZ)) for q in (-1,1)]+[wood((.95,.045,.075), (0,-.0225,2.0925), 'x', (Y,))], (x,y,0), 90), .7)
    m.detail(turn([K.xform(K.lathe([(.150,0),(.176,0),(.180,.010),(.160,.018),(.150,.006)], B, 18, sharp=50), (0,-.030,1.56), (90,0,0)), K.xform(K.cyl(.152,.001,(0,0,0),'em_troffer',18), (0,-.031,1.56), (90,0,0)), K.quad(.74,.24,(0,-.0315,.155),mat=B), K.quad(.075,.30,(.330,-.0315,1.14),mat=B), K.quad(.78,.007,(0,-.0318,.0035),mat='em_troffer')], (x,y,0), 90))
    m.light('own', (x+.06,y,1.56), (.24,.24), 5, A.COOL, aim(1,0,-.2)); m.light('own', (x+.04,y,.012), (.74,.01), 1.2, A.COOL, aim(1,0,0))
def prints(m):
    """Four framed prints of one photograph. Each time somebody has gone closer."""
    for i, p in enumerate(((.167,.245,.833,.915),(.29,.42,.71,.842),(.38,.52,.62,.761),(.44,.58,.56,.7005))):
        w, h, t = .60, .76, .035; P = [K.quad(w-.05,h-.05,(0,-.012,0),mat='paper'), K.quad(.36,.4826,(0,-.0125,.02),mat='decal',uv=art('mag',*p))]+[slab(s, q, W, (Y,)) for s, q in (((w,t,.026),(0,-t/2,h/2-.013)),((w,t,.026),(0,-t/2,-h/2+.013)),((.026,t,h-.052),(-w/2+.013,-t/2,0)),((.026,t,h-.052),(w/2-.013,-t/2,0)))]
        P += [K.tube([(0,0,h/2+.045),(0,-.13,h/2+.085)], .006, B, 6), K.xform(K.cyl(.013,.30,(0,0,-.15),B,8), (0,-.135,h/2+.085), (0,90,0)), slab((.27,.010,.003), (0,-.135,h/2+.0715), 'em_warm', (Z,))]
        y = 10.62-1.16*i; m.detail(turn([K.xform(o, rot=(0,(0,0,1.4,0)[i],0)) for o in P], (WX,y,1.78), -90)); m.light('accent', (WX-.135,y,1.78+h/2+.066), (.02,.26), (.5,.6,.9,1.3)[i], WARM, aim(.42,0,-1), 100)
def desk(m, x, y):
    """Where a host would stand. The book is open at tonight's page."""
    m.add([wood((.54,.022,1.00), (x,y-.189,.50), 'z', (Z,NZ)), wood((.60,.46,.035), (x,y,1.0175), 'x', (), .008), wood((.496,.36,.020), (x,y+.002,.62), 'x'), wood((.496,.36,.020), (x,y+.002,.11), 'x', (NZ,))]+[wood((.022,.378,1.00), (x+q*.259,y+.011,.50), 'z', (Z,NZ)) for q in (-1,1)], .9)
    m.detail([K.box((.23,.31,.012), (x-.10+.006*i,y+.03-.004*i,.637+.013*i), 'leather_red', .003, rot=(0,0,(3,-2,5,1)[i])) for i in range(4)]+[K.box((.16,.11,.075), (x+.13,y+.02,.158), 'paint_cream', .004), K.box((.004,.13,.05), (x-.247,y+.10,.86), 'chrome')]); m.put('mug', (x+.14,y+.06,.631), 70); m.put('bottle_water', (x-.16,y+.02,.121), 0); m.detail([slab((.56,.030,.10), (x,y-.196,.05), B, (Z,NZ)), K.quad(.46,.72,(x,y-.2015,.56),mat='fabric_green')]+[K.quad(a,b,(x+c,y-.2025,.56+d),mat=B) for a, b, c, d in ((.47,.006,0,.362),(.47,.006,0,-.362),(.006,.73,-.232,0),(.006,.73,.232,0))])
    m.put('book_open', (x+.03,y+.03,1.035), 180); m.detail([K.lathe([(.055,0),(.055,.010),(.008,.018),(.007,.26)], B, 10, (x-.22,y+.12,1.035), sharp=50), K.tube([(x-.22,y+.12,1.295),(x-.19,y+.10,1.36),(x-.10,y+.06,1.36)], .006, B, 6), K.xform(K.lathe([(.022,0),(.040,-.045),(.038,-.045),(.020,-.004)], B, 10, sharp=60), (x-.09,y+.055,1.372)), K.lathe([(.024,-.036),(0,-.036)][::-1], 'em_warm', 8, (x-.09,y+.055,1.372))])
    m.light('accent', (x-.09,y+.055,1.325), (.03,.03), 3.2, WARM); m.anchor('notice', (x,y-.206,.70), 0, w=.36, h=.27, notice=dict(look='slate', title='Please wait to be seated', body=['You have been very patient.']))
def piano(m):
    """Baby grand in the corner by the window: open side to the room, keys to the left of it, lid against the night."""
    x, y, r = 8.95, 9.62, -122; a = math.radians(r); at = lambda u, v: (x+u*math.cos(a)-v*math.sin(a), y+u*math.sin(a)+v*math.cos(a))
    m.put('piano_grand', (x,y,0), r); m.put('piano_bench', (*at(.06,-1.08),0), r+7); m.anchor('piano', (x,y,0), r); m.anchor('piano_keys', (x,y,0), r)
    cx, cy = at(.10,.12); cz = 1.29; m.anchor('crystal', (cx,cy,cz), 0, id=2, orbit=.11); u, v = math.cos(a), math.sin(a)
    for d, w in (((0,0,-1),6),((0,0,1),5),((u,v,0),7),((-u,-v,0),8),((-v,u,0),7),((v,-u,0),6)): m.light('special', (cx+d[0]*.05,cy+d[1]*.05,cz+d[2]*.05), (.09,.09), w*14, (1,1,1), aim(*d))
    kx, ky = at(-.05,-.98); downlight(m, kx, ky, HL, 3.4, 30, WARM)
    p, q = at(1.62,1.30), at(.35,2.05); m.put('stanchion_velvet', (*p,0)); m.put('stanchion_velvet', (*q,0)); m.put('rope_velvet', ((p[0]+q[0])/2,(p[1]+q[1])/2,0), math.degrees(math.atan2(q[1]-p[1], q[0]-p[0])))
def annex(m):
    A.floor_side(m, -1, -WX, WX, mat='carpet_lounge'); A.bulkhead(m, -1); A.window_wall(m, -1, -WX, WX); at = coffers(m, -1, FW, 12, 11, 3, 'plaster_warm', .45); A.columns(m, sides=(-1,))
    for k, (i, j) in enumerate(((2,1),(8,1),(5,1),(4,2))): m.put(('sprinkler','smoke_detector','speaker_ceiling','sprinkler')[k], (*at(i, j),HL))
    wall(m, 12-FW, (WX,-(12+FW)/2,0), -90, .7, n=6); wall(m, 12-FW, (-WX,-(12+FW)/2,0), 90, .8, n=6)
    # five chairs that look at the rain; one has turned round
    P = K.join(wing_chair())
    for cx, cy, r in ((-3.75,-9.85,3),(-1.95,-9.80,-2),(-.05,-9.85,1),(1.85,-9.82,178),(3.70,-9.86,-3)): m.detail(K.copy(P, (cx,cy,0), (0,0,r)))
    K.delete(P); m.put('shoes_pair', (-.03,-10.52,0), 4); m.put('side_table', (-2.85,-9.75,0), 0); m.put('side_table', (2.78,-9.80,0), 40); lamp(m, 'lamp_table', -2.85, -9.75, .5212, 0, .9, col=LOW); m.put('magazine', (2.76,-9.78,.5215), 24); m.put('glasses', (2.92,-9.66,.5215), 140)
    for x in (-4.35,-3.15,3.15,4.35): m.put('planter_snake', (x,-5.62,0), 0)
    magazines(m); cloakroom(m); booth(m, -8.35, -11.0)
def magazines(m):
    """Every cover is the same photograph."""
    x, y0, y1, n = -WX, -6.0, -10.3, 15; c, L = (y0+y1)/2, y0-y1; R = random.Random(2); pitch = (L-.16)/n; D = []; S = [slab((L,.05,2.02), (0,0,1.25), 'laminate_dark', (Y,NZ)), wood((L+.06,.17,.10), (0,-.075,2.31), 'x', (Y,))]
    for j in range(6):
        z = .36+j*.315; S.append(wood((L-.05,.085,.014), (0,-.055,z), 'x', (Y,X,NX))); D.append(slab((L-.05,.006,.006), (0,-.096,z+.062), B, (X,NX)))
        for i in range(n):
            if (j,i) != (2,9): S.append(K.xform(K.quad(.205,.272,(0,0,.136),mat='decal',uv=art('mag')), (-L/2+.08+pitch*(i+.5)+R.uniform(-.006,.006),-.080,z+.008), (-9,0,R.uniform(-1.2,1.2))))      # somebody has taken one
    D += [slab((L-.1,.022,.008), (0,-.13,2.256), 'em_warm', (Z,)), K.xform(letters('READING', .062), (0,-.1612,2.279))]; m.add(turn(S, (x+.03,c,0), 90), .5); m.detail(turn(D, (x+.03,c,0), 90)); m.light('accent', (x+.50,c,2.30), (.03,L-.2), 95, WARM, aim(-.50,0,-1), 130)
def cloakroom(m):
    """Counter, a rail of empty hangers, one ticket, and the thing it belongs to."""
    cx, y0, y1 = 10.15, -6.3, -9.5; c, L = (y0+y1)/2, y0-y1; m.add([wood((.50,L,1.04), (cx,c,.52), 'y', (NZ,Z), .006), slab((.64,L+.10,.045), (cx,c,1.0625), 'stone_dark', (), .006), wood((.42,L,.045), (WX-.21,c,.80), 'y', (X,), .004)]+[wood((.014,L/4-.14,.74), (cx-.257,y0-L*(i+.5)/4,.56), 'z', (X,)) for i in range(4)], .7); m.block(cx+.2,y0,WX,y1)
    m.detail(slab((.02,L,.11), (cx-.262,c,.055), B, (X,NZ))); m.detail([K.tube([(WX-.42,y0-.05,1.92),(WX-.42,y1+.05,1.92)], .016, 'chrome', 8, caps=False)]+[K.tube([(WX,y,1.98),(WX-.42,y,1.98),(WX-.42,y,1.93)], .009, 'chrome', 5, caps=False) for y in (y0-.4,c,y1+.4)])
    h = K.join([K.tube([(0,0,.0),(.0,.02,.028),(0,-.004,.046),(0,-.018,.028)], .0022, 'chrome', 3, caps=False), K.sweep([(.006,.010),(-.006,.010),(-.006,-.010),(.006,-.010)], [(-.215,0,-.105),(0,0,-.006),(.215,0,-.105)], W), K.quad(.040,.040, (0,.012,-.052), mat=B)]); R = random.Random(9); s = y0-.24
    for i in range(17): s -= .125+.05*R.random()+(.62 if i == 11 else 0); m.detail(K.copy(h, (WX-.42,s,1.905), (0,0,R.uniform(-14,14))))
    K.delete(h); m.put('suitcase_vintage', (WX-.23,c-.42,.8225), -86)
    m.detail([K.lathe([(.050,0),(.052,.006),(.050,.010)], W, 12, (cx-.10,c+.55,1.085)), K.lathe([(.040,0),(.038,.014),(.026,.030),(.006,.038),(.006,.045),(0,.046)], B, 12, (cx-.10,c+.55,1.095))]); m.anchor('bell', (cx-.10,c+.55,1.14), -90)
    m.detail(turn([slab((.058,.100,.0014), (0,0,.0007), 'paper', (NZ,)), K.floor_quad(-.026,-.040,.026,-.028,.0016,'paint_red'), K.xform(K.quad(.040,.0143,(0,0,0),mat='decal',uv=art('digits')), (0,.012,.0017), (-90,0,0))], (cx-.08,c-.12,1.085), -78))
    m.detail([K.xform(letters('CLOAKROOM', .12), (WX-.004,c,2.150), (0,0,-90)), slab((.05,L,.03), (WX-.025,c,2.36), B, (X,)), slab((.012,L-.1,.004), (WX-.040,c,2.343), 'em_warm', (Z,))]); m.light('accent', (WX-.10,c,2.33), (.03,L-.3), 26, LOW, aim(-.22,0,-1))
    m.detail([K.box((.05,.05,.012), (cx-.02,y0-.42,1.092), B, .003), K.box((.010,.010,.03), (cx+.004,y0-.42,1.105), B), slab((.008,.31,.41), (cx-.014,y0-.42,1.30), B, (NX,))])
    m.anchor('notice', (cx-.02,y0-.42,1.30), -90, w=.30, h=.40, notice=dict(look='plain', icon='bag', title='Cloakroom', body=['One item is being held for you.','Please have your ticket ready.']))
def booth(m, x, y, w=1.12, d=1.05, h=2.34):
    """Telephone cabin, walnut and brass, door folded back, light on."""
    t = .05; P = [wood((t,d,h), (-w/2+t/2,0,h/2), 'z', (NZ,), .006), wood((t,d,h), (w/2-t/2,0,h/2), 'z', (NZ,), .006), wood((w-2*t,t,h), (0,d/2-t/2,h/2), 'z', (NZ,X,NX)), wood((w+.06,d+.06,.10), (0,0,h+.05), 'x', (), .012), slab((w-2*t,d-.06,.02), (0,0,h-.06), 'plaster_warm', (X,NX,Z)), wood((w-2*t,.26,.025), (0,d/2-t-.13,1.00), 'x', (Y,), .004)]
    D = [wood((w-2*t,.04,.16), (0,-d/2+.02,h-.09), 'x'), K.floor_quad(-w/2+t,-d/2,w/2-t,d/2-t,.006,'rubber_black'), slab((w-2*t,.02,.012), (0,-d/2+.01,.006), B, (NZ,)), K.xform(letters('TELEPHONE', .070, res=1), (0,-d/2-.002,h-.125))]+[wood((.05,.05,h-.02), (q*(w/2-t-.025),-d/2+.025,h/2), 'z', (Z,NZ)) for q in (-1,1)]
    for q in (0,1):                                                            # door leaves, folded against the right-hand jamb
        L = .40; D += [K.xform(o, (w/2-t-.06-.05*q,-d/2+.05,0), (0,0,(-4,5)[q])) for o in [wood((.035,.055,2.04), (0,-.0275-e*(L-.055),1.05), 'z') for e in (0,1)]+[wood((.034,L-.11,.10), (0,-L/2,z), 'y') for z in (.08,.95,2.02)]+[wood((.028,L-.11,.80), (0,-L/2,.51), 'z')]]
    D += [*telephone((-.06,d/2-t,1.40), 0), K.quad(.17,.225,(.27,d/2-t-.004,1.50),mat='decal',uv=art('paycard')), K.lathe([(0,0),(.075,0),(.085,.012)][::-1], 'em_warm', 12, (0,.02,h-.084)), K.lathe([(.092,.004),(.092,.024),(.076,.024)], B, 12, (0,.02,h-.094)), K.box((.17,.21,.045), (-.33,d/2-t-.13,1.036), 'paint_yellow', .003)]
    m.add(turn(P, (x,y,0), 180), .8); m.detail(turn(D, (x,y,0), 180)); m.light('accent', (x,y,h-.115), (.12,.12), 26, WARM); m.anchor('phone', (x+.06,y-d/2+.25,1.35), 180)
def ends(m):
    """What the neighbours see: the building's own white walls, with a door nobody uses and an advert nobody looks at."""
    for q in (-1,1):
        for s in (-1,1):
            c, L = s*(A.CB+12)/2, 12-A.CB; F = lambda o: turn(o, (q*WO,c,0), 90*q); m.add(F([K.quad(L,3.5,(0,0,1.75),mat='plaster_white')]), .4); m.add(K.floor_quad(min(q*WX,q*12),min(s*A.CB,s*12),max(q*WX,q*12),max(s*A.CB,s*12),0,'terrazzo_dark'), .2)
            m.detail(F([K.quad(L,.11,(0,-.012,.055),mat='rubber_black'), K.floor_quad(-L/2,-.012,L/2,0,.11,'rubber_black'), slab((L,.022,.14), (0,-.011,.92), 'steel', (Y,X,NX))])); m.detail(slab((12-WO,.17,3.4), (q*(WO+12)/2,s*11.915,1.7), 'alu_dark', (Z,NZ)))
            if q*s > 0:                                                    # service door
                m.add(F([slab((1.02,.030,2.12), (-.9,-.015,1.06), 'paint_grey', (Y,NZ))]), .5); m.detail(F([K.quad(.90,2.04,(-.9,-.0315,1.03),mat='steel'), K.quad(.006,2.04,(-1.352,-.0318,1.03),mat='void_black'), K.quad(.006,2.04,(-.448,-.0318,1.03),mat='void_black'), K.quad(.90,.30,(-.9,-.0325,.17),mat='steel_dark'), slab((.74,.045,.055), (-.9,-.052,1.03), 'alu', ()), K.quad(.17,.052,(-.9,-.033,1.52),mat='decal',uv=art('door_auth'))]))
            else: m.anchor('ad_v', (q*(WO+.052),c,1.62), 90*q, w=1.2, h=1.8); m.detail(F([slab(a, b, 'alu', (Y,)) for a, b in (((1.30,.062,.05),(0,-.031,2.545)),((1.30,.062,.05),(0,-.031,.695)),((.05,.062,1.80),(-.625,-.031,1.62)),((.05,.062,1.80),(.625,-.031,1.62)))]+[K.quad(1.2,1.8,(0,-.004,1.62),mat='laminate_dark')]))

def sound(*names):
    """Blender does not survive triangles that use one vertex twice, and a few library meshes contain some. Leave those out."""
    for n in names:
        if n not in PL.names(): continue
        arrays = PL._packs[PL.names()[n][0]]; I = arrays[n+'.i'].reshape(-1,3); ok = (I[:,0] != I[:,1])&(I[:,1] != I[:,2])&(I[:,0] != I[:,2])
        if not ok.all(): arrays[n+'.i'] = I[ok].reshape(-1)

def build():
    sound('piano_grand', 'piano_bench', 'bar_back', 'bar_counter', 'bar_stool', 'armchair_club', 'sofa_two', 'side_table', 'lamp_floor', 'lamp_table')
    m = Module('lounge'); m.extra['env_pos'] = [0,1.7,-7.2]; m.extra['walk_seed'] = (0,0); m.extra['probe_grid'] = dict(nx=19, nz=19, ys=[.35,.95,1.6,2.4,3.25,4.6])
    on = {(0,0),(0,9),(0,15),(1,1),(1,5),(1,14)}; A.floor_centre(m); A.frames(m); A.ceiling_centre(m, off={(i,j) for i in (0,1) for j in range(16)}-on, flick={(1,5)})
    front(m); lounge(m); annex(m); ends(m); A.neighbours(m); A.outside_glow(m); m.anchor('way', (-8.6,0,3.75), 90, w=6.4, h=.56, two=True)
    m.anchor('notice', (4.98,FW-.02,1.55), 0, w=.44, h=.62, notice=dict(look='slate', icon='rest', title='Meridian Lounge', body=['For passengers whose journey has been extended.','No invitation is required.','You are expected.'])); m.detail(slab((.47,.018,.65), (4.98,FW-.009,1.55), B, (Y,)))
    for x, y, r in ((2.4,8.1,200),(-3.0,7.2,30)): m.anchor('stand', (x,y,0), r)
    m.extra['views'] = [((0,-1.5,1.62),(0,10,1.35),18),((-7.5,1.0,1.62),(6,8,1.4),20)]
    return m
