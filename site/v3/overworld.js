/* Death Fog Overworld: one map for choosing worlds, flying down their roads, and dropping custom roads. Seen from afar it is flat; at a road it tips over into that level's own ground (overworld_flyover.js). What George manages a level with is overworld_level.js, on his own computer only.
   Self-contained Web Mercator canvas + OSRM road/name snapping + Open-Meteo elevation gravity check. */
import { padNav, whenPad } from './ui/padnav.js';
import { deskButtons } from './desk.js';
import { keepRows } from './game/ui/rows.js';
import { ICON_SKATER } from './icons.js';
import {
  SF_ENTRY,
  analyzeElevationProfile,
  areasOn, buildCommand, byArea, byRegion, regionOf,
  buildPlayUrl, buildViewUrl,
  mergeCatalogs,
  pointToPolylineDist,
  readOverworldConfig,
  smartRoadName,
  trackSpec,
} from './game/tracks/registry.js';
import { choices } from './game/world/runs.js';
import { outlookWords, weathersOf, TIMES, momentOf, readOutlook, keepOutlook } from './game/open/outlook.js';
import { flight, metresPerPixel } from './overworld_fly.js';
import { CREEP, createTrip } from './overworld_trip.js';
import { placeLabels, around } from './overworld_labels.js';
import { layout as standAt, grown, dot, dusk, callout, NAME_FONT, FIG_FONT } from './overworld_callout.js';
import { onNewer } from './fresh.js';
import { createAhead, spared } from './held.js';
import { unletter } from './overworld_water.js';
import { long, height, onUnits, placeName } from './game/core/units.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* Background maps: The National Map of the US Geological Survey, which may be used freely and needs no key. It covers the United States; elsewhere the grid shows. Dark is its relief in the night blue of the city map with its water on top. */
const USGS = (name) => (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/${name}/MapServer/tile/${z}/${y}/${x}`;
const LAYERS = { dark: [USGS('USGSShadedReliefOnly'), USGS('USGSHydroCached')], aerial: [USGS('USGSImageryOnly')], roads: [USGS('USGSTopo')], hills: [USGS('USGSShadedReliefOnly'), USGS('USGSHydroCached'), (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`] }, MAX_TILE_Z = 16; // hills: under the roads that overworld_roads.js draws; roads: shown in their place where those can't be reached
/* Building roads needs a build server: the one of tools/preview.py on this computer, or a deployed one. Without it "New road" is left out. "Manage" is on this computer only. */
const BETA = !['0', null].includes(new URLSearchParams(location.search).get('beta')), SIM2 = !(new URLSearchParams(location.search).get('feat') || '').split(',').includes('-sim2'), SF_PAGE = buildPlayUrl(null, { beta: BETA, sim2: SIM2 }); // the city this page came from
const OUTLOOK = !(new URLSearchParams(location.search).get('feat') || '').split(',').includes('-outlook'), store = (() => { try { return localStorage; } catch { return null; } })();
const phone = () => innerWidth <= 720; // as overworld.css has it
const HOME = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const ASK = BETA && (HOME || /^deathfog-beta\./.test(location.hostname)) && new URLSearchParams(location.search).has('ask'); // the map for marking roads one would like to have (request.html, overworld_ask.js): no levels to choose, no game. Not on the live page yet

// @sec: Web Mercator projection & slippy map canvas
const TILE = 256;
const mapPx = (z) => Math.pow(2, z) * TILE;
const lon2x = (lon, z) => ((lon + 180) / 360) * mapPx(z);
const lat2y = (lat, z) => {
  const r = clamp(lat, -85, 85) * Math.PI / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * mapPx(z);
};
const x2lon = (px, z) => (px / mapPx(z)) * 360 - 180;
const y2lat = (py, z) => {
  const n = Math.PI - (2 * Math.PI * py) / mapPx(z);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
};

/* The tabs whose pane draws on the map itself and is told of the pointer: state.level is that pane, whichever of them it is. */
const PANES = ['level', 'ask', 'inbox'], paned = (tab = state.tab) => PANES.includes(tab);
/* The map shows two areas in place of the levels, and the list folds under them (byRegion() in the registry). Off with ?feat=-areas. */
const AREAS = areasOn(location.search), grouped = () => AREAS && state.tab === 'tracks' && !ASK;
const PICK = AREAS ? 'Pick an area' : 'Pick a road';
if (AREAS && !ASK) $('ow-coords').textContent = PICK;
const state = {
  lat: 36.2,
  lon: -120.2,
  zoom: 6.2,
  layer: 'dark',
  tab: 'tracks',
  tracks: [SF_ENTRY],
  selectedId: AREAS ? '' : 'mt-hamilton', // grouped, nothing is chosen until somebody does
  area: null, // grouped: the area whose levels the list shows
  selectedRouteId: {},
  level: null, // the level that is being managed (overworld_level.js)
  userNamed: false,
  start: null,
  end: null,
  found: null, // { at, name }: what the search found, in the tools only
  routeCoords: null,
  profile: null,
  inUsgs: false,
  cfg: HOME ? readOverworldConfig(location.search, (() => { try { return localStorage; } catch { return null; } })()) : readOverworldConfig(), // on the site an address cannot bring its own server
  localApi: false,
};

const canvas = $('ow-map');
const ctx = canvas.getContext('2d');
const tileCache = new Map(), HILLS = matchMedia('(pointer: coarse)').matches ? 100 : 280; // HILLS: tiles kept of the map with contour lines
let stage = null, stageOnce = null, visit = 0; // the ground in 3D, once it is needed; visit: a newer place to go to ends the one before
let drawQueued = false;
let net = null; // the roads and their names (overworld_roads.js), for the two tools only
const baseOf = (layer) => (layer === 'roads' && !(net?.failed && !net.ready) ? 'hills' : layer); // the pictures under a layer
let drag = null;
let dragPin = null;

let relief = null, waits = ASK && !spared(); // the map over real hills, on the page for asking only (overworld_relief.js); waits: until it is known whether this device can show it
function queueDraw() {
  if (drawQueued || waits || LIFT?.waits) return; // unseen under San Francisco's map, nothing is drawn yet
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    drawMap();
  });
}

const loadTile = (src) => new Promise((done) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => done(img);
  img.onerror = () => done(null);
  img.src = src;
});

/** Relief in gray, then the water, in the shape of its own tile, in the night blue of the city map. */
function darkTile([relief, water]) {
  if (!relief && !water) return null;
  const sheet = (read = false) => { const c = document.createElement('canvas'); c.width = c.height = TILE; return [c, c.getContext('2d', { willReadFrequently: read })]; };
  const [out, g] = sheet(), [wet, w] = sheet(true);
  g.fillStyle = '#26365a'; g.fillRect(0, 0, TILE, TILE);
  if (relief) { g.globalCompositeOperation = 'multiply'; g.drawImage(relief, 0, 0, TILE, TILE); g.globalCompositeOperation = 'source-over'; }
  if (water) {
    w.drawImage(water, 0, 0, TILE, TILE); const px = w.getImageData(0, 0, TILE, TILE); if (unletter(px.data, TILE)) w.putImageData(px, 0, 0); w.globalCompositeOperation = 'source-atop'; w.fillStyle = '#0a1122'; w.fillRect(0, 0, TILE, TILE);
    g.drawImage(wet, 0, 0);
  }
  return out;
}

/** The dark map with contour lines out of the heights, every fifth a stronger one, closer together the nearer one is. */
const CONTOURS = [[11, 500], [12, 400], [13, 200], [14, 100], [15, 50], [16, 40]]; // from a zoom on, feet between them
function hillTile([relief, water, heights], z) {
  const out = darkTile([relief, water]), feet = CONTOURS.findLast(([from]) => z >= from)?.[1]; if (!out || !heights || !feet || !contoursOf) return out; const N = TILE * 2, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = N;
  g.drawImage(heights, 0, 0); const at = contoursOf(g.getImageData(0, 0, TILE, TILE).data, N, feet), px = g.createImageData(N, N); for (let i = 0; i < at.length; i++) { px.data[i * 4] = 150; px.data[i * 4 + 1] = 176; px.data[i * 4 + 2] = 226; px.data[i * 4 + 3] = at[i]; } g.putImageData(px, 0, 0);
  const o = document.createElement('canvas'), d = o.getContext('2d'); o.width = o.height = N; d.drawImage(out, 0, 0, N, N); d.drawImage(c, 0, 0); return o;
}

/** The topographic map with its roads and names, turned light on dark: white paper becomes the night blue. */
function roadTile([map]) {
  if (!map) return null; const out = document.createElement('canvas'), g = out.getContext('2d'); out.width = out.height = TILE; g.drawImage(map, 0, 0, TILE, TILE);
  g.globalCompositeOperation = 'difference'; g.fillStyle = '#fff'; g.fillRect(0, 0, TILE, TILE); g.globalCompositeOperation = 'color'; g.fillStyle = '#8b98b8'; g.fillRect(0, 0, TILE, TILE); /* the colours would be those of a negative */
  for (const how of ['multiply', 'lighter']) { g.globalCompositeOperation = how; g.drawImage(out, 0, 0); } /* the hills further back, so that the names stand out from them */
  g.globalCompositeOperation = 'screen'; g.fillStyle = '#0c1530'; g.fillRect(0, 0, TILE, TILE); return out;
}

/** What is already here of a tile that is still on its way: a piece of a coarser one, or the four finer ones. */
function standIn(layer, z, x, y, sx, sy, size) {
  const n = 1 << z, wx = ((x % n) + n) % n; let any = false;
  for (let up = 1; up <= 6 && z - up >= 2; up++) { const t = tileCache.get(`${layer}/${z - up}/${wx >> up}/${y >> up}`), part = TILE / (1 << up); if (t?.ok) { ctx.drawImage(t.img, (wx & ((1 << up) - 1)) * part, (y & ((1 << up) - 1)) * part, part, part, sx, sy, size + 0.6, size + 0.6); any = true; break; } }
  for (let k = 0; k < 4; k++) { const t = tileCache.get(`${layer}/${z + 1}/${wx * 2 + (k & 1)}/${y * 2 + (k >> 1)}`); if (t?.ok) { ctx.drawImage(t.img, sx + (k & 1) * size / 2, sy + (k >> 1) * size / 2, size / 2 + 0.6, size / 2 + 0.6); any = true; } }
  return any;
}

/** A tile, asked for if it isn't here yet; with ask false only what is here or on its way. */
function getTile(layer, z, x, y, ask = true) {
  const n = 1 << z;
  const wx = ((x % n) + n) % n;
  if (y < 0 || y >= n) return null;
  const key = `${layer}/${z}/${wx}/${y}`;
  const cached = tileCache.get(key);
  if (cached && layer === 'hills') { tileCache.delete(key); tileCache.set(key, cached); } // used last, so it goes last
  if (cached || !ask) return cached || { ok: false };
  const most = layer === 'hills' ? Math.max(HILLS, Math.ceil(canvas.clientWidth / 181 + 2) * Math.ceil(canvas.clientHeight / 181 + 2) * 1.3) : 640; // more than a large window shows, or those in the picture would push each other out without end; 181: the smallest a tile is drawn (px)
  for (const [k, old] of tileCache) { if (tileCache.size <= most) break; tileCache.delete(k); if (k.startsWith('hills/') && old.img) old.img.width = old.img.height = 0; } // the oldest first. One with contour lines takes 1 MB, and a phone gives a page only so much for such sheets
  const entry = { img: null, ok: false };
  entry.coming = Promise.all(LAYERS[layer].map((at) => loadTile(at(z, wx, y)))).then((all) => {
    if (layer === 'hills' && tileCache.get(key) !== entry) return null; // gone again meanwhile
    entry.img = layer === 'dark' ? darkTile(all) : layer === 'hills' ? hillTile(all, z) : layer === 'roads' ? roadTile(all) : all[0];
    entry.ok = !!entry.img;
    if (entry.ok) queueDraw(); else setTimeout(() => { if (tileCache.get(key) === entry) { tileCache.delete(key); queueDraw(); } }, 15000); // asked for again, for when the signal was gone
    return entry.img;
  });
  tileCache.set(key, entry);
  return entry;
}

/** The level of the tiles for a zoom. Those with names are never drawn smaller than they are, or nobody could read them. */
const tileZoom = (zoom) => (baseOf(state.layer) === 'roads' ? Math.floor(zoom) : Math.round(zoom + (net && state.layer === 'aerial' && devicePixelRatio > 1.5 ? 0.7 : 0))); // the photos finer on a fine screen
/** Ask for the tiles of a view before it shows, `coarser` levels below its own. -> them */
function askTiles(v, coarser = 0) { const all = []; if (waits || relief?.on) return all; // the hills ask for their own
  const z = clamp(tileZoom(v.zoom) - coarser, 2, MAX_TILE_Z), px = TILE * 2 ** (v.zoom - z), cx = lon2x(v.lon, v.zoom), cy = lat2y(v.lat, v.zoom), w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  for (let y = Math.floor((cy - h / 2) / px); y <= Math.floor((cy + h / 2) / px); y++) for (let x = Math.floor((cx - w / 2) / px); x <= Math.floor((cx + w / 2) / px); x++) all.push(getTile(baseOf(state.layer), z, x, y)); return all;
}
const tilesHere = (v, coarser) => Promise.all(askTiles(v, coarser).map((t) => t?.coming));

function worldToScreen(lat, lon, w, h) {
  if (stage?.on) return stage.project(lat, lon);
  if (relief?.on) return relief.project(lat, lon);
  const z = state.zoom;
  const cx = lon2x(state.lon, z), cy = lat2y(state.lat, z);
  return [w / 2 + (lon2x(lon, z) - cx), h / 2 + (lat2y(lat, z) - cy)];
}

function screenToLatLon(sx, sy, w, h) {
  if (relief?.on) return relief.at(sx, sy);
  const z = state.zoom;
  const cx = lon2x(state.lon, z), cy = lat2y(state.lat, z);
  return [y2lat(cy + (sy - h / 2), z), x2lon(cx + (sx - w / 2), z)];
}

