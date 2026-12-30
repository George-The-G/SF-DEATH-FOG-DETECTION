/* A thin curved plate under load, for any shape and any layup: what the deck model (deck.mjs) stands on.
   Kirchhoff-Love shell in its exact linear form [LIT: J. Kiendl et al., Isogeometric shell analysis with Kirchhoff-Love elements, 2009], on cubic B-splines: the same splines carry the shape and the movement,
   so a rigid movement strains nothing and a curved section gets its extra stiffness from its shape, with no factor for it. Small movements only: the load doesn't follow the bend.
   Also here: classical laminate theory, which turns a stack of plies into the stiffness of the plate [LIT: R. M. Jones, Mechanics of Composite Materials].
   Checked against known answers in tests_js/game/gear_lab_deck.test.mjs (rigid movement, plate bending, twist of a strip, the Scordelis-Lo roof).
   Right-handed axes. SI units. */
const { sqrt, sin, cos, max, min } = Math, P = 3;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const GAUSS = [[-0.861136311594053, 0.347854845137454], [-0.339981043584856, 0.652145154862546], [0.339981043584856, 0.652145154862546], [0.861136311594053, 0.347854845137454]];

// @sec: plies
/** Stiffness of the plate from its plies, bottom to top: { t, E1, E2, G, nu, angle (rad, fibre from the long axis) }. cut: how much is milled off the bottom (m).
    Returns the 6x6 that takes [stretch x, y, shear, bend x, y, twist] about the middle of the uncut stack to forces and moments per metre. */
export function laminate(plies, cut = 0) {
  const T = plies.reduce((n, p) => n + p.t, 0), K = Array.from({ length: 6 }, () => new Float64Array(6)); let z = -T / 2; const floor = -T / 2 + cut;
  for (const p of plies) {
    const a = max(z, floor), b = z + p.t; z = b; if (b <= a) continue;
    const n21 = p.nu * p.E2 / p.E1, d = 1 - p.nu * n21, q11 = p.E1 / d, q22 = p.E2 / d, q12 = p.nu * p.E2 / d, q66 = p.G, c = cos(p.angle || 0), s = sin(p.angle || 0), c2 = c * c, s2 = s * s, h = q11 - q12 - 2 * q66, k = q12 - q22 + 2 * q66;
    const Q = [[q11 * c2 * c2 + 2 * (q12 + 2 * q66) * s2 * c2 + q22 * s2 * s2, (q11 + q22 - 4 * q66) * s2 * c2 + q12 * (s2 * s2 + c2 * c2), h * s * c * c2 + k * s * s2 * c], [0, q11 * s2 * s2 + 2 * (q12 + 2 * q66) * s2 * c2 + q22 * c2 * c2, h * s * s2 * c + k * s * c * c2], [0, 0, (q11 + q22 - 2 * q12 - 2 * q66) * s2 * c2 + q66 * (s2 * s2 + c2 * c2)]];
    const m = [b - a, (b * b - a * a) / 2, (b ** 3 - a ** 3) / 3];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const q = Q[min(i, j)][max(i, j)]; K[i][j] += q * m[0]; K[i][j + 3] += q * m[1]; K[i + 3][j] += q * m[1]; K[i + 3][j + 3] += q * m[2]; }
  }
  return K;
}

// @sec: splines
/** A cubic spline basis over the breaks given (rising). */
export function basis(breaks) {
  const n = breaks.length - 1 + P, U = [breaks[0], breaks[0], breaks[0], ...breaks, breaks.at(-1), breaks.at(-1), breaks.at(-1)];
  const spans = breaks.length - 1, span = (x) => { let k = 0; while (k < spans - 1 && x >= breaks[k + 1]) k++; return k; };
  /** The four that live at x: first index, and values, slopes, bends. */
  const at = (x) => {
    const k = span(x), i = k + P, N = [[1]];
    for (let p = 1; p <= P; p++) { const prev = N[p - 1], row = new Array(p + 1).fill(0); for (let j = 0; j < p; j++) { const a = U[i - p + 1 + j], b = U[i + 1 + j], w = (x - a) / (b - a); row[j] += (1 - w) * prev[j]; row[j + 1] += w * prev[j]; } N.push(row); }
    const slope = (p, q) => { const out = new Array(p + 1).fill(0); for (let j = 0; j < p; j++) { const d = p / (U[i + 1 + j] - U[i - p + 1 + j]); out[j] -= d * q[j]; out[j + 1] += d * q[j]; } return out; };
    return { first: k, v: N[3], d: slope(3, N[2]), dd: slope(3, slope(2, N[1])) };
  };
  const spots = Array.from({ length: n }, (_, j) => (U[j + 1] + U[j + 2] + U[j + 3]) / 3);
  /** Weights of a spline through f at its own spots. */
  const A = spots.map((x) => { const row = new Float64Array(n), q = at(x); q.v.forEach((v, k) => { row[q.first + k] = v; }); return row; });
  const through = (f) => { const M = A.map((r) => r.slice()), y = f.slice(); for (let c = 0; c < n; c++) { for (let r = c + 1; r < min(n, c + P + 1); r++) { const w = M[r][c] / M[c][c]; if (w) { for (let k = c; k < min(n, c + 2 * P + 1); k++) M[r][k] -= w * M[c][k]; y[r] -= w * y[c]; } } } for (let c = n - 1; c >= 0; c--) { for (let k = c + 1; k < min(n, c + 2 * P + 1); k++) y[c] -= M[c][k] * y[k]; y[c] /= M[c][c]; } return y; };
  return { n, breaks, spans, at, spots, through };
}

