/* What you read and tap while looking at the city from above: one bar to drop in, pins for the places to go, and a small card for the pin you tapped.
   Choosing a run is the job of the app's own route picker (#rbtn): there is no second list of runs here. Every pin is a place in the open world, and from
   its card you are guided there from where your skater stands, or land beside it. "All modes" starts a mode at once; it is a shortcut for testing.
   Owns DOM only: nothing here is in the scene, and what a choice does is handed in. */
import { NAMES } from './above.js';
import { spotRoute } from './levels.js';
import { shortName } from '../game/world/activities.js';
import { createMe } from '../game/open/me.js';

const FAR = 25000, CLOSE = 1900, NEAREST = 160; // camera distances (m): names of the runs from CLOSE to FAR, places from NEAREST to CLOSE
const PLACE = { hill: ['Hilltop', 'Ride', 0], ride: ['Bus stop', 'Bus', 1], film: ['Film car', 'Film', 2], bumper: ['Bumper car', 'Bumper', 3] }; // name, word on the pin, and which pin stays when two would cover each other
const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; if (tag === 'button') e.type = 'button'; return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** host = cityHost(). levels = makeLevels(). places = the activities of world/activities.js, grouped by place. modes = the modes' meta.
    conditions(route) -> words. land(route, goal), dropIn(), play(modeId, route): the ways down. goal() -> the place being guided to, or ''. */
