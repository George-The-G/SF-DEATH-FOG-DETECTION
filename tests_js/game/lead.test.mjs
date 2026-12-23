/* The way down a run: its line, its corners, and what happens after a wrong turn. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as W from '../../site/v3/game/world/index.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createLead, layWay, at } from '../../site/v3/game/open/lead.js';
import { along } from '../../site/v3/game/modes/along.js';
import { leadWords } from '../../site/v3/game/ui/lead.js';

const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const data = await W.loadWorld({ base: new URL('../../site/v3/', import.meta.url).href, read }), world = W.createWorld(data), routes = data.routes.map(makeRoute), g = world.graph;
const wayOf = (r) => layWay(world, r.px.map((x, i) => [x, r.pz[i]])), rider = (x, z, h, v = 8) => ({ x, z, h, vx: Math.cos(h) * v, vz: Math.sin(h) * v });
const turnAt = (r, s) => { const a = r.at(s - 14, {}), b = r.at(s + 14, {}); return Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz) * 180 / Math.PI; };

test('the line of every run stays on the street', () => {
  for (const r of routes) { const w = wayOf(r), o = {}; for (let i = 0; i < w.n; i++) { world.surface(w.x[i], w.z[i], w.tx[i], w.tz[i], o, w.y[i]); assert.ok(o.onRoad, `${r.id} at ${w.s[i]}`); } }
});

test('every change of street with a real corner is marked, to the right side and with the name of the new street', () => {
  let n = 0;
  data.routes.forEach((d, k) => {
    const r = routes[k], w = wayOf(r); let arc = -(d.s0 || 0); if (d.edges[0][1] < 0) arc = -(g.edgeLen[d.edges[0][0]] - d.s0);
    d.edges.forEach(([e], i) => {
      const was = i ? d.edges[i - 1][0] : e, a = i ? turnAt(r, arc) : 0;
      if (i && g.edgeStreet[was] !== g.edgeStreet[e] && Math.abs(a) > 60 && arc > 20 && arc < r.length - 20) {
        const t = w.turns.find((q) => Math.abs(q.s - arc * w.length / r.length) < 30); assert.ok(t, `${r.id}: ${g.streets[g.edgeStreet[e]]} at ${arc}`); assert.equal(Math.sign(t.angle), Math.sign(a)); assert.ok(w.turns.some((q) => q.name === g.streets[g.edgeStreet[e]])); n++;
      }
      arc += g.edgeLen[e];
    });
  });
  assert.ok(n >= 12, `${n} corners checked`);
});

test('on the run the guide counts down to the next corner; after a missed one it shows a way back without a climb, or says there is none', () => {
  const L = createLead({ world }); let missed = 0, back = 0;
  for (const r of routes) {
    L.set(r); const w = L.run;
    for (const t of w.turns) {
      const i = at(w, t.s - 40), c = L.look(rider(w.x[i], w.z[i], Math.atan2(w.tz[i], w.tx[i])), 0.1); assert.ok(c.on && !c.back); assert.ok(c.turn && c.dist < 45, `${r.id} ${t.name}`);
      const p = world.nearestRoad(t.x + Math.cos(t.h) * 40, t.z + Math.sin(t.h) * 40, 20); if (!p) continue; let q; for (let k = 0; k < 9; k++) q = L.look(rider(p.x, p.z, t.h), 0.1);
      if (q.on) continue; missed++; assert.ok(q.stuck !== !!q.way); if (q.stuck) continue; back++;
      let up = 0; for (let k = 1; k < q.way.n; k++) up += Math.max(0, q.way.y[k] - q.way.y[k - 1]); assert.ok(up < 25, `${r.id} ${t.name}: ${up} m up`); // the way back itself is under 10 m; the rest is the run it leads into
      const e = q.way.n - 1; assert.ok(Math.min(...Array.from(w.x, (x, k) => Math.hypot(x - q.way.x[e], w.z[k] - q.way.z[e]))) < 6, 'it ends on the run');
    }
  }
  assert.ok(missed > 5 && back > 5, `${back} of ${missed}`);
});

test('progress goes on where you ride onto the run again, and not by crossing it or by standing near it', () => {
  const r = routes.find((q) => q.id === 'ggh-green'), pr = {}, q = r.at(900, {}), h = Math.atan2(q.tz, q.tx);
  assert.ok(Math.abs(along(r, rider(q.x, q.z, h), 300, pr) - 900) < 1); assert.equal(along(r, rider(q.x, q.z, h + Math.PI / 2), 300, pr), 300); assert.equal(along(r, rider(q.x, q.z, h, 0), 300, pr), 300);
  assert.equal(along(r, rider(q.x - q.tz * 20, q.z + q.tx * 20, h), 300, pr), 300); assert.equal(along(r, rider(q.x, q.z, h), 1200, pr), 1200, 'never back');
});

test('the words: early enough for the speed, and short', () => {
  const c = { on: true, back: false, stuck: false, around: false, turn: { angle: 92, name: 'Judah Street' }, dist: 70, then: null };
  assert.equal(leadWords(c, 5, true), null); assert.deepEqual(leadWords(c, 14, true), { angle: 92, name: 'Judah Street', note: 'Right, 70 m' });
  assert.equal(leadWords({ ...c, around: true }, 5, true).name, 'Turn around'); assert.equal(leadWords({ ...c, stuck: true, turn: null }, 5, false), null); assert.equal(leadWords(null, 5, true), null);
});
