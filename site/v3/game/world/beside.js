/* A place on the street to join someone from: a little uphill of them, facing down towards them, so that rolling brings you together. Plain geometry, no DOM. */
import { atan2, cos, sin } from '../core/dmath.js';

const STEP = 3, REACH = 40, FLAT = 0.02, STEEP = 0.45, KEEP_UP = 12; // metres a step, and to a street; slopes that count as flat, and as no street but a drop; most speed you arrive with (m/s)

/** at = { x, z, h, speed }: where they are. -> { x, z, h, speed }, about `far` metres up the street, already rolling if they are heading down it.
    On the flat it is behind them. Shorter where the street ends or a wall is in the way; with no street near, the very spot. */
export function besideOf(world, at, far = 15) {
  const sf = {}, hit = {}, high = (x, z) => world.surface(x, z, 0, 0, sf).y, r0 = world.nearestRoad(at.x, at.z, REACH); if (!r0) return { x: at.x, z: at.z, h: at.h || 0, speed: 0 };
  const h = at.h || 0, grade = (high(r0.x + r0.tx * 6, r0.z + r0.tz * 6) - high(r0.x - r0.tx * 6, r0.z - r0.tz * 6)) / 12, way = Math.abs(grade) > FLAT ? Math.sign(grade) : r0.tx * cos(h) + r0.tz * sin(h) > 0 ? -1 : 1;
  let dx = r0.tx * way, dz = r0.tz * way, x = r0.x, z = r0.z, best = { x, z, dx, dz };
  for (let gone = 0; gone < far; gone += STEP) {
    const r = world.nearestRoad(x + dx * STEP, z + dz * STEP, STEP * 2); if (!r) break;
    const moved = Math.sqrt((r.x - x) * (r.x - x) + (r.z - z) * (r.z - z)), turn = r.tx * dx + r.tz * dz; if (moved < STEP / 2 || Math.abs(high(r.x, r.z) - high(x, z)) > STEEP * moved) break; // a dead end, or another level
    if (Math.abs(turn) > 0.5) { dx = turn > 0 ? r.tx : -r.tx; dz = turn > 0 ? r.tz : -r.tz; } // across a junction the nearest street may be the crossing one: straight on
    x = r.x; z = r.z; if (!world.collide(x, z, 0.5, hit).hits) best = { x, z, dx, dz };
  }
  const down = atan2(-best.dz, -best.dx); return { x: best.x, z: best.z, h: down, speed: cos(down) * cos(h) + sin(down) * sin(h) > 0.7 ? Math.min(KEEP_UP, at.speed || 0) : 0 };
}
