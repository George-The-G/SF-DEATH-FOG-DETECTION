/* One wheel on the road: where its load sits across the tread, and the side force it gives at any slip angle, load and speed.
   The tread is cut into strips across its width. Each strip has its own urethane thickness over the core (or no core under it, at an overhanging lip), so shape, core size and core set decide the pressure. Side force leans on the lip that leads, which moves the load there.
   Along each strip, bits of tread enter at the front, are dragged sideways as they pass through, and stick until the road can't hold them; then they slide at the friction the road gives at that pressure and sliding speed (friction.mjs). This is the "brush" model of tire mechanics [LIT: H. B. Pacejka, Tire and Vehicle Dynamics, ch. 3], with a friction law that is worked out, not chosen.
   y runs across the tread, positive toward the board (inboard). [GUESS] marks our own estimates. */
import { tanDelta, T_REF, NU, HEAT } from './urethane.mjs';
import { ROAD_HEAT } from './friction.mjs';
const { PI, sqrt, sin, cos, abs, max, min } = Math;

export const LIPS = { square: 0.0015, thin_square: 0.0025, beveled: 0.005, round: 0.009 }; // m, edge radius the lip names stand for [GUESS]
const HERTZ = 3 * PI / 8; // a bed of springs of depth (half the contact length) / HERTZ sinks and spreads like a solid cylinder on a plane [LIT: Hertz line contact; K. L. Johnson, Contact Mechanics, ch. 4]
const THIN = 0.5;    // and it is stiffer where the core is near: plus this much of (half length / urethane thickness) [GUESS in form; exact in the two limits]
const SHEAR_TO_SQUEEZE = 2 * (1 - NU) / (2 - NU); // sideways against straight down, same contact [LIT: Mindlin]
const HANG = 3;      // how fast urethane with no core under it goes soft with its overhang [GUESS]
const ARM = 0.5;     // share of the tipping moment of the side force that the road's pressure has to carry; the bond to the core takes the rest [GUESS, by symmetry]
const NY = 36, NX = 36;

/** Fill in what a wheel leaves out. Lengths in m. set: 1 core flush with the inboard lip (offset, sideset at the end), 0 centerset, -1 flush with the outboard edge. */
export function wheelOf(w = {}) {
  const dia = w.dia ?? 0.070, patch = w.patch ?? 0.045, lipR = w.lipR ?? LIPS[w.lip] ?? LIPS.beveled, width = w.width ?? patch + 2 * min(lipR, 0.006) + 0.002;
  return { dia, patch, width, lipR, coreDia: w.coreDia ?? 0.040, coreW: w.coreW ?? 0.030, set: w.set ?? 0.5, ...w, R: dia / 2 };
}

/** The strips: y, how far the surface stands back from the full radius, urethane thickness, squeeze and shear stiffness per area. */
export function strips(w, m) {
  const out = [], dy = w.width / NY, yc = w.set * (w.width - w.coreW) / 2;
  for (let j = 0; j < NY; j++) {
    const y = -w.width / 2 + (j + 0.5) * dy, d = max(0, abs(y) - w.patch / 2), drop = d <= 0 ? 0 : d < w.lipR ? w.lipR - sqrt(w.lipR * w.lipR - d * d) : w.lipR + (d - w.lipR) * 4;
    const t = max(0.003, w.R - drop - w.coreDia / 2), over = max(0, abs(y - yc) - w.coreW / 2), soft = 1 / (1 + HANG * (over / t) ** 2);
    out.push({ y, drop, t, over, soft });
  }
  out.dy = dy; out.Es = m.E0 / (1 - NU * NU); return out;
}

/** Press it on the road with load Fz (N) while a side force Fy (N, positive: the road pushes the tread toward the board, as on the outside wheels of a turn) leans on it.
    Returns pressure rows p[j][i] (Pa) with x from front to back, the half length a[j] of each strip's contact, and what the patch looks like. */
export function press(w, st, Fz, Fy = 0) {
  const dy = st.dy, tbar = st.reduce((n, s) => n + (s.over ? 0 : s.t), 0) / max(1, st.filter((s) => !s.over).length), want = -ARM * Fy * tbar; let half = 0.005, kn = null;
  const load = (delta, tilt, moment) => { let F = 0, M = 0; for (let j = 0; j < st.length; j++) { const s = st[j], h = delta - s.drop + tilt * s.y; if (h <= 0) continue; const a = sqrt(2 * w.R * h), f = kn[j] * (4 / 3) * a * h * dy; F += f; M += f * s.y; } return moment ? M : F; };
  const sink = (tilt) => { let lo = 0, hi = 0.02; for (let k = 0; k < 44; k++) { const mid = (lo + hi) / 2; if (load(mid, tilt) < Fz) lo = mid; else hi = mid; } return hi; };
  let tilt = 0, delta = 0;
  for (let round = 0; round < 5; round++) { // the springs' depth follows the contact's length
    kn = st.map((s) => st.Es * (HERTZ / half + THIN / s.t) * s.soft); let lo = -0.6, hi = 0.6; tilt = 0;
    if (Fy) for (let k = 0; k < 34; k++) { tilt = (lo + hi) / 2; if (load(sink(tilt), tilt, true) < want) lo = tilt; else hi = tilt; } // more tilt, more load inboard
    delta = sink(tilt); let n = 0, sum = 0; for (let j = 0; j < st.length; j++) { const h = delta - st[j].drop + tilt * st[j].y; if (h > 0) { const a = sqrt(2 * w.R * h), f = kn[j] * a * h; sum += f * a; n += f; } } half = sum / n;
  }
  const rows = [], as = []; let area = 0, peak = 0, e2 = 0, cy = 0, wide = 0;
  for (let j = 0; j < st.length; j++) { const s = st[j], h = delta - s.drop + tilt * s.y, a = h > 0 ? sqrt(2 * w.R * h) : 0, row = new Float64Array(NX); if (a) { wide += dy; e2 += 0.5 * kn[j] * h * h * dy; for (let i = 0; i < NX; i++) { const x = a - (i + 0.5) * 2 * a / NX, p = kn[j] * (h - x * x / (2 * w.R)); row[i] = p; peak = max(peak, p); area += 2 * a / NX * dy; cy += p * s.y * 2 * a / NX * dy; } } rows.push(row); as.push(a); }
  return { p: rows, a: as, kt: kn.map((k) => k * SHEAR_TO_SQUEEZE), delta, tilt, area, peak, wide, centre: cy / Fz, stored: e2, long: 2 * max(...as), stiff: Fz / delta };
}

