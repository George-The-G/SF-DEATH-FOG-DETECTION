/* The one-thumb controls on the page: feeds touches to createThumb() (thumb.js) and draws the deck.
   Drawn: a thin arc where the deck begins, a ring under the thumb, and a ball that is the skater's real weight. The ball is read from the
   simulation, not from the thumb, so it lags behind, swings past and settles exactly as the skater does. */
import { createThumb } from './thumb.js';
import { TRICKS } from '../sim/tricks.js';

export const LONG = 0.3, REACH_UP = 0.72; // share of the screen for steering on a longboard, and how far up a touch still counts: what steering leaves of it is for tricks. The board decides (setDeck)
const TAUGHT = 4;                         // pushes until the feet at the sides only come back for a skater who has nearly stopped
const FOOT = '<path d="M1 -23C9 -23 11 -14 10 -6C9 0 7 3 7 7H-5C-5 3 -8 0 -9 -7C-10 -16 -7 -23 1 -23ZM-5 11H7V16C7 24 -5 24 -5 16Z"/>'; // the sole of a shoe
const SIDE = 46;                           // px from the side of the screen to the push hints
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createThumbUi({ doc, root, win = doc.defaultView, onTouch = null, slides = false }) { // slides: how the thumb is read for the new skater (skater/player.js)
  const thumb = slides ? Object.assign(createThumb({ hook: true, rise: true }), { letGo: true, steady: true, travel: 1 }) : createThumb(), el = doc.createElement('div'); el.className = slides ? 'df-thumb feet' : 'df-thumb'; el.hidden = true;
  if (onTouch) for (const [k, name] of ['down', 'move', 'up'].entries()) { const f = thumb[name]; thumb[name] = (id, x, y, t) => { if (k < 2) onTouch(k, id, x, y, t); else onTouch(2, id, 0, 0, x); f(id, x, y, t); }; } // kept with the ride
  el.setAttribute('aria-label', 'Steer with one thumb along the bottom. Thumb forward to get low, back to stand tall. Swipe down at the side of the screen to push, swipe sideways to slide, swipe up to ollie');
  el.innerHTML = '<svg aria-hidden="true"><path class="under"/><path class="arc"/><path class="tie"/><path class="grip" d="M0 -13V13"/><g class="ring"><circle class="under" r="30"/><circle class="line" r="30"/></g><g class="hand"><circle class="under" r="30"/><circle class="line" r="30"/><path class="line" d="M0 0"/></g><circle class="ball" r="15"/><g class="foot l"><g>' + FOOT + '</g></g><g class="foot r"><g>' + FOOT + '</g></g></svg><span class="pose"></span><span class="grabs">Grab: other thumb</span><span class="side l">Push</span><span class="side r">Push</span>';
  root.appendChild(el);
  const q = (s) => el.querySelector(s), arc = q('.arc'), tie = q('.tie'), grip = q('.grip'), ring = q('.ring'), ball = q('.ball'), word = q('.pose'), hand = q('.hand'), way = hand.lastChild, ask = q('.grabs');
  let share = LONG, W = 0, H = 0, top = 0, floor = 0, cx = 0, cy = 0, pushes = 0, grabs = 0, grabbed = 0, n = 0, taught = false; // cx, cy: the ball's middle, which goes home when no thumb is down
  hand.style.display = 'none';
  const measure = () => {
    W = el.clientWidth; H = el.clientHeight; if (!W) return;
    floor = parseFloat(win.getComputedStyle(el).paddingBottom) || 0; top = H - Math.max(H * share, 84) - floor * 0.5; thumb.size(W, H, top, share / LONG); doc.documentElement.style.setProperty('--df-deck', `${Math.round(H - top)}px`); el.style.setProperty('--df-above', `${100 * (1 - REACH_UP)}%`);
    for (const a of [q('svg > .under'), arc]) a.setAttribute('d', `M0 ${top + 26} Q${W / 2} ${top - 18} ${W} ${top + 26}`); for (const [n, x] of [['l', SIDE], ['r', W - SIDE]]) { const y = H * 0.47; q(`.foot.${n}`).setAttribute('transform', `translate(${x} ${y + 48})${n === 'l' ? ' scale(-1 1)' : ''}`); q(`.side.${n}`).style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`; } cx = W / 2; cy = (top + H - floor) / 2 + 6;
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
  /** On foot: a ring where the thumb came down and a ball under it, nothing else. */
  function onFoot(d) { word.classList.remove('on'); el.classList.remove('push', 'flick', 'armed'); hand.style.display = 'none'; ask.classList.remove('on'); grip.style.display = 'none'; ring.style.display = tie.style.display = ball.style.display = d ? '' : 'none'; if (d) { ball.setAttribute('class', 'ball'); put(ring, d.ox, d.oy); put(ball, d.x, d.y); tie.setAttribute('d', `M${d.ox.toFixed(1)} ${d.oy.toFixed(1)}L${d.x.toFixed(1)} ${d.y.toFixed(1)}`); } }
  /** The new skater's grabs: a ring under the other thumb, bold once it holds the board; in a slide without one, where it could go, until he has done a few. */
  function handHint(s, v, d) {
    const o = v.hand, sliding = s.state === 2 && !!d, hint = !o && sliding && grabs < TAUGHT && doc.body?.dataset.dfHints !== 'off', x = o ? o.ox : d && d.x > W / 2 ? W * 0.2 : W * 0.8, y = o ? o.oy : top - 60;
    if (s.grab && !grabbed) grabs++; grabbed = s.grab || 0; hand.style.display = o || hint ? '' : 'none'; ask.classList.toggle('on', hint); if (!o && !hint) return;
    put(hand, x, y); hand.classList.toggle('on', !!s.grab); way.setAttribute('d', o ? `M0 0L${(o.x - o.ox).toFixed(1)} ${(o.y - o.oy).toFixed(1)}` : 'M0 0'); if (hint) ask.style.transform = `translate(${x.toFixed(1)}px, ${(y - 46).toFixed(1)}px) translate(-50%, -50%)`;
  }
  const release = () => { ids.clear(); thumb.cancel(); };

  return {
    read(now) { const i = thumb.read(now); if (i.btn & 16 && ++pushes === TAUGHT) (taught = true); return i; },
    /** Once a drawn frame, with the skater's state. */
    frame(s) {
      if (el.hidden) return; if (el.clientWidth !== W || el.clientHeight !== H) measure();
      if (slides) { thumb.foot = !!s.afoot; el.classList.toggle('walk', thumb.foot); }
      thumb.feel(s.state === 1, s.state === 2); thumb.stance = s.stance || 1;
      const v = thumb.view, d = v.deck, up = s.state === 2 && !s.edging ? s.sit - 1 : s.low || 0, hx = d ? d.ox : W / 2, hy = d ? d.oy : v.home ? v.home.y : (top + H - floor) / 2 + 6, k = d ? 0.5 : 0.12; cx += (hx - cx) * k; cy += (hy - cy) * k;
      const x = clamp(cx + clamp(s.sh || 0, -1.6, 1.6) * v.reach, 16, W - 16), y = clamp(cy - (s.state === 5 ? 0 : up < 0 ? up * (v.free ? v.free.bak : v.back) : up * (v.free ? v.free.fore : v.rise)), top + 4, H - 16);
      if (thumb.foot) { onFoot(d); return; }
      const near = s.state === 0 ? clamp(((s.load || 0) - 0.8) * 5, 0, 1) : 0, shake = near * 2.5 * Math.sin((n++) * 2.2); // the ball trembles as the wheels near what they can hold
      ball.style.display = ''; put(ball, x + shake, y); ball.setAttribute('class', v.sliding || s.edging || s.slide > 0.3 || s.slide < -0.3 ? 'ball loose' : near > 0.3 ? 'ball edge' : 'ball');
      const tucked = v.tucked || s.tuck > 0.5, pose = slides && v.trick ? v.trick[0].toUpperCase() + v.trick.slice(1) : slides && s.grab ? TRICKS[s.grab].name : s.state === 1 ? '' : s.state === 2 && !s.edging ? (s.dab > 0 ? 'Saved it' : ['Stand-up', 'Squat', 'Hand down'][s.style]) : v.sliding ? '' : tucked ? 'Tuck' : (s.low || 0) > 0.45 ? 'Crouch' : s.airbrake > 0.4 && s.speed > 6 ? 'Air brake' : !slides && s.low < -0.8 && s.speed > 0.5 ? 'Brake' : '';
      if (tucked && !v.sliding && s.state !== 1) ball.setAttribute('class', 'ball tuck');
      if (pose) { word.textContent = pose; word.style.transform = `translate(${x.toFixed(1)}px, ${(top - 34).toFixed(1)}px) translateX(-50%)`; } word.classList.toggle('on', !!pose);
      el.classList.toggle('push', (s.speed || 0) < (taught ? 1.2 : 5) && s.state !== 1);
      ring.style.display = tie.style.display = d ? '' : 'none';
      grip.style.display = v.grip === null ? 'none' : ''; if (v.grip !== null && d) put(grip, v.grip, y); // come back past this and the wheels grip
      if (d) { put(ring, d.x, d.y); tie.setAttribute('d', `M${d.x.toFixed(1)} ${d.y.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`); }
      if (slides) handHint(s, v, d);
      el.classList.toggle('flick', v.flicking); el.classList.toggle('armed', slides && !!v.trick); // lifting the thumb now does that trick
    },
    /** Where the thumb goes, in px, for the paths of lessons.js: held = the middle under a thumb that steers now, busy = a thumb is above the line. */
    place() { if (el.hidden || !W || thumb.foot) return null; const v = thumb.view, d = v.deck; return { W, H, top, home: [W / 2, v.home ? v.home.y : (top + H - floor) / 2 + 6], ...(v.home ? { fore: thumb.fore, bak: v.home.bak } : {}), held: d ? [d.ox, d.oy] : null, busy: ids.size > (d ? 1 : 0), reach: v.reach, rise: v.rise }; },
    /** How much of the screen steers, 0..1: the board's. */
    setDeck(v) { share = v; if (!el.hidden) measure(); },
    show(v) { el.hidden = !v; if (v) measure(); else release(); },
    release,
    destroy() { win.removeEventListener('resize', measure); el.remove(); },
  };
}
