// The gear bench's wheel table in the ride: site/v3/game/skater/bench_wheels.js, compileWheel in hardware.js. Guide: tools/gear-lab/README.md, "Beside the live game".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRESETS, compileWheel, wheelByRule, mountBoard, WHEEL_RANGE } from '../../site/v3/game/skater/hardware.js';
import { BENCH, USUAL, benchRatios, benchUrethane } from '../../site/v3/game/skater/bench_wheels.js';
import TABLE from '../../site/v3/game/skater/bench_wheels_table.js';
import { specOf, freshBuild, packOwn, unpack } from '../../site/v3/game/skater/workshop.js';
import { read } from '../../tools/gear-lab/table.mjs';
import { AXES, gameCopy } from '../../tools/gear-lab/live_wheels.mjs';

const TOOLS = JSON.parse(readFileSync(new URL('../../tools/gear-lab/tables/live_wheels.json', import.meta.url), 'utf8'));
const LIPS = ['round', 'beveled', 'square', 'thin_square'], KEYS = ['muPeak', 'alphaPeakRad', 'cornerStiff', 'muSlideBase'];
const usual = (lipProfile) => ({ diameter: USUAL.dia / 1e3, contactPatch: USUAL.patch / 1e3, duroA: USUAL.duro, rebound: USUAL.rebound, lipProfile });
const withShare = (share, fn) => { const was = BENCH.share; BENCH.share = share; try { return fn(); } finally { BENCH.share = was; } };

test('the game ships the bench at half strength', () => { assert.equal(BENCH.share, 0.5); });

test('the usual wheel rides exactly as the rules say, with any lips, at any share', () => {
  for (const share of [0.25, 0.5, 1]) for (const lip of LIPS) assert.deepEqual(withShare(share, () => compileWheel(usual(lip))), wheelByRule(usual(lip)), `${lip} lips at share ${share}`);
  const r = benchRatios(USUAL); assert.deepEqual(r, { peak: 1, stiff: 1, slide: 1 });
});

test('the usual wheel is the single kick\'s own: the kick boards keep the grip the skater\'s short flicks are tuned on', () => {
  const w = PRESETS.freeride.wheels; assert.deepEqual([w.duroA, w.rebound, Math.round(w.contactPatch * 1e3), Math.round(w.diameter * 1e3)], [USUAL.duro, USUAL.rebound, USUAL.patch, USUAL.dia]);
  for (const share of [0.5, 1]) assert.deepEqual(withShare(share, () => mountBoard(PRESETS.freeride).wheel), wheelByRule(w, PRESETS.freeride.bearings), `single kick at share ${share}`);
  const c = PRESETS.cruiser, got = compileWheel(c.wheels, c.bearings), rule = wheelByRule(c.wheels, c.bearings); for (const k of KEYS) assert.ok(Math.abs(got[k] / rule[k] - 1) < 0.025, `double kick, ${k}: ${(got[k] / rule[k]).toFixed(3)}`);
  const race = PRESETS.ryan_zm1, less = compileWheel(race.wheels, race.bearings).muPeak / wheelByRule(race.wheels, race.bearings).muPeak; assert.ok(less > 0.86 && less < 0.94, `the race board's lively wheels carry the change: ${less.toFixed(3)} of their limit by the rules`);
});

test('share 0 is the rules alone, for every ready-made board', () => {
  for (const k of Object.keys(PRESETS)) { const w = PRESETS[k].wheels, b = PRESETS[k].bearings; assert.deepEqual(withShare(0, () => compileWheel(w, b)), wheelByRule(w, b), k); assert.deepEqual(withShare(0, () => mountBoard(PRESETS[k]).wheel), wheelByRule(w, b), `${k}, mounted`); }
});

test('only the limit, its slip angle, the stiffness and sliding grip change; everything else stays the rules\'', () => {
  const wheel = { diameter: 0.07, contactPatch: 0.04, duroA: 86, rebound: 0.5, lipProfile: 'round' }, got = compileWheel(wheel), rule = wheelByRule(wheel);
  for (const k of Object.keys(rule)) { if (KEYS.includes(k)) assert.notEqual(got[k], rule[k], k); else assert.deepEqual(got[k], rule[k], k); }
  assert.ok(Math.abs(got.cornerStiff - 1.42 * got.muPeak / got.alphaPeakRad) < 1e-9, 'the curve keeps the rules\' shape: stiffness is 1.42 times the limit over its slip angle');
});

