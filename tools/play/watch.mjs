/* A ride to watch: the computer rider (spikes/rider/) skates a level's road and the ride is kept as a clip, the file format of the game's own saved rides (site/v3/game/core/reel.js). No browser, no recording of a person in it.
     node tools/play/watch.mjs <level id> [--route <road id>] [--from 1200 --to 1600] [--seeds 4] [--name "New rider"] [--out <file.json>]
   --from, --to: metres down the road; a stretch takes a few seconds, a whole road one or two minutes. --seeds: how many rides are tried at once; the cleanest that arrives is kept.
   The file goes to site/v3/play/rides/ (not in git), where the road playground lists it as "Watch: <name>". road.mjs --ride takes it along to a private page.
   It says which build of the road (`ground`) and which physics (`physics`) it was made on. Poses are kept, so another physics later changes nothing in it; another road does, and the page says so.
   Prints how the ride went as JSON, and fails when none arrives (--keep any: keep the longest). */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const V3 = new URL('../../site/v3/', import.meta.url), RIDES = fileURLToPath(new URL('play/rides/', V3)), HZ = 60, EDGE = 3.7 /* m from the middle: off the asphalt */, LOST = 15;
const game = (f) => import(new URL(`game/${f}`, V3).href);
const setup = async () => ({ hardware: (await game('skater/hardware.js')).PRESETS.ryan_zm1, gloveMaxFrac: 0.24, gloveMu: 0.18 }); // the board and glove of skater/player2.js: the poses are worked out with those

/// One ride: the state of the simulation at every tick, and how it went.
async function rideOnce({ track, route, from, to, seed }) {
  const { createRider } = await import('../../spikes/rider/rider.mjs'), { loadTrackCourse } = await import('../calibration/loss.mjs');
  const course = loadTrackCourse(track, { route }), end = Math.min(to || Infinity, course.lengthM - 20), rider = createRider(course, { seed, sim: await setup() }), rows = [];
  let off = 0, falls = 0, top = 0, m = null; rider.start(from, from > 60 ? Math.min(rider.vRef[Math.round(from)], 12) : 4);
  for (let k = 0; k < HZ * 1500; k++) {
    m = rider.step(); rows.push(m.sim.save()); top = Math.max(top, m.sim.s.speed); if (Math.abs(m.lat) > EDGE) off++; if (m.lost === 13) falls++;
    if (m.s >= end || Math.abs(m.lat) > LOST) break;
  }
  const wide = rows[0].length, all = new Float64Array(rows.length * wide); rows.forEach((r, i) => all.set(r, i * wide));
  return { rows: all, wide, seed, arrived: m.s >= end, at: Math.round(m.s), seconds: Math.round(rows.length / HZ), slides: rider.stats.slides.length, pastBalance: falls, offRoadSeconds: +(off / HZ).toFixed(1), topKmh: Math.round(top * 3.6) };
}

