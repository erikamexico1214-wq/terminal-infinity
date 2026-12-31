"""Exported props (assets/*.tpk) as Blender meshes. Modules are baked with exactly the triangles the game will draw,
and placing fifty props costs milliseconds instead of rebuilding each one from its modelling function."""
import os, sys, glob
import numpy as np, bpy
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(os.path.dirname(HERE)); sys.path.insert(0,os.path.join(ROOT,'pipeline'))
import tpak
from . import materials as MT, registry as R
_packs={}; _names=None
def names():
    """{prop: (pack path, meta)} for everything exported so far."""
    global _names
    if _names is None:
        _names={}
        for p in sorted(glob.glob(os.path.join(ROOT,'assets','*.tpk'))):
            meta,arr=tpak.read(p)
            if 'props' in meta: _packs[p]=arr; _names.update({n:(p,m) for n,m in meta['props'].items()})
    return _names
def has(name): return name in names() or name in R.PROPS
def meta(name): return names()[name][1] if name in names() else None
def solid(name): return names()[name][1].get('solid',True) if name in names() else R.PROPS[name]['solid']
def size(name):
    """(width x, depth y, height z) in Blender axes, plus lo/hi corners: handy for laying things out."""
    m=meta(name); lo,hi=m['lo'],m['hi']; return dict(w=hi[0]-lo[0],d=hi[2]-lo[2],h=hi[1]-lo[1],lo=(lo[0],-hi[2],lo[1]),hi=(hi[0],-lo[2],hi[1]))
def mesh(name):
    if name not in names():
        o=R.PROPS[name]['fn'](); o.hide_render=True; return o
    p,m=names()[name]; A=_packs[p]; q=A[name+'.p'].astype(np.float32)*(m['s']/32767); t=A[name+'.t'].astype(np.float32)*(m['u']/32767); mid=A[name+'.m'].reshape(-1); I=A[name+'.i'].reshape(-1,3).astype(np.int32); I=I[(I[:,0]!=I[:,1])&(I[:,1]!=I[:,2])&(I[:,0]!=I[:,2])]      # rounding can fold a sliver onto itself, and Blender crashes on those
    P=np.stack([q[:,0],-q[:,2],q[:,1]],1); me=bpy.data.meshes.new('PROP_'+name); me.vertices.add(len(P)); me.vertices.foreach_set('co',P.ravel()); me.loops.add(I.size); me.loops.foreach_set('vertex_index',I.ravel()); me.polygons.add(len(I)); me.polygons.foreach_set('loop_start',np.arange(0,I.size,3,dtype=np.int32))
    uv=me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv',t[I.ravel()].ravel()); ids=np.unique(mid); byid={d['id']:n for n,d in MT.TABLE.items()}
    for k in ids: me.materials.append(MT.mat(byid[int(k)]))
    me.polygons.foreach_set('material_index',np.searchsorted(ids,mid[I[:,0]]).astype(np.int32)); me.update(calc_edges=True)
    n=A[name+'.n'].astype(np.float32)/127; N=np.stack([n[:,0],-n[:,2],n[:,1]],1); me.polygons.foreach_set('use_smooth',[True]*len(I)); me.normals_split_custom_set_from_vertices(N.tolist())
    o=bpy.data.objects.new('SRC_'+name,me); bpy.context.scene.collection.objects.link(o); return o
