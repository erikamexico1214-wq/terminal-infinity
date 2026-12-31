"""Modelling kit for Blender-as-a-module. Z is up, 1 unit = 1 metre, floor at z=0, "front" faces -Y.
Every helper returns a mesh object whose transform is already applied, with a UV map in METRES
(atlas materials use 0..1 UVs instead) and material slots named after pipeline/materials.json."""
import bpy, bmesh, math, random
import numpy as np
from mathutils import Vector, Matrix, Euler
from . import materials as MT

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); MT.clear()

def _link(me, name):
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def _from_bm(bm, name, mat, smooth=True, sharp=35):
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free()
    if mat: me.materials.append(MT.mat(mat))
    o = _link(me, name)
    if smooth: shade(o, sharp)
    return o

def from_data(verts, faces, mat, uvs=None, name='mesh', smooth=True, sharp=35):
    """verts: [(x,y,z)], faces: [[i..]], uvs: per-face-corner list aligned with faces, or None for box projection."""
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], [list(f) for f in faces]); me.update()
    me.materials.append(MT.mat(mat)); o = _link(me, name)
    if uvs is None: uv_box(o)
    else:
        l = me.uv_layers.new(name='UVMap'); flat = [c for f in uvs for uv in f for c in uv]; l.data.foreach_set('uv', flat)
    if smooth: shade(o, sharp)
    return o

def shade(o, angle=35):
    """Smooth shading with hard edges above `angle` degrees."""
    me = o.data; me.polygons.foreach_set('use_smooth', [True]*len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(angle)); me.update(); return o

def apply(o):
    """Bake modifiers and object transform into the mesh."""
    dg = bpy.context.evaluated_depsgraph_get(); dg.update(); e = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(e, preserve_all_data_layers=True, depsgraph=dg)
    me.transform(o.matrix_world); 
    if o.matrix_world.determinant() < 0: me.flip_normals()
    old = o.data; o.modifiers.clear(); o.data = me; o.matrix_world = Matrix.Identity(4)
    if old.users == 0: bpy.data.meshes.remove(old)
    return o

def xform(o, loc=(0,0,0), rot=(0,0,0), scale=(1,1,1)):
    """Apply a transform to the mesh data. rot in DEGREES (XYZ)."""
    s = (scale,)*3 if isinstance(scale,(int,float)) else scale
    M = Matrix.Translation(Vector(loc)) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4() @ Matrix.Diagonal((*s,1))
    o.data.transform(M)
    if s[0]*s[1]*s[2] < 0: o.data.flip_normals()
    o.data.update(); return o

def copy(o, loc=(0,0,0), rot=(0,0,0), scale=(1,1,1)):
    c = _link(o.data.copy(), o.name); return xform(c, loc, rot, scale)

def join(objs, name=None):
    objs = [o for o in objs if o]
    if len(objs) == 1:
        if name: objs[0].name = name
        return objs[0]
    for o in objs:                                   # join needs a consistently named UV layer
        uv = o.data.uv_layers
        if uv.active is None: uv.new(name='UVMap')
        uv.active.name = 'UVMap'
    with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
        bpy.ops.object.join()
    if name: objs[0].name = name
    return objs[0]

def delete(o): 
    me = o.data; bpy.data.objects.remove(o, do_unlink=True)
    if me and me.users == 0: bpy.data.meshes.remove(me)

def tris(o): o.data.calc_loop_triangles(); return len(o.data.loop_triangles)

