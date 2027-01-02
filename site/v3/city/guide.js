/* What you read and tap while looking at the city from above: one button to start skating, pins for the places to go, and a ring on the road where you would land.
   There is one way down, the button, and it always says from where. Tapping a pin, a road, a skater or a friend only chooses that start (choose()); nothing opens over the map. With nothing chosen it is the run picked at the top,
   and else the middle of the map. Who comes up from the street finds "Keep skating" there until they choose something else or move the map.
   Choosing a run is the job of the app's own route picker (#rbtn): there is no second list of runs here. Every pin is a place in the open world; the film and bumper cars, parked just below a hilltop, have none of their own and are met
   on the street. The card at the bottom is for what needs an answer: places too close together to tap, and what friends ask. "All modes" starts a mode at once; it is a shortcut for testing.
   A level outside San Francisco has the same (level, from game/open/aloft.js): its checkpoints and parked cars at every height, and Back in place of the list of modes.
   Owns DOM only: nothing here is in the scene, and what a choice does is handed in. */
import { gather } from './cluster.js';
import { spotRoute } from './levels.js';
import { ICON_SKATER } from '../icons.js';
import { shortName } from '../game/world/activities.js';
import { createMe } from '../game/open/me.js';
import { farWords } from '../game/open/crew.js';
import { pinchOver } from './outward.js';
import { reachAt } from './above.js';
import { keepRows } from '../game/ui/rows.js';

const FAR = 25000, CLOSE = 1900, PICKED = 6000, NEAREST = 160; // camera distances (m): names of the runs from CLOSE to FAR, every place from NEAREST to CLOSE, and those of the picked run up to PICKED
const FINGER = 26, STREETS = 2500;                              // a tap this near to a road means it (px), in the city from no further away than this (m)
const BESIDE = 150;                                             // parked cars this near to a checkpoint of a level have no pin of their own (m)
const PLACE = { up: ['Parked cars', 'Cars', 1], hill: ['Hilltop', 'Ride', 0], ride: ['Bus stop', 'Bus', 1], film: ['Film car', 'Film', 2], bumper: ['Bumper car', 'Bumper', 3] }; // name, word on the pin, and which pin the others are gathered under when they would cover each other
/** Is the map still where it was? a, b = { x, z, d }: the spot in the middle and how far away the camera is. Turning around that spot does not count. */
export const unmoved = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 5 && Math.abs(a.d - b.d) < .05 * a.d;
/** The ground under a spot of the screen, { x, z, d: how far from the camera }, or null. v: a THREE.Vector3 to work with. */
export function groundUnder(camera, heightAt, x, y, v) {
  const o = camera.position, d = v.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, .5).unproject(camera).sub(o).normalize(), above1 = (t) => o.y + d.y * t - heightAt(o.x + d.x * t, o.z + d.z * t); let a = 0, b = 0;
  for (let n = 0; n < 400; n++) { const h = above1(b); if (h <= 0) break; a = b; b += Math.max(2, h * .5); if (b > 20000 || n === 399) return null; }
  for (let n = 0; n < 14; n++) { const m = (a + b) / 2; if (above1(m) > 0) a = m; else b = m; }
  return { x: o.x + d.x * b, z: o.z + d.z * b, d: b };
}
const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; if (tag === 'button') e.type = 'button'; return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** host = cityHost(). levels = makeLevels(). places = the activities of world/activities.js, grouped by place. modes = the modes' meta.
    conditions(route) -> words. land(route), dropIn(), play(modeId, route): the ways down. goal() -> the place being guided to, or ''.
    crew() -> the friends one is online with (game/open/crew.js) or null, visit(id): down to one of them.
    offer() -> the event one of them has offered, or null.
    level = { name(q), word(q), words(q): what a place is called, on its pin and under the button; land(q): down to it; last(): where your skater is; at(x, z) -> { route, words }: the road there; back(): down to your skater;
    picked() -> { index, name, route }: the run picked at the top, or null; pick(q) -> does a run of the list begin at this place? Then it is picked, or no more if it was; unpick() } or null in the city. */
