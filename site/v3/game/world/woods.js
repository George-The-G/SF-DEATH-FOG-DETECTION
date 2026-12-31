/* Where the measured trees of a level end. They were measured by squares along the road, so a wood used to stop in a straight line and a right angle, which a wide screen shows from above. Here it thins out over the last EDGE metres of the
   outermost squares. Near a road nothing changes. */
import { hypot, sin } from '../core/dmath.js';
import { clearTrees, thin } from './endzone.js';
import { clearTurnouts } from './edge.js';
import { clearLines } from './power.js';

const SQUARE = 500, EDGE = 170, KEEP = 90; // m: a square of the measuring (tools/tracks), how wide the thinning is, how far beside a road every tree stays
const hash = (x, z) => { const s = sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

/** S: standing trees (readStand in render/trees.js). nearRoad(x, z, r) -> is a road within r metres. The same object where no tree goes. */
export function softEdge(S, nearRoad) {
  if (!S) return S; const key = (i, j) => i * 4096 + j, has = new Set(), cell = (v) => Math.floor(v / SQUARE); for (let k = 0; k < S.n; k++) has.add(key(cell(S.x[k]), cell(S.z[k])));
  /// How far it is to the next square without any tree, at most EDGE.
  const far = (x, z) => {
    const i = cell(x), j = cell(z), u = x - i * SQUARE, w = z - j * SQUARE; let d = EDGE;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if ((a || b) && !has.has(key(i + a, j + b))) d = Math.min(d, hypot(a < 0 ? u : a ? SQUARE - u : 0, b < 0 ? w : b ? SQUARE - w : 0));
    return d;
  };
  return thin(S, (k) => { const x = S.x[k], z = S.z[k], q = far(x, z) / EDGE; return q >= 1 || hash(x, z) < q * q * (3 - 2 * q) || nearRoad(x, z, KEEP); });
}

/// A level's trees as they stand in the game, drawn and solid (hard.js): out of the way of parked cars, turnouts and wires, and thinning out at the end. S: readStand(); power: the level's power.json, or null.
export const levelTrees = (S, world, power) => softEdge(clearLines(clearTurnouts(clearTrees(S, world.endZones || []), world), world, power), (x, z, r) => !!world.nearestRoad(x, z, r));
