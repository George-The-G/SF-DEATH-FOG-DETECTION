/* A whole wheel with a drawn core, solved in 3D: urethane bonded to a plastic core that bends too, the core held at its two bearing seats, pressed on a flat road and pushed sideways.
   wheel3d.mjs solves a slice on a core that is a block and can't bend, at large deformation, in 13 minutes. This one takes the wheel as a body of revolution at small strain, which splits the round wheel into waves round the axle (cos n theta): each wave is a flat problem on the wheel's cross section, so valleys, ribs and thin edges can be meshed finely and a wheel takes seconds.
     material   linear, the urethane nearly incompressible as in solid.mjs (BULK); the core `ratio` times as stiff as the urethane
     blocks     nine-node, with the pressure a straight line over each block, in the urethane so that its volume doesn't lock them; curved enough for a thin rim to bend
     contact    only where it presses, Coulomb friction, the road flat, the wheel's round shape kept; solved on the points of the running surface
   What small strain costs is checked against wheel3d.mjs's tables: README.md, "Core shapes".
   Lengths in mm, stresses in units of the urethane's Young's modulus E, forces in E mm2. y across the wheel, positive toward the board; r from the axle. */
import { BULK } from './solid.mjs';
const { PI, sin, cos, asin, sqrt, abs, max, min, round, hypot, log, ceil } = Math;

export const SEAT = { r: 11, from: 5, to: 12 }; // two 608 bearings (22 mm across, 7 mm wide) with a 10 mm spacer between them: the core is held there
const TURN = PI / 3, NU_CORE = 0.38; // the lip's rounding is followed this far (as in wheel3d.mjs); Poisson's ratio of a hard plastic [LIT, 0.35 to 0.4]

function graded(length, first, ratio, most) { if (!(length > 1e-9)) return []; const out = []; let h = first, sum = 0; while (sum < length - 1e-9) { out.push(h); sum += h; h = min(most, h * ratio); } if (out.length > 1 && sum - length > 0.5 * out.at(-1)) sum -= out.pop(); return out.map((v) => v * length / sum); }
/** Reads a drawn line [[x, v], ...] at x, straight between its points. */
const along = (line, x) => { if (x <= line[0][0]) return line[0][1]; for (let i = 1; i < line.length; i++) if (x <= line[i][0]) { const [a, u] = line[i - 1], [b, v] = line[i]; return u + (v - u) * (x - a) / (b - a || 1); } return line.at(-1)[1]; };

/** A wheel in mm: R, patch, lipR, width as in shapeOf; lipThick: how thick (mm, from the running surface) the lip stands straight before the side wall curves in to the core's edge; without it the wall is a straight line from lip to core. patch, lipR and lipThick may each be a pair [outer, inner], inner toward the board, for lips that differ; a side's patch is then twice its own half.
    core: { dia, width, y (its middle, toward the board), profile [[-1..1, mm]] how far its outer face lies below dia/2 across its width (valleys), rim (mm of plastic under that face), edge (mm, the rim's thickness at its ends; default rim), web { width, y } the disc between hub and rim (width >= core width: solid), hub (its outer radius), fill (share of the disc that is plastic: spokes or windows, smeared round), beams { n, fill } (n ribs across the core's whole width that stand between hub and rim beside the disc, taking `fill` of the way round), ratio (its stiffness over the urethane's; Infinity: rigid) } */
export const MESH = { lip: 0.8, most: 2.4, deep: 7, skin: 1.35, rim: 2, web: 3, hub: 1 };

