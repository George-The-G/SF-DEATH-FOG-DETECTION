/* A rider's two feet on a deck: deck.mjs and foot.mjs put together, as a rider asks it and as tables. The deck answers in proportion to the load, so its table holds answers per newton and needs no axis for the rider's weight. */
import { onTrucks, answer, under, feetAt, mountTilt } from './deck.mjs';
import { footOn } from './foot.mjs';
import { tabulate } from './table.mjs';
const { min, PI } = Math;

/** How far the two trucks lean (rad) when the feet lean the deck with these moments (Nm, right positive) and the bushings push back with kF, kR (Nm/rad): deck and bushings settle it between them. */
export function leans(a, [TF, TR], kF, kR) { const K = a.torsion, tf = TF * a.turn[0].to[0] + TR * a.turn[1].to[0], tr = TF * a.turn[0].to[1] + TR * a.turn[1].to[1], det = (kF + K) * (kR + K) - K * K; return [((kR + K) * tf + K * tr) / det, (K * tf + (kF + K) * tr) / det]; }

/** A build and where the feet stand on it (footF, footR in inches, in from the closest bolts). weight N, share on the front foot, mu of the grip tape, toes -1 to the right, 1 to the left. */
export function stance(build, { weight = 890, share = 0.6, mu, toes = -1, fine = 1, feet = true } = {}) {
  const on = onTrucks(build, { fine }), { d } = on, xs = feetAt(d, build.footF ?? 2, build.footR ?? 1), a = answer(on, xs, { toes }), r = under(on, a, xs, weight, share), loads = [weight * share, weight * (1 - share)];
  const out = { d, xs, ...r, torsion: a.torsion, mass: a.mass, spin: a.spin, base: [0, 1].map((k) => mountTilt(d, k) * 180 / PI), to: a.turn.map((q) => q.to), a, on }; if (!feet) return out;
  out.feet = xs.map((x, k) => {
    const f = footOn(d, x, k, { toes, mu }), N = loads[k], toe = f.reach(toes, { N }), heel = f.reach(-toes, { N }), at = (way, cy) => f.carry(0, way, { N, cy }), side = [at(toes, 0), at(-toes, 0)], ends = [f.carry(1, 0, { N }), f.carry(-1, 0, { N })];
    /* toe, heel: how far out he can press. flat: the most side force he holds with even pressure, the weaker way, and moves: how far the foot goes to get there (carry's slip). toeward, heelward: pushing the way he presses, at 0.7 of his reach */
    return { toe, heel, flat: min(side[0]?.hold ?? 0, side[1]?.hold ?? 0), play: side[0]?.play, moves: side[0]?.slip, toeward: at(toes, toes * 0.7 * toe)?.hold ?? 0, heelward: at(-toes, -toes * 0.7 * heel)?.hold ?? 0, ahead: ends[0]?.hold ?? 0, behind: ends[1]?.hold ?? 0, twist: f.twist({ N })?.hold ?? 0 };
  });
  out.lean = [0, 1].map((k) => loads[k] * min(out.feet[k].toe, out.feet[k].heel)); // Nm each foot can lean the deck with, the weaker way
  out.kick = min(...out.feet.map((f, k) => f.flat * loads[k])) * (xs[0] - xs[1]) / weight; // m: turning force both feet pass on by pushing opposite ways, over his weight, while the wheels ask nothing sideways of them
  return out;
}