/* A device that asks for no animations gets a map that jumps, and a button to have it glide all the same. George's own tool glides from the start */
const calm = matchMedia('(prefers-reduced-motion: reduce)'), GLIDE = 'overworld-glide';
let glide = null; try { glide = localStorage.getItem(GLIDE); } catch { /* not kept */ }
const glides = () => !calm.matches || (glide ? glide === 'on' : ONE || state.localApi); // the one trip is a flight: with animations off in Windows it was a row of cuts, so there it flies until the button switches it off
function showGlide() { const b = $('ow-glide'); b.hidden = !calm.matches; b.classList.toggle('on', glides()); b.setAttribute('aria-pressed', glides()); }
$('ow-glide').onclick = () => { glide = glides() ? 'off' : 'on'; try { localStorage.setItem(GLIDE, glide); } catch { /* not kept */ } showGlide(); };
calm.addEventListener('change', showGlide);
const NEAR = 3.2, MIDDLE = 0.3; // from when on in a flight a place may begin to build itself: zoom steps before the end, and how far from the middle of the picture it may still be, as a share of it. Halfway to three quarters of the way
const move = { id: 0, zoom: null, until: 0 }; // id: a new move ends the one before; zoom: where the wheel or a button is zooming to; until: when a flight is over (ms)
const halt = () => { move.id++; move.zoom = null; if (move.until) { move.until = 0; queueDraw(); } };
/** Go to a view: out, across and in, or at once for whoever wants no motion. A hand on the map ends it. */
function flyTo(to, wait = 0, then = null, near = null) { // near(): how far (m) the land goes around what comes after it, if that may begin before the map has arrived, else 0
  showMap(); if (stage?.on) { leave3d(() => flyTo(to, 0, then, near)); return; }
  halt(); const mine = move.id, f = flight({ lat: state.lat, lon: state.lon, zoom: state.zoom }, to, canvas.clientWidth || innerWidth);
  if (!glides() || !f.ms) { Object.assign(state, to); queueDraw(); then?.(); return; }
  for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) askTiles(f.at(t), 2); askTiles(to, 2); askTiles(to);
  let t0 = performance.now() + wait, was = 0; move.until = t0 + f.ms; move.at = (t) => f.at((t - t0) / f.ms);
  const goal = viewSeen(to), close = (land) => { // the place is in the free part of the picture, the map nearly over it, and the land around it fills the picture
    const z = state.zoom; if (!land || z <= to.zoom - NEAR) return false; const w = canvas.clientWidth, h = canvas.clientHeight, f = free(), x = w / 2 + lon2x(goal.lon, z) - lon2x(state.lon, z), y = h / 2 + lat2y(goal.lat, z) - lat2y(state.lat, z), low = phone() ? f.y1 + 36 : h;
    return x > f.x0 + (phone() ? 0 : 60) && x < f.x1 && y > f.y0 && y < low + (phone() ? 60 : -20) /* there it comes up from behind the list at once */ && Math.hypot(lon2x(to.lon, z) - lon2x(state.lon, z), lat2y(to.lat, z) - lat2y(state.lat, z)) < MIDDLE * Math.min(w, h) && Math.max(x, w - x, y, low - y) * 156543 * Math.cos(goal.lat * Math.PI / 180) / 2 ** z < land * 0.95;
  };
  const step = (t) => {
    if (mine !== move.id) return; if (was && t - was > 100 && t > t0) { t0 += t - was - 100; move.until = t0 + f.ms; } was = t; // after a hitch, such as a place being put together, it goes on from where it was
    const over = t >= t0 + f.ms; if (over) move.until = 0; Object.assign(state, f.at((t - t0) / f.ms)); drawMap(); if (!over && near && t - t0 > f.ms / 2 && close(near())) { near = null; then?.(); then = null; } if (!over) requestAnimationFrame(step); else then?.();
  }; requestAnimationFrame(step);
}
/** Zoom by some steps with the place under (px, py) staying there; more steps on the way are added to it. then() at the end. */
function zoomBy(d, px, py, then) {
  const to = clamp((move.zoom ?? state.zoom) + d, 2, 17); halt(); const mine = move.id; if (!glides()) { zoomAt(to, px, py); then?.(); return; }
  move.zoom = to; let last = performance.now(); const step = (t) => {
    if (mine !== move.id) return; const left = to - state.zoom, done = Math.abs(left) < 0.004; zoomAt(done ? to : state.zoom + left * (1 - Math.exp(-Math.max(0, t - last) / 70)), px, py); last = t; if (d > 0 && inward(px, py)) return;
    if (done) { move.zoom = null; then?.(); } else requestAnimationFrame(step);
  }; requestAnimationFrame(step);
}

/** Go to where all the points show. */
const fitPoints = (points, then = null, near = null) => { showMap(); const v = viewOf(points); if (v) flyTo(v, 0, then, near); };
/** What one sees of the map between the head of the page and the list: { x0, y0, x1, y1 }. */
function free() {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, p = $('ow-panel').getBoundingClientRect(), top = Math.min(h / 3, $('ow-top').getBoundingClientRect().bottom);
  return phone() ? { x0: 0, x1: w - 30, y0: top + 34, y1: Math.max(top + 94, p.top - 36) } : { x0: Math.min(w - 120, p.right), x1: w - 30, y0: 100, y1: h - 20 };
}
/** The view that shows all the points, clear of the desktop left panel or mobile bottom sheet. */
function viewOf(points, near = 12.5) { // near: the zoom for a single point
  if (!points || !points.length) return null;
  const lats = points.map((p) => p[0]), lons = points.map((p) => p[1]);
  const la0 = Math.min(...lats), la1 = Math.max(...lats), lo0 = Math.min(...lons), lo1 = Math.max(...lons);
  const f = free(), w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, m = phone() ? 20 : 44;
  const availW = Math.max(120, f.x1 - f.x0 - 2 * m), availH = Math.max(100, f.y1 - f.y0 - 2 * m);

  let bestZ = near;
  if (la1 - la0 > 1e-4 || lo1 - lo0 > 1e-4) {
    for (let z = 15; z >= 4; z -= 0.25) {
      const dx = Math.abs(lon2x(lo1, z) - lon2x(lo0, z));
      const dy = Math.abs(lat2y(la0, z) - lat2y(la1, z));
      if (dx <= availW * 0.86 && dy <= availH * 0.86) { bestZ = z; break; }
    }
  }
  const zoom = clamp(bestZ, 4, 15);
  const midLat = (la0 + la1) / 2, midLon = (lo0 + lo1) / 2;
  const shiftX = (f.x0 + f.x1 - w) / 2, shiftY = (f.y0 + f.y1 - h) / 2;
  return { zoom, lon: clamp(x2lon(lon2x(midLon, zoom) - shiftX, zoom), -179.9, 179.9), lat: clamp(y2lat(lat2y(midLat, zoom) - shiftY, zoom), -84, 84) };
}

const LABEL_FONT = '600 15px "Barlow Semi Condensed", "Arial Narrow", system-ui, sans-serif';
let pins = []; // the places of this frame; drawLabels() names them once all stand
let areaTaps = []; // of the circles in the picture, grouped
let taps = []; // what a tap can take in the picture as it was last drawn: { box: of a name or a square, line: from a name to its square, square: [x, y], act }

/** A place on the map: a round point in its own colour; its name follows in drawLabels(). dim: it stands back behind the chosen road. */
function drawPin(x, y, color, label, r = 5, showLabel = true, gap = r + 8, { act = null, dim = false } = {}) {
  const p = { x, y, r, gap, color, act, dim, label: showLabel ? label : '' }; drawPoint(p); pins.push(p);
}
function drawPoint({ x, y, r, color, dim }) { ctx.save(); if (dim) ctx.globalAlpha *= 0.6; dot(ctx, x, y, color, r); ctx.restore(); }

// @sec: the chosen road, in the lettering of overworld_callout.js
let come = { id: null, at: 0, side: null, shift: 0 }, title = null; // come: since when the chosen road has been coming up; title: what drawLabels() has to draw for it in this picture
const RISE = 650, TITLE = 550; // ms: until it has come up, and at least from its place to the head of the map
/** The chosen road in this picture: where its lettering stands and how far it has become the road on the map. */
function chosenNow(w, h) {
  const t = state.tab === 'tracks' && state.tracks.find((q) => q.id === state.selectedId); if (!t) return null;
  if (grouped() && !stage?.on) return null; // its lettering would say where it is
  if (stage?.on && stage.id !== t.id) return null; // still over another road: it comes up once the map is back
  const g = trackScreenGeometry(t, w, h), away = !(g.cx >= 0 && g.cx <= w && g.cy >= 0 && g.cy <= h); if (away && move.until && !stage?.on) return null; // on the way there, over somewhere else
  if (come.id !== t.id) come = { id: t.id, at: performance.now(), side: null, shift: 0 };
  const k = glides() ? Math.min(1, (performance.now() - come.at) / RISE) : 1; if (k < 1) queueDraw();
  const to = stage?.on && !stage.sheet ? 1 : grown(g.isArea || g.pts.length < 2 ? g.rad * 2 : g.spanPx), now = performance.now(), step = (now - (come.seen || 0)) / TITLE; come.seen = now;
  const m = come.m = come.m === undefined || !glides() || (stage?.on && away) ? to : clamp(to, come.m - step, come.m + step); if (m !== to) queueDraw(); // where the ground takes over early, the name still glides up
  const r = t.id === 'sf' ? null : primaryRoute(t), figs = r ? [`${height(r.drop || 0)} down`, long(r.length).replace(/ mi$/, ' miles')] : ['The whole city, live'];
  const name = t.id === 'sf' ? 'San Francisco' : t.name.replace(/\s*\(.*?\)\s*$/, '');
  ctx.font = NAME_FONT; let wide = ctx.measureText(name).width; ctx.font = FIG_FONT; wide = Math.max(wide, ...figs.map((s) => (ctx.measureText(s).width + 9) * figs.length));
  /* the head of the map, where the title ends up */
  const f = free(), under = (id) => $(id).getBoundingClientRect().bottom, top = under('ow-search-form') + 4, head = top + 72, // under the row that 3D adds (All roads, Fly over again)
      mid = (f.x0 + f.x1) / 2;
  const left = phone() ? 0 : f.x0, floor = phone() ? Math.min(h, $('ow-panel').getBoundingClientRect().top) : h; // the list lies over the rest
  const half = Math.max(96, wide / 2 + 4), there = { cx: mid, half, rule: head, side: 'up', text: { x0: mid - half, x1: mid + half, y0: head - 32, y1: head + 28 } };
  if (m >= 1 && head + 28 > floor) return null; // a map too short for a title
  let at = there, pin = null;
  if (m < 1) {
    pin = { x: g.cx, y: g.cy, color: t.id === 'sf' ? '#f2c230' : '#5ef2ff' }; if (pin.x < left || pin.x > w || pin.y < top || pin.y > h) return null;
    const credit = $('ow-credit').getBoundingClientRect(), bottom = phone() && credit.height ? credit.top - 2 : h - 20;
    const own = standAt({ pin, w, left, top, bottom, wide, side: come.side, shift: come.shift, others: state.tracks.filter((q) => q !== t).map((q) => { const o = trackScreenGeometry(q, w, h); return { x: o.cx, y: o.cy }; }) }); if (!own) return null; come.side = own.side; come.shift = own.shift;
    const lerp = (a, b) => a + (b - a) * m; if (there.rule + 28 > floor) there.rule = own.rule; at = { ...own, cx: lerp(own.cx, there.cx), rule: lerp(own.rule, there.rule), half: lerp(own.half, there.half) };
    at.text = { x0: at.cx - at.half, x1: at.cx + at.half, y0: lerp(own.text.y0, there.text.y0), y1: lerp(own.text.y1, there.text.y1) };
  }
  return { t, at, pin, name, figs, k, m };
}

const slots = new Map(), textWide = new Map(), KEEP_OFF = '.ow-title, #ow-back, #ow-search-form, .ow-layers, #ow-glide, #ow-in3d, #ow-panel, #ow-zoom, #ow-credit';
/** What lies on the map and must stay readable, as boxes. */
const covers = () => [...document.querySelectorAll(KEEP_OFF)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => ({ x0: r.left, x1: r.right, y0: r.top, y1: r.bottom }));
/** The names in white with a thin line under them that runs on to their place, and the chosen road's own lettering over them. Where places crowd together a name moves aside (overworld_labels.js). */
function drawLabels(road = []) {
  const W = canvas.clientWidth, H = canvas.clientHeight, seen = new Map(), own = title; title = null;
  ctx.save(); ctx.font = LABEL_FONT; ctx.textBaseline = 'middle'; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const wide = (t) => { if (!textWide.has(t)) textWide.set(t, ctx.measureText(t).width); return textWide.get(t); };
  for (const p of pins) { p.wide = p.label ? wide(p.label) : 0; const n = seen.get(p.label) || 0; seen.set(p.label, n + 1); p.key = `${p.label}/${n}`; }
  const names = placeLabels([...pins].reverse(), { w: W, h: H, blocks: covers(), avoid: own ? [own.at.text] : [], road, last: slots });
  if (own) { dusk(ctx, own.at, Math.min(1, own.k * 2) * (1 - 0.4 * own.m)); for (const p of pins) if (!p.ghost) drawPoint(p); }
  ctx.shadowColor = 'rgba(9, 15, 30, .95)'; ctx.shadowBlur = 6; ctx.fillStyle = ctx.strokeStyle = '#fff';
  for (const { pin, x0, x1, y0, line: [ax, ay, bx, by] } of names) {
    ctx.globalAlpha = pin.dim ? 0.6 : 1;
    ctx.beginPath(); ctx.moveTo(x0, ay); ctx.lineTo(x1, ay); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.stroke();
    ctx.fillText(pin.label, x0, y0 + 9); ctx.fillText(pin.label, x0, y0 + 9);
  }
  ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  if (own) callout(ctx, own);
  const again = own && !stage?.on ? () => goInto(own.t.id) : null;
  taps = [...areaTaps, ...names.filter((o) => o.pin.act).map((o) => ({ box: o, line: o.line, act: o.pin.act })),
    ...pins.filter((p) => p.act).map((p) => ({ box: around(p, { x0: p.x, x1: p.x, y0: p.y, y1: p.y }), square: [p.x, p.y], act: p.act }))];
  /* the chosen road's place and lettering; last, so that a name or a point over it comes first */
  if (again) { taps.push({ box: own.at.text, act: again }); if (own.pin) taps.push({ box: { x0: own.pin.x - 14, x1: own.pin.x + 14, y0: own.pin.y - 14, y1: own.pin.y + 14 }, square: [own.pin.x, own.pin.y], act: again }); }
  if (net) busyBoxes = [...names.map(({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 })), ...pins.map((p) => ({ x0: p.x - 6, x1: p.x + 6, y0: p.y - 6, y1: p.y + 6 }))];
  ctx.restore(); pins = [];
}
/** What a tap at (x, y) takes: the square it hits, else the nearest name, line or square within a thumb's reach. */
function tapped(x, y, near = 10) {
  let best = null;
  const off = (b) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));
  for (const t of taps) if (t.square && !off(t.box)) { const d = Math.hypot(t.square[0] - x, t.square[1] - y); if (d < near) { near = d; best = t; } }
  if (best) return best;
  for (const t of taps) { const d = Math.min(off(t.box), t.line ? pointToPolylineDist(x, y, [t.line.slice(0, 2), t.line.slice(2)]) : Infinity); if (d < near) { near = d; best = t; } }
  return best;
}
document.fonts?.ready.then(() => { textWide.clear(); queueDraw(); });

/** A road seen from too far to draw: one point and its name. The chosen one has its own lettering instead. */
function drawArea(cx, cy, { id, sel, own, label, dotColor, dim }) {
  if (sel && own) // its own lettering draws it; where there is no room for that it is named like the others
    pins.push({ x: cx, y: cy, r: 12, gap: 20, color: dotColor, label: '', ghost: true }); // names keep off it
  else drawPin(cx, cy, dotColor, label, 5, true, 13, { dim, act: state.tab === 'tracks' ? () => goInto(id) : null });
}

