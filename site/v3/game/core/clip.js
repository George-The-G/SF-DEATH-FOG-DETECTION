/* A clip: what was seen while filming, kept as it was drawn, so it can be watched again from another camera.
   The filmer and the filmed skater are kept on every tick, everybody and every car around them ten times a second. The poses are kept, not the inputs: a clip can be
   scrubbed both ways, works online too, and plays the same after the physics changes. The ride itself, input for input, is core/ride.js.
     reel = createReel(); after every tick: const clip = reel.tick(game, look) || null; reel.stop() when the game goes away. Reads the game, never changes it.
     film = createFilm(clip); film.at(row) -> the people and cars at that point. A body with `figure`, a list of plain numbers only its own drawing understands, has it kept too: createFilm(clip, dress) hands it back to dress(me).
   Friends (net/client.js) come with a figure and a look, and get theirs back through wear(friend). Your own ride is a clip too (core/reel.js): own is true, and who is filmed is `me`. No DOM, no three.js, no clock. */
import { TICK_HZ, SLOW_EVERY } from './const.js';

export const CLIP_V = 1, KEEP = 120 * TICK_HZ, LEAST = 3 * TICK_HZ, BEST = 20 * TICK_HZ; // the last two minutes are kept; anything shorter than LEAST is thrown away; a long take opens trimmed to its best BEST
const PART = 10 * TICK_HZ, AROUND = 130, MOST_SKATERS = 16, MOST_CARS = 36, PEER = 2e6, PACK = 4e6, LEVELS = 4; // rows in a part; who is near enough to be seen (m), and how many of them; LEVELS: further apart than this (m) is another level, such as a bridge, not other ground

/* what the drawing reads (render/entities.js, rig.js, walk.js, ragdoll.js); tests_js/game/clip.test.mjs checks that nothing is missing. SELF is only known of the player's own body */
export const OTHERS = ['id', 'x', 'y', 'z', 'h', 'yaw', 'slide', 'speed', 'vx', 'vz', 'air', 'vAir', 'state', 'lean', 'pitch', 'kick', 'kickF', 'tuck', 'crouch', 'low', 'sit', 'trick', 'flip', 'popped', 'grab', 'chargeLvl', 'burst', 'gesture', 'bal', 'wobble',
  'stance', 'color', 'pants', 'hat', 'skin', 'deck', 'tall', 'move', 'act', 'rise', 'npc', 'fakie', 'light', 'rawSlide'];
export const SELF = [...OTHERS, 'sh', 'shV', 'turned', 'dab', 'holdT', 'style', 'slideV', 'aim', 'wt', 'press', 'hung', 'gvy', 'downT', 'creep', 'thrown', 'spun', 'spin', 'spinV', 'pow', 'peak', 'letGo', 'foot', 'brace', 'airbrake', 'carve', 'braking', 'held', 'more'];
export const CAR = ['id', 'x', 'y', 'z', 'h', 'speed', 'kind', 'braking', 'held'];
const SMOOTH = new Set(['x', 'y', 'z', 'air', 'lean', 'pitch', 'speed', 'vx', 'vz', 'vAir', 'crouch', 'tuck', 'carve', 'sh', 'low', 'sit', 'wt']), ANGLES = new Set(['h', 'yaw']), PHASES = new Set(['slide', 'spin', 'flip', 'kick']); // phases restart: a big step is not motion
const FLAGS = new Set(['popped', 'braking', 'held', 'spun', 'letGo', 'hung', 'more', 'rawSlide']), MOVES = ['walk', 'wait', 'wave'], TAU = 6.283185307179586;

const apart = (x, z) => x * x + z * z; // squared
const code = (k, v) => (k === 'move' ? (v ? Math.max(0, MOVES.indexOf(v)) : NaN) : v === undefined || v === null ? NaN : +v);
const plain = (k, v) => (v !== v ? undefined : k === 'move' ? MOVES[v] : FLAGS.has(k) ? v !== 0 : v);
function put(keys, o, to, at) { for (let i = 0; i < keys.length; i++) to[at + i] = code(keys[i], o[keys[i]]); }
/* the row at `a`, moved toward the row at `b` by f. b < 0: nothing to move to */
function get(keys, from, a, to, b, f, out) {
  const far = b >= 0 && apart(to[b + 1] - from[a + 1], to[b + 3] - from[a + 3]) > 36; // put somewhere else (x and z are 1 and 3 in every list)
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i], v = from[a + i]; let r = v;
    if (b >= 0 && !far) {
      const w = to[b + i];
      if (SMOOTH.has(k)) r = w === w && v === v ? v + (w - v) * f : w;
      else if (ANGLES.has(k)) { let d = w - v; d -= TAU * Math.round(d / TAU); r = v + d * f; } else if (PHASES.has(k)) r = Math.abs(w - v) < 0.6 ? v + (w - v) * f : w;
      else r = w;
    }
    out[k] = plain(k, r);
  }
  return out;
}

