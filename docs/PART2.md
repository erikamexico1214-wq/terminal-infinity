# The other ending

The five crystals belong to somebody who wants to go home. They can be paid into the Machine, and then a door opens. They can also be kept,
and sold. Nobody stops the player. Afterwards somebody has to say it.

## What happens

1. **Keeping.** Crystals are carried until the player decides otherwise: nothing forces anybody to pay. From the second one on the announcer
   reminds all passengers that it is forbidden to sell them, and that the exchange is open.
2. **The exchange.** A machine that buys, in the rotunda, within sight of the Machine and its opposite in everything: cold, dark steel, a red
   rate board, a hatch, a screen that asks no questions. "WE BUY CRYSTALS". It is never busy.
3. **The sale.** With at least one crystal in hand: *Sell your crystals* → the screen shows what one has and what it is prepared to give, and
   asks once more → *Sell them* (or walk away and keep them: it says so). Everything one carries goes into the hatch, one after the other, and
   every stone it takes costs the building some light. What has been paid into the Machine before stays there.
4. **The forbidden scene** (state `forbidden`). The hum stops. The halls go out one by one, the farthest first. Everybody looks. In the last
   lamp stands the person who has been fourteen metres behind the player since the second crystal, and every time it flickers they are nearer. They
   come as close as one comes to somebody one knows, and say: **"You did the forbidden…"** It is cut off. Black.
5. **The field** (states `waking`, `field`). Birds, far away. Grass against a pale sky. One has been lying on one's back. One sits up, and stands, and there is
   a field that does not end, and one tree, and the sun just up behind it. One can walk. After a while the words are there: **PART 2 — COMING SOON**.
   When one has reached the tree, or after a while, the run is over (`end`): what one did, *Fly again*, *Return to title*.

House style as everywhere: calm, polite, beautiful; no gore, no monsters, no jump scare. What is frightening is how quiet it gets. The field is the
most beautiful place in the game, and nobody explains it.

## Who owns what

| part | files |
|---|---|
| The tree | `pipeline/field_tree.py`, `assets/field.tpk`, `assets/tex/field_*.webp` (leaves, bark), `src/world/tree.js`, `test/tree.html` |
| The field: sky, sun, grass, ground, mist | `src/world/field.js`, `test/field.html`, more `assets/tex/field_*.webp` if needed (names `field_sky*`, `field_grass*`, `field_ground*`) |
| The exchange | `pipeline/kit/props_exchange.py`, its prop in `assets/props.tpk`, `src/game/exchange.js`, sign type `exchange` (`src/world/signs.js`, `src/world/exchangeart.js`), its place in `src/world/extras.js`, `test/exchange.html`, `test/unit/extras.test.mjs`, `test/unit/signs.test.mjs`, `docs/PROPS.md` |
| Sound and voices | `pipeline/voices.py`, `assets/voice/*`, `src/audio/**`, `test/audio.html`, `tools/audio-*.mjs` |
| Screens | `src/ui/**`, `test/ui.html` |
| Rules, people, everything that joins the parts | `src/game/**` except `exchange.js`, `src/main.js`, `src/world/messages.js`, `test/unit/*` (the rest), `test/e2e/*`, `tools/build.mjs`, `docs/PART2.md`, `README.md` |
| `src/world/field_light.js` | shared: sun, sky colours, mist and wind for tree and field. Nobody changes it alone. |

## Interfaces

Metres, y up, radians, linear colour, seconds. Turn 0 faces +z. `calm` is the setting *Reduce flashing*: no flicker, slow fades.

### `src/world/tree.js`

```js
export class Tree {
  static async load({ getAsset, renderer, small = false })   // small: telephones
  object                       // THREE.Group at the origin, trunk at (0, 0, 0), 11 to 13 m high, LAYER.WORLD; matrices up to date, matrixAutoUpdate off
  radius                       // of the trunk at the height of a hip, for walking into it
  shadow                       // THREE.Texture: the shadow of the whole tree on flat ground under field_light.SUN, R = light that gets through (1 = all)
  shadowRect                   // [x0, z0, x1, z1]: the ground it covers, seen from the trunk; the long end points away from the sun
  update({ time, camera, calm })   // wind, level of detail
  dispose()
}
```

### `src/world/field.js`

