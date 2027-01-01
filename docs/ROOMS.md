# Building a room (terminal module)

Read `docs/SPEC.md` first. A room is one 24 × 24 m cell of the endless building (Blender axes: x along the concourse, y across it, z up;
three.js: x, y up, z = −y_blender). It has a static part, light-baked offline, and may have a small runtime part for things that move.

## Static part: `pipeline/modules/<name>.py`

`build()` returns a `kit.module.Module`. Study `pipeline/modules/gate_a.py`, `pipeline/kit/arch.py` (shared architecture; import as `A`) and `pipeline/kit/module.py`.

| call | for | light |
|---|---|---|
| `m.add(obj, dens)` | big surfaces, large built-in furniture | light map (dens 1 = floor quality, .3 = unimportant) |
| `m.detail(obj)` | trims, mullions, fittings, rails, small built-in parts | per vertex |
| `m.put(prop, (x,y,z), rot_deg, group=0)` | anything from the prop library (`kit/proplib.py`: `PL.names()`, `PL.size(name)`) | per vertex |
| `m.window(obj)` | glass panes (single faces, UV in metres) | glass shader |
| `m.light(group, loc, (w,h), watts, colour, rot)` | rectangular lamps, pointing down before rotation | |
| `m.block(x0,y0,x1,y1)` | invisible obstacle for the walker | |
| `m.anchor(type, loc, r_deg, **data)` | named points for the runtime; r = 0 faces −y (= +z in three.js) | |

**Boundary contract.** Cells are placed next to any other cell, so at x = ±12 the cross-section must be the standard one: walkway |y| ≤ 4.5 under a 5.0 m ceiling,
side bays to |y| = 12 under 3.5 m, the portal from `A.frames(m)`. If your side bays are enclosed rooms, close them at both borders with walls whose outer faces look
right from the neighbouring gate (`A.wall_cross`). A clear path at least 3 m wide must lead from x = −12 to x = +12. Nothing may stick out of the cell.
Call `A.neighbours(m)` always and `A.outside_glow(m)` when there are windows.

**Light groups.** `own` = ordinary tubes: the runtime dims, flickers and tints them. `flick` = one or two failing fittings. `accent` = signs, shops, lamps, screens, daylight: stays on.
`special` = light from a crystal or the Machine (white; the engine colours it). Emissive materials belong to a group too (see `materials.json`, `emit`), but the light they cast on the room should come from
`m.light` rectangles in front of them (cleaner bakes). Landmark rooms run their tubes low, so let `accent` carry the mood. A white wall under normal tubes ends up ≈ .6–.9 radiance.

**Dressing groups.** `group=0` is always there. Groups 1, 2, 3 are optional sets of abandoned things that the engine switches on per cell, so the same room never looks identical twice. Every set must make sense on its own and must not block the path.

**Anchors the engine understands.** Signs: `gate`, `way`, `fids`, `ad_v` (1.2 × 1.8), `ad_h` (3.0 × 1.5), `exit`, `notice`, `lane`, `carousel`, `kiosk`, `plan` with `w`, `h`, optional `n`, `two=True` (see the header of `src/world/signs.js`);
people: `stand` (r = where they face; optional `look='window'|'board'|'wall'|'shelf'`), `queue` (first position, r = direction the queue faces, `n` places). Seats are found automatically from seat props. Rooms with machinery of their own add special anchors, which their runtime part reads.

**After the bake.** Map stands and check-in machines were put up when the rooms had long been baked: `src/world/extras.js` lists props and anchors per module, and they are
added when a module loads, in dressing group 7, which a hall has or has not (`World.infoAt`). They take their light from the probe grid, and have mirror image, contact shadow
and collision like the other groups. `node test/unit/extras.test.mjs` checks that they stand on nothing and in nobody's way.

**Budgets.** shell ≤ 7k triangles, detail ≤ 28k, props ≤ 110k at full detail. `lm=1024`.

## Preview loop

```
python pipeline/build_module.py NAME --fast      # 384 px, 8 samples + denoiser: good enough to judge layout and light
node tools/shot.mjs "test/slice.html?mods=gate_a,NAME" --eval "show('NAME',[ex,ey,ez],[tx,ty,tz])" --out .cache/a.png --size 960x540 --timeout 200
```
`show()` takes positions in the module's own **three.js** coordinates (x, height, −y_blender) and may be repeated with more `--out` in one call. This is the real engine with real reflections, haze and film response: judge by these pictures.
Optional path-traced reference: `build_module.py NAME --ref DIR --view 0` (slow; the views come from `m.extra['views']`). Final bakes: `pipeline/bake_all.sh final NAME`, which also cleans the light maps.

## Runtime part, for rooms where something moves: `src/world/rooms/<name>.js`

```js
export default class Room {
  constructor({ lib, shared, world, audio, renderer }) {}   // build meshes once; audio may be null in tests
  attach(cell) {}                                           // the room is now visible: add this.group to world.group, position things with cell.def.anchors and world.toWorld(cell, lx, lz, out)
  detach() {}                                               // remove from the scene, stop sounds, keep resources
  update(dt, t, { player, camera, taken, stage, reduceFlashing }) {}   // player = Vector3 on the floor; taken = this room's crystal is gone
  crystalPose(t, out) {}                                    // rooms with a moving crystal: write world position to out.pos, optional out.quat; return false if hidden
  get interactables() {}                                    // [{ pos: Vector3 (world), radius: metres, verb: 'Run the belt', enabled: bool, act() }]
  dispose() {}
}
```
Moving props use `DynamicProp` from `src/world/dynamic.js` (same surface shader, reflections, mirror image and contact shadow; call `relight(world)` in `update`; `mat.uniforms.uUvOff` scrolls belts, `uEmitScale` dims emission). Screens and displays: canvas textures in a small `ShaderMaterial`
that outputs linear HDR radiance with `alpha = distance to camera`, on `LAYER.WORLD` and a twin on `LAYER.MIRROR` (`src/render/pipeline.js`). At most 8 draw calls per room in the main view. Nothing allocates per frame. Honour `reduceFlashing`.
Each has a test page of its own, `test/room-<name>.html`, built like `test/slice.html`.
