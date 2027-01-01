# TERMINAL ∞

It is 3:14 in the morning and the airport does not end. Somewhere in it are five Forbidden Crystals. Somewhere in it is a
vending machine that sells things from home. Find the first, pay the second, and step through what opens.

A first-person exploration game for the browser. One run takes seven to fifteen minutes.

## Play

`dist/terminal-infinity.html` is the whole game in one file: open it in a current browser with WebGL 2. It loads nothing from
the network. `dist/site/` is the same game as separate files, for a web server. Every test here runs in Chromium; Firefox and
Safari use the same standard features but have not been tried.

|                    | Keyboard and mouse   | Touch                    | Gamepad              |
| ------------------ | -------------------- | ------------------------ | -------------------- |
| Walk, look         | W A S D, mouse       | left thumb, right thumb  | sticks               |
| without a mouse    | arrow keys, Page Up, Page Down |                |                      |
| Run                | Shift                | button                   | LB                   |
| Crouch             | C, hold or tap       | button                   | B                    |
| Use                | E, F or click        | button                   | A                    |
| Boarding pass      | Q or Tab             | button                   | Y                    |
| Map                | M                    | button                   | View                 |
| Pause              | Esc or P             | button                   | Start                |

Maps are at the yellow stands, and check-in machines print them. The first one has two rooms ringed where a crystal waits. Most of what lies
about can be used: telephones, newspapers, luggage, gate computers, headphones. Some of it tells you where the others are, and what you have been
told is marked on your map. Nobody tells you everything at once: when you have been to one of the marked rooms there is news again.

There is a car. It stands on a round platform two halls beyond the rotunda, as the first prize of a raffle, and it is on your map. Walk up to the driver's door and get in:

|                    | Keyboard and mouse   | Touch                    | Gamepad              |
| ------------------ | -------------------- | ------------------------ | -------------------- |
| Drive, reverse     | W, S                 | left thumb up, down      | RT, LT               |
| Steer              | A, D                 | left thumb               | left stick           |
| Foot on the floor  | Shift                | thumb beyond the ring    | LB                   |
| Hand brake, horn   | Space, H or click    | buttons                  | B, X                 |
| Get in, get out    | E, F                 | button                   | A                    |

It is about three times as fast as walking, it has lights, and it gets to every room with a crystal. It does not fit through a security lane; go round over a bridge.
Nobody can be run over: people step aside, and for those who do not, it stops.

Nobody forces you to pay. The crystals can be kept, and the exchange in the rotunda buys them. It is forbidden to sell them. If you do it all the same, you
will see what comes of it, and where you wake up.

Things worth knowing, all of which the terminal tells you in its own way: lamps breathe and the air hums near a crystal; the
overhead signs show the way to the Machine as soon as you carry something; the boarding pass keeps count.

## Work on it

```bash
npm install
```

```bash
node tools/serve.mjs
```

Then open the address it prints. `?debug` puts the running game on `window`, `?seed=7` fixes the building.

| Folder        | What is in it                                                                                                  |
| ------------- | -------------------------------------------------------------------------------------------------------------- |
| `src/render`  | The picture: lightmapped surfaces, planar floor reflections, haze, anti-aliasing, bloom, film response          |
| `src/world`   | The endless building: lattice, streaming, lamps, signs and their words, the apron outside, the rooms' machinery |
| `src/actors`  | The travellers: skinning, clips, gaze, clothes and luggage                                                      |
| `src/audio`   | Everything you hear, synthesised while you play, apart from the recorded voices (announcer, telephones)         |
| `src/game`    | Rules, player, pacing, crystals, what things know, the Machine, the portal                                      |
| `src/ui`      | Title, menus, boarding pass, the map, everything one can read, prompts, captions, touch controls                |
| `pipeline`    | Blender scripts that model every room, bake its light and pack it into `assets/`                                |
| `docs`        | The creative and technical spec, how a room is built, the prop library, maps and things, the car, the other ending |
| `test`        | Bots that play whole runs without a graphics card, and one that plays the finished page in a real browser       |

Tests:

```bash
npm test
```

```bash
npx playwright install chromium
node test/e2e/run.mjs --shots .cache/shots
node test/e2e/car.mjs --shots .cache/car
```

Build `dist/`:

```bash
node tools/build.mjs
```

The baked rooms in `assets/` are checked in, so the pipeline is only needed after changing a room. It runs inside Blender's
Python (`pip install bpy pillow scipy`): `PY=/path/to/python pipeline/bake_all.sh final hub gate_a`.

Third-party material and licences: see `CREDITS.md`.
