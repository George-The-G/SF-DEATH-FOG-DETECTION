/* What stands beside a road and is long: rock walls, concrete barriers, guard rails, fences, as lines somebody can ask about. Only for the eye (skater/graze.js: his hand glides along them); what stops a rider is in hard.js.
   Whoever makes such a thing says where it is, as it is drawn:
     world.solids.add(key, pts, high)   pts: [[x, z, y], ...] along the face toward the road, y the ground's true height; high: how far its top is drawn above that, m. The same key again replaces it
     world.solids.near(x, z, y, out)    the closest line of the level he is on: out.gap (m), out.x, out.z the place on it, out.y, out.high. gap is Infinity with none within REACH
   No DOM, no three.js, deterministic. */
const CELL = 8, LEVEL = 2.5; // m: squares to look in, and how much higher or lower counts as another road
export const REACH = 4;

export function createSolids() {
  const cells = new Map(), lines = new Map(), at = (i, j) => i * 65536 + j;
  const each = (a, b, fn) => { for (let i = Math.floor((Math.min(a[0], b[0]) - REACH) / CELL), i1 = Math.floor((Math.max(a[0], b[0]) + REACH) / CELL); i <= i1; i++) for (let j = Math.floor((Math.min(a[1], b[1]) - REACH) / CELL), j1 = Math.floor((Math.max(a[1], b[1]) + REACH) / CELL); j <= j1; j++) fn(at(i, j)); };
  return {
    get size() { return lines.size; },
    add(key, pts, high) {
      const old = lines.get(key); if (old) for (const q of old) each(q.a, q.b, (k) => { const l = cells.get(k), i = l.indexOf(q); if (i >= 0) l.splice(i, 1); });
      const own = []; for (let i = 0; i < pts.length - 1; i++) { const q = { a: pts[i], b: pts[i + 1], high }; own.push(q); each(q.a, q.b, (k) => { const l = cells.get(k); if (l) l.push(q); else cells.set(k, [q]); }); } lines.set(key, own);
    },
    near(x, z, y, out = {}) {
      out.gap = Infinity; const l = cells.get(at(Math.floor(x / CELL), Math.floor(z / CELL))); if (!l) return out; let best = REACH * REACH;
      for (const { a, b, high } of l) {
        const dx = b[0] - a[0], dz = b[1] - a[1], n = dx * dx + dz * dz, u = n > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / n)) : 0, px = a[0] + dx * u, pz = a[1] + dz * u, d = (px - x) * (px - x) + (pz - z) * (pz - z); if (d >= best) continue;
        const py = a[2] + (b[2] - a[2]) * u; if (Math.abs(py - y) > LEVEL) continue; best = d; out.gap = Math.sqrt(d); out.x = px; out.z = pz; out.y = py; out.high = high;
      }
      return out;
    },
  };
}

/// The walls and barriers of a level (barriers.json). A white barrier leans away from the road: its top stands this far behind its foot, m (render/barriers.js PROFILE).
const BACK = { krail: 0.23 };
export function addBarriers(solids, list) { (list || []).forEach((b, i) => { const w = BACK[b.kind] || 0; solids.add(`barrier${i}`, b.pts.map(([x, z, y], k) => [x + b.out[k][0] * w, z + b.out[k][1] * w, y]), b.h); }); return solids; }

/// Is there a barrier within `r` metres of a place? For leaving out the steel rail there.
export function nearBarrier(list, r = 3.5) {
  const cells = new Map(), key = (i, j) => i * 65536 + j, C = 8;
  for (const b of list) for (const [x, z] of b.pts) { const k = key(Math.floor(x / C), Math.floor(z / C)); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(x, z); }
  return (x, z) => { const i = Math.floor(x / C), j = Math.floor(z / C); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const c = cells.get(key(a, b)); if (c) for (let q = 0; q < c.length; q += 2) if ((c[q] - x) * (c[q] - x) + (c[q + 1] - z) * (c[q + 1] - z) < r * r) return true; } return false; };
}

/// How thick a barrier is at its foot, by kind, m. The survey sees a top about 0.2 m too wide.
export const WIDTH = { stone: 0.42, krail: 0.61, parapet: 0.32 };
