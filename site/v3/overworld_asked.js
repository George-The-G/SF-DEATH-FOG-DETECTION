/* Roads that somebody asks for: what is sent, and how alike two roads are. No page and no server needed.
   A list of roads travels inside the link itself (after the #, which browsers never send to a server) or as a small file, so nothing has to be hosted for it.
   Whoever sends one is a stranger: read() takes only what it knows, cuts it to size, and gives plain numbers and plain text. The page still escapes the text. */

export const MOST_ROADS = 40, MOST_POINTS = 12, MOST_STOPS = 6; // points and stops: what tools/tracks takes for a road (validate_waypoints, levels.MOST)
const MOST_BYTES = 300000, MOST_LINE = 4000;

// @sec: measuring
export const metres = (a, b) => Math.hypot((a[1] - b[1]) * 111320 * Math.cos((a[0] + b[0]) / 2 * Math.PI / 180), (a[0] - b[0]) * 110574);
/// A line with the metres down it at each point: [[lat, lon, 0, metres], ..], as onLine() of overworld_level.js takes it.
export function measured(line) { let s = 0; return line.map((p, i) => [p[0], p[1], 0, s += i ? metres(line[i - 1], p) : 0]); }
/// The compass direction from a to b, 0 to 359.
export const heading = (a, b) => Math.round((Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI + 360) % 360) % 360;
/// Google's own address for Street View at a place, looking along the road. It needs no key; the picture opens at Google and nothing of it comes here.
export const streetView = ([la, lo], deg = null) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${la.toFixed(6)}%2C${lo.toFixed(6)}${deg === null ? '' : `&heading=${deg}`}`;

/// The same line with fewer points, nowhere more than `off` metres away from it.
export function thinned(line, off = 8) {
  if (line.length < 3) return line.slice(); const keep = new Set([0, line.length - 1]), todo = [[0, line.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(); let far = off, at = -1;
    for (let i = a + 1; i < b; i++) { const d = away(line[i], line[a], line[b]).off; if (d > far) { far = d; at = i; } }
    if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return line.filter((_, i) => keep.has(i));
}
/// How far p is from the piece of road between a and b, and how far along it (0 to 1).
function away(p, a, b) {
  const kx = 111320 * Math.cos(p[0] * Math.PI / 180), ky = 110574, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, x = (p[1] - a[1]) * kx, y = (p[0] - a[0]) * ky, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.min(1, Math.max(0, (x * dx + y * dy) / l2)) : 0; return { off: Math.hypot(x - dx * t, y - dy * t), t };
}

// @sec: the line as text (the well known polyline format, five decimals)
export function lineText(line) {
  let out = '', was = [0, 0];
  for (const p of line) for (const k of [0, 1]) { const n = Math.round(p[k] * 1e5); let v = n - was[k]; was[k] = n; v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { out += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); }
  return out;
}
export function textLine(text) {
  const out = [], at = [0, 0]; let i = 0;
  while (i < text.length && out.length < MOST_LINE) {
    for (const k of [0, 1]) { let v = 0, shift = 0, c; do { c = text.charCodeAt(i++) - 63; if (!(c >= 0 && c < 64) || shift > 30) return []; v |= (c & 31) << shift; shift += 5; } while (c >= 32); at[k] += v & 1 ? ~(v >> 1) : v >> 1; }
    const p = [at[0] / 1e5, at[1] / 1e5]; if (!onEarth(p)) return []; out.push(p);
  }
  return out;
}

// @sec: a list of roads. { by, note, roads: [{ name, note, points: [{ at: [lat, lon], name, stop, way }], line: [[lat, lon], ..], length, drop }] }
/* points: from the top to the bottom. Of those between, stop: a checkpoint; way: the road was asked to go through here. */
const onEarth = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 85 && Math.abs(p[1]) <= 180;
/// Text of a stranger on one line: nothing that steers a page, a file or the direction of writing.
export const plain = (v, most) => [...String(typeof v === 'string' ? v : '').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()].slice(0, most).join('').trim();
const whole = (v, most) => (Number.isFinite(v) ? Math.round(Math.min(most, Math.max(-most, v))) : 0);

/// What goes into the link: short names, so that it stays short.
const small = (list) => ({ v: 1, b: list.by || '', n: list.note || '', r: list.roads.map((r) => ({ n: r.name, o: r.note || '', p: r.points.map((q) => [+q.at[0].toFixed(5), +q.at[1].toFixed(5), (q.stop ? 1 : 0) | (q.way ? 2 : 0), q.name || '']), l: lineText(thinned(r.line || [])), m: Math.round(r.length || 0), d: Math.round(r.drop || 0) })) });
/// What somebody sent, checked. Throws, in words for the page, when it is no list of roads.
export function read(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.r)) throw new Error('This is not a list of roads.');
  if (raw.v !== 1) throw new Error('This list was made by a newer version of the page. Reload this page first.');
  const roads = [];
  for (const r of raw.r.slice(0, MOST_ROADS)) {
    const pts = (Array.isArray(r?.p) ? r.p : []).filter(onEarth).map((p, i, all) => ({ at: [Number(p[0]), Number(p[1])], name: plain(p[3], 60), stop: i > 0 && i < all.length - 1 && !!(p[2] & 1), way: i > 0 && i < all.length - 1 && !!(p[2] & 2) }));
    if (pts.length < 2) continue;
    let stops = 0; const mid = pts.slice(1, -1).filter((q) => (q.stop || q.way) && (!q.stop || ++stops <= MOST_STOPS)).slice(0, MOST_POINTS - 2);
    roads.push({ name: plain(r.n, 80) || 'Road without a name', note: plain(r.o, 400), points: [pts[0], ...mid, pts.at(-1)], line: textLine(typeof r.l === 'string' ? r.l : ''), length: Math.max(0, whole(r.m, 1e6)), drop: whole(r.d, 1e4) });
  }
  if (!roads.length) throw new Error('There is no road in this list.');
  return { by: plain(raw.b, 60), note: plain(raw.n, 600), roads };
}

const b64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
/** All bytes that come out of a stream, but never more than a list can be: a small link may unfold to gigabytes. */
async function drained(stream) {
  const parts = [], from = stream.getReader(); let n = 0;
  for (;;) { const { done, value } = await from.read(); if (done) break; n += value.length; if (n > MOST_BYTES) { from.cancel().catch(() => {}); throw new Error('This list is too large.'); } parts.push(value); }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}
const through = (bytes, by) => drained(new Blob([bytes]).stream().pipeThrough(by));
/// The list as the text after the # of a link. z: made small; j: by browsers that cannot do that.
export async function pack(list) {
  const bytes = new TextEncoder().encode(JSON.stringify(small(list)));
  try { return `z${b64(await through(bytes, new CompressionStream('deflate-raw')))}`; } catch { return `j${b64(bytes)}`; }
}
/// The other way round. Throws when it cannot be read.
export async function unpack(text) {
  let raw; if (text.length > MOST_BYTES * 2) throw new Error('This list is too large.');
  try { let bytes = unb64(text.slice(1)); if (text[0] === 'z') bytes = await through(bytes, new DecompressionStream('deflate-raw')); else if (text[0] !== 'j') throw new Error('?'); raw = JSON.parse(new TextDecoder().decode(bytes)); }
  catch (e) { throw new Error(/too large/.test(e.message) ? e.message : 'This link is not complete. Ask for it again, or for the file.'); }
  return read(raw);
}
/// The list as a file, which is the same list, readable.
export const fileText = (list) => JSON.stringify(small(list));
/// Every list in what was pasted or opened: whole messages with links in them, or the text of a file. -> { lists, bad: why some could not be read }
export async function findLists(text) {
  const lists = [], bad = []; let raw = null; try { raw = JSON.parse(text); } catch { /* no file, so a message */ }
  if (raw && typeof raw === 'object') { try { lists.push(read(raw)); } catch (e) { bad.push(e.message); } return { lists, bad }; }
  for (const code of new Set([...text.matchAll(/#r=([zj][\w-]+)/g)].map((m) => m[1]))) try { lists.push(await unpack(code)); } catch (e) { bad.push(e.message); }
  if (!lists.length && !bad.length) bad.push('There is no list of roads in this.');
  return { lists, bad };
}

// @sec: is it a road we have?
const STEP = 20, NEAR = 30, LEAST = 150, BESIDE = 500; // metres: between the places compared; what counts as the same road; the shortest stretch that counts, so that a crossing is none; how near is next to it
const boxOf = (line) => line.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [90, 180, -90, -180]);
function every(line, step) {
  const out = []; let left = 0;
  for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]], L = metres(a, b); for (; left < L; left += step) out.push([a[0] + (b[0] - a[0]) * left / L, a[1] + (b[1] - a[1]) * left / L]); left -= L; }
  out.push(line.at(-1)); return out;
}
function nearest(p, line) { let best = { off: Infinity, s: 0 }; for (let i = 1; i < line.length; i++) { const q = away(p, line[i - 1], line[i]); if (q.off < best.off) best = { off: q.off, s: line[i - 1][3] + (line[i][3] - line[i - 1][3]) * q.t }; } return best; }
/// The share of road a that lies on road b, in stretches long enough to be the same road, those stretches, whether they go the same way, and the smallest distance between the two.
function share(a, b, near) {
  const pts = every(a, STEP), on = measured(b); let gap = Infinity, run = [], along = 0; const stretches = [];
  const close = () => { if ((run.length - 1) * STEP >= LEAST || run.length === pts.length) { stretches.push(run.map((q) => q.p)); along += run.at(-1).s - run[0].s; } run = []; };
  for (const p of pts) { const q = nearest(p, on); gap = Math.min(gap, q.off); if (q.off <= near) run.push({ p, s: q.s }); else if (run.length) close(); }
  if (run.length) close();
  return { of: stretches.reduce((n, r) => n + r.length, 0) / pts.length, stretches, same: along >= 0, gap };
}
const RANK = ['same', 'part', 'longer', 'shares', 'near', 'new'];
/// How a road that is asked for (a) lies to one that is there (b), both [[lat, lon], ..] from top to bottom:
/// { kind, metres they share, stretches: [[[lat, lon], ..], ..] of a on b, up: b goes the other way }. kind: same, part (a is a piece of b), longer (b is a piece of a), shares, near (they do not share a road, but are next to each other), new.
export function alike(a, b, near = NEAR) {
  const none = { kind: 'new', metres: 0, stretches: [], up: false }; if (!(a?.length > 1) || !(b?.length > 1)) return none;
  const [p, q] = [boxOf(a), boxOf(b)], lat = BESIDE / 110574, lon = BESIDE / (111320 * Math.cos(p[0] * Math.PI / 180)); if (p[0] - lat > q[2] || q[0] - lat > p[2] || p[1] - lon > q[3] || q[1] - lon > p[3]) return none;
  const ab = share(a, b, near), ba = share(b, a, near), long = measured(a).at(-1)[3], m = Math.round(ab.of * long); if (!ab.stretches.length) return { ...none, kind: ab.gap <= BESIDE ? 'near' : 'new' };
  const inside = (of) => of >= 0.9, kind = inside(ab.of) && inside(ba.of) ? 'same' : inside(ab.of) ? 'part' : inside(ba.of) ? 'longer' : 'shares';
  return { kind, metres: m, stretches: ab.stretches, up: !ab.same };
}
/// The road most like it, of those there are: { ...alike(), of: the one it is like } or null when it is new. roads: [{ line, .. }]; of two alike the first.
export function likest(line, roads, near = NEAR) {
  let best = null; for (const of of roads) { const q = alike(line, of.line, near); if (q.kind !== 'new' && (!best || RANK.indexOf(q.kind) < RANK.indexOf(best.kind) || (q.kind === best.kind && q.metres > best.metres))) best = { ...q, of }; }
  return best;
}
