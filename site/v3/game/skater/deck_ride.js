/* What a deck's shape and the weights under it do to the ride, for a board from the workshop. A ready-made board has no `deck.ride` and rides as it always did.
     deckShape(build)             from the page's build to what is needed here, SI (specOf in workshop.js puts it into the board as `deck.ride`)
     deckRide(spec, front, rear)  once when a board is mounted (hardware.js): stands both trucks as steep as the loaded deck lets them and returns the rest, which board_sim.js and biomech.js ask every tick
   What is in it:
     feet     Rocker, camber and micro drop: how high the wood stands under each foot (deck_line.js). The lower a foot, the shorter the arm over which its weight tips the deck and a turn stands it up. Which truck feels which foot goes by where he stands, and changes as he shifts his weight.
     sag      The loaded deck bends, and that tips both baseplates steeper: more for a soft, flat, long deck, more the harder he presses (a compression, a hard turn). Table by tools/gear-lab/deck.mjs.
     twist    A soft, long, narrow deck lets the trucks lean apart: `twistOf`, which board_sim.js takes as `deck.torsionStiff`.
     flex     A deck that gives along its length is a spring under his feet: a turn loads it, and coming out of the turn it lifts him and makes him light. While it is down his feet stand lower (camber starts them higher) and both trucks steeper. `springOf`, `FLEX`. Camber doesn't make the spring any stronger, a beam gives back the same from any shape. But an arched deck stands flat under him where a flat one hangs through already, and he works it further: `arch`; the spring itself moves in biomech.js.
     bottom   A deck pressed far enough down touches the road between the trucks: `roomOf`. From there the road holds part of him up: the deck hardly gives any more, the wheels lose that weight, and the wood drags. Camber, high trucks and big wheels leave more room; rocker, a drop, a flush mount and a lean leave less.
     hold     Concave and contour: how much side force a shoe can pass on (tools/gear-lab/foot.mjs). In a slide most of that is used up by the braking, and what is left turns the board. So shape counts most when the slide is hard and his feet are light.
     weights  Under the deck, and the longer end of a deck with one kick: more to swing round, more load on that end's wheels, and in a slide that end is pulled ahead. Measured against tools/gear-lab/mass.mjs.
   Left out: feet that slip off, a foot that needs to move to find the rail, how the deck swings, the push of a rocker's ends against the feet along the board (nothing in the ride lets a foot slip that way).
   Everything rests on the models' guesses (tools/gear-lab/DECK.md, MASS.md); nothing was measured on a real deck. No DOM, deterministic. */
import { cos, sin, PI, clamp } from '../core/dmath.js';
import { deckLine } from './deck_line.js';
import TABLE from './deck_ride_table.js';

const MM = 0.001, G = 9.81, DEG = PI / 180;
/** Ball and heel along the board from the middle of each foot (m), front foot at 50 degrees and back foot at 88, and how much of his weight the ball has: SOLE and ANGLES in tools/gear-lab/deck.mjs. */
const FOOT = [50, 88].map((a) => [0.062 * cos(a * DEG), -0.098 * cos(a * DEG)]), BALL = 0.098 / 0.16;
const LEAST = 0.03;      // m: turning force over weight that feet pass on even when they are about to slide [ASSUMED]
/** The most side force over weight that braking takes from the feet [ASSUMED]. With hardly any weight on them the sum would leave nothing at all, but then the board slips out from under him, which is what he lightens his feet for; the ride has no such slip. */
export const TAKEN = { most: 0.7 };
const PLATE = 0.08;      // m across, a weight under the deck

