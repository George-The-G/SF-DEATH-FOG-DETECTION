/* NPC skaters: a whole loop from doorstep to the top of the run, numbers that follow the hour and the weather, and every device agreeing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createNpc, todShare, wetShare, NPC, WHO } from '../../site/v3/game/npc/skaters.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { STATE, RULES } from '../../site/v3/game/core/const.js';
import * as city from '../../site/v3/game/world/index.js';

const base = new URL('../../site/v3/', import.meta.url).href;
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await city.loadWorld({ base, read }), world = city.createWorld(sf);
function make(o = {}, w = world) {
  const session = makeSession({ seed: 11, density: 1, todStartMin: 960, ...o }), traffic = createTraffic({ graph: sf.graph, world: w, routes: sf.routes, session });
  const npc = createNpc({ graph: sf.graph, world: w, traffic, routes: sf.routes, session, crowds: !!o.crowds });
  return { traffic, npc, step() { traffic.step([]); npc.step(); } };
}
const counts = (npc) => { const c = Array(7).fill(0); for (const s of npc.debug.C.st) c[s]++; return c; };

test('skaters go the whole loop: door, run, stop, board, ride, gone at the top, and the slot is used again', () => {
  const g = make(), { C, runs } = g.npc.debug, was = Int32Array.from(C.st), seen = new Map(), done = [], v = {}; let drifting = 0, skating = 0;
  for (let k = 0; k < 9000; k++) {
    g.step();
    for (let i = 0; i < g.npc.n; i++) {
      const s = C.st[i];
      if (s !== was[i]) {
        if (s === NPC.OUT) seen.set(i, [s]); else if (seen.has(i)) seen.get(i).push(s);
        if (s === NPC.FREE && seen.has(i)) { done.push(seen.get(i)); seen.delete(i); const b = g.traffic.bus(C.place[i]); assert.ok(b.open && b.stop === runs[C.line[i]].top, 'left the bus away from the top stop'); }
        was[i] = s;
      }
      if (s === NPC.SKATE) {
        skating++; if (C.drift[i]) drifting++;
        assert.ok(C.v[i] <= 18.01); assert.ok(Math.hypot(C.x[i] - C.x0[i], C.z[i] - C.z0[i]) < 2.4, 'a jump'); assert.ok(Math.abs(world.surface(C.x[i], C.z[i], 0, 0, v, C.y[i]).y - C.y[i]) < 1.5, 'off the ground');
      }
    }
  }
  assert.ok(done.length > 20, `${done.length} loops finished`);
  for (const d of done) assert.deepEqual(d, [NPC.OUT, NPC.SKATE, NPC.ARRIVE, NPC.WAIT, NPC.BOARD, NPC.RIDE, NPC.FREE]);
  assert.ok(drifting / skating > 0.15, 'they drift');
});

test('each junction on a run is passed once', () => {
  for (const { path } of make().npc.debug.runs) assert.equal(new Set(path.juncs.map((j) => j.node)).size, path.juncs.length);
});

test('what view and near give', () => {
  const g = make(); for (let k = 0; k < 3000; k++) g.step();
  const { C } = g.npc.debug, v = {}, ids = []; let hidden = 0;
  for (let i = 0; i < g.npc.n; i++) {
    g.npc.view(i, 1, v); assert.equal(v.id, WHO + i); assert.equal(v.riding, C.st[i] === NPC.BOARD || C.st[i] === NPC.RIDE);
    if (v.hidden) { hidden++; assert.ok(v.x > 1e8); } else for (const k of ['x', 'y', 'z', 'h', 'yaw', 'slide', 'speed']) assert.ok(Number.isFinite(v[k]), k);
    if (C.drift[i] && C.st[i] === NPC.SKATE) assert.equal(v.state, STATE.SLIDE);
  }
  assert.ok(hidden > 0 && hidden < g.npc.n);
  const i = C.st.findIndex((s) => s === NPC.SKATE); g.npc.near(C.x[i], C.z[i], 5, ids); assert.ok(ids.includes(i)); assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
});

const weatherOn = (f) => () => { RULES.weather = true; try { f(); } finally { RULES.weather = false; } };
test('fewer skaters at night and in the wet', weatherOn(() => {
  assert.ok(todShare(180) < 0.2 && todShare(960) === 1 && todShare(1290) > 0.4); assert.equal(wetShare(0), 1); assert.ok(wetShare(100) < 0.25);
  const rolling = (g) => counts(g.npc)[NPC.SKATE], day = make(), night = make({ todStartMin: 180 });
  assert.ok(rolling(day) >= 4 * rolling(night), `${rolling(day)} by day, ${rolling(night)} by night`);
  const wet = city.createWorld(sf); wet.wetAt = () => 100; assert.ok(rolling(make({}, wet)) * 3 <= rolling(day));
}));

test('wetness is read at the minute of the wetness file, not the time of day', weatherOn(() => {
  const w = city.createWorld(sf), asked = []; w.setWet({ startMin: 1080 }); w.wetAt = (e, s, m) => { asked.push(m); return 0; }; make({ todStartMin: 1290 }, w);
  assert.ok(asked.length > 0 && asked.every((m) => m === 210), `asked for minute ${asked[0]}`);
}));

test('two devices agree, and a late joiner carries on the same', () => {
  const a = make(), b = make(); for (let k = 0; k < 2500; k++) { a.step(); b.step(); if (k % 250 === 0) assert.equal(a.npc.hash(), b.npc.hash()); }
  const c = make(); c.traffic.load(a.traffic.save()); c.npc.load(a.npc.save()); assert.equal(c.npc.hash(), a.npc.hash());
  for (let k = 0; k < 1500; k++) { a.step(); c.step(); } assert.equal(c.npc.hash(), a.npc.hash()); assert.equal(c.traffic.hash(), a.traffic.hash());
});

test('without routes they use the way the bus comes down, and without buses there are none', () => {
  const session = makeSession({ seed: 3, density: 0 }), traffic = createTraffic({ graph: sf.graph, world, routes: sf.routes, session }), npc = createNpc({ graph: sf.graph, world, traffic, session });
  for (let k = 0; k < 1200; k++) { traffic.step([]); npc.step(); } assert.ok(counts(npc)[NPC.WAIT] + counts(npc)[NPC.RIDE] > 0);
  const none = createNpc({ graph: sf.graph, world, traffic: createTraffic({ graph: sf.graph, world, session }), session }); assert.equal(none.n, 0); none.step(); assert.equal(none.near(0, 0, 100, []).length, 0);
});

test('with crowds, a stop holds one short huddle whichever runs call there, and the rest go indoors', () => {
  const g = make({ crowds: true }), { C, runs } = g.npc.debug; let most = 0, home = 0;
  for (let k = 0; k < 12000; k++) {
    g.step(); if (k % 50) continue;
    home += C.st.filter((s) => s === NPC.HOME).length;
    for (const kerb of new Set(runs.map((r) => r.kerb))) {
      const q = []; for (let i = 0; i < g.npc.n; i++) if (C.st[i] === NPC.WAIT && runs[C.line[i]].kerb === kerb) q.push(i);
      most = Math.max(most, q.length); for (const a of q) for (const b of q) if (a < b) assert.ok(Math.hypot(C.x[a] - C.x[b], C.z[a] - C.z[b]) > 0.45, 'inside one another');
    }
  }
  assert.ok(most >= 3 && most <= 6, `${most} waiting at one stop`); assert.ok(home > 0, 'somebody found it full');
});

test('a saved city carries on with or without crowds, as it was saved', () => {
  for (const crowds of [true, false]) {
    const a = make({ crowds }), b = make({ crowds: !crowds }); for (let k = 0; k < 3000; k++) a.step();
    b.traffic.load(a.traffic.save()); b.npc.load(a.npc.save()); for (let k = 0; k < 3000; k++) { a.step(); b.step(); }
    assert.equal(a.npc.hash(), b.npc.hash());
  }
});
