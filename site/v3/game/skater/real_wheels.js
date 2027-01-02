/* Wheels one can buy, as parts for an own board (open/parts.js). No DOM, deterministic.
     REAL_WHEELS = [[id, name, part]], the part in the workshop's fields (workshop.js), mm, A and %
   Nothing here is set by feel: how a wheel holds, slides, warms and wears follows from these numbers by the same rules as for any own wheel.
   [PRINTED] by the maker or, where the maker leaves it out, by a shop (pages read 2027-01-02, under each brand): diameter, hardness, contact patch; width but where a line says guess; the lips' kind.
   [GUESS] on every wheel: rebound, because makers print words, not numbers. One exception: La Paulade says "high-rebound urethane (>90%)" of the Polymers. Kept close together on purpose, 0.1 of it is about 8 % of grip:
     SSF 88 and SSF Pro 84, as on the gear bench (tools/gear-lab/reference.mjs); Defcon 86 ("ultra-high-rebound"); SP1 90 (the Polymers' maker, "higher-rebound" than SP2); Venom Mach 1 82 ("high rebound"); all that nobody says a word about, and SP2 ("lower rebound"), 80.
   [GUESS] cores, but for those with `printed` behind them, and the edge radius, which goes by the kind of lip (ROUND in workshop.js). `off`: mm the core sits off the wheel's middle, + toward the board. Printed for the Essert, the green Reimer, the Alpha (6.5 % of its width) and the SideShow; "offset" without a number is taken as OFFSET, what the Alpha has.
   Not in the game: lips that differ inside and out (Speed Vent, Hot Spot, Alpha: the outer one is taken), the Alpha's 0.5 mm hollow, the FTW's air chamber. Lighter here than printed: the game doesn't weigh the plastic of a big core (Hot Spot 146 g for 156, Magnum 218 for 268, Alpha 168 for 230, Tantrum 104 for 139, Speed Vent 133 for 244), a tenth of a percent of rider and board per wheel. */
import { lipped } from './workshop.js';