# ------------------------------------------------------------------ UVs
def uv_box(o, scale=1.0, faces=None):
    """Cube-project UVs in metres from the dominant axis of each face normal."""
    me = o.data; l = me.uv_layers.active or me.uv_layers.new(name='UVMap'); me.update()
    n = len(me.vertices); co = np.empty(n*3,np.float32); me.vertices.foreach_get('co',co); co = co.reshape(-1,3)
    nl = len(me.loops); vi = np.empty(nl,np.int32); me.loops.foreach_get('vertex_index',vi)
    nf = len(me.polygons); fn = np.empty(nf*3,np.float32); me.polygons.foreach_get('normal',fn); fn = fn.reshape(-1,3)
    lt = np.empty(nf,np.int32); me.polygons.foreach_get('loop_total',lt); fi = np.repeat(np.arange(nf),lt)
    ax = np.argmax(np.abs(fn),axis=1)[fi]; s = np.sign(np.take_along_axis(fn[fi],ax[:,None],1))[:,0]; s[s==0]=1
    p = co[vi]; u = np.where(ax==0, p[:,1]*s, np.where(ax==1, -p[:,0]*s, p[:,0])); v = np.where(ax==2, p[:,1]*s, p[:,2])
    uv = np.stack([u,v],1)*scale
    if faces is not None:
        cur = np.empty(nl*2,np.float32); l.data.foreach_get('uv',cur); cur=cur.reshape(-1,2); mask=np.isin(fi,list(faces)); cur[mask]=uv[mask]; uv=cur
    l.data.foreach_set('uv',uv.astype(np.float32).ravel()); return o

def uv_rect(o, u0, v0, u1, v1):
    """Map a (single quad) object onto an atlas rectangle, v up."""
    l = o.data.uv_layers.active or o.data.uv_layers.new(name='UVMap')
    for p in o.data.polygons:
        for k,li in enumerate(p.loop_indices): l.data[li].uv = [(u0,v0),(u1,v0),(u1,v1),(u0,v1)][k%4]
    return o

def set_mat(o, mat, faces=None):
    """Assign a material to the whole object, or to the face indices given."""
    me = o.data; M_ = MT.mat(mat)
    if faces is None: me.materials.clear(); me.materials.append(M_); me.polygons.foreach_set('material_index',[0]*len(me.polygons))
    else:
        i = me.materials.find(M_.name)
        if i < 0: me.materials.append(M_); i = len(me.materials)-1
        for f in faces: me.polygons[f].material_index = i
    me.update(); return o

# ------------------------------------------------------------------ modifiers (applied immediately)
def bevel(o, width, seg=2, angle=30, profile=.5):
    m = o.modifiers.new('b','BEVEL'); m.width=width; m.segments=seg; m.limit_method='ANGLE'; m.angle_limit=math.radians(angle); m.harden_normals=True; m.profile=profile; m.miter_outer='MITER_ARC'
    return apply(o)
def subsurf(o, levels=1):
    m = o.modifiers.new('s','SUBSURF'); m.levels=levels; m.render_levels=levels; return apply(o)
def solidify(o, t, offset=-1):
    m = o.modifiers.new('t','SOLIDIFY'); m.thickness=t; m.offset=offset; return apply(o)
def decimate(o, ratio):
    m = o.modifiers.new('d','DECIMATE'); m.ratio=ratio; m.use_collapse_triangulate=True; return apply(o)
def boolean(o, cutter, op='DIFFERENCE', drop=True):
    m = o.modifiers.new('x','BOOLEAN'); m.object=cutter; m.operation=op; m.solver='EXACT'; apply(o)
    if drop: delete(cutter)
    return o
def bend_noise(o, amp, freq, seed=0):
    """Organic displacement for cloth, leather, foliage."""
    from mathutils import noise
    off = Vector((seed*13.7,seed*7.1,seed*3.3))
    for v in o.data.vertices: v.co += v.normal*noise.noise(v.co*freq+off)*amp
    o.data.update(); return o

# ------------------------------------------------------------------ primitives
def box(size, loc=(0,0,0), mat='paint_white', bev=0.0, seg=1, rot=(0,0,0), anchor='c', name='box'):
    """anchor 'c' = loc is the centre; 'b' = loc is the centre of the bottom face."""
    sx,sy,sz = size; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx,sy,sz), verts=bm.verts)
    o = _from_bm(bm, name, mat, smooth=False)
    if bev: bevel(o, min(bev, min(size)*.49), seg)
    uv_box(o)
    z = sz/2 if anchor == 'b' else 0
    xform(o, (0,0,z)); return xform(o, loc, rot)

