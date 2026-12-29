/* Death Fog Overworld: interactive global map for choosing worlds, flying over 3D previews, and dropping custom roads. What George manages a level with is overworld_level.js, on his own computer only.
   Self-contained Web Mercator canvas + OSRM road/name snapping + Open-Meteo elevation gravity check + live Three.js flyover. */
import { ICON_SKATER } from './icons.js';
import {
  SF_ENTRY,
  analyzeElevationProfile,
  buildCommand,
  buildPlayUrl, buildViewUrl,
  mergeCatalogs,
  pointToPolylineDist,
  readOverworldConfig,
  smartRoadName,
  trackSpec,
} from './game/tracks/registry.js';
import { choices } from './game/world/runs.js';
import { flight } from './overworld_fly.js';
import { createFlyoverStage } from './overworld_flyover.js';
import { onNewer } from './fresh.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* Background maps: The National Map of the US Geological Survey, which may be used freely and needs no key. It covers the United States; elsewhere the grid shows. Dark is its relief in the night blue of the city map with its water on top. */
const USGS = (name) => (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/${name}/MapServer/tile/${z}/${y}/${x}`;
const LAYERS = { dark: [USGS('USGSShadedReliefOnly'), USGS('USGSHydroCached')], aerial: [USGS('USGSImageryOnly')], topo: [USGS('USGSTopo')] }, MAX_TILE_Z = 16;
/* Building roads needs a build server: the one of tools/preview.py on this computer, or a deployed one. Without it "New road" is left out. "Manage" is on this computer only. */
const BETA = !['0', null].includes(new URLSearchParams(location.search).get('beta')), SIM2 = !(new URLSearchParams(location.search).get('feat') || '').split(',').includes('-sim2'), SF_PAGE = buildPlayUrl(null, { beta: BETA, sim2: SIM2 }); // the city this page came from
const HOME = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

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

const state = {
  lat: 36.2,
  lon: -120.2,
  zoom: 6.2,
  layer: 'dark',
  tab: 'tracks',
  tracks: [SF_ENTRY],
  selectedId: 'mt-hamilton',
  selectedRouteId: {},
  level: null, // the level that is being managed (overworld_level.js)
  userNamed: false,
  start: null,
  end: null,
  routeCoords: null,
  profile: null,
  inUsgs: false,
  cfg: HOME ? readOverworldConfig(location.search, (() => { try { return localStorage; } catch { return null; } })()) : readOverworldConfig(), // on the site an address cannot bring its own server
  localApi: false,
};

const canvas = $('ow-map');
const ctx = canvas.getContext('2d');
const tileCache = new Map();
const flyover = createFlyoverStage();
let drawQueued = false;
let drag = null;
let dragPin = null;

function queueDraw() {
  if (drawQueued) return;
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
  const sheet = () => { const c = document.createElement('canvas'); c.width = c.height = TILE; return [c, c.getContext('2d')]; };
  const [out, g] = sheet(), [wet, w] = sheet();
  g.fillStyle = '#26365a'; g.fillRect(0, 0, TILE, TILE);
  if (relief) { g.globalCompositeOperation = 'multiply'; g.drawImage(relief, 0, 0, TILE, TILE); g.globalCompositeOperation = 'source-over'; }
  if (water) {
    w.drawImage(water, 0, 0, TILE, TILE); w.globalCompositeOperation = 'source-atop'; w.fillStyle = '#0a1122'; w.fillRect(0, 0, TILE, TILE);
    g.drawImage(wet, 0, 0);
  }
  return out;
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
  if (cached || !ask) return cached || { ok: false };
  for (const old of tileCache.keys()) { if (tileCache.size <= 640) break; tileCache.delete(old); } // the oldest first
  const entry = { img: null, ok: false };
  Promise.all(LAYERS[layer].map((at) => loadTile(at(z, wx, y)))).then((all) => {
    entry.img = layer === 'dark' ? darkTile(all) : all[0];
    entry.ok = !!entry.img;
    if (entry.ok) queueDraw(); else setTimeout(() => { if (tileCache.get(key) === entry) { tileCache.delete(key); queueDraw(); } }, 15000); // asked for again, for when the signal was gone
  });
  tileCache.set(key, entry);
  return entry;
}

/** Ask for the tiles of a view before it shows, `coarser` levels below its own. */
function askTiles(v, coarser = 0) {
  const z = clamp(Math.round(v.zoom) - coarser, 2, MAX_TILE_Z), px = TILE * 2 ** (v.zoom - z), cx = lon2x(v.lon, v.zoom), cy = lat2y(v.lat, v.zoom), w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  for (let y = Math.floor((cy - h / 2) / px); y <= Math.floor((cy + h / 2) / px); y++) for (let x = Math.floor((cx - w / 2) / px); x <= Math.floor((cx + w / 2) / px); x++) getTile(state.layer, z, x, y);
}

function worldToScreen(lat, lon, w, h) {
  const z = state.zoom;
  const cx = lon2x(state.lon, z), cy = lat2y(state.lat, z);
  return [w / 2 + (lon2x(lon, z) - cx), h / 2 + (lat2y(lat, z) - cy)];
}

function screenToLatLon(sx, sy, w, h) {
  const z = state.zoom;
  const cx = lon2x(state.lon, z), cy = lat2y(state.lat, z);
  return [y2lat(cy + (sy - h / 2), z), x2lon(cx + (sx - w / 2), z)];
}

/* A device that asks for no animations gets a map that jumps, and a button to have it glide all the same. George's own tool glides from the start */
const calm = matchMedia('(prefers-reduced-motion: reduce)'), GLIDE = 'overworld-glide';
let glide = null; try { glide = localStorage.getItem(GLIDE); } catch { /* not kept */ }
const glides = () => !calm.matches || (glide ? glide === 'on' : state.localApi);
function showGlide() { const b = $('ow-glide'); b.hidden = !calm.matches; b.classList.toggle('on', glides()); b.setAttribute('aria-pressed', glides()); }
$('ow-glide').onclick = () => { glide = glides() ? 'off' : 'on'; try { localStorage.setItem(GLIDE, glide); } catch { /* not kept */ } showGlide(); };
calm.addEventListener('change', showGlide);
const move = { id: 0, zoom: null, until: 0 }; // id: a new move ends the one before; zoom: where the wheel or a button is zooming to; until: when a flight is over (ms)
const halt = () => { move.id++; move.zoom = null; if (move.until) { move.until = 0; queueDraw(); } };
/** Go to a view: out, across and in, or at once for whoever wants no motion. A hand on the map ends it. */
function flyTo(to, wait = 0) {
  halt(); const mine = move.id, f = flight({ lat: state.lat, lon: state.lon, zoom: state.zoom }, to, canvas.clientWidth || innerWidth);
  if (!glides() || !f.ms) { Object.assign(state, to); queueDraw(); return; }
  for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) askTiles(f.at(t), 2); askTiles(to, 2); askTiles(to);
  const t0 = performance.now() + wait; move.until = t0 + f.ms; const step = (t) => { if (mine !== move.id) return; const over = t >= t0 + f.ms; if (over) move.until = 0; Object.assign(state, f.at((t - t0) / f.ms)); drawMap(); if (!over) requestAnimationFrame(step); }; requestAnimationFrame(step);
}
/** Zoom by some steps with the place under (px, py) staying there; more steps on the way are added to it. then() at the end. */
function zoomBy(d, px, py, then) {
  const to = clamp((move.zoom ?? state.zoom) + d, 2, 17); halt(); const mine = move.id; if (!glides()) { zoomAt(to, px, py); then?.(); return; }
  move.zoom = to; let last = performance.now(); const step = (t) => {
    if (mine !== move.id) return; const left = to - state.zoom, done = Math.abs(left) < 0.004; zoomAt(done ? to : state.zoom + left * (1 - Math.exp(-Math.max(0, t - last) / 70)), px, py); last = t;
    if (done) { move.zoom = null; then?.(); } else requestAnimationFrame(step);
  }; requestAnimationFrame(step);
}

/** Go to where all the points show. */
const fitPoints = (points) => { const v = viewOf(points); if (v) flyTo(v); };
/** The view that shows all the points, clear of the desktop left panel or mobile bottom sheet. */
function viewOf(points) {
  if (!points || !points.length) return null;
  const lats = points.map((p) => p[0]), lons = points.map((p) => p[1]);
  const la0 = Math.min(...lats), la1 = Math.max(...lats), lo0 = Math.min(...lons), lo1 = Math.max(...lons);
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  const mobile = w <= 720;
  const padL = mobile ? 40 : $('ow-panel').offsetWidth + 44, padR = 60, padT = mobile ? 130 : 90, padB = mobile ? $('ow-panel').offsetHeight + 40 : 60;
  const availW = Math.max(180, w - padL - padR), availH = Math.max(140, h - padT - padB);

  let bestZ = 12.5;
  if (la1 - la0 > 1e-4 || lo1 - lo0 > 1e-4) {
    for (let z = 15; z >= 4; z -= 0.25) {
      const dx = Math.abs(lon2x(lo1, z) - lon2x(lo0, z));
      const dy = Math.abs(lat2y(la0, z) - lat2y(la1, z));
      if (dx <= availW * 0.72 && dy <= availH * 0.72) { bestZ = z; break; }
    }
  }
  const zoom = clamp(bestZ, 4, 15);
  const midLat = (la0 + la1) / 2, midLon = (lo0 + lo1) / 2;
  const shiftX = (padL - padR) / 2, shiftY = (padT - padB) / 2;
  return { zoom, lon: clamp(x2lon(lon2x(midLon, zoom) - shiftX, zoom), -179.9, 179.9), lat: clamp(y2lat(lat2y(midLat, zoom) - shiftY, zoom), -84, 84) };
}

const LABEL_FONT = '600 15px "Barlow Semi Condensed", "Arial Narrow", system-ui, sans-serif';
let pins = []; // the places of this frame; drawLabels() names them once all stand

/** A place as the city map writes it: a small square in its own colour; its name follows in drawLabels(). */
function drawPin(x, y, color, label, r = 5, showLabel = true, gap = r + 8) {
  ctx.fillStyle = 'rgba(9, 15, 30, .85)'; ctx.fillRect(x - r - 2, y - r - 2, 2 * r + 4, 2 * r + 4);
  ctx.fillStyle = color; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  pins.push({ x, y, r, gap, label: showLabel ? label : '' });
}

/** The names in white with a thin line under them, the chosen road's first (it is drawn last). A name goes right of its square, else left, and stays away where it would cover another. */
function drawLabels() {
  const W = canvas.clientWidth, H = canvas.clientHeight, taken = pins.map((p) => ({ p, x0: p.x - p.r, x1: p.x + p.r, y0: p.y - p.r, y1: p.y + p.r })), list = $('ow-panel').getBoundingClientRect();
  taken.push({ x0: list.left, x1: list.right, y0: list.top, y1: list.bottom }); // no name behind the list
  ctx.save(); ctx.font = LABEL_FONT; ctx.shadowColor = 'rgba(9, 15, 30, .95)'; ctx.shadowBlur = 6; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
  for (const p of [...pins].reverse()) {
    if (!p.label || p.x < 0 || p.x > W || p.y < 0 || p.y > H) continue;
    const wide = ctx.measureText(p.label).width, box = (left) => ({ x0: left, x1: left + wide, y0: p.y - 9, y1: p.y + 12 });
    const at = [p.x + p.gap, p.x - p.gap - wide].map(box).find((b) => b.x0 >= 4 && b.x1 <= W - 4 && !taken.some((t) => t.p !== p && t.x0 < b.x1 + 4 && t.x1 > b.x0 - 4 && t.y0 < b.y1 && t.y1 > b.y0));
    if (!at) continue;
    ctx.fillText(p.label, at.x0, p.y - 1); ctx.fillText(p.label, at.x0, p.y - 1); ctx.fillRect(at.x0, p.y + 10, wide, 1.5); taken.push(at);
  }
  ctx.restore(); pins = [];
}

function drawAreaCircle(cx, cy, rad, { sel, label, dotColor }) {
  if (sel) { ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255, 255, 255, .84)'; ctx.stroke(); ctx.restore(); }
  drawPin(cx, cy, dotColor, label, 5, true, sel ? Math.min(rad, 40) + 7 : 13);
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
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#090f1e';
  ctx.fillRect(0, 0, w, h);

  const tz = clamp(Math.round(state.zoom), 2, MAX_TILE_Z);
  const scale = Math.pow(2, state.zoom - tz);
  const tilePx = TILE * scale;
  const cx = lon2x(state.lon, state.zoom), cy = lat2y(state.lat, state.zoom);
  const xStart = Math.floor((cx - w / 2) / tilePx), xEnd = Math.floor((cx + w / 2) / tilePx);
  const yStart = Math.floor((cy - h / 2) / tilePx), yEnd = Math.floor((cy + h / 2) / tilePx);
  const flying = performance.now() < move.until; // what only passes by is not asked for: flyTo has asked for what the way needs
  let anyTile = false;
  for (let ty = yStart; ty <= yEnd; ty++) {
    for (let tx = xStart; tx <= xEnd; tx++) {
      const t = getTile(state.layer, tz, tx, ty, !flying);
      const sx = w / 2 + tx * tilePx - cx;
      const sy = h / 2 + ty * tilePx - cy;
      if (t && t.ok) {
        ctx.drawImage(t.img, sx, sy, tilePx + 0.6, tilePx + 0.6);
        anyTile = true;
      } else if (t && standIn(state.layer, tz, tx, ty, sx, sy, tilePx)) anyTile = true;
    }
  }
  if (!anyTile) {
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
  const MERGE_PX = 48;
  const ordered = [...state.tracks].sort((a, b) => (a.id === state.selectedId) - (b.id === state.selectedId));
  for (const t of ordered) {
    if (state.tab === 'level' && t.id === state.level?.id) continue;
    const sel = t.id === state.selectedId && state.tab === 'tracks';
    const g = trackScreenGeometry(t, w, h);
    const shortTitle = t.name.replace(/\s*\(.*?\)\s*$/, '');

    if (g.isArea) {
      drawAreaCircle(g.cx, g.cy, g.rad, {
        sel,
        label: 'San Francisco',
        dotColor: '#f2c230',
      });
      continue;
    }

    if (g.spanPx < MERGE_PX) {
      drawAreaCircle(g.cx, g.cy, g.rad, {
        sel,
        label: shortTitle,
        dotColor: '#5ef2ff',
      });
      continue;
    }

    if (g.pts.length > 1) {
      ctx.save();
      ctx.strokeStyle = sel ? '#5ef2ff' : 'rgba(94, 242, 255, 0.55)';
      ctx.lineWidth = sel ? 4.5 : 2.5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      g.pts.forEach(([sx, sy], i) => {
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      ctx.restore();
    }
    const stops = sel && stopsOf(t); if (stops) for (const q of [...stops].sort((a, b) => !!a.on - !!b.on)) { const [x, y] = worldToScreen(...q.at, w, h); drawPin(x, y, q.on === 'from' ? '#5ef2ff' : q.on === 'to' ? '#f2c230' : '#ffffff', q.name, q.on ? 7 : 5.5, true); }
    if (!stops && g.sScreen) {
      drawPin(g.sScreen[0], g.sScreen[1], '#5ef2ff', sel ? 'Start' : shortTitle, sel ? 7 : 5.5, true);
    }
    if (!stops && g.eScreen && (!g.sScreen || Math.hypot(g.eScreen[0] - g.sScreen[0], g.eScreen[1] - g.sScreen[1]) >= 20)) {
      drawPin(g.eScreen[0], g.eScreen[1], '#f2c230', sel ? 'Finish' : '', sel ? 6.5 : 4.5, sel);
    }
  }

  if (state.tab === 'level') state.level?.draw(ctx, w, h, drawPin);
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
  drawLabels();
}

// @sec: Track catalog loading & focused card rendering
function primaryRoute(t) {
  const routes = t.routes || [];
  if (!routes.length) return null;
  const chosenId = state.selectedRouteId[t.id];
  return (chosenId && routes.find((r) => r.id === chosenId))
    || routes.reduce((a, b) => ((b.drop || 0) > (a.drop || 0) ? b : a), routes[0]);
}

function previewUrl(t) {
  if (!t.preview) return '';
  if (t.id === 'sf') return `game/tracks/${t.preview}`;
  return `${t.baseUrl || `game/tracks/${t.id}/`}${t.preview}`;
}

const canBuild = () => state.localApi || !!state.cfg.builderUrl;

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
  $('tab-drop').hidden = !canBuild(); $('ow-tabs').hidden = !canBuild(); // one list alone needs no tabs
  showGlide(); if (state.localApi) askBatch();
  if (state.cfg.r2CatalogUrl) {
    try {
      const r = await fetch(state.cfg.r2CatalogUrl, { cache: 'no-store' });
      if (r.ok) remoteCat = await r.json();
    } catch { /* ignore */ }
  }
  const merged = mergeCatalogs(localCat, apiCat, remoteCat);
  state.tracks = [SF_ENTRY, ...merged.filter((t) => t.id !== 'sf')];
  if (!state.tracks.some((t) => t.id === state.selectedId)) state.selectedId = state.tracks[0]?.id || 'sf';
  renderTrackList();
  queueDraw();
}

/** The whole region of the roads, coarse: a few tiles, so that no flight passes over an empty map. */
function askRegion() { const v = viewOf(state.tracks.flatMap((t) => pointsOf(t).slice(0, 1))); if (v) { askTiles(v); askTiles(v, 2); } }
const pointsOf = (t) => (t.id === 'sf' && Array.isArray(t.areaBounds)
  ? t.areaBounds
  : (t.path_ll && t.path_ll.length ? t.path_ll : (t.start_ll ? [t.start_ll, ...(t.end_ll ? [t.end_ll] : [])] : [[t.lat, t.lon]]))).filter((p) => p && Number.isFinite(p[0]));

function selectTrack(trackId, { frameMap = true } = {}) {
  state.selectedId = trackId;
  const t = state.tracks.find((x) => x.id === trackId);
  if (t && frameMap) {
    fitPoints(pointsOf(t));
  }
  renderTrackList();
  queueDraw();
}

function renderTrackList() {
  const box = $('ow-list');
  flyover.stop();
  box.innerHTML = '';
  let activeStageEl = null;
  let activeTrack = null;

  for (const t of state.tracks) {
    const sel = t.id === state.selectedId;
    const card = document.createElement('div');
    card.className = `ow-card${sel ? ' sel' : ''}`;
    card.dataset.trackId = t.id;
    const r = t.id === 'sf' ? null : primaryRoute(t);
    const summary = r ? `${(r.length / 1609.344).toFixed(1)} mi · ${Math.round((r.drop || 0) * 3.28084).toLocaleString('en-US')} ft drop` : 'The whole city, live'; // as the list of runs says it
    const thumb = previewUrl(t);

    const headHtml = `<div class="ow-card-mini">
      ${thumb ? `<img class="ow-thumb" src="${esc(thumb)}" alt="" loading="lazy">` : '<div class="ow-thumb" aria-hidden="true"></div>'}
      <div class="ow-card-body">
        <div class="ow-card-head"><h3>${esc(t.name)}</h3></div>
        <div class="ow-meta">${esc(summary)}</div>
      </div>
    </div>`;

    if (!sel) {
      card.innerHTML = headHtml;
      card.onclick = () => selectTrack(t.id, { frameMap: true });
      box.appendChild(card);
      continue;
    }

    const playHref = t.id === 'sf'
      ? SF_PAGE
      : buildPlayUrl(t, { routeId: r?.id || '', beta: BETA, sim2: SIM2 });
    const ways = r && choices(t.routes, r), pick = (k, label, all, sel) => (all.length > 1 ? `<label class="ow-field"><span>${label}</span><select class="ow-route-pick" data-pick="${k}">${all.map((q) => `<option value="${esc(q.run.id)}"${q.id === sel ? ' selected' : ''}>${esc(q.name)}</option>`).join('')}</select></label>` : '');

    card.innerHTML = `${headHtml}
      <div class="ow-stage-wrap">
        ${thumb ? `<img class="ow-stage-img" src="${esc(thumb)}" alt="${esc(t.name)} preview">` : ''}
        <div class="ow-stage-fly"></div>
      </div>
      <div class="ow-card-foot">
        ${ways && t.routes.filter((q) => !q.of).length > 1 ? pick('road', 'Road', t.routes.filter((q) => !q.of).map((q) => ({ id: q.id, name: q.name, run: q })), r.of || r.id) : ''}${ways ? pick('from', 'Drop in at', ways.starts, ways.from) + pick('to', 'Ride down to', ways.ends, ways.to) : ''}
        <div class="ow-card-actions">
          <a class="ow-btn primary" href="${esc(playHref)}">${ICON_SKATER}${t.id === 'sf' ? 'Go to the city' : 'Start skating'}</a>
          ${state.localApi && t.id !== 'sf' ? `<a class="ow-btn ghost" href="${esc(buildViewUrl(t.id, r ? r.of || r.id : ''))}">View</a><button type="button" class="ow-btn ghost" data-action="manage">Manage</button>` : ''}
        </div>
      </div>`;

    const manage = card.querySelector('[data-action="manage"]');
    if (manage) manage.onclick = () => openLevel(t.id);
    card.querySelectorAll('[data-pick]').forEach((q) => { q.onchange = () => { state.selectedRouteId[t.id] = q.value; renderTrackList(); queueDraw(); $('ow-list').querySelector(`[data-pick="${q.dataset.pick}"]`)?.focus(); }; });
    activeStageEl = card.querySelector('.ow-stage-fly');
    activeTrack = t;
    box.appendChild(card);
    requestAnimationFrame(() => { const pane = $('pane-tracks'); pane.scrollTop = Math.max(0, card.offsetTop + card.offsetHeight - pane.offsetTop - pane.clientHeight + 12); }); // its button stays in sight however long the list gets
  }

  if (activeStageEl && activeTrack && state.tab === 'tracks') {
    setTimeout(() => { // the picture in the card is made once the map has arrived, so that neither stutters
      if (!activeStageEl.isConnected || state.tab !== 'tracks') return;
      flyover.mount(activeStageEl, activeTrack).then((ok) => {
        if (!ok && activeStageEl.parentElement) activeStageEl.style.display = 'none';
      });
    }, Math.max(0, move.until - performance.now()));
  }
}

// @sec: managing one level, on this computer only
async function openLevel(id) {
  const { createLevelTool } = await import('./overworld_level.js');
  state.level?.close(); state.level = createLevelTool({ id, pane: $('pane-level'), post, showBatch, fitPoints, queueDraw, worldToScreen, reload: loadCatalog, leave: () => setTab('tracks'), play: (routeId) => buildPlayUrl({ id }, { routeId, beta: BETA, sim2: SIM2 }), look: (routeId) => buildViewUrl(id, routeId) });
  state.selectedId = id; setTab('level'); await state.level.open();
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
    <div class="ow-stat"><span>Length</span><b>${(prof.length_m / 1000).toFixed(1)} km</b></div>
    <div class="ow-stat"><span>Net drop</span><b>${prof.drop_m} m</b></div>
    <div class="ow-stat"><span>Max grade</span><b>${(prof.max_grade * 100).toFixed(1)}%</b></div>`;
  renderSparkline(samp.map((p, i) => [p[0], p[1], elevs[i]]));

  const vd = $('drop-verdict');
  if (!state.inUsgs) {
    vd.className = 'ow-verdict warn';
    vd.textContent = 'Outside the United States. There are no aerial photos here that a level may use.';
  } else if (prof.drop_m < 15) {
    vd.className = 'ow-verdict warn';
    vd.textContent = `Heads up: only ${prof.drop_m} m net drop (${prof.climb_m} m climb). Try swapping Start and Finish or picking a steeper road.`;
  } else {
    vd.className = 'ow-verdict';
    vd.textContent = `Gravity-ready: drops ${prof.drop_m} m from ${prof.start_m} m to ${prof.end_m} m${prof.pushed_m > 100 ? ` (~${prof.pushed_m} m push)` : ' — rolls cleanly'}.`;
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
      location.href = buildPlayUrl({ id: builtId, baseUrl: res.baseUrl || '' }, { beta: BETA, sim2: SIM2 });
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
          location.href = buildPlayUrl({ id: sj.id || id, baseUrl: sj.baseUrl || '' }, { beta: BETA, sim2: SIM2 });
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
  $('tab-drop').classList.toggle('on', tab === 'drop');
  $('tab-tracks').setAttribute('aria-selected', String(tab === 'tracks'));
  $('tab-drop').setAttribute('aria-selected', String(tab === 'drop'));
  $('pane-tracks').hidden = tab !== 'tracks';
  $('pane-drop').hidden = tab !== 'drop'; $('pane-level').hidden = tab !== 'level'; $('ow-panel').classList.toggle('wide', tab === 'level');
  if (tab !== 'level' && state.level) { state.level.close(); state.level = null; }
  canvas.classList.toggle('picking', tab === 'drop');
  if (tab === 'tracks') renderTrackList();
  else flyover.stop();
  queueDraw();
}

$('tab-tracks').onclick = () => setTab('tracks');
$('tab-drop').onclick = () => { $('btn-batch').hidden = !state.localApi; $('btn-generate').classList.toggle('primary', !state.localApi); setTab('drop'); }; // one solid button
/** The buttons zoom around the middle of the map one can see: above the list on a phone, beside it elsewhere. */
const zoomStep = (d) => { const w = canvas.clientWidth, b = $('ow-panel').getBoundingClientRect(), low = b.left < 1; zoomBy(d, low ? w / 2 : (b.right + w) / 2, low ? b.top * 0.6 : canvas.clientHeight / 2); };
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
    state.layer = b.dataset.layer; askRegion();
    document.querySelectorAll('[data-layer]').forEach((x) => x.classList.toggle('on', x === b));
    queueDraw();
  };
});

