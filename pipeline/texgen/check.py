"""Looking at the results: seam test, 6x6 repeat, statistics, and Cycles renders through the same material factory the props use."""
import json, math, os
import numpy as np
from PIL import Image
from . import core as T, webp as W

HERE = os.path.dirname(os.path.abspath(__file__)); TABLE = json.load(open(os.path.join(os.path.dirname(HERE), 'materials.json')))['materials']
SHOW = dict(wood=('wood_walnut', 'wood_oak'), stone=('stone_white', 'stone_dark'), white=('laminate_white', 'laminate_dark'), steel=('steel', 'steel_dark'), paint=('paint_white', 'paint_blue'),
            plaster=('plaster_white', 'plaster_dark'), leather=('leather_black', 'leather_tan'), plastic=('plastic_black', 'plastic_grey'), rubber=('rubber_black', 'rubber_grey'),
            ceramic=('ceramic_white', 'ceramic_dark'), fabric=('fabric_navy', 'fabric_tan'), velvet=('velvet_red', 'velvet_blue'), paper=('paper', 'cardboard'))
def load(name, folder):
    a = np.asarray(Image.open(os.path.join(folder, name + '_a.webp')).convert('RGB'), np.float32) / 255; n = np.asarray(Image.open(os.path.join(folder, name + '_n.webp')).convert('RGB'), np.float32) / 255
    return a, n
def save(a, path, quality=None): Image.fromarray(np.clip(np.round(a * 255), 0, 255).astype(np.uint8)).save(path)

def seam_score(im):
    """Mean step across the wrap edge divided by the mean step between ordinary neighbours: 1 means the edge cannot be told apart."""
    im = im.astype(np.float32); dx = np.abs(im - np.roll(im, 1, 1)).mean((0, 2)); dy = np.abs(im - np.roll(im, 1, 0)).mean((1, 2))
    return dx[0] / dx[1:].mean(), dy[0] / dy[1:].mean()

