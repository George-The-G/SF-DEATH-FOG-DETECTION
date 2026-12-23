/* Draws the skaters around you (npc/crowd.js), nearest first, and only as many as the device keeps up with: when pictures come slowly for a while it draws a few less.
   Drawing only: how many there are, and what they do, stays the same, so a saved ride plays back alike on every device. No three.js here. */
export const SEEN = 210, LEAST = 8;          // drawn within this (m), and never fewer than this many
const SLOW = 1 / 36, FAST = 1 / 52, WATCH = 2; // seconds per picture that count as slow and as smooth, and how long either must last

export function createCrowdView({ entities }) {
  const near = [], poses = []; let most = Infinity, pace = 1 / 60, slow = 0, smooth = 0;
  return {
    get most() { return most; },
    /// s = the player; alpha between two slow steps; dt = seconds since the last picture, 0 while paused.
    draw(crowd, s, alpha, dt) {
      crowd.near(s.x, s.z, SEEN, near);
      if (dt > 0) {
        pace += (Math.min(dt, 0.1) - pace) * 0.05; slow = pace > SLOW ? slow + dt : 0; smooth = pace < FAST ? smooth + dt : 0;
        if (slow > WATCH) { slow = 0; most = Math.max(LEAST, Math.min(most, near.length) - 4); } else if (smooth > WATCH * 5 && most < crowd.n) { smooth = 0; most += 1; }
      }
      for (let k = 0; k < near.length; k++) { const o = poses[k] || (poses[k] = {}); crowd.view(near[k], alpha, o); o.far2 = (o.x - s.x) ** 2 + (o.z - s.z) ** 2; }
      poses.length = near.length; poses.sort((a, b) => a.far2 - b.far2);
      for (let k = 0; k < poses.length && k < most; k++) entities.skater(poses[k]);
    },
  };
}
