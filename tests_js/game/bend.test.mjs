/** What the camera reads off the road ahead (site/v3/game/render/bend.js), on real roads. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createBend, sharpOf } from '../../site/v3/game/render/bend.js';

const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const road = async (dataDir) => { const d = await loadWorld({ base: new URL('../../site/v3/', import.meta.url).href, read, buildings: null, ...(dataDir ? { dataDir } : {}) }); return { ahead: createBend(createWorld(d)), r: makeRoute((d.routes.routes || d.routes)[0]) }; };
const mountain = await road('game/tracks/mt-hamilton/'), city = await road();
const at = ({ ahead, r }, s, v = 11) => { const p = r.at(s), way = Math.atan2(p.tz, p.tx), b = ahead({ x: p.x, z: p.z, h: way, vx: p.tx * v, vz: p.tz * v }); return b && { sharp: b.sharp, bear: wrap(b.bear - way) }; };
const turn = (r, from, to) => { let sum = 0, was = null; for (let s = from; s <= to; s += 2) { const p = r.at(s), h = Math.atan2(p.tz, p.tx); if (was !== null) sum += wrap(h - was); was = h; } return sum; };

test('nothing on a straight, all of it before a hairpin and on the right side, and it comes in softly', () => {
  const { r } = mountain, straight = [], tight = []; let jump = 0, was = null;
  for (let s = 40; s < r.length - 100; s += 1) { const b = at(mountain, s); assert.ok(b, `off the road at ${s}`); if (was !== null) jump = Math.max(jump, Math.abs(b.sharp - was)); was = b.sharp;
    const now = turn(r, s, s + 24); if (Math.abs(turn(r, s, s + 60)) < 0.15) straight.push(b.sharp); else if (Math.abs(now) > 2) { tight.push(b.sharp); assert.equal(Math.sign(b.bear), Math.sign(now), `the wrong way at ${s}`); } }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length; assert.ok(straight.length > 100 && tight.length > 50); assert.ok(mean(straight) < 0.05 && mean(tight) > 0.85, `${mean(straight)} ${mean(tight)}`); assert.ok(jump < 0.35, `${jump}`);
});
test('streets of the city: past side streets it goes straight on, off the road it says nothing', () => {
  let most = 0; for (let s = 10; s < city.r.length - 80; s += 3) if (Math.abs(turn(city.r, s, s + 70)) < 0.2) { const b = at(city, s); if (b) most = Math.max(most, b.sharp); } assert.ok(most < 0.3, `${most}`);
  assert.equal(city.ahead({ x: 1e6, z: 1e6, h: 0, vx: 5, vz: 0 }), null); assert.equal(sharpOf(0), 0); assert.equal(sharpOf(-Math.PI), 1);
});
