/* One thumb for a car or a bus on the page: feeds touches to createDriveThumb() (thumb_drive.js) and draws the deck, in the look of
   the skater's (thumb_ui.js). The ball is the weight under the thumb. */
import { createDriveThumb, DRIVE } from './thumb_drive.js';
import { LONG, REACH_UP } from './thumb_ui.js';

export function createDriveUi({ doc, root, win = doc.defaultView }) {
  const thumb = createDriveThumb(), el = doc.createElement('div'); el.className = 'df-thumb df-drive'; el.hidden = true;
  el.setAttribute('aria-label', 'Drive with one thumb along the bottom: forward for gas, back to brake, flick sideways to drift. Above, swipe up to boost and down to brake hard');
  el.innerHTML = '<svg aria-hidden="true"><path class="under"/><path class="arc"/><path class="tie"/><g class="ring"><circle class="under" r="30"/><circle class="line" r="30"/></g><circle class="ball" r="15"/></svg>' +
    '<span class="pose"></span><span class="acts"></span><button type="button" class="df-b df-horn">Horn</button>';
  root.appendChild(el);
  const q = (s) => el.querySelector(s), arc = q('.arc'), tie = q('.tie'), ring = q('.ring'), ball = q('.ball'), word = q('.pose'), acts = q('.acts'), horn = q('.df-horn');
  let share = LONG, W = 0, H = 0, top = 0, floor = 0, kind = 'car', doors = false;
  const measure = () => {
    W = el.clientWidth; H = el.clientHeight; if (!W) return;
    floor = parseFloat(win.getComputedStyle(el).paddingBottom) || 0; top = H - Math.max(H * share, 110) - floor * 0.5; thumb.size(W, H, top);
    doc.documentElement.style.setProperty('--df-deck', `${Math.round(H - top)}px`); el.style.setProperty('--df-above', `${100 * (1 - REACH_UP)}%`);
    for (const a of [q('svg > .under'), arc]) a.setAttribute('d', `M0 ${top + 26} Q${W / 2} ${top - 18} ${W} ${top + 26}`);
    horn.style.top = `${top - 96}px`; acts.style.transform = `translate(${W / 2}px, ${top - 46}px) translateX(-50%)`;
  };
  const at = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const ids = new Set();
  const capture = (node, id) => { try { node.setPointerCapture(id); } catch { /* synthetic events */ } };
  el.addEventListener('pointerdown', (e) => {
    const [x, y] = at(e); if (y < H * (1 - REACH_UP) || y > H - floor * 0.6) return; // the last strip belongs to the phone's own swipe
    capture(el, e.pointerId); ids.add(e.pointerId); thumb.down(e.pointerId, x, y, e.timeStamp); e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => { if (!ids.has(e.pointerId)) return; const [x, y] = at(e); thumb.move(e.pointerId, x, y, e.timeStamp); e.preventDefault(); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, (e) => { if (ids.delete(e.pointerId)) thumb.up(e.pointerId, e.timeStamp); });
  horn.addEventListener('pointerdown', (e) => { thumb.horn(); e.preventDefault(); e.stopPropagation(); }); // the horn is only the horn
  el.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  win.addEventListener('resize', measure);
  const put = (node, x, y) => node.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  const release = () => { ids.clear(); thumb.cancel(); };
  const label = () => { acts.textContent = `\u2191 Boost   \u2193 Brake${doors ? '   \u2194 Doors' : ''}`; };
  label();

  return {
    read(now) { return thumb.read(now); },
    /** Once a drawn frame, with the vehicle's state. */
    frame(s) {
      if (el.hidden) return; if (el.clientWidth !== W || el.clientHeight !== H) measure();
      if (!!s.hasDoors !== doors) { doors = !!s.hasDoors; label(); }
      const v = thumb.view, d = v.down, hx = d ? d.ox : W / 2, hy = d ? d.oy : (top + H - floor) / 2 + 6;
      const x = Math.min(W - 16, Math.max(16, hx + v.x * DRIVE.reach)), y = Math.min(H - 16, Math.max(top + 4, hy - v.y * DRIVE.rise));
      put(ball, x, y); ball.setAttribute('class', s.slide > 0.3 || s.slide < -0.3 || s.state === 1 ? 'ball loose' : v.cruise ? 'ball tuck' : 'ball');
      ring.style.display = tie.style.display = d ? '' : 'none';
      if (d) { put(ring, d.ox, d.oy); tie.setAttribute('d', `M${d.ox.toFixed(1)} ${d.oy.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`); }
      const pose = v.act === 'boost' ? 'Boost' : v.act === 'brake' ? 'Brake' : v.cruise ? 'Cruise' : '';
      if (pose) { word.textContent = pose; word.style.transform = `translate(${x.toFixed(1)}px, ${(top - 24).toFixed(1)}px) translateX(-50%)`; } word.classList.toggle('on', !!pose);
    },
    setKind(k) { if (k === kind) return; kind = k; release(); thumb.setKind(k); label(); },
    setDeck(v) { share = v; if (!el.hidden) measure(); },
    show(v) { el.hidden = !v; if (v) measure(); else release(); },
    release,
    destroy() { win.removeEventListener('resize', measure); el.remove(); },
  };
}
