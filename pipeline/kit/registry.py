"""Prop registry. A prop is a function returning ONE joined mesh object, origin on the floor at its footprint centre,
front facing -Y. Decorate with @prop('name', ...) and it is exported by pipeline/export_props.py."""
PROPS = {}
def prop(name, lod=0.28, ao=0.9, ground=True, solid=True, lib='props'):
    """lod: triangle ratio of the distant version (1 = reuse full mesh). ao: ambient-occlusion ray length in metres.
    ground: whether the floor occludes (False for ceiling/wall items). solid: blocks walking. lib: output pack name."""
    def deco(fn): PROPS[name] = dict(fn=fn, name=name, lod=lod, ao=ao, ground=ground, solid=solid, lib=lib); return fn
    return deco
