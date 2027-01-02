/* The online side of `net`: same interface as loopback.js, over a connection to the relay (docs/game/NETWORK.md).
   It keeps an estimate of the relay's clock, a queue of ordered events, and a short pose history per remote player for smooth drawing.
   The connection and the clock are handed in, so tests run it without sockets. Joining a game to it is in online.js. */
import { TICK_HZ, NET } from '../core/const.js';
import { createEventQueue } from '../core/events.js';
import { PROTO, FRAME, POSE_BYTES, BODY_BYTES, FIGURE, POSE_EVERY, packPose, packBody, readPoses, readFrame, packFrame } from './protocol.js';

const PINGS = 10, PING_MS = 2000, FIRST_PINGS = 5, FIRST_MS = 150;
const ALONE = 30, COMPANY = 200;                      // with nobody within this many metres a pose every 30 ticks (2 Hz) will do: a hosted relay counts the messages it receives
const PATIENT = 35;                                    // after this many failed calls, about five minutes, one a minute
const SPARE = 3, LAG_MAX = 60, CALM = 10 * TICK_HZ; // ticks an event should arrive ahead of its moment, most we hang back to get that, and how long all must go well before we hang back less
const DELAY = 9, DELAY_MAX = 45, REACH = 15, GONE = 3 * TICK_HZ, SAY = 3 * TICK_HZ; // remote players are drawn this far behind (ticks, 9 = 150 ms); ticks a silent one glides on; ticks until they are hidden; ticks for which it is said that we went back in time
export const PEER_ID = 3e6;                           // drawing id of player 0

