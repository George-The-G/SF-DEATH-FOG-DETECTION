/* What every part of a board weighs and where it sits, weights bolted under the deck included, and what that does to the ride before any wheel or bushing has its say.
     const p = partsOf(build, { weights: [{ lb: 3, behind: 4, below: 20 }] })   every part: kg, place, how hard it is to turn about itself
     whole(p.parts)                                                             the board as one body: kg, middle of its weight, how hard it is to turn each way
     handling(build, { weights, lb })                                           the same as a rider would ask it
   A build is the tuning page's (inches, mm), as site/v3/game/skater/workshop.js keeps it. A weight: lb or kg; where: `behind` the front truck's closest bolts in inches (as the page counts the front foot; below 0 is ahead of them) or `x` in mm ahead of the deck's middle; `below`: mm from the deck's underside there to the weight's middle, or `gap`: mm of spacer between the deck and the weight's top; long, wide: mm, 100 and 80 without. A weight that can't sit there (in a baseplate, past the deck's end, in the wood, on the road) gets `misfit` saying why.
   Frame: x toward the nose from the middle between the trucks' closest bolts, y to the right, z up from the face the baseplates are bolted to. Turning the nose to the right and leaning the right rail down count as positive, as in truck.mjs.
   Nothing here is fitted. Sizes come from the build; what a part weighs comes from its size and what it is made of. [LIT] a material's density or a standard part, [GUESS] ours, [MEASURED] a maker's scale. A kitchen scale replaces every guess: `weighed` in partsOf. */
import { deckOf, halfAt, riseAt, feetAt } from './deck.mjs';
import { truckOf } from './truck.mjs';
const { PI, sqrt, max, min, abs } = Math, MM = 1e-3, IN = 0.0254, LB = 0.45359237, G = 9.81;

export const DENSE = { urethane: 1130, steel: 7850, pad: 950 }; // kg/m3 [LIT: cast polyurethane 1050 to 1200; steel; a plastic riser]
export const GRIP = 0.75;        // kg/m2 of grip tape with its glue [GUESS: a 9 by 33 in sheet weighs about 0.14 kg]
export const TRUCK = { baseplate: 0.14, perM: 0.9, axle: 8, past: 14, kingpin: 0.053, washers: 0.01, cup: 0.002 }; // kg: a cast baseplate; kg of hanger per m of its width, without the axle [GUESS: both split a 0.46 kg truck of 165 mm, which is what the live game takes]; mm across the steel axle, and how far it stands out past each wheel [LIT]; a 3/8 in kingpin with its nut [LIT: 70 mm of 3/8 in steel is 0.039 kg, a nut 0.008, the head 0.006]
export const SMALL = { bearing: 0.012, spacer: 0.003, nut: 0.004, bolt: 0.0065 }; // kg: a 608 bearing, a spacer, an axle nut with its rings, a deck bolt with its nut [LIT]
export const CORE = { kg: 0.03, fill: 0.9 }; // a wheel's plastic core [GUESS]; how much of the ring between core and running surface is urethane once lips are rounded and sides dished [GUESS]
/** Wheels on a maker's scale: mm, kg [MEASURED, loadedboards.com product pages, read 2026-12-29]. The core's size is not printed; the two big ones have a large open core [GUESS: 46 mm]. */
export const SCALE = [{ name: 'Orangatang Stimulus 70 mm', dia: 70, width: 49, kg: 0.16 }, { name: 'Orangatang Kegel 80 mm', dia: 80, width: 56, coreDia: 46, kg: 0.23 }, { name: 'Orangatang Caguama 85 mm', dia: 85, width: 58.5, coreDia: 46, kg: 0.27 }];
export const PLATE = { from: -14, to: 68 }; // mm a baseplate reaches from its closest bolts toward the middle (below 0) and toward the tip, as deck.mjs has it
export const BODY = { foot: 0.0137, shoe: 0.45, high: 0.045 }; // a foot as a share of the body [LIT: de Leva 1996], a skate shoe in kg and how far above the deck's top the two have their middle [GUESS]

const box = (kg, lx, ly, lz) => [kg * (ly * ly + lz * lz) / 12, kg * (lx * lx + lz * lz) / 12, kg * (lx * lx + ly * ly) / 12];
const part = (name, kg, at, own = [0, 0, 0], more = {}) => ({ name, kg, at, own, leans: true, ...more });

