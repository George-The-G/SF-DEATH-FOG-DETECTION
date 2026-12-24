import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { landmarkParts } from '../../site/v3/city/landmarks.js';
import { parseBuildings, LANDMARK_CUTS } from '../../site/v3/game/render/city.js';
import { parseRoads } from '../../site/v3/game/world/roads.js';

const { struts, dots } = landmarkParts();

test('every strut and light has finite numbers inside the map, and no strut has zero length', () => {
  for (const s of struts) {
    assert.ok(s.every(Number.isFinite));
    assert.ok(Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]) > 0.1);
    for (const [x, z] of [[s[0], s[2]], [s[3], s[5]]]) assert.ok(x > 0 && x < 17100 && z < 0 && z > -16220);
  }
  for (const d of dots) assert.ok(d.every(Number.isFinite));
});

test('the Golden Gate towers reach 227 m above the sea', () => {
  const legs = struts.filter((s) => s[4] === 227 && s[1] === 0);
  assert.equal(legs.length, 4);
});

test('no tall block of the building data is left standing inside a modelled tower', () => {
  const file = readFileSync(new URL('../../site/v3/data/buildings.bin', import.meta.url));
  const data = parseBuildings(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
  const towers = [[8099, -7299, 260], [13002, -11176, 0], [12479, -11757, 0], [12206, -12569, 100]]; // x, z, height a block may reach
  const all = [...data.tiles.values()].flatMap((t) => [
    ...t.boxes.map((k) => data.box(k)).map((b) => ({ x: b.x, z: b.z, top: b.base + b.h, h: b.h })),
    ...t.polys.map((p) => ({ x: p.ring.reduce((s, q) => s + q[0], 0) / p.ring.length, z: p.ring.reduce((s, q) => s + q[1], 0) / p.ring.length, top: p.base + p.h, h: p.h })),
  ]);
  const cut = (b) => LANDMARK_CUTS.some(([x, z, r, , tall]) => Math.hypot(b.x - x, b.z - z) < r && b.h > tall);
  for (const [x, z, allowed] of towers) {
    const left = all.filter((b) => Math.hypot(b.x - x, b.z - z) < 35 && b.h > 30 && b.top > allowed && !cut(b));
    assert.deepEqual(left, [], `tower at ${x}, ${z}`);
  }
});

test('no tower stands in a street', () => {
  const file = readFileSync(new URL('../../site/v3/game/data/roads.bin', import.meta.url));
  const g = parseRoads(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
  const towers = [[13002, -11176], [12479, -11757], [12206, -12569], [8099, -7299]];
  const feet = struts.filter((s) => s[1] === s[1] && s[1] <= 250 && towers.some(([x, z]) => Math.hypot(s[0] - x, s[2] - z) < 40) && s[4] > s[1]);
  assert.ok(feet.length >= 6);
  for (const [x, , z, , , , t, , , turn] of feet) {
    const c = Math.cos(turn), sn = Math.sin(turn);
    for (let e = 0; e < g.nEdges; e++) {
      for (let i = g.polyOff[e]; i + 1 < g.polyOff[e + 1]; i++) {
        const dx = g.px[i + 1] - g.px[i], dz = g.pz[i + 1] - g.pz[i], len = Math.hypot(dx, dz);
        if (Math.abs(g.px[i] - x) > 200 || Math.abs(g.pz[i] - z) > 200) continue;
        for (let d = 0; d <= len; d += 1) {
          const px = g.px[i] + dx * d / (len || 1) - x, pz = g.pz[i] + dz * d / (len || 1) - z;
          const out = Math.hypot(Math.max(0, Math.abs(px * c + pz * sn) - t / 2), Math.max(0, Math.abs(pz * c - px * sn) - t / 2));
          assert.ok(out >= g.edgeHalfW[e], `tower at ${x}, ${z} stands ${(g.edgeHalfW[e] - out).toFixed(1)} m into street ${e}`);
        }
      }
    }
  }
});


test('in the city measured by laser the three towers downtown are not made twice: only their lights stay', () => {
  const m = landmarkParts(true), tower = ([x1, , z1]) => [[13002, -11176], [12479, -11757], [12206, -12569]].some(([x, z]) => Math.hypot(x1 - x, z1 - z) < 60);
  assert.equal(struts.filter(tower).length, 5); assert.equal(m.struts.filter(tower).length, 0); assert.equal(m.struts.length, struts.length - 5); assert.equal(m.dots.length, dots.length); const others = (list) => list.filter((d) => !tower(d)); assert.deepEqual(others(m.dots), others(dots));
  assert.deepEqual(LANDMARK_CUTS.map((c) => c[5]), [true, false]); // Sutro Tower's block steps aside in both cities, the Pyramid's only where a strut stands for it
});
