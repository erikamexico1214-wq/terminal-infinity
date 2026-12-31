"""A terminal module: one 24 m cell of the endless building.

Three classes of geometry, by how they are lit:
  shell   big surfaces and large furniture  -> light maps (m.add)
  detail  mullions, trims, fixtures, rails  -> per-vertex light from the probe grid + AO baked in place (m.detail)
  props   instances from the prop library   -> per-vertex light from the probe grid + the prop's own AO (m.put)
All three are present during the light bake, so everything shadows everything.

Module axes in Blender: x along the concourse, y across it, z up. (three.js z = -y.)
"""
import bpy, math, sys, os, importlib
import numpy as np
from mathutils import Vector, Matrix, Euler
from . import core as K, materials as MT, registry as R

class Module:
    def __init__(self, name, lm=1024, half=(12.0,12.0), height=5.2, axis='pier'):
        self.name=name; self.lm=lm; self.half=half; self.height=height; self.axis=axis
        self.shell=[]; self.details=[]; self.placed=[]; self.lights=[]; self.anchors=[]; self.glass=[]; self.ghost=[]; self.blockers=[]; self.extra={}; self.spec_env=(0,0,1.7)
    # --- geometry
    def add(self, o, dens=1.0):
        """Light-mapped geometry. dens = relative light-map resolution (1 = floor quality)."""
        for x in (o if isinstance(o,(list,tuple)) else [o]):
            if x: x['dens']=float(dens); self.shell.append(x)
        return o
    def detail(self, o):
        for x in (o if isinstance(o,(list,tuple)) else [o]):
            if x: self.details.append(x)
        return o
    def put(self, prop, loc, rot=0.0, group=0, scale=1.0, tint=None):
        """Place a library prop. rot = degrees around z. group 0 = always there; 1,2,3 = optional dressing the runtime toggles per cell."""
        if prop not in R.PROPS:
            if os.environ.get('STRICT_PROPS'): raise KeyError(f'prop "{prop}" is not registered')
            print('WARNING: prop not registered yet, skipped:',prop); return None
        self.placed.append(dict(prop=prop,loc=tuple(map(float,loc)),rot=float(rot),group=int(group),scale=float(scale),tint=tint)); return self.placed[-1]
    def ghost_add(self, o):
        """Only present during baking (neighbouring cells, outside bounce cards)."""
        for x in (o if isinstance(o,(list,tuple)) else [o]):
            if x: self.ghost.append(x)
    def window(self, o):
        """Glass panes: exported separately, invisible to the bake."""
        for x in (o if isinstance(o,(list,tuple)) else [o]): self.glass.append(x)
        return o
    def block(self, x0,y0,x1,y1):
        """Invisible obstacle for walking (e.g. railings you could squeeze through)."""
        self.blockers.append((min(x0,x1),min(y0,y1),max(x0,x1),max(y0,y1)))
    # --- light and markers
    def light(self, group, loc, size, power, color=(.90,1.0,.93), rot=(0,0,0), spread=180):
        """Rectangular area light pointing down (-z) before rotation (degrees). power in watts. group: own|flick|accent|special|flash|left|right"""
        self.lights.append(dict(group=group,loc=tuple(loc),size=tuple(size),power=float(power),color=tuple(color),rot=tuple(rot),spread=spread))
    def anchor(self, t, loc, r=0.0, **kw):
        """Named point for the runtime. r = degrees around z in Blender; 0 means 'faces -y' (= +z in three.js)."""
        self.anchors.append(dict(t=t,p=[round(float(loc[0]),4),round(float(loc[2]),4),round(-float(loc[1]),4)],r=round(math.radians(r),5),**kw))

# ---------------------------------------------------------------- helpers used by the exporter
def instantiate(m):
    """Real mesh copies of all placed props (joined per prop build, cached), for baking and collision."""
    cache={}; out=[]
    for pl in m.placed:
        if pl['prop'] not in cache:
            src=R.PROPS[pl['prop']]['fn'](); src.hide_render=True; src.name='SRC_'+pl['prop']; cache[pl['prop']]=src
        o=bpy.data.objects.new('P_'+pl['prop'],cache[pl['prop']].data); bpy.context.scene.collection.objects.link(o)
        o.matrix_world=Matrix.Translation(pl['loc'])@Euler((0,0,math.radians(pl['rot']))).to_matrix().to_4x4()@Matrix.Scale(pl['scale'],4); o['group']=pl['group']; out.append(o)
    for s in cache.values(): bpy.data.objects.remove(s)
    return out

def lightmap_uv(o, res, margin_px=2.5):
    """Second UV set: islands sized by world area x density, packed with a margin."""
    me=o.data; uv0=me.uv_layers.active.name; l=me.uv_layers.new(name='LM'); me.uv_layers.active=l
    bpy.context.view_layer.objects.active=o
    for x in bpy.context.selected_objects: x.select_set(False)
    o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=0,area_weight=0,correct_aspect=True,scale_to_bounds=False); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    # scale every face by its density around the origin: faces of one island share one source object, hence one density
    d=np.empty(len(me.polygons),np.float32); me.attributes['dens'].data.foreach_get('value',d); lt=np.empty(len(me.polygons),np.int32); me.polygons.foreach_get('loop_total',lt); dl=np.repeat(d,lt)
    uv=np.empty(len(me.loops)*2,np.float32); me.uv_layers['LM'].data.foreach_get('uv',uv); uv=uv.reshape(-1,2)*dl[:,None]; me.uv_layers['LM'].data.foreach_set('uv',uv.ravel())
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True,rotate_method='CARDINAL',scale=True,margin_method='FRACTION',margin=margin_px/res,shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
    me.uv_layers.active=me.uv_layers[uv0]; me.uv_layers[uv0].active_render=True

def world_area(o):
    return sum(p.area for p in o.data.polygons)
