/* Public stairways one can ride down: where the map has them, how they lie on the hill, and the ground they make. One shape for riding (world.surface) and drawing (render/stairs.js). No DOM, no three.js, deterministic.
   A stairway never goes down on its way up. Wherever it has gained the height of a step there is a step, so a steep part gets many and a flat part becomes a landing.
   A board rolls on the noses of the steps, not into each corner. What it costs him is in skater/rider.js (RIDER.steps).
   A line of the map that goes up one side and down the other, or across a street, becomes a flight each way.
   Left out: what stands mostly in houses, runs along a street, gains less than two steps or does not fit the hill. Worked out when somebody first comes near.
   world.stairs exists only where createStairs() was called. */
export const STEP_UP = 0.15;                            // m, the height of a step: the middle of 245 stairways whose steps the map counts
const HALF = 1.2, REACH = 0.45, GAP = 0.8;              // m: half the width where the map has none; the first nose is met this far ahead; how far above him a stairway may be and still be the one he is on
const CELL = 32, EVERY = 0.5, LEAST = 2 * STEP_UP;      // m: look-up squares, how close the hill is looked at, the least height of a stairway
const STEEP = 0.85, STILTS = 3, WALLED = 0.25;          // steeper on the whole, this far (m) above the ground anywhere, or more of it in houses: the hill, the houses and the map don't agree
export const RAIL_UP = 0.9, RAIL_IN = 0.08;              // m: a handrail over the noses, and how far inside the edge it stands
const PITCH = 1.2, GIVE = 0.3;                          // for his knees (out.bump, skater/street.js): how steep a stairway is over so many m each way, not step by step, which would hammer them; and how much of that they take up. A stairway is long, so most of it carries all of him
const RAILED = 3;                                       // m from the first to the last step: a shorter flight has no rails; a longer one has them on both sides where the map does not say (3 in 4 of those it tells about have some)
const UNEVEN = 0.8, OTHER = 1;                          // m: a landing is not levelled where the game's hill differs more from the survey under it; where hill and survey disagree by more than this (and 0.15 of its height) along a stairway, it lies on the hill
const MEET = 0.8;                                        // m: a stairway that ends on another one takes its height, if that is no farther from the hill
const LEVEL = 0.12, PLATFORM = 12, HANG = 8;            // a measured stretch flatter than this and not longer (m) than that is a landing; a longer climb takes the hill's height again every HANG m
const BURIED = 0.2;                                     // m: where a landing would lie deeper than this in the hill, the stairway climbs along with the hill instead
const TURN = 1;                                         // m it goes down again before that is another flight and not a dip in the hill

const far = (dx, dz) => Math.sqrt(dx * dx + dz * dz);

/** Stairways: Int32, "SFS2", how many, then of each: parts, rails, and of each part: points, width (dm, 0 unknown), heights, points of the map's own line (0 where that is the same), x and z of every point (dm), of both lines, and for every height how far along (dm) and how high (cm). A part is straight or bends gently; at a corner the next one begins. Heights only where the laser survey shows the stairway.
    rails: 1 the map says something, 2 left, 4 right, 8 in the middle, looking along the line. Written by tools/game/stairs.py. -> [{ rails, p: [[x, z]] of all, parts: [{ half, p, map, h: [[s, y]] or null }] }] */
export function parseStairs(buffer) {
  const v = new DataView(buffer), at = (i) => { if (i * 4 + 4 > buffer.byteLength) throw new Error('stairs file cut short'); return v.getInt32(i * 4, true); }; if (buffer.byteLength < 8 || at(0) !== 0x32534653) throw new Error('bad stairs file');
  const out = []; let i = 2; for (let k = at(1); k > 0; k--) {
    const parts = [], rails = at(i + 1); let m = at(i); if (m < 1) throw new Error('bad stairs file'); i += 2;
    for (; m > 0; m--) { const n = at(i), w = at(i + 1), c = at(i + 2), n1 = at(i + 3), p = [], map = [], h = []; if (n < 2) throw new Error('bad stairs file'); i += 4; for (let q = 0; q < n; q++, i += 2) p.push([at(i) / 10, at(i + 1) / 10]); for (let q = 0; q < n1; q++, i += 2) map.push([at(i) / 10, at(i + 1) / 10]); for (let q = 0; q < c; q++, i += 2) h.push([at(i) / 10, at(i + 1) / 100]); parts.push({ half: w ? Math.min(5, Math.max(0.45, w / 20)) : HALF, p, map: n1 > 1 ? map : p, h: c > 1 ? h : null }); }
    out.push({ rails, p: parts.flatMap((o) => o.p), parts });
  }
  return out;
}