/** Side force at slip angle alpha (rad) and speed V (m/s) under load Fz, on friction table mu (frictionTable). side 1: the outside wheels of a turn, -1 the inside ones.
    T0: temperature of the tread as it comes round (C).
    Returns { Fy, muY (Fy / Fz), Mz (Nm, the force sits this far behind the axle), slid (share of the patch that slides), hot (C, the hottest the tread gets on its way through), patch }. */
export function sideForce(w, st, mu, Fz, alpha, V, side = 1, T0 = mu.road.T) {
  const sa = sin(alpha), ca = max(cos(alpha), 0.02), Vs = V * sa, bu = sqrt(PI * HEAT.rhoC * HEAT.lambda), br = sqrt(PI * ROAD_HEAT.rhoC * ROAD_HEAT.lambda); let Fy = 0, out = null;
  for (let round = 0; round < 8; round++) {
    const c = press(w, st, Fz, side * Fy); let F = 0, Mz = 0, slid = 0, n = 0, hot = 0;
    for (let j = 0; j < st.length; j++) {
      const a = c.a[j]; if (!a) continue; const kt = c.kt[j], dx = 2 * a / NX, dt = dx / (V * ca), dA = dx * st.dy, tr = min(2 * a / ca, c.wide / max(sa, 1e-3)) / V; let u = 0, heat = 0, since = 0;
      for (let i = 0; i < NX; i++) {
        // what its sliding so far has put into this bit of tread: the road under it is always new and takes most of it
        const T = since ? T0 + 2 * (heat / since) / (bu / sqrt(since) + br / sqrt(min(tr, since))) : T0, p = c.p[j][i], trial = u + Vs * dt; n++; hot = max(hot, T);
        if (kt * trial <= mu.stick(p, T) * p) u = trial; // it sticks, and is dragged further
        else { let lo = 0, hi = Vs + u / dt; for (let k = 0; k < 20; k++) { const v = (lo + hi) / 2; if (kt * (u + (Vs - v) * dt) > mu(p, v, T) * p) lo = v; else hi = v; } u = max(0, u + (Vs - hi) * dt); slid++; heat += kt * u * hi * dt; since += dt; }
        const tau = kt * u; F += tau * dA; Mz += tau * dA * ((i + 0.5) * dx - a);
      }
    }
    out = { Fy: F, muY: F / Fz, Mz, slid: slid / max(1, n), hot, patch: c }; if (abs(F - Fy) < 0.003 * Fz) break; Fy += 0.6 * (F - Fy);
  }
  return out;
}

/** Rolling resistance as a share of the load, from what the urethane loses each time a bit of tread is squeezed and let go. */
export function rolling(w, st, m, Fz, V, T = T_REF) { const c = press(w, st, Fz), rate = PI * V / max(1e-4, c.long); return (PI / 2) * tanDelta(m, rate, T) * c.stored / Fz; }

export const ANGLES = [0.25, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 90].map((d) => d * PI / 180);
/** The whole curve at one load and speed, and what a rider would call it: stiff (side force per radian at small angles, over the load), peak and its angle, slide (sideways, 90 degrees), drop (how much of the peak is lost once it slides), snap (how quickly it is lost past the peak: share of that drop within 1.5 times the peak angle). */
export function curve(w, st, mu, Fz, V, side = 1) {
  const pts = ANGLES.map((a) => sideForce(w, st, mu, Fz, a, V, side)), ys = pts.map((q) => q.muY), ip = ys.indexOf(max(...ys)), peak = ys[ip], slide = ys.at(-1);
  const at = (ang) => { let i = ANGLES.findIndex((a) => a >= ang); if (i <= 0) return ys[max(0, i)]; const f = (ang - ANGLES[i - 1]) / (ANGLES[i] - ANGLES[i - 1]); return ys[i - 1] + f * (ys[i] - ys[i - 1]); };
  return { angles: ANGLES, muY: ys, Mz: pts.map((q) => q.Mz), slid: pts.map((q) => q.slid), hot: pts.map((q) => q.hot), stiff: ys[1] / ANGLES[1], peak, peakAt: ANGLES[ip], slide, drop: 1 - slide / peak, snap: peak > slide ? (peak - at(min(PI / 2, 1.5 * ANGLES[ip]))) / (peak - slide) : 0 };
}
