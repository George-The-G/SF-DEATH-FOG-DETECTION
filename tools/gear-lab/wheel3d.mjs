/* A slice of a wheel on the road, solved in 3D: the urethane between its rigid core and the road as one body, so that what happens at a lip is felt by the running surface beside it.
   The strip model in wheel.mjs gives every strip across the running surface its own springs; that is why lip shape did nothing there. Here the rubber solver of the bushings (solid.mjs) presses the slice on a flat road and pushes its core sideways until the running surface slides.
   Lengths in mm, stresses in units of the urethane's Young's modulus, so one solution serves every durometer. x along the road (the half x >= 0 is solved, the other is its mirror image), y across the running surface and positive toward the board as in wheel.mjs, z up from the road.
   The section: running surface flat over `patch`, rounded with `lipR` on both sides up to 60 degrees or to the wheel's `width`, whichever comes first; from there a straight side wall to the edge of the core. [GUESS: real side walls are hollowed or bulged, each maker his own]
   No rolling: the running surface is pressed and pushed, not fed through. What a rolling, sliding running surface does with this pressure and stiffness stays with wheel.mjs. */
import { solid, floor } from './solid.mjs';
const { PI, sin, cos, asin, sqrt, abs, max, min, ceil, hypot, log } = Math;

/* Blocks: 0.8 mm across at the lips growing to 4 mm at mid width, 1 mm along the road, five layers. Against 0.5, 3 and 0.8 mm the load across the running surface differs by under 2 % and its middle by 0.02 mm; against seven layers the wheel is 3 % too stiff and the load's middle within 0.15 mm (usual wheel with square lips, pressed 0.9 mm, pushed up to 0.8 of its load). */
export const MESH = { lip: 0.8, most: 4, along: 1.0 };
const TURN = PI / 3;  // the lip's rounding is followed this far round; the side wall starts there

/** Sizes growing from `first` by `ratio` up to `most`, fitted to fill `length`. */
function graded(length, first, ratio, most) { if (!(length > 1e-9)) return []; const out = []; let h = first, sum = 0; while (sum < length - 1e-9) { out.push(h); sum += h; h = min(most, h * ratio); } if (out.length > 1 && sum - length > 0.5 * out.at(-1)) { sum -= out.pop(); } return out.map((v) => v * length / sum); }

/** The running surface's outline across the wheel, from the outboard edge to the inboard one: [{ y, drop }] (drop: how far the surface stands back from the full radius). */
export function outline(w, { lip = MESH.lip, most = MESH.most, ratio = 1.35 } = {}) {
  const P = w.patch * 500, r = w.lipR * 1e3, d = max(0, min(w.width * 500 - P, r * sin(TURN))), phi = r > 0 ? asin(min(1, d / r)) : 0;
  const half = [{ y: 0, drop: 0 }]; let s = 0; for (const h of graded(P, lip, ratio, most).reverse()) { s += h; half.push({ y: s, drop: 0 }); }
  s = 0; for (const h of graded(r * phi, lip, ratio, most)) { s += h; const a = min(phi, s / r); half.push({ y: P + r * sin(a), drop: r * (1 - cos(a)) }); }
  return [...half.slice(1).reverse().map((q) => ({ y: -q.y, drop: q.drop })), ...half];
}