/// The ride as a clip: the player's own body put into each state, seen as the game sees it.
export async function clipOf(ride, { track, route = '', name }) {
  const [W, { makeSession }, { readyLevel }, { createRideReel }, { physicsId }, { createBody }, wire, { gearOf, wearOf, styleOf }] = await Promise.all([game('world/index.js'), game('core/session.js'), game('world/level.js'), game('core/reel.js'), game('core/ride.js'), game('skater/player2.js'), game('wire.js'), game('open/gear.js')]);
  const read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, dataDir = `game/tracks/${track}/`, meta = JSON.parse(readFileSync(new URL(`${dataDir}meta.json`, V3)));
  const F = await wire.loadParts({ sim2: true }), data = await W.loadWorld({ base: V3.href, read, dataDir, buildings: `${dataDir}buildings.bin` }), { world } = readyLevel(F, data), road = data.routes.find((r) => r.id === route) || data.routes[0];
  const alone = { near() {} }, gear = gearOf(null), body = createBody(world, 'skater'), g = { tick: 0, mode: { body, actors: [] }, parts: { world, session: makeSession({ worldId: data.worldId, density: 0 }), traffic: alone, npc: alone, net: { peers() {} } } }, reel = createRideReel({ keep: Infinity });
  const state = new Float64Array(ride.wide); body.sim.load(ride.rows.subarray(0, ride.wide)); const { x, z, h } = body.sim.s; body.place(x, z, h, body.sim.s.speed);
  for (let k = 0; k < ride.rows.length; k += ride.wide) { state.set(ride.rows.subarray(k, k + ride.wide)); body.sim.load(state); body.rider.slider.read(); body.load(body.save()); g.tick++; reel.tick(g, true, () => road.name); }
  const clip = reel.take({ color: 0xff7a2f, deck: 0xf2c531, outfit: { ...wearOf(gear), style: styleOf(gear) }, world: track, worldName: meta.name || road.name, ground: data.worldId, zero: [meta.x0, meta.y0], page: `game.html?track=${track}&route=${road.id}&beta=1`, physics: physicsId(createBody), name });
  if (!clip) throw new Error('the ride is too short for a clip');
  const last = body.sim.s; if (Math.hypot(body.s.x - last.x, body.s.z - last.z) > .1 || Math.hypot(last.x - x, last.z - z) < 1) throw new Error('the drawn skater did not follow the ride: the way a state is put into the body (skater/player2.js, ride2.js) has changed'); clip.id = clip.made = Date.now(); return { clip, route: road.id };
}

/// Typed arrays as { $a: kind, b: base64 }, as play/ride.js reads them.
export const pack = (clip) => JSON.stringify(clip, (k, v) => (ArrayBuffer.isView(v) ? { $a: v.constructor.name, b: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') } : v));

if (!isMainThread) { const r = await rideOnce(workerData); parentPort.postMessage(r, [r.rows.buffer]); }
else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [track, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
  if (!/^[a-z0-9-]+$/.test(track || '') || !existsSync(new URL(`game/tracks/${track}/meta.json`, V3))) { console.error('usage: node tools/play/watch.mjs <level id> [--route id] [--from m --to m] [--seeds n] [--name text] [--out file]'); process.exit(2); }
  const roads = JSON.parse(readFileSync(new URL(`game/tracks/${track}/routes.json`, V3))).routes.map((r) => r.id); if (opt('route') && !roads.includes(opt('route'))) { console.error(`${track} has no road "${opt('route')}". It has: ${roads.join(', ')}`); process.exit(2); }
  const route = opt('route', ''), from = +opt('from', 20), to = +opt('to', 0), name = opt('name', 'Computer rider'), seeds = +opt('seeds', Math.min(4, availableParallelism()));
  const rides = await Promise.all(Array.from({ length: seeds }, (_, i) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { track, route, from, to, seed: i + 1 } }); w.once('message', ok); w.once('error', no); })));
  const bad = (r) => (r.arrived ? 0 : 1e6 - r.at) + r.pastBalance * 10 + r.offRoadSeconds, best = rides.sort((a, b) => bad(a) - bad(b))[0], { rows, wide, ...how } = best;
  if (!best.arrived && opt('keep') !== 'any') { console.error(`no ride arrived: ${JSON.stringify(rides.map(({ rows: _, wide: __, ...r }) => r))}. Try more --seeds, a stretch (--from, --to), or --keep any`); process.exit(1); }
  const { clip, route: id } = await clipOf(best, { track, route, name }), slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ride', file = resolve(opt('out', join(RIDES, `${track}-${slug}.json`)));
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, pack(clip)); if (dirname(file) === resolve(RIDES)) listRide(RIDES, basename(file), clip);
  console.log(JSON.stringify({ file, ...how, look: `game.html?track=${track}&route=${id}&beta=1&clipcam=1&density=0&tod=840&ride=${basename(file)}` }));
}

/// The list of the rides in a folder (index.json), with this one in it.
export function listRide(dir, file, clip) {
  const entry = { file, track: clip.world, route: new URLSearchParams(clip.page.split('?')[1]).get('route'), name: clip.name, made: clip.made, road: clip.ground, physics: clip.physics };
  const f = join(dir, 'index.json'), old = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : []; writeFileSync(f, JSON.stringify([entry, ...old.filter((q) => q.file !== entry.file)], null, 1));
}
