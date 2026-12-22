/* The open world as the player meets it: the opening screen, places to join and what they offer, riding the bus, and your own skater.
   Roaming itself is modes/roam.js, what there is to do is world/activities.js. This file only joins them to the menus and the picture;
   nothing here changes a simulation except through roam's board() and skip(), and by starting another game.
   go = { roam(spot), play(activity), resume(), hold(), title(), leave(), leaveLabel, mode() } from app.js: what a choice does. */
import { createActivities, activitiesAt, shortName, busNumber } from '../world/activities.js';
import { createPlaceView } from '../render/places.js';
import { createMe, JACKETS, DECKS } from './me.js';
import { ABOARD } from '../modes/roam.js';
import { TRICKS } from '../sim/tricks.js';
import { EV, STATE, KIND } from '../core/const.js';

const SLOW = 7;                    // slower than this you can join in (m/s)
const SAVE_EVERY = 5, CROWD_SEEN = 160; // seconds between saves, and how far away the people at a hilltop are drawn (m)
const COLORS = { hill: 0xff5ec8, ride: 0x5ef2ff, film: 0xb79bff, bumper: 0xff8a3c };
const CAR = { film: 0x20242c, bumper: 0xff8a3c }, CREW = [0x39c6ff, 0xffc93c, 0x8cf07a], CREW_ID = 4e6, CAR_ID = 5e6; // ids for drawing only, clear of players and NPCs

