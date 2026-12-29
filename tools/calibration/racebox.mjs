/* Reads raw RaceBox CSV files from any rider and turns them into runs the calibration tools can use.
   A file may hold several rides and the lift back up: each descent becomes one run, matched to its road by position.
   Recordings are private: read them from, and write results to, the git-ignored `data/calibration/`, nowhere else.
   Usage: node tools/calibration/racebox.mjs <out folder> <rider> <file.csv ...>
   Writes <rider>_<road>.json for each road, in the format of import_r4w.py. A road the game lacks gets a makeshift one,
   averaged from the descents themselves: height from GPS, no camber. */
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const TRACKS = resolve(ROOT, 'site', 'v3', 'game', 'tracks');
const G = 9.81, DT = 0.04, DEG = 180 / Math.PI;

// @sec: reading a file
/** One file as columns. Finds columns by name, since exports differ in order, units and header lines. */
export function parseCsv(text) {
  const lines = text.split(/\r?\n/), at = lines.findIndex((l) => /^Record,/.test(l));
  if (at < 0) throw new Error('not a RaceBox CSV: no "Record" line');
  const names = lines[at].split(','), col = (re) => names.findIndex((n) => re.test(n));
  const c = { t: col(/^Time/), lat: col(/^Latitude/), lon: col(/^Longitude/), alt: col(/^Altitude/), v: col(/^Speed/), wx: col(/^GyroX/), wy: col(/^GyroY/), wz: col(/^GyroZ/) };
  for (const [k, word] of Object.entries({ t: 'time', lat: 'latitude', lon: 'longitude', alt: 'altitude', v: 'speed' })) if (c[k] < 0) throw new Error(`the file has no ${word} column`);
  const unit = /m\/s/.test(names[c.v]) ? 1 : /mph/i.test(names[c.v]) ? 0.44704 : /km\/h|kph/i.test(names[c.v]) ? 1 / 3.6 : NaN;
  if (!unit) throw new Error(`unknown speed unit: ${names[c.v]}`);
  const altUnit = /\((ft|feet)\)/i.test(names[c.alt]) ? 0.3048 : 1, out = { t: [], lat: [], lon: [], alt: [], v: [], w: [[], [], []] };
  let last = -Infinity;
  for (const line of lines.slice(at + 1)) {
    const f = line.split(','); if (f.length < names.length) continue;
    const t = Date.parse(f[c.t]) / 1000; if (!(t > last)) continue; // repeated or broken lines
    last = t; out.t.push(t); out.lat.push(+f[c.lat]); out.lon.push(+f[c.lon]); out.alt.push(f[c.alt] * altUnit); out.v.push(f[c.v] * unit);
    [c.wx, c.wy, c.wz].forEach((k, i) => out.w[i].push(k < 0 ? 0 : +f[k])); // without a gyro the angle to the path stays unknown
  }
  const head = Object.fromEntries(lines.slice(0, at).map((l) => l.split(',')).filter((f) => f.length === 2));
  return { ...out, track: head.Track || '' };
}

/** Degrees to UTM metres (east, north), GRS80, to a few mm. */
export function utm(lat, lon, zone) {
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), ep = e2 / (1 - e2), p = lat / DEG, l = (lon - (zone * 6 - 183)) / DEG;
  const s = Math.sin(p), c = Math.cos(p), N = a / Math.sqrt(1 - e2 * s * s), T = (s / c) ** 2, C = ep * c * c, A = c * l;
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - (35 * e2 ** 3 / 3072) * Math.sin(6 * p));
  return [500000 + 0.9996 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep) * A ** 5 / 120),
    0.9996 * (M + N * (s / c) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep) * A ** 6 / 720))];
}
export const zoneOf = (lon) => Math.floor((lon + 180) / 6) + 1;