export const putSelf = (s, to, at) => put(SELF, s, to, at);
/// The row of SELF at `a`, moved toward the one at `b` by f (b < 0: nothing to move to), on out.
export const readSelf = (from, a, b, f, out) => get(SELF, from, a, from, b, f, out);

/* the nearest of a kind, as rows. Nothing is made anew for those that are too far or too many, because this runs ten times a second */
function bag(keys, most) {
  const w = keys.length, rows = []; let n = 0;
  return { clear() { n = 0; }, add(d, o, id) { const q = rows[n] || (rows[n] = { d: 0, v: new Float32Array(w) }); n++; q.d = d; put(keys, o, q.v, 0); if (id !== undefined) q.v[0] = id; },
    take() { const near = rows.slice(0, n).sort((a, b) => a.d - b.d).slice(0, most), out = new Float32Array(near.length * w); near.forEach((q, k) => out.set(q.v, k * w)); return out; } };
}
/** around(game, t, alpha, me, looks): everybody near `me` as they will be at tick t: { t, s: skaters, c: cars, p: the figures of friends with their id in front, pw: numbers in a row of p }. What friends wear goes into looks, by id. */
export function createAround() {
  const v = {}, ids = [], peers = [], S = bag(OTHERS, MOST_SKATERS), C = bag(CAR, MOST_CARS);
  return (g, t, alpha, me, looks = {}) => {
    const P = g.parts, near = (b, o, id) => { const d = apart(o.x - me.x, o.z - me.z); if (d >= AROUND * AROUND) return false; b.add(d, o, id); return true; }, seen = (from, i) => { v.id = undefined; from.view(i, alpha, v); return v; }, figures = []; S.clear(); C.clear();
    P.npc.near(me.x, me.z, AROUND, ids); for (const i of ids) { seen(P.npc, i); if (!v.hidden) near(S, v, v.id ?? i); }
    if (P.crowd) { P.crowd.near(me.x, me.z, AROUND, ids); for (const i of ids) { seen(P.crowd, i); if (!v.hidden) near(S, v, v.id ?? i); } }
    (g.mode.actors || []).forEach((o, i) => { if (!o.kind || o.kind === 'skater') near(S, o, PACK + i); });
    P.net.peers(t, peers); for (const o of peers) { if (o.kind && o.kind !== 'skater') continue; const id = o.id || PEER; if (!near(S, o, id)) continue; if (o.look) looks[id] = o.look; if (o.figure) figures.push([id, o.figure]); }
    P.traffic.near(me.x, me.z, AROUND, ids); for (const i of ids) { seen(P.traffic, i); near(C, v, v.id ?? i); }
    const out = { t, s: S.take(), c: C.take() }; if (figures.length) { const w = out.pw = 1 + figures[0][1].length; out.p = new Float32Array(figures.length * w); figures.forEach(([id, f], k) => { out.p[k * w] = id; out.p.set(f, k * w + 1); }); }
    return out;
  };
}

