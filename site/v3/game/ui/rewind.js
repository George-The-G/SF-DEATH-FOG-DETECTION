/* The controls of going back in time (open/rewind.js): the button on the street, and what is on the screen while one chooses. The timeline is out there in the world, so here are only the seconds, one button to ride on from there and one to leave.
     view = createRewindView({ doc, root, win, on }); on = { open(), drag(dx, dy), tap(x, y), zoom(f), step(seconds), go(), cancel() }; dragged and tapped points in pixels of the page */
import { padsOf, padHere, pressed, PADS } from './pad.js';

export const REWIND_KEY = 'KeyZ', REWIND_PAD = 14; // the cross, left
const HOLD = 5, FAST = 9, TAP = 9; // seconds a second with a key held, and with a stick all the way; pixels a finger may move and still have tapped
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 9.2A8.6 8.6 0 1 1 3.4 13M4 4.4v5h5M12 7.6V12.4l3.3 2"/></svg>';

export function createRewindView({ doc = document, root = doc.body, win = doc.defaultView, on }) {
  const btn = doc.createElement('button'); btn.type = 'button'; btn.className = 'df-rewind'; btn.hidden = true; btn.innerHTML = ICON; btn.setAttribute('aria-label', 'Rewind'); btn.title = 'Rewind (Z)';
  const el = doc.createElement('div'); el.className = 'df-time-back'; el.hidden = true; el.tabIndex = -1; el.setAttribute('role', 'slider'); el.setAttribute('aria-label', 'How far back');
  el.innerHTML = '<div class="df-back-low"><output></output><p></p><div class="df-back-acts"><button type="button" class="df-btn" data-a="cancel">Cancel</button><button type="button" class="df-btn primary" data-a="go">Skate from here</button></div></div>';
  root.append(btn, el); const out = el.querySelector('output'), hint = el.querySelector('p'), go = el.querySelector('[data-a="go"]');
  btn.addEventListener('pointerup', (e) => { e.preventDefault(); on.open(); }); btn.addEventListener('touchend', (e) => e.preventDefault()); btn.addEventListener('click', (e) => { if (!e.detail) on.open(); }); // no 'click' for a second finger while the first steers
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
    if (e.ctrlKey || e.metaKey || e.altKey) return; if (!open) { if (e.code === REWIND_KEY && !btn.hidden && !e.repeat && !/^(INPUT|TEXTAREA)$/.test(e.target?.tagName || '')) { e.preventDefault(); e.stopImmediatePropagation(); on.open(); } return; }
    if (WAY[e.code]) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) { down.add(e.code); on.step(WAY[e.code] * 0.1); } return; }
    if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); e.stopImmediatePropagation(); on.cancel(); } else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); if (doc.activeElement?.dataset?.a === 'cancel') on.cancel(); else on.go(); }
  }, ku = (e) => { down.delete(e.code); }, blur = () => down.clear();
  win.addEventListener('keydown', kd, true); win.addEventListener('keyup', ku, true); win.addEventListener('blur', blur);
  /* a controller: the cross, left, opens it and goes further back; a stick goes either way; A rides on, B leaves */
  function pad(dt) {
    if (!padHere(doc)) return; let m = 0, x = 0; for (const g of padsOf(win, doc)) { if (!g) continue; const b = (i) => pressed(g.buttons[i]); if (b(REWIND_PAD)) m |= 1; if (b(15)) m |= 2; if (b(PADS.A)) m |= 4; if (b(PADS.B)) m |= 8; for (const v of [g.axes[0], g.axes[2]]) if (Math.abs(v || 0) > Math.abs(x)) x = v; }
    const now = armed ? m & ~held : 0; held = m; armed = true; if (!open) { if (now & 1 && !btn.hidden) on.open(); return; }
    if (now & 8) { on.cancel(); return; } if (now & 4) { on.go(); return; } if (now & 1) on.step(-0.1); if (now & 2) on.step(0.1); stepped = m & 3 ? stepped + dt : 0; if (stepped > 0.3) on.step((m & 1 ? -1 : 1) * HOLD * dt);
    if (Math.abs(x) > 0.18) on.step(Math.sign(x) * ((Math.abs(x) - 0.18) / 0.82) ** 1.7 * FAST * dt);
  }
  return {
    /** Every frame. can: is the button there; ready: is there anything to go back to. */
    frame(dt, can, ready) { if (btn.hidden === can) btn.hidden = !can; if (btn.disabled === ready) btn.disabled = !ready; pad(dt); if (!open) return; let w = 0; for (const c of down) w += WAY[c]; keys = w ? keys + dt : 0; if (keys > 0.25) on.step(Math.sign(w) * HOLD * Math.min(1, keys) * dt); },
    show(v, note = '') { open = v; el.hidden = !v; fingers.clear(); down.clear(); keys = 0; hint.textContent = note; if (v) { btn.hidden = true; el.focus({ preventScroll: true }); doc.body.dataset.dfBack = ''; } },
    /** The rest of the screen comes back. */
    clear() { delete doc.body.dataset.dfBack; },
    /** ago: seconds back from now, most: the most there are; color: of that moment. */
    set(ago, most, color) { const s = ago < 0.05 ? 'Now' : `${ago.toFixed(1)} s ago`; if (s !== said) { out.textContent = said = s; out.style.setProperty('--at', color); go.disabled = ago < 0.05; el.setAttribute('aria-valuetext', s); el.setAttribute('aria-valuemin', String(-Math.round(most))); el.setAttribute('aria-valuemax', '0'); el.setAttribute('aria-valuenow', (-ago).toFixed(1)); } },
    hint(text) { if (hint.textContent !== text) hint.textContent = text; }, get open() { return open; }, el, btn,
    destroy() { win.removeEventListener('keydown', kd, true); win.removeEventListener('keyup', ku, true); win.removeEventListener('blur', blur); delete doc.body.dataset.dfBack; btn.remove(); el.remove(); },
  };
}