def _ring(r, seg, z, ph=0): return [(r*math.cos(2*math.pi*i/seg+ph), r*math.sin(2*math.pi*i/seg+ph), z) for i in range(seg)]

def lathe(profile, mat='steel', seg=32, loc=(0,0,0), rot=(0,0,0), sharp=35, name='lathe', arc=360):
    """Revolve [(radius,z),...] (bottom to top, outside surface) around Z. UV = (arc length, profile length) in metres."""
    full = abs(arc-360) < 1e-3; n = seg if full else seg+1; V=[]; F=[]; U=[]; 
    L=[0]
    for a,b in zip(profile,profile[1:]): L.append(L[-1]+math.hypot(b[0]-a[0],b[1]-a[1]))
    rm = max(p[0] for p in profile)
    for r,z in profile:
        for i in range(n): a=math.radians(arc)*i/seg; V.append((r*math.cos(a), r*math.sin(a), z))
    for j in range(len(profile)-1):
        for i in range(seg):
            i2=(i+1)%n; a,b,c,d = j*n+i, j*n+i2, (j+1)*n+i2, (j+1)*n+i
            u0,u1 = [math.radians(arc)*rm*k/seg for k in (i,i+1)]; q=[a,b,c,d]; uv=[(u0,L[j]),(u1,L[j]),(u1,L[j+1]),(u0,L[j+1])]
            if profile[j][0] < 1e-6: q=[a,c,d]; uv=[uv[0],uv[2],uv[3]]
            elif profile[j+1][0] < 1e-6: q=[a,b,d]; uv=[uv[0],uv[1],uv[3]]
            F.append(q); U.append(uv)
    o = from_data(V,F,mat,U,name,sharp=sharp); weld(o); shade(o,sharp); return xform(o,loc,rot)

def weld(o, d=1e-5):
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=d); bmesh.ops.dissolve_degenerate(bm,edges=bm.edges,dist=1e-6); bm.to_mesh(o.data); bm.free(); o.data.update(); return o

def cyl(r, h, loc=(0,0,0), mat='steel', seg=24, bev=0.0, r2=None, rot=(0,0,0), bseg=2, caps=True, name='cyl'):
    """Cylinder/cone, loc = centre of the bottom cap, optionally with rounded rims."""
    r2 = r if r2 is None else r2; b=min(bev,h/2,r,r2 if r2>0 else r); P=[]
    if caps: P.append((0,0))
    if b>0:
        P += [(r-b+b*math.sin(a), b-b*math.cos(a)) for a in [math.pi/2*i/bseg for i in range(bseg+1)]]
        P += [(r2-b+b*math.cos(a), h-b+b*math.sin(a)) for a in [math.pi/2*i/bseg for i in range(bseg+1)]]
    else: P += [(r,0),(r2,h)]
    if caps: P.append((0,h))
    return lathe(P,mat,seg,loc,rot,name=name)

def _frames(pts, closed):
    n=len(pts); T=[]
    for i in range(n):
        a=pts[(i-1)%n] if closed or i>0 else pts[i]; b=pts[(i+1)%n] if closed or i<n-1 else pts[i]; T.append((b-a).normalized())
    up=Vector((0,0,1)) if abs(T[0].z)<.9 else Vector((0,1,0)); N=(up-T[0]*up.dot(T[0])).normalized(); out=[]
    for i,t in enumerate(T):
        if i: q=T[i-1].rotation_difference(t); N=q@N
        N=(N-t*N.dot(t)).normalized(); out.append((t,N,t.cross(N)))
    return out

