/* A ring of nearly incompressible rubber, squeezed and tilted between rigid parts it may slide on and bulge into, solved in 3D by finite elements at large deformation.
   Used for bushings, and for a slice of a wheel on the road (wheel3d.mjs), whose mesh names the nodes that are bonded to its core (`bond`). Lengths in mm and stresses in units of the rubber's own Young's modulus, so one solution serves every durometer: a force comes out in E x mm2, a moment in E x mm3.
   Half the ring is solved (x >= 0); the motion is symmetric about the plane x = 0: shift along y, squeeze along z, tilt about x.
     rubber: Mooney-Rivlin, kept at its volume by the mean pressure of each block (eight-node blocks with one pressure each) [LIT: Bonet & Wood, Nonlinear Continuum Mechanics for FEA]
     contact: nine points on every face of the ring's surface against rigid surfaces of revolution, by a stiff spring where it presses and Coulomb friction along the surface
   Newton's method with a banded solver; no libraries. */
const { PI, sqrt, sin, cos, tan, abs, max, min, hypot } = Math;

export const BULK = 200;   // bulk modulus over Young's modulus. Real urethane has 100 to 300 [LIT, 2 GPa over 7 to 20 MPa]
const PRESS0 = 12, GRIP0 = 1; // contact springs, E per mm of overlap: into the surface, along it
const SOFT0 = 0.03;           // mm over which a touch builds up, so that Newton sees no corner
const HOLD0 = 1e-3;          // a faint drag toward the last step's place, E mm: a ring that nothing holds would float off. Up to 30 times that for a moment where a step won't settle
const G8 = [-1, 1].map((s) => s / sqrt(3)), CORNER = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];

/* rigid surfaces, in their own frame: r from the axis, z > 0 where the rubber is. Each returns [distance (below 0: overlap), d/dr, d/dz, curvature of the profile] */
export const floor = (R, round = 0.6) => { const at = (r, z) => { const a = r - (R - round), b = z + round; if (a <= 0 || b <= 0) return a > b ? [a - round, 1, 0, 0] : [z, 0, 1, 0]; const d = hypot(a, b); return [d - round, a / d, b / d, 1 / d]; }; return { at, kind: 'floor', R }; };
/** A wall around the floor: r0 its inner foot, h how high, angle (rad) how far it leans out, half: half its thickness; its rim is round. */
export const wall = (r0, h, angle, half = 0.8) => { const top = max(0.05, h - half), a0 = r0 + half / cos(angle), b0 = a0 + top * tan(angle), ux = b0 - a0, uz = top, L2 = ux * ux + uz * uz; return { kind: 'wall', r0, h, at: (r, z) => { const t = min(1, max(0, ((r - a0) * ux + z * uz) / L2)), a = r - a0 - t * ux, b = z - t * uz, d = hypot(a, b) || 1e-9; return [d - half, a / d, b / d, t >= 1 || t <= 0 ? 1 / d : 0]; } }; };
export const pin = (R) => ({ kind: 'pin', at: (r) => [r - R, 1, 0, 0] });

