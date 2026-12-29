/* One wheel on the road: where its load sits across the running surface, and the side force it gives at any slip angle, load and speed.
   The running surface is cut into strips across its width. Each strip has its own urethane thickness over the core (or no core under it, at an overhanging lip), so shape, core size and core set decide the pressure. Side force leans on the lip that leads, which moves the load there.
   Along each strip, bits of the surface enter at the front, are dragged sideways as they pass through, and stick until the road can't hold them; then they slide at the friction the road gives at that pressure and sliding speed (friction.mjs). This is the "brush" model of tire mechanics [LIT: H. B. Pacejka, Tire and Vehicle Dynamics, ch. 3], with a friction law that is worked out, not chosen.
   y runs across the running surface, positive toward the board (inboard). [GUESS] marks our own estimates. */
import { tanDelta, T_REF, NU, HEAT } from './urethane.mjs';
import { ROAD_HEAT } from './friction.mjs';
import { footprint } from './wheel3d.mjs';
const { PI, sqrt, sin, cos, abs, max, min } = Math;

export const LIPS = { square: 0.0015, thin_square: 0.0025, beveled: 0.005, round: 0.009 }; // m, edge radius the lip names stand for [GUESS]
const HERTZ = 3 * PI / 8; // a bed of springs of depth (half the contact length) / HERTZ sinks and spreads like a solid cylinder on a plane [LIT: Hertz line contact; K. L. Johnson, Contact Mechanics, ch. 4]
const THIN = 0.5;    // and it is stiffer where the core is near: plus this much of (half length / urethane thickness) [GUESS; right for thick urethane, too soft once the urethane is thinner than the patch is long, which no skate wheel is]
const SHEAR_TO_SQUEEZE = 2 * (1 - NU) / 3; // sideways against straight down for a contact that is a line across the wheel. Mindlin's 2(1-nu)/(2-nu) is for a round one and twice too stiff here [LIT in form; the factor from a numerical solution in the review of PR 372, within a tenth on 12 to 16 mm of urethane over a core]
const DENSITY = 1100; // kg/m3, cast polyurethane [LIT]
const RESTICK = 0.05; // m/s: a sliding bit of the surface holds again once it is slower than this [GUESS]
const FADE = 1; // the wave's stress dies out in this many times (its impedance / the running surface's stiffness), which is half the time its echo takes to come back from the core [GUESS in size: review of PR 379 solved the layer with every echo; with half this time the limit falls by about 7 %]
const FINE = 0.1, SUBS = 400; // while a bit of the surface slides, a step moves it by at most this share of the stretch at which it lets go; and the most such steps within one step along the patch
const HANG = 3;      // how fast urethane with no core under it goes soft with its overhang [GUESS]
const ARM = 0.5;     // share of the tipping moment of the side force that the road's pressure has to carry; the bond to the core takes the rest [GUESS, by symmetry]
export const SKIN = 1.08; // grip of the mold release skin of a new wheel, against broken-in urethane [RIDER: George, 2026-12-29, "a bit more grip"; the size is a GUESS]
const NY = 36, NX = 36;

/** Fill in what a wheel leaves out. Lengths in m. set: 1 core flush with the inboard lip (offset, sideset at the end), 0 centerset, -1 flush with the outboard edge.
    skin: where the mold release skin is still on. 'none': broken in, or stone ground all over; 'lips': a stone ground running surface whose rounded lips still have it; 'all': a new wheel that was not ground. */
export function wheelOf(w = {}) {
  const dia = w.dia ?? 0.070, patch = w.patch ?? 0.045, lipR = w.lipR ?? LIPS[w.lip] ?? LIPS.beveled, width = w.width ?? patch + 2 * min(lipR, 0.006) + 0.002;
  return { dia, patch, width, lipR, coreDia: w.coreDia ?? 0.040, coreW: w.coreW ?? 0.030, set: w.set ?? 0.5, skin: 'none', ...w, R: dia / 2 };
}

/** The strips: y, how far the surface stands back from the full radius, urethane thickness, how soft an overhang makes it, whether it lies on a lip's rounding, and its grip against broken-in urethane (skin). */
export function strips(w, m) {
  const out = [], dy = w.width / NY, yc = w.set * (w.width - w.coreW) / 2;
  for (let j = 0; j < NY; j++) {
    const y = -w.width / 2 + (j + 0.5) * dy, d = max(0, abs(y) - w.patch / 2), drop = d <= 0 ? 0 : d < w.lipR ? w.lipR - sqrt(w.lipR * w.lipR - d * d) : w.lipR + (d - w.lipR) * 4;
    const t = max(0.003, w.R - drop - w.coreDia / 2), over = max(0, abs(y - yc) - w.coreW / 2), soft = 1 / (1 + HANG * (over / t) ** 2);
    out.push({ y, drop, t, over, soft, lip: d > 0, grip: w.skin === 'all' || (w.skin === 'lips' && d > 0) ? SKIN : 1 });
  }
  out.dy = dy; out.Es = m.E0 / (1 - NU * NU); return out;
}

