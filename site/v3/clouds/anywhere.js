/* The app's own clouds (registry.js, fog2.js, skydeck.js) for a place outside San Francisco. The city gets its sky pictures from the server (live/skyfield.py); here the
   page makes the same pictures from the forecast for the place, hour by hour, and the same ray march draws them. Weather: Open-Meteo (CC BY 4.0), which has to be credited on screen (CREDITS in game/tracks/registry.js).
   Pure parts (tests_js/anywhere.test.mjs): gridPoints, layerOf, skyFrom, amount, picture. */
import { startCloud, pickCloud } from './registry.js';
import { sightKm, airHaze } from '../city/weather.js';

const API = 'https://api.open-meteo.com/v1/forecast', SIDE = 5, SPAN_M = 138000, N = 288, STEPS = 6; // SPAN_M: as wide as the city's sky pictures, which skydeck.js fades out at the edge
const LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700], LOW_TOP_M = 3200, KEEP_MS = 30 * 60000, HOUR = 3600000;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/// SIDE x SIDE points around a place, the north-west one first, row by row: [lat, lon]
export function gridPoints(lat, lon, span = SPAN_M) {
  const out = [], step = span / (SIDE - 1), dLat = step / 111320, dLon = step / (111320 * Math.max(.1, Math.cos(lat * Math.PI / 180)));
  for (let r = 0; r < SIDE; r++) for (let c = 0; c < SIDE; c++) out.push([+(lat + (2 - r) * dLat).toFixed(3), +(lon + (c - 2) * dLon).toFixed(3)]);
  return out;
}

/// The lowest cloud layer of one column. levels: [{ h: metres above the sea, c: cover % }]. -> { base, top } or null
export function layerOf(levels) {
  const L = levels.filter((q) => Number.isFinite(q.h) && Number.isFinite(q.c) && q.h < LOW_TOP_M).sort((a, b) => a.h - b.h), most = Math.max(0, ...L.map((q) => q.c));
  if (most < 10) return null;
  const need = Math.max(10, most * .5), i = L.findIndex((q) => q.c >= need); let k = i; while (k + 1 < L.length && L[k + 1].c >= need) k++;
  const base = i > 0 ? (L[i].h + L[i - 1].h) / 2 : Math.max(0, L[i].h - 100), top = k + 1 < L.length ? (L[k].h + L[k + 1].h) / 2 : L[k].h + 150;
  return { base: Math.round(base), top: Math.round(clamp(top, base + 150, base + 1500)) };
}

const toward = (speed, from) => { const r = (from || 0) * Math.PI / 180, s = speed || 0; return [-Math.sin(r) * s, -Math.cos(r) * s]; }; // m/s to the east and to the north
const stamp = (ms) => new Date(ms).toISOString().slice(0, 16).replace(/[-:]/g, '');

/// The two answers of the service -> { index: what sky/index.json is for the city, frames: Map(file -> what picture() needs), air(ms) -> { rh, rain, low } }
/// The forecast is hourly; a picture is made for every 10 minutes between, because skydeck.js lets pictures that close together drift with the wind and fades ones an hour apart.
export function skyFrom(grid, column, { x, y, now }) {
  const H = grid[0].hourly, mid = grid[(grid.length - 1) / 2].hourly, C = column.hourly, hours = [], frames = [], made = new Map(), run = (Math.round(now / 1000) >>> 0).toString(16).padStart(8, '0'); let last = { base: 600, top: 1000 };
  H.time.forEach((t, i) => {
    const j = C.time.indexOf(t), at = (k) => (j < 0 ? null : C[k][j]), row = (k) => Float32Array.from(grid, (g) => clamp((g.hourly[k][i] ?? 0) / 100, 0, 1));
    last = layerOf(LEVELS.map((p) => ({ h: at(`geopotential_height_${p}hPa`), c: at(`cloud_cover_${p}hPa`) }))) || last;
    hours.push({ ms: t * 1000, ...last, low: row('cloud_cover_low'), mid: row('cloud_cover_mid'), high: row('cloud_cover_high'), wind: toward(at('wind_speed_900hPa'), at('wind_direction_900hPa')), hi: toward(at('wind_speed_300hPa'), at('wind_direction_300hPa')) });
  });
  const mix = (a, b, u) => (a.length === undefined ? a + (b - a) * u : a.map((v, k) => v + (b[k] - v) * u)); let e = 0, n = 0, before = null;
  for (let i = 0; i < hours.length; i++) for (let s = 0; s < (i + 1 < hours.length ? STEPS : 1); s++) {
    const a = hours[i], b = hours[i + 1] || a, u = s / STEPS, ms = a.ms + u * HOUR, wind = mix(a.wind, b.wind, u), base = mix(a.base, b.base, u), top = mix(a.top, b.top, u), file = `s_${stamp(ms)}_${run}.webp`;
    if (before) { e += (before[0] + wind[0]) / 2 * HOUR / STEPS / 1e6; n += (before[1] + wind[1]) / 2 * HOUR / STEPS / 1e6; } before = wind; // km the air has come, as skydeck.js counts it
    frames.push({ t: new Date(ms).toISOString(), file, kind: 'forecast', synth: .35, base: Math.round(base), top: Math.round(top), wind, wind_hi: a.hi }); made.set(file, { a, b, u, deep: top - base, e, n });
  }
  const air = (ms) => { let i = 0; while (i + 1 < H.time.length && H.time[i + 1] * 1000 <= ms) i++; return { rh: (mid.relative_humidity_2m[i] ?? 50) / 100, rain: mid.precipitation[i] ?? 0, low: (mid.cloud_cover_low[i] ?? 0) / 100 }; };
  return { index: { schema: 1, x0: x - SPAN_M / 2, y0: y + SPAN_M / 2, cell_m: SPAN_M / N, n: N, tau_full: 22, generated_iso: new Date(now).toISOString(), frames }, frames: made, air };
}

