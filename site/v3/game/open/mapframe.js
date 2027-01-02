/* What stands around the map of a level (aloft.js): the same row at the top, buttons at the right and weather at the bottom that San Francisco's map has (../../app.js, ../../ui/bare.css), in the same places. The View panel and the list of
   runs are the very same for every place (../../ui/mapview.js). Looks: "the map of a level" in ../../city/city.css, and ../../ui/mapview.css. Owns DOM only.
     const f = createMapFrame({ name, runs, go }); f.show(on); f.tick() about twice a second.
   runs: [{ id, name, stats, color, group }], in the order of the list.
   go = { pick(i) (-1: all of the level), fly(on), world(), now() -> ms at the level, weather() -> promise of what readWeather() gives, or null,
     parts() -> what the View panel has of this level (../../ui/parts.js), choose(id, v), camera, settings(back): the one Settings page, back() once it is left }. */
import { ICON_LAYERS, ICON_PLAY, ICON_WORLD } from '../../icons.js';
import { long, height, mphNum, speedUnit, fromF, rain, onUnits } from '../core/units.js';
import { createMapView, runRows } from '../../ui/mapview.js';
import { esc } from '../../ui/parts.js';
import { deskActs } from '../../desk.js';

const API = 'https://api.open-meteo.com/v1/forecast', AGAIN = 15 * 60e3; // the weather is asked for again after so long (ms)
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], fin = Number.isFinite;
const TIME = 'outlook-time'; // the clock opens View there

/** The answer of Open-Meteo as the line at the bottom has it, null when there is no temperature in it. */
export function readWeather(j) {
  const c = j?.current; if (!fin(c?.temperature_2m)) return null; const rest = [];
  if (fin(c.dew_point_2m)) rest.push(['dew', `${Math.round(fromF(c.dew_point_2m))}°`]);
  if (fin(c.wind_speed_10m)) rest.push(['', `${fin(c.wind_direction_10m) ? `${COMPASS[Math.round(c.wind_direction_10m / 45) % 8]} ` : ''}${Math.round(mphNum(c.wind_speed_10m))} ${speedUnit()}`]);
  if (fin(c.cloud_cover)) rest.push(['cloud', `${Math.round(c.cloud_cover)}%`]);
  if (fin(c.precipitation)) rest.push(['rain', `${rain(c.precipitation)}/h`]);
  return { temp: Math.round(fromF(c.temperature_2m)), rest, zone: j.timezone || undefined };
}
/** Asks for the weather at a place now; the same answer for AGAIN ms. */
export function weatherAt({ lat, lon, get = (u) => fetch(u), now = Date.now }) {
  let at = -Infinity, last = null; if (!fin(lat) || !fin(lon)) return () => Promise.resolve(null);
  return () => { if (now() - at > AGAIN) { at = now(); last = get(`${API}?latitude=${lat}&longitude=${lon}&current=temperature_2m,dew_point_2m,wind_speed_10m,wind_direction_10m,cloud_cover,precipitation&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto`).then((r) => (r.ok ? r.json() : null)).catch(() => null); last.then((j) => { if (!readWeather(j)) at = now() - AGAIN + 60e3; }); } return last.then(readWeather); }; // the answer is kept as it came: its words follow the units in force
}
/** The clock as San Francisco's map writes it: { time: '04:00', day: 'Fri Oct 2 PDT' } */
export function clockOf(ms, zone) {
  const part = (o) => new Intl.DateTimeFormat('en-US', { timeZone: zone, ...o }).formatToParts(ms), get = (p, t) => p.find((q) => q.type === t)?.value || '', a = part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), b = part({ weekday: 'short', month: 'short', day: 'numeric', timeZoneName: 'short' });
  return { time: `${get(a, 'hour')}:${get(a, 'minute')}`, day: ['weekday', 'month', 'day', 'timeZoneName'].map((t) => get(b, t)).join(' ') };
}
/** The runs of a level for the list: every place to drop in, with the longest way down from there. choices: ../world/runs.js */
export function runsOf(routes, choices, shortName) {
  const roads = routes.filter((r) => !r.of), far = (r) => `${long(r.length)} · ${height(r.drop)} drop`; // as San Francisco's list has it
  return roads.flatMap((road) => {
    const all = choices(routes, road), named = all.starts.length > 1 || all.starts[0]?.name !== 'Top';
    return all.starts.map((s) => {
      const longest = routes.filter((r) => (r.of || r.id) === road.id && (r.from?.id || 'top') === s.id).reduce((a, b) => (b.length > a.length ? b : a), s.run), to = longest.to?.name || all.ends.at(-1)?.name;
      return { id: longest.id, route: longest, name: named ? s.name : shortName(road.name), stats: `${named && to ? `To ${to} · ` : ''}${far(longest)}`, color: road.color, group: named && roads.length > 1 ? shortName(road.name) : '' };
    });
  });
}

