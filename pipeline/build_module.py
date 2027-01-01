"""Build, light-bake and export one terminal module.
usage: blpy pipeline/build_module.py NAME [--res 1024] [--spp 96] [--threads 0] [--ref DIR] [--geo-only] [--draft]
Writes assets/mod/NAME.tpk and NAME_a.webp (own light), NAME_b.webp (accent light), NAME_m.jpg (left|right|flick in RGB of the left half, special|flash in the right half).
Light encoding: value = (texel^3) * range."""
import sys, os, math, argparse, importlib, time, io
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path[:0]=[os.path.join(ROOT,'pipeline')]
import numpy as np, bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from kit import core as K, materials as MT, registry as R, module as MD, proplib as PL
import tpak
from export_props import hemi, MODS
T0=time.time()
def log(*a): print(f'[{time.time()-T0:6.1f}s]',*a,flush=True)

def load_props():
    """Modelling functions are only needed for props that have not been exported yet."""
    for m in MODS:
        if os.path.exists(os.path.join(ROOT,'pipeline','kit',m+'.py')): importlib.import_module('kit.'+m)

def make_lights(m):
    out=[]
    for d in m.lights:
        l=bpy.data.lights.new('L_'+d['group'],'AREA'); l.shape='RECTANGLE'; l.size,l.size_y=d['size']; l.energy=d['power']; l.color=d['color']; l.spread=math.radians(d['spread']); l.use_shadow=True
        o=bpy.data.objects.new('L',l); o.location=d['loc']; o.rotation_euler=[math.radians(a) for a in d['rot']]; o['group']=d['group']; bpy.context.scene.collection.objects.link(o); out.append(o)
    return out
def glow_panels(m):
    """Big accent lights that hang outside the windows, as rectangles for the reflections: centre, half axes u and v, radiance (three.js axes).
    The bake has their light already; leather, metal and wet floors want to see where it comes from."""
    from mathutils import Euler, Vector
    out=[]; T=lambda v:[round(v[0],3),round(v[2],3),round(-v[1],3)]
    for d in m.lights:
        a=d['size'][0]*d['size'][1]
        if d['group']!='accent' or a<3 or abs(d['loc'][1])<12.05: continue
        R=Euler([math.radians(q) for q in d['rot']]).to_matrix(); L=d['power']/(math.pi*a)
        out.append(T(d['loc'])+T(R@Vector((d['size'][0]/2,0,0)))+T(R@Vector((0,d['size'][1]/2,0)))+[round(L*c,4) for c in d['color']])
    return out
def select_only(o):
    for x in bpy.context.selected_objects: x.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active=o

def light_setup(lights, spec):
    """spec: {group: None | channel}. None keeps the light's colour; a channel index makes it pure R, G or B."""
    for o in lights:
        g=o['group']; on=g in spec; o.hide_render=not on
        if on:
            c=o.get('col0'); 
            if c is None: o['col0']=list(o.data.color); c=o['col0']
            ch=spec[g]; o.data.color=tuple(c) if ch is None else tuple(1.0 if i==ch else 0.0 for i in range(3))

def bake_image(o, img, spp):
    sc=bpy.context.scene; sc.cycles.samples=spp; select_only(o)
    for mt in o.data.materials:
        nt=mt.node_tree; n=nt.nodes.get('LMTARGET') or nt.nodes.new('ShaderNodeTexImage'); n.name='LMTARGET'; n.image=img
        for q in nt.nodes: q.select=False
        n.select=True; nt.nodes.active=n
    uv=o.data.uv_layers; uv.active=uv['LM']; sc.render.bake.target='IMAGE_TEXTURES'; sc.render.bake.margin=12; sc.render.bake.margin_type='EXTEND'
    bpy.ops.object.bake(type='DIFFUSE'); n=img.size[0]; a=np.empty(n*img.size[1]*4,np.float32); img.pixels.foreach_get(a); uv.active=uv['UVMap']
    return a.reshape(img.size[1],n,4)[...,:3].copy()                            # row 0 = bottom
