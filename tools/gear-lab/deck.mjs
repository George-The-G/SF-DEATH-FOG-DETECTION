/* A deck on its two trucks with a rider on it: how far it sinks and twists, what that does to the trucks' angles, and how what the feet do reaches each truck.
   The deck is a curved shell (shell.mjs) with its real outline, concave, contour, rocker, micro drop and kicks, made of plies, with the wood milled away where a baseplate sits in it. Each baseplate is a rigid plate bonded to it.
   Each axle hangs a truck's height below its baseplate and rolls freely fore and aft, so a deck that sinks in the middle tips both baseplates.
   x toward the nose, y to the left, z up, 0 at the bottom of the deck where the trucks bolt on. A lean is positive to the right, as in the game. SI units; the names and units of a build are those of site/v3/game/skater/workshop.js.
   Each constant says where it is from, see DECK.md. */
import { shell, laminate, even } from './shell.mjs';
import { deckLine } from '../../site/v3/game/skater/deck_line.js';
import { beyond, flatTo, freshBuild } from '../../site/v3/game/skater/workshop.js'; // where the page puts nose, tail and trucks
import { truckPoints } from '../../site/v3/game/skater/truck_points.js';
const { PI, abs, min, max, sqrt, cos, sin, exp, sign } = Math, IN = 0.0254, MM = 0.001;

// @sec: materials
/* Maple as books have it, along and across the grain and in shear [LIT: Wood Handbook, sugar maple: 12.6 GPa, 0.065 across; shear ratio 0.063 and Poisson ratio 0.476 as we remember its table]. */
const MAPLE = { E1: 12.6e9, E2: 0.065 * 12.6e9, G: 0.063 * 12.6e9, nu: 0.476, rho: 720 }; // rho [LIT: measured on decks, mean specific gravity 0.721, mdpi.com/2313-4321/3/2/20]
/* Strips cut from used skateboard decks bent 2.4 times as easily lying flat, and 1.6 times on edge, as the books' maple would in that layup (`strip()` below). Those decks had been ridden to the end, so a fresh one lies between: [GUESS]. Measuring the sag of one deck settles it, see DECK.md. */
export const WOOD = 0.75;
/** What the strips gave: bending stiffness of a 12.7 mm square strip lying flat and on edge, Nm2 [LIT, measured: mdpi.com/2313-4321/3/2/20, 8 and 15 strips]. */
export const STRIPS = { side: 0.0127, flat: 10.74, edge: 13.69 };
const CARBON = { E1: 110e9, E2: 7e9, G: 4e9, nu: 0.3, rho: 1500 }, GLASS = { E1: 36e9, E2: 7e9, G: 3.5e9, nu: 0.28, rho: 1850 }, BAMBOO = { E1: 11e9, E2: 0.9e9, G: 0.9e9, nu: 0.35, rho: 700 }; // laid up by hand [LIT, typical]
const LONG = 1.7 * MM, CROSS = 1.25 * MM; // veneers of a 7-ply deck of 11 mm [GUESS]
const wood = (m, t, angle, w) => ({ ...m, E1: m.E1 * w, E2: m.E2 * w, G: m.G * w, t, angle }), maple = (n, w, k = 1) => Array.from({ length: n }, (_, i) => { const x = i === 2 || i === n - 3; return wood(MAPLE, (x ? CROSS : LONG) * k, x ? PI / 2 : 0, w); });
/* cloth woven of two equal ways, laid at 45 degrees */
const cloth = (m, t) => ({ ...m, t, angle: PI / 4, E1: (m.E1 + m.E2) / 2, E2: (m.E1 + m.E2) / 2, nu: 2 * m.nu * m.E2 / (m.E1 + m.E2) }), wrapped = (core, s) => [...s.slice().reverse(), ...core, ...s];
/** Ways a deck is built. `biax` is cloth at 45 degrees each way: it holds against twist. */
export const LAYUPS = {
  maple7: { name: '7 plies of maple', plies: (w = WOOD) => maple(7, w) }, maple9: { name: '9 plies of maple', plies: (w = WOOD) => maple(9, w) },
  race: { name: '7 plies of maple between carbon cloth at 45 degrees', plies: (w = WOOD) => wrapped(maple(7, w), [cloth(CARBON, 0.35 * MM)]) },
  flexy: { name: 'Bamboo between glass, made to flex', plies: (w = 1) => wrapped([wood(BAMBOO, 8 * MM, 0, w)], [{ ...GLASS, t: 0.15 * MM, angle: 0 }, cloth(GLASS, 0.3 * MM)]) },
};
/** The page's Stiffness, 0 to 100 %: from seven thin plies of plain maple to a thicker core with ever more carbon cloth [GUESS: no maker gives a stiffness]. */
export const layupOf = (stiff, w = WOOD) => { const s = stiff / 100, core = maple(7, w, 0.92 + 0.2 * s); return s > 0 ? wrapped(core, [cloth(CARBON, 0.7 * MM * s)]) : core; };
export const thickOf = (plies) => plies.reduce((n, p) => n + p.t, 0);

