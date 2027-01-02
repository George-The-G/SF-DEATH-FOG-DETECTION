import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadGround, groundGeometry, footings, readFrom } from './city/ground.js';
import { createFog } from './fog.js';
import { GPU, createRenderer, fallBack, engine, straws } from './gpu/index.js'; // WebGPU on beta, where it works (gpu/map.js)
import { pickCity, placeOf, withOthers } from './city/cities.js'; // the ways to build the city
import { pickCloud, startCloud } from './clouds/registry.js'; // the ways to draw the volumetric clouds (they fall back to fog.js sheets by themselves)
import { createStreets } from './city/streets.js';
import { loadStreets } from './game/world/roads.js';
import { createFlyover, FLY, smooth } from './city/flyover.js';
import { onOutward, reachOf } from './city/outward.js';
import { whenPad } from './ui/padnav.js';
import { wetGround } from './city/water.js';
import { createRise, inSteps, stillMoment } from './city/rise.js';
import { watchRest } from './city/rest.js';
import { spared } from './held.js';
import { takeLink, keepCrew, readCrew } from './game/net/invite.js';
import { keepWanted } from './game/net/switch.js';
import { createTrail, backWords } from './city/trail.js';
import { listWithEnds } from './game/world/ends.js';
import { ICON_SKATE_PLAY, ICON_FOG_PLAY, ICON_FOG_PAUSE, ICON_PLAY, ICON_PAUSE, ICON_SKATER, ICON_LAYERS, ICON_WORLD, MENU_ICONS } from './icons.js';
import { letGo, dropChip } from './city/letgo.js';
import { long, height, tempNum, tempUnit, speedNum, speedUnit, rain, onUnits } from './game/core/units.js';

/* ------------------------------------------------------------------ config */
const SRC_Q = new URLSearchParams(location.search).get('src');
const SRC_DIRS = SRC_Q === 'mock' ? ['replay_mock/'] : SRC_Q === 'synth' ? ['replay_synth/'] : ['replay/', 'replay_mock/']; // synth = tools/make_synthetic_ribbons.py fixture
const QP = new URLSearchParams(location.search);
const UI2 = QP.get('ui') !== '1'; // redesigned chrome (body.ui2) for everyone; ?ui=1 keeps the old chrome (replay only), see UI_REDESIGN_PLAN.md
if (UI2) document.body.classList.add('ui2');
let BX = null; // data layers (beta_ui.js), loaded with import() only when UIX (promoted public output, or ?beta=1); null otherwise
let RNG = null; // ui2 live: visible frame window {lo, hi} of the time bar (null = every frame)
const BENCH = UI2 && QP.has('bench'); // ?bench=1: the benchmark flight (play/bench.js), in recorded weather that is read like the live one
const LIVE = UI2 && (BENCH || !(QP.get('live') === '0' || QP.has('night') || QP.has('src'))); // live data is the default; ?live=0, ?night=<id> or ?src= open the past-night replays
const BETA = QP.has('beta') && QP.get('beta') !== '0'; // ?beta=1: the beta preview channel (live_beta/, the NEXT settings under test) with a Beta tag; never the default
/// Per-feature beta gate: `?beta=1&feat=<slug>` enables opt-in features; `?feat=-<slug>` disables opt-out features.
const FEAT_TOKENS = (QP.get('feat') || '').split(',').map((s) => s.trim()).filter(Boolean);
function featOn(slug, defaultInBeta = false) {
  if (!BETA) return false;
  if (FEAT_TOKENS.includes('-' + slug)) return false;
  if (FEAT_TOKENS.includes(slug)) return true;
  return defaultInBeta;
}
window.__featOn = featOn;
/* Released to everyone (since 2026-12-27): on for beta and the public page alike, off with ?feat=-<slug>. A feature still being tried uses featOn. */
const shipped = (slug) => !FEAT_TOKENS.includes('-' + slug);
const MENUS = shipped('menus'); // shorter menus, on the map (menus.js) and while skating (game/ui/menu.js); ?feat=-menus keeps the old ones.
const ONETRIP = shipped('onetrip') && shipped('overworld') && shipped('drop') && !spared(); // between San Francisco and the Overworld without a new page (overworld_drop.js, overworld_lift.js)
/* San Francisco builds itself up in view: the cover goes as soon as ground and houses stand, then streets, sky and fog come up (city/rise.js) */
const RISE = shipped('rise') && UI2 && !BENCH;
const REACH = ONETRIP && UI2 ? () => reachOf(innerWidth / innerHeight) : null; // how far out this map goes before the Overworld takes over (city/outward.js)
const OVERWORLD = shipped('overworld'); // the Overworld (overworld.html), this map zoomed out until the roads elsewhere show: a button on the right, or zooming out past the end; ?feat=-overworld leaves it out
const NEWPB = BETA || QP.get('classic') !== '1'; // new playback for everyone: real time by default, chevron speed button, buses on the simulation clock; ?classic=1 brings back the old 1x/4x/16x control
const FOGV = QP.get('fog') !== 'sheets'; // volumetric fog (and the sky that lights it) for everyone; ?fog=sheets gets the old sheets back
/* opened by the Overworld in a frame, on the way down from there (overworld_drop.js) */
const HOST = (() => { try { const h = window.parent !== window && window.parent.__drop; return h && h.frame === window.frameElement ? h : null; } catch { return null; } })(); HOST?.here(); // before anything is waited for: the Overworld gives up on a page that has loaded and said nothing
/* The data layers UI (beta_ui.js) is on for everyone whose public live output says it was built with the promoted settings (status.json "promoted", written by `build --promoted`).
   If the scheduled job falls back to the old settings (or DEATHFOG_LIVE_PROMOTE is false) that flag is absent and the page is exactly the old public page. ?beta=1 is unchanged. */
const PROMO_P = BETA ? Promise.resolve(null) : (() => { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 5000); return fetch(BENCH ? 'play/weather/status.json' : 'live/status.json', { cache: 'no-store', signal: ac.signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null).finally(() => clearTimeout(tm)); })();
const PST = await PROMO_P; // the public live status (small); bootLive reuses it
const PROMO = !!(PST && PST.promoted && !BETA);
const UIX = BETA || PROMO; // data layers UI on
const RAMP = [[0, '#3a8696'], [18, '#6fb09f'], [24, '#f4e04d'], [50, '#f2c230'], [65, '#ee8a2c'], [80, '#d9531e'], [90, '#b3202f'], [100, '#7a0f3b']];
const CATS = ['dry', 'damp', 'slick', 'wet', 'icy-fog'];
const $ = (id) => document.getElementById(id);
$('flyhdr').querySelector('.ic').innerHTML = ICON_SKATE_PLAY;
$('play').querySelector('.ic').innerHTML = ICON_FOG_PLAY;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const EX = 1.5; // vertical exaggeration (terrain, buildings, streets, fog all share it)
const isTouch = matchMedia('(pointer: coarse)').matches;

/* ---- performance options (everyone; ?perf=0 turns all of it off). Settings > Performance. See docs/perf/README.md.
   lod: far buildings drawn as roofs only. dynres: lower resolution while the camera moves. aa: smooth edges. ondemand: draw only when something changed (?ondemand=0 turns it off).
   URL overrides: ?lod=0|1 &dynres=0|1 &aa=0|1. Saved choices live in localStorage 'df3.perf'; a choice the user never made stays undefined, so the automatic rules still apply. */
const PERFON = QP.get('perf') !== '0'; // on for everyone since 2026-11-14 (George approved); ?perf=0 gives the old code path for comparison
const FAR_TINT = 0.92; // far roofs are a little darker so the average brightness does not jump when walls disappear (tuned by image diff)
const PSTORE = 'df3.perf';
const perfLoad = () => { try { return JSON.parse(localStorage.getItem(PSTORE) || '{}') || {}; } catch (e) { return {}; } };
const perfSave = (o) => { try { localStorage.setItem(PSTORE, JSON.stringify(o)); } catch (e) { /* not persisted */ } };
const PERF = { lod: true, dynres: false, aa: true, ondemand: PERFON && QP.get('ondemand') !== '0', stored: PERFON ? perfLoad() : {}, weak: false, scale: 0.7, auto: false };
let dirty = 2, lastRenderT = 0, frameNo = 0; // render-on-demand: frames still to draw, time of the last draw
const invalidate = (n = 2) => { if (n > dirty) dirty = n; };

function hexRgb(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); }
function rampColor(v) {
  v = clamp(v, 0, 100);
  for (let i = 1; i < RAMP.length; i++) {
    if (v <= RAMP[i][0]) {
      const a = hexRgb(RAMP[i - 1][1]), b = hexRgb(RAMP[i][1]), t = (v - RAMP[i - 1][0]) / (RAMP[i][0] - RAMP[i - 1][0]);
      return a.map((x, k) => x + (b[k] - x) * t);
    }
  }
  return hexRgb(RAMP[RAMP.length - 1][1]);
}
const rgbCss = (c) => `rgb(${c.map((x) => Math.round(x * 255)).join(',')})`;
document.querySelectorAll('.ramp').forEach((e) => { e.style.background = `linear-gradient(90deg, ${RAMP.map(([s, c]) => `${c} ${s}%`).join(',')})`; });
const glslRamp = (() => {
  const col = (h) => `vec3(${hexRgb(h).map((x) => x.toFixed(4)).join(',')})`;
  let s = 'vec3 ramp(float v){ v=clamp(v,0.,100.);\n';
  for (let i = 1; i < RAMP.length; i++) {
    s += `if(v<=${RAMP[i][0].toFixed(1)}) return mix(${col(RAMP[i - 1][1])},${col(RAMP[i][1])},(v-${RAMP[i - 1][0].toFixed(1)})/${(RAMP[i][0] - RAMP[i - 1][0]).toFixed(1)});\n`;
  }
  return s + `return ${col(RAMP[RAMP.length - 1][1])};}\n`;
})();

/* ------------------------------------------------------------------ status UI */
const overlay = $('overlay');
/* Where the player was and how the last visit ended (city/trail.js). If the page went away during a ride, the cover stays up until they stand on that street again. */
const TRAIL = createTrail({ page: (import.meta.url.match(/\d{10}-[0-9a-f]{4,}/) || [''])[0] }), GOBACK = !!TRAIL.back && UI2 && !BENCH && QP.get('street') !== '0' && !QP.has('route');
const BUILT = pickCity(BETA, QP); // how the city is built (city/cities.js: one word there rolls another one out); on beta ?city=<id> picks, ?city=today on both pages
/* One rides with others in the page's own city; ?feat=-owncity: in the old one, as before 2026-12-30. PLACE: whom one meets in this page's city (cities.js placeOf), null: nobody */
const OWNCITY = shipped('owncity'), PLACE = placeOf(BUILT.id, BETA, OWNCITY);
/* A friend's link (?crew=<code>, game/net/invite.js): straight down to the street, online, where the game takes the player to their friend. If online play is in another city than this page's, the page opens again there first */
const FRIENDS = shipped('friends'), LINK = FRIENDS && UI2 && !BENCH && QP.get('street') !== '0' ? takeLink(location.search) : null;
if (LINK) {
  keepCrew(() => sessionStorage, LINK.code, Date.now()); keepWanted(() => localStorage, true); const kept = readCrew(() => sessionStorage).code === LINK.code; // where nothing can be kept the code stays in the address
  if (PLACE === null) location.replace(withOthers(kept ? LINK.search : location.search, true, OWNCITY) + location.hash); else if (kept) history.replaceState(history.state, '', (LINK.search || location.pathname) + location.hash);
}
const INVITED = FRIENDS && PLACE !== null && UI2 && (!!LINK || readCrew(() => sessionStorage).fresh);
/* ?clip=<id>: a clip of the city, opened from a level (showClips in game/app.js). It is watched on the street */
const SHOW = UI2 && !BENCH && /^\d+$/.test(QP.get('clip') || '') ? +QP.get('clip') : 0;
let covered = GOBACK || INVITED || !!SHOW;
const uncover = () => { if (!covered) return; covered = false; const c = document.documentElement.classList; c.replace('df-back', 'df-there'); setTimeout(() => c.remove('df-there'), 600); if (overlay.classList.contains('hide')) $('status').textContent = ''; };
if (covered) { document.documentElement.classList.add('df-back'); setTimeout(uncover, 45000); }
function setStatus(msg, err) {
  if (err) HOST?.failed();
  $('status').textContent = msg;
  overlay.classList.toggle('err', !!err);
  $('retry').hidden = !err;
  if (err) overlay.classList.remove('hide');
}
$('retry').onclick = () => location.reload();
function toast(msg) { // non-fatal notice (reuses the badge)
  const b = $('badge'); b.textContent = msg; b.hidden = false;
}
window.addEventListener('error', (e) => { if (/ResizeObserver loop/.test(e.message || '')) { e.stopImmediatePropagation(); return; } /* harmless browser notice: layout settled over two frames */ if (overlay.classList.contains('hide')) toast('Something went wrong: ' + (e.message || 'error')); });

function webglOk() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
if (!webglOk()) { setStatus('This page needs WebGL, which your browser or device has disabled.', true); throw new Error('no webgl'); }

async function getJSON(url, opt) { const r = await fetch(url, opt); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.json(); }
async function getBuf(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.arrayBuffer(); }
function withTimeout(p, ms, what) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + ' timed out')), ms))]); }

/* ------------------------------------------------------------------ scene */
const canvas = $('gl');
const RENDERER = { canvas, antialias: !PERFON, powerPreference: 'high-performance' }, renderer = GPU ? await createRenderer(THREE, RENDERER) : new THREE.WebGLRenderer(RENDERER); // edges are smoothed in an own multisampled target (see aaRender), not by the canvas
/* a phone short of memory can take the picture away. Often it gives it back; if not, start the page again, which puts the player back on their street */
function lostForGood() {
  if (TRAIL.mayReload()) { location.reload(); return; } if (fallBack('the picture was lost again and again')) return;
  uncover(); setStatus('This device keeps losing the picture. Closing other apps or tabs can help.', true); $('retry').textContent = 'Reload'; document.documentElement.classList.add('df-back'); // over the street too
}
let freed = false; // given back for another place (overworld_lift.js)
canvas.addEventListener('webglcontextlost', () => { if (freed) return; if (asleep && window.__lift?.alive) { window.__lift.free(); return; } TRAIL.lost(true); clearTimeout(TRAIL.wait); TRAIL.wait = setTimeout(() => { if (!document.hidden) lostForGood(); else document.addEventListener('visibilitychange', lostForGood, { once: true }); }, 4000); });
canvas.addEventListener('webglcontextrestored', () => { clearTimeout(TRAIL.wait); TRAIL.lost(false); TRAIL.fail('picture lost and given back'); invalidate(8); });
const BASE_PR = Math.min(devicePixelRatio || 1, isTouch ? 2 : 1.75);
renderer.setPixelRatio(BASE_PR);
/* Older or weaker phones: lower resolution while moving starts on, newer ones start off (and turn on by themselves if their frames are slow, see dynResTick).
   Heuristic: touch device with little memory, few cores, or a known older GPU family. iOS hides the GPU model, so only memory and cores can tell there. */