/** The cross section as nine-node blocks. Returns node places, blocks with their material, the running surface's nodes. */
export function section(w, opt = {}) {
  const o = { ...MESH, ...opt }, c = w.core, R = w.R, rigid = !Number.isFinite(c.ratio), two = (v, k) => (Array.isArray(v) ? v[k] : v);
  // running surface: node places by path length, half a block apart; each half from the wheel's middle out to its lip (0 outer, 1 inner)
  const side = (k) => { const P = two(w.patch, k) / 2, lr = two(w.lipR, k), d = max(0, min(w.width / 2 - P, lr * sin(TURN))), phi = lr > 0 ? asin(min(1, d / lr)) : 0, half = [{ y: 0, drop: 0 }], add = (hs, at) => { let s = 0; for (const h of hs) { half.push(at(s + h / 2), at(s + h)); s += h; } };
    add(graded(P, o.lip, 1.3, o.most).reverse(), (s) => ({ y: s, drop: 0 })); add(graded(lr * phi, o.lip, 1.3, o.most), (s) => ({ y: P + lr * sin(s / lr), drop: lr * (1 - cos(s / lr)) })); return half; };
  const top = [...side(0).slice(1).reverse().map((q) => ({ y: -q.y, drop: q.drop })), ...side(1)], nx = top.length, ne = (nx - 1) / 2, yo = -top[0].y, yi = top.at(-1).y, cw = c.width, yc = c.y ?? 0, rc = c.dia / 2;
  if (!(yc + cw / 2 < yi + 1e-6 && yc - cw / 2 > -yo - 1e-6)) throw new Error(abs(yc) + cw / 2 > w.width / 2 + 1e-6 ? 'the core is wider than the wheel' : `the core reaches past the end of the running surface that is solved (${(yc + cw / 2 < yi + 1e-6 ? yo : yi).toFixed(1)} mm from the middle: a lip\'s rounding is followed for 60 degrees)`);
  const prof = c.profile ?? [[-1, 0], [1, 0]], outer = (y) => rc - along(prof, (y - yc) / (cw / 2)), web = c.web ?? { width: cw }, wy = yc + (web.y ?? 0), solid = web.width >= cw - 1e-6;
  // columns on the core's face: spread between even spacing and the running surface's, then moved so that every edge in the drawing falls on a column
  const cuts = [-cw / 2, cw / 2]; if (!rigid) { for (const s of [-1, 1]) cuts.push(s * SEAT.from, s * SEAT.to); if (!solid) cuts.push(wy - yc - web.width / 2, wy - yc + web.width / 2); } for (const [x] of prof) cuts.push(x * cw / 2);
  const marks = [...new Set(cuts.map((v) => +v.toFixed(3)))].filter((v) => abs(v) <= cw / 2 + 1e-6).sort((a, b) => a - b).filter((v, i, l) => i === 0 || v - l[i - 1] > 0.3);
  const want = Array.from({ length: ne + 1 }, (_, j) => cw * (0.5 * j / ne + 0.5 * (top[2 * j].y + yo) / (yo + yi)) - cw / 2), at = marks.map((m) => want.reduce((b, v, j) => (abs(v - m) < abs(want[b] - m) ? j : b), 0)); at[0] = 0; at[at.length - 1] = ne;
  for (let i = 1; i < at.length; i++) at[i] = max(at[i], at[i - 1] + 1); at[at.length - 1] = ne; for (let i = at.length - 2; i >= 0; i--) at[i] = min(at[i], at[i + 1] - 1); if (at[0] !== 0) throw new Error('too few columns for this drawing: use a finer mesh');
  const face = new Float64Array(nx); for (let i = 1; i < marks.length; i++) { const a = at[i - 1], b = at[i], u0 = want[a], u1 = want[b]; for (let j = a; j <= b; j++) face[2 * j] = marks[i - 1] + (marks[i] - marks[i - 1]) * (u1 > u0 ? (want[j] - u0) / (u1 - u0) : (j - a) / (b - a)); } for (let j = 1; j < nx; j += 2) face[j] = (face[j - 1] + face[j + 1]) / 2;
  // layers from the bore out: hub, disc, rim, urethane; rigid cores have only the urethane
  const thane = []; { let s = 0; for (let i = 0; i < o.deep; i++) { s += o.skin ** (o.deep - 1 - i); thane.push(s); } for (let i = 0; i < o.deep; i++) thane[i] /= s; }
  const lay = rigid ? [] : [...Array(o.hub).fill('hub'), ...Array(o.web).fill('web'), ...Array(o.rim).fill('rim')], nl = lay.length, nr = 2 * (nl + o.deep) + 1, n = nx * nr, Y = new Float64Array(n), Q = new Float64Array(n), id = (j, i) => j * nr + i;
  const rimAt = (y) => { const e = abs((y - yc) / (cw / 2)), t = c.rim ?? 3, te = c.edge ?? t; return t + (te - t) * max(0, (e - 0.5) / 0.5); }, hubR = c.hub ?? SEAT.r + 3;
  /* the side wall, side -1 or 1: how far it stands outside the straight line from the core's edge (g 0) to the outline's end (g 1), mm */
  const wallAt = (g, side) => { const deep = R - rc + along(prof, side), over = max(0, (side < 0 ? yo : yi) - side * yc - cw / 2), t = two(w.lipThick, side < 0 ? 0 : 1) ?? 0; if (!(t > 0)) return 0; const s = ((1 - g) * deep - t) / max(1e-6, deep - t); return over * ((s <= 0 ? 1 : (1 - s) ** 2) - g); };
  for (let j = 0; j < nx; j++) {
    const yb = face[j] + yc, rb = outer(yb), t = top[j], rt = R - t.drop, ri = rb - rimAt(yb), un = (t.y + yo) / (yo + yi);
    for (let i = 0; i < nr; i++) { const l = i / 2, q = id(j, i);
      if (l < nl) { const k = floorOf(l, nl), part = lay[k], first = lay.indexOf(part), many = lay.filter((x) => x === part).length, f = (l - first) / many, [a, b] = part === 'hub' ? [SEAT.r, hubR] : part === 'web' ? [hubR, ri] : [ri, rb]; if (!(b > a + 0.2)) throw new Error('no room between hub and rim: lower `hub` or `rim`, or a shallower valley'); Y[q] = yb; Q[q] = a + f * (b - a); }
      else { const u = l - nl, k = min(o.deep - 1, u | 0), g0 = k ? thane[k - 1] : 0, g = g0 + (thane[k] - g0) * (u - k), bow = -(1 - un) * wallAt(g, -1) + un * wallAt(g, 1); Y[q] = yb + g * (t.y - yb) + bow; Q[q] = rb + g * (rt - rb); }
    }
  }
  const blocks = [], used = new Uint8Array(n), held = new Uint8Array(n);
  for (let j = 0; j < ne; j++) for (let i = 0; i < nl + o.deep; i++) {
    const part = lay[i] ?? 'thane', y = (face[2 * j] + face[2 * j + 2]) / 2; if (part === 'hub' && !solid && abs(y) > SEAT.to) continue; let fill = part === 'web' ? c.fill ?? 1 : 1; if (part === 'web' && !solid && abs(y + yc - wy) > web.width / 2) { if (!c.beams) continue; fill = c.beams.fill; }
    const nodes = []; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) nodes.push(id(2 * j + a, 2 * i + b)); for (const q of nodes) used[q] = 1;
    blocks.push({ nodes, part, E: part === 'thane' ? 1 : c.ratio * fill, fill });
  }
  for (let j = 0; j < nx; j++) { if (rigid) held[id(j, 0)] = 1; else if (abs(face[j]) >= SEAT.from - 1e-6 && abs(face[j]) <= SEAT.to + 1e-6) held[id(j, 0)] = 1; }
  const line = new Float64Array(nx); for (let j = 0; j < ne; j++) { const L = top[2 * j + 2].y - top[2 * j].y; line[2 * j] += L / 6; line[2 * j + 1] += 4 * L / 6; line[2 * j + 2] += L / 6; }
  return { w, Y, Q, n, nx, nr, blocks, used, held, top, line, R, band: 3 * (2 * nr + 2) + 2, id, face: Float64Array.from(face, (v) => v + yc), nl };
}
function floorOf(l, nl) { return min(nl - 1, l | 0); }