/* clouds and gaps: noise of 9, 3.5 and 1.3 km, the same everywhere and always, turned into its rank 0..1, so that "u < cover" is true for exactly that share of the sky */
const hash = (i, j, s) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1103515245); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const wave = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, u = p * p * (3 - 2 * p), v = q * q * (3 - 2 * q); return (hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v; };
const lumps = (e, n) => .3 * wave(e / 9, n / 9, 1) + .4 * wave(e / 3.5 + .3 * n / 3.5, n / 3.5, 2) + .3 * wave(e / 1.3, n / 1.3 - .3 * e / 1.3, 3); // km
let ranks = null;
function rank(v) {
  if (!ranks) { const all = Float32Array.from({ length: 40000 }, (_, k) => lumps((k % 200) * 1.7, (k / 200 | 0) * 1.7)).sort(); ranks = new Float32Array(257); let k = 0; for (let b = 0; b <= 256; b++) { while (k < all.length && all[k] < b / 256) k++; ranks[b] = k / all.length; } }
  const x = clamp(v, 0, .9999) * 256, i = x | 0; return ranks[i] + (ranks[i + 1] - ranks[i]) * (x - i);
}
/// How much cloud there is where the sky is covered for a share c and the noise has the rank u: soft edges, whole at 100 %
export const amount = (c, u) => { const k = clamp((c * 1.25 - u) / .25, 0, 1); return c > .01 ? k * k * (3 - 2 * k) : 0; };

/// One moment as the picture skydeck.js unpacks, one byte a pixel, 1.5 n wide and n high (live/skyfield.py encode): left the low cloud, right above how dense the high layer is, right below its height
export function picture(f, n = N) {
  const W = n * 1.5, px = new Uint8Array(W * n), m = n / 2, km = SPAN_M / 1000 / n;
  const of = (a, u, v) => { const x = clamp(u, 0, 1) * (SIDE - 1), y = clamp(v, 0, 1) * (SIDE - 1), i = Math.min(SIDE - 2, x | 0), j = Math.min(SIDE - 2, y | 0), p = x - i, q = y - j, k = j * SIDE + i; return (a[k] * (1 - p) + a[k + 1] * p) * (1 - q) + (a[k + SIDE] * (1 - p) + a[k + SIDE + 1] * p) * q; };
  const at = (k, u, v) => of(f.a[k], u, v) * (1 - f.u) + of(f.b[k], u, v) * f.u, water = clamp(f.deep / 350, .6, 1.6); // a deeper layer holds more; 350 m is an ordinary marine layer
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const cover = at('low', (c + .5) / n, (r + .5) / n); if (cover <= .01) continue;
    const k = cover > .995 ? 1 : amount(cover, rank(lumps((c + .5) * km - f.e, -(r + .5) * km - f.n))); px[r * W + c] = Math.round(255 * Math.sqrt(clamp(k * water * (.3 + .7 * cover), 0, 2) / 2));
  }
  for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) { // as skyfield.py high(): a deck counts for more than a veil, and there is one height, the thicker one's
    const deck = .8 * at('mid', (c + .5) / m, (r + .5) / m), veil = .35 * at('high', (c + .5) / m, (r + .5) / m);
    px[r * W + n + c] = Math.round(255 * Math.max(deck, veil)); px[(r + m) * W + n + c] = Math.round((deck >= veil ? 3500 : 8000) / 60);
  }
  return px;
}

