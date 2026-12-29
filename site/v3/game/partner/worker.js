/* The computer rider in the background: rides ahead of what the page shows and sends the finished ticks (lead.js). Talks with index.js.
     in   { go: n, base, dir, route, x, z, ahead, speed, seed }   ride down this road from `ahead` m past here; n counts the rides
          { shown: k, go: n }                           tick k of ride n is on the screen
     out  { go: n, from, n, width, rows, over }         ticks from .. from + n - 1, each `width` numbers of sim2's save(); over: these are the last
          { go: n, fail }                               no ride */
import { loadStreets } from '../world/roads.js';
import { courseOf } from './course.js';
import { createRider } from './rider.js';
import { createInstinct } from './instinct.js';
import { INSTINCT } from './instinct_weights.js';
import { createLead } from './lead.js';
import { GEAR } from './gear.js';

const HZ = 60, FIRM = 3 * HZ, BITE = 5; // ticks that are sent ahead for good; ticks ridden before he sends and listens again: one with a long thought takes over a second on a slow phone
const courses = new Map();
let on = null, busy = false, last = 0;

async function course(base, dir, id) {
  const key = dir + id; if (courses.has(key)) return courses.get(key);
  const { graph, routes } = await loadStreets({ base, dataDir: dir }), r = routes.find((q) => q.id === id) || routes[0];
  if (!r || !r.poly) throw new Error('no way down'); const c = courseOf(graph, r.poly); courses.clear(); courses.set(key, c); return c;
}

async function ride() {
  if (busy) return; busy = true;
  const air = new MessageChannel(), breathe = () => new Promise((ok) => { air.port1.onmessage = ok; air.port2.postMessage(0); });
  try {
    while (on) {
      const o = on; let more = true; for (let i = 0; i < BITE && more; i++) more = o.lead.ride(o.shown);
      const t = o.lead.take(o.shown + FIRM); if (t.n) postMessage({ go: o.go, from: t.from, n: t.n, width: o.lead.width, rows: t.rows, over: o.lead.over && t.from + t.n > o.lead.made }, [t.rows.buffer]);
      if (!more) break; await breathe();
    }
  } catch (e) { if (on) { postMessage({ go: on.go, fail: String(e && e.message || e) }); on = null; } } finally { busy = false; }
}

onmessage = async ({ data: m }) => {
  if (m.route !== undefined) {
    on = null; last = m.go;
    try {
      const c = await course(m.base, m.dir, m.route); if (last !== m.go) return; // another ride was asked for meanwhile
      const rider = createRider(c, { seed: m.seed, sim: GEAR, instinct: createInstinct(INSTINCT), checks: 6 }); rider.start(Math.min(c.projectRoute(m.x, m.z).s + m.ahead, c.lengthM - 30), m.speed);
      on = { go: m.go, shown: 0, lead: createLead(rider, c.lengthM - 12) };
    } catch (e) { postMessage({ go: m.go, fail: String(e && e.message || e) }); return; }
  } else if (on && on.go === m.go) on.shown = m.shown;
  ride();
};