const G3 = [[-sqrt(0.6), 5 / 9], [0, 8 / 9], [sqrt(0.6), 5 / 9]], L3 = (s) => [s * (s - 1) / 2, 1 - s * s, s * (s + 1) / 2], D3 = (s) => [s - 0.5, -2 * s, s + 0.5];
/** Shape functions and slopes of a block at its nine points: [{ N, Ny, Nr, r, w, a, b }] */
function points(m, e) { const out = []; for (const [a, wa] of G3) for (const [b, wb] of G3) { const A = L3(a), B = L3(b), dA = D3(a), dB = D3(b), N = [], da = [], db = []; for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) { N.push(A[p] * B[q]); da.push(dA[p] * B[q]); db.push(A[p] * dB[q]); } let ya = 0, yb = 0, ra = 0, rb = 0, r = 0; e.nodes.forEach((g, i) => { ya += da[i] * m.Y[g]; yb += db[i] * m.Y[g]; ra += da[i] * m.Q[g]; rb += db[i] * m.Q[g]; r += N[i] * m.Q[g]; }); const J = ya * rb - yb * ra; if (!(J > 0)) throw new Error('a block of the section is inside out'); out.push({ N, Ny: N.map((_, i) => (da[i] * rb - db[i] * ra) / J), Nr: N.map((_, i) => (db[i] * ya - da[i] * yb) / J), r, w: wa * wb * J * r, a, b }); } return out; }

/** A block's stiffness for wave n (unknowns per node: outward, across, around), per radian over pi. */
export function blockK(e, pts, n, out) {
  const thane = e.part === 'thane', E = e.E, nu = NU_CORE, G = thane ? E / 3 : E / (2 * (1 + nu)), K = thane ? BULK * E : E / (3 * (1 - 2 * nu)); out.fill(0);
  const B = new Float64Array(6 * 27), V = new Float64Array(3 * 27), M = new Float64Array(9);
  for (const { N, Ny, Nr, r, w, a, b } of pts) {
    for (let i = 0; i < 9; i++) { const u = 3 * i, v = u + 1, t = u + 2, h = N[i] / r; B[u] = Nr[i]; B[v] = 0; B[t] = 0; B[27 + u] = 0; B[27 + v] = Ny[i]; B[27 + t] = 0; B[54 + u] = h; B[54 + v] = 0; B[54 + t] = n * h; B[81 + u] = Ny[i]; B[81 + v] = Nr[i]; B[81 + t] = 0; B[108 + u] = -n * h; B[108 + v] = 0; B[108 + t] = Nr[i] - h; B[135 + u] = 0; B[135 + v] = -n * h; B[135 + t] = Ny[i]; }
    const p = [1, a, b]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) M[3 * i + j] += w * p[i] * p[j]; for (let c = 0; c < 27; c++) V[27 * i + c] += w * p[i] * (B[c] + B[27 + c] + B[54 + c]); }
    for (let c = 0; c < 27; c++) { const s = (B[c] + B[27 + c] + B[54 + c]) / 3, d0 = 2 * G * w * (B[c] - s), d1 = 2 * G * w * (B[27 + c] - s), d2 = 2 * G * w * (B[54 + c] - s), pv = thane ? 0 : 3 * K * w * s, g0 = G * w * B[81 + c], g1 = G * w * B[108 + c], g2 = G * w * B[135 + c]; for (let q = 0; q <= c; q++) out[27 * c + q] += (d0 + pv) * B[q] + (d1 + pv) * B[27 + q] + (d2 + pv) * B[54 + q] + g0 * B[81 + q] + g1 * B[108 + q] + g2 * B[135 + q]; }
  }
  if (!thane) { for (let c = 0; c < 27; c++) for (let q = 0; q < c; q++) out[27 * q + c] = out[27 * c + q]; return out; }
  const I = inv3(M); for (let c = 0; c < 27; c++) { const z = [0, 1, 2].map((i) => K * (I[3 * i] * V[c] + I[3 * i + 1] * V[27 + c] + I[3 * i + 2] * V[54 + c])); for (let q = 0; q <= c; q++) { out[27 * c + q] += z[0] * V[q] + z[1] * V[27 + q] + z[2] * V[54 + q]; out[27 * q + c] = out[27 * c + q]; } }
  return out;
}
function inv3([a, b, c, d, e, f, g, h, i]) { const D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g); return [(e * i - f * h) / D, (c * h - b * i) / D, (b * f - c * e) / D, (f * g - d * i) / D, (a * i - c * g) / D, (c * d - a * f) / D, (d * h - e * g) / D, (b * g - a * h) / D, (a * e - b * d) / D]; }

