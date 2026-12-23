/** Geometry for people and vehicles (game/render). Life size, +X forward, +Y up, +Z right. THREE is passed in so Node tests can load it.
    Also used by traffic drawing: buildVehicleKit(THREE).kinds[kind] = { paint, trim, head, tail, len, width }. */
import { VIEW_EX, ENTITY_SCALE, SKATER_SCALE, drawY } from './scale.js';
import { KIND } from '../core/const.js';
export { VIEW_EX, ENTITY_SCALE, SKATER_SCALE, drawY, KIND };

/** Slope angle as it looks in the stretched scene. */
export const drawnPitch = (pitch) => Math.atan(VIEW_EX * Math.tan(pitch));

export const CAR_COLORS = [0xc7d0da, 0x2b2f38, 0x8c1f28, 0x1f4e8c, 0x3f6b52, 0xd9a441, 0x6d7280, 0xe9e6df];

/** Merge [geometry, hexColour] pairs into one non-indexed geometry with vertex colours. The inputs are disposed. */
export function merge(THREE, parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [geo, hex = 0xffffff] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    c.setHex(hex);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) { pos.push(p[i], p[i + 1], p[i + 2]); nor.push(n[i], n[i + 1], n[i + 2]); col.push(c.r, c.g, c.b); }
    if (g !== geo) g.dispose();
    geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

export function buildVehicleKit(THREE) {
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  /* a side silhouette [x, y] pushed out across the width */
  const prism = (pts, width) => {
    const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    return new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false, steps: 1 }).translate(0, 0, -width / 2);
  };
  const wheels = (xs, r, half) => {
    const out = [];
    for (const x of xs) for (const sz of [-1, 1]) {
      out.push([new THREE.CylinderGeometry(r, r, 0.26, 10).rotateX(Math.PI / 2).translate(x, r, sz * half), 0x0b0c10]);
      out.push([new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.28, 8).rotateX(Math.PI / 2).translate(x, r, sz * half), 0x8b919c]);
    }
    return out;
  };
  const lamps = (x, y, half, w = 0.34, h = 0.16) => merge(THREE, [[box(0.06, h, w, x, y, -half)], [box(0.06, h, w, x, y, half)]]);
  const GLASS = 0x14202e, DARK = 0x191b21;
  const kinds = [];

  kinds[KIND.CAR] = {
    len: 4.5, width: 1.85,
    paint: merge(THREE, [
      [prism([[-2.25, 0.35], [2.25, 0.35], [2.25, 0.72], [1.95, 0.86], [-2.15, 0.95], [-2.25, 0.8]], 1.85)],
      [prism([[-1.15, 1.43], [0.35, 1.43], [0.25, 1.5], [-1.05, 1.5]], 1.62)],
    ]),
    trim: merge(THREE, [[prism([[-1.6, 0.9], [1.05, 0.86], [0.35, 1.44], [-1.15, 1.44]], 1.66), GLASS], ...wheels([-1.4, 1.42], 0.34, 0.82)]),
    head: lamps(2.25, 0.62, 0.62), tail: lamps(-2.25, 0.72, 0.66),
  };

  kinds[KIND.WAYMO] = {
    len: 4.7, width: 1.95,
    paint: merge(THREE, [
      [prism([[-2.35, 0.4], [2.35, 0.4], [2.35, 0.85], [1.75, 1.05], [-2.35, 1.1]], 1.95)],
      [prism([[-2.2, 1.66], [0.45, 1.66], [0.3, 1.75], [-2.1, 1.75]], 1.74)],
    ]),
    trim: merge(THREE, [
      [prism([[-2.3, 1.08], [1.3, 1.04], [0.45, 1.68], [-2.2, 1.68]], 1.78), GLASS],
      [box(0.7, 0.09, 0.8, -0.45, 1.8, 0), DARK],
      [new THREE.CylinderGeometry(0.2, 0.24, 0.16, 12).translate(-0.45, 1.92, 0), 0xdfe4ea],
      ...[[2.2, 0.98, -0.98], [2.2, 0.98, 0.98], [-2.25, 1.2, -0.98], [-2.25, 1.2, 0.98]].map(([x, y, z]) => [new THREE.CylinderGeometry(0.11, 0.11, 0.22, 8).translate(x, y, z), DARK]),
      ...wheels([-1.5, 1.52], 0.38, 0.86),
    ]),
    head: lamps(2.35, 0.72, 0.66), tail: lamps(-2.35, 0.95, 0.74, 0.3, 0.3),
    lidar: merge(THREE, [[new THREE.CylinderGeometry(0.17, 0.17, 0.17, 12).translate(0, 2.08, 0), DARK], [box(0.04, 0.08, 0.36, 0, 2.08, 0), 0x57e0d0]]),
    lidarX: -0.45,
  };

  kinds[KIND.BUS] = {
    len: 12.2, width: 2.6,
    paint: merge(THREE, [[box(12.2, 1.15, 2.6, 0, 1.02, 0)], [box(12.1, 0.42, 2.58, 0, 2.93, 0)], [box(0.16, 1.1, 2.6, -6.02, 2.15, 0)]]),
    trim: merge(THREE, [
      [box(11.94, 1.12, 2.54, 0.02, 2.16, 0), GLASS],
      ...[-4.2, -2.4, -0.6, 1.2, 3.0, 4.8].map((x) => [box(0.12, 1.12, 2.6, x, 2.16, 0), 0xaab0b8]),
      [box(12.22, 0.3, 2.62, 0, 1.45, 0), 0xc02a26],          // red belt line
      [box(7.5, 0.22, 1.7, -1, 3.24, 0), 0xc9ced6],           // roof pack
      [box(0.05, 0.24, 1.5, 6.11, 2.93, 0), 0xffb02e],        // destination sign
      [box(0.9, 1.9, 0.04, 4.9, 1.6, 1.31), DARK], [box(0.9, 1.9, 0.04, -0.6, 1.6, 1.31), DARK], // doors, kerb side
      ...wheels([-3.4, 3.9], 0.5, 1.14),
    ]),
    head: lamps(6.12, 0.8, 0.95, 0.4, 0.2), tail: lamps(-6.12, 1.0, 1.0, 0.3, 0.45),
  };

  kinds[KIND.VAN] = {
    len: 5.3, width: 2.0,
    paint: merge(THREE, [[prism([[-2.65, 0.45], [2.65, 0.45], [2.65, 1.0], [2.0, 1.35], [1.35, 2.3], [-2.65, 2.3]], 2.0)]]),
    trim: merge(THREE, [
      [prism([[0.7, 1.4], [1.99, 1.4], [1.38, 2.2], [0.7, 2.2]], 2.03), GLASS],
      [box(5.34, 0.18, 2.04, 0, 0.55, 0), DARK],
      ...wheels([-1.65, 1.75], 0.37, 0.9),
    ]),
    head: lamps(2.66, 0.8, 0.68), tail: lamps(-2.66, 1.05, 0.82, 0.18, 0.5),
  };

  return {
    kinds,
    dispose() { for (const k of kinds) for (const n of ['paint', 'trim', 'head', 'tail', 'lidar']) if (k[n]) k[n].dispose(); },
  };
}
