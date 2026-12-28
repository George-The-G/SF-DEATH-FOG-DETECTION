/* How the map of the Overworld moves from one place to another: out, across and in again on one smooth path, so that one sees where it goes (van Wijk and Nuij, "Smooth and efficient zooming and panning", 2003).
   A view is { lat, lon, zoom }, the middle of the picture in Web Mercator. No DOM. */
const RHO = 1.35, SPEED = 1.5, SHORTEST = 350, LONGEST = 1800; // how far it backs out on the way, path lengths a second, and ms at least and at most
const X = (lon) => (lon + 180) / 360, Y = (lat) => (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2;
const LAT = (y) => 180 / Math.PI * Math.atan(Math.sinh(Math.PI * (1 - 2 * y)));

/** The flight from one view to another, for a picture `wide` pixels wide: { ms, at(t from 0 to 1) -> view }. It starts and ends gently, and exactly at the two views. */
export function flight(from, to, wide = 1000) {
  const w = (v) => wide / (256 * 2 ** v.zoom), w0 = w(from), w1 = w(to), x0 = X(from.lon), y0 = Y(from.lat), dx = X(to.lon) - x0, dy = Y(to.lat) - y0, d = Math.hypot(dx, dy), r2 = RHO * RHO;
  let S, step; // the length of the path, and s along it -> [share of the way across, width of the picture]
  if (d < w0 * 1e-6 || d < w1 * 1e-6) { const k = w1 < w0 ? -1 : 1; S = Math.abs(Math.log(w1 / w0)) / RHO; step = (s) => [S ? s / S : 1, w0 * Math.exp(k * RHO * s)]; } else {
    const r = (sign, own) => { const b = (w1 * w1 - w0 * w0 + sign * r2 * r2 * d * d) / (2 * own * r2 * d); return Math.log(Math.sqrt(b * b + 1) - b); }, a = r(1, w0), z = r(-1, w1);
    S = (z - a) / RHO; step = (s) => { const q = RHO * s + a; return [w0 / (r2 * d) * (Math.cosh(a) * Math.tanh(q) - Math.sinh(a)), w0 * Math.cosh(a) / Math.cosh(q)]; };
  }
  return { ms: S < 1e-3 ? 0 : Math.min(LONGEST, Math.max(SHORTEST, S / SPEED * 1000)), at(t) {
    if (t <= 0) return { ...from }; if (t >= 1) return { ...to }; const [u, wide1] = step(S * t * t * (3 - 2 * t)); return { lat: LAT(y0 + dy * u), lon: (x0 + dx * u) * 360 - 180, zoom: Math.log2(wide / (256 * wide1)) };
  } };
}
