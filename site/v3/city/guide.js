/* What you read and tap while looking at the city from above: one bar to start skating, pins for the places to go, and a small card for the pin you tapped.
   Choosing a run is the job of the app's own route picker (#rbtn): there is no second list of runs here. Every pin is a place in the open world, and from
   its card you are guided there from where your skater stands, or land beside it. With host.spotCards the card names no activities (they are met on the
   street): it takes you there or flies the camera there, and the film and bumper cars, parked just below a hilltop, have no pin of their own. "All modes" starts a mode at once; it is a shortcut for testing.
   A level outside San Francisco has the same bar, pins and cards (level, from game/open/aloft.js): its checkpoints and parked cars at every height, and Back in place of the list of modes.
   Owns DOM only: nothing here is in the scene, and what a choice does is handed in. */
import { NAMES } from './above.js';
import { gather } from './cluster.js';
import { spotRoute } from './levels.js';
import { ICON_SKATER } from '../icons.js';
import { shortName } from '../game/world/activities.js';
import { createMe } from '../game/open/me.js';
import { farWords } from '../game/open/crew.js';
import { pinchOver } from './outward.js';

const FAR = 25000, CLOSE = 1900, PICKED = 6000, NEAREST = 160; // camera distances (m): names of the runs from CLOSE to FAR, every place from NEAREST to CLOSE, and those of the picked run up to PICKED
const FLY_OUT = 430, FLY_UP = 420;                              // where a flight to a place ends: this far back and above it (m), near enough to see it and too far to land
const PLACE = { up: ['Parked cars', 'Cars', 1], hill: ['Hilltop', 'Ride', 0], ride: ['Bus stop', 'Bus', 1], film: ['Film car', 'Film', 2], bumper: ['Bumper car', 'Bumper', 3] }; // name, word on the pin, and which pin the others are gathered under when they would cover each other
const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; if (tag === 'button') e.type = 'button'; return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** host = cityHost(). levels = makeLevels(). places = the activities of world/activities.js, grouped by place. modes = the modes' meta.
    conditions(route) -> words. land(route, goal), dropIn(), play(modeId, route): the ways down. goal() -> the place being guided to, or ''.
    crew() -> the friends one is online with (game/open/crew.js) or null, visit(id): down to one of them.
    offer() -> the event one of them has offered, or null.
    level = { name(q), word(q), words(q): what a place is called, on its pin and in its card; land(q): down to it; last(): where your skater is; here(): what lies in the middle of the map, in words; back(): down to your skater; picked() -> { index, name, route }: the run picked at the top, or null } or null in the city. */
