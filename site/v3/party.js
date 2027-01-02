/* The split screen on one computer (beta): up to four copies of the game in one page, a controller each, all in one crew online. Every copy is the whole page of the game, unchanged, in a frame of its own;
   it asks window.__party at its start (index.html), and sit() gives it the browser as its player should see it: their controller, their settings, their share of the sound. Friends elsewhere join by the crew's link.
   Guide: docs/game/SPLIT_SCREEN.md. */
import { createSeats, layoutOf, layoutName, nextLayout, LAYOUTS, KEYS, shelf, cellar, aloneFor, furnish } from './party_seats.js';
import { qrOf, qrPath } from './party_qr.js';
import { newCrew } from './game/net/invite.js';
import { loadPlaces, placeLink } from './game/net/places.js';
import { columnsOf } from './ui/parts.js';
import { touched, pressed, PADS, padBusy } from './game/ui/pad.js';
import { padNav } from './ui/padnav.js';
import { keepRows } from './game/ui/rows.js';
import { deskButtons } from './desk.js';

const $ = (id) => document.getElementById(id), KEPT = 'deathfog.party', LONG = 800, SHOWN = 2500, TAP = 200, GUIDE = 16; // ms Menu is held for the panel; ms the Party button stays after the mouse has moved; ms a short press of Menu lasts for the game
const kept = (() => { try { return JSON.parse(sessionStorage.getItem(KEPT)) || {}; } catch { return {}; } })(), code = kept.code || newCrew(), HOME = new URL('./?beta=1', location.href).href, FEAT = new URLSearchParams(location.search).get('feat'); // a switch turned off here holds for the list of levels too
const seats = createSeats(), was = new Map(), held = new Map(), tapped = new Map(), outs = new Map(), hushed = new Set(), joining = new Set(); // was: what is down on each controller; held: since when its Menu button is; outs: since when B is held in the panel; tapped: until when the game sees a short press of it; hushed: controllers whose buttons mean nothing to the game until they are let go
let place = kept.place || 'sf', link = placeLink(place, code, HOME), moving = false; // place: the level the party is on; moving: the crew is just being told of another one
let shape = LAYOUTS.some((l) => l[0] === kept.shape) ? kept.shape : 'grid', open = true, on = false, hide = 0, said = '';
const keep = () => { try { sessionStorage.setItem(KEPT, JSON.stringify({ code, shape, place })); } catch { /* blocked: a reload begins a new crew */ } }; keep();
const pads = () => { try { return [...navigator.getGamepads()].filter((g) => g && g.connected !== false && g.mapping === 'standard'); } catch { return []; } };

