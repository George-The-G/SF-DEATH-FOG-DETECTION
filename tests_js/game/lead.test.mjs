/* The way down a run: its line, its corners, and what happens after a wrong turn. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as W from '../../site/v3/game/world/index.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createLead, layWay, at } from '../../site/v3/game/open/lead.js';
import { createAlong } from '../../site/v3/game/modes/along.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { loadParts } from '../../site/v3/game/wire.js';
import { createPath, createRider } from '../../tools/game/playtest/bots.mjs';
import { leadWords } from '../../site/v3/game/ui/lead.js';
import { setUnits } from '../../site/v3/game/core/units.js';
setUnits('metric'); // the words expected here are in metres; units.test.mjs has both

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

test('progress goes on where you ride onto the run again, not by crossing it or standing near it, and what was left out goes on the clock', () => {
  const r = routes.find((q) => q.id === 'ggh-green'), pr = {}, q = r.at(900, {}), h = Math.atan2(q.tz, q.tx), on = (s) => { const w = createAlong(r); w.load([s, 0, 0, 0, 0]); return w; };
  const w = on(300); w.step(rider(q.x, q.z, h), pr); assert.ok(Math.abs(w.s - 900) < 1); assert.ok(w.late > 180 * 60 && w.late < 201 * 60, `${w.late / 60} s for 600 m`); assert.match(w.cue, /^\+(19\d|200) s/);
  for (const [b, from] of [[rider(q.x, q.z, h + Math.PI / 2), 300], [rider(q.x, q.z, h, 0), 300], [rider(q.x - q.tz * 20, q.z + q.tx * 20, h), 300], [rider(q.x, q.z, h), 1200]]) { const v = on(from); v.step(b, pr); assert.equal(v.s, from); assert.equal(v.late, 0); }
  const x = on(300); for (let k = 0; k < 60 * 80; k++) x.step(rider(q.x - q.tz * 60, q.z + q.tx * 60, h), pr); x.step(rider(q.x, q.z, h), pr); assert.ok(x.s > 899); assert.equal(x.late, 0, 'a way round that is as long costs nothing more');
});

/* the shortest streets from the start of a run to its finish, whatever the climb */
function shortest(r) {
  const N = g.nNodes, cost = new Float64Array(N).fill(Infinity), via = new Int32Array(N).fill(-1), done = new Uint8Array(N), near = (q) => { const e = world.nearestRoad(q.x, q.z, 30); return e.s < g.edgeLen[e.edge] / 2 ? g.edgeA[e.edge] : g.edgeB[e.edge]; }, a = near(r.start), b = near(r.end), open = new Set([a]); cost[a] = 0;
  while (open.size) {
    let n = -1; for (const k of open) if (n < 0 || cost[k] < cost[n]) n = k; open.delete(n); if (n === b) break; done[n] = 1;
    for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) { const e = g.nodeEdge[k], m = g.edgeA[e] === n ? g.edgeB[e] : g.edgeA[e], c = cost[n] + g.edgeLen[e]; if (!done[m] && c < cost[m]) { cost[m] = c; via[m] = e; open.add(m); } }
  }
  const pts = [{ x: r.end.x, z: r.end.z }]; for (let n = b; n !== a;) { const e = via[n], back = g.edgeB[e] === n; for (let k = 0; k < g.polyOff[e + 1] - g.polyOff[e]; k++) { const p = back ? g.polyOff[e + 1] - 1 - k : g.polyOff[e] + k; pts.push({ x: g.px[p], z: g.pz[p] }); } n = back ? g.edgeA[e] : g.edgeB[e]; }
  pts.push({ x: r.start.x, z: r.start.z }); return pts.reverse();
}
const F = await loadParts();
function ride(modeId, r, pts, secs = 420) {
  const session = makeSession({ seed: 7, epochMs: 0, worldId: data.worldId, density: 0, todStartMin: 1290 }), parts = { world, graph: g, session, net: createLoopback(), createBody: F.createBody, createScore: F.createScore };
  parts.traffic = F.createTraffic({ graph: g, session, world, routes: data.routes }); parts.npc = F.createNpc({ graph: g, session, world, traffic: parts.traffic, routes: data.routes });
  const make = () => createGame({ parts, mode: F.modes.find((m) => m.meta.id === modeId), route: r }), game = make(), path = createPath(pts), bot = createRider('grip', path, 1), m = game.mode; let kept = null, copy = null;
  while (!m.done && game.tick < 60 * secs) {
    const i = bot.next(m.body.s); game.step(i); game.takeEvents(); if (copy) copy.step(i);
    if (modeId === 'run' && !copy && m.status.cue.includes('you skipped')) { kept = JSON.parse(JSON.stringify(game.save())); copy = make(); copy.load(kept); assert.equal(copy.hash(), game.hash()); } // saved just after a cut
  }
  if (copy) assert.equal(copy.hash(), game.hash(), 'a ride loaded after a shortcut ends the same'); return { done: m.done, result: m.result, copied: !!copy };
}
test('cutting off half of 14th Avenue does not beat riding it, in the hill run or the race', () => {
  const r = routes.find((q) => q.id === 'ggh-yellow'), line = r.px.map((x, i) => ({ x, z: r.pz[i] })), cut = shortest(r); assert.ok(createPath(cut).length < r.length - 400);
  for (const id of ['run', 'race']) {
    const a = ride(id, r, line), b = ride(id, r, cut); assert.ok(a.done, `${id}: the run is finished`); if (process.env.SHOW) console.log(id, JSON.stringify(a.result), JSON.stringify(b.result));
    if (!b.done) continue; assert.ok(b.result.timeMs > a.result.timeMs, `${id}: ${b.result.timeMs} against ${a.result.timeMs}`); if (id === 'run') { assert.ok(b.copied); assert.ok(b.result.score <= a.result.score * 1.1); } else assert.ok('SABCDD'.indexOf(b.result.rank) >= 'SABCDD'.indexOf(a.result.rank), `${b.result.title} against ${a.result.title}`);
  }
});

test('the words: early enough for the speed, and short', () => {
  const c = { on: true, back: false, stuck: false, around: false, turn: { angle: 92, name: 'Judah Street' }, dist: 70, then: null };
  assert.equal(leadWords(c, 5, true), null); assert.deepEqual(leadWords(c, 14, true), { angle: 92, name: 'Judah Street', note: 'Right, 70 m' });
  assert.equal(leadWords({ ...c, around: true }, 5, true).name, 'Turn around'); assert.equal(leadWords({ ...c, stuck: true, turn: null }, 5, false), null); assert.equal(leadWords(null, 5, true), null);
});