/** One wheel without bearings: kg, how hard it is to spin about its axle (kg m2) and to turn about an upright line. Sizes in mm as the page has them. */
export function wheelMass(w = {}) {
  const R = (w.dia ?? 72) / 2 * MM, rc = min(R - 0.004, (w.coreDia ?? 40) / 2 * MM), wide = (w.width ?? (w.patch ?? 52) + 7) * MM, rb = 0.011;
  const ure = DENSE.urethane * PI * (R * R - rc * rc) * wide * CORE.fill, kg = ure + CORE.kg;
  const spin = ure * (R * R + rc * rc) / 2 + CORE.kg * (rc * rc + rb * rb) / 2, turn = spin / 2 + kg * wide * wide / 12;
  return { kg, spin, turn, wide, R };
}

/** The deck with its grip tape, as many small pieces: its plies say what a square metre weighs. Returns the pieces summed: kg, middle, turning about it, and P = the sum of kg * (x - middle) * (z - middle). */
export function deckMass(d, { nx = 200, nv = 24 } = {}) {
  const per = d.plies.reduce((n, p) => n + p.rho * p.t, 0) + GRIP, mid = d.t / 2 - d.drops.flush; let kg = 0, sx = 0, sz = 0, xx = 0, yy = 0, zz = 0, xz = 0;
  for (let i = 0; i < nx; i++) { const x = -d.ends[1] + (i + 0.5) * (d.ends[0] + d.ends[1]) / nx, h = halfAt(d, x); for (let j = 0; j < nv; j++) { const v = -1 + (j + 0.5) * 2 / nv, y = v * h, z = mid + riseAt(d, x, v), e = 1e-3, gx = (riseAt(d, x + e, v) - riseAt(d, x - e, v)) / 2 / e, gy = (riseAt(d, x, v + e) - riseAt(d, x, v - e)) / 2 / e / max(h, 1e-6), m = per * ((d.ends[0] + d.ends[1]) / nx) * (2 * h / nv) * sqrt(1 + gx * gx + gy * gy); /* a curved deck has more wood than its outline */ kg += m; sx += m * x; sz += m * z; xx += m * x * x; yy += m * y * y; zz += m * z * z; xz += m * x * z; } }
  const cx = sx / kg, cz = sz / kg, X = xx - kg * cx * cx, Z = zz - kg * cz * cz; return { kg, at: [cx, 0, cz], own: [yy + Z, X + Z, X + yy], P: xz - kg * cx * cz, bare: kg * (per - GRIP) / per };
}

/** Where a truck's axle and its turning point are, in the board's frame, for the front truck. The turning point is where the pivot line crosses the upright line through the middle of the axle: the hanger turns about that upright line as its wheels roll, so this point of the baseplate does not move sideways when the deck leans. The deck leans about the line through both trucks' points. */
export function truckPoints(spec, inner) {
  const t = truckOf(spec), at = (x, z) => [inner + t.K[0] + x * t.X[0] + z * t.Z[0], -(t.K[2] + x * t.X[2] + z * t.Z[2])], axle = at(t.axle[0], t.axle[2]), s = t.X[0] ? (axle[0] - inner - t.K[0]) / t.X[0] : 0;
  return { t, axle, seat: at(0, 0), turns: [axle[0], -(t.K[2] + s * t.X[2])] };
}