function weakDevice() {
  if (!isTouch) return false;
  try {
    const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info'), g = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const mem = navigator.deviceMemory || 0, cores = navigator.hardwareConcurrency || 0;
    if (mem && mem <= 3) return true;
    if (/Mali-(4|T|G[1-5]\d?\b)|Adreno( \(TM\))? ?[2-5]\d\d\b|PowerVR|SGX/i.test(g)) return true;
    if (cores && cores <= 4) return true;
  } catch (e) { /* unknown: treat as capable */ }
  return false;
}
if (PERFON) {
  PERF.weak = weakDevice();
  const q = (k) => { const v = QP.get(k); return v === '1' ? true : v === '0' ? false : undefined; };
  const pick = (...a) => a.find((v) => v !== undefined);
  PERF.lod = pick(q('lod'), PERF.stored.lod, true); PERF.dynres = pick(q('dynres'), PERF.stored.dynres, PERF.weak); PERF.aa = pick(q('aa'), PERF.stored.aa, !PERF.weak);
}
const scene = new THREE.Scene();
scene.background = new THREE.Color('#070b14');
const camera = new THREE.PerspectiveCamera(50, 1, 8, 90000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.48; controls.minDistance = 60; controls.maxDistance = 32000;
controls.screenSpacePanning = false;
controls.addEventListener('change', () => invalidate());

const hemi = new THREE.HemisphereLight(0x8fa8d8, 0x2a3348, 1.6); scene.add(hemi);
const moon = new THREE.DirectionalLight(0xc8d4ff, 2.2);
moon.position.set(-6000, 9000, 5000); scene.add(moon);
const amb = new THREE.AmbientLight(0x202840, 0.8); scene.add(amb);
/* Sky (sky.js): live sun, moon, stars for the time on screen; it also lights the volumetric fog. The perf HUD (&hud=1) is beta only. */
let SKY = null;
/// Beside the fog in the map's layers: the constellations' lines always, or only after a longer stop (nightsky.js).
function figureSwitch(F) {
  const l = document.createElement('label'); l.className = 'bx-tall'; l.innerHTML = '<input type="checkbox" id="figtoggle"><span><i class="bx-tt"><b>Constellation lines</b><small>Off shows them after a longer stop</small></i></span>';
  const box = l.firstChild; box.checked = F.on; box.addEventListener('change', () => { F.set(box.checked); invalidate(4); }); $('fogtoggle').closest('.tgs').append(l);
}
if ((FOGV && QP.get('sky') !== '0') || (BETA && QP.get('hud') === '1')) { // live sky (it also lights the fog); ?sky=0 turns it off
  import('./sky.js').then((m) => m.createSky({ THREE, scene, camera, renderer, starsUrl: 'stars.bin', night: shipped('nightsky'), sky: QP.get('sky') !== '0', hud: BETA && QP.get('hud') === '1' }))
    .then((s) => { SKY = s; if (s.figures) figureSwitch(s.figures); if (FOGV) s.setExtra(() => fog.info()); return BEGUN; }).then(() => { if (night) skyTime(curF); else if (LIVE) { SKY.setTime(Date.now()); invalidate(3); } }).catch((e) => console.warn('sky unavailable', e)); // the live sky is now's, also before the weather is in
}
/* Live buses (buses.js): the two skate shuttles, bus-stop shelters with pinned arrival popups. Two ways in:
   - beta preview: ?beta=1&buses=1 (works with no feed: simulated MOCK buses, labelled)
   - everyone: as soon as data/bus_config.json has a feed address ("api", our Cloudflare Worker). With no address the public page does not fetch buses.js at all, and ?buses=0 turns it off. */
let BUSES = null;
(async () => {
  const dbgEl = QP.get('busdebug') === '1' ? Object.assign(document.createElement('div'), { id: 'busdbg' }) : null; // ?busdebug=1: a readout of what the bus code sees, for checking the live feed
  if (dbgEl) { dbgEl.style.cssText = 'position:fixed;left:8px;top:80px;z-index:60;max-width:340px;font:11px/1.35 ui-monospace,monospace;color:#e8eef4;background:rgba(9,15,28,.92);border:1px solid #2a3745;border-radius:8px;padding:6px 8px;white-space:pre-wrap;pointer-events:none'; document.body.appendChild(dbgEl); dbgEl.textContent = 'buses: reading data/bus_config.json'; }
  if (BENCH) return; // the real buses are elsewhere on every visit
  let on = BETA && QP.get('buses') === '1'; // ?beta=1&buses=1 also works without a feed address (demo buses)
  if (!on && QP.get('buses') !== '0') { try { on = !!(await getJSON('data/bus_config.json')).api; } catch (e) { on = false; if (dbgEl) dbgEl.textContent = 'buses: cannot read data/bus_config.json (' + e.message + ')'; } }
  if (!on) { if (dbgEl && !/cannot/.test(dbgEl.textContent)) dbgEl.textContent = 'buses: OFF (no feed address in bus_config.json, or ?buses=0)'; return; }
  if (dbgEl) dbgEl.textContent = 'buses: loading buses.js';
  if (RISE) await STANDS; // their timetable is 2 MB, the city goes first
  return import('./buses.js').then((m) => m.createBuses({ THREE, scene, camera, controls, canvas, EX, getJSON, ground: (x, z) => (terrainH ? terrainH.at(x, z) : null), getTerrain: () => terrainH, getCol: () => buildingsMesh && buildingsMesh.userData.col, getG: () => G, getRoad: () => rib && rib.worldRoad, getDist: () => camera.position.distanceTo(controls.target), QP, toast, replay: NEWPB }))
    .then((b) => { BUSES = b; if (dbgEl) { const show = () => { dbgEl.textContent = 'buses: loaded\n' + JSON.stringify(b.debug(), null, 1).replace(/[{}\\"]/g, ''); }; show(); setInterval(show, 1500); } });
})().catch((e) => { console.warn('buses unavailable', e); const d = document.getElementById('busdbg'); if (d) d.textContent = 'buses: FAILED ' + (e && e.message); });
/* The city view (city/join.js): the game's look and detail on this map, the running city over it, and joining it at street level. Made on every visit once the first picture is up; ?street=0 leaves it out. */
let drawnUp; const STANDS = new Promise((r) => { drawnUp = r; }); // the ground and the houses are there
let hurry = false, offered = 0; // hurry: somebody wants to skate now; offered: when the Overworld was told that it may fly in
const hands = RISE ? watchRest(window) : null, still = RISE ? stillMoment({ busy: () => !!led || !!flight || (HOST && !asleep && performance.now() - offered < 1200), hands, hurried: () => hurry }) : async () => {};
let begin; const BEGUN = new Promise((r) => { begin = r; }); // everything in this file is defined
const UP = createRise({ on: RISE, fog: (k) => { if (fog.setMix) fog.setMix(k); }, draw: () => invalidate(2), uncover: () => { if (!overlay.classList.contains('err')) overlay.classList.add('hide'); } });
let led = null, asleep = false; // led: the Overworld holds this page; asleep: ready under the map, nobody looks yet. Defined early: timers and the wheel ask for it while the page still loads
let CL = null, clBusy = null, wetRib = null, marks = true; // wetRib: street wetness of a past night, as loaded (the live one is in LV)
function cityHost() {
  const tq = (f) => Math.min(f, night.n_frames - 1);
  return {
    morePoses: shipped('poses'), // the skaters' new movement, every key frame (game/render/frames.js) and the lean into turns; ?feat=-poses shows the ones before.
    get tapStreets() { return longPress(); }, // a short tap on a street chooses it as the start (city/guide.js); on the plain page that tap opens the card of the street
    newSkater: shipped('newskater'), // the skater whose slides and body are worked out by physics and rules (game/skater/) as the player; ?feat=-newskater brings today's back
    sim2: shipped('sim2'), // the realistic skater, four wheels and a body with weight (game/skater/player2.js); ?feat=-sim2 brings the one before back
    strangers: shipped('strangers'), // the other skaters on the street move like your new skater, from a table instead of physics, and those near you wear hoodies, caps and helmets (game/render/easy.js); ?feat=-strangers shows the ones before
    wearIcon: shipped('wearicon'), // the wheels of your own board at a glance on the street, a tap opens your boards, and wheels can be set not to wear (game/ui/wear.js); ?feat=-wearicon leaves it out
    falls: shipped('falls'), // a fall is worked out, a body with weight that tries to save itself and can be steered (game/skater/fallen.js); ?feat=-falls brings the ones before back
    parking: BUILT.id !== 'today' && shipped('parking'), // not in the old city: the server knows no parked cars there. beta: fewer parked cars, unevenly spread and some in driveways; one runs into them, and a bus on the boost goes through them and the traffic (game/world/parking.js); ?feat=-parking shows the ones before.
    place: PLACE, ownCity: OWNCITY, // with whom one rides online (city/cities.js)
    crowds: shipped('crowds'), // groups of mixed sizes, now and then a parade, and short huddles at bus stops instead of long queues (game/npc/); ?feat=-crowds shows the ones before. Online has none of it.
    friends: FRIENDS && (LINK ? LINK.code : true), // riding online with friends (game/open/crew.js); ?feat=-friends leaves it out.
    travel: shipped('travel'), // a crew changes to another level together (game/open/crew.js, game/net/places.js); ?feat=-travel leaves it out
    tidyMenus: MENUS, // a shorter pause menu, with the settings behind one button
    graphics: { get: () => $('tm-picture')?.value ?? null, set: (v) => { const s = $('tm-picture'); if (s) { s.value = v; s.dispatchEvent(new Event('change')); } } }, // the map's own choice (menus.js), so the two cannot differ
    pads: shipped('pads'), // a controller has controls of its own, button names on screen and rumble (game/ui/pad.js); ?feat=-pads brings the plain ones back
    cloth: shipped('cloth'), // the clothes of your skater and of friends are real cloth that flaps in the wind and at speed (game/render/garments.js); ?feat=-cloth brings the stiff ones back. storm=1 lets a storm blow in the streets, to look at it
    rewind: shipped('rewind') && (Number(QP.get('rewind')) || true), // back in time in the middle of a ride (game/open/rewind.js); ?feat=-rewind takes the button away, ?rewind=30 keeps 30 seconds instead of 20
    spots: shipped('spots'), // Save spot while choosing a moment, and the flag that takes you back there at once (game/open/rewind.js); ?feat=-spots leaves it out
    fastCam: shipped('fastcam'), // the lower, wider follow cam, the blur and their sliders (game/render/feel.js); ?feat=-fastcam brings the view before back
    clipCam: shipped('clipcam'), // the Camera button and third person on the clip screen (game/render/lens.js CAM), and your own rides among the clips (game/core/reel.js); ?feat=-clipcam leaves it out.
    slices: featOn('slices', true), // what he was asked and what his body did is kept with your own rides, and a few seconds can be cut out for the form check page (game/open/slice.js); beta only, ?feat=-slices leaves it out
    poles: shipped('poles'), // the city's real utility poles and wires (city/poles.js) in place of the made-up ones; ?feat=-poles shows the ones before.
    greens: shipped('greens'), // all measured trees as far as one can see them, in nine kinds (game/render/trees.js); ?feat=-greens shows the ones before.
    split: SPLIT, // to the split screen, from the pause menu; beta, on a computer
    report: BETA, // the ride file for a problem report is for testers, not for the public page
    THREE, scene, camera, controls, canvas, renderer, getJSON, invalidate, flyTo, meta: () => meta, runs: () => ROUTES.map((R) => R.def), selected: () => selRoute, select: (i) => selectRoute(i, true), flying: () => !!flight, crew: () => (fly ? fly.crew : aim ? aim.crew : null), seed: BENCH ? 20261224 : undefined,
    heightAt: (x, z) => (terrainH ? terrainH.at(x, z) : 0), quality: () => (isTouch ? 'low' : 'med'), streetRatio: () => streetRatio(), // the canvas itself has no antialiasing, so a desktop draws a little finer
    startIso: () => night.start_iso, minutes: () => curF * night.step_min, frame: () => tq(curF), epochMs: () => simEpoch() * 1000, fogOn: () => $('fogtoggle').checked, weather: () => weather, fogVolume: () => FOGV && fog.tier > 0,
    wet: () => (LV && LV.u8 ? { data: LV.u8, frames: LV.nf, cols: LV.ST, stepMin: night.step_min } : wetRib && useRib ? { data: wetRib, frames: night.n_frames, cols: wetRib.length / night.n_frames, stepMin: night.step_min } : null),
    fogSheet: (f) => {
      if (!LV) return night.fog ? { url: base + night.fog, grid: night.fog_grid, first: 0, every: night.fog_grid.frame_min / night.step_min } : null;
      const k = LV.idx.frame_ranges.findIndex(([a, b]) => f >= a && f < b); return k < 0 ? null : { url: base + LV.idx.fog_files[k] + LV.V, grid: { ...LV.idx.fog_grid, rows: LV.idx.fog_grid.rows[k] }, first: LV.idx.frame_ranges[k][0], every: LV.idx.fog_grid.frame_min / LV.idx.step_min };
    },
    calm: () => { stopFly(); if (BUSES) BUSES.unfollow(); hideTip(); closePicker(); setSheet(false); if (NEWPB && playing && speed !== 1) { dirSign = 1; setSpeedIdx(0); } }, // going down: the clock runs at real time
    /* city/oneworld.js: the parts of the map that take on street detail */
    lights: { hemi, moon, amb }, ramp: glslRamp, sky: () => SKY, terrain: () => terrainMesh,
    ground: () => GROUND, laser: () => DRAWN, dress: (boxes, polys) => { DRESS = [boxes, polys]; if (buildingsMesh) buildingsMesh.userData.dress(boxes, polys); invalidate(4); },
    get streets() { return rib; },
    nearAir: FOGV && CLOUD.near || 'haze', // near the street: clouds overhead or the haze that stands in for them, and whether the weather's own haze is drawn (clouds/registry.js)
    fogMix: (k) => { UP.mix(k); }, fogStreet: (k) => { if (fog.setStreet) fog.setStreet(k); }, fogAir: (k, glow) => { if (fog.setAir) fog.setAir(k, glow); }, airNow: () => fog.air || 1, touch: isTouch, setCut: (m) => { LODS.cut = m; }, showMarks: (v) => { marks = v; },
    trail: () => ({ ...TRAIL.report(), ride: TRAIL.ride }),
    take: () => { flight = null; controls.enabled = false; if (BUSES) BUSES.hide(); }, // the city view moves the camera
    give: (target) => { controls.target.copy(target); controls.enabled = true; camera.near = 8; resize(); applyTime(true); invalidate(4); },
  };
}
const lifePref = (v) => { if (BENCH) return true; try { if (v !== undefined) localStorage.setItem('df-skaters', v ? '1' : '0'); return localStorage.getItem('df-skaters') !== '0'; } catch { return true; } };
function cityView() {
  if (RISE && !GROUND && UI2 && QP.get('street') !== '0') { hurry = true; next(); const say = 'Getting the street ready…', on = setTimeout(() => { if (!covered) toast(say); }, 400); return STANDS.then(() => (GROUND ? cityView() : null)).finally(() => { clearTimeout(on); if ($('badge').textContent === say) $('badge').hidden = true; }); } // the finer ground is still on its way: now it goes first
  if (!GROUND || !UI2 || QP.get('street') === '0') return Promise.resolve(null); // the old look (?ui=1) has no place for its controls
  return clBusy || (clBusy = import('./city/join.js').then((m) => m.createCityView(cityHost(), { show: lifePref() })).then((c) => { CL = c; c.setOn(lifePref()); return c.awake; }).catch((e) => { console.error(e); clBusy = null; toast('Part of the city could not load. Check the connection and reload.'); }));
}
function streetLife() { // the Skaters button: what moves in the city, shown or hidden. Before the city is awake the choice waits for it
  if (CL && CL.holds) return Promise.resolve(CL);
  const v = lifePref(!lifePref()); if (CL) CL.setOn(v); $('lifebtn').classList.toggle('on', v); return cityView();
}
/* The switches on the right (ui/bare.css): fog (foglab.js adds it), skaters, layers (ui2Build adds it). They stand on the bottom bar, whatever its height. */
const rail = document.createElement('div'); rail.id = 'rail';
if (UI2) {
  document.body.appendChild(rail);
  /* A phone's safe area can change after loading: the bar then moves up without changing size, which no observer of the bar sees. The strip below it has that height (ui/bare.css), so it is watched too. */
  const under = document.createElement('i'); under.id = 'dockunder'; document.body.appendChild(under);
  const dockRO = new ResizeObserver(() => document.documentElement.style.setProperty('--cl-dock', Math.max(0, innerHeight - $('dock').getBoundingClientRect().top) + 'px'));
  dockRO.observe($('dock')); dockRO.observe(under);
}
/* two controllers or more on one computer: a view for each (party.html). Not for phones, and not in one of those views */
const SPLIT = featOn('split', true) && !isTouch && !window.__seat ? () => { top.location.href = new URL('party.html', location.href).href; } : null;
whenPad(window, () => import('./padmenus.js').then((m) => m.cityPad({ camera, controls, canvas, led: () => !!led || asleep, city: () => CL, flying: () => !!fly, endFly, closePicker, closeSheet: () => setSheet(false), invalidate })).catch((e) => console.warn('no controller on the map', e)));
if (UI2 && QP.get('street') !== '0') {
  const b = document.createElement('button'); b.id = 'lifebtn'; b.type = 'button'; b.hidden = true; b.innerHTML = `${ICON_SKATER}<span>Skaters</span>`; b.setAttribute('aria-label', 'Skaters, buses and traffic in the city'); b.onclick = streetLife; rail.appendChild(b);
}
const EARLY = { hand: 300, long: 12000, out: .7, more: 1.04, in: .5 }; // the Overworld is loaded ahead: ms nobody has touched anything, after a sign of going out and, on a computer with memory, without one; how far out counts as one, as a share of the way and of where the map opened; nearer than `in` it is let go of
/* The Overworld is this map seen from farther up. Zooming on outward where the camera already stands at its limit leads there, and so does the button. */
if (OVERWORLD && UI2) {
  const url = `overworld.html?${BETA ? 'beta=1&' : ''}${shipped('sim2') ? '' : 'feat=-sim2&'}from=sf`; let lift = null; const liftOf = () => import('./overworld_lift.js').then((m) => (lift ||= m.createLift({ game: aloftSide(), url })));
  const go = () => { if (HOST) { HOST.leave(); return; } if (ONETRIP) { liftOf().then((l) => l.open()).catch(() => { location.href = url; }); return; } location.href = url; }, fade = document.createElement('style'); fade.textContent = '@view-transition{navigation:auto}'; document.head.appendChild(fade); // the city fades into the Overworld
  const b = document.createElement('button'); b.id = 'worldbtn'; b.type = 'button'; b.innerHTML = `${ICON_WORLD}<span>World</span>`; b.setAttribute('aria-label', 'Zoom out to the Overworld: roads in other places'); b.onclick = go; rail.appendChild(b);
  if (SPLIT) { const s = document.createElement('button'); s.id = 'splitbtn'; s.type = 'button'; s.innerHTML = `${MENU_ICONS.split}<span>Split</span>`; s.setAttribute('aria-label', 'Split screen: 2 to 4 players on this computer, a controller each'); s.onclick = SPLIT; rail.appendChild(s); }
  onOutward(canvas, () => !led && !(CL && CL.holds) && camera.position.distanceTo(controls.target) >= controls.maxDistance * .985, go, () => ONETRIP && (!HOST || !!HOST.soft));
  if (REACH) { const fit = () => { controls.maxDistance = REACH(); }; fit(); addEventListener('resize', fit); }
  /* The Overworld gets ready under this map, unseen, so that the way up begins at once: when one has begun to zoom out or points at World, and on a computer with memory after a long rest too. Never under a busy hand, as it holds a picture up for a moment. Coming closer lets go of it, and so does the street. */
  if (ONETRIP && !HOST && !BENCH && !FEAT_TOKENS.includes('-early')) {
    const roomy = !matchMedia('(pointer: coarse)').matches && !(navigator.deviceMemory < 8), rest = watchRest(window), way = () => camera.position.distanceTo(controls.target) / controls.maxDistance; let asking = false, opened = 0, points = false;
    b.addEventListener('pointerenter', () => { points = true; }); b.addEventListener('pointerleave', () => { points = false; });
    setInterval(() => {
      if (document.hidden || !window.__ready || led || asking) return; if (CL && CL.holds) { lift?.cool(); return; }
      const d = way(); opened ||= d; if (d < EARLY.in && !points) { lift?.cool(); return; }
      if (flight || !(points || d > Math.max(EARLY.out, opened * EARLY.more) ? rest.for(points ? 0 : EARLY.hand) : roomy && rest.for(EARLY.long))) return; asking = true; liftOf().then((l) => { if (rest.for(0)) l.warm(); }).catch(() => {}).finally(() => { asking = false; });
    }, 300);
  }
}
/* after the page came back on its own: down to the same street, under the cover */
const coverWords = () => (!covered ? '' : INVITED ? 'Joining your friend…' : SHOW ? 'Opening your clip…' : 'Back to your street…');
async function goBack() {
  let at = GOBACK && TRAIL.back; const how = TRAIL.exit;
  if (at || INVITED || SHOW) $('status').textContent = coverWords();
  try { const c = await cityView(); if (!at && (INVITED || SHOW) && c) at = c.first; if (at && c && (covered || INVITED)) { const there = await c.back(at, INVITED ? 'Joining your friend' : SHOW ? '' : backWords(how)); if (there && SHOW) await c.app.watch(SHOW); await new Promise((ok) => setTimeout(ok, 250)); } } catch (e) { console.error(e); }
  if (SHOW) { const u = new URL(location.href); u.searchParams.delete('clip'); history.replaceState(history.state, '', u); } // only now: the page may load itself again on the way
  TRAIL.settled(); uncover();
  if (!at && TRAIL.isNew && CL && CL.guide) CL.guide.message('New version');
}
TRAIL.start(() => { const at = CL && CL.where, i = renderer.info; return { riding: !!at, place: at, counts: [i.memory.geometries, i.memory.textures, i.programs ? i.programs.length : 0, +(canvas.width * canvas.height / 1e6).toFixed(2)] }; }, () => (CL && CL.app && CL.app.recent ? CL.app.recent() : null));
const lifeReady = () => { const b = $('lifebtn'); if (b) { b.hidden = false; b.classList.toggle('on', lifePref()); } setTimeout(goBack, 0); }; // once the map is up
function skyTime(f) { if (SKY && night) { SKY.setTime(Date.parse(night.start_iso) + f * night.step_min * 60000); if (FOGV && SKY.light) { fog.setLight(SKY.light); if (MACRO) MACRO.setLight(SKY.light); } } }

let meta = null, pts = null, terrainH = null, T = null;
const CITY = { target: new THREE.Vector3(8300, 0, -8000), pos: new THREE.Vector3(3900, 8800, 7600) };
camera.position.copy(CITY.pos); controls.target.copy(CITY.target);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = w < h ? 62 : 50; camera.updateProjectionMatrix();
  setBandVars(); invalidate();
}
function setBandVars() { // heights of the glass stacks, used to place popovers and keep tooltips clear of them
  const r = document.documentElement.style;
  r.setProperty('--ctl-h', $('controls').offsetHeight + 'px'); r.setProperty('--top-h', $('top').offsetHeight + 'px');
}
addEventListener('resize', resize); { const ro = new ResizeObserver(() => requestAnimationFrame(setBandVars)); ro.observe($('controls')); ro.observe($('top')); } resize();

/* ------------------------------------------------------------------ terrain height lookup */
function heightGrid(geom, step, ni, nj) { // geom: city/ground.js, stretched already
  const p = geom.attributes.position, h = new Float32Array(ni * nj);
  for (let k = 0; k < h.length; k++) h[k] = p.getY(k);
  return {
    ni, nj, step, h,
    at(x, z) {
      const fi = clamp(x / step, 0, ni - 1.001), fj = clamp(-z / step, 0, nj - 1.001), i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
      const g = (ii, jj) => Math.max(h[ii * nj + jj], -50);
      return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
    },
  };
}

/* ------------------------------------------------------------------ meshes */
let DRAWN = null, DRESS = null, terrainMesh = null, buildingsMesh = null, GROUND = null; // GROUND: city/ground.js, true metres. The map, the buildings and the skaters all stand on it

let LAND = null; // Map(path -> buffer) of the streets and the ground measured by laser (city/laser.js), or null
let FIRST = null, NEXT = null, next = () => {}; // FIRST: those files as soon as the streets and the ground themselves are in; NEXT: the finer ground may come now
const streetFiles = () => ({ base: './', read: LAND ? readFrom(FIRST || LAND, getBuf) : getBuf });

/* what the map draws of the ground; laid a second time once the finer ground beside the streets is in */
function layGround(ground, graph) {
  const { geometry: g, step, ni, nj } = groundGeometry(THREE, ground, EX, graph);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), lo = new THREE.Color(.045, .085, .08), hi = new THREE.Color(.114, .178, .125), c = new THREE.Color();
  for (let k = 0; k < p.count; k++) { const y = p.getY(k) / EX; c.copy(lo).lerp(hi, clamp(y / 260, 0, 1)); if (y < 0.6) c.set('#10263f'); col.set([c.r, c.g, c.b], k * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  terrainH = heightGrid(g, step, ni, nj);
  if (terrainMesh) { terrainMesh.geometry.dispose(); terrainMesh.geometry = g; MACRO?.relay(); invalidate(3); return; }
  terrainMesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); terrainMesh.name = 'terrain-map'; scene.add(terrainMesh);
  if (RISE) { const W = wetGround(terrainMesh.material, EX); terrainMesh.onBeforeRender = () => W.wet(scene); } // else the Bay around the city lies there as a dark square until the fog is in
}
/* the streets' weather colors come up over the gray */
function colorStreets() { if (RISE && rib && rib.uniforms.uPlain.value === 1 && wetPref()) UP.streets((k) => { if (wetPref()) rib.setPlain(1 - k); }); }
let running = false; const run = () => { if (!running) { running = true; requestAnimationFrame(frame); } };
/* the ground alone is enough for a first picture: it comes 4 MB earlier than the finer one. In a frame under the Overworld nobody sees it yet */
async function firstGround(files) { const ground = await loadGround(readFrom(files, getBuf)); if (GROUND) return; layGround(ground, null); if (!HOST) { run(); if (!covered) await UP.show(); } }
const firstCalm = () => { let first = true; return async (path) => { const b = await getBuf(path); if (first) { first = false; await still(); } return b; }; }; // the houses' file takes a sixth of a second to read: not in the middle of the flight down
let PARTLY = null; // enough stands for a first look

async function loadMeshes() {
  let early = null; if (RISE && BUILT.laser) { NEXT = new Promise((ok) => { next = ok; }); FIRST = new Promise((ok) => { early = ok; }); }
  const inTime = (p) => (FIRST ? Promise.race([p, withTimeout(FIRST, 25000, 'ground').then(() => new Promise(() => {}))]) : p); // the ground itself is given no longer than before
  let drawn; DRAWN = new Promise((r) => { drawn = r; }); // the laser city once it stands in the picture, or null: the streets get its walls only then
  const LASER = BUILT.laser ? withTimeout(Promise.resolve(FIRST).then(() => import('./city/laser.js')).then((m) => m.loadLaser(HOST && RISE ? firstCalm() : getBuf, BUILT.name)), RISE ? 120000 : 60000, 'laser city').catch((e) => { console.warn('laser city left out:', e); return null; }) : null; // the city measured by laser; without it, the old one
  LAND = BUILT.laser ? withTimeout(inTime(import('./city/laser.js').then((m) => m.loadLaserGround(getBuf, BUILT.name, RISE ? { first: early, before: NEXT, limit: 25000 } : {}))), RISE ? 180000 : 25000, 'laser ground').catch((e) => { console.warn('laser ground left out:', e); return null; }) : null; // and its streets and ground, else today's
  LAND?.then((own) => early?.(own)); // nothing finer comes, or nothing at all
  const bld = Promise.resolve(LASER).then((l) => (l ? null : withTimeout(getBuf('data/buildings.bin'), 60000, 'buildings'))); bld.catch(() => {});
  let laid; const ground = new Promise((r) => { laid = r; }), first = FIRST ? FIRST.then((files) => (files ? firstGround(files) : ground)).catch((e) => { console.warn('no early ground', e); next(); return ground; }) : ground, up = RISE ? houses() : null; // building in view, the houses don't wait for the finer ground
  if (RISE) PARTLY = HOST ? first : Promise.all([first, up]); // from the Overworld one flies in over the streets, and the houses rise on arrival
  try {
    const roads = withTimeout(loadStreets(streetFiles()), 60000, 'streets').catch(() => null); // the ground is laid under the streets
    GROUND = await withTimeout(LAND ? LAND.then((own) => own && own.get('near') && RISE ? still().then(() => own) : own).then((own) => loadGround(streetFiles().read, own && own.get('near'))) : loadGround(streetFiles().read), RISE ? 240000 : 60000, 'terrain'); { const own = await LAND; GROUND.measured = !!own; GROUND.plain = !!own?.plain; GROUND.fine = own?.fine || ''; if (own) { own.delete('near'); own.done?.(GROUND.terrain); } } const under = await roads; // plain: without its finer ground, so another world to ride in (city/made.js)
    await still(); layGround(GROUND, under && under.graph);
  } catch (e) { console.warn(e); toast('Terrain failed to load'); }
  laid(); await (up || houses());
  async function houses() { try {
    let file = await bld, laser = await LASER; if (!laser) next(); if (RISE) await (laser ? first : ground);
    if (laser) try { buildingsMesh = laser.build({ THREE, far: PERFON, farTint: FAR_TINT, old: QP.get('corners') === 'old', steps: RISE ? [controls.target.x, controls.target.z] : null }); } catch (e) { console.warn('laser city left out:', e); laser = null; next(); file = await withTimeout(getBuf('data/buildings.bin'), 60000, 'buildings'); }
    if (!laser) await ground; drawn(laser); if (!laser) buildingsMesh = buildBuildings(file, GROUND && footings(GROUND));
    buildingsMesh.scale.y = EX; scene.add(buildingsMesh); const bt = $('bldtoggle'); if (bt) buildingsMesh.visible = bt.checked;
    if (UP.on) UP.houses((k) => { buildingsMesh.scale.y = EX * Math.max(k, .001); });
    if (buildingsMesh.userData.grow) await inSteps(buildingsMesh.userData.grow);
  } catch (e) { console.warn(e); toast('Buildings failed to load'); } finally { drawn(null); } }
}

/* ------------------------------------------------------------------ buildings (data/buildings.bin, see microclimate/meshes.py)
   Near-rectangular footprints are instanced oriented boxes (one InstancedMesh per 1 km tile so off-screen tiles are culled);
   complex or very large footprints are simplified true polygons, extruded into one mesh. */
function buildBuildings(buf, stand) { // stand: city/ground.js footings(). Without it the heights in the file are used
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x31444c42) throw new Error('bad buildings.bin');
  const nb = dv.getUint32(4, true), np = dv.getUint32(8, true), nvt = dv.getUint32(12, true);
  const xyQ = dv.getFloat32(16, true), hQ = dv.getFloat32(20, true), wdQ = dv.getFloat32(24, true);
  let o = 28;
  const take = (T, n) => { const a = new T(buf, o, n); o += Math.ceil(n * T.BYTES_PER_ELEMENT / 4) * 4; return a; };
  const cx = take(Uint16Array, nb), cn = take(Uint16Array, nb), bb = take(Uint16Array, nb), bh = take(Uint16Array, nb);
  const bw = take(Uint8Array, nb), bd = take(Uint8Array, nb), ba = take(Uint8Array, nb);
  const pnv = take(Uint8Array, np), pb = take(Uint16Array, np), ph = take(Uint16Array, np), pv = take(Uint16Array, nvt * 2);

  const lo = new THREE.Color(0x56647f), hi = new THREE.Color(0xaabcdf), col = new THREE.Color();
  const colData = { nb, np, xyQ, hQ, wdQ, cx, cn, bw, bd, ba, pnv, pv, bb, bh, pb, ph }; // read by skate.js for building walls
  const tint = (h, k) => { // taller = lighter, plus a little per-building variation
    const t = Math.pow(clamp((h - 6) / 90, 0, 1), 0.7), j = 0.9 + 0.2 * (((k * 2654435761) >>> 8) % 1000) / 1000;
    return col.copy(lo).lerp(hi, t).multiplyScalar(j);
  };
  const group = new THREE.Group(); group.name = 'buildings';

  // unit box, no bottom face: x,z in [-.5,.5], y in [0,1]
  const P = [], N = [];
  const quad = (a, b, c, d, n) => { for (const v of [a, b, c, a, c, d]) { P.push(...v); N.push(...n); } };
  quad([-.5, 0, .5], [.5, 0, .5], [.5, 1, .5], [-.5, 1, .5], [0, 0, 1]);
  quad([.5, 0, -.5], [-.5, 0, -.5], [-.5, 1, -.5], [.5, 1, -.5], [0, 0, -1]);
  quad([.5, 0, .5], [.5, 0, -.5], [.5, 1, -.5], [.5, 1, .5], [1, 0, 0]);
  quad([-.5, 0, -.5], [-.5, 0, .5], [-.5, 1, .5], [-.5, 1, -.5], [-1, 0, 0]);
  quad([-.5, 1, .5], [.5, 1, .5], [.5, 1, -.5], [-.5, 1, -.5], [0, 1, 0]);
  const boxGeo = new THREE.BufferGeometry();
  boxGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  boxGeo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x0b1224 });

  const tiles = new Map();
  for (let k = 0; k < nb; k++) {
    const key = Math.floor(cx[k] * xyQ / 1000) * 1000 + Math.floor(cn[k] * xyQ / 1000);
    let a = tiles.get(key); if (!a) tiles.set(key, a = []); a.push(k);
  }
  const dummy = new THREE.Object3D();
  // far look (beta, Settings > Performance): roof only. Shares the near mesh's buffers, so it costs no extra memory.
  /* roof quad + a dark contact quad on the ground, a little wider than the footprint. Without the walls the ground behind a tower looked lighter, as if a building were missing;
     the dark quad stands in for the wall's shade and the shadow it throws. Vertex colours: roof white, contact quad dark (they multiply the per-building tint). */
  const roofGeo = new THREE.BufferGeometry(), W = 0.75, SH = 0.3;
  const quadY = (y, w) => [-w, y, w, w, y, w, w, y, -w, -w, y, w, w, y, -w, -w, y, -w];
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute([...quadY(1, .5), ...quadY(0.01, W)], 3));
  roofGeo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(12).fill([0, 1, 0]).flat(), 3));
  roofGeo.setAttribute('color', new THREE.Float32BufferAttribute([...new Array(6).fill([1, 1, 1]).flat(), ...new Array(6).fill([SH, SH, SH]).flat()], 3));
  const matFar = PERFON ? mat.clone() : null;
  if (matFar) { matFar.color.setScalar(FAR_TINT); matFar.vertexColors = true; matFar.polygonOffset = true; matFar.polygonOffsetFactor = -1; matFar.polygonOffsetUnits = -1; }
  const lodTiles = [], boxTiles = [], polyMeshes = [];
  const tileOf = new Map(); // tile key -> { ix, iz, far: [meshes shown only far], near: [meshes shown only near] }
  const tileRec = (key) => { let t = tileOf.get(key); if (!t) { const ix = Math.floor(key / 1000), iz = key - ix * 1000; tileOf.set(key, t = { x0: ix * 1000, x1: ix * 1000 + 1000, z0: -(iz * 1000 + 1000), z1: -iz * 1000, near: [], far: [], isFar: false, hmax: 0 }); lodTiles.push(t); } return t; };
  for (const [key, ids] of tiles) {
    const im = new THREE.InstancedMesh(boxGeo, mat, ids.length);
    ids.forEach((k, n) => {
      const x = cx[k] * xyQ, z = -cn[k] * xyQ; dummy.position.set(x, stand ? stand.mean(x, z, bw[k] * wdQ, bd[k] * wdQ, ba[k] * Math.PI / 256) : bb[k] * hQ, z);
      dummy.rotation.set(0, ba[k] * Math.PI / 256, 0);
      dummy.scale.set(bw[k] * wdQ, bh[k] * hQ, bd[k] * wdQ);
      dummy.updateMatrix(); im.setMatrixAt(n, dummy.matrix); im.setColorAt(n, tint(bh[k] * hQ, k));
    });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.matrixAutoUpdate = false;
    group.add(im); boxTiles.push([im, ids]);
    if (PERFON) {
      const imF = new THREE.InstancedMesh(roofGeo, matFar, ids.length);
      imF.instanceMatrix = im.instanceMatrix; imF.instanceColor = im.instanceColor;
      imF.boundingSphere = im.boundingSphere; imF.matrixAutoUpdate = false; imF.visible = false;
      group.add(imF);
      const t = tileRec(key); t.near.push(im); t.far.push(imF);
      for (const k of ids) t.hmax = Math.max(t.hmax, bh[k] * hQ);
    }
  }

  // true polygons: walls + flat roof, non-indexed. Beta: one walls mesh and one roof mesh per km tile (culls when zoomed in, far tiles drop the walls). Public: one mesh, as before.
  { // the foot of a wall goes below the ground; aStand = [foot, height] on each vertex, for the look of the walls (game/render/city.js)
  const polyMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x0b1224, side: THREE.DoubleSide }), ringMean = stand && stand.ringMean;
  const pw = new Map(); // tile key -> { wp, wc, rp, rc }
  const pos = [], colr = [];
  let vi = 0;
  for (let k = 0; k < np; k++) {
    const n = pnv[k], c = tint(ph[k] * hQ, nb + k), ring = [];
    let sx = 0, sz = 0;
    for (let i = 0; i < n; i++) { ring.push(new THREE.Vector2(pv[(vi + i) * 2] * xyQ, -pv[(vi + i) * 2 + 1] * xyQ)); sx += pv[(vi + i) * 2]; sz += pv[(vi + i) * 2 + 1]; }
    vi += n;
    const foot = ringMean ? ringMean(ring) : pb[k] * hQ, y0 = ringMean ? foot - 6 : foot, y1 = foot + ph[k] * hQ;
    let W = null, R = null, Wc = null, Rc = null;
    if (PERFON) {
      const key = Math.floor(sx / n * xyQ / 1000) * 1000 + Math.floor(sz / n * xyQ / 1000);
      let g = pw.get(key); if (!g) pw.set(key, g = { wp: [], wc: [], rp: [], rc: [], hmax: 0 });
      g.hmax = Math.max(g.hmax, ph[k] * hQ);
      W = g.wp; Wc = g.wc; R = g.rp; Rc = g.rc;
    } else { W = R = pos; Wc = Rc = colr; }
    const Ws = ringMean && (W.stand || (W.stand = [])), Rs = ringMean && (R.stand || (R.stand = []));
    const pushW = (x, y, z) => { W.push(x, y, z); Wc.push(c.r, c.g, c.b); if (Ws) Ws.push(foot, ph[k] * hQ); };
    const pushR = (x, y, z) => { R.push(x, y, z); Rc.push(c.r, c.g, c.b); if (Rs) Rs.push(foot, ph[k] * hQ); };
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      pushW(a.x, y0, a.y); pushW(b.x, y0, b.y); pushW(b.x, y1, b.y);
      pushW(a.x, y0, a.y); pushW(b.x, y1, b.y); pushW(a.x, y1, a.y);
    }
    const tri = THREE.ShapeUtils.triangulateShape(ring, []);
    for (const t of tri) for (const i of t) pushR(ring[i].x, y1, ring[i].y);
  }
  const polyMesh = (p, cl, m) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
    if (p.stand) g.setAttribute('aStand', new THREE.Float32BufferAttribute(p.stand, 2));
    g.computeVertexNormals(); g.computeBoundingSphere();
    const me = new THREE.Mesh(g, m); group.add(me); polyMeshes.push(me); return me;
  };
  if (PERFON) {
    for (const [key, g] of pw) {
      const t = tileRec(key);
      t.hmax = Math.max(t.hmax, g.hmax);
      if (g.wp.length) t.near.push(polyMesh(g.wp, g.wc, polyMat)); // walls: drawn only near
      if (g.rp.length) polyMesh(g.rp, g.rc, polyMat); // roofs: always
    }
  } else if (pos.length) polyMesh(pos, colr, polyMat);
  }
  group.userData.col = colData;
  /* City view (city/oneworld.js): the walls take on the look that carries from the map to the street */
  group.userData.dress = (boxMat, polyMat) => { for (const [im] of boxTiles) im.material = boxMat; for (const m of polyMeshes) m.material = polyMat; };
  group.userData.lod = lodTiles;
  return group;
}

