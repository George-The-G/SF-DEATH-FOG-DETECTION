/* The playgrounds over a level (game.html?track=<id>&beta=1&play=clouds, or play=world for its road, road.js): the panel of play.js and the techniques of clouds.js on the level's own scene, clouds and weather.
   The ride stands still; the camera is free. Besides the real forecast there are days made up to try the sky with. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { start } from './play.js';
import { buildPlayUrl } from '../game/tracks/registry.js';
import { placeSky } from '../clouds/anywhere.js';

const HOUR = 3600000, M_S = 1000 / 60000; // M_S: a minute in milliseconds, as milliseconds of the page
/* cover in % : low over the five columns of the grid from west to east, mid, high, and by pressure level, which sets the base and top; rh: humidity */
const HEIGHT = { 1000: 120, 975: 340, 950: 560, 925: 790, 900: 1020, 850: 1500, 800: 2000, 700: 3050 };
const DAYS = {
  sea: { name: 'Sea of fog below the summit', low: [100, 100, 95, 80, 40], mid: 0, high: 25, at: { 1000: 60, 975: 100, 950: 95, 925: 20 }, rh: 45 },
  fair: { name: 'Fair, small clouds', low: [30, 22, 28, 20, 35], mid: 5, high: 45, at: { 800: 45, 850: 10 }, rh: 40 },
  broken: { name: 'Broken clouds', low: [65, 65, 65, 65, 65], mid: 20, high: 20, at: { 800: 70, 850: 5 }, rh: 60 },
  clear: { name: 'Clear', low: [0, 0, 0, 0, 0], mid: 0, high: 8, at: {}, rh: 30 },
};

/// A made-up day as a source of clouds: the same way from the forecast to the picture, with other numbers in the forecast.
export function madeUp(day, place) {
  const D = DAYS[day], from = Math.floor(Date.now() / HOUR) * 3600 - 86400, time = Array.from({ length: 50 }, (_, i) => from + i * 3600), all = (v) => time.map(() => v);
  const column = { time, wind_speed_900hPa: all(6), wind_direction_900hPa: all(300), wind_speed_300hPa: all(30), wind_direction_300hPa: all(260) };
  for (const [p, h] of Object.entries(HEIGHT)) { column[`geopotential_height_${p}hPa`] = all(h); column[`cloud_cover_${p}hPa`] = all(D.at[p] || 0); }
  const point = (_, k) => ({ elevation: 100, hourly: { time, cloud_cover_low: all(D.low[k % 5]), cloud_cover_mid: all(D.mid), cloud_cover_high: all(D.high), relative_humidity_2m: all(D.rh), precipitation: all(0) } });
  const get = async (u) => ({ ok: true, json: async () => (new URL(u).searchParams.get('latitude').includes(',') ? Array.from({ length: 25 }, point) : { hourly: column }) });
  return placeSky({ ...place, get });
}

