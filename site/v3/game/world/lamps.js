/* Street lamps: where the known ones of a level stand, and what a lamp is made of (the build rules, docs/BUILD_RULES.md). San Francisco's stand by rule along its streets (lampPosts in render/city.js) and look the same.
   Only for the eye: nothing here collides. No DOM, no three.js, deterministic. */
import { hypot } from '../core/dmath.js';

export const LAMP_H = 7.5, ARM = 1.7;                 // m: height of the light over the street, how far it hangs out toward the middle
const POST = 0.16, BAR = 0.08, HEAD = [0.24, 0.62], C = [0.125, 0.14, 0.17];
const REACH = 30, KERB = 0.5, SAME = [5, 2], APART = 8; // m: how far a lamp may be from the middle of its street, beside the kerb like the signs, how near a wooden pole is the lamp's own (from photos, from the map), two of the list that are one

/** The lamps of lamps.json as posts of their streets, like lampPosts(): [{ e, s, lat, x, z, y, tx, tz, grade, side, half, h, pole }]. pole: it hangs on a wooden pole that stands there already. After world.overhead. */
export function placeLamps(world, data) {
  const out = [], g = world.graph, P = {}, sf = {};
  for (const [dx, dz, mapped] of data.lamps) {
    let x = dx / 10, z = dz / 10; const near = world.overhead ? world.overhead.near(x, z, SAME[mapped]).poles.map((p) => [hypot(p[0] - x, p[2] - z), p]).filter(([d]) => d < SAME[mapped]).sort((a, b) => a[0] - b[0])[0] : null;
    const pole = near ? near[1] : null; if (pole) [x, , z] = pole;
    const r = world.road.nearest(x, z, REACH); if (!r || g.edgeFlags[r.edge] & 3) continue; // no street, or a tunnel or bridge
    const half = g.edgeHalfW[r.edge], d = (x - r.x) * -r.tz + (z - r.z) * r.tx, side = d < 0 ? -1 : 1, lat = pole ? d : side * Math.max(Math.abs(d), half + KERB); // photos have the light, which hangs over the street
    world.road.along(r.edge, r.s, lat, P); if (!pole) { x = P.x; z = P.z; }
    if (out.some((q) => hypot(q.x - x, q.z - z) < APART)) continue;
    world.surface(x, z, 0, 0, sf); if (sf.onRoad || world.collide && world.collide(x, z, 0.15, {}).hits) continue; // some other street, or a wall
    const y = sf.y + (sf.kerb || 0); out.push({ e: r.edge, s: r.s, lat, x, z, y, tx: P.tx, tz: P.tz, grade: P.grade, side, half, h: pole ? Math.min(LAMP_H, pole[3] - y - 0.4) : LAMP_H, pole: !!pole, ok: true });
  }
  return out;
}

/** A lamp as an object of the build rules. p: a post as above. foot: height at which it ends in the ground. ex: how much steeper heights are drawn. */
export function lampObject(p, foot, ex = 1) {
  const y = p.y * ex + (p.h || LAMP_H), ux = p.tz * p.side, uz = -p.tx * p.side, at = (d, h) => [p.x + ux * d, h, p.z + uz * d], root = [p.x, foot * ex, p.z]; // u: toward the street
  return { parts: [{ a: root, b: at(0, y), w: POST, c: C, there: !!p.pole }, { a: at(0, y - 0.05), b: at(ARM - HEAD[1], y), w: BAR, c: C }, { a: at(ARM - HEAD[1], y), b: at(ARM, y), w: HEAD[0], c: C }], holds: { light: at(ARM - HEAD[1] / 2, y) }, feet: [root] };
}
