/* The controls of going back in time (open/rewind.js): the button on the street, and what is on the screen while one chooses. The timeline is out there in the world, so here are only the seconds, one button to ride on from there and one to leave.
     view = createRewindView({ doc, root, win, on }); on = { open(), drag(dx, dy), tap(x, y), zoom(f), step(seconds), go(), cancel(), save() keep the moment as a spot, spot() back to it }; spots: are there any; dragged and tapped points in pixels of the page */
import { padsOf, padHere, pressed, PADS } from './pad.js';
import { padHeld } from '../../ui/padnav.js';

export const REWIND_KEY = 'KeyZ', REWIND_PAD = 14, SPOT_KEY = 'KeyC', SPOT_PADS = [15, PADS.Y]; // the cross, left; back to the spot with the cross, right, and saving it while choosing
const HOLD = 5, FAST = 9, TAP = 9; // seconds a second with a key held, and with a stick all the way; pixels a finger may move and still have tapped
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 9.2A8.6 8.6 0 1 1 3.4 13M4 4.4v5h5M12 7.6V12.4l3.3 2"/></svg>', FLAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4M6 4.6c4-2 7 2 12 0v8.6c-5 2-8-2-12 0"/></svg>';

export function createRewindView({ doc = document, root = doc.body, win = doc.defaultView, spots = false, on }) {
  const btn = doc.createElement('button'); btn.type = 'button'; btn.className = 'df-rewind'; btn.hidden = true; btn.innerHTML = ICON; btn.setAttribute('aria-label', 'Rewind'); btn.title = 'Rewind (Z)';
  const flag = doc.createElement('button'); flag.type = 'button'; flag.className = 'df-rewind df-spot'; flag.hidden = true; flag.innerHTML = FLAG; flag.setAttribute('aria-label', 'Back to spot'); flag.title = 'Back to spot (C)';
  const el = doc.createElement('div'); el.className = 'df-time-back'; el.hidden = true; el.tabIndex = -1; el.setAttribute('role', 'slider'); el.setAttribute('aria-label', 'How far back');
  el.innerHTML = `<div class="df-back-low"><output></output><p></p><div class="df-back-acts"><button type="button" class="df-btn" data-a="cancel">Cancel</button>${spots ? '<button type="button" class="df-btn" data-a="save">Save spot</button>' : ''}<button type="button" class="df-btn primary" data-a="go">Skate from here</button></div></div>`;
  root.append(btn, flag, el); const out = el.querySelector('output'), hint = el.querySelector('p'), go = el.querySelector('[data-a="go"]');
  for (const [b, f] of [[btn, on.open], [flag, on.spot]]) { b.addEventListener('pointerup', (e) => { e.preventDefault(); f(); }); b.addEventListener('touchend', (e) => e.preventDefault()); b.addEventListener('click', (e) => { if (!e.detail) f(); }); } // no 'click' for a second finger while the first steers
  const fingers = new Map(); let moved = 0, wide = 0, open = false, said = '', keys = 0, held = 0, armed = false, stepped = 0; const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* a made-up event */ } fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size === 1) moved = 0; if (fingers.size === 2) { wide = gap(); moved = 99; } });
  el.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (fingers.size > 1) { const g = gap(); if (wide > 0 && g > 0) on.zoom(wide / g); wide = g; return; } moved += Math.hypot(dx, dy); if (moved > TAP) on.drag(dx, dy);
  });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => { if (!fingers.delete(e.pointerId)) return; if (n === 'pointerup' && !fingers.size && moved <= TAP) on.tap(e.clientX, e.clientY); });
  el.addEventListener('wheel', (e) => { e.preventDefault(); if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) on.step(e.deltaX / 120); else on.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  el.addEventListener('click', (e) => { const a = e.target.closest('[data-a]'); if (a) on[a.dataset.a](); });
  const WAY = { ArrowLeft: -1, KeyA: -1, ArrowDown: -1, [REWIND_KEY]: -1, ArrowRight: 1, KeyD: 1, ArrowUp: 1 }, down = new Set();
  const kd = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; if (!open) { const f = e.code === REWIND_KEY && !btn.hidden ? on.open : e.code === SPOT_KEY && !flag.hidden ? on.spot : null; if (f && !e.repeat && !/^(INPUT|TEXTAREA)$/.test(e.target?.tagName || '')) { e.preventDefault(); e.stopImmediatePropagation(); f(); } return; }
    if (spots && e.code === SPOT_KEY) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) on.save(); return; }
    if (WAY[e.code]) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) { down.add(e.code); on.step(WAY[e.code] * 0.1); } return; }
    if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); e.stopImmediatePropagation(); on.cancel(); } else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); const a = doc.activeElement?.dataset?.a; if (a === 'cancel' || a === 'save') on[a](); else on.go(); }
  }, ku = (e) => { down.delete(e.code); }, blur = () => down.clear();
  win.addEventListener('keydown', kd, true); win.addEventListener('keyup', ku, true); win.addEventListener('blur', blur);
  /* a controller: the cross, left, opens it and goes further back; a stick goes either way; A rides on, Y saves the spot, B leaves. Riding, the cross, right, is back to the spot */
  function pad(dt) {
    if (!padHere(doc)) return; if (padHeld(doc) && !open) { held = 31; return; } let m = 0, x = 0; for (const g of padsOf(win, doc)) { if (!g) continue; const b = (i) => pressed(g.buttons[i]); if (b(REWIND_PAD)) m |= 1; if (b(15)) m |= 2; if (b(PADS.A)) m |= 4; if (b(PADS.B)) m |= 8; if (b(SPOT_PADS[1])) m |= 16; for (const v of [g.axes[0], g.axes[2]]) if (Math.abs(v || 0) > Math.abs(x)) x = v; }
    const now = armed ? m & ~held : 0; held = m; armed = true; if (!open) { if (now & 1 && !btn.hidden) on.open(); else if (now & 2 && !flag.hidden) on.spot(); return; }
    if (now & 8) { on.cancel(); return; } if (now & 4) { on.go(); return; } if (spots && now & 16) { on.save(); return; } if (now & 1) on.step(-0.1); if (now & 2) on.step(0.1); stepped = m & 3 ? stepped + dt : 0; if (stepped > 0.3) on.step((m & 1 ? -1 : 1) * HOLD * dt);
    if (Math.abs(x) > 0.18) on.step(Math.sign(x) * ((Math.abs(x) - 0.18) / 0.82) ** 1.7 * FAST * dt);
  }
  return {
    /** Every frame. can: are the buttons there; ready: is there anything to go back to; spot: is one saved. */
    frame(dt, can, ready, spot = false) { if (flag.hidden === (can && spot)) flag.hidden = !(can && spot); if (btn.hidden === can) btn.hidden = !can; if (btn.disabled === ready) btn.disabled = !ready; pad(dt); if (!open) return; let w = 0; for (const c of down) w += WAY[c]; keys = w ? keys + dt : 0; if (keys > 0.25) on.step(Math.sign(w) * HOLD * Math.min(1, keys) * dt); },
    show(v, note = '') { open = v; el.hidden = !v; fingers.clear(); down.clear(); keys = 0; hint.textContent = note; if (v) { btn.hidden = flag.hidden = true; el.focus({ preventScroll: true }); doc.body.dataset.dfBack = ''; } },
    /** Neither button, until frame() brings them back. */
    away() { btn.hidden = flag.hidden = true; },
    /** The rest of the screen comes back. */
    clear() { delete doc.body.dataset.dfBack; },
    /** ago: seconds back from now, most: the most there are; color: of that moment. */
    set(ago, most, color) { const s = ago < 0.05 ? 'Now' : `${ago.toFixed(1)} s ago`; if (s !== said) { out.textContent = said = s; out.style.setProperty('--at', color); go.disabled = ago < 0.05; el.setAttribute('aria-valuetext', s); el.setAttribute('aria-valuemin', String(-Math.round(most))); el.setAttribute('aria-valuemax', '0'); el.setAttribute('aria-valuenow', (-ago).toFixed(1)); } },
    hint(text) { if (hint.textContent !== text) hint.textContent = text; }, get open() { return open; }, el, btn, flag,
    destroy() { win.removeEventListener('keydown', kd, true); win.removeEventListener('keyup', ku, true); win.removeEventListener('blur', blur); delete doc.body.dataset.dfBack; btn.remove(); flag.remove(); el.remove(); },
  };
}
