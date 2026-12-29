/* Friction of urethane sliding on a rough road, from the road's texture and the urethane's stiffness and loss. Persson's theory of rubber friction [LIT: B. N. J. Persson, J. Chem. Phys. 115, 3840 (2001); with heating, arXiv:cond-mat/0605273; adhesive part, Lorenz et al., J. Chem. Phys. 142, 194701 (2015)].
   Two parts. Hysteresis: the road's bumps, from a centimetre down to a micrometre, knead the surface, and what the urethane loses in being kneaded is drag. Adhesion: where urethane really touches stone it has to be sheared off.
   Sliding heats the spots that touch ("flash" temperature), which moves the urethane away from its lossy range: that is why friction falls as a slide gets faster. */
import { modulus, NU, HEAT } from './urethane.mjs';
const { PI, sqrt, exp, log, pow, cos, abs } = Math;

/** A road: rms height (m), the longest wavelength that counts (m), Hurst exponent, how clean. Values typical of asphalt in Persson's tire papers [LIT]; `clean` scales the adhesion for dust and damp, 1 on the reference asphalt [GUESS]. */
export const ROADS = {
  asphalt: { hrms: 0.3e-3, long: 6e-3, H: 0.8, clean: 1, T: 20 },
  smooth: { hrms: 0.12e-3, long: 4e-3, H: 0.85, clean: 1.1, T: 20 },  // worn, polished street or a parking garage
  rough: { hrms: 0.6e-3, long: 10e-3, H: 0.75, clean: 0.9, T: 20 },   // chip seal
};
const SLOPE = 1.3;              // texture finer than where the rms slope reaches this does not count [LIT, Persson's cut-off]
/* Shearing the touching area off: a part that is always there (`base`, Pa) and a part that grows with what the urethane loses when it is worked at the rate of molecules being dragged over stone, sliding speed over `reach` [LIT: K. A. Grosch, Proc. R. Soc. A 274, 21 (1963): the adhesion peak sits where v / 6 nm meets the loss peak].
   `base` and `perLoss` are the two numbers the whole bench is calibrated with (calibrate.mjs): no measurement of skate urethane on a road gives them. */
export const SHEAR = { base: 1.03e7, perLoss: 1.2, reach: 6e-9, spot: 523e-6 }; // spot: m, size of a touching spot, which sets how hot it gets while it slides [GUESS, calibrated]
/* Hot urethane smears: the film that touches loses its strength between these two temperatures (the "thane" a slide leaves on the road) [GUESS; cast polyurethane is rated to about 80 to 110 C and breaks down near 200]. */
export const SMEAR = { from: 80, to: 200 };
export const firm = (T) => Math.min(1, Math.max(0, (SMEAR.to - T) / (SMEAR.to - SMEAR.from)));
/* Heat made where urethane slides on stone flows into both. Stone takes it up about three times as readily [LIT: heat partition by thermal effusivity, Blok 1937, Jaeger 1942; asphalt and stone 2400 kg/m3, 900 J/kgK, 2 W/mK]. */
export const ROAD_HEAT = { rhoC: 2.16e6, lambda: 2 };
const soak = (h) => sqrt(PI * h.rhoC * h.lambda), TO_ROAD = soak(ROAD_HEAT) / (soak(ROAD_HEAT) + soak(HEAT));
const NQ = 48, NPHI = 12;

const erf = (x) => { const t = 1 / (1 + 0.3275911 * abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x); return x < 0 ? -y : y; };

/** The road's texture as a list of wave numbers with weights: q (1/m) and q^3 C(q) dq, cut where the slope criterion says. */
function spectrum(road) {
  const q0 = 2 * PI / road.long, C0 = road.H / PI * road.hrms * road.hrms / (q0 * q0), slope2 = (q) => 2 * PI * C0 * q0 ** (2 * road.H + 2) * (q ** (2 - 2 * road.H) - q0 ** (2 - 2 * road.H)) / (2 - 2 * road.H);
  let q1 = q0 * 10; while (slope2(q1) < SLOPE * SLOPE && q1 < 1e9) q1 *= 1.2;
  const qs = [], ws = [], step = log(q1 / q0) / NQ; for (let i = 0; i < NQ; i++) { const q = q0 * exp((i + 0.5) * step); qs.push(q); ws.push(q * q * q * C0 * pow(q / q0, -2 * (road.H + 1)) * q * step); }
  return { qs, ws, q1 };
}
const PHI = Array.from({ length: NPHI }, (_, i) => cos((i + 0.5) * PI / 2 / NPHI));