/* ------------------------------------------------------------------ street points */
let wetAttr = null, pointsMesh = null, pointMat = null, elevY = null, wetNow = null, routeAttr = null, routeBuf = null;
let PB = null, PJ = null; // raw points.bin / points.json, kept so the quad renderer can be built lazily (old path, ?ribbons=0)
function parsePts(bin, info) {
  const N = info.n;
  const f = new Float32Array(bin, 0, N * 4), side = new Uint8Array(bin, N * 16, N), route = new Uint8Array(bin, N * 17, N), st = new Uint16Array(bin, N * 18, N);
  const mask = new Uint16Array(bin, N * 20, N), zone = new Uint8Array(bin, N * 22, N); // bit i of mask = on route i (routes.json index)
  pts = { N, f, side, route, st, mask, zone, streets: info.streets, zones: info.zones };
}
function buildPoints() {
  if (pointsMesh) return;
  const { N, f, side, route } = pts;
  elevY = new Float32Array(N);
  const iPos = new Float32Array(N * 3), iBear = new Float32Array(N), iSide = new Float32Array(N), iRoute = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const x = f[k * 4], z = f[k * 4 + 2], y = Math.max(f[k * 4 + 1] * EX, terrainH ? terrainH.at(x, z) : 0) + 1.5;
    elevY[k] = y; iPos.set([x, y, z], k * 3); iBear[k] = f[k * 4 + 3]; iSide[k] = side[k]; iRoute[k] = 0;
  }
  const q = new THREE.InstancedBufferGeometry();
  q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.5, 0, -.5, .5, 0, -.5, .5, 0, .5, -.5, 0, .5]), 3));
  q.setIndex([0, 2, 1, 0, 3, 2]); q.instanceCount = N;
  q.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 3));
  q.setAttribute('iBear', new THREE.InstancedBufferAttribute(iBear, 1));
  q.setAttribute('iSide', new THREE.InstancedBufferAttribute(iSide, 1));
  routeAttr = new THREE.InstancedBufferAttribute(iRoute, 1); routeAttr.setUsage(THREE.DynamicDrawUsage); routeBuf = iRoute; q.setAttribute('iRoute', routeAttr);
  wetNow = new Float32Array(N).fill(-1);
  wetAttr = new THREE.InstancedBufferAttribute(wetNow, 1); wetAttr.setUsage(THREE.DynamicDrawUsage);
  q.setAttribute('iWet', wetAttr);
  pointMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1 }, uRouteCol: { value: new THREE.Color(0x5ef2ff) } },
    vertexShader: `
      attribute vec3 iPos; attribute float iBear, iSide, iWet, iRoute;
      uniform float uScale; varying float vWet, vRoute; varying vec2 vUv;
      void main(){
        float b = radians(iBear); vec3 dir = vec3(sin(b), 0., -cos(b)); vec3 rt = vec3(-dir.z, 0., dir.x);
        float w = 3.7 * uScale * (1. + 0.0 * iRoute), l = 9.4 * uScale;
        vec3 wp = iPos + rt * position.x * w + dir * position.z * l; wp.y += uScale * 0.5;
        vWet = iWet; vRoute = iRoute; vUv = position.xz + .5;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
      }`,
    fragmentShader: `
      precision highp float; varying float vWet, vRoute; varying vec2 vUv; uniform vec3 uRouteCol;
      ${glslRamp}
      void main(){
        vec3 c = vWet < 0. ? vec3(.25,.28,.34) : ramp(vWet);
        if (vRoute > .5) { vec2 e = abs(vUv - .5); if (max(e.x * 1.0, e.y * .5) > .4 && e.x > .36) c = mix(c, uRouteCol, .9); }
        gl_FragColor = vec4(c, 1.);
      }`,
    side: THREE.DoubleSide, transparent: true, // transparent pass so it sorts after the fog sheets (alpha stays 1)
  });
  pointsMesh = new THREE.Mesh(q, pointMat); pointsMesh.frustumCulled = false; pointsMesh.renderOrder = 10; // after the fog sheets so street colours stay legible
  scene.add(pointsMesh);
}

/* ------------------------------------------------------------------ routes: picker, beacons, fly-along
   data/routes.json (written by `python -m microclimate routes`): per route poly [x,y,z] scene metres, s = cumulative metres,
   st = street index per vertex into streets, start/end {label, p}. All routes show as thin dim lines; the selected one is bright. */
let ROUTES = [], selRoute = -1, fly = null, flySpeed = 1;
const labelEls = [];
const beacons = [];
const mi = (m) => long(m, 2);
const routeStats = (R) => `${mi(R.len)} \u00b7 ${height(R.def.drop_m)} drop` + (R.def.climb_m >= 3 ? ` \u00b7 ${height(R.def.climb_m)} climb` : ''); // one wording: list, header, everywhere
const lift = (p) => new THREE.Vector3(p[0], Math.max(p[1] * EX, terrainH ? terrainH.at(p[0], p[2]) : 0) + 3, p[2]);
const shortName = (r, zones) => r.name.replace((zones.find((z) => z.id === r.zone) || {}).name + ': ', '');
/* the top bar with the shorter menus: the hill as people say it (as game/world/activities.js does), and one line under it */
const hillName = (r, zones) => (r.name.startsWith('Potrero Hill') ? 'Potrero Hill' : shortName(r, zones));
const barStats = (R, wet) => `${long(R.len)} \u00b7 ${height(R.def.drop_m)} drop` + (R.def.climb_m >= 3 ? ` \u00b7 ${height(R.def.climb_m)} up` : '') + (wet >= 0 ? ` \u00b7 wet ${Math.round(wet)} of 100` : '');