/** The slice as blocks for solid.mjs. w: a wheel from wheelOf (m). along: block length along the road near the contact (mm), kept up to `fineTo`; reach: how far round the slice goes (rad); nr: layers between core and running surface, each `skin` times as thick as the one outside it. */
export function slice(w, { lip = MESH.lip, most = MESH.most, along = MESH.along, fineTo = 8, reach = 1, nr = 5, skin = 1.9 } = {}) {
  const R = w.R * 1e3, rc = w.coreDia * 500, cw = w.coreW * 1e3, rim = outline(w, { lip, most }), ny = rim.length - 1, ye = rim.at(-1).y;
  if (!(cw < 2 * ye) || !(rc < R - rim[0].drop - 2)) throw new Error('the core does not fit inside this wheel');
  const yc = w.set * (2 * ye - cw) / 2; // NOTE: by the solved outline's width, which ends where the lip's rounding has turned 60 degrees; strips() in wheel.mjs counts `set` by the wheel's whole width. The two differ where a lip is not round to its edge (usual wheel: core at 7.7 mm here, 8.5 there)
  const xs = [0]; for (const h of graded(fineTo, along, 1, along)) xs.push(xs.at(-1) + h); for (const h of graded(reach * R - fineTo, along * 1.5, 1.5, 8)) xs.push(xs.at(-1) + h); const nk = xs.length - 1;
  const g = [0]; for (let i = 0; i < nr; i++) g.push(g.at(-1) + skin ** (nr - 1 - i)); for (let i = 0; i <= nr; i++) g[i] /= g[nr]; // from the core outward, thinner toward the running surface
  const row = nr + 1, per = row * (nk + 1), n = per * (ny + 1), X = new Float64Array(3 * n), id = (i, k, j) => j * per + k * row + i, flat = new Uint8Array(n), bond = new Uint8Array(n);
  for (let j = 0; j <= ny; j++) {
    const t = rim[j], u = 0.5 * (t.y + ye) / (2 * ye) + 0.5 * j / ny, cy = yc - cw / 2 + cw * u; // where its line starts on the core
    for (let k = 0; k <= nk; k++) { const a = xs[k] / R; for (let i = 0; i <= nr; i++) { const y = cy + g[i] * (t.y - cy), rho = rc + g[i] * (R - t.drop - rc), q = id(i, k, j); X[3 * q] = rho * sin(a); X[3 * q + 1] = y; X[3 * q + 2] = R - rho * cos(a); if (k === 0) { flat[q] = 1; X[3 * q] = 0; } if (i === 0) bond[q] = 1; } }
  }
  const E = [], mat = [], faces = []; let lastTouch = 0; while (lastTouch < nk && xs[lastTouch] < 0.42 * R) lastTouch++;
  for (let j = 0; j < ny; j++) for (let k = 0; k < nk; k++) { for (let i = 0; i < nr; i++) { E.push([0, 1].flatMap((o) => [id(i + o, k, j), id(i + o, k, j + 1), id(i + o, k + 1, j + 1), id(i + o, k + 1, j)])); mat.push(1); } if (k < lastTouch) faces.push({ n: [id(nr, k, j), id(nr, k, j + 1), id(nr, k + 1, j + 1), id(nr, k + 1, j)], bore: false }); }
  return { X, n, E, mat, faces, flat, bond, band: 3 * (per + row + 1) + 2, H: R, rim, xs, ny, nk, nr, yc, half: ye, id };
}

const ROAD = floor(1e7);
/** The slice on the road. mu: Coulomb friction of the road in this solve. Returns { to(sink, shove, tilt), spots(), mesh }:
    to: lower the core by `sink` mm from first touch, move it `shove` mm toward the board and lean it by `tilt` rad, and settle; gives { Fz, Fy, M } of the road on the wheel in E mm2 and E mm3 (Fy positive: the road pushes the running surface toward the board), or null where it can't get there.
    spots: every touching point of both halves' worth: { x, y (where the point was on the unloaded wheel), area, p, sy, sx, slid } with p and shear in E, x >= 0 (the other half is the mirror image, its area is not counted here). */
export function onRoad(w, { mu = 1, mesh = slice(w), press = 150, grip = 40, soft = 0.004, biggest = 0.25, tol = 2e-4 } = {}) {
  const body = solid(mesh, { parts: [{ surface: ROAD, seat: false }], mu, press, grip, soft, hold: 0, mooney: 0 });
  function to(sink, shove = 0, tilt = 0) { const s = body.go({ squeeze: sink, shift: shove, tilt }, { biggest, tol }); if (!s) return null; const road = s.parts[0]; return { Fz: -road.Fz, Fy: -road.Fy, M: s.M, core: { Fy: s.Fy, Fz: s.Fz }, slid: road.slid, iterations: s.iterations }; }
  const spots = () => body.touch().map((q) => ({ x: q.from[0], y: q.from[1], moved: [q.x - q.from[0], q.y - q.from[1]], area: q.area, p: q.p, sx: q.s[0], sy: q.s[1], slid: q.slid }));
  return { to, spots, mesh, body };
}