def bake_verts(o, spp):
    sc=bpy.context.scene; sc.cycles.samples=spp; select_only(o); me=o.data; c=me.color_attributes.get('L') or me.color_attributes.new('L','FLOAT_COLOR','POINT'); me.color_attributes.active_color=c
    sc.render.bake.target='VERTEX_COLORS'; bpy.ops.object.bake(type='DIFFUSE'); a=np.empty(len(me.vertices)*4,np.float32); me.color_attributes['L'].data.foreach_get('color',a); return a.reshape(-1,4)[:,:3].copy()

def denoise(a):
    import pyoidn
    return np.maximum(pyoidn.denoise(np.ascontiguousarray(a.astype(np.float32)),filter_type='RTLightmap'),0)
def fill_holes(a):
    from scipy.ndimage import distance_transform_edt
    bad=a.sum(2)<=1e-7
    if bad.all() or not bad.any(): return a
    i=distance_transform_edt(bad,return_distances=False,return_indices=True); return a[i[0],i[1]]
def encode(a, pct=99.85):
    r=float(max(1e-3,np.percentile(a.max(2),pct))); rng=np.random.default_rng(1)
    v=np.cbrt(np.clip(a/r,0,1))*255; return np.clip(v+rng.random(v.shape)-.5+.0,0,255).round().astype(np.uint8)[::-1], r   # flip to image row order

def scene_bvh(objs):
    V=[];F=[];n=0; dg=bpy.context.evaluated_depsgraph_get()
    for o in objs:
        me=o.data; mw=np.array(o.matrix_world,np.float32); co=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',co); co=co.reshape(-1,3)@mw[:3,:3].T+mw[:3,3]
        me.calc_loop_triangles(); t=np.empty(len(me.loop_triangles)*3,np.int32); me.loop_triangles.foreach_get('vertices',t); V.append(co); F.append(t.reshape(-1,3)+n); n+=len(co)
    V=np.concatenate(V); F=np.concatenate(F); return BVHTree.FromPolygons(V.tolist(),F.tolist()),V,F

def detail_ao(P,N,bvh,dist=.45):
    H=hemi(24); memo={}; out=np.ones(len(P),np.float32)
    for k in range(len(P)):
        key=(*np.round(P[k]*40).astype(int),*np.round(N[k]*3).astype(int)); v=memo.get(key)
        if v is None:
            n=Vector(N[k].tolist()); n.normalize(); t=(Vector((0,0,1)) if abs(n.z)<.9 else Vector((1,0,0))).cross(n).normalized(); b=n.cross(t); o=Vector(P[k].tolist())+n*.006; occ=0.0
            for hx,hy,hz in H:
                h=bvh.ray_cast(o,t*hx+b*hy+n*hz,dist)[3]
                if h is not None: occ+=1-h/dist*.8
            v=1-occ/len(H); memo[key]=v
        out[k]=v
    return np.clip(out,0,1)