/** Blocks of the ring. outer(s): radius at height s (0 at the washer, 1 at the seat); inner: bore radius; hard(r, s): how many times stiffer the material is there (an insert). */
export function ring({ H, outer, inner, hard = null, fillet = 0.6, nr = 3, nz = 6, nc = 8 }) {
  const per = (nr + 1) * (nz + 1), n = per * (nc + 1), X = new Float64Array(3 * n), id = (i, j, k) => k * per + j * (nr + 1) + i;
  const full = sqrt(PI / nc / sin(PI / nc)); // the polygon as large as the circle
  const zs = Array.from({ length: nz + 1 }, (_, j) => { const u = j / nz; return u - 0.35 * sin(2 * PI * u) / (2 * PI); }); // finer toward both ends
  for (let k = 0; k <= nc; k++) for (let j = 0; j <= nz; j++) { const s = zs[j], end = j === 0 || j === nz ? fillet : 0, R = outer(s) - end, r0 = inner + end / 2; for (let i = 0; i <= nr; i++) { const r = (r0 + (R - r0) * (i / nr)) * full, a = PI * k / nc, p = 3 * id(i, j, k); X[p] = r * sin(a); X[p + 1] = r * cos(a); X[p + 2] = s * H; } }
  for (let k = 0; k <= nc; k += nc) for (let q = 0; q < per; q++) X[3 * (k * per + q)] = 0;
  const E = [], mat = []; for (let k = 0; k < nc; k++) for (let j = 0; j < nz; j++) for (let i = 0; i < nr; i++) { E.push([0, 1].flatMap((o) => [id(i + o, j, k), id(i + o, j + 1, k), id(i + o, j + 1, k + 1), id(i + o, j, k + 1)])); const s = (zs[j] + zs[j + 1]) / 2; mat.push(hard ? hard(inner + (outer(s) - inner) * ((i + 0.5) / nr), s) : 1); }
  // the faces of its surface; those in the bore meet only the kingpin
  const faces = []; for (let k = 0; k < nc; k++) { for (let i = 0; i < nr; i++) for (const j of [0, nz]) faces.push({ n: [id(i, j, k), id(i + 1, j, k), id(i + 1, j, k + 1), id(i, j, k + 1)], bore: false }); for (let j = 0; j < nz; j++) for (const i of [0, nr]) faces.push({ n: [id(i, j, k), id(i, j + 1, k), id(i, j + 1, k + 1), id(i, j, k + 1)], bore: i === 0 }); }
  const flat = new Uint8Array(n); for (let k = 0; k <= nc; k += nc) for (let q = 0; q < per; q++) flat[k * per + q] = 1;
  return { X, n, E, mat, faces, flat, band: 3 * (2 * per) - 1, H };
}

