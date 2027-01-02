/* Your own ride as a clip (core/clip.js), kept all the time you are on your board, so that it can be saved after the fact and watched from any side. What was drawn is kept, not the inputs, so it does not
   matter which physics it was ridden with, or whether others were there. The input for input copy is core/ride.js.
     reel = createRideReel(); after every tick: reel.tick(game, skating, info); reel.take(info) -> a clip, or null. Reads the game, never changes it. No DOM, no clock.
   Going back in time (core/rewind.js) throws nothing away: undo(n) notes that the last n rows were ridden again, back(mark) that everything since a mark was. The clip then has two cuts, the best take and every try, and openRide() gives either.
   A ride begins where you were put on the street: at the top, off the bus, dropped in. Standing up again after a fall, or a while in a car, is only a cut in it. */
import { TICK_HZ, SLOW_EVERY } from './const.js';
import { packTable, openTable } from './table.js';
import { CLIP_V, SELF, OTHERS, CAR, createAround, putSelf } from './clip.js';
import { WHY, putWhy } from './why.js';

export const RIDE_KEEP = 600 * TICK_HZ, RIDE_LEAST = 5 * TICK_HZ; // the last ten minutes; a ride shorter than RIDE_LEAST gives way to the one before it
const PART = 10 * TICK_HZ, CUT = 5 * 5, AWAY = 60 * 60;                     // rows in a part; metres in one tick, squared, that are a cut, and that are the start of another ride
const M = SELF.length, I = OTHERS.length, C = CAR.length, Y = WHY.length;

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

