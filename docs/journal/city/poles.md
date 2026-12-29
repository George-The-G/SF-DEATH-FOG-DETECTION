# Real utility poles and wires

**Question.** The street is full of wires that hang from nothing. Can poles and wires stand where they stand in San Francisco? (George, 2026-12-25: "way too many random wires floating around"; he asked for city data on poles and suggested procedural rules, maybe wave function collapse.)

**Cause.** A street without measured wires got made-up ones from a formula in `dress.js`. That was 13,906 of 16,009 streets: 3,630 km of invented wire beside 627 km of measured pieces. The measured pieces came from a fifth of the laser points (the PC keeps the files up to level 8) and ended in the air.

**Sources looked at** (2026-12-25)

| Source | What it holds | Use |
|---|---|---|
| DataSF "Pole - Telephone, Light and Traffic" (wm4j-x6ta), "Street Lights" (awbb-gcku) | 311 complaints, not poles; public domain | none |
| PG&E Joint Use Map Portal | every pole with height and material | closed: only utilities and telecom firms |
| PG&E GRIP / ICA feature service | circuits; no field that tells overhead from underground | none |
| USGS laser survey CA_SanFrancisco_1_B23, 2023 | about 88 points per m2 at full density; public domain | poles, crossarms, wires, house connections, Muni hangers |
| OpenStreetMap, extract of 2026-11-19 | `trolley_wire=yes` on 161 km of streets; ODbL | which lanes carry Muni trolley wire |

No open list of poles or of streets with buried lines was found. A street where the laser saw no wires gets none.

**Method.** `spikes/pointcloud/poles/`. Rules on measured evidence; no wave function collapse, because where things stand is known and only gaps need filling.
1. All survey files near a street are read (9.3 billion points); what is 2.3 to 22 m above a street and outside a house is kept (598 million).
2. In street coordinates (along, across, up) a wire is a point whose best line along the street keeps meeting points for 17 m while the lines beside it stay empty. A pole is a narrow stack with clear air around it.
3. The best row of poles on each side of a street is a shortest-path problem: wire seen between two poles counts for them, a tree trunk or a lamp post that no wire reaches falls out.
4. Between neighbours, hanging wires are fitted one by one, and each must beat the same curve moved aside. Wires that meet at a pole share one height.
5. Rules fill in: a wire that comes and goes on both sides runs through; crossarms at the same height on two neighbours carry three conductors; every span has the telephone cable. What a rule added is marked in the file (`ADDED`).
6. From each pole, connections to houses and other poles are searched in all directions; one that ends nowhere is dropped.
7. Muni: the laser sees the hangers over the lanes about every 33 m. They give the place and height of the contact wires; between them the wire is drawn. Seven or more hangers in a row on a street the map does not mark are a streetcar line.

**Measured** (whole city, 2026-12-25)

| | before | after |
|---|---|---|
| Wire that nothing measured stands behind | 3,630 km on 13,906 streets | none on streets without a measured line |
| Utility poles | 4,858, many of them loose | 10,036 in rows |
| Wires from pole to pole | 10,133 loose pieces | 44,773 in spans: 724 km seen by the laser, 1,073 km added by the rules in step 5 |
| Connections to houses | not told apart | 2,282, all seen |
| Muni | invented | 247 km of contact wire on the mapped streets; 5,523 of 10,716 poles seen, the others put opposite a hanger |
| File | 0.36 MB | 0.61 MB (beta loads this one instead) |

- Repeatability: three streets were done twice, from two halves of the points that share none. 83 of about 100 poles were found both times, a median of 0.10 m apart (90 % within 0.23 m); tops 0.5 m or less apart for 90 %. This says how steady the method is. The position against a surveyor's own measurement was not checked: there is none we may use.
- 978 of 2,182 rows were left out as house fronts, tree rows or lamp posts (`sound` in `merge.py`), mostly downtown. The limit was set by looking at six streets, not by counting errors.
- Empty streets were checked by eye in three places (34th Avenue south of Taraval, Westgate Drive, Cambon Drive): the raw points show lamp posts and trees there, no wires.
- 2,514 poles step aside by up to 3.3 m, because the game's street is wider than the real one there; their wires go with them.
- Drawing: at most 292 poles and 2,655 line pieces near the camera, fewer than the 5,000 the old wires were allowed.

**Not in it.** Lines in back yards. Most house connections: thin wires that the laser hit fewer than five times. Muni wires that turn at crossings, and yards. Transformers are placed by a rule. The survey is from 2023; lines buried since then still stand.

**What failed.** Looking for house connections from the middle of a pole missed most of them: they start up to a meter beside it. Taking every row of hangers for a streetcar line made lines out of lamp arms, so only streets on Muni's rail lines may have one.

**Run it again** (in `spikes/pointcloud/poles/`, about 1.5 hours on 4 cores, 57 GB read, 10 GB kept): `node export.mjs <work>`, `rasters.py`, `collect.py <0-3> 4`, `tiles.py`, `trolley.py <osm_city.json>`, `everywhere.py <0-3> 4`, `merge.py`, `node pack.mjs <work>/network.json`. `POLES_WORK` names the work folder.

**Reaction and decision.** George, 2026-12-25: may be tested on beta directly. On beta: `poles` in `app.js`, off with `?beta=1&feat=-poles`.

**Next.** Since 2026-12-29 every wire names what holds it: [wires held](2026-12-29-wires-held.md).
