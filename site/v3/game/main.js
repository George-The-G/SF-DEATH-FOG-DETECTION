/* Death Fog game: boots the page, owns the frame loop, and connects the simulation (core/game.js) to drawing, sound and controls.
   Rendering reads the simulation and never writes it. */
import * as THREE from 'three';
import { loadParts } from './wire.js';
import { createGame } from './core/game.js';
import { makeSession } from './core/session.js';
import { makeRoute } from './core/routes.js';
import { createTicker, minuteAt } from './core/clock.js';
import { createInputLog, cleanInput } from './core/inputlog.js';
import { SLOW_EVERY, TICK_HZ } from './core/const.js';
import { createLoopback } from './net/loopback.js';
import { NIGHT, weatherIdOf, wetOf } from './net/night.js'; // the fog night the streets are wet from: real wetness for both districts
import { createGateView } from './render/gates.js';
import { drawY, VIEW_EX, ENTITY_SCALE } from './render/scale.js';

const Q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id), list = (k) => (Q.get(k) || '').split(',').filter(Boolean);
const base = new URL('../', import.meta.url).href, isTouch = matchMedia('(pointer: coarse)').matches;
const quality = ['low', 'med', 'high'].includes(Q.get('q')) ? Q.get('q') : isTouch ? 'low' : 'med';
const say = (t) => { $('loadmsg').textContent = t; };

// @sec: loading
async function getData(path, as) {
  const r = await fetch(new URL(path, base)); if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r[as]();
}
const FIRST_HILL = 'ggh-orange'; // the twistiest run, so the best first drift
const optional = (p) => p.catch((e) => { console.warn('game:', e.message); return null; });

