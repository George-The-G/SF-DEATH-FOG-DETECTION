/* The wood of an own board as it is drawn under him: how his deck runs from nose to tail (rocker, camber, drop, flush mount) and how it gives under his feet, from the ride's own flex (skater/deck_ride.js). Drawing only, nothing rides by it. No DOM, no three.js.
     const W = woodOf(build, ride, hw)   once for a board; null when it is straight and stiff. ride: deckShape() of deck_ride.js
     drawnSag(W, z)                      m his feet are drawn down when the ride says z
     upAt(W, sag, x)                     how high the middle of the deck is at x (m ahead of the middle between the trucks), over a straight deck
   The wood hangs between the trucks like a beam with half his weight on each foot, the same one springOf() works with, and past the trucks its ends come up. A drawn deck stands at one height over the road, a real one at its own (75 to 98 mm): `scale`
   makes up for that, so that the drawn deck meets the road when the ride says it does. */
import { deckLine } from '../skater/deck_line.js';

const N = 96, FAR = 0.56, STEP = (2 * FAR) / N, UNDER = 0.087; // m to both sides of the middle; UNDER: m from the road to the underside of a straight drawn deck (kit.js)
/** m the beam is down at x, for 1 m under his feet. L: between the trucks; a: from a truck to the foot beside it. */
export function hangs(x, L, a) {
  const u = L / 2 - Math.abs(x), k = 6 / (a * a * (3 * L - 4 * a)); if (u < 0) return u * k * a * (L - a) / 2;
  return u <= a ? k * u * (3 * a * (L - a) - u * u) / 6 : k * a * (3 * u * (L - u) - a * a) / 6;
}
export function woodOf(build, ride, hw) {
  const line = deckLine(build), flat = !build.rocker && !build.micro && !build.flush, soft = ride.spring; if (flat && !soft) return null;
  const L = build.wb * 0.0254 + 0.054, half = (ride.x[0] - ride.x[1]) / 2, a = Math.max(0.03, L / 2 - half), rest = new Float32Array(N + 1), give = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) { const x = i * STEP - FAR; rest[i] = (line.at(x * 1000) - (build.flush || 0)) / 1000; give[i] = soft ? hangs(x, L, a) : 0; }
  const room = 0.5 * (hw.front.deckHeightAtTruck + hw.rear.deckHeightAtTruck) + (ride.mid || 0); return { rest, give, scale: Math.min(1.5, Math.max(0.7, (UNDER + (ride.mid || 0)) / Math.max(0.02, room))) };
}
export const drawnSag = (W, z) => W.scale * z;
export function upAt(W, sag, x) { const v = Math.min(N - 1e-6, Math.max(0, (x + FAR) / STEP)), i = v | 0, f = v - i; return (W.rest[i] + (W.rest[i + 1] - W.rest[i]) * f) - sag * (W.give[i] + (W.give[i + 1] - W.give[i]) * f); }
