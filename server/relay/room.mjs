/* One open-world session: who is in it, the order of events, whose pose goes to whom, and its own copy of the city.
   No sockets and no timers here: relay.mjs feeds it connections and calls tick(), and tests do the same.
   The city copy (traffic and NPC skaters, about 1 ms a step) lets the relay hand it to late joiners, notice a device that differs, and check runs.
   Players' own physics are never run here except when a run is checked. */
import { randomBytes, randomInt } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { TICK_HZ, SLOW_EVERY, NET } from '../../site/v3/game/core/const.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { createEventQueue } from '../../site/v3/game/core/events.js';
import { createCityClock, cityHash } from '../../site/v3/game/net/sync.js';
import { RELAY_DELAY, PROTO, FRAME, isPose, MAX_RUN_TICKS, cleanName, isParty, PARTY_MAX, PARTY_REACH, cleanEvent, ownsWho, unpackPose, packPoses, packFrame, packState, readFrame, readInputs, readMinds } from '../../site/v3/game/net/protocol.js';
import { cleanLook } from '../../site/v3/game/open/gear.js';
import { isSafeTrackId } from '../../site/v3/game/tracks/registry.js';
import { makeParts } from './city.mjs';
import { createMatches } from './match.mjs';

const OTHER = 'Online play was just updated. Reload the page in a few minutes to join again.', ODD = 3; // ODD: this many different cities in a row, 10 s apart, are no accident but a page with other rules
export const LIMIT = Object.freeze({
  players: 60, near: 20, farEvery: 5,          // the nearest 20 come at 10 Hz, the rest every 5th pose (2 Hz)
  away: 3 * TICK_HZ, silent: 15000,            // ticks without a pose before a player is out of the street; ms without a word before the connection is dropped
  events: 15, burst: 40, asks: 1, askBurst: 5, // events a second and snapshots a second one player may cause
  names: 0.5, nameBurst: 5,                    // changes of name a second, and as many of clothes
  parties: 1, partyBurst: 10, invite: 60000, again: 20000, call: 10000, // crew messages a second; ms an invitation stands, and before the same person can be asked again; ms between two calls to regroup
  cars: 0.5, carsBurst: 6,                     // changes of a level's traffic a second
  matches: 1, matchBurst: 10,                  // messages about events with friends a second
  runs: 0.2, runBurst: 2,                      // finished runs a second one player may hand in: the shortest hill takes over a minute
  reach: 120, crewReach: 400,                  // metres from their last pose at which a player, or their crew, can claim a junction
  clogged: 256 * 1024, dead: 4 << 20,          // bytes waiting on a connection before poses are left out, and before it is dropped
  hashEvery: 10 * TICK_HZ,                     // as in net/online.js
  emptyMs: 60000, tokens: 500,                 // an empty session is forgotten after this; ids kept for players who come back
});
const SNAP_EVERY = 2 * TICK_HZ, SNAPS = 8, KEEP = MAX_RUN_TICKS + 20 * TICK_HZ; // KEEP: ticks of events remembered, for checking the longest run
const RUN_SLACK = 3 * TICK_HZ;                  // how far a run's start and end may be from the relay's clock: time cannot be slowed down