// @sec: shape
/* the outline, kicks and contours are the ones the page draws (site/v3/game/render/board.js), so that what is simulated is what is shown */
const SPOON = 36; // mm. SPOON: length of the micro drop's step; the page draws a sharper one [GUESS, makers sand it over some centimetres]
const ACROSS = { radial: (v) => v * v, tub: (v) => max(0, (abs(v) - 0.45) / 0.55) ** 1.6, w: (v) => max(0, (abs(v) - 0.4) / 0.6) ** 1.6 + 0.3 * exp(-((v / 0.16) ** 2)) - 0.3 };
const PLATE = { from: -14, long: 82, wide: 57 }; // mm: a baseplate reaches 14 past its inner bolts and 14 past the outer ones, 54 apart [MEASURED bolts, GUESS edges]
const clear = (a, w) => { const t = min(1, max(0, a / w)); return t * t * t * (10 - 15 * t + 6 * t * t); };

const OWN = freshBuild('none');
/** Which end of the deck x is at: 0 nose, 1 tail. */
const side = (x) => (x > 0 ? 0 : 1);
/** A deck's numbers in SI from a build's (inches, mm, %), with what it leaves out. layup: a name of LAYUPS or its plies; without one, `stiff` says. tilt: 0 the mounts stay level however deep the rocker (as the page draws it), 1 they lie along its curve. mount: degrees each mount, front and rear, is cut or wedged steeper than the deck there. front, rear: the trucks, as the page keeps them; without them, those of the page's own start. height, reach: from the mount down to the axle, and from the closest bolts out to it, where they should not come from the trucks (mm, front and rear). */
export function deckOf(b = {}) {
  const q = { shape: 'none', length: 34, width: 9.25, wb: 21, stiff: 70, concave: 12, contour: 'radial', rocker: 0, micro: 0, flush: 0, tilt: 0, mount: [0, 0], ...b }, plies = Array.isArray(q.layup) ? q.layup : q.layup ? LAYUPS[q.layup].plies(q.wood) : layupOf(q.stiff, q.wood);
  const inner = q.wb * IN / 2, axles = ['front', 'rear'].map((e) => truckPoints(q[e] ?? OWN[e]).axle), past = beyond(q), ends = ['nose', 'tail'].map((k) => inner + max(100, past[k]) * MM), flats = ['nose', 'tail'].map((k, i) => inner + flatTo((ends[i] - inner) / MM) * MM); // ends: how far the wood reaches from the middle between the trucks, nose and tail; flats: how far it is flat
  return { ...q, line: deckLine(q), height: q.height ?? axles.map((p) => p[1]), reach: q.reach ?? axles.map((p) => p[0]), plies, t: thickOf(plies), ends, flats, W: q.width * IN / 2, inner, at: inner + 27 * MM, drops: { micro: q.micro * MM, rocker: q.rocker * MM, bowl: q.concave * MM, flush: min(q.flush * MM, thickOf(plies) - 4 * MM) } };
}
/** Half the width at x. */
export function halfAt(d, x) { const L = d.ends[side(x)] / MM, a = abs(x) / MM, race = d.shape === 'none', end = min(1, max(0, (L - a) / (race ? 90 : 105))), flat = d.flats[side(x)] / MM, waist = race ? 1 - 0.05 * cos(min(1, a / flat) * PI / 2) : 1, tip = race || (x >= 0 && d.shape === 'single') ? 0.45 : 0.2; return d.W * waist * (tip + (1 - tip) * sqrt(max(0, 1 - (1 - end) ** 2))); }
/** How high the wood stands at x, over its place at the trucks, along the middle (without concave). */
export function lineAt(d, x) {
  const a = abs(x), { micro, rocker } = d.drops, [fore, aft] = d.line.edges; let z = -micro * clear(min(fore * MM - x, x - aft * MM) + 4 * MM, SPOON * MM); // the step begins where the baseplate ends, on a drop as long as there is room
  if (rocker) { const m = d.at, level = d.line.bend(x / MM) * MM, arc = rocker * ((x / m) ** 2 - 1); z += level + (arc - level) * d.tilt; }
  if (d.shape !== 'none' && !(d.shape === 'single' && x > 0)) { const flat = d.flats[side(x)], span = max(20, (d.ends[side(x)] - flat) / MM), u = max(0, (a - flat) / MM) / span; z += (0.4 * span + 15) * u * u * (1.6 - 0.6 * u) * MM; }
  return z;
}
/** How high the wood stands at x and v (-1..1 across). */
export const riseAt = (d, x, v) => lineAt(d, x) + d.drops.bowl * (1 - min(1, 1.5 * max(0, abs(x) - d.flats[side(x)]) / max(0.02, d.ends[side(x)] - d.flats[side(x)]))) * ACROSS[d.contour](v);
/** Slope of a mount (0 front, 1 rear) before anyone stands on it (rad), from the deck's curve and its own angle. Positive makes the truck steeper: the outer end of the baseplate higher. */
export const mountTilt = (d, k = 0) => (lineAt(d, d.at + 0.02) - lineAt(d, d.at - 0.02)) / 0.04 + d.mount[k] * PI / 180;