function trackScreenGeometry(t, w, h) {
  if (t.id === 'sf' && Array.isArray(t.areaBounds)) {
    const [[sLat, wLon], [nLat, eLon]] = t.areaBounds;
    const [x0, y0] = worldToScreen(nLat, wLon, w, h);
    const [x1, y1] = worldToScreen(sLat, eLon, w, h);
    return {
      isArea: true,
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      rad: Math.max(14, Math.hypot(x1 - x0, y1 - y0) * 0.42),
      pts: [],
    };
  }
  const raw = t.path_ll && t.path_ll.length > 1 ? t.path_ll : (t.start_ll && t.end_ll ? [t.start_ll, t.end_ll] : null);
  const pts = raw ? raw.map(([la, lo]) => worldToScreen(la, lo, w, h)) : [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  const sPt = t.start_ll || (Number.isFinite(t.lat) ? [t.lat, t.lon] : null);
  const sScreen = sPt ? worldToScreen(sPt[0], sPt[1], w, h) : null;
  const eScreen = t.end_ll ? worldToScreen(t.end_ll[0], t.end_ll[1], w, h) : null;
  const spanPx = pts.length > 1 ? Math.hypot(maxX - minX, maxY - minY) : (sScreen && eScreen ? Math.hypot(eScreen[0] - sScreen[0], eScreen[1] - sScreen[1]) : 0);
  const cx = pts.length ? (minX + maxX) / 2 : (sScreen ? sScreen[0] : 0);
  const cy = pts.length ? (minY + maxY) / 2 : (sScreen ? sScreen[1] : 0);
  return { isArea: false, spanPx, cx, cy, rad: Math.max(13, spanPx * 0.55), pts, sScreen, eScreen };
}

function drawMap() {
  const dpr = Math.min(net ? 3 : 2, devicePixelRatio || 1); // names on the map are small letters
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if ($('ow-in3d').hidden === ((!!stage?.on && !stage.sheet) || adrift())) show3d(); // also when the graphics gave up
  $('ow-wrap').classList.toggle('sheet', !!sheet || !!stage?.sheet); if (sheet && !sheet.rim && !sheet.middle) { ctx.clearRect(0, 0, w, h); return; }
  if (stage?.on) { stage.aim(); if (!stage.flat) { ctx.clearRect(0, 0, w, h); if (!stage.sheet) drawPlaces(w, h); stage.draw(); return; } }
  if (relief?.on) { drawRelief(w, h); return; }
  ctx.fillStyle = '#090f1e';
  ctx.fillRect(0, 0, w, h);

  const tz = clamp(tileZoom(state.zoom), 2, MAX_TILE_Z);
  const scale = Math.pow(2, state.zoom - tz);
  const tilePx = TILE * scale;
  const cx = lon2x(state.lon, state.zoom), cy = lat2y(state.lat, state.zoom);
  const xStart = Math.floor((cx - w / 2) / tilePx), xEnd = Math.floor((cx + w / 2) / tilePx);
  const yStart = Math.floor((cy - h / 2) / tilePx), yEnd = Math.floor((cy + h / 2) / tilePx);
  const flying = performance.now() < move.until; // what only passes by is not asked for: flyTo has asked for what the way needs
  let anyTile = false;
  for (let ty = yStart; ty <= yEnd; ty++) {
    for (let tx = xStart; tx <= xEnd; tx++) {
      const t = getTile(baseOf(state.layer), tz, tx, ty, !flying);
      const sx = w / 2 + tx * tilePx - cx;
      const sy = h / 2 + ty * tilePx - cy;
      if (t && t.ok) {
        ctx.drawImage(t.img, sx, sy, tilePx + 0.6, tilePx + 0.6);
        anyTile = true;
      } else if (t && standIn(baseOf(state.layer), tz, tx, ty, sx, sy, tilePx)) anyTile = true;
    }
  }
  const named = net && state.layer === 'roads' && net.ready; if (named) { const all = net.drawFlat(ctx, { lat: state.lat, lon: state.lon, zoom: state.zoom, w, h }, !flying), world = mapPx(state.zoom); names(all, w, h, `${state.lat}/${state.lon}/${state.zoom}/${w}/${h}`, { where: (x, y) => [x * world - cx + w / 2, y * world - cy + h / 2] }); }
  if (!anyTile && !named) {
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    const step = state.zoom > 8 ? 0.25 : state.zoom > 5 ? 2 : 10;
    for (let lon = -180; lon <= 180; lon += step) {
      const [sx] = worldToScreen(0, lon, w, h);
      if (sx >= 0 && sx <= w) { ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke(); }
    }
    for (let lat = -80; lat <= 80; lat += step) {
      const [, sy] = worldToScreen(lat, 0, w, h);
      if (sy >= 0 && sy <= h) { ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke(); }
    }
  }

  // Draw tracks: merge start/finish into a clean area circle when close on screen; reveal road + TOP/END pins when zoomed in
  const MERGE_PX = 48, chosen = chosenNow(w, h), small = !!chosen && chosen.m < 1, dim = !!chosen?.pin;
  const ordered = [...state.tracks].sort((a, b) => (a.id === state.selectedId) - (b.id === state.selectedId));
  areaTaps = []; if (grouped()) drawRegions(w, h);
  for (const t of ASK || grouped() ? [] : ordered) { // the map for asking has the roads' real names, so no level is marked on it
    if (stage?.on && !stage.flat && t.id === state.selectedId) continue; // the ground has it
    if (state.tab === 'level' && t.id === state.level?.id) continue;
    const sel = t.id === state.selectedId && state.tab === 'tracks';
    const g = trackScreenGeometry(t, w, h);
    const shortTitle = t.name.replace(/\s*\(.*?\)\s*$/, '');
    if (sel && small) { if (chosen.pin) pins.push({ x: chosen.pin.x, y: chosen.pin.y, r: 12, gap: 20, label: '', ghost: true }); if (!chosen.m || g.isArea) continue; } // its lettering draws it, until the road itself comes up

    if (g.isArea) {
      drawArea(g.cx, g.cy, {
        id: t.id,
        sel,
        own: chosen,
        dim,
        label: 'San Francisco',
        dotColor: '#f2c230',
      });
      continue;
    }

    if (g.spanPx < MERGE_PX && !(sel && chosen)) {
      drawArea(g.cx, g.cy, {
        id: t.id,
        sel,
        own: chosen,
        dim,
        label: shortTitle,
        dotColor: '#5ef2ff',
      });
      continue;
    }

    if (g.pts.length > 1) {
      ctx.save();
      ctx.strokeStyle = sel ? '#5ef2ff' : 'rgba(94, 242, 255, 0.55)';
      ctx.lineWidth = sel ? 4.5 : 2.5;
      if (sel && small) ctx.globalAlpha = chosen.m;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      g.pts.forEach(([sx, sy], i) => {
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      ctx.restore();
    }
    if (sel && small) continue;
    const stops = sel && stopsOf(t); if (stops) for (const q of [...stops].sort((a, b) => !!a.on - !!b.on)) { const [x, y] = worldToScreen(...q.at, w, h); drawPin(x, y, q.on === 'from' ? '#5ef2ff' : q.on === 'to' ? '#f2c230' : '#ffffff', q.name, q.on ? 7 : 5.5, true, undefined, { act: () => takeStop(q) }); }
    const pick = state.tab === 'tracks' && !sel ? { dim, act: () => goInto(t.id) } : {};
    if (!stops && g.sScreen) {
      drawPin(g.sScreen[0], g.sScreen[1], '#5ef2ff', sel ? 'Start' : shortTitle, sel ? 7 : 5.5, true, undefined, pick);
    }
    if (!stops && g.eScreen && (!g.sScreen || Math.hypot(g.eScreen[0] - g.sScreen[0], g.eScreen[1] - g.sScreen[1]) >= 20)) {
      drawPin(g.eScreen[0], g.eScreen[1], '#f2c230', sel ? 'Finish' : '', sel ? 6.5 : 4.5, sel, undefined, pick);
    }
  }
  if (stage?.on) { // the flat map as a clear sheet on the ground
    if (stage.sheet) { title = chosen; drawLabels([]); } // its names come and go with it
    ctx.save(); ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = `rgba(0, 0, 0, ${stage.flat})`; ctx.fillRect(0, 0, w, h); ctx.restore(); pins = []; if (!stage.sheet) drawPlaces(w, h); stage.draw(); return;
  }

  if (state.found) drawPin(...worldToScreen(...state.found.at, w, h), '#ffffff', state.found.name, 6);
  if (paned()) state.level?.draw(ctx, w, h, drawPin);
  title = chosen;
  // Draw active Drop road and draggable Start/End pins
  if (state.tab === 'drop') {
    if (state.routeCoords && state.routeCoords.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#5ef2ff';
      ctx.lineWidth = 4.5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      state.routeCoords.forEach(([la, lo], i) => {
        const [sx, sy] = worldToScreen(la, lo, w, h);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      ctx.restore();
    }
    for (const [key, pt, col, lbl] of [['start', state.start, '#5ef2ff', 'Start'], ['end', state.end, '#f2c230', 'Finish']]) {
      if (!pt) continue;
      const [px, py] = worldToScreen(pt[0], pt[1], w, h);
      ctx.beginPath();
      ctx.arc(px, py, dragPin === key ? 15 : 12, 0, Math.PI * 2);
      ctx.strokeStyle = col;
      ctx.lineWidth = dragPin === key ? 2.5 : 1.5;
      ctx.stroke();
      drawPin(px, py, col, lbl, 7.5, true);
    }
  }
  $('ow-wrap').classList.toggle('titled', !!chosen && chosen.m > 0.5);
  const own = state.tab === 'tracks' && state.tracks.find((t) => t.id === state.selectedId); drawLabels(own && !small ? roadPx(own, w, h) : []); shown = { lat: state.lat, lon: state.lon, zoom: state.zoom, w, h, f: free() }; if (sheet) thin(w, h);
}
/** The flat map over the picture of a place, on the way between them (overworld_trip.js): { rim, middle: how solid it is around the place and over it, at: [lat, lon] and wide: its middle and half its size (m) }, or null. */
let sheet = null;
function thin(w, h) {
  const [x, y] = worldToScreen(...sheet.at, w, h), r = sheet.wide / metresPerPixel(sheet.at[0], state.zoom), g = ctx.createRadialGradient(x, y, r * 0.75, x, y, r * 1.15); g.addColorStop(0, `rgba(0, 0, 0, ${sheet.middle})`); g.addColorStop(1, `rgba(0, 0, 0, ${Math.max(sheet.rim, sheet.middle)})`);
  ctx.save(); ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.restore();
}
/** The flight between this map and a place whose page shows below it. One at a time. */
let trip = null;
const tripTo = (t, meta) => { const [[s, w], [n, e]] = t.areaBounds || [[t.lat - 0.02, t.lon - 0.02], [t.lat + 0.02, t.lon + 0.02]], at = [(s + n) / 2, (w + e) / 2], wide = (n - s) * 55500; trip?.stop(); return trip = createTrip({ meta: { lat: t.lat, lon: t.lon, ...meta }, view: groundView, sheet: ({ rim, middle, view }) => { sheet = { rim, middle, at, wide }; Object.assign(state, viewUnder(view)); drawMap(); } }); };
const see = (on) => { document.documentElement.classList.toggle('see', on); if (!on) { sheet = null; queueDraw(); } }; // whether the page below may show through this one
/** The chosen road in the picture, a point every few pixels: names keep off it. */
function roadPx(t, w, h) {
  if (!(t.path_ll?.length > 1)) return []; const p = t.path_ll.map(([la, lo]) => worldToScreen(la, lo, w, h)), out = [];
  for (let i = 1; i < p.length; i++) { const n = Math.min(12, Math.ceil(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) / 8)); for (let k = 0; k < n; k++) out.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k / n, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k / n]); }
  return out;
}
/** Pins and names on the ground in 3D: the checkpoints of the road. The city has only its own name. */
function drawPlaces(w, h) {
  const t = state.tracks.find((q) => q.id === state.selectedId); if (!t) return;
  if (t.id !== 'sf') {
    const stops = stopsOf(t) || [t.end_ll && { at: t.end_ll, on: 'to', name: 'Finish' }, { at: t.start_ll, on: 'from', name: 'Start' }].filter(Boolean);
    for (const q of [...stops].sort((a, b) => !!a.on - !!b.on)) drawPin(...worldToScreen(...q.at, w, h), q.on === 'from' ? '#5ef2ff' : q.on === 'to' ? '#f2c230' : '#ffffff', q.name, q.on ? 7 : 5.5, true, undefined, { act: q.run ? () => takeStop(q) : null });
  }
  title = chosenNow(w, h); $('ow-wrap').classList.toggle('titled', !!title); drawLabels(roadPx(t, w, h));
}

// @sec: grouped: the areas on the flat map
let circles = 0; // how many are in the picture
const adrift = () => grouped() && !stage?.on && !circles && !move.until && !leaving && state.tracks.length > 1; // none: All roads leads back
const regions = () => byRegion(state.tracks).filter((g) => g.km);
const runs = (n) => `${n} ${n === 1 ? 'run' : 'runs'}`;
/** A circle with its name and count for each area. Both take a tap. One that has grown far past the window is left out. */
function drawRegions(w, h) {
  circles = 0;
  for (const g of regions()) {
    const [x, y] = worldToScreen(g.lat, g.lon, w, h), r = g.km * 1000 / metresPerPixel(g.lat, state.zoom); if (r > Math.max(w, h)) continue;
    if (x > 0 && x < w && y > 0 && y < h) circles++;
    const on = state.area === g.id, act = () => pickArea(g.id), count = runs(g.tracks.length);
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, Math.max(22, r), 0, Math.PI * 2); ctx.fillStyle = `rgba(255, 255, 255, ${on ? 0.16 : 0.06})`; ctx.fill(); ctx.lineWidth = on ? 2.5 : 1.5; ctx.strokeStyle = `rgba(255, 255, 255, ${on ? 1 : 0.7})`; ctx.stroke();
    ctx.font = NAME_FONT; const wide = ctx.measureText(g.area).width, R = Math.max(22, r), beside = g.label === 'right' && x + R + 10 + wide < w - 8;
    let lines = [g.area], lw = wide, side = beside, lx = beside ? x + R + 10 : clamp(x, wide / 2 + 8, w - wide / 2 - 8), ly = beside ? y - 4 : y + R + 22;
    const c = canvas.getBoundingClientRect(), tall = ctx.measureText(count).width, over = (m, half, top, bottom) => m.height && lx - half < m.right - c.left && lx + half > m.left - c.left && bottom > m.top - c.top && top < m.bottom - c.top;
    if (!side && [...$('ow-credit').children].some((a) => { const t = document.createRange(); t.selectNodeContents(a); const m = t.getBoundingClientRect(); /* the words: the link itself is as wide as the page */ return over(m, lw / 2, ly - 16, ly + 4) || over(m, tall / 2, ly + 6, ly + 23); })) { // on a small phone: beside the circle, a word a line, clear of the map credits
      side = true; lines = g.area.split(' '); lw = Math.max(...lines.map((l) => ctx.measureText(l).width)); lx = x + R + 10; ly = y + 6 - lines.length * 9.5;
    }
    ctx.textAlign = side ? 'left' : 'center'; ctx.fillStyle = '#fff'; ctx.shadowColor = '#090f1e'; ctx.shadowBlur = 6; lines.forEach((l, i) => ctx.fillText(l, lx, ly + i * 19));
    const last = ly + (lines.length - 1) * 19; ctx.font = LABEL_FONT; ctx.fillStyle = 'rgba(255, 255, 255, 0.84)'; ctx.fillText(count, lx, last + 19); ctx.restore();
    const text = { x0: side ? lx : lx - lw / 2, x1: side ? lx + lw : lx + lw / 2, y0: ly - 20, y1: last + 24 };
    areaTaps.push({ box: text, act }, { box: { x0: x - R, x1: x + R, y0: y - R, y1: y + R }, act });
  }
}
/** The view with all the circles. */
const regionView = () => viewOf(regions().flatMap((g) => { const dy = g.km / 111.2, dx = dy / Math.cos(g.lat * Math.PI / 180); return [[g.lat + dy, g.lon - dx], [g.lat - dy, g.lon + dx]]; }));
/** Open an area's list, or with null fold it away. */
function pickArea(id) {
  state.area = id; renderTrackList(); queueDraw(); if (id && $('ow-wrap').classList.contains('peek')) setTimeout(() => setSplit(null), 80); // with the map alone the levels would be out of reach. A moment later: the tap's click would land on the line that comes up under it
  const head = id && $('ow-list').querySelector(`[data-area="${id}"]`); if (head) requestAnimationFrame(() => { const pane = $('pane-tracks'); pane.scrollTop = Math.max(0, head.offsetTop - pane.offsetTop - 4); });
}

// @sec: Track catalog loading & focused card rendering
function primaryRoute(t) {
  const routes = t.routes || [];
  if (!routes.length) return null;
  const chosenId = state.selectedRouteId[t.id];
  return (chosenId && routes.find((r) => r.id === chosenId))
    || routes.find((r) => r.first) // what the level says is its run (ends_at in level.toml)
    || routes.reduce((a, b) => ((b.drop || 0) > (a.drop || 0) ? b : a), routes[0]);
}

function previewUrl(t) {
  if (!t.preview) return '';
  if (t.id === 'sf') return `game/tracks/${t.preview}`;
  return `${t.baseUrl || `game/tracks/${t.id}/`}${t.preview}`;
}

const canBuild = () => state.localApi || !!state.cfg.builderUrl;

/** The map with the roads' names, for the two tools with which roads are looked for: the editor on this computer and the page for asking. Players are never told them, so its button is hidden until this is called. */
function nameRoads() {
  const b = document.querySelector('[data-layer="roads"]'); if (!b.hidden) return; // the list is read again now and then: the map somebody chose meanwhile stays
  bringNet(); b.hidden = false; b.click();
}

async function loadCatalog() {
  let localCat = null, remoteCat = null, apiCat = null;
  try {
    const r = await fetch('game/tracks/catalog.json', { cache: 'no-store' });
    if (r.ok) localCat = await r.json();
  } catch { /* ignore */ }
  if (HOME) try {
    const r = await fetch('/api/catalog', { cache: 'no-store' });
    if (r.ok) { apiCat = await r.json(); state.localApi = true; }
  } catch { /* ignore */ }
  $('tab-asked').hidden = !state.localApi; $('tab-drop').hidden = !canBuild(); $('ow-tabs').hidden = !canBuild() || ASK; // one list alone needs no tabs
  showGlide(); if (state.localApi && !ASK) nameRoads(); if (state.localApi) askBatch();
  if (state.cfg.r2CatalogUrl) {
    try {
      const r = await fetch(state.cfg.r2CatalogUrl, { cache: 'no-store' });
      if (r.ok) remoteCat = await r.json();
    } catch { /* ignore */ }
  }
  const merged = mergeCatalogs(localCat, apiCat, remoteCat);
  state.tracks = [SF_ENTRY, ...merged.filter((t) => t.id !== 'sf')];
  if (!(AREAS && !state.selectedId) && !state.tracks.some((t) => t.id === state.selectedId)) state.selectedId = state.tracks[0]?.id || 'sf';
  renderTrackList();
  queueDraw();
}

/** The whole region of the roads, coarse: a few tiles, so that no flight passes over an empty map. */
function askRegion() { const v = viewOf(state.tracks.flatMap((t) => pointsOf(t).slice(0, 1))); if (v) { askTiles(v); askTiles(v, 2); } }
const pointsOf = (t) => (t.id === 'sf' && Array.isArray(t.areaBounds)
  ? t.areaBounds
  : (t.path_ll && t.path_ll.length ? t.path_ll : (t.start_ll ? [t.start_ll, ...(t.end_ll ? [t.end_ll] : [])] : [[t.lat, t.lon]]))).filter((p) => p && Number.isFinite(p[0]));

/** A place was tapped, in the list or on the map: down to its own map screen, as Map leads there while one skates. Without the one trip it is only shown. */
function goInto(id) { openAreaOf(id); if (!ONE) { selectTrack(id, { frameMap: true }); return; } if (leaving && !going) return; stayUp(); if (state.selectedId !== id) selectTrack(id, { frameMap: false }); if (state.tab === 'tracks') explore(id); }
const openAreaOf = (id) => { const t = AREAS && state.tracks.find((x) => x.id === id); if (t && state.area !== regionOf(t)) { state.area = regionOf(t); renderTrackList(); } }; // grouped: a chosen level is never folded away
/** Choose a road. The map goes there, tips over into its ground and flies down it; how: 'tour', 'tip' without the flight, 'cut' at once. */
function selectTrack(trackId, { frameMap = true, how = 'tour' } = {}) {
  state.selectedId = trackId;
  const t = state.tracks.find((x) => x.id === trackId);
  if (AREAS && t) state.area = regionOf(t);
  renderTrackList();
  if (t && frameMap) goTo(t, how);
  queueDraw();
}

// @sec: from the flat map to the ground of a road and back
const air = (z, x, y) => (z > MAX_TILE_Z ? Promise.resolve(null) : loadTile(LAYERS.aerial[0](z, x, y)));
/** The flat map one comes from, for the ground of a place until it is built: mostly here already. */
const flatTile = (z, x, y) => (z > MAX_TILE_Z ? Promise.resolve(null) : getTile(baseOf(state.layer), z, x, y)?.coming ?? Promise.resolve(null));
/** The picture as the ground's camera needs it, see createStage(). */
function groundView() { const f = free(), w = canvas.clientWidth, h = canvas.clientHeight, m = phone() ? 16 : 40; return { w, h, cx: (f.x0 + f.x1) / 2, cy: (f.y0 + f.y1) / 2, wide: Math.max(120, f.x1 - f.x0 - 2 * m), high: Math.max(90, f.y1 - f.y0 - 2 * m), seen: phone() ? { x: 0, y: 0, w, h: Math.max(1, Math.min(h, $('ow-panel').getBoundingClientRect().top + 1)) } : null }; }
const DROPS = !(new URLSearchParams(location.search).get('feat') || '').split(',').includes('-drop') && !spared(); const ONE = DROPS && !(new URLSearchParams(location.search).get('feat') || '').split(',').includes('-onetrip');
/* opened over San Francisco's map by overworld_lift.js: the city rests below, and addresses are that page's */
const LIFT = (() => { try { const h = window.parent !== window && window.parent.__lift; return h && h.frame === window.frameElement ? h : null; } catch { return null; } })(), NAV = LIFT ? LIFT.nav : window;
const BUILDS = !(new URLSearchParams(location.search).get('feat') || '').split(',').includes('-buildup'); // a place builds itself while one flies there (overworld_build.js); ?feat=-buildup shows the map's own ground only
const needStage = () => (stageOnce ||= import('./overworld_flyover.js').then((m) => { stage = m.createStage({ enters: ONE, canvas: $('ow-ground'), sparing: spared, builds: BUILDS, frame: drawMap, soon: queueDraw, tile: air, flatTile, view: groundView, lying: (v) => { Object.assign(state, viewUnder(v)); askTiles(state); } }); return stage; }).catch(() => { stageOnce = null; return null; }));
/** The flat view with the place of v in the middle of what one sees, and the other way round. */
const viewUnder = (v) => { const f = free(), dx = (f.x0 + f.x1 - canvas.clientWidth) / 2, dy = (f.y0 + f.y1 - canvas.clientHeight) / 2; return { zoom: v.zoom, lon: clamp(x2lon(lon2x(v.lon, v.zoom) - dx, v.zoom), -179.9, 179.9), lat: clamp(y2lat(lat2y(v.lat, v.zoom) - dy, v.zoom), -84, 84) }; };
const viewSeen = (s = state) => { const f = free(), dx = (f.x0 + f.x1 - canvas.clientWidth) / 2, dy = (f.y0 + f.y1 - canvas.clientHeight) / 2, z = s.zoom; return { zoom: z, lat: y2lat(lat2y(s.lat, z) + dy, z), lon: x2lon(lon2x(s.lon, z) + dx, z) }; };
/** Somewhere else to go to, or a hand on the map: a road that is still loading no longer opens by itself. -> the number of this visit. */
function newVisit() { return ++visit; }
/* the road one looks at is loaded ahead, so that Skate opens it at once: held.js */
const ahead = !(new URLSearchParams(location.search).get('feat') || '').split(',').includes('-ahead') ? createAhead({ calm: () => !move.until && !drag && !pinch && (!stage?.on || stage.idle) }) : null;
const loadAhead = (t) => ahead?.want(t && t.id !== 'sf' && !t.baseUrl ? t.id : null);
/** A chosen road on this page. The Overworld never rests over a place's ground: tapped again, one goes on to the place's own map screen; come back to, it is the flat map. */
function goTo(t, how) {
  if (ONE && how === 'tour' && t.id !== 'sf') { goInto(t.id); return; }
  stayUp(); newVisit(); if (stage?.on) stage.hide(); loadAhead(t);
  const to = ONE && t.id === 'sf' ? viewUnder(skyOf(t)) : grouped() ? overview() : viewOf(pointsOf(t)); // the city shows itself, on the way down to it; grouped, the circles stay
  showMap(); if (how === 'cut') { halt(); Object.assign(state, to); queueDraw(); } else flyTo(to);
}
const move3d = { id: 0 }; // counts what a hand does to the map: whoever takes hold of it while a road loads keeps it flat
/** Back to the flat map, then on from there, unless a hand took hold of the map meanwhile. */
function leave3d(then = null) { const hand = move3d.id; stage.leave(!glides(), (v) => { Object.assign(state, viewUnder(v)); show3d(); queueDraw(); if (hand === move3d.id) then?.(); }); }
/** All roads, from above. */
function allRoads() { stayUp(); newVisit(); flyTo(overview()); }
function show3d() { const on = !!stage?.on && !stage.sheet; $('ow-in3d').hidden = !(on || adrift()); $('ow-wrap').classList.toggle('in3d', on); }
$('ow-all').onclick = allRoads;
/** Zooming far enough in on a road goes on to its own map screen. */
function intoRoad() {
  if (!ONE || state.tab !== 'tracks' || stage?.on || AREAS) return; /* grouped: no road to come upon by looking for it */ const w = canvas.clientWidth, h = canvas.clientHeight, f = free(), mid = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2]; let best = null, bd = Math.min(f.x1 - f.x0, f.y1 - f.y0) * 0.5;
  for (const t of state.tracks) { const pts = t.id === 'sf' ? null : pointsOf(t); if (!(pts?.length > 1) || state.zoom < viewOf(pts).zoom - 0.1) continue; const d = pointToPolylineDist(...mid, pts.map(([la, lo]) => worldToScreen(la, lo, w, h))); if (d < bd) { bd = d; best = t; } }
  if (best) goInto(best.id);
}

