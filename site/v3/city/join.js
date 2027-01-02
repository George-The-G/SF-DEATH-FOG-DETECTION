/* The city view: made on every visit, right after the first picture. It gives the app's own map the look and the detail of the game (oneworld.js), then
   wakes the city up: traffic, buses and skaters, which the Skaters button shows and hides. Tap one, pick a run, or zoom all the way in, and the camera goes
   down to the street, where the game takes over the camera. It is one scene and one map all the way. */
import { loadParts } from '../game/wire.js';
import { createCitySession, WARM_TICKS } from '../game/net/city.js';
import { watchRest } from './rest.js';
const QUIET = 1500, LONG_QUIET = 12000; // ms nobody has touched anything before the street's shaders are made: for who looks like going down to skate, and for everybody else
import { wetMinute } from '../game/core/clock.js';
import { makeRoute } from '../game/core/routes.js';
import { createActivities } from '../game/world/activities.js';
import { createAbove, onTap, reachAt } from './above.js';
import { CROWD } from '../game/npc/crowd.js';
import { createFogReader, createStreetAir, wetWindow, localMinute, CLEAR } from './weather.js';
import { createTrips, createLanding, poseOf, DROP, REARM } from './arrive.js';
import { createOneWorld } from './oneworld.js';
import { createGuide } from './guide.js';
import { makeLevels, spotRoute, runWet, wetWord, fogWord } from './levels.js';
import { withOthers } from './cities.js';
import { makeCity } from './made.js';
import { createSigns } from '../game/world/signs.js';
import { MENU_ICONS } from '../icons.js';
import { Files } from './ground.js';
import { keepWanted, loadedWhole, mayReload } from '../game/net/switch.js';

const NEAR_BY = 3500;              // camera nearer than this (m): what moves is drawn on every frame
const BASE = new URL('../', import.meta.url).href;
const css = (href) => new Promise((ok) => { const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href, onload: ok, onerror: ok }); document.head.append(l); });
const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
const NO_WALLS = new Uint32Array([0x31444c42, 0, 0, 0, 0, 0, 0]).buffer; // a buildings.bin with nothing in it
const pause = () => new Promise((ok) => setTimeout(ok, 0)); // let the page draw between heavy steps