document.querySelectorAll('[data-jump]').forEach((b) => {
  b.onclick = () => {
    const [la, lo, z] = b.dataset.jump.split(',').map(Number);
    flyTo({ lat: la, lon: lo, zoom: z });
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
      flyTo({ lat: Number(hit.lat), lon: Number(hit.lon), zoom: 12.5 });
      $('ow-coords').textContent = hit.display_name.split(',').slice(0, 2).join(',');
    }
  } catch { /* ignore */ }
};

function hitActivePin(sx, sy, w, h) {
  if (state.tab === 'level') return state.level?.hit(sx, sy, w, h) || null;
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
  const c = choices(t.routes, r); return all.map((q) => ({ ...q, on: q.id === c.from ? 'from' : q.id === c.to ? 'to' : '', run: (c.starts.find((o) => o.id === q.id) || c.ends.find((o) => o.id === q.id))?.run || r }));
}
/** The checkpoint under the pointer. Tapping one is dropping in there; the bottom is where the ride goes to. */
function hitStop(sx, sy, w, h) {
  const t = state.tab === 'tracks' && state.tracks.find((q) => q.id === state.selectedId), g = t && trackScreenGeometry(t, w, h); let best = null, bd = 22; if (!g || g.isArea || g.spanPx < 48) return null;
  for (const q of stopsOf(t) || []) { const [x, y] = worldToScreen(...q.at, w, h), d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = q; } }
  return best;
}
/** Generous hit-test across every track's road polyline, start/end pins, and merged/SF area circles. */
function hitTestTrack(sx, sy, w, h) {
  if (state.tab !== 'tracks') return null;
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

/** Zoom to z with the place under (px, py) staying there. */
function zoomAt(z, px, py) {
  const w = canvas.clientWidth, h = canvas.clientHeight, [la, lo] = screenToLatLon(px, py, w, h);
  state.zoom = clamp(z, 2, 17);
  state.lon = clamp(x2lon(lon2x(lo, state.zoom) - (px - w / 2), state.zoom), -179.9, 179.9);
  state.lat = clamp(y2lat(lat2y(la, state.zoom) - (py - h / 2), state.zoom), -84, 84);
  queueDraw();
}
/** San Francisco is the live map itself: zooming far enough in on it goes there. */
const intoCity = (px, py) => {
  if (state.tab !== 'tracks' || state.zoom < 12.4) return;
  const [la, lo] = screenToLatLon(px, py, canvas.clientWidth, canvas.clientHeight), [[s, w], [n, e]] = SF_ENTRY.areaBounds;
  if (la > s && la < n && lo > w && lo < e) toCity();
};
let leaving = false;
function toCity() {
  if (leaving) return; leaving = true;
  let back = false; try { const u = new URL(document.referrer); back = u.origin === location.origin && u.pathname === new URL('./', location.href).pathname && history.length > 1; } catch { /* opened by itself */ }
  if (back) history.back(); else location.href = SF_PAGE;
}
addEventListener('pageshow', () => { leaving = false; });
onNewer(() => { if (leaving) return; history.replaceState(history.state, '', `#${state.selectedId}`); location.reload(); }); // back on a map that was left open: today's roads and names
$('ow-back').onclick = (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); toCity(); };