// @sec: the list
onUnits(() => { if (state.tracks) { renderTrackList(); queueDraw(); } });
function renderTrackList() {
  const box = $('ow-list');
  box.innerHTML = '';

  $('ow-peek').replaceChildren();
  if (AREAS) queueMicrotask(() => (box.querySelector('.ow-card.sel a.primary') || box.querySelector('.ow-fold[aria-expanded="true"]') || box.querySelector('.ow-fold'))?.classList.add('ow-first')); // where a controller begins
  for (const g of AREAS ? byRegion(state.tracks) : byArea(state.tracks)) for (const t of g.tracks) {
    if (t === g.tracks[0]) box.appendChild(areaHead(g));
    if (AREAS && state.area !== g.id) continue;
    const sel = t.id === state.selectedId;
    const card = document.createElement('div');
    card.className = `ow-card${sel ? ' sel' : ''}`;
    card.dataset.trackId = t.id;
    const r = t.id === 'sf' ? null : primaryRoute(t);
    const summary = r ? `${long(r.length)} · ${height(r.drop || 0)} drop` : 'The whole city, live'; // as the list of runs says it
    const thumb = previewUrl(t);

    const headHtml = `<div class="ow-card-mini">
      ${AREAS ? '' /* its picture shows the towns and roads around it */ : thumb ? `<img class="ow-thumb" src="${esc(thumb)}" alt="" loading="lazy">` : '<div class="ow-thumb" aria-hidden="true"></div>'}
      <div class="ow-card-body">
        <div class="ow-card-head"><h3>${esc(t.name)}</h3></div>
        <div class="ow-meta">${esc(summary)}</div>
      </div>
    </div>`;

    if (!sel) {
      card.innerHTML = headHtml;
      card.onclick = () => goInto(t.id);
      box.appendChild(card);
      continue;
    }

    const playHref = t.id === 'sf'
      ? SF_PAGE
      : buildPlayUrl(t, { routeId: r?.id || '', beta: BETA, sim2: SIM2, outlook: OUTLOOK });
    const ways = r && choices(t.routes, r), pick = (k, label, all, sel) => (all.length > 1 ? `<label class="ow-field"><span>${label}</span><select class="ow-route-pick" data-pick="${k}">${all.map((q) => `<option value="${esc(q.run.id)}"${q.id === sel ? ' selected' : ''}>${esc(q.name)}</option>`).join('')}</select></label>` : '');

    card.innerHTML = `${headHtml}
      <div class="ow-card-foot">
        ${ONE && r ? `<details class="ow-more"${state.more ? ' open' : ''}><summary>${esc([ways ? `${ways.starts.find((q) => q.id === ways.from)?.name || 'Top'} to ${ways.ends.find((q) => q.id === ways.to)?.name || 'the end'}` : 'Weather and time', OUTLOOK && ways && outlookWords(readOutlook(store, BETA))].filter(Boolean).join(' · '))}</summary>` : ''}
        ${ways && t.routes.filter((q) => !q.of).length > 1 ? pick('road', 'Road', t.routes.filter((q) => !q.of).map((q) => ({ id: q.id, name: placeName(q.name), run: q })), r.of || r.id) : ''}${ways ? pick('from', 'Drop in at', ways.starts, ways.from) + pick('to', 'Ride down to', ways.ends, ways.to) : ''}
        ${r && OUTLOOK ? skyRow() : ''}${ONE && r ? '</details>' : ''}
        <div class="ow-card-actions">
          <a class="ow-btn primary" href="${esc(playHref)}">${ICON_SKATER}${t.id === 'sf' && !ONE ? 'Go to the city' : 'Start skating'}</a>${ONE ? '<button type="button" class="ow-btn ghost" data-action="explore">Explore</button>' : ''}
          ${state.localApi ? `${t.id === 'sf' ? '' : `<a class="ow-btn ghost" href="${esc(buildViewUrl(t.id, r ? r.of || r.id : ''))}">View</a>`}<button type="button" class="ow-btn ghost" data-action="manage">Manage</button>` : ''}
        </div>
      </div>`;

    const manage = card.querySelector('[data-action="manage"]');
    if (manage) manage.onclick = () => openLevel(t.id);
    const more = card.querySelector('.ow-more'); if (more) more.ontoggle = () => { state.more = more.open; };
    const look = card.querySelector('[data-action="explore"]'); if (look) look.onclick = () => explore(t.id);
    card.querySelectorAll('[data-pick]').forEach((q) => { q.onchange = () => { state.selectedRouteId[t.id] = q.value; tookRun(t); renderTrackList(); queueDraw(); $('ow-list').querySelector(`[data-pick="${q.dataset.pick}"]`)?.focus(); }; });
    card.querySelectorAll('[data-sky]').forEach((q) => { q.onchange = () => { keepOutlook(store, { [q.dataset.sky]: q.value }, BETA); }; });
    card.querySelector('.ow-card-mini').onclick = () => goTo(t, 'tour');
    $('ow-peek').innerHTML = `<div class="ow-card-body"><h3>${esc(t.name)}</h3><div class="ow-meta">${esc(summary)}</div></div><a class="ow-btn primary" href="${esc(playHref)}">${ICON_SKATER}${t.id === 'sf' && !ONE ? 'Go' : 'Skate'}</a>`;
    box.appendChild(card);
    requestAnimationFrame(() => { const pane = $('pane-tracks'); pane.scrollTop = Math.max(0, card.offsetTop + card.offsetHeight - pane.offsetTop - pane.clientHeight + 12); }); // its button stays in sight however long the list gets
  }
}
/** The line over an area's levels. Grouped, it folds them away and says so in a word. */
function areaHead(g) {
  if (!AREAS) { const h = document.createElement('h2'); h.className = 'ow-area'; h.textContent = g.area; return h; }
  const b = document.createElement('button'), open = state.area === g.id; b.type = 'button'; b.className = 'ow-fold'; b.dataset.area = g.id; b.setAttribute('aria-expanded', open);
  b.innerHTML = `<span><b>${esc(g.area)}</b><small>${runs(g.tracks.length)}</small></span><span>${open ? 'Hide' : 'Show'}</span>`;
  b.onclick = () => { pickArea(open ? null : g.id); $('ow-list').querySelector(`[data-area="${g.id}"]`)?.focus({ preventScroll: true }); };
  return b;
}
/** The weather and the hour one drops into, the same choice as at the top of a road (game/open/outlook.js). */
const skyRow = () => { const v = readOutlook(store, BETA), one = (k, label, list) => `<label class="ow-field"><span>${label}</span><select class="ow-route-pick" data-sky="${k}">${list.map((q) => `<option value="${q.id}"${q.id === v[k] ? ' selected' : ''}>${q.id === 'real' ? 'Real, as it is now' : q.name}</option>`).join('')}</select></label>`; return `<div class="ow-sky">${one('weather', 'Weather', weathersOf(BETA))}${one('time', 'Time of day', TIMES)}</div>`; };
const tookRun = (t) => { if (stage?.on && stage.id === t.id) stage.choose(primaryRoute(t)); };

