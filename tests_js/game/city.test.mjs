/* Street life (site/v3/city/): the running city under the weather app, joining it and leaving it, its weather, and its levels. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createNpc } from '../../site/v3/game/npc/skaters.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import * as freeskate from '../../site/v3/game/modes/freeskate.js';
import { wetMinute } from '../../site/v3/game/core/clock.js';
import { NET } from '../../site/v3/game/core/const.js';
import { createCitySession } from '../../site/v3/game/net/city.js';
import { wetWindow, fogSampler, fogAmount, localMinute, createFogReader, CLEAR, THICK } from '../../site/v3/city/weather.js';
import { makeLevels, spotRoute } from '../../site/v3/city/levels.js';

const SITE = new URL('../../site/v3/', import.meta.url), json = (f) => JSON.parse(readFileSync(new URL(f, SITE)));
const read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const data = await loadWorld({ base: SITE, read }), world = createWorld(data), F = { createTraffic, createNpc, createBody, createScore };
const make = () => createCitySession({ F, data, world, minute: 1080, density: 1, seed: 7 }), IDLE = { steer: 0, thr: 0, btn: 0 };
const levels = makeLevels(json('data/routes.json').runs || json('data/routes.json').routes, data.routes, json('data/bus_config.json').districts);

test('joining and leaving does not disturb the city', () => {
  const a = make(), b = make(); for (const c of [a, b]) c.clock.run(1203); // not on a traffic step
  const g = a.start({ mode: freeskate, route: levels[0].route }); assert.equal(g.tick, 1203);
  for (let i = 0; i < 100; i++) g.step(IDLE);
  a.leave(); a.clock.run(1500); b.clock.run(1500);
  assert.equal(a.tick, 1500); assert.equal(a.playing, false);
  assert.equal(a.parts.traffic.hash(), b.parts.traffic.hash()); assert.equal(a.parts.npc.hash(), b.parts.npc.hash());
});
test('a junction the player stood in is given back when they leave', () => {
  const c = make(); c.clock.run(60); const sent = [], g = c.start({ mode: freeskate, route: levels[0].route }); c.net.onOrdered((e) => sent.push(e.type));
  c.net.send(NET.OCCUPY, { node: 5 }); g.step(IDLE); c.leave(); c.net.onOrdered((e) => sent.push(e.type)); c.clock.run(c.tick + 60); // a mode's listeners go when it ends
  assert.deepEqual(sent, [NET.OCCUPY, NET.VACATE]);
});
test('so is one they went back in time into', () => {
  const c = make(), g = c.start({ mode: freeskate, route: levels[0].route }), go = (n) => { for (; n > 0; n--) g.step(IDLE); }, who = () => c.parts.traffic.junctions.people().filter((q) => q.who < 1e6).length;
  c.net.send(NET.OCCUPY, { node: 5 }); go(40); assert.equal(who(), 1); const then = g.save(); c.net.send(NET.VACATE, { node: 5 }); go(40); assert.equal(who(), 0);
  g.load(then); assert.equal(who(), 1); c.leave(); c.clock.run(c.tick + 60); assert.equal(who(), 0);
});
test('from above the city moves at real speed, and a hidden tab is not caught up on', () => {
  const c = make(); for (let i = 0; i < 100; i++) { c.advance(1 / 50); assert.ok(c.alpha >= 0 && c.alpha <= 1); }
  assert.ok(Math.abs(c.tick - 120) <= 1); const t = c.tick; c.advance(600); assert.ok(c.tick - t <= 16);
});
test('the live wetness file has the columns the streets expect', () => {
  const i = json('live/index.json'); assert.equal(data.graph.nWet, i.ribbons_n + i.ribbons_city_n);
});
test('streets are as wet as the app shows, on any day of the file', () => {
  const c = make(); c.clock.run(600); const cols = data.graph.nWet, frames = 79, u8 = new Uint8Array(frames * cols); for (let f = 0; f < frames; f++) u8.fill(f, f * cols, (f + 1) * cols);
  const e = data.graph.wetOff.findIndex((o, k) => data.graph.wetOff[k + 1] - o > 2);
  for (const at of [0, 0.5, 25.25, 60, 78]) { world.setWet(wetWindow({ data: u8, frames, cols, stepMin: 60 }, at, c.session, c.tick)); assert.ok(Math.abs(world.wetAt(e, 5, wetMinute(world, c.session, c.tick)) - at) < 1e-6, `frame ${at}`); }
  world.setWet(null); assert.equal(wetWindow(null, 0, c.session, 0), null);
});
test('fog is read from the right tile, the right way up', () => {
  const grid = { w: 4, h: 3, cols: 2, rows: 2, cell_m: 80, x0: 1000, y0: 2000, row0: 'north' }, meta = { x0: 900, y0: 1900 }, W = 8, px = new Uint8Array(W * 6);
  px[(1 * 3 + 0) * W + 4 + 2] = 100; // tile 3, top row (north), third column
  const at = fogSampler(px, W, grid, meta), x = 100 + 2.5 * 80, z = -(100 + 2.5 * 80);
  assert.equal(at(x, z, 3), 100); assert.equal(at(x, z, 2.5), 50); assert.equal(at(x, z, 0), 0); assert.equal(at(x, z + 160, 3), 0);
  assert.equal(fogAmount(0), CLEAR); assert.ok(Math.abs(fogAmount(255) - THICK) < 1e-9);
});
test('a fog sheet is loaded once, and its tiles may be further apart than the frames', async () => {
  let n = 0; const grid = { w: 1, h: 1, cols: 2, rows: 1, cell_m: 80, x0: 0, y0: 0, row0: 'north' };
  const fog = createFogReader({ sheetFor: () => ({ url: 'a', grid, first: 0, every: 3 }), meta: { x0: 0, y0: 0 }, load: async () => { n++; return { px: Uint8Array.of(0, 255), width: 2 }; } });
  assert.equal(fog(0, 0, 0), null); await new Promise((r) => setTimeout(r)); assert.equal(fog(0, 0, 0), CLEAR); assert.ok(fog(0, 0, 3) > 0.7); assert.equal(n, 1);
});
test('local time of the data, past midnight too', () => { assert.equal(localMinute('2026-11-11T18:00:00-08:00', 7 * 60), 60); });

test('every run in the weather app is a level that starts high, ends low, and has a bus back up', () => {
  const runs = json('data/routes.json').routes; assert.deepEqual(levels.map((l) => l.id), runs.map((r) => r.id));
  for (const l of levels) {
    const y = (p) => world.surface(p.x, p.z, 0, 0, {}).y, top = y(l.route.start), low = y(l.route.end);
    assert.ok(top - low > 50, `${l.id} drops ${top - low}`); assert.match(l.bus, l.id === 'potrero' ? /^19/ : /^66/);
  }
});
test('dropping in anywhere faces downhill', () => {
  for (const l of levels) for (const d of [100, 400, 800]) {
    const p = l.route.at(d), r = spotRoute(world, p.x, p.z), s = world.surface(r.start.x, r.start.z, r.px[1] - r.px[0], r.pz[1] - r.pz[0], {}); assert.ok(s.grade <= 1e-9, `${l.id} at ${d}: ${s.grade}`);
  }
  assert.equal(spotRoute(world, -5000, 5000), null);
});
test('the drawing half loads', async () => { // checked in a browser otherwise; this catches a typo
  for (const [f, name] of [['above', 'createAbove'], ['arrive', 'createTrips'], ['join', 'createCityView']]) assert.equal(typeof (await import(`../../site/v3/city/${f}.js`))[name], 'function');
});

test('the drawn ground never covers a street', async () => {
  const { groundGeometry } = await import('../../site/v3/city/ground.js');
  class BufferAttribute { constructor(a, n) { this.array = a; this.itemSize = n; } }
  class BufferGeometry { constructor() { this.attributes = {}; } setAttribute(k, v) { this.attributes[k] = v; } setIndex(i) { this.index = i; } computeVertexNormals() {} }
  const at = () => 20, terrain = { nx: 16, nz: 16, cell: 20 }; // flat at 20 m, with a street in a cutting 15 m high and a tunnel far below
  const graph = { nEdges: 2, edgeFlags: [0, 2], edgeHalfW: [4, 4], polyOff: [0, 2, 4], px: [70, 200, 70, 200], py: [15, 15, 2, 2], pz: [-70, -100, -200, -200] };
  const { geometry, ni, nj, step } = groundGeometry({ BufferAttribute, BufferGeometry }, { terrain, at }, 1, graph), y = geometry.attributes.position.array, h = (i, j) => y[(i * nj + j) * 3 + 1];
  for (let t = 0; t <= 1; t += 0.05) {
    const x = (70 + 130 * t) / step, z = (70 + 30 * t) / step, i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
    const g = u + v > 1 ? h(i + 1, j + 1) + (1 - u) * (h(i, j + 1) - h(i + 1, j + 1)) + (1 - v) * (h(i + 1, j) - h(i + 1, j + 1)) : h(i, j) + u * (h(i + 1, j) - h(i, j)) + v * (h(i, j + 1) - h(i, j));
    assert.ok(g <= 15, `ground ${g} over the street at ${t}`);
  }
  assert.ok(Math.abs(h(ni - 1, nj - 1) - 19.5) < 1e-3); // away from streets, and over the tunnel, it stays
  assert.ok(Math.abs(h(2, 4) - 19.5) < 1e-3);
});

test('the ground is there without its finer patches, not without the city file', async () => {
  const { loadGround } = await import('../../site/v3/city/ground.js'), { readFile } = await import('node:fs/promises');
  const read = (bad) => async (p) => { if (p.includes(bad)) throw new Error(p); const b = await readFile(new URL(`../../site/v3/${p}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  const all = await loadGround(read('nothing')), some = await loadGround(read('terrain_ggh')), none = await loadGround(async (p) => { if (!p.includes('city')) throw new Error(p); return read('nothing')(p); });
  assert.equal(all.files.size, 3); assert.equal(some.files.size, 2); assert.equal(none.files.size, 1);
  for (const g of [some, none]) assert.ok(Math.abs(g.at(8000, -8000) - all.at(8000, -8000)) < 5 && g.at(8000, -8000) > 1);
  await assert.rejects(loadGround(read('terrain_city')));
});

test('meshSurface reads the drawn ground mesh exactly, whichever way its squares are split', async () => {
  const { meshSurface, sampleGround } = await import('../../site/v3/game/render/city.js');
  const hill = (x, z) => 20 * Math.sin(x / 70) + 0.002 * x * z, grid = { x0: 0, z0: -240, nx: 21, nz: 13, cell: 20 };
  const north = sampleGround(grid, hill, 60), n = 5 * 5, a = { position: new Float32Array(n * 3), index: [] };
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) a.position.set([i * 60, hill(i * 60, -j * 60), -j * 60], (i * 5 + j) * 3); // laid out like city/ground.js
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = i * 5 + j; a.index.push(v, v + 5, v + 1, v + 5, v + 6, v + 1); }
  for (const { position: p, index } of [north, a]) {
    const at = meshSurface(p, p, index), out = new Float32Array(4);
    for (let t = 0; t < index.length; t += 3) {
      const [u, v, w] = [0, 1, 2].map((k) => index[t + k] * 3), mid = [0, 1, 2].map((k) => (2 * p[u + k] + 3 * p[v + k] + 5 * p[w + k]) / 10);
      at(mid[0], mid[2], out); assert.ok(Math.abs(out[0] - mid[1]) < 1e-3, `triangle ${t / 3}: ${out[0]} for ${mid[1]}`); assert.ok(Math.abs(out[2] - mid[1]) < 1e-3);
    }
  }
});