/** Every part of the build. weighed: what a scale said, kg: { deck (with grip tape), truck (one, without wheels) or [front, rear], wheel (one, with bearings) }; the parts keep their places and shares. feet: the rider's weight in lb, to add his feet and shoes, which turn with the board; 0 leaves them out. legs: how many times that weight goes with the board [GUESS: 1, feet and shoes alone; some of the shins does too]. */
export function partsOf(build = {}, { weights = [], weighed = {}, feet = 0, legs = 1 } = {}) {
  const d = deckOf(build), dm = deckMass(d), parts = [], w = { dia: 72, patch: 52, coreW: 30, core: 0, ...build.wheels }, wm = wheelMass(w), ends = [build.front ?? {}, build.rear ?? {}];
  const scale = (list, want) => { if (!(want > 0)) return list; const now = list.reduce((n, p) => n + p.kg, 0); return list.map((p) => ({ ...p, kg: p.kg * want / now, own: p.own.map((v) => v * want / now), ...(p.spin && { spin: p.spin * want / now }) })); };
  parts.push(...scale([part('deck', dm.kg, dm.at, dm.own, { P: dm.P })], weighed.deck));
  const trucks = ends.map((spec, k) => {
    const e = k ? -1 : 1, q = truckPoints(spec, d.inner), t = q.t, hang = t.spec.hanger * MM, riser = t.spec.riser * 3.175 * MM, X = (x) => e * x, long = hang + 2 * (wm.wide + TRUCK.past * MM), rod = DENSE.steel * PI / 4 * (TRUCK.axle * MM) ** 2 * long;
    const stack = [t.bs, t.rs].reduce((n, b) => n + DENSE.urethane * PI / 4 * ((b.dia * MM) ** 2 - 0.0095 ** 2) * b.high * MM, 0) + TRUCK.kingpin + TRUCK.washers + TRUCK.cup, body = TRUCK.perM * hang, bx = (2 * q.axle[0] + q.seat[0]) / 3, bz = (2 * q.axle[1] + q.seat[1]) / 3;
    const metal = scale([part('baseplate', TRUCK.baseplate, [X(d.at), 0, -riser - 0.008], box(TRUCK.baseplate, 0.082, 0.057, 0.016)), part('kingpin and bushings', stack, [X(q.seat[0]), 0, q.seat[1]]),
      part('hanger', body, [X(bx), 0, bz], box(body, 0.03, hang, 0.03), { leans: false }), part('axle', rod, [X(q.axle[0]), 0, q.axle[1]], box(rod, 0, long, 0), { leans: false })], [weighed.truck].flat()[k] ?? [weighed.truck].flat()[0]);
    const out = hang / 2 + (w.coreW / 2 + (w.core / 100) * (wm.wide / MM - w.coreW) / 2) * MM, small = 2 * SMALL.bearing + SMALL.spacer + SMALL.nut, rolls = scale([part('wheel', wm.kg, [0, 0, 0], [wm.turn, wm.spin, wm.turn], { spin: wm.spin + 2 * SMALL.bearing / 2 * 0.009 ** 2 }), part('bearings', small, [0, 0, 0])], weighed.wheel);
    for (const side of [-1, 1]) for (const p of rolls) metal.push({ ...p, at: [X(q.axle[0]), side * out, q.axle[1]], leans: false });
    metal.push(part('bolts', 4 * SMALL.bolt, [X(d.at), 0, 0.004], box(4 * SMALL.bolt, 0.054, 0.041, 0))); if (riser > 0) metal.push(part('riser', DENSE.pad * 0.085 * 0.057 * riser, [X(d.at), 0, -riser / 2]));
    parts.push(...metal.map((p) => ({ ...p, name: `${k ? 'rear' : 'front'} ${p.name}` }))); return { axle: [X(q.axle[0]), q.axle[1]], turns: [X(q.turns[0]), q.turns[1]], out };
  });
  const under = (x) => riseAt(d, x, 0) - d.drops.flush, xs = feetAt(d, build.footF ?? 2, build.footR ?? 1);
  const R = wm.R, road = min(trucks[0].axle[1], trucks[1].axle[1]) - R, edge = [d.inner + PLATE.from * MM, d.inner + PLATE.to * MM];
  weights.forEach((q, i) => {
    const kg = q.kg ?? (q.lb ?? 0) * LB; if (!(kg > 0)) return; const x = q.x != null ? q.x * MM : d.inner - (q.behind ?? 4) * IN, long = (q.long ?? 100) * MM, wide = (q.wide ?? 80) * MM, thick = q.thick != null ? q.thick * MM : kg / (DENSE.steel * long * wide), below = q.gap != null ? q.gap * MM + thick / 2 : (q.below ?? thick / 2 / MM) * MM, z = under(x) - below, a = abs(x) - long / 2, b = abs(x) + long / 2;
    const misfit = below < thick / 2 - 1e-9 ? 'its top is in the wood' : b > d.ends[x > 0 ? 0 : 1] || wide / 2 > min(halfAt(d, x - long / 2), halfAt(d, x + long / 2)) ? 'it hangs past the deck' : b > edge[0] && a < edge[1] ? `it is in the ${x > 0 ? 'front' : 'rear'} baseplate` : z - thick / 2 <= road ? 'it is on the road' : null;
    parts.push(part(`weight ${i + 1}`, kg, [x, (q.y ?? 0) * MM, z], box(kg, long, wide, thick), { added: true, thick, misfit }));
  });
  if (feet > 0) xs.forEach((x, k) => { const kg = legs * (feet * LB * BODY.foot + BODY.shoe); parts.push(part(`${k ? 'back' : 'front'} foot`, kg, [x, 0, under(x) + d.t + BODY.high], box(kg, 0.1, 0.27, 0.07), { body: true })); });
  return { d, parts, trucks, feet: xs, road, R, under };
}