// @sec: small signal tools
/** Centred moving average over 2w+1 samples, shorter at the ends. */
export function mean(q, w) {
  const sum = new Float64Array(q.length + 1); q.forEach((x, i) => { sum[i + 1] = sum[i] + x; });
  return Array.from(q, (_, i) => { const a = Math.max(0, i - w), b = Math.min(q.length, i + w + 1); return (sum[b] - sum[a]) / (b - a); });
}
const slope = (q) => q.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(q.length - 1, i + 1); return (q[b] - q[a]) / (Math.max(1, b - a) * DT); });
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? NaN;
/** Angles without jumps of a full turn. */
export function unwrap(q) { const out = [q[0]]; for (let i = 1; i < q.length; i++) { const d = q[i] - q[i - 1]; out.push(out[i - 1] + d - 2 * Math.PI * Math.round(d / (2 * Math.PI))); } return out; }
/** The columns at even steps of 0.04 s, so that a missing sample doesn't shift anything. */
function even(d, i0, i1) {
  const n = Math.floor((d.t[i1] - d.t[i0]) / DT) + 1, src = [d.x, d.y, d.alt, d.v, ...d.w], out = src.map(() => new Array(n)), holes = []; let j = i0, gap = 0;
  for (let i = i0; i < i1; i++) if (d.t[i + 1] - d.t[i] > 0.25) holes.push([+(d.t[i] - d.t[i0]).toFixed(2), +(d.t[i + 1] - d.t[i0]).toFixed(2)]);
  for (let k = 0; k < n; k++) {
    const t = d.t[i0] + k * DT; while (j < i1 - 1 && d.t[j + 1] < t) j++;
    const f = Math.min(1, Math.max(0, (t - d.t[j]) / (d.t[j + 1] - d.t[j]))); gap = Math.max(gap, d.t[j + 1] - d.t[j]);
    src.forEach((q, c) => { out[c][k] = q[j] + (q[j + 1] - q[j]) * f; });
  }
  const [x, y, alt, v, ...w] = out; return { x, y, alt, v, w, gap, holes };
}

/** Every descent: rolling for 20 s or more, ending at least 15 m lower than it began. Lifts back up and walks are left out. */
export function descents(d) {
  const out = []; let from = -1, last = -1;
  const close = () => {
    if (from >= 0 && d.t[last] - d.t[from] > 20) {
      const near = (i) => median(d.alt.slice(Math.max(0, i - 12), i + 13));
      if (near(from) - near(last) > 15) out.push([from, last]);
    }
    from = -1;
  };
  d.v.forEach((v, i) => { if (v > 1.5) { if (from < 0) from = i; last = i; } else if (from >= 0 && d.t[i] - d.t[last] > 5) close(); });
  close(); return out;
}

// @sec: which way the board points
/** Least squares of y on the three columns of w. */
function fit3(w, y, use) {
  const M = [0, 1, 2].map(() => [0, 0, 0, 0]);
  for (let k = 0; k < y.length; k++) if (use[k]) for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) M[i][j] += w[i][k] * w[j][k]; M[i][3] += w[i][k] * y[k]; }
  for (let i = 0; i < 3; i++) M[i][i] += 1e-6;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let c = i; c < 4; c++) M[j][c] -= f * M[i][c]; }
  return M.map((r, i) => r[3] / r[i]);
}

/** The board's angle to its path (rad, + nose left), from the gyro against the GPS course. How the box is mounted and how late the GPS is
    come from riding with grip, where the board points along its path; there the angle is held near zero. In a slide the gyro is counted on from
    before and back from after, and the two are blended. `miss` is how far they disagree: the honest error of the angle.
    Null where the gyro can't be made to agree with the path. */
