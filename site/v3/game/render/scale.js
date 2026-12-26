/* Drawing scale. The simulation is in true metres; only render/ stretches it. */
export let VIEW_EX = 1.5;           // vertical stretch of the ground (default 1.5 for SF; overridable per track or ?ex=)
export const ENTITY_SCALE = 1.25;   // people and vehicles drawn a little larger than life so they read on a phone
export const SKATER_SCALE = ENTITY_SCALE * 0.85; // skaters and their boards, which looked too big for the street (George, 2026-12-23)
/// Set vertical exaggeration before building renderers (live ES binding updates all render modules).
export function setViewEx(v) { if (Number.isFinite(v) && v > 0) VIEW_EX = v; }
/// Scene height of something `air` metres above ground at true height y.
export const drawY = (y, air = 0) => y * VIEW_EX + air * ENTITY_SCALE;
