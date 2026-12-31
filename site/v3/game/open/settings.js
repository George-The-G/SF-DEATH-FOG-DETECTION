/* Every setting there is to turn, how far, and what the same change does to a real board: for the gear test (tools/gear-test) and the Compare tab of the animations playground (site/v3/animations/compare.js). The game itself doesn't load it.
     key      as in the table of descriptions (site/v3/game/open/effects.js)
     usual    from where to where people really set it; the slider's ends are tried as well
     real     what riders and makers say more of it does: { measure: +1 more, -1 less }. For a list: [the choice, against this one, { ... }]. Sources in README.md; `guess` marks what is our own reasoning */
import { DECK, WEIGHT, TRUCK, MEASURES, STACK, BUSHING, WHEELS, freshBuild, lipped, shortest, setDeck, setAngle, withHeight, heightOf, HIGH } from '../skater/workshop.js';
import { TABS } from './gear.js';

/* ridden since 2026-12-30 [GUESS: the range makers sell] */
const UNRIDDEN = { 'deck.concave': [6, 20], 'deck.rocker': [-12, 12], 'deck.rockAt': [-6, 6], 'deck.rockF': [6, 18], 'deck.rockR': [6, 18], 'deck.dropLen': [14, 24], 'deck.dropAt': [-4, 4], 'measure.seatDepth': [0, 4], 'measure.piv': [30, 52], 'measure.cupDepth': [8, 14], 'measure.cupDia': [16, 20], 'measure.cupDuro': [78, 96], 'bushing.high': [12, 18], 'bushing.cupH': [2, 6], 'bushing.wall': [0, 30], 'wheels.width': [40, 70], 'wheels.lipR': [1, 10], 'wheels.coreDia': [34, 54], 'wheels.coreW': [28, 46] };
/* these say where or how something is that a board may not have, so it gets a usual one first */
const HAS = { 'deck.rocker': { flex: 35 }, 'deck.rockAt': { rocker: 10 }, 'deck.rockF': { rocker: 10 }, 'deck.rockR': { rocker: 10 }, 'deck.dropLen': { micro: 8 }, 'deck.dropAt': { micro: 8, dropLen: 12 }, 'deck.contour': { concave: 16 }, 'wheels.disc': { coreDia: 46, coreW: 44 }, 'wheels.face': { coreDia: 46, coreW: 44 } }, HUNG = { lb: 3, behind: 4, below: 30 };
const USUAL = {
  'weights.lb': [1, 4], 'weights.behind': [4, 14], 'weights.below': [10, 50],
  ...UNRIDDEN,
  'deck.length': [35, 41], 'deck.width': [8, 10], 'deck.wb': [17, 26], 'deck.micro': [0, 10], 'deck.flush': [0, 5], 'deck.stiff': [0, 95], 'deck.flex': [0, 45], 'deck.footF': [0, 4], 'deck.footR': [0, 4],
  'truck.angle': [-8, 8], 'truck.height': [-10, 10], 'truck.rake': [0, 12], 'truck.hanger': [105, 180], 'truck.riser': [0, 3],
  'measure.offset': [0, 15], 'measure.kpb': [24, 40], 'measure.bpa': [15, 30], 'measure.gap': [4, 11], 'measure.kpo': [-3, 7], 'stack.nut': [0, 10],
  'bushing.duro': [-8, 8], 'bushing.dia': [22, 26.5], 'bushing.reb': [35, 85], 'wheels.dia': [65, 80], 'wheels.patch': [36, 65], 'wheels.duro': [75, 86], 'wheels.core': [-60, 100], 'wheels.reb': [55, 90],
};
/* these are moved by so much from where the board has them, so that front and back keep their difference */
const BY = new Set(['truck.angle', 'truck.height', 'bushing.duro']);
const REAL = {
  'deck.width': { slowLeanDeg: 1, midLeanDeg: 1 }, 'deck.wb': { slowRadiusM: 1, midRadiusM: 1, wobbleMph: 1 }, 'deck.stiff': { midInMs: -1 }, 'deck.rocker': { popCm: -1 }, 'deck.flex': { popCm: 1, midRadiusM: -1, shimmyDeg: 1, wobbleMph: -1 },
  'truck.angle': { slowRadiusM: -1, midRadiusM: -1, wobbleMph: -1 }, 'truck.height': { slowRadiusM: -1, midRadiusM: -1, wobbleMph: -1 }, 'truck.rake': { slowRadiusM: -1 }, 'truck.hanger': { midInMs: 1, gripG: -1, wobbleMph: 1 }, 'truck.riser': { slowRadiusM: -1, wobbleMph: -1 },
  'stack.nut': { slowLeanDeg: -1 }, 'bushing.duro': { slowLeanDeg: -1, wobbleMph: 1 }, 'bushing.dia': { slowLeanDeg: -1 }, 'bushing.reb': { midUprightMs: -1 },
  'bushing.shape': ['barrel', 'cone', { slowLeanDeg: -1 }], 'bushing.washer': ['cup', 'small_flat', { slowLeanDeg: -1 }], 'measure.seat': ['flat', 'cb', { slowLeanDeg: 1 }],
  'wheels.dia': { topMph: 1, rollOutM: 1, to30s: 1 }, 'wheels.patch': { gripG: 1, slowG: 1 }, 'wheels.duro': { gripG: -1, slowG: -1, holdDeg: 1 }, 'wheels.lip': ['round', 'square', { gripG: -1, slowG: -1 }], 'wheels.core': { gripG: 1 }, 'wheels.reb': { rollOutM: 1, topMph: 1, fadePct: -1 }, 'wheels.skin': ['mold', 'stone', { slowG: 1, fadePct: 1 }],
  weight: { topMph: 1, slowLeanDeg: 1 }, 'gear.strength': { pushMph: 1 }, 'gear.push': { pushTopMph: 1 }, 'gear.skill': { lostPct: -1 }, 'gear.top': ['suit', 'hoodie', { topMph: 1 }],
};