test('each number lies between the rules\' and the bench\'s, half way in proportion; share 1 is the bench\'s ratio on the usual wheel', () => {
  const wheel = { diameter: 0.076, contactPatch: 0.065, duroA: 92, rebound: 0.55, lipProfile: 'square' }, rule = wheelByRule(wheel), base = wheelByRule(usual('square')), r = benchRatios({ duro: 92, rebound: 0.55, patch: 65, dia: 76 });
  const full = benchUrethane(wheel, wheelByRule, 1), half = benchUrethane(wheel, wheelByRule, 0.5); // no range given: nothing held back
  assert.ok(Math.abs(full.muPeak / (base.muPeak * r.peak) - 1) < 1e-12); assert.ok(Math.abs(full.muSlideBase / (base.muSlideBase * r.slide) - 1) < 1e-12);
  assert.ok(Math.abs(wheelByRule({ ...wheel, urethane: full }).cornerStiff / (base.cornerStiff * r.stiff) - 1) < 1e-12, 'the bench\'s stiffness arrives through the slip angle');
  for (const k of Object.keys(half)) assert.ok(Math.abs(half[k] / Math.sqrt(rule[k] * full[k]) - 1) < 1e-12, k);
  assert.deepEqual(Object.keys(half).sort(), ['alphaPeakRad', 'muPeak', 'muSlideBase']);
});

test('no wheel the workshop can build leaves the range the rules allow a wheel, at any share', () => {
  for (const share of [0.5, 1]) withShare(share, () => { for (const lipProfile of LIPS) for (const duroA of [72, 78, 92]) for (const rebound of [0.4, 0.75, 0.95]) for (const contactPatch of [0.028, 0.052, 0.075]) for (const diameter of [0.058, 0.085]) {
    const w = compileWheel({ diameter, contactPatch, duroA, rebound, lipProfile }), where = `${lipProfile} ${duroA}A ${rebound} ${contactPatch} ${diameter} at share ${share}`;
    for (const k of Object.keys(WHEEL_RANGE)) assert.ok(w[k] >= WHEEL_RANGE[k][0] && w[k] <= WHEEL_RANGE[k][1], `${k} ${w[k]}: ${where}`); assert.ok(w.muSlideBase <= w.muPeak, where); } });
  const wide = { diameter: 0.076, contactPatch: 0.065, duroA: 72, rebound: 0.4, lipProfile: 'thin_square' }; assert.ok(benchUrethane(wide, wheelByRule, 1).muPeak > 1.9, 'held back for a reason: unchecked, a soft dead wheel with wide sharp lips would grip twice its load');
});

test('the bench\'s word, as the ride now has it: harder wheels and livelier urethane grip less, more so than by the rules', () => {
  const limit = (o, fn = compileWheel) => fn({ ...usual('beveled'), ...o }).muPeak, slide = (o, fn = compileWheel) => { const w = fn({ ...usual('beveled'), ...o }); return w.muSlideBase / (1 + 10 / w.speedHalfV); };
  let was = Infinity; for (const duroA of [72, 75, 78, 82, 86, 92]) { const m = limit({ duroA }); assert.ok(m < was, `${duroA}A: ${m}`); was = m; }
  was = Infinity; for (const rebound of [0.4, 0.55, 0.75, 0.9, 0.95]) { const m = limit({ rebound }); assert.ok(m < was, `rebound ${rebound}: ${m}`); was = m; }
  assert.ok(limit({ duroA: 86 }) < limit({ duroA: 86 }, wheelByRule) && limit({ duroA: 72 }) > limit({ duroA: 72 }, wheelByRule), 'hardness counts more than by the rules');
  assert.ok(limit({ rebound: 0.55 }) > limit({ rebound: 0.55 }, wheelByRule) + 0.05 && limit({ rebound: 0.95 }) < limit({ rebound: 0.95 }, wheelByRule) - 0.05, 'rebound counts far more than by the rules');
  // George's wheels (tools/gear-lab/README.md): a lively 75A gives up its grip gently, a dead 82A of the same shape holds more and drops further once it slides
  const snakes = { diameter: 0.069, contactPatch: 0.044, duroA: 75, rebound: 0.88, lipProfile: 'round' }, dead = { ...snakes, duroA: 82, rebound: 0.6 }, drop = (o) => limit(o) - slide(o);
  assert.ok(limit(dead) > limit(snakes), 'the 82A of low rebound holds more than the lively 75A'); assert.ok(drop(dead) > drop(snakes) + 0.1, `and drops further into the slide: ${drop(dead).toFixed(2)} against ${drop(snakes).toFixed(2)}`);
});

