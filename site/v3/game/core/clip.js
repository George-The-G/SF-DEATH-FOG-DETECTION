/* A clip: what was seen while filming, kept as it was drawn, so it can be watched again from another camera.
   The filmer and the filmed skater are kept on every tick, everybody and every car around them ten times a second. The poses are kept, not the inputs: a clip can be
   scrubbed both ways, works online too, and plays the same after the physics changes. The ride itself, input for input, is core/ride.js.
     reel = createReel(); after every tick: const clip = reel.tick(game, look) || null; reel.stop() when the game goes away. Reads the game, never changes it.
     film = createFilm(clip); film.at(row) -> the people and cars at that point. A body with `figure`, a list of plain numbers only its own drawing understands, has it kept too: createFilm(clip, dress) hands it back to dress(me). No DOM, no three.js, no clock. */
import { TICK_HZ, SLOW_EVERY } from './const.js';

export const CLIP_V = 1, KEEP = 120 * TICK_HZ, LEAST = 3 * TICK_HZ, BEST = 20 * TICK_HZ; // the last two minutes are kept; anything shorter than LEAST is thrown away; a long take opens trimmed to its best BEST
const PART = 10 * TICK_HZ, AROUND = 130, MOST_SKATERS = 16, MOST_CARS = 36, PEER = 2e6; // rows in a part; who is near enough to be seen (m), and how many of them

/* what the drawing reads (render/entities.js, rig.js, walk.js, ragdoll.js); tests_js/game/clip.test.mjs checks that nothing is missing. SELF is only known of the player's own body */
export const OTHERS = ['id', 'x', 'y', 'z', 'h', 'yaw', 'slide', 'speed', 'vx', 'vz', 'air', 'vAir', 'state', 'lean', 'pitch', 'kick', 'kickF', 'tuck', 'crouch', 'low', 'sit', 'trick', 'flip', 'popped', 'grab', 'chargeLvl', 'burst', 'gesture', 'bal', 'wobble',
  'stance', 'color', 'pants', 'hat', 'skin', 'deck', 'tall', 'move', 'act', 'rise', 'npc', 'fakie'];
export const SELF = [...OTHERS, 'sh', 'shV', 'turned', 'dab', 'holdT', 'style', 'slideV', 'aim', 'wt', 'press', 'light', 'hung', 'gvy', 'downT', 'creep', 'thrown', 'spun', 'spin', 'spinV', 'pow', 'peak', 'letGo', 'foot', 'brace', 'airbrake', 'carve', 'braking', 'held', 'more'];
export const CAR = ['id', 'x', 'y', 'z', 'h', 'speed', 'kind', 'braking', 'held'];
const SMOOTH = new Set(['x', 'y', 'z', 'air', 'lean', 'pitch', 'speed', 'vx', 'vz', 'vAir', 'crouch', 'tuck', 'carve', 'sh', 'low', 'sit', 'wt']), ANGLES = new Set(['h', 'yaw']), PHASES = new Set(['slide', 'spin', 'flip', 'kick']); // phases restart: a big step is not motion
const FLAGS = new Set(['popped', 'braking', 'held', 'spun', 'letGo', 'hung', 'more']), MOVES = ['walk', 'wait', 'wave'], TAU = 6.283185307179586;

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