// @sec: managing one level, on this computer only
async function openLevel(id) {
  const [{ createLevelTool }, { createGround }] = await Promise.all([import('./overworld_level.js'), import('./overworld_ground.js')]);
  drop?.cool(); state.level?.close(); state.level = createLevelTool({ id, ground: (routeId, shown, failed) => createGround({ wrap: $('ow-wrap'), href: buildPlayUrl({ id }, { routeId, beta: BETA, sim2: SIM2, outlook: OUTLOOK }) + '&tod=780', shown, failed }), /* by daylight */ pane: $('pane-level'), post, showBatch, fitPoints, queueDraw, worldToScreen, reload: loadCatalog, leave: () => setTab('tracks'), play: (routeId) => buildPlayUrl({ id }, { routeId, beta: BETA, sim2: SIM2, outlook: OUTLOOK }), look: (routeId) => buildViewUrl(id, routeId) });
  state.selectedId = id; setTab('level'); await state.level.open();
}

// @sec: roads that others ask for: marking them (anybody), and what George's tool makes of them (this computer only)
const toolHooks = () => ({ /** Lay roads on the hills: [{ pts, color, wide, strong }]. -> false where the map is flat, and they have to be drawn on it. */ drape: (roads) => { if (relief?.on) draped = roads; return !!relief?.on; }, pane: $('pane-level'), post, fitPoints, queueDraw, worldToScreen, showMap, tracks: () => state.tracks, inUS: isRoughlyUS });
async function askRoads() {
  document.title = 'Ask for a road to skate'; document.querySelector('.ow-title h1').textContent = 'Ask for a road'; $('ow-coords').textContent = 'Mark it on the map'; $('ow-wrap').classList.add('asking'); $('ow-back').hidden = true;
  bringNet(); const layer = (name) => document.querySelector(`[data-layer="${name}"]`); layer('dark').hidden = true; layer('roads').hidden = false; layer('relief').hidden = false; layer(waits ? 'relief' : 'roads').click(); // a slow connection begins with the flat map
  const { createAsk } = await import('./overworld_ask.js'); state.level = createAsk(toolHooks()); setTab('ask');
  if (!await state.level.open()) { Object.assign(state, viewOf([[42, -124.4], [32.5, -114.2]])); queueDraw(); }
}
async function openInbox() {
  const { createInbox } = await import('./overworld_inbox.js'); state.level?.close(); state.level = createInbox({ ...toolHooks(), showBatch, batchDo, lines: async () => (await (await fetch('/api/level-lines', { cache: 'no-store' })).json()) }); setTab('inbox'); await state.level.open();
}

// @sec: Smart road naming & Drop Anywhere
function isRoughlyUS(lat, lon) {
  return (lat >= 24.4 && lat <= 49.5 && lon >= -125.0 && lon <= -66.8) ||
    (lat >= 51.0 && lat <= 71.5 && lon >= -170.0 && lon <= -130.0) ||
    (lat >= 18.8 && lat <= 22.3 && lon >= -160.5 && lon <= -154.7);
}

function makeSlug(name, s, e) {
  const base = (name || 'custom-road').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'custom-road';
  const h = Math.abs(Math.round((s[0] * 1000 + s[1] * 3000 + e[0] * 7000 + e[1] * 11000) * 131)) % 1000000;
  return `${base}-${h.toString(36).padStart(4, '0')}`;
}

function renderSparkline(pts) {
  const svg = $('drop-spark');
  const ys = pts.map((p) => p[2]);
  const lo = Math.min(...ys), hi = Math.max(...ys), span = Math.max(1, hi - lo);
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${(i / (pts.length - 1) * 280).toFixed(1)},${(50 - ((p[2] - lo) / span) * 44).toFixed(1)}`).join(' ');
  svg.innerHTML = `<path d="${d}" fill="none" stroke="#5ef2ff" stroke-width="2" />`;
}

function updateCliPreview() {
  if (!state.start || !state.end) return;
  const name = $('drop-name').value.trim() || 'Custom Hill';
  const id = makeSlug(name, state.start, state.end);
  $('drop-cmd').textContent = `# First save the .toml file as site/v3/game/tracks/${id}/source/level.toml\n${buildCommand(id, $('drop-lidar').checked)}`;
}

async function reverseRoadName(lat, lon) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&zoom=16`);
    if (!r.ok) return '';
    const j = await r.json();
    const a = j?.address || {};
    return a.road || a.peak || a.mountain_pass || a.locality || '';
  } catch {
    return '';
  }
}

async function previewDrop() {
  $('pin-start').textContent = state.start ? `${state.start[0].toFixed(4)}, ${state.start[1].toFixed(4)}` : 'Tap map…';
  $('pin-end').textContent = state.end ? `${state.end[0].toFixed(4)}, ${state.end[1].toFixed(4)}` : 'Tap map…';
  $('btn-swap').disabled = !(state.start && state.end);
  if (!state.start || !state.end) {
    $('drop-preview').hidden = true;
    state.routeCoords = null;
    state.profile = null;
    queueDraw();
    return;
  }

  $('drop-preview').hidden = false;
  $('drop-verdict').className = 'ow-verdict';
  $('drop-verdict').textContent = 'Snapping road and reading elevation profile…';

  // 1. Snap road + extract road name with OSRM
  let coords = [state.start, state.end];
  let detectedName = '';
  try {
    const u = `https://router.project-osrm.org/route/v1/driving/${state.start[1].toFixed(5)},${state.start[0].toFixed(5)};${state.end[1].toFixed(5)},${state.end[0].toFixed(5)}?overview=full&geometries=geojson&steps=true`;
    const r = await fetch(u);
    if (r.ok) {
      const j = await r.json();
      const rt = j?.routes?.[0];
      const c = rt?.geometry?.coordinates;
      if (Array.isArray(c) && c.length >= 2) coords = c.map(([lo, la]) => [la, lo]);
      detectedName = smartRoadName(rt, j?.waypoints);
    }
  } catch { /* fallback */ }

  if (!detectedName && !state.userNamed) {
    const mid = coords[Math.floor(coords.length / 2)];
    detectedName = await reverseRoadName(mid[0], mid[1]);
  }
  if (detectedName && (!state.userNamed || !$('drop-name').value.trim() || /^custom hill$/i.test($('drop-name').value.trim()))) {
    $('drop-name').value = detectedName;
  }

  state.routeCoords = coords;
  queueDraw();

  // 2. Sample elevation via Open-Meteo
  const samp = [];
  const N = Math.min(24, Math.max(2, coords.length));
  for (let i = 0; i < N; i++) {
    const idx = Math.min(coords.length - 1, Math.round((i / (N - 1)) * (coords.length - 1)));
    samp.push(coords[idx]);
  }
  let elevs = samp.map(() => 0);
  try {
    const u = `https://api.open-meteo.com/v1/elevation?latitude=${samp.map((p) => p[0].toFixed(5)).join(',')}&longitude=${samp.map((p) => p[1].toFixed(5)).join(',')}`;
    const r = await fetch(u);
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j.elevation) && j.elevation.length === samp.length) elevs = j.elevation;
    }
  } catch { /* fallback */ }

  const prof = analyzeElevationProfile(samp.map((p, i) => [p[0], p[1], elevs[i]]));
  state.profile = prof;
  state.inUsgs = isRoughlyUS(state.start[0], state.start[1]) && isRoughlyUS(state.end[0], state.end[1]);
  if (state.inUsgs && $('drop-lidar').disabled) $('drop-lidar').checked = true;
  $('drop-lidar').disabled = !state.inUsgs;
  if (!state.inUsgs) $('drop-lidar').checked = false;
  $('drop-lidar-note').textContent = state.inUsgs
    ? 'The best quality. Off is quicker: trees and houses are made up from maps.'
    : 'Only in the United States';
  $('btn-generate').disabled = $('btn-batch').disabled = !state.inUsgs;

  $('drop-stats').innerHTML = `
    <div class="ow-stat"><span>Length</span><b>${long(prof.length_m)}</b></div>
    <div class="ow-stat"><span>Net drop</span><b>${height(prof.drop_m)}</b></div>
    <div class="ow-stat"><span>Max grade</span><b>${(prof.max_grade * 100).toFixed(1)}%</b></div>`;
  renderSparkline(samp.map((p, i) => [p[0], p[1], elevs[i]]));

  const vd = $('drop-verdict');
  if (!state.inUsgs) {
    vd.className = 'ow-verdict warn';
    vd.textContent = 'Outside the United States. There are no aerial photos here that a level may use.';
  } else if (prof.drop_m < 15) {
    vd.className = 'ow-verdict warn';
    vd.textContent = `Heads up: only ${height(prof.drop_m)} net drop (${height(prof.climb_m)} climb). Try swapping Start and Finish or picking a steeper road.`;
  } else {
    vd.className = 'ow-verdict';
    vd.textContent = `Gravity-ready: drops ${height(prof.drop_m)} from ${height(prof.start_m)} to ${height(prof.end_m)}${prof.pushed_m > 100 ? ` (~${height(prof.pushed_m)} push)` : ' — rolls cleanly'}.`;
  }
  updateCliPreview();
}

async function generateDrop() {
  if (!state.start || !state.end) return;
  const name = $('drop-name').value.trim() || 'Custom Hill';
  const id = makeSlug(name, state.start, state.end);
  const payload = {
    id,
    name,
    waypoints: [
      `${state.start[0].toFixed(5)},${state.start[1].toFixed(5)}`,
      `${state.end[0].toFixed(5)},${state.end[1].toFixed(5)}`,
    ],
    lidar: $('drop-lidar').checked,
  };
  const st = $('drop-status');
  st.hidden = false;
  st.className = 'ow-status';
  const endpoint = state.localApi
    ? '/api/build-track'
    : state.cfg.builderUrl ? `${state.cfg.builderUrl.replace(/\/$/, '')}/api/build` : '';
  if (!endpoint) {
    st.textContent = 'Remote cloud builder URL not configured yet — copy the CLI command below or download the .toml spec to build & preview locally.';
    $('drop-cli').open = true;
    return;
  }

  $('btn-generate').disabled = true;
  st.textContent = `Building "${name}" (${payload.lidar ? 'Tier 2 LiDAR HD' : 'Tier 1 Global DEM + Satellite'})…`;
  try {
    const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const res = await r.json();
    if (!r.ok || !res.ok) throw new Error(res.error || `HTTP ${r.status}`);
    if (res.status === 'ready') {
      const builtId = res.id || id;
      await loadCatalog();
      st.textContent = 'Ready! Launching skate world…';
      location.href = buildPlayUrl({ id: builtId, baseUrl: res.baseUrl || '' }, { beta: BETA, sim2: SIM2, outlook: OUTLOOK });
      return;
    }
    st.textContent = 'Build queued on GitHub Actions (~20–60s). Polling for completion…';
    const statusUrl = `${state.cfg.builderUrl.replace(/\/$/, '')}/api/status?id=${encodeURIComponent(res.id || id)}`;
    for (let k = 0; k < 45; k++) {
      await new Promise((ok) => setTimeout(ok, 4000));
      const sr = await fetch(statusUrl);
      if (sr.ok) {
        const sj = await sr.json();
        if (sj.status === 'ready') {
          st.textContent = 'Track ready! Opening…';
          location.href = buildPlayUrl({ id: sj.id || id, baseUrl: sj.baseUrl || '' }, { beta: BETA, sim2: SIM2, outlook: OUTLOOK });
          return;
        }
      }
    }
    st.textContent = 'Still building in the background — check Worlds in a moment.';
  } catch (e) {
    st.className = 'ow-status bad';
    st.textContent = `Build failed: ${e.message}`;
  } finally {
    $('btn-generate').disabled = false;
  }
}

// @sec: many roads at once, on this computer (tools/tracks/batch.py)
async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), res = await r.json();
  if (!r.ok || !res.ok) throw new Error(res.error || `HTTP ${r.status}`);
  return res;
}

const STATES = { waiting: 'Waiting', building: 'Building', built: 'Built, tests to come', ready: 'Ready', failed: 'Failed' };
let batchTimer = 0, batchReady = null;
function showBatch(b) {
  const n = (s) => b.jobs.filter((j) => j.state === s).length, done = b.jobs.length > 0 && !b.running && !n('waiting') && !n('built');
  $('batch').hidden = !b.jobs.length;
  $('batch-list').innerHTML = b.jobs.map((j) => `<li data-id="${esc(j.id)}"><b>${esc(j.name)}</b><span class="${j.state === 'failed' ? 'bad' : ''}">${b.testing && j.state === 'built' ? 'Testing' : STATES[j.state]}${j.say ? `. ${esc(j.say)}` : ''}</span>
    ${j.state === 'building' || (j.state === 'built' && b.running) ? '' : `<i>${j.state === 'failed' ? '<button type="button" class="ow-chip" data-do="retry">Try again</button>' : ''}<button type="button" class="ow-chip" data-do="remove">Off the list</button></i>`}</li>`).join('');
  $('batch-say').hidden = !(done || b.problem);
  $('batch-say').classList.toggle('bad', !!b.problem);
  $('batch-say').textContent = b.problem || `${n('ready')} ready for beta, ${n('failed')} failed.`;
  $('btn-batch-start').hidden = done;
  $('btn-batch-start').disabled = b.running;
  $('btn-batch-start').textContent = b.testing ? 'Testing all levels…' : b.running ? `Building ${b.jobs.length - n('waiting')} of ${b.jobs.length}…` : n('waiting') ? 'Build all' : 'Test again';
  clearTimeout(batchTimer);
  if (b.running) batchTimer = setTimeout(askBatch, 3000);
  const levels = b.jobs.filter((j) => j.state === 'ready' || j.state === 'built').map((j) => j.id).join();
  if (batchReady !== null && batchReady !== levels) loadCatalog(); // new roads on the map
  batchReady = levels;
}
async function askBatch() {
  try { showBatch(await (await fetch('/api/batch', { cache: 'no-store' })).json()); } catch { clearTimeout(batchTimer); batchTimer = setTimeout(askBatch, 10000); }
}
async function batchDo(body) {
  try { showBatch(await post('/api/batch', body)); return true; } catch (e) { $('batch').hidden = false; $('batch-say').hidden = false; $('batch-say').className = 'ow-status bad'; $('batch-say').textContent = e.message; return false; }
}
async function addToBatch() {
  if (!state.start || !state.end) return;
  const wp = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
  if (!await batchDo({ do: 'add', name: $('drop-name').value.trim(), waypoints: [wp(state.start), wp(state.end)], lidar: $('drop-lidar').checked })) return;
  $('drop-name').value = ''; state.userNamed = false; state.start = state.end = null; previewDrop(); // ready for the next road
}

