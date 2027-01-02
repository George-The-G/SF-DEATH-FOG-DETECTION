/* Practising one trick in the game, for the new skater: the motion it wants stays on the screen, slide or no slide, your own swipes are drawn over it (coach.js), and Reset puts you back where you began, rolling.
   Goes on until Stop, however often the trick has worked. The lessons nobody asked for are lessons.js, and still count what is done here. */
import { createCoach, createChoice } from './coach.js';
import { pathOf, otherAt } from './lessons.js';
import { padInUse, padLesson } from './pad.js';

/** A lesson as strokes in px, as coach.js wants them. deck: place() of thumb_ui.js. */
export function wantOf(q, deck, stance = 1) {
  const { pts, end } = pathOf(q, { ...deck, held: null }, stance), out = [{ from: 0, up: end + (q.hold || 0), pts, id: 0 }], o = q.other;
  if (o) { const [x, y] = otherAt(q, deck, stance), [dx, dy] = o.move || [0, 0], at = pts[4] ? pts[4][2] - o.from - 700 : 0, still = [x, y, 0]; out.push({ from: o.from, up: o.to, pts: dx || dy ? [still, [x, y, Math.max(at, 0)], [x + dx, y - dy, Math.max(at, 0) + 180]] : [still, [x, y, 1]], id: 1 }); }
  return out;
}

/** where(): place() of the one-thumb controls or null. onBegin(speed): put the skater at the start again, rolling at least that fast, m/s. can(): may that be done here? Reset shows only while it may. */
export function createPractise({ doc = document, root = doc.body, storage = null, where, onBegin = () => {}, onEnd = () => {}, can = () => true }) {
  const coach = createCoach({ doc, root, choice: createChoice(storage) }), el = doc.createElement('div'), win = doc.defaultView; el.className = 'df-practise'; el.hidden = true; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Practising');
  el.innerHTML = '<b><small>Practising</small><span></span></b><span class="how" hidden></span><button type="button" data-p="reset">Reset</button><button type="button" data-p="hint">Hint</button><button type="button" data-p="swipes">Swipes</button><button type="button" data-p="done">Stop</button>'; root.append(el);
  const name = el.querySelector('b span'), how = el.querySelector('.how'), drawn = [...el.querySelectorAll('[data-p="hint"], [data-p="swipes"]')]; let good = 0; // good: until when "Got it" shows, with a controller
    const  mark = () => { for (const k of ['hint', 'swipes']) el.querySelector(`[data-p="${k}"]`).setAttribute('aria-pressed', coach.choice[k]); }; mark(); let q = null; const again = el.querySelector('[data-p="reset"]');
  const worked = () => { coach.worked(); good = win.performance.now() + 1500; };
  const reset = () => { good = 0; coach.clear(); onBegin(q.min ? q.min + 2 : 0); }, full = (v) => { const d = doc.body?.dataset; if (!d) return; if (v) d.dfGrab = 'learn'; else delete d.dfGrab; }, stop = () => { if (q) onEnd(); q = null; el.hidden = true; coach.hide(); full(false); }; // full: the names of the grabs (grabs.js) in full, while he learns one and wants the hint
  el.addEventListener('click', (e) => { const k = e.target.dataset?.p; if (!q || !k) return; if (k === 'reset') reset(); else if (k === 'done') stop(); else { coach.choice.flip(k); mark(); } });
  return {
    get on() { return !!q; }, stop,
    begin(lesson) { q = lesson; name.textContent = q.name; coach.hide(); reset(); },
    touch(kind, id, x, y, t) { if (q && !el.hidden) coach.touch(kind, id, x, y, t); },
    /** A lesson was done: the one that is practised? */
    did(lesson) { if (lesson === q || (q?.id === 'grab' && lesson.grab)) worked(); }, // once Grab the board is learned a grab counts under its own name
    /** A local event of the skater: a grab earns its points as it ends. */
    event(type, a) { if (q?.grab && type === 'trick' && a === q.grab) worked(); },
    /** Once a drawn frame while playing. s: the player as drawn. */
    frame(s) {
      if (!q) return; const deck = padInUse(doc) ? null : where(), pad = !deck; if (s.afoot || (s.kind && s.kind !== 'skater')) { this.hide(); return; } el.hidden = false; again.hidden = !can();
      how.hidden = !pad; for (const b of drawn) b.hidden = pad; // a controller, or no thumb to draw for (a key or a mouse after one): the sticks and buttons in words, and Done stays in reach
      if (pad) { const words = win.performance.now() < good ? 'Got it!' : padLesson(q.id, s.stance || 1); if (how.textContent !== words) how.textContent = words; coach.hide(); full(false); return; }
      full(!!q.other && coach.choice.hint);
      const way = (s.stance || 1) * (q.foot && s.fakie ? -1 : 1), k = [q.id, way, deck.W, deck.H, Math.round(deck.top)].join(); if (!coach.on || !coach.tries.down) coach.set(wantOf(q, deck, way), { k, top: deck.top }); coach.draw(win.performance.now(), { W: deck.W });
    },
    /** Paused, or riding something else: out of sight, and still on when it goes on. */
    hide() { el.hidden = true; coach.hide(); full(false); },
    destroy() { full(false); coach.destroy(); el.remove(); },
  };
}
