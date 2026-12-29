/* No plant of a level touches its road: the trees in its file (tools/tracks/clear_road.mjs) and the low plants that the game sets itself (render/trees.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { clearRoad, levelStand, levelWorld, outline, settle, SHAPES, touching } from '../../tools/tracks/clear_road.mjs';
import { createTrees, KINDS, modelOf, SPREAD } from '../../site/v3/game/render/trees.js';

let THREE = null; for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) { try { THREE = await import(p); break; } catch { /* not installed */ } }
const need = { skip: !THREE && 'three is not installed (set THREE_PATH)' };
const TRACKS = new URL('../../site/v3/game/tracks/', import.meta.url), json = async (u) => JSON.parse(await readFile(u, 'utf8'));
const LEVELS = await Promise.all((await json(new URL('catalog.json', TRACKS))).tracks.map(async ({ id }) => { const dir = new URL(`${id}/`, TRACKS); return { id, dir, ...await levelWorld(dir), meta: await json(new URL('meta.json', dir)), route: (await json(new URL('routes.json', dir))).routes[0] }; }));

test('no tree of any level reaches over the road', () => { for (const l of LEVELS) assert.deepEqual(touching(levelStand(l.dir), l.world).slice(0, 3), [], l.id); });

test('a tree at the curb is seen, and tidied without losing it', () => {
  const { world, route } = LEVELS[0], [x, , z] = route.poly[20], [u, , v] = route.poly[21], l = Math.hypot(u - x, v - z), sf = {}, near = world.nearestRoad(x, z, 60), w = world.graph.edgeHalfW[near.edge] + .5, S = { n: 1 };
  const at = [1, -1].map((s) => [x - s * w * (v - z) / l, z + s * w * (u - x) / l]).find(([a, b]) => !world.surface(a, b, 0, 0, sf).onRoad); assert.ok(at);
  for (const [k, q] of Object.entries({ x: at[0], y: world.surface(...at, 0, 0, sf).y, z: at[1], h: 6, r: 3 })) S[k] = Float32Array.of(q);
  for (const [k, q] of Object.entries({ kind: KINDS.indexOf('oak'), wood: 0, room: 0, foot: 60, taper: 128 })) S[k] = Uint8Array.of(q); S.rgb = Uint8Array.of(90, 110, 60);
  assert.ok(touching(S, world)[0].over > 1); const done = clearRoad(S, world); assert.equal(done.gone, 0); assert.equal(done.S.n, 1); assert.deepEqual(touching(done.S, world), []);
});

test('the outline is wide where the crown is, and a redwood is bare below', () => {
  const t = { h: 40, r: 6, wood: 1, foot: 90, taper: 90 }, red = outline({ ...t, kind: KINDS.indexOf('redwood') }), bush = outline({ ...t, h: 3, r: 2, foot: 10, kind: KINDS.indexOf('chaparral') });
  assert.ok(Math.max(...red.slice(2, 12)) < 2.5, `${red.slice(2, 12)}`); assert.ok(Math.max(...red) > 6); assert.ok(Math.max(...bush.slice(2, 8)) > 2);
});

test('a tall bare trunk counts all the way up', () => {
  for (const kind of ['gum', 'palm', 'redwood', 'oak', 'cypress', 'conifer']) { const o = outline({ kind: KINDS.indexOf(kind), h: 49.5, r: 5, wood: 1, foot: 120, taper: 90 }); for (let b = 2; b < 14; b++) assert.ok(o[b] >= .3, `${kind}, band ${b}: ${o[b]}`); }
});

test('a very long level, whose file holds places more coarsely, comes out clear too', () => {
  const l = LEVELS.find((q) => q.id === 'tuna-canyon'), S = levelStand(l.dir); S.x[S.n - 1] += 40000; S.r = S.r.map((r) => r * 1.3); assert.ok(touching(S, l.world).length > 20);
  const done = settle(S, l.world); assert.ok(done.bytes); assert.deepEqual(touching(done.S, l.world), []); assert.ok(done.gone < 20, `${done.gone} gone`);
});