/** createRoom({ city: loadCity(), now, density, todStartMin, checker, limit }). now() is a steady clock in ms. checker.check(job) may be left out. */
export function createRoom({ city, now, density = 1, todStartMin = 1290, checker = null, limit = {}, seed, log = () => {} }) {
  const L = { ...LIMIT, ...limit }, { data, weatherId } = city, g = data.graph;
  let S = null; // the running session, or null while nobody is here
  const players = new Map(), stats = { events: 0, dropped: 0, poses: 0, bytes: 0, snapshots: 0, resyncs: 0, runs: 0, confirmed: 0, slowest: 0 };
  const matches = createMatches({ modes: city.F.modes, routes: city.routes, world: city.world, tickNow: () => tickNow(), tell: (p, o) => tell(p, o), inParty: (code) => inParty(code) });

  // @sec: session
  function open() {
    const session = makeSession({ seed: seed ?? randomInt(2 ** 32), epochMs: Date.now(), worldId: data.worldId, weatherId, density, todStartMin }), queue = createEventQueue(), parts = makeParts(city, session, { player: -1, send() {}, onOrdered: () => () => {} });
    matches.clear(); S = { session, queue, parts, clock: createCityClock(parts, (t, fn) => queue.drain(t, fn)), t0: now(), seq: 0, ids: 0, events: [], snaps: [], hashes: new Map(), tokens: new Map(), emptyAt: 0, cars: 0, floor: 0 };
    snap(); log(`session ${session.seed} opened`);
  }
  const exact = () => (now() - S.t0) * TICK_HZ / 1000, tickNow = () => Math.floor(exact());
  function snap() { S.snaps.push({ ...S.clock.save(), packed: null }); if (S.snaps.length > SNAPS) S.snaps.shift(); }
  /// Move the city up to now. Every event for these ticks is already here: new ones are stamped RELAY_DELAY ahead.
  function advance() {
    const to = tickNow() + 1;
    while (S.clock.tick < to) {
      const at = Math.min(to, (Math.floor((S.clock.tick - 1) / SLOW_EVERY) + 1) * SLOW_EVERY + 1); S.clock.run(at); // stop just after each slow step
      const done = S.clock.tick - 1; if (done % SNAP_EVERY === 0) snap();
      if (done % L.hashEvery === 0) { S.hashes.set(S.clock.tick, cityHash(S.parts)); S.hashes.delete(S.clock.tick - 60 * TICK_HZ); }
    }
  }

  // @sec: sending
  const send = (p, m) => { stats.bytes += m.length; p.conn.send(m); };
  const tell = (p, o) => send(p, JSON.stringify(o));
  const all = (o, but = null) => { const m = JSON.stringify(o); for (const p of players.values()) if (p !== but) send(p, m); };
  /// Stamp an event and give it to everyone, the sender too.
  function order(from, type, payload) {
    const e = { seq: S.seq++, tick: tickNow() + RELAY_DELAY, from, type, payload }; S.queue.push(e); S.events.push(e); stats.events++;
    if (S.events.length > 1024 && S.events[0].tick < e.tick - KEEP) S.events = S.events.filter((o) => o.tick >= e.tick - KEEP);
    all({ t: 'ev', ...e });
  }
  /// How many cars come up the road of a level: what somebody chose for all (cars), and at least so many while somebody is at something that needs them (floor). None come or go in sight of a player.
  function traffic(p, cars) {
    if (!S.parts.traffic.set) return; let floor = 0; for (const o of players.values()) floor = Math.max(floor, o.floor || 0); if (cars === S.cars && floor === S.floor) return; const said = cars !== S.cars ? 1 : 0;
    S.cars = cars; S.floor = floor; order(p.id, NET.CARS, { cars, floor, said, at: [...players.values()].filter((o) => o.pose).map((o) => [Math.round(o.pose.x), Math.round(o.pose.z)]) });
  }
  /// A player is gone or silent: take them and their crew out of every junction, or a Waymo would wait for ever.
  function clear(p) { for (const [who, node] of p.at) order(p.id, NET.VACATE, { node, ...crew(p, who), away: 1 }); p.at.clear(); }
  const crew = (p, who) => (who === p.id ? {} : { player: who }); // traffic takes a crew number only from the player it belongs to
  function snapshot(p) {
    const s = S.snaps[S.snaps.length - 1]; if (!s.packed) s.packed = {}; const z = p.z ? 1 : 0;
    if (!s.packed[z]) { const raw = packState(s); s.packed[z] = z ? new Uint8Array(deflateRawSync(raw, { level: 3 })) : raw; }
    stats.snapshots++; send(p, packFrame(FRAME.SNAPSHOT, { tick: s.tick, traffic: s.traffic.length, z, events: S.events.filter((e) => e.tick >= s.tick) }, s.packed[z]));
  }

  // @sec: messages from players
  const bucket = (rate, burst) => { let n = burst, at = now(); return () => { const t = now(); n = Math.min(burst, n + (t - at) * rate / 1000); at = t; if (n < 1) return false; n--; return true; }; };
  function hello(conn, m) {
    const no = (code, text) => { conn.send(JSON.stringify({ t: 'refuse', code, text })); conn.close(); return null; };
    if (m.v !== PROTO) return no('version', OTHER);
    if (m.worldId !== data.worldId || m.weatherId !== weatherId) return no('map', OTHER);
    const back = S && S.tokens.get(String(m.token)), old = back !== undefined && back !== null ? players.get(back.id) : null;
    if (!old && players.size >= L.players) return no('full', 'The session is full.');
    if (!S) open(); if (old) { old.conn.close(); drop(old, false); }
    const id = back ? back.id : ++S.ids; if (id > 65535) return no('full', 'The session is full.');
    const token = back ? String(m.token) : randomBytes(12).toString('hex'), name = cleanName(m.name, `Skater ${id}`);
    S.tokens.delete(token); S.tokens.set(token, { id }); if (S.tokens.size > L.tokens) S.tokens.delete(S.tokens.keys().next().value);
    const look = m.look === undefined ? null : cleanLook(m.look), p = { id, name, look, conn, z: m.z === 1, raw: null, pose: null, poses: 0, poseAt: -1e9, fresh: false, at: new Map(), heardAt: now(), mayCars: bucket(L.cars, L.carsBurst), mayEvent: bucket(L.events, L.burst), mayAsk: bucket(L.asks, L.askBurst), mayRun: bucket(L.runs, L.runBurst), mayName: bucket(L.names, L.nameBurst), wants: null, mayDress: bucket(L.names, L.nameBurst), wear: null, mayParty: bucket(L.parties, L.partyBurst), mayMatch: bucket(L.matches, L.matchBurst), proved: null, party: old ? old.party : null, asked: new Map(), map: false, calledAt: old ? old.calledAt : -1e9, checking: false, run: null, odd: 0 };
    tell(p, { t: 'welcome', id, token, session: S.session, tick: exact(), players: [...players.values()].map((o) => [o.id, o.name, o.look]) }); players.set(id, p); all({ t: 'join', id, name, look }, p); log(`${name} joined, ${players.size} here`); return p;
  }
  function near(p, who, node) { if (!p.pose || tickNow() - p.poseAt > L.away) return false; const dx = g.nodeX[node] - p.pose.x, dz = g.nodeZ[node] - p.pose.z, r = who === p.id ? L.reach : L.crewReach; return dx * dx + dz * dz <= r * r; }
  const on = {
    ping(p, m) { if (Number.isFinite(m.at)) tell(p, { t: 'pong', at: m.at, tick: exact() }); },
    ev(p, m) {
      const who = m.p && m.p.player !== undefined ? m.p.player : p.id, payload = cleanEvent(m.type, m.p, g.nNodes);
      if (!payload || !ownsWho(p.id, who) || (who !== p.id && m.type !== NET.OCCUPY && m.type !== NET.VACATE) || !p.mayEvent()) { stats.dropped++; return; }
      if (m.type === NET.VACATE) p.at.delete(who); else if (!near(p, who, payload.node)) { stats.dropped++; return; } else if (m.type === NET.OCCUPY || m.type === NET.BLOCK_ON) p.at.set(who, payload.node);
      order(p.id, m.type, { ...payload, ...crew(p, who) }); // `from` is always the connection, whatever the message says
    },
    cars(p, m) { const ok = (n) => Number.isInteger(n) && n >= 0 && n <= 100; if (!p.mayCars()) return; if (ok(m.floor)) p.floor = m.floor; traffic(p, ok(m.cars) ? m.cars : S.cars); },
    name(p, m) { p.wants = cleanName(m.name, `Skater ${p.id}`); renamed(p); },
    look(p, m) { p.wear = cleanLook(m.look); dressed(p); },
    /// Into a crew by its code (from a link), by someone's invitation (yes: their id), or out of it (code: null). A crew exists as long as someone is in it, and anyone with the code opens it again.
    party(p, m) { if (!p.mayParty()) return; const was = p.party; intoParty(p, m); if (was && was !== p.party) matches.left(p, was); matches.hello(p); },
    /// An event with the crew (match.mjs): offer one, join it, start without waiting for the rest, leave it, and how one did.
    match(p, m) { if (p.mayMatch()) matches.offer(p, m); }, match_in(p, m) { if (p.mayMatch()) matches.in(p, m); }, match_go(p, m) { if (p.mayMatch()) matches.go(p, m); },
    match_out(p, m) { if (p.mayMatch()) matches.out(p, m); }, match_done(p, m) { if (p.mayMatch()) matches.done(p, m); },
    /// Ask someone nearby into your crew. They only hear who asks; the code stays here until they say yes.
    party_ask(p, m) {
      const o = players.get(m.id); if (!p.party || !o || o === p || o.party === p.party || !p.mayParty() || !p.pose || !o.pose || (p.pose.x - o.pose.x) ** 2 + (p.pose.z - o.pose.z) ** 2 > PARTY_REACH * PARTY_REACH) return;
      const t = now(), was = o.asked.get(p.id); if (was && t - was.at < L.again) return; for (const [id, a] of o.asked) if (t - a.at > L.invite) o.asked.delete(id);
      o.asked.set(p.id, { code: p.party, at: t }); tell(o, { t: 'party_ask', id: p.id });
    },
    /// Call the crew together. They hear who calls, and the caller that it went out; coming is up to them.
    regroup(p) { const t = now(); if (!p.party || !p.pose || t - p.calledAt < L.call || !p.mayParty()) return; p.calledAt = t; for (const o of inParty(p.party)) tell(o, { t: 'regroup', id: p.id }); },
    /// Off to another level, which has a session of its own: the crew hears where, and the one who goes that it went out. Coming along is up to them.
    travel(p, m) { if (!p.party || !isSafeTrackId(m.to) || !p.mayParty()) return; for (const o of inParty(p.party)) tell(o, { t: 'travel', id: p.id, to: m.to }); },
    /// Looking at the map: their crew is told that nobody stands where they were last seen. Over with their next pose.
    map(p) { if (p.map) return; p.map = true; if (p.party && p.mayParty()) inParty(p.party).forEach((o) => o !== p && tellParty(o)); },
    sync(p) { if (p.mayAsk()) snapshot(p); if (p.run) p.run = null; },
    hash(p, m) { // sent in the very moment of m.tick, which the regular round may not have reached yet
      advance(); const h = S.hashes.get(m.tick); if (!h || !Array.isArray(m.h)) return; if (m.h[0] === h[0] && m.h[1] === h[1]) { p.odd = 0; return; }
      stats.resyncs++; p.run = null; log(`${p.name} had a different city at tick ${m.tick}`); if (++p.odd < ODD) return tell(p, { t: 'resync' });
      tell(p, { t: 'refuse', code: 'version', text: OTHER }); p.conn.close(); drop(p);
    },
    run_start(p, m) {
      p.run = null; if (!Number.isInteger(m.tick) || Math.abs(m.tick - tickNow()) > RUN_SLACK) return;
      let s = null; for (const o of S.snaps) if (o.tick <= m.tick) s = o; if (s) p.run = { from: m.tick, start: { tick: s.tick, due: [], traffic: s.traffic, npc: s.npc }, mode: String(m.mode), route: String(m.route), match: Number.isInteger(m.match) ? matches.seat(p, m.match, String(m.mode)) : undefined };
    },
  };
  function intoParty(p, m) {
    let code = null;
    if (m.yes !== undefined) { const a = p.asked.get(m.yes), o = players.get(m.yes); p.asked.delete(m.yes); if (!a || !o || o.party !== a.code || now() - a.at > L.invite) return tellParty(p, 'gone'); code = a.code; } else if (m.code !== null) { if (!isParty(m.code)) return; code = m.code; }
    const old = p.party; if (code === old) return tellParty(p); if (code && inParty(code).length >= PARTY_MAX) return tellParty(p, 'full');
    p.party = code; if (old) inParty(old).forEach((o) => tellParty(o)); if (code) inParty(code).forEach((o) => tellParty(o)); else tellParty(p);
  }
  const inParty = (code) => [...players.values()].filter((o) => o.party === code), cm = (v) => Math.round(v * 100) / 100;
  /// Who is in p's crew, and where each was last seen: a friend may have paused, and then sends nothing.
  function tellParty(p, why) { tell(p, { t: 'party', code: p.party, why, who: p.party ? inParty(p.party).filter((o) => o !== p).map((o) => (o.pose ? [o.id, cm(o.pose.x), cm(o.pose.z), cm(o.pose.h), o.map ? 1 : 0] : [o.id])) : [] }); }
  /// Pass on the latest name asked for. One that is too soon waits for the next round that allows it.
  function renamed(p) {
    if (p.wants === p.name) p.wants = null; if (p.wants === null || !p.mayName()) return;
    log(`${p.name} is now ${p.wants}`); p.name = p.wants; p.wants = null; all({ t: 'name', id: p.id, name: p.name });
  }
  /// The same for what they wear and ride.
  function dressed(p) {
    if (p.wear && JSON.stringify(p.wear) === JSON.stringify(p.look)) p.wear = null; if (!p.wear || !p.mayDress()) return;
    p.look = p.wear; p.wear = null; all({ t: 'look', id: p.id, look: p.look }, p);
  }
  /// A run came in: decide whether it can be checked, then let the checker replay it.
  function finished(p, b) {
    if (p.checking || !p.mayRun()) { stats.dropped++; return null; } // one at a time each, and no log line, so nobody can fill the checker or the disk
    const { head: h, body } = readFrame(b), run = p.run, score = Number(h.score), timeMs = Number(h.timeMs); p.run = null; if (!Number.isFinite(score) || !Number.isFinite(timeMs)) return;
    const say = (r) => { if (r.ok) { stats.confirmed++; if (run.match && players.get(p.id) === p) matches.proved(p, run.match.id, score, timeMs); } const o = { t: 'run', id: p.id, name: p.name, mode: String(h.mode).slice(0, 32), route: String(h.route).slice(0, 32), score, timeMs, checked: r.ok, why: r.why }; if (r.ok) all(o); else if (players.get(p.id) === p) tell(p, o); log(`run by ${p.name}: ${score} in ${timeMs} ms, ${r.ok ? 'confirmed' : `not confirmed (${r.why})`}`); };
    stats.runs++;
    if (!checker) return say({ ok: null, why: 'checking is off' });
    if (h.long === true) return say({ ok: null, why: 'too long to check' });
    if (!run || !h.whole || run.from !== h.tick || run.mode !== h.mode || run.route !== h.route) return say({ ok: null, why: 'the connection had a gap during the run' });
    const { runs, minds } = h.minds === true ? readMinds(body) : { runs: readInputs(body), minds: [] }; let ticks = 0; for (let i = 0; i < runs.length; i += 4) ticks += runs[i]; const end = run.from + ticks;
    if (ticks > MAX_RUN_TICKS) return say({ ok: null, why: 'too long to check' });
    if (end > tickNow() + RELAY_DELAY || end < tickNow() - RUN_SLACK) return say({ ok: false, why: 'the run did not take as long as it says' });
    p.checking = true; return checker.check({ session: S.session, player: p.id, start: run.start, events: S.events.filter((e) => e.tick >= run.start.tick && e.tick <= end), from: run.from, mode: run.mode, route: run.route, match: run.match, stance: h.stance, skater: h.skater, preset: h.preset ?? null, own: h.own ?? null, runs, minds, claim: { score, timeMs, hash: h.hash } }).then(say).finally(() => { p.checking = false; });
  }
  /// One message. Returns the player it belongs to, or null after a refusal. Throws on nonsense, and the caller then drops the connection.
  function message(conn, p, m) {
    if (!p) { const o = JSON.parse(m); if (o.t !== 'hello') throw new Error('expected hello'); return hello(conn, o); }
    if (players.get(p.id) !== p) return p; p.heardAt = now();
    if (typeof m === 'string') { const o = JSON.parse(m); if (Object.hasOwn(on, o.t)) on[o.t](p, o); } else if (isPose(m.length)) {
      const t = tickNow(); p.raw = m.slice(); p.pose = unpackPose(new DataView(p.raw.buffer, p.raw.byteOffset, p.raw.length), 0, t, p.pose || {}); p.poseAt = t; if (p.map) { p.map = false; if (p.party) inParty(p.party).forEach((o) => o !== p && tellParty(o)); } p.poses++; p.fresh = true; stats.poses++;
    } else if (m[0] === FRAME.RUN) finished(p, m); else throw new Error('unknown message');
    return p;
  }
  function drop(p, say = true) {
    if (!p || players.get(p.id) !== p) return; clear(p); players.delete(p.id); if (p.floor) traffic(p, S.cars); if (say) { all({ t: 'leave', id: p.id }); log(`${p.name} left, ${players.size} here`); } if (say && p.party) { inParty(p.party).forEach((o) => tellParty(o)); matches.left(p, p.party, true); } if (!players.size) S.emptyAt = now();
  }

  // @sec: the regular round, 20 times a second
  const dist = [];
  function poses() {
    const live = [...players.values()].filter((p) => p.fresh);
    for (const p of players.values()) {
      const waiting = p.conn.waiting(); if (waiting > L.dead) { p.conn.close(); continue; } if (waiting > L.clogged) continue;
      dist.length = 0; for (const o of players.values()) if (o !== p && o.pose) { const dx = p.pose ? o.pose.x - p.pose.x : 0, dz = p.pose ? o.pose.z - p.pose.z : 0; dist.push({ o, d: dx * dx + dz * dz }); }
      if (dist.length > L.near) dist.sort((a, b) => a.d - b.d || a.o.id - b.o.id);
      const list = []; for (let i = 0; i < dist.length; i++) { const { o } = dist[i]; if (o.fresh && (i < L.near || (o.poses + p.id) % L.farEvery === 0)) list.push(o); }
      if (list.length) send(p, packPoses(list));
    }
    for (const p of live) p.fresh = false;
  }
  function tick() {
    if (!S) return; const a = now();
    if (!players.size) { if (a - S.emptyAt > L.emptyMs) { S = null; log('empty, session closed'); } else advance(); return; }
    advance(); const t = tickNow();
    for (const p of [...players.values()]) { if (p.at.size && t - p.poseAt > L.away) clear(p); if (a - p.heardAt > L.silent) { p.conn.close(); drop(p); } else { if (p.wants !== null) renamed(p); if (p.wear) dressed(p); } }
    if (S) { matches.tick(); poses(); } const ms = now() - a; if (ms > stats.slowest) stats.slowest = ms;
  }
  return {
    message, drop, tick, stats,
    /// For tests: the hash of the relay's city at tick t, if it kept one.
    peek: (t) => (S && S.hashes.has(t) ? S.hashes.get(t).join() : ''), get session() { return S && S.session; }, get size() { return players.size; }, get parts() { return S && S.parts; }, get now() { return S ? tickNow() : 0; },
    status: () => ({ players: players.size, limit: L.players, tick: S ? tickNow() : 0, density, ...stats, checking: checker ? checker.waiting : 0 }),
  };
}
