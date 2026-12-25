/* The game's own streets, houses and cars for the test page (moves.js), drawn by the game's own code. Only loaded when somebody picks a run. */
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { SLOW_EVERY } from '../../site/v3/game/core/const.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createCity } from '../../site/v3/game/render/city.js';
import { createRoads } from '../../site/v3/game/render/roads.js';
import { createSky } from '../../site/v3/game/render/sky.js';
import { createTrafficView } from '../../site/v3/game/render/traffic.js';
import { createEntities } from '../../site/v3/game/render/entities.js';
import { createChaseCamera } from '../../site/v3/game/render/camera.js';
import { VIEW_EX, ENTITY_SCALE, SKATER_SCALE } from '../../site/v3/game/render/scale.js';
import { createStreet } from '../../site/v3/game/skater/street.js';

const NOON = Date.UTC(2026, 5, 21, 21); // two in the afternoon in June
const HALF_L = [2.3, 2.4, 6, 2.8], HALF_W = [0.95, 1, 1.3, 1.05]; // by kind of car, as in modes/util.js

/** createTown({ THREE, renderer, base, onProgress }): base is where the site's data/ and game/data/ are. */
export async function createTown({ THREE, renderer, base, onProgress = () => {} }) {
  const data = await loadWorld({ base, onProgress }), world = createWorld(data), routes = data.routes.map(makeRoute), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.3, 12000), quality = 'med';
  const session = makeSession({ seed: 7, density: 1, todStartMin: 14 * 60 }), traffic = createTraffic({ graph: data.graph, session, world, routes: data.routes }), groundAt = (x, z) => world.surface(x, z, 0, 0, groundAt.o).y; groundAt.o = {};
  const sky = createSky({ THREE, scene, camera, renderer, quality, starsUrl: new URL('stars.bin', base).href }), city = createCity({ THREE, scene, world, quality, base }), roads = createRoads({ THREE, scene, graph: data.graph, world, quality }), ents = createEntities({ THREE, scene, groundAt }), carsView = createTrafficView({ THREE, scene, traffic, entities: ents, quality }), cam = createChaseCamera({ THREE, camera, groundAt, roofAt: (x, z) => world.roofAt(x, z) * VIEW_EX });
  await Promise.all([sky, city, roads, ents].map((p) => p.ready));
  const ids = [], v = {}, cars = { n: 0, id: [], x: [], z: [], h: [], speed: [], halfL: [], halfW: [] }, none = []; let n = 0, fresh = true;
  return {
    routes, world, course: () => createStreet(world),
    place(rider, run, v0 = 0) { const a = routes[run].at(4, {}); rider.place(a.x, a.z, Math.atan2(a.tz, a.tx), v0); fresh = true; },
    /** The cars near him this tick, in the shape the physics reads. */
    cars(s) {
      if (n % SLOW_EVERY === 0) traffic.step(none); cars.n = 0; traffic.near(s.x, s.z, 40, ids); for (const id of ids) { traffic.view(id, (n % SLOW_EVERY) / SLOW_EVERY, v); const k = cars.n++; cars.id[k] = id; cars.x[k] = v.x; cars.z[k] = v.z; cars.h[k] = v.h; cars.speed[k] = v.speed; cars.halfL[k] = HALF_L[v.kind]; cars.halfW[k] = HALF_W[v.kind]; }
      n++; return cars;
    },
    /** P: what rider.show filled in, in true metres. orbit: rad round him the camera looks from. */
    draw(P, s, dt, orbit = 0) {
      P.air = (P.air * SKATER_SCALE) / ENTITY_SCALE; ents.begin(); ents.skater(P); carsView.update(P, (n % SLOW_EVERY) / SLOW_EVERY, dt); ents.end(dt); if (fresh) cam.reset(P); fresh = false; cam.update({ ...P, kind: 'skater' }, dt);
      if (orbit) { const y = P.y * VIEW_EX, a = s.h + orbit; camera.position.set(P.x - Math.cos(a) * 5, Math.max(y + 1.4, groundAt(P.x - Math.cos(a) * 5, P.z - Math.sin(a) * 5) * VIEW_EX + 0.6), P.z - Math.sin(a) * 5); camera.lookAt(P.x, y + 0.8 + P.air, P.z); }
      sky.setTime(NOON); roads.update(P); city.update(P); sky.update(); renderer.render(scene, camera);
    },
    size(w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); },
  };
}
