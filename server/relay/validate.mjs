/* Checks a finished run by playing it again: the relay's own copy of the city at the start, the relay's own list of events, and the player's inputs.
   Nothing the player sends except the inputs is trusted. Runs in a worker thread, so a check never holds up the relay. */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createGame } from '../../site/v3/game/core/game.js';
import { createInputLog } from '../../site/v3/game/core/inputlog.js';
import { createEventQueue } from '../../site/v3/game/core/events.js';
import { createCityClock } from '../../site/v3/game/net/sync.js';
import { loadCity, makeParts } from './world.mjs';

const KEEP_QUEUED = 8;

/// A net that plays back a list of events. What the replayed player sends is dropped: it is already in the list.
function playback(player, events) {
  const q = createEventQueue(), fns = []; for (const e of events) q.push(e);
  return { player, online: true, send() {}, onOrdered(fn) { fns.push(fn); return () => { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); }; },
    step(t) { q.drain(t, (e) => { for (const f of fns) f(e); }); }, drain: (t, fn) => q.drain(t, fn), pose() {}, peers(t, out) { out.length = 0; return out; }, save: () => null, load() {} };
}
/** job = { session, player, start: { tick, traffic, npc }, events, from, mode, route, stance, runs, claim: { score, timeMs, hash } }.
    Returns { ok, why, score, timeMs }. cache = an object kept between calls. */
export function checkRun(town, job, cache = {}) {
  const mode = town.F.modes.find((m) => m.meta.id === job.mode), route = town.routes.get(job.route) || null;
  if (!mode || (mode.meta.needsRoute && !route)) return { ok: false, why: 'unknown mode or hill' };
  if (cache.id !== job.session.seed + ':' + job.session.epochMs) { cache.parts = makeParts(town, job.session, null); cache.id = job.session.seed + ':' + job.session.epochMs; }
  const net = playback(job.player, job.events), parts = { ...cache.parts, net }, log = createInputLog(job.runs), city = createCityClock(parts, net.drain);
  const stance = job.stance ?? 1; if (stance !== 1 && stance !== -1) return { ok: false, why: 'unknown stance' };
  city.load(job.start); city.run(job.from);
  const g = createGame({ parts, mode, route }), body = g.mode.body && g.mode.body.s; if (body && body.stance) body.stance = stance; city.enter(g); let n = 0;
  log.replay((i) => { if (g.mode.done) return false; g.step(i); g.events.length = 0; n++; return true; });
  const r = g.mode.result; if (!g.mode.done || !r || r.failed) return { ok: false, why: 'the inputs do not finish the run' };
  const out = { score: r.score || 0, timeMs: r.timeMs || 0 }, c = job.claim;
  if (n !== log.ticks) return { ok: false, why: 'inputs after the finish', ...out };
  if (out.score !== c.score || out.timeMs !== c.timeMs) return { ok: false, why: 'the score or time does not match the replay', ...out };
  return g.mode.hash() === c.hash ? { ok: true, why: '', ...out } : { ok: false, why: 'the end state does not match the replay', ...out };
}

/// Checks runs one at a time in a worker. check(job) -> Promise of the result; 'busy' when too many wait.
export function createChecker({ town = false } = {}) {
  let worker = null, n = 0; const waiting = new Map();
  function fail(why) { for (const f of waiting.values()) f({ ok: null, why }); waiting.clear(); worker = null; }
  function start() {
    const w = worker = new Worker(new URL(import.meta.url), { workerData: { relayChecker: true, town } }); w.unref();
    w.on('message', ({ id, res }) => { const f = waiting.get(id); waiting.delete(id); if (f) f(res); });
    w.on('error', (e) => { console.error('run checker:', e.message); if (worker === w) fail('the checker stopped'); }); w.on('exit', () => { if (worker === w) fail('the checker stopped'); });
  }
  return {
    get waiting() { return waiting.size; },
    check(job) { if (waiting.size >= KEEP_QUEUED) return Promise.resolve({ ok: null, why: 'busy' }); if (!worker) start(); const id = ++n; return new Promise((ok) => { waiting.set(id, ok); worker.postMessage({ id, job }); }); },
    close() { const w = worker; worker = null; if (w) return w.terminate(); return null; },
  };
}
if (!isMainThread && workerData && workerData.relayChecker) {
  const town = loadCity({ town: workerData.town }), cache = {};
  parentPort.on('message', async ({ id, job }) => { let res; try { res = checkRun(await town, job, cache); } catch (e) { res = { ok: false, why: `replay failed: ${e.message}` }; } parentPort.postMessage({ id, res }); });
}