async function ask(points, vars, get) {
  const q = new URLSearchParams({ latitude: points.map((p) => p[0]).join(), longitude: points.map((p) => p[1]).join(), hourly: vars.join(), past_hours: 24, forecast_hours: 26, wind_speed_unit: 'ms', timeformat: 'unixtime', timezone: 'GMT' });
  const r = await get(`${API}?${q}`); if (!r.ok) throw new Error(`weather: ${r.status}`); const j = await r.json(); return Array.isArray(j) ? j : [j];
}

/// The sky of a place as a source for fog2.js setSky: { index(), frame(file) }. The forecast is asked for again after half an hour.
export function placeSky({ lat, lon, x, y, get = (u) => fetch(u) }) {
  let have = null, at = 0;
  return {
    async index() {
      if (have && Date.now() - at < KEEP_MS) return have.index;
      const points = gridPoints(lat, lon), grid = await ask(points, ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'relative_humidity_2m', 'precipitation'], get);
      const near = [6, 7, 8, 11, 12, 13, 16, 17, 18].reduce((a, b) => (grid[b].elevation < grid[a].elevation ? b : a)); // levels under the model's own ground are made up, so the heights come from the lowest place within 35 km
      const [column] = await ask([points[near]], [...LEVELS.flatMap((p) => [`cloud_cover_${p}hPa`, `geopotential_height_${p}hPa`]), 'wind_speed_900hPa', 'wind_direction_900hPa', 'wind_speed_300hPa', 'wind_direction_300hPa'], get);
      at = Date.now(); have = skyFrom(grid, column, { x, y, now: at }); return have.index;
    },
    async frame(file) {
      const h = have && have.frames.get(file); if (!h) throw new Error('no such picture');
      const px = picture(h), rgba = new Uint8ClampedArray(px.length * 4); for (let i = 0; i < px.length; i++) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = px[i]; rgba[i * 4 + 3] = 255; }
      return createImageBitmap(new ImageData(rgba, N * 1.5, N), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    },
    air: (ms) => (have ? have.air(ms) : null),
  };
}

/** The clouds of a level. meta: its meta.json (lat, lon, x0, y0 and its size). render(ms, light, night) draws the scene with them; without weather it draws the scene alone. first(place): the sky to begin with, in place of the forecast. hiDist: see fog2.js, no blocks where thin low cloud lies before high cloud. */
export async function createPlaceClouds({ THREE, renderer, scene, camera, EX, isTouch, meta, first = null, hiDist = false, landAt = null, landVersion, q = new URLSearchParams(location.search) }) {
  const t0 = Date.now() - 24 * HOUR, place = { lat: meta.lat, lon: meta.lon, x: meta.x0 + meta.nx * meta.cell_m / 2, y: meta.y0 + meta.ny * meta.cell_m / 2 }; const real = placeSky(place); let src = first ? first(place) : real;
  const ctx = { THREE, scene, EX, isTouch, getMeta: () => meta, getTerrainH: () => null, toast: () => {}, tier0: () => {}, params: { hiDist: hiDist ? 1 : 0 }, landAt, landVersion }, { cloud, fog } = await startCloud(pickCloud(true, q), true, ctx);
  fog.setDensity(cloud.density); fog.openWide(); fog.setSky({ ...src, t0ms: t0 }); let lit = null;
  return {
    fog, ctx, place, real, id: cloud.id, get source() { return src; },
    render(ms, light, night = 0) {
      if (light && light !== lit) { lit = light; fog.setLight(light); }
      const a = src.air(ms); if (a) fog.setAir(Math.round(airHaze(sightKm(a.rh, a.rain), night) * 20) / 20);
      fog.setFrame((ms - t0) / HOUR); fog.update(camera, 0, performance.now() / 1000); fog.renderFrame(renderer, scene, camera);
    },
    /// Another sky for the same place, to try weather that is not there today (a source like placeSky)
    swap(other) { src = other; lit = null; fog.openWide(); fog.setSky({ ...src, t0ms: t0 }); },
    /// What the forecast says now, for the haze and the light on the road: { rh, rain, low } or null until it is here
    air: (ms) => src.air(ms), dispose: () => fog.dispose(),
  };
}
