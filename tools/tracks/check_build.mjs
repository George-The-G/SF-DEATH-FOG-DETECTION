/* Checks the made objects of a finished level against the build rules (site/v3/game/world/build.js): everything that stands on the ground reaches the
   ground that is drawn, near and far, under its whole footprint, nothing floats, and every wire runs from tower to tower.

     node tools/tracks/check_build.mjs <level folder>         exit code 1 and a list if something is wrong */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { faults, linkFaults, reachFaults, ROOT, stripFaults } from '../../site/v3/game/world/build.js';
import { createEdge, curbBack, post, postFoot, STEP, CURB_W } from '../../site/v3/game/world/edge.js';
import { createFences } from '../../site/v3/game/world/fence.js';
import { createSigns, signObject } from '../../site/v3/game/world/signs.js';
import { placeLamps, lampObject } from '../../site/v3/game/world/lamps.js';
import { layCourse, restsOn } from '../../site/v3/game/world/course.js';
import { lines, strands } from '../../site/v3/game/world/power.js';
import { farGround, footOf } from '../../site/v3/game/render/farground.js';
import { QUALITY } from '../../site/v3/game/render/city.js';
import { dips, DEEP, WIDTH } from '../../site/v3/game/render/barriers.js';
import { plantPoles } from '../../site/v3/city/poles.js';
import { COLS, fetcher, parse, ringOf, rootsOf } from '../../site/v3/city/laser_parts.js';

const TALLEST = 75; // m: the tallest tower a survey has shown is 50 m, and one at the edge of it is measured to its wire. A taller one was made up where a wire was lost over a canyon
const OFF = 12; // m a tower's measured foot may lie above or below the game's ground, which is coarse away from the road
const PLINTH = 12; // m a house may reach down: more than that and its place or its measured foot is wrong
const UNDER = 4; // m of air every wire keeps above the ground