function buildRoutes(rj) {
  ROUTES = rj.routes.map((def) => {
    const p3 = def.poly.map(lift), curve = new THREE.CatmullRomCurve3(p3, false, 'catmullrom', 0.1), segs = Math.min(1200, p3.length * 3);
    const mat = (op) => new THREE.MeshBasicMaterial({ color: def.color, transparent: op < 1, opacity: op });
    const dim = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 3.2, 5, false), mat(0.5));
    const hi = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 5.5, 6, false), mat(1));
    dim.renderOrder = hi.renderOrder = 3; hi.visible = false; scene.add(dim, hi);
    const xs = p3.map((p) => p.x), zs = p3.map((p) => p.z), ys = p3.map((p) => p.y);
    const ext = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 500);
    return { def, p3, curve, dim, hi, len: def.s[def.s.length - 1], bins: null,
      bb: { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cz: (Math.min(...zs) + Math.max(...zs)) / 2, cy: ys.reduce((a, b) => a + b, 0) / ys.length, ext } };
  });
  for (const col of [0x5ef2ff, 0xf2c230]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 700, 14, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false; scene.add(m); beacons.push(m);
    const el = document.createElement('div'); el.className = 'lbl'; el.style.display = 'none'; $('labels').appendChild(el); labelEls.push({ el, p: new THREE.Vector3(), on: false });
  }
  // picker: grouped by zone, colour swatch per route
  const list = $('rlist'); list.innerHTML = '';
  { const b = document.createElement('button'); b.type = 'button'; b.className = 'ritem on'; b.dataset.city = '1'; b.setAttribute('role', 'option');
    b.innerHTML = '<span class="sw city"></span><span class="rn">Whole city</span><span class="rm">' + (UI2 ? 'All streets' : 'No route selected') + '</span><span class="ck">&#10003;</span>'; list.appendChild(b); }
  for (const z of rj.zones) {
    const rs = ROUTES.map((r, i) => [r, i]).filter(([r]) => r.def.zone === z.id);
    if (!rs.length) continue;
    const h = document.createElement('div'); h.className = 'rzone'; h.textContent = z.name; list.appendChild(h);
    for (const [r, i] of rs) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ritem'; b.dataset.i = i; b.setAttribute('role', 'option');
      b.innerHTML = `<span class="sw" style="background:${r.def.color}"></span><span class="rn"></span><span class="rm"></span><span class="ck">&#10003;</span>${UI2 ? '<span class="mp"></span><span class="wn"></span>' : ''}`;
      b.querySelector('.rn').textContent = shortName(r.def, rj.zones); b.querySelector('.rm').textContent = routeStats(r);
      list.appendChild(b);
    }
  }
  ZONES = rj.zones;
  $('rbtn').disabled = !ROUTES.length; clearRoute(false);
}
let ZONES = [];
/* metric or imperial was changed (menus.js): what is written and does not redraw by itself */
onUnits(() => {
  for (const b of $('rlist').querySelectorAll('.ritem[data-i]')) b.querySelector('.rm').textContent = routeStats(ROUTES[+b.dataset.i]);
  const R = ROUTES[selRoute]; if (R) $('rstat').textContent = MENUS ? barStats(R, -1) : routeStats(R);
  if (BX) BX.units();
  applyTime(true); perfNote(); ui2Refresh(true);
});

/* no route selected: whole-city state (chip says "Whole city", route outline and beacons off, flyover button disabled) */
function clearRoute(goCity = true) {
  stopFly(); selRoute = -1;
  ROUTES.forEach((r) => { r.hi.visible = false; r.dim.visible = !useRib; });
  if (rib) rib.setRoute(-1);
  if (routeBuf) { routeBuf.fill(0); routeAttr.needsUpdate = true; }
  beacons.forEach((b) => { b.visible = false; }); labelEls.forEach((l) => { l.on = false; l.el.style.display = 'none'; });
  $('rsw').style.background = 'transparent'; $('rsw').classList.add('city'); $('rlabel').textContent = 'Whole city'; $('rstat').textContent = UI2 ? (MENUS ? 'Pick a hill' : 'Pick a route to fly it') : 'No route selected';
  $('flyhdr').disabled = true;
  [...$('rlist').querySelectorAll('.ritem')].forEach((b) => b.classList.toggle('on', !!b.dataset.city));
  flyUI(); closePicker();
  if (goCity) flyTo(CITY.pos, CITY.target, 2200);
  ui2Refresh(true);
}

function setRouteHighlight(i) {
  const R = ROUTES[i], ri = R.def.index;
  if (rib) rib.setRoute(ri, R.def.color);
  if (routeBuf) { for (let k = 0; k < pts.N; k++) routeBuf[k] = (pts.mask[k] >> ri) & 1; routeAttr.needsUpdate = true; pointMat.uniforms.uRouteCol.value.set(R.def.color); }
}

function selectRoute(i, flyCam = true) {
  const R = ROUTES[i]; if (!R) return;
  stopFly(); selRoute = i;
  ROUTES.forEach((r, k) => { r.hi.visible = !useRib && k === i; r.dim.visible = !useRib && k !== i; });
  setRouteHighlight(i);
  [R.def.start, R.def.end].forEach((e, j) => {
    const p = lift(e.p); beacons[j].position.set(p.x, p.y + 350, p.z); beacons[j].visible = true;
    labelEls[j].p.copy(p).add(new THREE.Vector3(0, 30, 0)); labelEls[j].el.textContent = e.label; labelEls[j].on = true;
  });
  $('rsw').classList.remove('city'); $('rsw').style.background = R.def.color; $('rlabel').textContent = (MENUS ? hillName : shortName)(R.def, ZONES); $('rstat').textContent = MENUS ? barStats(R, -1) : routeStats(R); $('flyhdr').disabled = false;
  [...$('rlist').querySelectorAll('.ritem')].forEach((b) => b.classList.toggle('on', !b.dataset.city && +b.dataset.i === i));
  flyUI(); closePicker();
  if (flyCam) flyToRoute(R);
  ui2Refresh(true);
}

function flyToRoute(R) {
  const por = innerWidth < innerHeight, b = R.bb, E = b.ext;
  const tgt = new THREE.Vector3(b.cx, b.cy - 10, b.cz);
  const dir = por ? new THREE.Vector3(0.3, 0, 0.95) : new THREE.Vector3(0.86, 0, 0.5), d = E * (por ? 1.25 : 0.95);
  const pos = new THREE.Vector3(b.cx + dir.x * d, b.cy + d * 0.55 + 80, b.cz + dir.z * d);
  if (terrainH) pos.y = Math.max(pos.y, terrainH.at(pos.x, pos.z) + 60);
  flyTo(pos, tgt, 2800);
}

/* popovers: route list and menu sheet, one open at a time. On desktop the sheet is a pinned side panel (open state persisted). */
const deskMQ = matchMedia('(min-width: 700px) and (min-height: 501px)');
const SIDE = () => deskMQ.matches && !UI2; // pinned side panel only in the old desktop layout; ui2 settings always open inside the dock
const LSK = 'df3.sheetOpen';
const lsGet = () => { try { return localStorage.getItem(LSK); } catch { return null; } };
const lsSet = (v) => { try { localStorage.setItem(LSK, v); } catch { /* private mode etc.: state just does not persist */ } };
function setSheet(open) {
  $('sheet').hidden = !open; $('sheettab').setAttribute('aria-expanded', String(open)); { const g = $('gear'); if (g) g.classList.toggle('on', open); }
  document.body.classList.toggle('sheet-closed', !open);
  if (open) closePicker();
  if (SIDE()) lsSet(open ? '1' : '0');
}
function closePicker() { $('rpop').hidden = true; $('rbtn').setAttribute('aria-expanded', 'false'); }
function openPicker(o) { $('rpop').hidden = !o; if (o) ui2List(true); $('rbtn').setAttribute('aria-expanded', String(o)); if (o && !SIDE()) setSheet(false); }
$('rbtn').onclick = () => openPicker($('rpop').hidden);
$('sheettab').onclick = () => setSheet($('sheet').hidden);
document.querySelector('#sheet .grab').onclick = () => setSheet(false);
/* legend strip: settings only. Weather strip: expands the weather grid AND opens the settings sheet on top of it (phone; the desktop panel is pinned). */
$('legend').onclick = () => setSheet($('sheet').hidden);
$('wxbtn').onclick = () => {
  if (UI2) return; // ui2: one fixed weather line, nothing expands
  const o = $('wxgrid').hidden; $('wxgrid').hidden = !o; $('wxbtn').setAttribute('aria-expanded', String(o));
  if (!SIDE()) setSheet(o);
};
$('poc').addEventListener('click', () => { closePicker(); if (!SIDE()) setSheet(false); }); // About and the other popovers: one at a time
function initSheet() { // phone: starts closed; desktop: starts open unless the user collapsed it
  const v = lsGet(); setSheet(SIDE() ? v !== '0' : false);
  if (SIDE()) lsSet(v === '0' ? '0' : '1');
}
deskMQ.addEventListener('change', () => { const v = lsGet(); setSheet(SIDE() ? v !== '0' : false); });
$('rlist').addEventListener('click', (e) => { const b = e.target.closest('.ritem'); if (!b) return; if (b.dataset.city) clearRoute(true); else selectRoute(+b.dataset.i, true); });
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#rpop, #rbtn')) closePicker();
  if (!SIDE() && !e.target.closest('#dock')) setSheet(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePicker(); if (!SIDE()) setSheet(false); endFly(); } });

/* fly-along: a low flight down the run through the running city (city/flyover.js) */
function flyUI() {
  const on = !!fly; document.body.classList.toggle('flying', on);
  { const fh = $('flyhdr'); fh.setAttribute('aria-label', on ? 'Exit the flyover' : 'Fly the route'); fh.title = fh.getAttribute('aria-label'); } if (on) { closePicker(); if (!SIDE()) setSheet(false); }
  $('flypill').hidden = !on; $('flypause').hidden = !on;
  $('flytake').hidden = !on || !CL || !CL.city;
  if (on) {
    const paused = fly.paused;
    $('flypause').innerHTML = fly.done ? '&#8635;' : paused ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>' : ICON_PAUSE;
    $('flypause').setAttribute('aria-label', fly.done ? 'Replay' : paused ? 'Resume' : 'Pause');
  }
  $('flyspeed').textContent = flySpeed + 'x'; $('flyspeed').dataset.s = flySpeed; $('flyspeed').setAttribute('aria-label', `Fly speed ${flySpeed}x, tap to change`);
}
function startFly() {
  const R = ROUTES[selRoute]; if (!R) { toast('Pick a route first'); return; }
  flight = null; hideTip(); controls.enabled = false;
  const c = new THREE.Vector3(), at = (m, o) => { R.curve.getPointAt(clamp(m / R.len, 0, 1), c); o.x = c.x; o.z = c.z; }, W = CL && CL.world;
  R.air = R.air || createFlyover({ at, len: R.len, ground: (x, z) => (terrainH ? terrainH.at(x, z) : 0), roof: W ? (x, z) => W.roofAt(x, z) * EX : undefined });
  fly = { R, u: 0, in: 0, paused: false, done: false, last: 0, cam: camera.position.clone(), tgt: controls.target.clone(), txt: '', v: 0, t: 0, crew: [] };
  flyUI();
}
function stopFly() { if (!fly) return; fly = null; controls.enabled = true; flyUI(); }
/* the player ends it: up from the street to where the map can be read again, over the same spot */
function endFly() {
  if (!fly) return; stopFly(); const t = controls.target.clone(), d = camera.position.clone().sub(t).setY(0).setLength(430); d.y = 420;
  if (terrainH) t.y = terrainH.at(t.x, t.z); flyTo(t.clone().add(d), t, 1500);
}
function routeBins(R) {
  if (R.bins) return R.bins;
  if (useRib) return (R.bins = rib.runColumns(R.def.id));
  const ri = R.def.index, p = R.def.poly, s = R.def.s, bins = new Map();
  for (let k = 0; k < G.n; k++) {
    if (!((G.mask[k] >> ri) & 1) || G.cls[k]) continue;
    const x = G.x[k], z = G.z[k]; let best = 1e18, bs = 0;
    for (let i = 0; i + 1 < p.length; i++) {
      const ax = p[i][0], az = p[i][2], bx = p[i + 1][0] - ax, bz = p[i + 1][2] - az, L2 = bx * bx + bz * bz || 1;
      const t = clamp(((x - ax) * bx + (z - az) * bz) / L2, 0, 1), dx = x - ax - t * bx, dz = z - az - t * bz, d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; bs = s[i] + t * (s[i + 1] - s[i]); }
    }
    const b = Math.floor(bs / 20); if (!bins.has(b)) bins.set(b, []); bins.get(b).push(k);
  }
  return (R.bins = bins);
}
/* wetness (0-100, interpolated in time like the street colours) of the route samples within +-1 bin (20 m) of arc position s; null = no data */
function routeWetAt(R, s) {
  ensureWet();
  const bins = routeBins(R), b0 = Math.floor(s / 20); let sum = 0, n = 0;
  for (let b = b0 - 1; b <= b0 + 1; b++) for (const k of bins.get(b) || []) if (wetNow[k] >= 0) { sum += wetNow[k]; n++; }
  return n ? sum / n : null;
}
function flyReadout(s) {
  const R = fly.R, d = R.def; let lo = 0, hi = d.s.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d.s[m] <= s) lo = m; else hi = m; }
  const street = d.streets[d.st[lo]] || '';
  const w0 = routeWetAt(R, s), w = w0 == null ? null : Math.round(w0); fly.w = w;
  const txt = `${street}|${w}`;
  if (txt !== fly.txt) {
    fly.txt = txt;
    $('fpst').textContent = street;
    $('fpw').innerHTML = w == null ? '' : `<span class="sw" style="background:${rgbCss(rampColor(w))}"></span><b>${w}</b>`;
    $('fpw').title = $('fpw').ariaLabel = w == null ? '' : `wetness ${w}`;
  }
}
const _fp = {}, _fc = new THREE.Vector3(), _ft = new THREE.Vector3();
function flyStep(ts) {
  if (!fly) return;
  const dt = fly.last ? Math.min(0.1, (ts - fly.last) / 1000) : 0; fly.last = ts;
  const R = fly.R, air = R.air;
  if (fly.in < 1) fly.in = Math.min(1, fly.in + dt / FLY.entry); // down from the map to the top of the run, then along it
  else if (!fly.paused) { fly.u = Math.min(1, fly.u + dt * flySpeed / air.secs); if (fly.u >= 1) { fly.done = true; fly.paused = true; flyUI(); } }
  $('flyfill').style.width = (fly.u * 100).toFixed(1) + '%';
  const u = fly.u, s = (0.6 * u + 0.4 * u * u * (3 - 2 * u)) * R.len, p = air.pose(s, _fp), e = smooth(0, 1, fly.in);
  _fc.set(p.x, p.y, p.z); _ft.set(p.lx, p.ly, p.lz);
  camera.position.lerpVectors(fly.cam, _fc, e); controls.target.lerpVectors(fly.tgt, _ft, smooth(0, 0.85, fly.in));
  fly.v = dt && fly.s !== undefined ? Math.max(0, (s - fly.s) / dt) : fly.v; fly.s = s; fly.t += dt; fly.crew = air.crew(s, fly.v, fly.t, fly.crew);
  flyReadout(s); if (UI2) ui2Fly(s);
}
/* from the flight down onto the board, on the street right below */
$('flytake').onclick = () => { if (!fly || !CL || !CL.city) return; stopFly(); CL.dropIn(); };
$('flyhdr').onclick = () => { if (fly) endFly(); else startFly(); };
$('flypause').onclick = () => { if (!fly) return; if (fly.done) { fly.u = 0; fly.done = false; fly.paused = false; } else fly.paused = !fly.paused; flyUI(); };
$('flyspeed').addEventListener('click', () => { flySpeed = flySpeed === 1 ? 2 : 1; flyUI(); });

async function initRoutes() {
  try { buildRoutes(listWithEnds(await withTimeout(getJSON('data/routes.json'), 15000, 'routes'), BUILT.id)); } catch (e) { console.warn(e); toast('Routes failed to load'); $('rbtn').disabled = true; }
}
let opened = false; const openRoute = () => { if (!opened) { opened = true; applyUrlRoute(); } }; // with the menus: whoever has picked something since is not pulled away
function applyUrlRoute() { // ?route=<id> selects and flies to it, &fly=1 starts the fly-along at once
  if (!ROUTES.length) return;
  const q = new URLSearchParams(location.search), id = q.get('route'), i = ROUTES.findIndex((r) => r.def.id === id);
  if (i < 0) return; // default: whole city, nothing selected
  selectRoute(i, false);
  flyToRoute(ROUTES[i]); if (flight) flight.dur = 1;
  if (q.get('fly')) startFly();
}

/* ------------------------------------------------------------------ fog layer (see fog.js) */
const LAB = FOGV; // fog menu (foglab.js): a small cloud button on beta to play with the fog look; its settings stay in this browser only
let CLOUD = pickCloud(BETA, QP), SOFT = CLOUD.id !== 'classic'; // how the clouds are drawn (clouds/registry.js: one word there rolls another one out, on beta or on the public page); on beta ?clouds=<id> picks, ?oldclouds shows the old clouds. SOFT: the short fog menu
let labParams = null; if (LAB && !SOFT) { try { labParams = JSON.parse(localStorage.getItem('foglab.v2') || 'null'); } catch (e) { labParams = null; } }
let MACRO = null, MACROSRC = null; // beta (guide 09): the wide-area view; loaded after the fog, used when the fog lab switch macro is on
const fogCtx = { THREE, scene, EX, isTouch, getMeta: () => meta, getTerrainH: () => terrainH, toast };
let fog; if (!FOGV) fog = createFog(fogCtx); else if (!CLOUD.load) fog = CLOUD.create({ ...fogCtx, params: labParams || undefined });
else { ({ cloud: CLOUD, fog } = await startCloud(CLOUD, BETA, fogCtx)); SOFT = CLOUD.id !== 'classic'; } // code of its own: fetched only by the pages that use it
let macroAsked = false; const AROUND = RISE && LIVE ? getBuf('data/terrain_wide.bin') : null; AROUND?.catch(() => {}); // the land around the city: asked for with the first files, or the city stands in white
function wideView() { // the land and clouds around the city: on beta always, on the public page when its build has the wide clouds
  if (macroAsked || !FOGV || !fog.params) return; macroAsked = true;
  import('./macro.js').then((m) => { MACRO = m.createMacro({ reach: REACH, land: AROUND, soon: () => RISE && LIVE && !!terrainH, THREE, scene, camera, controls, EX, getMeta: () => meta, getFogGrid: () => fogGrid, getTerrainH: () => terrainH, fog, invalidate }); if (MACROSRC) MACRO.setSource(MACROSRC); if (SKY && SKY.light) MACRO.setLight(SKY.light); invalidate(); }).catch((e) => console.warn('macro view unavailable', e));
}
if (BETA || (RISE && LIVE && PROMO)) wideView(); // building up in view, the land around stands before one flies in
if (LAB) window.__fogLab = { fog, renderer, scene, camera, get macro() { return MACRO; } }; // benchmark handle (tools/fogbench.cjs)
const FOG_MENU = LAB ? import('./foglab.js').then((m) => m.mountFogLab({ fog, densEl: document.getElementById('fogdens'), short: SOFT })).catch((e) => console.warn('fog menu unavailable', e)) : Promise.resolve();
if (FOGV) { // volumetric fog looks right at a lower density: slider 5 to 60 percent, starting at 33 (the sheets keep 30 to 200 at 100)
  const fd = document.getElementById('fogdens'); if (SOFT) { if (fd) { fd.min = 5; fd.max = 100; fd.value = 100; } fog.setDensity(1); } else { if (fd) { fd.min = 5; fd.max = 60; fd.value = 33; } fog.setDensity(0.33); }
}

/* ------------------------------------------------------------------ replay data */
let index = null, base = '', night = null, streets = null, weather = null, fogGrid = null;
let tNow = 0, playing = false, speed = 1, lastTs = 0, dirSign = 1;
/* Playback speed. Public page: speed = frames per second (1x, 4x, 16x; the live data has one frame per hour, so that is 3600x, 14400x, 57600x real time).
   Beta: speed = a multiple of REAL time (x1 = the simulated clock runs at the same rate as the wall clock), and the page opens playing at x1 at the current time. */