export function slip(e, { sure = 5 } = {}) {
  if (e.w.every((q) => q.every((x) => x === 0))) return { angle: null, miss: null, fit: null };
  const n = e.v.length, dir = mean(unwrap(e.x.map((_, i) => { const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3); return Math.atan2(e.y[b] - e.y[a], e.x[b] - e.x[a]); })), 2);
  const turn = mean(slope(dir), 4), slowing = mean(slope(mean(e.v, 3)), 3).map((a) => (a < -1 ? 1 : 0)), near = mean(slowing, 25);
  const grip = e.v.map((v, i) => v > 5 && near[i] === 0); let best = null;
  for (let lag = -8; lag <= 8; lag++) {
    const w = e.w.map((q) => mean(q.map((_, i) => q[Math.min(n - 1, Math.max(0, i - lag))] / DEG), 4)), u = fit3(w, turn, grip);
    let s = 0, c = 0; for (let i = 0; i < n; i++) if (grip[i]) { s += (turn[i] - u[0] * w[0][i] - u[1] * w[1][i] - u[2] * w[2][i]) ** 2; c++; }
    const off = DEG * Math.sqrt(s / Math.max(1, c)); if (c > 200 && (!best || off < best.off)) best = { off, lag, u };
  }
  if (!best || best.off > sure) return { angle: null, miss: null, fit: best };
  const yaw = [0]; for (let i = 1; i < n; i++) { let r = 0; for (let k = 0; k < 3; k++) r += best.u[k] * e.w[k][Math.min(n - 1, Math.max(0, i - best.lag))] / DEG; yaw.push(yaw[i - 1] + r * DT); }
  const raw = yaw.map((q, i) => q - dir[i]), angle = new Array(n).fill(0), miss = new Array(n).fill(0);
  // what the gyro has drifted by, read off where he grips, and carried through the slides from both sides
  let i = 0; const flat = raw.map((q, k) => (grip[k] ? median(raw.slice(Math.max(0, k - 12), k + 13).filter((_, m) => grip[Math.max(0, k - 12) + m])) : null));
  while (i < n) {
    if (grip[i]) { angle[i] = raw[i] - flat[i]; i++; continue; }
    let j = i; while (j < n && !grip[j]) j++;
    const a = i > 0 ? flat[i - 1] : j < n ? flat[j] : 0, b = j < n ? flat[j] : a, turns = 2 * Math.PI * Math.round((b - a) / (2 * Math.PI)), gone = b - a - turns;
    for (let k = i; k < j; k++) { angle[k] = raw[k] - a - (gone + turns * 0) * ((k - i + 1) / (j - i + 1)); miss[k] = gone; }
    i = j;
  }
  return { angle, miss, fit: best };
}

