/* Cloth, worked out as cloth: a garment is a net of points that hang from the body, are held together by their threads and are pushed by the air. No three.js, no DOM; garments.js cuts the clothes and draws them.
   Drawing only. Nothing here is saved or sent: after a jump in time or place the clothes start from how they lie on the body (reset), and from then on they follow whatever wind there is.

   Where the look comes from, so that nobody has to animate it:
     air      what counts is the wind he feels: the street's wind less his own speed. Air presses the cloth to the side it hits and sucks it off the flanks and the back, as round any post (Cp below), and blows into open
              hems. The gusts in it are lumps of air that travel along with the flow (`noise`), so cloth ripples downwind, faster the faster the air, up to what a screen can show
     threads  a net can fold but hardly stretch, so slack gathers in folds, and a hem snaps back when it runs out of slack
     weight   grams a square metre: a shell flutters, a wet hoodie swings
   Lengths in metres of the usual figure, upright y, in a frame that moves along with the skater but does not turn. */
const RHO = 1.2, G = 9.81, { sqrt, exp, floor, min, max, abs, cos, sin, PI } = Math;

// @sec: the air
/* smooth noise from -1 to 1 in a box that repeats every N */
const N = 32, LUMPS = (() => { const a = new Float32Array(N * N * N); let s = 11; for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = (s / 2147483647) * 2 - 1; } return a; })();
export function noise(x, y, z) {
  const xi = floor(x), yi = floor(y), zi = floor(z); let u = x - xi, v = y - yi, w = z - zi; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
  const x0 = xi & 31, x1 = (xi + 1) & 31, y0 = (yi & 31) << 5, y1 = ((yi + 1) & 31) << 5, z0 = (zi & 31) << 10, z1 = ((zi + 1) & 31) << 10, L = LUMPS;
  const a = L[x0 + y0 + z0] + (L[x1 + y0 + z0] - L[x0 + y0 + z0]) * u, b = L[x0 + y1 + z0] + (L[x1 + y1 + z0] - L[x0 + y1 + z0]) * u, c = L[x0 + y0 + z1] + (L[x1 + y0 + z1] - L[x0 + y0 + z1]) * u, d = L[x0 + y1 + z1] + (L[x1 + y1 + z1] - L[x0 + y1 + z1]) * u;
  const e = a + (b - a) * v; return e + (c + (d - c) * v - e) * w;
}
/** The wind at a moment (s), from its mean { wx, wz } in m/s: it swells and drops over seconds, shudders in between and swings about its direction, more between houses and the harder it blows. */
export function gust(mean, t, out = {}) {
  const U = sqrt(mean.wx * mean.wx + mean.wz * mean.wz), rough = 0.35 + 0.15 * min(1, U / 15), k = max(0.1, 1 + rough * (1.3 * noise(t / 4.5, 3.5, 0.5) + 0.8 * noise(t / 1.4, 9.5, 0.5) + 0.4 * noise(t / 0.45, 17.5, 0.5))), a = 0.45 * noise(t / 3.1, 25.5, 0.5) + 0.15 * noise(t / 0.7, 29.5, 0.5), c = cos(a) * k, s = sin(a) * k;
  out.x = mean.wx * c - mean.wz * s; out.y = 0.12 * U * noise(t / 0.9, 5.5, 7.5); out.z = mean.wx * s + mean.wz * c; return out;
}
/* pressure on the outside of a round body, in shares of the wind's own (q), by how squarely the wind hits it: 1 faces it, 0 is the flank, -1 the back */
const pressure = (c) => (c > 0 ? -0.9 + 1.9 * c * sqrt(c) : -0.9 - 0.5 * c);

// @sec: the net
/** Numbers of a ring (one row of a tube) in piece.rings: middle, two axes across the limb, one along it, the cloth's half axes, the body's. */
export const RING = 16;
/** pieces: [{ rows, cols, closed, gsm (kg a square metre), hold (how much it keeps its cut), vent (0..1, air that gets in at the hem), loose(r, c) metres a point may leave its place, 0 is sewn on; free(r, c) 0..1: 1 hangs in the wind with both sides, 0 lies round the body;
    rings: Float64Array(rows * RING) for tubes, or away: Float64Array(3 * rows * cols), the way out of the body at each point; legs: true, kept off the thighs }]
    fill(X): puts every point where it is cut to be, for the body of the moment; once here for the body standing straight, from which the threads get their lengths. */