/** Where a block `long` mm long fits between the baseplates: [least, most] of `behind`, inches. */
export function roomFor(build = {}, long = 100) { const d = deckOf(build), half = long / 2 * MM, lo = (-PLATE.from * MM + half) / IN, hi = (2 * d.inner + PLATE.from * MM - half) / IN; return [lo, hi]; }

/** Parts as one body: kg, the middle of its weight, how hard it is to lean, tip and swing about that middle (kg m2), and P, the sum of kg * x * z from there. */
export function whole(parts) {
  const kg = parts.reduce((n, p) => n + p.kg, 0), c = [0, 1, 2].map((i) => parts.reduce((n, p) => n + p.kg * p.at[i], 0) / kg); let xx = 0, yy = 0, zz = 0, P = 0;
  for (const p of parts) { const [x, y, z] = p.at.map((v, i) => v - c[i]); xx += p.own[0] + p.kg * (y * y + z * z); yy += p.own[1] + p.kg * (x * x + z * z); zz += p.own[2] + p.kg * (x * x + y * y); P += (p.P ?? 0) + p.kg * x * z; }
  return { kg, at: c, roll: xx, pitch: yy, spin: zz, P };
}

/** Where a board that is free to slide pivots when it is pushed sideways at x: ahead of that point it goes with the push, behind it against. m from the deck's middle. */
export const pivotOf = (body, x) => body.at[0] - body.spin / body.kg / (x - body.at[0]);

