/* Street life: turns the weather app's city into one you can join. Loaded only when somebody asks for it (see "street life" in app.js).
   From above it runs and draws the city's traffic, buses and skaters. Tap one, pick a run, or zoom all the way in, and the camera goes
   down to the street, where the game takes over the camera. It is one scene all the way (oneworld.js): the app's own map gains detail near you. */
import { loadParts } from '../game/wire.js';
import { createCitySession, WARM_TICKS } from '../game/net/city.js';
import { wetMinute } from '../game/core/clock.js';
import { createActivities, shortName } from '../game/world/activities.js';
import { createAbove, NAMES } from './above.js';
import { createFogReader, wetWindow, localMinute, CLEAR } from './weather.js';
import { createTrips, poseOf } from './arrive.js';
import { createOneWorld } from './oneworld.js';
import { makeLevels, spotRoute, runWet, wetWord, fogWord } from './levels.js';

const DROP = 72, REARM = 260;      // zoomed in closer than DROP metres you land; after coming back up you must first be REARM away
const BASE = new URL('../', import.meta.url).href;
const css = (href) => new Promise((ok) => { const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href, onload: ok, onerror: ok }); document.head.append(l); });
const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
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
  const levels = makeLevels(host.runs(), data.routes, buses), all = createActivities({ world, routes: levels.map((L) => L.route), traffic: city.parts.traffic }), todo = all.filter((a) => a.modeId); // riding a bus up starts on the street
  const RANK = { hill: 0, bus: 1, film: 2, bumper: 3 }; // which pin stays when two would cover each other
  const taken = []; // where the pins on screen are, x and y in turn
  const places = [...new Set(todo.map((a) => a.place))].map((id) => ({ id, acts: todo.filter((a) => a.place === id) })).sort((a, b) => RANK[a.acts[0].kind] - RANK[b.acts[0].kind]);
  /* runs that end at the same corner share one bus stop: the bus can be driven down each of them */
  const stopOf = new Map(all.filter((a) => a.kind === 'ride').map((a) => [a.level, a.place])), actsOf = (L) => todo.filter((a) => a.level === L.id || (a.kind === 'bus' && a.place === stopOf.get(L.id)));

  // @sec: weather from the app
  const readFog = createFogReader({ sheetFor: host.fogSheet, meta: host.meta() }), fogAt = (x, z) => (host.fogOn() ? readFog(x, z, host.frame()) : CLEAR);
  function feedWeather() { const w = wetWindow(host.wet(), host.frame(), city.session, city.tick); if (w) world.setWet(w); }
  feedWeather(); if (levels[0]) fogAt(levels[0].route.start.x, levels[0].route.start.z); // fetch the fog sheet now, so the first card can tell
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
  const ui = el('div', 'cl-card'), pins = el('div', 'cl-pins'), root = el('div', 'cl-street'), backBtn = el('button', 'cl-back', 'Back to the city');
  root.hidden = true; backBtn.type = 'button'; ui.setAttribute('role', 'region'); ui.setAttribute('aria-label', 'Street life');
  document.body.append(pins, ui, root);
  let on = true, trip = null, landing = null, audio = null, state = 'above', card = null, app = null, making = null, home = null, armed = true, lastSel = host.selected(), last = 0, tidy = 0, sheetOpen = true;

  const show = (title, sub, acts, note = '') => {
    card = acts; sheetOpen = true;
    ui.innerHTML = `<div class="cl-head"><b>${title}</b><button type="button" class="cl-x" data-x aria-label="Close">×</button></div><p class="cl-sub">${sub}</p>${acts.length ? `<div class="cl-acts">${acts.map((a, i) => `<button type="button" data-i="${i}"${i ? '' : ' class="main"'}>${esc(a.label)}</button>`).join('')}</div>` : ''}${note ? `<p class="cl-note">${note}</p>` : ''}`;
    ui.hidden = false;
  };
  const conditions = (wet, x, z) => [`streets ${wetWord(wet)} (${Math.round(wet)})`, fogWord(fogAt(x, z))].filter(Boolean).join(', ');
  const people = () => `${above.count.skater} skaters, ${above.count.bus} buses and ${above.count.car} cars are out.`;
  function overview() { show('Street life', `<span class="cl-count">${people()}</span> Tap one to drop in beside it, pick a run, or zoom all the way in.`, [{ label: 'Drop in here', go: () => dropIn() }]); }
  /* you always land as your own skater in the open world; an activity picked up here begins as you arrive */
  const land = (route, a = null) => join({ modeId: 'roam', route, activity: a ? a.id : undefined, at: a ? { x: a.x, z: a.z, h: a.h } : route.start });
  const beside = (o, h = null) => { const route = spotRoute(world, o.x, o.z, h); if (route) land(route); };
  function levelCard(L) {
    feedWeather(); const r = L.route;
    show(`<i style="background:${esc(L.color)}"></i>${esc(L.name)}`, `${esc(L.zone)}. ${Math.round(L.length)} m, ${Math.round(L.drop)} m down${L.bus ? `, ${esc(L.bus)} back up` : ''}. Now: ${conditions(runWet(world, r), r.start.x, r.start.z)}.`,
      [{ label: 'Drop in at the top', go: () => land(r) }, ...actsOf(L).map((a) => ({ label: a.name, go: () => land(r, a) }))]);
  }
  function placeCard(P) {
    const [a] = P.acts, runs = new Set(P.acts.map((q) => q.level)), stop = a.kind === 'bus';
    show(stop ? 'Bus stop' : a.kind === 'hill' ? 'Hilltop' : esc(a.name), `${stop ? 'The foot of' : 'On'} ${[...runs].map((id) => esc(levels.find((L) => L.id === id).name)).join(' and ')}. ${stop ? 'Drive the bus, or drop in and ride it up.' : 'Drop in and look around, or start right away.'}`,
      [{ label: 'Drop in here', go: () => beside(a) }, ...P.acts.map((q) => ({ label: runs.size > 1 ? `${q.name}, ${shortName(q.route.name)}` : q.name, go: () => land(q.route, q) }))]);
  }
  const nearestLevel = (x, z) => levels.reduce((b, L) => { const p = L.route.project(x, z); return p.d < b.d ? { d: p.d, L } : b; }, { d: Infinity, L: null });
  function thingCard(o) {
    const { L, d } = nearestLevel(o.x, o.z), near = L && d < 120, acts = near ? actsOf(L) : [], pick = o.type === 'skater' ? ['race', 'film'] : o.type === 'bus' ? ['bus_line', 'bus_crazy'] : ['film', 'car'];
    show(o.type === 'skater' ? 'Skater' : NAMES[o.kind], near ? `On ${esc(L.name)}, ${esc(L.zone)}.` : 'Out in the city.',
      [{ label: o.type === 'skater' ? 'Skate with them' : 'Drop in here', go: () => beside(o, o.type === 'skater' ? o.h : null) }, ...acts.filter((a) => pick.includes(a.modeId)).map((a) => ({ label: a.name, go: () => land(L.route, a) }))]);
  }
  ui.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('x' in b.dataset) { sheetOpen = false; ui.hidden = true; return; }
    const a = card[+b.dataset.i]; if (a) a.go();
  });
  for (const L of levels) {
    const b = el('button', 'cl-pin', `<i style="background:${esc(L.color)}"></i>${esc(L.name)}`); b.type = 'button'; b.onclick = () => { host.select(L.index); };
    L.pin = b; pins.append(b);
  }
  for (const P of places) {
    const [a] = P.acts, b = el('button', `cl-pin cl-place k-${a.kind}`, ''); b.type = 'button'; b.title = { hill: 'Hilltop', bus: 'Bus stop' }[a.kind] || a.name; b.setAttribute('aria-label', b.title); b.textContent = { hill: 'Ride', bus: 'Bus', film: 'Film', bumper: 'Bumper' }[a.kind]; b.onclick = () => placeCard(P);
    P.pin = b; pins.append(b);
  }
  const v = new THREE.Vector3();
  function placePins(dist) {
    const w = innerWidth, h = innerHeight, sel = host.selected();
    let n = 0; // pins shown so far; one that would cover an earlier one is left out until you come closer
    const put = (pin, q, up, seen, lift = 0) => {
      if (seen) { v.set(q.x, host.heightAt(q.x, q.z) + up, q.z).project(camera); seen = v.z < 1 && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.9; }
      const x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h - lift;
      for (let i = 0; seen && lift && i < n; i += 2) if (Math.abs(taken[i] - x) < 66 && Math.abs(taken[i + 1] - y) < 34) seen = false;
      if (seen) { taken[n++] = x; taken[n++] = y; pin.style.transform = `translate(-50%,-100%) translate(${x}px,${y}px)`; }
      pin.hidden = !seen;
    };
    const close = dist < 1900; // from far off the names of the runs, closer in what there is to do
    for (const L of levels) put(L.pin, L.route.start, 12, !close && dist < 7000 && sel < 0);
    for (const P of places) put(P.pin, P.acts[0], 14, close && dist > 160, 26);
  }

  // @sec: taps on the map
  let down = null;
  const onDown = (e) => { down = state === 'above' && on && e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; };
  const onUp = (e) => {
    if (!down || state !== 'above') return; const d = down; down = null;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || e.timeStamp - d.t > 440) return;
    const o = above.pick(e.clientX, e.clientY, innerWidth, innerHeight, camera); if (o) thingCard({ ...o });
  };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointerup', onUp);

  /* phones start sound only inside a touch, and the tap that led here was over before the game had loaded */
  const sound = () => { if (audio && app && app.phase === 'play') audio.unlock(); };
  for (const t of ['pointerup', 'keydown']) window.addEventListener(t, sound);

  // @sec: going down and coming back
  const message = (t) => { ui.hidden = false; card = []; ui.innerHTML = `<p class="cl-sub">${esc(t)}</p>`; };
  const still = { ready: Promise.resolve(), setTime() {}, update() {}, dispose() {} }; // the app's map stands in for the game's own sky, city and streets
  function ensureApp() {
    return making || (making = import('../game/app.js').then((m) => m.createGameApp({
      renderer, canvas, scene, camera, render() {}, root, base: BASE, quality,
      F: { ...F, createSky: () => still, createCity: () => still, createRoads: () => still, createEntities: () => entities, createChaseCamera: trips.wrap(F.createChaseCamera), createAudio: (o) => (audio = F.createAudio(o)) }, data, world, meta: host.meta(), session: city,
      sky: { epochMs: host.epochMs, fogAt: (x, z) => fogAt(x, z) ?? 0.3 }, onExit: () => leave(),
    })).then((a) => (app = a)).catch((e) => { making = null; throw e; }));
  }
  function dropIn() { const t = controls.target, route = spotRoute(world, t.x, t.z); if (route) land(route); else show('No street here', 'Move the map over a street and try again.', []); }

  /* where the game's camera will sit for a body standing at `at` */
  const probe = new THREE.PerspectiveCamera(62, 1, 0.3, 1000), chase = F.createChaseCamera({ THREE, camera: probe, groundAt, roofAt: (x, z) => world.roofAt(x, z) * 1.5 });
  function landingPose(b) { chase.reset(b); for (let i = 0; i < 3; i++) chase.update(b, 0.1); return poseOf(probe); }
  const VEHICLE = { bus_line: 'bus', bus_crazy: 'bus', film: 'car', car: 'car' };

  async function join({ modeId, route, at, activity }) {
    if (state !== 'above') return; state = 'going'; armed = false;
    home = { pos: camera.position.clone(), target: controls.target.clone() }; if (home.pos.distanceTo(home.target) < REARM) home.pos.sub(home.target).setLength(700).add(home.target);
    host.calm(); host.take(); ui.hidden = true; document.body.classList.add('cl-going');
    const a = activity && all.find((q) => q.id === activity), kind = VEHICLE[a ? a.modeId : modeId] || 'skater';
    const body = { x: at.x, z: at.z, h: at.h, y: groundAt(at.x, at.z), speed: 0, vx: 0, vz: 0, air: 0, kind };
    if (app) { body.color = app.me.color; body.deck = app.me.deck; }
    landing = { x: at.x, z: at.z, body }; trip = trips.trip(poseOf(camera), landingPose(body), true);
    try {
      await Promise.all([ensureApp(), new Promise((ok) => { trip.done = ok; })]); // the city goes on moving below while you come down
      feedWeather(); trip = null; above.setVisible(false); pins.hidden = true; root.hidden = false; root.append(backBtn); document.body.classList.remove('cl-going'); document.body.classList.add('cl-on-street');
      trips.settle(); app.start({ modeId, route, activity }); state = 'street'; landing = null; host.invalidate();
    } catch (e) {
      console.error(e); if (app) app.stop(); city.leave(); rise(); show('The street did not open', 'Something went wrong while loading. Try again.', []);
    }
  }
  function leave() {
    if (state !== 'street') return; const f = app.focus;
    /* the map comes back over the place you skated to, from as high as you left it: 'Drop in here' then takes you back to that street */
    home.pos.sub(home.target); home.target.set(f.x, host.heightAt(f.x, f.z), f.z); home.pos.add(home.target);
    backBtn.remove(); app.stop(); city.leave(); rise();
  }
  /// Back up to the map, from wherever the camera is.
  function rise() {
    document.body.classList.remove('cl-on-street'); document.body.classList.add('cl-going'); root.hidden = true; above.setVisible(on); state = 'leaving'; landing = { x: home.target.x, z: home.target.z };
    const w = innerWidth < innerHeight ? 62 : 50, m = new THREE.Matrix4().lookAt(home.pos, home.target, new THREE.Vector3(0, 1, 0));
    trip = trips.trip({ p: home.pos, q: new THREE.Quaternion().setFromRotationMatrix(m), fov: w }, poseOf(camera), false);
    trip.done = () => {
      trip = null; landing = null; state = 'above'; last = 0; pins.hidden = !on; document.body.classList.remove('cl-going'); camera.position.copy(home.pos); host.give(home.target);
      if (host.selected() >= 0) api.openLevel(host.selected()); else overview();
    };
  }
  backBtn.onclick = leave;

  // @sec: detail
  const look = new THREE.Vector3(), FAR_OFF = { x: 1e6, z: 1e6 }; let hidden = 0;
  const refine = (f, onStreet = false) => one.update(f, wetMinute(world, city.session, city.tick), fogAt(f.x, f.z) ?? 0.3, onStreet);
  overview(); host.invalidate(); setTimeout(() => ensureApp().catch((e) => console.warn(e)), 400); // the street is ready before you ask for it
  const api = {
    city, above, levels, world, join, leave, dropIn, get app() { return app; }, get state() { return state; }, fogAt,
    /// The player is on the street.
    get street() { return state === 'street'; },
    /// The city view moves the camera: on the street, or on the way down or up. Then app.js calls frame() in place of its own controls.
    get holds() { return state !== 'above'; },
    /// Camera height over the ground (m), and the canvas resolution on the street.
    get height() { return one.height; }, ratio: host.streetRatio, one,
    get on() { return on; },
    setOn(v) { if (state !== 'above') return; on = v; above.setVisible(v); pins.hidden = !v; ui.hidden = !v; if (v) overview(); host.invalidate(); },
    openLevel(i) { const L = levels.find((q) => q.index === i); if (L) levelCard(L); },
    frame(ts) {
      const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0;
      if (state === 'street') { last = ts; app.frame(ts); if (state === 'street') refine(app.focus, true); return; }
      api.update(ts, landing); if (trip && trip.step(dt)) { const f = trip.done; if (f) { trip.done = null; f(); } }
    },
    /// Once a frame from above, before the app draws.
    update(ts, focus = controls.target) {
      if (!on && state === 'above') { if (hidden++ < 2) refine(FAR_OFF); return; } hidden = 0; const dt = last ? Math.min(0.25, (ts - last) / 1000) : 0; last = ts; city.advance(dt);
      const dist = camera.position.distanceTo(state === 'above' ? controls.target : look.set(focus.x, host.heightAt(focus.x, focus.z), focus.z));
      refine(focus); above.update(focus, dist, dt, state === 'going' ? focus.body : null); if (state === 'above') placePins(dist);
      if (ts - tidy > 1500) { tidy = ts; feedWeather(); const c = ui.querySelector('.cl-count'); if (c) c.textContent = people(); }
      const sel = host.selected(); if (sel !== lastSel) { lastSel = sel; if (state === 'above') { if (sel >= 0) api.openLevel(sel); else if (sheetOpen) overview(); } }
      if (!controls.enabled) armed = false; // something else has the camera (a followed bus, the fly-along): being near the street is not zooming in
      if (state === 'above' && !host.flying()) { if (dist > REARM && controls.enabled) armed = true; else if (armed && dist < DROP) dropIn(); }
    },
  };
  return api;
}
