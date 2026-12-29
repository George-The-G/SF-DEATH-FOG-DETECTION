/* Public stairways one can ride down: where the map has them, how they lie on the hill, and the ground they make. One shape for riding (world.surface) and drawing (render/stairs.js). No DOM, no three.js, deterministic.
   A stairway never goes down on its way up. Wherever it has gained the height of a step there is a step, so a steep part gets many and a flat part becomes a landing.
   A board rolls on the noses of the steps, not into each corner. What it costs him is in skater/rider.js (RIDER.steps).
   A line of the map that goes up one side and down the other, or across a street, becomes a flight each way.
   Left out: what stands mostly in houses, runs along a street, gains less than two steps or does not fit the hill. Worked out when somebody first comes near.
   world.stairs exists only where createStairs() was called. */
export const STEP_UP = 0.16;                            // m, the height of a step
const HALF = 1.2, REACH = 0.45, GAP = 0.8;              // m: half the width where the map has none; the first nose is met this far ahead; how far above him a stairway may be and still be the one he is on
const CELL = 32, EVERY = 0.5, LEAST = 2 * STEP_UP;      // m: look-up squares, how close the hill is looked at, the least height of a stairway
const STEEP = 0.85, STILTS = 3, WALLED = 0.25;          // steeper on the whole, this far (m) above the ground anywhere, or more of it in houses: the hill, the houses and the map don't agree
export const RAIL_UP = 0.9, RAIL_IN = 0.08;              // m: a handrail over the noses, and how far inside the edge it stands
const RAILED = 3;                                       // m from the first to the last step: a shorter flight has no rails; a longer one has them on both sides where the map does not say (3 in 4 of those it tells about have some)
const TURN = 1;                                         // m it goes down again before that is another flight and not a dip in the hill

const far = (dx, dz) => Math.sqrt(dx * dx + dz * dz);

/** Stairways: Int32, "SFST", how many, then of each: points, width (dm, 0 unknown) + 1000 * rails, x and z of every point (dm). rails: 1 the map says something, 2 left, 4 right, 8 in the middle, looking along the line. Written by tools/game/stairs.py. -> [{ half, rails, p: [[x, z]] }] */
export function parseStairs(buffer) {
  const v = new DataView(buffer), at = (i) => v.getInt32(i * 4, true); if (buffer.byteLength < 8 || at(0) !== 0x54534653) throw new Error('bad stairs file');
  const out = []; let i = 2; for (let k = at(1); k > 0; k--) { const n = at(i), w = at(i + 1) % 1000, rails = Math.floor(at(i + 1) / 1000); if (n < 2 || (i + 2 + n * 2) * 4 > buffer.byteLength) throw new Error('stairs file cut short'); i += 2; const p = []; for (let q = 0; q < n; q++, i += 2) p.push([at(i) / 10, at(i + 1) / 10]); out.push({ half: w ? Math.min(4, Math.max(0.5, w / 20)) : HALF, rails, p }); }
  return out;
}