/// blend(a, b, f, out): a body of the new skater between two poses (skater/player.js); without it he is drawn as today's.
/// open(handlers) starts a connection and returns { send(data), close() }. handlers: open(), message(string | Uint8Array), close().
export function createClient({ open, now, hello, later = (fn, ms) => setTimeout(fn, ms), onStatus = () => {}, blend = null }) {
  const q = createEventQueue(), fns = [], peers = new Map(), names = new Map(), looks = new Map(), claims = new Map(); // claims: junctions we said we are in, by person
  const party = { code: null, who: new Map() }; // the crew of friends we are in, and where each of them was last known: id -> { x, z, h } or null
  let told = null, link = null, said = hello.name, shown = JSON.stringify(hello.look), up = false, closed = false, tries = 0, pings = 0, token = '', session = null, me = 0, tick = 0;
  let samples = [], clock = null, lag = 0, calmAt = 0, tight = 1e9, least = 1e9, snap = null, recent = [], late = 0, kind = 'skater', beamed = -1e9, undo = null /* { to, until }: we went back to what we were at tick `to`, said until that tick */, undos = [] /* who else did, for undone() */, shown1 = -1e9;
  const poseBuf = new Uint8Array(BODY_BYTES), poseView = new DataView(poseBuf.buffer);

  // @sec: connection
  const say = (o) => { if (link && up) link.send(JSON.stringify(o)); };
  function dial() {
    if (closed) return; let mine = null;
    const gone = () => { if (link !== mine || !mine) return; link = null; up = false; peers.clear(); if (closed) return; onStatus('lost'); later(dial, tries < PATIENT ? Math.min(10000, 500 * 2 ** tries++) : 60000); };
    mine = link = { send() {}, close() {} };
    const real = open({
      open() { if (link !== mine) return; mine.sentAt = now(); said = hello.name; shown = JSON.stringify(hello.look); real.send(JSON.stringify({ t: 'hello', v: PROTO, token, ...hello })); },
      message(m) { if (link === mine) { if (typeof m === 'string') text(JSON.parse(m)); else binary(m); } },
      close: gone,
    });
    mine.send = (d) => real.send(d); mine.close = () => real.close();
  }
  function ping(t = now()) { if (!up) return; say({ t: 'ping', at: t }); pings++; const l = link; later(() => { if (link === l) ping(); }, pings < FIRST_PINGS ? FIRST_MS : PING_MS); }
  /// The relay said it was at tick `at` between our times t0 and t1. The quickest round trip gives the best estimate.
  function heard(at, t0, t1) {
    samples.push({ rtt: t1 - t0, zero: at + (t1 - t0) / 2 * TICK_HZ / 1000 - t1 * TICK_HZ / 1000 }); if (samples.length > PINGS) samples.shift();
    let b = samples[0]; for (const s of samples) if (s.rtt < b.rtt) b = s; clock = b;
  }

  const showLook = () => { shown = JSON.stringify(hello.look); say({ t: 'look', look: hello.look }); };

  // @sec: messages
  function text(m) {
    if (m.t === 'ev') event(m);
    else if (m.t === 'pong') heard(m.tick, m.at, now());
    else if (m.t === 'welcome') {
      const fresh = !session || session.seed !== m.session.seed || session.epochMs !== m.session.epochMs;
      token = m.token; me = m.id; session = m.session; up = true; tries = 0; pings = 0; samples = []; snap = null; recent = []; names.clear(); looks.clear(); for (const [id, name, look] of m.players) { names.set(id, name); looks.set(id, look); }
      if (fresh) { q.clear(); claims.clear(); lag = 0; } heard(m.tick, link.sentAt, now()); ping(); party.who.clear(); if (party.code || !fresh) say({ t: 'party', code: party.code }); if (hello.name !== said) say({ t: 'name', name: hello.name }); if (JSON.stringify(hello.look) !== shown) showLook(); // renamed or dressed while this connection was on its way
      onStatus(fresh ? 'joined' : 'back');
    } else if (m.t === 'refuse') { closed = m.code !== 'full'; onStatus('refused', m); if (link) link.close(); }
    else if (m.t === 'join') { names.set(m.id, m.name); looks.set(m.id, m.look); onStatus('join', m); }
    else if (m.t === 'name') { if (names.has(m.id)) names.set(m.id, m.name); } // another player has a new name; ours is not in the list
    else if (m.t === 'look') { if (names.has(m.id)) looks.set(m.id, m.look); }
    else if (m.t === 'leave') { onStatus('leave', { id: m.id, name: names.get(m.id) }); names.delete(m.id); looks.delete(m.id); peers.delete(m.id); }
    else if (m.t === 'party') {
      const was = m.code === party.code ? party.who : new Map(); party.code = m.code; party.who = new Map(m.who.map(([id, x, z, h, map]) => [id, x === undefined ? null : { x, z, h, speed: 0, map: !!map }]));
      onStatus('party', { why: m.why, came: [...party.who.keys()].filter((id) => !was.has(id)), left: [...was.keys()].filter((id) => !party.who.has(id)) });
    } else if (m.t === 'regroup') onStatus('regroup', { id: m.id });
    else if (m.t === 'travel') onStatus('travel', { id: m.id, to: m.to });
    else if (m.t === 'party_ask') onStatus('party_ask', { id: m.id, name: names.get(m.id) || '' });
    else if (m.t === 'match' || m.t === 'match_now' || m.t === 'match_no' || m.t === 'match_none') onStatus(m.t, m);
    else if (m.t === 'resync') { snap = null; say({ t: 'sync' }); } // our city differs from the relay's
    else if (m.t === 'run') onStatus('run', m);
  }
  function event(e) {
    const { seq, tick: at, from, type, payload } = e; q.push({ seq, tick: at, from, type, payload }); recent.push({ seq, tick: at, from, type, payload }); while (recent.length && recent[0].tick < at - 60 * TICK_HZ) recent.shift();
    const spare = at - tick; if (spare < tight) tight = spare; if (spare < least) least = spare;
    if (spare < SPARE) { lag = Math.min(LAG_MAX, lag + SPARE - spare); calmAt = tick; } if (spare < 0) late++; // too late to be applied at its moment: online.js fetches the city again
    if (type === NET.CARS && payload.said && from !== me) onStatus('cars', { name: names.get(from) || '', cars: payload.cars });
    const c = from === me && payload.away ? claims.get(payload.player ?? me) : null; if (c && c.payload.node === payload.node) c.stale = true; // the relay took us out while we were silent
  }
  function binary(b) {
    if (b[0] === FRAME.POSES) readPoses(b, clientNow(), (id, p) => {
      if (id === me) return; let o = peers.get(id); if (!o) peers.set(id, o = { id, list: [], delay: DELAY, want: DELAY, wantAt: 0, out: {} });
      const last = o.list[o.list.length - 1]; if (last && p.tick <= last.tick) { if (last.tick - p.tick < GONE) return; o.list.length = 0; } // out of order, unless their clock was set back
      const need = clientNow() - (last && p.tick - last.tick < 60 ? last.tick : p.tick - POSE_EVERY) + 1; // how far behind we must draw to have both ends of this step
      if (need > o.want || tick - o.wantAt > 3 * TICK_HZ) { o.want = Math.min(DELAY_MAX, Math.max(DELAY, need)); o.wantAt = tick; if (o.list.length < 3) o.delay = o.want; }
      const to = p.back ? p.tick - p.back : null; if (to !== null && (to !== o.to || (p.warp && !last?.warp))) { undos.push({ o, id: PEER_ID + id, to, tick: p.tick }); if (undos.length > 60) undos.shift(); } o.to = to; // once for each time they go back
      o.list.push({ ...p }); if (o.list.length > 16) o.list.shift();
    });
    else if (b[0] === FRAME.SNAPSHOT) snap = b;
  }
  const clientNow = () => Math.max(tick, Math.floor(serverTick() - lag));
  const serverTick = () => (clock ? clock.zero + now() * TICK_HZ / 1000 : 0);

  // @sec: remote players
  function sample(o, at) {
    const L = o.list; let i = L.length - 1; while (i > 0 && L[i].tick > at) i--;
    const a = L[i], b = L[i + 1], out = Object.assign(o.out, a), mix = (k, f) => { out[k] = a[k] + (b[k] - a[k]) * f; }, swing = (k, f) => { const d = b[k] - a[k]; out[k] = a[k] + (d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) * f; };
    out.figure = a.figure || null; // a new skater who takes a bus has none any more
    if (b) {
      const f = Math.min(1, Math.max(0, (at - a.tick) / (b.tick - a.tick))), dx = b.x - a.x, dz = b.z - a.z, far = 3 + 1.5 * Math.max(a.speed, b.speed) * (b.tick - a.tick) / TICK_HZ;
      if (dx * dx + dz * dz > far * far && !(b.warp && dx * dx + dz * dz < 1e4)) { if (f > 0.5) { Object.assign(out, b); out.figure = b.figure || null; } } // a respawn, not motion
      else { for (const k of ['x', 'y', 'z', 'air', 'speed', 'pitch', 'lean', 'crouch', 'tuck', 'wobble', 'bal']) mix(k, f); for (const k of ['h', 'yaw', 'slide']) swing(k, f); if (b.flip > a.flip) mix('flip', f); if (b.kick > a.kick) mix('kick', f); if (blend && a.figure && b.figure) { mix('low', f); mix('light', f); out.figure = blend(a, b, f, out); } }
    } else if (!a.warp) { const t = Math.min(REACH, Math.max(0, at - a.tick)) / TICK_HZ; out.x += Math.cos(a.h) * a.speed * t; out.z += Math.sin(a.h) * a.speed * t; }
    out.vx = Math.cos(out.h) * out.speed; out.vz = Math.sin(out.h) * out.speed; out.when = at; out.id = PEER_ID + o.id; out.name = names.get(o.id) || ''; out.look = looks.get(o.id) || null; return out;
  }

  /// Is anyone close enough to see how we move?
  function company(s) {
    for (const o of peers.values()) { const p = o.list[o.list.length - 1]; if (p && tick - p.tick < GONE && (p.x - s.x) ** 2 + (p.z - s.z) ** 2 < COMPANY * COMPANY) return true; }
    return false;
  }

  /* how long ago what we went back to was, for everybody's lines on the road. Longer than 18 minutes does not fit */
  const ago = (warp) => { if (undo && tick > undo.until) undo = null; return !undo ? 0 : tick - undo.to < 65536 ? Math.max(0, tick - undo.to) : warp ? 65535 : 0; };

  const api = {
    online: true, party,
    /// Into the crew with this code, or out of the one we are in with null. Said again after every reconnection.
    joinParty(code) { if (code !== party.code) party.who.clear(); party.code = code; say({ t: 'party', code }); },
    /// Ask a player nearby into our crew; say yes to one who asked us.
    askParty(id) { say({ t: 'party_ask', id }); }, acceptParty(id) { say({ t: 'party', yes: id }); },
    /// Call the crew to where we are.
    regroup() { say({ t: 'regroup' }); },
    /// Tell the crew that we go to another level (its id, 'sf' for San Francisco). It comes back to us too, once it is out.
    travel(to) { say({ t: 'travel', to }); },
    /// We look at the map (said about once a second, sent once per connection), until our next pose. onMap: does this friend?
    look() { if (up && told !== link) { told = link; say({ t: 'map' }); } }, onMap: (id) => !!party.who.get(id)?.map,
    /// Where a player is, or was when last heard of: { x, z, h, speed }, or null.
    where(id) { const L = peers.get(id)?.list; return (L && L[L.length - 1]) || party.who.get(id) || null; },
    get player() { return me; }, get session() { return session; }, get up() { return up; }, get late() { return late; }, get lag() { return lag; }, /** the fewest ticks an event ever had to spare */ get least() { return least; }, get rtt() { return clock ? clock.rtt : 0; }, names, looks,
    set kind(k) { kind = k; },
    /// What others call us, from now on and on every later connection. '' = the relay picks.
    rename(name) { hello.name = name; say({ t: 'name', name }); },
    /// What others see us wear and ride (lookOf in open/gear.js), from now on and on every later connection. Nothing is sent when it is what they see already.
    dress(look) { hello.look = look; if (up && JSON.stringify(look) !== shown) showLook(); },
    start: dial,
    close() { closed = true; if (link) link.close(); },

    // @sec: the interface every mode uses (CONTRACTS.md section 9)
    send(type, payload = {}) {
      const who = payload.player ?? me; if (type === NET.VACATE) claims.delete(who); else if (type !== NET.PASS) claims.set(who, { type, payload: { ...payload }, stale: false });
      say({ t: 'ev', type, p: payload });
    },
    onOrdered(fn) { fns.push(fn); return () => { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); }; },
    step(t) { tick = t; if (t - calmAt > CALM) { if (tight > 2 * SPARE && lag > 0) lag--; calmAt = t; tight = 1e9; } q.drain(t, (e) => { for (const f of fns) f(e); }); },
    save: () => null, load() {},
    pose(s) {
      told = null; if (tick % POSE_EVERY || !up || (tick % ALONE && !company(s))) return; const whole = kind === 'skater' && s.figure && s.figure.length === FIGURE; s.back = ago(false); link.send(poseBuf.slice(0, (whole ? packBody : packPose)(poseView, 0, tick, s, kind) || POSE_BYTES));
      for (const c of claims.values()) if (c.stale) { c.stale = false; say({ t: 'ev', type: c.type, p: c.payload }); } // we are back: still standing there
    },
    /// While time stands still for us alone (open/rewind.js): where we are drawn, so that the others see it, and see us fly back. s.warp is set here. Call it every frame.
    beam(s) {
      if (!up || (tick >= beamed && tick - beamed < POSE_EVERY) || !s.figure || s.figure.length !== FIGURE) return; beamed = tick; told = null; const { warp, speed } = s; if (undo) undo.until = tick + SAY; s.warp = true; s.back = ago(true); s.speed = 0; const n = packBody(poseView, 0, tick, s, kind); s.warp = warp; s.speed = speed; link.send(poseBuf.slice(0, n));
    },
    /// We go back to what we were at this tick, and what we did after it is undone; without one nothing is. Goes with our poses for a while, so that a lost one does no harm.
    undoing(to) { undo = to === undefined ? null : { to: undo?.to === to ? to - 1 : to, until: tick + SAY }; }, // the same spot again is a tick less, so that it is news even if nobody heard us stand there
    /// After peers(): fn(id, after, upTo) for everybody who is drawn outside of time by now and wasn't before: what they did between these ticks is undone.
    undone(fn) { undos = undos.filter((u) => { if (peers.get(u.id - PEER_ID) === u.o && shown1 - u.o.delay < u.tick) return true; fn(u.id, u.to, u.tick); return false; }); },
    peers(t, out) {
      out.length = 0; shown1 = t;
      for (const o of peers.values()) {
        const L = o.list; if (!L.length || t - L[L.length - 1].tick > GONE) continue;
        if (o.eased !== tick) { o.eased = tick; o.delay += Math.min(0.25, Math.max(-0.02, o.want - o.delay)); } out.push(sample(o, t - o.delay)); // the delay drifts to what the connection needs, so nobody jumps, a step a tick however often it is asked
      }
      return out;
    },

    // @sec: for online.js
    /// The tick this device should be at now.
    target: () => Math.floor(serverTick() - lag),
    ahead: () => serverTick() - lag - tick,
    /// Hand over events without a game listening.
    drain(t, fn) { tick = t; q.drain(t, fn); },
    /// Forget the listeners of the last game.
    unlisten() { fns.length = 0; },
    /// Leave every junction we said we were in.
    forgetClaims() { for (const [who, c] of claims) { say({ t: 'ev', type: NET.VACATE, p: { node: c.payload.node, ...(who === me ? {} : { player: who }) } }); } claims.clear(); },
    askSnapshot() { snap = null; say({ t: 'sync' }); },
    /// A snapshot that has arrived, once: { head, body }.
    takeSnapshot() { if (!snap) return null; const s = readFrame(snap); snap = null; return s; },
    /// Refill the event queue after loading a snapshot: its own events and everything heard since.
    requeue(head) { q.clear(); const seen = new Set(); for (const e of [...head.events, ...recent]) if (e.tick >= head.tick && !seen.has(e.seq)) { seen.add(e.seq); q.push({ ...e }); } late = 0; },
    say, sendRun(head, body) { if (up) link.send(packFrame(FRAME.RUN, head, body)); },
  };
  return api;
}

/// A browser (or Node 22) WebSocket as a connection.
export const webSocketOpener = (url, WS = globalThis.WebSocket) => (h) => {
  const s = new WS(url); s.binaryType = 'arraybuffer';
  s.onopen = () => h.open(); s.onmessage = (e) => h.message(typeof e.data === 'string' ? e.data : new Uint8Array(e.data)); s.onclose = () => h.close(); s.onerror = () => {};
  return { send(d) { if (s.readyState === 1) s.send(d); }, close() { s.close(); } };
};
