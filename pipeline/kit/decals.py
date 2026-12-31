"""The shared 1024px decal atlas (material `decal`, or `decal_emit` for self-lit artwork) is split into four 512px
quadrants so that contributors never collide. Paint pipeline/decals/<quadrant>.png (512x512, sRGB) and optionally
<quadrant>_r.png (512x512 grey roughness), then run  blpy pipeline/kit/decals.py  to rebuild assets/tex/decals_{a,n}.webp."""
import os
QUADS={'small':(0,1),'equip':(1,1),'outside':(0,0),'arch':(1,0)}          # (column,row) with row 1 = top half
ROOT=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def duv(quad,x0,y0,x1,y1):
    """Pixel rectangle inside a quadrant (origin top-left, y down) -> (u0,v0,u1,v1) for core.uv_rect / core.quad(uv=...)."""
    c,r=QUADS[quad]; return ((c*512+x0)/1024,(r*512+512-y1)/1024,(c*512+x1)/1024,(r*512+512-y0)/1024)
def build():
    import numpy as np; from PIL import Image
    d=os.path.join(ROOT,'pipeline','decals'); A=np.full((1024,1024,3),128,np.uint8); R=np.full((1024,1024),115,np.uint8)
    for q,(c,r) in QUADS.items():
        y=0 if r==1 else 512; x=c*512; p=os.path.join(d,q+'.png')
        if os.path.exists(p): A[y:y+512,x:x+512]=np.asarray(Image.open(p).convert('RGB').resize((512,512)))
        p=os.path.join(d,q+'_r.png')
        if os.path.exists(p): R[y:y+512,x:x+512]=np.asarray(Image.open(p).convert('L').resize((512,512)))
    t=os.path.join(ROOT,'assets','tex'); os.makedirs(t,exist_ok=True); Image.fromarray(A).save(t+'/decals_a.webp',quality=88,method=6)
    Image.fromarray(np.stack([np.full_like(R,128),np.full_like(R,128),R],2)).save(t+'/decals_n.webp',quality=80,method=6); print('decals atlas rebuilt')
if __name__=='__main__': build()
