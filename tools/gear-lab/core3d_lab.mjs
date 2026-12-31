/* Core shapes against each other. Guide: README.md beside this file, "Core shapes".
     node tools/gear-lab/core3d_lab.mjs compare [name ...]    ride, lips and grip of the cores in core_shapes.mjs (all of them: about a minute on four cores)
     node tools/gear-lab/core3d_lab.mjs spokes [name ...]     over a spoke against between two, solved all the way round (a minute and a half)
     node tools/gear-lab/core3d_lab.mjs mesh [name]           the same wheel on finer blocks
     node tools/gear-lab/core3d_lab.mjs against [name]        a wheel of reference.mjs beside wheel3d.mjs's table (large deformation), at every sink and both ways
     node tools/gear-lab/core3d_lab.mjs strips <out.json>     load across the width at side forces from -0.8 to 0.8 of the load, for 14 wheels at two loads (what lip_load.js is fitted to)
     node tools/gear-lab/core3d_lab.mjs sizes <out.json>      how much a wheel gives, down and sideways, by size, width, place and form of its core (what wheelShape in skater/workshop.js is fitted to; two minutes)
     node tools/gear-lab/core3d_lab.mjs draw <out.svg> [name ...]   cut through the wheels in a hard corner, as they bend */
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { writeFileSync } from 'node:fs';
import { wheelOn, contact, spoked } from './core3d.mjs';
import { SHAPES, SPOKED, FORMS, drawn, LOAD, DURO, thaneMPa } from './core_shapes.mjs';
import { wheelOf, strips } from './wheel.mjs';
import { urethane } from './urethane.mjs';
import { frictionTable, ROADS } from './friction.mjs';
import { summary } from './summary.mjs';
import { shapeOf } from './wheel3d.mjs';
import { solvedOf } from './wheel3d_store.mjs';
import { WHEELS } from './reference.mjs';

const F = LOAD / thaneMPa, FAST = { step: 1.1, reach: 10, tol: 2e-4, mesh: { lip: 1.1, most: 3.2, deep: 5 } }, SHOVES = [0.25, 0.7, 1.3, 2, 2.8, 3.7, 4.8], LIP = 8; // LIP: mm of running surface counted as the lip
const { abs } = Math, q = (s) => s.Fy / s.Fz;
/** A solved value read at side force `side` (of the load), straight between the states beside it. */
const read = (states, side, get) => { let k = 1; while (k < states.length - 1 && q(states[k]) < side) k++; const A = states[k - 1], B = states[k], f = Math.max(0, Math.min(1, (side - q(A)) / (q(B) - q(A)))); return get(A) + f * (get(B) - get(A)); };

