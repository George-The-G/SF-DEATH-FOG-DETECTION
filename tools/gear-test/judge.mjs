/* What a row of measurements means. Two boards are compared ride by ride and the differences averaged; `steps` is that average over the least a rider would notice (MEASURES in open/rides.js). No file access. */
import { MEASURES } from '../../site/v3/game/open/rides.js';

export const mean = (v) => { if (!Array.isArray(v)) return v; const a = v.filter(Number.isFinite); return a.length ? a.reduce((n, x) => n + x, 0) / a.length : NaN; };
/** The average difference, over the rides that both have a number for. */
export function change(a, b) { if (!Array.isArray(a)) return b - a; /* a ride without a number is null in a saved file, and null is not 0 */ const d = a.map((v, i) => (Number.isFinite(v) && Number.isFinite(b[i]) ? b[i] - v : NaN)).filter(Number.isFinite); return d.length ? d.reduce((n, x) => n + x, 0) / d.length : NaN; }
/** First and last of the levels people really use. */
export const usualEnds = (row) => { const u = row.map((r, i) => (r.usual ? i : -1)).filter((i) => i >= 0); return [u[0], u.at(-1)]; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Low to each level, averaged over the boards. */
export const rowOf = (bases, key) => { const rows = Object.values(bases); return rows[0].map((_, i) => mean(rows.map((row) => change(row[0].m[key], row[i].m[key])))); };

/** s: one setting as gear.mjs saves it. Everything is judged on the average of the boards it was tried on, so that one odd ride on one board decides nothing.
    Verdicts: 'nothing' bit for bit the same ride; 'too little' nothing a rider would notice from one end to the other; 'only at the ends' noticed only outside what people use; 'clear'.
    effects: low to high of what people use (for a list: the two choices furthest apart). notes: where it turns round, and where it does otherwise than on real boards. */
export function judge(s) {
  const effects = [], felt = [], wide = [], notes = []; let moved = false;
  for (const [way, bases] of Object.entries(s.ways)) {
    const row = Object.values(bases)[0], ends = usualEnds(row); for (const r of Object.values(bases)) if (r.some((q) => !same(q.m, r[0].m))) moved = true;
    for (const q of MEASURES) {
      const vs = rowOf(bases, q.key), ok = vs.filter(Number.isFinite), [a, b] = s.list ? [vs.indexOf(Math.min(...ok)), vs.indexOf(Math.max(...ok))] : ends; if (a < 0 || b < 0) continue;
      const d = vs[b] - vs[a], e = { id: `${way}|${q.key}`, way, ...q, change: d, steps: d / q.feel, from: row[a].name ?? row[a].v, to: row[b].name ?? row[b].v }; effects.push(e);
      if (Math.abs(e.steps) >= 1) felt.push(e); else if (Math.max(...ok) - Math.min(...ok) >= q.feel) wide.push(e);
    }
  }
  const verdict = !moved ? 'nothing' : felt.length ? 'clear' : wide.length ? 'only at the ends' : 'too little';
  const first = Object.keys(s.ways)[0], say = (dir) => (dir > 0 ? 'more' : 'less');
  const real = Array.isArray(s.real) ? { more: s.real[0], than: s.real[1], ...s.real[2] } : s.real || {};
  for (const [key, dir] of Object.entries(real)) {
    if (key === 'more' || key === 'than') continue; const q = MEASURES.find((m) => m.key === key), at = Object.values(s.ways[first]).map((row) => { const [lo, hi] = Array.isArray(s.real) ? [real.than, real.more].map((v) => row.findIndex((r) => r.v === v)) : usualEnds(row); return change(row[lo].m[key], row[hi].m[key]) / q.feel; }), avg = mean(at);
    const what = Array.isArray(s.real) ? `${real.more} against ${real.than}` : 'more of it'; if (avg * dir <= -0.5) notes.push(`unlike real gear: ${what} should give ${say(dir)} of "${q.name}", here ${say(-dir)}`); else if (avg * dir < 0.5) notes.push(`missing: ${what} should give ${say(dir)} of "${q.name}", here too little to notice`);
  }
  if (!s.list) for (const q of MEASURES) { // up and down again within what people use
    const [lo, hi] = usualEnds(Object.values(s.ways[first])[0]), v = rowOf(s.ways[first], q.key).slice(lo, hi + 1).map((x, _, all) => x - all[0]), end = v.at(-1);
    if (v.some((x) => x > Math.max(0, end) + q.feel || x < Math.min(0, end) - q.feel)) notes.push(`up and down again: ${q.name}`);
  }
  /** What is wrong with a claim, or ''. A claim is one of
        { is: 'nothing' } or { is: 'little' }              the ride stays the same, bit for bit; or nobody would notice
        { way, measure, sign }                             more (1), less (-1) or no noticeable change (0) from low to high of what people use
        { measure, more, than, by }                        one choice against another, within half of what is noticed
        { way, measure, at: { level: value, ... } }        these numbers, as rounded in the text: within 4 % or a quarter of what is noticed
      With `base`: 'none', 'single' or 'double' only that board counts, for what the others don't show. */
  function broken(c) {
    if (c.is) return (c.is === 'nothing' ? verdict === 'nothing' : verdict !== 'clear') ? '' : `says it changes ${c.is}, but the verdict is "${verdict}"`;
    const all = s.ways[c.way ?? first], bases = c.base && all ? { [c.base]: all[c.base] } : all, q = MEASURES.find((m) => m.key === c.measure); if (!bases || !Object.values(bases)[0] || !q) return `cannot be tested: ${JSON.stringify(c)}`; const rows = Object.values(bases);
    if (c.at) { for (const [v, want] of Object.entries(c.at)) { const i = rows[0].findIndex((r) => String(r.v) === v), got = i < 0 ? NaN : mean(rows.map((row) => mean(row[i].m[q.key]))); if (!(Math.abs(got - want) <= Math.max(0.04 * Math.abs(want), 0.25 * q.feel))) return `says ${want} ${q.unit} of "${q.name}" at ${v}, measured ${+got.toFixed(3)}`; } return ''; }
    if (c.by !== undefined) { const [a, b] = [c.than, c.more].map((v) => rows[0].findIndex((r) => r.v === v)), vs = rowOf(bases, q.key), got = vs[b] - vs[a]; return Math.abs(got - c.by) <= 0.5 * q.feel ? '' : `says ${c.by} ${q.unit} more of "${q.name}" with ${c.more} than ${c.than}, measured ${got.toFixed(2)}`; }
    const vs = rowOf(bases, q.key), [lo, hi] = usualEnds(rows[0]), n = (vs[hi] - vs[lo]) / q.feel;
    return c.sign === 0 ? (Math.abs(n) >= 1 ? `says it doesn't change "${q.name}", but it does (${n.toFixed(1)} times what is noticed)` : '') : n * c.sign >= 1 ? '' : `says ${say(c.sign)} of "${q.name}", measured ${n.toFixed(1)} times what is noticed`;
  }
  return { verdict, effects, felt, wide, notes, broken };
}
