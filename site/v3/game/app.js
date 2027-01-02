/* The game as a part another page can hold: game.html (main.js) and the weather app's city view both start it from here. Importing this file starts nothing.
     const app = await createGameApp({ renderer, canvas, root, base, quality, onExit, ... });
     app.start({ modeId, routeId | route, seed, activity, goal, street }); modeId 'roam' is the open world: with activity, the id of one in world/activities.js, that begins at once, on `route` if given, and ends back in the street.
     every frame: app.frame(now); then app.stop(), later app.dispose().
   goal, for 'roam': the `place` of an activity to be guided to ('' for none; left out, the last one stays). street: this game was picked from the open world and ends back in it.
   It never asks for frames itself. Whatever is passed in (renderer, F, data, world, buildings, meta, session) is used as it is and never freed here; what is left out is loaded or made.
   Rendering reads the simulation and never writes it. */
import { padNav } from '../ui/padnav.js';
import { earlyTraffic } from './render/traffic.js';
import * as THREE from 'three';
import { loadParts } from './wire.js';
import { createGame } from './core/game.js';
import { makeSession } from './core/session.js';
import { makeRoute } from './core/routes.js';
import { createTicker, minuteAt } from './core/clock.js';
import { createInputLog, cleanInput } from './core/inputlog.js';
import { createParking, PARKED_ID } from './world/parking.js';
import { shortName } from './world/activities.js';
import { endZones, inEndZone, offRoad, stranded, wayHome, STRANDED } from './world/endzone.js';
import { plantLevel, readyLevel } from './world/level.js';
import { createEdgeView } from './render/edge.js';
import { createSigns } from './world/signs.js';
import { createPowerView } from './render/power.js';
import { createFenceView } from './render/fence.js';
import { createCourseView } from './render/course.js';
import { createMessage, driveHint, OFF, STUCK, FREED, SAVED } from './ui/message.js';
import { createRideLog, physicsId } from './core/ride.js';
import { STEER } from './open/me.js';
import { wornOf, TOGETHER } from './open/gear.js';
import { createPartner, wayAt } from './partner/index.js';
import { createFileSaver } from './ui/savefile.js';
import { createReel } from './core/clip.js';
import { createRideReel } from './core/reel.js';
import { sliceOf } from './open/slice.js';
import { createFinger } from './core/why.js';
import { createCinema } from './open/cinema.js';
import { createClipStore } from './ui/clipstore.js';
import { clock as clipTime } from './ui/clip.js';
import { BTN, SLOW_EVERY, TICK_HZ } from './core/const.js';
import { createLoopback } from './net/loopback.js';
import { join, relayUrl } from './net/online.js';
import { PEER_ID } from './net/client.js';
import { cleanName, MAX_NAME } from './net/protocol.js';
import { createNameTags } from './ui/nametags.js';
import { createMates } from './ui/mates.js';
import { createCitySession } from './net/city.js';
import { createSwitch } from './net/switch.js';
import { SERVER, levelUrl, cityUrl } from './net/server.js';
import { createCrew } from './open/crew.js';
import { loadPlaces, placeFor } from './net/places.js';
import { createMatch } from './open/match.js';
import { createStreet } from './open/street.js';
import { spotRoute } from './modes/roam.js';
import { NIGHT, weatherIdOf, wetOf } from './net/night.js'; // the fog night the streets are wet from: real wetness for both districts
import { localMinute } from './render/sky.js';
import { ephemeris } from '../sky.js';
import { createBend } from './render/bend.js';
import { createGateView } from './render/gates.js';
import { createTrips } from '../city/arrive.js';
import { createCrowd, CROWD } from './npc/crowd.js';
import { createHilltop, CROWDS } from './open/hilltop.js';
import { createOutlook } from './open/outlook.js';
import { weatherAt } from './open/mapframe.js';
import { createCrowdView } from './render/crowd.js';
import { createLead } from './open/lead.js';
import { createLeadView } from './render/lead.js';
import { createLeadHud, leadWords } from './ui/lead.js';
import { createLessons, LESSONS, NEW_LESSONS, REAL_LESSONS } from './ui/lessons.js';
import { createPractise } from './ui/practise.js';
import { createHero } from './render/hero.js';
import { drawY, VIEW_EX, ENTITY_SCALE, setViewEx } from './render/scale.js';
import { createSpeedBlur, RIDERS, SHAKE } from './render/feel.js';
import { createWardrobe } from './open/wardrobe.js';
import { MENU_ICONS } from '../icons.js';
import { createWearIcon, wearState } from './ui/wear.js';
import { createRate } from './ui/rate.js';
import { createRewind } from './open/rewind.js';
import { createSim2Hud } from './ui/sim2_hud.js';
import { isSafeTrackId, CREDITS, isOnline } from './tracks/registry.js';
import { createRenderer, engine } from '../gpu/index.js';
import { long, height } from './core/units.js';

const FIRST_HILL = 'potrero'; // short, and rolls from top to bottom without a push, so the best first run
const ASK_NAME = 5; // seconds of riding online without a name before one is asked for
const ALOFT_MS = 20 * 60000; // on the map this long without coming down leaves it too: a forgotten page must not use up the server
const MAP_MS = 8000; // the map of a level may take this long to arrive; after that its button offers to try again
const ABOVE_MS = 20000; // the same on the way down from the Overworld, where a page of its own comes instead
const AWAY_MS = 60000; // a page hidden this long leaves the online city, and joins again when it is back
const STRAY = 12; // in the open world nobody is called back to a run they left longer ago than this (s), until they ride onto it again
const MAP_WORD = `${MENU_ICONS.map}<span>Map</span>`;
const BIG = { car: { far: 9, high: 2.6 }, bus: { far: 17, high: 4.2 } }; // where the camera stands off while paused (render/hero.js)
const SAME = ['run', 'car', 'bus_line', 'bus_crazy']; // played alike alone and with friends, so a best is a best
const HILL_MODES = ['run', 'race', 'group', 'film_friend']; // skated from top to bottom, so going again means a bus ride
const optional = (p) => p.catch((e) => { console.warn('game:', e.message); return null; });

/// options, all optional unless marked:
///   canvas (needed without renderer), renderer, render(scene, camera): draws a frame in place of renderer.render
///   scene, camera: draw into another page's scene through its camera. That page then owns sky, city, streets and size, and draws after frame()
///   root: element for the menus and controls. base: URL of site/v3/. quality: 'low' | 'med' | 'high'. say(text): loading progress
///   F (wire.js loadParts), data (loadWorld), world (createWorld), buildings (ArrayBuffer), meta: already loaded parts
///   session: a running city with start({ mode, route }) -> game and pump(active) -> rate, like net/online.js. Without it each start makes its own
///   sky: { epochMs(), fogAt(x, z) -> 0..1 }: time of the sky and fog from outside. onExit(): "Main menu" leaves the game instead of showing its title
///   sharp(ratio): draw this many pixels for one of the page while a video is made, 0 = as usual again; only for a renderer that was passed in
///   setup.aloft: a level has a map of its own to fly around on (open/aloft.js). setup.oneMap: with San Francisco's map screen around it (open/mapframe.js), and Map at the upper right of the street.
///   setup.outward(): the way out to the Overworld is flown (../overworld_drop.js): it calls out(), and the game goes on until its page is closed.
///   others(on, byItself) -> bool: the page can open again in the city that has online play (true), or in its own (false); for a page whose own city has none (data.solo)
///   setup: { real, stub, district, cam, seed, density, tod, online, name, events, poses, clipCam, newSkater, crowds, parking, company } (what game.html takes from its address). friends: riding with friends, open/crew.js. crowds: see npc/crowd.js. poses: every key frame of the skaters (render/frames.js). cloth: the clothes are cloth (render/garments.js), also F.cloth for the skater page. fastCam: the follow cam and blur of render/feel.js. outlook: weather and hour of a level can be chosen (open/outlook.js). clipCam: the Camera button and the views on the clip screen, and your own rides among the clips. classic: the title is the list of modes, for tests
export async function createGameApp(options) {
  const undo = []; // frees everything made here, newest first
  const dispose = () => { while (undo.length) undo.pop()(); };
  try { return await build(options, undo, dispose); } catch (e) { dispose(); throw e; }
}

