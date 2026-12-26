/* Two sticks: steering is the stick of touch.js on the left; this is the right one, for slides and the board, and the push button.
   It reads the same gestures as one thumb does (thumb.js, `right`): sideways slides, down crouches, a flick up pops, letting go flips. */
import { createThumb } from './thumb.js';
import { newRight } from './hand.js';
import { createGrabs } from './grabs.js';

const RADIUS = 60;
/** The Push button of the new skater (skater/player.js), whose pushes are as hard as they are asked for: ms held to thr, 0 between pushes. A tap is a small one, held it grows, held on he pushes again and again. */
export const PUSH = { soft: 30, hard: 100, grow: 350, on: 450, beat: 1000, least: 50 };
export function pushFor(ms) { const t = ms % PUSH.beat; return t < PUSH.on ? Math.round(PUSH.soft + (PUSH.hard - PUSH.soft) * Math.min(1, t / PUSH.grow)) : 0; }

export function createFlickUi({ doc, root, state, win = doc.defaultView, onTouch = null, slides = false }) {
  const thumb = slides ? newRight() : createThumb({ right: true }), el = doc.createElement('div'); el.className = 'df-flick'; el.hidden = true;
  if (onTouch) for (const [k, name] of ['down', 'move', 'up'].entries()) { const f = thumb[name]; thumb[name] = (id, x, y, t, ...more) => { if (k < 2) onTouch(k, id, x, y, t); else onTouch(2, id, 0, 0, x); f(id, x, y, t, ...more); }; } // kept with the ride
  el.innerHTML = '<div class="df-flickzone" aria-label="Board stick: sideways to slide, down to crouch, flick up to ollie or flip"><div class="df-stick"><i></i></div></div><button type="button" class="df-b df-b-push">Push</button>' + (slides ? '<button type="button" class="df-b df-b-hand" aria-label="Grab the board in a slide">Grab</button>' : '');
  root.appendChild(el);
  const zone = el.querySelector('.df-flickzone'), stick = el.querySelector('.df-stick'), knob = stick.firstChild, push = el.querySelector('.df-b-push'), hand = el.querySelector('.df-b-hand'), grabs = slides ? createGrabs({ doc, root }) : null;
  const capture = (t, id) => { try { t.setPointerCapture(id); } catch { /* synthetic events */ } };
  let pushId = null, pushAt = 0, tapped = false, handId = null;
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
  push.addEventListener('pointerdown', (e) => { capture(push, e.pointerId); push.classList.add('on'); if (slides) { pushId = e.pointerId; pushAt = e.timeStamp; tapped = true; } else state.button(16, e.pointerId, true); e.preventDefault(); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) push.addEventListener(n, (e) => { push.classList.remove('on'); if (!slides) state.button(0, e.pointerId, false); else if (e.pointerId === pushId) pushId = null; });
  if (hand) {
    hand.addEventListener('pointerdown', (e) => { if (handId !== null) return; handId = e.pointerId; capture(hand, handId); hand.classList.add('on'); thumb.down(handId, e.clientX, e.clientY, e.timeStamp, true); e.preventDefault(); });
    hand.addEventListener('pointermove', (e) => { if (e.pointerId === handId) { thumb.move(handId, e.clientX, e.clientY, e.timeStamp); e.preventDefault(); } });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) hand.addEventListener(n, (e) => { if (e.pointerId === handId) { thumb.up(handId, e.timeStamp); handId = null; hand.classList.remove('on'); } });
  }
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  const release = () => { rest(); push.classList.remove('on'); pushId = handId = null; tapped = false; hand?.classList.remove('on'); grabs?.hide(); thumb.cancel(); };
  const read = (now) => {
    const i = thumb.read(now); if (!slides) return i; const ms = Math.max(0, now - pushAt), held = pushId !== null || tapped || ms < PUSH.least; tapped = false; // a tap is seen even if it was shorter than a tick
    if (held && !i.btn) { const thr = pushFor(ms); if (thr) return { steer: 0, thr, btn: 16 }; } return i;
  };
  const frame = (s) => {
    thumb.stance = s.stance || 1; if (!slides) { thumb.feel(s.state === 1); return; } thumb.feel(s.state === 1, s.state === 2); if (el.classList.contains('walk') !== !!s.afoot) { el.classList.toggle('walk', !!s.afoot); release(); }
    const v = thumb.view; if (v.hand && !s.afoot) grabs.draw({ ...v, deck: null }, { sliding: s.state === 2, grab: s.grab, heels: s.heels }, { W: el.clientWidth, H: el.clientHeight, top: el.clientHeight, hints: doc.body?.dataset.dfHints !== 'off' }); else grabs.hide();
  };
  return { read, frame, show(v) { el.hidden = !v; if (!v) release(); }, release, destroy() { el.remove(); grabs?.destroy(); } };
}
