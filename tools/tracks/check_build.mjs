/* Checks the made objects of a finished level against the build rules (site/v3/game/world/build.js): nothing floats, and every wire runs from tower to tower.

     node tools/tracks/check_build.mjs <level folder>         exit code 1 and a list if something is wrong */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { faults, linkFaults, stripFaults } from '../../site/v3/game/world/build.js';
import { createEdge, post, STEP } from '../../site/v3/game/world/edge.js';
import { lines, strands } from '../../site/v3/game/world/power.js';

const OFF = 12; // m a tower's measured foot may lie above or below the game's ground, which is coarse away from the road
const UNDER = 4; // m of air every wire keeps above the ground

/// -> { checked: { kind: number }, wrong: [sentence] }. data: loadWorld() of the level.
export function checkBuild(data) {
  const world = createWorld(data), sf = {}, wrong = [], checked = {}, ground = (x, z, y = 0) => world.surface(x, z, 0, 0, sf, y).y;
  const look = (kind, list, test) => { checked[kind] = list.length; list.forEach((o, i) => { for (const f of test(o)) wrong.push(`${kind} ${i}: ${f}`); }); };
  if (data.power) {
    const all = lines(data.power, ground);
    look('tower', all.objects, (o) => [...faults(o, (x, z) => ground(x, z, o.parts[0].a[1])), ...(o.parts.some(({ a: [x, y, z] }) => { const s = world.surface(x, z, 0, 0, sf, y); return s.onRoad && y < s.y + 1; }) ? ['it stands on a street'] : [])]);
    data.power.towers.forEach(([x, z, foot], i) => { const y = data.terrain.at(x, z); if (!Number.isFinite(y)) wrong.push(`tower ${i}: it stands outside the level's ground`); else if (Math.abs(y - foot) > OFF) wrong.push(`tower ${i}: its foot is ${(foot - y).toFixed(1)} m off the ground`); });
    checked.wire = all.links.length; for (const f of linkFaults(all.links, all.objects)) wrong.push(f);
    strands(data.power, all).forEach((s, i) => { const least = Math.min(...s.map(([x, y, z]) => y - ground(x, z, y))); if (!(least > UNDER)) wrong.push(`wire ${i}: ${least.toFixed(1)} m above the ground`); });
  }
  if (data.edge) {
    createEdge(world, data.edge);
    look('post', world.edge.posts, (p) => faults(post(p), (x, z) => ground(x, z, p.y)));
    look('curb', world.edge.curbs, (l) => stripFaults(l, ground, STEP));
  }
  return { checked, wrong };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const dir = `${pathToFileURL(resolve(process.argv[2])).href}/`, read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const data = await loadWorld({ base: '', dataDir: dir, buildings: null, drawn: true, read }), { checked, wrong } = checkBuild(data), named = JSON.parse(readFileSync(new URL('roads.json', dir), 'utf8'));
  for (const k of ['edge', 'power', 'barriers', 'overhead', 'paint']) if (named[k] && !data[k]) wrong.push(`${named[k]} cannot be read`); // the game would open the level without it
  console.log(JSON.stringify(checked)); for (const w of wrong.slice(0, 40)) console.error(w); if (wrong.length) { console.error(`${wrong.length} faults`); process.exit(1); }
}
