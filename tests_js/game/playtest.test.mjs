/* Checks the playtest tools themselves against a simple stand-in rider with a known drift, so a bad reading of the real game is not the tool's fault. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { BTN, createPath, createRider, routePoints } from '../../tools/game/playtest/bots.mjs';
import { missingModes, playerFor, streetWay } from '../../tools/game/playtest/players.mjs';
import { drifts, seams, slipDeg } from '../../tools/game/playtest/metrics.mjs';
import { drills, ride } from '../../tools/game/playtest/feel.mjs';
import { staircase } from '../../tools/game/playtest/course.mjs';

/* Travels along h, points along yaw. A slide moves yaw toward steer x 50 degrees with a 0.1 s time constant and turns faster. */
function standIn(world) {
  const s = { x: 0, y: 0, z: 0, h: 0, yaw: 0, vx: 0, vz: 0, speed: 0, air: 0, state: 0, node: -1, onRoad: true }, o = {}; let slip = 0;
  const vel = () => { s.vx = Math.cos(s.h) * s.speed; s.vz = Math.sin(s.h) * s.speed; s.yaw = s.h + slip; };
  return {
    s,
    place(x, z, h, v) { Object.assign(s, { x, z, h, speed: v }); slip = 0; vel(); },
    step(i, env, emit) {
      const dt = 1 / 60, st = i.steer / 127, slide = !!(i.btn & BTN.SLIDE);
      slip += ((slide ? st * 50 * Math.PI / 180 : 0) - slip) * dt / 0.1;
      s.h += st * dt * (slide ? 2.4 : 1.2) * Math.min(1, s.speed / 3);
      s.speed = Math.max(0, Math.min(16, s.speed + dt * (i.thr / 127 * (i.thr > 0 ? 3 : 6) - (slide ? 1.5 : 0))));
      vel(); s.x += s.vx * dt; s.z += s.vz * dt;
      const c = world.collide(s.x, s.z, 0.4, o); if (c.hits) { s.x = c.x; s.z = c.z; s.speed *= 0.95; emit('wall_hit', 1, 0); }
      const g = world.surface(s.x, s.z, 0, 0, o); s.y = g.y; s.onRoad = g.onRoad;
    },
  };
}

test('slip is the angle between board and travel, and riding backwards is straight', () => {
  assert.ok(Math.abs(slipDeg({ vx: 10, vz: 0, yaw: 0.5, h: 0 }) - 28.65) < 0.01);
  assert.ok(Math.abs(slipDeg({ vx: 10, vz: 0, yaw: Math.PI, h: 0 })) < 1e-6);
  assert.equal(slipDeg({ vx: 0.5, vz: 0, yaw: 1, h: 0 }), 0);
});

test('drills read back the stand-in rider\'s known numbers', () => {
  const d = drills(standIn, { speed: 10 });
  assert.ok(d.to15 > 0.02 && d.to15 < 0.08, `to15 ${d.to15}`);
  assert.ok(Math.abs(d.fullLock.peak - 50) < 1, `peak ${d.fullLock.peak}`);
  assert.ok(Math.abs(d.steerMap[1] - 25) < 1, `half stick ${d.steerMap[1]}`);
  assert.ok(d.release.settle > 0.18 && d.release.settle < 0.28, `settle ${d.release.settle}`);
  assert.ok(d.release.snapBack < 0.5);
});

test('drifts are counted once each and seams are found where they are', () => {
  const T = Array.from({ length: 300 }, (_, i) => ({ x: i * 0.1, z: 0, y: -i * 0.01 + (i >= 200 ? 0.2 : 0), v: 6, slip: (i > 30 && i < 90) || (i > 150 && i < 240) ? 30 : 0, state: 0, onRoad: true, node: -1 }));
  assert.equal(drifts(T).length, 2);
  assert.deepEqual([...new Set(seams(T).map((s) => s.tick))], [200, 201]);
});

test('riders get down the staircase, and the same seed rides the same line', () => {
  for (const rider of ['grip', 'drifter', 'casual']) {
    const go = () => { const c = staircase({}); return ride({ createBody: standIn, world: c.world, points: c.points, rider, seed: 3 }); };
    const a = go(), b = go();
    assert.ok(a.summary.finished, `${rider} did not finish`);
    assert.deepEqual(a.trace.at(-1), b.trace.at(-1));
    if (rider === 'grip') assert.equal(a.summary.drifts, 0); else assert.ok(a.summary.drifts >= 5, `${rider} drifts ${a.summary.drifts}`);
    assert.equal(a.summary.seams, 0);
  }
});

test('route points run in travel order whichever way each edge was drawn', () => {
  const graph = { edgeA: [0, 2], edgeB: [1, 1], polyOff: [0, 2, 4], px: [0, 10, 20, 10], pz: [0, 0, 0, 0] };
  assert.deepEqual(routePoints(graph, [0, 1]).map((p) => p.x), [0, 10, 10, 20]);
  const path = createPath(routePoints(graph, [0, 1])); assert.equal(path.length, 20);
  assert.equal(createRider('idle', path).next({ x: 0, z: 0, speed: 0, vx: 0, vz: 0, h: 0 }).thr, 0);
});

