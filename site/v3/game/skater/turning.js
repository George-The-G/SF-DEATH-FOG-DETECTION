/* How tight a board turns with its deck held at a lean, rolling at a speed, with more weight on one foot than on the other. For the Board tab. No DOM, same input gives the same numbers.
     turnAt(build, lb, { lean, v, front }) -> { holds, gives, radius, lean: [front, back], load, g }   gives: 'front' or 'rear', the wheels that let go when it doesn't hold
     mostLean(build, lb, { lean, v, front }) -> the most of that lean (rad) at which it still holds
   It is not a second formula: the ride's own board (board_sim.js) is put on level ground, its deck is held at the lean, and what comes of it is read off. So it can't tell anything else than the ride does with the same lean and load.
   What the weight does there: it loads the trucks unevenly, so their wheels slip unevenly, and each foot twists the deck where it presses, so the truck under more weight leans a little further.
   The wheels stay cold and their skin, if new, whole.
   What he does himself while riding (moving his weight, letting go when it gets too much) is not in it: here the lean and the weight stay as they are set. */
import { createBoardSim } from './board_sim.js';
import { specOf, feetOf, STOCK_LB } from './workshop.js';

const LB = 0.45359237, G = 9.81, FLAT = { y: () => 0, slope: () => 0 };
const HOLD = { stiff: 3000, damp: 400, learn: 0.1 }; // Nm/rad, Nm s/rad, and the share of what is missing that is added each tick: firm enough to hold any deck at a lean, no part of a rider
const STEP = 0.5 * 0.017453292519943295; // rad
const ROLLS = { secs: 4, look: 45, still: 1, slid: 0.35, calm: 0.03 }; // how long it rolls, ticks looked at in the end, the slowest it can be tried at (m/s), rad of sliding from which it has let go, and how much the turn may still change to count as steady

/** The share of his weight (0 to 1) that the front truck carries when `front` of it stands on the front foot: by where the feet stand between the axles. A foot over a truck puts all it carries on that one, one in the middle half. */
export function loadOf(build, hw, front = 0.5) {
  const { half, mid } = feetOf(build); return (mid + (2 * front - 1) * half + hw.lr) / hw.wheelbaseAxle; // m along the deck, from the middle between the closest bolts, where the ride counts from
}

/** The turn is told for cold wheels: held for seconds, a hard one warms them and would never come to rest. */
function cold({ s, used }) { used.fill(0, 0, 8); s.tFL = s.tFR = s.tRL = s.tRR = s.cFL = s.cFR = s.cRL = s.cRR = 0; }

/** lean: rad of the deck, to the right. v: m/s; slower than walking is as good as standing. front: the share of his weight on the front foot. */
function rolled(build, lb = STOCK_LB, { lean, v = 0, front = 0.5 }) {
  const sim = createBoardSim(FLAT, specOf(build, lb)), { hw, s } = sim, m = lb * LB, load = loadOf(build, hw, front), V = Math.max(ROLLS.still, v), seen = [];
  const w = { riderMass: m, legForceN: m * G, xCop: load * hw.wheelbaseAxle - hw.lr, footRollDamp: HOLD.damp, cda: 0.13, pushAx: 0, footRollTorqueF: 0, footRollTorqueR: 0 };
  sim.place(0, 0, 0, V); let push = 0, holds = true;
  for (let k = 0, n = ROLLS.secs * 60; k < n; k++) {
    const ease = Math.min(1, k / 60), off = lean * ease - s.tilt, now = Math.sqrt(s.vx * s.vx + s.vz * s.vz); push += off * HOLD.stiff * HOLD.learn; const T = push + off * HOLD.stiff;
    w.footRollTorqueF = T * load; w.footRollTorqueR = T * (1 - load); w.pushAx = (V - now) * 20; sim.step(w); cold(sim);
    if (Math.abs(s.slide) > ROLLS.slid && V > 1.5) { holds = false; break; } if (k >= n - ROLLS.look) seen.push(s.r / Math.max(0.1, now));
  }
  const bend = seen.reduce((a, q) => a + q, 0) / Math.max(1, seen.length), uF = (s.uFL + s.uFR) / 2, uR = (s.uRL + s.uRR) / 2; const most = Math.max(uF, uR); if (most > 1) holds = false; // past what its wheels can hold: it drifts
  if (holds && (bend * lean <= 0 || Math.max(...seen) - Math.min(...seen) > ROLLS.calm * Math.abs(bend))) holds = false;
  return { holds, most, gives: uF > uR ? 'front' : 'rear', radius: holds ? Math.abs(1 / bend) : Infinity, lean: [s.phiF, s.phiR], load, g: holds ? V * V * Math.abs(bend) / G : 0 };
}
/* near its limit a board drifts a little and leans on: from there more lean turns it wider, and that counts as let go */
export function turnAt(build, lb, how) {
  const r = rolled(build, lb, how); if (r.holds && r.most > 0.5) for (const k of [0.9, 0.8, 0.7, 0.6, 0.5]) if (!(rolled(build, lb, { ...how, lean: how.lean * k }).radius > r.radius)) { r.holds = false; r.radius = Infinity; r.g = 0; break; }
  if (r.holds) r.gives = ''; return r;
}
/* up in steps of half a degree, no wider: between two of them the turn could begin to widen unseen. Then a tenth at a time, and what comes out is asked of turnAt itself */
export function mostLean(build, lb, { lean, v = 0, front = 0.5 }) {
  let at = 0, tight = Infinity; for (const step of [STEP, STEP / 5]) for (let q = at + step; q < lean + 1e-9; q += step) { const r = rolled(build, lb, { lean: q, v, front }); if (!r.holds || r.radius >= tight) break; at = q; tight = r.radius; }
  while (at > STEP / 5 && !turnAt(build, lb, { lean: at, v, front }).holds) at -= STEP / 5; return at;
}
