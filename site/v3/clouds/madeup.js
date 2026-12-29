/* Weather made up for a place outside San Francisco: chosen by a player for a level (game/open/outlook.js), or tried in the playground (play/level.js).
   The same way from the forecast to the clouds as in anywhere.js, with other numbers in the forecast. */
import { placeSky } from './anywhere.js';

const HOUR = 3600000;
/* cover in %: low over the five columns of the grid from west to east, mid, high, and by pressure level, which sets the base and top; rh: humidity; rain: mm in the hour */
const HEIGHT = { 1000: 120, 975: 340, 950: 560, 925: 790, 900: 1020, 850: 1500, 800: 2000, 700: 3050 };
export const DAYS = {
  sea: { name: 'Sea of fog below the summit', low: [100, 100, 95, 80, 40], mid: 0, high: 25, at: { 1000: 60, 975: 100, 950: 95, 925: 20 }, rh: 45 },
  fair: { name: 'Fair, small clouds', low: [30, 22, 28, 20, 35], mid: 5, high: 45, at: { 800: 45, 850: 10 }, rh: 40 },
  broken: { name: 'Broken clouds', low: [65, 65, 65, 65, 65], mid: 20, high: 20, at: { 800: 70, 850: 5 }, rh: 60 },
  clear: { name: 'Clear', low: [0, 0, 0, 0, 0], mid: 0, high: 8, at: {}, rh: 30 },
  bare: { name: 'Not a cloud', low: [0, 0, 0, 0, 0], mid: 0, high: 0, at: {}, rh: 30 }, // the 8 % of the day above are a veil over the whole sky by moonlight
  /* one gray layer above every summit, so that nobody rides inside it: the fog on the road is the game's own */
  gray: { name: 'Gray all over', low: [100, 100, 100, 100, 100], mid: 60, high: 40, at: { 700: 100 }, rh: 90 },
  rain: { name: 'Rain', low: [100, 100, 100, 100, 100], mid: 90, high: 60, at: { 700: 100 }, rh: 92, rain: 3 },
};

/// How high the fog of 'sea' reaches on a road from `top` down to `bottom` (m above the sea): one starts above it and rides into it on the lower part.
export const seaTop = (top, bottom) => bottom + 0.35 * (top - bottom);

/// A stand-in for fetch() that answers as the forecast service would on such a day. sea: how high the fog of 'sea' reaches (m), without it 675 m.
export function forecast(day, sea, now = Date.now()) {
  const D = DAYS[day], from = Math.floor(now / HOUR) * 3600 - 86400, time = Array.from({ length: 50 }, (_, i) => from + i * 3600), all = (v) => time.map(() => v);
  const column = { time, wind_speed_900hPa: all(6), wind_direction_900hPa: all(300), wind_speed_300hPa: all(30), wind_direction_300hPa: all(260) };
  const T = day === 'sea' ? sea : undefined, deck = Number.isFinite(T) && { 1000: [T - 350, 100], 975: [T - 100, 100], 950: [T + 100, 0] }; // layerOf() then ends it at T
  for (const [p, h] of Object.entries(HEIGHT)) { const [m, c] = deck ? deck[p] || [T + h, 0] : [h, D.at[p] || 0]; column[`geopotential_height_${p}hPa`] = all(m); column[`cloud_cover_${p}hPa`] = all(c); }
  const point = (_, k) => ({ elevation: 100, hourly: { time, cloud_cover_low: all(D.low[k % 5]), cloud_cover_mid: all(D.mid), cloud_cover_high: all(D.high), relative_humidity_2m: all(D.rh), precipitation: all(D.rain || 0) } });
  return async (u) => ({ ok: true, json: async () => (new URL(u).searchParams.get('latitude').includes(',') ? Array.from({ length: 25 }, point) : { hourly: column }) });
}
/// A made-up day as a source of clouds. place.sea: see forecast().
export const madeUp = (day, place) => placeSky({ ...place, get: forecast(day, place.sea) });