/** A ring with its material and the surfaces around it. parts: [{ surface, seat }]; seat true: moves with the seat, false: stands still. mooney: the second constant's share of the stiffness. mu: friction. press, grip, soft, hold: the contact's springs, its smoothing and the faint drag, where the defaults (made for bushings) don't fit: a wheel on the road is pressed a hundred times less deep. tight: how far (mm) the ring overlaps a wall before anything moves. glued: both ends held to their surfaces (for checks). */
export function solid(mesh, { parts, mooney = 0.6, mu = 0.5, glued = false, tight = 0, press: PRESS = PRESS0, grip: GRIP = GRIP0, soft: SOFT = SOFT0, hold: HOLD = HOLD0 } = {}) {
  /* overlap counted at distance d, and how fast it grows */
  const over = (d) => (d < -SOFT ? -d : ((SOFT - d) * (SOFT - d)) / (4 * SOFT)), grow = (d) => (d < -SOFT ? 1 : (SOFT - d) / (2 * SOFT));
  const { X, n, E, mat, faces, flat, H } = mesh, N = 3 * n, B = mesh.band, W = 2 * B + 1, G2 = 1 / 3, c10 = G2 / 2 * (1 - mooney), c01 = G2 / 2 * mooney; // G = 2 (c10 + c01) = E / 3
  // shape functions' slopes at the eight points of every block
  const S = E.map((e) => G8.flatMap((a) => G8.flatMap((b) => G8.map((c) => {
    const dl = CORNER.map(([p, q, r]) => [p * (1 + q * b) * (1 + r * c) / 8, q * (1 + p * a) * (1 + r * c) / 8, r * (1 + p * a) * (1 + q * b) / 8]), J = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    e.forEach((g, m) => { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) J[3 * i + j] += X[3 * g + i] * dl[m][j]; });
    const C = [J[4] * J[8] - J[5] * J[7], J[2] * J[7] - J[1] * J[8], J[1] * J[5] - J[2] * J[4], J[5] * J[6] - J[3] * J[8], J[0] * J[8] - J[2] * J[6], J[2] * J[3] - J[0] * J[5], J[3] * J[7] - J[4] * J[6], J[1] * J[6] - J[0] * J[7], J[0] * J[4] - J[1] * J[3]], det = J[0] * C[0] + J[1] * C[3] + J[2] * C[6];
    if (!(det > 0)) throw new Error('a block of the ring is inside out'); const d = new Float64Array(24); dl.forEach((g, m) => { for (let j = 0; j < 3; j++) d[3 * m + j] = (g[0] * C[j] + g[1] * C[3 + j] + g[2] * C[6 + j]) / det; }); return { d, w: det };
  }))));
  const K = new Float64Array(N * W), R = new Float64Array(N);
  // where touch is looked for: nine points on each face, each answering for a share of its area
  const G3 = [[-sqrt(0.6), 5 / 9], [0, 8 / 9], [sqrt(0.6), 5 / 9]], points = faces.flatMap((f) => G3.flatMap(([a, wa]) => G3.map(([b, wb]) => { const u = [0, 0, 0], v = [0, 0, 0], sa = [-1, 1, 1, -1], sb = [-1, -1, 1, 1], w = sa.map((s, m) => (1 + s * a) * (1 + sb[m] * b) / 4); f.n.forEach((g, m) => { for (let e = 0; e < 3; e++) { u[e] += X[3 * g + e] * sa[m] * (1 + sb[m] * b) / 4; v[e] += X[3 * g + e] * sb[m] * (1 + sa[m] * a) / 4; } }); return { n: f.n, w, bore: f.bore, area: wa * wb * hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) }; }))), surface = points.reduce((t, q) => t + q.area, 0);
  const spot = (x, q, e) => q.w[0] * x[3 * q.n[0] + e] + q.w[1] * x[3 * q.n[1] + e] + q.w[2] * x[3 * q.n[2] + e] + q.w[3] * x[3 * q.n[3] + e];
  const F = new Float64Array(9), I = new Float64Array(9), P = new Float64Array(9), A = new Float64Array(81), ke = new Float64Array(576), re = new Float64Array(24), gJ = new Float64Array(24), AB = new Float64Array(9 * 24), T1 = new Float64Array(9);
  let last = null, ease = 0, hold = HOLD; // pose of the seat now; how much wider the walls still are (a ring that is a tight fit is let in slowly)
  const invT = () => { const [a, b, c, d, e, f, g, h, i] = F, J = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g); if (J <= 0) return J; I[0] = (e * i - f * h) / J; I[1] = (f * g - d * i) / J; I[2] = (d * h - e * g) / J; I[3] = (c * h - b * i) / J; I[4] = (a * i - c * g) / J; I[5] = (b * g - a * h) / J; I[6] = (b * f - c * e) / J; I[7] = (c * d - a * f) / J; I[8] = (a * e - b * d) / J; return J; };

  const press = new Float64Array(E.length); // each block's pressure, an unknown of its own while Newton iterates: it keeps the stiff volume from slowing him down
  /** Residual into R, tangent into K when asked. free: with the pressures as they stand (`press`), the volumes' error added so that a solved step corrects both; without it the pressure is the one the volume gives. false: a block turned inside out. */
  function inside(x, tangent, free = false) {
    for (let el = 0; el < E.length; el++) {
      const e = E[el], sh = S[el], q = mat[el]; re.fill(0); gJ.fill(0); if (tangent) ke.fill(0); let V0 = 0, V = 0;
      const load = (d) => { F.fill(0); for (let m = 0; m < 8; m++) { const p = 3 * e[m]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) F[3 * i + j] += x[p + i] * d[3 * m + j]; } return invT(); };
      for (const { d, w } of sh) { const J = load(d); if (!(J > 0.02)) return false; V0 += w; V += w * J; for (let m = 0; m < 8; m++) for (let i = 0; i < 3; i++) gJ[3 * m + i] += w * J * (I[3 * i] * d[3 * m] + I[3 * i + 1] * d[3 * m + 1] + I[3 * i + 2] * d[3 * m + 2]); }
      const want = BULK * (V / V0 - 1), p = free ? press[el] : want;
      for (const { d, w } of sh) {
        const J = load(d), a = J ** (-2 / 3), b = a * a, C = T1; let I1 = 0, tr = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += F[3 * k + i] * F[3 * k + j]; C[3 * i + j] = s; tr += s * s; if (i === j) I1 += s; } const I2 = (I1 * I1 - tr) / 2, k1 = 2 * c10 * q * a, k2 = 2 * c01 * q * b, FC = new Float64Array(9);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += F[3 * i + k] * C[3 * k + j]; FC[3 * i + j] = s; }
        for (let i = 0; i < 9; i++) P[i] = k1 * (F[i] - I1 / 3 * I[i]) + k2 * (I1 * F[i] - FC[i] - 2 / 3 * I2 * I[i]) + p * J * I[i];
        for (let m = 0; m < 8; m++) for (let i = 0; i < 3; i++) re[3 * m + i] += w * (P[3 * i] * d[3 * m] + P[3 * i + 1] * d[3 * m + 1] + P[3 * i + 2] * d[3 * m + 2]);
        if (!tangent) continue;
        for (let c = 0; c < 9; c++) { // the change of P with one number of F
          const u = (c / 3) | 0, v = c % 3, iv = I[c], dI1 = 2 * F[c], dI2 = 2 * (I1 * F[c] - FC[c]);
          for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const r = 3 * i + j, dF = r === c ? 1 : 0, dInv = -I[3 * i + v] * I[3 * u + j]; // d(F^-T)
            const dC = F[3 * i + v] * F[3 * u + j] + (j === v ? F[3 * i] * F[3 * u] + F[3 * i + 1] * F[3 * u + 1] + F[3 * i + 2] * F[3 * u + 2] : 0) + (i === u ? C[3 * v + j] : 0); // d(FC) = dF C + F dF^T F + F F^T dF
            A[9 * r + c] = -2 / 3 * iv * k1 * (F[r] - I1 / 3 * I[r]) + k1 * (dF - dI1 / 3 * I[r] - I1 / 3 * dInv) - 4 / 3 * iv * k2 * (I1 * F[r] - FC[r] - 2 / 3 * I2 * I[r]) + k2 * (dI1 * F[r] + I1 * dF - dC - 2 / 3 * (dI2 * I[r] + I2 * dInv)) + p * J * (iv * I[r] + dInv); }
        }
        for (let r = 0; r < 9; r++) for (let m = 0; m < 8; m++) { const d0 = d[3 * m], d1 = d[3 * m + 1], d2 = d[3 * m + 2]; for (let k = 0; k < 3; k++) AB[24 * r + 3 * m + k] = w * (A[9 * r + 3 * k] * d0 + A[9 * r + 3 * k + 1] * d1 + A[9 * r + 3 * k + 2] * d2); }
        for (let m = 0; m < 8; m++) { const d0 = d[3 * m], d1 = d[3 * m + 1], d2 = d[3 * m + 2]; for (let i = 0; i < 3; i++) { const o = 24 * (3 * m + i), r0 = 72 * i, r1 = r0 + 24, r2 = r0 + 48; for (let c = 0; c < 24; c++) ke[o + c] += d0 * AB[r0 + c] + d1 * AB[r1 + c] + d2 * AB[r2 + c]; } }
      }
      const kv = BULK / V0; for (let m = 0; m < 8; m++) for (let i = 0; i < 3; i++) { const r = 3 * e[m] + i, a = 3 * m + i; R[r] += re[a] + (want - p) * gJ[a]; if (tangent) for (let l = 0; l < 8; l++) for (let j = 0; j < 3; j++) { const c = 3 * l + j; K[r * W + 3 * e[l] + j - r + B] += ke[24 * a + c] + kv * gJ[a] * gJ[c]; } }
    }
    return true;
  }

  const anchors = new Map(); // where along each surface a node sticks, in the surface's frame
  const frame = (part, pose) => (part.seat ? { y: pose.shift, z: H - pose.squeeze, c: cos(pose.tilt), s: sin(pose.tilt), up: -1 } : { y: 0, z: 0, c: 1, s: 0, up: 1 });
  function outside(x, pose, tangent, got) {
    for (let q = 0; q < parts.length; q++) {
      const part = parts[q], f = frame(part, pose), isPin = part.surface.kind === 'pin'; let Fy = 0, Fz = 0, M = 0, slid = 0, held = 0;
      for (let i = 0; i < points.length; i++) {
        const pt = points[i]; if (isPin !== pt.bore) continue;
        const lx = spot(x, pt, 0), dy = spot(x, pt, 1) - f.y, dz = spot(x, pt, 2) - f.z, ly = f.c * dy + f.s * dz, lz = f.up * (-f.s * dy + f.c * dz), r = hypot(lx, ly) || 1e-9, [d1, nr, nz, curve] = part.surface.at(r, lz), d = part.surface.kind === 'wall' ? d1 + ease : d1; if (d >= SOFT) continue;
        const cx = lx / r, cy = ly / r, nl = [nr * cx, nr * cy, nz], A0 = pt.area, fn = PRESS * A0 * over(d), kn = PRESS * A0 * grow(d), Tl = [-nz * cx, -nz * cy, nr], Hl = [-cy, cx, 0]; // normal, along the profile, around it
        // friction, from where the node stuck last
        const an = anchors.get(i * 8 + q), kt = GRIP * A0, m = part.mu ?? mu; let tx = lx - an[0], ty = ly - an[1], tz = lz - an[2]; const nn = tx * nl[0] + ty * nl[1] + tz * nl[2]; tx -= nn * nl[0]; ty -= nn * nl[1]; tz -= nn * nl[2]; const t = hypot(tx, ty, tz), most = m * fn, yet = most / kt, far = sqrt(t * t + yet * yet + 1e-24), g = most / far; // sticks for small slips, reaches Coulomb's limit for long ones
        const fl = [fn * nl[0] - g * tx, fn * nl[1] - g * ty, fn * nl[2] - g * tz]; if (t > yet) slid += fn; held += fn;
        const gy = f.c * fl[1] - f.s * f.up * fl[2], gz = f.s * fl[1] + f.c * f.up * fl[2]; for (let m = 0; m < 4; m++) { const p = 3 * pt.n[m], w = pt.w[m]; R[p] -= w * fl[0]; R[p + 1] -= w * gy; R[p + 2] -= w * gz; } Fy -= gy; Fz -= gz; M -= dy * gz - dz * gy;
        if (got?.spots) got.spots.push({ part: q, x: lx, y: spot(x, pt, 1), z: spot(x, pt, 2), from: [spot(X, pt, 0), spot(X, pt, 1), spot(X, pt, 2)], area: A0, p: fn / A0, s: [-g * tx / A0, -g * ty / A0, -g * tz / A0], slid: t > yet });
        if (!tangent) continue;
        const k = [0, 0, 0, 0, 0, 0, 0, 0, 0], tl = [tx, ty, tz]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const nab = nl[a] * nl[b], I0 = (a === b ? 1 : 0) - nab; k[3 * a + b] = kn * nab - fn * (curve * Tl[a] * Tl[b] + nr / r * Hl[a] * Hl[b]) + g * (I0 - tl[a] * tl[b] / (far * far)) - (m * kn / far) * (1 - (yet * yet) / (far * far)) * tl[a] * nl[b]; }
        const Q = [1, 0, 0, 0, f.c, f.s, 0, -f.up * f.s, f.up * f.c]; // local = Q world
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { let s = 0; for (let u = 0; u < 3; u++) for (let v = 0; v < 3; v++) s += Q[3 * u + a] * k[3 * u + v] * Q[3 * v + b]; for (let e = 0; e < 4; e++) for (let h = 0; h < 4; h++) { const row = 3 * pt.n[e] + a; K[row * W + 3 * pt.n[h] + b - row + B] += pt.w[e] * pt.w[h] * s; } }
      }
      if (got) got.push({ Fy: 2 * Fy, Fz: 2 * Fz, M: 2 * M, slid: held ? slid / held : 0, held: 2 * held });
    }
  }
  /* glued ends, for checks: nodes of both ends move with their surface */
  const bond = mesh.bond, ends = glued ? [...Array(n).keys()].filter((i) => X[3 * i + 2] < 1e-9 || X[3 * i + 2] > H - 1e-9) : bond ? [...Array(n).keys()].filter((i) => bond[i]) : [], moves = (i) => bond || X[3 * i + 2] > 1e-9, isEnd = new Uint8Array(n); for (const i of ends) isEnd[i] = 1;
  const place = (x, pose) => { for (const i of ends) if (moves(i)) { const y = X[3 * i + 1], up = X[3 * i + 2] - H, c = cos(pose.tilt), s = sin(pose.tilt); x[3 * i + 1] = pose.shift + y * c - up * s; x[3 * i + 2] = H - pose.squeeze + y * s + up * c; } }; // as one rigid body with the seat, about its middle
  const fixed = (i, a) => (a === 0 && flat[i]) || isEnd[i];

  function remember(x, pose) { for (let q = 0; q < parts.length; q++) { const f = frame(parts[q], pose); for (let i = 0; i < points.length; i++) { const pt = points[i]; if ((parts[q].surface.kind === 'pin') !== pt.bore) continue; const dy = spot(x, pt, 1) - f.y, dz = spot(x, pt, 2) - f.z, l = [spot(x, pt, 0), f.c * dy + f.s * dz, f.up * (-f.s * dy + f.c * dz)], r = hypot(l[0], l[1]) || 1e-9, [d1, nr, nz] = parts[q].surface.at(r, l[2]), d = parts[q].surface.kind === 'wall' ? d1 + ease : d1, key = i * 8 + q, an = anchors.get(key);
    if (d < SOFT && an) { const nl = [nr * l[0] / r, nr * l[1] / r, nz], u = l.map((v, a) => v - an[a]), nn = u[0] * nl[0] + u[1] * nl[1] + u[2] * nl[2], tv = u.map((v, a) => v - nn * nl[a]), t = hypot(...tv), yet = (parts[q].mu ?? mu) * PRESS * over(d) / GRIP, k = t > 3 * yet ? (3 * yet) / t : 1; /* the spring stays as long as the force it holds needs, up to 95 % of the limit; past that the foot is dragged along */ anchors.set(key, l.map((v, a) => v - k * tv[a])); } else anchors.set(key, l); } } }
  const drag = (z, tangent) => { for (let i = 0; i < N; i++) { R[i] += hold * (z[i] - x[i]); if (tangent) K[i * W + B] += hold; } };
  const still = () => { for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) if (fixed(i, a)) R[3 * i + a] = 0; let s = 0; for (let i = 0; i < N; i++) s += R[i] * R[i]; return sqrt(s); };
  const miss = (z, pose) => { R.fill(0); if (!inside(z, false)) return Infinity; outside(z, pose, false); drag(z, false); return still(); };

  function solveBand(b) { // LU without pivoting, in place
    for (let k = 0; k < N; k++) { const pv = K[k * W + B], ko = k * W + B - k, top = min(N - 1, k + B); for (let i = k + 1; i <= top; i++) { const io = i * W + B - i, l = K[io + k] / pv; if (l === 0) continue; for (let j = k + 1; j <= top; j++) K[io + j] -= l * K[ko + j]; b[i] -= l * b[k]; } }
    for (let k = N - 1; k >= 0; k--) { const ko = k * W + B - k, top = min(N - 1, k + B); let s = b[k]; for (let j = k + 1; j <= top; j++) s -= K[ko + j] * b[j]; b[k] = s / K[ko + k]; }
  }
  const vol = new Float64Array(E.length);
  /** The pressure each block's volume gives at x, and with dx what it would be after that step, to first order. */
  function volumes(x, dx) { for (let el = 0; el < E.length; el++) { const e = E[el]; let V0 = 0, V = 0; for (const { d, w } of S[el]) { F.fill(0); for (let m = 0; m < 8; m++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) F[3 * i + j] += x[3 * e[m] + i] * d[3 * m + j]; const J = invT(); V0 += w; V += w * J; if (dx) for (let m = 0; m < 8; m++) for (let i = 0; i < 3; i++) V += w * J * dx[3 * e[m] + i] * (I[3 * i] * d[3 * m] + I[3 * i + 1] * d[3 * m + 1] + I[3 * i + 2] * d[3 * m + 2]); } vol[el] = BULK * (V / V0 - 1); } return vol; }
  const x = Float64Array.from(X); let iterations = 0;
  /** One step to a pose from the last one. Returns true when it settled. */
  function step(pose, tol) {
    const y = Float64Array.from(x); if (last) for (let i = 0; i < n; i++) { const s = X[3 * i + 2] / H, Y = X[3 * i + 1]; y[3 * i + 1] += s * (pose.shift - last.shift); y[3 * i + 2] += s * (last.squeeze - pose.squeeze + Y * (sin(pose.tilt) - sin(last.tilt))); } // first guess: moves along in proportion to its height
    place(y, pose); let was = miss(y, pose); if (!Number.isFinite(was)) return false; const first = was, z = new Float64Array(N), dx = new Float64Array(N); press.set(volumes(x)); let grew = 0;
    for (let it = 0; it < 18; it++) {
      if (was < tol) { x.set(y); return true; }
      R.fill(0); K.fill(0); inside(y, true, true); outside(y, pose, true); drag(y, true); for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) if (fixed(i, a)) { const r = 3 * i + a; R[r] = 0; for (let c = max(0, r - B); c <= min(N - 1, r + B); c++) { K[r * W + c - r + B] = 0; K[c * W + r - c + B] = 0; } K[r * W + B] = 1; }
      for (let i = 0; i < N; i++) dx[i] = -R[i]; solveBand(dx); iterations++; let big = 0; for (const v of dx) big = max(big, abs(v)); if (!Number.isFinite(big)) return false;
      let h = min(1, 1.5 / big), next = Infinity; for (let c = 0; c < 4; c++, h /= 2) { for (let i = 0; i < N; i++) z[i] = y[i] + h * dx[i]; next = miss(z, pose); if (Number.isFinite(next)) break; }
      if (!Number.isFinite(next) || next > 30 * first || (next > 0.9 * was && ++grew > 6)) return false;
      const p0 = volumes(y, dx); for (let e = 0; e < E.length; e++) press[e] += h * (p0[e] - press[e]); y.set(z); was = next;
    }
    return false;
  }
  /** Move the seat to { squeeze, shift, tilt } (mm, mm, rad), in as many steps as it takes. Returns the force and moment of the rubber on the seat about the seat's middle, and how it stands; null where it can't get there. */
  function go(pose, { biggest = 0.6, tol = 1e-4 * surface * 0.02 } = {}) {
    if (!last) { last = { squeeze: 0, shift: 0, tilt: 0 }; remember(x, last); if (tight > 0) { for (const k of [0.75, 0.5, 0.25, 0]) { ease = tight * k; if (!step(last, tol)) return null; } anchors.clear(); remember(x, last); } }
    const from = last, far = max(abs(pose.squeeze - from.squeeze), abs(pose.shift - from.shift), 12 * abs(pose.tilt - from.tilt)); let done = 0, stride = min(1, biggest / max(1e-9, far)), fails = 0;
    while (done < 1 - 1e-9) { const u = min(1, done + stride), at = {}; for (const k of ['squeeze', 'shift', 'tilt']) at[k] = from[k] + u * (pose[k] - from[k]); if (step(at, tol)) { remember(x, at); last = at; done = u; hold = max(HOLD, hold / 3); stride *= 1.3; stride = min(stride, 2 * biggest / max(1e-9, far)); } else { stride /= 2; hold = min(30 * HOLD, 3 * hold); if (++fails > 40 || stride * far < 0.002) { hold = HOLD; return null; } } /* held a little harder where it won't settle: with such short steps the drag stays small */ }
    return state();
  }
  function state() {
    const got = []; R.fill(0); inside(x, false);
    if (ends.length) { let Fy = 0, Fz = 0, M = 0; for (const i of ends) if (moves(i)) { const g = [R[3 * i + 1], R[3 * i + 2]]; Fy -= 2 * g[0]; Fz -= 2 * g[1]; M -= 2 * ((x[3 * i + 1] - last.shift) * g[1] - (x[3 * i + 2] - H + last.squeeze) * g[0]); } if (bond) outside(x, last, false, got); return { Fy, Fz, M, parts: got, iterations }; }
    outside(x, last, false, got); const on = got.filter((_, q) => parts[q].seat), sum = (k) => on.reduce((s, g) => s + g[k], 0); return { Fy: sum('Fy'), Fz: sum('Fz'), M: sum('M'), parts: got, iterations };
  }
  /** Every point of the surface that touches now: where it is and where it was before anything moved (mm), the area it answers for (mm2, in the half that is solved), pressure and the friction on the rubber in the surface's own frame (E), and whether it slides. */
  function touch() { const got = []; got.spots = []; R.fill(0); outside(x, last, false, got); return got.spots; }
  return { go, state, touch, x, mesh, get pose() { return last; } };
}
