/* Generalized track pipeline & Mount Hamilton Road verification: DFT2 high-elevation terrain, zero-wetness road shader spots, adjustable VIEW_EX, and SF-parity road/surface continuity on Mount Hamilton. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { parseTerrain } from '../../site/v3/game/world/terrain.js';
import { weatherSpots } from '../../site/v3/game/render/streetweather.js';
import { VIEW_EX, setViewEx, drawY } from '../../site/v3/game/render/scale.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createSlider } from '../../site/v3/game/skater/slide.js';
import { createCourse } from '../../spikes/active_rider/course.js';
import { loadTrackLaser } from '../../site/v3/city/laser.js';
import { packStand, readStand, KINDS } from '../../site/v3/game/render/trees.js';

const BASE = new URL('../../site/v3/', import.meta.url);
const read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

test('DFT2 terrain supports Death Valley (-86 m) through Mt Whitney (4421 m) with auto yScale', () => {
  const nx = 4, nz = 3, x0 = 100, z0 = -200, cell = 20, yBase = -86.5, yScale = 0.1;
  const h = [
    -86.5, 420.25, 1285.4, 2400.0,
    -50.0, 500.1, 1300.0, 3100.75,
    10.0, 800.0, 2100.5, 4421.0,
  ];
  // Build DFT2 buffer matching tools/game/build_roads.py::write_terrain
  const buf = new ArrayBuffer(32 + nx * nz * 2);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x32544644, true); // 'DFT2'
  dv.setUint32(4, nx, true); dv.setUint32(8, nz, true);
  dv.setFloat32(12, x0, true); dv.setFloat32(16, z0, true); dv.setFloat32(20, cell, true);
  dv.setFloat32(24, yBase, true); dv.setFloat32(28, yScale, true);
  const q = h.map((v) => Math.round((v - yBase) / yScale));
  const d = new Int16Array(buf, 32, nx * nz);
  for (let j = 0; j < nz; j++) {
    d[j * nx] = j === 0 ? q[0] : q[j * nx] - q[(j - 1) * nx];
    for (let i = 1; i < nx; i++) d[j * nx + i] = q[j * nx + i] - q[j * nx + i - 1];
  }
  const t = parseTerrain(buf);
  assert.equal(t.nx, nx); assert.equal(t.nz, nz);
  assert.ok(Math.abs(t.at(100, -200) - (-86.5)) < 0.11);
  assert.ok(Math.abs(t.at(140, -200) - 1285.4) < 0.11);
  assert.ok(Math.abs(t.at(160, -160) - 4421.0) < 0.11);
});

test('setViewEx updates live VIEW_EX binding and drawY cleanly', () => {
  const orig = VIEW_EX;
  try {
    setViewEx(1.0);
    assert.equal(VIEW_EX, 1.0);
    assert.equal(drawY(1200, 0), 1200);
    setViewEx(1.5);
    assert.equal(VIEW_EX, 1.5);
    assert.equal(drawY(100, 0), 150);
  } finally {
    setViewEx(orig);
  }
});

test('Mount Hamilton track loads with SF-parity road continuity, pressed high-elevation terrain, and playable downhill physics', async (t) => {
  const trackPath = new URL('game/tracks/mt-hamilton/roads.bin', BASE);
  if (!existsSync(trackPath)) { t.skip('mt-hamilton track not built yet'); return; }
  const data = await loadWorld({ base: BASE, dataDir: 'game/tracks/mt-hamilton/', buildings: 'game/tracks/mt-hamilton/buildings.bin', district: 'all', read });
  const world = createWorld(data);
  const { graph: g, routes, terrain } = data;

  assert.ok(g.nEdges >= 1, 'should have shaped road edges');
  assert.ok(routes.length >= 1, 'should include at least one Mount Hamilton run');
  assert.equal(g.nWet, 0, 'custom track has no SF wetness columns');

  // Zero-wetness streetweather spots must not throw
  const spots = weatherSpots(g);
  assert.equal(spots.cols.length, 0);
  assert.ok(spots.T >= g.nEdges * 2);

  // Centre lines match node centres in all three axes
  for (let e = 0; e < g.nEdges; e++) {
    const a = g.edgeA[e], b = g.edgeB[e], p0 = g.polyOff[e], p1 = g.polyOff[e + 1] - 1;
    assert.ok(Math.abs(g.px[p0] - g.nodeX[a]) < 0.02 && Math.abs(g.py[p0] - g.nodeY[a]) < 0.01 && Math.abs(g.pz[p0] - g.nodeZ[a]) < 0.02);
    assert.ok(Math.abs(g.px[p1] - g.nodeX[b]) < 0.02 && Math.abs(g.py[p1] - g.nodeY[b]) < 0.01 && Math.abs(g.pz[p1] - g.nodeZ[b]) < 0.02);
  }

  // Elevation sanity: summit > 1100 m, substantial downhill drop > 300 m
  const full = routes.find((r) => r.id === 'mt-hamilton-full') || routes[0];
  assert.ok(full && full.poly[0][1] > 1100, `summit elevation ${full && full.poly[0][1]}`);
  assert.ok(full.poly[0][1] - full.poly[full.poly.length - 1][1] > 300, `downhill drop ${(full.poly[0][1] - full.poly[full.poly.length - 1][1]).toFixed(1)} m`);

  // Road surface continuity & strict edge connectivity along every route (same rule as SF world.test.mjs)
  let maxStep = 0;
  const sf = {};
  for (const r of routes) {
    for (let k = 1; k < r.edges.length; k++) {
      const [ea, da] = r.edges[k - 1], [eb, db] = r.edges[k];
      const endA = da > 0 ? g.edgeB[ea] : g.edgeA[ea];
      const startB = db > 0 ? g.edgeA[eb] : g.edgeB[eb];
      assert.equal(endA, startB, `${r.id} disconnected route edge at step ${k}`);
    }
    let prev = null;
    for (let i = 0; i < r.poly.length - 1; i++) {
      const [x0, , z0] = r.poly[i], [x1, , z1] = r.poly[i + 1];
      const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.2) continue;
      const hx = (x1 - x0) / L, hz = (z1 - z0) / L;
      const steps = Math.max(1, Math.min(8, Math.ceil(L / 2)));
      for (let k = 0; k <= steps; k++) {
        const x = x0 + (x1 - x0) * k / steps, z = z0 + (z1 - z0) * k / steps;
        world.surface(x, z, hx, hz, sf, prev ? prev.y : undefined);
        assert.ok(sf.onRoad, `${r.id} off road at (${x.toFixed(1)}, ${z.toFixed(1)})`);
        // Pressed ground stays at or below pavement
        const ty = terrain.at(x, z);
        assert.ok(ty <= sf.y + 0.05, `${r.id} terrain ${ty.toFixed(2)} above road ${sf.y.toFixed(2)}`);
        if (prev) {
          const d = Math.hypot(x - prev.x, z - prev.z);
          if (d > 0.05 && d <= 0.35) maxStep = Math.max(maxStep, Math.abs(sf.y - prev.y));
        }
        prev = { x, y: sf.y, z };
      }
    }
  }
  assert.ok(maxStep < 0.12, `smooth vertical transitions along CA-130 (maxStep=${maxStep.toFixed(3)} m)`);

  // Downhill skate physics: drop skater near Lick Observatory summit, steer gently along the road, and confirm gravity accelerates them down CA-130
  const body = createBody(world, 'skater');
  const [sx, , sz] = full.poly[0], [nx, , nz] = full.poly[1];
  const h0 = Math.atan2(nz - sz, nx - sx);
  body.place(sx, sz, h0, 4);
  const yStart = body.s.y;
  const qs = {};
  for (let tick = 0; tick < 300; tick++) {
    world.surface(body.s.x, body.s.z, Math.cos(body.s.h), Math.sin(body.s.h), qs, body.s.y);
    const want = Math.atan2(qs.tz, qs.tx);
    let err = want - body.s.h;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    const steer = Math.max(-127, Math.min(127, Math.round((err * 2.5 - qs.lat * 0.12) * 127)));
    body.step({ steer, thr: 100, btn: 0 }, { tick, wetMinute: 0, cars: null }, () => {});
  }
  assert.ok(body.s.speed > 5.0, `skater gained downhill speed (${body.s.speed.toFixed(1)} m/s)`);
  assert.ok(body.s.y < yStart - 1.0, `skater descended from ${yStart.toFixed(1)} m to ${body.s.y.toFixed(1)} m`);
});

test('real speeds: tuck and wheel roll let 6% hills cruise 35-45 mph and 12% chutes clear 50+ mph', () => {
  const run = (grade, thr, ticks = 3600) => {
    const b = createSlider(createCourse({ bumps: [], halfW: 1e5, grade }));
    Object.assign(b.opt, { weigh: 1, body: 1, press: 1, real: 1 });
    b.place(0, 0, 0, 10);
    for (let t = 0; t < ticks; t++) b.step({ steer: 0, thr, btn: 0 }, null);
    return b.s.speed * 2.237;
  };
  const upright6 = run(0.06, 0), tucked6 = run(0.06, 127, 1200), chute12 = run(0.12, 127, 1200);
  assert.ok(upright6 > 24 && upright6 < 29, `upright 6% terminal ${upright6.toFixed(1)} mph`);
  assert.ok(tucked6 > 35 && tucked6 < 44, `tucked 6% after 20s ${tucked6.toFixed(1)} mph`);
  assert.ok(chute12 > 54, `12% chute after 20s tucked should clear 50+ mph, got ${chute12.toFixed(1)} mph`);
});

test('Mount Hamilton Laser City (LTR1 trees + LCT1 buildings/solids) loads via loadTrackLaser', async (t) => {
  const manifestUrl = new URL('game/tracks/mt-hamilton/laser.json', BASE);
  if (!existsSync(manifestUrl)) { t.skip('mt-hamilton laser.json not built yet'); return; }
  const manifest = JSON.parse(await readFile(manifestUrl, 'utf8'));
  const data = await loadWorld({ base: BASE, dataDir: 'game/tracks/mt-hamilton/', buildings: 'game/tracks/mt-hamilton/buildings.bin', district: 'all', read });
  const laser = await loadTrackLaser((p) => read(new URL(p, BASE)), manifest, 'game/tracks/mt-hamilton/');
  assert.ok(laser.city && laser.city.squares.length > 0, 'parsed LCT1 squares');
  const walls = laser.walls();
  assert.ok(walls && walls.nb > 50, `expected >50 laser wall parts, got ${walls && walls.nb}`);
  data.walls = walls;
  const world = createWorld(data);
  const trees = await laser.trees(world);
  assert.ok(trees && trees.list.x.length > 10000, `expected >10k measured trees, got ${trees && trees.list.x.length}`);
  const full = data.routes[0];
  const [sx, , sz] = full.poly[0];
  const near = trees.near(sx, sz, 400);
  assert.ok(near.length > 5, `expected measured trees near summit, got ${near.length}`);
  if (manifest.stand) {
    world.greens = true;
    const standing = await laser.trees(world);
    assert.ok(standing && standing.stand && standing.stand.n > 10000, `expected >10k standing trees in LTT4 stand.bin, got ${standing && standing.stand && standing.stand.n}`);
    assert.ok(standing.stand.rgb && standing.stand.foot && standing.stand.taper, 'LTT4 parametric traits loaded');
  }
});

test('LTT4 parametric standing tree pack/read round-trips California species, crown traits, and NAIP RGB', () => {
  const S = {
    n: 3,
    x: new Float32Array([100.25, 250.5, 400.0]),
    y: new Float32Array([1250.3, 410.7, 15.2]),
    z: new Float32Array([-300.5, -1200.0, -50.25]),
    h: new Float32Array([11.5, 16.0, 2.25]),
    r: new Float32Array([4.2, 3.0, 1.8]),
    kind: new Uint8Array([KINDS.indexOf('oak'), KINDS.indexOf('foothill_pine'), KINDS.indexOf('chaparral')]),
    wood: new Uint8Array([1, 1, 1]),
    room: new Uint8Array([3, 4, 2]),
    foot: new Uint8Array([56, 88, 12]),
    taper: new Uint8Array([210, 118, 180]),
    rgb: new Uint8Array([64, 82, 44, 58, 79, 55, 72, 78, 52]),
  };
  const packed = packStand(S);
  const out = readStand(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength));
  assert.equal(out.n, 3);
  assert.ok(out.foot && out.taper && out.rgb, 'has LTT4 parametric arrays');
  assert.deepEqual(Array.from(out.kind).sort((a, b) => a - b), Array.from(S.kind).sort((a, b) => a - b));
  for (let i = 0; i < 3; i++) assert.ok(out.y[i] > 10 && out.rgb[i * 3 + 1] > 50);
});

for (const [tid, minTrees] of [['tuna-canyon', 5000], ['old-san-marcos', 20000]]) {
  test(`${tid} built AAA track loads with continuous roads, zero terrain pokes, biome, albedo, and LTT4 stand.bin`, async (t) => {
    const dir = `game/tracks/${tid}/`;
    if (!existsSync(new URL(`${dir}roads.bin`, BASE))) { t.skip(`${tid} not built yet`); return; }
    const meta = JSON.parse(await readFile(new URL(`${dir}meta.json`, BASE), 'utf8'));
    assert.ok(meta.ground_albedo && existsSync(new URL(`${dir}${meta.ground_albedo.file}`, BASE)), 'ground_albedo.jpg exists');
    assert.ok(meta.biome && meta.biome.under && meta.biome.under.style === 'california_dry', 'California dry biome detected');
    const data = await loadWorld({ base: BASE, dataDir: dir, buildings: `${dir}buildings.bin`, district: 'all', read });
    const world = createWorld(data);
    assert.ok(data.routes.length >= 1 && data.graph.nEdges > 30);
    const sf = {};
    for (const r of data.routes) {
      for (let i = 0; i < r.poly.length; i += Math.max(1, Math.floor(r.poly.length / 80))) {
        const [x, , z] = r.poly[i];
        world.surface(x, z, 1, 0, sf);
        assert.ok(sf.onRoad, `${tid}/${r.id} off road at sample ${i}`);
        assert.ok(data.terrain.at(x, z) <= sf.y + 0.08, `${tid}/${r.id} terrain poke at sample ${i}`);
      }
    }
    const manifest = JSON.parse(await readFile(new URL(`${dir}laser.json`, BASE), 'utf8'));
    const laser = await loadTrackLaser((p) => read(new URL(p, BASE)), manifest, dir);
    assert.ok(laser.city && laser.city.squares.length > 0, `${tid} LCT1 city loaded`);
    world.greens = true;
    const tr = await laser.trees(world);
    assert.ok(tr && tr.stand && tr.stand.n >= minTrees, `${tid} expected >=${minTrees} LTT4 trees, got ${tr && tr.stand && tr.stand.n}`);
    assert.ok(tr.stand.rgb && tr.stand.foot && tr.stand.taper, `${tid} has LTT4 parametric traits`);
  });
}

test('SD canopy foliage pipeline (Jamison Creek) loads Python-packed LTT4 redwoods without LiDAR', async (t) => {
  assert.ok(KINDS.includes('redwood'), 'redwood grammar registered in KINDS');
  const dir = 'game/tracks/custom-hill-df171b/';
  if (!existsSync(new URL(`${dir}stand.bin`, BASE))) { t.skip('custom-hill-df171b not built'); return; }
  const meta = JSON.parse(await readFile(new URL(`${dir}meta.json`, BASE), 'utf8'));
  assert.equal(meta.biome?.dominant, 'redwood');
  assert.equal(meta.biome?.under?.style, 'redwood_forest');
  const manifest = JSON.parse(await readFile(new URL(`${dir}laser.json`, BASE), 'utf8'));
  assert.equal(manifest.source_type, 'canopy-sd');
  const data = await loadWorld({ base: BASE, dataDir: dir, buildings: `${dir}buildings.bin`, district: 'all', read });
  const world = createWorld(data);
  world.greens = true;
  const laser = await loadTrackLaser((p) => read(new URL(p, BASE)), manifest, dir);
  assert.equal(laser.city, null, 'SD track has no LCT1 city.bin');
  const tr = await laser.trees(world);
  assert.ok(tr && tr.stand && tr.stand.n >= 30000, `expected >=30k SD canopy trees, got ${tr?.stand?.n}`);
  const rwIdx = KINDS.indexOf('redwood');
  let rwCount = 0;
  for (let i = 0; i < tr.stand.n; i++) if (tr.stand.kind[i] === rwIdx) rwCount++;
  assert.ok(rwCount >= 10000, `expected >=10k Coast Redwoods, got ${rwCount}`);
});
