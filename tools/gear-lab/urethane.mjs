/* Cast polyurethane as wheels, bushings and pivot cups are made of it: how stiff it is and how much energy it loses, at any rate of working and any temperature.
   Two numbers a maker prints set it: durometer (Shore A) and rebound. A third, `tail`, stands for the formula: of the loss a rebound test sees, the share that grows with speed of working (the foot of the glass transition) against the share that is the same at every speed.
   Each constant says where it is from: [LIT] a published relation, [GUESS] our own estimate. Nothing here is measured on skate urethane.
   Two limits to know before building on it:
   - How fast the urethane relaxes (`tau`) is fitted to the rebound. TG is only used for how that moves with temperature. The two are not checked against each other, and a WLF estimate from TG alone would put tau four decades away.
   - At the slow rates of a bushing or a pivot cup (0.5 to 10 Hz) nearly all the loss is the `flat` part, so damping there is (1 - tail) of what the rebound test shows: it rests on the guess `tail`. A bushing's return to centre, timed, would measure it. */
const { PI, log, pow, sin, cos } = Math;

export const NU = 0.5;            // rubber keeps its volume [LIT]
export const E_GLASS = 1.5e9;     // Pa, glassy polyurethane [LIT, order of magnitude]
export const SPREAD = 0.4;        // how broad the transition is, Cole-Cole exponent [GUESS; 0.3 to 0.5 for filled elastomers]
export const TG = -45;            // C, soft segment of polyether polyurethane [LIT, -40 to -70]
export const T_REF = 23;          // C, where durometer and rebound are tested
export const W_REF = 2 * PI * 150; // rad/s: a rebound ball touches for a few ms [GUESS]
export const HEAT = { rhoC: 2.2e6, lambda: 0.2 }; // J/m3K, W/mK [LIT, typical polyurethane]

/** Young's modulus in Pa from Shore A, Gent's relation [LIT: A. N. Gent, 1958]. 75A is 7.1 MPa, 82A 10.6, 90A 20. */
export const youngOf = (duroA) => { const s = Math.min(98, Math.max(40, duroA)); return 1e6 * 0.0981 * (56 + 7.62336 * s) / (0.137505 * (254 - 2.54 * s)); };
/** Loss tangent a rebound test sees: a ball gives back exp(-pi tan delta) of its height [LIT]. */
export const lossOf = (rebound) => -log(Math.min(0.98, Math.max(0.2, rebound))) / PI;
/** How much faster the urethane relaxes at T than at T_REF, as a factor on frequency (below 1 when warm). WLF with the universal constants [LIT]. */
export function shiftOf(T) { const w = (t) => -17.44 * (t - TG) / (51.6 + t - TG); return pow(10, w(Math.max(TG + 5, T)) - w(T_REF)); }

/** The material: { E0, loss, tail, tau, flat }. duroA and rebound as printed; tail 0..1 [GUESS 0.5]. */
export function urethane({ duroA = 78, rebound = 0.75, tail = 0.5 } = {}) {
  const E0 = youngOf(duroA), loss = lossOf(rebound), dE = E_GLASS - E0, flat = (1 - tail) * loss, c = cos(SPREAD * PI / 2), s = sin(SPREAD * PI / 2);
  const tanAt = (x) => { const xr = 1 + x * c, xi = x * s, d = xr * xr + xi * xi; return (dE * xi / d + E0 * flat) / (E_GLASS - dE * xr / d); };
  let lo = 0, hi = 0.05; for (let k = 0; k < 60; k++) { const x = (lo + hi) / 2; if (tanAt(x) < loss) lo = x; else hi = x; } // (w tau)^spread at the test's rate
  return { duroA, rebound, tail, E0, loss, flat, tau: pow(Math.max(hi, 1e-12), 1 / SPREAD) / W_REF };
}
/** Complex modulus at w rad/s and T C, written into out = [real, imaginary] Pa. */
export function modulus(m, w, T, out) {
  const x = pow(Math.abs(w) * shiftOf(T) * m.tau, SPREAD), xr = 1 + x * cos(SPREAD * PI / 2), xi = x * sin(SPREAD * PI / 2), d = xr * xr + xi * xi, dE = E_GLASS - m.E0;
  out[0] = E_GLASS - dE * xr / d; out[1] = (dE * xi / d + m.E0 * m.flat) * Math.sign(w || 1); return out;
}
/** Loss tangent at w and T. */
export const tanDelta = (m, w, T = T_REF) => { const e = modulus(m, w, T, [0, 0]); return e[1] / e[0]; };
export const shearOf = (m) => m.E0 / (2 * (1 + NU));
