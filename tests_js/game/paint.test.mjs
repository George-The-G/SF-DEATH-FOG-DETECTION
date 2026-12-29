/* The lane paint of a level (paint.json, tools/tracks/paint.py): what the file says about its own streets is whole and in order. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as W from '../../site/v3/game/world/index.js';

const base = new URL('../../site/v3/', import.meta.url).href, here = (f) => new URL(`../../site/v3/game/tracks/${f}`, import.meta.url);
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const painted = JSON.parse(readFileSync(here('catalog.json'), 'utf8')).tracks.map((t) => t.id).filter((id) => JSON.parse(readFileSync(here(`${id}/roads.json`), 'utf8')).paint);

test('some levels have measured paint', () => assert.ok(painted.length));
for (const id of painted) {
  test(`${id}: every painted street has its lines from one end to the other`, async () => {
    const dir = `game/tracks/${id}/`, d = await W.loadWorld({ base, drawn: true, dataDir: dir, buildings: `${dir}buildings.bin`, read }), g = d.graph, world = W.createWorld(d);
    assert.ok(Object.keys(world.paint).length);
    for (const [e, parts] of Object.entries(world.paint)) {
      assert.ok(+e < g.edgeLen.length, `street ${e} exists`); assert.equal(parts[0][0], 0); assert.ok(Math.abs(parts.at(-1)[1] - g.edgeLen[e]) < 6, `street ${e}: paint to ${parts.at(-1)[1]} of ${g.edgeLen[e]} m`);
      parts.forEach(([a, b, center, edges], i) => { assert.ok(b > a && ([0, 1, 2].includes(center) && [0, 1].includes(edges) || center === -1 && edges === -1)); if (i) assert.equal(a, parts[i - 1][1]); });
    }
  });
}