export function createReel({ keep = KEEP } = {}) {
  let parts = [], slow = [], look = null, looks = {}, last = -9, who, fresh = true; const it = {}, near = createAround(), around = (g, t, alpha, me) => slow.push(near(g, t, alpha, me, looks));
  const rows = () => parts.reduce((n, p) => n + p.n, 0);
  function done() {
    const n = rows(), ps = parts, sl = slow, how = { ...look, looks }; parts = []; slow = []; look = null; looks = {}; last = -9; fresh = true; if (n < LEAST) return null;
    const join = (k, T, w) => { const o = new T(n * w); let at = 0; for (const p of ps) { o.set(p[k].subarray(0, p.n * w), at); at += p.n * w; } return o; };
    const tick = join('tick', Int32Array, 1), clip = { v: CLIP_V, ...how, n, tick, worth: join('worth', Uint8Array, 1), cut: join('cut', Uint8Array, 1), me: join('me', Float32Array, SELF.length), it: join('it', Float32Array, OTHERS.length), keys: { me: SELF, it: OTHERS, car: CAR }, slow: sl.filter((q) => q.t >= tick[0] - SLOW_EVERY) };
    if (ps.every((p) => p.figure)) clip.figure = join('figure', Float32Array, ps[0].figure.length / PART); [clip.a, clip.b] = bestOf(clip); return clip;
  }
  return {
    get on() { return rows() > 0; },
    /// Once, right after every tick. f is what films: the mode, unless the page knows better (match.camera in open/match.js). info(it) is asked once, when a take begins, with who is filmed: { mode, kind, color, deck, place, outfit (open/me.js), .. }, plain values. Gives the clip when the filming has just ended, otherwise null.
    tick(g, info, f = g.mode.film || g.mode) {
      if (!f.filming) return parts.length ? done() : null;
      const t = g.tick, ran = (t - 1) % SLOW_EVERY, alpha = (ran + 1) / SLOW_EVERY; if (!f.subject(it, alpha)) return null;
      if (!look) look = info(it); const me = g.mode.body.s, cut = t !== last + 1 || it.id !== who; last = t; who = it.id; // another skater in the picture is a cut too
      let p = parts[parts.length - 1]; if (!p || p.n === PART) { parts.push(p = { n: 0, tick: new Int32Array(PART), worth: new Uint8Array(PART), cut: new Uint8Array(PART), me: new Float32Array(PART * SELF.length), it: new Float32Array(PART * OTHERS.length), figure: me.figure ? new Float32Array(PART * me.figure.length) : null }); if (rows() > keep - PART) { parts.shift(); const from = parts[0].tick[0]; while (slow.length && slow[0].t < from - SLOW_EVERY) slow.shift(); } }
      p.tick[p.n] = t; p.worth[p.n] = f.worth; p.cut[p.n] = cut || fresh ? 1 : 0; put(SELF, me, p.me, p.n * SELF.length); if (p.figure && me.figure) p.figure.set(me.figure, p.n * me.figure.length); put(OTHERS, it, p.it, p.n * OTHERS.length); p.n++; fresh = false;
      if (cut) around(g, t, alpha, me); if (ran === 0) around(g, t + SLOW_EVERY - 1, 1, me); // traffic and the crowd have just stepped, and get there on the sixth tick from now
      return null;
    },
    /// The game is going away: what was filmed so far.
    stop: () => (parts.length ? done() : null),
  };
}

/// The rows [first, last] worth showing first: all of a short take, the best stretch of a long one.
export function bestOf(clip, len = BEST) {
  if (clip.n <= len * 1.5) return [0, clip.n - 1]; let sum = 0, best = -1, at = 0;
  for (let i = 0; i < clip.n; i++) { sum += clip.worth[i]; if (i >= len) sum -= clip.worth[i - len]; if (i >= len - 1 && sum > best) { best = sum; at = i - len + 1; } }
  return [at, at + len - 1];
}

/// How far east (x) and south (z) a clip has to be moved to lie where it was made. Positions count from a level's zero point, the corner of its land (x0, y0 in meta.json), which moves when a rebuild gives the level
/// more or less land. A clip names its zero point; one from before they did was made with the first the level had, which the generator keeps as first_zero once it has moved (tools/tracks/build_track.py).
export function movedBy(clip, meta) {
  if (!meta || !Number.isFinite(meta.x0) || !Number.isFinite(meta.y0)) return [0, 0];
  const [x, y] = clip.zero || meta.first_zero || [meta.x0, meta.y0]; return [x - meta.x0, meta.y0 - y];
}