/** Press it on the road with load Fz (N) while a side force Fy (N, positive: the road pushes the running surface toward the board, as on the outside wheels of a turn) leans on it.
    Returns pressure rows p[j][i] (Pa) with x from front to back, the half length a[j] of each strip's contact, and what the patch looks like; `lips` is the share of the load on the lips' rounding. */
export function press(w, st, Fz, Fy = 0, nx = NX) {
  if (st.solved) return pressSolved(w, st, Fz, Fy, nx);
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
  for (let j = 0; j < st.length; j++) { const s = st[j], h = delta - s.drop + tilt * s.y, a = h > 0 ? sqrt(2 * w.R * h) : 0, row = new Float64Array(nx); if (a) { wide += dy; e2 += 0.5 * kn[j] * h * h * dy; for (let i = 0; i < nx; i++) { const x = a - (i + 0.5) * 2 * a / nx, p = kn[j] * (h - x * x / (2 * w.R)); row[i] = p; peak = max(peak, p); area += 2 * a / nx * dy; cy += p * s.y * 2 * a / nx * dy; } } rows.push(row); as.push(a); }
  return { p: rows, a: as, kt: kn.map((k) => k * SHEAR_TO_SQUEEZE), delta, tilt, area, peak, wide, centre: cy / Fz, stored: e2, long: 2 * max(...as), stiff: Fz / delta, spring: 1.5 * Fz / delta, lips: lipLoad(st, rows, as) / Fz };
}

/* the load that sits on the lips' rounding, N */
const lipLoad = (st, rows, as) => { let n = 0; rows.forEach((row, j) => { if (st[j].lip && as[j]) for (const p of row) n += p * 2 * as[j] / row.length * st.dy; }); return n; };
/** The same from a running surface that was solved in 3D (wheel3d.mjs; `st.solved` is its table): where the load sits across the running surface comes from the solve, with the side force that leans on it. Along each strip the pressure is the half ellipse of a cylinder on a plane, which is what the solve shows.
    A strip's sideways stiffness is that of a line contact of its own length [LIT: a strip that rolls with a small slip angle and holds everywhere carries pi G a per radian and width; K. L. Johnson, Contact Mechanics, ch. 8]; that a lip with nothing behind it is softer shows in its pressure, which the solve gives. */
function pressSolved(w, st, Fz, Fy, nx) {
  const E = st.Es * (1 - NU * NU), f = footprint(st.solved, Fz / (E * 1e-6), Fy / Fz), ys = f.y, dy = st.dy, rows = [], as = [], kt = []; let k = 0, area = 0, peak = 0, e2 = 0, cy = 0, wide = 0, sum = 0;
  const read = (arr, y) => { if (y < ys[0] - f.dy[0] / 2 || y > ys.at(-1) + f.dy.at(-1) / 2) return 0; while (k < ys.length - 2 && ys[k + 1] < y) k++; const u = max(0, min(1, (y - ys[k]) / (ys[k + 1] - ys[k]))); return arr[k] + u * (arr[k + 1] - arr[k]); };
  for (let j = 0; j < st.length; j++) {
    const s = st[j], y = s.y * 1e3; k = 0; const L = read(f.line, y) * E * 1e-3, a = read(f.a, y) * 1e-3, row = new Float64Array(nx);
    if (!(a > 2e-4) || !(L > 1e-6 * Fz / dy)) { rows.push(row); as.push(0); kt.push(0); continue; }
    let n = 0; for (let i = 0; i < nx; i++) { const x = a - (i + 0.5) * 2 * a / nx; row[i] = sqrt(max(0, 1 - x * x / (a * a))); n += row[i]; } const c = L / (n * 2 * a / nx); for (let i = 0; i < nx; i++) { row[i] *= c; peak = max(peak, row[i]); }
    rows.push(row); as.push(a); kt.push(st.Es * (HERTZ / a + THIN / s.t) * SHEAR_TO_SQUEEZE); wide += dy; area += 2 * a * dy; sum += L * dy; cy += L * dy * s.y; e2 += 2 * L * a / (3 * PI * w.R) * dy;
  }
  const fit = Fz / sum; for (const row of rows) for (let i = 0; i < nx; i++) row[i] *= fit; // the strips are not the solve's own rows: what reading between them lost or won is put right
  return { p: rows, a: as, kt, delta: f.sink * 1e-3, tilt: 0, area, peak: peak * fit, wide, centre: cy / sum, stored: e2 * fit, long: 2 * max(...as), stiff: Fz / (f.sink * 1e-3), spring: f.rate * E * 1e-3, lips: lipLoad(st, rows, as) / Fz, solved: true };
}