/** One wheel under LOAD, pushed both ways until the side force passes the load. */
export function ride(w, fast = FAST) {
  const { m, gives, on } = wheelOn(w, fast), states = [], keep = (s) => { const a = on.across(); return { ...s, line: a.map((r) => r.line), a: a.map((r) => r.a), load: a.map((r) => r.load), lipOut: a[0].dy, lipIn: a.at(-1).dy, peak: Math.max(...a.map((r) => r.peak)) }; };
  for (const dir of [-1, 1]) { on.reset(); let s = on.carry(F); if (!s) throw new Error('the wheel would not settle'); if (dir < 0) states.push(keep(s)); for (const v of SHOVES) { s = on.carry(F, dir * v); if (!s) break; states.push(keep(s)); if (abs(q(s)) > 1.05) break; } }
  states.sort((a, b) => q(a) - q(b)); const deep = states.find((s) => s.shove === 0).sink; on.reset(); const lo = on.to(0.95 * deep), hi = on.to(1.05 * deep), y = m.top.map((t) => t.y), dy = [...m.line], still = states.find((s) => s.shove === 0), near = states.filter((s) => abs(s.shove) === SHOVES[0]);
  // a lip by itself: only the outer LIP mm find road (the edge of a crack), pressed 0.5 mm
  if ([w.patch, w.lipR].some(Array.isArray)) throw new Error('ride() takes the same patch and lipR on both sides: wheel.mjs knows no other wheel');
  const P = w.patch / 2, edge = contactOnly(m, gives, fast, (v) => v < LIP - P), e = edge.to(0.5), lead = (s) => s.load.reduce((t, v, j) => t + (y[j] < LIP - P ? v : 0), 0) / s.Fz;
  /* grip: the friction of wheel.mjs on this footprint */
  const spec = { dia: w.R * 2e-3, patch: w.patch / 1e3, width: w.width / 1e3, lipR: w.lipR / 1e3, duroA: DURO, rebound: 0.75, set: 0 }, mat = urethane(spec), W = wheelOf(spec), st = strips(W, mat), slim = states.map(({ Fz, Fy, line, a }) => ({ Fz, Fy, line, a })); st.solved = { y, dy, sinks: [{ sink: still.sink, states: slim }] }; const g = summary(spec, { load: LOAD, built: { m: mat, w: W, st, mu: frictionTable(mat, ROADS.asphalt) } });
  return { spring: (hi.Fz - lo.Fz) / (hi.sink - lo.sink) * thaneMPa, sink: still.sink, side: abs(near[1].Fy - near[0].Fy) / (2 * SHOVES[0]) * thaneMPa, lip: e.Fz / e.sink * thaneMPa, bend: abs(read(states, 0.8, (s) => s.lipOut)), lead: read(states, 0.8, lead), leadStraight: lead(still), centre: read(states, 0.8, (s) => s.centre), peak: read(states, 0.8, (s) => s.peak) * thaneMPa, grip: g.peak, slide: g.slide, stiff: g.stiff };
}
const contactOnly = (m, gives, fast, only) => contact(m, gives, { step: fast.step, reach: fast.reach, tol: fast.tol, only });
/** One phase of a spoked wheel (at: null smeared round, 0 over a spoke, 0.5 between two): sink (mm) straight down, and in a corner side force over load. What the spokes add is worked out again until the wheel under it stops moving; it goes with the forces in proportion, so each time only their change is solved. */
export function round({ w, n, at }) {
  const { m, on } = wheelOn(w, FAST), sp = at === null ? null : spoked(m, { n, at, top: 24 }); let F0 = null, E = null;
  const settle = (shove) => { let s = on.carry(F, shove), was = Infinity; if (!sp) return s; for (let i = 0; i < 15; i++) { const now = on.forces(sp.top), step = sp.extra(F0 ? now.map((v, k) => v.map((x, j) => x - F0[k][j])) : now, F0 ? 0.02 : 1e-3); E = E ? E.map((v, k) => v.map((x, j) => x + step[k][j])) : step; F0 = now; on.shift(E); s = on.carry(F, shove); if (!s) throw new Error('the spoked wheel would not settle'); if (abs(s.sink - was) < 1e-3) return s; was = s.sink; } throw new Error('spokes and road did not agree'); };
  const sink = settle(0).sink, s = settle(-2); return { sink, q: q(s) };
}
/** The section in a hard corner: outlines of its blocks after bending, and how much each is strained. */
export function bent(w, side = 0.85) {
  const { m, on } = wheelOn(w, { ...FAST, mesh: { lip: 0.8, most: 2, deep: 8 } }); let s = on.carry(F); for (const v of [0.5, 1, 1.6, 2.2, 2.8, 3.4, 4, 4.8]) { s = on.carry(F, -v); if (q(s) > side) break; } const U = on.field(), eff = (e, p) => { let a = 0, b = 0, c = 0; e.nodes.forEach((g, i) => { a += p.Nr[i] * U[3 * g]; b += p.Ny[i] * U[3 * g + 1]; c += p.Ny[i] * U[3 * g] + p.Nr[i] * U[3 * g + 1]; }); return Math.sqrt(2 / 3 * (a * a + b * b + (a + b) ** 2 + c * c / 2)); };
  return { q: q(s), sink: s.sink, shove: s.shove, R: w.R, blocks: m.blocks.map((e, k) => ({ part: e.part, open: e.fill < 1, strain: eff(e, m.pts[k][4]), line: [0, 1, 2, 5, 8, 7, 6, 3].map((i) => { const g = e.nodes[i]; return [m.Y[g] + U[3 * g + 1], m.Q[g] + U[3 * g]]; }), rest: [0, 1, 2, 5, 8, 7, 6, 3].map((i) => [m.Y[e.nodes[i]], m.Q[e.nodes[i]]]) })) };
}
/* wheel3d_store.mjs, which summary.mjs reads, listens for solves of its own in every worker: here its listener goes */
/** Load on every point across the running surface (N, y toward the board) at side forces `sides` of the load N; positive: the road pushes toward the board. reached: the side force the solve got to, each way. */
export function strips3(w, N, sides) {
  const { m, on } = wheelOn(w, FAST), states = [], F = N / thaneMPa; for (const dir of [-1, 1]) { on.reset(); let s = on.carry(F); if (!s) throw new Error('the wheel would not settle'); for (const v of [0, ...SHOVES, 6, 7.5]) { if (v) s = on.carry(F, dir * v); if (!s) break; if (v || dir < 0) states.push({ Fy: s.Fy, Fz: s.Fz, load: on.across().map((r) => r.load / s.Fz) }); if (abs(q(s)) > 0.85) break; } }
  states.sort((a, b) => q(a) - q(b)); return { y: m.top.map((t) => +t.y.toFixed(3)), dy: [...m.line].map((v) => +v.toFixed(3)), reached: [q(states[0]), q(states.at(-1))].map((v) => +v.toFixed(3)), at: Object.fromEntries(sides.map((side) => [side, m.top.map((_, j) => +(N * read(states, side, (s) => s.load[j])).toFixed(3))])) };
}
/** One path of a stored table, walked here: [sink, shove, load there, here, side force there, here, load's middle there, here]. */
export function beside({ name, k, dir }) { const s = shapeOf(wheelOf(WHEELS[name])), t = solvedOf(wheelOf(WHEELS[name])), { sink, states } = t.sinks[k], { on } = wheelOn({ R: s.R, patch: s.patch, lipR: s.lipR, width: s.width, core: { dia: s.coreDia, width: s.coreW, y: s.set * (s.width - s.coreW) / 2, ratio: Infinity } }, FAST); return states.filter((v) => (dir > 0 ? v.shove <= 0 : v.shove > 0)).sort((a, b) => abs(a.shove) - abs(b.shove)).map((x) => { const g = on.to(sink, x.shove); if (!g) throw new Error('would not settle'); return [sink, x.shove, x.Fz, g.Fz, x.Fy, g.Fy, x.line.reduce((n, v, j) => n + v * t.dy[j] * t.y[j], 0) / x.Fz, g.centre]; }); }
/** How far a wheel gives under LOAD (mm) and how far for each newton pushed sideways (mm/kN). */
export function gives({ w }) { const { on } = wheelOn(w, FAST), a = on.carry(F, -SHOVES[0]), b = on.reset() ?? on.carry(F), c = on.carry(F, SHOVES[0]); if (!a || !b || !c) throw new Error('the wheel would not settle'); return { down: +b.sink.toFixed(4), side: +(1e3 * 2 * SHOVES[0] / (abs(c.Fy - a.Fy) * thaneMPa)).toFixed(4) }; }
const WORK = { beside, gives, strips: ({ w, N, sides }) => strips3(w, N, sides), ride: ({ w, fast }) => ride(w, fast), round, bent: ({ w }) => bent(w) };
/** jobs: [[key, work, input]] -> { key: result }, on every processor core. */
export async function many(jobs) { const todo = [...jobs], got = {}; await Promise.all(Array.from({ length: Math.min(availableParallelism(), todo.length) }, () => new Promise((ok, bad) => { const t = new Worker(new URL(import.meta.url)), next = () => { const j = todo.shift(); if (j) t.postMessage(j); else { t.terminate(); ok(); } }; t.on('error', bad); t.on('message', ({ key, out, wrong }) => { if (wrong) bad(new Error(`${key}: ${wrong}`)); got[key] = out; next(); }); next(); }))); return got; }
if (!isMainThread) parentPort.removeAllListeners('message').on('message', ([key, work, input]) => { try { parentPort.postMessage({ key, out: WORK[work](input) }); } catch (e) { parentPort.postMessage({ key, wrong: e.message }); } });

