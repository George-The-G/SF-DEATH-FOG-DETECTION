/* What stands around the map of a level (aloft.js): the same row at the top, switches at the right and weather at the bottom that San Francisco's map has (../../app.js, ../../ui/bare.css), in the same places, so that there is one map screen for
   every place. The runs of the level are listed at the top as the city's are; the View switch opens weather, hour and what is on the road. Looks: "the map of a level" in ../../city/city.css. Owns DOM only.
     const f = createMapFrame({ name, runs, go }); f.show(on); f.tick() about twice a second.
   runs: [{ id, name, stats, color, group }], in the order of the list.
   go = { pick(i) (-1: all of the level), fly(on), world(), skaters() -> are they shown, skaters(v), now() -> ms at the level, weather() -> promise of what readWeather() gives, or null,
     rows() -> [{ kind, title, sel, cards: [{ id, name }] }] of the View panel, choose(kind, id) }. */
import { ICON_LAYERS, ICON_PLAY, ICON_SKATER, ICON_WORLD } from '../../icons.js';
import { long, height, mphNum, speedUnit, fromF, rain } from '../core/units.js';
import { keepRows } from '../ui/rows.js';
import { deskButtons } from '../../desk.js';

const API = 'https://api.open-meteo.com/v1/forecast', AGAIN = 15 * 60e3; // the weather is asked for again after so long (ms)
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], fin = Number.isFinite;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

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
    <div class="lv-list" role="listbox" aria-label="Choose a run" hidden></div>
    <div class="lv-rail"><button type="button" data-a="skaters" aria-label="Skaters and traffic on the level">${ICON_SKATER}<span>Skaters</span></button><button type="button" data-a="world" aria-label="Zoom out to the Overworld: roads in other places">${ICON_WORLD}<span>World</span></button><button type="button" data-a="map" aria-expanded="false" aria-label="View: weather, time of day, traffic">${ICON_LAYERS}<span>View</span></button></div>
    <footer class="lv-dock"><section class="lv-set" aria-label="Map settings" hidden></section><div class="lv-line"><div class="lv-wx"></div><button type="button" class="lv-clock" aria-label="Time of day"><b></b><small></small></button></div></footer>`;
  const $ = (q) => root.querySelector(q), run = $('.lv-run'), fly = $('.lv-fly'), list = $('.lv-list'), set = $('.lv-set'), dock = $('.lv-dock'), [skaters, , map] = root.querySelectorAll('.lv-rail button'), wx = $('.lv-wx'), clock = $('.lv-clock');
  const offRows = keepRows(set);
  let sel = -1, flying = false, told = '', zone; // zone: where the level is, as the weather service says it; until then the reader's own
  const open = (what, on) => { what.hidden = !on; (what === list ? run : map).setAttribute('aria-expanded', String(on)); root.classList.toggle(what === list ? 'listing' : 'setting', on); doc.body.classList.toggle(what === list ? 'lv-listing' : 'lv-setting', on); measure(); };
  const shut = () => { if (!list.hidden) open(list, false); if (!set.hidden) open(set, false); };

  function head() {
    const r = runs[sel]; run.querySelector('b').textContent = r ? r.name : name; run.querySelector('small').textContent = r ? r.stats : runs.length > 1 ? 'Pick a run' : runs[0]?.stats || '';
    fly.hidden = !r && runs.length > 1; fly.querySelector('span').textContent = flying ? 'Exit' : 'Fly'; run.classList.toggle('picked', !!r); root.classList.toggle('flying', flying);
  }
  function rows() {
    const row = (i, title, stats, color) => `<button type="button" class="lv-row${i === sel ? ' on' : ''}" role="option" aria-selected="${i === sel}" data-i="${i}"><i style="${color ? `background:${esc(color)}` : ''}"></i><b>${esc(title)}</b><small>${esc(stats)}</small></button>`; let group = '';
    list.innerHTML = row(-1, name, 'All of it') + runs.map((r, i) => (r.group && r.group !== group ? `<h2>${esc(group = r.group)}</h2>` : '') + row(i, r.name, r.stats, r.color)).join('');
  }
  function settings() { set.innerHTML = `<button type="button" class="lv-grab" aria-label="Close"></button>${go.rows().map((s) => `<h2>${esc(s.title)}</h2><div class="lv-seg">${s.cards.map((c) => `<button type="button" data-k="${esc(s.kind)}" data-id="${esc(c.id)}" aria-pressed="${c.id === s.sel}">${esc(c.name)}</button>`).join('')}</div>`).join('')}`; const own = deskButtons(); if (own.length) { const d = doc.createElement('div'); d.className = 'lv-seg'; d.append(...own); set.append(d); } /* in the program for the computer only */ }
  function pick(i, tell = true) { sel = i; flying = false; head(); shut(); if (tell) go.pick(i); }

  run.onclick = () => { if (list.hidden) { rows(); open(set, false); } open(list, list.hidden); };
  list.onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) pick(+b.dataset.i); };
  fly.onclick = () => { shut(); if (sel < 0) { sel = 0; } flying = !flying; head(); go.fly(flying); };
  skaters.onclick = () => { go.skaters(!go.skaters()); switches(); };
  $('[data-a="world"]').onclick = () => { shut(); go.world(); };
  const settle = () => { if (set.hidden) { settings(); open(list, false); } open(set, set.hidden); };
  map.onclick = clock.onclick = settle;
  set.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (!b.dataset.k) { open(set, false); return; } go.choose(b.dataset.k, b.dataset.id); const { k, id } = b.dataset, top = set.scrollTop; settings(); set.scrollTop = top; set.querySelector(`[data-k="${k}"][data-id="${id}"]`)?.focus({ preventScroll: true }); told = ''; tick(); };
  const switches = () => { const on = go.skaters(); skaters.classList.toggle('on', on); skaters.setAttribute('aria-pressed', String(on)); };

  /* the pins and the bar of the map (../../city/guide.js) stand clear of the row and the weather */
  function measure() { if (root.hidden) return; const s = doc.body.style; s.setProperty('--top-h', `${$('.lv-top').offsetHeight}px`); s.setProperty('--cl-dock', `${Math.max(0, innerHeight - dock.querySelector('.lv-line').getBoundingClientRect().top)}px`); }
  const away = (e) => { if (!root.hidden && !e.target.closest?.('.lv-list, .lv-run, .lv-dock, .lv-rail')) shut(); };
  function tick() { const c = clockOf(go.now(), zone), t = c.time + c.day; if (t !== told) { told = t; clock.firstChild.textContent = c.time; clock.lastChild.textContent = c.day; } }
  async function weather() { const w = await go.weather(); if (w?.zone) { zone = w.zone; tick(); } wx.innerHTML = w ? `<b>${w.temp}°</b><span>${w.rest.map(([k, v]) => `<span>${k ? `<i>${k}</i> ` : ''}${esc(v)}</span>`).join('')}</span>` : ''; measure(); }
  return {
    root, tick, pick, shut, get open() { return !list.hidden || !set.hidden; }, get selected() { return sel; },
    /** The flight is over by itself. */ landed() { if (flying) { flying = false; head(); } },
    show(on) {
      if (on === !root.hidden) return; if (on) { doc.body.append(root); root.hidden = false; head(); switches(); told = ''; tick(); weather(); measure(); addEventListener('resize', measure); doc.addEventListener('pointerdown', away); } else { shut(); root.hidden = true; for (const p of ['--top-h', '--cl-dock']) doc.body.style.removeProperty(p); removeEventListener('resize', measure); doc.removeEventListener('pointerdown', away); }
    },
    dispose() { this.show(false); offRows(); root.remove(); },
  };
}
