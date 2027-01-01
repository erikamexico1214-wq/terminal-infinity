# TERMINAL ∞ — creative and technical spec

A first-person liminal exploration game in the browser. You are awake in an endless international airport at 3:14 AM.
Find five Forbidden Crystals, feed them to one impossible vending machine, step through what opens, go home.

Every room, prop, sound and line of text follows this page. `docs/ROOMS.md` explains how a room is built, `docs/PROPS.md` lists the prop library, `docs/THINGS.md` is about the map and the things one can use.

---

## 1. Creative direction

**The feeling.** 3:14 AM, sleepless, jet-lagged. Nothing chases you. Nothing jumps. The dread comes from the place being *almost* right:
an airport remembered by someone who has only heard airports described. Restraint is everything — one wrong detail per view, played straight.

**The look.** A real late-1990s/2000s hub airport photographed handheld at night on fast film. Long one-point perspectives. Drop ceilings, linear
fluorescents, glossy terrazzo carrying long vertical reflections, patterned carpet, black sling seating, brushed-steel columns, yellow
wayfinding. Cool green-white tubes against blue-black rain; sodium amber far out on the apron. Warm light is *rare* and therefore means
something: the lounge lamps, the shelves of the duty-free, and above all the Machine.

**Materiality.** Every surface has been used by forty million people: scuffs at trolley height, lifted laminate edges, fingerprints at hand
height on glass, coffee rings, worn leather piping, dust on top of things nobody looks at. Never pristine, never grimy-horror.

**The travellers.** Ordinary people with bags and coats, treated with dignity — normal faces, normal clothes, no gore, no monsters.
What is wrong is only *behaviour*: they drift with no destination, stand still in front of blank boards, stop dead mid-stride when you are not
looking straight at them, and turn their heads slightly too late to be coincidence.

**Voice.** Announcements and signs are bureaucratic, polite and calm. They are never "spooky". They are slightly too personal.
> "Passenger… would the last passenger please continue to look for the gate."
> "It is now three fourteen. It is now three fourteen."

**The five crystals** (id, name, colour as linear RGB, place, motion, sound)

| id | name | colour | where | how it moves |
|---|---|---|---|---|
| 0 | ARRIVAL | cyan-ice `(.18,.85,1.0)` | Baggage claim: riding the carousel in an open, otherwise empty suitcase | circulates on the belt, slow axial spin |
| 1 | DUTY | crimson `(1.0,.10,.12)` | Duty-free: among the perfume bottles behind a half-lowered shutter (crouch to get in) | heartbeat pulse, double-beat |
| 2 | LAYOVER | amber `(1.0,.55,.12)` | The Meridian Lounge: above the open lid of a piano that plays itself | slow orbit and bob, like something breathing |
| 3 | SCREENING | violet `(.55,.20,1.0)` | Security: inside the X-ray tunnel; visible on the monitor as a shape that is not a crystal | stutters in time, holding and jumping |
| 4 | DEPARTURE | viridian `(.15,1.0,.45)` | Gate ∞: at the far end of the jet bridge, where there is no aircraft | spins backwards while rain falls upward around it |

**The Machine.** An ivory-enamel vending machine from the 1980s, alone in the middle of a rotunda, glowing warm in a cold building.
Everything it sells is something you would only have at home: a chipped mug, a house key, a night-light, a slipper, a carton of milk.
Every price is one ◆. Its display says `0/5`.

**Guidance is diegetic.** Motionless travellers all face the nearest uncollected crystal. The ceiling tubes carry a faint pulse of its colour that
runs *towards* it. After the first pickup the yellow overhead signs gain a line pointing back to the Machine, correct at every junction.
Maps can be taken from the yellow stands and carried, and much of what lies about knows where something is (`docs/THINGS.md`).

**There are two ways out.** The five can be paid into the Machine, and one goes home. Or they can be sold, which is forbidden: `docs/PART2.md`.

---

## 2. World metrics

- Units are metres and seconds. **Runtime (three.js): x along a concourse, y up, z across it.** Blender: z up, and export maps
  `(x, y, z)_blender → (x, z, −y)_three`. Prop fronts face −Y in Blender, which is **+Z in three.js**.
- The world is an infinite lattice of concourse *piers* (along x) joined by *skybridges* (along z). Everything is made of 24 m cells.
  Pier interior: z ∈ [−12, 12]. Piers repeat every 96 m in z; the 72 m between them is open apron seen through the windows.
- Finished floor is y = 0 everywhere. The apron outside is at y = −4.5.
- Pier cross-section: central terrazzo walkway |z| ≤ 4.5 under a raised ceiling at 5.0 m with two continuous fluorescent lines (z = ±2.2);
  side bays 5.2 ≤ |z| ≤ 12 under acoustic tile at 3.5 m; windows floor-to-ceiling at |z| = 12; Ø0.7 m columns at |z| = 5.7, x = ±6.