export function createReel({ keep = KEEP } = {}) {
  let parts = [], slow = [], look = null, last = -9, fresh = true; const v = {}, it = {}, ids = [], peers = [];
  const rows = () => parts.reduce((n, p) => n + p.n, 0);
  /* everybody near the filmer, as they will be at tick t */
  function around(g, t, alpha, me) {
    const P = g.parts, near = [], cars = [], add = (list, i, o) => { const d = apart(o.x - me.x, o.z - me.z); if (d < AROUND * AROUND) list.push([d, i, { ...o }]); };
    P.npc.near(me.x, me.z, AROUND, ids); for (const i of ids) { P.npc.view(i, alpha, v); if (!v.hidden) add(near, i, v); }
    if (P.crowd) { P.crowd.near(me.x, me.z, AROUND, ids); for (const i of ids) { P.crowd.view(i, alpha, v); if (!v.hidden) add(near, v.id, v); } }
    P.net.peers(t, peers); for (const o of peers) add(near, PEER + (o.id || 0), o);
    P.traffic.near(me.x, me.z, AROUND, ids); for (const i of ids) add(cars, i, P.traffic.view(i, alpha, v));
    const cut = (l, n) => l.sort((a, b) => a[0] - b[0]).slice(0, n), S = cut(near, MOST_SKATERS), C = cut(cars, MOST_CARS), s = new Float32Array(S.length * OTHERS.length), c = new Float32Array(C.length * CAR.length);
    S.forEach((q, k) => { if (q[2].id === undefined) q[2].id = q[1]; put(OTHERS, q[2], s, k * OTHERS.length); }); C.forEach((q, k) => put(CAR, q[2], c, k * CAR.length)); slow.push({ t, s, c });
  }
  function done() {
    const n = rows(), ps = parts, sl = slow, how = look; parts = []; slow = []; look = null; last = -9; fresh = true; if (n < LEAST) return null;
    const join = (k, T, w) => { const o = new T(n * w); let at = 0; for (const p of ps) { o.set(p[k].subarray(0, p.n * w), at); at += p.n * w; } return o; };
    const tick = join('tick', Int32Array, 1), clip = { v: CLIP_V, ...how, n, tick, worth: join('worth', Uint8Array, 1), cut: join('cut', Uint8Array, 1), me: join('me', Float32Array, SELF.length), it: join('it', Float32Array, OTHERS.length), keys: { me: SELF, it: OTHERS, car: CAR }, slow: sl.filter((q) => q.t >= tick[0] - SLOW_EVERY) };
    if (ps.every((p) => p.figure)) clip.figure = join('figure', Float32Array, ps[0].figure.length / PART); [clip.a, clip.b] = bestOf(clip); return clip;
  }
  return {
    get on() { return rows() > 0; },
    /// Once, right after every tick. info() is asked once, when a take begins: { mode, kind, color, deck, place, outfit (open/me.js), .. }, plain values. Gives the clip when the filming has just ended, otherwise null.
    tick(g, info) {
      const f = g.mode.film || g.mode; if (!f.filming) return parts.length ? done() : null;
      const t = g.tick, ran = (t - 1) % SLOW_EVERY, alpha = (ran + 1) / SLOW_EVERY; if (!f.subject(it, alpha)) return null;
      if (!look) look = info(); const me = g.mode.body.s, cut = t !== last + 1; last = t;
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

/// Plays a clip: at(row) with a fraction for the time between two ticks. Everything it gives is reused by the next call.
export function createFilm(clip, dress = null) {
  const { style: moves = null, ...wear } = clip.outfit || {}; // his way of moving is no field of the body: style there is the kind of slide
  const W = clip.figure && dress ? clip.figure.length / clip.n : 0, figure = W ? new Float32Array(W) : null;
  const K = clip.keys, M = K.me.length, I = K.it.length, C = K.car.length, me = {}, it = {}, pool = [], cars = [], now = { me, it, skaters: [], cars: [], scene: 0, tick: 0 };
  const scene = new Uint16Array(clip.n); for (let i = 0, s = 0; i < clip.n; i++) { if (i && clip.cut[i]) s++; scene[i] = s; }
  const find = (row, w, list, id) => { for (let k = 0; k < list.length; k += w) if (list[k] === id) return k; return -1; };
  return {
    n: clip.n, seconds: clip.n / TICK_HZ, scene: (row) => scene[Math.max(0, Math.min(clip.n - 1, Math.floor(row)))],
    at(row) {
      const p = Math.max(0, Math.min(clip.n - 1, row)), i = Math.floor(p), j = i + 1 < clip.n && !clip.cut[i + 1] ? i + 1 : -1, f = p - i;
      get(K.me, clip.me, i * M, clip.me, j < 0 ? -1 : j * M, f, me); get(K.it, clip.it, i * I, clip.it, j < 0 ? -1 : j * I, f, it);
      Object.assign(me, wear); me.kind = clip.kind; me.color = clip.color; me.deck = clip.deck; me.id = 'filmer';
      if (W) { for (let k = 0; k < W; k++) { const v = clip.figure[i * W + k], w = j < 0 ? v : clip.figure[j * W + k]; figure[k] = Math.abs(w - v) < 0.6 ? v + (w - v) * f : f < 0.5 ? v : w; } me.figure = figure; dress(me, moves); }
      const t = clip.tick[i] + (j < 0 ? 0 : f); let lo = 0, hi = clip.slow.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (clip.slow[m].t <= t) lo = m; else hi = m - 1; }
      const a = clip.slow[lo], b = clip.slow[lo + 1], on = b && b.t - a.t <= SLOW_EVERY && b.t > a.t, u = on ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0; now.skaters.length = now.cars.length = 0;
      if (a) {
        for (let k = 0; k < a.s.length; k += I) { if (a.s[k] === it.id) continue; const q = pool[now.skaters.length] || (pool[now.skaters.length] = {}); now.skaters.push(get(K.it, a.s, k, on ? b.s : a.s, on ? find(0, I, b.s, a.s[k]) : -1, u, q)); }
        for (let k = 0; k < a.c.length; k += C) { const q = cars[now.cars.length] || (cars[now.cars.length] = {}); now.cars.push(get(K.car, a.c, k, on ? b.c : a.c, on ? find(0, C, b.c, a.c[k]) : -1, u, q)); }
      }
      now.scene = scene[i]; now.tick = t; return now;
    },
  };
}