export function createGuide({ host, world, levels, places, above, conditions, land, dropIn, play, modes, goal }) {
  const { THREE, camera, controls } = host, taken = [], v = new THREE.Vector3(); // taken: where the pins on screen are, x and y in turn
  const bar = el('div', 'cl-bar', '<button type="button" class="cl-drop"><b>Drop in</b><small></small></button><button type="button" class="cl-all">All modes</button><button type="button" class="cl-x" aria-label="Turn street life off">×</button>');
  const card = el('div', 'cl-card'), pins = el('div', 'cl-pins'), [drop, allBtn, off] = bar.children, sub = drop.lastElementChild;
  bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Street life'); document.body.append(pins, bar, card); card.hidden = true;
  let acts = [], shown = true, me = null, sel = -2, timer = 0;

  const picked = () => levels.find((L) => L.index === host.selected()) || null;
  const nearest = (x, z) => levels.reduce((b, L) => { const p = L.route.project(x, z); return p.d < b.d ? { d: p.d, L } : b; }, { d: Infinity, L: null });
  /* where your skater was left, as the open world saved it on this device */
  const lastSpot = () => { let s = null; try { s = localStorage; } catch { /* blocked */ } return createMe({ storage: s }).data.at; };

  // @sec: the bar
  function refresh() { const L = picked(); sel = host.selected(); const t = L ? `Top of ${L.name}: ${conditions(L.route)}` : 'Middle of the map'; if (sub.textContent !== t) sub.textContent = t; }
  drop.onclick = () => { const L = picked(); if (L) land(L.route); else dropIn(); };
  off.onclick = () => document.getElementById('lifebtn').click();
  allBtn.onclick = () => {
    const L = picked() || nearest(controls.target.x, controls.target.z).L; if (!L) return;
    open('All modes', `On ${esc(L.name)}. Pick another run at the top of the screen.`, modes.filter((m) => !m.hidden).map((m) => ({ label: m.name, go: () => play(m.id, L.route) })), true);
  };

  // @sec: the card
  function open(title, text, list, even = false) {
    clearTimeout(timer); acts = list; card.hidden = false;
    card.innerHTML = `<div class="cl-head"><b>${title}</b><button type="button" class="cl-x" data-x aria-label="Close">×</button></div><p class="cl-sub">${text}</p><div class="cl-acts">${list.map((a, i) => `<button type="button" data-i="${i}"${i || even ? '' : ' class="main"'}>${esc(a.label)}</button>`).join('')}</div>`;
  }
  const close = () => { card.hidden = true; };
  card.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if ('x' in b.dataset) { close(); return; } const a = acts[+b.dataset.i]; if (a) { close(); a.go(); } });
  /// One line of text in the card. It goes away by itself unless `stay`.
  function message(t, stay = false) { clearTimeout(timer); acts = []; card.hidden = false; card.innerHTML = `<p class="cl-sub">${esc(t)}</p>`; if (!stay) timer = setTimeout(close, 4000); }

  const beside = (o, h = null) => { const route = spotRoute(world, o.x, o.z, h); if (route) land(route); else message('No street here.'); };
  const WHAT = { hill: 'Hill run, race and group run start here.', ride: 'Ride the bus up, or take the wheel.', film: 'Drive the film car behind a skater coming down.', bumper: 'Push your way down the hill.' };
  function placeCard(q) {
    const a = q[0], runs = [...new Set(q.map((o) => o.level))].map((id) => levels.find((L) => L.id === id).name), at = lastSpot(), list = [{ label: 'Drop in here', go: () => beside(a) }];
    if (at) list.unshift({ label: 'Guide me there', go: () => land(spotRoute(world, at.x, at.z, at.h), a.place) });
    open(PLACE[a.kind][0], `${a.kind === 'ride' ? 'At the foot of' : 'On'} ${esc(runs.join(', ').replace(/, ([^,]*)$/, ' and $1'))}. ${WHAT[a.kind]}`, list);
  }
  /// The card for something that moves, tapped on the map.
  function thing(o) {
    const { L, d } = nearest(o.x, o.z), skater = o.type === 'skater';
    open(skater ? 'Skater' : NAMES[o.kind], L && d < 120 ? `On ${esc(L.name)}, ${esc(L.zone)}.` : 'Out in the city.', [{ label: skater ? 'Skate with them' : 'Drop in here', go: () => beside(o, skater ? o.h : null) }]);
  }

  // @sec: pins
  const pin = (cls, html, title, go) => { const b = el('button', `cl-pin ${cls}`, html); b.title = title; b.setAttribute('aria-label', title); b.onclick = go; pins.append(b); return b; };
  const you = pin('cl-you', 'You', 'Your skater: skate on from here', () => { const s = lastSpot(); if (s) land(spotRoute(world, s.x, s.z, s.h)); });
  const named = levels.map((L) => ({ at: L.route.start, pin: pin('', `<i style="background:${esc(L.color)}"></i>${esc(L.name)}`, L.name, () => host.select(L.index)) }));
  const spots = places.map((q) => ({ q, at: q[0], pin: pin(`cl-place k-${q[0].kind}`, PLACE[q[0].kind][1], q[0].kind === 'hill' ? `Top of ${shortName(q[0].route.name)}` : PLACE[q[0].kind][0], () => placeCard(q)) })).sort((a, b) => PLACE[a.at.kind][2] - PLACE[b.at.kind][2]);
  function update(dist) {
    if (host.selected() !== sel) { refresh(); close(); }
    const w = innerWidth, h = innerHeight, to = goal(); let n = 0;
    const put = (p, q, up, seen, lift = 0) => {
      if (seen) { v.set(q.x, host.heightAt(q.x, q.z) + up, q.z).project(camera); seen = v.z < 1 && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.9; }
      const x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h - lift;
      for (let i = 0; seen && lift && i < n; i += 2) if (Math.abs(taken[i] - x) < 66 && Math.abs(taken[i + 1] - y) < 34) seen = false; // left out until you come closer
      if (seen) { taken[n++] = x; taken[n++] = y; p.style.transform = `translate(-50%,-100%) translate(${x}px,${y}px)`; }
      p.hidden = !seen;
    };
    const close1 = dist < CLOSE;
    put(you, me || v, 14, !!me && dist < FAR && dist > NEAREST, 26);
    for (const s of spots) if (s.at.place === to) put(s.pin, s.at, 14, dist < FAR && dist > NEAREST, 26); // where you are going comes first
    for (const L of named) put(L.pin, L.at, 12, !close1 && dist < FAR && host.selected() < 0, 1);
    for (const s of spots) { const on = s.at.place === to; s.pin.classList.toggle('to', on); if (!on) put(s.pin, s.at, 14, close1 && dist > NEAREST, 26); }
  }

  return {
    update, refresh, thing, message, close,
    /// Shown while the city is seen from above.
    show(on) { shown = on; bar.hidden = pins.hidden = !on; document.body.classList.toggle('cl-live', on); close(); if (on) { me = lastSpot(); refresh(); } },
    get shown() { return shown; },
  };
}