const BETA_SPEEDS = [1, 60, 600, 1800, 7200]; // chevrons filled 0..4: real time, 1 min, 10 min, 30 min, 2 h of simulated time per real second
const simRate = () => (NEWPB ? speed / (night.step_min * 60) : speed) * dirSign; // frames per real second
const simEpoch = () => (Date.parse(night.start_iso) + tNow * night.step_min * 60000) / 1000; // epoch seconds of the simulated clock
let spdSync = () => {}, spdUser = false; // spdUser: the person already picked a speed, so the late real-time seek must not reset it
const speedIdx = () => Math.max(0, BETA_SPEEDS.indexOf(speed));
function setSpeedIdx(i) { // pick one of the four speeds; the multiplier stays internal, the UI shows chevrons
  speed = BETA_SPEEDS[i]; lastTs = 0;
  const sp = document.getElementById('speed'); if (sp) [...sp.children].forEach((c, k) => c.classList.toggle('on', k === i));
  spdSync(true);
}
if (NEWPB) {
  const sp = document.getElementById('speed');
  if (sp) { // the old speed control in the settings sheet is replaced by the chevron button (kept hidden so other code can still read it)
    sp.innerHTML = BETA_SPEEDS.map((v, i) => `<button type="button" data-s="${v}"${i ? '' : ' class="on"'}>x${v}</button>`).join('');
    sp.parentNode.style.display = 'none'; const two = sp.closest('.two'); if (two) two.style.gridTemplateColumns = '1fr';
  }
  if (UI2) {
    document.body.classList.add('bx-sp');
    const NAMES = [['Real time', '1 second per second'], ['Fast', '1 minute per second'], ['Faster', '10 minutes per second'], ['Faster still', '30 minutes per second'], ['Fastest', '2 hours per second']];
    const chev = (n) => '<svg viewBox="0 0 34 12" aria-hidden="true">' + [0, 1, 2, 3].map((k) => `<path class="${k < n ? 'f' : ''}" d="M${1 + k * 8.5} 1L${7.5 + k * 8.5} 6L${1 + k * 8.5} 11Z"/>`).join('') + '</svg>';
    const ctl = document.createElement('div'); ctl.className = 'ctl'; ctl.id = 'ctl';
    const sb = document.createElement('button'); sb.type = 'button'; sb.id = 'spdbtn'; sb.className = 'pb';
    $('timebar').insertBefore(ctl, $('play')); ctl.append(sb, $('play'));
    const toastEl = document.createElement('div'); toastEl.id = 'spdtoast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); let tt = 0;
    spdSync = (say) => {
      const i = speedIdx(), n = NAMES[i]; sb.innerHTML = chev(i); sb.classList.toggle('dim', !playing);
      sb.setAttribute('aria-label', `Playback speed: ${n[0]}, ${n[1]}. Tap to change.`);
      if (say === true) { toastEl.innerHTML = `<span class="c">${chev(i)}</span><b>${n[0]}</b><em>${n[1]}</em>`; toastEl.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove('on'), 2200); }
    };
    sb.onclick = () => { spdUser = true; setSpeedIdx((speedIdx() + 1) % BETA_SPEEDS.length); };
    spdSync();
  }
}

async function loadIndex() {
  let lastErr;
  for (const d of SRC_DIRS) {
    try {
      const idx = await withTimeout(getJSON(d + 'index.json'), 15000, 'index');
      if (idx && Array.isArray(idx.nights) && idx.nights.length) return [idx, d];
      lastErr = new Error(d + 'index.json has no nights');
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('no replay data');
}

/* ---- street renderer mode: continuous ribbons (default when the night has streets_r + ribbons) or the old instanced quads (?ribbons=0).
   G is the renderer-neutral sample table used by picking, route binning and the fly readout. */
let rib = null, useRib = false, wetDirty = true, curF = 0;
let G = { n: 0, x: null, y: null, z: null, mask: null, cls: null, st: null, side: null, names: [] };
let ribs = null; const ensureStreets = () => (ribs ||= layStreets().catch((e) => { ribs = null; throw e; }));
async function layStreets() { // every street of the city, once: the graph the skater rides on (city/streets.js)
  const { graph, routes } = await withTimeout(loadStreets(streetFiles()), 60000, 'streets');
  rib = createStreets({ THREE, scene, camera, graph, routes, EX, glslRamp }); if (UP.on) { rib.uniforms.uOut.value = 1; rib.setIn(0); rib.setVisible(true); UP.streets((k) => rib.setIn(k)); }
  rib.setRouteColors(ROUTES.map((R) => R.def.color)); showStreets(); showStreetWeather(wetPref()); if (UP.open) rib.setPlain(true); if (selRoute >= 0) setRouteHighlight(selRoute); // plain until their weather is in and set to the hour
}
/* "Street weather" in Layers: off = plain grey roads, no weather colours and no legend for them. Kept for the next visit. */
const wetPref = (v) => { try { if (v !== undefined) localStorage.setItem('df-street-weather', v ? '1' : '0'); return localStorage.getItem('df-street-weather') !== '0'; } catch { return v ?? true; } };
function showStreetWeather(v) { $('wettoggle').checked = v; if (rib) rib.setPlain(!v); document.body.classList.toggle('plain-streets', !v); }
const showStreets = () => { if (rib) rib.setShown($('disttoggle').checked, !LV || LV.cityOn); };
function setMode(r) {
  useRib = r;
  if (r) {
    if (pointsMesh) pointsMesh.visible = false;
    rib.setVisible(true);
    const S = rib.samples; G = { n: S.S, x: S.x, y: S.y, z: S.z, mask: S.mask, cls: S.cls, st: S.st, side: null, names: S.names };
    wetNow = new Float32Array(S.S).fill(-1);
  } else {
    buildPoints(); pointsMesh.visible = true; if (rib) rib.setVisible(false);
    const N = pts.N, x = new Float32Array(N), z = new Float32Array(N);
    for (let k = 0; k < N; k++) { x[k] = pts.f[k * 4]; z[k] = pts.f[k * 4 + 2]; }
    G = { n: N, x, y: elevY, z, mask: pts.mask, cls: new Uint8Array(N), st: pts.st, side: pts.side, names: pts.streets };
    wetNow = wetAttr.array;
  }
  ROUTES.forEach((R, k) => { R.bins = null; R.grp = null; R.hi.visible = !r && k === selRoute; R.dim.visible = !r && k !== selRoute; });
  if (selRoute >= 0) setRouteHighlight(selRoute);
  wetDirty = true; document.body.classList.toggle('ribbons', r);
}
function ensureWet() { if (useRib && wetDirty) { rib.fillWet(wetNow, curF); wetDirty = false; } }

let picks = 0;
/// Another night may be picked while this one still loads: then this one is dropped, also if it fails.
async function selectNight(i) { const mine = ++picks, late = () => mine !== picks; try { await loadNight(i, late); } catch (e) { if (!late()) throw e; } }
async function loadNight(i, late) {
  const n = index.nights[i]; setStatus(`Loading ${nightLabel(n)}…`); if (RISE) $('clock-sub').textContent = 'Loading…'; else overlay.classList.remove('hide');
  const flag = new URLSearchParams(location.search).get('ribbons');
  let useR = flag !== '0' && !!(n.streets_r && n.ribbons);
  if (flag === '1' && !useR) toast('No ribbon data for this night: using the old street quads');
  let sb = null, wx = null, ru8 = null;
  if (useR) { // continuous ribbons: ribbons.bin/meta once, streets_r.u8 per night
    try {
      setStatus('Loading street geometry…'); await ensureStreets(); if (late()) return; setStatus(`Loading ${nightLabel(n)}: street wetness…`);
      const [rb, w2] = await Promise.all([withTimeout(getBuf(base + n.streets_r), 60000, 'ribbon street data'), getJSON(base + n.weather).catch(() => null)]);
      if (rb.byteLength % n.n_frames) throw new Error(`streets_r.u8 has ${rb.byteLength} bytes for ${n.n_frames} frames`);
      ru8 = new Uint8Array(rb); wx = w2;
    } catch (e) {
      if (late()) return; console.warn(e); if (!n.streets) throw e;
      toast('Ribbons unavailable (' + e.message + '): using the old street quads'); useR = false;
    }
  }
  if (late()) return;
  if (!useR) {
    const want = n.n_frames * pts.N;
    let w2;
    [sb, w2] = await Promise.all([withTimeout(getBuf(base + n.streets), 60000, 'street data'), getJSON(base + n.weather).catch(() => null)]);
    if (sb.byteLength !== want) throw new Error(`streets.u8 has ${sb.byteLength} bytes, expected ${want}`);
    wx = w2; if (late()) return;
  }
  setMode(useR);
  night = n; streets = sb ? new Uint8Array(sb) : null; weather = wx; fogGrid = n.fog_grid;
  wetRib = ru8; if (useR) rib.setNight(ru8, n.n_frames, ru8.length / n.n_frames);
  wetDirty = true;
  $('slider').max = n.n_frames - 1; $('wx-note').hidden = !n.approx_direction;
  const show = () => { tNow = clamp(tNow, 0, n.n_frames - 1); applyTime(true); colorStreets(); UP.done(); overlay.classList.add('hide'); $('status').textContent = RISE ? coverWords() : ''; if (RISE) openRoute(); }; // hidden overlay must not keep a stale 'Loading' text
  if (RISE) { UP.veil(); show(); next(); await still(); if (late()) return; } else setStatus('Loading fog…');
  const ok = n.fog && fogGrid ? await fog.build(base + n.fog, fogGrid) : false; if (late()) return;
  $('fogtoggle').disabled = !ok; $('fogdens').disabled = !ok; if (!ok) $('fogtoggle').checked = false;
  fog.setVisible($('fogtoggle').checked);
  show(); UP.fog();
}

const nightLabel = (n) => n.label.replace(/^(\w{3}),? (\d{1,2}) (\w{3})/, '$1 $3 $2'); // 'Thu 1 Oct, fog night' -> 'Thu Oct 1, fog night'
/* wall-clock label from ISO string (ignores offset: shows local time as written) */
function wall(iso, addMin) {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(iso); if (!m) return { time: '--:--', day: '' };
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5] + Math.round(addMin)));
  const p = (x) => String(x).padStart(2, '0');
  return { time: `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`, day: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }) + ' ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) }; // 'Thu Oct 1'
}

let ckT = 0, ckPend = '', ckTO = 0;
function setClock(txt, force) { // the clock text is redrawn at most 10 times a second (digits stay readable at speed); the last value always lands
  if (!NEWPB || force || performance.now() - ckT >= 100) { ckT = performance.now(); clearTimeout(ckTO); ckTO = 0; $('clock').textContent = txt; return; }
  ckPend = txt; if (!ckTO) ckTO = setTimeout(() => { ckTO = 0; ckT = performance.now(); $('clock').textContent = ckPend; }, 100);
}
let lastFrameKey = -1;
function applyTime(force) {
  if (!night) return;
  const nf = night.n_frames, f = clamp(tNow, 0, nf - 1), a = Math.floor(f), b = Math.min(a + 1, nf - 1), u = f - a;
  const w = wall(night.start_iso, f * night.step_min);
  setClock(w.time, force); $('clock-sub').textContent = w.day + ' ' + tzName(night.start_iso); if (UI2) ui2Clock(w, f);
  if (document.activeElement !== $('slider') || force) $('slider').value = f;
  const key = Math.round(f * 20);
  curF = f;
  skyTime(f);
  if (BX) BX.frame(f);
  if (useRib) rib.setFrame(f); // three uniform writes, nothing else
  if (force || key !== lastFrameKey) {
    lastFrameKey = key;
    if (useRib) wetDirty = true;
    else {
      const N = pts.N, A = a * N, B = b * N;
      for (let k = 0; k < N; k++) wetNow[k] = (streets[A + k] * (1 - u) + streets[B + k] * u) / 100 * 100;
      wetAttr.needsUpdate = true;
    }
    if (weather) {
      const i = Math.round(f), g = (arr, d = 0) => (arr && arr[i] != null ? arr[i].toFixed(d) : '--');
      const gF = (arr) => (arr && arr[i] != null ? tempNum(arr[i]).toFixed(0) : '--'); // deg C to the chosen unit
      $('wx-temp').textContent = `${gF(weather.temp_c)} ${tempUnit()}`; $('wx-dew').textContent = `${gF(weather.dewpoint_c)} ${tempUnit()}`;
      $('wx-wind').textContent = (weather.wind_ms && weather.wind_ms[i] != null ? speedNum(weather.wind_ms[i]).toFixed(0) : '--') + ` ${speedUnit()} ` + (weather.wind_dir ? compass(weather.wind_dir[i]) : '');
      $('wx-cloud').textContent = g(weather.cloud_low_pct, 0) + ' %';
      if (FOGV) fog.setWeather({ top: weather.fog_top_m ? weather.fog_top_m[i] : null, series: weather.fog_top_m, at: f, step_min: night.step_min, wind_ms: weather.wind_ms, wind_dir: weather.wind_dir });
      const s = weather.sun_el ? weather.sun_el[i] : null; $('wx-sun').textContent = s == null ? '--' : (s > 0 ? 'up ' : 'down ') + minus(s.toFixed(0)) + '°';
      const t = $('wx-temp').textContent.replace(' ', ''), dp = $('wx-dew').textContent.replace(' °', '°'), wd = $('wx-wind').textContent.trim() + ($('wx-note').hidden ? '' : '*');
      if (LV && LV.el) liveWx(i);
      if (UI2) $('wxline').innerHTML = ui2WxLine(i); else $('wxline').textContent = `${t} · dew ${dp} · ${wd} · ${$('wx-cloud').textContent.replace(' ', '')} cloud · sun ${s == null ? '--' : minus(Math.round(s)) + '°'}`;
    }
    if (hoverIdx >= 0) showTip(hoverIdx, hoverXY);
    ui2Refresh(false);
  }
  fog.setFrame((f * night.step_min) / fogGrid.frame_min);
}
function minus(v) { return String(v).replace('-', '\u2212'); } // true minus sign
function tzName(iso) { return /-07:00$/.test(iso) ? 'PDT' : /-08:00$/.test(iso) ? 'PST' : ''; }
function compass(d) { return d == null ? '' : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d / 45) % 8]; }

/* ------------------------------------------------------------------ controls */
function setPlaying(p) { playing = p; $('play').classList.toggle('playing', p); $('play').querySelector('.ic').innerHTML = UI2 ? (p ? ICON_PAUSE : ICON_PLAY) : p ? ICON_FOG_PAUSE : ICON_FOG_PLAY; $('play').setAttribute('aria-label', p ? 'Pause' : 'Play'); lastTs = 0; spdSync(); }
$('play').onclick = () => {
  if (night && !playing) { const lo = RNG ? RNG.lo : 0, hi = RNG ? RNG.hi : night.n_frames - 1; if (dirSign > 0 && tNow >= hi - 0.001) tNow = lo; else if (dirSign < 0 && tNow <= lo + 0.001) tNow = hi; }
  setPlaying(!playing);
};
$('slider').addEventListener('input', (e) => { if (LV) LV.rtPending = false; tNow = parseFloat(e.target.value); applyTime(true); });
$('speed').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; speed = +b.dataset.s;
  [...$('speed').children].forEach((c) => c.classList.toggle('on', c === b));
});
$('night').addEventListener('change', async (e) => { if (e.target.value === 'live' || String(e.target.value).startsWith('r:')) { if (!(LIVE && e.target.value === 'live')) goNight(e.target.value); return; } setPlaying(false); try { await selectNight(+e.target.value); } catch (err) { setStatus('Could not load this night: ' + err.message, true); } });
$('fogtoggle').addEventListener('change', (e) => fog.setVisible(e.target.checked));
$('fogdens').addEventListener('input', (e) => fog.setDensity(+e.target.value / 100));
/* "District streets": every street of Potrero Hill District and Sunset District as a wetness gradient (default on). */
$('disttoggle').addEventListener('change', () => { showStreets(); hideTip(); });
$('wettoggle').addEventListener('change', (e) => { wetPref(e.target.checked); showStreetWeather(e.target.checked); });
$('bldtoggle').addEventListener('change', (e) => { if (buildingsMesh) buildingsMesh.visible = e.target.checked; });

