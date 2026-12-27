/* Your own ride as a clip (core/clip.js), kept all the time you are on your board, so that it can be saved after the fact and watched from any side. What was drawn is kept, not the inputs, so it does not
   matter which physics it was ridden with, or whether others were there. The input for input copy is core/ride.js.
     reel = createRideReel(); after every tick: reel.tick(game, skating, info); reel.take(info) -> a clip, or null. Reads the game, never changes it. No DOM, no clock.
   A ride begins where you were put on the street: at the top, off the bus, dropped in. Standing up again after a fall, or a while in a car, is only a cut in it. */
import { TICK_HZ, SLOW_EVERY } from './const.js';
import { packTable, openTable } from './table.js';
import { CLIP_V, SELF, OTHERS, CAR, createAround, putSelf } from './clip.js';

export const RIDE_KEEP = 600 * TICK_HZ, RIDE_LEAST = 5 * TICK_HZ; // the last ten minutes; a ride shorter than RIDE_LEAST gives way to the one before it
const PART = 10 * TICK_HZ, CUT = 5 * 5, AWAY = 60 * 60;                     // rows in a part; metres in one tick, squared, that are a cut, and that are the start of another ride
const M = SELF.length, I = OTHERS.length, C = CAR.length;

/* everything around in a part, as three long tables */
function packAround(slow) {
  const join = (k, w) => { const all = new Float32Array(slow.reduce((n, q) => n + (q[k] ? q[k].length : 0), 0)); let at = 0; for (const q of slow) if (q[k]) { all.set(q[k], at); at += q[k].length; } return packTable(all, all.length / w, w); };
  const wide = slow.find((q) => q.p)?.pw || 1, count = (k, w) => Uint8Array.from(slow, (q) => (q[k] ? q[k].length / w : 0));
  return { t: Float64Array.from(slow, (q) => q.t), ns: count('s', I), nc: count('c', C), np: count('p', wide), s: join('s', I), c: join('c', C), p: join('p', wide) };
}
function openAround(o, to) {
  const s = openTable(o.s), c = openTable(o.c), p = openTable(o.p), wide = o.p.w; let a = 0, b = 0, d = 0;
  for (let i = 0; i < o.t.length; i++) { const q = { t: o.t[i], s: s.slice(a, a += o.ns[i] * o.s.w), c: c.slice(b, b += o.nc[i] * o.c.w) }; if (o.np[i]) { q.p = p.slice(d, d += o.np[i] * wide); q.pw = wide; } to.push(q); }
}

export function createRideReel({ keep = RIDE_KEEP } = {}) {
  const around = createAround(), looks = {}; let parts = [], now = null, ride = 0, t = 0, game = null, tick = -9, x = 0, z = 0, off = true, any = false, place = '';
  const pack = (q) => ({ ride: q.ride, place: q.place, n: q.n, wide: q.wide, me: packTable(q.me, q.n, M), figure: q.wide ? packTable(q.figure, q.n, q.wide) : null, tick: q.tick.slice(0, q.n), cut: q.cut.slice(0, q.n), slow: packAround(q.slow) });
  const close = () => { if (now && now.n) { parts.push(pack(now)); let rows = parts.reduce((n, p) => n + p.n, 0); while (rows > keep) rows -= parts.shift().n; } now = null; };
  const all = () => (now && now.n ? [...parts, pack(now)] : parts), rows = (id) => parts.reduce((n, p) => n + (p.ride === id ? p.n : 0), 0) + (now && now.ride === id ? now.n : 0);
  return {
    /// Once, right after every tick. skating: on your own board, not in or on something that drives. where() names the street, asked when a ride begins.
    tick(g, skating, where = () => '') {
      if (!skating) { off = true; return; }
      const s = g.mode.body.s, dx = s.x - x, dz = s.z - z, far = dx * dx + dz * dz, cut = off || g !== game || g.tick !== tick + 1 || far > CUT, wide = s.figure ? s.figure.length : 0;
      if (!any || far > AWAY) { close(); ride++; place = where(); any = true; } else if (now && (now.n === PART || now.wide !== wide)) close();
      game = g; tick = g.tick; x = s.x; z = s.z; off = false; t += cut ? 3 * SLOW_EVERY : 1; // the others are not carried across a cut
      now ||= { ride, place, n: 0, wide, me: new Float32Array(PART * M), figure: new Float32Array(PART * wide), tick: new Int32Array(PART), cut: new Uint8Array(PART), slow: [] };
      putSelf(s, now.me, now.n * M); if (wide) now.figure.set(s.figure, now.n * wide); now.tick[now.n] = t; now.cut[now.n] = cut ? 1 : 0; now.n++;
      const ran = (g.tick - 1) % SLOW_EVERY; if (cut) now.slow.push(around(g, t, (ran + 1) / SLOW_EVERY, s, looks)); if (ran === 0) now.slow.push(around(g, t + SLOW_EVERY - 1, 1, s, looks)); // as in core/clip.js
    },
    /// Changes when there is something new to save.
    get at() { return t; },
    /// This ride so far, or the last one worth keeping when this one has hardly begun. info: { color, deck, outfit, .. }, plain values, kept with it.
    take(info = {}) {
      let id = ride; while (id > 0 && rows(id) < RIDE_LEAST) id--; const mine = all().filter((p) => p.ride === id), n = mine.reduce((k, p) => k + p.n, 0); if (n < RIDE_LEAST) return null;
      return { v: CLIP_V, own: true, kind: 'skater', place: mine[0].place, ...info, looks: { ...looks }, n, a: 0, b: n - 1, keys: { me: SELF, it: OTHERS, car: CAR }, parts: mine };
    },
  };
}

/// A saved ride with its rows in place again, to be played by createFilm. Other clips come back as they are.
export function openRide(clip) {
  if (!clip || !clip.parts || clip.me) return clip; const { n, parts } = clip, w = clip.keys.me.length, wide = parts[0].wide, even = wide && parts.every((p) => p.wide === wide);
  const o = { ...clip, me: new Float32Array(n * w), figure: even ? new Float32Array(n * wide) : null, tick: new Int32Array(n), cut: new Uint8Array(n), slow: [] }; let at = 0;
  for (const p of parts) { openTable(p.me, o.me, at * w); if (even) openTable(p.figure, o.figure, at * wide); o.tick.set(p.tick, at); o.cut.set(p.cut, at); openAround(p.slow, o.slow); at += p.n; }
  return o;
}
/// The same clip as it is stored: without the rows that are in `parts` already.
export function closeRide(clip) { if (!clip.parts) return clip; const { me, figure, tick, cut, slow, ...rest } = clip; return rest; }