const FEET = [-4, -1, 1, 2, 4, 7, 10];
/** What the deck does, over where the feet stand. Per newton of weight on a foot, per newton metre of lean from it. F and R at the end of a name: the foot that loads; in front of it, the foot or truck that answers. */
export function deckTable(build, { front = FEET, back = FEET } = {}) {
  const on = onTrucks(build), g = feetAt(on.d, 0, 0), t = tabulate({ model: 'deck under the feet', made: { deck: strip(build), ...trucks(on.d), torsion: Math.round(answer(on, g).torsion), mass: +on.mass.toFixed(3), spin: +on.spin.toFixed(4), mountTilt: [0, 1].map((k) => +mountTilt(on.d, k).toFixed(5)) }, axes: [{ name: 'footF', unit: 'in', values: front }, { name: 'footR', unit: 'in', values: back }],
    units: { sinkFF: 'um/N', sinkRF: 'um/N', sinkFR: 'um/N', sinkRR: 'um/N', steeperFF: 'mrad/kN', steeperRF: 'mrad/kN', steeperFR: 'mrad/kN', steeperRR: 'mrad/kN', loadF: 'share of the front foot\'s weight on the front truck', loadR: 'share of the back foot\'s weight on the front truck', leanF: 'share of the front foot\'s lean on the front truck', leanR: 'share of the back foot\'s lean on the front truck' } },
  (f, r) => { const xs = feetAt(on.d, f, r), a = answer(on, xs), [p, q] = a.down; return { sinkFF: p.sink[0] * 1e6, sinkRF: p.sink[1] * 1e6, sinkFR: q.sink[0] * 1e6, sinkRR: q.sink[1] * 1e6, steeperFF: p.tilt[0] * 1e6, steeperRF: p.tilt[1] * 1e6, steeperFR: q.tilt[0] * 1e6, steeperRR: q.tilt[1] * 1e6, loadF: p.front, loadR: q.front, leanF: a.turn[0].to[0], leanR: a.turn[1].to[0] }; });
  return t;
}
/** What a foot can pass on, over which foot, where it stands and where he presses: -1 as far to the heels as he can, 1 to the toes. toeward, heelward and the rest are limits; slipToe, slipHeel: how far the foot moves to get there. */
export function footTable(build, { places = [-4, -1, 1, 2, 4, 7, 10], press = [-0.8, -0.4, 0, 0.4, 0.8], N = 445, mu } = {}) {
  const { d } = onTrucks(build); let key = '', f = null, reach = null;
  return tabulate({ model: 'foot on the deck', made: { deck: strip(build), ...trucks(d), weight: N, grip: mu ?? 'fresh' }, axes: [{ name: 'foot', unit: '0 front, 1 back', values: [0, 1] }, { name: 'place', unit: 'in', values: places }, { name: 'press', unit: 'of his reach', values: press }], units: { reachToe: 'm', reachHeel: 'm', toeward: 'side force over weight', heelward: 'side force over weight', ahead: 'force over weight', behind: 'force over weight', twist: 'm', slipToe: 'm', slipHeel: 'm', play: 'm' } }, (k, place, p) => {
    if (key !== `${k} ${place}`) { key = `${k} ${place}`; f = footOn(d, feetAt(d, place, place)[k], k, { mu }); reach = [f.reach(1, { N }), f.reach(-1, { N })]; }
    const cy = p > 0 ? -p * reach[1] : -p * reach[0], c = (x, y) => f.carry(x, y, { N, cy }), t = c(0, -1), h = c(0, 1); return { reachToe: reach[1], reachHeel: reach[0], toeward: t?.hold ?? 0, heelward: h?.hold ?? 0, ahead: c(1, 0)?.hold ?? 0, behind: c(-1, 0)?.hold ?? 0, twist: f.twist({ N, cy })?.hold ?? 0, slipToe: t?.slip ?? 0, slipHeel: h?.slip ?? 0, play: Math.min(0.02, t?.play ?? 0.02) };
  });
}
const strip = (b) => Object.fromEntries(['name', 'shape', 'length', 'width', 'wb', 'stiff', 'layup', 'concave', 'contour', 'rocker', 'tilt', 'mount', 'micro', 'flush'].filter((k) => b[k] !== undefined && (k === 'mount' || typeof b[k] !== 'object')).map((k) => [k, b[k]]));
/** The trucks a table was made with: from the mount down to the axle and from the closest bolts out to it, mm, front and rear. */
const trucks = (d) => ({ height: d.height.map((v) => +v.toFixed(2)), reach: d.reach.map((v) => +v.toFixed(2)) });
