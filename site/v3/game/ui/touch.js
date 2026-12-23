/* On-screen controls for cars and buses, and for a skater who prefers them to one thumb (thumb_ui.js): a stick that appears where the left thumb lands, action buttons on the right, pause and respawn on top. */
const BUTTONS = [['drift', 4, 'Drift'], ['boost', 8, 'Boost'], ['jump', 1, 'Ollie'], ['trick', 2, 'Trick'], ['grab', 16, 'Grab'], ['horn', 64, 'Horn']]; // drift first: the big one under the thumb
const RADIUS = 60, DEAD = 0.12;

export function createTouch({ doc, root, state, onPause }) {
  const el = doc.createElement('div'); el.className = 'df-touch'; el.hidden = true;
  el.innerHTML = '<div class="df-stickzone" aria-label="Stick: up to push, down to brake, left and right to steer"><div class="df-stick"><i></i></div></div>' +
    '<div class="df-pad">' + BUTTONS.map(([id, , label]) => `<button type="button" class="df-b df-b-${id}" data-b="${id}"${id === 'horn' ? ' hidden' : ''}>${label}</button>`).join('') + '</div>' +
    '<div class="df-corner"><button type="button" class="df-small" data-b="respawn" aria-label="Back on the street">&#8635;</button>' +
    '<button type="button" class="df-small" data-b="pause" aria-label="Pause">&#10073;&#10073;</button></div>';
  root.appendChild(el);
  const zone = el.querySelector('.df-stickzone'), stick = el.querySelector('.df-stick'), knob = stick.firstChild;
  let pid = null, ox = 0, oy = 0, lift = 1; // lift: how much of a push forward counts. With two sticks forward only crouches
  const capture = (t, id) => { try { t.setPointerCapture(id); } catch { /* synthetic events */ } };

  const move = (e) => {
    let dx = (e.clientX - ox) / RADIUS, dy = (e.clientY - oy) / RADIUS;
    const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    knob.style.transform = `translate(${dx * RADIUS * 0.7}px, ${dy * RADIUS * 0.7}px)`;
    state.stick(Math.abs(dx) < DEAD ? 0 : dx, Math.abs(dy) < DEAD ? 0 : dy < 0 ? -dy * lift : -dy);
  };
  const end = () => { pid = null; state.stick(0, 0); knob.style.transform = ''; stick.classList.remove('on'); stick.style.left = stick.style.top = stick.style.bottom = ''; };
  zone.addEventListener('pointerdown', (e) => {
    if (pid !== null) return;
    pid = e.pointerId; capture(zone, pid); ox = e.clientX; oy = e.clientY;
    const r = zone.getBoundingClientRect();
    stick.style.left = `${ox - r.left - RADIUS}px`; stick.style.top = `${oy - r.top - RADIUS}px`; stick.style.bottom = 'auto'; stick.classList.add('on');
    move(e); e.preventDefault();
  });
  zone.addEventListener('pointermove', (e) => { if (e.pointerId === pid) { move(e); e.preventDefault(); } });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, (e) => { if (e.pointerId === pid) end(); });

  const held = new Map(); // pointerId -> button element
  const up = (e) => { const b = held.get(e.pointerId); if (!b) return; held.delete(e.pointerId); state.button(0, e.pointerId, false); if (![...held.values()].includes(b)) b.classList.remove('on'); };
  for (const b of el.querySelectorAll('button[data-b]')) {
    const id = b.dataset.b;
    if (id === 'pause') {
      // not 'click': browsers send none for a second finger while the first is on the stick
      b.addEventListener('pointerup', onPause);
      b.addEventListener('touchend', (e) => e.preventDefault()); // and no late click landing on the menu that just opened
      continue;
    }
    const bit = id === 'respawn' ? 32 : BUTTONS.find((x) => x[0] === id)[1];
    b.addEventListener('pointerdown', (e) => { capture(b, e.pointerId); held.set(e.pointerId, b); b.classList.add('on'); state.button(bit, e.pointerId, true); e.preventDefault(); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, up);
  }
  el.addEventListener('contextmenu', (e) => e.preventDefault());

  const release = () => { end(); held.clear(); for (const b of el.querySelectorAll('.on')) b.classList.remove('on'); };
  /* 'skater' (default), 'car' or 'bus': hide what that body ignores. A car hops with the ollie button; a bus cannot. */
  let kind = 'skater';
  const setKind = (k = 'skater') => {
    if (k === kind) return;
    kind = k; release();
    const hide = k === 'bus' ? ['jump', 'trick', 'grab'] : k === 'car' ? ['trick', 'grab'] : ['horn'];
    for (const [id, , label] of BUTTONS) { const b = el.querySelector(`[data-b="${id}"]`); b.hidden = hide.includes(id); b.textContent = k === 'car' && id === 'jump' ? 'Hop' : label; }
  };
  /* scheme: 'buttons'; 'sticks', which keeps the stick and hides the buttons; or 'thumb', which hides both. Pause and respawn always stay */
  return { el, show(v, k, scheme = 'buttons') { setKind(k); el.classList.toggle('thumb', scheme === 'thumb'); el.classList.toggle('sticks', scheme === 'sticks'); lift = scheme === 'sticks' ? 0.8 : 1; el.hidden = !v; if (!v) release(); }, release, destroy() { el.remove(); } };
}
