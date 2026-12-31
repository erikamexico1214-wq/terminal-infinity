"""TPAK: a tiny binary container (JSON header + typed arrays, gzipped). Reader: src/core/tpak.js
Integer arrays are stored delta-coded per component with split byte planes, which roughly halves gzip size."""
import json, struct, gzip, numpy as np
_T = {'float32':'f32','int16':'i16','uint16':'u16','int8':'i8','uint8':'u8','uint32':'u32','float16':'f16'}
def _filter(a):
    """component-major, delta (mod 2^bits), then low..high byte planes"""
    b = a.reshape(a.shape[0], -1).T.copy(); u = b.view({1:np.uint8,2:np.uint16,4:np.uint32}[b.dtype.itemsize])
    d = u.copy(); d[:,1:] = u[:,1:] - u[:,:-1]
    raw = d.reshape(-1).view(np.uint8).reshape(-1, b.dtype.itemsize)
    return raw.T.tobytes()
def write(path, meta, arrays, level=9):
    head = {'meta':meta,'arrays':{}}; blobs = []; off = 0
    for name, a in arrays.items():
        a = np.ascontiguousarray(a); t = _T[a.dtype.name]; c = 1 if a.ndim == 1 else int(np.prod(a.shape[1:]))
        filt = a.dtype.kind in 'iu' and a.shape[0] > 1
        raw = _filter(a) if filt else a.tobytes()
        head['arrays'][name] = {'t':t,'c':c,'n':int(a.shape[0]),'o':off,'f':1 if filt else 0}
        pad = (-len(raw)) % 4; blobs.append(raw + b'\0'*pad); off += len(raw)+pad
    h = json.dumps(head, separators=(',',':'), ensure_ascii=False).encode(); h += b' ' * ((-len(h)-8) % 4)
    data = b'TPK1' + struct.pack('<I', len(h)) + h + b''.join(blobs)
    with open(path,'wb') as f: f.write(gzip.compress(data, level, mtime=0))
    return len(data)
def read(path):
    d = open(path,'rb').read(); d = gzip.decompress(d) if d[:2]==b'\x1f\x8b' else d
    n = struct.unpack('<I', d[4:8])[0]; head = json.loads(d[8:8+n]); base = 8+n; out = {}
    inv = {v:k for k,v in _T.items()}
    for k,h in head['arrays'].items():
        dt = np.dtype(inv[h['t']]); cnt = h['n']*h['c']; raw = np.frombuffer(d, np.uint8, cnt*dt.itemsize, base+h['o'])
        if h['f']:
            u = raw.reshape(dt.itemsize, cnt).T.copy().reshape(-1).view({1:np.uint8,2:np.uint16,4:np.uint32}[dt.itemsize]).reshape(h['c'], h['n'])
            a = np.cumsum(u, axis=1, dtype=u.dtype).T.copy().reshape(-1).view(dt)
        else: a = raw.copy().view(dt)
        out[k] = a.reshape(h['n'], h['c']) if h['c']>1 else a
    return head['meta'], out
if __name__ == '__main__':
    import os, tempfile
    r = np.random.default_rng(0); p = tempfile.mktemp()
    A = dict(p=(r.integers(-30000,30000,(500,3))).astype(np.int16), i=np.arange(900,dtype=np.uint32), f=r.random((7,2)).astype(np.float32), b=r.integers(0,255,(33,4)).astype(np.uint8))
    write(p, {'x':'∞'}, A); m,B = read(p); assert m=={'x':'∞'} and all((A[k]==B[k]).all() for k in A); print('tpak ok', os.path.getsize(p))
