/* The measured San Francisco, made ready to ride. The phone (join.js), the online server and whoever checks a run (server/relay/city.mjs) all make it here, so that they have
   the same streets, walls and parked cars, and give it the same name (worldId): players whose cities differ in anything that can be felt never meet. No DOM, no three.js.
   Something new that can be felt gets one line in PARTS. Its file then goes to the server by itself (server/cloud/files.mjs), and the file's version is part of the city's name. */
import { createParking, PARKED_ID } from '../game/world/parking.js';
import { endZones } from '../game/world/endzone.js';
import { createWalks, listWidths, parseDriveways, parseWidths } from '../game/world/walks.js';
import { createStairs, parseStairs } from '../game/world/stairs.js';
import { createHumps, parseHumps } from '../game/world/humps.js';
import { createRails, parseRails } from '../game/world/rails.js';
import { createHard, trunksOf } from '../game/world/hard.js';

/** { key: its file in a city's list (sets.js: key and key + '_BYTES'), id: a word for the city's name, read(buffer) -> what is in the file, put(world, that) }, in the order they are put in.
    traffic: true if cars, buses or city skaters go another way because of it. All others are only for whoever rides: the session server, where nobody does, then names them without reading them.
    A city whose list lacks the file is made without it. */
export const PARTS = [
  { key: 'WALKS', id: 'widths', read: parseWidths, put: listWidths }, // how wide each sidewalk is; before the sidewalks themselves
  { key: 'DRIVES', id: 'walks', read: parseDriveways, put: createWalks }, // sidewalks, with the driveways through their kerbs
  { key: 'STAIRS', id: 'stairs', read: parseStairs, put: createStairs }, // after the sidewalks, because they end on them
  { key: 'HUMPS', id: 'humps', read: parseHumps, put: createHumps }, // cars go straight over them, and are only drawn higher there
  { key: 'RAILS', id: 'rails', read: parseRails, put: createRails }, // Muni's tracks: a median that carries them is level with the street
  { key: 'STAND', id: 'trees', read: trunksOf, put: (world, trunks) => createHard(world).trunks(trunks) }, // the trees, whose trunks are solid; the page draws the same ones (laser.js trees)
];

/// The files that the city itself is made of: its houses, its streets and ground. Everything here and in PARTS has its version in the city's name, and so have PATCH and NEAR, the finer ground beside the streets (`fine` below).
const CORE = ['FILE', 'GROUND'], versionOf = (file) => /([0-9a-f]+)\.bin$/.exec(file)[1];

/** Of a city's list, the files that the server needs too. The rest is only for the eye. */
export const riddenFiles = (F) => [...CORE, 'PATCH', 'NEAR', ...PARTS.map((p) => p.key)].map((k) => F[k]).filter(Boolean);

/// The parts that this city has, read. get(file, bytes) -> the unpacked file, tried twice. A part that does not load is left out, and `whole` is then false. ridden: false where nobody rides.
export async function partsOf(F, get, { ridden = true, parts = PARTS } = {}) {
  let whole = true; const list = await Promise.all(parts.filter((p) => F[p.key]).map(async (p) => {
    const file = F[p.key], bytes = F[`${p.key}_BYTES`], version = versionOf(file); if (!ridden && !p.traffic) return { id: p.id, version, put() {} };
    try { return { ...p, version, what: p.read(await get(file, bytes).catch(() => get(file, bytes))) }; } catch (e) { console.warn(`${p.id} left out:`, e); whole = false; return null; }
  }));
  return { whole, list: list.filter(Boolean) };
}

/** data = loadWorld(); measured: on the streets and the ground of the laser; fine: the version of the finer ground beside them, plain: it did not load (laser.js loadLaserGround). laser = { name, files: the city's list, walls(), passages, parts() } (laser.js loadLaser, or the server's), or null: the old city's houses.
    Changes data (walls, graph, worldId) and returns { world, whole }. whole: nothing of the measured city is missing, so it is the one the server has. */
export async function makeCity({ F, data, measured = false, fine = '', plain = false, laser = null, parking = false }) {
  if (measured) data.worldId += plain ? '-land-plain' : fine ? `-land.${fine}` : '-land';
  if (laser) { data.walls = laser.walls(); data.graph = Object.assign(Object.create(Object.getPrototypeOf(data.graph)), data.graph, { passages: laser.passages }); data.worldId += `-laser${laser.name ? `-${laser.name}` : ''}-${CORE.filter((k) => laser.files[k]).map((k) => versionOf(laser.files[k])).join('.')}`; }
  const world = F.createWorld(data), parts = laser ? await laser.parts() : { whole: false, list: [] };
  for (const p of parts.list) { p.put(world, p.what); data.worldId += `-${p.id}.${p.version}`; }
  if (parking) { world.endZones = endZones(world, data.routes); createParking(world, data.routes, null, world.endZones); data.worldId += PARKED_ID; } // last, because the cars stand on what is there, and tools/game/playtest/ride.mjs looks for them at the end of the name
  return { world, whole: measured && !plain && !!laser && parts.whole && parking };
}
