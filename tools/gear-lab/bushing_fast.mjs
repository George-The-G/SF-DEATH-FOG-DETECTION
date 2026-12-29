/* Any bushing at once, from the ones the slow solver worked out (bushing_plan.mjs): the usual bushing's table, plus what each setting on its own changed in every cell. Forces are first divided by what size alone does, (D^2 - bore^2) / height, and moments by (D^4 - bore^4) / height.
   Good to about the error `bushing_lab.mjs fast` reports, on combinations it was not made from. No file access here: the solved tables come in as `solved` (name -> table). */
import { assemble, WASHERS } from './bushing_solve.mjs';
import { STEPS } from './bushing_plan.mjs';
/* pairs that act on each other: [both, one, the other] */
const PAIRS = { flatSmall: ['flat', 'small_flat'], flatCup: ['flat', 'cup4'], coneFlat: ['cone', 'flat'], coneSmall: ['cone', 'base'] };
const { min, max } = Math, KEYS = ['Fy', 'Fz', 'M'], BORE = 9.9, clamp = (v, a, b) => min(b, max(a, v));
const size = (p) => { const a = (p.dia ** 2 - BORE ** 2) / p.high; return { Fy: a, Fz: a, M: (p.dia ** 4 - BORE ** 4) / p.high }; };

export function fastForm(solved) {
  const base = solved.base, n = base.out.M.data.length, cells = {}, blank = () => ({ Fy: new Float64Array(n), Fz: new Float64Array(n), M: new Float64Array(n) });
  for (const k in STEPS) { const s = size(solved[k].made), c = blank(); for (const q of KEYS) solved[k].out[q].data.forEach((v, i) => { c[q][i] = v / s[q]; }); cells[k] = c; }
  const big = { Fz: 0.02 * max(...cells.base.Fz), M: 0.02 * max(...cells.base.M.map(Math.abs)) }; // above this a cell counts as pressing
  const diff = (a, b = 'base') => { const c = blank(); for (const q of KEYS) for (let i = 0; i < n; i++) c[q][i] = cells[a][q][i] - cells[b][q][i]; return c; };
  const D = Object.fromEntries(Object.keys(STEPS).map((k) => [k, diff(k)])), steep = diff('steep', 'cup4'), open = diff('open', 'cup4'), loose = diff('loose', 'dia23'), coneCup = diff('coneInCup', 'cone');
  let a = 0, b = 0; for (let i = 0; i < n; i++) { a += loose.M[i] * D.cup4.M[i]; b += D.cup4.M[i] ** 2; } const slack = a / b; // how much of a cup's effect is left with 1.2 mm more room around the bushing
  /** Shares of the steps between solved values: [[value, step or null for the usual one], ...] */
  const between = (v, list) => { let i = 0; while (i < list.length - 2 && v > list[i + 1][0]) i++; const f = clamp((v - list[i][0]) / (list[i + 1][0] - list[i][0]), -0.6, 1.6); return [[list[i][1], 1 - f], [list[i + 1][1], f]]; };
  return (p) => {
    const add = [], both = [], put = (d, k) => { if (d && k) add.push([d, k]); }, some = (list, k = 1) => { for (const [d, f] of list) put(d, f * k); }, w = WASHERS[p.washer], q = assemble(p, { nr: 1, nz: 2, nc: 2 }), end = q.end;
    if (p.shape !== 'barrel') put(D[p.shape], 1);
    some(between(p.dia, [[20, D.dia20], [23, D.dia23], [25.4, null], [28, D.dia28]])); some(between(p.high, [[11, D.high11], [15, null], [19, D.high19]]));
    const flat = q.perched || !w.cup ? 1 : 0; // a bushing on the rim of its cup, or no cup
    if (flat && w.r < end) put(D.small_flat, clamp((end - w.r) / 2.6, 0, 1));
    if (!flat) { const held = clamp(1 + ((w.r - end - 0.9) / 1.2) * (slack - 1), 0, 1.4); if (p.shape === 'cone') put(coneCup, held * clamp((p.cupH - 0.9) / 3.1, 0, 1.2)); else some(between(p.cupH, [[0.9, null], [2, D.cup2], [4, D.cup4], [7, D.cup7]]), held); some(between(p.wall, [[0, steep], [12, null], [35, open]]), held * min(1.5, p.cupH / 4)); }
    if (p.seat === 'flat') put(D.flat, 1); else if (p.seat === 'chamfer') some(between(p.seatDepth, [[0, D.flat], [2, D.chamfer]])); else some(between(p.seatDepth, [[0, D.flat], [2, null], [4, D.deep4], [6, D.deep6]]));
    const bare = p.seat === 'flat' ? 1 : clamp(1 - p.seatDepth / 2, 0, 1), meet = (k, f) => { if (f > 0) both.push([cells[k], cells[PAIRS[k][0]], cells[PAIRS[k][1]], f]); };
    if (flat && w.r < end) meet('flatSmall', bare * clamp((end - w.r) / 2.6, 0, 1)); if (!flat && p.shape !== 'cone') meet('flatCup', bare * clamp(p.cupH / 4, 0, 1)); if (p.shape === 'cone') { meet('coneFlat', bare); if (p.washer === 'small_flat') meet('coneSmall', 1); }
    if (p.insert) put(D.insert, 1); some(between(p.mu, [[0.3, D.slick], [0.5, null], [0.8, D.sticky]]));
    /* where the usual bushing presses at all, settings multiply; where it hardly does, they add */
    const s = size(p), out = {}; for (const k of KEYS) { const data = new Array(n); for (let i = 0; i < n; i++) { const v0 = cells.base[k][i]; let sum = v0, times = v0; for (const [d, f] of add) { const x = f * d[k][i]; sum += x; times *= clamp(1 + x / v0, 0.3, 3); } for (const [ab, a, b, f] of both) { const A = a[k][i], B = b[k][i], AB = ab[k][i]; sum += f * (AB - A - B + v0); if (v0 && A && B) times *= 1 + f * (clamp((AB * v0) / (A * B), 0.3, 3) - 1); } const u = k === 'Fy' ? 0 : min(1, Math.abs(v0) / big[k]); data[i] = ((1 - u) * sum + (u ? u * times : 0)) * s[k]; } out[k] = { unit: base.out[k].unit, data }; }
    /* it can only push */
    for (let i = 0; i < n; i++) { out.Fz.data[i] = max(0, out.Fz.data[i]); if (!out.Fz.data[i]) out.Fy.data[i] = out.M.data[i] = 0; }
    return { ...base, model: 'bushing, fast form', made: p, out };
  };
}