// @sec: UI events & map interactions
function setTab(tab) {
  state.tab = tab;
  $('tab-tracks').classList.toggle('on', tab === 'tracks');
  $('tab-drop').classList.toggle('on', tab === 'drop'); $('tab-asked').classList.toggle('on', tab === 'inbox'); $('tab-asked').setAttribute('aria-selected', String(tab === 'inbox'));
  $('tab-tracks').setAttribute('aria-selected', String(tab === 'tracks'));
  $('tab-drop').setAttribute('aria-selected', String(tab === 'drop'));
  $('pane-tracks').hidden = tab !== 'tracks';
  $('pane-drop').hidden = tab !== 'drop'; $('pane-level').hidden = !paned(tab); $('ow-panel').classList.toggle('wide', paned(tab));
  if (!paned(tab) && state.level) { state.level.close(); state.level = null; }
  canvas.classList.toggle('picking', tab === 'drop' || tab === 'ask');
  if (tab !== 'tracks') newVisit();
  if (tab === 'tracks') renderTrackList(); else if (stage?.on) { const v = viewUnder(stage.seen()); stage.hide(); Object.assign(state, v); show3d(); }
  queueDraw();
}

$('tab-tracks').onclick = () => setTab('tracks');
$('tab-asked').onclick = () => { if (state.tab !== 'inbox') openInbox(); };
$('tab-drop').onclick = () => { $('btn-batch').hidden = !state.localApi; $('btn-generate').classList.toggle('primary', !state.localApi); setTab('drop'); }; // one solid button
/** The buttons zoom around the middle of the map one can see. */
const zoomStep = (d) => { if (stage?.on) { zoom3d(d * 0.7); return; } const f = free(); move3d.id++; zoomBy(d, (f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, d > 0 ? intoRoad : null); };
/** In 3D: further out than the road goes back to the flat map, and far enough into San Francisco is the city itself. */
function zoom3d(d) { if (stage.leaving) return; move3d.id++; newVisit(); const past = stage.zoom(d); if (past === 'out') leave3d(); else if (past === 'in') { if (stage.id === 'sf') toCity(); else { openAreaOf(stage.id); explore(stage.id); } } }
$('z-in').onclick = () => zoomStep(1);
$('z-out').onclick = () => zoomStep(-1);
$('btn-swap').onclick = () => { [state.start, state.end] = [state.end, state.start]; previewDrop(); };
$('btn-clear').onclick = () => { state.start = state.end = null; state.userNamed = false; previewDrop(); };
$('btn-generate').onclick = generateDrop;
$('btn-batch').onclick = addToBatch;
$('btn-batch-start').onclick = () => batchDo({ do: 'start' });
$('batch-list').onclick = (e) => { const b = e.target.closest('[data-do]'); if (b) batchDo({ do: b.dataset.do, id: b.closest('li').dataset.id }); };
$('drop-lidar').onchange = updateCliPreview;
$('drop-name').oninput = () => { state.userNamed = !!$('drop-name').value.trim(); updateCliPreview(); };
$('btn-dl-toml').onclick = () => {
  if (!state.start || !state.end) return;
  const name = $('drop-name').value.trim() || 'Custom Hill';
  const id = makeSlug(name, state.start, state.end);
  const blob = new Blob([trackSpec({ id, name, waypoints: [state.start, state.end] })], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${id}.toml`;
  a.click();
};

document.querySelectorAll('[data-layer]').forEach((b) => {
  b.onclick = () => {
    if (b.dataset.layer === 'relief') { state.layer = 'roads'; lit('relief'); showRelief(true).then((ok) => { if (ok === false) { b.hidden = true; document.querySelector('[data-layer="roads"]').click(); } }); return; } // roads: what shows where the hills can't
    if (ASK) showRelief(false); waits = false; state.layer = b.dataset.layer; askRegion();
    document.querySelectorAll('[data-layer]').forEach((x) => x.classList.toggle('on', x === b));
    queueDraw();
  };
});

document.querySelectorAll('[data-jump]').forEach((b) => {
  b.onclick = () => {
    const [la, lo, z] = b.dataset.jump.split(',').map(Number);
    newVisit(); flyTo({ lat: la, lon: lo, zoom: z });
  };
});

$('ow-search-form').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('ow-search').value.trim();
  if (!q) return;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`);
    if (!r.ok) return;
    const [hit] = await r.json();
    if (hit) {
      const at = [Number(hit.lat), Number(hit.lon)], named = !document.querySelector('[data-layer="roads"]').hidden; newVisit();
      if (named) { state.found = { at, name: hit.name || hit.display_name.split(',')[0] }; flyTo(viewOf([at], hit.class === 'highway' ? 15 : 12.5)); } // near enough to read the names of the roads
      else flyTo({ lat: at[0], lon: at[1], zoom: 12.5 });
      $('ow-coords').textContent = hit.display_name.split(',').slice(0, 2).join(',');
    }
  } catch { /* ignore */ }
};

function hitActivePin(sx, sy, w, h) {
  if (paned()) return state.level?.hit(sx, sy, w, h) || null;
  if (state.tab !== 'drop') return null;
  let best = null, bestD = 26;
  for (const [key, pt] of [['start', state.start], ['end', state.end]]) {
    if (!pt) continue;
    const [px, py] = worldToScreen(pt[0], pt[1], w, h);
    const d = Math.hypot(sx - px, sy - py);
    if (d <= bestD) { bestD = d; best = key; }
  }
  return best;
}

/** The checkpoints of the road that is chosen, from the top down: { name, at: [lat, lon], on: 'from' where one drops in, 'to' where one rides to, run: the one to take when it is tapped }. null where a road has only its top and bottom. */
function stopsOf(t) {
  const r = t.id === 'sf' ? null : primaryRoute(t), all = r && t.routes.find((q) => q.id === (r.of || r.id))?.checkpoints; if (!all) return null;
  const c = choices(t.routes, r); return all.map((q) => ({ ...q, name: placeName(q.name), on: q.id === c.from ? 'from' : q.id === c.to ? 'to' : '', run: (c.starts.find((o) => o.id === q.id) || c.ends.find((o) => o.id === q.id))?.run || r }));
}
/** The checkpoint under the pointer. Tapping one is dropping in there; the bottom is where the ride goes to. */
function hitStop(sx, sy, w, h) {
  const t = state.tab === 'tracks' && !(grouped() && !stage?.on) && state.tracks.find((q) => q.id === state.selectedId), g = t && trackScreenGeometry(t, w, h); let best = null, bd = 22; if (!g || g.isArea || (g.spanPx < 48 && !stage?.on)) return null;
  for (const q of stopsOf(t) || []) { const [x, y] = worldToScreen(...q.at, w, h), d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = q; } }
  return best;
}
/** Dropping in at a checkpoint. */
function takeStop(q) { state.selectedRouteId[state.selectedId] = q.run.id; tookRun(state.tracks.find((t) => t.id === state.selectedId)); renderTrackList(); queueDraw(); }
/** Generous hit-test across every track's road polyline, start/end pins, and merged/SF area circles. */
function hitTestTrack(sx, sy, w, h) {
  if (state.tab !== 'tracks' || stage?.on || AREAS) return null; // grouped: the circles are in taps, and no level is on the map
  const HIT_PX = 36;
  let best = null, bestScore = Infinity;
  for (const t of state.tracks) {
    const g = trackScreenGeometry(t, w, h);
    if (g.isArea || g.spanPx < 48) {
      const d = Math.hypot(sx - g.cx, sy - g.cy);
      if (d <= Math.max(HIT_PX, g.rad + 14) && d < bestScore) {
        bestScore = d;
        best = t;
      }
      continue;
    }
    let d = pointToPolylineDist(sx, sy, g.pts);
    if (g.sScreen) d = Math.min(d, Math.hypot(sx - g.sScreen[0], sy - g.sScreen[1]));
    if (g.eScreen) d = Math.min(d, Math.hypot(sx - g.eScreen[0], sy - g.eScreen[1]));
    if (d <= HIT_PX && d < bestScore) {
      bestScore = d;
      best = t;
    }
  }
  return best;
}

// @sec: the roads and their names, for the two tools only
let contoursOf = null, netOnce = null, busyBoxes = [], lastView = ''; // busyBoxes: where the marked places and their names stood in the picture before: the map's own names keep off them
function bringNet() {
  return netOnce ||= Promise.all([import('./overworld_roads.js'), import('./overworld_heights.js')]).then(([m, h]) => { contoursOf = h.contoursOf; net = m.createRoads({ frame: queueDraw }); tileCache.clear(); $('ow-wrap').classList.add('named'); $('ow-credit').insertAdjacentHTML('beforeend', ` ${m.CREDIT}`); queueDraw(); }).catch(() => { netOnce = null; });
}
function names(all, w, h, view, how) {
  const moving = view !== lastView; lastView = view; net.drawNames(ctx, all, { w, h, zoom: state.zoom, moving, turned: view }, { ...how, blocks: [...covers(), { x0: 0, y0: 0, x1: phone() ? w : 0, y1: $('ow-search-form').getBoundingClientRect().bottom }, ...busyBoxes] });
}

// @sec: the map over real hills, on the page for asking
let draped = []; // the roads on it, as overworld_ask.js gave them for this picture
function drawRelief(w, h) {
  relief.aim(); ctx.clearRect(0, 0, w, h); draped = []; if (net?.ready) names(relief.roadsOf, w, h, relief.view, { where: relief.where, hidden: relief.hidden }); if (state.found) drawPin(...worldToScreen(...state.found.at, w, h), '#ffffff', state.found.name, 6);
  if (paned()) state.level?.draw(ctx, w, h, drawPin); drawLabels(); relief.draw(draped); $('ow-north').hidden = !relief.turned; $('ow-north').firstElementChild.style.transform = `rotate(${-relief.yaw}rad)`;
}
/** Move the middle of the map by a part of its square. */
function shiftBy([dx, dy]) { const n = mapPx(state.zoom); state.lon = clamp(state.lon + dx * 360, -179.9, 179.9); state.lat = clamp(y2lat(lat2y(state.lat, state.zoom) + dy * n, state.zoom), -84, 84); }
const lit = (name) => document.querySelectorAll('[data-layer]').forEach((b) => b.classList.toggle('on', b.dataset.layer === name));
let hills = false, coming = null; // hills: what was chosen last; coming: the hills' code on its way, asked for once
function bringHills() {
  const changed = () => { if (relief.on) document.querySelector('[data-layer="relief"]').hidden = false; if (hills) { lit(relief.on ? 'relief' : 'roads'); $('ow-wrap').classList.toggle('relief', relief.on); askRegion(); } };
  return import('./overworld_relief.js').then((m) => { relief = m.createRelief({ canvas: $('ow-ground'), frame: queueDraw, changed, busy: () => move.until > performance.now(), photo: LAYERS.aerial[0], names: LAYERS.roads[0], roads: () => net, view: () => ({ ...viewSeen(), ...groundView() }) }); if (!relief) return; $('ow-credit').insertAdjacentHTML('beforeend', ` ${m.CREDIT}`); document.querySelector('[data-layer="relief"]').hidden = false; }).catch(() => { /* the flat maps stay */ });
}
/** Between the hills and the flat maps. -> whether the hills can be shown; null: something else was chosen meanwhile. Code that takes longer than 10 s is not waited for, and the button is there again once it has come. */
async function showRelief(on) {
  hills = on; if (on && !relief) { await Promise.race([coming ||= bringHills(), new Promise((done) => setTimeout(done, 10000))]); if (!hills) return null; }
  relief?.set(on && !!relief); waits = false; $('ow-wrap').classList.toggle('relief', !!relief?.on); $('ow-north').hidden = true; queueDraw(); return !!relief?.on;
}

/** Zoom to z with the place under (px, py) staying there. */
function zoomAt(z, px, py) {
  if (relief?.on) { const to = relief.hold(px, py); state.zoom = clamp(z, 2, 17); shiftBy(to(px, py)); shiftBy(to(px, py)); queueDraw(); return; }
  const w = canvas.clientWidth, h = canvas.clientHeight, [la, lo] = screenToLatLon(px, py, w, h);
  state.zoom = clamp(z, 2, 17);
  state.lon = clamp(x2lon(lon2x(lo, state.zoom) - (px - w / 2), state.zoom), -179.9, 179.9);
  state.lat = clamp(y2lat(lat2y(la, state.zoom) - (py - h / 2), state.zoom), -84, 84);
  queueDraw();
}
/** San Francisco is the live map itself: zooming far enough in on it goes there. */
const intoCity = (px, py) => {
  if (state.tab !== 'tracks' || state.zoom < Math.min(12.4, ONE ? viewOf(SF_ENTRY.areaBounds).zoom + 0.5 : 99)) return;
  const [la, lo] = screenToLatLon(px, py, canvas.clientWidth, canvas.clientHeight), [[s, w], [n, e]] = SF_ENTRY.areaBounds;
  const [x, y] = worldToScreen((s + n) / 2, (w + e) / 2, canvas.clientWidth, canvas.clientHeight), f = free(), seen = ONE && state.selectedId === 'sf' && x > f.x0 && x < f.x1 && y > f.y0 && y < f.y1; // chosen, and it fills the picture by now
  if (seen || (la > s && la < n && lo > w && lo < e)) toCity();
};
let leaving = false;
/** With the one trip a place takes over as soon as one has come near enough, in the middle of the zoom. -> whether one does */
const inward = (px, py) => { if (!ONE || leaving) return false; intoCity(px, py); if (!leaving) intoRoad(); return leaving; };
/* Skate goes down into the street without a new page: overworld_drop.js */
let drop = null, going = null, heading = false; // heading: this page itself goes to the place first
/* One trip: every place opens on its own map first (Explore, or zooming in), and the way back up is flown too. Off with ?feat=-onetrip */
const DROPPING = 'On the way…', stayUp = () => { if (heading || !going || drop?.state?.in) return; going = null; drop?.cancel(); leaving = false; if ($('ow-coords').textContent === DROPPING) $('ow-coords').textContent = PICK; }; // another place was chosen meanwhile, or none
/** The light of the hour one drops into, for the ground on the way there: that of the sky above it (game/render/sky.js). San Francisco keeps its own. */
const hourAt = (t) => (!t || (t.id === 'sf' && !ONE) || !Number.isFinite(t.lat) ? null : Promise.all([import('./sky.js'), import('./game/render/light.js')]).then(([{ ephemeris }, { lightFor }]) => {
  const now = Date.now(), at = (ms) => ephemeris(ms, t), e = at(OUTLOOK ? momentOf(readOutlook(store, BETA).time, now, (ms) => at(ms).sun.alt) : now), d = e.sun.alt > -4 ? e.sunDir : e.moonDir; return { ...lightFor(e.sun.alt, 0.1, 0, true), dir: [d[0], Math.max(d[1], 0.25), d[2]] };
}).catch(() => null));
const dropOf = (m) => (drop ||= m.createDrop({ nav: LIFT, wrap: $('ow-wrap'), stage: () => stage, stay: stayUp, back: (id, flown = false) => { leaving = false; going = null; $('ow-coords').textContent = PICK; if (flown || AREAS) { state.selectedId = perch = id; newVisit(); if (!flown) { stage?.hide(); Object.assign(state, viewUnder(skyOf(state.tracks.find((t) => t.id === id) || SF_ENTRY))); } renderTrackList(); show3d(); queueDraw(); onOut(); return; } if (OUTLOOK) renderTrackList(); selectTrack(id, { how: 'cut' }); },
  soft: ONE ? { up: (id, game, fly, show, then) => {
    const t = state.tracks.find((q) => q.id === id); if (!t || !game.meta) return false; const sky = skyOf(t), there = () => { see(false); then(); }; if (stage?.on) stage.hide(); halt(); Object.assign(state, viewUnder(sky)); askTiles(state, 2); askTiles(state); state.selectedId = id;
    if (!glides()) { queueDraw(); show(500); setTimeout(there, 520); return true; } sheet = { rim: 0, middle: 0 }; see(true); show(0); tripTo(t, game.meta).up(game.eye, sky, fly, there); return true;
  } } : null }));