def walkability(V,F,m,cell=.1):
    """Distance (metres) from every floor cell to the nearest obstacle, for standing and crouching. Unreachable areas are 0."""
    from scipy.ndimage import distance_transform_edt, label
    hx,hy=m.half; nx,ny=int(round(2*hx/cell)),int(round(2*hy/cell)); fields=[]
    A,B,C=V[F[:,0]],V[F[:,1]],V[F[:,2]]
    for z1 in (1.78,1.02):
        occ=np.zeros((ny,nx),bool); lo=np.minimum(np.minimum(A,B),C); hi=np.maximum(np.maximum(A,B),C); k=(hi[:,2]>.16)&(lo[:,2]<z1)&(hi[:,0]>-hx)&(lo[:,0]<hx)&(hi[:,1]>-hy)&(lo[:,1]<hy); a,b,c=A[k],B[k],C[k]
        L=np.maximum(np.linalg.norm(b-a,axis=1),np.linalg.norm(c-a,axis=1)); n=np.clip(np.ceil(L/.045).astype(int),1,560)
        for s in np.unique(n):
            q=n==s; i,j=np.meshgrid(np.arange(s+1),np.arange(s+1),indexing='ij'); g=i+j<=s; u,v=(i[g]/s)[None,:,None],(j[g]/s)[None,:,None]
            for t in np.array_split(np.nonzero(q)[0],max(1,int(q.sum()*g.sum()/2e6))):
                p=(a[t][:,None]+(b[t]-a[t])[:,None]*u+(c[t]-a[t])[:,None]*v).reshape(-1,3); p=p[(p[:,2]>.16)&(p[:,2]<z1)]; ix=np.floor((p[:,0]+hx)/cell).astype(int); iy=np.floor((p[:,1]+hy)/cell).astype(int); o=(ix>=0)&(ix<nx)&(iy>=0)&(iy<ny); occ[iy[o],ix[o]]=True
        for x0,y0,x1,y1 in m.blockers: occ[max(0,int((y0+hy)/cell)):int(math.ceil((y1+hy)/cell)),max(0,int((x0+hx)/cell)):int(math.ceil((x1+hx)/cell))]=True
        pad=np.pad(occ,1,mode='edge'); d=distance_transform_edt(~pad)[1:-1,1:-1]*cell-cell*.5; free=d>.24; lab,_=label(free); sx,sy=m.extra.get('walk_seed',(0,0)); seed=lab[int((sy+hy)/cell),min(nx-1,int((sx+hx)/cell))]
        if seed==0: ids=np.bincount(lab[lab>0]); seed=int(np.argmax(ids)); log('walk seed blocked, using largest area')
        reach=lab==seed; near=distance_transform_edt(~reach)*cell<.30; fields.append(np.where(near,np.clip(d,0,2.55),0))
    f=np.stack(fields,2)[::-1]                                              # row 0 = smallest three.js z (= largest blender y)
    log('walkable area %.0f m2 standing, %.0f m2 crouching'%tuple((x>.24).sum()*cell*cell for x in fields)); return np.round(f*100).astype(np.uint8)