// @sec: what a copy of the game sees
const store = (win, kind, name, alone) => { let real; try { real = window[kind]; } catch { return null; } const box = shelf(real, name, alone); Object.defineProperty(win, kind, { configurable: true, get: () => box }); return box; };
/// A controller as the game sees it. Menu held long is for the party's panel, so a press reaches the game only when it was short, as it is let go.
/// calls: until the game goes by the controller, its Guide button, which does nothing there, blinks: the game takes a controller up at its first press and ignores that press, and the first push would be lost.
const asSeen = (g, calls) => { const down = performance.now() < (tapped.get(g.index) || 0), { index, id, connected, mapping, timestamp, axes, vibrationActuator } = g; return { index, id, connected, mapping, timestamp, axes, vibrationActuator, buttons: Array.from({ length: Math.max(g.buttons.length, GUIDE + 1) }, (_, i) => g.buttons[i]).map((b, i) => (i === PADS.MENU ? { pressed: down, touched: down, value: +down } : i === GUIDE ? { pressed: calls, touched: calls, value: +calls } : b)) }; };
function sit(win) {
  const seat = seats.list.find((s) => s.frame && s.frame.contentWindow === win); if (!seat) return; const { n } = seat;
  const box = store(win, 'localStorage', `party${n}.`, aloneFor(n)); store(win, 'sessionStorage', `party${n}.`, () => true);
  if (box) try { let first; try { first = JSON.parse(localStorage.getItem('deathfog.me')).look.jacket; } catch { /* never dressed */ } furnish(box, n, first, !seat.furnished); seat.furnished = true; } catch { /* full or blocked: they look alike */ }
  try { const idb = window.indexedDB, own = idb && cellar(idb, `party${n}.`); if (own) Object.defineProperty(win, 'indexedDB', { configurable: true, get: () => own }); } catch { /* blocked: no clips */ }
  pointing(win, seat);
  Object.defineProperty(win.navigator, 'getGamepads', { configurable: true, value: () => { const l = [], { who } = seat; if (typeof who === 'number' && !open && !hushed.has(who)) { const g = navigator.getGamepads()[who]; if (g) l[who] = asSeen(g, win.document.body?.dataset.dfPad === '' && performance.now() % 400 < 200); } return Array.from(l, (g) => g || null); } });
  win.__seat = { n, ratio: () => Math.min(devicePixelRatio, 1.25), travel, moving: () => moving, busy: () => seat.who !== KEYS && padBusy(window), // four pictures on one graphics card: fewer pixels each than the page alone takes (streetRatio in app.js)
    screen: screenLabel, turn: () => choose(nextLayout(shape)) }; // the layout from a player's own Pause menu (open/street.js): its words, null when there is one view; and the next one
  const Ctx = win.AudioContext; seat.gains = [];
  if (Ctx) win.AudioContext = class extends Ctx { // everything this copy plays goes through one more knob
    constructor(...a) { super(...a); this.knob = this.createGain(); this.knob.connect(super.destination); seat.gains.push(this.knob.gain); loud(); }
    get destination() { return this.knob || super.destination; }
  };
}
/// The page has one keyboard focus, and it belongs to who plays with the keys. In a controller's frame the game's menus point at a button in name only: the frame says it is the active one, and it is drawn as such.
function pointing(win, seat) {
  const doc = win.document, H = win.HTMLElement.prototype, { focus, blur } = H, real = Object.getOwnPropertyDescriptor(win.Document.prototype, 'activeElement').get; let at = null;
  const point = (el) => { if (at === el) return; at?.classList.remove('seat-at'); at = el; el?.classList.add('seat-at'); }, style = doc.createElement('style');
  style.textContent = '#splitbtn, #worldbtn, .cl-back, .cl-out, [data-a="world"] { display: none !important; }'; doc.documentElement.append(style); // the ways out to the maps: where a controller is lost, or the page thrown back
  H.focus = function (o) { if (seat.who === KEYS) { point(null); focus.call(this, o); return; } if (!this.isConnected) return; const r = real.call(doc); if (r && r !== doc.body) blur.call(r); point(this); if (!o?.preventScroll) this.scrollIntoView({ block: 'nearest' }); this.dispatchEvent(new win.FocusEvent('focusin', { bubbles: true })); };
  H.blur = function () { if (at === this) point(null); blur.call(this); };
  doc.addEventListener('focusin', (e) => { if (e.isTrusted) point(null); }, true); // a click
  Object.defineProperty(doc, 'activeElement', { configurable: true, get: () => (at?.isConnected ? at : real.call(doc)) });
}
const loud = () => { for (const s of seats.list) for (const g of s.gains || []) g.value = 1 / Math.sqrt(seats.list.length); };
window.__party = { sit };

