/* Touch, keyboard and gamepad to the input format of docs/game/CONTRACTS.md section 5: one {steer, thr, btn} per tick.
   createInputState() has no DOM and is tested by tests_js/game/input.test.mjs; createInput() wires it to the page. */
import { createTouch } from './touch.js';
import { createThumbUi } from './thumb_ui.js';
import { createFlickUi } from './flick_ui.js';
import { createDriveUi } from './drive_ui.js';
import { createPad, createShake, padsOf, touched, DRIVE_BUTTONS, PADS, noEcho, padBusy } from './pad.js';
import { padHeld } from '../../ui/padnav.js';

export const BTN = { JUMP: 1, TRICK: 2, SLIDE: 4, BOOST: 8, GRAB: 16, RESPAWN: 32, HORN: 64, HOLD: 128 };
export const MAX = 127, AFOOT = BTN.HOLD | BTN.HORN; // AFOOT: off the board, or back on it (skater/rider.js)
/** Digital steering moves this far per tick toward full lock, so a key tap is a small correction. */
export const KEY_STEER_STEP = 16;
/** On foot (skater/rider.js) a stick, or the arrow keys, point where to go as the camera sees it: he turns that way and keeps running, and how far it is pushed is only how fast. Pushed a little, he turns where he stands.
    i: the stick as { steer, thr }; h: his heading, view: the camera's, rad. */
const AIM = { gain: 1.3, still: 0.06, step: 0.32, ahead: 0.1 }; // share of the quickest turn for each rad he is off; share of the stick's way that does nothing, and up to where he only turns; rad to a side that still is straight ahead
export function aimOnFoot(i, h, view) {
  const far = Math.min(1, Math.hypot(i.steer, i.thr) / MAX); if (far < AIM.still) return { steer: 0, thr: 0, btn: i.btn };
  const to = Math.atan2(i.steer, i.thr), off = view + (Math.abs(to) < AIM.ahead ? 0 : to) - h, turn = Math.atan2(Math.sin(off), Math.cos(off));
  return { steer: Math.round(Math.max(-1, Math.min(1, turn * AIM.gain)) * MAX) || 0, thr: far < AIM.step ? 0 : Math.round(far * MAX), btn: i.btn };
}
const KEY_CARVE = 108; // the hardest carve that still grips
const PAD_DEAD = 0.15, SCHEME = 'deathfog.controls', RUMBLE = 'deathfog.rumble';
export const SCHEMES = { thumb: 'one thumb', sticks: 'two sticks', buttons: 'stick and buttons' }; // touch controls; a car or bus has its own one thumb (drive_ui.js), else the stick and buttons

/** KeyboardEvent.code to action. Physical positions, so WASD works on any layout. Drifting (SLIDE) is the main action, so it gets Space, A and RB. */
export const KEYS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: BTN.SLIDE, KeyX: BTN.SLIDE, KeyJ: BTN.JUMP, KeyK: BTN.TRICK, KeyL: BTN.GRAB, ShiftLeft: BTN.BOOST, ShiftRight: BTN.BOOST,
  KeyR: BTN.RESPAWN, KeyH: BTN.HORN,
};
export const FEET_KEY = 'KeyF', FEET_PAD = 11; // only for the new skater: the right stick pressed
export const PAUSE_KEYS = ['Escape', 'KeyP'];
/** Standard-mapping gamepad button index to bit. 6 and 7 are the analog triggers, 9 pauses. */
export const PAD_BUTTONS = { 0: BTN.SLIDE, 1: BTN.JUMP, 2: BTN.TRICK, 3: BTN.GRAB, 4: BTN.BOOST, 5: BTN.SLIDE, 8: BTN.RESPAWN, 10: BTN.HORN };

const clampAxis = (v) => (v > 1 ? 1 : v < -1 ? -1 : v || 0);
const toInt = (v) => Math.round(clampAxis(v) * MAX) || 0; // || 0 turns -0 into 0
const dead = (v) => { const a = Math.abs(v || 0); return a <= PAD_DEAD ? 0 : Math.sign(v) * (a - PAD_DEAD) / (1 - PAD_DEAD); };
const strongest = (...v) => v.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
const pressed = (b) => !!b && (b.pressed || b.value > 0.5);

