/* The controls of going back in time (open/rewind.js): the button on the street, and what is on the screen while one chooses. The moments stand out there in the world; here is the bar to choose one with (now is at the right), and the buttons to ride on from there and to leave. Beside the bar a finger moves the picture, two zoom and turn it.
     view = createRewindView({ doc, root, win, on }); on = { open(), to(f) 0 the oldest, 1 now, grab(x, y) is that on you, drag(dx, dy) you along your way, pan(dx, dy), orbit(a, b), whole() all of the way or back to you, tap(x, y), zoom(f), step(seconds), go(), cancel(), save() keep the moment as a spot, spot() back to it }; spots: are there any; dragged and tapped points in pixels of the page */
import { padsOf, padHere, pressed, PADS } from './pad.js';
import { padHeld } from '../../ui/padnav.js';
import { cssTint } from '../render/echoes.js';

export const REWIND_KEY = 'KeyZ', REWIND_PAD = 14, SPOT_KEY = 'KeyC', SPOT_PADS = [15, PADS.Y], WHOLE_KEY = 'KeyF'; // the cross, left; back to the spot with the cross, right, and saving it while choosing
const KNOB = 14, HOLD = 5, FAST = 9, TAP = 9, TURN = 0.006, GLIDE = 700, TWIST = 0.12, BOTH = 14; // pixels from the end of the bar to where the knob can go; seconds a second with a key held, and with a stick all the way; pixels a finger may move and still have tapped; rad a pixel with the other mouse button; pixels a second with a stick; rad two fingers turn, and pixels they move, before the picture does
const STEP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>', ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 9.2A8.6 8.6 0 1 1 3.4 13M4 4.4v5h5M12 7.6V12.4l3.3 2"/></svg>', FLAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4M6 4.6c4-2 7 2 12 0v8.6c-5 2-8-2-12 0"/></svg>';

