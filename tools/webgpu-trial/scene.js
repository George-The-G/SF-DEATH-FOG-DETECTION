/* WebGPU trial: Old San Marcos as the game builds it (the same modules, files and order as game/app.js), without the skater, people, cars, clouds and the sky's shader. Built once for each three.js. */
import { loadParts } from '../../site/v3/game/wire.js';
import { readyLevel } from '../../site/v3/game/world/level.js';
import { clearTrees } from '../../site/v3/game/world/endzone.js';
import { clearTurnouts } from '../../site/v3/game/world/edge.js';
import { clearLines } from '../../site/v3/game/world/power.js';
import { setViewEx } from '../../site/v3/game/render/scale.js';
import { loadTrackLaser } from '../../site/v3/city/laser.js';
import { createCity } from '../../site/v3/game/render/city.js';
import { createRoads } from '../../site/v3/game/render/roads.js';
import { createEdgeView } from '../../site/v3/game/render/edge.js';
import { createPowerView } from '../../site/v3/game/render/power.js';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';

export const TRACK = 'old-san-marcos';
/** The level's data, once for all ways. base: address of site/v3/ */
export async function loadLevel(base) {
  const dir = `game/tracks/${TRACK}/`, get = async (p, as) => { const r = await fetch(new URL(p, base)); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r[as](); };
  const meta = await get(dir + 'meta.json', 'json'), manifest = await get(dir + 'laser.json', 'json'); setViewEx(meta.view_ex);
  const laser = await loadTrackLaser((p) => get(p, 'arrayBuffer'), manifest, dir), data = await loadWorld({ base, drawn: true, dataDir: dir, buildings: dir + 'buildings.bin' }); if (laser.city) data.walls = laser.walls();
  const { world } = readyLevel({ createWorld }, data); world.biome = meta.biome; if (meta.near_color) world.leafHue = meta.near_color.brush; world.greens = true;
  world.trees = await laser.trees(world); world.trees.stand = clearLines(clearTurnouts(clearTrees(world.trees.stand, world.endZones || []), world), world, data.power);
  return { base, dir, meta, laser, data, world };
}
/** The scenery for one three.js. L: { light: as createSky().light, colours of that three } */
export async function buildScene(THREE, level, light, quality = 'low') {
  const { base, dir, meta, laser, data } = level, world = Object.create(level.world), scene = new THREE.Scene(); // each has its own ground to stand on (world.farGround)
  scene.userData.gameLight = light; const NO_WALLS = new Uint32Array([0x31444c42, 0, 0, 0, 0, 0, 0]).buffer;
  const city = createCity({ THREE, scene, meta, world, assets: { buildings: NO_WALLS, terrain: null }, quality, base, trackDir: dir }); await city.ready;
  const houses = laser.build({ THREE, far: true, warm: true, tall: true, ground: world.foot }); if (houses) scene.add(houses);
  const roads = createRoads({ THREE, scene, graph: data.graph, world, quality, base, dressing: meta.dressing || {} }), edge = world.edge ? createEdgeView({ THREE, scene, world }) : null, power = data.power ? createPowerView({ THREE, scene, world, file: data.power }) : null;
  const find = (name) => { let g = null; scene.traverse((o) => { if (!g && o.name === name && o.userData.trial) g = o; }); return g; };
  return { scene, city, roads, houses, edge, power, world, update(focus) { houses?.userData.refine?.(focus.eye); const more = city.update(focus); roads.update(focus, 0); edge?.update(focus); return more; }, get trees() { return find('dress-trees')?.userData.trial; }, get brush() { return find('brush')?.userData.trial; }, find };
}