/** Friction at one state. m: urethane; p: pressure over the patch there (Pa); v: sliding speed (m/s); T0: temperature of the running surface (C). Returns { mu, hyst, adh, area (share that really touches), flash (C above T0) }. */
export function frictionAt(m, road, p, v, T0 = road.T, spec = spectrum(road)) {
  const e = [0, 0], k = 1 / ((1 - NU * NU) * p), top = Math.max(0, SMEAR.to - T0 + 20);
  const at = (dT) => {
    const T = T0 + dT; let G = 0, hyst = 0;
    for (let i = 0; i < NQ; i++) {
      const q = spec.qs[i]; let abs2 = 0, im = 0;
      for (const c of PHI) { modulus(m, q * v * c, T, e); abs2 += (e[0] * e[0] + e[1] * e[1]) * k * k; im += c * e[1] * k; }
      G += 0.125 * spec.ws[i] * abs2 * (2 * PI / NPHI); // the bumps down to this size, against the pressure
      hyst += 0.5 * spec.ws[i] * erf(1 / (2 * sqrt(G))) * im * (2 * PI / NPHI);
    }
    const area = erf(1 / (2 * sqrt(G))), adh = road.clean * firm(T) * (SHEAR.base + SHEAR.perLoss * modulus(m, 2 * PI * Math.max(1e-9, v) / SHEAR.reach, T, e)[1]) * area / p, mu = hyst + adh;
    // a spot is heated for as long as it takes to slide its own length
    return { mu, hyst, adh, area, flash: dT, makes: (1 - TO_ROAD) * 2 * mu * (p / area) * sqrt(v * SHEAR.spot) / sqrt(PI * HEAT.rhoC * HEAT.lambda) };
  };
  let lo = 0, hi = top, out = at(0); if (out.makes < 0.2 || !top) return out;
  for (let it = 0; it < 11; it++) { const mid = (lo + hi) / 2; out = at(mid); if (out.makes > mid) lo = mid; else hi = mid; } // the heat it makes at the heat it has: hotter grips less, so there is one answer
  return out;
}

const PS = Array.from({ length: 9 }, (_, i) => 0.04e6 * pow(4e6 / 0.04e6, i / 8)), VS = Array.from({ length: 28 }, (_, i) => 1e-4 * pow(40 / 1e-4, i / 27)), TS = [0, 20, 40, 60, 80, 100, 125, 150, 180, 220];
/** A table of friction over pressure, sliding speed and surface temperature for one urethane on one road, and its reader: mu(p, v, T). Also .stick(p, T): the most it holds before it slides (the top of the curve at creeping speeds). */
export function frictionTable(m, road) {
  const spec = spectrum(road), t = TS.map((T) => PS.map((p) => VS.map((v) => frictionAt(m, road, p, v, T, spec).mu))), lp0 = log(PS[0]), dlp = log(PS[1] / PS[0]), lv0 = log(VS[0]), dlv = log(VS[1] / VS[0]);
  const stickAt = t.map((tp) => tp.map((row) => Math.max(...row.filter((_, j) => VS[j] <= 0.05))));
  const atT = (T) => { let k = 0; while (k < TS.length - 2 && T > TS[k + 1]) k++; return [k, Math.min(1, Math.max(0, (T - TS[k]) / (TS[k + 1] - TS[k])))]; };
  const atP = (p) => { const x = Math.min(PS.length - 1.001, Math.max(0, (log(Math.max(p, 1)) - lp0) / dlp)), i = x | 0; return [i, x - i]; };
  const flat = (tp, i, a, j, b) => (tp[i][j] * (1 - b) + tp[i][j + 1] * b) * (1 - a) + (tp[i + 1][j] * (1 - b) + tp[i + 1][j + 1] * b) * a;
  const mu = (p, v, T = road.T) => { const [k, c] = atT(T), [i, a] = atP(p), y = Math.min(VS.length - 1.001, Math.max(0, (log(Math.max(v, 1e-9)) - lv0) / dlv)), j = y | 0, b = y - j; return flat(t[k], i, a, j, b) * (1 - c) + flat(t[k + 1], i, a, j, b) * c; };
  mu.stick = (p, T = road.T) => { const [k, c] = atT(T), [i, a] = atP(p); return (stickAt[k][i] * (1 - a) + stickAt[k][i + 1] * a) * (1 - c) + (stickAt[k + 1][i] * (1 - a) + stickAt[k + 1][i + 1] * a) * c; };
  mu.table = t; mu.axes = { p: PS, v: VS, T: TS }; mu.road = road; return mu;
}