def main():
    ap=argparse.ArgumentParser(); ap.add_argument('name'); ap.add_argument('--res',type=int,default=0); ap.add_argument('--spp',type=int,default=96); ap.add_argument('--threads',type=int,default=0); ap.add_argument('--ref',default=''); ap.add_argument('--geo-only',action='store_true'); ap.add_argument('--draft',action='store_true'); ap.add_argument('--fast',action='store_true'); ap.add_argument('--view',type=int,default=-1); a=ap.parse_args()
    K.reset(); load_props(); mod=importlib.import_module('modules.'+a.name); m=mod.build(); assert m.name==a.name
    sc=bpy.context.scene; sc.render.engine='CYCLES'; c=sc.cycles; sc.render.threads_mode='FIXED' if a.threads else 'AUTO'; 
    if a.threads: sc.render.threads=a.threads
    props=MD.instantiate(m); lights=make_lights(m); always=[o for o in props if not o.get('group',0)]
    for o in props: o.hide_render=bool(o.get('group',0)) and not a.ref     # what only some halls have must not leave its shadow in all of them
    for o in m.shell:
        at=o.data.attributes.new('dens','FLOAT','FACE'); at.data.foreach_set('value',np.full(len(o.data.polygons),o['dens'],np.float32))
    shell=K.join(m.shell,'SHELL'); detail=K.join(m.details,'DETAIL') if m.details else None
    for g in m.glass: g.hide_render=True
    for o in m.ghost: o.name='GHOST'
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.004,.006,.010,1)
    log('built: shell',K.tris(shell),'tris, detail',K.tris(detail) if detail else 0,'tris, props',len(props),'instances',sum(K.tris(o) for o in props),'tris, lights',len(lights))
    if a.ref:                                                               # path-traced reference pictures with real materials
        for g in m.glass: g.hide_render=True
        for i,(eye,tgt,lens) in enumerate(m.extra.get('views',[((-11,.3,1.62),(12,0,1.6),20)])):
            if a.view>=0 and i!=a.view: continue
            cam=bpy.data.cameras.new('c'); cam.lens=lens; cam.clip_start=.02; co=bpy.data.objects.new('c',cam); co.location=eye; co.rotation_euler=(Vector(tgt)-Vector(eye)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(co); sc.camera=co
            MT.set_groups({'own','flick','accent','special'}); 
            for o in lights: o.hide_render=o['group'] in ('flash',); o.visible_camera=False
            r=sc.render; r.resolution_x,r.resolution_y=960,540; c.samples=48; c.use_denoising=True; c.max_bounces=6; sc.view_settings.view_transform='AgX'; r.filepath=os.path.abspath(f'{a.ref}/{a.name}_{i}.png'); bpy.ops.render.render(write_still=True); log('reference',r.filepath)
        return
    res=a.res or m.lm; spp=a.spp
    if a.draft: res,spp=res//2,24
    if a.fast: res,spp=384,8
    MD.lightmap_uv(shell,res); log('light map UVs')
    allobj=[shell]+([detail] if detail else [])+always; bvh,V,F=scene_bvh(allobj)
    meta=dict(name=m.name,axis=m.axis,half=list(m.half),height=m.height,anchors=m.anchors,extra={k:v for k,v in m.extra.items() if k not in('views',)}); arr={}
    def add_mesh(pre,o,lmuv):
        P,N,U,M,I=K.extract(o,weld_out=False)
        if lmuv:
            me=o.data; li=np.empty(len(me.loop_triangles)*3,np.int32); me.loop_triangles.foreach_get('loops',li); q=np.empty(len(me.loops)*2,np.float32); me.uv_layers['LM'].data.foreach_get('uv',q); L=q.reshape(-1,2)[li]
        else: L=np.zeros((len(P),2),np.float32)
        key=np.concatenate([np.round(P*8000),np.round(N*200),np.round(U*4000),np.round(L*16000),M[:,None]],1).astype(np.int64); _,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1); od=np.argsort(first); rk=np.empty_like(od); rk[od]=np.arange(len(od)); f=first[od]; P,N,U,L,M,I=P[f],N[f],U[f],L[f],M[f],rk[inv].reshape(-1,3)
        fl=np.array([1 if d['floor'] else 0 for d in sorted(MT.TABLE.values(),key=lambda d:d['id'])]); isf=fl[M[I[:,0]]]==1; I=np.concatenate([I[isf],I[~isf]]).astype(np.uint32); Q=K.to_three(P); S=float(np.abs(Q).max())+1e-6; Us=float(np.abs(U).max())+1e-6
        arr[pre+'.p']=np.round(Q/S*32767).astype(np.int16); arr[pre+'.n']=np.round(K.to_three(N)*127).astype(np.int8); arr[pre+'.t']=np.round(U/Us*32767).astype(np.int16); arr[pre+'.m']=M.astype(np.uint8)
        if lmuv: arr[pre+'.l']=np.round(np.clip(L,0,1)*65535).astype(np.uint16)
        else: arr[pre+'.a']=np.round(detail_ao(P,N,bvh)*255).astype(np.uint8)
        arr[pre+'.i']=(I if len(P)>65535 else I.astype(np.uint16)).reshape(-1); meta[pre]=dict(s=S,u=Us,floor=int(isf.sum())*3,count=len(I)*3,verts=len(P))
    add_mesh('shell',shell,True)
    if detail: add_mesh('detail',detail,False)
    if m.glass: g=K.join(m.glass,'GLASS'); add_mesh_glass(g,arr,meta)
    names=sorted({p['prop'] for p in m.placed}); meta['props']=names; meta['place']=[[names.index(p['prop']),round(p['loc'][0],4),round(p['loc'][2],4),round(-p['loc'][1],4),round(math.radians(p['rot']),4),round(p['scale'],3),p['group']] for p in m.placed]
    log('geometry packed; verts',{k:meta[k]['verts'] for k in('shell','detail') if k in meta})
    solid=[o for o in always if PL.solid(o['prop'])]
    _,V2,F2=scene_bvh([shell]+([detail] if detail else [])+solid); w_=walkability(V2,F2,m); arr['walk']=w_.reshape(-1,2); meta['walk']=dict(w=w_.shape[1],h=w_.shape[0],cell=.1); log('walk field',w_.shape)
    meta['panels']=glow_panels(m)
    meta['lights']=[[round(d['loc'][0],2),round(d['loc'][2],2),round(-d['loc'][1],2),d['group']] for d in m.lights if d['group'] in('own','flick')]
    # ---- light
    c.use_adaptive_sampling=False; c.use_denoising=False; c.max_bounces=6; c.diffuse_bounces=6; c.glossy_bounces=0; c.transmission_bounces=0; c.caustics_reflective=c.caustics_refractive=False; c.use_light_tree=True; c.sample_clamp_indirect=6
    b=sc.render.bake; b.use_pass_direct=b.use_pass_indirect=True; b.use_pass_color=False
    G=m.extra.get('probe_grid') or dict(nx=9,nz=9,ys=[.3,1.1,2.1,3.2,4.6]); hx,hy=m.half; px=np.linspace(-hx+.15,hx-.15,G['nx']); pz=np.linspace(-hy+.15,hy-.15,G['nz']); ys=G['ys']
    pos=[(x,-z,y) for y in ys for z in pz for x in px]; o6=[(1,0,0),(-1,0,0),(0,0,1),(0,0,-1),(0,-1,0),(0,1,0)]       # +X -X +Y -Y +Z -Z in three.js axes
    PV=[];PF=[]
    for i,p in enumerate(pos):
        for d in o6: PV.append(tuple(p[k]+d[k]*.015 for k in range(3)))
        for s0 in (0,1):
            for s1 in (2,3):
                for s2 in (4,5): t=[i*6+s0,i*6+s1,i*6+s2]; A_,B_,C_=[Vector(o6[k]) for k in(s0,s1,s2)]; PF.append(t if (B_-A_).cross(C_-A_).dot(A_+B_+C_)>0 else t[::-1])
    pm=bpy.data.meshes.new('PROBES'); pm.from_pydata(PV,[],PF); pm.update(); pm.polygons.foreach_set('use_smooth',[True]*len(pm.polygons)); wm=bpy.data.materials.new('probe'); wm.use_nodes=True; wm.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=0; pm.materials.append(wm); probes=bpy.data.objects.new('PROBES',pm); sc.collection.objects.link(probes)
    for k in('visible_diffuse','visible_glossy','visible_shadow','visible_transmission','visible_volume_scatter'): setattr(probes,k,False)
    valid=np.ones(len(pos),bool); dirs=[Vector(d).normalized() for d in [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1),(1,1,1),(-1,1,1),(1,-1,1),(1,1,-1),(-1,-1,1),(-1,1,-1),(1,-1,-1),(-1,-1,-1)]]
    for i,p in enumerate(pos):
        back=hit=0
        for d in dirs:
            loc,n,_,dist=bvh.ray_cast(Vector(p),d,30)
            if loc is not None: hit+=1; back+=n.dot(d)>0
        valid[i]=hit==0 or back/len(dirs)<.35
    log('probes',len(pos),'valid',int(valid.sum()))
    def run(tag,spec,emit,mono,size,n):
        MT.bake_mode(mono=mono,emit_groups=emit if not mono else (),channel=None); light_setup(lights,spec)
        if mono:
            for g,ch in emit.items():
                for name,mt in MT._cache.items():
                    e=MT.TABLE[name]['emit']
                    if e and e[4]==g: b_=mt.node_tree.nodes['Principled BSDF']; b_.inputs['Emission Color'].default_value=tuple([1.0 if i==ch else 0.0 for i in range(3)]+[1]); b_.inputs['Emission Strength'].default_value=e[3]
        if not any(not o.hide_render for o in lights) and not (emit): return np.zeros((size,size,3),np.float32),np.zeros((len(PV),3),np.float32)
        probes.hide_render=True; img=bpy.data.images.new('LM_'+tag,size,size,alpha=False,float_buffer=True); im=bake_image(shell,img,n); bpy.data.images.remove(img); probes.hide_render=False; pv=bake_verts(probes,32 if a.fast else max(96,n)); probes.hide_render=True; im=denoise(fill_holes(im)); log('bake',tag,'mean %.3f max %.2f'%(im.mean(),im.max())); return im,pv
    A,pa=run('own',{'own':None},(),False,res,spp); B,pb=run('accent',{'accent':None},('accent',),False,res,spp)
    C,pc=run('spill',{'left':0,'right':1,'flick':2},{},True,res//2,spp); D,pd=run('special',{'special':0,'flash':1},{'special':0},True,res//2,spp*4)        # thin bright slits: the grainiest light of all
    from PIL import Image
    out=os.path.join(ROOT,'assets','mod'); os.makedirs(out,exist_ok=True); ea,ra=encode(A); eb,rb=encode(B)
    def enc_ch(X):
        rs=[float(max(1e-3,np.percentile(X[...,k],99.85))) for k in range(3)]; X=np.where(np.array(rs)<.02,0,X); return np.clip(np.cbrt(np.clip(X/np.array(rs,np.float32),0,1))*255,0,255).round().astype(np.uint8)[::-1],rs        # a light that is not there would only store its noise, and JPEG would spread that
    ec,rc=enc_ch(C); ed,rd=enc_ch(D)
    Image.fromarray(ea).save(f'{out}/{a.name}_a.webp',quality=86,method=6); Image.fromarray(eb).save(f'{out}/{a.name}_b.webp',quality=84,method=6); Image.fromarray(np.concatenate([ec,ed],1)).save(f'{out}/{a.name}_m.jpg',quality=95,subsampling=0,optimize=True)
    # probes: fill the ones buried in walls from their neighbours, then encode
    sh=(len(ys),G['nz'],G['nx']); Z=np.concatenate([x.reshape(-1,6,3) for x in(pa,pb,pc,pd)],2).reshape(*sh,6,12); val=valid.reshape(sh)&(Z.sum((3,4))>1e-5); Z=np.where(val[...,None,None],Z,0)
    for _ in range(12):
        if val.all(): break
        acc=np.zeros_like(Z); cnt=np.zeros(sh)
        for ax in range(3):
            for s_ in(-1,1):
                r_=np.roll(Z,s_,ax); v_=np.roll(val,s_,ax).copy(); idx=[slice(None)]*3; idx[ax]=0 if s_==1 else -1; v_[tuple(idx)]=False; acc+=r_*v_[...,None,None]; cnt+=v_
        new=(~val)&(cnt>0); Z[new]=acc[new]/cnt[new][:,None,None]; val|=new
    rp=[float(max(1e-3,np.percentile(Z[...,k:k+3] if k<6 else Z[...,k],99.9))) for k in(0,3,6,7,8,9,10)]; dv=np.array([rp[0]]*3+[rp[1]]*3+rp[2:7]+[1.0],np.float32); arr['probes']=np.round(np.cbrt(np.clip(Z/dv,0,1))*255).astype(np.uint8).reshape(-1,12)
    meta['probes']=dict(nx=G['nx'],nz=G['nz'],ys=ys,hx=hx-.15,hz=hy-.15,range=rp); meta['lm']=dict(size=res,own=ra,accent=rb,left=rc[0],right=rc[1],flick=rc[2],special=rd[0],flash=rd[1])
    p=f'{out}/{a.name}.tpk'; raw=tpak.write(p,meta,arr); log('wrote',p,os.path.getsize(p)//1024,'KB (raw',raw//1024,'KB); maps',[os.path.getsize(f'{out}/{a.name}{s}')//1024 for s in('_a.webp','_b.webp','_m.jpg')],'KB; ranges',meta['lm'])

def add_mesh_glass(g,arr,meta):
    P,N,U,M,I=K.extract(g); Q=K.to_three(P); arr['glass.p']=Q.astype(np.float32); arr['glass.n']=np.round(K.to_three(N)*127).astype(np.int8); arr['glass.t']=U.astype(np.float32); arr['glass.i']=I.astype(np.uint16); meta['glass']=dict(count=len(I))
if __name__=='__main__': main()
