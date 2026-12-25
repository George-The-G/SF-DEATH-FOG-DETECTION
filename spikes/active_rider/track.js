/* A small test track: the same corner flat, banked and off camber, to the right and to the left, rolling downhill. Same questions as course.js, plus at(): what the ground does under a moving board.
   Nothing here knows about grip. A corner is only a bend in the road and a tilt of its surface; the rest is gravity and the board following the ground. No DOM, deterministic. */
import { sin, cos } from '../../site/v3/game/core/dmath.js';

export const CORNER = { r: 17, turn: 1.45, ease: 9, straight: 34 }; // radius in the middle of the road (m), rad it goes round, m over which bend and tilt come in, m between corners
/** name, tilt toward the inside of the corner in rise over run (21 degrees; 7 degrees the wrong way, about the most a street has) */
export const KINDS = [['flat', 0], ['banked', 0.38], ['off camber', -0.12]];
const D = 0.5, smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10));

/** createTrack({ grade, laps, only }): laps of right and left of each kind; only: 'flat', 'banked' or 'off camber', one right corner of that kind and a long way out. */
export function createTrack({ grade = 0.06, laps = 6, halfW = 4.5, only = null } = {}) {
  const C = CORNER, arc = C.turn * C.r, corners = []; let at0 = C.straight;
  for (let n = 0; n < (only ? 1 : laps); n++) for (const [name, tilt] of KINDS) { if (only && only !== name) continue; for (const dir of only ? [1] : [1, -1]) { corners.push({ name, dir, tilt, from: at0, to: at0 + arc + C.ease }); at0 += arc + C.ease + C.straight; } }
  const length = at0 + (only ? 60 : 0), N = Math.ceil(length / D) + 2, near = (s) => { for (const c of corners) if (s < c.to + 1) return s > c.from - 1 ? c : null; return null; };
  const share = (s) => { const c = near(s); return c ? smooth((s - c.from) / C.ease) * smooth((c.to - s) / C.ease) : 0; };
  const bend = (s) => { const c = near(s); return c ? (share(s) * c.dir) / C.r : 0; }, tilt = (s) => { const c = near(s); return c ? -share(s) * c.dir * c.tilt : 0; }; // tilt: rise for each metre to the right
  // the middle of the road as short arcs, each going on where the last one ended
  const X = new Float64Array(N + 1), Z = new Float64Array(N + 1), T = new Float64Array(N + 1), K = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) { K[i] = bend((i + 0.5) * D); if (i === N) break; const m = T[i] + (K[i] * D) / 2, u = (K[i] * D) / 2, chord = Math.abs(u) < 1e-6 ? D : (D * sin(u)) / u; X[i + 1] = X[i] + cos(m) * chord; Z[i + 1] = Z[i] + sin(m) * chord; T[i + 1] = T[i] + K[i] * D; }
  let last = 0; const on = { s: 0, l: 0, h: 0, k: 0 };
  /** Where on the road a spot is: s along it, l to the right of the middle, h the way the road goes there, k how it bends. */
  function find(x, z) {
    let i = last; const d = (j) => (x - X[j]) * cos(T[j]) + (z - Z[j]) * sin(T[j]); // how far past the start of piece j
    if (Math.abs(x - X[i]) + Math.abs(z - Z[i]) > 30) { let best = 1e9; for (let j = 0; j < N; j++) { const q = (x - X[j]) ** 2 + (z - Z[j]) ** 2; if (q < best) { best = q; i = j; } } }
    while (i > 0 && d(i) < 0) i--; while (i < N - 1 && d(i + 1) >= 0) i++; last = i;
    const k = K[i], dx = x - X[i], dz = z - Z[i], c = cos(T[i]), n = sin(T[i]), a = dx * c + dz * n, b = -dx * n + dz * c; // in the frame of the piece
const m = 1 - b * k, t = (a * k) / m, t2 = t * t; on.s = i * D + (a / m) * (1 - t2 / 3 + (t2 * t2) / 5); on.l = b - (a * t) / (1 + Math.sqrt(1 + t2)); on.h = T[i] + t * (1 - t2 / 3 + (t2 * t2) / 5); // a piece turns at most a few hundredths, so the series is exact enough, and smooth where the angle functions are not
    on.k = k; return on;
  }
  const height = (s, l) => 1000 - grade * s + tilt(s) * l, y = (x, z = 0) => { const o = find(x, z); return height(o.s, o.l); };
  const g = { y: 0, gx: 0, gz: 0, lift: 0 };
  /** Under a board at x, z going vx, vz: the height, how steeply it rises toward x and z, and lift, how hard the ground curves up along the way it goes (m/s2): a bank ridden round presses, a crest unloads. */
  function at(x, z, vx, vz) {
    const o = find(x, z), b = tilt(o.s), e = 0.25, b1 = (tilt(o.s + e) - tilt(o.s - e)) / (2 * e), b2 = (tilt(o.s + e) - 2 * b + tilt(o.s - e)) / (e * e), c = cos(o.h), n = sin(o.h), m = Math.max(0.3, 1 - o.k * o.l), ys = -grade + b1 * o.l, k1 = (bend(o.s + e) - bend(o.s - e)) / (2 * e);
    const vt = vx * c + vz * n, vn = -vx * n + vz * c, sd = vt / m; g.y = height(o.s, o.l); g.gx = (ys / m) * c - b * n; g.gz = (ys / m) * n + b * c;
    g.lift = b2 * o.l * sd * sd + 2 * b1 * sd * vn + (ys * (2 * o.k * sd * vn + sd * sd * k1 * o.l)) / m - b * o.k * sd * vt; return g;
  }
  /** The edge of the road holds: a kerb. Changes x, z, vx, vz of what it is given. */
  function keep(q) { const o = find(q.x, q.z), over = Math.abs(o.l) - halfW; if (over <= 0) return false; const side = o.l < 0 ? -1 : 1, nx = -sin(o.h) * side, nz = cos(o.h) * side, out = q.vx * nx + q.vz * nz; q.x -= nx * over; q.z -= nz * over; if (out > 0) { q.vx -= nx * out * 1.2; q.vz -= nz * out * 1.2; } return true; }
  const slope = () => -grade, spot = (s, l = 0) => { const i = Math.max(0, Math.min(N - 1, Math.floor(s / D))), w = s - i * D, m = T[i] + (K[i] * w) / 2, h = T[i] + K[i] * w; return { x: X[i] + cos(m) * w - sin(h) * l, z: Z[i] + sin(m) * w + cos(h) * l, h, y: height(s, l), tilt: tilt(s) }; };
  /** The corner a spot is in or comes to next, for its name. */
  const next = (s) => corners.find((c) => c.to > s) || null;
  const world = {
    minute: 0, nodes: [],
    surface(x, z, hx, hz, out = {}) {
      const q = at(x, z, 0, 0), l = Math.sqrt(1 + q.gx * q.gx + q.gz * q.gz), c = cos(on.h), n = sin(on.h), side = hx * c + hz * n < 0 ? -1 : 1; out.y = q.y; out.nx = -q.gx / l; out.ny = 1 / l; out.nz = -q.gz / l; out.onRoad = Math.abs(on.l) <= halfW; out.edge = 0; out.s = on.s; out.lat = on.l * side; out.halfW = halfW; out.tx = c * side; out.tz = n * side; out.grade = -grade * side; out.node = -1; out.wet = 0; return out;
    },
    collide(x, z, r, out = {}) { const o = find(x, z), over = Math.abs(o.l) - halfW + r, side = o.l < 0 ? -1 : 1; out.x = x; out.z = z; out.nx = out.nz = 0; out.hits = 0; out.wedged = false; if (over > 0) { const nx = sin(o.h) * side, nz = -cos(o.h) * side; out.nx = nx; out.nz = nz; out.x = x + nx * over; out.z = z + nz * over; out.hits = 1; } return out; },
    nearestRoad: (x, z) => { const o = find(x, z), p = spot(o.s); return { x: p.x, z: p.z, tx: cos(o.h), tz: sin(o.h), edge: 0, s: o.s }; }, wetAt: () => 0,
  };
  return { grade, halfW, length, corners, bumps: [], y, slope, rise: () => 0, at, find, keep, spot, next, world };
}
