/* Cloth, worked out as cloth: a garment is a net of points that hang from the body, are held together by their threads and are pushed by the air. No three.js, no DOM; garments.js cuts the clothes and draws them.
   Drawing only. Nothing here is saved or sent: after a jump in time or place the clothes start from how they lie on the body (reset), and from then on they follow whatever wind there is.

   Where the look comes from, so that nobody has to animate it:
     air      what counts is the wind he feels: the street's wind less his own speed. Air presses the cloth to the side it hits and sucks it off the flanks and the back, as round any post (pressure below), and blows into
              open hems. The gusts in it are lumps of air that travel along with the flow (`noise`), so cloth ripples downwind, faster the faster the air, up to what a screen can show
     threads  a net hardly stretches and hardly shrinks either: where a sleeve or a belly gets shorter than its cloth, the cloth has to go somewhere, so it buckles into folds
     touch    cloth stays off the limbs, off itself and off what is worn over or under it. Every point looks for cloth near it that is not its own neighbour and stays on the outer side of it. Which side that is follows from
              which way both face, not from where they were before, so cloth that did get through finds its way back out. The idea of keeping a skin of air on the outside of every surface is from Offset Geometric Contact
              (Chen and others, SIGGRAPH 2025); many small steps with one round of threads each is from Macklin and others, Small Steps in Physics Simulation, 2019
     weight   grams a square metre: a shell flutters, a wet hoodie swings
   Lengths in metres of the usual figure, upright y, in a frame that moves along with the skater but does not turn. */
const RHO = 1.2, G = 9.81, { sqrt, exp, floor, min, max, abs, cos, sin } = Math;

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
const pressure = (c) => (c > 0 ? -0.6 + 1.6 * c * sqrt(c) : -0.6 - 0.3 * c);

// @sec: the net
const CROWD = 1.3; // cloth that has to fit into less room than it is long falls into folds, but only this much more than the room there is: the rest counts as pressed flat, or it would go through itself. And where it is short, over the point of an elbow, it is let out: a real sleeve would slide up there
const OVER = 0.02; // metres a layer of clothes takes up
/** Numbers of a limb in the body: its two ends, the radius at each, the axis along which it is flatter, and how much flatter (1 is round). */
export const LIMB = 12;
/** net: { n, quads: [a, b, c, d] a face, seen from outside a, b, c, d go round to the left; bends: [i, j] points two threads apart; wide: the same, four apart; gsm, hold, vent, loose, free, layer: Float64Array(n) of what each point is like:
      gsm kg a square metre; hold how much it keeps its place; vent 0..1 air that gets in at the hem; loose metres it may leave its place, 0 is sewn on; free 0..1, 1 hangs in the wind with both sides; layer what is worn over what: higher is further out;
      tube: which tube of cloth a point is part of, and place: how many metres along it: two walls of one tube face each other with their inner sides, everything else with its outer side; snug: metres a point may stand off the limbs, 0 for any: so that what is worn over it always has room; sway: metres a point may slip sideways round its limb, 0 for any: the two walls of a sleeve that the wind presses flat then never pass through each other; bore: metres from the bone that a sleeve or a leg is cut to lie at where it is closer than the limb is thick for loose cloth, else 0; own: Int8Array(n) the limb a point lies round; planes, half: the crease of a folded knee or elbow, see garments.js, and on which side of which a point is (0: none); solid: bits of the limbs that cloth never sinks into; bone: for every limb which sleeve or leg goes round it, 1 to 4, or 0; touch: Int32Array(n) bits of the limbs it may touch, slack: [round, along] or null, along: Uint8Array of the threads, see garments.js }
    limbs: how many limbs. fill(X, B): puts every point where it is cut to be and every limb where it is, for the body of the moment; once here for the body standing straight, from which the threads get their lengths.
    It is a generator, so that it can be made in steps of a few milliseconds: the last answer is the cloth.
    firm: 0..0.6 how stiff the cloth is over four threads: thick cloth doesn't crumple small, it falls into few large folds. dull: how fast it comes to rest by itself, a second. lump: how much larger than usual the lumps of air are that it answers to, for a heavy cloth is slow and a small puff is gone before it moves; grip: how much of them it takes. */
