/* The one large message on the street, the same for everything the game says without being asked: off the road of a level, stuck in a vehicle, and how to drive as you get in.
   Two short lines, a warning at the top of the screen and a hint under the score. A warning waits until it has been so for a moment, so nobody who cuts a corner sees it, and is gone once it is not so. A hint goes by itself.
   A tap on a warning that asks for a reset (reset: true) puts you back: the whole strip across the top takes it, but for its buttons. A swipe there does nothing, and
   no touch lands on the other messages. How far off the road he is: world/endzone.js offRoad(). */
export const WAIT = 3, HINT = 3; // seconds before a warning is given, and that a hint stays

/** The warnings. wait: seconds it has to be so. */
export const OFF = { title: 'Off the road', words: 'Pause, then Reset', wait: WAIT, reset: true }, STUCK = { title: 'Stuck', words: 'Pause, then Reset', wait: 2, reset: true }, FREED = { title: 'Stuck', words: 'Resetting', wait: 1.5 }, SAVED = { title: 'Stuck', words: 'Resetting', wait: 0 }; // FREED: the mode puts it back by itself (wedged in modes/bus_crazy.js); SAVED: a skater who cannot get back up to the road (stranded in world/endzone.js)

const SLIP = 24, HELD = 700; // px and ms: a finger that moves or stays longer is no tap

/** What to do in each vehicle, said as you get in. */
const DRIVE = { car: 'Hit traffic', film: 'Keep them in the shot', film_crew: 'Keep them in the shot', bus_line: 'Make every stop', bus_crazy: 'Pick up, drop off', drive_up: 'Drive to the top' };
export const driveHint = (modeId, touch) => (DRIVE[modeId] ? [DRIVE[modeId], touch ? 'Push up to drive, pull back to brake' : 'W to drive, S to brake, F to get out'] : null);

/** onReset: puts the player back, null where nothing can. may(): false while this player may not (a passenger). touch(): false where one clicks. */
export function createMessage({ doc = document, root = doc.body, win = globalThis, onReset = null, may = () => true, touch = () => true } = {}) {
  const el = doc.createElement('div'); el.className = 'df-say'; el.hidden = true; el.setAttribute('role', 'status');
  const b = doc.createElement('b'), span = doc.createElement('span'); el.append(b, span); root.appendChild(el);
  let now = null, been = 0, hint = null, left = 0, down = null, takes = false;
  /* Heard on the window, by where the finger is: the touch controls cover the whole screen (game.html), so nothing under them is ever hit. A button keeps its own tap. */
  const strip = (e) => takes && e.clientY <= el.getBoundingClientRect().bottom && !e.target?.closest?.('button, a, input');
  const press = (e) => { if (strip(e)) down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }; };
  const lift = (e) => { const d = down; if (!d || d.id !== e.pointerId) return; down = null; if (takes && Math.hypot(e.clientX - d.x, e.clientY - d.y) < SLIP && e.timeStamp - d.t < HELD) onReset(); }; // not 'click': browsers send none for a second finger while the first is down
  if (onReset) { win.addEventListener('pointerdown', press); win.addEventListener('pointerup', lift); }
  const put = (m) => {
    if (!m) { takes = false; if (!el.hidden) el.hidden = true; return; }
    takes = !!(m.reset && onReset && may());
    const words = takes ? (touch() ? 'Tap to reset' : 'Click to reset') : m.words, kind = `df-say${m.wait === undefined ? '' : ' warn'}${takes ? ' tap' : ''}`;
    if (el.className !== kind) el.className = kind;
    if (b.textContent !== m.title) b.textContent = m.title; if (span.textContent !== words) span.textContent = words; if (el.hidden) el.hidden = false;
  };
  return {
    /// Once a frame while the player rides. warning: one of those above, or null when all is well; dt in seconds.
    frame(warning, dt) { been = warning && warning === now ? been + dt : warning ? dt : 0; now = warning; if (left > 0) left -= dt; put(now && been >= now.wait ? now : left > 0 ? hint : null); },
    /// Say something once, for a few seconds.
    hint(title, words, secs = HINT) { hint = { title, words }; left = secs; },
    /// A menu, a result or something else is on: nothing is said, and the wait begins again.
    hide() { now = null; been = left = 0; put(null); },
    get on() { return !el.hidden; },
    destroy() { if (onReset) { win.removeEventListener('pointerdown', press); win.removeEventListener('pointerup', lift); } el.remove(); },
  };
}
