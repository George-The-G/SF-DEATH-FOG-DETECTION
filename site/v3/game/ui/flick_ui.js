/* Two sticks: steering is the stick of touch.js on the left; this is the right one, for slides and the board, and the push button.
   It reads the same gestures as one thumb does (thumb.js, `right`): sideways slides, down crouches, a flick up pops, letting go flips. */
import { createThumb } from './thumb.js';

const RADIUS = 60;

export function createFlickUi({ doc, root, state, win = doc.defaultView, onTouch = null }) {
  const thumb = createThumb({ right: true }), el = doc.createElement('div'); el.className = 'df-flick'; el.hidden = true;
  if (onTouch) for (const [k, name] of ['down', 'move', 'up'].entries()) { const f = thumb[name]; thumb[name] = (id, x, y, t) => { if (k < 2) onTouch(k, id, x, y, t); else onTouch(2, id, 0, 0, x); f(id, x, y, t); }; } // kept with the ride
  el.innerHTML = '<div class="df-flickzone" aria-label="Board stick: sideways to slide, down to crouch, flick up to ollie or flip"><div class="df-stick"><i></i></div></div><button type="button" class="df-b df-b-push">Push</button>';
  root.appendChild(el);
  const zone = el.querySelector('.df-flickzone'), stick = el.querySelector('.df-stick'), knob = stick.firstChild, push = el.querySelector('.df-b-push');
  const capture = (t, id) => { try { t.setPointerCapture(id); } catch { /* synthetic events */ } };
  let pid = null, ox = 0, oy = 0;
  const rest = () => { pid = null; knob.style.transform = ''; stick.classList.remove('on'); stick.style.left = stick.style.top = stick.style.right = stick.style.bottom = ''; };
  zone.addEventListener('pointerdown', (e) => {
    if (pid !== null) return; pid = e.pointerId; capture(zone, pid); ox = e.clientX; oy = e.clientY; const r = zone.getBoundingClientRect();
    Object.assign(stick.style, { left: `${ox - r.left - RADIUS}px`, top: `${oy - r.top - RADIUS}px`, right: 'auto', bottom: 'auto' }); stick.classList.add('on');
    thumb.down(pid, ox, oy, e.timeStamp); e.preventDefault();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return; const all = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const c of all.length ? all : [e]) thumb.move(pid, c.clientX, c.clientY, c.timeStamp || e.timeStamp);
    let dx = (e.clientX - ox) / RADIUS, dy = (e.clientY - oy) / RADIUS; const l = Math.max(1, Math.hypot(dx, dy)); dx /= l; dy /= l;
    knob.style.transform = `translate(${dx * RADIUS * 0.7}px, ${dy * RADIUS * 0.7}px)`; e.preventDefault();
  });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, (e) => { if (e.pointerId === pid) { thumb.up(pid, e.timeStamp); rest(); } });
  push.addEventListener('pointerdown', (e) => { capture(push, e.pointerId); push.classList.add('on'); state.button(16, e.pointerId, true); e.preventDefault(); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) push.addEventListener(n, (e) => { push.classList.remove('on'); state.button(0, e.pointerId, false); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  const release = () => { if (onTouch && pid !== null) onTouch(3, pid, 0, 0, 0); rest(); push.classList.remove('on'); thumb.cancel(); };
  return { read: (now) => thumb.read(now), frame(s) { thumb.feel(s.state === 1); thumb.stance = s.stance || 1; }, show(v) { el.hidden = !v; if (!v) release(); }, release, destroy() { el.remove(); } };
}
