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
const COVER = [650, 450, 250, 0];  // the map's flat streets make way for real ones within this radius, as far as those are built (m)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/// How much of the map's look is left at a camera height over the ground: streets keep their wetness colours longest.
export const mapLook = (h) => ({ streets: smooth(35, 330, h), ground: smooth(35, 420, h), walls: smooth(120, 1100, h) });
/// How much of the street's air (haze, fog, near lights) is on.
export const streetAir = (h) => 1 - smooth(18, 260, h);

/// The app's ribbon shaders, with a hole for the streets of the game and a fade for the lines of the runs.
const HOLED = '/*holed*/';
function holed(mat, hole) {
  if (mat.vertexShader.startsWith(HOLED)) return;
  const fade = mat.fragmentShader.includes('vCls');
  mat.uniforms.uHoleAt = hole.at; mat.uniforms.uLines = hole.lines;
  mat.vertexShader = `${HOLED} varying vec2 vXZ;\n` + mat.vertexShader.replace('gl_Position = projectionMatrix', 'vXZ = p.xz; gl_Position = projectionMatrix');
  mat.fragmentShader = mat.fragmentShader.replace('void main(){', 'uniform vec3 uHoleAt; uniform float uLines; varying vec2 vXZ;\n  void main(){\n    bool inHole = distance(vXZ, uHoleAt.xy) < uHoleAt.z;\n    '
    + (fade ? 'if (vCls > .5 && inHole) discard; if (vCls < .5 && uLines < .01) discard;' : 'if (inHole) discard;'));
  if (fade) mat.fragmentShader = mat.fragmentShader.replace('gl_FragColor = vec4(d, on);', 'gl_FragColor = vec4(d, on * uLines);').replace('gl_FragColor = vec4(c, a);', 'gl_FragColor = vec4(c, vCls < .5 ? a * uLines : a);');
  mat.needsUpdate = true;
}

export function createOneWorld({ host, F, data, world, quality = 'med', base }) {
  const { THREE, scene, camera } = host, lights = host.lights, ground = host.ground().at;
  const appLight = { sky: lights.hemi.color.clone(), gnd: lights.hemi.groundColor.clone(), hemi: lights.hemi.intensity, key: lights.moon.color.clone(), keyI: lights.moon.intensity, dir: lights.moon.position.clone().normalize(), amb: lights.amb.intensity };
  const sky = F.createSky({ THREE, scene, camera, renderer: host.renderer, starsUrl: new URL('stars.bin', base).href, quality, shared: host.sky() }); sky.setMix(0);
  const city = F.createCity({ THREE, scene, world, quality, base, hosted: true, glsl: { water: WATER_GLSL, roof: ROOF_GLSL } }), lamps = createLights({ THREE, scene, graph: data.graph });
  const hole = { at: { value: new THREE.Vector3(0, 0, 0) }, lines: { value: 1 } }, uMap = { value: 1 };
  let roads = null, P = null, gone = false, h = 1e4, air = 0, look = mapLook(1e4), chunkOn = false;

  const pause = () => new Promise((ok) => setTimeout(ok, 0));
  const ready = (async () => {
    await Promise.all([sky.ready, city.ready]); P = city.parts; const c = new THREE.Color();
    P.look.uMapSky.value.copy(appLight.sky).multiplyScalar(appLight.hemi).add(c.copy(lights.amb.color).multiplyScalar(appLight.amb));
    P.look.uMapGnd.value.copy(appLight.gnd).multiplyScalar(appLight.hemi).add(c);
    P.look.uMapKey.value.copy(appLight.key).multiplyScalar(appLight.keyI); P.look.uMapKeyDir.value.copy(appLight.dir);
    P.uMap.value = P.uMapGround.value = 1;
    roads = F.createRoads({ THREE, scene, graph: data.graph, world, quality, base, map: {
      uniforms: { uMap, uMapSky: P.look.uMapSky, uMapGnd: P.look.uMapGnd, uMapKey: P.look.uMapKey, uMapKeyDir: P.look.uMapKeyDir },
      glsl: { head: `${P.glsl}\n${host.ramp}`, mix: `
  vec3 mapped = vA.z < 0. ? mapGround(vW.y / ${VIEW_EX.toFixed(1)}) * mapLit(vec3(0., 1., 0.)) : ramp(vWet * 100.) * .93;\n` },
    } });
    await pause(); if (gone) return;
    const map = host.terrain(); if (map) { map.material.dispose(); map.geometry.deleteAttribute('color'); map.material = P.ground; }
    host.dress(P.boxes, P.polys);
    P.group.visible = roads.group.visible = false;
  })();

  const mix = (a, b, k) => a + (b - a) * k, tmp = new THREE.Color();
  function setLights(k) { // the lights of the map turn into the lights of the street
    const L = sky.light, { hemi, moon, amb } = lights;
    hemi.color.copy(appLight.sky).lerp(L.sky, k); hemi.groundColor.copy(appLight.gnd).lerp(L.ground, k); hemi.intensity = mix(appLight.hemi, 2.2, k);
    moon.color.copy(appLight.key).lerp(tmp.copy(L.key), k); moon.intensity = mix(appLight.keyI, 1.6, k); moon.position.copy(appLight.dir).lerp(L.keyDir, k).multiplyScalar(9000);
    amb.intensity = mix(appLight.amb, 0, k);
  }
  return {
    ready,
    get air() { return air; }, get height() { return h; }, get covered() { return hole.at.value.z; }, look: () => look,
    /// focus = the spot looked at, or the player. weather = the weather there (createStreetAir). onStreet: the player is there, so build at once what is missing.
    update(focus, minute, weather, onStreet = false) {
      if (!P || !roads) return;
      const c = camera.position; h = Math.max(0, c.y - ground(c.x, c.z) * VIEW_EX); look = mapLook(h); air = streetAir(h);
      P.uMap.value = look.walls; P.uMapGround.value = look.ground; uMap.value = look.streets;
      P.uTime.value = performance.now() / 1000 % 10000; lamps.update(h, sky.light.night); scene.userData.fogAmount = weather.fog; sky.setCloud(weather.cloud); sky.setTime(host.epochMs()); sky.setMix(air); sky.update(); setLights(air); host.fogMix(Math.max(1 - smooth(0.05, 0.75, air), weather.bank)); host.fogStreet(air); host.setCut(air > 0.98 ? 2600 : Infinity);
      const near = Math.min(8, Math.max(0.3, h * 0.03)); if (Math.abs(near - camera.near) > 0.02 * near) { camera.near = near; camera.updateProjectionMatrix(); }
      hole.lines.value = smooth(80, 350, h); host.showMarks(h > 60);
      for (const m of host.streetLayers()) holed(m, hole);
      chunkOn = onStreet || h < REACH; P.group.visible = roads.group.visible = chunkOn;
      if (!chunkOn) { hole.at.value.z = 0; P.hole.value.set(1, 1, 0, 0); return; }
      city.update({ x: focus.x, y: 0, z: focus.z }); city.wires(1 - smooth(50, 200, h), weather); roads.update(focus, minute, !onStreet);
      hole.at.value.set(focus.x, focus.z, air > 0.9 ? 1e6 : COVER.find((r) => r === 0 || roads.covers(focus.x, focus.z, r))); // down here no wetness colours at all, not even far off
    },
    dispose() { gone = true; lamps.dispose(); sky.dispose(); city.dispose(); if (roads) roads.dispose(); },
  };
}
