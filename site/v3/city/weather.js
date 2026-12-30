/* What the weather app is showing, in the form the game needs: wetness on the streets, fog at a place, and the time. No DOM except the fog image. */
import { minuteAt } from '../game/core/clock.js';

const DAY = 1440, FOG_FULL = 16; // fog image value that counts as thick, as in fog.js
export const CLEAR = 0.1, THICK = 0.72; // game fog amount in clear air and in thick fog

/// Minute of the day in the local time an ISO string is written in, `add` minutes later.
export function localMinute(iso, add = 0) {
  const m = /T(\d\d):(\d\d)/.exec(iso), v = (m ? +m[1] * 60 + +m[2] : 0) + add; return v - DAY * Math.floor(v / DAY);
}
/** The day of wetness around frame `at`, for world.setWet. The file may cover several days, but the game looks wetness up by time of day,
    so it gets one day and a start time that puts `at` at this tick of the session. wet = { data, frames, cols, stepMin }. */
export function wetWindow(wet, at, session, tick) {
  if (!wet || !wet.data) return null;
  const perDay = Math.ceil(DAY / wet.stepMin), f0 = Math.max(0, Math.min(wet.frames - 1, Math.floor(at)) - 1), frames = Math.min(perDay, wet.frames - f0);
  const start = minuteAt(session, tick) - (at - f0) * wet.stepMin;
  return { data: wet.data.subarray(f0 * wet.cols, (f0 + frames) * wet.cols), frames, cols: wet.cols, stepMin: wet.stepMin, startMin: start - DAY * Math.floor(start / DAY) };
}

/// Fog image value 0..255 to the game's fog amount.
export const fogAmount = (px) => CLEAR + (THICK - CLEAR) * Math.min(1, Math.sqrt(Math.max(0, px) / FOG_FULL));

/** One fog sheet: px = one byte per pixel of the image, grid = fog_grid of the data index (rows as a number), meta = data/meta.json.
    at(x, z, k) is the value at a place in the app's metres, in frame k of this sheet, mixed between neighbours. */
export function fogSampler(px, width, grid, meta) {
  const { w, h, cols, cell_m: cell } = grid, ox = grid.x0 - meta.x0, oy = grid.y0 - meta.y0, last = cols * grid.rows - 1;
  const one = (k, i, j) => {
    k = Math.min(last, Math.max(0, k)); i = Math.min(w - 1, Math.max(0, i)); j = Math.min(h - 1, Math.max(0, j));
    return px[(Math.floor(k / cols) * h + (grid.row0 === 'north' ? h - 1 - j : j)) * width + (k % cols) * w + i] || 0;
  };
  return (x, z, k) => {
    const fi = (x - ox) / cell - 0.5, fj = (-z - oy) / cell - 0.5, i = Math.floor(fi), j = Math.floor(fj), k0 = Math.floor(k), a = fi - i, b = fj - j, c = k - k0; let v = 0;
    for (let n = 0; n < 8; n++) { const q = (n & 1 ? a : 1 - a) * (n & 2 ? b : 1 - b) * (n & 4 ? c : 1 - c); if (q > 0) v += q * one(k0 + (n >> 2), i + (n & 1), j + (n >> 1 & 1)); }
    return v;
  };
}

/** Reads fog sheets as they are needed. sheetFor(frame) -> { url, grid, first, every } or null: first = frame of its first tile, every = frames between tiles.
    Returns at(x, z, frame): the game's fog amount, or null until the sheet is in. */
export function createFogReader({ sheetFor, meta, load = loadPixels }) {
  const seen = new Map();
  return (x, z, frame) => {
    const s = sheetFor(frame); if (!s) return null;
    let e = seen.get(s.url);
    if (!e) { e = { at: null }; seen.set(s.url, e); load(s.url).then((i) => { e.at = fogSampler(i.px, i.width, s.grid, meta); }).catch((err) => console.warn('city: no fog for the street:', err.message)); }
    return e.at ? fogAmount(e.at(x, z, (frame - s.first) / s.every)) : null;
  };
}
/** Wind, cloud and rain at frame f of the app's weather series (one value per frame): { wx, wz } is where the wind blows to in m/s (x east, z south),
    cloud 0..1 is the low cloud cover, rain is mm in the hour. sight is how far one sees in km (sightKm). Missing series count as calm and dry. */
