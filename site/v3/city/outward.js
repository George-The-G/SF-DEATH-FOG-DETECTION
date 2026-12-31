/* Zooming on outward where the camera already stands at its limit leads out of a map: from San Francisco (../app.js) and from a level (../game/open/aloft.js) up to the Overworld. */
/* How much further once the camera stands at its limit, on a wheel and between two fingers: a little where one can fly out and back, more than sliding with two fingers does by accident; a lot where it opens another page. */
const EASY = { wheel: 90 /* one notch, so that turning on simply goes on outward; Windows sends 99.99999 for one */, pinch: .92, pause: 4000 }, FIRM = { wheel: 600, pinch: .55, pause: 700 }; // pause: a wheel that rests longer begins anew (ms)

/** How far out San Francisco's map goes with the one trip (m): all of the city in the picture, which takes more on an upright phone. wide: width of the picture by its height. */
export const reachOf = (wide) => (wide < 1 ? 30000 : 23000);

/** far() -> does the camera stand at its limit? go(): the way out. soon() -> no page is left on the way, so it may begin with the fingers still on the glass. -> stops listening. */
export function onOutward(canvas, far, go, soon = () => false) {
  let pushed = 0, last = -1e9, gap = 0, mid = null, through = false; const touches = new Map(), span = () => { const [p, q] = [...touches.values()]; return Math.hypot(p[0] - q[0], p[1] - q[1]); }, middle = () => { const [p, q] = [...touches.values()]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; }, undo = [];
  const on = (target, type, f, o) => { target.addEventListener(type, f, o); undo.push(() => target.removeEventListener(type, f, o)); };
  on(canvas, 'wheel', (e) => {
    if (e.ctrlKey) e.preventDefault(); // a pinch on a touchpad: on the way out the camera no longer takes it, and the browser would magnify the page
    const t = e.timeStamp /* when the hand did it, also where a picture takes long */, need = soon() ? EASY : FIRM; if (e.deltaY <= 0 || !far()) { pushed = 0; return; } if (t - last > need.pause) pushed = 0; last = t;
    pushed += Math.min(120, e.deltaY * (e.deltaMode === 1 ? 33 : 1) * (e.ctrlKey ? 10 : 1)); if (pushed >= need.wheel) { pushed = 0; go(); }
  }, { passive: false });
  on(canvas, 'pointerdown', (e) => { if (e.pointerType !== 'touch') return; touches.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; if (touches.size === 2 && far()) { gap = span(); mid = middle(); } });
  on(canvas, 'pointermove', (e) => {
    if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size !== 2 || through) return;
    if (!far()) gap = 0; else if (!gap || span() > gap) { gap = span(); mid = middle(); } else if (span() < gap * (soon() ? EASY : FIRM).pinch && gap - span() > Math.hypot(...middle().map((v, i) => v - mid[i]))) { /* sliding with two fingers brings them closer too, but moves them further than that */ through = true; if (soon()) go(); }
  });
  for (const type of ['pointerup', 'pointercancel']) on(globalThis, type, (e) => { touches.delete(e.pointerId); gap = 0; if (touches.size) return; const now = through && type === 'pointerup' && !soon(); through = false; if (now) setTimeout(go, 0); }); // where a page is left, only once both fingers are up: left in the middle of a pinch it still waits for them when one comes back to it
  on(globalThis, 'pageshow', () => { touches.clear(); gap = pushed = 0; through = false; });
  return () => { for (const f of undo) f(); };
}

/** Two fingers on the map of which one or both stand on a name: from the second finger on they are the map's. One finger stays the name's, so a tap opens it. pins: what holds the names. -> stops listening. */
export function pinchOver(pins, canvas, win = globalThis) {
  const held = new Map(), hand = (e) => { canvas.dispatchEvent(new e.constructor('pointerdown', e)); try { canvas.setPointerCapture(e.pointerId); } catch { /* it is up already */ } };
  const down = (e) => { if (!e.isTrusted || e.pointerType !== 'touch') return; const onName = pins.contains(e.target); if (!onName && e.target !== canvas) return; held.set(e.pointerId, onName ? e : null); if (held.size === 2) for (const [id, q] of held) if (q) { held.set(id, null); hand(q); } };
  const up = (e) => { held.delete(e.pointerId); };
  win.addEventListener('pointerdown', down, true); for (const t of ['pointerup', 'pointercancel']) win.addEventListener(t, up, true);
  return () => { win.removeEventListener('pointerdown', down, true); for (const t of ['pointerup', 'pointercancel']) win.removeEventListener(t, up, true); };
}
