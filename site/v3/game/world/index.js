/* The world every simulation asks about: street surface, walls, ground and wetness. No DOM, no three.js, deterministic (CONTRACTS.md sections 3 and 4). */
import { loadStreets, createRoadSurface, SIDEWALK_M, KERB_M } from './roads.js';
import { parseTerrain, makeTerrain, patchwork } from './terrain.js';
import { withNear } from './near.js';
import { createSolids, addBarriers } from './solids.js';
import { parseWalls, createWalls, createNearWalls, groundWalls } from './walls.js';

const fetchRead = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); };

/// Load the city (or a custom track at dataDir). base is the URL of site/v3/. read(url) may replace fetch (Node). district picks fine ground: 'all', patch id, or null.
/// ground: heights that are already made (city/ground.js); the files of the ground are then not read.
/// keep: false on a server, which can hold several cities, each only as long as somebody is in it (loadStreets).
/// drawn: also what a level has only for the eye (brush, overhead, paint). Without it, or when such a file cannot be read, they are null: a missing picture never keeps a level from opening, and the online server does not get these files.
/// ridden: also what stops whoever rides (world/hard.js): its barriers and fences, and the power lines, near which no tree stands. drawn has them too. `bare` in the answer: one of these is missing, so it is another world than others have.
export async function loadWorld({ base = './', dataDir = 'game/data/', buildings = 'data/buildings.bin', district = 'all', onProgress = null, read = fetchRead, drawn = false, ridden = false, keep = true, ground: laid = null } = {}) {
  const dir = dataDir.endsWith('/') ? dataDir : `${dataDir}/`;
  const at = (p) => (typeof base === 'string' ? base + p : new URL(p, base).href);
  let done = 0; const get = async (p) => { const b = await read(at(p)); done++; if (onProgress) onProgress(Math.min(1, done / 5)); return b; };
  const streetsP = loadStreets({ base, dataDir: dir, read, keep }), fineP = laid ? [] : streetsP.then(({ meta: m }) => Promise.all(Object.keys(m.districts || {}).filter((k) => district === 'all' || k === district).map((k) => get(dir + m.districts[k].terrain))));
  const wallsP = !buildings ? null : dir === 'game/data/' ? get(buildings) : get(buildings).catch(() => null); // a level may have no buildings, the city must
  const nearP = streetsP.then(({ meta: m }) => (m.near && district === 'all' ? get(dir + m.near) : null)); // a level's measured ground beside its road
  const edgeP = streetsP.then(({ meta: m }) => (m.edge ? get(dir + m.edge).then((b) => JSON.parse(new TextDecoder().decode(b))) : null)); // its curbs, posts and turnouts (edge.js)
  const surfaceP = streetsP.then(({ meta: m }) => (m.surface ? get(dir + m.surface).then((b) => JSON.parse(new TextDecoder().decode(b))) : null)); // where it is bad pavement or dirt (pave.js): it rides differently there, so everyone gets it
  const humpsP = streetsP.then(({ meta: m }) => (m.humps ? get(dir + m.humps).then((b) => JSON.parse(new TextDecoder().decode(b))) : null)); // its speed humps (humps.js): they change the ride, so whoever checks one needs them too
  const sidewalksP = streetsP.then(({ meta: m }) => (m.sidewalks ? get(dir + m.sidewalks).then((b) => JSON.parse(new TextDecoder().decode(b))) : null)); // which side of which street has a sidewalk (walks.js): the same
  const drivewaysP = streetsP.then(({ meta: m }) => (m.driveways ? get(dir + m.driveways).then((b) => JSON.parse(new TextDecoder().decode(b))) : null)); // where its curb is low for them (walks.js): the same
  const HARD = ['barriers', 'fences', 'power']; let bare = false;
  const picture = (key) => streetsP.then(({ meta: m }) => ((drawn || ridden && HARD.includes(key)) && m[key] ? get(dir + m[key]).catch((e) => { console.warn(`${m[key]} left out:`, e); if (HARD.includes(key)) bare = true; return null; }) : null)), text = (key, v = null) => picture(key).then((b) => {
    if (!b) return null; try { const o = JSON.parse(new TextDecoder().decode(b)); if (!o || (v !== null && o.v !== v)) throw new Error(`version ${o && o.v}`); return o; } catch (e) { console.warn(`${key} left out:`, e); if (HARD.includes(key)) bare = true; return null; } // damaged, or of a version this game does not know
  });
  const barriersP = text('barriers'), overheadP = text('overhead'), paintP = text('paint'), brushP = picture('brush'), powerP = text('power', 2), fencesP = text('fences', 1), signsP = text('signs', 1), lampsP = text('lamps', 1); // low walls and concrete barriers; wooden poles and wires; which lines are painted on it; bushes (render/brush.js); high-voltage lines (render/power.js); fences and gates (render/fence.js); stop signs and traffic lights (world/signs.js); street lamps (world/lamps.js)
  const [{ graph, meta, routes }, city, fine, walls, near, barriers, brush, overhead, edge, power, paint, fences, surface, humps, signs, sidewalks, driveways, lamps] = await Promise.all([streetsP, laid ? null : get(dir === 'game/data/' ? 'game/data/terrain_city.bin' : `${dir}terrain_city.bin`), fineP, wallsP, nearP, barriersP, brushP, overheadP, edgeP, powerP, paintP, fencesP, surfaceP, humpsP, signsP, sidewalksP, drivewaysP, lampsP]);
  let terrain = laid; if (!laid) {
    const cityT = parseTerrain(city), patches = fine.map(parseTerrain), ground = patches.length > 1 ? patchwork(cityT, patches) : patches.length ? makeTerrain(patches[0], cityT.at) : cityT;
    terrain = near ? await withNear(ground, near) : ground; terrain.city = cityT;
  }
  return { graph, terrain, walls: walls ? parseWalls(walls) : null, wet: null, barriers, brush, overhead, edge, power, paint, fences, surface, humps, signs, sidewalks, driveways, lamps, course: meta.course ? dir + meta.course : null /* where its skate event is, read when there is one (render/course.js) */, bare, worldId: meta.worldId, closed: !!meta.closed, routes, districts: meta.districts, stats: meta.stats };
}