// @sec: the tables
const AX = TABLE.axes, STEP = AX.map((_, k) => AX.slice(k + 1).reduce((n, a) => n * a.length, 1));
const place = (a, v) => { let i = 0; while (i < a.length - 2 && v > a[i + 1]) i++; return [i, clamp((v - a[i]) / (a[i + 1] - a[i]), 0, 1)]; };
/** Radians steeper per newton: foot 0 front, 1 back, standing `at` m from the middle; truck 0 front, 1 rear. Straight between the table's points, held at its edges. */
export function sagOf({ stiff, wb, concave, width }, foot, at, truck) {
  const p = [stiff, wb, concave, width, at].map((v, k) => place(AX[k], v)); let sum = 0;
  for (let c = 0; c < 32; c++) { let w = 1, n = 0; for (let k = 0; k < 5; k++) { const up = (c >> k) & 1; w *= up ? p[k][1] : 1 - p[k][1]; n += (p[k][0] + up) * STEP[k]; } if (w) sum += w * TABLE.sag[4 * n + 2 * foot + truck]; }
  return sum * 1e-6;
}
/** N m per radian between the trucks: plain maple at 0 %, more carbon cloth above. Fitted to stance.mjs in tools/gear-lab, within 5 % for wheelbases of 17 to 26 in and widths of 8 to 10.5; concave changes it by 2 % and is left out. Nothing measured on a real deck; the cloth is a guess. */
export const twistOf = ({ stiff, wb, width }) => { const s = stiff / 100; return (0.2 + 0.8 * width / 9.25) * 21 / wb * (104 + s * (1680 + 665 * s)); };
/** How a flexy deck gives. `loss`: how much of its swing the wood eats, as a share of the most it could. `legs`: on it he holds his knees this many times as firm in a carve, or they would take up what the deck gives back, and `calm`: with this much of their damping; both all there from `full` m of give under his feet. `work`: he plays with it, as people pump: between two turns he sinks up to that many m, and through the turn he rises with the deck, highest as it ends. `cross`: rad/s his lean goes over at from which he does, and over how much more all of it; `early`: how much more of it while the old turn still ends than when the next begins (his legs take a moment, and only so he is up when the turn pulls hardest); between `until` m/s he stops doing that and just stands. `scrape`: friction of the wood on the road once the deck bottoms out [ASSUMED]. `arch`: that much more of `work` on a deck whose camber stands just flat under his weight, that much less on one that rocker lets hang through twice as far as a flat one. Riders say so (a flat deck "is not pre-loaded, there will be way less rebound"), how much is a guess. Nothing measured [ASSUMED]. */
export const FLEX = { loss: 0.08, legs: 2, calm: 0.55, full: 0.01, work: 0.075, cross: [0.1, 1.1], early: 0.5, until: [8, 15], arch: 0.8, scrape: 0.4 };
/** build.flex says how far (mm) 200 lb standing right in the middle presses the deck down. From that, as a beam on two trucks with half his weight on each foot: N per m under his feet, and how much both ends tip per m that his feet go down. arch: m of camber, returned as the weight (N) that presses it just flat. over: how much further its middle goes down than his feet. stop: N per m with which the road holds the middle up once it touches, by how much further it would hang without the road. null: no more give than `sag` has. */
export function springOf({ flex, wb }, half, arch = 0) {
  if (!flex) return null; const L = wb * 0.0254 + 0.054, a = Math.max(0.03, L / 2 - half), EI = 200 * 0.45359237 * G * L * L * L / (48 * flex * MM);
  const k = 12 * EI / (a * a * (3 * L - 4 * a)), hang = a * (3 * L * L - 4 * a * a) / (48 * EI), over = hang * k; // hang: m per N on his feet
  return { k, over, stop: 1 / Math.max(1e-9, L * L * L / (48 * EI) - over * hang), tip: 3 * (L - a) / (a * (3 * L - 4 * a)), arch: arch / hang };
}
/** m the wood stands higher under him than at the trucks, by its rocker or camber alone: + is camber. */
function archOf(b, mid) { if (!b.rocker) return 0; const line = deckLine({ ...b, micro: 0, flush: 0 }), end = b.wb * 0.0127; return (line.at(mid / MM) - (line.at(end / MM) + line.at(-end / MM)) / 2) * MM; }
/** m from the deck's underside to the road in the middle between the trucks, nobody on it, and what a lean of the deck takes from that: its low edge comes down, less what the concave lifts it. */
export const roomOf = (room, half, concave, phi) => room - Math.max(0, half * Math.abs(sin(phi)) - concave);
const along = (row, v) => { const [i, f] = place(TABLE.concave, v); return row[i] + (row[i + 1] - row[i]) * f; };
/** What foot k passes on over the weight on it: { hold: sideways, twist: turning on the spot, m }. */
export const holdOf = (contour, concave, k) => ({ hold: along(TABLE.hold[contour][k], concave), twist: along(TABLE.twist[contour][k], concave) });