/* why: what he was asked and what his body did about it is kept as well, and the state at the start of every part and after every cut, from which the inputs ride it again (open/slice.js) */
export function createRideReel({ keep = RIDE_KEEP, why = false } = {}) {
  const around = createAround(), looks = {}; let parts = [], now = null, ride = 0, rides = 0, count = 0, kept = [[0, 0]], turns = [], mended = false, t = 0, game = null, tick = -9, x = 0, z = 0, off = true, any = false, place = '';
  const pack = (q) => ({ first: q.first, ride: q.ride, place: q.place, n: q.n, wide: q.wide, me: packTable(q.me, q.n, M), figure: q.wide ? packTable(q.figure, q.n, q.wide) : null, ...(q.why ? { why: packTable(q.why, q.n, Y), starts: q.starts } : {}), tick: q.tick.slice(0, q.n), cut: q.cut.slice(0, q.n), slow: packAround(q.slow) });
  const close = () => { if (now && now.n) { parts.push(pack(now)); let rows = parts.reduce((n, p) => n + p.n, 0); while (rows > keep) rows -= parts.shift().n; } now = null; };
  const all = () => (now && now.n ? [...parts, pack(now)] : parts), rows = (id) => [...parts, now].reduce((n, p) => n + (p && p.n && p.ride === id ? keeps(p.first, p.first + p.n) : 0), 0);
  /* kept: the rows, counted from the start of the page, that are part of the best take, as stretches [from, to); turns: [row, to] where time was turned back to */
  const keeps = (a, b) => kept.reduce((n, [c, d]) => n + Math.max(0, Math.min(b, d) - Math.max(a, c)), 0);
  /* from here on what is ridden follows the last row that is kept. end: rows so far; whole: is that row where he went back to */
  function turned(end, whole) {
    const to = kept.length ? kept[kept.length - 1][1] : end; kept.push([end, end]); turns.push([end, to]); if (kept.length > 400) kept.shift(); if (turns.length > 400) turns.shift(); mended = whole; off = false; t++;
    const p = parts.find((q) => to - 1 >= q.first && to - 1 < q.first + q.n); if (p) { ride = p.ride; place = p.place; const o = openTable(p.me), i = (to - 1 - p.first) * M; x = o[i + 1]; z = o[i + 3]; } // on in the ride he went back to
  }
  return {
    /// Once, right after every tick. skating: on your own board, not in or on something that drives. where() names the street, asked when a ride begins.
    /// input, thumb: what this tick was ridden with, for `why`.
    tick(g, skating, where = () => '', input = null, thumb = null) {
      if (!skating) { off = true; return; }
      const s = g.mode.body.s, dx = s.x - x, dz = s.z - z, far = dx * dx + dz * dz, cut = off || g !== game || g.tick !== tick + 1 || far > CUT, wide = s.figure ? s.figure.length : 0;
      if (!any || far > AWAY) { close(); ride = ++rides; place = where(); any = true; } else if (now && (now.n === PART || now.wide !== wide)) close();
      game = g; tick = g.tick; x = s.x; z = s.z; off = false; t += cut ? 3 * SLOW_EVERY : 1; // the others are not carried across a cut
      now ||= { first: count, ride, place, n: 0, wide, me: new Float32Array(PART * M), figure: new Float32Array(PART * wide), tick: new Int32Array(PART), cut: new Uint8Array(PART), slow: [], ...(why ? { why: new Float32Array(PART * Y), starts: [] } : {}) };
      if (now.why) { putWhy(g.mode.body, input, thumb, now.why, now.n * Y); if (cut || !now.n) now.starts.push([t, g.mode.body.save()]); }
      putSelf(s, now.me, now.n * M); if (wide) now.figure.set(s.figure, now.n * wide); now.tick[now.n] = t; now.cut[now.n] = !cut ? 0 : mended && far <= CUT ? 2 : 1; now.n++; kept[kept.length - 1][1] = ++count; mended = false; // 2: a cut only for who sees every try
      const ran = (g.tick - 1) % SLOW_EVERY; if (cut) now.slow.push(around(g, t, (ran + 1) / SLOW_EVERY, s, looks)); if (ran === 0) now.slow.push(around(g, t + SLOW_EVERY - 1, 1, s, looks)); // as in core/clip.js
    },
    /// Time was turned back by the last n rows: they were one more try, and what is ridden from here on takes their place.
    undo(n) {
      close(); const end = count; let left = n; while (left > 0 && kept.length) { const q = kept[kept.length - 1], k = Math.min(left, q[1] - q[0]); q[1] -= k; left -= k; if (q[1] === q[0]) kept.pop(); }
      turned(end, !left && n > 0);
    },
    /// The best take as it was n rows ago, for back().
    mark(n = 0) { const q = kept.map((k) => [...k]); let left = n; while (q.length && (left > 0 || q[q.length - 1][1] === q[q.length - 1][0])) { const l = q[q.length - 1], k = Math.min(left, l[1] - l[0]); l[1] -= k; left -= k; if (l[1] === l[0]) q.pop(); } return q; },
    /// Time was turned back to a mark, however long ago that was and whatever has been undone since. One that is no longer kept, or that has nothing before it, begins a new ride.
    back(mark) {
      close(); const to = mark.length ? mark[mark.length - 1][1] : 0; if (!parts.some((q) => to - 1 >= q.first && to - 1 < q.first + q.n)) { any = false; return; }
      kept = mark.map((k) => [...k]); turned(count, true);
    },
    /// Changes when there is something new to save.
    get at() { return t; },
    /// This ride so far, or the last one worth keeping when this one has hardly begun. info: { color, deck, outfit, .. }, plain values, kept with it.
    take(info = {}) {
      let id = ride; while (id > 0 && rows(id) < RIDE_LEAST) id--; const mine = all().filter((p) => p.ride === id), n = rows(id); if (n < RIDE_LEAST) return null;
      let raw = 0; const best = [], back = []; for (const p of mine) { const a = p.first, b = a + p.n, by = raw - a; for (const [c, d] of kept) if (d > a && c < b) { const from = Math.max(a, c) + by, to = Math.min(b, d) + by, q = best[best.length - 1]; if (q && q[1] === from) q[1] = to; else best.push([from, to]); } for (const [c, d] of turns) if (c > a && c <= b) { const w = mine.find((o) => d - 1 >= o.first && d - 1 < o.first + o.n); if (w) back.push([c + by, d - w.first + mine.slice(0, mine.indexOf(w)).reduce((k, o) => k + o.n, 0)]); } raw += p.n; }
      return { v: CLIP_V, own: true, kind: 'skater', place: mine[0].place, ...info, looks: { ...looks }, n, a: 0, b: n - 1, ...(back.length || raw > n ? { raw, best, back } : {}), keys: { me: SELF, it: OTHERS, car: CAR, ...(why ? { why: WHY } : {}) }, parts: mine };
    },
  };
}