/// Build the world queries. walls: parseWalls(), or { find, x0, z0 } for walls made near whoever rides (walls.js createNearWalls). wet is null or { data: Uint8Array [frame][column], frames, cols, stepMin } (day0.u8 layout, 255 = no data).
export function createWorld({ graph, terrain, walls = null, wet = null, barriers = null, brush = null, overhead = null, paint = null, lamps = null }) {
  const road = createRoadSurface(graph, terrain && terrain.near && !terrain.near.walks ? { side: 1, fade: 1.5 } : {}), g = graph; // the measured ground begins 1 m beside the asphalt (EDGE_M in tools/tracks/near.py)
  const ground = (x, z) => { const y = terrain ? terrain.at(x, z) : 0; return y === y ? y : 0; };
  const W = {}, hit = walls && walls.find ? createNearWalls(walls, terrain ? ground : null) : walls ? createWalls(terrain ? groundWalls(walls, ground) : walls, g.passages) : null;

  const world = { lists: hit?.lists, graph, terrain, kerbs: true /* sidewalks beside the streets? A mountain road has none (app.js) */, barriers, solids: addBarriers(createSolids(), barriers) /* what stands along a road, for his hand; whoever draws rails and fences adds them. What stops him: world.hard (hard.js) */, brush, poles: overhead, lamps, paint, minute: 0, road, hasWalls: !!hit, real: true }; // real speeds (REAL in sim/body.js), for everyone; a saved ride sets what it was ridden with (core/game.js)

  /// Wetness 0..100 of a street at distance s, at a minute from the start of the wetness file. Mixes neighbours in space and time. none: the answer where the file has no data.
  world.wetAt = (edge, s, minute, none = 0) => {
    if (!world.wet || edge < 0) return none;
    const { data, frames, cols, stepMin } = world.wet, o = g.wetOff[edge], n = g.wetOff[edge + 1] - o; if (n < 1) return none;
    const f = Math.min(n - 1, Math.max(0, s / g.edgeLen[edge] * (n - 1))), a = Math.floor(f), b = Math.min(n - 1, a + 1), u = f - a;
    const t = Math.min(frames - 1, Math.max(0, minute / stepMin)), t0 = Math.floor(t), t1 = Math.min(frames - 1, t0 + 1), v = t - t0;
    let sum = 0, w = 0;
    for (let i = 0; i < 4; i++) {
      const k = (i & 1 ? u : 1 - u) * (i & 2 ? v : 1 - v); if (k <= 0) continue;
      const col = g.wetCol[o + (i & 1 ? b : a)]; if (col >= cols) continue; // the file may cover the two districts only
      const d = data[(i & 2 ? t1 : t0) * cols + col]; if (d === 255 || d === undefined) continue;
      sum += k * d; w += k;
    }
    return w > 0 ? Math.min(100, sum / w) : none;
  };
  /// Replace the wetness data. Everyone in a session must use the same file (session.weatherId).
  world.setWet = (w) => { world.wet = w; };
  world.wet = wet;

  /// Street or ground under a point. See CONTRACTS.md section 4.
  world.surface = (x, z, hx = 0, hz = 0, out = {}, yHint = undefined) => {
    const r = road.at(x, z, hx, hz, yHint);
    let { y, gx, gz } = r;
    if (r.w < 1) {
      const w = r.w, e = 0.5, t = ground(x, z), tx = (ground(x + e, z) - ground(x - e, z)) / (2 * e), tz = (ground(x, z + e) - ground(x, z - e)) / (2 * e);
      y = t + (y - t) * w; gx = tx + (gx - tx) * w; gz = tz + (gz - tz) * w;
    }
    const l = Math.sqrt(1 + gx * gx + gz * gz), near = r.found;
    out.y = y; out.nx = -gx / l; out.ny = 1 / l; out.nz = -gz / l; out.onRoad = r.onRoad; out.edge = near ? r.edge : -1; out.s = r.s; out.lat = r.lat;
    out.halfW = out.edge >= 0 ? g.edgeHalfW[out.edge] : 0; out.tx = r.tx; out.tz = r.tz; out.grade = gx * r.tx + gz * r.tz; out.node = r.node;
    out.paved = r.onRoad; out.lift = 0;
    if (world.walks) { // sidewalks as they are drawn (walks.js)
      out.kerb = 0; if (near && !r.onRoad) { const o = r.lat < 0 ? -1 : 1, wx = -r.tz * o, wz = r.tx * o; world.walks.at(r.edge, r.s, r.side, r.past, W, x, z, r.y); out.paved = W.on; out.lift = W.y; if (W.y) { out.y += W.y; if (W.slope) { gx += wx * W.slope; gz += wz * W.slope; if ('bump' in out) out.bump += W.slope * (wx * hx + wz * hz); const m = Math.sqrt(1 + gx * gx + gz * gz); out.nx = -gx / m; out.ny = 1 / m; out.nz = -gz / m; } } }
    } else { const f = near ? g.edgeFlags[out.edge] : 2; out.kerb = world.kerbs && near && !r.onRoad && !(f & 2) && r.past < (f & 1 ? 0.8 : SIDEWALK_M) ? KERB_M : 0; } // how much higher than y the sidewalk is drawn (render/roads.js) where the physics leaves it out
    out.wet = out.edge >= 0 ? world.wetAt(out.edge, out.s, world.minute) : 0;
    return out;
  };
  world.collide = (x, z, r, out = {}, y = undefined) => {
    if (hit) return hit.collide(x, z, r, out, y);
    out.x = x; out.z = z; out.nx = 0; out.nz = 0; out.hits = 0; out.wedged = false; return out;
  };
  world.nearestRoad = (x, z, maxR = 400) => road.nearest(x, z, maxR);
  world.along = road.along;
  /// Top of the building over a point, true metres, or -Infinity.
  world.roofAt = (x, z) => (hit ? hit.roof(x, z) : -Infinity);
  return world;
}
