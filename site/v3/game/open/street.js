/* The open world as the player meets it: the opening screen, places to join and what they offer, finding the way to one, riding the bus, and your own skater.
   Roaming itself is modes/roam.js, what there is to do is world/activities.js. This file only joins them to the menus and the picture;
   nothing here changes a simulation except through roam's board() and skip(), and by starting another game.
   go = { trip() the drive up a level that is on, or null, run() the run last begun, run(r) to make r the one, top() back to where it begins (levels only), changed() after a bus is taken or left, saveRide(), off() the bus, roam(spot), play(activity), resume(), hold(), title(), leave(), leaveLabel, map, up() to the map of a level or null, mode(), wardrobe(back) or null, crew (open/crew.js) or null, match (open/match.js) or null, hilltop (open/hilltop.js) on a level, else null } from app.js: what a choice does. map: leaving goes up to the city map, where you choose where to go. */
import { createActivities, activitiesAt, pairs, quiet, shortName, busNumber } from '../world/activities.js';
import { MY_CAR } from '../world/endzone.js';
import { choices } from '../world/runs.js';
import { createWayfinder, busesOf } from '../world/wayfind.js';
import { createPlaceView } from '../render/places.js';
import { createMe, JACKETS, DECKS, STANCES } from './me.js';
import { FILM, NOTE } from '../modes/follow.js';
import { TRICKS } from '../sim/tricks.js';
import { pauseItems } from '../ui/pause.js';
import { PADS, padHere, padInUse, padsOf } from '../ui/pad.js';
import { EV, STATE, KIND } from '../core/const.js';
import { away, long, height } from '../core/units.js';

// what a skater's answer, or the end of filming, sounds like in passing
const FILM_SAID = { [NOTE.YES]: ['They’re up for it', 'good'], [NOTE.NO]: ['They waved you off', ''], [NOTE.THEIRS]: ['That’s their run', ''], [NOTE.LOST]: ['You lost them', 'bad'], [NOTE.CLOSE]: ['Too close!', 'bad'], [NOTE.FELL]: ['Take lost', 'bad'], [NOTE.BUMP]: ['Watch it!', 'bad'] };
/* what one can ride from here, in a few words: a list is read in passing */
const SHORT = { run: 'Beat the clock', race: 'First one down', group: 'Bomb it together', film_friend: 'Keep them in the shot', film: 'Film from the car', car: 'Hit traffic, fly', bus_line: 'Keep to time', bus_crazy: 'Race them there', drive_up: 'Take a car back up', ride_along: 'A friend drives' };
const SIGN = { run: 'run', race: 'race', group: 'friends', film_friend: 'camera', film: 'camera', car: 'car', bus_line: 'bus', bus_crazy: 'bus', drive_up: 'car', ride_along: 'car' }; // their icons (MENU_ICONS)
const SLOW = 7;                    // slower than this you can join in (m/s)
const LOOK_EVERY = 0.3;            // seconds between looks at the way ahead
const SAVE_EVERY = 5, CROWD_SEEN = 160; // seconds between saves, and how far away the people at a hilltop are drawn (m)
const COLORS = { hill: 0xff5ec8, ride: 0x5ef2ff, film: 0xb79bff, bumper: 0xff8a3c, up: 0x5ef2ff };
const SAME_TOP = 30;               // hilltops this near each other are one (m)
const MAIN = new Set(['hill', 'ride', 'up']); // the places worth crossing the city for; the parked cars are found beside them
const CAR = { film: 0x20242c, bumper: 0xff8a3c, up: MY_CAR }, CREW = [0x39c6ff, 0xffc93c, 0x8cf07a], CREW_ID = 4e6, CAR_ID = 5e6; // ids for drawing only, clear of players and NPCs