export function createRewindView({ doc = document, root = doc.body, win = doc.defaultView, spots = false, on }) {
  const btn = doc.createElement('button'); btn.type = 'button'; btn.className = 'df-rewind'; btn.hidden = true; btn.innerHTML = ICON; btn.setAttribute('aria-label', 'Rewind'); btn.title = 'Rewind (Z)';
  const flag = doc.createElement('button'); flag.type = 'button'; flag.className = 'df-rewind df-spot'; flag.hidden = true; flag.innerHTML = FLAG; flag.setAttribute('aria-label', 'Back to spot'); flag.title = 'Back to spot (C)';
  const el = doc.createElement('div'); el.className = 'df-time-back'; el.hidden = true; el.tabIndex = -1; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Rewind');
  el.innerHTML = `<div class="df-back-low"><p></p><div class="df-back-top"><output></output><button type="button" class="df-back-whole" data-a="whole">Whole path</button></div><div class="df-back-row"><button type="button" class="df-back-step" data-step="-1" aria-label="Earlier">${STEP}</button><div class="df-back-bar" role="slider" tabindex="0" aria-label="How far back"><i></i><b></b></div><button type="button" class="df-back-step" data-step="1" aria-label="Later">${STEP}</button></div><div class="df-back-acts"><button type="button" class="df-btn" data-a="cancel">Cancel</button>${spots ? '<button type="button" class="df-btn" data-a="save">Save spot</button>' : ''}<button type="button" class="df-btn primary" data-a="go">Skate from here</button></div></div>`;
  root.append(btn, flag, el); const out = el.querySelector('output'), hint = el.querySelector('p'), go = el.querySelector('[data-a="go"]'), bar = el.querySelector('.df-back-bar'), whole = el.querySelector('[data-a="whole"]');
  bar.style.setProperty('--tints', `linear-gradient(to left, ${[0, 0.25, 0.5, 0.75, 1].map(cssTint).join(', ')})`);
  for (const [b, f] of [[btn, on.open], [flag, on.spot]]) { b.addEventListener('pointerup', (e) => { e.preventDefault(); f(); }); b.addEventListener('touchend', (e) => e.preventDefault()); b.addEventListener('click', (e) => { if (!e.detail) f(); }); } // no 'click' for a second finger while the first steers
  const fingers = new Map(), drift = { x: 0, y: 0 }; let part = 1, moved = 0, wide = 0, mine = false, grip = null, turned = 0, slid = 0, angle = 0, open = false, said = '', keys = 0, held = 0, armed = false, stepped = 0, nudge = 0, nudged = 0; // mine: the finger has you; grip: the finger on the bar, and how far beside the knob it took hold
  const two = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) }; }, along = (x) => { const r = bar.getBoundingClientRect(); return (x - r.left - KNOB) / Math.max(1, r.width - 2 * KNOB); };
  /* the bar: a finger on the knob takes it along, one beside it brings it there */
  bar.addEventListener('pointerdown', (e) => { if (e.button || grip) return; e.preventDefault(); e.stopPropagation(); try { bar.setPointerCapture(e.pointerId); } catch { /* a made-up event */ } const f = along(e.clientX), off = f - part; grip = { id: e.pointerId, off: Math.abs(off) * bar.getBoundingClientRect().width < 26 ? off : 0 }; if (!grip.off) on.to(f); });
  bar.addEventListener('pointermove', (e) => { if (grip?.id === e.pointerId) on.to(Math.max(0, Math.min(1, along(e.clientX) - grip.off))); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) bar.addEventListener(n, (e) => { if (grip?.id === e.pointerId) grip = null; });
  /* a tenth of a second, or on and on while it is held */
  for (const b of el.querySelectorAll('[data-step]')) {
    b.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); nudge = Number(b.dataset.step); nudged = 0; on.step(nudge * 0.1); try { b.setPointerCapture(e.pointerId); } catch { /* a made-up event */ } });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => { nudge = 0; }); b.addEventListener('click', (e) => { if (!e.detail) on.step(Number(b.dataset.step) * 0.1); });
  }
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* a made-up event */ } fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size === 1) { moved = 0; mine = !e.button && !e.shiftKey && on.grab(e.clientX, e.clientY); } if (fingers.size === 2) { const q = two(); wide = q.d; angle = q.a; turned = slid = drift.x = drift.y = 0; moved = 99; mine = false; } });
  el.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (fingers.size > 1) { // each of two fingers moves the middle by half
      const q = two(), a = Math.atan2(Math.sin(q.a - angle), Math.cos(q.a - angle)); if (wide > 0 && q.d > 0) on.zoom(wide / q.d); wide = q.d; angle = q.a; if (fingers.size > 2) return;
      if (Math.abs(turned) > TWIST) on.orbit(-a); else turned += a; if (Math.abs(slid) > BOTH) on.pan(dx / 2, dy / 2); else { drift.x += dx / 2; drift.y += dy / 2; slid = Math.hypot(drift.x, drift.y); } return;
    }
    moved += Math.hypot(dx, dy); if (moved <= TAP) return; if (mine) on.drag(dx, dy); else if (e.buttons & 6 || e.shiftKey) on.orbit(dx * TURN, dy * TURN); else on.pan(dx, dy);
  });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => { if (!fingers.delete(e.pointerId)) return; if (n === 'pointerup' && !fingers.size && moved <= TAP) on.tap(e.clientX, e.clientY); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('wheel', (e) => { e.preventDefault(); if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) on.step(e.deltaX / 120); else on.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  el.addEventListener('click', (e) => { const a = e.target.closest('[data-a]'); if (a) on[a.dataset.a](); if (open && e.detail) el.focus({ preventScroll: true }); /* Enter is Skate from here again */ });
  const WAY = { ArrowLeft: -1, KeyA: -1, ArrowDown: -1, [REWIND_KEY]: -1, ArrowRight: 1, KeyD: 1, ArrowUp: 1 }, down = new Set();
  const kd = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; if (!open) { const f = e.code === REWIND_KEY && !btn.hidden ? on.open : e.code === SPOT_KEY && !flag.hidden ? on.spot : null; if (f && !e.repeat && !/^(INPUT|TEXTAREA)$/.test(e.target?.tagName || '')) { e.preventDefault(); e.stopImmediatePropagation(); f(); } return; }
    if (spots && e.code === SPOT_KEY) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) on.save(); return; }
    if (WAY[e.code]) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) { down.add(e.code); on.step(WAY[e.code] * 0.1); } return; }
    if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); e.stopImmediatePropagation(); on.cancel(); } else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); const a = doc.activeElement?.dataset?.a; if (a && a !== 'go') on[a](); else if (doc.activeElement?.dataset?.step) on.step(Number(doc.activeElement.dataset.step) * 0.1); else on.go(); }
    else if (e.code === WHOLE_KEY && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); on.whole(); }
  }, ku = (e) => { down.delete(e.code); }, blur = () => down.clear();
  win.addEventListener('keydown', kd, true); win.addEventListener('keyup', ku, true); win.addEventListener('blur', blur);
  /* a controller: the cross, left, opens it and goes further back; the left stick goes either way; the right one moves the picture, the triggers zoom, X shows all of the way; A rides on, Y saves the spot, B leaves. Riding, the cross, right, is back to the spot */
  function pad(dt) {
    if (!padHere(doc)) return; if (padHeld(doc) && !open) { held = 63; return; } let m = 0, x = 0, px = 0, py = 0, z = 0; for (const g of padsOf(win, doc)) { if (!g) continue; const b = (i) => pressed(g.buttons[i]); if (b(REWIND_PAD)) m |= 1; if (b(15)) m |= 2; if (b(PADS.A)) m |= 4; if (b(PADS.B)) m |= 8; if (b(SPOT_PADS[1])) m |= 16; if (b(PADS.X)) m |= 32; const big = (v, w) => (Math.abs(w || 0) > Math.abs(v) ? w : v); x = big(x, g.axes[0]); px = big(px, g.axes[2]); py = big(py, g.axes[3]); z = big(z, (g.buttons[PADS.LT]?.value || 0) - (g.buttons[PADS.RT]?.value || 0)); }
    const now = armed ? m & ~held : 0; held = m; armed = true; if (!open) { if (now & 1 && !btn.hidden) on.open(); else if (now & 2 && !flag.hidden) on.spot(); return; }
    if (now & 8) { on.cancel(); return; } if (now & 4) { on.go(); return; } if (spots && now & 16) { on.save(); return; } if (now & 32) on.whole(); if (now & 1) on.step(-0.1); if (now & 2) on.step(0.1); stepped = m & 3 ? stepped + dt : 0; if (stepped > 0.3) on.step((m & 1 ? -1 : 1) * HOLD * dt);
    if (Math.abs(x) > 0.18) on.step(Math.sign(x) * ((Math.abs(x) - 0.18) / 0.82) ** 1.7 * FAST * dt);
    const l = Math.hypot(px, py); if (l > 0.18) { const k = ((Math.min(1, l) - 0.18) / 0.82) ** 1.5 * GLIDE * dt / l; on.pan(-px * k, -py * k); } if (Math.abs(z) > 0.08) on.zoom(Math.exp(z * 1.6 * dt));
  }
  return {
    /** Every frame. can: are the buttons there; ready: is there anything to go back to; spot: is one saved. */
    frame(dt, can, ready, spot = false) { if (flag.hidden === (can && spot)) flag.hidden = !(can && spot); if (btn.hidden === can) btn.hidden = !can; if (btn.disabled === ready) btn.disabled = !ready; pad(dt); if (!open) return; if (nudge) { nudged += dt; if (nudged > 0.3) on.step(nudge * HOLD * 0.5 * dt); } let w = 0; for (const c of down) w += WAY[c]; keys = w ? keys + dt : 0; if (keys > 0.25) on.step(Math.sign(w) * HOLD * Math.min(1, keys) * dt); },
    show(v, note = '') { open = v; el.hidden = !v; fingers.clear(); down.clear(); keys = nudge = 0; grip = null; said = ''; hint.textContent = note; if (v) { btn.hidden = flag.hidden = true; el.focus({ preventScroll: true }); doc.body.dataset.dfBack = ''; } },
    /** How much of the screen the controls take, from below: 0 to 1. */
    get tall() { const r = el.getBoundingClientRect(), q = el.querySelector('.df-back-top').getBoundingClientRect(); return r.height > 0 ? Math.max(0, (r.bottom - q.top) / r.height) : 0.3; },
    /** Neither button, until frame() brings them back. */
    away() { btn.hidden = flag.hidden = true; },
    /** The rest of the screen comes back. */
    clear() { delete doc.body.dataset.dfBack; },
    /** ago: seconds back from now, most: the most there are; color: of that moment. */
    set(ago, most, color) { const f = most > 0 ? 1 - ago / most : 1; if (f !== part) { part = f; bar.style.setProperty('--part', f.toFixed(4)); } const s = ago < 0.05 ? 'Now' : `${ago.toFixed(1)} s ago`; if (s !== said) { out.textContent = said = s; el.style.setProperty('--at', color); go.disabled = ago < 0.05; bar.setAttribute('aria-valuetext', s); bar.setAttribute('aria-valuemin', String(-Math.round(most))); bar.setAttribute('aria-valuemax', '0'); bar.setAttribute('aria-valuenow', (-ago).toFixed(1)); } },
    /** Was the picture moved, or does it show all of the way? Then the button leads back to you. */
    held(v) { const q = v ? 'Back to you' : 'Whole path'; if (whole.textContent !== q) whole.textContent = q; },
    hint(text) { if (hint.textContent !== text) hint.textContent = text; }, get open() { return open; }, el, btn, flag,
    destroy() { win.removeEventListener('keydown', kd, true); win.removeEventListener('keyup', ku, true); win.removeEventListener('blur', blur); delete doc.body.dataset.dfBack; btn.remove(); flag.remove(); el.remove(); },
  };
}
