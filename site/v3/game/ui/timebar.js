/* The bar one chooses a moment with, the same for a saved ride (ui/clip.js) and for going back in time (ui/rewind.js): a line, a knob, and an arrow at each end for a tenth of a second, or on and on while it is held. What a moment means is up to whoever shows it.
     bar = createTimeBar({ doc, label, ends, on }); on = { to(f) 0 the start of the line, 1 its end, step(seconds), end(k, f) a handle was moved: 'a' or 'b' }; ends: the two handles that cut a stretch out of it, outside the knob, so that each can be taken hold of
     bar.el goes on the page; every picture bar.frame(dt); bar.set(f), bar.cut(a, b) put knob and handles in place */
const STEP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>', TENTH = 0.1, WAIT = 0.3, PACE = 2.5; // s an arrow goes; s until it goes on by itself, and how fast then (s a second)
const KNOB = 14, CUT = 30, OUT = 21, NEAR = 26, GRIP = 22; // px from the end of the bar to where the knob can go, and with handles; px a handle stands beside its place; px within which a finger has the knob, or a handle

/** Which part of the bar a finger at x takes hold of: 'a', 'b', 'knob', or '' for a place on the line. at: the knob, a and b: the places of the handles, all in px; a undefined: no handles. */
export function gripAt(x, at, a, b) {
  const k = Math.abs(x - at); if (a !== undefined) { const p = Math.abs(x - a + OUT), q = Math.abs(x - b - OUT), d = Math.min(p, q); if (d < GRIP && d < k) return p <= q ? 'a' : 'b'; } return k < NEAR ? 'knob' : '';
}
export function createTimeBar({ doc = document, label = 'Time', ends = false, on }) {
  const el = doc.createElement('div'); el.className = ends ? 'df-back-row ends' : 'df-back-row';
  el.innerHTML = `<button type="button" class="df-back-step" data-step="-1" aria-label="Earlier">${STEP}</button><div class="df-back-bar" role="slider" tabindex="0" aria-label="${label}"><i></i>${ends ? '<i class="cut"></i><button type="button" class="end" data-end="a" role="slider" aria-label="Start of the clip"></button><button type="button" class="end" data-end="b" role="slider" aria-label="End of the clip"></button>' : ''}<b></b></div><button type="button" class="df-back-step" data-step="1" aria-label="Later">${STEP}</button>`;
  const bar = el.querySelector('.df-back-bar'), pad = ends ? CUT : KNOB; let part = ends ? 0 : 1, a, b, grip = null, nudge = 0, nudged = 0;
  const along = (x) => { const r = bar.getBoundingClientRect(); return { x: x - r.left - pad, w: Math.max(1, r.width - 2 * pad) }; }, clamp = (f) => Math.max(0, Math.min(1, f));
  /* a finger on the knob or a handle takes it along, one beside them brings the knob there */
  bar.addEventListener('pointerdown', (e) => {
    if (e.button || grip || el.inert) return; e.preventDefault(); e.stopPropagation(); try { bar.setPointerCapture(e.pointerId); } catch { /* a made-up event */ } const { x, w } = along(e.clientX), k = gripAt(x, part * w, a === undefined ? a : a * w, b * w), from = k === 'a' ? a : k === 'b' ? b : k ? part : x / w;
    grip = { id: e.pointerId, k, off: x / w - from }; if (k === 'a' || k === 'b') bar.querySelector(`[data-end="${k}"]`).focus({ preventScroll: true }); if (!k) on.to(clamp(from));
  });
  bar.addEventListener('pointermove', (e) => { if (grip?.id !== e.pointerId) return; const { x, w } = along(e.clientX), f = clamp(x / w - grip.off); if (grip.k === 'a' || grip.k === 'b') on.end(grip.k, f); else on.to(f); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) bar.addEventListener(n, (e) => { if (grip?.id === e.pointerId) grip = null; });
  for (const q of el.querySelectorAll('[data-step]')) {
    const d = Number(q.dataset.step); q.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); e.stopPropagation(); nudge = d; nudged = 0; on.step(d * TENTH); try { q.setPointerCapture(e.pointerId); } catch { /* a made-up event */ } });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) q.addEventListener(n, () => { nudge = 0; }); q.addEventListener('click', (e) => { if (!e.detail) on.step(d * TENTH); }); // by key
  }
  return {
    el, bar, ends: { a: bar.querySelector('[data-end="a"]'), b: bar.querySelector('[data-end="b"]') }, /** Is a finger on it? */ get held() { return !!grip || !!nudge; }, get part() { return part; },
    set(f) { if (f !== part) { part = f; bar.style.setProperty('--part', f.toFixed(4)); } },
    cut(from, to) { a = from; b = to; bar.style.setProperty('--a', a.toFixed(4)); bar.style.setProperty('--b', b.toFixed(4)); },
    frame(dt) { if (!nudge) return; nudged += dt; if (nudged > WAIT) on.step(nudge * PACE * dt); },
    /** Nobody holds it any more. */ drop() { grip = null; nudge = 0; },
  };
}