/** Side force at slip angle alpha (rad) and speed V (m/s) under load Fz, on friction table mu (frictionTable). side 1: the outside wheels of a turn, -1 the inside ones.
    T0: temperature of the running surface as it comes round (C). nx: steps along the patch. A negative angle gives the mirror image; no load or no speed gives nothing.
    The outermost urethane cannot change speed at once (this is not the mold release skin, which is `skin` above): moving it against the urethane behind it takes a stress of its speed x sqrt(G rho), the shear wave it sends in ("radiation damping"; Rice's fault has rock on both sides and half of that, a running surface sends its wave into one body) [LIT: J. R. Rice, J. Geophys. Res. 98, 9885 (1993), as used for faults; the factor from the review of PR 372]. So a bit of the surface meets the road at rest and sliding at the full speed, and the road's friction then drags it along, quickly where the road moves slowly across it and never where it moves fast. Without the wave the result depends on the step. That stress lasts only until the wave's echo is back from the core: after that the spring alone is left, so it is made to die out (FADE).
    Returns { Fy, muY (Fy / Fz), Mz (Nm, the force sits this far behind the axle), slid (share of the patch that slides), hot (C, the hottest the running surface gets on its way through), work (W, the heat made where urethane slides on road), warm (W, the part of that which goes into the wheel; the road takes the rest), inside (W, the rest of what the side force takes from the ride, Fy V sin(alpha) - work: it leaves the surface as the shear waves of every hold and snap and ends as heat inside the urethane), patch }. */
export function sideForce(w, st, mu, Fz, alpha, V, side = 1, T0 = mu.road.T, nx = NX) {
  if (!(Fz > 0) || !(V > 0) || !alpha) return { Fy: 0, muY: 0, Mz: 0, slid: 0, hot: T0, work: 0, warm: 0, inside: 0, patch: Fz > 0 ? press(w, st, Fz, 0, nx) : null };
  if (alpha < 0) { const q = sideForce(w, st, mu, Fz, -alpha, V, -side, T0, nx); return { ...q, Fy: -q.Fy, muY: -q.muY, Mz: -q.Mz }; }
  const sa = sin(alpha), ca = max(cos(alpha), 0.02), Vs = V * sa, bu = sqrt(PI * HEAT.rhoC * HEAT.lambda), br = sqrt(PI * ROAD_HEAT.rhoC * ROAD_HEAT.lambda), wave = sqrt(st.Es * (1 - NU * NU) / (2 * (1 + NU)) * DENSITY); let Fy = 0, out = null;
  for (let round = 0; round < 8; round++) {
    const c = press(w, st, Fz, side * Fy, nx); let F = 0, Mz = 0, slid = 0, n = 0, hot = 0, work = 0, warm = 0;
    for (let j = 0; j < st.length; j++) {
      const a = c.a[j]; if (!a) continue; const kt = c.kt[j], gr = st[j].grip, dx = 2 * a / nx, dt = dx / (V * ca), dA = dx * st.dy, tr = min(2 * a / ca, c.wide / max(sa, 1e-3)) / V, tf = FADE * wave / kt; let u = 0, e = 0, was = 0, heat = 0, since = 0, sliding = true, v0 = Vs; // u: how far the outermost urethane is dragged; e: the wave's stress; was: its speed
      for (let i = 0; i < nx; i++) {
        // what its sliding so far has put into this bit of the surface: the road under it is always new and takes most of it
        const T = since ? T0 + 2 * (heat / since) / (bu / sqrt(since) + br / sqrt(min(tr, since))) : T0, p = c.p[j][i], hold = gr * mu.stick(p, T) * p, ref = max(hold, wave * Vs) / kt; let rem = dt, J = 0; n++; hot = max(hot, T);
        for (let sub = 0; rem > 1e-9 * dt && sub < SUBS; sub++) { // within a step it is followed in smaller ones, so that a snap is not stepped over
          if (!sliding) { // held: the road drags it along until the pull, spring and what is left of the wave, is more than the road can hold
            e += wave * (Vs - was); was = Vs; const pull = (t) => kt * (u + Vs * t) + e * Math.exp(-t / tf); let t1 = pull(0) > hold ? 0 : rem;
            if (t1 && pull(rem) > hold) { let lo = 0; for (let k = 0; k < 30; k++) { const m = (lo + t1) / 2; if (pull(m) > hold) t1 = m; else lo = m; } }
            if (t1 > 0) { J += kt * (u + Vs * t1 / 2) * t1 + e * tf * (1 - Math.exp(-t1 / tf)); u += Vs * t1; e *= Math.exp(-t1 / tf); rem -= t1; if (rem <= 1e-9 * dt) break; } sliding = true; v0 = Vs + (kt * u + e) / wave;
          }
          // it slides at the speed where spring, wave and friction balance; of several such speeds the fastest, which is the one it jumps to
          const h = min(rem, FINE * ref / max(abs(Vs - v0), 1e-9)), fade = 1 / (1 + h / tf), g = (v) => kt * (u + (Vs - v) * h) + fade * (e + wave * (Vs - v - was)) - gr * mu(p, v, T) * p, top = Vs + (kt * u + fade * (e - wave * was)) / (kt * h + fade * wave); let lo = 0, hi = 0, last = top;
          for (let k = 1; k <= 40 && top > 0; k++) { const v = top * (1 - k / 40) ** 2; if (g(v) > 0) { lo = v; hi = last; break; } last = v; }
          for (let k = 0; k < 18 && hi; k++) { const v = (lo + hi) / 2; if (g(v) > 0) lo = v; else hi = v; }
          /* sliding slower than the road moves, where friction falls off with speed faster than the wave can make up for, cannot last: any slowing feeds itself and the road takes hold. A large step would hide that, so it is asked outright */
          const held = kt * u + e + wave * (Vs - was) <= hold, grabs = held && hi > RESTICK && hi < Vs && gr * (mu(p, hi / 1.1, T) - mu(p, hi * 1.1, T)) * p > wave * hi * (1.1 - 1 / 1.1);
          if ((hi > RESTICK && !grabs) || !held) { const v = max(hi, RESTICK), tau = gr * mu(p, v, T) * p; e = fade * (e + wave * (Vs - v - was)); was = Vs - v; u = max(0, u + was * h); J += tau * h; heat += tau * v * h; since += h; slid += h / dt; rem -= h; v0 = v; } else sliding = false;
        }
        F += J / dt * dA; Mz += J / dt * dA * ((i + 0.5) * dx - a);
      }
      if (since) { const mine = bu / sqrt(since), roads = br / sqrt(min(tr, since)); work += heat * st.dy * V * ca; warm += heat * st.dy * V * ca * mine / (mine + roads); } // what its sliding turned to heat, and the urethane's share of it
    }
    out = { Fy: F, muY: F / Fz, Mz, slid: slid / max(1, n), hot, work, warm, inside: max(0, F * Vs - work), patch: c }; if (abs(F - Fy) < 0.003 * Fz) break; Fy += 0.6 * (F - Fy);
  }
  return out;
}

