/* The one large message on the street, the same for everything the game says without being asked: off the road of a level, stuck in a vehicle, and how to drive as you get in.
   Two short lines. A warning waits until it has been so for a moment, so nobody who cuts a corner sees it, and is gone once it is not so. A hint goes by itself.
   No touch ever lands on it: a trick can be swiped through it. How far off the road he is: world/endzone.js offRoad(). */
export const WAIT = 3, HINT = 3; // seconds before a warning is given, and that a hint stays

/** The warnings. wait: seconds it has to be so. */
export const OFF = { title: 'Off the road', words: 'Pause, then Reset', wait: WAIT }, STUCK = { title: 'Stuck', words: 'Pause, then Reset', wait: 2 }, FREED = { title: 'Stuck', words: 'Resetting', wait: 1.5 }, SAVED = { title: 'Stuck', words: 'Resetting', wait: 0 }; // FREED: the mode puts it back by itself (wedged in modes/bus_crazy.js); SAVED: a skater who cannot get back up to the road (stranded in world/endzone.js)

/** What to do in each vehicle, said as you get in. */
const DRIVE = { car: 'Hit traffic', film: 'Keep them in the shot', film_crew: 'Keep them in the shot', bus_line: 'Make every stop', bus_crazy: 'Pick up, drop off', drive_up: 'Drive to the top' };
export const driveHint = (modeId, touch) => (DRIVE[modeId] ? [DRIVE[modeId], touch ? 'Push up to drive, pull back to brake' : 'W to drive, S to brake, F to get out'] : null);

export function createMessage({ doc = document, root = doc.body } = {}) {
  const el = doc.createElement('div'); el.className = 'df-say'; el.hidden = true; el.setAttribute('role', 'status');
  const b = doc.createElement('b'), span = doc.createElement('span'); el.append(b, span); root.appendChild(el);
  let now = null, been = 0, hint = null, left = 0;
  const put = (m) => { if (!m) { if (!el.hidden) el.hidden = true; return; } if (b.textContent !== m.title) b.textContent = m.title; if (span.textContent !== m.words) span.textContent = m.words; if (el.hidden) el.hidden = false; };
  return {
    /// Once a frame while the player rides. warning: one of those above, or null when all is well; dt in seconds.
    frame(warning, dt) { been = warning && warning === now ? been + dt : warning ? dt : 0; now = warning; if (left > 0) left -= dt; put(now && been >= now.wait ? now : left > 0 ? hint : null); },
    /// Say something once, for a few seconds.
    hint(title, words, secs = HINT) { hint = { title, words }; left = secs; },
    /// A menu, a result or something else is on: nothing is said, and the wait begins again.
    hide() { now = null; been = left = 0; put(null); },
    get on() { return !el.hidden; },
    destroy() { el.remove(); },
  };
}
