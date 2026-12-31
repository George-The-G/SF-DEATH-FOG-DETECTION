/* Is anybody busy with the page? The street's shaders are made while nobody is, because each of them holds the picture up for a moment (join.js getReady). Every touch counts, also one on the time slider or in a panel.
     const rest = watchRest(window);  rest.for(1500) -> nothing was touched for so many ms, and no finger, button or key is down;  rest.touch() = as if somebody had just touched it
     watchRest(window, (target) => ...): told what each finger, click or key went to */
export function watchRest(win, seen = () => {}, now = () => performance.now()) {
  let last = now(), fingers = 0, buttons = 0; const keys = new Set(), off = [];
  const on = (types, f) => { for (const t of types) { const g = (e) => { last = now(); f?.(e); }, how = { capture: true, passive: true }; win.addEventListener(t, g, how); off.push(() => win.removeEventListener(t, g, how)); } };
  on(['touchstart', 'touchmove', 'touchend', 'touchcancel'], (e) => { fingers = e.touches ? e.touches.length : 0; }); // these go on where a finger scrolls a panel, pointer events stop there
  on(['pointerdown', 'pointermove', 'pointerup', 'pointercancel'], (e) => { if (e.pointerType !== 'touch') buttons = e.type === 'pointercancel' ? 0 : e.buttons || 0; if (e.type === 'pointerdown') seen(e.target); });
  on(['keydown'], (e) => { keys.add(e.code); seen(e.target); }); on(['keyup'], (e) => { keys.delete(e.code); });
  on(['wheel', 'input', 'scroll']); on(['blur'], (e) => { if (e.target === win) { fingers = buttons = 0; keys.clear(); } }); // what is let go elsewhere is not told
  return { for: (ms) => !fingers && !buttons && !keys.size && now() - last >= ms, touch() { last = now(); }, dispose() { for (const f of off) f(); } };
}