def sheets(names, folder, out):
    """<name>_seam.png: albedo, normal and roughness rolled by half a tile, so the old edges form a cross in the middle. <name>_6x6.png: the repeat."""
    os.makedirs(out, exist_ok=True)
    for name in names:
        if name == 'wear':                                                                        # three masks side by side
            m = np.asarray(Image.open(os.path.join(folder, 'wear.webp')).convert('RGB'), np.float32) / 255; N = m.shape[0]; h = N // 2; q = N // 4; r = np.roll(m, (h, h), (0, 1)); split = lambda x: np.hstack([np.repeat(x[..., i:i + 1], 3, 2) for i in range(3)])
            save(split(r[q:-q, q:-q]) ** .7, os.path.join(out, 'wear_seam.png')); save(split(np.tile(T.shrink(m, N // 128), (4, 4, 1))) ** .7, os.path.join(out, 'wear_6x6.png'))
            print(f'  wear           {N}px mean {m.mean((0, 1)).round(3)} p99 {np.percentile(m, 99, (0, 1)).round(2)} max {m.max((0, 1)).round(2)} | seam {[round(float(x), 2) for x in seam_score(m)]}', flush=True); continue
        a, n = load(name, folder); N = a.shape[0]; h = N // 2; lin = T.linear(a); xy = n[..., :2] * 2 - 1
        roll = [np.roll(x, (h, h), (0, 1)) for x in (a, n, np.repeat(n[..., 2:], 3, 2))]; q = N // 4; save(np.hstack([r[q:-q, q:-q] for r in roll]), os.path.join(out, name + '_seam.png'))
        t = T.shrink(T.linear(a), N // 256); save(T.srgb(np.tile(t, (6, 6, 1))), os.path.join(out, name + '_6x6.png'))
        sa, sn = seam_score(a), seam_score(n); r = n[..., 2]
        print(f'  {name:14s} {N}px albedo mean {lin.mean((0, 1)).round(3)} std {T.lum(lin).std():.3f} max {lin.max():.2f} | rough mean {r.mean():.3f} p1 {np.percentile(r, 1):.2f} p99 {np.percentile(r, 99):.2f} | normal tilt rms {math.degrees(math.asin(min(1, math.sqrt((xy ** 2).sum(2).mean())))):.1f} deg, p99 {math.degrees(math.asin(min(1, np.percentile(np.hypot(*np.moveaxis(xy, 2, 0)), 99)))):.0f} deg | seam a {sa[0]:.2f}/{sa[1]:.2f} n {sn[0]:.2f}/{sn[1]:.2f}', flush=True)

def _hall(mat, eye, target, lens, res, path, samples, things=(), exposure=0.0):
    """A stretch of concourse: two continuous tube lines at 5 m, dark blue night beyond, floor (or ceiling) in the material under test.
    things: callables that add objects to the scene."""
    import bpy
    from kit import core as K, materials as MT
    from mathutils import Vector
    sc = bpy.context.scene; ceiling = MT.TABLE[MT.base(mat)]['tex'] == 'acoustic'
    K.floor_quad(-8, -6, 40, 6, 0, 'terrazzo' if ceiling else mat); K.floor_quad(-8, -6, 40, 6, 3.0 if ceiling else 5.02, mat if ceiling else 'plaster_white', down=True)
    for s in (-1, 1): K.from_data([(-8, s * 6, 0), (40, s * 6, 0), (40, s * 6, 5), (-8, s * 6, 5)], [[0, 1, 2, 3][::-s]], 'plaster_grey', smooth=False)
    z = 2.96 if ceiling else 4.96
    for y in (-2.2, 2.2):
        for i in range(16):
            K.box((2.9, .045, .045), (-6.5 + 3 * i, y, z), 'em_tube')
            l = bpy.data.lights.new('l', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = 2.9, .12; l.energy = 20 if ceiling else 36; l.color = (.90, 1, .93); o = bpy.data.objects.new('l', l); o.location = (-6.5 + 3 * i, y, z - .06); o.visible_camera = o.visible_glossy = False; sc.collection.objects.link(o)
    for f in things: f()
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.010, .014, .022, 1)
    cam = bpy.data.cameras.new('c'); cam.lens = lens; cam.clip_start = .02; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); co.location = eye
    co.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler(); sc.camera = co; R = sc.render; R.engine = 'CYCLES'; R.threads_mode = 'FIXED'; R.threads = 2
    R.resolution_x, R.resolution_y = res; R.filepath = path; R.image_settings.file_format = 'PNG'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 5
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = exposure; bpy.ops.render.render(write_still=True)

def _ball(mat, r, at):
    from kit import core as K
    return lambda: K.lathe([(r * math.cos(t), r * math.sin(t)) for t in np.linspace(-math.pi / 2, math.pi / 2, 65)], mat, 128, loc=at, sharp=180)

def renders(names, folder, out, samples=24, views=('board',)):
    """views: 'sphere' and 'floor' (or ceiling, at a grazing angle) fill a picture each, 'close' looks down at one's feet, 'board' puts
    three materials side by side, a strip of floor running away from the camera with a ball resting on it, and 'macro' does the same
    at arm's length, which is how far away one sees a seat, a suitcase or a handrail."""
    from kit import core as K, materials as MT
    os.makedirs(out, exist_ok=True); MT.TEX = os.path.abspath(folder); mats = [m for n in names for m in SHOW.get(n, (n,))]
    def shot(name, *a, **k): K.reset(); p = os.path.join(out, name + '.png'); _hall(*a, path=p, samples=samples, **k); print('  rendered', p, flush=True)
    for v in views:
        if v in ('board', 'macro'):
            k, far, r, eye, target, lens = dict(board=(1.02, 14, .30, (0, 0, 1.30), (2.9, 0, .20), 25), macro=(.25, 2.2, .075, (-.34, 0, .50), (.30, 0, .035), 36))[v]
            for i in range(0, len(mats), 3):
                row = mats[i:i + 3]; y = lambda j: (1 - j) * k                                           # left to right as seen by the camera, which looks along +x
                strips = [lambda j=j, m=m: K.floor_quad(-.3, y(j) - k * .49, far, y(j) + k * .49, .012, m) for j, m in enumerate(row)]; balls = [_ball(m, r, (2.75 if v == 'board' else .33, y(j) * .98, r + .012)) for j, m in enumerate(row)]
                shot(v + '_' + '_'.join(row), 'concrete', eye, target, lens, (720, 520), things=strips + balls)
        else:
            for m in mats:
                up = MT.TABLE[m]['tex'] == 'acoustic'
                if v == 'sphere': shot(f'{m}_sphere', m, (0, -1.15, 1.5), (0.0, .6, 1.38), 50, (480, 480), things=[_ball(m, .42, (0, .6, 1.38))])
                elif v == 'floor': shot(f'{m}_floor', m, (0, .55, 1.62), (6, .1, 1.95 if up else .85), 26, (660, 440))
                elif v == 'close': shot(f'{m}_close', m, (0, .3, 1.62), (1.25, .2, 3.0 if up else 0), 35, (720, 540))