/* camera flights */
let flight = null;
function flyTo(pos, tgt, dur = 2600) {
  flight = { t0: performance.now(), dur, p0: camera.position.clone(), t0v: controls.target.clone(), p1: pos.clone(), t1: tgt.clone() };
}
const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* ------------------------------------------------------------------ picking */
const tip = $('tip'); let hoverIdx = -1, hoverXY = [0, 0];
const v3 = new THREE.Vector3();
function pick(cx, cy, maxPx) {
  if (!G.n || !night) return -1;
  if (camera.position.distanceTo(controls.target) > 9000) return -1;
  camera.updateMatrixWorld(); const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
  const W = innerWidth, H = innerHeight; let best = -1, bd = maxPx * maxPx;
  for (let k = 0; k < G.n; k++) {
    if (useRib && !rib.shown(k)) continue; // a hidden street is not pickable
    const x = G.x[k], y = G.y[k], z = G.z[k];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w <= 0) continue;
    const sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * .5 + .5) * W, sy = (1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w * .5 + .5)) * H;
    const d = (sx - cx) ** 2 + (sy - cy) ** 2; if (d < bd) { bd = d; best = k; }
  }
  return best;
}
const LONG_PRESS_MS = 450, TAP_SLOP = 8;
const longPress = () => !!BX; // data-layers UI: the street card needs a press and hold, with a finger or the mouse (no hover card, a short tap or click does nothing); the plain page keeps tap-to-show and hover
function showTip(k, xy) {
  ensureWet();
  const v = wetNow[k], cat = CATS[v < 20 ? 0 : v < 50 ? 1 : v < 80 ? 2 : v < 95 ? 3 : 4];
  const when = night ? wall(night.start_iso, curF * night.step_min).time : '';
  tip.innerHTML = v < 0 ? `no data<br>${G.names[G.st[k]]}` : `<span class="sw" style="background:${rgbCss(rampColor(v))}"></span><b>${Math.round(v)}</b> wetness · ${cat}${useRib ? ' (modelled)' : ''}<br>${G.names[G.st[k]]}${G.side ? `, ${G.side[k] ? 'right' : 'left'} side` : ''}${selRoute >= 0 && ((G.mask[k] >> ROUTES[selRoute].def.index) & 1) ? ' · on route' : G.cls[k] ? ' · district street' : ''} · ${when}`;
  if (BX) { const bh = BX.tip(k, v, when); if (bh) tip.innerHTML = bh; }
  tip.hidden = false;
  const topH = $('top').getBoundingClientRect().bottom, botY = (BX ? $('dock') : $('controls')).getBoundingClientRect().top; // keep the tooltip clear of the glass stacks
  tip.style.left = clamp(xy[0], 125, innerWidth - 125) + 'px'; tip.style.top = clamp(xy[1], topH + 70, botY - 6) + 'px';
}
function hideTip() { hoverIdx = -1; tip.hidden = true; }
let down = null;
let pressTimer = 0, pressFired = 0;
const cancelPress = () => { clearTimeout(pressTimer); pressTimer = 0; };
canvas.addEventListener('pointerdown', (e) => {
  if (fly) { endFly(); return; } down = { x: e.clientX, y: e.clientY, t: performance.now() }; if (e.pointerType === 'touch' || longPress()) hideTip();
  cancelPress();
  if (longPress() && e.isPrimary && (e.pointerType !== 'mouse' || e.button === 0)) { // press and hold: the card appears under the finger if it has not moved
    const x = e.clientX, y = e.clientY;
    pressTimer = setTimeout(() => {
      pressTimer = 0; if (!down) return;
      const k = pick(x, y, 30); if (k < 0) return;
      pressFired = performance.now(); hoverIdx = k; hoverXY = [x, y - 6]; showTip(k, hoverXY);
      try { if (navigator.vibrate) navigator.vibrate(8); } catch (err) { /* no haptics */ }
    }, LONG_PRESS_MS);
  }
});
canvas.addEventListener('pointercancel', cancelPress);
canvas.addEventListener('contextmenu', (e) => { if (longPress() && performance.now() - pressFired < 1500) e.preventDefault(); }); // Android opens a menu on a long press
canvas.addEventListener('pointerup', (e) => {
  cancelPress();
  if (!down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null;
  if (moved < TAP_SLOP && dt < 500 && e.pointerType !== 'mouse') {
    if (longPress()) return; // a short tap shows nothing; a long press already showed (and keeps) the card
    const k = pick(e.clientX, e.clientY, 30); if (k >= 0) { hoverIdx = k; hoverXY = [e.clientX, e.clientY - 6]; showTip(k, hoverXY); } else hideTip();
  }
});
let moveQ = 0;
canvas.addEventListener('pointermove', (e) => {
  if (down && pressTimer && Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_SLOP) cancelPress(); // a drag is not a press
  if (e.pointerType !== 'mouse' || e.buttons) { // dragging hides the card; with press and hold, finger jitter after the card shows must not
    if (e.buttons && (!longPress() || (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 3 * TAP_SLOP))) hideTip();
    return;
  }
  if (longPress()) return; // no hover card: press and hold instead
  const now = performance.now(); if (now - moveQ < 40) return; moveQ = now;
  const k = pick(e.clientX, e.clientY, 16);
  if (k >= 0) { hoverIdx = k; hoverXY = [e.clientX, e.clientY - 4]; showTip(k, hoverXY); } else hideTip();
});
canvas.addEventListener('pointerleave', () => { if (!isTouch) hideTip(); });

/* Camera floor guard: orbit, camera flights and the fly-along can never put the camera under the ground (or inside a hill).
   Highest of the terrain under the camera and four points CAM_PROBE m around it (the 60 m terrain triangles differ a little from the bilinear lookup),
   never below sea level, plus CAM_CLEAR m (the near plane is 8 m). OrbitControls re-reads camera.position every frame, so the user just feels the ground
   stop them. ?noclamp=1 switches it off for debugging. */
const CAM_CLEAR = 14, CAM_PROBE = 30, NOCLAMP = QP.get('noclamp') === '1';
function keepCameraAboveGround() {
  if (!terrainH || NOCLAMP) return;
  const p = camera.position, t = terrainH, d = CAM_PROBE;
  const g = Math.max(0, t.at(p.x, p.z), t.at(p.x + d, p.z), t.at(p.x - d, p.z), t.at(p.x, p.z + d), t.at(p.x, p.z - d)) + CAM_CLEAR;
  if (p.y < g) { p.y = g; camera.lookAt(controls.target); camera.updateMatrixWorld(); }
}

/* ------------------------------------------------------------------ beta performance (Settings > Performance), see docs/perf/README.md */
let lastMoveT = 0, camSig = '';
const keepDrawing = () => playing || (SKY && SKY.busy && SKY.busy(performance.now())) || (CL && CL.moves(performance.now() - lastRenderT)) || flight || fly || (BUSES && (BUSES.isMoving ? BUSES.isMoving() : true)) || (FOGV ? (fog.busy ? fog.busy() : false) : false) || (!FOGV && $('fogtoggle').checked);
const moving = (ts) => { // the camera moved this frame (orbit, damping, flights, fly-along): compared by value, so it does not depend on events
  const p = camera.position, t = controls.target, sig = p.x.toFixed(1) + p.y.toFixed(1) + p.z.toFixed(1) + t.x.toFixed(1) + t.z.toFixed(1);
  const m = sig !== camSig || !!flight || (fly && !fly.paused); camSig = sig; if (m) invalidate(2); return m;
};
/* Far buildings: a 16 m building under 4 device pixels switches to roofs only. Measured from the full-size buffer, so the lower resolution while moving does not flip it. */
const LODS = { cut: Infinity, wasCut: Infinity, dFar: 0, nFar: 0, nTiles: 0 };
function updateBuildingLod(force, city = buildingsMesh) {
  const tiles = city && city.userData.lod; if (!tiles) return;
  if (city.userData.refine && city.userData.refine(camera.position)) invalidate(3); // the laser city: all parts of the buildings near the camera
  const dF = 16 * innerHeight * BASE_PR / (2 * Math.tan(camera.fov * Math.PI / 360) * 4), c = camera.position;
  let nFar = 0, ch = false;
  for (const t of tiles) {
    const dx = Math.max(t.x0 - c.x, 0, c.x - t.x1), dz = Math.max(t.z0 - c.z, 0, c.z - t.z1), d = Math.hypot(dx, c.y, dz);
    /* taller buildings keep their walls further out (up to 2.5x, from the tallest building in the tile; only tiles with towers over about 30 m), and so do tiles seen side-on:
       from a steep angle the roofs carry the look, from a low angle the walls are most of what you see (downtown skyline) */
    const sinE = d > 0 ? c.y / d : 1, side = 1 - sinE * sinE, k = clamp(Math.sqrt(t.hmax / 30), 1, 2.5) * (1 + 1.2 * side * side), dk = dF * k;
    const want = PERF.lod && (t.isFar ? d > dk * 0.9 : d > dk * 1.1);
    const cut = d > LODS.cut; // on the street the haze ends the view, so what is behind it is not drawn
    if (want !== t.isFar || force || cut !== !!t.isCut) { t.isFar = want; t.isCut = cut; for (const m of t.near) m.visible = !want && !cut; for (const m of t.far) m.visible = want && !cut; ch = true; }
    if (want) nFar++;
  }
  LODS.dFar = dF; LODS.nFar = nFar; LODS.nTiles = tiles.length;
  if (ch) { invalidate(); perfNote(); }
}
/* Lower resolution while moving. Starts on for weak phones; on any device it also turns itself on if frames stay slow while moving (unless the user chose). */
let slow = [], autoDone = false;
function dynResTick(ts) {
  const want = PERF.dynres && ts - lastMoveT < 220 ? PERF.scale : 1;
  const pr = (CL && (CL.street || ((fly || aim) && CL.height < 200)) ? CL.ratio() : BASE_PR * (PERF.dynres ? want : 1)) * pixels;
  if (Math.abs(renderer.getPixelRatio() - pr) > 0.01) { renderer.setPixelRatio(pr); invalidate(3); }
  if (!autoDone && !PERF.dynres && PERF.stored.dynres === undefined && QP.get('dynres') === null && ts - lastMoveT < 120 && lastRenderT) {
    const dt = ts - lastRenderT; if (dt > 4 && dt < 250) slow.push(dt);
    if (slow.length >= 90) {
      slow.sort((a, b) => a - b);
      if (slow[45] > 30) { PERF.dynres = true; PERF.auto = true; syncPerfUi(); toast('Frames are slow while moving: lower resolution while moving is now on' + (MENUS ? '' : ' (Settings > Performance)')); }
      autoDone = true; slow = [];
    }
  }
}
/* Smooth edges: the scene goes into a 4x multisampled target and is blitted to the canvas with the sRGB conversion (the same path the fog pass uses). */
let aaRT = null, aaScene = null, aaCam = null;
const _aaSz = new THREE.Vector2();
function aaRender() {
  const gl = renderer.getContext(), sz = renderer.getDrawingBufferSize(_aaSz);
  if (!aaRT || aaRT.width !== sz.x || aaRT.height !== sz.y) {
    if (aaRT) aaRT.dispose();
    aaRT = new THREE.WebGLRenderTarget(sz.x, sz.y, { samples: Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0), type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }); aaRT.once = true; // one picture goes in at once, and nobody reads its depth (gpu/renderer.js)
    if (!aaScene) {
      aaCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); aaScene = new THREE.Scene();
      const m = new THREE.ShaderMaterial({ uniforms: { tex: { value: null } }, depthTest: false, depthWrite: false,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: 'varying vec2 vUv; uniform sampler2D tex; void main(){ gl_FragColor = linearToOutputTexel(vec4(texture2D(tex, vUv).rgb, 1.)); }' });
      aaScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)); aaScene.userData.m = m;
    }
    aaScene.userData.m.uniforms.tex.value = aaRT.texture;
  }
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(aaRT); renderer.render(scene, camera);
  renderer.setRenderTarget(prev); renderer.render(aaScene, aaCam);
}
/* Settings > Performance (beta). Three switches; a choice the user makes is remembered in this browser, otherwise the automatic rules above apply. */
function applyPerf() { if (!PERFON) return; if (FOGV && fog.setMsaa) fog.setMsaa(PERF.aa ? -1 : 0); updateBuildingLod(true); invalidate(4); }
function perfNote() {
  const n = $('pf-note'); if (!n) return;
  const why = PERF.auto ? ' (turned on automatically, frames were slow)' : PERF.weak && PERF.stored.dynres === undefined ? ' (on by default for this device)' : '';
  n.textContent = (PERF.lod ? `Far buildings simplified beyond ${long(LODS.dFar)}, ${LODS.nFar} of ${LODS.nTiles} tiles now` : 'All buildings at full detail') + ' · ' +
    (PERF.dynres ? `resolution ${Math.round(PERF.scale * 100)}% while moving${why}` : 'full resolution while moving') + ' · edges ' + (PERF.aa ? 'smoothed' : 'not smoothed');
}
function syncPerfUi() { for (const k of ['lod', 'dynres', 'aa']) { const e = $('pf-' + k); if (e) e.checked = !!PERF[k]; } perfNote(); }
function buildPerfUI() {
  if (!PERFON || $('bx-g-perf')) return;
  const sheet = $('sheet'); if (!sheet) return;
  const row = (k, t, s) => !BX ? `<label><input type="checkbox" id="pf-${k}"><span>${t}</span></label>` : `<label class="bx-tall"><input type="checkbox" id="pf-${k}"><span><i class="bx-tt"><b>${t}</b><small>${s}</small></i></span></label>`;
  const s = document.createElement('section'); s.className = 'bx-grp'; s.id = 'bx-g-perf';
  s.innerHTML = `${BX ? '<div class="bx-gh">Performance</div>' : '<h4>Performance</h4>'}<div class="tgs${BX ? ' bx-one' : ''}">
    ${row('lod', 'Simpler far buildings', 'Distant buildings drawn as roofs only')}
    ${row('dynres', 'Lower resolution while moving', 'Sharp again when you stop')}
    ${row('aa', 'Smooth edges', 'Antialiasing; turn off to save battery')}</div><p class="bx-hint" id="pf-note"></p>${UI2 ? '<button type="button" id="pf-bench">Run benchmark</button><p class="bx-hint">Flies over a hill in recorded weather and gives you a file with how fast it was.</p>' : ''}`;
  sheet.appendChild(s);
  if (UI2) $('pf-bench').onclick = () => import('./play/bench.js').then((m) => m.offer({ beta: BETA, now: { clouds: CLOUD.id, city: BUILT.id } })).catch((e) => { console.warn(e); toast('The benchmark did not load'); });
  s.addEventListener('change', (e) => {
    const k = e.target && e.target.id && e.target.id.slice(3); if (!['lod', 'dynres', 'aa'].includes(k)) return;
    PERF[k] = e.target.checked; PERF.stored[k] = e.target.checked; if (k === 'dynres') PERF.auto = false; perfSave(PERF.stored); applyPerf(); perfNote();
  });
  syncPerfUi(); applyPerf();
}
/* The one "Picture quality" choice of the shorter menus, in place of the three switches: auto forgets what was chosen, so the rules for the device apply again. */
function setPicture(v) {
  if (!PERFON) return;
  PERF.stored = v === 'sharp' ? { lod: false, dynres: false, aa: true } : v === 'saver' ? { lod: true, dynres: true, aa: false } : {};
  PERF.lod = PERF.stored.lod ?? true; PERF.dynres = PERF.stored.dynres ?? PERF.weak; PERF.aa = PERF.stored.aa ?? !PERF.weak; PERF.auto = false;
  perfSave(PERF.stored); syncPerfUi(); applyPerf();
}
/* Pixels for one of the page on the street. Picture quality moves it on beta: most of what a phone can give up down there */
function streetRatio() {
  if (window.__seat) return window.__seat.ratio(); // one of several views on one screen (party.js)
  const q = MENUS ? pictureChosen() : 'auto';
  if (q === 'saver') return Math.min(devicePixelRatio, 1);
  return isTouch ? Math.min(devicePixelRatio, q === 'sharp' ? 1.75 : 1.25) : Math.min(2, Math.max(1.5, devicePixelRatio));
}
/* what the three switches have been set to, here or in the old menu, as the one choice would say it: 'custom' when it is neither */
function pictureChosen() {
  const { lod, dynres, aa } = PERF.stored;
  if (lod === undefined && dynres === undefined && aa === undefined) return 'auto';
  return lod === false && dynres === false && aa === true ? 'sharp' : lod === true && dynres === true && aa === false ? 'saver' : 'custom';
}
async function tidyMenus() { // shorter menus, once the settings they are made of are built
  if (!MENUS || !BX) return;
  try { await FOG_MENU; await (await import('./menus.js')).tidy({ setSheet, picture: setPicture, chosen: pictureChosen(), oneFog: SOFT, engine, split: SPLIT }); } catch (e) { console.warn('short menus unavailable', e); }
}
/* every kind of input and every download can change what is on screen: draw a few frames after each (render-on-demand) */
if (PERFON) {
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'keyup', 'input', 'change', 'click', 'touchstart', 'touchmove', 'visibilitychange', 'transitionend']) addEventListener(ev, () => invalidate(3), { capture: true, passive: true });
  const f0 = window.fetch.bind(window); window.fetch = (...a) => f0(...a).finally(() => invalidate(3));
}

/* ------------------------------------------------------------------ main loop */
let drive = null, aim = null, pixels = 1; // the benchmark (play/bench.js): drive(ts, draw) decides when a picture is drawn and at what time, aim = where the camera is and what it looks at, pixels = share of the usual width
/* on the way down from the Overworld it holds the camera until both show the same */
addEventListener('popstate', () => { if ((!window.__lift || window.__lift.waits) && /\/overworld(\.html)?$/.test(location.pathname)) location.reload(); }); // reloaded after such a drop: Back only changes the address
/* what the pages around this one see of the map: overworld_drop.js holds it when the Overworld opened it, overworld_lift.js when it opened the Overworld */
let side = null, MG = null; function aloftSide() { // MG: the level tool's pins
  if (side) return side; const seen = () => ({ p: camera.position.toArray(), q: camera.quaternion.toArray(), fov: camera.fov, t: ONETRIP ? controls.target.toArray() : null }), root = document.documentElement.classList; let eye = null, home = null;
  if (ONETRIP) { const st = document.createElement('style'); st.textContent = 'html.df-led body > :not(#mid, iframe), html.df-led #stage > :not(#gl) { opacity: 0 !important; pointer-events: none !important; transition: opacity .4s; } html.df-lands body > :not(#mid, iframe), html.df-lands #stage > :not(#gl) { animation: df-lands .45s; } @keyframes df-lands { from { opacity: 0; } }'; document.head.append(st); }
  /* on the way out, while the Overworld gets ready: the camera draws back slowly */
  const drift = () => { const { p, q, fov, t } = home, d = p.map((v, i) => v - t[i]); let k = 1, was = 0, ran = 0; const step = (now) => { if (led !== mine) return; const dt = was ? Math.min(60, now - was) : 0; was = now; k *= 2 ** (dt / 1000 * .16 * Math.min(1, (ran += dt) / 450)); /* as the flight from there begins: CREEP in overworld_flyover.js */ led = mine = { p: d.map((v, i) => t[i] + v * k), q, fov }; invalidate(3); requestAnimationFrame(step); }; let mine = led = { p, q, fov }; requestAnimationFrame(step); };
  return (side = {
    /** Where its ground lies in the world, for the flight between here and the flat map. */ get meta() { return { ...meta, lat: 37.75, lon: -122.44 }; },
    get eye() { return (eye = seen()); }, unseen() { if (ONETRIP) root.add('df-led'); }, land() { if (!root.contains('df-led')) return; root.remove('df-led'); root.add('df-lands'); setTimeout(() => root.remove('df-lands'), 600); }, rest(v) { asleep = v; },
    fly(v) { led = v || home || (eye ||= seen()); if (!v) requestAnimationFrame(() => { led = home = null; controls.enabled = true; if (!MACRO) camera.far = 90000; camera.near = 8; camera.updateProjectionMatrix(); }); invalidate(3); },
    /** Up from the street if one is there, and outward. -> true once it does. */
    async out() { if (!ONETRIP) return false; if (CL?.holds) { CL.leave(); for (let i = 0; i < 120 && CL.holds; i++) await new Promise((ok) => setTimeout(ok, 100)); if (CL.holds) return false; } flight = null; home = seen(); root.add('df-led'); drift(); return true; },
    back() { if (home) { led = home; follow(home); } }, skate() { cityView().then((c) => { const r = c?.levels?.[0]?.route; if (r) c.join({ modeId: 'roam', route: r, at: r.start }); }); },
    /** George's level tool has the map: pins on the roads in place of all that is on the page, at noon without clouds (game/open/manage.js). */
    async manage() {
      const [c, { toolOn }, { viewOfRun }] = await Promise.all([cityView(), import('./game/open/manage.js'), import('./game/open/aloft.js')]), heightAt = (x, z) => (terrainH ? terrainH.at(x, z) : 0); if (!c) throw new Error('the streets are not there');
      root.add('tool-on'); fog.setVisible(false); showStreetWeather(false); clearRoute(false); setPlaying(false); for (let h = 0; night && h < night.n_frames; h++) { tNow = h; if (new Date(simEpoch() * 1000).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', hour: '2-digit', hour12: false }) === '12') break; } applyTime(true);
      MG = toolOn({ THREE, scene, camera, controls, world: c.world, heightAt }); let from = null; addEventListener('pointerdown', (e) => { from = e.target === canvas ? [e.clientX, e.clientY] : null; }); addEventListener('pointerup', (e) => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 6) MG.tap(e.clientX, e.clientY); from = null; });
      return { set(o, go) { MG.set(o, go); invalidate(4); }, look(pts) { const v = viewOfRun({ px: pts.map((p) => p[0]), pz: pts.map((p) => p[1]) }, innerWidth / innerHeight, camera.fov, heightAt), V = (p) => (p.isVector3 ? p : new THREE.Vector3(...(Array.isArray(p) ? p : [p.x, p.y, p.z]))); flyTo(V(v.p), V(v.t), 1200); } };
    },
    /** Gives back the graphics card. Its frame goes now, or free() below asks. */ dark() { freed = asleep = true; dropChip(renderer); },
    /** For good, and the lists of numbers too: this page is not seen again, it only holds the frame of the Overworld. */
    free() {
      if (freed) return; clearTimeout(TRAIL.wait); try { CL?.app?.stop(); } catch (e) { console.warn('street:', e); } this.dark(); TRAIL.stop(); try { BUSES?.dispose(); } catch (e) { console.warn('buses:', e); } const all = (...of) => { try { letGo(...of); } catch (e) { console.warn('memory:', e); } };
      all(scene, CL, GROUND, rib, buildingsMesh, LV, night, renderer, fog); for (const p of [LAND, FIRST]) Promise.resolve(p).then(all, () => {});
    },
  });
}
if (HOST) { let n = 0, since = 0; const landed = () => { since ||= performance.now(); return !LIVE || !UIX || MACRO?.landed || performance.now() - since > 2500; }; const wait = () => { if ((window.__ready || (RISE && rib && LV && landed())) && !flight) n++; invalidate(3); if (n < 8) { requestAnimationFrame(wait); return; } offered = performance.now(); aloftSide().unseen(); HOST.ready(aloftSide()); }; requestAnimationFrame(wait); }
const follow = (v) => { controls.enabled = false; if (v.far) { camera.near = Math.max(8, v.p[1] * .03); camera.far = Math.max(90000, v.far); } camera.position.fromArray(v.p); camera.quaternion.fromArray(v.q); camera.fov = v.fov; if (v.off) camera.setViewOffset(...v.off); else camera.clearViewOffset(); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };
const STRAWS = straws();
function frame(ts) { requestAnimationFrame(frame); if (asleep) return; try { if (drive) drive(ts, draw); else draw(ts); } catch (e) { if (!STRAWS.bad(e)) throw e; } }
function draw(ts) {
  TRAIL.frame();
  if (playing && night) {
    if (lastTs) {
      tNow += Math.min(NEWPB ? (speed === 1 ? 1e9 : 1) : 0.1, (ts - lastTs) / 1000) * (night ? simRate() : speed); // beta x1 is real time: no cap, so the clock stays with the wall clock even on a slow phone or after a hidden tab
      if (dirSign < 0) { const lo = RNG ? RNG.lo : 0; if (tNow <= lo) { tNow = lo; setPlaying(false); } } // playing backward stops at the start of the window
      else if (RNG) { if (tNow >= RNG.hi) { if (RNG.hi < LV.hiWant) { tNow = RNG.hi; setPlaying(false); } else tNow = RNG.lo + Math.min(tNow - RNG.hi, RNG.hi - RNG.lo); } } // live: loops inside the chosen range (stops if the next days are still loading)
      else if (tNow >= night.n_frames - 1) { tNow = night.n_frames - 1; setPlaying(false); }
    }
    lastTs = ts; applyTime(false);
  }
  const riding = !!CL && CL.holds; // the city view has the camera: on the street, or on the way
  if (led) follow(led); else if (riding) CL.frame(ts); else {
  if (aim) { controls.enabled = false; camera.position.set(aim.x, aim.y, aim.z); controls.target.set(aim.lx, aim.ly, aim.lz); camera.lookAt(controls.target); } else {
  if (flight) {
    const t = clamp((performance.now() - flight.t0) / flight.dur, 0, 1), e = ease(t);
    camera.position.lerpVectors(flight.p0, flight.p1, e); controls.target.lerpVectors(flight.t0v, flight.t1, e);
    if (t >= 1) flight = null;
  }
  flyStep(ts);
  controls.update();
  keepCameraAboveGround();
  }
  if (CL) CL.update(ts);
  }
  if (PERFON) { // resolution while moving, far buildings, and (when ondemand) skipping frames where nothing changed
    frameNo++;
    if (moving(ts)) lastMoveT = ts;
    dynResTick(ts);
    if (PERF.ondemand && !(dirty > 0 || keepDrawing() || ts - lastRenderT > 4000)) return;
    updateBuildingLod(false);
  }
  const dist = riding ? Math.max(60, CL.height) : camera.position.distanceTo(controls.target);
  fog.update(camera, dist, ts / 1000);
  if (pointMat && !useRib) pointMat.uniforms.uScale.value = clamp(dist / 450, 1, 12);
  if (useRib || (rib && UP.open)) rib.setLod(dist, innerHeight);
  const bs = clamp(dist / 450, 1, 80); beacons.forEach((b) => { b.scale.set(bs * 1.5, 1, bs * 1.5); b.material.opacity = marks ? .22 : 0; });
  const showLbl = dist < 3500 && marks;
  const edge = innerWidth < innerHeight ? 0.9 : 1.1;
  for (const L of labelEls) {
    v3.copy(L.p).project(camera);
    const vis = L.on && showLbl && v3.z < 1 && Math.abs(v3.x) < edge && Math.abs(v3.y) < 1.1;
    L.el.style.display = vis ? '' : 'none';
    if (vis) L.el.style.transform = `translate(-50%,-100%) translate(${clamp((v3.x * .5 + .5) * innerWidth, 70, innerWidth - 70)}px, ${(1 - (v3.y * .5 + .5)) * innerHeight}px)`;
  }
  if (BX) BX.render(ts);
  if (SKY) SKY.update(ts);
  if (BUSES && riding) BUSES.street(CL.world); else if (BUSES) BUSES.update(NEWPB && night ? { t: simEpoch(), speed: playing ? speed : 0 } : undefined); // buses follow the simulation clock (replay), public: wall clock
  if (MACRO) { if (night) MACRO.setTime(simEpoch() * 1000); MACRO.update(dist); }
  if (FOGV) fog.renderFrame(renderer, scene, camera, PERFON && PERF.aa ? aaRender : undefined); else if (PERFON && PERF.aa) aaRender(); else renderer.render(scene, camera);
  STRAWS.good(); CL?.over?.(); MG?.frame();
  if (PERFON) { lastRenderT = ts; if (dirty > 0) dirty--; }
}