```js
export class Field {
  static async load({ getAsset, renderer, shared, small = false })      // fetches and builds everything, the tree included; no picture is drawn yet
  scene                        // THREE.Scene of its own, objects in LAYER.WORLD (opaque) and LAYER.GLASS (mist, motes); matrixWorldAutoUpdate false
  clear                        // THREE.Color behind it
  spawn                        // { x, z, yaw } where one wakes up (0, 0, looking along -z)
  tree                         // THREE.Vector3 of the trunk
  world                        // { clearance(x, z, crouch) }: metres to the next thing one would walk into; the field itself has no end
  look                         // what Pipeline.look should be while it is seen: { exposure, bloom, vignette, grain, aberration, auto, tint: [r, g, b] }
  setQuality(tier)             // 'low' | 'medium' | 'high' | 'ultra'
  enter() / leave()            // before the first and after the last frame: sets and puts back what it needs in `shared` (uFogDensity, uMirrorOn, uPt …)
  update(dt, { time, camera, player, calm, eye })        // player: Vector3 on the ground; eye: height of the camera, .2 while one is lying down
  dispose()
}
```
It is drawn by `Pipeline.render(field.scene, cam, dt, { clear: field.clear, contactCenter })` like every other place: materials write linear HDR colour to
one target; smoothing, bloom and film are the pipeline's.

### `src/game/exchange.js`

```js
export class Exchange {
  constructor({ lib, shared, renderer })
  object                       // THREE.Group: what moves and glows (hatch, rate board, lamp, flying stones). The casing is furniture of the rotunda (extras.js)
  place(world, cell, anchor)   // once per frame is cheap: stands where the anchor `exchange` of that cell is; place(null) hides it
  pos                          // Vector3: where one has to look (the hatch), world
  at                           // Vector3: where one stands in front of it, on the floor, world
  light                        // { pos, color, radius } like Machine.light
  state                        // 'idle' | 'offer' | 'buying' | 'sold'
  offer(ids)                   // the screen lists them and asks
  refuse()                     // walked away: 'You are keeping them, then.'
  buy(ids, from)               // takes them one after the other out of the hand at `from` (Vector3, world, follows if it changes); → seconds until it has the last one
  onEvent(name, detail)        // set by the game: 'take' { id, n }, 'paid' {}, 'sold' {}
  screen                       // what its sign shows at the moment; the game hands it to SignSet.tell('exchange', 0, screen) whenever `dirty` is true
  update(t, dt, { player, camera, calm, world })
  canInteract(camera)          // close enough, and looking at it
  reset(), warm(on), dispose()
}
```

### Sound (`AudioEngine`)

`play('sell', { id, n, of, pos })` a stone goes into the hatch: its own chord (see `crystals.js`), put out. `play('paid', { pos })` coins, a slip, a shutter.
`play('forbidden', { from: 'dark' })` the whole scene as one piece, `marks` `{ hush, near1, near2, near3, say, cut, end }` exported as `FORBIDDEN` from `src/audio/shots.js`;
the line itself is `play('voice', { id: 'forbidden' })`-like inside it at `say`, recorded close to the ear, with a caption event like every voice, and everything stops dead at `cut`.
`play('fieldWake', { only: 'breath' | 'sit' | 'rise' })` the first breath, sitting up, getting up. `sinceHush` the seconds of the scene as they reach the ear: the picture follows it. `loop('field', 'field', { gain })` wind in grass, a lark very far up, insects, nothing else; `set({ gain, tree })` with `tree` 0..1 how near the tree is (leaves).
`footstep({ surface: 'grass' })`. `update(dt, { space: 'field' })` no walls: no reverb, no hum, no loudspeakers.
Announcement `forbidden_sale`, tag `keep`: said once two crystals are carried and none has been sold.

### Screens (`UI`)

`partTwo(on)` the words PART 2 / COMING SOON over the picture, without taking the pointer; they arrive slowly and stay. `showEnding(stats)` with `stats.kind === 'sold'`:
the same words in the same place, now with the stub (time, distance, things touched, *Crystals sold*) and both buttons. `setCrystals({ carried, deposited, sold })`.
Boarding pass: stamp state 3 = sold. `eyelids(k)` 0 closed … 1 open, for waking up.

### Marks of the scene (`src/game/forbidden.js`, rules)

`FORBIDDEN`, `DARK` and `lampAt()` from `src/audio/forbidden.js` are the clock for everything: `hush` 0 (hum stops) · halls go out from 1.2 · `near1` 6.4 · `near2` 8.0 · `near3` 9.4 · `say` 10.6 · `cut` 13.1 · `end` 14.6.