export function createStreet({ THREE, scene, entities, menu, hud, audio, doc, root, world, routes, modes, go }) {
  const win = doc.defaultView; let storage = null; try { storage = win.localStorage; } catch { /* blocked */ }
  const ranked = modes.filter((m) => !m.hidden && m.id !== 'freeskate').map((m) => m.id), blurbs = Object.fromEntries(modes.map((m) => [m.id, m.blurb]));
  const me = createMe({ storage, levels: routes.map((r) => r.id), modes: ranked }), view = createPlaceView({ THREE, scene });
  const ask = doc.createElement('button'); ask.type = 'button'; ask.className = 'df-ask'; ask.hidden = true; root.appendChild(ask);
  let list = [], decor = [], here = [], shown = '', sinceSave = 0, padDown = false, lines = null;

  // @sec: places
  /* the list needs the bus lines, which come with the first city */
  function learn(traffic) {
    if (lines === traffic.lines) return; lines = traffic.lines; list = createActivities({ world, routes, traffic });
    const places = [...new Set(list.map((a) => a.place))].map((id) => list.filter((a) => a.place === id));
    view.set(places.map((q) => ({ x: q[0].x, y: q[0].y, z: q[0].z, color: COLORS[q[0].kind], text: titleOf(q) })));
    decor = []; const sf = {};
    places.forEach((q, n) => {
      const a = q[0], c = Math.cos(a.h), s = Math.sin(a.h);
      if (CAR[a.kind]) decor.push({ vehicle: { id: CAR_ID + n, kind: KIND.CAR, color: CAR[a.kind], x: a.x, y: a.y, z: a.z, h: a.h, speed: 0 } });
      if (a.kind === 'hill') for (let k = 0; k < 3; k++) { // people waiting at the top, on the sidewalk, facing the street
        world.surface(a.x, a.z, c, s, sf); const off = (sf.halfW || 4) + 1.1 - (sf.lat || 0), al = 1 + k * 1.5, x = a.x + c * al - s * off, z = a.z + s * al + c * off, h = a.h - Math.PI / 2 + (k - 1) * 0.5;
        world.surface(x, z, c, s, sf); decor.push({ skater: { id: CREW_ID + n * 8 + k, color: CREW[k], x, y: sf.y, z, h, yaw: h, speed: 0, vx: 0, vz: 0, air: 0, state: STATE.STOPPED, slide: 0, kick: 0, tuck: 0, crouch: 0 } });
      }
    });
  }
  const hillsOf = (q) => [...new Set(q.map((a) => shortName(a.route.name)))].join(' / ');
  const titleOf = (q) => (q[0].kind === 'hill' ? hillsOf(q) : q[0].kind === 'ride' ? `${busNumber(q[0].route)} bus, uphill` : q[0].name);

  // @sec: the button for what is in reach
  function offer(text) {
    if (text === shown) return; shown = text; ask.hidden = !text; if (!text) return;
    ask.textContent = ''; const touch = doc.querySelector('.df-touch:not([hidden])');
    if (!touch) { const k = doc.createElement('kbd'); k.textContent = 'E'; ask.append(k); } ask.append(text);
  }
  function press() {
    if (ask.hidden) return; audio?.unlock(); audio?.play?.('ui'); const m = go.mode();
    if (m && m.ride) { m.skip(); offer(''); return; }
    const q = here; if (!q.length) return; if (q.length === 1) begin(q[0]); else choose(q);
  }
  const onKey = (e) => { if (e.code === 'KeyE' && !e.repeat && !ask.hidden) { e.preventDefault(); press(); } };
  win.addEventListener('keydown', onKey);
  ask.addEventListener('pointerup', (e) => { e.preventDefault(); press(); }); // not 'click': a second finger sends none while the first is on the stick
  ask.addEventListener('touchend', (e) => e.preventDefault());
  function pollPad() {
    let down = false; try { for (const g of win.navigator.getGamepads?.() || []) if (g?.buttons[11]?.pressed) down = true; } catch { /* no gamepad API */ }
    if (down && !padDown) press(); padDown = down;
  }

  // @sec: panels
  const cardOf = (a) => { const rank = a.modeId ? me.rank(a.modeId, a.level) : ''; return { id: a.id, name: a.kind === 'ride' ? `Ride to ${shortName(a.route.name)}` : a.name, blurb: a.kind === 'ride' ? `${Math.round(a.route.drop)} m up. Skip when you like.` : blurbs[a.modeId] || '', note: rank ? `Best rank ${rank}` : '' }; };
  function choose(q) {
    const sections = []; for (const a of q) { const title = a.kind === 'hill' ? shortName(a.route.name) : a.kind === 'ride' ? 'Back to the top' : 'Take the wheel'; let s = sections.find((o) => o.title === title); if (!s) sections.push(s = { title, kind: 'act', cards: [] }); s.cards.push(cardOf(a)); }
    if (sections.length === 1) sections[0].title = ''; // the heading says it already
    offer(''); go.hold();
    menu.showPanel({ head: titleOf(q), sections, buttons: [{ id: 'back', label: 'Keep skating' }], onPick: (_, id) => { menu.hide(); go.resume(); begin(list.find((a) => a.id === id)); }, onButton: go.resume, onBack: go.resume }, '.df-card');
  }
  function begin(a) {
    if (!a) return; save();
    if (a.kind === 'ride') { const m = go.mode(); if (m) m.board(a.line); return; }
    go.play(a);
  }
  const hills = () => routes.map((r) => ({ id: r.id, name: shortName(r.name), color: r.color, blurb: `${Math.round(r.drop)} m down over ${(r.length / 1000).toFixed(1)} km`, note: me.rank('run', r.id) ? `Hill run ${me.rank('run', r.id)}` : '' }));
  const dropAt = (id) => { const r = routes.find((q) => q.id === id); if (r) go.roam({ ...r.start }); };
  const summary = () => { const d = me.data, n = me.stars(); return `★ ${n}${n === 1 ? ' star' : ' stars'} · ${(d.metres / 1000).toFixed(1)} km skated · ${d.drifts.toLocaleString('en-US')} drifts`; };
  function home(focus) {
    offer(''); const at = me.data.at;
    menu.showPanel({ logo: true, tag: at ? summary() : 'One foggy city, all downhill. The bus takes you back up.', settings: true,
      sections: [{ title: at ? 'Or start at the top of a hill' : 'Or start at the top of', kind: 'hill', cards: hills() }],
      buttons: [{ id: 'go', label: at ? 'Skate on' : 'Drop in', primary: true }, { id: 'me', label: 'Your skater' }],
      onPick: (_, id) => { audio?.unlock(); menu.hide(); dropAt(id); },
      onButton: (id) => { if (id === 'me') skater(() => home('[data-custom="me"]')); else { audio?.unlock(); menu.hide(); go.roam(at || { ...routes[0].start }); } } }, focus);
  }
  function pause(focus) {
    offer(''); save();
    menu.showPanel({ head: 'Paused', tag: summary(), settings: true, sections: [{ title: 'Take a bus to the top of', kind: 'hill', cards: hills() }],
      buttons: [{ id: 'resume', label: 'Resume', primary: true }, { id: 'me', label: 'Your skater' }, { id: 'quit', label: go.leaveLabel }],
      onPick: (_, id) => { menu.hide(); dropAt(id); }, onBack: () => { menu.hide(); go.resume(); },
      onButton: (id) => { if (id === 'me') skater(() => pause('[data-custom="me"]')); else { menu.hide(); if (id === 'quit') go.leave(); else go.resume(); } } }, focus);
  }
  function skater(back, focus) {
    const n = me.stars(), d = me.data, hex = (c) => `#${c.toString(16).padStart(6, '0')}`, cards = (all) => all.map(([id, name, c, need]) => ({ id, name, color: hex(c), blurb: '', note: n >= need ? '' : `Needs ★ ${need}` }));
    menu.showPanel({ head: 'Your skater', tag: `${summary()} · best combo ${Math.round(d.bestCombo).toLocaleString('en-US')} · ${d.rides} bus ${d.rides === 1 ? 'ride' : 'rides'}`,
      sections: [{ title: 'Jacket', kind: 'jacket', sel: d.look.jacket, cards: cards(JACKETS) }, { title: 'Board', kind: 'deck', sel: d.look.deck, cards: cards(DECKS) }],
      buttons: [{ id: 'back', label: 'Done', primary: true }], onButton: back, onBack: back,
      onPick: (kind, id) => { me.wear(kind, id); skater(back, `[data-pick="${kind}"][data-id="${id}"]`); } }, focus);
  }

  // @sec: play
  function save() { const m = go.mode(); if (m && m.ride === 0) me.stand(m.body.s.x, m.body.s.z, m.body.s.h); me.save(); sinceSave = 0; }
  return {
    me, home, pause, save, learn,
    get list() { return list; },
    find: (id) => list.find((a) => a.id === id),
    hide() { offer(''); here = []; view.update(false); },
    /// A local event from any game; roaming = it came from roam.
    event(type, a, b, roaming) {
      if (type === EV.TRICK && TRICKS[a]?.kind === 'drift') me.add({ drifts: 1 });
      else if (type === EV.COMBO_BANK) me.add({ combo: a });
      else if (type === EV.FINISH) { me.add({ finished: 1 }); me.save(); }
      else if (type === EV.ARRIVE && roaming) { me.add({ rides: 1 }); save(); hud.toast(`Top of ${shortName(routes[routes.findIndex((r) => r.id === lines[a].id)]?.name || 'the hill')}`, 'good'); }
    },
    /// Once a frame. s = the player's body in true metres, mode = the roam game or null when something else is being played, live = it is being stepped.
    frame({ s, mode, live, focus, dt, t }) {
      view.update(!!mode && mode.ride === 0, focus, t);
      if (mode) for (const o of decor) { const p = o.vehicle || o.skater; if ((p.x - s.x) ** 2 + (p.z - s.z) ** 2 < CROWD_SEEN * CROWD_SEEN) { if (o.vehicle) entities.vehicle(p); else entities.skater(p); } }
      if (!live) { offer(''); return; }
      if (!mode || mode.ride === 0) { if (s.kind !== 'bus' && s.kind !== 'car') me.add({ metres: s.speed * dt }); }
      if (!mode) { offer(''); return; }
      if ((sinceSave += dt) > SAVE_EVERY) save();
      if (mode.ride) { here = []; offer(mode.ride === ABOARD ? 'Skip to the top' : 'Skip the wait'); }
      else { here = s.speed < SLOW && s.state !== STATE.BAIL ? activitiesAt(list, s.x, s.z) : []; offer(here.length ? (here[0].kind === 'ride' ? `Take the ${busNumber(here[0].route)} up` : here.length === 1 ? `Drive the ${here[0].name.toLowerCase()}` : `Ride ${titleOf(here)}`) : ''); }
      pollPad();
    },
    destroy() { win.removeEventListener('keydown', onKey); ask.remove(); view.dispose(); },
  };
}