/** The section's stiffness for wave n, factored (Cholesky, rows kept from the band's edge to the diagonal). */
export function factor(m, n) {
  const N = 3 * m.n, B = m.band, W = B + 1, L = new Float64Array(N * W), ke = new Float64Array(729), fixed = (q) => { const g = (q / 3) | 0; return !m.used[g] || m.held[g] || (n === 0 && q % 3 === 2); }; m.pts ??= m.blocks.map((e) => points(m, e));
  m.blocks.forEach((e, k) => { blockK(e, m.pts[k], n, ke); for (let a = 0; a < 27; a++) { const r = 3 * e.nodes[(a / 3) | 0] + a % 3; if (fixed(r)) continue; for (let b = 0; b < 27; b++) { const c = 3 * e.nodes[(b / 3) | 0] + b % 3; if (c <= r && !fixed(c)) L[r * W + c - r + B] += ke[27 * a + b]; } } });
  for (let q = 0; q < N; q++) if (fixed(q)) L[q * W + B] = 1;
  for (let i = 0; i < N; i++) { const io = i * W + B - i, f = max(0, i - B); for (let j = f; j <= i; j++) { const jo = j * W + B - j; let s = L[io + j]; for (let k = max(f, j - B); k < j; k++) s -= L[io + k] * L[jo + k]; if (j < i) L[io + j] = s / L[jo + j]; else { if (!(s > 0)) throw new Error(`wave ${n}: the section is not held`); L[io + i] = sqrt(s); } } }
  return { L, N, B, W };
}
/** Solves in place with a factored section. */
export function backsolve({ L, N, B, W }, x) { for (let i = 0; i < N; i++) { const io = i * W + B - i; let s = x[i]; for (let k = max(0, i - B); k < i; k++) s -= L[io + k] * x[k]; x[i] = s / L[io + i]; } for (let i = N - 1; i >= 0; i--) { const io = i * W + B - i, v = x[i] / L[io + i]; x[i] = v; for (let k = max(0, i - B); k < i; k++) x[k] -= L[io + k] * v; } return x; }

/** How the running surface gives in wave n: a square table over its nodes' three directions, (3 nx)^2. */
export function give(m, n) {
  const f = factor(m, n), { L, N, B, W } = f, ns = m.nx, S = 3 * ns, Yk = [], start = []; // C = Z' Z with L Z = unit loads
  for (let j = 0; j < ns; j++) for (let a = 0; a < 3; a++) { const s0 = 3 * m.id(j, m.nr - 1) + a, z = new Float64Array(N - s0); z[0] = 1 / L[s0 * W + B]; for (let i = s0 + 1; i < N; i++) { const io = i * W + B - i; let s = 0; for (let k = max(s0, i - B); k < i; k++) s -= L[io + k] * z[k - s0]; z[i - s0] = s / L[io + i]; } Yk.push(z); start.push(s0); }
  const C = new Float64Array(S * S); for (let p = 0; p < S; p++) for (let q = 0; q <= p; q++) { const z = Yk[p], y = Yk[q], o = start[p] - start[q]; let s = 0; for (let i = 0; i < z.length; i++) s += z[i] * y[i + o]; C[p * S + q] = C[q * S + p] = s; }
  if (n === 0) for (let j = 0; j < ns; j++) for (let q = 0; q < S; q++) C[(3 * j + 2) * S + q] = C[q * S + 3 * j + 2] = 0; return C;
}
/** The waves that are solved; those between are read off a smooth curve through them (the give falls off as 1 / n). */
export function waves(most) { const out = [0, 1, 2, 3, 4, 5, 6, 8]; while (out.at(-1) < most) out.push(min(most, max(out.at(-1) + 2, round(out.at(-1) * 1.28)))); return out; }

