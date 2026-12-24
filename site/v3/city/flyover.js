/* Flying along a run: the camera glides down the street, low enough to see the traffic and the skaters of the running city, over corners and round tall
   buildings. Only the line it follows is made here; app.js moves the camera and city/join.js draws the city around the point looked at. No three.js. */
const STEP = 10;                    // metres between two points of the line
export const FLY = { up: 18, back: 32, ahead: 56, speed: 18, longest: 80, entry: 3.4, rise: 70, clear: 8, most: 62 }; // heights in the stretched metres of the scene, the rest true metres and seconds
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const CREW = [[-4, 2.6, 1.2, 0xff7a2f], [3, 1.1, 1, 0x39c6ff], [11, 3.3, 1, 0xffc93c], [20, 1.8, 1.4, 0x8cf07a]]; // metres ahead of the middle of the picture, to the side, swing, jacket
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };

/* each number becomes the mean, or the most, of its neighbours up to r points away */
const mean = (a, r) => a.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - r); k <= Math.min(a.length - 1, i + r); k++) { s += a[k]; n++; } return s / n; });
const most = (a, r) => a.map((_, i) => { let m = -Infinity; for (let k = Math.max(0, i - r); k <= Math.min(a.length - 1, i + r); k++) m = Math.max(m, a[k]); return m; });
/* the ends stay where they are, so a mean does not pull them in */
const round = (a, r) => mean(a, r).map((v, i) => { const e = Math.min(i, a.length - 1 - i); return e >= r ? v : mean(a.slice(i - e, i + e + 1), e)[e]; });

/// at(m, out) -> { x, z } along the run, len = its length. ground(x, z) and roof(x, z) in the scene's heights; roof may be left out.
/// pose(s, out) -> { x, y, z } of the camera and { lx, ly, lz } of what it looks at, for the point s metres down the run.
export function createFlyover({ at, len, ground, roof = () => -Infinity, crew = CREW }) {
  const n = Math.max(2, Math.ceil(len / STEP) + 1), d = len / (n - 1), q = {}; let X = [], Z = [];
  for (let i = 0; i < n; i++) { at(i * d, q); X.push(q.x); Z.push(q.z); }
  X = round(X, 2); Z = round(Z, 2);
  const G = mean(X.map((x, i) => ground(x, Z[i])), 2);
  const R = X.map((x, i) => { let m = -Infinity; for (const [a, b] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6]]) m = Math.max(m, roof(x + a, Z[i] + b)); return m + FLY.clear; }); // a corner cut short can pass over a house
  /* round a corner the houses would hide the street: high enough there to look over them */
  const look = Math.round((FLY.back + FLY.ahead) / d), over = X.map((x, i) => {
    const j = Math.min(n - 1, i + look), ly = G[j] + 5; let y = -Infinity;
    for (let t = 0.05; t <= 0.75; t += 0.05) { const h = roof(x + (X[j] - x) * t, Z[i] + (Z[j] - Z[i]) * t); if (h > -1e3) y = Math.max(y, (h + 1 - ly * t) / (1 - t)); }
    return Math.min(y, G[i] + FLY.most);
  });
  const Y = mean(mean(most(G.map((g, i) => Math.max(g + FLY.up, R[i], over[i])), 3), 3), 2);
  /* a soft curve through the points */
  const on = (a, s) => { const f = clamp(s / d, 0, n - 1), i = Math.min(n - 2, Math.floor(f)), t = f - i, p1 = a[i], p2 = a[i + 1], p0 = i ? a[i - 1] : 2 * p1 - p2, p3 = i + 2 < n ? a[i + 2] : 2 * p2 - p1;
    return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); };
  const stop = Math.max(0, len - FLY.ahead - 20); // the last look: the end of the run ahead, not underfoot
  return {
    len,
    /// Skaters going down the run ahead of the camera, side by side and carving. s as in pose(), v = the flight's speed now, t = seconds. y is the caller's to fill in.
    crew(s, v, t, out) {
      const c = clamp(s - FLY.back, 0, stop);
      crew.forEach(([lead, side, swing, color], i) => {
        const m = Math.min(len - 2, c + FLY.back + lead + Math.sin(t * 0.23 + i * 2) * 3), a = clamp(m - 3, 0, len), b = clamp(m + 3, 0, len), dx = on(X, b) - on(X, a), dz = on(Z, b) - on(Z, a), L = Math.hypot(dx, dz) || 1, tx = dx / L, tz = dz / L;
        const w = t * 0.9 + i * 2.1, off = side + swing * Math.sin(w), turn = v > 1 ? swing * 0.9 * Math.cos(w) / v : 0, h = Math.atan2(tz, tx) + Math.atan(turn), o = out[i] || (out[i] = { id: 7e6 + i, kind: 'skater', color, air: 0, state: 0, slide: 0, kick: 0, tuck: 0, crouch: 0 });
        o.x = on(X, m) - tz * off; o.z = on(Z, m) + tx * off; o.h = o.yaw = h; o.speed = v; o.vx = Math.cos(h) * v; o.vz = Math.sin(h) * v; o.lean = o.carve = v > 1 ? -0.35 * Math.sin(w) * swing / 2 : 0; o.crouch = 0.35;
      });
      return out;
    }, secs: Math.min(FLY.longest, Math.max(8, len / FLY.speed)),
    pose(s, out = {}) {
      const c = clamp(s - FLY.back, 0, stop), l = clamp(c + FLY.back + FLY.ahead, 0, len), up = FLY.rise * smooth(0.93 * len, len, s);
      out.x = on(X, c); out.z = on(Z, c); out.y = on(Y, c) + up; out.lx = on(X, l); out.lz = on(Z, l); out.ly = on(G, l) + 5; return out;
    },
  };
}
