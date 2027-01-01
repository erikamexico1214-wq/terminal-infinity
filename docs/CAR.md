# The car

Every large airport has one: a small car on a round platform, polished every day, with a board over it. WIN THIS CAR. Nobody has ever seen anybody win it. Here
the key is in it, and whoever gets in may drive. It is the quickest way through the terminal, it has real headlights, and the radio knows more than it should.

## What happens

- **Where.** On its platform in the second hall on the other side of the rotunda (lattice cell -2 | 0, and every 384 m along and 192 m across, like everything else). The map
  shows it. There is one car: where one leaves it, there it stays. (The building repeats, and the car with it: it is always the nearest of its
  repetitions.) Only if it stands in the rotunda when something happens there at the end, it is suddenly back on its platform.
- **Getting in.** At the driver's door (it is a right-hand-drive car), or at the other one, from which one climbs over: *Get in*. The door opens, one sits down, the door shuts, and the noise of the building goes away. The
  engine starts by itself.
- **Driving.** Gas, brake and reverse, steering, hand brake, horn. Top speed 8.5 m/s, 12.5 with a foot on the floor; walking is 2.55. The head can look about freely and comes back to the road.
  The headlights are on as soon as the engine runs. Walls, columns and seats stop it with a dull thud and nothing worse.
- **Nobody is ever hit.** People step aside, unhurriedly, before the car is there; where they cannot, the car stands still in front of them, whatever the foot says.
- **Getting out.** *Get out*, once it stands (or nearly). The engine stops, the lights stay on for a moment.
- **The radio.** Something slow from 1961, mostly static. Near a crystal the tune has that crystal's notes in it, and no static.
- **The back seat.** From the second crystal on, somebody may be sitting there when one turns round. They look out of the window.

## Frames and sizes (metres, y up, as everywhere)

The car's own frame: origin on the ground in the middle between the axles, **+z forward**, so +x is its **left** side. Length 3.55 (z -1.72 … 1.83), width 1.56 without mirrors, height 1.38,
wheelbase 2.24 (axles at z ±1.12), track 1.32, wheels .54 in diameter and .155 wide. Driver on the right: hip point x -.34, z -.18; eyes at (-.34, 1.10, -.12). Steering wheel centre
(-.34, .80, .28), axis leaning 28° back from upright-facing, diameter .37. Driver's door on the right side (x < 0): hinge line at z .72, .98 long. Headlamps at (±.53, .66, 1.80).

## Who owns what

| part | files |
|---|---|
| The model and its picture | `pipeline/kit/props_car.py`, its props (`car_*`, `raffle_*`) in `assets/car.tpk`, `assets/tex/car_*.webp` if needed, `src/game/car_view.js`, `test/car.html`, `docs/PROPS.md`, `pipeline/export_props.py` and `pipeline/list_props.py` (registering) |
| Sound and voices | `src/audio/**`, `assets/voice/*`, `pipeline/voices.py`, `test/audio.html`, `tools/audio-*.mjs` |
| Screens, thumbs, map | `src/ui/**`, `src/world/plan.js`, `src/world/kioskart.js`, `src/world/pictograms.js`, `test/ui.html`, `test/map.html`, `test/unit/plan.test.mjs` |
| Rules, driving, light, everything that joins the parts | `src/game/**` except `car_view.js`, `src/render/**`, `src/world/**` except the files above, `src/main.js`, the other tests, this page, `README.md` |

## Interfaces

### `src/game/car_view.js`

```js
export class CarView {
  static async load({ getAsset, lib, shared, renderer, small = false })   // fetches assets/car.tpk; nothing is drawn yet
  object            // THREE.Group: the car. Moves as one: position, rotation.y = yaw (0 = +z forward), the rest through set()
  stand             // THREE.Group: platform, board and ropes; stays where it is put
  set({ steer, wheel, pitch, roll, heave, door, speed, rpm, lights, brake, reverse, horn, inside, time })   // every frame:
                    // steer: angle of the front wheels (rad, + = left); wheel: angle turned (rad); pitch, roll (rad), heave (m): body on its springs; door 0 … 1 (72°);
                    // speed m/s and rpm for the needles; lights 0 … 1; brake, reverse 0 … 1; inside: the eye is in the car (hide what would be in the way, show the dashboard at night)
  relight(world, force)        // light and reflections of the hall it is in (see DynamicProp); paces itself
  eye               // Vector3, where the eyes are, in the car's frame
  seats             // [{ x, y, z, yaw }]: hip points, 0 = driver, 1 = passenger, 2 = back left, 3 = back right
  warm(on), dispose()
}
```
Opaque parts in LAYER.WORLD, also in LAYER.MIRROR (the car in the terrazzo) and LAYER.CONTACT; windows in LAYER.GLASS. Driven from inside: bonnet, pillars, dashboard, steering wheel, mirror are
what one sees most of the time, and are as good as the outside.

### Sound (`AudioEngine`)

`loop('car', 'car', { pos, rpm, load, speed, slip, surface, inside, gain })`, all of it through `set()` every frame: engine, tyres on the surface ('terrazzo' | 'carpet' | 'rubber' | 'metal'), wind, rattles; `inside` 0 … 1 muffles the
building and takes the walls off the engine. `loop('radio', 'radio', { pos, inside, gain, crystal: { id, strength } | null })`.
`play('carDoor', { open, pos })`, `play('carStart', { pos })`, `play('carStop', { pos })`, `play('carHorn', { pos, seconds? })` → `{ stop() }`, `play('carBump', { pos, strength 0 … 1 })`, `play('carHandbrake', { on, pos })`, `play('carSkid', …)` is part of the loop (`slip` 0 … 1).
Announcements, tag `car`, said once after somebody has driven for a while: `car_owner`, `car_won`. `state.driving` (bool) in `update()`: no footsteps of one's own, breath quiet.

### Screens (`UI`)

`setDriving(on)`: thumbs: the left stick is gas and steering, buttons Horn and Hand brake instead of Crouch and Run, Use says Get out; the first time a tip with the keys. `touch.horn`, `touch.brake` (bool) beside `touch.sprint` … in the
live input object. Bindings (`bindings.js`): `horn` H, `brake` Space, pad: gas RT, brake and reverse LT, hand brake B, horn X. They are listed in the pause menu while one drives, not on the title.
Map: `plan.cars`? No: `setMap({ …, car: { x, z } | null })` in the coordinates of `me`: a small printed car on the sheet; the same on the directory boards (`tell('plan', k, { …, car })`).

### Rules (`src/game/car.js`)

`Car`: where it is, how it drives (`drive(dt, { gas, steer, brake, horn })`), what it runs into (`world.clearance`), `solid(x, z)` for everybody else, getting in and out, the back seat. `shared.uBeam*`: the headlights, for every surface, for the people and for the haze.