- Eye height 1.62 m (crouched 0.95). Door height 2.1. Seat height 0.43. Counter 1.1. People 1.6–1.85 m.

## 3. Light

- Static light is path-traced offline (Cycles) into light maps with separate groups: `own` (this cell's tubes), `flick` (one or two failing
  fixtures), `left`/`right` (spill from neighbouring cells), `accent` (signs, shops, lamps, screens, outside), `special` (crystal/machine light).
  The runtime scales each group, so cells can flicker, go dark, or be swept by the surge and stay physically right.
- Moving things are lit by a baked ambient cube plus up to three point lights: see `src/render/lighting.glsl.js` (`LIGHTING_GLSL`, `uAmb`, `uPt`, `uPtCol`).
- All shaders write **linear HDR radiance** with no fog and no tone mapping. A white wall under the tubes is ≈ 0.6–0.9; a tube seen directly ≈ 13.
  Fog, bloom, tone mapping and grain happen later in post. Standalone test pages may tone-map for preview (AgX-like).

## 4. Materials

`pipeline/materials.json` (generated by `pipeline/gen_materials.py`) is the only list of surfaces: use the closest existing name before adding another
to the generator. Textures live in `assets/tex/<tex>_a.webp` (albedo sRGB) and `<tex>_n.webp`
(R,G = normal.xy OpenGL convention, B = roughness). UVs are authored in **metres**; the material's `tile` says how many metres one repeat covers.
Atlas materials (`decal`, `decal_emit`, `hero`, `hero_emit`) use 0..1 UVs.

## 5. Modelling kit (Blender as a Python module)

The scripts run in Blender's own Python, or in any Python with `pip install bpy pillow scipy` (made with Blender 5.3). Kit: `pipeline/kit/core.py`
(primitives, lathe, tube, sweep, extrude, bevel, UVs), `kit/preview.py` (`render(path, objs, az, el, env, eye, target…)`), `kit/registry.py` (`@prop`),
`kit/decals.py` (the shared atlas of labels, prints and stains).
`pipeline/export_props.py --only name --preview DIR` builds, reports triangles and size, and renders.

- One prop = one function returning one joined object, origin on the floor at the footprint centre, front towards −Y, transforms applied.
- Real dimensions. Bevel every edge a hand could touch (2–6 mm): the highlight on that edge is what makes it real.
- Spend triangles on silhouettes and highlights, not on hidden faces. Delete what can never be seen. Clutter takes 50–800, furniture 1,000–5,000,
  the pieces people stop at up to 7,000.
- Break symmetry a little: a strap not quite centred, a handle at a slightly different height.
- **Look at every preview** and iterate until it would pass as a photograph at 3 m in dim light. Compare against how the real object is built.

## 6. Runtime rules

- ES modules, `import * as THREE from 'three'` (pinned 0.170.0), WebGL2 / GLSL ES 3.00. No other dependencies, no network, no `eval`, no external URLs.
- Written for Chromium, Firefox and Safari; only Chromium is tested so far. Every shader ≤ 16 samplers, `precision highp float`.
- Nothing allocates per frame in hot paths. Everything created can be disposed. No `Math.random()` for anything that must be stable per place:
  use the seeded helpers in `src/core/rng.js`.
- Assets are requested through an injected `getAsset(path) → Promise<ArrayBuffer>` (paths relative to `assets/`), never fetched directly, because
  the shipped build inlines them.
- Comments explain *why*. Code should read like it was written by one careful person.

## 7. Checking work

- `node tools/shot.mjs test/<page>.html --out .cache/x.png --eval "…"` takes headless WebGL2 screenshots (software rendering: slow, so keep pages small).
  Test pages live in `test/` and use `<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>`. They set
  `window.__ready = true` when the first frame is drawn.
- `npm test` plays whole runs without a graphics card. `test/e2e/run.mjs` and `test/e2e/touch.mjs` play the finished page in a real browser, or the built
  file with `--file dist/terminal-infinity.html`. `tools/audio-life.mjs` simulates minutes of the sound engine.
- Judge by looking at the pictures and by measuring, never by the code alone.
- Experiments, renders and logs go to `.cache/`, which git ignores.

## 8. Sizes (download)

light maps 3.8 MB · textures 3.2 MB · people 2.4 MB · rooms 2.1 MB · props 2.0 MB · voices 0.8 MB · the Machine and crystals 0.3 MB · outside 0.1 MB ·
fonts 0.1 MB: together 14.9 MB, plus 2.6 MB of code. The single file is 21 MB, because everything in it is text.

## 9. Fonts

`src/core/fonts.js`: `await loadFonts(getAsset)`, then use `SANS` (Inter 500/700: wayfinding, UI) and `MONO` (B612 Mono 400/700, the Airbus cockpit face:
boards, boarding pass, HUD). Missing glyphs (check ∞ and arrows) must be drawn as vector paths, never left as tofu.