// @sec: a deck on its trucks
const BOND = 4e10, HOLD = 1e9, ROLL = 1500; // N/m3 of wood under a baseplate; N/m that holds an axle; Nm/rad that holds the trucks upright while they are tried, taken out again afterwards. Results don't hang on them.
/** Where the feet stand: x (m) of front and back foot from a build's footF, footR (in from the closest bolts toward the middle). */
export const feetAt = (d, footF, footR) => [d.inner - footF * IN, -d.inner + footR * IN];

/** Build the shell and hang it on its trucks. fine: 1 the usual mesh, 2 twice as fine. Returns { d, load(x, y), ... } for board(). */
export function onTrucks(build, { fine = 1 } = {}) {
  const d = deckOf(build), cuts = [], [nose, tail] = d.ends, [flat, flatT] = d.flats, marks = [[-tail, 0.03], [-flatT, 0.03], [-d.inner - 0.068, 0.02], [-d.inner + 0.014, 0.012], [-d.inner + 0.062, 0.03], [d.inner - 0.062, 0.012], [d.inner - 0.014, 0.02], [d.inner + 0.068, 0.03], [flat, 0.03], [nose, 0]].sort((p, q) => p[0] - q[0]).filter((m, i, all) => i === 0 || m[0] > all[i - 1][0] + 1e-4);
  for (let i = 0; i < marks.length - 1; i++) { const [a, step] = marks[i], b = marks[i + 1][0], n = max(1, Math.round(fine * (b - a) / step)); cuts.push(...even(a, b, n).slice(i ? 1 : 0)); }
  const full = laminate(d.plies), milled = d.drops.flush > 0 ? laminate(d.plies, d.drops.flush) : full, up = d.t / 2 - d.drops.flush, edge = PLATE.wide / 2 * MM / d.W, across = [-1, -0.7, -0.45, -edge, -edge / 3, edge / 3, edge, 0.45, 0.7, 1].flatMap((v, i, all) => (i ? even(all[i - 1], v, fine).slice(1) : [v])); // a break at the baseplates' sides
  const inPlate = (x, y) => abs(abs(x) - (d.inner + (PLATE.from + PLATE.long / 2) * MM)) < PLATE.long / 2 * MM && abs(y) < PLATE.wide / 2 * MM;
  const s = shell({ along: cuts, across, extra: 12, surface: (x, v) => [x, v * halfAt(d, x), up + riseAt(d, x, v)], stiff: (x, v) => (inPlate(x, v * halfAt(d, x)) ? milled : full) }), across1 = (x, y) => max(-0.999, min(0.999, y / halfAt(d, x))), spot = (x, y) => s.spot(x, across1(x, y));
  /* the baseplates: rigid, six ways to move each (three ways, three turns) about the middle of the bolts */
  const plates = [1, -1].map((e, k) => { const f = s.first + 6 * k, at = [e * d.at, 0, 0], point = (p, i) => { const r = p.map((v, n) => v - at[n]), a = (i + 1) % 3, b = (i + 2) % 3; return [[f + i, 1], [f + 3 + a, r[b]], [f + 3 + b, -r[a]]]; };
    const c = e * (d.inner + (PLATE.from + PLATE.long / 2) * MM), nx = 10, ny = 8, cell = PLATE.long * PLATE.wide * MM * MM / nx / ny; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = c + ((i + 0.5) / nx - 0.5) * PLATE.long * MM, y = ((j + 0.5) / ny - 0.5) * PLATE.wide * MM, q = spot(x, y); for (let k2 = 0; k2 < 3; k2++) s.spring([...s.moves(q, k2), ...point([x, y, q.r[2]], k2).map(([n, v]) => [n, -v])], BOND * cell); }
    const ang = mountTilt(d, k), out = d.inner + d.reach[k] * MM - d.at, low = d.height[k] * MM, axle = [e * (d.at + out * cos(ang) + low * sin(ang)), 0, out * sin(ang) - low * cos(ang)]; // the truck turns with its mount
    s.spring(point(axle, 2), HOLD); s.spring(point(axle, 1), HOLD); if (k) s.spring(point(axle, 0), HOLD); s.spring([[f + 3, 1]], ROLL); return { f, axle, point }; });
  /** Forces of 1 N straight down at x, y, spread over the ball of a foot. */
  const PAD = 0.032, push = (f, x, y, N) => { const near = [[0, 0]]; for (let k = 0; k < 6; k++) near.push([cos(k * PI / 3), sin(k * PI / 3)]); for (const [a, b] of near) for (const [n, w] of s.moves(spot(x + 0.6 * PAD * a, y + 0.6 * PAD * b), 2)) f[n] -= N * w / near.length; };
  let mass = 0, spin = 0, roll = 0; s.each((q, w, a, v) => { const y = v * halfAt(d, a), rho = d.plies.reduce((n, p) => n + p.rho * p.t, 0) * (inPlate(a, y) ? 1 - d.drops.flush / d.t : 1); mass += rho * w; spin += rho * w * (a * a + y * y); roll += rho * w * (y * y + (q.r[2] - up) ** 2); });
  return { d, s, plates, spot, push, zero: () => new Float64Array(s.size), mass, spin, roll };
}

