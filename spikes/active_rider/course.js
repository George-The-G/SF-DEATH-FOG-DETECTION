/* A test street: straight, wide, downhill toward +x, with bumps right across it. Same world API as the game (docs/game/CONTRACTS.md section 4),
   so today's skater and the new one ride exactly the same ground. No DOM, deterministic. */
import { TAU, cos, sin } from '../../site/v3/game/core/dmath.js';

/** One lap of bumps: [metres from the start, height, length]. It repeats every LAP metres. */
export const LAP = 200;
export const BUMPS = [[24, 0.10, 1.6], [48, 0.20, 3.2], [72, 0.30, 4.5], [98, 0.14, 1.8], [110, 0.24, 3.4], [122, 0.24, 3.4], [134, 0.24, 3.4], [168, 0.42, 6]];

/** createCourse({ grade, bumps }): y(x) and slope(x) of the ground, bumpAt(x), and `world` for the game's own skater. */
export function createCourse({ grade = 0.06, bumps = BUMPS, lap = LAP, halfW = 7 } = {}) {
  const local = (x) => x - Math.floor(x / lap) * lap;
  const find = (x) => { const u = local(x); for (const b of bumps) if (u >= b[0] && u <= b[0] + b[2]) return b; return null; };
  const rise = (x) => { const b = find(x); return b ? (b[1] / 2) * (1 - cos((TAU * (local(x) - b[0])) / b[2])) : 0; };
  const y = (x) => 1000 - grade * x + rise(x);
  const slope = (x) => { const b = find(x); return -grade + (b ? (b[1] / 2) * (TAU / b[2]) * sin((TAU * (local(x) - b[0])) / b[2]) : 0); };
  /** The next bump at or after x, less `back` metres: { x0, h, len }. */
  const next = (x) => { const lap0 = Math.floor(x / lap); for (let n = 0; n < 2; n++) for (const b of bumps) { const x0 = (lap0 + n) * lap + b[0]; if (x0 + b[2] >= x) return { x0, h: b[1], len: b[2] }; } return null; };
  const world = {
    minute: 0, nodes: [],
    surface(x, z, hx, hz, out = {}) {
      const g = slope(x), n = Math.sqrt(1 + g * g), side = hx < 0 ? -1 : 1;
      out.y = y(x); out.nx = -g / n; out.ny = 1 / n; out.nz = 0; out.onRoad = Math.abs(z) <= halfW; out.edge = 0; out.s = x; out.lat = z * side; out.halfW = halfW;
      out.tx = side; out.tz = 0; out.grade = g * side; out.node = -1; out.wet = 0; return out;
    },
    collide(x, z, r, out = {}) { out.x = x; out.z = z; out.nx = out.nz = 0; out.hits = 0; out.wedged = false; const lim = halfW - r; if (Math.abs(z) > lim) { out.nz = z > 0 ? -1 : 1; out.z = z > 0 ? lim : -lim; out.hits = 1; } return out; },
    nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0, s: x }), wetAt: () => 0,
  };
  return { grade, halfW, bumps, lap, y, slope, rise, next, world };
}
