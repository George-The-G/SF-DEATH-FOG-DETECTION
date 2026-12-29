/* How the map of the Overworld moves from one place to another: out, across and in again on one smooth path, so that one sees where it goes (van Wijk and Nuij, "Smooth and efficient zooming and panning", 2003).
   A view is { lat, lon, zoom }, the middle of the picture in Web Mercator. No DOM. */
const RHO = 1.35, SPEED = 1.05, SHORTEST = 450, LONGEST = 2700; // how far it backs out on the way, path lengths a second, and ms at least and at most
const X = (lon) => (lon + 180) / 360, Y = (lat) => (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2;
const LAT = (y) => 180 / Math.PI * Math.atan(Math.sinh(Math.PI * (1 - 2 * y)));

/** The flight from one view to another, for a picture `wide` pixels wide: { ms, at(t from 0 to 1) -> view }. It starts and ends gently, and exactly at the two views. */
export function flight(from, to, wide = 1000) {
  const w = (v) => wide / (256 * 2 ** v.zoom), w0 = w(from), w1 = w(to), x0 = X(from.lon), y0 = Y(from.lat), dx = X(to.lon) - x0, dy = Y(to.lat) - y0, d = Math.hypot(dx, dy), r2 = RHO * RHO;
  let S, step; // the length of the path, and s along it -> [share of the way across, width of the picture]
  if (d < w0 * 1e-6 || d < w1 * 1e-6) { const k = w1 < w0 ? -1 : 1; S = Math.abs(Math.log(w1 / w0)) / RHO; step = (s) => [S ? s / S : 1, w0 * Math.exp(k * RHO * s)]; } else {
    const r = (sign, own) => { const b = (w1 * w1 - w0 * w0 + sign * r2 * r2 * d * d) / (2 * own * r2 * d); return -Math.asinh(b); }, a = r(1, w0), z = r(-1, w1);
    S = (z - a) / RHO; step = (s) => { const q = RHO * s + a; return [w0 / (r2 * d) * (Math.cosh(a) * Math.tanh(q) - Math.sinh(a)), w0 * Math.cosh(a) / Math.cosh(q)]; };
  }
  return { ms: S < 1e-3 ? 0 : Math.min(LONGEST, Math.max(SHORTEST, S / SPEED * 1000)), at(t) {
    if (t <= 0) return { ...from }; if (t >= 1) return { ...to }; const [u, wide1] = step(S * t * t * (3 - 2 * t)); return { lat: LAT(y0 + dy * u), lon: (x0 + dx * u) * 360 - 180, zoom: Math.log2(wide / (256 * wide1)) };
  } };
}

// @sec: from the flat map to the ground of a level and back
/** Between places and the ground of a level: { to(lat, lon) -> [x, z], from(x, z) -> [lat, lon] }. x = metres east of the ground's corner, z = metres south of it.
    meta = the level's meta.json: x0, y0 in the UTM zone that crs names (EPSG:326.. north, 327.. south; zone 10 north where it names none, as San Francisco). */
export function groundOf(meta) {
  const crs = /^EPSG:32([67])(\d\d)$/.exec(meta.crs || 'EPSG:32610'); if (!crs) return null;
  const lon0 = (Number(crs[2]) * 6 - 183) * Math.PI / 180, north = crs[1] === '7' ? 1e7 : 0, A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), EP = E2 / (1 - E2);
  const to = (lat, lon) => {
    const p = lat * Math.PI / 180, s = Math.sin(p), c = Math.cos(p), t = (s / c) ** 2, k = EP * c * c, n = A / Math.sqrt(1 - E2 * s * s), a = (lon * Math.PI / 180 - lon0) * c;
    const m = A * ((1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256) * p - (3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024) * Math.sin(2 * p) + (15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024) * Math.sin(4 * p) - 35 * E2 ** 3 / 3072 * Math.sin(6 * p));
    const e = 500000 + 0.9996 * n * (a + (1 - t + k) * a ** 3 / 6 + (5 - 18 * t + t * t + 72 * k - 58 * EP) * a ** 5 / 120), y = north + 0.9996 * (m + n * Math.tan(p) * (a * a / 2 + (5 - t + 9 * k + 4 * k * k) * a ** 4 / 24 + (61 - 58 * t + t * t + 600 * k - 330 * EP) * a ** 6 / 720));
    return [e - meta.x0, meta.y0 - y];
  };
  const from = (x, z) => { let la = meta.lat ?? 37.75, lo = meta.lon ?? -122.44; for (let i = 0; i < 6; i++) { const [px, pz] = to(la, lo), dx = x - px, dz = z - pz; la -= dz / 110900; lo += dx / (111320 * Math.cos(la * Math.PI / 180)); if (Math.abs(dx) + Math.abs(dz) < 0.05) break; } return [la, lo]; };
  return { to, from };
}
/** Metres on the ground that one pixel of the flat map is. */
export const metresPerPixel = (lat, zoom) => Math.cos(lat * Math.PI / 180) * 40075016.686 / (256 * 2 ** zoom);
export const zoomFor = (lat, metres) => Math.log2(Math.cos(lat * Math.PI / 180) * 40075016.686 / (256 * metres));

// @sec: the camera over the ground
/* A pose is { x, y, z: what it looks at, half: how many metres of that place fit in half the height of the picture, pitch: 0 level to PI/2 straight down, yaw: 0 looks north, clockwise, fov: degrees, up and down }.
   With a small fov the camera stands far off and straight down looks exactly like the flat map. */
export const FLAT_FOV = 3;
/** Where the camera of a pose stands, and which way is up in its picture. */
export function cameraOf(p) {
  const far = p.half / Math.tan(p.fov * Math.PI / 360), c = Math.cos(p.pitch), s = Math.sin(p.pitch), fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  return { far, at: [p.x - fx * c * far, p.y + s * far, p.z - fz * c * far], up: [fx * s, c, fz * s] };
}
/** The pose of a camera at `at` that looks at `aim`. */
export function poseOf(at, aim, fov) {
  const dx = aim[0] - at[0], dy = aim[1] - at[1], dz = aim[2] - at[2], far = Math.hypot(dx, dy, dz);
  return { x: aim[0], y: aim[1], z: aim[2], half: far * Math.tan(fov * Math.PI / 360), pitch: Math.asin(Math.max(-1, Math.min(1, -dy / far))), yaw: Math.atan2(dx, -dz), fov };
}
/** Between two poses, t from 0 to 1. Zooming is even to the eye, and what it looks at moves at the pace of the zoom, so that nothing races past. */
export function between(a, b, t) {
  if (t <= 0) return { ...a }; if (t >= 1) return { ...b };
  const r = b.half / a.half, half = a.half * r ** t, u = Math.abs(r - 1) < 1e-3 ? t : (half - a.half) / (b.half - a.half), mix = (p, q, k = t) => p + (q - p) * k, turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  return { x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), z: mix(a.z, b.z, u), half, pitch: mix(a.pitch, b.pitch), yaw: a.yaw + turn * t, fov: a.fov * (b.fov / a.fov) ** t };
}