const copy = (o) => structuredClone(o), ENDS = ['front', 'rear'], SIDES = ['bs', 'rs'], cut = (v, f) => Math.min(f.max, Math.max(f.min, v)), tidy = (v) => Math.round(v * 100) / 100;
/** Every setting: { key, name, unit, list?, ways: [{ way, base, at: [{ v, usual, setup(base) }] }] }. A way is what is turned: both trucks or one, both bushings of each or one of them. One alone is only tried where people set it. put(build, { v, by }) turns it to any value; by: v is how much more than the board has. field: its row in workshop.js, with least and most. */
export function settings({ fine = 0, all = false } = {}) { // fine: so many even steps across what people use, in place of three. all: also what no ride knows yet, for the detailed models (tools/gear-lab)
  const out = [], even = (a, b, least, most) => [...new Set([least, ...Array.from({ length: fine }, (_, i) => tidy(a + (b - a) * i / (fine - 1))), most])];
  const levels = (key, f, now) => {
    if (f.list) return f.list.map(([v, name]) => ({ v, name, usual: true })); if (BY.has(key)) { const [a, b] = USUAL[key], most = { 'truck.angle': 20, 'truck.height': 20, 'bushing.duro': 18 }[key]; if (fine) return even(a, b, -most, most).map((v) => ({ v, by: true, usual: v >= a && v <= b })); return [-most, a, b, most].map((v) => ({ v, by: true, usual: v === a || v === b })); }
    const [a, b] = USUAL[key] ?? [f.min, f.max]; return (fine ? even(a, b, f.min, f.max) : [...new Set([f.min, a, (a + b) / 2, b, f.max])]).map((v) => ({ v, usual: v >= a && v <= b }));
  };
  const add = (key, f, ways) => out.push({ key, name: f.name, unit: f.unit || '', list: f.list, soon: !!f.soon, field: f, ways: Object.entries(ways).map(([way, put]) => ({ way, put, at: levels(key, f).filter((q) => f.list || q.usual || !/front|rear|bs|rs/.test(way)).map((q) => ({ ...q, setup: (base) => { const s = copy(base); put(s.build, q); return s; } })) })) });
  const val = (o, f, q) => (q.by ? tidy(cut(o[f.key] + q.v, f)) : q.v);
  const live = (list) => list.filter((f) => all || !f.soon); // what no ride knows yet can't be measured
  for (const f of live(DECK)) add(`deck.${f.key}`, f, { '': (b, q) => { for (const k in HAS[`deck.${f.key}`]) setDeck(b, k, HAS[`deck.${f.key}`][k]); if (f.key === 'wb') b.length = Math.min(42, Math.max(b.length, shortest({ ...b, wb: q.v }))); setDeck(b, f.key, q.v); } }); // as the page does it: neither length nor wheelbase moves the other. Trucks further apart than the wood reaches get a longer deck
  for (const f of live(WEIGHT)) add(`weights.${f.key}`, f, { '': (b, q) => { b.weights = [{ ...HUNG, [f.key]: q.v }]; } });
  const truck = (group, list) => { for (const f of live(list)) { const put = (ends) => (b, q) => { for (const e of ends) if (f.key === 'height') b[e].bpa = withHeight(b[e], cut(q.by ? heightOf(b[e]) + q.v : q.v, f)); else if (f.key === 'angle') setAngle(b[e], val(b[e], f, q)); else { b[e][f.key] = val(b[e], f, q); if (f.key === 'seatDepth') b[e].seat = 'cb'; /* a flat seat has no depth */ if (f.key === 'tall' /* as the page does it */) b[e].bs.high = b[e].rs.high = HIGH[q.v]; } }; add(`${group}.${f.key}`, f, { both: put(ENDS), front: put(['front']), rear: put(['rear']) }); } };
  truck('truck', TRUCK); truck('measure', MEASURES); truck('stack', STACK);
  for (const f of live(BUSHING)) { const put = (ends, sides) => (b, q) => { for (const e of ends) for (const s of sides) { if (f.key === 'cupH' || f.key === 'wall') b[e][s].washer = 'large_cup'; /* a flat washer has no wall to change */ b[e][s][f.key] = val(b[e][s], f, q); } }; add(`bushing.${f.key}`, f, { both: put(ENDS, SIDES), front: put(['front'], SIDES), rear: put(['rear'], SIDES), bs: put(ENDS, ['bs']), rs: put(ENDS, ['rs']) }); }
  for (const f of live(WHEELS)) add(`wheels.${f.key}`, f, { '': (b, q) => { const w = b.wheels, rim = w.width - w.patch; Object.assign(w, HAS[`wheels.${f.key}`]); w[f.key] = q.v; if (f.key === 'lip') Object.assign(w, lipped(w)); if (f.key === 'patch') w.width = Math.min(WHEELS.find((o) => o.key === 'width').max, w.patch + rim); if (f.key === 'width') w.width = Math.max(w.width, w.patch); } }); // as the page does it (open/bench.js `along`): other lips are another edge, a wider patch a wider wheel
  out.push({ key: 'weight', name: 'Your weight', unit: 'lb', ways: [{ way: '', at: [90, 140, 200, 260, 350].map((v) => ({ v, usual: v >= 140 && v <= 260, setup: (base) => ({ ...copy(base), lb: v }) })) }] });
  /* the skater page. Rows that belong to a board of the sliders are tried on one */
  for (const r of TABS.flatMap((t) => t.rows)) {
    if (r.kind === 'color') continue; const list = r.key === 'stance' ? [['goofy', 'Goofy'], ['regular', 'Regular']] : r.list, own = !!r.own;
    const at = (list ? list.map(([v, name]) => ({ v, name })) : [0, 0.25, 0.5, 0.75, 1].map((v) => ({ v }))).map((q) => ({ ...q, usual: true, setup: (base) => (own || r.key === 'setup' ? { ...(r.key === 'setup' && q.v !== 'own' ? { preset: q.v } : {}), gear: { [r.key]: q.v } } : { ...copy(base), gear: { [r.key]: q.v } }) }));
    out.push({ key: `gear.${r.key}`, name: r.name, unit: '', list, once: own || r.key === 'setup', ways: [{ way: '', at }] });
  }
  for (const s of out) s.real = REAL[s.key]; return out;
}
export const BASES = { none: 'No kick', single: 'Single kick', double: 'Double kick' };
export const baseOf = (shape) => ({ build: freshBuild(shape), lb: 200 });
