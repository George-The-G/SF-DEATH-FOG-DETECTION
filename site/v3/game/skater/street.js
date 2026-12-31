/* The game's own streets as ground for the new skater: the questions slide.js asks of a course (see track.js), answered by world.surface. No DOM, deterministic.
   Make one for every rider: it is told each tick how high that rider is, so that a bridge and the street under it are not mixed up, and how hard the road curves up under the wheels.
   Both come from the rider's saved numbers, so nothing here has to be saved. */
import { cos, sin } from '../core/dmath.js';
import { newSurface } from '../sim/body.js';
import { bump } from '../world/hard.js';

/** createStreet(world): world as in docs/game/CONTRACTS.md section 4, or anything with surface(), collide() and nearestRoad(). */
export function createStreet(world) {
  const u = newSurface(), g = { y: 0, gx: 0, gz: 0, lift: 0 }, hit = { x: 0, z: 0, nx: 0, nz: 0, hits: 0, wedged: false }; let kx = NaN, kz = NaN, kh = NaN, ky = NaN, high;
  /** Everything about the ground at a spot, for someone going h. The same spot is asked about several times in a row, so the last answer is kept.
      bump: how steeply something laid on the street (a hump, a ramp, steps) goes up that way, on top of the street's own slope. Whoever lays it in world.surface adds to it. shake: the same of a surface that is uneven all over (world/pave.js). */
  const look = (x, z, h = 0) => { if (x !== kx || z !== kz || h !== kh || high !== ky) { u.bump = u.shake = u.fine = 0; world.surface(x, z, cos(h), sin(h), u, high); kx = x; kz = z; kh = h; ky = high; } return u; };
  const rails = [];
  return {
    world, street: true,
    /** Before a tick: how high the rider's ground is, and how hard it pushes up (m/s2) because it bends. */
    tell(y, lift) { high = y; g.lift = lift; },
    look, y: (x, z) => look(x, z, kx === x && kz === z ? kh : 0).y,
    /** How steeply it goes up the way the rider s goes. */
    slope: (x, s) => { const q = look(x, s.z, s.h); return q.ny > 0.2 ? -(q.nx * cos(s.h) + q.nz * sin(s.h)) / q.ny : 0; },
    at(x, z) { const q = look(x, z, kx === x && kz === z ? kh : 0), n = Math.max(0.2, q.ny); g.y = q.y; g.gx = -q.nx / n; g.gz = -q.nz / n; return g; },
    /** The grooves of the rails near a board, or null (world/rails.js near). */
    grooves: (x, z) => (world.rails && world.rails.near(x, z, 1.8, rails).length ? rails : null),
    keep: () => false, // nothing holds him on the road: houses and cars are met once a tick, in rider.js
    /** Houses, parked cars, barriers and trees where they are solid (world/hard.js). up: how far he is off the road, m; (ox, oz): where he came from in this tick. */
    walls: (x, z, r, up = 0, ox = x, oz = z) => bump(world, ox, oz, x, z, r, hit, high, up),
    nearest: (x, z) => world.nearestRoad(x, z, 400),
  };
}
