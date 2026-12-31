/* Zooming on outward where the camera already stands at its limit leads out of a map: from San Francisco (../app.js) and from a level (../game/open/aloft.js) up to the Overworld. */
/* How much further once the camera stands at its limit, on a wheel and between two fingers: a little where one can fly out and back, more than sliding with two fingers does by accident; a lot where it opens another page. */
const EASY = { wheel: 200, pinch: .88, pause: 1500 }, FIRM = { wheel: 600, pinch: .55, pause: 700 }; // pause: a wheel that rests longer begins anew (ms)

/** How far out San Francisco's map goes with the one trip (m): all of the city in the picture, which takes more on an upright phone. wide: width of the picture by its height. */
export const reachOf = (wide) => (wide < 1 ? 30000 : 23000);

/** far() -> does the camera stand at its limit? go(): the way out. soon() -> no page is left on the way, so it may begin with the fingers still on the glass. -> stops listening. */
export function onOutward(canvas, far, go, soon = () => false) {
  let pushed = 0, last = -1e9, gap = 0, through = false; const touches = new Map(), span = () => { const [p, q] = [...touches.values()]; return Math.hypot(p[0] - q[0], p[1] - q[1]); }, undo = [];
  const on = (target, type, f, o) => { target.addEventListener(type, f, o); undo.push(() => target.removeEventListener(type, f, o)); };
  on(canvas, 'wheel', (e) => {
    if (e.ctrlKey) e.preventDefault(); // a pinch on a touchpad: on the way out the camera no longer takes it, and the browser would magnify the page
    const t = e.timeStamp /* when the hand did it, also where a picture takes long */, need = soon() ? EASY : FIRM; if (e.deltaY <= 0 || !far()) { pushed = 0; return; } if (t - last > need.pause) pushed = 0; last = t;
    pushed += Math.min(120, e.deltaY * (e.deltaMode === 1 ? 33 : 1) * (e.ctrlKey ? 10 : 1)); if (pushed >= need.wheel) { pushed = 0; go(); }
  }, { passive: false });
  on(canvas, 'pointerdown', (e) => { if (e.pointerType !== 'touch') return; touches.set(e.pointerId, [e.clientX, e.clientY]); gap = touches.size === 2 && far() ? span() : 0; });
  on(canvas, 'pointermove', (e) => {
    if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size !== 2 || through) return;
    if (!far()) gap = 0; else if (!gap || span() > gap) gap = span(); else if (span() < gap * (soon() ? EASY : FIRM).pinch) { through = true; if (soon()) go(); }
  });
  for (const type of ['pointerup', 'pointercancel']) on(globalThis, type, (e) => { touches.delete(e.pointerId); gap = 0; if (touches.size) return; const now = through && type === 'pointerup' && !soon(); through = false; if (now) setTimeout(go, 0); }); // where a page is left, only once both fingers are up: left in the middle of a pinch it still waits for them when one comes back to it
  on(globalThis, 'pageshow', () => { touches.clear(); gap = pushed = 0; through = false; });
  return () => { for (const f of undo) f(); };
}