/// app: the running game page with a level in it.
export async function levelGround(app, q, isTouch, name = 'clouds') {
  const { clouds, camera, renderer, world } = app; if (!clouds) throw new Error('this level has no clouds');
  const eye = new THREE.PerspectiveCamera(60, 1, 1, 200000), controls = new OrbitControls(eye, renderer.domElement); controls.enableDamping = false; controls.zoomToCursor = true;
  const { px, pz } = app.routes[0], up = (x, z) => world.surface(x, z, 0, 0, {}).y, at = (f) => { const i = Math.round(f * (px.length - 1)); return [px[i], up(px[i], pz[i]), pz[i]]; }, mid = at(.5), top = at(0);
  const see = (name, id, f, g, lift, look) => { const a = at(f), b = at(g); return { id, name, p: [a[0], a[1] + lift, a[2]], t: [b[0], b[1] + look, b[2]] }; };
  const out = [mid[0] - top[0], mid[2] - top[2]], far = Math.hypot(...out) || 1, away = (d) => [top[0] + out[0] / far * d, top[2] + out[1] / far * d];
  const views = [
    see('On the road, looking down it', 'road', 0, .012, 6, 5), see('On the road, looking up', 'street', .3, .32, 4, 160), see('Halfway down', 'half', .5, .515, 4, 2), see('Three quarters down', 'low', .75, .765, 12, 0),
    { id: 'over', name: 'Above the summit', p: [top[0] - out[0] / far * 900, top[1] + 500, top[2] - out[1] / far * 900], t: [away(4000)[0], top[1] - 500, away(4000)[1]] },
    { id: 'high', name: 'High up', p: [mid[0], mid[1] + 6000, mid[2] + 3000], t: [mid[0], mid[1], mid[2]] },
    { id: 'wide', name: 'Everything around', p: [mid[0] + 9000, 6500, mid[2] + 9000], t: [mid[0], 600, mid[2]] },
  ];
  const day0 = new Date(); day0.setHours(0, 0, 0, 0); let ms = Date.now(), playing = false, speed = 0, last = performance.now(), day = DAYS[q.get('day')] ? q.get('day') : 'now';
  const real = clouds.source, choose = (d) => { day = d; clouds.swap(d === 'now' ? real : madeUp(d, clouds.place)); };
  const host = {
    THREE, scene: app.scene, camera: eye, controls, renderer, EX: 1, isTouch, q, fog: clouds.fog, fogCtx: clouds.ctx, cloud: clouds.id, heightAt: up, views, level: name === 'world' ? q.get('track') : null, start: { A: clouds.id, B: 'column-even' },
    invalidate() {}, setPlaying: (v) => { playing = v; }, setSpeed: (i) => { speed = i; }, get hour() { return (ms - day0) / HOUR; }, set hour(h) { ms = +day0 + h * HOUR; },
    fly(p, t) { eye.position.set(...p); controls.target.set(...t); controls.update(); },
    ride(id) { const to = buildPlayUrl({ id }, { routeId: app.routes[0].id, beta: true, from: '' }); if (window.__playq) { try { sessionStorage.setItem('deathfog.play', to.split('?')[1]); } catch (e) { /* storage blocked: it stays here */ } window.__ready = false; /* or play.js keeps the playground for the next start */ location.reload(); } else location.href = to; },
    extra(box) {
      const sheet = app.scene.getObjectByName('haze-band')?.userData.setFlat, lap = app.scene.getObjectByName('terrain-far')?.material.uniforms.uLap, on = lap?.value; // game/render/sky.js, game/render/city.js LAP
      const tick = (text, set) => { const box1 = document.createElement('input'), label = document.createElement('label'); box1.type = 'checkbox'; box1.checked = true; label.style.display = 'block'; box1.onchange = () => { set(box1.checked); host.invalidate(); }; label.append(box1, ` ${text}`); box.append(label); };
      const h2 = document.createElement('h3'); h2.textContent = 'White line'; box.append(h2); if (sheet) tick('Haze grows with distance (off: the flat sheet)', (v) => sheet(!v)); if (lap) tick('Close the cracks at the edge of the fine ground', (v) => { lap.value = v ? on : 0; });
      const day1 = document.createElement('select'), hour = document.createElement('input'), said = document.createElement('p'), h = document.createElement('h3'); h.textContent = 'Weather and hour';
      for (const [id, name] of [['now', 'The real forecast'], ...Object.entries(DAYS).map(([k, d]) => [k, `Made up: ${d.name.toLowerCase()}`])]) day1.append(new Option(name, id, false, id === day));
      day1.setAttribute('aria-label', 'Weather'); day1.onchange = () => choose(day1.value);
      hour.type = 'range'; hour.min = 0; hour.max = 24; hour.step = .25; hour.value = host.hour; hour.style.width = '100%'; hour.setAttribute('aria-label', 'Hour of the day');
      const say = () => { said.textContent = `${new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}, your clock`; }; hour.oninput = () => { host.hour = +hour.value; say(); }; say(); box.append(h, day1, hour, said);
    },
  };
  app.fly((cam) => { // each frame, once the game has placed its own camera
    const now = performance.now(); if (playing) ms += (now - last) * (speed === 0 ? 1 : (speed === 1 ? 1 : 10) / M_S); last = now; clouds.at = ms;
    controls.update(); eye.position.y = Math.max(eye.position.y, up(eye.position.x, eye.position.z) + 1.5); cam.position.copy(eye.position); cam.quaternion.copy(eye.quaternion); if (cam.fov !== 60) { cam.fov = 60; cam.updateProjectionMatrix(); }
  });
  app.hold(); document.getElementById('ui').style.visibility = 'hidden'; window.__liveFull = true;
  await start(name, host); await real.index().catch(() => {}); choose(day); // told again, so that both sides know the place, and after the forecast, which would otherwise arrive on top of a made-up day
}