export function createStreet({ THREE, scene, entities, menu, hud, audio, doc, root, world, routes, modes, go }) {
  const win = doc.defaultView; let storage = null; try { storage = win.localStorage; } catch { /* blocked */ }
  const ranked = modes.filter((m) => !m.hidden && m.id !== 'freeskate').map((m) => m.id);
  const me = createMe({ storage, levels: routes.map((r) => r.id), modes: ranked, away: !!go.away, real: !!go.real, fast: !!go.fast }), view = createPlaceView({ THREE, scene, world });
  const ask = doc.createElement('button'); ask.type = 'button'; ask.className = 'df-ask'; ask.hidden = true; root.appendChild(ask);
  const chip = doc.createElement('div'); chip.className = 'df-way'; chip.hidden = true; chip.innerHTML = '<i>▲</i><span><b></b><small></small></span><button type="button" aria-label="Stop guiding me">×</button>';
  root.appendChild(chip); const [needle, goalName, goalWay] = ['i', 'b', 'small'].map((q) => chip.querySelector(q));
  let list = [], decor = [], here = [], shown = '', sinceSave = 0, padDown = false, told = 0, filmed = null, lines = null, places = [], both = new Map(), atCar = false, finder = null, driver = null, driven = null, goal = '', way = null, sinceLook = 0;

  // @sec: places
  /* the list needs the bus lines, which come with the first city */
  function learn(traffic) {
    if (lines === traffic.lines) return; lines = traffic.lines; list = createActivities({ world, routes, traffic, level: !!go.away });
    places = [...new Set(list.map((a) => a.place))].map((id) => list.filter((a) => a.place === id)); finder = null; both = pairs(list);
    /* one mark for a checkpoint with cars, at the cars; none where the cars are enough */
    view.set(places.map((q) => { const p = both.get(q[0].place), car = q[0].kind === 'up'; return { x: q[0].x, y: q[0].y, z: q[0].z, color: COLORS[q[0].kind], text: p && car ? titleOf(p.hill) : titleOf(q), big: MAIN.has(q[0].kind), quiet: (!!p && !car) || quiet(q, !!go.away) }; }));
    decor = []; const sf = {};
    places.forEach((q, n) => {
      const a = q[0], c = Math.cos(a.h), s = Math.sin(a.h);
      if (CAR[a.kind]) decor.push({ vehicle: { id: CAR_ID + n, kind: KIND.CAR, color: CAR[a.kind], x: a.x, y: a.y, z: a.z, h: a.h, speed: 0 } });
      if (a.kind === 'up') for (let k = 0; k < Math.min(3, a.near.length - 1); k++) { // friends by the parked cars, in the gaps between them, facing the road
        const u = a.near[k], v = a.near[k + 1], side = world.surface(a.x, a.z, c, s, sf).lat < 0 ? 1 : -1, h = a.h + side * Math.PI / 2 + (k - 1) * 0.4, x = (u.x + v.x) / 2, z = (u.z + v.z) / 2;
        decor.push({ skater: { id: CREW_ID + n * 8 + k, color: CREW[k], x, y: world.surface(x, z, 0, 0, sf).y, z, h, yaw: h, speed: 0, vx: 0, vz: 0, air: 0, state: STATE.STOPPED, slide: 0, kick: 0, tuck: 0, crouch: 0 } });
      }
      if (a.kind === 'hill') for (let k = 0; k < 3; k++) { // people waiting at the top, on the sidewalk, facing the street
        world.surface(a.x, a.z, c, s, sf); const off = (sf.halfW || 4) + 1.1 - (sf.lat || 0), al = 1 + k * 1.5, x = a.x + c * al - s * off, z = a.z + s * al + c * off, h = a.h - Math.PI / 2 + (k - 1) * 0.5;
        world.surface(x, z, c, s, sf); decor.push({ skater: { id: CREW_ID + n * 8 + k, color: CREW[k], x, y: sf.y, z, h, yaw: h, speed: 0, vx: 0, vz: 0, air: 0, state: STATE.STOPPED, slide: 0, kick: 0, tuck: 0, crouch: 0 } });
      }
    });
    if (goal) aim(goal); // a new city: the same place, found again
  }

  // @sec: finding the way
  /// Be guided to a place (the `place` of an activity), or '' to stop. False when there is no way to it.
  function aim(id) {
    const n = places.findIndex((q) => q[0].place === id); goal = ''; way = null; view.setGoal(-1); view.setWay([]); chip.hidden = true; if (n < 0) return false;
    if (!finder) finder = createWayfinder({ world, buses: busesOf(list, lines) });
    if (!finder.aim(places[n][0])) return false; goal = id; sinceLook = LOOK_EVERY; view.setGoal(n); return true;
  }
  const say = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const far = (m) => away(m);
  const slope = (w) => (w.climb > 0 ? `${height(w.climb)} to climb` : w.down > w.dist * 0.02 ? 'downhill' : 'flat');
  const busTo = (l) => list.find((a) => a.kind === 'ride' && a.line === l);
  function guide(s, mode, dt) {
    if (!goal) return; const q = places.find((p) => p[0].place === goal), on = mode.ride !== 0;
    if (!on && here.some((a) => a.place === goal || both.get(a.place)?.up[0].place === goal)) { hud.toast(titleOf(q), 'good'); aim(''); return; }
    if ((sinceLook += dt) >= LOOK_EVERY || on) {
      sinceLook = 0; way = on ? null : finder.from(s.x, s.z); view.setWay(way ? way.points : []);
      const up = way && way.line >= 0 ? busTo(way.line) : null, stop = up && here.some((a) => a.kind === 'ride');
      say(goalName, titleOf(q));
      say(goalWay, on ? `on the ${busNumber(busTo(mode.line).route)} to ${shortName(busTo(mode.line).route.name)}` : !way ? 'no street leads there' : stop ? 'take the bus from here' : up ? `bus stop ${far(way.dist)}, ${slope(way)}` : `${far(way.dist)}, ${slope(way)}`);
    }
    chip.hidden = false; const p = way && way.head; needle.hidden = !p;
    if (p) needle.style.transform = `rotate(${(Math.atan2(p[2] - s.z, p[0] - s.x) - s.h).toFixed(2)}rad)`;
  }
  /* at the wheel on the way back up through a town: arrows along the streets a car may take, which is seldom the run itself backwards. A mountain road needs none */
  function drive(trip, s, dt) {
    if (driven !== trip) { driven = trip; if (trip) { driver ||= createWayfinder({ world, car: true }); driver.aim(go.run().start); sinceLook = LOOK_EVERY; } else view.setWay([]); }
    if (trip && (sinceLook += dt) >= LOOK_EVERY) { sinceLook = 0; view.setWay(driver.from(s.x, s.z)?.points || []); }
  }
  chip.lastElementChild.addEventListener('pointerup', (e) => { e.preventDefault(); aim(''); });
  const hillsOf = (q) => [...new Set(q.map((a) => shortName(a.route.name)))].join(' / ');
  const dropName = (r) => (!r.from || r.from.id === 'top' ? shortName((routes.find((o) => o.id === r.of) || r).name) : r.from.name); // a road with several drop-ins (world/runs.js)
  const hillName = (q) => { const whole = q.filter((a) => !a.route.of); return whole.length ? hillsOf(whole) : dropName(q[0].route); };
  const titleOf = (q) => (q[0].kind === 'hill' ? hillName(q) : q[0].kind === 'ride' ? `${busNumber(q[0].route)} bus, uphill` : q[0].name);

  // @sec: the button for what is in reach
  function offer(text, film = false, trip = false, small = '') {
    ask.classList.toggle('film', film); ask.classList.toggle('trip', trip); const pad = padInUse(doc), key = text && `${text}${small}${pad ? ' Y' : ''}`; if (key === shown) return; shown = key; ask.hidden = !text; if (!text) return;
    ask.textContent = ''; const touch = doc.querySelector('.df-touch:not([hidden])');
    if (!touch || pad) { const k = doc.createElement('kbd'); k.textContent = pad ? 'Y' : 'E'; ask.append(k); } ask.append(text); if (small) { const q = doc.createElement('small'); q.textContent = small; ask.append(q); }
  }
  /* at a stop on the way to somewhere: the bus that goes there, without asking which */
  const nextBus = () => (goal && way && way.line >= 0 && here.some((a) => a.kind === 'ride') ? busTo(way.line) : null);
  function press() {
    if (ask.hidden) return; audio?.unlock(); audio?.play?.('ui'); const m = go.mode();
    if (go.match?.label) { go.match.press(); return; }
    const trip = m ? null : go.trip?.(); if (trip) { offer(''); trip.skip(); go.changed(); return; }
    if (m && m.ride) { m.skip(); go.changed(); offer(''); return; }
    const up = nextBus(); if (up) { begin(up); return; }
    const q = here; if (!q.length) { if (friendly(m)) { go.crew.ask(); offer(''); return; } if (m && m.film && (m.film.state === FILM.ON ? m.film.stop() : m.film.ask())) { go.changed(); offer(''); } return; } if (q.length === 1) begin(q[0]); else if (q[0].kind === 'up') driveTo(q); else choose(q);
  }
  const onKey = (e) => { if (e.code === 'KeyE' && e.target?.tagName !== 'INPUT' && !e.repeat && !ask.hidden) { e.preventDefault(); press(); } };
  win.addEventListener('keydown', onKey);
  ask.addEventListener('pointerup', (e) => { e.preventDefault(); press(); }); // not 'click': a second finger sends none while the first is on the stick
  ask.addEventListener('touchend', (e) => e.preventDefault());
  function pollPad() {
    let down = false; const key = padHere(doc) ? PADS.Y : 11; for (const g of padsOf(win, doc)) if (g?.buttons[key]?.pressed) down = true;
    if (down && !padDown) press(); padDown = down;
  }

  // @sec: panels
  /* a road may have several checkpoints (world/runs.js): one is chosen from each, and the events are those of the run between them */
  const roads = routes.filter((r) => !r.of), roadOf = (r) => r.of || r.id, family = (r) => { const c = r && choices(routes, r); return c && ((go.away && roads.length > 1) || c.starts.length + c.ends.length > 2) ? c : null; };
  const wayOf = (r) => `${long(r.length)}, ${height(r.drop)} down`;
  /* one form for every list of places to start from or go to: the name, and at the right how long and how high (George, 2027-01-02) */
  const spotCards = (all) => all.map((q) => ({ id: q.id, name: q.name, blurb: wayOf(q.run), minor: !!q.minor }));
  /* every place to drop in, on every road of the level; on the road one is on, each keeps the end that is chosen */
  const drops = (on) => roads.flatMap((r) => { const own = r.id === roadOf(on), c = choices(routes, own ? on : r); return c.starts.map((q) => ({ ...q, name: roads.length > 1 && q.id === 'top' ? shortName(r.name) : q.name, id: q.run.id, minor: roads.length > 1 && q.id !== 'top', sel: own && q.id === c.from })); });
  const dropCards = (on) => { const all = go.away ? drops(on) : []; /* in the city you go there on the map, or by bus or car */ return all.length > 1 ? [{ title: 'Start from', kind: 'drop', list: true, sel: all.find((q) => q.sel)?.id, cards: spotCards(all) }] : []; };
  const dropIn = (id) => { const r = routes.find((q) => q.id === id); if (!r) return; go.run(r); if (hereIs(r)) atTop(here); else go.top(); };
  const hereIs = (r) => here.some((a) => a.kind === 'hill' && a.level === r.id);
  const upOf = (q) => { const on = go.run?.(); return (on && (q.find((a) => a.level === on.id) || q.find((a) => (a.route.from?.id || 'top') === (on.from?.id || 'top')))) || q[0]; };
  const near = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < SAME_TOP * SAME_TOP;
  /* what is in reach; the cars of a checkpoint offer the ride on from there too */
  const hereAt = (s) => { const q = activitiesAt(list, s.x, s.z), p = q.length ? both.get(q[0].place) : null; atCar = !!p && q[0].kind === 'up'; return p ? p.hill : q; };
  /* a checkpoint's cars go to every one above it: which, the one dropped in at first */
  function upCards(q) {
    const own = upOf(q), on = go.run?.(), all = []; for (const a of [own, ...q.filter((o) => o !== own).sort((o, p) => p.route.length - o.route.length)]) if (!all.some((o) => near(o.route.start, a.route.start))) all.push(a); // two roads may begin on one hilltop
    const nameOf = (r) => (r.from ? r.from.name : routes.find((o) => o.of === r.id && o.from.id === 'top')?.from.name || 'The top');
    return all.map((a) => ({ id: a.id, name: nameOf(a.route), blurb: `${long(a.route.length)}, ${height(a.route.drop)} up`, note: on && near(on.start, a.route.start) ? 'Where you dropped in' : '' }));
  }
  function driveTo(q) {
    const cards = upCards(q), on = () => { menu.hide(); go.resume(); }; offer(''); go.hold();
    menu.showPanel({ head: 'Drive up to', sections: [{ title: '', kind: 'act', list: true, cards }], buttons: [{ id: 'back', label: 'Back' }],
      onPick: (_, id) => { on(); begin(list.find((a) => a.id === id)); }, onButton: on, onBack: on });
  }
  function atTop(q, focus = '') {
    const on = go.run(), a = (on && (q.find((o) => o.level === on.id) || q.find((o) => o.route.of && (o.route.to?.id || 'bottom') === (on.to?.id || 'bottom')))) || q.find((o) => !o.route.of) || q[0], c = family(a.route); if (!c) { choose(q, false); return; }
    if (!both.has(q[0].place)) go.run(a.route); offer(''); // who only looks at a checkpoint's cars stays on the run they came down
    const ends = c.ends.filter((o) => q.some((e) => e.level === o.run.id)), others = [...new Set(q.map((o) => roadOf(o.route)))].map((id) => q.find((o) => o.route.id === id) || q.find((o) => o.route.of === id)); // roads that begin at this very place
    const from = dropCards(a.route)[0], to = ends.find((o) => o.id === c.to);
    const sections = [{ title: '', kind: 'act', list: true, cards: q.filter((o) => o.level === a.level).map(cardOf) }, ...(from ? [{ ...from, fold: { id: 'from', label: 'Start from', value: from.cards.find((o) => o.id === from.sel)?.name } }] : []), ...(!go.away && others.length > 1 ? [{ title: 'Road', kind: 'road', list: true, fold: { id: 'road', label: 'Road', value: shortName(routes.find((r) => r.id === roadOf(a.route)).name) }, sel: roadOf(a.route), cards: others.map((o) => ({ id: roadOf(o.route), name: shortName(routes.find((r) => r.id === roadOf(o.route)).name), blurb: wayOf(o.route) })) }] : []), ...(ends.length > 1 ? [{ title: 'Ride down to', kind: 'end', list: true, fold: { id: 'to', label: 'Ride down to', value: to ? `${to.name}, ${long(to.run.length)}` : '' }, sel: c.to, cards: spotCards(ends) }] : [])];
    const cars = both.get(q[0].place); if (cars) { const up = { title: 'Drive up to', kind: 'act', list: true, cards: upCards(cars.up) }; if (atCar) sections.unshift(up); else sections.push(up); } // the car one stands at comes first
    const kept = (kind, id) => atTop(q, `[data-pick="${kind}"][data-id="${id}"]`); // chosen with a controller: one stays there
    panel({ key: q[0].place, before: go.away && go.place?.() !== dropName(a.route) ? go.place?.() : '', head: go.away ? dropName(a.route) : titleOf(q), tag: wayOf(a.route), sections, focus: focus || (atCar && cars ? '[data-pick="act"]' : ''), onPick: (kind, id) => { if (kind === 'road') { go.run(others.find((o) => roadOf(o.route) === id).route); kept(kind, id); } else if (kind === 'end') { go.run(c.ends.find((o) => o.id === id).run); kept(kind, id); } else if (kind === 'drop') dropIn(id); else begin(list.find((o) => o.id === id)); } });
  }
  /* the top of a run, and whatever else has something to ride: one panel everywhere (hilltop.js), with how busy it is there */
  const panel = (p) => { offer(''); go.hilltop.open(p); };
  const cardOf = (a) => { const rank = a.modeId ? me.rank(a.modeId, a.level) : ''; return { id: a.id, icon: a.kind === 'ride' ? 'bus' : SIGN[a.modeId] || 'run', name: a.kind === 'ride' ? `Ride to ${shortName(a.route.name)}` : a.name, blurb: rank ? `Best rank ${rank}` : a.kind === 'ride' ? `${height(a.route.drop)} up` : SHORT[a.modeId] || '' }; };
  function choose(q, pick = go.away || q[0].kind === 'hill') {
    if (pick) { atTop(q); return; }
    const sections = []; for (const a of q) { const title = a.kind === 'hill' || go.away ? shortName(a.route.name) : a.kind === 'ride' ? 'Back to the top' : 'Take the wheel'; let s = sections.find((o) => o.title === title); if (!s) sections.push(s = { title, kind: 'act', list: true, cards: [] }); s.cards.push(cardOf(a)); }
    if (sections.length === 1) sections[0].title = ''; // the heading says it already
    panel({ key: q[0].place, head: titleOf(q), plain: q[0].kind !== 'hill', sections, onPick: (_, id) => begin(list.find((a) => a.id === id)) });
  }
  /* with friends online every event asks first: together, or alone. One question for all of them, so that new ones need nothing */
  function together(a) {
    offer(''); go.hold(); const on = () => { menu.hide(); go.resume(); };
    menu.showPanel({ head: a.kind === 'ride' ? titleOf([a]) : a.name, tag: `${shortName(a.route.name)}. ${a.modeId === 'drive_up' ? 'You drive, your friends sit with you, wherever they are now.' : 'Your friends come to you, wherever they are.'}`, sections: [], buttons: [{ id: 'crew', label: 'With your crew', primary: true }, { id: 'alone', label: 'Alone' }, { id: 'back', label: 'Back' }],
      onBack: on, onButton: (id) => { on(); if (id === 'crew') go.match.offer(a.modeId || 'ride', a.route.id); else if (id === 'alone') begin(a, true); } });
  }
  function begin(a, alone = false) {
    if (!a) return; save(); if (!alone && go.match?.ready) { together(a); return; }
    if (a.kind === 'ride') { const m = go.mode(); if (m && m.board(a.line)) go.changed(); return; }
    go.play(a);
  }
  const summary = () => { const d = me.data, n = me.stars(); return [n && `★ ${n}${n === 1 ? ' star' : ' stars'}`, d.metres > 160 && `${long(d.metres)} skated`, d.drifts && `${d.drifts.toLocaleString('en-US')} ${d.drifts === 1 ? 'drift' : 'drifts'}`].filter(Boolean).join(' · '); };
  /* the one pause screen (../ui/pause.js), wherever one is and whatever one is doing */
  function pause(focus) {
    offer(''); save(); const event = go.event?.() || null, seat = globalThis.__seat, riding = !event && !!go.mode()?.ride, again = (id) => () => pause(`[data-custom="${id}"]`);
    const on = go.top && family(go.run?.()) && go.run(), tops = on ? dropCards(on) : [], list1 = tops.length ? tops : go.map ? [] : [{ title: 'Guide me to', kind: 'way', list: true, cards: places.filter((q) => MAIN.has(q[0].kind) && q[0].kind !== 'up' && q.some((a) => !a.route.of)).map((q) => ({ id: q[0].place, name: titleOf(q), blurb: q[0].kind === 'hill' ? 'Hill run, race, group run' : 'Up the hill, or take the wheel', note: q[0].place === goal ? 'On your way' : '' })) }];
    const say = { // what a tap does; the rest closes the screen first
      update: () => go.update()(), screen: () => { seat.turn(); again('screen')(); }, up: (b) => go.up(b), split: () => go.split(), places: () => pickPlace(list1[0], again('places')),
      ride: (b) => go.saveRide().then((said) => { (b.querySelector('span') || b).textContent = said; }), level: () => { const f = go.crew.level; if (f) f(again('level')); else pause(); /* the last friend has just left */ },
      teleport: () => go.crew.teleport(again('teleport')), crew: () => { const back = again('crew'); if (go.crew) go.crew.show(back); else menu.showPanel({ head: 'Online', online: true, sections: [], buttons: [{ id: 'back', label: 'Back' }], onBack: back, onButton: back }); }, clips: () => go.clips.show(again('clips')), tricks: () => menu.showTricks(again('tricks')), me: () => skater(again('me')),
    }, shut = { quit: () => (event ? event.leave() : go.leave()), top: () => go.top(), restart: () => event.again(), respawn: () => { go.resume(); go.respawn(); }, off: () => { go.resume(); go.off(); } };
    const clips = go.clips?.count() || 0;
    menu.showPanel({ before: 'Paused', head: event?.name || go.place?.() || 'Paused', tag: go.update?.() ? 'A new version of the game is out' : summary(), again: pause,
      pause: pauseItems({ event, riding, update: !!go.update?.(), top: !!go.top, places: !list1[0]?.cards.length ? '' : tops.length ? 'Start from' : 'Guide me', reset: !!go.respawn, teleport: go.crew?.teleportLabel, screen: seat?.screen() ? 'Screen' : '', level: go.crew?.level ? 'Change level' : '', crew: go.crew ? 'Friends' : menu.onlineWords ? 'Online' : '', teach: !!menu.teaches?.(), clips: !!clips, save: true, split: !!go.split, map: !!go.up,
        exit: seat || (go.up && go.map) ? '' : go.leaveLabel, // several on one screen (party.js): a controller can't come back from the map. On a level the Overworld is one step further out, on its map, as in San Francisco
        now: { places: tops[0]?.cards.find((q) => q.id === tops[0].sel)?.name || (goal ? titleOf(places.find((q) => q[0].place === goal)) : ''), me: go.named?.() || '', tricks: menu.learned || '', crew: !go.crew || go.crew.label === 'Friends' ? menu.onlineWords || '' : go.crew.label, screen: (seat?.screen() || '').replace(/^Screen: /, ''), clips: go.clips?.kept?.() || '' } }),
      onBack: () => { menu.hide(); go.resume(); }, onButton: (id, b) => { if (say[id]) { say[id](b); return; } menu.hide(); (shut[id] || go.resume)(); } }, focus);
  }
  /* where to drop in on a level, or where to be guided to */
  function pickPlace({ title, ...list1 }, back) {
    menu.showPanel({ head: title, sections: [{ ...list1, title: '' }], buttons: [{ id: 'back', label: 'Back' }], onBack: back, onButton: back,
      onPick: (kind, id) => { menu.hide(); if (kind === 'way') aim(id); go.resume(); if (kind === 'drop') dropIn(id); } }, '[data-pick][aria-pressed="true"], [data-pick]');
  }
  function skater(back, focus) {
    if (go.wardrobe) { go.wardrobe(back); return; } // the new skater has a page of his own (open/wardrobe.js)
    const n = me.stars(), d = me.data, hex = (c) => `#${c.toString(16).padStart(6, '0')}`, cards = (all) => all.map(([id, name, c, need]) => ({ id, name, color: hex(c), blurb: '', note: n >= need ? '' : `Needs ★ ${need}` }));
    menu.showPanel({ head: 'Your skater', tag: `${summary()} · best combo ${Math.round(d.bestCombo).toLocaleString('en-US')} · ${d.rides} bus ${d.rides === 1 ? 'ride' : 'rides'}`,
      sections: [{ title: 'Stance', kind: 'stance', sel: d.look.stance, cards: STANCES.map(([id, name, , blurb]) => ({ id, name, blurb, note: '' })) }, { title: 'Jacket', kind: 'jacket', sel: d.look.jacket, cards: cards(JACKETS) }, { title: 'Board', kind: 'deck', sel: d.look.deck, cards: cards(DECKS) }],
      buttons: [{ id: 'back', label: 'Done', primary: true }], onButton: back, onBack: back,
      onPick: (kind, id) => { if (kind === 'stance') { me.setStance(id); go.stance(); } else me.wear(kind, id); skater(back, `[data-pick="${kind}"][data-id="${id}"]`); } }, focus);
  }

  // @sec: play
  function save() { const m = go.mode(); if (m && m.ride === 0) me.stand(m.body.s.x, m.body.s.z, m.body.s.h); if (m?.body?.wear) me.garage?.wear(m.body.wear); me.save(); sinceSave = 0; }
  /* someone real beside you comes before filming, unless you are filming already */
  const friendly = (m) => !!(go.crew && go.crew.near && m && !(m.film && m.film.state === FILM.ON));
  /* the quiet offer to film a skater nearby, when nothing else is on offer, and what they answered */
  function filming(mode) {
    const f = mode.film; if (!f) return;
    if (filmed !== f) { filmed = f; told = f.notes; }
    if (told !== f.notes) { told = f.notes; const said = FILM_SAID[f.note]; if (said) hud.toast(said[0], said[1]); }
    if (mode.ride || here.length || nextBus()) return;
    if (friendly(mode)) offer(`Ride with ${go.crew.near.name}`, true); else if (f.state === FILM.ON) offer('Stop filming', true); else if (f.near >= 0) offer('Film them', true); else offer('');
  }
  return {
    me, summary, pause, save, learn, aim, titleOf, dropName,
    /// What stands about the places within r metres of (x, z), as models: the parked car one gets into and those who wait there.
    standing: (x, z, r) => decor.map((o) => (o.vehicle ? o.vehicle : { ...o.skater, kind: 'skater' })).filter((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r),
    get goal() { return goal; }, get way() { return way; }, get places() { return places; },
    get list() { return list; },
    find: (id) => list.find((a) => a.id === id),
    hide() { offer(''); drive(null); chip.hidden = true; here = []; view.update(false); },
    /// A local event from any game; roaming = it came from roam.
    event(type, a, b, roaming) {
      if (type === EV.TRICK && TRICKS[a]?.kind === 'drift') me.add({ drifts: 1 });
      else if (type === EV.COMBO_BANK) me.add({ combo: a });
      else if (type === EV.FINISH) { me.add({ finished: 1 }); me.save(); }
      else if (type === EV.ARRIVE && roaming) { me.add({ rides: 1 }); save(); hud.toast(`Top of ${shortName(routes[routes.findIndex((r) => r.id === lines[a].id)]?.name || 'the hill')}`, 'good'); }
    },
    /// Once a frame. s = the player's body in true metres, mode = the roam game or null when something else is being played, live = it is being stepped.
    frame({ s, mode, live, focus, eye, dt, t }) {
      const trip = !mode && !go.away ? go.trip?.() || null : null; if (trip || driven) drive(live || trip ? trip : null, s, dt);
      view.update(trip ? true : !!mode && mode.ride === 0, focus, t, eye);
      if (mode) for (const o of decor) { const p = o.vehicle || o.skater; if ((p.x - s.x) ** 2 + (p.z - s.z) ** 2 < CROWD_SEEN * CROWD_SEEN) { if (o.vehicle) entities.vehicle(p); else entities.skater(p); } }
      if (!live) { offer(''); padDown = true; return; } // what is held down when the ride goes on is no press
      if (!mode || mode.ride === 0) { if (s.kind !== 'bus' && s.kind !== 'car') me.add({ metres: s.speed * dt }); }
      if (!mode) { offer(go.trip?.() ? 'Skip' : '', false, true); chip.hidden = true; pollPad(); return; }
      if ((sinceSave += dt) > SAVE_EVERY) save();
      if (mode.ride) { here = []; offer('Skip', false, true); }
      else { here = s.speed < SLOW && s.state !== STATE.BAIL ? hereAt(s) : []; const up = nextBus(), filmOn = !up && !here.length && mode.film; if (!filmOn) offer(up ? `Take the ${busNumber(up.route)} to ${shortName(up.route.name)}` : here.length ? (here[0].kind === 'ride' ? `Take the ${busNumber(here[0].route)} up` : here[0].kind === 'up' ? here[0].name : both.has(here[0].place) ? 'Drive up or ride on' : here.length === 1 ? `Drive the ${here[0].name.toLowerCase()}` : `Ride ${titleOf(here)}`) : '', false, false, !up && here.length > 1 && here[0].kind === 'hill' && go.hilltop ? go.hilltop.label : ''); }
      filming(mode); if (go.match?.label) offer(go.match.label); guide(s, mode, dt); pollPad();
    },
    destroy() { win.removeEventListener('keydown', onKey); ask.remove(); chip.remove(); view.dispose(); },
  };
}