/** Rolling resistance as a share of the load: each bit of the surface is squeezed and let go once a turn, and gives back what a rebound ball gives back, exp(-pi tan delta), of what was put in. */
export function rolling(w, st, m, Fz, V, T = T_REF) { if (!(Fz > 0) || !(V > 0)) return 0; const c = press(w, st, Fz), rate = PI * V / max(1e-4, c.long); return (1 - Math.exp(-PI * tanDelta(m, rate, T))) * c.stored / Fz; }

export const ANGLES = [0, 0.25, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 90].map((d) => d * PI / 180);
/** The whole curve at one load and speed, and what a rider would call it: stiff (side force per radian at small angles, over the load), peak and its angle, slide (sideways, 90 degrees), drop (how much of the peak is lost once it slides), snap (how quickly it is lost past the peak: share of that drop within 1.5 times the peak angle). */
export function curve(w, st, mu, Fz, V, side = 1) {
  const pts = ANGLES.map((a) => sideForce(w, st, mu, Fz, a, V, side)), ys = pts.map((q) => q.muY), ip = ys.indexOf(max(...ys)), peak = ys[ip], slide = ys.at(-1);
  const at = (ang) => { let i = ANGLES.findIndex((a) => a >= ang); if (i <= 0) return ys[max(0, i)]; const f = (ang - ANGLES[i - 1]) / (ANGLES[i] - ANGLES[i - 1]); return ys[i - 1] + f * (ys[i] - ys[i - 1]); };
  return { angles: ANGLES, muY: ys, Mz: pts.map((q) => q.Mz), slid: pts.map((q) => q.slid), hot: pts.map((q) => q.hot), stiff: ys[2] / ANGLES[2], peak, peakAt: ANGLES[ip], slide, drop: 1 - slide / peak, snap: peak > slide ? (peak - at(min(PI / 2, 1.5 * ANGLES[ip]))) / (peak - slide) : 0 };
}
