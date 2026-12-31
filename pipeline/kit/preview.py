"""Cheap Cycles previews so every asset can be LOOKED AT before it ships."""
import bpy, math, os
from mathutils import Vector
from . import core as K, materials as MT
def _area(loc,size,energy,color,target=None,rot=None):
    l=bpy.data.lights.new('l','AREA'); l.shape='RECTANGLE'; l.size,l.size_y=size; l.energy=energy; l.color=color; o=bpy.data.objects.new('l',l); o.location=loc
    if target is not None: o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    if rot: o.rotation_euler=[math.radians(a) for a in rot]
    bpy.context.scene.collection.objects.link(o); return o
def render(path, objs=None, az=-35, el=18, dist=None, target=None, lens=50, res=(720,540), samples=32, env='terminal', threads=2, exposure=0.0, zoom=1.0, floor=True, eye=None):
    """az/el in degrees (az 0 looks at the front, i.e. from -Y). env: 'terminal' (overhead fluorescents, dark) or 'studio' (soft, bright).
    eye=(x,y,z) with target=(x,y,z) overrides the orbit camera."""
    sc=bpy.context.scene; objs=objs or [o for o in sc.objects if o.type=='MESH']; lo=Vector((1e9,)*3); hi=-lo
    for o in objs:
        for c in o.bound_box: 
            w=o.matrix_world@Vector(c); lo=Vector(map(min,lo,w)); hi=Vector(map(max,hi,w))
    c=Vector(target) if target else (lo+hi)/2; rad=(hi-lo).length/2; tmp=[]
    if floor: f=K.floor_quad(-30,-30,30,30,min(0,lo.z)-.0005,'terrazzo',name='__floor'); tmp.append(f)
    if env=='terminal':
        for x in (-4.5,-1.5,1.5,4.5):
            for y in (-1.4,1.4): tmp.append(_area((c.x+x,c.y+y,max(hi.z+1.2,3.6)),(1.5,.16),70,(.92,1,.94),rot=(0,0,0)))
        bg,amb=(.012,.016,.022),1.0
    else:
        tmp+=[_area((c.x-rad*2.2,c.y-rad*2.4,c.z+rad*2.2),(rad*2,rad*2),90*rad*rad,(1,.97,.93),c),_area((c.x+rad*2.6,c.y-rad*1.2,c.z+rad*.8),(rad*1.6,rad*2.4),40*rad*rad,(.85,.92,1),c),_area((c.x,c.y+rad*2.6,c.z+rad*2),(rad*2,rad),50*rad*rad,(1,1,1),c)]
        bg,amb=(.18,.19,.2),1.0
    w=sc.world or bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; n=w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); n.inputs[0].default_value=(*bg,1); n.inputs[1].default_value=amb
    cam=bpy.data.cameras.new('cam'); cam.lens=lens; co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); tmp.append(co); cam.clip_start=.02
    if eye: co.location=eye
    else:
        d=dist or rad/math.sin(math.atan(18/lens*min(1,res[1]/res[0])))*1.04/zoom; a,e=math.radians(az),math.radians(el); co.location=c+Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*d
    co.rotation_euler=(c-co.location).to_track_quat('-Z','Y').to_euler(); sc.camera=co
    r=sc.render; r.engine='CYCLES'; r.threads_mode='FIXED'; r.threads=threads; r.resolution_x,r.resolution_y=res; r.image_settings.file_format='PNG'; r.filepath=os.path.abspath(path)
    sc.cycles.samples=samples; sc.cycles.use_denoising=True; sc.cycles.max_bounces=6; sc.view_settings.view_transform='AgX'; sc.view_settings.exposure=exposure
    os.makedirs(os.path.dirname(r.filepath),exist_ok=True); bpy.ops.render.render(write_still=True)
    for o in tmp:
        d_=o.data; t=o.type; bpy.data.objects.remove(o,do_unlink=True)
        if t=='MESH': bpy.data.meshes.remove(d_)
    return r.filepath
