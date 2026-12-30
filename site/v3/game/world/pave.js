/* What a road's surface is, where it is not good pavement: really bad pavement, or dirt (surface.json, written by tools/tracks/surface.py). No DOM, no three.js, deterministic.
   There is one kind of ride for all of them, and nothing here belongs to one level: a surface holds the wheels less, takes more speed, and is not even. What that does to a rider is his own physics
   (skater/board_sim.js feels the ground under each wheel, skater/ride2.js lets his knees take it up).
   world.surface answers three things more where there is one: grip, times what good pavement holds; drag, added to the wheels' rolling resistance; rough, 0 to 1, for the camera and the sound; pave, which of the kinds it is.
   And fine: how much of the short bumps there is that each wheel meets by itself (skater/grit.js).
   And shake: how steeply its bumps go up the way one looks, apart from out.bump, which is for single things like a speed hump: his knees go all loose over one of those, not for a whole road.
   world.pave exists only where createPave() was called. */
import { sin, cos, PI } from '../core/dmath.js';
import { hashStr } from '../core/hash.js';
import { GRIT } from '../skater/grit.js';

export const GOOD = 0, BAD = 1, DIRT = 2;
export const KINDS = ['good', 'bad', 'dirt'];           // as surface.json and level.toml name them
/// What each is like [ASSUMED, no measurement: loose dirt over a firm base; a paved road that is cracked and patched all over]. high: m, how far its bumps go up and down at most. fine: how much of the short bumps, which each wheel meets by itself (skater/grit.js), there is.
export const FEEL = [
  { grip: 1, drag: 0, rough: 0, high: 0, fine: 0 },
  { grip: 0.9, drag: 0.004, rough: 0.5, high: 0.006, fine: 0.5 },
  { grip: 0.62, drag: 0.018, rough: 1, high: 0.016, fine: 1.4 },
];
const SEAM = 3;                                         // m over which one becomes the other
/// The bumps: waves that cross each other, so that no two wheels meet the same one. Length (m), the way they run (rad), share of the height. The last two come and go over tens of metres: a road is worse in places.
const WAVES = [[2.7, 0.3, 0.34], [1.7, 1.9, 0.24], [1.1, 2.7, 0.18], [0.7, 0.9, 0.14], [0.53, 2.2, 0.1]].map(([l, a, h], i) => { const k = 2 * PI / l; return [k * cos(a), k * sin(a), h, i * 1.7]; });
const PATCH = [[0.19, 0.11], [-0.07, 0.23]];

/** Give a world its surfaces. file: surface.json, { v: 1, streets: { street: [[from, to, kind], ...] } } in m along it, or null. -> what to add to the world's id. */
export function createPave(world, file) {
  world.pave = null; if (!file) return '';
  if (file.v !== 1) throw new Error(`surface.json version ${file.v}`);
  const on = new Map(), under = world.surface, B = [0, 0];
  for (const [e, l] of Object.entries(file.streets)) on.set(Number(e), l.map(([a, b, k]) => { const kind = KINDS.indexOf(k); if (kind < 0 || !(b > a)) throw new Error(`surface.json: street ${e} from ${a} to ${b} is "${k}"`); return [a, b, kind]; }).sort((p, q) => p[0] - q[0]));
  /** The kind at a place of a street. */
  const kindAt = (e, s) => { const l = on.get(e); if (l) for (const q of l) if (s >= q[0] && s < q[1]) return q[2]; return GOOD; };
  /** Height of the bumps, of what the surface has at most, and how much that is a metre going (hx, hz). */
  function bumps(x, z, hx, hz) {
    let y = 0, d = 0; for (const [a, b, h, p] of WAVES) { const t = a * x + b * z + p; y += h * sin(t); d += h * cos(t) * (a * hx + b * hz); }
    const w = 0.7 + 0.15 * (sin(PATCH[0][0] * x + PATCH[0][1] * z) + sin(PATCH[1][0] * x + PATCH[1][1] * z)); B[0] = y * w; B[1] = d * w; return B;
  }
  world.surface = (x, z, hx = 0, hz = 0, out = {}, yHint = undefined) => {
    under(x, z, hx, hz, out, yHint); out.grip = 1; out.drag = out.rough = out.shake = out.fine = 0; out.pave = GOOD;
    const l = out.onRoad && out.edge >= 0 ? on.get(out.edge) : null; if (!l) return out;
    const s = out.s, a = kindAt(out.edge, s - SEAM / 2), b = kindAt(out.edge, s + SEAM / 2); out.pave = kindAt(out.edge, s); if (!(a || b)) return out;
    let t = 0; if (a !== b) for (const q of l) for (const c of [q[0], q[1]]) if (Math.abs(s - c) <= SEAM / 2) t = (s - c) / SEAM + 0.5; // how far over the seam
    const A = FEEL[a], Z = FEEL[b], mix = (k) => A[k] + (Z[k] - A[k]) * t; out.grip = mix('grip'); out.drag = mix('drag'); out.rough = mix('rough'); out.fine = mix('fine');
    const h = mix('high'); if (h) { bumps(x, z, hx, hz); out.y += h * B[0]; out.shake = h * B[1]; } // the road's own slope stays as it is: these are shorter than the board, and it feels them wheel by wheel
    return out;
  };
  world.pave = { kindAt, /** [[from, to, kind]] of a street, or null */ on: (e) => on.get(e) || null };
  return `-pave${hashStr(0x811c9dc5, JSON.stringify([file.streets, FEEL, GRIT])).toString(16)}`;
}
