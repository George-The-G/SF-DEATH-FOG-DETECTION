/* The one-thumb controls on the page: feeds touches to createThumb() (thumb.js) and draws the deck.
   Drawn: a thin arc where the deck begins, a ring under the thumb, and a ball that is the skater's real weight. The ball is read from the
   simulation, not from the thumb, so it lags behind, swings past and settles exactly as the skater does. */
import { createThumb, THUMB } from './thumb.js';

export const DECK = 0.2, REACH_UP = 0.62; // share of the height for steering, and how far up a touch still counts
const TAUGHT = 4;                         // pushes until the words at the edges go away
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createThumbUi({ doc, root, win = doc.defaultView }) {
  const thumb = createThumb(), el = doc.createElement('div'); el.className = 'df-thumb'; el.hidden = true;
  el.setAttribute('aria-label', 'Steer with one thumb along the bottom. Tap an edge to push, swipe sideways to slide, swipe up to ollie');
  el.innerHTML = '<svg aria-hidden="true"><path class="under"/><path class="arc"/><path class="tie"/><g class="ring"><circle class="under" r="30"/><circle class="line" r="30"/></g><circle class="ball" r="15"/></svg><span class="l">Push</span><span class="r">Push</span>';
  root.appendChild(el);
  const q = (s) => el.querySelector(s), arc = q('.arc'), tie = q('.tie'), ring = q('.ring'), ball = q('.ball');
  let W = 0, H = 0, top = 0, floor = 0, cx = 0, cy = 0, pushes = 0; // cx, cy: the ball's middle, which goes home when no thumb is down
  const measure = () => {
    W = el.clientWidth; H = el.clientHeight; if (!W) return;
    floor = parseFloat(win.getComputedStyle(el).paddingBottom) || 0; top = H - Math.max(H * DECK, 130) - floor * 0.5; thumb.size(W, H, top);
    for (const a of [q('svg > .under'), arc]) a.setAttribute('d', `M0 ${top + 26} Q${W / 2} ${top - 18} ${W} ${top + 26}`); cx = W / 2; cy = (top + H - floor) / 2 + 6;
  };
  const at = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const ids = new Set();
  el.addEventListener('pointerdown', (e) => {
    const [x, y] = at(e); if (y < H * (1 - REACH_UP) || y > H - floor * 0.6) return; // the last strip belongs to the phone's own swipe
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    ids.add(e.pointerId); thumb.down(e.pointerId, x, y, e.timeStamp); e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    if (!ids.has(e.pointerId)) return;
    const all = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const c of all.length ? all : [e]) { const [x, y] = at(c); thumb.move(e.pointerId, x, y, c.timeStamp || e.timeStamp); }
    e.preventDefault();
  });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, (e) => { if (ids.delete(e.pointerId)) thumb.up(e.pointerId, e.timeStamp); });
  el.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false }); // no magnifier, no scroll, no late click
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  win.addEventListener('resize', measure);
  const put = (node, x, y) => node.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  const release = () => { ids.clear(); thumb.cancel(); };

  return {
    read(now) { const i = thumb.read(now); if (i.btn & 16 && ++pushes === TAUGHT) el.classList.add('taught'); return i; },
    /** Once a drawn frame, with the skater's state. */
    frame(s) {
      if (el.hidden) return; if (el.clientWidth !== W || el.clientHeight !== H) measure();
      thumb.feel(s.state === 1);
      const v = thumb.view, d = v.deck, hx = d ? d.ox : W / 2, hy = d ? d.oy : (top + H - floor) / 2 + 6, k = d ? 0.5 : 0.12; cx += (hx - cx) * k; cy += (hy - cy) * k;
      const x = clamp(cx + clamp(s.sh || 0, -1.6, 1.6) * THUMB.reach, 16, W - 16), y = clamp(cy - (s.state === 5 ? 0 : s.low || 0) * THUMB.rise, top + 4, H - 16);
      put(ball, x, y); ball.setAttribute('class', v.sliding || s.slide > 0.3 || s.slide < -0.3 ? 'ball loose' : 'ball');
      ring.style.display = tie.style.display = d ? '' : 'none';
      if (d) { put(ring, d.x, d.y); tie.setAttribute('d', `M${d.x.toFixed(1)} ${d.y.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`); }
      el.classList.toggle('flick', v.flicking);
    },
    show(v) { el.hidden = !v; if (v) measure(); else release(); },
    release,
    destroy() { win.removeEventListener('resize', measure); el.remove(); },
  };
}