/** host = cityHost() in app.js. show = skaters and traffic are wanted on the map. Resolves once the map has its look; `awake` resolves once the city runs and can be joined. */
export async function createCityView(host, { show = true } = {}) {
  const { THREE, scene, camera, controls, canvas, renderer } = host, quality = host.quality();
  const files = new Files(host.ground().files), laser = host.laser ? await host.laser() : null, fetched = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); };
  if (laser) files.set('data/buildings.bin', NO_WALLS); // the walls come with the laser city, so the old one's are not fetched
  const [F, , , data] = await Promise.all([loadParts({ newSkater: !!host.newSkater, sim2: !!host.sim2, falls: !!host.falls }), css(BASE + 'city/city.css'), css(BASE + 'game/ui/game.css'), import('../game/world/index.js').then((m) => m.loadWorld({ base: '', read: (p) => files.get(p) || fetched(BASE + p) }))]);
  data.terrain = host.ground().terrain; await pause(); // the very ground the map is drawn from
  const { world, whole } = await makeCity({ F, data, measured: !!host.ground().measured, fine: host.ground().fine, plain: !!host.ground().plain, laser, parking: !!host.parking }), laid = []; await pause(); // everything that can be felt, as the server makes it
  if (host.place === null || (host.place && !whole)) data.solo = true; else loadedWhole(() => sessionStorage); // nobody to meet in this city, or a part of it did not load
  if (laser && laser.signs) await laser.signs().then((s) => createSigns(world, s)).catch((e) => console.warn('stop signs and lights left out:', e)); // stop signs and traffic lights, only for the eye
  if (laser && laser.real) { const R = await laser.real().catch((e) => { console.warn('colors and bushes left out:', e); return null; }); if (R) { world.photo = R; world.bushes = R.bushes; } } // for the eye only (real.js)
  if (laser && host.greens) world.greens = true; // the trees of game/render/trees.js
  if (laser) laid.push(laser.trees(world).then((t) => { world.trees = t; host.invalidate(4); }).catch((e) => console.warn('measured trees left out:', e))); // they come after the city, and only for the eye
  if (laser) laid.push((host.poles ? import('./poles.js').then((m) => m.loadPoles((f) => fetched(BASE + f), world, laser.poles)).catch((e) => { console.warn('real poles left out:', e); return laser.overhead(world); }) : laser.overhead(world)).then((w) => { world.overhead = w; host.invalidate(4); }).catch((e) => console.warn('measured wires left out:', e)));
  if (laser) laid.push(laser.roads(THREE, world).then((g) => { scene.add(g); host.invalidate(4); }).catch((e) => console.warn('measured freeways left out:', e)));
  const one = createOneWorld({ host, F, data, world, quality, base: BASE, measured: !!laser }); await one.ready; host.invalidate(4);

  // @sec: weather from the app
  const readFog = createFogReader({ sheetFor: host.fogSheet, meta: host.meta() }), fogAt = (x, z) => (host.fogOn() ? readFog(x, z, host.frame()) : CLEAR);
  const weather = createStreetAir({ host, fogAt, storm: !!host.cloth && new URLSearchParams(location.search).get('storm') === '1' });

  let on = show, life = null;
  const early = { x: 0, z: 0 };
  const api = {
    world, one, fogAt, lists: [data] /* for letgo.js */, ratio: () => (life && life.sharp) || host.streetRatio(), awake: null, laid: Promise.all(laid) /* what the laser city brings later is in place */,
    /// Shown or hidden on the map. The map itself, and going down to the street, do not change with it.
    get on() { return on; }, setOn(v) { if (life && life.state !== 'above') return; on = v; if (life) life.show(v); host.invalidate(4); },
    /// The city view moves the camera: on the street, or on the way down or up. Then app.js calls frame() in place of its own controls.
    get holds() { return !!life && life.state !== 'above'; },
    /// The player is on the street.
    get street() { return !!life && life.state === 'street'; },
    get world() { return world; },
    /// Once the page has drawn the picture: the blur of speed goes over it.
    over() { if (life && life.state === 'street') life.app?.smear(); else if (life?.blur) { life.blur = false; life.app?.early(); } },
    get state() { return life ? life.state : 'above'; }, get app() { return life && life.app; },
    /// The game behind the map, as soon as it is loaded: its Settings open over the map too (../menus.js).
    game: () => (life ? life.game() : Promise.resolve(null)),
    /// Camera height over the ground (m).
    get height() { return one.height; },
    /// Is there anything to draw though the camera stands still? since = ms since the last picture. From high up things creep, so ten pictures a second will do.
    moves: (since) => !!life && (life.state !== 'above' || (on && (one.height < NEAR_BY || since > 95))),
    frame(ts) { life.frame(ts); },
    /// Once a frame from above, before the app draws.
    update(ts, focus = controls.target) { if (life) life.update(ts, focus); else { early.x = focus.x; early.z = focus.z; one.update(early, 0, weather.update(focus.x, focus.z)); } },
    dropIn() { if (life) life.dropIn(); }, leave() { if (life) life.leave(); }, join: (o) => life && life.join(o),
    /// Where someone lands who has no street of their own yet: the top of the first run.
    get first() { return life ? life.levels[0]?.route.start || null : null; },
    /// Straight back to a street after the page was loaded again, with no way down: see city/trail.js. Resolves to true when the player stands there.
    back: (at, words) => (life ? life.back(at, words) : Promise.resolve(false)), get where() { return life ? life.where : null; },
  };
  api.awake = pause().then(() => wake({ host, F, data, world, one, weather, fogAt, on: () => on })).then((l) => { life = l; Object.assign(api, { city: l.city, above: l.above, levels: l.levels, guide: l.guide }); return api; });
  return api;
}