/* ------------------------------------------------------------------ live preview (?live=1), see PLAN_LIVE_DATA.md section 9
   live/index.json + day0..2.u8 (frame-major, columns = data/ribbons.bin samples then live/ribbons_city.bin samples, hourly frames),
   fog0..2.png, status.json. Day 0 is shown first; days 1-2 load in the background and the bar grows when they arrive. */
const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => { invalidate(3); res(i); }; i.onerror = () => rej(new Error('image ' + u)); i.src = u; });
const ptFmt = (iso, o) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', hour12: false, ...o });
let LV = null; // { idx, st, ST, S1, el }
const LQ = new URLSearchParams(location.search).get('livetest'); // preview testing: 'delayed' | 'forecast'
function liveSetData(u8, nf) { LV.u8 = u8; LV.nf = nf; rib.setNight(u8, nf, LV.ST); wetDirty = true; }
async function composeFog(idx) { // the three day PNGs -> one contiguous tile sheet (frame i = tile i), so the shader can interpolate across day boundaries
  const g = idx.fog_grid, imgs = await Promise.all(idx.fog_files.map((f) => loadImg(base + f + LV.V))), rows = Math.ceil(idx.n_frames / g.cols);
  const cv = document.createElement('canvas'); cv.width = g.cols * g.w; cv.height = rows * g.h;
  const cx = cv.getContext('2d');
  idx.frame_ranges.forEach(([a, b], k) => { for (let j = 0; j < b - a; j++) { const gi = a + j; cx.drawImage(imgs[k], (j % g.cols) * g.w, Math.floor(j / g.cols) * g.h, g.w, g.h, (gi % g.cols) * g.w, Math.floor(gi / g.cols) * g.h, g.w, g.h); } });
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  return { url: URL.createObjectURL(blob), grid: { ...g, rows } };
}
const ageNow = () => (LQ === 'delayed' ? 130 : LV && LV.real && LV.asof ? (Date.now() - Date.parse(LV.asof)) / 60000 : null);
const fmtAge = (m) => { m = Math.round(m); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
function liveBar(idx, st) { // ui2 only: status inputs, data notices in the dock, City streets switch, weather extras
  const asof = st && st.generated_iso ? st.generated_iso : idx.data_as_of;
  const real = !!(st && st.scheduled); // false for the static preview snapshot: it never updates, so its age is not shown (a banner would be permanent)
  const ageMin = LQ === 'delayed' ? 130 : real && asof ? (Date.now() - Date.parse(asof)) / 60000 : null;
  LV.asofTxt = asof ? ptFmt(asof, { weekday: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '') : 'unknown time';
  LV.real = real; LV.ageMin = ageMin; LV.asof = asof;
  const fo = LQ === 'forecast' || !!(st && st.mode && st.mode !== 'observations_nudged') || idx.observed_until_frame == null;
  const stack = document.createElement('div'); stack.id = 'lvstack'; $('dock').prepend(stack);
  const bl = BETA ? String((st && st.beta && st.beta.label) || 'settings not stated').replace(/[<>&"]/g, '') : PROMO ? String((st && st.promoted && st.promoted.label) || '').replace(/[<>&"]/g, '') : '';
  if (BETA) document.title = 'Beta preview · ' + document.title;
  LV.betaLabel = bl; LV.betaBanner = BETA ? `<div class="lvb warn">Beta preview: ${bl}. Not the public forecast.</div>` : ''; // the dock banner is the fallback only: beta_ui.js shows the Beta tag on the status line and a note in settings instead
  stack.innerHTML = (ageMin != null && ageMin > 90 ? `<div class="lvb warn">Data delayed. Last update was ${fmtAge(ageMin)} ago. Showing the most recent run.</div>` : '') +
    (fo ? '<div class="lvb info">Forecast only. No recent station or satellite readings, so nothing is corrected by observations.</div>' : '');
  // City streets layer switch (next to District streets), default on
  const lab = document.createElement('label'); lab.innerHTML = '<input type="checkbox" id="citytoggle" checked><span>City streets</span>';
  $('disttoggle').closest('label').before(lab);
  $('citytoggle').addEventListener('change', (e) => { LV.cityOn = e.target.checked; showStreets(); hideTip(); });
  // weather: rain row (kept for the hidden grid) and the source line
  const rain = document.createElement('div'); rain.className = 'wx'; rain.innerHTML = '<span class="k">Rain</span><span class="v" id="wx-rain">--</span>';
  $('wxgrid').insertBefore(rain, $('wx-note'));
  const src = document.createElement('div'); src.className = 'note'; src.id = 'wx-src'; $('wxgrid').appendChild(src);
  // Time range switch (settings, between Night/Speed and Layers): total bar length around the data time
  const hrs = Math.round((idx.n_frames - 1) * idx.step_min / 60), row = document.createElement('div'); row.className = 'sec'; row.id = 'rngrow';
  row.innerHTML = `<h4>Time range</h4><div class="seg" id="range" role="group" aria-label="Time range"><button type="button" data-r="24">24 h</button><button type="button" data-r="48">48 h</button><button type="button" data-r="all">All \u00b7 ${hrs} h</button></div><div class="note" id="rngnote"></div>`;
  $('sheet').querySelector('.two.sec').after(row);
  $('range').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; LV.range = b.dataset.r;
    try { localStorage.setItem(RNG_KEY, LV.range); } catch { /* not persisted */ }
    applyRange(); applyTime(true); ui2Track(); ui2Refresh(true);
  });
  LV.el = { ld: $('trkld'), load: { textContent: '' } };
  $('trkld').hidden = false;
  new ResizeObserver(ui2Track).observe($('trk')); setBandVars();
}
function liveWx(i) { // rain row + source line for the selected hour
  const p = weather && weather.precip_mm ? weather.precip_mm[i] : null;
  $('wx-rain').textContent = p == null ? '--' : `${rain(p)}/h`;
  const fr = LV.idx.observed_until_frame, obs = fr != null && i <= fr;
  $('wx-src').textContent = obs ? 'Observed hours: model nudged to Fort Point (CO-OPS), KSFO/KOAK/KHAF and GOES-18 satellite.' : 'Forecast hours: NWS RRFS model via Open-Meteo.';
}
const RNG_OPTS = { 24: [6, 18], 48: [12, 36], all: null }, RNG_KEY = 'df_live_range'; // [frames back, frames ahead] of the data tick
function rangeLoad() { if (BENCH) return 'all'; try { const v = localStorage.getItem(RNG_KEY); if (v != null && v in RNG_OPTS) return v; } catch { /* no storage */ } return '24'; }
function applyRange() { // slider min/max = visible window; frame data and shader time are untouched. Days not loaded yet limit the right end until they arrive.
  if (!LV || !night) return;
  const nF = LV.idx.n_frames, o = RNG_OPTS[LV.range], a = LV.idx.observed_until_frame != null ? LV.idx.observed_until_frame : LV.anchor;
  const lo = o ? Math.max(0, a - o[0]) : 0, want = o ? Math.min(nF - 1, a + o[1]) : nF - 1, hi = Math.min(want, night.n_frames - 1);
  LV.lo = lo; LV.hiWant = want; RNG = { lo, hi };
  const sl = $('slider'); sl.min = lo; sl.max = hi; tNow = clamp(tNow, lo, hi);
  const t0 = Date.parse(LV.idx.start_iso), H = (f) => ptFmt(new Date(t0 + f * LV.idx.step_min * 60000).toISOString(), { weekday: 'short', hour: 'numeric', hour12: true }).replace(',', '');
  LV.spanTxt = H(lo) + ' \u2013 ' + H(want);
  const n = $('rngnote'); if (n) n.textContent = `${LV.spanTxt} \u00b7 ${Math.round((a - lo) * LV.idx.step_min / 60)} h back \u00b7 ${Math.round((want - a) * LV.idx.step_min / 60)} h ahead`;
  const rg = $('range'); if (rg) [...rg.children].forEach((b) => b.classList.toggle('on', b.dataset.r === LV.range));
  trkSig = ''; stSig = '';
}
function liveRouteCols(R) { const ks = []; for (const a of routeBins(R).values()) for (const k of a) ks.push(k); return ks; }
function livePeak(R) { // frame where the route's mean wetness is highest inside the visible time range (loaded frames only)
  const lo = RNG ? RNG.lo : 0, hi = Math.min(RNG ? LV.hiWant : LV.nf - 1, LV.nf - 1), key = lo + '|' + hi + '|' + LV.nf;
  if (R.lvPk && R.lvPk.key === key) return R.lvPk.f;
  const ks = liveRouteCols(R); let bf = -1, bv = -1;
  for (let f = lo; f <= hi; f++) {
    let s = 0, n = 0; const o = f * LV.ST;
    for (const k of ks) { const v = LV.u8[o + k]; if (v !== 255) { s += v; n++; } }
    if (n && s / n > bv) { bv = s / n; bf = f; }
  }
  R.lvPk = { key, f: bf }; return bf;
}
const goNight = (v) => { // the Night list switches between live and a past night by reloading in that mode
  const q = new URLSearchParams(location.search); for (const k of ['live', 'night', 'liveerr', 'route']) q.delete(k);
  if (v !== 'live') q.set('night', v.replace(/^r:/, ''));
  const s = q.toString(); location.href = location.pathname + (s ? '?' + s : '');
};
function liveNightList() { // live first; the past nights are added once their index has loaded
  const sel = $('night'); sel.innerHTML = `<option value="live">${UIX ? 'Live' : 'Live (beta)'}</option>`;
  loadIndex().then(([ri]) => {
    sel.insertAdjacentHTML('beforeend', '<optgroup label="Past nights">' + ri.nights.map((n) => `<option value="r:${n.id}">${nightLabel(n)}${n.approx_direction ? ' *' : ''}</option>`).join('') + '</optgroup>');
    sel.value = 'live';
  }).catch((e) => console.warn('past nights list unavailable', e));
}
/* What the live map starts with: which files there are, and with `soon`, a promise, the first day's too, once it is there */
let LIVENOW = null;
async function liveNow(soon = null) {
  base = BENCH ? 'play/weather/' : BETA ? 'live_beta/' : 'live/';
  const st = !BETA && PST ? PST : await getJSON(base + 'status.json', { cache: 'no-store' }).catch(() => null);
  const V = st && st.generated_iso ? '?v=' + encodeURIComponent(st.generated_iso) : ''; // a new run is a new URL, so index, days and fog always belong together
  const idx = await withTimeout(getJSON(base + 'index.json' + V), 15000, 'live index');
  const load = () => Promise.all([withTimeout(getBuf(base + idx.frame_files[0] + V), 60000, 'day 0'), getJSON(base + idx.weather + V).catch(() => null)]); let days = null; const day = () => (days ||= load().catch((e) => { if (!RISE) throw e; console.warn('once more', e); return load(); }));
  soon?.then(() => day().catch(() => {})); return { st, V, idx, day };
}
async function bootLive() {
  const { st, V, idx, day } = await (LIVENOW || liveNow());
  const S1 = idx.ribbons_n, S2 = idx.ribbons_city_n, ST = S1 + S2, nF = idx.n_frames, f0 = idx.frame_ranges[0][1] - idx.frame_ranges[0][0];
  LV = { idx, st, ST, S1, V, el: null, cityOn: true, u8: null, nf: 0, range: rangeLoad(), anchor: 0, lo: 0, hiWant: 0, spanTxt: '' };
  if (LQ === 'forecast') idx.observed_until_frame = null;
  index = { nights: [idx] }; liveNightList();
  setStatus('Loading street geometry…');
  await ensureStreets();
  if (rib.samples.S !== ST) throw new Error(`live index expects ${ST} street samples, the streets have ${rib.samples.S}`);
  setStatus('Loading live street wetness…');
  const [d0, wx] = await day();
  if (d0.byteLength !== f0 * ST) throw new Error(`${idx.frame_files[0]} has ${d0.byteLength} bytes, expected ${f0 * ST}`);
  if (HOST) await still(); // not in the middle of the flight down
  setMode(true);
  night = { ...idx, label: 'Live snapshot', n_frames: f0 }; weather = wx;
  liveSetData(new Uint8Array(d0), f0);
  fogGrid = { ...idx.fog_grid, rows: idx.fog_grid.rows[0] };
  const bringFog = async () => {
    if (!RISE) setStatus('Loading fog…');
    if (fog.setData3d) fog.setData3d(UIX ? idx.fog3d || null : null, base, V); // beta, and the public page once its build has them (guide 04): 3D fog files, used when the fog lab switch data3d is on
    if (fog.setTravel) fog.setTravel(UIX && idx.fog5 && idx.fog5.index ? { url: base + idx.fog5.index, t0ms: Date.parse(idx.start_iso) } : null); // beta only (guide 08 B): 5-minute fog frames, used when the fog lab switch travel is on
    if (fog.setSky) fog.setSky(UIX && idx.sky && idx.sky.index ? { url: base + idx.sky.index, t0ms: Date.parse(idx.start_iso) } : null); // the wide clouds and the city's fog as one sky (skydeck.js)
    MACROSRC = UIX && idx.goes5 && idx.goes5.macro ? base + idx.goes5.macro : null; if (MACRO) MACRO.setSource(MACROSRC); if (UIX && (idx.sky || MACROSRC)) wideView(); // guide 09: macro cloud frames (live_beta/macro/index.json)
    UP.veil(); const ok = await fog.build(base + idx.fog_files[0] + V, fogGrid);
    $('fogtoggle').disabled = !ok; $('fogdens').disabled = !ok; if (!ok) $('fogtoggle').checked = false;
    fog.setVisible($('fogtoggle').checked);
  };
  if (!RISE) await bringFog();
  $('wx-note').hidden = true;
  const asof = st && st.generated_iso ? Date.parse(st.generated_iso) : Date.now(), t0 = Date.parse(idx.start_iso);
  LV.anchor = clamp(Math.round((asof - t0) / 3600000), 0, nF - 1); // frame of the data time; used when there is no observed_until_frame
  tNow = clamp(LV.anchor, 0, f0 - 1);
  liveBar(idx, st);
  await initBeta(); buildPerfUI(); await tidyMenus();
  applyRange();
  if (NEWPB && !BENCH) { LV.rtPending = true; LV.rtT0 = t0; liveRealTime(); } // beta opens at the real current time and plays at real time (x1) ...
  applyTime(true); ui2Track();
  colorStreets(); UP.done(); overlay.classList.add('hide'); $('status').textContent = RISE ? coverWords() : ''; if (RISE) openRoute();
  next(); if (RISE) { await still(); await bringFog().catch((e) => console.warn('no fog', e)); applyTime(true); UP.fog(); } // the menus don't wait for the fog
  liveRest(idx, d0, f0, nF, ST); // background: days 1-2 (not awaited)
}
function liveRealTime() { // jump to the wall-clock time and play at x1; waits until the days that contain 'now' are loaded (then the range allows it)
  if (!LV || !LV.rtPending || !RNG) return;
  const f = (Date.now() - LV.rtT0) / (LV.idx.step_min * 60000);
  if (f > RNG.hi + 1e-6 && RNG.hi < LV.hiWant) return; // later days still loading: try again when they arrive
  LV.rtPending = false; tNow = clamp(f, RNG.lo, RNG.hi); dirSign = 1; setPlaying(true);
  if (!spdUser) setSpeedIdx(0);
}
async function liveRest(idx, d0, f0, nF, ST) {
  try {
    LV.el.load.textContent = 'loading the next days…';
    const rest = await Promise.all(idx.frame_files.slice(1).map((f) => getBuf(base + f + LV.V)));
    const full = new Uint8Array(nF * ST); full.set(new Uint8Array(d0), 0);
    let o = f0 * ST;
    rest.forEach((b, i) => { const k = i + 1, nfk = idx.frame_ranges[k][1] - idx.frame_ranges[k][0]; if (b.byteLength !== nfk * ST) throw new Error(`${idx.frame_files[k]} has ${b.byteLength} bytes, expected ${nfk * ST}`); full.set(new Uint8Array(b), o); o += b.byteLength; });
    const cf = await composeFog(idx); await still();
    liveSetData(full, nF); night.n_frames = nF;
    fogGrid = cf.grid; await fog.build(cf.url, fogGrid); fog.setVisible($('fogtoggle').checked);
    applyRange(); if (NEWPB) liveRealTime(); LV.el.load.textContent = ''; LV.el.ld.hidden = true; ui2Track(); applyTime(true); ui2Refresh(true);
    window.__liveFull = true;
  } catch (e) { console.warn(e); LV.el.load.textContent = 'later days unavailable'; LV.el.ld.hidden = true; }
}

/* ------------------------------------------------------------------ redesigned chrome (body.ui2: ?live=1 and ?ui=2), see UI_REDESIGN_PLAN.md
   One dock (weather+legend+settings / fog play+time track+clock / status), route chip with wetness line and profile strip,
   route list with mini profiles. The existing elements and handlers are reused; this block only builds the extra bits and updates them. */
const UI2_INFO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>';
const PROF_N = 24, PROF_NODATA = 'rgba(157,176,201,.25)';