/** Contact on the running surface. gives: Map wave -> give(m, wave). step: length of a station along the road (mm); reach: how far round contact is looked for (mm); only(y): where across the wheel there is road (a lip on a kerb stone); road(y): how far (mm, positive) the road lies below flat there. Returns { to(sink, shove), ... }. */
export function contact(m, gives, { step = 0.8, reach = 11, mu = 1.5, tol = 2e-5, only = () => true, road = () => 0 } = {}) {
  const R = m.R, dt = step / R, nt = ceil(reach / step) + 1, ns = m.nx, S = 3 * ns, W = [...gives.keys()].sort((a, b) => a - b), most = W.at(-1), lag = 2 * nt;
  // weights: sum over all waves of (1/pi) box^2 cos or sin (n lag dt), each wave shared out among the solved ones it is read from
  const wc = W.map(() => new Float64Array(lag)), ws = W.map(() => new Float64Array(lag)), sOf = (n) => log(n + 2);
  const share = (n) => { const k = W.findIndex((v) => v >= n); if (W[k] === n) return [[k, 1]]; const a = max(0, min(W.length - 4, k - 2)), x = sOf(n); return [0, 1, 2, 3].map((i) => { let l = 1; for (let j = 0; j < 4; j++) if (j !== i) l *= (x - sOf(W[a + j])) / (sOf(W[a + i]) - sOf(W[a + j])); return [a + i, l * (W[a + i] + 2) / (n + 2)]; }); }, box = (n) => (n ? sin(n * dt / 2) / (n * dt / 2) : 1);
  for (let n = 0; n <= most; n++) { const g = box(n) ** 2 / PI * (n ? 1 : 0.5); for (const [i, l] of share(n)) for (let q = 0; q < lag; q++) { wc[i][q] += g * l * cos(n * q * dt); ws[i][q] += g * l * sin(n * q * dt); } }
  const GC = [], GS = []; for (let q = 0; q < lag; q++) { const c = new Float64Array(S * S), s = new Float64Array(S * S); W.forEach((n, i) => { const g = gives.get(n), a = wc[i][q], b = ws[i][q]; for (let k = 0; k < c.length; k++) { c[k] += a * g[k]; s[k] += b * g[k]; } }); GC.push(c); GS.push(s); }
  // points: station k (theta = k dt), node j; road directions x along, y across, z up
  const pt = []; for (let k = 0; k < nt; k++) for (let j = 0; j < ns; j++) { const th = k * dt, rho = R - m.top[j].drop; pt.push({ k, j, c: cos(th), s: sin(th), x: rho * sin(th), y: m.top[j].y, z: R - rho * cos(th) + road(m.top[j].y) }); }
  const np = pt.length, D = 3 * np, cols = new Map(), T = (p) => [[p.s, 0, p.c], [0, 1, 0], [-p.c, 0, p.s]]; // road direction a in wheel directions (outward, across, around)
  function col(q) { let c = cols.get(q); if (c) return c; c = [0, 1, 2].map(() => new Float32Array(D)); const Q = pt[q], TQ = T(Q); for (let p = 0; p < np; p++) { const P = pt[p], TP = T(P), a = abs(P.k - Q.k), b = P.k + Q.k, sg = Q.k >= P.k ? 1 : -1, g = new Float64Array(9); for (let u = 0; u < 3; u++) for (let v = 0; v < 3; v++) { const i = (3 * P.j + u) * S + 3 * Q.j + v; g[3 * u + v] = u < 2 && v < 2 ? GC[a][i] + GC[b][i] : u === 2 && v === 2 ? GC[a][i] - GC[b][i] : u < 2 ? GS[b][i] + sg * GS[a][i] : GS[b][i] - sg * GS[a][i]; } for (let e = 0; e < 3; e++) { const t = TQ[e], h0 = g[0] * t[0] + g[1] * t[1] + g[2] * t[2], h1 = g[3] * t[0] + g[4] * t[1] + g[5] * t[2], h2 = g[6] * t[0] + g[7] * t[1] + g[8] * t[2]; for (let d = 0; d < 3; d++) c[e][3 * p + d] = TP[d][0] * h0 + TP[d][1] * h1 + TP[d][2] * h2; } } cols.set(q, c); return c; }
  const f = new Float64Array(D), u = new Float64Array(D), stuck = new Float64Array(2 * np), extra = new Float64Array(D); let sweeps = 0, now = { sink: 0, shove: 0 }; const anew = () => pt.forEach((p, q) => { stuck[2 * q] = p.x; stuck[2 * q + 1] = p.y; }); anew(); // stuck: where a point was at the end of the last step, or where on the road it holds on; extra: give added from outside (spokes)
  const push = (q, e, df) => { if (!df) return; f[3 * q + e] += df; const c = col(q)[e]; for (let i = 0; i < D; i++) u[i] += df * c[i]; };
  /** Press the axle `sink` below first touch and `shove` toward the board. */
  function to(sink, shove = 0, { stride = 0.12, ...o } = {}) { const from = now, k = max(1, ceil(max(abs(sink - from.sink) / stride, abs(shove - from.shove) / (3 * stride)))); let s = null; for (let i = 1; i <= k; i++) { s = one(from.sink + (sink - from.sink) * i / k, from.shove + (shove - from.shove) * i / k, o); if (!s) return null; } return s; }
  function one(sink, shove, { sweep = 3000 } = {}) {
    let live = []; for (let q = 0; q < np; q++) if (only(pt[q].y) && pt[q].z - sink < 0.35 * sink + 0.05) live.push(q); const scale = sink;
    for (let it = 0; it < sweep; it++) { let worst = 0; sweeps++;
      for (const q of live) { const i = 3 * q, gap = pt[q].z - sink + u[i + 2] + extra[i + 2]; if (gap >= 0 && f[i + 2] === 0) continue; const c = col(q), n = max(0, f[i + 2] - gap / c[2][i + 2]); worst = max(worst, abs(n - f[i + 2]) * c[2][i + 2]); push(q, 2, n - f[i + 2]);
        const x = pt[q].x + u[i] + extra[i], y = pt[q].y + shove + u[i + 1] + extra[i + 1]; if (n === 0) { push(q, 0, -f[i]); push(q, 1, -f[i + 1]); continue; }
        const stiff = max(c[0][i], c[1][i + 1]), hold = pt[q].k > 0; let fx = hold ? f[i] - (x - stuck[2 * q]) / stiff : 0, fy = f[i + 1] - (y - stuck[2 * q + 1]) / stiff; const t = hypot(fx, fy), cap = mu * n; if (t > cap) { fx *= cap / t; fy *= cap / t; } worst = max(worst, abs(fx - f[i]) * stiff, abs(fy - f[i + 1]) * stiff); push(q, 0, fx - f[i]); push(q, 1, fy - f[i + 1]); }
      if (worst < tol * scale) break; if (it === sweep - 1) return null;
    }
    let slid = 0, Fz = 0, Fy = 0, M = 0; now = { sink, shove }; for (let q = 0; q < np; q++) { const i = 3 * q, n = f[i + 2]; if (n > 0) { const x = pt[q].x + u[i] + extra[i], y = pt[q].y + shove + u[i + 1] + extra[i + 1]; if (hypot(f[i], f[i + 1]) > 0.999 * mu * n) { slid += n; stuck[2 * q] = x; stuck[2 * q + 1] = y; } Fz += 2 * n; Fy += 2 * f[i + 1]; M += 2 * n * pt[q].y; } else { stuck[2 * q] = pt[q].x + u[i] + extra[i]; stuck[2 * q + 1] = pt[q].y + shove + u[i + 1] + extra[i + 1]; } }
    return { sink, shove, Fz, Fy, slid: Fz ? 2 * slid / Fz : 0, centre: Fz ? M / Fz : 0 };
  }
  /** Per node of the running surface: load per mm of width (E mm), half the contact's length (mm, of the ellipse with the same spread), sideways friction per mm of width, peak pressure (E), and how far the middle of the contact moved (mm: across, up). */
  function across() { return Array.from({ length: ns }, (_, j) => { let F = 0, m2 = 0, s = 0, peak = 0; for (let k = 0; k < nt; k++) { const q = k * ns + j, n = f[3 * q + 2]; F += 2 * n; m2 += 2 * n * (pt[q].x ** 2 + step * step / 12); s += 2 * f[3 * q + 1]; peak = max(peak, n / (step * (k ? 1 : 0.5)) / m.line[j]); } return { y: pt[j].y, load: F, line: F / m.line[j], a: F > 0 ? 2 * sqrt(m2 / F) : 0, side: s / m.line[j], peak, dy: u[3 * j + 1], dz: u[3 * j + 2] }; }); }
  /** Press until the road carries F (E mm2), at this shove; null where it can't get there. The next sink comes from the last two, kept between the deepest that carried too little and the shallowest that carried too much. */
  function carry(F, shove = 0, o) {
    let s = to(now.sink > 0 ? now.sink : 0.4, shove, o), last = null, lo = 0, hi = Infinity;
    for (let i = 0; i < 30 && s && abs(s.Fz / F - 1) > 2e-3; i++) {
      if (s.Fz < F) lo = max(lo, s.sink); else hi = min(hi, s.sink); const slope = last && s.sink !== last.sink ? (s.Fz - last.Fz) / (s.sink - last.sink) : 0;
      let x = slope > 0 ? s.sink + (F - s.Fz) / slope : s.Fz > 0 ? s.sink * (F / s.Fz) ** (1 / 1.25) : s.sink + 0.3; x = min(x, s.sink + 0.5); if (!(x > lo && x < hi)) x = hi < Infinity ? (lo + hi) / 2 : s.sink + 0.2; if (hi - lo < 1e-6) { lo *= 0.98; hi *= 1.02; } // friction remembers the way it came: a bracket can close beside the load
      last = s; s = to(x, shove, o);
    }
    return s && abs(s.Fz / F - 1) <= 2e-3 ? s : null;
  }
  /** How every point of the cross section under the axle moved (outward, across), from the forces as they stand; the axle's own sink and shove are not in it. */
  function field() {
    const U = new Float64Array(3 * m.n); const load = W.map(() => new Float64Array(3 * m.n));
    for (let n = 0; n <= most; n++) { const b = 2 / PI * (n ? 1 : 0.5) * box(n), Fn = new Float64Array(S); for (let q = 0; q < np; q++) { if (!(f[3 * q + 2] > 0)) continue; const P = pt[q], th = n * P.k * dt, c = cos(th), g = sin(th), [fx, fy, fz] = [f[3 * q], f[3 * q + 1], f[3 * q + 2]]; Fn[3 * P.j] += c * (P.s * fx - P.c * fz); Fn[3 * P.j + 1] += c * fy; Fn[3 * P.j + 2] += g * (P.c * fx + P.s * fz); } for (const [i, l] of share(n)) for (let j = 0; j < ns; j++) for (let a = 0; a < 3; a++) load[i][3 * m.id(j, m.nr - 1) + a] += b * l * Fn[3 * j + a]; }
    W.forEach((n, i) => { if (n === 0) for (let j = 2; j < load[i].length; j += 3) load[i][j] = 0; const x = backsolve(factor(m, n), load[i]); for (let j = 0; j < U.length; j++) U[j] += x[j]; }); return U;
  }
  /** The running surface's forces as waves 0..top: [Float64Array(3 nx)], as the round section feels them. */
  function forces(top) { return Array.from({ length: top + 1 }, (_, n) => { const Fn = new Float64Array(S), b = 2 / PI * box(n); for (let q = 0; q < np; q++) { if (!(f[3 * q + 2] > 0)) continue; const P = pt[q], th = n * P.k * dt, c = b * cos(th), g = b * sin(th), fx = f[3 * q], fy = f[3 * q + 1], fz = f[3 * q + 2]; Fn[3 * P.j] += c * (P.s * fx - P.c * fz); Fn[3 * P.j + 1] += c * fy; Fn[3 * P.j + 2] += g * (P.c * fx + P.s * fz); } return Fn; }); }
  /** Gives the points an extra movement, handed over as waves of the running surface. */
  function shift(waves) { extra.fill(0); for (let q = 0; q < np; q++) { const P = pt[q]; let r = 0, y = 0, t = 0; waves.forEach((v, n) => { const c = cos(n * P.k * dt), g = sin(n * P.k * dt); r += c * v[3 * P.j]; y += c * v[3 * P.j + 1]; t += g * v[3 * P.j + 2]; }); extra[3 * q] = P.s * r + P.c * t; extra[3 * q + 1] = y; extra[3 * q + 2] = -P.c * r + P.s * t; } }
  const reset = () => { f.fill(0); u.fill(0); extra.fill(0); anew(); now = { sink: 0, shove: 0 }; };
  return { to, carry, across, field, forces, shift, reset, f, u, extra, pt, nt, ns, dt, step, get sweeps() { return sweeps; } };
}
/** Everything for one wheel in this thread. */
export function wheelOn(w, { mesh = {}, step = 0.8, ...opt } = {}) { const m = section(w, mesh), most = round(3 * 2 * PI * w.R / step), gives = new Map(waves(most).map((n) => [n, give(m, n)])); return { m, gives, on: contact(m, gives, { step, ...opt }) }; }