/* two fingers zoom, about the point between them */
const fingers = new Map(); let pinch = null;
const pair = () => { const [p, q] = [...fingers.values()]; return { d: Math.max(20, Math.hypot(p[0] - q[0], p[1] - q[1])), x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 }; };
const lift = (e) => { fingers.delete(e.pointerId); if (!pinch) return false; if (!fingers.size) { const p = pinch; pinch = null; if (p.zoomedIn) intoCity(p.x, p.y); } canvas.classList.remove('panning'); return true; };
canvas.addEventListener('pointercancel', (e) => { lift(e); drag = dragPin = null; });

canvas.addEventListener('pointerdown', (e) => {
  halt(); canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch') fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) { drag = dragPin = null; pinch = { ...pair(), zoomedIn: false }; }
  if (pinch) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const hitPin = hitActivePin(e.clientX, e.clientY, w, h);
  if (hitPin) {
    dragPin = hitPin;
    canvas.classList.add('panning');
    queueDraw();
    return;
  }
  drag = { x: e.clientX, y: e.clientY, lat: state.lat, lon: state.lon, moved: false };
  canvas.classList.add('panning');
});
canvas.addEventListener('pointermove', (e) => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch) {
    if (fingers.size < 2) return;
    const p = pair(), z = state.zoom + Math.log2(p.d / pinch.d), [la, lo] = screenToLatLon(pinch.x, pinch.y, canvas.clientWidth, canvas.clientHeight);
    pinch.zoomedIn = p.d > pinch.d || (p.d === pinch.d && pinch.zoomedIn);
    state.zoom = clamp(z, 2, 17); // the place that was between the fingers stays between them
    state.lon = clamp(x2lon(lon2x(lo, state.zoom) - (p.x - canvas.clientWidth / 2), state.zoom), -179.9, 179.9);
    state.lat = clamp(y2lat(lat2y(la, state.zoom) - (p.y - canvas.clientHeight / 2), state.zoom), -84, 84);
    Object.assign(pinch, p); queueDraw(); return;
  }
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const [la, lo] = screenToLatLon(e.clientX, e.clientY, w, h);
  if (state.tab === 'drop') $('ow-coords').textContent = `${la.toFixed(4)}, ${lo.toFixed(4)} · z${state.zoom.toFixed(1)}`;
  if (dragPin && state.tab === 'level') { state.level.move(dragPin, la, lo); return; }
  if (dragPin) {
    state[dragPin] = [clamp(la, -84, 84), clamp(lo, -179.9, 179.9)];
    $(dragPin === 'start' ? 'pin-start' : 'pin-end').textContent = `${la.toFixed(4)}, ${lo.toFixed(4)}`;
    queueDraw();
    return;
  }
  if (!drag) {
    if (hitActivePin(e.clientX, e.clientY, w, h)) canvas.style.cursor = 'grab';
    else if (hitTestTrack(e.clientX, e.clientY, w, h)) canvas.style.cursor = 'pointer';
    else canvas.style.cursor = '';
    return;
  }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 4) drag.moved = true;
  if (!drag.moved) return;
  const z = state.zoom;
  state.lon = clamp(x2lon(lon2x(drag.lon, z) - dx, z), -179.9, 179.9);
  state.lat = clamp(y2lat(lat2y(drag.lat, z) - dy, z), -84, 84);
  queueDraw();
});
canvas.addEventListener('pointerup', (e) => {
  if (lift(e)) return;
  canvas.classList.remove('panning');
  if (dragPin && state.tab === 'level') { const key = dragPin; dragPin = null; state.level.drop(key); return; }
  if (dragPin) {
    dragPin = null;
    previewDrop();
    return;
  }
  if (!drag) return;
  const moved = drag.moved;
  drag = null;
  if (moved) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const [la, lo] = screenToLatLon(e.clientX, e.clientY, w, h);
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
  if (state.tab === 'level') { state.level.tap(la, lo); return; }
  const stop = hitStop(e.clientX, e.clientY, w, h); if (stop) { state.selectedRouteId[state.selectedId] = stop.run.id; renderTrackList(); queueDraw(); return; }
  const hit = hitTestTrack(e.clientX, e.clientY, w, h);
  if (hit) selectTrack(hit.id, { frameMap: true });
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const d = clamp(-e.deltaY * (e.deltaMode ? 33 : 1) * 0.0065, -0.65, 0.65), { clientX: x, clientY: y } = e; // a notch of a wheel, or the small steps of a touchpad
  zoomBy(d, x, y, d > 0 ? () => intoCity(x, y) : null);
}, { passive: false });

