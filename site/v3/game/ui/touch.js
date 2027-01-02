/* On-screen controls for cars and buses, and for a skater who prefers them to one thumb (thumb_ui.js): a stick that appears where the left thumb lands, action buttons on the right, pause and respawn on top. */
const BUTTONS = [['drift', 4, 'Drift'], ['boost', 8, 'Boost'], ['jump', 1, 'Ollie'], ['trick', 2, 'Trick'], ['grab', 16, 'Grab'], ['horn', 64, 'Horn']]; // drift first: the big one under the thumb
const RADIUS = 60, DEAD = 0.12;

/* the button of the new skater, off the board and back on it: what he would do next */
const FEET = {
  out: ['Get out', '<path d="M13 4H5v16h8M10 12h10M16 8l4 4-4 4"/>'], // of a car or bus one drives
  off: ['Get off', '<path d="M13 4H5v16h8M10 12h10M16 8l4 4-4 4"/>'], // a bus one is a passenger of
  walk: ['Walk', '<path d="M13 4.2a1.9 1.9 0 1 0 0-.01M12.6 8.2L10.8 14L13.8 17L14.6 22M10.8 14L9.4 18L6.6 21.4M12.6 8.2L8.6 9.8L7.6 13M12.6 8.2L15 11.4L18 12.4"/>'],
  board: ['Skate', '<path d="M2.5 9.5C4 11.5 5 12 7 12H17C19 12 20 11.5 21.5 9.5"/><circle cx="7.5" cy="15.6" r="1.7"/><circle cx="16.5" cy="15.6" r="1.7"/>'],
};

export function createTouch({ doc, root, state, onPause, onFeet = null, respawn = true, onHints = null }) {
  const el = doc.createElement('div'); el.className = 'df-touch'; el.hidden = true;
  el.innerHTML = '<div class="df-stickzone" aria-label="Stick: up to push, down to brake, left and right to steer"><div class="df-stick"><i></i></div></div>' +
    '<div class="df-pad">' + BUTTONS.map(([id, , label]) => `<button type="button" class="df-b df-b-${id}" data-b="${id}"${id === 'horn' ? ' hidden' : ''}>${label}</button>`).join('') + '</div>' +
    '<div class="df-corner">' + (onFeet ? '<button type="button" class="df-small df-feet" data-b="feet" hidden></button>' : '') + (respawn ? '<button type="button" class="df-small" data-b="respawn" aria-label="Back on the street">&#8635;</button>' : '') +
    '<button type="button" class="df-small" data-b="pause" aria-label="Pause">&#10073;&#10073;</button></div>' +
    (onHints ? '<button type="button" class="df-small df-nohints" hidden>Hide hints</button>' : ''); // under the speed, until tapped or a trick is learned (app.js)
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
    if (id === 'pause' || id === 'feet') {
      // not 'click': browsers send none for a second finger while the first is on the stick
      b.addEventListener('pointerup', id === 'feet' ? onFeet : onPause);
      b.addEventListener('touchend', (e) => e.preventDefault()); // and no late click landing on the menu that just opened
      continue;
    }
    const bit = id === 'respawn' ? 32 : BUTTONS.find((x) => x[0] === id)[1];
    b.addEventListener('pointerdown', (e) => { capture(b, e.pointerId); held.set(e.pointerId, b); b.classList.add('on'); state.button(bit, e.pointerId, true); e.preventDefault(); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, up);
  }
  const noHints = el.querySelector('.df-nohints');
  if (noHints) { noHints.addEventListener('pointerup', onHints); noHints.addEventListener('touchend', (e) => e.preventDefault()); }
  el.addEventListener('contextmenu', (e) => e.preventDefault());

  const release = () => { end(); held.clear(); for (const b of el.querySelectorAll('.on')) b.classList.remove('on'); };
  /* 'skater' (default), 'car' or 'bus': hide what that body ignores. The hop of a car or bus is not on the screen. */
  let kind = 'skater';
  const setKind = (k = 'skater') => {
    if (k === kind) return;
    kind = k; release();
    const hide = k === 'bus' ? ['jump', 'trick', 'grab'] : k === 'car' ? ['jump', 'trick', 'grab'] : ['horn'];
    for (const [id, , label] of BUTTONS) { const b = el.querySelector(`[data-b="${id}"]`); b.hidden = hide.includes(id); b.textContent = label; }
  };
  /* scheme: 'buttons'; 'sticks', which keeps the stick and hides the buttons; or 'thumb', which hides both, and so does 'none', for a passenger. Pause and respawn always stay */
  const feetB = el.querySelector('.df-feet'); let shown = '';
  /** 'walk', 'board', or '' for no button. */
  const feet = (what) => { if (!feetB || what === shown) return; shown = what; feetB.hidden = !what; feetB.classList.toggle('exit', what === 'out' || what === 'off'); if (!what) return; const [word, path] = FEET[what]; feetB.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg><b>${word}</b>`; feetB.setAttribute('aria-label', what === 'walk' ? 'Get off the board and walk' : what === 'board' ? 'Get back on the board' : word); };
  return { el, feet, offerHints(v) { if (noHints && noHints.hidden === v) noHints.hidden = !v; }, get walking() { return shown === 'walk'; }, show(v, k, scheme = 'buttons') { setKind(k); el.classList.toggle('thumb', scheme === 'thumb'); el.classList.toggle('sticks', scheme === 'sticks'); el.classList.toggle('bare', scheme === 'none'); lift = scheme === 'sticks' ? 0.8 : 1; el.hidden = !v; if (!v) release(); }, release, destroy() { el.remove(); } };
}