/** What the touching points add up to across the running surface, one row per block of the mesh: { y, dy (mm), line (load per mm of width, E mm), a (half the contact's length, mm, of the ellipse with the same spread), peak (E), side (sideways friction on the running surface per mm of width, E mm), slid (share of its touching points that slide) }. */
export function across(mesh, spots) {
  const t = mesh.rim, rows = t.slice(1).map((q, j) => ({ y: (q.y + t[j].y) / 2, dy: q.y - t[j].y, f: 0, m2: 0, peak: 0, s: 0, n: 0, sl: 0 })); let j = 0;
  for (const q of [...spots].sort((a, b) => a.y - b.y)) { while (j < rows.length - 1 && q.y > t[j + 1].y) j++; const r = rows[j], f = q.p * q.area; r.f += f; r.m2 += f * q.x * q.x; r.peak = max(r.peak, q.p); r.s += q.sy * q.area; r.n++; if (q.slid) r.sl++; }
  return rows.map((r) => ({ y: r.y, dy: r.dy, line: 2 * r.f / r.dy, a: r.f > 0 ? 2 * sqrt(r.m2 / r.f) : 0, peak: r.peak, side: 2 * r.s / r.dy, slid: r.n ? r.sl / r.n : 0 }));
}

/* What is solved for a table: how deep the core is pressed, how far it is then pushed (at the middle sink; less where it is pressed less), and the road's friction in the solve. */
export const GRID = { sink: [0.4, 0.9, 1.6], shove: [0.15, 0.45, 0.9, 1.5, 2.2, 3.0], mu: 1.5, most: 1.2 };

/** What decides a solve, in mm and rounded, so that wheels of one shape share a table. Durometer and rebound are not in it. */
export const shapeOf = (w) => ({ R: +(w.R * 1e3).toFixed(2), patch: +(w.patch * 1e3).toFixed(2), lipR: +(w.lipR * 1e3).toFixed(2), width: +(w.width * 1e3).toFixed(2), coreDia: +(w.coreDia * 1e3).toFixed(2), coreW: +(w.coreW * 1e3).toFixed(2), set: +w.set.toFixed(3) });
const wheelFrom = (s) => ({ R: s.R / 1e3, patch: s.patch / 1e3, lipR: s.lipR / 1e3, width: s.width / 1e3, coreDia: s.coreDia / 1e3, coreW: s.coreW / 1e3, set: s.set });
const short = (v) => +v.toPrecision(4);

/** One path of a table: press the shape to `sink`, then push the core step by step, away from the board for dir 1 (the road then pushes the running surface toward the board, as on the outside wheels of a turn) or toward it for dir -1.
    Returns the states it went through, the pressed one first: [{ shove, Fz, Fy, line[], a[], slid }], one number per block across the running surface. It stops once the side force is `grid.most` times the load, or after the last step. */
export function path(shape, sink, dir, { mesh: opt = MESH, grid = GRID } = {}) {
  const w = wheelFrom(shape), mesh = slice(w, opt), road = onRoad(w, { mesh, mu: grid.mu }), out = [], scale = sqrt(sink / 0.7);
  const keep = (shove, s) => { const rows = across(mesh, road.spots()); out.push({ shove: short(shove), Fz: short(s.Fz), Fy: short(s.Fy), slid: short(s.slid), line: rows.map((r) => short(r.line)), a: rows.map((r) => short(r.a)) }); };
  let s = road.to(sink); if (!s) return out; keep(0, s);
  for (const step of grid.shove) { const shove = -dir * step * scale; s = road.to(sink, shove); if (!s) break; keep(shove, s); if (abs(s.Fy) > grid.most * s.Fz) break; }
  return out;
}
/** The rows' places across the running surface for a shape: { y[], dy[] } in mm. */
export function rowsOf(shape, opt = MESH) { const t = outline(wheelFrom(shape), opt); return { y: t.slice(1).map((q, j) => short((q.y + t[j].y) / 2)), dy: t.slice(1).map((q, j) => short(q.y - t[j].y)) }; }