/** Down to a road, which builds itself out of the flat map on the way. */
function plunge(t, pose, sky) {
  const dive = stage.dive(hourAt(t), pose, sky); if (dive) dive.back = (done) => { done(); /* the ground lies over its page */ dive.up('flat'); if (stage.on) leave3d(() => flyTo(grouped() ? overview() : viewUnder(skyOf(t)))); }; return dive;
}
/** Down to a place whose page is still loading, from the flat map: it moves on slowly towards it, and once the page is there it opens over that. As stage.dive(). */
function descend(t) {
  let gone = false, met = false; const wrap = $('ow-wrap'); wrap.classList.remove('dropping'); creep(viewSeen(viewOf(pointsOf(t))), () => !gone && !met, 60000);
  return { meet(eye, fly, fade, then) { met = true; if (gone) return; const meta = drop.meta; sheet = { rim: 1, middle: 1, at: [t.lat, t.lon], wide: 1e4 }; drawMap(); wrap.classList.add('dropping'); see(true); tripTo(t, meta).down(eye, viewSeen(), fly, () => { see(false); then(); }); }, up() { gone = true; trip?.stop(); see(false); }, back(done) { gone = true; if (!trip?.on) { see(false); done(); return; } trip.turn(() => { see(false); done(); }); }, get lost() { return gone; } };
}
/* While one looks at a place its game gets ready under the map, once the place stands. Not where memory is short, and not when playing online is on: it would join there. */
const PREPARES = DROPS && !(navigator.deviceMemory < 4), skyKey = () => (OUTLOOK ? JSON.stringify(readOutlook(store, BETA)) : '') + Math.floor(Date.now() / 18e5); // the light of half an hour ago is not today's any more
function getReady() {
  if (leaving || going || drop?.on) return; const a = $('ow-panel').querySelector('a.primary'), id = state.selectedId; let online = false; try { online = store?.getItem('deathfog.online') === '1'; } catch { /* blocked */ }
  if (id === 'sf' && LIFT?.alive) return; // it is there already
  const up = !!perch && !stage?.on && perch === id; // just come up from there, on the flat map
  if (document.hidden || online || !a || state.tab !== 'tracks' || !((stage?.on && stage.id === id) || up)) { drop?.cool(); return; } if (up ? move.until || drag || pinch : !stage.resting || stage.build?.done === false) return;
  import('./overworld_drop.js').then((m) => { if (!leaving && !going && !document.hidden && (stage?.on ? stage.id === id : perch === id) && state.selectedId === id) dropOf(m).warm(a.href, id, skyKey()); }).catch(() => {});
}
if (PREPARES) { setInterval(getReady, 600); document.addEventListener('visibilitychange', getReady); }
/** Down to the map of a place, at the view one has of it now, or with San Francisco to the one it opens with. */
function explore(id = state.selectedId) { const a = $('ow-panel').querySelector('a.primary'); if (id === 'sf') { goDown(SF_PAGE, 'sf'); return; } if (!a || id !== state.selectedId) return; const s = stage?.on && stage.id === id ? stage : null, pose = s && s.overlook(innerWidth < innerHeight ? 62 : 50); goDown(a.href, id, pose ? s.asView(pose) : { p: null }, pose); }
function goDown(href, id, view = null, pose = null) {
  if (leaving) return; if (id === 'sf' && LIFT?.alive) { goHome(view === 'skate'); return; } leaving = true; const mine = going = {}; $('ow-coords').textContent = DROPPING; if (ONE && PREPARES) import('./overworld_drop.js').then((m) => { if (going === mine) dropOf(m).warm(href, id, skyKey()); }).catch(() => {}); // it loads while the map still flies there
  Promise.all([import('./overworld_drop.js'), ONE && glides() ? near(id, id !== 'sf') : null]).then(([m, over]) => { if (going !== mine) return; newVisit(); halt(); const sky = over && viewSeen(); if (sky && view && view !== 'skate' && id !== 'sf') { pose = stage.overlook(innerWidth < innerHeight ? 62 : 50); view = stage.asView(pose); } dropOf(m).open(href, id, !glides(), hourAt(state.tracks.find((t) => t.id === id)), skyKey(), view, pose, !sky ? null : id === 'sf' ? () => descend(SF_ENTRY) : () => plunge(state.tracks.find((t) => t.id === id), pose, sky)); $('ow-coords').textContent = DROPPING; }).catch(() => { if (going === mine) location.href = href; });
}
if (DROPS) $('ow-panel').addEventListener('click', (e) => { const a = e.target.closest?.('a.primary'); if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); goDown(a.href, state.selectedId, ONE && state.selectedId === 'sf' ? 'skate' : null); });
/** Down to San Francisco's map, which rests under this page (overworld_lift.js). */
function goHome(skate) { leaving = true; LIFT.skate = skate; if (NAV.history.state?.lift) NAV.history.back(); else sink(); }
async function sink() {
  leaving = true; stayUp(); if (drop?.state?.in) { NAV.location.reload(); return; } drop?.cool(); if (trip?.on) { LIFT.wake(); trip.turn(() => LIFT.landed()); return; } /* Back in the middle of the way up */ if (glides()) await near('sf', false); newVisit(); halt(); LIFT.wake(); const { game } = LIFT, wrap = $('ow-wrap'), landed = () => LIFT.landed();
  if (!glides()) { wrap.classList.add('dropping'); game.fly(null); LIFT.hide(700); setTimeout(landed, 720); return; }
  sheet = { rim: 1, middle: 1, at: [SF_ENTRY.lat, SF_ENTRY.lon], wide: 1e4 }; drawMap(); wrap.classList.add('dropping'); see(true); tripTo(SF_ENTRY, game.meta).down(game.eye, viewSeen(), (v) => game.fly(v), landed);
}
/** Up from there: the city itself flies out until this map lies over it. */
async function riseHere() {
  const wrap = $('ow-wrap'), sky = skyOf(SF_ENTRY); wrap.classList.add('dropping'); wrap.classList.add('unseen'); sheet = { rim: 0, middle: 0 }; see(true); Object.assign(state, viewUnder(sky)); state.selectedId = 'sf'; if (AREAS) state.area = regionOf(SF_ENTRY); renderTrackList(); LIFT.home = sink;
  askTiles(state, 2); askTiles(state); LIFT.ready(); await LIFT.out; await Promise.race([tilesHere(state, 2), new Promise((ok) => setTimeout(ok, 1500))]); setTimeout(askRegion, 600);
  const there = () => { if (leaving) return; /* already on the way back */ see(false); wrap.classList.add('rising'); wrap.classList.remove('dropping', 'unseen'); setTimeout(() => wrap.classList.remove('rising'), 700); LIFT.up(); show3d(); queueDraw(); onOut(); };
  if (!glides()) { see(false); LIFT.show(500); setTimeout(there, 520); return; }
  LIFT.show(0); tripTo(SF_ENTRY, LIFT.game.meta).up(LIFT.game.eye, sky, (v) => LIFT.game.fly(v), there);
}
/** Grouped, the way up goes on to the circles: a flat map resting over a place would tell where it is. Any other tap or hand on the map comes first. */
const onOut = () => { if (!AREAS) return; const mine = visit, hand = move3d.id; setTimeout(() => { if (mine === visit && hand === move3d.id && !leaving) allRoads(); }, 400); };
/** High above a place, as the way up from it ends: the city or the road is small in the picture, with what lies around it. */
const skyOf = (t) => { const v = viewSeen(viewOf(pointsOf(t))); return { ...v, zoom: v.zoom - (t.id === 'sf' ? 1 : 1.75) }; };
let perch = null; // the place one has just come up from
/** The way down to a place begins where one is, if one sees the place from there; else the map flies over it first. Its ground loads meanwhile and the map moves on towards it, so that nothing stands still.
    -> true: down from the flat map; false: its ground shows already, or it can't be shown. */