// @sec: the views
function fit() {
  const n = seats.list.length, { cols, rows } = layoutOf(shape, n), v = $('views').style; v.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`; v.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  for (const s of seats.list) if (s.view) s.view.style.order = s.n; loud(); // by style: a frame that is moved in the page would load again
}
function show(seat) {
  if (seat.view) return; const view = seat.view = document.createElement('div'), f = seat.frame = document.createElement('iframe'), note = seat.note = document.createElement('p'); view.className = 'view'; note.hidden = true;
  f.title = `Player ${seat.n}`; f.allow = 'autoplay; fullscreen; gamepad; clipboard-write; screen-wake-lock'; view.append(f, note); $('views').append(view); fit(); seat.furnished = seat.landed = false; f.src = link; // on the page and in its place first: a game that starts without a size draws nothing
}
/// A copy that has left the game, for another page or for the city's map, where no controller works, is opened again: it lands next to the others.
function mind() { for (const s of seats.list) { const w = s.frame?.contentWindow; let st = ''; try { st = w.__dbg?.city?.state || ''; } catch { /* another site */ } if (st === 'street') s.landed = true; else if (st === 'above' && s.landed) again(s); } }
const again = (s) => { s.landed = false; s.frame.src = link; };
setInterval(mind, 1000);

// @sec: another level
/// The whole screen goes to another level, in the same crew: every view opens it, and nobody loses their seat. Friends elsewhere hear of it from the first view that is online (tell in game/open/crew.js); first: the one to ask first, null: they know.
async function travel(id, first = undefined) {
  if (moving) return; if (id === place) { if (on && open) toGame(); return; }
  if (on && first !== null) { moving = true; draw(); for (const tell of new Set([first, ...seats.list.map((s) => s.frame?.contentWindow.__seat?.tell)])) try { if (await tell?.(id)) break; } catch { /* a view that is loading */ } moving = false; }
  place = id; link = placeLink(id, code, HOME); keep(); invite(); for (const s of seats.list) if (s.frame) { s.landed = false; s.frame.contentWindow.location.replace(link); } // not by src: that would leave a step for the Back button in each view
  if (on && open) toGame(); else draw();
}
loadPlaces(FEAT ? `${HOME}&feat=${encodeURIComponent(FEAT)}` : HOME).then((l) => {
  if (!l.some((p) => p.id === place)) travel('sf', null);
  for (const p of l) { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = p.id; b.textContent = p.name; b.title = p.area; b.onclick = () => travel(p.id); $('places').append(b); } $('places').style.setProperty('--n', columnsOf(l.length)); $('places').hidden = false; draw();
}, () => { /* no list: San Francisco, as before */ });
function drop(seat) { seat.view?.remove(); seat.view = seat.frame = null; seats.leave(seat); fit(); }
const toKeys = () => { const s = seats.of(KEYS); if (s?.frame && !open) s.frame.contentWindow.focus(); };
/// Browsers let a page sound only after a click or a key, and the copies hear of those only in their own frame.
function wake() { if (open || !navigator.userActivation?.hasBeenActive) return; for (const s of seats.list) if (s.frame?.contentWindow?.__ready) s.frame.contentWindow.dispatchEvent(new Event('pointerup')); }
setInterval(wake, 3000);

// @sec: the panel
const nameOf = (s) => (s.who === null ? 'Controller lost. Press A on one to go on' : s.who === KEYS ? 'Keyboard' : `Controller ${s.who + 1}`);
function draw() {
  $('panel').hidden = !open; $('open').hidden = open; const { list } = seats;
  $('seats').replaceChildren(...[1, 2, 3, 4].map((n) => { const s = list.find((q) => q.n === n), li = document.createElement('li'), b = document.createElement('b'), t = document.createElement('span'); b.textContent = `Player ${n}`; t.textContent = s ? nameOf(s) : 'Press A to join'; li.append(b, t); if (s) { const out = document.createElement('button'); out.type = 'button'; out.textContent = 'Leave'; out.setAttribute('aria-label', `Player ${n} leaves`); out.onclick = () => { quit(s); $('go').focus(); }; li.append(out); } return li; }));
  for (const b of $('places').children) { b.setAttribute('aria-pressed', String(b.dataset.id === place)); b.disabled = moving; }
  for (const b of $('shapes').children) { b.textContent = layoutName(b.dataset.id, list.length); b.setAttribute('aria-pressed', String(b.dataset.id === shape)); }
  $('say').textContent = said || (on ? 'The game goes on while this is open, without your controllers.' : 'Press A on each controller, or Enter for the keyboard.');
  $('go').textContent = on ? 'Back to the game' : 'Start'; $('go').disabled = !list.length; $('end').hidden = !on; $('alone').hidden = on;
  $('keys').textContent = `Menu ${on ? 'goes back to the game' : 'starts'}. ${on ? 'Hold B' : 'B'} or, on the keyboard, Backspace gives up a place. While you skate, the layout is also in your Pause menu, and holding Menu comes back here. A new controller joins with A at any time.`;
  for (const s of list) if (s.note) { s.note.hidden = s.who !== null; s.note.textContent = 'Controller lost. Press A on one to go on'; }
}
const screenLabel = () => (seats.list.length > 1 ? `Screen: ${layoutName(shape, seats.list.length)}` : null);
/// A Pause menu that another player has open already says the new layout too.
function relabel() { for (const s of seats.list) for (const t of s.frame?.contentDocument?.querySelectorAll('[data-custom="screen"] em') || []) t.textContent = layoutName(shape, seats.list.length); }
function choose(id) { shape = id; keep(); fit(); draw(); relabel(); }
function toPanel() { open = true; said = ''; draw(); $('go').focus(); }
function toGame() { if (!seats.list.length) return; open = false; on = true; said = ''; for (const g of pads()) hushed.add(g.index); seats.list.forEach(show); draw(); toKeys(); wake(); }
$('alone').onclick = () => { location.href = './?beta=1'; }; $('alone').after(...deskButtons().filter((b) => b.dataset.desk === 'desk-quit'));
function finish() { for (const s of seats.list) hush(s); for (const s of [...seats.list]) drop(s); on = false; open = true; said = ''; draw(); }
const hush = (s) => { if (typeof s.who === 'number') hushed.add(s.who); }; // the press that gave up the place takes none again
function quit(seat) { hush(seat); drop(seat); said = ''; if (on && !seats.list.length) finish(); else draw(); }
function join(who) { const got = seats.press(who); if (!got) return; if (typeof who === 'number') hushed.add(who); if (!open) show(got.seat); else if (on) said = `Player ${got.seat.n} is in.`; draw(); toKeys(); }

for (const [id] of LAYOUTS) { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = id; b.onclick = () => choose(id); $('shapes').append(b); }
$('go').onclick = toGame; $('end').onclick = finish; $('open').onclick = toPanel;
$('copy').onclick = () => navigator.clipboard.writeText(link).then(() => { $('copy').textContent = 'Copied'; }, () => { $('copy').textContent = 'Copying is blocked, use the code'; });
/// The invitation leads to where the party is.
function invite() { const q = qrOf(link), s = $('code'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', `-4 -4 ${q.length + 8} ${q.length + 8}`); s.setAttribute('shape-rendering', 'crispEdges'); path.setAttribute('d', qrPath(q)); s.replaceChildren(path); $('copy').textContent = 'Copy link'; }
invite();
let ringed = false; addEventListener('keydown', () => { ringed = nav.on; }, true); // before the ring goes at the first key: what it stands on is a controller's choice, not that of who is at the keys
addEventListener('keydown', (e) => {
  if (e.repeat || padBusy(window, true)) return; if (!open) { if (e.code === 'Escape') toPanel(); return; } const plain = !e.target.closest?.('button');
  if (e.code === 'Enter' && !seats.of(KEYS) && (plain || e.target === $('go') || ringed)) { e.preventDefault(); join(KEYS); } else if (e.code === 'Backspace' && seats.of(KEYS)) quit(seats.of(KEYS)); else if (e.code === 'Enter' && plain) toGame(); else if (e.code === 'Escape' && on) toGame();
});
/* the button for the mouse: over the views only while it moves. The frames get the mouse, so they are asked too */
const near = () => { $('open').classList.add('near'); clearTimeout(hide); hide = setTimeout(() => $('open').classList.remove('near'), SHOWN); };
addEventListener('mousemove', near); addEventListener('gamepaddisconnected', (e) => { was.delete(e.gamepad.index); hushed.delete(e.gamepad.index); if (seats.lost(e.gamepad.index)) draw(); });

// @sec: the controllers, once a frame
function look(now) {
  requestAnimationFrame(look);
  for (const g of pads()) {
    const k = g.index, down = touched(g), fresh = down & ~(was.get(k) ?? down), hit = (b) => !!(fresh & (1 << b)); was.set(k, down); if (!down) hushed.delete(k); // what is down when it is first seen is no press, except A, with which a browser shows a controller at all
    if (!seats.of(k) && pressed(g.buttons[PADS.A]) && !hushed.has(k)) { join(k); joining.add(k); continue; } if (!pressed(g.buttons[PADS.A]) && joining.delete(k) && open) nav.take(k);
    if (!seats.of(k)) continue; const menu = pressed(g.buttons[PADS.MENU]);
    if (open) { if (hit(PADS.MENU)) toGame(); else if (hit(PADS.B)) { if (on) outs.set(k, now); else quit(seats.of(k)); } else if (!pressed(g.buttons[PADS.B])) outs.delete(k); else if (now - outs.get(k) > LONG) { outs.delete(k); quit(seats.of(k)); } held.delete(k); } else if (hushed.has(k)) held.delete(k); else if (!menu) { if (held.delete(k)) tapped.set(k, performance.now() + TAP); } else if (!held.has(k)) held.set(k, now); else if (now - held.get(k) > LONG) { held.delete(k); toPanel(); }
  }
}
$('views').addEventListener('load', (e) => {
  const s = seats.list.find((q) => q.frame === e.target); if (s) s.landed = false; /* it may load itself again, and passes the map on its way down */ try { const w = e.target.contentWindow; w.addEventListener('mousemove', near); if (s && !w.__seat && w.location.href !== 'about:blank') again(s); } catch { /* another site */ if (s) again(s); }
}, true);
/* the panel with a controller (ui/padnav.js), for all who have a place. The press of A that takes a place presses nothing else; Menu and B are look()'s */
const nav = padNav(window); nav.layer({ el: $('panel'), open: () => open, over: true, z: 1, first: '#go', zones: ['#seats', '#shapes', '#places', '.row', '#invite'], pads: (g) => !!seats.of(g.index) && !joining.has(g.index) });
draw(); keepRows($('panel')); requestAnimationFrame(look); window.__ready = true;