export function createMapFrame({ doc = document, name, runs, go }) {
  const root = doc.createElement('div'); root.className = 'lv-map'; root.hidden = true;
  root.innerHTML = `<header class="lv-top"><button type="button" class="lv-run" aria-haspopup="listbox" aria-expanded="false"><span><b></b><small></small></span><i aria-hidden="true">▾</i></button><button type="button" class="lv-fly" hidden aria-label="Fly along the run">${ICON_PLAY}<span>Fly</span></button></header>
    <div class="lv-rail"><button type="button" data-a="world" aria-label="Zoom out to the Overworld: roads in other places">${ICON_WORLD}<span>World</span></button><button type="button" data-a="map" data-view aria-expanded="false" aria-label="View: weather, time, what the map shows, Settings">${ICON_LAYERS}<span>View</span></button></div>
    <footer class="lv-dock"><div class="lv-line"><div class="lv-wx"></div><button type="button" class="lv-clock" data-view aria-label="Time of day"><b></b><small></small></button></div></footer>`;
  const $ = (q) => root.querySelector(q), run = $('.lv-run'), fly = $('.lv-fly'), dock = $('.lv-dock'), map = $('[data-a="map"]'), wx = $('.lv-wx'), clock = $('.lv-clock'), list = doc.createElement('div');
  list.className = 'mv-list lv-list'; list.hidden = true; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Choose a run'); root.append(list);
  let sel = -1, flying = false, told = '', zone; // zone: where the level is, as the weather service says it; until then the reader's own
  const view = createMapView({ doc, camera: go.camera, parts: () => [...go.parts(), { t: 'head', label: 'More' }, { t: 'row', id: 'settings', label: 'Settings' }, ...deskActs(doc.defaultView).map((d) => ({ t: 'row', id: d.id, label: d.label }))],
    set(id, v) { go.choose(id, v); told = ''; tick(); }, act(id) { if (id === 'settings') go.settings(() => view.open('settings')); else deskActs(doc.defaultView).find((d) => d.id === id)?.go(); return true; },
    changed(on) { map.setAttribute('aria-expanded', String(on)); if (on) listed(false); } });
  const listed = (on) => { if (on === !list.hidden) return; if (on) { view.close(); list.innerHTML = runRows([{ i: -1, name, stats: 'All of it' }, ...runs.map((r, i) => ({ i, ...r }))], sel); } list.hidden = !on; run.setAttribute('aria-expanded', String(on)); doc.body.classList.toggle('lv-listing', on); measure(); };
  const shut = () => { listed(false); view.close(); };

  function head() {
    const r = runs[sel]; run.querySelector('b').textContent = r ? r.name : name; run.querySelector('small').textContent = r ? r.stats : runs.length > 1 ? 'Pick a run' : runs[0]?.stats || '';
    fly.hidden = !r && runs.length > 1; fly.querySelector('span').textContent = flying ? 'Exit' : 'Fly'; run.classList.toggle('picked', !!r); root.classList.toggle('flying', flying);
  }
  function pick(i, tell = true) { sel = i; flying = false; head(); shut(); if (tell) go.pick(i); }

  run.onclick = () => listed(list.hidden);
  list.onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) pick(+b.dataset.i); };
  fly.onclick = () => { shut(); if (sel < 0) { sel = 0; } flying = !flying; head(); go.fly(flying); };
  $('[data-a="world"]').onclick = () => { shut(); go.world(); };
  map.onclick = () => view.toggle(); clock.onclick = () => view.toggle(TIME);

  /* the pins and the bar of the map (../../city/guide.js) stand clear of the row and the weather */
  function measure() { if (root.hidden) return; const s = doc.body.style; s.setProperty('--top-h', `${$('.lv-top').offsetHeight}px`); s.setProperty('--cl-dock', `${Math.max(0, innerHeight - dock.querySelector('.lv-line').getBoundingClientRect().top)}px`); }
  const away = (e) => { if (!root.hidden && !e.target.closest?.('.lv-list, .lv-run')) listed(false); };
  function tick() { const c = clockOf(go.now(), zone), t = c.time + c.day; if (t !== told) { told = t; clock.firstChild.textContent = c.time; clock.lastChild.textContent = c.day; } }
  async function weather() { const w = await go.weather(); if (w?.zone) { zone = w.zone; tick(); } wx.innerHTML = w ? `<b>${w.temp}°</b><span>${w.rest.map(([k, v]) => `<span>${k ? `<i>${k}</i> ` : ''}${esc(v)}</span>`).join('')}</span>` : ''; measure(); }
  const unitsOff = onUnits(() => { weather(); head(); });
  return {
    root, tick, pick, shut, get open() { return !list.hidden || view.on; }, get selected() { return sel; },
    /** The flight is over by itself. */ landed() { if (flying) { flying = false; head(); } },
    show(on) {
      if (on === !root.hidden) return; if (on) { doc.body.append(root); root.hidden = false; head(); told = ''; tick(); weather(); measure(); addEventListener('resize', measure); doc.addEventListener('pointerdown', away); } else { shut(); root.hidden = true; for (const p of ['--top-h', '--cl-dock']) doc.body.style.removeProperty(p); removeEventListener('resize', measure); doc.removeEventListener('pointerdown', away); }
    },
    dispose() { this.show(false); unitsOff?.(); view.dispose(); root.remove(); },
  };
}