test('the outline follows the shader: whoever changes how a level draws a crown changes outline() too', async () => {
  const js = await readFile(new URL('../../site/v3/game/render/trees.js', import.meta.url), 'utf8');
  for (const part of ['float sx = .86 + .28 * q; return vec2(p.x * sx, p.y / sx);', 'm = (fract(q * 41.3) - .5) * .16;', 'return .07 + .011 * aTree.w;', 'mix(1., mix(.76, 1.24, aMorph.y), hasM * smoothstep(.45, .95, yRel) * (1. - aShade.y))',
    '(measured - usual) * .55 * smoothstep(.02, .38, yRel), -.04, 1.08)', 'measured = aMorph.x, usual = uFoot[kind]', 'turn(oval(at.xy) * R * taperScale + aLimb.xy * thick())', '(${CROWN_AT}) * H + at.z * lift', 'xy += leanOf() * max(0., yLocal);', 'min(1.92 * sqrt(R * H), 1.3 * H)']) assert.ok(js.includes(part), part);
});

test('the build makes the same models without three.js, and low plants reach no farther than SPREAD says', need, () => {
  for (let k = 0; k < KINDS.length; k++) for (const fine of [false, true]) { const a = modelOf(SHAPES, k, fine, true).attributes, b = modelOf(THREE, k, fine, true).attributes; for (const n of ['position', 'aLimb']) { assert.equal(a[n].array.length, b[n].array.length); assert.ok(a[n].array.every((q, i) => Math.abs(q - b[n].array[i]) < 1e-5), `${KINDS[k]} ${n}`); } }
  SPREAD.forEach((far, k) => { const P = modelOf(THREE, KINDS.length + k, false).attributes.position.array; let most = 0; for (let i = 0; i < P.length; i += 3) most = Math.max(most, Math.hypot(P[i], P[i + 2])); assert.ok(most <= far && most > far - .15, `${k}: ${most}`); });
});

test('riding down a level, no fern, grass or bush lies on the road', need, () => {
  for (const { id, world, meta, route } of LEVELS) {
    world.biome = meta.biome; world.trees = { stand: levelStand(new URL(`${id}/`, TRACKS)) }; let t = 0, seen = 0, worst = 0; const sf = {}, done = new Set();
    const greens = createTrees({ THREE, parent: new THREE.Group(), world, quality: 'low', now: () => t }), step = Math.ceil(route.poly.length / 12); let i = 0;
    do t += .1; while (greens.update({ x: route.poly[0][0], y: route.poly[0][1], z: route.poly[0][2] }) && t < 600);
    for (; i < route.poly.length; i += step) {
      const [x, y, z] = route.poly[i]; t += .1; greens.update({ x, y: y * 1.5, z });
      for (const [k, name] of ['fern', 'grass', 'shrub'].entries()) {
        const m = greens.group.children.find((c) => c.name === `tree-${name}-low`), { aTree: { array: A }, aMore: { array: B } } = m.geometry.attributes;
        for (let j = 0; m.visible && j < m.geometry.instanceCount; j++) {
          const px = A[j * 4], pz = A[j * 4 + 2], key = `${px} ${pz}`; if (done.has(key)) continue; done.add(key); seen++;
          const r = B[j * 4] / 25 * SPREAD[k]; for (let q = 0; q < 12; q++) for (const u of [.5, 1]) if (world.surface(px + u * r * Math.cos(q * Math.PI / 6), pz + u * r * Math.sin(q * Math.PI / 6), 0, 0, sf).onRoad) worst = Math.max(worst, r);
        }
      }
    }
    greens.dispose(); assert.ok(seen > 500, `${id}: ${seen} plants`); assert.equal(worst, 0, `${id}: a plant ${worst.toFixed(2)} m wide lies on the road`);
  }
});
