/* Street life: turns the weather app's city into one you can join. Loaded only when somebody asks for it (see "street life" in app.js).
   From above it runs and draws the city's traffic, buses and skaters. Tap one, pick a run, or zoom all the way in, and the camera goes
   down to the street, where the game takes over the same renderer and the same running city. Only one of the two scenes is drawn at a time. */
import { loadParts } from '../game/wire.js';
import { createCitySession, WARM_TICKS } from '../game/net/city.js';
import { createActivities } from '../game/world/activities.js';
import { createAbove } from './above.js';
import { createFogReader, wetWindow, localMinute, CLEAR } from './weather.js';
import { createArrival } from './arrive.js';
import { createGuide } from './guide.js';
import { makeLevels, spotRoute, runWet, wetWord, fogWord } from './levels.js';

const DROP = 72, REARM = 260;      // zoomed in closer than DROP metres you land; after coming back up you must first be REARM away
const BASE = new URL('../', import.meta.url).href;
const css = (href) => new Promise((ok) => { const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href, onload: ok, onerror: ok }); document.head.append(l); });
const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
const pause = () => new Promise((ok) => setTimeout(ok, 0)); // let the page draw between heavy steps

/** host = cityHost() in app.js. Resolves once the city is running. */
export async function createStreetLife(host, onStep = () => {}) {
  const { THREE, scene, camera, controls, canvas, renderer } = host;
  onStep('Loading the streets');
  const [F, , , data] = await Promise.all([loadParts(), css(BASE + 'city/city.css'), css(BASE + 'game/ui/game.css'), import('../game/world/index.js').then((m) => m.loadWorld({ base: BASE }))]);
  onStep('Waking up the city'); await pause();
  const world = F.createWorld(data); await pause();
  const city = createCitySession({ F, data, world, minute: localMinute(host.startIso(), host.minutes()), density: 1, seed: (Math.random() * 4294967296) >>> 0 });
  const buses = await host.getJSON('data/bus_config.json').then((c) => c.districts || [], () => []);
  const levels = makeLevels(host.runs(), data.routes, buses), all = createActivities({ world, routes: levels.map((L) => L.route), traffic: city.parts.traffic });
  const places = [...new Set(all.map((a) => a.place))].map((id) => all.filter((a) => a.place === id));

  // @sec: weather from the app
  const readFog = createFogReader({ sheetFor: host.fogSheet, meta: host.meta() }), fogAt = (x, z) => (host.fogOn() ? readFog(x, z, host.frame()) : CLEAR);
  function feedWeather() { const w = wetWindow(host.wet(), host.frame(), city.session, city.tick); if (w) world.setWet(w); }
  feedWeather(); if (levels[0]) fogAt(levels[0].route.start.x, levels[0].route.start.z); // fetch the fog sheet now, so the guide can tell
  for (let t = 0; t < WARM_TICKS; t += 600) { city.clock.run(Math.min(WARM_TICKS, t + 600)); if (t % 1800 === 0) await pause(); }
  feedWeather();

  const above = createAbove({ THREE, scene, createEntities: F.createEntities, city, heightAt: host.heightAt, pixelRatio: () => renderer.getPixelRatio() });
  const arrival = createArrival({ THREE });

  // @sec: panel
  const conditions = (route) => [wetWord(runWet(world, route)), fogWord(fogAt(route.start.x, route.start.z))].filter(Boolean).join(', ');
  const root = el('div', 'cl-street'), fade = el('canvas', 'cl-fade'), backBtn = el('button', 'cl-back', 'Map');
  root.hidden = true; fade.hidden = true; backBtn.type = 'button';
  document.body.append(root, fade);
  let on = true, lift = null, streetT = 0, audio = null, state = 'above', app = null, making = null, home = null, armed = true, last = 0, tidy = 0, wantGrab = null;

  /* you always land as your own skater in the open world. goal: a place to be guided to from there */
  const land = (route, goal) => join({ modeId: 'roam', route, goal, at: route.start });
  const guide = createGuide({ host, world, levels, places, above, conditions, land, dropIn: () => dropIn(), play: (modeId, route) => join({ modeId, route, street: true, at: route.start }), modes: F.modes.map((m) => m.meta), goal: () => (app ? app.goal : '') });

  // @sec: taps on the map
  let down = null;
  const onDown = (e) => { down = state === 'above' && on && e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; };
  const onUp = (e) => {
    if (!down || state !== 'above') return; const d = down; down = null;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || e.timeStamp - d.t > 440) return;
    const o = above.pick(e.clientX, e.clientY, innerWidth, innerHeight, camera); if (o) guide.thing({ ...o }); else guide.close();
  };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointerup', onUp);

  /* phones start sound only inside a touch, and the tap that led here was over before the game had loaded */
  const sound = () => { if (audio && app && app.phase === 'play') audio.unlock(); };
  for (const t of ['pointerup', 'keydown']) window.addEventListener(t, sound);

  // @sec: going down and coming back
  const grab = () => { const s = Math.min(1, 900 / Math.max(canvas.width, canvas.height)); fade.width = Math.max(1, Math.round(canvas.width * s)); fade.height = Math.max(1, Math.round(canvas.height * s)); fade.getContext('2d').drawImage(canvas, 0, 0, fade.width, fade.height); fade.hidden = false; fade.style.transition = 'none'; fade.style.opacity = 1; };
  const reveal = () => { fade.getBoundingClientRect(); fade.style.transition = 'opacity .45s'; fade.style.opacity = 0; setTimeout(() => { if (fade.style.opacity === '0') { fade.hidden = true; fade.width = fade.height = 1; } }, 600); };
  function ensureApp() {
    return making || (making = import('../game/app.js').then((m) => m.createGameApp({
      renderer, canvas, root, base: BASE, quality: host.quality(), F: { ...F, createChaseCamera: arrival.wrap(F.createChaseCamera), createAudio: (o) => (audio = F.createAudio(o)) }, data, world, meta: host.meta(), session: city,
      sky: { epochMs: host.epochMs, fogAt: (x, z) => fogAt(x, z) ?? 0.3 }, onExit: () => leave(),
    })).then((a) => (app = a)).catch((e) => { making = null; throw e; }));
  }
  const fit = () => { renderer.setPixelRatio(host.streetRatio()); renderer.setSize(innerWidth, innerHeight, false); app.resize(); };
  function dropIn() { const t = controls.target, route = spotRoute(world, t.x, t.z); if (route) land(route); else guide.message('No street here. Move the map over a street and try again.'); }

  async function join({ modeId, route, at, activity, goal, street }) {
    if (state !== 'above') return; state = 'going'; armed = false; const c = Math.cos(at.h), s = Math.sin(at.h), y = host.heightAt(at.x, at.z);
    home = { pos: camera.position.clone(), target: controls.target.clone() }; if (home.pos.distanceTo(home.target) < REARM) home.pos.sub(home.target).setLength(700).add(home.target);
    host.calm(); guide.message('Going down to the street', true); document.body.classList.add('cl-going');
    host.flyTo(new THREE.Vector3(at.x - c * 75, y + 62, at.z - s * 75), new THREE.Vector3(at.x + c * 10, y + 2, at.z + s * 10), 1900);
    try {
      await Promise.all([ensureApp(), new Promise((ok) => setTimeout(ok, 1950))]);
      feedWeather(); await new Promise((ok) => { wantGrab = ok; host.invalidate(); });
      host.keep(); above.setVisible(false); guide.show(false); root.hidden = false; root.append(backBtn); document.body.classList.remove('cl-going'); document.body.classList.add('cl-on-street');
      arrival.down(camera); fit(); app.start({ modeId, route, activity, goal, street }); state = 'street'; app.frame(performance.now()); reveal();
    } catch (e) {
      console.error(e); if (app) app.stop(); city.leave(); back(); guide.message('The street did not open. Something went wrong while loading, so try again.');
    }
  }
  /// Put the weather app back as it was.
  function back() {
    document.body.classList.remove('cl-on-street', 'cl-going'); root.hidden = true; guide.show(on); above.setVisible(on); state = 'above'; host.restore(); last = 0; host.flyTo(home.pos, home.target, 1600);
  }
  function leave() {
    if (state !== 'street') return; state = 'leaving'; backBtn.remove(); app.stop(); city.leave(); lift = arrival.up(app.camera);
    /* the map comes back over the place you skated to, from as high as you left it: 'Drop in here' then takes you back to that street */
    home.pos.sub(home.target); home.target.set(lift.look.x, host.heightAt(lift.look.x, lift.look.z), lift.look.z); home.pos.add(home.target);
  }
  backBtn.onclick = leave;

  guide.show(true); host.invalidate();
  const api = {
    city, above, levels, world, guide, join, leave, dropIn, get app() { return app; }, get state() { return state; }, fogAt,
    /// The street is on screen: app.js hands its frames over.
    get street() { return state === 'street' || state === 'leaving'; },
    get on() { return on; },
    setOn(v) { if (state !== 'above') return; on = v; above.setVisible(v); guide.show(v); host.invalidate(); },
    streetFrame(ts) {
      const dt = streetT ? Math.min(0.1, (ts - streetT) / 1000) : 0; streetT = ts;
      if (state === 'street') { app.frame(ts); return; }
      const up = lift.step(dt); renderer.render(app.scene, app.camera); if (!up) return;
      grab(); camera.position.copy(app.camera.position); controls.target.copy(lift.look); lift = null; streetT = 0; back(); reveal();
    },
    /// Once a frame from above, before the app draws.
    update(ts) {
      if (!on) return; const dt = last ? Math.min(0.25, (ts - last) / 1000) : 0; last = ts; city.advance(dt);
      const dist = camera.position.distanceTo(controls.target); above.update(controls.target, dist, dt); guide.update(dist);
      if (ts - tidy > 1500) { tidy = ts; feedWeather(); guide.refresh(); }
      if (!controls.enabled) armed = false; // something else has the camera (a followed bus, the fly-along): being near the street is not zooming in
      if (state === 'above' && !host.flying()) { if (dist > REARM && controls.enabled) armed = true; else if (armed && dist < DROP) dropIn(); }
    },
    /// Right after the app has drawn a frame: the only moment its picture can be copied.
    drawn() { if (wantGrab) { const f = wantGrab; wantGrab = null; grab(); f(); } },
    resize() { if (app && api.street) fit(); },
  };
  return api;
}
