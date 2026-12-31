/* Metric or imperial, one choice for the whole app, set under Settings and kept on the device: imperial unless metric was chosen.
   Everything about a place or a run goes through here (speed, distance, height, weather, a rider's weight and height). Gear does not: it keeps the units it is sold in whichever is chosen, wheels, trucks and most of a board in mm, decks and bushings in inches. */
const KEY = 'df_units', FT = 3.28084, MI = 1609.344, KG = 0.45359237, KMH = 1.609344, heard = new Set();
let metric = false;
try { metric = globalThis.localStorage?.getItem(KEY) === 'metric'; } catch { /* no storage */ }

export const isMetric = () => metric;
export const unitsName = () => (metric ? 'Metric' : 'Imperial');
/** v: 'metric' or 'imperial'. Whoever has words on screen that do not redraw by themselves listens with onUnits. */
export function setUnits(v) {
  metric = v === 'metric';
  try { globalThis.localStorage?.setItem(KEY, metric ? 'metric' : 'imperial'); } catch { /* not kept */ }
  for (const f of heard) f();
}
export const onUnits = (f) => { heard.add(f); return () => heard.delete(f); };
/* changed in another document of this site, a level in its frame or the page around it: taken over here too */
globalThis.addEventListener?.('storage', (e) => {
  if (e.key !== KEY && e.key !== null) return;
  const was = metric; try { metric = globalThis.localStorage?.getItem(KEY) === 'metric'; } catch { return; }
  if (metric !== was) for (const f of heard) f();
});

const n = (v, d = 0) => (+v.toFixed(d)).toLocaleString('en-US'), ten = (v) => Math.round(v / 10) * 10;
// @sec: speed
export const speedUnit = () => (metric ? 'km/h' : 'mph');
/** A speed in m/s as a number of the chosen unit. */
export const speedNum = (ms) => ms * (metric ? 3.6 : 2.236936);
/** A speed already in mph, as a number of the chosen unit. */
export const mphNum = (v) => (metric ? v * KMH : v);
export const speed = (ms) => `${Math.round(speedNum(ms))} ${speedUnit()}`;
export const mph = (v) => `${Math.round(mphNum(v))} ${speedUnit()}`;
// @sec: distance and height (from metres)
/** A road's length: "1.2 mi" or "1.9 km". */
export const long = (m, d = 1) => `${(m / (metric ? 1000 : MI)).toFixed(d)} ${metric ? 'km' : 'mi'}`;
/** How far off something is, in tens, and in miles or km when that is long. least: what is said at the least. */
export function away(m, least = 10) {
  if (metric ? m < 950 : m * FT < 1000) return `${Math.max(least, ten(metric ? m : m * FT))} ${metric ? 'm' : 'ft'}`;
  return long(m);
}
/** A gap or a short length, whole: "12 m" or "39 ft". d: decimals. */
export const short = (m, d = 0) => `${(metric ? m : m * FT).toFixed(d)} ${metric ? 'm' : 'ft'}`;
/** A drop, a climb or a height above the sea: "1,234 ft" or "376 m". */
export const height = (m) => `${n(Math.round(metric ? m : m * FT))} ${metric ? 'm' : 'ft'}`;
/** A place's name as the level tool wrote it ("Pull off at 1.2 km", "Tuna Canyon Park (1,580 ft)"), with its distance or height in the chosen units. For showing only: what is kept keeps what was written. */
export const placeName = (name) => (typeof name !== 'string' ? name
  : metric ? name.replace(/\(([\d,]+) ft\)/g, (all, v) => `(${height(+v.replace(/,/g, '') / FT)})`)
    : name.replace(/\b(\d+(?:\.\d+)?) km\b/g, (all, v) => long(v * 1000)));
// @sec: weather
export const tempUnit = () => (metric ? '°C' : '°F');
/** A temperature in °C as a number of the chosen unit. */
export const tempNum = (c) => (metric ? c : c * 9 / 5 + 32);
/** A temperature in °F (as the modelled road has it) as a number of the chosen unit. */
export const fromF = (f) => (metric ? (f - 32) * 5 / 9 : f);
/** A difference of temperatures given in °C. */
export const tempStep = (c) => (metric ? c : c * 9 / 5);
/** Rain in mm, per hour or over a day: "0.04 in" or "1.0 mm". */
export const rain = (mm) => (!mm ? `0 ${metric ? 'mm' : 'in'}` : metric ? `${+mm.toFixed(1)} mm` : `${mm / 25.4 < 0.005 ? '<0.01' : (mm / 25.4).toFixed(2)} in`);
// @sec: the rider
export const weightUnit = () => (metric ? 'kg' : 'lb');
/** A weight in lb as a number of the chosen unit, and back. */
export const weightNum = (lb) => (metric ? Math.round(lb * KG) : lb);
export const weightToLb = (v) => (metric ? Math.round(v / KG) : v);
/** A height in inches: 5'10" or 178 cm. */
export const bodyHeight = (inches) => { const i = Math.round(inches); return metric ? `${Math.round(inches * 2.54)} cm` : `${Math.floor(i / 12)}'${i % 12}"`; };
/** A written sentence with its speeds (mph), road distances (m) and weights (lb) in the chosen units. Each number has its unit right behind it; mm, in and the rest stay. */
export const prose = (text) => text.replace(/(\d+(?:\.\d+)?) (mph|m|lb)(?![\w/²])/g, (all, v, u) => {
  const d = v.includes('.') ? 1 : 0;
  if (u === 'mph') return metric ? `${(v * KMH).toFixed(d)} km/h` : all;
  if (u === 'lb') return metric ? `${(v * KG).toFixed(v * KG < 10 ? 1 : 0)} kg` : all;
  return metric ? all : `${(v * FT).toFixed(v * FT < 20 ? 1 : 0)} ft`;
});