test('the gate rider slides through gates on alternate sides of a straight', () => {
  const pts = [{ x: 0, z: 0 }, { x: 400, z: 0 }], path = createPath(pts), gates = { n: 4, s: [70, 135, 200, 265], x: [70, 135, 200, 265], z: [2, -2, 2, -2], side: [1, -1, 1, -1], state: [0, 0, 0, 0] };
  const b = standIn({ collide: () => ({ hits: 0 }), surface: () => ({ y: 0, onRoad: true }) }), bot = createRider('gater', path, 1, gates); b.place(2, 0, 0, 6);
  const at = []; let slide = false;
  for (let i = 0; i < 3000 && at.length < 4; i++) {
    const c = bot.next(b.s); slide = !!(c.btn & BTN.SLIDE); b.step(c, {}, () => {});
    const k = at.length; if (b.s.x >= gates.s[k]) { at.push([b.s.z - gates.z[k], slide]); gates.state[k] = 1; }
  }
  assert.equal(at.length, 4); for (const [off, sl] of at) assert.ok(sl && Math.abs(off) < 2, `off by ${off}, sliding ${sl}`);
});

/* A 100 m square block, corners 0 (0,0), 1 (100,0), 2 (100,100), 3 (0,100). The street from 0 to 1 is one way, toward 0. */
function block() {
  const C = [[0, 0], [100, 0], [100, 100], [0, 100]], E = [[0, 1], [1, 2], [2, 3], [3, 0]], g = { nNodes: 4, edgeA: E.map((e) => e[0]), edgeB: E.map((e) => e[1]), edgeLen: [100, 100, 100, 100], edgeLanesF: [0, 1, 1, 1], edgeLanesB: [1, 1, 1, 1], edgeFlags: [0, 0, 0, 0], edgeClass: [1, 1, 1, 1], polyOff: [0, 2, 4, 6, 8], px: [], pz: [], ps: [], nodeOff: [0, 2, 4, 6, 8], nodeEdge: [0, 3, 0, 1, 1, 2, 2, 3] };
  for (const [a, b] of E) { g.px.push(C[a][0], C[b][0]); g.pz.push(C[a][1], C[b][1]); g.ps.push(0, 100); }
  const nearestRoad = (x, z) => { let best = null; E.forEach(([a, b], edge) => { const dx = (C[b][0] - C[a][0]) / 100, dz = (C[b][1] - C[a][1]) / 100, s = Math.min(100, Math.max(0, (x - C[a][0]) * dx + (z - C[a][1]) * dz)), px = C[a][0] + dx * s, pz = C[a][1] + dz * s, d = Math.hypot(x - px, z - pz); if (!best || d < best.d) best = { edge, s, x: px, z: pz, d }; }); return best; };
  return { graph: g, world: { nearestRoad } };
}
const wayLength = (w) => w.slice(1).reduce((a, p, i) => a + Math.hypot(p.x - w[i].x, p.z - w[i].z), 0);

test('a driver goes round a one-way street, and a wild one goes straight up it', () => {
  const { graph, world } = block(), from = { x: 0, z: 30, h: -Math.PI / 2 }, to = { x: 100, z: 30 };
  assert.equal(Math.round(wayLength(streetWay(graph, world, from, to, { wild: true }))), 160);
  assert.equal(Math.round(wayLength(streetWay(graph, world, from, to))), 240);
});

test('drivers reach the marked spot and stop on it, a new player as well', () => {
  const { graph, world } = block();
  for (const rider of ['gater', 'casual']) {
    const gates = { n: 1, x: [100], z: [50], h: [0] }, route = { px: [0, 100], pz: [0, 0] }, s = { x: 0, z: 60, h: -Math.PI / 2, speed: 0, vx: 0, vz: 0 };
    const bot = playerFor({ modeId: 'bus_crazy', mode: { gates }, route, graph, world, traffic: null, rider }); let best = Infinity;
    for (let i = 0; i < 60 * 60 && !(best < 11 && s.speed < 1); i++) {
      const c = bot.next(s); s.speed = Math.max(-3, Math.min(17, s.speed + (c.thr / 127) * (c.thr < 0 && s.speed > 0 ? 6 : 3) / 60)); s.h += (c.steer / 127) * Math.sign(s.speed) * Math.min(1, Math.abs(s.speed) / 4) * 0.9 / 60;
      s.vx = Math.cos(s.h) * s.speed; s.vz = Math.sin(s.h) * s.speed; s.x += s.vx / 60; s.z += s.vz / 60; best = Math.hypot(s.x - 100, s.z - 50);
    }
    assert.ok(best < 11 && s.speed < 1, `${rider} ended ${best.toFixed(0)} m away at ${s.speed.toFixed(1)} m/s`);
  }
});

test('a mode the build does not have is reported, not played as another one', () => {
  assert.deepEqual(missingModes(['run', 'nosuchmode'], ['run', 'freeskate']), ['nosuchmode']);
  assert.deepEqual(missingModes(['race'], []), ['race']);
  const r = spawnSync(process.execPath, ['tools/game/playtest/hills.mjs', '--mode', 'nosuchmode', '--route', 'potrero'], { encoding: 'utf8' });
  assert.notEqual(r.status, 0); assert.doesNotMatch(r.stdout, /potrero/);
});
