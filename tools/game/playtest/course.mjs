/* Made-up streets for the feel lab, with the world API of docs/game/CONTRACTS.md section 4. The ground is one tilted plane, so nothing here can
   cause a bump: whatever the rider does comes from the rider physics. */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Streets as segments [ax, az, bx, bz] on a plane falling by gx per metre east and gz per metre south. wet 0..100. */
export function planeWorld({ segs, halfW = 5, gx = 0, gz = 0, wet = 0, walls = true, wallGap = 3.5 }) {
  const S = segs.map(([ax, az, bx, bz]) => { const l = Math.hypot(bx - ax, bz - az); return { ax, az, tx: (bx - ax) / l, tz: (bz - az) / l, l }; });
  const y = (x, z) => 200 - gx * x - gz * z;
  const nl = Math.hypot(gx, 1, gz);
  /* nearest street; with a heading, streets running across it count as up to 8 m further away */
  const near = (x, z, hx = 0, hz = 0) => {
    let best = null, score = 1e18;
    S.forEach((g, edge) => {
      const s = clamp((x - g.ax) * g.tx + (z - g.az) * g.tz, 0, g.l), px = g.ax + s * g.tx, pz = g.az + s * g.tz, d = Math.hypot(x - px, z - pz);
      const c = d + (hx || hz ? 8 * (1 - Math.abs(g.tx * hx + g.tz * hz)) : 0);
      if (c < score) { score = c; best = { g, edge, s, px, pz, d }; }
    });
    return best;
  };
  const dist = (x, z) => near(x, z).d;
  return {
    minute: 0, nodes: [],
    surface(x, z, hx, hz, out = {}) {
      const n = near(x, z, hx, hz), flip = n.g.tx * (hx || 0) + n.g.tz * (hz || 0) < 0 ? -1 : 1, tx = n.g.tx * flip, tz = n.g.tz * flip;
      out.y = y(x, z); out.nx = gx / nl; out.ny = 1 / nl; out.nz = gz / nl;
      out.onRoad = dist(x, z) <= halfW; out.edge = n.edge; out.s = n.s; out.lat = (x - n.px) * -tz + (z - n.pz) * tx; out.halfW = halfW;
      out.tx = tx; out.tz = tz; out.grade = -(gx * tx + gz * tz); out.node = -1; out.wet = wet;
      return out;
    },
    collide(x, z, r, out = {}) {
      out.x = x; out.z = z; out.nx = 0; out.nz = 0; out.hits = 0; out.wedged = false;
      if (!walls) return out;
      const n = near(x, z), lim = halfW + wallGap - r;
      if (n.d > lim) { out.nx = (n.px - x) / n.d; out.nz = (n.pz - z) / n.d; out.x = x + out.nx * (n.d - lim); out.z = z + out.nz * (n.d - lim); out.hits = 1; }
      return out;
    },
    nearestRoad(x, z, maxR = 400) { const n = near(x, z); return n.d <= maxR ? { x: n.px, z: n.pz, tx: n.g.tx, tz: n.g.tz, edge: n.edge, s: n.s } : null; },
    wetAt: () => wet,
  };
}

/** Open tilted pad, for drills: one very wide street heading east. */
export const pad = ({ grade = 0.06, wet = 0 } = {}) => planeWorld({ segs: [[-500, 0, 4000, 0]], halfW: 2000, gx: grade, wet, walls: false });

/** Downhill staircase of blocks with a 90 degree corner at each end, crossing streets carried on 40 m past every corner. */
export function staircase({ blocks = 8, len = 90, grade = 0.09, wet = 0, halfW = 5 } = {}) {
  const pts = [{ x: 0, z: 0 }], segs = [];
  for (let i = 0; i < blocks; i++) { const p = pts[i]; pts.push(i % 2 ? { x: p.x, z: p.z + len } : { x: p.x + len, z: p.z }); }
  for (let i = 0; i < blocks; i++) { const a = pts[i], b = pts[i + 1], dx = Math.sign(b.x - a.x) * 40, dz = Math.sign(b.z - a.z) * 40; segs.push([a.x - dx, a.z - dz, b.x + dx, b.z + dz]); }
  return { world: planeWorld({ segs, halfW, gx: grade, gz: grade, wet }), points: pts, halfW };
}
