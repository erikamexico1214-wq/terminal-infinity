"""Blender material factory driven by pipeline/materials.json. Uses the generated textures when present
(assets/tex/<tex>_a.webp = albedo, <tex>_n.webp = normal.xy + roughness), else flat colour."""
import bpy, json, os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(os.path.dirname(HERE)); TEX=os.path.join(ROOT,'assets','tex')
_J=json.load(open(os.path.join(ROOT,'pipeline','materials.json'))); TABLE=_J['materials']; _cache={}; _img={}
FALLBACK=dict(terrazzo=(.55,.54,.50),terrazzo_dark=(.12,.12,.125),carpet_gate=(.09,.12,.15),carpet_lounge=(.13,.05,.07),acoustic=(.72,.72,.68),wood=(.42,.27,.16),stone=(.16,.16,.17),decals=(.5,.5,.5),hero=(.6,.6,.6),concrete=(.40,.39,.37),asphalt=(.045,.047,.05))
FROUGH=dict(terrazzo=.22,terrazzo_dark=.2,carpet_gate=.95,carpet_lounge=.95,acoustic=.95,wood=.4,stone=.2,steel=.34,paint=.5,plaster=.85,leather=.45,plastic=.55,rubber=.7,ceramic=.15,fabric=.9,perforated=.5,concrete=.85,velvet=.9,asphalt=.6,paper=.8,white=.5,decals=.5,hero=.4)
def clear(): _cache.clear(); _img.clear()
def base(n): return n.split('.')[0]
def _image(path, cs):
    k=(path,cs)
    if k not in _img:
        im=bpy.data.images.load(path); im.colorspace_settings.name=cs; _img[k]=im
    return _img[k]
def mat(name):
    if name not in TABLE: raise KeyError(f'unknown material "{name}" - use one from pipeline/materials.json')
    m=_cache.get(name)
    try:
        if m and m.name: return m
    except ReferenceError: pass
    d=TABLE[name]; m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); N=nt.nodes.new; L=nt.links.new
    out=N('ShaderNodeOutputMaterial'); b=N('ShaderNodeBsdfPrincipled'); t=d['tex']; t0=d['tint']; pa,pn=(os.path.join(TEX,f'{t}_{s}.webp') for s in 'an')
    vec=None
    if os.path.exists(pa):
        tc=N('ShaderNodeTexCoord'); mp=N('ShaderNodeMapping'); s=1/d['tile'] if d['tile'] else 1; mp.inputs['Scale'].default_value=(s,s,s); L(tc.outputs['UV'],mp.inputs[0]); vec=mp.outputs[0]
        a=N('ShaderNodeTexImage'); a.image=_image(pa,'sRGB'); L(vec,a.inputs[0]); mx=N('ShaderNodeVectorMath'); mx.operation='MULTIPLY'; L(a.outputs[0],mx.inputs[0]); mx.inputs[1].default_value=t0; col=mx.outputs[0]
    else:
        f=FALLBACK.get(t,(1,1,1)); col=None; b.inputs['Base Color'].default_value=(*[min(1,x*y) for x,y in zip(f,t0)],1)
    if col is not None: L(col,b.inputs['Base Color'])
    rs,rb=d['rough']
    if os.path.exists(pn) and vec is not None:
        n=N('ShaderNodeTexImage'); n.image=_image(pn,'Non-Color'); L(vec,n.inputs[0]); sp=N('ShaderNodeSeparateColor'); L(n.outputs[0],sp.inputs[0])
        r=N('ShaderNodeMath'); r.operation='MULTIPLY_ADD'; L(sp.outputs[2],r.inputs[0]); r.inputs[1].default_value=rs; r.inputs[2].default_value=rb; L(r.outputs[0],b.inputs['Roughness'])
        if d['nrm']>0:
            cb=N('ShaderNodeCombineColor'); L(sp.outputs[0],cb.inputs[0]); L(sp.outputs[1],cb.inputs[1]); cb.inputs[2].default_value=1.0
            nm=N('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value=d['nrm']; L(cb.outputs[0],nm.inputs['Color']); L(nm.outputs[0],b.inputs['Normal'])
    else: b.inputs['Roughness'].default_value=min(1,max(.02,FROUGH.get(t,.5)*rs+rb))
    b.inputs['Metallic'].default_value=d['metal']
    if d['glass']: b.inputs['Transmission Weight'].default_value=.85; b.inputs['Roughness'].default_value=.02; b.inputs['Base Color'].default_value=(*[min(1,x*1.6) for x in t0],1)
    if d['emit']:
        r,g,bl,s,_=d['emit']
        if col is not None and t in ('decals','hero'): L(col,b.inputs['Emission Color'])
        else: b.inputs['Emission Color'].default_value=(r,g,bl,1)
        b.inputs['Emission Strength'].default_value=s
    L(b.outputs[0],out.inputs[0]); _cache[name]=m; return m
def set_groups(active=None):
    """Only emitters whose group is in `active` glow (None = all). Used by the light-group bakes."""
    for name,m in _cache.items():
        d=TABLE[name]
        if d['emit']: m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value=d['emit'][3] if active is None or d['emit'][4] in active else 0

_mean={}
def mean_albedo(name):
    """Average linear albedo of a material (texture mean x tint)."""
    d=TABLE[name]; t=d['tex']
    if t not in _mean:
        p=os.path.join(TEX,t+'_a.webp')
        if os.path.exists(p):
            import numpy as np; from PIL import Image
            a=np.asarray(Image.open(p).convert('RGB').resize((64,64),Image.BOX),np.float32)/255; a=np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4); _mean[t]=tuple(a.reshape(-1,3).mean(0).tolist())
        else: _mean[t]=FALLBACK.get(t,(1,1,1))
    return tuple(min(.92,x*y) for x,y in zip(_mean[t],d['tint']))
def bake_mode(mono=False, emit_groups=(), channel=None):
    """Turn every material into a flat diffuse surface with its average colour: light maps store irradiance, and
    gloss would only add noise. mono removes hue so that R,G,B can carry three independent light groups."""
    for name,m in _cache.items():
        d=TABLE[name]; nt=m.node_tree; b=nt.nodes['Principled BSDF']
        for s in ('Base Color','Roughness','Normal','Emission Color'):
            for l in list(b.inputs[s].links): nt.links.remove(l)
        c=mean_albedo(name)
        if d['glass']: c=tuple(x*.5 for x in c)
        if mono: y=.2126*c[0]+.7152*c[1]+.0722*c[2]; c=(y,y,y)
        b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=1; b.inputs['Metallic'].default_value=0; b.inputs['Transmission Weight'].default_value=0; b.inputs['Specular IOR Level'].default_value=0
        if d['emit']:
            on=d['emit'][4] in emit_groups; e=d['emit'][:3]
            if channel is not None: e=tuple(1.0 if i==channel else 0.0 for i in range(3))
            elif d['tex'] in ('decals','hero'): e=mean_albedo(name)
            b.inputs['Emission Color'].default_value=(*e,1); b.inputs['Emission Strength'].default_value=d['emit'][3] if on else 0