/** What spokes, windows and ribs do that a disc of the same plastic smeared round does not: the real one is full plastic in some places and air in others, which ties the waves together. Solved by conjugate gradients with the smeared wheel as the guide.
    n: how many round the wheel; like(theta): a stiffness of your own over the smeared disc's, for checks; at: 0 one stands over the road, 0.5 a gap does; top: highest wave; air: what stands in a gap, as a share of the plastic: it has to be far softer than the urethane (which is 0.4 % of the plastic) or it holds the rim up; tol, most: how exactly, and rounds after which it gives up with an error. Returns { extra(forces) -> how much more (or less) the running surface gives, as waves, rounds } */
export function spoked(m, { n: many = 8, at = 0, top = 40, air = 1e-4, angles = 240, tol = 1e-4, most = 2000, like = null } = {}) {
  const N = 3 * m.n, fac = Array.from({ length: top + 1 }, (_, n) => factor(m, n)), wt = (n) => (n ? 1 : 2), mine = m.blocks.map((e, k) => ({ e, pts: m.pts[k] })).filter(({ e }) => e.part === 'web' && e.fill < 1), G0 = 1 / (2 * (1 + NU_CORE)), lame = NU_CORE / ((1 + NU_CORE) * (1 - 2 * NU_CORE)), full = m.w.core.ratio, dth = PI / angles, th = Array.from({ length: angles }, (_, i) => (i + 0.5) * dth);
  const Cn = th.map((t) => Float64Array.from({ length: top + 1 }, (_, n) => cos(n * t))), Sn = th.map((t) => Float64Array.from({ length: top + 1 }, (_, n) => sin(n * t)));
  const isPlastic = (t, fill) => { const u = ((t * many / (2 * PI) + at) % 1 + 1) % 1, d = min(u, 1 - u); return d < fill / 2; }, dead = (q, n) => { const g = (q / 3) | 0; return !m.used[g] || m.held[g] || (n === 0 && q % 3 === 2); };
  const more = new Map(); for (const { e } of mine) if (!more.has(e.fill)) { const v = th.map((t) => (isPlastic(t, e.fill) ? 1 : air)), mean = v.reduce((a, b) => a + b, 0) / angles; more.set(e.fill, v.map((x, i) => full * e.fill * ((like ? like(th[i]) : x / mean) - 1))); } // stiffness over the smeared one, its mean kept
  function extraK(U, out) { // out += (true - smeared) U
    const eps = new Float64Array(6 * (top + 1)), sig = new Float64Array(6 * (top + 1));
    for (const { e, pts } of mine) { const mod = more.get(e.fill); for (const { N: Nq, Ny, Nr, r, w } of pts) {
      eps.fill(0); for (let n = 0; n <= top; n++) { const u = U[n]; let a = 0, b = 0, c = 0, d = 0, g = 0, h = 0; for (let i = 0; i < 9; i++) { const q = 3 * e.nodes[i], x = u[q], y = u[q + 1], t = u[q + 2], k = Nq[i] / r; a += Nr[i] * x; b += Ny[i] * y; c += k * (x + n * t); d += Ny[i] * x + Nr[i] * y; g += -n * k * x + (Nr[i] - k) * t; h += -n * k * y + Ny[i] * t; } eps.set([a, b, c, d, g, h], 6 * n); }
      sig.fill(0); for (let i = 0; i < angles; i++) { const C = Cn[i], Z = Sn[i]; let a = 0, b = 0, c = 0, d = 0, g = 0, h = 0; for (let n = 0; n <= top; n++) { const o = 6 * n; a += C[n] * eps[o]; b += C[n] * eps[o + 1]; c += C[n] * eps[o + 2]; d += C[n] * eps[o + 3]; g += Z[n] * eps[o + 4]; h += Z[n] * eps[o + 5]; } const k = mod[i] * w * 2 * dth / PI, l = lame * (a + b + c); a = k * (l + 2 * G0 * a); b = k * (l + 2 * G0 * b); c = k * (l + 2 * G0 * c); d *= k * G0; g *= k * G0; h *= k * G0; for (let n = 0; n <= top; n++) { const o = 6 * n; sig[o] += C[n] * a; sig[o + 1] += C[n] * b; sig[o + 2] += C[n] * c; sig[o + 3] += C[n] * d; sig[o + 4] += Z[n] * g; sig[o + 5] += Z[n] * h; } }
      for (let n = 0; n <= top; n++) { const o = 6 * n, [a, b, c, d, g, h] = sig.subarray(o, o + 6), u = out[n]; for (let i = 0; i < 9; i++) { const q = 3 * e.nodes[i], k = Nq[i] / r; u[q] += Nr[i] * a + k * c + Ny[i] * d - n * k * g; u[q + 1] += Ny[i] * b + Nr[i] * d - n * k * h; u[q + 2] += n * k * c + (Nr[i] - k) * g + Ny[i] * h; } }
    } }
    for (let n = 0; n <= top; n++) for (const { e } of mine) for (const g of e.nodes) for (let a = 0; a < 3; a++) if (dead(3 * g + a, n)) out[n][3 * g + a] = 0;
  }
  const zero = () => Array.from({ length: top + 1 }, () => new Float64Array(N)), dot = (a, b) => { let s = 0; for (let n = 0; n <= top; n++) for (let i = 0; i < N; i++) s += a[n][i] * b[n][i]; return s; }, guide = (r) => r.map((v, n) => { const x = backsolve(fac[n], Float64Array.from(v)); for (let i = 0; i < N; i++) x[i] /= wt(n); return x; });
  /* solve (K + dK) d = -dK U0, d: what the spokes add to the smeared answer U0. K p is carried along instead of worked out: K z = r where z = guide(r) */
  function solve(forces, to = tol) {
    const F = zero(); forces.forEach((v, n) => { for (let j = 0; j < m.nx; j++) for (let a = 0; a < 3; a++) if (!(n === 0 && a === 2)) F[n][3 * m.id(j, m.nr - 1) + a] = v[3 * j + a]; }); const U0 = guide(F), r = zero(); extraK(U0, r); for (const v of r) for (let i = 0; i < N; i++) v[i] = -v[i];
    const d = zero(); let z = guide(r), p = z.map((v) => Float64Array.from(v)), Kp = r.map((v) => Float64Array.from(v)), rz = dot(r, z); const first = rz; let k = 0;
    for (; rz > to * to * first && first > 0; k++) { if (k >= most) throw new Error(`the spokes did not settle in ${most} rounds`); const Ap = Kp.map((v) => Float64Array.from(v)); extraK(p, Ap); const a = rz / dot(p, Ap); if (!(a > 0)) throw new Error('the spoked core lost its stiffness'); for (let n = 0; n <= top; n++) for (let i = 0; i < N; i++) { d[n][i] += a * p[n][i]; r[n][i] -= a * Ap[n][i]; } z = guide(r); const next = dot(r, z), b = next / rz; rz = next; for (let n = 0; n <= top; n++) for (let i = 0; i < N; i++) { p[n][i] = z[n][i] + b * p[n][i]; Kp[n][i] = r[n][i] + b * Kp[n][i]; } }
    return { rounds: k, U: U0.map((v, n) => v.map((x, i) => x + d[n][i])), extra: d.map((v) => { const e = new Float64Array(3 * m.nx); for (let j = 0; j < m.nx; j++) for (let a = 0; a < 3; a++) e[3 * j + a] = v[3 * m.id(j, m.nr - 1) + a]; return e; }) };
  }
  return { solve, extra: (f, to) => solve(f, to).extra, top };
}