export function createGuide({ host, world, levels, places, above, conditions, land, dropIn, play, modes, goal, crew = () => null, visit = () => {}, offer = () => null, level = null }) {
  const { THREE, camera, controls } = host, v = new THREE.Vector3();
  const bar = el('div', 'cl-bar', `<button type="button" class="cl-drop"><b>${ICON_SKATER}Start skating</b><small></small></button><button type="button" class="cl-all">${level ? 'Back' : 'All modes'}</button><button type="button" class="cl-x" aria-label="Hide skaters and traffic">×</button>`);
  const card = el('div', 'cl-card'), pins = el('div', 'cl-pins'), [drop, allBtn, off] = bar.children, sub = drop.lastElementChild;
  bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Street life'); document.body.append(pins, bar, card); card.hidden = true;
  pins.addEventListener('wheel', (e) => { e.preventDefault(); host.controls?.domElement?.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false }); // a name under the mouse does not stop the zoom
  const unhook = host.controls?.domElement ? pinchOver(pins, host.controls.domElement) : () => {};
  let acts = [], shown = true, me = null, sel = -2, timer = 0;

  const picked = () => (level ? level.picked?.() : levels.find((L) => L.index === host.selected())) || null;
  const nearest = (x, z) => levels.reduce((b, L) => { const p = L.route.project(x, z); return p.d < b.d ? { d: p.d, L } : b; }, { d: Infinity, L: null });
  /* where your skater was left, as the open world saved it on this device */
  const lastSpot = () => { if (level) return level.last(); let s = null; try { s = localStorage; } catch { /* blocked */ } return createMe({ storage: s }).data.at; };

  // @sec: the bar
  function refresh() { const L = picked(); sel = host.selected(); const t = level ? (L ? L.name : level.here()) : L ? `Top of ${L.name}: ${conditions(L.route)}` : 'Middle of the map'; if (sub.textContent !== t) sub.textContent = t; measure(); }
  drop.onclick = () => { const L = picked(); if (L) land(L.route); else dropIn(); };
  off.onclick = () => document.getElementById('lifebtn').click();
  allBtn.onclick = () => {
    if (level) { level.back(); return; }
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

  const beside = (o, h = null, to) => { const route = spotRoute(world, o.x, o.z, h); if (route) land(route, to); else message('No street here.'); };
  const WHAT = { up: 'Get in and drive back up.', hill: 'Hill run, race and group run start here.', ride: 'Ride the bus up, or take the wheel.', film: 'Drive the film car behind a skater coming down.', bumper: 'Push your way down the hill.' };
  /// The camera flies to a place and stays above it, coming from the side it is on now.
  function flyOver(a) {
    const t = new THREE.Vector3(a.x, host.heightAt(a.x, a.z), a.z), d = camera.position.clone().sub(controls.target).setY(0);
    host.flyTo((d.lengthSq() ? d.setLength(FLY_OUT) : d.set(0, 0, FLY_OUT)).setY(FLY_UP).add(t), t, 1800); host.invalidate(4);
  }
  /* the run of the city that something belongs to, and the name of a place that is a checkpoint on one, or '' */
  const runOf = (a) => a.route.of || a.level, stopOf = (q) => (!level && q[0].kind === 'hill' && q.every((a) => a.route.of) ? q[0].route.from.name : ''), carsAt = (q) => (q[0].kind === 'up' && q.find((a) => a.route.to)?.route.to.name) || '';
  function placeCard(q) {
    if (level) { open(esc(level.name(q)), esc(level.words(q)), [{ label: 'Take me there', go: () => level.land(q) }, { label: 'Fly there', go: () => flyOver(q[0]) }]); return; }
    const a = q[0], runs = [...new Set(q.map(runOf))].map((id) => levels.find((L) => L.id === id).name), at = lastSpot(), list = [{ label: 'Drop in here', go: () => beside(a) }];
    const where = `${a.kind === 'ride' ? 'At the foot of' : carsAt(q) ? `${esc(carsAt(q))}, on` : 'On'} ${esc(runs.join(', ').replace(/, ([^,]*)$/, ' and $1'))}.`;
    if (host.spotCards) { open(esc(stopOf(q)) || PLACE[a.kind][0], where, [{ label: 'Take me there', go: () => beside(a) }, { label: 'Fly there', go: () => flyOver(a) }]); return; }
    if (at) list.unshift({ label: 'Guide me there', go: () => beside(at, at.h, a.place) });
    open(esc(stopOf(q)) || PLACE[a.kind][0], `${where} ${WHAT[a.kind]}`, list);
  }
  const where = (L, d) => (L && d < 120 ? `On ${esc(L.zone ? `${L.name}, ${L.zone}` : L.name)}.` : level ? 'On a side road.' : 'Out in the city.');
  /// The card for something that moves, tapped on the map.
  function thing(o) {
    const { L, d } = nearest(o.x, o.z), skater = o.type === 'skater';
    open(skater ? 'Skater' : NAMES[o.kind], where(L, d), [{ label: skater ? 'Skate with them' : 'Drop in here', go: () => beside(o, skater ? o.h : null) }]);
  }

  // @sec: friends
  const metres = (o) => { const at = lastSpot(), d = at ? Math.hypot(o.x - at.x, o.z - at.z) : 0; return !at ? '' : d < 60 ? ' Right by your skater.' : ` ${farWords(d)} from your skater.`; };
  function friend(q) { if (q.map) { open(esc(q.name), 'Looking at the map too. This is where they left the street.', []); return; } const { L, d } = nearest(q.p.x, q.p.z); open(esc(q.name), where(L, d) + metres(q.p), [{ label: `Go to ${q.name}`, go: () => visit(q.id) }]); }
  /* what friends ask of us while we look at the map: to join an event, or to come (Regroup). An event is joined at once, for it waits only seconds; the way down leads to where our skater stands, and from there it begins */
  let offered = 0;
  function call() {
    const o = shown ? offer() : null; if (o && o.id !== offered) { offered = o.id; open(esc(o.name), `${esc(o.words)}.`, [{ label: 'Join', go: () => { o.act(); const s = lastSpot(); if (s) beside(s, s.h); else dropIn(); } }]); return; }
    const c = shown && card.hidden ? crew()?.caller : null; if (!c) return; crew().heard(c.id); open(`${esc(c.name)} calls you`, 'Your crew meets there.', [{ label: 'Join', go: () => visit(c.id) }]); }

  // @sec: pins. Those that would cover each other share one pin with a count ("Ride +2"); tapping it lists them.
  const pin = (o, cls, html, title) => { const b = el('button', `cl-pin ${cls}`, `${html}<span class="n"></span>`); b.title = title; b.setAttribute('aria-label', title); b.hidden = true; pins.append(b); return Object.assign(o, { pin: b, title, count: b.lastElementChild, x: 0, y: 0, lead: null, size: 1, half: 30, said: '' }); };
  const you = pin({ at: null, solo: true }, 'cl-you', 'You', 'Your skater: skate on from here');
  you.pin.onclick = () => { if (level) { level.back(); return; } const s = lastSpot(); if (s) beside(s, s.h); };
  const COLOR = { hill: '#ff8ad6', ride: '#5ef2ff', up: '#5ef2ff', film: '#c4adff', bumper: '#ff9d5c' };
  const named = (level ? [] : levels).map((L) => pin({ at: L.route.start, color: L.color, go: () => host.select(L.index) }, '', `<i style="background:${esc(L.color)}"></i>${esc(L.name)}`, L.name));
  const spots = places.filter((q) => !(host.spotCards && (q[0].kind === 'film' || q[0].kind === 'bumper'))).map((q) => { const [name, word, order] = PLACE[q[0].kind], run = shortName(q[0].route.name); return pin({ at: q[0], q, order, color: COLOR[q[0].kind], go: () => placeCard(q) }, 'cl-place', level ? esc(level.word(q)) : esc(stopOf(q)) || word, level ? level.name(q) : stopOf(q) ? `${stopOf(q)}, on ${shortName(levels.find((L) => L.id === q[0].route.of).name)}` : q[0].kind === 'up' && q[0].route.to && q[0].route.to.id !== 'bottom' ? `${name}, ${q[0].route.to.name}`: q[0].kind === 'hill' ? `Top of ${run}` : `${name}, ${run}`); }).sort((a, b) => a.order - b.order);
  const mates = new Map(), all = [you, ...named, ...spots], seen = []; let top = 76, low = 0;
  const listed = (o) => seen.filter((p) => p.lead === o);
  for (const o of all) { o.pin.style.setProperty('--c', o.color || '#fff'); if (o !== you) o.pin.onclick = () => { const q = listed(o); if (q.length > 1) open(`${q.length} ${o.order === undefined ? 'runs' : 'places'} close together`, '', q.map((p) => ({ label: p.title, go: p.go })), true); else o.go(); }; }
  /* the pin's count and the colours of everything it stands for, as a line under it */
  /* one pin for each friend, with their name */
  function meet() {
    const list = crew()?.mates || []; for (const [id, o] of mates) if (!list.some((q) => q.id === id)) { o.pin.remove(); mates.delete(id); all.splice(all.indexOf(o), 1); }
    for (const q of list) {
      let o = mates.get(q.id); if (!o) { o = pin({ solo: true, color: '#5ef2ff' }, 'cl-you cl-mate', '<b dir="auto"></b><em>▲</em>', ''); o.pin.style.setProperty('--c', o.color); o.pin.onclick = () => friend(o.q); mates.set(q.id, o); all.splice(1, 0, o); }
      o.q = q; o.at = q.p; if (o.title !== q.name) { o.title = q.name; o.pin.firstElementChild.textContent = q.name; } o.pin.classList.toggle('away', !!q.map);
    }
  }
  function tell(o) {
    const q = listed(o), said = q.map((p) => p.title).join(', '); if (said === o.said) return; o.said = said;
    const n = q.length; o.count.textContent = n > 1 ? `+${n - 1}` : ''; o.pin.setAttribute('aria-label', said); o.pin.title = said; o.pin.hidden = false; o.half = o.pin.offsetWidth / 2 + 6; // measured only when its words change
    o.pin.style.borderImage = n > 1 ? `linear-gradient(90deg, ${q.map((p, i) => `${p.color} ${i / n * 100}% ${(i + 1) / n * 100}%`).join(', ')}) 1` : '';
  }
  /* a friend who is off the picture stands at its edge, with an arrow to where they are. v = their place in the world */
  function edge(o, w, h) {
    v.applyMatrix4(camera.matrixWorldInverse); const behind = v.z > -1, sx = v.x; if (!behind) v.applyMatrix4(camera.projectionMatrix);
    const x = behind ? w / 2 + (sx / Math.max(1, Math.hypot(sx, v.z))) * w : (v.x * 0.5 + 0.5) * w, y = behind ? h * 2 : (0.5 - v.y * 0.5) * h - 26; // what is behind the camera is below the picture: the map is seen from above
    o.x = Math.max(o.half, Math.min(w - o.half, x)); o.y = Math.max(top + 27, Math.min(low - 1, y)); const off = Math.abs(o.x - x) > o.half || Math.abs(o.y - y) > 30;
    if (off !== o.off) { o.off = off; o.pin.classList.toggle('off', off); o.said = ''; } if (off) o.pin.children[1].style.transform = `rotate(${Math.atan2(x - o.x, o.y - y).toFixed(2)}rad)`; seen.push(o);
  }
  /* pins stay between the top row and the bar */
  function measure() { top = (parseFloat(getComputedStyle(document.body).getPropertyValue('--top-h')) || 64) + 12; low = bar.getBoundingClientRect().top || innerHeight - 190; low -= 8; }
  function update(dist) {
    if (host.selected() !== sel) { close(); refresh(); }
    const w = innerWidth, h = innerHeight, to = goal(), L1 = picked(), here = (o) => dist > NEAREST && (level || dist < CLOSE || (dist < PICKED && !!L1 && o.q.some((a) => runOf(a) === L1.id))), far = dist < FAR && dist > NEAREST; seen.length = 0;
    meet();
    const put = (o, up, on, keep = false) => {
      if (!on) return; v.set(o.at.x, host.heightAt(o.at.x, o.at.z) + up, o.at.z); if (keep) { edge(o, w, h); return; } v.project(camera); if (v.z >= 1 || Math.abs(v.x) >= 0.96) return;
      o.x = Math.max(o.half, Math.min(w - o.half, (v.x * 0.5 + 0.5) * w)); o.y = (0.5 - v.y * 0.5) * h - 26; if (o.y > top + 26 && o.y < low) seen.push(o);
    };
    you.at = me; put(you, 14, !!me && far); for (const o of mates.values()) put(o, 14, dist > NEAREST, true);
    for (const s of spots) if (s.at.place === to) put(s, 14, far); // where you are going comes first
    for (const L of named) put(L, 12, dist >= CLOSE && dist < FAR && host.selected() < 0);
    for (const s of spots) { const on = s.at.place === to; s.pin.classList.toggle('to', on); if (!on) put(s, 14, here(s)); }
    gather(seen, top + 26);
    for (const o of all) { const on = o.lead === o && seen.includes(o); o.pin.hidden = !on; if (on) { tell(o); o.pin.style.transform = `translate(-50%,-100%) translate(${o.x}px,${o.y}px)`; } }
  }

  return {
    /// About once a second while the map is up and nobody is on the way down.
    call, update, refresh, thing, message, close,
    /// Shown while the city is seen from above.
    show(on) { shown = on; bar.hidden = pins.hidden = !on; document.body.classList.toggle('cl-live', on); close(); if (on) { me = lastSpot(); if (level) allBtn.hidden = !me; refresh(); } },
    get shown() { return shown; }, /** Has a skater of this device been on the street here? */ get been() { return !!lastSpot(); },
    dispose() { unhook(); clearTimeout(timer); for (const e of [pins, bar, card]) e.remove(); document.body.classList.remove('cl-live'); },
  };
}