test('ready-made and built boards follow one rule: the same wheel rides the same on both', () => {
  const p = PRESETS.freeride, build = freshBuild('single'), own = specOf(build, 180);
  assert.deepEqual(compileWheel(own.wheels, own.bearings), compileWheel({ ...own.wheels }, own.bearings));
  const same = { diameter: 0.072, contactPatch: 0.044, duroA: 82, rebound: 0.6, lipProfile: 'beveled', lipR: 5, massEach: 0.17 };
  const { layers, skin, left, ...built } = mountBoard({ ...own, wheels: { ...own.wheels, ...same }, bearings: p.bearings }).wheel; assert.ok(layers && left); assert.equal(skin, false); // how it warms and wears is a workshop board's alone (warm_wheels.js, wheel_wear.js)
  assert.deepEqual(mountBoard({ ...p, wheels: { ...p.wheels, ...same } }).wheel, built);
  assert.notDeepEqual(mountBoard(PRESETS.ryan_zm1).wheel, withShare(0, () => mountBoard(PRESETS.ryan_zm1).wheel), 'the race board\'s lively 76A wheels follow the bench too');
  const sent = packOwn({ lb: 180, build }); assert.deepEqual(mountBoard(specOf(unpack(sent.slice(2)), sent[0])).wheel, mountBoard(own).wheel, 'a board handed to the online server as numbers mounts the same wheel there');
});

test('lips on his own board differ as little as the gear bench finds, on a ready-made one as the body learned them', () => {
  const p = PRESETS.freeride, own = specOf(freshBuild('single'), 180), LIPS = { square: 1.5, thin_square: 2.5, beveled: 5, round: 9 }, on = (base) => Object.fromEntries(Object.entries(LIPS).map(([lipProfile, lipR]) => [lipProfile, mountBoard({ ...base, wheels: { ...base.wheels, lipProfile, lipR } }).wheel])), mine = on(own), sold = on(p);
  for (const lip in LIPS) for (const k of ['muPeak', 'muSlideBase', 'alphaPeakRad']) assert.ok(Math.abs(mine[lip][k] / mine.beveled[k] - 1) < 0.05, `${lip} ${k}: ${mine[lip][k] / mine.beveled[k]}`);
  assert.ok(mine.thin_square.muPeak > mine.square.muPeak, 'a thin lip holds more than a thick one of the same edge'); assert.ok(sold.square.muPeak > 1.15 * sold.round.muPeak);
});

test('a wheel that brings its own numbers keeps them', () => {
  const urethane = { muPeak: 0.9, muSlideBase: 0.5, alphaPeakRad: 0.14, cornerStiff: 9 }, got = compileWheel({ ...PRESETS.freeride.wheels, urethane });
  for (const k of Object.keys(urethane)) assert.equal(got[k], urethane[k], k);
});

test('the game reads the table as the bench does: its own reader against tools/gear-lab/table.mjs, on and between the grid and past its edges', () => {
  const names = { peak: 'muPeak', stiff: 'cornerStiff', slide: 'slide10' }, base = {}; for (const k of Object.keys(names)) base[k] = read(TOOLS, names[k])(USUAL.duro, USUAL.rebound, USUAL.patch, USUAL.dia);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, span = (a, over) => { const lo = a[0], hi = a[a.length - 1]; return lo - over * (hi - lo) + rnd() * (1 + 2 * over) * (hi - lo); };
  for (let i = 0; i < 400; i++) { const onGrid = i < 100, v = AXES.map((a) => (onGrid ? a.values[Math.floor(rnd() * a.values.length)] : span(a.values, 0.1))), r = benchRatios({ duro: v[0], rebound: v[1], patch: v[2], dia: v[3] });
    for (const k of Object.keys(names)) assert.ok(Math.abs(r[k] - read(TOOLS, names[k])(...v) / base[k]) < 1e-12, `${k} at ${v}`); }
});

test('the game\'s copy of the table is the bench\'s table: `live_wheels.mjs game` would write the same file', () => {
  assert.equal(readFileSync(new URL('../../site/v3/game/skater/bench_wheels_table.js', import.meta.url), 'utf8'), gameCopy(TOOLS));
  assert.deepEqual(TABLE.axes, AXES.map((a) => a.values)); const n = TABLE.axes.reduce((m, a) => m * a.length, 1); for (const k of ['peak', 'stiff', 'slide']) { assert.equal(TABLE[k].length, n, k); assert.ok(TABLE[k].every((v) => Number.isFinite(v) && v > 0), k); }
});

test('the ride reads only repeatable arithmetic: no Math.pow, exp, log or trig in the reader, only rounding', () => {
  const src = readFileSync(new URL('../../site/v3/game/skater/bench_wheels.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual([...new Set(src.match(/Math\.\w+/g) || [])], ['Math.round']);
});
