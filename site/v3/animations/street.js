/* An endless straight street for riders to be simulated on: the Compare tab here and the form check (spikes/playgrounds/form). */
import { createPave } from '../game/world/pave.js';
/** kind: 'good', or 'bad' and 'dirt' for the game's own rough surfaces. grade: m down for each m along it. */
export function street(kind, grade) {
  const ny = 1 / Math.sqrt(1 + grade * grade), w = { minute: 0, collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }),
    surface: (x, z, dx, dz, o) => Object.assign(o, { y: -x * grade, nx: grade * ny, ny, nz: 0, wet: 0, onRoad: true, edge: 0, node: 0, s: x + 5e4 }) };
  if (kind !== 'good') createPave(w, { v: 1, streets: { 0: [[0, 1e5, kind]] } });
  return w;
}