/** Give a world its stairways; call it after createWalks(), so that they end on the sidewalk. */
export function createStairs(world, list) {
  const houses = world.walks ? world.walks.houses : world.collide, under = world.surface, U = {}, H = {}, cells = new Map(), laid = new Map();
  list.forEach((f, k) => { for (let q = 1; q < f.p.length; q++) { // the squares each piece touches
    const [ax, az] = f.p[q - 1], [bx, bz] = f.p[q], r = f.half + 1; for (let i = Math.floor((Math.min(ax, bx) - r) / CELL); i <= Math.floor((Math.max(ax, bx) + r) / CELL); i++) for (let j = Math.floor((Math.min(az, bz) - r) / CELL); j <= Math.floor((Math.max(az, bz) + r) / CELL); j++) { const c = i * 65536 + j, l = cells.get(c); if (!l) cells.set(c, [k]); else if (l[l.length - 1] !== k) l.push(k); }
  } });

  // @sec: lay
  /** The flights of a stairway of the map, laid on the hill; none where it does not fit. The map may draw one line up one side and down the other, or across a street, so it is cut where it meets a street and where it turns from up to down. */
  function lay(k) {
    let out = laid.get(k); if (out) return out; laid.set(k, out = []); const f = list[k], P = f.p, at = [0]; for (let i = 1; i < P.length; i++) at.push(at[i - 1] + far(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const L = at[at.length - 1]; if (!(L > 0.6)) return out; const n = Math.max(2, Math.ceil(L / EVERY) + 1), d = L / (n - 1), x = [], z = [], y = [], street = [], paved = [];
    for (let i = 0, q = 1; i < n; i++) { const s = i * d; while (q < P.length - 1 && at[q] < s) q++; const t = Math.min(1, Math.max(0, (s - at[q - 1]) / (at[q] - at[q - 1] || 1))); x.push(P[q - 1][0] + t * (P[q][0] - P[q - 1][0])); z.push(P[q - 1][1] + t * (P[q][1] - P[q - 1][1])); under(x[i], z[i], 0, 0, U); street.push(U.onRoad); paved.push(!!U.paved); const y0 = U.y; let v = y0;
      const px = P[q][0] - P[q - 1][0], pz = P[q][1] - P[q - 1][1], l = f.half / (far(px, pz) || 1); for (const o of [-.5, .5, -1, 1]) { under(x[i] - pz * l * o, z[i] + px * l * o, 0, 0, U, y0); if (!U.onRoad && U.y < v + (o * o < 1 ? 2 : 1)) v = Math.max(v, U.y); } y.push(v); } // on a slope to the side it lies on the higher edge of the ground, so that no grass comes through
    for (let i = 0; i < n;) { if (street[i]) { i++; continue; } let j = i; while (j < n && !street[j]) j++; // from street to street
      let a = i, b = j; while (a < b && paved[a]) a++; while (b > a && paved[b - 1]) b--; if (a > i) a--; if (b < j) b++; // it begins half a metre on the sidewalk, or where the street ends
      for (const [p, q] of turns(y, a, b - 1)) { const o = flight(k, f.half, d, x.slice(p, q + 1), z.slice(p, q + 1), y.slice(p, q + 1)); if (o) out.push(o); } i = j; }
    return out;
  }
  /** The stretches between the high and low places from a to b, leaving out dips and humps of less than TURN: [[from, to]]. */
  function turns(y, a, b) {
    const cut = [a]; let hi = a, lo = a, way = 0; for (let i = a + 1; i <= b; i++) {
      if (y[i] > y[hi]) hi = i; if (y[i] < y[lo]) lo = i;
      if (way >= 0 && y[hi] - y[i] > TURN) { if (way > 0 || y[hi] - y[a] > TURN) cut.push(hi); way = -1; lo = i; hi = i; } else if (way <= 0 && y[i] - y[lo] > TURN) { if (way < 0 || y[a] - y[lo] > TURN) cut.push(lo); way = 1; hi = i; lo = i; }
    }
    cut.push(b); const out = []; for (let i = 1; i < cut.length; i++) if (cut[i] - cut[i - 1] > 1) out.push([cut[i - 1], cut[i]]); return out;
  }
  /** One flight: { x, z, tx, tz, y (from the bottom, every d metres), n, d, half, lo, hi, up (height of a step), noses: [[s, y]] }, or null where it does not fit the hill or the houses. */
  function flight(k, half, d, x, z, y) {
    const n = x.length; let wall = 0; for (let i = 0; i < n; i++) if (houses(x[i], z[i], 0.25, H).hits) wall++; if (wall > n * WALLED) return null;
    let bars = list[k].rails; if (!bars) bars = 7; if (y[0] > y[n - 1]) { for (const l of [x, z, y]) l.reverse(); bars = (bars & 9) | (bars & 2) << 1 | (bars & 4) >> 1; } const lo = y[0], hi = y[n - 1]; if (!(hi - lo >= LEAST) || (hi - lo) / ((n - 1) * d) > STEEP) return null;
    const hill = y; let top = lo; y = Float64Array.from(y, (v) => (top = Math.min(hi, Math.max(top, v)))); y[n - 1] = hi; if (y.some((v, i) => v - hill[i] > STILTS)) return null;
    const m = Math.max(2, Math.round((hi - lo) / STEP_UP)), up = (hi - lo) / m, noses = []; for (let i = 1; i < n; i++) while (noses.length < m && y[i] > lo + noses.length * up + 1e-9) { const v = lo + noses.length * up, s = (i - 1 + Math.max(0, v - y[i - 1]) / (y[i] - y[i - 1])) * d; noses.push([s, v + up]); }
    const out = { k, rails: bars, x, z, y, n, d, half, lo, hi, up, noses, tx: [], tz: [] }; if (noses[noses.length - 1][0] - noses[0][0] < RAILED) out.rails = 0; for (let i = 0; i < n; i++) { const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1), l = far(x[q] - x[p], z[q] - z[p]) || 1; out.tx.push((x[q] - x[p]) / l); out.tz.push((z[q] - z[p]) / l); }
    return out;
  }

  // @sec: ride
  /** The line over the noses at s: what a board rolls on. */
  function line(f, s) {
    const N = f.noses; let a = 0, b = N.length; while (a < b) { const m = (a + b) >> 1; if (N[m][0] <= s) a = m + 1; else b = m; } // a: the first nose ahead
    if (a === 0) return f.lo + f.up * Math.max(0, 1 - (N[0][0] - s) / REACH); if (a === N.length) return f.hi; const [s0, y0] = N[a - 1], [s1, y1] = N[a], c = Math.max(s0, s1 - Math.max(REACH, 2 * f.up)); return s <= c ? y0 : y0 + (y1 - y0) * (s - c) / (s1 - c || 1); // on a landing it is level until just before the next step
  }
  /** The stairway under a point, the highest one within reach of height y: { f, s, lat, y } or null. */
  function at(x, z, y) {
    const l = cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)); if (!l) return null; let best = null;
    for (const k of l) for (const f of lay(k)) {
      let D = 1e9, s = 0, lat = 0; for (let i = 0; i < f.n - 1; i++) { const dx = f.x[i + 1] - f.x[i], dz = f.z[i + 1] - f.z[i], L2 = dx * dx + dz * dz || 1, t = ((x - f.x[i]) * dx + (z - f.z[i]) * dz) / L2; if ((i === 0 && t < 0) || (i === f.n - 2 && t > 1)) continue; const c = Math.min(1, Math.max(0, t)), ex = x - f.x[i] - c * dx, ez = z - f.z[i] - c * dz, q = ex * ex + ez * ez; if (q < D) { D = q; s = (i + c) * f.d; lat = (ez * dx - ex * dz) / Math.sqrt(L2); } }
      if (D > f.half * f.half) continue; const v = line(f, s); if (y !== undefined && v > y + GAP) continue; if (!best || v > best.y) best = { f, s, lat, y: v };
    }
    return best;
  }
  world.surface = (x, z, hx = 0, hz = 0, out = {}, yHint = undefined) => {
    under(x, z, hx, hz, out, yHint); out.steps = false; if (out.onRoad) return out; const b = at(x, z, yHint); if (!b || b.y < out.y - 0.02) return out;
    const e = 0.4, f = b.f, len = (f.n - 1) * f.d, s0 = Math.max(0, b.s - e), s1 = Math.min(len, b.s + e), slope = (line(f, s1) - line(f, s0)) / (s1 - s0), i = Math.min(f.n - 1, Math.round(b.s / f.d)), l = Math.sqrt(1 + slope * slope);
    out.y = b.y; out.nx = -f.tx[i] * slope / l; out.ny = 1 / l; out.nz = -f.tz[i] * slope / l; out.grade = slope * (f.tx[i] * out.tx + f.tz[i] * out.tz); out.paved = true; out.lift = 0; out.kerb = 0; out.steps = slope > 0.08; return out; // level on a landing: it rolls like a sidewalk
  };
  /** Where the handrails of a flight stand: metres right of its middle. They are only drawn, he rolls through them. */
  const railsOf = (f) => { const o = []; if (f.rails & 2) o.push(RAIL_IN - f.half); if (f.rails & 4) o.push(f.half - RAIL_IN); if (f.rails & 8) o.push(0); return o; };
  world.stairs = { railsOf, line, count: list.length, lay, at, /** a place on each, for the drawing */ middles: list.map((f) => f.p[f.p.length >> 1]) };
  return world.stairs;
}