export function createCloth(pieces, fill, { slack = [1.05, 1.03] } = {}) {
  let n = 0; for (const p of pieces) { p.at = n; n += p.rows * p.cols; }
  const X = new Float64Array(3 * n), V = new Float64Array(3 * n), T = new Float64Array(3 * n), T0 = new Float64Array(3 * n), TT = new Float64Array(3 * n), P = new Float64Array(3 * n), nor = new Float64Array(3 * n), A = new Float64Array(3 * n), loose = new Float64Array(n), free = new Float64Array(n);
  const I = [], L = [];
  fill(T);
  const tie = (i, j, k) => { I.push(3 * i, 3 * j); L.push(k * sqrt((T[3 * i] - T[3 * j]) ** 2 + (T[3 * i + 1] - T[3 * j + 1]) ** 2 + (T[3 * i + 2] - T[3 * j + 2]) ** 2)); };
  for (const p of pieces) for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) { // from where it is sewn on down to the hem, so that one pass carries the pull all the way
    const i = p.at + r * p.cols + c, next = c + 1 < p.cols ? i + 1 : p.closed ? i + 1 - p.cols : -1; loose[i] = p.loose(r, c); free[i] = p.free(r, c);
    if (r) { tie(i - p.cols, i, slack[1]); if (next >= 0) { tie(next - p.cols, i, slack[1] * 1.02); tie(i - p.cols, next, slack[1] * 1.02); } }
    if (next >= 0) tie(i, next, slack[0]);
  }
  const pair = Int32Array.from(I), rest = Float64Array.from(L), off = [new Float64Array(3), new Float64Array(3)]; X.set(T); T0.set(T);
  /* which way is out, from the points themselves */
  function normals() {
    for (const p of pieces) { const { rows: R, cols: C, closed, at } = p, way = p.flip ? -1 : 1; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const i = 3 * (at + r * C + c), a = 3 * (at + (r ? r - 1 : 0) * C + c), b = 3 * (at + (r + 1 < R ? r + 1 : r) * C + c), d = 3 * (at + r * C + (c ? c - 1 : closed ? C - 1 : 0)), e = 3 * (at + r * C + (c + 1 < C ? c + 1 : closed ? 0 : c));
      const ax = X[b] - X[a], ay = X[b + 1] - X[a + 1], az = X[b + 2] - X[a + 2], bx = X[e] - X[d], by = X[e + 1] - X[d + 1], bz = X[e + 2] - X[d + 2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = way / (sqrt(x * x + y * y + z * z) || 1e-9); nor[i] = x * l; nor[i + 1] = y * l; nor[i + 2] = z * l;
    } }
  }
  const self = {
    n, X, T, normal: nor, pieces, threads: rest.length,
    /** Everything lies where it is cut to be, and still. */
    reset() { fill(T); X.set(T); T0.set(T); V.fill(0); normals(); },
    /** Only where it is cut to be, without any working out: for somebody far off. */
    lay() { self.reset(); },
    /** dt: seconds since the last picture. air: { x, y, z } the wind he feels, m/s. gravity: m/s2, less while he falls. wet 0..1. knees: [hip, knee, hip, knee] of the thighs as 12 numbers, or null. head: [x, y, z, radius], which a hood stays off, or null. floor: height nothing goes below. */
    step(dt, air, { gravity = G, wet = 0, thighs = null, head = null, floor: low = -1e9 } = {}) {
      if (!(dt > 0)) return; dt = min(dt, 0.05); T0.set(T); fill(T); normals();
      const U0 = sqrt(air.x * air.x + air.y * air.y + air.z * air.z), steps = min(5, max(2, Math.ceil(dt * 115))), h = dt / steps;
      /* lumps of air as large as a chest and as a hand go by at about 0.6 of the wind, but no faster than a screen can show without flicker */
      const o1 = off[0], o2 = off[1], go = (o, size, most) => { const u = (0.6 * U0) / sqrt(1 + ((0.6 * U0) / most) ** 2), k = U0 > 1e-6 ? (u * dt) / (size * U0) : 0; o[0] = (o[0] + air.x * k) % N; o[1] = (o[1] + air.y * k) % N; o[2] = (o[2] + air.z * k) % N; }; go(o1, 0.3, 6.5); go(o2, 0.13, 3);
      for (const p of pieces) { // the push of the air on every point, once a picture
        const m = p.gsm * (1 + 1.1 * wet); for (let i = p.at, end = p.at + p.rows * p.cols; i < end; i++) {
          if (loose[i] <= 0) continue; const k = 3 * i, nx = nor[k], ny = nor[k + 1], nz = nor[k + 2], ax = air.x - V[k], ay = air.y - V[k + 1], az = air.z - V[k + 2], U = sqrt(ax * ax + ay * ay + az * az) + 1e-6, un = ax * nx + ay * ny + az * nz, c = -un / U, q = 0.5 * RHO * U * U, f = free[i];
          const x = X[k], y = X[k + 1], z = X[k + 2], lump = noise(x / 0.3 - o1[0], y / 0.3 - o1[1], z / 0.3 - o1[2]) + 0.6 * noise(x / 0.13 - o2[0], y / 0.13 - o2[1], z / 0.13 - o2[2]);
          const lee = c > 0.6 ? 0.35 : c > 0 ? 0.35 + 1.25 * (0.6 - c) : 1.1, out = q * ((1 - f) * (p.vent - pressure(c)) + lump * lee * 2.1 * (1 + 0.5 * f)) / m;
          A[k] = nx * out; A[k + 1] = ny * out; A[k + 2] = nz * out;
        }
      }
      for (let s = 1; s <= steps; s++) {
        const u = s / steps; for (let k = 0; k < TT.length; k++) TT[k] = T0[k] + (T[k] - T0[k]) * u;
        for (const p of pieces) {
          const m = p.gsm * (1 + 1.1 * wet), pull = p.hold * (1 - 0.5 * wet) * h, calm = exp(-2.2 * h); for (let i = p.at, end = p.at + p.rows * p.cols; i < end; i++) {
            const k = 3 * i; P[k] = X[k]; P[k + 1] = X[k + 1]; P[k + 2] = X[k + 2]; if (loose[i] <= 0) { X[k] = TT[k]; X[k + 1] = TT[k + 1]; X[k + 2] = TT[k + 2]; continue; }
            const nx = nor[k], ny = nor[k + 1], nz = nor[k + 2], f = free[i]; let vx = V[k] * calm + A[k] * h + (TT[k] - X[k]) * pull, vy = V[k + 1] * calm + (A[k + 1] - gravity) * h + (TT[k + 1] - X[k + 1]) * pull, vz = V[k + 2] * calm + A[k + 2] * h + (TT[k + 2] - X[k + 2]) * pull;
            // a flap goes with the wind that hits it; cloth round a body has to shove air aside to move at all; both are dragged along a little
            const gx = (T[k] - T0[k]) / dt, gy = (T[k + 1] - T0[k + 1]) / dt, gz = (T[k + 2] - T0[k + 2]) / dt, w0 = (0.5 * RHO * (U0 + 1.5)) / m, sail = (air.x - vx) * nx + (air.y - vy) * ny + (air.z - vz) * nz, shell = (gx - vx) * nx + (gy - vy) * ny + (gz - vz) * nz, kick = f * sail * (1 - exp(-1.5 * w0 * h)) + (1 - f) * shell * (1 - exp(-w0 * h));
            const along = (1 - exp(-0.07 * w0 * h)) * (0.4 + 0.6 * f); vx += nx * kick + (air.x - vx - nx * sail) * along; vy += ny * kick + (air.y - vy - ny * sail) * along; vz += nz * kick + (air.z - vz - nz * sail) * along;
            const v = sqrt(vx * vx + vy * vy + vz * vz), most = 0.05 / h, b = v > most ? most / v : 1; X[k] += vx * b * h; X[k + 1] += vy * b * h; X[k + 2] += vz * b * h;
          }
        }
        for (let turn = 0; turn < 3; turn++) for (let t = 0; t < rest.length; t++) { // threads: stiff when pulled, soft when pushed together
          const i = pair[2 * t], j = pair[2 * t + 1], dx = X[j] - X[i], dy = X[j + 1] - X[i + 1], dz = X[j + 2] - X[i + 2], d2 = dx * dx + dy * dy + dz * dz, l = rest[t], a = loose[i / 3] > 0 ? 1 : 0, b = loose[j / 3] > 0 ? 1 : 0; if (!(a + b)) continue;
          const d = sqrt(d2) || 1e-9, e = ((d - l) / d) * (d > l ? 0.95 : 0.06) / (a + b); X[i] += dx * e * a; X[i + 1] += dy * e * a; X[i + 2] += dz * e * a; X[j] -= dx * e * b; X[j + 1] -= dy * e * b; X[j + 2] -= dz * e * b;
        }
        keep(thighs, head, low, 1 / h);
      }
    },
  };
  /* no point goes further from its place than it may, nor into the body, the thighs or the road; what it does on the way is its speed */
  function keep(thighs, head, low, per) {
    for (const p of pieces) { const R = p.rings, C = p.cols; for (let i = p.at, end = p.at + p.rows * C, j = 0; i < end; i++, j++) {
      if (loose[i] <= 0) { V[3 * i] = V[3 * i + 1] = V[3 * i + 2] = 0; continue; } const k = 3 * i; let dx = X[k] - TT[k], dy = X[k + 1] - TT[k + 1], dz = X[k + 2] - TT[k + 2]; const d = sqrt(dx * dx + dy * dy + dz * dz), most = loose[i]; if (d > most) { const s = most / d; X[k] = TT[k] + dx * s; X[k + 1] = TT[k + 1] + dy * s; X[k + 2] = TT[k + 2] + dz * s; } let hit = 0;
      if (R) { const r = floor(j / C) * RING, x = X[k] - R[r], y = X[k + 1] - R[r + 1], z = X[k + 2] - R[r + 2], a = x * R[r + 3] + y * R[r + 4] + z * R[r + 5], b = x * R[r + 6] + y * R[r + 7] + z * R[r + 8], e = sqrt((a / R[r + 14]) ** 2 + (b / R[r + 15]) ** 2);
        if (e < 1 && e > 0.02) { const g = 1 / e - 1; X[k] += (R[r + 3] * a + R[r + 6] * b) * g; X[k + 1] += (R[r + 4] * a + R[r + 7] * b) * g; X[k + 2] += (R[r + 5] * a + R[r + 8] * b) * g; hit = 1; }
      } else { const W = p.away, q = 3 * j; dx = X[k] - TT[k]; dy = X[k + 1] - TT[k + 1]; dz = X[k + 2] - TT[k + 2]; const in1 = dx * W[q] + dy * W[q + 1] + dz * W[q + 2]; if (in1 < -0.02) { const g = -0.02 - in1; X[k] += W[q] * g; X[k + 1] += W[q + 1] * g; X[k + 2] += W[q + 2] * g; hit = 1; }
        if (head) { const x = X[k] - head[0], y = X[k + 1] - head[1], z = X[k + 2] - head[2], l = sqrt(x * x + y * y + z * z); if (l < head[3] && l > 1e-6) { const s = head[3] / l - 1; X[k] += x * s; X[k + 1] += y * s; X[k + 2] += z * s; hit = 1; } } }
      if (thighs && p.legs) for (let t = 0; t < 12; t += 6) {
        const ax = thighs[t], ay = thighs[t + 1], az = thighs[t + 2], bx = thighs[t + 3] - ax, by = thighs[t + 4] - ay, bz = thighs[t + 5] - az, u = min(1, max(0, ((X[k] - ax) * bx + (X[k + 1] - ay) * by + (X[k + 2] - az) * bz) / (bx * bx + by * by + bz * bz || 1))), x = X[k] - ax - bx * u, y = X[k + 1] - ay - by * u, z = X[k + 2] - az - bz * u, l = sqrt(x * x + y * y + z * z), g = 0.132 - 0.02 * u;
        if (l < g && l > 1e-6) { const s = g / l - 1; X[k] += x * s; X[k + 1] += y * s; X[k + 2] += z * s; hit = 1; }
      }
      if (X[k + 1] < low) { X[k + 1] = low; hit = 1; }
      const rub = hit ? 0.55 : 1; V[k] = (X[k] - P[k]) * per * rub; V[k + 1] = (X[k + 1] - P[k + 1]) * per * rub; V[k + 2] = (X[k + 2] - P[k + 2]) * per * rub;
    } }
  }
  self.reset(); return self;
}