/// Plays a clip: at(row) with a fraction for the time between two ticks. Everything it gives is reused by the next call. dress(me, style) and wear(friend) put a figure back on. floor(x, z): the height of the ground here, for a clip made on other ground. by: how far to move it (movedBy).
export function createFilm(clip, dress = null, wear = null, floor = null, by = [0, 0]) {
  const { style: moves = null, ...worn } = clip.outfit || {}; // his way of moving is no field of the body: style there is the kind of slide
  const W = clip.figure && dress ? clip.figure.length / clip.n : 0, figure = W ? new Float32Array(W) : null, own = !!clip.own;
  const K = clip.keys, M = K.me.length, I = K.it.length, C = K.car.length, me = {}, it = {}, pool = [], cars = [], friends = new Map(), now = { me, it: own ? me : it, skaters: [], cars: [], scene: 0, tick: 0 };
  const scene = new Uint16Array(clip.n); for (let i = 0, s = 0; i < clip.n; i++) { if (i && clip.cut[i]) s++; scene[i] = s; }
  const find = (row, w, list, id) => { for (let k = 0; k < list.length; k += w) if (list[k] === id) return k; return -1; };
  const mix = (from, a, to, b, f, out) => { for (let k = 0; k < out.length; k++) { const v = from[a + k], w = b < 0 ? v : to[b + k]; out[k] = Math.abs(w - v) < 0.6 ? v + (w - v) * f : f < 0.5 ? v : w; } return out; };
  /* the figure and clothes of a friend: o as read from the clip, a and b what was around before and after */
  function friend(o, a, b, u) {
    const look = clip.looks?.[o.id]; if (!wear || !look) return o; const k = a && a.p ? find(0, a.pw, a.p, o.id) : -1, key = `${o.id} ${k < 0}`; let q = friends.get(key); if (!q) friends.set(key, q = { figure: k < 0 ? null : new Float32Array(a.pw - 1) }); // someone without a figure never gets one who had it
    const f = q.figure; Object.assign(q, o); q.figure = f; q.look = look; q.kind = 'skater'; if (f) { const j = b && b.p && b.pw === a.pw ? find(0, b.pw, b.p, o.id) : -1; mix(a.p, k + 1, b && b.p, j < 0 ? -1 : j + 1, u, f); } wear(q); return q;
  }
  const S = own ? { keys: K.me, rows: clip.me, w: M } : { keys: K.it, rows: clip.it, w: I }, at4 = ['x', 'y', 'z', 'h'].map((k) => S.keys.indexOf(k));
  const stand = (o) => { o.x += by[0]; o.z += by[1]; if (floor) { const y = floor(o.x, o.z); if (Math.abs(y - o.y) < LEVELS) o.y = y; } return o; };
  return {
    n: clip.n, seconds: clip.n / TICK_HZ, own, scene: (row) => scene[Math.max(0, Math.min(clip.n - 1, Math.floor(row)))],
    /// Only where whoever the clip is of was, for a camera that follows their way: x, y, z, h put on out.
    where(row, out) {
      const p = Math.max(0, Math.min(clip.n - 1, row)), i = Math.floor(p), f = p - i, a = i * S.w, b = i + 1 < clip.n && !clip.cut[i + 1] ? a + S.w : a, q = (k) => S.rows[a + at4[k]] + (S.rows[b + at4[k]] - S.rows[a + at4[k]]) * f;
      out.x = q(0); out.y = q(1); out.z = q(2); out.h = S.rows[a + at4[3]]; return stand(out);
    },
    at(row) {
      const p = Math.max(0, Math.min(clip.n - 1, row)), i = Math.floor(p), j = i + 1 < clip.n && !clip.cut[i + 1] ? i + 1 : -1, f = p - i;
      get(K.me, clip.me, i * M, clip.me, j < 0 ? -1 : j * M, f, me); if (!own) get(K.it, clip.it, i * I, clip.it, j < 0 ? -1 : j * I, f, it); stand(me); if (!own) stand(it);
      Object.assign(me, worn); me.kind = clip.kind; me.color = clip.color; me.deck = clip.deck; me.id = 'filmer';
      if (W) { me.figure = mix(clip.figure, i * W, clip.figure, j < 0 ? -1 : j * W, f, figure); dress(me, moves); }
      const t = clip.tick[i] + (j < 0 ? 0 : f); let lo = 0, hi = clip.slow.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (clip.slow[m].t <= t) lo = m; else hi = m - 1; }
      const a = clip.slow[lo], b = clip.slow[lo + 1], on = b && b.t - a.t <= SLOW_EVERY && b.t > a.t, u = on ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0; now.skaters.length = now.cars.length = 0; if (!own) now.it = friend(it, a, on ? b : null, u);
      if (a) {
        for (let k = 0, n = 0; k < a.s.length; k += I) { if (!own && a.s[k] === it.id) continue; const q = pool[n] || (pool[n] = {}); n++; now.skaters.push(friend(stand(get(K.it, a.s, k, on ? b.s : a.s, on ? find(0, I, b.s, a.s[k]) : -1, u, q)), a, on ? b : null, u)); }
        for (let k = 0; k < a.c.length; k += C) { const q = cars[now.cars.length] || (cars[now.cars.length] = {}); now.cars.push(stand(get(K.car, a.c, k, on ? b.c : a.c, on ? find(0, C, b.c, a.c[k]) : -1, u, q))); }
      }
      now.scene = scene[i]; now.tick = t; return now;
    },
  };
}