// @sec: what comes of it
/* a foot, seen from above: the ball and the heel carry it. Along the sole from its middle, m [LIT, roughly: heel at 0.15, ball at 0.72 of a 0.28 m sole] */
export const SOLE = { ball: 0.062, heel: -0.098 };
export const ANGLES = [50, 88].map((a) => a * PI / 180); // of the front and the back foot to the long axis, as the page draws them [RIDER: front about 45, back across]
/** Ball and heel of foot k standing at x, turned as he stands, toes to the right (`toes` -1) or left (1). */
export const padsOf = (x, k, toes = -1, angle = ANGLES[k]) => [SOLE.ball, SOLE.heel].map((s) => [x + s * cos(angle), toes * s * sin(angle)]);

/** Everything the deck does, for feet at these places: answers per newton and newton metre, since it is linear, and what follows for a rider. on: from onTrucks(). */
export function answer(on, xs, { toes = -1, angles = ANGLES } = {}) {
  const { d, s, plates } = on, tilt = (u, k) => (k ? 1 : -1) * u[plates[k].f + 4], lean = (u, k) => u[plates[k].f + 3];
  const forces = xs.map((x, k) => { const [ball, heel] = padsOf(x, k, toes, angles[k]), wide = abs(ball[1] - heel[1]), share = -heel[1] / (ball[1] - heel[1]), down = on.zero(), turn = on.zero(); /* weight with its middle over the deck's middle; and 1 Nm that leans the deck to the right, by moving weight across */
    on.push(down, ball[0], ball[1], share); on.push(down, heel[0], heel[1], 1 - share); const right = ball[1] < 0 ? ball : heel, left = ball[1] < 0 ? heel : ball; on.push(turn, right[0], right[1], 1 / wide); on.push(turn, left[0], left[1], -1 / wide); return { down, turn, x: ball[0] * share + heel[0] * (1 - share) }; });
  const twistF = on.zero(); twistF[plates[0].f + 3] = 1; const tw = s.solve(twistF), dphi = lean(tw, 0) - lean(tw, 1), torsion = (1 - ROLL * lean(tw, 0)) / dphi; // Nm of difference between the trucks per rad of twist
  const down = forces.map((f) => s.solve(f.down)), turn = forces.map((f) => s.solve(f.turn));
  return {
    torsion, mass: on.mass, spin: on.spin, roll: on.roll,
    /** Of 1 N on foot k: how far each foot sinks (m, as ball and heel carry it), how much steeper each truck gets (rad), how much of it the front truck carries, how much longer the wheelbase gets (m). */
    down: down.map((u, k) => ({ sink: forces.map((f) => { let n = 0; for (let i = 0; i < s.size; i++) if (f.down[i]) n += f.down[i] * u[i]; return n; }), tilt: [tilt(u, 0), tilt(u, 1)], front: (forces[k].x - plates[1].axle[0]) / (plates[0].axle[0] - plates[1].axle[0]), longer: [0, 1].reduce((n, e) => n + (e ? -1 : 1) * plates[e].point(plates[e].axle, 0).reduce((m, [i, v]) => m + v * u[i], 0), 0) })),
    /** Of 1 Nm of lean from foot k: how much each truck gets of it, and how far the deck under that foot leans further than its nearer truck (rad). */
    turn: turn.map((u, k) => { const a = lean(u, 0), b = lean(u, 1), q = torsion * (a - b); return { to: [ROLL * a + q, ROLL * b - q], soft: s.turned(u, on.spot(xs[k], 0))[0] - (k ? b : a) }; }),
    u: { down, turn },
  };
}
/** The same as a rider would ask it: weight in N, share of it on the front foot. Heights are of the top of the deck over the line between the axles, mm; angles in degrees. */
export function under(on, a, xs, N, share) {
  const { d } = on, load = [N * share, N * (1 - share)], sum = (f) => load[0] * f(a.down[0]) + load[1] * f(a.down[1]), still = (x) => { const w = (x - on.plates[1].axle[0]) / (on.plates[0].axle[0] - on.plates[1].axle[0]); return riseAt(d, x, 0) + d.t - d.drops.flush - (on.plates[0].axle[2] * w + on.plates[1].axle[2] * (1 - w)); }, deg = 180 / PI;
  return { heights: xs.map((x, k) => (still(x) - sum((q) => q.sink[k])) / MM), sink: xs.map((_, k) => sum((q) => q.sink[k]) / MM), steeper: [0, 1].map((e) => (mountTilt(d, e) + sum((q) => q.tilt[e])) * deg), front: sum((q) => q.front) / max(1e-9, N), longer: sum((q) => q.longer) / MM };
}
/** Bending stiffness (Nm2) of a square strip cut from a layup scaled to that thickness, lying flat and on edge: to set beside STRIPS. */
export function strip(plies, side = STRIPS.side) { const k = side / thickOf(plies), D = laminate(plies.map((p) => ({ ...p, t: p.t * k }))), inv = (i) => { const m = [[D[i][i], D[i][i + 1], D[i][i + 2]], [D[i + 1][i], D[i + 1][i + 1], D[i + 1][i + 2]], [D[i + 2][i], D[i + 2][i + 1], D[i + 2][i + 2]]], det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]); return det / (m[1][1] * m[2][2] - m[1][2] * m[2][1]); }; return { flat: inv(3) * side, edge: inv(0) * side ** 3 / 12 }; }