async function near(id, ground = true) { // ground: false where the place itself is there already
  if (stage?.on && stage.id === id && !stage.leaving) return false; const t = state.tracks.find((q) => q.id === id); if (!t) return false; if (stage?.on) await new Promise((ok) => leave3d(ok));
  if (state.selectedId !== id) { heading = true; selectTrack(id, { frameMap: false }); heading = false; } const mine = newVisit(), v = viewOf(pointsOf(t)), at = viewSeen(v);
  const w = canvas.clientWidth, h = canvas.clientHeight, f = free(), [x, y] = worldToScreen(at.lat, at.lon, w, h), seen = x > f.x0 && x < f.x1 && y > f.y0 && y < f.y1 && state.zoom > v.zoom - 3 && state.zoom < v.zoom + 3;
  halt(); if (!seen) await new Promise((ok) => { const to = viewUnder({ ...at, zoom: at.zoom - 1 }); flyTo(to, 0, ok); const id = move.id, look = () => { if (move.id !== id) ok(); else if (move.until) requestAnimationFrame(look); }; look(); }); // a hand on the map ends the flight, not the way down
  if (!ground) return true;
  const s = await Promise.race([needStage().then(async (s) => (s && mine === visit && await s.load(t) ? s : null)), creep(at, () => mine === visit)]); if (!s) return false; s.choose(t.id === 'sf' ? null : primaryRoute(t)); return true;
}
/** Slowly nearer to a place, for as long as go() says so; given up after a while -> null. */
const creep = (at, go, late = 12000) => new Promise((ok) => { let was = 0, t = 0; const id = move.id, step = (now) => { const dt = was ? Math.min(60, now - was) : 0; was = now; t += dt; if (!go() || !leaving || t > late) { ok(null); return; } if (id === move.id) zoomAt(state.zoom + CREEP * dt / 1000 * Math.min(1, t / 400), ...worldToScreen(at.lat, at.lon, canvas.clientWidth, canvas.clientHeight)); requestAnimationFrame(step); }; requestAnimationFrame(step); });
function toCity() {
  if (ONE) { if (!leaving) goDown(SF_PAGE, 'sf'); return; }
  if (leaving) return; if (state.selectedId !== 'sf') selectTrack('sf', { frameMap: false }); /* it is still chosen when one comes back */ leaving = true;
  let back = false; try { const u = new URL(document.referrer); back = u.origin === location.origin && u.pathname === new URL('./', location.href).pathname && history.length > 1; } catch { /* opened by itself */ }
  if (back) history.back(); else if (DROPS) { leaving = false; goDown(SF_PAGE, 'sf'); } else location.href = SF_PAGE;
}
if (ONE && !LIFT && history.state?.lift) import('./overworld_lift.js').then((m) => m.onward()).catch(() => {}); // reloaded after coming up from San Francisco
addEventListener('pageshow', (e) => { leaving = false; if (OUTLOOK && e.persisted) renderTrackList(); }); // the weather may have been changed on the road
onNewer(() => { if (leaving || LIFT?.waits) return; NAV.history.replaceState(NAV.history.state, '', `${location.pathname}${location.search}${stage?.on ? `#${state.selectedId}` : ''}`); NAV.location.reload(); }); // back on a map that was left open: today's roads and names
$('ow-back').onclick = (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); toCity(); };

/* two fingers zoom, about the point between them */
const fingers = new Map(); let pinch = null;
const pair = () => { const [p, q] = [...fingers.values()]; return { d: Math.max(20, Math.hypot(p[0] - q[0], p[1] - q[1])), x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 }; };
const lift = (e) => { fingers.delete(e.pointerId); if (!pinch) return false; if (!fingers.size) { const p = pinch; pinch = null; if (p.zoomedIn && !stage?.on) { intoCity(p.x, p.y); intoRoad(); } } canvas.classList.remove('panning'); return true; };
/** Over the hills two fingers also turn the map, and moved up or down together they tip it. Once a picture, as each finger tells of its way by itself. */
function twoFingers() {
  if (pinch.soon) return; pinch.soon = true; const mine = pinch; requestAnimationFrame(() => {
    mine.soon = false; if (pinch !== mine || fingers.size < 2 || !relief?.on) return; const at = [...fingers.values()].slice(0, 2).map((q) => [...q]), was = pinch.at || pinch.from, angle = ([a, b]) => Math.atan2(b[1] - a[1], b[0] - a[0]), by = Math.atan2(Math.sin(angle(at) - angle(was)), Math.cos(angle(at) - angle(was))), p = pair();
    const [u, v] = [0, 1].map((k) => at[k][1] - was[k][1]), side = Math.max(...[0, 1].map((k) => Math.abs(at[k][0] - was[k][0]))), tips = u * v > 0 && Math.min(Math.abs(u), Math.abs(v)) > Math.max(0.35 * Math.max(Math.abs(u), Math.abs(v)), side) && Math.abs(Math.sin(angle(at))) < 0.6; // side by side, both the same way
    if (tips) relief.turn(0, (u + v) / 2 * 0.006); else { const to = relief.hold(pinch.x, pinch.y); state.zoom = clamp(state.zoom + Math.log2(p.d / pinch.d), 2, 17); relief.turn(-by, 0); shiftBy(to(p.x, p.y)); shiftBy(to(p.x, p.y)); } Object.assign(pinch, p, { at }); queueDraw();
  });
}
canvas.addEventListener('pointercancel', (e) => { lift(e); drag = dragPin = null; });

canvas.addEventListener('pointerdown', (e) => {
  /* a finger that stops the map does not choose the road under it */
  const caught = move.until > 0 || !!stage?.leaving; halt(); move3d.id++; canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch') fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) { drag = dragPin = null; pinch = { ...pair(), zoomedIn: false, from: [...fingers.values()].map((q) => [...q]) }; }
  if (pinch) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const hitPin = hitActivePin(e.clientX, e.clientY, w, h);
  if (hitPin) {
    dragPin = hitPin;
    canvas.classList.add('panning');
    queueDraw();
    return;
  }
  drag = { x: e.clientX, y: e.clientY, lat: state.lat, lon: state.lon, moved: false, caught, to: relief?.on ? relief.hold(e.clientX, e.clientY) : null };
  canvas.classList.add('panning');
});
canvas.addEventListener('pointermove', (e) => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch) {
    if (fingers.size < 2 || pinch.done || stage?.leaving) return;
    if (stage?.on) { const p = pair(); stage.push(p.x - pinch.x, p.y - pinch.y); zoom3d(Math.log2(p.d / pinch.d)); Object.assign(pinch, p); pinch.done = stage.leaving || !stage.on; return; } // on its way back to the flat map: the fingers have done their part
    if (relief?.on) { twoFingers(); return; }
    const p = pair(), z = state.zoom + Math.log2(p.d / pinch.d), [la, lo] = screenToLatLon(pinch.x, pinch.y, canvas.clientWidth, canvas.clientHeight);
    pinch.zoomedIn = p.d > pinch.d || (p.d === pinch.d && pinch.zoomedIn);
    state.zoom = clamp(z, 2, 17); // the place that was between the fingers stays between them
    state.lon = clamp(x2lon(lon2x(lo, state.zoom) - (p.x - canvas.clientWidth / 2), state.zoom), -179.9, 179.9);
    state.lat = clamp(y2lat(lat2y(la, state.zoom) - (p.y - canvas.clientHeight / 2), state.zoom), -84, 84);
    if (pinch.zoomedIn && inward(p.x, p.y)) { pinch.done = true; pinch.zoomedIn = false; return; }
    Object.assign(pinch, p); queueDraw(); return;
  }
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const [la, lo] = screenToLatLon(e.clientX, e.clientY, w, h);
  if (state.tab === 'drop') $('ow-coords').textContent = `${la.toFixed(4)}, ${lo.toFixed(4)} · z${state.zoom.toFixed(1)}`;
  if (dragPin && paned()) { state.level.move(dragPin, la, lo); return; }
  if (dragPin) {
    state[dragPin] = [clamp(la, -84, 84), clamp(lo, -179.9, 179.9)];
    $(dragPin === 'start' ? 'pin-start' : 'pin-end').textContent = `${la.toFixed(4)}, ${lo.toFixed(4)}`;
    queueDraw();
    return;
  }
  if (!drag) {
    if (hitActivePin(e.clientX, e.clientY, w, h)) canvas.style.cursor = 'grab';
    else if (tapped(e.clientX, e.clientY) || hitTestTrack(e.clientX, e.clientY, w, h)) canvas.style.cursor = 'pointer';
    else canvas.style.cursor = '';
    return;
  }
  if (stage?.on) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= 4) return; if (stage.leaving) return;
    if (!drag.moved) { drag.moved = true; newVisit(); } else if (e.shiftKey || e.buttons & 2) stage.push(e.clientX - drag.x, e.clientY - drag.y); else stage.turn(e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX; drag.y = e.clientY; return;
  }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 4) drag.moved = true;
  if (!drag.moved) return;
  if (drag.to) { if (e.shiftKey || e.ctrlKey || e.buttons & 2) { relief.turn(-dx * 0.006, dy * 0.005); drag = { ...drag, x: e.clientX, y: e.clientY, to: relief.hold(e.clientX, e.clientY) }; } else shiftBy(drag.to(e.clientX, e.clientY)); queueDraw(); return; }
  const z = state.zoom;
  state.lon = clamp(x2lon(lon2x(drag.lon, z) - dx, z), -179.9, 179.9);
  state.lat = clamp(y2lat(lat2y(drag.lat, z) - dy, z), -84, 84);
  queueDraw();
});
canvas.addEventListener('pointerup', (e) => {
  if (lift(e)) return;
  canvas.classList.remove('panning');
  if (dragPin && paned()) { const key = dragPin; dragPin = null; state.level.drop(key); return; }
  if (dragPin) {
    dragPin = null;
    previewDrop();
    return;
  }
  if (!drag) return;
  const moved = drag.moved || drag.caught;
  drag = null;
  if (!moved && !(relief?.on && (e.button === 2 || e.ctrlKey))) tapAt(e.clientX, e.clientY); // over the hills the right button only turns
});
/** What a tap on the map does. near: how far from a name it may be (px). */
function tapAt(x, y, near = 10) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const [la, lo] = screenToLatLon(x, y, w, h);
  if (state.tab === 'drop') {
    if (!state.start || (state.start && state.end)) {
      state.start = [la, lo];
      state.end = null;
    } else {
      state.end = [la, lo];
    }
    previewDrop();
    return;
  }
  if (paned()) { state.level?.tap(la, lo); return; }
  const name = tapped(x, y, near); if (name) { if (!stage?.leaving) name.act(); return; }
  const stop = hitStop(x, y, w, h); if (stop) { takeStop(stop); return; }
  if (stage?.on) { if (!stage.leaving) stage.whole(!glides()); return; } // a tap ends the flight and shows all of the road
  const hit = hitTestTrack(x, y, w, h);
  if (hit) selectTrack(hit.id, { frameMap: true });
}
{ const own = deskButtons('ow-pill'); if (own.length) { const d = document.createElement('div'); d.id = 'ow-desk'; d.append(...own); $('ow-top').append(d); } } // in the program for the computer only (desk.js)
/* with a controller (ui/padnav.js): the left stick moves the map, A takes what is under the mark in its middle, and the cross leads into the list */
whenPad(window, () => Promise.resolve().then(() => {
  const wrap = $('ow-wrap'), mid = () => { const f = free(); return [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2]; }, start = () => $('ow-list').querySelector('.ow-card.sel a.primary'), hand = () => { stayUp(); if (move.until || move.zoom !== null) halt(); move3d.id++; };
  padNav(window).layer({
    el: wrap, open: () => !leaving && !wrap.classList.contains('dropping') && !wrap.classList.contains('unseen'), items: '.ow-card:not(.sel), .ow-card.sel .ow-card-mini', ordered: true, zones: ['.ow-tabs', '.ow-list', '.ow-pane', '#ow-back', '.ow-search', '.ow-layers', '#ow-in3d', '#ow-desk', '#ow-zoom'], first: AREAS ? '.ow-first' : '.ow-card.sel a.primary', lift: 26, again: start,
    map: {
      what: 'Choose', on: () => !stage?.leaving, mid, pick: (x, y) => tapAt(x, y, 44),
      pan(x, y) { hand(); if (stage?.on) { stage.push(-x, -y); return; } const z = state.zoom; state.lon = clamp(x2lon(lon2x(state.lon, z) + x, z), -179.9, 179.9); state.lat = clamp(y2lat(lat2y(state.lat, z) + y, z), -84, 84); queueDraw(); },
      turn(x, y) { if (stage?.on) { move3d.id++; stage.turn(-x, y); } }, zoom(d) { const [x, y] = mid(); canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -d * 260, clientX: x, clientY: y, cancelable: true })); },
    },
    back: () => { if (stage?.on) allRoads(); else if (state.tab !== 'tracks') setTab('tracks'); else if (adrift()) allRoads(); },
    keys: { X: ['Start skating', () => start()?.click(), () => !!start()], Y: ['San Francisco', () => $('ow-back').click(), () => !$('ow-back').hidden] },
  });
}).catch((e) => console.warn('no controller on the map', e)));
canvas.addEventListener('contextmenu', (e) => { if (stage?.on || relief?.on) e.preventDefault(); });
$('ow-north').onclick = () => { relief?.north(); queueDraw(); };
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const d = clamp(-e.deltaY * (e.deltaMode ? 33 : 1) * 0.0065, -0.65, 0.65), { clientX: x, clientY: y } = e; // a notch of a wheel, or the small steps of a touchpad
  if (ONE && leaving) { if (d < 0 && going && !sheet && !stage?.sheet) { stayUp(); halt(); } return; } // on the way down to a place; outward again calls it off while its page is not there yet
  if (stage?.on) { zoom3d(d); return; }
  move3d.id++; zoomBy(d, x, y, d > 0 ? () => { intoCity(x, y); intoRoad(); } : null);
}, { passive: false });

let shown = null, turn = null, lying = innerWidth > innerHeight; // the flat view as it was last drawn: { lat, lon, zoom, w, h, f: free() }; turn: the view before the last turn, and what was made of it
/** A phone that is turned shows the same land as before. */
function turned() {
  if (lying === innerWidth > innerHeight) return; lying = !lying; if (!shown || stage?.on) return;
  halt(); const { zoom: z, w, h, f } = shown, cx = lon2x(shown.lon, z), cy = lat2y(shown.lat, z), at = (x, y) => [y2lat(cy + y - h / 2, z), x2lon(cx + x - w / 2, z)], v = viewOf([at(f.x0, f.y0), at(f.x1, f.y1)]);
  before = null; const was = { lat: shown.lat, lon: shown.lon, zoom: z }, to = turn && ['lat', 'lon', 'zoom'].every((k) => Math.abs(turn.to[k] - shown[k]) < 1e-6) ? turn.was : { ...v, zoom: Math.min(z + 1, v.zoom) }; Object.assign(state, to); turn = { was, to }; // turned back untouched: just as it was
}
window.addEventListener('resize', () => { turned(); if (split !== null) setSplit(split); queueDraw(); });

// @sec: the line between the map and the list
/* On a phone the list is below the map and the line goes up and down; elsewhere the list is beside it and the line goes left and right. split = the share of the window that the list has, null as it comes. */
let split = null, before = null; const grip = $('ow-grip');
const room = () => (phone() ? { least: 92, all: innerHeight - headBottom(), now: $('ow-panel').offsetHeight } : { least: 340, all: innerWidth - 28, now: $('ow-panel').offsetWidth });
const headBottom = () => Math.round($('ow-search-form').getBoundingClientRect().bottom + 6);
/** Give the list `px` of the window: the least leaves one line with the chosen road, the most covers the map. */
function setSplit(share) {
  const { least, all } = room(), px = clamp(share * all, least, all), root = document.documentElement; split = share === null ? null : px / all;
  const small = split !== null && px < least + 24, full = split !== null && px > all - 24; $('ow-wrap').classList.toggle('peek', small); $('ow-wrap').classList.toggle('list-full', full); $('ow-wrap').classList.toggle('sized', split !== null);
  if (split === null) root.style.removeProperty('--ow-size'); else root.style.setProperty('--ow-size', `${Math.round(px)}px`);
  grip.setAttribute('aria-orientation', phone() ? 'horizontal' : 'vertical'); grip.setAttribute('aria-valuenow', Math.round(100 * (split === null ? room().now / all : split))); grip.setAttribute('aria-valuetext', full ? 'List only' : small ? 'Map only' : 'Map and list'); follow();
}
/** The map under the line keeps its middle in the middle. */
function follow() { const f = free(), at = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2]; if (before && !stage?.on && !move.until) { const z = state.zoom; state.lon = clamp(x2lon(lon2x(state.lon, z) - (at[0] - before[0]), z), -179.9, 179.9); state.lat = clamp(y2lat(lat2y(state.lat, z) - (at[1] - before[1]), z), -84, 84); } before = at; drawMap(); }
/** Someone wants to go somewhere: a list that covers the map makes room for it. */
function showMap() { if ($('ow-wrap').classList.contains('list-full')) setSplit(null); }
let pull = null, pulled = -1e9; // pulled: when the last pull ended
grip.addEventListener('pointerdown', (e) => { grip.setPointerCapture(e.pointerId); const { now, all } = room(); before = null; follow(); pull = { from: phone() ? -e.clientY : e.clientX, now, all, at: performance.now(), last: phone() ? -e.clientY : e.clientX, speed: 0, moved: false }; });
grip.addEventListener('pointermove', (e) => {
  if (!pull) return; const p = phone() ? -e.clientY : e.clientX, t = performance.now(); if (Math.abs(p - pull.from) > 4) pull.moved = true; if (!pull.moved) return;
  pull.speed = 0.6 * pull.speed + 0.4 * (p - pull.last) / Math.max(1, t - pull.at); pull.last = p; pull.at = t; setSplit((pull.now + p - pull.from) / pull.all);
});
const letGo = () => {
  if (!pull) return; const p = pull; pull = null; if (!p.moved) return; pulled = performance.now(); const quick = performance.now() - p.at < 80 && Math.abs(p.speed) > 0.7 ? Math.sign(p.speed) : 0; // a flick goes all the way
  if (quick) setSplit(quick > 0 ? 1 : 0); else if (split < 0.24 && phone()) setSplit(0); else if (split > 0.86) setSplit(1);
};
grip.addEventListener('pointerup', letGo); grip.addEventListener('pointercancel', () => { pull = null; });
/** A tap on it goes to the map alone, and from either end back to both. */
const gripTap = () => { before = null; follow(); setSplit(split !== null && ($('ow-wrap').classList.contains('peek') || $('ow-wrap').classList.contains('list-full')) ? null : 0); };
grip.addEventListener('click', () => gripTap()); // not at pointerup: the click after it would land on what the list then shows there
addEventListener('click', (e) => { if (performance.now() - pulled < 80) { e.preventDefault(); e.stopPropagation(); } }, true); // nor does the end of a pull press anything
grip.addEventListener('keydown', (e) => {
  const more = phone() ? 'ArrowUp' : 'ArrowRight', less = phone() ? 'ArrowDown' : 'ArrowLeft', { now, all } = room(), to = { [more]: now / all + 0.08, [less]: now / all - 0.08, Home: 0, End: 1 }[e.key];
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); gripTap(); } else if (to !== undefined) { e.preventDefault(); before = null; follow(); setSplit(clamp(to, 0, 1)); }
});
let wasPhone = null; const layout = () => { if (wasPhone !== null && wasPhone !== phone()) setSplit(null); wasPhone = phone(); before = null; follow(); }; matchMedia('(max-width: 720px)').addEventListener('change', layout);
/** All the roads from above: grouped, the circles. */
const overview = () => (AREAS ? regionView() : viewOf([...SF_ENTRY.areaBounds, ...nearCity().flatMap((t) => [t.start_ll, t.end_ll]).filter(Boolean)]));
/** The view that shows San Francisco and the levels near it, and from the city a glide out to it, so the two maps feel like one. */
const nearCity = () => state.tracks.filter((t) => t.id !== 'sf' && Math.hypot(t.lat - SF_ENTRY.lat, t.lon - SF_ENTRY.lon) < 4);
function arrive() {
  const fromCity = new URLSearchParams(location.search).get('from') === 'sf';
  selectTrack(fromCity ? 'sf' : state.selectedId, { frameMap: false }); // where one was stays chosen
  const to = overview();
  if (!fromCity) { Object.assign(state, to); queueDraw(); return; }
  Object.assign(state, viewOf(SF_ENTRY.areaBounds)); queueDraw(); flyTo(to, 350);
}
document.getElementById('ow-back').href = SF_PAGE;
const asked = location.hash.slice(1), managed = new URLSearchParams(location.search).get('manage'); // managed: straight to a level in George's tool; ids are plain letters, digits and dashes
loadCatalog().then(() => { if (ASK) askRoads(); else if (LIFT) riseHere().catch(LIFT.failed); else if (managed && state.localApi && state.tracks.some((t) => t.id === managed)) openLevel(managed); else if (state.tracks.some((t) => t.id === asked)) selectTrack(asked, { how: 'cut' }); else arrive(); if (!LIFT?.waits) setTimeout(askRegion, 600); if (BUILDS && !ASK && !spared()) setTimeout(() => { for (const f of ['flyover', 'build']) import(`./overworld_${f}.js`).catch(() => {}); }, 1200); }); // what every place needs is here before the first one is chosen
keepRows($('ow-panel'));
new ResizeObserver(() => { const s = document.documentElement.style, p = $('ow-panel'); s.setProperty('--ow-panel', `${p.offsetHeight}px`); s.setProperty('--ow-side', `${p.offsetWidth}px`); follow(); }).observe($('ow-panel')); // what stands on the panel moves with it
layout();
window.__overworld = { ahead, get relief() { return relief; }, get drop() { return drop; }, get stage() { return stage; }, setSplit, state, setTab, previewDrop, selectTrack, openLevel, worldToScreen };
window.__ready = true;
