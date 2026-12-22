/* Street life: turns the weather app's city into one you can join. Loaded only when somebody asks for it (see "street life" in app.js).
   From above it runs and draws the city's traffic, buses and skaters. Tap one, pick a run, or zoom all the way in, and the camera goes
   down to the street, where the game takes over the same renderer and the same running city. Only one of the two scenes is drawn at a time. */
import { loadParts } from '../game/wire.js';
import { createCitySession, WARM_TICKS } from '../game/net/city.js';
import { createActivities, shortName } from '../game/world/activities.js';
import { createAbove, NAMES } from './above.js';
import { createFogReader, wetWindow, localMinute, CLEAR } from './weather.js';
import { createArrival } from './arrive.js';
import { makeLevels, spotRoute, runWet, wetWord, fogWord } from './levels.js';

const DROP = 72, REARM = 260;      // zoomed in closer than DROP metres you land; after coming back up you must first be REARM away
const BASE = new URL('../', import.meta.url).href;
const css = (href) => new Promise((ok) => { const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href, onload: ok, onerror: ok }); document.head.append(l); });
const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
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

  const above = createAbove({ THREE, scene, createEntities: F.createEntities, city, heightAt: host.heightAt, pixelRatio: () => renderer.getPixelRatio() });
  const arrival = createArrival({ THREE });

  // @sec: panel
  const ui = el('div', 'cl-card'), pins = el('div', 'cl-pins'), root = el('div', 'cl-street'), fade = el('canvas', 'cl-fade'), backBtn = el('button', 'cl-back', 'Back to the city');
  root.hidden = true; fade.hidden = true; backBtn.type = 'button'; ui.setAttribute('role', 'region'); ui.setAttribute('aria-label', 'Street life');
  document.body.append(pins, ui, root, fade);
  let on = true, lift = null, streetT = 0, audio = null, state = 'above', card = null, app = null, making = null, home = null, armed = true, lastSel = host.selected(), last = 0, tidy = 0, wantGrab = null, sheetOpen = true;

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
  const grab = () => { const s = Math.min(1, 900 / Math.max(canvas.width, canvas.height)); fade.width = Math.max(1, Math.round(canvas.width * s)); fade.height = Math.max(1, Math.round(canvas.height * s)); fade.getContext('2d').drawImage(canvas, 0, 0, fade.width, fade.height); fade.hidden = false; fade.style.transition = 'none'; fade.style.opacity = 1; };
  const reveal = () => { fade.getBoundingClientRect(); fade.style.transition = 'opacity .45s'; fade.style.opacity = 0; setTimeout(() => { if (fade.style.opacity === '0') { fade.hidden = true; fade.width = fade.height = 1; } }, 600); };
  function ensureApp() {
    return making || (making = import('../game/app.js').then((m) => m.createGameApp({
      renderer, canvas, root, base: BASE, quality: host.quality(), F: { ...F, createChaseCamera: arrival.wrap(F.createChaseCamera), createAudio: (o) => (audio = F.createAudio(o)) }, data, world, meta: host.meta(), session: city,
      sky: { epochMs: host.epochMs, fogAt: (x, z) => fogAt(x, z) ?? 0.3 }, onExit: () => leave(),
    })).then((a) => (app = a)).catch((e) => { making = null; throw e; }));
  }
  const fit = () => { renderer.setPixelRatio(host.streetRatio()); renderer.setSize(innerWidth, innerHeight, false); app.resize(); };
  function dropIn() { const t = controls.target, route = spotRoute(world, t.x, t.z); if (route) land(route); else show('No street here', 'Move the map over a street and try again.', []); }

  async function join({ modeId, route, at, activity }) {
    if (state !== 'above') return; state = 'going'; armed = false; const c = Math.cos(at.h), s = Math.sin(at.h), y = host.heightAt(at.x, at.z);
    home = { pos: camera.position.clone(), target: controls.target.clone() }; if (home.pos.distanceTo(home.target) < REARM) home.pos.sub(home.target).setLength(700).add(home.target);
    host.calm(); message('Going down to the street'); document.body.classList.add('cl-going');
    host.flyTo(new THREE.Vector3(at.x - c * 75, y + 62, at.z - s * 75), new THREE.Vector3(at.x + c * 10, y + 2, at.z + s * 10), 1900);
    try {
      await Promise.all([ensureApp(), new Promise((ok) => setTimeout(ok, 1950))]);
      feedWeather(); await new Promise((ok) => { wantGrab = ok; host.invalidate(); });
      host.keep(); above.setVisible(false); pins.hidden = true; ui.hidden = true; root.hidden = false; root.append(backBtn); document.body.classList.remove('cl-going'); document.body.classList.add('cl-on-street');
      arrival.down(camera); fit(); app.start({ modeId, route, activity }); state = 'street'; app.frame(performance.now()); reveal();
    } catch (e) {
      console.error(e); if (app) app.stop(); city.leave(); back(); show('The street did not open', 'Something went wrong while loading. Try again.', []);
    }
  }
  /// Put the weather app back as it was.
  function back() {
    document.body.classList.remove('cl-on-street', 'cl-going'); root.hidden = true; pins.hidden = false; above.setVisible(on); state = 'above'; host.restore(); last = 0; host.flyTo(home.pos, home.target, 1600);
  }
  function leave() {
    if (state !== 'street') return; state = 'leaving'; backBtn.remove(); app.stop(); city.leave(); lift = arrival.up(app.camera);
    /* the map comes back over the place you skated to, from as high as you left it: 'Drop in here' then takes you back to that street */
    home.pos.sub(home.target); home.target.set(lift.look.x, host.heightAt(lift.look.x, lift.look.z), lift.look.z); home.pos.add(home.target);
  }
  backBtn.onclick = leave;

  overview(); host.invalidate();
  const api = {
    city, above, levels, world, join, leave, dropIn, get app() { return app; }, get state() { return state; }, fogAt,
    /// The street is on screen: app.js hands its frames over.
    get street() { return state === 'street' || state === 'leaving'; },
    get on() { return on; },
    setOn(v) { if (state !== 'above') return; on = v; above.setVisible(v); pins.hidden = !v; ui.hidden = !v; if (v) overview(); host.invalidate(); },
    openLevel(i) { const L = levels.find((q) => q.index === i); if (L) levelCard(L); },
    streetFrame(ts) {
      const dt = streetT ? Math.min(0.1, (ts - streetT) / 1000) : 0; streetT = ts;
      if (state === 'street') { app.frame(ts); return; }
      const up = lift.step(dt); renderer.render(app.scene, app.camera); if (!up) return;
      grab(); camera.position.copy(app.camera.position); controls.target.copy(lift.look); lift = null; streetT = 0; back(); reveal(); if (host.selected() >= 0) api.openLevel(host.selected()); else overview();
    },
    /// Once a frame from above, before the app draws.
    update(ts) {
      if (!on) return; const dt = last ? Math.min(0.25, (ts - last) / 1000) : 0; last = ts; city.advance(dt);
      const dist = camera.position.distanceTo(controls.target); above.update(controls.target, dist, dt); placePins(dist);
      if (ts - tidy > 1500) { tidy = ts; feedWeather(); const c = ui.querySelector('.cl-count'); if (c) c.textContent = people(); }
      const sel = host.selected(); if (sel !== lastSel) { lastSel = sel; if (state === 'above') { if (sel >= 0) api.openLevel(sel); else if (sheetOpen) overview(); } }
      if (!controls.enabled) armed = false; // something else has the camera (a followed bus, the fly-along): being near the street is not zooming in
      if (state === 'above' && !host.flying()) { if (dist > REARM && controls.enabled) armed = true; else if (armed && dist < DROP) dropIn(); }
    },
    /// Right after the app has drawn a frame: the only moment its picture can be copied.
    drawn() { if (wantGrab) { const f = wantGrab; wantGrab = null; grab(); f(); } },
    resize() { if (app && api.street) fit(); },
  };
  return api;
}