/** The numbers a rider would ask for. lb: his weight; share: of it on the front foot; speed m/s; spring: N/mm of one wheel under its load (from the wheel solved in 3D: 453 for the usual wheel at 233 N; the strips' springs had said 1270); light: how much of his weight is on the board when he is light on it. What has `Feet` in its name counts his feet and shoes as part of the board; `legs` times as much of him for the pairs that end in Range. */
export function handling(build = {}, { weights = [], weighed, lb = 200, share = 0.6, speed = 10, spring = 453, light = 0.2 } = {}) {
  const made = partsOf(build, { weights, weighed }), { parts, trucks, feet, road } = made, board = whole(parts), shod = (legs) => whole(partsOf(build, { weights, weighed, feet: lb, legs }).parts), withFeet = shod(1), more = shod(2), bareToo = whole(partsOf(build, { weighed }).parts), plain = whole(partsOf(build, { weighed, feet: lb }).parts), [f, r] = trucks, base = f.axle[0] - r.axle[0], mid = (f.axle[0] + r.axle[0]) / 2;
  const line = (x) => r.turns[1] + (f.turns[1] - r.turns[1]) * (x - r.turns[0]) / (f.turns[0] - r.turns[0]), leaning = parts.filter((p) => p.leans), top = leaning.reduce((n, p) => n + p.kg * (p.at[2] - line(p.at[0])), 0), c = whole(leaning).at[0];
  const rollAbout = leaning.reduce((n, p) => n + p.own[0] + p.kg * (p.at[1] ** 2 + (p.at[2] - line(p.at[0])) ** 2), 0), cross = -leaning.reduce((n, p) => n + (p.P ?? 0) + p.kg * (p.at[0] - board.at[0]) * (p.at[2] - line(p.at[0])), 0);
  const spins = parts.filter((p) => p.spin), turning = spins.reduce((n, p) => n + p.spin, 0), R = made.R, onFront = (x) => (x - r.axle[0]) / base, ownFront = onFront(board.at[0]), riderFront = share * onFront(feet[0]) + (1 - share) * onFront(feet[1]), W = lb * LB * G, front = (k) => (k * W * riderFront + board.kg * G * ownFront) / (k * W + board.kg * G);
  const added = parts.filter((p) => p.added).reduce((n, p) => n + p.kg, 0), mm = (v) => v / MM, all = lb * LB + board.kg, soles = (x) => made.under(x) + made.d.t - line(x), riderAt = r.axle[0] + riderFront * base, rest = (lb * LB * riderAt + bareToo.kg * bareToo.at[0]) / (lb * LB + bareToo.kg), pull = parts.filter((p) => p.added).reduce((n, p) => n + p.kg * (p.at[0] - rest), 0);
  return {
    kg: board.kg, kgFeet: withFeet.kg, added, parts: made.parts, body: board, withFeet, misfits: parts.filter((p) => p.misfit).map((p) => `${p.name}: ${p.misfit}`),
    ahead: mm(board.at[0] - mid),                  // mm its weight sits ahead of the middle between the axles
    ownFront,                                      // share of its own weight on the front wheels
    high: mm(board.at[2] - road),                  // mm above the road
    overLine: mm(top / leaning.reduce((n, p) => n + p.kg, 0)), // mm the leaning parts' weight sits above the line the deck leans about; below 0 it hangs under it
    lineHigh: mm(line(c) - road),                  // mm that line is above the road, under the leaning parts' middle
    weightsOver: parts.filter((p) => p.added).map((p) => mm(p.at[2] - line(p.at[0]))), // each added weight's middle over that line, mm
    clear: added ? mm(min(...parts.filter((p) => p.added).map((p) => p.at[2] - p.thick / 2 - road))) : null, // mm of air under the lowest weight, deck level and unloaded
    spin: board.spin, spinFeet: withFeet.spin,     // kg m2 about an upright line through its middle, bare and with the rider's feet and shoes on it
    reach: mm(sqrt(board.spin / board.kg)),        // mm: as if all of it sat this far from the middle
    kick: 100 * (feet[0] - feet[1]) / withFeet.spin * 180 / PI, // degrees/s2 the board picks up when both feet push 100 N opposite ways and the wheels have let go
    stop: withFeet.spin * PI,                      // Nm s it takes to stop a swing of 180 degrees a second
    shove: mm(pivotOf(withFeet, feet[1]) - feet[0]), // mm ahead of the front foot (below 0: behind it) of the point the board pivots about when the back foot shoves the tail out
    knock: mm(pivotOf(withFeet, r.axle[0]) - feet[0]), // the same for a knock from the back wheels, as when they catch
    knockFront: mm(pivotOf(withFeet, f.axle[0]) - feet[1]), // and for a knock from the front wheels, in mm ahead of the back foot
    knockRange: [board, more].map((q) => mm(pivotOf(q, r.axle[0]) - feet[0])), // `knock` with nothing of the rider on the board, and with twice his feet and shoes: the place hangs on that guess
    spinRange: [board.spin, more.spin],            // and `spin` the same two ways
    shake: [bareToo.kg / board.kg, plain.kg / withFeet.kg], // how much the same quick stutter shakes this board against the same board without added weights (1: as much), bare and with feet on. Only for shaking well faster than `chatter`; slower bumps move any board alike
    riderTips: lb * LB * G * (share * soles(feet[0]) + (1 - share) * soles(feet[1])), // Nm per radian of lean with which the rider's own weight tips the deck, standing still: to set beside `tips`
    pull: G * pull, shift: mm(pull / all),          // Nm per g of sideways slide with which the added weights pull their end of the board ahead; and the mm the rider would move his own weight to do the same
    tips: G * top,                                 // Nm per radian of lean with which its own weight tips the deck further; below 0 it rights it. The same number, over g, is the Nm that lean the deck out of a turn per m/s2 of turn
    roll: rollAbout,                               // kg m2 of what leans with the deck, about the line it leans about
    cross,                                         // Nm that lean the deck the way the nose swings, per rad/s2 of swing
    wheelSpin: turning / spins.length, asIf: turning / R / R, // kg m2 of one wheel about its axle; kg the board seems heavier when it picks up speed, for its wheels have to be spun up
    gyro: turning * speed / R,                     // Nm s the spinning wheels carry at `speed`; times the swing in rad/s it is the Nm that load the wheels on the outside of the swing
    bounce: sqrt(4 * spring * 1e3 / board.kg) / 2 / PI, chatter: sqrt(4 * spring * 1e3 / 3 / board.kg) / 2 / PI, // Hz the bare board bounces at on its four wheels, up and down and sideways (a wheel gives a third as much sideways, wheel.mjs). Faster than that, the road's buzz and a sliding wheel's stutter shake a board less the heavier it is
    frontFull: front(1), frontLight: front(light), // share of the load on the front wheels with the rider's whole weight on the board, and when he is light on it
    faster: 50 * added / (all - added),            // % more top speed down a hill from the added weight: drag stays, the pull grows
    slower: 100 * (turning / R / R) / all,         // % less pick-up than a board with weightless wheels
  };
}
