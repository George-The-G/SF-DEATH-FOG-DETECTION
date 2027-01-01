/* Shared Overworld & custom-track registry: merges built-in tracks (site/v3/game/tracks/catalog.json) with optional
   remote R2 tracks and resolves a track's data directory URL safely for game/app.js and overworld.js. No DOM required. */

export const TRACK_ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;

/** Optional remote R2 public base URL and Cloudflare Worker builder URL (empty by default until deployed; overridable via query params or localStorage). */
export const DEFAULT_CONFIG = {
  r2CatalogUrl: '',
  builderUrl: '',
};

/** Built-in San Francisco open-world showcase entry shown alongside generated tracks in the Overworld. */
export const SF_ENTRY = {
  id: 'sf',
  name: 'San Francisco',
  region: 'San Francisco, CA',
  lat: 37.759,
  lon: -122.435,
  areaBounds: [[37.708, -122.515], [37.808, -122.365]],
  preview: 'sf_preview.jpg',
  min_elev_m: 0,
  max_elev_m: 282,
  has_ocean: true,
  has_buildings: true,
  dominant_biome: 'urban',
  tier: 'live-city',
  trees_count: 295000,
  buildings_count: 177000,
  total_kb: 21800,
  builtin: true,
  routes: [],
};

/** Who the ground, the road and the weather of a level come from. The licences of the last two ask for it on screen. */
export const CREDITS = [
  ['Ground and trees: USGS', 'https://www.usgs.gov/3d-elevation-program'],
  ['© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'],
  ['Weather by Open-Meteo.com', 'https://open-meteo.com/'],
];

/** The switches the San Francisco game has, so a level rides and looks the same. */
const LEVEL_SWITCHES = ['newskater', 'crowds', 'clipcam', 'poses', 'tidy', 'friends'];

/** Can this level be ridden with others? A build switches it on unless the level's .toml says `online = false`. From there it comes into its meta.json (read by the page) and its entry in catalog.json (read by the server, which has sessions only for these). */
export const isOnline = (level) => level?.online === true;

/** Validate a track slug so query parameters can never inject path traversals. */
export function isSafeTrackId(id) {
  return typeof id === 'string' && TRACK_ID_RE.test(id);
}

/** Validate an explicit remote trackBase URL (must be http/https or same-origin relative path ending in `/`). */
export function sanitizeTrackBase(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
  if (/^[a-z0-9_./-]+$/i.test(trimmed) && !trimmed.includes('..') && !trimmed.startsWith('/')) {
    return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
  }
  return '';
}

/** Read optional endpoint overrides from query params (`?r2=`, `?builder=`) or localStorage. */
export function readOverworldConfig(search = '', storage = null) {
  const q = new URLSearchParams(search);
  const lsGet = (k) => { try { return storage ? storage.getItem(k) || '' : ''; } catch { return ''; } };
  return {
    r2CatalogUrl: q.get('r2') || lsGet('deathfog.r2CatalogUrl') || DEFAULT_CONFIG.r2CatalogUrl,
    builderUrl: q.get('builder') || lsGet('deathfog.builderUrl') || DEFAULT_CONFIG.builderUrl,
  };
}

/** Merge built-in and remote track catalogs (either `{ tracks: [...] }` or `[...]`), preferring newer/remote entries on matching ids. */
export function mergeCatalogs(...catalogs) {
  const byId = new Map();
  for (const cat of catalogs) {
    const list = Array.isArray(cat) ? cat : (cat?.tracks || []);
    for (const t of list) {
      if (!t || !isSafeTrackId(t.id)) continue;
      byId.set(t.id, { ...(byId.get(t.id) || {}), ...t });
    }
  }
  return [...byId.values()];
}

/** Resolve the directory URL prefix (`game/tracks/<id>/` or remote `https://.../tracks/<id>/`) for a track id. */
export async function resolveTrackDir(trackId, explicitBase = '', base = './', { fetchImpl = globalThis.fetch, r2CatalogUrl = '' } = {}) {
  if (!isSafeTrackId(trackId)) throw new Error(`Invalid track id: ${trackId}`);
  const cleanExplicit = sanitizeTrackBase(explicitBase);
  if (cleanExplicit) return cleanExplicit;
  const localDir = `game/tracks/${trackId}/`;
  try {
    const r = await fetchImpl(new URL('game/tracks/catalog.json', base).href);
    if (r.ok) {
      const cat = await r.json();
      const hit = (cat.tracks || []).find((t) => t.id === trackId);
      if (hit && hit.baseUrl) return sanitizeTrackBase(hit.baseUrl) || localDir;
      if (hit) return localDir;
    }
  } catch { /* fall through to remote or local default */ }
  if (r2CatalogUrl) {
    try {
      const r = await fetchImpl(r2CatalogUrl);
      if (r.ok) {
        const cat = await r.json();
        const hit = (cat.tracks || []).find((t) => t.id === trackId);
        if (hit && hit.baseUrl) return sanitizeTrackBase(hit.baseUrl) || localDir;
      }
    } catch { /* fall through */ }
  }
  return localDir;
}

