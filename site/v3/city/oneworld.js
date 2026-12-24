/* One world: the weather app's own map, brought up to street detail around the point you look at. Same scene, same camera, same buildings and
   hills at every height. The app's meshes stay (they stand on city/ground.js from the start) and get the game's shaders; streets, kerbs, lamps, trees and parked cars are laid over the map near
   the focus. Everything has two looks, the map's and the street's, and the height of the camera mixes them, so nothing is ever swapped in view.
     const one = createOneWorld({ host, F, data, world, quality }); await one.ready;
     every frame, before the app draws: one.update({ x, z }, minute, dt)
   Made on every visit, right after the first picture. Render only. */
import { VIEW_EX } from '../game/render/scale.js';
import { create as createLights } from './lights.js';
import { WATER_GLSL } from './water.js';
import { ROOF_GLSL } from './roof.js';

const REACH = 1500;                // camera lower than this over the ground: the detail near the focus is built and shown (m)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/// How much of the map's look is left at a camera height over the ground: streets keep their wetness colours longest.
export const mapLook = (h) => ({ streets: smooth(35, 330, h), ground: smooth(35, 420, h), walls: smooth(120, 1100, h) });
/// How much of the street's air (haze, fog, near lights) is on.
export const streetAir = (h) => 1 - smooth(18, 260, h);

export function createOneWorld({ host, F, data, world, quality = 'med', base, measured = false }) {
  const { THREE, scene, camera } = host, lights = host.lights, ground = host.ground().at;
  const appLight = { sky: lights.hemi.color.clone(), gnd: lights.hemi.groundColor.clone(), hemi: lights.hemi.intensity, key: lights.moon.color.clone(), keyI: lights.moon.intensity, dir: lights.moon.position.clone().normalize(), amb: lights.amb.intensity };
  const sky = F.createSky({ THREE, scene, camera, renderer: host.renderer, starsUrl: new URL('stars.bin', base).href, quality, shared: host.sky() }); sky.setMix(0);
  const city = F.createCity({ THREE, scene, world, quality, base, hosted: true, far: host.terrain, glsl: { water: WATER_GLSL, roof: ROOF_GLSL } }), lamps = createLights({ THREE, scene, graph: data.graph, measured });
  const uMap = { value: 1 };
  let roads = null, P = null, gone = false, h = 1e4, air = 0, look = mapLook(1e4), chunkOn = false;

  const pause = () => new Promise((ok) => setTimeout(ok, 0));
  const ready = (async () => {
    await Promise.all([sky.ready, city.ready]); P = city.parts; const c = new THREE.Color();
    P.look.uMapSky.value.copy(appLight.sky).multiplyScalar(appLight.hemi).add(c.copy(lights.amb.color).multiplyScalar(appLight.amb));
    P.look.uMapGnd.value.copy(appLight.gnd).multiplyScalar(appLight.hemi).add(c);
    P.look.uMapKey.value.copy(appLight.key).multiplyScalar(appLight.keyI); P.look.uMapKeyDir.value.copy(appLight.dir);
    P.uMap.value = P.uMapGround.value = 1;
    roads = F.createRoads({ THREE, scene, graph: data.graph, world, quality, base, far: host.streets, map: {
      uniforms: { uMap, uPlain: host.streets ? host.streets.uniforms.uPlain : { value: 0 }, uMapSky: P.look.uMapSky, uMapGnd: P.look.uMapGnd, uMapKey: P.look.uMapKey, uMapKeyDir: P.look.uMapKeyDir },
      glsl: { head: `${P.glsl}\nuniform float uPlain;\n${host.ramp}`, mix: `
  vec3 mapped = vA.z < 0. ? mapGround(vW.y / ${VIEW_EX.toFixed(1)}) * mapLit(vec3(0., 1., 0.)) : (vWet > .998 || uPlain > .5 ? vec3(.25, .28, .34) : ramp(vWet * 100.4)) * .93;\n` },
    } });
    await pause(); if (gone) return;
    const map = host.terrain(); if (map) { map.material.dispose(); map.geometry.deleteAttribute('color'); map.material = P.ground; }
    host.dress(P.boxes, P.polys);
    P.group.visible = false; roads.setVisible(false);
  })();

  const mix = (a, b, k) => a + (b - a) * k, tmp = new THREE.Color();
  function setLights(k) { // the lights of the map turn into the lights of the street
    const L = sky.light, { hemi, moon, amb } = lights;
    hemi.color.copy(appLight.sky).lerp(L.sky, k); hemi.groundColor.copy(appLight.gnd).lerp(L.ground, k); hemi.intensity = mix(appLight.hemi, 2.2, k);
    moon.color.copy(appLight.key).lerp(tmp.copy(L.key), k); moon.intensity = mix(appLight.keyI, 1.6, k); moon.position.copy(appLight.dir).lerp(L.keyDir, k).multiplyScalar(9000);
    amb.intensity = mix(appLight.amb, 0, k);
  }
  let clear = !!host.clearAir, far = clear, two = false; sky.setClear(clear);
  return {
    ready,
    /// Near the street: false = haze that ends the view and stands in for the clouds, true = clear air with the clouds overhead.
    /// any: for a picture with two sides, set before each one is drawn: does one of them have clear air? Then the whole city is drawn, and each side decides about its clouds itself (clouds/switch.js).
    setClear(v, any) { clear = v; two = any !== undefined; far = two ? any : v; sky.setClear(v); },
    get air() { return air; }, get height() { return h; }, covered: true, look: () => look,
    /// focus = the spot looked at, or the player. weather = the weather there (createStreetAir). onStreet: the player is there, so build at once what is missing.
    update(focus, minute, weather, onStreet = false) {
      if (!P || !roads) return;
      const c = camera.position; h = Math.max(0, c.y - ground(c.x, c.z) * VIEW_EX); look = mapLook(h); air = streetAir(h);
      P.uMap.value = look.walls; P.uMapGround.value = look.ground; uMap.value = look.streets;
      P.uTime.value = scene.userData.waterTime = performance.now() / 1000 % 10000; lamps.update(h, sky.light.night); scene.userData.fogAmount = weather.fog; sky.setCloud(weather.cloud); sky.setTime(host.epochMs()); sky.setMix(air); sky.update(); setLights(air); host.fogMix(clear && !two ? 1 : Math.max(1 - smooth(0.05, 0.75, air), weather.bank)); host.fogStreet(air); host.setCut(air > 0.98 && !far ? 2600 : Infinity);
      const near = Math.min(8, Math.max(0.3, h * 0.03)); if (Math.abs(near - camera.near) > 0.02 * near) { camera.near = near; camera.updateProjectionMatrix(); }
      if (host.streets) host.streets.setLook(h < REACH ? look.streets : 1, h < REACH ? smooth(80, 350, h) : 1); host.showMarks(h > 60);
      chunkOn = onStreet || h < REACH; P.group.visible = chunkOn; roads.setVisible(chunkOn);
      if (!chunkOn) { P.hole.value.set(1, 1, 0, 0); city.light(); return; } // from high up the map's water still knows the time of day
      city.update({ x: focus.x, y: 0, z: focus.z }); city.wires(1 - smooth(50, 200, h), weather); roads.update(focus, minute, !onStreet);
    },
    dispose() { gone = true; lamps.dispose(); sky.dispose(); city.dispose(); if (roads) roads.dispose(); },
  };
}