def fillet(points, radius, seg=6, closed=False):
    """Round the corners of a polyline."""
    P=[Vector(p) for p in points]; n=len(P); out=[]
    for i,p in enumerate(P):
        if not closed and i in (0,n-1): out.append(p); continue
        a,b=P[(i-1)%n]-p,P[(i+1)%n]-p; la,lb=a.length,b.length; a.normalize(); b.normalize(); ang=a.angle(b,math.pi)
        if ang>math.radians(175) or radius<=0: out.append(p); continue
        d=min(radius/math.tan(ang/2),la*.49,lb*.49); p0,p1=p+a*d,p+b*d
        for k in range(seg+1): t=k/seg; out.append(p0*(1-t)**2+p*2*t*(1-t)+p1*t*t)
    return out

def tube(points, r, mat='steel', seg=10, corner=0.0, cseg=6, closed=False, caps=True, name='tube'):
    """Round bar along a polyline; `corner` rounds the bends."""
    prof=[(r*math.cos(2*math.pi*i/seg), r*math.sin(2*math.pi*i/seg)) for i in range(seg)]
    return sweep(prof, points, mat, corner, cseg, closed, caps, name=name)

def sweep(profile, points, mat='steel', corner=0.0, cseg=6, closed=False, caps=True, twist=None, sharp=35, name='sweep'):
    """Sweep a closed 2D profile [(n,b),...] along a 3D polyline. In the profile, +n starts out pointing up."""
    pts=fillet(points,corner,cseg,closed) if corner else [Vector(p) for p in points]; fr=_frames(pts,closed); n=len(pts); m=len(profile); V=[];F=[];U=[]
    s=[0]; 
    for a,b in zip(pts,pts[1:]+([pts[0]] if closed else [])): s.append(s[-1]+(b-a).length)
    c=[0]
    for a,b in zip(profile,profile[1:]+profile[:1]): c.append(c[-1]+math.hypot(b[0]-a[0],b[1]-a[1]))
    for i,p in enumerate(pts):
        t,N,B=fr[i]
        for x,y in profile: V.append(p+N*x+B*y)
    for i in range(n if closed else n-1):
        j=(i+1)%n
        for k in range(m):
            k2=(k+1)%m; F.append([i*m+k,i*m+k2,j*m+k2,j*m+k]); U.append([(s[i],c[k]),(s[i],c[k+1]),(s[i+1],c[k+1]),(s[i+1],c[k])])
    if caps and not closed:
        F.append(list(range(m))[::-1]); U.append([profile[k] for k in range(m)][::-1]); F.append([(n-1)*m+k for k in range(m)]); U.append([profile[k] for k in range(m)])
    o=from_data(V,F,mat,U,name,sharp=sharp); bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(o.data); bm.free(); return shade(o,sharp)

def rrect(w, h, r, seg=4):
    """Rounded-rectangle outline centred on 0, counter-clockwise; use with extrude() or sweep()."""
    r=min(r,w/2,h/2); out=[]
    for cx,cy,a0 in ((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)):
        for k in range(seg+1): a=math.radians(a0+90*k/seg); out.append((cx+r*math.cos(a),cy+r*math.sin(a)))
    return out

def extrude(outline, depth, mat='paint_white', loc=(0,0,0), rot=(0,0,0), bev=0.0, seg=1, holes=(), name='ext'):
    """Extrude a 2D outline (XY) upward by depth, with optional holes; loc = origin of the outline plane."""
    bm=bmesh.new()
    def ring(pts): 
        vs=[bm.verts.new((x,y,0)) for x,y in pts]; return [bm.edges.new((vs[i],vs[(i+1)%len(vs)])) for i in range(len(vs))]
    es=ring(outline)
    for h in holes: es+=ring(h)
    bmesh.ops.triangle_fill(bm,use_beauty=True,use_dissolve=True,edges=es)
    if sum(f.normal.z for f in bm.faces) > 0: bmesh.ops.reverse_faces(bm,faces=bm.faces)
    r=bmesh.ops.extrude_face_region(bm,geom=bm.faces[:]); bmesh.ops.translate(bm,vec=(0,0,depth),verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); o=_from_bm(bm,name,mat,smooth=False)
    if bev: bevel(o,bev,seg)
    uv_box(o); return xform(o,loc,rot)