/// -> { checked: { kind: number }, wrong: [sentence] }. data: loadWorld() of the level. houses: the squares of its city.bin, or null. course: its course.json, or null.
export function checkBuild(data, houses = null, course = null) {
  const world = createWorld(data), sf = {}, wrong = [], checked = {}, ground = (x, z, y = 0) => world.surface(x, z, 0, 0, sf, y).y, near = data.terrain.at;
  const seen = [...new Set(Object.values(QUALITY).map((q) => q.off))].map((off) => footOf(near, farGround(data.terrain, near, { graph: data.graph, off }))); // the ground as each picture quality draws it
  const each = (test) => { const out = new Set(); for (const f of seen) { world.foot = f; for (const w of test(f)) out.add(w); } return [...out]; }; // world.foot: what the game's own drawing goes by
  const look = (kind, list, test) => { checked[kind] = list.length; list.forEach((o, i) => { for (const f of test(o)) wrong.push(`${kind} ${i}: ${f}`); }); };
  if (data.power) {
    const all = lines(data.power, ground), low = (f) => (x, z, y) => Math.min(ground(x, z, y), f(x, z)), deep = seen.map((f) => lines(data.power, low(f)).objects); let i = 0;
    look('tower', all.objects, (o) => [...new Set(deep.flatMap((d, k) => faults(d[i], (x, z) => low(seen[k])(x, z, o.parts[0].a[1])))), ...(i++, []), ...(o.parts.some(({ a: [x, y, z] }) => { const s = world.surface(x, z, 0, 0, sf, y); return s.onRoad && y < s.y + 1; }) ? ['it stands on a street'] : [])]);
    data.power.towers.forEach(([x, z, foot, top], i) => { const y = data.terrain.at(x, z); if (top - foot > TALLEST) wrong.push(`tower ${i}: ${Math.round(top - foot)} m tall, which no tower is`); if (!Number.isFinite(y)) wrong.push(`tower ${i}: it stands outside the level's ground`); else if (Math.abs(y - foot) > OFF) wrong.push(`tower ${i}: its foot is ${(foot - y).toFixed(1)} m off the ground`); });
    checked.wire = all.links.length; for (const f of linkFaults(all.links, all.objects)) wrong.push(f);
    strands(data.power, all).forEach((s, i) => { const least = Math.min(...s.map(([x, y, z]) => y - ground(x, z, y))); if (!(least > UNDER)) wrong.push(`wire ${i}: ${least.toFixed(1)} m above the ground`); });
  }
  if (data.edge) {
    createEdge(world, data.edge);
    look('post', world.edge.posts, (p) => each((f) => faults(post({ ...p, foot: postFoot(p, world) }), f)));
    look('curb', world.edge.curbs, (l) => [...stripFaults(l, ground, STEP), ...each((f) => l.flatMap((p) => (curbBack(p, world) < f(p.x - p.tz * p.side * CURB_W, p.z + p.tx * p.side * CURB_W) ? [] : ['its back ends over the ground'])))]);
  }
  if (data.fences) { // built on the ground of each picture quality, and judged on it
    let first = null; const said = new Set();
    for (const f of seen) {
      world.foot = f; const list = createFences(world, data.fences); first ||= list;
      list.forEach(({ kind, line, objects, links, sheets }, i) => {
        const say = (w) => said.add(`${kind} fence ${i}: ${w}`); for (const o of objects) for (const w of faults(o, f)) say(w); for (const w of linkFaults(links, objects)) say(w);
        for (const p of line) if (world.surface(p.x, p.z, 0, 0, sf, p.y).onRoad) say('it stands on a street');
        for (const [a, b] of sheets) if (Math.max(a[1] - f(a[0], a[2]), b[1] - f(b[0], b[2])) > 0) say('its netting ends over the ground');
      });
    }
    checked.fence = first.length; wrong.push(...said);
  }
  if (data.signs) {
    let first = null; const said = new Set();
    for (const f of seen) {
      world.foot = f; const s = createSigns(world, data.signs), list = s.near(0, 0, 1e5); first ||= { list, stats: { ...s.stats } };
      list.forEach((o, i) => { for (const w of faults(signObject(o), f)) said.add(`${o.kind === 'stop' ? 'stop sign' : 'traffic light'} ${i}: ${w}`); if (world.surface(o.x, o.z, 0, 0, sf, o.y).onRoad) said.add(`${o.kind === 'stop' ? 'stop sign' : 'traffic light'} ${i}: it stands on a street`); });
    }
    checked.stop = first.stats.stops; checked.light = first.stats.lights; checked.lightByRule = first.stats.guessed; wrong.push(...said);
  }
  if (data.lamps) {
    if (data.overhead) world.overhead = plantPoles(data.overhead, world); // some hang on wooden poles
    look('lamp', placeLamps(world, data.lamps), (p) => each((f) => faults(lampObject(p, Math.min(p.y, f(p.x, p.z)) - ROOT), f)));
  }
  if (course) {
    let first = null; const said = new Set();
    for (const f of seen) {
      world.foot = f; const c = layCourse(world, course); first ||= c;
      for (const [kind, list] of [['bale', c.bales], ['water wall', c.walls]]) list.forEach((o, i) => { const [x, y, z] = o.feet[0]; for (const w of faults(o, (u, v) => restsOn(world, u, v, y + 1))) said.add(`${kind} ${i}: ${w}`); if (world.surface(x, z, 0, 0, sf, y).onRoad && Math.abs(sf.lat) < sf.halfW - 1.3) said.add(`${kind} ${i}: it stands on the road`); });
    }
    checked.bale = first.bales.length; checked.waterWall = first.walls.length; wrong.push(...said);
  }
  look('wall', data.barriers || [], (b) => each((f) => {
    const dip = dips(b, f), w = WIDTH[b.kind], out = [];
    for (let i = 1; i < b.pts.length; i++) for (const u of [0, 0.5, 1]) for (const q of [0, w]) { // between its points too
      const [p, r] = [b.pts[i - 1], b.pts[i]], [m, n] = [b.out[i - 1], b.out[i]], at = (k) => p[k] + (r[k] - p[k]) * u, side = (k) => (m[k] + (n[k] - m[k]) * u) * q, up = at(2) + dip[i - 1] + (dip[i] - dip[i - 1]) * u - DEEP - f(at(0) + side(0), at(1) + side(1));
      if (up > 0) out.push(`it ends over the ground after point ${i - 1}`);
    } return out;
  }));
  if (data.overhead) {
    const list = data.overhead.poles; checked.pole = list.length;
    for (const w of each((f) => plantPoles(data.overhead, world).near(0, 0, 1e5).poles.flatMap(([x, y, z]) => (y < f(x, z) ? [] : [`pole at ${x}, ${z}: it ends over the ground`])))) wrong.push(w);
  }
  if (houses) {
    checked.house = 0;
    houses.forEach(({ parts: P, foot }, s) => {
      checked.house += P.length / COLS;
      for (const w of each((f) => { const deep = rootsOf(P, foot, f), out = []; for (let k = 0; k < P.length; k += COLS) { const d = deep[k / COLS], name = `house at ${P[k].toFixed(0)}, ${P[k + 1].toFixed(0)}`; for (const e of reachFaults(ringOf(P, k), foot[P[k + 8]] - d, f)) out.push(`${name}: ${e}`); if (d > PLINTH) out.push(`${name}: it would stand on ${d.toFixed(0)} m of wall`); } return out; })) wrong.push(w);
    });
  }
  return { checked, wrong };
}

/// The houses of a level (city.bin, named in laser.json), or null. read(address) -> ArrayBuffer.
export async function housesOf(dir, read) {
  const m = await read(`${dir}laser.json`).then((b) => JSON.parse(new TextDecoder().decode(b)), () => null);
  return m && m.city ? parse(await fetcher(read)(dir + m.city.file, m.city.bytes)).squares : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const dir = `${pathToFileURL(resolve(process.argv[2])).href}/`, read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const data = await loadWorld({ base: '', dataDir: dir, buildings: null, drawn: true, read }), named = JSON.parse(readFileSync(new URL('roads.json', dir), 'utf8')), { checked, wrong } = checkBuild(data, await housesOf(dir, read), named.course ? JSON.parse(readFileSync(new URL(named.course, dir), 'utf8')) : null);
  for (const k of ['edge', 'power', 'barriers', 'overhead', 'paint', 'fences', 'signs', 'lamps']) if (named[k] && !data[k]) wrong.push(`${named[k]} cannot be read`); // the game would open the level without it
  console.log(JSON.stringify(checked)); for (const w of wrong.slice(0, 40)) console.error(w); if (wrong.length) { console.error(`${wrong.length} faults`); process.exit(1); }
}