/* the city that moves, and the way down into it */
async function wake({ host, F, data, world, one, weather, fogAt, on }) {
  const { THREE, scene, camera, controls, canvas, renderer } = host, quality = host.quality();
  const city = createCitySession({ F, data, world, minute: localMinute(host.startIso(), host.minutes()), density: 1, seed: host.seed ?? (Math.random() * 4294967296) >>> 0, crowd: CROWD[quality] || CROWD.med, crowds: !!host.crowds });
  const buses = await host.getJSON('data/bus_config.json').then((c) => c.districts || [], () => []);
  const levels = makeLevels(host.runs(), data.routes, buses), stops = data.routes.filter((r) => r.of && levels.some((L) => L.id === r.of)).map(makeRoute) /* between their checkpoints */, all = createActivities({ world, routes: [...levels.map((L) => L.route), ...stops], traffic: city.parts.traffic });
  const places = [...new Set(all.map((a) => a.place))].map((id) => all.filter((a) => a.place === id));

  let state = 'above', app = null;
  const running = () => (state === 'street' && app && app.running) || city; // online the player is in another city than the one on the map
  if (world.signs) world.signs.light = (node, edge) => running().parts.traffic.light(node, edge); // the lamps show what the cars obey
  function feedWeather() { const c = running(), w = wetWindow(host.wet(), host.frame(), c.session, c.tick); if (w) world.setWet(w); }
  feedWeather(); if (levels[0]) fogAt(levels[0].route.start.x, levels[0].route.start.z); // fetch the fog sheet now, so the guide can tell
  for (let t = 0; t < WARM_TICKS;) { const t0 = performance.now(); while (t < WARM_TICKS && performance.now() - t0 < 12) city.clock.run(t = Math.min(WARM_TICKS, t + 30)); await pause(); } // in short bites: the map stays smooth meanwhile
  feedWeather();

  /* people and vehicles are drawn by one set of models, from above and on the street */
  const groundAt = (x, z, y) => world.surface(x, z, 0, 0, groundAt.o, y).y; groundAt.o = {};
  const models = F.createEntities({ THREE, scene, groundAt, morePoses: !!host.morePoses, strangers: !!host.strangers, fabric: !!host.cloth }), entities = Object.assign(Object.create(models), { dispose() {} });
  models.setAir?.(weather.state); // the wind that is on the street right now moves the clothes
  const above = createAbove({ THREE, scene, entities, city, heightAt: host.heightAt, covered: one, pixelRatio: () => renderer.getPixelRatio() });
  const trips = createTrips({ THREE, camera, heightAt: host.heightAt });

  // @sec: panel
  const conditions = (route) => [wetWord(runWet(world, route)), fogWord(fogAt(route.start.x, route.start.z))].filter(Boolean).join(', ');
  const root = el('div', 'cl-street'), backBtn = el('button', 'cl-back'); backBtn.innerHTML = `${MENU_ICONS.map}<span>Map</span>`; backBtn.title = 'Map';
  root.hidden = true; backBtn.type = 'button';
  document.body.append(root);
  let trip = null, landing = null, audio = null, making = null, home = null, armed = true, last = 0, tidy = 0;

  /* you always land as your own skater in the open world. */
  const land = (route) => join({ modeId: 'roam', route, at: route.start });
  const guide = createGuide({ host, world, levels, places, above, conditions, land, dropIn: () => dropIn(), play: (modeId, route) => join({ modeId, route, street: true, at: route.start }), modes: F.modes.map((m) => m.meta), goal: () => (app ? app.goal : ''), crew: () => (app && app.crew) || null, visit, offer: () => (app && app.offer) || null });

  /* a short line at a spot, facing the way they do who stand there */
  const hereRoute = (at) => makeRoute({ id: 'here', name: '', zone: '', color: '#5ef2ff', poly: [[at.x, 0, at.z], [at.x + 5 * Math.cos(at.h), 0, at.z + 5 * Math.sin(at.h)]] });
  /// Down to a friend: a little uphill of where they are now.
  async function visit(id) { const q = app && app.crew && app.crew.spot(id); if (!q) { guide.message('No sign of them on the street right now.'); return; } const route = hereRoute(q); await join({ modeId: 'roam', route, at: route.start }); if (state === 'street') app.crew.goTo(id); } // they rode on meanwhile

  // @sec: taps on the map
  onTap(canvas, () => state === 'above' && on(), (x, y) => { const o = above.pick(x, y, innerWidth, innerHeight, camera, reachAt(camera.position.distanceTo(controls.target))); if (o) guide.thing({ ...o }); else guide.tap(x, y); });

  /* phones start sound only inside a touch, and the tap that led here was over before the game had loaded */
  const sound = () => { if (audio && app && app.phase === 'play') audio.unlock(); };
  for (const t of ['pointerup', 'keydown']) window.addEventListener(t, sound);

  // @sec: going down and coming back
  const still = { ready: Promise.resolve(), setTime() {}, update() {}, dispose() {} }; // the app's map stands in for the game's own sky, city and streets
  function ensureApp() {
    return making || (making = import('../game/app.js').then((m) => m.createGameApp({
      renderer, canvas, scene, camera, render() {}, root, base: BASE, quality,
      F: { ...F, cloth: !!host.cloth, createSky: () => still, createCity: () => still, createRoads: () => still, createEntities: () => entities, createFx: (o) => { const fx = F.createFx(o); fx.setWeather(weather.state); return fx; }, createChaseCamera: trips.wrap(F.createChaseCamera), createAudio: (o) => (audio = F.createAudio(o)) }, data, world, meta: host.meta(), session: city, setup: { over: document.body, bench: host.bench, place: host.place || '', online: new URLSearchParams(location.search).get('online'), clipCam: !!host.clipCam, slices: !!host.slices, spots: host.spots, rewind: host.rewind || false, fastCam: !!host.fastCam, pads: !!host.pads, split: host.split || null, report: !!host.report, crowds: !!host.crowds, tidy: !!host.tidyMenus, friends: host.friends, travel: !!host.travel, sim2: !!host.sim2, wearIcon: !!host.wearIcon }, others,
      sky: { epochMs: host.epochMs, fogAt: () => weather.state.fog }, onExit: () => leave(), notes: host.trail, graphics: host.graphics, sharp: (k) => { life.sharp = k; host.invalidate(4); },
    })).then((a) => (app = a)).catch((e) => { making = null; throw e; }));
  }
  /* online play in another city than this page's: the page opens again in it, or back in its own, on the same street (trail.js) */
  function others(on, byItself = false) {
    if (!on && (host.ownCity || !new URLSearchParams(location.search).has('city'))) return false; // already in the page's own city
    const to = withOthers(location.search, on, host.ownCity), again = to === location.search; if (again && byItself && !mayReload(() => sessionStorage)) return false; // the same address: a part of the city had not loaded
    keepWanted(() => localStorage, on); if (again) location.reload(); else location.search = to; return true;
  }
  function dropIn() { const t = controls.target, route = spotRoute(world, t.x, t.z); if (route) land(route); else guide.message('No street here. Move the map over a street and try again.'); }

  /* where the game's camera will sit for a body standing at `at` */
  const landingPose = createLanding({ THREE, create: F.createChaseCamera, groundAt, roofAt: (x, z) => world.roofAt(x, z) * 1.5, tune: (chase) => { if (host.tidyMenus && app) chase.setView?.(app.me.view); if (host.fastCam && app) chase.setFeel?.(app.me.feel); } });
  const VEHICLE = { bus_line: 'bus', bus_crazy: 'bus', film: 'car', car: 'car' };

  async function join({ modeId, route, at, activity, goal, street, cut = false }) {
    if (state !== 'above') return; state = 'going'; armed = false;
    home = { pos: camera.position.clone(), target: controls.target.clone() }; if (home.pos.distanceTo(home.target) < REARM) home.pos.sub(home.target).setLength(700).add(home.target);
    host.calm(); host.take(); guide.close(); document.body.classList.add('cl-going');
    const a = activity && all.find((q) => q.id === activity), kind = VEHICLE[a ? a.modeId : modeId] || 'skater';
    const body = { x: at.x, z: at.z, h: at.h, y: groundAt(at.x, at.z), speed: 0, vx: 0, vz: 0, air: 0, kind };
    if (app) { if (F.createPlayerBody && kind === 'skater') app.me.dressUp(body); else { body.color = app.me.color; body.deck = app.me.deck; } }
    landing = { x: at.x, z: at.z, body }; const low = landingPose(body); let down = null;
    if (cut) { camera.position.copy(low.p); camera.quaternion.copy(low.q); camera.fov = low.fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); home.target.set(at.x, host.heightAt(at.x, at.z), at.z); home.pos.copy(home.target).add(new THREE.Vector3(0, 620, 420)); }
    else { trip = trips.trip(poseOf(camera), low, true); down = new Promise((ok) => { trip.done = ok; }); }
    try {
      await Promise.all([ensureApp(), down]); // the city goes on moving below while you come down
      feedWeather(); trip = null; above.setVisible(false); guide.show(false); root.hidden = false; root.append(backBtn); document.body.classList.remove('cl-going'); document.body.classList.add('cl-on-street');
      if (!cut) trips.settle(); app.start({ modeId, route, activity, goal, street }); state = 'street'; landing = null; host.invalidate();
    } catch (e) {
      console.error(e); if (app) app.stop(); city.leave(); rise('The street did not open. Something went wrong while loading, so try again.');
    }
  }
  /* the page was loaded again while the player was on the street: put them back there */
  async function back(at, words = '') {
    const wall = world.parking ? world.meet(at.x, at.z, 0.5, {}).hits > 0 : world.collide(at.x, at.z, 0.5, {}).hit, sea = world.surface(at.x, at.z, 0, 0, {}).y < 0.3; // the very spot, also when it is off the street, unless nobody can stand there
    const route = wall || sea ? spotRoute(world, at.x, at.z, at.h) : hereRoute(at); if (!route || state !== 'above') return false;
    await join({ modeId: 'roam', route, goal: at.goal || '', at: route.start, cut: true }); if (state !== 'street') return false;
    if (words && app.say) app.say(words); return true;
  }
  function leave() {
    if (state !== 'street') return; const f = app.focus;
    /* the map comes back over the place you skated to, from as high as you left it: "Keep skating" then takes you back to that street */
    home.pos.sub(home.target); home.target.set(f.x, host.heightAt(f.x, f.z), f.z); home.pos.add(home.target);
    backBtn.remove(); app.stop(true); city.leave(); rise();
  }
  /// Back up to the map, from wherever the camera is. note: something to say once there.
  function rise(note = '') {
    document.body.classList.remove('cl-on-street'); document.body.classList.add('cl-going'); root.hidden = true; above.setVisible(on()); state = 'leaving'; landing = { x: home.target.x, z: home.target.z };
    const w = innerWidth < innerHeight ? 62 : 50, m = new THREE.Matrix4().lookAt(home.pos, home.target, new THREE.Vector3(0, 1, 0));
    trip = trips.trip({ p: home.pos, q: new THREE.Quaternion().setFromRotationMatrix(m), fov: w }, poseOf(camera), false);
    trip.done = () => {
      trip = null; landing = null; state = 'above'; last = 0; document.body.classList.remove('cl-going'); camera.position.copy(home.pos); host.give(home.target);
      guide.show(on()); if (note) guide.message(note); else guide.came();
    };
  }
  backBtn.onclick = leave;

  // @sec: detail
  const look = new THREE.Vector3();
  const refine = (f, onStreet = false) => one.update(f, wetMinute(world, running().session, running().tick), weather.update(f.x, f.z), onStreet);
  above.setVisible(on()); guide.show(on()); host.invalidate(); setTimeout(() => ensureApp().then(getReady).catch((e) => console.warn(e)), 400); // the street is ready before you ask for it
  /* The first time a phone comes down here it has some forty shaders to make, and the picture stood still for two seconds and more. They are made while the map is up and nobody touches anything, one at a time: each holds the picture up for a moment. Who only looks at the weather should not get those moments, so it begins soon only for who has skated here before, opens the list of runs or comes near the street. Whoever goes down earlier gets the rest as before */
  async function getReady() {
    const A = renderer.gpu?.ahead?.(scene), nap = (ms) => new Promise((r) => setTimeout(r, ms)); if (!A) return;
    let keen = guide.been; const rest = watchRest(window, (o) => { keen ||= !!o?.closest?.('#rbtn, #rpop'); });
    try { while (state === 'above' && A.found !== 0) { keen ||= camera.position.distanceTo(controls.target) < NEAR_BY; if (host.flying()) rest.touch(); if (!on() || document.hidden || !rest.for(keen ? QUIET : LONG_QUIET)) { await nap(250); continue; } A.step(); for (let n = 0; n < 40 && (A.found < 0 || A.left); n++) { host.invalidate(1); await nap(25); } } if (state === 'above') { life.blur = true; host.invalidate(1); } } finally { A.end(); rest.dispose(); }
  }
  const life = {
    city, above, levels, guide, join, back, leave, dropIn, game: ensureApp, sharp: 0 /* pixels for one of the page while a clip is made into a video */,
    /// Where the player is, for city/trail.js: also while still on the way down. null on the map.
    get where() { const s = state === 'street' && app.body ? app.body.s : state === 'going' && landing ? landing.body : null; return s ? { x: s.x, z: s.z, h: s.h, speed: s.speed, mode: app && app.choice ? app.choice.modeId : '', goal: app ? app.goal : '' } : null; }, get app() { return app; }, get state() { return state; },
    show(v) { above.setVisible(v); guide.show(v); },
    frame(ts) {
      const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0;
      if (state === 'street') { last = ts; app.frame(ts); if (state === 'street') refine(app.focus, true); return; }
      if (state === 'going') app?.approach(); life.update(ts, landing); if (trip && trip.step(dt)) { const f = trip.done; if (f) { trip.done = null; f(); } }
    },
    update(ts, focus) {
      const above1 = state === 'above', dist = camera.position.distanceTo(above1 ? controls.target : look.set(focus.x, host.heightAt(focus.x, focus.z), focus.z));
      if (!above1 || (on() && (dist < NEAR_BY || ts - last > 95))) { // from high up the city moves in ten steps a second
        const dt = last ? Math.min(0.25, (ts - last) / 1000) : 0; last = ts; city.advance(dt, focus); const crew = above1 ? host.crew() : null; if (crew) for (const o of crew) o.y = groundAt(o.x, o.z);
        above.update(focus, dist, dt, state === 'going' ? [focus.body] : crew);
      }
      refine(focus); if (above1 && on()) guide.update(dist);
      if (ts - tidy > 1500) { tidy = ts; feedWeather(); guide.refresh(); if (above1) guide.call(); }
      if (!controls.enabled) armed = false; // something else has the camera (a followed bus, the fly-along): being near the street is not zooming in
      if (above1 && !host.flying()) { if (dist > REARM && controls.enabled) armed = true; else if (armed && dist < DROP) dropIn(); }
    },
  };
  return life;
}