def quad(w, h, loc=(0,0,0), rot=(0,0,0), mat='decal', uv=None, name='quad'):
    """A w x h quad that, before rotation, stands in the XZ plane facing -Y (front), centred on loc. uv=(u0,v0,u1,v1) for atlas materials."""
    a,b=w/2,h/2; o=from_data([(-a,0,-b),(a,0,-b),(a,0,b),(-a,0,b)],[[0,1,2,3]],mat,[[(-a,-b),(a,-b),(a,b),(-a,b)]],name,smooth=False)
    if uv: uv_rect(o,*uv)
    return xform(o,loc,rot)

def floor_quad(x0,y0,x1,y1,z=0,mat='terrazzo',down=False,name='floor'):
    q=[0,3,2,1] if down else [0,1,2,3]; P=[(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)]
    return from_data(P,[q],mat,[[(P[i][0],P[i][1]) for i in q]],name,smooth=False)

def catenary(p0, p1, sag, r, mat='velvet_red', n=14, seg=10):
    a,b=Vector(p0),Vector(p1); return tube([a.lerp(b,i/n)-Vector((0,0,sag*4*(i/n)*(1-i/n))) for i in range(n+1)],r,mat,seg)

def array(o, count, step):
    """Repeat an object `count` times with an (x,y,z) step; returns the joined object."""
    return join([o]+[copy(o,(step[0]*i,step[1]*i,step[2]*i)) for i in range(1,count)])

def mirror(o, axis='x'):
    s={'x':(-1,1,1),'y':(1,-1,1),'z':(1,1,-1)}[axis]; return copy(o,scale=s)

# ------------------------------------------------------------------ mesh extraction (shared by all exporters)
def extract(o, weld_out=True):
    """Triangulated, welded numpy arrays: P,N,UV (metres), M (material ids), I."""
    me=o.data; me.calc_loop_triangles(); nt=len(me.loop_triangles); nl=len(me.loops)
    li=np.empty(nt*3,np.int32); me.loop_triangles.foreach_get('loops',li); vi=np.empty(nl,np.int32); me.loops.foreach_get('vertex_index',vi)
    co=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',co); co=co.reshape(-1,3)
    nr=np.empty(nl*3,np.float32); me.corner_normals.foreach_get('vector',nr); nr=nr.reshape(-1,3)
    uv=np.zeros(nl*2,np.float32)
    if me.uv_layers.active: me.uv_layers.active.data.foreach_get('uv',uv)
    uv=uv.reshape(-1,2); mi=np.empty(nt,np.int32); me.loop_triangles.foreach_get('material_index',mi)
    ids=np.array([MT.TABLE[MT.base(m.name)]['id'] if m else 0 for m in me.materials] or [0],np.int32); M=np.repeat(ids[np.clip(mi,0,len(ids)-1)],3)
    P,N,T=co[vi[li]],nr[li],uv[li]
    if not weld_out: return P,N,T,M,np.arange(nt*3,dtype=np.uint32)
    key=np.concatenate([np.round(P*20000),np.round(N*200),np.round(T*8000),M[:,None]],1).astype(np.int64)
    _,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1)
    order=np.argsort(first); rank=np.empty_like(order); rank[order]=np.arange(len(order)); f=first[order]
    return P[f],N[f],T[f],M[f],rank[inv].astype(np.uint32)

def to_three(a):
    """Blender (x,y,z) -> three.js (x,z,-y)."""
    return np.stack([a[:,0],a[:,2],-a[:,1]],1)
