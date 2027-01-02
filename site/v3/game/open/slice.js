/* A few seconds cut out of your own saved ride, as one small file to look into on the form check page (spikes/playgrounds/form): how he was drawn, what he was asked, what his body did about it, and what it takes to ride it again.
     const q = sliceOf(clip, { row, size, physics }); saveFile(q.name, JSON.stringify(q))      clip: opened (core/reel.js openRide), ridden with `why`; the stretch a to b of it, or when that is long, AROUND either side of `row`; never across a cut
     const s = openSlice(JSON.parse(text)): { me, figure, why, keys, n, first, .. }   rows as in a clip; those before `first` only let his body settle before it is shown
     again: { start, log, skip }: body.load(start), then every input of createInputLog(log.runs, log.minds); after the first `skip` of them the stretch begins. It comes out the same only with the same physics on the same road.
   It holds where he rode, so it goes to nobody by itself. No DOM. */
import { TICK_HZ } from '../core/const.js';
import { packTable, openTable } from '../core/table.js';
import { createInputLog, cleanInput, MIND } from '../core/inputlog.js';

export const SLICE_V = 1, SLICE_MOST = 10 * TICK_HZ, SLICE_LEAST = TICK_HZ / 2, AROUND = 4 * TICK_HZ;
const SETTLE = TICK_HZ, ARRAYS = { lo: Float64Array, step: Float64Array, how: Uint8Array, small: Uint16Array, full: Float32Array };

// @sec: numbers as text
const text = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const back = (s, T) => { const q = atob(s), b = new Uint8Array(q.length); for (let i = 0; i < q.length; i++) b[i] = q.charCodeAt(i); return new T(b.buffer); };
const put = (rows, n, w) => { const t = packTable(rows, n, w), o = { n, w }; for (const k in ARRAYS) o[k] = text(t[k]); return o; };
const take = (o) => { const t = { n: o.n, w: o.w }; for (const k in ARRAYS) t[k] = back(o[k], ARRAYS[k]); return openTable(t); };

// @sec: cutting it out
/// Can a slice be cut from this clip at all? Rides from before `why` can't say what was asked.
export const sliceable = (clip) => !!(clip && clip.own && clip.why && clip.figure);
/* the input of a row, as the game got it */
function inputOf(clip, row) {
  const K = clip.keys.why, at = row * K.length, v = (k) => clip.why[at + K.indexOf(k)], i = { steer: v('steer') || 0, thr: v('thr') || 0, btn: v('btn') || 0 }, mind = {}; let any = false;
  for (const [k] of MIND) { const q = v(k); if (q === q && q !== undefined) { mind[k] = q; any = true; } } if (any) i.intent = mind; return cleanInput(i);
}
export function sliceOf(clip, { row = clip.a, size = null, physics = 0, made = new Date() } = {}) {
  if (!sliceable(clip)) return null; const whole = (i) => !clip.cut[i] && !clip.fast?.[i] && !clip.fast?.[i - 1]; // where he went back in time and rode on from there, the state was the same, so that is no cut
  const mid = Math.round(Math.max(clip.a, Math.min(clip.b, row))), short = clip.b - clip.a < SLICE_MOST, lo = short ? clip.a : Math.max(clip.a, mid - AROUND), hi = short ? clip.b : Math.min(clip.b, mid + AROUND);
  let a = mid, b = mid; while (a > lo && whole(a)) a--; while (b < hi && whole(b + 1)) b++; if (b - a < SLICE_LEAST) return null;
  let w = a; while (w > 0 && a - w < SETTLE && whole(w)) w--;
  const n = b - w + 1, K = clip.keys, table = (rows, wide) => put(rows.slice(w * wide, (b + 1) * wide), n, wide), { style = null, kit = null } = clip.outfit || {};
  const out = { slice: SLICE_V, made: made.toISOString(), place: clip.place || '', world: clip.world || '', page: clip.page || '', physics, size, outfit: { style, kit }, at: [clip.tick[a], clip.n > 1 ? Math.round((1000 * a) / (clip.n - 1)) / 1000 : 0], n, first: a - w, keys: { me: K.me, why: K.why }, me: table(clip.me, K.me.length), figure: table(clip.figure, clip.figure.length / clip.n), why: table(clip.why, K.why.length) };
  /* the newest kept state before the stretch with every row since in its place */
  let s = a; const starts = new Map(clip.starts || []); while (s > 0 && !starts.has(clip.tick[s]) && whole(s)) s--;
  if (starts.has(clip.tick[s])) { const log = createInputLog(); for (let i = s + 1; i <= b; i++) log.push(inputOf(clip, i)); out.again = { start: text(Float64Array.from(starts.get(clip.tick[s]))), log: { runs: log.runs, minds: log.minds }, skip: a - s }; }
  out.name = `death-fog-slice-${out.made.slice(0, 19).replace(/[:T]/g, '-')}.json`; return out;
}

// @sec: opening it
export function openSlice(q) {
  if (!q || q.slice !== SLICE_V || !q.me || !q.figure || !q.why) return null;
  const again = q.again && { ...q.again, start: back(q.again.start, Float64Array) }; return { ...q, me: take(q.me), figure: take(q.figure), why: take(q.why), wide: q.figure.w, again };
}
