/* What each setting of the Skater and Board tabs does to the ride, as measured in the simulation. The page shows the text under the setting; without an entry it shows nothing, so an effect nobody measured is never claimed.
   Keys: 'deck.length', 'truck.angle', 'measure.kpb', 'stack.nut', 'bushing.duro' (or 'bushing.duro.bs' and '.rs' where the two bushings differ), 'wheels.dia', after the tables of skater/workshop.js;
   'weight'; 'gear.strength' and so on after the rows of gear.js. About 110 characters: it stands under a slider on a phone. What the part is, is said there (`say`). */
export const EFFECTS = {};
/** The first of these keys that has a text, or ''. */
export const effectOf = (...keys) => { for (const k of keys) if (Object.hasOwn(EFFECTS, k)) return EFFECTS[k]; return ''; };