// @sec: from the page's build
/** feet: { half, mid } (m), where he stands. ends: how far the wood reaches from the closest bolts, { nose, tail } (mm). weights: as weightsOf in workshop.js gives them. */
export function deckShape(b, { feet, ends, weights, lb }) {
  const line = deckLine(b), inch = 0.0254, x = [feet.mid + feet.half, feet.mid - feet.half], high = (at) => line.at(at / MM) * MM - b.flush * MM;
  return {
    x, high: x.map((v, k) => BALL * high(v + FOOT[k][0]) + (1 - BALL) * high(v + FOOT[k][1])), // m: the wood under each foot, over a deck without rocker, drop and flush mount
    sag: { stiff: b.stiff, wb: b.wb, concave: b.concave, width: b.width }, contour: b.contour, mid: high(0), half: b.width * inch / 2, spring: springOf(b, feet.half, archOf(b, feet.mid)), off: (ends.nose - ends.tail) / 2 * MM, // off: m its middle is ahead of the middle between the trucks
    weights: weights.map((w) => { const at = (b.wb / 2 - w.behind) * inch; return { kg: w.lb * lb, x: at, high: high(at) - w.below * MM }; }), // high: as for the feet, but from the underside of the deck
  };
}

// @sec: mounted
export function deckRide(spec, front, rear) {
  const q = spec.deck.ride; if (!q) return null;
  const { x, high, weights } = q, inner = spec.deck.wheelbaseInner / 2, lf = inner + front.dxAxle, lr = inner + rear.dxAxle, wb = lf + lr, on = (at) => (at + lr) / wb, load = (spec.riderMass ?? 75) * G, trucks = [front, rear];
  /* sag: standing, both trucks get steeper once; in the ride only what the load differs from that is added */
  const c = [0, 1].map((k) => [0, 1].map((t) => sagOf(q.sag, k, Math.abs(x[k]), t))), stood = clamp(-x[1] / (x[0] - x[1]), 0, 1), still = [0, 1].map((t) => load * (stood * c[0][t] + (1 - stood) * c[1][t]));
  const lean = (o, t, by) => { const a = t.theta + by, s = sin(a), k = cos(a); o.theta = a; o.sinTheta = s; o.cosTheta = k; o.tanTheta = s / Math.max(0.05, k); return o; };
  trucks.forEach((t, k) => lean(t, { theta: t.theta }, still[k]));
  let live = null; // copies, made on the first tick, when the mounted trucks are whole
  const mean = (high[0] + high[1]) / 2, d = [high[0] - mean, high[1] - mean], w = x.map(on);
  const kg = weights.reduce((n, p) => n + p.kg, 0), off = spec.deck.mass * q.off, turn = off + weights.reduce((n, p) => n + p.kg * p.x, 0);
  /* a weight's middle over the line the deck leans about, at its place along the board */
  const arm = (p) => { const s = clamp(on(p.x), 0, 1), of = (t) => t.rideHeight - t.rake / Math.max(0.25, t.cosTheta); return s * of(front) + (1 - s) * of(rear) + p.high; };
  const tip = [0, 0]; for (const p of weights) { const s = on(p.x), a = arm(p); trucks.forEach((t, k) => { tip[k] += p.kg * (k ? 1 - s : s) * a; }); }
  const share = [weights.reduce((n, p) => n + p.kg * on(p.x), 0), weights.reduce((n, p) => n + p.kg * (1 - on(p.x)), 0)];
  const foot = [0, 1].map((k) => holdOf(q.contour, q.sag.concave, k)), now = { front, rear, armF: 0, armR: 0, onFront: 0, pull: 0, tipF: tip[0], tipR: tip[1], shareF: share[0], shareR: share[1] }, cap = [0, 0];
  const room = 0.5 * (front.deckHeightAtTruck + rear.deckHeightAtTruck) + (q.mid || 0);
  return {
    /** m left for the middle of the deck to go down, leaning by phi (rad). */ room: (phi) => roomOf(room, q.half, q.sag.concave * MM, phi), /** N the road holds the deck's middle up with, set like `bent`. */ road: 0,
    spring: q.spring, /** m his feet are down now, set by biomech.js every tick */ bent: 0, kg, spin: spec.deck.mass * q.off * q.off + weights.reduce((n, p) => n + p.kg * (p.x * p.x + 0.0014), 0), roll: weights.reduce((n, p) => n + p.kg * (arm(p) * arm(p) + PLATE * PLATE / 12), 0), steeper: still, foot,
    /** For this tick: his weight `N` (N) standing at xCop, `bears` g. front, rear: the trucks as steep as they are now. armF, armR: m to add to their lever arms. onFront: N more on the front wheels than if board and weights had their weight under him. pull: kg m, the same as a lever for the side force in a slide.
        tipF, tipR, shareF, shareR: the added weights' own arms (kg m) and kg on each truck. The same object every time. */
    tick(N, xCop, bears) {
      const p = clamp((xCop - x[1]) / (x[0] - x[1]), 0.04, 0.96), nF = N * p, nR = N - nF;
      if (!live) { live = trucks.map((t) => ({ ...t })); now.front = live[0]; now.rear = live[1]; }
      for (let t = 0; t < 2; t++) lean(live[t], trucks[t], nF * c[0][t] + nR * c[1][t] - still[t] + (q.spring ? q.spring.tip * this.bent : 0));
      const most = Math.max(d[0], d[1]), f = p * w[0], r = (1 - p) * w[1];
      now.armF = d[0] === d[1] ? 0 : clamp((f * d[0] + r * d[1]) / Math.max(0.1, f + r), -most, most);
      now.armR = d[0] === d[1] ? 0 : clamp(((p - f) * d[0] + (1 - p - r) * d[1]) / Math.max(0.1, 1 - f - r), -most, most);
      if (q.spring) { now.armF -= this.bent; now.armR -= this.bent; } // his feet are that much lower
      now.pull = turn - kg * xCop; now.onFront = bears * G * now.pull / wb; return now;
    },
    /** The most his feet can turn the board, Nm: [nose to the left, to the right]. nF, nR: N on the foot nearer the nose and the other. side: N with which the board pushes him to the right already. */
    turns(nF, nR, side) {
      const N = Math.max(1, nF + nR), u = clamp(side / N, -TAKEN.most, TAKEN.most), span = x[0] - x[1], a = Math.abs(u), spin = foot[0].twist * nF * Math.max(0, 1 - a / foot[0].hold) + foot[1].twist * nR * Math.max(0, 1 - a / foot[1].hold);
      for (let way = 0; way < 2; way++) { const s = way ? 1 : -1; /* to turn the nose right the front foot pushes the board right, so the board pushes that foot left */
        const F = Math.max(0, foot[0].hold + s * u) * nF, R = Math.max(0, foot[1].hold - s * u) * nR; cap[way] = Math.max(LEAST * N, span * Math.min(F, R) + spin); }
      return cap;
    },
  };
}
