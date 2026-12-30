/* Weather and time of day of a level, as the player chose them: in the Overworld before dropping in, or at any place to drop in, beside the traffic and the crowd (hilltop.js). One choice, kept on the device,
   that both places read and write. For the eyes only: the road is as dry and the ride the same in all of them, so online everybody has their own. San Francisco always has its real weather and hour.
   This file is loaded by the Overworld too, so it brings nothing along. */
const KEY = 'deathfog.outlook';
/* id, name, and for the game: day = the clouds of clouds/madeup.js, fog = how thick it is on the road (0..1, the level's own without), rain = what falls; beta: only there, elsewhere it counts as real */
export const WEATHERS = [
  { id: 'real', name: 'Real' }, { id: 'clear', name: 'Clear', day: 'bare' }, { id: 'fair', name: 'Small clouds', day: 'fair' }, { id: 'broken', name: 'Cloudy', day: 'broken' },
  { id: 'sea', name: 'Sea of fog', day: 'sea' }, { id: 'fog', name: 'Foggy road', day: 'gray', fog: 0.68 }, { id: 'rain', name: 'Rain', day: 'rain', fog: 0.4, rain: { wx: 3, wz: 1.5, rain: 3, real: 0.4 } },
  { id: 'storm', name: 'Storm', beta: true, day: 'rain', fog: 0.45, rain: { wx: 13, wz: 7, rain: 7, real: 0.45 } },
];
/* sun: the height it stands at (degrees), up: while it rises; after: hours later than that */
export const TIMES = [
  { id: 'real', name: 'Real' }, { id: 'sunrise', name: 'Sunrise', sun: 3, up: true }, { id: 'morning', name: 'Morning', sun: 3, up: true, after: 2.5 }, { id: 'midday', name: 'Midday', noon: true },
  { id: 'golden', name: 'Golden hour', sun: 8, up: false }, { id: 'dusk', name: 'Dusk', sun: -4, up: false }, { id: 'night', name: 'Night', sun: -4, up: false, after: 3 },
];
const known = (list, id) => (list.some((q) => q.id === id) ? id : 'real'), of = (list, id) => list.find((q) => q.id === id);

/** What there is to choose from. beta: on the beta page. */
export const weathersOf = (beta) => WEATHERS.filter((w) => beta || !w.beta);
/** Any object as a choice that can be used. */
export const outlookOf = (o, beta = false) => ({ weather: known(weathersOf(beta), o?.weather), time: known(TIMES, o?.time) });
export function readOutlook(storage, beta = false) { try { return outlookOf(JSON.parse(storage?.getItem(KEY)), beta); } catch { return outlookOf(null); } }
/** Take another choice, whole or in part. */
export function keepOutlook(storage, o, beta = false) { const v = outlookOf({ ...readOutlook(storage, beta), ...o }, beta); try { storage?.setItem(KEY, JSON.stringify(v)); } catch { /* blocked */ } return v; }
/** In a few words, only what is not real: '' or 'Rain, night'. */
export function outlookWords(v) { const s = [v.weather !== 'real' && of(WEATHERS, v.weather).name, v.time !== 'real' && of(TIMES, v.time).name].filter(Boolean).join(', '); return s && s[0] + s.slice(1).toLowerCase(); }

const STEP = 300000, HALF = 150; // the sun is looked at every 5 minutes, 12.5 hours either way: the forecast has a day before and a day after
/** The moment nearest to `now` with that time of day. sunAt(ms) -> how high the sun stands there, in degrees. now itself for 'real', and where the sun never gets to that height. */
export function momentOf(id, now, sunAt) {
  const T = of(TIMES, id); if (!T || id === 'real') return now;
  const late = (T.after || 0) * 3600000, h = []; for (let i = -HALF; i <= HALF; i++) h.push(sunAt(now - late + i * STEP)); let best = null;
  for (let i = 1; i < h.length; i++) {
    const hit = T.noon ? i + 1 < h.length && h[i] >= h[i - 1] && h[i] > h[i + 1] : T.up ? h[i - 1] < T.sun && h[i] >= T.sun : h[i - 1] > T.sun && h[i] <= T.sun;
    if (hit && (best === null || Math.abs(i - HALF) < Math.abs(best - HALF))) best = i;
  }
  return best === null ? now : now + (best - HALF) * STEP;
}

/** The choice in a running level. go = { clouds: the level's clouds or null, sky(day) -> a made-up source for them, sunAt(ms), rain(w) with what falls or null, changed() when the fog on the road may be another }. */
export function createOutlook({ storage = null, go, now = Date.now, beta = false }) {
  let value = readOutlook(storage, beta), on = 'real', shift = null;
  const weather = () => of(WEATHERS, value.weather);
  return {
    get value() { return { ...value }; }, /** What the clouds begin with */ get day() { return weather().day || null; },
    /** Fog on the road, or undefined for the level's own */ get fog() { return weather().fog; },
    /** The time it is there, or undefined for the real one. It goes on from the chosen hour, and starts() sets it back. */ get ms() { return shift === null ? undefined : now() + shift; },
    get words() { return outlookWords(value); },
    /** begun: the clouds were made with the chosen day already */ begun() { on = value.weather; go.rain(weather().rain || null); },
    /** At the start of a run, and whenever something is chosen. */
    apply() {
      const t = now(); shift = value.time === 'real' ? null : momentOf(value.time, t, go.sunAt) - t;
      if (on !== value.weather) { on = value.weather; const w = weather(); go.clouds?.swap(w.day ? go.sky(w.day) : go.clouds.real); go.rain(w.rain || null); }
      go.changed();
    },
    set(o) { value = outlookOf({ ...value, ...o }, beta); keepOutlook(storage, value, beta); this.apply(); },
    /** For the panel at the top (hilltop.js): two rows to pick from. */
    sections: (own) => [{ title: own ? 'Weather, just for you' : 'Weather', kind: 'outlook-weather', sel: value.weather, cards: weathersOf(beta), tight: true }, { title: own ? 'Time of day, just for you' : 'Time of day', kind: 'outlook-time', sel: value.time, cards: TIMES, tight: true }],
    /** A pick from those rows; false when it is not one of them. */
    picked(kind, id) { const k = /^outlook-(weather|time)$/.exec(kind)?.[1]; if (k) this.set({ [k]: id }); return !!k; },
  };
}
