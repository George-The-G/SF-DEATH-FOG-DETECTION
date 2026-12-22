/* Street life: turns the weather app's city into one you can join. Loaded only when somebody asks for it (see "street life" in app.js).
   From above it runs and draws the city's traffic, buses and skaters. Tap one, pick a run, or zoom all the way in, and the camera goes
   down to the street, where the game takes over the camera. It is one scene all the way (oneworld.js): the app's own map gains detail near you. */
import { loadParts } from '../game/wire.js';
import { createCitySession, WARM_TICKS } from '../game/net/city.js';
import { wetMinute } from '../game/core/clock.js';
import { createActivities } from '../game/world/activities.js';
import { createAbove } from './above.js';
import { createFogReader, createStreetAir, wetWindow, localMinute, CLEAR } from './weather.js';
import { createTrips, poseOf } from './arrive.js';
import { createOneWorld } from './oneworld.js';
import { createGuide } from './guide.js';
import { makeLevels, spotRoute, runWet, wetWord, fogWord } from './levels.js';

const DROP = 72, REARM = 260;      // zoomed in closer than DROP metres you land; after coming back up you must first be REARM away
const BASE = new URL('../', import.meta.url).href;
const css = (href) => new Promise((ok) => { const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href, onload: ok, onerror: ok }); document.head.append(l); });
const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
const pause = () => new Promise((ok) => setTimeout(ok, 0)); // let the page draw between heavy steps