export function airAt(weather, f, out = {}) {
  const at = (k, i) => (weather && weather[k] && Number.isFinite(weather[k][i]) ? weather[k][i] : 0), i = Math.max(0, Math.floor(f)), u = Math.max(0, f) - i;
  const last = weather && weather.wind_ms ? weather.wind_ms.length - 1 : i, j = Math.min(last, i + 1), mix = (g) => g(Math.min(last, i)) * (1 - u) + g(j) * u;
  const rad = (n) => at('wind_dir', n) * Math.PI / 180; // the direction it comes from
  out.wx = mix((n) => -Math.sin(rad(n)) * at('wind_ms', n)); out.wz = mix((n) => Math.cos(rad(n)) * at('wind_ms', n));
  out.cloud = Math.min(1, Math.max(0, mix((n) => at('cloud_low_pct', n)) / 100)); out.rain = Math.max(0, mix((n) => at('precip_mm', n)));
  const es = (c) => Math.exp(17.62 * c / (243.12 + c)); // Magnus
  out.sight = weather && weather.temp_c && weather.dewpoint_c ? sightKm(es(mix((n) => at('dewpoint_c', n))) / es(mix((n) => at('temp_c', n))), out.rain, weather.visibility_km ? mix((n) => at('visibility_km', n)) : NaN) : 60;
  return out;
}

/** How far one sees near the ground, in km, without the fog itself: tiny drops of sea salt and smoke swell as the air gets damp. rh 0..1, rain in mm in the hour, seen = measured or forecast
    visibility in km if there is one (stations stop counting at 10 or 16 km, so only a smaller number says something). Hand-set: 58 km at 50 %, 24 at 90 %, 12 at 97 %, 7 at 99 %. */
export function sightKm(rh, rain = 0, seen = NaN) {
  const damp = 85 * Math.pow(1 - Math.min(0.995, Math.max(0, rh)), 0.55), v = 1 / (1 / damp + 0.077 * Math.pow(Math.max(0, rain), 0.63));
  return seen < 10 ? Math.min(v, Math.max(0.5, seen)) : v;
}
/// The same as a multiple of the haze of the clearest day (203 km, the air of skydeck.js). night 0..1: past the street lamps walls sink into the dark sooner than daylight haze would take them (how much is a matter of looks).
export const airHaze = (km, night = 0) => 203 / km * (1 + 1.5 * night) + 9 * night;

/** A winter storm from the southwest, to look at one on a dry day (storm=1 in beta's address): 33 mph and heavy rain. */
export const STORM = Object.freeze({ wx: 11, wz: -10, rain: 7, cloud: 1, sight: 4 });
const AROUND = [0, 900, 2500, 5000]; // m: how far off a fog bank is still worth drawing from the street
/** The weather at the street, from what the map shows at this moment. state: wx, wz, cloud, rain (airAt), real = the map's fog here,
    bank = how much of the map's own fog volume is drawn (0 when there is no fog for kilometres, so that a clear day costs nothing),
    fog = the plain haze on top of it: all of the fog where the volume cannot be drawn, a little of it where it is. */
export function createStreetAir({ host, fogAt, storm = false, now = () => performance.now() }) {
  const state = { wx: 0, wz: 0, cloud: 0, rain: 0, real: CLEAR, bank: 0, fog: CLEAR }; let looked = -1e9, last = 0, want = 0;
  return {
    state,
    update(x, z) {
      const t = now(), dt = Math.min(0.25, (t - last) / 1000); last = t;
      airAt(host.weather(), host.frame(), state); if (storm) Object.assign(state, STORM); state.real = fogAt(x, z) ?? CLEAR;
      if (t - looked > 1000) {
        looked = t; let most = 0;
        for (const r of AROUND) for (let i = 0; i < (r ? 8 : 1); i++) most = Math.max(most, fogAt(x + r * Math.cos(i * Math.PI / 4), z + r * Math.sin(i * Math.PI / 4)) ?? 0);
        want = host.fogVolume() && most > CLEAR + 0.03 ? 1 : 0;
      }
      state.bank += Math.max(-dt, Math.min(dt, want - state.bank)); // a second to come or go
      state.fog = CLEAR + (state.real - CLEAR) * (1 - 0.65 * state.bank);
      return state;
    },
  };
}
async function loadPixels(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const b = await createImageBitmap(await r.blob()), c = Object.assign(document.createElement('canvas'), { width: b.width, height: b.height }), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(b, 0, 0); const d = g.getImageData(0, 0, b.width, b.height).data, px = new Uint8Array(b.width * b.height), width = b.width;
  for (let i = 0; i < px.length; i++) px[i] = d[i * 4];
  b.close(); c.width = c.height = 0; return { px, width };
}
