/* Muni's tracks: where streetcar rails and cable car slots lie in the streets. The kerb of a median is left out where they run (walks.js raised), and small wheels catch in the groove beside a rail (skater/groove.js). No DOM, no three.js.
   The file knows places, not streets or heights: a rail lies on whatever surface the world has there, so new streets or heights need no new file.
   world.rails exists only where createRails() was called; game/render/rails.js draws it. File: tools/game/rails.py. */
export const GAUGE = [1.435, 1.067];      // m between the rails: streetcars, cable cars
export const GROOVE = 0.042;             // m: the groove on the inner side of each rail, for the flange (rails 59R1 and 51R1; 36 mm on 60R1: ArcelorMittal, Grooved rails). Which of them Muni has where is not known
const NEAR = 60;                          // m: a track farther from any street than this is left out
const CELL = 16, FOOT = 4, CLIFF = 0.25;  // m: look-up squares; how often the ground is looked at; steeper than this no rail lies (an edge in the ground, at bridges and walls)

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
  return p.map(([x, z], i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], u = unit(a, p[i]) || unit(p[i], b), v = unit(p[i], b) || u, k = 2 / Math.max(1, sq(u[0] + v[0]) + sq(u[1] + v[1])); return [x - (u[1] + v[1]) * k * o, z + (u[0] + v[0]) * k * o]; });
}
const sq = (v) => v * v;
const unit = (a, b) => { const x = b[0] - a[0], z = b[1] - a[1], l = Math.sqrt(x * x + z * z); return l > 1e-6 ? [x / l, z / l] : null; };

/** Give a world its tracks.
   world.rails.of(first, count): the pieces that belong to these streets, one piece between two points of a track: { t: { kind, p, y }, i: from point i to i + 1 }. y: about how high the track lies at each point, so that under a bridge it stays under it.
   world.rails.near(x, z, most, out): the grooves of the tracks whose middle is nearer than most (m), as five numbers each: where it begins, which way it runs, how long it is. For whoever rides, once a tick.
   world.rails.dist(x, z, most): how far the middle of the nearest track is, or Infinity if farther than most (m). */
export function createRails(world, tracks) {
  let by = null, cells = null; const key = (i, j) => i * 65536 + j, U = {};
  /// The track with its heights, followed from one end to the other, and without the pieces that would climb an edge in the ground.
  const laid = (t) => {
    const p = [], y = [], gone = [], house = []; let last; const look = (x, z, dx, dz) => { const u = world.surface(x, z, dx, dz, U, last); return u.y - (u.lift || 0); };
    for (let i = 0; i + 1 < t.p.length; i++) {
      const [ax, az] = t.p[i], dx = t.p[i + 1][0] - ax, dz = t.p[i + 1][1] - az, L = Math.sqrt(dx * dx + dz * dz), n = Math.max(1, Math.ceil(L / FOOT)), h = [], bad = [], roof = [];
      for (let q = 0; q <= n; q++) { const v = look(ax + dx * q / n, az + dz * q / n, dx, dz); bad.push(q > 0 && Math.abs(v - h[q - 1]) > Math.max(0.3, CLIFF * L / n)); h.push(v); last = v; roof.push(world.roofAt(ax + dx * q / n, az + dz * q / n) > v + 1); }
      if (!bad.includes(true) && !roof.includes(true)) { p.push(t.p[i]); y.push(h[0]); gone.push(false); house.push(false); } else for (let q = 0; q < n; q++) { p.push([ax + dx * q / n, az + dz * q / n]); y.push(h[q]); gone.push(bad[q + 1]); house.push(roof[q] || roof[q + 1]); }
    }
    p.push(t.p[t.p.length - 1]); y.push(last); const off = gone.map((_, i) => house[i] || gone.slice(Math.max(0, i - 1), i + 2).includes(true)); return { kind: t.kind, p, y, off, house }; // house: a piece that would run through one
  };
  const sort = () => { by = new Map(); for (const o of tracks) { const t = laid(o); for (let i = 0; i + 1 < t.p.length; i++) { if (t.off[i]) continue; const [a, b] = [t.p[i], t.p[i + 1]], r = world.road.nearest((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, NEAR); if (!r) continue; const l = by.get(r.edge); if (l) l.push({ t, i }); else by.set(r.edge, [{ t, i }]); } } };
  const spread = () => { cells = new Map(); for (const t of tracks) for (let i = 0; i + 1 < t.p.length; i++) { const [a, b] = [t.p[i], t.p[i + 1]], n = Math.max(1, Math.ceil(Math.sqrt(sq(b[0] - a[0]) + sq(b[1] - a[1])) / 8)); let was = NaN; for (let q = 0; q <= n; q++) { const k = key(Math.floor((a[0] + (b[0] - a[0]) * q / n) / CELL), Math.floor((a[1] + (b[1] - a[1]) * q / n) / CELL)); if (k === was) continue; was = k; const l = cells.get(k); if (l) l.push(a, b, t.kind); else cells.set(k, [a, b, t.kind]); } } };
  world.rails = {
    tracks, of(first, count) { if (!by) sort(); const out = []; for (let e = first; e < first + count; e++) for (const q of by.get(e) || []) out.push(q); return out; }, // sorted when the first street is drawn
    near(x, z, most, out) {
      out.length = 0; if (!cells) spread(); const m = most + 5; for (let i = Math.floor((x - m) / CELL); i <= Math.floor((x + m) / CELL); i++) for (let j = Math.floor((z - m) / CELL); j <= Math.floor((z + m) / CELL); j++) { const l = cells.get(key(i, j)); if (!l) continue;
        next: for (let k = 0; k < l.length; k += 3) { const a = l[k], b = l[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.sqrt(dx * dx + dz * dz); if (L < 1e-6) continue; const ux = dx / L, uz = dz / L, s = (x - a[0]) * ux + (z - a[1]) * uz, o = (z - a[1]) * ux - (x - a[0]) * uz; if (s < -most || s > L + most || Math.abs(o) > most) continue;
          const g = (GAUGE[l[k + 2]] - GROOVE) / 2, gx = a[0] - uz * g, gz = a[1] + ux * g; for (let q = 0; q < out.length; q += 5) if (out[q] === gx && out[q + 1] === gz && out[q + 2] === ux && out[q + 3] === uz) continue next; // it is in the next square too
          out.push(gx, gz, ux, uz, L, a[0] + uz * g, a[1] - ux * g, ux, uz, L); } }
      return out;
    },
    dist(x, z, most) {
      let best = most * most, any = false; if (!cells) spread(); const m = most + 5; for (let i = Math.floor((x - m) / CELL); i <= Math.floor((x + m) / CELL); i++) for (let j = Math.floor((z - m) / CELL); j <= Math.floor((z + m) / CELL); j++) { const l = cells.get(key(i, j)); if (!l) continue;
        for (let k = 0; k < l.length; k += 3) { const [a, b] = [l[k], l[k + 1]], dx = b[0] - a[0], dz = b[1] - a[1], f = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), ux = a[0] + dx * f - x, uz = a[1] + dz * f - z; if (ux * ux + uz * uz <= best) { best = ux * ux + uz * uz; any = true; } } }
      return any ? Math.sqrt(best) : Infinity;
    },
  };
  return world.rails;
}