/// A saved ride with its rows in place again, to be played by createFilm. Other clips come back as they are. all: every try, with time running backwards between them, where the ride has more than one; else the best take only.
export function openRide(clip, all = false) {
  if (!clip || !clip.parts || clip.me) return clip; const { parts } = clip, n = clip.raw || clip.n, w = clip.keys.me.length, wide = parts[0].wide, even = wide && parts.every((p) => p.wide === wide), asks = clip.keys.why && parts.every((p) => p.why) ? clip.keys.why.length : 0;
  const o = { ...clip, me: new Float32Array(n * w), figure: even ? new Float32Array(n * wide) : null, tick: new Int32Array(n), cut: new Uint8Array(n), slow: [], ...(asks ? { why: new Float32Array(n * asks), starts: parts.flatMap((p) => p.starts) } : {}) }; let at = 0;
  for (const p of parts) { openTable(p.me, o.me, at * w); if (even) openTable(p.figure, o.figure, at * wide); if (asks) openTable(p.why, o.why, at * asks); o.tick.set(p.tick, at); o.cut.set(p.cut, at); openAround(p.slow, o.slow); at += p.n; }
  if (!clip.back) return o; const order = all ? everyTry(clip) : clip.best.map(([a, b]) => ({ a, b })), pick = order.reduce((k, q) => k + q.b - q.a, 0) || 1, me = o.me, figure = o.figure, tick = o.tick, cut = o.cut, fast = all ? new Uint8Array(pick) : null, tries = all ? new Uint16Array(pick) : null, raws = all ? new Int32Array(pick) : null; // raws: which row of the recording it is, for what is undone on the way back
  const m = { ...o, n: pick, me: new Float32Array(pick * w), figure: even ? new Float32Array(pick * wide) : null, tick: new Int32Array(pick), cut: new Uint8Array(pick), ...(asks ? { why: new Float32Array(pick * asks) } : {}), fast, tries, raws, all }; let k = 0;
  const put = (r, how) => { m.me.set(me.subarray(r * w, r * w + w), k * w); if (even) m.figure.set(figure.subarray(r * wide, r * wide + wide), k * wide); if (asks) m.why.set(o.why.subarray(r * asks, r * asks + asks), k * asks); m.tick[k] = tick[r]; m.cut[k] = how; if (raws) raws[k] = r; k++; };
  for (const q of order) { if (q.rows) for (const r of q.rows) { fast[k] = 1; tries[k] = q.of; put(r, 0); } else for (let r = q.a; r < q.b; r++) { if (all) tries[k] = q.of; put(r, k && cut[r] === 1 ? 1 : 0); } } // where he rode on from the very moment he went back to, there is no cut
  const [a, b] = clip.cuts?.[all ? 'all' : 'best'] || (all ? [0, pick - 1] : [clip.a, clip.b]); m.a = Math.min(a, pick - 1); m.b = Math.min(b, pick - 1); return m;
}
/* all rows in the order they were ridden, and at each turn the way back in a second or less. of: which try it is */
function everyTry({ raw, back }) {
  const out = []; let at = 0, of = 1;
  for (const [end, to] of [...back, [raw, -1]]) {
    if (end > at) out.push({ a: at, b: end, of }); at = Math.max(at, end); if (to < 0) break;
    const rows = [], step = Math.max(3, Math.min(20, (end - to) / 45)); for (let r = end - 1; r > to; r -= step) rows.push(Math.round(r)); out.push({ a: 0, b: rows.length, rows, of }); of++;
  }
  return out;
}
/// The same clip as it is stored: without the rows that are in `parts` already. The stretch chosen in each of its two cuts stays with it.
export function closeRide(clip) {
  if (!clip.parts) return clip; const { me, figure, tick, cut, slow, fast, tries, raws, all, why, starts, ...rest } = clip; if (!rest.back || !me) return rest;
  rest.cuts = { ...rest.cuts, [all ? 'all' : 'best']: [clip.a, clip.b] }; rest.n = rest.best.reduce((k, [a, b]) => k + b - a, 0); [rest.a, rest.b] = rest.cuts.best || [0, rest.n - 1]; return rest;
}
