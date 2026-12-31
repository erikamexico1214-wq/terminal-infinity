"""What the home has that the Machine only sells one of: the key lying down, the other slipper. And the hands of the kitchen clock,
which the engine turns (pivot at the origin, pointing up, face towards -Y)."""
from . import core as K, hero as H
from .registry import prop

def ground(o):
    K.xform(o, (0, 0, -min(v.co.z for v in o.data.vertices))); return o
@prop('home_key', lod=1, ao=.12, solid=False, lib='home')
def home_key():
    """House key on its red tag, dropped flat."""
    return ground(K.xform(H.key_tag(1, seed=3), rot=(-80, 0, 0)))
@prop('home_slipper', lod=1, ao=.25, solid=False, lib='home')
def home_slipper():
    """The one that belongs to machine_item_4."""
    return H.slipper('tartan_b', .94, right_foot=True, seed=3)
def hand(length, tail, w0, w1, y, mat):
    return K.xform(K.extrude([(-w0/2, -tail), (w0/2, -tail), (w1/2, length), (-w1/2, length)], .0014, mat), (0, -y, 0), (90, 0, 0))
@prop('home_hand_h', lod=1, ground=False, solid=False, lib='home')
def home_hand_h(): return hand(.074, .018, .0105, .0075, .000, 'void_black')
@prop('home_hand_m', lod=1, ground=False, solid=False, lib='home')
def home_hand_m(): return hand(.110, .022, .0080, .0052, .0025, 'void_black')
@prop('home_hand_s', lod=1, ground=False, solid=False, lib='home')
def home_hand_s():
    return K.join([hand(.112, .030, .0024, .0016, .005, 'paint_red'), K.cyl(.0065, .0030, (0, -.0048, 0), 'paint_red', 14, rot=(90, 0, 0))])
