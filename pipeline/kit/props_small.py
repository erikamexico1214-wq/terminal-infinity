"""Small and medium instanced props: seating, luggage, stanchions, counters, clutter, fixtures."""
import math
from . import core as K
from .registry import prop

@prop('stanchion_velvet', lod=.3)
def stanchion_velvet():
    """Brass museum post, 0.98 m; rope hooks at z=0.90 on +/-X."""
    base=K.lathe([(0,0),(.165,0),(.17,.006),(.17,.016),(.16,.026),(.10,.040),(.045,.052),(.030,.075),(.0255,.10)],'brass',40)
    post=K.lathe([(.0255,.10),(.0255,.875),(.034,.880),(.034,.925),(.0255,.930),(.0255,.942),(.030,.948),(.034,.962),(.030,.976),(.018,.984),(0,.986)],'brass',24)
    rings=[K.tube([(s*.034,0,.902),(s*.055,0,.902)],.006,'brass',8) for s in (-1,1)]
    return K.join([base,post,*rings])
