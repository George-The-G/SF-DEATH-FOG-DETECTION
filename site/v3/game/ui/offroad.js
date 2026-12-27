/* The note for a skater who has left the road of a level: that Pause takes them back to it, or to the top. It waits until they have been off the road and its curb
   for a few seconds, so nobody who cuts a corner sees it, and is gone the moment they are back. How far off they are is world/endzone.js offRoad().
   Words only, and no touch ever lands on it: a trick can be swiped through it. */
export const WAIT = 3; // seconds off the road before anything is said

export function createOffroad({ doc = document, root = doc.body } = {}) {
  const el = doc.createElement('div'); el.className = 'df-off'; el.hidden = true; el.setAttribute('role', 'status');
  el.innerHTML = '<b>Off the road</b><span>Pause to go back to the road, or to the top</span>'; root.appendChild(el);
  let out = 0;
  return {
    /// Once a frame while the player rides. past: metres past the curb, 0 on the road; dt in seconds.
    frame(past, dt) { out = past > 0 ? out + dt : 0; const off = out < WAIT; if (el.hidden !== off) el.hidden = off; },
    /// A menu, a result or something else is on: nothing is said, and the wait begins again.
    hide() { out = 0; el.hidden = true; },
    get on() { return !el.hidden; },
    destroy() { el.remove(); },
  };
}