// @sec: the shell
/** surface(a, b) -> [x, y, z] over the breaks along (a) and across (b); stiff(a, b) -> 6x6 of laminate(), its first axis along the shape's x. extra: how many more degrees of freedom, for rigid bodies tied to it. */
export function shell({ along, across, surface, stiff, extra = 0 }) {
  const A = basis(along), B = basis(across), nn = A.n * B.n, size = 3 * nn + extra, id = (i, j) => i * B.n + j;
  const C = [0, 1, 2].map(() => new Float64Array(nn)); // the shape's own spline weights
  { const pts = A.spots.map((a) => B.spots.map((b) => surface(a, b))); for (let k = 0; k < 3; k++) { const rows = pts.map((r) => B.through(r.map((p) => p[k]))); for (let j = 0; j < B.n; j++) A.through(rows.map((r) => r[j])).forEach((v, i) => { C[k][id(i, j)] = v; }); } }
  /* the lower triangle row by row from its first entry that can be anything but 0 */
  const start = new Int32Array(size); for (let i = 0; i < nn; i++) { const f = 3 * id(max(0, Math.floor(i / B.n) - P), 0); start.fill(f, 3 * i, 3 * i + 3); }
  const row = Array.from({ length: size }, (_, i) => new Float64Array(i - start[i] + 1)), add = (i, j, v) => { if (j > i) [i, j] = [j, i]; row[i][j - start[i]] += v; };
  /** Everything about one spot: its place, the way out of the surface, the sixteen weights that move it, and their slopes. */
  const spot = (a, b) => {
    const p = A.at(a), q = B.at(b), ids = [], N = [], Na = [], Nb = [], Naa = [], Nab = [], Nbb = [], r = [0, 0, 0], ga = [0, 0, 0], gb = [0, 0, 0], gaa = [0, 0, 0], gab = [0, 0, 0], gbb = [0, 0, 0];
    for (let i = 0; i <= P; i++) for (let j = 0; j <= P; j++) { const n = id(p.first + i, q.first + j), w = [p.v[i] * q.v[j], p.d[i] * q.v[j], p.v[i] * q.d[j], p.dd[i] * q.v[j], p.d[i] * q.d[j], p.v[i] * q.dd[j]]; ids.push(n); N.push(w[0]); Na.push(w[1]); Nb.push(w[2]); Naa.push(w[3]); Nab.push(w[4]); Nbb.push(w[5]); for (let k = 0; k < 3; k++) { const c = C[k][n]; r[k] += w[0] * c; ga[k] += w[1] * c; gb[k] += w[2] * c; gaa[k] += w[3] * c; gab[k] += w[4] * c; gbb[k] += w[5] * c; } }
    const o = cross(ga, gb), area = sqrt(dot(o, o)), out = o.map((v) => v / area);
    return { ids, N, Na, Nb, Naa, Nab, Nbb, r, ga, gb, gaa, gab, gbb, area, out };
  };
  /** The six strains there for each of the 48 movements. */
  const strains = (s) => {
    const { ga, gb, out, area } = s, along1 = [1 - out[0] * out[0], -out[0] * out[1], -out[0] * out[2]], l = sqrt(dot(along1, along1)), e1 = along1.map((v) => v / l), e2 = cross(out, e1), t11 = dot(ga, e1), t12 = dot(ga, e2), t21 = dot(gb, e1), t22 = dot(gb, e2), det = t11 * t22 - t12 * t21;
    const i11 = t22 / det, i12 = -t12 / det, i21 = -t21 / det, i22 = t11 / det, bent = [s.gaa, s.gbb, s.gab].map((g) => { const h = dot(g, out), c = g.map((v, k) => v - h * out[k]); return [cross(gb, c), cross(c, ga)]; });
    const turn = (E, i, x, y, c) => { E[i] = i11 * i11 * x + i12 * i12 * y + 2 * i11 * i12 * c; E[i + 1] = i21 * i21 * x + i22 * i22 * y + 2 * i21 * i22 * c; E[i + 2] = 2 * (i11 * i21 * x + i12 * i22 * y + (i11 * i22 + i12 * i21) * c); };
    const out48 = []; for (let n = 0; n < s.ids.length; n++) for (let k = 0; k < 3; k++) { const E = new Float64Array(6); turn(E, 0, s.Na[n] * ga[k], s.Nb[n] * gb[k], 0.5 * (s.Na[n] * gb[k] + s.Nb[n] * ga[k])); const b = (second, m) => -(second * out[k] + (s.Na[n] * bent[m][0][k] + s.Nb[n] * bent[m][1][k]) / area); turn(E, 3, b(s.Naa[n], 0), b(s.Nbb[n], 1), b(s.Nab[n], 2)); out48.push(E); }
    return out48;
  };
  /** Do something at every quadrature spot of the surface: fn(spot, weight in m2, a, b). */
  const each = (fn) => { for (let i = 0; i < A.spans; i++) for (let j = 0; j < B.spans; j++) for (const [p, wp] of GAUSS) for (const [q, wq] of GAUSS) { const ha = (along[i + 1] - along[i]) / 2, hb = (across[j + 1] - across[j]) / 2, a = along[i] + ha * (1 + p), b = across[j] + hb * (1 + q), s = spot(a, b); fn(s, wp * wq * ha * hb * s.area, a, b); } };
  each((s, w, a, b) => { const E = strains(s), D = stiff(a, b), DE = E.map((e) => { const v = new Float64Array(6); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) v[i] += D[i][j] * e[j] * w; return v; });
    for (let i = 0; i < 48; i++) { const gi = 3 * s.ids[(i / 3) | 0] + i % 3, e = E[i], r = row[gi], f = start[gi]; for (let j = 0; j < 48; j++) { const gj = 3 * s.ids[(j / 3) | 0] + j % 3; if (gj > gi) continue; const d = DE[j]; r[gj - f] += e[0] * d[0] + e[1] * d[1] + e[2] * d[2] + e[3] * d[3] + e[4] * d[4] + e[5] * d[5]; } } });
  let L = null, D = null;
  return {
    size, first: 3 * nn, spot, each, strains,
    /** A spring between whatever these [degree of freedom, share] pairs add up to and nothing. */
    spring(pairs, k) { L = null; for (const [i, a] of pairs) for (const [j, b] of pairs) if (j <= i) add(i, j, k * a * b); },
    /** What moves the spot s in direction k (0..2). */
    moves: (s, k) => s.ids.map((n, m) => [3 * n + k, s.N[m]]),
    /** Twice the energy it takes to move like u. */
    energy(u) { let e = 0; for (let i = 0; i < size; i++) { const r = row[i], f = start[i]; let t = 0; for (let j = f; j < i; j++) t += r[j - f] * u[j]; e += u[i] * (2 * t + r[i - f] * u[i]); } return e; },
    /** Weights that make every spot move by fn(place). Exact for a rigid movement. */
    field(fn) { const u = new Float64Array(size); for (let i = 0; i < nn; i++) { const v = fn([C[0][i], C[1][i], C[2][i]]); for (let k = 0; k < 3; k++) u[3 * i + k] = v[k]; } return u; },
    /** Movement under the forces f. The first call works out the factors, later ones are quick. */
    solve(f) {
      if (!L) { L = row.map((r) => r.slice()); D = new Float64Array(size); for (let i = 0; i < size; i++) { const ri = L[i], fi = start[i]; for (let j = fi; j < i; j++) { const rj = L[j], fj = start[j]; let t = ri[j - fi]; for (let k = max(fi, fj); k < j; k++) t -= ri[k - fi] * rj[k - fj]; ri[j - fi] = t; } let d = ri[i - fi]; for (let j = fi; j < i; j++) { const v = ri[j - fi], w = v / D[j]; ri[j - fi] = w; d -= v * w; } if (!(d > 0)) throw new Error('the shell is not held'); D[i] = d; } }
      const u = Float64Array.from(f); for (let i = 0; i < size; i++) { const r = L[i], s = start[i]; let t = u[i]; for (let j = s; j < i; j++) t -= r[j - s] * u[j]; u[i] = t; } for (let i = 0; i < size; i++) u[i] /= D[i]; for (let i = size - 1; i >= 0; i--) { const r = L[i], s = start[i], v = u[i]; for (let j = s; j < i; j++) u[j] -= r[j - s] * v; } return u;
    },
    /** How far the spot s has moved in u. */
    moved(u, s) { const v = [0, 0, 0]; s.ids.forEach((n, m) => { for (let k = 0; k < 3; k++) v[k] += s.N[m] * u[3 * n + k]; }); return v; },
    /** How a spot has turned in u: slope of the sideways and upward movement, [about x, about y], for a surface that lies flat. */
    turned(u, s) { const da = [0, 0, 0], db = [0, 0, 0]; s.ids.forEach((n, m) => { for (let k = 0; k < 3; k++) { da[k] += s.Na[m] * u[3 * n + k]; db[k] += s.Nb[m] * u[3 * n + k]; } }); const d = s.ga[0] * s.gb[1] - s.ga[1] * s.gb[0]; return [(-da[2] * s.gb[0] + db[2] * s.ga[0]) / d, -(da[2] * s.gb[1] - db[2] * s.ga[1]) / d]; },
  };
}
/** n + 1 even breaks from a to b. */
export const even = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