const OFFSET = 4, BLOCK = [40, 30], COBRA = [39, 43], r1 = (v) => Math.round(v * 10) / 10;
const ROWS = [
  /* powell-peralta.com. Snakes: centerset, stone ground, round (vandemlongboardshop.co.uk). Essert: "2mm offset with new H5 core", "pre-ground", round (the same shop).
     Purple Reimer: "the same formula as Snakes", "square lip"; where its core sits comes from a shop (longboarderlabs.com). Green: "2mm inset", "sharp edges", "SSF PRO". Both with the mold's skin on: said of the green one in a review (locallongboards.blogspot.com, 2018), guessed for the purple one. */
  ['snakes-69', 'Powell Snakes', { dia: 69, width: 48, patch: 44, duro: 75, lip: 'round', reb: 88, core: BLOCK, off: 0 }],
  ['essert-72', 'Powell Byron Essert', { dia: 72, width: 48, patch: 36, duro: 75, lip: 'round', reb: 84, core: BLOCK, off: 2 }],
  ['reimer-purple', 'Powell Kevin Reimer purple', { dia: 72, width: 57.5, patch: 57.5, duro: 75, lip: 'square', reb: 88, core: BLOCK, off: -2, skin: 'mold' }],
  ['reimer-green', 'Powell Kevin Reimer green', { dia: 72, width: 57.5, patch: 57.5, duro: 75, lip: 'square', reb: 84, core: BLOCK, off: -2, skin: 'mold' }],
  /* seismicskate.com, all in Defcon. Fusion core 46 x 44 and EC 57 x 37 mm are printed, and so is 37 x 37 for a trimmed EC, but on another wheel (tools/gear-lab/core_shapes.mjs): taken for the Tantrum and the Hot Spot. The Tantrum is stone ground; the others' skin is a guess. */
  ['alpha-75', 'Seismic Alpha 75.5', { dia: 75.5, width: 62.5, patch: 62, duro: 76, lip: 'square', reb: 86, core: [46, 44] /* printed */, face: 'valley', off: 4, skin: 'mold' }],
  ['speed-vent-85', 'Seismic Speed Vent', { dia: 85, width: 52, patch: 49, duro: 77, lip: 'round', reb: 86, core: [57, 37] /* printed */, disc: 'spokes8', off: OFFSET, skin: 'mold' }],
  ['hot-spot-69', 'Seismic Hot Spot', { dia: 69, width: 52, patch: 50, duro: 78.5, lip: 'square', reb: 86, core: [37, 37], off: OFFSET, skin: 'mold' }],
  ['tantrum-68', 'Seismic Tantrum', { dia: 68, width: 43, patch: 31, duro: 80, lip: 'round', reb: 86, core: [37, 37], off: 0 }],
  /* lapaulade.fr (FTW), cowtownskates.com (Plumes), sickboards.nl and radline-boards.com (Polymers). Polymers: "oversized" core, "thin lips", called centerset by one shop and sideset by another: centered here. FTW: "functionally centerset". Plumes: "small inner core", "thick rounded lips", stone ground; the shop calls wheel and contact patch both 42 mm wide, which rounded lips don't allow, so its width is a guess. */
  ['polymers-76', 'La Paulade Polymers', { dia: 76, width: 65, patch: 65, duro: 76, lip: 'thin_square', reb: 91 /* ">90%" printed */, core: [53, 46], off: 0, skin: 'mold' }],
  ['ftw-81', 'La Paulade FTW Race', { dia: 81, width: 74, patch: 74, duro: 74, lip: 'square', reb: 80, core: [53, 46], off: 0, skin: 'mold' }],
  ['plumes-70', 'La Paulade Plumes', { dia: 70, width: 47 /* guess */, patch: 42, duro: 76, lip: 'round', reb: 90, core: [34, 28], off: 0 }],
  /* Magnum: vandemlongboardshop.co.uk. Cannibal: hopkin.com.au. Cobra core 39 x 43 mm: both shops' Cobra wheels. SideShow: "70mm x 50mm w/ 42mm contact patch", "9mm Offset" (longboardsusa.com), stone ground (sickboards.nl); nobody names its lips, round by the 4 mm they leave on each side. */
  ['magnum-78', 'Venom Magnum', { dia: 78, width: 70, patch: 70, duro: 76, lip: 'square', reb: 82, core: COBRA /* printed */, off: OFFSET, skin: 'mold' }],
  ['cannibal-72', 'Venom Cannibal', { dia: 72, width: 60, patch: 59, duro: 76, lip: 'square', reb: 82, core: COBRA /* printed */, off: OFFSET, skin: 'mold' }],
  ['sideshow-70', 'Venom SideShow', { dia: 70, width: 50, patch: 42, duro: 80, lip: 'round', reb: 80, core: BLOCK, off: 9 }],
  /* sector9.com. Race Formula: "perfect sharp edges", "natural finish", width a guess (1 mm more than the contact); the 71 is offset, the 74's page doesn't say. Butterballs: 40 mm of contact (38 at tactics.com, where the 47.2 mm of width come from), centerset, round, stone ground. */
  ['s9-race-74', 'Sector 9 Race Formula 74', { dia: 74, width: 62 /* guess */, patch: 61, duro: 75, lip: 'square', reb: 80, core: COBRA, off: OFFSET, skin: 'mold' }],
  ['s9-race-71', 'Sector 9 Race Formula 71', { dia: 71, width: 62 /* guess */, patch: 61, duro: 78, lip: 'square', reb: 80, core: COBRA, off: OFFSET, skin: 'mold' }],
  ['butterballs-70', 'Sector 9 Butterballs', { dia: 70, width: 47, patch: 40, duro: 80, lip: 'round', reb: 80, core: [37, 37], off: 0 }],
];
/** `core` on the board page is a share of the way from the middle to where the core ends flush with a lip. */
const part = ({ core: [coreDia, coreW], off, face = 'flat', disc = 'closed', skin = 'stone', ...w }) => ({ ...w, lipR: lipped(w).lipR, core: r1((200 * off) / (w.width - coreW)) || 0, coreDia, coreW, face, disc, skin });
export const REAL_WHEELS = ROWS.map(([id, name, row]) => [id, name, part(row)]);