window.addEventListener('resize', queueDraw);
/** The view that shows San Francisco and the levels near it, and from the city a glide out to it, so the two maps feel like one. */
function arrive() {
  const near = state.tracks.filter((t) => t.id !== 'sf' && Math.hypot(t.lat - SF_ENTRY.lat, t.lon - SF_ENTRY.lon) < 4);
  selectTrack(state.selectedId, { frameMap: false });
  const to = viewOf([...SF_ENTRY.areaBounds, ...near.flatMap((t) => [t.start_ll, t.end_ll]).filter(Boolean)]);
  if (new URLSearchParams(location.search).get('from') !== 'sf') { Object.assign(state, to); queueDraw(); return; }
  Object.assign(state, viewOf(SF_ENTRY.areaBounds)); queueDraw(); flyTo(to, 350);
}
document.getElementById('ow-back').href = SF_PAGE;
const asked = location.hash.slice(1); // ids are plain letters, digits and dashes
loadCatalog().then(() => { if (state.tracks.some((t) => t.id === asked)) { const at = state.tracks.find((t) => t.id === asked); Object.assign(state, viewOf(pointsOf(at))); selectTrack(asked, { frameMap: false }); } else arrive(); setTimeout(askRegion, 600); });
new ResizeObserver(() => document.documentElement.style.setProperty('--ow-panel', `${$('ow-panel').offsetHeight}px`)).observe($('ow-panel')); // what stands on the panel moves with it
window.__overworld = { state, setTab, previewDrop, selectTrack, openLevel, worldToScreen };
window.__ready = true;