/** host = cityHost() in app.js. Resolves once the city is running. */
export async function createStreetLife(host, onStep = () => {}) {
  const { THREE, scene, camera, controls, canvas, renderer } = host, quality = host.quality();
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
  const weather = createStreetAir({ host, fogAt });
  function feedWeather() { const w = wetWindow(host.wet(), host.frame(), city.session, city.tick); if (w) world.setWet(w); }
  feedWeather(); if (levels[0]) fogAt(levels[0].route.start.x, levels[0].route.start.z); // fetch the fog sheet now, so the guide can tell
  for (let t = 0; t < WARM_TICKS; t += 600) { city.clock.run(Math.min(WARM_TICKS, t + 600)); if (t % 1800 === 0) await pause(); }
  feedWeather();

  onStep('Building the streets'); await pause();
  const one = createOneWorld({ host, F, data, world, quality, base: BASE }); await one.ready;
  /* people and vehicles are drawn by one set of models, from above and on the street */
  const groundAt = (x, z) => world.surface(x, z, 0, 0, groundAt.o).y; groundAt.o = {};
  const models = F.createEntities({ THREE, scene, groundAt }), entities = Object.assign(Object.create(models), { dispose() {} });
  const above = createAbove({ THREE, scene, entities, city, heightAt: host.heightAt, covered: one, pixelRatio: () => renderer.getPixelRatio() });
  const trips = createTrips({ THREE, camera, heightAt: host.heightAt });

  // @sec: panel
  const conditions = (route) => [wetWord(runWet(world, route)), fogWord(fogAt(route.start.x, route.start.z))].filter(Boolean).join(', ');
  const root = el('div', 'cl-street'), backBtn = el('button', 'cl-back', 'Map');
  root.hidden = true; backBtn.type = 'button';
  document.body.append(root);
  let on = true, trip = null, landing = null, audio = null, state = 'above', app = null, making = null, home = null, armed = true, last = 0, tidy = 0;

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
  const still = { ready: Promise.resolve(), setTime() {}, update() {}, dispose() {} }; // the app's map stands in for the game's own sky, city and streets
  function ensureApp() {
    return making || (making = import('../game/app.js').then((m) => m.createGameApp({
      renderer, canvas, scene, camera, render() {}, root, base: BASE, quality,
      F: { ...F, createSky: () => still, createCity: () => still, createRoads: () => still, createEntities: () => entities, createFx: (o) => { const fx = F.createFx(o); fx.setWeather(weather.state); return fx; }, createChaseCamera: trips.wrap(F.createChaseCamera), createAudio: (o) => (audio = F.createAudio(o)) }, data, world, meta: host.meta(), session: city,
      sky: { epochMs: host.epochMs, fogAt: () => weather.state.fog }, onExit: () => leave(),
    })).then((a) => (app = a)).catch((e) => { making = null; throw e; }));
  }
  function dropIn() { const t = controls.target, route = spotRoute(world, t.x, t.z); if (route) land(route); else guide.message('No street here. Move the map over a street and try again.'); }

  /* where the game's camera will sit for a body standing at `at` */
  const probe = new THREE.PerspectiveCamera(62, 1, 0.3, 1000), chase = F.createChaseCamera({ THREE, camera: probe, groundAt, roofAt: (x, z) => world.roofAt(x, z) * 1.5 });
  function landingPose(b) { chase.reset(b); for (let i = 0; i < 3; i++) chase.update(b, 0.1); return poseOf(probe); }
  const VEHICLE = { bus_line: 'bus', bus_crazy: 'bus', film: 'car', car: 'car' };

  async function join({ modeId, route, at, activity, goal, street }) {
    if (state !== 'above') return; state = 'going'; armed = false;
    home = { pos: camera.position.clone(), target: controls.target.clone() }; if (home.pos.distanceTo(home.target) < REARM) home.pos.sub(home.target).setLength(700).add(home.target);
    host.calm(); host.take(); guide.close(); document.body.classList.add('cl-going');
    const a = activity && all.find((q) => q.id === activity), kind = VEHICLE[a ? a.modeId : modeId] || 'skater';
    const body = { x: at.x, z: at.z, h: at.h, y: groundAt(at.x, at.z), speed: 0, vx: 0, vz: 0, air: 0, kind };
    if (app) { body.color = app.me.color; body.deck = app.me.deck; }
    landing = { x: at.x, z: at.z, body }; trip = trips.trip(poseOf(camera), landingPose(body), true);
    try {
      await Promise.all([ensureApp(), new Promise((ok) => { trip.done = ok; })]); // the city goes on moving below while you come down
      feedWeather(); trip = null; above.setVisible(false); guide.show(false); root.hidden = false; root.append(backBtn); document.body.classList.remove('cl-going'); document.body.classList.add('cl-on-street');
      trips.settle(); app.start({ modeId, route, activity, goal, street }); state = 'street'; landing = null; host.invalidate();
    } catch (e) {
      console.error(e); if (app) app.stop(); city.leave(); rise('The street did not open. Something went wrong while loading, so try again.');
    }
  }
  function leave() {
    if (state !== 'street') return; const f = app.focus;
    /* the map comes back over the place you skated to, from as high as you left it: 'Drop in here' then takes you back to that street */
    home.pos.sub(home.target); home.target.set(f.x, host.heightAt(f.x, f.z), f.z); home.pos.add(home.target);
    backBtn.remove(); app.stop(); city.leave(); rise();
  }
  /// Back up to the map, from wherever the camera is. note: something to say once there.
  function rise(note = '') {
    document.body.classList.remove('cl-on-street'); document.body.classList.add('cl-going'); root.hidden = true; above.setVisible(on); state = 'leaving'; landing = { x: home.target.x, z: home.target.z };
    const w = innerWidth < innerHeight ? 62 : 50, m = new THREE.Matrix4().lookAt(home.pos, home.target, new THREE.Vector3(0, 1, 0));
    trip = trips.trip({ p: home.pos, q: new THREE.Quaternion().setFromRotationMatrix(m), fov: w }, poseOf(camera), false);
    trip.done = () => {
      trip = null; landing = null; state = 'above'; last = 0; document.body.classList.remove('cl-going'); camera.position.copy(home.pos); host.give(home.target);
      guide.show(on); if (note) guide.message(note);
    };
  }
  backBtn.onclick = leave;

  // @sec: detail
  const look = new THREE.Vector3();
  const refine = (f, onStreet = false) => one.update(f, wetMinute(world, city.session, city.tick), weather.update(f.x, f.z), onStreet, !on && state === 'above');
  guide.show(true); host.invalidate(); setTimeout(() => ensureApp().catch((e) => console.warn(e)), 400); // the street is ready before you ask for it
  const api = {
    city, above, levels, world, guide, join, leave, dropIn, get app() { return app; }, get state() { return state; }, fogAt,
    /// The player is on the street.
    get street() { return state === 'street'; },
    /// The city view moves the camera: on the street, or on the way down or up. Then app.js calls frame() in place of its own controls.
    get holds() { return state !== 'above'; },
    /// Camera height over the ground (m), and the canvas resolution on the street.
    get height() { return one.height; }, ratio: host.streetRatio, one,
    get on() { return on; },
    setOn(v) { if (state !== 'above') return; on = v; above.setVisible(v); guide.show(v); host.invalidate(); },
    frame(ts) {
      const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0;
      if (state === 'street') { last = ts; app.frame(ts); if (state === 'street') refine(app.focus, true); return; }
      api.update(ts, landing); if (trip && trip.step(dt)) { const f = trip.done; if (f) { trip.done = null; f(); } }
    },
    /// Once a frame from above, before the app draws.
    update(ts, focus = controls.target) {
      if (!on && state === 'above') { refine(focus); return; }
      const dt = last ? Math.min(0.25, (ts - last) / 1000) : 0; last = ts; city.advance(dt);
      const dist = camera.position.distanceTo(state === 'above' ? controls.target : look.set(focus.x, host.heightAt(focus.x, focus.z), focus.z));
      refine(focus); above.update(focus, dist, dt, state === 'going' ? focus.body : null); if (state === 'above') guide.update(dist);
      if (ts - tidy > 1500) { tidy = ts; feedWeather(); guide.refresh(); }
      if (!controls.enabled) armed = false; // something else has the camera (a followed bus, the fly-along): being near the street is not zooming in
      if (state === 'above' && !host.flying()) { if (dist > REARM && controls.enabled) armed = true; else if (armed && dist < DROP) dropIn(); }
    },
  };
  return api;
}