// @sec: roads
/** A line [[x, y, z], ...] with its running length and the nearest point on it. */
export function line(poly) {
  const arc = [0]; for (let i = 1; i < poly.length; i++) arc.push(arc[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][2] - poly[i - 1][2]));
  // segments by 20 m squares, each filed wherever it comes within 20 m; further off, all are tried
  const cells = new Map(), key = (x, z) => `${Math.floor(x / 20)},${Math.floor(z / 20)}`, every = poly.slice(1).map((_, i) => i);
  for (const i of every) {
    const [ax, , az] = poly[i], [bx, , bz] = poly[i + 1];
    for (let x = Math.floor((Math.min(ax, bx) - 20) / 20); x <= Math.floor((Math.max(ax, bx) + 20) / 20); x++) for (let z = Math.floor((Math.min(az, bz) - 20) / 20); z <= Math.floor((Math.max(az, bz) + 20) / 20); z++) {
      const k = `${x},${z}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i);
    }
  }
  const search = (x, z, list) => {
    let best = null;
    for (const i of list) {
      const [ax, , az] = poly[i], dx = poly[i + 1][0] - ax, dz = poly[i + 1][2] - az, L = Math.hypot(dx, dz) || 1e-9, f = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (L * L)));
      const ex = x - ax - f * dx, ez = z - az - f * dz, d = Math.hypot(ex, ez);
      if (!best || d < best.d) best = { d, i, f, s: arc[i] + f * L, lat: (-ex * dz + ez * dx) / L, y: poly[i][1] + f * (poly[i + 1][1] - poly[i][1]), slope: (poly[i + 1][1] - poly[i][1]) / L, tx: dx / L, tz: dz / L };
    }
    return best;
  };
  const near = (x, z) => { const hit = search(x, z, cells.get(key(x, z)) || []); return hit && hit.d < 20 ? hit : search(x, z, every); };
  return { poly, arc, length: arc[arc.length - 1], near };
}

/** The game's levels outside San Francisco, as { id, zone, x0, y0, line }. */
export function gameRoads() {
  return readdirSync(TRACKS, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(resolve(TRACKS, e.name, 'routes.json'))).flatMap((e) => {
    const meta = JSON.parse(readFileSync(resolve(TRACKS, e.name, 'meta.json'), 'utf8')), route = JSON.parse(readFileSync(resolve(TRACKS, e.name, 'routes.json'), 'utf8')).routes[0];
    return meta.crs ? [{ id: e.name, zone: +meta.crs.slice(-2), x0: meta.x0, y0: meta.y0, line: line(route.poly) }] : [];
  });
}

/** Share of a descent that runs along `road` (within 12 m), from a point every second or so. */
export function share(e, road) {
  let on = 0, all = 0; for (let i = 0; i < e.v.length; i += 25) if (e.v[i] > 3) { all++; if (road.line.near(e.x[i] - road.x0, -(e.y[i] - road.y0)).d < 12) on++; }
  return all ? on / all : 0;
}

/** A makeshift road from the descents on it: their middle path every 4 m, and their height, each ride shifted to the same level. */
export function makeshift(list) {
  const lead = [...list].sort((a, b) => b.x.length - a.x.length)[0], x0 = Math.floor(lead.x[0] / 100) * 100, y0 = Math.floor(lead.y[0] / 100) * 100, pick = []; let far = 0;
  for (let i = 0; i < lead.x.length; i++) { const p = pick[pick.length - 1]; if (!p || Math.hypot(lead.x[i] - p[0] - x0, lead.y[i] - y0 + p[2]) >= 4) pick.push([lead.x[i] - x0, lead.alt[i], -(lead.y[i] - y0)]); far = i; }
  const guide = line(pick), n = pick.length, at = (s) => Math.min(n - 1, Math.max(0, Math.round(s / guide.length * (n - 1))));
  const passes = list.map((e) => {
    const lat = new Array(n).fill(null), alt = new Array(n).fill(null);
    for (let i = 0; i < e.x.length; i += 3) { const q = guide.near(e.x[i] - x0, -(e.y[i] - y0)); if (q.d < 12) { const k = at(q.s); lat[k] = q.lat; alt[k] = e.alt[i]; } }
    return { lat, alt };
  });
  const level = passes.map((p) => median(p.alt.map((a, k) => (a === null ? null : a - pick[k][1])).filter((a) => a !== null)));
  const mid = (k, f) => { const v = passes.map(f).filter((a) => a !== null && Number.isFinite(a)); return v.length ? median(v) : null; };
  const lat = mean(pick.map((_, k) => mid(k, (p) => p.lat[k]) ?? 0), 2), alt = mean(pick.map((q, k) => mid(k, (p) => (p.alt[k] === null ? null : p.alt[k] - level[passes.indexOf(p)])) ?? q[1]), 3);
  const poly = pick.map((q, k) => { const a = pick[Math.max(0, k - 2)], b = pick[Math.min(n - 1, k + 2)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [q[0] - lat[k] * (b[2] - a[2]) / L, alt[k], q[2] + lat[k] * (b[0] - a[0]) / L]; });
  return { x0, y0, line: line(poly) };
}

// @sec: a descent as a run
/** The run in import_r4w.py's format. Side values are + to the left there. `tiltDeg` can't be read from this file and stays 0. */
export function toRun(e, road, id) {
  const a = slip(e), dv = mean(slope(mean(e.v, 2)), 2), n = e.v.length;
  const dir = mean(unwrap(e.x.map((_, i) => { const p = Math.max(0, i - 3), q = Math.min(n - 1, i + 3); return Math.atan2(e.y[q] - e.y[p], e.x[q] - e.x[p]); })), 2), turn = mean(slope(dir), 3);
  const samples = e.v.map((v, i) => {
    const x = e.x[i] - road.x0, z = -(e.y[i] - road.y0), q = road.line.near(x, z);
    return { t: +(i * DT).toFixed(2), x: +x.toFixed(3), z: +z.toFixed(3), alt: +e.alt[i].toFixed(2), s: +q.s.toFixed(2), lat: +q.lat.toFixed(3), h: +(-dir[i]).toFixed(4), speed: +v.toFixed(3), lonG: +(dv[i] / G).toFixed(4), latG: +(v * turn[i] / G).toFixed(4),
      slipDeg: a.angle ? +(a.angle[i] * DEG).toFixed(2) : 0, slipMiss: a.miss ? +(a.miss[i] * DEG).toFixed(1) : null, tiltDeg: 0, off: +q.d.toFixed(2) };
  });
  const L = road.line.length, on = samples.map((p) => p.speed > 2.5 && p.off < 12 && p.s > 0.5 && p.s < L - 0.5), i0 = on.indexOf(true), i1 = on.lastIndexOf(true);
  return { id, startTime: new Date(e.t0 * 1000).toISOString(), gyro: a.fit && { offDegS: +a.fit.off.toFixed(2), lagS: a.fit.lag * DT, up: a.fit.u.map((q) => +q.toFixed(2)), used: !!a.angle }, tilt: false, longestGapS: +e.gap.toFixed(2), holes: e.holes, activeWindow: [i0, i1],
    alignment: { medianLatErrM: +median(samples.slice(i0, i1 + 1).map((p) => p.off)).toFixed(2), activeDurS: +((i1 - i0) * DT).toFixed(1), maxSpeedMs: Math.max(...samples.slice(i0, i1 + 1).map((p) => p.speed)) }, samples };
}

/** Every descent in the files, sorted by road: Map of road id -> { road, runs, makeshift }. */
export function importFiles(files, roads = gameRoads()) {
  const all = files.flatMap(({ name, text }) => {
    const d = parseCsv(text), zone = zoneOf(d.lon[0]), xy = d.lat.map((q, i) => utm(q, d.lon[i], zone)); d.x = xy.map((q) => q[0]); d.y = xy.map((q) => q[1]);
    return descents(d).map(([i0, i1], k) => ({ ...even(d, i0, i1), zone, t0: d.t[i0], track: d.track, file: name, part: k + 1 }));
  }).sort((p, q) => p.t0 - q.t0), out = new Map(), lost = [];
  for (const e of all) {
    const hit = roads.filter((r) => r.zone === e.zone).map((r) => ({ r, k: share(e, r) })).sort((p, q) => q.k - p.k)[0];
    if (hit && hit.k > 0.6) { const o = out.get(hit.r.id) || { road: hit.r, makeshift: false, list: [] }; o.list.push(e); out.set(hit.r.id, o); } else lost.push(e);
  }
  while (lost.length) { // the rest: group those that ride the same line
    const first = lost.shift(), own = { zone: first.zone, ...makeshift([first]) }, same = [first];
    for (let i = lost.length - 1; i >= 0; i--) if (lost[i].zone === first.zone && share(lost[i], own) > 0.6) same.push(...lost.splice(i, 1));
    const word = `new-${(first.track || 'road').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`; let id = word; for (let k = 2; out.has(id); k++) id = `${word}-${k}`; // two roads may carry the same name
    out.set(id, { road: { id, zone: first.zone, ...makeshift(same) }, makeshift: true, list: same.sort((p, q) => p.t0 - q.t0) });
  }
  for (const o of out.values()) o.runs = o.list.map((e) => ({ ...toRun(e, o.road, new Date(e.t0 * 1000).toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')), file: e.file }));
  return out;
}

// @sec: command line
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, rider, ...files] = process.argv.slice(2);
  if (!files.length) { console.error('Usage: node tools/calibration/racebox.mjs <out folder> <rider> <file.csv ...>'); process.exit(2); }
  mkdirSync(dir, { recursive: true });
  for (const [id, o] of importFiles(files.map((f) => ({ name: f.split(/[\\/]/).pop(), text: readFileSync(f, 'utf8') })))) {
    writeFileSync(resolve(dir, `${rider}_${id}.json`), JSON.stringify({ track: id, rider, crs: `EPSG:269${o.road.zone}`, origin: [o.road.x0, o.road.y0], routeLengthM: o.road.line.length, poly: o.makeshift ? o.road.line.poly : undefined, runs: o.runs }));
    console.log(`${id}${o.makeshift ? ' (not in the game)' : ''}: ${o.road.line.length.toFixed(0)} m`);
    for (const r of o.runs) console.log(' ', r.id, JSON.stringify({ ...r.alignment, gyro: r.gyro, gap: r.longestGapS }));
  }
}