/** Merge of all input sources. read() is called once per tick; a press shorter than a tick is still reported once. */
export function createInputState({ buttons = PAD_BUTTONS } = {}) { // buttons: what those of a gamepad mean
  const keys = new Set(), touchBtn = new Map();
  let stickX = 0, stickY = 0, latch = 0, keySteer = 0;
  let pad = { x: 0, y: 0, btn: 0 }, padPrev = 0, padBlock = 0, padStart = false;

  const keyBits = () => { let m = 0; for (const c of keys) if (typeof KEYS[c] === 'number') m |= KEYS[c]; return m; };
  const has = (a) => { for (const c of keys) if (KEYS[c] === a) return true; return false; };

  return {
    /** Returns true when the key is one the game uses. */
    key(code, down) {
      const a = KEYS[code]; if (a === undefined) return false;
      if (down) { if (!keys.has(code) && typeof a === 'number') latch |= a; keys.add(code); } else keys.delete(code);
      return true;
    },
    /** Touch stick, each -1..1, up positive. */
    stick(x, y) { stickX = clampAxis(x); stickY = clampAxis(y); },
    /** A press from a menu: reported on the next read. */
    press(bit) { latch |= bit; },
    /** A touch button held by one pointer; several pointers may hold the same bit. */
    button(bit, pointerId, down) {
      if (down) { touchBtn.set(pointerId, bit); latch |= bit; } else touchBtn.delete(pointerId);
    },
    /** Feed the current Gamepad (or null). Returns true on the tick Start goes down. */
    gamepad(gp) {
      if (!gp) { pad = { x: 0, y: 0, btn: 0 }; padPrev = 0; padBlock = 0; padStart = false; return false; }
      const b = gp.buttons || [], ax = gp.axes || [];
      let btn = 0; for (const i in buttons) if (pressed(b[i])) btn |= buttons[i];
      padBlock &= btn; // a button blocked by reset() frees once released
      latch |= btn & ~padPrev & ~padBlock; padPrev = btn;
      const trig = (i) => (b[i] ? (b[i].value ?? (b[i].pressed ? 1 : 0)) : 0);
      const trg = trig(7) - trig(6);
      const dpad = (p, n) => (pressed(b[p]) ? 1 : 0) - (pressed(b[n]) ? 1 : 0);
      pad = { x: strongest(dead(ax[0]), dpad(15, 14)), y: strongest(-dead(ax[1]), dpad(12, 13), Math.abs(trg) > 0.05 ? trg : 0), btn: btn & ~padBlock };
      const start = pressed(b[9]), edge = start && !padStart; padStart = start; return edge;
    },
    read() {
      const kx = (has('right') ? 1 : 0) - (has('left') ? 1 : 0), ky = (has('up') ? 1 : 0) - (has('down') ? 1 : 0);
      if (!kx) keySteer = 0;
      else {
        if (keySteer * kx < 0) keySteer = 0; // reversing starts from centre
        keySteer = kx > 0 ? Math.min(MAX, keySteer + KEY_STEER_STEP) : Math.max(-MAX, keySteer - KEY_STEER_STEP);
      }
      const full = (keyBits() & BTN.SLIDE) ? MAX : KEY_CARVE; keySteer = Math.min(full, Math.max(-full, keySteer)); // a key has no half way: on its own it carves up to the grip, SLIDE goes past it
      const steer = strongest(keySteer, toInt(stickX), toInt(pad.x));
      const thr = strongest(ky * MAX, toInt(stickY), toInt(pad.y));
      let btn = keyBits() | pad.btn | latch; for (const bit of touchBtn.values()) btn |= bit;
      latch = 0;
      return { steer, thr, btn };
    },
    /** Drop everything held. Pad buttons still down stay ignored until released, so a menu press does not jump. */
    reset() { keys.clear(); touchBtn.clear(); stickX = stickY = keySteer = latch = 0; padBlock = padPrev; pad = { x: 0, y: 0, btn: 0 }; },
  };
}

const firstPad = (win) => {
  try { for (const g of win.navigator.getGamepads?.() || []) if (g && g.connected !== false) return g; } catch { /* no gamepad API */ }
  return null;
};

