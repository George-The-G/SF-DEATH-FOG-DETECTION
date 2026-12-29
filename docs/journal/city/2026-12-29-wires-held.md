# Every wire in San Francisco is held at both ends

**Question.** "Make sure the muni lines and power wires follow similar rules where they need to be connected to something like a pole or tower, or building in such a way that it makes sense. They should not be floating and our improvements from San Marcos should apply" (George, 2026-12-29).

**Idea.** The rule from San Marcos ([build rules](../../BUILD_RULES.md)): a wire has no coordinates of its own, it names two holds on two different things. `tools/game/wires.mjs` reads the measured poles and wires ([poles](poles.md)) and the tracks ([rails](rails.md)) and writes a file ("LPN2", `site/v3/city/poles.js`) in which each wire is two holds: a pole with an offset, a place on a house wall, or a wire across the street. The same `faults` and `linkFaults` that check San Marcos check the city (`--check`).

1. A pole on a street, on a track or in a wall steps aside by up to 8 m, or goes. One that a rule put there also leaves driveways, curb ramps and steps; a measured one stays. Two within 1.2 m become one.
2. A wire along the street lies on the pole or on a crossarm; a pole without the arm gets one.
3. A line to a house ends at the first wall on its way. No wall, no line.
4. A wire across the street goes from a pole or a house to a pole or a house. Without a measured support it takes a pole that stands there, else a new one behind the kerb, else the wall.
5. Streetcars: the contact wire follows the middle of the track, 5.7 m above it (the middle value measured). Measured hangers stay where they cross; gaps over 36 m get one more, bends get pull-offs to the outside. Cable cars have no wire.
6. Trolley buses: a line that stops at a junction goes on to the one across it, or is tied to a pole or a house ahead.

**Measured** (whole city, before: variant `rails` of the morning; after: city `whole`)

| | before | after |
|---|---|---|
| Wire ends at nothing (beside a pole, in the air, over a roof) | 20,620 of 159,768 | 3 of 193,832 (counted by a separate script; the build rules find 0) |
| Streetcar track with a wire over it | 10 % | 99 % |
| Poles on a street / in a wall | 144 / 23 | 0 / 0 |
| Poles | 19,708 | 23,165; 3,728 are placed by rule 4, not measured |
| Drawn within 300 m, the fullest of 600 places: poles, arms, line pieces | 225, 281, 2,105 | 257, 204, 2,067; the limits are 400, 450, 5,000 |
| File | 0.61 MB | 0.64 MB, made in 7 seconds |

- Beside street photos: on Market, Church and Judah the wires hang as in the photos. No wire over the cable car on Hyde, as in reality.
- Stop signs and traffic lights (PR 383): 296 of 13,681 posts would stand within 1.2 m of a wire pole (272 with the old poles). They should hang on that pole; handed to that thread.

**Open.** 34 pieces of contact wire are longer than 60 m, because nothing beside the track can hold a hanger there. 11 pieces hang lower than 4.2 m over some street, mostly where that street crosses over the track on a bridge. About 450 measured power wires still pass through the edge of a house: they are held at both ends, but the house or the pole is slightly off. Speed on a phone was not measured.

**After the review** (2026-12-29). 401 poles stood in driveways: rule 1 and the check know them now. Beside the bridge at 12900, -2950 the ground falls away under the track and the wire dived with it: it goes straight on there, and the check finds wires in the ground. 214 m of track ran through houses: `world/rails.js` leaves such pieces out, and the wire ends there.

**What failed.** Reading the height of a track only at its points: it has points only where it bends, so the wire cut through the hills between them. Ending a house line at the wall nearest to its measured end: 63 ended inside the house.

**Run it again.** `node tools/game/wires.mjs <variant> --from poles.a76c434712.bin` (the measured poles, kept in `site/v3/lasercity/`), after anything that moves streets, houses or tracks; `--check` alone lists faults. City `whole` has the finished file and the rails in `city/sets.js` (`POLES`, `RAILS`). Test: `tests_js/game/wires.test.mjs`.
