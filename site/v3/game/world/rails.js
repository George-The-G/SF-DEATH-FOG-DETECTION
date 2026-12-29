/* Muni's tracks: where streetcar rails and cable car slots lie in the streets. Drawing only, no wheel feels them. No DOM, no three.js.
   The file knows places, not streets or heights: a rail lies on whatever surface the world has there, so new streets or heights need no new file.
   world.rails exists only where createRails() was called; game/render/rails.js draws it. File: tools/game/rails.py. */
export const GAUGE = [1.435, 1.067];      // m between the rails: streetcars, cable cars
const NEAR = 60;                          // m: a track farther from any street than this is left out

/** Tracks: Int32, "SFRL", how many, then of each: points, kind (0 streetcar, 1 cable car), x and z of the first point (cm), then steps (cm). -> [{ kind, p: [[x, z]] }], the middle of every track in scene metres. */
export function parseRails(buffer) {
  const v = new DataView(buffer), at = (i) => v.getInt32(i * 4, true); if (buffer.byteLength < 8 || at(0) !== 0x4c524653) throw new Error('bad rails file');
  const out = []; let i = 2; for (let k = at(1); k > 0; k--) {
    if ((i + 2) * 4 > buffer.byteLength) throw new Error('rails file cut short'); const n = at(i), kind = at(i + 1); if (n < 2 || (i + 2 + n * 2) * 4 > buffer.byteLength) throw new Error('rails file cut short'); if (!GAUGE[kind]) throw new Error('rails file: unknown kind'); i += 2;
    const p = []; let x = 0, z = 0; for (let q = 0; q < n; q++, i += 2) { x += at(i); z += at(i + 1); p.push([x / 100, z / 100]); } out.push({ kind, p });
  }
  return out;
}

/** The line o metres to the right of another one. */
export function beside(p, o) {
  return p.map(([x, z], i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], u = unit(a, p[i]) || unit(p[i], b), v = unit(p[i], b) || u, k = 2 / Math.max(1, (u[0] + v[0]) ** 2 + (u[1] + v[1]) ** 2); return [x - (u[1] + v[1]) * k * o, z + (u[0] + v[0]) * k * o]; });
}
const unit = (a, b) => { const x = b[0] - a[0], z = b[1] - a[1], l = Math.sqrt(x * x + z * z); return l > 1e-6 ? [x / l, z / l] : null; };

/** Give a world its tracks. world.rails.of(first, count): the pieces that belong to these streets, one piece between two points of the file: { kind, p: the track, i: from point i to i + 1 }. */
export function createRails(world, tracks) {
  let by = null; const sort = () => { by = new Map(); for (const t of tracks) for (let i = 0; i + 1 < t.p.length; i++) { const [a, b] = [t.p[i], t.p[i + 1]], r = world.road.nearest((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, NEAR); if (!r) continue; const l = by.get(r.edge); if (l) l.push({ t, i }); else by.set(r.edge, [{ t, i }]); } };
  world.rails = { tracks, of(first, count) { if (!by) sort(); const out = []; for (let e = first; e < first + count; e++) for (const q of by.get(e) || []) out.push(q); return out; } }; // sorted when the first street is drawn
  return world.rails;
}
