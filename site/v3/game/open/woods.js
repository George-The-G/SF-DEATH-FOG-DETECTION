/* Where the measured trees of a level end. They were measured by squares along the road, so a wood used to stop in a straight line and a right angle, which a wide screen shows from above. Here it thins out over the last EDGE metres of the
   outermost squares. Near a road nothing changes. Only what is drawn: nothing collides with a tree. */
import { thin } from '../world/endzone.js';

const SQUARE = 500, EDGE = 170, KEEP = 90; // m: a square of the measuring (tools/tracks), how wide the thinning is, how far beside a road every tree stays
const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

/** S: standing trees (readStand in render/trees.js). nearRoad(x, z, r) -> is a road within r metres. The same object where no tree goes. */
export function softEdge(S, nearRoad) {
  if (!S) return S; const key = (i, j) => i * 4096 + j, has = new Set(), cell = (v) => Math.floor(v / SQUARE); for (let k = 0; k < S.n; k++) has.add(key(cell(S.x[k]), cell(S.z[k])));
  /// How far it is to the next square without any tree, at most EDGE.
  const far = (x, z) => {
    const i = cell(x), j = cell(z), u = x - i * SQUARE, w = z - j * SQUARE; let d = EDGE;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if ((a || b) && !has.has(key(i + a, j + b))) d = Math.min(d, Math.hypot(a < 0 ? u : a ? SQUARE - u : 0, b < 0 ? w : b ? SQUARE - w : 0));
    return d;
  };
  return thin(S, (k) => { const x = S.x[k], z = S.z[k], q = far(x, z) / EDGE; return q >= 1 || hash(x, z) < q * q * (3 - 2 * q) || nearRoad(x, z, KEEP); });
}
