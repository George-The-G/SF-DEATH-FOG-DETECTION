/* Takes the false bumps out of a track's road, for calibration (tools/calibration/) and for the computer rider. The game's road is a chain of flat pieces, 2.5 to 3 m long as
   a rule, and every joint between two of them is a small kick that the real road doesn't have. Here the height and the slope
   at each point come from a straight-line fit to the road around it, so grade, bank and long bends stay as they are.
   Real rough pavement is not in the track's data and is not added. The player still rides on the flat pieces. */

const CELL = 0.25; // m between the points that are fitted; heights in between are blended
const STEP = 0.5;  // m between the road heights each fit looks at

/** The same course with its joints smoothed over about `sigma` metres. Off the road it is left as it is. */
export function smoothCourse(course, sigma = 1.5) {
  const reach = Math.ceil(2.5 * sigma / STEP), key = (i, j) => i * 65536 + j;
  const x0 = Math.min(...course.poly.map((p) => p[0])) - 40, z0 = Math.min(...course.poly.map((p) => p[2])) - 40;
  const heights = new Map(), fits = new Map();

  /** Road height at a sample point, or null off the road. */
  function height(i, j) {
    const k = key(i, j);
    let y = heights.get(k);
    if (y === undefined) {
      const q = course.surf.at(x0 + i * STEP, z0 + j * STEP);
      y = q && q.found && q.onRoad ? q.y : null;
      heights.set(k, y);
    }
    return y;
  }

  /** Weighted least-squares plane through the road around grid point (i, j): { y, gx, gz }, or null with too little road. */
  function plane(i, j) {
    const k = key(i, j);
    if (fits.has(k)) return fits.get(k);
    const x = i * CELL, z = j * CELL, ci = Math.round(x / STEP), cj = Math.round(z / STEP);
    let s = 0, sx = 0, sz = 0, sxx = 0, szz = 0, sxz = 0, sy = 0, sxy = 0, szy = 0, base = null;
    for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) {
      const h = height(ci + a, cj + b);
      if (h === null) continue;
      base ??= h;
      const dx = (ci + a) * STEP - x, dz = (cj + b) * STEP - z, y = h - base;
      const w = Math.exp(-0.5 * (dx * dx + dz * dz) / (sigma * sigma));
      s += w; sx += w * dx; sz += w * dz; sxx += w * dx * dx; szz += w * dz * dz; sxz += w * dx * dz;
      sy += w * y; sxy += w * dx * y; szy += w * dz * y;
    }
    const cXX = sxx * szz - sxz * sxz, cX = sx * szz - sxz * sz, cZ = sx * sxz - sxx * sz, det = s * cXX - sx * cX + sz * cZ;
    let out = null;
    if (base !== null && Math.abs(det) > 1e-3 * s * s * s) {
      out = {
        y: base + (sy * cXX - sx * (sxy * szz - sxz * szy) + sz * (sxy * sxz - sxx * szy)) / det,
        gx: (s * (sxy * szz - szy * sxz) - sy * cX + sz * (sx * szy - sxy * sz)) / det,
        gz: (s * (sxx * szy - sxz * sxy) - sx * (sx * szy - sxy * sz) + sy * cZ) / det,
      };
    }
    fits.set(k, out);
    return out;
  }

  function at(x, z, vx, vz) {
    const q = course.at(x, z, vx, vz);
    if (!q.onRoad) return q;
    const u = (x - x0) / CELL, w = (z - z0) / CELL, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j;
    const p00 = plane(i, j), p10 = plane(i + 1, j), p01 = plane(i, j + 1), p11 = plane(i + 1, j + 1);
    if (!p00 || !p10 || !p01 || !p11) return q;
    const mix = (f) => (1 - b) * ((1 - a) * p00[f] + a * p10[f]) + b * ((1 - a) * p01[f] + a * p11[f]);
    return { ...q, y: mix('y'), gx: mix('gx'), gz: mix('gz') };
  }

  return { ...course, at, y: (x, z) => at(x, z).y };
}