function ui2Build() {
  $('rbtn').querySelector('.tx').insertAdjacentHTML('beforeend', '<span class="wt" id="rwet" hidden></span>');
  $('rbtn').insertAdjacentHTML('beforeend', '<span class="prof" id="rprof" hidden></span>');
  $('fpst').insertAdjacentHTML('beforebegin', '<span id="fptx"><span class="nm" id="fpnm"></span><span class="st" id="fpsub"></span></span>');
  const g = document.createElement('button'); g.id = 'gear'; g.type = 'button'; g.className = 'ib'; g.title = 'Settings'; g.setAttribute('aria-label', 'Settings'); g.innerHTML = `${ICON_LAYERS}<span>Layers</span>`;
  g.onclick = () => setSheet($('sheet').hidden); rail.appendChild(g);
  $('legend').querySelector('.ticks').innerHTML = '<span>dry</span><span>wet</span>';
  const tr = document.createElement('div'); tr.id = 'trk';
  tr.innerHTML = '<div id="trkdays"></div><div class="rail"></div><div class="obs" id="trkobs"></div><div class="played" id="trkplay"></div><i class="now" id="trknow" hidden></i><i class="thumb" id="trkthumb"></i><i class="ld" id="trkld" hidden></i>';
  $('slider').before(tr); tr.appendChild($('slider'));
  const st = document.createElement('div'); st.id = 'st3'; st.innerHTML = '<span class="stl" id="st3l"></span>'; $('timebar').after(st);
  st.appendChild($('poc')); $('poc').innerHTML = '<span class="pill">' + UI2_INFO + '5 m sim · not a forecast</span>';
  $('legend').after($('poc')); // about, at the end of the weather row
}

/* time track: observed part solid, forecast part dotted, yellow tick at the data time, played part cyan, day labels at local midnights */
let trkSig = '';
function ui2Track() {
  const tr = $('trk'); if (!tr || !night) return;
  const sl = $('slider'), max = +sl.max, min = +sl.min || 0, W = tr.clientWidth; if (!(max > min) || !W) return;
  const x = (f) => 8 + clamp((f - min) / (max - min), 0, 1) * (W - 16);
  const fr = LV ? LV.idx.observed_until_frame : max; // replay (?ui=2): the whole night is drawn as observed
  $('trkthumb').style.left = x(tNow) + 'px'; $('trkplay').style.width = Math.max(0, x(tNow) - 8) + 'px';
  $('trkobs').style.width = fr == null ? '0px' : Math.max(0, x(fr) - 8) + 'px';
  const nw = $('trknow'); nw.hidden = !(LV && fr != null); if (!nw.hidden) nw.style.left = x(fr) + 'px';
  if (BX) BX.track(x, min, max);
  const sig = min + '|' + max + '|' + W + '|' + night.start_iso; if (sig === trkSig) return; trkSig = sig;
  const dl = $('trkdays'); dl.textContent = ''; const marks = [];
  for (let f = Math.ceil(min); f <= max; f++) { const w = wall(night.start_iso, f * night.step_min); if (f !== Math.ceil(min) && w.time !== '00:00') continue; marks.push({ t: w.day.split(' ')[0], x: x(f) }); }
  marks.forEach((m, i) => { // drop a label that would collide with the next one
    if (i + 1 < marks.length && marks[i + 1].x - m.x < 44) return;
    const s = document.createElement('span'); s.textContent = m.t; s.style.left = m.x + 'px'; dl.appendChild(s);
  });
}
let stSig = '';
function ui2Clock(w, f) { // clock second line, status line, track
  const i = Math.round(f), fr = LV ? LV.idx.observed_until_frame : null, fc = !!LV && (fr == null || i > fr);
  // label: observed | estimated | forecast. 'estimated' appears only when the index marks this frame 'interpolated' (fog5 frame kinds, guide 08); today's data never does.
  const tk = !fc && LV && fog.travelKind ? fog.travelKind((f * night.step_min) / fogGrid.frame_min) : null; // 5-minute fog frames (lab switch travel): the kind of the frame on screen
  const kd = fc ? 'forecast' : ((LV && LV.idx.kinds && LV.idx.kinds[i] === 'interpolated') || tk === 'interpolated' ? 'estimated' : 'observed');
  $('clock-sub').textContent = LV ? `${w.day.split(' ')[0]} · ${kd}` : w.day + ' ' + tzName(night.start_iso);
  $('clock-sub').classList.toggle('fc', fc); $('clock-sub').classList.toggle('est', kd === 'estimated');
  let t = LV
    ? (fc ? (LV.real && ageNow() != null ? `Forecast (NWS RRFS) \u00b7 updated ${fmtAge(ageNow())} ago` : 'Forecast hour \u00b7 NWS RRFS model') : LV.real ? `As of ${LV.asofTxt}` + (ageNow() != null ? ` \u00b7 updated ${fmtAge(ageNow())} ago` : '') : `Snapshot \u00b7 as of ${LV.asofTxt}`)
    : nightLabel(night) + ' · replay';
  if (LV && LV.range !== 'all' && LV.spanTxt) { // short range: the visible span first, then where the data comes from
    const sh = LV.real && ageNow() != null ? `updated ${fmtAge(ageNow())} ago` : fc ? 'forecast hour' : LV.real ? `as of ${LV.asofTxt}` : `snapshot ${LV.asofTxt}`;
    t = `${LV.spanTxt} \u00b7 ${sh}`;
  }
  if (t !== stSig) { $('st3l').textContent = t; stSig = t; }
  ui2Track();
}
function ui2WxLine(i) { // the temperature large, then dew point, wind, low and high cloud and rain on two short lines
  const g = (a) => (a && a[i] != null ? a[i] : null), F = (c) => (c == null ? '--' : Math.round(tempNum(c)));
  const ws = g(weather.wind_ms), c = g(weather.cloud_low_pct), p = g(weather.precip_mm);
  /* high: the share of the sky where one sees cloud above the low ones; together they are the forecast's whole cover. A phone has room for one of the two: rain when it falls, otherwise the high cloud */
  const all = g(weather.cloud_pct), high = all == null || c == null ? null : Math.round(Math.max(0, all - c)), wet = p != null && p >= 0.05, only = (yes) => (high != null && yes ? ' class="roomy"' : '');
  const wind = (weather.wind_dir ? compass(weather.wind_dir[i]) + ' ' : '') + (ws == null ? '--' : Math.round(speedNum(ws))) + `\u00a0${speedUnit()}` + ($('wx-note').hidden ? '' : '*');
  return `<b class="big">${F(g(weather.temp_c))}°</b><span class="more"><span><i>dew</i> ${F(g(weather.dewpoint_c))}°</span><span>${wind}</span><span><i>${high == null ? '' : `<span${only(wet)}>low </span>`}cloud</i> ${c == null ? '--' : Math.round(c)}%</span>${high == null ? '' : `<span${only(wet)}><i>high</i> ${high}%</span>`}${p == null ? '' : `<span${only(!wet)}><i>rain</i> ${rain(p < 0.05 ? 0 : p).replace(' ', '\u00a0')}/h</span>`}</span>`;
}

/* route profile: the route's samples grouped into 24 equal stretches along its length, mean wetness per stretch, drawn as hard-stop gradient */
function routeGroups(R) {
  if (R.grp) return R.grp;
  const bins = routeBins(R), nb = Math.max(1, Math.ceil(R.len / 20)), g = Array.from({ length: PROF_N }, () => []);
  for (const [b, ks] of bins) { const a = g[Math.min(PROF_N - 1, Math.floor(b * PROF_N / nb))]; for (const k of ks) a.push(k); }
  return (R.grp = g);
}
function routeStat(R) {
  const grp = routeGroups(R), prof = []; let sum = 0, n = 0, mx = -1;
  for (const ks of grp) {
    let s = 0, m = 0;
    for (const k of ks) { const v = wetNow[k]; if (v >= 0) { s += v; m++; if (v > mx) mx = v; } }
    prof.push(m ? s / m : -1); sum += s; n += m;
  }
  return { prof, avg: n ? sum / n : -1, mx };
}
function profGradient(vals) {
  return 'linear-gradient(90deg,' + vals.map((v, i) => `${v < 0 ? PROF_NODATA : rgbCss(rampColor(v))} ${(i / PROF_N * 100).toFixed(2)}% ${((i + 1) / PROF_N * 100).toFixed(2)}%`).join(',') + ')';
}
let chipT = 0, chipTO = 0;
function ui2Chip(force) { // route chip: wet line (avg, worst, peak hour) and profile strip; chip height follows the selection
  document.body.classList.toggle('ui2-route', selRoute >= 0);
  const R = selRoute >= 0 ? ROUTES[selRoute] : null, w = $('rwet'), p = $('rprof');
  if (!R || !night || !G.n) { w.hidden = true; p.hidden = true; if (BX) BX.chip(null); return; }
  const now = performance.now();
  if (!force && now - chipT < 120) { if (!chipTO) chipTO = setTimeout(() => { chipTO = 0; ui2Chip(true); }, 130); return; }
  chipT = now; ensureWet();
  const s = routeStat(R); if (MENUS) $('rstat').textContent = barStats(R, s.avg); // the one line: the wetness is in it
  if (s.avg < 0) { w.hidden = true; p.hidden = true; if (BX) BX.chip(null); return; }
  let pk = '';
  if (LV && LV.u8 && !MENUS) { const f = livePeak(R); if (f >= 0) pk = ' · peaks ' + ptFmt(new Date(Date.parse(LV.idx.start_iso) + f * LV.idx.step_min * 60000).toISOString(), { weekday: 'short', hour: 'numeric', hour12: true }).replace(',', ''); }
  w.innerHTML = `Wet <b>${Math.round(s.avg)}</b> avg, <b>${Math.round(s.mx)}</b> worst${pk}`; w.hidden = MENUS;
  p.style.background = profGradient(s.prof); p.hidden = false;
  if (BX) BX.chip(MENUS ? null : R); // water depth stays in a street's details
}
let listT = 0, listTO = 0;
function ui2List(force) { // route list rows: mini profile and current mean wetness
  if ($('rpop').hidden || !night || !G.n) return;
  const now = performance.now();
  if (!force && now - listT < 200) { if (!listTO) listTO = setTimeout(() => { listTO = 0; ui2List(true); }, 210); return; }
  listT = now; ensureWet();
  for (const b of $('rlist').querySelectorAll('.ritem[data-i]')) {
    const s = routeStat(ROUTES[+b.dataset.i]), wn = b.querySelector('.wn');
    b.querySelector('.mp').style.background = profGradient(s.prof);
    wn.textContent = s.avg < 0 ? '' : Math.round(s.avg);
  }
}
function ui2Refresh(force) { if (UI2) { ui2Chip(force); ui2List(force); } }
function ui2Fly(s) { // flyover panel: route name and "0.33 of 0.78 mi · wet 84 here"
  const R = fly.R, a = shortName(R.def, ZONES), b = `${mi(s)} of ${mi(R.len)}` + (fly.w == null ? '' : BX && BX.slick() ? ` · ${BX.flyHere(R, s, fly.w)}` : ` · wet ${fly.w} here`);
  if (fly.nm !== a) { $('fpnm').textContent = a; fly.nm = a; }
  if (fly.sub !== b) { $('fpsub').textContent = b; fly.sub = b; }
}
if (UI2) ui2Build();

/* ------------------------------------------------------------------ playground (play/play.js): ?beta=1&play=clouds lays a panel over the app to compare ways of doing one thing. Nothing of it is loaded otherwise, and the app carries on if it fails */
function playCity() { // for play/pair.js: other buildings in place of those the app started with, or beside them
  let beside = null;
  return {
    asked: BUILT.id, quality: isTouch ? 'low' : 'med', get mesh() { return buildingsMesh; }, view: () => cityView().then(() => CL), lod: (mesh) => updateBuildingLod(false, mesh),
    load: async (name) => (await import('./city/laser.js')).loadLaser(getBuf, name), build: (city) => city.build({ THREE, far: PERFON, farTint: FAR_TINT }),
    put(mesh, other) {
      const seen = buildingsMesh.visible; for (const m of [buildingsMesh, beside]) if (m && m !== mesh && m !== other) scene.remove(m);
      for (const m of [mesh, other]) if (m && m.parent !== scene) { if (DRESS) m.userData.dress(...DRESS); m.scale.y = EX; scene.add(m); }
      buildingsMesh = mesh; beside = other; for (const m of [mesh, other]) if (m) { m.visible = seen; updateBuildingLod(true, m); } invalidate(4);
    },
  };
}
const PLAYP = BETA && QP.get('play') ? import('./play/play.js').then((m) => m.start(QP.get('play'), {
  THREE, scene, camera, controls, renderer, EX, isTouch, q: QP, fog, fogCtx, cloud: CLOUD.id, get near() { return CL && CL.one; }, city: playCity(), read: getBuf, heightAt: (x, z) => (terrainH ? terrainH.at(x, z) : 0), invalidate, setPlaying, setSpeed: (i) => { spdUser = true; setSpeedIdx(i); }, fly: (p, t, ms) => { if (CL && CL.holds) return; flyTo(new THREE.Vector3(...p), new THREE.Vector3(...t), ms); invalidate(4); },
  get playing() { return playing; }, get speed() { return speed; }, get hour() { return tNow; }, set hour(h) { tNow = h; applyTime(true); invalidate(4); }, get night() { return night; }, get ground() { return terrainH; }, get riding() { return !!CL && CL.holds; },
})).catch((e) => console.warn('playground unavailable', e)) : null;

/* the benchmark: takes over the clock and the camera */
if (BENCH) import(BETA && QP.get('bench') === 'ride' ? './play/bench_ride.js' : './play/bench.js').then((m) => (m.city || m.start)({ // ?bench=ride: down the runs with a skater
  scene, renderer, fog, EX, isTouch, q: QP, beta: BETA, clouds: CLOUD.id, city: BUILT.id, invalidate, setPlaying, heightAt: (x, z) => (terrainH ? terrainH.at(x, z) : 0), vec2: () => new THREE.Vector2(), view: () => cityView().then(() => CL),
  route: (id) => { const R = ROUTES.find((x) => x.def.id === id), c = new THREE.Vector3(); return { len: R.len, at: (m, o) => { R.curve.getPointAt(clamp(m / R.len, 0, 1), c); o.x = c.x; o.z = c.z; } }; },
  drive: (fn) => { drive = fn; }, set aim(v) { aim = v; }, set scale(v) { pixels = v; }, set edges(on) { PERF.aa = on; if (fog.setMsaa) fog.setMsaa(on ? -1 : 0); /* the clouds draw the scene into a target of their own */ }, get buildings() { return buildingsMesh; }, set hour(h) { tNow = h; applyTime(true); },
  settings: () => ({ farBuildingsSimplified: PERF.lod, lowerResolutionWhileMoving: PERF.dynres, smoothEdges: PERF.aa, clouds: fog.params ? { quality: fog.params.quality, resolution: fog.params.res, steps: fog.params.steps } : null, cut: Number.isFinite(LODS.cut) ? LODS.cut : null }),
})).catch((e) => { console.error(e); setStatus('The benchmark did not load: ' + e.message, true); });

/* ------------------------------------------------------------------ beta preview layers (?beta=1 only): stations, satellite, sunshine, water depth, see beta_ui.js */
function betaCtx() {
  return {
    THREE, scene, camera, controls, EX, canvas, $, isTouch, beta: BETA, CITY, rampColor, rgbCss, wall, ptFmt, compass, routeBins, liveRouteCols, flyTo, setSheet, hideTip,
    lights: { hemi, moon, amb },
    ROUTES: () => ROUTES, refresh: () => { ui2Refresh(true); if (hoverIdx >= 0) showTip(hoverIdx, hoverXY); }, trackNow: () => ui2Track(), getBuf, getJSON,
    get LV() { return LV; }, get idx() { return LV ? LV.idx : null; }, get status() { return LV ? LV.st : null; }, get night() { return night; }, get weather() { return weather; },
    get G() { return G; }, get wetNow() { return wetNow; }, get curF() { return curF; }, get meta() { return meta; }, get terrainH() { return terrainH; },
    streetWeatherOn: () => { wetPref(true); showStreetWeather(true); }, // somebody picked a street colour, so show it
    get rib() { return rib; }, get base() { return base; }, get selRoute() { return selRoute; },
  };
}
async function initBeta() {
  if (!UIX || BX || !UI2) return;
  try { const m = await import('./beta_ui.js'); await m.init(betaCtx()); BX = m; if (typeof BX.frame === 'function' && night) BX.frame(curF); }
  catch (e) { console.warn('beta layers unavailable', e); BX = null; const s = $('lvstack'); if (s && LV && LV.betaBanner) s.insertAdjacentHTML('afterbegin', LV.betaBanner); }
}

/* ------------------------------------------------------------------ boot */
(async function boot() {
  try { begin();
    setStatus('Loading city…'); if (PLAYP) await PLAYP; // it may swap how something is drawn, before the data comes in
    meta = await withTimeout(getJSON('data/meta.json'), 15000, 'meta');
    const standing = RISE ? loadMeshes() : null; // the big files first, not after the small ones
    if (RISE && LIVE) { LIVENOW = liveNow(FIRST || standing); LIVENOW.catch(() => {}); }
    const [pb, pj] = await Promise.all([withTimeout(getBuf('data/points.bin'), 30000, 'points'), getJSON('data/points.json')]);
    setStatus('Loading terrain and buildings…');
    if (RISE) { standing.then(drawnUp, drawnUp); await PARTLY; } else { await loadMeshes(); drawnUp(); }
    PB = pb; PJ = pj; parsePts(pb, pj); await initRoutes();
    run(); if (!covered) await UP.show(); if (RISE) ensureStreets().catch(() => {}); // whoever needs them next asks again and hears why
    if (LIVE) {
      initSheet();
      try { await bootLive(); if (RISE) await STANDS; openRoute(); lifeReady(); window.__ready = true; return; } catch (e) { // live files missing or unreadable: reload into the past-night replay
        if (BENCH) throw e;
        if (HOST && offered) { console.warn('no live weather', e); next(); UP.done(); overlay.classList.add('hide'); toast('Live weather is unavailable right now.'); await STANDS; lifeReady(); window.__ready = true; return; } // the Overworld is flying in or has arrived: never a reload under it
        console.warn('live failed, falling back to the replay', e); const q = new URLSearchParams(location.search); q.set('live', '0'); q.set('liveerr', '1'); location.replace('?' + q.toString()); return;
      }
    }
    setStatus('Loading replay…');
    let idx, dir;
    try { [idx, dir] = await loadIndex(); } catch (e) {
      console.warn(e); next(); UP.done(); overlay.classList.add('hide'); toast('No replay data yet');
      $('night').innerHTML = '<option>No replay data</option>'; $('night').disabled = $('play').disabled = $('slider').disabled = true;
      return;
    }
    index = idx; base = dir; $('badge').hidden = !idx.mock; if (idx.mock) $('badge').textContent = 'Mock data';
    $('night').innerHTML = (UI2 ? `<option value="live">${UIX ? 'Live' : 'Live (beta)'}</option>` : '') + idx.nights.map((n, i) => `<option value="${i}">${nightLabel(n)}${n.approx_direction ? ' *' : ''}</option>`).join('');
    const qn = new URLSearchParams(location.search).get('night');
    let firstFog = idx.nights.findIndex((n) => n.id === qn);
    if (firstFog < 0) { // default: strongest fog night
      firstFog = 0; let best = -1;
      idx.nights.forEach((n, i) => { const w = n.kind === 'fog' ? (n.w_dawn_mean ?? 1) : -1; if (w > best) { best = w; firstFog = i; } });
    } $('night').value = firstFog;
    tNow = Math.min(60, idx.nights[firstFog].n_frames - 1);
    initSheet();
    await selectNight(firstFog);
    await initBeta(); buildPerfUI(); await tidyMenus(); // past night with the beta channel flag: tag and regrouped settings only (no beta data for a replay)
    if (QP.get('liveerr')) toast('Live data is unavailable right now. Showing a past night.');
    if (RISE) { next(); await STANDS; } openRoute(); lifeReady();
    window.__ready = true;
  } catch (e) {
    console.error(e); setStatus('Could not load the 3-D data: ' + e.message, true);
  }
})();

window.__dbg = { scene, get fog() { return fog; }, draw: () => fog.renderFrame(renderer, scene, camera, PERF.aa ? aaRender : undefined), streetLife, cityView, get city() { return CL; }, renderer, PERF, LODS, get buses() { return BUSES; }, get simEpoch() { return night ? simEpoch() : null; }, stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }), get rib() { return rib; }, get mode() { return useRib ? 'ribbons' : 'quads'; }, camera, controls, flyTo, get tNow() { return tNow; }, set tNow(v) { tNow = v; applyTime(true); }, setPlaying, pick, selectRoute, startFly, stopFly, get fly() { return fly; }, get routes() { return ROUTES; } };
