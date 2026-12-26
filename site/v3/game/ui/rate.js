/* A small frames-per-second figure over the street, off until asked for in Settings and remembered on the device.
     rate = createRate({ doc, root, store }); rate.set(true); every frame: rate.frame(now in ms) */
const KEY = 'deathfog.fps', EVERY = 500, GAP = 1000; // a longer gap than GAP is a page that was away, not a slow one

export function createRate({ doc, root, store = null }) {
  const el = doc.createElement('div'); el.className = 'df-fps'; el.setAttribute('aria-hidden', 'true'); root.appendChild(el);
  let on = false, from = 0, last = 0, n = 0;
  try { on = store?.getItem(KEY) === '1'; } catch { /* storage blocked */ }
  el.hidden = !on;
  return {
    on: () => on,
    set(v) { on = !!v; el.hidden = !on; el.textContent = ''; from = 0; try { store?.setItem(KEY, on ? '1' : '0'); } catch { /* storage blocked */ } },
    frame(now) {
      if (!on) return;
      if (!from || now - last > GAP) { from = last = now; n = 0; return; }
      last = now; n++;
      if (now - from >= EVERY) { el.textContent = `${Math.round((n * 1000) / (now - from))} fps`; from = now; n = 0; }
    },
    destroy() { el.remove(); },
  };
}
