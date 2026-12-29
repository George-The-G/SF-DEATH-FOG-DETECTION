/* Zooming on outward where the camera already stands at its limit leads out of a map: from San Francisco (../app.js) and from a level (../game/open/aloft.js) up to the Overworld. */

/** far() -> does the camera stand at its limit? go(): the way out. -> stops listening. */
export function onOutward(canvas, far, go) {
  let pushed = 0, last = 0, gap = 0, through = false; const touches = new Map(), span = () => { const [p, q] = [...touches.values()]; return Math.hypot(p[0] - q[0], p[1] - q[1]); }, undo = [];
  const on = (target, type, f, o) => { target.addEventListener(type, f, o); undo.push(() => target.removeEventListener(type, f, o)); };
  on(canvas, 'wheel', (e) => { const t = performance.now(); if (e.deltaY <= 0 || !far()) { pushed = 0; return; } if (t - last > 700) pushed = 0; last = t; pushed += Math.min(120, e.deltaY * (e.deltaMode === 1 ? 33 : 1)); if (pushed > 600) { pushed = 0; go(); } }, { passive: true });
  on(canvas, 'pointerdown', (e) => { if (e.pointerType !== 'touch') return; touches.set(e.pointerId, [e.clientX, e.clientY]); gap = touches.size === 2 && far() ? span() : 0; });
  on(canvas, 'pointermove', (e) => { if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size !== 2) return; if (!far()) gap = 0; else if (!gap) gap = span(); else if (span() < gap * .55) through = true; });
  for (const type of ['pointerup', 'pointercancel']) on(globalThis, type, (e) => { touches.delete(e.pointerId); gap = 0; if (touches.size) return; const now = through && type === 'pointerup'; through = false; if (now) setTimeout(go, 0); }); // only once both fingers are up: a page left in the middle of a pinch still waits for them when one comes back to it
  on(globalThis, 'pageshow', () => { touches.clear(); gap = pushed = 0; through = false; });
  return () => { for (const f of undo) f(); };
}
