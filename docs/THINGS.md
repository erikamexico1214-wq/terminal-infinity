# Maps to carry, things to use

Nearly everything that was left lying about in the terminal can be used, and some of it knows where a crystal is. What one has been told is marked
on a map that one can carry. This page says how the parts fit together and how to add another thing.

## What the player finds

- **Maps** are at the yellow stands (every information point, see `src/world/extras.js`) and come out of the check-in machines. The first map has the two
  nearest rooms ringed; other maps, compared with one's own, add what is near where they lie. M raises the map, the way Q raises the boarding pass. A map that
  has just been taken stays up for twenty seconds, or until one walks off with it; the first time it then says which key brings it back.
- **Things** have a message or a clue. A clue names one of the five rooms and how to get at what is in there, it is always true, and it is marked on the map.
  The first thing asked knows something, and after two that only have something to say the next one does again. But never more than three rooms are known that one
  has not been to: until one of them has been found, whoever knows something speaks of those three. Then there is news again. Without this rule somebody who presses
  everything in the first hall knows all five rooms after half a minute, and nothing in the building has anything left to tell.
- Some say it without words: the knocks that come back from behind a door count the halls to the nearest crystal, the current of a loose cable runs down the
  lamps in its direction, a pair of headphones plays the sound of its room, somebody's glasses make the pulse in the tubes easier to read.
- The Machine answers when a button is pressed by somebody who has nothing to give it.
- Whatever is said aloud has a caption, and what a screen answers is told to screen readers as well (`UI.tell()`).

## Where it lives

| file | what |
|---|---|
| `src/game/things.js` | Which props can be used and how (`USE`), what each of them knows in this run, what is marked, the check-in machines step by step |
| `src/world/messages.js` | Every word, as plain data, by kind of thing: clues by crystal, everything else dealt out so that nothing comes twice |
| `src/ui/held.js` | Anything one holds up: springs, bending paper, the light of the hall |
| `src/ui/map.js`, `src/world/plan.js`, `src/ui/pen.js` | The map in the hand, the plan of the terminal (also on the directory boards), handwriting |
| `src/ui/reader.js`, `src/ui/readables.js` | Telephones, newspapers, tags, passports, gate computers … as pictures |
| `src/audio/gadgets.js`, `src/audio/telephone.js` | How they sound, and who is on the line |
| `src/world/extras.js` | Map stands and check-in machines, which were put up after the rooms had been baked |
| `src/world/kioskart.js` | The screens of the check-in machines |

## Another thing

1. The prop has to stand in a room (`docs/ROOMS.md`) or in `extras.js`. What moves about (the trays at Security) is listed by its room, which says where it is (`loose`).
2. Give it a line in `USE`: the verb, where one has to look, how near one has to be, how likely it is to know something (`knows`), whether it shines so that the verb needs
   a dark strip behind it (`bright`), and either what it shows
   (`show`: a kind of `reader.js`, `data`: a function of `messages.js`) or what it does (`act`: a method of `Things`).
3. Write five clues and a handful of messages in `messages.js`. House style: calm, polite, a little too personal; one thing is wrong, and the thing does not know it.
4. `node test/unit/things.test.mjs` uses every thing in the building and checks that nobody is told anything that is not true.

## The map is a whole period

The building repeats every 384 m along the piers and every 192 m across them, so one sheet shows all there is, with the Machine in the middle. Whoever walks off one
edge of the sheet comes in at the opposite one; the gate numbers are then printed anew, because on the signs they go on counting. `plan.js` has the arithmetic.