export function createGuide({ host, world, levels, places, above, conditions, land, dropIn, play, modes, goal, crew = () => null, visit = () => {}, offer = () => null, level = null }) {
  const { THREE, camera, controls } = host, v = new THREE.Vector3();
  const bar = el('div', 'cl-bar', `<button type="button" class="cl-drop"><b>${ICON_SKATER}<span>Start skating</span></b><small></small></button><button type="button" class="cl-all">${level ? 'Back' : 'All modes'}</button><button type="button" class="cl-x" aria-label="Hide skaters and traffic">×</button>`);
  const card = el('div', 'cl-card'), pins = el('div', 'cl-pins'), [drop, allBtn, off] = bar.children, sub = drop.lastElementChild, word = drop.querySelector('span'), ring = el('i', 'cl-ring');
  bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Street life'); document.body.append(pins, bar, card); card.hidden = true; pins.append(ring); ring.hidden = true;
  pins.addEventListener('wheel', (e) => { e.preventDefault(); host.controls?.domElement?.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false }); // a name under the mouse does not stop the zoom
  const unhook = host.controls?.domElement ? pinchOver(pins, host.controls.domElement) : () => {};
  const offRows = keepRows(card);
  let acts = [], shown = true, me = null, sel = -2, timer = 0;
  let want = null, aim = null, asked = 0; // want: the start that was tapped; aim: where the button leads now, { label, words, route (null: nowhere to stand), go, mid: the spot of the map it was worked out for, pin, hold: only until the map moves, follow() -> its words and route now, for what moves, or null once it is gone }

  const picked = () => (level ? level.picked?.() : levels.find((L) => L.index === host.selected())) || null;
  const nearest = (x, z) => levels.reduce((b, L) => { const p = L.route.project(x, z); return p.d < b.d ? { d: p.d, L } : b; }, { d: Infinity, L: null });
  /* where your skater was left, as the open world saved it on this device */
  const lastSpot = () => { if (level) return level.last(); let s = null; try { s = localStorage; } catch { /* blocked */ } return createMe({ storage: s }).data.at; };

  // @sec: the bar
  const middle = () => ({ x: controls.target.x, z: controls.target.z, d: camera.position.distanceTo(controls.target) });
  function aimed() {
    if (want) return want; const L = picked(); if (L) return { label: 'Start skating', words: !level ? `Top of ${L.name}: ${conditions(L.route)}` : L.index < 0 ? L.name : L.name === 'Top' ? 'From the top' : `From ${L.name}`, route: L.route, go: () => land(L.route) };
    const mid = middle(), q = level ? level.at(mid.x, mid.z) : { route: spotRoute(world, mid.x, mid.z), words: 'Middle of the map' };
    return { label: 'Start skating', words: q.route ? q.words : 'Move the map over a street', route: q.route, go: dropIn, mid };
  }
  /// What the button says and where the ring lies.
  function say() { if (want?.follow) { const now = want.follow(); if (now) Object.assign(want, now); else want = null; } aim = aimed(); asked = performance.now(); if (word.textContent !== aim.label) word.textContent = aim.label; if (sub.textContent !== aim.words) sub.textContent = aim.words; if (level) allBtn.hidden = !me || !!aim.mine; }
  function refresh() { sel = host.selected(); say(); measure(); }
  /// The button leads there from now on; null: back to the run at the top or the middle of the map.
  function choose(o) { want = o; if (o) level?.unpick(); close(); refresh(); host.invalidate(4); }
  /// The same without a tap: the choice has ended by itself, and a question that is open stays.
  const letGo = () => { want = null; refresh(); };
  drop.onclick = () => (aim || aimed()).go();
  off.onclick = () => document.getElementById('lifebtn').click();
  const list = level ? null : document.getElementById('rlist'), again = (e) => { if (e.target.closest('.ritem')) choose(null); }; list?.addEventListener('click', again); // also when it is the run that was picked already
  allBtn.onclick = () => {
    if (level) { level.back(); return; }
    const L = picked() || nearest(controls.target.x, controls.target.z).L; if (!L) return;
    open('All modes', `On ${esc(L.name)}. Pick another run at the top of the screen.`, modes.filter((m) => !m.hidden).map((m) => ({ label: m.name, go: () => play(m.id, L.route) })), true);
  };

  // @sec: the card
  function open(title, text, list, even = false) {
    clearTimeout(timer); acts = list; card.hidden = false; document.body.classList.add('cl-asks');
    card.innerHTML = `<div class="cl-head"><b>${title}</b><button type="button" class="cl-x" data-x aria-label="Close">×</button></div><p class="cl-sub">${text}</p><div class="cl-acts">${list.map((a, i) => `<button type="button" data-i="${i}"${i || even ? '' : ' class="main"'}>${esc(a.label)}</button>`).join('')}</div>`;
  }
  const close = () => { card.hidden = true; document.body.classList.remove('cl-asks'); };
  card.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if ('x' in b.dataset) { close(); return; } const a = acts[+b.dataset.i]; if (a) { close(); a.go(); } });
  /// One line of text in the card. It goes away by itself unless `stay`.
  function message(t, stay = false) { clearTimeout(timer); acts = []; card.hidden = false; document.body.classList.add('cl-asks'); card.innerHTML = `<p class="cl-sub">${esc(t)}</p>`; if (!stay) timer = setTimeout(close, 4000); }

  // @sec: what a tap chooses
  const START = 'Start skating', beside = (o, h = null) => { const route = spotRoute(world, o.x, o.z, h); if (route) land(route); else message('No street here.'); };
  /* the run of the city that something belongs to, and the name of a place that is a checkpoint on one, or '' */
  const runOf = (a) => a.route.of || a.level, stopOf = (q) => (!level && q[0].kind === 'hill' && q.every((a) => a.route.of) ? q[0].route.from.name : '');
  /// A pin of a place. Tapped once more it is let go.
  function place(o) {
    const q = o.q; if (want?.pin === o) { choose(null); return; }
    if (level) { if (level.pick(q)) { want = null; close(); refresh(); return; } choose({ label: START, words: `${level.name(q)} · ${level.words(q)}`, route: spotRoute(world, q[0].x, q[0].z), go: () => level.land(q), pin: o }); return; }
    choose({ label: START, words: o.title, route: spotRoute(world, q[0].x, q[0].z), go: () => beside(q[0]), pin: o });
  }
  const where = (L, d) => (L && d < 120 ? `on ${L.zone ? `${L.name}, ${L.zone}` : L.name}` : level ? 'on a side road' : 'out in the city');
  /// Something that moves, tapped on the map.
  function thing(o) {
    const big = (t) => t.replace(/^o/, 'O'), at = (q, h) => { const { L, d } = nearest(q.x, q.z), route = spotRoute(world, q.x, q.z, h); return route && { words: where(L, d), route }; };
    const first = at(o, o.type === 'skater' ? o.h : null); if (!first) { message('No street here.'); return; }
    if (o.type !== 'skater') { choose({ label: START, words: big(first.words), route: first.route, go: () => land(first.route) }); return; } // a car drives on: it is the street that was meant
    let last = o, seen1 = performance.now();
    const follow = () => { // the same number much further on is somebody else
      const now = performance.now(), q = above.items.find((p) => p.type === 'skater' && p.index === o.index); if (!q || Math.hypot(q.x - last.x, q.z - last.z) > 40 + (now - seen1) * .04) return null;
      last = { x: q.x, z: q.z }; seen1 = now; const a = at(q, q.h); return a && { words: `Skater, ${a.words}`, route: a.route };
    };
    choose({ label: 'Skate with them', words: `Skater, ${first.words}`, route: first.route, go: () => land(aim.route), follow });
  }
  const under = (x, y) => groundUnder(camera, host.heightAt, x, y, v);
  /// The map itself was tapped: a road there is the start, and beside the roads the choice is let go.
  function tap(x, y) {
    const g = (level || host.tapStreets) && under(x, y), reach = g ? Math.max(8, FINGER * g.d * 2 * Math.tan(camera.fov * Math.PI / 360) / innerHeight) : 0, r = g && (level || g.d < STREETS) ? world.nearestRoad(g.x, g.z, reach) : null;
    if (!r) { choose(null); return; }
    const q = level ? level.at(r.x, r.z) : { route: spotRoute(world, r.x, r.z), words: '' }; if (!q.route) { choose(null); return; }
    if (!level) { const { L, d } = nearest(r.x, r.z); q.words = L && d < 40 ? `On ${L.name}` : 'The street you tapped'; }
    choose({ label: START, words: q.words, route: q.route, go: () => land(q.route) });
  }
  /// What the mark in the middle of the map means, with a controller (../ui/padnav.js): a pin near it, else what drives or stands there, else the road.
  function point(x, y, near = 46) {
    let best = null, d = near; for (const o of seen) if (o.lead === o && !o.pin.hidden) { const r = o.pin.getBoundingClientRect(), off = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom - 22)); if (off < d) { d = off; best = o; } }
    if (best) { best.pin.click(); return; } const o = above.pick(x, y, innerWidth, innerHeight, camera, reachAt(camera.position.distanceTo(controls.target))); if (o) thing({ ...o }); else tap(x, y);
  }
  /// Where your skater was left, to go on from there. hold: only until the map is moved.
  function mine(hold = null) {
    const s = lastSpot(); if (!s) return; const route = spotRoute(world, s.x, s.z, s.h); if (!route) return;
    choose({ label: 'Keep skating', words: 'Where you left off', route, go: () => (level ? level.back() : land(route)), pin: you, mine: true, hold });
  }

  // @sec: friends
  const metres = (o) => { const at = lastSpot(), d = at ? Math.hypot(o.x - at.x, o.z - at.z) : 0; return !at ? '' : d < 60 ? ', right by your skater' : `, ${farWords(d)} from your skater`; };
  function friend(o) { const q = o.q; if (want?.pin === o) { choose(null); return; } if (q.map) { open(esc(q.name), 'Looking at the map too. This is where they left the street.', []); return; } const follow = () => { const p = o.q; if (p.map) return null; const { L, d } = nearest(p.p.x, p.p.z); return { words: where(L, d).replace(/^o/, 'O') + metres(p.p) }; };
    choose({ label: `Teleport to ${q.name}`, ...follow(), route: null, go: () => visit(q.id), pin: o, follow }); }
  /* what friends ask of us while we look at the map: to join an event, or to come (Regroup). An event is joined at once, for it waits only seconds; the way down leads to where our skater stands, and from there it begins */
  let offered = 0;
  function call() {
    const o = shown ? offer() : null; if (o && o.id !== offered) { offered = o.id; open(esc(o.name), `${esc(o.words)}.`, [{ label: 'Join', go: () => { o.act(); const s = lastSpot(); if (s) beside(s, s.h); else dropIn(); } }]); return; }
    const c = shown && card.hidden ? crew()?.caller : null; if (!c) return; crew().heard(c.id); open(`${esc(c.name)} calls you`, 'Your crew meets there.', [{ label: 'Join', go: () => visit(c.id) }]); }

  // @sec: pins. Those that would cover each other share one pin with a count ("Ride +2"); tapping it lists them.
  const pin = (o, cls, html, title) => { const b = el('button', `cl-pin ${cls}`, `${html}<span class="n"></span>`); b.title = title; b.setAttribute('aria-label', title); b.hidden = true; pins.append(b); return Object.assign(o, { pin: b, title, count: b.lastElementChild, x: 0, y: 0, lead: null, size: 1, half: 30, said: '' }); };
  const you = pin({ at: null, solo: true }, 'cl-you', 'You', 'Your skater: keep skating from here');
  you.pin.onclick = () => (want?.pin === you ? choose(null) : mine());
  const COLOR = { hill: '#ff8ad6', ride: '#5ef2ff', up: '#5ef2ff', film: '#c4adff', bumper: '#ff9d5c' };
  const named = (level ? [] : levels).map((L) => pin({ at: L.route.start, color: L.color, go: () => { choose(null); host.select(L.index); } }, '', `<i style="background:${esc(L.color)}"></i>${esc(L.name)}`, L.name));
  const atStop = (a) => places.some((q) => q[0].kind === 'hill' && Math.hypot(q[0].x - a.x, q[0].z - a.z) < BESIDE); // cars parked at a checkpoint are found by going to it: two names for one spot would only ask which
  const spots = places.filter((q) => q[0].kind !== 'film' && q[0].kind !== 'bumper' && !(level && q[0].kind === 'up' && atStop(q[0]))).map((q) => { const [name, word, order] = PLACE[q[0].kind], run = shortName(q[0].route.name); const o = pin({ at: q[0], q, order, color: COLOR[q[0].kind], go: () => place(o) }, 'cl-place', level ? esc(level.word(q)) : esc(stopOf(q)) || word, level ? level.name(q) : stopOf(q) ? `${stopOf(q)}, on ${shortName(levels.find((L) => L.id === q[0].route.of).name)}` : q[0].kind === 'up' && q[0].route.to && q[0].route.to.id !== 'bottom' ? `${name}, ${q[0].route.to.name}`: q[0].kind === 'hill' ? `Top of ${run}` : `${name}, ${run}`); return o; }).sort((a, b) => a.order - b.order);
  const mates = new Map(), all = [you, ...named, ...spots], seen = []; let top = 76, low = 0;
  const listed = (o) => seen.filter((p) => p.lead === o);
  for (const o of all) { o.pin.style.setProperty('--c', o.color || '#fff'); if (o !== you) o.pin.onclick = () => { const q = listed(o); if (q.length > 1) open(`${q.length} ${o.order === undefined ? 'runs' : 'places'} close together`, '', q.map((p) => ({ label: p.title, go: p.go })), true); else o.go(); }; }
  /* the pin's count and the colours of everything it stands for, as a line under it */
  /* one pin for each friend, with their name */
  function meet() {
    const list = crew()?.mates || []; for (const [id, o] of mates) if (!list.some((q) => q.id === id)) { o.pin.remove(); if (want?.pin === o) letGo(); mates.delete(id); all.splice(all.indexOf(o), 1); }
    for (const q of list) {
      let o = mates.get(q.id); if (!o) { o = pin({ solo: true, color: '#5ef2ff' }, 'cl-you cl-mate', '<b dir="auto"></b><em>▲</em>', ''); o.pin.style.setProperty('--c', o.color); o.pin.onclick = () => friend(o); mates.set(q.id, o); all.splice(1, 0, o); }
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
    if (host.selected() !== sel) choose(null); else if (want?.hold && !unmoved(want.hold, middle())) letGo();
    const waited = performance.now() - asked; if (want?.follow ? waited > 200 : aim?.mid && waited > 80 && Math.hypot(aim.mid.x - controls.target.x, aim.mid.z - controls.target.z) > 2) say(); // the ring keeps up with the map and with who rides on
    const w = innerWidth, h = innerHeight, to = goal(), L1 = picked(), here = (o) => dist > NEAREST && (level || dist < CLOSE || (dist < PICKED && !!L1 && o.q.some((a) => runOf(a) === L1.id))), far = dist < FAR && dist > NEAREST; seen.length = 0;
    meet();
    const put = (o, up, on, keep = false) => {
      if (!on) return; v.set(o.at.x, host.heightAt(o.at.x, o.at.z) + up, o.at.z); if (keep) { edge(o, w, h); return; } v.project(camera); if (v.z >= 1 || Math.abs(v.x) >= 0.96) return;
      o.x = Math.max(o.half, Math.min(w - o.half, (v.x * 0.5 + 0.5) * w)); o.y = (0.5 - v.y * 0.5) * h - 26; if (o.y > top + 26 && o.y < low) seen.push(o);
    };
    const own = want?.pin, run = level && !want ? picked() : null; for (const s of spots) { const on = s === own || (!!run && level.starts(run, s.q)); s.solo = on; s.pin.classList.toggle('on', on); if (on) put(s, 14, far); } // the chosen one stands on its own, never under another
    you.pin.classList.toggle('on', own === you); you.at = me; put(you, 14, !!me && far); for (const o of mates.values()) put(o, 14, dist > NEAREST, true);
    for (const s of spots) if (s.at.place === to && !s.solo) put(s, 14, far); // where you are going comes first
    for (const L of named) put(L, 12, dist >= CLOSE && dist < FAR && host.selected() < 0);
    for (const s of spots) { const on = s.at.place === to; s.pin.classList.toggle('to', on); if (!on && !s.solo) put(s, 14, here(s)); }
    const a = aim?.route?.start; let lies = !!a && far && (level || !aim.mid || dist < PICKED); /* the middle of a whole city is no place yet */ if (lies) { v.set(a.x, host.heightAt(a.x, a.z), a.z).project(camera); lies = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1; if (lies) ring.style.transform = `translate(${((v.x * .5 + .5) * w).toFixed(1)}px,${((.5 - v.y * .5) * h).toFixed(1)}px)`; } ring.hidden = !lies;
    gather(seen, top + 26);
    for (const o of all) { const on = o.lead === o && seen.includes(o); o.pin.hidden = !on; if (on) { tell(o); o.pin.style.transform = `translate(-50%,-100%) translate(${o.x}px,${o.y}px)`; } }
  }

  return {
    /// About once a second while the map is up and nobody is on the way down.
    call, update, refresh, thing, tap, point, message, close, choose,
    /// Up from the street: the button leads back to where you were until the map is moved.
    came() { me = lastSpot(); want = null; mine(middle()); },
    /// Shown while the city is seen from above.
    show(on) { shown = on; bar.hidden = pins.hidden = !on; document.body.classList.toggle('cl-live', on); close(); if (on) { me = lastSpot(); refresh(); } },
    get shown() { return shown; }, /** Has a skater of this device been on the street here? */ get been() { return !!lastSpot(); },
    dispose() { unhook(); offRows(); list?.removeEventListener('click', again); clearTimeout(timer); for (const e of [pins, bar, card]) e.remove(); document.body.classList.remove('cl-live', 'cl-asks'); },
  };
}
