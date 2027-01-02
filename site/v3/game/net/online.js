/* Joins the game to a relay. main.js needs only: join(), start() instead of building a game itself, pump() every frame, and the callbacks.
   The city (traffic and NPC skaters) belongs to the session and is kept between games; a mode is only the player in it.
   While paused or in the menu the city keeps moving here, because everyone else is still playing. */
import { TICK_HZ } from '../core/const.js';
import { createGame } from '../core/game.js';
import { makeSession, mismatch } from '../core/session.js';
import { createInputLog, cleanInput } from '../core/inputlog.js';
import { createClient, webSocketOpener } from './client.js';
import { createCityClock, cityHash } from './sync.js';
import { createCrowd, baysOf } from '../npc/crowd.js';
import { readState, packInputs, cleanName, MAX_RUN_TICKS, MAX_INPUTS } from './protocol.js';

const FAR = 2 * TICK_HZ;            // further than this from where we should be: fetch the city instead of hurrying
const OLD = 10 * TICK_HZ;           // a snapshot older than this was asked for before a break, and catching up from it would stop the picture
const HASH_EVERY = 10 * TICK_HZ, ASK_AGAIN = 3000;
const CROWD = 10;                   // from this many players on, comings and goings are not announced

/// Undo deflate-raw in a browser or Node.
export async function inflate(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }
/// Relay address from ?online=: 1 means the host the page came from.
export function relayUrl(v, loc) { return /^wss?:\/\//.test(v) ? v : `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/relay`; }

/** Connect and get ready to play. Rejects if the relay cannot be reached or runs another map, and the game then stays single player.
    F = { createTraffic, createNpc, createBody, createScore }, data = loadWorld(), world = createWorld(data) with its wetness set.
    onToast(text) is for the HUD; onReset() means the relay began a new session, so start the mode again. */
export async function join({ url, open = webSocketOpener(url), F, data, world, weatherId, name, look = {}, now = () => performance.now(), later = (f, ms) => setTimeout(f, ms), onToast = () => {}, onReset = () => {}, onResult = () => {}, onOld = () => {}, onParty = () => {}, onMatch = () => {}, onCars = () => {}, onSpent = () => {}, timeoutMs = 8000, crowd = 0, crowds = false }) {
  let road = data.run || null, ready = null, failed = null, city = null, parts = null, game = null, playing = false, askedAt = -1e9, loading = false, stale = true, run = null, sessionOf = null, hashAt = -1, floor = 0;
  const canInflate = typeof DecompressionStream === 'function';
  const net = createClient({ open, now, later, blend: F.blend, hello: { worldId: data.worldId, weatherId, name: cleanName(name, ''), look, z: canInflate ? 1 : 0 }, onStatus(what, m) {
    if (what === 'joined') { const again = !!city; floor = 0; try { build(); } catch (e) { net.close(); if (failed) failed(e); onToast(e.message); return; } if (again) { onToast('New session'); onReset(); } else if (ready) ready(); }
    else if (what === 'back') { onToast('Back online'); stale = true; ask(); floor = 0; need(); }
    else if (what === 'lost') { if (city) onToast('Connection lost, trying again'); }
    else if (what === 'refused') { if (failed) failed(Object.assign(new Error(m.text || 'the relay refused this device'), { old: m.code !== 'full' && m.code !== 'spent', spent: m.code === 'spent' })); else if (m.code === 'spent') onSpent(); else if (m.code !== 'full') onOld(); onToast(m.text || 'Refused by the relay'); } // onOld: this page no longer fits the relay
    else if (what === 'join') { if (net.names.size < CROWD) onToast(`${m.name} joined`); }
    else if (what === 'leave') { if (m.name && net.names.size < CROWD) onToast(`${m.name} left`); }
    else if (what === 'cars') onCars(m);
    else if (what === 'run') onResult(m);
    else if (what === 'match' || what === 'match_now' || what === 'match_no' || what === 'match_none') onMatch(what, m);
    else if (what === 'party' || what === 'party_ask' || what === 'regroup' || what === 'travel') onParty(what, m);
  } });

  /* everyone meets their own: it is no part of what is shared, so on a level it keeps to the road of this player. The cars are everybody's and keep to the longest (world/level.js) */
  const people = () => createCrowd({ graph: data.graph, session: parts.session, world, traffic: parts.traffic, size: crowd, ...(road ? { crowds, run: road } : {}) });
  function build() {
    const session = makeSession(net.session), bad = mismatch(session, { ...session, worldId: data.worldId, weatherId }); if (bad) throw new Error(`${bad} differs from the relay`);
    sessionOf = session; const traffic = F.createTraffic({ graph: data.graph, session, world, routes: data.routes }), npc = F.createNpc({ graph: data.graph, session, world, traffic, routes: data.routes }); world.bays = baysOf(world, traffic);
    parts = { world, graph: data.graph, session, net, traffic, npc, createBody: F.createBody, createPlayerBody: F.createPlayerBody, createScore: F.createScore };
    if (crowd) parts.crowd = people();
    city = createCityClock(parts, net.drain); game = null; playing = false; stale = true; run = null; hashAt = -1; ask();
  }
  /// On a level: at least so many cars while this game needs them to hit (meta.cars). Everybody's traffic, so the relay is asked.
  function need() { const n = playing && parts.traffic.floor ? game.mode && game.needs || 0 : 0; if (n !== floor) { floor = n; net.say({ t: 'cars', floor: n }); } }
  function ask() { if (loading || now() - askedAt < ASK_AGAIN) return; askedAt = now(); net.askSnapshot(); }

  // @sec: catching up
  let landed = null;
  function fetchLanded() {
    if (loading || landed) return; const s = net.takeSnapshot(); if (!s) return; loading = true; const of = sessionOf;
    Promise.resolve(s.head.z ? inflate(s.body) : s.body).then((b) => { if (of === sessionOf) landed = { head: s.head, state: readState(b, s.head.traffic) }; }).catch((e) => { console.warn('relay snapshot:', e.message); askedAt = -1e9; }).finally(() => { loading = false; });
  }
  function apply() {
    const { head, state } = landed; landed = null; if (head.tick < net.target() - OLD) { stale = true; return; } net.requeue(head); city.load({ tick: head.tick, traffic: state.traffic, npc: state.npc }); stale = false; hashAt = -1;
    city.run(Math.max(head.tick, net.target())); if (run) run.broken = true; if (playing) city.enter(game);
  }
  function check(tick) { // compare cities with the relay every 10 s
    if (stale || tick % HASH_EVERY !== 1 || tick === hashAt) return; hashAt = tick; net.say({ t: 'hash', tick, h: cityHash(parts) });
  }

  // @sec: runs, for the relay to replay
  function watch(g, mode, route, match) {
    const step = g.step, log = createInputLog(), inp = { steer: 0, thr: 0, btn: 0 }, r = run = { broken: stale, sent: false }, from = g.tick;
    if (!stale) net.say({ t: 'run_start', tick: from, mode: mode.meta.id, route: route ? route.id : '', ...(match ? { match: match.id } : {}) });
    g.step = (input) => {
      const y = g.mode.body, b = y && y.s; if (log.ticks === 0) { r.stance = b ? b.stance : undefined; r.preset = b?.preset ?? null; r.own = y?.own ?? null; r.board = y?.boardKey; } else if (b && !r.sent && (b.stance !== r.stance || y.boardKey !== r.board)) r.broken = true; // the relay replays a whole run in the stance and on the board it began with
      if (!r.sent && log.ticks < MAX_RUN_TICKS) { inp.steer = input.steer; inp.thr = input.thr; inp.btn = input.btn; inp.intent = F.sim2 ? input.intent || null : null; log.push(cleanInput(inp)); } step(input); check(g.tick);
      if (!r.sent && g.mode.done && g.mode.result) {
        r.sent = true; const o = g.mode.result; if (o.failed || o.unchecked) return; let inputs = packInputs(log.runs, log.minds); const long = inputs.length > MAX_INPUTS || log.ticks >= MAX_RUN_TICKS; if (long) inputs = new Uint8Array(0);
        net.sendRun({ tick: from, mode: mode.meta.id, route: route ? route.id : '', stance: r.stance, skater: F.falls ? 3 : F.sim2 ? 2 : F.createPlayerBody ? 1 : 0, preset: r.preset, own: r.own, minds: log.minds.length > 0, score: o.score || 0, timeMs: o.timeMs || 0, hash: g.mode.hash(), long, whole: !long && !r.broken && !net.late }, inputs);
      }
    };
  }

  const api = {
    net,
    get session() { return sessionOf; }, get parts() { return parts; }, get stale() { return stale; }, get tick() { return playing ? game.tick : city.tick; },
    /// A new game in the running session. Replaces the one before. match = { id, k, n }: an event with friends, by the relay's number, and our place in it. on = on a level, the road of it that is begun on (roadFor() in world/level.js).
    start({ mode, route, match = null, on = road }) {
      if (playing) { city.leave(game); playing = false; } if (on !== road) { road = on; if (parts.crowd) { const { full } = parts.crowd; parts.crowd = people(); parts.crowd.set(full); } } net.unlisten(); net.forgetClaims(); net.kind = mode.meta.kind || 'skater';
      if (!stale && net.target() - city.tick <= FAR) city.run(net.target());
      const g = createGame({ parts, mode, route, match: match && match.line !== false ? { k: match.k, n: match.n } : null }); g.needs = mode.meta.cars || 0; city.enter(g); game = g; playing = true; need(); watch(g, mode, route, match); return g;
    },
    /// A level's traffic for everybody: cars every five minutes.
    cars(n) { net.say({ t: 'cars', cars: n }); },
    /// Call once a frame before stepping. active = the game is being stepped. Returns how fast to run time (about 1) to stay with the others.
    pump(active) {
      if (active !== playing && game) { if (!active) { city.leave(game); playing = false; } }
      if (net.late) stale = true;
      fetchLanded(); if (landed) apply();
      if (stale && net.up) ask(); // again every 3 s until it comes, whatever happened to the last request
      const to = net.target();
      if (!playing) {
        const gap = to - city.tick; if (net.up && (gap > FAR || gap < -FAR)) { stale = true; ask(); } else if (gap > 0) city.run(to);
        if (active && game) { city.enter(game); playing = true; if (run) run.broken = true; } // it was paused, so its run has a hole
        return 1;
      }
      const gap = net.ahead(); if (!net.up) return 1;
      if (gap > FAR || gap < -FAR) { stale = true; ask(); return 1; }
      return 1 + Math.min(0.1, Math.max(-0.1, gap * 0.005));
    },
    /// Nobody is on the street here, the player only looks at the map: the connection and the crew stay, the city does not run. Call about once a second.
    /// From the first pump() after it the city is fetched again.
    doze() { if (playing) { city.leave(game); playing = false; need(); } game = run = null; stale = true; landed = null; net.unlisten(); net.forgetClaims(); net.takeSnapshot(); if (net.up) { net.drain(net.target(), () => {}); net.look(); } },
    leave() { net.close(); },
  };
  await new Promise((ok, no) => {
    failed = no; later(() => no(new Error('no answer from the relay')), timeoutMs);
    const settle = () => { if (!failed) return; api.pump(false); if (stale) later(settle, 15); else ok(); }; ready = settle; net.start(); // ready once the city is here too, so the first run can be checked
  }).catch((e) => { net.close(); throw e; }).finally(() => { ready = failed = null; });
  return api;
}
