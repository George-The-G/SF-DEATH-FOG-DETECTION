/* The computer rider one can skate with (site/v3/game/partner/): he gets down a real road, takes back a corner he got wrong without changing what was shown, and the page only follows him. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadStreets } from '../../site/v3/game/world/roads.js';
import { courseOf } from '../../site/v3/game/partner/course.js';
import { createRider } from '../../site/v3/game/partner/rider.js';
import { createInstinct } from '../../site/v3/game/partner/instinct.js';
import { INSTINCT } from '../../site/v3/game/partner/instinct_weights.js';
import { createLead, LEAD } from '../../site/v3/game/partner/lead.js';
import { GEAR } from '../../site/v3/game/partner/gear.js';
import { createPartner, wayAt, START } from '../../site/v3/game/partner/index.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createHilltop, hilltopOf } from '../../site/v3/game/open/hilltop.js';

const base = new URL('../../site/v3/', import.meta.url).href, read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const { graph, routes } = await loadStreets({ base, dataDir: 'game/tracks/tuna-canyon/', read }), course = courseOf(graph, routes[0].poly);
const rider = (seed, s = 50) => { const r = createRider(course, { seed, sim: GEAR, instinct: createInstinct(INSTINCT), checks: 6 }); r.start(s, 2); return r; };

test('he rides a kilometre and a half of a steep canyon road and stays on it', () => {
  const r = rider(5), L = createLead(r, 1600); let shown = 0, wide = 0, last = null, jumps = 0;
  const mind = rider(1).sim;
  while (!L.over || shown < L.made) {
    while (L.ride(shown)); const t = L.take(shown + 180); shown += 60;
    for (let i = 0; i < t.n; i++) { mind.load(t.rows.subarray(i * L.width, (i + 1) * L.width)); const s = mind.s, at = { x: s.x, z: s.z, v: s.speed }; if (last && Math.hypot(at.x - last.x, at.z - last.z) > at.v / 60 + 0.05) jumps++; last = at; if (i % 20 === 0) wide = Math.max(wide, Math.abs(course.projectRoute(s.x, s.z).lat)); }
  }
  assert.ok(r.me.s >= 1600, `ended at ${r.me.s.toFixed(0)} m`); assert.ok(wide < LEAD.off + 0.5, `${wide.toFixed(1)} m from the middle`); assert.equal(jumps, 0, 'what is shown is one ride, whatever was taken back');
});

test('going back to a place and riding on gives exactly that place, then something else', () => {
  const r = rider(3, 900); for (let i = 0; i < 400; i++) r.step(); const o = r.save(), x = r.sim.s.x; const ride = () => { for (let i = 0; i < 300; i++) r.step(); return r.sim.s.x; };
  const a = ride(); r.load(o); assert.equal(r.sim.s.x, x); assert.ok(Math.abs(ride() - a) < 40); r.load(o, 1); assert.notEqual(ride(), a);
});

test('a miss is taken back while nobody has seen it, and let be when it is too late', () => {
  let s = 0, tries = 0; const fake = { sim: { s: { speed: 10 }, save: () => new Float64Array([s]) }, save: () => s, load: (v) => { s = v; tries++; }, step() { s += 1 / 6; return { s, lat: s > 100 && tries < 2 ? 5 : 0, lost: 0, sim: fake.sim }; } };
  const L = createLead(fake, 200), seen = []; let shown = 0; for (let i = 0; i < 60 && !(L.over && seen.length === L.made); i++) { while (L.ride(shown)); const t = L.take(shown + 180); assert.equal(t.from, seen.length + 1); seen.push(...t.rows); shown += 60; }
  assert.equal(L.stats.again, 2); assert.ok(seen.every((v, i) => !i || Math.abs(v - seen[i - 1] - 1 / 6) < 1e-9), 'every tick once, in order'); assert.ok(seen.at(-1) >= 200);
});

test('on the page he waits until the player rolls, follows what the background sent, and starts again where the player is put', () => {
  const sent = [], w = { postMessage: (m) => sent.push(m), terminate() {} }, sim = { s: { x: 0, z: 0, h: 0, speed: 0 }, load(r) { sim.s.x = r[0]; }, stepIntent() {} };
  const body = { s: { x: 0 }, sim, place() {}, step() { sim.stepIntent(); body.s.x = sim.s.x; } }, me = { x: 0, z: 0, speed: 0 };
  const p = createPartner({ body, base: 'b/', dir: 'd/', roadAt: (x) => (x < 5000 ? { id: 'r', s: x, length: 3000 } : null), blend: { keep() {}, mix: (s) => s }, make: () => w });
  p.step(me, false); assert.equal(sent.length, 0, 'nothing is worked out for nobody'); p.step(me, true); assert.equal(sent[0].route, 'r'); assert.equal(sent[0].ahead, START.ahead); assert.equal(p.look(0), null);
  const rows = Float64Array.from({ length: 40 }, (_, i) => i + 1); w.onmessage({ data: { go: 1, from: 1, n: 40, width: 1, rows, over: true } }); assert.equal(p.look(0).x, 1);
  for (let i = 0; i < 5; i++) p.step(me, true); assert.equal(body.s.x, 1); me.speed = 3; for (let i = 0; i < 9; i++) p.step(me, true); assert.equal(body.s.x, 10);
  for (let i = 0; i < 10; i++) p.step(me, true); assert.deepEqual(sent.at(-1), { go: 1, shown: 15 }); for (let i = 0; i < 40; i++) p.step(me, true); assert.equal(p.look(0), null, 'at the end he is gone');
  me.x = 500; p.step(me, true); assert.equal(sent.at(-1).x, 500); w.onmessage({ data: { go: 1, from: 1, n: 40, width: 1, rows, over: true } }); assert.equal(p.look(0), null, 'an old ride is not mixed in');
  w.onmessage({ data: { go: 2, from: 1, n: 40, width: 1, rows, over: false } }); assert.equal(p.look(0).x, 1); w.onmessage({ data: { go: 2, fail: 'broke' } }); assert.equal(p.look(0), null, 'one who cannot ride on is taken away'); assert.equal(p.stats.fail, 'broke');
  me.x = 9000; p.step(me, true); assert.equal(sent.at(-1).x, 500, 'off the road there is nobody');
});

test('the choice is kept with the others at the top of a road', () => { assert.equal(hilltopOf(null).company, 'none'); assert.equal(hilltopOf({ company: 'rider' }).company, 'rider'); assert.equal(hilltopOf({ company: 'toString' }).company, 'none'); });

test('every run of every level has him at its start, on that very run', async () => {
  for (const { id } of JSON.parse(readFileSync(new URL('game/tracks/catalog.json', base))).tracks) {
    const runs = (await loadStreets({ base, dataDir: `game/tracks/${id}/`, read })).routes.map(makeRoute), whole = runs.filter((r) => !r.of);
    for (const r of runs) { const w = wayAt(whole, r.start.x, r.start.z, r.of || r.id); assert.ok(w && w.length - w.s > 200, `${r.id}: nobody comes`); assert.equal(w.id, r.of || r.id); assert.ok(Math.abs(w.s - (r.a || 0)) < 15, `${r.id}: at ${w.s} m`); }
    for (const r of whole) assert.ok(wayAt(whole, r.start.x, r.start.z), `${r.id}: also when another run was begun last`);
  }
});

test('the panel at the top offers him only where he can come, and picking somebody stays in that row', () => {
  let panel, at; const menu = { showPanel: (p, f) => { panel = p; at = f; }, hide() {} }, open = (company) => { const h = createHilltop({ menu, go: { parts: () => null, hold() {}, resume() {}, company: () => company } }); h.open({ head: 'Top' }); return h; }, row = () => panel.sections.find((q) => q.kind === 'hilltop-company');
  open(false); assert.equal(row(), undefined); const h = open(true); assert.equal(row().sel, 'none'); panel.onPick('hilltop-company', 'rider'); assert.equal(h.value.company, 'rider'); assert.equal(row().sel, 'rider');
  panel.onPick('hilltop-company', 'none'); assert.equal(at, '[data-pick="hilltop-company"][data-id="none"]'); assert.equal(h.value.crowd, 'medium');
});
