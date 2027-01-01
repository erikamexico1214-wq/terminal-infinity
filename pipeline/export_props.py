"""Build every registered prop, compute per-vertex ambient occlusion, write assets/<lib>.tpk.
usage: blpy pipeline/export_props.py [--lib props] [--only a,b [--merge]] [--preview DIR] [--list]
--merge: put just these into the packs that are there; everything else in them is written back as it was read, number by number.
Each prop's arrays: <name>.p i16x3 (metres = v/32767*scale) .n i8x3 .t i16x2 (uv metres = v/32767*uvs) .m u8 material id .a u8 AO .i u16/u32 index, and .lp ... for the LOD."""
import sys, os, math, argparse, importlib, time
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0,os.path.join(ROOT,'pipeline'))
import numpy as np, bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from kit import core as K, registry as R, materials as MT, preview as PV
import tpak
MODS=['props_small','props_equipment','props_info','props_exchange','hero','outside_models','props_home','props_car']
def hemi(n=40):
    g=(1+5**.5)/2; i=np.arange(n)+.5; r=np.sqrt(i/n); a=2*math.pi*i/g; return np.stack([r*np.cos(a),r*np.sin(a),np.sqrt(1-r*r)],1)
_H=hemi()
def ao(P,N,I,dist,ground,floor_z=0.0,others=None):
    """Cosine-weighted ambient occlusion with distance falloff. 1 = open. others: (P, I) of something else that keeps light away."""
    solid,faces=(P,I) if others is None else (np.concatenate([P,others[0]]),np.concatenate([I,others[1]+len(P)])); bvh=BVHTree.FromPolygons([tuple(p) for p in solid],[tuple(int(k) for k in t) for t in faces.reshape(-1,3)]); out=np.empty(len(P),np.float32); memo={}
    for k in range(len(P)):
        key=(*np.round(P[k]*500).astype(int),*np.round(N[k]*20).astype(int)); v=memo.get(key)
        if v is None:
            n=Vector(N[k].tolist()); n.normalize(); t=(Vector((0,0,1)) if abs(n.z)<.9 else Vector((1,0,0))).cross(n).normalized(); b=n.cross(t); o=Vector(P[k].tolist())+n*.004; occ=0.0
            for hx,hy,hz in _H:
                d=t*hx+b*hy+n*hz; h=bvh.ray_cast(o,d,dist)[3]
                if ground and d.z<-1e-4: g=(o.z-floor_z)/-d.z; h=g if h is None or g<h else h
                if h is not None and h<dist: occ+=1-(max(h,0)/dist)**1.0*.8
            v=1-occ/len(_H); memo[key]=v
        out[k]=v
    return np.clip(out,0,1)
def pack(o,spec,with_ao=True):
    shade=getattr(spec['fn'],'shade',None) if with_ao else None                  # a part of something larger, such as a door, says what stands around it
    if shade: q=shade(); E=K.extract(q); K.delete(q); shade=(E[0],E[4].astype(np.int64))
    P,N,T,M,I=K.extract(o); a=ao(P,N,I,spec['ao'],spec['ground'],others=shade) if with_ao else np.ones(len(P)); Q=K.to_three(P); S=float(np.abs(Q).max())+1e-6; U=float(np.abs(T).max())+1e-6
    return dict(p=np.round(Q/S*32767).astype(np.int16),n=np.round(K.to_three(N)*127).astype(np.int8),t=np.round(T/U*32767).astype(np.int16),m=M.astype(np.uint8),a=np.round(a*255).astype(np.uint8),i=I.astype(np.uint16 if len(P)<65536 else np.uint32)),dict(s=S,u=U,tri=len(I)//3,lo=[round(float(x),4) for x in Q.min(0)],hi=[round(float(x),4) for x in Q.max(0)])
def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--lib',default=None); ap.add_argument('--only',default=''); ap.add_argument('--preview',default=''); ap.add_argument('--list',action='store_true'); ap.add_argument('--merge',action='store_true'); ap.add_argument('--out',default=os.path.join(ROOT,'assets')); ap.add_argument('--az',type=float,default=-35); ap.add_argument('--el',type=float,default=18); ap.add_argument('--env',default='terminal'); a=ap.parse_args()
    for m in MODS:
        if os.path.exists(os.path.join(ROOT,'pipeline','kit',m+'.py')): importlib.import_module('kit.'+m)
    only=[x for x in a.only.split(',') if x]; specs=[s for s in R.PROPS.values() if (not a.lib or s['lib']==a.lib) and (not only or s['name'] in only)]
    libs={}
    for s in specs:
        t=time.time(); K.reset(); o=s['fn'](); A,meta=pack(o,s,with_ao=not a.list)
        print(f"{s['name']:24s} lib={s['lib']:8s} tris={meta['tri']:6d} verts={len(A['p']):6d} size={[round(h-l,2) for l,h in zip(meta['lo'],meta['hi'])]} {time.time()-t:.1f}s",flush=True)
        if a.list: continue
        if a.preview: PV.render(os.path.join(a.preview,s['name']+'.png'),[o],az=a.az,el=a.el,env=a.env)
        arrs,metas=libs.setdefault(s['lib'],({},{})); 
        for k,v in A.items(): arrs[f"{s['name']}.{k}"]=v
        if s['lod']<1 and meta['tri']>150:
            L=K.decimate(K.copy(o),s['lod']); B,mb=pack(L,s)
            for k,v in B.items(): arrs[f"{s['name']}.l{k}"]=v
            meta['lod']=mb
        meta['solid']=s['solid']; metas[s['name']]=meta
    if a.merge and not a.list:
        for lib,(arrs,metas) in libs.items():
            p=os.path.join(a.out,lib+'.tpk'); meta,old=tpak.read(p)
            for k in [k for k in old if k.rsplit('.',1)[0] in metas]: del old[k]
            old.update(arrs); meta['props'].update(metas); tpak.write(p,meta,old); print('merged',', '.join(metas),'into',p,os.path.getsize(p)//1024,'KB',len(meta['props']),'props')
    elif not only and not a.list:
        for lib,(arrs,metas) in libs.items(): p=os.path.join(a.out,lib+'.tpk'); tpak.write(p,dict(props=metas),arrs); print('wrote',p,os.path.getsize(p)//1024,'KB',len(metas),'props')
if __name__=='__main__': main()