async function boot() {
  const F = await loadParts({ real: list('real'), stub: list('stub') });
  say('Loading the streets');
  const district = Q.get('district') || 'all', realCity = F.from.city === 'real';
  const [data, routeFile, meta, buildings, night] = await Promise.all([
    F.loadWorld({ base, district, onProgress: (f) => say(`Loading the streets ${Math.round(f * 100)}%`) }),
    F.stubRoutes ? { routes: F.stubRoutes } : null,
    optional(getData('data/meta.json', 'json')), realCity ? optional(getData('data/buildings.bin', 'arrayBuffer')) : null,
    F.stubRoutes ? null : optional(getData(NIGHT.file, 'arrayBuffer')),
  ]);
  const world = F.createWorld(data), routes = (routeFile || data).routes.map(makeRoute);
  routes.sort((a, b) => (b.id === FIRST_HILL) - (a.id === FIRST_HILL)); // the rest keep their order
  const weatherId = weatherIdOf(night);
  if (night) world.setWet(wetOf(night));
  say('Building the city');

  // @sec: renderer and scene
  const canvas = $('gl'), renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.3, 12000), root = $('ui'), win = window, doc = document;
  const resize = () => { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'low' ? 1.25 : quality === 'med' ? 1.5 : 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();
  const groundAt = (x, z) => world.surface(x, z, 0, 0, groundAt.o).y; groundAt.o = {};
  const roofAt = world.roofAt ? (x, z) => world.roofAt(x, z) * VIEW_EX : undefined;
  const sky = F.createSky({ THREE, scene, camera, renderer, starsUrl: new URL('stars.bin', base).href, quality });
  const city = F.createCity({ THREE, scene, meta, world, assets: { buildings, terrain: null }, quality, base });
  const roads = F.createRoads({ THREE, scene, graph: data.graph, world, quality, base });
  const fx = F.createFx({ THREE, scene, camera, renderer, quality });
  const entities = F.createEntities({ THREE, scene, groundAt }), gateView = createGateView({ THREE, scene, groundAt }), cam = F.createChaseCamera({ THREE, camera, groundAt, roofAt });
  await Promise.all([sky, city, roads, fx, entities].map((p) => p.ready));

  // @sec: game state
  const audio = F.createAudio({ win }), log = { rec: null };
  let game = null, tview = null, phase = 'title', last = 0, alpha = 0, finishAt = 0, choice = null, frameErr = 0, loopOn = true, readInput = () => input.read();
  const testing = Q.get('test') === '1', seen = [];
  const prev = {}, pose = {}, crew = [], mates = [], focus = { x: 0, y: 0, z: 0 }, peers = [], actorPose = [];
  const modes = F.modes.map((m) => m.meta), routeInfo = routes.map((r) => ({ id: r.id, name: r.name, color: r.color, blurb: `${Math.round(r.length)} m, ${Math.round(r.drop)} m down` }));
  const input = F.createInput({ win, doc, root, isTouch, onPause: () => pause() });
  const hud = F.createHud({ doc, root });
  const menu = F.createMenu({ doc, root, modes, routes: routeInfo, audio, onStart: (c) => { audio.unlock(); start(c); }, onResume: () => resume(), onRestart: () => start(choice), onQuit: () => title() });
  const SMOOTH = ['x', 'y', 'z', 'air', 'lean', 'pitch', 'speed', 'vx', 'vz', 'crouch', 'tuck', 'carve'], TURNS = ['h', 'yaw', 'slide', 'spin', 'flip', 'kick']; // TURNS: angles and phases that wrap or restart
  const keep = (s, prev) => { for (const k of SMOOTH) prev[k] = s[k]; for (const k of TURNS) prev[k] = s[k]; };
  /* a body between two ticks */
  const between = (s, a, prev, pose) => {
    Object.assign(pose, s); const dx = s.x - prev.x, dz = s.z - prev.z; if (dx * dx + dz * dz > 25) return pose; // respawned: do not sweep across the map
    for (const k of SMOOTH) if (typeof s[k] === 'number') pose[k] = prev[k] + (s[k] - prev[k]) * a;
    for (const k of TURNS) {
      if (typeof s[k] !== 'number' || typeof prev[k] !== 'number') continue;
      let d = s[k] - prev[k]; if (k === 'h' || k === 'yaw') d -= Math.PI * 2 * Math.round(d / (Math.PI * 2));
      if (Math.abs(d) < 0.6) pose[k] = prev[k] + d * a; // a bigger step is a restart, not motion
    }
    return pose;
  };
  const keepAll = () => { const g = game.mode; keep(g.body.s, prev); g.actors.forEach((p, i) => keep(p, (crew[i] || (crew[i] = { prev: {}, pose: {} })).prev)); };
  const tick = () => {
    keepAll(); const i = cleanInput(readInput()); log.rec.push(i); game.step(i);
  };
  const ticker = createTicker(tick);
  /* multiplayer, only when the page is opened with ?online=1 (served by the relay) or ?online=ws://host:port/relay. Without an answer the game stays single player. */
  let online = null; const ROUTE = (id) => (routes.find((r) => r.id === id) || {}).name || '';
  if (Q.has('online')) {
    say('Joining the others'); const { join, relayUrl } = await import('./net/online.js');
    online = await optional(join({ url: relayUrl(Q.get('online'), location), F, data, world, weatherId, name: Q.get('name') || '', onToast: (t) => hud.toast(t), onReset: () => { if (phase !== 'play' && phase !== 'pause') return; const was = phase; start(choice); if (was === 'pause') pause(); },
      onResult: (r) => hud.toast(r.checked ? `${r.name}: ${r.score.toLocaleString('en-US')} on ${ROUTE(r.route)}` : `Run not confirmed: ${r.why}`) }));
  }

  function start(c) {
    const m = F.modes.find((x) => x.meta.id === c.modeId) || F.modes[0], route = routes.find((r) => r.id === c.routeId) || routes[0];
    if (game) game.dispose(); if (tview) tview.dispose(); choice = { modeId: m.meta.id, routeId: route.id };
    if (online) game = online.start({ mode: m, route }); else {
    const seed = c.seed !== undefined ? c.seed >>> 0 : Q.has('seed') ? Number(Q.get('seed')) >>> 0 : (Math.random() * 4294967296) >>> 0;
    const session = makeSession({ seed, epochMs: Date.now(), worldId: data.worldId, weatherId, density: Math.min(3, Math.max(0, Number(Q.get('density') ?? m.meta.density ?? 2) | 0)), todStartMin: Q.has('tod') ? Number(Q.get('tod')) : 1290 });
    const parts = { world, graph: data.graph, session, net: createLoopback() };
    parts.traffic = F.createTraffic({ graph: data.graph, session, world, routes: data.routes }); parts.npc = F.createNpc({ graph: data.graph, session, world, traffic: parts.traffic, routes: data.routes });
    parts.createBody = F.createBody; parts.createScore = F.createScore;
    game = createGame({ parts, mode: m, route }); }
    if (fx.setRun) fx.setRun({ route, groundAt });
    log.rec = createInputLog(); tview = F.createTrafficView({ THREE, scene, traffic: game.parts.traffic, entities, quality });
    seen.length = 0; keepAll(); cam.setMode(Q.get('cam') || m.meta.camera || 'chase'); cam.reset(game.mode.body.s); input.reset(); finishAt = 0; resume();
  }
  function resume() { if (!game) return; phase = 'play'; menu.hide(); hud.show(true); input.show(true, game.mode.body.kind); audio.resume(); ticker.reset(); last = 0; }
  function pause() { if (phase !== 'play') return; phase = 'pause'; input.show(false); input.reset(); audio.suspend(); menu.showPause(); }
  function title() { if (fx.setRun) fx.setRun(null); phase = 'title'; input.show(false); hud.show(false); audio.suspend(); menu.showTitle(); }
  function finish() { phase = 'finish'; input.show(false); audio.suspend(); menu.showFinish(game.mode.result); }
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) pause(); });

  // @sec: frame
  const vehicle = (p) => p.kind === 'bus' || p.kind === 'car';
  const mark = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.4, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0x5ef2ff, toneMapped: false })); mark.visible = false; scene.add(mark); // over the player in the pack view
  const CREW = 14, m2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2; // the pack view keeps only skaters this near in the picture, so one straggler does not pull it far back
  const drawOne = (p) => (vehicle(p) ? entities.vehicle(p) : entities.skater(p));
  const orbit = { x: routes[0].start.x, z: routes[0].start.z, h: routes[0].start.h, speed: 0, air: 0, vx: 0, vz: 0, y: groundAt(routes[0].start.x, routes[0].start.z), state: 0 };
  function frame(now) {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60; last = now;
    const live = phase === 'play' || phase === 'finish', rate = online ? online.pump(live) : 1; // rate: a touch faster or slower to stay with the others
    if (live) { alpha = ticker.advance(dt * 1000 * rate); pump(); }
    draw(phase === 'pause' ? 0 : dt, now / 1000); // paused: the picture holds still
  }
  /* hand local events to HUD, sound and effects, and open the finish panel a second after the run ends */
  function pump() {
    const s = game.mode.body.s;
    for (const e of game.takeEvents()) { hud.event(e.type, e.a, e.b); audio.event(e.type, e.a, e.b);
      if (fx.event) fx.event(e.type, e.a, e.b, s); if (testing && seen.length < 20000) seen.push([e.tick, e.type, e.a, e.b]); }
    if (game.mode.done && phase === 'play') { if (!finishAt) finishAt = game.tick + TICK_HZ; else if (game.tick >= finishAt) finish(); }
  }
  function draw(dt, t) {
    entities.begin(); let s = orbit, wet = 0, minute = 1290;
    if (game) {
      const g = game.mode; s = between(g.body.s, alpha, prev, pose); s.kind = g.body.kind || s.kind; minute = minuteAt(game.parts.session, game.tick);
      const a10 = Math.min(1, (((game.tick + SLOW_EVERY - 1) % SLOW_EVERY) + alpha) / SLOW_EVERY); // tick was already advanced; traffic last moved on the tick before this one or up to 5 earlier
      focus.x = s.x; focus.z = s.z; focus.y = drawY(s.y, s.air);
      if (!(s.safeT > 0 && g.status.timeMs !== 0 && (t * 6 | 0) % 2)) drawOne(s); // blinks while cars pass through after a fall
      mates.length = 0; g.actors.forEach((p, i) => { const c = crew[i], o = c ? between(p, alpha, c.prev, c.pose) : p; drawOne(o); if (m2(o, s) < CREW * CREW) mates.push(o); });
      const { npc, net } = game.parts; for (let i = 0; i < npc.n; i++) { const o = actorPose[i] || (actorPose[i] = {}); npc.view(i, a10, o); if ((o.x - s.x) ** 2 + (o.z - s.z) ** 2 < 90000) entities.skater(o); }
      mark.visible = cam.mode === 'pack'; mark.position.set(s.x, focus.y + 2.3 * ENTITY_SCALE, s.z); mark.scale.setScalar(ENTITY_SCALE);
      net.peers(game.tick, peers); for (const p of peers) drawOne(p);
      tview.update(focus, a10, dt); gateView.update(g.gates || null, focus, t);
      wet = world.surface(s.x, s.z, 0, 0, groundAt.o).wet || 0; s.wet = wet;
      cam.update(s, dt, { others: cam.mode === 'pack' ? mates : g.actors }); if (phase === 'play') { hud.update(g.status); audio.update(s, g.status, game.parts.traffic); }
    } else { focus.x = s.x; focus.z = s.z; focus.y = drawY(s.y); cam.update(s, dt, { others: [] }); }
    entities.end(dt);
    sky.setTime(Date.UTC(2026, 9, 1, 7) + minute * 60000); sky.update(); city.update(focus, t); roads.update(focus, game ? world.minute : 0); fx.update(focus, dt, wet);
    if (fx.render) fx.render(); else if (sky.render) sky.render(renderer, scene, camera); else renderer.render(scene, camera);
  }
  const loop = (now) => { try { frame(now); frameErr = 0; } catch (e) { if (frameErr++ < 3) console.error(e); if (frameErr > 60) { fail(e); return; } } if (loopOn) requestAnimationFrame(loop); };

  cam.setMode(Q.get('cam') || 'chase'); cam.reset(orbit);
  $('load').hidden = true; title();
  if (Q.has('mode')) start({ modeId: Q.get('mode'), routeId: Q.get('route') });
  // @sec: test hook (?test=1): lets tools/game/playtest step the same tick as normal play
  if (testing) {
    let forced = null, auto = true;
    readInput = () => forced || input.read();
    window.__game = {
      ready: true, online, from: F.from, renderer, camera, scene, world, routes, session: null, events: seen,
      state: () => (phase === 'play' ? 'run' : phase), start, pause, resume,
      get body() { return game && game.mode.body; }, get score() { return game && game.mode.score; }, get status() { return game && game.mode.status; }, get result() { return game && game.mode.result; },
      get route() { return game && game.route; }, get tick() { return game ? game.tick : 0; }, get game() { return game; },
      setInput(i) { forced = i; }, stepTicks(n) { for (let k = 0; k < n && game; k++) tick(); alpha = 1; pump(); }, render() { draw(1 / 60, performance.now() / 1000); },
      autoLoop(v) { if (v && !auto) { auto = true; last = 0; requestAnimationFrame(loop); } else auto = v; loopOn = v; },
      log: () => game && { session: game.parts.session, mode: choice.modeId, route: choice.routeId, runs: Array.from(log.rec.runs), hash: game.hash() },
    };
    Object.defineProperty(window.__game, 'session', { get: () => game && game.parts.session });
  }
  window.__ready = true; requestAnimationFrame(loop);
}
function fail(e) { console.error(e); $('load').hidden = false; $('load').classList.add('bad'); say('The game could not start. Reload to try again.'); $('loaderr').textContent = String((e && e.message) || e); }
boot().catch(fail);
