---
id: rails
name: Muni rails and cable car slots
where: Playground only, the whole city
date: 2026-12-29
status: open
how: Rails lie flush in the streets where Muni's streetcars run, and rails with the cable's slot between them where the cable cars run. Their places come from the city's route lines and the laser survey, one rule for the whole city. Where the line runs in a tunnel there are none. Every wire of the city now ends at a pole, a house or a wire across the street, by the rules made for the San Marcos level, and the streetcar's wire follows its track.
good: 89 km of streetcar track and 14 km of cable car track, on Judah, Church, Market, 3rd Street, The Embarcadero, Hyde, Powell, California and the rest. They follow whatever street lies there, also after streets change. A median that carries tracks is level with the street, so nobody hits a curb between two rails. Wires that end at nothing: 3, before 20,620. Streetcar track with a wire over it: 99 %, before 10 %.
bad: The survey sees the rails clearly on a quarter of the way only; elsewhere they lie at the usual distance around the city's line, which can be off by some decimeters. No switches, no yards, no stops or boarding islands. J through Dolores Park and M beside its own street near St Francis Circle are missing, because no street runs there. 3,728 of the 23,165 poles were put there by a rule, not measured.
score: 2 to 10 % more triangles in the street meshes at five places with tracks, none elsewhere, no extra draws. Not timed on a phone.
looks: George, 2026-12-29: "Looks good continue".
decision: George, 2026-12-29: yes to the missing San Francisco details, of which this was the first.
---

# Muni rails and cable car slots

**Question.** The overhead wires hang over streets without rails. Can open data say where the tracks lie, without drawing any by hand?

**Data.** Muni's route lines (data.sf.gov `9exe-acju`) are one line for both directions, midway between the tracks. Muni's stops (`i28k-bkz6`) name the subway's stations. The laser survey (USGS CA_SanFrancisco_1_B23) shows a rail as a thin bright line. The open map's copy we keep has no railways.

**Method.** `tools/game/rails.py` writes the file (18 kB for the whole city):
1. Points within 9 m of a line, every 8 m along it. Their brightness across the line is compared with four rails a gauge apart (1.435 m; cable cars 1.067 m), which gives the middle and the distance between the tracks: 3.3 to 3.4 m on most streets, 3.6 to 3.8 m on 3rd Street, Market and The Embarcadero, 3.05 m for cable cars. Weak evidence leans on its neighbors along the line and on the usual spacing.
2. Left out: between the subway's stations, and on from the last one to the ramp, the gap in the pavement or the tunnel's mouth; between two deep cuts; where no street runs along.
3. Lines that share a track are kept once.

In the game `site/v3/game/world/rails.js` reads the file and `game/render/rails.js` draws it:
1. The file holds places, not street numbers or heights. A rail takes the height of the highest surface drawn there, looked at every meter, in pieces up to 24 m that stay within 8 mm.
2. Rails are part of the asphalt mesh, so there is no extra draw. Far away they fade into the street instead of sparkling.
3. Where grass would lie under a track, it gets a strip of concrete.
4. A track is followed from one end to the other, so it stays under a bridge; a piece that would climb an edge in the ground is left out.
5. Kerbs (`world/walks.js` `raised`, `corner`): a strip of pavement that carries a track is level with the street and eases back to its kerb over 6 m. Riding and drawing ask the same function. Without the file nothing changes.

**Checks.**
- Rails under the drawn surface by more than 2 cm: none at Judah, Market, Hyde, 3rd Street and The Embarcadero (`world.rails` sampled at six points of every piece).
- Streets that lie over each other are kept apart by a shift in depth. Near the camera it now stops growing at 6 m instead of 1 m, or a large triangle would be drawn over the rails. Only a city with rails does that. 19 junctions away from the tracks, before and after: the same picture, one pixel differs in all of them together.
- Triangles of the street meshes around a place, before and after: Judah 329,498 and 335,204; Market 442,168 and 471,318; Hyde 501,748 and 525,442; 3rd Street 252,408 and 261,454; The Embarcadero 211,846 and 233,764. Draws: the same at all five.
- Beside real photos (`tools/game/photos.py`): at Judah, Hyde and 3rd Street the tracks lie where the photos show them. On Market the photo looks across the street and only shows that there are tracks.

**Open.** Wheels do not feel the rails. Whether a groove should catch a wheel is George's choice. Switches and curves at junctions where lines part are drawn only as far as the routes run them.

**Next.** Since 2026-12-29 every wire names what holds it: [wires held](2026-12-29-wires-held.md).