const f = (v, d = 2, n = 8) => v.toFixed(d).padStart(n), HEAD = `${'N/mm'.padStart(8)}${'side'.padStart(8)}${'lip'.padStart(8)}${'bends'.padStart(8)}${'lead %'.padStart(8)}${'middle'.padStart(8)}${'MPa'.padStart(8)}${'grip'.padStart(8)}${'slide'.padStart(8)}`, row = (r) => f(r.spring, 0) + f(r.side, 0) + f(r.lip, 0) + f(r.bend) + f(r.lead * 100, 0) + f(r.centre, 1) + f(r.peak) + f(r.grip) + f(r.slide);
const pick = (all, names) => (names.length ? names : Object.keys(all)).map((k) => { if (!all[k]) { console.error(`No "${k}". Known: ${Object.keys(all).join(', ')}`); process.exit(2); } return [k, all[k]]; });
async function main([cmd = 'compare', ...names]) {
  if (cmd === 'compare') { const list = pick(SHAPES, names), got = await many(list.map(([k, s]) => [k, 'ride', { w: s.w }])); console.log(`${LOAD} N on ${DURO}A urethane. N/mm: how the wheel gives straight down; side: the same sideways; lip: the outer ${LIP} mm pressed alone. In a corner of 0.8 of the load: bends: how far (mm) the leading lip is dragged; lead: load on its outer ${LIP} mm; middle: where the load sits (mm from the wheel's middle); MPa: highest pressure.\n${''.padEnd(62)}${HEAD}`); for (const [k, s] of list) console.log(`${k.padEnd(12)}${s.says.padEnd(50).slice(0, 50)}${row(got[k])}`); }
  else if (cmd === 'spokes') { const list = pick(SPOKED, names), parts = await many(list.flatMap(([k, s]) => [['even', null], ['spoke', 0], ['gap', 0.5]].map(([p, at]) => [`${k} ${p}`, 'round', { w: s.w, n: s.n, at }]))), got = Object.fromEntries(list.map(([k]) => [k, { even: parts[`${k} even`], spoke: parts[`${k} spoke`], gap: parts[`${k} gap`] }])); console.log(`${''.padEnd(50)}sink, mm: smeared   spoke     gap   side force: smeared   spoke     gap`); for (const [k, s] of list) { const g = got[k]; console.log(`${k.padEnd(12)}${s.says.padEnd(44)}${f(g.even.sink, 3)}${f(g.spoke.sink, 3)}${f(g.gap.sink, 3)}${f(g.even.q, 3, 20)}${f(g.spoke.q, 3)}${f(g.gap.q, 3)}`); } }
  else if (cmd === 'mesh') { const [[k, s]] = pick(SHAPES, names.length ? names : ['valley3']), sets = { usual: FAST, finer: { step: 0.8, reach: 9, tol: 1e-4, mesh: { lip: 0.8, most: 2.4, deep: 7 } }, finest: { step: 0.6, reach: 9, tol: 1e-4, mesh: { lip: 0.6, most: 1.8, deep: 8, rim: 3, web: 4 } } }, got = await many(Object.entries(sets).map(([n, fast]) => [n, 'ride', { w: s.w, fast }])); console.log(`${k}: ${s.says}\n${''.padEnd(12)}${HEAD}`); for (const n of Object.keys(sets)) console.log(n.padEnd(12) + row(got[n])); }
  else if (cmd === 'against') { const name = names[0] ?? 'usual', t = WHEELS[name] && solvedOf(wheelOf(WHEELS[name])); if (!t) { console.error(`"${name}" has no table`); process.exit(2); } const got = await many(t.sinks.flatMap((_, k) => [1, -1].map((dir) => [`${k} ${dir}`, 'beside', { name, k, dir }]))); console.log('sink  shove   load: table  here   side: table  here   load\'s middle: table  here'); for (const k of t.sinks.keys()) for (const dir of [1, -1]) for (const r of got[`${k} ${dir}`]) console.log(`${f(r[0], 1, 4)}${f(r[1], 2, 7)}${f(r[2], 1, 13)}${f(r[3], 1, 6)}${f(r[4], 1, 13)}${f(r[5], 1, 6)}${f(r[6], 1, 22)}${f(r[7], 1, 6)}`); }
  else if (cmd === 'strips') {
    const list = []; for (const dia of [36, 52]) for (const width of [28, 46]) for (const set of [0, 0.5, 1]) list.push({ dia, width, set, lipThick: 8 }); for (const lipThick of [6, 11]) list.push({ dia: 44, width: 28, set: 0, lipThick });
    const jobs = list.flatMap((c, i) => [LOAD, 450].map((N) => [`${i} ${N}`, 'strips', { w: drawn({ dia: c.dia, width: c.width, rim: c.dia < 40 ? 2.5 : 3, y: c.set * (54.58 - c.width) / 2 }, { lipThick: c.lipThick }), N, sides: [-0.8, -0.4, 0, 0.4, 0.8] }])), got = await many(jobs);
    writeFileSync(names[0] ?? 'core_strips.json', JSON.stringify({ made: 'node tools/gear-lab/core3d_lab.mjs strips', wheel: { dia: 72, patch: 52, width: 56, lipR: 1.5, duroA: DURO }, units: 'mm; load in N on each point, y toward the board; side force over load, positive: the road pushes toward the board; set: 0 centred, 1 the core flush with the end of the board side lip (54.6 mm is solved of the 56)', wheels: list.flatMap((c, i) => [LOAD, 450].map((N) => ({ ...c, N, ...got[`${i} ${N}`] }))) }).replaceAll('{"dia"', '\n{"dia"') + '\n');
  }
  else if (cmd === 'sizes') {
    /* wheels as the board page draws them, 7 mm wider than their contact. At least 7 mm of urethane over the core */
    const list = [], CORES = [34, 40, 46, 52, 57], of = (R, patch, c, form = {}) => ({ R, patch, ...c, w: drawn({ dia: c.dia, width: c.width, y: c.set * (patch + 5 - c.width) / 2, hub: 13, rim: c.dia < 40 ? 2 : 3, edge: c.dia < 40 ? 2 : 3, ...form }, { R, patch, width: patch + 7, lipR: 5, lipThick: 8 }) });
    for (const R of [36, 40]) for (const dia of CORES) if (R - dia / 2 >= 7) for (const width of [20, 28, 36, 46]) list.push(of(R, 52, { dia, width, set: 0 })); for (const dia of [34, 46]) for (const width of [28, 36]) for (const set of [-0.8, 0.8]) list.push(of(36, 52, { dia, width, set })); for (const patch of [40, 62]) for (const dia of [34, 46]) list.push(of(36, patch, { dia, width: 28, set: 0 }));
    for (const [dia, width] of [[40, 36], [46, 44], [53, 46]]) for (const [form, c] of Object.entries(FORMS)) list.push({ ...of(40, 52, { dia, width, set: 0 }, c), form });
    const got = await many(list.map((c, i) => [i, 'gives', { w: c.w }])); writeFileSync(names[0] ?? 'core_sizes.json', JSON.stringify({ made: 'node tools/gear-lab/core3d_lab.mjs sizes', units: `mm; down: sink under ${LOAD} N on ${DURO}A; side: mm given sideways for each kN; set: 0 centred, 1 as far toward the board as is solved`, wheels: list.map(({ w, ...c }, i) => ({ ...c, ...got[i] })) }).replaceAll('{"R"', '\n{"R"') + '\n');
  }
  else if (cmd === 'draw') { const [out = 'cores.svg', ...rest] = names, list = pick(SHAPES, rest.length ? rest : ['dia36', 'base', 'dia52', 'width26', 'width48', 'valley45']), got = await many(list.flatMap(([k, s]) => [[k, 'bent', { w: s.w }], [`${k} ride`, 'ride', { w: s.w }]])); writeFileSync(out, picture(list.map(([k, s]) => { const r = got[`${k} ride`]; return { says: s.says, note: `lip holds ${r.lip.toFixed(0)} N/mm, whole wheel ${r.spring.toFixed(0)}`, ...got[k] }; }))); console.log(out); }
  else { console.error('compare, spokes, mesh, against, strips, sizes or draw'); process.exit(2); }
}
/** Cuts through the lower half of each wheel, the road under it, the leading lip on the left. */
export function picture(list, { cols = 3, k = 6, most = 0.25 } = {}) {
  const W = 400, H = 250, hue = (e) => { const t = Math.min(1, e / most), mix = (a, b) => Math.round(a + (b - a) * t); return `rgb(${mix(250, 176)},${mix(226, 32)},${mix(180, 48)})`; }; let g = '';
  list.forEach((s, i) => { const x0 = (i % cols) * W + W / 2, y0 = Math.floor(i / cols) * H + H - 34, X = (y) => x0 + k * y, Z = (r) => y0 - k * (s.R - s.sink - r), path = (l) => l.map((p, j) => `${j ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Z(p[1]).toFixed(1)}`).join('') + 'Z';
    g += `<text x="${x0 - W / 2 + 14}" y="${y0 - H + 58}" font-size="15" font-weight="600" fill="#1d2430">${s.says}</text><text x="${x0 - W / 2 + 14}" y="${y0 - H + 77}" font-size="13" fill="#5a6475">${s.note ?? ''}</text>`; for (const b of s.blocks) g += `<path d="${path(b.line)}" fill="${b.part === 'thane' ? hue(b.strain) : b.open ? '#b9c2cf' : '#56637a'}" stroke="${b.part === 'thane' ? hue(b.strain) : 'none'}" stroke-width=".6"/>`; g += `<path d="M${x0 - W / 2 + 14} ${y0}H${x0 + W / 2 - 14}" stroke="#1d2430" stroke-width="3"/>`; });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${cols * W}" height="${Math.ceil(list.length / cols) * H}" font-family="system-ui, sans-serif"><rect width="100%" height="100%" fill="#fff"/>${g}</svg>`;
}
if (isMainThread && process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) await main(process.argv.slice(2));