/** Compute Gravity-First metrics (drop, climb, max grade, estimated pushed metres) from an array of [lat, lon, elevM]. */
export function analyzeElevationProfile(points) {
  if (!Array.isArray(points) || points.length < 2) {
    return { length_m: 0, start_m: 0, end_m: 0, drop_m: 0, climb_m: 0, max_grade: 0, pushed_m: 0, gravityOk: false };
  }
  const G = 9.81, ROLL = 0.06, DRAG = 0.0018, PUSH_V = 4.0, TOP_V = 25.0;
  let v2 = PUSH_V * PUSH_V, length_m = 0, climb_m = 0, max_grade = 0, pushed_m = 0;
  for (let i = 1; i < points.length; i++) {
    const [la0, lo0, y0] = points[i - 1], [la1, lo1, y1] = points[i];
    const kx = Math.cos(((la0 + la1) * 0.5) * Math.PI / 180) * 111320;
    const L = Math.hypot((lo1 - lo0) * kx, (la1 - la0) * 110574);
    if (L < 0.5) continue;
    const dy = y1 - y0;
    length_m += L;
    if (dy > 0) climb_m += dy;
    max_grade = Math.max(max_grade, Math.abs(dy) / L);
    const n = Math.max(1, Math.ceil(L / 4)), d = L / n;
    for (let k = 0; k < n; k++) {
      v2 = Math.min(TOP_V * TOP_V, v2 - 2 * (G * (dy / n) + (ROLL + DRAG * v2) * d));
      if (v2 <= 0) { v2 = 0; pushed_m += d; }
    }
  }
  const start_m = points[0][2], end_m = points[points.length - 1][2], drop_m = start_m - end_m;
  return {
    length_m: Math.round(length_m),
    start_m: Math.round(start_m),
    end_m: Math.round(end_m),
    drop_m: Math.round(drop_m),
    climb_m: Math.round(climb_m),
    max_grade: Math.round(max_grade * 1000) / 1000,
    pushed_m: Math.round(pushed_m),
    gravityOk: drop_m >= 25 && pushed_m <= length_m * 0.28,
  };
}

/** Extract a clean smart default road name from OSRM route steps/waypoints. */
export function smartRoadName(osrmRoute, waypoints = []) {
  const counts = new Map();
  for (const leg of osrmRoute?.legs || []) {
    for (const step of leg?.steps || []) {
      const n = String(step?.name || '').trim();
      if (!n || /^unnamed/i.test(n)) continue;
      counts.set(n, (counts.get(n) || 0) + Math.max(1, step.distance || 1));
    }
  }
  if (counts.size) {
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  for (const w of waypoints || []) {
    const n = String(w?.name || '').trim();
    if (n) return n;
  }
  return '';
}

/** Shortest 2D distance from point (px, py) to a polyline [[x, y], ...]. */
export function pointToPolylineDist(px, py, pts) {
  if (!Array.isArray(pts) || !pts.length) return Infinity;
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    best = Math.min(best, Math.hypot(px - ax, py - ay));
    if (i === 0) continue;
    const [bx, by] = pts[i - 1];
    const dx = ax - bx, dy = ay - by, l2 = dx * dx + dy * dy;
    if (l2 > 1e-6) {
      const t = Math.max(0, Math.min(1, ((px - bx) * dx + (py - by) * dy) / l2));
      best = Math.min(best, Math.hypot(px - (bx + t * dx), py - (by + t * dy)));
    }
  }
  return best;
}

