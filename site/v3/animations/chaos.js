/* How calm a moment is: push him from every side right then, let him ride on with the same thumb, and see how far each push takes him from the ride without it. A calm moment swallows a push, a chaotic one makes it grow.
   George, 2027-01-02: shoves in several directions at each point in time, to find the path with the least chaos through a slide. For trying things; nothing of it is in the game. tools/play/calm.mjs rides it.
     body     player2.js createBody(); its save() and load() make the forks
     asks     what the thumb asked for, one a tick: what body.step takes
   Chaos is in degrees: how far he is off the other ride half a second and more after a push, his lean both ways, the board's angle and his heading together. */
const DEG = 180 / Math.PI;
export const PROBE = { ways: 8, push: 30, twist: 1, ahead: 48, from: 30 }; // directions around him; kg m/s, a firm nudge; rad/s the board is turned by, once each way; ticks each fork rides; and from which on it is measured
/** What is thrown at him: pushes at his middle from all around (0 from behind, then to his right), then the board twisted both ways. */
export const NAMES = ['from behind', 'from behind left', 'from the left', 'from ahead left', 'from ahead', 'from ahead right', 'from the right', 'from behind right', 'board twisted right', 'board twisted left'];
const where = (o, b) => { const s = b.sim.s, r = b.sim.bio.s; o[0] = s.slide; o[1] = r.thetaLat; o[2] = r.thetaLon; o[3] = s.h; return o; }, turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Rides the fork and gives back where he was, tick by tick, into `way`; true if he went past catching himself. */
function fork(body, asks, at, n, way, K = null) {
  let lost = 0, fell = false; for (let i = 0; i < n; i++) { if (K) K.tick(body, 1 / 60); body.step(asks(at + i), {}, () => {}); where(way[i], body); const r = body.sim.bio.s; lost = Math.max(Math.abs(r.tipLat), Math.abs(r.tipLon)) > 1 && body.sim.s.speed > 4 ? lost + 1 : 0; if (lost > 12) fell = true; } return fell;
}
/** How hard he is to tip right now (body.sim.bio.heavy) is worked out each tick and is no part of a save, so it has to go back by hand when he does. */
export const again = (body, was, heavy) => { body.load(was); Object.assign(body.sim.bio.heavy, heavy); };
const lists = () => Array.from({ length: PROBE.ahead }, () => [0, 0, 0, 0]), A = lists(), B = lists();
/** asks(tick) -> input. weigh: how much each direction counts, in the order of NAMES; all alike without it. Leaves the body as it was. -> { chaos: mean over all directions, worst, way: number of the worst, each: [...], falls: of how many he would fall } */
export function probe(body, asks, at, weigh = null) {
  const was = body.save(), heavy = [...body.sim.bio.heavy], n = PROBE.ahead, each = []; let falls = 0; const base = fork(body, asks, at, n, A); // the ride without a push
  for (let k = 0; k < PROBE.ways + 2; k++) {
    again(body, was, heavy); const s = body.sim.s, r = body.sim.bio.s, m = body.sim.bio.cfg.mass;
    if (k < PROBE.ways) { const a = 2 * Math.PI * k / PROBE.ways, h = Math.max(0.42, r.hCom), I = body.sim.bio.heavy, old = 1.08 * m * h * h, v = PROBE.push * h; r.thetaLonV += v * Math.cos(a) / (I?.[1] || old); r.thetaLatV += v * Math.sin(a) / (I?.[0] || old); } else s.r += k === PROBE.ways ? PROBE.twist : -PROBE.twist;
    if (fork(body, asks, at, n, B) && !base) falls++;
    let sum = 0; for (let i = PROBE.from; i < n; i++) { let q = 0; for (let j = 0; j < 4; j++) q += turn(B[i][j] - A[i][j]) ** 2; sum += Math.sqrt(q); } each.push(sum / (n - PROBE.from) * DEG);
  }
  again(body, was, heavy); const worst = Math.max(...each); return { chaos: weigh ? each.reduce((a, b, k) => a + b * weigh[k], 0) / weigh.reduce((a, b) => a + b, 0) : each.reduce((a, b) => a + b, 0) / each.length, worst, way: each.indexOf(worst), each, falls, base };
}
/** How much each direction counts for a slide to the right, in the order of NAMES, if he is to brace for what really comes: how often he meets a cause (OFTEN in knocks.js) times how hard it throws him from there, measured by
    tools/play/likely.mjs; a tenth is shared out evenly, so that he is never open from any side. */
export const LIKELY = [0.254, 0.046, 0.03, 0.017, 0.048, 0.03, 0.025, 0.028, 0.189, 0.331];
/** The same for a slide to either side: way +1 right, -1 left. */
export const likely = (way) => (way > 0 ? LIKELY : LIKELY.map((_, k) => LIKELY[k < 8 ? (8 - k) % 8 : 17 - k]));
/** The same with real causes instead of pushes (knocks.js): each rides with him from this moment on. K: createKnocks() of the road he is on; causes: [[kind, how, weight]]. -> { chaos, each, falls, base } */
export function meet(body, asks, at, K, causes) {
  const was = body.save(), heavy = [...body.sim.bio.heavy], n = PROBE.ahead, each = []; let falls = 0, all = 0, sum = 0; K.clear(); const base = fork(body, asks, at, n, A);
  for (const [kind, how, weight] of causes) {
    again(body, was, heavy); K.clear(); K.begin(kind, body, how); if (fork(body, asks, at, n, B, K) && !base) falls++;
    let off = 0; for (let i = PROBE.from; i < n; i++) { let q = 0; for (let j = 0; j < 4; j++) q += turn(B[i][j] - A[i][j]) ** 2; off += Math.sqrt(q); } off *= DEG / (n - PROBE.from); each.push(off); sum += off * weight; all += weight;
  }
  K.clear(); again(body, was, heavy); return { chaos: sum / all, each, falls, base };
}
/** How else he carries himself, chosen anew every SEG ticks: [how much taller he wants to be, of his whole range; how much further he winds his chest on into the slide (+) or back against it; how much further he leans into it, of a full thumb; how far he goes over the front foot (+) or the back one; how much further out to the sides he holds both arms, rad; how much further forward]. What is left out is 0. way: +1 or -1, the side of the slide. */
export const SEG = 12;
const hold = (x, a, b) => Math.min(b, Math.max(a, x));
export function carried(input, plan, tick, way) {
  const c = plan && plan[Math.floor(tick / SEG)]; if (!c || !c.some((v) => v) || !input.intent) return input; const it = input.intent;
  return { ...input, intent: { ...it, heightTarget: hold((it.heightTarget ?? 0) + c[0], 0, 1), twistTarget: hold((it.twistTarget ?? 0) + c[1] * way, -1, 1), ...(c[2] ? { leanTarget: hold((it.leanTarget ?? 0) + c[2] * way, -1, 1) } : null), ...(c[3] ? { foreAftTarget: hold((it.foreAftTarget ?? 0) + c[3], -1, 1) } : null), ...(c[4] || c[5] ? { arms: [c[4], c[5]] } : null) } };
}