/** Give a world its stairways; call it after createWalks(), so that they end on the sidewalk. */
export function createStairs(world, list) {
  const houses = world.walks ? world.walks.houses : world.collide, under = world.surface, U = {}, H = {}, cells = new Map(), laid = new Map();
  list.forEach((f, k) => { for (const f1 of f.parts) for (let q = 1; q < f1.p.length; q++) { // the squares each piece touches
    const [ax, az] = f1.p[q - 1], [bx, bz] = f1.p[q], r = f1.half + (f1.map === f1.p ? 1 : 3.5); for (let i = Math.floor((Math.min(ax, bx) - r) / CELL); i <= Math.floor((Math.max(ax, bx) + r) / CELL); i++) for (let j = Math.floor((Math.min(az, bz) - r) / CELL); j <= Math.floor((Math.max(az, bz) + r) / CELL); j++) { const c = i * 65536 + j, l = cells.get(c); if (!l) cells.set(c, [k]); else if (l[l.length - 1] !== k) l.push(k); }
  } });

  // @sec: lay
  /** The flights of a stairway of the map, laid on the hill; none where it does not fit. The map may draw one line up one side and down the other, or across a street, so it is cut where it meets a street and where it turns from up to down. */
  function lay(k) {
    let out = laid.get(k); if (out) return out; laid.set(k, out = []); let all = list[k].parts; if (all.some((f) => f.map !== f.p && walled(f.p)) && !all.some((f) => walled(f.map))) all = all.map((f) => ({ ...f, p: f.map })); const m = all.length, ends = new Array(m).fill(null), made = new Array(m), flat = all.map((f, i) => !!f.h && i > 0 && i < m - 1 && Math.abs(f.h[0][1] - f.h[f.h.length - 1][1]) < 0.4);
    const joint = all.map((f, i) => { if (i === m - 1) return null; const v = f.map[f.map.length - 1]; const w = Math.min(f.half, all[i + 1].half) * 0.7, y0 = (under(v[0], v[1], 0, 0, U), U.y); let y = y0; const e = f.p[f.p.length - 1], g = all[i + 1].p[0]; for (const [a, b] of [[v[0] - w, v[1] - w], [v[0] + w, v[1] - w], [v[0] - w, v[1] + w], [v[0] + w, v[1] + w], e, g]) { under(a, b, 0, 0, U, y0); if (!U.onRoad && U.y < y0 + 2) y = Math.max(y, U.y); } return y; }), over = (f, end) => { const v = f.map[end ? f.map.length - 1 : 0], n = f.p.length, e = f.p[end ? n - 1 : 0], q = f.p[end ? n - 2 : 1], l = far(e[0] - q[0], e[1] - q[1]) || 1; return Math.max(0, 2 * ((e[0] - v[0]) * (e[0] - q[0]) + (e[1] - v[1]) * (e[1] - q[1])) / l); }; // a corner is level as far as the next part is wide
    for (const now of [true, false]) all.forEach((f, i) => { if (flat[i] !== now) return; const P = f.p, n = P.length, a = i > 0 ? (ends[i - 1] && flat[i - 1] ? ends[i - 1][1] : now ? null : joint[i - 1]) : other(k, P[0], P[1]), b = i < m - 1 ? (ends[i + 1] && flat[i + 1] ? ends[i + 1][0] : now ? null : joint[i]) : other(k, P[n - 1], P[n - 2]); ends[i] = []; made[i] = part(k, f, i > 0 && i < m - 1, a, b, i > 0 ? over(f, 0) : 0, i < m - 1 ? over(f, 1) : 0, ends[i]); }); // landings between parts first, the climbs end on them
    out.push(...made.flat()); if (out.every((f) => !f.noses.length)) out.length = 0; return out;
  }
  /** Does a line run through houses? The game's houses may stand half a metre beside the real ones; then the map's own line is taken, with the measured width and heights. */
  const walled = (p) => { let n = 0, bad = 0; for (let i = 1; i < p.length; i++) { const m = Math.max(1, Math.ceil(far(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))); for (let q = 0; q <= m; q++) { n++; if (houses(p[i - 1][0] + (p[i][0] - p[i - 1][0]) * q / m, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * q / m, 0.25, H).hits) bad++; } } return bad > n * WALLED * 0.8; };
  /** The height of an earlier stairway of the file just beyond the end p of stairway k, seen from q; null if there is none. What others end on comes first in the file, so everybody gets the same whoever is near first. */
  function other(k, p, q) {
    const l = far(p[0] - q[0], p[1] - q[1]) || 1, x = p[0] + (p[0] - q[0]) / l * 0.4, z = p[1] + (p[1] - q[1]) / l * 0.4; let y = null;
    under(x, z, 0, 0, U); const hill = U.y; for (const j of cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) || []) if (j < k) for (const f of lay(j)) { const b = on(f, x, z); if (b && (y === null || b.y > y)) y = b.y; } return y !== null && Math.abs(y - hill) > MEET ? null : y;
  }
  /** The flights of one part. joins: it lies between two others, so it is there even if it is level. from, to: heights it must meet at its ends, or null, and stays at for a0 and a1 m; ends: gets its own. */
  function part(k, f, joins, from, to, a0, a1, ends) {
    const out = [], P = f.p, at = [0]; for (let i = 1; i < P.length; i++) at.push(at[i - 1] + far(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const L = at[at.length - 1]; if (!(L > 0.6)) return out; const n = Math.max(2, Math.ceil(L / EVERY) + 1), d = L / (n - 1), x = [], z = [], y = [], street = [], paved = [];
    for (let i = 0, q = 1; i < n; i++) { const s = i * d; while (q < P.length - 1 && at[q] < s) q++; const t = Math.min(1, Math.max(0, (s - at[q - 1]) / (at[q] - at[q - 1] || 1))); x.push(P[q - 1][0] + t * (P[q][0] - P[q - 1][0])); z.push(P[q - 1][1] + t * (P[q][1] - P[q - 1][1])); under(x[i], z[i], 0, 0, U); street.push(U.onRoad); paved.push(!!U.paved); const y0 = U.y; let v = y0;
      const px = P[q][0] - P[q - 1][0], pz = P[q][1] - P[q - 1][1], l = f.half / (far(px, pz) || 1); for (const o of f.h && joins ? [-.5, .5] : [-.5, .5, -1, 1]) { under(x[i] - pz * l * o, z[i] + px * l * o, 0, 0, U, y0); if (!U.onRoad && U.y < v + (o * o < 1 ? 2 : 1)) v = Math.max(v, U.y); } y.push(v); }
        const ground = y.slice(), f0 = Math.min(n >> 1, Math.floor(a0 / d)), f1 = Math.max(n >> 1, n - 1 - Math.floor(a1 / d)), a = from === null ? 0 : from - y[f0], b = to === null ? 0 : to - y[f1];
    if (f.h) fit(y, f.h, d, L, from, to, f0, f1, joins ? 1e9 : PLATFORM); else for (let i = 0; i < n; i++) y[i] = from !== null && i <= f0 ? from : to !== null && i >= f1 ? to : y[i] + Math.max(0, 1 - (i - f0) * d / 4) * a + Math.max(0, 1 - (f1 - i) * d / 4) * b;
    if (joins && Math.max(...y) - Math.min(...y) < LEAST) y.fill(from === null && to === null ? Math.max(...y) : from === null ? to : from);
    ends.push(y[0], y[n - 1]); // on a slope to the side it lies on the higher edge of the ground, so that no grass comes through
    for (let i = 0; i < n;) { if (street[i]) { i++; continue; } let j = i; while (j < n && !street[j]) j++; // from street to street
      let a = i, b = j; while (a < b && paved[a]) a++; while (b > a && paved[b - 1]) b--; if (a > i) a--; if (b < j) b++; // it begins half a metre on the sidewalk, or where the street ends
      for (const [p, q] of turns(y, a, b - 1)) { const o = flight(k, f.half, joins, d, x.slice(p, q + 1), z.slice(p, q + 1), y.slice(p, q + 1), ground.slice(p, q + 1)); if (o) out.push(o); } i = j; }
    return out;
  }
  /** The measured shape on the game's hill: landings stay level, the climbs between them take up the difference, and it is nowhere below the hill. y: the hill on the way, becomes the stairway. h: measured heights. */
  function fit(y, h, d, L, from, to, f0, f1, longest) {
    const n = y.length, m = [], c = [], end = h[h.length - 1][0] || 1; for (let i = 0, q = 1; i < n; i++) { const s = i * d / L * end; while (q < h.length - 1 && h[q][0] < s) q++; const [a, u] = h[q - 1], [b, v] = h[q]; m.push(u + (v - u) * Math.min(1, Math.max(0, (s - a) / (b - a || 1)))); c.push(y[i] - m[i]); }
    if (Math.max(...c) - Math.min(...c) > OTHER + 0.15 * Math.abs(m[n - 1] - m[0])) { if (from !== null) for (let i = 0; i <= f0; i++) y[i] = from; if (to !== null) for (let i = f1; i < n; i++) y[i] = to; return; }
    const fixed = new Array(n).fill(null); for (let i = 0; i < n - 1;) { let j = i; while (j < n - 1 && Math.abs(m[j + 1] - m[j]) < LEVEL * d) j++; if (j === i) { i++; continue; } if ((j - i) * d >= 0.7 && (j - i) * d <= longest) { let top = -1e9, most = -1e9, low = 1e9; for (let q = i; q <= j; q++) { most = Math.max(most, c[q]); low = Math.min(low, c[q]); if ((q > i && q < j) || j - i < 3) top = Math.max(top, y[q]); } if (most - low > UNEVEN) { i = j; continue; } if (i === 0 && from !== null && Math.abs(from - top) < UNEVEN) top = from; if (j === n - 1 && to !== null && Math.abs(to - top) < UNEVEN) top = to; for (let q = i; q <= j; q++) fixed[q] = top; } i = j; } // a landing
    if (from !== null) for (let i = 0; i <= f0; i++) fixed[i] = from; if (to !== null) for (let i = f1; i < n; i++) fixed[i] = to;
    let a = -1; for (let i = 0; i < n; i++) if (fixed[i] !== null || i === 0 || i === n - 1 || (a >= 0 && (i - a) * d >= HANG)) { // between two such places
      const v = fixed[i] === null ? y[i] : fixed[i]; if (a >= 0) { const c0 = y[a] - m[a], c1 = v - m[i]; for (let q = a + 1; q < i; q++) y[q] = Math.max(y[q], m[q] + c0 + (c1 - c0) * (q - a) / (i - a)); } y[i] = v; a = i;
    }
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
  function flight(k, half, joins, d, x, z, y, ground) {
    const n = x.length; let wall = 0; for (let i = 0; i < n; i++) if (houses(x[i], z[i], 0.25, H).hits) wall++; if (wall > n * WALLED) return null;
    let bars = list[k].rails; if (!bars) bars = 7; if (y[0] > y[n - 1]) { for (const l of [x, z, y, ground]) l.reverse(); bars = (bars & 9) | (bars & 2) << 1 | (bars & 4) >> 1; } const lo = y[0], hi = y[n - 1]; if (!(hi - lo >= LEAST)) { if (!joins) return null; } else if ( (hi - lo) / ((n - 1) * d) > STEEP) return null; const level = !(hi - lo >= LEAST);
    const hill = y; let top = lo; y = Float64Array.from(y, (v, i) => (top = Math.min(hi, Math.max(top, i > 0 && ground[i] > v + BURIED ? ground[i] : v)))); y[n - 1] = hi; if (y.some((v, i) => v - hill[i] > STILTS)) return null;
    const m = level ? 0 : Math.max(2, Math.round((hi - lo) / STEP_UP)), up = level ? STEP_UP : (hi - lo) / m, noses = []; for (let i = 1; i < n; i++) while (noses.length < m && y[i] > lo + noses.length * up + 1e-9) { const v = lo + noses.length * up, s = (i - 1 + Math.max(0, v - y[i - 1]) / (y[i] - y[i - 1])) * d; noses.push([s, v + up]); }
    const out = { k, rails: bars, x, z, y, n, d, half, lo, hi, up, noses, tx: [], tz: [] }; if (level) { out.lo = hi; out.rails = 0; } else if (noses[noses.length - 1][0] - noses[0][0] < RAILED) out.rails = 0; for (let i = 0; i < n; i++) { const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1), l = far(x[q] - x[p], z[q] - z[p]) || 1; out.tx.push((x[q] - x[p]) / l); out.tz.push((z[q] - z[p]) / l); }
    return out;
  }

  // @sec: ride
  /** The line over the noses at s: what a board rolls on. */
  function line(f, s) {
    const N = f.noses; if (!N.length) return f.hi; let a = 0, b = N.length; while (a < b) { const m = (a + b) >> 1; if (N[m][0] <= s) a = m + 1; else b = m; } // a: the first nose ahead
    if (a === 0) return f.lo + f.up * Math.max(0, 1 - (N[0][0] - s) / REACH); if (a === N.length) return f.hi; const [s0, y0] = N[a - 1], [s1, y1] = N[a], c = Math.max(s0, s1 - Math.max(REACH, 2 * f.up)); return s <= c ? y0 : y0 + (y1 - y0) * (s - c) / (s1 - c || 1); // on a landing it is level until just before the next step
  }
  /** Where a point is on a flight: { s, lat (to its right), y }, or null beside it. */
  function on(f, x, z) {
    let D = 1e9, s = 0, lat = 0; for (let i = 0; i < f.n - 1; i++) { const dx = f.x[i + 1] - f.x[i], dz = f.z[i + 1] - f.z[i], L2 = dx * dx + dz * dz || 1, t = ((x - f.x[i]) * dx + (z - f.z[i]) * dz) / L2; if ((i === 0 && t < 0) || (i === f.n - 2 && t > 1)) continue; const c = Math.min(1, Math.max(0, t)), ex = x - f.x[i] - c * dx, ez = z - f.z[i] - c * dz, q = ex * ex + ez * ez; if (q < D) { D = q; s = (i + c) * f.d; lat = (ez * dx - ex * dz) / Math.sqrt(L2); } }
    return D > f.half * f.half ? null : { s, lat, y: line(f, s) };
  }
  /** The stairway under a point, the highest one within reach of height y: { f, s, lat, y } or null. */
  function at(x, z, y) {
    const l = cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)); if (!l) return null; let best = null;
    for (const k of l) for (const f of lay(k)) {
      const b = on(f, x, z); if (!b) continue; const { s, lat, y: v } = b; if (y !== undefined && v > y + GAP) continue; if (!best || v > best.y) best = { f, s, lat, y: v };
    }
    return best;
  }
  world.surface = (x, z, hx = 0, hz = 0, out = {}, yHint = undefined) => {
    under(x, z, hx, hz, out, yHint); out.steps = false; if (out.onRoad) return out; const b = at(x, z, yHint); if (!b || b.y < out.y - 0.02) return out;
    const e = 0.4, f = b.f, len = (f.n - 1) * f.d, s0 = Math.max(0, b.s - e), s1 = Math.min(len, b.s + e), slope = (line(f, s1) - line(f, s0)) / (s1 - s0), i = Math.min(f.n - 1, Math.round(b.s / f.d)), l = Math.sqrt(1 + slope * slope);
    out.y = b.y; out.nx = -f.tx[i] * slope / l; out.ny = 1 / l; out.nz = -f.tz[i] * slope / l; out.grade = slope * (f.tx[i] * out.tx + f.tz[i] * out.tz); out.paved = true; out.lift = 0; out.kerb = 0; out.steps = slope > 0.08; if ('bump' in out) { const a = Math.max(0, b.s - PITCH), c = Math.min(len, b.s + PITCH); out.bump += GIVE * (line(f, c) - line(f, a)) / (2 * PITCH) * (f.tx[i] * hx + f.tz[i] * hz); } return out; // level on a landing: it rolls like a sidewalk
  };
  /** Where the handrails of a flight stand: metres right of its middle. They are only drawn, he rolls through them. */
  const railsOf = (f) => { const o = []; if (f.rails & 2) o.push(RAIL_IN - f.half); if (f.rails & 4) o.push(f.half - RAIL_IN); if (f.rails & 8) o.push(0); return o; };
  world.stairs = { railsOf, line, count: list.length, lay, at, /** a place on each, for the drawing */ middles: list.map((f) => f.p[f.p.length >> 1]) };
  return world.stairs;
}
