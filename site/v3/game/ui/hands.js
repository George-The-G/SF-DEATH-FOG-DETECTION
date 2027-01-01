/* Fingers and mouse on the picture itself while time stands still or a film runs, the same for a saved ride (ui/clip.js) and for going back in time (ui/rewind.js). Two fingers zoom and turn it, so does the wheel and the other mouse button. What one finger does is up to the screen:
   over the road it pans, because one looks for a place (one: 'pan'); around a skater it turns, because one looks at him (one: 'orbit').
     hands = createHands(el, { one, skip, on }); on = { pan(dx, dy) px, orbit(a, b) rad round and up, zoom(f) a factor, tap(x, y), grab(x, y) is that on you, drag(dx, dy) then you go along, step(seconds) the wheel to the side }; skip: selector of what has its own use for a finger; hands.clear() when the screen goes */
const TAP = 9, TURN = 0.006, TWIST = 0.12, BOTH = 14; // px a finger may move and still have tapped; rad a pixel; rad two fingers turn, and px they move, before the picture does

export function createHands(el, { one = 'pan', skip = 'button', on }) {
  const fingers = new Map(), drift = { x: 0, y: 0 }; let moved = 0, wide = 0, angle = 0, turned = 0, slid = 0, mine = false, main = true; // mine: the finger has you; main: not the other mouse button
  const two = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) }; }, turn = (dx, dy) => on.orbit(dx * TURN, dy * TURN), slide = one === 'orbit' ? turn : (dx, dy) => on.pan(dx, dy);
  const own = (e) => !!e.target.closest?.(skip);
  el.addEventListener('pointerdown', (e) => {
    if (own(e)) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* a made-up event */ } fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) { moved = 0; main = !e.button; mine = !e.button && !e.shiftKey && !!on.grab?.(e.clientX, e.clientY); } if (fingers.size === 2) { const q = two(); wide = q.d; angle = q.a; turned = slid = drift.x = drift.y = 0; moved = 99; mine = false; }
  });
  el.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (fingers.size > 1) { // each of two fingers moves the middle by half
      const q = two(), a = Math.atan2(Math.sin(q.a - angle), Math.cos(q.a - angle)); if (wide > 0 && q.d > 0) on.zoom(wide / q.d); wide = q.d; angle = q.a; if (fingers.size > 2) return;
      if (Math.abs(turned) > TWIST) on.orbit(-a, 0); else turned += a; if (Math.abs(slid) > BOTH) slide(dx / 2, dy / 2); else { drift.x += dx / 2; drift.y += dy / 2; slid = Math.hypot(drift.x, drift.y); } return;
    }
    moved += Math.hypot(dx, dy); if (moved <= TAP) return; if (mine) on.drag(dx, dy); else if (e.buttons & 6 || e.shiftKey) turn(dx, dy); else slide(dx, dy);
  });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => { if (!fingers.delete(e.pointerId)) return; if (fingers.size >= 2) { const q = two(); wide = q.d; angle = q.a; } if (n === 'pointerup' && !fingers.size && main && moved <= TAP) on.tap?.(e.clientX, e.clientY); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('wheel', (e) => { if (own(e)) return; e.preventDefault(); if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) on.step?.(e.deltaX / 120); else on.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  return { clear() { fingers.clear(); } };
}