/** Put the paths of one shape together: for every sink the states in the order of their side force. paths[i] = { out: path(.., 1), back: path(.., -1) }; a shape with its core in the middle needs only `out`, the other way is its mirror image. */
export function gather(shape, paths, opt = MESH, grid = GRID) {
  const mirror = (q) => ({ ...q, shove: -q.shove, Fy: -q.Fy, line: [...q.line].reverse(), a: [...q.a].reverse() });
  return { shape, mesh: opt, mu: grid.mu, ...rowsOf(shape, opt), sinks: grid.sink.map((sink, i) => { const out = paths[i].out, back = paths[i].back ?? out.map(mirror); return { sink, states: [...back.slice(1), ...out].sort((p, q) => p.Fy / p.Fz - q.Fy / q.Fz) }; }).filter((s) => s.states.length) };
}

/** The footprint a table gives under load F (in units of E: N / MPa = mm2) with the road pushing sideways with q times the load (positive: toward the board). Returns { y[], dy[], line[] (E mm per mm of width), a[] (mm), sink (mm), rate (E mm: how the load grows with the sink there) }.
    Between solved states it is read off in a straight line, the sink along the power law the two solved sinks beside it give; past the largest side force it stays as it was there; under loads outside the solved ones the nearest is scaled as a line contact scales (length with the root of the load). */
export function footprint(table, F, q) {
  const at = table.sinks.map(({ sink, states }) => {
    if (states.length < 2) return { sink, Fz: states[0].Fz, line: states[0].line, a: states[0].a }; // a sink whose push failed: only pressed straight down
    let k = 1; while (k < states.length - 1 && states[k].Fy / states[k].Fz < q) k++; const A = states[k - 1], B = states[k], qa = A.Fy / A.Fz, qb = B.Fy / B.Fz, f = max(0, min(1, (q - qa) / (qb - qa || 1))), mix = (u, v) => u + f * (v - u);
    return { sink, Fz: mix(A.Fz, B.Fz), line: A.line.map((v, j) => mix(v, B.line[j])), a: A.a.map((v, j) => mix(v, B.a[j])) };
  });
  /* the load grows as a power of the sink (about 1.3: more than a flat punch's 1, less than a ball's 1.5), taken from the two solved sinks beside the load; with one sink only, 4/3 */
  const power = (A, B) => (A === B ? 4 / 3 : log(B.Fz / A.Fz) / log(B.sink / A.sink)), scaled = (S, n) => { const c = F / S.Fz, sink = S.sink * c ** (1 / n); return { y: table.y, dy: table.dy, line: S.line.map((v) => v * c), a: S.a.map((v) => v * sqrt(c)), sink, rate: n * F / sink }; };
  let k = 1; while (k < at.length - 1 && at[k].Fz < F) k++; const A = at[k - 1], B = at[min(k, at.length - 1)], n = power(A, B);
  if (F <= A.Fz || at.length < 2) return scaled(A, n);
  if (F >= B.Fz) return scaled(B, n);
  const f = (F - A.Fz) / (B.Fz - A.Fz), mix = (u, v) => u + f * (v - u), sink = A.sink * (F / A.Fz) ** (1 / n); return { y: table.y, dy: table.dy, line: A.line.map((v, j) => mix(v, B.line[j])), a: A.a.map((v, j) => sqrt(mix(v * v, B.a[j] * B.a[j]))), sink, rate: n * F / sink }; // the length's square goes with the load
}
