/* Rides ahead of what is shown, so that his bursts of thought never hold up a picture. That also lets him take a corner back: when he leaves the road
   or falls he returns to some seconds before and rides on differently. What has been shown is never changed. He still does nothing a player can't. */

export const LEAD = { ahead: 15, back: [4, 6, 9, 12], tries: 12, every: 1, off: 3.6, slow: 4 }; // s ahead; s he goes back at the 1st, 2nd.. try; how often he tries; s between places to go back to; m from the middle, and s of standing still, that count as a miss
const HZ = 60, SPARE = 30; // ticks: he goes back only where this much is left before what is already sent, to have the time to ride it again

/** rider: from createRider, already started. `end`: m along the road where the ride is over. `shown`: how many ticks have been shown. */
export function createLead(rider, end, { lead = LEAD } = {}) {
  const width = rider.sim.save().length, rows = new Map(), places = [], stats = { misses: 0, again: 0, given: 0 };
  let made = 0, sent = 0, over = false, tries = 0, reach = 0, slow = 0, firm = 0; // firm: ticks up to here stay
  const miss = (m) => { slow = m.sim.s.speed < 1.5 && made > 5 * HZ ? slow + 1 : 0; return Math.abs(m.lat) > lead.off || m.lost > 12 || slow > lead.slow * HZ; };
  function again() {
    if (made > reach + 4 * HZ) { tries = 0; stats.misses++; } reach = Math.max(reach, made); // getting a little further and missing again is the same miss
    const to = made - lead.back[Math.min(tries, lead.back.length - 1)] * HZ; let i = places.length - 1; while (i > 0 && places[i].k > to) i--;
    if (tries >= lead.tries || !places[i] || places[i].k < Math.max(sent && sent + SPARE, firm)) { firm = made; return false; } // nothing helps, or it is too late: then he misses it
    tries++; stats.again++; places.length = i + 1; rider.load(places[i].at, stats.again); made = places[i].k; slow = 0; return true;
  }
  return {
    width, stats, get made() { return made; }, get over() { return over; },
    /** One tick further ahead of the tick `shown`. False: far enough ahead. */
    ride(shown) {
      if (over || made - shown >= lead.ahead * HZ) return false;
      if (made % (lead.every * HZ) === 0 && places[places.length - 1]?.k !== made) { places.push({ k: made, at: rider.save() }); while (places.length > 1 && places[1].k <= sent) places.shift(); }
      const m = rider.step(), given = made <= reach + 4 * HZ && tries >= lead.tries; made++;
      rows.set(made, rider.sim.save());
      if (!given && miss(m) && !again()) stats.given++;
      if (m.s >= end || Math.abs(m.lat) > 6) over = true;
      return true;
    },
    /** The ride's ticks that can't change any more and were not handed out yet: up to `until`, or all once the ride is over. */
    take(until) {
      const to = over ? made : Math.min(made, until), n = Math.max(0, to - sent), out = new Float64Array(n * width);
      for (let i = 0; i < n; i++) out.set(rows.get(sent + 1 + i), i * width);
      for (let i = 0; i < n; i++) rows.delete(sent + 1 + i); const from = sent + 1; sent += n; return { from, n, rows: out };
    },
  };
}