export function* knitting(net, limbs, fill, { gap = 0.03, stretch = () => 1, firm = 0, dull = 1.6, lump: big = 1, grip = 1 } = {}) {
  const { n, quads, gsm, hold, vent, loose, free, layer, own, touch, tube, place, snug, planes, half, solid, sway, bore } = net, A3 = () => new Float64Array(3 * n), X = A3(), V = A3(), T = A3(), T0 = A3(), TT = A3(), P = A3(), nor = A3(), A = A3();
  const B = new Float64Array(limbs * LIMB), B0 = new Float64Array(limbs * LIMB), BB = new Float64Array(limbs * LIMB), nq = quads.length / 4; fill(T, B); B0.set(B);
  /* threads: along the weave stiff, across it (what lets cloth hang round a body) softer, two apart softest: that is what gives a fold its size */
  const pair = [], rest = [], pull = [], push = [], seen = new Set(), tie = (i, j, a, b) => { const key = i < j ? i * n + j : j * n + i; if (i === j || seen.has(key) || (loose[i] <= 0 && loose[j] <= 0)) return; seen.add(key); pair.push(3 * i, 3 * j); rest.push(sqrt((T[3 * i] - T[3 * j]) ** 2 + (T[3 * i + 1] - T[3 * j + 1]) ** 2 + (T[3 * i + 2] - T[3 * j + 2]) ** 2) * stretch(i, j)); pull.push(a); push.push(b); };
  for (let q = 0; q < nq; q++) { if (q % 800 === 799) yield; for (let k = 0; k < 4; k++) tie(quads[4 * q + k], quads[4 * q + ((k + 1) & 3)], 0.95, 0.3); }
  yield; const weave = rest.length; for (let q = 0; q < nq; q++) { if (q % 1200 === 1199) yield; tie(quads[4 * q], quads[4 * q + 2], 0.35, 0.12); tie(quads[4 * q + 1], quads[4 * q + 3], 0.35, 0.12); }
  yield; for (let b = 0; b < net.bends.length; b += 2) tie(net.bends[b], net.bends[b + 1], 0, 0.6);
  yield; if (firm) for (let b = 0; b < net.wide.length; b += 2) tie(net.wide[b], net.wide[b + 1], 0, firm);
  yield; const I = Int32Array.from(pair), L = Float64Array.from(rest), PULL = Float64Array.from(pull), PUSH = Float64Array.from(push), m = L.length, free1 = Float64Array.from(loose, (l) => (l > 0 ? 1 : 0)), share2 = (k) => Float64Array.from(L, (_, t) => { const a = free1[I[2 * t] / 3], b = free1[I[2 * t + 1] / 3]; return (k ? b : a) / (a + b); }), WI = share2(0), WJ = share2(1), SHORT = L.slice(), FAR = L.slice(), home = T.slice(), off = [new Float64Array(3), new Float64Array(3)];
  /* what a point may touch right now, looked up once a picture: limbs near it, and cloth near it */
  const near = new Int8Array(n * 7), many = new Uint8Array(n), hitI = new Int32Array(3 * n), hitJ = new Int32Array(3 * n), hitS = new Float64Array(3 * n), hitA = new Float64Array(3 * n), hitB = new Float64Array(3 * n), where = new Int32Array(n), who1 = new Int32Array(n), near6 = new Float64Array(6 * n), cover = new Float32Array(n), sink = new Float32Array(3 * n), away = new Float32Array(21 * n), room = new Float32Array(7 * n), aside = new Float32Array(3 * n); let hits = 0, box = new Int32Array(0), turn = 0;
  const cell = gap * 1.35, big1 = 0.3 * big, big2 = 0.13 * big;

  /* which way is out, from the faces round a point */
  function normals() {
    nor.fill(0); for (let q = 0; q < quads.length; q += 4) {
      const a = 3 * quads[q], b = 3 * quads[q + 1], c = 3 * quads[q + 2], d = 3 * quads[q + 3], ux = X[c] - X[a], uy = X[c + 1] - X[a + 1], uz = X[c + 2] - X[a + 2], vx = X[d] - X[b], vy = X[d + 1] - X[b + 1], vz = X[d + 2] - X[b + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      nor[a] += x; nor[a + 1] += y; nor[a + 2] += z; nor[b] += x; nor[b + 1] += y; nor[b + 2] += z; nor[c] += x; nor[c + 1] += y; nor[c + 2] += z; nor[d] += x; nor[d + 1] += y; nor[d + 2] += z;
    }
    for (let k = 0; k < nor.length; k += 3) { const l = 1 / (sqrt(nor[k] * nor[k] + nor[k + 1] * nor[k + 1] + nor[k + 2] * nor[k + 2]) || 1e-12); nor[k] *= l; nor[k + 1] *= l; nor[k + 2] *= l; }
  }
  /* cloth against cloth: the nearest point of other cloth, beside the point rather than under it, that is not a neighbour in the weave. The points are sorted into boxes first, so that only near ones are looked at */
  function find() {
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let k = 0; k < X.length; k += 3) { x0 = min(x0, X[k]); x1 = max(x1, X[k]); y0 = min(y0, X[k + 1]); y1 = max(y1, X[k + 1]); z0 = min(z0, X[k + 2]); z1 = max(z1, X[k + 2]); }
    const W = floor((x1 - x0) / cell) + 3, H = floor((y1 - y0) / cell) + 3, D = floor((z1 - z0) / cell) + 3, all = W * H * D; if (!(all < 4e5)) { hits = 0; return; } if (box.length < all + 1) box = new Int32Array(all + 1024); box.fill(0, 0, all + 1); x0 -= cell; y0 -= cell; z0 -= cell;
    for (let i = 0, k = 0; i < n; i++, k += 3) { const b = floor((X[k] - x0) / cell) + W * (floor((X[k + 1] - y0) / cell) + H * floor((X[k + 2] - z0) / cell)); where[i] = b; box[b + 1]++; } for (let b = 0; b < all; b++) box[b + 1] += box[b];
    for (let i = n - 1; i >= 0; i--) { const s = --box[where[i] + 1], q = 6 * s, k = 3 * i; who1[s] = i; near6[q] = X[k]; near6[q + 1] = X[k + 1]; near6[q + 2] = X[k + 2]; near6[q + 3] = nor[k]; near6[q + 4] = nor[k + 1]; near6[q + 5] = nor[k + 2]; } // from here on box[b + 1] is where box b begins
    const wide = (0.85 * gap) ** 2, apart = (2.6 * gap) ** 2, deep = cell, reach2 = wide + deep * deep; hits = 0; for (let i = 0; i < n; i++) cover[i] *= 0.5;
    for (let i = 0; i < n; i++) {
      if (!free1[i]) continue; const k = 3 * i, x = X[k], y = X[k + 1], z = X[k + 2], nx = nor[k], ny = nor[k + 1], nz = nor[k + 2], mine = layer[i]; let best = wide, who = -1, sign = 1, best2 = wide, who2 = -1, lid = false;
      for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) { const b0 = where[i] + W * (b + H * c) - 1; for (let t = box[b0 + 1], end = b0 + 4 <= all ? box[b0 + 4] : n; t < end; t++) {
        const q = 6 * t, dx = x - near6[q], dy = y - near6[q + 1], dz = z - near6[q + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > reach2) continue; const j = who1[t], up = mine - layer[j], face = nx * near6[q + 3] + ny * near6[q + 4] + nz * near6[q + 5];
        if (up < 0) { const e = dx * nx + dy * ny + dz * nz; if (d2 < wide || (e < 0.4 * gap && e > -0.055 && d2 - e * e < 0.7 * wide)) lid = true; continue; } if (up === 0 && face > -0.15) continue;
        const d = dx * near6[q + 3] + dy * near6[q + 4] + dz * near6[q + 5], wall = up === 0 && tube[i] === tube[j] && abs(place[i] - place[j]) < 0.4, e = wall ? abs(d) : d; if (e > 0.5 * gap || e < -deep) continue; const side = d2 - d * d; if (side > (up ? best2 : best)) continue;
        if (up === 0) { const o = 3 * j, hx = home[k] - home[o], hy = home[k + 1] - home[o + 1], hz = home[k + 2] - home[o + 2]; if (hx * hx + hy * hy + hz * hz < apart) continue; best = side; who = j; sign = wall && d < 0 ? -1 : 1; } else { best2 = side; who2 = j; }
      } }
      if (who >= 0) { hitI[hits] = k; hitS[hits] = sign; hitA[hits] = 0.5; hitB[hits] = 0.5 * free1[who]; hitJ[hits++] = 3 * who; } if (who2 >= 0) { hitI[hits] = k; hitS[hits] = 1; hitB[hits] = 0.65 * free1[who2]; hitA[hits] = 0.35; hitJ[hits++] = 3 * who2; } if (lid) cover[i] = 1;
    }
  }
  /* the limbs near a point, its own last, so that it always wins */
  function reach() {
    for (let i = 0; i < n; i++) { many[i] = 0; if (!free1[i]) continue; const k = 3 * i; let c = 0; for (let b = 0; b < limbs && c < 6; b++) { if (b === own[i] || !(touch[i] & (1 << b))) continue; const o = b * LIMB, r = max(B[o + 6], B[o + 7]) + 0.07; if (far2(X[k], X[k + 1], X[k + 2], o) < r * r) { near[7 * i + c] = b; facing(i, c++, o, false); } } if (own[i] >= 0) { near[7 * i + c] = own[i]; facing(i, c++, own[i] * LIMB, true); } many[i] = c; }
  }
  /* From a limb to where a point is cut to be. That is the side it stays on: cloth never gets round to the other side of an arm or a leg. And where it is cut to lie nearer to the limb than its skin, as between a belly and a thigh, it may (room), so that no two limbs ever push it to and fro. */
  function facing(i, c, o, mine) {
    const k = 3 * i, w = 7 * i + c, ax = B[o], ay = B[o + 1], az = B[o + 2], bx = B[o + 3] - ax, by = B[o + 4] - ay, bz = B[o + 5] - az, px = T[k] - ax, py = T[k + 1] - ay, pz = T[k + 2] - az, u0 = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9), u = mine ? u0 : min(1, max(0, u0)), x = px - bx * u, y = py - by * u, z = pz - bz * u, L = sqrt(x * x + y * y + z * z) + 1e-9, l = 1 / L, flat = B[o + 11], v = flat === 1 ? 0 : x * B[o + 8] + y * B[o + 9] + z * B[o + 10], r = OVER * layer[i] + B[o + 6] + (B[o + 7] - B[o + 6]) * min(1, max(0, u0)), f = min(1, sqrt(L * L + v * v * (flat * flat - 1)) / r);
    room[w] = solid & (1 << near[w]) ? 1 : half[i] && (mine || abs(half[i]) === pairOf(near[w])) ? (bore[i] ? min(1, bore[i] / r) : 1) : max(0.2, f); const side = mine || f >= 0.97 ? 1 : 0; away[3 * w] = x * l * side; away[3 * w + 1] = y * l * side; away[3 * w + 2] = z * l * side;
    if (mine && sway[i]) { const g = 1 / (sqrt(bx * bx + by * by + bz * bz) + 1e-9); aside[k] = (by * z - bz * y) * l * g; aside[k + 1] = (bz * x - bx * z) * l * g; aside[k + 2] = (bx * y - by * x) * l * g; }
  }
  const pairOf = (b) => net.bone[b]; // the sleeve or trouser leg (1 to 4, as in half) that goes round this limb
  const far2 = (x, y, z, o) => { const ax = B[o], ay = B[o + 1], az = B[o + 2], bx = B[o + 3] - ax, by = B[o + 4] - ay, bz = B[o + 5] - az, u = min(1, max(0, ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / (bx * bx + by * by + bz * bz + 1e-9))); return (x - ax - bx * u) ** 2 + (y - ay - by * u) ** 2 + (z - az - bz * u) ** 2; };

  let calmFor = 0; const calmAt = new Float32Array(T.length); // seconds without wind since the body was at calmAt: cloth that hangs still comes to rest instead of creeping on, until the body has gone 3 mm from there, however slowly
  let share = 1; // of a picture, how much one step is
  const self = {
    n, X, T, normal: nor, quads, threads: m, home, tube, place, layer, own, cover, sink, // cover: 0..1, how much a point lies under other clothes; sink: how far it is drawn from where it is because of that
    get touching() { return hits; }, limbs: B,
    /** Everything lies where it is cut to be, and still. */
    reset() { calmFor = 0; cover.fill(0); sink.fill(0); hits = 0; turn = 0; fill(T, B); B0.set(B); X.set(T); T0.set(T); V.fill(0); normals(); },
    /** Goes on from how the same clothes in another weave (a cloth like this one) lie and move. from: for each point the nearest one there. */
    take(old, from) { for (let i = 0; i < n; i++) if (free1[i] && from[i] >= 0) for (let k = 0; k < 3; k++) { const a = 3 * i + k, b = 3 * from[i] + k; X[a] = T[a] + old.X[b] - old.T[b]; V[a] = old.speed[b]; } normals(); }, speed: V,
    /** A place for point i to be drawn at: [x, y, z] in Z at 3 * i, kept out of the body like the points themselves. */
    outside(i, Z) { if (!free1[i]) return; const k = 3 * i; clear(i, Z[k], Z[k + 1], Z[k + 2], B, 0); Z[k] = ex; Z[k + 1] = ey; Z[k + 2] = ez; },
    /** dt: seconds since the last picture. air: { x, y, z } the wind he feels, m/s. gravity: m/s2, less while he falls. wet 0..1. floor: height nothing goes below. most: at most this many steps a picture. */
    step(dt, air, { gravity = G, wet = 0, floor: low = -1e9, most: cap = 14 } = {}) {
      if (!(dt > 0)) return; dt = min(dt, 0.05); T0.set(T); B0.set(B); fill(T, B); let gone = 0; for (let k = 0; k < T.length; k += 3) gone = max(gone, abs(T[k] - calmAt[k]) + abs(T[k + 1] - calmAt[k + 1]) + abs(T[k + 2] - calmAt[k + 2])); if (gone < 3e-3 && abs(air.x) + abs(air.y) + abs(air.z) < 0.3) calmFor += dt; else { calmFor = 0; calmAt.set(T); } if (calmFor > 1.5) { V.fill(0); return; } normals(); reach(); if (!(turn++ & 1)) find();
      const U0 = sqrt(air.x * air.x + air.y * air.y + air.z * air.z), steps = min(cap, max(3, Math.ceil(dt * 300))), h = dt / steps, soak = 1 + 1.1 * wet, calm = exp(-dull * h); share = 1 / steps;
      /* lumps of air as large as a chest and as a hand go by at about 0.6 of the wind, but no faster than a screen can show without flicker */
      const o1 = off[0], o2 = off[1], go = (o, size, most) => { const u = (0.6 * U0) / sqrt(1 + ((0.6 * U0) / most) ** 2), k = U0 > 1e-6 ? (u * dt) / (size * U0) : 0; o[0] = (o[0] + air.x * k) % N; o[1] = (o[1] + air.y * k) % N; o[2] = (o[2] + air.z * k) % N; }; go(o1, big1, 6.5 / big); go(o2, big2, 3 / big);
      for (let i = 0; i < n; i++) { // the push of the air on every point, once a picture
        if (!free1[i]) continue; const k = 3 * i, nx = nor[k], ny = nor[k + 1], nz = nor[k + 2], ax = air.x - V[k], ay = air.y - V[k + 1], az = air.z - V[k + 2], U = sqrt(ax * ax + ay * ay + az * az) + 1e-6, un = ax * nx + ay * ny + az * nz, c = -un / U, q = 0.5 * RHO * U * U, f = free[i];
        const x = X[k], y = X[k + 1], z = X[k + 2], lump = grip * (noise(x / big1 - o1[0], y / big1 - o1[1], z / big1 - o1[2]) + 0.6 * noise(x / big2 - o2[0], y / big2 - o2[1], z / big2 - o2[2]));
        const lee = c > 0.6 ? 0.35 : c > 0 ? 0.35 + 1.25 * (0.6 - c) : 1.1, out = (q * ((1 - f) * (vent[i] - pressure(c)) + lump * lee * 2.1 * (1 + 0.5 * f))) / (gsm[i] * soak); const open = 1 - cover[i]; A[k] = nx * out * open; A[k + 1] = ny * out * open; A[k + 2] = nz * out * open;
      }
      for (let t = 0; t < m; t++) { const i = I[2 * t], j = I[2 * t + 1], d = sqrt((T[i] - T[j]) ** 2 + (T[i + 1] - T[j + 1]) ** 2 + (T[i + 2] - T[j + 2]) ** 2); SHORT[t] = min(L[t], CROWD * d); FAR[t] = max(L[t], d); }
      for (let s = 1; s <= steps; s++) {
        const u = s / steps; for (let k = 0; k < TT.length; k++) TT[k] = T0[k] + (T[k] - T0[k]) * u; for (let k = 0; k < BB.length; k++) BB[k] = B0[k] + (B[k] - B0[k]) * u;
        for (let i = 0; i < n; i++) {
          const k = 3 * i; P[k] = X[k]; P[k + 1] = X[k + 1]; P[k + 2] = X[k + 2]; if (!free1[i]) { X[k] = TT[k]; X[k + 1] = TT[k + 1]; X[k + 2] = TT[k + 2]; continue; }
          const nx = nor[k], ny = nor[k + 1], nz = nor[k + 2], f = free[i], mass = gsm[i] * soak, keep1 = hold[i] * (1 - 0.5 * wet) * h; let vx = V[k] * calm + A[k] * h + (TT[k] - X[k]) * keep1, vy = V[k + 1] * calm + (A[k + 1] - gravity) * h + (TT[k + 1] - X[k + 1]) * keep1, vz = V[k + 2] * calm + A[k + 2] * h + (TT[k + 2] - X[k + 2]) * keep1;
          // a flap goes with the wind that hits it; cloth round a body has to shove air aside to move at all; both are dragged along a little
          const gx = (T[k] - T0[k]) / dt, gy = (T[k + 1] - T0[k + 1]) / dt, gz = (T[k + 2] - T0[k + 2]) / dt, w0 = ((0.5 * RHO * (U0 + 1.5)) / mass) * h, sail = (air.x - vx) * nx + (air.y - vy) * ny + (air.z - vz) * nz, shell = (gx - vx) * nx + (gy - vy) * ny + (gz - vz) * nz, kick = (f * sail * 1.5 * w0) / (1 + 1.5 * w0) + ((1 - f) * shell * w0) / (1 + w0);
          const along = ((0.07 * w0) / (1 + 0.07 * w0)) * (0.4 + 0.6 * f); vx += nx * kick + (air.x - vx - nx * sail) * along; vy += ny * kick + (air.y - vy - ny * sail) * along; vz += nz * kick + (air.z - vz - nz * sail) * along;
          const v = sqrt(vx * vx + vy * vy + vz * vz), most = (0.4 * gap) / h, b = v > most ? most / v : 1; X[k] += vx * b * h; X[k + 1] += vy * b * h; X[k + 2] += vz * b * h;
        }
        for (let t = 0, all = s & 1 ? m : weave; t < all; t++) { // threads; every second time only those along the weave
          const i = I[2 * t], j = I[2 * t + 1], dx = X[j] - X[i], dy = X[j + 1] - X[i + 1], dz = X[j + 2] - X[i + 2], d2 = dx * dx + dy * dy + dz * dz; let l = FAR[t], way = PULL[t]; if (d2 < l * l) { l = SHORT[t]; if (d2 > l * l) continue; way = PUSH[t]; } if (way === 0) continue;
          const e = (1 - l / sqrt(d2 + 1e-18)) * way, p = e * WI[t], q = e * WJ[t]; X[i] += dx * p; X[i + 1] += dy * p; X[i + 2] += dz * p; X[j] -= dx * q; X[j + 1] -= dy * q; X[j + 2] -= dz * q;
        }
        for (let c = 0; c < hits; c++) { // cloth on cloth: apart, and slowed where it rubs
          const i = hitI[c], j = hitJ[c], g = hitS[c], nx = nor[j] * g, ny = nor[j + 1] * g, nz = nor[j + 2] * g, d = (X[i] - X[j]) * nx + (X[i + 1] - X[j + 1]) * ny + (X[i + 2] - X[j + 2]) * nz, t = 0.4 * gap; if (d >= t) continue;
          const a = hitA[c], b = hitB[c], e = b > 0.5 ? (t - d) * 0.6 : min(t - d, 0.12 * gap + 0.25 * (t - d)), rx = ((X[i] - P[i]) - (X[j] - P[j])) * 0.2, ry = ((X[i + 1] - P[i + 1]) - (X[j + 1] - P[j + 1])) * 0.2, rz = ((X[i + 2] - P[i + 2]) - (X[j + 2] - P[j + 2])) * 0.2, r = rx * nx + ry * ny + rz * nz, mx = nx * (e + r) - rx, my = ny * (e + r) - ry, mz = nz * (e + r) - rz;
          X[i] += mx * a; X[i + 1] += my * a; X[i + 2] += mz * a; X[j] -= mx * b; X[j + 1] -= my * b; X[j + 2] -= mz * b;
        }
        keep(low, 1 / h);
      }
      normals(); sinkIn();
    },
  };
  /* what lies under other clothes is drawn inside its own limb, so that it never shows through them */
  function sinkIn() {
    for (let i = 0; i < n; i++) {
      const k = 3 * i, w = cover[i]; sink[k] = sink[k + 1] = sink[k + 2] = 0; if (w < 0.02) continue; const o = own[i] * LIMB; if (o < 0) continue; const ax = B[o], ay = B[o + 1], az = B[o + 2], bx = B[o + 3] - ax, by = B[o + 4] - ay, bz = B[o + 5] - az, px = X[k] - ax, py = X[k + 1] - ay, pz = X[k + 2] - az, u = min(1, max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9))), r = B[o + 6] + (B[o + 7] - B[o + 6]) * u, qx = px - bx * u, qy = py - by * u, qz = pz - bz * u, flat = B[o + 11], v = flat === 1 ? 0 : qx * B[o + 8] + qy * B[o + 9] + qz * B[o + 10], l = sqrt(qx * qx + qy * qy + qz * qz + v * v * (flat * flat - 1)) + 1e-9, s = min(0, (r * 0.72) / l - 1) * w; sink[k] = qx * s; sink[k + 1] = qy * s; sink[k + 2] = qz * s;
    }
  }
  /* A point out of the limbs it may touch, on the side of each where it belongs, and on its side of a folded knee or elbow. BB: the limbs of the moment. Answers in ex, ey, ez; false when nothing was in its way */
  let ex = 0, ey = 0, ez = 0; function clear(i, x, y, z, BB, tight) {
    let hit = false, off1 = 9, wx = 0, wy = 0, wz = 0;
    for (let c = 0; c < many[i]; c++) {
      const o = near[7 * i + c] * LIMB, ax = BB[o], ay = BB[o + 1], az = BB[o + 2], bx = BB[o + 3] - ax, by = BB[o + 4] - ay, bz = BB[o + 5] - az, px = x - ax, py = y - ay, pz = z - az, u = min(1, max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9))), flat = BB[o + 11]; let r = OVER * layer[i] + BB[o + 6] + (BB[o + 7] - BB[o + 6]) * u, qx = px - bx * u, qy = py - by * u, qz = pz - bz * u;
      const w = 7 * i + c; r *= room[w]; if (c === many[i] - 1 || (u > 0 && u < 1)) { const e = 3 * w, ax1 = away[e], ay1 = away[e + 1], az1 = away[e + 2]; if (ax1 !== 0 || ay1 !== 0 || az1 !== 0) { const g = 0.3 * r - (qx * ax1 + qy * ay1 + qz * az1); if (g > 0) { const gx = ax1 * g, gy = ay1 * g, gz = az1 * g; x += gx; y += gy; z += gz; qx += gx; qy += gy; qz += gz; } } }
      const v = flat === 1 ? 0 : qx * BB[o + 8] + qy * BB[o + 9] + qz * BB[o + 10], l2 = qx * qx + qy * qy + qz * qz + v * v * (flat * flat - 1); if (l2 < 1e-8) continue; if (l2 >= r * r) { if (tight) { const l = sqrt(l2), g = l - r; if (g < off1) { off1 = g; const s = g > tight ? (tight - g) / l : 0; wx = qx * s; wy = qy * s; wz = qz * s; } } continue; } off1 = 0; wx = wy = wz = 0; const s = r / sqrt(l2) - 1; x += qx * s; y += qy * s; z += qz * s; hit = true;
    }
    const h1 = half[i]; if (h1) { const o = 7 * (abs(h1) - 1), s = h1 > 0 ? 1 : -1, g = planes[o + 6] - s * ((x - planes[o]) * planes[o + 3] + (y - planes[o + 1]) * planes[o + 4] + (z - planes[o + 2]) * planes[o + 5]); if (g > 0) { x += s * g * planes[o + 3]; y += s * g * planes[o + 4]; z += s * g * planes[o + 5]; } }
    if (tight) { x += wx; y += wy; z += wz; }
    ex = x; ey = y; ez = z; return hit;
  }
  /* no point goes further from its place than it may, nor into a limb or the road; what it does on the way is its speed */
  function keep(low, per) {
    for (let i = 0; i < n; i++) {
      const k = 3 * i; if (!free1[i]) { V[k] = V[k + 1] = V[k + 2] = 0; continue; }
      let x = X[k], y = X[k + 1], z = X[k + 2]; const fx = x - TT[k], fy = y - TT[k + 1], fz = z - TT[k + 2], d2 = fx * fx + fy * fy + fz * fz, far = loose[i]; if (d2 > far * far) { const s = far / sqrt(d2); x = TT[k] + fx * s; y = TT[k + 1] + fy * s; z = TT[k + 2] + fz * s; }
      if (sway[i]) { const g = (x - TT[k]) * aside[k] + (y - TT[k + 1]) * aside[k + 1] + (z - TT[k + 2]) * aside[k + 2], a = abs(g) - sway[i]; if (a > 0) { const b = g > 0 ? -a : a; x += aside[k] * b; y += aside[k + 1] * b; z += aside[k + 2] * b; } }
      let rub = 1; if (clear(i, x, y, z, BB, cover[i] > 0.1 && layer[i] === 0 ? 0.014 : snug[i])) rub = 0.6; x = ex; y = ey; z = ez;
      if (y < low) { y = low; rub = 0.6; } X[k] = x; X[k + 1] = y; X[k + 2] = z;
      const gx = (T[k] - T0[k]) * share, gy = (T[k + 1] - T0[k + 1]) * share, gz = (T[k + 2] - T0[k + 2]) * share, sx = x - P[k], sy = y - P[k + 1], sz = z - P[k + 2]; V[k] = (gx + (sx - gx) * rub) * per; V[k + 1] = (gy + (sy - gy) * rub) * per; V[k + 2] = (gz + (sz - gz) * rub) * per; // rubbing along a limb drags it along with the limb
    }
  }
  self.reset(); return self;
}