/** The file that tells the generator which road to build: letter for letter what dynamic_spec in tools/tracks/catalog.py writes, for the generator refuses any other setting. waypoints: [[lat, lon], ...] */
export function trackSpec({ id, name, waypoints }) {
  const safe = [...String(name || '').replace(/["\\\r\n]+/g, ' ').trim()].slice(0, 80).join('').trim() || id;
  return `# Auto-generated Overworld track spec\n[track]\nonline = true\nid = "${id}"\nname = "${safe}"\nhas_ocean = false\n\n[[route]]\nid = "${id}-run"\nname = "${safe}"\ncolor = "#5ef2ff"\nwaypoints = [\n${waypoints.map(([la, lo]) => `  "${la.toFixed(5)},${lo.toFixed(5)}",`).join('\n')}\n]\n`;
}

/** The commands that build a road from its file in the folder of the level and put it in the list. lidar false: from maps alone. */
export const buildCommand = (id, lidar) => `python tools/tracks/build_all.py site/v3/game/tracks/${id}/source/level.toml${lidar ? '' : ' --sd'}\npython tools/tracks/catalog.py`;

/** Build the playable game.html URL for a catalog entry or route (defaults to roam: you stand at the top and choose what to do there). */
export function buildPlayUrl(track, { routeId = '', mode = 'roam', beta = false, sim2 = true, outlook = true, from = 'overworld' } = {}) { // sim2, outlook: false when the realistic skating, or the choice of weather, were switched off
  const gpu = new URLSearchParams(globalThis.location?.search).get('gpu'); // drawn with WebGPU: the choice goes along
  if (!track || track.id === 'sf') { const q = [beta && 'beta=1', !sim2 && 'feat=-sim2', gpu && `gpu=${encodeURIComponent(gpu)}`].filter(Boolean).join('&'); return `index.html${q ? `?${q}` : ''}`; }
  const p = new URLSearchParams();
  p.set('track', track.id);
  if (track.baseUrl) p.set('trackBase', track.baseUrl);
  for (const k of LEVEL_SWITCHES) p.set(k, '1');
  if (mode) p.set('mode', mode);
  if (routeId) p.set('route', routeId);
  if (from) p.set('from', from);
  if (beta) p.set('beta', '1');
  if (gpu) p.set('gpu', gpu);
  const off = [!sim2 && '-sim2', !outlook && '-outlook'].filter(Boolean); if (off.length) p.set('feat', off.join());
  return `game.html?${p.toString()}`;
}

/** The address of a level in the world geometry playground (play/road.js): looked at with a free camera instead of ridden. routeId: which of its roads. */
export function buildViewUrl(id, routeId = '') {
  return `game.html?${new URLSearchParams({ track: id, ...(routeId ? { route: routeId } : {}), beta: '1', play: 'world' })}`;
}

/* The parts of California, each by a place in its middle: a road belongs to the nearest one. */
const AREAS = [['Far north', 41, -122.4], ['North Coast', 39.8, -123.6], ['Sacramento Valley', 39, -121.6], ['Tahoe and Gold Country', 38.9, -120.4], ['North Bay', 38.2, -122.6], ['East Bay', 37.85, -122.05], ['San Francisco and Peninsula', 37.6, -122.4], ['South Bay', 37.3, -121.75], ['Santa Cruz Mountains', 37.15, -122.1],
  ['Sierra Nevada', 37.2, -119.1], ['Monterey and Big Sur', 36.4, -121.6], ['Central Valley', 36.4, -119.9], ['San Luis Obispo', 35.3, -120.6], ['Santa Barbara', 34.5, -119.8], ['Desert', 34.6, -116.4], ['Los Angeles', 34.15, -118.4], ['Orange County and Inland', 33.8, -117.4], ['San Diego', 32.95, -116.9]];
/** The levels by area, both from north to south: [{ area, tracks }]. Roads outside California come last. */
export function byArea(tracks) {
  const far = (t, a) => Math.hypot(t.lat - a[1], (t.lon - a[2]) * Math.cos(t.lat * Math.PI / 180)), groups = new Map();
  for (const t of tracks) { const a = AREAS.reduce((p, q) => (far(t, q) < far(t, p) ? q : p)), [name, lat] = far(t, a) < 1.5 ? a : ['Elsewhere', -90]; if (!groups.has(name)) groups.set(name, { area: name, lat, tracks: [] }); groups.get(name).tracks.push(t); }
  return [...groups.values()].sort((a, b) => b.lat - a.lat).map((g) => ({ area: g.area, tracks: g.tracks.sort((a, b) => b.lat - a.lat) }));
}

/* Beta: the levels in two wide areas in place of their places, so that the map does not tell where a spot is. The circles are set by hand, not worked out from the roads:
   a circle around the roads themselves would point at the outermost ones. A new level joins the area it is nearest to; one too far from both stands in a list of its own, with no circle. */
export const REGIONS = [{ id: 'bay', name: 'Bay Area', lat: 37.72, lon: -121.98, km: 105, label: 'right' }, { id: 'socal', name: 'Southern California', lat: 34.5, lon: -119.15, km: 95, label: 'below' }];
const REACH_KM = 300;
/** Whether the page with this query groups them: beta, and not ?feat=-areas. */
export const areasOn = (search = '') => { const q = new URLSearchParams(search); return !['0', null].includes(q.get('beta')) && !(q.get('feat') || '').split(',').includes('-areas'); };
const kmFrom = (t, a) => Math.hypot(t.lat - a.lat, (t.lon - a.lon) * Math.cos(t.lat * Math.PI / 180)) * 111.2;
export function regionOf(t) { const a = REGIONS.reduce((p, q) => (kmFrom(t, q) < kmFrom(t, p) ? q : p)); return kmFrom(t, a) <= REACH_KM ? a.id : 'elsewhere'; }
/** The areas that have levels: [{ id, area, tracks }] and for those with a circle { lat, lon, km, label }. San Francisco first, then by name. */
export function byRegion(tracks) {
  return [...REGIONS, { id: 'elsewhere', name: 'Elsewhere' }].map(({ name, ...a }) => ({ ...a, area: name, tracks: tracks.filter((t) => regionOf(t) === a.id).sort((p, q) => (q.id === 'sf') - (p.id === 'sf') || String(p.name).localeCompare(String(q.name))) })) /* by name: an order by place would tell who lies north of whom */.filter((g) => g.tracks.length);
}