async function build({ renderer, canvas, render, root = document.body, scene: hostScene = null, camera: hostCamera = null, base = new URL('../', import.meta.url).href, quality = 'med', say = () => {}, F, data, world, buildings, meta, session: host = null, sky: outside = {}, onExit = null, notes = null, sharp = null, others = null, graphics = null, setup = {} }, undo, dispose) {
  const win = window, doc = document, isTouch = matchMedia('(pointer: coarse)').matches, ownRenderer = !renderer;
  const own = (part, free = 'dispose') => { undo.push(() => part[free]()); return part; };
  const on = (target, type, f) => { target.addEventListener(type, f); undo.push(() => target.removeEventListener(type, f)); };
  const road = await setup.road; if (road) own(road, 'end'); // the files of a level that are on the device (../held.js)
  const getData = async (path, as) => { const held = await road?.read(path); if (held) return as === 'json' ? JSON.parse(new TextDecoder().decode(held)) : held; const r = await fetch(new URL(path, base)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r[as](); };

  const fetchData = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); };

  // @sec: loading
  if (!F) F = await loadParts({ real: setup.real, stub: setup.stub, newSkater: setup.newSkater, sim2: !!setup.sim2, falls: !!setup.falls });
  say('Loading the streets');
  const ownWorld = !world, realCity = F.from.city === 'real';
  const trackDir = isSafeTrackId(setup.track) ? `game/tracks/${setup.track}/` : null;
  const metaPath = trackDir ? `${trackDir}meta.json` : 'data/meta.json';
  const bldPath = trackDir ? `${trackDir}buildings.bin` : 'data/buildings.bin';
  let night;
  const metaP = meta || optional(getData(metaPath, 'json')); if (trackDir) meta = await metaP;
  const levelOnline = trackDir && setup.friends && isOnline(meta); // can this level be ridden with others?
  const laserManifest = trackDir ? await optional(getData(`${trackDir}laser.json`, 'json')) : null;
  const trackLaser = laserManifest ? await optional(import('../city/laser.js').then((m) => m.loadTrackLaser((p) => getData(p, 'arrayBuffer'), laserManifest, trackDir))) : null; // only a level needs it
  const wantEx = Number.isFinite(setup.ex) ? setup.ex : (meta && Number.isFinite(meta.view_ex) ? meta.view_ex : 1.5);
  setViewEx(wantEx);
  const useLaserCity = !!(trackLaser && trackLaser.city);
  [data, meta, buildings, night] = await Promise.all([
    data || F.loadWorld({ base, ...(road ? { read: async (url) => await road.read(url) || fetchData(url) } : {}), drawn: true, ...(trackDir ? { dataDir: trackDir, buildings: bldPath } : {}), district: setup.district || 'all', onProgress: (f) => say(`Loading the streets ${Math.round(f * 100)}%`) }),
    metaP, buildings || (realCity && !hostScene && !useLaserCity ? optional(getData(bldPath, 'arrayBuffer')) : null),
    !ownWorld || F.stubRoutes || trackDir ? null : optional(getData(NIGHT.file, 'arrayBuffer')),
  ]);
  if (useLaserCity) data.walls = trackLaser.walls();
  if (trackDir) { data.dressing = meta && meta.dressing; if (!meta || !trackLaser) data.bare = true; } // what they say stops a rider (guard rails, houses, trees) is missing: another world than others have (buildLevel in server/relay/city.mjs goes by the same)
  if (trackDir && ownWorld && !F.stubRoutes) ({ F, world } = readyLevel(F, data)); // the relay makes the same level (server/relay/city.mjs)
  else if (ownWorld) { world = F.createWorld(data); if (setup.parking) { world.endZones = endZones(world, data.routes); createParking(world, data.routes, null, world.endZones); data.worldId += PARKED_ID; data.solo = true; } }
  if (meta && meta.biome) world.biome = meta.biome; if (meta && meta.near_color) world.leafHue = meta.near_color.brush;
  if (trackLaser && laserManifest.trees) {
    world.greens = true;
    world.trees = await optional(trackLaser.trees(world)); const own = !!world.hard && !!laserManifest.stand, stand = world.trees && world.trees.stand; if (own) { const t = plantLevel(world, data, stand, !stand); if (t) world.trees.stand = t; }
  }
  const routes = (F.stubRoutes || data.routes).map(makeRoute);
  routes.sort((a, b) => (b.id === FIRST_HILL) - (a.id === FIRST_HILL)); // the rest keep their order
  const weatherId = weatherIdOf(night);
  if (night) world.setWet(wetOf(night));
  say('Building the city');

  // @sec: renderer and scene
  if (ownRenderer) renderer = own(await createRenderer(THREE, { canvas, antialias: quality !== 'low', powerPreference: 'high-performance' }));
  const farPlane = meta && meta.vista ? 58000 : (meta && meta.nx && meta.cell_m ? Math.max(12000, Math.hypot(meta.nx * meta.cell_m, (meta.ny || meta.nx) * meta.cell_m) * 1.6) : 12000);
  const scene = hostScene || new THREE.Scene(), camera = hostCamera || new THREE.PerspectiveCamera(60, 1, 0.3, farPlane), size = new THREE.Vector2();
  /* our own renderer fills the window; a renderer that was passed in is sized by its owner, and only the camera follows */
  const resize = () => {
    if (hostCamera) return;
    if (ownRenderer) { renderer.setPixelRatio(win.__seat?.ratio() ?? Math.min(devicePixelRatio, quality === 'low' ? 1.25 : quality === 'med' ? 1.5 : 2)); renderer.setSize(innerWidth, innerHeight, false); } // __seat: one of several views on one screen (party.js)
    renderer.getSize(size); camera.aspect = size.x / Math.max(1, size.y); camera.updateProjectionMatrix();
  };
  resize(); if (ownRenderer) on(win, 'resize', resize);
  if (meta && meta.dressing && meta.dressing.sidewalks === false) world.kerbs = false;
  if (data.signs) try { createSigns(world, data.signs); } catch (e) { console.warn('signs left out:', e); } // stop signs and traffic lights of a level, only for the eye; render/city.js draws them as in the city
  const groundAt = (x, z, y) => world.surface(x, z, 0, 0, groundAt.o, y).y; groundAt.o = {}; groundAt.rough = !!world.pave; // a road with dirt or bad pavement on it
  const roofAt = world.roofAt ? (x, z) => world.roofAt(x, z) * VIEW_EX : undefined;
  const sky = own(F.createSky({ THREE, scene, camera, renderer, starsUrl: new URL('stars.bin', base).href, quality, place: trackDir && meta && Number.isFinite(meta.lat) ? { lat: meta.lat, lon: meta.lon } : undefined, night: !!setup.night }));
  const clearAir = !!trackDir && !(meta && meta.dressing && meta.dressing.fog === 'sf');
  const isRedwoodTrack = !!(meta && meta.biome && meta.biome.under && meta.biome.under.style === 'redwood_forest');
  const trackFog = Number.isFinite(setup.fog) ? setup.fog : (meta && Number.isFinite(meta.fog) ? meta.fog : (clearAir ? (isRedwoodTrack ? 0.19 : 0.14) : undefined));
  const defaultTod = setup.tod ?? (clearAir ? (isRedwoodTrack ? 945 : 960) : 1290);
  if (clearAir) { sky.setClear?.(true); sky.setBright?.(true); }
  const NO_WALLS = new Uint32Array([0x31444c42, 0, 0, 0, 0, 0, 0]).buffer;
  const city = own(F.createCity({ THREE, scene, meta, world, assets: { buildings: useLaserCity ? NO_WALLS : buildings, terrain: null }, quality, base, trackDir, srcOf: await road?.pictures(), read: road?.read, rim: !!setup.aloft }));
  if (trackDir) await city.ready; // what stands on a level's ground goes down to the ground that is drawn (world.foot)
  let laserGroup = null;
  if (useLaserCity && !hostScene) {
    laserGroup = trackLaser.build({ THREE, far: true, warm: clearAir, tall: true, ground: world.foot });
    if (laserGroup) {
      laserGroup.scale.y = VIEW_EX;
      scene.add(laserGroup);
      undo.push(() => { scene.remove(laserGroup); });
    }
  }
  const roads = own(F.createRoads({ THREE, scene, graph: data.graph, world, quality, base, dressing: (meta && meta.dressing) || {} }));
  const edgeView = world.edge ? own(createEdgeView({ THREE, scene, world })) : null; // curbs, marker posts and turnouts of a level
  if (data.power) own(createPowerView({ THREE, scene, world, file: data.power })); // its high-voltage lines
  let fenceView = null; try { if (data.fences) fenceView = own(createFenceView({ THREE, scene, world, file: data.fences })); } catch (e) { console.warn('fences left out:', e); } // its fences and gates; a damaged file never keeps a level from opening
  const courseView = setup.course && data.course ? own(createCourseView({ THREE, scene, world, load: async () => { const r = await fetch(new URL(data.course, base)); if (!r.ok) throw new Error(`${data.course}: ${r.status}`); return r.json(); } })) : null; // bales, water walls and lines of a skate event
  if (hostCamera) own(earlyTraffic({ THREE, scene })); // the map is up already, and nobody waits
  const fx = own(F.createFx({ THREE, scene, camera, renderer, quality }));
  if (Number.isFinite(trackFog) && fx.setFog) fx.setFog(trackFog);
  const entities = own(F.createEntities({ THREE, scene, groundAt, morePoses: !!setup.poses, strangers: !!setup.strangers, fabric: F.cloth ??= !!setup.cloth })), gateView = own(createGateView({ THREE, scene, groundAt })), trips = trackDir && setup.aloft && !hostCamera ? createTrips({ THREE, camera, heightAt: (x, z) => groundAt(x, z) * VIEW_EX }) : null, cam = (trips ? trips.wrap(F.createChaseCamera) : F.createChaseCamera)({ THREE, camera, groundAt, roofAt, bendAt: setup.fastCam ? createBend(world) : null });
  let roadAir = null; if (renderer.gpu?.name === 'webgpu' && /[?&]air=1(&|$)/.test(location.search)) try { roadAir = own((await import('../gpu/air.js')).createAir({ THREE, renderer, scene, camera, groundAt, drawY, up: VIEW_EX, always: true })); roadAir.watch(entities); } catch (e) { console.warn('moving fog left out:', e); } // gpu=1&air=1: low fog that people and cars push around, a trial
  await Promise.all([sky, city, roads, fx, entities].map((p) => p.ready));
  /* the weather and the hour the player chose for a level (open/outlook.js) */
  const madeUp = trackDir && setup.outlook ? await optional(import('../clouds/madeup.js')) : null;
  const skyOf = (day, place, ends = routes.map((r) => [groundAt(r.start.x, r.start.z), groundAt(r.end.x, r.end.z)])) => madeUp.madeUp(day, { ...place, sea: madeUp.seaTop(Math.max(...ends.map((q) => q[0])), Math.min(...ends.map((q) => q[1]))) });
  const outlook = madeUp ? createOutlook({ beta: !!setup.storm, storage: (() => { try { return win.localStorage; } catch { return null; } })(), go: { get clouds() { return clouds; }, sky: (day) => skyOf(day, clouds.place), sunAt: (ms) => ephemeris(ms, meta && Number.isFinite(meta.lat) ? meta : undefined).sun.alt, rain: (w) => { fx.setWeather?.(w); entities.setAir?.(w); }, changed: () => game && runFog(roaming() ? nearestRun(game.mode.body.s) : choice.route) } }) : null;
  const roadFog = () => outlook?.fog ?? trackFog;
  /* a level outside the city has the app's own clouds, made from the forecast for the place, and the time it is there now */
  const clouds = trackDir && !render && meta && Number.isFinite(meta.lat) ? await optional(import('../clouds/anywhere.js').then((m) => m.createPlaceClouds({ THREE, renderer, scene, camera, EX: VIEW_EX, isTouch, meta, hiDist: !!setup.hiDist, first: outlook?.day ? (place) => skyOf(outlook.day, place) : null }))) : null; if (clouds) own(clouds); outlook?.begun();
  const levelTime = () => clouds?.at || outlook?.ms || Date.now() + (setup.tod === undefined ? 0 : (setup.tod - localMinute(Date.now())) * 60000);

  const newSkater = !!F.createPlayerBody, address = data.solo || (trackDir && !levelOnline) ? null : setup.online ? relayUrl(setup.online, location) : SERVER, server = address && trackDir ? levelUrl(address, setup.track) : cityUrl(address, setup.place); // a level has sessions of its own, on beta's server only for now; online play: net/switch.js

  // @sec: game state. phase: idle (not showing), title, play, pause, finish, clip (watching what was filmed), rewind (going back in time, open/rewind.js), above (on the map of a level)
  const unseen = setup.unseen || (() => false);
  const audio = own(F.createAudio({ win, unseen }), 'destroy'), log = { rec: null }, rides = createRideLog(), changed = rides.changed.bind(rides), saveFile = createFileSaver({ win, doc }), sliceFile = createFileSaver({ win, doc, what: 'Slice' });
  let city1 = null; // the running city of a single player in the open world
  rides.changed = (...a) => { rewind?.past.changed(); return changed(...a); }; // it can't be ridden again across a change either
  let rewind = null, turned = 0, away = 0, game = null, tview = null, phase = 'idle', last = 0, alpha = 0, finishAt = 0, choice = null, readInput = () => input.read();
  let pals = []; // the pack of the run that just ended
  let headWas; // how high the player's head was drawn last (entities.headOf), for the camera
  const crowdSize = setup.crowd ?? CROWD[quality] ?? CROWD.med, crowdView = createCrowdView({ entities }); // skaters on the streets around you
  const seen = [], prev = {}, pose = {}, crew = [], mates = [], focus = { x: 0, y: 0, z: 0 }, peers = [], actorPose = [];
  if (!doc.querySelector('link[href$="game/ui/game.css"]')) { const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('game/ui/game.css', base).href; doc.head.append(l); undo.push(() => l.remove()); }
  const modes = F.modes.map((m) => m.meta), routeInfo = routes.map((r) => ({ id: r.id, name: r.name, color: r.color, get blurb() { return `${long(r.length)}, ${height(r.drop)} down`; } }));
  const finger = createFinger(); // for what is kept with your own ride
  const input = own(F.createInput({ win, doc, root, isTouch, slides: !!F.createPlayerBody, sim2: !!F.sim2, tidy: !!setup.tidy, pads: !!setup.pads, onHints: setup.tidy ? () => { lessons.setHints(false); noOffer(); input.offerHints(false); hud.toast('Hints are off. Settings turns them back on.'); } : null, onSecond: setup.split ? () => setTimeout(() => { if (phase === 'play') menu.showNotice('Two controllers', 'A view for each of you', 'Split screen', setup.split); }) : null, onPause: () => pause(), onExit: () => getOut(), onTouch: (...a) => { finger.touch(...a); if (a[0] > 2) return; rides.touch(...a); practise?.touch(...a); } }), 'destroy');
  const hud = own(F.createHud({ doc, root, tidy: !!setup.tidy }), 'destroy');
  /* the realistic skater's board, from the skater page. ?physics=1 shows his numbers */
  const worn = () => { if (street.me.garage?.wear(game?.mode?.body?.wear)) street.me.save(); }; // his wheels as far as he has worn them, kept with his board
  const setBoard = () => { const b = game?.mode?.body; if (!F.sim2 || !b?.setPreset) return; worn(); const was = b.boardKey, { preset, own } = street.me.setup; b.setPreset(setup.preset || preset, setup.preset ? null : own); if (b.boardKey !== was) rides.changed(); };
  const sim2Hud = F.sim2 && new URLSearchParams(location.search).has('physics') ? own(createSim2Hud({ doc, root }), 'destroy') : null;
  const store = (() => { try { return win.localStorage; } catch { return null; } })(), lessons = own(createLessons({ doc, root, storage: store, list: F.sim2 ? REAL_LESSONS : F.createPlayerBody ? NEW_LESSONS : LESSONS, lift: !!F.createPlayerBody, where: () => input.place?.() || null, onLearned: (q) => { if (isTrick(q)) offer = false; hud.toast(`★ ${q.name} learned`, 'good'); }, onDid: (q) => practise?.did(q) }), 'destroy');
  /* The hints can be turned off right there, under the speed, until that button has been tapped or a first trick learned (pushing, carving and the other basics are not one). Never with the hints off */
  const isTrick = (q) => q.cat !== 'basics';
  let offer = !!setup.tidy && !!store && !lessons.progress.list.some((q) => isTrick(q) && lessons.progress.done(q)); try { offer = offer && !store.getItem('deathfog.hideHintsTapped'); } catch { offer = false; }
  const noOffer = () => { offer = false; try { store.setItem('deathfog.hideHintsTapped', '1'); } catch { /* storage blocked: offered again next time */ } };
  const offerHints = () => {
    hud.hints = lessons.hints; // the drift coach keeps quiet with them
    if (unseen()) return;
    input.offerHints?.(offer && lessons.hints && !practise?.on && !game.mode.ride && (game.mode.body.kind || 'skater') === 'skater');
  };
  const practise = F.createPlayerBody ? own(createPractise({ doc, root, storage: store, where: () => input.place?.() || null, onBegin: (v) => backTo(v), onEnd: () => lessons.practise('', false), can: () => roaming() && !game.mode.ride }), 'destroy') : null;
  if (practise) lessons.practise('', false); // a pick is only for the practising it began, which does not outlast the page
  /* the name others see over your head online. ?name= sets it for this visit */
  const NAME_KEY = 'deathfog.name'; let myName = setup.name || ''; try { myName ||= store?.getItem(NAME_KEY) || ''; } catch { /* blocked */ }
  myName = cleanName(myName, '');
  const ONLINE = !!server || !!(data.solo && SERVER && others); // others can be met from this page, if only by opening it again in the city that has them
  const placeName = trackDir ? String(meta?.name || data.run?.name || '').replace(/\s*\(.*?\)\s*$/, '') || 'This road' : 'San Francisco';
  const nickname = { max: MAX_NAME, get: () => myName, set: (v) => { const n = cleanName(v, ''); if (n !== myName) { myName = n; try { store?.setItem(NAME_KEY, n); } catch { /* blocked */ } shared.session?.net.rename(n); } return n; } };
  const tags = own(createNameTags({ doc, root, camera, canvas: renderer.domElement }), 'destroy');
  const PEOPLE = 'deathfog.people', people = setup.strangers && entities.strangers ? { on: () => people.is, set(on) { people.is = on; entities.strangers(on); try { win.localStorage.setItem(PEOPLE, on ? 'lifelike' : 'simple'); } catch { /* not kept */ } } } : null; // Settings: Other skaters
  if (people) { let kept = null; try { kept = win.localStorage.getItem(PEOPLE); } catch { /* no storage */ } people.is = kept !== 'simple'; entities.strangers(people.is); }
  const fpsMeter = setup.tidy ? own(createRate({ doc, root, store: (() => { try { return win.localStorage; } catch { return null; } })() }), 'destroy') : null;
  const menu = own(F.createMenu({ doc, root, over: setup.over || root, modes, routes: routeInfo, audio, input, newSkater, real: !!F.sim2, rewind: !!setup.rewind && newSkater, spots: !!setup.spots, nickname: ONLINE ? nickname : null, onHold: () => hold(), camera: setup.tidy ? { get: () => street.me.view, set: (k, v) => { street.me.setView(k, v); aimView(); }, reset: () => { street.me.resetView(); aimView(); }, follow: setup.fastCam ? { get: () => street.me.follow, set: (on) => { street.me.setFollow(on); cam.setFollow?.(on); } } : null, feel: setup.fastCam ? { get: () => street.me.feel, set: (k, v) => { street.me.setFeel(k, v); aimFeel(k); }, reset: () => { street.me.resetFeel(); aimFeel(); } } : null } : null, graphics: setup.tidy ? graphics : null, engine: setup.tidy ? engine : null, rides: () => phase !== 'idle' && phase !== 'above', fps: fpsMeter, people, bench: setup.bench || null, lessons, onPractise: practise ? (q) => { spot = null; practise.begin(q); } : null, onResume: () => resume(), onSaveRide: (back) => saveRide(back), onRideFile: setup.clipCam && setup.report ? () => rideFile() : null, clips: { count: () => clips.length || +!!setup.clipCam, show: (back) => showClips(back) }, online: server ? { label: () => shared.label(), on: () => shared.wanted && shared.state !== 'failed', toggle: () => { if (others && shared.wanted && others(false)) return; shared.toggle(); } }
    : data.solo && SERVER && others ? { label: () => 'off', on: () => false, toggle: () => { hud.toast('Opening the city that has online play.'); others(true); } } : null, steering: { get: () => street.me.board.steer, set: (v) => { street.me.setBoard({ steer: v }); input.setDeck(v); rides.changed({ steer: v }); }, range: STEER }, stance: () => street.me.stance, onRestart: () => again(), onQuit: () => quit() }), 'destroy');
  /* friends online (open/crew.js). Where this page's city has no online play, going online opens it in the one that has */
  let levels = null;
  const crewUp = setup.friends && ONLINE ? createCrew({ win, menu, hud, world, last: () => matchUp?.last || '', event: () => matchUp?.open || null, link: typeof setup.friends === 'string' ? setup.friends : null, go: { paused: () => phase === 'pause', net: () => shared.session?.net || null, base: () => location.href, place: trackDir ? meta?.name || 'this road' : '', online: (byItself) => { if (!server) { if (!others(true, byItself)) hud.toast('A part of the city did not load, so you ride alone. Pause and tap Online to try again.', 'bad'); } else if (!shared.wanted || shared.state === 'failed' || shared.state === 'spent') shared.toggle(); else shared.open(); }, ready: () => phase === 'play' && roaming() && !game.mode.ride && !practise?.on, to: (q) => moveTo(q),
    travel: setup.travel ? { here: setup.track || 'sf', places: () => (levels ||= loadPlaces(location.href).catch((e) => { levels = null; throw e; })), open: (id, code) => { if (roaming()) street.save(); top.location.href = placeFor(id, code, location.href); } } : null } }) : null;
  const mateView = crewUp ? own(createMates({ doc, root, camera, canvas: renderer.domElement, groundAt, onGo: (id) => crewUp.goTo(id), onCall: () => crewUp.regroup() }), 'destroy') : null;
  /* any event together with them (open/match.js) */
  const matchUp = crewUp ? createMatch({ menu, hud, world, routes, title: (id) => F.modes.find((m) => m.meta.id === id)?.meta.name || 'Event', go: { net: () => shared.session?.net || null, names: (id) => shared.session?.net.names.get(id) || 'Your friend', free: () => (phase === 'play' || phase === 'pause') && !(wardrobe && wardrobe.on) && !!shared.session, mode: () => game && game.mode, tick: () => game.tick,
    start: (c) => { practise?.stop(); start({ ...c, street: true }); }, ride: (r) => { if (!roaming() || game.mode.ride) start({ modeId: 'roam', route: spotRoute(r.end.x, r.end.z, 0) }); else if (phase === 'pause') resume(); if (game.mode.board(game.parts.traffic.lines.findIndex((l) => l.id === r.id))) rides.changed(); } } }) : null;
  // @sec: hilltop: how much is going on on the road, chosen at the top of a run
  const hilltop = createHilltop({ storage: store, menu, outlook, city: !trackDir, go: { parts: () => game && game.parts, at: () => game.mode.body.s, hold: () => hold(), resume: () => resume(), changed: () => rides.changed(), shared: () => { const o = shared.session; return o && using === o ? { id: o.session?.seed, alone: !o.net.names.size, cars: (n) => o.cars(n) } : null; }, company: () => !!trackDir && !!partner && !game.parts.net.online } });
  const lead = createLead({ world, named: !trackDir }), leadView = own(createLeadView({ THREE, scene, camera, pixels: () => innerHeight })), leadHud = own(createLeadHud({ doc, root }), 'destroy');
  const again = () => { if (goingUp()) toTop(); else start(choice); }, quit = () => { if (choice && choice.street) { resume(); getOut(); } else leave(); }, quitLabel = () => (!choice.street ? (onExit ? exitLabel : 'Main menu') : modes.find((m) => m.id === choice.modeId)?.kind === 'skater' ? 'Quit' : 'Get out');
  const roaming = () => !!game && game.modeId === 'roam', goingUp = () => !!game && (choice.modeId === 'drive_up' || choice.modeId === 'ride_along');
  const message = own(createMessage({ doc, root, win, onReset: () => input.respawn?.(), may: () => choice.modeId !== 'ride_along', touch: () => !!input.schemes() }), 'destroy');
  /* what is wrong, if anything: off the road of a level with nothing to put you back, or a vehicle on the gas that goes nowhere */
  let gas = 0; const at0 = { x: 0, z: 0 }, RESCUED = new Set(['car', 'bus_line', 'bus_crazy', 'drive_up']), still = { x: 0, z: 0, t: 0, tried: false };
  const saved = (s) => { const g = game.mode; return !!trackDir && !g.done && !g.ride && !g.aboard && (g.body.kind || 'skater') === 'skater' && !inEndZone(world.endZones, s.x, s.z, choice.routeId); }; // a skater of a level who may be put back on the road
  const warning = (s) => {
    const g = game.mode, kind = g.body.kind || 'skater'; if (g.done || menu.passing || g.ride || g.aboard) return null;
    if (kind !== 'skater') { const moved = (s.x - at0.x) ** 2 + (s.z - at0.z) ** 2 > 1; if (moved || Math.abs(gas) < 40 || (!g.status.timeMs && !goingUp())) { at0.x = s.x; at0.z = s.z; if (!goingUp()) return null; } else return RESCUED.has(game.modeId) ? FREED : STUCK; }
    if ((still.tried && still.t > STRANDED.say * TICK_HZ) || still.off > (STRANDED.long - STRANDED.say) * TICK_HZ) return SAVED;
    return trackDir && (kind === 'skater' || goingUp()) && !inEndZone(world.endZones, s.x, s.z, choice.routeId) && offRoad(world, s.x, s.z, s.y) > 0 ? OFF : null;
  };
  const exitLabel = setup.from === 'overworld' ? 'Overworld' : 'Map';
  const street = own(createStreet({ THREE, scene, entities, menu, hud, audio, doc, root, world, routes, modes, go: {
    roam: (q) => start({ modeId: 'roam', route: spotRoute(q.x, q.z, q.h) }), play: (a) => start({ modeId: a.modeId, route: a.route, street: true }),
    /* what one is on instead of skating freely, for the pause screen (ui/pause.js) */
    event: () => { if (roaming()) return null; const kind = modes.find((m) => m.id === choice.modeId)?.kind || 'skater'; return { kind, name: modes.find((m) => m.id === choice.modeId)?.name || '', up: goingUp(), reset: choice.modeId !== 'ride_along', skater: !!setup.tidy && newSkater && !game.parts.net.online, quit: quitLabel(), again, leave: quit }; },
    split: setup.split || null, place: () => placeName, named: () => (ONLINE && nickname ? nickname.get() : ''), resume: () => resume(), hold: () => hold(), leave: () => leave(), up: trips ? (button) => goUp(button) : null, leaveLabel: onExit ? exitLabel : 'Main menu', away: !!trackDir, real: !!F.sim2, fast: !!setup.fastCam, top: trackDir ? () => toTop() : null, run: (r) => { if (r) run = r; return run; }, update: () => update, trip: () => (goingUp() && !game.mode.done ? game.mode : null), map: !!onExit, stance: () => stand(), changed: () => rides.changed(), wardrobe: newSkater ? (back) => { menu.hide(); worn(); /* what he rode until now, before anything is changed there */ wardrobe.open(back); } : null, saveRide: () => saveRide(() => pauseMenu()), crew: crewUp, match: matchUp, respawn: setup.tidy ? () => input.respawn?.() : null, off: () => getOut(), hilltop, clips: { count: () => clips.length || +!!setup.clipCam, kept: () => clips.length || '', show: (back) => showClips(back) }, mode: () => (roaming() ? game.mode : null) } }), 'destroy');
  input.setDeck(street.me.board.steer);
  street.me.garage?.offer(setup.wearIcon); // wheels that don't wear are a choice only with the icon
  /* the player's own camera. A paused picture is drawn anew every frame, so a slider shows what it does */
  const aimView = () => cam.setView?.(street.me.view);
  if (setup.tidy) cam.setView?.(street.me.view);
  /* how fast it looks (render/feel.js). A slider moved while standing or rolling slowly shows it as at 40 mph, those about turns in a turn */
  const aimFeel = (k) => cam.setFeel?.(street.me.feel, k ? { v: 18, turn: k === 'ahead' || k === 'bank' ? 0.45 : 0, slide: k === 'slide' ? 0.9 : 0, shake: k === 'shake' } : null), blur = setup.fastCam ? own(createSpeedBlur({ THREE, renderer, camera })) : null, sharpest = [];
  if (setup.fastCam) { cam.setFeel?.(street.me.feel); cam.setFollow?.(street.me.follow); }
  /* over the finished picture: you, and whoever rides beside you, stay sharp */
  function smear() {
    if (!blur || !game || (phase !== 'play' && phase !== 'pause' && phase !== 'finish')) return;
    let n = 0; const add = (o) => { if (n < RIDERS && (!o.kind || o.kind === 'skater')) { const q = sharpest[n] ||= {}; q.x = o.x; q.z = o.z; q.y = drawY(o.y, o.air || 0) + 0.85; n++; } };
    add(pose); for (const o of mates) add(o); for (const p of peers) if (m2(p, pose) < CREW * CREW) add(p); sharpest.length = n; blur.draw(sharpest);
  }
  const wardrobe = newSkater ? own(createWardrobe({ THREE, renderer, me: street.me, F, doc, root, summary: street.summary, nickname: ONLINE ? nickname : null, onClose: () => { stand(); setBoard(); showLook(); }, wearOption: !!setup.wearIcon }), 'destroy') : null; // the skater page, for the new skater only
  /* how worn the wheels of your own board are, on the street; a tap opens your boards. Looked at twice a second: wear is slow */
  const wearIcon = setup.wearIcon && F.sim2 && wardrobe ? own(createWearIcon({ doc, root, onTap: () => {
    if (phase !== 'play') return; if (game.parts.net.online) { hud.toast('Go offline to change your board'); return; }
    worn(); hold(); menu.hide(); rewind?.frame(0, false); /* its button: nothing draws it while the page is open */ wardrobe.open(() => resume(), 'board');
  } }), 'destroy') : null;
  let wearLooked = -1e9;
  function showWear(now) {
    if (!wearIcon) return; if (phase !== 'play') { wearIcon.show(null); wearLooked = -1e9; return; }
    if (now - wearLooked < 500) return; wearLooked = now; const w = game.mode.body.wear, board = street.me.garage.riding;
    wearIcon.show(w && board && !game.mode.ride && !practise?.on ? wearState(board, w.worn) : null);
  }
  const SMOOTH = ['x', 'y', 'z', 'air', 'lean', 'pitch', 'speed', 'vx', 'vz', 'crouch', 'tuck', 'carve', 'sh', 'low', 'bent'], TURNS = ['h', 'yaw', 'slide', 'spin', 'flip', 'kick']; // TURNS: angles and phases that wrap or restart
  const keep = (s, prev) => { for (const k of SMOOTH) prev[k] = s[k]; for (const k of TURNS) prev[k] = s[k]; if (s.figure) (prev.figure ||= new Float32Array(s.figure.length)).set(s.figure); };
  /* a body between two ticks */
  const between = (s, a, prev, pose) => {
    Object.assign(pose, s); const dx = s.x - prev.x, dz = s.z - prev.z; if (dx * dx + dz * dz > 25) return pose; // respawned: do not sweep across the map
    for (const k of SMOOTH) if (typeof s[k] === 'number') pose[k] = prev[k] + (s[k] - prev[k]) * a;
    for (const k of TURNS) {
      if (typeof s[k] !== 'number' || typeof prev[k] !== 'number') continue;
      let d = s[k] - prev[k]; if (k === 'h' || k === 'yaw') d -= Math.PI * 2 * Math.round(d / (Math.PI * 2));
      if (Math.abs(d) < 0.6) pose[k] = prev[k] + d * a; // a bigger step is a restart, not motion
    }
    if (s.figure && prev.figure) { const f = pose.mixed ||= new Float32Array(s.figure.length); for (let k = 0; k < f.length; k++) { const d = s.figure[k] - prev.figure[k]; f[k] = d < 0.6 && d > -0.6 ? prev.figure[k] + d * a : s.figure[k]; } pose.figure = f; }
    return pose;
  };
  const keepAll = () => { const g = game.mode; keep(g.body.s, prev); g.actors.forEach((p, i) => keep(p, (crew[i] || (crew[i] = { prev: {}, pose: {} })).prev)); };
  const tick = () => {
    keepAll(); let i = cleanInput(readInput()); const me = game.mode.body.s; if (stranded(still, me, i, () => saved(me), () => wayHome(world, me))) i = { ...i, btn: i.btn | BTN.RESPAWN }; gas = i.thr; log.rec.push(i); rides.push(i); game.step(i); partner?.step(me, together()); filmed(matchUp?.camera.filming ? reel.tick(game, aboutTake, matchUp.camera) : reel.tick(game, aboutTake)); own1?.tick(game, (game.mode.body.kind || 'skater') === 'skater' && !game.mode.ride, () => streetOf(game.mode.body.s), i, finger.at); rewind?.tick(game, i, free());
  };
  /* somebody to come down a level's road with, by himself in the background. Only a picture here, and not online: the others wouldn't see him */
  const ways = trackDir && setup.company && F.sim2 ? routes.filter((r) => !r.of) : [], partner = ways.length ? own(createPartner({ body: F.createPlayerBody(world, 'skater'), base, dir: trackDir, blend: { keep, mix: between }, roadAt: (x, z) => wayAt(ways, x, z, run && (run.of || run.id)) })) : null, his = {};
  const together = () => { const g = game.mode; return hilltop.value.company === 'rider' && (roaming() || choice.modeId === 'run') && !choice.crew && (g.body.kind || 'skater') === 'skater' && !g.ride && !g.aboard && !g.body.s.afoot && !goingUp() && !game.parts.net.online; };
  const ticker = createTicker(tick);
  /* back in time in the middle of a ride. turned: how often in this game */
  const free = () => { const g = game && game.mode; return !!g && (g.body.kind || 'skater') === 'skater' && !g.ride && !g.aboard && !g.done && !g.body.s.afoot && !practise?.on && (g.status.timeMs === undefined || g.status.timeMs > 0 || roaming()); };
  if (setup.rewind && newSkater) rewind = own(createRewind({ marks: entities.marks, trees: () => world.trees?.stand, spots: !!setup.spots, THREE, scene, camera, canvas: renderer.domElement, groundAt, roofAt, dress: F.dress, doc, root, win, storage: store, seconds: Number(setup.rewind) > 1 ? Number(setup.rewind) : undefined, go: {
    can: () => phase === 'play' && free(), game: () => game, online: () => !!game.parts.net.online, clock: () => !!choice.crew, look: (p) => street.me.dressUp(p), tick: () => (using && using.tick) ?? game.tick,
    freeze() { phase = 'rewind'; input.show(false); input.reset(); audio.suspend(); message.hide(); lessons.hide(); },
    ready() { hud.show(true); hud.update(game.mode.status); input.show(true, 'skater'); cam.reset(rewind.past.body(rewind.past.snap(rewind.row), {})); },
    undoing: (tick) => game.parts.net.undoing?.(tick), mark: (n) => own1?.mark(n), saved: () => hud.toast('Spot saved, tap the flag', 'good'),
    thaw(undone, mark) { phase = 'play'; hud.show(true); input.show(true, 'skater'); audio.resume(); ticker.reset(); last = 0; finishAt = 0; if (undone === null) { cam.reset(game.mode.body.s); return; } turned++; if (mark) own1?.back(mark); else own1?.undo(undone); still.t = still.off = 0; still.tried = false; rides.changed(); stand(); setBoard(); keepAll(); alpha = 0; },
  } }));

  // @sec: clips. Both ways of filming (modes/follow.js on a board, modes/film.js in the car) are kept as they happen, and so is your own ride (core/reel.js). All are watched and shared from here
  const reel = createReel(), own1 = setup.clipCam ? createRideReel({ why: !!setup.slices }) : null, store1 = createClipStore({ idb: (() => { try { return win.indexedDB; } catch { return null; } })() }), aimed = {}; let clips = [], fresh = null, longest = null;
  const listClips = () => store1.list().then((l) => { clips = setup.clipCam ? l : l.filter((c) => !c.own); }); listClips();
  const streetOf = (s) => { const r = !trackDir && world.nearestRoad(s.x, s.z, 40); return (r && data.graph.streets && data.graph.streets[data.graph.edgeStreet[r.edge]]) || worldName; }; // a level goes by its nickname alone, never by the road's own name
  /* a clip can only be played where it was made: the city, or the road of a level. page is the way back there */
  const worldId = trackDir ? setup.track : 'sf', worldName = trackDir ? (meta && meta.name) || data.run.name : 'San Francisco';
  const madeHere = () => { const q = new URLSearchParams(location.search); for (const k of ['clip', 'crew']) q.delete(k); return { world: worldId, worldName, ground: data.worldId, ...(meta && Number.isFinite(meta.x0) ? { zero: [meta.x0, meta.y0] } : {}), page: `${location.pathname.split('/').pop() || 'index.html'}?${q}` }; };
  const aboutTake = (it) => { const s = game.mode.body.s, kind = game.mode.body.kind || 'skater'; return { kind, color: kind === 'skater' ? street.me.color : s.color, deck: street.me.deck, ...(newSkater && kind === 'skater' ? { outfit: street.me.outfit } : {}), who: (it && it.name) || '', place: streetOf(s), ...madeHere() }; };
  const clipWords = (c) => `${clipTime(c.n)} on ${c.place}`;
  function filmed(clip, quiet = false) {
    if (!clip) return; if (game && (game.modeId === 'film_friend' || choice.event === 'film_friend')) { if (!longest || clip.n > longest.n) longest = clip; return; } // it films by itself, so only the longest take of a ride is kept (handIn)
    keepClip(clip); if (clip.who && matchUp?.playing) hud.toast('Your film is in Clips', 'good'); else if (!quiet && roaming()) menu.showNotice('Clip ready', clipWords(clip), 'Watch', () => watch(clip.id, () => pauseMenu()));
  }
  const handIn = () => { if (longest) keepClip(longest); longest = null; };
  function keepClip(clip) {
    clip.id = clip.made = Date.now(); fresh = clip; clips = [clip, ...clips]; setTimeout(() => store1.add(clip).then(listClips), 0); // not in the middle of a tick
  }
  const cinema = own(createCinema({ cams: !!setup.clipCam, THREE, camera, entities, groundAt, roofAt, canvas: renderer.domElement, doc, root, store: store1, dress: F.dress, wear: (p) => wear(p), ground: data.worldId, meta, turning: rewind ? (p, dt) => { rewind.begin(); if (p) rewind.aura(p, dt); rewind.end(dt); } : null, saveFile: createFileSaver({ win, doc, what: 'Video' }),
    slice: setup.slices ? (c, row) => { const q = sliceOf(c, { row, size: [innerWidth, innerHeight, Math.round(innerHeight * (1 - (street.me.board.steer || 0.3)))], physics: physicsId(F.createPlayerBody || F.createBody) }); return q ? sliceFile(q.name, JSON.stringify(q)).then((said) => (said.startsWith('Slice') ? `${said}, ${Math.round((q.n - q.first) / 60)} s. Open it on the form check page` : said)) : Promise.resolve('Too short for a slice here. Move a little further from the cut.'); } : null,
    sharp: sharp || ((k) => { if (ownRenderer) { if (k) { renderer.setPixelRatio(k); renderer.setSize(innerWidth, innerHeight, false); } else resize(); } }),
    paint(at, dt) { const t = performance.now() / 1000; focus.x = at.x; focus.y = at.y; focus.z = at.z; mark.visible = false; if (tview) tview.hide(); gateView.update(null, focus, t); guide(null, dt, t); street.frame({ s: at, mode: null, live: false, focus, eye: camera.position, dt, t }); lessons.hide(); surroundings(dt, t, world.surface(at.x, at.z, 0, 0, groundAt.o).wet || 0); } }), 'destroy');
  let opening = false; // a second tap while a clip loads does nothing
  async function watch(id, back, said, given = null) {
    if (opening || phase === 'clip') return; opening = true; let c; try { c = given || await store1.get(id); } finally { opening = false; } if (!c) { hud.toast('That clip is gone'); listClips(); return; } if (phase === 'idle' || !game) return;
    if (phase === 'play') hold(); if (c.world && c.world !== worldId) { elsewhere(c, back); return; }
    menu.hide(); menu.endPassing(); const was = phase; phase = 'clip'; if (credit) credit.hidden = true; cinema.open(c, () => { phase = was; if (credit) credit.hidden = false; cam.reset(game.mode.body.s); back(); }, said);
  }
  function elsewhere(c, back) {
    menu.showPanel({ head: c.place, tag: `This was made in another place: ${c.worldName}. It plays there, so you would leave where you are now.`, buttons: [{ id: 'go', label: 'Go there and watch', primary: true }, { id: 'back', label: 'Back' }], onBack: back,
      onButton: (id) => { if (id === 'back') { back(); return; } if (roaming()) street.save(); const to = new URL(c.page, location.href); if (to.origin !== location.origin) return; to.searchParams.set('clip', c.id); location.href = to.href; } });
  }
  function showClips(back) {
    const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), how = (c) => (c.own ? '' : c.kind === 'skater' ? 'from your board' : 'from the film car');
    const card = (c) => ({ id: c.id, name: c.who || c.place, blurb: [clipTime(c.n), c.who ? c.place : '', how(c), c.world && c.world !== worldId ? c.worldName : ''].filter(Boolean).join(', '), note: when(c.made) }), part = (title, l) => (l.length ? [{ title, kind: 'clip', cards: l.map(card) }] : []);
    menu.showPanel({ head: 'Clips', tag: !setup.clipCam ? 'What you filmed. The last six stay on this device.' : clips.length ? 'The last six of each stay on this device.' : 'Nothing here yet. Pause, then Save, or film another skater.',
      sections: setup.clipCam ? [...part('Your rides', clips.filter((c) => c.own)), ...part('Filmed by you', clips.filter((c) => !c.own))] : [{ kind: 'clip', cards: clips.map(card) }],
      buttons: [{ id: 'back', label: 'Back' }], onButton: back, onBack: back, onPick: (_, id) => watch(+id, () => showClips(back)) });
  }
  /* what you have just ridden becomes a clip and is shown at once. Resolves to what to tell the player when there is nothing to show */
  let savedAt = -1, savedId = 0, saving = false;
  async function saveRide(back) {
    if (!own1) return rideFile(); if (saving) return 'Save'; saving = true; try { return await keepRide(back); } finally { saving = false; }
  }
  async function keepRide(back) {
    const at = own1.at, was = phase, on1 = game; if (at === savedAt && clips.some((c) => c.id === savedId)) { await watch(savedId, back); return 'Save'; } // nothing ridden since
    const clip = own1.take({ color: street.me.color, deck: street.me.deck, ...(newSkater ? { outfit: street.me.outfit } : {}), ...madeHere() }); if (!clip) return 'Ride a little first';
    clip.id = clip.made = Date.now(); const kept = await store1.add(clip); await listClips(); savedAt = at; savedId = clip.id; if (phase !== was || game !== on1) { hud.toast('Saved in Clips', 'good'); return 'Save'; } // rode on meanwhile
    await watch(clip.id, back, kept ? 'Saved in Clips' : 'This device has no room to keep it. Make a video before you close the page.'); return 'Save';
  }
  /* online play: the other skaters are in a city of the relay's, so coming and going online moves you to another running city, on the spot and in mid-ride.
     using = the running city of the game now on, null when it made its own */
  let using = host; const ROUTE = (id) => (routes.find((r) => r.id === id) || {}).name || '';
  let run = null; // the run last begun at its top
  const shared = own(createSwitch({ storage: () => (server ? win.localStorage : null), always: !!setup.online && !!server,
    dial: () => join({ url: server, F, data, world, weatherId, name: myName, look: street.me.look, crowd: crowdSize, crowds: !!setup.crowds, onToast: (t) => { hud.toast(t); menu.refreshOnline(); }, onReset: () => { matchUp?.clear(); if (!shared.session || using !== shared.session || (phase !== 'play' && phase !== 'pause' && phase !== 'rewind')) return; if (phase === 'rewind') { rewind.drop(); phase = 'play'; } if (roaming()) carryOn(); else { const was = phase; start(choice); if (was === 'pause') pause(); } },
      onOld: () => shared.old(), onSpent: () => shared.spent(), onCars: (m) => hud.toast(`${m.name || 'Somebody'} ${m.cars ? `set uphill traffic to ${m.cars} cars` : 'turned uphill traffic off'}`), onParty: (what, m) => crewUp?.news(what, m), onMatch: (what, m) => matchUp?.news(what, m), onResult: (r) => hud.toast(r.checked ? `${r.name}: ${r.score.toLocaleString('en-US')} on ${ROUTE(r.route)}` : before ? 'With a rewind a run is not confirmed' : `Run not confirmed: ${r.why}`) }),
    onChange: (e) => { menu.refreshOnline(); if (e) { console.warn('game:', e.message); if (/^no answer/.test(e.message)) hud.toast('Online play does not answer. You ride on alone.'); } else if (shared.state === 'on') { matchUp?.clear(); shared.session.net.rename(myName); showLook(); crewUp?.connected(); hud.toast(`Online: ${shared.label().slice(4)}`, 'good'); } } }), 'rest');
  if (setup.online && server && !host) { say('Joining the others'); await shared.open(); }
  const cityNow = () => shared.session || host;
  /* next to a friend, from wherever one is: out of a run, off a bus */
  function moveTo({ x, z, h, speed }) {
    practise?.stop();
    if (!roaming() || game.mode.ride) start({ modeId: 'roam', route: spotRoute(x, z, h) }); else if (phase === 'pause') resume();
    game.mode.put(x, z, h, speed); keepAll(); cam.reset(game.mode.body.s); input.reset(); runFog(nearestRun({ x, z }));
  }
  function carryOn() { const b = game.mode.body; start({ modeId: 'roam', route: spotRoute(b.s.x, b.s.z, b.s.h), on: { body: b.save(), kind: 'skater' } }); game.mode.body.s.safeT = 3; } // cars pass through at first: they are other cars now
  /* only between games, never in the middle of a run or on the bus */
  const swap = () => { if (game && (phase === 'play' || phase === 'pause') && roaming() && !game.mode.ride && using !== cityNow()) carryOn(); };

  /* the way your own skater stands and their wheels are theirs to choose, and part of the ride's state from then on */
  function showLook() { shared.session?.net.dress(street.me.look); } // what the others see you wear
  const stand = () => { const s = game && game.mode.body.s, me = street.me; if (!s || !s.stance) return;
    if (F.sim2) s.kit = game.parts.net.online ? null : me.outfit.kit; // for the wind only: he is drawn in his own clothes
    const want = game.parts.net.online ? { stance: me.stance, ...TOGETHER } : me.ride; let new1 = false; for (const k in want) if (k in s && s[k] !== want[k]) { s[k] = want[k]; new1 = true; } if (new1) rides.changed(); }; // with others everyone is as strong as the next and rides the same skater page board; a ready-made or own one is handed in with the run (net/online.js)
  /* for looking into a problem: the last minutes, as a file that tools/game/playtest/ride.mjs plays again exactly. Resolves to what to tell the player */
  const rideFile = () => {
    const f = rides.file({ made: new Date().toISOString(), physics: physicsId(F.createPlayerBody || F.createBody), screen: [innerWidth, innerHeight], controls: input.scheme ? input.scheme() : '', ...(notes ? { trail: notes() } : {}) });
    return f.rides.length || notes ? saveFile(`death-fog-ride-${f.made.slice(0, 19).replace(/[:T]/g, '-')}.json`, JSON.stringify(f)) : Promise.resolve('Nothing ridden yet');
  };
  const makeCity = (seed, density = Math.min(3, Math.max(0, (setup.density ?? 2) | 0))) => createCitySession({ F, data, world, seed: seed ?? setup.seed ?? Math.random() * 4294967296, minute: defaultTod, density, weatherId, epochMs: Date.now(), crowd: crowdSize, crowds: !!setup.crowds });
  /* c.on = { body, kind }: the game before this one ended here, so ride on from it without a cut */
  function start(c = {}) {
    rewind?.drop(); cinema.close(); turned = 0; offMap();
    if (c.modeId === 'film_crew' && !c.match) c = { ...c, modeId: 'film' }; // there is nobody to drive for any more
    message.hide(); if (c.modeId === 'ride_along' && !c.match) c = { ...c, modeId: 'roam' }; // nor to drive with
    const m = F.modes.find((x) => x.meta.id === c.modeId) || F.modes[0], route = c.route || routes.find((r) => r.id === c.routeId) || routes[0];
    const open = m.meta.id === 'roam', density = Math.min(3, Math.max(0, (setup.density ?? (trackDir ? 2 : m.meta.density) ?? 2) | 0)); // a level is one road, which takes more
    ground(); if (!c.match) matchUp?.quit(m.meta.id); end(); fresh = null; if (using === host && host && shared.session) host.leave(); if (city1 && shared.session) city1.leave(); using = cityNow(); shared.open(); choice = { modeId: m.meta.id, routeId: route.id, route, street: !!c.street, crew: !!c.match, event: c.match?.mode };
    if (routes.includes(route)) run = route;
    if (using) game = using.start({ mode: m, route, match: c.match || null });
    else if (open || c.street) { // one city that carries on from game to game
      if (!city1) city1 = makeCity(c.seed, density);
      game = city1.start({ mode: m, route });
    } else {
      city1 = null;
      const seed = (c.seed ?? setup.seed ?? Math.random() * 4294967296) >>> 0;
      const session = makeSession({ seed, epochMs: Date.now(), worldId: data.worldId, weatherId, density, todStartMin: defaultTod });
      const parts = { world, graph: data.graph, session, net: createLoopback() };
      parts.traffic = F.createTraffic({ graph: data.graph, session, world, routes: data.routes }); parts.npc = F.createNpc({ graph: data.graph, session, world, traffic: parts.traffic, routes: data.routes, crowds: !!setup.crowds });
      parts.crowd = createCrowd({ graph: data.graph, session, world, traffic: parts.traffic, size: crowdSize, crowds: !!setup.crowds, run: data.run });
      parts.createBody = F.createBody; parts.createPlayerBody = F.createPlayerBody; parts.createScore = F.createScore;
      game = createGame({ parts, mode: m, route });
    }
    stand();
    setBoard();
    hilltop?.apply(route.start); outlook?.apply();
    if (open || c.street) street.learn(game.parts.traffic);
    if (open && c.activity) { const a = street.find(c.activity); if (a && a.modeId) { start({ modeId: a.modeId, route: c.route || a.route, street: true }); return; } }
    if (open && c.goal !== undefined) street.aim(c.goal);
    menu.select(m.meta.id, route.id); menu.setQuit(quitLabel());
    menu.setAgain(againText(m.meta.id, route)); if (!c.on) { menu.endPassing(); pals.length = 0; }
    runFog(open ? nearestRun(route.start) : route);
    if (!game.parts.net.online) rides.begin(game, { modeId: m.meta.id, route: open ? { x: route.start.x, z: route.start.z, h: route.start.h } : { id: route.id }, city: !!city1 || !!host, steer: street.me.board.steer }); // with others the city is not this device's to save
    log.rec = createInputLog(); tview = F.createTrafficView({ THREE, scene, traffic: game.parts.traffic, entities, quality, wrecks: world.parking || null });
    lead.set(((open && !trackDir) || HILL_MODES.includes(m.meta.id)) && route.length > 60 ? route : null); // in the open world: when you came down at the top of a run
    seen.length = 0; const same = c.on && c.on.kind === 'skater'; if (same) { game.mode.body.load(c.on.body); game.mode.body.s.safeT = 0; stand(); setBoard(); /* the load brought back the board he had */ }
    keepAll(); cam.setMode(setup.cam || m.meta.camera || 'chase'); finishAt = 0; if (same) { hud.show(true); return; } // the thumb stays on the stick
    cam.reset(game.mode.body.s); input.reset(); resume();
    const how = lessons.hints && driveHint(m.meta.id, !!input.schemes()); if (how) message.hint(...how);
  }
  const againText = (id, route) => 'Again';
  const nearestRun = (q) => routes.reduce((a, r) => { const d = (r.start.x - q.x) ** 2 + (r.start.z - q.z) ** 2; return d < a.d ? { d, r } : a; }, { d: Infinity, r: routes[0] }).r;
  const runFog = (route) => {
    if (Number.isFinite(roadFog())) { if (fx.setFog) fx.setFog(roadFog()); return; }
    if (fx.setRun) fx.setRun({ route, groundAt });
  };
  const onStreet = (s) => { const r = world.nearestRoad(s.x, s.z, 300); if (!r) return { x: s.x, z: s.z, h: s.h }; const { x, z } = r, down = groundAt(x + r.tx * 6, z + r.tz * 6) <= groundAt(x - r.tx * 6, z - r.tz * 6) ? 1 : -1; return { x, z, h: Math.atan2(r.tz * down, r.tx * down) }; };
  /* practising a trick (ui/practise.js) begins at the same spot every time, down the street. In the open world only: a run or a race keeps its clock */
  let spot = null; const backTo = (v) => { if (!roaming()) return false; const { x, z, h } = (spot ||= onStreet(game.mode.body.s)); if (!game.mode.put(x, z, h, v)) return false; rides.changed(); keepAll(); cam.reset(game.mode.body.s); return true; };
  /* out of an activity: your own skater again, where it ended, on the street and facing downhill */
  function toStreet(on = false) {
    const { x, z, h } = onStreet(game.mode.body.s);
    start({ modeId: 'roam', route: spotRoute(x, z, h), on: on ? {} : null });
  }
  /* out of the car or the bus, or off the activity. What was earned at the wheel counts as if the round had ended there */
  function getOut() {
    const g = game?.mode; if (!g || phase !== 'play') return;
    if (roaming()) { if (!g.off?.()) return; const q = onStreet(g.body.s); g.put(q.x, q.z, q.h); rides.changed(); keepAll(); cam.reset(g.body.s); input.reset(); return; }
    if (!choice.street || g.done) return; if (!choice.crew && g.leave?.() && g.result.score > 0) { pump(); return; } toStreet();
  }
  /* a level's own way up: the top of the run last begun, on your board. Paused, skipped or driven there */
  function toTop() { start({ modeId: 'roam', route: run || routes[0] }); hud.toast(run?.from && run.from.id !== 'top' ? run.from.name : `Top of ${trackDir ? (run || routes[0]).name.replace(/:.*/, '') : street.dropName(run || routes[0])}`, 'good'); }
  /* a run in which time was turned back says so, and is no best (ui/menu.js) */
  let before = 0; /* the same for the run that ended last: the relay answers before the finish panel is up */ const marked = () => { before = turned; if (turned && game.mode.result) game.mode.result.rewinds = turned; };
  /* an activity is over: its result goes by at the top, and you ride on from where you are. Nobody is sent anywhere */
  function rideOn() {
    if (goingUp()) { toTop(); return; }
    marked(); const { body, result, actors } = game.mode, was = choice, b = body.s, kind = body.kind || 'skater';
    handIn(); const clip = was.modeId === 'film' || was.modeId === 'film_friend' ? fresh : null; if (matchUp?.done(result || {})) { if (SAME.includes(was.modeId)) menu.keepBest(result); } else if (was.crew && !SAME.includes(was.modeId)) menu.showNotice(result?.title || 'Finished', result?.unchecked ? '' : `${(result?.score || 0).toLocaleString('en-US')} points`, '', null); /* not the event it is alone, so no best */ else menu.showPassing(result || {}, () => start({ ...was }), againText(was.modeId, was.route), clip && (() => watch(clip.id, () => pauseMenu()))); pals = kind === 'skater' ? actors.slice(0, 8).map((p) => ({ ...p, left: 15, street: true })) : [];
    if (kind !== 'skater') { toStreet(true); return; } // out of the bus or the car, onto the board
    start({ modeId: 'roam', route: spotRoute(b.x, b.z, b.speed > 1 ? Math.atan2(b.vz, b.vx) : b.h), on: { body: body.save(), kind } });
  }
  /* whoever you skated with rolls on down the street for a while */
  function drawPals(dt, s) {
    for (let i = pals.length - 1; i >= 0; i--) {
      const p = pals[i], r = world.nearestRoad(p.x, p.z, 40); if ((p.left -= dt) < 0 || !r || (p.x - s.x) ** 2 + (p.z - s.z) ** 2 > 150 ** 2) { pals.splice(i, 1); continue; }
      const f = Math.cos(p.h) * r.tx + Math.sin(p.h) * r.tz < 0 ? -1 : 1, v = p.speed = Math.max(4, p.speed - dt * 0.4), to = Math.atan2(r.tz * f, r.tx * f); p.h += Math.atan2(Math.sin(to - p.h), Math.cos(to - p.h)) * Math.min(1, dt * 3);
      p.vx = Math.cos(p.h) * v; p.vz = Math.sin(p.h) * v; p.x += p.vx * dt; p.z += p.vz * dt; p.yaw = p.h; p.y = groundAt(p.x, p.z); p.air = p.slide = p.lean = p.pitch = p.spin = p.flip = 0; p.state = 0; drawOne(p);
    }
  }
  /* all the way out: to the page that holds the game, or the title */
  function leave() { if (roaming()) street.save(); if (setup.outward) { setup.outward(); return; } if (onExit) { stop(true); onExit(); } else title(); }
  /* the map of a level: the camera leaves the street, the city goes on without you, and wherever you come down again you are your own skater */
  let map = null, making = null, script = null, forecast = null;
  const mapScript = () => script ||= import('./open/aloft.js').catch((e) => { script = null; throw e; }); // asked for as soon as the pause menu is open
  const mapLooks = () => { if (doc.querySelector('link[href$="city/city.css"]')) return; const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('city/city.css', base).href; doc.head.append(l); };
  const loadMap = () => making ||= mapScript().then((m) => {
    mapLooks();
    const t = world.terrain.city || world.terrain, box = { x0: t.x0, z0: t.z0, x1: t.x0 + (t.nx - 1) * t.cell, z1: t.z0 + (t.nz - 1) * t.cell }, km = (r) => `${long(r.length)}, ${height(r.drop)} down`, roads = routes.filter((r) => !r.of);
    const topName = (r) => (r.from?.name || routes.find((q) => q.of === r.id && q.from?.id === 'top')?.from.name || (roads.length > 1 ? shortName(r.name) : 'Top')), endName = (q) => q.map((a) => a.route.to?.name).find(Boolean) || '';
    return own(m.createAloft({ canvas: renderer.domElement, camera, scene, renderer, world, routes, box, entities, groundAt, trips, createChaseCamera: F.createChaseCamera, go: {
      city() { if (!city1) { city1 = makeCity(); const p = city1.parts, v = hilltop.value; p.traffic.set?.(v.traffic, routes[0].start); p.crowd?.set?.(v.crowd); } city1.leave(); return city1; },
      places: () => street.places, name: (q) => (q[0].kind === 'up' ? ['Parked cars', endName(q)].filter(Boolean).join(', ') : topName(q[0].route)), words: (q) => (q[0].kind === 'up' ? 'drive back up' : `${km(q.map((a) => a.route).reduce((a, b) => (b.length > a.length ? b : a)))}`), top: (q) => (q[0].kind === 'hill' ? q[0].route : null),
      dress(b) { if (newSkater) street.me.dressUp(b); else { b.color = street.me.color; b.deck = street.me.deck; } }, standing: street.standing, tune(c) { if (setup.tidy) c.setView?.(street.me.view); if (setup.fastCam) c.setFeel?.(street.me.feel); },
      crew: () => crewUp, offer: () => { const o = matchUp?.open; return o && o.note === 'Join' ? o : null; }, approach() { if (aloft) { coming = performance.now(); shared.session?.pump(false); } },
      start: (route) => { start({ modeId: 'roam', route }); }, leave: () => leave(), soon: !!setup.outward,
      frame: setup.oneMap ? { name: String(meta?.name || data.run.name).replace(/\s*\(.*?\)\s*$/, ''), now: levelTime, weather: forecast ||= weatherAt(meta || {}), settings: (back) => menu.showSettings(() => { menu.hide(); back(); }),
        parts: ({ crowd }) => [...(outlook?.sections() || []).map((s) => ({ t: 'pick', id: s.kind, label: s.title, sel: s.sel, of: s.cards })), { t: 'head', label: 'On the map' }, { t: 'switch', id: 'crowd-on', label: 'Skaters and traffic', on: crowd }, { t: 'pick', id: 'crowd', label: 'How many skaters', sel: hilltop.value.crowd, of: CROWDS.map(([id, name]) => ({ id, name, off: !crowd })) }, sky.figures && { t: 'switch', id: 'figures', label: 'Constellation lines', sub: 'Off shows them after a longer stop', on: sky.figures.on }],
        choose(id, v) { if (id === 'figures') sky.figures?.set(v); else if (id === 'crowd') { hilltop.set({ crowd: v }); city1?.parts.crowd?.set(v); } else outlook?.picked(id, v); } } : null,
      draw(at, dt, t, k) { focus.x = at.x; focus.y = at.y; focus.z = at.z; sky.setMix?.(k); city.aloft?.(Math.min(1, (1 - k) * 2)); surroundings(dt, t, 0); },
    } }));
  }).catch((e) => { making = null; throw e; });
  /* Map at the upper right of the street, as in San Francisco (../city/join.js) */
  const upBtn = trips && setup.oneMap ? doc.createElement('button') : null; if (upBtn) { mapLooks(); Object.assign(upBtn, { type: 'button', className: 'cl-back', innerHTML: MAP_WORD, title: 'Map', hidden: true, onclick: () => goUp(upBtn) }); root.append(upBtn); undo.push(() => upBtn.remove()); }
  /* what stands on the screen while one rides, for a controller: the cross up leads there (../ui/padnav.js) */
  undo.push(padNav(win).layer({ el: () => root, open: () => phase === 'play', z: 1, strip: true, only: '.df-done button, .df-wear, .df-practise button, .df-way button, .df-regroup, .df-name-tag.mate.go, .cl-back', first: '.df-done .df-again, .df-done .df-more, .df-practise button', calls: () => menu.passing,
    press: (e) => { if (!e.closest('.df-done, .df-way')) return false; e.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, cancelable: true })); return true; } })); // these listen for a finger, not a click
  const offerMap = (on) => { if (upBtn) { upBtn.hidden = !on; upBtn.innerHTML = MAP_WORD; if (on) mapScript().catch(() => {}); } };
  /// From the street or the pause menu, which stay until the map is there. button: the one that was tapped; it says how it goes, and the map comes only while it is still on the screen.
  async function goUp(button = null, then = null) {
    const word = button && (button.querySelector('span') || button); let late = 0;
    if (!map) try {
      if (word) word.textContent = 'Loading'; map = await Promise.race([loadMap(), new Promise((_, no) => { late = setTimeout(() => no(new Error('the map takes too long')), MAP_MS); })]);
    } catch (e) { console.warn('game:', e.message); if (word) word.textContent = 'Try again'; return; } finally { clearTimeout(late); }
    const street1 = (button === upBtn && upBtn) || then; if (!game || !(then ? ['play', 'pause', 'finish'] : [street1 ? 'play' : 'pause']).includes(phase) || !street1 && (!roaming() || game.mode.ride) || button && !button.getClientRects().length) return; menu.hide();
    const b = game.mode.body.s, at = { x: b.x, z: b.z, h: b.h, speed: 0, vx: 0, vz: 0, air: 0, kind: 'skater' }; street.me.dressUp?.(at); toMap(); map.up(at, then); if (!then) showCredit();
  }
  /* the game ends, its city goes on under the map */
  function toMap() { const city = city1; lessons.hide(); stop(true); city1 = city; phase = 'above'; }
  /// The map without having skated yet: one comes from the Overworld. -> where its camera stands, see arrive() in open/aloft.js.
  async function above(view = null) {
    let late = 0; if (!map) try { map = await Promise.race([loadMap(), new Promise((_, no) => { late = setTimeout(() => no(new Error('the map takes too long')), ABOVE_MS); })]); } finally { clearTimeout(late); }
    if (phase !== 'above') toMap(); return map.arrive(view, run || routes[0]);
  }
  /// On the way out to the Overworld: up to the map if one is on the street, and slowly outward from there until the page is closed. -> whether it stands over the map now.
  async function out() { if (!trips) return false; if (phase !== 'above') await Promise.race([new Promise((ok) => { goUp(null, ok).then(() => phase === 'above' || ok()); }), new Promise((ok) => setTimeout(ok, MAP_MS))]); if (phase !== 'above' || map.state !== 'above') return false; map.away(); return true; }
  /* let go of the game that was on */
  function end() { if (game) { worn(); filmed(reel.stop(), true); handIn(); } rides.end(); if (game) game.dispose(); if (tview) tview.dispose(); game = tview = null; }
  /* who a level's map and weather come from: on screen for the first seconds of a ride, and whenever it is paused */
  const credit = trackDir ? doc.createElement('p') : null; let creditT = 0;
  if (credit) { credit.className = 'df-credit'; for (const [text, href] of CREDITS) { const a = doc.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = text; credit.append(a, ' '); } root.appendChild(credit); undo.push(() => { clearTimeout(creditT); credit.remove(); }); }
  const showCredit = (ms) => { if (!credit) return; clearTimeout(creditT); credit.hidden = false; if (ms) creditT = setTimeout(() => { credit.hidden = true; }, ms); };
  /* a passenger has nothing to steer */
  const seat = () => (game.mode.ride || game.mode.aboard ? 'passenger' : game.mode.body.kind || 'skater');
  function resume() { if (!game) return; offerMap(true); showCredit(8000); showLook(); phase = 'play'; menu.hide(); hud.show(true); input.show(true, seat()); audio.resume(); ticker.reset(); last = 0; }
  function hold() { showCredit(); phase = 'pause'; input.show(false); input.reset(); audio.suspend(); }
  const pauseMenu = () => { if (trips && roaming()) mapScript().catch(() => {}); if (menu.showPause) menu.showPause(); /* stubs/ui.js */ else street.pause(); };
  function pause() { if (phase !== 'play') return; hold(); pauseMenu(); }
  let update = null; // loads the site's newer version, once there is one
  const newer = (f) => { update = f; if (phase === 'pause' && doc.querySelector('.df-menu:not([hidden]) .pause')) street.pause(); };
  function title() { rewind?.drop(); offMap(); offerMap(false); matchUp?.quit(''); if (Number.isFinite(roadFog())) fx.setFog?.(roadFog()); else if (fx.setRun) fx.setRun(null); phase = 'title'; input.show(false); hud.show(false); message.hide(); audio.suspend(); street.hide(); city1 = null; end(); cam.setMode(setup.cam || 'chase'); cam.reset(orbit); menu.showTitle?.(); /* stubs/ui.js */ }
  function finish() { if (goingUp()) { toTop(); return; } handIn(); marked(); showCredit(); phase = 'finish'; input.show(false); audio.suspend(); menu.showFinish(game.mode.result); }
  /* out of sight and silent until the next start. A running city that was passed in carries on without the player. */
  /* with a crew the player stays connected while they look at the map, to see where everyone is; without one, leaving the street leaves the others */
  let aloft = 0, coming = 0, beat = 0; // since when on the map, when last on the way down, the timer
  function ground() { clearInterval(beat); aloft = 0; }
  function soar() { ground(); aloft = performance.now(); shared.session?.doze(); beat = setInterval(() => { const t = performance.now(); if (t - aloft > ALOFT_MS) { ground(); shared.rest(); } else if (t - coming > 2000) shared.session?.doze(); }, 1000); }
  undo.push(ground);
  /* stay: the player goes up to the map */
  /* the map of a level closes, whatever comes next: stop, the title or a start */
  function offMap() { if (phase !== 'above') return; map.close(); sky.setMix?.(1); city.aloft?.(0); phase = 'idle'; clear(); }
  function stop(stay = false) { if (phase === 'above') { offMap(); city1 = null; } if (phase === 'idle') { if (!stay && aloft) { ground(); shared.rest(); } return; } offerMap(false); rewind?.drop(); matchUp?.quit(''); cinema.close(); if (wardrobe) wardrobe.close(); menu.dropPassing(); pals.length = 0; if (roaming()) street.save(); street.hide(); city1 = null; phase = 'idle'; menu.hide(); hud.show(false); sim2Hud?.show(false); message.hide(); input.show(false); input.reset(); audio.suspend(); if (host) host.pump(false); end(); if (stay && crewUp?.code && shared.wanted && shared.state !== 'failed') soar(); else shared.rest(); using = host; last = 0; clear(); }
  /* nothing of a finished game stays in a scene that is still drawn */
  function clear() { entities.begin(); entities.end(0); tags.begin(); tags.end(); mateView?.clear(); rewind?.echoes.hide(); mark.visible = false; gateView.update(null, focus, 0); guide(null, 0, 0); if (fx.hide) fx.hide(); roadAir?.hide(); }
  undo.push(() => { if (host && phase !== 'idle') host.pump(false); phase = 'idle'; end(); });
  on(doc, 'visibilitychange', () => { clearTimeout(away); if (doc.hidden) { if (roaming()) street.save(); pause(); away = setTimeout(() => shared.rest(), AWAY_MS); } else if ((phase !== 'idle' && phase !== 'above') || aloft) shared.open(); });
  undo.push(() => clearTimeout(away));

  // @sec: frame
  const inTheWay = (x, z, r) => { const out = street.standing(x, z, r).map((p) => ({ x: p.x, z: p.z, r: p.kind === 'skater' ? 0.45 : 1.7 })), g = game?.parts, ids = []; for (const q of [g?.npc, g?.crowd]) { if (!q?.near) continue; q.near(x, z, r, ids); for (const i of ids) { const o = q.view(i, 1, {}) || {}; if (Number.isFinite(o.x)) out.push({ x: o.x, z: o.z, r: 0.45 }); } } for (const p of game?.mode?.actors || []) if (m2(p, { x, z }) < r * r) out.push({ x: p.x, z: p.z, r: 0.45 }); return out; };
  const hero = createHero({ THREE, camera, groundAt: (x, z) => drawY(groundAt(x, z)), roofAt, things: inTheWay, still: !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches }), spare = { x: 0, y: 0 };
  /* the middle of what a panel leaves of the picture, a little low on a wide screen: the road shows over the skater */
  function freePart() {
    const b = doc.querySelector('.df-menu:not([hidden]) .pt-panel')?.getBoundingClientRect(), w = win.innerWidth, h = win.innerHeight; if (!b || !b.width) return spare;
    if (b.width > w * 0.8) { spare.x = 0; spare.y = 1 - (b.top * 1.12) / h; } else { spare.x = (b.left * 1.02) / w - 1; spare.y = -0.12; } return spare;
  }
  const vehicle = (p) => p.kind === 'bus' || p.kind === 'car';
  const mark = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.4, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0x5ef2ff, toneMapped: false })); mark.visible = false; scene.add(mark); // over the player in the pack view
  const HIS = { jacket: 'violet', deck: 'red', top: 'suit' }; // what the partner wears
  const CREW = 14, m2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2; // the pack view keeps only skaters this near in the picture, so one straggler does not pull it far back
  const drawOne = (p) => (vehicle(p) ? entities.vehicle(p) : entities.skater(p));
  const orbit = { x: routes[0].start.x, z: routes[0].start.z, h: routes[0].start.h, speed: 0, air: 0, vx: 0, vz: 0, y: groundAt(routes[0].start.x, routes[0].start.z), state: 0 };
  undo.push(() => { scene.remove(mark); mark.geometry.dispose(); mark.material.dispose(); });
  /* the way down the run: the line, the corner signs and the words. s = the player, null for nothing. Reads the game, never changes it */
  function guide(s, dt, t) {
    const off = !s || !game || !!game.mode.ride || game.mode.done || (roaming() && !!street.goal), q = off ? null : lead.look(s, dt), c = q && roaming() && q.lost > STRAY ? null : q, v = c ? s.speed : 0;
    leadView.update(c, lead.route && lead.route.color, v, dt, t); leadHud.show(phase === 'play' ? leadWords(c, v, !roaming()) : null); return c;
  }
  /* the tick the city is at: while time stands still for you alone, the others' runs on */
  const clockNow = () => (phase === 'rewind' && using && using.tick) || game.tick;
  /// One frame: steps the game by the time since the last call and draws it. now in ms, as requestAnimationFrame gives it.
  function frame(now) {
    if (phase === 'idle') return;
    showWear(now);
    if (phase === 'above') { const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now; fpsMeter?.frame(now); map.frame(now, dt); return; }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60; last = now; matchUp?.tick(); if (phase === 'play' && choice.modeId === 'ride_along' && (!matchUp?.aboard || using !== cityNow())) toTop(); /* nobody is driving any more */ swap(); fpsMeter?.frame(now);
    const live = phase === 'play' || phase === 'finish', rate = using ? using.pump(live) : 1; if (shared.session && shared.session !== using) shared.session.pump(false); // rate: a touch faster or slower to stay with the others
    if (phase === 'clip') { tags.begin(); tags.end(); mateView?.clear(); cinema.frame(dt); return; }
    if (wardrobe && wardrobe.on) { tags.begin(); tags.end(); mateView?.clear(); focus.x ||= orbit.x; focus.z ||= orbit.z; wardrobe.frame(dt); return; } // over the picture that stands still behind it
    held = rewind?.frame(dt, phase === 'play' && free() && !menu.passing) || null;
    if (live) { alpha = ticker.advance(dt * 1000 * rate * (rewind ? rewind.pace(dt) : 1)); pump(); }
    draw(phase === 'pause' ? 0 : dt, now / 1000); // paused: the picture holds still
  }
  /* hand local events to HUD, sound and effects, and open the finish panel a second after the run ends */
  function pump() {
    const s = game.mode.body.s;
    for (const e of game.takeEvents()) { hud.event(e.type, e.a, e.b); if ((game.mode.body.kind || 'skater') === 'skater') { lessons.event(e.type, e.a); practise?.event(e.type, e.a); } audio.event(e.type, e.a, e.b); street.event(e.type, e.a, e.b, roaming());
      if (e.type === 'arrive') { runFog(nearestRun(s)); keepAll(); cam.reset(s); }
      if (fx.event) fx.event(e.type, e.a, e.b, s); if (setup.events && seen.length < 20000) seen.push([e.tick, e.type, e.a, e.b]); }
    if (game.mode.done && phase === 'play' && choice.street) { rideOn(); return; }
    if (game.mode.done && phase === 'play') { if (!finishAt) { finishAt = game.tick + TICK_HZ; before = turned; } else if (game.tick >= finishAt) finish(); }
  }
  /* another player as they set themselves up. In a bus or a car they look as those do */
  const BARE = { color: undefined, deck: undefined, pants: undefined, hat: undefined, skin: undefined, kit: undefined, tall: undefined };
  function wear(p) {
    const w = p.look && p.kind === 'skater' ? wornOf(p.look) : null; if (p.figure && p.kind === 'skater' && F.dress) F.dress(p, w && w.style);
    Object.assign(p, BARE); if (w) { for (const k in BARE) p[k] = w[k]; if (!newSkater) p.kit = undefined; }
  }
  /* once a visit, whoever is online without a name is told so, when nothing else is being said */
  let nameless = 0;
  function askName(dt) {
    if (nameless < 0 || myName) return; const net = shared.session?.net; if (!net || !net.up || phase !== 'play' || !roaming() || menu.passing) { nameless = 0; return; }
    if ((nameless += dt) < ASK_NAME) return; nameless = -1; menu.showNotice(`You are Skater ${net.player}`, 'to everyone else', 'Set your name', () => { if (phase !== 'play') return; hold(); menu.showName(() => resume()); });
  }
  /* in a friend's car: where it is drawn, which the game is told too */
  function carOf() { const who = matchUp?.aboard, p = who && game.parts.net.peers(game.tick, peers).find((q) => q.id === who.driver); game.mode.show(p || null); return p || null; }
  let held = null; // you as you are drawn while time stands still
  let flown = null; // the clouds playground (play/level.js) has the camera
  /// Draws without stepping. dt in seconds moves the camera and effects, 0 holds them still.
  function draw(dt = 0, t = performance.now() / 1000) {
    if (phase === 'idle' || phase === 'clip' || phase === 'above') return;
    entities.begin(); let s = orbit, wet = 0, minute = defaultTod;
    if (game) {
      const g = game.mode; s = phase === 'rewind' && held ? held : between(g.body.s, alpha, prev, pose); if (rewind) { rewind.begin(); if (phase !== 'rewind' && entities.marks) entities.marks.at = rewind.past.last - 1 + alpha; } const air = s.air; s.kind = g.body.kind || s.kind; if (s.figure && F.dress) F.dress(s, street.me.style); minute = minuteAt(game.parts.session, game.tick);
      const a10 = Math.min(1, (((clockNow() + SLOW_EVERY - 1) % SLOW_EVERY) + alpha) / SLOW_EVERY); // tick was already advanced; traffic last moved on the tick before this one or up to 5 earlier
      const car = g.aboard ? carOf() : null, riding = !!g.ride || !!g.aboard; if (car) Object.assign(s, { x: car.x, y: car.y, z: car.z, h: car.h, speed: car.speed, vx: car.vx, vz: car.vz, kind: 'car' }); if (g.ride) s.kind = 'bus';
      else if (s.kind === 'skater') { if (newSkater) street.me.dressUp(s); else { s.color = street.me.color; s.deck = street.me.deck; } } // aboard a bus the traffic view draws, not a skater
      focus.x = s.x; focus.z = s.z; focus.y = drawY(s.y, s.air);
      const f = g.film || g; s.filming = !riding && f.filming && f.subject(aimed, a10) ? aimed : null; // the camera in the hand or on the hood points at them
      if (!riding && !(s.safeT > 0 && s.speed > 0.5 && g.status.timeMs !== 0 && (t * 6 | 0) % 2)) { drawOne(s); if (!s.kind || s.kind === 'skater') headWas = entities.headOf(s.id ?? '#0'); } // blinks while cars pass through after a fall
      s.head = headWas; // for the camera, which keeps the last one while the rider blinks
      drawPals(dt, s); mates.length = 0; g.actors.forEach((p, i) => { const c = crew[i], o = c ? between(p, alpha, c.prev, c.pose) : p; if (c) o.street = true; drawOne(o); /* moves like the skaters of the streets: render/easy.js */ if (m2(o, s) < CREW * CREW) mates.push(o); });
      const { npc, net, crowd: others } = game.parts; for (let i = 0; i < npc.n; i++) { const o = actorPose[i] || (actorPose[i] = {}); npc.view(i, a10, o); if ((o.x - s.x) ** 2 + (o.z - s.z) ** 2 < 90000) entities.skater(o); }
      if (others) crowdView.draw(others, s, a10, dt);
      const he = partner?.look(alpha, his); if (he) { he.look = HIS; he.kind = 'skater'; wear(he); drawOne(he); }
      mark.visible = cam.mode === 'pack'; mark.position.set(s.x, focus.y + 2.3 * ENTITY_SCALE, s.z); mark.scale.setScalar(ENTITY_SCALE);
      if (phase === 'rewind' && held) { rewind.draw(s, dt); if (net.online) { const drawn = s.air; s.air = air; net.beam?.(s); s.air = drawn; } } // sent as it is, before dress() made it smaller
      net.peers(clockNow(), peers); if (entities.marks) net.undone?.((id, after, upTo) => entities.marks.undone(id, after, upTo)); for (const p of peers) { wear(p); drawOne(p); if (rewind && p.warp && p.figure) rewind.aura(p, dt); } if (rewind) rewind.end(dt);
      const with1 = matchUp && phase === 'play' ? matchUp.frame(s, peers, dt) : ''; if (crewUp && phase === 'play') crewUp.frame(s, peers, dt); askName(dt);
      street.frame({ s, mode: roaming() ? g : null, live: phase === 'play', focus, eye: camera.position, dt, t });
      if (phase === 'play') message.frame(warning(s), dt); else message.hide(); focus.alpha = alpha; tview.update(focus, a10, dt, alpha); gateView.update(setup.gates === false ? null : (g.gates || null), focus, t, setup.gates === false ? null : (g.climbs || null)); const led = guide(s, dt, t);
      const under = world.surface(s.x, s.z, 0, 0, groundAt.o); wet = under.wet || 0; s.wet = wet; s.rough = (under.paved ?? under.onRoad) === false ? SHAKE.off : Math.min(1, (under.rough || 0) * (s.harsh || 1) + (s.flats || 0)); s.pave = under.pave || 0;
      if (!rewind?.look(s, dt)) { cam.update(s, dt, { others: cam.mode === 'pack' ? mates : g.actors }); rewind?.settle(dt); } if (!setup.stub?.length) { const up = (phase === 'pause' || phase === 'finish') && !!menu.screen && !menu.sees; hero.frame({ x: s.x, y: focus.y, z: s.z, ...BIG[s.kind] }, up, up ? freePart() : spare); } if (phase === 'play') { input.show(true, seat()); input.walks?.(roaming() && !game.mode.ride); input.exits?.(roaming() ? (game.mode.ride ? 'off' : '') : choice.street && (g.body.kind || 'skater') !== 'skater' && !g.done ? 'out' : ''); if (input.frame) input.frame(s, cam.eye); if (setup.tidy) offerHints(); lessons.frame(s, { open: roaming(), quiet: !!practise?.on }); practise?.frame(s); hud.hints = lessons.hints; const st = led || with1 ? { ...g.status, wrongWay: led ? false : g.status.wrongWay } : g.status; if (with1 && st.timeMs > 0) st[st.goal ? 'cue' : 'goal'] ||= with1; hud.update(st); if (sim2Hud) { const show2 = !riding && (g.body.kind || 'skater') === 'skater'; sim2Hud.show(show2); if (show2) sim2Hud.update(g.body); } /* the guide says it better */ audio.update(s, g.status, game.parts.traffic); } else { lessons.hide(); practise?.hide(); sim2Hud?.show(false); }
    } else { focus.x = s.x; focus.z = s.z; focus.y = drawY(s.y); cam.update(s, dt, { others: [] }); }
    entities.end(dt); surroundings(dt, t, wet, minute);
    tags.begin(); if (game) for (const p of peers) if (!crewUp?.has(p.id)) tags.add(p); tags.end(); // once the camera has drawn, so that the names sit on this frame
    if (mateView && game) { const free = phase === 'play' && roaming() && !game.mode.ride && !practise?.on; const here = matchUp?.aboard?.all; mateView.update(crewUp.mates.filter((q) => !here?.includes(PEER_ID + q.id)).map((q) => { const p = peers.find((o) => o.id === PEER_ID + q.id); return p && !q.map ? { ...q, p } : q; }), s, free, crewUp.canCall); }
  }
  /// The run that is dressed for a skate event: in a race, and with everyone out for one (the crowd chosen at the top).
  function eventRun() { return game && (game.modeId === 'race' || hilltop?.value.crowd === 'event') ? game.route : null; }
  function surroundings(dt, t, wet, minute = game ? minuteAt(game.parts.session, game.tick) : defaultTod) {
    if (outside.fogAt && fx.setFog) fx.setFog(outside.fogAt(focus.x, focus.z));
    if (trackDir) { focus.eye = camera.position; focus.camera = camera; }
    if (flown) { flown(camera); focus.x = camera.position.x; focus.z = camera.position.z; } // the fine ground is where the camera is
    if (laserGroup && laserGroup.userData.refine) laserGroup.userData.refine(camera.position);
    const ms = outside.epochMs ? outside.epochMs() : trackDir ? levelTime() : Date.UTC(2026, 9, 1, 7) + minute * 60000; sky.setTime(ms);
    if (clouds && sky.setCloud) sky.setCloud(clouds.air(ms)?.low || 0); sky.update(); city.update(focus, t); roads.update(focus, game ? world.minute : 0, phase === 'above'); if (edgeView) edgeView.update(focus); if (fenceView) fenceView.update(focus); if (courseView) courseView.update(focus, eventRun(), game?.mode.front); fx.update(focus, dt, wet); if (roadAir) roadAir.update(focus, dt, fx.weather, fx.fog);
    const air = rewind && rewind.haze < 1 ? scene.fog : null, thick = air?.density; if (thick) air.density = thick * rewind.haze;
    if (render) render(scene, camera); else if (clouds) clouds.render(ms, sky.dome, sky.light.night); else if (fx.render) fx.render(); else if (sky.render) sky.render(renderer, scene, camera); else renderer.render(scene, camera);
    if (thick) air.density = thick; if (!render) smear();
  }

  return {
    /// The last minutes ridden, without the raw thumb points: city/trail.js keeps a copy in case the page dies.
    recent: () => { const f = rides.file({ made: new Date().toISOString() }); for (const q of f.rides) q.touches = []; return f.rides.length ? f : null; },
    /// The ids of what can be played here.
    modes: modes.map((m) => m.id),
    /// The one Settings page, over a map that stands in front of the game; back() once it is left.
    showSettings: (back) => menu.showSettings(() => { menu.hide(); back(); }),
    /// Say something to the player, in passing.
    say: (text) => hud.toast(text),
    /// Friends, for the map: mates, caller, spot(id), heard(id) of open/crew.js, or null. approach(): once a frame on the way down, so that the others' city is there on landing.
    get crew() { return crewUp; }, /** An event a friend has offered and that is about to begin, as open/match.js has it, or null */ get offer() { const o = matchUp?.open; return o && o.note === 'Join' ? o : null; }, approach() { if (aloft) { coming = performance.now(); shared.session?.pump(false); } },
    /// The site has a newer version: f() loads it. The pause menu of a free ride offers it.
    newer,
    /// A page that draws the picture itself calls this once it is done.
    smear, early: () => blur?.early() || null,
    start, title, pause, resume, stop, dispose, frame, /** It waited unseen under the map (setup.unseen), and now somebody looks. */ seen() { showCredit(8000); if (phase === 'play') audio.resume(); }, draw, resize, hold, /** f(camera) places the camera of every frame, null gives it back */ fly(f) { flown = f; },
    get phase() { return phase; }, get focus() { return focus; }, get meta() { return meta && Number.isFinite(meta.x0) ? { x0: meta.x0, y0: meta.y0, crs: meta.crs } : null; }, get middle() { return meta ? { lat: meta.lat, lon: meta.lon } : {}; }, get me() { return street.me; }, get body() { return game && game.mode.body; }, get game() { return game; }, get choice() { return choice; }, get goal() { return street.goal; }, /** The map of a level (open/aloft.js), once it was opened; up() goes there. */ get map() { return map; }, up: () => goUp(), above, out, /** Loads the map of a level, unseen. */ readyMap: () => (trips ? loadMap().then((m) => { map ||= m; }) : null), get partner() { return partner; }, get rewind() { return rewind; }, street,
    /// Clips: watch(id) one of clips(), cinema has the one that is on.
    watch: (id) => watch(id, () => pauseMenu()), /** A clip that is not in the store (play/ride.js). */ showClip: (clip, said, done = () => {}) => watch(0, () => { done(); pauseMenu(); }, said, clip), get ground() { return data.worldId; }, clips: () => clips, cinema, saveRide: () => saveRide(() => pauseMenu()),
    from: F.from, renderer, camera, scene, world, routes, clouds, get online() { return shared.session; }, shared,
    /// The running city the player is in: { session, tick }, or null.
    get running() { return using && using.session ? using : null; }, events: seen, log,
    /// The follow cam, for tests.
    cam,
    /// For scripted play: read(f) takes the controls from f(input) instead of the player, step(n) runs n ticks at once.
    read(f) { readInput = () => f(input); },
    step(n) { for (let k = 0; k < n && game; k++) tick(); alpha = 1; pump(); },
  };
}