export function createInput({ win = window, doc = win.document, root = doc.body, isTouch = win.matchMedia?.('(pointer: coarse)').matches || false, onPause = () => {}, onExit = () => {}, onTouch = null, slides = false, sim2 = false, tidy = false, pads = false, onHints = null, onSecond = null } = {}) { // onSecond(): two controllers are in use, and one skater. pads: a controller has controls of its own (pad.js).
  // slides: for skater/player.js; sim2: 4-wheel + 10-DOF continuous PoseIntent mode
  const state = createInputState(pads ? { buttons: DRIVE_BUTTONS } : {}), pad = pads ? createPad() : null, shake = pads ? createShake() : null;
  /* which the player used last: the names on the screen go by it (padInUse in pad.js), and only that one steers */
  let padOn = false, shakes = true; try { shakes = win.localStorage.getItem(RUMBLE) !== 'off'; } catch { /* storage blocked */ }
  let slot = -1; const held = [], thePad = () => (pads ? (slot < 0 ? null : padsOf(win, doc)[slot] || null) : firstPad(win)); // slot: of several controllers the one touched last; held: what is down on each
  let first = -1, second = false; // the controller used first, and whether another was seen: said once
  const usePad = (n) => { if (!pads || slot === n) return; if (n >= 0) { if (first < 0) first = n; else if (n !== first && !second && on && padsOf(win, doc)[first]) { second = true; onSecond?.(); } } shake.stop(thePad()); slot = n; padOn = n >= 0; doc.body.dataset.dfPad = padOn ? 'on' : ''; blurPad(); };
  const blurPad = () => { const gp = padOn ? thePad() : null; state.gamepad(gp); state.reset(); pad?.reset(gp); };
  const other = (e) => { if (e?.type !== 'pointerdown' || !e.target?.closest?.('.df-practise')) usePad(-1); }, /* a press on the practice bar must not change the bar before its click lands */  gone = () => { if (padOn && !thePad()) { usePad(-1); pause(); } };
  /* a stick or button moved that was at rest: seen on every frame, in the menus too. What a hand still holds while the other goes to the keys does not count. Menu pauses from here, also as the first thing pressed */
  const scan = () => { padBusy(win); let menu = false; padsOf(win, doc).forEach((gp, n) => { const now = touched(gp), fresh = now & ~(held[n] || 0); held[n] = now; if (fresh) usePad(n); if (fresh & (1 << PADS.MENU)) menu = true; }); if (menu) pause(); };
  let watch = 0; const look = () => { watch = win.requestAnimationFrame(look); scan(); };
  if (pads) { noEcho(win); doc.body.dataset.dfPad = ''; watch = win.requestAnimationFrame(look); for (const n of ['keydown', 'pointerdown']) win.addEventListener(n, other, true); win.addEventListener('gamepaddisconnected', gone); }
  let pace = 0, beat = 0, afoot = false, feetPad = false, way = 0, view = 0; // m/s, and ticks forward has been held
  /* with keys or a stick, forward pushes off while slow and crouches once rolling fast */
  const pushes = (i) => { if (afoot || i.thr < MAX || i.btn & (BTN.SLIDE | BTN.JUMP | BTN.GRAB) || (pace > 6 && beat % 60 === 0)) { beat = 0; return i; } if (beat++ % 60 < 18) { i.btn |= BTN.GRAB; i.thr = 76; } else i.thr = 0; return i; };
  let on = false, deck = 0, touch = null, thumb = null, flick = null, drive = null, kind = 'skater', scheme = 'thumb';
  try { scheme = new URLSearchParams(win.location.search).get('controls') || win.localStorage.getItem(SCHEME) || scheme; } catch { /* storage blocked */ }
  const offered = slides ? { thumb: SCHEMES.thumb } : SCHEMES; if (!offered[scheme]) scheme = 'thumb'; // the other layouts are made for today's slides
  const mine = () => (kind === 'passenger' ? 'none' : kind === 'skater' ? scheme : scheme === 'thumb' ? 'drive' : 'buttons'); // which controls this body gets
  const using = () => (on && touch ? { thumb, sticks: flick, drive }[mine()] || null : null); // the gesture reader in use
  const showTouch = () => { if (!touch) return; const k = mine(); touch.show(on, kind, k === 'drive' ? 'thumb' : k); thumb.show(on && k === 'thumb'); flick.show(on && k === 'sticks'); if (k === 'drive') drive.setKind(kind); drive.show(on && k === 'drive'); };
  let walks = false, exit = ''; // may he get off the board here; the way out of a vehicle: 'out', 'off' or none
  const step = () => { state.button(AFOOT, 'feet', true); state.button(0, 'feet', false); }; // once
  const pause = () => { if (on) onPause(); };
  const ensureTouch = () => {
    if (touch) return;
    touch = createTouch({ doc, root, state, onPause: pause, onFeet: () => { if (exit) onExit(); else if (slides) step(); }, respawn: !tidy, onHints }); // tidy: Back on the street is in the pause menu
    thumb = createThumbUi({ doc, root: touch.el, win, onTouch, slides, follow: sim2 });
    flick = createFlickUi({ doc, root: touch.el, state, win, onTouch });
    drive = createDriveUi({ doc, root: touch.el, win }); drive.setDeck(deck || 0.3);
    showTouch();
  };
  const kd = (e) => {
    if (!on || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (PAUSE_KEYS.includes(e.code)) { e.preventDefault(); if (!e.repeat) pause(); return; }
    if (exit && e.code === FEET_KEY) { e.preventDefault(); if (!e.repeat) onExit(); return; }
    if (slides && kind === 'skater' && walks && e.code === FEET_KEY) { e.preventDefault(); if (!e.repeat) step(); return; }
    if (state.key(e.code, true)) e.preventDefault();
  };
  const ku = (e) => { state.key(e.code, false); };
  const blur = () => { state.reset(); if (pads) blurPad(); touch?.release(); thumb?.release(); flick?.release(); drive?.release(); };
  const hidden = () => { if (doc.hidden) { blur(); pause(); } };
  const firstTouch = (e) => { if (e.pointerType === 'touch') ensureTouch(); };
  win.addEventListener('keydown', kd); win.addEventListener('keyup', ku); win.addEventListener('blur', blur);
  win.addEventListener('pointerdown', firstTouch); doc.addEventListener('visibilitychange', hidden);
  if (isTouch) ensureTouch();

  const read = () => {
    if (!on) return { steer: 0, thr: 0, btn: 0 };
    const gp = thePad(); if (pads) { const i = padRead(gp); if (i) return i; } else { if (state.gamepad(gp)) pause(); if (walks) { const b = pressed(gp?.buttons?.[FEET_PAD]); if (b && !feetPad) step(); feetPad = b; } }
    const i = slides && kind === 'skater' ? pushes(state.read()) : state.read(), g = using(); if (!g) return i;
    const now = win.performance.now(), t = g.read(now); // in a slide, thumb down only stands taller: -32 is short of the braking check
    if (sim2 && g === thumb && (g.active?.() || !(i.steer || i.thr || i.btn))) return { steer: strongest(i.steer, t.steer), thr: strongest(i.thr, t.thr), btn: i.btn | t.btn, intent: g.intent(now, pace) }; // also after the last finger has lifted: input without an intent is a keyboard's, and there letting go ends the slide, so a U would never come round
    if (slides && g === thumb) return { steer: strongest(i.steer, t.steer), thr: strongest(i.thr, t.thr), btn: i.btn | t.btn };
    return { steer: g === flick && Math.abs(i.steer) > 20 ? i.steer : strongest(i.steer, t.steer), thr: g !== drive && t.btn & BTN.SLIDE ? Math.max(-32, strongest(i.thr, t.thr)) : strongest(i.thr, t.thr), btn: i.btn | t.btn };
  };
  /* while the ring is on something on the screen, A, B and the cross are its own, and until they are let go (../../ui/padnav.js) */
  const OWN = [PADS.A, PADS.B, 12, 13, 14, 15], NONE = { pressed: false, value: 0 }; let quiet = [];
  const hushed = (gp) => { quiet = padHeld(doc) ? OWN : quiet.filter((i) => pressed(gp.buttons[i])); return quiet.length ? { axes: gp.axes, buttons: [...gp.buttons].map((b, i) => (quiet.includes(i) ? NONE : b)) } : gp; };
  /* with a controller in the hand: his own reader for the skater, the plain one for a car or bus */
  const padRead = (gp0) => {
    if (!padOn || !gp0) { state.gamepad(null); return null; } const gp = hushed(gp0);
    const b = pressed(gp.buttons[PADS.B]), press = b && !feetPad; feetPad = b;
    if (press) { if (exit) onExit(); else if (walks && kind === 'skater') step(); }
    if (kind !== 'skater') { state.gamepad(gp); return kind === 'passenger' ? { steer: 0, thr: 0, btn: 0 } : state.read(); }
    const i = pad.read(gp), more = state.read(); i.btn |= more.btn; if (!i.intent || !sim2) delete i.intent; return i; // more: getting off the board, back on the street
  };
  return {
    read() { const i = read(); return afoot && on ? aimOnFoot(i, way, view) : i; },
    /** The player's skater as drawn, once a frame: the one-thumb controls show its weight. eye: which way the camera looks, rad. */
    frame(s, eye = s.h) {
      if (pads) { const q = pad.s; q.speed = s.speed || 0; q.air = s.state === 1; q.sliding = s.state === 2; q.afoot = !!s.afoot; q.stance = s.stance || 1; q.fakie = !!s.fakie; if (padOn && on) shake.frame(thePad(), s, win.performance.now(), shakes); }
      pace = s.speed || 0; afoot = slides && !!s.afoot; way = s.h; view = eye; using()?.frame(s); if (!touch) return;
      touch.feet(exit || (slides && walks && kind === 'skater' && s.state !== 4 && (afoot || (s.state === 0 || s.state === 5 || s.state === 6) && (pace < (touch.walking ? 6.5 : 5.8))) ? (afoot ? 'board' : 'walk') : '')); // no faster than he can run
    },
    /** May the new skater get off his board here? */
    walks(v) { walks = !!v && slides; },
    /** The way out of what he sits in: 'out' of a car or bus he drives, 'off' a bus he rides on, '' for none. */
    exits(v) { exit = v || ''; },
    /** Where the one thumb goes (place() in thumb_ui.js), null while other controls are in use. */
    place: () => (thumb && !padOn && using() === thumb ? thumb.place() : null),
    /** How much of the screen steers with one thumb, 0..1. */
    setDeck(v) { deck = v; thumb?.setDeck(v); drive?.setDeck(v); },
    /** The touch controls: a key of SCHEMES. schemes() is null on a device without touch. */
    schemes: () => (touch ? offered : null), scheme: () => scheme,
    setScheme(v) { if (!offered[v]) return; scheme = v; try { win.localStorage.setItem(SCHEME, v); } catch { /* storage blocked */ } blur(); showTouch(); },
    /* k = the mode's kind, 'skater' when left out, or 'passenger', who has nothing to steer; it picks the touch buttons */
    show(v, k = 'skater') {
      if (v && doc.body) doc.body.dataset.dfKind = k; // the HUD teaches drifting to skaters only
      if (v && k !== kind) { kind = k; showTouch(); }
      if (on === !!v) return;
      if (v && pads) scan(); // the press that closed a menu is no press in the game
      on = !!v;
      if (on && !pads) state.gamepad(firstPad(win)); // so reset() knows what is already held
      if (!on) shake?.stop(thePad()); else feetPad = pads ? pressed(thePad()?.buttons?.[PADS.B]) : true; // a button that is down has to be let go first
      blur(); showTouch();
    },
    reset: blur,
    /** Shaking the controller: null where there is none in use. */
    rumble: () => (padOn ? shakes : null), setRumble(v) { shakes = !!v; if (!v) shake?.stop(thePad()); try { win.localStorage.setItem(RUMBLE, v ? 'on' : 'off'); } catch { /* storage blocked */ } },
    /** Back on the street, chosen in a menu. Call it once the game runs again. */
    respawn() { state.press(BTN.RESPAWN); },
    /** Show or hide the button that turns the hints off. */
    offerHints(v) { touch?.offerHints(!!v); },
    destroy() {
      if (pads) { win.cancelAnimationFrame(watch); for (const n of ['keydown', 'pointerdown']) win.removeEventListener(n, other, true); win.removeEventListener('gamepaddisconnected', gone); shake.stop(thePad()); delete doc.body.dataset.dfPad; }
      win.removeEventListener('keydown', kd); win.removeEventListener('keyup', ku); win.removeEventListener('blur', blur);
      win.removeEventListener('pointerdown', firstTouch); doc.removeEventListener('visibilitychange', hidden);
      thumb?.destroy(); flick?.destroy(); drive?.destroy(); touch?.destroy(); touch = thumb = flick = drive = null; on = false;
    },
  };
}
