/* Drawing scale. The simulation is in true metres; only render/ stretches it. */
export const VIEW_EX = 1.5;         // vertical stretch of the ground, same as the viewer
export const ENTITY_SCALE = 1.25;   // people and vehicles drawn a little larger than life so they read on a phone
/// Scene height of something `air` metres above ground at true height y.
export const drawY = (y, air = 0) => y * VIEW_EX + air * ENTITY_SCALE;
