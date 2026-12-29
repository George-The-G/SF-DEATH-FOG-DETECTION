/* Days made up to try a level's sky with, as answers of the forecast service: for the playground over a level (level.js) and for the ride benchmark (bench_ride.js), whose weather has to be the same on every visit. */
import { placeSky } from '../clouds/anywhere.js';

const HOUR = 3600000;
/* cover in % : low over the five columns of the grid from west to east, mid, high, and by pressure level, which sets the base and top; rh: humidity */
const HEIGHT = { 1000: 120, 975: 340, 950: 560, 925: 790, 900: 1020, 850: 1500, 800: 2000, 700: 3050 };
export const DAYS = {
  sea: { name: 'Sea of fog below the summit', low: [100, 100, 95, 80, 40], mid: 0, high: 25, at: { 1000: 60, 975: 100, 950: 95, 925: 20 }, rh: 45 },
  fair: { name: 'Fair, small clouds', low: [30, 22, 28, 20, 35], mid: 5, high: 45, at: { 800: 45, 850: 10 }, rh: 40 },
  broken: { name: 'Broken clouds', low: [65, 65, 65, 65, 65], mid: 20, high: 20, at: { 800: 70, 850: 5 }, rh: 60 },
  clear: { name: 'Clear', low: [0, 0, 0, 0, 0], mid: 0, high: 8, at: {}, rh: 30 },
};

/** A stand-in for fetch() that answers as the forecast service would on such a day. day: one of DAYS. */
export function forecast(D, now = Date.now()) {
  const from = Math.floor(now / HOUR) * 3600 - 86400, time = Array.from({ length: 50 }, (_, i) => from + i * 3600), all = (v) => time.map(() => v);
  const column = { time, wind_speed_900hPa: all(6), wind_direction_900hPa: all(300), wind_speed_300hPa: all(30), wind_direction_300hPa: all(260) };
  for (const [p, h] of Object.entries(HEIGHT)) { column[`geopotential_height_${p}hPa`] = all(h); column[`cloud_cover_${p}hPa`] = all(D.at[p] || 0); }
  const point = (_, k) => ({ elevation: 100, hourly: { time, cloud_cover_low: all(D.low[k % 5]), cloud_cover_mid: all(D.mid), cloud_cover_high: all(D.high), relative_humidity_2m: all(D.rh), precipitation: all(0) } });
  return async (u) => ({ ok: true, json: async () => (new URL(u).searchParams.get('latitude').includes(',') ? Array.from({ length: 25 }, point) : { hourly: column }) });
}
/// A made-up day as a source of clouds: the same way from the forecast to the picture, with other numbers in the forecast.
export const madeUp = (day, place) => placeSky({ ...place, get: forecast(DAYS[day]) });
